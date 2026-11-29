/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 20h59, point 2) L'ACCORD SELON LA CIVILITÉ — UNE SEULE FONCTION ══════════════════════════════════════════════════════
 * « Elle reste » pour Mme, « Il reste » pour M., « Ce contact reste » sans civilité ; les participes suivent (« rattachée », « affectée »…). Pour tous les
 * messages qui parlent d'un contact (contacts du syndic, habitants et gardiens). Sans civilité, on ne devine pas : le masculin de « ce contact ». PUR.
 */
export interface Accord {
  /** le sujet en début de phrase : « Il » / « Elle » / « Ce contact » */ sujet: 'Il' | 'Elle' | 'Ce contact';
  /** le pronom en cours de phrase (« Oui, il ne travaille plus ici ») ; sans civilité : `null` (la phrase s'en passe) */ pronom: 'il' | 'elle' | null;
  /** la marque du féminin d'un participe ou d'un adjectif : « e » pour Mme */ e: '' | 'e';
}
export function accordContact(civilite: string | null | undefined): Accord {
  const c = (civilite ?? '').trim();
  if (c === 'Mme') return { sujet: 'Elle', pronom: 'elle', e: 'e' };
  if (c === 'M.') return { sujet: 'Il', pronom: 'il', e: '' };
  return { sujet: 'Ce contact', pronom: null, e: '' };
}
/** « rattaché » → « rattachée » pour Mme. PUR. */
export const accorde = (civilite: string | null | undefined, mot: string): string => `${mot}${accordContact(civilite).e}`;
