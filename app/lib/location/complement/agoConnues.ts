/**
 * ══ 🔴🔴 LES AGO CONNUES, EN TÊTE DU BLOC « ASSEMBLÉE GÉNÉRALE (AGO) » (Arno, 14/12/2026) — MODULE PUR ══════════════════════════════════════════════
 *
 * Arno : « Il faut aussi afficher dans ce bloc la dernière date d'AGO connue dans le système, pour savoir si on demande ou non cette date. Important :
 * cette date d'AGO appartient à la copropriété ; elle a pu être saisie sur un autre bien, elle est remontée dans la base des dates d'AGO de la
 * copropriété et a ruisselé vers tous les autres biens de la même copropriété. » — CET EN-TÊTE (la date et d'où elle vient) est CÔTÉ AGENCE SEULEMENT.
 * 🔴🔴 (Arno, 15/12/2026) les DATES elles-mêmes sont désormais PRÉ-REMPLIES dans les champs de la page du propriétaire (sans leur provenance), et une date
 * qu'il modifie est signalée comme un écart à trancher (`ecartAgo.ts`).
 * Lu au niveau de la COPROPRIÉTÉ (`agoConnuesRepo.ts`) : la même date pour tous ses biens.
 */
export interface AgoConnues {
  /** l'historique lu : celui de la copropriété ; sans copropriété rattachée, celui de l'immeuble (« à rattacher ») */
  portee: 'copropriete' | 'immeuble';
  libelle: string;
  /** la dernière AGO tenue (la règle de la fiche copropriété) et d'où elle vient */
  derniere: { date: string; source: string } | null;
  /** la prochaine AGO officielle à venir */
  prochaine: { date: string } | null;
}

export const MOT_AUCUNE_CONNUE = 'aucune connue';

/** « 2026-06-12 » → « 12/06/2026 ». PUR. */
export const dateAgoFr = (iso: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);

/**
 * D'où vient la date : le bien où elle a été saisie (son adresse ; « ce bien » quand c'est celui qu'on regarde, sinon son numéro), la fiche
 * copropriété, ou la reprise de l'ancienne date de l'immeuble (migration 475). PUR.
 */
export function sourceAgo(o: { origine: string; lotId: number | null; adresse: string | null; lotCourant: number | null }): string {
  if (o.origine === 'fiche_copropriete') return 'fiche copropriété';
  if (o.lotId !== null) return `${o.adresse?.trim() || 'adresse inconnue'} (${o.lotId === o.lotCourant ? 'ce bien' : `bien ${o.lotId}`})`;
  if (o.origine === 'reprise') return 'reprise de l’ancienne date de l’immeuble';
  return 'historique des AG de la copropriété';
}

/** Les deux lignes de l'en-tête du bloc (« … : aucune connue » quand rien n'est connu). PUR. */
export function lignesAgoConnues(a: AgoConnues): { derniere: string; prochaine: string } {
  const pour = a.portee === 'copropriete' ? 'pour la copropriété' : 'pour l’immeuble (aucune copropriété rattachée)';
  return {
    derniere: `Dernière AGO connue ${pour} : ${a.derniere === null ? MOT_AUCUNE_CONNUE : `${dateAgoFr(a.derniere.date)} (saisie depuis : ${a.derniere.source})`}`,
    prochaine: `Prochaine AGO connue : ${a.prochaine === null ? MOT_AUCUNE_CONNUE : dateAgoFr(a.prochaine.date)}`,
  };
}
