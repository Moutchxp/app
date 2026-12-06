/**
 * MODULE « GESTION » — LOT 5-BOITE-2 : LE LU / NON LU VIENT DE GMAIL, ET DE NULLE PART AILLEURS.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 LE CHOIX D'ARNO, 25/09/2026 : UN SEUL ÉTAT, COMMUN À L'ÉQUIPE, celui de Gmail. Deux notions coexistaient depuis
 * le matin — le libellé `UNREAD` de Gmail (lot 5-FIDÈLE, menu « ⋮ » d'un message) et un état personnel en base
 * (lot 5-BOITE, `gestion_message_lu`). Deux « non lu » côte à côte dans le même menu auraient été impossibles à
 * expliquer, et l'un des deux aurait fini par mentir.
 *
 * CE QUE ÇA VEUT DIRE À L'USAGE, ET IL FAUT LE SAVOIR :
 *   · lire un échange ICI le marque lu DANS Gmail, donc pour TOUTE l'équipe et sur tous les téléphones ;
 *   · à l'inverse, un collègue qui lit dans Gmail éteint le gras ici — c'est la même boîte, vue de deux endroits ;
 *   · sans connexion Google, il n'y a pas d'état à lire : rien n'est en gras, et l'écran le DIT plutôt que de
 *     laisser croire que tout est lu.
 *
 * 🔴 UNE SEULE QUESTION POSÉE À GMAIL, PAS TRENTE. Le lot 5-FIDÈLE lit l'état message par message : juste pour une
 * conversation ouverte, ruineux pour une liste. On retourne donc le problème — on demande CE QUI EST NON LU, puis on
 * rapproche. MESURÉ le 25/09/2026 sur la vraie boîte : 14 messages non lus en tout, la liste rendue en 259 ms.
 *
 * 🔴 LE RAPPROCHEMENT SE FAIT PAR `Message-ID`, ET C'EST UNE CONTRAINTE MESURÉE : seuls 51 de nos 56 793 messages
 * connaissent leur identifiant Gmail (la migration 242 ne le renseigne que sur ceux où l'on a agi). L'identifiant
 * Gmail ne peut donc pas servir de clé ; le `Message-ID` RFC, lui, existe des deux côtés depuis toujours.
 *
 * 🔴 TOUT EST BORNÉ. Un appel pour la liste, puis un par message non lu — donc quinze aujourd'hui. Si l'équipe
 * laissait des centaines de messages non lus, le plafond coupe et l'écran ANNONCE que le compte est partiel : un
 * compteur tronqué qui se tairait serait un compteur faux.
 *
 * 🔒 AUCUNE ÉCRITURE DANS CE FICHIER : il ne fait que LIRE Gmail et notre base. Le marquage vit dans `marquerFilGmail`,
 * plus bas, et passe par le seul geste que Gmail accepte — poser ou retirer le libellé `UNREAD` sur un FIL.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
import { query } from '../db/client';
import { normaliserMessageId, type Resultat } from './google';
import { idPourRechercheGmail } from './idMessageGmail';

/** Combien de messages non lus on accepte de rapprocher. Au-delà, on le DIT plutôt que de faire attendre. */
export const PLAFOND_NON_LUS = 200;
/** Combien de lectures d'en-tête en parallèle. Gmail étrangle les rafales ; six est le compromis du module. */
const PARALLELE = 6;

export interface DepsLectureGmail {
  /** Le jeton de gestion@, ou `null` si la connexion n'est pas faite. Aucun état n'est alors lisible. */
  jeton(): Promise<string | null>;
  /** ① Les messages non lus de la boîte, en un appel. */
  lister(jeton: string, plafond: number): Promise<Resultat<{ messages: { id: string; threadId: string }[]; complet: boolean }>>;
  /** ② L'en-tête `Message-ID` d'un message Gmail — la seule clé commune aux deux boîtes. */
  entete(jeton: string, id: string): Promise<Resultat<{ id: string; threadId: string; messageIdRfc: string | null }>>;
}

