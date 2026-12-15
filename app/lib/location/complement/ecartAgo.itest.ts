import { randomBytes } from 'node:crypto';
import type { Client as ClientPg } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026) LES DATES D'AGO PRÉ-REMPLIES ET L'ÉCART SIGNALÉ, EN BASE RÉELLE ═════════════════════════════════════════════════════════════
 * Arno : « si le propriétaire modifie la date déjà enregistrée, il faut l'indiquer dans le compte rendu/mail retourné par le propriétaire et cela doit aussi
 * être indiqué dans l'écran de suivi […] ; on peut donc de notre côté ignorer cette date si besoin, ou la confirmer et écraser la date de l'AGO de l'année
 * déjà enregistrée dans le système. »
 * Ici : la base de RECETTE (migration 565), dans UNE transaction ANNULÉE à la fin (rien n'est écrit, journal compris) ; chaque cas dans son point de
 * sauvegarde, annulé aussi. Le code interne passe par le même client (`db/client` redirigé : une transaction de l'application = un point de sauvegarde) ;
 * la page publique, par le rôle `svav_complement` et les VRAIES fonctions. Aucun mail ne part (envoi et récapitulatif doublés). À lancer seul :
 *   npx vitest run --config vitest.integration.config.ts app/lib/location/complement/ecartAgo.itest.ts
 */
const H = vi.hoisted(() => ({ c: null as unknown, n: 0 }));
vi.mock('../../db/client', () => {
  // 🔴 jamais un BEGIN / COMMIT / ROLLBACK de l'application sur la transaction de l'épreuve (un COMMIT l'écrirait pour de bon) : refusé, l'épreuve échoue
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
const { MESSAGE_MERCI } = await import('./rendu');
const { traiterReponsesEnAttente } = await import('./traitementRepo');
const { confirmerEcartAgo, ignorerEcartAgo, validerValeurs } = await import('./validationRepo');
const { datesAgoEnregistrees, noterPreRemplissage, preRemplissageAgo } = await import('./ecartAgoRepo');
const { MOTIF_ECART_A_TRANCHER } = await import('./ecartAgo');
const { ajouterEntreesAg, contexteAgDuLot } = await import('../agCoproprieteRepo');
type DepsPage = import('./pagePublique').DepsPage;

const URL_BASE = process.env.COMPLEMENT_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
const HOTE = 'recette.exemple.fr';
const c = new Client({ connectionString: URL_BASE });
H.c = c;
let pret = false;
let lot: { id: string; p: string } | undefined;
let connues: { derniere: string; prochaine: string } = { derniere: '', prochaine: '' };
const publiques = fonctionsPubliques(() => async (sql, params) => ({ rows: (await c.query(sql, params as unknown[] | undefined)).rows as Record<string, unknown>[] }));
const AUTEUR = { id: null, libelle: 'itest écart AGO' };
const recaps: { ecarts?: readonly { cle: string; enregistree: string; saisie: string }[] }[] = [];
// 🔴🔴 (Arno, 15/12/2026, après-midi) chaque mail parti (ici : l'accusé) est classé sur le bien — l'espion le note
const classements: { gmailId: string | null | undefined; lotId: number | null; sorte: string }[] = [];
// 🔴🔴 (Arno, 15/12/2026) le décompte reçu part aux destinataires réglés — l'espion note l'appel (le vrai envoi : `envoiDecompte.itest.ts`)
const envoisDecompte: { demandeId: number; reponseId: number }[] = [];
const DEPS_TRAITEMENT = {
  envoiDecompte: async (o: { demandeId: number; reponseId: number }) => { envoisDecompte.push(o); return null; },
  envoyer: async () => ({ ok: true as const, a: ['test.ecart.ago@example.invalid'], redirige: false, gmailId: 'g-itest-accuse' }),
  classer: async (o: { gmailId: string | null | undefined; lotId: number | null; sorte: 'demande' | 'relance' | 'redemande' | 'accuse' | 'recapitulatif' | 'decompte' }) => {
    classements.push(o); return { messageId: null, classe: false, motif: 'itest' }; },
  signature: async () => 'Gestion _TEST',
  recapitulatif: async (o: { ecarts?: readonly { cle: string; enregistree: string; saisie: string }[] }) => { recaps.push({ ecarts: o.ecarts }); return { etat: 'simule' }; },
};

function depsReelles(): DepsPage {
  return {
    lire: publiques.lire, deposer: publiques.deposer, journaliser: publiques.journaliser, manquants: publiques.manquants, deposerAvecPieces: publiques.deposerAvecPieces,
    statut: publiques.statut, contact: publiques.contact, piecesDisponibles: async () => false, valeurs: publiques.valeurs,
    apresDepot: async () => {}, apresEchec: async () => {}, maintenant: () => Date.now(), attendre: async () => {},
    aujourdhui: () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }),
  };
}

/** Une demande d'essai sur le bien, comme la création la pose (sous l'utilisateur normal), avec son pré-remplissage. */
async function nouvelleDemande(champs: readonly string[]): Promise<{ jeton: string; empreinte: Buffer; demande: number }> {
  await c.query('RESET ROLE');
  const { jeton, empreinte } = genererJeton();
  const { rows: d } = await c.query<{ id: string }>(`INSERT INTO location_complement_demande (lot_id, proprietaire_id, destinataire_email, public_adresse, public_prenom, public_nom,
      champs, cree_par_libelle, cree_le) VALUES ($1, $2, 'test.ecart.ago@example.invalid', '10 rue _TEST ECART AGO, 92400 Courbevoie', 'Camille', '_TEST ECART AGO',
      $3::text[], 'itest', now() - interval '1 hour') RETURNING id::text`, [lot!.id, lot!.p, champs]);
  const id = Number(d[0]!.id);
  for (const k of champs) await c.query('INSERT INTO location_complement_champ (demande_id, cle) VALUES ($1, $2)', [id, k]);
  await noterPreRemplissage((s, p) => c.query(s, p as never), id, await preRemplissageAgo(Number(lot!.id), champs));
  await c.query(`INSERT INTO location_complement_jeton (demande_id, empreinte, expire_le) VALUES ($1, $2, now() + interval '30 days')`, [id, empreinte]);
  return { jeton, empreinte, demande: id };
}

/** « Envoyer mes informations », par la page publique (rôle `svav_complement`), puis la reprise interne (utilisateur normal, mails doublés). */
async function repondre(r: { jeton: string; empreinte: Buffer }, champs: Record<string, string>): Promise<void> {
  await c.query('SET LOCAL ROLE svav_complement');
  const corps = new URLSearchParams({ csrf: signerCsrf(r.empreinte, Date.now()), site_web: '', commentaire: '', ...champs }).toString();
  const rep = await envoyer(new Request(`https://${HOTE}/complement/${r.jeton}`, { method: 'POST', body: corps, headers: { host: HOTE, origin: `https://${HOTE}`,
    'content-type': 'application/x-www-form-urlencoded', 'content-length': String(Buffer.byteLength(corps)) } }), r.jeton, depsReelles());
  const h = await rep.text();
  expect([rep.status, h.includes(MESSAGE_MERCI)], h.slice(0, 400)).toEqual([200, true]);
  await c.query('RESET ROLE');
  expect((await traiterReponsesEnAttente(DEPS_TRAITEMENT)).traitees).toBe(1);
}

async function champ(demande: number, cle: string) {
  await c.query('RESET ROLE');
  return (await c.query<{ etat: string; ecart: string | null; decision: string | null; par: string | null; pris: boolean }>(`SELECT etat, ecart_enregistree::text AS ecart,
    ecart_decision AS decision, ecart_decide_par AS par, pris_en_compte_le IS NOT NULL AS pris FROM location_complement_champ WHERE demande_id = $1 AND cle = $2`, [demande, cle])).rows[0]!;
}
const statut = async (demande: number): Promise<string> => (await c.query<{ s: string }>('SELECT statut AS s FROM location_complement_demande WHERE id = $1', [demande])).rows[0]!.s;
const journal = async (demande: number): Promise<string[]> => (await c.query<{ e: string }>(`SELECT evenement || ':' || coalesce(resultat, '') AS e FROM location_complement_journal
  WHERE demande_id = $1 AND evenement IN ('reponse', 'valider', 'ecart_ago', 'valider_auto') ORDER BY id`, [demande])).rows.map((x) => x.e);
const nbAg = async (): Promise<number> => Number((await c.query<{ n: string }>('SELECT count(*)::text AS n FROM gestion_copropriete_ag')).rows[0]!.n);
/** Un autre jour de la MÊME année que la date enregistrée, jamais dans le futur. */
const autreJourMemeAnnee = (d: string): string => `${d.slice(0, 8)}${d.slice(8, 10) === '01' ? '02' : '01'}`;
/** Chaque cas dans son point de sauvegarde, annulé ensuite (les cas ne se voient pas). */
async function isole(fn: () => Promise<void>): Promise<void> {
  await c.query('RESET ROLE');
  await c.query('SAVEPOINT cas');
  recaps.length = 0; classements.length = 0; envoisDecompte.length = 0;
  try { await fn(); } finally { await c.query('ROLLBACK TO SAVEPOINT cas'); }
}

beforeAll(async () => {
  vi.stubEnv('GESTION_JETON_CLE', randomBytes(32).toString('hex'));
  await c.connect();
  const { rows } = await c.query<{ ok: boolean }>(`SELECT current_database() = 'svav_recette'
      AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement')
      AND to_regprocedure('complement_public_valeurs(bytea)') IS NOT NULL
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'location_complement_champ' AND column_name = 'ecart_decision')
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'gestion_copropriete_ag' AND column_name = 'corrige_id') AS ok`);
  pret = rows[0]?.ok === true;
  if (!pret) return;
  await c.query('BEGIN');
  lot = (await c.query<{ id: string; p: string }>(`SELECT id::text, proprietaire_id::text AS p FROM gestion_annuaire_lot
    WHERE proprietaire_id IS NOT NULL AND adresse IS NOT NULL AND coalesce(categorie, '') NOT IN ('parking', 'box') AND coalesce(copropriete::text, '') <> 'false'
    ORDER BY id LIMIT 1`)).rows[0];
  if (lot === undefined) { pret = false; return; }
  // les AGO de la copropriété du bien : une dernière AGO tenue (il y a 5 jours) et une prochaine officielle (dans 5 jours) — dans la transaction annulée
  const ctx = await contexteAgDuLot(Number(lot.id));
  if (ctx === null || ctx.immeuble === null) { pret = false; return; }
  const { rows: j } = await c.query<{ avant: string; apres: string }>(`SELECT (current_date - 5)::text AS avant, (current_date + 5)::text AS apres`);
  await ajouterEntreesAg((s, p) => c.query(s, p as never), { coproprieteId: ctx.copropriete?.id ?? null, cle: ctx.immeuble.cle, lotId: Number(lot.id), sortieId: null },
    [{ type: 'derniere', statut: 'officielle', date: j[0]!.avant }, { type: 'prochaine', statut: 'officielle', date: j[0]!.apres }], 'fiche_bien', AUTEUR);
  const d = await datesAgoEnregistrees(Number(lot.id));
  if (d.derniere === null || d.prochaine === null) { pret = false; return; }
  connues = { derniere: d.derniere, prochaine: d.prochaine };
});

afterAll(async () => {
  await c.query('ROLLBACK').catch(() => undefined);
  await c.end();
  vi.unstubAllEnvs();
});

describe('🔴🔴 les dates d’AGO pré-remplies, l’écart signalé et tranché — en base de recette, rien n’est gardé', () => {
  it('la base de recette porte la 565, les corrections d’AG (481) et le rôle public', () => {
    if (!pret) console.warn(`[ecartAgo.itest] ${URL_BASE} : base, migration 565, 481 ou rôle absent — épreuve non jouée.`);
    expect(pret).toBe(true);
  });

  it('le lien part avec les dates CONNUES ; la page (rôle public, vraie fonction) les montre dans leurs champs', () => isole(async () => {
    const r = await nouvelleDemande(['agoDerniere', 'agoProchaine', 'decompteCloture', 'decompteAgo']);
    expect((await c.query<{ v: unknown }>('SELECT public_valeurs AS v FROM location_complement_demande WHERE id = $1', [r.demande])).rows[0]!.v)
      .toEqual({ agoDerniere: connues.derniere, agoProchaine: connues.prochaine, decompteAgo: connues.derniere });
    await c.query('SET LOCAL ROLE svav_complement');
    expect(await publiques.valeurs(r.empreinte)).toEqual({ agoDerniere: connues.derniere, agoProchaine: connues.prochaine, decompteAgo: connues.derniere });
    const html = await (await afficher(new Request(`https://${HOTE}/complement/${r.jeton}`, { headers: { host: HOTE } }), r.jeton, depsReelles())).text();
    expect(html).toContain(`name="agoDerniere" value="${connues.derniere}"`);
    expect(html).toContain(`name="agoProchaine" value="${connues.prochaine}"`);
    expect(html).toContain('data-pre-remplie="decompteAgo"');
    // un lien qui ne vaut plus rien : la base ne rend rien
    expect(await publiques.valeurs(Buffer.alloc(32))).toBeNull();
  }));

  it('🔴 une date DIFFÉRENTE : l’écart noté (rien n’est écrit sur la copropriété), dit au récapitulatif ; la demande reste en « Retour partiel »', () => isole(async () => {
    const saisie = autreJourMemeAnnee(connues.derniere);
    const avant = await nbAg();
    const r = await nouvelleDemande(['agoDerniere', 'agoProchaine']);
    await repondre(r, { agoDerniere: saisie, agoProchaine: connues.prochaine });
    expect(await champ(r.demande, 'agoDerniere')).toMatchObject({ etat: 'propose', ecart: connues.derniere, decision: null, pris: false });
    // la prochaine, identique : aucun écart — 🔴🔴 (Arno, 15/12/2026, après-midi) validée d'office
    expect(await champ(r.demande, 'agoProchaine')).toMatchObject({ etat: 'recu', ecart: null, pris: true });
    expect(recaps).toEqual([{ ecarts: [{ cle: 'agoDerniere', enregistree: connues.derniere, saisie }] }]);
    // tout est répondu, mais l'écart attend : jamais « Retour complet »
    expect(await statut(r.demande)).toBe('retour_partiel');
    expect(await nbAg()).toBe(avant);
    // « Tout valider » ne le tranche pas (il le dit) — il n'y a rien d'autre à valider
    const t = await validerValeurs(r.demande, null, AUTEUR);
    expect(t).toEqual({ etat: 'refus', motif: MOTIF_ECART_A_TRANCHER });
    expect(await champ(r.demande, 'agoDerniere')).toMatchObject({ etat: 'propose', decision: null });
    expect(await statut(r.demande)).toBe('retour_partiel');
  }));

  it('« Ignorer » : la date enregistrée est GARDÉE (aucune AG écrite), la décision journalisée (qui) ; la demande passe en « Retour complet »', () => isole(async () => {
    const saisie = autreJourMemeAnnee(connues.derniere);
    const r = await nouvelleDemande(['agoDerniere']);
    await repondre(r, { agoDerniere: saisie });
    const avant = await nbAg();
    expect(await ignorerEcartAgo(r.demande, 'agoDerniere', AUTEUR)).toEqual({ etat: 'ok', data: { valides: ['agoDerniere'], refus: [] } });
    expect(await champ(r.demande, 'agoDerniere')).toEqual({ etat: 'recu', ecart: connues.derniere, decision: 'ignoree', par: AUTEUR.libelle, pris: true });
    expect(await nbAg()).toBe(avant);
    expect((await datesAgoEnregistrees(Number(lot!.id))).derniere).toBe(connues.derniere);
    expect(await journal(r.demande)).toEqual(['reponse:retour_partiel', 'ecart_ago:ignoree']);
    expect(['completee', 'classee']).toContain(await statut(r.demande));
    // tranché : plus rien à trancher
    expect(await ignorerEcartAgo(r.demande, 'agoDerniere', AUTEUR)).toMatchObject({ etat: 'refus' });
  }));

  it('« Confirmer la nouvelle date » (même année) : l’AGO enregistrée est CORRIGÉE — une ligne de plus, l’ancienne gardée intacte ; journalisé', () => isole(async () => {
    const saisie = autreJourMemeAnnee(connues.derniere);
    const r = await nouvelleDemande(['agoDerniere']);
    await repondre(r, { agoDerniere: saisie });
    const anciennes = (await c.query<{ id: string }>(`SELECT id::text FROM gestion_copropriete_ag WHERE date_ag = $1::date AND lot_id = $2 AND saisie_par_libelle IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM gestion_copropriete_ag x WHERE x.corrige_id = gestion_copropriete_ag.id)`, [connues.derniere, lot!.id])).rows.map((x) => x.id);
    expect(anciennes.length).toBeGreaterThan(0);
    expect(await confirmerEcartAgo(r.demande, 'agoDerniere', AUTEUR)).toEqual({ etat: 'ok', data: { valides: ['agoDerniere'], refus: [] } });
    // la correction : la nouvelle date, qui désigne l'ancienne ; l'ancienne ligne reste en base, à sa date
    const corrections = (await c.query<{ date: string; corrige: string }>(`SELECT date_ag::text AS date, corrige_id::text AS corrige FROM gestion_copropriete_ag
      WHERE corrige_id = ANY($1::bigint[])`, [anciennes])).rows;
    expect(corrections.map((x) => x.date)).toEqual(anciennes.map(() => saisie));
    expect((await c.query<{ d: string }>('SELECT DISTINCT date_ag::text AS d FROM gestion_copropriete_ag WHERE id = ANY($1::bigint[])', [anciennes])).rows.map((x) => x.d))
      .toEqual([connues.derniere]);
    expect((await datesAgoEnregistrees(Number(lot!.id))).derniere).toBe(saisie);
    expect(await champ(r.demande, 'agoDerniere')).toEqual({ etat: 'recu', ecart: connues.derniere, decision: 'confirmee', par: AUTEUR.libelle, pris: true });
    expect(await journal(r.demande)).toEqual(['reponse:retour_partiel', 'valider:ok', 'ecart_ago:confirmee']);
    const g = (await c.query<{ t: string }>(`SELECT commentaire AS t FROM gestion_journal WHERE entite = 'annuaire_lot' AND entite_id = $1 AND action = 'location_derniere_ag'
      ORDER BY id DESC LIMIT 1`, [lot!.id])).rows[0]!.t;
    expect(g).toContain(`corrigée : ${connues.derniere} → ${saisie} (date donnée par le propriétaire, confirmée ; l’ancienne date reste dans l’historique des AG)`);
  }));

  it('🔴🔴 (Arno, 15/12/2026, après-midi) une date IDENTIQUE à la date enregistrée : aucun écart, VALIDÉE D’OFFICE (journalisé « identique, validée automatiquement »)', () => isole(async () => {
    const avant = await nbAg();
    const r = await nouvelleDemande(['agoDerniere']);
    await repondre(r, { agoDerniere: connues.derniere });
    expect(await champ(r.demande, 'agoDerniere')).toEqual({ etat: 'recu', ecart: null, decision: null, par: null, pris: true });
    expect((await c.query<{ par: string }>(`SELECT pris_en_compte_par AS par FROM location_complement_champ WHERE demande_id = $1 AND cle = 'agoDerniere'`, [r.demande])).rows[0]!.par)
      .toBe('Validation automatique (date identique à l’enregistrée)');
    expect(recaps).toEqual([{ ecarts: undefined }]);
    expect(await statut(r.demande)).toBe('completee');
    expect(await journal(r.demande)).toEqual(['valider_auto:identique', 'reponse:completee']);
    // 🔴🔴 l'accusé au propriétaire, parti : classé sur le bien ; le décompte éventuel de la réponse : aux destinataires réglés, aussitôt (une fois par réponse)
    expect(classements).toEqual([{ gmailId: 'g-itest-accuse', lotId: Number(lot!.id), sorte: 'accuse' }]);
    expect(envoisDecompte).toEqual([{ demandeId: r.demande, reponseId: expect.any(Number) }]);
    expect((await c.query<{ d: unknown }>(`SELECT detail AS d FROM location_complement_journal WHERE demande_id = $1 AND evenement = 'valider_auto'`, [r.demande])).rows[0]!.d)
      .toEqual({ cles: ['agoDerniere'], motif: 'identique, validée automatiquement' });
    // rien n'est écrit sur la copropriété (la date y est déjà)
    expect(await nbAg()).toBe(avant);
  }));
});
