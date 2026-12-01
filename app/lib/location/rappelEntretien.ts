import { libelleEntretien } from './entretien';
import { JOURS_ALERTE_ENTRETIEN, statutEcheance, type EcheanceEntretien, type LigneEntretien } from './suiviEntretien';
import { texteModeleEntretien } from './mailEntretien';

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
export const HEURE_DEBUT_RAPPEL = 9;
export const HEURE_FIN_RAPPEL = 11;
export const AUTEUR_RAPPEL_AUTO = 'Rappel automatique des entretiens';

const jourUtc = (d: string): Date => new Date(`${d}T12:00:00Z`);
const texte = (d: Date): string => d.toISOString().slice(0, 10);
export const ajouterJours = (d: string, n: number): string => { const x = jourUtc(d); x.setUTCDate(x.getUTCDate() + n); return texte(x); };

/** Le dimanche de Pâques (algorithme grégorien anonyme, dit de Meeus/Jones/Butcher). PUR. */
export function paques(annee: number): string {
  const a = annee % 19; const b = Math.floor(annee / 100); const c = annee % 100;
  const d = Math.floor(b / 4); const e = b % 4; const f = Math.floor((b + 8) / 25); const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30; const i = Math.floor(c / 4); const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7; const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31); const jour = ((h + l - 7 * m + 114) % 31) + 1;
  return `${annee}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
}

/** Les 11 jours fériés nationaux (métropole) d'une année. PUR. */
export function joursFeries(annee: number): Set<string> {
  const p = paques(annee);
  const fixes = ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'].map((x) => `${annee}-${x}`);
  return new Set([...fixes, ajouterJours(p, 1) /* lundi de Pâques */, ajouterJours(p, 39) /* Ascension */, ajouterJours(p, 50) /* lundi de Pentecôte */]);
}

/** Un jour ouvré : du lundi au vendredi, hors jour férié. PUR. */
export function estJourOuvre(d: string): boolean {
  const s = jourUtc(d).getUTCDay();
  return s !== 0 && s !== 6 && !joursFeries(Number(d.slice(0, 4))).has(d);
}

/** Le premier jour ouvré à partir de `d` (inclus). PUR. */
export function jourOuvreAPartirDe(d: string): string {
  let j = d;
  for (let i = 0; i < 15 && !estJourOuvre(j); i += 1) j = ajouterJours(j, 1);
  return j;
}

/** Le jour d'envoi du rappel d'une échéance : J-45, reporté au jour ouvré suivant. PUR. */
export const jourDuRappel = (dateAnniversaire: string): string => jourOuvreAPartirDe(ajouterJours(dateAnniversaire, -JOURS_ALERTE_ENTRETIEN));

/** La fenêtre d'envoi : un jour ouvré, de 9 h à 11 h (Paris). PUR. */
export const dansLaFenetre = (m: { jour: string; heure: number }): boolean => estJourOuvre(m.jour) && m.heure >= HEURE_DEBUT_RAPPEL && m.heure < HEURE_FIN_RAPPEL;

/** Le jour du prochain passage qui enverra : aujourd'hui si la fenêtre n'est pas passée et le jour ouvré, sinon le jour ouvré suivant. PUR. */
export function jourDuProchainPassage(m: { jour: string; heure: number }): string {
  if (estJourOuvre(m.jour) && m.heure < HEURE_FIN_RAPPEL) return m.jour;
  return jourOuvreAPartirDe(ajouterJours(m.jour, 1));
}

/** La trace d'une échéance pour un locataire (la clé de l'index unique de la 529). PUR. */
export const cleTrace = (locataireId: number | string, entretienId: number, dateAnniversaire: string): string => `${locataireId}:${entretienId}:${dateAnniversaire}`;
/** 🔴 (16h20) la personne d'une ligne dans les traces : « 12 » (locataire) ou « p12 » (propriétaire d'un bien vacant). PUR. */
export const personneDeLigne = (l: Pick<LigneEntretien, 'pour' | 'locataire'>): string => `${l.pour === 'proprietaire' ? 'p' : ''}${l.locataire.locataireId}`;

export type RaisonIgnore = 'adresse_manquante' | 'date_depassee';
export const LIBELLES_RAISON: Record<RaisonIgnore, string> = {
  adresse_manquante: 'adresse e-mail manquante',
  date_depassee: 'date anniversaire dépassée : le modèle « Entretien dépassé — urgence » est à envoyer à la main',
};
export interface RappelPrevu {
  cle: string; lotId: number; locataireId: number; pour?: 'proprietaire'; logement: string; locataire: string; a: string[];
  echeances: EcheanceEntretien[]; objet: string; texte: string;
}
export interface IgnorePrevu { cle: string; logement: string; locataire: string; raison: RaisonIgnore; entretiens: string[] }

/**
 * LE PLAN D'UN PASSAGE (le jour `jour`) : pour chaque ligne (bien × locataire), les échéances DUES (leur jour de rappel est arrivé), pas encore passées, sans
 * trace → UN mail qui les cite toutes ; les ignorées et pourquoi (une échéance dépassée sans rappel, une adresse manquante). PUR.
 */
export function planDuPassage(lignes: readonly LigneEntretien[], jour: string, traces: ReadonlySet<string>): { rappels: RappelPrevu[]; ignores: IgnorePrevu[] } {
  const rappels: RappelPrevu[] = []; const ignores: IgnorePrevu[] = [];
  for (const l of lignes) {
    // 🔴 (16h59) « Propriétaire à renseigner » : personne à qui écrire — aucun rappel
    if (l.sansDestinataire === true) continue;
    const logement = l.logement ?? `Bien ${l.lotId}`;
    const sansTrace = l.echeances.filter((e): e is EcheanceEntretien & { dateAnniversaire: string } =>
      e.dateAnniversaire !== null && !traces.has(cleTrace(personneDeLigne(l), e.entretienId, e.dateAnniversaire)) && jourDuRappel(e.dateAnniversaire) <= jour);
    const depassees = sansTrace.filter((e) => statutEcheance(e, jour) === 'depasse');
    const dues = sansTrace.filter((e) => statutEcheance(e, jour) !== 'depasse');
    if (depassees.length > 0) ignores.push({ cle: l.cle, logement, locataire: l.locataire.nom, raison: 'date_depassee', entretiens: depassees.map((e) => libelleEntretien(e)) });
    if (dues.length === 0) continue;
    if (l.locataire.emails.length === 0) { ignores.push({ cle: l.cle, logement, locataire: l.locataire.nom, raison: 'adresse_manquante', entretiens: dues.map((e) => libelleEntretien(e)) }); continue; }
    // 🔴 (16h20) le propriétaire d'un bien vacant : son modèle « Rappel d'entretien (propriétaire) »
    const m = texteModeleEntretien(l.pour === 'proprietaire' ? 'p_rappel' : 'rappel', { logement, echeances: dues, aujourdhui: jour });
    rappels.push({ cle: l.cle, lotId: l.lotId, locataireId: l.locataire.locataireId, ...(l.pour === 'proprietaire' ? { pour: 'proprietaire' as const } : {}), logement, locataire: l.locataire.nom, a: [...l.locataire.emails],
      echeances: dues, objet: m.objet, texte: m.texte });
  }
  return { rappels, ignores };
}

/** La clé d'idempotence de l'envoi d'un rappel : une par ligne et par jour (rejouer le même jour ne double rien). PUR. */
export const cleEnvoiRappel = (lotId: number, locataireId: number | string, jour: string): string => `entretien-rappel-auto:${lotId}:${locataireId}:${jour}`;
