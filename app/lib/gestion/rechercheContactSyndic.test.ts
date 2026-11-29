import { describe, expect, it } from 'vitest';
import { chiffresRecherche, morceauxSurlignes, motsRecherche } from './rechercheContactSyndic';
import { contactRepond } from './contactsSyndicCoproRepo';

/**
 * 🔴 (Arno, 29/11/2026, 11h50, point 0) « SURLIGNE la partie qui correspond à la recherche, pour qu'on voie pourquoi le contact est trouvé » : les règles
 * de la recherche, une seule fois — ce qui est surligné est ce qui a fait trouver le contact. 🔒 Aucune donnée réelle.
 */
const trouves = (texte: string, terme: string) => morceauxSurlignes(texte, terme).filter((m) => m.trouve).map((m) => m.texte);

describe('le surlignage suit les règles de la recherche', () => {
  it('« jo » dans un e-mail d’essai de la recette : c’est l’adresse qui le fait trouver', () => {
    expect(trouves('a.jorel+syndic-duval@sansvisavis.com', 'jo')).toEqual(['jo']);
    expect(trouves('M. Olivier FABRE', 'jo')).toEqual([]);
  });
  it('accents et casse ignorés ; plusieurs mots, chacun surligné ; toutes les occurrences', () => {
    expect(trouves('Mme Hélène DUPONT', 'helene dupont')).toEqual(['Hélène', 'DUPONT']);
    expect(trouves('Responsable de copropriété', 'COPRO')).toEqual(['copro']);
    expect(trouves('anna.annecy@test.invalid', 'ann')).toEqual(['ann', 'ann']);
  });
  it('un numéro : les chiffres, espaces ignorés ; « +33 6… » répond à « 06… »', () => {
    expect(trouves('06 99 99 10 01', '99991')).toEqual(['99 99 1']);
    expect(trouves('06 99 99 10 01', '0699')).toEqual(['06 99']);
    expect(trouves('+33 6 99 99 10 01', '0699')).toEqual(['3 6 99']);
    expect(trouves('06 99 99 10 01', '069')).toEqual([]); // moins de 4 chiffres : pas une recherche de numéro (ni un mot présent)
  });
  it('les morceaux recomposent le texte, à l’identique', () => {
    const t = 'Mme Hélène DUPONT · Gestionnaire';
    expect(morceauxSurlignes(t, 'dup gest').map((m) => m.texte).join('')).toBe(t);
  });
  it('les mêmes règles que le serveur : un contact trouvé a toujours une partie surlignée', () => {
    const c = { id: 1, civilite: 'Mme', prenom: 'Hélène', nom: 'Dupont', titre: 'Comptable', coordonnees: [
      { sorte: 'telephone' as const, libelle: null, valeur: '+33699991001' }, { sorte: 'email' as const, libelle: null, valeur: 'a.jorel+dupont@sansvisavis.com' }] };
    for (const terme of ['jo', 'dupont', 'helene', 'compta', '06 99 99', 'sansvisavis']) {
      expect(contactRepond(c, terme), terme).toBe(true);
      const affiches = ['Mme Hélène DUPONT', 'Comptable', '+33 6 99 99 10 01', 'a.jorel+dupont@sansvisavis.com'];
      expect(affiches.some((x) => trouves(x, terme).length > 0), terme).toBe(true);
    }
    expect(contactRepond(c, 'zzz')).toBe(false);
    expect(motsRecherche(' Zzz ')).toEqual(['zzz']);
    expect(chiffresRecherche('+33 6 99')).toBe('0699');
  });
});
