/**
 * ══ 🔴🔴 Arno (06/12/2026) — RÉPONDRE AU RENDEZ-VOUS D'UN PRÉAVIS DE TEST : LES VRAIES ROUTES, LE VRAI SQL, LE VRAI VERROU DES MAILS ══════════════
 *
 * « Applique le même périmètre « préavis de test » que le reste : aucun mail réel vers gestion@ ni vers un collègue pour un préavis TEST, en
 * recette comme en production ; aucun autre comportement ne change. »
 *
 * Ce que cette épreuve joue pour de vrai : les deux routes de réponse (`POST /api/tache/reponse`, le lien du mail ; `POST
 * /api/admin/taches/reponse`, « Mes tâches »), `repondreDemande`, la synchronisation de l'agenda, les mails du récapitulatif et de la
 * confirmation, la lecture du périmètre (`gestion_location_preavis_test`, migration 473) et le VERROU des mails (`avecVerrouTest`). Seuls le
 * réseau est faux : sous vitest, le transport des mails est TOUJOURS le transport factice (derrière le verrou : `ENVOIS_FACTICES` contient ce
 * qui serait VRAIMENT parti, à qui, sous quel objet) et Google est TOUJOURS le faux agenda.
 *
 * 🔴 REFUSE DE TOURNER ailleurs que sur une base `svav_test…` (elle écrit des comptes, des biens et des tâches d'essai), et sans les
 * migrations 473 (préavis de test) et 554 (relances). Une fois :
 *   psql -1 -d svav_test_taches -f db/migrations/473_location_preavis_test.sql
 * Puis :
 *   DATABASE_URL=postgresql://localhost:5432/svav_test_taches npx vitest run --config vitest.integration.config.ts \
 *     app/api/tache/reponse/perimetreTest.itest.ts
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import { closePool, query } from '../../../lib/db/client';
import { creerTache, lireTache } from '../../../lib/gestion/tachesRepo';
import { envoyerDemande, type DemandePosee } from '../../../lib/gestion/acceptationRepo';
import { ENVOIS_FACTICES } from '../../../lib/gestion/envoiDemandeTache';
import { fauxGoogleDesTests } from '../../../lib/gestion/agendaSynchroRepo';
import { relancerInvitation } from '../../../lib/gestion/relanceInvitationRepo';
import type { SaisieTache } from '../../../lib/gestion/taches';
import { avecPerimetreTest, type PerimetreTest } from '../../../lib/location/perimetreTest';
import { NOM_COOKIE } from '../../../lib/admin/session';
import { POST as repondreParLeLien } from './route';
import { POST as repondreDepuisMesTaches } from '../../../(admin)/api/admin/taches/reponse/route';

const BASE = process.env.DATABASE_URL ?? '';
if (!/\/svav_test[^/]*$/.test(BASE)) throw new Error(`Base d'essai exigée (svav_test…), reçu : ${BASE.replace(/:[^:@/]*@/, ':***@')}`);
// une clé de session d'ÉPREUVE (aucune valeur réelle) : la route « Mes tâches » vérifie la signature de la session
process.env.ADMIN_SESSION_SECRET ||= 'cle-d-epreuve-sans-valeur-0123456789-abcdefghij';

/** Celui qui invite : le compte n° 1 de la base d'essai. */
const MOI = { id: 1, libelle: 'a@sansvisavis.com' };
const ADRESSE_MOI = 'a@sansvisavis.com';
const ADRESSE_EMMA = 'e@sansvisavis.com';
let EMMA = 0;
let lotOrdinaire = 0;
/** Deux préavis de test : le créateur est L'INVITÉ (Emma — le cas d'un essai fait par soi-même), ou LE COLLÈGUE QUI INVITE. */
let testInvite: PerimetreTest & { lotId: number; occupationId: number };
let testInvitant: PerimetreTest & { lotId: number; occupationId: number };

