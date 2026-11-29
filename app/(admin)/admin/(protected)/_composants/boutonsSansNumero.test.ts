import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** 🔴 (décision d'Arno, 29/11/2026) la fenêtre « Adresse sans numéro » : « Annuler » / « Confirmer », partout (avant : « Corriger »), même effet. */
const P = 'app/(admin)/admin/(protected)/';
describe('la fenêtre « Adresse sans numéro »', () => {
  it('« Annuler » / « Confirmer » dans chacune de ses versions ; plus aucun « Corriger »', () => {
    for (const f of ['location/AdresseBien.tsx', 'location/CreationBien.tsx', 'gestion/SectionsLocationFiche.tsx', 'gestion/CartesPersonnes.tsx']) {
      const s = readFileSync(`${process.cwd()}/${P}${f}`, 'utf8');
      const i = s.indexOf('TITRE_SANS_NUMERO_PERSONNE} lignes=');
      expect(i, f).toBeGreaterThan(-1);
      const fenetre = s.slice(i, s.indexOf('/>', s.indexOf("mot: 'Confirmer'", i)));
      expect(fenetre, f).toContain("mot: 'Annuler'");
      expect(fenetre, f).not.toContain("mot: 'Corriger'");
    }
    const fiche = readFileSync(`${process.cwd()}/${P}gestion/FicheCopropriete.tsx`, 'utf8');
    const i = fiche.indexOf('data-fcp-sans-numero-corriger');
    expect(fiche.slice(i, fiche.indexOf('</button>', i))).toContain('Annuler');
  });
});
