/**
 * ADAPTATEUR IMAP (chantier R3) — SEUL fichier qui importe imapflow/mailparser. Implémente le contrat `ClientBoite` de
 * releveReponses.ts. SERVEUR only.
 *
 * ⚠️ LECTURE STRICTE, règle non négociable : la boîte est ouverte en `readOnly` (EXAMINE) ; on ne pose/retire JAMAIS de
 * flag (pas de \Seen), on ne déplace RIEN, on ne supprime RIEN. C'est la vraie boîte professionnelle de l'utilisateur.
 */
import { ImapFlow } from 'imapflow';
import { simpleParser, type ParsedMail } from 'mailparser';
import type { CompteImap } from './index';
import type { ClientBoite, MessageBoite, PieceMeta, CritereRecherche } from '../veille/releveReponses';
import type { ClientApprofondi } from '../veille/releveApprofondie';
import type { MessageEntrant } from '../veille/rattachementReponse';
import type { PartieRapport } from '../veille/rapportRejet';
import type { SortantEntete } from '../veille/preCochageRepondu';
import type { SortantComplet } from '../veille/captureSortants';

// Exporté pour le test de non-régression DSN : on prouve, sur un rapport de non-remise RÉEL (multipart/report à 3 parties), que
// les en-têtes construits ici (`entetes`) ne proviennent QUE du message RACINE — jamais de la partie message/rfc822 embarquée —,
// sinon un DSN embarquant notre message d'origine (avec son X-SVAV-Auto) serait pris pour « émis par nous » et avalé en silence.
export function versMessageBoite(parsed: ParsedMail, uid: number): MessageBoite {
  const from = parsed.from?.value?.[0];
  const references = Array.isArray(parsed.references)
    ? parsed.references
    : parsed.references
      ? [parsed.references]
      : undefined;

  // En-têtes bruts (nom → valeur) pour estRebondNonRemise / estAccuseAutomatique (Content-Type, Auto-Submitted…), valeur telle quelle.
  const entetes: Record<string, string> = {};
  for (const { key, line } of parsed.headerLines) {
    const i = line.indexOf(':');
    entetes[key] = i === -1 ? '' : line.slice(i + 1).trim();
  }

  const message: MessageEntrant = {
    messageId: (parsed.messageId ?? '').trim(),
    inReplyTo: parsed.inReplyTo,
    references,
    deAdresse: from?.address ?? '',
    objet: parsed.subject,
    corpsTexte: parsed.text,
    corpsHtml: parsed.html || undefined, // L1 : conserve le corps HTML (mailparser renvoie `false` si absent) → porte souvent le lien
    entetes,
  };

  // Les sous-parties de RAPPORT (message/rfc822, text/rfc822-headers, message/delivery-status) ne sont PAS des pièces
  // jointes « métier » : on les sort des pièces et on les expose à part pour l'analyse DSN (rapportRejet).
  const estPartieRapport = (ct: string): boolean => /delivery-status|rfc822/i.test(ct);
  const pieces: PieceMeta[] = parsed.attachments
    .filter((a) => !estPartieRapport(a.contentType ?? ''))
    .map((a) => ({
      nomFichier: a.filename && a.filename.trim() !== '' ? a.filename : '(sans nom)',
      typeMime: a.contentType ?? null,
      tailleOctets: typeof a.size === 'number' ? a.size : null,
      contenu: Buffer.from(a.content), // R4 : le contenu brut (déposé tel quel plus tard ; jamais ouvert ni parsé ici)
    }));
  const partiesRapport: PartieRapport[] = parsed.attachments
    .filter((a) => estPartieRapport(a.contentType ?? ''))
    .map((a) => ({ typeMime: a.contentType ?? '', contenu: Buffer.from(a.content).toString('utf8') }));

  const deNom = from?.name && from.name.trim() !== '' ? from.name : null;
  return { uid, message, recuLe: parsed.date ?? new Date(), deNom, pieces, partiesRapport };
}

/**
 * ══ 🔴 LOT RELÈVE-QUI-SURVIT-AUX-COUPURES-IMAP (Arno, 14/10/2026) — UNE COUPURE NE TUE JAMAIS LE PROCESSUS ═════════════════
 *
 * CE QUI EST ÉTABLI (lecture d'imapflow 1.6.6, puis mesuré sur un faux serveur IMAP local — `.captures/releve-coupures-imap/`) :
 *   · `ImapFlow.emitError` fait `this.emit('error', err)` SANS vérifier qu'un écouteur existe (imap-flow.js:509). Un
 *     EventEmitter Node qui émet « error » sans écouteur JETTE : le processus meurt, avant tout `catch` ou `finally` de
 *     l'appelant. Mesuré : coupure au repos ou en pleine opération → processus mort en ~0,1 s (« Unhandled 'error' event ») ;
 *     serveur muet → opération bloquée 300 s (délai d'inactivité par défaut), puis même mort.
 *   · À la fermeture, imapflow REJETTE toutes les commandes en vol (`NoConnection`, imap-flow.js:2438-2475) : avec un écouteur,
 *     la coupure devient donc un rejet ordinaire de l'opération en cours, que l'appelant attrape.
 *
 * D'OÙ, pour la relève automatique (`creerClientBoite`) et la capture des envoyés (`creerClientEnvoyes`) :
 *   · un écouteur « error » (et « close ») TOUJOURS posé, qui journalise la coupure comme une ERREUR (`surErreur` le remplace
 *     si fourni) ; et, après chaque appel IMAP, la perte est vérifiée et devient un ÉCHEC (cf. `surveiller`) ;
 *   · des délais EXPLICITES : connexion, accueil du serveur, inactivité du socket — aux valeurs par défaut d'imapflow 1.6.6, pour
 *     que le fonctionnement normal reste identique ; un serveur muet rend la main au bout du délai d'inactivité ;
 *   · `fermer()` ferme TOUJOURS le socket (`close()`, idempotent) après un LOGOUT tenté : aucune connexion orpheline.
 * Rien ne change à la lecture : boîte en `readOnly` (EXAMINE), aucun drapeau, aucun déplacement, aucune suppression.
 */
