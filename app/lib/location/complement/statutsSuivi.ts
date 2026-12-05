/**
 * ══ 🔴🔴 SUIVI DES COMPLÉMENTS — LES STATUTS CALCULÉS CÔTÉ SERVEUR (Arno, 05/12/2026). MODULE PUR. ══════════════════════════════════════════
 * - le statut des RELANCES de chaque ligne : « Relances activées » (vert) seulement si une relance automatique est réellement à venir — le même
 *   filtre que l'envoi des relances (`traitementRepo` : actives, en attente ou retour partiel, une date prévue, le maximum pas atteint) ; sinon
 *   « Relances arrêtées » (rouge), avec SA raison ;
 * - « Tout validé » : par le bouton « Tout valider » (vert plein), ou ligne par ligne (contour vert) ;
 * - la demande a-t-elle reçu une réponse du propriétaire (l'ordre des blocs de la ligne dépliée) ?
 */

export interface StatutRelances { actives: boolean; bulle: string }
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

/** Le statut des relances d'une demande (la pastille de chaque ligne et sa bulle). PUR. */
export function statutRelances(d: EtatRelances, arret: ArretManuel | null = null): StatutRelances {
  const maxAtteint = d.relancesMax !== null && d.relancesFaites >= d.relancesMax;
  const refuses = d.rappelsRefusesLe ?? null;
  if (refuses === null && d.relancesActives && (d.statut === 'en_attente' || d.statut === 'retour_partiel') && d.prochaineRelanceLe !== null && !maxAtteint) {
    const { jour, heure } = dateHeure(d.prochaineRelanceLe);
    const rang = d.relancesFaites + 1;
    return { actives: true, bulle: `Prochaine relance le ${jour} à ${heure} (${d.relancesMax === null ? `${rang}, sans limite` : `${rang} sur ${d.relancesMax}`})` };
  }
  const raison = d.statut === 'classee' ? 'Demande classée'
    : refuses !== null ? `Annulées par le propriétaire le ${dateHeure(refuses).jour}`
    : d.motifArret === 'mail_en_erreur' ? 'Mail en erreur : les relances sont arrêtées'
      : d.motifArret === 'refus_relances' ? 'Le propriétaire a refusé les rappels'
        : d.statut === 'completee' ? 'Retour complet : plus rien à demander'
          : maxAtteint ? `Nombre maximum atteint (${d.relancesFaites} sur ${d.relancesMax})`
            : arret !== null ? `Relances arrêtées${arret.par !== null && arret.par !== '' ? ` par ${arret.par}` : ''} le ${dateHeure(arret.le).jour}`
              : d.statut === 'retour_partiel' ? 'Relances suspendues : le propriétaire a répondu (la suite se décide dans le suivi)'
                : d.statut === 'arretee' ? 'Relances arrêtées'
                  : 'Aucune relance à venir';
  return { actives: false, bulle: raison };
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
