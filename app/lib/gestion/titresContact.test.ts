import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { choixDe, PERSONNALISE, TITRES_CONTACT, valeurDuChoix } from './syndics';

/**
 * 🔴 Accord d'Arno (18/10/2026) : « Gestionnaire de copropriété » et « Comptable » AJOUTÉS EN TÊTE de la liste commune des
 * fonctions des contacts de syndic — rien n'est retiré ni renommé. La liste est la même source pour la fiche syndic de la
 * Gestion et pour la modale de la tuile Location.
 */
describe('🔴 fonctions des contacts du syndic : la liste commune de la Gestion', () => {
  it('les deux nouvelles en tête, les deux anciennes inchangées derrière', () => {
    expect(TITRES_CONTACT).toEqual(['Gestionnaire de copropriété', 'Comptable', 'Responsable de copropriété', 'Service comptabilité']);
  });
  it('un titre déjà saisi garde son texte : prédéfini ⇒ son choix, autre ⇒ « Personnalisé » + libre', () => {
    expect(choixDe('Comptable', TITRES_CONTACT)).toEqual({ choix: 'Comptable', libre: '' });
    expect(choixDe('personnel', TITRES_CONTACT)).toEqual({ choix: PERSONNALISE, libre: 'personnel' });
    expect(valeurDuChoix(PERSONNALISE, 'personnel')).toBe('personnel');
  });
  it('la fiche syndic de la Gestion et la modale de la Location lisent la même liste', () => {
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/FicheSyndic.tsx', 'utf8')).toMatch(/options=\{TITRES_CONTACT\}|TITRES_CONTACT\.map/);
    // 🔴 (Arno, 29/11/2026, 14h48, point 3) la modale de la Location et « Nouveau bien » : LE composant de la fiche syndic (donc la même liste), aucune copie
    // 🔴 (Arno, 29/11/2026, 16h16, point 1) « Nouveau bien » : le bloc de la fiche copropriété (qui crée par ce même composant)
    for (const [f, composant] of [['app/(admin)/admin/(protected)/gestion/SyndicConnuLocation.tsx', '<ContactEnModification'], ['app/(admin)/admin/(protected)/location/BlocSyndicBien.tsx', '<ContactsSyndicCopropriete'],
      ['app/(admin)/admin/(protected)/gestion/ContactsSyndicCopropriete.tsx', '<ContactEnModification']]) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).toContain(composant);
      expect(src, f).not.toMatch(/TITRES_CONTACT|FONCTIONS = \[/);
    }
  });
});
