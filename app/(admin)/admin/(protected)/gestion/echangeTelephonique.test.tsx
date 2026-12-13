// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { FriseAvancement } from './FriseAvancement';
import { cartesDeLaGrille } from './GrilleCartes';
import { oublierLesVisites } from './visiteEvenement';
import {
  REPERES, TYPES_AJOUTABLES, TYPES_INFORMATION, TYPES_RESERVOIR, estRepere, informationsDuReservoir, motEtape, rangEtape, type TypeEtape,
} from '../../../../lib/gestion/mongaEtape';
import { NATURES_POINT, familleDe } from '../../../../lib/gestion/correctionEtape';
import { TYPES_HORS_CARTE } from '../../../../lib/gestion/derniereEtapeSql';

/**
 * ══ 🔴🔴 LE POINT D'INFORMATION « ÉCHANGE TÉLÉPHONIQUE » (Arno, 13/12/2026, migration 557) ══════════════════════════════════════════════════
 * « ajouter dans les choix affectables au point d'information que l'on peut ajouter à une frise d'événement le choix "Échange téléphonique".
 * Ajouter aussi la case correspondante dans la ligne de choix [rangée de cases Note / Facture / Contact injoignable]. »
 * Épreuves : présent dans la liste « Type » et dans la rangée de cases, juste après « Contact injoignable » ; il s'enregistre (le corps envoyé)
 * et s'affiche (le point, sa fenêtre « Échange téléphonique · JJ/MM/AAAA ») ; les autres types sont inchangés. Routes simulées, « _TEST ».
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;
const element = (id: number, type: string, texte: string) => ({
  id, reference: null, type, survenuLe: '2026-12-13 10:15:00', heureConnue: true, jourConnu: true, heureFin: null, numero: null, rang: null,
  montantCents: null, texte, auteur: null, source: 'manuelle', certitude: 'fiable', statut: 'vif', messageId: null, aEuUnMail: false,
  filId: null, pieceNom: null, creeParLibelle: 'essai@exemple.test', creeLe: '2026-12-13 10:16:00', titre: null, rangDevis: null, rangPose: id, poseChoisie: false,
});
const INFORMATIONS_AVANT: readonly TypeEtape[] = ['note', 'facture', 'contact_injoignable'];

let hote: HTMLDivElement;
let racine: Root;
let envois: { url: string; corps: Record<string, unknown> }[];
beforeEach(() => {
  oublierLesVisites();
  hote = document.createElement('div'); hote.className = 'svv-adm-root'; document.body.appendChild(hote); racine = createRoot(hote);
  Element.prototype.scrollIntoView = vi.fn();
  envois = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    const m = (init?.method ?? 'GET').toUpperCase();
    if (m === 'POST' && u.endsWith('/visite')) return json({ etat: 'sans_schema' });
    if (m !== 'GET') { envois.push({ url: u, corps: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> }); return json({ etat: 'ok', message: 'Étape ajoutée.' }); }
    if (u.includes('/frise')) {
      return json({ etat: 'ok', ouvert: true, ouvertLe: '2026-12-10T17:56:37+01:00', correction: true, evenementReference: 'GES-2026-000070',
        etapes: [element(301, 'echange_telephonique', '_TEST appel du locataire : il sera là jeudi.'), element(302, 'note', '_TEST note ordinaire.')] });
    }
    return json({ etat: 'ok' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async () => { await act(async () => { racine.render(createElement(FriseAvancement, { evenementId: 70 })); }); await attendre(); };
const q = (s: string) => hote.querySelector(s) as HTMLElement | null;
const clic = async (el: Element | null | undefined) => { await act(async () => { (el as HTMLElement).click(); }); await attendre(); };
const ouvrirLaRangeeDesPoints = async () => {
  await clic(q('.fav-carre--plus'));
  await clic([...hote.querySelectorAll('.fav-reservoir .fav-bascule-b')].find((b) => b.textContent?.includes('Simple information')));
};
const cases = () => [...hote.querySelectorAll('[data-grille-cartes="ajout"] [data-carte-grille]')] as HTMLButtonElement[];

describe('🔴🔴 la liste des points d’information : « Échange téléphonique » juste après « Contact injoignable »', () => {
  it('l’ordre : Note, Facture, Contact injoignable, Échange téléphonique — la liste « Type » et la rangée de cases lisent la même source', () => {
    expect(TYPES_INFORMATION).toEqual([...INFORMATIONS_AVANT, 'echange_telephonique']);
    expect(informationsDuReservoir(true)).toEqual([...INFORMATIONS_AVANT, 'echange_telephonique']);
    expect(cartesDeLaGrille('information', true)).toEqual([...INFORMATIONS_AVANT, 'echange_telephonique']);
    expect(motEtape('echange_telephonique')).toBe('Échange téléphonique');
  });
  it('un POINT (un repère), jamais un carré ; modifiable comme les autres points ; rangé juste après « Contact injoignable » à date égale', () => {
    expect(estRepere('echange_telephonique')).toBe(true);
    expect(familleDe('echange_telephonique')).toBe('point');
    expect(NATURES_POINT).toContain('echange_telephonique');
    expect(TYPES_RESERVOIR).not.toContain('echange_telephonique');
    expect(TYPES_AJOUTABLES.includes('echange_telephonique') || TYPES_INFORMATION.includes('echange_telephonique')).toBe(true);
    expect(rangEtape('echange_telephonique')).toBeGreaterThan(rangEtape('contact_injoignable'));
    expect(rangEtape('echange_telephonique')).toBeLessThan(rangEtape('commentaire'));
  });
  it('les autres types sont inchangés : mêmes mots, même ordre, dossier clos toujours sans point', () => {
    expect(INFORMATIONS_AVANT.map(motEtape)).toEqual(['Note', 'Facture', 'Contact injoignable']);
    expect(REPERES).toEqual(['facture', 'rappel_devis', 'contact_injoignable', 'echange_telephonique', 'commentaire', 'note']);
    expect(informationsDuReservoir(false)).toEqual([]);
  });
});

describe('🔴🔴 à l’écran : la case, le formulaire, l’enregistrement', () => {
  it('la rangée de cases porte « Échange téléphonique » en dernier, au même style que les autres', async () => {
    await monter();
    await ouvrirLaRangeeDesPoints();
    expect(cases().map((b) => b.getAttribute('data-carte-grille'))).toEqual(['note', 'facture', 'contact_injoignable', 'echange_telephonique']);
    expect(cases().map((b) => b.textContent)).toEqual(['Note', 'Facture', 'Contact injoignable', 'Échange téléphonique']);
    const [, , injoignable, echange] = cases();
    expect(echange.className).toBe(injoignable.className);
  });
  /* Avant ce lot, « Contact injoignable » ouvrait « Ajouter — Note » depuis le gros « + » (constaté en recette le 13/12/2026) ; même cause pour « Échange téléphonique ». */
  it('🔴 chaque case ouvre SON formulaire, même depuis le gros « + » rouge après la bascule sur « Simple information »', async () => {
    const vus: string[] = [];
    for (const t of ['note', 'facture', 'contact_injoignable', 'echange_telephonique']) {
      await monter();
      await ouvrirLaRangeeDesPoints();
      await clic(q(`[data-carte-grille="${t}"]`));
      vus.push(`${t} → ${q('.fav-ajout-titre')?.textContent}`);
      act(() => racine.unmount()); racine = createRoot(hote);
    }
    expect(vus).toEqual(['note → Ajouter — Note', 'facture → Ajouter — Facture', 'contact_injoignable → Ajouter — Contact injoignable',
      'echange_telephonique → Ajouter — Échange téléphonique']);
  });
  it('et une ÉTAPE choisie depuis la face « Étape (carré) » s’ouvre toujours comme avant', async () => {
    await monter();
    await clic(q('.fav-carre--plus'));
    await clic(q('[data-carte-grille="devis_recu"]'));
    expect(q('.fav-ajout-titre')?.textContent).toBe('Ajouter — Devis reçu');
    expect((q('#fav-type') as HTMLSelectElement).value).toBe('devis_recu');
  });
  it('la choisir ouvre « Ajouter — Échange téléphonique » : la liste « Type » et les mêmes champs que la note (date, heure, texte, pièce jointe)', async () => {
    await monter();
    await ouvrirLaRangeeDesPoints();
    await clic(q('[data-carte-grille="echange_telephonique"]'));
    expect(q('.fav-ajout-titre')?.textContent).toBe('Ajouter — Échange téléphonique');
    const type = q('#fav-type') as HTMLSelectElement;
    expect([...type.options].map((o) => [o.value, o.textContent])).toEqual([
      ['note', 'Note'], ['facture', 'Facture'], ['contact_injoignable', 'Contact injoignable'], ['echange_telephonique', 'Échange téléphonique'],
    ]);
    expect(type.value).toBe('echange_telephonique');
    expect(q('#fav-jour')).not.toBeNull();
    expect(q('#fav-heure')?.classList.contains('chm-saisie')).toBe(true);
    expect(q('#fav-texte')).not.toBeNull();
    expect(q('#fav-piece')).not.toBeNull();
    expect([q('#fav-titre'), q('#fav-montant-ajout')]).toEqual([null, null]);
  });
  it('« Valider » l’enregistre : la route de la frise reçoit le type « echange_telephonique » et le texte', async () => {
    await monter();
    await ouvrirLaRangeeDesPoints();
    await clic(q('[data-carte-grille="echange_telephonique"]'));
    const texte = q('#fav-texte') as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(texte, '_TEST le locataire rappelle demain.');
      texte.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await clic([...hote.querySelectorAll('button')].find((b) => b.textContent === 'Valider'));
    const ajout = envois.find((e) => e.url.endsWith('/api/admin/gestion/evenements/70/frise'));
    expect(ajout?.corps.type).toBe('echange_telephonique');
    expect(ajout?.corps.texte).toBe('_TEST le locataire rappelle demain.');
  });
  it('un point déjà posé s’affiche : un point sur le trait, sa fenêtre « Échange téléphonique · 13/12/2026 » et son texte', async () => {
    await monter();
    const point = q('.fav-point[data-carte="301"]');
    expect(point?.classList.contains('fav-point--echange_telephonique')).toBe(true);
    await act(async () => { point!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    const tete = q('.fav-flottante .fav-bulle-tete')?.textContent ?? '';
    expect(tete.startsWith('Échange téléphonique · 13/12/2026')).toBe(true);
    expect(q('.fav-flottante')?.textContent).toContain('_TEST appel du locataire : il sera là jeudi.');
  });
});

