import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * SORTIE D'UN OU PLUSIEURS LOCATAIRES (Arno, 19/10/2026) — la ROUTE : la sortie d'abord, le mail ensuite ; un échec
 * d'envoi ne transforme JAMAIS une sortie enregistrée en erreur, et il est rendu tel quel (jamais un faux « envoyé »).
 */
vi.mock('../../../../lib/db/client', () => ({ query: vi.fn(), withTransaction: vi.fn(), closePool: vi.fn() }));
vi.mock('../../../../lib/location/garde', () => ({ exigerLocation: async () => ({ ok: true }) }));
vi.mock('../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 3, libelle: 'arno@exemple.fr' }) }));
/** Le droit « Gestion », RELU EN BASE par `exigerCompteActif` (simulé) : `null` = accordé, une réponse = refusé. */
let droitGestion = true;
vi.mock('../../../../lib/admin/garde', () => ({
  exigerCompteActif: async (_r: Request, module: string) => (module === 'gestion' && !droitGestion ? new Response(null, { status: 403 }) : null),
}));
const enregistrerSortie = vi.fn();
const notifierSortie = vi.fn();
vi.mock('../../../../lib/location/sortieLocatairesRepo', () => ({
  enregistrerSortie: (...a: unknown[]) => enregistrerSortie(...a),
  notifierSortie: (...a: unknown[]) => notifierSortie(...a),
  rechercherOccupants: vi.fn(async () => []), lireBail: vi.fn(), bauxDuLocataire: vi.fn(),
  corrigerSortie: vi.fn(), annulerSortie: vi.fn(),
}));

/** Arno (05/11/2026) — les mails automatiques du préavis et de la sortie (doublés : rien ne part, aucune base). */
const envoyerMailSortieAdhoc = vi.fn();
const enregistrerPreavisAvecMails = vi.fn();
const apercuMailsPreavis = vi.fn();
const destinatairesPourInfo = vi.fn();
const apercuMailsSortie = vi.fn();
const envoyerMailsSortie = vi.fn();
vi.mock('../../../../lib/location/mailsPreavisSortieRepo', () => ({
  destinatairesPourInfo: (...a: unknown[]) => destinatairesPourInfo(...a),
  apercuMailsSortie: (...a: unknown[]) => apercuMailsSortie(...a),
  envoyerMailsSortie: (...a: unknown[]) => envoyerMailsSortie(...a),
  envoyerMailSortieAdhoc: (...a: unknown[]) => envoyerMailSortieAdhoc(...a),
  enregistrerPreavisAvecMails: (...a: unknown[]) => enregistrerPreavisAvecMails(...a),
  apercuMailsPreavis: (...a: unknown[]) => apercuMailsPreavis(...a),
}));

import { GET, POST } from './route';

const demande = (corps: unknown): Request => new Request('http://localhost/api/admin/location', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
});
const FAITE = { date: '2026-10-31', vacant: true, restants: [], bail: { lotId: 7 }, sortants: [], occupationIds: [11], annexes: [] };

const ORDRE: string[] = [];
beforeEach(() => {
  enregistrerSortie.mockReset(); notifierSortie.mockReset(); droitGestion = true; ORDRE.length = 0;
  envoyerMailSortieAdhoc.mockReset().mockImplementation(async () => { ORDRE.push('adhoc'); return { etat: 'ok', envois: [] }; });
  enregistrerPreavisAvecMails.mockReset(); apercuMailsPreavis.mockReset(); apercuMailsSortie.mockReset();
});

