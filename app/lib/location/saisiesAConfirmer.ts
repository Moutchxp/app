/**
 * ══ 🔴🔴 LES SAISIES INHABITUELLES À CONFIRMER (Arno, 05/12/2026) — MODULE PUR (aucun React, aucune base) ════════════════════════════════════════
 *
 * « L'étage accepte des lettres (« fdgdte » a été enregistré). C'est illogique. » (Arno) — UNE règle pour l'interface (formulaire du bien et des annexes,
 * modale, suivi), la page du propriétaire et le serveur :
 * - ÉTAGE : un nombre entier de −5 à 60, ou « RDC » (bouton rapide) ; toute autre valeur (« Entresol », « Sous-sol ») se CONFIRME dans une modale ;
 * - DIGICODE : un code sans AUCUN chiffre (que des lettres) se CONFIRME dans une modale ;
 * - le SERVEUR refuse une telle valeur si l'indicateur de confirmation n'accompagne pas la saisie. Les valeurs déjà enregistrées ne sont pas modifiées.
 */
import { ETAGE_MAX, ETAGE_MIN, etageEnNombre } from './pasChamp';

/** Ce qu'enregistre le bouton rapide « RDC » (la même écriture que les flèches ▲ ▼ : 0 s'affiche « RDC »). */
export const ETAGE_RDC = 'RDC';

/** L'étage saisi est-il INHABITUEL (ni un entier de −5 à 60, ni « RDC ») ? Vide : non. PUR. */
export function etageInhabituel(v: unknown): boolean {
  if (typeof v !== 'string' && typeof v !== 'number') return false;
  const t = String(v).trim();
  if (t === '') return false;
  const n = etageEnNombre(t);
  return n === null || n < ETAGE_MIN || n > ETAGE_MAX;
}

/** Le digicode saisi ne contient-il QUE des lettres (aucun chiffre) ? Vide : non. PUR. */
export function digicodeToutEnLettres(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  const t = v.replace(/\s+/g, '');
  return /\p{L}/u.test(t) && !/\d/.test(t);
}

export type SorteConfirmation = 'etage' | 'digicode';

/**
 * 🔴🔴 (Arno, 14/12/2026 : « le digicode devient demandable (un code par entrée affichée sur la fiche, ou « pas de digicode ») ») — la clé d'une ENTRÉE :
 * `digicode_commun` (la porte de l'adresse) ou `digicode_b_<bâtiment>` (la clé du bâtiment, `cleBatiment`, réduite à `[a-z0-9_]`). Elle se saisit et se
 * confirme comme le digicode. PUR.
 */
export const FORME_CLE_DIGICODE_ENTREE = /^digicode_(commun|b_[a-z0-9_]{1,50})$/;
export const estCleDigicodeEntree = (cle: string): boolean => FORME_CLE_DIGICODE_ENTREE.test(cle);

/** La sorte d'une rubrique à confirmer, d'après sa clé (une annexe : `annexe_<repère>_<catégorie>_etage` ; une entrée : `digicode_…`). PUR. */
export function sorteConfirmation(cle: string): SorteConfirmation | null {
  const base = estCleDigicodeEntree(cle) ? 'digicode' : /^annexe_[A-Za-z0-9]+_[a-z]+_([A-Za-z]+)$/.exec(cle)?.[1] ?? cle;
  return base === 'etage' ? 'etage' : base === 'digicode' ? 'digicode' : null;
}

/** La valeur de cette rubrique est-elle à confirmer ? PUR. */
export function aConfirmer(sorte: SorteConfirmation, v: unknown): boolean {
  return sorte === 'etage' ? etageInhabituel(v) : digicodeToutEnLettres(v);
}

/** La question de la modale, exactement (Arno). PUR. */
export function questionConfirmation(sorte: SorteConfirmation, v: string): string {
  const t = v.trim();
  return sorte === 'etage'
    ? `L’étage est normalement un nombre. Vous avez saisi « ${t} ». Confirmez-vous cette valeur ?`
    : `Ce digicode ne contient que des lettres (« ${t.replace(/\s+/g, '')} »). Un digicode comporte généralement des chiffres. Confirmez-vous ce code ?`;
}
export const TITRE_CONFIRMATION: Record<SorteConfirmation, string> = { etage: 'Étage inhabituel', digicode: 'Digicode sans chiffre' };
export const MOTS_CONFIRMATION = { modifier: 'Modifier', confirmer: 'Confirmer' } as const;

/** Le refus du serveur (la saisie n'a pas été confirmée). PUR. */
export function motifNonConfirme(sorte: SorteConfirmation, v: string): string {
  const t = v.trim();
  return sorte === 'etage'
    ? `L’étage est normalement un nombre (de ${ETAGE_MIN} à ${ETAGE_MAX}) ou « RDC » : « ${t} » doit être confirmé avant d’être enregistré. Rien n’est enregistré.`
    : `Ce digicode ne contient que des lettres (« ${t.replace(/\s+/g, '')} ») : il doit être confirmé avant d’être enregistré. Rien n’est enregistré.`;
}

type CodeSaisi = { code: string; aucun: boolean } | null;
/** Les codes saisis dans les digicodes du bien (commun, bâtiment, autres bâtiments) : ceux qui ne contiennent que des lettres. PUR. */
export function digicodesToutEnLettres(d: { commun: CodeSaisi; codeBatiment: CodeSaisi; autres: readonly { code: CodeSaisi }[] } | null): string[] {
  if (d === null) return [];
  return [d.commun, d.codeBatiment, ...d.autres.map((a) => a.code)].filter((c): c is { code: string; aucun: boolean } => c !== null && !c.aucun && digicodeToutEnLettres(c.code))
    .map((c) => c.code.replace(/\s+/g, ''));
}
/** Le refus du serveur pour les digicodes du bien : un code sans chiffre non confirmé (`digicodeConfirme`) ; sinon `null`. PUR. */
export function refusDigicodesBien(d: Parameters<typeof digicodesToutEnLettres>[0], confirme: unknown): string | null {
  const l = digicodesToutEnLettres(d);
  return l.length === 0 || confirme === true ? null : motifNonConfirme('digicode', l[0]!);
}

/** Le refus d'une saisie du suivi ou de la page du propriétaire (sans la confirmation) : la page y ajoute la case « Je confirme ». PUR. */
export function motifConfirmationPage(sorte: SorteConfirmation, v: string): string {
  const t = v.trim();
  return sorte === 'etage' ? `L’étage est normalement un nombre : « ${t} » doit être confirmé.`
    : `Ce digicode ne contient que des lettres (« ${t.replace(/\s+/g, '')} ») : il doit être confirmé.`;
}
/** La case de la page du propriétaire quand son navigateur n'a pas ouvert la modale (sans script) : « Je confirme … ». PUR. */
export const caseJeConfirme = (sorte: SorteConfirmation, v: string): string => (sorte === 'etage' ? `Je confirme l’étage « ${v.trim()} »` : `Je confirme le code « ${v.replace(/\s+/g, '')} »`);

/** Le suffixe du champ caché qui porte la confirmation (page du propriétaire, saisie du suivi) : `<clé>_confirme` = « 1 ». */
export const SUFFIXE_CONFIRME = '_confirme';
