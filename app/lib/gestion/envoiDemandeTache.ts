import 'server-only';
import { randomUUID } from 'node:crypto';
import { construireRfc822, envoyerViaGmail, type MessageAEnvoyer } from './envoiGmail';
import { lireIdentifiants, rafraichirJeton } from './google';
import { lireJeton } from './googleJeton';
import { filtrerPourTest, perimetreCourant } from '../location/perimetreTest';
import { transportAvecFile, type IssueTransport, type TransportDemande } from './transportFile';
import { mettreEnFileTransport } from './fileEnvoiRepo';

/**
 * ══ 🔴🔴 LOT TACHES-ACCEPTATION — LE TRANSPORT DU MAIL DE DEMANDE ═════════════════════════════════════════════════
 *
 * Arno : « le mail part de gestion@criterimmo.fr, par la voie d'envoi déjà existante, sans nouvelle autorisation
 * Google ». Le transport RÉEL est donc celui du composeur : le jeton de gestion@ (`googleJeton` + `rafraichirJeton`,
 * comme `envoiReel.ts`), le message RFC 822 de `construireRfc822`, et `envoyerViaGmail`. Rien d'autre.
 *
 * 🔴 AUCUN VRAI MAIL PENDANT LES TESTS : sous vitest (ou NODE_ENV=test), le transport est TOUJOURS factice, quoi
 * que dise le réglage. Et en dehors des tests, rien ne part tant que le réglage « Envoyer les demandes
 * d'acceptation par mail » est désactivé (c'est `envoyerDemande` qui le lit, dans `acceptationRepo.ts`).
 */
// (16/12/2026) les types vivent dans `transportFile.ts` (module pur) ; ré-exportés ici pour les douze services qui les importent de ce fichier
export type { IssueTransport, TransportDemande };

/** Les messages « envoyés » par le transport factice — lus par les tests, jamais par l'application. */
export const ENVOIS_FACTICES: MessageAEnvoyer[] = [];

export const transportFactice: TransportDemande = {
  async envoyer(m) { ENVOIS_FACTICES.push(m); return { ok: true, id: null, factice: true }; },
};

/** L'envoi DIRECT par l'API Gmail de gestion@ — ce que `transportReel` faisait seul avant le 16/12/2026. */
export const envoiGmailDirect: TransportDemande = {
  async envoyer(m) {
    const identifiants = lireIdentifiants();
    const jeton = lireJeton();
    if (identifiants === null || jeton === null) return { ok: false, motif: 'La connexion Google de gestion@ n’est pas configurée.' };
    const acces = await rafraichirJeton({ identifiants, refreshToken: jeton.refreshToken }, { fetch }).catch(() => null);
    if (acces === null || !acces.ok) return { ok: false, motif: 'Le jeton de gestion@ n’a pas pu être rafraîchi.' };
    const r = await envoyerViaGmail({ accessToken: acces.valeur, rfc822: construireRfc822(m, randomUUID().replace(/-/g, "")) }, { fetch });
    return r.ok ? { ok: true, id: r.gmailMessageId, factice: false } : { ok: false, motif: r.motif };
  },
};

/**
 * 🔴🔴 (Arno, 16/12/2026) « Le complément propriétaire et les mails [de la nouvelle location] passent aussi par cette file (mêmes garanties), sans changer leur
 * contenu. » L'envoi direct d'abord, comme avant ; s'il échoue, la FILE D'ENVOI reprend le message tel quel (voir `transportFile.ts`).
 */
export const transportReel: TransportDemande = transportAvecFile(envoiGmailDirect, (m) => mettreEnFileTransport(m, null));

/**
 * 🔴🔴 Arno (14/11/2026) — LE VERROU DES PRÉAVIS DE TEST, AU DERNIER POINT AVANT LE RÉSEAU : dans le périmètre d'un test (`perimetreTest.ts`),
 * le message ne part QU'À l'adresse du créateur du test (tout autre destinataire est retiré ; plus personne : rien ne part), objet « [TEST] ».
 * Hors périmètre : le message est transmis tel quel.
 */
export function avecVerrouTest(t: TransportDemande): TransportDemande {
  return {
    async envoyer(m) {
      const p = perimetreCourant();
      if (p === null) return t.envoyer(m);
      const f = filtrerPourTest(m, p);
      if (!f.ok) return { ok: false, motif: f.motif };
      return t.envoyer(f.message);
    },
  };
}

/** Sous les tests, TOUJOURS factice. Ailleurs, le transport réel (que le réglage autorise ou non à utiliser). */
export function transportDeBase(env: Record<string, string | undefined> = process.env): TransportDemande {
  return env.VITEST || env.NODE_ENV === 'test' ? transportFactice : transportReel;
}

/** Le transport de l'application : celui de base, TOUJOURS derrière le verrou des préavis de test. */
export function transportParDefaut(env: Record<string, string | undefined> = process.env): TransportDemande {
  return avecVerrouTest(transportDeBase(env));
}