describe('POST sortie-locataires', () => {
  it('échec d’envoi : la sortie reste « ok », et la réponse dit que le mail n’est pas parti', async () => {
    enregistrerSortie.mockResolvedValue({ etat: 'ok', data: FAITE });
    notifierSortie.mockResolvedValue({ envoye: false, motif: 'Gmail injoignable', destinataires: ['a@b.fr'], objet: 'x' });
    const r = await (await POST(demande({ action: 'sortie-locataires', occupationId: 11, sortants: [11, '12', 'x'], date: '2026-10-31' }))).json();
    expect(r).toEqual({ etat: 'ok', data: { date: '2026-10-31', vacant: true, restants: [] }, mail: { envoye: false, ignore: false, motif: 'Gmail injoignable', destinataires: ['a@b.fr'], objet: 'x' },
      adhoc: { etat: 'ok', envois: [] } });
    expect(enregistrerSortie).toHaveBeenCalledWith({ occupationId: 11, sortants: [11, 12], date: '2026-10-31' }, { id: 3, libelle: 'arno@exemple.fr' });
  });

  it('🔴 décision du 18/10/2026 : SANS le droit Gestion, la validation de sortie est REFUSÉE par le serveur (403), rien n’est écrit', async () => {
    droitGestion = false;
    const res = await POST(demande({ action: 'sortie-locataires', occupationId: 11, sortants: [11], date: '2026-10-15' }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ etat: 'refus', motif: 'La sortie est validée par un utilisateur de la Gestion.' });
    expect(enregistrerSortie).not.toHaveBeenCalled();
    expect(notifierSortie).not.toHaveBeenCalled();
    expect(envoyerMailSortieAdhoc).not.toHaveBeenCalled();
  });

  it('un refus de la sortie : aucun mail', async () => {
    enregistrerSortie.mockResolvedValue({ etat: 'refus', motif: 'La date de sortie est obligatoire.' });
    const r = await (await POST(demande({ action: 'sortie-locataires', occupationId: 11, sortants: [11], date: '' }))).json();
    expect(r).toEqual({ etat: 'refus', motif: 'La date de sortie est obligatoire.' });
    expect(notifierSortie).not.toHaveBeenCalled();
    expect(envoyerMailSortieAdhoc).not.toHaveBeenCalled();
  });

  it('🔴 Arno (05/11/2026) : le compte rendu déjà en place part TOUJOURS, PUIS l’information ADHOC ; leur issue est rendue', async () => {
    enregistrerSortie.mockResolvedValue({ etat: 'ok', data: FAITE });
    notifierSortie.mockImplementation(async () => { ORDRE.push('compte-rendu'); return { envoye: true, motif: null, destinataires: ['a@b.fr'], objet: 'x' }; });
    const envoi = { sorte: 'sortie_adhoc', objet: '[Information] Sortie de locataire(s) — 4 rue Fictive', a: ['gestion.criterimmo@gmail.com'], cc: ['gestion@criterimmo.fr'], envoye: true, motif: null };
    envoyerMailSortieAdhoc.mockImplementation(async () => { ORDRE.push('adhoc'); return { etat: 'ok', envois: [envoi] }; });
    const r = await (await POST(demande({ action: 'sortie-locataires', occupationId: 11, sortants: [11], date: '2026-10-31' }))).json();
    expect(ORDRE).toEqual(['compte-rendu', 'adhoc']);
    expect(envoyerMailSortieAdhoc).toHaveBeenCalledWith(FAITE, { id: 3, libelle: 'arno@exemple.fr' }, {}, true); // case absente : cochée
    // 🔴 Arno (05/11/2026) — les adresses RÉELLEMENT utilisées et l'objet : la modale de confirmation les montre.
    expect(r.mail).toEqual({ envoye: true, ignore: false, motif: null, destinataires: ['a@b.fr'], objet: 'x' });
    expect(r.adhoc).toEqual({ etat: 'ok', envois: [envoi] });
  });

  it('un échec du mail ADHOC ne défait pas la sortie : « ok », avec le motif', async () => {
    enregistrerSortie.mockResolvedValue({ etat: 'ok', data: FAITE });
    notifierSortie.mockResolvedValue({ envoye: true, motif: null, destinataires: [], objet: 'x' });
    envoyerMailSortieAdhoc.mockResolvedValue({ etat: 'sans_schema', motif: 'migration 457' });
    const r = await (await POST(demande({ action: 'sortie-locataires', occupationId: 11, sortants: [11], date: '2026-10-31' }))).json();
    expect(r.etat).toBe('ok');
    expect(r.adhoc).toEqual({ etat: 'sans_schema', motif: 'migration 457' });
  });
});

