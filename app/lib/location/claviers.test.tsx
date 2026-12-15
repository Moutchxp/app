// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { clavierDuChamp, effacerAuCurseur, insererAuCurseur, TOUCHES_PAVE } from './claviers';
import { descripteur } from './complement/catalogue';
import { CSP_PUBLIQUE, pageFormulaire, SCRIPT_ADRESSE, SCRIPT_CLAVIERS } from './complement/rendu';
import { ChampComplement } from '../../(admin)/admin/(protected)/location/ChampsComplement';
import { ChampCodeDigicode } from '../../(admin)/admin/(protected)/gestion/DigicodesCopropriete';

/** 🔴🔴 Arno (05/12/2026) — claviers adaptés sur téléphone : pavé numérique, clavier téléphone, notre pavé « 0-9 + A-F », bascule « ABC / 123 ». */

const tactile = (oui: boolean): void => {
  window.matchMedia = vi.fn((q: string) => ({ matches: oui && q.includes('coarse'), media: q, onchange: null, addListener() {}, removeListener() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
};
const clic = (el: Element): void => { el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true })); (el as HTMLElement).click(); };
/** Une frappe au clavier ordinaire : la valeur, puis « input » (ce que fait le navigateur). */
const frappe = (el: HTMLInputElement, v: string): void => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('① le clavier attribué à chaque champ', () => {
  it('chiffres (numeric / decimal), téléphone (tel), notre pavé (digicode, porte, place) ; les dates et le texte : inchangés', () => {
    const c = (cle: string): string | null => clavierDuChamp(cle, descripteur(cle)?.type);
    expect(['surfaceHabitableM2', 'surfaceCarrezM2', 'surfaceExterieureM2', 'surfaceM2', 'taxeFonciereMontant'].map(c)).toEqual(Array(5).fill('decimal'));
    expect(['nombrePieces', 'idFiscal', 'numLotCopro', 'etage', 'taxeFonciereAnnee'].map(c)).toEqual(Array(5).fill('numeric'));
    expect(clavierDuChamp('codePostal')).toBe('numeric');
    expect(c('telephone')).toBe('tel');
    expect(['digicode', 'porte', 'annexe_7_cave_porte', 'annexe_3_parking_porte'].map(c)).toEqual(Array(4).fill('pave'));
    expect(['annexe_3_parking_etage', 'annexe_3_parking_numLotCopro'].map(c)).toEqual(['numeric', 'numeric']);
    expect(['dpeDate', 'derniereAg', 'prenom', 'email', 'precisionAcces', 'batiment', 'syndic'].map(c)).toEqual(Array(7).fill(null));
  });
  it('le pavé : 0-9 et A-F ; insérer au curseur (longueur bornée), effacer la sélection ou le caractère d’avant', () => {
    expect([...TOUCHES_PAVE].sort().join('')).toBe('0123456789ABCDEF');
    expect(insererAuCurseur('12', 1, 1, 'A')).toEqual({ valeur: '1A2', curseur: 2 });
    expect(insererAuCurseur('12', 0, 2, 'B')).toEqual({ valeur: 'B', curseur: 1 });
    expect(insererAuCurseur('12', 2, 2, '3', 2)).toEqual({ valeur: '12', curseur: 2 });
    expect(effacerAuCurseur('1A2', 2, 2)).toEqual({ valeur: '12', curseur: 1 });
    expect(effacerAuCurseur('1A2', 0, 3)).toEqual({ valeur: '', curseur: 0 });
    expect(effacerAuCurseur('1A2', 0, 0)).toEqual({ valeur: '1A2', curseur: 0 });
  });
});

const PAGE = { adresse: '1 rue X', prenom: null, nom: 'N', civilite: 'M.', famille: 'logement' as const, action: '/a', actionArret: '/b', csrf: 'c' };

