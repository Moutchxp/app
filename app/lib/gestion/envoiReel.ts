import { query } from '../db/client';
import { chargerConfigGestion } from './config';
import type { AncrageFil, DepsEnvoiComplet } from './envoi';
// 🔴 LOT RATTACHER-EN-ECRIVANT — les biens cochés pendant l'écriture, mis en attente de leur message.
import {
  demanderHorsGestionPourEnvoi, demanderInternePourEnvoi, enregistrerCiblesEnvoi,
} from './envoiCiblesRepo';
// 🔴 LOT COMPOSEUR-FENETRE-COMPLETE — le rattachement complet choisi dans le composeur (portée comprise).
import { enregistrerClassementEnvoi } from './envoiClassementRepo';
import { envoyerViaGmail } from './envoiGmail';
import { depsPiecesEnvoi, piecesDeLEnvoi } from './piecesEnvoiCablage';
import { recuperer } from '../stockage';
import { chercherParMessageId, COMPTE_GESTION, lireIdentifiants, rafraichirJeton } from './google';
import { lireJeton } from './googleJeton';
import { actionJournalEnvoi, cibleJournalEnvoi, commentaireJournalEnvoi } from './journalEnvoi';
import { motifLisible } from './motifEchec';
import { finaliserEnvoi, marquerBrouillonEnvoye, ouvrirEnvoi, rouvrirEnvoi } from './redactionRepo';
import { journalEnvoiDisponible } from './schema';
// LOT ETOILE-ET-SIGNATURE — la signature part avec son logo, incorporé au message (`cid:`), jamais par un lien.
import { imagesSignaturePourEnvoi } from './signatureImagesReel';
// 🔴 LOT MODALE-SUIVI-ET-DEFILEMENT (point 0) — les images du corps cité, incorporées comme celles de la signature.
import { imagesCiteesPourEnvoi } from './imagesCiteesReel';

/**
 * MODULE « GESTION » — LOT ENVOI-ARRIERE-PLAN : LE CÂBLAGE RÉEL D'UN ENVOI, EN UN SEUL ENDROIT.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 POURQUOI CE FICHIER EXISTE. Il y a désormais DEUX appelants de `envoyerMessage` : la route (envoi synchrone,
 * quand la migration 271 n'est pas là) et le travailleur de fond (file d'envoi). Recopier le câblage dans les deux
 * donnerait deux façons d'envoyer un mail — donc deux à surveiller, et un jour deux comportements. Le jeton, le
 * journal, les pièces, la finalisation : tout cela vit ici, une fois.
 *
 * ⚠️ CE FICHIER NE DÉCIDE RIEN. L'ordre des gestes reste dans `envoi.ts` ; ce qui est ici n'est que le monde réel
 * (Google, base, stockage) branché sur les points d'injection.
 *
 * 🔒 LE JETON DE gestion@ NE SORT PAS D'ICI, et il n'y a qu'UN endroit qui sait le rafraîchir — celui-ci.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

/**
 * CE À QUOI ON RÉPOND, lu dans le message d'origine : son `Message-ID`, sa chaîne `References`. C'est ce qui range
 * la réponse DANS le fil chez le correspondant — sans quoi le mail arrive orphelin, et personne ne voit de quoi on
 * parle.
 *
 * ⚠️ DÉPLACÉ ICI AU LOT ENVOI-ARRIERE-PLAN : la route n'est plus seule à envoyer, le travailleur de fond en a
 * besoin aussi, et deux copies de cette lecture divergeraient.
 */
export async function ancrageDuMessage(messageId: number | null): Promise<AncrageFil> {
  if (messageId === null) return { messageIdRfc: null, references: null, threadId: null };
  const { rows } = await query<{ message_id: string | null; references_brut: string | null }>(
    `SELECT message_id, references_brut FROM gestion_message WHERE id = $1`, [messageId]);
  return {
    messageIdRfc: rows[0]?.message_id?.trim() || null,
    references: rows[0]?.references_brut?.trim() || null,
    threadId: null, // Gmail retrouve le fil par les en-têtes ; on ne stocke pas encore son identifiant de fil.
  };
}