/** Ce que la boîte a besoin de savoir. `complet: false` = le compte est partiel, et l'écran doit le dire. */
export interface NonLusGmail {
  /** Les échanges (chez NOUS) qui portent au moins un message non lu dans Gmail. */
  fils: Set<number>;
  /**
   * ══ 🔴🔴 LOT FILTRES-EVENEMENTS-NEW — LES MESSAGES EUX-MÊMES, ET NON PLUS SEULEMENT LEURS ÉCHANGES ══════════
   *
   * ARNO (08/10/2026) : « Un événement est “New” s'il a au moins un mail REÇU (pas envoyé par nous) rattaché à
   * lui et encore non lu. […] “Non lu” = le même état lu / non lu que la boîte de réception. Réutilise ce calcul,
   * sans en créer un nouveau. »
   *
   * 🔴 LE GRAIN DU FIL NE SUFFISAIT PAS, ET LE GRAIN DU MESSAGE ÉTAIT DÉJÀ LÀ. Cette fonction connaissait déjà
   * les `Message-ID` non lus un par un — elle les AGRÉGEAIT en échanges à la dernière ligne. On rend désormais
   * les deux : `fils` pour la boîte (inchangé, au type près), `messages` pour les événements, qui doivent savoir
   * SI le message non lu est un REÇU et QUAND il est arrivé.
   *
   * ⚠️ AUCUN APPEL GMAIL DE PLUS : c'est la même liste, la même rafale d'en-têtes et la même requête en base.
   * Un second calcul du non-lu aurait fini par ne plus dire la même chose que le gras de la boîte — exactement
   * ce qu'Arno interdit.
   */
  messages: Set<number>;
  /** Combien d'échanges au total — le compteur de la colonne de gauche. */
  total: number;
  complet: boolean;
  /** `false` quand la connexion Google n'est pas faite : l'écran n'affiche alors NI gras NI compteur. */
  disponible: boolean;
}

const VIDE: NonLusGmail = { fils: new Set(), messages: new Set(), total: 0, complet: true, disponible: false };

/**
 * LES ÉCHANGES NON LUS, vus de Gmail, traduits chez nous.
 *
 * ⚠️ L'ORDRE DES ÉTAPES COMPTE : ① la liste (un appel) ; ② les en-têtes, en parallèle borné ; ③ UNE seule requête en
 * base pour traduire tous les `Message-ID` d'un coup. Traduire un par un ferait quinze allers-retours à la base pour
 * une réponse que `= ANY(…)` donne en une fois.
 */
export async function nonLusGmail(deps: DepsLectureGmail, plafond = PLAFOND_NON_LUS): Promise<NonLusGmail> {
  const jeton = await deps.jeton();
  if (jeton === null) return VIDE; // pas de connexion Google : aucun état à lire, et l'écran le dira

  const liste = await deps.lister(jeton, plafond);
  if (!liste.ok) return VIDE;
  const messages = liste.valeur.messages.slice(0, plafond);
  if (messages.length === 0) {
    return { fils: new Set(), messages: new Set(), total: 0, complet: liste.valeur.complet, disponible: true };
  }

  // ② les en-têtes, par paquets : une rafale de deux cents appels simultanés se ferait étrangler par Gmail.
  const cles: string[] = [];
  for (let i = 0; i < messages.length; i += PARALLELE) {
    const paquet = messages.slice(i, i + PARALLELE);
    const lus = await Promise.all(paquet.map((m) => deps.entete(jeton, m.id)));
    for (const e of lus) {
      if (e.ok && e.valeur.messageIdRfc !== null) cles.push(e.valeur.messageIdRfc);
    }
  }
  if (cles.length === 0) {
    return { fils: new Set(), messages: new Set(), total: 0, complet: liste.valeur.complet && messages.length === liste.valeur.messages.length, disponible: true };
  }

  const nos = await nosMessagesDeMessageIds(cles);
  return {
    fils: nos.fils,
    messages: nos.messages,
    total: nos.fils.size,
    // Tronqué si Gmail en avait d'autres à donner, OU si le plafond a coupé la liste rendue.
    complet: liste.valeur.complet && messages.length === liste.valeur.messages.length,
    disponible: true,
  };
}

/**
 * NOS MESSAGES ET LEURS ÉCHANGES, à partir des `Message-ID` de Gmail. UNE requête, quel que soit le nombre de clés.
 *
 * ⚠️ `gestion_message.message_id` porte le `Message-ID` RFC AVEC ses chevrons selon les cas : on compare donc sur la
 * forme NORMALISÉE des deux côtés, jamais sur la chaîne brute — un chevron de différence ferait rater tout le
 * rapprochement, silencieusement.
 *
 * 🔴 LOT FILTRES-EVENEMENTS-NEW — ELLE S'APPELAIT `filsDeMessageIds` ET NE RENDAIT QUE LES FILS. Le `DISTINCT` sur
 * `fil_id` jetait l'identifiant du message, qui était pourtant déjà lu. On le garde : c'est lui qui permet de dire
 * si un non-lu est un REÇU, et de quand il date. Une SECONDE requête pour la même réponse aurait été deux vérités.
 */
