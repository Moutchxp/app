import { categorieDesEcheances, joursAvant, type StatutSuivi } from './moteurSuivi';

/**
 * ══ 🔴🔴 LA BIBLIOTHÈQUE DE MAILS DES SUIVIS ANNUELS DE JUSTIFICATIF (Arno, 01/12/2026, 21h28) — UNE structure, des textes PAR NATURE. PUR. ══════════════
 * « Adapte tous les mails de relance et autres pour chaque nature des 3 suivis. On ne fait pas les mêmes relances pour obtenir une taxe foncière que pour
 * obtenir un justificatif d'assurance. » La structure est celle des Entretiens : réserves « Demande initiale », « Rappels », « Urgence » (« Relance » pour la
 * taxe foncière), « Suite à un appel », puis « Remerciement » et « Information » après « Justificatif reçu ». Les objets portent le nom du suivi. La formule
 * d'appel et la signature sont celles de nos autres mails (ajoutées par la fenêtre d'écriture) : un modèle donne l'objet et le corps. Aucun article de loi.
 *   · les clés : `demande`, `rappel`, `relance`, `depasse`, `depasse_2`, `depasse_n`, `appel_echange`, `appel_message` ; préfixe `p_` quand le destinataire est
 *     le PROPRIÉTAIRE (Assurance PNO, Taxe foncière) — la contrainte de la 537 ;
 *   · « Demande initiale » et « Suite à un appel » : proposées dans TOUTES les catégories (🔴 Arno, 21h48 : « L'envoi manuel du modèle de demande reste
 *     possible à tout moment depuis la ligne ») ; « Rappels » : Alerte et À venir ; « Urgence » / « Relance » : Dépassé seulement.
 */
export type CleSuiviAnnuel = 'assurance_locataire' | 'assurance_pno' | 'taxe_fonciere';
export type BaseModeleSuivi = 'demande' | 'rappel' | 'relance' | 'depasse' | 'depasse_2' | 'depasse_n' | 'appel_echange' | 'appel_message';
export type CleModeleSuivi = BaseModeleSuivi | `p_${BaseModeleSuivi}`;
export type ReserveSuivi = 'demande' | 'rappel' | 'urgence' | 'appel';
export type DestinataireSuivi = 'locataire' | 'proprietaire';

export const BASES_PAR_RESERVE: Readonly<Record<ReserveSuivi, readonly BaseModeleSuivi[]>> = {
  demande: ['demande'], rappel: ['rappel', 'relance'], urgence: ['depasse', 'depasse_2', 'depasse_n'], appel: ['appel_echange', 'appel_message'],
};
/** Les réserves proposées pour une catégorie (« Demande initiale » et « Suite à un appel » partout). PUR. */
export function reservesDeCategorie(c: StatutSuivi): ReserveSuivi[] {
  return ['demande', ...(c === 'depasse' ? ['urgence' as const] : c === 'alerte' || c === 'a_venir' ? ['rappel' as const] : []), 'appel'];
}

/** Ce qu'un modèle lit de la ligne : le bien, l'échéance (la date anniversaire de l'année concernée), le jour, le rang de la relance. */
export interface DonneesModeleSuivi { logement: string; echeance: string | null; aujourdhui: string; rang?: number }
/** Ce que lisent « Remerciement » et « Information » : l'échéance couverte et la prochaine. */
export interface DonneesPrevenirSuivi { logement: string; echeance: string | null; prochaine: string }

interface TextesSuivi {
  /** le titre de la réserve « Urgence » (« Relance » pour la taxe foncière) */
  titreUrgence: string;
  libelles: Record<BaseModeleSuivi, string>;
  texte: (b: BaseModeleSuivi, d: DonneesModeleSuivi) => { objet: string; texte: string };
  remerciement: (d: DonneesPrevenirSuivi) => { objet: string; texte: string };
  /** l'information au propriétaire (Assurance locataire seulement) ; absente : pas d'information */
  information?: (d: DonneesPrevenirSuivi) => { objet: string; texte: string };
}

