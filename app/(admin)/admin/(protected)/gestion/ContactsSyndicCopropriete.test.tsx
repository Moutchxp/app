// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ContactsSyndicCopropriete, creerEnAlerte, nouveauAuClic, nouveauDepuisRecherche } from './ContactsSyndicCopropriete';

/**
 * 🔴🔴 Arno (20/11/2026) — les contacts du syndic de cette copropriété : rattacher depuis l'annuaire COMPLET du syndic, détacher (jamais supprimer).
 * Routes simulées : rien ne part. 🔒 Aucune donnée réelle.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (d: unknown) => ({ json: async () => d }) as unknown as Response;
const CLAIRE = { id: 5, civilite: 'Mme', prenom: 'Claire', nom: 'Test', titre: 'Gestionnaire', coordonnees: [{ sorte: 'email' as const, libelle: null, valeur: 'claire@cabinet.test' }] };
const PAUL = { id: 6, civilite: null, prenom: 'Paul', nom: 'Essai', titre: 'Comptable', coordonnees: [{ sorte: 'telephone' as const, libelle: null, valeur: '06 99 99 00 01' }] };

let container: HTMLDivElement;
let root: Root;
let posts: Record<string, unknown>[];
let gets: string[];
/** la réponse de la recherche selon le texte cherché (par défaut : les deux contacts) */
let reponse: (q: string) => unknown;
const onChange = vi.fn();
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); posts = []; gets = []; onChange.mockClear();
  reponse = () => ({ etat: 'ok', syndic: { id: 9, nom: '_TEST SYNDIC CONTACTS' }, contacts: [{ ...CLAIRE, rattache: true }, { ...PAUL, rattache: false }], total: 2 });
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push(corps);
      return ok({ etat: 'ok', gestionnaires: corps.action === 'detacher-contact-syndic' ? [] : [CLAIRE, PAUL] });
    }
    gets.push(String(u));
    return ok(reponse(new URL(String(u), 'http://x').searchParams.get('q') ?? ''));
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); });
const $ = (s: string) => container.querySelector(s) as HTMLElement;
const attendre = async () => { await act(async () => { vi.advanceTimersByTime(250); }); await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }); };
const cliquer = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await act(async () => { await Promise.resolve(); await Promise.resolve(); }); };
const rendre = (g = [CLAIRE]) => act(() => root.render(createElement(ContactsSyndicCopropriete, { immeuble: '12 rue _test', syndicNom: '_TEST SYNDIC CONTACTS', gestionnaires: g, onChange })));

