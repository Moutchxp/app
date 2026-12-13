// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { validerSansEnvoyer } from './modaleComplementEssai';
import { CreationBien } from './CreationBien';
import { choisirAdresseBan } from './choisirAdresseEssai';
import { remplirMandatGestion } from './mandatGestionEssai';
import { aujourdhuiParis } from '../../../../lib/location/reglagesDpe';
import {
  MANQUE_DATE_MANDAT_GESTION, MANQUE_NUMERO_MANDAT_GESTION, manquesMandatGestion, MOTIF_DATE_MANDAT_GESTION_FUTURE, refusMandatGestion,
} from '../../../../lib/location/mandatBien';
import { EXPLICATION_DATE_MANDAT_OCCUPE } from '../../../../lib/location/rentreOccupe';

/**
 * 🔴🔴 Arno (13/12/2026) — « Supprimer le bloc "Date du mandat de gestion" sous "Oui, loué" : il est en doublon, on a déjà la date de signature du mandat
 * de gestion juste au-dessus. Jamais de double saisie ! » ; « [Mandat de gestion : N° de mandat et Date de signature] ces 2 champs doivent être
 * obligatoires et pas facultatifs. » Les VRAIS composants ; routes simulées : rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
let container: HTMLDivElement; let root: Root; let posts: Record<string, unknown>[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  posts = [];
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok({ logementId: 9 }); }
    const u = String(url);
    if (u.includes('cartesProprietaires=')) return ok([{ id: 1, nom: 'DUPONT Paul', telephone: null, email: null, biens: [] }]);
    if (u.includes('rentreOccupeDisponible')) return ok(true);
    return ok(null);
  }) as unknown as typeof fetch;
  Object.defineProperty(window, 'location', { value: { href: '', assign: vi.fn() }, writable: true, configurable: true });
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const clic = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await calmer(); };
const statut = (mot: 'En gestion' | 'Location seule') => [...container.querySelectorAll('[data-question-gestion="bien"] .loc-oui-non button')].find((b) => b.textContent?.replace('✓ ', '') === mot)!;
const barre = () => container.querySelector('[data-collant] .loc-manques')?.textContent ?? '';
const ligne = () => container.querySelector('[data-mandat-ligne="gestion"]') as HTMLElement;
const soumettre = async () => {
  await act(async () => { (container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement).click(); }); await validerSansEnvoyer();
  await calmer();
};
/** Un parking nu, le reste du socle rempli. */
const bien = async () => {
  await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [1] })); }); await calmer(); await calmer();
  await clic(container.querySelector('[data-famille="parking"]')!);
  await clic(container.querySelectorAll('[aria-label="Type de parking"] button')[0]);
  await choisirAdresseBan(container.querySelector('.cab-enveloppe input') as HTMLInputElement, '3 rue du Port');
  await clic([...container.querySelectorAll('[data-copropriete] button')].find((b) => b.textContent?.replace('✓ ', '') === 'Non')!);
};

describe('🔴🔴 la règle (l’écran et le serveur la lisent tous deux)', () => {
  it('le N° (non vide sans les espaces) et la date de signature (valide, jamais dans le futur)', () => {
    expect(manquesMandatGestion(null, '2026-12-13')).toEqual({ mandatNumero: MANQUE_NUMERO_MANDAT_GESTION, mandatDate: MANQUE_DATE_MANDAT_GESTION });
    expect(manquesMandatGestion({ numero: '   ', signeLe: '2026-12-13' }, '2026-12-13')).toEqual({ mandatNumero: MANQUE_NUMERO_MANDAT_GESTION });
    expect(manquesMandatGestion({ numero: 'MG 41', signeLe: '13/12/2026' }, '2026-12-13')).toEqual({ mandatDate: MANQUE_DATE_MANDAT_GESTION });
    expect(manquesMandatGestion({ numero: 'MG 41', signeLe: '2026-12-14' }, '2026-12-13')).toEqual({ mandatDate: MOTIF_DATE_MANDAT_GESTION_FUTURE });
    expect(manquesMandatGestion({ numero: 'MG 41', signeLe: '2026-12-13' }, '2026-12-13')).toEqual({});
    expect(refusMandatGestion({ numero: 'MG 41', signeLe: '' }, '2026-12-13')).toBe(MANQUE_DATE_MANDAT_GESTION);
  });
});

