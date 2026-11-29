// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { GestionnaireSyndic } from '../../../../lib/gestion/copropriete';
import { libellesDe, TITRES_CONTACT } from '../../../../lib/gestion/syndics';
import { ContactsSyndicCopropriete, creerEnAlerte, nouveauAuClic, nouveauDepuisRecherche, phraseRattachement } from './ContactsSyndicCopropriete';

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
/** (12h04, point 1) une réponse particulière du serveur aux gestes (undefined : la réponse ordinaire) */
let reponsePost: ((corps: Record<string, unknown>) => unknown) | null = null;
const onChange = vi.fn();
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); posts = []; gets = []; onChange.mockClear();
  reponsePost = null;
  reponse = () => ({ etat: 'ok', syndic: { id: 9, nom: '_TEST SYNDIC CONTACTS' }, contacts: [{ ...CLAIRE, rattache: true }, { ...PAUL, rattache: false }], total: 2 });
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push(corps);
      const special = reponsePost?.(corps);
      if (special !== undefined) return ok(special);
      return ok({ etat: 'ok', gestionnaires: corps.action === 'detacher-contact-syndic' ? [] : [CLAIRE, PAUL] });
    }
    gets.push(String(u));
    return ok(reponse(new URL(String(u), 'http://x').searchParams.get('q') ?? ''));
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); });
const $ = (s: string) => container.querySelector(s) as HTMLElement;
const cliquer = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await act(async () => { await Promise.resolve(); await Promise.resolve(); }); };
/** l'ouverture du formulaire unique lit l'annuaire (une promesse de plus) */
const vider = async () => { await act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); }); };
const ouvrir = async () => { await cliquer($('[data-csc-ouvrir]')); await vider(); };
const taper = async (el: Element, v: string) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
const rendre = (g: GestionnaireSyndic[] = [CLAIRE]) => act(() => root.render(createElement(ContactsSyndicCopropriete, { immeuble: '12 rue _test', syndicNom: '_TEST SYNDIC CONTACTS', gestionnaires: g, onChange })));