async function nosMessagesDeMessageIds(
  cles: readonly string[],
): Promise<{ fils: Set<number>; messages: Set<number> }> {
  const { rows } = await query<{ id: string; fil_id: string }>(
    `SELECT m.id::text, m.fil_id::text AS fil_id
       FROM gestion_message m
      WHERE m.exclu_le IS NULL
        AND btrim(m.message_id, '<>') = ANY($1::text[])`,
    [cles.map((c) => c.replace(/^<|>$/g, ''))],
  );
  return {
    fils: new Set(rows.map((r) => Number(r.fil_id))),
    messages: new Set(rows.map((r) => Number(r.id))),
  };
}

/** Ce qu'un marquage rapporte. Chaque refus se répare différemment : on les distingue. */
export type IssueMarquage =
  | { etat: 'ok'; lu: boolean }
  | { etat: 'sans_connexion' }
  | { etat: 'introuvable' }
  | { etat: 'refus'; motif: string };

export interface DepsMarquageGmail {
  jeton(): Promise<string | null>;
  /**
   * Les `Message-ID` par lesquels on peut entrer dans le fil Gmail, du plus prometteur au moins prometteur.
   *
   * 🔴 PLUSIEURS, ET PLUS SEULEMENT LE DERNIER REÇU — correction du 27/09/2026. L'ancre unique était le dernier
   * message REÇU : quand celui-là n'était pas retrouvable, l'échange entier était déclaré absent de Gmail, alors
   * qu'un autre de ses messages y menait très bien. Mesuré : **26 086 échanges sur 36 413** n'ont AUCUN message
   * reçu — ils n'avaient donc jamais d'ancre du tout, et leur lu/non lu était impossible depuis toujours.
   */
  ancres(filId: number): Promise<string[]>;
  /** Retrouve le message dans Gmail, et donc son FIL. */
  chercher(jeton: string, messageIdRfc: string): Promise<Resultat<{ id: string; threadId: string } | null>>;
  /** Pose ou retire `UNREAD` sur tout le fil, en un appel. */
  modifierFil(jeton: string, threadId: string, o: { ajouter?: string[]; retirer?: string[] }): Promise<Resultat<{ id: string }>>;
  /**
   * ══ 🔴🔴 LOT NEW-EVENEMENT-PROPRE (04/11/2026) — TOUS LES FILS GMAIL D'UN ÉCHANGE, POUR LE MARQUER LU ══════════
   *
   * LE DÉFAUT SIGNALÉ (production) : « les mails contenant un événement, lorsque tu les ouvres, repassent en non
   * lu ». CAUSE PROUVÉE le 04/11/2026 sur la vraie boîte (lecture seule) : NOTRE échange se forme par les en-têtes
   * `References` (`fil.ts`), celui de Gmail aussi par l'OBJET — un « TR: », un « Réponse automatique », un objet
   * réécrit ouvrent chez Gmail une AUTRE conversation que nous rangeons dans le même échange. L'échange 5881
   * (« DOSSIER GODEAU », 15 messages) couvre ainsi TROIS fils Gmail ; l'ouvrir retirait `UNREAD` du fil
   * `1a0ebba7b88a9dfc` (la première ancre trouvée) et laissait non lu le message `19d2a85535841a9f`, dans un autre
   * fil. La liste relue le remettait en gras — « il repasse en non lu » — et l'événement restait « New ».
   *
   * 🔴 D'OÙ CE SECOND CHEMIN, POUR LE SEUL MARQUAGE « LU » : les fils Gmail DÉJÀ CONNUS de l'échange
   * (`gmail_thread_id`, aucun appel pour les retrouver), puis les messages dont le fil n'est pas connu, à chercher.
   * Absent (jeu d'essai d'avant ce lot) : l'ancien chemin, à l'identique.
   *
   * ⚠️ « NON LU » GARDE L'ANCIEN CHEMIN (le premier fil trouvé) : c'est un geste humain, et ce lot ne le change pas.
   */
  ancresLecture?(filId: number): Promise<{ filsConnus: string[]; aChercher: string[] }>;
}