describe('les contacts du syndic de cette copropriété', () => {
  it('la liste : nom, fonction, coordonnées, un « − » par contact ; « + Créer/Rattacher un contact syndic » (Arno, 29/11/2026, point 3) à la place de « (lecture seule) »', () => {
    rendre();
    expect($('[data-csc-rattache="5"]').textContent).toContain('Mme Claire TEST · Gestionnaire');
    expect($('[data-csc-rattache="5"] [data-csc-mail]').textContent).toBe('claire@cabinet.test');
    expect($('[data-csc-detacher="5"]').getAttribute('aria-label')).toBe('Détacher Mme Claire TEST de cette copropriété');
    expect(container.textContent).not.toContain('lecture seule');
    expect($('[data-csc-ouvrir]').textContent).toBe('+ Créer/Rattacher un contact syndic');
  });

  it('RECHERCHE dans l’annuaire complet du syndic : la frappe part au serveur ; un contact déjà rattaché est coché et grisé', async () => {
    vi.useFakeTimers();
    rendre();
    await cliquer($('[data-csc-ouvrir]'));
    await attendre();
    const champ = $('[data-csc-q]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(champ, 'compta'); champ.dispatchEvent(new Event('input', { bubbles: true })); });
    await attendre();
    expect(gets.at(-1)).toContain('contactsSyndic=12%20rue%20_test&q=compta');
    expect($('[data-csc-total]').textContent).toBe('2 contacts dans l’annuaire de _TEST SYNDIC CONTACTS.');
    expect(($('[data-csc-resultat="5"] input') as HTMLInputElement).disabled).toBe(true);
    expect($('[data-csc-resultat="5"]').textContent).toContain('déjà rattaché');
  });

  it('RATTACHER un ou plusieurs contacts : le geste part avec leurs identifiants ; la liste se met à jour', async () => {
    vi.useFakeTimers();
    rendre();
    await cliquer($('[data-csc-ouvrir]'));
    await attendre();
    expect(($('[data-csc-rattacher]') as HTMLButtonElement).disabled).toBe(true);
    await cliquer($('[data-csc-resultat="6"] input'));
    expect($('[data-csc-rattacher]').textContent).toBe('Rattacher à cette copropriété (1)');
    await cliquer($('[data-csc-rattacher]'));
    expect(posts).toEqual([{ action: 'rattacher-contacts-syndic', contactIds: [6], immeuble: '12 rue _test' }]);
    expect(onChange).toHaveBeenCalledWith([CLAIRE, PAUL]);
  });

  it('DÉTACHER : confirmation d’abord (« il reste dans l’annuaire »), puis le geste ; Annuler ne fait rien', async () => {
    rendre();
    await cliquer($('[data-csc-detacher="5"]'));
    expect($('[data-csc-confirmer-detacher="5"]').textContent).toContain('Il reste dans l’annuaire de _TEST SYNDIC CONTACTS.');
    await cliquer($('[data-csc-annuler]'));
    expect(posts).toEqual([]);
    await cliquer($('[data-csc-detacher="5"]'));
    await cliquer($('[data-csc-confirmer]'));
    expect(posts).toEqual([{ action: 'detacher-contact-syndic', contactId: 5, immeuble: '12 rue _test' }]);
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('🔴 (Arno, 29/11/2026, 10h53, point 2) titre « Annuaire des contacts de cette copropriété » ; un contact en lignes : nom et fonction, le « − » à droite sur la ligne 1, puis un téléphone par ligne (par paires), puis un e-mail par ligne', () => {
    const MULTI = { id: 7, civilite: 'M.', prenom: 'Jean', nom: '_test multi', titre: 'Comptable', coordonnees: [
      { sorte: 'email' as const, libelle: 'Email direct', valeur: 'jean@cabinet.test' }, { sorte: 'telephone' as const, libelle: 'Portable', valeur: '0699990001' },
      { sorte: 'telephone' as const, libelle: 'Ligne directe', valeur: '0140000002' }, { sorte: 'email' as const, libelle: 'Email service', valeur: 'compta@cabinet.test' }] };
    rendre([MULTI]);
    expect($('[data-csc-titre]').textContent).toBe('Annuaire des contacts de cette copropriété');
    expect(container.textContent).not.toContain('Contact(s) syndic de cette copropriété');
    const c = $('[data-csc-rattache="7"] [data-csc-contact="7"]');
    const lignes = [...c.children].map((x) => x.textContent);
    expect(lignes).toEqual(['M. Jean _TEST MULTI · Comptable−', '06 99 99 00 01', '01 40 00 00 02', 'jean@cabinet.test', 'compta@cabinet.test']);
    // le « − » est DANS la ligne 1, au bout (aligné à droite)
    const l1 = c.querySelector('.csc-l1')!;
    expect(l1.lastElementChild!.getAttribute('data-csc-detacher')).toBe('7');
    expect(c.querySelectorAll('[data-csc-tel]')).toHaveLength(2);
    expect(c.querySelectorAll('[data-csc-mail]')).toHaveLength(2);
  });

  it('🔴 (point 2) la MÊME présentation dans la liste de recherche de l’annuaire (lignes, « déjà rattaché » sur la ligne 1)', async () => {
    vi.useFakeTimers();
    rendre();
    await cliquer($('[data-csc-ouvrir]'));
    await attendre();
    const r5 = $('[data-csc-resultat="5"] [data-csc-contact="5"]');
    expect([...r5.children].map((x) => x.textContent)).toEqual(['Mme Claire TEST · Gestionnaire · déjà rattaché', 'claire@cabinet.test']);
    const r6 = $('[data-csc-resultat="6"] [data-csc-contact="6"]');
    expect([...r6.children].map((x) => x.textContent)).toEqual(['Paul ESSAI · Comptable', '06 99 99 00 01']);
  });

  it('aucun contact : « Aucun gestionnaire affecté. »', () => {
    rendre([]);
    expect($('[data-csc-aucun]').textContent).toBe('Aucun gestionnaire affecté.');
  });

  it('🔴 (point 2) CRÉER : depuis les résultats, pré-rempli avec la recherche ; « Créer et rattacher » part en un seul geste', async () => {
    vi.useFakeTimers();
    rendre();
    await cliquer($('[data-csc-ouvrir]'));
    await attendre();
    await cliquer($('[data-csc-creer]'));
    expect($('[data-csc-nouveau]').textContent).toContain('Nouveau contact de _TEST SYNDIC CONTACTS — créé dans son annuaire et rattaché à cette copropriété');
    const saisir = async (sel: string, v: string) => { const el = $(sel) as HTMLInputElement; await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
    await saisir('[data-csc-n-prenom]', 'Zoé'); await saisir('[data-csc-n-nom]', '_Test Nouvelle'); await saisir('[data-csc-n-email]', 'zoe@fictif.test');
    await act(async () => { ($('[data-csc-nouveau]') as HTMLFormElement).requestSubmit(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(posts).toEqual([{ action: 'creer-contact-syndic', immeuble: '12 rue _test',
      contact: { civilite: null, prenom: 'Zoé', nom: '_Test Nouvelle', titre: '', telephone: '', email: 'zoe@fictif.test' } }]);
    expect(onChange).toHaveBeenCalled();
  });

  it('🔴 (Arno, 29/11/2026, 10h53, point 4) « Créer un nouveau contact dans l’annuaire syndic » : un BOUTON pleine largeur, blanc ; ROUGE quand la recherche ne trouve rien, éteint dès qu’un résultat réapparaît ou que le champ est vidé', async () => {
    vi.useFakeTimers();
    reponse = (q) => (q === '' || q === 'claire'
      ? { etat: 'ok', syndic: { id: 9, nom: '_TEST SYNDIC CONTACTS' }, contacts: [{ ...CLAIRE, rattache: true }], total: 1 }
      : { etat: 'ok', syndic: { id: 9, nom: '_TEST SYNDIC CONTACTS' }, contacts: [], total: 0 });
    rendre();
    await cliquer($('[data-csc-ouvrir]'));
    await attendre();
    const bouton = () => $('[data-csc-creer]');
    expect(bouton().textContent).toBe('Créer un nouveau contact dans l’annuaire syndic');
    expect(bouton().tagName).toBe('BUTTON');
    expect(bouton().className).toBe('svv-btn svv-btn-outline gst-btn csc-creer');
    expect(bouton().hasAttribute('data-csc-creer-alerte')).toBe(false);
    const taper = async (v: string) => { const champ = $('[data-csc-q]') as HTMLInputElement; await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(champ, v); champ.dispatchEvent(new Event('input', { bubbles: true })); }); await attendre(); };
    await taper('_test inconnu');
    expect(bouton().className).toContain('csc-creer--alerte');
    expect(bouton().hasAttribute('data-csc-creer-alerte')).toBe(true);
    await taper('claire'); // un résultat réapparaît
    expect(bouton().className).not.toContain('csc-creer--alerte');
    await taper('_test inconnu');
    expect(bouton().className).toContain('csc-creer--alerte');
    await taper(''); // le champ vidé
    expect(bouton().className).not.toContain('csc-creer--alerte');
  });

  it('🔴 (point 4) le CSS : blanc par défaut ; rouge avec le rebond puis la pulsation douce — les animations de nos autres boutons, prises dans globals.css (aucune copie)', async () => {
    const src = (await import('node:fs')).readFileSync(`${process.cwd()}/app/(admin)/admin/(protected)/gestion/ContactsSyndicCopropriete.tsx`, 'utf8').replace(/\s+/g, ' ');
    expect(src).toContain('.csc-creer{display:flex;align-items:center;justify-content:center;width:100%;');
    expect(src).toContain('background:var(--color-svv-surface)');
    expect(src).toContain('animation:ccl-rebond 260ms ease-out, pvv-pulsation 1.1s ease-in-out 260ms infinite');
    expect(src).not.toContain('@keyframes');
    const globals = (await import('node:fs')).readFileSync(`${process.cwd()}/app/globals.css`, 'utf8');
    expect(globals.match(/@keyframes ccl-rebond\{/g)).toHaveLength(1);
    expect(globals.match(/@keyframes pvv-pulsation\{/g)).toHaveLength(1);
  });

  it('🔴 (point 4) au clic : ROUGE → le texte recherché dans « Nom » ; BLANC → le formulaire vide', async () => {
    vi.useFakeTimers();
    reponse = (q) => (q === '' ? { etat: 'ok', syndic: { id: 9, nom: '_TEST SYNDIC CONTACTS' }, contacts: [{ ...CLAIRE, rattache: true }], total: 1 }
      : { etat: 'ok', syndic: { id: 9, nom: '_TEST SYNDIC CONTACTS' }, contacts: [], total: 0 });
    rendre();
    await cliquer($('[data-csc-ouvrir]'));
    await attendre();
    await cliquer($('[data-csc-creer]'));
    expect(($('[data-csc-n-nom]') as HTMLInputElement).value).toBe('');
    await cliquer($('[data-csc-n-annuler]'));
    const champ = $('[data-csc-q]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(champ, ' Durand-_test '); champ.dispatchEvent(new Event('input', { bubbles: true })); });
    await attendre();
    await cliquer($('[data-csc-creer]'));
    expect(($('[data-csc-n-nom]') as HTMLInputElement).value).toBe('Durand-_test');
  });

  it('(point 4, PUR) rouge seulement avec un texte et zéro résultat ; Nom repris seulement si rouge', () => {
    const vide = { etat: 'ok' as const, syndic: { id: 1, nom: 'S' }, contacts: [], total: 0 };
    expect(creerEnAlerte('x', vide)).toBe(true);
    expect(creerEnAlerte('  ', vide)).toBe(false);
    expect(creerEnAlerte('x', { ...vide, total: 1 })).toBe(false);
    expect(creerEnAlerte('x', null)).toBe(false);
    expect(creerEnAlerte('x', { etat: 'sans_syndic' })).toBe(false);
    expect(nouveauAuClic(' Zoé ', true).nom).toBe('Zoé');
    expect(nouveauAuClic('Zoé', false).nom).toBe('');
  });

  it('le pré-remplissage (PUR) : un e-mail, un numéro, sinon le nom', () => {
    expect(nouveauDepuisRecherche('zoe@fictif.test').email).toBe('zoe@fictif.test');
    expect(nouveauDepuisRecherche('06 99 99 10 09').telephone).toBe('06 99 99 10 09');
    expect(nouveauDepuisRecherche('Durand').nom).toBe('Durand');
  });
});
