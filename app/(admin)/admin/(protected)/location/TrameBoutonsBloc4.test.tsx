import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * 🔴 Arno (05/12/2026) — bloc 4 « Copropriété & ID fiscal » : « Choisir / créer le syndic » et « + Ajouter un PV d'AG » reçoivent une TRAME GRISE (le fond
 * gris clair des cadres « DPE » et « Assurance PNO »), un survol un peu plus soutenu, lisible en clair et en sombre. Rien d'autre ne change (le blocage
 * tant que l'adresse n'est pas saisie compris).
 */
const css = readFileSync('app/globals.css', 'utf8');
describe('🔴 la trame grise des actions du bloc 4', () => {
  it('le modificateur additif : le fond des cadres DPE / PNO, survol (bouton actif) plus soutenu, jetons du thème', () => {
    expect(css).toContain('.svv-btn-outline.svv-btn-trame{background:var(--color-svv-field)}');
    expect(css).toContain('.svv-btn-outline.svv-btn-trame:not(:disabled):hover{background:color-mix(in srgb, var(--color-svv-ink) 9%, var(--color-svv-field))}');
    expect(readFileSync('app/(admin)/admin/(protected)/location/BlocDpe.tsx', 'utf8')).toContain('background:var(--color-svv-field)');
  });
  it('les deux boutons le portent ; le syndic reste bloqué tant que l’adresse n’est pas saisie', () => {
    const syndic = readFileSync('app/(admin)/admin/(protected)/location/BlocSyndicBien.tsx', 'utf8');
    expect(syndic).toContain('className="svv-btn svv-btn-outline svv-btn-trame gst-btn loc-syndic-choisir"');
    expect(syndic).toContain('disabled={!adressePrete} onClick={() => ouvrir(\'recherche\')} data-choisir-syndic>');
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/AgCopropriete.tsx', 'utf8'))
      .toContain('className="svv-btn svv-btn-outline svv-btn-trame gst-btn agc-bouton" onClick={() => setForm(true)} data-agc-ajouter-pv>+ Ajouter un PV d’AG</button>');
  });
});
