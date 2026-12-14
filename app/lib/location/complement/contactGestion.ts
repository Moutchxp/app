/**
 * 🔴🔴 (Arno, 15/12/2026) LES COORDONNÉES DE LA GESTION MONTRÉES AU PROPRIÉTAIRE — « Vos informations n'ont pas pu être transmises au service gestion.
 * Réessayez dans quelques minutes, ou contactez-nous : [téléphone et e-mail de la gestion] ». Le téléphone n'existait nulle part dans l'application : il se
 * règle dans Location › Paramètres › « Complément propriétaire » (jamais un numéro écrit dans le code). Sans e-mail réglé : l'adresse de gestion. PUR.
 */
export interface ContactGestionSaisi { telephone: string | null; email: string | null }

export const MOTIF_TELEPHONE = 'Le téléphone ne s’écrit qu’avec des chiffres, des espaces et + ( ) . - (6 à 15 chiffres).';
export const MOTIF_EMAIL = 'L’adresse e-mail n’est pas valide (exemple : gestion@exemple.fr).';

/** La saisie de l'écran, contrôlée : chaque champ vide vaut « non réglé ». Les mêmes règles que la base (561). PUR. */
export function verifierContactGestion(brut: { telephone?: unknown; email?: unknown }): ({ ok: true } & ContactGestionSaisi) | { ok: false; motif: string } {
  const texte = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
  const t = texte(brut.telephone);
  const e = texte(brut.email).toLowerCase();
  if (t !== '') {
    const chiffres = t.replace(/\D/g, '').length;
    if (!/^[0-9 +().-]+$/.test(t) || t.length < 4 || t.length > 40 || chiffres < 6 || chiffres > 15) return { ok: false, motif: MOTIF_TELEPHONE };
  }
  if (e !== '' && (e.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))) return { ok: false, motif: MOTIF_EMAIL };
  return { ok: true, telephone: t === '' ? null : t, email: e === '' ? null : e };
}
