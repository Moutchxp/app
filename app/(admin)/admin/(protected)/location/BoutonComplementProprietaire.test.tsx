// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BoutonComplementProprietaire } from './BoutonComplementProprietaire';

/**
 * 🔴🔴 Arno (14/12/2026) — « chaque fiche bien doit avoir un bouton qui permet de demander spécifiquement pour ce bien les informations qui nous
 * manquent. » Le bouton « Complément propriétaire » de la fiche du bien (commune à la Gestion et à la Location) ouvre la fenêtre du sélecteur pour CE bien.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let lectures: string[];
beforeEach(() => {
  lectures = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    lectures.push(url);
    return new Response(JSON.stringify({ etat: 'ok', data: { disponible: true, motifIndisponible: null, copieA: null,
      lot: { id: 780, adresse: '7 rue _TEST, 92400 COURBEVOIE', famille: 'parking' },
      proprietaires: [{ id: 5, nom: '_TEST', prenom: null, civilite: 'M.', civiliteConnue: true, emails: ['test@exemple.test'], manques: [] }],
      manquesBien: ['surfaceM2'], demandesOuvertes: [] } }), { status: 200 });
  }));
  container = document.createElement('div'); container.className = 'svv-adm-root'; document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.unstubAllGlobals(); });
const calmer = async (): Promise<void> => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };

describe('🔴 le bouton « Faire une demande de complément propriétaire » de la fiche du bien', () => {
  it('🔴 (Arno, 14/12/2026, après-midi) LE bouton de l’écran Compléments : même libellé, même classe (rouge plein, texte blanc) ; CE QU’IL DISAIT : « Complément propriétaire »', async () => {
    await act(async () => { root.render(createElement(BoutonComplementProprietaire, { lotId: 780 })); });
    const fiche = document.querySelector('[data-complement-fiche="780"]') as HTMLButtonElement;
    expect([fiche.textContent, fiche.className]).toEqual(['Faire une demande de complément propriétaire', 'svv-btn svv-btn-primary gst-btn ann-faire-demande']);
    // le bouton de l'écran Compléments : le même composant, la même classe, le même libellé
    act(() => { root.unmount(); }); root = createRoot(container);
    const { BoutonDemandeComplement } = await import('./DemandeComplementSuivi');
    await act(async () => { root.render(createElement(BoutonDemandeComplement, { onEnvoye: () => {} })); });
    const ecran = document.querySelector('[data-cpls-faire-demande]') as HTMLButtonElement;
    expect([ecran.textContent, ecran.className]).toEqual(['Faire une demande de complément propriétaire', 'svv-btn svv-btn-primary gst-btn']);
    // son survol reste celui du bouton principal (rouge foncé), la règle grise de l'en-tête ne le touche pas ; au téléphone : pleine largeur
    const { CSS_BOUTON_COMPLEMENT_FICHE } = await import('./BoutonComplementProprietaire');
    // l'écriture de l'écran Compléments (`.loc-page .svv-btn-primary` : la couleur de surface — blanc en clair, encre foncée en sombre) ; sur la fiche,
    // elle et le survol rouge foncé viennent de la règle COMMUNE des boutons principaux de l'en-tête (le soir du 14/12/2026 : elle sert aussi
    // « + RDV / Tâche ») — elle vise les enfants DIRECTS de l'en-tête, et ce bouton en est un
    expect(readFileSync('app/(admin)/admin/(protected)/location/commun.tsx', 'utf8')).toContain('.loc-page .svv-btn-primary{color:var(--color-svv-surface)}');
    const annuaire = readFileSync('app/(admin)/admin/(protected)/gestion/Annuaire.tsx', 'utf8');
    expect(annuaire).toContain('.ann-tete-actions > .svv-btn.svv-btn-primary:not(:disabled){color:var(--color-svv-surface)}');
    expect(annuaire).toContain('.ann-tete-actions > .svv-btn.svv-btn-primary:not(:disabled):hover{background:var(--color-svv-red-dark);border-color:var(--color-svv-red-dark)}');
    expect(CSS_BOUTON_COMPLEMENT_FICHE).not.toMatch(/color|background/);
    act(() => { root.unmount(); }); root = createRoot(container); container.classList.add('ann-tete-actions');
    await act(async () => { root.render(createElement(BoutonComplementProprietaire, { lotId: 780 })); });
    expect(container.querySelector(':scope > .svv-btn.svv-btn-primary')?.getAttribute('data-complement-fiche')).toBe('780');
    expect(CSS_BOUTON_COMPLEMENT_FICHE).toContain('@media (max-width:640px){.ann-tete-actions .ann-faire-demande{flex:1 1 100%;width:100%;max-width:100%}}');
  });
  it('fermé : rien n’est lu ; un clic ouvre la fenêtre du sélecteur pour CE bien ; « Annuler » la ferme', async () => {
    await act(async () => { root.render(createElement(BoutonComplementProprietaire, { lotId: 780 })); });
    const bouton = document.querySelector('[data-complement-fiche="780"]') as HTMLButtonElement;
    expect(bouton.textContent).toBe('Faire une demande de complément propriétaire');
    expect(bouton.getAttribute('aria-expanded')).toBe('false');
    expect(lectures).toEqual([]);
    await act(async () => { bouton.click(); }); await calmer();
    expect(lectures).toEqual(['/api/admin/location/complement?selecteur=1&lot=780']);
    expect(document.querySelector('[data-fenetre-complement="selecteur"] h2')?.textContent).toBe('Complément propriétaire');
    expect(document.querySelector('[data-csel-info="surfaceM2"]')).not.toBeNull();
    expect(bouton.getAttribute('aria-expanded')).toBe('true');
    await act(async () => { (document.querySelector('[data-csel-annuler]') as HTMLButtonElement).click(); }); await calmer();
    expect(document.querySelector('[data-fenetre-complement]')).toBeNull();
  });
});

describe('🔴 sa place : les actions d’en-tête de LA fiche du bien, commune à la Gestion et à la Location', () => {
  it('après « Dossier Drive ↗ » et « + Tâche » (rien ne bouge) ; la page Location rend la même fiche', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/gestion/Annuaire.tsx', 'utf8');
    const debut = src.indexOf('<div className="ann-tete-actions">');
    const fin = src.indexOf('</div>', src.indexOf('<BoutonComplementProprietaire', debut));
    const bloc = src.slice(debut, fin);
    expect(debut).toBeGreaterThan(0);
    expect(bloc).toContain('<BoutonComplementProprietaire lotId={Number(f.id)} />');
    expect(bloc.indexOf('boutonDossierBien(')).toBeLessThan(bloc.indexOf('<BoutonTache'));
    expect(bloc.indexOf('<BoutonTache')).toBeLessThan(bloc.indexOf('<BoutonComplementProprietaire'));
    expect(src.match(/<BoutonComplementProprietaire /g)).toHaveLength(1);
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/FicheCommune.tsx', 'utf8')).toContain("import { Annuaire } from './Annuaire';");
    expect(readFileSync('app/(admin)/admin/(protected)/location/bien/[id]/page.tsx', 'utf8')).toContain('<FicheCommuneLocation fiche={{ sorte: \'lot\', id }}');
  });
});