describe('Arno (05/11/2026) — POST apercu-preavis / enregistrer-preavis + envoyerMails', () => {
  const corps = { occupationIds: [11, '12', 'x'], recuLe: '2026-11-04', choix: { mode: 'mois', duree: 1 } };

  it('l’aperçu : lecture seule — rien n’est enregistré, rien ne part', async () => {
    apercuMailsPreavis.mockResolvedValue({ etat: 'ok', data: { mails: [], sansEmail: [], enGestion: true, dateFin: '2026-12-04', envoiPossible: true } });
    const r = await (await POST(demande({ action: 'apercu-preavis', ...corps }))).json();
    expect(r.etat).toBe('ok');
    expect(apercuMailsPreavis).toHaveBeenCalledWith({ occupationIds: [11, 12], recuLe: '2026-11-04', choix: { mode: 'mois', duree: 1 }, retouches: {} }, { id: 3, libelle: 'arno@exemple.fr' });
    expect(enregistrerPreavisAvecMails).not.toHaveBeenCalled();
  });

  it('« Valider et envoyer » : LA porte commune, mails demandés ; sans le drapeau (autres écrans) : préavis seul', async () => {
    enregistrerPreavisAvecMails.mockResolvedValue({ etat: 'ok', data: { dateMax: '2026-12-04', preavis: 2 }, mails: { etat: 'ok', envois: [] } });
    const r = await (await POST(demande({ action: 'enregistrer-preavis', ...corps, motif: null, envoyerMails: true }))).json();
    expect(r).toEqual({ etat: 'ok', data: { dateMax: '2026-12-04', preavis: 2 }, mails: { etat: 'ok', envois: [] } });
    expect(enregistrerPreavisAvecMails).toHaveBeenLastCalledWith(
      { occupationIds: [11, 12], recuLe: '2026-11-04', choix: { mode: 'mois', duree: 1 }, motif: null, retouches: {} }, { id: 3, libelle: 'arno@exemple.fr' }, true, {}, true);
    await POST(demande({ action: 'enregistrer-preavis', ...corps }));
    expect(enregistrerPreavisAvecMails.mock.calls[1][2]).toBe(false);
  });
});

describe('🔴 Arno (05/11/2026, 460) — la case « Informer nos partenaires » passe aux mails', () => {
  it('sortie : case décochée → `false` ; préavis : case décochée → `false`', async () => {
    enregistrerSortie.mockResolvedValue({ etat: 'ok', data: FAITE });
    notifierSortie.mockResolvedValue({ envoye: true, motif: null, destinataires: [], objet: 'x' });
    await POST(demande({ action: 'sortie-locataires', occupationId: 11, sortants: [11], date: '2026-10-31', informerPartenaires: false }));
    expect(envoyerMailSortieAdhoc).toHaveBeenLastCalledWith(FAITE, { id: 3, libelle: 'arno@exemple.fr' }, {}, false);
    enregistrerPreavisAvecMails.mockResolvedValue({ etat: 'ok', data: { dateMax: '2026-12-04', preavis: 1 } });
    await POST(demande({ action: 'enregistrer-preavis', occupationIds: [11], recuLe: '2026-11-04', choix: { mode: 'mois', duree: 1 }, envoyerMails: true, informerPartenaires: false }));
    expect(enregistrerPreavisAvecMails.mock.calls.at(-1)?.[4]).toBe(false);
  });
});

