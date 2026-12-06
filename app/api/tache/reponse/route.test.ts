import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';

/**
 * LOT GESTION-ACCEPTATION (16/10/2026) — répondre à une tâche par le LIEN DU MAIL, sans connexion. Base SIMULÉE avec état
 * (une demande, ses réponses, l'historique), agenda SIMULÉ (aucun appel Google) : la VRAIE route et le VRAI
 * `repondreDemande` / `verdictLien` sont exercés. Le verrou de ligne (`FOR UPDATE`) est reproduit en sérialisant les
 * transactions, comme le fait PostgreSQL pour deux réponses simultanées à la même demande.
 */
const empreinte = (j: string) => createHash('sha256').update(j).digest('hex');
const JETON = 'JETON-valide-0123456789abcdefghijklmnopqrstuvwxyz';

interface Demande { id: number; tache_id: number; statut: string; destinataire_id: number; destinataire_libelle: string;
  jeton_empreinte: string; expire_le: Date; utilise_le: Date | null; motif: string | null; repondu_par_libelle: string | null;
  /** 🔴🔴 (06/12/2026) l'heure de début du rendez-vous (SQL_LIMITE_REFUS) */ limite_refus?: Date | null }
let demande: Demande;
let tacheEtat: string;
let historique: { apres: unknown; auteur_id: unknown; auteur_libelle: unknown }[];
let agenda: Map<number, number>; // tâche → nombre d'événements posés dans l'agenda simulé
let syncAppels: number;
/** 🔴🔴 (06/12/2026) « Relancer l'invitation » (migration 554) : installée ou non ; les empreintes des liens émis par des relances de LA demande. */
let relancesInstallees = false;
let jetonsRelance: Set<string> = new Set();
/**
 * 🔴🔴 (06/12/2026) LE PRÉAVIS DE TEST de la tâche 7, s'il y en a un (ce que rend `perimetreDuGeste`) ; `perimetreImpossible` : il ne peut pas
 * être établi ; `perimetresDemandes` : ce que la route a demandé ; `deroule` : chaque effet de la réponse, et le test dans le périmètre duquel
 * il s'est produit (`null` : hors de tout périmètre).
 */
let perimetreDuTest: { testId: number; createurEmail: string } | null = null;
let perimetreImpossible: string | null = null;
let perimetresDemandes: unknown[] = [];
let deroule: { quoi: string; test: number | null }[] = [];
let dansQuelTest: () => number | null = () => null;

function reinitialiser(o: Partial<Demande> = {}) {
  demande = { id: 41, tache_id: 7, statut: 'en_attente', destinataire_id: 3, destinataire_libelle: 'Claire Essai',
    jeton_empreinte: empreinte(JETON), expire_le: new Date(Date.now() + 86_400_000), utilise_le: null, motif: null,
    repondu_par_libelle: null, ...o };
  tacheEtat = 'a_faire'; historique = []; agenda = new Map(); syncAppels = 0;
}

