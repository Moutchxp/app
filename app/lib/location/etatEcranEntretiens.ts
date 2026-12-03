import type { StatutEcheance } from './suiviEntretien';

/**
 * ══ 🔴🔴 L'ÉTAT DE L'ÉCRAN « ENTRETIENS » DANS SON ADRESSE (Arno, 01/12/2026, 16h59) ═══════════════════════════════════════════════════════════
 * « je devrais revenir directement d'où je suis parti, c'est-à-dire l'écran Entretiens, dans l'état où je l'ai quitté (déployé du premier niveau ou
 * totalement déployé) ». Les catégories dépliées (`entCats`), les lignes dépliées (`entLignes`), les blocs ÉCHANGES / HISTORIQUE / ENTRETIENS RÉALISÉS
 * dépliés de chaque ligne (`entBlocs`), le texte de recherche (`entQ`) et la position de défilement (`entDefil`, notée au départ). Lu STRICTEMENT : une
 * valeur inconnue est ignorée. Les autres paramètres de l'adresse (`ecran`, …) sont gardés. PUR.
 */
export interface EtatEcranEntretiens {
  /** 🔴 (03/12/2026) les catégories ouvertes : leurs identifiants (celles d'origine, ou ajoutées par Arno ; une supprimée mène à celle qui a reçu ses lignes) */
  categories: ReadonlySet<string>;
  lignes: ReadonlySet<string>;
  blocs: ReadonlyMap<string, ReadonlySet<string>>;
  recherche: string;
  defilement: number | null;
}
const CATEGORIES: readonly StatutEcheance[] = ['date_a_renseigner', 'depasse', 'alerte', 'a_venir', 'a_jour'];
const BLOCS = ['echanges', 'relances', 'realises']; // ÉCHANGES, HISTORIQUE (des relances), ENTRETIENS RÉALISÉS
const CLE_LIGNE = /^\d+-p?\d+$/;
export const PARAMS_ETAT_ENTRETIENS = ['entCats', 'entLignes', 'entBlocs', 'entQ', 'entDefil'] as const;
const RECHERCHE_MAX = 200;

const liste = (v: string | null): string[] => (v === null ? [] : v.split(',').map((x) => x.trim()).filter((x) => x !== ''));

export function lireEtatEntretiens(search: string): EtatEcranEntretiens {
  const p = new URLSearchParams(search);
  const categories = new Set(liste(p.get('entCats')).filter((x) => (CATEGORIES as readonly string[]).includes(x) || /^[a-z][a-z0-9_]{0,40}$/.test(x)));
  const lignes = new Set(liste(p.get('entLignes')).filter((x) => CLE_LIGNE.test(x)));
  const blocs = new Map<string, ReadonlySet<string>>();
  for (const morceau of (p.get('entBlocs') ?? '').split(';')) {
    const [cle, b] = morceau.split(':');
    if (cle === undefined || !CLE_LIGNE.test(cle) || b === undefined) continue;
    blocs.set(cle, new Set(b.split('.').filter((x) => BLOCS.includes(x))));
  }
  const recherche = (p.get('entQ') ?? '').slice(0, RECHERCHE_MAX);
  const d = Number(p.get('entDefil'));
  return { categories, lignes, blocs, recherche, defilement: p.has('entDefil') && Number.isInteger(d) && d >= 0 && d <= 10_000_000 ? d : null };
}

/** La recherche (`?…`) qui porte `etat`, les autres paramètres de `search` gardés ; un état vide n'ajoute rien. PUR. */
export function ecrireEtatEntretiens(search: string, etat: EtatEcranEntretiens): string {
  const p = new URLSearchParams(search);
  for (const k of PARAMS_ETAT_ENTRETIENS) p.delete(k);
  const cats = CATEGORIES.filter((k) => etat.categories.has(k));
  if (cats.length > 0) p.set('entCats', cats.join(','));
  const lignes = [...etat.lignes].filter((x) => CLE_LIGNE.test(x)).sort();
  if (lignes.length > 0) p.set('entLignes', lignes.join(','));
  const blocs = lignes.filter((l) => etat.blocs.has(l)).map((l) => `${l}:${BLOCS.filter((b) => etat.blocs.get(l)!.has(b)).join('.')}`);
  if (blocs.length > 0) p.set('entBlocs', blocs.join(';'));
  if (etat.recherche !== '') p.set('entQ', etat.recherche.slice(0, RECHERCHE_MAX));
  if (etat.defilement !== null) p.set('entDefil', String(Math.max(0, Math.round(etat.defilement))));
  const s = p.toString();
  return s === '' ? '' : `?${s}`;
}
