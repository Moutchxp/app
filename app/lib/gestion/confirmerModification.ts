/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 15h31, point 2) MODIFIER UNE INFORMATION DÉJÀ SAISIE : TOUJOURS CONFIRMÉ ═══════════════════════════════════════════════════════
 * « une fenêtre de validation dès que l'on modifie une information déjà saisie (ex. date d'arrêté des comptes, date d'AG déjà saisie) ». Fenêtre commune :
 * « Modifier <champ> ? Ancienne valeur : … → Nouvelle valeur : … », « Confirmer » / « Annuler » (retour sans perte). Aucune fenêtre pour une PREMIÈRE saisie
 * (l'ancienne valeur est vide). Le serveur fait le même contrôle : une valeur existante n'est jamais écrasée sans `confirmeModification: true`.
 * MODULE PUR (aucune base) : l'écran et le serveur l'appellent.
 */
export interface Changement { champ: string; ancienne: string; nouvelle: string }

const net = (v: string | null | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim();
export const MOT_VALEUR_VIDE = '(vide)';

/** Un changement À CONFIRMER : une valeur déjà saisie, remplacée par une autre (vidée comprise) ; une première saisie ou rien de changé : `null`. PUR. */
export function changement(champ: string, ancienne: string | null | undefined, nouvelle: string | null | undefined): Changement | null {
  const a = net(ancienne); const n = net(nouvelle);
  if (a === '' || a === n) return null;
  return { champ, ancienne: a, nouvelle: n === '' ? MOT_VALEUR_VIDE : n };
}
/** Plusieurs champs : les seuls changements à confirmer, dans l'ordre. PUR. */
export const changements = (l: readonly (readonly [string, string | null | undefined, string | null | undefined])[]): Changement[] =>
  l.map(([c, a, n]) => changement(c, a, n)).filter((x): x is Changement => x !== null);

/** Le titre de la fenêtre : « Modifier la date d'arrêté des comptes ? » ; plusieurs : « Modifier ces informations déjà saisies ? ». PUR. */
export const titreModification = (l: readonly Changement[]): string => (l.length === 1 ? `Modifier ${l[0].champ} ?` : 'Modifier ces informations déjà saisies ?');
/** Les lignes : « Ancienne valeur : … → Nouvelle valeur : … » (le champ en tête quand il y en a plusieurs). PUR. */
export const lignesModification = (l: readonly Changement[]): string[] =>
  l.map((c) => `${l.length > 1 ? `${c.champ.charAt(0).toUpperCase()}${c.champ.slice(1)} — ` : ''}Ancienne valeur : ${c.ancienne} → Nouvelle valeur : ${c.nouvelle}`);
/** Le refus du serveur quand la confirmation manque (rien n'est écrit). PUR. */
export const motifModificationNonConfirmee = (l: readonly Changement[]): string =>
  `Confirmez d’abord la modification (${l.length === 1 ? l[0].champ : 'des informations déjà saisies'}) : rien n’a été enregistré.`;
/** La confirmation reçue par le serveur. PUR. */
export const modificationConfirmee = (corps: unknown): boolean => (corps as { confirmeModification?: unknown } | null)?.confirmeModification === true;

/** 🔴 (décision d'Arno, 29/11/2026, (1)) une ligne du récapitulatif « Ce qui change » (« Nom : « A » → « B » », « Téléphone du cabinet modifié : … → … ») : son champ,
 *  l'ancienne et la nouvelle valeur ; une ligne sans « → » (un ajout, un retrait) : `null`. PUR. */
export function decouperLigneRecap(l: string): { champ: string; ancienne: string; nouvelle: string } | null {
  const m = /^(.+?) : (.+) → (.+)$/.exec(l);
  return m === null ? null : { champ: m[1], ancienne: m[2], nouvelle: m[3] };
}
