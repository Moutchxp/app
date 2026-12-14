// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ModaleComplement, type ResultatModale } from './ModaleComplement';
import type { AgoConnues } from '../../../../lib/location/complement/agoConnues';

/**
 * 🔴🔴 (Arno, 14/12/2026) LA MODALE « IL MANQUE DES INFORMATIONS » (fin de « Modifier le bien ») — LE BLOC AGO. Arno : « pour la demande d'AGO il faut
 * pouvoir demander la dernière AGO et la prochaine AGO (si elle est connue) […] On doit pouvoir cocher les deux. Il faut aussi afficher dans ce bloc la
 * dernière date d'AGO connue dans le système ». Constat : le bloc ne montrait que « Dernière AGO ».
 * Épreuves : deux cases indépendantes, cochables ensemble (une AGO qui manque cochée d'office, une proposée à cocher) ; « (si elle est connue) » ;
 * l'en-tête des AGO connues de la copropriété ; une AGO seulement proposée n'est ni dans le résumé des manques, ni à remplir ici.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });

const PROPRIETAIRE = { cle: 'id-1', id: 1, nom: 'DUPONT', prenom: 'Paul', civilite: 'M.', manques: [], emails: ['paul.dupont@exemple.test'] };
const AUCUNE: AgoConnues = { portee: 'copropriete', libelle: '10 rue _TEST AGO', derniere: null, prochaine: null };
const CONNUE: AgoConnues = { portee: 'copropriete', libelle: '10 rue _TEST AGO', derniere: { date: '2026-06-12', source: '10 rue _TEST AGO (bien 437)' },
  prochaine: { date: '2030-06-10' } };

const calmer = async () => { for (let i = 0; i < 3; i++) await act(async () => { for (let k = 0; k < 10; k++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 3)); }); };
const clic = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await calmer(); };
const m = (sel: string) => document.querySelector(`[data-modale-complement] ${sel}`) as HTMLElement | null;
const casesAgo = () => [...document.querySelectorAll('[data-modale-complement] [data-demander^="ago-"]')]
  .map((c) => [(c as HTMLInputElement).dataset.demander, (c as HTMLInputElement).checked]);
const rendre = async (manquesBien: string[], ago: AgoConnues | null) => {
  const envois: ResultatModale[] = [];
  await act(async () => {
    root.render(createElement(ModaleComplement, { objet: 'les modifications', bloquants: [], manquesBien, proposees: ['agoDerniere', 'agoProchaine'], ago,
      proprietaires: [PROPRIETAIRE], disponible: true, motifIndisponible: null, copieA: null, enCours: false, famille: 'logement',
      onAnnuler: () => {}, onValider: (r: ResultatModale) => { envois.push(r); } }));
  });
  await calmer();
  return envois;
};

describe('🔴🔴 le bloc AGO de la modale : deux cases, l’en-tête des AGO connues de la copropriété', () => {
  it('la dernière AGO manque, rien n’est connu : cochée d’office (et à remplir ici) ; la prochaine (si elle est connue) se coche à la main ; les deux partent', async () => {
    const envois = await rendre(['etage', 'agoDerniere'], AUCUNE);
    expect(m('[data-ago-derniere-connue]')?.textContent).toBe('Dernière AGO connue pour la copropriété : aucune connue');
    expect(m('[data-ago-prochaine-connue]')?.textContent).toBe('Prochaine AGO connue : aucune connue');
    expect(casesAgo()).toEqual([['ago-agoDerniere', true], ['ago-agoProchaine', false]]);
    expect(m('[data-ago-case="agoProchaine"]')?.textContent).toContain('Prochaine AGO (si elle est connue) — à demander au propriétaire');
    expect(m('[data-ago-case="agoDerniere"] [data-champ="agoDerniere"] input')).not.toBeNull();
    expect(m('[data-ago-case="agoProchaine"] [data-champ]')).toBeNull();
    // le résumé ne dit que ce qui MANQUE
    expect(m('[data-resume-manques]')?.textContent).toContain('Assemblée générale (AGO) : dernière AGO');
    expect(m('[data-resume-manques]')?.textContent).not.toContain('prochaine');
    // les DEUX cochées ensemble
    await clic(m('[data-demander="ago-agoProchaine"]')!);
    expect(casesAgo()).toEqual([['ago-agoDerniere', true], ['ago-agoProchaine', true]]);
    await clic(m('[data-complement-envoyer]')!);
    expect(envois).toHaveLength(1);
    expect(envois[0]!.envoi?.champs).toEqual(expect.arrayContaining(['agoDerniere', 'agoProchaine']));
  });

  it('la dernière AGO est connue de la copropriété (saisie sur un autre bien) : l’en-tête le dit ; rien n’est coché, rien à remplir ; les deux se cochent', async () => {
    const envois = await rendre(['etage'], CONNUE);
    expect(m('[data-ago-derniere-connue]')?.textContent).toBe('Dernière AGO connue pour la copropriété : 12/06/2026 (saisie depuis : 10 rue _TEST AGO (bien 437))');
    expect(m('[data-ago-prochaine-connue]')?.textContent).toBe('Prochaine AGO connue : 10/06/2030');
    expect(casesAgo()).toEqual([['ago-agoDerniere', false], ['ago-agoProchaine', false]]);
    expect(m('[data-bloc-bien="ago"] [data-champ]')).toBeNull();
    expect(m('[data-resume-manques]')?.textContent).not.toContain('AGO');
    await clic(m('[data-demander="ago-agoDerniere"]')!);
    await clic(m('[data-demander="ago-agoProchaine"]')!);
    await clic(m('[data-complement-envoyer]')!);
    expect(envois[0]!.envoi?.champs).toEqual(expect.arrayContaining(['etage', 'agoDerniere', 'agoProchaine']));
  });

  it('décochées : aucune AGO ne part ; sans dates connues lues (`null`), le bloc est là, sans en-tête', async () => {
    const envois = await rendre(['etage'], null);
    expect(m('[data-ago-connues]')).toBeNull();
    expect(casesAgo()).toEqual([['ago-agoDerniere', false], ['ago-agoProchaine', false]]);
    await clic(m('[data-complement-envoyer]')!);
    expect(envois[0]!.envoi?.champs).toEqual(['etage']);
  });
});