const fr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const retard = (d: DonneesModeleSuivi): number => (d.echeance === null ? 0 : Math.max(0, -joursAvant(d.echeance, d.aujourdhui)));
const jours = (n: number): string => `${n} jour${n > 1 ? 's' : ''}`;
const paragraphes = (...p: (string | false | null | undefined)[]): string => p.filter((x): x is string => typeof x === 'string' && x !== '').join('\n\n');

// ── ASSURANCE LOCATAIRE : ton courtois et ferme ; l'obligation, les risques, la date anniversaire, l'attestation en réponse ──────────────────────────────
const AL: TextesSuivi = {
  titreUrgence: 'Urgence — date dépassée',
  libelles: {
    demande: 'Demande d’attestation d’assurance habitation',
    rappel: 'Rappel — attestation d’assurance habitation',
    relance: 'Relance — attestation à transmettre',
    depasse: 'Attestation non reçue — urgence',
    depasse_2: '2e relance — attestation non reçue',
    depasse_n: 'Relance n°… — attestation toujours non reçue',
    appel_echange: 'Suite à appel — échange',
    appel_message: 'Suite à appel — message laissé',
  },
  texte: (b, d) => {
    const a = d.logement; const date = d.echeance === null ? null : fr(d.echeance); const n = retard(d);
    const mention = d.echeance === null ? '' : joursAvant(d.echeance, d.aujourdhui) < 0 ? `, dont la date anniversaire est dépassée depuis le ${date}` : `, à transmettre avant le ${date}`;
    switch (b) {
      case 'demande': return { objet: `Assurance habitation — attestation annuelle à nous transmettre — ${a}`, texte: paragraphes(
        `Dans le cadre de la gestion de votre logement situé ${a}, nous assurons chaque année le suivi des attestations d’assurance habitation de nos locataires.`,
        'En tant que locataire, vous avez l’obligation d’être assuré pour les risques locatifs pendant toute la durée de votre bail, et de nous en justifier chaque année.',
        `Nous vous remercions de bien vouloir nous transmettre, en réponse à ce mail, votre attestation d’assurance habitation en cours de validité${date !== null ? `, avant le ${date}` : ''}.`,
        'Sans assurance, vous resteriez personnellement responsable des dommages causés au logement, à l’immeuble ou à vos voisins en cas de sinistre (dégât des eaux, incendie…), sans aucune prise en charge.',
        'Nous vous remercions par avance et restons à votre disposition pour tout complément d’information.') };
      case 'rappel': return { objet: `Rappel — attestation d’assurance habitation avant le ${date ?? '[date à compléter]'} — ${a}`, texte: paragraphes(
        `Votre assurance habitation pour le logement situé ${a} arrive à sa date anniversaire le ${date ?? '[date à compléter]'}.`,
        'Comme chaque année, nous vous remercions de nous transmettre, en réponse à ce mail, l’attestation d’assurance habitation qui couvre la nouvelle période.',
        'Pour rappel, être assuré pour les risques locatifs est une obligation du locataire pendant toute la durée du bail. En cas de sinistre sans assurance, les dommages causés au logement, à l’immeuble ou à vos voisins resteraient à votre charge.',
        'Nous vous remercions par avance de votre retour.') };
      case 'relance': return { objet: `Relance — attestation d’assurance habitation à transmettre avant le ${date ?? '[date à compléter]'} — ${a}`, texte: paragraphes(
        `Sauf erreur de notre part, nous n’avons pas encore reçu votre attestation d’assurance habitation pour le logement situé ${a}, dont la date anniversaire est le ${date ?? '[date à compléter]'}.`,
        'Nous vous remercions de nous l’adresser en réponse à ce mail dans les meilleurs délais.',
        'Nous vous rappelons que l’assurance des risques locatifs est obligatoire pendant toute la durée du bail : sans elle, vous seriez personnellement responsable des dommages en cas de sinistre.',
        'Si vous nous l’avez déjà envoyée, merci de ne pas tenir compte de ce message.') };
      case 'depasse': return { objet: `URGENT — attestation d’assurance habitation non reçue depuis le ${date ?? '[date à compléter]'} — ${a}`, texte: paragraphes(
        `La date anniversaire de votre assurance habitation pour le logement situé ${a} est dépassée depuis le ${date ?? '[date à compléter]'}, et nous n’avons pas reçu votre nouvelle attestation.`,
        'Nous vous demandons de nous la transmettre sans délai, en réponse à ce mail.',
        'Sans assurance en cours de validité, vous êtes personnellement responsable des dommages causés au logement, à l’immeuble ou à des tiers en cas de sinistre (dégât des eaux, incendie, explosion), sans aucune prise en charge. Le défaut d’assurance est aussi un manquement à vos obligations de locataire.',
        'Si votre contrat est en cours de renouvellement, merci de nous le préciser par retour de mail.') };
      case 'depasse_2': return { objet: `2e RELANCE — attestation d’assurance habitation non reçue — ${a}`, texte: paragraphes(
        `Malgré notre précédent message, nous n’avons toujours pas reçu votre attestation d’assurance habitation pour le logement situé ${a} (date anniversaire dépassée depuis le ${date ?? '[date à compléter]'}, soit ${jours(n)}).`,
        'Nous vous demandons de nous la transmettre sous huit jours, en réponse à ce mail.',
        'Nous vous rappelons qu’en cas de sinistre sans assurance, l’ensemble des dommages resterait à votre charge, et que l’assurance des risques locatifs est une obligation du bail.',
        'Nous restons à votre disposition si vous rencontrez une difficulté.') };
      case 'depasse_n': return { objet: `Relance n°${d.rang ?? 3} — attestation d’assurance habitation toujours non reçue — ${a}`, texte: paragraphes(
        `Nous revenons vers vous une nouvelle fois : votre attestation d’assurance habitation pour le logement situé ${a} ne nous est toujours pas parvenue (date anniversaire dépassée depuis le ${date ?? '[date à compléter]'}, soit ${jours(n)}).`,
        'Cette situation vous expose personnellement en cas de sinistre et ne peut pas se prolonger. Nous vous demandons de nous transmettre l’attestation en réponse à ce mail, dès sa réception.',
        'Sans retour de votre part, nous vous contacterons par téléphone et en informerons le propriétaire du logement.') };
      case 'appel_echange': return { objet: `Suite à notre échange téléphonique — attestation d’assurance habitation — ${a}`, texte: paragraphes(
        'Je fais suite à notre échange téléphonique de ce jour et vous remercie pour votre disponibilité.',
        `Comme convenu, je vous adresse ce mail afin que vous puissiez nous transmettre facilement, en simple réponse, votre attestation d’assurance habitation pour le logement situé ${a}${mention}.`,
        'Pour rappel, l’assurance des risques locatifs est obligatoire pendant toute la durée du bail, et elle vous protège en cas de sinistre.',
        'Nous restons à votre disposition pour tout complément d’information.') };
      case 'appel_message': return { objet: `Attestation d’assurance habitation — suite à notre appel, ${a}`, texte: paragraphes(
        'Nous avons tenté de vous joindre ce jour par téléphone, sans succès, et vous avons laissé un message.',
        `Notre appel concernait votre attestation d’assurance habitation pour le logement situé ${a}${mention}.`,
        'Nous vous remercions de nous la transmettre en réponse à ce mail. Être assuré pour les risques locatifs est une obligation du locataire, et vous protège en cas de sinistre.',
        'Nous restons à votre disposition pour tout complément d’information, par retour de mail ou par téléphone.') };
    }
  },
  remerciement: (d) => ({ objet: `Assurance habitation — attestation bien reçue, ${d.logement}`, texte: paragraphes(
    `Nous vous confirmons la bonne réception de votre attestation d’assurance habitation pour le logement situé ${d.logement}${d.echeance !== null ? ` (échéance du ${fr(d.echeance)})` : ''}.`,
    `Nous vous remercions pour votre envoi. Nous reviendrons vers vous à la prochaine date anniversaire, le ${d.prochaine !== '' ? fr(d.prochaine) : '[date à compléter]'}.`,
    'Nous restons à votre disposition pour tout complément d’information.') }),
  information: (d) => ({ objet: `Votre bien ${d.logement} — attestation d’assurance du locataire reçue`, texte: paragraphes(
    `Nous vous informons que nous avons reçu l’attestation d’assurance habitation de votre locataire pour le bien situé ${d.logement}${d.echeance !== null ? ` (échéance du ${fr(d.echeance)})` : ''}.`,
    `Elle est conservée dans le dossier de votre bien. Le prochain suivi aura lieu à la date anniversaire, le ${d.prochaine !== '' ? fr(d.prochaine) : '[date à compléter]'}.`,
    'Nous restons à votre disposition pour tout complément d’information.') }),
};

