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
  /** le nom d'une annexe « Autre » (Cellier, Grenier, Local vélo — 378) */
  nomAnnexe?: string | null;
}

/** Le lot occupé est-il une annexe ? Rattaché à un logement (même détaché : c'est un parking, une cave…), ou de type annexe. PUR. */
export const estOccupationAnnexe = (o: Pick<LotOccupe, 'categorie' | 'nature' | 'typeBien' | 'annexeDe'>): boolean =>
  (o.annexeDe !== null && o.annexeDe !== undefined) || estLotAnnexe({ categorie: o.categorie ?? null, nature: o.nature, typeBien: o.typeBien });

/**
 * Le titre du cadre d'une annexe : « Annexe · Cave », « Annexe · Garage » ; une annexe « Autre » nommée : « Annexe · Cellier » ; sans type connu, « Annexe ».
 * Le MÊME pour la fiche locataire (« Ses annexes ») et la fiche propriétaire (🔴 Arno, 16/12/2026 : la carte d'une annexe détachée « doit s'intituler
 * « Annexe · <type> » […] et ne jamais être présentée ni comptée comme un logement »). PUR.
 */
export function titreAnnexe(o: Pick<LotOccupe, 'categorie' | 'nature' | 'typeBien' | 'nomAnnexe'>): string {
  const lot = { categorie: o.categorie ?? null, nature: o.nature, typeBien: o.typeBien };
  // un lot RATTACHÉ comme annexe mais d'un type qui n'en est pas un (donnée à reprendre, ex. catégorie « logement ») : « Annexe », jamais « Annexe · Logement »
  if (!estLotAnnexe(lot)) return 'Annexe';
  const nom = (o.nomAnnexe ?? '').trim();
  const t = o.categorie === 'autre' && nom !== '' ? nom : typeDuLot(lot, '');
  return t === '' || t.toLowerCase() === 'annexe' ? 'Annexe' : `Annexe · ${t}`;
}

/**
 * 🔴 (Arno, 16/12/2026) une annexe n'est « jamais […] comptée comme un logement » : « 1 logement », « 2 logements et 1 annexe », « 2 annexes ».
 * CE QU'IL Y AVAIT (écran Historique) : « ses 3 logement(s) », « 3 logements en gestion », annexes comprises. PUR.
 */
export function motLogementsEtAnnexes(logements: number, annexes: number): string {
  const l = `${logements} logement${logements > 1 ? 's' : ''}`;
  const a = `${annexes} annexe${annexes > 1 ? 's' : ''}`;
  if (annexes === 0) return l;
  if (logements === 0) return a;
  return `${l} et ${a}`;
}

/**
 * L'accord d'un participe (« occupé », « concerné ») avec ce compte : « 1 logement concerné », « 2 annexes concernées », « 1 logement et 2 annexes
 * concernés » (le masculin l'emporte). PUR.
 */
export function accorde(logements: number, annexes: number, participe: string): string {
  if (annexes === 0) return `${participe}${logements > 1 ? 's' : ''}`;
  if (logements === 0) return `${participe}${annexes > 1 ? 'es' : 'e'}`;
  return `${participe}s`;
}

/** L'accord de « occupé » avec ce compte : « 1 logement occupé », « 2 annexes occupées », « 1 logement et 2 annexes occupés ». PUR. */
export const accordOccupe = (logements: number, annexes: number): string => accorde(logements, annexes, 'occupé');

/** Le mot devant la liste des lots occupés : « Logements occupés : » (comme avant), « Annexes occupées : », « Logements et annexes occupés : ». PUR. */
export function motLotsOccupes(lots: readonly { annexe?: string | null }[]): string {
  const annexes = lots.filter((l) => (l.annexe ?? null) !== null).length;
  if (annexes === 0) return 'Logements occupés :';
  return annexes === lots.length ? 'Annexes occupées :' : 'Logements et annexes occupés :';
}

/** Les lots DISTINCTS d'une liste (par clé ; deux baux du même lot = un lot), logements d'un côté, annexes (titre non nul) de l'autre. PUR. */
export function compterLogementsEtAnnexes(lots: readonly { cle: string; annexe?: string | null }[]): { logements: number; annexes: number } {
  const vus = new Map<string, boolean>();
  for (const l of lots) if (!vus.has(l.cle)) vus.set(l.cle, (l.annexe ?? null) !== null);
  const annexes = [...vus.values()].filter(Boolean).length;
  return { logements: vus.size - annexes, annexes };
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
