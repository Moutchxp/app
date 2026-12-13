import type { VisiteEvenement } from '../../../../lib/gestion/nouveautesCollegues';

/**
 * ══ 🔴🔴 LA VISITE DE LA FICHE D'UN ÉVÉNEMENT (Arno, 13/12/2026, migration 556) ═════════════════════════════════════════════════════════
 *
 * « Ouvrir la fiche de l'événement enregistre la visite (personne, événement, date) : c'est cela qui vaut « vu ». Pendant la visite en cours,
 * on utilise la date de la visite PRÉCÉDENTE, pour que les nouveautés restent en rouge tant qu'il est sur la page. »
 * La fiche d'un événement, c'est son bloc déplié dans la fiche du bien, avec sa frise : la frise appelle `visiterUneFois` en s'affichant.
 * UNE visite par page et par événement — replier puis déplier le bloc ne la refait pas (les nouveautés restent rouges) ; recharger la page,
 * oui. La visite faite, un signal prévient la liste du bien (`ecouterVisites`) : le cercle rouge de sa ligne s'éteint. Un échec se tait :
 * la frise reste celle d'avant, sans rouge.
 */
export const EVENEMENT_VISITE = 'svv:evenement-visite';

const visites = new Map<number, Promise<VisiteEvenement | null>>();

export function visiterUneFois(evenementId: number): Promise<VisiteEvenement | null> {
  const deja = visites.get(evenementId);
  if (deja !== undefined) return deja;
  const visite = (async (): Promise<VisiteEvenement | null> => {
    try {
      const res = await fetch(`/api/admin/gestion/evenements/${evenementId}/visite`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}), cache: 'no-store',
      });
      const d = (await res.json()) as { etat?: string; precedente?: string | null; estCreateur?: boolean; depuis?: string };
      if (d.etat !== 'ok' || typeof d.depuis !== 'string') return null;
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENEMENT_VISITE, { detail: { evenementId } }));
      return { precedente: typeof d.precedente === 'string' ? d.precedente : null, estCreateur: d.estCreateur === true, depuis: d.depuis };
    } catch {
      return null;
    }
  })();
  visites.set(evenementId, visite);
  return visite;
}

/** Écouter les visites faites dans la page (la liste du bien éteint le cercle de la ligne visitée). Rend la fonction qui cesse d'écouter. */
export function ecouterVisites(f: (evenementId: number) => void): () => void {
  const surVisite = (e: Event): void => {
    const id = (e as CustomEvent<{ evenementId?: unknown }>).detail?.evenementId;
    if (typeof id === 'number') f(id);
  };
  window.addEventListener(EVENEMENT_VISITE, surVisite);
  return () => window.removeEventListener(EVENEMENT_VISITE, surVisite);
}

/** Pour les épreuves : oublier les visites de la page. */
export function oublierLesVisites(): void {
  visites.clear();
}