describe('② la page du propriétaire (HTML + NOTRE script, CSP stricte)', () => {
  it('les attributs : inputmode, data-clavier, « ABC » dans le champ ; le pavé une fois ; le téléphone sans bouton', () => {
    const h = pageFormulaire({ ...PAGE, champs: ['digicode', 'porte', 'surfaceCarrezM2', 'nombrePieces', 'etage', 'telephone', 'taxeFonciereMontant', 'idFiscal', 'numLotCopro', 'dpeDate'] });
    expect(h).toMatch(/name="surfaceCarrezM2" value="" maxlength="12" inputmode="decimal" data-clavier="decimal"><button type="button" class="clv-bascule"[^>]*>ABC<\/button>/);
    expect(h).toContain('name="nombrePieces" value="" maxlength="2" inputmode="numeric" data-clavier="numeric">');
    // 🔴 (05/12/2026) l'étage porte aussi sa confirmation (valeur inhabituelle) et le bouton « RDC »
    expect(h).toMatch(/name="etage" value="" maxlength="\d+" data-confirmer="etage" inputmode="numeric" data-clavier="numeric">/);
    expect(h).toMatch(/name="taxeFonciereMontant" value=""[^>]* inputmode="decimal"/);
    expect(h).toMatch(/name="idFiscal" value=""[^>]* inputmode="numeric"/);
    expect(h).toMatch(/name="numLotCopro" value=""[^>]* inputmode="numeric"/);
    expect(h).toMatch(/<span class="clv-saisie"><input id="cpl-telephone" type="tel" name="telephone" value="" maxlength="20" autocomplete="tel" inputmode="tel" data-clavier="tel"><\/span>/);
    expect(h).toMatch(/name="digicode" value=""[^>]* autocapitalize="characters" autocomplete="off" data-clavier="pave">/);
    expect(h).toMatch(/<input id="cpl-dpeDate" type="date" name="dpeDate" value="">/); // les dates : sans changement
    expect(h.match(/data-pave hidden/g)).toHaveLength(1);
    expect(h).toContain(`<script>${SCRIPT_CLAVIERS}</script>`);
  });
  it('CSP : les mêmes directives ; seules les empreintes de NOS quatre scripts ; ni domaine tiers, ni « unsafe », ni style en ligne', () => {
    // 🔴 (05/12/2026) le troisième : les confirmations (étage, digicode) et le bouton « RDC » ; 🔴🔴 (Arno, 15/12/2026, après-midi) le quatrième : la fenêtre des
    //    pièces manquantes (seulement sur une page qui a des champs « fichier »)
    expect(CSP_PUBLIQUE).toMatch(/^default-src 'none'; style-src 'sha256-[A-Za-z0-9+/=]+'; img-src 'none'; script-src 'sha256-[A-Za-z0-9+/=]+' 'sha256-[A-Za-z0-9+/=]+' 'sha256-[A-Za-z0-9+/=]+' 'sha256-[A-Za-z0-9+/=]+'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'$/);
    expect(CSP_PUBLIQUE).not.toMatch(/https?:|\*|unsafe/);
    expect(SCRIPT_CLAVIERS).not.toMatch(/https?:\/\/|innerHTML|eval\(|\.style\b|setAttribute\('style'/);
    const h = pageFormulaire({ ...PAGE, champs: ['digicode', 'surfaceCarrezM2'] });
    expect(h).not.toMatch(/ style="/);
    expect(h.match(/<script>/g)).toHaveLength(2); // sans rubrique d'adresse : les claviers, et les confirmations (le digicode)
    expect(pageFormulaire({ ...PAGE, champs: ['telephone'] })).not.toContain('<script'); // le téléphone n'en a pas besoin
    expect(pageFormulaire({ ...PAGE, champs: ['adresseResidence', 'digicode'] })).toContain(`<script>${SCRIPT_ADRESSE}</script>`);
  });

  /** La page, dans un document : son corps, puis SON script, tel quel. */
  const monter = (champs: string[], ecranTactile: boolean): void => {
    tactile(ecranTactile);
    const h = pageFormulaire({ ...PAGE, champs });
    document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(h)![1]!.replace(/<script>[\s\S]*?<\/script>/g, '');
    new Function(SCRIPT_CLAVIERS)();
  };
  afterEach(() => { document.body.innerHTML = ''; document.documentElement.className = ''; });

  it('écran tactile : le pavé s’ouvre au toucher (clavier du système retenu), saisit, efface, « OK » le ferme ; la valeur part comme une frappe', () => {
    monter(['digicode', 'porte'], true);
    const pave = document.querySelector('[data-pave]') as HTMLElement;
    const champ = document.querySelector('input[name="digicode"]') as HTMLInputElement;
    expect(champ.getAttribute('inputmode')).toBe('none');
    champ.focus();
    expect([pave.hidden, document.documentElement.classList.contains('clv-pave-ouvert')]).toEqual([false, true]);
    let frappes = 0; champ.addEventListener('input', () => { frappes += 1; });
    for (const t of ['1', 'A', '2', 'F']) clic(pave.querySelector(`[data-touche="${t}"]`)!);
    expect([champ.value, frappes]).toEqual(['1A2F', 4]);
    clic(pave.querySelector('[data-touche-effacer]')!);
    expect(champ.value).toBe('1A2');
    clic(pave.querySelector('[data-touche-ok]')!);
    expect(pave.hidden).toBe(true);
    expect(new FormData(document.querySelector('form')!).get('digicode')).toBe('1A2');
    // la porte : le même pavé, pour SON champ ; toucher ailleurs le ferme
    const porte = document.querySelector('input[name="porte"]') as HTMLInputElement;
    porte.focus(); clic(pave.querySelector('[data-touche="7"]')!);
    expect([porte.value, champ.value]).toEqual(['7', '1A2']);
    document.querySelector('h2')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(pave.hidden).toBe(true);
  });
  it('« ABC » (dans le pavé ou dans le champ) : clavier normal, le champ garde le focus ; « 123 » revient au pavé', () => {
    monter(['digicode'], true);
    const pave = document.querySelector('[data-pave]') as HTMLElement;
    const champ = document.querySelector('input[name="digicode"]') as HTMLInputElement;
    const bouton = champ.parentElement!.querySelector('[data-bascule]') as HTMLButtonElement;
    champ.focus();
    clic(pave.querySelector('[data-touche-abc]')!);
    expect([champ.getAttribute('inputmode'), pave.hidden, bouton.textContent, document.activeElement === champ]).toEqual(['text', true, '123', true]);
    clic(bouton);
    expect([champ.getAttribute('inputmode'), pave.hidden, bouton.textContent, document.activeElement === champ]).toEqual(['none', false, 'ABC', true]);
  });
  it('champ en chiffres : « ABC » passe au clavier texte (« RDC »), « 123 » revient au pavé numérique', () => {
    monter(['etage'], true);
    const champ = document.querySelector('input[name="etage"]') as HTMLInputElement;
    const bouton = champ.parentElement!.querySelector('[data-bascule]') as HTMLButtonElement;
    clic(bouton);
    expect([champ.getAttribute('inputmode'), bouton.textContent, bouton.getAttribute('aria-label')]).toEqual(['text', '123', 'Revenir au pavé chiffres']);
    clic(bouton);
    expect([champ.getAttribute('inputmode'), bouton.textContent]).toEqual(['numeric', 'ABC']);
  });
  it('ordinateur (clavier physique) : pas de pavé, saisie normale', () => {
    monter(['digicode'], false);
    const champ = document.querySelector('input[name="digicode"]') as HTMLInputElement;
    expect(champ.getAttribute('inputmode')).toBeNull();
    champ.focus();
    expect((document.querySelector('[data-pave]') as HTMLElement).hidden).toBe(true);
  });
});

describe('③ l’interface (modale, suivi, formulaires, fiche de copropriété)', () => {
  let container: HTMLDivElement; let root: Root;
  beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); Element.prototype.scrollIntoView = function scrollIntoView() {}; });
  afterEach(() => { act(() => { root.unmount(); }); container.remove(); document.documentElement.className = ''; });

  /** Un champ de la modale, contrôlé (comme dans la modale et le suivi) ; `recu` : chaque valeur reçue par le champ hôte. */
  const Hote = ({ cle, recu }: { cle: string; recu: string[] }) => {
    const [v, setV] = useState<Record<string, string>>({});
    return createElement(ChampComplement, { d: descripteur(cle)!, valeurs: v, onChange: (n, x) => { recu.push(x); setV((o) => ({ ...o, [n]: x })); } });
  };

  it('les inputmode : surfaces décimales, pièces / étage / ID fiscal / n° de lot en chiffres, téléphone ; « ABC » dans le champ', async () => {
    tactile(false);
    for (const [cle, mode] of [['surfaceCarrezM2', 'decimal'], ['taxeFonciereMontant', 'decimal'], ['nombrePieces', 'numeric'], ['etage', 'numeric'], ['idFiscal', 'numeric'],
      ['numLotCopro', 'numeric'], ['telephone', 'tel']] as const) {
      await act(async () => { root.render(createElement(Hote, { cle, recu: [] })); });
      const champ = container.querySelector('input') as HTMLInputElement;
      expect([cle, champ.getAttribute('inputmode')]).toEqual([cle, mode]);
      expect(container.querySelector('.clv-bascule')?.textContent ?? null).toBe(mode === 'tel' ? null : 'ABC');
    }
  });
  it('écran tactile : le pavé du digicode saisit EXACTEMENT comme le clavier (même onChange, mêmes valeurs) ; « ABC » / « 123 » ; « OK » ; toucher ailleurs', async () => {
    tactile(true);
    const parPave: string[] = []; const parClavier: string[] = [];
    await act(async () => { root.render(createElement(Hote, { cle: 'digicode', recu: parClavier })); });
    let champ = container.querySelector('input') as HTMLInputElement;
    for (const v of ['4', '4B', '4B7']) await act(async () => { frappe(champ, v); });
    await act(async () => { root.render(createElement('div', null, createElement(Hote, { cle: 'digicode', recu: parPave, key: 'b' }))); });
    champ = container.querySelector('input') as HTMLInputElement;
    expect(champ.getAttribute('inputmode')).toBe('none'); // le clavier du système ne s'ouvre pas
    await act(async () => { champ.focus(); });
    const pave = document.querySelector('[data-pave]') as HTMLElement;
    expect(pave).not.toBeNull();
    expect(pave.getAttribute('aria-label')).toBe('Pavé de saisie : chiffres et lettres A à F');
    expect([...pave.querySelectorAll('button')].every((b) => b.getAttribute('type') === 'button')).toBe(true);
    for (const t of ['4', 'B', '7']) await act(async () => { clic(pave.querySelector(`[data-touche="${t}"]`)!); });
    expect(parPave).toEqual(parClavier);
    await act(async () => { clic(pave.querySelector('[data-touche-effacer]')!); });
    expect(champ.value).toBe('4B');
    // « ABC » : clavier normal, focus gardé ; « 123 » (dans le champ) : retour au pavé
    await act(async () => { clic(document.querySelector('[data-touche-abc]')!); });
    expect([champ.getAttribute('inputmode'), document.querySelector('[data-pave]'), container.querySelector('.clv-bascule')?.textContent, document.activeElement === champ])
      .toEqual(['text', null, '123', true]);
    await act(async () => { clic(container.querySelector('.clv-bascule')!); });
    expect([champ.getAttribute('inputmode'), document.querySelector('[data-pave]') !== null]).toEqual(['none', true]);
    await act(async () => { clic(document.querySelector('[data-touche-ok]')!); });
    expect(document.querySelector('[data-pave]')).toBeNull();
    await act(async () => { champ.focus(); champ.click(); });
    expect(document.querySelector('[data-pave]')).not.toBeNull();
    await act(async () => { document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); });
    expect([document.querySelector('[data-pave]'), document.documentElement.classList.contains('clv-pave-ouvert')]).toEqual([null, false]);
  });
  it('ordinateur : pas de pavé (saisie normale) ; le digicode de la copropriété garde majuscules et limite à 15 par le pavé', async () => {
    tactile(false);
    await act(async () => { root.render(createElement(Hote, { cle: 'porte', recu: [] })); });
    const champ = container.querySelector('input') as HTMLInputElement;
    await act(async () => { champ.focus(); });
    expect([champ.getAttribute('inputmode'), document.querySelector('[data-pave]')]).toEqual(['text', null]);
    tactile(true);
    const codes: string[] = [];
    const Code = () => { const [v, setV] = useState('ABCDEF12345678'); return createElement(ChampCodeDigicode, { valeur: v, onCode: (c: string) => { codes.push(c); setV(c); } }); };
    await act(async () => { root.render(createElement('label', { className: 'dcp-champ' }, createElement(Code))); });
    const code = container.querySelector('input') as HTMLInputElement;
    await act(async () => { code.focus(); code.setSelectionRange(14, 14); });
    await act(async () => { clic(document.querySelector('[data-touche="9"]')!); });
    await act(async () => { code.setSelectionRange(15, 15); clic(document.querySelector('[data-touche="0"]')!); });
    expect([codes, code.value, container.querySelector('[data-ccd-trop]')?.textContent]).toEqual([['ABCDEF123456789'], 'ABCDEF123456789', '15 caractères au maximum']);
  });
});
