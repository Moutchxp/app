/**
 * ══ 🔴🔴 « RELANCER L'INVITATION » (Arno, 06/12/2026) — LE VRAI SQL (migration 554), FAUX GOOGLE, FAUX MAIL ═══════════════════════════════════════
 *
 * Les vrais gestes (`creerTache`, `relancerInvitation`, `repondreDemande`, `decalerTache`, `annulerTache`) et la vraie synchronisation de l'agenda,
 * sur une base d'essai. Sous vitest, Google et le transport des mails sont TOUJOURS faux : aucun appel réel.
 *
 * 🔴 REFUSE DE TOURNER ailleurs que sur une base `svav_test…` (elle écrit des comptes d'essai et des tâches), et sans la migration 554.
 *   DATABASE_URL=postgresql://localhost:5432/svav_test_taches npx vitest run --config vitest.integration.config.ts \
 *     app/lib/gestion/relanceInvitation.itest.ts
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closePool, query } from '../db/client';
import { annulerTache, creerTache, decalerTache, lireTache, marquerFaite } from './tachesRepo';
import {
  agendaApresAcceptation, demandeDuJeton, envoyerConfirmationAcceptation, envoyerDemande, envoyerRecapitulatif, repondreDemande, type DemandePosee,
} from './acceptationRepo';
import { ENVOIS_FACTICES, transportFactice, type TransportDemande } from './envoiDemandeTache';
import type { LecteurPiecesTache } from './mailTacheRepo';
import { fauxGoogleDesTests, synchroniserApresGeste } from './agendaSynchroRepo';
import { cleRelance, relancerInvitation, relancesDesTaches } from './relanceInvitationRepo';
import { DELAI_RELANCE_MS, PREFIXE_OBJET_RAPPEL } from './relanceInvitation';
import { relanceInvitationDisponible } from './schema';
import { phraseTrace, type SaisieTache } from './taches';
import { jourParis } from '../temps/paris';

const BASE = process.env.DATABASE_URL ?? '';
if (!/\/svav_test[^/]*$/.test(BASE)) throw new Error(`Base d'essai exigée (svav_test…), reçu : ${BASE.replace(/:[^:@/]*@/, ':***@')}`);

const MOI = { id: 1, libelle: 'a@sansvisavis.com' };
const CLAIRE = 2; // c@criterimmo.fr
let EMMA = 0;
let FELIX = 0;
let lot = 0;
/** Le rendez-vous est dans trois jours (les liens ne valent plus après son heure de début). */
const JOUR = jourParis(new Date(Date.now() + 3 * 86_400_000));
const HEURE = '14:30';
const faux = fauxGoogleDesTests();
const tacheDe = (e: unknown): string | undefined =>
  (e as { extendedProperties?: { private?: Record<string, string> } }).extendedProperties?.private?.svavTacheId;
const evenements = (agenda: string, tacheId: number) => [...(faux.agendas.get(agenda)?.values() ?? [])].filter((e) => tacheDe(e) === String(tacheId));

async function compte(identifiant: string, prenom: string, nom: string): Promise<number> {
  const deja = await query<{ id: number }>(`SELECT id::int AS id FROM admin_utilisateur WHERE identifiant = $1`, [identifiant]);
  if (deja.rows[0]) return Number(deja.rows[0].id);
  await query(`SELECT setval('admin_utilisateur_id_seq', (SELECT max(id) FROM admin_utilisateur))`);
  const { rows } = await query<{ id: number }>(
    `INSERT INTO admin_utilisateur (identifiant, mot_de_passe, role, prenom, nom, actif) VALUES ($1, 'x', 'collaborateur', $2, $3, true)
     RETURNING id::int AS id`, [identifiant, prenom, nom]);
  return Number(rows[0].id);
}

const saisie = (o: Partial<SaisieTache> = {}): SaisieTache => ({
  objet: '_TEST RELANCE', jour: JOUR, heure: HEURE, note: 'note du rendez-vous', confieeA: CLAIRE, evenementId: null,
  rappels: [{ sorte: 'avant', minutes: 60 }], ...o,
});
/** Aucun appel au Drive : un rendez-vous sans pièce. */
const lecteur: LecteurPiecesTache = {
  async preparer(pieces) { return pieces.map((p) => ({ ...p, tailleOctets: 1000, permis: true, telechargeable: true, motif: null, lire: async () => Buffer.alloc(10, 1) })); },
  async ouvrir(driveId) { return { ok: true, nom: `${driveId}.pdf`, flux: { corps: null, typeMime: 'application/pdf', statut: 200, intervalle: null, longueur: 3 } }; },
};
const transportEnPanne: TransportDemande = { async envoyer() { return { ok: false, motif: 'Gmail n’a pas répondu.' }; } };

