/**
 * ══ 🔴🔴 LE RÉCAPITULATIF D'UNE RÉPONSE DU PROPRIÉTAIRE : ENVOYÉ, ENTRÉ DANS LA BOÎTE GESTION, CLASSÉ SUR LE BIEN (Arno, 14/12/2026, (C)) ═══════════════
 *
 * ARNO : « lorsque le propriétaire répond et m'envoie des pièces jointes, les pièces jointes qui peuvent s'auto-classer se classent, par contre il faut
 * tout de même que je reçoive le mail avec ses pièces jointes en boîte mail générale et classé dans l'historique du bien concerné. »
 *
 *   ① UN mail à la boîte générale (gestion@, un seul destinataire ; en recette, redirigé comme d'habitude), composé par `recapitulatif.ts`, avec les
 *     pièces de CETTE réponse jointes dans la limite d'envoi (au-delà : un lien sécurisé par pièce) ; un refus de la messagerie avec pièces → un second
 *     envoi, toutes les pièces en lien ;
 *   ② parti, il ENTRE AUSSITÔT dans la boîte Gestion par la CAPTURE IMMÉDIATE des envois (l'original relu chez Gmail, écrit par le chemin de la relève :
 *     mêmes pièces, même fil — la relève, ensuite, le reconnaît et ne le double pas) ;
 *   ③ il est RATTACHÉ au bien, confirmé et posé automatiquement (« Classé » dans la boîte, dans l'historique mail du bien, pièces ouvrables).
 * Le rangement des pièces dans le Drive reste celui de la VALIDATION (`piecesRepo`) : ce mail n'en range aucune. Jamais d'exception, jamais bloquant :
 * l'issue est rendue et journalisée (`mail_recapitulatif`).
 */
import 'server-only';
import { query } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { adresseApplication } from '../../gestion/adresseApplication';
import { chargerConfigGestion } from '../../gestion/config';
import { libelleComplet } from './catalogue';
import { journaliser } from './demandeRepo';
import { envoyerMailComplement, type IssueMail, type MailComplement } from './envoi';
import { htmlRecap, objetRecap, repartirEnEnvois, texteRecap, type DonneesRecap, type PieceRecap } from './recapitulatif';
import { AUTEUR_CLASSEMENT_COMPLEMENT, DEPS_BOITE, MOTIFS_CLASSEMENT } from './boiteGestionRepo';
import { piecesEnBase } from './piecesRepo';
import { phraseEcart, preRemplissageLisible } from './ecartAgo';
import { piecesNonJointes } from './pieces';
import { preRemplissageEnBase } from './ecartAgoRepo';

/** L'auteur du classement : le système, au nom du complément (le statut dit qui l'a posé) — le même pour tous les mails du complément. */
export const AUTEUR_RECAP: Auteur = AUTEUR_CLASSEMENT_COMPLEMENT;
export const MOTIF_CLASSEMENT_RECAP = MOTIFS_CLASSEMENT.recapitulatif;

export interface DemandeRecap {
  id: number; lot_id: number | null; public_nom: string | null; public_prenom: string | null; public_adresse: string | null; destinataire_email: string | null;
}
export type IssueRecap =
  | { etat: 'envoye' | 'simule'; jointes: number; liens: number; messageId: number | null; classe: boolean; motif: string | null;
    /** 🔴🔴 (Arno, 15/12/2026, après-midi) le nombre de mails (plusieurs : les pièces réparties, toutes jointes) */ mails?: number }
  | { etat: 'echec'; motif: string };

export interface DepsRecap {
  envoyer: (m: MailComplement) => Promise<IssueMail>;
  octets: (cleStockage: string) => Promise<Uint8Array | null>;
  /** la capture immédiate du message parti : l'identifiant de sa ligne dans la boîte Gestion */
  capturer: (gmailId: string) => Promise<{ messageId: number } | { motif: string }>;
  rattacher: (messageId: number, lotCle: string) => Promise<{ ok: true } | { ok: false; motif: string }>;
  adresseGestion: () => Promise<string>;
  base: () => string;
}

/** Le lien sécurisé d'une pièce (la route du complément, réservée à l'administration, session exigée). */
export const lienPieceSecurise = (base: string, id: number): string => `${base}/api/admin/location/complement?piece=${id}`;

