import { randomBytes } from 'node:crypto';
import type { Client as ClientPg } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) LE LIEN SANS DURÉE DE VIE, FERMÉ APRÈS L'ENVOI — EN BASE RÉELLE ═════════════════════════════════════════════════════════════════════
 * « il ne faudrait pas de durée limite de vie du lien » : le lien reste valable tant que le propriétaire n'a pas cliqué « Envoyer » ; dès l'envoi, il ne permet
 * plus aucune modification. Ici : la base de RECETTE (migration 574 appliquée), dans UNE transaction ANNULÉE à la fin (rien n'est écrit, journal compris) ; le
 * code interne (classement, relance) passe par le même client (`db/client` redirigé : une transaction de l'application = un point de sauvegarde) ; la page
 * publique, par le rôle `svav_complement` et les VRAIES fonctions. Aucun mail ne part (envoi factice). À lancer seul (jamais toute la suite d'intégration) :
 *   npx vitest run --config vitest.integration.config.ts app/lib/location/complement/lienSansDuree.itest.ts
 */
const H = vi.hoisted(() => ({ c: null as unknown, n: 0 }));
vi.mock('../../db/client', () => {
  // jamais un BEGIN / COMMIT / ROLLBACK de l'application sur la transaction de l'épreuve (un COMMIT l'écrirait pour de bon) : refusé, l'épreuve échoue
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
const { genererJeton, signerCsrf } = await import('./jeton');
const { afficher, envoyer } = await import('./pagePublique');
const { fonctionsPubliques } = await import('./publicRepo');
const { jourParis, MESSAGE_DEJA_TRANSMIS, MESSAGE_DEMANDE_INACTIVE, MESSAGE_LIEN_REMPLACE, MESSAGE_MERCI, MESSAGE_NEUTRE, PHRASE_MODIFICATION, PHRASE_TRANSMETTRE } = await import('./rendu');
const { classerDemande } = await import('./suiviRepo');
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
const AUTEUR = { id: null, libelle: 'itest lien sans durée' };

function depsReelles(): DepsPage {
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
/** Le texte visible d'une page (sans style ni balises), blancs normalisés. */
const visible = (h: string): string => h.replace(/<style>[\s\S]*?<\/style>/g, ' ').replace(/<\/?(p|div|section|header|main|title)\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '')
  .replace(/\s+/g, ' ').trim();

/**
 * Une demande d'essai (le téléphone du propriétaire), son jeton et son échéance (SQL) — posés comme la création les pose, sous l'utilisateur normal, dans la
 * transaction annulée. `echeance` : « now() - interval '1 day' » simule un lien d'AVANT la décision, dont les 30 jours sont passés.
 */
async function nouvelleDemande(echeance: string): Promise<{ jeton: string; empreinte: Buffer; demande: number; jetonId: string }> {
  await c.query('RESET ROLE');
  const { jeton, empreinte } = genererJeton();
  const { rows: d } = await c.query<{ id: string }>(`INSERT INTO location_complement_demande (lot_id, proprietaire_id, destinataire_email, public_adresse, public_prenom, public_nom,
      champs, cree_par_libelle) VALUES ($1, $2, 'test.lien.ouvert@example.invalid', '9 rue _TEST LIEN OUVERT, 75011 Paris', 'Camille', '_TEST LIEN OUVERT',
      ARRAY['telephone'], 'itest') RETURNING id::text`, [lot!.id, lot!.p]);
  const id = Number(d[0]!.id);
  await c.query(`INSERT INTO location_complement_champ (demande_id, cle) VALUES ($1, 'telephone')`, [id]);
  const { rows: j } = await c.query<{ id: string }>(`INSERT INTO location_complement_jeton (demande_id, empreinte, expire_le) VALUES ($1, $2, ${echeance}) RETURNING id::text`,
    [id, empreinte]);
  return { jeton, empreinte, demande: id, jetonId: j[0]!.id };
}

async function etat(demande: number) {
  await c.query('RESET ROLE');
  const d = (await c.query<{ statut: string }>('SELECT statut FROM location_complement_demande WHERE id = $1', [demande])).rows[0]!;
  const jetons = (await c.query<{ ferme_motif: string | null; infini: boolean }>(
    'SELECT ferme_motif, NOT isfinite(expire_le) AS infini FROM location_complement_jeton WHERE demande_id = $1 ORDER BY id', [demande])).rows;
  const reponses = Number((await c.query<{ n: string }>('SELECT count(*)::text AS n FROM location_complement_reponse WHERE demande_id = $1', [demande])).rows[0]!.n);
  const journal = (await c.query<{ e: string }>(`SELECT evenement || ':' || coalesce(resultat, '') AS e FROM location_complement_journal WHERE demande_id = $1 ORDER BY id`, [demande]))
    .rows.map((x) => x.e);
  return { statut: d.statut, jetons, reponses, journal };
}

beforeAll(async () => {
  vi.stubEnv('GESTION_JETON_CLE', randomBytes(32).toString('hex'));
  // la relance exige la page publique « en service » (le rôle public joignable) : son adresse, sur la même base (aucune requête n'y passe ici)
  vi.stubEnv('DATABASE_URL_COMPLEMENT', (() => { const u = new URL(URL_BASE); u.username = 'svav_complement'; u.password = ''; return u.toString(); })());
  await c.connect();
  // 🔴 la 574 appliquée : la fonction de lecture ne lit plus `expire_le` ; et le rôle public
  const { rows } = await c.query<{ ok: boolean }>(`SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement')
      AND coalesce((SELECT prosrc NOT LIKE '%expire_le%' FROM pg_proc WHERE oid = to_regprocedure('complement_public_lire(bytea, text, text, text)')), false)
      AND coalesce((SELECT prosrc NOT LIKE '%expire_le%' FROM pg_proc WHERE oid = to_regprocedure('complement_public_statut(bytea, text)')), false) AS ok`);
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

describe('🔴🔴 (Arno, 17/12/2026) le lien sans durée de vie, fermé après l’envoi — base de recette, transaction annulée', () => {
  it('la base de recette porte la migration 574 et le rôle public', () => {
    if (!pret) console.warn(`[lienSansDuree.itest] ${URL_BASE} : migration 574, rôle svav_complement ou bien d’essai absent — épreuve non jouée.`);
    expect(pret).toBe(true);
  });

  it('un lien d’AVANT, dont les 30 jours sont passés : il s’ouvre (le formulaire), l’envoi passe (« Merci ») ; ensuite plus aucune modification — la page du lien servi, datée', async () => {
    const { jeton, empreinte, demande } = await nouvelleDemande("now() - interval '1 day'");
    await c.query('SET LOCAL ROLE svav_complement');
    const g = await afficher(get(jeton), jeton, depsReelles());
    expect([g.status, (await g.text()).includes('<form method="post"')]).toEqual([200, true]);
    const r = await envoyer(post(jeton, empreinte), jeton, depsReelles());
    const h = await r.text();
    expect([r.status, h.includes(MESSAGE_MERCI), h.includes(MESSAGE_NEUTRE)], visible(h).slice(0, 300)).toEqual([200, true, false]);
    const apres = await etat(demande);
    expect([apres.reponses, apres.jetons.map((x) => x.ferme_motif)]).toEqual([1, ['reponse']]);
    const fermeLe = (await c.query<{ le: Date }>('SELECT ferme_le AS le FROM location_complement_jeton WHERE demande_id = $1', [demande])).rows[0]!.le;
    // rouvert depuis le mail, puis renvoyé : la page du lien servi — jamais le formulaire, rien de redéposé
    await c.query('SET LOCAL ROLE svav_complement');
    for (const x of [await afficher(get(jeton), jeton, depsReelles()), await envoyer(post(jeton, empreinte), jeton, depsReelles())]) {
      const t = await x.text();
      expect(x.status).toBe(200);
      expect(t).not.toContain('<form');
      expect(visible(t)).toContain(`${MESSAGE_DEJA_TRANSMIS} le ${jourParis(fermeLe)}. ${PHRASE_MODIFICATION} `);
    }
    expect((await etat(demande)).reponses).toBe(1);
  });

  it('la base ne dit plus jamais « expire » : un lien ouvert à l’échéance passée se lit (« ok »), son état n’est pas « expiré »', async () => {
    const { empreinte } = await nouvelleDemande("now() - interval '40 days'");
    await c.query('SET LOCAL ROLE svav_complement');
    expect((await c.query<{ etat: string }>(`SELECT etat FROM public.complement_public_lire($1, 'ouverture', NULL, NULL)`, [empreinte])).rows[0]!.etat).toBe('ok');
    expect((await c.query<{ etat: string }>('SELECT etat FROM public.complement_public_statut($1, NULL)', [empreinte])).rows[0]!.etat).toBe('invalide');
  });

  it('fermée par l’agence (« Classer définitivement ») : « Cette demande n’est plus active » ; un envoi : non transmis, rien d’enregistré, l’échec journalisé', async () => {
    const { jeton, empreinte, demande } = await nouvelleDemande(`'infinity'::timestamptz`);
    await c.query('RESET ROLE');
    expect(await classerDemande(demande, 'Informations reçues par téléphone', AUTEUR)).toEqual({ etat: 'ok' });
    await c.query('SET LOCAL ROLE svav_complement');
    const g = await afficher(get(jeton), jeton, depsReelles());
    const hg = visible(await g.text());
    expect(g.status).toBe(410);
    expect(hg).toContain(`${MESSAGE_DEMANDE_INACTIVE} ${PHRASE_TRANSMETTRE} `);
    expect(hg).not.toMatch(/\bclose\b|\d\d\/\d\d\/\d{4}|_TEST LIEN OUVERT/i);
    const r = await envoyer(post(jeton, empreinte), jeton, depsReelles());
    expect([r.status, visible(await r.text()).includes('Vos informations n’ont pas pu être transmises au service gestion : cette demande n’est plus active.')]).toEqual([410, true]);
    const e = await etat(demande);
    expect([e.statut, e.jetons.map((x) => x.ferme_motif), e.reponses]).toEqual(['classee', ['classee'], 0]);
    expect(e.journal).toContain('envoi:echec_close');
  });

  it('une RELANCE (le vrai code) pose un nouveau lien SANS échéance (« infinity ») ; l’ancien est remplacé — sa page le dit — et le mail ne parle d’aucune durée', async () => {
    const { jeton: ancien, demande } = await nouvelleDemande("now() + interval '30 days'");
    await c.query('RESET ROLE');
    const mails: MailComplement[] = [];
    const r = await envoyerRelance(demande, AUTEUR, { manuelle: true, signature: async () => '',
      envoyer: async (m) => { mails.push(m); return { ok: true as const, a: m.a, redirige: false, simule: true as const, gmailId: null }; } });
    expect(r).toEqual({ etat: 'ok' });
    const e = await etat(demande);
    expect(e.jetons).toEqual([{ ferme_motif: 'remplace', infini: false }, { ferme_motif: null, infini: true }]);
    expect(mails).toHaveLength(1);
    expect(`${mails[0]!.texte} ${visible(mails[0]!.html)}`).not.toMatch(/\b\d+\s*jours?\b|valable|expir|échéance|durée/i);
    await c.query('SET LOCAL ROLE svav_complement');
    const g = await afficher(get(ancien), ancien, depsReelles());
    expect([g.status, (await g.text()).includes(MESSAGE_LIEN_REMPLACE)]).toEqual([410, true]);
  });
});
