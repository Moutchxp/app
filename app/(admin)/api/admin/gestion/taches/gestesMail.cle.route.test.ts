import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) LES GESTES DES TÂCHES QUI ENVOIENT UN MAIL — UNE CLÉ PAR CLIC, AUX ROUTES : « tous les gestes encore non couverts
 * reçoivent la clé par clic et la reprise automatique, sur le modèle exact du lot précédent ». Les VRAIES routes (création, annulation, renvoi d'une
 * invitation) et la VRAIE garde (`gesteIdempotentRepo`), sur une base SIMULÉE (la table 573 en mémoire) ; les dépôts qui écrivent et les envois sont
 * simulés et COMPTÉS : une même clé ne crée jamais deux tâches, n'annule jamais deux fois, n'envoie jamais deux mails.
 */
interface Ligne { fini_le: Date | null; cree_le: Date; statut: number | null; reponse: unknown }
const table = vi.hoisted(() => new Map<string, Ligne>());
const h = vi.hoisted(() => ({
  creerTache: vi.fn(), annulerTache: vi.fn(), lireAvant: vi.fn(), prevenirAnnulation: vi.fn(), prevenirLocataires: vi.fn(), envoisAuxContacts: vi.fn(),
  synchro: vi.fn(), envoyerAuxInvites: vi.fn(), envoyerSiAutorise: vi.fn(), renvoyerInvitation: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../../../../lib/db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (/^INSERT INTO gestion_geste_idempotent/.test(s)) {
      const cle = String(params[0]);
      if (table.has(cle)) return { rows: [], rowCount: 0 };
      table.set(cle, { fini_le: null, cree_le: new Date(), statut: null, reponse: null });
      return { rows: [{ cle }], rowCount: 1 };
    }
    if (/^UPDATE gestion_geste_idempotent/.test(s)) { const l = table.get(String(params[0])); if (l) { l.fini_le = new Date(); l.statut = params[1] as number; l.reponse = JSON.parse(String(params[2])); } return { rows: [], rowCount: 1 }; }
    if (/^SELECT fini_le, cree_le, statut, reponse FROM gestion_geste_idempotent/.test(s)) { const l = table.get(String(params[0])); return { rows: l ? [{ ...l }] : [], rowCount: l ? 1 : 0 }; }
    return { rows: [], rowCount: 0 };
  }),
  withTransaction: vi.fn(), closePool: vi.fn(),
}));
vi.mock('../../../../../lib/admin/garde', () => ({ exigerCompteActif: vi.fn(async () => null) }));
vi.mock('../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: vi.fn(async () => ({ id: 2, libelle: 'a.jorel@x.fr' })) }));
vi.mock('../../../../../lib/gestion/schema', () => ({ tachesDisponibles: vi.fn(async () => true), piecesTacheDisponible: vi.fn(async () => false), gesteIdempotentDisponible: async () => true }));
vi.mock('../../../../../lib/gestion/tachesRepo', () => ({
  creerTache: h.creerTache, listerTaches: vi.fn(), renvoyerDemande: vi.fn(), actualiserContact: vi.fn(), ajouterPieces: vi.fn(), annulerTache: h.annulerTache,
  retirerPiece: vi.fn(), decalerTache: vi.fn(), lireTache: vi.fn(), marquerFaite: vi.fn(), modifierTache: vi.fn(), rouvrirTache: vi.fn(),
}));
vi.mock('../../../../../lib/gestion/annulationTacheRepo', () => ({ lireAvantAnnulation: h.lireAvant, prevenirAnnulation: h.prevenirAnnulation }));
vi.mock('../../../../../lib/location/annulationRdvLocataires', () => ({ prevenirLocatairesAnnulation: h.prevenirLocataires }));
vi.mock('../../../../../lib/gestion/invitationsContactsAutorisees', () => ({ envoisAuxContacts: h.envoisAuxContacts, lireRetouchesExterieurs: () => ({ ok: true, retouches: {} }) }));
vi.mock('../../../../../lib/gestion/acceptationAutorisee', () => ({ envoyerAuxInvites: h.envoyerAuxInvites, envoyerSiAutorise: h.envoyerSiAutorise }));
vi.mock('../../../../../lib/gestion/invitesRepo', () => ({ renvoyerInvitation: h.renvoyerInvitation, changerDestinataire: vi.fn(), erreurMailDemande: vi.fn() }));
vi.mock('../../../../../lib/gestion/jetonCollaborateur', () => ({ jetonPourRequete: vi.fn() }));
vi.mock('../../../../../lib/gestion/tachesDrive', () => ({ relirePieces: vi.fn() }));
vi.mock('../../../../../lib/gestion/agendaSynchroRepo', () => ({ declencherReprise: vi.fn(), synchroniserApresGeste: h.synchro, reessayerSynchro: vi.fn(), phraseSynchro: () => '' }));
vi.mock('../../../../../lib/location/perimetreRequete', () => ({ dansLePerimetreDuTest: (_r: unknown, f: () => unknown) => f() }));

import { POST } from './route';
import { PATCH } from './[id]/route';

const ctx = { params: Promise.resolve({ id: '41' }) };
const creer = (corps: unknown) => POST(new Request('http://local/api/admin/gestion/taches', { method: 'POST', body: JSON.stringify(corps) }));
const agir = (corps: unknown) => PATCH(new Request('http://local/api/admin/gestion/taches/41', { method: 'PATCH', body: JSON.stringify(corps) }), ctx);
const SAISIE = { lotId: 7, objet: 'Relevé des compteurs', jour: '2027-01-15', heure: '10:00', dureeMinutes: 60, note: '', confieeA: 5, evenementId: null, rappels: [], sorte: 'rdv', invites: [9] };
const DEMANDES = [{ statut: 'en_attente', jeton: 'j1', demandeId: 31, inviteId: 7, destinataireLibelle: 'Emma Essai' }];
const AVANT = { titre: 'Pré-visite', rdv: true, adresse: null, jour: '2026-11-20', heure: '10:00', dureeMinutes: 30, reponses: [] };

beforeEach(() => {
  table.clear();
  for (const f of Object.values(h)) f.mockReset();
  h.creerTache.mockResolvedValue({ ok: true, id: 41, demandes: DEMANDES });
  h.envoyerAuxInvites.mockResolvedValue([{ destinataire: 'Emma Essai', etat: 'envoye', objet: 'Invitation : Relevé des compteurs' }]);
  h.envoisAuxContacts.mockResolvedValue([]);
  h.synchro.mockResolvedValue('');
  h.annulerTache.mockResolvedValue({ ok: true, id: 41 });
  h.lireAvant.mockResolvedValue(AVANT);
  h.prevenirAnnulation.mockResolvedValue([{ destinataire: 'Cédric JULLIEN', etat: 'envoye', objet: '[Copie interne] Rendez-vous annulé — Pré-visite' }]);
  h.prevenirLocataires.mockResolvedValue([]);
  h.renvoyerInvitation.mockResolvedValue({ ok: true, id: 41, demandes: DEMANDES, message: 'Invitation renvoyée à Emma Essai.' });
});

describe('🔴🔴 la création d’une tâche (invitations des collègues, mails des contacts) : la même clé ne crée qu’UNE tâche et n’envoie qu’une fois', () => {
  it('trois requêtes de la même clé (le clic, puis deux tentatives de la reprise) : créée UNE fois, UN envoi ; les suivantes rejouent la réponse, deja: true', async () => {
    const corps = { ...SAISIE, cleIdempotence: 'tache-creer-m1abc-xyz12345' };
    const a = await creer(corps); const b = await creer(corps); const c = await creer(corps);
    expect(h.creerTache).toHaveBeenCalledTimes(1);
    expect(h.envoyerAuxInvites).toHaveBeenCalledTimes(1);
    expect([a.status, b.status, c.status]).toEqual([200, 200, 200]);
    const ja = await a.json() as Record<string, unknown>;
    expect(ja).toMatchObject({ etat: 'ok', id: 41, collaborateurs: [{ destinataire: 'Emma Essai', etat: 'envoye' }] });
    expect(await b.json()).toEqual({ ...ja, deja: true });
    expect(await c.json()).toEqual({ ...ja, deja: true });
    expect(table.get('tache-creer-m1abc-xyz12345')).toMatchObject({ statut: 200 });
  });
  it('deux clés différentes : deux tâches (deux clics volontaires) ; sans clé : comme avant, à chaque requête, rien dans la table', async () => {
    await creer({ ...SAISIE, cleIdempotence: 'tache-creer-m2abc-xyz12345' });
    await creer({ ...SAISIE, cleIdempotence: 'tache-creer-m3abc-xyz12345' });
    await creer(SAISIE); await creer(SAISIE);
    expect(h.creerTache).toHaveBeenCalledTimes(4);
    expect(table.size).toBe(2);
  });
  it('une saisie refusée (sans objet) est refusée AVANT la garde : aucune clé posée, rien créé', async () => {
    const r = await creer({ ...SAISIE, objet: '', cleIdempotence: 'tache-creer-m4abc-xyz12345' });
    expect(r.status).toBe(400);
    expect(h.creerTache).not.toHaveBeenCalled();
    expect(table.size).toBe(0);
  });
});

describe('🔴🔴 les gestes sur une tâche qui envoient (annuler : les avis ; renvoyer une invitation) : la même clé → un seul geste, un seul mail', () => {
  it('« annuler » deux fois avec la même clé : annulée UNE fois, les acceptants prévenus UNE fois, la seconde réponse rejouée (deja: true)', async () => {
    const corps = { geste: 'annuler', cleIdempotence: 'tache-annuler-m5abc-xyz12345' };
    const a = await agir(corps); const b = await agir(corps);
    expect(h.annulerTache).toHaveBeenCalledTimes(1);
    expect(h.prevenirAnnulation).toHaveBeenCalledTimes(1);
    const ja = await a.json() as Record<string, unknown>;
    expect(ja).toMatchObject({ etat: 'ok', id: 41, collaborateurs: [{ destinataire: 'Cédric JULLIEN', etat: 'envoye' }] });
    expect(b.status).toBe(200);
    expect(await b.json()).toEqual({ ...ja, deja: true });
    expect(table.get('tache-annuler-m5abc-xyz12345')).toMatchObject({ statut: 200 });
  });
  it('« renvoyer l’invitation » : la même clé → UN nouveau lien, UN mail ; un REFUS (moins de 2 minutes) rejoué tel quel, sans nouveau renvoi', async () => {
    const corps = { geste: 'renvoyerInvitation', inviteId: 7, cleIdempotence: 'tache-renvoyer-m6abc-xyz12345' };
    const a = await agir(corps); const b = await agir(corps);
    expect(h.renvoyerInvitation).toHaveBeenCalledTimes(1);
    expect(h.envoyerAuxInvites).toHaveBeenCalledTimes(1);
    expect((await a.json() as { message: string }).message).toBe('Invitation renvoyée à Emma Essai.');
    expect(await b.json()).toMatchObject({ etat: 'ok', message: 'Invitation renvoyée à Emma Essai.', deja: true });
    h.renvoyerInvitation.mockResolvedValue({ ok: false, statut: 429, motif: 'Attendez 2 minutes entre deux renvois.' });
    const refus = { geste: 'renvoyerInvitation', inviteId: 7, cleIdempotence: 'tache-renvoyer-m7abc-xyz12345' };
    const c = await agir(refus); const d = await agir(refus);
    expect([c.status, d.status]).toEqual([429, 429]);
    expect(await d.json()).toEqual({ erreur: 'Attendez 2 minutes entre deux renvois.', deja: true });
    expect(h.renvoyerInvitation).toHaveBeenCalledTimes(2);
  });
  it('un geste SANS clé (un écran d’avant, « faite ») : comme avant, à chaque requête ; la table reste vide', async () => {
    const { marquerFaite } = await import('../../../../../lib/gestion/tachesRepo');
    (marquerFaite as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, id: 41 });
    h.envoyerSiAutorise.mockResolvedValue(null);
    await agir({ geste: 'faite' }); await agir({ geste: 'faite' });
    expect(marquerFaite).toHaveBeenCalledTimes(2);
    expect(table.size).toBe(0);
  });
});
