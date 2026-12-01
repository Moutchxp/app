import { libelleEntretien } from './entretien';
import { categorieLigne, dateLimiteLigne, statutEcheance, type EcheanceEntretien, type LigneEntretien, type StatutEcheance } from './suiviEntretien';
import type { GroupeSuggestions } from '../gestion/suggestionsBien';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS — LES MAILS DE LA BOÎTE ANNEXE D'UNE LIGNE (Arno, 01/12/2026, 11h34). PUR. ════════════════════════════════════════════
 * « des messages de relance pré-remplis qui rappellent les obligations du locataire pour l'entretien et les éventuels risques qu'il prend à ne pas les
 * remplir, et lui rappeler la date anniversaire avant laquelle l'entretien doit être effectué, et qu'il doit nous envoyer la facture d'entretien. Il faut
 * faire un autre mail pré-rempli destiné au locataire dont la date anniversaire d'entretien a été dépassée […] urgence à réaliser l'entretien et d'envoyer
 * la facture. » Trois modèles, modifiables avant chaque envoi ; les dates et les entretiens concernés insérés d'office. Aucun texte de loi cité. La formule
 * d'appel (« Madame, ») et la signature sont celles de nos autres mails (`formulePour`, la signature du compte) : le modèle donne l'objet et le corps.
 */
export type CleModeleEntretien = 'rappel' | 'relance' | 'depasse' | 'depasse_2' | 'depasse_n';
export const MODELES_ENTRETIEN: readonly { cle: CleModeleEntretien; libelle: string }[] = [
  { cle: 'rappel', libelle: 'Rappel d’entretien' },
  { cle: 'relance', libelle: 'Relance — entretien à prévoir' },
  { cle: 'depasse', libelle: 'Entretien dépassé — urgence' },
  // 🔴 (Arno, 01/12/2026, 14h07, lot F2) les relances par rang de l'alerte au service gestion : le rang 2, puis le rang 3 et suivants
  { cle: 'depasse_2', libelle: '2e relance — entretien dépassé' },
  { cle: 'depasse_n', libelle: 'Relance n°… — entretien toujours non justifié' },
];
/**
 * ══ 🔴🔴 LES DEUX RÉSERVES DE MODÈLES (Arno, 01/12/2026, 15h35) ══════════════════════════════════════════════════════════════════════════════════════
 * « il faut en faire 2 catégories à destination des locataires […] Ces deux batteries/réservoirs de mails ne peuvent pas cohabiter dans une même
 * catégorie, c'est soit l'un soit l'autre en fonction que la date est dépassée ou non. »
 *   · « Rappels — date non dépassée » (rappel, relance) : SEULEMENT « Alerte » et « À venir » — le rappel automatique J-45 en fait partie ;
 *   · « Urgence — date dépassée » (entretien dépassé, 2e relance, relance n°…) : SEULEMENT « Entretien dépassé » ;
 *   · « Date à renseigner » et « À jour » : AUCUN modèle, le message libre seul.
 * La réserve d'une ligne vient de sa catégorie, calculée par le SERVEUR sur l'échéance réelle (une ligne avec un entretien dépassé ET un autre à venir est
 * en « Entretien dépassé » : la réserve « Urgence », qui ne cite que les entretiens dépassés) ; l'envoi la revérifie. PUR.
 */
export type ReserveModeles = 'rappel' | 'urgence';
export const RESERVES_MODELES: Readonly<Record<ReserveModeles, { titre: string; modeles: readonly CleModeleEntretien[] }>> = {
  rappel: { titre: 'Rappels — date non dépassée', modeles: ['rappel', 'relance'] },
  urgence: { titre: 'Urgence — date dépassée', modeles: ['depasse', 'depasse_2', 'depasse_n'] },
};
/** La réserve d'une catégorie (`null` : aucun modèle, message libre seul). PUR. */
export function reserveDeCategorie(c: StatutEcheance): ReserveModeles | null {
  return c === 'depasse' ? 'urgence' : c === 'alerte' || c === 'a_venir' ? 'rappel' : null;
}
/** La réserve d'une ligne, au jour dit (sa catégorie : la plus urgente de ses échéances). PUR. */
export const reserveDeLigne = (l: Pick<LigneEntretien, 'echeances'>, aujourdhui: string): ReserveModeles | null => reserveDeCategorie(categorieLigne(l, aujourdhui));
/** Les modèles proposés pour une réserve (aucun : message libre seul). PUR. */
export const modelesDeReserve = (r: ReserveModeles | null): readonly { cle: CleModeleEntretien; libelle: string }[] =>
  r === null ? [] : MODELES_ENTRETIEN.filter((m) => RESERVES_MODELES[r].modeles.includes(m.cle));
