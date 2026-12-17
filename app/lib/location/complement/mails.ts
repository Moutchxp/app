/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — LES MAILS (Arno, 05/12/2026 ; docs/COMPLEMENT_PROPRIETAIRE.md § 7). MODULE PUR. ═════════════════════════════
 *
 * Au propriétaire : l'adresse du bien, la LISTE DES RUBRIQUES à compléter (aucune valeur déjà connue, aucun commentaire interne), le
 * bouton vers la page sécurisée, le message personnel facultatif, « Ne plus recevoir ces rappels ». Ton professionnel et bienveillant.
 * La COPIE au collaborateur : rendu identique, lien DÉSACTIVÉ, bandeau « Copie pour contrôle — lien désactivé ».
 * L'accusé de réception au propriétaire ; la notification au collaborateur (gestion@ en copie, sauf pour une réponse : `destinatairesNotification`).
 */
import { adresseEtBien } from './identificationBien';
import { descripteur, estRetiree, groupesRubriques, TITRE_IDENTITE_INTERNE } from './catalogue';
import type { Famille } from '../bienComplet';
import { echapper, salutation } from './style';
import { boutonMailPleineLargeur } from '../../email/boutonMail';

const ROUGE = '#a30402';
const POLICE = 'font-family:Arial,Helvetica,sans-serif';
export const BANDEAU_COPIE = 'Copie pour contrôle — lien désactivé';

/** Les rubriques d'une demande, lisibles (« Vos coordonnées : téléphone, adresse de résidence principale »). PUR. */
export function lignesRubriques(cles: readonly string[], titreIdentite = 'Vos coordonnées', famille: Famille | null = null): string[] {
  // 🔴 (Arno, 05/12/2026) chaque annexe est une ligne à part (« Annexe — Parking : étage, n° de place ») ; le bien principal : UNE ligne, « Logement loué »…
  // 🔴🔴 (Arno, 14/12/2026) le décompte de charges : SA ligne, qui nomme le DOCUMENT à joindre (« un espace pour télécharger le document »)
  // 🔴🔴 (Arno, 15/12/2026) plus d'« exercice concerné » (rubrique retirée, même pour une demande d'avant) ; la date de clôture, seulement si elle est demandée
  return groupesRubriques(cles.filter((c) => !estRetiree(c)), { famille }).map((g) => `${g.bloc === 'identite' ? titreIdentite : g.titre} : ${g.bloc === 'decompte'
    ? ligneMailDecompte(g.champs.some((d) => d.cle === 'decompteCloture'))
    : g.champs.map((d) => minuscule(d.libelle)).join(', ')}`);
}
/**
 * 🔴🔴 (Arno, 14/12/2026) la ligne du mail pour le bloc « Demande de décompte de charges annuelle » (le document d'abord). 🔴🔴 (Arno, 15/12/2026) « remplacer
 * "l'exercice concerné" par "la date de clôture des comptes de la copropriété" seulement si on ne l'a pas ». PUR.
 */
export const ligneMailDecompte = (avecCloture: boolean): string => `le décompte de charges validé en assemblée générale (le document, à joindre)${avecCloture
  ? ', la date de clôture des comptes de la copropriété' : ''} et la date de cette AGO`;
export const LIGNE_MAIL_DECOMPTE = ligneMailDecompte(true);
/** Une rubrique dans le mail en TEXTE : « ORDINAIRE » en majuscules, faute de couleur. PUR. */
const rubriqueTexte = (r: string): string => r.replace(/ordinaire/g, 'ORDINAIRE');
/** Une rubrique dans le mail HTML : « ordinaire » en ROUGE. PUR. */
const rubriqueHtml = (r: string): string => echapper(r).replace(/ordinaire/g, `<span style="color:${ROUGE};font-weight:bold">ordinaire</span>`);
const minuscule = (s: string): string => (/^[A-ZÀ-Ý][a-zà-ÿ]/.test(s) && !/^(DPE|PNO)/.test(s) ? s[0]!.toLocaleLowerCase('fr') + s.slice(1) : s);

export interface DonneesMailDemande {
  prenom: string | null; nom: string; civilite?: string | null;
  adresse: string | null;
  cles: readonly string[];
  /** Le lien de la page sécurisée et celui de l'arrêt ; `null` dans la COPIE (lien désactivé). */
  lien: string | null; lienArret: string | null;
  messagePerso: string | null;
  /** 0 : le premier envoi ; n : la n-ième relance. */
  relance: number;
  /** 🔴 (Arno, 05/12/2026) la demande a DÉJÀ reçu une réponse du propriétaire : le rappel le remercie et ne liste que ce qui manque encore */
  apresReponse?: boolean;
  /** 🔴 (Arno, 05/12/2026) la famille du bien : l'intitulé de son encart (« Logement loué », « Local loué », « Parking loué ») */
  famille?: Famille | null;
  copieControle?: boolean;
  /** 🔴🔴 (Arno, 15/12/2026, après-midi) le bien identifié (type, étage, lot, porte, annexes, locataire en place — seulement ce qui est connu) */
  bien?: string | null;
}

