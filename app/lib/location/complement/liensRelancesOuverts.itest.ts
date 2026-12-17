import { randomBytes } from 'node:crypto';
import type { Client as ClientPg } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) LES LIENS DES MAILS PRÉCÉDENTS RESTENT OUVERTS ; LA PREMIÈRE RÉPONSE LES FERME TOUS — EN BASE RÉELLE ═════════════════════════════
 * « il faudrait le rendre inopérant à partir du moment où il a été utilisé » : à une relance, les liens d'avant restent ouverts (plus de « lien remplacé ») ;
 * la première réponse, par n'importe lequel d'entre eux, les ferme tous. Les liens déjà « remplacés » (avant la 575) redeviennent valables tant qu'aucune réponse
 * n'est arrivée depuis — sans qu'aucune ligne soit réécrite. Ici : la base de RECETTE (575 appliquée), dans UNE transaction ANNULÉE (rien n'est écrit, journal
 * compris) ; le code interne (la relance) par le même client (`db/client` redirigé) ; la page publique par le rôle `svav_complement` et les VRAIES fonctions.
 * Aucun mail ne part (envoi factice). À lancer seul :
 *   npx vitest run --config vitest.integration.config.ts app/lib/location/complement/liensRelancesOuverts.itest.ts
 */
const H = vi.hoisted(() => ({ c: null as unknown, n: 0 }));
vi.mock('../../db/client', () => {
  const q = (text: string, params?: unknown[]) => {
    if (/^\s*(BEGIN|COMMIT|ROLLBACK|END|START\s+TRANSACTION)\b/i.test(text)) throw new Error(`épreuve : « ${text.trim().slice(0, 20)} » refusé (transaction annulée)`);
    return (H.c as ClientPg).query(text, params as never);
  };
  const client = () => {
    const pile: string[] = [];
    return {
      query: (text: string, params?: unknown[]) => {
        const t = text.trim().replace(/;$/, '').toUpperCase();
        if (t === 'BEGIN') { const n = `app_cx_${(H.n += 1)}`; pile.push(n); return (H.c as ClientPg).query(`SAVEPOINT ${n}`); }
        if (t === 'COMMIT') { const n = pile.pop(); return n === undefined ? Promise.resolve({ rows: [] }) : (H.c as ClientPg).query(`RELEASE SAVEPOINT ${n}`); }
        if (t === 'ROLLBACK') { const n = pile.pop(); return n === undefined ? Promise.resolve({ rows: [] }) : (H.c as ClientPg).query(`ROLLBACK TO SAVEPOINT ${n}`); }
        return q(text, params);
      },
      release: () => undefined,
    };
  };
  return {
    query: q,
    pool: { query: q, connect: async () => client() },
    closePool: async () => undefined,
    withTransaction: async <T,>(fn: (x: typeof q) => Promise<T>): Promise<T> => {
      const nom = `app_tx_${(H.n += 1)}`;
      await q(`SAVEPOINT ${nom}`);
      try { const r = await fn(q); await q(`RELEASE SAVEPOINT ${nom}`); return r; } catch (e) { await q(`ROLLBACK TO SAVEPOINT ${nom}`); throw e; }
    },
  };
});

const { Client } = await import('pg');
const { empreinteDe, genererJeton, signerCsrf } = await import('./jeton');
const { afficher, envoyer } = await import('./pagePublique');
const { fonctionsPubliques } = await import('./publicRepo');
const { jourParis, MESSAGE_DEJA_TRANSMIS, MESSAGE_MERCI, MESSAGE_NEUTRE } = await import('./rendu');
const { envoyerRelance } = await import('./traitementRepo');
type DepsPage = import('./pagePublique').DepsPage;
type MailComplement = import('./envoi').MailComplement;

const URL_BASE = process.env.COMPLEMENT_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
const HOTE = 'recette.exemple.fr';
const c = new Client({ connectionString: URL_BASE });
H.c = c;
let pret = false;
let lot: { id: string; p: string } | undefined;
const publiques = fonctionsPubliques(() => async (sql, params) => ({ rows: (await c.query(sql, params as unknown[] | undefined)).rows as Record<string, unknown>[] }));
const AUTEUR = { id: null, libelle: 'itest liens des relances ouverts' };

