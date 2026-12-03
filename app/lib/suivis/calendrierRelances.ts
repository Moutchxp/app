import { ajouterJours } from './moteurSuivi';
import { jourDuPremierEnvoi, type ReglagesSuivi } from './reglagesSuivis';
import { planRelances, type EnvoiDuJournal, type MailDeLaChaine, type UniteRelance } from './relancesSuivis';

/**
 * ══ 🔴🔴 LE CALENDRIER D'EXEMPLE DES RELANCES (Arno, 03/12/2026) — PUR. ═════════════════════════════════════════════════════════════════════════════════
 * « Sous la carte, un calendrier d'exemple recalculé en direct à partir des réglages saisis, avant Enregistrer : « Exemple pour une date anniversaire au
 * 15 mars : 1er février — Rappel d'entretien ; 16 février — relance 1 ; … ; 16 mars — date dépassée : Entretien dépassé — urgence ; 31 mars — relance
 * urgence 1 ; … ». Les mails bloqués par le plafond sont barrés avec « plafond atteint ». Même calcul que le moteur (une seule source). »
 *
 * LA SOURCE UNIQUE : le calendrier rejoue, jour après jour, `planRelances` — la fonction même du passage réel — sur un destinataire fictif, sans justificatif :
 *   · le premier mail part au jour réglé (`jourDuPremierEnvoi`) avec le modèle réglé ;
 *   · chaque jour, les relances que le moteur ferait partir sont ajoutées aux mails envoyés et au journal ; un mail retenu par le plafond est noté barré ;
 *   · le lendemain de la date, la série « avant la date » s'arrête (règle du moteur) ; le mail « urgence » s'envoie À LA MAIN : le calendrier le suppose envoyé
 *     ce jour-là (s'il existe un réglage pour lui), et sa série suit.
 */
export type SorteEvenement = 'premier' | 'relance' | 'manuel' | 'plafond';
export interface EvenementCalendrier {
  jour: string; sorte: SorteEvenement;
  /** le modèle du mail (sa clé de base) */ modele: string;
  /** le rang dans sa série (relances) */ rang: number | null;
  /** la série : « avant » la date, ou « après » (urgence) */ serie: 'avant' | 'apres';
}
/** La base du modèle « urgence » (après la date), commune aux quatre suivis. */
export const BASE_URGENCE = 'depasse';
/** L'horizon de l'exemple, en jours après la date : au-delà, le calendrier s'arrête (des séries très longues restent lisibles). */
export const HORIZON_EXEMPLE_JOURS = 240;

type Reglages = Pick<ReglagesSuivi, 'joursAvant' | 'reportJourOuvre' | 'modelePremier' | 'relances' | 'plafondMails' | 'plafondJours' | 'heureDebut' | 'heureFin'>;

/** La date d'exemple : le prochain `mmjj` (« 03-15 ») après `aujourdhui` (au moins `joursAvant` jours plus tard, pour que le premier mail soit à venir). PUR. */
export function dateExemple(aujourdhui: string, mmjj = '03-15'): string {
  const an = Number(aujourdhui.slice(0, 4));
  for (let a = an; a <= an + 3; a += 1) { const d = `${a}-${mmjj}`; if (d > aujourdhui) return d; }
  return `${an + 1}-${mmjj}`;
}

/** LE CALENDRIER : les mails d'un destinataire pour une échéance au `date`, sans justificatif. PUR. */
export function calendrierRelances(date: string, r: Reglages): EvenementCalendrier[] {
  const evts: EvenementCalendrier[] = [];
  const mails: MailDeLaChaine[] = [];
  const journal: EnvoiDuJournal[] = [];
  const A = ['exemple@exemple.fr'];
  const unite = (): UniteRelance => ({ cle: 'exemple', lotId: 1, lotCle: null, personne: '1', nom: 'Exemple', a: A, pour: 'locataire', logement: 'Exemple',
    echeances: [{ cle: 'e', date, periodiciteMois: 12 }], mails: [...mails] });
  const premier = jourDuPremierEnvoi(date, r);
  mails.push({ le: `${premier}T09:00:00`, modele: r.modelePremier, a: A });
  journal.push({ lotId: 1, personne: '1', echeance: 'e', sorte: 'premier', rang: null, jour: premier, raison: null, modele: r.modelePremier });
  evts.push({ jour: premier, sorte: 'premier', modele: r.modelePremier, rang: null, serie: 'avant' });
  const lendemain = ajouterJours(date, 1);
  const urgence = r.relances.find((x) => x.modele === BASE_URGENCE);
  const fin = ajouterJours(date, HORIZON_EXEMPLE_JOURS);
  for (let jour = ajouterJours(premier, 1); jour <= fin; jour = ajouterJours(jour, 1)) {
    if (jour === lendemain && urgence !== undefined) {
      // le mail « urgence » : à la main, le lendemain de la date (le calendrier le suppose envoyé ce jour-là)
      mails.push({ le: `${jour}T09:00:00`, modele: BASE_URGENCE, a: A });
      evts.push({ jour, sorte: 'manuel', modele: BASE_URGENCE, rang: null, serie: 'apres' });
      continue;
    }
    const plan = planRelances([unite()], jour, r, journal);
    const x = plan.relances[0];
    if (x !== undefined) {
      mails.push({ le: `${jour}T09:00:00`, modele: x.modele, a: A });
      journal.push({ lotId: 1, personne: '1', echeance: 'e', sorte: 'relance', rang: x.rang, jour, raison: null, modele: x.modele });
      evts.push({ jour, sorte: 'relance', modele: x.modele, rang: x.rang, serie: jour > date ? 'apres' : 'avant' });
      continue;
    }
    for (const a of plan.arrets) {
      journal.push({ lotId: 1, personne: '1', echeance: 'e', sorte: 'arret', rang: null, jour, raison: a.raison, modele: a.origine });
      if (a.raison === 'plafond') {
        const n = journal.filter((j) => j.sorte === 'relance' && j.jour > (jour > date ? date : '')).length;
        evts.push({ jour, sorte: 'plafond', modele: r.relances.find((y) => y.modele === a.origine)?.modeleRelance ?? a.origine, rang: n + 1, serie: jour > date ? 'apres' : 'avant' });
      }
    }
    // la fin de l'exemple : après la date, la série « urgence » épuisée (ou absente)
    if (jour > date && (urgence === undefined || urgence.maxRelances <= 0 || plan.arrets.some((a) => a.raison === 'relances_epuisees'))) break;
  }
  return evts;
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** « 1er février », « 16 mars ». PUR. */
export const jourEnLettres = (d: string): string => { const j = Number(d.slice(8, 10)); return `${j === 1 ? '1er' : j} ${MOIS[Number(d.slice(5, 7)) - 1]}`; };