const query = vi.fn(async (sql: string, params: unknown[] = []) => {
  const s = sql.replace(/\s+/g, ' ');
  if (s.includes('FROM gestion_tache_demande d JOIN gestion_tache t') && s.includes('d.jeton_empreinte = $1')) {
    // le lien de l'invitation ; ou, avec la 554, le lien d'une relance, qui désigne la MÊME demande (sous-requête sur gestion_tache_relance)
    const parRelance = s.includes('FROM gestion_tache_relance r WHERE r.jeton_empreinte = $1') && jetonsRelance.has(String(params[0]));
    if (params[0] !== demande.jeton_empreinte && !parRelance) return { rows: [] };
    return { rows: [{ ...demande, tache_etat: tacheEtat, etat: tacheEtat, statut_brut: demande.statut, objet: 'Visite',
      jour: '2026-10-20', heure: '09:30', note: null, adresse: '7 avenue de l’Union', commune: 'ASNIERES',
      demandeur_libelle: 'Arnaud Jorel', cree_le: new Date(), repondu_le: demande.utilise_le }] };
  }
  if (s.startsWith('SELECT d.tache_id::int AS tache_id FROM gestion_tache_demande d WHERE')) {
    // 🔴🔴 (06/12/2026) `tacheDuLien` : la tâche que le lien désigne (lien de l'invitation ou, avec la 554, d'une relance) — sans aucun verdict
    const parRelance = s.includes('FROM gestion_tache_relance r WHERE r.jeton_empreinte = $1') && jetonsRelance.has(String(params[0]));
    return { rows: params[0] === demande.jeton_empreinte || parRelance ? [{ tache_id: demande.tache_id }] : [] };
  }
  if (s.startsWith('UPDATE gestion_tache_demande SET statut = $2')) {
    Object.assign(demande, { statut: params[1], repondu_par_libelle: params[2], motif: params[3], utilise_le: new Date() });
    deroule.push({ quoi: 'réponse écrite', test: dansQuelTest() });
    return { rows: [], rowCount: 1 };
  }
  if (s.startsWith('INSERT INTO gestion_tache_action')) {
    historique.push({ apres: JSON.parse(String(params[2])), auteur_id: params[3], auteur_libelle: params[4] });
    deroule.push({ quoi: 'historique', test: dansQuelTest() });
    return { rows: [], rowCount: 1 };
  }
  return { rows: [], rowCount: 0 };
});
let verrou: Promise<unknown> = Promise.resolve();
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/db/client', () => ({
  query: (sql: string, p?: unknown[]) => query(sql, p),
  withTransaction: (f: (q: unknown) => Promise<unknown>) => {
    const suite = verrou.then(() => f((sql: string, p?: unknown[]) => query(sql, p)));
    verrou = suite.catch(() => {});
    return suite;
  },
}));
vi.mock('../../../lib/gestion/schema', () => ({ acceptationTacheDisponible: async () => true, invitesTacheDisponible: async () => false,
  relanceInvitationDisponible: async () => relancesInstallees }));
// Agenda SIMULÉ : le chemin existant est « marquer à synchroniser » dans la transaction, puis synchroniser après le geste.
vi.mock('../../../lib/gestion/agendaSynchroRepo', () => ({
  marquerASynchroniser: async () => {},
  synchroniserApresGeste: async (tacheId: number) => {
    syncAppels += 1;
    deroule.push({ quoi: 'agenda', test: dansQuelTest() });
    // Comme le vrai (idempotent) : une tâche acceptée a UN événement, jamais deux.
    if (demande.statut === 'acceptee') agenda.set(tacheId, 1);
    return ' Agenda Google à jour.';
  },
}));

/* 🔴🔴 (06/12/2026) LES DEUX MAILS D'UNE RÉPONSE (récapitulatif à l'invité, confirmation à gestion@ et au collègue qui a invité) : avec cette
   base simulée ils ne faisaient déjà rien (aucun réglage lu) ; ils NOTENT ici dans quel périmètre la route les a demandés. Le reste du dépôt
   (`repondreDemande`, `demandeDuJeton`, `tacheDuLien`) est le VRAI. Ce que le verrou des mails laisse partir : `perimetreTest.itest.ts`. */
vi.mock('../../../lib/gestion/acceptationRepo', async (origine) => ({
  ...(await origine<typeof import('../../../lib/gestion/acceptationRepo')>()),
  envoyerRecapitulatif: async () => { deroule.push({ quoi: 'récapitulatif', test: dansQuelTest() }); return null; },
  envoyerConfirmationAcceptation: async () => { deroule.push({ quoi: 'confirmation', test: dansQuelTest() }); return null; },
}));
vi.mock('../../../lib/location/perimetreDuGeste', () => ({
  perimetreDuGeste: async (o: unknown) => {
    perimetresDemandes.push(o);
    return perimetreImpossible !== null ? { ok: false, motif: perimetreImpossible } : { ok: true, perimetre: perimetreDuTest };
  },
}));

