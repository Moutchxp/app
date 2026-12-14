import { describe, expect, it } from 'vitest';
import {
  anneePiece, cibleSousLeBien, cleEntretien, controlerPieces, informationDonnee, libellePiece, lireCleEntretien, motifFichier, nomLibre, nomRangement, PIECE_MAX_OCTETS,
  PIECES_MAX, sortePiece, typeDetecte,
} from './pieces';
import { descripteur, estEnvoyable, libelleComplet, validerValeur } from './catalogue';

/**
 * 🔴🔴 Arno (14/12/2026) — « pouvoir demander depuis ce service la date de la dernière AGO et pouvoir, s'il le souhaite, joindre le fichier AGO via le
 * formulaire ; il faut faire la même chose pour les taxes foncières, la PNO et les attestations d'entretien diverses. Ces pièces jointes doivent être
 * classées d'office dans le cloud, à leur place respective et à leur année respective. » Ses réponses : ① « 4 Syndic › Assemblées générales › {année de
 * l'AG} » ; ② l'année de la PIÈCE ; ③ bien vacant : « 1 Propriétaire › Entretien › {entretien} › {année} » ; ④ PNO : la date anniversaire (échéance) ;
 * ⑤ le seul bien de la demande. 20 Mo par fichier.
 */
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]); // %PDF-1.7
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0]); // un exécutable renommé « .pdf »

describe('🔴 le contrôle d’un fichier : PDF, JPG, PNG reconnus à leur CONTENU, 20 Mo au plus', () => {
  it('le type vient des premiers octets, jamais du nom ni de ce que le navigateur annonce', () => {
    expect([typeDetecte(PDF), typeDetecte(JPG), typeDetecte(PNG), typeDetecte(EXE)]).toEqual(['application/pdf', 'image/jpeg', 'image/png', null]);
  });
  it('un refus clair : vide, trop lourd, faux type (même renommé), mauvaise extension ; accepté sinon', () => {
    expect(motifFichier({ nom: 'pv.pdf', taille: 0, octets: PDF })).toBe('Le fichier « pv.pdf » est vide.');
    expect(motifFichier({ nom: 'pv.pdf', taille: PIECE_MAX_OCTETS + 1, octets: PDF })).toBe('Le fichier « pv.pdf » dépasse 20 Mo (20,0 Mo) : envoyez une version plus légère.');
    expect(motifFichier({ nom: 'pv.pdf', taille: 4, octets: EXE })).toBe('Le fichier « pv.pdf » n’est pas accepté : seuls les fichiers PDF, JPG et PNG le sont.');
    expect(motifFichier({ nom: 'pv.docx', taille: 8, octets: PDF })).toBe('Le fichier « pv.docx » n’est pas accepté : seuls les fichiers PDF, JPG et PNG le sont.');
    expect([motifFichier({ nom: 'pv.PDF', taille: PIECE_MAX_OCTETS, octets: PDF }), motifFichier({ nom: 'a.jpeg', taille: 6, octets: JPG }), motifFichier({ nom: 'a.png', taille: 9, octets: PNG })])
      .toEqual([null, null, null]);
  });
});

describe('les informations qui acceptent une pièce (et leur intitulé)', () => {
  it('la dernière AGO, la taxe foncière (portée par le montant de la paire), la date anniversaire PNO, chaque entretien ; rien d’autre', () => {
    expect(['derniereAg', 'taxeFonciereMontant', 'pnoDateAnniversaire', 'entretien_17_chaudiere'].map(libellePiece))
      .toEqual(['PV de l’assemblée générale', 'Avis de taxe foncière', 'Attestation d’assurance PNO', 'Attestation d’entretien']);
    expect(['taxeFonciereAnnee', 'surfaceM2', 'idFiscal', 'assurancePno'].map(sortePiece)).toEqual([null, null, null, null]);
  });
  it('🔴 ④ PNO : « Date anniversaire (échéance) du contrat PNO » (le champ existant de la fiche)', () => {
    expect(descripteur('pnoDateAnniversaire')?.libelle).toBe('Date anniversaire (échéance) du contrat PNO');
  });
  it('un entretien du bien : sa clé le désigne (chaudière, ramonage, autre et son nom) ; demandable, une date passée', () => {
    expect([cleEntretien({ id: 17, sorte: 'chaudiere', nom: null }), cleEntretien({ id: 18, sorte: 'ramonage', nom: null }),
      cleEntretien({ id: 19, sorte: 'autre', nom: 'VMC double flux — étage' })]).toEqual(['entretien_17_chaudiere', 'entretien_18_ramonage', 'entretien_19_a_vmc_double_flux_etage']);
    expect(lireCleEntretien('entretien_19_a_vmc_double_flux_etage')).toEqual({ entretienId: 19, sorte: 'autre', nom: 'Vmc double flux etage' });
    expect(lireCleEntretien('entretien_x_chaudiere')).toBeNull();
    expect(libelleComplet('entretien_17_chaudiere')).toBe('Entretien — Chaudière : date du dernier entretien');
    expect(estEnvoyable('entretien_17_chaudiere')).toBe(true);
    expect(cleEntretien({ id: 123456789012345, sorte: 'autre', nom: 'x'.repeat(80) }).length).toBeLessThanOrEqual(64);
    const d = descripteur('entretien_17_chaudiere')!;
    expect(validerValeur(d, '2026-12-15', '2026-12-14')).toEqual({ ok: false, motif: 'La date ne peut pas être dans le futur.' });
    expect(validerValeur(d, '2026-03-12', '2026-12-14')).toEqual({ ok: true, valeur: '2026-03-12' });
  });
});

