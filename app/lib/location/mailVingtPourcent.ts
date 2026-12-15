/**
 * ══ 🔴🔴 « ENVOYER UN MAIL » DEPUIS L'ÉCRAN « 20 % À RESTITUER » (Arno, 25/11/2026) — MODULE PUR. ═══════════════════════════════════════════════════
 *
 * Arno : « Règle maintenue : un mail par locataire (jamais deux locataires dans le même mail, jamais l'adresse d'un client visible d'un autre
 * client) » ; décision 2A du 25/11/2026 : un module par locataire, contrôle À L'ÉCRAN et AU SERVEUR (seulement pour les mails partis de cet écran).
 * La règle, ici, est la même pour les deux : un mail qui touche une adresse d'un locataire de la sortie
 *   · ne touche aucun AUTRE locataire de la sortie ;
 *   · et ne part qu'à ce locataire (ses propres adresses, aucune autre).
 * Les mails sans locataire (syndic, propriétaire(s), syndic avec propriétaire(s) en copie — modèles validés par Arno) ne sont pas concernés.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */

import { libelleEtage } from './locationBien';
import { decouperAdresses } from '../gestion/redaction';
import { estAdresseInterne } from '../gestion/adresseInterne';
import type { GroupeSuggestions, SuggestionAdresse } from '../gestion/suggestionsBien';

export const MOTIF_DEUX_LOCATAIRES = 'Un mail par locataire : ce message s’adresse à plusieurs locataires. Écrivez à chacun séparément.';
export const MOTIF_LOCATAIRE_PAS_SEUL = 'Un mail adressé à un locataire part à lui seul : retirez les autres destinataires (aucun client ne voit l’adresse d’un autre).';

const norme = (x: string): string => x.trim().toLowerCase();

/**
 * ══ 🔴🔴 (Arno, 03/12/2026, choix a) LES RÉPONSES ÉCHAPPENT À LA RÈGLE — tant qu'elles ne révèlent AUCUNE adresse ═══════════════════════════════════
 * « Les réponses — « Répondre » et « Répondre à tous » — échappent à la règle « un mail par locataire » du 25/11 quand leurs destinataires sont exactement
 * ceux qui étaient VISIBLES sur le mail d'origine (expéditeur, À, Cc) : ces personnes se voyaient déjà, aucune adresse nouvelle n'est révélée. La règle reste
 * entière pour les mails neufs et les modèles […] et elle s'applique de nouveau dès qu'on AJOUTE à la main […] un locataire ou un propriétaire qui n'était
 * pas sur le mail d'origine : dans ce cas l'envoi est refusé avec un message clair qui dit qui retirer. « Transférer » reste soumis à la règle. »
 * `voie` : celle du brouillon ; `visibles` : les adresses VISIBLES du mail d'origine (`adressesVisibles`) — à l'écran, celles du mail affiché ; au serveur,
 * celles RELUES en base (jamais une liste du navigateur). `null` : pas une réponse, ou mail d'origine illisible → la règle entière.
 */
export interface ReponseAuMail { voie: string | null; visibles: readonly string[] | null }
const VOIES_REPONSE: readonly string[] = ['repondre', 'repondre_tous'];
/** Les adresses VISIBLES d'un mail (expéditeur, Répondre-à, À, Cc — jamais la Cci) ; À / Cc inconnus : la liste fondue d'avant. PUR. */
export function adressesVisibles(m: { de: string | null; repondreA?: readonly { adresse: string }[] | null; destA: readonly { adresse: string }[] | null;
  destCc: readonly { adresse: string }[] | null; destinatairesFondus?: string | null }): string[] {
  const detaille = m.destA != null || m.destCc != null;
  return [...new Set([m.de ?? '', ...(m.repondreA ?? []).map((x) => x.adresse), ...(detaille ? [...(m.destA ?? []), ...(m.destCc ?? [])].map((x) => x.adresse) : decouperAdresses(m.destinatairesFondus))]
    .map(norme).filter((x) => x !== ''))];
}
/** 🔴 (03/12/2026) À L'ÉCRAN : la voie du brouillon et les adresses visibles du mail auquel il répond (celui que la fenêtre cite). PUR. */
export function reponseDuBrouillon(b: { voie?: string | null; origineVoies?: { message: { de: string; destA?: readonly { adresse: string }[] | null;
  destCc?: readonly { adresse: string }[] | null; destReplyTo?: readonly { adresse: string }[] | null; destinatairesFondus?: string | null } } | null }): ReponseAuMail | null {
  const m = b.origineVoies?.message;
  if (m == null) return null;
  return { voie: b.voie ?? null, visibles: adressesVisibles({ de: m.de, repondreA: m.destReplyTo ?? null, destA: m.destA ?? null, destCc: m.destCc ?? null, destinatairesFondus: m.destinatairesFondus }) };
}
/** 🔴 (03/12/2026) le refus d'une réponse qui AJOUTE des adresses à celles du mail d'origine : il dit qui retirer. PUR. */
export const motifAjoutReponse = (ajoutees: readonly string[]): string => ajoutees.length === 1
  ? `Un mail par locataire : ${ajoutees[0]} n’était pas sur le mail d’origine. Retirez cette adresse pour répondre (une réponse ne révèle aucune adresse à quelqu’un de nouveau).`
  : `Un mail par locataire : ${ajoutees.join(', ')} n’étaient pas sur le mail d’origine. Retirez ces adresses pour répondre (une réponse ne révèle aucune adresse à quelqu’un de nouveau).`;

