import { ajouterJours } from './moteurSuivi';
import { jourDuPremierEnvoi, type ReglagesSuivi } from './reglagesSuivis';
import { planRelances, type EnvoiDuJournal, type MailDeLaChaine, type UniteRelance } from './relancesSuivis';
import type { ChaineRelance, CoteEtape, PourChaine } from './chainesRelances';

/**
 * ══ 🔴🔴 LE CALENDRIER D'EXEMPLE DES RELANCES (Arno, 03/12/2026 ; la chaîne d'escalade, 04/12/2026) — PUR. ═════════════════════════════════════════════
 * « Sous la carte, un calendrier d'exemple recalculé en direct à partir des réglages saisis, avant Enregistrer. Les mails bloqués par le plafond sont barrés
 * avec « plafond atteint ». Même calcul que le moteur (une seule source). » — « Le CALENDRIER D'EXEMPLE suit cette chaîne : chaque mail daté, l'étape, et les
 * envois retenus par le plafond barrés. »
 *
 * LA SOURCE UNIQUE : le calendrier rejoue, jour après jour, `planRelances` — la fonction même du passage réel — sur un destinataire fictif de la chaîne, sans
 * justificatif : le premier mail (étape 1) part au jour réglé (`jourDuPremierEnvoi`), puis chaque envoi que le moteur ferait partir ; un envoi retenu par le
 * plafond est noté barré, et repart quand le plafond le permet.
 */
export type SorteEvenement = 'premier' | 'relance' | 'plafond';
export interface EvenementCalendrier {
  jour: string; sorte: SorteEvenement;
  /** le modèle (sa clé dans la chaîne) */ modele: string;
  /** l'étape (1 = le premier mail) et le numéro de son envoi */ etape: number; envoi: number;
  /** la date anniversaire est passée */ apresLaDate: boolean;
}
/** L'horizon de l'exemple, en jours après la date (une chaîne « sans limite » s'y arrête, avec « … »). */
export const HORIZON_EXEMPLE_JOURS = 180;

type Reglages = Pick<ReglagesSuivi, 'joursAvant' | 'reportJourOuvre' | 'modelePremier' | 'plafondMails' | 'plafondJours' | 'heureDebut' | 'heureFin'>;

/** La date d'exemple : le prochain `mmjj` (« 03-15 ») après `aujourdhui`. PUR. */
export function dateExemple(aujourdhui: string, mmjj = '03-15'): string {
  const an = Number(aujourdhui.slice(0, 4));
  for (let a = an; a <= an + 3; a += 1) { const d = `${a}-${mmjj}`; if (d > aujourdhui) return d; }
  return `${an + 1}-${mmjj}`;
}

/** LE CALENDRIER d'une chaîne : les mails d'un destinataire pour une échéance au `date`, sans justificatif ; `tronque` : la chaîne continuait. PUR. */
export function calendrierRelances(date: string, r: Reglages, ch: ChaineRelance, cote?: (m: string, pour: PourChaine) => CoteEtape): { evenements: EvenementCalendrier[]; tronque: boolean } {
  const evts: EvenementCalendrier[] = [];
  if (ch.etapes.length === 0) return { evenements: evts, tronque: false };
  const mails: MailDeLaChaine[] = [];
  const journal: EnvoiDuJournal[] = [];
  const A = ['exemple@exemple.fr'];
  const unite = (): UniteRelance => ({ cle: 'exemple', lotId: 1, lotCle: null, personne: '1', nom: 'Exemple', a: A, pour: ch.pour === 'proprietaire' ? 'proprietaire' : 'locataire', logement: 'Exemple',
    echeances: [{ cle: 'e', date, periodiciteMois: 12 }], mails: [...mails] });
  const premier = jourDuPremierEnvoi(date, r);
  const m0 = ch.etapes[0].modele;
  mails.push({ le: `${premier}T09:00:00`, modele: m0, a: A });
  journal.push({ lotId: 1, personne: '1', echeance: 'e', sorte: 'premier', rang: null, jour: premier, raison: null, modele: m0 });
  evts.push({ jour: premier, sorte: 'premier', modele: m0, etape: 1, envoi: 1, apresLaDate: premier > date });
  const fin = ajouterJours(date, HORIZON_EXEMPLE_JOURS);
  const reglages = { chaines: [ch], reportJourOuvre: r.reportJourOuvre, plafondMails: r.plafondMails, plafondJours: r.plafondJours };
  for (let jour = ajouterJours(premier, 1); jour <= fin; jour = ajouterJours(jour, 1)) {
    const plan = planRelances([unite()], jour, reglages, journal, cote === undefined ? {} : { cote });
    const x = plan.relances[0];
    if (x !== undefined) {
      mails.push({ le: `${jour}T09:00:00`, modele: x.modele, a: A });
      journal.push({ lotId: 1, personne: '1', echeance: 'e', sorte: 'relance', rang: x.rang, jour, raison: null, modele: x.modele });
      evts.push({ jour, sorte: 'relance', modele: x.modele, etape: x.etape, envoi: x.envoi, apresLaDate: jour > date });
      continue;
    }
    for (const a of plan.arrets) {
      journal.push({ lotId: 1, personne: '1', echeance: 'e', sorte: 'arret', rang: null, jour, raison: a.raison, modele: a.origine });
      if (a.raison === 'plafond') {
        // l'envoi retenu : celui que le moteur aurait fait (sans plafond), le même jour
        const sans = planRelances([unite()], jour, { ...reglages, plafondMails: undefined, plafondJours: undefined }, journal, cote === undefined ? {} : { cote }).relances[0];
        if (sans !== undefined) evts.push({ jour, sorte: 'plafond', modele: sans.modele, etape: sans.etape, envoi: sans.envoi, apresLaDate: jour > date });
      }
      if (a.raison === 'relances_epuisees') return { evenements: evts, tronque: false };
    }
  }
  return { evenements: evts, tronque: true };
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** « 1er février », « 16 mars ». PUR. */
export const jourEnLettres = (d: string): string => { const j = Number(d.slice(8, 10)); return `${j === 1 ? '1er' : j} ${MOIS[Number(d.slice(5, 7)) - 1]}`; };