// ── ASSURANCE PNO : au PROPRIÉTAIRE, ton courtois et ferme ; l'obligation (bien en copropriété) et la protection, les risques, la date anniversaire ───────
const PNO: TextesSuivi = {
  titreUrgence: 'Urgence — date dépassée',
  libelles: {
    demande: 'Demande d’attestation d’assurance PNO',
    rappel: 'Rappel — attestation d’assurance PNO',
    relance: 'Relance — attestation PNO à transmettre',
    depasse: 'Attestation PNO non reçue — urgence',
    depasse_2: '2e relance — attestation PNO non reçue',
    depasse_n: 'Relance n°… — attestation PNO toujours non reçue',
    appel_echange: 'Suite à appel — échange',
    appel_message: 'Suite à appel — message laissé',
  },
  texte: (b, d) => {
    const a = d.logement; const date = d.echeance === null ? null : fr(d.echeance); const n = retard(d); const dd = date ?? '[date à compléter]';
    const mention = d.echeance === null ? '' : joursAvant(d.echeance, d.aujourdhui) < 0 ? `, dont la date anniversaire est dépassée depuis le ${date}` : `, à transmettre avant le ${date}`;
    const risque = 'Sans assurance PNO, en cas de sinistre (dégât des eaux ou incendie ayant son origine dans votre bien, dommages lorsque le bien est vacant…), votre responsabilité de propriétaire et les dommages qui ne relèvent ni de l’assurance de votre locataire ni de celle de la copropriété resteraient à votre charge.';
    switch (b) {
      case 'demande': return { objet: `Assurance PNO — attestation annuelle à nous transmettre — ${a}`, texte: paragraphes(
        `Dans le cadre de la gestion de votre bien situé ${a}, nous assurons chaque année le suivi de l’assurance propriétaire non occupant (PNO).`,
        'Cette assurance est une obligation pour le propriétaire d’un bien en copropriété, et une protection indispensable dans tous les cas : elle couvre votre responsabilité de propriétaire, que le bien soit loué ou vacant.',
        `Nous vous remercions de bien vouloir nous transmettre, en réponse à ce mail, votre attestation d’assurance PNO en cours de validité${date !== null ? `, avant le ${date}` : ''}, afin que nous la conservions dans le dossier de votre bien.`,
        risque,
        'Nous vous remercions par avance et restons à votre disposition pour tout complément d’information.') };
      case 'rappel': return { objet: `Rappel — attestation d’assurance PNO avant le ${dd} — ${a}`, texte: paragraphes(
        `Votre assurance propriétaire non occupant (PNO) pour le bien situé ${a} arrive à sa date anniversaire le ${dd}.`,
        'Comme chaque année, nous vous remercions de nous transmettre, en réponse à ce mail, l’attestation qui couvre la nouvelle période, pour le dossier de votre bien.',
        risque,
        'Nous vous remercions par avance de votre retour.') };
      case 'relance': return { objet: `Relance — attestation d’assurance PNO à transmettre avant le ${dd} — ${a}`, texte: paragraphes(
        `Sauf erreur de notre part, nous n’avons pas encore reçu votre attestation d’assurance PNO pour le bien situé ${a}, dont la date anniversaire est le ${dd}.`,
        'Nous vous remercions de nous l’adresser en réponse à ce mail dans les meilleurs délais.',
        'Nous vous rappelons que cette assurance protège votre responsabilité de propriétaire, que le bien soit loué ou vacant.',
        'Si vous nous l’avez déjà envoyée, merci de ne pas tenir compte de ce message.') };
      case 'depasse': return { objet: `URGENT — attestation d’assurance PNO non reçue depuis le ${dd} — ${a}`, texte: paragraphes(
        `La date anniversaire de votre assurance PNO pour le bien situé ${a} est dépassée depuis le ${dd}, et nous n’avons pas reçu votre nouvelle attestation.`,
        'Nous vous demandons de nous la transmettre sans délai, en réponse à ce mail.',
        risque,
        'Si votre contrat est en cours de renouvellement ou si vous avez changé d’assureur, merci de nous le préciser par retour de mail.') };
      case 'depasse_2': return { objet: `2e RELANCE — attestation d’assurance PNO non reçue — ${a}`, texte: paragraphes(
        `Malgré notre précédent message, nous n’avons toujours pas reçu votre attestation d’assurance PNO pour le bien situé ${a} (date anniversaire dépassée depuis le ${dd}, soit ${jours(n)}).`,
        'Nous vous demandons de nous la transmettre sous huit jours, en réponse à ce mail.',
        'Nous attirons votre attention sur le fait qu’en cas de sinistre sans assurance en cours de validité, les conséquences resteraient à votre charge.',
        'Nous restons à votre disposition si vous rencontrez une difficulté.') };
      case 'depasse_n': return { objet: `Relance n°${d.rang ?? 3} — attestation d’assurance PNO toujours non reçue — ${a}`, texte: paragraphes(
        `Nous revenons vers vous une nouvelle fois : votre attestation d’assurance PNO pour le bien situé ${a} ne nous est toujours pas parvenue (date anniversaire dépassée depuis le ${dd}, soit ${jours(n)}).`,
        'Cette situation vous expose en cas de sinistre. Nous vous demandons de nous transmettre l’attestation en réponse à ce mail, dès sa réception.',
        'Sans retour de votre part, nous vous contacterons par téléphone.') };
      case 'appel_echange': return { objet: `Suite à notre échange téléphonique — attestation d’assurance PNO — ${a}`, texte: paragraphes(
        'Je fais suite à notre échange téléphonique de ce jour et vous remercie pour votre disponibilité.',
        `Comme convenu, je vous adresse ce mail afin que vous puissiez nous transmettre facilement, en simple réponse, votre attestation d’assurance PNO pour le bien situé ${a}${mention}.`,
        'Elle sera conservée dans le dossier de votre bien.',
        'Nous restons à votre disposition pour tout complément d’information.') };
      case 'appel_message': return { objet: `Attestation d’assurance PNO — suite à notre appel, ${a}`, texte: paragraphes(
        'Nous avons tenté de vous joindre ce jour par téléphone, sans succès, et vous avons laissé un message.',
        `Notre appel concernait votre attestation d’assurance PNO pour le bien situé ${a}${mention}.`,
        'Nous vous remercions de nous la transmettre en réponse à ce mail. Cette assurance protège votre responsabilité de propriétaire, que le bien soit loué ou vacant.',
        'Nous restons à votre disposition pour tout complément d’information, par retour de mail ou par téléphone.') };
    }
  },
  remerciement: (d) => ({ objet: `Assurance PNO — attestation bien reçue, ${d.logement}`, texte: paragraphes(
    `Nous vous confirmons la bonne réception de votre attestation d’assurance PNO pour le bien situé ${d.logement}${d.echeance !== null ? ` (échéance du ${fr(d.echeance)})` : ''}.`,
    `Elle est conservée dans le dossier de votre bien. Nous reviendrons vers vous à la prochaine date anniversaire, le ${d.prochaine !== '' ? fr(d.prochaine) : '[date à compléter]'}.`,
    'Nous vous remercions et restons à votre disposition pour tout complément d’information.') }),
};