/**
 * Le refus (motif) ou `null`. `locataires` : les adresses de CHAQUE locataire de la sortie ; `destinataires` : À + Cc + Cci ; `reponse` : la voie et les
 * adresses visibles du mail d'origine (🔴 03/12/2026 : une réponse entre personnes qui se voyaient déjà passe). PUR.
 */
export function refusUnLocataireParMail(locataires: readonly (readonly string[])[], destinataires: readonly string[], reponse?: ReponseAuMail | null): string | null {
  const dest = [...new Set(destinataires.map(norme).filter((x) => x !== ''))];
  const visibles = reponse != null && reponse.visibles !== null && VOIES_REPONSE.includes(reponse.voie ?? '') ? new Set(reponse.visibles.map(norme)) : null;
  if (visibles !== null) {
    // nos propres adresses (collègues, boîtes) ajoutées en copie ne révèlent rien à un tiers : seules les AUTRES comptent comme ajoutées — sauf si l'une
    //    d'elles est celle d'un locataire ou d'un propriétaire de la ligne (des fiches portent nos adresses : c'est alors un CLIENT ajouté)
    const deClient = (d: string): boolean => locataires.some((g) => g.some((x) => norme(x) === d));
    const ajoutees = dest.filter((d) => !visibles.has(d) && (!estAdresseInterne(d) || deClient(d)));
    if (ajoutees.length === 0) return null; // ils se voyaient déjà : aucune adresse révélée
    // une adresse ajoutée : la règle entière ; si elle refuse, le motif dit QUI retirer (les ajoutées — sans elles, la réponse repasse)
    return refusUnLocataireParMail(locataires, destinataires) === null ? null : motifAjoutReponse(ajoutees);
  }
  const touches = locataires.map((ad) => new Set(ad.map(norme).filter((x) => x !== ''))).filter((s) => dest.some((d) => s.has(d)));
  if (touches.length > 1) return MOTIF_DEUX_LOCATAIRES;
  if (touches.length === 1 && dest.some((d) => !touches[0].has(d))) return MOTIF_LOCATAIRE_PAS_SEUL;
  return null;
}

/**
 * La marque qu'un mail est parti de l'écran « 20 % à restituer » (lue STRICTEMENT par le serveur : un entier positif) ; 🔴 (25/11/2026) et le modèle choisi
 * (l'un des quatre, sinon `null` = message libre). PUR.
 */
export function marqueVingtPourcent(x: unknown): { sortieId: number; modele: CleMarqueVingt | null; demande?: InfoVingt[] } | null {
  if (x === null || typeof x !== 'object') return null;
  const id = (x as { sortieId?: unknown }).sortieId;
  const m = (x as { modele?: unknown }).modele;
  const modele = typeof m === 'string' && [...MODELES_VINGT, ...MODELES_RESTITUTION].some((c) => c.cle === m) ? (m as CleMarqueVingt) : null;
  // 🔴 (Arno, 30/11/2026, 16h39) ce que le mail d'un modèle de demande DEMANDE (relu par le serveur à l'envoi)
  const d = (x as { demande?: unknown }).demande;
  const demande = Array.isArray(d) ? [...new Set(d.filter((v): v is InfoVingt => v === 'ago' || v === 'cloture'))] : undefined;
  if (!(typeof id === 'number' && Number.isInteger(id) && id > 0)) return null;
  return { sortieId: id, modele, ...(demande !== undefined ? { demande } : {}) };
}