const AUJOURDHUI = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
/** Le rendez-vous est dans trois jours de calendrier : les liens de réponse valent jusqu'à son heure de début. */
const JOUR = ((): string => { const [a, m, j] = AUJOURDHUI.split('-').map(Number); return new Date(Date.UTC(a, m - 1, j + 3)).toISOString().slice(0, 10); })();
/* La date du rendez-vous telle que l'objet de la confirmation l'écrit (« Mercredi 9 décembre 2026 »), recomposée ICI à la main — sans passer par
   les fonctions de l'application que ces objets servent à vérifier. */
const JOURS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const DATE_OBJET = ((): string => {
  const [a, m, j] = JOUR.split('-').map(Number);
  const jour = JOURS_FR[new Date(Date.UTC(a, m - 1, j)).getUTCDay()];
  return `${jour.charAt(0).toUpperCase()}${jour.slice(1)} ${j === 1 ? '1er' : j} ${MOIS_FR[m - 1]} ${a}`;
})();
const faux = fauxGoogleDesTests();
const evenementsDe = (agenda: string, tacheId: number): unknown[] => [...(faux.agendas.get(agenda)?.values() ?? [])]
  .filter((e) => (e as { extendedProperties?: { private?: Record<string, string> } }).extendedProperties?.private?.svavTacheId === String(tacheId));

async function compte(identifiant: string, prenom: string, nom: string): Promise<number> {
  const deja = await query<{ id: number }>(`SELECT id::int AS id FROM admin_utilisateur WHERE identifiant = $1`, [identifiant]);
  if (deja.rows[0]) return Number(deja.rows[0].id);
  await query(`SELECT setval('admin_utilisateur_id_seq', (SELECT max(id) FROM admin_utilisateur))`);
  const { rows } = await query<{ id: number }>(
    `INSERT INTO admin_utilisateur (identifiant, mot_de_passe, role, prenom, nom, actif) VALUES ($1, 'x', 'collaborateur', $2, $3, true)
     RETURNING id::int AS id`, [identifiant, prenom, nom]);
  return Number(rows[0].id);
}

/**
 * Un préavis de TEST d'épreuve (bien, locataire et occupation fictifs, à part de ceux des autres épreuves), retrouvé d'un passage à l'autre :
 * un préavis de test ne s'efface pas (déclencheur de la 473), et son créateur ne change pas.
 */
async function preavisDeTest(cle: string, createurId: number, createurEmail: string): Promise<PerimetreTest & { lotId: number; occupationId: number }> {
  const c = `itest-perimetre-reponse-${cle}`;
  await query(`INSERT INTO gestion_annuaire_lot (wippimmo_id, proprietaire_texte) VALUES ($1, 'ITEST (fictif)') ON CONFLICT (wippimmo_id) DO NOTHING`, [`${c}-lot`]);
  const lotId = Number((await query<{ id: number }>(`SELECT id::int AS id FROM gestion_annuaire_lot WHERE wippimmo_id = $1`, [`${c}-lot`])).rows[0].id);
  await query(`INSERT INTO gestion_annuaire_locataire (cle_personne, wippimmo_id, nom, nom_normalise) VALUES ($1, $1, '_TEST PERIMETRE', '_test perimetre')
               ON CONFLICT (cle_personne) DO NOTHING`, [`${c}-locataire`]);
  const locataireId = Number((await query<{ id: number }>(`SELECT id::int AS id FROM gestion_annuaire_locataire WHERE cle_personne = $1`, [`${c}-locataire`])).rows[0].id);
  await query(`INSERT INTO gestion_annuaire_occupation (wippimmo_id, locataire_id, lot_id, lot_wippimmo_id) VALUES ($1, $2, $3, $4)
               ON CONFLICT (wippimmo_id) DO NOTHING`, [`${c}-occupation`, locataireId, lotId, `${c}-lot`]);
  const occupationId = Number((await query<{ id: number }>(`SELECT id::int AS id FROM gestion_annuaire_occupation WHERE wippimmo_id = $1`, [`${c}-occupation`])).rows[0].id);
  await query(`INSERT INTO gestion_location_preavis_test (lot_id, locataire_id, occupation_id, createur_id, createur_email) VALUES ($1, $2, $3, $4, $5)
               ON CONFLICT (lot_id) DO NOTHING`, [lotId, locataireId, occupationId, createurId, createurEmail]);
  const t = (await query<{ id: number; createur_email: string; supprime: boolean }>(
    `SELECT id::int AS id, createur_email, (supprime_le IS NOT NULL) AS supprime FROM gestion_location_preavis_test WHERE lot_id = $1`, [lotId])).rows[0];
  if (t.createur_email !== createurEmail) throw new Error(`le préavis de test « ${cle} » de la base d'essai a un autre créateur (${t.createur_email})`);
  return { testId: Number(t.id), createurEmail: t.createur_email, lotId, occupationId };
}