/** Combien de recherches Gmail en parallèle pour retrouver les fils d'un échange. Même compromis que la liste. */
const PARALLELE_MARQUAGE = 6;

/**
 * 🔴 LOT NEW-EVENEMENT-PROPRE — MARQUE LU **TOUS** LES FILS GMAIL D'UN ÉCHANGE (voir `ancresLecture`).
 *
 * ⚠️ UN FIL DISPARU DE GMAIL N'ARRÊTE RIEN (« n'existe plus » : on passe au suivant) ; un REFUS est rendu tel quel
 * si AUCUN fil n'a pu être marqué — sinon l'échange EST lu là où il pouvait l'être, et c'est ce qu'on dit.
 */
async function marquerTousLesFilsLus(
  deps: DepsMarquageGmail & Required<Pick<DepsMarquageGmail, 'ancresLecture'>>, jeton: string, filId: number,
): Promise<IssueMarquage> {
  const { filsConnus, aChercher } = await deps.ancresLecture(filId);
  const fils = new Set(filsConnus.filter((f) => f !== ''));
  const ancres = aChercher.map((b) => normaliserMessageId(b)).filter((a): a is string => a !== null);
  let refus: string | null = null;
  for (let i = 0; i < ancres.length && refus === null; i += PARALLELE_MARQUAGE) {
    const trouves = await Promise.all(ancres.slice(i, i + PARALLELE_MARQUAGE).map((a) => deps.chercher(jeton, a)));
    for (const t of trouves) {
      if (!t.ok) { refus = t.motif; break; }
      if (t.valeur !== null) fils.add(t.valeur.threadId);
    }
  }
  if (fils.size === 0) return refus === null ? { etat: 'introuvable' } : { etat: 'refus', motif: refus };
  let marques = 0;
  for (const fil of fils) {
    const r = await deps.modifierFil(jeton, fil, { retirer: ['UNREAD'] });
    if (r.ok) marques += 1;
    else if (r.motif !== 'Ce fil n’existe plus dans Gmail.') refus = refus ?? r.motif;
  }
  if (marques > 0) return { etat: 'ok', lu: true };
  return refus === null ? { etat: 'introuvable' } : { etat: 'refus', motif: refus };
}

/**
 * MARQUE UN ÉCHANGE LU, OU NON LU, DANS GMAIL — donc pour toute l'équipe.
 *
 * 🔴 SUR LE FIL, ET NON MESSAGE PAR MESSAGE. Un échange de dix messages demanderait vingt appels (chercher + modifier,
 * pour chacun) ; le fil s'obtient à partir d'UN message et se modifie en UN appel. C'est aussi ce que fait Gmail
 * quand on clique sur « marquer comme non lu » depuis une liste : c'est la conversation qui change d'état.
 *
 * ⚠️ UN ÉCHANGE INTROUVABLE DANS GMAIL N'EST PAS UNE PANNE : il vient d'une autre boîte, ou il y a été effacé. On le
 * dit tel quel, comme le fait déjà `gmailAction` depuis le lot 5-FIDÈLE.
 */
export async function marquerFilGmail(
  deps: DepsMarquageGmail, filId: number, lu: boolean,
): Promise<IssueMarquage> {
  const jeton = await deps.jeton();
  if (jeton === null) return { etat: 'sans_connexion' };
  /* 🔴 LOT NEW-EVENEMENT-PROPRE — « lu » atteint TOUS les fils Gmail de l'échange ; « non lu » reste ci-dessous. */
  if (lu && deps.ancresLecture) return marquerTousLesFilsLus({ ...deps, ancresLecture: deps.ancresLecture }, jeton, filId);

  /**
   * 🔴 ON ESSAIE LES ANCRES DANS L'ORDRE, ET ON S'ARRÊTE À LA PREMIÈRE QUI MÈNE AU FIL. Un seul message retrouvé
   * suffit : Gmail rend son `threadId`, et c'est le fil entier qu'on modifie ensuite, en un appel.
   *
   * ⚠️ UN REFUS DE GMAIL ARRÊTE TOUT, une ABSENCE non. Les deux ne se réparent pas pareil : un refus (droit, quota,
   * panne) se répétera à l'identique sur les ancres suivantes et doit être dit tel quel ; une absence, elle, veut
   * seulement dire « pas celui-là », et l'ancre suivante a toutes ses chances.
   */
  for (const brute of await deps.ancres(filId)) {
    const ancre = normaliserMessageId(brute);
    if (ancre === null) continue;
    const trouve = await deps.chercher(jeton, ancre);
    if (!trouve.ok) return { etat: 'refus', motif: trouve.motif };
    if (trouve.valeur === null) continue;
    const r = await deps.modifierFil(jeton, trouve.valeur.threadId,
      lu ? { retirer: ['UNREAD'] } : { ajouter: ['UNREAD'] });
    return r.ok ? { etat: 'ok', lu } : { etat: 'refus', motif: r.motif };
  }
  return { etat: 'introuvable' };
}