// ══ 🔴🔴 Arno (30/11/2026, 16h39) — « DEMANDER UNIQUEMENT LES INFORMATIONS QUI NOUS MANQUENT » ════════════════════════════════════════════════════════
/**
 * « Ces mails ont pour objectif de récupérer 2 informations distinctes, par contre si on a déjà l'une des deux informations il ne faut pas la
 * redemander dans le mail. » ① la date de la prochaine AGO ; ② la date de clôture des comptes (date d'arrêté de l'exercice) de la copropriété.
 * « Déjà connue » = une date OFFICIELLE de la fiche de la copropriété : l'AGO qui compte est officielle (une AGO projetée, ou « à confirmer », MANQUE) ;
 * la date d'arrêté des comptes est renseignée (aucun exercice n'est déduit par défaut). UNE fonction pour tous les modèles de demande de l'écran,
 * appelée par le serveur à l'aperçu ET à l'envoi. PUR.
 * 🔴🔴 (Arno, 15/12/2026, 15h29) « Cette fonction ne concerne que l'information sur la date anniversaire de clôture des comptes ; pour les demandes de
 * dernière AGO et d'AGO à venir, laisser le choix à l'utilisateur. » Les modèles ne s'adaptent plus qu'à la CLÔTURE : un modèle « prochaine AGO » demande
 * toujours la date de la prochaine AGO (plus de variante « clôture seule »), aucun modèle n'est retiré de la liste, et seule la clôture est revérifiée à
 * l'envoi. La note du module dit seulement que la clôture connue ne sera pas demandée (réponse d'Arno du 15/12 : `NOTE_CLOTURE_CONNUE`).
 */
export type InfoVingt = 'ago' | 'cloture';
export interface InfosADemander { ago: boolean; cloture: boolean }
export function infosADemander(l: { arrete: unknown; suivi: { etat: string; ago?: { statut: string } } }): InfosADemander {
  const agoOfficielle = l.suivi.etat === 'ok' && l.suivi.ago?.statut === 'officielle';
  return { ago: !agoOfficielle, cloture: l.arrete === null || l.arrete === undefined };
}
export const listeDemande = (i: InfosADemander): InfoVingt[] => [...(i.ago ? ['ago' as const] : []), ...(i.cloture ? ['cloture' as const] : [])];
/** Les modèles « date de la prochaine AGO » (a, b, c). */
export const MODELES_PROCHAINE_AGO: readonly CleModeleVingt[] = ['syndic', 'proprietaire', 'syndic_copie'];
/** 🔴🔴 (Arno, 15/12/2026, 15h29) les modèles « date de la dernière AGO » (mêmes destinataires que a, b, c). */
export const MODELES_DERNIERE_AGO: readonly CleModeleVingt[] = ['syndic_derniere', 'proprietaire_derniere', 'syndic_copie_derniere'];
/** Les modèles qui DEMANDENT des informations (les six) ; d (restitution au locataire) et les mails de « Faire restitution » ne demandent rien. */
export const MODELES_DE_DEMANDE: readonly CleModeleVingt[] = [...MODELES_PROCHAINE_AGO, ...MODELES_DERNIERE_AGO];
/** 🔴🔴 (réponse d'Arno, 15/12/2026) la note du module, reformulée pour dire vrai : « Quand la clôture est connue : « Date de clôture des comptes déjà
 *  connue : elle ne sera pas demandée. » Quand elle est inconnue : pas de note. » (elle disait « Les deux informations sont déjà connues : rien à demander »). */
export const NOTE_CLOTURE_CONNUE = 'Date de clôture des comptes déjà connue : elle ne sera pas demandée.';
/**
 * Les modèles proposés dans le module : TOUS, toujours. 🔴🔴 (Arno, 15/12/2026, 15h29) « les modèles existants restent, seul leur texte s'adapte » ; « pour
 * les demandes de dernière AGO et d'AGO à venir, laisser le choix à l'utilisateur » — le 30/11, les trois « prochaine AGO » étaient retirés de la liste
 * quand l'AGO officielle et la clôture étaient connues. Le libellé dit ce que chaque modèle demandera. PUR.
 */
export function modelesProposes(i: InfosADemander): { cle: CleModeleVingt; libelle: string }[] {
  return MODELES_VINGT.map((m) => ({ ...m, libelle: libelleModele(m.cle, i) }));
}
/**
 * Le libellé d'un modèle selon ce qu'il demande (« Syndic — date de la prochaine AGO et date de clôture des comptes »). 🔴🔴 (Arno, 15/12/2026, 15h29)
 * les six modèles de demande : « … et date de clôture des comptes » seulement si la copropriété ne l'a pas ; l'AGO (dernière ou prochaine) est le choix
 * de l'utilisateur : le libellé ne dépend plus de ce qu'on sait d'elle. PUR.
 */
export function libelleModele(cle: CleModeleVingt, i: InfosADemander): string {
  const base = MODELES_VINGT.find((m) => m.cle === cle)!.libelle;
  if (!MODELES_DE_DEMANDE.includes(cle)) return base;
  return i.cloture ? `${base} et date de clôture des comptes` : base;
}
/**
 * Ce que DEMANDE le mail d'un modèle (la marque relue par le serveur à l'envoi). 🔴🔴 (Arno, 15/12/2026) « prochaine AGO » : l'AGO toujours (le choix de
 * l'utilisateur) et la clôture si elle manque ; « dernière AGO » : la clôture si elle manque ; les autres : rien. PUR.
 */
