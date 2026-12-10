// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FriseAvancement } from './FriseAvancement';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) LE PICTO « i » EST ROUGE QUAND UNE INFORMATION A ÉTÉ AJOUTÉE À L'ÉTAPE — POINT 2 ═══════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « Je souhaite lorsqu'une information a été ajoutée dans un carré d'étape que le picto "i"
 * soit en rouge et pas en gris. »
 *
 * La VRAIE frise, route simulée (rien n'est écrit, tout est « _TEST »). jsdom ne calcule pas les couleurs d'une feuille :
 * on tient donc les deux moitiés de la règle — ① l'écran marque le « i » d'une étape SANS information
 * (`fav-picto-i--sans`), et lui seul ; ② la feuille peint en rouge le « i » qui ne porte pas cette marque, et laisse l'autre
 * gris. Les couleurs réellement affichées, en clair et en sombre, sont mesurées dans Chrome :
 * `.captures/creer-evenement-bouton/11-verif-champs-picto-entete.mjs`.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;

type Etape = Record<string, unknown>;
const carte = (id: number, type: string, texte: string | null, p: Etape = {}): Etape => ({
  id, reference: null, type, survenuLe: '2026-12-10 18:30:00', heureConnue: false, jourConnu: true,
  heureFin: null, numero: null, rang: null, montantCents: null, texte, auteur: 'Arnaud JOREL', source: 'manuelle',
  certitude: 'fiable', statut: 'vif', messageId: null, aEuUnMail: false, filId: null, pieceNom: null, creeParLibelle: 'Arnaud JOREL',
  creeLe: '2026-12-10 18:31:07', titre: null, rangDevis: null, rangPose: id, poseChoisie: false, ...p,
});

let container: HTMLDivElement;
let root: Root;
let etapes: Etape[];
let ouvert: boolean;

beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  Element.prototype.scrollIntoView = vi.fn();
  ouvert = true;
  etapes = [
    carte(11, 'devis_recu', '_TEST information ajoutée : devis de l’électricien reçu.'),
    carte(12, 'devis_accepte', null),
    carte(13, 'rdv_intervention', '   '),
    carte(14, 'intervention', ''),
    carte(15, 'rapport', '_TEST rapport déposé', { source: 'monga', reference: 'MNG-25126', creeParLibelle: null, auteur: null }),
  ];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (String(url).includes('/frise')) {
      return json({ etat: 'ok', ouvert, ouvertLe: '2026-12-10T17:56:37+01:00', correction: true, evenementReference: 'GES-2026-000040', etapes });
    }
    return json({ etat: 'ok' });
  }));
});
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const monter = async (p: Record<string, unknown> = {}) => {
  await act(async () => { root.render(createElement(FriseAvancement, { evenementId: 40, ...p })); });
  await attendre();
};
const picto = (id: number) => container.querySelector(`li[data-carte="${id}"] .fav-picto-i`) as HTMLButtonElement;
/** La feuille de la frise, sans ses commentaires, règle par règle : le sélecteur EXACT → ses déclarations. */
const regles = () => {
  const feuille = [...container.querySelectorAll('style')].map((x) => x.textContent ?? '').join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
  const m = new Map<string, string>();
  for (const r of feuille.matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const s of r[1].split(',')) if (!m.has(s.trim())) m.set(s.trim(), r[2].trim());
  return m;
};

describe('🔴🔴 ① l’écran dit quelles étapes portent une information', () => {
  it('une information ajoutée (un texte) : le « i » n’est PAS marqué « sans » — c’est lui que la feuille peint en rouge', async () => {
    await monter();
    for (const id of [11, 15]) {
      expect(picto(id).classList.contains('fav-picto-i'), `carte ${id}`).toBe(true);
      expect(picto(id).classList.contains('fav-picto-i--sans'), `carte ${id}`).toBe(false);
      expect(picto(id).querySelector('.fav-i-cercle')?.textContent).toBe('i');
    }
  });

  it('aucune information (texte absent, vide, ou fait d’espaces) : le « i » est marqué « sans » — il reste gris', async () => {
    await monter();
    for (const id of [12, 13, 14]) {
      expect(picto(id).classList.contains('fav-picto-i--sans'), `carte ${id}`).toBe(true);
      expect(picto(id).getAttribute('aria-label'), `carte ${id}`).toContain('Aucun commentaire');
    }
  });

  it('chaque carré a UN « i », entre le crayon et le « … » : rien d’autre n’a bougé dans la rangée', async () => {
    await monter();
    for (const e of etapes) {
      const rangee = container.querySelector(`li[data-carte="${e.id}"] .fav-pictos`) as HTMLElement;
      expect(rangee.querySelectorAll('.fav-picto-i'), `carte ${e.id}`).toHaveLength(1);
      expect([...rangee.children].map((x) => (x.classList.contains('fav-picto-i') ? 'i' : x.textContent?.trim())), `carte ${e.id}`).toEqual(['✎', 'i', '…']);
    }
  });

  it('en lecture seule (l’Historique des événements), la marque est la même : rouge avec information, gris sans', async () => {
    await monter({ lectureSeule: true });
    expect(picto(11).classList.contains('fav-picto-i--sans')).toBe(false);
    expect(picto(12).classList.contains('fav-picto-i--sans')).toBe(true);
  });

  it('la carte Clôture (verte pleine) qui porte une information : son « i » n’est pas marqué « sans » non plus', async () => {
    ouvert = false;
    etapes = [carte(21, 'cloture', '_TEST clôture : tout est réparé.'), carte(22, 'devis_recu', null)];
    await monter();
    expect(container.querySelector('li[data-carte="21"] .fav-carre--close')).not.toBeNull();
    expect(picto(21).classList.contains('fav-picto-i--sans')).toBe(false);
    expect(picto(21).closest('.fav-carre--close')).not.toBeNull();
  });
});