// ── TAXE FONCIÈRE : au PROPRIÉTAIRE, ton simple et courtois ; AUCUNE notion de risque, d'urgence ni de responsabilité ; la copie de l'avis pour le dossier ──
// 🔴 (Arno, 21h28) « La réserve « Urgence » devient « Relance » : nouvelle demande, toujours sans pression. » L'année de l'avis : celle de l'échéance.
const anneeAvis = (d: DonneesModeleSuivi | DonneesPrevenirSuivi): string => (d.echeance !== null ? d.echeance.slice(0, 4) : 'de l’année');
const TF: TextesSuivi = {
  titreUrgence: 'Relance',
  libelles: {
    demande: 'Demande de la copie de l’avis de taxe foncière',
    rappel: 'Rappel — avis de taxe foncière',
    relance: 'Relance — avis de taxe foncière',
    depasse: 'Nouvelle demande — avis de taxe foncière',
    depasse_2: '2e demande — avis de taxe foncière',
    depasse_n: 'Demande n°… — avis de taxe foncière',
    appel_echange: 'Suite à appel — échange',
    appel_message: 'Suite à appel — message laissé',
  },
  texte: (b, d) => {
    const a = d.logement; const an = anneeAvis(d);
    switch (b) {
      case 'demande': return { objet: `Taxe foncière ${an} — copie de l’avis pour le dossier de votre bien — ${a}`, texte: paragraphes(
        `Dans le cadre de la gestion de votre bien situé ${a}, nous conservons chaque année une copie de l’avis de taxe foncière dans le dossier du bien.`,
        `Pourriez-vous nous transmettre, en réponse à ce mail, une copie de votre avis de taxe foncière ${an} ? Une photo ou un scan lisible suffit.`,
        'Nous vous remercions par avance et restons à votre disposition pour tout complément d’information.') };
      case 'rappel': return { objet: `Taxe foncière ${an} — copie de l’avis — ${a}`, texte: paragraphes(
        `L’avis de taxe foncière ${an} est généralement disponible à l’automne.`,
        `Lorsque vous l’aurez reçu, pourriez-vous nous en adresser une copie en réponse à ce mail, pour le dossier de votre bien situé ${a} ?`,
        'Nous vous en remercions par avance.') };
      case 'relance': return { objet: `Taxe foncière ${an} — copie de l’avis — ${a}`, texte: paragraphes(
        `Nous nous permettons de revenir vers vous au sujet de la copie de votre avis de taxe foncière ${an} pour le bien situé ${a}.`,
        'Si vous l’avez reçu, pourriez-vous nous en adresser une copie en réponse à ce mail ?',
        'Si vous nous l’avez déjà envoyée, merci de ne pas tenir compte de ce message.') };
      case 'depasse': return { objet: `Taxe foncière ${an} — nouvelle demande de copie de l’avis — ${a}`, texte: paragraphes(
        `Sauf erreur de notre part, nous n’avons pas encore reçu la copie de votre avis de taxe foncière ${an} pour le bien situé ${a}.`,
        'Lorsque vous en aurez l’occasion, pourriez-vous nous la transmettre en réponse à ce mail ? Elle complétera le dossier de votre bien.',
        'Merci par avance, et belle journée.') };
      case 'depasse_2': return { objet: `Taxe foncière ${an} — copie de l’avis — ${a}`, texte: paragraphes(
        `Nous revenons vers vous au sujet de la copie de votre avis de taxe foncière ${an} pour le bien situé ${a}.`,
        'Si vous ne le retrouvez pas, il est également consultable dans votre espace particulier sur impots.gouv.fr ; une copie ou une capture d’écran nous suffit, en réponse à ce mail.',
        'Merci par avance.') };
      case 'depasse_n': return { objet: `Taxe foncière ${an} — copie de l’avis — ${a}`, texte: paragraphes(
        `Un petit rappel au sujet de la copie de votre avis de taxe foncière ${an} pour le bien situé ${a} : nous ne l’avons pas encore reçue.`,
        'Vous pouvez nous l’adresser quand cela vous convient, en réponse à ce mail.',
        'Merci beaucoup.') };
      case 'appel_echange': return { objet: `Suite à notre échange téléphonique — avis de taxe foncière ${an} — ${a}`, texte: paragraphes(
        'Je fais suite à notre échange téléphonique de ce jour et vous remercie pour votre disponibilité.',
        `Comme convenu, je vous adresse ce mail afin que vous puissiez nous transmettre facilement, en simple réponse, une copie de votre avis de taxe foncière ${an} pour le bien situé ${a}.`,
        'Elle sera conservée dans le dossier de votre bien.',
        'Nous restons à votre disposition pour tout complément d’information.') };
      case 'appel_message': return { objet: `Avis de taxe foncière ${an} — suite à notre appel, ${a}`, texte: paragraphes(
        'Nous avons tenté de vous joindre ce jour par téléphone et vous avons laissé un message.',
        `Notre appel concernait la copie de votre avis de taxe foncière ${an} pour le bien situé ${a}, que nous conservons dans le dossier du bien.`,
        'Pourriez-vous nous l’adresser en réponse à ce mail, quand cela vous convient ?',
        'Nous restons à votre disposition, par retour de mail ou par téléphone.') };
    }
  },
  remerciement: (d) => ({ objet: `Taxe foncière ${anneeAvis(d)} — copie de l’avis bien reçue, ${d.logement}`, texte: paragraphes(
    `Nous vous confirmons la bonne réception de la copie de votre avis de taxe foncière ${anneeAvis(d)} pour le bien situé ${d.logement}.`,
    `Elle est conservée dans le dossier de votre bien. Nous reviendrons vers vous l’an prochain${d.prochaine !== '' ? `, vers le ${fr(d.prochaine)}` : ''}.`,
    'Nous vous remercions et restons à votre disposition pour tout complément d’information.') }),
};

