import { describe, expect, it } from 'vitest';
import { lireSurface, MOTIF_SURFACE, normaliserDecimal, surfaceFr } from './decimal';
import { verifierChampsBien } from '../location/locationBien';
import { surfaceStrictementPositive } from '../location/bienComplet';
import { descripteur, validerValeur } from '../location/complement/catalogue';
import { calculerHonorairesProprietaire, lireDecimal } from '../location/honorairesProprietaire';

/** 🔴🔴 Arno (05/12/2026) — « 45,5 » comme « 45.5 » comme « 45 », partout ; une saisie ambiguë REFUSÉE, jamais interprétée en silence. */
describe('🔴🔴 la lecture unique des décimaux', () => {
  it('virgule ou point ; espaces (insécable, fine) ignorés ; au plus 2 décimales pour une surface ; positif', () => {
    for (const [brut, attendu] of [['45,5', 45.5], ['45.5', 45.5], ['45', 45], [' 45,5 ', 45.5], ['1 045,25', 1045.25], ['45 , 5', 45.5], ['0,25', 0.25], [45.5, 45.5], ['', null], [null, null]] as const) {
      expect(lireSurface(brut)).toEqual({ ok: true, valeur: attendu });
    }
  });
  it('ambigu ou illisible : REFUSÉ, avec le message d’Arno', () => {
    for (const brut of ['1.234,5', '1,234.5', '4,5,6', '4..5', '45,555', '45 m²x', 'abc', '-5', '+5', '45,', ',5', '1e3', Number.NaN, -2]) {
      expect(lireSurface(brut)).toEqual({ ok: false, motif: MOTIF_SURFACE });
    }
    expect(MOTIF_SURFACE).toBe('Saisissez une surface comme 45,5 ou 45.5');
    expect(normaliserDecimal('1.234,5')).toBe('invalide'); // jamais « 1234,5 » deviné
    expect(normaliserDecimal('41,833')).toBe('41.833'); // sans borne (calcul exact des honoraires)
  });
  it('affichée à la française, sans arrondi', () => {
    expect(surfaceFr(45.5)).toBe('45,5 m²');
    expect(surfaceFr(45)).toBe('45 m²');
  });
});

describe('🔴🔴 la chaîne complète : mêmes résultats avec « 45,5 » et « 45.5 »', () => {
  it('le contrôle du bien (écran ET serveur) : un NOMBRE, identique ; l’ambigu refusé avec un message clair', () => {
    const a = verifierChampsBien({ surfaceCarrezM2: '45,5', surfaceExterieureM2: '12' });
    const b = verifierChampsBien({ surfaceCarrezM2: '45.5', surfaceExterieureM2: '12' });
    expect(a).toEqual(b);
    expect(a.ok && a.valeurs.surfaceCarrezM2).toBe(45.5);
    expect(verifierChampsBien({ surfaceCarrezM2: '1.234,5' })).toEqual({ ok: false, motif: 'Surface Carrez/Boutin : saisissez une surface comme 45,5 ou 45.5.' });
    expect([surfaceStrictementPositive('45,5'), surfaceStrictementPositive('45.5'), surfaceStrictementPositive('0'), surfaceStrictementPositive('1,234.5')]).toEqual([true, true, false, false]);
  });
  it('la page du propriétaire et la modale des compléments (catalogue) : la même valeur', () => {
    const d = descripteur('surfaceCarrezM2')!;
    expect(validerValeur(d, '45,5', '2026-12-05')).toEqual(validerValeur(d, '45.5', '2026-12-05'));
    expect(validerValeur(d, '45,5', '2026-12-05')).toMatchObject({ ok: true, valeur: 45.5 });
    expect(validerValeur(d, '1,234.5', '2026-12-05')).toEqual({ ok: false, motif: 'Saisissez une surface comme 45,5 ou 45.5.' });
  });
  it('les honoraires propriétaire (calcul exact, en cascade) : le même total', () => {
    const baremes = [{ id: 1, depuis: '2020-01-01', tresTendue: '12', tendue: '10', autre: '8', etatDesLieux: '3', source: 'décret' }];
    const calc = (surface: unknown) => calculerHonorairesProprietaire({ surface, zone: 'tendue', baremes, date: '2026-12-05', dateSupposee: false });
    expect(calc('45,5')).toEqual(calc('45.5'));
    expect(calc('45,5')).toEqual(calc(45.5));
    expect(calc('45,5')).toMatchObject({ etat: 'ok', surface: '45.5', visiteBail: '455', etatDesLieux: '136.5', total: '591.5' });
    expect(calc('1.234,5')).toMatchObject({ etat: 'surface_manquante' }); // jamais 1234,5 deviné
    expect(lireDecimal('41,83')).toEqual(lireDecimal('41.83'));
  });
});