/**
 * Le refus d'un modèle qui n'appartient pas à la réserve de l'échéance DU MOMENT (le serveur, à l'envoi), ou `null`. Le message libre (`null`) passe
 * toujours. Le motif dit quelle réserve vaut maintenant ; le brouillon reste ouvert. PUR.
 */
export function refusModeleHorsReserve(modele: CleModeleEntretien | null, reserve: ReserveModeles | null): string | null {
  if (modele === null) return null;
  if (reserve !== null && RESERVES_MODELES[reserve].modeles.includes(modele)) return null;
  const libelle = libelleModeleEntretien(modele);
  return reserve === null
    ? `Le modèle « ${libelle} » ne convient plus : aucun modèle ne s’applique désormais à cette ligne (date à renseigner ou entretien à jour). Le mail n’est pas envoyé ; votre brouillon est conservé — écrivez un message libre.`
    : `Le modèle « ${libelle} » ne convient plus : ${reserve === 'urgence' ? 'la date anniversaire est maintenant dépassée' : 'la date anniversaire n’est plus dépassée'}. Le mail n’est pas envoyé ; votre brouillon est conservé — choisissez un modèle de la réserve « ${RESERVES_MODELES[reserve].titre} ».`;
}

/** 🔴 (lot F2) le modèle d'un rang d'alerte : 1 → « Entretien dépassé — urgence » ; 2 → « 2e relance » ; 3 et plus → « Relance n°… ». PUR. */
export const modeleDuRang = (rang: number): CleModeleEntretien => (rang >= 3 ? 'depasse_n' : rang === 2 ? 'depasse_2' : 'depasse');
/**
 * 🔴 (lot F2) les résultats d'un appel noté : la donnée (531) → le libellé affiché. 🔴 (Arno, 01/12/2026, 14h59) « Messagerie » devient « A laissé un
 * message » : SEUL le libellé change, la donnée enregistrée reste `messagerie` (les appels déjà notés gardent leur sens). La seule source des libellés.
 */
export const LIBELLES_RESULTAT_APPEL: Record<string, string> = { joint: 'Joint', messagerie: 'A laissé un message', injoignable: 'Injoignable', promet_facture: 'Promet d’envoyer la facture' };
export const libelleModeleEntretien = (m: string | null): string => MODELES_ENTRETIEN.find((x) => x.cle === m)?.libelle ?? 'Message libre';