/** Le lien « Accepter » d'un mail : son jeton. */
const jetonDuMail = (corps: string): string => {
  const m = /\/tache\/reponse\?j=([^&\s]+)&d=accepter/.exec(corps);
  if (m === null) throw new Error('aucun lien de réponse dans le mail');
  return decodeURIComponent(m[1]);
};
const demandeLue = async (id: number) => (await query<{ id: number; tache_id: number; statut: string; automatique: boolean; utilise: boolean; repondu_par: string | null; motif: string | null;
  expire_le: Date | null; mail_etat: string; invite_id: number | null }>(
  `SELECT id::int AS id, tache_id::int AS tache_id, statut, automatique, (utilise_le IS NOT NULL) AS utilise, repondu_par_libelle AS repondu_par, motif, expire_le, mail_etat,
          invite_id::int AS invite_id FROM gestion_tache_demande WHERE id = $1`, [id])).rows[0];
const relancesDe = async (demandeId: number) => (await query<{ id: number; statut_avant: string; auteur_libelle: string; destinataire_libelle: string; mail_etat: string; mail_erreur: string | null;
  refus_motif: string | null; refus_par_libelle: string | null; refus: boolean }>(
  `SELECT id::int AS id, statut_avant, auteur_libelle, destinataire_libelle, mail_etat, mail_erreur, refus_motif, refus_par_libelle, (refus_le IS NOT NULL) AS refus
     FROM gestion_tache_relance WHERE demande_id = $1 ORDER BY id`, [demandeId])).rows;
const compter = async (table: string, tacheId: number): Promise<number> =>
  Number((await query<{ n: string }>(`SELECT count(*)::text AS n FROM ${table} WHERE tache_id = $1`, [tacheId])).rows[0].n);
const total = async (table: string): Promise<number> => Number((await query<{ n: string }>(`SELECT count(*)::text AS n FROM ${table}`)).rows[0].n);

/** Un rendez-vous confié à UN collègue, son invitation d'origine PARTIE (comme après la création à l'écran). */
async function rendezVous(confieeA: number = EMMA, o: Partial<SaisieTache> = {}): Promise<{ tacheId: number; demande: DemandePosee; jetonOrigine: string }> {
  const c = await creerTache(lot, saisie({ confieeA, invites: [], ...o }), MOI);
  if (!c.ok) throw new Error(c.motif);
  const demande = c.demandes![0];
  expect(await envoyerDemande(demande.demandeId, demande.jeton!, transportFactice, new Date(), lecteur)).toBe('factice');
  return { tacheId: c.id, demande, jetonOrigine: demande.jeton! };
}
const refuser = (jeton: string, motif = 'Pas disponible ce jour-là') => repondreDemande({ jeton, decision: 'refuser', motif, utilisateur: null, nom: null, identiteParJeton: true });
const accepter = (jeton: string, maintenant?: Date) => repondreDemande({ jeton, decision: 'accepter', utilisateur: null, nom: null, identiteParJeton: true, ...(maintenant ? { maintenant } : {}) });
/** La relance, comme la route la lance (transport et lecteur d'essai). */
const relancer = (demandeId: number, o: { maintenant?: Date; transport?: TransportDemande } = {}) =>
  relancerInvitation({ demandeId, auteur: MOI, lecteur, transport: o.transport ?? transportFactice, ...(o.maintenant ? { maintenant: o.maintenant } : {}) });

let reglageAvant = { mail: false, agenda: false };
beforeAll(async () => {
  if (!(await relanceInvitationDisponible())) throw new Error('La migration 554 (gestion_tache_relance) n’est pas appliquée à cette base d’essai.');
  process.env.GESTION_JETON_CLE ||= 'ab'.repeat(32);
  lot = Number((await query<{ id: number }>(`SELECT id::int AS id FROM gestion_annuaire_lot ORDER BY id LIMIT 1`)).rows[0].id);
  EMMA = await compte('e@sansvisavis.com', 'Emma', 'Essai');
  FELIX = await compte('f@criterimmo.fr', 'Félix', 'Essai');
  const r = (await query<{ m: boolean; a: boolean }>(`SELECT envoi_mail_acceptation AS m, envoi_agenda AS a FROM gestion_tache_reglage WHERE id = 1`)).rows[0];
  reglageAvant = { mail: r.m === true, agenda: r.a === true };
  await query(`UPDATE gestion_tache_reglage SET envoi_mail_acceptation = true, envoi_agenda = true WHERE id = 1`);
});
afterAll(async () => {
  await query(`UPDATE gestion_tache_reglage SET envoi_mail_acceptation = $1, envoi_agenda = $2 WHERE id = 1`, [reglageAvant.mail, reglageAvant.agenda]);
  await closePool();
});

