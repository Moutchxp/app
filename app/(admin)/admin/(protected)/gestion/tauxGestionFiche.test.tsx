// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
const nav = vi.hoisted(() => ({ chemin: '/admin/location/bien/450' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.chemin, useRouter: () => ({ push: vi.fn() }) }));
import { ResumeBienFiche } from './ResumeBien';
import type { FicheLot } from '../../../../lib/gestion/annuaireRepo';
import type { ResumeBien } from '../../../../lib/location/resumeBienRepo';
import type { LigneTauxGestion } from '../../../../lib/location/tauxGestionBien';

/**
 * 🔴🔴 Arno (13/12/2026) — « Je ne vois pas où modifier ou saisir le taux de gestion. » Sur la fiche du bien (Location et Gestion, fiche
 * commune), dans le détail de « Caractéristiques », groupe « Mandat » : sous « Mandat de gestion », la ligne « Taux de gestion » — « 4,16 % HT
 * — sur charges comprises — soit 54,08 € HT / mois » — et son petit « Modifier » (la page « Modifier », sur le champ). Un bien non géré : la
 * ligne n'apparaît pas, et rien d'autre ne change. Une annexe rattachée : « sans objet ».
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const FICHE = { id: 450, numero: '452', nature: 'Appartement', typeBien: 'T3', immeuble: null, adresse: '18 Rue _TEST Sébastopol', commune: 'COURBEVOIE',
  codePostal: '92400', debut: '2026-10-05', fin: null, absent: false, surfaceM2: null, proprietaireId: 325, proprietaireNom: '_TEST ROFFI' } as unknown as FicheLot;
const BASE: ResumeBien = {
  caracteristiques: { famille: 'Logement', type: 'Appartement', meuble: false, nombrePieces: 3, etage: '2', porte: null, batiment: null, escalier: null, numLotCopro: null,
    surfaceHabitableM2: null, surfaceCarrezM2: null, surfaceExterieureM2: null, surfaceM2: null, annexes: [] },
  gestion: { enGestionBien: true, zone: 'autre', bareme: null, entretienAPrevoir: null, entretiens: [] },
  location: { statut: 'loue', locataires: [], entree: null, loyer: null, loyerSource: null, depot: null, prelevement: null },
};
const MANDAT = { sorte: 'gestion' as const, lignes: ['Mandat de gestion n° 452, signé le 05/10/2026'] };
const ROFFI: LigneTauxGestion = { gere: true, annexeDe: null, modifiable: true, taux: { tauxHt: 4.16, base: 'cc', origine: 'bail', loue: true, loyerHc: 1215, provisions: 85 } };

let container: HTMLDivElement; let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); nav.chemin = '/admin/location/bien/450'; });
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); });
const rendre = async (resume: ResumeBien, modifiable = true) => {
  global.fetch = vi.fn(async (url: string) => (String(url).includes('?resume=') ? ok(resume) : ok(null))) as unknown as typeof fetch;
  await act(async () => { root.render(createElement(ResumeBienFiche, { f: FICHE, ouvrir: () => {}, modifiable })); });
  await act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
};
const lignesMandat = () => [...container.querySelectorAll('[data-groupe="mandat"] dt')].map((d) => d.textContent);
const taux = () => container.querySelector('[data-rb="taux-gestion"]');
const texte = (e: Element | null | undefined) => e?.textContent?.replace(/\s/g, ' ');

describe('🔴🔴 la ligne « Taux de gestion » sous « Mandat de gestion »', () => {
  it('ROFFI : « 4,16 % HT — sur charges comprises — soit 54,08 € HT / mois », sous la ligne du mandat, avec son petit « Modifier »', async () => {
    await rendre({ ...BASE, mandat: MANDAT, tauxGestion: ROFFI });
    expect(lignesMandat()).toEqual(['Mandat de gestion', 'Taux de gestion']);
    expect(texte(container.querySelector('[data-rb="mandat"]'))).toBe('n° 452, signé le 05/10/2026');
    expect(texte(taux())).toBe('4,16 % HT — sur charges comprises — soit 54,08 € HT / mois Modifier');
    const lien = container.querySelector('[data-modifier-taux]') as HTMLAnchorElement;
    expect(lien.textContent).toBe('Modifier');
    expect(lien.getAttribute('href')).toMatch(/^\/admin\/location\/bien\/450\/modifier(\?[^#]*)?#taux-gestion$/);
  });

  it('un taux jamais fixé : le défaut de l’agence (4,5 % HT), dit en petit ; un bien sans locataire n’a pas de montant', async () => {
    await rendre({ ...BASE, mandat: MANDAT, tauxGestion: { gere: true, annexeDe: null, modifiable: true,
      taux: { tauxHt: 4.5, base: 'cc', origine: 'reglage', loue: false, loyerHc: null, provisions: null } } });
    expect(texte(taux())).toBe('4,5 % HT — sur charges comprises — aucun locataire en place · taux par défaut de l’agence, jamais fixé pour ce bien Modifier');
  });

  it('un bien en gestion SANS n° de mandat connu : le groupe « Mandat » paraît, « non renseigné », puis le taux', async () => {
    await rendre({ ...BASE, mandat: null, tauxGestion: ROFFI });
    expect(lignesMandat()).toEqual(['Mandat de gestion', 'Taux de gestion']);
    expect(texte(container.querySelector('[data-rb="mandat"]'))).toBe('non renseigné');
  });

  it('un bien NON GÉRÉ : pas de ligne — le groupe « Mandat » reste celui d’avant (ou absent)', async () => {
    const nonGere: LigneTauxGestion = { gere: false, annexeDe: null, taux: null, modifiable: false };
    await rendre({ ...BASE, mandat: { sorte: 'transaction', lignes: ['Mandat de transaction locative n° MT-7'] }, tauxGestion: nonGere });
    expect(lignesMandat()).toEqual(['Mandat de transaction locative']);
    expect(taux()).toBeNull();
    act(() => root.unmount()); root = createRoot(container);
    await rendre({ ...BASE, mandat: null, tauxGestion: nonGere });
    expect(container.querySelector('[data-groupe="mandat"]')).toBeNull();
  });

  it('une annexe rattachée : « sans objet — annexe comptée avec son logement », sans « Modifier »', async () => {
    await rendre({ ...BASE, mandat: MANDAT, tauxGestion: { gere: true, annexeDe: { id: 450, libelle: '18 Rue _TEST Sébastopol, COURBEVOIE' }, taux: null, modifiable: false } });
    expect(texte(taux())).toBe('sans objet — annexe comptée avec son logement (18 Rue _TEST Sébastopol, COURBEVOIE)');
    expect(container.querySelector('[data-modifier-taux]')).toBeNull();
  });

  it('sans le droit de modifier la fiche : la ligne, sans « Modifier »', async () => {
    await rendre({ ...BASE, mandat: MANDAT, tauxGestion: ROFFI }, false);
    expect(texte(taux())).toBe('4,16 % HT — sur charges comprises — soit 54,08 € HT / mois');
    expect(container.querySelector('[data-modifier-taux]')).toBeNull();
  });

  it('dans la Gestion : le « Modifier » mène à la page « Modifier » de la Gestion', async () => {
    nav.chemin = '/admin/gestion';
    await rendre({ ...BASE, mandat: MANDAT, tauxGestion: ROFFI });
    expect((container.querySelector('[data-modifier-taux]') as HTMLAnchorElement).getAttribute('href')).toMatch(/^\/admin\/gestion\/bien\/450\/modifier(\?[^#]*)?#taux-gestion$/);
  });
});
