import { describe, expect, it } from 'vitest';
import {
  ATTENTE_GESTE_EN_VOL_MS, CLE_GESTE_MAX, CLE_GESTE_MIN, cleGesteRecue, decisionGesteExistant, GESTE_ABANDONNE_APRES_MS, MOTIF_GESTE_ABANDONNE,
  MOTIF_GESTE_EN_COURS, nouvelleCleGeste, PAS_ATTENTE_GESTE_MS, reponseGesteAbandonne, reponseGesteEnCours, reponseGesteInterrompu, reponseRejouee,
} from './gesteIdempotent';

/**
 * 🔴🔴 (Arno, 17/12/2026) « une clé unique PAR CLIC, transmise au serveur et gardée par la même garde d'idempotence que le composeur […]. Un nouveau clic
 * volontaire = une nouvelle clé. » — le module PUR : la forme de la clé, sa fabrication, et ce que le serveur fait d'une clé déjà reçue.
 */
describe('la clé reçue : la règle du composeur (8 à 100 caractères)', () => {
  it('accepte une clé de 8 à 100 caractères, débarrassée des blancs des bords ; refuse le reste', () => {
    expect(CLE_GESTE_MIN).toBe(8); expect(CLE_GESTE_MAX).toBe(100);
    expect(cleGesteRecue('  relance-abc12345  ')).toBe('relance-abc12345');
    expect(cleGesteRecue('12345678')).toBe('12345678');
    expect(cleGesteRecue('a'.repeat(100))).toBe('a'.repeat(100));
    expect(cleGesteRecue('1234567')).toBeNull();
    expect(cleGesteRecue('a'.repeat(101))).toBeNull();
    expect(cleGesteRecue('        ')).toBeNull();
    expect(cleGesteRecue(12345678)).toBeNull();
    expect(cleGesteRecue(null)).toBeNull();
    expect(cleGesteRecue(undefined)).toBeNull();
    expect(cleGesteRecue({ cle: 'relance-abc12345' })).toBeNull();
  });
});

describe('une clé neuve à chaque clic', () => {
  it('« préfixe-instant-aléa », toujours acceptable par la route ; deux clics au même instant donnent deux clés', () => {
    const cle = nouvelleCleGeste('relance-invitation', () => 'abcdef0123456789', () => 1_766_000_000_000);
    expect(cle).toBe(`relance-invitation-${(1_766_000_000_000).toString(36)}-abcdef0123456789`);
    expect(cleGesteRecue(cle)).toBe(cle);
    const a = nouvelleCleGeste('complement-creer');
    const b = nouvelleCleGeste('complement-creer');
    expect(a).not.toBe(b);
    expect(a.startsWith('complement-creer-')).toBe(true);
    for (const x of [a, b]) expect(cleGesteRecue(x)).toBe(x);
  });
  it('le préfixe est assaini (minuscules, lettres, chiffres, tirets ; 40 caractères au plus) ; vide : « geste » ; jamais plus de 100 ni moins de 8', () => {
    expect(nouvelleCleGeste('Relance : Invitation !', () => 'x', () => 0)).toBe('relance-invitation-0-x');
    expect(nouvelleCleGeste('', () => 'x', () => 0)).toBe('geste-0-x');
    const longue = nouvelleCleGeste('a'.repeat(80), () => 'b'.repeat(80), () => 0);
    expect(longue.length).toBeLessThanOrEqual(CLE_GESTE_MAX);
    expect(longue).toBe(`${'a'.repeat(40)}-0-${'b'.repeat(32)}`); // préfixe borné à 40, aléa à 32
    expect(nouvelleCleGeste('a', () => '', () => 0)).toHaveLength(CLE_GESTE_MIN);
    expect(cleGesteRecue(nouvelleCleGeste('a', () => '', () => 0))).not.toBeNull();
  });
});

describe('une clé déjà reçue : rejouer, attendre, ou le dire', () => {
  const T0 = new Date('2026-12-17T10:00:00Z');
  it('le geste est fini → rejouer sa réponse', () => {
    expect(decisionGesteExistant({ finiLe: '2026-12-17T09:59:59Z', creeLe: '2026-12-17T09:59:58Z' }, T0)).toBe('rejouer');
    expect(decisionGesteExistant({ finiLe: new Date('2026-12-17T09:00:00Z'), creeLe: new Date('2026-12-17T08:00:00Z') }, T0)).toBe('rejouer');
  });
  it('encore en cours depuis moins de 5 minutes → attendre ; depuis 5 minutes ou plus → abandonné (serveur arrêté au milieu) ; date illisible → abandonné', () => {
    expect(GESTE_ABANDONNE_APRES_MS).toBe(5 * 60_000);
    expect(decisionGesteExistant({ finiLe: null, creeLe: new Date(T0.getTime() - 3_000) }, T0)).toBe('attendre');
    expect(decisionGesteExistant({ finiLe: null, creeLe: new Date(T0.getTime() - GESTE_ABANDONNE_APRES_MS + 1) }, T0)).toBe('attendre');
    expect(decisionGesteExistant({ finiLe: null, creeLe: new Date(T0.getTime() - GESTE_ABANDONNE_APRES_MS) }, T0)).toBe('abandonne');
    expect(decisionGesteExistant({ finiLe: null, creeLe: 'n’importe quoi' }, T0)).toBe('abandonne');
  });
  it('l’attente d’un geste en cours : 12 s au plus, par pas de 250 ms', () => {
    expect(ATTENTE_GESTE_EN_VOL_MS).toBe(12_000);
    expect(PAS_ATTENTE_GESTE_MS).toBe(250);
  });
  it('la réponse rejouée : un objet reçoit deja: true ; un autre corps est rendu tel quel', () => {
    expect(reponseRejouee({ etat: 'ok', data: { relanceLe: 'x' } })).toEqual({ etat: 'ok', data: { relanceLe: 'x' }, deja: true });
    expect(reponseRejouee({ etat: 'refus', motif: 'm', deja: false })).toEqual({ etat: 'refus', motif: 'm', deja: true });
    expect(reponseRejouee(null)).toBeNull();
    expect(reponseRejouee([1, 2])).toEqual([1, 2]);
    expect(reponseRejouee('texte')).toBe('texte');
  });
  it('les trois réponses où l’on ne rejoue pas : des refus qui disent leur code, dans la forme { etat, motif } des routes', () => {
    expect(reponseGesteEnCours()).toEqual({ statut: 409, corps: { etat: 'refus', motif: MOTIF_GESTE_EN_COURS, code: 'geste_en_cours' } });
    expect(reponseGesteAbandonne()).toEqual({ statut: 409, corps: { etat: 'refus', motif: MOTIF_GESTE_ABANDONNE, code: 'geste_abandonne' } });
    expect(reponseGesteInterrompu()).toMatchObject({ statut: 503, corps: { etat: 'erreur', code: 'geste_interrompu' } });
    expect(MOTIF_GESTE_ABANDONNE).toContain('vérifiez dans l’historique');
  });
});
