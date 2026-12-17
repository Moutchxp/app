'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { aRecuUneReponse, maximumAtteint, MOTS_ETAT_RELANCES, phraseMaximum, raisonRappelsRefuses, statutRelances, type StatutRelances } from '../../../../lib/location/complement/statutsSuivi';
import { AUTRE_MOTIF, BADGE_COMPLEMENTAIRE, BLOCS_BIEN_PRINCIPAL, descripteur, ICONE_COMPLEMENTAIRE, estEnvoyable, groupesRubriques, SOUS_TITRES_BIEN, titreBienPrincipal, libelleComplet, MOTIFS_CLASSEMENT, intituleAdresse, intituleAnnexe, lireCleAnnexe, ordonner, TITRES_RANGEES } from '../../../../lib/location/complement/catalogue';
import { CSS_CHAMPS_COMPLEMENT } from '../../../../lib/location/complement/style';
import { BOUTON_ENVOYER_DECOMPTE, MOT_AUCUN_DESTINATAIRE, suiviParDestinataire, texteSuiviDestinataire, type Destinataire, type SuiviDestinataire } from '../../../../lib/location/complement/envoiDecompte';
import type { Compteurs, DemandeSuivi, PieceSuivi, StatutDemande } from '../../../../lib/location/complement/suiviRepo';
import { CLE_PIECE_DECOMPTE, libellePiece } from '../../../../lib/location/complement/pieces';
import { FenetreCarte } from '../gestion/CartesPersonnes';
import { CommentairesProprietaire, CSS_COMMENTAIRES_PROPRIETAIRE } from './ComplementsProprietaireFiche';
import { CSS_LOCATION_ECRANS, EnTeteLocation } from './commun';
import { avecConfirmations, ChampComplement, champRempli, Libelle, saisiesAConfirmerDe, valeursAEnvoyer } from './ChampsComplement';
import { CSS_CONFIRMATION_SAISIE, useConfirmationsSaisie } from './ConfirmationSaisie';
import { CSS_CHAMP_ADRESSE } from '../gestion/ChampAdresseBan';
import { API_COMPLEMENT, useLectureComplement } from './complementFormulaire';
import { ListeChoix } from './ListeChoix';
import { PLAFONDS, RYTHMES_LIBELLES } from './ModaleComplement';
import { BlocCategorieSuivi, CarteLigneSuivi } from './SuiviCartes';
import { BoutonDemandeComplement } from './DemandeComplementSuivi';
import { PLAFOND_DEFAUT, provenanceDemande, RYTHME_DEFAUT } from '../../../../lib/location/complement/selecteur';
import { AIDE_REDEMANDER, MOT_REDEMANDER, propositionRedemande } from '../../../../lib/location/complement/redemande';
import { CSS_VINGT_POURCENT } from './VingtPourcent';
import { BOUTON_CONFIRMER_ECART, BOUTON_IGNORER_ECART, MOT_ECART_AGO, phraseDecision, phraseEcart } from '../../../../lib/location/complement/ecartAgo';
import { dateAgoFr } from '../../../../lib/location/complement/agoConnues';
import { AnnonceEnregistre, BadgeEnregistre, CSS_RETOUR_ENREGISTRE, ENTETES_CONFIRMATION_PROPRE, useRetourEnregistre } from './RetourEnregistre';
import { raisonNonVidable, texteSaisie } from '../../../../lib/location/complement/vider';
import { AvecEcritureGestion, ColonneProprietaires, CSS_PROPRIETAIRES_DEMANDE } from './ProprietairesDemande';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic pour les gestes qui envoient un mail, et leur reprise quand le serveur n'est pas atteint (même clé, jamais deux mails)
import { nouvelleCleGeste } from '../../../../lib/gestion/gesteIdempotent';
import { MOTIF_ARRET_REPRISE, motifLimiteReprise, requeteAvecReprise, type RepriseGeste } from '../../../../lib/gestion/gesteReprise';
import { ENTETES_CONFIRMATION_REPRISE } from '../../../../lib/location/confirmationEnregistrement';
import { GesteNonAboutiLigne, LigneAttenteGeste, useGesteAvecReprise } from './GesteAvecReprise';

/**
 * ══ 🔴🔴 TUILE LOCATION — LE SUIVI « COMPLÉMENTS PROPRIÉTAIRES » (/admin/location/complements ; Arno, 05/12/2026) ═══════════════════════════════
 * Construit sur le modèle des suivis existants (lignes `vgp-*` qui se déplient, recherche, capsules de compteurs) :
 *   · compteurs : sollicités au total, En attente, Retour partiel, Retour complet, Arrêtée (stoppée, refus des relances, mail en erreur),
 *     Classée manuellement — un clic filtre la liste ;
 *   · recherche par propriétaire, bien, adresse ou e-mail ;
 *   · chaque ligne : les informations demandées et leur état, l'historique (envoi, relances, ouvertures, réponses), et les gestes (compléter,
 *     accepter / refuser une valeur proposée, informations demandées, rythme, arrêter, relancer maintenant, classer avec un motif obligatoire).
 * Tout geste est journalisé côté serveur avec son auteur ; aucune demande ne s'efface.
 */
/** 🔴🔴 (Arno, 15/12/2026) le réglage de l'envoi du décompte (568), lu avec la liste : automatique ou manuel, et les destinataires */
interface ReglageEnvoiAffiche { disponible: boolean; automatique: boolean; destinataires: readonly Destinataire[] }
interface Suivi { disponible: boolean; compteurs: Compteurs; demandes: DemandeSuivi[]; envoiDecompte?: ReglageEnvoiAffiche }

export const LIBELLE_STATUT: Record<StatutDemande, string> = {
  en_attente: 'En attente', retour_partiel: 'Retour partiel', completee: 'Retour complet', arretee: 'Arrêtée', classee: 'Classée définitivement',
};
const LIBELLE_ARRET: Record<string, string> = { stoppee: 'relances arrêtées par l’agence', refus_relances: 'le propriétaire ne veut plus de rappels', mail_en_erreur: 'mail en erreur' };
const EVENEMENTS: Record<string, string> = {
  creation: 'Demande créée', mail_proprietaire: 'Mail envoyé au propriétaire', mail_copie: 'Copie envoyée au collaborateur', ouverture: 'Page ouverte',
  lecture_envoi: 'Envoi reçu par la page', lecture_arret: 'Page « Ne plus recevoir ces rappels » ouverte', envoi: 'Réponse envoyée par le propriétaire',
  arret: '« Ne plus recevoir ces rappels »', reponse: 'Réponse traitée', reponse_refusee: 'Réponse refusée (contrôle interne)', arret_proprietaire: 'Rappels refusés par le propriétaire',
  mail_accuse: 'Accusé de réception au propriétaire', mail_notification: 'Notification au collaborateur', relance: 'Relance', completee_agence: 'Complétée par l’agence',
  completer_agence: 'Champ complété par l’agence', modifier_agence: 'Information modifiée par l’agence', accepter_propose: 'Valeur proposée acceptée', refuser_propose: 'Valeur proposée refusée',
  modifier_champs: 'Informations demandées modifiées', modifier_rythme: 'Rythme des relances modifié', arreter: 'Relances arrêtées', classer: 'Classée définitivement',
  pris_en_compte: 'Valeurs du propriétaire prises en compte', lecture_adresse: 'Recherche d’adresse sur la page', valider: 'Informations validées',
  refuser: 'Information refusée', reprendre: 'Relances reprises', reponse_ouverte: 'Réponse ouverte (plus « nouvelle »)', continuer: 'Demande relancée (informations manquantes)',
  // 🔴🔴 (Arno, 15/12/2026) les dates d'AGO : l'écart tranché, la date identique validée d'office
  ecart_ago: 'Date d’AGO modifiée par le propriétaire : écart tranché', valider_auto: 'Validée automatiquement',
};
const RESULTATS: Record<string, string> = { envoye: 'envoyé', echec: 'échec', confirmee: 'nouvelle date confirmée', ignoree: 'écart ignoré, date enregistrée gardée',
  identique: 'identique, validée automatiquement', retour_partiel: 'retour partiel', completee: 'retour complet', invalide: 'lien non valide',
  limite: 'limite atteinte', refus_csrf: 'refusé : page expirée ou autre origine', refus_robot: 'refusé : robot', refus_forme: 'refusé : envoi mal formé',
  refus_taille: 'refusé : trop long', refus_champ: 'refusé : champ non demandé', refus_valeur: 'refusé : valeur non valide', commentaire: 'commentaire refusé', champ: 'champ refusé' };
const ETATS: Record<string, string> = { demande: 'Demandé', recu: 'Reçu du propriétaire', rempli_agence: 'Rempli par l’agence', propose: 'Valeur proposée par le propriétaire',
  refuse: 'Valeur proposée refusée', retire: 'Retiré de la demande' };
