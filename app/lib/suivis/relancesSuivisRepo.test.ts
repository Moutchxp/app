import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LigneEntretien } from '../location/suiviEntretien';
import { reglagesParDefaut, type ReglagesSuivi } from './reglagesSuivis';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) LA PASSE DES RELANCES ET LES RÉGLAGES EN BASE — base simulée, file simulée : rien n'est écrit ni envoyé.
 *   · relances DÉSACTIVÉES (défaut) : AUCUN mail, RIEN n'est écrit ;
 *   · activées : la relance notée au journal AVANT la mise en file, le lien mail ↔ ligne (origine automatique), un mail à UNE seule adresse, sans copie ;
 *   · l'enregistrement des réglages : relu sous verrou, une ligne de journal par changement (qui, ancienne → nouvelle) ;
 *   · le justificatif enregistré : un arrêt au journal des envois. ══
 */
const h = vi.hoisted(() => ({ sql: [] as { s: string; p: unknown[] }[], reglages: null as null | ReglagesSuivi, lignes: [] as unknown[], journal: [] as unknown[], file: [] as unknown[], premier: true }));
async function q(sql: string, p: unknown[] = []): Promise<{ rows: Record<string, unknown>[]; rowCount?: number }> {
  const s = sql.replace(/\s+/g, ' ').trim();
  h.sql.push({ s, p });
  if (s.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
  if (s.startsWith('SELECT jours_avant')) {
    const r = h.reglages;
    return { rows: r === null ? [] : [{ jours_avant: r.joursAvant, heure_debut: r.heureDebut, heure_fin: r.heureFin, report_jour_ouvre: r.reportJourOuvre, modele_premier: r.modelePremier,
      relances_actives: r.relancesActives, periodicites: r.periodicites, echeance_mois_jour: r.echeanceMoisJour, jours_fenetre: r.joursFenetre, lancement: r.lancement, cadence_alerte_jours: r.cadenceAlerteJours }] };
  }
  // 🔴 (04/12/2026) la frise enregistrée : pas de table → la configuration de départ
  if (s.startsWith("SELECT to_regclass('public.gestion_suivi_categories')")) return { rows: [{ ok: false }] };
  // 🔴 (04/12/2026, 546) les chaînes d'escalade du réglage posé
  if (s.startsWith('SELECT pour, etapes, renvoi_jours FROM gestion_suivi_chaine')) return { rows: (h.reglages?.chaines ?? []).map((ch) => ({ pour: ch.pour, renvoi_jours: ch.renvoiJours,
    etapes: ch.etapes.map((e) => ({ modele: e.modele, delai_jours: e.delaiJours, envois: e.envois })) })) };
  if (s.startsWith('SELECT r.modele, r.delai_jours')) return { rows: (h.reglages?.relances ?? []).map((x) => ({ modele: x.modele, delai_jours: x.delaiJours, max_relances: x.maxRelances, modele_relance: x.modeleRelance, actif: x.actif ?? true })) };
  if (s.startsWith('SELECT lot_id::text AS lot, personne, echeance, sorte')) return { rows: h.journal as Record<string, unknown>[] };
  if (s.startsWith('SELECT (now() AT TIME ZONE')) return { rows: [{ j: '2026-12-11' }] };
  if (s.startsWith('SELECT id::text, cle, nom, reserve')) return { rows: [] }; // 🔴 (03/12/2026) aucun modèle modifié ni ajouté
  if (/^(INSERT|UPDATE)/.test(s)) return { rows: [{ id: '1' }], rowCount: 1 };
  throw new Error(`requête non prévue : ${s.slice(0, 120)}`);
}
vi.mock('../db/client', () => ({ query: (s: string, p?: unknown[]) => q(s, p), withTransaction: async (f: (x: typeof q) => unknown) => f(q) }));
vi.mock('../location/sondeLocation', () => ({ colonneExisteMemo: async () => true }));
vi.mock('./modulesSuivisRepo', () => ({ moduleSuiviActif: async () => true }));
// 🔴🔴 (04/12/2026) ① « Envoi automatique du premier mail » : les relances automatiques ne partent jamais sans lui
vi.mock('./modeAutomatisationRepo', () => ({ premierAutomatiqueActif: async () => h.premier }));
vi.mock('../location/suiviEntretienRepo', () => ({ lireSuiviEntretiens: async () => ({ lignes: h.lignes }) }));
const { passeRelancesSuivi, unitesDesLignes } = await import('./relancesSuivisRepo');
const { enregistrerReglagesSuivi, lireReglagesSuivi, noterArretJustificatif, poserRelancesActives } = await import('./reglagesSuivisRepo');

const ligne = (): LigneEntretien => ({ cle: '7-1', lotId: 7, lotCle: 'L7', logement: '7 rue _TEST', locataire: { locataireId: 1, occupationId: 3, nom: '_TEST Durand', emails: ['durand@exemple.test'], entree: null, telephones: [] },
  echeances: [{ entretienId: 12, sorte: 'chaudiere', nom: null, dateAnniversaire: '2027-01-15', periodiciteMois: 12, issueDUneRealisation: false }], realisations: [],
  mails: [{ le: '2026-12-01T09:05', a: ['durand@exemple.test'], copies: 0, modele: 'rappel', lien: null }] } as unknown as LigneEntretien);
const A_11H = new Date('2026-12-11T09:30:00Z'); // vendredi 11/12/2026, 10 h 30 à Paris
const ecritures = () => h.sql.filter((x) => /^(INSERT|UPDATE|DELETE)/.test(x.s));
const deps = { maintenant: A_11H, enFile: vi.fn(async (d: unknown) => { h.file.push(d); return 1; }), lancer: () => undefined, signature: async () => '' };
beforeEach(() => { h.sql = []; h.reglages = null; h.lignes = [ligne()]; h.journal = []; h.file = []; h.premier = true; });

describe('🔴🔴 la passe des relances', () => {
  it('relances DÉSACTIVÉES (le réglage par défaut) : AUCUN mail, RIEN n’est écrit', async () => {
    h.reglages = reglagesParDefaut('entretiens');
    expect(await passeRelancesSuivi('entretiens', deps)).toEqual({ etat: 'interrupteur_coupe', jour: '2026-12-11', auraientPu: 0 });
    expect(ecritures()).toEqual([]);
    expect(h.file).toEqual([]);
  });
  it('🔴🔴 (Arno, 04/12/2026) ② activé mais ① désactivé (la combinaison interdite) : le moteur ne lance AUCUNE relance, rien n’est écrit', async () => {
    h.reglages = { ...reglagesParDefaut('entretiens'), relancesActives: true }; h.premier = false;
    expect(await passeRelancesSuivi('entretiens', deps)).toEqual({ etat: 'interrupteur_coupe', jour: '2026-12-11', auraientPu: 0 });
    expect(ecritures()).toEqual([]);
    expect(h.file).toEqual([]);
  });
  it('hors du créneau réglé : rien', async () => {
    h.reglages = { ...reglagesParDefaut('entretiens'), relancesActives: true, heureDebut: 14, heureFin: 16 };
    expect((await passeRelancesSuivi('entretiens', deps)).etat).toBe('hors_fenetre');
    expect(ecritures()).toEqual([]);
  });
  it('activées : la relance au journal AVANT la file, le lien mail ↔ ligne (automatique) ; UN mail, UNE adresse, sans copie ni copie cachée', async () => {
    h.reglages = { ...reglagesParDefaut('entretiens'), relancesActives: true, chaines: reglagesParDefaut('entretiens').chaines.map((ch) => ({ ...ch, etapes: ch.etapes.map((e, k) => (k === 1 ? { ...e, delaiJours: 10 } : e)) })) };
    const r = await passeRelancesSuivi('entretiens', deps);
    expect(r).toEqual({ etat: 'passe', jour: '2026-12-11', envoyes: 1, arrets: 0, echecs: 0 });
    const w = ecritures();
    expect(w.map((x) => x.s.split(' (')[0])).toEqual(['INSERT INTO gestion_suivi_envoi', 'INSERT INTO gestion_location_mail_entretien']);
    // 🔴 (04/12/2026) la chaîne : après « Rappel d’entretien », l’étape ② « Relance — entretien à prévoir »
    expect(w[0].p.slice(0, 7)).toEqual(['entretiens', 7, '1', '12:2027-01-15', 'relance', 1, 'relance']);
    expect(w[1].p).toEqual([7, 1, 'entretiens-relance-auto:7:1:2026-12-11', 'relance']);
    expect(h.file).toHaveLength(1);
    expect(h.file[0]).toMatchObject({ a: ['durand@exemple.test'], cc: [], cci: [], interne: false, cleIdempotence: 'entretiens-relance-auto:7:1:2026-12-11',
      cibles: [{ sorte: 'lot', cle: 'L7', id: 7, libelle: '7 rue _TEST' }] });
  });
  it('déjà relancé aujourd’hui (le journal a la ligne du jour) : l’index unique n’écrit rien, aucun mail ne repart', async () => {
    h.reglages = { ...reglagesParDefaut('entretiens'), relancesActives: true, chaines: reglagesParDefaut('entretiens').chaines.map((ch) => ({ ...ch, etapes: ch.etapes.map((e, k) => (k === 1 ? { ...e, delaiJours: 10 } : e)) })) };
    h.journal = [{ lot: '7', personne: '1', echeance: '12:2027-01-15', sorte: 'premier', rang: null, jour: '2026-12-11', raison: null, modele: 'rappel' }];
    expect(await passeRelancesSuivi('entretiens', deps)).toEqual({ etat: 'passe', jour: '2026-12-11', envoyes: 0, arrets: 0, echecs: 0 });
    expect(h.file).toEqual([]);
  });
  it('les destinataires d’une ligne : ses échéances ouvertes (premier mail dû), ses mails partis ; une ligne à jour : aucune chaîne', () => {
    const r = reglagesParDefaut('entretiens');
    expect(unitesDesLignes('entretiens', [ligne()], '2026-12-11', r).map((u) => [u.personne, u.echeances.map((e) => e.cle), u.mails.length])).toEqual([['1', ['12:2027-01-15'], 1]]);
    expect(unitesDesLignes('entretiens', [ligne()], '2026-11-20', r)).toEqual([]); // J-45 = 01/12 : pas encore dû
    const aJour = { ...ligne(), echeances: [{ ...ligne().echeances[0], dateAnniversaire: '2027-11-15', issueDUneRealisation: true }] } as LigneEntretien;
    expect(unitesDesLignes('entretiens', [aJour], '2026-12-11', r)).toEqual([]);
  });
});

describe('🔴🔴 les réglages en base', () => {
  it('🔴🔴 (Arno, 04/12/2026) le serveur REFUSE ② sans ① ; avec ①, ② s’active ; ② se désactive toujours', async () => {
    h.reglages = reglagesParDefaut('assurance_locataire'); h.premier = false;
    expect(await poserRelancesActives('assurance_locataire', true, { id: 5, libelle: '_TEST a.jorel' })).toEqual({ etat: 'refus', motif: 'Activez d’abord l’envoi automatique du premier mail. Rien n’a été modifié.' });
    expect(ecritures()).toEqual([]);
    h.premier = true;
    expect(await poserRelancesActives('assurance_locataire', true, { id: 5, libelle: '_TEST a.jorel' })).toMatchObject({ etat: 'ok', changements: 1 });
    h.sql = []; h.reglages = { ...reglagesParDefaut('assurance_locataire'), relancesActives: true }; h.premier = false;
    expect(await poserRelancesActives('assurance_locataire', false, { id: 5, libelle: '_TEST a.jorel' })).toMatchObject({ etat: 'ok', changements: 1 });
  });
  it('sans ligne : les valeurs d’avant', async () => {
    expect(await lireReglagesSuivi('assurance_pno')).toEqual(reglagesParDefaut('assurance_pno'));
  });
  it('enregistrer : relu sous verrou ; une ligne de journal par changement (qui, ancienne → nouvelle) ; rien de changé : rien d’écrit', async () => {
    h.reglages = reglagesParDefaut('entretiens');
    expect(await enregistrerReglagesSuivi('entretiens', { joursAvant: 45 }, { id: 5, libelle: '_TEST a.jorel' })).toMatchObject({ etat: 'ok', changements: 0 });
    expect(ecritures()).toEqual([]);
    expect(h.sql.find((x) => x.s.startsWith('SELECT jours_avant'))?.s).toContain('FOR UPDATE');
    // 🔴🔴 (04/12/2026) la suite COMMUNE des Entretiens (un sujet = un seul destinataire) : l'urgence renvoyée 5 fois ; le délai du premier mail n'ajoute pas
    //    de ligne « relances » (il a la sienne)
    const e = (modele: string, delaiJours: number, envois: number, categorie: string) => ({ modele, modeleProprietaire: modele, delaiJours, envois, categorie });
    // 🔴🔴 (04/12/2026) la chaîne = la bibliothèque : les 5 modèles de relance des Entretiens ; le dernier renvoyé 5 fois
    const commun = { pour: 'commun', renvoiJours: 15, etapes: [e('rappel', 30, 1, 'alerte'), e('relance', 15, 1, 'alerte'), e('depasse', 1, 1, 'depasse'), e('depasse_2', 15, 1, 'depasse'), e('depasse_n', 15, 5, 'depasse')] };
    const r = await enregistrerReglagesSuivi('entretiens', { joursAvant: 30, chaines: [commun] }, { id: 5, libelle: '_TEST a.jorel' });
    expect(r).toMatchObject({ etat: 'ok', changements: 2 });
    const journal = ecritures().filter((x) => x.s.startsWith('INSERT INTO gestion_suivi_reglage_journal'));
    const texte = (n: number) => '① Rappel d’entretien / propriétaire : Rappel d’entretien (propriétaire) (1 envoi, 30 j avant la date anniversaire) → '
      + '② Relance — entretien à prévoir / propriétaire : Relance — entretien à prévoir (propriétaire) (1 envoi, 15 j après) → '
      + '③ Entretien dépassé — urgence / propriétaire : Entretien dépassé — urgence (propriétaire) (1 envoi, 1 j après la date anniversaire) → '
      + '④ 2e relance — entretien dépassé / propriétaire : 2e relance — entretien dépassé (propriétaire) (1 envoi, 15 j après) → '
      + `⑤ Relance n°… — entretien toujours non justifié / propriétaire : Relance n°… — entretien toujours non justifié (propriétaire) (15 j après ; puis tous les 15 j, ${n} fois)`;
    expect(journal.map((x) => x.p)).toEqual([
      ['entretiens', 'joursAvant', 'Premier mail : jours avant l’échéance', '45', '30', 5, '_TEST a.jorel'],
      ['entretiens', 'chaine.commun', 'Relances automatiques (locataire ou propriétaire)', texte(3), texte(5), 5, '_TEST a.jorel'],
    ]);
    // une seule ligne : la suite commune (547)
    expect(ecritures().filter((x) => x.s.startsWith('INSERT INTO gestion_suivi_chaine')).map((x) => x.p[1])).toEqual(['commun']);
  });
  it('refusé : la raison, rien n’est écrit', async () => {
    h.reglages = reglagesParDefaut('entretiens');
    expect(await enregistrerReglagesSuivi('entretiens', { heureDebut: 12, heureFin: 10 }, { id: 5, libelle: '_TEST' })).toEqual({ etat: 'refus', motif: 'L’heure de fin du créneau doit être après l’heure de début.' });
    expect(ecritures()).toEqual([]);
  });
  it('🔴 le justificatif enregistré : un arrêt au journal des envois, pour chaque destinataire et chaque échéance couverte', async () => {
    await noterArretJustificatif('entretiens', { lotId: 7, personnes: ['1', 'p4'], echeances: ['12:2027-01-15'], auteur: { id: 5, libelle: '_TEST a.jorel' } });
    expect(ecritures().map((x) => x.p)).toEqual([['entretiens', 7, '1', '12:2027-01-15', '2026-12-11', '_TEST a.jorel'], ['entretiens', 7, 'p4', '12:2027-01-15', '2026-12-11', '_TEST a.jorel']]);
    expect(ecritures()[0].s).toContain("'arret', 'justificatif'");
  });
});
