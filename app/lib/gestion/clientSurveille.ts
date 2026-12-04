/**
 * MODULE « GESTION » — LOT 3-ter : SURVEILLANCE DE LA CONNEXION. Module PUR (aucune I/O, aucun imapflow).
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * POURQUOI CE FICHIER EXISTE — deux défauts MESURÉS, pas supposés :
 *
 * ① UN INCIDENT RÉSEAU TUAIT LE PROCESSUS. `ImapFlow.emitError` fait `this.emit('error', err)` SANS vérifier qu'un
 *    écouteur existe (node_modules/imapflow/lib/imap-flow.js:509). Or un EventEmitter Node qui émet « error » sans
 *    écouteur JETTE, et le processus meurt. `app/lib/email/imap.ts` n'attachait AUCUN écouteur — ni pour la gestion, ni
 *    pour le module Permis, ni pour la sonde : tous étaient exposés, la sonde n'a simplement jamais rencontré de panne.
 *    Le déclencheur observé : `socket.setTimeout(socketTimeout)` avec 5 MINUTES par défaut (imap-flow.js:55, :325,
 *    :1235) — c'est un délai d'INACTIVITÉ du socket ; hors IDLE, il appelle `emitError` immédiatement (:1286-1287).
 *
 * ② UNE CONNEXION MORTE PASSAIT POUR UN SUCCÈS. La capture isole chaque message illisible pour qu'un MIME cassé ne
 *    fasse pas perdre les autres. Mais quand c'est la CONNEXION qui tombe, tous les messages suivants échouent : mesuré
 *    sur 400 messages avec une coupure au 4ᵉ, la passe rendait « 3 capturés, 397 illisibles » — un rapport d'allure
 *    normale, sans aucun signal d'échec. C'est le pire des deux défauts : le premier fait du bruit, celui-ci ment.
 *
 * LA DISTINCTION QUE CE FICHIER INTRODUIT, et qui répare les deux : une panne de MESSAGE (on continue) n'est pas une
 * panne de CONNEXION (on s'arrête). Sans elle, aucun compteur ne peut être cru.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

/** Contrat d'accès à la boîte, tel que la gestion l'utilise (satisfait par `creerClientApprofondi`, imap.ts). */
export interface ClientDossier {
  ouvrir(): Promise<void>;
  ouvrirBoite(chemin: string): Promise<void>;
  chercher(criteres: { depuis: Date; from?: string }): Promise<number[]>;
  telechargerMessage(uid: number): Promise<{
    uid: number; recuLe: Date; deNom: string | null;
    message: { messageId: string; inReplyTo?: string; references?: string[]; deAdresse: string; objet?: string; corpsTexte?: string; corpsHtml?: string; entetes: Record<string, string> };
    pieces: { nomFichier: string; typeMime: string | null; tailleOctets: number | null; contenu: Buffer }[];
  }>;
  /** LOT 3-quater — lecture LÉGÈRE : en-têtes + structure + taille, SANS le corps ni le contenu des pièces. Optionnelle :
   *  un client qui ne la propose pas fait simplement retomber la simulation sur la lecture complète. */
  telechargerEntetes?(uid: number): Promise<{
    uid: number; recuLe: Date; deNom: string | null;
    message: { messageId: string; inReplyTo?: string; references?: string[]; deAdresse: string; objet?: string; entetes: Record<string, string> };
    pieces: { nomFichier: string; typeMime: string | null; tailleOctets: number | null }[];
    tailleOctets: number;
  }>;
  /** LOT 3-quinquies — Message-ID de plusieurs UID en UN aller-retour (enveloppes seules). Sert à écarter les déjà-connus
   *  AVANT de télécharger quoi que ce soit. Optionnelle : absente, on ne filtre pas, on se contente du dédoublonnage. */
  messageIdsDesUids?(uids: number[]): Promise<Map<number, string>>;
  /** LOT 3-quinquies — UIDVALIDITY du dossier ouvert. Un UID mémorisé ne vaut QUE sous elle. */
  uidValidite?(): string | null;
  fermer(): Promise<void>;
}

/**
 * La connexion à la boîte est tombée. DISTINCTE d'une erreur de message : celle-ci ARRÊTE la passe, là où un message
 * illisible la laisse continuer. Tout ce qui a été capturé avant reste acquis — chaque message est écrit au fil de l'eau.
 */
export class ErreurConnexion extends Error {
  constructor(message: string, readonly origine?: unknown) {
    super(message);
    this.name = 'ErreurConnexion';
  }
}

/** Ce que l'écouteur d'erreur retient. Un objet, pas une variable : il est partagé entre l'écouteur et l'enveloppe. */
export interface EtatConnexion { erreur: Error | null }

export function nouvelEtat(): EtatConnexion {
  return { erreur: null };
}

/**
 * L'ÉCOUTEUR à donner au client IMAP. Sa seule présence suffit à empêcher Node de tuer le processus ; il retient en plus
 * l'erreur, pour que le message rendu à l'écran nomme la vraie cause (« Socket timeout ») et pas un symptôme vague.
 */
export function noterErreur(etat: EtatConnexion): (e: Error) => void {
  return (e) => { if (etat.erreur === null) etat.erreur = e; }; // la PREMIÈRE erreur est la cause ; les suivantes en découlent
}