export const TEXTES_SUIVIS: Readonly<Partial<Record<CleSuiviAnnuel, TextesSuivi>>> = { assurance_locataire: AL, assurance_pno: PNO, taxe_fonciere: TF };
export const DESTINATAIRE_SUIVI: Readonly<Record<CleSuiviAnnuel, DestinataireSuivi>> = { assurance_locataire: 'locataire', assurance_pno: 'proprietaire', taxe_fonciere: 'proprietaire' };

const textes = (s: CleSuiviAnnuel): TextesSuivi => {
  const t = TEXTES_SUIVIS[s];
  if (t === undefined) throw new Error(`Suivi sans textes : ${s}`);
  return t;
};
/** La clé d'un modèle pour le destinataire du suivi (`p_` : le propriétaire). PUR. */
export const cleModeleSuivi = (s: CleSuiviAnnuel, b: BaseModeleSuivi): CleModeleSuivi => (DESTINATAIRE_SUIVI[s] === 'proprietaire' ? `p_${b}` : b);
export const baseModeleSuivi = (c: string): BaseModeleSuivi | null => {
  const b = c.startsWith('p_') ? c.slice(2) : c;
  return (Object.values(BASES_PAR_RESERVE).flat() as string[]).includes(b) ? b as BaseModeleSuivi : null;
};
/** Le titre de chaque réserve d'un suivi (les groupes de la bibliothèque). PUR. */
export const titreReserveSuivi = (s: CleSuiviAnnuel, r: ReserveSuivi): string =>
  r === 'demande' ? 'Demande initiale' : r === 'rappel' ? 'Rappels — date non dépassée' : r === 'urgence' ? textes(s).titreUrgence : 'Suite à un appel';
