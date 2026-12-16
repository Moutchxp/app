/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 10h21) LA COLONNE « PROPRIÉTAIRE » DE LA LIGNE DÉPLIÉE (écran Compléments) ══════════════════════════════════════════
 *
 * « Je veux que lorsque l'on déploie totalement une ligne propriétaire, on puisse aussi y voir les coordonnées du propriétaire : téléphone et
 * mail. » Dans le cadre résumé (État / Demandée / Relances / Bien), une colonne « Propriétaire » : le nom, le(s) téléphone(s), l'e-mail.
 *
 *   · LES PERSONNES DE LA FICHE DU BIEN : les mêmes, dans le même ordre (`proprietairesDesBiens`, annuaireRepo : le propriétaire de l'import puis
 *     les copropriétaires en cours, vivants, non archivés) ; plusieurs copropriétaires sont TOUS listés, et celui à qui la demande a été envoyée
 *     est marqué « destinataire de la demande ». Le destinataire qui n'est plus (ou pas) sur la fiche du bien reste listé, en dernier : c'est à
 *     lui que la demande est partie.
 *   · LES COORDONNÉES DE LA FICHE : les mêmes lignes, dans le même ordre, avec la même mise en forme (`contactsDesPersonnes`, annuaireRepo).
 *   · RIEN D'INVENTÉ : uniquement ce que la base connaît ; une information absente n'apparaît pas (une personne sans nom ni coordonnée non plus).
 *
 * PUR et sans dépendance serveur : l'écran (composant du navigateur) l'importe.
 */

/** Une coordonnée telle que la fiche la montre (la forme de `ContactAffiche`, annuaireRepo). */
export interface CoordonneeProprietaire {
  id: number;
  sorte: 'telephone' | 'email';
  /** ce qui se compose ou s'écrit (l'adresse du mail) */
  valeur: string;
  /** ce qui s'affiche (le numéro groupé par deux, l'adresse telle qu'elle a été saisie) */
  affichage: string;
  libelle: string | null;
  typeAnnotation: 'mobile' | 'fixe' | null;
  /** ce qui accompagnait le numéro (« M. Moreau », un second numéro) : une petite note sous lui */
  note: string | null;
  /** plus dans le dernier export WIPPIMMO (la fiche l'écrit « retiré de l'export ») */
  absent: boolean;
}

/** Une personne de la colonne « Propriétaire ». */
export interface ProprietaireSuivi {
  id: number;
  /** le nom affiché par la fiche du bien (`nom_complet`) ; vide s'il n'est pas connu */
  nom: string;
  /** la demande lui a été envoyée */
  destinataire: boolean;
  coordonnees: CoordonneeProprietaire[];
}

/** La marque du destinataire, quand le bien a plusieurs propriétaires. */
export const MOT_DESTINATAIRE = 'destinataire de la demande';

/** Le titre de la colonne : « Propriétaire », ou « Propriétaires » quand il y en a plusieurs. PUR. */
export const titreColonneProprietaires = (n: number): string => (n > 1 ? 'Propriétaires' : 'Propriétaire');

/** Le destinataire est marqué seulement quand la colonne liste plusieurs personnes (seul, il est évidemment celui à qui la demande est partie). PUR. */
export const marquerDestinataire = (liste: readonly ProprietaireSuivi[], p: ProprietaireSuivi): boolean => liste.length > 1 && p.destinataire;

/**
 * Les personnes de la colonne d'UNE demande, à partir des lectures groupées : les propriétaires du bien (ordre de la fiche), puis le destinataire
 * s'il n'en fait pas partie ; chacune avec ses coordonnées. Une personne sans nom ni coordonnée n'apparaît pas. PUR.
 */
export function proprietairesDeLaDemande(
  d: { lotId: number | null; proprietaireId: number },
  lus: {
    parBien: ReadonlyMap<number, readonly { id: number; nom: string }[]>;
    personnes: ReadonlyMap<number, { id: number; nom: string }>;
    coordonnees: ReadonlyMap<number, readonly CoordonneeProprietaire[]>;
  },
): ProprietaireSuivi[] {
  const duBien = d.lotId === null ? [] : [...(lus.parBien.get(d.lotId) ?? [])];
  const horsBien = duBien.some((p) => p.id === d.proprietaireId) ? null : lus.personnes.get(d.proprietaireId) ?? null;
  const vus = new Set<number>();
  return [...duBien, ...(horsBien === null ? [] : [horsBien])]
    .filter((p) => !vus.has(p.id) && vus.add(p.id) !== undefined)
    .map((p) => ({ id: p.id, nom: (p.nom ?? '').trim(), destinataire: p.id === d.proprietaireId, coordonnees: [...(lus.coordonnees.get(p.id) ?? [])] }))
    .filter((p) => p.nom !== '' || p.coordonnees.length > 0);
}