describe('🔴 le contrôle des fichiers d’un envoi : avec SON information, 10 au plus', () => {
  const champs = ['derniereAg', 'taxeFonciereMontant', 'taxeFonciereAnnee', 'pnoDateAnniversaire', 'surfaceM2'];
  const valeurs = { derniereAg: '2025-06-12', taxeFonciereMontant: 1234, taxeFonciereAnnee: 2025 };
  it('accepté : les pièces, leur type reconnu au contenu', () => {
    const r = controlerPieces(champs, [{ cle: 'derniereAg', nom: ' PV AG 2025.pdf ', taille: 8, octets: PDF }, { cle: 'taxeFonciereMontant', nom: 'avis.jpg', taille: 6, octets: JPG }], valeurs);
    expect(r.ok && r.pieces.map((p) => [p.cle, p.nom, p.type])).toEqual([['derniereAg', 'PV AG 2025.pdf', 'application/pdf'], ['taxeFonciereMontant', 'avis.jpg', 'image/jpeg']]);
  });
  it('une information NON demandée, ou qui n’accepte pas de pièce : intrus (la page neutre, comme un champ inconnu)', () => {
    expect(controlerPieces(champs, [{ cle: 'idFiscal', nom: 'a.pdf', taille: 8, octets: PDF }], valeurs)).toMatchObject({ ok: false, intrus: true });
    expect(controlerPieces(champs, [{ cle: 'surfaceM2', nom: 'a.pdf', taille: 8, octets: PDF }], valeurs)).toMatchObject({ ok: false, intrus: true });
  });
  it('un fichier refusé, ou sans son information : la raison sous SON champ, en clair ; plus de 10 : refusé', () => {
    const r = controlerPieces(champs, [{ cle: 'derniereAg', nom: 'pv.exe.pdf', taille: 4, octets: EXE }, { cle: 'pnoDateAnniversaire', nom: 'pno.png', taille: 9, octets: PNG }], valeurs);
    expect(r).toEqual({ ok: false, intrus: false, alerte: expect.stringContaining('Certains fichiers ne sont pas acceptés'), erreurs: {
      piece_derniereAg: 'Le fichier « pv.exe.pdf » n’est pas accepté : seuls les fichiers PDF, JPG et PNG le sont.',
      piece_pnoDateAnniversaire: 'Joignez ce fichier avec la date qu’il concerne (renseignez-la au-dessus).' } });
    expect(controlerPieces(champs, [{ cle: 'taxeFonciereMontant', nom: 'a.pdf', taille: 8, octets: PDF }], { taxeFonciereMontant: 1234 }))
      .toMatchObject({ ok: false, erreurs: { piece_taxeFonciereMontant: 'Joignez l’avis avec le montant ET l’année de la taxe foncière.' } });
    const onze = Array.from({ length: PIECES_MAX + 1 }, (_, i) => ({ cle: 'derniereAg', nom: `p${i}.pdf`, taille: 8, octets: PDF }));
    expect(controlerPieces(champs, onze, valeurs)).toMatchObject({ ok: false, intrus: false, alerte: expect.stringContaining('10 au plus') });
    expect(informationDonnee('taxeFonciereMontant', { taxeFonciereMontant: 1, taxeFonciereAnnee: 2025 })).toBe(true);
  });
});