export interface DelaisImap {
  /** Établissement de la connexion TCP/TLS (option imapflow `connectionTimeout`). */
  connexionMs: number;
  /** Attente du message d'accueil du serveur (option imapflow `greetingTimeout`). */
  accueilMs: number;
  /** Inactivité du socket pendant une opération : au-delà, la connexion est déclarée perdue (option `socketTimeout`). */
  socketMs: number;
}
/** Valeurs par défaut d'imapflow 1.6.6 (imap-flow.js:55/253-261), rendues explicites : le fonctionnement normal ne change pas. */
export const DELAIS_IMAP: Readonly<DelaisImap> = { connexionMs: 90_000, accueilMs: 16_000, socketMs: 300_000 };
/**
 * 🔴🔴 (Arno, 04/12/2026 — alertes « Relève Gestion : aucune passe réussie depuis 10-12 min » en boucle la nuit) LES DÉLAIS DE LA RELÈVE GESTION, plus courts
 * que ceux d'imapflow : une connexion Gmail qui se fige (aucun octet) retenait la passe jusqu'à 5 MIN par opération (inactivité par défaut), et la passe
 * suivante — 60 s plus tard — n'arrivait qu'après le seuil de la surveillance. Ici, un lien mort rend la main en 90 s (inactivité) ou 30 s (connexion) :
 * la passe échoue proprement (« erreur », journalisée) et la suivante réessaie une minute après. Un téléchargement normal fait passer des octets en continu :
 * il n'est pas concerné. La veille (Permis) et les autres clients gardent les délais d'avant.
 */
export const DELAIS_IMAP_RELEVE_GESTION: Readonly<DelaisImap> = { connexionMs: 30_000, accueilMs: 16_000, socketMs: 90_000 };

/** Options des clients de relève et d'envoyés. `delais` sert aux épreuves ; `surErreur` remplace l'écouteur par défaut.
 *  `passe` (Arno, 14/12/2026) : la connexion de la passe de veille (`creerPasseImap`) — le client l'EMPRUNTE au lieu d'ouvrir la sienne ;
 *  `delais` et `surErreur` sont alors ceux de la passe. */
export interface OptionsClientImap {
  surErreur?: (e: Error) => void;
  delais?: Partial<DelaisImap>;
  passe?: PasseImap;
}

/** L'instance ImapFlow d'un compte, avec ses délais explicites. Aucun écouteur ici : chaque fabrique décide (cf. approfondie). */
function nouvelleInstance(compte: CompteImap, delais?: Partial<DelaisImap>): ImapFlow {
  const d = { ...DELAIS_IMAP, ...delais };
  return new ImapFlow({
    host: compte.host,
    port: compte.port,
    secure: compte.tls,
    auth: { user: compte.user, pass: compte.pass },
    logger: false,
    connectionTimeout: d.connexionMs,
    greetingTimeout: d.accueilMs,
    socketTimeout: d.socketMs,
  });
}

/** La connexion IMAP a été perdue pendant une passe : l'opération ÉCHOUE (jamais un résultat vide pris pour un succès). */
export class ErreurConnexionImap extends Error {
  readonly code = 'NoConnection';
  constructor(chemin: string, cause: Error) {
    super(`${chemin} — connexion IMAP perdue : ${cause.message}`);
    this.name = 'ErreurConnexionImap';
  }
}

/**
 * LA SURVEILLANCE D'UNE CONNEXION. Deux constats, lus dans imapflow 1.6.6 puis MESURÉS sur le faux serveur local :
 *   · une coupure NE FAIT PAS rejeter la recherche : `search()` attrape l'erreur et rend `false` (commands/search.js:186-189),
 *     ou `undefined` quand la boîte n'est plus ouverte (imap-flow.js:3254-3257). Sans garde, une recherche coupée devenait
 *     « aucun message », et la passe se terminait en SUCCÈS ;
 *   · une fermeture propre par le serveur (FIN) n'émet PAS « error », seulement « close ».
 * On note donc la perte (« error », ou « close » que nous n'avons pas demandé) et `verifier()` la transforme en échec après
 * chaque appel IMAP. En fonctionnement normal, rien n'est noté : `verifier()` ne fait rien et les résultats sont ceux d'avant.
 */
interface Surveillance {
  /** Lève `ErreurConnexionImap` si la connexion a été perdue depuis l'ouverture. */
  verifier(): void;
  /** À appeler avant de fermer nous-mêmes : la fermeture qui suit n'est pas une coupure. */
  fermetureVoulue(): void;
}
function surveiller(client: ImapFlow, chemin: string, surErreur?: (e: Error) => void): Surveillance {
  let perdue: Error | null = null;
  let voulue = false;
  const signaler = surErreur ?? ((e: Error) => {
    console.error(`[imap] ${chemin} — connexion IMAP perdue (${(e as { code?: string }).code ?? 'sans code'}) : ${e.message}`);
  });
  client.on('error', (e: Error) => { perdue = perdue ?? e; signaler(e); });
  client.on('close', () => {
    if (voulue || perdue !== null) return;
    perdue = Object.assign(new Error('connexion fermée par le serveur'), { code: 'NoConnection' });
    signaler(perdue);
  });
  return {
    verifier(): void { if (perdue !== null) throw new ErreurConnexionImap(chemin, perdue); },
    fermetureVoulue(): void { voulue = true; },
  };
}

