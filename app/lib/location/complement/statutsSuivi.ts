/**
 * ══ 🔴🔴 SUIVI DES COMPLÉMENTS — LES STATUTS CALCULÉS CÔTÉ SERVEUR (Arno, 05/12/2026). MODULE PUR. ══════════════════════════════════════════
 * - le statut des RELANCES de chaque ligne : « Relances activées » (vert) seulement si une relance automatique est réellement à venir — le même
 *   filtre que l'envoi des relances (`traitementRepo` : actives, en attente ou retour partiel, une date prévue, le maximum pas atteint) ; sinon
 *   « Relances arrêtées » (rouge), avec SA raison ;
 * - « Tout validé » : par le bouton « Tout valider » (vert plein), ou ligne par ligne (contour vert) ;
 * - la demande a-t-elle reçu une réponse du propriétaire (l'ordre des blocs de la ligne dépliée) ?
 */

/**
 * 🔴🔴 (Arno, 14/12/2026) « Cette situation doit être impossible : un seul statut par ligne de propriétaire, pour que l'on comprenne la situation d'un seul
 * coup d'œil. » — L'ÉTAT DES RELANCES D'UNE LIGNE, UN SEUL À LA FOIS, calculé ICI et affiché PARTOUT avec le même libellé (la pastille de la ligne, le
 * cartouche « Relance Off · N » de sa catégorie, le détail « Relances », la suite de la demande) :
 *   — « Relances actives » (vert) : une relance automatique est RÉELLEMENT programmée (le même filtre que la passe des relances), avec sa date ;
 *   — « Relances arrêtées » (rouge) : arrêtées par un collaborateur (et les autres arrêts : demande classée, mail en erreur, réponse partielle reçue) ;
 *   — « Relances terminées » (gris) : plus rien ne partira — le nombre maximum atteint, ou le retour complet ;
 *   — « Annulées par le propriétaire » : son arrêt confirmé (comportement inchangé).
 * CE QU'IL Y AVAIT AVANT : la pastille lisait cet état, mais le détail et la case « Relances automatiques » lisaient l'interrupteur et la date en base —
 * « Reprendre » sur 5 relances déjà envoyées sur 5 les montrait « prochaine le … » sous une pastille « Relances arrêtées », et rien ne serait parti.
 */
export type EtatRelancesLigne = 'actives' | 'arretees' | 'terminees' | 'annulees';
export const MOTS_ETAT_RELANCES: Readonly<Record<EtatRelancesLigne, string>> = {
  actives: 'Relances actives', arretees: 'Relances arrêtées', terminees: 'Relances terminées', annulees: 'Annulées par le propriétaire',
};
export interface StatutRelances {
  /** vrai seulement pour « Relances actives » */ actives: boolean;
  /** la raison (au survol, et sous la pastille dans le détail) */ bulle: string;
  etat: EtatRelancesLigne; mot: string;
  /** la date de la relance programmée (« Relances actives » seulement) */ prochaine: string | null;
  /** le nombre maximum de relances est atteint (« Reprendre » propose alors un nouveau cycle) */ maxAtteint: boolean;
}
/** « 5 relances sur 5 déjà envoyées ». PUR. */
export const phraseMaximum = (d: Pick<EtatRelances, 'relancesFaites' | 'relancesMax'>): string =>
  `${d.relancesFaites} relance${d.relancesFaites > 1 ? 's' : ''} sur ${d.relancesMax ?? 'sans limite'} déjà envoyée${d.relancesFaites > 1 ? 's' : ''}`;
/** Le nombre maximum de relances est-il atteint ? (la passe des relances ne prend plus la demande). PUR. */
export const maximumAtteint = (d: Pick<EtatRelances, 'relancesFaites' | 'relancesMax'>): boolean => d.relancesMax !== null && d.relancesFaites >= d.relancesMax;
export interface EtatRelances {
  statut: string; relancesActives: boolean; prochaineRelanceLe: string | null; relancesFaites: number; relancesMax: number | null; motifArret: string | null;
  /** 🔴 (05/12/2026) l'arrêt des rappels CONFIRMÉ par le propriétaire */ rappelsRefusesLe?: string | null;
}
/** Le dernier arrêt manuel des relances, s'il n'a pas été repris depuis (lu au journal). */
export interface ArretManuel { par: string | null; le: string }

