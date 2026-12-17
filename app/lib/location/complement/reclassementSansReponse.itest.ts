import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Client as ClientPg } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026) LA SÉQUENCE EXACTE DE LA PRODUCTION, EN BASE RÉELLE ═════════════════════════════════════════════════════════════════════════════
 * Production, demande n° 1, journal public : 22h09:25 création (bloc « Demande de décompte de charges annuelle » seul) ; 22h10:22 le propriétaire ouvre le lien ;
 * 22h11:07 « completee_agence » puis 22h11:08 « classer » (automatique) — la MINUTERIE de la Location (toutes les 5 minutes : serveur démarré à 21h46:07) ;
 * 22h11:20 « Envoyer » → « Ce lien n'est plus valide ». Le décompte ne MANQUE jamais sur la fiche : la règle l'a cru obtenu.
 * Ici : la base de RECETTE, dans UNE transaction ANNULÉE à la fin (rien n'est écrit, journal compris) — le code interne (reclassement, classement automatique)
 * passe par le même client (`db/client` redirigé : une transaction de l'application = un point de sauvegarde) ; la page publique, par le rôle
 * `svav_complement` et les VRAIES fonctions. Le stockage objet est doublé. À lancer seul (jamais toute la suite d'intégration) :
 *   npx vitest run --config vitest.integration.config.ts app/lib/location/complement/reclassementSansReponse.itest.ts
 */
const H = vi.hoisted(() => ({ c: null as unknown, n: 0 }));
vi.mock('../../db/client', () => {
  // 🔴 jamais un BEGIN / COMMIT / ROLLBACK de l'application sur la transaction de l'épreuve (un COMMIT l'écrirait pour de bon) : refusé, l'épreuve échoue
  const q = (text: string, params?: unknown[]) => {
    if (/^\s*(BEGIN|COMMIT|ROLLBACK|END|START\s+TRANSACTION)\b/i.test(text)) throw new Error(`épreuve : « ${text.trim().slice(0, 20)} » refusé (transaction annulée)`);
    return (H.c as ClientPg).query(text, params as never);
  };
  // un client du pool : ses BEGIN / COMMIT / ROLLBACK deviennent des points de sauvegarde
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
const { MESSAGE_DEMANDE_INACTIVE, MESSAGE_MERCI, MESSAGE_NEUTRE, MESSAGE_NON_TRANSMISES } = await import('./rendu');
const { reclasserDemandesOuvertes, aDemanderEncore } = await import('./traitementRepo');
const { classerDemandesTerminees } = await import('./validationRepo');
const { classerDemande } = await import('./suiviRepo');
const { ajouterEntreesAg, contexteAgDuLot } = await import('../agCoproprieteRepo');
type DepsPage = import('./pagePublique').DepsPage;

const URL_BASE = process.env.COMPLEMENT_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
const HOTE = 'recette.exemple.fr';
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]);
const c = new Client({ connectionString: URL_BASE });
H.c = c;
let pret = false;
let lot: { id: string; p: string } | undefined;
const publiques = fonctionsPubliques(() => async (sql, params) => ({ rows: (await c.query(sql, params as unknown[] | undefined)).rows as Record<string, unknown>[] }));
const AUTEUR = { id: null, libelle: 'itest reclassement' };

function depsReelles(): DepsPage {
  return {
    lire: publiques.lire, deposer: publiques.deposer, journaliser: publiques.journaliser, manquants: publiques.manquants,
    deposerAvecPieces: publiques.deposerAvecPieces, statut: publiques.statut, contact: publiques.contact, piecesDisponibles: publiques.pieces,
    stocker: async (octets) => ({ depose: true as const, cle: `location/complements/entrantes/${randomUUID()}.pdf`, taille: octets.byteLength,
      empreinte: createHash('sha256').update(octets).digest('hex') }),
    effacer: async () => {}, apresDepot: async () => {}, apresEchec: async () => {},
    maintenant: () => Date.now(), attendre: async () => {}, aujourdhui: () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }),
  };
}

/**
 * Une demande d'essai, ses rubriques et son jeton, comme la création les pose (sous l'utilisateur normal, dans la transaction annulée). `creeLe` : la date de
 * création (SQL), pour situer une AG enregistrée avant ou après elle (dans une transaction, `now()` ne bouge pas).
 */
async function nouvelleDemande(champs: readonly string[], creeLe = 'now()'): Promise<{ jeton: string; empreinte: Buffer; demande: number; jetonId: string }> {
  await c.query('RESET ROLE');
  const { jeton, empreinte } = genererJeton();
  const { rows: d } = await c.query<{ id: string }>(`INSERT INTO location_complement_demande (lot_id, proprietaire_id, destinataire_email, public_adresse, public_prenom, public_nom,
      champs, cree_par_libelle, cree_le) VALUES ($1, $2, 'test.reclassement@example.invalid', '1 rue _TEST RECLASSEMENT, 75000 Paris', 'Camille', '_TEST RECLASSEMENT',
      $3::text[], 'itest', ${creeLe}) RETURNING id::text`, [lot!.id, lot!.p, champs]);
  const id = Number(d[0]!.id);
  for (const k of champs) await c.query('INSERT INTO location_complement_champ (demande_id, cle) VALUES ($1, $2)', [id, k]);
  const { rows: j } = await c.query<{ id: string }>(`INSERT INTO location_complement_jeton (demande_id, empreinte, expire_le) VALUES ($1, $2, now() + interval '30 days') RETURNING id::text`,
    [id, empreinte]);
  return { jeton, empreinte, demande: id, jetonId: j[0]!.id };
}

/** La passe de la minuterie, pour CETTE demande : les deux étapes qui ont clos la demande n° 1 le 14/12 à 22h11:07 (sous l'utilisateur normal). */
async function passeDeLaMinuterie(demande: number): Promise<{ completees: number; classees: number }> {
  await c.query('RESET ROLE');
  return { completees: await reclasserDemandesOuvertes({ demandeId: demande }), classees: await classerDemandesTerminees({ demandeId: demande }) };
}

async function etat(demande: number, jetonId: string) {
  await c.query('RESET ROLE');
  const d = (await c.query<{ statut: string }>('SELECT statut FROM location_complement_demande WHERE id = $1', [demande])).rows[0]!;
  const champs = (await c.query<{ cle: string; etat: string }>('SELECT cle, etat FROM location_complement_champ WHERE demande_id = $1 ORDER BY cle', [demande])).rows
    .map((x) => `${x.cle}:${x.etat}`);
  const j = (await c.query<{ ferme_motif: string | null }>('SELECT ferme_motif FROM location_complement_jeton WHERE id = $1', [jetonId])).rows[0]!.ferme_motif;
  const r = Number((await c.query<{ n: string }>('SELECT count(*)::text AS n FROM location_complement_reponse WHERE demande_id = $1', [demande])).rows[0]!.n);
  const p = Number((await c.query<{ n: string }>('SELECT count(*)::text AS n FROM location_complement_piece WHERE demande_id = $1', [demande])).rows[0]!.n);
  return { statut: d.statut, champs, ferme: j, reponses: r, pieces: p };
}

async function envoiDecompte(jeton: string, empreinte: Buffer): Promise<Request> {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ csrf: signerCsrf(empreinte, Date.now()), site_web: '', decompteExercice: '2025', decompteAgo: '2026-06-12', commentaire: '' })) fd.append(k, v);
  fd.append('piece_decompteAgo', new File([PDF], 'Décompte charges 2025.pdf', { type: 'application/pdf' }));
  const brut = new Request(`https://${HOTE}/complement/${jeton}`, { method: 'POST', body: fd });
  const corps = new Uint8Array(await brut.arrayBuffer());
  return new Request(brut.url, { method: 'POST', body: corps, headers: { host: HOTE, origin: `https://${HOTE}`, 'content-type': brut.headers.get('content-type')!,
    'content-length': String(corps.byteLength) } });
}