describe('🔴 Arno (05/11/2026) — GET ?destinatairesMails= (le picto « i ») : lecture seule, par type d’action', () => {
  it('nouvelle_location / preavis / sortie : la liste du type, avec la personne connectée ; autre valeur : pas cette lecture', async () => {
    destinatairesPourInfo.mockResolvedValue({ destinataires: [{ adresse: 'p@x.fr', libelle: 'P' }], copies: [] });
    for (const sorte of ['nouvelle_location', 'preavis', 'sortie']) {
      const r = await (await GET(new Request(`http://localhost/api/admin/location?destinatairesMails=${sorte}`))).json();
      expect(r).toEqual({ etat: 'ok', data: { destinataires: [{ adresse: 'p@x.fr', libelle: 'P' }], copies: [] } });
      expect(destinatairesPourInfo).toHaveBeenLastCalledWith(sorte, { id: 3, libelle: 'arno@exemple.fr' });
    }
    destinatairesPourInfo.mockClear();
    await GET(new Request('http://localhost/api/admin/location?destinatairesMails=autre')).catch(() => null);
    expect(destinatairesPourInfo).not.toHaveBeenCalled();
    expect(enregistrerSortie).not.toHaveBeenCalled();
  });
});

describe('🔴 Arno (06/11/2026) — le parcours en une passe : « Enregistrer » seul, et l’aperçu des mails de sortie', () => {
  it('sortie avec `envoyerMails: false` : la sortie enregistrée, AUCUN mail (ni compte rendu interne, ni partenaires)', async () => {
    enregistrerSortie.mockResolvedValue({ etat: 'ok', data: FAITE });
    const r = await (await POST(demande({ action: 'sortie-locataires', occupationId: 11, sortants: [11], date: '2026-10-31', envoyerMails: false }))).json();
    expect(r).toEqual({ etat: 'ok', data: { date: '2026-10-31', vacant: true, restants: [] }, sansMail: true });
    expect(notifierSortie).not.toHaveBeenCalled();
    expect(envoyerMailSortieAdhoc).not.toHaveBeenCalled();
  });
  it('sortie sans `envoyerMails` (les autres écrans) : comme avant, les mails partent', async () => {
    enregistrerSortie.mockResolvedValue({ etat: 'ok', data: FAITE });
    notifierSortie.mockResolvedValue({ envoye: true, motif: null, destinataires: ['a@b.fr'], objet: 'x' });
    await POST(demande({ action: 'sortie-locataires', occupationId: 11, sortants: [11], date: '2026-10-31' }));
    expect(notifierSortie).toHaveBeenCalledTimes(1);
    expect(envoyerMailSortieAdhoc).toHaveBeenCalledTimes(1);
  });
  it('`apercu-sortie` : une LECTURE (rien n’est écrit) — les mails qui partiraient', async () => {
    apercuMailsSortie.mockResolvedValue({ etat: 'ok', data: { enGestion: true, mails: [{ sorte: 'sortie_interne', objet: 'o', a: ['a@b.fr'], cc: [] }] } });
    const r = await (await POST(demande({ action: 'apercu-sortie', occupationId: 11 }))).json();
    expect(r).toEqual({ etat: 'ok', data: { enGestion: true, mails: [{ sorte: 'sortie_interne', objet: 'o', a: ['a@b.fr'], cc: [] }] } });
    expect(apercuMailsSortie).toHaveBeenCalledWith(11, { id: 3, libelle: 'arno@exemple.fr' }, { sortants: [], date: undefined, retouches: {} });
    expect(enregistrerSortie).not.toHaveBeenCalled();
  });

  /**
   * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 5) — l'aperçu rend les mails de sortie tels qu'ils partiraient (destinataires, objets, textes).
   * L'écran ne le demande que derrière « Faire sortir », réservé aux comptes de la Gestion ; le serveur le servait au seul droit Location.
   */
  it('🔴 ACCÈS BLOQUÉ : `apercu-sortie` SANS le droit Gestion → 403 (le motif de la sortie), l’aperçu n’est même pas calculé', async () => {
    droitGestion = false;
    apercuMailsSortie.mockResolvedValue({ etat: 'ok', data: { enGestion: true, mails: [{ sorte: 'sortie_interne', objet: 'o', a: ['a@b.fr'], cc: [] }] } });
    const res = await POST(demande({ action: 'apercu-sortie', occupationId: 11, sortants: [11], date: '2026-10-31' }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ etat: 'refus', motif: 'La sortie est validée par un utilisateur de la Gestion.' });
    expect(apercuMailsSortie).not.toHaveBeenCalled();
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : avec le droit Gestion, le même aperçu, les mêmes arguments (sortants, date, retouches)', async () => {
    apercuMailsSortie.mockResolvedValue({ etat: 'ok', data: { enGestion: false, mails: [] } });
    const res = await POST(demande({ action: 'apercu-sortie', occupationId: 11, sortants: [11, '12'], date: '2026-10-31' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ etat: 'ok', data: { enGestion: false, mails: [] } });
    expect(apercuMailsSortie).toHaveBeenCalledWith(11, { id: 3, libelle: 'arno@exemple.fr' }, { sortants: [11, 12], date: '2026-10-31', retouches: {} });
  });

  it('INCHANGÉ : l’aperçu d’un PRÉAVIS reste ouvert au seul droit Location (le préavis s’enregistre sans la Gestion)', async () => {
    droitGestion = false;
    apercuMailsPreavis.mockResolvedValue({ etat: 'ok', data: { mails: [] } });
    const res = await POST(demande({ action: 'apercu-preavis', occupationIds: [11], recuLe: '2026-10-01', choix: 'trois_mois' }));
    expect(res.status).toBe(200);
    expect(apercuMailsPreavis).toHaveBeenCalledTimes(1);
  });
});

describe('🔴 Arno (06/11/2026) — le mail de départ aux locataires (et sa copie aux partenaires) : SEULEMENT avec « Enregistrer et envoyer les mails »', () => {
  const DEPART = { sorte: 'sortie_locataires', objet: 'Votre départ du logement — 4 rue Fictive', a: ['alice@x.fr'], cc: ['gestion@criterimmo.fr'], envoye: true, motif: null };
  const ADHOC = { sorte: 'sortie_adhoc', objet: 'o', a: ['p@x.fr'], cc: [], envoye: true, motif: null };
  beforeEach(() => { envoyerMailsSortie.mockReset().mockResolvedValue({ etat: 'ok', envois: [DEPART, ADHOC] }); });
  it('`envoyerMails: true` : le départ PUIS les partenaires (qui en portent la copie), par une seule porte ; l’ancienne voie n’est pas appelée', async () => {
    enregistrerSortie.mockResolvedValue({ etat: 'ok', data: FAITE });
    notifierSortie.mockResolvedValue({ envoye: true, motif: null, destinataires: ['a@b.fr'], objet: 'x' });
    const r = await (await POST(demande({ action: 'sortie-locataires', occupationId: 11, sortants: [11], date: '2026-10-31', envoyerMails: true }))).json();
    expect(envoyerMailsSortie).toHaveBeenCalledWith(FAITE, { id: 3, libelle: 'arno@exemple.fr' }, {}, true, {});
    expect(envoyerMailSortieAdhoc).not.toHaveBeenCalled();
    expect(r.adhoc).toEqual({ etat: 'ok', envois: [DEPART, ADHOC] });
  });
  it('`envoyerMails` absent (comme avant) : le mail aux partenaires seul, sans départ ; `false` : aucun mail', async () => {
    enregistrerSortie.mockResolvedValue({ etat: 'ok', data: FAITE });
    notifierSortie.mockResolvedValue({ envoye: true, motif: null, destinataires: [], objet: 'x' });
    await POST(demande({ action: 'sortie-locataires', occupationId: 11, sortants: [11], date: '2026-10-31' }));
    expect(envoyerMailSortieAdhoc).toHaveBeenCalledTimes(1);
    await POST(demande({ action: 'sortie-locataires', occupationId: 11, sortants: [11], date: '2026-10-31', envoyerMails: false }));
    expect(envoyerMailsSortie).not.toHaveBeenCalled();
    expect(envoyerMailSortieAdhoc).toHaveBeenCalledTimes(1);
  });
});