export function demandeDuModele(cle: CleModeleVingt, i: InfosADemander): InfoVingt[] {
  if (!MODELES_DE_DEMANDE.includes(cle)) return [];
  return [...(MODELES_PROCHAINE_AGO.includes(cle) ? ['ago' as const] : []), ...(i.cloture ? ['cloture' as const] : [])];
}
/**
 * À L'ENVOI (serveur) : le mail d'un modèle de demande ne redemande JAMAIS une date de clôture saisie depuis l'aperçu — ce qu'il demande (la marque) est
 * comparé à ce qui manque MAINTENANT ; une clôture désormais connue → refus (rien n'est envoyé), avec le motif. `null` : conforme. PUR.
 * 🔴🔴 (Arno, 15/12/2026, 15h29) « Cette fonction ne concerne que l'information sur la date anniversaire de clôture des comptes » : une AGO enregistrée
 * depuis l'aperçu ne refuse plus l'envoi (demander l'AGO est le choix de l'utilisateur).
 */
export function refusDemandeDepassee(demande: readonly InfoVingt[] | undefined, maintenant: InfosADemander): string | null {
  if (demande === undefined || !demande.includes('cloture') || maintenant.cloture) return null;
  return 'La date de clôture des comptes a été enregistrée depuis l’ouverture du modèle : ce mail la redemanderait. Rechoisissez le modèle (il ne demandera que ce qui manque) ; rien n’a été envoyé.';
}

// ══ 🔴🔴 Arno (25/11/2026) — LES QUATRE MODÈLES (textes validés par Arno le 25/11/2026), au choix dans le module, modifiables avant envoi ══════════════
/**
 * a. « Syndic — date de la prochaine AGO » ; b. « Propriétaire — date de la prochaine AGO » ; c. « Syndic, propriétaire(s) en copie — … » (le modèle a,
 * le ou les propriétaires du bien automatiquement en copie) ; d. « Locataire — restitution du solde effectuée » (un module PAR LOCATAIRE : un mail
 * par locataire). Choisir un modèle sélectionne d'office les destinataires correspondants (modifiables). La formule d'appel et la signature sont
 * celles de nos autres mails (posées par le module). 🔴 (Arno, 25/11/2026) plus aucune phrase d'estimation de l'AGO ; a et c présentent le cabinet et le lot.
 */
export type CleModeleVingt = 'syndic' | 'proprietaire' | 'syndic_copie' | 'syndic_derniere' | 'proprietaire_derniere' | 'syndic_copie_derniere' | 'locataire';
export const MODELES_VINGT: readonly { cle: CleModeleVingt; libelle: string }[] = [
  { cle: 'syndic', libelle: 'Syndic — date de la prochaine AGO' },
  { cle: 'proprietaire', libelle: 'Propriétaire — date de la prochaine AGO' },
  { cle: 'syndic_copie', libelle: 'Syndic, propriétaire(s) en copie — date de la prochaine AGO' },
  // 🔴🔴 (Arno, 15/12/2026, 15h29) « 3 nouveaux modèles qui demandent uniquement la date de la dernière AGO […] qui s'est tenue pour cette copropriété »
  { cle: 'syndic_derniere', libelle: 'Syndic — date de la dernière AGO' },
  { cle: 'proprietaire_derniere', libelle: 'Propriétaire — date de la dernière AGO' },
  { cle: 'syndic_copie_derniere', libelle: 'Syndic, propriétaire(s) en copie — date de la dernière AGO' },
  { cle: 'locataire', libelle: 'Locataire — restitution du solde effectuée' },
];
/** 🔴 (Arno, 25/11/2026, 22h06, 518) les mails partis de la fenêtre « Faire restitution » (pas des modèles au choix du module : la fenêtre les écrit) */
export type CleRestitutionVingt = 'restitution_locataire' | 'restitution_partenaire';
export type CleMarqueVingt = CleModeleVingt | CleRestitutionVingt;
/** 🔴 (Arno, 25/11/2026, 22h51) le bandeau des échanges : « Envoyé depuis cette page — Locataire (ou Partenaire) — restitution du solde validée ». */
export const MODELES_RESTITUTION: readonly { cle: CleRestitutionVingt; libelle: string }[] = [
  { cle: 'restitution_locataire', libelle: 'Locataire — restitution du solde validée' },
  { cle: 'restitution_partenaire', libelle: 'Partenaire — restitution du solde validée' },
];
export const A_COMPLETER = '[à compléter]';