beforeAll(async () => {
  vi.stubEnv('GESTION_JETON_CLE', randomBytes(32).toString('hex'));
  await c.connect();
  const { rows } = await c.query<{ ok: boolean; base: string }>(`SELECT current_database() AS base, EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement')
      AND coalesce((SELECT prosrc LIKE '%''decompteAgo''%' FROM pg_proc WHERE oid = to_regprocedure('complement_public_deposer_pieces(bytea, jsonb, text, jsonb, text, text)')), false)
      AND to_regclass('public.gestion_copropriete_ag') IS NOT NULL
      AND coalesce((SELECT prosrc LIKE '%''remplace''%' FROM pg_proc WHERE oid = to_regprocedure('complement_public_statut(bytea, text)')), false) AS ok`);
  pret = rows[0]?.ok === true;
  if (!pret) return;
  await c.query('BEGIN');
  // un bien d'immeuble (une AG s'y rattache), avec son propriétaire
  lot = (await c.query<{ id: string; p: string }>(`SELECT id::text, proprietaire_id::text AS p FROM gestion_annuaire_lot
    WHERE proprietaire_id IS NOT NULL AND adresse IS NOT NULL AND coalesce(categorie, '') NOT IN ('parking', 'box') AND coalesce(copropriete::text, '') <> 'false'
    ORDER BY id LIMIT 1`)).rows[0];
  if (lot === undefined) pret = false;
});