/** Ce que l'appelant doit fournir : la vérification du droit, et de quoi ancrer la réponse dans son fil. */
export interface CablageEnvoi {
  /**
   * 🔴 LE DROIT, RELU EN BASE À CHAQUE FOIS. La route le lit depuis la session ; le travailleur de fond le lit
   * depuis l'auteur enregistré dans la file. Un droit retiré entre le clic et l'envoi différé DOIT couper l'envoi :
   * c'est précisément le cas que la relecture en base existe pour attraper.
   */
  peutEnvoyer(): Promise<boolean>;
  ancrage(repondAMessageId: number | null): Promise<AncrageFil>;
  /** D'où vient l'envoi, pour les journaux du serveur. « route » ou « file ». */
  origine: string;
}

export function depsEnvoiReel(c: CablageEnvoi): DepsEnvoiComplet {
  const identifiants = lireIdentifiants();

  const deps: DepsEnvoiComplet = {
    peutEnvoyer: c.peutEnvoyer,
    jetonAcces: async () => {
      const jeton = lireJeton();
      if (identifiants === null || jeton === null) return null;
      try {
        const acces = await rafraichirJeton({ identifiants, refreshToken: jeton.refreshToken }, { fetch });
        return acces.ok ? acces.valeur : null;
      } catch {
        return null; // Google injoignable : on ne prétend pas envoyer, et le brouillon reste où il est
      }
    },
    expediteur: async () => {
      const config = await chargerConfigGestion();
      return { adresse: config.adresseGestion || COMPTE_GESTION, nom: 'Gestion' };
    },
    // Les PIÈCES, lues au dernier moment (voir `envoi.ts`). `deps.jetonAcces` est réemployé tel quel : un seul
    //   endroit sait rafraîchir le jeton de gestion@, et il n'y en aura jamais deux.
    pieces: (d) => piecesDeLEnvoi(d, depsPiecesEnvoi(() => deps.jetonAcces())),
    /**
     * 🔴 LOT ETOILE-ET-SIGNATURE — LES IMAGES DE LA SIGNATURE, rapportées au dernier moment elles aussi, et pour
     * la même raison que les pièces : ce qui voyage dans le message se lit APRÈS le verrou d'idempotence, jamais
     * avant — un double-clic ne doit pas re-télécharger ce qui est déjà parti.
     */
    imagesSignature: (o) => imagesSignaturePourEnvoi(o.rangs, o.domaine, o.alea),
    imagesCitees: (o) => imagesCiteesPourEnvoi(o.adresses, o.domaine, o.alea),
    ancrage: c.ancrage,
    ouvrirEnvoi,
    envoyer: (o) => envoyerViaGmail(o, { fetch }),
    finaliser: finaliserEnvoi,
    /**
     * 🔴🔴 (Arno, 16/12/2026) LE REJEU D'UNE LIGNE EXISTANTE (refus de Gmail, processus mort pendant l'envoi) : rouverte sous le MÊME Message-ID ; une
     * ligne restée « en cours » est d'abord cherchée chez Gmail par ce Message-ID (`in:anywhere rfc822msgid:`) — trouvée, elle est partie et rien n'est
     * renvoyé. Voir `envoi.ts`, `decisionRejeu`.
     */
    rouvrirEnvoi,
    // 🔴🔴 (Arno, 16/12/2026, 23h20) les pièces et les images d'un mail de service repris par la file : relues dans le stockage de fichiers par leur clé
    //   (`recuperer` lève si l'objet manque : le mail ne part pas amputé, la tentative est reportée)
    piecesTransport: async (refs) => Promise.all(refs.map(async (r) => ({ nom: r.nom, typeMime: r.typeMime, octets: await recuperer(r.cle) }))),
    imagesTransport: async (refs) => Promise.all(refs.map(async (r) => ({ cid: r.cid, nom: r.nom, typeMime: r.typeMime, octets: await recuperer(r.cle) }))),
    dejaAccepte: async (accessToken, messageIdRfc) => {
      try {
        const r = await chercherParMessageId(accessToken, messageIdRfc, { fetch });
        return r.ok ? (r.valeur?.id ?? null) : undefined;
      } catch { return undefined; }
    },
    marquerBrouillonEnvoye,
    journaliser: async (l) => {
      const cible = cibleJournalEnvoi({
        envoiId: l.envoiId, filId: null, repondAMessageId: null,
        envoiPermis: await journalEnvoiDisponible(),
      });
      if (cible === null) {
        // Aucun rangement à la fois VRAI et permis : on ne fabrique pas une ligne fausse, on le DIT au serveur.
        console.warn('[gestion/%s] journal métier non écrit : aucune entité permise. envoi=%d', c.origine, l.envoiId);
        return;
      }
      await query(
        `INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [cible.entite, cible.entiteId, actionJournalEnvoi(l.issue),
          commentaireJournalEnvoi(l), l.auteur.id, l.auteur.libelle]);
    },
    // 🔴 LE JOURNAL DU SERVEUR, jamais l'écran. Un geste d'après-envoi manqué est une comptabilité en retard, pas
    //   un mail perdu : rien à refaire pour Arno, et c'est nous qui devons le voir.
    incident: (etape, e) => {
      const m = motifLisible(e);
      console.error('[gestion/%s] LE MESSAGE EST PARTI mais « %s » a échoué (%s) — à rattraper à la main : %s',
        c.origine, etape, m.etiquette, e instanceof Error ? e.message : String(e));
    },
    /**
     * ══ 🔴🔴 LOT RATTACHER-EN-ECRIVANT — LA DÉPENDANCE `classer`, ENFIN CÂBLÉE ══════════════════════════════
     *
     * Elle était DÉCLARÉE dans `envoi.ts` depuis le lot REDACTION-GMAIL, et n'a jamais été fournie : constaté le
     * 30/09/2026, `deps.classer` valait `undefined` en production, et les biens cochés pendant l'écriture
     * n'étaient posés NULLE PART — sans erreur, sans trace. La fonction n'existait qu'à moitié.
     *
     * 🔴 ELLE ÉCRIT UNE INTENTION, PAS UN RATTACHEMENT. Le message n'existe pas encore en base au moment de
     * l'envoi (c'est la relève qui le capturera) : l'intention attend, attachée à l'envoi, et un rattrapage la
     * transforme en rattachement dès que le message est là. Voir `envoiCiblesRepo`.
     *
     * ⚠️ ELLE NE PEUT RIEN FAIRE ÉCHOUER : `enregistrerCiblesEnvoi` attrape ses propres erreurs et rend 0. Et
     * elle est de toute façon appelée AU MIEUX-EFFORT, après le message parti.
     */
    /**
     * 🔴🔴 Arno (23/10/2026) — LE MESSAGE ENVOYÉ ENTRE TOUT DE SUITE DANS « ENVOYÉS », avec ses pièces, son fil et son classement :
     * relu chez Gmail par son identifiant, écrit par le chemin de la relève (voir `captureImmediate.ts`). Le même jeton que
     * l'envoi, rafraîchi au même endroit.
     */
    capturerEnvoi: async (o) => {
      const { capturerApresEnvoi } = await import('./captureImmediateReelle');
      await capturerApresEnvoi(o, () => deps.jetonAcces(), c.origine);
    },
    classer: async (o) => {
      /* 🔴🔴 LOT COMPOSEUR-FENETRE-COMPLETE — les biens voyagent par l'intention complète (portée comprise) quand elle
         est retenue ; ils ne passent alors plus par les rattachements manuels directs. Sinon : le chemin d'avant. */
      const parLeClassement = await enregistrerClassementEnvoi({
        envoiId: o.envoiId, cibles: o.cibles, rattachement: o.rattachement ?? null, auteur: o.auteur,
      });
      const cibles = parLeClassement ? o.cibles.filter((c) => c.sorte !== 'lot') : o.cibles;
      await enregistrerCiblesEnvoi({ envoiId: o.envoiId, cibles, auteur: o.auteur });
    },
    /**
     * 🔴 LOT RATTACHER-EN-ECRIVANT — « INTERNE » demandé sur un message NEUF : même chemin, même raison. Sans la
     * migration 283, `demanderInternePourEnvoi` rend `false` sans rien écrire, et l'écran l'a déjà dit.
     */
    marquerInterne: async (o) => { await demanderInternePourEnvoi(o.envoiId); },
    /**
     * 🔴 LOT CLASSER-AVANT-ENVOI — « HORS GESTION » HÉRITÉ : même chemin, même raison, même filet. Sans la
     * migration 289, `demanderHorsGestionPourEnvoi` rend `false` sans rien écrire, et le mail part quand même.
     */
    marquerHorsGestion: async (o) => { await demanderHorsGestionPourEnvoi(o.envoiId); },
    maintenant: () => new Date(),
    alea: () => crypto.randomUUID().replace(/-/g, ''),
  };
  return deps;
}
