import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjetIngestion } from './ingestion';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E12, décision 3) — L'ADRESSE DU CERTIFICAT EST UNE ADRESSE DE LA LISTE DU POINT, COMME À
 * L'ÉCRAN. Avant, le serveur enregistrait le texte reçu et le certificat l'imprimait : un vrai certificat, calculé pour un point dégagé,
 * pouvait porter l'adresse d'un autre logement. La base est simulée (aucune requête).
 */
vi.mock('../db/adressesProches', () => ({ adressesProches: vi.fn() }));
const { appliquerAdresseDuFormulaire, projetAvecAdresseDeLaListe } = await import('./adresseDuFormulaire');

const LISTE = [
  { cle: '92004_1234_00012', libelle: '12 Rue Victor Hugo, Asnières-sur-Seine' },
  { cle: '92004_1234_00012_bis', libelle: '12 bis Rue Victor Hugo, Asnières-sur-Seine' },
  { cle: '92004_1234_00014', libelle: '14 Rue Victor Hugo, Asnières-sur-Seine' },
];
const projet = (o: Partial<ProjetIngestion> = {}): ProjetIngestion => ({ versionTunnel: 1, payload: { typeBien: 'Appartement', cleAdresseBan: '92004_1234_00012', surface: '65' }, verdict: 'SANS_VIS_A_VIS',
  score: 71, etage: 2, dernierEtage: false, residencePrincipale: true, communeInsee: '92004', lat: 48.90693182287072, lon: 2.269431435588249,
  adresseSaisie: '12 Rue Victor Hugo 92600 Asnières-sur-Seine', adresseNormalisee: '12 Rue Victor Hugo, Asnières-sur-Seine', azimutDeg: 90, hauteurSousPlafondM: 2.5, hauteurVisionM: 7.25,
  modeOrigine: null, ...o } as ProjetIngestion);

describe('projetAvecAdresseDeLaListe (pur)', () => {
  it('UTILISATEUR AUTORISÉ INCHANGÉ : l’adresse proposée d’office (la première) → le MÊME objet, rien n’est touché', () => {
    const p = projet();
    const r = projetAvecAdresseDeLaListe(p, LISTE);
    expect(r.substituee).toBe(false);
    expect(r.projet).toBe(p);
  });

  it('INCHANGÉ : une adresse choisie par « Alternatives » (une autre de la liste) → le même objet, avec la clé que l’écran a posée', () => {
    const p = projet({ adresseNormalisee: '14 Rue Victor Hugo, Asnières-sur-Seine', payload: { cleAdresseBan: '92004_1234_00014' } });
    expect(projetAvecAdresseDeLaListe(p, LISTE).projet).toBe(p);
  });

  it('🔴 ACCÈS BLOQUÉ : une adresse qui n’est pas dans la liste du point devient la PREMIÈRE de la liste, et la clé BAN suit', () => {
    const p = projet({ adresseNormalisee: '1 Avenue Foch, Paris 16e', payload: { typeBien: 'Appartement', cleAdresseBan: 'cle-forgée', surface: '65' } });
    const r = projetAvecAdresseDeLaListe(p, LISTE);
    expect(r.substituee).toBe(true);
    expect(r.projet.adresseNormalisee).toBe('12 Rue Victor Hugo, Asnières-sur-Seine');
    expect(r.projet.payload).toEqual({ typeBien: 'Appartement', cleAdresseBan: '92004_1234_00012', surface: '65' });
    expect(p.adresseNormalisee).toBe('1 Avenue Foch, Paris 16e'); // l'objet reçu n'est pas modifié
  });

  it('🔴 ACCÈS BLOQUÉ : adresse absente (`null`) — le certificat aurait imprimé l’adresse saisie, un texte libre → la première de la liste', () => {
    const r = projetAvecAdresseDeLaListe(projet({ adresseNormalisee: null, adresseSaisie: 'Tour Eiffel, Paris' }), LISTE);
    expect(r.projet.adresseNormalisee).toBe('12 Rue Victor Hugo, Asnières-sur-Seine');
  });

  it('une adresse qui ressemble à une adresse de la liste (casse, espace, code postal) n’en est pas une : l’écran renvoie le libellé au caractère près', () => {
    for (const presque of ['12 rue victor hugo, asnières-sur-seine', '12 Rue Victor Hugo, Asnières-sur-Seine ', '12 Rue Victor Hugo 92600 Asnières-sur-Seine']) {
      expect(projetAvecAdresseDeLaListe(projet({ adresseNormalisee: presque }), LISTE).substituee, presque).toBe(true);
    }
  });

  it('INCHANGÉ : liste VIDE (commune hors de notre extraction) → rien n’est imposé, comme à l’écran', () => {
    const p = projet({ adresseNormalisee: '3 Chemin des Vignes, Meaux' });
    const r = projetAvecAdresseDeLaListe(p, []);
    expect(r.substituee).toBe(false);
    expect(r.projet).toBe(p);
  });
});

describe('appliquerAdresseDuFormulaire (la liste est relue pour le point du projet)', () => {
  const lire = vi.fn();
  beforeEach(() => { lire.mockReset(); vi.spyOn(console, 'warn').mockImplementation(() => undefined); vi.spyOn(console, 'error').mockImplementation(() => undefined); });

  it('lit la liste du point du projet (latitude, longitude), par la fonction de la route de la liste', async () => {
    lire.mockResolvedValue(LISTE);
    const p = projet();
    expect(await appliquerAdresseDuFormulaire(p, lire)).toBe(p);
    expect(lire).toHaveBeenCalledWith(48.90693182287072, 2.269431435588249);
  });

  it('🔴 ACCÈS BLOQUÉ : adresse forgée → première de la liste ; le journal le note SANS écrire l’adresse', async () => {
    lire.mockResolvedValue(LISTE);
    const avertir = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const r = await appliquerAdresseDuFormulaire(projet({ adresseNormalisee: '1 Avenue Foch, Paris 16e' }), lire);
    expect(r.adresseNormalisee).toBe('12 Rue Victor Hugo, Asnières-sur-Seine');
    expect(avertir).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(avertir.mock.calls)).not.toMatch(/Foch|Victor Hugo/);
  });

  it('JAMAIS UN REFUS : la liste ne peut pas être lue (base indisponible) → le projet reçu est rendu tel quel, l’internaute garde son certificat', async () => {
    lire.mockRejectedValue(new Error('timeout'));
    const p = projet({ adresseNormalisee: 'adresse reçue' });
    expect(await appliquerAdresseDuFormulaire(p, lire)).toBe(p);
  });

  it('sans point lisible (absent, hors du globe) : aucune liste n’est demandée, le projet est rendu tel quel', async () => {
    for (const o of [{ lat: null }, { lon: null }, { lat: 999 }, { lon: -500 }, { lat: Number.NaN }]) {
      const p = projet(o as Partial<ProjetIngestion>);
      expect(await appliquerAdresseDuFormulaire(p, lire)).toBe(p);
    }
    expect(lire).not.toHaveBeenCalled();
  });
});