const DEPS_RECAP: DepsRecap = {
  envoyer: (m) => envoyerMailComplement(m),
  octets: async (cle) => (await import('./piecesRepo')).octetsPiece(cle),
  // 🔴🔴 (Arno, 15/12/2026, après-midi) la même capture et le même classement que les autres mails du complément (`boiteGestionRepo`)
  capturer: (gmailId) => DEPS_BOITE.capturer(gmailId),
  rattacher: (messageId, lotCle) => DEPS_BOITE.rattacher(messageId, lotCle, MOTIF_CLASSEMENT_RECAP),
  adresseGestion: async () => (await chargerConfigGestion().catch(() => null))?.adresseGestion ?? 'gestion@criterimmo.fr',
  base: () => adresseApplication().base,
};

/** ENVOYER LE RÉCAPITULATIF d'une réponse, puis le capturer et le classer sur le bien. Jamais d'exception. */
export async function envoyerRecapitulatif(o: { reponseId: number; demande: DemandeRecap; valeurs: Readonly<Record<string, unknown>>; commentaire: string | null;
  /** 🔴🔴 (Arno, 15/12/2026) les dates d'AGO de cette réponse qui diffèrent de la date enregistrée (dites en rouge) */ ecarts?: readonly { cle: string; enregistree: string; saisie: string }[] },
  deps: DepsRecap = DEPS_RECAP): Promise<IssueRecap> {
  const d = o.demande;
  try {
    // les pièces de CETTE réponse (la 559) ; la référence du bien (sa clé WIPPIMMO : la cible du classement)
    const pieces: (PieceRecap & { cle: string })[] = !(await piecesEnBase()) ? [] : (await query<{ id: string; nom: string; type_mime: string; taille: string; cle_stockage: string }>(
      'SELECT id::text, nom, type_mime, taille::text, cle_stockage FROM location_complement_piece WHERE reponse_id = $1 ORDER BY id', [o.reponseId])).rows
      .map((x) => ({ id: Number(x.id), nom: x.nom, type: x.type_mime, taille: Number(x.taille), cle: x.cle_stockage }));
    const lotCle = d.lot_id === null ? null
      : (await query<{ cle: string | null }>('SELECT wippimmo_id::text AS cle FROM gestion_annuaire_lot WHERE id = $1', [d.lot_id])).rows[0]?.cle ?? null;
    // la valeur lisible du suivi (chargée à l'appel : le suivi importe le traitement, qui appelle ce module)
    const { valeurLisible } = await import('./suiviRepo');
    const informations = Object.entries(o.valeurs).map(([cle, v]) => {
      const e = (o.ecarts ?? []).find((x) => x.cle === cle);
      return { libelle: libelleComplet(cle), valeur: valeurLisible(cle, v) ?? String(v), ...(e !== undefined ? { ecart: phraseEcart(e) } : {}) };
    });
    const base = deps.base();
    // ① 🔴🔴 (Arno, 15/12/2026, après-midi) « les fichiers reçus en VRAIES pièces jointes […] Si le total dépasse 20 Mo : plusieurs mails numérotés » : TOUTES
    //    les pièces, réparties en mails de 17 Mo de fichiers au plus (la limite de Gmail, encodage compris) ; une pièce illisible sur le stockage passe en lien
    const groupes = repartirEnEnvois(pieces);
    const fichiers: { id: number; nom: string; typeMime: string; octets: Buffer }[] = [];
    for (const p of pieces) {
      const octets = await deps.octets(p.cle);
      if (octets !== null) fichiers.push({ id: p.id, nom: p.nom, typeMime: p.type, octets: Buffer.from(octets) });
    }
    const lisibles = new Set(fichiers.map((f) => f.id));
    const total = groupes.length;
    const mailDe = new Map(groupes.flatMap((g, i) => g.filter((x) => lisibles.has(x.id)).map((x) => [x.id, i + 1] as const)));
    // 🔴🔴 (Arno, 15/12/2026, après-midi) « Envoyer sans ces pièces » : celles dont l'information a été SAISIE sans le document (jamais une date connue laissée telle quelle)
    const pre = (await preRemplissageEnBase().catch(() => false))
      ? preRemplissageLisible((await query<{ v: unknown }>('SELECT public_valeurs AS v FROM location_complement_demande WHERE id = $1', [d.id])).rows[0]?.v) : null;
    const sans = piecesNonJointes(o.valeurs, pieces.map((p) => p.cle), pre);
    const donnees = (ids: number[], index: number): DonneesRecap => ({ nom: d.public_nom, prenom: d.public_prenom, email: d.destinataire_email, adresse: d.public_adresse,
      reference: lotCle, informations, commentaire: o.commentaire, pieces, jointes: ids, lienSuivi: `${base}/admin/location/complements?demande=${d.id}`,
      lienPiece: (id) => lienPieceSecurise(base, id), ...(sans.length > 0 ? { sans } : {}),
      ...(total > 1 ? { partie: { index, total }, ailleurs: Object.fromEntries([...mailDe].filter(([id, k]) => k !== index && !ids.includes(id))) } : {}) });
    // 🔴 un mail = un destinataire : la seule boîte générale
    const a = [await deps.adresseGestion()];
    const mail = (ids: number[], index: number): MailComplement => {
      const x = donnees(ids, index);
      return { a, objet: objetRecap(x), texte: texteRecap(x), html: htmlRecap(x), pieces: fichiers.filter((f) => ids.includes(f.id)).map((f) => ({ nom: f.nom, typeMime: f.typeMime, octets: f.octets })) };
    };
    const issues: Extract<IssueRecap, { etat: 'envoye' | 'simule' }>[] = [];
    for (let i = 0; i < total; i++) {
      const index = i + 1;
      let ids = groupes[i]!.map((x) => x.id).filter((id) => lisibles.has(id));
      let r = await deps.envoyer(mail(ids, index));
      // un refus avec des pièces jointes (taille, type) : un second envoi de CE mail, ses pièces en lien — le mail arrive quand même
      let motifPieces: string | null = null;
      if (!r.ok && ids.length > 0) { motifPieces = r.motif; ids = []; r = await deps.envoyer(mail(ids, index)); }
      const partie = total > 1 ? { partie: `${index}/${total}` } : {};
      if (!r.ok) {
        await journaliser((s, p) => query(s, p), { demandeId: d.id, evenement: 'mail_recapitulatif', resultat: 'echec', detail: { reponse: o.reponseId, motif: r.motif.slice(0, 300), ...partie } });
        return { etat: 'echec', motif: total > 1 ? `mail ${index}/${total} : ${r.motif}` : r.motif };
      }
      // ② ③ la boîte Gestion, puis le bien : seulement un message réellement parti (un identifiant Gmail) et un bien connu
      let messageId: number | null = null; let classe = false; let motif: string | null = motifPieces === null ? null : `pièces passées en lien (${motifPieces.slice(0, 120)})`;
      if (r.gmailId != null) {
        const c = await deps.capturer(r.gmailId).catch((e: unknown) => ({ motif: (e as Error)?.message ?? 'capture impossible' }));
        if ('messageId' in c) {
          messageId = c.messageId;
          if (lotCle !== null) {
            const k = await deps.rattacher(c.messageId, lotCle).catch((e: unknown) => ({ ok: false as const, motif: (e as Error)?.message ?? 'classement impossible' }));
            classe = k.ok;
            if (!k.ok) motif = `classement : ${k.motif}`;
          } else motif = 'aucun bien : le mail reste à classer';
        } else motif = `boîte Gestion : ${c.motif}`;
      }
      const etat = r.simule === true ? 'simule' as const : 'envoye' as const;
      const liens = total > 1 ? groupes[i]!.length - ids.length : pieces.length - ids.length;
      await journaliser((s, p) => query(s, p), { demandeId: d.id, evenement: 'mail_recapitulatif', resultat: etat,
        detail: { reponse: o.reponseId, a: r.a, jointes: ids.length, liens, messageId, classe, ...partie, ...(motif !== null ? { motif } : {}) } });
      issues.push({ etat, jointes: ids.length, liens, messageId, classe, motif });
    }
    if (issues.length === 1) return issues[0]!;
    const motifs = issues.map((x, i) => (x.motif === null ? null : `mail ${i + 1}/${total} : ${x.motif}`)).filter((x): x is string => x !== null);
    return { etat: issues.every((x) => x.etat === 'simule') ? 'simule' : 'envoye', jointes: issues.reduce((n, x) => n + x.jointes, 0), liens: issues.reduce((n, x) => n + x.liens, 0),
      messageId: issues[0]!.messageId, classe: issues.every((x) => x.classe), motif: motifs.length === 0 ? null : motifs.join(' ; '), mails: total };
  } catch (e) {
    return { etat: 'echec', motif: (e as Error)?.message || 'erreur inattendue' };
  }
}