/** « jj/mm à hh:mm » (heure de Paris). */
const jourHeure = (iso: string | null): string => {
  if (iso === null) return '';
  const d = new Date(iso);
  const j = d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit' });
  const h = d.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
  return `${j} à ${h}`;
};
const quand = (iso: string | null): string => (iso === null ? '—' : new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
/**
 * 🔴🔴 (Arno, 05/12/2026) LES CATÉGORIES, de haut en bas, comme le suivi « 20 % à restituer » : des BANDES pleine largeur (teinte, titre gras, pastille du
 * nombre de lignes, flèche pour déplier). « Classées définitivement » réunit les demandes arrêtées et celles classées à la main (motif sur chaque ligne).
 */
export type CategorieSuivi = 'en_attente' | 'retour_partiel' | 'completee' | 'classees' | 'annulees';
export const CATEGORIES_SUIVI: readonly { cle: CategorieSuivi; titre: string; statuts: readonly StatutDemande[]; teinte: string }[] = [
  { cle: 'en_attente', titre: 'En attente', statuts: ['en_attente'], teinte: 'preparer' },
  { cle: 'retour_partiel', titre: 'Retour partiel', statuts: ['retour_partiel'], teinte: 'urgence' },
  { cle: 'completee', titre: 'Retour complet', statuts: ['completee'], teinte: 'attente' },
  { cle: 'classees', titre: 'Classées définitivement', statuts: ['arretee', 'classee'], teinte: 'faites' },
  // 🔴🔴 (Arno, 05/12/2026) la 5ᵉ bande, SOUS « Classées définitivement » et séparée d'elles : l'arrêt des rappels confirmé par le propriétaire
  { cle: 'annulees', titre: 'Relances annulées par le propriétaire', statuts: [], teinte: 'annulees' },
];
/**
 * 🔴🔴 (Arno, 05/12/2026) la catégorie d'une demande : le propriétaire a CONFIRMÉ l'arrêt des rappels (ni complète ni classée) → « Relances annulées par le
 * propriétaire » ; il répond ensuite → Retour partiel / Retour complet ; l'agence la classe → « Classées définitivement ». Sinon : par son statut. PUR.
 */
export function categorieDeDemande(d: Pick<DemandeSuivi, 'statut' | 'motifArret'> & { rappelsRefusesLe?: string | null }): CategorieSuivi {
  if (d.statut === 'arretee' && d.motifArret === 'refus_relances') return 'annulees';
  return CATEGORIES_SUIVI.find((c) => c.statuts.includes(d.statut))?.cle ?? 'classees';
}
/** La mention d'une demande sortie de « Relances annulées » par une réponse du propriétaire. PUR. */
export const mentionAnnulationAnterieure = (d: Pick<DemandeSuivi, 'statut'> & { rappelsRefusesLe?: string | null }): string | null =>
  d.rappelsRefusesLe && d.statut !== 'arretee' && d.statut !== 'classee' ? `Le propriétaire avait annulé les rappels le ${jourCourt(d.rappelsRefusesLe)}` : null;
const jourCourt = (iso: string): string => new Date(iso.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' });
/** 🔴 (Arno, 05/12/2026) UN SEUL badge : la demande a-t-elle au moins une valeur « À valider » (proposée, ou recopiée pas encore validée) ? PUR. */
export const aValider = (d: Pick<DemandeSuivi, 'champs'>): boolean => d.champs.some((c) => c.etat === 'propose' || (c.etat === 'recu' && c.origine === 'proprietaire' && !c.prisEnCompte));
/** Le motif d'une demande classée définitivement (arrêtée : pourquoi ; classée : le motif saisi). PUR. */
export const motifClassement = (d: Pick<DemandeSuivi, 'statut' | 'motifArret' | 'classementMotif'>): string | null =>
  d.statut === 'classee' ? (d.classementMotif ?? 'classée manuellement') : d.statut === 'arretee' ? (d.classementMotif ?? (d.motifArret !== null ? LIBELLE_ARRET[d.motifArret] ?? d.motifArret : 'arrêtée')) : null;

type ReponseGesteSuivi = { etat?: string; motif?: string; message?: string; data?: { valides?: string[]; refus?: { cle: string; motif: string }[] } };
const MOTIF_SANS_REPONSE = 'Le serveur n’a pas répondu : rien n’a été modifié.';
/** Ce que l'écran dit d'une réponse du serveur : rien (fait), ou le motif. PUR. */
function motifDeLaReponse(d: ReponseGesteSuivi | null): string | null {
  if (d === null) return MOTIF_SANS_REPONSE;
  // 🔴 (05/12/2026) « Tout valider » partiel : ce que la fiche a refusé est DIT (la valeur reste « À valider »), jamais tu
  if (d.etat === 'ok' && (d.data?.refus ?? []).length > 0) {
    return `${(d.data?.valides ?? []).length > 0 ? `Validé : ${(d.data?.valides ?? []).length}. ` : ''}Reste à valider — ${(d.data?.refus ?? []).map((x) => `${libelleComplet(x.cle)} : ${x.motif}`).join(' · ')}`;
  }
  return d.etat === 'ok' ? null : (d.motif ?? d.message ?? 'Refusé.');
}
const entetesGeste = (propre: boolean): Record<string, string> => (propre ? { ...ENTETES_CONFIRMATION_PROPRE } : { 'Content-Type': 'application/json' });
/** Un geste du suivi. `propre` (🔴 Arno, 15/12/2026, 23h52) : l'écran confirme lui-même (« ✓ Enregistré » près de la ligne) — aucune fenêtre de l'hôte. */
async function geste(corps: Record<string, unknown>, propre = false): Promise<string | null> {
  try {
    const r = await fetch(API_COMPLEMENT, { method: 'POST', headers: entetesGeste(propre), body: JSON.stringify(corps) });
    const d = (await r.json()) as ReponseGesteSuivi | null;
    return motifDeLaReponse(typeof d === 'object' ? d : null);
  } catch { return MOTIF_SANS_REPONSE; }
}
/**
 * 🔴🔴 (Arno, 17/12/2026) UN GESTE QUI ENVOIE UN MAIL (« Relancer maintenant », « Redemander », le décompte), avec sa clé dans `corps` : tant que le
 * serveur n'est pas atteint, le MÊME corps repart (5 s, 15 s, 30 s, puis 30 s, pendant 10 min) ; une réponse du serveur est dite comme avant.
 * 🔴🔴 (Arno, 17/12/2026) EXPORTÉ, tel quel : « Envoyer le décompte aux destinataires » de la ligne « Suivi Complément propriétaire » (fiche du bien) — même
 * clé par clic, même reprise que cet écran.
 */
export async function gesteAvecReprise(corps: Record<string, unknown>, propre: boolean, reprise: RepriseGeste): Promise<{ motif: string | null; reprise?: 'limite' | 'arret'; essais?: number }> {
  const body = JSON.stringify(corps);
  // l'hôte des confirmations garde ses fenêtres (succès, refus) mais se tait sur une COUPURE : c'est la ligne « en attente » qui la dit (`reprise`)
  const headers: Record<string, string> = propre ? { ...ENTETES_CONFIRMATION_PROPRE } : { ...ENTETES_CONFIRMATION_REPRISE };
  const i = await requeteAvecReprise(() => fetch(API_COMPLEMENT, { method: 'POST', headers, body }), reprise);
  if (i.issue === 'limite') return { motif: motifLimiteReprise(i.essais), reprise: 'limite', essais: i.essais };
  if (i.issue === 'arret') return { motif: MOTIF_ARRET_REPRISE, reprise: 'arret', essais: i.essais };
  return { motif: motifDeLaReponse(typeof i.d === 'object' && i.d !== null ? i.d as ReponseGesteSuivi : null) };
}
/** Les gestes du suivi qui ENVOIENT un mail : ils portent une clé par clic et reprennent. Les autres (valider, rythme, arrêter, classer…) : comme avant. */
const GESTES_MAIL: ReadonlySet<string> = new Set(['relancer', 'continuer', 'envoi_decompte']);
/** De quoi il s'agissait, pour l'alerte à l'administrateur si le geste n'aboutit pas (jamais une adresse). PUR. (Exporté le 17/12/2026 : la fiche du bien.) */
export const libelleGesteMail =(action: string, d: Pick<DemandeSuivi, 'id' | 'proprietaire'>): string => (action === 'envoi_decompte'
  ? `Envoi du décompte de charges (demande de complément n° ${d.id}, ${d.proprietaire})`
  : action === 'continuer' ? `Redemande au propriétaire (demande de complément n° ${d.id}, ${d.proprietaire})`
    : `Relance de la demande de complément n° ${d.id} (${d.proprietaire})`);

/**
 * `droitGestion` (Arno, 16/12/2026, 10h21) : le compte a AUSSI le droit Gestion — l'e-mail du propriétaire (colonne « Propriétaire » de la ligne
 * dépliée) ouvre alors la rédaction d'un mail depuis gestion@, le module de la fiche du bien. Sans lui (défaut), le contexte d'écriture n'est pas lu
 * (sa route le refuserait) et l'e-mail est un lien mailto: simple ; le reste de l'écran est identique.
 */
export function SuiviComplements({ droitGestion = false }: { droitGestion?: boolean }) {
  const ecran = <EcranSuiviComplements />;
  return droitGestion ? <AvecEcritureGestion>{ecran}</AvecEcritureGestion> : ecran;
}

function EcranSuiviComplements() {
  // 🔴🔴 (Arno, 15/12/2026, après-midi) « dès que je tape une lettre, je dois recliquer dans le champ de saisie et aucun filtre ne s'applique » — CE QU'IL Y
  //    AVAIT : chaque lettre relisait la liste au serveur ; pendant la lecture, la liste ET le champ disparaissaient (le focus perdu). Désormais la liste est
  //    lue UNE fois et filtrée sur place, à chaque lettre : le champ ne quitte jamais l'écran.
  const [texte, setTexte] = useState('');
  const filtre = normaliserRecherche(texte);
  // 🔴 (Arno, 05/12/2026) une lecture toujours FINIE : délai maximal, erreur dite avec « Réessayer », session expirée appelée par son nom
  const { etat, rafraichir, reessayer } = useLectureComplement<Suivi>('suivi=1&q=');
  const [ouverte, setOuverte] = useState<number | null>(null);
  // les catégories : repliées par défaut ; la ligne du lien du mail ouvre la sienne ; une recherche ouvre celles qui ont un résultat
  const [categoriesOuvertes, setCategoriesOuvertes] = useState<Partial<Record<CategorieSuivi, boolean>>>({});
  const [demandeDuLien, setDemandeDuLien] = useState<number | null>(null);
  /**
   * 🔴🔴 (Arno, 15/12/2026, 14h10) « lorsque l'on efface toutes les lettres, il faut que toutes les lignes de catégorie en dessous reprennent leur statut en une
   * seule ligne (non déployées). […] il faut rechercher dans toutes les catégories du dessous, pas seulement dans la catégorie En attente » : chaque changement
   * de la recherche rend aux catégories leur état DE RECHERCHE — dépliées si elles ont un résultat, repliées sinon (un geste fait pendant une recherche ne vaut
   * que jusqu'à la lettre suivante) ; vidée, lettre à lettre ou par la croix : toutes repliées sur une ligne.
   */
  const changerTexte = (v: string): void => {
    setTexte(v);
    const f = normaliserRecherche(v);
    if (f === filtre) return;
    setCategoriesOuvertes({});
    if (f === '') setDemandeDuLien(null);
  };
  const [versNouvelle, setVersNouvelle] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const d = Number(q.get('demande'));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la ligne du lien du mail, une fois
    if (Number.isInteger(d) && d > 0) { setOuverte(d); setDemandeDuLien(d); }
    // 🔴 (Arno, 05/12/2026) la pastille ROUGE du raccourci : droit sur la première nouvelle réponse
    else if (q.get('nouvelle') === '1') setVersNouvelle(true);
  }, []);
  const lu = etat.etat === 'ok' ? etat.data : null;
  // la liste vue : filtrée par la recherche (toutes les catégories, leurs compteurs suivent)
  const suivi = useMemo(() => (lu === null ? null : { ...lu, demandes: lu.demandes.filter((d) => correspondRecherche(d, filtre)) }), [lu, filtre]);
  // 🔴🔴 (Arno, 05/12/2026) LES NOUVELLES RÉPONSES : en tête de leur catégorie ; la première, ouverte d'office quand on arrive par la pastille rouge
  const ordreAffiche = (l: readonly DemandeSuivi[]): DemandeSuivi[] => [...l].sort((a, b) => (b.nouvelleReponseLe ? 1 : 0) - (a.nouvelleReponseLe ? 1 : 0)
    || (b.nouvelleReponseLe ?? '').localeCompare(a.nouvelleReponseLe ?? ''));
  const nouvelles = suivi === null ? [] : CATEGORIES_SUIVI.flatMap((c) => ordreAffiche(suivi.demandes.filter((d) => categorieDeDemande(d) === c.cle)))
    .filter((d) => d.nouvelleReponseLe);
  const allerA = (id: number): void => {
    setOuverte(id); setDemandeDuLien(id);
    setTimeout(() => {
      const el = document.querySelector(`[data-cpls-demande="${id}"]`);
      const reduit = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (el instanceof HTMLElement && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start', behavior: reduit ? 'auto' : 'smooth' });
    }, 60);
  };
  useEffect(() => {
    if (suivi === null) return;
    if (versNouvelle && nouvelles[0] !== undefined) { setVersNouvelle(false); allerA(nouvelles[0].id); } // eslint-disable-line react-hooks/set-state-in-effect -- une fois
    else if (demandeDuLien !== null && ouverte === demandeDuLien) allerA(demandeDuLien);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- à la première lecture
  }, [suivi === null]);
  // ouvrir une ligne qui porte une nouvelle réponse : elle n'est plus nouvelle (pour tout le monde) — le badge reste visible jusqu'à la prochaine lecture
  const vues = useRef(new Set<number>());
  useEffect(() => {
    if (ouverte === null || suivi === null || vues.current.has(ouverte)) return;
    const d = suivi.demandes.find((x) => x.id === ouverte);
    if (d?.nouvelleReponseLe) { vues.current.add(ouverte); void geste({ demandeId: ouverte, action: 'vu' }); }
  }, [ouverte, suivi]);
  const categorieDe = (d: DemandeSuivi): CategorieSuivi => categorieDeDemande(d);
  const estOuverte = (c: CategorieSuivi, lignes: readonly DemandeSuivi[]): boolean => categoriesOuvertes[c]
    ?? ((filtre !== '' && lignes.length > 0) || (demandeDuLien !== null && lignes.some((d) => d.id === demandeDuLien)));
  return (
    <div className="loc-page loc-ample" data-suivi-complements>
      <style>{CSS_LOCATION_ECRANS + CSS_VINGT_POURCENT + CSS_CHAMPS_COMPLEMENT + CSS_CHAMP_ADRESSE + CSS_SUIVI_COMPLEMENTS + CSS_COMMENTAIRES_PROPRIETAIRE + CSS_CONFIRMATION_SAISIE + CSS_RETOUR_ENREGISTRE + CSS_PROPRIETAIRES_DEMANDE}</style>
      <EnTeteLocation titre="Compléments propriétaires"
        sous="Les demandes de compléments envoyées aux propriétaires : ce qui a été demandé, reçu, relancé ; compléter, relancer, arrêter ou classer." />
      {/* 🔴🔴 (Arno, 15/12/2026, après-midi) « Sollicité en cours » : les demandes EN COURS seulement (En attente, Retour partiel, Retour complet) — ni les
          classées définitivement, ni les relances annulées par le propriétaire. CE QU'IL Y AVAIT : « Sollicités au total », toutes les demandes. */}
      {suivi !== null && suivi.disponible && <p className="cpls-total" data-cpls-compteur="en_cours">Sollicité en cours : <strong>{nombreEnCours(suivi.compteurs)}</strong></p>}
      {/* 🔴🔴 Arno (14/12/2026) — « Faire une demande de complément propriétaire », en haut de l'écran : le propriétaire (recherche), le bien, puis
          les informations manquantes ; une fois envoyée, la liste se relit (« Sollicité en cours », la ligne « En attente »). */}
      {suivi !== null && suivi.disponible && <p className="cpls-faire-demande"><BoutonDemandeComplement onEnvoye={rafraichir} /></p>}
      {/* 🔴🔴 (Arno, 15/12/2026) « Aucun destinataire → rien ne part, alerte sur l'écran Compléments » */}
      {suivi !== null && suivi.disponible && suivi.envoiDecompte?.disponible === true && suivi.envoiDecompte.destinataires.length === 0 && (
        <p className="cpls-alerte-envoi" role="status" data-cpls-envoi-aucun-destinataire>{MOT_AUCUN_DESTINATAIRE}</p>)}
      {etat.etat === 'charge' && <p className="vgp-aide">Chargement…</p>}
      {etat.etat === 'erreur' && (
        <div className="cpls-erreur" role="alert" data-cpls-erreur={etat.session ? 'session' : 'lecture'}>
          <p>{etat.message}</p>
          {etat.session
            ? <a className="svv-btn svv-btn-primary gst-btn" href={`/admin/login?retour=${encodeURIComponent('/admin/location/complements')}`} data-cpls-reconnecter>Se reconnecter</a>
            : <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={reessayer} data-cpls-reessayer>Réessayer</button>}
        </div>
      )}
      {suivi !== null && !suivi.disponible && <p className="vgp-aide">Le suivi sera disponible après la mise à jour de la base (migration 553).</p>}
      {suivi !== null && suivi.disponible && (
        <>
          <div className="vgp-recherche" role="search">
            <input value={texte} onChange={(e) => changerTexte(e.target.value)} placeholder="Chercher un propriétaire, un bien, une adresse, un e-mail" aria-label="Rechercher"
              autoComplete="off" data-cpls-recherche />
            {texte !== '' && <button type="button" className="vgp-recherche-effacer" onClick={() => changerTexte('')} aria-label="Effacer la recherche">×</button>}
          </div>
          {filtre !== '' && suivi.demandes.length === 0 && <p className="vgp-aucun-resultat" data-cpls-aucun-resultat>Aucune demande pour cette recherche.</p>}
          {nouvelles.length > 1 && (
            <nav className="cpls-bandeau-nouvelles" aria-label="Nouvelles réponses" data-cpls-bandeau-nouvelles>
              <strong>{nouvelles.length} nouvelles réponses</strong>
              {nouvelles.map((d) => (
                <button key={d.id} type="button" className="cpls-lien-nouvelle" onClick={() => allerA(d.id)} data-cpls-aller={d.id}>
                  {d.proprietaire} — {d.adresse ?? 'fiche du propriétaire'} (reçue le {jourHeure(d.nouvelleReponseLe ?? null)})</button>
              ))}
            </nav>
          )}
          <div className="cpls-categories" data-cpls-compteurs>
            {CATEGORIES_SUIVI.map((c) => {
              const lignes = ordreAffiche(suivi.demandes.filter((d) => categorieDe(d) === c.cle));
              const nValider = lignes.filter(aValider).length;
              const nNouvelles = lignes.filter((d) => d.nouvelleReponseLe).length;
              // 🔴🔴 (Arno, 05/12/2026) sous « À valider » : « Relance Off · N » (le compte des pastilles « Relances arrêtées » des lignes, sur les données déjà lues)
              const nOff = CATEGORIES_RELANCE_OFF.includes(c.cle) ? nombreRelanceOff(lignes) : 0;
              return (
                <Fragment key={c.cle}>
                {/* 🔴🔴 (Arno, 05/12/2026) la 5ᵉ bande, nettement séparée des quatre autres (un fin séparateur et son petit intitulé) */}
                {c.cle === 'annulees' && <div className="cpls-separation" role="separator" aria-label="Rappels arrêtés par le propriétaire" data-cpls-separation><span>Rappels arrêtés par le propriétaire</span></div>}
                <BlocCategorieSuivi key={c.cle} classes={`cpls-cat cpls-cat--${c.cle} vgp-teinte vgp-teinte--${c.teinte}`} titre={c.titre} compteur={lignes.length}
                  ton={nNouvelles > 0 ? 'rouge' : null} ouvert={estOuverte(c.cle, lignes)}
                  onBasculer={(o) => {
                    // 🔴🔴 (Arno, 15/12/2026, 14h10) le navigateur annonce AUSSI les ouvertures et fermetures que la recherche provoque : seul un geste de
                    //    l'utilisateur (un état autre que celui que l'écran vient de poser) est retenu — sinon la recherche suivante ne déplierait plus rien
                    if (o === estOuverte(c.cle, lignes)) return;
                    setCategoriesOuvertes((x) => (x[c.cle] === o ? x : { ...x, [c.cle]: o }));
                  }}
                  donnees={{ 'data-cpls-categorie': c.cle, 'data-cpls-nombre': lignes.length }}
                  enTete={(nValider > 0 || nNouvelles > 0 || nOff > 0) && (
                    <span className="vgp-capsules" data-cpls-badges>
                      {/* 🔴 (Arno, 05/12/2026) ROUGE = nouvelle réponse seulement ; « À valider » en gris */}
                      {nNouvelles > 0 && <span className="vgp-capsule vgp-capsule--rouge" data-cpls-badge="nouvelle">Nouvelle réponse · {nNouvelles}</span>}
                      {nValider > 0 && <span className="vgp-capsule cpls-capsule-grise" data-cpls-badge="a_valider">À valider · {nValider}</span>}
                      {nOff > 0 && <span className="vgp-capsule cpls-capsule-relance-off" data-cpls-badge="relance_off"
                        title={`${nOff} ligne${nOff > 1 ? 's' : ''} sans relance programmée : ${detailRelanceOff(lignes)}`}>Relance Off · {nOff}</span>}
                    </span>
                  )}>
                  {lignes.length === 0 ? <p className="loc-muet" data-cpls-categorie-vide>Aucune demande.</p> : (
                    <ul className="vgp-liste" data-cpls-liste>
                      {lignes.map((d) => {
                        const motif = motifClassement(d);
                        return (
                          <CarteLigneSuivi key={d.id} classes={`cpls-ligne cpls-ligne--${d.statut}${d.nouvelleReponseLe ? ' cpls-ligne--nouvelle' : ''}`}
                            donnees={{ 'data-cpls-demande': d.id, ...(d.nouvelleReponseLe ? { 'data-cpls-nouvelle': d.nouvelleReponseLe } : {}) }} ouvert={ouverte === d.id}
                            onBasculer={() => setOuverte((x) => (x === d.id ? null : d.id))} detailId={`cpls-detail-${d.id}`}
                            gauche={<><span className="vgp-nom">{d.proprietaire}</span><span className="vgp-ligne-adresse">{d.adresse ?? 'Fiche du propriétaire'} · {d.email}</span>
                              {motif !== null && <span className="cpls-motif" data-cpls-motif>{LIBELLE_STATUT[d.statut]} — {motif}</span>}
                              {mentionAnnulationAnterieure(d) !== null && <span className="cpls-motif" data-cpls-annulation-anterieure>{mentionAnnulationAnterieure(d)}</span>}</>}
                            droite={<span className="cpls-badges-ligne">
                              {d.nouvelleReponseLe && <span className="vgp-capsule vgp-capsule--rouge" data-cpls-badge-ligne="nouvelle">Nouvelle réponse — reçue le {jourHeure(d.nouvelleReponseLe)}</span>}
                              {aValider(d) && <span className="vgp-capsule cpls-capsule-grise" data-cpls-badge-ligne="a_valider">À valider · {nombreAValider(d)}</span>}
                              {/* 🔴🔴 (Arno, 15/12/2026) une date d'AGO modifiée par le propriétaire, à trancher (contour rouge : le rouge plein reste « Nouvelle réponse ») */}
                              {nombreEcartsEnAttente(d) > 0 && <span className="vgp-capsule cpls-capsule-ecart" data-cpls-badge-ligne="ecart_ago">
                                {MOT_ECART_AGO}{nombreEcartsEnAttente(d) > 1 ? ` · ${nombreEcartsEnAttente(d)}` : ''}</span>}
                              {/* 🔴🔴 (Arno, 15/12/2026) « En cas d'échec : alerte » — le décompte n'a pas pu partir à un destinataire ; et, tant qu'un destinataire réglé
                                  ne l'a pas reçu (envoi manuel, destinataire ajouté ensuite), « Décompte à envoyer » */}
                              {envoiEnEchec(d, suivi.envoiDecompte ?? null) && <span className="vgp-capsule cpls-capsule-ecart" data-cpls-badge-ligne="envoi_echec">Décompte : envoi en échec</span>}
                              {!envoiEnEchec(d, suivi.envoiDecompte ?? null) && decompteAEnvoyer(d, suivi.envoiDecompte ?? null) && (
                                <span className="vgp-capsule" data-cpls-badge-ligne="envoi_a_faire">Décompte à envoyer</span>)}
                              <PastilleRelances d={d} />
                              <span className={`cpls-statut cpls-statut--${d.statut}`} data-cpls-statut>{LIBELLE_STATUT[d.statut]}</span></span>}
                            detail={ouverte === d.id ? <Detail d={d} onChange={rafraichir} reglage={suivi.envoiDecompte ?? null} /> : null} />
                        );
                      })}
                    </ul>
                  )}
                </BlocCategorieSuivi>
                </Fragment>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/* ══ 🔴🔴 (Arno, 05/12/2026) LA LIGNE DÉPLIÉE, NOUVELLE PRÉSENTATION ═══════════════════════════════════════════════════════════════════════════
   En-tête contrasté ; une BARRE D'ACTIONS en haut (toutes les actions d'avant : relancer, arrêter, classer, rubriques demandées, rythme, historique,
   et « Tout prendre en compte ») ; un TABLEAU DE SYNTHÈSE par nature de bloc, chacune sa carte teintée (intitulé | état | valeur) ; la saisie par
   l'agence s'ouvre sur place (« Compléter ») ; le commentaire du propriétaire dans son encadré. Une valeur du propriétaire est en ROUGE (icône ✉ et
   mention datée) jusqu'au « Pris en compte » ; ensuite couleur normale, mention discrète « Propriétaire ». */
export const NATURES: readonly { cle: string; titre: string; blocs: readonly string[]; icone: string }[] = [
  { cle: 'coordonnees', titre: 'Coordonnées du propriétaire', blocs: ['identite'], icone: 'M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 7c0-3 2.7-5 6-5s6 2 6 5' },
  // 🔴🔴 (Arno, 05/12/2026) UNE carte pour le bien principal (situation, description et surfaces, copropriété), titrée selon la famille (« Logement loué »…)
  { cle: 'bien', titre: 'Le bien loué', blocs: ['situation', 'bien', 'copropriete'], icone: 'M3 9.5 10 4l7 5.5V17H3Z M8 17v-4h4v4' },
  // 🔴 (Arno, 05/12/2026) les annexes : chacune sous son intitulé rouge (« Annexe — Parking »…)
  // 🔴🔴 (Arno, 14/12/2026) le bloc « Assemblée générale (AGO) » : la dernière et la prochaine AGO, leurs pièces (PV, convocation)
  { cle: 'ago', titre: 'Assemblée générale (AGO)', blocs: ['ago'], icone: 'M5 4h10v12H5Z M8 8h4 M8 11h4 M8 14h2' },
  { cle: 'annexes', titre: 'Annexes', blocs: ['annexe'], icone: 'M4 8h12v9H4Z M7 8V5h6v3' },
  { cle: 'caracteristiques', titre: 'Caractéristiques', blocs: ['caracteristiques'], icone: 'M5 5h10 M5 10h10 M5 15h6' },
  // 🔴🔴 (Arno, 14/12/2026) « Demande de décompte de charges annuelle » : HORS FICHE DU BIEN — en dernier, sa teinte, son icône, son badge
  { cle: 'decompte', titre: 'Demande de décompte de charges annuelle', blocs: ['decompte'], icone: ICONE_COMPLEMENTAIRE },
];
/** Le sous-titre d'une rubrique dans sa carte : son annexe, ou sa rangée (DPE, PNO) ; sinon rien. PUR. */
export function sousTitre(cle: string, intitules: ReadonlyMap<string, string> = new Map()): { texte: string; annexe: boolean; groupe: string } | null {
  const a = lireCleAnnexe(cle);
  // deux annexes de même sorte : l'intitulé numéroté du regroupement commun (« Annexe — Parking 1 », « … 2 »)
  if (a !== null) return { texte: intitules.get(`annexe_${a.repere}`) ?? intituleAnnexe(a.categorie), annexe: true, groupe: `annexe_${a.repere}` };
  const desc = descripteur(cle);
  // 🔴 (05/12/2026) la carte du bien principal : ses sous-groupes discrets (situation, description et surfaces, copropriété)
  if (desc !== undefined && BLOCS_BIEN_PRINCIPAL.includes(desc.bloc)) return { texte: SOUS_TITRES_BIEN[desc.bloc]!, annexe: false, groupe: desc.bloc };
  const r = desc?.rangee;
  const t = r === undefined ? null : TITRES_RANGEES[r];
  return t === null || t === undefined ? null : { texte: t, annexe: false, groupe: r! };
}
/**
 * 🔴🔴 (Arno, 05/12/2026) UN SEUL GESTE : toute valeur reçue du propriétaire est « À valider » (rouge, Valider / Refuser) — plus de « Proposé » ni de « Pris en
 * compte ». Validée : VERT net (pastille « Validé », valeur cochée, « Validé le … par … »). Refusée : barrée, grise (« Refusé le … par … »).
 */
export type EtatAffiche = 'demande' | 'a_valider' | 'valide' | 'agence' | 'modifie' | 'refuse' | 'retire' | 'non_demande';
/** L'état d'une rubrique tel qu'affiché (pastille, couleur, icône). 🔴 (05/12/2026) une valeur du propriétaire modifiée par l'agence : « Modifié par l'agence ». PUR. */
export function etatAffiche(c: { etat: string; origine: string | null; prisEnCompte: boolean; valeurProprietaire?: string | null; rempliAgence?: 'agence' | 'demande' | 'non_demande' }): EtatAffiche {
  if (c.etat === 'rempli_agence' && (c.valeurProprietaire ?? null) !== null) return 'modifie';
  // 🔴🔴 (Arno, 15/12/2026, après-midi) « remplie par l'agence » sans saisie ni valeur sur la fiche : « Demandé » (encore demandée) ou « Non demandé »
  if (c.etat === 'rempli_agence' && (c.rempliAgence === 'demande' || c.rempliAgence === 'non_demande')) return c.rempliAgence;
  if (c.etat === 'recu') return c.origine === 'proprietaire' && !c.prisEnCompte ? 'a_valider' : c.origine === 'proprietaire' ? 'valide' : 'agence';
  if (c.etat === 'propose') return 'a_valider';
  if (c.etat === 'rempli_agence') return 'agence';
  if (c.etat === 'refuse') return 'refuse';
  if (c.etat === 'retire') return 'retire';
  return 'demande';
}
export const PASTILLES: Record<EtatAffiche, { mot: string; icone: string }> = {
  demande: { mot: 'Demandé', icone: '○' }, a_valider: { mot: 'À valider', icone: '✉' }, valide: { mot: 'Validé', icone: '✓' },
  agence: { mot: 'Complété par l’agence', icone: '✓' }, modifie: { mot: 'Modifié par l’agence', icone: '✎' }, refuse: { mot: 'Refusé', icone: '✕' }, retire: { mot: 'Retiré', icone: '–' },
  non_demande: { mot: 'Non demandé', icone: '–' },
};
/** 🔴🔴 (Arno, 05/12/2026) l'avertissement avant de modifier une valeur donnée par le propriétaire, exactement. PUR. */
export function avertissementModifier(proprietaire: string, c: Pick<DemandeSuivi['champs'][number], 'propose' | 'valeur' | 'rempli_le'>): string {
  return `Cette information a été donnée par le propriétaire (${proprietaire.trim() || 'propriétaire'}) le ${jour(c.rempli_le)} : « ${c.propose ?? c.valeur ?? '—'} ». Voulez-vous vraiment la modifier ?`;
}
/** Une date du journal : ISO, ou le texte de PostgreSQL (« 2026-12-05 17:55:09.18+01 ») rendu lisible par le navigateur. PUR. */
export const isoDuJournal = (t: string): string => t.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
/** Les rubriques qui ne se modifient pas ici (leur propre écran : la taxe foncière, le syndic). PUR. */
const rubriqueModifiable = (cle: string): boolean => cle !== 'syndic' && cle !== 'taxeFonciereMontant' && cle !== 'taxeFonciereAnnee';
/** 🔴🔴 (Arno, 15/12/2026, après-midi) la recherche, sans accents ni casse : « Hélène » se trouve par « helene », « HELENE », « Hélène ». PUR. */
export const normaliserRecherche = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/**
 * Une demande répond-elle à la recherche ? Le propriétaire, le bien (son adresse, son numéro), l'e-mail ; chaque mot doit s'y trouver (« dupont courbevoie »).
 * Recherche vide : toutes. PUR.
 */
export function correspondRecherche(d: Pick<DemandeSuivi, 'proprietaire' | 'adresse' | 'email' | 'lotId'>, filtre: string): boolean {
  if (filtre === '') return true;
  const texte = normaliserRecherche([d.proprietaire, d.adresse ?? '', d.email, d.lotId === null ? '' : `bien ${d.lotId}`].join(' '));
  return filtre.split(' ').every((mot) => texte.includes(mot));
}
/** 🔴🔴 (Arno, 15/12/2026, après-midi) « Sollicité en cours » : En attente + Retour partiel + Retour complet (ni classées, ni relances annulées). PUR. */
export const nombreEnCours = (c: Pick<Compteurs, 'en_attente' | 'retour_partiel' | 'completee'>): number => c.en_attente + c.retour_partiel + c.completee;
/** Le nombre de valeurs « À valider » d'une demande. PUR. */
export const nombreAValider = (d: Pick<DemandeSuivi, 'champs'>): number => d.champs.filter((c) => etatAffiche(c) === 'a_valider').length;
/** 🔴🔴 (Arno, 15/12/2026) le nombre de dates d'AGO MODIFIÉES par le propriétaire qui attendent la décision de l'agence. PUR. */
export const nombreEcartsEnAttente = (d: Pick<DemandeSuivi, 'champs'>): number =>
  d.champs.filter((c) => c.ecart !== null && c.ecart !== undefined && c.ecart.decision === null && etatAffiche(c) === 'a_valider').length;
/** 🔴🔴 (Arno, 05/12/2026) le statut des relances, sur CHAQUE ligne (calculé par le serveur ; à défaut, ici avec la même règle) ; la raison au survol. */
/**
 * 🔴🔴 (Arno, 05/12/2026) LE statut des relances d'une ligne — UNE source pour sa pastille ET pour le cartouche « Relance Off » de sa catégorie.
 * 🔴🔴 (Arno, 14/12/2026) « un seul statut par ligne de propriétaire » : la MÊME source pour le détail « Relances », la suite de la demande, le bouton
 * « Arrêter » / « Reprendre » et la case « Relances automatiques » — plus rien ne lit l'interrupteur ni la date en base. Une lecture d'un serveur d'avant
 * (forme courte, sans `etat`) : actives ou arrêtées, sa raison gardée. PUR.
 */
export const relancesDeLaLigne = (d: DemandeSuivi): StatutRelances => {
  const r = d.relances as (Partial<StatutRelances> & { actives: boolean; bulle: string }) | undefined;
  if (r === undefined) return statutRelances(d);
  if (r.etat !== undefined && r.mot !== undefined) return r as StatutRelances;
  const etat = r.actives ? 'actives' as const : 'arretees' as const;
  return { actives: r.actives, bulle: r.bulle, etat, mot: MOTS_ETAT_RELANCES[etat], prochaine: r.actives ? d.prochaineRelanceLe : null, maxAtteint: maximumAtteint(d) };
};
/** 🔴🔴 (Arno, 05/12/2026) « Relance Off · N » : les lignes dont les relances ne sont PAS actives (arrêtées, terminées…). PUR. */
export const nombreRelanceOff = (lignes: readonly DemandeSuivi[]): number => lignes.filter((d) => !relancesDeLaLigne(d).actives).length;
/** 🔴 (Arno, 14/12/2026) la bulle du cartouche : le détail par état, avec les libellés des pastilles (« 2 Relances arrêtées, 1 Relances terminées »). PUR. */
export function detailRelanceOff(lignes: readonly DemandeSuivi[]): string {
  const n = new Map<string, number>();
  for (const d of lignes) { const r = relancesDeLaLigne(d); if (!r.actives) n.set(r.mot, (n.get(r.mot) ?? 0) + 1); }
  return [...n.entries()].map(([mot, k]) => `${k} « ${mot} »`).join(', ');
}
/** Les catégories qui portent le cartouche (dans les deux autres, toutes les relances sont arrêtées par nature : il répéterait le total). */
export const CATEGORIES_RELANCE_OFF: readonly CategorieSuivi[] = ['en_attente', 'retour_partiel', 'completee'];
/** 🔴🔴 (Arno, 14/12/2026) LA pastille de l'état des relances : la même partout (en-tête de la ligne, détail « Relances », suite de la demande). */
function PastilleRelances({ d, lieu = 'ligne' }: { d: DemandeSuivi; lieu?: 'ligne' | 'detail' | 'suite' }) {
  const r = relancesDeLaLigne(d);
  return <span className={`cpls-relances cpls-relances--${r.etat}`} title={r.bulle} aria-label={`${r.mot} — ${r.bulle}`} data-cpls-relances-etat={r.etat}
    {...(lieu === 'ligne' ? { 'data-cpls-badge-ligne': `relances_${r.etat}` } : { 'data-cpls-relances-lieu': lieu })}>{r.mot}</span>;
}
const jour = (iso: string | null | undefined): string => (iso === null || iso === undefined ? '' : new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' }));

/** 🔴🔴 (Arno, 14/12/2026) l'état du rangement d'une pièce, en clair : à la validation ; rangée (dossier › nom) ; non rangée (la raison) ; refusée. PUR. */
export function texteEtatPiece(p: Pick<PieceSuivi, 'etat' | 'chemin' | 'nomDrive' | 'motif'>): string {
  if (p.etat === 'rangee') return `Rangée dans le Drive : ${p.chemin ?? '—'} › ${p.nomDrive ?? '—'}`;
  if (p.etat === 'echec') return `Non rangée — ${p.motif ?? 'raison inconnue'}`;
  if (p.etat === 'refusee') return 'Refusée avec sa valeur : non rangée';
  return 'Rangée dans le Drive du bien à la validation';
}
/** La taille d'une pièce, pour l'œil (affichage seul). PUR. */
const taillePiece = (o: number): string => (o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} Ko` : `${(o / (1024 * 1024)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`);
/** 🔴🔴 (Arno, 14/12/2026) les fichiers joints à une information : les regarder (lien), leur rangement ; « Ranger de nouveau » après un échec. */
/** 🔴🔴 (Arno, 15/12/2026) le suivi d'un fichier du décompte, destinataire par destinataire (les réglés, puis ceux qui l'ont reçu sans l'être). PUR. */
const suiviDuFichier = (p: PieceSuivi, r: ReglageEnvoiAffiche | null): SuiviDestinataire[] => suiviParDestinataire(p.envois ?? [], r?.destinataires ?? []);
const decomptes = (d: Pick<DemandeSuivi, 'pieces'>): PieceSuivi[] => (d.pieces ?? []).filter((p) => p.cle === CLE_PIECE_DECOMPTE);
/** Une demande dont un fichier du décompte n'a pas pu partir à un destinataire réglé (l'alerte de la ligne). PUR. */
export const envoiEnEchec = (d: Pick<DemandeSuivi, 'pieces'>, r: ReglageEnvoiAffiche | null): boolean =>
  decomptes(d).some((p) => suiviDuFichier(p, r).some((x) => x.regle && x.dernier?.etat === 'echec'));
/** Un fichier du décompte qu'un destinataire réglé n'a jamais reçu ni tenté (envoi manuel, destinataire ajouté ensuite). PUR. */
export const decompteAEnvoyer = (d: Pick<DemandeSuivi, 'pieces'>, r: ReglageEnvoiAffiche | null): boolean =>
  r !== null && r.disponible && decomptes(d).some((p) => suiviDuFichier(p, r).some((x) => x.regle && x.dernier === null));

function PiecesDeLInformation({ cle, pieces, enCours, onRanger, envoi }: { cle: string; pieces: readonly PieceSuivi[]; enCours: boolean; onRanger: () => void;
  /** 🔴🔴 (Arno, 15/12/2026) le décompte : son envoi aux destinataires réglés (« Envoyer le décompte aux destinataires », « Renvoyer à <nom> ») */
  envoi?: { reglage: ReglageEnvoiAffiche | null; onEnvoyer: (email: string | null) => void } }) {
  const reglage = envoi?.reglage ?? null;
  const suivis = envoi === undefined ? [] : pieces.map((p) => suiviDuFichier(p, reglage));
  const enEchec = [...new Map(suivis.flat().filter((x) => x.regle && x.dernier?.etat === 'echec').map((x) => [x.email, x])).values()];
  const aEnvoyer = envoi !== undefined && reglage !== null && reglage.disponible && suivis.some((l) => l.some((x) => x.regle && x.dernier === null));
  return (
    <div className="cpls-pieces">
      <p className="cpls-pieces-titre"><span aria-hidden="true">📎 </span>{libellePiece(cle) ?? 'Pièce jointe'} — {pieces.length === 1 ? '1 fichier joint' : `${pieces.length} fichiers joints`} par le propriétaire</p>
      <ul className="cpls-pieces-liste">
        {pieces.map((p) => (
          <li key={p.id} data-cpls-piece={p.id} data-cpls-piece-etat={p.etat}>
            <a href={`${API_COMPLEMENT}?piece=${p.id}`} target="_blank" rel="noopener noreferrer" data-cpls-piece-voir={p.id}>{p.nom}</a> <span className="cpls-piece-taille">({taillePiece(p.taille)})</span>
            <span className={`cpls-piece-etat cpls-piece-etat--${p.etat}`} data-cpls-piece-texte>{texteEtatPiece(p)}</span>
            {p.etat === 'rangee' && p.lien !== null && <a href={p.lien} target="_blank" rel="noopener noreferrer" className="cpls-piece-drive" data-cpls-piece-drive={p.id}>Ouvrir dans le Drive ↗</a>}
            {/* 🔴🔴 (Arno, 15/12/2026) le décompte : son envoi à chaque destinataire (« Envoyé à <nom> le … » ; un échec, en rouge ; « Pas encore envoyé à <nom> ») */}
            {envoi !== undefined && suiviDuFichier(p, reglage).map((x) => (
              <span key={x.email} className={`cpls-piece-envoi cpls-piece-envoi--${x.dernier?.etat ?? 'attente'}`} data-cpls-piece-envoi={x.dernier?.etat ?? 'attente'}
                data-cpls-destinataire={x.email}>{texteSuiviDestinataire(x)}</span>))}
          </li>
        ))}
      </ul>
      {pieces.some((p) => p.etat === 'echec') && (
        <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={onRanger} data-cpls-ranger>Ranger de nouveau</button>
      )}
      {/* 🔴🔴 (Arno, 15/12/2026) aucun destinataire réglé : rien n'est parti ; « Renvoyer à <nom> » : un envoi en échec ; « Envoyer le décompte aux destinataires » :
          chaque destinataire réglé qui ne l'a jamais reçu (envoi manuel, destinataire ajouté ensuite) */}
      {envoi !== undefined && reglage !== null && reglage.disponible && reglage.destinataires.length === 0 && (
        <p className="cpls-piece-envoi cpls-piece-envoi--echec" data-cpls-envoi-aucun>Aucun destinataire n’est réglé : le décompte n’est parti à personne.</p>)}
      {envoi !== undefined && (enEchec.length > 0 || aEnvoyer) && (
        <div className="cpls-envoi-gestes">
          {enEchec.map((x) => (
            <button key={x.email} type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours} onClick={() => envoi.onEnvoyer(x.email)}
              data-cpls-renvoyer={x.email}>Renvoyer à {x.nom}</button>))}
          {aEnvoyer && <button type="button" className={`svv-btn ${enEchec.length > 0 ? 'svv-btn-outline' : 'svv-btn-primary'} gst-btn`} disabled={enCours}
            onClick={() => envoi.onEnvoyer(null)} data-cpls-envoi-decompte="envoyer">{BOUTON_ENVOYER_DECOMPTE}</button>}
        </div>)}
    </div>
  );
}
const Icone = ({ d }: { d: string }) => <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

function Detail({ d, onChange, reglage = null }: { d: DemandeSuivi; onChange: () => void; reglage?: ReglageEnvoiAffiche | null }) {
  const enAttente = d.statut === 'en_attente';
  const [motif, setMotif] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [saisies, setSaisies] = useState<Record<string, Record<string, string>>>({});
  const [enSaisie, setEnSaisie] = useState<string | null>(null);
  const [fenetre, setFenetre] = useState<'arreter' | 'classer' | 'tout_valider' | 'reprendre_cycle' | 'verifier_classer' | 'verifier_redemander' | null>(null);
  // 🔴🔴 (Arno, 14/12/2026) L'ÉTAT DES RELANCES, un seul : celui de la pastille de la ligne (jamais l'interrupteur ni la date en base)
  const etatRelances = relancesDeLaLigne(d);
  // « Reprendre » au maximum atteint : le nouveau cycle, son rythme et son nombre (par défaut tous les 2 jours, 5 au plus)
  const [rythmeCycle, setRythmeCycle] = useState(String(RYTHME_DEFAUT));
  const [plafondCycle, setPlafondCycle] = useState(PLAFOND_DEFAUT);
  // 🔴🔴 (Arno, 05/12/2026) « Modifier » une valeur donnée par le PROPRIÉTAIRE : l'avertissement d'abord (la clé en attente de la réponse)
  const [avertir, setAvertir] = useState<string | null>(null);
  const { demander, modale: modaleConfirmation } = useConfirmationsSaisie();
  /** Rouvre le champ sur place, avec la valeur actuelle (« Modifier ») ou vide (« Compléter »). */
  const ouvrirSaisie = (cle: string, valeurs: Record<string, string> = {}): void => { setSaisies((x) => ({ ...x, [cle]: valeurs })); setEnSaisie(cle); };
  /**
   * 🔴🔴 (Arno, 15/12/2026, 23h52) « Lorsque l'on valide une modification d'un propriétaire et que l'on clique sur le bouton "Enregistrer", une modale doit
   * s'afficher pour demander la confirmation de validation d'une information apportée directement par le propriétaire, ou le bouton Revenir pour revenir en
   * arrière et modifier si besoin la saisie du champ » — « Valider cette information ? » : la valeur envoyée par le propriétaire et la nouvelle (ou « vide ») ;
   * « Valider » enregistre (« ✓ Enregistré » près de la ligne, aucune autre fenêtre) ; « Revenir » rend le champ, saisie conservée.
   */
  const [modifAValider, setModifAValider] = useState<{ cle: string; libelle: string; envoyee: string; nouvelle: string | null; saisie: Record<string, string> } | null>(null);
  /** « Enregistrer » : une information du propriétaire se confirme d'abord ; l'étage / le digicode inhabituel aussi (modale) ; l'indicateur part avec la valeur. */
  const enregistrerSaisie = async (action: 'completer' | 'modifier', cle: string, saisie: Record<string, string>, confirme = false): Promise<void> => {
    const c = d.champs.find((x) => x.cle === cle);
    const e = c === undefined ? null : etatAffiche(c);
    const duProprietaire = action === 'modifier' && c !== undefined && (e === 'valide' || e === 'a_valider' || e === 'modifie');
    const v = valeursAEnvoyer(saisie);
    const nouvelle = texteSaisie(cle, v);
    if (duProprietaire && !confirme) {
      setModifAValider({ cle, libelle: c.libelle, envoyee: (e === 'modifie' ? c.valeurProprietaire : c.propose ?? c.valeur) ?? '—', nouvelle, saisie });
      return;
    }
    if (!(await demander(saisiesAConfirmerDe(v, `cpls-${d.id}`)))) return;
    await agir({ action, cle, valeurs: avecConfirmations(v) },
      duProprietaire ? { cle, phrase: `Enregistré : « ${c.libelle} » ${nouvelle === null ? 'vidé' : 'modifié'}.` } : undefined);
  };
  /** « Revenir » : la fenêtre se ferme, le champ garde la saisie et reprend le focus. */
  const revenirAuChamp = (cle: string): void => {
    setModifAValider(null);
    requestAnimationFrame(() => (document.querySelector(`[data-cpls-saisie="${cle}"] input, [data-cpls-saisie="${cle}"] button`) as HTMLElement | null)?.focus());
  };
  const [panneau, setPanneau] = useState<'rubriques' | 'rythme' | 'historique' | 'continuer' | null>(null);
  const [motifChoisi, setMotifChoisi] = useState<string | null>(null);
  const [motifAutre, setMotifAutre] = useState('');
  const [rythme, setRythme] = useState(String(d.rythmeJours));
  const [plafond, setPlafond] = useState(d.relancesMax === null ? 'sans_limite' : String(d.relancesMax));
  // 🔴 (Arno, 14/12/2026) la case « Relances automatiques » : cochée seulement si des relances sont réellement programmées (le même état que la pastille)
  const [actives, setActives] = useState(etatRelances.actives);
  const [demandes, setDemandes] = useState<string[]>(d.champsDemandes);
  const manquantes = d.aDemander ?? [];
  const [aRedemander, setARedemander] = useState<string[]>(manquantes);
  const [message, setMessage] = useState('');
  // 🔴 (Arno, 14/12/2026) « Redemander » : son propre rythme, prérempli à l'ouverture (tous les 2 jours, 5 relances), comme au premier envoi
  const [rythmeRedemande, setRythmeRedemande] = useState(String(RYTHME_DEFAUT));
  const [plafondRedemande, setPlafondRedemande] = useState(PLAFOND_DEFAUT);
  /** Ouvrir « Redemander » : cochées, les informations refusées ou encore manquantes ; le message selon le cas ; le rythme de départ. Tout se modifie. */
  const ouvrirRedemande = (): void => {
    const p = propositionRedemande(d.champs, manquantes);
    setARedemander(p.cochees); setMessage(p.message); setRythmeRedemande(p.rythme); setPlafondRedemande(p.plafond);
    basculer('continuer');
  };
  /**
   * 🔴🔴 (Arno, 15/12/2026, 23h52) « Ne conserve la modale que pour la validation finale, lorsque l'on choisit l'une des 2 options [Classer définitivement /
   * Redemander], à condition qu'au moins une des informations envoyées par le propriétaire n'ait pas été validée (permettre de confirmer ou de revenir pour
   * vérifier) » — une vérification SEULEMENT s'il reste des informations « À valider » : elle les liste ; « Confirmer » poursuit le geste d'avant (le motif du
   * classement, le panneau « Redemander ») ; « Revenir vérifier » ramène à la première d'entre elles. Tout validé : le geste d'avant, directement.
   */
  // dans l'ordre de l'écran (celui des cartes : `ordonner`), pour que la première listée soit la première affichée
  const nonValidees = ((): DemandeSuivi['champs'] => {
    const a = d.champs.filter((c) => etatAffiche(c) === 'a_valider');
    return ordonner(a.map((c) => c.cle)).map((k) => a.find((c) => c.cle === k)!);
  })();
  const demanderClasser = (): void => setFenetre(nonValidees.length > 0 ? 'verifier_classer' : 'classer');
  const demanderRedemande = (): void => { if (nonValidees.length > 0) setFenetre('verifier_redemander'); else ouvrirRedemande(); };
  const revenirVerifier = (): void => {
    setFenetre(null);
    requestAnimationFrame(() => {
      const ligne = document.querySelector(`[data-cpls-detail="${d.id}"] [data-cpls-etat-affiche="a_valider"]`) as HTMLElement | null;
      ligne?.scrollIntoView?.({ block: 'center' });
      (ligne?.querySelector('.cpls-gestes button') as HTMLElement | null)?.focus();
    });
  };
  // 🔴🔴 (Arno, 15/12/2026, 23h52) « ✓ Enregistré » près de la ligne après « Valider », « Refuser », « Tout valider » (plus de fenêtre « Modification enregistrée »)
  const { retour, annonce, signaler } = useRetourEnregistre();
  /**
   * ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC POUR LES GESTES QUI ENVOIENT UN MAIL ═════════════════════════════════════════════════════════════
   * « Relancer maintenant », « Redemander » et l'envoi du décompte fabriquent une clé NEUVE à chaque clic et la mettent dans la requête ; tant que le
   * serveur n'est pas atteint, le même corps repart (5 s, 15 s, 30 s, puis 30 s, pendant 10 min) et la ligne dit « Envoi en attente — il partira
   * automatiquement » avec « Réessayer maintenant » et « Arrêter ». Le serveur ne refait JAMAIS un geste dont il a déjà la clé (573). Dix minutes
   * sans serveur : on le dit, l'administrateur est prévenu, « Réessayer maintenant » reprend la MÊME clé (`cleExistante`). Un nouveau clic = une
   * nouvelle clé.
   */
  const g = useGesteAvecReprise();
  /** le dernier geste de mail et sa clé : ce que « Réessayer maintenant » rejoue à l'identique après dix minutes sans serveur */
  const [dernierGesteMail, setDernierGesteMail] = useState<{ corps: Record<string, unknown>; discret?: { cle: string; phrase: string }; cle: string } | null>(null);
  /** Un geste ; `discret` : sans fenêtre de l'hôte, « ✓ Enregistré » sur `cle` (une rubrique, ou « tout ») et l'annonce `phrase`. */
  const agir = async (corps: Record<string, unknown>, discret?: { cle: string; phrase: string }, cleExistante: string | null = null): Promise<void> => {
    setEnCours(true);
    let m: string | null;
    if (typeof corps.action === 'string' && GESTES_MAIL.has(corps.action)) {
      const cle = cleExistante ?? nouvelleCleGeste(`complement-${corps.action}`);
      setDernierGesteMail({ corps, ...(discret !== undefined ? { discret } : {}), cle });
      const r = await g.executer({ cle, libelle: libelleGesteMail(corps.action, d) }, (reprise) => gesteAvecReprise({ demandeId: d.id, ...corps, cleIdempotence: cle }, discret !== undefined, reprise));
      setEnCours(false);
      // dix minutes sans serveur : la ligne « non abouti » le dit (avec « Réessayer maintenant », même clé) — pas deux fois le même message
      if (r.reprise === 'limite') { setMotif(null); return; }
      m = r.motif;
    } else {
      m = await geste({ demandeId: d.id, ...corps }, discret !== undefined);
      setEnCours(false);
    }
    setMotif(m);
    if (m === null) { setFenetre(null); setEnSaisie(null); setPanneau(null); onChange(); if (discret !== undefined) signaler(discret.cle, discret.phrase); }
    // un geste en partie fait (« Tout valider » : une valeur refusée par la fiche) : la liste se relit aussi, le motif reste affiché
    else if (m.startsWith('Validé : ')) { setFenetre(null); onChange(); if (discret !== undefined) signaler(discret.cle, discret.phrase); }
  };
  const cles = [...new Set([...d.champs.map((c) => c.cle), ...d.champsDemandes])].filter((c) => estEnvoyable(c));
  const aValiderN = nombreAValider(d);
  const nEcarts = nombreEcartsEnAttente(d);
  const basculer = (p: 'rubriques' | 'rythme' | 'historique' | 'continuer'): void => {
    // 🔴 (Arno, 14/12/2026) le panneau « Rythme » s'ouvre sur l'état d'AUJOURD'HUI (après un geste, la ligne a été relue) — jamais sur celui de la 1re ouverture
    if (p === 'rythme' && panneau !== 'rythme') {
      setRythme(String(d.rythmeJours)); setPlafond(d.relancesMax === null ? 'sans_limite' : String(d.relancesMax)); setActives(etatRelances.actives);
    }
    setPanneau((x) => (x === p ? null : p));
  };
  /** « Reprendre les relances » : directement ; le maximum atteint, la fenêtre du nouveau cycle (rythme et nombre préremplis : 2 jours, 5). */
  const reprendre = (): void => {
    if (!etatRelances.maxAtteint) { void agir({ action: 'reprendre' }); return; }
    setRythmeCycle(String(RYTHME_DEFAUT)); setPlafondCycle(PLAFOND_DEFAUT); setFenetre('reprendre_cycle');
  };
  // ÉTAPE 2 : retour partiel ou complète avec des manques → classer, ou continuer ; en attente → les gestes des relances ; complète sans manque → rien
  // 🔴🔴 (Arno, 05/12/2026) le propriétaire a CONFIRMÉ l'arrêt des rappels : toute relance grisée, la raison écrite ; Compléter, Modifier, Valider, Classer restent
  const refusLe = d.rappelsRefusesLe ?? null;
  const raisonRefus = refusLe !== null ? raisonRappelsRefuses(refusLe) : null;
  const suite = d.statut === 'arretee' && d.motifArret === 'refus_relances' ? 'annulee'
    : enAttente ? 'en_attente' : (d.statut === 'retour_partiel' || d.statut === 'completee') && manquantes.length > 0 ? 'manques' : null;
  const motifEnvoye = motifChoisi === AUTRE_MOTIF ? `${AUTRE_MOTIF} : ${motifAutre.trim()}` : motifChoisi;
  // 🔴🔴 (Arno, 05/12/2026) l'ORDRE DES BLOCS : le propriétaire a répondu → ① Valider, les cartes de données, ② « Suite de la demande » EN DERNIER (on valide
  // en voyant les données, puis on décide) ; rien reçu → l'ordre d'avant (② avant les cartes). Les numéros ① ② restent ceux des étapes.
  const repondu = d.aRepondu ?? aRecuUneReponse(d);
  const etapeSuite = (<>
        {/* ÉTAPE 2 — SUITE DE LA DEMANDE, selon son état */}
        <section className="cpls-etape" aria-labelledby={`cpls-e2-${d.id}`} data-cpls-etape="2">
          <h4 id={`cpls-e2-${d.id}`} className="cpls-etape-titre"><span className="cpls-etape-numero" aria-hidden="true">2</span>Suite de la demande</h4>
          {suite === 'manques' && (
            <>
              <p className="cpls-etape-texte">{manquantes.length === 1 ? 'Il manque encore 1 information' : `Il manque encore ${manquantes.length} informations`} : {manquantes.map((c) => libelleComplet(c)).join(', ')}.</p>
              <div className="cpls-choix" data-cpls-choix>
                <button type="button" className="svv-btn svv-btn-outline gst-btn cpls-choix-btn" disabled={enCours} onClick={demanderClasser} data-cpls-classer>
                  <strong>Classer définitivement</strong><small>Plus aucune relance ; le lien du propriétaire se ferme.</small></button>
                {/* 🔴 (Arno, 14/12/2026) CE QU'IL DISAIT AVANT : « Continuer à demander les informations manquantes » — le même geste, à la même place ; il
                    s'ouvre désormais avec les informations refusées ou manquantes cochées, le message selon le cas et le rythme de départ */}
                <button type="button" className="svv-btn svv-btn-primary gst-btn cpls-choix-btn" aria-pressed={panneau === 'continuer'} disabled={enCours || raisonRefus !== null}
                  title={raisonRefus ?? undefined} onClick={() => { if (panneau === 'continuer') basculer('continuer'); else demanderRedemande(); }} data-cpls-continuer>
                  <strong>{MOT_REDEMANDER}</strong><small>{raisonRefus ?? AIDE_REDEMANDER}</small></button>
              </div>
              {raisonRefus !== null && <p className="cpls-raison-refus" data-cpls-raison-refus>{raisonRefus} : aucune relance ne peut lui être envoyée.</p>}
              {panneau === 'continuer' && (
                <div className="cpls-panneau" data-cpls-panneau-continuer>
                  <div className="cpl-grille cpls-rythme">
                    <div className="cpl-champ"><span>Rythme des relances</span>
                      <ListeChoix options={RYTHMES_LIBELLES.map(([v, l]) => ({ id: String(v), libelle: l }))} valeur={rythmeRedemande} vide={null} libelle="Rythme des relances" classe="cpl-liste"
                        onChange={setRythmeRedemande} donnees={{ 'data-cpls-continuer-rythme': '' }} /></div>
                    <div className="cpl-champ"><span>Nombre de relances</span>
                      <ListeChoix options={PLAFONDS.map(([v, l]) => ({ id: v, libelle: l }))} valeur={plafondRedemande} vide={null} libelle="Nombre de relances" classe="cpl-liste"
                        onChange={setPlafondRedemande} donnees={{ 'data-cpls-continuer-plafond': '' }} /></div>
                  </div>
                  <fieldset className="cpls-cases" data-cpls-continuer-rubriques>
                    <legend>Informations redemandées (cochées : celles refusées ou encore manquantes)</legend>
                    {[...new Set([...manquantes, ...cles.filter((c) => d.champs.find((x) => x.cle === c)?.etat === 'refuse')])].map((c) => (
                      <label key={c}><input type="checkbox" checked={aRedemander.includes(c)} onChange={(e) => setARedemander((x) => (e.target.checked ? [...x, c] : x.filter((y) => y !== c)))} />
                        {' '}{libelleComplet(c)}</label>
                    ))}
                  </fieldset>
                  {/* 🔴 (Arno, 14/12/2026) « pour expliquer pourquoi on redemande l'information : erronée, ou manquante » — prérempli selon le cas, modifiable */}
                  <label className="cpl-champ">Message au propriétaire (prérempli selon le cas, modifiable ; ajouté au mail)
                    <textarea maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} data-cpls-continuer-message /></label>
                  {/* 🔴 (Arno, 05/12/2026) une vraie marge sous le message ; le bouton À DROITE, comme les boutons de validation de l'interface */}
                  <div className="cpls-actions-droite">
                    {aRedemander.length === 0 && <span className="cpls-etape-texte">Cochez au moins une rubrique.</span>}
                    <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours || aRedemander.length === 0}
                      onClick={() => void agir({ action: 'continuer', champs: aRedemander, rythmeJours: Number(rythmeRedemande), relancesMax: plafondRedemande, message })} data-cpls-relancer-proprietaire>
                      Relancer le propriétaire</button>
                  </div>
                </div>
              )}
            </>
          )}
          {suite === 'en_attente' && (
            <>
              {/* 🔴🔴 (Arno, 14/12/2026) la MÊME pastille que l'en-tête de la ligne, et sa raison (CE QU'IL Y AVAIT : « Relances arrêtées » lu sur l'interrupteur) */}
              {!etatRelances.actives && <p className="cpls-relances-suite" data-cpls-relances-arretees><PastilleRelances d={d} lieu="suite" />
                <span className="cpls-relances-raison">{etatRelances.bulle}</span></p>}
              <div className="cpls-barre" role="toolbar" aria-label="Relances de la demande" data-cpls-barre>
                <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours} onClick={() => void agir({ action: 'relancer' })} data-cpls-relancer>Relancer maintenant</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" aria-pressed={panneau === 'rythme'} onClick={() => basculer('rythme')} data-cpls-ouvrir-rythme>Rythme</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" aria-pressed={panneau === 'rubriques'} onClick={() => basculer('rubriques')} data-cpls-ouvrir-rubriques>Rubriques demandées</button>
                {etatRelances.actives
                  ? <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => setFenetre('arreter')} data-cpls-arreter>Arrêter les relances</button>
                  : <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={reprendre} data-cpls-reprendre>Reprendre les relances</button>}
                <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={demanderClasser} data-cpls-classer>Classer définitivement</button>
              </div>
            </>
          )}
          {suite === 'annulee' && (
            <>
              <p className="cpls-raison-refus" data-cpls-raison-refus>{raisonRefus ?? 'Le propriétaire a demandé l’arrêt des rappels'} : aucune relance ne peut lui être envoyée.
                {manquantes.length > 0 ? ` Il manque encore : ${manquantes.map((c) => libelleComplet(c)).join(', ')}.` : ''}</p>
              <div className="cpls-barre cpls-barre--grisee" role="toolbar" aria-label="Relances de la demande" data-cpls-barre>
                <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled title={raisonRefus ?? undefined} data-cpls-relancer>Relancer maintenant</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled title={raisonRefus ?? undefined} data-cpls-reprendre>Reprendre les relances</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={demanderClasser} data-cpls-classer>Classer définitivement</button>
              </div>
            </>
          )}
          {suite === null && <p className="cpls-etape-texte" data-cpls-suite-rien>{d.statut === 'completee' ? 'Rien ne manque : retour complet.'
            : d.statut === 'classee' ? `Classée définitivement${d.classementMotif !== null ? ` — ${d.classementMotif}` : ''}.`
            // 🔴🔴 (Arno, 15/12/2026) rien ne manque, mais une date d'AGO modifiée attend sa décision : la demande n'est pas encore « Retour complet »
            : nEcarts > 0 && (d.statut === 'retour_partiel' || d.statut === 'en_attente') ? `Rien ne manque ; ${nEcarts === 1 ? 'une date d’AGO modifiée par le propriétaire reste' : `${nEcarts} dates d’AGO modifiées par le propriétaire restent`} à trancher (étape 1) : la demande passera ensuite en « Retour complet ».`
            : 'La demande est close.'}</p>}
        </section>
  </>);
  const refus = (<>
        {motif !== null && <p className="cp-refus" role="alert" data-cpls-refus>{motif}</p>}
        {/* 🔴🔴 (17/12/2026) le serveur n'a pas été atteint : la reprise court (même clé) — « Réessayer maintenant », « Arrêter » ; dix minutes : non abouti, même clé */}
        {g.attente !== null && <LigneAttenteGeste attente={g.attente} onReessayer={g.reessayer} onArreter={g.arreter} />}
        {g.nonAbouti !== null && dernierGesteMail !== null && <GesteNonAboutiLigne x={g.nonAbouti} onReessayer={() => { void agir(dernierGesteMail.corps, dernierGesteMail.discret, dernierGesteMail.cle); }} />}
  </>);
  const panneaux = (<>
        {panneau === 'rubriques' && enAttente && (
          <fieldset className="cpls-panneau cpls-cases" data-cpls-champs-demandes>
            <legend>Rubriques demandées pour les prochaines relances</legend>
            {cles.map((c) => (
              <label key={c}><input type="checkbox" checked={demandes.includes(c)} onChange={(e) => setDemandes((x) => (e.target.checked ? [...x, c] : x.filter((y) => y !== c)))} />
                {' '}{libelleComplet(c)}</label>
            ))}
            <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => void agir({ action: 'champs', champs: demandes })} data-cpls-enregistrer-champs>
              Enregistrer les informations demandées</button>
          </fieldset>
        )}
        {panneau === 'rythme' && enAttente && (
          <div className="cpls-panneau">
            <div className="cpl-grille cpls-rythme">
              <div className="cpl-champ"><span>Rythme des relances</span>
                <ListeChoix options={RYTHMES_LIBELLES.map(([v, l]) => ({ id: String(v), libelle: l }))} valeur={rythme} vide={null} libelle="Rythme des relances" classe="cpl-liste"
                  onChange={setRythme} donnees={{ 'data-cpls-rythme': '' }} /></div>
              <div className="cpl-champ"><span>Nombre de relances</span>
                <ListeChoix options={PLAFONDS.map(([v, l]) => ({ id: v, libelle: l }))} valeur={plafond} vide={null} libelle="Nombre de relances" classe="cpl-liste"
                  onChange={setPlafond} donnees={{ 'data-cpls-plafond': '' }} /></div>
            </div>
            <label className="cplm-demander"><input type="checkbox" checked={actives} onChange={(e) => setActives(e.target.checked)} data-cpls-actives /> Relances automatiques</label>
            {/* 🔴 (Arno, 14/12/2026) le maximum atteint : le dire, et ce qui relance vraiment */}
            {etatRelances.maxAtteint && <p className="cpls-etape-texte" data-cpls-rythme-maximum>{phraseMaximum(d)} : pour relancer, augmentez le nombre de relances, ou démarrez
              un nouveau cycle par « Reprendre les relances ».</p>}
            <div className="vgp-ligne-boutons"><button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours}
              onClick={() => void agir({ action: 'rythme', rythmeJours: Number(rythme), relancesMax: plafond, actives })} data-cpls-enregistrer-rythme>Enregistrer le rythme</button></div>
          </div>
        )}
  </>);
  const cartes = (<>
        <div className="cpls-natures" data-cpls-synthese>
          {NATURES.map((n) => {
            const parCle = new Map(d.champs.map((c) => [c.cle, c]));
            const intitules = new Map(groupesRubriques(d.champs.map((c) => c.cle)).filter((g) => g.bloc === 'annexe').map((g) => [g.groupe, g.intitule ?? g.titre]));
            const lignes = ordonner(d.champs.filter((c) => n.blocs.includes(descripteur(c.cle)?.bloc ?? '')).map((c) => c.cle)).map((k) => parCle.get(k)!);
            if (lignes.length === 0) return null;
            return (
              <section key={n.cle} className={`cpls-nature cpls-nature--${n.cle}`} data-cpls-nature={n.cle}>
                <h4 className="cpls-nature-titre"><span className="cpls-nature-icone"><Icone d={n.icone} /></span>{n.cle === 'bien' ? titreBienPrincipal(d.famille ?? null) : n.titre}</h4>
                {n.cle === 'decompte' && <p className="cpl-badge-complementaire cpls-badge-complementaire" data-cpls-badge-complementaire><Icone d={ICONE_COMPLEMENTAIRE} />{BADGE_COMPLEMENTAIRE}</p>}
                <table className="cpls-table">
                  <thead><tr><th scope="col">Rubrique</th><th scope="col">État</th><th scope="col">Valeur</th></tr></thead>
                  <tbody>
                    {lignes.map((c, k) => {
                      const e = etatAffiche(c);
                      // 🔴 (Arno, 05/12/2026) un sous-titre quand le groupe change : une annexe (intitulé ROUGE), la rangée « DPE » ou « Assurance … (PNO) »
                      const st = sousTitre(c.cle, intitules);
                      const nouveauGroupe = st !== null && (k === 0 || sousTitre(lignes[k - 1]!.cle, intitules)?.groupe !== st.groupe);
                      const desc = descripteur(c.cle);
                      const saisie = saisies[c.cle] ?? {};
                      return (
                        <Fragment key={c.cle}>
                        {nouveauGroupe && <tr className={`cpls-sous-titre${st.annexe ? ' cpls-sous-titre--annexe' : ''}`} data-cpls-sous-titre={st.texte}>
                          <th scope="rowgroup" colSpan={3}>{st.annexe && <span aria-hidden="true">◆ </span>}{st.texte}</th></tr>}
                        <tr className={`cpls-ligne-champ cpls-ligne-champ--${e}`} data-cpls-champ={c.cle} data-cpls-etat-affiche={e}>
                          <th scope="row">{desc?.type === 'adresse' && lireCleAnnexe(c.cle) === null && <span className="cpl-intitule-adresse" data-intitule-adresse><span aria-hidden="true">◆ </span>{intituleAdresse(c.cle)}</span>}<Libelle texte={c.libelle} /></th>
                          <td><span className={`cpls-etat cpls-etat--${e}`} data-cpls-etat
                            {...(e === 'modifie' ? { title: `Valeur du propriétaire : ${c.valeurProprietaire ?? '—'} le ${jour(c.proprietaireLe)}` } : {})}><span aria-hidden="true">{PASTILLES[e].icone}</span> {PASTILLES[e].mot}</span></td>
                          <td className="cpls-valeur">
                            {e === 'a_valider' && (
                              <span className="cpls-valeur-proprio" data-cpls-valeur-proprio>
                                <span className="cpls-valeur-texte"><span aria-hidden="true">✉ </span>{c.propose ?? c.valeur ?? '—'}</span>
                                <small className="cpls-fourni">Reçu du propriétaire le {jour(c.rempli_le)}{c.etat === 'propose' && c.valeur !== null ? ` · actuellement : ${c.valeur}` : ''}</small>
                              </span>
                            )}
                            {e === 'valide' && (
                              <span className="cpls-valeur-valide" data-cpls-valeur-valide>
                                {/* 🔴🔴 (Arno, 15/12/2026) un écart IGNORÉ : la date gardée est la date enregistrée (celle du propriétaire reste dite dessous) */}
                                <span className="cpls-valeur-valide-texte"><span aria-hidden="true">✓ </span>{c.ecart?.decision === 'ignoree' ? dateAgoFr(c.ecart.enregistree) : (c.propose ?? c.valeur ?? '—')}</span>
                                <small>Validé le {jour(c.prisLe)}{c.prisPar !== null ? ` par ${c.prisPar}` : ''}</small>
                              </span>
                            )}
                            {e === 'agence' && <span>{c.valeur ?? '—'}</span>}
                            {/* 🔴🔴 (Arno, 05/12/2026) modifiée par l'agence : la valeur d'origine du propriétaire au survol, et écrite en petit (écran tactile) */}
                            {e === 'modifie' && (
                              <span className="cpls-valeur-modifiee" title={`Valeur du propriétaire : ${c.valeurProprietaire ?? '—'} le ${jour(c.proprietaireLe)}`} data-cpls-valeur-modifiee>
                                <span>{c.valeur ?? '—'}</span>
                                <small>Valeur du propriétaire : {c.valeurProprietaire ?? '—'} le {jour(c.proprietaireLe)}{c.modifieLe ? ` · modifiée le ${jour(c.modifieLe)}${c.modifiePar ? ` par ${c.modifiePar}` : ''}` : ''}</small>
                              </span>
                            )}
                            {e === 'refuse' && (
                              <span className="cpls-valeur-refusee" data-cpls-valeur-refusee>
                                <span className="cpls-barre-texte">{c.propose ?? '—'}</span>
                                <small>Refusé{c.refuseLe ? ` le ${jour(c.refuseLe)}` : ''}{c.refusePar ? ` par ${c.refusePar}` : c.rempli_par ? ` par ${c.rempli_par}` : ''}</small>
                              </span>
                            )}
                            {/* 🔴🔴 (Arno, 15/12/2026) une date d'AGO MODIFIÉE par le propriétaire : la mention (rouge tant qu'elle attend), ses deux décisions ; tranchée,
                                la décision, qui, quand */}
                            {c.ecart !== null && c.ecart !== undefined && (e === 'a_valider' || e === 'valide') && (
                              <span className={`cpls-ecart${c.ecart.decision === null ? ' cpls-ecart--attente' : ''}`} data-cpls-ecart={c.cle} data-cpls-ecart-decision={c.ecart.decision ?? 'attente'}>
                                <span className="cpls-ecart-texte"><span aria-hidden="true">⚠ </span>{phraseEcart(c.ecart)}</span>
                                {c.ecart.decision === null && e === 'a_valider' ? (
                                  <span className="cpls-gestes cpls-ecart-gestes">
                                    {/* 🔴 (15/12/2026, 23h52) la validation d'une date d'AGO modifiée : le même retour discret que « Valider » */}
                                    <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours}
                                      onClick={() => void agir({ action: 'ecart', cle: c.cle, decision: 'confirmer' }, { cle: c.cle, phrase: `Enregistré : « ${c.libelle} », nouvelle date confirmée.` })}
                                      data-cpls-ecart-confirmer={c.cle}>{BOUTON_CONFIRMER_ECART}</button>
                                    <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours}
                                      onClick={() => void agir({ action: 'ecart', cle: c.cle, decision: 'ignorer' }, { cle: c.cle, phrase: `Enregistré : « ${c.libelle} », date enregistrée gardée.` })}
                                      data-cpls-ecart-ignorer={c.cle}>{BOUTON_IGNORER_ECART}</button>
                                  </span>
                                ) : <small className="cpls-ecart-decision" data-cpls-ecart-tranche>{phraseDecision(c.ecart)}</small>}
                              </span>
                            )}
                            {(e === 'demande' || e === 'retire' || e === 'non_demande') && enSaisie !== c.cle && <span className="cpls-vide">—</span>}
                            <span className="cpls-gestes">
                              {e === 'a_valider' && <>
                                {/* 🔴🔴 (Arno, 15/12/2026, après-midi) « Retirer « Valider » des lignes en écart » : une date d'AGO modifiée se tranche par
                                    « Confirmer la nouvelle date » ou « Ignorer » */}
                                {!(c.ecart !== null && c.ecart !== undefined && c.ecart.decision === null) && (
                                  <button type="button" className="svv-btn svv-btn-primary gst-btn cpls-btn-valider" disabled={enCours}
                                    onClick={() => void agir({ action: 'valider', cle: c.cle }, { cle: c.cle, phrase: `Enregistré : « ${c.libelle} » validé.` })} data-cpls-valider={c.cle}>Valider</button>)}
                                <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours}
                                  onClick={() => void agir({ action: 'refuser', cle: c.cle }, { cle: c.cle, phrase: `Enregistré : « ${c.libelle} » refusé.` })} data-cpls-refuser={c.cle}>Refuser</button></>}
                              {e === 'demande' && enSaisie !== c.cle && desc !== undefined && <button type="button" className="svv-btn svv-btn-outline gst-btn"
                                onClick={() => ouvrirSaisie(c.cle)} data-cpls-ouvrir-completer={c.cle}>Compléter</button>}
                              {/* 🔴🔴 (Arno, 05/12/2026) « Modifier », tout à DROITE de la ligne : la valeur de l'agence se rouvre sur place ; celle du propriétaire,
                                  après l'avertissement. « Valider » / « Refuser » restent en place. */}
                              {(e === 'agence' || e === 'modifie' || e === 'valide' || e === 'a_valider') && enSaisie !== c.cle && desc !== undefined && rubriqueModifiable(c.cle) && (
                                <button type="button" className="svv-btn svv-btn-outline gst-btn cpls-btn-modifier" disabled={enCours}
                                  onClick={() => (e === 'valide' || e === 'a_valider' ? setAvertir(c.cle) : ouvrirSaisie(c.cle, c.saisie ?? {}))} data-cpls-modifier={c.cle}>Modifier</button>
                              )}
                              {/* 🔴🔴 (Arno, 15/12/2026, 23h52) « ✓ Enregistré » près de la ligne, qui disparaît seul */}
                              {retour?.cle === c.cle && <BadgeEnregistre cle={c.cle} />}
                            </span>
                            {enSaisie === c.cle && desc !== undefined && (() => {
                              // 🔴🔴 (Arno, 15/12/2026, 23h52) une information du PROPRIÉTAIRE se vide : « Enregistrer » reste actif champ vide (la fiche redevient
                              //    « non renseigné ») ; une rubrique qui vit ailleurs (registre, autre fiche) le dit sous le champ
                              const duProprietaire = e === 'valide' || e === 'a_valider' || e === 'modifie';
                              const raisonVide = duProprietaire ? raisonNonVidable(c.cle) : null;
                              const rempli = champRempli(desc, saisie);
                              return (
                                <div className="cpls-completer" data-cpls-saisie={c.cle} data-cpls-saisie-sorte={e === 'demande' ? 'completer' : 'modifier'}>
                                  <ChampComplement d={desc} prefixe={`cpls-${d.id}`} valeurs={saisie} onChange={(nom, v) => setSaisies((x) => ({ ...x, [c.cle]: { ...(x[c.cle] ?? {}), [nom]: v } }))} />
                                  {!rempli && duProprietaire && raisonVide !== null && <small className="cpls-vide-raison" data-cpls-vide-raison={c.cle}>{raisonVide}</small>}
                                  <span className="cpls-gestes">
                                    <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours || (!rempli && !(duProprietaire && raisonVide === null))}
                                      onClick={() => void enregistrerSaisie(e === 'demande' ? 'completer' : 'modifier', c.cle, saisie)} data-cpls-completer={c.cle}>Enregistrer</button>
                                    <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setEnSaisie(null)} data-cpls-annuler-completer={c.cle}>Annuler</button>
                                  </span>
                                </div>
                              );
                            })()}
                          </td>
                        </tr>
                        {/* 🔴🔴 (Arno, 14/12/2026) les fichiers joints par le propriétaire à CETTE information, et leur rangement dans le Drive (à la validation) */}
                        {(d.pieces ?? []).some((p) => p.cle === c.cle) && (
                          <tr className="cpls-ligne-pieces" data-cpls-pieces={c.cle}><td colSpan={3}>
                            <PiecesDeLInformation cle={c.cle} pieces={(d.pieces ?? []).filter((p) => p.cle === c.cle)} enCours={enCours} onRanger={() => void agir({ action: 'ranger' })}
                              {...(c.cle === CLE_PIECE_DECOMPTE ? { envoi: { reglage, onEnvoyer: (email: string | null) => void agir({ action: 'envoi_decompte', ...(email === null ? {} : { email }) }) } } : {})} />
                          </td></tr>
                        )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            );
          })}
        </div>

        {d.commentaires.length > 0 && (
          <section className="cpls-commentaires" data-cpls-commentaires>
            <h4 className="cpls-nature-titre">Commentaire du propriétaire</h4>
            <CommentairesProprietaire commentaires={d.commentaires} />
          </section>
        )}
  </>);
  return (
    <div className="cpls-detail" data-cpls-detail={d.id} data-cpls-ordre={repondu ? 'reponse' : 'sans_reponse'}>
      <dl className={`cpls-entete${(d.proprietaires ?? []).length > 0 ? ' cpls-entete--proprietaires' : ''}`}>
        <div><dt>État</dt><dd>{LIBELLE_STATUT[d.statut]}{d.statut === 'arretee' && d.motifArret !== null ? ` (${LIBELLE_ARRET[d.motifArret] ?? d.motifArret})` : ''}
          {(d.statut === 'classee' || d.statut === 'arretee') && d.classementMotif !== null ? ` — ${d.classementMotif}` : ''}</dd></div>
        <div><dt>Demandée</dt><dd>le {quand(d.creeLe)} par {d.creePar}</dd></div>
        {/* 🔴🔴 (Arno, 14/12/2026) la MÊME pastille que l'en-tête ; la date seulement si une relance est réellement programmée (CE QU'IL Y AVAIT : « prochaine
            le … » lu sur l'interrupteur et la date en base, même au maximum atteint — rien ne serait parti) */}
        <div><dt>Relances</dt><dd data-cpls-detail-relances>{d.relancesFaites} envoyée{d.relancesFaites > 1 ? 's' : ''} / {d.relancesMax ?? 'sans limite'} · {RYTHMES_LIBELLES.find(([v]) => v === d.rythmeJours)?.[1].toLowerCase()}
          {' · '}<PastilleRelances d={d} lieu="detail" />{etatRelances.actives && etatRelances.prochaine !== null ? ` prochaine le ${quand(etatRelances.prochaine)}` : ''}</dd></div>
        {d.lotId !== null && <div><dt>Bien</dt><dd><a href={`/admin/location/bien/${d.lotId}`}>Ouvrir la fiche du bien</a></dd></div>}
        {/* 🔴🔴 (Arno, 16/12/2026, 10h21) « on puisse aussi y voir les coordonnées du propriétaire : téléphone et mail » — en dernière colonne du cadre */}
        <ColonneProprietaires proprietaires={d.proprietaires ?? []} />
      </dl>

      {/* 🔴🔴 (Arno, 05/12/2026) ÉTAPE 1 — VALIDER LES INFORMATIONS REÇUES */}
      <section className="cpls-etape" aria-labelledby={`cpls-e1-${d.id}`} data-cpls-etape="1">
        <h4 id={`cpls-e1-${d.id}`} className="cpls-etape-titre"><span className="cpls-etape-numero" aria-hidden="true">1</span>Valider les informations reçues</h4>
        {/* 🔴 (Arno, 05/12/2026) le texte à gauche, le bouton à DROITE ; trois états : contour vert (à faire), plein au survol, « ✓ Tout validé » (fait) */}
        {aValiderN > 0 ? (
          <div className="cpls-etape-ligne">
            <p className="cpls-etape-texte">{aValiderN === 1 ? '1 information à valider' : `${aValiderN} informations à valider`}. Chaque ligne a aussi ses propres boutons « Valider » et « Refuser ».
              {/* 🔴🔴 (Arno, 15/12/2026) les dates d'AGO modifiées : jamais tranchées en masse */}
              {nEcarts > 0 && <span className="cpls-ecart-rappel" data-cpls-ecarts-rappel>{' '}{nEcarts === 1 ? 'Une date d’AGO modifiée par le propriétaire est' : `${nEcarts} dates d’AGO modifiées par le propriétaire sont`} à trancher sur sa ligne (« {BOUTON_CONFIRMER_ECART} » ou « {BOUTON_IGNORER_ECART} ») : « Tout valider » ne {nEcarts === 1 ? 'la' : 'les'} tranche pas.</span>}</p>
            <button type="button" className={`svv-btn gst-btn cpls-btn-tout-valider${fenetre === 'tout_valider' ? ' cpls-btn-tout-valider--clique' : ''}`} disabled={enCours} onClick={() => setFenetre('tout_valider')} data-cpls-tout-valider>
              Tout valider ({aValiderN})</button>
            {retour?.cle === 'tout' && <BadgeEnregistre cle="tout" />}
          </div>
        ) : d.champs.some((c) => etatAffiche(c) === 'valide') ? (
          <div className="cpls-etape-ligne">
            <p className="cpls-etape-texte">Toutes les informations reçues sont validées.</p>
            {/* 🔴 (Arno, 05/12/2026) par le bouton : vert plein ; ligne par ligne (le bouton n'a pas servi) : contour vert sur fond blanc */}
            <button type="button" className={`svv-btn gst-btn cpls-btn-tout-valider cpls-btn-tout-valider--fait${d.toutValideParBouton === true ? '' : ' cpls-btn-tout-valider--lignes'}`} disabled aria-disabled="true"
              data-cpls-tout-valide={d.toutValideParBouton === true ? 'bouton' : 'lignes'}>✓ Tout validé</button>
            {retour?.cle === 'tout' && <BadgeEnregistre cle="tout" />}
          </div>
        ) : <p className="cpls-etape-texte" data-cpls-rien-a-valider>Aucune information à valider.</p>}
      </section>

      {repondu ? <>{refus}{cartes}{etapeSuite}{panneaux}</> : <>{etapeSuite}{refus}{panneaux}{cartes}</>}

      {/* « Historique » : toujours accessible, en lien discret en bas de la ligne */}
      <div className="cpls-historique-lien">
        <button type="button" className="cpls-lien" aria-expanded={panneau === 'historique'} onClick={() => basculer('historique')} data-cpls-ouvrir-historique>
          {panneau === 'historique' ? 'Masquer l’historique' : 'Historique'}</button>
      </div>
      {panneau === 'historique' && (
        <ul className="cpls-panneau cpls-historique" data-cpls-historique>
          {d.historique.map((h, i) => (
            <li key={`${h.le}-${i}`}><span className="cpls-quand">{quand(h.le)}</span> — {EVENEMENTS[h.evenement] ?? h.evenement}
              {h.resultat !== null && h.resultat !== 'ok' ? ` (${RESULTATS[h.resultat] ?? h.resultat})` : ''}{h.auteur !== null ? ` · ${h.auteur}` : ''}
              {/* 🔴 (Arno, 14/12/2026) d'où la demande est partie : la fiche du bien, l'écran Compléments (rien : la fin d'une saisie, comme avant) */}
              {h.evenement === 'creation' && provenanceDemande(h.detail) !== null ? ` · ${provenanceDemande(h.detail)}` : ''}
              {typeof h.detail?.rang === 'number' ? ` · n° ${h.detail.rang}` : ''}{typeof h.detail?.motif === 'string' ? ` · ${h.detail.motif}` : ''}
              {/* 🔴 (Arno, 05/12/2026) « Modifier » : la rubrique, la nouvelle valeur et, pour une valeur du propriétaire, sa valeur d'origine */}
              {/* 🔴 (15/12/2026, 23h52) une information VIDÉE : « vidée » (la valeur du propriétaire reste dite) */}
              {h.evenement === 'modifier_agence' && typeof h.detail?.cle === 'string'
                ? ` · ${libelleComplet(h.detail.cle)} : ${h.detail.vide === true ? 'vidée' : `« ${String(h.detail.apres ?? '—')} »`}${typeof h.detail.valeurProprietaire === 'string' ? ` (valeur du propriétaire : « ${h.detail.valeurProprietaire} »${typeof h.detail.recueLe === 'string' ? ` reçue le ${jour(isoDuJournal(h.detail.recueLe))}` : ''})` : ''}` : ''}</li>
          ))}
        </ul>
      )}

      {modaleConfirmation}
      {/* 🔴 (15/12/2026, 23h52) l'annonce de « ✓ Enregistré » aux lecteurs d'écran (zone toujours présente) */}
      <AnnonceEnregistre texte={annonce} />
      {modifAValider !== null && (
        <FenetreCarte titre="Valider cette information ?" texte={`${modifAValider.libelle} — information envoyée par le propriétaire (${d.proprietaire.trim() || 'propriétaire'}).`}
          contenu={(
            <dl className="cpls-avant-apres" data-cpls-valider-modif={modifAValider.cle}>
              <div><dt>Valeur envoyée par le propriétaire</dt><dd data-cpls-valeur-envoyee>« {modifAValider.envoyee} »</dd></div>
              <div><dt>Nouvelle valeur</dt><dd data-cpls-valeur-nouvelle>{modifAValider.nouvelle === null
                ? <>vide <small>(la fiche du bien redeviendra « non renseigné »)</small></> : `« ${modifAValider.nouvelle} »`}</dd></div>
            </dl>
          )}
          onFermer={() => revenirAuChamp(modifAValider.cle)}
          /* « Revenir » EN PREMIER : il reçoit le focus à l'ouverture (la fenêtre commune met le focus sur son premier bouton) */
          boutons={[{ mot: 'Revenir', onClic: () => revenirAuChamp(modifAValider.cle) },
            { mot: 'Valider', principal: true, inactif: enCours, onClic: () => { const x = modifAValider; setModifAValider(null); void enregistrerSaisie('modifier', x.cle, x.saisie, true); } }]} />
      )}
      {avertir !== null && (() => {
        const c = d.champs.find((x) => x.cle === avertir);
        if (c === undefined) return null;
        return (
          <FenetreCarte titre="Modifier une information du propriétaire" texte={avertissementModifier(d.proprietaire, c)}
            onFermer={() => setAvertir(null)} boutons={[{ mot: 'Annuler', onClic: () => setAvertir(null) },
              { mot: 'Modifier quand même', principal: true, onClic: () => { setAvertir(null); ouvrirSaisie(c.cle, c.saisie ?? {}); } }]} />
        );
      })()}
      {fenetre === 'tout_valider' && (
        <FenetreCarte titre="Tout valider" texte={`Valider les ${aValiderN} informations reçues ?${nEcarts > 0 ? ` ${nEcarts === 1 ? 'La date d’AGO modifiée par le propriétaire reste' : `Les ${nEcarts} dates d’AGO modifiées par le propriétaire restent`} à trancher sur sa ligne.` : ''}`}
          onFermer={() => setFenetre(null)} boutons={[{ mot: 'Revenir', onClic: () => setFenetre(null) },
            { mot: 'Tout valider', principal: true, inactif: enCours, onClic: () => void agir({ action: 'valider' }, { cle: 'tout', phrase: 'Enregistré : les informations reçues sont validées.' }) }]} />
      )}
      {/* 🔴🔴 (Arno, 14/12/2026) « Reprendre les relances » quand le maximum est atteint : le dire, et proposer un NOUVEAU CYCLE (rythme et nombre choisis) */}
      {fenetre === 'reprendre_cycle' && (
        <FenetreCarte titre="Reprendre les relances" onFermer={() => setFenetre(null)}
          texte={`${phraseMaximum(d)}. Démarrer un nouveau cycle de relances : le compteur repart à zéro pour ce cycle, l’historique garde les relances déjà envoyées.`}
          contenu={(
            <div className="cpl-grille cpls-rythme" data-cpls-nouveau-cycle>
              <div className="cpl-champ"><span>Rythme des relances</span>
                <ListeChoix options={RYTHMES_LIBELLES.map(([v, l]) => ({ id: String(v), libelle: l }))} valeur={rythmeCycle} vide={null} libelle="Rythme des relances" classe="cpl-liste"
                  onChange={setRythmeCycle} donnees={{ 'data-cpls-cycle-rythme': '' }} /></div>
              <div className="cpl-champ"><span>Nombre de relances</span>
                <ListeChoix options={PLAFONDS.map(([v, l]) => ({ id: v, libelle: l }))} valeur={plafondCycle} vide={null} libelle="Nombre de relances" classe="cpl-liste"
                  onChange={setPlafondCycle} donnees={{ 'data-cpls-cycle-plafond': '' }} /></div>
            </div>
          )}
          boutons={[{ mot: 'Revenir', onClic: () => setFenetre(null) },
            { mot: 'Démarrer un nouveau cycle', principal: true, inactif: enCours,
              onClic: () => void agir({ action: 'reprendre', nouveauCycle: true, rythmeJours: Number(rythmeCycle), relancesMax: plafondCycle }) }]} />
      )}
      {fenetre === 'arreter' && (
        <FenetreCarte titre="Arrêter les relances ?" texte="La demande reste « En attente » : les rappels automatiques sont suspendus, le lien du propriétaire reste valable. Vous pourrez les reprendre."
          onFermer={() => setFenetre(null)} boutons={[{ mot: 'Revenir', onClic: () => setFenetre(null) },
            { mot: 'Arrêter les relances', principal: true, inactif: enCours, onClic: () => void agir({ action: 'arreter' }) }]} />
      )}
      {/* 🔴🔴 (Arno, 15/12/2026, 23h52) la vérification avant « Classer définitivement » / « Redemander » : seulement s'il reste des informations à valider */}
      {(fenetre === 'verifier_classer' || fenetre === 'verifier_redemander') && (
        <FenetreCarte titre={fenetre === 'verifier_classer' ? 'Classer définitivement ?' : `${MOT_REDEMANDER} ?`}
          texte={`${nonValidees.length === 1 ? 'Une information envoyée par le propriétaire n’est pas encore validée' : `${nonValidees.length} informations envoyées par le propriétaire ne sont pas encore validées`}. Confirmer quand même, ou revenir ${nonValidees.length === 1 ? 'la' : 'les'} vérifier ?`}
          lignes={nonValidees.map((c) => `${c.libelle} : « ${c.propose ?? c.valeur ?? '—'} »`)}
          onFermer={revenirVerifier}
          /* « Revenir vérifier » EN PREMIER : il reçoit le focus à l'ouverture */
          boutons={[{ mot: 'Revenir vérifier', onClic: revenirVerifier },
            { mot: 'Confirmer', principal: true, onClic: () => { if (fenetre === 'verifier_classer') setFenetre('classer'); else { setFenetre(null); ouvrirRedemande(); } } }]} />
      )}
      {fenetre === 'classer' && (
        <FenetreCarte titre="Classer définitivement" texte="Choisissez le motif. Plus aucune relance ne part et le lien du propriétaire se ferme ; rien n’est effacé."
          onFermer={() => setFenetre(null)}
          contenu={(
            <fieldset className="cpls-motifs" data-cpls-motifs>
              <legend className="cpls-visuel-masque">Motif du classement</legend>
              {[...MOTIFS_CLASSEMENT, AUTRE_MOTIF].map((m) => (
                <label key={m} className="cpls-motif-choix"><input type="radio" name={`cpls-motif-${d.id}`} checked={motifChoisi === m} onChange={() => setMotifChoisi(m)} data-cpls-motif-choix={m} /> {m}</label>
              ))}
              {motifChoisi === AUTRE_MOTIF && <label className="cpl-champ">Précisez le motif (obligatoire)
                <input value={motifAutre} maxLength={280} onChange={(e) => setMotifAutre(e.target.value)} data-cpls-motif-autre /></label>}
            </fieldset>
          )}
          boutons={[{ mot: 'Revenir', onClic: () => setFenetre(null) },
            { mot: 'Classer', principal: true, inactif: enCours || motifChoisi === null || (motifChoisi === AUTRE_MOTIF && motifAutre.trim() === ''),
              onClic: () => void agir({ action: 'classer', motif: motifEnvoye }) }]} />
      )}
    </div>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme seulement. */
export const CSS_SUIVI_COMPLEMENTS = `
.cpls-compteurs{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}
.cpls-vide-raison{display:block;margin:4px 0 0;font-size:.85rem;color:var(--color-svv-muted)}
.cpls-avant-apres{display:grid;gap:8px;margin:0}
.cpls-avant-apres dt{font-size:.85rem;font-weight:700;color:var(--color-svv-muted)}
.cpls-avant-apres dd{margin:2px 0 0;font-weight:800;color:var(--color-svv-ink);overflow-wrap:anywhere}
.cpls-avant-apres dd small{font-weight:600;color:var(--color-svv-muted)}
.cpls-total{margin:0 0 12px;font-size:1.02rem;color:var(--color-svv-ink)}
.cpls-faire-demande{margin:0 0 14px}
.cpls-faire-demande .svv-btn{width:auto;min-height:48px;margin:0}
@media (max-width:640px){.cpls-faire-demande .svv-btn{width:100%}}
.cpls-categories{display:flex;flex-direction:column;gap:14px;margin-top:14px}
.cpls-motif{display:block;margin-top:2px;font-size:.88rem;font-weight:700;color:var(--color-svv-muted)}
.cpls-badges-ligne{display:inline-flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:flex-end}
.cpls-sous-titre th{padding:10px 8px 4px;text-align:left;font-weight:800;color:var(--color-svv-ink);border-bottom:1px solid var(--color-svv-line)}
.cpls-table tr.cpls-sous-titre--annexe th{color:var(--color-svv-red)}
.cpls-nature--annexes{--cpls-teinte:var(--color-svv-rose-soft);--cpls-accent:var(--color-svv-red)}
.cpls-ligne--nouvelle{border-left:6px solid var(--color-svv-red)!important}
.cpls-capsule-grise{background:var(--color-svv-field);border:1px solid var(--color-svv-line-strong);color:var(--color-svv-ink)}
/* 🔴🔴 (Arno, 05/12/2026) « Relance Off » : la couleur de la pastille « Relances arrêtées » des lignes (contour et texte rouges), sur le fond des cartes (lisible
   sur la bande, en Clair et en Sombre) ; « À valider » au-dessus, la même largeur minimale (empilés, alignés à droite) */
.cpls-capsule-relance-off{background:var(--color-svv-surface);border:1px solid var(--color-svv-red);color:var(--color-svv-red)}
.cpls-cat [data-cpls-badge="a_valider"],.cpls-cat [data-cpls-badge="relance_off"]{min-width:8.2em;text-align:center;box-sizing:border-box}
.cpls-bandeau-nouvelles{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin:0 0 12px;padding:10px 14px;border-radius:12px;border:2px solid var(--color-svv-red);background:var(--color-svv-red-soft);color:var(--color-svv-ink)}
.cpls-bandeau-nouvelles strong{color:var(--color-svv-red)}
.cpls-lien-nouvelle{background:none;border:0;padding:6px 2px;min-height:40px;font:inherit;font-size:.92rem;color:var(--color-svv-ink);text-decoration:underline;cursor:pointer;text-align:left}
.cpls-etape{display:flex;flex-direction:column;gap:10px;padding:12px 14px;border-radius:14px;border:2px solid var(--color-svv-line-strong);background:var(--color-svv-surface)}
.cpls-etape-titre{display:flex;align-items:center;gap:10px;margin:0;font-size:1.05rem;font-weight:800;color:var(--color-svv-ink)}
.cpls-etape-numero{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:999px;background:var(--color-svv-ink);color:var(--color-svv-bg);font-size:.9rem}
.cpls-etape-texte{margin:0;color:var(--color-svv-ink);font-size:.95rem}
.cpls-etape-ligne{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
.cpls-etape-ligne > .cpls-etape-texte{flex:1 1 20rem}
/* 🔴🔴 (Arno, 05/12/2026) « Tout valider » : fond BLANC au repos (en Sombre, la surface des cartes), contour et texte verts ; au survol, le contour se marque, le
   fond reste blanc ; au clic (et tant que sa confirmation est ouverte) : vert plein ; « ✓ Tout validé » : vert plein par le bouton, contour vert si validé ligne par ligne */
.cpls-etape .cpls-btn-tout-valider{margin-left:auto;background:var(--color-svv-surface);border:2px solid var(--color-svv-green-ink);color:var(--color-svv-green-ink);font-weight:800}
.cpls-etape .cpls-btn-tout-valider:hover:not(:disabled){background:var(--color-svv-surface);color:var(--color-svv-green-ink);box-shadow:0 0 0 2px var(--color-svv-green-ink)}
.cpls-etape .cpls-btn-tout-valider:focus-visible{outline:3px solid var(--color-svv-green-ink);outline-offset:2px}
.cpls-etape .cpls-btn-tout-valider:active:not(:disabled),.cpls-etape .cpls-btn-tout-valider.cpls-btn-tout-valider--clique{background:var(--color-svv-green-ink);color:var(--color-svv-bg);box-shadow:none}
.cpls-etape .cpls-btn-tout-valider.cpls-btn-tout-valider--fait,.cpls-etape .cpls-btn-tout-valider.cpls-btn-tout-valider--fait:disabled{background:var(--color-svv-green-ink);color:var(--color-svv-bg);opacity:1;cursor:default}
.cpls-etape .cpls-btn-tout-valider.cpls-btn-tout-valider--fait.cpls-btn-tout-valider--lignes,.cpls-etape .cpls-btn-tout-valider.cpls-btn-tout-valider--fait.cpls-btn-tout-valider--lignes:disabled{background:var(--color-svv-surface);color:var(--color-svv-green-ink)}
.cpls-actions-droite{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:flex-end;margin-top:20px}
.cpls-actions-droite .svv-btn{width:auto;min-height:44px;margin:0}
.cpls-etape .svv-btn{width:auto;min-height:44px;margin:0}
/* 🔴 (Arno, 05/12/2026) « Valider » de chaque ligne = la règle de « Tout valider » : fond BLANC au repos et au survol (contour marqué), vert plein pendant le clic */
.cpls-btn-valider{background:var(--color-svv-surface)!important;border:2px solid var(--color-svv-green-ink)!important;color:var(--color-svv-green-ink)!important;font-weight:800;box-shadow:none}
.cpls-btn-valider:hover:not(:disabled){box-shadow:0 0 0 2px var(--color-svv-green-ink)}
.cpls-btn-valider:focus-visible{outline:3px solid var(--color-svv-green-ink);outline-offset:2px}
.cpls-btn-valider:active:not(:disabled){background:var(--color-svv-green-ink)!important;color:var(--color-svv-bg)!important;box-shadow:none}
.cpls-choix{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
@media (max-width:700px){.cpls-choix{grid-template-columns:minmax(0,1fr)}}
.cpls-etape .cpls-choix-btn{display:flex;flex-direction:column;align-items:flex-start;gap:4px;text-align:left;white-space:normal;padding:12px 14px;width:100%}
.cpls-choix-btn small{font-weight:500;font-size:.85rem}
/* 🔴🔴 (Arno, 14/12/2026) LA pastille de l'état des relances, un seul à la fois : actives (vert), arrêtées (rouge), terminées (gris), annulées par le propriétaire
   (rouge, comme avant) — la même dans l'en-tête de la ligne, le détail « Relances » et la suite de la demande */
.cpls-relances{margin:0;display:inline-block;align-self:flex-start;padding:3px 10px;border-radius:999px;font-weight:800;font-size:.85rem;border:1px solid var(--color-svv-red);color:var(--color-svv-red);cursor:help}
.cpls-relances--actives{border-color:var(--color-svv-green-ink);color:var(--color-svv-green-ink);background:color-mix(in srgb,var(--color-svv-green-ink) 12%,transparent)}
.cpls-relances--terminees{border-color:var(--color-svv-line-strong);color:var(--color-svv-ink);background:var(--color-svv-field)}
.cpls-relances-suite{margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}
/* 🔴🔴 (Arno, 14/12/2026) les fichiers joints par le propriétaire, sous leur information ; le lien se lit, l'état du rangement dessous (pleine largeur au téléphone) */
.cpls-ligne-pieces td{padding-top:0}
.cpls-pieces{display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-radius:10px;border:1px dashed var(--color-svv-line-strong);background:var(--color-svv-field)}
.cpls-pieces-titre{margin:0;font-weight:700;font-size:.9rem;color:var(--color-svv-ink)}
.cpls-pieces-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.cpls-pieces-liste li{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;overflow-wrap:anywhere}
.cpls-pieces-liste a{color:var(--color-svv-ink);font-weight:600;min-height:32px;display:inline-flex;align-items:center}
.cpls-piece-taille{color:var(--color-svv-muted);font-size:.85rem}
.cpls-piece-etat{flex:1 1 100%;font-size:.85rem;color:var(--color-svv-muted)}
.cpls-piece-etat--rangee{color:var(--color-svv-green-ink)}
.cpls-piece-etat--echec{color:var(--color-svv-red)}
.cpls-pieces .svv-btn{width:auto;align-self:flex-start;min-height:44px;margin:0}
.cpls-relances-raison{color:var(--color-svv-muted);font-size:.9rem}
.cpls-historique-lien{display:flex;justify-content:flex-end}
/* 🔴🔴 (Arno, 05/12/2026) « Relances annulées par le propriétaire » : une teinte à elle (violet, lisible en Clair et en Sombre), séparée des quatre autres */
.vgp-teinte--annulees{--vgp-fond:color-mix(in srgb,var(--color-svv-violet) 7%,var(--color-svv-surface));--vgp-accent:color-mix(in srgb,var(--color-svv-violet) 30%,var(--color-svv-surface))}
.cpls-separation{display:flex;align-items:center;gap:12px;margin:18px 0 0;color:var(--color-svv-muted);font-size:.8rem;font-weight:800;text-transform:uppercase;letter-spacing:.04em}
.cpls-separation::before,.cpls-separation::after{content:"";flex:1 1 auto;border-top:1px solid var(--color-svv-line-strong)}
.cpls-barre--grisee .svv-btn:disabled,.cpls-choix .svv-btn:disabled[title]{opacity:1;background:var(--color-svv-field)!important;color:var(--color-svv-muted)!important;border:1px solid var(--color-svv-line-strong)!important;box-shadow:none!important;cursor:not-allowed}
.cpls-raison-refus{margin:0;padding:8px 12px;border-radius:10px;border:1px solid var(--color-svv-red);color:var(--color-svv-red);font-weight:700;font-size:.92rem;background:color-mix(in srgb,var(--color-svv-red) 8%,transparent)}
.cpls-lien{background:none;border:0;padding:6px 2px;font:inherit;font-size:.9rem;color:var(--color-svv-muted);text-decoration:underline;cursor:pointer;min-height:44px}
.cpls-motifs{border:0;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.cpls-motif-choix{display:flex;align-items:center;gap:10px;min-height:40px;font-size:.98rem;color:var(--color-svv-ink);cursor:pointer}
.cpls-motif-choix input{width:20px;height:20px;accent-color:var(--color-svv-red)}
.cpls-visuel-masque{position:absolute;top:0;left:0;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.cpls-valeur-valide{display:flex;flex-direction:column;gap:2px;padding-left:10px;border-left:4px solid var(--color-svv-green-ink)}
.cpls-valeur-valide-texte{color:var(--color-svv-green-ink);font-weight:800}
.cpls-valeur-valide small{color:var(--color-svv-green-ink);font-size:.8rem;font-weight:600}
.cpls-valeur-refusee{display:flex;flex-direction:column;gap:2px}
.cpls-valeur-refusee small{color:var(--color-svv-muted);font-size:.8rem}
.cpls-erreur{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:12px 14px;border:2px solid var(--color-svv-red);border-radius:12px;background:var(--color-svv-surface)}
.cpls-erreur p{margin:0;font-weight:700;color:var(--color-svv-ink)}
.cpls-erreur .svv-btn{width:auto;min-height:44px;margin:0}
.cpls-compteurs .vgp-capsule{font-size:.85rem;padding:6px 12px;min-height:36px;cursor:pointer}
.cpls-compteurs .vgp-capsule[aria-pressed="true"]{outline:2px solid var(--color-svv-ink);outline-offset:1px}
.cpls-statut{display:inline-block;padding:3px 10px;border-radius:999px;font-size:.8rem;font-weight:800;border:1px solid var(--color-svv-line-strong);white-space:nowrap}
.cpls-statut--retour_partiel,.cpls-statut--arretee{border-color:var(--color-svv-red);color:var(--color-svv-red)}
.cpls-statut--completee{border-color:var(--color-svv-green-ink);color:var(--color-svv-green-ink)}
.cpls-detail{display:flex;flex-direction:column;gap:16px;padding:8px 4px 14px}
.cpls-entete{margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:10px 18px;padding:12px 14px;border-radius:12px;background:var(--color-svv-surface);border:1px solid var(--color-svv-line-strong)}
.cpls-entete dt{font-size:.75rem;font-weight:800;text-transform:uppercase;letter-spacing:.03em;color:var(--color-svv-ink)}
.cpls-entete dd{margin:2px 0 0;font-size:.98rem;color:var(--color-svv-ink)}
.cpls-barre{display:flex;flex-wrap:wrap;gap:8px;padding:10px;border-radius:12px;background:var(--color-svv-field);border:1px solid var(--color-svv-line)}
.cpls-barre .svv-btn{width:auto;min-height:44px;margin:0}
.cpls-barre .svv-btn[aria-pressed="true"]{border-color:var(--color-svv-ink);box-shadow:inset 0 0 0 1px var(--color-svv-ink)}
.cpls-panneau{border:1px solid var(--color-svv-line-strong);border-radius:12px;padding:12px 14px;background:var(--color-svv-surface);margin:0}
.cpls-natures{display:flex;flex-direction:column;gap:16px}
.cpls-nature{--cpls-teinte:var(--color-svv-field);--cpls-accent:var(--color-svv-line-strong);border:2px solid var(--cpls-accent);border-radius:16px;padding:14px 16px 10px;background:var(--cpls-teinte);box-shadow:0 6px 18px -10px color-mix(in srgb, var(--color-svv-ink) 45%, transparent)}
.cpls-nature--coordonnees{--cpls-teinte:var(--color-svv-blue-soft);--cpls-accent:var(--color-svv-blue)}
.cpls-nature--bien{--cpls-teinte:var(--color-svv-sarcelle-soft);--cpls-accent:var(--color-svv-sarcelle)}
.cpls-nature--copropriete{--cpls-teinte:var(--color-svv-violet-soft);--cpls-accent:var(--color-svv-violet)}
.cpls-nature--ago{--cpls-teinte:var(--color-svv-violet-soft);--cpls-accent:var(--color-svv-violet)}
.cpls-nature--decompte{--cpls-teinte:var(--color-svv-complementaire-soft);--cpls-accent:var(--color-svv-complementaire)}
.cpls-badge-complementaire{margin:0 0 10px}
.cpls-nature--caracteristiques{--cpls-teinte:var(--color-svv-amber-soft);--cpls-accent:var(--color-svv-amber)}
.cpls-nature-titre{display:flex;align-items:center;gap:10px;margin:0 0 10px;font-size:1.05rem;font-weight:800;color:var(--color-svv-ink)}
.cpls-nature-icone{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:999px;background:var(--color-svv-surface);color:var(--cpls-accent);border:2px solid var(--cpls-accent)}
.cpls-table{width:100%;border-collapse:separate;border-spacing:0;background:var(--color-svv-surface);border-radius:12px;overflow:hidden;border:1px solid var(--color-svv-line)}
.cpls-table th,.cpls-table td{text-align:left;vertical-align:top;padding:10px 12px;border-top:1px solid var(--color-svv-line);font-size:.95rem;color:var(--color-svv-ink)}
.cpls-table thead th{border-top:0;font-size:.75rem;text-transform:uppercase;letter-spacing:.03em;color:var(--color-svv-muted);font-weight:800}
.cpls-table tbody th{font-weight:700;width:30%}
.cpls-etat{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:.8rem;font-weight:800;white-space:nowrap;border:1px solid}
.cpls-etat--retire,.cpls-etat--non_demande{background:var(--color-svv-field);border-color:var(--color-svv-line-strong);color:var(--color-svv-muted)}
/* 🔴 (Arno, 05/12/2026) « Demandé » en ROUGE : contour et texte rouges, fond rouge transparent (~10 %) ; son icône ○ le distingue de « À valider » (✉) */
.cpls-etat--demande{background:color-mix(in srgb,var(--color-svv-red) 10%,transparent);border-color:var(--color-svv-red);color:var(--color-svv-red)}
.cpls-etat--a_valider{background:var(--color-svv-red-soft);border-color:var(--color-svv-red);color:var(--color-svv-red)}
.cpls-etat--valide{background:var(--color-svv-green-ink);border-color:var(--color-svv-green-ink);color:var(--color-svv-bg)}
.cpls-etat--agence,.cpls-etat--modifie{background:var(--color-svv-green-soft);border-color:var(--color-svv-green-ink);color:var(--color-svv-green-ink)}
.cpls-etat--modifie{cursor:help}
.cpls-valeur-modifiee{display:flex;flex-direction:column;gap:2px}
.cpls-valeur-modifiee small{color:var(--color-svv-muted);font-size:.8rem;font-weight:600}
/* 🔴 (Arno, 05/12/2026) « Modifier » tout à DROITE de la ligne ; « Valider » / « Refuser » restent à leur place */
.cpls-valeur > .cpls-gestes{display:flex;width:100%;box-sizing:border-box}
.cpls-gestes .svv-btn.cpls-btn-modifier{margin-left:auto}
.cpls-etat--refuse{background:var(--color-svv-field);border-color:var(--color-svv-line-strong);color:var(--color-svv-muted);text-decoration:line-through}
.cpls-valeur{display:flex;flex-direction:column;gap:6px}
.cpls-valeur-proprio{display:flex;flex-direction:column;gap:2px;padding-left:10px;border-left:4px double var(--color-svv-red)}
.cpls-valeur-texte{color:var(--color-svv-red);font-weight:800}
.cpls-capsule-ecart{background:var(--color-svv-surface);border:1px solid var(--color-svv-red);color:var(--color-svv-red);font-weight:700}
.cpls-piece-envoi{display:block;font-size:.8rem;font-weight:600;color:var(--color-svv-muted)}
.cpls-piece-envoi--echec{color:var(--color-svv-red);font-weight:700}
.cpls-piece-envoi--attente{color:var(--color-svv-ink)}
.cpls-envoi-gestes{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.cpls-alerte-envoi{margin:0 0 12px;padding:10px 12px;border-radius:10px;border:1px solid var(--color-svv-red);color:var(--color-svv-red);background:var(--color-svv-surface);font-weight:700}
.cpls-ecart{display:flex;flex-direction:column;gap:6px;padding:6px 10px;border-radius:10px;border:1px solid var(--color-svv-line-strong);background:var(--color-svv-field)}
.cpls-ecart--attente{border:2px solid var(--color-svv-red);background:var(--color-svv-surface)}
.cpls-ecart-texte{font-size:.9rem;font-weight:700;color:var(--color-svv-ink)}
.cpls-ecart--attente .cpls-ecart-texte{color:var(--color-svv-red)}
.cpls-ecart-decision{font-size:.8rem;font-weight:600;color:var(--color-svv-muted)}
.cpls-ecart-rappel{color:var(--color-svv-red);font-weight:700}
.cpls-fourni{color:var(--color-svv-red);font-size:.8rem;font-weight:600}
.cpls-mention-proprio{font-size:.72rem;font-weight:700;color:var(--color-svv-muted);border:1px solid var(--color-svv-line-strong);border-radius:999px;padding:0 6px;margin-left:4px}
.cpls-barre-texte{text-decoration:line-through;color:var(--color-svv-muted)}
.cpls-vide{color:var(--color-svv-muted)}
.cpls-gestes{display:inline-flex;flex-wrap:wrap;gap:6px}
.cpls-gestes .svv-btn{width:auto;min-height:40px;margin:0;padding:0 12px}
.cpls-completer{display:flex;flex-direction:column;gap:8px}
.cpls-commentaires{border:2px solid var(--color-svv-green-ink);border-radius:16px;padding:14px 16px;background:var(--color-svv-green-soft);box-shadow:0 6px 18px -10px color-mix(in srgb, var(--color-svv-ink) 45%, transparent)}
.cpls-historique{list-style:none;display:flex;flex-direction:column;gap:6px}
.cpls-quand{color:var(--color-svv-muted);font-size:.9rem}
.cpls-cases{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center}
.cpls-cases label{display:inline-flex;align-items:center;gap:6px;min-height:40px}
.cpl-champ .lch-champ.cpl-liste{min-height:52px;font-size:1.02rem;border-radius:14px;border:2px solid var(--color-svv-line);padding:0 14px}
.cplm-demander{display:inline-flex;align-items:center;gap:10px;min-height:44px;font-weight:700;cursor:pointer}
.cplm-demander input{width:22px;height:22px;accent-color:var(--color-svv-red)}
@media (max-width:640px){
  .cpls-table thead{display:none}
  .cpls-table tr{display:flex;flex-direction:column;border-top:1px solid var(--color-svv-line)}
  .cpls-table th,.cpls-table td{border-top:0;width:auto}
  .cpls-table tbody th{width:auto}
}
`;
