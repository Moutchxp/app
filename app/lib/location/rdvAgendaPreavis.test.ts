import { describe, expect, it } from 'vitest';
import {
  LIBELLE_LIEN_COMPTE_RENDU, blocsRdvAgenda, descriptionRdvAgenda, echapperHtml, nomsLocataires, titreRdvAgenda, type DonneesRdvAgenda,
} from './rdvAgendaPreavis';
import { construireEvenement, estNotreEvenement, type ContenuTache } from '../gestion/agendaTache';

/**
 * 🔴🔴 Arno (04/12/2026) — LE RENDEZ-VOUS D'AGENDA D'UNE PRÉ-VISITE OU D'UN ÉTAT DES LIEUX DE SORTIE : un vrai titre, une vraie description,
 * le lien du compte rendu TOUT EN HAUT (pré-visite seulement, sans jeton), « non renseigné » pour ce qui manque. PUR.
 */
const D = (o: Partial<DonneesRdvAgenda> = {}): DonneesRdvAgenda => ({
  sorte: 'previsite',
  lienCompteRendu: 'https://app.test/admin/location/previsite/669/compte-rendu',
  bien: { adresse: '2 rue Anatole France, 92400 Courbevoie', batiment: 'Bât. A', etage: '3e étage', porte: '32', type: 'Appartement · non meublé',
    lots: ['lot n° 309 (Appartement)', 'Cave : lot n° 412 — n° 7'] },
  acces: { digicodes: '4512B', informations: 'Interphone au nom de l’agence', ascenseur: 'oui' },
  locataires: [
    { nom: 'Maria _TEST SIDERIS', telephones: ['0699697747'], emails: ['maria@exemple.test'], entree: '2021-09-01' },
    { nom: 'Enzo _TEST SIDERIS', telephones: [], emails: [], entree: null },
  ],
  preavis: { recuLe: '2026-11-25', finLe: '2026-12-25' },
  confirmationLocataires: 'Locataires : En attente',
  proprietaires: [{ nom: 'M. _TEST PROPRIO', telephones: ['+33145678900'], emails: ['proprio@exemple.test'] }],
  collaborateurs: ['Jean-Baptiste PONS — En attente'],
  fixePar: 'Alexandra DA SILVA',
  lienFiche: 'https://app.test/admin/gestion?ecran=annuaire&fiche=lot-309',
  ...o,
});
const texte = (html: string): string => html.replace(/<br>/g, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

describe('le titre', () => {
  it('« Pré-visite — NOMS — adresse » et « État des lieux de sortie — NOMS — adresse »', () => {
    expect(titreRdvAgenda('previsite', ['Maria SIDERIS', 'Enzo SIDERIS'], '2 rue Anatole France, 92400 Courbevoie'))
      .toBe('Pré-visite — Maria SIDERIS et Enzo SIDERIS — 2 rue Anatole France, 92400 Courbevoie');
    expect(titreRdvAgenda('edl', ['Maria SIDERIS'], '2 rue Anatole France')).toBe('État des lieux de sortie — Maria SIDERIS — 2 rue Anatole France');
    expect(nomsLocataires(['A', 'B', 'C'])).toBe('A, B et C');
    // rien de connu : dit, jamais un titre vide
    expect(titreRdvAgenda('previsite', [], null)).toBe('Pré-visite — locataires non renseignés — adresse non renseignée');
  });
});

describe('la description : l’ordre d’Arno', () => {
  it('pré-visite : le lien du compte rendu TOUT EN HAUT, puis bien, accès, locataires, propriétaires, collaborateurs', () => {
    expect(blocsRdvAgenda(D()).map((b) => b.cle)).toEqual(['compte_rendu', 'bien', 'acces', 'locataires', 'proprietaires', 'collaborateurs']);
    const html = descriptionRdvAgenda(D());
    expect(html.startsWith(`<a href="https://app.test/admin/location/previsite/669/compte-rendu"><b>${LIBELLE_LIEN_COMPTE_RENDU}</b></a>`)).toBe(true);
    const t = texte(html);
    const ordre = ['OUVRIR LE COMPTE RENDU', '━━ BIEN ━━', '━━ ACCÈS ━━', '━━ LOCATAIRES ━━', '━━ PROPRIÉTAIRE ━━', '━━ COLLABORATEURS ━━', 'Fiche du bien'];
    const positions = ordre.map((x) => t.indexOf(x));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });
  it('le lien du compte rendu : la page de l’interface (connexion obligatoire), SANS jeton ni code dans l’adresse', () => {
    const html = descriptionRdvAgenda(D());
    const lien = /<a href="([^"]+)"><b>▶/.exec(html)?.[1] ?? '';
    expect(lien).toBe('https://app.test/admin/location/previsite/669/compte-rendu');
    expect(lien).not.toMatch(/[?#&]|jeton|token|code=/i);
    expect(texte(html)).toContain('connexion obligatoire');
  });
  it('chaque bloc dit tout ce qui est demandé', () => {
    const t = texte(descriptionRdvAgenda(D()));
    for (const x of ['Adresse : 2 rue Anatole France, 92400 Courbevoie', 'Bâtiment / cage d’escalier : Bât. A', 'Étage : 3e étage', 'N° de porte : 32',
      'Type de bien : Appartement · non meublé', 'Lots concernés : lot n° 309 (Appartement) · Cave : lot n° 412 — n° 7',
      'Digicode(s) : 4512B', 'Informations d’accès : Interphone au nom de l’agence', 'Ascenseur : oui',
      'Maria _TEST SIDERIS', 'Tél. : 06 99 69 77 47', 'E-mail : maria@exemple.test', 'Entrée dans les lieux : 01/09/2021',
      'Préavis reçu le : 25/11/2026', 'Fin du préavis le : 25/12/2026', 'Confirmation des locataires : Locataires : En attente',
      'M. _TEST PROPRIO', 'Tél. : +33 1 45 67 89 00', 'E-mail : proprio@exemple.test',
      'Collaborateur en charge : Jean-Baptiste PONS — En attente', 'Rendez-vous fixé par : Alexandra DA SILVA']) expect(t).toContain(x);
  });
  it('🔴 un champ non renseigné s’écrit « non renseigné » — jamais omis en silence', () => {
    const vide = D({
      lienCompteRendu: null, bien: { adresse: null, batiment: null, etage: null, porte: null, type: null, lots: [] },
      acces: { digicodes: null, informations: null, ascenseur: null }, preavis: { recuLe: null, finLe: null }, confirmationLocataires: null,
      locataires: [{ nom: 'Enzo _TEST', telephones: [], emails: [], entree: null }], proprietaires: [], collaborateurs: [], fixePar: null,
    });
    const t = texte(descriptionRdvAgenda(vide));
    for (const x of ['lien non renseigné', 'Adresse : non renseigné', 'Bâtiment / cage d’escalier : non renseigné', 'Étage : non renseigné',
      'N° de porte : non renseigné', 'Type de bien : non renseigné', 'Lots concernés : non renseigné', 'Digicode(s) : non renseigné',
      'Informations d’accès : non renseigné', 'Ascenseur : non renseigné', 'Tél. : non renseigné', 'E-mail : non renseigné',
      'Entrée dans les lieux : non renseigné', 'Préavis reçu le : non renseigné', 'Fin du préavis le : non renseigné',
      'Confirmation des locataires : non renseigné', '━━ PROPRIÉTAIRE ━━\nnon renseigné', 'Collaborateur en charge : non renseigné',
      'Rendez-vous fixé par : non renseigné']) expect(t).toContain(x);
  });
  it('état des lieux de sortie : EXACTEMENT le même contenu, sans le lien du compte rendu', () => {
    const edl = blocsRdvAgenda(D({ sorte: 'edl' }));
    expect(edl.map((b) => b.cle)).toEqual(['bien', 'acces', 'locataires', 'proprietaires', 'collaborateurs']);
    expect(edl).toEqual(blocsRdvAgenda(D()).slice(1));
    expect(descriptionRdvAgenda(D({ sorte: 'edl' }))).not.toContain('COMPTE RENDU');
  });
  it('les valeurs sont échappées (aucune balise injectée par une saisie)', () => {
    expect(echapperHtml('<b>"x" & y</b>')).toBe('&lt;b&gt;&quot;x&quot; &amp; y&lt;/b&gt;');
    expect(descriptionRdvAgenda(D({ acces: { digicodes: '<script>', informations: null, ascenseur: null } }))).toContain('Digicode(s) : &lt;script&gt;');
  });
});

describe('l’événement Google d’un rendez-vous de préavis', () => {
  const C: ContenuTache = { id: 46, objet: 'Pré-visite EDL de sortie', texte: 'Mission : …', jour: '2026-12-11', heure: '15:00', dureeMinutes: 30, rappels: [],
    faite: false, lotId: 309, adresse: '2 rue Anatole France', codePostal: '92400', commune: 'Courbevoie', pieces: [], sorte: 'rdv',
    rdvPreavis: { titre: 'Pré-visite — Maria SIDERIS — 2 rue Anatole France', description: descriptionRdvAgenda(D()) } };
  it('son titre et sa description (au lieu de « Tâche gestion — … » et de la note) ; privé, marqué, à son heure', () => {
    const ev = construireEvenement(C, { motRappel: () => '', siteUrl: 'https://app.test' });
    expect(ev.summary).toBe('Pré-visite — Maria SIDERIS — 2 rue Anatole France');
    expect(ev.description).toBe(descriptionRdvAgenda(D()));
    expect(ev.visibility).toBe('private');
    expect(ev.location).toBe('2 rue Anatole France, 92400 Courbevoie');
    expect(ev.start).toEqual({ dateTime: '2026-12-11T15:00:00', timeZone: 'Europe/Paris' });
    expect(ev.end).toEqual({ dateTime: '2026-12-11T15:30:00', timeZone: 'Europe/Paris' });
    expect(estNotreEvenement(ev, 46)).toBe(true);
    expect(construireEvenement({ ...C, faite: true }, { motRappel: () => '' }).summary).toBe('✓ Pré-visite — Maria SIDERIS — 2 rue Anatole France');
  });
  it('une tâche ordinaire est inchangée', () => {
    const ev = construireEvenement({ ...C, rdvPreavis: null }, { motRappel: () => '' });
    expect(ev.summary).toBe('Tâche gestion — Pré-visite EDL de sortie — 2 rue Anatole France');
    expect(ev.description.startsWith('Mission : …')).toBe(true);
  });
});