const FUSEAU = 'Europe/Paris';
/** 🔴🔴 (Arno, 05/12/2026) la raison des boutons de relance grisés (et le refus du serveur) : l'arrêt confirmé par le propriétaire. PUR. */
export const raisonRappelsRefuses = (iso: string): string => `Le propriétaire a demandé l’arrêt des rappels le ${dateHeure(iso).jour}`;
export const motifRappelsRefuses = (iso: string): string => `${raisonRappelsRefuses(iso)} : aucune relance ne peut lui être envoyée.`;
export const dateHeure = (iso: string): { jour: string; heure: string } => {
  const d = new Date(iso);
  return { jour: d.toLocaleDateString('fr-FR', { timeZone: FUSEAU, day: '2-digit', month: '2-digit', year: 'numeric' }),
    heure: d.toLocaleTimeString('fr-FR', { timeZone: FUSEAU, hour: '2-digit', minute: '2-digit' }) };
};

/**
 * 🔴🔴 L'ÉTAT DES RELANCES d'une demande — LA seule fonction (voir `EtatRelancesLigne`). « Relances actives » seulement si une relance automatique est
 * RÉELLEMENT programmée : le même filtre que la passe des relances (`traitementRepo`) — actives, en attente ou retour partiel, une date prévue, le maximum
 * pas atteint, aucun arrêt du propriétaire. Sinon un des trois autres états, avec SA raison. PUR.
 */
export function statutRelances(d: EtatRelances, arret: ArretManuel | null = null): StatutRelances {
  const maxAtteint = maximumAtteint(d);
  const refuses = d.rappelsRefusesLe ?? null;
  if (refuses === null && d.relancesActives && (d.statut === 'en_attente' || d.statut === 'retour_partiel') && d.prochaineRelanceLe !== null && !maxAtteint) {
    const { jour, heure } = dateHeure(d.prochaineRelanceLe);
    const rang = d.relancesFaites + 1;
    return { actives: true, etat: 'actives', mot: MOTS_ETAT_RELANCES.actives, prochaine: d.prochaineRelanceLe, maxAtteint,
      bulle: `Prochaine relance le ${jour} à ${heure} (${d.relancesMax === null ? `${rang}, sans limite` : `${rang} sur ${d.relancesMax}`})` };
  }
  const fin = (etat: Exclude<EtatRelancesLigne, 'actives'>, bulle: string): StatutRelances =>
    ({ actives: false, etat, mot: MOTS_ETAT_RELANCES[etat], prochaine: null, maxAtteint, bulle });
  if (d.statut === 'classee') return fin('arretees', 'Demande classée');
  if (refuses !== null) return fin('annulees', `Annulées par le propriétaire le ${dateHeure(refuses).jour}`);
  if (d.motifArret === 'mail_en_erreur') return fin('arretees', 'Mail en erreur : les relances sont arrêtées');
  if (d.motifArret === 'refus_relances') return fin('annulees', 'Le propriétaire a refusé les rappels');
  if (d.statut === 'completee') return fin('terminees', 'Retour complet : plus rien à demander');
  if (maxAtteint) return fin('terminees', `Nombre maximum atteint : ${phraseMaximum(d)}, plus aucune ne partira`);
  if (arret !== null) return fin('arretees', `Relances arrêtées${arret.par !== null && arret.par !== '' ? ` par ${arret.par}` : ''} le ${dateHeure(arret.le).jour}`);
  if (d.statut === 'retour_partiel') return fin('arretees', 'Relances suspendues : le propriétaire a répondu (la suite se décide dans le suivi)');
  if (d.statut === 'arretee') return fin('arretees', 'Relances arrêtées');
  return fin('arretees', 'Aucune relance programmée');
}

type Evt = { evenement: string; le: string; auteur: string | null; detail: Record<string, unknown> | null };

/** Le dernier arrêt manuel, s'il n'a pas été suivi d'une reprise (« Reprendre », « Continuer à demander »). Journal du plus récent au plus ancien. PUR. */
export function arretManuel(journal: readonly Evt[]): ArretManuel | null {
  const dernier = journal.find((e) => e.evenement === 'arreter' || e.evenement === 'reprendre' || e.evenement === 'continuer');
  return dernier !== undefined && dernier.evenement === 'arreter' ? { par: dernier.auteur, le: dernier.le } : null;
}

/** « Tout validé » par le BOUTON « Tout valider » (au moins une validation faite par lui) — sinon : ligne par ligne. PUR. */
export const toutValideParBouton = (journal: readonly Evt[]): boolean => journal.some((e) => e.evenement === 'valider' && e.detail?.tout === true);

/** Le propriétaire a-t-il envoyé au moins une information (une réponse traitée, une valeur reçue ou proposée) ? PUR. */
export function aRecuUneReponse(d: { statut: string; champs: readonly { etat: string; origine: string | null }[]; historique: readonly { evenement: string; resultat: string | null }[] }): boolean {
  return d.statut === 'retour_partiel'
    || d.champs.some((c) => c.etat === 'propose' || (c.etat === 'recu' && c.origine === 'proprietaire'))
    || d.historique.some((e) => e.evenement === 'reponse' && (e.resultat === 'retour_partiel' || e.resultat === 'completee'));
}