export interface DonneesModeleVingt {
  /** le logement : son adresse (la SEULE adresse dite dans les mails au syndic) */ logement: string;
  /** 🔴 (Arno, 25/11/2026) le NOM de la copropriété (fiche), cité seulement s'il diffère de l'adresse ; `null` : sans nom */ coproNom?: string | null;
  /** 🔴 (Arno, 25/11/2026) les numéros de lot (le bien, puis ses annexes : cave, parking…) ; vide : non renseignés */ numLots?: readonly string[];
  /** 🔴 (Arno, 25/11/2026) le bâtiment et l'étage (fiche du bien) ; `null` : non renseignés */ batiment?: string | null; etage?: string | null;
  /** la clôture de l'exercice concerné (AAAA-MM-JJ) ou `null` */ exercice: string | null;
  /** l'AGO qui compte, ou `null` (🔴 25/11/2026 : plus aucune phrase d'estimation, elle n'est plus lue par les textes) */ ago: { date: string; statut: 'officielle' | 'projetee' } | null;
  dateSortie: string;
  /** « Prénom NOM » de chaque locataire de la sortie (jamais nommé au syndic) */ locataires: readonly string[];
  /** « M. Prénom NOM » de chaque propriétaire du bien (civilité de la fiche) */ proprietaires: readonly string[];
  /** la restitution ENREGISTRÉE (sinon les champs sont « [à compléter] ») */ restitution?: { date: string; montantRestitue: number; montantRetenuCharges: number | null } | null;
  /** 🔴 (Arno, 30/11/2026) ce que les modèles de demande demandent (absent : la date de la prochaine AGO, comme avant) */ demander?: InfosADemander;
  /** 🔴🔴 (Arno, 15/12/2026) l'adresse de la copropriété (libellé, code postal, commune) ; absente : celle du bien (`logement`) */ coproAdresse?: string | null;
}

const dateFr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const euros = (n: number): string => n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[  ]/g, ' ');
const liste = (x: readonly string[]): string => (x.length <= 1 ? x.join('') : `${x.slice(0, -1).join(', ')} et ${x[x.length - 1]}`);
const exerciceDit = (e: string | null): string => (e === null ? 'concerné' : `clos le ${dateFr(e)}`);
const plat = (x: string): string => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * 🔴 (Arno, 25/11/2026) le nom de la copropriété À CITER : seulement s'il diffère de l'adresse du bien (ni l'adresse elle-même, ni une adresse qui la
 * contient), sans le mot « Résidence » en tête (jamais « résidence Résidence … ») ; `null` : « cette résidence ». PUR.
 */
export function nomDeResidence(nom: string | null | undefined, adresse: string): string | null {
  const n = (nom ?? '').trim().replace(/^r[ée]sidence\s+/i, '').trim();
  if (n === '') return null;
  const pn = plat(n); const pa = plat(adresse); const rue = plat(adresse.split(',')[0] ?? '');
  if (pn === '' || pa.startsWith(pn) || (rue !== '' && pn.includes(rue))) return null;
  return n;
}

/** « du lot n° 12 (bâtiment A, 3e étage) situé … » / « des lots n° 12 et 45 situés … » / « du lot situé … » : l'adresse UNE fois. PUR. */
function lotEtAdresse(d: DonneesModeleVingt): string {
  const lots = [...new Set((d.numLots ?? []).map((x) => x.trim()).filter((x) => x !== ''))];
  const precisions = [d.batiment != null && d.batiment.trim() !== '' ? `bâtiment ${d.batiment.trim()}` : null,
    d.etage != null && d.etage.trim() !== '' ? libelleEtage(d.etage.trim()) : null].filter((x): x is string => x !== null);
  const parenthese = precisions.length > 0 ? ` (${precisions.join(', ')})` : '';
  if (lots.length === 0) return `du lot${parenthese} situé ${d.logement}`;
  return lots.length === 1 ? `du lot n° ${lots[0]}${parenthese} situé ${d.logement}` : `des lots n° ${liste(lots)}${parenthese} situés ${d.logement}`;
}

/**
 * L'objet et le texte d'un modèle (sans formule d'appel ni signature : le module les pose). PUR.
 * 🔴🔴 Arno (25/11/2026) — plus aucune phrase d'estimation de l'AGO. a et c : « Nous sommes le cabinet CRITERIMMO, gestionnaire du lot n° … (bâtiment,
 * étage) situé [adresse], pour le compte de notre client …, copropriétaire dans la résidence [nom] (sinon « dans cet immeuble »), dont vous êtes le
 * syndic. » puis « Afin de finaliser […] nous avons besoin de connaître la date de la prochaine assemblée générale ordinaire, au cours de laquelle seront
 * approuvés les comptes de l'exercice clos le … » — l'ADRESSE UNE SEULE FOIS ; le nom de la copropriété seulement si son champ « nom » est renseigné et
 * diffère de l'adresse ; le locataire jamais nommé au syndic ; c : « … est en copie de ce mail. » avant les remerciements. b : 2e paragraphe réécrit,
 * copropriété nommée selon la même règle. L'objet des trois : « Date de la prochaine AGO — [adresse du bien] ».
 */
