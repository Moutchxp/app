/**
 * Orchestration RÉUTILISABLE de l'ingestion Sitadel (chantier S11a) — extraite telle quelle de l'ancien
 * `app/scripts/sitadel-ingest.ts` (chantiers S2/S2b) pour être appelable par le CLI ET par le moteur `executerVeille`,
 * en RETOURNANT des compteurs (l'ancien `main()` ne faisait qu'imprimer). Le comportement est INCHANGÉ : mêmes
 * téléchargements, même garde-fou de complétude (S2b), mêmes filtres/mapping/UPSERT (`ingest.ts`, non touché), mêmes
 * logs console. Cette extraction est NEUTRE (prouvée par un re-run idempotent : « déjà présent / 0 nouveau »).
 *
 * N'INGÈRE QUE : aucun contact moteur/score/certificat/`batiment`. Ne charge PAS `.env` ni ne ferme le pool (c'est au CLI
 * appelant de le faire — cf. `app/lib/chargerEnv.ts` + `closePool`).
 */
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { query } from '../db/client';
import { enregistrements, enregistrementsBruts } from './csv';
import { type AccumEtat, accumInit, accumAjouter, agreger } from './agregerEtat';
import {
  type Dossier, type LigneBrute, type Requete,
  dansPerimetre, pcRetenu, pdRetenu, mapLignePC, mapLignePD, fusionnerPC, upserterDossier, csvParaitComplet,
} from './ingest';
import { appelerSource, type OptionsReprises } from './sourceExterieure';

/** Millésime de RÉFÉRENCE (S2, premier ingéré) — sert seulement de valeur par défaut à `fichiersMillesime`. ⚠️ Depuis
 *  S11a-FIX il n'est PLUS la cible figée de l'ingestion : `ingererMillesime` ingère le millésime DÉTECTÉ à distance. */
export const MILLESIME = '2026-06';
export const RIDS = {
  logements: '8b35affb-55fc-4c1f-915b-7750f974446a',
  locaux: 'f8f0700f-806c-40a7-83b1-f21cf507e7c4',
  pd: '1a9a2f0c-56fe-4e69-84a7-fbbda2121f02',
} as const;
const BASE_DIDO = 'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles';
export const urlDido = (rid: string): string => `${BASE_DIDO}/${rid}/csv`;
/** Endpoint de MÉTADONNÉES (JSON, quelques Ko) : donne `millesime`/`last_modified` SANS télécharger les ~880 Mo de CSV. */
export const urlMetadonneesDido = (rid: string): string => `${BASE_DIDO}/${rid}`;
export const DOSSIER_LOCAL = 'data/sitadel';

/** Chemins locaux des 3 CSV d'un millésime. */
export function fichiersMillesime(millesime: string = MILLESIME): { logements: string; locaux: string; pd: string } {
  return {
    logements: `${DOSSIER_LOCAL}/logements.${millesime}.csv`,
    locaux: `${DOSSIER_LOCAL}/locaux.${millesime}.csv`,
    pd: `${DOSSIER_LOCAL}/pd.${millesime}.csv`,
  };
}

/** Compteurs RÉELS d'un run d'ingestion (ce que l'ancien `main()` imprimait sans le retourner). */
export interface CompteursIngestion {
  millesime: string;
  millesimeId: number;
  lignesLues: number;
  dossiersRetenus: number;
  dossiersNouveaux: number;
  dossiersDejaConnus: number;
  dossiersMisAJour: number; // S12 : dossiers DÉJÀ CONNUS dont l'état a été rafraîchi (réapparus en 4/5/6, ou état-2 non retenu)
  dossiersAbsents: number;  // S12 : dossiers en base RÉELLEMENT retirés du fichier (vu_le_dernier_millesime <> courant)
  pc: number;
  pd: number;
}

const nn = (v: string | undefined): string | null => { const s = (v ?? '').trim(); return s === '' ? null : s; };

interface StatCommune { lu: number; retenu: number; nouveau: number; dejaConnu: number; adr: number; cad: number; }

const q: Requete = <R = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: R[] }> =>
  query(text, params) as unknown as Promise<{ rows: R[] }>;

