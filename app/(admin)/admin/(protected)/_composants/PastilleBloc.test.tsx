// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { numeroter, PastilleBloc } from './PastilleBloc';

/**
 * 🔴 (Arno, 29/11/2026, 12h57, point 2) « Dans toutes les fenêtres qui ont plusieurs blocs, mettre les mêmes pastilles noires avec chiffre blanc devant
 * chaque titre de bloc » : UN composant (sorti de la fiche copropriété, 37324188), numérotation 1 à N dans l'ordre affiché, sans trou.
 */
const P = 'app/(admin)/admin/(protected)/';
const lire = (f: string) => readFileSync(`${process.cwd()}/${P}${f}`, 'utf8');

describe('la pastille du numéro de bloc', () => {
  it('ronde noire, chiffre blanc : la règle unique de globals.css ; rien sans numéro', () => {
    expect(renderToStaticMarkup(createElement(PastilleBloc, { n: 3 }))).toBe('<span class="pastille-bloc" aria-label="Bloc 3" data-numero-bloc="3">3</span>');
    expect(renderToStaticMarkup(createElement(PastilleBloc, { n: undefined }))).toBe('');
    const css = readFileSync(`${process.cwd()}/app/globals.css`, 'utf8').replace(/\s+/g, ' ');
    expect(css).toContain('border-radius:999px;background:var(--color-svv-ink);color:var(--color-svv-surface);');
  });
  it('numéros 1 à N dans l’ordre affiché, recalculés quand un bloc est absent', () => {
    expect(numeroter(['a', 'b', 'c'] as const)).toEqual({ a: 1, b: 2, c: 3 });
    expect(numeroter<'a' | 'b' | 'c' | 'd'>(['a', false, 'c', null])).toEqual({ a: 1, c: 2 });
  });
  it('LES FENÊTRES À PLUSIEURS BLOCS utilisent CE composant (aucune copie) ; la fiche copropriété aussi', () => {
    const fenetres: Record<string, string> = {
      'gestion/FicheCopropriete.tsx': 'fiche copropriété', 'gestion/FicheSyndic.tsx': 'fenêtre du syndic',
      'location/FenetreRestitutionVingt.tsx': 'restitution des 20 %', 'location/PrevisiteAccueil.tsx': 'compte rendu de pré-visite (consultation)',
      'location/CompteRenduSaisie.tsx': 'compte rendu de pré-visite (saisie, en fenêtre)', 'location/EnvoiAdhocMonga.tsx': 'envoi ADHOC & MONGA',
      'location/ValidationSortieEdls.tsx': 'valider la sortie', 'location/PiecesSortie.tsx': 'valider la sortie (pièces jointes)',
      'gestion/ClasserMail.tsx': 'classer ce mail', 'gestion/FenetreEvenementMail.tsx': 'événement de ce mail', 'gestion/LocatairesConcernes.tsx': 'événement de ce mail (parties)',
      'gestion/EtapeContactExterne.tsx': 'contact externe', 'gestion/ListeBiensACocher.tsx': 'rattacher ce mail à…',
      'transaction/FormulaireDossier.tsx': 'compromis / vente', 'transaction/PersonnesDossier.tsx': 'compromis / vente (vendeurs, acquéreurs)',
      'mon-espace/FicheApporteurFenetre.tsx': 'fiche apporteur',
    };
    for (const [f, nom] of Object.entries(fenetres)) {
      const src = lire(f);
      expect(src, nom).toContain("from '../_composants/PastilleBloc'");
      expect(src, nom).toContain('<PastilleBloc n={');
      expect(src, nom).not.toContain('.pastille-bloc{flex'); // la règle de la pastille n'est recopiée nulle part (un ajustement d'écart local reste permis)
    }
    // 🔴 (décision d'Arno, 29/11/2026, (a)) les ronds gris « loc-num » deviennent CETTE pastille : Fiche locataire, Dossier de location, Caractéristiques du
    // bien (Modifier le bien), pages « Nouveau bien », « Nouveau locataire », « Nouveau propriétaire », et leurs blocs partagés — une seule apparence
    for (const f of ['location/ModaleFicheLocataire.tsx', 'location/ModaleDossierLocation.tsx', 'location/CreationBien.tsx', 'location/CreationLocataire.tsx',
      'location/CreationProprietaires.tsx', 'location/SuiviCommercialLocataire.tsx', 'location/ConditionsSuiviFicheLocataire.tsx', 'location/BlocOrigineLocation.tsx',
      'location/QuestionEnGestion.tsx', 'location/StatutModification.tsx']) {
      const src = lire(f);
      expect(src, f).toContain('<PastilleBloc n={');
      expect(src, f).not.toContain('className="loc-num"');
    }
    expect(lire('location/commun.tsx')).not.toMatch(/\.loc-num\{/);
    // la page du compte rendu (hors fenêtre) reste sans numéro ; une liste intégrée dans une autre fenêtre aussi
    expect(lire('location/PrevisiteAccueil.tsx')).toContain('<BlocPresence numero={page ? undefined : 1}');
    expect(lire('gestion/RattacherEnEcrivant.tsx')).toContain('numeroDepart={integre ? undefined : 1}');
  });
});