export function texteModeleVingt(cle: CleModeleVingt, d: DonneesModeleVingt): { objet: string; texte: string } {
  if (MODELES_DERNIERE_AGO.includes(cle)) return texteDerniereAgo(cle, d);
  const p = d.proprietaires;
  const plusieurs = p.length > 1;
  const clients = p.length === 0 ? 'de notre client' : plusieurs ? `de nos clients ${liste(p)}` : `de notre client ${p[0]}`;
  const residence = nomDeResidence(d.coproNom, d.logement);
  /* 🔴🔴 Arno (30/11/2026, 16h39) — « en fonction des informations déjà détenues on demande soit les deux informations, soit uniquement celle qui manque » ;
     🔴🔴 (Arno, 15/12/2026, 15h29) « Cette fonction ne concerne que l'information sur la date anniversaire de clôture des comptes ; pour les demandes de
     dernière AGO et d'AGO à venir, laisser le choix à l'utilisateur » : le modèle « prochaine AGO » demande TOUJOURS la date de la prochaine AGO, et la date
     de clôture seulement si elle manque (`demander.cloture` ; absent : la date de la prochaine AGO seule, le texte d'avant). */
  const deux = d.demander?.cloture === true;
  const objet = `${deux ? 'Date de la prochaine AGO et date de clôture des comptes' : 'Date de la prochaine AGO'} — ${d.logement}`;
  const clotureDite = 'la date de clôture des comptes (date d’arrêté de l’exercice) de la copropriété';
  const besoinSyndic = deux
    ? `nous avons besoin de connaître la date de la prochaine assemblée générale ordinaire, ainsi que ${clotureDite}.`
    : `nous avons besoin de connaître la date de la prochaine assemblée générale ordinaire, au cours de laquelle seront approuvés les comptes de l’exercice ${exerciceDit(d.exercice)}.`;
  const questionSyndic = deux ? 'Pourriez-vous nous indiquer ces deux dates, ou nous transmettre la convocation dès qu’elle sera disponible ?'
    : 'Pourriez-vous nous indiquer la date retenue, ou nous transmettre la convocation dès qu’elle sera disponible ?';
  const demandeSyndic = [
    `Nous sommes le cabinet CRITERIMMO, gestionnaire ${lotEtAdresse(d)}, pour le compte ${clients}, ${plusieurs ? 'copropriétaires' : 'copropriétaire'} ${residence === null ? 'dans cet immeuble' : `dans la résidence ${residence}`}, dont vous êtes le syndic.`,
    `Afin de finaliser la restitution du solde du dépôt de garantie de ${plusieurs ? 'leur' : 'son'} ancien locataire, ${besoinSyndic}`,
    questionSyndic,
  ];
  const fin = 'Nous vous remercions par avance et restons à votre disposition.';
  if (cle === 'syndic') return { objet, texte: [...demandeSyndic, fin].join('\n\n') };
  if (cle === 'syndic_copie') {
    const copie = p.length === 0 ? [] : [plusieurs ? `${liste(p)}, propriétaires, sont en copie de ce mail.` : `${p[0]}, propriétaire, est en copie de ce mail.`];
    return { objet, texte: [...demandeSyndic, ...copie, fin].join('\n\n') };
  }
  if (cle === 'proprietaire') {
    const coloc = d.locataires.length > 1;
    const qui = d.locataires.length === 0 ? 'votre locataire' : `${coloc ? 'vos locataires' : 'votre locataire'} ${liste(d.locataires)}`;
    // l'adresse est dans l'objet : le texte ne la répète pas ; la copropriété est nommée si elle a un nom distinct
    return {
      objet,
      texte: [
        `Suite au départ de ${qui} le ${dateFr(d.dateSortie)}, nous avons conservé 20 % de ${coloc ? 'leur' : 'son'} dépôt de garantie, dans l’attente de l’approbation des comptes de l’exercice ${exerciceDit(d.exercice)} par l’assemblée générale de la copropriété${residence === null ? '' : ` ${residence}`}.`,
        // 🔴 (Arno, 25/11/2026) le 2e paragraphe réécrit ; 🔴 (15/12/2026) la clôture n'y est demandée que si elle manque
        deux
          ? `Si vous avez reçu la convocation, ou si vous connaissez la date de la prochaine assemblée générale ordinaire, pourriez-vous nous la communiquer, ainsi que ${clotureDite} ? Cela nous permettra de procéder à la régularisation et à la restitution du solde dans les délais.`
          : 'Si vous avez reçu la convocation, ou si vous connaissez la date de la prochaine assemblée générale ordinaire, pourriez-vous nous la communiquer ? Cela nous permettra de procéder à la régularisation et à la restitution du solde dans les délais.',
        'Merci par avance.',
      ].join('\n\n'),
    };
  }
  // d. le locataire : la restitution enregistrée, sinon les champs à compléter
  const r = d.restitution ?? null;
  const montant = r === null ? `${A_COMPLETER} €` : `${euros(r.montantRestitue)} €`;
  const retenu = r === null
    ? ` Un montant de ${A_COMPLETER} € a été conservé au titre de la régularisation des charges (phrase à supprimer s’il n’y a pas de retenue).`
    : r.montantRetenuCharges !== null ? ` Un montant de ${euros(r.montantRetenuCharges)} € a été conservé au titre de la régularisation des charges.` : '';
  return {
    objet: `Restitution du solde de votre dépôt de garantie — ${d.logement}`,
    texte: [
      `Lors de votre départ du logement situé ${d.logement} le ${dateFr(d.dateSortie)}, 20 % de votre dépôt de garantie avaient été conservés dans l’attente de l’arrêté des comptes de la copropriété.`,
      `Les comptes ayant été approuvés, nous vous confirmons la restitution du solde le ${r === null ? A_COMPLETER : dateFr(r.date)}, pour un montant de ${montant}.${retenu}`,
      'Nous restons à votre disposition pour toute question et vous souhaitons une bonne continuation.',
    ].join('\n\n'),
  };
}