export function objetDemande(d: Pick<DonneesMailDemande, 'adresse' | 'relance' | 'copieControle'>): string {
  const base = d.adresse !== null ? `Votre bien ${d.adresse} : quelques informations à compléter` : 'Votre dossier : quelques informations à compléter';
  return `${d.copieControle ? '[Copie pour contrôle] ' : ''}${d.relance > 0 ? 'Rappel — ' : ''}${base}`;
}

/** Les paragraphes du mail (le même texte pour la version texte et la version HTML). PUR. */
export function paragraphesDemande(d: DonneesMailDemande): { avant: string[]; rubriques: string[]; apres: string[] } {
  // 🔴🔴 (Arno, 05/12/2026) un rappel APRÈS une réponse : la phrase propre, suivie de la seule liste de ce qui manque encore ; « resté sans réponse »
  //    reste réservé aux demandes sans aucune réponse
  if (d.relance > 0 && d.apresReponse === true) {
    return { avant: [salutation(d), PHRASE_RAPPEL_APRES_REPONSE], rubriques: lignesRubriques(d.cles, undefined, d.famille ?? null), apres: apresDemande(d) };
  }
  const avant = [
    salutation(d),
    ...(d.relance > 0 ? [PHRASE_RAPPEL_SANS_REPONSE] : []),
    d.adresse !== null
      ? `Afin de disposer d’un dossier complet et de gérer au mieux le bien situé ${adresseEtBien(d.adresse, d.bien)} que vous nous avez confié, nous aurions besoin de quelques informations complémentaires :`
      : 'Afin de disposer d’un dossier complet et de vous accompagner au mieux, nous aurions besoin de quelques informations complémentaires :',
  ];
  return { avant, rubriques: lignesRubriques(d.cles, undefined, d.famille ?? null), apres: apresDemande(d) };
}
export const PHRASE_RAPPEL_SANS_REPONSE = 'Nous nous permettons de revenir vers vous au sujet de notre précédent message, resté sans réponse à ce jour.';
export const PHRASE_RAPPEL_APRES_REPONSE = 'Merci pour les informations que vous nous avez déjà transmises. Pour finaliser votre dossier, il nous manque encore les éléments suivants :';
function apresDemande(d: DonneesMailDemande): string[] {
  return [
    // 🔴 (Arno, 05/12/2026) la phrase exacte ; la page du propriétaire a son propre texte incitatif (TEXTE_INCITATIF)
    'Vous pouvez les renseigner en quelques instants sur notre page sécurisée, en cliquant sur le bouton ci-dessous.',
    ...(d.messagePerso !== null && d.messagePerso.trim() !== '' ? [d.messagePerso.trim()] : []),
    'Nous restons à votre disposition pour toute question.',
    'Bien cordialement,',
  ];
}

const MOT_BOUTON = 'Compléter mon dossier';

export function texteDemande(d: DonneesMailDemande): string {
  const p = paragraphesDemande(d);
  return [
    ...(d.copieControle ? [`*** ${BANDEAU_COPIE} ***`, ''] : []),
    ...p.avant.flatMap((x) => [x, '']).slice(0, -1),
    ...p.rubriques.map((r) => `  – ${rubriqueTexte(r)}`), '',
    p.apres[0]!, '',
    `${MOT_BOUTON} : ${d.lien ?? '[lien désactivé dans cette copie]'}`, '',
    ...p.apres.slice(1).flatMap((x) => [x, '']),
    'Service Gestion — CRITERIMMO', '',
    '—',
    // 🔴🔴 (Arno, 17/12/2026) « il ne faudrait pas de durée limite de vie du lien » : le mail ne mentionne AUCUNE durée (CE QU'IL Y AVAIT : « Il reste valable 30 jours. »)
    `Ce lien est personnel : merci de ne pas le transférer. Ne plus recevoir ces rappels : ${d.lienArret ?? '[lien désactivé dans cette copie]'}`,
  ].join('\n');
}

const para = (t: string): string => `<p style="margin:0 0 12px;${POLICE};font-size:15px;line-height:1.5;color:#1a1f26">${echapper(t).replace(/\n/g, '<br>')}</p>`;

/**
 * 🔴🔴 (Arno, 05/12/2026) LE BOUTON DE TOUS LES MAILS DU MODULE (demande, rappels, copie de contrôle, notification au collaborateur et à gestion@) : toute la largeur utile sur téléphone (marges du mail), 480 px au plus sur ordinateur ; un TABLEAU (les
 * messageries ignorent le CSS moderne) ; le fond en attribut ET en style (Gmail en mode sombre garde le rouge et le texte blanc). La copie : grisé.
 */
