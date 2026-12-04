import { libelleEntretien } from './entretien';
import { categorieLigne, dateLimiteLigne, statutEcheance, type EcheanceEntretien, type LigneEntretien, type StatutEcheance } from './suiviEntretien';
import type { GroupeSuggestions, SuggestionAdresse } from '../gestion/suggestionsBien';
import type { ContactsSortie } from './vingtPourcent';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS — LES MAILS DE LA BOÎTE ANNEXE D'UNE LIGNE (Arno, 01/12/2026, 11h34). PUR. ════════════════════════════════════════════
 * « des messages de relance pré-remplis qui rappellent les obligations du locataire pour l'entretien et les éventuels risques qu'il prend à ne pas les
 * remplir, et lui rappeler la date anniversaire avant laquelle l'entretien doit être effectué, et qu'il doit nous envoyer la facture d'entretien. Il faut
 * faire un autre mail pré-rempli destiné au locataire dont la date anniversaire d'entretien a été dépassée […] urgence à réaliser l'entretien et d'envoyer
 * la facture. » Trois modèles, modifiables avant chaque envoi ; les dates et les entretiens concernés insérés d'office. Aucun texte de loi cité. La formule
 * d'appel (« Madame, ») et la signature sont celles de nos autres mails (`formulePour`, la signature du compte) : le modèle donne l'objet et le corps.
 */
export type CleModeleBase = 'rappel' | 'relance' | 'depasse' | 'depasse_2' | 'depasse_n' | 'appel_echange' | 'appel_message';
/** 🔴 (Arno, 01/12/2026, 16h20) la même famille pour le PROPRIÉTAIRE d'un bien vacant (préfixe `p_`). */
export type CleModeleEntretien = CleModeleBase | `p_${CleModeleBase}` | 'p_demande' | 'p_info_echange' | 'p_info_message';
export type PourLigne = 'locataire' | 'proprietaire';
/** Le destinataire d'un modèle, et sa clé de base. PUR. */
export const pourDuModele = (cle: string): PourLigne => (cle.startsWith('p_') ? 'proprietaire' : 'locataire');
export const baseDuModele = (cle: CleModeleEntretien): CleModeleBase => (cle.startsWith('p_') ? cle.slice(2) : cle) as CleModeleBase; // « p_demande » → « demande » : sans pendant locataire
/** La clé d'un modèle pour un destinataire. PUR. */
export const modelePour = (base: CleModeleBase, pour: PourLigne): CleModeleEntretien => (pour === 'proprietaire' ? `p_${base}` : base);
export const MODELES_ENTRETIEN: readonly { cle: CleModeleEntretien; libelle: string }[] = [
  { cle: 'rappel', libelle: 'Rappel d’entretien' },
  { cle: 'relance', libelle: 'Relance — entretien à prévoir' },
  { cle: 'depasse', libelle: 'Entretien dépassé — urgence' },
  // 🔴 (Arno, 01/12/2026, 14h07, lot F2) les relances par rang de l'alerte au service gestion : le rang 2, puis le rang 3 et suivants
  { cle: 'depasse_2', libelle: '2e relance — entretien dépassé' },
  { cle: 'depasse_n', libelle: 'Relance n°… — entretien toujours non justifié' },
  // 🔴 (Arno, 01/12/2026, 15h54 et 16h00) « faire 2 mails différents suite à un appel téléphonique » — la réserve « Suite à un appel »
  { cle: 'appel_echange', libelle: 'Suite à appel — échange' },
  { cle: 'appel_message', libelle: 'Suite à appel — message laissé' },
];
/** 🔴 (Arno, 01/12/2026, 16h20) les mêmes modèles, pour le PROPRIÉTAIRE d'un bien vacant (mêmes réserves, même ton, adaptés). */
// 🔴🔴 (Arno, 04/12/2026) les « Suite à appel » au propriétaire disent leur usage : « bien vacant » (le justificatif) — distincts des versions « date
//    d'entretien » (`MODELES_INFO_PROPRIETAIRE`), qui portaient le même nom
const LIBELLES_PROPRIETAIRE_PROPRES: Partial<Record<CleModeleBase, string>> = {
  appel_echange: 'Suite à appel — échange (propriétaire, bien vacant)', appel_message: 'Suite à appel — message laissé (propriétaire, bien vacant)',
};
export const MODELES_PROPRIETAIRE: readonly { cle: CleModeleEntretien; libelle: string }[] = MODELES_ENTRETIEN.map((m) => ({ cle: `p_${m.cle as CleModeleBase}` as CleModeleEntretien,
  libelle: LIBELLES_PROPRIETAIRE_PROPRES[m.cle as CleModeleBase] ?? `${m.libelle} (propriétaire)` }));
/** Les modèles d'un destinataire. PUR. */
export const modelesDu = (pour: PourLigne): readonly { cle: CleModeleEntretien; libelle: string }[] => (pour === 'proprietaire' ? MODELES_PROPRIETAIRE : MODELES_ENTRETIEN);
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
/**
 * 🔴🔴 (Arno, 01/12/2026, 15h54) LA TROISIÈME RÉSERVE « SUITE À UN APPEL » : proposée dans LES CINQ catégories, EN PLUS de la réserve de la catégorie (qui ne
 * change pas) ; un groupe distinct dans la fenêtre d'écriture ; acceptée par le serveur dans toutes les catégories.
 */
export const RESERVE_APPEL: { titre: string; modeles: readonly CleModeleEntretien[] } = { titre: 'Suite à un appel', modeles: ['appel_echange', 'appel_message'] };
/**
 * 🔴🔴 (Arno, 01/12/2026, 18h04) LA RÉSERVE « DEMANDE AU PROPRIÉTAIRE » : proposée UNIQUEMENT en « Date à renseigner », en plus de « Suite à un appel » et du
 * message libre ; destinataire : le ou les PROPRIÉTAIRES du bien, même si un locataire est en place — un mail par propriétaire. Le serveur la refuse hors
 * « Date à renseigner » et vers un autre destinataire.
 */