/**
 * LES `Message-ID` D'UN ÉCHANGE, du plus prometteur au moins prometteur — autant de portes d'entrée vers son fil
 * Gmail.
 *
 * L'ORDRE N'EST PAS ARBITRAIRE :
 *   ① les messages dont on connaît DÉJÀ l'identifiant Gmail (`gmail_message_id`) : on sait qu'ils y sont ;
 *   ② puis les REÇUS, du plus récent au plus ancien — c'était l'unique ancre d'avant, et c'est souvent la bonne ;
 *   ③ puis les ENVOYÉS. Un message que NOUS avons envoyé est dans la boîte de gestion@ (libellé SENT) et mène au
 *      même fil : c'est ce qui rend le lu/non lu possible sur les 26 086 échanges qui n'ont aucun message reçu.
 *
 * ⚠️ BORNÉ À CINQ. Chaque ancre coûte une recherche Gmail ; au-delà de cinq, on paie un aller-retour par message
 * pour un échange que Gmail ne connaît visiblement pas. Cinq couvre tous les cas observés.
 */
export const ANCRES_MAX = 5;

/**
 * 🔴 LOT NEW-EVENEMENT-PROPRE — LES FILS GMAIL D'UN ÉCHANGE, pour le marquer LU partout (voir `ancresLecture`).
 * Les fils déjà CONNUS d'abord (aucune recherche), puis les messages au fil inconnu : les REÇUS récents en tête,
 * puisque c'est un reçu qui reste non lu. BORNÉ (`ANCRES_MAX_LECTURE`) : chaque message à chercher coûte un appel.
 */
export const ANCRES_MAX_LECTURE = 20;

export async function ancresLectureDuFil(filId: number): Promise<{ filsConnus: string[]; aChercher: string[] }> {
  const { rows } = await query<{ connu: string | null; message_id: string | null }>(
    `(SELECT DISTINCT gmail_thread_id AS connu, NULL::text AS message_id FROM gestion_message
       WHERE fil_id = $1 AND gmail_thread_id IS NOT NULL)
     UNION ALL
     (SELECT NULL::text, message_id FROM gestion_message
       WHERE fil_id = $1 AND gmail_thread_id IS NULL AND message_id IS NOT NULL
       ORDER BY (sens = 'recu') DESC, recu_le DESC, id DESC
       LIMIT ${ANCRES_MAX_LECTURE})`,
    [filId]);
  return {
    filsConnus: rows.flatMap((r) => (r.connu === null ? [] : [r.connu])),
    aChercher: rows.flatMap((r) => (r.message_id === null ? [] : [r.message_id])),
  };
}

export async function ancresDuFil(filId: number): Promise<string[]> {
  const { rows } = await query<{ message_id: string }>(
    `SELECT message_id FROM gestion_message
      WHERE fil_id = $1 AND message_id IS NOT NULL
      ORDER BY (gmail_message_id IS NOT NULL) DESC, (sens = 'recu') DESC, recu_le DESC, id DESC
      LIMIT ${ANCRES_MAX}`,
    [filId]);
  return rows.map((r) => r.message_id);
}