export function boutonMail(lien: string | null, mot: string): string {
  return boutonMailPleineLargeur(lien, mot); // 🔴 (06/12/2026) le gabarit, déplacé dans `email/boutonMail.ts` pour servir aussi aux mails des tâches
}

export function htmlDemande(d: DonneesMailDemande, signatureHtml: string): string {
  const p = paragraphesDemande(d);
  const bandeau = d.copieControle
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px"><tr><td style="padding:10px 14px;border:2px dashed ${ROUGE};border-radius:8px;${POLICE};font-size:14px;font-weight:bold;color:${ROUGE};background:#fff4f4" data-bandeau-copie="">${echapper(BANDEAU_COPIE)}</td></tr></table>` : '';
  const bouton = boutonMail(d.lien, MOT_BOUTON);
  const arret = d.lienArret !== null ? `<a href="${echapper(d.lienArret)}" style="color:#5c6573">Ne plus recevoir ces rappels</a>` : '<span>Ne plus recevoir ces rappels (lien désactivé)</span>';
  return `<div style="${POLICE};color:#1a1f26">${bandeau}`
    + p.avant.map(para).join('')
    + `<ul style="margin:0 0 14px;padding-left:22px;${POLICE};font-size:15px;line-height:1.6;color:#1a1f26">${p.rubriques.map((r) => `<li>${rubriqueHtml(r)}</li>`).join('')}</ul>`
    + para(p.apres[0]!)
    + bouton
    + p.apres.slice(1).map(para).join('')
    + (signatureHtml.trim() !== '' ? `<div>${signatureHtml}</div>` : para('Service Gestion — CRITERIMMO'))
    + `<p style="margin:22px 0 0;${POLICE};font-size:12px;line-height:1.5;color:#5c6573">Ce lien est personnel : merci de ne pas le transférer. ${arret}</p>`
    + '</div>';
}

/* ══ L'ACCUSÉ DE RÉCEPTION (au propriétaire) — sans aucune valeur ══════════════════════════════════════════════════════════════════════════ */

export function mailAccuse(d: { prenom: string | null; nom: string; civilite?: string | null; adresse: string | null; bien?: string | null }, signatureHtml: string): { objet: string; texte: string; html: string } {
  const lignes = [
    salutation(d),
    d.adresse !== null ? `Nous avons bien reçu les informations que vous nous avez transmises pour le bien situé ${adresseEtBien(d.adresse, d.bien)}. Merci pour votre retour.`
      : 'Nous avons bien reçu les informations que vous nous avez transmises. Merci pour votre retour.',
    'Votre gestionnaire les reprend dans votre dossier et reviendra vers vous si besoin.',
    'Nous restons à votre disposition pour toute question.',
    'Bien cordialement,',
  ];
  return {
    objet: d.adresse !== null ? `Votre bien ${d.adresse} : informations bien reçues` : 'Vos informations ont bien été reçues',
    texte: [...lignes.flatMap((x) => [x, '']), 'Service Gestion — CRITERIMMO'].join('\n'),
    html: `<div style="${POLICE};color:#1a1f26">${lignes.map(para).join('')}${signatureHtml.trim() !== '' ? `<div>${signatureHtml}</div>` : para('Service Gestion — CRITERIMMO')}</div>`,
  };
}

/* ══ LA NOTIFICATION AU COLLABORATEUR (gestion@ en copie, sauf pour une réponse) ════════════════════════════════════════════════════════════ */

export interface DonneesNotification {
  sorte: 'complete' | 'partielle' | 'arret' | 'erreur_mail' | 'refusee';
  proprietaire: string; adresse: string | null;
  recus: readonly string[];
  /** les champs encore manquants (après recopiage) */
  manquants: readonly string[];
  /** valeurs du propriétaire non recopiées (le champ a été rempli entre-temps, ou l'adresse est introuvable) */
  proposes: readonly string[];
  commentaire: boolean;
  lienSuivi: string;
  motif?: string | null;
}

/**
 * 🔴🔴 (Arno, 14/12/2026) « RETIRER la copie gestion@ de la notification envoyée au collaborateur ; la boîte générale ne reçoit plus que le
 * récapitulatif. » — les notifications d'une RÉPONSE du propriétaire (complète, partielle) : la boîte générale en reçoit le récapitulatif
 * (`recapitulatifRepo`), donc plus de copie. Les autres (rappels refusés, réponse non reprise, mail en erreur) n'ont pas de récapitulatif : leur
 * copie à gestion@ reste.
 */
export const NOTIFICATIONS_AVEC_RECAPITULATIF: ReadonlySet<DonneesNotification['sorte']> = new Set<DonneesNotification['sorte']>(['complete', 'partielle']);