const saisie = (o: Partial<SaisieTache> = {}): SaisieTache => ({
  objet: '_TEST PÉRIMÈTRE RÉPONSE', jour: JOUR, heure: '14:30', note: 'note du rendez-vous', confieeA: EMMA, evenementId: null,
  rappels: [{ sorte: 'avant', minutes: 60 }], ...o,
});

/** Un rendez-vous créé par le compte n° 1, qui invite Emma ; son invitation est envoyée comme le fait l'application (dans le périmètre du test, s'il y en a un). */
async function rendezVous(lotId: number, test: PerimetreTest | null): Promise<{ tacheId: number; demande: DemandePosee; jeton: string; invitation: 'factice' | 'echec' | string | null }> {
  const c = await creerTache(lotId, saisie(), MOI);
  if (!c.ok) throw new Error(c.motif);
  const demande = c.demandes!.find((d) => d.destinataireLibelle === 'Emma Essai')!;
  ENVOIS_FACTICES.length = 0;
  const invitation = await avecPerimetreTest(test, () => envoyerDemande(demande.demandeId, demande.jeton!));
  return { tacheId: c.id, demande, jeton: demande.jeton!, invitation };
}

const parLeLien = (corps: Record<string, unknown>) => repondreParLeLien(new Request('http://local/api/tache/reponse', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
}));
async function depuisMesTaches(compteId: number, identifiant: string, corps: Record<string, unknown>): Promise<Response> {
  const session = await new SignJWT({ role: 'collaborateur', perms: {}, identifiant }).setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(compteId)).setIssuedAt().setExpirationTime('5m').sign(new TextEncoder().encode(process.env.ADMIN_SESSION_SECRET));
  return repondreDepuisMesTaches(new Request('http://local/api/admin/taches/reponse', {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie: `${NOM_COOKIE}=${session}` }, body: JSON.stringify(corps),
  }));
}

/** Ce qui est parti : pour chaque message, ses destinataires (À, Cc, Cci) et son objet. */
const partis = () => ENVOIS_FACTICES.map((m) => ({ a: [...m.a], autres: [...m.cc, ...m.cci], objet: m.objet }));
const adressesServies = (): string[] => [...new Set(ENVOIS_FACTICES.flatMap((m) => [...m.a, ...m.cc, ...m.cci]).map((x) => x.toLowerCase()))].sort();
const tracesDe = async (tacheId: number) => (await lireTache(tacheId))!.traces.map((x) => x.apres as Record<string, unknown> | null);

beforeAll(async () => {
  for (const table of ['gestion_location_preavis_test', 'gestion_tache_relance']) {
    const { rows } = await query<{ t: string | null }>(`SELECT to_regclass($1)::text AS t`, [`public.${table}`]);
    if (rows[0]?.t == null) throw new Error(`La base d'essai n'a pas la table ${table} : appliquer sa migration (473 : préavis de test ; 554 : relances), voir l'en-tête.`);
  }
  lotOrdinaire = Number((await query<{ id: number }>(`SELECT id::int AS id FROM gestion_annuaire_lot ORDER BY id LIMIT 1`)).rows[0].id);
  EMMA = await compte(ADRESSE_EMMA, 'Emma', 'Essai');
  testInvite = await preavisDeTest('createur-invite', EMMA, ADRESSE_EMMA);
  testInvitant = await preavisDeTest('createur-invitant', MOI.id, ADRESSE_MOI);
  await query(`UPDATE gestion_tache_reglage SET envoi_agenda = true, envoi_mail_acceptation = true WHERE id = 1`);
});
afterAll(async () => {
  await query(`UPDATE gestion_tache_reglage SET envoi_agenda = false, envoi_mail_acceptation = false WHERE id = 1`);
  await closePool();
});
beforeEach(() => { ENVOIS_FACTICES.length = 0; });