export const MODELE_DEMANDE_PROPRIETAIRE = { cle: 'p_demande' as const, libelle: 'Demande au propriétaire — date du dernier entretien' };
export const RESERVE_DEMANDE: { titre: string; modeles: readonly CleModeleEntretien[] } = { titre: 'Demande au propriétaire', modeles: ['p_demande'] };
/**
 * 🔴🔴 (Arno, 01/12/2026, 19h48) « adapter les mails "Suite à appel" pour qu'ils soient adressés aux propriétaires dans le cadre de la recherche
 * d'information » : en « Date à renseigner », sur la ligne d'un LOCATAIRE, le groupe « Suite à un appel » propose ces deux modèles AU PROPRIÉTAIRE (un mail par
 * propriétaire) à la place des versions locataire. Ailleurs (et pour un bien vacant), rien ne change. 🔴🔴 (Arno, 04/12/2026) leur nom dit leur usage, « date
 * d'entretien » (la date du dernier entretien et la périodicité) ; la 550 les admet dans le lien envoi ↔ ligne (avant elle : enregistrés sous les versions
 * « bien vacant », `modeleEnregistre`).
 */
export const MODELES_INFO_PROPRIETAIRE: readonly { cle: CleModeleEntretien; libelle: string }[] = [
  { cle: 'p_info_echange', libelle: 'Suite à appel — échange (propriétaire, date d’entretien)' },
  { cle: 'p_info_message', libelle: 'Suite à appel — message laissé (propriétaire, date d’entretien)' },
];
/** Les modèles adressés aux PROPRIÉTAIRES du bien depuis la ligne d'un locataire, en « Date à renseigner » seulement. PUR. */
export const MODELES_VERS_PROPRIETAIRES: readonly CleModeleEntretien[] = ['p_demande', 'p_info_echange', 'p_info_message'];
/** La clé de REPLI du lien envoi ↔ ligne, sans la 550 (la contrainte d'avant) : les versions « recherche d'information » sous les versions « bien vacant ». PUR. */
export const modeleEnregistre = (m: CleModeleEntretien | null): CleModeleEntretien | null =>
  (m === 'p_info_echange' ? 'p_appel_echange' : m === 'p_info_message' ? 'p_appel_message' : m);
/** La réserve « Demande au propriétaire » s'applique-t-elle à cette catégorie ? PUR. */
export const demandeProposee = (c: StatutEcheance | null): boolean => c === 'date_a_renseigner';
/** Le modèle à proposer après « Noter un appel » : joint ou promesse → « échange » ; message laissé → « message laissé » ; injoignable : rien. PUR. */
export function modeleSuiteAppel(resultat: string, pour: PourLigne = 'locataire',
  /** 🔴 (19h48) un appel au PROPRIÉTAIRE d'un bien loué, en « Date à renseigner » : la version « recherche d'information » */ rechercheInfo = false): CleModeleEntretien | null {
  const b: CleModeleBase | null = resultat === 'joint' || resultat === 'promet_facture' ? 'appel_echange' : resultat === 'messagerie' ? 'appel_message' : null;
  if (b !== null && rechercheInfo && pour === 'proprietaire') return b === 'appel_echange' ? 'p_info_echange' : 'p_info_message';
  return b === null ? null : modelePour(b, pour);
}
/** La réserve d'une catégorie (`null` : aucun modèle, message libre seul). PUR. */
export function reserveDeCategorie(c: StatutEcheance): ReserveModeles | null {
  return c === 'depasse' ? 'urgence' : c === 'alerte' || c === 'a_venir' ? 'rappel' : null;
}
/** La réserve d'une ligne, au jour dit (sa catégorie : la plus urgente de ses échéances). PUR. */
export const reserveDeLigne = (l: Pick<LigneEntretien, 'echeances'>, aujourdhui: string): ReserveModeles | null => reserveDeCategorie(categorieLigne(l, aujourdhui));
/** Les modèles proposés pour une réserve (aucun : message libre seul). PUR. */
export const modelesDeReserve = (r: ReserveModeles | null, pour: PourLigne = 'locataire'): readonly { cle: CleModeleEntretien; libelle: string }[] =>
  r === null ? [] : modelesDu(pour).filter((m) => RESERVES_MODELES[r].modeles.includes(baseDuModele(m.cle)));
/** Les modèles « Suite à un appel » d'un destinataire. PUR. */
export const modelesAppel = (pour: PourLigne = 'locataire'): readonly { cle: CleModeleEntretien; libelle: string }[] =>
  modelesDu(pour).filter((m) => RESERVE_APPEL.modeles.includes(baseDuModele(m.cle)));
/**
 * Le refus d'un modèle qui n'appartient pas à la réserve de l'échéance DU MOMENT (le serveur, à l'envoi), ou `null`. Le message libre (`null`) passe
 * toujours. Le motif dit quelle réserve vaut maintenant ; le brouillon reste ouvert. PUR.
 */
export function refusModeleHorsReserve(modele: CleModeleEntretien | null, reserve: ReserveModeles | null, pour: PourLigne = 'locataire',
  /** 🔴 (18h04) la catégorie DU MOMENT du bien (la « Demande au propriétaire » ne vaut qu'en « Date à renseigner ») */ categorie: StatutEcheance | null = null): string | null {
  if (modele === null) return null;
  if (MODELES_VERS_PROPRIETAIRES.includes(modele)) {
    const libelle = libelleModeleEntretien(modele);
    if (pour !== 'proprietaire') return `Le modèle « ${libelle} » s’adresse au propriétaire du bien, or ce mail part à un locataire. Le mail n’est pas envoyé ; votre brouillon est conservé.`;
    return demandeProposee(categorie) ? null
      : `Le modèle « ${libelle} » ne convient plus : la ligne n’est plus en « Date à renseigner ». Le mail n’est pas envoyé ; votre brouillon est conservé — écrivez un message libre.`;
  }
  // 🔴 (Arno, 01/12/2026, 16h20) un modèle du locataire pour un propriétaire (ou l'inverse) : refusé
  if (pourDuModele(modele) !== pour) {
    return `Le modèle « ${libelleModeleEntretien(modele)} » s’adresse ${pour === 'proprietaire' ? 'à un locataire, or ce mail part au propriétaire d’un bien vacant' : 'au propriétaire d’un bien vacant, or ce mail part à un locataire'}. Le mail n’est pas envoyé ; votre brouillon est conservé — choisissez un modèle ${pour === 'proprietaire' ? '« (propriétaire) »' : 'du locataire'}.`;
  }
  const base = baseDuModele(modele);
  // 🔴 (Arno, 01/12/2026, 15h54) la réserve « Suite à un appel » vaut dans toutes les catégories
  if (RESERVE_APPEL.modeles.includes(base)) return null;
  if (reserve !== null && RESERVES_MODELES[reserve].modeles.includes(base)) return null;
  const libelle = libelleModeleEntretien(modele);
  return reserve === null
    ? `Le modèle « ${libelle} » ne convient plus : aucun modèle ne s’applique désormais à cette ligne (date à renseigner ou entretien à jour). Le mail n’est pas envoyé ; votre brouillon est conservé — écrivez un message libre.`
    : `Le modèle « ${libelle} » ne convient plus : ${reserve === 'urgence' ? 'la date anniversaire est maintenant dépassée' : 'la date anniversaire n’est plus dépassée'}. Le mail n’est pas envoyé ; votre brouillon est conservé — choisissez un modèle de la réserve « ${RESERVES_MODELES[reserve].titre} ».`;
}