const { GET, POST } = await import('./route');
const { perimetreCourant } = await import('../../../lib/location/perimetreTest');
dansQuelTest = () => perimetreCourant()?.testId ?? null;

const poster = (corps: unknown) => POST(new Request('http://local/api/tache/reponse', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
}));
const lire = (j: string) => GET(new Request(`http://local/api/tache/reponse?j=${encodeURIComponent(j)}`));

beforeEach(() => {
  reinitialiser(); query.mockClear(); relancesInstallees = false; jetonsRelance = new Set();
  perimetreDuTest = null; perimetreImpossible = null; perimetresDemandes = []; deroule = [];
});

describe('jeton', () => {
  it('valide → lecture : titre, date, et le lien peut répondre ; rien n’est écrit', async () => {
    const r = await (await lire(JETON)).json();
    expect(r.peutRepondre).toBe(true);
    expect(r.tache).toMatchObject({ objet: 'Visite', jour: '2026-10-20', heure: '09:30', statut: 'en_attente' });
    expect(r.tache.echeance).toBe('mar. 20 oct. · 9 h 30');
    expect(query.mock.calls.some(([sql]) => /UPDATE|INSERT/.test(String(sql)))).toBe(false);
  });

  it('faux → message clair, rien n’est modifié', async () => {
    const res = await poster({ jeton: 'faux', decision: 'accepter' });
    expect(res.status).toBe(409);
    expect((await res.json()).erreur).toMatch(/pas valable/);
    expect(demande.statut).toBe('en_attente');
    expect(historique).toEqual([]);
  });

  it('expiré → message clair, rien n’est modifié', async () => {
    reinitialiser({ expire_le: new Date(Date.now() - 1000) });
    const res = await poster({ jeton: JETON, decision: 'accepter' });
    expect(res.status).toBe(409);
    const d = await res.json();
    expect(d.cause).toBe('expire');
    expect(d.erreur).toMatch(/expiré/);
    expect(demande.statut).toBe('en_attente');
    expect(agenda.size).toBe(0);
  });

  it('déjà utilisé → message clair, la réponse enregistrée est rendue, rien n’est modifié', async () => {
    await poster({ jeton: JETON, decision: 'accepter' });
    const avant = { ...demande };
    const res = await poster({ jeton: JETON, decision: 'refuser', motif: 'finalement non' });
    expect(res.status).toBe(409);
    const d = await res.json();
    expect(d.cause).toBe('deja_utilise');
    expect(d.tache.statut).toBe('acceptee');
    expect(demande).toEqual(avant);
  });

  it('demande remplacée (date, heure ou personne changée) → refus clair, rien n’est modifié', async () => {
    reinitialiser({ statut: 'remplacee' });
    const d = await (await poster({ jeton: JETON, decision: 'accepter' })).json();
    expect(d.cause).toBe('remplace');
    expect(demande.statut).toBe('remplacee');
  });
});