describe('🔴 le lien du mail — rendez-vous d’un préavis de TEST dont le créateur est L’INVITÉ (un essai fait par soi-même)', () => {
  it('accepter : le récapitulatif au créateur seul, objet « [TEST] » ; RIEN vers gestion@ ni vers le collègue qui a invité ; son agenda seul', async () => {
    const { tacheId, jeton, invitation } = await rendezVous(testInvite.lotId, testInvite);
    // l'invitation elle-même, déjà dans le périmètre avant ce lot : au créateur, « [TEST] »
    expect(invitation).toBe('factice');
    expect(partis()).toEqual([{ a: [ADRESSE_EMMA], autres: [], objet: expect.stringMatching(/^\[TEST\] Tâche à accepter — /) }]);

    ENVOIS_FACTICES.length = 0;
    const res = await parLeLien({ jeton, decision: 'accepter' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ etat: 'ok', statut: 'acceptee', message: 'Tâche acceptée. Merci !' });
    // ce qui est VRAIMENT parti : un seul mail, le récapitulatif, au créateur du test
    expect(partis()).toEqual([{ a: [ADRESSE_EMMA], autres: [], objet: expect.stringMatching(/^\[TEST\] Tâche acceptée — /) }]);
    expect(adressesServies()).toEqual([ADRESSE_EMMA]);
    // la confirmation (gestion@ + le collègue qui a invité) n'est PAS partie : refus dit, tracé comme un échec
    const confirmation = (await tracesDe(tacheId)).find((t) => t?.confirmationAcceptation === 'Emma Essai');
    expect(confirmation).toMatchObject({ etat: 'echec', a: [expect.stringMatching(/^gestion@/), ADRESSE_MOI] });
    expect(String(confirmation?.erreur)).toMatch(/Préavis de test : ce mail ne part qu’à l’adresse du créateur du test \(e@sansvisavis\.com\).* rien n’est parti/);
    // l'agenda : celui du créateur du test (ici l'invité), une fois
    expect(evenementsDe(ADRESSE_EMMA, tacheId)).toHaveLength(1);
    expect((await lireTache(tacheId))!.tache.invites?.map((i) => [i.libelle, i.statut])).toEqual([['Emma Essai', 'acceptee']]);
  });

  it('refuser : la confirmation du refus ne part pas non plus (ni gestion@, ni le collègue) ; le refus est bien enregistré', async () => {
    const { tacheId, jeton } = await rendezVous(testInvite.lotId, testInvite);
    ENVOIS_FACTICES.length = 0;
    const res = await parLeLien({ jeton, decision: 'refuser', motif: '_TEST PÉRIMÈTRE — refus' });
    expect(res.status).toBe(200);
    expect(partis()).toEqual([]);
    const confirmation = (await tracesDe(tacheId)).find((t) => t?.confirmationAcceptation === 'Emma Essai');
    expect(confirmation).toMatchObject({ etat: 'echec', refus: true });
    expect((await lireTache(tacheId))!.tache.invites?.map((i) => [i.statut, i.motif])).toEqual([['refusee', '_TEST PÉRIMÈTRE — refus']]);
  });

  it('relancé puis accepté par le lien du rappel (« Relancer l’invitation ») : le même périmètre — le rappel et le récapitulatif au créateur seul', async () => {
    const { tacheId, demande } = await rendezVous(testInvite.lotId, testInvite);
    ENVOIS_FACTICES.length = 0;
    const relance = await avecPerimetreTest(testInvite, () => relancerInvitation({ demandeId: demande.demandeId, auteur: MOI }));
    if (!relance.ok) throw new Error(relance.motif);
    expect(partis()).toEqual([{ a: [ADRESSE_EMMA], autres: [], objet: expect.stringMatching(/^\[TEST\] Rappel : Tâche à accepter — /) }]);
    const jetonDuRappel = decodeURIComponent(/\/tache\/reponse\?j=([^&\s]+)&d=accepter/.exec(ENVOIS_FACTICES[0].corps)![1]);
    expect(jetonDuRappel).not.toBe(demande.jeton);

    ENVOIS_FACTICES.length = 0;
    expect((await parLeLien({ jeton: jetonDuRappel, decision: 'accepter' })).status).toBe(200);
    expect(partis()).toEqual([{ a: [ADRESSE_EMMA], autres: [], objet: expect.stringMatching(/^\[TEST\] Tâche acceptée — /) }]);
    expect((await tracesDe(tacheId)).find((t) => t?.confirmationAcceptation === 'Emma Essai')).toMatchObject({ etat: 'echec' });
    expect(evenementsDe(ADRESSE_EMMA, tacheId)).toHaveLength(1);
  });
});

