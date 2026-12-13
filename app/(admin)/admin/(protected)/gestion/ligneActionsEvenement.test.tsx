// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EvenementsDuBien } from './EvenementsDuBien';
import { FriseAvancement } from './FriseAvancement';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) LA LIGNE « URGENCE » PORTE LES OUTILS DE L'ÉVÉNEMENT — POINT 1 ═══════════════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « Il faut que les fonctions du bloc 2 [Retirés de la frise, Interventions Monga de cet
 * événement, Modifier les informations de l'événement] soient intégrées dans la ligne de la copie 3 [ligne URGENCE]. La
 * fonction retirés de la frise ne doit être affichée que s'il y a eu des retraits, si aucun retrait ne pas afficher, pareil
 * pour la fonction "interventions Monga…". Si les 3 fonctions doivent être affichées, bien les séparer sur cette ligne.
 * L'objectif est de rendre le bloc frise d'un événement plus compact sur la hauteur. »
 *
 * Avec le VRAI bloc « Événements », la VRAIE frise et des routes simulées (rien n'est écrit, tout est « _TEST ») :
 *   · « Retirés de la frise (N) » : absent à 0, présent dès 1 — et il quitte la ligne quand le dernier est remis ;
 *   · « Interventions Monga de cet événement » : absent sans intervention, présent avec (reliée, ou déliée) ;
 *   · « Modifier les informations de l'événement » : toujours là, quoi qu'il arrive à la frise ;
 *   · les trois sont des boutons distincts, sur la ligne de l'urgence, à droite, dans cet ordre ;
 *   · leur panneau s'ouvre SOUS la ligne, avec le contenu et les gestes d'avant (mêmes routes, mêmes corps) ;
 *   · le bloc qui les portait sous la frise n'existe plus.
 * À l'œil (alignement à droite, repli au téléphone, hauteur gagnée) : `.captures/creer-evenement-bouton/9-verif-bloc-compact.mjs`.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => corps }) as unknown as Response;

type Etape = Record<string, unknown>;
const etape = (id: number, p: Etape = {}): Etape => ({
  id, reference: null, type: 'note', survenuLe: '2026-12-10 18:30:00', heureConnue: true, jourConnu: true,
  heureFin: null, numero: null, rang: null, montantCents: null, texte: '_TEST note', auteur: 'Arnaud JOREL', source: 'manuelle',
  certitude: 'fiable', statut: 'vif', messageId: null, aEuUnMail: false, filId: null, pieceNom: null, creeParLibelle: 'Arnaud JOREL',
  creeLe: '2026-12-10 18:30:05', titre: null, rangDevis: null, rangPose: null, poseChoisie: false, ...p,
});
const retiree = (id: number, texte: string): Etape => etape(id, {
  texte, statut: 'retire', retireLe: '2026-12-10 20:12:00', retireParLibelle: 'Arnaud JOREL',
});
const monga = (id: number, reference: string): Etape => etape(id, {
  reference, type: 'prise_rdv', source: 'monga', texte: null, auteur: null, creeParLibelle: null,
});

const EVT = (id: number, objet: string, ouvertLe: string, closLe: string | null = null) => ({
  id, reference: `GES-2026-0000${id}`, objet, etat: 'a_traiter', ouvertLe, traiteLe: null, closLe, clos: closLe !== null,
  nbEtapes: 1, derniereEtapeType: null, derniereEtapeLe: null, mongaRefs: [], urgence: 'normale', categorie: null,
  ouvreur: { sorte: 'utilisateur', cle: 'u2', nom: 'Arnaud JOREL' },
  periodes: [{ du: ouvertLe, au: closLe }],
});
const A = EVT(40, '_TEST A — ligne d’actions', '2026-12-10T17:56:37+01:00');
const B = EVT(41, '_TEST B — ligne d’actions', '2026-12-10T18:09:38+01:00');
const C = EVT(12, '_TEST C — clos', '2026-11-02T09:00:00+01:00', '2026-11-20T12:00:00+01:00');

interface Frise { etapes: Etape[]; retirees: Etape[]; deliees: string[]; panne?: boolean; attente?: Promise<void> }
let hote: HTMLDivElement;
let racine: Root;
let evenements: unknown[];
let frises: Record<number, Frise>;
let appels: { url: string; methode: string; corps: unknown }[];

beforeEach(() => {
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  Element.prototype.scrollIntoView = vi.fn();
  evenements = [A];
  frises = { 40: { etapes: [], retirees: [], deliees: [] }, 41: { etapes: [], retirees: [], deliees: [] }, 12: { etapes: [], retirees: [], deliees: [] } };
  appels = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    const methode = (init?.method ?? 'GET').toUpperCase();
    const corps = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
    appels.push({ url: u, methode, corps });
    if (u.startsWith('/api/admin/gestion/biens/evenements')) return json({ etat: 'ok', evenements });
    /* la « base » : remettre un élément retiré le rend à la frise */
    const correction = /\/etapes\/(\d+)\/correction$/.exec(u);
    if (correction && methode === 'PATCH' && corps?.geste === 'remettre') {
      for (const f of Object.values(frises)) {
        const e = f.retirees.find((x) => x.id === Number(correction[1]));
        if (e) { f.retirees = f.retirees.filter((x) => x !== e); f.etapes = [...f.etapes, { ...e, statut: 'vif' }]; }
      }
      return json({ etat: 'ok', message: 'Remis dans la frise.' });
    }
    const frise = /\/evenements\/(\d+)\/frise/.exec(u);
    if (frise && methode === 'GET') {
      const f = frises[Number(frise[1])];
      if (f.attente) await f.attente;
      if (f.panne) return json({ etat: 'erreur', erreur: 'Frise indisponible.' });
      return json({ etat: 'ok', ouvert: frise[1] !== '12', ouvertLe: A.ouvertLe, ouvreur: A.ouvreur, ouvertureCreeeLe: '2026-12-10 17:56:37',
        correction: true, evenementReference: `GES-2026-0000${frise[1]}`, etapes: f.etapes, retirees: f.retirees, deliees: f.deliees });
    }
    if (/\/evenements\/\d+$/.test(u) && methode === 'GET') {
      return json({ evenementId: 40, reference: A.reference, objet: A.objet, demandeurNom: null, demandeurEmail: null, adresseLibre: null,
        etat: 'a_traiter', categorie: null, urgence: 'normale', ouvertLe: A.ouvertLe, ouvertPar: null, traiteLe: null, traitePar: null });
    }
    return json({ ok: true, etat: 'ok', message: 'Fait.' });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); }); };
