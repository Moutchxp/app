// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
import { Annuaire } from './Annuaire';

/**
 * 🔴🔴 Arno (16/12/2026) — réponse 1 au lot ecd5b9f2 : « Fiche propriétaire : on garde la décision du 21/10 (une annexe détachée reste une carte de
 * bien à part entière dans « Biens en gestion »), MAIS sa carte doit s'intituler « Annexe · <type> » (Cave, Parking, Box, Garage, Cellier) et ne jamais être
 * présentée ni comptée comme un logement […]. Pas de nouvelle rubrique séparée côté propriétaire. »
 * Le vrai composant `Annuaire` (fiche propriétaire, la même en Gestion et en Location), routes simulées : rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const reponse = (d: unknown) => new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } });
const bien = (id: number, o: Record<string, unknown>) => ({
  id, numero: String(id), adresse: '12 Rue De L’Abreuvoir', commune: 'COURBEVOIE', codePostal: '92400', nature: null, typeBien: null,
  surfaceM2: null, debut: null, fin: null, locataire: null, locataireId: null, locataireDepuis: null, mails: 0, dernierEchange: null,
  evenementsOuverts: 0, driveDossierId: null, categorie: null, nombrePieces: null, etageSaisi: null, annexeDe: null, annexes: [], porte: null,
  numLotCopro: null, detachee: false, detacheeLe: null, titulaireId: 49, nomAnnexe: null, ...o,
});
const DU_LOGEMENT = { id: 10, adresse: '12 Rue De L’Abreuvoir', categorie: 'logement' };
const LOGEMENT = bien(10, { categorie: 'logement', nombrePieces: 3, annexes: ['parking'] });
const PARKING_RANGE = bien(12, { categorie: 'parking', annexeDe: DU_LOGEMENT, porte: '119' });
const CAVE_DETACHEE = bien(11, { categorie: 'cave', annexeDe: DU_LOGEMENT, detachee: true, detacheeLe: '2026-12-16 11:00:00+01', porte: '191', etageSaisi: '-1' });
const GARAGE_IMPORT = bien(20, { adresse: '3 rue des Garages', nature: 'Garage', typeBien: 'Garage' });
const CELLIER = bien(21, { categorie: 'autre', nomAnnexe: 'Cellier', annexeDe: DU_LOGEMENT, detachee: true });
const BOX = bien(22, { categorie: 'box', adresse: '5 allée des Box' });

let biens: unknown[];
let hote: HTMLDivElement; let racine: Root;
beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.method ?? 'GET').toBe('GET'); // LECTURE SEULE
    if (String(url).includes('/api/admin/gestion/annuaire?proprietaire=')) {
      return reponse({ etat: 'ok', data: { id: 49, cle: 'P49', nom: 'PROPRIETAIRE Essai', civilite: null, adresse: null, commune: null, codePostal: null,
        relationDepuis: null, absent: false, contacts: [], driveDossierId: null, lots: [], personnes: [], modifiable: false, suppressionDisponible: false, biens } });
    }
    return reponse({ etat: 'inconnu' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 30; i += 1) await Promise.resolve(); }); };
const monter = async () => {
  await act(async () => { racine.render(createElement(Annuaire as never, { fiche: { sorte: 'proprietaire', id: 49 }, onFiche: () => {}, onRetour: () => {} })); });
  await calmer();
};
const cartes = () => [...hote.querySelectorAll('section[aria-labelledby="ann-biens"] li.ann-carte')] as HTMLElement[];
const carte = (id: number) => cartes().find((c) => c.querySelector('.ann-carte-ref')?.textContent === `Réf. Wippimmo ${id}`) as HTMLElement;
const titre = (id: number) => carte(id)?.querySelector('.ann-carte-titre')?.textContent;
const etiquettes = (id: number) => [...carte(id).querySelectorAll('.ann-carte-sous .ann-etiq')].map((e) => e.textContent);

describe('la fiche propriétaire : une annexe reste une carte de bien, intitulée « Annexe · <type> »', () => {
  it('une annexe DÉTACHÉE : carte à part entière dans « Biens en gestion », COMPTÉE comme un bien, titre « Annexe · Cave », l’adresse dessous', async () => {
    biens = [LOGEMENT, PARKING_RANGE, CAVE_DETACHEE];
    await monter();
    // la décision du 21/10 gardée : le logement et la cave détachée (le parking, rattaché, est une case du logement)
    expect(hote.querySelector('#ann-biens .gst-compte')?.textContent).toBe('2');
    expect(titre(11)).toBe('Annexe · Cave');
    expect(carte(11).querySelector('[data-adresse-annexe]')?.textContent).toBe('12 Rue De L’Abreuvoir, COURBEVOIE');
    expect(carte(11).getAttribute('data-carte-bien-annexe')).toBe('11');
    expect(carte(11).querySelector('[data-cartouche-detachee]')).not.toBeNull(); // le cartouche 🔗 « Annexe détachée du logement … » reste
    // le logement garde son adresse en titre, son type « Logement » et son compteur
    expect(titre(10)).toBe('12 Rue De L’Abreuvoir, COURBEVOIE');
    expect(etiquettes(10)).toContain('Logement');
    expect(carte(10).querySelector('[data-compteur-annexes]')?.textContent).toBe('Logement · 1 annexe');
  });

  it('jamais présentée comme un logement : ni étiquette « Logement », ni compteur de logement, ni type redit en étiquette', async () => {
    biens = [LOGEMENT, CAVE_DETACHEE, GARAGE_IMPORT, CELLIER, BOX];
    await monter();
    for (const id of [11, 20, 21, 22]) {
      expect(etiquettes(id)).not.toContain('Logement');
      expect(carte(id).querySelector('[data-compteur-annexes]')).toBeNull();
    }
    expect(etiquettes(11)).not.toContain('Cave');
    expect(etiquettes(20)).not.toContain('Garage');
  });

  it('chaque type : Cave, Parking, Box, Garage (nature de l’import), Cellier (une annexe « Autre » nommée)', async () => {
    biens = [LOGEMENT, CAVE_DETACHEE, GARAGE_IMPORT, CELLIER, BOX, bien(23, { categorie: 'parking', adresse: '9 rue des Parkings' })];
    await monter();
    expect([11, 20, 21, 22, 23].map(titre)).toEqual(['Annexe · Cave', 'Annexe · Garage', 'Annexe · Cellier', 'Annexe · Box', 'Annexe · Parking']);
    expect(carte(20).querySelector('[data-adresse-annexe]')?.textContent).toBe('3 rue des Garages, COURBEVOIE');
  });

  it('une annexe détachée MAL CLASSÉE (catégorie « logement ») : « Annexe », sans étiquette « Logement » ; un vrai logement garde la sienne', async () => {
    biens = [LOGEMENT, bien(30, { categorie: 'logement', annexeDe: DU_LOGEMENT, detachee: true, nombrePieces: 1 })];
    await monter();
    expect(titre(30)).toBe('Annexe');
    expect(etiquettes(30)).toEqual(['1 pièce']);
    expect(etiquettes(10)).toContain('Logement');
  });

  it('pas de nouvelle rubrique côté propriétaire : les annexes restent dans « Biens en gestion »', async () => {
    biens = [LOGEMENT, CAVE_DETACHEE, GARAGE_IMPORT];
    await monter();
    expect(hote.querySelector('[data-annexes-locataire]')).toBeNull();
    expect([...hote.querySelectorAll('.ann-bloc-titre')].map((x) => x.textContent?.replace(/\s*\d+$/, '').trim()).filter((t) => /annexe/i.test(t ?? ''))).toEqual([]);
    expect(cartes().map((c) => c.getAttribute('data-carte-bien-annexe'))).toEqual([null, '11', '20']);
  });
});