describe('🔴 la base et les listes SQL suivent le module', () => {
  /** Les valeurs de l'union `TypeEtape`, lues dans la source (commentaires retirés). */
  const typesDuModule = (): string[] => {
    const src = readFileSync('app/lib/gestion/mongaEtape.ts', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const union = /export type TypeEtape =([\s\S]*?);/.exec(src)?.[1] ?? '';
    return [...union.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
  };
  const listeSql = (l: string): string[] => l.split(',').map((x) => x.trim().replace(/^'|'$/g, '')).sort();
  const MIGRATION = readFileSync('db/migrations/557_gestion_etape_echange_telephonique.sql', 'utf8');
  it('🔴🔴 la migration 557 : la liste de la 320 mot pour mot, plus « echange_telephonique » — exactement les types du module', () => {
    const tableau = /ARRAY\[([\s\S]*?)\]/.exec(MIGRATION)?.[1] ?? '';
    const valeurs = [...tableau.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
    expect(valeurs).toEqual(typesDuModule());
    const avant = /ARRAY\[([\s\S]*?)\]/.exec(readFileSync('db/migrations/320_gestion_etape_reouverture.sql', 'utf8'))?.[1] ?? '';
    const valeursAvant = [...avant.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(valeursAvant).toHaveLength(20);
    for (const t of valeursAvant) expect(valeurs, t).toContain(t);
    expect(valeurs.filter((v) => !valeursAvant.includes(v))).toEqual(['echange_telephonique']);
  });
  it('⚠️ gardée par l’existence de la table, sans BEGIN/COMMIT (l’outil l’enveloppe), rejouable', () => {
    expect(MIGRATION).toContain("WHERE table_name = 'gestion_monga_etape'");
    expect(MIGRATION).toContain('DROP CONSTRAINT IF EXISTS gestion_monga_etape_type_chk');
    expect(MIGRATION).not.toMatch(/^\s*(BEGIN|COMMIT)\s*;/im);
  });
  it('les deux listes SQL « hors carte » sont exactement les repères (un point ne devient jamais la « dernière étape » d’une carte)', () => {
    expect(listeSql(TYPES_HORS_CARTE)).toEqual([...REPERES].sort());
    const reprise = /const HORS_CARTE = "([^"]+)"/.exec(readFileSync('app/lib/gestion/repriseCloturesRepo.ts', 'utf8'))?.[1] ?? '';
    expect(listeSql(reprise)).toEqual([...REPERES].sort());
  });
});
