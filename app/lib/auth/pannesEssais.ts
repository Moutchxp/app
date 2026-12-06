/**
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat M19) — LA LIMITE D'ESSAIS SE FERME QUAND SES COMPTEURS SONT EN PANNE ═══════════════════════
 *
 * AVANT : « toute erreur de la base → on laisse passer » (choix du Lot 7 : ne jamais bloquer une connexion légitime). Qui parvenait à mettre
 * les compteurs en panne (leur petit pool de connexions saturé, leur table verrouillée, un disque plein) essayait alors des mots de passe
 * SANS AUCUNE LIMITE, sur l'administration comme sur l'espace client.
 *
 * DÉSORMAIS (décision d'Arno du 06/12/2026) :
 *  · compteurs ILLISIBLES → l'essai est REFUSÉ, par la réponse ordinaire de la limite (« Trop de tentatives », 429), à réessayer dans 30 s ;
 *  · échec IMPOSSIBLE À ENREGISTRER → la clé (compte, adresse) est refusée pendant 30 s, retenue ici en mémoire du serveur : un essai
 *    manqué qui ne peut pas être compté ne redevient pas gratuit.
 * CE QUE CELA COÛTE, ACCEPTÉ : pendant une panne des compteurs, personne ne peut se CONNECTER (les sessions déjà ouvertes continuent ; la
 * base étant la même que celle des comptes, une vraie panne empêchait déjà de se connecter). Rien ne change tant que la base répond.
 *
 * 🔴 UNE TABLE ABSENTE N'EST PAS UNE PANNE (`estSchemaAbsent`). Si la table des compteurs n'existe pas sur une base (migration jamais
 * appliquée), la limite n'y a JAMAIS fonctionné — et l'ancien « laisser passer » le cachait. La fermer là enfermerait tout le monde dehors
 * pour toujours, sans qu'aucun attaquant y soit pour rien (personne ne peut supprimer une table de l'extérieur). Dans ce seul cas le
 * comportement d'avant est gardé (l'essai passe), et le journal du serveur le dit en clair, pour que la migration soit appliquée.
 *
 * Mémoire BORNÉE (les plus anciennes clés sortent d'abord). AUCUN import : utilisable par les deux limites (administration : pool
 * analytique ; espace client : pool applicatif), chacune sous son préfixe de clé.
 */
export const ATTENTE_PANNE_S = 30;
export const CLES_PANNE_MAX = 10_000;

export interface VerdictEssais {
  bloque: boolean;
  retryAfter: number;
}

/** Clé → instant (ms) jusqu'auquel elle est refusée. L'ordre d'insertion est l'ordre des échéances (durée unique). */
const nonEnregistres = new Map<string, number>();
let dernierSignal = 0;

/** Le verdict rendu quand les compteurs n'ont pas pu être LUS : refus, à réessayer bientôt. */
export function verdictCompteursIllisibles(): VerdictEssais {
  return { bloque: true, retryAfter: ATTENTE_PANNE_S };
}

/** Un échec n'a pas pu être ENREGISTRÉ : la clé est refusée pendant `ATTENTE_PANNE_S`. */
export function retenirEchecNonEnregistre(cle: string, maintenant: number = Date.now()): void {
  for (const [k, fin] of nonEnregistres) {
    if (fin > maintenant) break;
    nonEnregistres.delete(k);
  }
  nonEnregistres.delete(cle); // ré-insérée en fin : l'ordre reste celui des échéances
  if (nonEnregistres.size >= CLES_PANNE_MAX) {
    const plusAncienne = nonEnregistres.keys().next().value;
    if (plusAncienne !== undefined) nonEnregistres.delete(plusAncienne);
  }
  nonEnregistres.set(cle, maintenant + ATTENTE_PANNE_S * 1000);
}

/** Secondes pendant lesquelles la clé reste refusée après un échec non enregistré (0 : rien à attendre). */
export function attenteEchecNonEnregistre(cle: string, maintenant: number = Date.now()): number {
  const fin = nonEnregistres.get(cle);
  if (fin === undefined) return 0;
  if (fin <= maintenant) {
    nonEnregistres.delete(cle);
    return 0;
  }
  return Math.ceil((fin - maintenant) / 1000);
}

/**
 * L'erreur dit-elle que la TABLE (ou une de ses colonnes) n'existe pas ? Codes PostgreSQL 42P01 (table inconnue) et 42703 (colonne inconnue) :
 * une base où la migration des compteurs n'a jamais été appliquée — pas une panne. PUR.
 */
export function estSchemaAbsent(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  return code === '42P01' || code === '42703';
}

/** Une ligne au journal du serveur, une fois par minute au plus, SANS aucun identifiant ni adresse (rien de personnel). */
export function signalerPanneEssais(quoi: 'lecture' | 'écriture' | 'table absente', maintenant: number = Date.now()): void {
  if (maintenant - dernierSignal < 60_000) return;
  dernierSignal = maintenant;
  console.error(quoi === 'table absente'
    ? '[limite-essais] la table des compteurs est ABSENTE de cette base : la limite d’essais ne fonctionne pas (migration à appliquer) — les essais passent, comme avant'
    : `[limite-essais] compteurs indisponibles (${quoi}) : les essais sont refusés tant que la panne dure`);
}

/** Le verdict d'une LECTURE des compteurs qui a échoué : fermée (panne), sauf table absente (la limite n'a jamais existé sur cette base). */
export function verdictApresEchecDeLecture(e: unknown): VerdictEssais {
  if (estSchemaAbsent(e)) { signalerPanneEssais('table absente'); return { bloque: false, retryAfter: 0 }; }
  signalerPanneEssais('lecture');
  return verdictCompteursIllisibles();
}

/** Après une ÉCRITURE d'échec impossible : la clé est retenue 30 s (panne), sauf table absente. */
export function retenirApresEchecDEcriture(cle: string, e: unknown): void {
  if (estSchemaAbsent(e)) { signalerPanneEssais('table absente'); return; }
  retenirEchecNonEnregistre(cle);
  signalerPanneEssais('écriture');
}

/** Nombre de clés retenues (épreuves). */
export function nombreDeClesRetenues(): number {
  return nonEnregistres.size;
}

/** Remise à zéro (épreuves seulement). */
export function oublierPannes(): void {
  nonEnregistres.clear();
  dernierSignal = 0;
}