/** Ferme proprement : LOGOUT tenté (best-effort), puis le socket est fermé quoi qu'il arrive (aucune connexion orpheline). */
async function fermerProprement(client: ImapFlow, s: Surveillance): Promise<void> {
  s.fermetureVoulue();
  try { await client.logout(); } catch { /* best-effort : la fermeture ne doit pas faire échouer la passe */ }
  finally { client.close(); } // idempotent : sans effet si le LOGOUT a déjà fermé la connexion
}

/**
 * ══ 🔴🔴 UNE SEULE CONNEXION IMAP PAR PASSE DE VEILLE (Arno, 14/12/2026 — docs/PLAN_CORRECTION_RELEVE_2026-12.md, § 6) ═══════════════════
 *
 * POURQUOI. La veille (Permis) ouvrait, à chaque quart d'heure, une session IMAP par étape qui lit la boîte : la relève automatique (INBOX),
 * le pré-cochage « répondu » et la capture des envoyés (dossier envoyés) — jusqu'à trois sessions par passe, 288 par jour — et une de plus par
 * demande le jour d'une relève approfondie. Or la limite de Gmail est celle de la BOÎTE entière, tous logiciels confondus : la nuit, elle
 * refuse d'ouvrir la session de la relève Gestion.
 *
 * D'OÙ : la passe de veille crée une `PasseImap`, et chacun de ses clients EMPRUNTE la connexion de la passe au lieu d'ouvrir la sienne. Elle
 * s'ouvre au premier besoin — aucune étape ne lit la boîte, aucune connexion, comme avant —, sert les étapes l'une après l'autre, et la passe
 * la ferme (LOGOUT tenté, socket fermé) après la dernière étape qui lit la boîte, et au plus tard à la fin.
 *
 * CE QUI NE CHANGE PAS : ce que chaque étape lit. Mêmes dossiers ouverts en EXAMINE (lecture seule), mêmes recherches, mêmes téléchargements,
 * dans le même ordre (épreuve sur la vraie bibliothèque et le faux serveur local : `imapPasseReelle.test.ts`). Seules l'ouverture de session
 * (CAPABILITY, AUTHENTICATE…) et le LOGOUT n'ont plus lieu qu'une fois par passe au lieu d'une fois par étape.
 *
 * UN REFUS NE SE RETENTE PAS DANS LA PASSE : si Gmail refuse d'ouvrir la session, ou si la connexion tombe, les étapes suivantes de la passe
 * échouent aussitôt, avec la même erreur, sans redemander de session (chacune le journalise comme avant) ; la passe suivante, un quart d'heure
 * plus tard, réessaie. Ses lectures n'avancent leur curseur qu'en cas de succès : rien n'est perdu, seulement remis à la passe suivante.
 *
 * La relève Gestion, les boutons « Relever maintenant » et les scripts ne passent pas de `passe` : une connexion chacun, comme avant.
 */
export interface PasseImap {
  /** Sessions IMAP demandées par la passe : 0 tant qu'aucune étape n'a eu besoin de la boîte, puis 1 (par boîte). Pour le journal et les épreuves. */
  sessions(): number;
  /** Fin de passe : LOGOUT tenté, socket fermé. Idempotent ; rien à fermer si aucune étape n'a ouvert la boîte. */
  fermer(): Promise<void>;
}

/** Ce qu'un client reçoit de la passe : l'instance partagée, son ouverture (unique) et sa surveillance. */
interface Emprunt {
  client: ImapFlow;
  /** Ouvre la session au premier appel ; ensuite, rend la même — un refus est rendu tel quel, sans nouvelle tentative. Lève si elle est perdue. */
  connecter(): Promise<void>;
  verifier(): void;
}

/** Les passes créées ici, et de quoi leur emprunter une connexion (privé : une passe ne se fabrique que par `creerPasseImap`). */
const EMPRUNTS = new WeakMap<PasseImap, (compte: CompteImap) => Emprunt>();

/**
 * Une passe de veille : RIEN n'est ouvert ici. `journal` reçoit une ligne par session ouverte, non ouverte (avec la raison) ou fermée — c'est elle que le relevé
 * de nuit compte (`app/lib/ops/releveNuitBoite.ts`). `motif` met en mots l'erreur d'une ouverture manquée (par défaut, son message).
 */
export function creerPasseImap(opts: { journal?: (ligne: string) => void; motif?: (e: unknown) => string; avantOuverture?: () => Promise<void> } = {}): PasseImap {
  const journal = opts.journal ?? ((ligne: string) => console.log(ligne));
  const motif = opts.motif ?? ((e: unknown) => (e instanceof Error ? e.message : String(e)));
  // une connexion par boîte (en pratique UNE : toutes les étapes lisent la boîte du profil de relève)
  const connexions = new Map<string, { client: ImapFlow; surveillance: Surveillance; ouverture: Promise<void> | null; ouverte: boolean }>();
  let sessions = 0;
  const passe: PasseImap = {
    sessions: () => sessions,
    async fermer(): Promise<void> {
      const tentees = [...connexions.values()].filter((c) => c.ouverture !== null);
      connexions.clear(); // idempotent : un 2e appel ne trouve plus rien
      for (const c of tentees) await fermerProprement(c.client, c.surveillance); // socket fermé, même après un refus (idempotent)
      if (tentees.some((c) => c.ouverte)) journal('[veille] session IMAP de la passe fermée');
    },
  };
  EMPRUNTS.set(passe, (compte) => {
    const cle = `${compte.user}@${compte.host}:${compte.port}`;
    let c = connexions.get(cle);
    if (c === undefined) {
      const client = nouvelleInstance(compte);
      c = { client, surveillance: surveiller(client, 'connexion de la passe de veille'), ouverture: null, ouverte: false };
      connexions.set(cle, c);
    }
    const cx = c;
    return {
      client: cx.client,
      async connecter(): Promise<void> {
        if (cx.ouverture === null) {
          sessions += 1;
          // (15/12/2026) le rythme de nuit : la veille note ICI l'heure de sa lecture de la boîte (jamais bloquant : une note manquée ne retient pas la passe)
          const noter = opts.avantOuverture?.().catch(() => undefined) ?? Promise.resolve();
          cx.ouverture = noter.then(() => cx.client.connect()).then(
            () => { cx.ouverte = true; journal('[veille] session IMAP ouverte — une seule pour toute la passe (relève, approfondie, envoyés)'); },
            (e: unknown) => {
              journal(`[veille] session IMAP non ouverte — aucune nouvelle tentative avant la passe suivante : ${motif(e)}`);
              throw e;
            },
          );
        }
        await cx.ouverture;           // un refus se rejoue ici, tel quel, pour chaque étape qui suit
        cx.surveillance.verifier();   // perdue depuis l'ouverture : ErreurConnexionImap, jamais un résultat vide
      },
      verifier: () => cx.surveillance.verifier(),
    };
  });
  return passe;
}

