import { describe, it, expect } from 'vitest';
import {
  CLE_STOCKAGE_ENVOIS_EN_ATTENTE, ENVOIS_EN_ATTENTE_MAX, lireEnvoisEnAttente, motifNonAboutiLisible, noterEnvoiEnAttente, oublierEnvoiEnAttente,
  signalNonAboutiRecu, type EnvoiEnAttente, type StockageMinimal,
} from './envoiNonAbouti';

/** Un `localStorage` de poche. */
function stockage(initial: Record<string, string> = {}): StockageMinimal & { contenu: Map<string, string> } {
  const contenu = new Map(Object.entries(initial));
  return { contenu, getItem: (k) => contenu.get(k) ?? null, setItem: (k, v) => { contenu.set(k, v); }, removeItem: (k) => { contenu.delete(k); } };
}
const E = (cle: string, extra: Partial<EnvoiEnAttente> = {}): EnvoiEnAttente =>
  ({ cle, brouillonId: 42, depuis: '2026-12-17T09:00:00.000Z', essais: 3, objet: 'Relance', ...extra });

describe('🔴🔴 (Arno, 17/12/2026) ce que le navigateur retient d’un envoi qui attend le serveur', () => {
  it('vide, absent, abîmé : une liste vide, jamais une exception', () => {
    expect(lireEnvoisEnAttente(null)).toEqual([]);
    expect(lireEnvoisEnAttente(undefined)).toEqual([]);
    expect(lireEnvoisEnAttente(stockage())).toEqual([]);
    expect(lireEnvoisEnAttente(stockage({ [CLE_STOCKAGE_ENVOIS_EN_ATTENTE]: '{pas du json' }))).toEqual([]);
    expect(lireEnvoisEnAttente(stockage({ [CLE_STOCKAGE_ENVOIS_EN_ATTENTE]: '{"a":1}' }))).toEqual([]);
    const qui_jette: StockageMinimal = { getItem: () => { throw new Error('refusé'); }, setItem: () => undefined, removeItem: () => undefined };
    expect(lireEnvoisEnAttente(qui_jette)).toEqual([]);
  });

  it('noter, relire, mettre à jour par la clé, oublier', () => {
    const s = stockage();
    noterEnvoiEnAttente(s, E('a'));
    noterEnvoiEnAttente(s, E('b', { brouillonId: null, objet: null }));
    expect(lireEnvoisEnAttente(s).map((x) => x.cle)).toEqual(['a', 'b']);
    noterEnvoiEnAttente(s, E('a', { essais: 7, motif: 'limite' }));
    const a = lireEnvoisEnAttente(s).find((x) => x.cle === 'a')!;
    expect(a.essais).toBe(7); expect(a.motif).toBe('limite');
    expect(lireEnvoisEnAttente(s)).toHaveLength(2);
    oublierEnvoiEnAttente(s, 'a');
    expect(lireEnvoisEnAttente(s).map((x) => x.cle)).toEqual(['b']);
    oublierEnvoiEnAttente(s, 'b');
    expect(s.contenu.has(CLE_STOCKAGE_ENVOIS_EN_ATTENTE)).toBe(false); // plus rien : la clé disparaît
    oublierEnvoiEnAttente(s, 'inconnue'); // rien à faire, rien ne casse
  });

  it('les entrées sans forme sont écartées ; les doublons de clé aussi ; au-delà de 20, les plus anciennes partent', () => {
    const s = stockage({ [CLE_STOCKAGE_ENVOIS_EN_ATTENTE]: JSON.stringify([
      { cle: 'ok', brouillonId: 5, depuis: '2026-12-17T09:00:00.000Z', essais: 2, objet: 'x', motif: 'onglet_ferme' },
      { cle: 'ok', brouillonId: 6 }, { cle: '' }, 'texte', null, { brouillonId: 9 },
      { cle: 'sans-forme', brouillonId: 'cinq', depuis: 'hier', essais: -1, objet: 12, motif: 'autre' },
    ]) });
    expect(lireEnvoisEnAttente(s)).toEqual([
      { cle: 'ok', brouillonId: 5, depuis: '2026-12-17T09:00:00.000Z', essais: 2, objet: 'x', motif: 'onglet_ferme' },
      { cle: 'sans-forme', brouillonId: null, depuis: '1970-01-01T00:00:00.000Z', essais: 0, objet: null },
    ]);
    const t = stockage();
    for (let i = 0; i < ENVOIS_EN_ATTENTE_MAX + 5; i++) noterEnvoiEnAttente(t, E(`c${i}`));
    const l = lireEnvoisEnAttente(t);
    expect(l).toHaveLength(ENVOIS_EN_ATTENTE_MAX);
    expect(l[0].cle).toBe('c5');
  });

  it('un stockage qui refuse d’écrire ne fait pas échouer le geste', () => {
    const s: StockageMinimal = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); }, removeItem: () => undefined };
    expect(() => noterEnvoiEnAttente(s, E('a'))).not.toThrow();
  });
});

describe('les mots, et le signal relu strictement', () => {
  it('motifNonAboutiLisible', () => {
    expect(motifNonAboutiLisible('limite')).toBe('le serveur n’a pas répondu pendant 10 minutes');
    expect(motifNonAboutiLisible('onglet_ferme')).toBe('la fenêtre a été fermée pendant l’attente du serveur');
    expect(motifNonAboutiLisible(null)).toBe('l’envoi n’a pas abouti');
    expect(motifNonAboutiLisible('n’importe quoi')).toBe('l’envoi n’a pas abouti');
  });

  it('signalNonAboutiRecu : la forme attendue passe, le reste rend null', () => {
    expect(signalNonAboutiRecu({ cle: '42-1765960000000-abcdefgh', brouillonId: 42, motif: 'limite', essais: 21, depuis: '2026-12-17T09:00:00.000Z', objet: ' Relance ', libelle: null }))
      .toEqual({ cle: '42-1765960000000-abcdefgh', brouillonId: 42, motif: 'limite', essais: 21, depuis: '2026-12-17T09:00:00.000Z', objet: 'Relance', libelle: null });
    // sans brouillon (fenêtre du 20 %) : accepté, avec le libellé
    expect(signalNonAboutiRecu({ cle: 'vingt-restitution-9-loc-0', motif: 'limite', essais: 21, libelle: 'locataire n° 1' }))
      .toEqual({ cle: 'vingt-restitution-9-loc-0', brouillonId: null, motif: 'limite', essais: 21, depuis: null, objet: null, libelle: 'locataire n° 1' });
    expect(signalNonAboutiRecu(null)).toBeNull();
    expect(signalNonAboutiRecu({ cle: 'court', motif: 'limite' })).toBeNull();
    expect(signalNonAboutiRecu({ cle: '42-1765960000000-abcdefgh', motif: 'perdu' })).toBeNull();
    expect(signalNonAboutiRecu({ cle: '42-1765960000000-abcdefgh', motif: 'limite', brouillonId: 'quarante-deux' })).toBeNull();
    expect(signalNonAboutiRecu({ cle: '42-1765960000000-abcdefgh', motif: 'onglet_ferme', essais: -3, depuis: 'hier' }))
      .toEqual({ cle: '42-1765960000000-abcdefgh', brouillonId: null, motif: 'onglet_ferme', essais: 0, depuis: null, objet: null, libelle: null });
  });
});
