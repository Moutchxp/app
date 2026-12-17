import { causeDeLaReponse, explicationEchecDe, type CauseEchec, type ExplicationEchec } from './issueEnregistrement';
// 🔴🔴 (Arno, 17/12/2026) « le serveur a-t-il été atteint ? » : la même règle que la reprise du composeur (module pur, sans import)
import { reponseVientDuServeur } from '../gestion/repriseEnvoi';

/**
 * ══ 🔴🔴 TUILE LOCATION — CHAQUE ENREGISTREMENT SE CONFIRME (Arno, 21/10/2026). PUR. ═══════════════════════════════════════════
 *
 * LA RÈGLE (Arno) : dans TOUTE la tuile Location, chaque action qui enregistre en base affiche une modale — succès vert
 * « ✓ … » avec un court résumé et un lien vers la fiche, ou erreur rouge en français simple (ce qui a échoué, pourquoi, quoi
 * faire ; la saisie n'est pas perdue). Jamais de silence ; le bouton passe à « Enregistrement… » ; un double clic n'envoie
 * qu'UNE requête.
 *
 * Ce module dit QUOI annoncer pour une requête d'écriture et sa réponse ; l'hôte (`ConfirmationsEnregistrement`, monté sur
 * toute la tuile) l'applique à chaque écriture vers les routes de la Location et de la fiche commune.
 * Les écrans qui ont DÉJÀ leur propre modale (« Nouveau bien », « Nouveau locataire », « Nouveau propriétaire ») et les
 * requêtes qui n'enregistrent rien (aperçu, balise de journal) en sont exclus — jamais deux modales pour un geste.
 */

/** Les routes dont les écritures se confirment (la Location, et la fiche commune qu'elle ouvre). */
export const ROUTES_CONFIRMEES = ['/api/admin/location', '/api/admin/gestion/annuaire'] as const;
/** L'envoi ADHOC & MONGA a sa propre fenêtre de résultat (envoyé / non envoyé) : il n'est pas doublé. */
export const ROUTES_EXCLUES = ['/api/admin/location/nouvelle-location'] as const;
/** Pas d'annonce : une lecture en POST, une balise, ou un écran qui a sa propre modale de succès ET d'erreur. */
export const ACTIONS_SANS_ANNONCE: ReadonlySet<string> = new Set(['apercu-lots', 'apercu-preavis', 'journal-echec', 'creer-bien', 'creer-locataires', 'creer-proprietaires',
  // 🔴 Arno (10/11/2026) — la pré-visite : sa propre fenêtre dit ce qui a été fait et les mails réellement envoyés (échecs en rouge).
  'programmer-previsite', 'deplacer-previsite', 'reaffecter-previsite', 'compte-rendu-previsite', 'refus-previsite',
  // 🔴 Arno (11/11/2026, lot 4) — « Valider l'état des lieux de sortie » : sa propre fenêtre de résultat (mails partis, échecs en rouge).
  'valider-sortie-edls']);
/**
 * 🔴 Arno (06/11/2026) — UNE LECTURE N'EST JAMAIS ANNONCÉE « Modification enregistrée » (constaté en production : l'aperçu des mails du préavis
 * affichait un succès alors que rien n'était enregistré). Toute action « apercu-… » et toute requête `simuler: true` sont des lectures. PUR.
 */
export function estUneLecture(action: string, corps: Record<string, unknown>): boolean {
  return action.startsWith('apercu') || corps.simuler === true;
}
/** L'échec s'affiche déjà DANS la fenêtre de confirmation du geste (on y corrige) : seul le succès s'annonce. */
export const ECHEC_DANS_SA_FENETRE: ReadonlySet<string> = new Set(['statut-bien']);
/** L'en-tête par lequel un écran dit « je confirme moi-même » (`propre`), ou « je reprends moi-même une coupure » (`reprise`). */
export const ENTETE_CONFIRMATION = 'x-svav-confirmation';
/**
 * 🔴🔴 (Arno, 17/12/2026) `reprise` : l'écran REPREND lui-même une requête qui n'atteint pas le serveur (même clé, 5 s, 15 s, 30 s…) et le dit par sa
 * ligne « Envoi en attente — il partira automatiquement ». L'hôte garde ses fenêtres (succès vert, refus rouge) mais se TAIT sur une coupure : une fenêtre
 * « La modification n'a pas été enregistrée… vous pouvez réessayer » pendant que l'écran réessaie dirait le contraire de ce qui se passe.
 */
