/**
 * ══ 🔴🔴 L'ENVELOPPE DE CONVERSATION D'UNE LIGNE DE SUIVI (Arno, 03/12/2026). PUR, lisible par l'écran. ════════════════════════════════════════════════
 * « Elle ne s'affiche QUE si la ligne a une conversation mail ouverte […] Elle affiche le NOMBRE d'échanges de la conversation (mails envoyés + reçus) […]
 * Couleur des TRAITS, selon le contenu (la couleur la plus avancée l'emporte) : VERT : au moins un mail reçu d'un destinataire de la conversation contient une
 * pièce jointe ; sinon ORANGE : au moins un destinataire a répondu (sans pièce jointe) ; sinon ROUGE : des mails ont été envoyés et aucun n'a reçu de réponse.
 * Les signatures d'e-mail ne comptent PAS comme pièces jointes. »
 *   · la conversation = celle de la ligne (ses fils : les mails partis de sa boîte et leurs réponses — la même que « Justificatif reçu ») ;
 *   · un mail REÇU dans ces fils est la réponse d'un destinataire de la conversation (locataire ou propriétaire, selon les destinataires des mails) ;
 *   · ses VRAIES pièces : la règle de la Gestion (`vraiesPiecesDuMessage` : images de signature et fichiers système écartés), appliquée par le serveur.
 */
export type CouleurEnveloppe = 'rouge' | 'orange' | 'vert';
/** Un message de la conversation, tel que le serveur l'a lu : son sens, sa date (AAAA-MM-JJ…), le nombre de ses VRAIES pièces (signatures exclues). */
export interface MessageEnveloppe { sens: 'recu' | 'envoye'; le: string | null; vraiesPieces: number }
export interface EtatEnveloppe {
  nombre: number; envoyes: number; recus: number; recusAvecPiece: number; couleur: CouleurEnveloppe;
  /** la date (AAAA-MM-JJ) de la dernière réponse avec pièce, sinon de la dernière réponse ; `null` : aucune réponse */ dateReponse: string | null;
}

/**
 * L'état de l'enveloppe d'une ligne : ses messages (tous ses fils réunis) et les mails partis pas encore relevés (`enAttente`, comptés comme envoyés) ;
 * `null` : aucune conversation (pas d'enveloppe). PUR.
 */
export function etatEnveloppe(messages: readonly MessageEnveloppe[], enAttente = 0): EtatEnveloppe | null {
  const recus = messages.filter((m) => m.sens === 'recu');
  const envoyes = messages.length - recus.length + Math.max(0, enAttente);
  const nombre = envoyes + recus.length;
  if (nombre === 0) return null;
  const avecPiece = recus.filter((m) => m.vraiesPieces > 0);
  const couleur: CouleurEnveloppe = avecPiece.length > 0 ? 'vert' : recus.length > 0 ? 'orange' : 'rouge';
  const dates = (l: readonly MessageEnveloppe[]): string | null => l.map((m) => (m.le ?? '').slice(0, 10)).filter((d) => d !== '').reduce<string | null>((a, b) => (a === null || b > a ? b : a), null);
  return { nombre, envoyes, recus: recus.length, recusAvecPiece: avecPiece.length, couleur, dateReponse: avecPiece.length > 0 ? dates(avecPiece) : dates(recus) };
}

const pl = (n: number, s: string, p = `${s}s`): string => `${n} ${n > 1 ? p : s}`;
const fr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
/** L'info-bulle, en français simple : « 3 échanges — 2 envoyés, 1 réponse avec pièce jointe (12/11/2026) ». PUR. */
export function infobulleEnveloppe(e: EtatEnveloppe): string {
  const reponses = e.recus === 0 ? 'aucune réponse'
    : e.recusAvecPiece > 0 ? `${pl(e.recus, 'réponse')}${e.recusAvecPiece === e.recus ? ' avec pièce jointe' : `, dont ${e.recusAvecPiece} avec pièce jointe`}`
      : `${pl(e.recus, 'réponse')} sans pièce jointe`;
  return `${pl(e.nombre, 'échange')} — ${pl(e.envoyes, 'envoyé')}, ${reponses}${e.dateReponse !== null ? ` (${fr(e.dateReponse)})` : ''}`;
}

/** La couleur des traits : une seule source, les jetons du thème (clair et sombre) — rouge, orange de l'urgence « Intermédiaire », vert. */
export const COULEURS_ENVELOPPE: Readonly<Record<CouleurEnveloppe, string>> = {
  rouge: 'var(--color-svv-red)', orange: 'var(--color-svv-urgence-orange)', vert: 'var(--color-svv-green)',
};