const monter = async () => {
  await act(async () => { racine.render(createElement(EvenementsDuBien, { lotCle: '900', onEvenementCree: vi.fn() } as never)); });
  await attendre();
};
const clic = async (el: Element | null | undefined) => {
  expect(el, 'élément à cliquer').toBeTruthy();
  await act(async () => { (el as HTMLElement).click(); });
  await attendre();
};
const carte = (objet: string) => [...hote.querySelectorAll('.evb > .evb-liste > .evb-item')]
  .find((c) => c.querySelector('.evb-objet')?.textContent === objet) as HTMLElement;
const ligne = (c: HTMLElement) => c.querySelector('.evb-ligne-actions') as HTMLElement;
const boutonsDeLaLigne = (c: HTMLElement) => [...ligne(c).querySelectorAll('.evb-actions button')] as HTMLButtonElement[];
const bouton = (c: HTMLElement, debut: string) => boutonsDeLaLigne(c).find((b) => (b.textContent ?? '').startsWith(debut));
const MODIFIER = 'Modifier les informations de l’événement';
const INTERVENTIONS = 'Interventions Monga de cet événement';

describe('🔴🔴 « Retirés de la frise (N) » : affiché UNIQUEMENT s’il y a eu des retraits', () => {
  it('aucun retrait : le bouton n’est pas là — nulle part dans le bloc', async () => {
    await monter();
    expect(bouton(carte(A.objet), 'Retirés de la frise')).toBeUndefined();
    expect(hote.textContent).not.toContain('Retirés de la frise');
  });

  it.each([[1], [2], [38]])('%i retrait(s) : le bouton est sur la ligne, et il dit le nombre', async (n) => {
    frises[40].retirees = Array.from({ length: n }, (_, i) => retiree(500 + i, `_TEST note retirée ${i + 1}`));
    await monter();
    const b = bouton(carte(A.objet), 'Retirés de la frise');
    expect(b?.textContent).toBe(`Retirés de la frise (${n})`);
    expect(b?.getAttribute('aria-expanded')).toBe('false');
  });

  it('quand le dernier élément retiré est remis dans la frise, le bouton quitte la ligne — et son panneau avec lui', async () => {
    frises[40].retirees = [retiree(546, '_TEST note retirée')];
    await monter();
    await clic(bouton(carte(A.objet), 'Retirés de la frise'));
    expect(carte(A.objet).querySelector('[data-panneau-outil="retires"]')).not.toBeNull();
    await clic([...carte(A.objet).querySelectorAll('[data-panneau-outil="retires"] button')].find((b) => b.textContent?.trim() === 'Remettre dans la frise'));
    expect(bouton(carte(A.objet), 'Retirés de la frise')).toBeUndefined();
    expect(carte(A.objet).querySelector('[data-panneau-outil="retires"]')).toBeNull();
    /* et s'il revient (un nouvel élément retiré), il revient FERMÉ */
    frises[40].retirees = [retiree(547, '_TEST autre note retirée')];
    await act(async () => { racine.unmount(); });
    racine = createRoot(hote);
    await monter();
    expect(bouton(carte(A.objet), 'Retirés de la frise')?.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('🔴🔴 « Interventions Monga de cet événement » : affiché UNIQUEMENT si l’événement en a', () => {
  it('aucune intervention : le bouton n’est pas là', async () => {
    frises[40].etapes = [etape(601)];   // une note à la main, sans référence Monga
    await monter();
    expect(bouton(carte(A.objet), INTERVENTIONS)).toBeUndefined();
    expect(hote.textContent).not.toContain(INTERVENTIONS);
  });

  it('une intervention reliée : le bouton est sur la ligne', async () => {
    frises[40].etapes = [monga(602, 'MNG-25126')];
    await monter();
    expect(bouton(carte(A.objet), INTERVENTIONS)?.textContent).toBe(INTERVENTIONS);
  });

  it('une intervention DÉLIÉE compte aussi : sans le bouton, « Relier à nouveau » serait inatteignable', async () => {
    frises[40].deliees = ['MNG-25200'];
    await monter();
    await clic(bouton(carte(A.objet), INTERVENTIONS));
    const panneau = carte(A.objet).querySelector('[data-panneau-outil="interventions"]') as HTMLElement;
    expect(panneau.textContent).toContain('MNG-25200 — déliée de cet événement');
    expect([...panneau.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual(['Relier MNG-25200 à nouveau']);
  });
});

describe('🔴🔴 « Modifier les informations de l’événement » : TOUJOURS là', () => {
  it('sans aucun des deux autres : il est le seul bouton à droite de l’urgence', async () => {
    await monter();
    expect(boutonsDeLaLigne(carte(A.objet)).map((b) => b.textContent)).toEqual([MODIFIER]);
  });

  it('avec les deux autres : il reste, en dernier', async () => {
    frises[40] = { etapes: [monga(602, 'MNG-25126')], retirees: [retiree(546, '_TEST')], deliees: [] };
    await monter();
    expect(boutonsDeLaLigne(carte(A.objet)).map((b) => b.textContent)).toEqual(['Retirés de la frise (1)', INTERVENTIONS, MODIFIER]);
  });

  it('pendant que la frise se lit, et si elle ne répond pas : il est là quand même — il ne dépend pas d’elle', async () => {
    let lacher: () => void = () => undefined;
    frises[40].attente = new Promise<void>((r) => { lacher = r; });
    await monter();
    expect(carte(A.objet).textContent).toContain('Lecture de la frise…');
    expect(boutonsDeLaLigne(carte(A.objet)).map((b) => b.textContent)).toEqual([MODIFIER]);
    expect(ligne(carte(A.objet)).querySelector('.gurg')).not.toBeNull();
    frises[40].panne = true;
    await act(async () => { lacher(); });
    await attendre();
    expect(carte(A.objet).textContent).toContain('Frise indisponible.');
    expect(boutonsDeLaLigne(carte(A.objet)).map((b) => b.textContent)).toEqual([MODIFIER]);
  });

  it('formulaire ouvert, panneaux ouverts : il est toujours sur la ligne', async () => {
    frises[40] = { etapes: [monga(602, 'MNG-25126')], retirees: [retiree(546, '_TEST')], deliees: [] };
    await monter();
    await clic(bouton(carte(A.objet), 'Retirés de la frise'));
    await clic(bouton(carte(A.objet), INTERVENTIONS));
    await clic(bouton(carte(A.objet), MODIFIER));
    expect(carte(A.objet).querySelector('[data-formulaire-evenement]')).not.toBeNull();
    expect(boutonsDeLaLigne(carte(A.objet)).map((b) => b.textContent)).toEqual(['Retirés de la frise (1)', INTERVENTIONS, MODIFIER]);
    expect(boutonsDeLaLigne(carte(A.objet)).map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'true', 'true']);
  });
});

describe('🔴🔴 les trois sont sur la ligne de l’urgence, à droite, nettement séparés', () => {
  beforeEach(() => { frises[40] = { etapes: [monga(602, 'MNG-25126')], retirees: [retiree(546, '_TEST'), retiree(547, '_TEST')], deliees: [] }; });

  it('la ligne : l’urgence d’abord, puis le groupe des boutons — une seule ligne pour les deux', async () => {
    await monter();
    const l = ligne(carte(A.objet));
    expect([...l.children].map((x) => x.className)).toEqual(['gurg gurg--compact', 'evb-actions']);
    expect(l.querySelector('.gurg-legende')?.textContent).toBe('Urgence');
    expect([...l.querySelectorAll('.gurg button')].map((b) => b.textContent)).toEqual(['Normal', 'Intermédiaire', 'Urgent']);
    /* la ligne suit l'en-tête de l'événement : rien entre les deux */
    expect(l.previousElementSibling?.classList.contains('evb-tete')).toBe(true);
  });

  it('trois boutons DISTINCTS, dans l’ordre d’Arno, au même style discret (une seule classe pour les trois)', async () => {
    await monter();
    const b = boutonsDeLaLigne(carte(A.objet));
    expect(b.map((x) => x.textContent)).toEqual(['Retirés de la frise (2)', INTERVENTIONS, MODIFIER]);
    expect(b.every((x) => x.tagName === 'BUTTON' && x.getAttribute('type') === 'button')).toBe(true);
    expect(new Set(b.map((x) => x.className))).toEqual(new Set(['evb-modifier']));
    expect(new Set(b).size).toBe(3);
  });

  it('la feuille : le groupe est poussé à DROITE, les boutons sont espacés, et la ligne se replie au téléphone', async () => {
    await monter();
    /* la feuille, sans ses commentaires, découpée règle par règle : le sélecteur EXACT → ses déclarations */
    const feuille = (hote.querySelector('.evb style')?.textContent ?? '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
    const regles = new Map<string, string>();
    for (const m of feuille.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (!regles.has(m[1].trim())) regles.set(m[1].trim(), m[2].trim());
    const regle = (selecteur: string) => regles.get(selecteur) ?? '';
    expect(regle('.evb-actions')).toContain('margin-left:auto');
    expect(regle('.evb-actions')).toContain('justify-content:flex-end');
    expect(regle('.evb-actions')).toContain('flex-wrap:wrap');
    expect(Number(/gap:\d+px (\d+)px/.exec(regle('.evb-actions'))?.[1])).toBeGreaterThanOrEqual(8);   // l'espace entre deux boutons
    expect(regle('.evb-ligne-actions')).toContain('display:flex');
    expect(regle('.evb-ligne-actions')).toContain('flex-wrap:wrap');
    /* chaque bouton a sa bordure : deux libellés voisins ne se confondent pas ; cible tactile de 44 px */
    expect(regle('.evb-modifier')).toContain('border:1px solid var(--color-svv-line)');
    expect(regle('.evb-modifier')).toContain('min-height:44px');
    /* les emplacements que la frise remplit n'ont pas de boîte : vides, ils ne prennent ni place ni espace */
    expect(regle('.evb-outils,.evb-panneaux-frise')).toContain('display:contents');
  });

  it('🔴 le bloc qui les portait SOUS la frise n’existe plus : la frise est la dernière chose de la carte', async () => {
    await monter();
    const c = carte(A.objet);
    expect(c.querySelector('details')).toBeNull();
    expect(c.querySelector('.pce-retires, .pce-outils, .evb-gestes')).toBeNull();
    expect(c.lastElementChild?.classList.contains('evb-frise')).toBe(true);
    expect([...(c.lastElementChild as HTMLElement).children].map((x) => x.tagName)).toEqual(['SECTION']);
    const frise = c.querySelector('section.fav') as HTMLElement;
    expect(frise.textContent).not.toContain('Retirés de la frise');
    expect(frise.textContent).not.toContain(INTERVENTIONS);
    /* un seul exemplaire de chacun dans toute la carte */
    for (const mot of ['Retirés de la frise (2)', INTERVENTIONS, MODIFIER]) expect((c.textContent ?? '').split(mot)).toHaveLength(2);
  });
});

describe('🔴🔴 leur panneau s’ouvre SOUS la ligne, avec le même contenu et les mêmes gestes', () => {
  beforeEach(() => {
    frises[40] = { etapes: [monga(602, 'MNG-25126')], deliees: ['MNG-25200'],
      retirees: [retiree(546, '_TEST première note retirée'), etape(548, { type: 'devis_recu', statut: 'retire', reference: 'MNG-25126', source: 'monga', texte: null })] };
  });
  const panneaux = (c: HTMLElement) => c.querySelector('.evb-panneaux') as HTMLElement;

  it('fermés : aucun panneau, et l’emplacement ne contient rien', async () => {
    await monter();
    expect(panneaux(carte(A.objet)).querySelector('[data-panneau-outil], [data-formulaire-evenement]')).toBeNull();
    expect(panneaux(carte(A.objet)).textContent).toBe('');
  });

  it('l’emplacement des panneaux est ENTRE la ligne et la frise', async () => {
    await monter();
    const c = carte(A.objet);
    expect([...c.children].map((x) => x.className)).toEqual(['evb-tete', 'evb-ligne-actions', 'evb-panneaux', 'evb-frise']);
  });

  it('« Retirés de la frise » : la liste des éléments retirés, chacun avec « Remettre dans la frise » — et le clic part par la route de correction', async () => {
    await monter();
    const c = carte(A.objet);
    await clic(bouton(c, 'Retirés de la frise'));
    const b = bouton(c, 'Retirés de la frise') as HTMLButtonElement;
    const p = panneaux(c).querySelector('[data-panneau-outil="retires"]') as HTMLElement;
    expect(b.getAttribute('aria-expanded')).toBe('true');
    expect(b.getAttribute('aria-controls')).toBe(p.id);
    expect(p.getAttribute('aria-label')).toBe('Retirés de la frise (2)');
    const lignes = [...p.querySelectorAll('li.pce-retire')] as HTMLElement[];
    expect(lignes).toHaveLength(2);
    expect(lignes[0].querySelector('.pce-retire-nom')?.textContent).toContain('Note — point');
    expect(lignes[1].querySelector('.pce-retire-nom')?.textContent).toContain('Devis reçu — carte');
    expect(lignes[1].querySelector('.pce-retire-nom')?.textContent).toContain('MNG-25126');
    expect(lignes.map((l) => l.querySelector('button')?.textContent?.trim())).toEqual(['Remettre dans la frise', 'Remettre dans la frise']);
    await clic(lignes[0].querySelector('button'));
    expect(appels.filter((a) => a.methode === 'PATCH')).toEqual([
      { url: '/api/admin/gestion/etapes/546/correction', methode: 'PATCH', corps: { geste: 'remettre' } },
    ]);
    /* la frise s'est relue : il en reste un, le panneau est resté ouvert */
    expect(bouton(carte(A.objet), 'Retirés de la frise')?.textContent).toBe('Retirés de la frise (1)');
    expect(panneaux(carte(A.objet)).querySelectorAll('li.pce-retire')).toHaveLength(1);
  });

  it('un second clic sur le bouton referme son panneau', async () => {
    await monter();
    await clic(bouton(carte(A.objet), 'Retirés de la frise'));
    await clic(bouton(carte(A.objet), 'Retirés de la frise'));
    expect(panneaux(carte(A.objet)).querySelector('[data-panneau-outil="retires"]')).toBeNull();
    expect(bouton(carte(A.objet), 'Retirés de la frise')?.getAttribute('aria-expanded')).toBe('false');
    expect(bouton(carte(A.objet), 'Retirés de la frise')?.hasAttribute('aria-controls')).toBe(false);
  });

  it('« Interventions Monga » : délier (après la confirmation en clair) et relier à nouveau — par la route Monga, comme avant', async () => {
    await monter();
    const c = carte(A.objet);
    await clic(bouton(c, INTERVENTIONS));
    const p = panneaux(c).querySelector('[data-panneau-outil="interventions"]') as HTMLElement;
    const mots = () => [...p.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(mots()).toEqual(['Délier MNG-25126 de cet événement', 'Relier MNG-25200 à nouveau']);
    await clic([...p.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Délier MNG-25126 de cet événement'));
    /* la confirmation dit ce qui va se passer, et nomme l'événement ; rien n'est encore parti */
    const confirme = p.querySelector('[role="alertdialog"]') as HTMLElement;
    expect(confirme.getAttribute('aria-label')).toBe('Délier MNG-25126 ?');
    expect(confirme.textContent).toContain('GES-2026-000040');
    expect(appels.filter((a) => a.methode === 'POST' && a.url === '/api/admin/gestion/monga')).toEqual([]);
    await clic([...confirme.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Délier MNG-25126'));
    expect(appels.filter((a) => a.url === '/api/admin/gestion/monga')).toEqual([
      { url: '/api/admin/gestion/monga', methode: 'POST', corps: { reference: 'MNG-25126', delier: true, depuis: 'frise' } },
    ]);
    await clic([...carte(A.objet).querySelectorAll('[data-panneau-outil="interventions"] button')].find((b) => b.textContent?.trim() === 'Relier MNG-25200 à nouveau'));
    expect(appels.filter((a) => a.url === '/api/admin/gestion/monga')[1])
      .toEqual({ url: '/api/admin/gestion/monga', methode: 'POST', corps: { reference: 'MNG-25200', evenementId: 40, depuis: 'frise' } });
  });

  it('« Modifier les informations » : le MÊME formulaire, sous la ligne ; un second clic, ou « Annuler », le referme', async () => {
    await monter();
    const c = carte(A.objet);
    await clic(bouton(c, MODIFIER));
    expect(appels.filter((a) => a.methode === 'GET' && a.url === '/api/admin/gestion/evenements/40')).toHaveLength(1);
    const f = panneaux(c).querySelector('[data-formulaire-evenement]') as HTMLElement;
    expect([...f.querySelectorAll('.svv-label')].map((x) => x.textContent)).toEqual(['Quoi', 'Qui demande', 'Adresse (texte libre)', 'Type']);
    expect((f.querySelector('input.gst-saisie') as HTMLInputElement).value).toBe(A.objet);
    expect([...f.querySelectorAll('.gst-actions button')].map((b) => b.textContent)).toEqual(['Enregistrer', 'Annuler']);
    expect(bouton(c, MODIFIER)?.getAttribute('aria-expanded')).toBe('true');
    await clic(bouton(c, MODIFIER));
    expect(panneaux(carte(A.objet)).querySelector('[data-formulaire-evenement]')).toBeNull();
    expect(bouton(carte(A.objet), MODIFIER)?.getAttribute('aria-expanded')).toBe('false');
    await clic(bouton(carte(A.objet), MODIFIER));
    await clic([...carte(A.objet).querySelectorAll('[data-formulaire-evenement] .gst-actions button')].find((b) => b.textContent === 'Annuler'));
    expect(panneaux(carte(A.objet)).querySelector('[data-formulaire-evenement]')).toBeNull();
  });

  it('les trois ouverts ensemble : dans l’ordre des boutons, sous la ligne, au-dessus de la frise', async () => {
    await monter();
    const c = carte(A.objet);
    await clic(bouton(c, MODIFIER));
    await clic(bouton(carte(A.objet), INTERVENTIONS));
    await clic(bouton(carte(A.objet), 'Retirés de la frise'));
    const ouverts = [...panneaux(carte(A.objet)).querySelectorAll('[data-panneau-outil], [data-formulaire-evenement]')] as HTMLElement[];
    expect(ouverts.map((x) => x.dataset.panneauOutil ?? 'formulaire')).toEqual(['retires', 'interventions', 'formulaire']);
    const frise = carte(A.objet).querySelector('section.fav') as HTMLElement;
    for (const o of ouverts) expect(o.compareDocumentPosition(frise) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('🔴 deux événements : chacun sa ligne, ses boutons et ses panneaux', () => {
  it('les outils d’un événement ne paraissent pas sur la ligne de l’autre, et leurs panneaux s’ouvrent dans leur carte', async () => {
    evenements = [A, B];
    frises[40] = { etapes: [], retirees: [retiree(546, '_TEST A')], deliees: [] };
    frises[41] = { etapes: [monga(602, 'MNG-25126')], retirees: [], deliees: [] };
    await monter();
    expect(boutonsDeLaLigne(carte(A.objet)).map((b) => b.textContent)).toEqual(['Retirés de la frise (1)', MODIFIER]);
    expect(boutonsDeLaLigne(carte(B.objet)).map((b) => b.textContent)).toEqual([INTERVENTIONS, MODIFIER]);
    await clic(bouton(carte(A.objet), 'Retirés de la frise'));
    await clic(bouton(carte(B.objet), INTERVENTIONS));
    expect(carte(A.objet).querySelectorAll('[data-panneau-outil]')).toHaveLength(1);
    expect(carte(A.objet).querySelector('[data-panneau-outil="retires"]')?.id).toBe('outil-frise-40-retires');
    expect(carte(B.objet).querySelectorAll('[data-panneau-outil]')).toHaveLength(1);
    expect(carte(B.objet).querySelector('[data-panneau-outil="interventions"]')?.id).toBe('outil-frise-41-interventions');
    expect(new Set([...hote.querySelectorAll('[id]')].map((x) => x.id)).size).toBe(hote.querySelectorAll('[id]').length);
  });
});

describe('🔴 ce sont toujours les outils de la frise : un clic dessus n’est pas « un clic ailleurs »', () => {
  it('ouvrir « Retirés », ou cliquer dans son panneau, ne referme pas le réservoir du « + » ouvert sur la frise', async () => {
    frises[40].retirees = [retiree(546, '_TEST')];
    await monter();
    await clic(carte(A.objet).querySelector('[aria-label="Ajouter une étape ou une information"]'));
    expect(carte(A.objet).querySelector('.fav-reservoir')).not.toBeNull();
    const appuyer = async (el: Element | null | undefined) => {
      await act(async () => { (el as Element).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); });
      await attendre();
    };
    await appuyer(bouton(carte(A.objet), 'Retirés de la frise'));
    expect(carte(A.objet).querySelector('.fav-reservoir')).not.toBeNull();
    await clic(bouton(carte(A.objet), 'Retirés de la frise'));
    await appuyer(carte(A.objet).querySelector('[data-panneau-outil="retires"] .pce-retire-nom'));
    expect(carte(A.objet).querySelector('.fav-reservoir')).not.toBeNull();
    /* un vrai clic ailleurs le referme toujours */
    await appuyer(hote.querySelector('#evb-titre'));
    expect(carte(A.objet).querySelector('.fav-reservoir')).toBeNull();
  });
});

describe('🔴 ce qui ne bouge pas', () => {
  it('l’Historique (lecture seule) ne porte toujours ni « Retirés » ni « Interventions », et garde « Rouvrir »', async () => {
    evenements = [A, C];
    frises[12] = { etapes: [monga(700, 'MNG-24000')], retirees: [retiree(701, '_TEST')], deliees: ['MNG-24001'] };
    await monter();
    /* 🔴🔴 (Arno, 13/12/2026) le repli de l'Historique s'ouvre d'un clic, et chaque événement clos y est une ligne repliée, dépliée
       d'un clic — c'est le bloc déplié qu'on éprouve ici. */
    await clic(hote.querySelector('[data-historique-evenements] .evb-histo-tete'));
    const clos = hote.querySelector('[data-evenement-historique]') as HTMLElement;
    await clic(clos.querySelector('.evb-tete'));
    expect(clos.querySelector('.evb-tete')?.getAttribute('aria-expanded')).toBe('true');
    expect(clos.querySelector('section.fav')?.getAttribute('data-lecture-seule')).toBe('oui');
    expect(clos.textContent).not.toContain('Retirés de la frise');
    expect(clos.textContent).not.toContain(INTERVENTIONS);
    expect(clos.textContent).not.toContain(MODIFIER);
    expect(clos.querySelector('.evb-ligne-actions')).toBeNull();
    expect(clos.querySelector('[data-rouvrir]')?.textContent).toBe('Rouvrir');
  });

  it('la frise montée SANS emplacements garde ses deux replis, sous elle — avec le même contenu', async () => {
    frises[40] = { etapes: [monga(602, 'MNG-25126')], retirees: [retiree(546, '_TEST'), retiree(547, '_TEST')], deliees: [] };
    await act(async () => { racine.render(createElement(FriseAvancement, { evenementId: 40 })); });
    await attendre();
    const replis = [...hote.querySelectorAll('section.fav > details')] as HTMLDetailsElement[];
    expect(replis.map((d) => d.className)).toEqual(['pce-retires', 'pce-outils']);
    expect(replis.map((d) => d.querySelector('summary')?.textContent)).toEqual(['Retirés de la frise (2)', INTERVENTIONS]);
    expect(replis[0].querySelectorAll('li.pce-retire')).toHaveLength(2);
    expect([...replis[1].querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual(['Délier MNG-25126 de cet événement']);
    expect(hote.querySelector('[data-outil-frise], [data-panneau-outil]')).toBeNull();
  });
});