/** L'emprunt d'une connexion à une passe (une passe qui n'a pas été créée par `creerPasseImap` est refusée, jamais devinée). */
function emprunter(passe: PasseImap, compte: CompteImap): Emprunt {
  const preter = EMPRUNTS.get(passe);
  if (preter === undefined) throw new Error('passe IMAP inconnue : une passe se crée par creerPasseImap()');
  return preter(compte);
}

/** Ce qu'un client utilise de sa connexion : la sienne, comme avant (ouverte et fermée par lui), ou celle de la passe de veille (rendue à la passe). */
interface Porteur {
  client: ImapFlow;
  connecter(): Promise<void>;
  verifier(): void;
  liberer(): Promise<void>;
}
function porteur(compte: CompteImap, chemin: string, opts: OptionsClientImap): Porteur {
  if (opts.passe !== undefined) {
    const e = emprunter(opts.passe, compte);
    return { client: e.client, connecter: e.connecter, verifier: e.verifier, liberer: async () => { /* la passe ferme la connexion, à la fin */ } };
  }
  const client = nouvelleInstance(compte, opts.delais);
  const surveillance = surveiller(client, chemin, opts.surErreur);
  return {
    client,
    connecter: () => client.connect(),
    verifier: () => surveillance.verifier(),
    liberer: () => fermerProprement(client, surveillance), // LOGOUT best-effort, puis socket fermé quoi qu'il arrive
  };
}

/** Construit un ClientBoite réel sur INBOX en lecture seule. Ne relève que ; n'écrit jamais dans la boîte. */
export function creerClientBoite(compte: CompteImap, opts: OptionsClientImap = {}): ClientBoite {
  const { client, connecter, verifier: v, liberer } = porteur(compte, 'relève automatique', opts);

  return {
    async ouvrir(): Promise<void> {
      await connecter();
      await client.mailboxOpen('INBOX', { readOnly: true }); // EXAMINE : aucune modification de la boîte
      v();
    },
    async chercher(criteres: CritereRecherche): Promise<number[]> {
      // Recherche SERVEUR : SINCE + éventuellement FROM (imapflow n'accepte qu'UNE chaîne `from` → un appel par domaine).
      const critere: { since: Date; from?: string } = { since: criteres.depuis };
      if (criteres.from !== undefined && criteres.from !== '') critere.from = criteres.from;
      const uids = await client.search(critere, { uid: true });
      v(); // une coupure rend `false`/`undefined` : sans cette ligne, elle passerait pour « aucun message »
      return uids === false ? [] : uids;
    },
    async chercherReferences(depuis: Date, references: string[]): Promise<number[]> {
      // R3e — recherche TEXT (en-têtes + corps ; une mairie cite souvent le n° de dossier dans le CORPS). imapflow accepte
      //   `or: [{text}, …]` (RFC 3501 §6.4.4). On procède par LOTS pour éviter un OU trop profond que certains serveurs
      //   refusent, puis on fait l'UNION dédupliquée des UID (comme pour les domaines).
      const TAILLE_LOT = 10;
      const uids = new Set<number>();
      for (let i = 0; i < references.length; i += TAILLE_LOT) {
        const lot = references.slice(i, i + TAILLE_LOT).filter((r) => r.trim() !== '');
        if (lot.length === 0) continue;
        const critere = lot.length === 1
          ? { since: depuis, text: lot[0] }
          : { since: depuis, or: lot.map((r) => ({ text: r })) };
        const res = await client.search(critere, { uid: true });
        v();
        if (res !== false) for (const u of res) uids.add(u);
      }
      return [...uids].sort((a, b) => a - b);
    },
    async messageIds(uids: number[]): Promise<Map<number, string>> {
      // P1 — fetch LÉGER (enveloppe seule, PAS le corps) pour connaître le Message-ID de chaque UID → le plafond chronologique
      //   écarte les déjà-vus avant de tronquer. Lecture stricte (aucun flag posé). Un UID sans Message-ID → absent de la Map.
      const map = new Map<number, string>();
      if (uids.length === 0) return map;
      for await (const msg of client.fetch(uids.join(','), { envelope: true }, { uid: true })) {
        const mid = msg.envelope?.messageId;
        if (typeof mid === 'string' && mid.trim() !== '') map.set(msg.uid, mid);
      }
      v(); // un fetch coupé s'arrête en silence : la liste serait incomplète
      return map;
    },
    async telechargerMessage(uid: number): Promise<MessageBoite> {
      const msg = await client.fetchOne(uid, { source: true }, { uid: true });
      v();
      if (msg === false || !msg.source) throw new Error(`message uid ${uid} introuvable ou sans source`);
      const parsed = await simpleParser(msg.source);
      return versMessageBoite(parsed, uid);
    },
    async fermer(): Promise<void> {
      await liberer(); // sa connexion : LOGOUT best-effort, puis socket fermé quoi qu'il arrive ; celle de la passe : la passe la fermera
    },
  };
}

