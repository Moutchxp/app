import { describe, expect, it } from 'vitest';
import { derniereEtProchaine, jourMoisFr, lireJourMois, modeEcritureAgo, verifierDateAgo } from './vingtDates';

/**
 * 🔴🔴 Arno (16/12/2026, 15h48) — les trois dates de la copropriété dans le cadre d'une ligne du 20 % ; la dernière et la prochaine AGO DÉDUITES de
 * l'historique : « dès que la date de la prochaine AGO saisie est dépassée par la date du jour, cette date passe immédiatement en statut "dernière AGO",
 * et la date qui avait avant le statut "dernière AGO" passe dans l'historique des AGO. »
 */
describe('dernière et prochaine AGO, déduites de l’historique', () => {
  const HISTO = ['2024-05-14', '2025-05-13', '2026-05-12', '2027-05-11'];
  it('dernière = la plus récente ≤ aujourd’hui ; prochaine = la plus proche > aujourd’hui', () => {
    expect(derniereEtProchaine(HISTO, '2026-12-16')).toEqual({ derniere: '2026-05-12', prochaine: '2027-05-11' });
  });
  it('🔴 le jour de l’AGO, elle devient la dernière (sans traitement de nuit) ; l’ancienne dernière reste dans l’historique', () => {
    expect(derniereEtProchaine(HISTO, '2027-05-10')).toEqual({ derniere: '2026-05-12', prochaine: '2027-05-11' });
    expect(derniereEtProchaine(HISTO, '2027-05-11')).toEqual({ derniere: '2027-05-11', prochaine: null });
    expect(HISTO).toContain('2026-05-12'); // rien n'est effacé
  });
  it('plusieurs AGO à venir : la plus proche ; doublons et désordre sans effet ; rien : null', () => {
    expect(derniereEtProchaine(['2028-05-01', '2027-05-11', '2027-05-11', '2025-01-01'], '2026-12-16')).toEqual({ derniere: '2025-01-01', prochaine: '2027-05-11' });
    expect(derniereEtProchaine([], '2026-12-16')).toEqual({ derniere: null, prochaine: null });
  });
});

describe('les saisies', () => {
  it('la clôture « jj/mm » : 31/12, 30.06, 1-7 ; illisible : null ; l’affichage « 31/12 »', () => {
    expect(lireJourMois('31/12')).toEqual({ jour: 31, mois: 12 });
    expect(lireJourMois(' 30.06 ')).toEqual({ jour: 30, mois: 6 });
    expect(lireJourMois('1-7')).toEqual({ jour: 1, mois: 7 });
    for (const x of ['', '31/13', '0/5', '32/01', '3112', '31/12/2026', null, 12]) expect(lireJourMois(x)).toBeNull();
    expect(jourMoisFr({ jour: 1, mois: 7 })).toBe('01/07');
    expect(jourMoisFr(null)).toBe('');
  });
  it('la dernière AGO est tenue (≤ aujourd’hui) ; la prochaine est à venir (> aujourd’hui) ; sinon on dit où la saisir', () => {
    expect(verifierDateAgo('derniere', '2026-05-12', '2026-12-16')).toEqual({ ok: true, date: '2026-05-12' });
    expect(verifierDateAgo('derniere', '2026-12-16', '2026-12-16')).toEqual({ ok: true, date: '2026-12-16' });
    expect(verifierDateAgo('derniere', '2027-05-11', '2026-12-16')).toEqual({ ok: false, motif: 'Le 11/05/2027 n’est pas encore passé : une AGO à venir se saisit en « Prochaine AGO ».' });
    expect(verifierDateAgo('prochaine', '2027-05-11', '2026-12-16')).toEqual({ ok: true, date: '2027-05-11' });
    expect(verifierDateAgo('prochaine', '2026-12-16', '2026-12-16')).toEqual({ ok: false, motif: 'Le 16/12/2026 est passé (ou aujourd’hui) : une AGO tenue se saisit en « Dernière AGO ».' });
    expect(verifierDateAgo('prochaine', '2027-02-30', '2026-12-16').ok).toBe(false);
    expect(verifierDateAgo('derniere', '', '2026-12-16').ok).toBe(false);
    expect(verifierDateAgo('derniere', '1890-01-01', '2026-12-16').ok).toBe(false);
  });
});

describe('ajouter ou corriger (« jamais d’effacement »)', () => {
  it('rien d’enregistré : ajout ; la même date : rien ; une prochaine déjà connue : correction (elle a été déplacée)', () => {
    expect(modeEcritureAgo('prochaine', '2027-05-11', null)).toBe('ajout');
    expect(modeEcritureAgo('prochaine', '2027-05-11', '2027-05-11')).toBe('identique');
    expect(modeEcritureAgo('prochaine', '2027-05-18', '2027-05-11')).toBe('correction');
    expect(modeEcritureAgo('prochaine', '2028-05-01', '2027-05-11')).toBe('correction');
  });
  it('la dernière : d’une année postérieure, une AGO de plus (ajout, l’ancienne reste) ; de la même année ou antérieure, correction', () => {
    expect(modeEcritureAgo('derniere', '2026-05-12', null)).toBe('ajout');
    expect(modeEcritureAgo('derniere', '2026-05-12', '2025-05-13')).toBe('ajout');
    expect(modeEcritureAgo('derniere', '2026-05-19', '2026-05-12')).toBe('correction');
    expect(modeEcritureAgo('derniere', '2024-05-14', '2026-05-12')).toBe('correction');
  });
});