describe('🔴 le lien du mail — rendez-vous d’un préavis de TEST dont le créateur est LE COLLÈGUE QUI INVITE', () => {
  it('accepter : la confirmation au créateur seul, objet « [TEST] » ; RIEN vers gestion@ ; rien chez l’invité (ni mail, ni agenda)', async () => {
    const { tacheId, jeton, invitation } = await rendezVous(testInvitant.lotId, testInvitant);
    // l'invité n'est pas le créateur du test : son invitation ne part pas (déjà ainsi avant ce lot)
    expect(invitation).toBe('echec');
    expect(partis()).toEqual([]);

    const res = await parLeLien({ jeton, decision: 'accepter' });
    expect(res.status).toBe(200);
    expect(partis()).toEqual([{ a: [ADRESSE_MOI], autres: [], objet: `[TEST] Tâche acceptée par Emma Essai — _TEST PÉRIMÈTRE RÉPONSE — ${DATE_OBJET} · 14 h 30` }]);
    expect(adressesServies()).toEqual([ADRESSE_MOI]);
    expect((await tracesDe(tacheId)).find((t) => t?.confirmationAcceptation === 'Emma Essai')).toMatchObject({ etat: 'factice' });
    // l'agenda de l'invité n'est pas écrit : dans un préavis de test, seul celui du créateur peut l'être
    expect(evenementsDe(ADRESSE_EMMA, tacheId)).toHaveLength(0);
  });
});

describe('🔴 « Mes tâches » — la même réponse, connecté : le même périmètre', () => {
  it('accepter par la tâche, sur un préavis de test : la confirmation au créateur seul, « [TEST] » ; RIEN vers gestion@', async () => {
    const { tacheId } = await rendezVous(testInvitant.lotId, testInvitant);
    ENVOIS_FACTICES.length = 0;
    const res = await depuisMesTaches(EMMA, ADRESSE_EMMA, { tacheId, decision: 'accepter' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ etat: 'ok', statut: 'acceptee' });
    expect(partis()).toEqual([{ a: [ADRESSE_MOI], autres: [], objet: expect.stringMatching(/^\[TEST\] Tâche acceptée par Emma Essai — /) }]);
    expect(adressesServies()).toEqual([ADRESSE_MOI]);
  });

  it('refuser par la tâche, créateur = l’invité : rien ne part (ni gestion@, ni le collègue qui a invité)', async () => {
    const { tacheId } = await rendezVous(testInvite.lotId, testInvite);
    ENVOIS_FACTICES.length = 0;
    const res = await depuisMesTaches(EMMA, ADRESSE_EMMA, { tacheId, decision: 'refuser', motif: '_TEST PÉRIMÈTRE — refus depuis Mes tâches' });
    expect(res.status).toBe(200);
    expect(partis()).toEqual([]);
    expect((await tracesDe(tacheId)).find((t) => t?.confirmationAcceptation === 'Emma Essai')).toMatchObject({ etat: 'echec', refus: true });
  });

  it('une tâche ORDINAIRE : rien ne change — la confirmation à gestion@ et au collègue qui a invité, sans « [TEST] »', async () => {
    const { tacheId } = await rendezVous(lotOrdinaire, null);
    ENVOIS_FACTICES.length = 0;
    expect((await depuisMesTaches(EMMA, ADRESSE_EMMA, { tacheId, decision: 'accepter' })).status).toBe(200);
    expect(partis()).toEqual([
      { a: [ADRESSE_EMMA], autres: [], objet: expect.stringMatching(/^Tâche acceptée — /) },
      { a: [expect.stringMatching(/^gestion@/), ADRESSE_MOI], autres: [], objet: `Tâche acceptée par Emma Essai — _TEST PÉRIMÈTRE RÉPONSE — ${DATE_OBJET} · 14 h 30` },
    ]);
  });
});