export const VALEUR_CONFIRMATION_REPRISE = 'reprise';
export const ENTETES_CONFIRMATION_REPRISE: Readonly<Record<string, string>> = { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: VALEUR_CONFIRMATION_REPRISE };
/** Une coupure (serveur non atteint : `fetch` jeté, ou 502 / 503 / 504 sans notre JSON) sur une requête que l'écran reprend lui-même : l'hôte se tait. PUR. */
export function coupureRepriseParLEcran(r: { reprise?: true } | null, statut: number | null, json: unknown): boolean {
  if (r === null || r.reprise !== true) return false;
  return statut === null || !reponseVientDuServeur(statut, json);
}

/** Ce qu'on annonce pour une action : le titre du succès et la phrase de l'échec. */
interface Libelle { succes: string; echec: string }
const L = (succes: string, echec: string): Libelle => ({ succes, echec });
const LIBELLES: Record<string, Libelle> = {
  modifier: L('Fiche enregistrée', 'La fiche n’a pas été enregistrée.'),
  ordonner: L('Ordre des cartes enregistré', 'L’ordre des cartes n’a pas été enregistré.'),
  archiver: L('Fiche archivée', 'La fiche n’a pas été archivée.'),
  restaurer: L('Fiche restaurée', 'La fiche n’a pas été restaurée.'),
  supprimer: L('Fiche supprimée', 'La fiche n’a pas été supprimée.'),
  separer: L('Fiches séparées', 'Les fiches n’ont pas été séparées.'),
  creer: L('Fiche créée', 'La fiche n’a pas été créée.'),
  'ajouter-proprietaire': L('Propriétaire ajouté au bien', 'Le propriétaire n’a pas été ajouté au bien.'),
  'remplacer-proprietaire': L('Propriétaire remplacé', 'Le propriétaire n’a pas été remplacé.'),
  'ajouter-occupant': L('Occupant ajouté', 'L’occupant n’a pas été ajouté.'),
  depart: L('Départ enregistré', 'Le départ n’a pas été enregistré.'),
  'numero-mandat': L('N° de mandat enregistré', 'Le n° de mandat n’a pas été enregistré.'),
  'en-gestion': L('« En gestion » enregistré', '« En gestion » n’a pas été enregistré.'),
  'modifier-bien': L('Bien enregistré', 'Le bien n’a pas été enregistré.'),
  'complements-bien': L('Informations du bien enregistrées', 'Les informations du bien n’ont pas été enregistrées.'),
  'ajouter-annexe': L('Annexe ajoutée', 'L’annexe n’a pas été ajoutée.'),
  'rattacher-annexe': L('Annexe rattachée', 'L’annexe n’a pas été rattachée.'),
  'creer-locataire': L('Locataire enregistré', 'Le locataire n’a pas été enregistré.'),
  'ajouter-contact-syndic': L('Contact du syndic enregistré', 'Le contact du syndic n’a pas été enregistré.'),
  reactiver: L('Fiche réactivée dans le portefeuille', 'La réactivation n’a pas été enregistrée.'),
  'sortir-biens': L('Biens sortis du portefeuille', 'La sortie des biens n’a pas été enregistrée.'),
  'sortie-locataires': L('Sortie des locataires enregistrée', 'La sortie des locataires n’a pas été enregistrée.'),
  'corriger-sortie-locataires': L('Sortie corrigée', 'La correction de la sortie n’a pas été enregistrée.'),
  'annuler-sortie-locataires': L('Sortie annulée', 'L’annulation de la sortie n’a pas été enregistrée.'),
  'enregistrer-preavis': L('Préavis enregistré', 'Le préavis n’a pas été enregistré.'),
  'corriger-preavis': L('Préavis corrigé', 'La correction du préavis n’a pas été enregistrée.'),
  'annuler-preavis': L('Préavis annulé', 'L’annulation du préavis n’a pas été enregistrée.'),
  // 🔴 Arno (21/11/2026) — le préavis des N colocataires reçu le même jour, corrigé / annulé en un geste.
  'corriger-preavis-groupe': L('Préavis corrigés', 'La correction des préavis n’a pas été enregistrée.'),
  'annuler-preavis-groupe': L('Préavis annulés', 'L’annulation des préavis n’a pas été enregistrée.'),
  'planifier-edls': L('États des lieux planifiés', 'Les états des lieux n’ont pas été planifiés.'),
  'deplacer-edls': L('État des lieux déplacé', 'L’état des lieux n’a pas été déplacé.'),
  'reattribuer-edls': L('État des lieux réattribué', 'L’état des lieux n’a pas été réattribué.'),
  'etat-des-lieux': L('État des lieux enregistré', 'L’état des lieux n’a pas été enregistré.'),
  'conditions-location': L('Loyer et taux enregistrés', 'Le loyer et le taux n’ont pas été enregistrés.'),
  'conditions-entree': L('Conditions d’entrée enregistrées', 'Les conditions d’entrée n’ont pas été enregistrées.'),
  'creer-dossier-bail': L('Dossier Drive du bail créé', 'Le dossier Drive du bail n’a pas été créé.'),
  'statut-bien': L('Statut du bien enregistré', 'Le statut du bien n’a pas été enregistré.'),
  reglages: L('Réglages des honoraires enregistrés', 'Les réglages des honoraires n’ont pas été enregistrés.'),
  bareme: L('Barème enregistré', 'Le barème n’a pas été enregistré.'),
  'corriger-bareme': L('Barème corrigé', 'La correction du barème n’a pas été enregistrée.'),
  tva: L('Taux de TVA enregistré', 'Le taux de TVA n’a pas été enregistré.'),
  destinataires: L('Destinataires enregistrés', 'Les destinataires n’ont pas été enregistrés.'),
  'modifier-encart': L('Modifications enregistrées', 'Les modifications n’ont pas été enregistrées.'),
  'archivage-delai': L('Délai d’archivage enregistré', 'Le délai d’archivage n’a pas été enregistré.'),
  // Arno (22-23/10/2026) — « Outils de suivi » : le suivi commercial, l'annuaire des apporteurs, la règle de commission.
  'modifier-activite': L('Affaire mise à jour', 'L’affaire n’a pas été mise à jour.'),
  'creer-apporteur': L('Apporteur ajouté à l’annuaire', 'L’apporteur n’a pas été ajouté.'),
  'modifier-apporteur': L('Fiche de l’apporteur enregistrée', 'La fiche de l’apporteur n’a pas été enregistrée.'),
  'rattacher-apporteur': L('Collègue de rattachement enregistré', 'Le collègue de rattachement n’a pas été enregistré.'),
  'bareme-apporteur': L('Nouveau taux de l’apporteur enregistré', 'Le nouveau taux n’a pas été enregistré.'),
  regle: L('Règle de commission enregistrée', 'La règle de commission n’a pas été enregistrée.'),
  retrocession: L('Rétrocession enregistrée', 'La rétrocession n’a pas été enregistrée.'),
  'annuler-retrocession': L('Rétrocession annulée', 'L’annulation de la rétrocession n’a pas été enregistrée.'),
  'enregistrer-activite': L('Suivi commercial enregistré', 'Le suivi commercial n’a pas été enregistré.'),
};

