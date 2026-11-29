import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * 🔴🔴 (Arno, 29/11/2026, 15h31, point 4) « le fond rose (et sa bordure) de l'encadré syndic de « Nouveau bien » s'applique à TOUS les formulaires et encadrés
 * qui saisissent ou affichent des données de la base des syndics » — UNE classe partagée (`.trame-syndic`), lisible en clair et en sombre.
 */
const P = 'app/(admin)/admin/(protected)/';
const lire = (f: string) => readFileSync(`${process.cwd()}/${f}`, 'utf8');
describe('la trame rose du syndic', () => {
  it('une seule règle, dans globals.css, sur les jetons du syndic (valeurs claires ET sombres)', () => {
    const css = lire('app/globals.css');
    expect(css).toContain('.trame-syndic,.loc-bloc.trame-syndic,.fcp-bloc.trame-syndic,.fcp-ajout.trame-syndic,.fsy.trame-syndic,.svv-btn.trame-syndic{background:var(--color-svv-syndic-fond);border:2px solid var(--color-svv-syndic-bord);color:var(--color-svv-ink)}');
    expect(css.match(/--color-svv-syndic-fond:/g)?.length).toBeGreaterThanOrEqual(3); // clair, sombre (choisi), sombre (système)
    // aucun écran ne recopie la trame
    for (const f of ['location/commun.tsx', 'location/BlocSyndicBien.tsx', 'gestion/FicheSyndic.tsx', 'gestion/FicheCopropriete.tsx', 'location/EcransLocation.tsx']) {
      expect(lire(P + f), f).not.toMatch(/\.trame-syndic\{/);
    }
  });
  it('les écrans : la fenêtre du syndic (consultation, modification, coordonnées, contacts, choix et création), l’encadré syndic du bien, la fiche syndic de la Location, le bloc « Syndic » de la fiche copropriété', () => {
    expect(lire(P + 'gestion/FicheSyndic.tsx')).toContain('<div className={`fsy trame-syndic${');
    expect(lire(P + 'location/BlocSyndicBien.tsx')).toContain('className="loc-syndic-choisi trame-syndic"');
    expect(lire(P + 'location/EcransLocation.tsx').match(/className="loc-bloc trame-syndic"/g)).toHaveLength(3);
    expect(lire(P + 'gestion/FicheCopropriete.tsx')).toContain('<section className="fcp-bloc trame-syndic" data-fcp-syndic>');
    // 🔴 (16h16, point 2) la recherche et la création dans l'annuaire du syndic (bloc « Contact(s) syndic rattaché(s) à cette copropriété »)
    // (18h20) un seul formulaire « Annuaire / créer / rattacher contact syndic », son bouton et lui en trame syndic
    expect(lire(P + 'gestion/ContactsSyndicCopropriete.tsx')).toContain('<div className="fcp-ajout trame-syndic" data-csc-formulaire>');
    expect(lire(P + 'gestion/ContactsSyndicCopropriete.tsx')).toContain('fcp-bouton-plein trame-syndic csc-ouvrir');
  });
  it('« Retirer le syndic » sur la ligne du nom, à droite ; à 390 px, dessous en pleine largeur', () => {
    const css = lire(P + 'location/commun.tsx');
    expect(css).toContain('.loc-syndic-nom > [data-retirer-syndic]{margin-left:auto}');
    expect(css).toContain('@media (max-width: 600px){.loc-syndic-nom > [data-retirer-syndic]{flex:1 1 100%;width:100%;margin-left:0}}');
  });
});
