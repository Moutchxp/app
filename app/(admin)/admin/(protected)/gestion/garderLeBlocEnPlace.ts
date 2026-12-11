/**
 * ══ 🔴🔴 (Arno, 11/12/2026) LE BLOC DE L'ÉVÉNEMENT VISÉ RESTE À SA PLACE PENDANT QUE LA FICHE FINIT DE SE CHARGER ══════════
 *
 * DEMANDE D'ARNO, mot pour mot : « lorsque je double-clique ou que je clique sur le bouton rouge pour me rendre dans la fiche
 * historique d'un bien sur le détail de la frise de l'événement sélectionné, comme cela le faisait avant, ça ne marche plus !
 * Refaire fonctionner cela comme avant. »
 *
 * CE QUI LE CASSAIT AUSSI (mesuré en recette, lot 315) : la fiche se pose sur le bloc visé dès que la liste des événements
 * arrive (`EvenementsDuBien`) ; les frises se lisent APRÈS. Quand un autre événement est AU-DESSUS (plus récent : « du plus
 * récent en haut au plus ancien en bas »), sa frise, en arrivant, repousse le bloc visé de toute sa hauteur — 205 px pour
 * GES-2026-000001 sous GES-2026-000014 : en haut de l'écran, on voyait la frise de l'autre événement. Le navigateur ne
 * compense pas : avec les 72 px d'air laissés au-dessus du bloc (`scroll-margin-top`), c'est le bas du bloc précédent qu'il
 * prend pour repère.
 *
 * 🔴 LA RÈGLE : tant que la fiche finit de se charger, si le bloc visé a bougé depuis qu'on l'a posé, on le repose — à chaque
 * image (`requestAnimationFrame`), donc AVANT que l'écart ne se voie. Elle s'arrête au PREMIER GESTE (molette, toucher,
 * clavier, clic) — la page est alors à la personne, jamais disputée — et au plus tard au bout de `DUREE_GARDE_MS`.
 *
 * ⚠️ « A BOUGÉ DEPUIS QU'ON L'A POSÉ », ET NON « N'EST PAS À 72 px » : une page trop courte pour amener le bloc tout en haut le
 * laisse plus bas, et le reposer à chaque image n'y changerait rien. On ne le repose que si quelque chose l'a déplacé.
 *
 * ⚠️ AUCUNE DONNÉE, AUCUN ÉTAT REACT : une boucle d'images qui ne fait que lire une position et, au besoin, défiler. Sans
 * `requestAnimationFrame` (rendu sans navigateur), elle ne fait rien.
 */

/**
 * Combien de temps, au plus, le bloc est gardé en place : la fiche, ses frises et l'historique du bien ont le temps d'arriver. Mesuré
 * en recette : une frise arrivée 6,8 s après l'ouverture de la fiche ; la recette compile en outre une page ou une route à son premier
 * passage. 20 s laissent la marge — et rien n'est disputé : le premier geste arrête la garde.
 */
export const DUREE_GARDE_MS = 20_000;
/** En dessous, ce n'est pas un déplacement (arrondis de mise en page). */
export const ECART_TOLERE_PX = 2;
/** Les gestes qui rendent la page à la personne. Écoutés en capture, passifs : ils ne sont jamais retenus ni empêchés. */
export const GESTES_QUI_ARRETENT = ['wheel', 'touchstart', 'keydown', 'pointerdown', 'mousedown'] as const;

/** Les horloges du navigateur, injectables pour les épreuves. */
export interface HorlogesDeGarde {
  image: (f: () => void) => number;
  annuler: (n: number) => void;
  maintenant: () => number;
}

function horlogesDuNavigateur(): HorlogesDeGarde | null {
  if (typeof requestAnimationFrame !== 'function' || typeof cancelAnimationFrame !== 'function') return null;
  return {
    image: (f) => requestAnimationFrame(() => f()),
    annuler: (n) => cancelAnimationFrame(n),
    maintenant: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  };
}

type Ecoute = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

/**
 * Garde en place le bloc que `lire()` désigne (relu à chaque image : un bloc remonté par React reste suivi). Le bloc vient
 * d'être posé (`scrollIntoView({ block: 'start' })`) ; rend la fonction qui arrête la garde. `surArret` est appelé une fois,
 * quand elle s'arrête — quelle qu'en soit la raison.
 */
export function garderLeBlocEnPlace(
  lire: () => HTMLElement | null,
  options: { dureeMs?: number; surArret?: () => void; horloges?: HorlogesDeGarde | null; ecoute?: Ecoute | null } = {},
): () => void {
  const h = options.horloges === undefined ? horlogesDuNavigateur() : options.horloges;
  const ecoute = options.ecoute === undefined ? (typeof window === 'undefined' ? null : window) : options.ecoute;
  const depart = lire();
  if (h === null || ecoute === null || depart === null) {
    options.surArret?.();
    return () => {};
  }
  const duree = options.dureeMs ?? DUREE_GARDE_MS;
  const debut = h.maintenant();
  let posee = depart.getBoundingClientRect().top;
  let fini = false;
  let n = 0;

  const arreter = (): void => {
    if (fini) return;
    fini = true;
    h.annuler(n);
    for (const g of GESTES_QUI_ARRETENT) ecoute.removeEventListener(g, arreter, true);
    options.surArret?.();
  };
  for (const g of GESTES_QUI_ARRETENT) ecoute.addEventListener(g, arreter, { capture: true, passive: true });

  const tour = (): void => {
    if (fini) return;
    if (h.maintenant() - debut >= duree) { arreter(); return; }
    const el = lire();
    if (el !== null && el.isConnected) {
      const haut = el.getBoundingClientRect().top;
      if (Math.abs(haut - posee) > ECART_TOLERE_PX) {
        el.scrollIntoView({ block: 'start' });
        posee = el.getBoundingClientRect().top;
      }
    }
    n = h.image(tour);
  };
  n = h.image(tour);
  return arreter;
}