/** 🔴 (lot F2) le modèle d'un rang d'alerte : 1 → « Entretien dépassé — urgence » ; 2 → « 2e relance » ; 3 et plus → « Relance n°… ». PUR. */
export const modeleDuRang = (rang: number, pour: PourLigne = 'locataire'): CleModeleEntretien => modelePour(rang >= 3 ? 'depasse_n' : rang === 2 ? 'depasse_2' : 'depasse', pour);
/**
 * 🔴 (lot F2) les résultats d'un appel noté : la donnée (531) → le libellé affiché. 🔴 (Arno, 01/12/2026, 14h59) « Messagerie » devient « A laissé un
 * message » : SEUL le libellé change, la donnée enregistrée reste `messagerie` (les appels déjà notés gardent leur sens). La seule source des libellés.
 */
export const LIBELLES_RESULTAT_APPEL: Record<string, string> = { joint: 'Joint', messagerie: 'A laissé un message', injoignable: 'Injoignable', promet_facture: 'Promet d’envoyer la facture' };
export const libelleModeleEntretien = (m: string | null): string => [...MODELES_ENTRETIEN, ...MODELES_PROPRIETAIRE, MODELE_DEMANDE_PROPRIETAIRE, ...MODELES_INFO_PROPRIETAIRE].find((x) => x.cle === m)?.libelle ?? 'Message libre';