export const libelleModeleSuivi = (s: CleSuiviAnnuel, m: string | null): string => {
  const b = m === null ? null : baseModeleSuivi(m);
  return b === null || (m !== cleModeleSuivi(s, b)) ? 'Message libre' : textes(s).libelles[b];
};

/** Les modèles proposés pour une ligne au jour dit, groupés par réserve (la bibliothèque). PUR. */
export function modelesProposesSuivi(s: CleSuiviAnnuel, c: StatutSuivi): { cle: CleModeleSuivi; libelle: string; groupe: string }[] {
  return reservesDeCategorie(c).flatMap((r) => BASES_PAR_RESERVE[r].map((b) => ({ cle: cleModeleSuivi(s, b), libelle: textes(s).libelles[b], groupe: titreReserveSuivi(s, r) })));
}
/** La catégorie d'une ligne pour la bibliothèque (ses échéances, le seuil du suivi). PUR. */
export const categorieModeles = (echeances: readonly { dateAnniversaire: string | null; issueDUneRealisation: boolean }[], aujourdhui: string, joursAlerte: number): StatutSuivi =>
  categorieDesEcheances(echeances, aujourdhui, joursAlerte);

/** Le refus d'un modèle à l'envoi (le serveur, sur la catégorie DU MOMENT), ou `null`. Le message libre passe toujours. PUR. */
export function refusModeleSuivi(s: CleSuiviAnnuel, modele: string | null, c: StatutSuivi): string | null {
  if (modele === null) return null;
  const b = baseModeleSuivi(modele);
  if (b === null || modele !== cleModeleSuivi(s, b)) return `Ce modèle n’appartient pas à ce suivi. Le mail n’est pas envoyé ; votre brouillon est conservé — écrivez un message libre.`;
  if (modelesProposesSuivi(s, c).some((m) => m.cle === modele)) return null;
  const libelle = textes(s).libelles[b];
  return c === 'depasse'
    ? `Le modèle « ${libelle} » ne convient plus : la date anniversaire est maintenant dépassée. Le mail n’est pas envoyé ; votre brouillon est conservé — choisissez un modèle de la réserve « ${textes(s).titreUrgence} ».`
    : `Le modèle « ${libelle} » ne convient plus : la date anniversaire n’est pas dépassée. Le mail n’est pas envoyé ; votre brouillon est conservé — choisissez un autre modèle.`;
}

