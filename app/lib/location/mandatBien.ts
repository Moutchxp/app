/**
 * ══ 🔴🔴 LOCATION — LE MANDAT D'UN BIEN, SELON « BIEN EN GESTION ? » (Arno, 21/10/2026, migration 397). PUR. ═══════════════
 *
 * À « Nouveau bien », Oui ouvre « Mandat de gestion », Non ouvre « Mandat de transaction locative » : n° (texte libre) et date de
 * signature, FACULTATIFS. Seul le mandat du choix FINAL est enregistré. Il est rattaché au PROPRIÉTAIRE (les champs existants de
 * sa fiche : `numero_mandat_gestion` / `numero_mandat_transaction`, et leur date — 397) et au BIEN par sa réponse « Bien en
 * gestion ? » (Oui → mandat de gestion, Non → mandat de transaction). Aucune structure en double.
 */

export type SorteMandat = 'gestion' | 'transaction';
export interface Mandat { numero: string | null; signeLe: string | null }
export interface SaisieMandat { sorte: SorteMandat; numero: string | null; signeLe: string | null }

export const LIBELLE_MANDAT: Record<SorteMandat, string> = { gestion: 'Mandat de gestion', transaction: 'Mandat de transaction locative' };
export const sorteDuBien = (enGestion: boolean | null | undefined): SorteMandat | null => (enGestion === true ? 'gestion' : enGestion === false ? 'transaction' : null);

const dateFr = (iso: string): string => iso.split('-').reverse().join('/');

/** La saisie envoyée : la sorte (celle du choix final), le n° (80 caractères), la date « AAAA-MM-JJ ». `null` = rien saisi. PUR. */
export function verifierMandat(brut: unknown): { ok: true; mandat: SaisieMandat | null } | { ok: false; motif: string } {
  if (brut === undefined || brut === null) return { ok: true, mandat: null };
  if (typeof brut !== 'object') return { ok: false, motif: 'Mandat illisible.' };
  const b = brut as Record<string, unknown>;
  const sorte = b.sorte === 'gestion' || b.sorte === 'transaction' ? b.sorte : null;
  if (sorte === null) return { ok: false, motif: 'Mandat : la sorte (gestion ou transaction) manque.' };
  const numero = typeof b.numero === 'string' && b.numero.trim() !== '' ? b.numero.trim().slice(0, 80) : null;
  const brutDate = typeof b.signeLe === 'string' ? b.signeLe.trim() : '';
  if (brutDate !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(brutDate) || Number.isNaN(Date.parse(`${brutDate}T12:00:00Z`)))) {
    return { ok: false, motif: `${LIBELLE_MANDAT[sorte]} : la date de signature est à saisir au format JJ/MM/AAAA.` };
  }
  const signeLe = brutDate === '' ? null : brutDate;
  return { ok: true, mandat: numero === null && signeLe === null ? null : { sorte, numero, signeLe } };
}

/** « Mandat de gestion n° MG-41, signé le 15/10/2026 » ; `null` si rien n'est connu. PUR. */
export function libelleMandat(sorte: SorteMandat, m: Mandat): string | null {
  if (m.numero === null && m.signeLe === null) return null;
  return [`${LIBELLE_MANDAT[sorte]}${m.numero ? ` n° ${m.numero}` : ''}`, m.signeLe ? `signé le ${dateFr(m.signeLe)}` : null].filter((x) => x !== null).join(', ');
}

/**
 * ══ 🔴🔴 LE MANDAT DE GESTION D'UN BIEN EN GESTION : SON N° ET SA DATE DE SIGNATURE, OBLIGATOIRES (Arno, 13/12/2026) ═════════════════════════════
 * « [Mandat de gestion : N° de mandat et Date de signature] ces 2 champs doivent être obligatoires et pas facultatifs. » — et la date de signature est
 * la SEULE date du mandat (« Jamais de double saisie ! ») : elle fait entrer la gestion dans le suivi, comme le bloc « Date du mandat de gestion »
 * retiré de « Oui, loué ». Le N° : non vide une fois les espaces retirés ; la date : valide (JJ/MM/AAAA), jamais dans le futur. L'écran (« Reste à
 * renseigner ») et le serveur (refus, rien n'est écrit) lisent la même règle. « Location seule » : le mandat de transaction locative reste facultatif. PUR.
 */
export const MANQUE_NUMERO_MANDAT_GESTION = 'Mandat de gestion : le N° de mandat est obligatoire.';
export const MANQUE_DATE_MANDAT_GESTION = 'Mandat de gestion : la date de signature est obligatoire (JJ/MM/AAAA).';
export const MOTIF_DATE_MANDAT_GESTION_FUTURE = 'Mandat de gestion : la date de signature ne peut pas être dans le futur.';

/** Ce qui manque au mandat de gestion (clés de « Reste à renseigner ») ; vide : il est complet. `aujourdhui` : AAAA-MM-JJ (Paris). PUR. */
export function manquesMandatGestion(m: { numero?: unknown; signeLe?: unknown } | null | undefined, aujourdhui: string): { mandatNumero?: string; mandatDate?: string } {
  const r: { mandatNumero?: string; mandatDate?: string } = {};
  const numero = typeof m?.numero === 'string' ? m.numero.trim() : '';
  if (numero === '') r.mandatNumero = MANQUE_NUMERO_MANDAT_GESTION;
  const date = typeof m?.signeLe === 'string' ? m.signeLe.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00Z`))) r.mandatDate = MANQUE_DATE_MANDAT_GESTION;
  else if (date > aujourdhui) r.mandatDate = MOTIF_DATE_MANDAT_GESTION_FUTURE;
  return r;
}

/** Le refus du serveur (les manques, d'une phrase) ; `null` : le mandat de gestion est complet. PUR. */
export function refusMandatGestion(m: { numero?: unknown; signeLe?: unknown } | null | undefined, aujourdhui: string): string | null {
  const l = Object.values(manquesMandatGestion(m, aujourdhui));
  return l.length === 0 ? null : l.join(' ');
}