/**
 * Millésime DISTANT + sa DATE DE PUBLICATION, LUS par les métadonnées DiDo (bon marché). `publieLe` = champ `published` (date à
 * laquelle les CSV deviennent téléchargeables — DiDo annonce le millésime AVANT de publier les fichiers) ; `null` si absent/illisible
 * (on retombe alors sur le comportement historique : on tente et on échoue si indisponible).
 */
export interface MillesimeDistant { millesime: string; publieLe: Date | null }
/** DiDo indisponible (5xx, délai, réseau) après les reprises → `SourceIndisponibleError` ; une réponse 4xx reste une erreur ordinaire. */
export async function millesimeDistantDido(reprises: OptionsReprises = {}): Promise<MillesimeDistant> {
  const res = await appelerSource('DiDo métadonnées', RIDS.logements, urlMetadonneesDido(RIDS.logements),
    { headers: { 'User-Agent': 'sansvisavis-sitadel-ingest' } }, reprises);
  if (!res.ok) throw new Error(`DiDo métadonnées HTTP ${res.status} pour rid ${RIDS.logements}`);
  const meta = (await res.json()) as { millesime?: unknown; published?: unknown };
  const mil = typeof meta.millesime === 'string' ? meta.millesime.trim() : '';
  if (mil === '') throw new Error('DiDo métadonnées : champ « millesime » absent ou vide');
  const publieLe = typeof meta.published === 'string' ? dateValide(meta.published) : null;
  return { millesime: mil, publieLe };
}

/** Parse une date ISO en Date, ou `null` si absente/illisible (jamais une exception : une métadonnée douteuse ne casse rien). PUR. */
export function dateValide(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Erreur DÉDIÉE : le millésime est ANNONCÉ mais ses CSV ne sont pas encore publiés (le serveur DiDo répond 400 avec une date de
 * disponibilité). Distincte d'une vraie panne → `executerVeille` la classe en `rien_a_faire`, pas en `echec`.
 */
export class DiDoIndisponibleError extends Error {
  constructor(public readonly rid: string, public readonly disponibleLe: Date) {
    super(`DiDo : données du millésime pas encore publiées (disponibles le ${disponibleLe.toISOString()}) pour rid ${rid}`);
    this.name = 'DiDoIndisponibleError';
  }
}

/**
 * Extrait la date de disponibilité d'un corps de réponse 400 DiDo (« … ne seront pas disponible avant 2026-08-28T06:45:00.000Z »).
 * Renvoie la Date si le corps est une indisponibilité DATÉE, sinon `null` (un 400 pour toute AUTRE raison reste une vraie panne). PUR.
 */
export function extraireDateIndisponibilite(corps: string): Date | null {
  let message = corps;
  try { const j = JSON.parse(corps) as { message?: unknown }; if (typeof j.message === 'string') message = j.message; } catch { /* pas du JSON : on cherche dans le texte brut */ }
  if (!/pas encore publi|pas disponible|ne seront pas disponible|not.*available/i.test(message)) return null; // 400 pour une autre raison
  const m = message.match(/(\d{4}-\d{2}-\d{2}T[\d:.]+Z)/);
  return m ? dateValide(m[1]) : null;
}

/** Nombre de champs d'une ligne CSV (via le VRAI tokenizer → guillemets/`;` internes corrects). */
async function nbChamps(ligne: string): Promise<number> {
  const src = (async function* () { yield ligne.endsWith('\n') ? ligne : `${ligne}\n`; })();
  for await (const rec of enregistrementsBruts(src)) return rec.length;
  return 0;
}

/**
 * Un fichier téléchargé est-il COMPLET ? Contrôle léger (en-tête + queue seulement, sans relire tout le fichier) :
 * la dernière ligne a-t-elle autant de champs que l'en-tête, et le fichier finit-il par un saut de ligne ? Capte la
 * troncature chunkée observée au 2026-06 (cf. `csvParaitComplet`).
 */
async function telechargementComplet(chemin: string): Promise<boolean> {
  const fh = await open(chemin, 'r');
  try {
    const { size } = await fh.stat();
    if (size === 0) return false;
    const tete = Buffer.alloc(Math.min(size, 65536));
    await fh.read(tete, 0, tete.length, 0);
    const entete = tete.toString('utf8').split('\n')[0];
    const queueLen = Math.min(size, 1_048_576);
    const queue = Buffer.alloc(queueLen);
    await fh.read(queue, 0, queueLen, size - queueLen);
    const texte = queue.toString('utf8');
    const lignesArr = texte.split('\n').filter((l) => l.length > 0);
    const derniere = lignesArr[lignesArr.length - 1] ?? '';
    return csvParaitComplet(await nbChamps(entete), await nbChamps(derniere), texte.endsWith('\n'));
  } finally {
    await fh.close();
  }
}

/**
 * Télécharge un CSV localement, EN REFUSANT toute troncature : téléchargement vers `.part`, vérification de complétude,
 * puis promotion atomique (rename) — sinon nouvel essai (jusqu'à 3). Un fichier déjà présent n'est réutilisé que s'il est
 * complet (sinon on le re-télécharge : c'est ce qui répare un cache tronqué). Échec après 3 essais → on JETTE plutôt que
 * d'ingérer des données partielles en silence.
 */
async function telecharger(rid: string, chemin: string): Promise<void> {
  if (existsSync(chemin) && (await telechargementComplet(chemin))) {
    console.log(`  ✓ complet, déjà présent : ${chemin}`);
    return;
  }
  const part = `${chemin}.part`;
  const MAX_ESSAIS = 3;
  for (let essai = 1; essai <= MAX_ESSAIS; essai++) {
    console.log(`  ↓ téléchargement ${chemin} (essai ${essai}/${MAX_ESSAIS}) …`);
    // DiDo indisponible (5xx, délai, réseau) après ses propres reprises → SourceIndisponibleError (la veille ne tombe pas en erreur).
    const res = await appelerSource('DiDo téléchargement', rid, urlDido(rid), { headers: { 'User-Agent': 'sansvisavis-sitadel-ingest' } });
    if (!res.ok || res.body === null) {
      // CEINTURE : un 400 dont le corps annonce une indisponibilité DATÉE = millésime pas encore publié (pas une panne).
      if (res.status === 400) { const dispo = extraireDateIndisponibilite(await res.text().catch(() => '')); if (dispo) throw new DiDoIndisponibleError(rid, dispo); }
      throw new Error(`DiDo HTTP ${res.status} pour rid ${rid}`);
    }
    await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(part));
    if (await telechargementComplet(part)) {
      await rename(part, chemin);
      console.log(`  ✓ complet : ${chemin}`);
      return;
    }
    console.warn(`  ⚠ téléchargement INCOMPLET (tronqué) de ${chemin} — nouvel essai`);
  }
  await rm(part, { force: true });
  throw new Error(
    `Téléchargement Sitadel incomplet (tronqué) après ${MAX_ESSAIS} essais pour ${chemin} — ` +
    `ingestion refusée pour ne pas ingérer de données partielles.`,
  );
}