/** L'objet et le corps d'un modèle. PUR. */
export function texteModeleSuivi(s: CleSuiviAnnuel, modele: CleModeleSuivi, d: DonneesModeleSuivi): { objet: string; texte: string } {
  const b = baseModeleSuivi(modele);
  if (b === null) throw new Error(`Modèle inconnu : ${modele}`);
  return textes(s).texte(b, d);
}
export const texteRemerciementSuivi = (s: CleSuiviAnnuel, d: DonneesPrevenirSuivi): { objet: string; texte: string } => textes(s).remerciement(d);
export const texteInformationSuivi = (s: CleSuiviAnnuel, d: DonneesPrevenirSuivi): { objet: string; texte: string } | null => textes(s).information?.(d) ?? null;
export const avecInformation = (s: CleSuiviAnnuel): boolean => textes(s).information !== undefined;

/** Le modèle proposé après « Noter un appel » : joint ou promesse → « échange » ; message laissé → « message laissé » ; injoignable : rien. PUR. */
export const modeleSuiteAppelSuivi = (s: CleSuiviAnnuel, resultat: string): CleModeleSuivi | null =>
  resultat === 'joint' || resultat === 'promet_facture' ? cleModeleSuivi(s, 'appel_echange') : resultat === 'messagerie' ? cleModeleSuivi(s, 'appel_message') : null;
