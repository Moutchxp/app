/**
 * FAUX SERVEUR IMAP LOCAL (127.0.0.1, port libre) — pour éprouver la relève avec la VRAIE bibliothèque imapflow, sans aucune vraie boîte.
 * Il ne sert qu'aux épreuves (`sessionImapReelle.test.ts`) et à la vérification en temps réel de `.captures/diagnostic-releve-2026-12-07/`.
 *
 * Il parle le strict nécessaire d'IMAP4rev1 — accueil, CAPABILITY, ID, AUTHENTICATE PLAIN, NAMESPACE, LIST, EXAMINE, UID SEARCH, NOOP,
 * IDLE / DONE, LOGOUT — et sait faire les trois choses que Gmail a faites à la relève :
 *   · REFUSER L'OUVERTURE DE SESSION, mot pour mot comme lui (relevé sur svav-prod le 07/12/2026) :
 *       NO [ALERT] Account exceeded command or bandwidth limits. (Failure)
 *   · FERMER les connexions ouvertes (fermeture propre côté serveur, pendant l'attente entre deux passes) ;
 *   · se TAIRE (ne plus répondre à rien), comme un lien figé.
 * Il COMPTE ce qu'il reçoit : ouvertures de session demandées, acceptées, refusées, et les commandes de chaque connexion.
 * `dossiers` (14/12/2026, épreuve de la connexion unique de la veille, `app/lib/email/imapPasseReelle.test.ts`) : OPTIONNEL — une liste de
 * dossiers rendue à un LIST « * » (un dossier « Sent » sert de dossier envoyés). Absent : chaque LIST rend le nom demandé, comme avant.
 */