function deps(): DepsPage {
  return {
    lire: publiques.lire, deposer: publiques.deposer, journaliser: publiques.journaliser, manquants: publiques.manquants, statut: publiques.statut,
    contact: publiques.contact, valeurs: publiques.valeurs, bien: publiques.bien, piecesDisponibles: async () => false,
    apresDepot: async () => {}, apresEchec: async () => {},
    maintenant: () => Date.now(), attendre: async () => {}, aujourdhui: () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }),
  };
}
const get = (jeton: string): Request => new Request(`https://${HOTE}/complement/${jeton}`, { headers: { host: HOTE } });
const post = (jeton: string, empreinte: Buffer): Request => new Request(`https://${HOTE}/complement/${jeton}`, { method: 'POST',
  body: new URLSearchParams({ csrf: signerCsrf(empreinte, Date.now()), site_web: '', telephone: '06 11 22 33 44', commentaire: '' }).toString(),
  headers: { host: HOTE, origin: `https://${HOTE}`, 'content-type': 'application/x-www-form-urlencoded' } });
const visible = (h: string): string => h.replace(/<style>[\s\S]*?<\/style>/g, ' ').replace(/<\/?(p|div|section|header|main|title)\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '')
  .replace(/\s+/g, ' ').trim();
/** Ouvrir un lien (sous le rôle public) : le statut HTTP, le formulaire montré ou non, le texte visible. */
async function ouvrir(jeton: string): Promise<{ statut: number; formulaire: boolean; texte: string }> {
  await c.query('SET LOCAL ROLE svav_complement');
  const r = await afficher(get(jeton), jeton, deps());
  const h = await r.text();
  return { statut: r.status, formulaire: h.includes('<form method="post"'), texte: visible(h) };
}
/** Envoyer le formulaire par un lien (sous le rôle public). */
async function envoi(jeton: string, empreinte: Buffer): Promise<{ statut: number; texte: string }> {
  await c.query('SET LOCAL ROLE svav_complement');
  const r = await envoyer(post(jeton, empreinte), jeton, deps());
  return { statut: r.status, texte: visible(await r.text()) };
}

/** Une demande d'essai (le téléphone du propriétaire) et son premier lien, posés comme la création (sous l'utilisateur normal, transaction annulée). */
async function nouvelleDemande(): Promise<{ jeton: string; empreinte: Buffer; demande: number }> {
  await c.query('RESET ROLE');
  const { jeton, empreinte } = genererJeton();
  const { rows: d } = await c.query<{ id: string }>(`INSERT INTO location_complement_demande (lot_id, proprietaire_id, destinataire_email, public_adresse, public_prenom, public_nom,
      champs, cree_par_libelle, prochaine_relance_le) VALUES ($1, $2, 'test.liens.ouverts@example.invalid', '5 rue _TEST LIENS OUVERTS, 75011 Paris', 'Camille',
      '_TEST LIENS OUVERTS', ARRAY['telephone'], 'itest', now()) RETURNING id::text`, [lot!.id, lot!.p]);
  const id = Number(d[0]!.id);
  await c.query(`INSERT INTO location_complement_champ (demande_id, cle) VALUES ($1, 'telephone')`, [id]);
  await c.query(`INSERT INTO location_complement_jeton (demande_id, empreinte, expire_le) VALUES ($1, $2, 'infinity'::timestamptz)`, [id, empreinte]);
  return { jeton, empreinte, demande: id };
}
/** Un lien de plus, posé comme l'ANCIEN code le posait à une relance : le précédent fermé « remplace » (une ligne d'avant la 575). */
async function lienDAvantRemplace(demande: number, empreinteDuPrecedent: Buffer): Promise<{ jeton: string; empreinte: Buffer }> {
  await c.query('RESET ROLE');
  await c.query(`UPDATE location_complement_jeton SET ferme_le = now() - interval '1 hour', ferme_motif = 'remplace' WHERE empreinte = $1`, [empreinteDuPrecedent]);
  const { jeton, empreinte } = genererJeton();
  await c.query(`INSERT INTO location_complement_jeton (demande_id, empreinte, expire_le) VALUES ($1, $2, 'infinity'::timestamptz)`, [demande, empreinte]);
  return { jeton, empreinte };
}
async function liens(demande: number): Promise<{ motif: string | null }[]> {
  await c.query('RESET ROLE');
  return (await c.query<{ motif: string | null }>('SELECT ferme_motif AS motif FROM location_complement_jeton WHERE demande_id = $1 ORDER BY id', [demande])).rows;
}
async function reponses(demande: number): Promise<number> {
  await c.query('RESET ROLE');
  return Number((await c.query<{ n: string }>('SELECT count(*)::text AS n FROM location_complement_reponse WHERE demande_id = $1', [demande])).rows[0]!.n);
}