describe('les contacts du syndic de cette copropriété', () => {
  it('la liste : nom, fonction, coordonnées, un « − » par contact ; (18h20) UN SEUL bouton « Annuaire / créer / rattacher contact syndic », pleine largeur, trame syndic', () => {
    rendre();
    expect($('[data-csc-rattache="5"]').textContent).toContain('Mme Claire TEST · Gestionnaire');
    expect($('[data-csc-rattache="5"] [data-csc-mail]').textContent).toBe('claire@cabinet.test');
    expect($('[data-csc-detacher="5"]').getAttribute('aria-label')).toBe('Détacher Mme Claire TEST de cette copropriété');
    expect(container.textContent).not.toContain('lecture seule');
    // 🔴🔴 (Arno, 29/11/2026, 18h20) CE QU'IL Y AVAIT : « + Créer/Rattacher un contact syndic » ET « Annuaire / contacts du syndic » — fusionnés (accord d'Arno)
    expect($('[data-csc-ouvrir]').textContent).toBe('Annuaire / créer / rattacher contact syndic');
    expect($('[data-csc-ouvrir]').className).toContain('fcp-bouton-plein');
    expect($('[data-csc-ouvrir]').className).toContain('trame-syndic');
    expect(container.querySelectorAll('[data-fcp-gestionnaires] > button')).toHaveLength(1);
    expect(container.textContent).not.toContain('+ Créer/Rattacher');
    expect(container.querySelector('[data-csc-annuaire]')).toBeNull();
  });

  it('(18h20) ouvert : la recherche, la liste COMPLÈTE (une seule lecture, tous=1), cases cochées = affectés ; la frappe FILTRE la liste (rien ne part au serveur)', async () => {
    rendre();
    await ouvrir();
    expect(gets).toHaveLength(1);
    expect(gets[0]).toContain('contactsSyndic=12%20rue%20_test&q=&tous=1');
    const f = $('[data-csc-formulaire]');
    expect(f.className).toContain('trame-syndic');
    expect(f.querySelector('label.fcp-champ span')!.textContent).toBe('Rechercher dans l’annuaire de _TEST SYNDIC CONTACTS');
    expect([...f.querySelectorAll('[data-csc-contact-choix]')].map((l) => [l.getAttribute('data-csc-contact-choix'), (l.querySelector('input') as HTMLInputElement).checked]))
      .toEqual([['5', true], ['6', false]]);
    expect($('[data-csc-total]').textContent).toBe('2 contacts actifs dans l’annuaire de _TEST SYNDIC CONTACTS : cochés, ceux affectés à cette copropriété.');
    await taper($('[data-csc-q]'), 'compta');
    await vider();
    expect(gets).toHaveLength(1);
    expect([...container.querySelectorAll('[data-csc-contact-choix]')].map((l) => l.getAttribute('data-csc-contact-choix'))).toEqual(['6']);
    expect($('[data-csc-total]').textContent).toBe('1 contact sur 2 dans l’annuaire de _TEST SYNDIC CONTACTS : cochés, ceux affectés à cette copropriété.');
    // l'ordre des boutons, pleine largeur : Créer, Valider la sélection, Annuler
    expect([...container.querySelectorAll('[data-csc-formulaire] .csc-boutons-pile > button')].map((b) => b.textContent))
      .toEqual(['Créer un nouveau contact dans l’annuaire syndic', 'Valider la sélection', 'Annuler']);
  });

  it('RATTACHER : cocher puis « Valider la sélection » → la fenêtre → Confirmer : le geste part avec les identifiants ; la liste se met à jour', async () => {
    rendre();
    await ouvrir();
    await cliquer($('[data-csc-contact-choix="6"] input'));
    expect(posts).toEqual([]);
    await cliquer($('[data-csc-valider]'));
    await cliquer([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Confirmer') as Element);
    await vider();
    expect(posts).toEqual([{ action: 'rattacher-contacts-syndic', contactIds: [6], immeuble: '12 rue _test' }]);
    expect(onChange).toHaveBeenCalledWith([CLAIRE, PAUL]);
    expect($('[data-csc-formulaire]')).toBeNull();
  });

  it('🔴 (Arno, 29/11/2026, 18h41, point 1) le formulaire : les rattachés d’abord puis les autres, par nom puis prénom ; l’ordre ne saute pas quand on coche ; les affectés au-dessus, même tri', async () => {
    const A = { id: 11, civilite: null, prenom: 'Anne', nom: 'Zola', titre: null, coordonnees: [] };
    const B = { id: 12, civilite: null, prenom: 'Bruno', nom: 'Adam', titre: null, coordonnees: [] };
    const Z = { id: 13, civilite: null, prenom: 'Zoé', nom: 'Martin', titre: null, coordonnees: [] };
    reponse = () => ({ etat: 'ok', syndic: { id: 9, nom: '_TEST SYNDIC CONTACTS' }, contacts: [{ ...A, rattache: true }, { ...B, rattache: false }, { ...Z, rattache: true }, { ...PAUL, rattache: false }], total: 4 });
    rendre([A, Z]);
    expect([...container.querySelectorAll('[data-csc-rattache]')].map((x) => x.getAttribute('data-csc-rattache'))).toEqual(['13', '11']);
    await ouvrir();
    const ordre = () => [...container.querySelectorAll('[data-csc-contact-choix]')].map((x) => x.getAttribute('data-csc-contact-choix'));
    expect(ordre()).toEqual(['13', '11', '12', '6']);
    await cliquer($('[data-csc-contact-choix="6"] input'));
    await cliquer($('[data-csc-contact-choix="13"] input'));
    expect(ordre()).toEqual(['13', '11', '12', '6']);
  });

  it('(18h20) « Annuler » ferme le formulaire SANS EFFET, même après des cases changées et une recherche ; rouvert, la sélection repart des affectés', async () => {
    rendre();
    await ouvrir();
    await cliquer($('[data-csc-contact-choix="5"] input'));
    await cliquer($('[data-csc-contact-choix="6"] input'));
    await taper($('[data-csc-q]'), 'pa');
    await cliquer($('[data-csc-fermer]'));
    expect([$('[data-csc-formulaire]'), posts, document.querySelector('[data-fenetre-carte]')]).toEqual([null, [], null]);
    await ouvrir();
    expect(($('[data-csc-q]') as HTMLInputElement).value).toBe('');
    expect([...container.querySelectorAll('[data-csc-contact-choix] input')].map((x) => (x as HTMLInputElement).checked)).toEqual([true, false]);
  });

  it('(18h20) le « − » de chaque contact affecté reste, formulaire ouvert ou non ; détaché formulaire ouvert, sa case se décoche', async () => {
    rendre([CLAIRE]);
    await ouvrir();
    expect($('[data-csc-detacher="5"]')).not.toBeNull();
    await cliquer($('[data-csc-detacher="5"]'));
    await cliquer($('[data-csc-confirmer]'));
    await vider();
    expect(posts).toEqual([{ action: 'detacher-contact-syndic', contactId: 5, immeuble: '12 rue _test' }]);
    expect(($('[data-csc-contact-choix="5"] input') as HTMLInputElement).checked).toBe(false);
  });

  it('🔴 (Arno, 29/11/2026, 20h59, point 2) « Détacher … ? » : « Elle reste » (Mme), « Il reste » (M.), « Ce contact reste » (sans civilité)', async () => {
    const M = { ...PAUL, id: 8, civilite: 'M.' };
    rendre([CLAIRE, M, PAUL]);
    const phrase = async (id: number) => { await cliquer($(`[data-csc-detacher="${id}"]`)); const t = $(`[data-csc-confirmer-detacher="${id}"]`).textContent; await cliquer($('[data-csc-annuler]')); return t; };
    expect(await phrase(5)).toContain('? Elle reste dans l’annuaire de _TEST SYNDIC CONTACTS.');
    expect(await phrase(8)).toContain('? Il reste dans l’annuaire de _TEST SYNDIC CONTACTS.');
    expect(await phrase(6)).toContain('? Ce contact reste dans l’annuaire de _TEST SYNDIC CONTACTS.');
    expect(posts).toEqual([]);
  });
  it('DÉTACHER : confirmation d’abord (« il reste dans l’annuaire »), puis le geste ; Annuler ne fait rien', async () => {
    rendre();
    await cliquer($('[data-csc-detacher="5"]'));
    expect($('[data-csc-confirmer-detacher="5"]').textContent).toContain('Elle reste dans l’annuaire de _TEST SYNDIC CONTACTS.'); // (20h59, point 2) Mme Claire
    await cliquer($('[data-csc-annuler]'));
    expect(posts).toEqual([]);
    await cliquer($('[data-csc-detacher="5"]'));
    await cliquer($('[data-csc-confirmer]'));
    expect(posts).toEqual([{ action: 'detacher-contact-syndic', contactId: 5, immeuble: '12 rue _test' }]);
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('🔴 (Arno, 29/11/2026, 10h53, point 2) titre « Contact(s) syndic rattaché(s) à cette copropriété » (17h16, point 4) ; un contact en lignes : nom et fonction, le « − » à droite sur la ligne 1, puis un téléphone par ligne (par paires), puis un e-mail par ligne', () => {
    const MULTI = { id: 7, civilite: 'M.', prenom: 'Jean', nom: '_test multi', titre: 'Comptable', coordonnees: [
      { sorte: 'email' as const, libelle: 'Email direct', valeur: 'jean@cabinet.test' }, { sorte: 'telephone' as const, libelle: 'Portable', valeur: '0699990001' },
      { sorte: 'telephone' as const, libelle: 'Ligne directe', valeur: '0140000002' }, { sorte: 'email' as const, libelle: 'Email service', valeur: 'compta@cabinet.test' }] };
    rendre([MULTI]);
    expect($('[data-csc-titre]').textContent).toBe('Contact(s) syndic rattaché(s) à cette copropriété'); // (17h16, point 4) était « Annuaire des contacts de cette copropriété »
    // 🔴 (Arno, 29/11/2026, 17h52) une ligne d'espace sous le titre, avant le premier contact (et avant la mention rouge, même titre, même règle)
    expect($('[data-csc-titre]').classList.contains('csc-titre')).toBe(true);
    expect([...document.querySelectorAll('style')].map((x) => x.textContent).join('').replace(/\s+/g, ' ')).toContain('.fcp-sous-titre.csc-titre{margin-bottom:1lh}');
    // 🔴 (Arno, 29/11/2026, 18h01) recherche et annuaire : les coordonnées COLLÉES sous la ligne du nom (plus de hauteur minimale sur cette ligne), la case
    // alignée sur la ligne du nom ; la cible tactile reste le libellé entier (44 px au moins)
    const css18 = [...document.querySelectorAll('style')].map((x) => x.textContent).join('').replace(/\s+/g, ' ');
    expect(css18).not.toContain('.csc-choix .csc-l1{min-height');
    expect(css18).toContain('.csc-choix input{width:22px;height:22px;flex:0 0 auto;font-size:inherit;margin:calc((1.3em - 22px) / 2) 0 0}');
    expect(css18).toContain('.csc-choix{display:flex;align-items:flex-start;gap:10px;min-height:44px;');
    expect(container.textContent).not.toContain('Contact(s) syndic de cette copropriété');
    const c = $('[data-csc-rattache="7"] [data-csc-contact="7"]');
    // (13h46, point 1) une grille : la ligne du nom, l'action (sa propre colonne, à droite, sur la hauteur du contact), puis les coordonnées
    const lignes = [...c.children].map((x) => [x.className, x.textContent]);
    expect(lignes).toEqual([['csc-l1', 'M. Jean _TEST MULTI · Comptable'], ['csc-droite', '−'],
      // (16h49, point 1) chaque ligne : « Téléphone : » / « E-mail : », la valeur, puis SON libellé à droite
      ['csc-coord', 'Téléphone :06 99 99 00 01Portable'], ['csc-coord', 'Téléphone :01 40 00 00 02Ligne directe'], ['csc-coord', 'E-mail :jean@cabinet.testEmail direct'], ['csc-coord', 'E-mail :compta@cabinet.testEmail service']]);
    // le « − » à droite, dès la ligne 1 (la colonne de l'action commence à la 1re ligne et couvre le contact)
    expect((c.querySelector('.csc-droite') as HTMLElement).style.gridRow).toBe('1 / span 5');
    expect(c.querySelector('.csc-droite [data-csc-detacher="7"]')).not.toBeNull();
    expect(c.querySelectorAll('[data-csc-tel]')).toHaveLength(2);
    expect(c.querySelectorAll('[data-csc-mail]')).toHaveLength(2);
  });

  it('🔴 (Arno, 29/11/2026, 13h46, point 1) les coordonnées partent du bord du NOM, à droite du badge ; ce bord est le même pour tous les contacts du bloc (colonnes partagées) ; écran étroit : badge au-dessus, tout au même bord gauche', async () => {
    const { CSS_CONTACT_EN_LIGNES } = await import('./ContactsSyndicCopropriete');
    const css = CSS_CONTACT_EN_LIGNES.replace(/\s+/g, ' ');
    expect(css).toContain('.csc-contact{display:grid;grid-template-columns:max-content minmax(0,1fr) auto;');
    expect(css).toContain('.csc-l1{grid-column:2;grid-row:1;min-width:0}');
    expect(css).toContain('.csc-coord{grid-column:2;');
    expect(css).toContain('ul.csc-grille > li{grid-column:1 / -1;display:grid;grid-template-columns:subgrid}');
    expect(css).toContain('ul.csc-grille > li > .csc-contact{grid-column:1 / -1;grid-template-columns:subgrid}');
    expect(css).toContain('@media (max-width: 600px){ ul.csc-grille,.csc-contact{grid-template-columns:minmax(0,1fr) auto}');
    rendre([CLAIRE, PAUL]);
    expect($('[data-csc-rattache="5"]').closest('ul')!.className).toBe('fcp-liste csc-grille');
  });

  it('🔴 (Arno, 29/11/2026, 16h49, point 1) le libellé de chaque coordonnée (Standard, Ligne directe, Portable… ou personnalisé) aligné à DROITE sur sa ligne ; sans libellé : rien ; le « − » reste en haut à droite', async () => {
    const C = { id: 9, civilite: 'Mme', prenom: 'Léa', nom: '_test', titre: 'Comptable', coordonnees: [
      { sorte: 'telephone' as const, libelle: 'Standard', valeur: '0145635435' }, { sorte: 'telephone' as const, libelle: null, valeur: '0699990009' },
      { sorte: 'email' as const, libelle: 'Mon perso', valeur: 'lea@cabinet.test' }] };
    rendre([C]);
    const lignes = [...$('[data-csc-contact="9"]').querySelectorAll('.csc-coord')].map((l) => [l.querySelector('.csc-libelle')!.textContent, l.querySelector('.csc-valeur')!.textContent,
      l.querySelector('[data-csc-etiquette]')?.textContent ?? null]);
    expect(lignes).toEqual([['Téléphone :', '01 45 63 54 35', 'Standard'], ['Téléphone :', '06 99 99 00 09', null], ['E-mail :', 'lea@cabinet.test', 'Mon perso']]);
    expect($('[data-csc-contact="9"] .csc-droite').textContent).toBe('−');
    const { CSS_CONTACT_EN_LIGNES } = await import('./ContactsSyndicCopropriete');
    expect(CSS_CONTACT_EN_LIGNES.replace(/\s+/g, ' ')).toContain('.csc-etiquette{grid-column:3;justify-self:end;text-align:right;');
  });
  it('🔴 (Arno, 29/11/2026, 16h16, point 3) une ligne d’espace vide entre le dernier contact et « + Créer/Rattacher un contact syndic »', () => {
    rendre([CLAIRE, PAUL]);
    const css = [...document.querySelectorAll('style')].map((x) => x.textContent).join('').replace(/\s+/g, ' ');
    expect(css).toContain('[data-fcp-gestionnaires] > ul.csc-grille ~ [data-csc-ouvrir]{margin-top:1.5em}');
    const racine = document.querySelector('[data-fcp-gestionnaires]')!;
    expect(racine.querySelector(':scope > ul.csc-grille ~ [data-csc-ouvrir]')).not.toBeNull();
  });
  it('🔴 (Arno, 29/11/2026, 13h46, point 2) interligne RESSERRÉ dans un contact, espace plus GRAND entre deux contacts', async () => {
    const { CSS_CONTACT_EN_LIGNES } = await import('./ContactsSyndicCopropriete');
    const css = CSS_CONTACT_EN_LIGNES.replace(/\s+/g, ' ');
    expect(css).toContain('.csc-contact{line-height:1.3;row-gap:0}');
    expect(css).toContain('ul.csc-grille{row-gap:14px}');
    expect(css).toContain('ul.csc-grille > li{padding:0;margin:0}');
  });

  it('🔴 (Arno, 29/11/2026, 13h46, point 3) « Téléphone : » / « E-mail : » devant chaque ligne (libellé discret, valeur normale), les valeurs dans une colonne de largeur fixe', async () => {
    const MULTI = { id: 8, civilite: null, prenom: 'Zoé', nom: '_test', titre: null, coordonnees: [{ sorte: 'telephone' as const, libelle: null, valeur: '0699990008' },
      { sorte: 'email' as const, libelle: null, valeur: 'zoe@cabinet.test' }] };
    rendre([MULTI]);
    const lignes = [...$('[data-csc-contact="8"]').querySelectorAll('.csc-coord')].map((x) => [x.querySelector('.csc-libelle')!.textContent, x.querySelector('.csc-valeur')!.textContent]);
    expect(lignes).toEqual([['Téléphone :', '06 99 99 00 08'], ['E-mail :', 'zoe@cabinet.test']]);
    // la valeur garde ses repères (les autres écrans et la recherche la lisent seule)
    expect($('[data-csc-contact="8"] [data-csc-tel]').textContent).toBe('06 99 99 00 08');
    expect($('[data-csc-contact="8"] [data-csc-mail]').textContent).toBe('zoe@cabinet.test');
    const { CSS_CONTACT_EN_LIGNES } = await import('./ContactsSyndicCopropriete');
    const css = CSS_CONTACT_EN_LIGNES.replace(/\s+/g, ' ');
    expect(css).toContain('.csc-coord{display:grid;grid-template-columns:5.6em minmax(0,1fr) auto;column-gap:.35em;align-items:baseline}');
    expect(css).toContain('.csc-libelle{color:var(--color-svv-muted);font-size:.85em;white-space:nowrap}');
  });

  it('🔴 (point 2) la MÊME présentation (ContactEnLignes collé, ad79b73e) dans la liste du formulaire', async () => {
    rendre();
    await ouvrir();
    const r5 = $('[data-csc-contact-choix="5"] [data-csc-contact="5"]');
    expect([...r5.children].map((x) => x.textContent)).toEqual(['Mme Claire TEST · Gestionnaire', 'E-mail :claire@cabinet.test']);
    const r6 = $('[data-csc-contact-choix="6"] [data-csc-contact="6"]');
    expect([...r6.children].map((x) => x.textContent)).toEqual(['Paul ESSAI · Comptable', 'Téléphone :06 99 99 00 01']);
  });

  it('🔴 (Arno, 29/11/2026, 11h50, point 0) chaque résultat SURLIGNE ce qui répond à la recherche (nom, prénom, fonction, téléphone ou e-mail) ; la liste des rattachés, non', async () => {
    vi.useFakeTimers();
    reponse = () => ({ etat: 'ok', syndic: { id: 9, nom: '_TEST SYNDIC CONTACTS' }, contacts: [
      { ...CLAIRE, rattache: true, coordonnees: [{ sorte: 'email' as const, libelle: null, valeur: 'a.jorel+claire@cabinet.test' }] },
      { ...PAUL, rattache: false, nom: 'Jordan' }], total: 2 });
    rendre();
    await ouvrir();
    await taper($('[data-csc-q]'), 'jo');
    await vider();
    const marques = (sel: string) => [...$(sel).querySelectorAll('mark[data-csc-trouve]')].map((m) => [m.closest('[data-csc-mail], [data-csc-tel], strong, .loc-muet')?.tagName ?? '', m.textContent]);
    expect(marques('[data-csc-contact-choix="5"]')).toEqual([['SPAN', 'jo']]); // Claire : par son e-mail a.JOrel…
    expect($('[data-csc-contact-choix="5"] [data-csc-mail]').textContent).toBe('a.jorel+claire@cabinet.test');
    expect(marques('[data-csc-contact-choix="6"]')).toEqual([['STRONG', 'JO']]); // Paul : par son nom JOrdan
    expect($('[data-csc-rattache="5"]').querySelector('mark')).toBeNull();
  });

  it('🔴 (Arno, 29/11/2026, 11h50, point 2 ; 18h20) aucun contact : « Aucun contact du syndic affecté à cette copropriété. » en ROUGE, puis LE bouton du formulaire ROUGE qui pulse ; un contact rattaché : mention retirée, bouton normal', async () => {
    rendre([]);
    expect($('[data-csc-aucun]').textContent).toBe('Aucun contact du syndic affecté à cette copropriété.');
    expect($('[data-csc-aucun]').className).toBe('csc-aucun');
    expect($('[data-csc-aucun]').nextElementSibling!.hasAttribute('data-csc-ouvrir')).toBe(true);
    expect($('[data-csc-ouvrir]').className).toContain('csc-ouvrir--alerte');
    expect($('[data-csc-ouvrir]').hasAttribute('data-csc-ouvrir-alerte')).toBe(true);
    expect(container.textContent).not.toContain('Aucun gestionnaire affecté');
    // le rouge l'emporte sur la trame syndic du bouton (même règle, même animation)
    expect($('[data-csc-ouvrir]').className).toContain('trame-syndic');
    // il reste le même bouton : il ouvre le formulaire
    reponse = () => ({ etat: 'ok', syndic: { id: 9, nom: '_TEST SYNDIC CONTACTS' }, contacts: [{ ...CLAIRE, rattache: false }, { ...PAUL, rattache: false }], total: 2 });
    await ouvrir();
    expect($('[data-csc-formulaire]')).not.toBeNull();
    // affecter un contact : la liste revient avec lui → mention retirée, bouton normal
    await cliquer($('[data-csc-contact-choix="6"] input'));
    await cliquer($('[data-csc-valider]'));
    await cliquer([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Confirmer') as Element);
    await vider();
    expect(posts).toEqual([{ action: 'rattacher-contacts-syndic', contactIds: [6], immeuble: '12 rue _test' }]);
    rendre([CLAIRE, PAUL]); // le parent rend la liste reçue (onChange)
    expect($('[data-csc-aucun]')).toBeNull();
    expect($('[data-csc-ouvrir]').className).not.toContain('csc-ouvrir--alerte');
  });
  it('🔴 (point 2) le CSS : la mention en couleur d’accent avec une ligne d’espace ; le bouton prend LA règle du bouton rouge du point 0 (même sélecteur, même animation)', async () => {
    const src = (await import('node:fs')).readFileSync(`${process.cwd()}/app/(admin)/admin/(protected)/gestion/ContactsSyndicCopropriete.tsx`, 'utf8').replace(/\s+/g, ' ');
    expect(src).toContain('.csc-aucun{color:var(--color-svv-red);font-weight:700;margin:0 0 1.5em}');
    expect(src).toContain('.csc-creer--alerte,.csc-creer--alerte:hover,.csc-ouvrir--alerte,.csc-ouvrir--alerte:hover,.svv-btn.trame-syndic.csc-ouvrir--alerte{background:var(--color-svv-red);');
    expect(src.match(/animation:ccl-rebond 260ms ease-out, pvv-pulsation 1\.1s ease-in-out 260ms infinite/g)).toHaveLength(1);
  });

  it('(avant le 29/11/2026, 11h50 : « Aucun gestionnaire affecté. ») un contact rattaché : pas de mention', () => {
    rendre([CLAIRE]);
    expect($('[data-csc-aucun]')).toBeNull();
  });

  const saisir = async (el: Element, v: string) => { await act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); }); };
  const champ = (libelle: string) => [...container.querySelectorAll('[data-csc-nouveau] label.fsy-champ')].find((l) => l.querySelector('span')?.textContent === libelle)!
    .querySelector('input, select') as HTMLInputElement;
  const bouton = (texte: string) => [...container.querySelectorAll('[data-csc-nouveau] button')].find((b) => b.textContent === texte) as HTMLElement;
  const ouvrirCreation = async () => { rendre(); await ouvrir(); await cliquer($('[data-csc-creer]')); };

  it('🔴🔴 (Arno, 29/11/2026, 10h53, point 5) le formulaire = LE composant d’édition de contact de la fenêtre syndic, épuré : Titre, Civilité M. / Mme, Prénom, Nom, une ligne téléphone et une ligne e-mail, « + téléphone » / « + e-mail » ; ni « Copier » ni « Écrire »', async () => {
    await ouvrirCreation();
    const f = $('[data-csc-nouveau]');
    expect(f.className).toContain('fsy-epuree');
    expect(f.querySelector('fieldset.fsy-contact-edit legend')!.textContent).toBe('Nouveau contact');
    expect(f.textContent).toContain('Nouveau contact de _TEST SYNDIC CONTACTS — créé dans son annuaire, coché ici ; affecté à « Valider la sélection »'); // (18h20)
    expect([...f.querySelectorAll('.fsy-civilites button')].map((x) => x.textContent)).toEqual(['M.', 'Mme']);
    expect(champ('Prénom')).not.toBeUndefined();
    expect(champ('Nom').value).toBe('');
    expect(f.querySelectorAll('input[aria-label="Téléphone du contact"]')).toHaveLength(1);
    expect(f.querySelectorAll('input[aria-label="E-mail du contact"]')).toHaveLength(1);
    expect(bouton('+ téléphone')).toBeDefined();
    expect(bouton('+ e-mail')).toBeDefined();
    const boutons = [...f.querySelectorAll('button')].map((x) => x.textContent ?? '');
    expect(boutons.filter((t) => t.includes('Copier') || t.includes('Écrire'))).toEqual([]);
    expect(f.querySelector('.slm-case, [data-place-vide]')).toBeNull();
    // 🔴 (Arno, 29/11/2026, 11h50, point 3) plus l'adresse (« Sera rattaché à : 12 rue _test », faux) : la copropriété
    expect(f.querySelector('[data-fsy-rattache]')!.textContent).toBe('Sera rattaché à cette copropriété et ajouté à l’annuaire du syndic');
    expect(f.textContent).not.toContain('Sera rattaché à :');
  });

  it('🔴 (point 5) postes et libellés IDENTIQUES à la fenêtre syndic : Titre = les postes proposés + « Personnalisé… » (intitulé libre) ; libellés de téléphone et d’e-mail', async () => {
    await ouvrirCreation();
    const titre = champ('Titre') as unknown as HTMLSelectElement;
    expect([...titre.options].map((o) => o.textContent)).toEqual(['—', ...TITRES_CONTACT, 'Personnalisé…']);
    await saisir(titre, 'Personnalisé');
    expect(champ('Titre personnalisé')).toBeDefined();
    const [libTel, libMail] = [...container.querySelectorAll('[data-csc-nouveau] .fsy-coord-edit select')] as HTMLSelectElement[];
    expect([...libTel.options].map((o) => o.textContent)).toEqual(['—', ...libellesDe('telephone'), 'Personnalisé…']);
    expect([...libMail.options].map((o) => o.textContent)).toEqual(['—', ...libellesDe('email'), 'Personnalisé…']);
  });

  it('🔴 (point 5 ; 18h20) téléphones ET e-mails MULTIPLES, téléphone mis en paires ; Valider CRÉE dans l’annuaire (sans rattacher) ; le contact apparaît COCHÉ ; affecté à « Valider la sélection »', async () => {
    const ZOE = { id: 77, civilite: 'Mme', prenom: 'Zoé', nom: '_Test Nouvelle', titre: TITRES_CONTACT[1], coordonnees: [{ sorte: 'email' as const, libelle: null, valeur: 'zoe@fictif.test' }] };
    reponsePost = (corps) => (corps.action === 'creer-contact-syndic' ? { etat: 'ok', gestionnaires: [CLAIRE], cree: 77 } : undefined);
    await ouvrirCreation();
    // après la création, l'annuaire relu le porte
    reponse = () => ({ etat: 'ok', syndic: { id: 9, nom: '_TEST SYNDIC CONTACTS' }, contacts: [{ ...CLAIRE, rattache: true }, { ...PAUL, rattache: false }, { ...ZOE, rattache: false }], total: 3 });
    await cliquer(bouton('Mme'));
    await saisir(champ('Prénom'), 'Zoé');
    await saisir(champ('Nom'), '_Test Nouvelle');
    await saisir(champ('Titre'), TITRES_CONTACT[1]);
    await cliquer(bouton('+ téléphone'));
    await cliquer(bouton('+ e-mail'));
    const tels = [...container.querySelectorAll('[data-csc-nouveau] input[aria-label="Téléphone du contact"]')] as HTMLInputElement[];
    const mails = [...container.querySelectorAll('[data-csc-nouveau] input[aria-label="E-mail du contact"]')] as HTMLInputElement[];
    expect([tels.length, mails.length]).toEqual([2, 2]);
    await saisir(tels[0], '0699991009');
    expect(tels[0].value).toBe('06 99 99 10 09');
    await saisir(tels[1], '0140001012');
    await saisir(mails[0], 'zoe@fictif.test');
    await saisir(mails[1], 'service@fictif.test');
    const libs = [...container.querySelectorAll('[data-csc-nouveau] .fsy-coord-edit select')] as HTMLSelectElement[];
    await saisir(libs[0], 'Portable');
    await cliquer(bouton('Valider'));
    await vider();
    expect(posts).toEqual([{ action: 'creer-contact-syndic', immeuble: '12 rue _test', rattacher: false, contact: {
      id: null, titre: TITRES_CONTACT[1], prenom: 'Zoé', nom: '_Test Nouvelle', civilite: 'Mme', tousImmeubles: false, immeubles: [],
      coordonnees: [
        { id: null, sorte: 'telephone', libelle: 'Portable', valeur: '0699991009' }, { id: null, sorte: 'email', libelle: '', valeur: 'zoe@fictif.test' },
        { id: null, sorte: 'telephone', libelle: '', valeur: '0140001012' }, { id: null, sorte: 'email', libelle: '', valeur: 'service@fictif.test' }] } }]);
    expect($('[data-csc-nouveau]')).toBeNull();
    // il rejoint la liste, COCHÉ par défaut ; rien n'est encore affecté
    expect(($('[data-csc-contact-choix="77"] input') as HTMLInputElement).checked).toBe(true);
    expect(posts.filter((x) => x.action === 'rattacher-contacts-syndic')).toEqual([]);
    // « Valider la sélection » : la fenêtre l'annonce, Confirmer l'affecte
    await cliquer($('[data-csc-valider]'));
    expect(document.querySelector('[data-csc-ajoutes]')!.textContent).toBe('Ajoutés : Mme Zoé _TEST NOUVELLE');
    await cliquer([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Confirmer') as Element);
    await vider();
    expect(posts.at(-1)).toEqual({ action: 'rattacher-contacts-syndic', contactIds: [77], immeuble: '12 rue _test' });
  });

  it('🔴 (point 5) bouton ROUGE → le formulaire s’ouvre avec le texte cherché dans « Nom » ; Annuler ne crée rien', async () => {
    rendre();
    await ouvrir();
    expect($('[data-csc-creer]').className).not.toContain('csc-creer--alerte');
    await saisir($('[data-csc-q]'), 'Durand _test');
    // la recherche ne trouve rien : le bouton passe au ROUGE (rebond, pulsation), la liste est vide
    expect($('[data-csc-creer]').hasAttribute('data-csc-creer-alerte')).toBe(true);
    expect($('[data-csc-total]').textContent).toBe('Aucun contact de _TEST SYNDIC CONTACTS ne correspond.');
    await cliquer($('[data-csc-creer]'));
    expect(champ('Nom').value).toBe('Durand _test');
    await cliquer(bouton('Annuler'));
    expect($('[data-csc-nouveau]')).toBeNull();
    expect(posts).toEqual([]);
  });

  it('🔴 (point 3, PUR) la phrase : le nom de la copropriété s’il est saisi, sinon « cette copropriété »', () => {
    expect(phraseRattachement('Résidence _TEST Les Tilleuls ')).toBe('Sera rattaché à la copropriété Résidence _TEST Les Tilleuls et ajouté à l’annuaire du syndic');
    expect(phraseRattachement('   ')).toBe('Sera rattaché à cette copropriété et ajouté à l’annuaire du syndic');
  });

  // 🔴🔴 (Arno, 29/11/2026, 12h04, point 1) un e-mail déjà porté par un contact actif du syndic : le serveur refuse, la fenêtre s'ouvre (trois choix)
  const EXISTANT = { id: 81, civilite: 'Mme', prenom: 'Claire', nom: '_test gestionnaire', titre: 'Gestionnaire', coproprietes: ['12 rue _TEST', '14 rue _TEST'],
    coordonnees: [{ sorte: 'telephone', valeur: '0699991001' }, { sorte: 'telephone', valeur: '0140001001' }, { sorte: 'email', valeur: 'claire@fictif.test' }, { sorte: 'email', valeur: 'compta@fictif.test' }] };
  const creerAvecDoublon = async () => {
    reponsePost = (corps) => (corps.action === 'creer-contact-syndic' && !((corps.contact as { doublonsEmailAcceptes?: string[] }).doublonsEmailAcceptes?.length)
      ? { etat: 'doublon_email', syndic: '_TEST SYNDIC CONTACTS', doublons: [{ email: 'CLAIRE@fictif.test', existant: EXISTANT }], motif: 'déjà utilisée' } : undefined);
    reponse = () => ({ etat: 'ok', syndic: { id: 9, nom: '_TEST SYNDIC CONTACTS' }, contacts: [{ ...CLAIRE, rattache: true }, { ...PAUL, rattache: false },
      { id: 81, civilite: 'Mme', prenom: 'Claire', nom: '_test gestionnaire', titre: 'Gestionnaire', coordonnees: [{ sorte: 'email' as const, libelle: null, valeur: 'claire@fictif.test' }], rattache: false }], total: 3 });
    await ouvrirCreation();
    await saisir(champ('Nom'), '_Test Doublon');
    await saisir(container.querySelector('[data-csc-nouveau] input[aria-label="E-mail du contact"]') as Element, 'CLAIRE@fictif.test');
    await cliquer(bouton('Valider'));
    // l'avertissement ordinaire « aucun téléphone » (non bloquant) passe d'abord
    if (bouton('Valider quand même')) await cliquer(bouton('Valider quand même'));
    await vider();
  };
  it('🔴🔴 (12h04, point 1) refus du serveur → la fenêtre : le contact existant entier (civilité Prénom NOM, fonction, tous ses téléphones par paires, tous ses e-mails), l’adresse en cause en ROUGE, ses copropriétés, trois boutons pleine largeur', async () => {
    await creerAvecDoublon();
    const f = $('[data-doublon-email]');
    expect(f.querySelector('#dbe-titre')!.textContent).toBe('Cette adresse e-mail est déjà utilisée par un contact de _TEST SYNDIC CONTACTS');
    expect([...f.querySelector('[data-csc-contact]')!.children].map((x) => x.textContent)).toEqual([
      'Mme Claire _TEST GESTIONNAIRE · Gestionnaire', 'Téléphone :06 99 99 10 01', 'Téléphone :01 40 00 10 01', 'E-mail :claire@fictif.test', 'E-mail :compta@fictif.test']);
    expect([...f.querySelectorAll('[data-csc-mail-doublon]')].map((x) => x.textContent)).toEqual(['claire@fictif.test']);
    expect(f.querySelector('[data-doublon-copros]')!.textContent).toBe('Rattachée à : 12 rue _TEST · 14 rue _TEST'); // (20h59, point 2) Mme
    expect([...f.querySelectorAll('.dbe-boutons button')].map((b) => [b.textContent, b.className.includes('dbe-bouton')])).toEqual([
      ['Utiliser ce contact existant', true], ['Créer quand même ce nouveau contact', true], ['Annuler', true]]);
    expect(onChange).not.toHaveBeenCalled();
  });
  it('🔴 (12h04, point 1 ; 18h20) « Utiliser ce contact existant » : rien n’est créé ; il est COCHÉ dans la liste, affecté à « Valider la sélection »', async () => {
    await creerAvecDoublon();
    posts.length = 0;
    await cliquer($('[data-doublon-utiliser]'));
    expect(posts).toEqual([]);
    expect($('[data-doublon-email]')).toBeNull();
    expect($('[data-csc-nouveau]')).toBeNull();
    expect(($('[data-csc-contact-choix="81"] input') as HTMLInputElement).checked).toBe(true);
    await cliquer($('[data-csc-valider]'));
    await cliquer([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Confirmer') as Element);
    await vider();
    expect(posts).toEqual([{ action: 'rattacher-contacts-syndic', contactIds: [81], immeuble: '12 rue _test' }]);
  });
  it('🔴 (12h04, point 1) « Créer quand même ce nouveau contact » : la même saisie, l’e-mail confirmé — créé', async () => {
    await creerAvecDoublon();
    posts.length = 0;
    await cliquer($('[data-doublon-creer]'));
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ action: 'creer-contact-syndic', rattacher: false, contact: { nom: '_Test Doublon', doublonsEmailAcceptes: ['CLAIRE@fictif.test'] } });
    expect($('[data-doublon-email]')).toBeNull();
    expect($('[data-csc-nouveau]')).toBeNull();
  });
  it('🔴 (12h04, point 1) « Annuler » : retour au formulaire, la saisie conservée, rien n’est envoyé', async () => {
    await creerAvecDoublon();
    posts.length = 0;
    await cliquer($('[data-doublon-annuler]'));
    expect($('[data-doublon-email]')).toBeNull();
    expect(champ('Nom').value).toBe('_Test Doublon');
    expect((container.querySelector('[data-csc-nouveau] input[aria-label="E-mail du contact"]') as HTMLInputElement).value).toBe('CLAIRE@fictif.test');
    expect(posts).toEqual([]);
  });

  it('le pré-remplissage (PUR) : un e-mail, un numéro, sinon le nom', () => {
    expect(nouveauDepuisRecherche('zoe@fictif.test').email).toBe('zoe@fictif.test');
    expect(nouveauDepuisRecherche('06 99 99 10 09').telephone).toBe('06 99 99 10 09');
    expect(nouveauDepuisRecherche('Durand').nom).toBe('Durand');
  });
});

/**
 * 🔴🔴 (Arno, 29/11/2026, 16h49, point 2) « Annuaire / contacts du syndic » : la liste complète des contacts actifs du syndic, cases cochées pour ceux déjà
 * affectés ; « Valider la sélection » ; une sélection changée → la fenêtre (la copropriété, TOUTES ses adresses, ajoutés, retirés) ; « Confirmer » : les
 * gestes existants (rattacher, « − ») au niveau de la copropriété ; « Annuler » : rien.
 */
describe('🔴🔴 (16h49, point 2) « Annuaire / contacts du syndic »', () => {
  const ouvrirAnnuaire = async () => {
    act(() => root.render(createElement(ContactsSyndicCopropriete, { immeuble: '12 rue _test', copropriete: 'Résidence _TEST', syndicNom: '_TEST SYNDIC CONTACTS', gestionnaires: [CLAIRE], onChange,
      adresses: ['12 rue _TEST', '14 rue _TEST', '12 rue _TEST'] })));
    await ouvrir();
  };
  const fen = () => document.querySelector('[data-fenetre-carte]') as HTMLElement | null;
  const boutonFen = (t: string) => [...(fen()?.querySelectorAll('button') ?? [])].find((b) => b.textContent === t) as HTMLElement;
  it('(18h20) LE bouton du formulaire unique, pleine largeur et en trame syndic ; la liste COMPLÈTE (tous=1), cases cochées pour les contacts affectés', async () => {
    await ouvrirAnnuaire();
    const b = $('[data-csc-ouvrir]');
    expect(b.textContent).toBe('Annuaire / créer / rattacher contact syndic');
    expect(b.className).toContain('fcp-bouton-plein');
    expect(b.className).toContain('trame-syndic');
    expect(gets.at(-1)).toContain('contactsSyndic=12%20rue%20_test&q=&tous=1');
    const cases = [...container.querySelectorAll('[data-csc-contact-choix]')].map((l) => [l.getAttribute('data-csc-contact-choix'), (l.querySelector('input') as HTMLInputElement).checked]);
    expect(cases).toEqual([['5', true], ['6', false]]);
    expect($('[data-csc-contact-choix="6"] .csc-contact')).not.toBeNull(); // présentés comme au point 1
  });
  it('🔴 (décision d’Arno, 29/11/2026) rien de changé : « Valider la sélection » GRISÉ (sa couleur gardée), rien n’est envoyé ; une case changée l’active, la remettre le regrise ; un espace le sépare de « Créer »', async () => {
    await ouvrirAnnuaire();
    const v = () => $('[data-csc-valider]') as HTMLButtonElement;
    expect([v().disabled, v().className.includes('svv-btn-primary')]).toEqual([true, true]);
    await cliquer($('[data-csc-contact-choix="6"] input'));
    expect(v().disabled).toBe(false);
    await cliquer($('[data-csc-contact-choix="6"] input'));
    expect(v().disabled).toBe(true);
    expect([fen(), posts]).toEqual([null, []]);
    expect([...document.querySelectorAll('style')].map((x) => x.textContent).join('').replace(/\s+/g, ' ')).toContain('.csc-boutons-pile > .csc-valider{margin-top:.75em}');
  });
  it('ajout et retrait : la fenêtre (la copropriété et TOUTES ses adresses, ajoutés, retirés) ; Annuler : rien ; Confirmer : rattacher PUIS « − », par les gestes existants', async () => {
    await ouvrirAnnuaire();
    await cliquer($('[data-csc-contact-choix="5"] input'));
    await cliquer($('[data-csc-contact-choix="6"] input'));
    await cliquer($('[data-csc-valider]'));
    expect(posts).toEqual([]);
    expect(fen()!.querySelector('h2')!.textContent).toBe('Modifier les contacts affectés ?');
    expect(fen()!.textContent).toContain('Cette modification change les contacts du syndic affectés à la copropriété Résidence _TEST et à toutes ses adresses : 12 rue _TEST ; 14 rue _TEST.');
    expect(fen()!.querySelector('[data-csc-ajoutes]')!.textContent).toBe('Ajoutés : Paul ESSAI');
    expect(fen()!.querySelector('[data-csc-retires]')!.textContent).toBe('Retirés : Mme Claire TEST');
    await cliquer(boutonFen('Annuler'));
    expect([fen(), posts]).toEqual([null, []]);
    expect(($('[data-csc-contact-choix="6"] input') as HTMLInputElement).checked).toBe(true); // la sélection est gardée
    await cliquer($('[data-csc-valider]'));
    await cliquer(boutonFen('Confirmer'));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(posts).toEqual([
      { action: 'rattacher-contacts-syndic', contactIds: [6], immeuble: '12 rue _test' },
      { action: 'detacher-contact-syndic', contactId: 5, immeuble: '12 rue _test' }]);
    expect(container.querySelector('[data-csc-formulaire]')).toBeNull();
  });
});
