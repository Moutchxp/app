import { afterEach, describe, expect, it } from 'vitest';
import {
  BULLE_TRANSITION, anneeAvisParDefaut, derniereTf, enPeriodeTransition, incoherenceReglageAnneeTf, jourDeLEcran, jourParis, ligneDeLAnnee, lireMontantTf,
  montantTfFr, verifierSaisieTf, versMoisJour, type LigneTf,
} from './taxeFonciere';
import { reglagesParDefaut, verifierReglages, differencesReglages } from '../suivis/reglagesSuivis';

/**
 * 🔴🔴 Arno (04/12/2026) — LA TAXE FONCIÈRE DU BIEN : l'année de l'avis proposée (bascule au 20/09), la période de transition (01/09-31/10, en rouge), le
 * montant facultatif (année obligatoire dès qu'il est saisi), la dernière taxe connue, les dates réglables et leur cohérence. PUR.
 */
describe('l’année de l’avis proposée par défaut (bascule au 20 septembre)', () => {
  it('les 8 exemples d’Arno', () => {
    const cas: [string, number][] = [['2026-09-20', 2026], ['2026-12-04', 2026], ['2027-03-15', 2026], ['2027-09-19', 2026],
      ['2027-09-20', 2027], ['2027-12-31', 2027], ['2028-09-19', 2027], ['2028-09-20', 2028]];
    for (const [jour, annee] of cas) expect([jour, anneeAvisParDefaut(jour)]).toEqual([jour, annee]);
  });
  it('autour de MINUIT, à l’heure de Paris (19/09 → 20/09) : la bascule suit le jour de Paris, pas celui du serveur', () => {
    expect(anneeAvisParDefaut(jourParis(new Date('2027-09-19T21:59:59Z')))).toBe(2026); // 23:59:59 à Paris (heure d'été)
    expect(anneeAvisParDefaut(jourParis(new Date('2027-09-19T22:00:00Z')))).toBe(2027); // 00:00 le 20/09 à Paris
  });
  it('une date de bascule réglée autrement est suivie', () => {
    expect(anneeAvisParDefaut('2026-09-25', '10-01')).toBe(2025);
    expect(anneeAvisParDefaut('2026-10-01', '10-01')).toBe(2026);
  });
});

describe('la période de transition (01/09 au 31/10 inclus) : l’année en rouge', () => {
  it('les 6 exemples d’Arno (et l’année proposée de chacun)', () => {
    const cas: [string, boolean, number][] = [['2026-08-31', false, 2025], ['2026-09-01', true, 2025], ['2026-09-19', true, 2025],
      ['2026-09-20', true, 2026], ['2026-10-31', true, 2026], ['2026-11-01', false, 2026]];
    for (const [jour, rouge, annee] of cas) expect([jour, enPeriodeTransition(jour), anneeAvisParDefaut(jour)]).toEqual([jour, rouge, annee]);
  });
  it('autour de MINUIT à Paris : 31/08 → 01/09 (heure d’été) et 31/10 → 01/11 (le 31/10/2027 est le jour du passage à l’heure d’hiver)', () => {
    expect(enPeriodeTransition(jourParis(new Date('2026-08-31T21:59:59Z')))).toBe(false);
    expect(enPeriodeTransition(jourParis(new Date('2026-08-31T22:00:00Z')))).toBe(true);
    expect(jourParis(new Date('2027-10-31T22:59:59Z'))).toBe('2027-10-31');
    expect(enPeriodeTransition(jourParis(new Date('2027-10-31T22:59:59Z')))).toBe(true);
    expect(jourParis(new Date('2027-11-01T00:00:00Z'))).toBe('2027-11-01'); // 01:00 à Paris (heure d'hiver)
    expect(enPeriodeTransition(jourParis(new Date('2027-10-31T23:00:00Z')))).toBe(false); // 00:00 le 01/11 à Paris
  });
  it('la bulle d’aide, mot pour mot', () => {
    expect(BULLE_TRANSITION).toBe('Période de transition : vérifiez l’année de l’avis.');
  });
});

describe('le montant et l’année saisis', () => {
  it('le montant : facultatif, virgule décimale, deux décimales au plus', () => {
    expect(lireMontantTf('')).toBeNull();
    expect(lireMontantTf('  ')).toBeNull();
    expect(lireMontantTf('1 250,5')).toBe(1250.5);
    expect(lireMontantTf('1250.55 €')).toBe(1250.55);
    expect(lireMontantTf('12,345')).toBe('invalide');
    expect(lireMontantTf('-3')).toBe('invalide');
    expect(montantTfFr(1250.5)).toBe('1 250,50 €');
  });
  it('🔴 montant vide : rien à écrire (l’enregistrement n’est pas bloqué) ; montant saisi : l’année de l’avis est OBLIGATOIRE', () => {
    expect(verifierSaisieTf({ montant: '', annee: '' }, '2026-12-04')).toEqual({ ok: true, montant: null });
    expect(verifierSaisieTf({ montant: '980', annee: '' }, '2026-12-04')).toMatchObject({ ok: false, champ: 'annee', motif: expect.stringContaining('obligatoire') });
    expect(verifierSaisieTf({ montant: '980', annee: '2031' }, '2026-12-04')).toMatchObject({ ok: false, champ: 'annee' });
    expect(verifierSaisieTf({ montant: 'abc', annee: '2026' }, '2026-12-04')).toMatchObject({ ok: false, champ: 'montant' });
    expect(verifierSaisieTf({ montant: '980,40', annee: '2025' }, '2026-12-04')).toEqual({ ok: true, montant: 980.4, annee: 2025 });
  });
  it('la dernière taxe connue = l’année la plus récente ; une année déjà saisie (hors la ligne corrigée)', () => {
    const L = (id: number, annee: number, montant: number): LigneTf => ({ id, annee, montant, saisiLe: '04/12/2026', saisiPar: '_TEST', modifieLe: null, modifiePar: null, origine: 'fiche' });
    const h = [L(1, 2024, 900), L(2, 2026, 1000), L(3, 2025, 950)];
    expect(derniereTf(h)?.annee).toBe(2026);
    expect(derniereTf([])).toBeNull();
    expect(ligneDeLAnnee(h, 2025)?.id).toBe(3);
    expect(ligneDeLAnnee(h, 2025, 3)).toBeNull();
  });
});