const SUJET: Record<string, string> = { proprietaire: 'Propriétaire', locataire: 'Locataire', bien: 'Bien' };

/** Le libellé d'une action, précisé par sa saisie (détacher / rattacher, sujet d'une sortie, geste Drive). PUR. */
export function libelleAction(action: string, corps: Record<string, unknown>): Libelle {
  if (action === 'detacher-annexe') return corps.detacher === false ? L('Annexe rattachée à son bien', 'L’annexe n’a pas été rattachée.') : L('Annexe détachée', 'L’annexe n’a pas été détachée.');
  if (action === 'sortir') {
    const s = SUJET[String(corps.sujet)] ?? 'Fiche';
    return L(`${s} sorti du portefeuille`, `La sortie du portefeuille n’a pas été enregistrée.`);
  }
  if (action === 'dossier-drive-bien') return corps.geste === 'deplacer' ? L('Dossier Drive déplacé', 'Le dossier Drive n’a pas été déplacé.') : L('Dossier Drive créé', 'Le dossier Drive n’a pas été créé.');
  return LIBELLES[action] ?? L('Modification enregistrée', 'La modification n’a pas été enregistrée.');
}

/**
 * La requête d'écriture à confirmer : son action et sa saisie ; `null` = rien à annoncer. `reprise: true` (🔴 17/12/2026) : l'écran reprend lui-même les
 * coupures — l'hôte annonce le succès et le refus, jamais une coupure. PUR.
 */