/** « du lot n° 12 (bâtiment A, 3e étage) » / « des lots n° 12 et 45 » / « d'un lot » : le bien, sans son adresse. PUR. */
function lotsDits(d: DonneesModeleVingt): string {
  const lots = [...new Set((d.numLots ?? []).map((x) => x.trim()).filter((x) => x !== ''))];
  const precisions = [d.batiment != null && d.batiment.trim() !== '' ? `bâtiment ${d.batiment.trim()}` : null,
    d.etage != null && d.etage.trim() !== '' ? libelleEtage(d.etage.trim()) : null].filter((x): x is string => x !== null);
  const parenthese = precisions.length > 0 ? ` (${precisions.join(', ')})` : '';
  if (lots.length === 0) return `d’un lot${parenthese}`;
  return lots.length === 1 ? `du lot n° ${lots[0]}${parenthese}` : `des lots n° ${liste(lots)}${parenthese}`;
}

/**
 * ══ 🔴🔴 (Arno, 15/12/2026, 15h29) LES TROIS MODÈLES « DERNIÈRE AGO » ═════════════════════════════════════════════════════════════════════════════════════════
 * « 3 nouveaux modèles qui demandent uniquement la date de la dernière AGO (assemblée générale ordinaire) qui s'est tenue pour cette copropriété (reprendre
 * l'adresse de la copropriété et son identité si elle a été saisie, ainsi que le nom du ou des propriétaires au nom duquel on fait cette demande) ; on peut
 * aussi demander s'ils ont connaissance de la prochaine AGO et aussi la date anniversaire de clôture des comptes (… ne demander que si cette information
 * n'est pas déjà connue dans notre système) ». L'adresse : celle de la copropriété, sinon celle du bien ; son nom, seulement s'il est saisi et distinct de
 * l'adresse ; les copropriétaires du bien, au nom desquels on écrit ; rien d'inventé. L'objet : « Date de la dernière AGO [et date de clôture des comptes] —
 * [adresse] ». PUR.
 */
function texteDerniereAgo(cle: CleModeleVingt, d: DonneesModeleVingt): { objet: string; texte: string } {
  const p = d.proprietaires;
  const plusieurs = p.length > 1;
  const clients = p.length === 0 ? 'de notre client' : plusieurs ? `de nos clients ${liste(p)}` : `de notre client ${p[0]}`;
  const adresse = (d.coproAdresse ?? '').trim() || d.logement;
  const residence = nomDeResidence(d.coproNom, adresse);
  const cloture = d.demander?.cloture === true;
  const copro = residence === null ? `de la copropriété située ${adresse}` : `de la résidence ${residence}, située ${adresse}`;
  const clotureDite = 'la date de clôture des comptes (date d’arrêté de l’exercice) de la copropriété';
  const objet = `Date de la dernière AGO${cloture ? ' et date de clôture des comptes' : ''} — ${adresse}`;
  const derniere = `la date de la dernière assemblée générale ordinaire qui s’est tenue pour cette copropriété${cloture ? `, ainsi que ${clotureDite}` : ''}`;
  if (cle === 'proprietaire_derniere') {
    const coloc = d.locataires.length > 1;
    const qui = d.locataires.length === 0 ? 'votre locataire' : `${coloc ? 'vos locataires' : 'votre locataire'} ${liste(d.locataires)}`;
    return {
      objet,
      texte: [
        `Suite au départ de ${qui} le ${dateFr(d.dateSortie)}, nous avons conservé 20 % de ${coloc ? 'leur' : 'son'} dépôt de garantie, dans l’attente de l’approbation des comptes par l’assemblée générale ${copro}.`,
        `Pourriez-vous nous communiquer ${derniere} ? Si vous avez connaissance de la date de la prochaine assemblée générale ordinaire, merci de nous l’indiquer également.`,
        'Cela nous permettra de procéder à la régularisation et à la restitution du solde dans les délais.',
        'Merci par avance.',
      ].join('\n\n'),
    };
  }
  const demandeSyndic = [
    `Nous sommes le cabinet CRITERIMMO, gestionnaire ${lotsDits(d)}, pour le compte ${clients}, ${plusieurs ? 'copropriétaires' : 'copropriétaire'} ${copro}, dont vous êtes le syndic.`,
    `Afin de finaliser la restitution du solde du dépôt de garantie de ${plusieurs ? 'leur' : 'son'} ancien locataire, nous avons besoin de connaître ${derniere}.`,
    'Avez-vous par ailleurs connaissance de la date de la prochaine assemblée générale ordinaire ? Si oui, pourriez-vous nous l’indiquer ?',
  ];
  const copie = cle === 'syndic_copie_derniere' && p.length > 0
    ? [plusieurs ? `${liste(p)}, propriétaires, sont en copie de ce mail.` : `${p[0]}, propriétaire, est en copie de ce mail.`] : [];
  return { objet, texte: [...demandeSyndic, ...copie, 'Nous vous remercions par avance et restons à votre disposition.'].join('\n\n') };
}