beforeAll(async () => {
  vi.stubEnv('GESTION_JETON_CLE', randomBytes(32).toString('hex'));
  vi.stubEnv('DATABASE_URL_COMPLEMENT', (() => { const u = new URL(URL_BASE); u.username = 'svav_complement'; u.password = ''; return u.toString(); })());
  await c.connect();
  const { rows } = await c.query<{ ok: boolean }>(`SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement')
      AND to_regprocedure('complement_public_lien_ouvert(timestamptz, text, bigint)') IS NOT NULL AS ok`);
  pret = rows[0]?.ok === true;
  if (!pret) return;
  await c.query('BEGIN');
  // un bien dont le propriétaire n'a AUCUN téléphone (la rubrique demandée manque vraiment : la relance la redemande)
  lot = (await c.query<{ id: string; p: string }>(`SELECT l.id::text, l.proprietaire_id::text AS p FROM gestion_annuaire_lot l
      JOIN gestion_annuaire_proprietaire p ON p.id = l.proprietaire_id AND p.supprime_le IS NULL
     WHERE NOT EXISTS (SELECT 1 FROM gestion_annuaire_contact k WHERE k.sujet = 'proprietaire' AND k.sujet_id = l.proprietaire_id AND k.sorte = 'telephone'
       AND k.absent_le IS NULL AND k.archive_le IS NULL AND btrim(k.valeur) <> '')
     ORDER BY l.id LIMIT 1`)).rows[0];
  if (lot === undefined) pret = false;
});

afterAll(async () => {
  await c.query('ROLLBACK').catch(() => undefined);
  await c.end();
  vi.unstubAllEnvs();
});

