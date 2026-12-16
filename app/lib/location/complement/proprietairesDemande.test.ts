import { describe, expect, it } from 'vitest';
import { marquerDestinataire, MOT_DESTINATAIRE, proprietairesDeLaDemande, titreColonneProprietaires, type CoordonneeProprietaire } from './proprietairesDemande';

/**
 * 🔴🔴 (Arno, 16/12/2026, 10h21) « Je veux que lorsque l'on déploie totalement une ligne propriétaire, on puisse aussi y voir les coordonnées du
 * propriétaire : téléphone et mail. » La règle PURE de la colonne « Propriétaire » : les personnes de la fiche du bien (dans son ordre), le
 * destinataire marqué quand ils sont plusieurs, rien d'inventé.
 */
const tel = (id: number, affichage: string): CoordonneeProprietaire => ({ id, sorte: 'telephone', valeur: affichage.replace(/\s/g, ''), affichage, libelle: 'Mobile', typeAnnotation: null, note: null, absent: false });
const mail = (id: number, valeur: string): CoordonneeProprietaire => ({ id, sorte: 'email', valeur, affichage: valeur, libelle: 'E-mail', typeAnnotation: null, note: null, absent: false });

const A = { id: 11, nom: 'M. DURAND Paul' };
const B = { id: 12, nom: 'Mme DURAND Claire' };
const coordonnees = new Map<number, CoordonneeProprietaire[]>([
  [11, [tel(1, '06 41 41 41 41'), mail(2, 'paul.durand@exemple.test')]],
  [12, [mail(3, 'claire.durand@exemple.test')]],
]);

describe('la colonne « Propriétaire » d’une demande', () => {
  it('un propriétaire avec téléphone ET e-mail : son nom, ses deux coordonnées dans l’ordre lu ; seul, il n’est pas marqué', () => {
    const l = proprietairesDeLaDemande({ lotId: 5, proprietaireId: 11 }, { parBien: new Map([[5, [A]]]), personnes: new Map([[11, A]]), coordonnees });
    expect(l).toEqual([{ id: 11, nom: 'M. DURAND Paul', destinataire: true, coordonnees: coordonnees.get(11) }]);
    expect(l[0]!.coordonnees.map((c) => c.sorte)).toEqual(['telephone', 'email']);
    expect(marquerDestinataire(l, l[0]!)).toBe(false);
    expect(titreColonneProprietaires(l.length)).toBe('Propriétaire');
  });

  it('un propriétaire SANS téléphone : seulement son e-mail (aucun téléphone inventé)', () => {
    const l = proprietairesDeLaDemande({ lotId: 6, proprietaireId: 12 }, { parBien: new Map([[6, [B]]]), personnes: new Map([[12, B]]), coordonnees });
    expect(l).toHaveLength(1);
    expect(l[0]!.coordonnees.map((c) => c.sorte)).toEqual(['email']);
  });

  it('deux copropriétaires : TOUS, dans l’ordre de la fiche ; « destinataire de la demande » sur celui à qui elle a été envoyée', () => {
    const l = proprietairesDeLaDemande({ lotId: 7, proprietaireId: 12 }, { parBien: new Map([[7, [A, B]]]), personnes: new Map([[11, A], [12, B]]), coordonnees });
    expect(l.map((p) => [p.nom, p.destinataire])).toEqual([['M. DURAND Paul', false], ['Mme DURAND Claire', true]]);
    expect(l.map((p) => marquerDestinataire(l, p))).toEqual([false, true]);
    expect(l[0]!.coordonnees.map((c) => c.sorte)).toEqual(['telephone', 'email']);
    expect(l[1]!.coordonnees.map((c) => c.sorte)).toEqual(['email']);
    expect(titreColonneProprietaires(l.length)).toBe('Propriétaires');
    expect(MOT_DESTINATAIRE).toBe('destinataire de la demande');
  });

  it('le destinataire qui n’est plus (ou pas) sur la fiche du bien reste listé, en dernier, et marqué', () => {
    const l = proprietairesDeLaDemande({ lotId: 8, proprietaireId: 12 }, { parBien: new Map([[8, [A]]]), personnes: new Map([[11, A], [12, B]]), coordonnees });
    expect(l.map((p) => p.id)).toEqual([11, 12]);
    expect(l.map((p) => marquerDestinataire(l, p))).toEqual([false, true]);
  });

  it('une demande sans bien : le destinataire seul ; un bien sans propriétaire lu : le destinataire seul', () => {
    expect(proprietairesDeLaDemande({ lotId: null, proprietaireId: 11 }, { parBien: new Map([[5, [B]]]), personnes: new Map([[11, A]]), coordonnees }).map((p) => p.id)).toEqual([11]);
    expect(proprietairesDeLaDemande({ lotId: 9, proprietaireId: 11 }, { parBien: new Map(), personnes: new Map([[11, A]]), coordonnees }).map((p) => p.id)).toEqual([11]);
  });

  it('rien d’inventé : une personne sans nom ni coordonnée n’apparaît pas ; un destinataire illisible (supprimé) non plus ; une personne une seule fois', () => {
    const vide = { id: 13, nom: '  ' };
    expect(proprietairesDeLaDemande({ lotId: 5, proprietaireId: 13 }, { parBien: new Map([[5, [vide]]]), personnes: new Map([[13, vide]]), coordonnees })).toEqual([]);
    expect(proprietairesDeLaDemande({ lotId: 5, proprietaireId: 99 }, { parBien: new Map(), personnes: new Map(), coordonnees })).toEqual([]);
    expect(proprietairesDeLaDemande({ lotId: 5, proprietaireId: 11 }, { parBien: new Map([[5, [A, A]]]), personnes: new Map([[11, A]]), coordonnees }).map((p) => p.id)).toEqual([11]);
    // sans nom mais avec une coordonnée : la coordonnée se montre (le nom, inconnu, n'est pas inventé)
    const sansNom = proprietairesDeLaDemande({ lotId: 5, proprietaireId: 12 }, { parBien: new Map([[5, [{ id: 12, nom: '' }]]]), personnes: new Map(), coordonnees });
    expect(sansNom).toEqual([{ id: 12, nom: '', destinataire: true, coordonnees: coordonnees.get(12) }]);
  });
});