afterAll(async () => {
  await c.query('ROLLBACK').catch(() => undefined);
  await c.end();
  vi.unstubAllEnvs();
});

describe('🔴🔴 la minuterie ne clôt plus une demande dont le propriétaire n’a rien envoyé', () => {
  it('la base de recette porte les migrations et le rôle', () => {
    if (!pret) console.warn(`[reclassementSansReponse.itest] ${URL_BASE} : migration 560 ou 563, historique des AG ou rôle absent — épreuve non jouée.`);
    expect(pret).toBe(true);
  });

  it('LE CAS EXACT : le décompte seul — la passe de 22h11 ne touche à rien ; l’envoi de 22h11:20 est enregistré (« Merci »)', async () => {
    const { jeton, empreinte, demande, jetonId } = await nouvelleDemande(['decompteExercice', 'decompteAgo']);
    await c.query('SET LOCAL ROLE svav_complement');
    const g = await afficher(new Request(`https://${HOTE}/complement/${jeton}`, { headers: { host: HOTE } }), jeton, depsReelles());
    expect(g.status).toBe(200);
    // 22h11:07 — la passe de la minuterie
    expect(await passeDeLaMinuterie(demande)).toEqual({ completees: 0, classees: 0 });
    expect(await etat(demande, jetonId)).toEqual({ statut: 'en_attente', champs: ['decompteAgo:demande', 'decompteExercice:demande'], ferme: null, reponses: 0, pieces: 0 });
    // 🔴🔴 (Arno, 15/12/2026, b430960e) « exercice concerné » RETIRÉ (remplacé par la date de clôture des comptes) : une demande d'avant — celle-ci a la forme
    // de la demande n° 1 du 14/12 — le garde dans ses champs (ci-dessus, intact), mais ne le redemande plus : seule la date de l'AGO du décompte reste à demander
    expect(await aDemanderEncore({ id: demande, lot_id: Number(lot!.id), proprietaire_id: Number(lot!.p), champs: ['decompteExercice', 'decompteAgo'] }))
      .toEqual(['decompteAgo']);
    // 22h11:20 — « Envoyer mes informations »
    await c.query('SET LOCAL ROLE svav_complement');
    const r = await envoyer(await envoiDecompte(jeton, empreinte), jeton, depsReelles());
    const h = await r.text();
    expect([r.status, h.includes(MESSAGE_MERCI), h.includes(MESSAGE_NEUTRE)], h.slice(0, 300)).toEqual([200, true, false]);
    expect(await etat(demande, jetonId)).toMatchObject({ statut: 'en_attente', ferme: 'reponse', reponses: 1, pieces: 1 });
  });

  it('la dernière et la prochaine AGO, redemandées quand la fiche a déjà une AG (enregistrée AVANT la demande) : rien n’est clos ni marqué', async () => {
    await c.query('RESET ROLE');
    const ctx = await contexteAgDuLot(Number(lot!.id));
    expect(ctx?.immeuble).not.toBeNull();
    await ajouterEntreesAg((s, p) => c.query(s, p as never), { coproprieteId: ctx!.copropriete?.id ?? null, cle: ctx!.immeuble!.cle, lotId: Number(lot!.id), sortieId: null },
      [{ type: 'derniere', statut: 'officielle', date: '2026-06-12' }, { type: 'prochaine', statut: 'officielle', date: '2027-06-10' }], 'fiche_bien', AUTEUR);
    const { demande, jetonId } = await nouvelleDemande(['agoDerniere', 'agoProchaine'], "now() + interval '1 minute'");
    expect(await passeDeLaMinuterie(demande)).toEqual({ completees: 0, classees: 0 });
    expect(await etat(demande, jetonId)).toEqual({ statut: 'en_attente', champs: ['agoDerniere:demande', 'agoProchaine:demande'], ferme: null, reponses: 0, pieces: 0 });
  });

  it('🔴🔴 (563) l’agence CLASSE la demande pendant que le propriétaire remplit : sa page le dit ; à l’envoi, « non transmises », rien d’enregistré, l’envoi perdu journalisé', async () => {
    const { jeton, empreinte, demande, jetonId } = await nouvelleDemande(['decompteExercice', 'decompteAgo']);
    await c.query('RESET ROLE');
    expect(await classerDemande(demande, 'Autre motif : épreuve _TEST du lien fermé', AUTEUR)).toEqual({ etat: 'ok' });
    await c.query('SET LOCAL ROLE svav_complement');
    const g = await afficher(new Request(`https://${HOTE}/complement/${jeton}`, { headers: { host: HOTE } }), jeton, depsReelles());
    const hg = await g.text();
    expect([g.status, hg.includes(MESSAGE_DEMANDE_INACTIVE), hg.includes(MESSAGE_NEUTRE)]).toEqual([410, true, false]);
    const r = await envoyer(await envoiDecompte(jeton, empreinte), jeton, depsReelles());
    const h = await r.text();
    // 🔴🔴 (Arno, 17/12/2026) « … : cette demande n’est plus active. » — plus jamais « close »
    expect([r.status, h.includes(`${MESSAGE_NON_TRANSMISES} : cette demande n’est plus active.`), h.includes(MESSAGE_MERCI), h.includes(MESSAGE_NEUTRE)]).toEqual([410, true, false, false]);
    expect(await etat(demande, jetonId)).toMatchObject({ statut: 'classee', ferme: 'classee', reponses: 0, pieces: 0 });
    const journal = (await c.query<{ e: string }>(`SELECT evenement || ':' || coalesce(resultat, '') AS e FROM location_complement_journal WHERE demande_id = $1 ORDER BY id`, [demande])).rows.map((x) => x.e);
    expect(journal).toEqual(['classer:ok', 'ouverture:invalide', 'lecture_envoi:invalide', 'envoi:echec_close']);
  });

  it('🔴🔴 (Arno, 17/12/2026, 575) un lien d’avant fermé « remplacé » par une relance, sans réponse depuis : il s’ouvre de nouveau (le formulaire) — plus de page « lien remplacé »', async () => {
    const { jeton, jetonId } = await nouvelleDemande(['decompteExercice', 'decompteAgo']);
    await c.query('RESET ROLE');
    await c.query(`UPDATE location_complement_jeton SET ferme_le = now(), ferme_motif = 'remplace' WHERE id = $1`, [jetonId]);
    await c.query('SET LOCAL ROLE svav_complement');
    const g = await afficher(new Request(`https://${HOTE}/complement/${jeton}`, { headers: { host: HOTE } }), jeton, depsReelles());
    const hg = await g.text();
    expect([g.status, hg.includes('<form method="post"'), hg.includes(MESSAGE_NEUTRE)]).toEqual([200, true, false]);
  });

  it('CE QUI NE CHANGE PAS : l’agence enregistre l’AGO APRÈS la demande — la rubrique « complétée par l’agence », la demande complète', async () => {
    const { demande, jetonId } = await nouvelleDemande(['agoDerniere'], "now() - interval '1 day'");
    await c.query('RESET ROLE');
    const ctx = await contexteAgDuLot(Number(lot!.id));
    await ajouterEntreesAg((s, p) => c.query(s, p as never), { coproprieteId: ctx!.copropriete?.id ?? null, cle: ctx!.immeuble!.cle, lotId: Number(lot!.id), sortieId: null },
      [{ type: 'derniere', statut: 'officielle', date: '2026-06-13' }], 'fiche_bien', AUTEUR);
    const p = await passeDeLaMinuterie(demande);
    expect(p.completees).toBe(1);
    expect(await etat(demande, jetonId)).toMatchObject({ champs: ['agoDerniere:rempli_agence'], ferme: 'completee' });
  });
});