describe('🔴🔴 (Arno, 17/12/2026) les liens des relances restent ouverts ; la première réponse les ferme tous — base de recette, transaction annulée', () => {
  it('la base de recette porte la migration 575 et le rôle public', () => {
    if (!pret) console.warn(`[liensRelancesOuverts.itest] ${URL_BASE} : migration 575, rôle svav_complement ou bien d’essai absent — épreuve non jouée.`);
    expect(pret).toBe(true);
  });

  it('une VRAIE relance : le lien du premier mail reste ouvert ; une réponse par ce premier lien les ferme TOUS ; le nouveau lien dit « transmises »', async () => {
    const premier = await nouvelleDemande();
    const mails: MailComplement[] = [];
    expect(await envoyerRelance(premier.demande, AUTEUR, { manuelle: true, signature: async () => '',
      envoyer: async (m) => { mails.push(m); return { ok: true as const, a: m.a, redirige: false, simule: true as const, gmailId: null }; } })).toEqual({ etat: 'ok' });
    expect(await liens(premier.demande)).toEqual([{ motif: null }, { motif: null }]);
    const nouveau = /\/complement\/([A-Za-z0-9_-]{43})(?![A-Za-z0-9_/-])/.exec(mails[0]!.texte)![1]!;
    // les deux liens ouvrent le formulaire
    for (const j of [premier.jeton, nouveau]) expect(await ouvrir(j)).toMatchObject({ statut: 200, formulaire: true });
    // la réponse par le PREMIER lien
    const r = await envoi(premier.jeton, premier.empreinte);
    expect([r.statut, r.texte.includes(MESSAGE_MERCI)]).toEqual([200, true]);
    expect(await liens(premier.demande)).toEqual([{ motif: 'reponse' }, { motif: 'reponse' }]);
    // le NOUVEAU lien, ouvert puis envoyé : « … nous ont bien été transmises le … » — jamais le formulaire, rien de redéposé
    const { rows: [f] } = await c.query<{ le: Date }>('SELECT max(ferme_le) AS le FROM location_complement_jeton WHERE demande_id = $1', [premier.demande]);
    const o = await ouvrir(nouveau);
    expect([o.statut, o.formulaire, o.texte.includes(`${MESSAGE_DEJA_TRANSMIS} le ${jourParis(f!.le)}.`)]).toEqual([200, false, true]);
    const e = await envoi(nouveau, empreinteDe(nouveau)!);
    expect([e.statut, e.texte.includes(MESSAGE_DEJA_TRANSMIS), e.texte.includes(MESSAGE_NEUTRE)]).toEqual([200, true, false]);
    expect(await reponses(premier.demande)).toBe(1);
  });

  it('un lien d’AVANT fermé « remplacé » (ancien code), sans réponse depuis : il s’ouvre de nouveau et sert ; sa réponse ferme le lien plus récent', async () => {
    const a = await nouvelleDemande();
    const b = await lienDAvantRemplace(a.demande, a.empreinte);
    expect(await ouvrir(a.jeton)).toMatchObject({ statut: 200, formulaire: true });
    const r = await envoi(a.jeton, a.empreinte);
    expect([r.statut, r.texte.includes(MESSAGE_MERCI)]).toEqual([200, true]);
    // la ligne d'avant n'est pas réécrite ; le lien plus récent est fermé par la réponse
    expect(await liens(a.demande)).toEqual([{ motif: 'remplace' }, { motif: 'reponse' }]);
    // l'un et l'autre, rouverts : la page du lien qui a servi ; aucune seconde réponse possible
    for (const x of [a, b]) {
      const o = await ouvrir(x.jeton);
      expect([o.statut, o.formulaire, o.texte.includes(MESSAGE_DEJA_TRANSMIS)]).toEqual([200, false, true]);
      const e = await envoi(x.jeton, x.empreinte);
      expect([e.statut, e.texte.includes(MESSAGE_DEJA_TRANSMIS)]).toEqual([200, true]);
    }
    expect(await reponses(a.demande)).toBe(1);
  });

  it('un lien d’AVANT « remplacé », une réponse arrivée DEPUIS par le lien plus récent : il est fermé — « transmises », à la date de cette réponse', async () => {
    const a = await nouvelleDemande();
    const b = await lienDAvantRemplace(a.demande, a.empreinte);
    const r = await envoi(b.jeton, b.empreinte);
    expect([r.statut, r.texte.includes(MESSAGE_MERCI)]).toEqual([200, true]);
    await c.query('RESET ROLE'); // (le rôle public n'a AUCUN droit sur les tables : la lecture de contrôle se fait sous l'utilisateur normal)
    const { rows: [rep] } = await c.query<{ le: Date }>('SELECT recu_le AS le FROM location_complement_reponse WHERE demande_id = $1', [a.demande]);
    const o = await ouvrir(a.jeton);
    expect([o.statut, o.formulaire, o.texte.includes(`${MESSAGE_DEJA_TRANSMIS} le ${jourParis(rep!.le)}.`)]).toEqual([200, false, true]);
    await c.query('SET LOCAL ROLE svav_complement');
    expect((await c.query<{ etat: string }>('SELECT etat FROM public.complement_public_statut($1, NULL)', [a.empreinte])).rows[0]!.etat).toBe('deja_recu');
    expect(await reponses(a.demande)).toBe(1);
  });
});