describe('🔴 une tâche ORDINAIRE par le lien du mail : aucun autre comportement ne change', () => {
  it('accepter : le récapitulatif à l’invité, la confirmation à gestion@ et au collègue qui a invité — sans « [TEST] » ; son agenda', async () => {
    const { tacheId, jeton, invitation } = await rendezVous(lotOrdinaire, null);
    expect(invitation).toBe('factice');
    expect(partis()).toEqual([{ a: [ADRESSE_EMMA], autres: [], objet: expect.stringMatching(/^Tâche à accepter — /) }]);
    ENVOIS_FACTICES.length = 0;
    const res = await parLeLien({ jeton, decision: 'accepter' });
    expect(res.status).toBe(200);
    expect(partis()).toEqual([
      { a: [ADRESSE_EMMA], autres: [], objet: expect.stringMatching(/^Tâche acceptée — /) },
      { a: [expect.stringMatching(/^gestion@/), ADRESSE_MOI], autres: [], objet: `Tâche acceptée par Emma Essai — _TEST PÉRIMÈTRE RÉPONSE — ${DATE_OBJET} · 14 h 30` },
    ]);
    expect((await tracesDe(tacheId)).find((t) => t?.confirmationAcceptation === 'Emma Essai')).toMatchObject({ etat: 'factice' });
    expect(evenementsDe(ADRESSE_EMMA, tacheId)).toHaveLength(1);
  });

  it('refuser : la confirmation du refus à gestion@ et au collègue qui a invité, comme avant', async () => {
    const { jeton } = await rendezVous(lotOrdinaire, null);
    ENVOIS_FACTICES.length = 0;
    expect((await parLeLien({ jeton, decision: 'refuser', motif: 'Pas disponible' })).status).toBe(200);
    expect(partis()).toEqual([{ a: [expect.stringMatching(/^gestion@/), ADRESSE_MOI], autres: [], objet: expect.stringMatching(/^Tâche refusée par Emma Essai — /) }]);
  });

  it('🔒 la page est publique : nommer dans la requête la tâche, le bien ou l’occupation d’un préavis de test n’y fait pas entrer une réponse ordinaire', async () => {
    const piege = await rendezVous(testInvite.lotId, testInvite); // une vraie tâche de préavis de test, dont on glisse les numéros
    const { jeton } = await rendezVous(lotOrdinaire, null);
    ENVOIS_FACTICES.length = 0;
    const res = await parLeLien({ jeton, decision: 'accepter', tacheId: piege.tacheId, lotId: testInvite.lotId, lotIds: [testInvite.lotId],
      occupationId: testInvite.occupationId, occupationIds: [testInvite.occupationId] });
    expect(res.status).toBe(200);
    expect(partis()).toEqual([
      { a: [ADRESSE_EMMA], autres: [], objet: expect.stringMatching(/^Tâche acceptée — /) },
      { a: [expect.stringMatching(/^gestion@/), ADRESSE_MOI], autres: [], objet: expect.stringMatching(/^Tâche acceptée par Emma Essai — /) },
    ]);
  });
});