describe('la date du jour de l’écran (vérification à l’écran en recette)', () => {
  afterEach(() => { delete (globalThis as { __svavAujourdhui?: unknown }).__svavAujourdhui; });
  it('celle de Paris ; une date posée à la main la remplace (et seulement une date bien formée)', () => {
    expect(jourDeLEcran(new Date('2026-12-04T10:00:00Z'))).toBe('2026-12-04');
    (globalThis as { __svavAujourdhui?: unknown }).__svavAujourdhui = '2026-09-15';
    expect(jourDeLEcran(new Date('2026-12-04T10:00:00Z'))).toBe('2026-09-15');
    (globalThis as { __svavAujourdhui?: unknown }).__svavAujourdhui = 'n’importe quoi';
    expect(jourDeLEcran(new Date('2026-12-04T10:00:00Z'))).toBe('2026-12-04');
  });
});

describe('les trois dates réglables (Paramètres › Suivis › Taxe foncière)', () => {
  it('par défaut : 20/09, 01/09, 31/10 ; les autres suivis n’en ont pas', () => {
    expect(reglagesParDefaut('taxe_fonciere')).toMatchObject({ tfBascule: '09-20', tfTransitionDebut: '09-01', tfTransitionFin: '10-31' });
    expect(reglagesParDefaut('assurance_pno')).toMatchObject({ tfBascule: null, tfTransitionDebut: null, tfTransitionFin: null });
  });
  it('🔴 la cohérence : la bascule ENTRE le début et la fin de la période, sinon un message clair et rien n’est enregistré', () => {
    expect(incoherenceReglageAnneeTf({ bascule: '09-20', debut: '09-01', fin: '10-31' })).toBeNull();
    expect(incoherenceReglageAnneeTf({ bascule: '11-15', debut: '09-01', fin: '10-31' }))
      .toBe('La date de bascule (15/11) doit se trouver entre le début (01/09) et la fin (31/10) de la période de transition.');
    expect(incoherenceReglageAnneeTf({ bascule: '31-09', debut: '09-01', fin: '10-31' })).toContain('jour et un mois réels');
    const actuels = reglagesParDefaut('taxe_fonciere');
    const refus = verifierReglages('taxe_fonciere', { tfBascule: '11-15' }, actuels);
    expect(refus).toEqual({ ok: false, motif: 'La date de bascule (15/11) doit se trouver entre le début (01/09) et la fin (31/10) de la période de transition.' });
    const ok = verifierReglages('taxe_fonciere', { tfBascule: '09-25', tfTransitionDebut: '09-10', tfTransitionFin: '11-15' }, actuels);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.reglages).toMatchObject({ tfBascule: '09-25', tfTransitionDebut: '09-10', tfTransitionFin: '11-15' });
    // le journal : une ligne par date changée (qui, quand : ecrireReglagesTx), ancienne → nouvelle
    expect(differencesReglages('taxe_fonciere', actuels, ok.reglages).filter((d) => d.champ.startsWith('tf'))).toEqual([
      { champ: 'tfBascule', libelle: 'Date de bascule de l’année de l’avis', ancienne: '20/09', nouvelle: '25/09' },
      { champ: 'tfTransitionDebut', libelle: 'Début de la période de transition', ancienne: '01/09', nouvelle: '10/09' },
      { champ: 'tfTransitionFin', libelle: 'Fin de la période de transition', ancienne: '31/10', nouvelle: '15/11' },
    ]);
    // les nouvelles dates sont suivies : le 12/09, l'année n'est pas encore en rouge… le 10/09 si
    expect(enPeriodeTransition('2026-09-05', { debut: '09-10', fin: '11-15' })).toBe(false);
    expect(enPeriodeTransition('2026-11-15', { debut: '09-10', fin: '11-15' })).toBe(true);
  });
  it('la saisie « JJ/MM » de l’écran', () => {
    expect(versMoisJour('20/09')).toBe('09-20');
    expect(versMoisJour('1/9')).toBe('09-01');
    expect(versMoisJour('31/09')).toBeNull();
  });
});