describe('🔴🔴 « Nouveau bien » : le mandat de gestion obligatoire, une seule date', () => {
  it('« En gestion » : plus de « (facultatif) », le N° et la date de signature marqués d’un astérisque rouge, la date jamais au-delà d’aujourd’hui', async () => {
    await bien();
    await clic(statut('En gestion'));
    expect(ligne().querySelector('legend')?.textContent).toBe('Mandat de gestion');
    const etiquettes = [...ligne().querySelectorAll('fieldset.lmd-champs:not(.lmd-taux) label')];
    expect(etiquettes.map((l) => l.querySelector('.loc-oblig')?.textContent)).toEqual(['*', '*']);
    expect((ligne().querySelector('[data-mandat-date="gestion"]') as HTMLInputElement).max).toBe(aujourdhuiParis());
    // « Location seule » : le mandat de transaction locative, facultatif, inchangé
    await clic(statut('Location seule'));
    expect(container.querySelector('[data-mandat-ligne="transaction"] legend')?.textContent).toBe('Mandat de transaction locative (facultatif)');
    expect(barre()).not.toMatch(/Mandat de gestion/);
  });

  it('vides : dans « Reste à renseigner », rien n’est envoyé ; remplis : envoyés', async () => {
    await bien();
    await clic(statut('En gestion'));
    await clic(container.querySelector('[data-rentre-occupe-choix="non"]')!);
    expect(barre()).toContain(MANQUE_NUMERO_MANDAT_GESTION.replace(/\.$/, ''));
    expect(barre()).toContain(MANQUE_DATE_MANDAT_GESTION.replace(/\.$/, ''));
    await soumettre();
    expect(posts).toHaveLength(0);
    await remplirMandatGestion(container, 'MG 2026-041', '2026-11-02');
    expect(barre()).toBe('Tout l’obligatoire est renseigné.');
    await soumettre();
    expect(posts[0]).toMatchObject({ action: 'creer-bien', enGestion: true, mandat: { sorte: 'gestion', numero: 'MG 2026-041', signeLe: '2026-11-02' } });
  });

  it('une date dans le futur : refusée (« Reste à renseigner » le dit)', async () => {
    await bien();
    await clic(statut('En gestion'));
    await remplirMandatGestion(container, 'MG 41', '2999-01-01');
    expect(barre()).toContain(MOTIF_DATE_MANDAT_GESTION_FUTURE.replace(/\.$/, ''));
  });

  it('« Oui, loué » : plus de bloc « Date du mandat de gestion » ; l’explication passe sous la date de signature ; la date envoyée est la sienne', async () => {
    await bien();
    await clic(statut('En gestion'));
    await clic(container.querySelector('[data-rentre-occupe-choix="oui"]')!);
    expect(container.querySelector('[data-date-mandat-occupe]')).toBeNull();
    expect(container.querySelector('[data-rentre-occupe-oui]')).toBeNull();
    expect(ligne().querySelectorAll('input[type="date"]')).toHaveLength(1);
    // rien n'est plus pré-rempli au jour : la date se saisit
    expect((ligne().querySelector('[data-mandat-date="gestion"]') as HTMLInputElement).value).toBe('');
    const explication = ligne().querySelector('[data-mandat-explication-date]');
    expect(explication?.textContent).toBe(EXPLICATION_DATE_MANDAT_OCCUPE);
    expect(ligne().querySelector('[data-mandat-date="gestion"]')!.compareDocumentPosition(explication!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await remplirMandatGestion(container, 'MG 41', '2026-10-15');
    await soumettre();
    expect(posts[0]).toMatchObject({ entreOccupe: true, dateMandat: '2026-10-15', mandat: { sorte: 'gestion', numero: 'MG 41', signeLe: '2026-10-15' } });
    // « Non, vide » : l'explication (propre au bien loué) n'y est pas
    act(() => { root.unmount(); }); root = createRoot(container); posts = [];
    await bien();
    await clic(statut('En gestion'));
    await clic(container.querySelector('[data-rentre-occupe-choix="non"]')!);
    expect(ligne().querySelector('[data-mandat-explication-date]')).toBeNull();
  });
});

describe('🔴🔴 le serveur : même règle, à la création et dans « Modifier »', () => {
  const norme = (f: string) => readFileSync(f, 'utf8').replace(/\s+/g, ' ');
  it('création depuis l’écran : refus si un bien en gestion n’a pas son mandat complet ; la date d’un bien loué est la date de signature', () => {
    const repo = norme('app/lib/location/creationBienRepo.ts');
    expect(repo).toContain("if (exigeMandat && v.enGestion) { const rm = refusMandatGestion(mandatChoisi, jourParis); if (rm !== null) return { etat: 'refus', motif: rm }; }");
    expect(repo).toContain('dateMandat: exigeMandat ? mandatChoisi?.signeLe ?? null : s.dateMandat');
    expect(repo.match(/exigerTauxGestion: true, exigerMandat: true/g)).toHaveLength(3);
  });
  it('« Modifier » : au passage en gestion et quand le mandat de gestion du bien est modifié ; sinon un bien sans N° ni date n’est pas bloqué', () => {
    const repo = norme('app/lib/location/ficheBienEntiereRepo.ts');
    expect(repo).toContain("if (s.statut !== null && s.statut.vers === 'en_gestion') { const rm = refusMandatGestion(s.statut.mandat, jourParis);");
    expect(repo).toContain("if (mandatBienEnvoye !== null && mandatBienEnvoye.sorte === 'gestion') { const rm = refusMandatGestion(mandatBienEnvoye, jourParis);");
  });
});
