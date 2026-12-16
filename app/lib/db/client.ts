/**
 * 🔴 MODULE STRICTEMENT SERVEUR (ou CLI). Il importe le pilote `pg`, donc `dns` et `net` — que le NAVIGATEUR n'a pas.
 *
 * UN SEUL COMPOSANT `'use client'` QUI L'ATTEINT, même indirectement, et webpack refuse de construire la page : « Module
 * not found: Can't resolve 'dns' ». Et comme la construction échoue, c'est TOUTE l'application qui tombe — l'écran de
 * connexion compris. C'est arrivé le 24/09/2026 (lot 5c) par un simple import de fonction utilitaire.
 *
 * ⚠️ POURQUOI PAS `import 'server-only'` ICI, malgré la convention du dépôt : les SCRIPTS CLI (`app/scripts/*.ts`) ont
 * légitimement besoin de ce module, et `server-only` les ferait mourir au chargement — c'est précisément ce que le lot
 * F1 avait eu à réparer, et que `serverOnly.guard.test.ts` surveille depuis. La marque serait donc un remède pire que
 * le mal.
 *
 * LA PROTECTION EST AILLEURS : `app/lib/garde/clientBoundary.guard.test.ts` construit le graphe d'imports réel depuis
 * TOUS les fichiers `'use client'` et échoue si l'un d'eux remonte jusqu'ici. C'est ce garde, et lui seul, qui regarde
 * ce que le navigateur devra charger — `npm test` ne construit aucune page.
 *
 * CE QU'IL FAUT FAIRE quand un écran a besoin de quelque chose qui vit à côté du SQL : sortir la partie PURE (types,
 * constantes, fonctions sans I/O) dans un module sans aucun import, et n'atteindre le SQL que par une route API.
 * Exemple en place : `app/lib/gestion/rechercheTermes.ts` (pur) face à `rechercheBoite.ts` (SQL).
 */
import { Pool, type PoolClient, QueryResult, QueryResultRow } from "pg";
import "dotenv/config";
import { poolContextuel } from "./plafondAnalyse";
import "./typesDate"; // dates sans fuseau lues à l'heure de Paris, quelle que soit la machine (lot PRÉPARATION-PORTABILITÉ)

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL manquant — vérifie le fichier .env à la racine du repo.");
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Filet de sûreté pg (robustesse) : un client INACTIF du pool peut émettre 'error' (coupure réseau / arrêt du
// backend). Sans écouteur, cet 'error' d'EventEmitter est NON CAPTÉ → Node fait tomber TOUT le process. On le
// journalise ; pg retire le client mort du pool, les requêtes suivantes rouvrent une connexion. Aucun autre effet.
pool.on('error', (e) => { console.error('[db/client] erreur pool pg (client inactif)', e); });

/**
 * Porte UNIQUE d'accès à la base pour tout le code applicatif (384 fichiers).
 *
 * Routage : par défaut le pool applicatif ci-dessus, SANS plafond — comportement historique, requis par
 * les opérations légitimement longues (imports BD TOPO/cadastre/Sitadel, veille, relève IMAP, scripts).
 * EXCEPTION : à l'intérieur de `avecPlafondAnalyse()` (uniquement `POST /api/analyse`), le contexte
 * asynchrone impose le pool BORNÉ du chemin public — cf. `plafondAnalyse.ts`. Le choix se fait ICI, à la
 * porte, pour que les 7 modules du chemin public (origine/obstacles/faisceaux/…) restent INTOUCHÉS.
 */
export function query<R extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<QueryResult<R>> {
  return (poolContextuel() ?? pool).query<R>(text, params as never);
}

export async function closePool(): Promise<void> {
  await pool.end();
}

/** Fonction de requête transactionnelle passée à `withTransaction` (même signature que `query`). */
export type RequeteTx = <R extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
) => Promise<QueryResult<R>>;

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) UN CLIENT PRÊTÉ PAR LE POOL ÉCOUTE SES PROPRES ERREURS ═══════════════════════════════════════════════════
 *
 * LE PLANTAGE, LE SEUL DES 14 JOURS LUS (journal de svav-gestion-continu, 03/12/2026 à 07h00:33) : PostgreSQL a été redémarré par la mise
 * à jour automatique du système pendant une passe de la relève. Le client que la passe TENAIT (le verrou consultatif de session, pris sur
 * une connexion gardée toute la passe) a reçu « terminating connection due to administrator command » HORS requête. Le filet `pool.on('error')`
 * ci-dessus ne couvre que les clients INACTIFS du pool : pour un client prêté, `pg` émet 'error' sur le CLIENT lui-même — et sans écouteur,
 * Node arrête le processus (« Unhandled 'error' event … Emitted 'error' event on Client instance », code de sortie 1 ; systemd l'a relancé 60 s
 * plus tard). Le 09/12 à 06h19, la même coupure est tombée sur un client inactif : absorbée par le filet du pool. La différence tenait à
 * l'instant de la coupure, pas au code.
 *
 * ICI : tout client prêté reçoit un écouteur le temps du prêt. L'erreur est journalisée, le client marqué cassé et rendu DÉTRUIT au pool
 * (`release(true)` : `pg` ne le réutilise pas) ; la requête en cours, elle, échoue comme avant par sa propre promesse, et l'appelant voit la
 * même erreur qu'aujourd'hui. Rien d'autre ne change.
 *
 * ⚠️ UN CLIENT SANS `on` (le client factice de l'essai annulé, `essaiAnnule.ts`, qui remplace `pool.connect` pour les itests) est rendu tel
 * quel : rien à écouter, rien à casser.
 */
export function surveillerClientPrete(client: PoolClient, usage: string): { casse: () => boolean; fin: () => void } {
  let rendu = false;
  if (typeof (client as unknown as { on?: unknown }).on !== 'function') {
    return { casse: () => false, fin: () => { if (!rendu) { rendu = true; client.release(); } } };
  }
  let casse = false;
  const surErreur = (e: Error) => {
    casse = true;
    console.error(`[db/client] erreur sur un client prêté (${usage}) — la connexion sera rendue détruite au pool`, e);
  };
  client.on('error', surErreur);
  return {
    casse: () => casse,
    fin: () => {
      if (rendu) return;
      rendu = true;
      client.off('error', surErreur);
      client.release(casse ? true : undefined);
    },
  };
}

/**
 * Exécute `fn` dans UNE transaction (BEGIN → COMMIT ; ROLLBACK complet si `fn` throw). Le client dédié
 * est toujours libéré (`finally`). Sert aux opérations multi-requêtes atomiques (ex. rollback d'édition
 * de curation) que le pool `query()` (auto-commit par appel) ne peut pas garantir seul.
 *
 * 🔴 (17/12/2026) le client écoute ses erreurs le temps de la transaction (`surveillerClientPrete`), et un ROLLBACK qui échoue parce que la
 * connexion est déjà perdue ne remplace plus l'erreur d'origine : c'est elle que l'appelant doit voir.
 */
export async function withTransaction<T>(fn: (q: RequeteTx) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  const garde = surveillerClientPrete(client, 'transaction');
  try {
    await client.query('BEGIN');
    const q: RequeteTx = (text, params) => client.query(text, params as never);
    const resultat = await fn(q);
    await client.query('COMMIT');
    return resultat;
  } catch (e) {
    try { await client.query('ROLLBACK'); }
    catch (r) { console.error('[db/client] ROLLBACK impossible (connexion perdue ?) — l’erreur d’origine est rendue', r); }
    throw e;
  } finally {
    garde.fin();
  }
}