/**
 * ══ 🔴🔴 Arno (30/11/2026, après 21h08) — LES NON-LUS DES SEULES CONVERSATIONS AFFICHÉES, SANS PLAFOND ═══════════════════════════════════════════════
 * « L'état non lu doit être calculé à partir des seules conversations des lignes affichées, en interrogeant directement leurs identifiants de fil, par
 * lots, et non à partir de la liste globale des non lus. Il ne doit dépendre d'aucun plafond. » La MÊME source (le libellé UNREAD de Gmail, commun à
 * l'équipe), lue autrement : pour chaque mail REÇU demandé —
 *   · son fil Gmail est connu (`threadId`) : le fil est lu (`threads/{id}`, libellés et `Message-ID` de chacun de ses messages), une fois par fil ;
 *   · inconnu : son `Message-ID` est cherché parmi les non-lus (`in:anywhere is:unread rfc822msgid:…`) ;
 * le tout en UN envoi groupé (`lot` : par 15, les refus 429 renvoyés). Rend les identifiants (chez NOUS) des mails non lus ; `null` : connexion absente, Gmail injoignable ou
 * une réponse refusée — aucun état plutôt qu'un faux (un fil disparu de Gmail, 404, n'est simplement pas « non lu »). Aucune écriture.
 */
export interface MessageACiblerGmail { id: number; messageIdRfc: string | null; threadId: string | null }
export interface DepsNonLusCibles {
  jeton(): Promise<string | null>;
  lot(jeton: string, chemins: readonly string[]): Promise<Resultat<{ statut: number; corps: unknown }[]>>;
}
const BASE_GMAIL = '/gmail/v1/users/me';

export async function nonLusDesMessages(deps: DepsNonLusCibles, cibles: readonly MessageACiblerGmail[]): Promise<Set<number> | null> {
  // 🔴 AUDIT DE SÉCURITÉ (06/12/2026) — seuls les identifiants qui ne peuvent pas élargir une recherche Gmail sont cherchés (`idMessageGmail.ts`)
  const avecCle = cibles.filter((c) => normaliserMessageId(c.messageIdRfc) !== null && ((c.threadId !== null && c.threadId !== '') || idPourRechercheGmail(c.messageIdRfc) !== null));
  if (avecCle.length === 0) return new Set();
  const jeton = await deps.jeton();
  if (jeton === null) return null;
  const fils = [...new Set(avecCle.flatMap((c) => (c.threadId !== null && c.threadId !== '' ? [c.threadId] : [])))];
  const cherches = avecCle.filter((c) => c.threadId === null || c.threadId === '');
  const cle = (x: string | null): string => (normaliserMessageId(x) ?? '').replace(/^<|>$/g, '').toLowerCase();
  const chemins = [
    ...fils.map((t) => `${BASE_GMAIL}/threads/${encodeURIComponent(t)}?format=metadata&metadataHeaders=Message-Id`),
    ...cherches.map((c) => `${BASE_GMAIL}/messages?q=${encodeURIComponent(`in:anywhere is:unread rfc822msgid:${cle(c.messageIdRfc)}`)}&maxResults=1`),
  ];
  const r = await deps.lot(jeton, chemins).catch(() => ({ ok: false as const, motif: 'erreur' }));
  if (!r.ok || r.valeur.length !== chemins.length) return null;
  const nonLus = new Set<number>();
  // ① les fils connus : les Message-ID non lus de chacun
  const nonLusDuFil = new Map<string, Set<string>>();
  for (const [i, t] of fils.entries()) {
    const rep = r.valeur[i];
    if (rep.statut === 404) { nonLusDuFil.set(t, new Set()); continue; }
    if (rep.statut < 200 || rep.statut >= 300) return null;
    const msgs = ((rep.corps as { messages?: { labelIds?: string[]; payload?: { headers?: { name?: string; value?: string }[] } }[] } | null)?.messages) ?? [];
    nonLusDuFil.set(t, new Set(msgs.filter((m) => (m.labelIds ?? []).includes('UNREAD'))
      .map((m) => cle((m.payload?.headers ?? []).find((h) => (h.name ?? '').toLowerCase() === 'message-id')?.value ?? null)).filter((k) => k !== '')));
  }
  for (const c of avecCle) if (c.threadId !== null && c.threadId !== '' && nonLusDuFil.get(c.threadId)?.has(cle(c.messageIdRfc))) nonLus.add(c.id);
  // ② les mails au fil inconnu : trouvés parmi les non-lus, ou non
  for (const [j, c] of cherches.entries()) {
    const rep = r.valeur[fils.length + j];
    if (rep.statut < 200 || rep.statut >= 300) return null;
    if ((((rep.corps as { messages?: unknown[] } | null)?.messages) ?? []).length > 0) nonLus.add(c.id);
  }
  return nonLus;
}