/**
 * T7-C — LECTURE STRICTE du dossier ENVOYÉS pour le pré-cochage « répondu ». Contrat `ClientEnvoyes` de preCochageReponduAuto.
 * ⚠️ EN-TÊTES SEULS : on ne télécharge JAMAIS la `source` (le corps/les pièces des messages sortants ne sont jamais lus). On ne
 * pose aucun flag, on ne déplace/supprime rien (EXAMINE). Le dossier envoyés est repéré par SPECIAL-USE `\Sent` (imapflow le
 * résout par l'extension serveur OU par nom localisé) — jamais un nom codé en dur ; absent → aBoiteEnvoyes() faux, aucun effet.
 */
export interface ClientEnvoyes {
  ouvrir(): Promise<void>;
  aBoiteEnvoyes(): boolean;                                                                  // false = pas de \Sent → repli sûr (aucun scan)
  lireEntetesReponses(messageIds: string[], depuis: Date): Promise<SortantEntete[]>;         // SEARCH par en-tête + fetch EN-TÊTES seuls
  lireSortantsComplets(messageIds: string[], depuis: Date): Promise<SortantComplet[]>;       // FIL-C : SEARCH par en-tête + fetch CORPS (dérogation)
  fermer(): Promise<void>;
}

/** Retire les chevrons d'un Message-ID pour la recherche IMAP HEADER (correspondance de sous-chaîne, insensible aux chevrons). */
function coeurMessageId(brut: string): string {
  return brut.trim().replace(/^<+/, '').replace(/>+$/, '').trim();
}

/** Message-ID comparable : chevrons retirés, partie domaine en minuscules (même règle que `normaliserMessageId`). */
function idComparable(brut: string): string {
  const s = coeurMessageId(brut);
  const at = s.lastIndexOf('@');
  return at === -1 ? s : `${s.slice(0, at)}@${s.slice(at + 1).toLowerCase()}`;
}

/** UID triés → plage IMAP compacte (« 3:7,10,12:13 ») : une longue liste d'UID ne fait pas exploser la ligne de commande. */
export function compacterUids(uids: Iterable<number>): string {
  const t = [...new Set(uids)].sort((a, b) => a - b);
  const morceaux: string[] = [];
  for (let i = 0; i < t.length; ) {
    let j = i;
    while (j + 1 < t.length && t[j + 1] === t[j] + 1) j += 1;
    morceaux.push(i === j ? `${t[i]}` : `${t[i]}:${t[j]}`);
    i = j + 1;
  }
  return morceaux.join(',');
}

/** Extrait les Message-ID (`<...>`) d'un bloc d'en-têtes brut (la ligne References). */
function extraireReferences(entetesBrut: string): string[] {
  return entetesBrut.match(/<[^>]+>/g) ?? [];
}

