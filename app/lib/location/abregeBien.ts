import { categorieDuBien } from './locationBien';
import { LIBELLE_TYPE_LOGEMENT, type TypeLogement } from './bienComplet';
import { piecesDeType } from '../gestion/pastillesBien';

/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 14h16, point 3) LE BIEN EN ABRÉGÉ — UNE SEULE FONCTION, PARTAGÉE. PUR. ══════════════════════════════════════════════════════
 * « toujours mettre l'adresse en premier, ensuite le nom du propriétaire, ensuite le bien, en réduisant au maximum les écritures ». Le bien :
 *   · appartement → « Appart » + son type (« Appart T2 ») ; Type 1 ou studio → « Studio » ;
 *   · parking → « Pk » ; 🔴 (décision d'Arno, 29/11/2026, (2)) garage et box GARDENT LEUR NOM : « Garage », « Box » (Location : `parking_type` box_* ;
 *     import : « Garage », « Box » dans la nature ou le type) ; cave, maison, local → « Cave », « Maison », « Local »
 *     (locaux commerciaux, bureaux : « Local ») ;
 *   · « meublé » à la fin si meublé (« Studio meublé », « Appart T3 meublé ») ;
 *   · type inconnu → « À renseigner ».
 * Chaque donnée vient de la Location d'abord, de l'import (WIPPIMMO : nature, « Type N ») à défaut — la règle de `lignesResume` et de `categorieDuBien`.
 * Le détail (étage, n° de lot, « sous-sol 1 »…) n'y est jamais : il reste dans la fiche du bien.
 */
export const BIEN_A_RENSEIGNER = 'À renseigner';

export interface BienAAbreger {
  categorie: string | null;
  typeLogement: string | null;
  nombrePieces: number | null;
  meuble: boolean | null;
  /** import : « Appartement meublé », « Local commercial », « Parking »… */
  nature: string | null;
  /** import : « Type 2 », « Studio », « Garage »… */
  typeBien: string | null;
  /** Location : place_simple, place_double, box_simple, box_double */
  parkingType?: string | null;
}

const vide = (v: string | null | undefined): boolean => v === null || v === undefined || v.trim() === '' || /^\s*[àa] renseigner\s*$/iu.test(v);

export function abregerBien(b: BienAAbreger): string {
  const rien = vide(b.categorie) && vide(b.typeLogement) && vide(b.nature) && vide(b.typeBien) && (b.nombrePieces ?? null) === null;
  if (rien) return BIEN_A_RENSEIGNER;
  const cat = categorieDuBien({ categorie: b.categorie ?? null, nature: vide(b.nature) ? null : b.nature, typeBien: vide(b.typeBien) ? null : b.typeBien });
  if (cat === 'cave') return 'Cave';
  if (cat === 'parking' || cat === 'box') {
    const texte = `${b.nature ?? ''} ${b.typeBien ?? ''}`;
    if (cat === 'box' || /^box/u.test(b.parkingType ?? '') || /(?<!\p{L})box(?!\p{L})/iu.test(texte)) return 'Box';
    if (/garage/iu.test(texte)) return 'Garage';
    return 'Pk';
  }
  if (cat === 'local') return 'Local';
  if (cat === 'autre') return BIEN_A_RENSEIGNER;
  // un logement
  const nature = vide(b.nature) ? '' : (b.nature as string);
  const typeImport = vide(b.typeBien) ? '' : (b.typeBien as string);
  const type: string | null = !vide(b.typeLogement) ? (b.typeLogement as string)
    : /maison/iu.test(nature) ? 'maison' : /studio/iu.test(nature) ? 'studio' : /appart/iu.test(nature) ? 'appartement' : null;
  const pieces = b.nombrePieces ?? piecesDeType(typeImport);
  const studio = type === 'studio' || /studio/iu.test(typeImport) || (pieces === 1 && (type === null || type === 'appartement'));
  const meuble = b.meuble ?? /(?<!\p{L})meubl/iu.test(nature);
  let mot: string;
  if (type === 'maison') mot = 'Maison';
  else if (studio) mot = 'Studio';
  else if (type === 'appartement') mot = pieces !== null ? `Appart T${pieces}` : 'Appart';
  else if (type !== null && type !== 'autre') mot = `${LIBELLE_TYPE_LOGEMENT[type as TypeLogement] ?? type}${pieces !== null ? ` T${pieces}` : ''}`;
  else if (pieces !== null) mot = `T${pieces}`;
  else return BIEN_A_RENSEIGNER;
  return meuble ? `${mot} meublé` : mot;
}

/** Plusieurs lots du même type → « (x) » juste derrière (« Pk (2) ») ; un seul : pas de nombre. Dans l'ordre d'apparition. « Cave, Pk (2) ». PUR. */
export function resumeAbreges(mots: readonly string[]): string {
  const compte = new Map<string, number>();
  for (const m of mots) compte.set(m, (compte.get(m) ?? 0) + 1);
  return [...compte].map(([m, n]) => (n > 1 ? `${m} (${n})` : m)).join(', ');
}

/** 🔴 (Arno, 29/11/2026, 17h16, point 1) le séparateur de la ligne d'un bien : « — » (était « · ») ; l'écran l'entoure d'un espace plus large */
export const SEPARATEUR_BIEN = ' — ';
/** La ligne d'un bien : « <adresse> — <propriétaires> — <bien> » — l'adresse toujours en premier, ce qui manque ne laisse pas de séparateur vide. PUR. */
export function ligneAdresseProprietairesBien(adresse: string | null, proprietaires: string | null, bien: string): string {
  return [adresse, proprietaires, bien].filter((x): x is string => x !== null && x.trim() !== '').join(SEPARATEUR_BIEN);
}