describe('🔴🔴 ② la feuille : rouge de la charte avec une information, gris sans', () => {
  it('le « i » qui porte une information est ROUGE — le jeton de la charte, qui suit le thème (clair et sombre)', async () => {
    await monter();
    const r = regles();
    expect(r.get('.fav-picto-i:not(.fav-picto-i--sans)')).toBe('color:var(--color-svv-red)');
    /* le cercle et la lettre prennent la couleur du bouton : c'est UNE couleur à changer */
    expect(r.get('.fav-i-cercle')).toContain('border:1.5px solid currentColor');
    expect(r.get('.fav-i-cercle')).not.toMatch(/(^|;)color:/);
  });

  it('au survol et au focus il RESTE rouge (plus soutenu), au lieu de passer à l’encre comme les deux autres pictos', async () => {
    await monter();
    const r = regles();
    expect(r.get('.fav-picto-i:not(.fav-picto-i--sans):hover')).toBe('color:var(--color-svv-red-dark)');
    expect(r.get('.fav-picto-i:not(.fav-picto-i--sans):focus-visible')).toBe('color:var(--color-svv-red-dark)');
    expect(r.get('.fav-picto-b:hover')).toContain('color:var(--color-svv-ink)');   // le crayon et le « … », eux, n'ont pas changé
  });

  it('🔴 sans information : gris, comme avant — la couleur des pictos, en plus pâle ; aucune règle rouge ne le touche', async () => {
    await monter();
    const r = regles();
    expect(r.get('.fav-picto-b')).toContain('color:var(--color-svv-muted)');
    expect(r.get('.fav-picto-i--sans .fav-i-cercle')).toBe('opacity:.4;border-width:1px;font-weight:400');
    for (const [selecteur, declarations] of r) {
      if (selecteur.includes('fav-picto-i--sans') && !selecteur.includes(':not(.fav-picto-i--sans)')) {
        expect(declarations, selecteur).not.toContain('--color-svv-red');
      }
    }
  });

  it('les règles rouges passent APRÈS celles qu’elles surchargent (à poids égal, la dernière écrite l’emporte)', async () => {
    await monter();
    const feuille = [...container.querySelectorAll('style')].map((x) => x.textContent ?? '').join('\n');
    const rouge = feuille.indexOf('.fav-picto-i:not(.fav-picto-i--sans){color:var(--color-svv-red)}');
    expect(rouge).toBeGreaterThan(feuille.indexOf('.fav-picto-b:hover,.fav-picto-b:focus-visible{'));
    expect(rouge).toBeGreaterThan(feuille.indexOf('.fav-carre--close .fav-picto-b{color:var(--color-svv-bg)}'));
    expect(rouge).toBeGreaterThan(feuille.indexOf('.fav-picto-b{width:29px'));
  });

  it('sur la carte verte pleine (Clôture) : la lettre rouge dans une pastille de la couleur du fond de page — le rouge ET le contraste', async () => {
    await monter();
    const r = regles();
    expect(r.get('.fav-carre--close .fav-picto-i:not(.fav-picto-i--sans)')).toBe('color:var(--color-svv-red)');
    expect(r.get('.fav-carre--close .fav-picto-i:not(.fav-picto-i--sans):hover')).toBe('color:var(--color-svv-red)');
    expect(r.get('.fav-carre--close .fav-picto-i:not(.fav-picto-i--sans) .fav-i-cercle'))
      .toBe('background:var(--color-svv-bg);border-color:var(--color-svv-bg)');
    /* les autres pictos de la carte verte gardent la couleur du fond de page, comme avant */
    expect(r.get('.fav-carre--close .fav-picto-b')).toBe('color:var(--color-svv-bg)');
  });

  it('aucune couleur en dur : des jetons seulement, donc le rouge de la charte dans les deux thèmes', async () => {
    await monter();
    for (const [selecteur, declarations] of regles()) {
      if (selecteur.includes('fav-picto-i')) expect(declarations, selecteur).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    }
  });
});