/**
 * Les destinataires sélectionnés d'office par un modèle — UN ENVOI PAR ÉLÉMENT : a. le syndic ; b. le ou les propriétaires ; c. le syndic, le ou les
 * propriétaires en copie ; d. chaque locataire seul (un mail par locataire, même en colocation ; un locataire sans adresse : un module à compléter). PUR.
 */
export function destinatairesModeleVingt(cle: CleModeleVingt, s: { syndics: readonly string[]; proprietaires: readonly string[]; locataires: readonly (readonly string[])[] }):
  { a: string[]; cc: string[]; locataire: number | null }[] {
  // 🔴🔴 (Arno, 15/12/2026) les modèles « dernière AGO » : les mêmes destinataires que leurs pendants « prochaine AGO »
  if (cle === 'syndic' || cle === 'syndic_derniere') return [{ a: [...s.syndics], cc: [], locataire: null }];
  if (cle === 'proprietaire' || cle === 'proprietaire_derniere') return [{ a: [...s.proprietaires], cc: [], locataire: null }];
  if (cle === 'syndic_copie' || cle === 'syndic_copie_derniere') return [{ a: [...s.syndics], cc: [...s.proprietaires], locataire: null }];
  const locs = s.locataires.length === 0 ? [[]] : s.locataires;
  return locs.map((ad, i) => ({ a: ad.length > 0 ? [ad[0]] : [], cc: [], locataire: s.locataires.length === 0 ? null : i }));
}

/**
 * ══ 🔴🔴 Décision d'Arno (25/11/2026) — « dans le module, ne propose comme locataire que le(s) locataire(s) sorti(s) de cette ligne, jamais le nouveau
 * locataire du logement ». Les suggestions du bien (`/biens/[id]/ecrire`) proposent les occupants ACTUELS du lot (`locataire`) et tous ses anciens
 * (`ancien_locataire`) : après une relocation, le nouveau locataire y serait. Ici : toute adresse d'un locataire (actuel ou ancien) qui n'est pas une
 * adresse d'un locataire SORTI de la ligne disparaît de TOUS les groupes (« vu dans N mails » compris) ; les locataires sortis manquants sont ajoutés
 * (« Locataire sorti »). Propriétaires, syndic, immeuble : inchangés. PUR.
 */
export function suggestionsDeLaSortie(groupes: readonly GroupeSuggestions[], sortis: ReadonlyArray<{ nom: string; emails: readonly string[] }>): GroupeSuggestions[] {
  const cle = (a: string): string => a.trim().toLowerCase();
  const permises = new Set(sortis.flatMap((x) => x.emails.map(cle)));
  const ecartees = new Set(groupes.flatMap((g) => g.lignes)
    .filter((x) => (x.ton === 'locataire' || x.ton === 'ancien_locataire') && !permises.has(cle(x.adresse))).map((x) => cle(x.adresse)));
  const out = groupes.map((g) => ({ ...g, lignes: g.lignes.filter((x) => !ecartees.has(cle(x.adresse))) }));
  const presentes = new Set(out.flatMap((g) => g.lignes.map((x) => cle(x.adresse))));
  const ajout: SuggestionAdresse[] = sortis.flatMap((x) => x.emails.filter((a) => !presentes.has(cle(a))).map((adresse) => ({
    adresse, nom: x.nom, role: 'Locataire sorti', ton: 'ancien_locataire' as const, propre: true, civilite: null, nomFamille: null })));
  if (ajout.length === 0) return out;
  const i = out.findIndex((g) => g.cle === 'clients');
  if (i < 0) return [{ cle: 'clients', titre: 'Clients de l’agence', lignes: ajout }, ...out];
  out[i] = { ...out[i], lignes: [...out[i].lignes, ...ajout] };
  return out;
}
