/**
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E12, décision 3) — LE SERVEUR APPLIQUE EXACTEMENT LES BORNES DU FORMULAIRE ════════════════
 *
 * « Le serveur applique EXACTEMENT les bornes que le formulaire impose déjà (étage, hauteur, adresse choisie dans la liste), sans en ajouter
 * une seule. Si le formulaire n'impose pas une borne, ne l'invente pas. » (Arno)
 *
 * AVANT : ces bornes n'existaient que dans l'écran (`app/page.tsx`). En appelant les routes directement, on enregistrait un projet avec une
 * hauteur sous plafond de 60 m — l'œil passe au-dessus de tous les toits — puis on obtenait un vrai certificat « Sans Vis-à-Vis® », numéroté,
 * pour un logement qui a un vis-à-vis ; ou un certificat dont le « type de bien » était n'importe quel texte.
 *
 * CE QUE L'ÉCRAN PEUT ENVOYER, ET RIEN D'AUTRE :
 *  · ÉTAGE : deux boutons − / + (`ajusterEtage` : `Math.max(0, n ± 1)`) → un ENTIER ≥ 0. 🔴 L'écran n'a AUCUN maximum : aucun n'est ajouté ici
 *    (borner l'étage par la hauteur réelle de l'immeuble est une règle métier nouvelle : proposition faite à Arno, pas une correction).
 *  · HAUTEUR SOUS PLAFOND : deux boutons − / + (`ajusterHauteur` : `Math.round((h ± 0,1) × 10) / 10`, borné à [2,4 ; 4,5]) → 22 valeurs
 *    exactes : 2,4 · 2,5 · … · 4,5, chacune égale à k / 10 pour k de 24 à 45. Les bornes et le pas viennent de `svv/config.ts` (lecture seule).
 *  · TYPE DE BIEN et ÉPOQUE : des boutons sur deux listes fermées (`tunnel/repriseCaracteristiques.ts`), imprimées sur le certificat.
 * L'adresse (choisie dans la liste des adresses du point) est traitée à part : `adresseDuFormulaire.ts`.
 *
 * RIEN NE CHANGE POUR QUI REMPLIT LE FORMULAIRE : il ne peut envoyer que ces valeurs. `hauteurVision()` et le moteur ne sont pas touchés.
 * Une hauteur ABSENTE, nulle ou ≤ 0 reste traitée comme avant (le défaut de 2,50 m s'applique, CLAUDE.md § 4) : aucun avantage à en tirer.
 * PUR : aucune base, aucun réseau.
 */
import { HAUTEUR_SOUS_PLAFOND_MAX_M, HAUTEUR_SOUS_PLAFOND_MIN_M } from '../svv/config';
import { EPOQUES, TYPES_BIEN } from '../tunnel/repriseCaracteristiques';

/** Les bornes de l'écran en DIXIÈMES de mètre (24 et 45) : l'écran calcule lui-même en dixièmes (`Math.round(x * 10) / 10`). */
const DIXIEMES_MIN = Math.round(HAUTEUR_SOUS_PLAFOND_MIN_M * 10);
const DIXIEMES_MAX = Math.round(HAUTEUR_SOUS_PLAFOND_MAX_M * 10);

/** Un étage que les boutons de l'écran peuvent produire : un entier ≥ 0 (aucun maximum à l'écran). PUR. */
export const etageDuFormulaire = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** Une des 22 hauteurs sous plafond que les boutons de l'écran peuvent produire (exactement k / 10, k de 24 à 45). PUR. */
export function hauteurDuFormulaire(v: unknown): v is number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return false;
  const k = Math.round(v * 10);
  return k >= DIXIEMES_MIN && k <= DIXIEMES_MAX && k / 10 === v;
}

/**
 * Une hauteur REÇUE est-elle à refuser ? Seulement un nombre > 0 que l'écran ne peut pas produire (60, 2,45, 4,6…). Absente, `null`, nulle ou
 * négative : jamais refusée ici — elle est ignorée comme avant et le défaut de 2,50 m s'applique. PUR.
 */
export const hauteurHorsFormulaire = (v: unknown): boolean => typeof v === 'number' && v > 0 && !hauteurDuFormulaire(v);

/** Un étage REÇU est-il à refuser ? Un nombre que l'écran ne peut pas produire (négatif, non entier). `null` / absent : comme avant. PUR. */
export const etageHorsFormulaire = (v: unknown): boolean => typeof v === 'number' && !etageDuFormulaire(v);

/** Un texte de liste fermée REÇU est-il à refuser ? Présent, non vide, et absent de la liste des boutons. Absent, `null` ou vide : comme avant. PUR. */
const horsListe = (v: unknown, liste: readonly string[]): boolean => typeof v === 'string' && v !== '' && !liste.includes(v);
export const typeBienHorsFormulaire = (v: unknown): boolean => horsListe(v, TYPES_BIEN);
export const epoqueHorsFormulaire = (v: unknown): boolean => horsListe(v, EPOQUES);

/** Le refus de `/api/analyse` : la seule phrase que l'écran afficherait (il ne peut pas la provoquer : ses boutons s'arrêtent aux mêmes bornes). */
export const MESSAGE_HORS_FORMULAIRE = 'Entrées invalides : l’étage est un entier positif ou nul ; la hauteur sous plafond va de 2,40 m à 4,50 m, par pas de 0,10 m.';