export function requeteAConfirmer(url: string, methode: string, corpsBrut: unknown, enTetes: Headers | null): { action: string; corps: Record<string, unknown>; reprise?: true } | null {
  const m = methode.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return null;
  let chemin: string;
  try { chemin = new URL(url, 'http://local').pathname; } catch { return null; }
  if (!ROUTES_CONFIRMEES.some((r) => chemin === r || chemin.startsWith(`${r}/`))) return null;
  if (ROUTES_EXCLUES.some((r) => chemin === r || chemin.startsWith(`${r}/`))) return null;
  if (enTetes?.get(ENTETE_CONFIRMATION) === 'propre') return null;
  let corps: Record<string, unknown> = {};
  if (typeof corpsBrut === 'string') { try { const o = JSON.parse(corpsBrut) as unknown; if (o !== null && typeof o === 'object' && !Array.isArray(o)) corps = o as Record<string, unknown>; } catch { /* corps non JSON */ } }
  const action = typeof corps.action === 'string' ? corps.action : '';
  if (ACTIONS_SANS_ANNONCE.has(action) || estUneLecture(action, corps)) return null;
  // 🔴 (Arno, 05/12/2026) les gestes du suivi « Compléments propriétaires » s'annoncent « Modification enregistrée » (leur « modifier » n'est pas celui d'une fiche)
  return { action: sansVoirLaFiche(url) ? `complement:${action}` : action, corps, ...(enTetes?.get(ENTETE_CONFIRMATION) === VALEUR_CONFIRMATION_REPRISE ? { reprise: true as const } : {}) };
}

/** 🔴 (Arno, 05/12/2026) les routes du suivi « Compléments propriétaires » : leurs gestes s'annoncent « Modification enregistrée ». PUR. */
export const ROUTES_SANS_VOIR_LA_FICHE = ['/api/admin/location/complement'] as const;
export function sansVoirLaFiche(url: string): boolean {
  let chemin: string;
  try { chemin = new URL(url, 'http://local').pathname; } catch { return false; }
  return ROUTES_SANS_VOIR_LA_FICHE.some((r) => chemin === r || chemin.startsWith(`${r}/`));
}

export type Annonce =
  | { sorte: 'succes'; titre: string; lignes: [string, string][]; notes: string[] }
  | { sorte: 'erreur'; titre: string; echec: ExplicationEchec };

/**
 * L'ANNONCE d'une réponse : succès (« etat: ok », ou une réponse 2xx sans état) avec les remarques non bloquantes (mail non
 * parti, dossier Drive non fait) ; sinon l'échec expliqué. `null` : rien à dire (échec montré dans la fenêtre du geste). PUR.
 */
export function annonceDeLaReponse(o: { action: string; corps: Record<string, unknown>; statut: number | null; json: unknown; fiche: string | null }): Annonce | null {
  const lib = libelleAction(o.action, o.corps);
  const j = (o.json !== null && typeof o.json === 'object' ? o.json : {}) as { etat?: string; motif?: string; message?: string; erreur?: string;
    mail?: { envoye?: boolean; ignore?: boolean; motif?: string | null }; drive?: { ok?: boolean; motif?: string | null } };
  const reussi = o.statut !== null && o.statut >= 200 && o.statut < 300 && (j.etat === undefined || j.etat === 'ok');
  if (reussi) {
    const notes: string[] = [];
    if (j.mail && j.mail.envoye === false && j.mail.ignore !== true) notes.push(`Enregistré, mais le mail de confirmation n’est pas parti${j.mail.motif ? ` : ${j.mail.motif}` : ''}.`);
    if (j.drive && j.drive.ok === false) notes.push(`Enregistré, mais le dossier Drive n’a pas été fait${j.drive.motif ? ` : ${j.drive.motif}` : ''}.`);
    return { sorte: 'succes', titre: lib.succes, lignes: o.fiche ? [['Fiche', o.fiche]] : [], notes };
  }
  if (ECHEC_DANS_SA_FENETRE.has(o.action)) return null;
  /* 🔴 Arno (30/11/2026, 14h55) — « la ligne du Suivi porte d'autres honoraires » n'est pas un échec : c'est la QUESTION « ancienne →
     nouvelle » que l'écran pose lui-même (une seule fenêtre, une seule confirmation) ; rien n'a été écrit. Le succès, lui, s'annonce. */
  if (Array.isArray((o.json as { ecartsSuivi?: unknown } | null)?.ecartsSuivi) && ((o.json as { ecartsSuivi: unknown[] }).ecartsSuivi.length > 0)) return null;
  const cause: CauseEchec = causeDeLaReponse({ statut: o.statut, etat: j.etat, erreur: j.erreur });
  const motif = j.motif ?? j.message ?? (j.etat === 'inconnu' ? 'Cette fiche n’existe plus.' : null);
  return { sorte: 'erreur', titre: lib.echec.replace(/\.$/, ''), echec: explicationEchecDe(lib.echec, 'le bouton', cause, motif) };
}
