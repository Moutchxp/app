/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — L'ENVOI D'UN MAIL (Arno, 05/12/2026) ══════════════════════════════════════════════════════════════════════
 *
 * Par l'API Gmail de gestion@ (`transportParDefaut`, derrière `avecVerrouTest`), comme les autres mails du service gestion.
 * 🔴 RECETTE : TOUT mail de ce module part vers l'adresse de `RECETTE_ENVOI_REEL_VERS` (a.jorel@sansvisavis.com) et rien d'autre, les
 * destinataires d'origine rappelés dans l'objet ; sans cette variable, le mail reste simulé (garde de recette). Hors recette, sur une machine
 * qui n'est pas la production, la garde existante refuse tout envoi. Jamais d'exception : l'issue est rendue.
 */
import { randomBytes } from 'node:crypto';
import { hostname } from 'node:os';
import { chargerConfigGestion } from '../../gestion/config';
import { transportParDefaut, type TransportDemande } from '../../gestion/envoiDemandeTache';
import { fabriquerMessageId } from '../../gestion/envoiGmail';
import { etatRecette } from '../../recette/modeEtat';

export interface MailComplement { a: string[]; cc?: string[]; objet: string; texte: string; html: string }
export type IssueMail = { ok: true; a: string[]; redirige: boolean; simule?: true } | { ok: false; motif: string };

/** Les destinataires effectifs : en RECETTE, l'adresse d'essai seule (objet annoté) ; sinon tels quels. PUR. */
export function destinatairesEffectifs(m: MailComplement, env: Record<string, string | undefined>, machine = ''):
  { a: string[]; cc: string[]; objet: string; redirige: boolean } {
  const recette = etatRecette(env, machine).actif;
  const essai = (env.RECETTE_ENVOI_REEL_VERS ?? '').trim().toLowerCase();
  const cc = m.cc ?? [];
  if (recette && essai !== '') {
    const origine = [...m.a, ...cc].join(', ');
    return { a: [essai], cc: [], objet: `[RECETTE → ${origine}] ${m.objet}`, redirige: true };
  }
  // recette sans adresse d'essai : AUCUN destinataire réel (le mail est simulé ici même, sans compter sur la garde réseau)
  if (recette) return { a: [], cc: [], objet: `[RECETTE] ${m.objet}`, redirige: false };
  return { a: m.a, cc, objet: m.objet, redirige: false };
}

export async function envoyerMailComplement(m: MailComplement, deps: { transport?: TransportDemande; env?: Record<string, string | undefined> } = {}): Promise<IssueMail> {
  try {
    const env = deps.env ?? process.env;
    const d = destinatairesEffectifs(m, env, hostname());
    if (d.a.length === 0) {
      if (etatRecette(env, hostname()).actif) return { ok: true, a: [], redirige: false, simule: true };
      return { ok: false, motif: 'aucun destinataire' };
    }
    const expediteur = (await chargerConfigGestion().catch(() => null))?.adresseGestion ?? 'gestion@criterimmo.fr';
    const domaine = expediteur.split('@')[1] ?? 'criterimmo.fr';
    const r = await (deps.transport ?? transportParDefaut(env)).envoyer({
      de: expediteur, deNom: 'Gestion', a: d.a, cc: d.cc, cci: [], objet: d.objet, corps: m.texte, corpsHtml: m.html,
      messageId: fabriquerMessageId(domaine, randomBytes(12).toString('hex'), new Date()),
    });
    return r.ok ? { ok: true, a: d.a, redirige: d.redirige } : { ok: false, motif: r.motif };
  } catch (e) {
    return { ok: false, motif: (e as Error)?.message || 'erreur inattendue' };
  }
}

/** La signature HTML du service gestion (vide si Google ne répond pas). */
export async function signatureGestion(): Promise<string> {
  const m = await import('../../gestion/signatureImagesReel').catch(() => null);
  return (await m?.signatureHtmlDeGestion().catch(() => '')) ?? '';
}
