import { describe, expect, it } from 'vitest';
import { avertissementApresSaisieDeLAdresse, avertissementsDeLAdresse, batimentDe, connusAutresAdresses, nomenclatureEnPlace, refusDeLAdresse, type BatimentConnu } from './batimentsCopropriete';

/**
 * 🔴🔴 (Arno, 29/11/2026, 14h48, point 1) la numérotation des bâtiments ENTRE les adresses d'une même copropriété — une seule règle (écran et serveur).
 */
const k = (libelle: string, adresseCle: string | null): BatimentConnu => ({ ...(batimentDe(libelle) as BatimentConnu), adresseCle });
const COPRO = [k('1', 'a1'), k('2', 'a1'), k('1', 'a2'), k('3', 'a3'), k('4', 'a4'), k('Côté cour', 'a4')];
const motifs = (bruts: string[], ici: BatimentConnu[], autres: 'lettres' | 'chiffres' | null) =>
  avertissementsDeLAdresse(bruts, ici, autres).map((x) => x.avertissement?.motif ?? null);

describe('la numérotation entre les adresses d’une copropriété', () => {
  it('le cas d’Arno : 4 adresses en chiffres, une adresse neuve — A (fenêtre), 1 (fenêtre), B (pas de fenêtre)', () => {
    const autres = nomenclatureEnPlace(connusAutresAdresses(COPRO, 'a5'));
    expect(autres).toBe('chiffres');
    expect(motifs(['A', '1', 'B'], [], autres)).toEqual([
      'Les autres adresses de cette copropriété utilisent des chiffres (1, 2…). Confirmer «\u00a0A\u00a0» ou modifier ?',
      'Le premier bâtiment de cette adresse utilise des lettres (A, B…). Confirmer «\u00a01\u00a0» ou modifier ?',
      null]);
    expect(avertissementsDeLAdresse(['A', '1'], [], autres).map((x) => x.avertissement?.raison)).toEqual(['autres_adresses', 'premier_de_l_adresse']);
  });
  it('chaque nouveau de nature différente du 1er → la fenêtre, à chaque fois ; même nature que le 1er → aucune', () => {
    expect(motifs(['A', '1', '2', 'B', 'C', '3'], [], 'chiffres').map((m) => m !== null)).toEqual([true, true, true, false, false, true]);
  });
  it('1er de même nature que les autres adresses → aucune fenêtre ; puis une lettre → la fenêtre de l’adresse', () => {
    expect(motifs(['5', '6', 'A'], [], 'chiffres')).toEqual([null, null, 'Le premier bâtiment de cette adresse utilise des chiffres (1, 2…). Confirmer «\u00a0A\u00a0» ou modifier ?']);
  });
  it('les autres adresses en lettres → le chiffre en premier ouvre la fenêtre, avec « lettres (A, B…) »', () => {
    expect(motifs(['1'], [], 'lettres')).toEqual(['Les autres adresses de cette copropriété utilisent des lettres (A, B…). Confirmer «\u00a01\u00a0» ou modifier ?']);
  });
  it('une adresse qui a DÉJÀ ses bâtiments : la référence est la sienne (pas celle des autres adresses)', () => {
    expect(motifs(['C', '1'], [k('A', 'a5'), k('B', 'a5')], 'chiffres')).toEqual([null, 'Le premier bâtiment de cette adresse utilise des lettres (A, B…). Confirmer «\u00a01\u00a0» ou modifier ?']);
    // mélangés après une exception confirmée (A, 1, B enregistrés) : la nature majoritaire
    expect(nomenclatureEnPlace([k('A', 'a5'), k('1', 'a5'), k('B', 'a5')])).toBe('lettres');
    expect(motifs(['C', '2'], [k('A', 'a5'), k('1', 'a5'), k('B', 'a5')], 'chiffres').map((m) => m !== null)).toEqual([false, true]);
  });
  it('intitulés libres : la règle actuelle, inchangée (jamais de fenêtre pour un libre ; ils ne fixent pas la référence)', () => {
    expect(motifs(['Côté cour', 'A', 'Côté rue', '1'], [], 'chiffres').map((m) => m !== null)).toEqual([false, true, false, true]);
    // une adresse dont les seuls bâtiments sont libres, sans numérotation ailleurs : « tous libres », comme avant
    expect(avertissementsDeLAdresse(['A'], [k('Côté cour', 'a5')], null)[0].avertissement?.raison).toBe('tous_libres');
    // personne nulle part : le premier fixe la règle, sans fenêtre
    expect(motifs(['A', '1'], [], null)).toEqual([null, 'Le premier bâtiment de cette adresse utilise des lettres (A, B…). Confirmer «\u00a01\u00a0» ou modifier ?']);
  });
  it('un bâtiment déjà connu à cette adresse se choisit sans fenêtre ; les autres adresses sans adresse connue ne comptent pas', () => {
    expect(motifs(['1'], [k('A', 'a5'), k('1', 'a5')], 'chiffres')).toEqual([null]);
    expect(connusAutresAdresses([k('A', null), k('1', 'a1'), k('2', 'a5')], 'a5').map((x) => x.libelle)).toEqual(['1']);
  });
  it('à l’écran, un nom tapé APRÈS les bâtiments créés pendant la saisie ; au serveur, le refus tant qu’il n’est pas confirmé', () => {
    expect(avertissementApresSaisieDeLAdresse('A', [], 'chiffres', [])?.raison).toBe('autres_adresses');
    expect(avertissementApresSaisieDeLAdresse('1', [], 'chiffres', ['A'])?.raison).toBe('premier_de_l_adresse');
    expect(avertissementApresSaisieDeLAdresse('B', [], 'chiffres', ['A', '1'])).toBeNull();
    expect(refusDeLAdresse([{ libelle: 'A', confirme: true }, { libelle: '1' }, { libelle: 'B' }], [], 'chiffres'))
      .toBe('Le premier bâtiment de cette adresse utilise des lettres (A, B…). Confirmer «\u00a01\u00a0» ou modifier ?');
    expect(refusDeLAdresse([{ libelle: 'A', confirme: true }, { libelle: '1', confirme: true }, { libelle: 'B' }], [], 'chiffres')).toBeNull();
    expect(refusDeLAdresse([{ libelle: 'A' }], [], 'chiffres')).toBe('Les autres adresses de cette copropriété utilisent des chiffres (1, 2…). Confirmer «\u00a0A\u00a0» ou modifier ?');
  });
});