/** Le modèle d'un rang d'alerte interne : 1 → urgence ; 2 → 2e relance ; 3 et plus → relance n°… PUR. */
export const modeleDuRangSuivi = (s: CleSuiviAnnuel, rang: number): CleModeleSuivi => cleModeleSuivi(s, rang >= 3 ? 'depasse_n' : rang === 2 ? 'depasse_2' : 'depasse');

/**
 * La marque qu'un mail est parti de la boîte d'une ligne d'un suivi annuel (la marque des Entretiens + `suivi`) — lue STRICTEMENT par le serveur : le suivi,
 * le bien, UNE personne (le locataire de la ligne, ou un propriétaire du bien), le modèle du suivi ou `null`. PUR.
 */
export type MarqueSuivi = { suivi: CleSuiviAnnuel; lotId: number; modele: CleModeleSuivi | null } & ({ locataireId: number; proprietaireId?: undefined } | { proprietaireId: number; locataireId?: undefined });
export function marqueSuivi(x: unknown): MarqueSuivi | null {
  if (x === null || typeof x !== 'object') return null;
  const o = x as { suivi?: unknown; lotId?: unknown; locataireId?: unknown; proprietaireId?: unknown; modele?: unknown };
  if (typeof o.suivi !== 'string' || !Object.hasOwn(DESTINATAIRE_SUIVI, o.suivi)) return null;
  const s = o.suivi as CleSuiviAnnuel;
  const n = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null);
  const lotId = n(o.lotId); const locataireId = n(o.locataireId); const proprietaireId = n(o.proprietaireId);
  if (lotId === null || (locataireId === null) === (proprietaireId === null)) return null;
  // le destinataire du suivi : un locataire (assurance locataire), un propriétaire (PNO, taxe foncière) — jamais l'autre
  if ((DESTINATAIRE_SUIVI[s] === 'locataire') !== (locataireId !== null)) return null;
  const b = typeof o.modele === 'string' ? baseModeleSuivi(o.modele) : null;
  const modele = b !== null && o.modele === cleModeleSuivi(s, b) ? (o.modele as CleModeleSuivi) : null;
  return locataireId !== null ? { suivi: s, lotId, locataireId, modele } : { suivi: s, lotId, proprietaireId: proprietaireId!, modele };
}