export function creerClientEnvoyes(compte: CompteImap, opts: OptionsClientImap = {}): ClientEnvoyes {
  const { client, connecter, verifier: v, liberer } = porteur(compte, 'dossier envoyés', opts);
  let cheminEnvoyes: string | null = null;
  const TAILLE_LOT = 5; // chaque Message-ID → 2 termes OR (In-Reply-To + References) : lot de 5 = 10 termes (OU peu profond)

  return {
    async ouvrir(): Promise<void> {
      await connecter();
      // SPECIAL-USE : imapflow renseigne `specialUse='\\Sent'` via l'extension serveur OU par nom localisé (Sent, Messages
      //   envoyés, [Gmail]/Sent Mail…). On ne code AUCUN nom en dur. Aucune boîte \Sent → cheminEnvoyes reste null (repli sûr).
      const boites = await client.list();
      const envoyes = boites.find((b) => b.specialUse === '\\Sent');
      if (envoyes) { cheminEnvoyes = envoyes.path; await client.mailboxOpen(cheminEnvoyes, { readOnly: true }); } // EXAMINE : aucune écriture
      v(); // une liste coupée ne doit pas passer pour « pas de dossier envoyés »
    },
    aBoiteEnvoyes(): boolean {
      return cheminEnvoyes !== null;
    },
    async lireEntetesReponses(messageIds: string[], depuis: Date): Promise<SortantEntete[]> {
      if (cheminEnvoyes === null) return []; // pas de dossier envoyés → rien (jamais de scan à l'aveugle)
      const coeurs = [...new Set(messageIds.map(coeurMessageId).filter((m) => m !== ''))];
      if (coeurs.length === 0) return [];

      // SEARCH par en-tête (In-Reply-To OU References contient le Message-ID mairie), par LOTS pour un OU peu profond. On ne
      //   récupère que des UID ; la fenêtre SINCE borne au plus tôt (une réponse ne précède jamais le mail de mairie).
      const uids = new Set<number>();
      for (let i = 0; i < coeurs.length; i += TAILLE_LOT) {
        const lot = coeurs.slice(i, i + TAILLE_LOT);
        const or: { header: Record<string, string> }[] = lot.flatMap((mid): { header: Record<string, string> }[] => [{ header: { 'in-reply-to': mid } }, { header: { references: mid } }]);
        const res = await client.search({ since: depuis, or }, { uid: true });
        v(); // une coupure rend `false`/`undefined` : sans cette ligne, elle passerait pour « aucune réponse envoyée »
        if (res !== false) for (const u of res) uids.add(u);
      }
      if (uids.size === 0) return [];

      // fetch EN-TÊTES SEULS : envelope (inReplyTo + To/Cc) + la ligne References. JAMAIS `source` → le corps n'est jamais lu.
      const sortants: SortantEntete[] = [];
      for await (const msg of client.fetch([...uids].join(','), { envelope: true, headers: ['references'] }, { uid: true })) {
        const env = msg.envelope;
        const destinataires = [...(env?.to ?? []), ...(env?.cc ?? [])].map((a) => a.address ?? '').filter((a) => a !== '');
        const references = msg.headers ? extraireReferences(msg.headers.toString()) : [];
        sortants.push({ inReplyTo: env?.inReplyTo ?? null, references, destinataires });
      }
      v();
      return sortants;
    },
    async lireSortantsComplets(messageIds: string[], depuis: Date): Promise<SortantComplet[]> {
      // ⚠️ DÉROGATION ASSUMÉE (FIL-C) À LA RÈGLE « EN-TÊTES SEULS » de T7-C. Ici — et NULLE PART AILLEURS — on télécharge la SOURCE
      //   (donc le corps) des sortants, pour rendre le fil d'échanges complet. C'est borné aux sortants APPARIÉS à un fil suivi
      //   (SEARCH par les Message-ID du fil, puis appariement strict côté appelant). La boîte reste ouverte en `readOnly` (EXAMINE) :
      //   aucun flag posé, rien de déplacé ni supprimé. NE PAS étendre cette dérogation à `lireEntetesReponses` (pré-cochage).
      if (cheminEnvoyes === null) return []; // pas de dossier envoyés → rien (jamais de scan à l'aveugle)
      const cibles = new Set(messageIds.map(idComparable).filter((m) => m !== ''));
      if (cibles.size === 0) return [];

      // LOT LENTEUR DE LA VEILLE (15/10/2026) — l'ancienne recherche « SEARCH SINCE … OR HEADER In-Reply-To/References »
      //   faisait parcourir à Gmail les en-têtes de TOUT le dossier depuis la fenêtre (en-têtes non indexés) : ~3 min par
      //   passe pour 2 recherches. Désormais : (1) SEARCH SINCE SEUL (indexé, immédiat) ; (2) lecture des DEUX en-têtes de fil
      //   (In-Reply-To, References) des messages de la fenêtre — jamais l'enveloppe, ni l'objet, ni le corps ; (3) on ne garde
      //   que ceux qui citent EXACTEMENT un Message-ID suivi (même règle que `apparierSortant`, qui l'exige ensuite de toute
      //   façon) ; (4) SOURCE des seuls retenus. Mêmes sortants trouvés, sans le balayage côté serveur.
      const fenetre = await client.search({ since: depuis }, { uid: true });
      v(); // une coupure rend `false`/`undefined` : sans cette ligne, elle passerait pour « aucune réponse envoyée »
      if (fenetre === false || fenetre.length === 0) return [];
      const uids = new Set<number>();
      for await (const msg of client.fetch(compacterUids(fenetre), { headers: ['in-reply-to', 'references'] }, { uid: true })) {
        const cites = msg.headers ? extraireReferences(msg.headers.toString()) : [];
        if (cites.some((c) => cibles.has(idComparable(c)))) uids.add(msg.uid);
      }
      v();
      if (uids.size === 0) return [];

      // fetch SOURCE (dérogation) → parse mailparser : en-têtes de fil + destinataires + objet + CORPS texte + date.
      const sortants: SortantComplet[] = [];
      for await (const msg of client.fetch(compacterUids(uids), { source: true }, { uid: true })) {
        if (!msg.source) continue;
        const parsed = await simpleParser(msg.source);
        const dest = [...(parsed.to ? [parsed.to].flat() : []), ...(parsed.cc ? [parsed.cc].flat() : [])]
          .flatMap((a) => a.value).map((a) => a.address ?? '').filter((a) => a !== '');
        const references = Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : [];
        sortants.push({
          messageId: (parsed.messageId ?? '').trim(),
          inReplyTo: parsed.inReplyTo ?? null,
          references,
          destinataires: dest,
          objet: parsed.subject ?? null,
          corpsTexte: parsed.text ?? null,
          envoyeLe: parsed.date ? parsed.date.toISOString() : null,
        });
      }
      v();
      return sortants;
    },
    async fermer(): Promise<void> {
      await liberer(); // sa connexion : LOGOUT best-effort, puis socket fermé quoi qu'il arrive ; celle de la passe : la passe la fermera
    },
  };
}

/**
 * Client MULTI-BOÎTES pour la relève APPROFONDIE (chantier R6) : liste TOUTES les boîtes et les ouvre une à une, TOUJOURS en
 * `readOnly` (EXAMINE) — INBOX comme indésirables. Même règle de LECTURE STRICTE que `creerClientBoite` : aucun flag posé,
 * rien de déplacé ni supprimé. Les boîtes non sélectionnables (\Noselect, simples conteneurs) sont écartées de la liste.
 *
 * `surErreur` (LOT 3-ter, OPTIONNEL) — écouteur de l'événement « error » de l'instance ImapFlow.
 *   ⚠️ POURQUOI IL A FALLU TOUCHER CE FICHIER : `ImapFlow.emitError` fait `this.emit('error', err)` SANS vérifier qu'un
 *   écouteur existe (imap-flow.js:509). Un EventEmitter Node qui émet « error » sans écouteur JETTE : le processus meurt.
 *   L'instance étant créée ICI et jamais exposée, il est IMPOSSIBLE d'attacher l'écouteur depuis l'appelant — d'où ce
 *   paramètre. Déclencheur observé en conditions réelles : le délai d'INACTIVITÉ du socket (5 min par défaut,
 *   imap-flow.js:55/325/1235), qui hors IDLE appelle `emitError` immédiatement (:1286-1287).
 *
 *   🔒 ADDITIF ET SANS EFFET POUR L'EXISTANT : `surErreur` ABSENT ⇒ AUCUN écouteur n'est attaché, donc comportement
 *   STRICTEMENT identique à avant pour le module Permis (relève approfondie) — y compris sa façon d'échouer. Seul un
 *   appelant qui fournit explicitement l'écouteur change de régime. Aucune autre ligne de ce fichier n'est modifiée.
 */