describe('🔴 le rangement : l’année de la PIÈCE, un nom clair, jamais d’écrasement', () => {
  it('② l’année : celle de l’AG, de l’avis, de l’échéance PNO, de l’entretien', () => {
    expect([anneePiece('derniereAg', { derniereAg: '2025-06-12' }), anneePiece('taxeFonciereMontant', { taxeFonciereAnnee: 2024 }),
      anneePiece('pnoDateAnniversaire', { pnoDateAnniversaire: '2027-03-15' }), anneePiece('entretien_17_chaudiere', { entretien_17_chaudiere: '2026-03-12' }),
      anneePiece('derniereAg', {})]).toEqual([2025, 2024, 2027, 2026, null]);
  });
  it('« type – adresse – année – date » ; la taxe foncière : la date de réception de l’avis ; aucun caractère interdit', () => {
    const base = { adresse: '31 rue Camille Pelletan, 92300 Levallois-Perret', recuLe: '2026-12-14T10:17:33.000Z' };
    expect(nomRangement({ ...base, cle: 'derniereAg', annee: 2025, dateInformation: '2025-06-12', type: 'application/pdf' }))
      .toBe('PV AG – 31 rue Camille Pelletan, 92300 Levallois-Perret – 2025 – 12-06-2025.pdf');
    expect(nomRangement({ ...base, cle: 'taxeFonciereMontant', annee: 2025, dateInformation: null, type: 'image/jpeg' }))
      .toBe('Avis de taxe foncière – 31 rue Camille Pelletan, 92300 Levallois-Perret – 2025 – 14-12-2026.jpg');
    expect(nomRangement({ ...base, cle: 'entretien_17_chaudiere', annee: 2026, dateInformation: '2026-03-12', type: 'image/png' }))
      .toBe('Attestation entretien Chaudière – 31 rue Camille Pelletan, 92300 Levallois-Perret – 2026 – 12-03-2026.png');
    expect(nomRangement({ ...base, adresse: '7 rue A/B : "C"', cle: 'pnoDateAnniversaire', annee: 2027, dateInformation: '2027-03-15', type: 'application/pdf' }))
      .toBe('Attestation PNO – 7 rue A B C – 2027 – 15-03-2027.pdf');
  });
  it('🔴 un nom déjà pris dans le dossier (ou par une pièce du même rangement) : un suffixe, jamais d’écrasement', () => {
    expect(nomLibre('PV AG.pdf', new Set(['Autre.pdf']))).toBe('PV AG.pdf');
    expect(nomLibre('PV AG.pdf', new Set(['pv ag.pdf']))).toBe('PV AG (2).pdf');
    expect(nomLibre('PV AG.pdf', new Set(['PV AG.pdf', 'PV AG (2).pdf']))).toBe('PV AG (3).pdf');
  });
});

describe('🔴 la cible dans le Drive DU BIEN (⑤ : le seul bien de la demande), retrouvée par ses clés', () => {
  it('① l’AGO : « 4 Syndic › Assemblées générales › {année de l’AG} »', () => {
    expect(cibleSousLeBien(781, 'ag', 2025)).toEqual({ chemin: '4 Syndic › Assemblées générales › 2025', niveaux: [
      { cle: 'r:781:4', sorte: 'rubrique', niveau: 6, nom: '4 Syndic', annee: null },
      { cle: 'ag:781', sorte: 'sous_rubrique', niveau: 7, nom: 'Assemblées générales', annee: null },
      { cle: 'y:ag:781:2025', sorte: 'annee', niveau: 8, nom: '2025', annee: 2025 }] });
  });
  it('la taxe foncière et la PNO : les dossiers DÉJÀ utilisés par le suivi annuel (mêmes clés), à l’année de la pièce', () => {
    expect(cibleSousLeBien(781, 'taxe_fonciere', 2024)).toMatchObject({ chemin: '1 Propriétaire › Taxe foncière › 2024',
      niveaux: [{ cle: 'r:781:1' }, { cle: 'pr:781:1', nom: 'Taxe foncière' }, { cle: 'y:pr:781:1:2024' }] });
    expect(cibleSousLeBien(781, 'pno', 2027)).toMatchObject({ chemin: '1 Propriétaire › PNO › 2027', niveaux: [{ cle: 'r:781:1' }, { cle: 'pr:781:0', nom: 'PNO' }, { cle: 'y:pr:781:0:2027' }] });
  });
  it('③ un entretien d’un bien VACANT : « 1 Propriétaire › Entretien › {entretien} › {année} »', () => {
    expect(cibleSousLeBien(781, 'entretien', 2026, { sorte: 'chaudiere', nom: null })).toEqual({ chemin: '1 Propriétaire › Entretien › Chaudière › 2026', niveaux: [
      { cle: 'r:781:1', sorte: 'rubrique', niveau: 6, nom: '1 Propriétaire', annee: null },
      { cle: 'pe:781', sorte: 'sous_rubrique', niveau: 7, nom: 'Entretien', annee: null },
      { cle: 'pe:781:s', sorte: 'sous_rubrique', niveau: 8, nom: 'Chaudière', annee: null },
      { cle: 'y:pe:781:s:2026', sorte: 'annee', niveau: 9, nom: '2026', annee: 2026 }] });
    expect(cibleSousLeBien(781, 'entretien', 2026, { sorte: 'autre', nom: 'VMC' }).chemin).toBe('1 Propriétaire › Entretien › VMC › 2026');
  });
  it('🔴 aucune cible ne passe jamais par « Documents clients scannés »', () => {
    for (const s of ['ag', 'taxe_fonciere', 'pno', 'entretien'] as const) {
      const c = cibleSousLeBien(1, s, 2026, { sorte: 'autre', nom: 'VMC' });
      expect([c.chemin, ...c.niveaux.map((n) => n.nom)].join(' ').toLowerCase()).not.toContain('scann');
    }
  });
});
