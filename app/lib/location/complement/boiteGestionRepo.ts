/**
 * ══ 🔴🔴 CHAQUE MAIL D'UNE DEMANDE, CLASSÉ DANS L'HISTORIQUE MAILS DU BIEN (Arno, 15/12/2026, après-midi) ════════════════════════════════════════════════════
 *
 * ARNO : « L'ensemble des échanges/relances doivent se retrouver dans les historiques mails du bien concerné. » — CE QU'IL Y AVAIT : seul le récapitulatif
 * entrait dans la boîte Gestion et se classait sur le bien ; la demande, les relances et l'accusé n'étaient gardés que dans la bande « Complément
 * propriétaire » (558), jamais dans l'historique mails du bien.
 *
 * Désormais chaque mail d'une demande — la demande, chaque relance, l'accusé au propriétaire, le récapitulatif, le décompte transmis aux destinataires réglés — parti de
 * gestion@ (un vrai identifiant Gmail) entre AUSSITÔT dans la boîte Gestion par la CAPTURE IMMÉDIATE des envois (l'original relu chez Gmail, écrit par le
 * chemin de la relève, qui ne le double pas ensuite), puis se CLASSE sur le bien (rattachement automatique, confirmé, avec son motif). Jamais d'exception,
 * jamais bloquant : l'issue est rendue (le journal de la demande la garde). Un mail simulé (recette sans envoi réel) n'a rien à capturer.
 */
import 'server-only';
import { query } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';

/** L'auteur du classement : le système, au nom du complément (le statut dit qui l'a posé). */
export const AUTEUR_CLASSEMENT_COMPLEMENT: Auteur = { id: null, libelle: 'Complément propriétaire (envoi automatique)' };

/** Le motif du classement de chaque sorte de mail (lisible dans la boîte Gestion). */
export const MOTIFS_CLASSEMENT = {
  demande: 'Demande de compléments au propriétaire (complément), classée d’office sur le bien',
  relance: 'Relance au propriétaire (complément), classée d’office sur le bien',
  redemande: 'Redemande au propriétaire (complément), classée d’office sur le bien',
  accuse: 'Accusé de réception au propriétaire (complément), classé d’office sur le bien',
  recapitulatif: 'Récapitulatif d’une réponse du propriétaire (complément), classé d’office sur le bien',
  decompte: 'Décompte de charges transmis à un destinataire réglé (complément), classé d’office sur le bien',
} as const;
export type SorteClassement = keyof typeof MOTIFS_CLASSEMENT;

export interface IssueClassement { messageId: number | null; classe: boolean; motif: string | null }

export interface DepsBoite {
  /** la capture immédiate du message parti : l'identifiant de sa ligne dans la boîte Gestion */
  capturer: (gmailId: string) => Promise<{ messageId: number } | { motif: string }>;
  rattacher: (messageId: number, lotCle: string, motif: string) => Promise<{ ok: true } | { ok: false; motif: string }>;
  /** la référence du bien (sa clé WIPPIMMO : la cible du classement) */
  lotCle: (lotId: number) => Promise<string | null>;
}

export const DEPS_BOITE: DepsBoite = {
  capturer: async (gmailId) => {
    const { capturerEnvoiImmediat } = await import('../../gestion/captureImmediate');
    const { depsCaptureImmediateReelle } = await import('../../gestion/captureImmediateReelle');
    const { jetonAccesGestion } = await import('../../gestion/jetonAcces');
    const issue = await capturerEnvoiImmediat(gmailId, depsCaptureImmediateReelle(async () => {
      const j = await jetonAccesGestion();
      return j.etat === 'ok' ? j.jeton : null;
    }));
    if (issue.etat === 'capture') return { messageId: issue.messageId };
    if (issue.etat === 'deja') {
      const { rows } = await query<{ id: string }>('SELECT id::text FROM gestion_message WHERE gmail_message_id = $1 ORDER BY id LIMIT 1', [gmailId]);
      return rows[0] !== undefined ? { messageId: Number(rows[0].id) } : { motif: 'déjà relevé par la boîte : il sera classé par la relève' };
    }
    return { motif: issue.motif };
  },
  rattacher: async (messageId, lotCle, motif) => {
    const { rattacher } = await import('../../gestion/rattachementRepo');
    const r = await rattacher({ messageId, cible: { sorte: 'lot', cle: lotCle, id: null }, auteur: AUTEUR_CLASSEMENT_COMPLEMENT, motif, origine: 'automatique' });
    return r.ok ? { ok: true } : { ok: false, motif: 'motif' in r ? String(r.motif) : 'refusé' };
  },
  lotCle: async (lotId) => (await query<{ cle: string | null }>('SELECT wippimmo_id::text AS cle FROM gestion_annuaire_lot WHERE id = $1', [lotId])).rows[0]?.cle ?? null,
};

/** Capture UN mail parti dans la boîte Gestion, puis le classe sur le bien. Jamais d'exception. */
export async function classerSurLeBien(o: { gmailId: string | null | undefined; lotId: number | null; sorte: SorteClassement }, deps: DepsBoite = DEPS_BOITE): Promise<IssueClassement> {
  try {
    if (o.gmailId === null || o.gmailId === undefined || o.gmailId === '') return { messageId: null, classe: false, motif: 'aucun envoi réel : rien à capturer' };
    const c = await deps.capturer(o.gmailId).catch((e: unknown) => ({ motif: (e as Error)?.message ?? 'capture impossible' }));
    if (!('messageId' in c)) return { messageId: null, classe: false, motif: `boîte Gestion : ${c.motif}` };
    const lotCle = o.lotId === null ? null : await deps.lotCle(o.lotId).catch(() => null);
    if (lotCle === null) return { messageId: c.messageId, classe: false, motif: 'aucun bien : le mail reste à classer' };
    const k = await deps.rattacher(c.messageId, lotCle, MOTIFS_CLASSEMENT[o.sorte]).catch((e: unknown) => ({ ok: false as const, motif: (e as Error)?.message ?? 'classement impossible' }));
    return { messageId: c.messageId, classe: k.ok, motif: k.ok ? null : `classement : ${k.motif}` };
  } catch (e) {
    return { messageId: null, classe: false, motif: (e as Error)?.message || 'erreur inattendue' };
  }
}

/** Le détail à verser au journal de la demande (rien si aucun envoi réel). */
export const refBoite = (b: IssueClassement | null): { boite?: IssueClassement } => (b === null ? {} : { boite: b });
