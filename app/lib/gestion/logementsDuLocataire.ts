import { estLotAnnexe, typeDuLot } from './annexesBien';

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 11h50) UN LOGEMENT + SES ANNEXES = UN SEUL CADRE ; UNE ANNEXE N'EST JAMAIS UN LOGEMENT ═════════════════════════════════
 *
 * « Il n'y a qu'un seul bien principal avec 2 annexes et le système affiche 3 cadres de logements alors qu'il n'y en a qu'un seul avec ses annexes. […] Et si
 * on détache des annexes du logement principal, ces lots doivent faire partie d'une catégorie Annexe et non Logement (un parking et une cave sont des
 * annexes et non un logement). »
 *
 * LA CAUSE (étape 0) : un bail de la Location porte sur le logement ET ses annexes, une occupation par lot (`creerLocatairesSurBien`, `ajouterOccupantDans`) ;
 * la fiche locataire montrait une carte par occupation, sans lire ni le type du lot ni son lien d'annexe.
 *
 * LA RÈGLE, pour une liste d'occupations d'un locataire (celles en cours, ou celles passées) :
 *   · une annexe RATTACHÉE (lien `gestion_lot_annexe`, non détachée) dont le logement est dans la même liste n'a PAS de cadre : elle est dans celui de son
 *     logement (« Logement · N annexes », ses cases et « Détacher ») ;
 *   · une annexe détachée, une annexe louée sans son logement, un lot de TYPE annexe (cave, parking, box, garage, cellier…, `estLotAnnexe`, quel que soit le
 *     chemin qui l'a créé) : rubrique « Ses annexes », cadre « Annexe · Cave », jamais sous « Ses logements » ;
 *   · le reste : « Ses logements » — et le compteur compte ceux-là seulement.
 * PUR : l'écran (composant du navigateur) l'importe.
 */
export interface LotOccupe {
  lotId: number | null;
  categorie?: string | null; nature: string | null; typeBien: string | null;
  annexeDe?: number | null; detachee?: boolean;
}

/** Le lot occupé est-il une annexe ? Rattaché à un logement (même détaché : c'est un parking, une cave…), ou de type annexe. PUR. */
export const estOccupationAnnexe = (o: LotOccupe): boolean =>
  (o.annexeDe !== null && o.annexeDe !== undefined) || estLotAnnexe({ categorie: o.categorie ?? null, nature: o.nature, typeBien: o.typeBien });

/** Le titre du cadre d'une annexe : « Annexe · Cave », « Annexe · Garage » ; sans type connu, « Annexe ». PUR. */
export function titreAnnexe(o: LotOccupe): string {
  const t = typeDuLot({ categorie: o.categorie ?? null, nature: o.nature, typeBien: o.typeBien }, '');
  return t === '' || t.toLowerCase() === 'annexe' ? 'Annexe' : `Annexe · ${t}`;
}

/** Les cadres d'une liste d'occupations : ses logements, ses annexes à part, et les annexes rangées dans le cadre de leur logement (sans cadre). PUR. */
export function repartirLogementsDuLocataire<T extends LotOccupe>(occupations: readonly T[]): { logements: T[]; annexes: T[]; rangees: T[] } {
  const lots = new Set(occupations.map((o) => o.lotId).filter((x): x is number => x !== null));
  const r = { logements: [] as T[], annexes: [] as T[], rangees: [] as T[] };
  for (const o of occupations) {
    const rangee = o.annexeDe !== null && o.annexeDe !== undefined && o.detachee !== true && lots.has(o.annexeDe) && o.annexeDe !== o.lotId;
    if (rangee) r.rangees.push(o);
    else if (estOccupationAnnexe(o)) r.annexes.push(o);
    else r.logements.push(o);
  }
  return r;
}
