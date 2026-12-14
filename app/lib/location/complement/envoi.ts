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
import { fabriquerMessageId, type PieceAEnvoyer } from '../../gestion/envoiGmail';
import { etatRecette } from '../../recette/modeEtat';
import { LISTE_BLANCHE_RECETTE } from '../../recette/garde';
import { deposerDansBoite, liensComplementDuTexte } from '../../recette/boite';

/**
 * 🔴🔴 (Arno, 14/12/2026, (B)) EN RECETTE, chaque mail de complément est noté dans la boîte de test AVEC SES LIENS (l'original et « Ouvrir en local ») :
 * simulé ou parti vers l'adresse d'essai, le formulaire s'ouvre sur ce Mac même quand le tunnel est arrêté. Jamais d'exception.
 */
function noterEnRecette(m: MailComplement, d: { a: string[]; redirige: boolean }, issue: 'simule' | 'envoye_reel' | 'refuse', motif: string | null = null): void {
  try {
    const vers = d.a.length === 0 ? 'Simulé : aucune adresse d’essai (RECETTE_ENVOI_REEL_VERS), rien n’est parti.'
      : `${issue === 'refuse' ? 'NON PARTI' : 'Parti'} vers ${d.a.join(', ')}${d.redirige ? ' (redirigé)' : ''}${motif !== null ? ` — ${motif}` : ''}.`;
    deposerDansBoite({ canal: 'complement', issue, a: [...m.a, ...(m.cc ?? [])].join(', '), objet: m.objet, apercu: vers, liens: liensComplementDuTexte(m.texte),
      ...(m.pieces !== undefined && m.pieces.length > 0 ? { pieces: m.pieces.map((x) => x.nom) } : {}) });
  } catch { /* la boîte ne bloque jamais un envoi */ }
}

/** 🔴 (Arno, 14/12/2026, (C)) `pieces` : les fichiers joints (le récapitulatif d'une réponse à la boîte générale). */
export interface MailComplement { a: string[]; cc?: string[]; objet: string; texte: string; html: string; pieces?: PieceAEnvoyer[] }
/**
 * 🔴 (Arno, 14/12/2026) `de` : l'adresse d'expédition réellement employée, gardée avec le mail pour l'historique du bien (absente d'un envoi simulé) ;
 * `gmailId` (C) : l'identifiant Gmail du message parti (sa capture dans la boîte Gestion) — `null` : aucun (factice, intercepté).
 */
export type IssueMail = { ok: true; a: string[]; redirige: boolean; simule?: true; de?: string; gmailId?: string | null } | { ok: false; motif: string };

/** La ligne discrète ajoutée en bas d'un mail parti pour de vrai au client d'essai (recette). */
export const PIED_RECETTE = 'Envoi de recette';

/**
 * Les destinataires effectifs. RECETTE : un mail adressé au SEUL client d'essai (`RECETTE_CLIENT_ESSAI`, Arno 05/12/2026) part tel quel — même
 * objet qu'un vrai envoi, une ligne « Envoi de recette » en bas ; tout autre mail (copies, notifications, gestion@, un autre propriétaire) part
 * vers l'adresse d'essai INTERNE (`RECETTE_ENVOI_REEL_VERS`), objet annoté. Sans adresse d'essai : aucun destinataire (simulé). PUR.
 */
export function destinatairesEffectifs(m: MailComplement, env: Record<string, string | undefined>, machine = ''):
  { a: string[]; cc: string[]; objet: string; redirige: boolean; pied: boolean } {
  const recette = etatRecette(env, machine).actif;
  const essai = (env.RECETTE_ENVOI_REEL_VERS ?? '').trim().toLowerCase();
  // 🔴 (05/12/2026) seule une adresse de la LISTE BLANCHE en dur compte, comparée exactement ; toute autre est ignorée (le mail va à l'adresse interne)
  const clientBrut = (env.RECETTE_CLIENT_ESSAI ?? '').trim().toLowerCase();
  const client = LISTE_BLANCHE_RECETTE.includes(clientBrut) ? clientBrut : '';
  const cc = m.cc ?? [];
  const tous = [...m.a, ...cc].map((x) => x.trim().toLowerCase());
  if (recette && essai !== '' && client !== '' && tous.length > 0 && tous.every((x) => x === client)) {
    return { a: [client], cc: [], objet: m.objet, redirige: false, pied: true };
  }
  if (recette && essai !== '') {
    return { a: [essai], cc: [], objet: `[RECETTE → ${[...m.a, ...cc].join(', ')}] ${m.objet}`, redirige: true, pied: false };
  }
  // recette sans adresse d'essai : AUCUN destinataire réel (le mail est simulé ici même, sans compter sur la garde réseau)
  if (recette) return { a: [], cc: [], objet: `[RECETTE] ${m.objet}`, redirige: false, pied: false };
  return { a: m.a, cc, objet: m.objet, redirige: false, pied: false };
}

export async function envoyerMailComplement(m: MailComplement, deps: { transport?: TransportDemande; env?: Record<string, string | undefined> } = {}): Promise<IssueMail> {
  try {
    const env = deps.env ?? process.env;
    const d = destinatairesEffectifs(m, env, hostname());
    const recette = etatRecette(env, hostname()).actif;
    if (d.a.length === 0) {
      if (recette) { noterEnRecette(m, d, 'simule'); return { ok: true, a: [], redirige: false, simule: true }; }
      return { ok: false, motif: 'aucun destinataire' };
    }
    const expediteur = (await chargerConfigGestion().catch(() => null))?.adresseGestion ?? 'gestion@criterimmo.fr';
    const domaine = expediteur.split('@')[1] ?? 'criterimmo.fr';
    const r = await (deps.transport ?? transportParDefaut(env)).envoyer({
      de: expediteur, deNom: 'Gestion', a: d.a, cc: d.cc, cci: [], objet: d.objet,
      corps: d.pied ? `${m.texte}\n\n${PIED_RECETTE}` : m.texte,
      corpsHtml: d.pied ? `${m.html}<p style="margin:18px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#9aa0a6">${PIED_RECETTE}</p>` : m.html,
      messageId: fabriquerMessageId(domaine, randomBytes(12).toString('hex'), new Date()),
      ...(m.pieces !== undefined && m.pieces.length > 0 ? { pieces: m.pieces } : {}),
    });
    if (recette) noterEnRecette(m, d, r.ok ? 'envoye_reel' : 'refuse', r.ok ? null : r.motif);
    // 🔴 (C) l'identifiant Gmail : seulement un VRAI (un envoi intercepté de recette rend « recette-… », un faux transport rien)
    return r.ok ? { ok: true, a: d.a, redirige: d.redirige, de: expediteur, gmailId: r.id !== null && !r.id.startsWith('recette-') ? r.id : null } : { ok: false, motif: r.motif };
  } catch (e) {
    return { ok: false, motif: (e as Error)?.message || 'erreur inattendue' };
  }
}

/** La signature HTML du service gestion (vide si Google ne répond pas). */
export async function signatureGestion(): Promise<string> {
  const m = await import('../../gestion/signatureImagesReel').catch(() => null);
  return (await m?.signatureHtmlDeGestion().catch(() => '')) ?? '';
}