import { createServer, type Server, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';

/** Le refus de Gmail, tel qu'il arrive sur le fil (le code ALERT entre crochets, puis le texte). */
export const REFUS_GMAIL = '[ALERT] Account exceeded command or bandwidth limits. (Failure)';

export interface FauxServeurImap {
  port: number;
  /** Ouvertures de session : demandées (AUTHENTICATE reçus), acceptées, refusées. */
  compteurs(): { connexions: number; sessionsDemandees: number; sessionsAcceptees: number; sessionsRefusees: number };
  /** Les commandes reçues, connexion par connexion (le nom seul : « EXAMINE », « UID SEARCH »…). */
  commandes(): string[][];
  /** Combien de connexions sont encore ouvertes côté serveur (0 = aucun socket orphelin). */
  connexionsOuvertes(): number;
  /** Les ouvertures de session suivantes sont refusées (comme Gmail) tant que `oui` est vrai. */
  refuserLesSessions(oui: boolean): void;
  /** Ferme proprement, côté serveur, toutes les connexions ouvertes (ce que fait un serveur qui clôt une session inactive). */
  fermerLesConnexions(): void;
  /** Ne répond plus à rien sur les connexions ouvertes (lien figé) ; les nouvelles connexions répondent normalement. */
  seTaire(): void;
  /** Annonce un nouveau message aux connexions en IDLE (`* n EXISTS`). */
  annoncerMessage(): void;
  arreter(): Promise<void>;
}

export async function demarrerFauxServeurImap(
  messagesAuDepart = 3,
  options: { dossiers?: { nom: string; attributs?: string[] }[] } = {},
): Promise<FauxServeurImap> {
  let refuser = false;
  let messages = messagesAuDepart;
  const journal: string[][] = [];
  const ouverts = new Set<Socket>();
  const muets = new WeakSet<Socket>();
  const enIdle = new Map<Socket, string>(); // socket → étiquette de la commande IDLE en cours
  const c = { connexions: 0, sessionsDemandees: 0, sessionsAcceptees: 0, sessionsRefusees: 0 };

  const serveur: Server = createServer((socket) => {
    c.connexions += 1;
    const recues: string[] = [];
    journal.push(recues);
    ouverts.add(socket);
    let tampon = '';
    let authEnAttente: string | null = null; // étiquette de l'AUTHENTICATE dont on attend la réponse SASL
    const dire = (ligne: string): void => { if (!muets.has(socket) && !socket.destroyed) socket.write(`${ligne}\r\n`); };

    socket.on('error', () => undefined);
    socket.on('close', () => { ouverts.delete(socket); enIdle.delete(socket); });
    dire('* OK Gimap ready for requests from 127.0.0.1');

    const traiter = (ligne: string): void => {
      if (muets.has(socket)) return;
      if (authEnAttente !== null) { // la ligne de réponse SASL (identifiants en base64) : jamais gardée, jamais journalisée
        const etiquette = authEnAttente;
        authEnAttente = null;
        if (refuser) { c.sessionsRefusees += 1; dire(`${etiquette} NO ${REFUS_GMAIL}`); return; }
        c.sessionsAcceptees += 1;
        dire(`${etiquette} OK utilisateur authentifié (Success)`);
        return;
      }
      if (enIdle.has(socket) && ligne.trim().toUpperCase() === 'DONE') {
        const etiquette = enIdle.get(socket)!;
        enIdle.delete(socket);
        recues.push('DONE');
        dire(`${etiquette} OK IDLE terminated (Success)`);
        return;
      }
      const m = /^(\S+) (UID )?([A-Za-z]+)(?: (.*))?$/.exec(ligne);
      if (!m) return;
      const [, etiquette, uid, verbe, reste] = m;
      const nom = `${uid ? 'UID ' : ''}${verbe.toUpperCase()}`;
      recues.push(nom);
      // Le dernier argument : une chaîne entre guillemets (un nom de dossier peut porter des espaces) ou un atome.
      const arg = /"((?:[^"\\]|\\.)*)"\s*$|(\S+)\s*$/.exec(reste ?? '');
      const dossier = arg === null ? '' : (arg[1] ?? arg[2] ?? '');
      switch (nom) {
        case 'CAPABILITY': dire('* CAPABILITY IMAP4rev1 IDLE NAMESPACE ID AUTH=PLAIN'); dire(`${etiquette} OK Thats all she wrote!`); break;
        case 'ID': dire('* ID ("name" "FauxGImap")'); dire(`${etiquette} OK Success`); break;
        case 'AUTHENTICATE': c.sessionsDemandees += 1; authEnAttente = etiquette; dire('+ '); break;
        case 'NAMESPACE': dire('* NAMESPACE (("" "/")) NIL NIL'); dire(`${etiquette} OK Success`); break;
        case 'LIST': case 'LSUB':
          if (options.dossiers !== undefined && /[*%]/.test(dossier)) {
            for (const d of options.dossiers) dire(`* ${nom} (${['\\HasNoChildren', ...(d.attributs ?? [])].join(' ')}) "/" "${d.nom}"`);
          } else {
            const connu = options.dossiers?.find((d) => d.nom === dossier);
            dire(`* ${nom} (${['\\HasNoChildren', ...(connu?.attributs ?? [])].join(' ')}) "/" "${dossier}"`);
          }
          dire(`${etiquette} OK Success`);
          break;
        case 'EXAMINE': case 'SELECT':
          dire('* FLAGS (\\Answered \\Flagged \\Draft \\Deleted \\Seen)');
          dire('* OK [PERMANENTFLAGS ()] Flags permitted.');
          dire('* OK [UIDVALIDITY 7] UIDs valid.');
          dire(`* ${messages} EXISTS`);
          dire('* 0 RECENT');
          dire(`* OK [UIDNEXT ${messages + 1}] Predicted next UID.`);
          dire(`${etiquette} OK [READ-ONLY] ${dossier} selected. (Success)`);
          break;
        case 'UID SEARCH': dire(`* SEARCH${Array.from({ length: messages }, (_, i) => ` ${i + 1}`).join('')}`); dire(`${etiquette} OK SEARCH completed (Success)`); break;
        case 'IDLE': enIdle.set(socket, etiquette); dire('+ idling'); break;
        case 'LOGOUT': dire('* BYE LOGOUT Requested'); dire(`${etiquette} OK 73 good day (Success)`); socket.end(); break;
        default: dire(`${etiquette} OK Success`);
      }
    };

    socket.on('data', (octets) => {
      tampon += octets.toString('utf8');
      for (let i = tampon.indexOf('\r\n'); i !== -1; i = tampon.indexOf('\r\n')) {
        const ligne = tampon.slice(0, i);
        tampon = tampon.slice(i + 2);
        traiter(ligne);
      }
    });
  });

  await new Promise<void>((resoudre) => { serveur.listen(0, '127.0.0.1', resoudre); });
  return {
    port: (serveur.address() as AddressInfo).port,
    compteurs: () => ({ ...c }),
    commandes: () => journal.map((l) => [...l]),
    connexionsOuvertes: () => ouverts.size,
    refuserLesSessions: (oui) => { refuser = oui; },
    fermerLesConnexions: () => { for (const s of ouverts) s.end(); },
    seTaire: () => { for (const s of ouverts) muets.add(s); },
    annoncerMessage: () => { messages += 1; for (const s of enIdle.keys()) if (!muets.has(s)) s.write(`* ${messages} EXISTS\r\n`); },
    arreter: () => new Promise<void>((resoudre) => { for (const s of ouverts) s.destroy(); serveur.close(() => resoudre()); }),
  };
}