/**
 * ENVELOPPE un client : chaque appel échoue VITE et CLAIREMENT si la connexion est tombée.
 *
 * Deux moments, parce qu'un incident réseau se manifeste de deux façons :
 *   · AVANT l'appel — l'événement « error » est arrivé pendant qu'on travaillait hors réseau ; inutile de demander au
 *     serveur, il n'est plus là ;
 *   · APRÈS un rejet — l'appel a échoué ET une erreur de connexion a été notée : c'est ELLE qu'on rapporte, parce
 *     qu'« impossible de lire le message 412 » cache la vraie cause, qui est « la connexion a expiré ».
 * Un rejet SANS erreur de connexion notée est rendu TEL QUEL : c'est un message illisible, la passe doit continuer.
 */
export function surveiller(client: ClientDossier, etat: EtatConnexion): ClientDossier {
  // ⚠️ L'erreur est relue par APPEL DE FONCTION, jamais par accès direct : `etat` est muté de l'EXTÉRIEUR (par l'écouteur,
  //   au moment où le réseau tombe). Un accès direct laisserait TypeScript conclure, après le test du haut, que le champ
  //   reste nul pour toute la suite — et le test d'après l'échec serait supprimé à la compilation.
  const relire = (): Error | null => etat.erreur;
  const garde = async <T>(quoi: string, appel: () => Promise<T>): Promise<T> => {
    const avant = relire();
    if (avant !== null) throw new ErreurConnexion(`connexion à la boîte perdue avant ${quoi} : ${avant.message}`, avant);
    try {
      return await appel();
    } catch (e) {
      const pendant = relire();
      if (pendant !== null) throw new ErreurConnexion(`connexion à la boîte perdue pendant ${quoi} : ${pendant.message}`, pendant);
      throw e; // panne de MESSAGE : l'appelant décide (la capture la compte « illisible » et continue)
    }
  };
  return {
    ouvrir: () => garde('la connexion', () => client.ouvrir()),
    ouvrirBoite: (chemin) => garde(`l'ouverture du dossier « ${chemin} »`, () => client.ouvrirBoite(chemin)),
    chercher: (criteres) => garde('la recherche des messages', () => client.chercher(criteres)),
    telechargerMessage: (uid) => garde(`la lecture du message ${uid}`, () => client.telechargerMessage(uid)),
    // La lecture légère suit la MÊME garde. Absente du client enveloppé → absente de l'enveloppe : on ne prétend pas savoir faire.
    ...(client.telechargerEntetes
      ? { telechargerEntetes: (uid: number) => garde(`la lecture des en-têtes du message ${uid}`, () => client.telechargerEntetes!(uid)) }
      : {}),
    ...(client.messageIdsDesUids
      ? { messageIdsDesUids: (uids: number[]) => garde(`le relevé des identifiants de ${uids.length} message(s)`, () => client.messageIdsDesUids!(uids)) }
      : {}),
    // L'UIDVALIDITY est une LECTURE LOCALE (mémorisée à l'ouverture), pas un appel réseau : aucune garde à poser.
    ...(client.uidValidite ? { uidValidite: () => client.uidValidite!() } : {}),
    // La FERMETURE ne garde rien : refermer une connexion déjà tombée doit rester silencieux, sinon l'erreur de
    //   fermeture masquerait la vraie cause dans le `finally` de la passe.
    fermer: () => client.fermer(),
  };
}

/**
 * 🔴🔴 (Arno, 04/12/2026 — svav-prod, nuit du 04/12 : 47 passes en « Command failed », sans rien d'autre) LE MOTIF COMPLET D'UNE ERREUR IMAP. imapflow
 * jette `Error('Command failed')` sur une réponse NO / BAD du serveur et range LA RAISON à côté (`responseStatus`, `responseText`, `serverResponseCode`,
 * `executedCommand`). Ne garder que le message, c'était perdre la seule information qui dit pourquoi Gmail refuse (connexions simultanées, quota, …).
 * On ajoute le statut, le texte du serveur, son code et le NOM de la commande — jamais ses arguments (un LOGIN porte le mot de passe). PUR.
 */
export function motifErreurImap(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const x = e as Error & { responseStatus?: unknown; responseText?: unknown; serverResponseCode?: unknown; executedCommand?: unknown; code?: unknown };
  const morceaux: string[] = [];
  const texte = typeof x.responseText === 'string' ? x.responseText.trim() : '';
  if (typeof x.responseStatus === 'string' || texte !== '') morceaux.push(`réponse du serveur : ${typeof x.responseStatus === 'string' ? `${x.responseStatus} ` : ''}${texte}`.trim());
  if (typeof x.serverResponseCode === 'string' && x.serverResponseCode !== '') morceaux.push(`code ${x.serverResponseCode}`);
  // le NOM de la commande seulement : « 3 LOGIN "u" "secret" » → « LOGIN » ; « 7 UID FETCH 1:* … » → « UID FETCH »
  if (typeof x.executedCommand === 'string') {
    const mots = x.executedCommand.trim().split(/\s+/).slice(1);
    const nom = mots[0]?.toUpperCase() === 'UID' && mots[1] !== undefined ? `UID ${mots[1].toUpperCase()}` : (mots[0] ?? '').toUpperCase();
    if (/^[A-Z ]{2,20}$/.test(nom)) morceaux.push(`commande ${nom}`);
  }
  if (typeof x.code === 'string' && x.code !== '' && !morceaux.length) morceaux.push(`code ${x.code}`);
  return morceaux.length === 0 ? e.message : `${e.message} (${morceaux.join(' ; ')})`;
}

