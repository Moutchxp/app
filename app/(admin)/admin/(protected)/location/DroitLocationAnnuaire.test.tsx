// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { readFileSync } from 'node:fs';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), usePathname: () => '/admin/gestion' }));
import { Annuaire } from '../gestion/Annuaire';
import { ContexteDroitLocation } from './EnvoiAdhocMonga';

/**
 * 🔴🔴 Arno (15/12/2026, 23h52) — « un compte Gestion sans le droit Location reçoit deux refus d'accès en ouvrant une fiche (EnvoiAdhocMonga). Ne plus faire
 * cet appel quand le droit manque, sans retirer le lien pour les comptes qui ont le droit. »
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const reponse = (d: unknown) => new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } });
const bien = (id: number) => ({ id, numero: String(400 + id), adresse: `${id} rue Fictive`, commune: 'Puteaux', codePostal: '92800', nature: 'Appartement', typeBien: 'T2',
  surfaceM2: null, debut: '2024-01-01', fin: null, locataire: 'FICTIF Léa', locataireId: 80 + id, locataireDepuis: '2024-02-01', mails: 0, dernierEchange: null,
  evenementsOuverts: 0, driveDossierId: null });
let container: HTMLDivElement; let root: Root; let lus: string[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); lus = [];
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const u = String(url);
    lus.push(u);
    if (u.includes('/api/admin/gestion/annuaire?proprietaire=')) {
      return reponse({ etat: 'ok', data: { id: 9, cle: 'P9', nom: 'MARTIN Paul', civilite: 'M.', adresse: null, commune: null, codePostal: null, relationDepuis: null, absent: false,
        contacts: [], driveDossierId: null, lots: [], personnes: [], modifiable: false, suppressionDisponible: false, biens: [bien(1), bien(2)] } });
    }
    if (u.includes('/api/admin/location/nouvelle-location?lots=')) return reponse({ etat: 'ok', data: { 1: { bailId: 701, entree: '2024-02-01', dernierEnvoi: null } } });
    return reponse({ etat: 'inconnu' });
  }));
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); document.body.innerHTML = ''; vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); await act(async () => { await new Promise((r) => setTimeout(r, 300)); }); };
const monter = async (droit: boolean | undefined) => {
  const annuaire = createElement(Annuaire as never, { fiche: { sorte: 'proprietaire', id: 9 }, onFiche: () => {}, onRetour: () => {} });
  await act(async () => { root.render(droit === undefined ? annuaire : createElement(ContexteDroitLocation.Provider, { value: droit }, annuaire)); });
  await calmer();
};

describe('la lecture des baux en cours (le lien « Envoyer à ADHOC & MONGA »), selon le droit Location', () => {
  it('🔴 SANS le droit Location : aucune lecture (plus de 403), aucun lien', async () => {
    await monter(false);
    expect(lus.filter((u) => u.includes('nouvelle-location'))).toEqual([]);
    expect(container.querySelector('[data-ouvrir-envoi]')).toBeNull();
    expect(container.textContent).toContain('Réf. Wippimmo 401'); // la fiche, elle, est là
  });
  it('🔴 AVEC le droit : la lecture et le lien, comme avant', async () => {
    await monter(true);
    expect(lus.filter((u) => u.includes('nouvelle-location?lots='))).toEqual(['/api/admin/location/nouvelle-location?lots=1,2']);
    expect(container.querySelector('[data-ouvrir-envoi]')?.textContent).toBe('Envoyer à ADHOC & MONGA');
  });
  it('hors de la Gestion (aucun droit posé : les pages de la Location, gardées par ce droit) : comme avant', async () => {
    await monter(undefined);
    expect(lus.filter((u) => u.includes('nouvelle-location?lots=')).length).toBe(1);
    expect(container.querySelector('[data-ouvrir-envoi]')).not.toBeNull();
  });
  it('la Gestion pose le droit de la session autour de son annuaire', () => {
    const vue = readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8');
    const debut = vue.indexOf("ecran === 'annuaire' ? (");
    const bloc = vue.slice(debut, vue.indexOf("ecran === 'boite' ? (", debut));
    expect(bloc).toContain('<ContexteDroitLocation.Provider value={location}>');
    expect(bloc.indexOf('<ContexteDroitLocation.Provider')).toBeLessThan(bloc.indexOf('<Annuaire'));
    expect(bloc).toContain('</ContexteDroitLocation.Provider>');
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/page.tsx', 'utf8')).toContain('location={session?.perms.location === true}');
  });
});
