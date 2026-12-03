import { libelleEntretien } from './entretien';
import { statutEcheance, type EcheanceEntretien, type LigneEntretien } from './suiviEntretien';
import { cleModeleReglage, plafondDuDestinataire, dansLeCreneau, jourDuPremierEnvoi, jourDuProchainPassageRegle, REGLAGES_PAR_DEFAUT, type ReglagesSuivi } from '../suivis/reglagesSuivis';
import { texteModeleEntretien, type CleModeleEntretien } from './mailEntretien';
import { texteDuModele, type Bibliotheque } from '../suivis/modelesMail';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS, LOT E3 — LE RAPPEL AUTOMATIQUE À J-45 : LES RÈGLES (Arno, 01/12/2026, 11h34). PUR. ═════════════════════════════════════
 * « un mail envoyé 1 mois et demi avant la date anniversaire saisie dans le formulaire du bien ». Décisions d'Arno :
 *   · J-45, un JOUR OUVRÉ, entre 9 h et 11 h (Paris) ; J-45 un samedi, un dimanche ou un jour férié → le jour ouvré suivant ;
 *   · UNE SEULE FOIS par échéance (entretien + date anniversaire) et par locataire — la trace est posée en base AVANT l'envoi ;
 *   · plusieurs entretiens du même bien dans la même fenêtre de 45 jours → UN mail par locataire, qui les cite tous ;
 *   · jamais pour une date déjà passée (la ligne est en « Entretien dépassé » : le modèle « Entretien dépassé — urgence », à la main) ;
 *   · jamais sans adresse e-mail (la ligne le dit : « adresse e-mail manquante ») ;
 *   · colocation : un mail par colocataire (une ligne chacun), jamais un mail commun.
 */
// 🔴🔴 (Arno, 03/12/2026) « Plus AUCUN délai ni date en dur » : J-45, le créneau 9 h-11 h, le report au jour ouvré et le modèle sont les RÉGLAGES du suivi
//    (Paramètres Location › Suivis › Entretiens, migration 541) ; leurs valeurs par défaut sont celles d'avant (`REGLAGES_PAR_DEFAUT.entretiens`).
export const AUTEUR_RAPPEL_AUTO = 'Rappel automatique des entretiens';

// 🔴🔴 (Arno, 01/12/2026, 21h28) le calendrier et le jour du rappel : le moteur commun des suivis (mêmes fonctions, mêmes noms)
export { ajouterJours, estJourOuvre, joursFeries, jourOuvreAPartirDe, paques } from '../suivis/moteurSuivi';

const DEFAUT = REGLAGES_PAR_DEFAUT.entretiens;
/** Le jour d'envoi du rappel d'une échéance : J-x (réglé ; 45 par défaut), reporté au jour ouvré suivant si la case est cochée. PUR. */
export const jourDuRappel = (dateAnniversaire: string, r: ReglagesSuivi = DEFAUT): string => jourDuPremierEnvoi(dateAnniversaire, r);

/** Le créneau d'envoi réglé (par défaut : un jour ouvré, de 9 h à 11 h, Paris). PUR. */
export const dansLaFenetre = (m: { jour: string; heure: number }, r: ReglagesSuivi = DEFAUT): boolean => dansLeCreneau(m, r);

/** Le jour du prochain passage qui enverra : aujourd'hui si le créneau n'est pas passé, sinon le prochain jour d'envoi. PUR. */
export const jourDuProchainPassage = (m: { jour: string; heure: number }, r: ReglagesSuivi = DEFAUT): string => jourDuProchainPassageRegle(m, r);

/** La trace d'une échéance pour un locataire (la clé de l'index unique de la 529). PUR. */
export const cleTrace = (locataireId: number | string, entretienId: number, dateAnniversaire: string): string => `${locataireId}:${entretienId}:${dateAnniversaire}`;
/** 🔴 (16h20) la personne d'une ligne dans les traces : « 12 » (locataire) ou « p12 » (propriétaire d'un bien vacant). PUR. */
export const personneDeLigne = (l: Pick<LigneEntretien, 'pour' | 'locataire'>): string => `${l.pour === 'proprietaire' ? 'p' : ''}${l.locataire.locataireId}`;

export type RaisonIgnore = 'adresse_manquante' | 'date_depassee' | 'plafond';
export const LIBELLES_RAISON: Record<RaisonIgnore, string> = {
  adresse_manquante: 'adresse e-mail manquante',
  date_depassee: 'date anniversaire dépassée : le modèle « Entretien dépassé — urgence » est à envoyer à la main',
  // 🔴🔴 (Arno, 03/12/2026) le plafond anti-harcèlement
  plafond: 'premier mail non envoyé : plafond de mails atteint pour ce destinataire',
};
export interface RappelPrevu {
  cle: string; lotId: number; locataireId: number; pour?: 'proprietaire'; logement: string; locataire: string; a: string[];
  echeances: EcheanceEntretien[]; objet: string; texte: string;
  /** 🔴 (03/12/2026) le modèle du premier mail (réglé), noté avec le mail */ modele: string;
  /** 🔴🔴 (04/12/2026) pourquoi ce destinataire (noté au journal des envois) */ motifDestinataire?: string;
}
export interface IgnorePrevu { cle: string; logement: string; locataire: string; raison: RaisonIgnore; entretiens: string[] }

