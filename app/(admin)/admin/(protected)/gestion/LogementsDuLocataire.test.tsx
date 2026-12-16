// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { Annuaire } from './Annuaire';

/**
 * 🔴🔴 Arno (16/12/2026, 11h50) — « Il n'y a qu'un seul bien principal avec 2 annexes et le système affiche 3 cadres de logements alors qu'il n'y en a qu'un
 * seul avec ses annexes. […] si on détache des annexes du logement principal, ces lots doivent faire partie d'une catégorie Annexe et non Logement. »
 * La fiche locataire (le vrai composant `Annuaire`, la même en Gestion et en Location), routes simulées : rien ne part, rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const occ = (lotId: number, o: Record<string, unknown> = {}) => ({
  lotId, numero: `app-${lotId}`, adresse: '12 Rue De L’Abreuvoir', commune: 'Courbevoie', codePostal: '92400', nature: null, typeBien: null, immeuble: null,
  surfaceM2: null, entree: '2026-12-15', sortie: null, encours: true, horsGestion: false, proprietaireId: 9, proprietaireNom: 'DAKIK Imad & Dunia',
  mails: 0, dernierEchange: null, driveDossierId: null, categorie: 'logement', annexeDe: null, detachee: false, ...o,
});
// l'ordre du serveur (occupation la plus récente d'abord) : le parking, la cave, puis le logement — comme pour le locataire 549
const PARKING = occ(27, { categorie: 'parking', annexeDe: 25 });
const CAVE = occ(26, { categorie: 'cave', annexeDe: 25 });
const LOGEMENT = occ(25);
const fiche = (logements: unknown[]) => ({ id: 549, nom: 'LOCATAIRE Essai', adresse: null, commune: null, codePostal: null, cle: 'L549', absent: false, contacts: [],
  occupations: [], logements, personnes: [], modifiable: false, suppressionDisponible: false });
const ANNEXES_DU_25 = { lotId: 25, typeLot: 'Logement', detachee: false, candidats: null, principal: null, annexes: [
  { id: 26, categorie: 'cave', etage: '-1', nature: null, typeBien: null, porte: '191', numLotCopro: '2390', adresse: null, commune: null },
  { id: 27, categorie: 'parking', etage: '-2', nature: null, typeBien: null, porte: '119', numLotCopro: '2447', adresse: null, commune: null }] };

let hote: HTMLDivElement; let racine: Root; let ficheServie: unknown;
const reponse = (d: unknown) => new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } });
beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.method ?? 'GET').toBe('GET'); // LECTURE SEULE
    const u = String(url);
    if (u.includes('/api/admin/gestion/annuaire?locataire=')) return reponse({ etat: 'ok', data: ficheServie });
    if (u.includes('/api/admin/gestion/annexes?lot=25')) return reponse({ etat: 'ok', data: ANNEXES_DU_25 });
    return reponse({ etat: 'inconnu' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); vi.unstubAllGlobals(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); }); };
async function monter(logements: unknown[]): Promise<void> {
  ficheServie = fiche(logements);
  await act(async () => {
    racine.render(createElement(Annuaire as never, { fiche: { sorte: 'locataire', id: 549 }, onFiche: () => {}, onRetour: () => {}, maintenant: new Date('2026-12-16T11:00:00Z') }));
  });
  await calmer();
}
const $ = (s: string) => hote.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...hote.querySelectorAll(s)] as HTMLElement[];
const titre = (id: string) => $(`#${id}`)?.textContent?.replace(/\s+/g, ' ').trim();

describe('la fiche locataire : un logement + ses annexes = UN cadre', () => {
  it('le cas du 549 : trois occupations (logement, cave, parking) → « Son logement 1 », UN cadre, « Logement · 2 annexes » avec ses cases ; aucune rubrique « annexes »', async () => {
    await monter([PARKING, CAVE, LOGEMENT]);
    expect(titre('ann-log')).toBe('Son logement 1');
    expect($$('[data-carte-logement]').map((x) => x.getAttribute('data-carte-logement'))).toEqual(['25']);
    expect($$('[data-carte-annexe]')).toHaveLength(0);
    expect($('[data-annexes-locataire]')).toBeNull();
    const carte = $('[data-carte-logement="25"]')!;
    expect(carte.querySelector('[data-compteur-annexes]')?.textContent).toBe('Logement · 2 annexes');
    expect(carte.querySelector('.ann-carte-titre')?.textContent).toBe('12 Rue De L’Abreuvoir, Courbevoie');
    // la catégorie, enfin lue : l'étiquette « Logement »
    expect([...carte.querySelectorAll('.ann-carte-sous .ann-etiq')].map((x) => x.textContent)).toContain('Logement');
  });

  it('une annexe DÉTACHÉE : « Son annexe 1 », cadre « Annexe · Cave » (l’adresse dessous) ; le parking reste dans le cadre du logement', async () => {
    await monter([PARKING, { ...CAVE, detachee: true }, LOGEMENT]);
    expect(titre('ann-log')).toBe('Son logement 1');
    expect(titre('ann-ann')).toBe('Son annexe 1');
    const a = $('[data-carte-annexe="26"]')!;
    expect(a.closest('[data-annexes-locataire]')).not.toBeNull();
    expect(a.querySelector('[data-titre-annexe]')?.textContent).toBe('Annexe · Cave');
    expect(a.querySelector('[data-adresse-annexe]')?.textContent).toBe('12 Rue De L’Abreuvoir, Courbevoie');
    // le type n'est pas redit en étiquette
    expect([...a.querySelectorAll('.ann-etiq')].map((x) => x.textContent)).not.toContain('Cave');
    expect($$('[data-carte-annexe]')).toHaveLength(1);
    expect($('[data-carte-annexe="27"]')).toBeNull();
  });

  it('une annexe louée SEULE (un garage de l’import) et un logement : « Son logement 1 » + « Son annexe 1 — Annexe · Garage »', async () => {
    await monter([occ(162, { categorie: null, nature: 'Garage', typeBien: null }), occ(163, { categorie: null, nature: 'Appartement', typeBien: 'Type 2' })]);
    expect(titre('ann-log')).toBe('Son logement 1');
    expect(titre('ann-ann')).toBe('Son annexe 1');
    expect($('[data-carte-annexe="162"] [data-titre-annexe]')?.textContent).toBe('Annexe · Garage');
    expect($$('[data-carte-logement]').map((x) => x.getAttribute('data-carte-logement'))).toEqual(['163']);
  });

  it('seulement une annexe (un parking) : « Son logement 0 », la phrase dit pourquoi ; « Son annexe 1 »', async () => {
    await monter([occ(351, { categorie: null, nature: 'Parking' })]);
    expect(titre('ann-log')).toBe('Son logement 0');
    expect($('[data-logements-locataire]')?.textContent).toContain('Aucun logement en cours : cette personne loue seulement une ou des annexes (ci-dessous).');
    expect($('[data-carte-annexe="351"] [data-titre-annexe]')?.textContent).toBe('Annexe · Parking');
  });

  it('les compteurs : deux logements et leurs annexes → « Ses logements 2 » ; un bail passé : « Logements précédents » et « Annexes précédentes » à part', async () => {
    const passe = (o: ReturnType<typeof occ>) => ({ ...o, sortie: '2025-06-30', encours: false, entree: '2020-01-01' });
    await monter([PARKING, CAVE, LOGEMENT, occ(40), occ(41, { categorie: 'cave', annexeDe: 40 }), passe(occ(50)), passe(occ(51, { categorie: 'parking' }))]);
    expect(titre('ann-log')).toBe('Ses logements 2');
    expect($$('[data-carte-logement]').filter((x) => !x.classList.contains('ann-carte--ancien')).map((x) => x.getAttribute('data-carte-logement'))).toEqual(['25', '40']);
    expect(titre('ann-log-p')).toBe('Logements précédents 1');
    expect(titre('ann-ann-p')).toBe('Annexes précédentes 1');
    expect($('[data-annexes-precedentes] [data-titre-annexe]')?.textContent).toBe('Annexe · Parking');
  });

  it('aucune fonction retirée : le cadre d’une annexe garde « Historique », « Fiche du propriétaire », le dossier Drive du lot et la référence ; le logement garde ses cases (« Détacher »)', async () => {
    await monter([{ ...CAVE, detachee: true }, LOGEMENT]);
    const a = $('[data-carte-annexe="26"]')!;
    const boutons = [...a.querySelectorAll('button, a')].map((x) => x.textContent?.trim());
    expect(boutons).toContain('Historique');
    expect(boutons).toContain('Fiche du propriétaire →');
    expect(a.textContent).toContain('dossier Drive non construit');
    expect(a.textContent).toContain('app-26');
    expect($('[data-carte-logement="25"] [data-annexes-logement]')).not.toBeNull();
  });
});

describe('le câblage', () => {
  it('le lot des échanges et d’« Ajouter un occupant » : le LOGEMENT, jamais une annexe s’il en a un', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/gestion/Annuaire.tsx', 'utf8');
    expect(src).toContain('const logementDesMails = enCoursR.logements[0] ?? enCours[0] ?? null;');
    expect(src).toContain('const lotDuFoyer = enCoursR.logements[0] ?? enCours[0] ?? null;');
    expect(src).toContain('onCreer: (champs) => onCreer(\'locataire\', [lotDuFoyer?.lotId ?? null]');
  });
  it('l’encart de la boîte compte des logements (locataire) et ne compte plus les annexes rattachées (propriétaire)', () => {
    const repo = readFileSync('app/lib/gestion/annuaireRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(repo).toContain('WHERE o.locataire_id = lc.id AND NOT ${annexeOccupee})');
    expect(repo).toContain('WHERE lo.proprietaire_id = pr.id AND NOT ${annexeRattachee}) AS nb');
  });
});
