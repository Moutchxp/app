import { normaliserTexte } from '../gestion/annuaire';
import { etageDeLaSaisie } from '../gestion/pastillesBien';

/**
 * ══ 🔴 ANTI-DOUBLON DE « NOUVEAU BIEN » (Arno, 21/10/2026). PUR. ═══════════════════════════════════════════════════════════════
 *
 * « À l'enregistrement, si un bien du même propriétaire existe déjà à la même adresse (normalisée) avec le même étage / n° de
 * porte, une modale d'avertissement “Ce bien semble déjà exister” propose “Voir le bien existant” ou “Créer quand même”. Pareil
 * côté serveur pour un second clic rapide. »
 *
 * LA RÈGLE : même adresse (voie + commune, normalisées : accents, casse, ponctuation, espaces) ET, quand les deux la connaissent, même famille
 * — un logement et sa cave ne sont pas un doublon.
 *
 * 🔴🔴 (Arno, 15/12/2026, 14h10) « ajoute un contrôle qui empêche d'en créer un nouveau (même propriétaire, même adresse normalisée, même lot/étage) avec
 * avertissement à l'écran ». CE QUI AVAIT LAISSÉ PASSER LE DOUBLON (lot 27 importé, lot 673 créé le 05/12/2026) : un étage, une porte INCONNUS d'un côté
 * comptaient comme une différence — or un bien importé de WIPPIMMO ne porte jamais d'étage, de porte ni de lot. Désormais (`natureDoublon`) :
 *   · CERTAIN — même n° de lot de copropriété (connu des deux côtés), ou même étage ET même porte (connus des deux côtés) : REFUSÉ, rien n'est créé, sans
 *     « Créer quand même » ;
 *   · POSSIBLE — aucun n° de lot, étage ni porte connu des deux côtés et différent (rien ne distingue les deux biens) : l'avertissement « Ce bien semble déjà
 *     exister », et « Créer quand même » passe (la règle du 21/10/2026) ;
 *   · sinon (un autre lot, un autre étage, une autre porte) : un autre bien du même immeuble, rien n'est dit.
 */
export interface BienComparable { adresse: string | null; commune: string | null; etage: string | null; porte: string | null; categorie: string | null;
  /** 🔴🔴 (Arno, 15/12/2026) le n° de lot de copropriété, s'il est connu */ numLotCopro?: string | null }
export type NatureDoublon = 'certain' | 'possible';

const adresseCle = (b: BienComparable): string => normaliserTexte([b.adresse ?? '', b.commune ?? ''].join(' ')).replace(/\s+/g, ' ').trim();
const etageCle = (e: string | null): string => { const n = etageDeLaSaisie(e); return n === null ? (e ?? '').trim().toLowerCase().replace(/\s+/g, '') : String(n); };
const porteCle = (p: string | null): string => (p ?? '').trim().toLowerCase().replace(/^n°\s*/, '').replace(/\s+/g, '');
const lotCle = (l: string | null | undefined): string => (l ?? '').trim().toLowerCase().replace(/^(lot\s*)?(n°\s*)?/, '').replace(/\s+/g, '');
/** La famille comparée : un box est un parking ; inconnue : `null` (comparée à tout). */
const familleCle = (c: string | null): string | null => (c === null || c.trim() === '' ? null : c === 'box' ? 'parking' : c);

/** CERTAIN, POSSIBLE, ou `null` (pas un doublon) — voir l'en-tête. PUR. */
export function natureDoublon(nouveau: BienComparable, existant: BienComparable): NatureDoublon | null {
  const a = adresseCle(nouveau);
  if (a === '' || a !== adresseCle(existant)) return null;
  const fa = familleCle(nouveau.categorie); const fb = familleCle(existant.categorie);
  if (fa !== null && fb !== null && fa !== fb) return null;
  const la = lotCle(nouveau.numLotCopro); const lb = lotCle(existant.numLotCopro);
  if (la !== '' && lb !== '') return la === lb ? 'certain' : null;
  const ea = etageCle(nouveau.etage); const eb = etageCle(existant.etage);
  const pa = porteCle(nouveau.porte); const pb = porteCle(existant.porte);
  if ((ea !== '' && eb !== '' && ea !== eb) || (pa !== '' && pb !== '' && pa !== pb)) return null;
  return ea !== '' && eb !== '' && pa !== '' && pb !== '' ? 'certain' : 'possible';
}

/** Vrai si `existant` est (peut-être) le même bien que `nouveau`. PUR. */
export const estDoublon = (nouveau: BienComparable, existant: BienComparable): boolean => natureDoublon(nouveau, existant) !== null;

/** La phrase de l'avertissement. PUR. */
export function phraseDoublon(existant: BienComparable & { id: number }, nature: NatureDoublon = 'possible'): string {
  const precis = [existant.numLotCopro ? `lot n° ${existant.numLotCopro}` : null, existant.etage ? `étage ${existant.etage}` : null,
    existant.porte ? `porte ${existant.porte}` : null].filter((x) => x !== null).join(', ');
  const lieu = [existant.adresse, existant.commune].filter((x) => x).join(', ');
  return nature === 'certain' ? `Ce propriétaire a déjà ce bien : ${lieu}${precis ? ` (${precis})` : ''}.`
    : `Un bien de ce propriétaire existe déjà au ${lieu}${precis ? ` (${precis})` : ' (ni étage, ni porte, ni lot connus)'}.`;
}