/**
 * LE PLAN D'UN PASSAGE (le jour `jour`) : pour chaque ligne (bien × locataire), les échéances DUES (leur jour de rappel est arrivé), pas encore passées, sans
 * trace → UN mail qui les cite toutes ; les ignorées et pourquoi (une échéance dépassée sans rappel, une adresse manquante). PUR.
 */
export function planDuPassage(lignes: readonly LigneEntretien[], jour: string, traces: ReadonlySet<string>, r: ReglagesSuivi = DEFAUT,
  /** 🔴 (03/12/2026) la bibliothèque du suivi : un modèle modifié ou ajouté prend son texte enregistré ; sinon le texte du code */ biblio: Bibliotheque | null = null): { rappels: RappelPrevu[]; ignores: IgnorePrevu[] } {
  const rappels: RappelPrevu[] = []; const ignores: IgnorePrevu[] = [];
  // 🔴🔴 (Arno, 04/12/2026) un sujet = un seul destinataire : le premier mail déjà parti à l'AUTRE type de destinataire (locataire ↔ propriétaire) pour cette
  //    échéance ne repart pas — la chaîne continue, rien n'est doublé
  const tracesParType = new Set([...traces].map((t) => { const [p, ...reste] = t.split(':'); return `${p.startsWith('p') ? 'p' : 'l'}:${reste.join(':')}`; }));
  const dejaAutre = (l: LigneEntretien, e: EcheanceEntretien): boolean => e.dateAnniversaire !== null &&
    tracesParType.has(`${l.pour === 'proprietaire' ? 'l' : 'p'}:${e.entretienId}:${e.dateAnniversaire}`);
  for (const l of lignes) {
    // 🔴 (16h59) « Propriétaire à renseigner » : personne à qui écrire — aucun rappel
    if (l.sansDestinataire === true) continue;
    const logement = l.logement ?? `Bien ${l.lotId}`;
    const sansTrace = l.echeances.filter((e): e is EcheanceEntretien & { dateAnniversaire: string } =>
      e.dateAnniversaire !== null && !traces.has(cleTrace(personneDeLigne(l), e.entretienId, e.dateAnniversaire)) && !dejaAutre(l, e) && jourDuRappel(e.dateAnniversaire, r) <= jour);
    const depassees = sansTrace.filter((e) => statutEcheance(e, jour) === 'depasse');
    const dues = sansTrace.filter((e) => statutEcheance(e, jour) !== 'depasse');
    if (depassees.length > 0) ignores.push({ cle: l.cle, logement, locataire: l.locataire.nom, raison: 'date_depassee', entretiens: depassees.map((e) => libelleEntretien(e)) });
    if (dues.length === 0) continue;
    if (l.locataire.emails.length === 0) { ignores.push({ cle: l.cle, logement, locataire: l.locataire.nom, raison: 'adresse_manquante', entretiens: dues.map((e) => libelleEntretien(e)) }); continue; }
    // 🔴🔴 (Arno, 03/12/2026) le plafond anti-harcèlement : atteint, pas de premier mail automatique
    if (plafondDuDestinataire(l.mails ?? [], jour, r).atteint) { ignores.push({ cle: l.cle, logement, locataire: l.locataire.nom, raison: 'plafond', entretiens: dues.map((e) => libelleEntretien(e)) }); continue; }
    // 🔴 (16h20) le propriétaire d'un bien vacant : son modèle « Rappel d'entretien (propriétaire) » ; 🔴 (03/12/2026) le modèle réglé (« Rappel d'entretien » par défaut)
    const cleM = cleModeleReglage('entretiens', r.modelePremier, l.pour === 'proprietaire' ? 'proprietaire' : 'locataire');
    const m = biblio === null ? texteModeleEntretien(cleM as CleModeleEntretien, { logement, echeances: dues, aujourdhui: jour })
      : texteDuModele('entretiens', cleM, { logement, echeances: dues, aujourdhui: jour }, biblio) ?? texteModeleEntretien('rappel', { logement, echeances: dues, aujourdhui: jour });
    rappels.push({ cle: l.cle, lotId: l.lotId, locataireId: l.locataire.locataireId, ...(l.pour === 'proprietaire' ? { pour: 'proprietaire' as const } : {}), logement, locataire: l.locataire.nom, a: [...l.locataire.emails],
      echeances: dues, objet: m.objet, texte: m.texte, modele: cleModeleReglage('entretiens', r.modelePremier, l.pour === 'proprietaire' ? 'proprietaire' : 'locataire'),
      ...((l as { motifDestinataire?: string }).motifDestinataire !== undefined ? { motifDestinataire: (l as { motifDestinataire?: string }).motifDestinataire } : {}) });
  }
  return { rappels, ignores };
}

/** La clé d'idempotence de l'envoi d'un rappel : une par ligne et par jour (rejouer le même jour ne double rien). PUR. */
export const cleEnvoiRappel = (lotId: number, locataireId: number | string, jour: string): string => `entretien-rappel-auto:${lotId}:${locataireId}:${jour}`;