describe('🔴 règle 3 — la MÊME invitation, renvoyée : même rendez-vous, même invité, même demande ; un nouveau lien, l’ancien reste valable', () => {
  it('« En attente » : aucune tâche, aucune demande, aucun invité de plus ; le mail « Rappel : … » du gabarit commun ; deux liens valables', async () => {
    const { tacheId, demande, jetonOrigine } = await rendezVous();
    const origine = ENVOIS_FACTICES.at(-1)!;
    const avant = { taches: await total('gestion_tache'), demandes: await compter('gestion_tache_demande', tacheId), invites: await compter('gestion_tache_invite', tacheId), d: await demandeLue(demande.demandeId) };

    ENVOIS_FACTICES.length = 0;
    const r = await relancer(demande.demandeId);
    if (!r.ok) throw new Error(r.motif);
    expect(r).toMatchObject({ ok: true, tacheId, demandeId: demande.demandeId, destinataire: 'Emma Essai', statutAvant: 'en_attente', rouvert: false, mail: 'factice' });

    // la même invitation : rien n'est créé, la demande est la même ligne, toujours « en attente »
    expect(await total('gestion_tache')).toBe(avant.taches);
    expect(await compter('gestion_tache_demande', tacheId)).toBe(avant.demandes);
    expect(await compter('gestion_tache_invite', tacheId)).toBe(avant.invites);
    const apres = await demandeLue(demande.demandeId);
    expect({ id: apres.id, statut: apres.statut, utilise: apres.utilise, invite: apres.invite_id }).toEqual({ id: avant.d.id, statut: 'en_attente', utilise: false, invite: avant.d.invite_id });
    expect(await relancesDe(demande.demandeId)).toEqual([expect.objectContaining({ statut_avant: 'en_attente', auteur_libelle: 'Arno Jorel', destinataire_libelle: 'Emma Essai', mail_etat: 'factice', refus: false })]);

    // le mail : le même que l'invitation d'origine, objet préfixé « Rappel : », un NOUVEAU lien personnel
    expect(ENVOIS_FACTICES).toHaveLength(1);
    const rappel = ENVOIS_FACTICES[0];
    expect(rappel.a).toEqual(['e@sansvisavis.com']);
    expect(rappel.objet).toBe(`Rappel : ${origine.objet}`); // (en toutes lettres : le préfixe demandé par Arno, pas la constante)
    expect(PREFIXE_OBJET_RAPPEL).toBe('Rappel : ');
    expect(r.objet).toBe(rappel.objet);
    const nouveau = jetonDuMail(rappel.corps);
    expect(nouveau).not.toBe(jetonOrigine);
    const sansLiens = (m: { corps: string; corpsHtml?: string | null }) => [m.corps, m.corpsHtml ?? ''].map((x) => x.replace(/j=[A-Za-z0-9_%-]+/g, 'j=…'));
    expect(sansLiens(rappel)).toEqual(sansLiens(origine)); // même contenu, mêmes boutons, même note sous les boutons
    expect(rappel.corpsHtml).toContain('data-boutons-action');
    expect(rappel.corpsHtml).toContain('>Accepter<');
    expect(rappel.corpsHtml).toContain('>Refuser<');
    expect(rappel.messageId).toMatch(/^<tache-acceptation\./); // la relève ne le rattache jamais à un bien

    // les DEUX liens désignent la même demande, et peuvent répondre
    for (const j of [jetonOrigine, nouveau]) {
      const l = await demandeDuJeton(j, 'destinataire');
      expect(l.verdict.ok).toBe(true);
      expect(l.tache).toMatchObject({ tacheId, statut: 'en_attente', jour: JOUR, heure: HEURE });
    }
    // l'historique du rendez-vous : l'invité, l'auteur, la date
    const traces = (await lireTache(tacheId))!.traces;
    const derniere = traces.at(-1)!;
    expect(derniere.apres).toEqual({ invitationRelancee: 'Emma Essai' });
    expect(phraseTrace(derniere)).toMatch(/^Invitation relancée à Emma Essai par Arno Jorel le \d{2}\/\d{2}\/\d{4} à \d{2}:\d{2}$/);
  });

  it('les deux liens expirent à l’heure de début du rendez-vous (comme aujourd’hui) ; la durée du réglage est recomptée à la relance', async () => {
    const { demande, jetonOrigine } = await rendezVous();
    // une invitation vieille de dix jours : la durée de son lien (7 jours) est dépassée
    await query(`UPDATE gestion_tache_demande SET expire_le = now() - interval '3 days' WHERE id = $1`, [demande.demandeId]);
    expect(await accepter(jetonOrigine)).toMatchObject({ ok: false, cause: 'expire' });
    ENVOIS_FACTICES.length = 0;
    const r = await relancer(demande.demandeId);
    if (!r.ok) throw new Error(r.motif);
    const nouveau = jetonDuMail(ENVOIS_FACTICES[0].corps);
    expect((await demandeLue(demande.demandeId)).expire_le!.getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
    // le mail dit l'expiration appliquée : le rendez-vous (dans trois jours) vient avant la durée du réglage
    expect(ENVOIS_FACTICES[0].corps).toContain('Vous pouvez répondre jusqu’au rendez-vous');
    for (const j of [jetonOrigine, nouveau]) expect((await demandeDuJeton(j, 'destinataire')).verdict.ok).toBe(true);
    // après l'heure du rendez-vous : aucun des deux ne répond plus
    const apres = new Date(Date.now() + 4 * 86_400_000);
    for (const j of [jetonOrigine, nouveau]) expect(await accepter(j, apres)).toMatchObject({ ok: false, cause: 'rdv_passe' });
    expect((await demandeLue(demande.demandeId)).statut).toBe('en_attente');
  });

  it('rendez-vous DÉPLACÉ puis relancé : le rappel porte la date et l’heure ACTUELLES ; un lien d’avant le déplacement dit « remplacé »', async () => {
    const { tacheId, demande } = await rendezVous();
    ENVOIS_FACTICES.length = 0;
    const r1 = await relancer(demande.demandeId);
    if (!r1.ok) throw new Error(r1.motif);
    const lienAvantDeplacement = jetonDuMail(ENVOIS_FACTICES[0].corps);
    const nouveauJour = jourParis(new Date(Date.now() + 5 * 86_400_000));
    const d = await decalerTache(tacheId, { jour: nouveauJour, heure: '09:15', dureeMinutes: 45 }, MOI);
    if (!d.ok) throw new Error(d.motif);
    const courante = d.demandes!.find((x) => x.destinataireLibelle === 'Emma Essai')!; // le déplacement pose une nouvelle demande à un invité « en attente »
    expect(courante.demandeId).not.toBe(demande.demandeId);
    expect(await relancer(demande.demandeId, { maintenant: new Date(Date.now() + DELAI_RELANCE_MS + 1000) })).toMatchObject({ ok: false, cause: 'remplacee', statut: 409 });
    ENVOIS_FACTICES.length = 0;
    const r2 = await relancer(courante.demandeId, { maintenant: new Date(Date.now() + DELAI_RELANCE_MS + 1000) });
    if (!r2.ok) throw new Error(r2.motif);
    const rappel = ENVOIS_FACTICES[0];
    expect(rappel.objet.startsWith(PREFIXE_OBJET_RAPPEL)).toBe(true);
    expect(rappel.corps).toContain('9 h 15 (45 min)');
    expect(rappel.corps).not.toContain('ANCIENNE DATE'); // un rappel n'est pas un « Tâche déplacée » : le rendez-vous tel qu'il est
    expect(rappel.corps).not.toContain('14 h 30');
    expect((await demandeDuJeton(jetonDuMail(rappel.corps), 'destinataire')).tache).toMatchObject({ jour: nouveauJour, heure: '09:15' });
    expect((await demandeDuJeton(lienAvantDeplacement, 'destinataire')).verdict).toMatchObject({ ok: false, cause: 'remplace' });
  });
});

describe('🔴 règle 4 — répondre par le lien de la relance = EXACTEMENT les effets de l’invitation d’origine (même code)', () => {
  /** Ce que laisse une acceptation : la demande, l'agenda de l'invité, les mails partis, l'historique — sans ce qui est propre à chaque rendez-vous. */
  async function effetsDUneAcceptation(parLaRelance: boolean) {
    const { tacheId, demande, jetonOrigine } = await rendezVous();
    let jeton = jetonOrigine;
    if (parLaRelance) {
      ENVOIS_FACTICES.length = 0;
      const r = await relancer(demande.demandeId);
      if (!r.ok) throw new Error(r.motif);
      jeton = jetonDuMail(ENVOIS_FACTICES[0].corps);
    }
    const tracesAvant = (await lireTache(tacheId))!.traces.length;
    ENVOIS_FACTICES.length = 0;
    // ce que fait la route publique `/api/tache/reponse`, dans le même ordre
    const reponse = await accepter(jeton);
    if (!reponse.ok) throw new Error(reponse.message);
    const agenda = await synchroniserApresGeste(tacheId);
    const recap = await envoyerRecapitulatif(demande.demandeId, agendaApresAcceptation(agenda), transportFactice, lecteur);
    const confirmation = await envoyerConfirmationAcceptation(demande.demandeId, transportFactice, lecteur);
    const d = await demandeLue(demande.demandeId);
    const neutre = (s: string) => s.replace(/ le \d{1,2} \S+ \d{4} à \d{1,2} h \d{2}/g, ' le <date>').replace(/Demande du .*/g, 'Demande du <date>');
    return {
      reponse: { statut: reponse.statut, message: reponse.message, memeDemande: reponse.demandeId === demande.demandeId, memeTache: reponse.tacheId === tacheId },
      demande: { statut: d.statut, automatique: d.automatique, utilise: d.utilise, reponduPar: d.repondu_par, motif: d.motif },
      agenda: { phrase: agenda.trim(), evenements: evenements('e@sansvisavis.com', tacheId).map((e) => {
        const x = e as { summary?: string; description?: string; start?: unknown; end?: unknown; reminders?: unknown };
        return { titre: x.summary, description: x.description, debut: x.start, fin: x.end, rappels: x.reminders };
      }) },
      mails: { recap, confirmation, partis: ENVOIS_FACTICES.map((m) => ({ a: m.a, objet: m.objet, corps: neutre(m.corps) })) },
      historique: (await lireTache(tacheId))!.traces.slice(tracesAvant).map((t) => ({ action: t.action, avant: t.avant, apres: t.apres, par: t.auteurLibelle })),
    };
  }

  it('ACCEPTER : même statut, même événement d’agenda (tout son contenu), mêmes mails (récapitulatif, confirmation), même historique', async () => {
    const parOrigine = await effetsDUneAcceptation(false);
    const parRelance = await effetsDUneAcceptation(true);
    expect(parRelance).toEqual(parOrigine);
    // et ces effets sont bien ceux d'une acceptation
    expect(parOrigine.reponse).toEqual({ statut: 'acceptee', message: 'Tâche acceptée. Merci !', memeDemande: true, memeTache: true });
    expect(parOrigine.demande).toEqual({ statut: 'acceptee', automatique: false, utilise: true, reponduPar: 'Emma Essai', motif: null });
    expect(parOrigine.agenda.evenements).toHaveLength(1);
    expect(parOrigine.agenda.evenements[0].titre).toContain('_TEST RELANCE');
    expect(parOrigine.mails.partis.map((m) => m.a)).toEqual([['e@sansvisavis.com'], [expect.stringMatching(/^gestion@/), 'a@sansvisavis.com']]);
    expect(parOrigine.mails.partis.map((m) => m.objet.split(' — ')[0])).toEqual(['Tâche acceptée', 'Tâche acceptée par Emma Essai']);
    expect(parOrigine.historique.map((t) => t.apres)).toEqual([
      { acceptation: 'acceptee', canal: 'lien du mail' }, { recapitulatif: 'Emma Essai', etat: 'factice' },
      expect.objectContaining({ confirmationAcceptation: 'Emma Essai', etat: 'factice' }),
    ]);
  });

  it('REFUSER par le lien de la relance = un refus : motif obligatoire, « Refusée », confirmation de refus, rien dans l’agenda', async () => {
    const { tacheId, demande } = await rendezVous();
    ENVOIS_FACTICES.length = 0;
    const r = await relancer(demande.demandeId);
    if (!r.ok) throw new Error(r.motif);
    const jeton = jetonDuMail(ENVOIS_FACTICES[0].corps);
    expect((await repondreDemande({ jeton, decision: 'refuser', motif: '', utilisateur: null, nom: null, identiteParJeton: true })).ok).toBe(false);
    expect(await refuser(jeton, 'En congé')).toMatchObject({ ok: true, statut: 'refusee', demandeId: demande.demandeId });
    await synchroniserApresGeste(tacheId);
    expect(evenements('e@sansvisavis.com', tacheId)).toHaveLength(0);
    ENVOIS_FACTICES.length = 0;
    expect(await envoyerConfirmationAcceptation(demande.demandeId, transportFactice, lecteur)).toBe('factice');
    expect(ENVOIS_FACTICES[0].objet).toMatch(/^Tâche refusée par Emma Essai — /);
    expect(ENVOIS_FACTICES[0].corps).toContain('Motif du refus : En congé');
    expect(await demandeLue(demande.demandeId)).toMatchObject({ statut: 'refusee', motif: 'En congé', utilise: true });
  });

  it('une seule réponse : après avoir accepté par l’un des deux liens, l’autre dit « déjà servi » — et permet encore de refuser jusqu’au rendez-vous', async () => {
    const { tacheId, demande, jetonOrigine } = await rendezVous();
    ENVOIS_FACTICES.length = 0;
    const r = await relancer(demande.demandeId);
    if (!r.ok) throw new Error(r.motif);
    const nouveau = jetonDuMail(ENVOIS_FACTICES[0].corps);
    expect((await accepter(nouveau)).ok).toBe(true);
    expect(await accepter(jetonOrigine)).toMatchObject({ ok: false, cause: 'deja_utilise' });
    expect(await accepter(nouveau)).toMatchObject({ ok: false, cause: 'deja_utilise' });
    await synchroniserApresGeste(tacheId);
    expect(evenements('e@sansvisavis.com', tacheId)).toHaveLength(1);
    // la règle du 05/12/2026 (refuser après avoir accepté, jusqu'à l'heure du rendez-vous) vaut par les deux liens
    expect((await demandeDuJeton(jetonOrigine, 'destinataire')).peutRefuser).toBe(true);
    expect(await refuser(jetonOrigine, 'Finalement indisponible')).toMatchObject({ ok: true, statut: 'refusee' });
    await synchroniserApresGeste(tacheId);
    expect(evenements('e@sansvisavis.com', tacheId)).toHaveLength(0);
  });
});

describe('🔴 règle 5 — relancer un « Refusé » : le statut repasse « En attente » au moment de l’envoi, puis « Accepté » ou « Refusé » selon sa réponse', () => {
  it('« Refusé » → relance → « En attente » (même demande, refus gardé au journal) → accepte par le lien de la relance → « Acceptée », dans son agenda', async () => {
    const { tacheId, demande, jetonOrigine } = await rendezVous();
    expect(await refuser(jetonOrigine, 'Trop loin')).toMatchObject({ ok: true, statut: 'refusee' });
    const demandesAvant = await compter('gestion_tache_demande', tacheId);

    ENVOIS_FACTICES.length = 0;
    const r = await relancer(demande.demandeId);
    if (!r.ok) throw new Error(r.motif);
    expect(r).toMatchObject({ statutAvant: 'refusee', rouvert: true, mail: 'factice', demandeId: demande.demandeId });
    expect(await compter('gestion_tache_demande', tacheId)).toBe(demandesAvant);
    expect(await demandeLue(demande.demandeId)).toMatchObject({ id: demande.demandeId, statut: 'en_attente', utilise: false, motif: null, repondu_par: null, automatique: false });
    // le refus rouvert reste écrit : sur la relance, et dans l'historique du rendez-vous
    expect(await relancesDe(demande.demandeId)).toEqual([expect.objectContaining({ statut_avant: 'refusee', refus: true, refus_motif: 'Trop loin', refus_par_libelle: 'Emma Essai', mail_etat: 'factice' })]);
    const traces = (await lireTache(tacheId))!.traces;
    expect(traces.map((t) => t.apres)).toContainEqual({ acceptation: 'refusee', motif: 'Trop loin', canal: 'lien du mail' });
    expect(traces.at(-1)!.avant).toEqual({ invite: 'Emma Essai', acceptation: 'refusee' });
    expect(traces.at(-1)!.apres).toEqual({ invitationRelancee: 'Emma Essai', acceptation: 'en_attente' });
    expect(phraseTrace(traces.at(-1)!)).toMatch(/^Invitation relancée à Emma Essai par Arno Jorel le .* — son statut repasse de « Refusé » à « En attente »$/);
    expect((await lireTache(tacheId))!.tache.invites?.map((i) => [i.libelle, i.statut])).toEqual([['Emma Essai', 'en_attente']]);

    const nouveau = jetonDuMail(ENVOIS_FACTICES[0].corps);
    expect(await accepter(nouveau)).toMatchObject({ ok: true, statut: 'acceptee', demandeId: demande.demandeId });
    await synchroniserApresGeste(tacheId);
    expect(evenements('e@sansvisavis.com', tacheId)).toHaveLength(1);
    expect((await demandeLue(demande.demandeId)).statut).toBe('acceptee');
  });

  it('« Refusé » relancé : le lien du mail d’ORIGINE reste valable lui aussi (il peut accepter par l’ancien mail)', async () => {
    const { demande, jetonOrigine } = await rendezVous();
    expect((await refuser(jetonOrigine)).ok).toBe(true);
    expect(await accepter(jetonOrigine)).toMatchObject({ ok: false, cause: 'deja_utilise' }); // avant la relance : sa réponse est enregistrée
    const r = await relancer(demande.demandeId);
    if (!r.ok) throw new Error(r.motif);
    expect((await demandeDuJeton(jetonOrigine, 'destinataire')).verdict.ok).toBe(true);
    expect(await accepter(jetonOrigine)).toMatchObject({ ok: true, statut: 'acceptee', demandeId: demande.demandeId });
  });

  it('« Refusé » relancé, qui refuse de nouveau : « Refusée », avec son nouveau motif', async () => {
    const { demande, jetonOrigine } = await rendezVous();
    expect((await refuser(jetonOrigine, 'Premier motif')).ok).toBe(true);
    ENVOIS_FACTICES.length = 0;
    const r = await relancer(demande.demandeId);
    if (!r.ok) throw new Error(r.motif);
    expect(await refuser(jetonDuMail(ENVOIS_FACTICES[0].corps), 'Second motif')).toMatchObject({ ok: true, statut: 'refusee' });
    expect(await demandeLue(demande.demandeId)).toMatchObject({ statut: 'refusee', motif: 'Second motif' });
  });

  it('le mail de relance ne part pas : RIEN n’a changé (le « Refusé » reste « Refusé »), l’échec est tracé, et il ne compte pas dans les 10 minutes', async () => {
    const { tacheId, demande, jetonOrigine } = await rendezVous();
    expect((await refuser(jetonOrigine, 'Trop loin')).ok).toBe(true);
    const r = await relancer(demande.demandeId, { transport: transportEnPanne });
    expect(r).toMatchObject({ ok: false, cause: 'mail', statut: 502 });
    expect(r.ok ? '' : r.motif).toBe('Le mail de relance à Emma ESSAI n’est pas parti (Gmail n’a pas répondu) : rien n’a changé.');
    expect(await demandeLue(demande.demandeId)).toMatchObject({ statut: 'refusee', motif: 'Trop loin', utilise: true });
    expect(await relancesDe(demande.demandeId)).toEqual([expect.objectContaining({ mail_etat: 'echec', mail_erreur: 'Gmail n’a pas répondu.' })]);
    const derniere = (await lireTache(tacheId))!.traces.at(-1)!;
    expect(derniere.apres).toEqual({ invitationRelancee: 'Emma Essai', etat: 'echec', erreur: 'Gmail n’a pas répondu.' });
    expect(phraseTrace(derniere)).toMatch(/^Relance de l’invitation à Emma Essai non envoyée par Arno Jorel le .* \(Gmail n’a pas répondu\.\)$/);
    expect((await relancesDesTaches([tacheId])).get(cleRelance(tacheId, EMMA))).toEqual({ demandeId: demande.demandeId, dernierLe: null });
    // aussitôt après, la relance est permise (rien n'est parti vers l'invité)
    expect((await relancer(demande.demandeId)).ok).toBe(true);
    expect((await demandeLue(demande.demandeId)).statut).toBe('en_attente');
  });

  it('une invitation dont le premier mail n’était jamais parti : le rappel parti, l’acceptation envoie bien le récapitulatif', async () => {
    const c = await creerTache(lot, saisie({ confieeA: FELIX, invites: [] }), MOI);
    if (!c.ok) throw new Error(c.motif);
    const d = c.demandes![0];
    expect(await envoyerDemande(d.demandeId, d.jeton!, transportEnPanne, new Date(), lecteur)).toBe('echec');
    ENVOIS_FACTICES.length = 0;
    const r = await relancer(d.demandeId);
    if (!r.ok) throw new Error(r.motif);
    expect((await demandeLue(d.demandeId)).mail_etat).toBe('factice');
    expect((await accepter(jetonDuMail(ENVOIS_FACTICES[0].corps))).ok).toBe(true);
    expect(await envoyerRecapitulatif(d.demandeId, 'ajoutee', transportFactice, lecteur)).toBe('factice');
  });
});

describe('🔴 règle 7 — au plus une relance par invité toutes les 10 minutes ; rendez-vous passé, annulé ou effectué : aucun envoi', () => {
  it('10 minutes : refusée avant (rien n’est écrit, rien ne part), permise après ; l’autre invité du rendez-vous n’est pas concerné', async () => {
    const c = await creerTache(lot, saisie({ confieeA: EMMA, invites: [FELIX] }), MOI);
    if (!c.ok) throw new Error(c.motif);
    const emma = c.demandes!.find((d) => d.destinataireLibelle === 'Emma Essai')!;
    const felix = c.demandes!.find((d) => d.destinataireLibelle === 'Félix Essai')!;
    const t0 = new Date();
    expect((await relancer(emma.demandeId, { maintenant: t0 })).ok).toBe(true);
    ENVOIS_FACTICES.length = 0;
    const tot = await relancer(emma.demandeId, { maintenant: new Date(t0.getTime() + DELAI_RELANCE_MS - 1000) });
    expect(tot).toMatchObject({ ok: false, cause: 'delai', statut: 429, possibleLe: new Date(t0.getTime() + DELAI_RELANCE_MS).toISOString() });
    expect(tot.ok ? '' : tot.motif).toMatch(/^Une relance vient d’être envoyée à Emma ESSAI : relance possible à \d{2}h\d{2} \(au plus une toutes les 10 minutes\)\.$/);
    expect(ENVOIS_FACTICES).toHaveLength(0);
    expect(await relancesDe(emma.demandeId)).toHaveLength(1);
    // l'autre invité : sa propre relance, tout de suite
    expect((await relancer(felix.demandeId, { maintenant: new Date(t0.getTime() + 1000) })).ok).toBe(true);
    // 10 minutes plus tard : permise
    expect((await relancer(emma.demandeId, { maintenant: new Date(t0.getTime() + DELAI_RELANCE_MS + 1000) })).ok).toBe(true);
    expect(await relancesDe(emma.demandeId)).toHaveLength(2);
    // ce que la liste rend pour l'enveloppe : la demande et la dernière relance de chacun
    const lues = await relancesDesTaches([c.id]);
    expect(lues.get(cleRelance(c.id, EMMA))).toEqual({ demandeId: emma.demandeId, dernierLe: new Date(t0.getTime() + DELAI_RELANCE_MS + 1000).toISOString() });
    expect(lues.get(cleRelance(c.id, FELIX))).toEqual({ demandeId: felix.demandeId, dernierLe: new Date(t0.getTime() + 1000).toISOString() });
  });

  it('rendez-vous PASSÉ (son heure de début est atteinte) : refus « Rendez-vous passé », rien n’est écrit', async () => {
    const { tacheId, demande } = await rendezVous();
    const debut = new Date((await query<{ d: Date }>(`SELECT ((t.jour + t.heure) AT TIME ZONE 'Europe/Paris') AS d FROM gestion_tache t WHERE t.id = $1`, [tacheId])).rows[0].d);
    expect(await relancer(demande.demandeId, { maintenant: new Date(debut.getTime() - 60_000) })).toMatchObject({ ok: true });
    const apres = await relancer(demande.demandeId, { maintenant: debut });
    expect(apres).toMatchObject({ ok: false, cause: 'passe', statut: 409, motif: 'Rendez-vous passé : l’invitation ne peut plus être renvoyée.' });
    expect(await relancesDe(demande.demandeId)).toHaveLength(1);
  });

  it('rendez-vous ANNULÉ : refus « Rendez-vous annulé » ; EFFECTUÉ : refus ; invité qui a ACCEPTÉ : refus ; demande inconnue : refus', async () => {
    const a = await rendezVous();
    expect((await annulerTache(a.tacheId, MOI)).ok).toBe(true);
    expect(await relancer(a.demande.demandeId)).toMatchObject({ ok: false, cause: 'annule', statut: 409, motif: 'Rendez-vous annulé : l’invitation ne peut plus être renvoyée.' });
    const f = await rendezVous();
    expect((await marquerFaite(f.tacheId, MOI)).ok).toBe(true);
    expect(await relancer(f.demande.demandeId)).toMatchObject({ ok: false, cause: 'effectue', statut: 409 });
    const ok = await rendezVous();
    expect((await accepter(ok.jetonOrigine)).ok).toBe(true);
    const deja = await relancer(ok.demande.demandeId);
    expect(deja).toMatchObject({ ok: false, cause: 'acceptee', statut: 409, motif: 'Emma ESSAI a déjà accepté : il n’y a pas d’invitation à relancer.' });
    expect(await relancer(999_999_999)).toMatchObject({ ok: false, cause: 'inconnue', statut: 404 });
    for (const x of [a, f, ok]) expect(await relancesDe(x.demande.demandeId)).toHaveLength(0);
    // « Confirmé » (le créateur qui se confie le rendez-vous : acceptée d'office) : rien à relancer non plus, et rien n'est rendu à la liste
    const moi = await creerTache(lot, saisie({ confieeA: MOI.id, invites: [] }), MOI);
    if (!moi.ok) throw new Error(moi.motif);
    expect(await relancer(moi.demandes![0].demandeId)).toMatchObject({ ok: false, cause: 'acceptee' });
    expect((await relancesDesTaches([moi.id, ok.tacheId])).size).toBe(0);
  });

  it('l’envoi des invitations par mail est coupé dans les réglages : refus avant toute écriture', async () => {
    const { demande } = await rendezVous();
    await query(`UPDATE gestion_tache_reglage SET envoi_mail_acceptation = false WHERE id = 1`);
    try {
      expect(await relancer(demande.demandeId)).toMatchObject({ ok: false, cause: 'mails_coupes', statut: 409 });
      expect(await relancesDe(demande.demandeId)).toHaveLength(0);
    } finally {
      await query(`UPDATE gestion_tache_reglage SET envoi_mail_acceptation = true WHERE id = 1`);
    }
  });
});