const dateFr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Les entretiens concernés par un modèle : dépassé → les échéances dépassées ; sinon celles qui ont une date (les plus proches d'abord). PUR. */
export function echeancesDuModele(cleDuModele: CleModeleEntretien, l: Pick<LigneEntretien, 'echeances'>, aujourdhui: string): EcheanceEntretien[] {
  // 🔴 (18h04) « Demande au propriétaire » : chaque entretien SANS date anniversaire
  if (cleDuModele === 'p_demande' || cleDuModele === 'p_info_echange' || cleDuModele === 'p_info_message') return l.echeances.filter((e) => e.dateAnniversaire === null);
  const cle = baseDuModele(cleDuModele);
  // 🔴 (Arno, 01/12/2026, 15h54) « Suite à un appel » : chaque entretien saisi dans le formulaire du bien (avec ou sans date), dans l'ordre de la fiche
  if (cle === 'appel_echange' || cle === 'appel_message') return [...l.echeances];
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

/**
 * 🔴 (Arno, 01/12/2026, 15h54) {liste} des mails « Suite à un appel » : une ligne par entretien — « — Chaudière (à réaliser avant le JJ/MM/AAAA) »,
 * « — Chaudière (date limite dépassée depuis le JJ/MM/AAAA) », ou « — Chaudière » sans date. PUR.
 */
export function listeEntretiensAppel(es: readonly EcheanceEntretien[], aujourdhui: string): string {
  return es.map((e) => `— ${libelleEntretien(e)}${e.dateAnniversaire === null ? ''
    : statutEcheance(e, aujourdhui) === 'depasse' ? ` (date limite dépassée depuis le ${dateFr(e.dateAnniversaire)})` : ` (à réaliser avant le ${dateFr(e.dateAnniversaire)})`}`).join('\n');
}

/**
 * 🔴🔴 (Arno, 01/12/2026, 16h20, lot G2) les entretiens CITÉS par le mail, pour l'objet : « Chaudière », « Chaudière et Ramonage »,
 * « Chaudière, Ramonage et Adoucisseur » ; un « Autre » sous le nom saisi ; chacun une fois, dans l'ordre du mail. PUR.
 */
export function nomsEntretiensObjet(echeances: readonly Pick<EcheanceEntretien, 'sorte' | 'nom'>[]): string {
  return enumererEntretiens(echeances.map((e) => libelleEntretien(e)));
}
/** « A », « A et B », « A, B et C » (doublons et vides retirés). PUR. */
export function enumererEntretiens(libelles: readonly string[]): string {
  const noms = [...new Set(libelles.map((x) => x.trim()).filter((x) => x !== ''))];
  return noms.length <= 1 ? (noms[0] ?? '') : `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}`;
}
/** L'objet avec les entretiens juste après le libellé : « Entretien à prévoir — Chaudière — 4 rue … ». Sans entretien cité : inchangé. PUR. */
export function objetAvecEntretiens(objet: string, adresse: string, noms: string): string {
  if (noms === '' || adresse === '' || !objet.endsWith(adresse)) return objet;
  return `${objet.slice(0, -adresse.length).replace(/(\s—\s|,\s)$/, '')} — ${noms} — ${adresse}`;
}

/** L'objet et le corps d'un modèle, avec les vraies dates et les entretiens concernés. PUR. */
export function texteModeleEntretien(cle: CleModeleEntretien, d: { logement: string; echeances: readonly EcheanceEntretien[]; aujourdhui: string;
  /** 🔴 (lot F2) le rang de la relance (« Relance n°3 ») ; absent : 3 */ rang?: number }): { objet: string; texte: string } {
  // 🔴 (18h04) « Demande au propriétaire » : son objet porte les entretiens AVANT « date du dernier entretien » (texte exact d'Arno)
  if (cle === 'p_demande') return texteDemandeProprietaire(d);
  if (cle === 'p_info_echange' || cle === 'p_info_message') return texteInfoProprietaire(cle, d);
  const t = texteDuModele(cle, d);
  // 🔴 (lot G2) les entretiens cités dans l'objet (l'objet reste modifiable dans la fenêtre d'écriture ; les mails déjà partis ne changent pas)
  return { ...t, objet: objetAvecEntretiens(t.objet, d.logement, nomsEntretiensObjet(d.echeances)) };
}
function texteDuModele(cle: CleModeleEntretien, d: { logement: string; echeances: readonly EcheanceEntretien[]; aujourdhui: string; rang?: number }): { objet: string; texte: string } {
  // 🔴 (Arno, 01/12/2026, 16h20) le propriétaire d'un bien vacant : ses textes
  if (pourDuModele(cle) === 'proprietaire') return texteProprietaire(baseDuModele(cle), d);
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
  // 🔴🔴 (Arno, 01/12/2026, 15h54 et 16h00) LES DEUX MAILS « SUITE À UN APPEL » — textes EXACTS d'Arno ; {liste} : chaque entretien du bien concerné par la ligne
  if (cle === 'appel_echange' || cle === 'appel_message') {
    const listeAppel = listeEntretiensAppel(d.echeances, d.aujourdhui);
    if (cle === 'appel_echange') {
      return { objet: `Suite à notre échange téléphonique — entretien de votre logement, ${adresse}`, texte: [
        'Je fais suite à notre échange téléphonique de ce jour et vous remercie pour votre disponibilité.',
        'Comme convenu, je vous adresse ce mail afin que vous puissiez nous transmettre facilement, en simple réponse, le justificatif (facture ou attestation) de l’entretien suivant :',
        listeAppel,
        'Dès réception, nous mettrons votre dossier à jour.',
        'Nous restons à votre disposition pour tout complément d’information.',
      ].join('\n\n') };
    }
    return { objet: `Entretien de votre logement — suite à notre appel, ${adresse}`, texte: [
      'Nous avons tenté de vous joindre ce jour par téléphone, sans succès, et vous avons laissé un message.',
      'Notre appel concernait l’entretien suivant de votre logement, qui est à votre charge et doit être réalisé par un professionnel qualifié :',
      listeAppel,
      'Ce rappel est fait avant tout dans votre intérêt. Un équipement bien entretenu fonctionne en toute sécurité, pour vous et pour votre foyer. En cas de sinistre ou d’incident, pouvoir présenter le justificatif de cet entretien vous protège : vous évitez ainsi que votre responsabilité soit mise en cause, et la prise en charge par votre assurance s’en trouve facilitée.',
      'Si cet entretien a déjà été effectué, il vous suffit de nous transmettre le justificatif (facture ou attestation) en réponse à ce mail : nous le conserverons dans votre dossier. Dans le cas contraire, nous vous invitons à prendre rendez-vous dès que possible, puis à nous l’adresser une fois l’intervention réalisée.',
      'Nous restons à votre disposition pour tout complément d’information, par retour de mail ou par téléphone.',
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
export function modeleParDefaut(l: Pick<LigneEntretien, 'echeances'>, aujourdhui: string): CleModeleBase {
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

/**
 * ══ 🔴🔴 (Arno, 02/12/2026, 01h16) LES SUGGESTIONS DU CHAMP « À » D'UNE LIGNE DE SUIVI : LES LOCATAIRES ET LES PROPRIÉTAIRES DU BIEN ══════════════════════
 * « faire venir les coordonnées manquantes des locataires, car on va aussi en avoir besoin pour écrire des mails et les avoir en propositions dans le champ
 * de saisie des destinataires ». Les adresses proposées du bien, plus : CHAQUE locataire en place et CHAQUE propriétaire de la ligne (ses coordonnées, celles
 * des colonnes LOCATAIRE / PROPRIÉTAIRE(S)), chacun avec son nom et son rôle (« Locataire » / « Propriétaire »). Les locataires qui ne sont PAS en place
 * (anciens, d'un autre bien) restent écartés, comme avant ; syndic, immeuble : inchangés. La règle « un mail = un destinataire » reste celle du refus à
 * l'envoi (`groupesUnDestinataire`). Sans coordonnées chargées : l'ancienne règle (le seul locataire de la ligne). PUR.
 */
export function suggestionsDeLaLigne(groupes: readonly GroupeSuggestions[], contacts: ContactsSortie | undefined, emailsDeLaLigne: readonly string[]): GroupeSuggestions[] {
  if (contacts === undefined) return suggestionsDuLocataire(groupes, emailsDeLaLigne);
  const cle = (a: string): string => a.trim().toLowerCase();
  const emailsDe = (p: { email?: string | null; emails?: readonly string[] }): string[] => [...new Set([...(p.emails ?? []), ...(p.email ? [p.email] : [])].map((x) => x.trim()).filter((x) => x.includes('@')))];
  const gens: { adresse: string; nom: string; role: 'Locataire' | 'Propriétaire'; ton: 'locataire' | 'proprietaire' }[] = [
    ...contacts.locataires.flatMap((p) => emailsDe(p).map((adresse) => ({ adresse, nom: p.nom, role: 'Locataire' as const, ton: 'locataire' as const }))),
    ...contacts.proprietaires.flatMap((p) => emailsDe(p).map((adresse) => ({ adresse, nom: p.nom, role: 'Propriétaire' as const, ton: 'proprietaire' as const }))),
  ];
  const parAdresse = new Map(gens.map((g) => [cle(g.adresse), g]));
  const permises = new Set([...contacts.locataires.flatMap((p) => emailsDe(p).map(cle)), ...emailsDeLaLigne.map(cle)]);
  const out = groupes.map((g) => ({ ...g, lignes: g.lignes
    .filter((x) => !((x.ton === 'locataire' || x.ton === 'ancien_locataire') && !permises.has(cle(x.adresse))))
    .map((x) => { const p = parAdresse.get(cle(x.adresse)); return p === undefined ? x : { ...x, nom: x.nom ?? p.nom, role: p.role, ton: p.ton }; }) }));
  const presentes = new Set(out.flatMap((g) => g.lignes.map((x) => cle(x.adresse))));
  const ajout: SuggestionAdresse[] = gens.filter((g, i) => !presentes.has(cle(g.adresse)) && gens.findIndex((h) => cle(h.adresse) === cle(g.adresse)) === i)
    .map((g) => ({ adresse: g.adresse, nom: g.nom, role: g.role, ton: g.ton, propre: true, civilite: null, nomFamille: null }));
  if (ajout.length === 0) return out;
  const i = out.findIndex((g) => g.cle === 'clients');
  if (i < 0) return [{ cle: 'clients', titre: 'Clients de l’agence', lignes: ajout }, ...out];
  out[i] = { ...out[i], lignes: [...out[i].lignes, ...ajout] };
  return out;
}

/** 🔴 (Arno, 02/12/2026, 01h16) « un mail = un destinataire » : une personne = un groupe d'adresses — la ligne, ses propriétaires, et chaque personne des
 *  colonnes LOCATAIRE / PROPRIÉTAIRE(S) (qui peuvent maintenant être proposées). Deux personnes dans un même mail : refusé à l'envoi. PUR. */
export function groupesUnDestinataire(l: Pick<LigneEntretien, 'locataire' | 'proprietaires' | 'contacts'>): string[][] {
  const emailsDe = (p: { email?: string | null; emails?: readonly string[] }): string[] => [...new Set([...(p.emails ?? []), ...(p.email ? [p.email] : [])])];
  const groupes = [l.locataire.emails as string[], ...(l.proprietaires ?? []).map((p) => p.emails as string[]),
    ...(l.contacts?.locataires ?? []).map(emailsDe), ...(l.contacts?.proprietaires ?? []).map(emailsDe)].filter((g) => g.length > 0);
  // 🔴 (03/12/2026, constaté sur le cas fictif g) la même personne lue deux fois — le propriétaire d'un bien vacant est à la fois « la personne de la ligne »
  //    et « un propriétaire » — comptait pour DEUX destinataires : même « Répondre » à lui seul était refusé (« ce message s'adresse à plusieurs
  //    locataires »). Deux groupes qui partagent une adresse sont UNE personne : réunis. La règle « un destinataire par mail » est inchangée.
  const norme = (x: string): string => x.trim().toLowerCase();
  const reunis: Set<string>[] = [];
  for (const g of groupes) {
    const s = new Set(g.map(norme).filter((x) => x !== ''));
    const communs = reunis.filter((r) => [...s].some((x) => r.has(x)));
    const fusion = new Set([...s, ...communs.flatMap((r) => [...r])]);
    for (const c of communs) reunis.splice(reunis.indexOf(c), 1);
    reunis.push(fusion);
  }
  return reunis.map((r) => [...r]).filter((g) => g.length > 0);
}

/** 🔴 (point 9) « Pièce jointe reçue — facture ? » : des pièces reçues dans la conversation de la ligne, et une échéance pas encore à jour. PUR. */
export function repereFactureRecue(l: Pick<LigneEntretien, 'piecesRecues' | 'echeances'>, aujourdhui: string): boolean {
  return (l.piecesRecues ?? []).length > 0 && l.echeances.some((e) => statutEcheance(e, aujourdhui) !== 'a_jour');
}

/** La marque qu'un mail est parti de la boîte d'une ligne du suivi (lue STRICTEMENT par le serveur : deux entiers positifs) ; le modèle ou `null`. PUR. */
export type MarqueEntretien = { lotId: number; modele: CleModeleEntretien | null }
  & ({ locataireId: number; proprietaireId?: undefined } | { proprietaireId: number; locataireId?: undefined }
    /** 🔴 (18h04) « Demande au propriétaire » depuis la ligne d'un LOCATAIRE : la ligne (locataire) ET le destinataire (propriétaire) */
    | { locataireId: number; proprietaireId: number });
/** 🔴 (01/12/2026, 16h20) le destinataire : un locataire, OU le propriétaire d'un bien vacant — exactement un des deux (sinon : pas de marque). */
export function marqueEntretien(x: unknown): MarqueEntretien | null {
  if (x === null || typeof x !== 'object') return null;
  const o = x as { lotId?: unknown; locataireId?: unknown; proprietaireId?: unknown; modele?: unknown };
  const n = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null);
  const lotId = n(o.lotId); const locataireId = n(o.locataireId); const proprietaireId = n(o.proprietaireId);
  // 🔴 (03/12/2026) un modèle AJOUTÉ au suivi (« perso_<n> », « p_perso_<n> ») : la clé seule, le serveur le relit en base (sa catégorie, son destinataire)
  const perso = typeof o.modele === 'string' && /^(p_)?perso_[1-9]\d{0,9}$/.test(o.modele);
  const modele = typeof o.modele === 'string' && (perso || [...MODELES_ENTRETIEN, ...MODELES_PROPRIETAIRE, MODELE_DEMANDE_PROPRIETAIRE, ...MODELES_INFO_PROPRIETAIRE].some((m) => m.cle === o.modele)) ? (o.modele as CleModeleEntretien) : null;
  if (lotId === null) return null;
  // les deux : seulement pour « Demande au propriétaire » (la ligne d'un locataire, le mail à un propriétaire) — ou un modèle ajouté au propriétaire
  if (locataireId !== null && proprietaireId !== null) return modele !== null && (MODELES_VERS_PROPRIETAIRES.includes(modele) || (perso && modele.startsWith('p_'))) ? { lotId, locataireId, proprietaireId, modele } : null;
  if (locataireId === null && proprietaireId === null) return null;
  return locataireId !== null ? { lotId, locataireId, modele } : { lotId, proprietaireId: proprietaireId!, modele };
}

/**
 * ══ 🔴🔴 LES TEXTES DU PROPRIÉTAIRE D'UN BIEN VACANT (Arno, 01/12/2026, 16h20) ══════════════════════════════════════════════════════════════════════════
 * « Même structure et même ton que ceux du locataire, adaptés : le bien est vacant, l'entretien est à la charge du propriétaire tant qu'il n'y a pas de
 * locataire, il doit être réalisé et justifié avant l'entrée du prochain locataire, les risques sont la sécurité, sa responsabilité en cas de sinistre et
 * la prise en charge par l'assurance. Aucun article de loi. » La formule d'appel et la signature sont ajoutées comme pour les autres. PUR.
 */
function texteProprietaire(cle: CleModeleBase, d: { logement: string; echeances: readonly EcheanceEntretien[]; aujourdhui: string; rang?: number }): { objet: string; texte: string } {
  const limite = dateLimiteLigne({ echeances: [...d.echeances] });
  const lim = limite === null ? '[date à compléter]' : dateFr(limite);
  const liste = listeEntretiens(d.echeances, d.aujourdhui);
  const adresse = d.logement;
  const jours = Math.max(0, ...d.echeances.filter((e) => e.dateAnniversaire !== null)
    .map((e) => Math.round((Date.parse(`${d.aujourdhui}T12:00:00Z`) - Date.parse(`${e.dateAnniversaire}T12:00:00Z`)) / 86_400_000)));
  const nj = `${jours} jour${jours > 1 ? 's' : ''}`;
  const j = (x: string[]): string => x.join('\n\n');
  switch (cle) {
    case 'rappel': return { objet: `Entretien à prévoir — ${adresse}`, texte: j([
      `Votre bien situé ${adresse} est actuellement vacant. Tant qu’il n’est pas loué, l’entretien périodique des équipements suivants est à votre charge :`,
      liste,
      `Cet entretien doit être réalisé avant le ${lim} par un professionnel qualifié, et en tout état de cause avant l’entrée du prochain locataire. Nous vous remercions de prendre rendez-vous, puis de nous adresser la facture ou l’attestation d’entretien en réponse à ce mail : nous la conserverons dans le dossier du bien.`,
      'Un équipement bien entretenu fonctionne en toute sécurité et permet de remettre le bien en location dans de bonnes conditions. À l’inverse, un défaut d’entretien peut mettre en danger les futurs occupants, engager votre responsabilité en cas de sinistre et conduire votre assureur à refuser sa prise en charge.',
      'Nous restons à votre disposition pour toute question.',
      'Bien cordialement,']) };
    case 'relance': return { objet: `Relance — entretien à prévoir avant le ${lim} — ${adresse}`, texte: j([
      `Sauf erreur de notre part, nous n’avons pas encore reçu la facture ou l’attestation de l’entretien des équipements suivants de votre bien, situé ${adresse}, actuellement vacant :`,
      liste,
      `Nous vous rappelons que, tant que le bien n’est pas loué, cet entretien est à votre charge et qu’il doit être réalisé avant le ${lim} par un professionnel qualifié, et au plus tard avant l’entrée du prochain locataire. Si ce n’est pas déjà fait, nous vous invitons à prendre rendez-vous sans attendre, puis à nous transmettre la facture ou l’attestation en réponse à ce mail.`,
      'Ne pas réaliser cet entretien vous expose à des risques réels : pour la sécurité des futurs occupants, pour votre responsabilité en cas de sinistre, et pour la prise en charge par votre assurance, qui peut être refusée.',
      'Si l’entretien a déjà été réalisé, il vous suffit de nous envoyer la facture ou l’attestation en réponse à ce mail.',
      'Bien cordialement,']) };
    case 'depasse': return { objet: `URGENT — entretien non réalisé depuis le ${lim} — ${adresse}`, texte: j([
      `La date limite d’entretien des équipements suivants de votre bien, situé ${adresse}, actuellement vacant, est dépassée, et nous n’avons reçu aucune facture ni attestation :`,
      liste,
      'Tant que le bien n’est pas loué, cet entretien est à votre charge. Il y a désormais urgence : nous vous demandons de le faire réaliser au plus vite par un professionnel qualifié, et en tout cas avant l’entrée du prochain locataire, puis de nous adresser la facture ou l’attestation en réponse à ce mail.',
      'Tant que cet entretien n’est pas fait, la sécurité des futurs occupants n’est pas assurée. En cas de sinistre, votre responsabilité pourrait être engagée et votre assureur pourrait refuser sa prise en charge.',
      'Si l’entretien a été réalisé entre-temps, merci de nous transmettre la facture ou l’attestation sans délai en réponse à ce mail.',
      'Bien cordialement,']) };
    case 'depasse_2': return { objet: `2e RELANCE — entretien dépassé de ${nj} — ${adresse}`, texte: j([
      `Malgré notre précédent message, nous n’avons toujours reçu ni facture ni attestation pour l’entretien des équipements suivants de votre bien, situé ${adresse}, actuellement vacant :`,
      liste,
      `Le délai d’entretien est désormais dépassé de ${nj}. Tant que le bien n’est pas loué, cet entretien est à votre charge : nous vous demandons impérativement de le faire réaliser sans attendre par un professionnel qualifié, avant l’entrée du prochain locataire, et de nous en transmettre la preuve — facture ou attestation — en réponse à ce mail.`,
      'Nos relances ne cesseront qu’à réception de cette preuve.',
      'Nous vous rappelons qu’un équipement non entretenu met en jeu la sécurité des futurs occupants, que votre responsabilité pourrait être engagée en cas de sinistre et que votre assureur pourrait refuser sa prise en charge.',
      'Si l’entretien a été réalisé entre-temps, il vous suffit de nous adresser la facture ou l’attestation en réponse à ce mail.',
      'Bien cordialement,']) };
    case 'depasse_n': { const n = d.rang !== undefined && d.rang >= 3 ? d.rang : 3; return { objet: `Relance n°${n} — entretien toujours non justifié — ${adresse}`, texte: j([
      `Nous revenons vers vous une nouvelle fois : à ce jour, et malgré nos précédentes relances, l’entretien des équipements suivants de votre bien, situé ${adresse}, actuellement vacant, n’est toujours pas justifié :`,
      liste,
      `Le délai est dépassé de ${nj}. Tant que le bien n’est pas loué, cet entretien est à votre charge : nous vous demandons de le faire réaliser dans les plus brefs délais par un professionnel qualifié, avant l’entrée du prochain locataire, et de nous envoyer la facture ou l’attestation en réponse à ce mail.`,
      'Tant que nous n’aurons pas reçu cette preuve, nous continuerons à vous relancer, par mail et par téléphone.',
      'L’absence d’entretien compromet la sécurité des futurs occupants ; en cas de sinistre, votre responsabilité pourrait être engagée et votre assureur pourrait refuser sa prise en charge.',
      'Si l’entretien a été fait, merci de nous adresser la facture ou l’attestation sans délai en réponse à ce mail.',
      'Bien cordialement,']) }; }
    case 'appel_echange': return { objet: `Suite à notre échange téléphonique — entretien de votre bien, ${adresse}`, texte: j([
      'Je fais suite à notre échange téléphonique de ce jour et vous remercie pour votre disponibilité.',
      'Comme convenu, je vous adresse ce mail afin que vous puissiez nous transmettre facilement, en simple réponse, le justificatif (facture ou attestation) de l’entretien suivant de votre bien, actuellement vacant :',
      listeEntretiensAppel(d.echeances, d.aujourdhui),
      'Dès réception, nous mettrons le dossier du bien à jour : ce justificatif sera utile à l’entrée du prochain locataire.',
      'Nous restons à votre disposition pour tout complément d’information.']) };
    case 'appel_message': return { objet: `Entretien de votre bien — suite à notre appel, ${adresse}`, texte: j([
      'Nous avons tenté de vous joindre ce jour par téléphone, sans succès, et vous avons laissé un message.',
      'Notre appel concernait l’entretien suivant de votre bien, actuellement vacant : tant qu’il n’est pas loué, cet entretien est à votre charge et doit être réalisé par un professionnel qualifié avant l’entrée du prochain locataire :',
      listeEntretiensAppel(d.echeances, d.aujourdhui),
      'Ce rappel est fait avant tout dans votre intérêt. Un équipement bien entretenu fonctionne en toute sécurité pour les futurs occupants et permet de remettre le bien en location sans retard. En cas de sinistre ou d’incident, pouvoir présenter le justificatif de cet entretien vous protège : vous évitez que votre responsabilité soit mise en cause, et la prise en charge par votre assurance s’en trouve facilitée.',
      'Si cet entretien a déjà été effectué, il vous suffit de nous transmettre le justificatif (facture ou attestation) en réponse à ce mail : nous le conserverons dans le dossier du bien. Dans le cas contraire, nous vous invitons à prendre rendez-vous dès que possible, puis à nous l’adresser une fois l’intervention réalisée.',
      'Nous restons à votre disposition pour tout complément d’information, par retour de mail ou par téléphone.']) };
  }
}

/**
 * ══ 🔴🔴 « DEMANDE AU PROPRIÉTAIRE » — LE TEXTE EXACT D'ARNO (01/12/2026, 18h04) ═════════════════════════════════════════════════════════════════════════
 * Formule d'appel et signature ajoutées comme pour les autres ; {liste} = « — {entretien} » pour chaque entretien sans date. L'objet reçoit les entretiens
 * À SA place : « Entretien de votre bien — {entretiens} — date du dernier entretien, {adresse} » (pas la règle commune, qui les met avant l'adresse). PUR.
 */
/**
 * 🔴🔴 (Arno, 01/12/2026, 20h56) « La liste des équipements et la liste des informations demandées sont mélangées » : la ligne « Équipement concerné :
 * Chaudière » (« Équipements concernés : Chaudière et Ramonage » à partir de deux), EN GRAS dans le mail, puis la demande et ses deux tirets. PUR.
 */
const DEUX_INFORMATIONS = '— la date du dernier entretien réalisé ;\n— la périodicité d’entretien à respecter.';
const nombreEquipements = (es: readonly Pick<EcheanceEntretien, 'sorte' | 'nom'>[]): number => new Set(es.map((e) => libelleEntretien(e))).size;
export function ligneEquipementsConcernes(es: readonly Pick<EcheanceEntretien, 'sorte' | 'nom'>[]): string {
  return `${nombreEquipements(es) > 1 ? 'Équipements concernés' : 'Équipement concerné'} : ${nomsEntretiensObjet(es)}`;
}
/** Les modèles qui portent la ligne « Équipement(s) concerné(s) » (en gras dans le mail). PUR. */
export const MODELES_AVEC_EQUIPEMENTS: readonly CleModeleEntretien[] = ['p_demande', 'p_info_echange', 'p_info_message'];

function texteDemandeProprietaire(d: { logement: string; echeances: readonly EcheanceEntretien[] }): { objet: string; texte: string } {
  const noms = nomsEntretiensObjet(d.echeances);
  const plusieurs = nombreEquipements(d.echeances) > 1;
  return { objet: `Entretien de votre bien — ${noms !== '' ? `${noms} — ` : ''}date du dernier entretien, ${d.logement}`, texte: [
    // 🔴 (Arno, 01/12/2026, 20h56) les équipements, puis la demande : séparés
    `Dans le cadre de la gestion de votre bien situé ${d.logement}, nous assurons le suivi de l’entretien périodique de ses équipements.`,
    ligneEquipementsConcernes(d.echeances),
    `Afin de pouvoir nous assurer auprès de vos locataires du respect de leurs obligations d’entretien, nous vous serions reconnaissants de bien vouloir nous indiquer${plusieurs ? ', pour chacun' : ''} :\n${DEUX_INFORMATIONS}`, // « , pour chacun » sans virgule devant le deux-points
    'Sans indication contraire de votre part, nous retiendrons un entretien annuel, à renouveler chaque année à la date anniversaire du dernier entretien.',
    'Si vous disposez de la dernière facture ou attestation d’entretien, n’hésitez pas à nous la transmettre en réponse à ce mail : nous la conserverons dans le dossier de votre bien.',
    'Nous vous remercions par avance de votre retour et restons à votre disposition pour tout complément d’information.',
  ].join('\n\n') };
}

/**
 * ══ 🔴🔴 « SUITE À APPEL » AU PROPRIÉTAIRE, RECHERCHE D'INFORMATION — LES TEXTES EXACTS D'ARNO (01/12/2026, 19h48) ══════════════════════════════════════════
 * Formule d'appel et signature ajoutées comme pour les autres ; {liste} = « — {entretien} » pour chaque entretien sans date ; {entretiens} dans l'objet selon
 * la règle G2 (« échange » : juste avant l'adresse ; « message laissé » : à sa place, avant « suite à notre appel »). PUR.
 */
function texteInfoProprietaire(cle: 'p_info_echange' | 'p_info_message', d: { logement: string; echeances: readonly EcheanceEntretien[] }): { objet: string; texte: string } {
  const noms = nomsEntretiensObjet(d.echeances);
  const avecNoms = (x: string): string => (noms !== '' ? `${x} — ${noms}` : x);
  const plusieurs = nombreEquipements(d.echeances) > 1;
  if (cle === 'p_info_echange') return { objet: `${avecNoms('Suite à notre échange téléphonique — entretien de votre bien')} — ${d.logement}`, texte: [
    'Je fais suite à notre échange téléphonique de ce jour et vous remercie pour votre disponibilité.',
    // 🔴 (Arno, 01/12/2026, 20h56) les équipements, puis la demande : séparés
    `Comme convenu, je vous adresse ce mail afin que vous puissiez nous transmettre facilement, en simple réponse, deux informations concernant l’entretien de votre bien situé ${d.logement}.`,
    ligneEquipementsConcernes(d.echeances),
    `${plusieurs ? 'Pour chacun, merci de nous indiquer' : 'Merci de nous indiquer'} :\n${DEUX_INFORMATIONS}`,
    'Sans indication contraire de votre part, nous retiendrons un entretien annuel, à renouveler chaque année à la date anniversaire du dernier entretien.',
    'Si vous disposez de la dernière facture ou attestation d’entretien, n’hésitez pas à nous la joindre : nous la conserverons dans le dossier de votre bien. Ces informations nous permettront de nous assurer auprès de vos locataires du respect de leurs obligations d’entretien.',
    'Nous restons à votre disposition pour tout complément d’information.',
  ].join('\n\n') };
  return { objet: `${avecNoms('Entretien de votre bien')} — suite à notre appel, ${d.logement}`, texte: [
    'Nous avons tenté de vous joindre ce jour par téléphone, sans succès, et vous avons laissé un message.',
    // 🔴 (Arno, 01/12/2026, 20h56) les équipements, puis la demande : séparés
    `Notre appel concernait le suivi de l’entretien périodique de votre bien situé ${d.logement}.`,
    ligneEquipementsConcernes(d.echeances),
    `Afin de pouvoir nous assurer auprès de vos locataires du respect de leurs obligations d’entretien, nous vous serions reconnaissants de bien vouloir nous indiquer${plusieurs ? ', pour chacun,' : ''} en réponse à ce mail :\n${DEUX_INFORMATIONS}`,
    'Ce suivi est fait dans votre intérêt. Un équipement régulièrement entretenu préserve la sécurité des occupants et la bonne conservation de votre bien. En cas de sinistre, le justificatif d’entretien facilite également le règlement du dossier.',
    'Sans indication contraire de votre part, nous retiendrons un entretien annuel, à renouveler chaque année à la date anniversaire du dernier entretien. Si vous disposez de la dernière facture ou attestation d’entretien, n’hésitez pas à nous la transmettre : nous la conserverons dans le dossier de votre bien.',
    'Nous restons à votre disposition pour tout complément d’information, par retour de mail ou par téléphone.',
  ].join('\n\n') };
}

/**
 * ══ 🔴🔴 « JUSTIFICATIF REÇU » — PRÉVENIR (FACULTATIF) : LES DEUX TEXTES EXACTS D'ARNO (01/12/2026, 20h23) ═══════════════════════════════════════════════
 * Formule d'appel et signature ajoutées comme pour les autres ; {liste} = « — {entretien} (entretien réalisé le JJ/MM/AAAA) » pour chaque entretien coché ;
 * {prochaine} = la nouvelle échéance calculée (la plus proche s'il y en a plusieurs) ; {entretiens} dans l'objet (règle G2, à sa place). Bien vacant : pas de
 * remerciement au locataire, et « auprès de votre locataire » devient « jusqu'à l'entrée du prochain locataire ». PUR.
 */
export interface EntretienRealise { sorte: EcheanceEntretien['sorte']; nom: string | null; dateRealisation: string }
const listeRealises = (rs: readonly EntretienRealise[]): string => rs.map((r) => `— ${libelleEntretien(r)} (entretien réalisé le ${dateFr(r.dateRealisation)})`).join('\n');
export function texteRemerciementLocataire(d: { logement: string; realises: readonly EntretienRealise[]; prochaine: string }): { objet: string; texte: string } {
  const noms = enumererEntretiens(d.realises.map((r) => libelleEntretien(r)));
  return { objet: `Entretien de votre logement — ${noms !== '' ? `${noms} — ` : ''}justificatif bien reçu, ${d.logement}`, texte: [
    'Nous vous remercions pour l’envoi du justificatif de l’entretien suivant, que nous avons bien reçu :',
    listeRealises(d.realises),
    `Votre dossier est désormais à jour sur ce point. Nous reviendrons vers vous à l’approche de la prochaine échéance, prévue avant le ${dateFr(d.prochaine)}.`,
    'Nous restons à votre disposition pour tout complément d’information.',
  ].join('\n\n') };
}
export function texteInformationProprietaire(d: { logement: string; realises: readonly EntretienRealise[]; prochaine: string; vacant: boolean }): { objet: string; texte: string } {
  const noms = enumererEntretiens(d.realises.map((r) => libelleEntretien(r)));
  return { objet: `Entretien de votre bien — ${noms !== '' ? `${noms} — ` : ''}entretien réalisé, ${d.logement}`, texte: [
    `Nous vous informons que l’entretien suivant de votre bien situé ${d.logement} a bien été réalisé, et que nous avons reçu le justificatif correspondant :`,
    listeRealises(d.realises),
    `Ce justificatif est conservé dans le dossier de votre bien. Le prochain entretien est prévu avant le ${dateFr(d.prochaine)} : nous en assurerons le suivi ${d.vacant ? 'jusqu’à l’entrée du prochain locataire' : 'auprès de votre locataire'}.`,
    'Nous restons à votre disposition pour tout complément d’information.',
  ].join('\n\n') };
}
