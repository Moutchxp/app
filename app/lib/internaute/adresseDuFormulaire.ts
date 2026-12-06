import { adressesProches, type AdresseProche } from '../db/adressesProches';
import type { ProjetIngestion } from './ingestion';

/**
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E12, décision 3) — L'ADRESSE DU CERTIFICAT EST UNE ADRESSE DE LA LISTE DU POINT ═══════════
 *
 * À L'ÉCRAN (« Identification de votre bien ») le champ « Adresse du bien » est en LECTURE SEULE : dès que la liste des adresses du point
 * arrive (`/api/adresses-proches`), il prend la PREMIÈRE ; « Alternatives » permet d'en choisir une autre DE LA LISTE. L'internaute ne tape
 * jamais cette adresse. Mais le serveur l'enregistrait telle qu'il la recevait, et le certificat l'imprimait : en appelant la route, on
 * obtenait un vrai certificat (calculé pour un point dégagé) portant l'adresse d'un autre logement.
 *
 * LA RÈGLE DU SERVEUR, CELLE DE L'ÉCRAN : la liste du point est recalculée par la MÊME fonction que la route de la liste (`adressesProches`).
 *  · l'adresse reçue en fait partie → rien n'est touché (au caractère près) ;
 *  · elle n'en fait pas partie → elle devient la PREMIÈRE de la liste — exactement ce que l'écran pose de lui-même quand la liste arrive — et
 *    la clé BAN du projet suit (celle que l'écran aurait posée). Jamais un refus : un internaute dont l'écran n'aurait pas reçu la liste
 *    (réseau coupé à cet instant) garde son certificat, avec l'adresse que l'écran lui aurait montrée ;
 *  · la liste du point est VIDE (commune hors de notre extraction d'adresses) → rien : l'écran n'impose alors rien non plus. Y imposer quelque
 *    chose serait une règle nouvelle (proposition faite à Arno) ;
 *  · la liste ne peut pas être lue (base indisponible) → l'adresse reçue est gardée, et le journal du serveur le dit (sans l'adresse).
 */
type Entree = Pick<AdresseProche, 'cle' | 'libelle'>;

/** Le projet tel qu'il sera enregistré, selon la liste des adresses de son point. PUR. */
export function projetAvecAdresseDeLaListe(projet: ProjetIngestion, liste: readonly Entree[]): { projet: ProjetIngestion; substituee: boolean } {
  if (liste.length === 0) return { projet, substituee: false };
  const recue = projet.adresseNormalisee;
  if (typeof recue === 'string' && liste.some((a) => a.libelle === recue)) return { projet, substituee: false };
  const premiere = liste[0];
  return { projet: { ...projet, adresseNormalisee: premiere.libelle, payload: { ...projet.payload, cleAdresseBan: premiere.cle } }, substituee: true };
}

/** Des coordonnées que la liste sait lire (un point sur Terre) ; sinon aucune liste n'est demandée. PUR. */
const pointLisible = (lat: number | null, lon: number | null): lat is number =>
  lat !== null && lon !== null && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

/**
 * Applique la règle à un projet validé, AVANT son enregistrement. Ne lève jamais et ne refuse jamais : au pire, le projet est rendu tel quel.
 * `lire` : la lecture de la liste (injectable pour les épreuves).
 */
export async function appliquerAdresseDuFormulaire(projet: ProjetIngestion, lire: (lat: number, lon: number) => Promise<readonly Entree[]> = adressesProches): Promise<ProjetIngestion> {
  if (!pointLisible(projet.lat, projet.lon)) return projet;
  let liste: readonly Entree[];
  try {
    liste = await lire(projet.lat, projet.lon as number);
  } catch (e) {
    console.error('[internaute] liste des adresses du point illisible : l’adresse reçue est conservée', (e as Error)?.message);
    return projet;
  }
  const r = projetAvecAdresseDeLaListe(projet, liste);
  if (r.substituee) console.warn('[internaute] adresse reçue absente de la liste du point : la première adresse de la liste est retenue (règle de l’écran)');
  return r.projet;
}