const dateFr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Les entretiens concernés par un modèle : dépassé → les échéances dépassées ; sinon celles qui ont une date (les plus proches d'abord). PUR. */
export function echeancesDuModele(cle: CleModeleEntretien, l: Pick<LigneEntretien, 'echeances'>, aujourdhui: string): EcheanceEntretien[] {
  const avecDate = l.echeances.filter((e) => e.dateAnniversaire !== null).sort((a, b) => String(a.dateAnniversaire).localeCompare(String(b.dateAnniversaire)));
  if (cle === 'depasse' || cle === 'depasse_2' || cle === 'depasse_n') { const d = avecDate.filter((e) => statutEcheance(e, aujourdhui) === 'depasse'); return d.length > 0 ? d : avecDate; }
  const aFaire = avecDate.filter((e) => ['alerte', 'depasse', 'a_venir'].includes(statutEcheance(e, aujourdhui)));
  return aFaire.length > 0 ? aFaire : avecDate;
}

/** « — Chaudière : avant le 15/03/2027 » (ou « date limite dépassée depuis le … »), une ligne par entretien. PUR. */
export function listeEntretiens(es: readonly EcheanceEntretien[], aujourdhui: string): string {
  return es.map((e) => `— ${libelleEntretien(e)} : ${e.dateAnniversaire === null ? 'date à convenir'
    : statutEcheance(e, aujourdhui) === 'depasse' ? `date limite dépassée depuis le ${dateFr(e.dateAnniversaire)}` : `avant le ${dateFr(e.dateAnniversaire)}`}`).join('\n');
}

/** L'objet et le corps d'un modèle, avec les vraies dates et les entretiens concernés. PUR. */
export function texteModeleEntretien(cle: CleModeleEntretien, d: { logement: string; echeances: readonly EcheanceEntretien[]; aujourdhui: string;
  /** 🔴 (lot F2) le rang de la relance (« Relance n°3 ») ; absent : 3 */ rang?: number }): { objet: string; texte: string } {
  const limite = dateLimiteLigne({ echeances: [...d.echeances] });
  const lim = limite === null ? '[date à compléter]' : dateFr(limite);
  const liste = listeEntretiens(d.echeances, d.aujourdhui);
  const adresse = d.logement;
  const RISQUES_CLAIRS = 'Un équipement bien entretenu fonctionne en toute sécurité et consomme moins. À l’inverse, un défaut d’entretien peut mettre en danger les occupants, '
    + 'engager votre responsabilité en cas de sinistre, conduire votre assureur à refuser sa prise en charge, et donner lieu à une retenue sur le dépôt de garantie '
    + 'si un défaut d’entretien est constaté à votre départ.';
  if (cle === 'rappel') {
    return { objet: `Entretien à prévoir — ${adresse}`, texte: [
      `Nous vous rappelons que l’entretien périodique des équipements suivants de votre logement, situé ${adresse}, est à votre charge en tant que locataire :`,
      liste,
      `Cet entretien doit être réalisé avant le ${lim} par un professionnel qualifié. Nous vous remercions de prendre rendez-vous dès maintenant, puis de nous adresser la facture ou l’attestation d’entretien en réponse à ce mail.`,
      RISQUES_CLAIRS,
      'Nous restons à votre disposition pour toute question.',
      'Bien cordialement,',
    ].join('\n\n') };
  }
  if (cle === 'relance') {
    return { objet: `Relance — entretien à prévoir avant le ${lim} — ${adresse}`, texte: [
      `Sauf erreur de notre part, nous n’avons pas encore reçu la facture ou l’attestation de l’entretien des équipements suivants de votre logement, situé ${adresse} :`,
      liste,
      `Nous vous rappelons que cet entretien est à votre charge et qu’il doit être réalisé avant le ${lim} par un professionnel qualifié. Si ce n’est pas déjà fait, nous vous invitons à prendre rendez-vous sans attendre, puis à nous transmettre la facture ou l’attestation en réponse à ce mail.`,
      'Ne pas réaliser cet entretien vous expose à des risques réels : pour la sécurité des occupants, pour votre responsabilité en cas de sinistre, pour la prise en charge par votre assurance, qui peut être refusée, et pour votre dépôt de garantie, sur lequel une retenue peut être faite si un défaut d’entretien est constaté à votre départ.',
      'Si l’entretien a déjà été réalisé, il vous suffit de nous envoyer la facture ou l’attestation en réponse à ce mail.',
      'Bien cordialement,',
    ].join('\n\n') };
  }
  // 🔴 (lot F2) le retard en jours : la plus ancienne date dépassée
  const jours = Math.max(0, ...d.echeances.filter((e) => e.dateAnniversaire !== null)
    .map((e) => Math.round((Date.parse(`${d.aujourdhui}T12:00:00Z`) - Date.parse(`${e.dateAnniversaire}T12:00:00Z`)) / 86_400_000)));
  const nj = `${jours} jour${jours > 1 ? 's' : ''}`;
  if (cle === 'depasse_2') {
    return { objet: `2e RELANCE — entretien dépassé de ${nj} — ${adresse}`, texte: [
      `Malgré notre précédent message, nous n’avons toujours reçu ni facture ni attestation pour l’entretien des équipements suivants de votre logement, situé ${adresse} :`,
      liste,
      `Le délai d’entretien est désormais dépassé de ${nj}. Nous vous demandons impérativement de faire réaliser cet entretien, obligatoire et à votre charge, sans attendre par un professionnel qualifié, et de nous en transmettre la preuve — facture ou attestation — en réponse à ce mail.`,
      'Nos relances ne cesseront qu’à réception de cette preuve.',
      'Nous vous rappelons qu’un équipement non entretenu met en jeu la sécurité des occupants, que votre responsabilité pourrait être engagée en cas de sinistre, que votre assureur pourrait refuser sa prise en charge, et qu’un défaut d’entretien constaté à votre départ pourra donner lieu à une retenue sur votre dépôt de garantie.',
      'Si l’entretien a été réalisé entre-temps, il vous suffit de nous adresser la facture ou l’attestation en réponse à ce mail.',
      'Bien cordialement,',
    ].join('\n\n') };
  }
  if (cle === 'depasse_n') {
    const n = d.rang !== undefined && d.rang >= 3 ? d.rang : 3;
    return { objet: `Relance n°${n} — entretien toujours non justifié — ${adresse}`, texte: [
      `Nous revenons vers vous une nouvelle fois : à ce jour, et malgré nos précédentes relances, l’entretien des équipements suivants de votre logement, situé ${adresse}, n’est toujours pas justifié :`,
      liste,
      `Le délai est dépassé de ${nj}. Cet entretien est obligatoire et à votre charge : nous vous demandons de le faire réaliser dans les plus brefs délais par un professionnel qualifié et de nous envoyer la facture ou l’attestation en réponse à ce mail.`,
      'Tant que nous n’aurons pas reçu cette preuve, nous continuerons à vous relancer, par mail et par téléphone.',
      'L’absence d’entretien compromet la sécurité des occupants ; en cas de sinistre, votre responsabilité pourrait être engagée et votre assureur pourrait refuser sa prise en charge. Un défaut d’entretien constaté à votre départ pourra en outre donner lieu à une retenue sur votre dépôt de garantie.',
      'Si l’entretien a été fait, merci de nous adresser la facture ou l’attestation sans délai en réponse à ce mail.',
      'Bien cordialement,',
    ].join('\n\n') };
  }
  return { objet: `URGENT — entretien non réalisé depuis le ${lim} — ${adresse}`, texte: [
    `La date limite d’entretien des équipements suivants de votre logement, situé ${adresse}, est dépassée, et nous n’avons reçu aucune facture ni attestation :`,
    liste,
    'Nous vous rappelons une nouvelle fois que cet entretien est obligatoire et à votre charge. Il y a désormais urgence : nous vous demandons de le faire réaliser au plus vite par un professionnel qualifié et de nous adresser la facture ou l’attestation en réponse à ce mail dès qu’elle sera en votre possession.',
    'Tant que cet entretien n’est pas fait, la sécurité des occupants n’est pas assurée. En cas de sinistre, votre responsabilité pourrait être engagée et votre assureur pourrait refuser sa prise en charge. Un défaut d’entretien constaté à votre départ pourra en outre donner lieu à une retenue sur votre dépôt de garantie.',
    'Si l’entretien a été réalisé entre-temps, merci de nous transmettre la facture ou l’attestation sans délai en réponse à ce mail.',
    'Bien cordialement,',
  ].join('\n\n') };
}

/** Le modèle proposé d'office pour une ligne : dépassé → « Entretien dépassé — urgence » ; alerte → « Relance » ; sinon le « Rappel ». PUR. */
export function modeleParDefaut(l: Pick<LigneEntretien, 'echeances'>, aujourdhui: string): CleModeleEntretien {
  const s = new Set(l.echeances.map((e) => statutEcheance(e, aujourdhui)));
  return s.has('depasse') ? 'depasse' : s.has('alerte') ? 'relance' : 'rappel';
}

/**
 * 🔴 « un mail = un destinataire » : dans les adresses proposées du bien, le seul locataire de la ligne (les autres locataires, actuels ou anciens — un
 * colocataire compris — disparaissent de TOUS les groupes) ; propriétaires, syndic, immeuble : inchangés. PUR.
 */
export function suggestionsDuLocataire(groupes: readonly GroupeSuggestions[], emails: readonly string[]): GroupeSuggestions[] {
  const cle = (a: string): string => a.trim().toLowerCase();
  const permises = new Set(emails.map(cle));
  return groupes.map((g) => ({ ...g, lignes: g.lignes.filter((x) => !((x.ton === 'locataire' || x.ton === 'ancien_locataire') && !permises.has(cle(x.adresse)))) }));
}

/** 🔴 (point 9) « Pièce jointe reçue — facture ? » : des pièces reçues dans la conversation de la ligne, et une échéance pas encore à jour. PUR. */
export function repereFactureRecue(l: Pick<LigneEntretien, 'piecesRecues' | 'echeances'>, aujourdhui: string): boolean {
  return (l.piecesRecues ?? []).length > 0 && l.echeances.some((e) => statutEcheance(e, aujourdhui) !== 'a_jour');
}

/** La marque qu'un mail est parti de la boîte d'une ligne du suivi (lue STRICTEMENT par le serveur : deux entiers positifs) ; le modèle ou `null`. PUR. */
export function marqueEntretien(x: unknown): { lotId: number; locataireId: number; modele: CleModeleEntretien | null } | null {
  if (x === null || typeof x !== 'object') return null;
  const o = x as { lotId?: unknown; locataireId?: unknown; modele?: unknown };
  const n = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null);
  const lotId = n(o.lotId); const locataireId = n(o.locataireId);
  if (lotId === null || locataireId === null) return null;
  const modele = typeof o.modele === 'string' && MODELES_ENTRETIEN.some((m) => m.cle === o.modele) ? (o.modele as CleModeleEntretien) : null;
  return { lotId, locataireId, modele };
}