/** Flux de lignes objet d'un CSV local (décodage UTF-8, parseur en flux). */
function lignes(chemin: string): AsyncGenerator<LigneBrute> {
  return enregistrements(createReadStream(chemin, { encoding: 'utf8' }));
}

/**
 * Ingère LE MILLÉSIME DEMANDÉ (celui détecté à distance — plus de constante figée : cf. S11a-FIX, où l'ancien pin
 * `MILLESIME='2026-06'` faisait diverger `millesime_ingere` de `millesime_detecte`) et RETOURNE ses compteurs. Corps
 * repris à l'identique de l'ancien `main()` (mêmes logs, même séquence, même garde-fou S2b), enrichi des seuls TOTAUX
 * nouveau/déjàconnu pour le retour. Les `RIDS` sont STABLES : le même datafile sert le CSV du millésime courant.
 */
export async function ingererMillesime(millesime: string): Promise<CompteursIngestion> {
  await mkdir(DOSSIER_LOCAL, { recursive: true });
  const fichiers = fichiersMillesime(millesime);
  console.log(`Sitadel — millésime ${millesime}`);
  await telecharger(RIDS.logements, fichiers.logements);
  await telecharger(RIDS.locaux, fichiers.locaux);
  await telecharger(RIDS.pd, fichiers.pd);

  // Millésime (get-or-create) + départements actifs.
  const mil = await q<{ id: number }>(
    `INSERT INTO sitadel_millesime (code, rid_logements, rid_locaux, rid_pd)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (code) DO UPDATE SET rid_logements = EXCLUDED.rid_logements, rid_locaux = EXCLUDED.rid_locaux,
       rid_pd = EXCLUDED.rid_pd, telecharge_a = now()
     RETURNING id`,
    [millesime, RIDS.logements, RIDS.locaux, RIDS.pd],
  );
  const millesimeId = mil.rows[0].id;
  const actifsRows = await q<{ departement: string }>(`SELECT DISTINCT departement FROM commune_perimetre WHERE actif`);
  const actifs = new Set(actifsRows.rows.map((r) => r.departement.trim()));
  console.log(`Départements actifs : ${[...actifs].sort().join(', ') || '(aucun)'}`);

  // S12 — Suivi d'état des dossiers DÉJÀ CONNUS (Option B). On charge les clés existantes (`type\tnum_dau`) ; quand une
  // ligne du fichier courant N'EST PAS RETENUE (état 4/5/6, ou état-2 non retenu) mais correspond à un dossier connu, on
  // RAFRAÎCHIT son état/dates SANS jamais l'insérer (la rétention des NOUVEAUX reste inchangée → neutralité).
  const connus = new Set<string>();
  {
    const r = await q<{ type: string; num_dau: string }>(`SELECT type, num_dau FROM sitadel_dossier`);
    for (const x of r.rows) connus.add(`${x.type}\t${x.num_dau}`);
  }
  // S12b — Accumulateur d'état par dossier : agrège TOUTES les lignes (retenues ET non retenues) d'un même NUM_DAU pour
  // écrire un état DÉTERMINISTE (règle dans `agregerEtat`), et non le hasard du dernier lu.
  const accum = new Map<string, AccumEtat>();
  const cumuler = (cle: string, r: LigneBrute, colEtat: 'ETAT_DAU' | 'ETAT_PD') => {
    let a = accum.get(cle);
    if (!a) { a = accumInit(); accum.set(cle, a); }
    accumAjouter(a, nn(r[colEtat]), nn(r.DATE_REELLE_DOC), nn(r.DATE_REELLE_DAACT));
  };

  const stats = new Map<string, StatCommune>();
  const stat = (comm: string): StatCommune => {
    let s = stats.get(comm);
    if (!s) { s = { lu: 0, retenu: 0, nouveau: 0, dejaConnu: 0, adr: 0, cad: 0 }; stats.set(comm, s); }
    return s;
  };
  let lignesLues = 0;

  // 1) PC : logements puis locaux → carte dédoublonnée par NUM_DAU (seuls les retenus du périmètre sont gardés).
  const pcParNum = new Map<string, Dossier>();
  for (const fichier of [fichiers.logements, fichiers.locaux]) {
    for await (const r of lignes(fichier)) {
      lignesLues++;
      const dep = (r.DEP_CODE ?? '').trim();
      if (!dansPerimetre(dep, actifs)) continue;
      stat((r.COMM ?? '').trim()).lu++;
      const num = (r.NUM_DAU ?? '').trim();
      if (num !== '') cumuler(`PC\t${num}`, r, 'ETAT_DAU'); // TOUTES les lignes (même non retenues) alimentent l'agrégat
      if (!pcRetenu(r)) continue;
      const d = mapLignePC(r);
      const existant = pcParNum.get(d.numDau);
      pcParNum.set(d.numDau, existant ? fusionnerPC(existant, d) : d);
    }
  }

  // 2) PD : dédoublonné par NUM_PD (namespace distinct des PC).
  const pdParNum = new Map<string, Dossier>();
  for await (const r of lignes(fichiers.pd)) {
    lignesLues++;
    const dep = (r.DEP_CODE ?? '').trim();
    if (!dansPerimetre(dep, actifs)) continue;
    stat((r.COMM ?? '').trim()).lu++;
    const num = (r.NUM_PD ?? '').trim();
    if (num !== '') cumuler(`PD\t${num}`, r, 'ETAT_PD');
    if (!pdRetenu(r)) continue;
    const d = mapLignePD(r);
    if (!pdParNum.has(d.numDau)) pdParNum.set(d.numDau, d);
  }

  // 3) UPSERT (PC puis PD) + compteurs par commune ET totaux. L'état/dates écrits sont l'AGRÉGAT DÉTERMINISTE de TOUTES
  //    les lignes du dossier (S12b), pas la dernière lue — la rétention (quels dossiers) est inchangée.
  const retenus = new Set<string>();
  const tousLesDossiers = [...pcParNum.values(), ...pdParNum.values()];
  let totalNouveau = 0;
  let totalDejaConnu = 0;
  for (const d of tousLesDossiers) {
    const cle = `${d.type}\t${d.numDau}`;
    retenus.add(cle);
    const agg = agreger(accum.get(cle) ?? accumInit());
    d.etatDau = agg.etatDau; d.etatAmbigu = agg.ambigu; d.dateDoc = agg.dateDoc; d.dateDaact = agg.dateDaact;
    const s = stat(d.codeInsee);
    s.retenu++;
    if (d.adrLibvoieTer !== null) s.adr++;
    if (d.secCadastre1 !== null) s.cad++;
    const { nouveau } = await upserterDossier(q, d, millesimeId, millesime);
    if (nouveau) { s.nouveau++; totalNouveau++; } else { s.dejaConnu++; totalDejaConnu++; }
  }
  const lignesRetenues = tousLesDossiers.length;

  // S12/S12b — Rafraîchissement d'état des dossiers DÉJÀ CONNUS NON retenus, réapparus dans le fichier courant. UPDATE
  // UNIQUEMENT (jamais d'INSERT) avec l'AGRÉGAT de leurs lignes → l'état devient déterministe, ils ne sont plus « absents »
  // et redeviennent proposables sauf annulé. Le nombre de RETENUS ne bouge pas.
  let dossiersMisAJour = 0;
  for (const [cle, a] of accum) {
    if (retenus.has(cle) || !connus.has(cle)) continue; // déjà upserté, ou dossier inconnu (jamais inséré) → ignoré
    const agg = agreger(a);
    const [type, num] = cle.split('\t');
    await q(
      `UPDATE sitadel_dossier SET etat_dau = $1, etat_ambigu = $2, date_doc = $3, date_daact = $4, vu_le_dernier_millesime = $5
       WHERE type = $6 AND num_dau = $7`,
      [agg.etatDau, agg.ambigu, agg.dateDoc, agg.dateDaact, millesime, type, num],
    );
    dossiersMisAJour += 1;
  }
  // Dossiers RÉELLEMENT absents = ni retenus ni rafraîchis ce passage (retirés du fichier Sitadel).
  const absentsRow = await q<{ n: number }>(
    `SELECT count(*)::int AS n FROM sitadel_dossier WHERE vu_le_dernier_millesime <> $1`, [millesime],
  );
  const dossiersAbsents = absentsRow.rows[0]?.n ?? 0;

  await q(`UPDATE sitadel_millesime SET lignes_lues = $1, lignes_retenues = $2 WHERE id = $3`,
    [lignesLues, lignesRetenues, millesimeId]);

  // 4) Sortie par commune (santé de S3 : remplissage adresse / cadastre).
  console.log('\ncommune    |     lu | retenu | nouveau | déjàconnu |  adr% | cad%');
  console.log('-----------+--------+--------+---------+-----------+-------+------');
  const pct = (n: number, d: number): string => (d === 0 ? '   —' : `${Math.round((100 * n) / d)}%`.padStart(4));
  for (const comm of [...stats.keys()].sort()) {
    const s = stats.get(comm)!;
    console.log(
      `${comm.padEnd(10)} | ${String(s.lu).padStart(6)} | ${String(s.retenu).padStart(6)} | ` +
      `${String(s.nouveau).padStart(7)} | ${String(s.dejaConnu).padStart(9)} | ${pct(s.adr, s.retenu)} | ${pct(s.cad, s.retenu)}`,
    );
  }
  const ambigusRow = await q<{ n: number }>(`SELECT count(*)::int AS n FROM sitadel_dossier WHERE etat_ambigu`);
  console.log(`\nTOTAL : ${lignesLues} lignes lues · ${lignesRetenues} dossiers retenus ` +
    `(PC ${pcParNum.size} + PD ${pdParNum.size}) · ${dossiersMisAJour} état(s) mis à jour · ${dossiersAbsents} absent(s) du fichier ` +
    `· ${ambigusRow.rows[0]?.n ?? 0} état(s) ambigu(s) · millésime ${millesime} (id ${millesimeId}).`);

  return {
    millesime, millesimeId, lignesLues, dossiersRetenus: lignesRetenues,
    dossiersNouveaux: totalNouveau, dossiersDejaConnus: totalDejaConnu,
    dossiersMisAJour, dossiersAbsents,
    pc: pcParNum.size, pd: pdParNum.size,
  };
}