/**
 * LOT 3-quater — LECTURE LÉGÈRE d'un message : en-têtes + structure + taille, SANS le corps et SANS le contenu des pièces.
 *
 * ⚠️ POURQUOI ELLE EXISTE : `telechargerMessage` demande la SOURCE entière (`source: true`) — jusqu'à plusieurs dizaines
 * de Mo par message quand il porte des pièces. C'est indispensable pour une capture RÉELLE (on dépose les pièces), mais
 * la SIMULATION, elle, n'en lit pas un octet : elle ne juge que le sens, l'objet, les en-têtes et les règles. Télécharger
 * des mégaoctets pour les jeter allonge la passe d'autant — et allonge à proportion la fenêtre pendant laquelle une
 * coupure réseau peut tomber.
 *
 * 🔒 STRICTEMENT ADDITIF : c'est une méthode EN PLUS sur l'objet rendu. Le type `ClientApprofondi` (module Permis) n'est
 * pas modifié, et le module Permis n'appelle JAMAIS cette méthode — son chemin reste celui d'avant, à l'octet près.
 */
export interface PieceLegere { nomFichier: string; typeMime: string | null; tailleOctets: number | null }
export interface MessageLeger {
  uid: number;
  recuLe: Date;
  deNom: string | null;
  message: MessageEntrant;   // corpsTexte / corpsHtml ABSENTS : ils ne sont pas téléchargés
  pieces: PieceLegere[];     // nom, type et taille — JAMAIS le contenu
  tailleOctets: number;      // taille du message entier, telle que le serveur l'annonce
}

/** Un nœud de la structure est-il une PIÈCE JOINTE ? (disposition explicite, ou un nom de fichier quelque part). */
function estPieceJointe(noeud: { disposition?: string; dispositionParameters?: Record<string, string>; parameters?: Record<string, string> }): boolean {
  if ((noeud.disposition ?? '').toLowerCase() === 'attachment') return true;
  return Boolean(noeud.dispositionParameters?.filename ?? noeud.parameters?.name);
}

/** Parcourt la structure du message et relève les pièces jointes : nom, type, taille. Aucun octet de contenu n'est lu. PUR. */
export function piecesDeStructure(noeud: unknown): PieceLegere[] {
  const n = noeud as { childNodes?: unknown[]; type?: string; size?: number; disposition?: string; dispositionParameters?: Record<string, string>; parameters?: Record<string, string> } | null;
  if (!n || typeof n !== 'object') return [];
  if (Array.isArray(n.childNodes) && n.childNodes.length > 0) return n.childNodes.flatMap(piecesDeStructure);
  if (!estPieceJointe(n)) return [];
  const nom = n.dispositionParameters?.filename ?? n.parameters?.name ?? '';
  return [{
    nomFichier: nom.trim() !== '' ? nom : '(sans nom)',
    typeMime: n.type ?? null,
    tailleOctets: typeof n.size === 'number' ? n.size : null,
  }];
}

/**
 * `passe` (Arno, 14/12/2026 — la relève approfondie de la VEILLE) : le client emprunte la connexion de la passe de veille (`creerPasseImap`) ; son
 * `ouvrir()` reprend la session de la passe (ouverte une seule fois) et son `fermer()` la lui rend — la passe la fermera. Tout le reste est
 * identique, mot pour mot. Sans `passe` (relève Gestion, scripts) : une connexion à soi, comme avant. Avec une `passe`, ne pas donner
 * `surErreur` : la passe écoute déjà sa connexion.
 */