/**
 * Les destinataires d'une notification : le collaborateur qui a créé la demande (à défaut, gestion@) ; gestion@ en COPIE, sauf pour une réponse
 * (le récapitulatif lui parvient) ou quand il est déjà le destinataire. PUR.
 */
export function destinatairesNotification(sorte: DonneesNotification['sorte'], creePar: string | null, gestion: string): { a: string[]; cc: string[] } {
  const a = creePar !== null && creePar.includes('@') ? [creePar] : [gestion];
  return { a, cc: NOTIFICATIONS_AVEC_RECAPITULATIF.has(sorte) || a[0] === gestion ? [] : [gestion] };
}

/**
 * 🔴🔴 (Arno, 14/12/2026) « Demande sans créateur connu : quand un récapitulatif part à gestion@, NE PAS envoyer en plus la notification à gestion@ (pas
 * de doublon). Sans récapitulatif, la notification part à gestion@ comme aujourd'hui. » — vrai pour la notification d'une RÉPONSE qui irait à gestion@
 * elle-même : le récapitulatif la remplace, s'il part. PUR.
 */
export function notificationRemplaceeParRecapitulatif(sorte: DonneesNotification['sorte'], creePar: string | null, gestion: string): boolean {
  return NOTIFICATIONS_AVEC_RECAPITULATIF.has(sorte) && destinatairesNotification(sorte, creePar, gestion).a[0] === gestion;
}

/** Le mot du bouton de la notification au collaborateur. */
export const MOT_BOUTON_SUIVI = 'Voir la demande dans le suivi';

export function mailNotification(d: DonneesNotification): { objet: string; texte: string; html: string } {
  const bien = d.adresse !== null ? ` — ${d.adresse}` : '';
  const objet = d.sorte === 'complete' ? `Compléments reçus (retour complet) : ${d.proprietaire}${bien}`
    : d.sorte === 'partielle' ? `Compléments reçus (retour partiel) : ${d.proprietaire}${bien}`
      : d.sorte === 'arret' ? `Rappels refusés par le propriétaire : ${d.proprietaire}${bien}`
        : d.sorte === 'refusee' ? `Réponse du propriétaire non reprise : ${d.proprietaire}${bien}`
          : `Demande de compléments : mail en erreur pour ${d.proprietaire}${bien}`;
  const libelles = (cles: readonly string[]): string => cles.map((c) => (c === 'commentaire' ? 'commentaire' : minuscule(descripteur(c)?.libelle ?? c))).join(', ');
  const lignes = [
    d.sorte === 'complete' ? `${d.proprietaire} a répondu à la demande de compléments : tout ce qui était demandé est maintenant rempli.`
      : d.sorte === 'partielle' ? `${d.proprietaire} a répondu à la demande de compléments, mais il manque encore des informations. Les relances sont arrêtées : décidez depuis le suivi s’il faut relancer.`
        : d.sorte === 'arret' ? `${d.proprietaire} a confirmé l’arrêt des rappels (« Ne plus recevoir ces rappels »). Plus aucune relance ne lui sera envoyée pour cette demande ; son lien reste valable tant qu’il n’a pas envoyé ses informations.`
          : d.sorte === 'refusee' ? `${d.proprietaire} a envoyé une réponse, mais elle n’a pas passé le contrôle interne : rien n’a été recopié dans la fiche. Reprenez contact avec lui (la demande reste ouverte).`
            : `Le mail de la demande de compléments n’a pas pu partir (${d.motif ?? 'adresse rejetée'}). Les relances sont arrêtées.`,
    ...(d.recus.length > 0 ? [`Reçu : ${libelles(d.recus)}.`] : []),
    ...(d.commentaire ? ['Le propriétaire a laissé un commentaire : il est ajouté à la suite du commentaire du bien.'] : []),
    ...(d.proposes.length > 0 ? [`À vérifier (valeur proposée par le propriétaire, non recopiée) : ${libelles(d.proposes)}.`] : []),
    ...(d.manquants.length > 0 ? [`Encore manquant : ${libelles(d.manquants)}.`] : []),
    `Voir la demande dans le suivi : ${d.lienSuivi}`,
  ];
  return {
    objet,
    texte: lignes.join('\n\n'),
    html: `<div style="${POLICE};color:#1a1f26">${lignes.slice(0, -1).map(para).join('')}${boutonMail(d.lienSuivi, MOT_BOUTON_SUIVI)}</div>`, // 🔴 (Arno, 05/12/2026) le gabarit commun : pleine largeur sur téléphone
  };
}

/** Le titre interne du bloc d'identité (modale, suivi). */
export const TITRE_IDENTITE = TITRE_IDENTITE_INTERNE;
