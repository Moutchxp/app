import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) LA RÈGLE MONGA SUR UN ÉVÉNEMENT CRÉÉ PAR LE BOUTON — POINT 4 ═════════════════════════════
 *
 * DEMANDE : « Réutilise la règle existante, sans la réécrire : un événement créé par le bouton, auquel est rattaché
 * ensuite un mail Monga dont le nom de dossier diffère, prend le nom du dossier Monga, exactement comme aujourd'hui. »
 *
 * RIEN N'EST MODIFIÉ DANS LA RÈGLE : ce fichier n'ajoute que des épreuves. Elles font tourner le VRAI code, bout à bout,
 * sur une base tenue en mémoire (rien n'est écrit nulle part) :
 *   · la création par le bouton (`creerEvenementSansMail`), la vraie ;
 *   · le clic « Relier à cet événement » de l'encart Monga (`relierLaReference`), le vrai — avec le vrai renommage
 *     (`modifierEvenement`) et le vrai classement du mail Monga dans l'événement (`deplacerMessage`) ;
 *   · l'« Annuler » (`delierLaReference`), le vrai.
 *
 * CE QUE LA RÈGLE FAIT AUJOURD'HUI, ET QU'ELLE FAIT DONC AUSSI ICI :
 *   · relié par l'encart Monga (qui annonce « Le nom deviendra … ») → l'événement PREND le libellé Monga, l'ancien nom est
 *     gardé (journal, et sur le lien) ;
 *   · même nom → rien n'est renommé ;
 *   · mail Monga rattaché par le geste ordinaire « Lier ce mail » → le lien est posé, le nom NE change PAS (rien n'a été
 *     annoncé) ;
 *   · « Annuler » → l'ancien nom revient.
 *
 * 🔴 ET CE QUI REND LA RÈGLE POSSIBLE SUR UN ÉVÉNEMENT SANS MAIL : le classement Monga cherche les biens de l'événement
 * dans ses PARTIES d'abord (`biensDeLEvenement`) — et le bouton écrit la partie « lot ». Sans elle, le mail Monga serait
 * refusé (« événement sans bien »).
 */
const REF = 'MNG-31001';
const NOM_MONGA = 'Dégât des eaux cuisine — recherche de fuite';
const TITRE_BOUTON = '_TEST fuite sous l’évier';
const MAIL_MONGA = 700;
const ARNO = { id: 7, libelle: 'a.jorel@sansvisavis.com' };
const LOT = [{ sorte: 'lot' as const, cle: '900', libelle: '12 rue _TEST — lot 900' }];

interface Evt { id: number; reference: string; objet: string; etat: string; demandeur_nom: null; demandeur_email: null; adresse_libre: null }
const base = {
  compteur: 60,
  evenements: new Map<number, Evt>(),
  parties: [] as { evenementId: number; sorte: string; cle: string }[],
  liens: [] as { id: number; reference: string; evenementId: number; nomAvant: string | null; retire: boolean }[],
  affectations: [] as { id: number; messageId: number; evenementId: number; motif: string; actif: boolean }[],
  journal: [] as { sql: string; params: unknown[] }[],
};
const lienVivant = () => base.liens.find((l) => l.reference === REF && !l.retire);

/** La base en mémoire : chaque requête du vrai code est reconnue à son sens, sur sa forme normalisée. */
const query = async (brut: string, p: unknown[] = []): Promise<{ rows: unknown[]; rowCount: number }> => {
  const sql = brut.replace(/\s+/g, ' ');
  const rend = (rows: unknown[]) => ({ rows, rowCount: rows.length });
  if (sql.includes('INSERT INTO gestion_compteur')) { base.compteur += 1; return rend([{ dernier: base.compteur }]); }
  if (sql.includes('INSERT INTO gestion_evenement (')) {
    const id = base.compteur;
    base.evenements.set(id, { id, reference: String(p[0]), objet: String(p[1]), etat: 'a_traiter', demandeur_nom: null, demandeur_email: null, adresse_libre: null });
    return rend([{ id }]);
  }
  if (sql.includes('INSERT INTO gestion_journal')) { base.journal.push({ sql, params: p }); return rend([]); }
  if (sql.includes('INSERT INTO gestion_evenement_partie')) { base.parties.push({ evenementId: Number(p[0]), sorte: String(p[1]), cle: String(p[2]) }); return rend([]); }
  if (sql.includes('INSERT INTO gestion_monga_lien')) {
    if (lienVivant() !== undefined) { if (sql.includes('ON CONFLICT')) return rend([]); throw new Error('index unique : référence déjà reliée'); }
    const id = base.liens.length + 1;
    base.liens.push({ id, reference: String(p[0]), evenementId: Number(p[1]), nomAvant: sql.includes('nom_avant') ? (p[5] as string | null) : null, retire: false });
    return rend([{ id }]);
  }
  if (sql.includes('UPDATE gestion_monga_lien')) { const l = base.liens.find((x) => x.id === Number(p[0])); if (l) l.retire = true; return rend([]); }
  if (sql.includes('INSERT INTO gestion_affectation')) {
    const id = base.affectations.length + 1;
    base.affectations.push({ id, messageId: Number(p[2]), evenementId: Number(p[1]), motif: String(p[3]), actif: true });
    return rend([{ id }]);
  }
  if (sql.includes('UPDATE gestion_affectation SET actif = false') && sql.includes('WHERE message_id = $1 AND actif RETURNING')) {
    const a = base.affectations.find((x) => x.messageId === Number(p[0]) && x.actif);
    if (a === undefined) return rend([]);
    a.actif = false;
    return rend([{ id: a.id, evenement_id: a.evenementId }]);
  }
  if (sql.includes('UPDATE gestion_evenement SET objet = $2')) { base.evenements.get(Number(p[0]))!.objet = String(p[1]); return rend([]); }
  /* ⚠️ DES COPIES, comme une vraie base : rendre la ligne elle-même ferait changer « l'avant » du journal avec l'UPDATE qui suit. */
  if (sql.includes('FROM gestion_evenement WHERE id = $1 FOR UPDATE')) { const e = base.evenements.get(Number(p[0])); return rend(e ? [{ ...e }] : []); }
  if (sql.includes('SELECT objet, etat FROM gestion_evenement WHERE id')) { const e = base.evenements.get(Number(p[0])); return rend(e ? [{ ...e }] : []); }
  if (sql.includes('SELECT reference FROM gestion_evenement WHERE id')) { const e = base.evenements.get(Number(p[0])); return rend(e ? [{ reference: e.reference }] : []); }
  /* la lecture Monga la plus récente de la référence : ce qu'on a sous les yeux en cliquant */
  if (sql.includes('SELECT mm.libelle, mm.adresse, mm.lien_mission FROM gestion_monga_mail mm')) return rend([{ libelle: NOM_MONGA, adresse: '12 rue _TEST, 75011 PARIS', lien_mission: null }]);
  if (sql.includes('SELECT DISTINCT mm.reference FROM gestion_monga_mail mm WHERE mm.message_id')) return rend([{ reference: REF }]);
  if (sql.includes('FROM gestion_monga_lien l JOIN gestion_evenement e')) {
    const l = lienVivant();
    return rend(l ? [{ evenement_id: l.evenementId, reference_evenement: base.evenements.get(l.evenementId)!.reference }] : []);
  }
  if (sql.includes('FROM gestion_monga_lien WHERE reference = $1 AND retire_le IS NULL')) {
    const l = lienVivant();
    return rend(l ? [{ id: String(l.id), evenement_id: String(l.evenementId), nom_avant: l.nomAvant }] : []);
  }
  /* l'état du mail Monga : ni à la corbeille, ni interne, sans bien encore */
  if (sql.includes('corbeille_le IS NOT NULL')) return rend([{ recu_le: '2026-12-09', corbeille: false, a_un_bien: false, interne: false }]);
  /* 🔴 les biens de l'événement : ses PARTIES d'abord — c'est ce qui fait tenir un événement sans mail */
  if (sql.includes('des_parties')) return rend(base.parties.filter((x) => x.evenementId === Number(p[0]) && x.sorte === 'lot').map((x) => ({ cle: x.cle })));
  if (sql.includes('FROM gestion_message WHERE id = $1 FOR UPDATE')) return rend([{ id: Number(p[0]), fil_id: 70, objet: `Monga ${REF}` }]);
  if (sql.includes('FROM gestion_affectation WHERE message_id = $1 AND actif FOR UPDATE')) {
    return rend(base.affectations.filter((x) => x.messageId === Number(p[0]) && x.actif).map((x) => ({ id: x.id, evenement_id: x.evenementId })));
  }
  if (sql.includes('FROM gestion_affectation WHERE evenement_id = $1 AND actif AND message_id IS NOT NULL AND motif = $2')) {
    return rend(base.affectations.filter((x) => x.evenementId === Number(p[0]) && x.actif && x.motif === p[1]).map((x) => ({ message_id: String(x.messageId) })));
  }
  if (sql.includes('count(*)::int AS n FROM gestion_affectation WHERE evenement_id')) return rend([{ n: base.affectations.filter((x) => x.evenementId === Number(p[0]) && x.actif).length }]);
  return rend([]);
};
vi.mock('../db/client', () => ({
  query: (sql: string, p?: unknown[]) => query(sql, p),
  withTransaction: async (fn: (q: typeof query) => unknown) => fn(query),
}));
vi.mock('./schema', async (orig) => ({
  ...(await orig<typeof import('./schema')>()),
  mongaDisponible: async () => true, evenementQualifieDisponible: async () => true, rattacheDepuisDisponible: async () => true,
  deplacementsDeMailsDisponibles: async () => true, evenementConcerneDisponible: async () => true,
}));
/* Ce que le classement emprunte ailleurs est doublé : le rattachement du mail à son bien, et les personnes du bien. */
const rattacher = vi.fn(async (_o: { cible: { sorte: string; cle: string | null } }) => ({ ok: true as const, id: 1 }));
vi.mock('./rattachementRepo', () => ({ rattacher: (o: never) => rattacher(o), changerStatut: vi.fn(async () => ({ ok: true, id: 1 })) }));
vi.mock('./contactExterneRepo', () => ({
  personnesDesBiens: async () => [{ cle: '900', adresseComplete: '12 rue _TEST, 75011 PARIS', personnes: [] }],
  poserInterventions: vi.fn(async () => ({ ok: true, posees: 0, retirees: 0 })),
}));
vi.mock('./mongaRepo', () => ({
  /* le mail Monga : sa référence, son libellé, et l'événement auquel la référence est reliée (s'il y en a un) */
  mongaDuMail: async () => ({ reference: REF, libelle: NOM_MONGA, adresse: '12 rue _TEST, 75011 PARIS', lienMission: null, etape: 'devis_rappel',
    evenementId: lienVivant() === undefined ? null : String(lienVivant()!.evenementId) }),
  mailsDeLaReference: async () => [String(MAIL_MONGA)],
  lireEtGarderUnMail: async () => ({}),
  SQL_EST_MAIL_MONGA: '(true)',
}));

const gestes = await import('./gestes');
const { jourParis } = await import('./historiqueBien');
const monga = await import('./mongaClassement');
const { renommageAFaire, motifClassementMonga, motRenommageMonga } = await import('./monga');

beforeEach(() => {
  base.compteur = 60; base.evenements.clear(); base.parties.length = 0; base.liens.length = 0; base.affectations.length = 0; base.journal.length = 0;
  rattacher.mockClear();
});

/** Crée l'événement PAR LE BOUTON (sans mail), et rend son identifiant. */
async function creerParLeBouton(objet = TITRE_BOUTON): Promise<number> {
  /* 🔴🔴 (Arno, 10/12/2026, le soir) par le bouton, la date de début, la catégorie et l'urgence sont obligatoires. */
  const r = await gestes.creerEvenementSansMail({ objet, parties: LOT, debutLe: jourParis(new Date()), categorie: 'travaux', urgence: 'normale' }, ARNO);
  if (!r.ok || r.evenementId === undefined) throw new Error('création refusée');
  expect(base.affectations).toHaveLength(0);   // sans mail : aucune affectation à la naissance
  return r.evenementId;
}
const modifications = () => base.journal.filter((j) => j.params[2] === 'modification');

describe('🔴🔴 relié par l’encart Monga : l’événement créé par le bouton PREND le nom du dossier Monga', () => {
  it('le nom change, l’ancien est gardé (sur le lien et au journal), et le mail Monga entre dans l’événement', async () => {
    const id = await creerParLeBouton();
    expect(base.evenements.get(id)!.objet).toBe(TITRE_BOUTON);

    const r = await monga.relierLaReference({ reference: REF, evenementId: String(id), auteur: ARNO, messageId: String(MAIL_MONGA) });

    expect(r).toEqual({ ok: true, evenementId: String(id), reference: REF, renomme: NOM_MONGA, classes: 1 });
    /* ① le nom du dossier Monga a remplacé le titre saisi dans le formulaire du bouton */
    expect(base.evenements.get(id)!.objet).toBe(NOM_MONGA);
    /* ② l'ancien nom n'est pas perdu : sur le lien (pour « Annuler »), et au journal avec l'avant et l'après */
    expect(lienVivant()).toMatchObject({ reference: REF, evenementId: id, nomAvant: TITRE_BOUTON });
    expect(modifications()).toHaveLength(1);
    expect(modifications()[0].params.slice(3, 5)).toEqual([TITRE_BOUTON, NOM_MONGA]);
    expect(modifications()[0].params.slice(-2)).toEqual([7, 'a.jorel@sansvisavis.com']);
    /* ③ le mail Monga est rattaché à CET événement, par la porte existante, avec la signature du classement */
    expect(base.affectations).toEqual([{ id: 1, messageId: MAIL_MONGA, evenementId: id, motif: motifClassementMonga(REF), actif: true }]);
    /* ④ …et à son bien : celui que le bouton a écrit dans les PARTIES de l'événement */
    expect(rattacher.mock.calls.map((c) => `${c[0].cible.sorte}:${c[0].cible.cle}`)).toEqual(['lot:900']);
  });

  it('🔴 sans la partie « lot » que le bouton écrit, le mail Monga serait refusé (« événement sans bien »)', async () => {
    const id = await creerParLeBouton();
    base.parties.length = 0;   // on retire, pour l'épreuve, ce que le bouton a écrit
    const r = await monga.relierLaReference({ reference: REF, evenementId: String(id), auteur: ARNO, messageId: String(MAIL_MONGA) });
    expect(r).toMatchObject({ ok: true, classes: 0 });
    expect(base.affectations).toHaveLength(0);
  });

  it('le même nom des deux côtés : rien n’est renommé, et aucun nom d’avant n’est gardé', async () => {
    const id = await creerParLeBouton(NOM_MONGA);
    const r = await monga.relierLaReference({ reference: REF, evenementId: String(id), auteur: ARNO, messageId: String(MAIL_MONGA) });
    expect(r).toMatchObject({ ok: true, renomme: null, classes: 1 });
    expect(base.evenements.get(id)!.objet).toBe(NOM_MONGA);
    expect(lienVivant()!.nomAvant).toBeNull();
    expect(modifications()).toHaveLength(0);
  });

  it('« Annuler » remet l’ancien nom et sort le mail Monga de l’événement — comme pour tout événement', async () => {
    const id = await creerParLeBouton();
    await monga.relierLaReference({ reference: REF, evenementId: String(id), auteur: ARNO, messageId: String(MAIL_MONGA) });
    const r = await monga.delierLaReference({ reference: REF, auteur: ARNO });
    expect(r).toMatchObject({ ok: true, nomRemis: TITRE_BOUTON, mailsRemis: 1, evenementVide: true });
    expect(base.evenements.get(id)!.objet).toBe(TITRE_BOUTON);
    expect(lienVivant()).toBeUndefined();
    expect(base.affectations.filter((a) => a.actif)).toHaveLength(0);
    /* deux lignes au journal : l'aller et le retour */
    expect(modifications().map((j) => j.params.slice(3, 5))).toEqual([[TITRE_BOUTON, NOM_MONGA], [NOM_MONGA, TITRE_BOUTON]]);
  });
});

describe('🔴 rattaché par le geste ordinaire « Lier ce mail » : le lien est posé, le nom ne change pas — comme aujourd’hui', () => {
  it('rien n’a été annoncé : l’événement créé par le bouton garde son titre', async () => {
    const id = await creerParLeBouton();
    const r = await gestes.deplacerMessage(MAIL_MONGA, id, ARNO, undefined, { relierMonga: true });
    expect(r).toMatchObject({ ok: true, evenementId: id, monga: [{ reference: REF, issue: 'cree', evenementReference: null }] });
    expect(base.evenements.get(id)!.objet).toBe(TITRE_BOUTON);
    expect(lienVivant()).toMatchObject({ evenementId: id, nomAvant: null });
    expect(modifications()).toHaveLength(0);
    expect(base.affectations.filter((a) => a.actif).map((a) => [a.messageId, a.evenementId])).toEqual([[MAIL_MONGA, id]]);
  });
});

describe('🔴 la règle elle-même n’a pas été réécrite', () => {
  it('le nom à prendre : le libellé Monga s’il diffère, rien sinon (module pur, inchangé)', () => {
    expect(renommageAFaire(TITRE_BOUTON, NOM_MONGA)).toBe(NOM_MONGA);
    expect(renommageAFaire(NOM_MONGA, `  ${NOM_MONGA} `)).toBeNull();
    expect(renommageAFaire(TITRE_BOUTON, '   ')).toBeNull();
    expect(motRenommageMonga(NOM_MONGA)).toBe(`Le nom deviendra « ${NOM_MONGA} » (nom Monga). Ancien nom conservé dans l’historique.`);
  });
  it('une référence déjà reliée ailleurs n’est pas déplacée : le refus d’aujourd’hui', async () => {
    const premier = await creerParLeBouton();
    const second = await creerParLeBouton('_TEST autre événement du même bien');
    expect((await monga.relierLaReference({ reference: REF, evenementId: String(premier), auteur: ARNO })).ok).toBe(true);
    const r = await monga.relierLaReference({ reference: REF, evenementId: String(second), auteur: ARNO });
    expect(r).toEqual({ ok: false, motif: `L’intervention ${REF} est déjà reliée à un événement. Déliez-la d’abord.` });
    expect(base.evenements.get(second)!.objet).toBe('_TEST autre événement du même bien');
  });
  it('relier reste un geste humain : un auteur automatique est refusé', async () => {
    const id = await creerParLeBouton();
    expect(await monga.relierLaReference({ reference: REF, evenementId: String(id), auteur: { id: null, libelle: 'automatique' } }))
      .toMatchObject({ ok: false });
    expect(lienVivant()).toBeUndefined();
  });
});