export function creerClientApprofondi(compte: CompteImap, surErreur?: (e: Error) => void, delais?: Partial<DelaisImap>, passe?: PasseImap): ClientApprofondi & {
  telechargerEntetes(uid: number): Promise<MessageLeger>;
  messageIdsDesUids(uids: number[]): Promise<Map<number, string>>;
  uidValidite(): string | null;
  estUtilisable(): boolean;
  couper(): void;
} {
  const emprunt = passe !== undefined ? emprunter(passe, compte) : null;
  const client = emprunt?.client ?? new ImapFlow({
    host: compte.host,
    port: compte.port,
    secure: compte.tls,
    auth: { user: compte.user, pass: compte.pass },
    logger: false,
    // 🔴 (04/12/2026) délais explicites SEULEMENT si l'appelant les donne (la relève Gestion) ; sinon ceux d'imapflow, comme avant
    ...(delais !== undefined ? { connectionTimeout: delais.connexionMs ?? DELAIS_IMAP.connexionMs, greetingTimeout: delais.accueilMs ?? DELAIS_IMAP.accueilMs,
      socketTimeout: delais.socketMs ?? DELAIS_IMAP.socketMs } : {}),
  });
  if (surErreur) client.on('error', surErreur); // opt-in : sans cet argument, rien n'est attaché (cf. en-tête)
  let uidValidity: string | null = null; // renseignée à l'ouverture d'un dossier (cf. ouvrirBoite)

  const approfondi = {
    async ouvrir(): Promise<void> {
      await client.connect(); // connexion seule : chaque boîte est ouverte ensuite par ouvrirBoite()
    },
    async listerBoites(): Promise<string[]> {
      const boites = await client.list();
      // On écarte les conteneurs non sélectionnables (\Noselect) : les ouvrir échouerait.
      return boites.filter((b) => !b.flags.has('\\Noselect')).map((b) => b.path);
    },
    async ouvrirBoite(chemin: string): Promise<void> {
      const boite = await client.mailboxOpen(chemin, { readOnly: true }); // EXAMINE : aucune modification de la boîte
      // LOT 3-quinquies — UIDVALIDITY du dossier, mémorisée à l'ouverture. Un UID n'a de sens QUE sous elle : si le serveur
      //   la change (dossier recréé, migration de boîte), les UID connus deviennent caducs et doivent être ignorés en bloc.
      uidValidity = boite?.uidValidity !== undefined ? String(boite.uidValidity) : null;
    },
    /** UIDVALIDITY du dossier ouvert, en décimal (les UID ne valent que sous elle). `null` tant qu'aucun dossier n'est ouvert. */
    uidValidite(): string | null {
      return uidValidity;
    },
    /**
     * 🔴🔴 (Arno, 07/12/2026 — la relève Gestion garde UNE connexion d'une passe à l'autre, cf. `gestion/sessionImap.ts`) LA CONNEXION EST-ELLE
     * ENCORE UTILISABLE ? imapflow tient ce drapeau à jour (`usable` : vrai une fois la session ouverte, faux dès que le socket est fermé — par nous,
     * par le serveur, ou après une coupure). Une fermeture propre par le serveur n'émet PAS « error » (seulement « close ») : sans cette lecture, une
     * connexion fermée entre deux passes passerait pour bonne. LECTURE LOCALE : aucune commande envoyée. Additif — le module Permis ne l'appelle pas.
     */
    estUtilisable(): boolean {
      return client.usable === true;
    },
    /**
     * (07/12/2026) COUPE le socket sans attendre le serveur (idempotent). Sert à BORNER la fermeture d'une connexion gardée : sur un lien
     * figé, le LOGOUT de `fermer()` attendrait le délai d'inactivité. Aucune commande envoyée. Additif — le module Permis ne l'appelle pas.
     */
    couper(): void {
      client.close();
    },
    /**
     * LOT 3-quinquies — Message-ID de plusieurs UID EN UN SEUL ALLER-RETOUR (fetch d'ENVELOPPE, jamais le corps). Sert à
     * écarter les messages DÉJÀ CONNUS avant de décider quoi télécharger : un déjà-connu ne doit coûter que son enveloppe,
     * jamais son contenu. Même mécanisme que `creerClientBoite.messageIds` (module Permis), ici sur un dossier quelconque.
     * Lecture stricte (aucun flag posé). Un UID sans Message-ID est absent de la Map.
     */
    async messageIdsDesUids(uids: number[]): Promise<Map<number, string>> {
      const map = new Map<number, string>();
      if (uids.length === 0) return map;
      for await (const msg of client.fetch(uids.join(','), { envelope: true }, { uid: true })) {
        const mid = msg.envelope?.messageId;
        if (typeof mid === 'string' && mid.trim() !== '') map.set(msg.uid, mid);
      }
      return map;
    },
    /**
     * LOT 3-quater — LECTURE LÉGÈRE : en-têtes, structure et taille. Le corps et les pièces ne sont PAS téléchargés, et
     * la lecture pèse alors quelques kilo-octets au lieu de plusieurs méga-octets. Les en-têtes passent par le MÊME
     * analyseur que la lecture complète (`simpleParser`) : une seule façon de lire un Message-ID, un In-Reply-To ou un
     * References dans tout le dépôt. Même LECTURE STRICTE : aucun flag posé, rien de déplacé ni supprimé.
     */
    async telechargerEntetes(uid: number): Promise<MessageLeger> {
      const msg = await client.fetchOne(uid, { envelope: true, bodyStructure: true, size: true, headers: true }, { uid: true });
      if (msg === false || !msg.headers) throw new Error(`message uid ${uid} introuvable ou sans en-têtes`);
      const parsed = await simpleParser(msg.headers); // en-têtes SEULS : le corps est vide par construction
      const base = versMessageBoite(parsed, uid);
      return {
        uid,
        recuLe: msg.envelope?.date ?? base.recuLe,
        deNom: base.deNom,
        message: { ...base.message, corpsTexte: undefined, corpsHtml: undefined }, // jamais téléchargés : on ne prétend pas les avoir
        pieces: piecesDeStructure(msg.bodyStructure),
        tailleOctets: typeof msg.size === 'number' ? msg.size : 0,
      };
    },
    async chercher(criteres: CritereRecherche): Promise<number[]> {
      const critere: { since: Date; from?: string } = { since: criteres.depuis };
      if (criteres.from !== undefined && criteres.from !== '') critere.from = criteres.from;
      const uids = await client.search(critere, { uid: true });
      return uids === false ? [] : uids;
    },
    async telechargerMessage(uid: number): Promise<MessageBoite> {
      const msg = await client.fetchOne(uid, { source: true }, { uid: true });
      if (msg === false || !msg.source) throw new Error(`message uid ${uid} introuvable ou sans source`);
      const parsed = await simpleParser(msg.source);
      return versMessageBoite(parsed, uid);
    },
    async fermer(): Promise<void> {
      try { await client.logout(); } catch { /* best-effort : la fermeture ne doit pas faire échouer la relève */ }
      // 🔴🔴 (04/12/2026) le socket est TOUJOURS fermé, même si le LOGOUT échoue (idempotent) : aucune connexion orpheline chez Gmail
      finally { client.close(); }
    },
  };
  // la connexion de la passe de veille : on reprend SA session (ouverte une fois) et on la lui rend ; elle ne se ferme qu'avec la passe
  return emprunt === null ? approfondi : { ...approfondi, ouvrir: emprunt.connecter, fermer: async (): Promise<void> => { /* la passe la fermera */ } };
}