describe('réponses', () => {
  it('accepter, SANS connexion → « acceptée », tracée au nom du destinataire, ajoutée à l’agenda par le chemin existant', async () => {
    const res = await poster({ jeton: JETON, decision: 'accepter' });
    expect(res.status).toBe(200);
    const d = await res.json();
    expect(d.statut).toBe('acceptee');
    expect(d.tache).toMatchObject({ objet: 'Visite', statut: 'acceptee' });
    expect(demande).toMatchObject({ statut: 'acceptee', repondu_par_libelle: 'Claire Essai' });
    expect(demande.utilise_le).not.toBeNull();
    expect(historique).toEqual([{ apres: { acceptation: 'acceptee', canal: 'lien du mail' }, auteur_id: 3, auteur_libelle: 'Claire Essai' }]);
    expect(syncAppels).toBe(1);
    expect(agenda.get(7)).toBe(1);
  });

  it('refuser → motif obligatoire (rien n’est modifié sans lui), puis « refusée » enregistrée, rien dans l’agenda', async () => {
    const sans = await poster({ jeton: JETON, decision: 'refuser' });
    expect(sans.status).toBe(400);
    expect(demande.statut).toBe('en_attente');
    const res = await poster({ jeton: JETON, decision: 'refuser', motif: 'Déjà pris ce jour-là' });
    expect((await res.json()).statut).toBe('refusee');
    expect(demande).toMatchObject({ statut: 'refusee', motif: 'Déjà pris ce jour-là' });
    expect(agenda.size).toBe(0);
  });

  it('double clic (deux réponses simultanées) → une seule enregistrée, un seul événement, aucun doublon', async () => {
    const [a, b] = await Promise.all([poster({ jeton: JETON, decision: 'accepter' }), poster({ jeton: JETON, decision: 'accepter' })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(historique).toHaveLength(1);
    expect(syncAppels).toBe(1);
    expect(agenda.get(7)).toBe(1);
  });

  it('second clic plus tard → « déjà enregistrée », l’agenda n’est pas resynchronisé', async () => {
    await poster({ jeton: JETON, decision: 'accepter' });
    const d = await (await poster({ jeton: JETON, decision: 'accepter' })).json();
    expect(d.cause).toBe('deja_utilise');
    expect(syncAppels).toBe(1);
    expect(agenda.get(7)).toBe(1);
  });

  it('tâche déjà faite ou annulée → rien à accepter', async () => {
    tacheEtat = 'faite';
    const d = await (await poster({ jeton: JETON, decision: 'accepter' })).json();
    expect(d.cause).toBe('tache_terminee');
    expect(demande.statut).toBe('en_attente');
  });

  /* ══ 🔴🔴 Arno (06/12/2026) — un lien de réponse n'est JAMAIS valable après l'heure de début du rendez-vous ══ */
  it('après l’heure du rendez-vous (même si la durée du réglage court encore) → « Ce rendez-vous est passé », rien n’est modifié', async () => {
    reinitialiser({ expire_le: new Date(Date.now() + 5 * 86_400_000), limite_refus: new Date(Date.now() - 1000) });
    const res = await poster({ jeton: JETON, decision: 'accepter' });
    expect(res.status).toBe(409);
    const d = await res.json();
    expect(d.cause).toBe('rdv_passe');
    expect(d.erreur).toMatch(/rendez-vous est passée/);
    expect(demande.statut).toBe('en_attente');
    expect(historique).toEqual([]);
    expect(agenda.size).toBe(0);
    const page = await (await lire(JETON)).json();
    expect(page.cause).toBe('rdv_passe');
    expect(page.peutRepondre).toBe(false);
    const { titreLienRefuse } = await import('../../../lib/gestion/acceptationTache');
    expect(titreLienRefuse(page.cause)).toBe('Ce rendez-vous est passé');
  });
  it('acceptée puis heure du rendez-vous passée : « Refuser » ne passe plus non plus', async () => {
    reinitialiser({ statut: 'acceptee', utilise_le: new Date(Date.now() - 86_400_000), limite_refus: new Date(Date.now() - 1000) });
    const d = await (await poster({ jeton: JETON, decision: 'refuser', motif: 'Empêché' })).json();
    expect(d.cause).toBe('rdv_passe');
    expect(demande.statut).toBe('acceptee');
  });
  it('avant l’heure du rendez-vous : accepter fonctionne comme avant', async () => {
    reinitialiser({ limite_refus: new Date(Date.now() + 3_600_000) });
    const res = await poster({ jeton: JETON, decision: 'accepter' });
    expect(res.status).toBe(200);
    expect(demande.statut).toBe('acceptee');
  });
});

/* ══ 🔴🔴 Arno (06/12/2026) — « RELANCER L'INVITATION » : le lien du mail « Rappel : … » désigne LA MÊME demande que le lien d'origine ; cette route —
   la seule qui réponde à un lien — ne sait pas lequel des deux on lui présente : les effets sont donc exactement les mêmes (règle 4). ══ */
describe('🔴 le lien d’une relance (migration 554) : la même route, le même code, les mêmes effets', () => {
  const RAPPEL = 'JETON-de-relance-0123456789abcdefghijklmnopqrstuvwxyz';
  const installer = () => { relancesInstallees = true; jetonsRelance = new Set([empreinte(RAPPEL)]); };
  /** La MÊME expiration pour les deux jumeaux d'une comparaison (`reinitialiser` la recompte à la milliseconde : deux poses ne tombent pas toujours sur la même). */
  const EXPIRE = new Date(Date.now() + 86_400_000);
  /** Ce que laisse une réponse : la réponse rendue, la demande, l'historique, l'agenda. */
  const effets = async (jeton: string, corps: Record<string, unknown>) => {
    const res = await poster({ jeton, ...corps });
    const d = await res.json();
    return { statutHttp: res.status, statut: d.statut, message: d.message, agenda: d.agenda, tache: d.tache, peutRepondre: d.peutRepondre, peutRefuser: d.peutRefuser,
      demande: { ...demande, utilise_le: demande.utilise_le !== null }, historique: [...historique], syncAppels, evenements: agenda.get(7) ?? 0 };
  };

  it('ACCEPTER par le lien de la relance = accepter par le lien d’origine : même réponse, même demande, même trace, même agenda', async () => {
    reinitialiser({ expire_le: EXPIRE }); installer();
    const parOrigine = await effets(JETON, { decision: 'accepter' });
    reinitialiser({ expire_le: EXPIRE }); installer();
    const parRelance = await effets(RAPPEL, { decision: 'accepter' });
    expect(parRelance).toEqual(parOrigine);
    expect(parRelance).toMatchObject({ statutHttp: 200, statut: 'acceptee', syncAppels: 1, evenements: 1,
      demande: { id: 41, tache_id: 7, statut: 'acceptee', repondu_par_libelle: 'Claire Essai', utilise_le: true },
      historique: [{ apres: { acceptation: 'acceptee', canal: 'lien du mail' }, auteur_id: 3, auteur_libelle: 'Claire Essai' }] });
  });

  it('REFUSER par le lien de la relance = un refus : motif obligatoire, « refusée », rien dans l’agenda', async () => {
    reinitialiser({ expire_le: EXPIRE }); installer();
    expect((await poster({ jeton: RAPPEL, decision: 'refuser' })).status).toBe(400);
    const parOrigine = await effets(JETON, { decision: 'refuser', motif: 'Déjà pris ce jour-là' });
    reinitialiser({ expire_le: EXPIRE }); installer();
    const parRelance = await effets(RAPPEL, { decision: 'refuser', motif: 'Déjà pris ce jour-là' });
    expect(parRelance).toEqual(parOrigine);
    expect(parRelance).toMatchObject({ statut: 'refusee', evenements: 0, demande: { statut: 'refusee', motif: 'Déjà pris ce jour-là' } });
  });

  it('les DEUX liens restent valables jusqu’à la réponse ; une seule réponse : l’autre lien dit ensuite « déjà servi »', async () => {
    installer();
    expect((await (await lire(JETON)).json()).peutRepondre).toBe(true);
    expect((await (await lire(RAPPEL)).json())).toMatchObject({ peutRepondre: true, tache: { objet: 'Visite', statut: 'en_attente' } });
    expect((await poster({ jeton: RAPPEL, decision: 'accepter' })).status).toBe(200);
    const autre = await poster({ jeton: JETON, decision: 'accepter' });
    expect(autre.status).toBe(409);
    expect((await autre.json()).cause).toBe('deja_utilise');
    expect(historique).toHaveLength(1);
    expect(syncAppels).toBe(1);
  });

  it('les deux liens expirent à l’heure de début du rendez-vous', async () => {
    reinitialiser({ expire_le: new Date(Date.now() + 5 * 86_400_000), limite_refus: new Date(Date.now() - 1000) });
    installer();
    for (const j of [JETON, RAPPEL]) {
      const res = await poster({ jeton: j, decision: 'accepter' });
      expect(res.status).toBe(409);
      expect((await res.json()).cause).toBe('rdv_passe');
    }
    expect(demande.statut).toBe('en_attente');
  });

  it('un lien de relance inconnu, ou une base SANS la migration 554 : « pas valable », rien n’est modifié', async () => {
    installer();
    expect((await (await poster({ jeton: 'JETON-de-relance-inconnu', decision: 'accepter' })).json()).cause).toBe('inconnu');
    relancesInstallees = false; // la requête ne nomme alors plus la table des relances : le lien d'une relance n'y est connu de personne
    query.mockClear();
    const res = await poster({ jeton: RAPPEL, decision: 'accepter' });
    expect(res.status).toBe(409);
    expect((await res.json()).cause).toBe('inconnu');
    expect(query.mock.calls.some(([sql]) => String(sql).includes('gestion_tache_relance'))).toBe(false);
    expect(demande.statut).toBe('en_attente');
    expect(historique).toEqual([]);
  });

  it('sans la 554, aucune requête ne nomme la table des relances (une base plus ancienne que le code ne tombe pas)', async () => {
    await poster({ jeton: JETON, decision: 'accepter' });
    await lire(JETON);
    expect(query.mock.calls.some(([sql]) => String(sql).includes('gestion_tache_relance'))).toBe(false);
    expect(demande.statut).toBe('acceptee');
  });
});

/* ══ 🔴🔴 Arno (06/12/2026) — LE RENDEZ-VOUS D'UN PRÉAVIS DE TEST : « applique le même périmètre « préavis de test » que le reste (aucun mail réel vers
   gestion@ ni vers un collègue pour un préavis TEST, en recette comme en production) ; aucun autre comportement ne change ». Avant, cette route
   s'exécutait hors de tout périmètre : la confirmation d'une réponse visait gestion@ et le collègue qui avait invité. ══ */
describe('🔴 le rendez-vous d’un préavis de TEST : la réponse s’exécute dans le périmètre du test', () => {
  const TEST = { testId: 22, createurEmail: 'createur@exemple.test' };
  const ACCEPTER = ['réponse écrite', 'historique', 'agenda', 'récapitulatif', 'confirmation'];
  const REFUSER = ['réponse écrite', 'historique', 'agenda', 'confirmation'];

  it('accepter par le lien : la réponse, l’agenda, le récapitulatif et la confirmation — TOUT dans le périmètre du test', async () => {
    perimetreDuTest = TEST;
    const res = await poster({ jeton: JETON, decision: 'accepter' });
    expect(res.status).toBe(200);
    expect((await res.json())).toMatchObject({ etat: 'ok', statut: 'acceptee', message: 'Tâche acceptée. Merci !' });
    expect(perimetresDemandes).toEqual([{ tacheIds: [7] }]);
    expect(deroule).toEqual(ACCEPTER.map((quoi) => ({ quoi, test: 22 })));
    expect(dansQuelTest()).toBeNull(); // rien ne déborde après la réponse
  });

  it('refuser par le lien : pareil (la confirmation du refus ; pas de récapitulatif, comme avant)', async () => {
    perimetreDuTest = TEST;
    const res = await poster({ jeton: JETON, decision: 'refuser', motif: 'Pas disponible' });
    expect(res.status).toBe(200);
    expect(deroule).toEqual(REFUSER.map((quoi) => ({ quoi, test: 22 })));
  });

  it('une tâche ORDINAIRE : les mêmes effets, dans le même ordre, hors de tout périmètre — rien ne change', async () => {
    const res = await poster({ jeton: JETON, decision: 'accepter' });
    expect(res.status).toBe(200);
    expect(perimetresDemandes).toEqual([{ tacheIds: [7] }]);
    expect(deroule).toEqual(ACCEPTER.map((quoi) => ({ quoi, test: null })));
    reinitialiser(); deroule = [];
    await poster({ jeton: JETON, decision: 'refuser', motif: 'Pas disponible' });
    expect(deroule).toEqual(REFUSER.map((quoi) => ({ quoi, test: null })));
  });

  it('le périmètre vient de la tâche du LIEN, jamais du corps de la requête : une tâche, un bien, des occupations glissés dedans sont ignorés', async () => {
    const res = await poster({ jeton: JETON, decision: 'accepter', tacheId: 999, lotId: 5, lotIds: [5, 6], occupationId: 3, occupationIds: [1, 2] });
    expect(res.status).toBe(200);
    expect(perimetresDemandes).toEqual([{ tacheIds: [7] }]);
    expect(deroule).toEqual(ACCEPTER.map((quoi) => ({ quoi, test: null })));
  });

  it('par le lien d’une RELANCE (554) : la même tâche, donc le même périmètre', async () => {
    const RAPPEL = 'JETON-de-relance-0123456789abcdefghijklmnopqrstuvwxyz';
    relancesInstallees = true; jetonsRelance = new Set([empreinte(RAPPEL)]);
    perimetreDuTest = TEST;
    expect((await poster({ jeton: RAPPEL, decision: 'accepter' })).status).toBe(200);
    expect(perimetresDemandes).toEqual([{ tacheIds: [7] }]);
    expect(deroule).toEqual(ACCEPTER.map((quoi) => ({ quoi, test: 22 })));
  });

  it('lien inconnu : aucun périmètre n’est cherché ; le refus d’avant, rien n’est écrit ni envoyé', async () => {
    perimetreDuTest = TEST;
    const res = await poster({ jeton: 'JETON-inconnu-0123456789', decision: 'accepter' });
    expect(res.status).toBe(409);
    expect((await res.json()).cause).toBe('inconnu');
    expect(perimetresDemandes).toEqual([]);
    expect(deroule).toEqual([]);
  });

  it('lien déjà servi sur un préavis de test : le refus d’avant, aucun envoi', async () => {
    perimetreDuTest = TEST;
    reinitialiser({ statut: 'acceptee', utilise_le: new Date(Date.now() - 60_000) });
    const res = await poster({ jeton: JETON, decision: 'accepter' });
    expect(res.status).toBe(409);
    expect((await res.json()).cause).toBe('deja_utilise');
    expect(deroule).toEqual([]);
  });

  it('périmètre impossible à établir : 403 avec le motif ; rien n’est écrit, rien n’est envoyé', async () => {
    perimetreImpossible = 'Deux préavis de test dans un même geste : refusé.';
    const res = await poster({ jeton: JETON, decision: 'accepter' });
    expect(res.status).toBe(403);
    expect((await res.json()).erreur).toBe('Deux préavis de test dans un même geste : refusé.');
    expect(demande.statut).toBe('en_attente');
    expect(deroule).toEqual([]);
    expect(historique).toEqual([]);
  });

  it('une réponse incomplète (ni « accepter » ni « refuser », lien mal formé) : refusée AVANT toute lecture, comme avant', async () => {
    expect((await poster({ jeton: JETON, decision: 'autre' })).status).toBe(400);
    expect((await poster({ jeton: '', decision: 'accepter' })).status).toBe(409);
    expect(perimetresDemandes).toEqual([]);
    expect(query.mock.calls.some(([sql]) => String(sql).includes('tache_id::int AS tache_id FROM gestion_tache_demande d WHERE'))).toBe(false);
  });

  it('la LECTURE de la page (GET) n’envoie rien : aucun périmètre n’est cherché', async () => {
    perimetreDuTest = TEST;
    expect((await (await lire(JETON)).json()).peutRepondre).toBe(true);
    expect(perimetresDemandes).toEqual([]);
    expect(deroule).toEqual([]);
  });
});
