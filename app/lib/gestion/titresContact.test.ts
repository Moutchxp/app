import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { roleContactSyndic } from './partiesSyndic';
import { roleAffiche } from './suggestionsBien';
import { choixDe, PERSONNALISE, TITRES_CONTACT, validerSyndic, valeurDuChoix } from './syndics';

/**
 * 🔴 Accord d'Arno (18/10/2026) : « Gestionnaire de copropriété » et « Comptable » AJOUTÉS EN TÊTE de la liste commune des
 * fonctions des contacts de syndic — rien n'est retiré ni renommé. La liste est la même source pour la fiche syndic de la
 * Gestion et pour la modale de la tuile Location.
 * 🔴 Arno (14/12/2026) : « juste en dessous du choix "Gestionnaire de copropriété", ajouter un statut supplémentaire : le statut
 * "Assistant gestionnaire" » — en 2ᵉ place, le reste inchangé.
 */
describe('🔴 fonctions des contacts du syndic : la liste commune de la Gestion', () => {
  it('« Assistant gestionnaire » juste SOUS « Gestionnaire de copropriété » ; les autres inchangées, dans leur ordre', () => {
    expect(TITRES_CONTACT).toEqual(['Gestionnaire de copropriété', 'Assistant gestionnaire', 'Comptable', 'Responsable de copropriété', 'Service comptabilité']);
    expect(TITRES_CONTACT.indexOf('Assistant gestionnaire')).toBe(TITRES_CONTACT.indexOf('Gestionnaire de copropriété') + 1);
  });
  it('un titre déjà saisi garde son texte : prédéfini ⇒ son choix, autre ⇒ « Personnalisé » + libre', () => {
    expect(choixDe('Comptable', TITRES_CONTACT)).toEqual({ choix: 'Comptable', libre: '' });
    expect(choixDe('personnel', TITRES_CONTACT)).toEqual({ choix: PERSONNALISE, libre: 'personnel' });
    expect(valeurDuChoix(PERSONNALISE, 'personnel')).toBe('personnel');
  });
  it('« Assistant gestionnaire » : se relit sous son choix (jamais « Personnalisé »), s’enregistre tel quel', () => {
    expect(choixDe('Assistant gestionnaire', TITRES_CONTACT)).toEqual({ choix: 'Assistant gestionnaire', libre: '' });
    expect(valeurDuChoix('Assistant gestionnaire', '')).toBe('Assistant gestionnaire');
    const v = validerSyndic({ nom: '_TEST Cabinet', adresse: '1 rue A', codePostal: '75001', ville: 'Paris',
      contacts: [{ titre: 'Assistant gestionnaire', prenom: 'Léa', nom: '_Test' }] });
    expect(v.ok && v.syndic.contacts.map((c) => c.titre)).toEqual(['Assistant gestionnaire']);
  });
  it('dans les destinataires : « Syndic — Assistant gestionnaire · NOM DU SYNDIC »', () => {
    expect(roleAffiche({ role: roleContactSyndic('Assistant gestionnaire'), cabinet: 'NOM DU SYNDIC' })).toBe('Syndic — Assistant gestionnaire · NOM DU SYNDIC');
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
