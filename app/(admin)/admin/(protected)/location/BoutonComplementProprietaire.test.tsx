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

describe('🔴 le bouton « Complément propriétaire » de la fiche du bien', () => {
  it('fermé : rien n’est lu ; un clic ouvre la fenêtre du sélecteur pour CE bien ; « Annuler » la ferme', async () => {
    await act(async () => { root.render(createElement(BoutonComplementProprietaire, { lotId: 780 })); });
    const bouton = document.querySelector('[data-complement-fiche="780"]') as HTMLButtonElement;
    expect(bouton.textContent).toBe('Complément propriétaire');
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
