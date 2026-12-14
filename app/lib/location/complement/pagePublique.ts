/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — LA PAGE PUBLIQUE /complement/<jeton> (Arno, 05/12/2026 ; docs/COMPLEMENT_PROPRIETAIRE.md § 5) ══════════════
 *
 * Route HORS /admin, sans session : le jeton est la seule autorisation. La base n'est atteinte QUE par le rôle dédié (`publicRepo.ts`).
 *   · GET  /complement/<jeton>         → le formulaire (blocs demandés VIDES), ou la page neutre ;
 *   · POST /complement/<jeton>         → contrôles (forme, taille, origine, CSRF, piège, liste blanche des champs, types), dépôt, merci ;
 *   · GET  /complement/<jeton>/arret   → « Ne plus recevoir ces rappels ? » : la CONFIRMATION (rien n'est arrêté par le lien du mail ; 🔴 Arno, 05/12/2026 :
 *     les antivirus de messagerie ouvrent les liens) — ce qui manque encore, « Compléter mon dossier maintenant » ; POST (CSRF) → l'arrêt déposé ;
 *     le lien de saisie reste valable jusqu'à son échéance.
 * Tout jeton invalide, expiré, fermé, inconnu ou modifié, toute limite atteinte : LA MÊME page neutre, le même code HTTP (404), la même
 * durée minimale — sans indice sur la cause. Chaque ouverture, chaque envoi et chaque refus sont journalisés (date, IP, agent, résultat).
 */
import { sujetVisiteur } from '../../cadence/ip';
import { descripteur, libelleComplet, validerCommentaire, validerReponse } from './catalogue';
import { adressesDepuisReponse, urlRechercheAdresse, type AdresseOfficielle } from '../../../components/adresse/adresseOfficielle';
import { adresseDepuisBan } from '../../gestion/saisieFiche';
import { empreinteDe, signerAdresse, signerCsrf, verifierAdresse, verifierCsrf } from './jeton';
import { deposerPublic, deposerPublicAvecPieces, journaliserPublic, lirePublic, manquantsPublic, piecesDisponibles, type LecturePublique, type PieceDeposee } from './publicRepo';
import { entetesPublics, pageArret, pageArretFait, pageFormulaire, pageMerci, pageNeutre } from './rendu';
import { controlerPieces, documentDecompteManquant, ENVOI_MAX_OCTETS, PIECE_MAX_OCTETS, PREFIXE_CHAMP_PIECE, type FichierRecu, type PieceControlee, type TypePiece } from './pieces';

/** La durée minimale de TOUTE réponse (formulaire, neutre, merci) : aucune cause ne se distingue par son temps. */
export const DUREE_MINIMALE_MS = 450;
/** La taille maximale d'un corps de requête (un formulaire complet tient en quelques kilo-octets). */
export const CORPS_MAX = 32 * 1024;

export interface DepsPage {
  /** La recherche dans la Base Adresse Nationale (le relais d'adresse) ; absente : la vraie (l’API Adresse, par le module unique `components/adresse`), côté serveur. */
  chercherBan?: (q: string) => Promise<AdresseOfficielle[]>;
  lire: typeof lirePublic;
  deposer: typeof deposerPublic;
  journaliser: typeof journaliserPublic;
  /** 🔴 (05/12/2026) les rubriques encore manquantes (la page « Ne plus recevoir ces rappels ») ; absente : aucune liste */
  manquants?: typeof manquantsPublic;
  /** Après un dépôt réussi : le code INTERNE traite la réponse (recopiage, classement, mails). Jamais bloquant pour la page. */
  apresDepot: () => Promise<void>;
  maintenant: () => number;
  attendre: (ms: number) => Promise<void>;
  aujourdhui: () => string;
  /** 🔴🔴 (Arno, 14/12/2026) LES PIÈCES JOINTES : en service (la 559) ? Le dépôt d'un fichier sur le stockage, son effacement (envoi refusé ensuite), le
   *  dépôt de la réponse avec ses pièces. Absents : aucun champ « fichier », la page d'avant. */
  piecesDisponibles?: () => Promise<boolean>;
  stocker?: (octets: Uint8Array, type: TypePiece) => Promise<{ depose: true; cle: string; taille: number; empreinte: string } | { depose: false; motif: string }>;
  effacer?: (cle: string) => Promise<void>;
  deposerAvecPieces?: typeof deposerPublicAvecPieces;
}

const aujourdhuiParis = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
export const DEPS_PAR_DEFAUT: DepsPage = {
  lire: lirePublic, deposer: deposerPublic, journaliser: journaliserPublic, manquants: manquantsPublic,
  // Le traitement INTERNE (recopiage, classement, mails ; connexion normale) — la page publique n'en dépend pas pour répondre ; un échec est
  // repris par la passe suivante de la minuterie.
  apresDepot: async () => {
    const m = await import('./traitementRepo').catch(() => null);
    await m?.traiterReponsesEnAttente().catch((e: unknown) => console.error('[complement] traitement après dépôt', (e as Error)?.message));
  },
  maintenant: () => Date.now(), attendre: (ms) => new Promise((r) => setTimeout(r, ms)), aujourdhui: aujourdhuiParis,
  // 🔴 (Arno, 14/12/2026) le stockage objet (jamais la base, jamais le Drive à la réception) : clé non énumérable, type reconnu au contenu
  piecesDisponibles,
  stocker: async (octets, type) => (await import('../../stockage')).deposerPieceComplement(octets, type, { tailleMaxOctets: PIECE_MAX_OCTETS }),
  effacer: async (cle) => { await (await import('../../stockage')).supprimer(cle); },
  deposerAvecPieces: deposerPublicAvecPieces,
};

function html(corps: string, status: number): Response {
  return new Response(corps, { status, headers: entetesPublics() });
}

async function auPlusTot(debut: number, deps: DepsPage, r: Response): Promise<Response> {
  const reste = DUREE_MINIMALE_MS - (deps.maintenant() - debut);
  if (reste > 0) await deps.attendre(reste);
  return r;
}

const neutre = (): Response => html(pageNeutre(), 404);
const agentDe = (req: Request): string | null => (req.headers.get('user-agent') ?? '').slice(0, 300) || null;
const ipDe = (req: Request): string => sujetVisiteur(req).slice(0, 64);

/** L'origine de la requête est-elle la nôtre ? (en-têtes `Origin` / `Sec-Fetch-Site`, quand le navigateur les envoie) PUR. */
export function origineAdmise(req: Request): boolean {
  // La règle de l'admin (`origineAutorisee`), plus stricte : un envoi de formulaire n'est jamais « none ».
  const site = req.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (site) return site === 'same-origin';
  const origine = req.headers.get('origin')?.trim();
  if (!origine) return true;
  if (origine === 'null') return false;
  const hotes = [req.headers.get('host'), ...(req.headers.get('x-forwarded-host') ?? '').split(',')].map((h) => (h ?? '').trim().toLowerCase()).filter((h) => h !== '');
  try { const o = new URL(origine).host.toLowerCase(); return hotes.includes(o); } catch { return false; }
}

/** Le corps d'un formulaire HTML ordinaire, borné ; `null` : autre type, trop gros, ou un nom répété. */
export async function lireFormulaire(req: Request): Promise<Record<string, string> | null> {
  const type = (req.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase();
  if (type !== 'application/x-www-form-urlencoded') return null;
  const longueur = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(longueur) && longueur > CORPS_MAX) return null;
  const lecteur = req.body?.getReader();
  if (lecteur === undefined) return {};
  const morceaux: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    total += value.byteLength;
    if (total > CORPS_MAX) { await lecteur.cancel().catch(() => undefined); return null; }
    morceaux.push(value);
  }
  const texte = new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(morceaux));
  const out: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(texte)) {
    if (Object.hasOwn(out, k)) return null;
    out[k] = v;
  }
  return out;
}

/**
 * 🔴🔴 (Arno, 14/12/2026) L'ENVOI DU FORMULAIRE, avec ses fichiers : le formulaire ordinaire (comme avant), ou le formulaire avec fichiers (`multipart`) —
 * sa taille DÉCLARÉE lue d'abord (100 Mo au plus pour l'envoi : au-delà, `trop_gros`, rien n'est lu) ; les champs de texte bornés comme avant ; un fichier
 * seulement sous un nom `piece_<clé>` (sinon refus) ; un champ « fichier » laissé vide est ignoré. `null` : autre type, forme interdite.
 */
export async function lireEnvoi(req: Request, o: { fichiers: boolean }): Promise<{ champs: Record<string, string>; fichiers: FichierRecu[] } | 'trop_gros' | null> {
  const type = (req.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase();
  if (type === 'application/x-www-form-urlencoded') {
    const champs = await lireFormulaire(req);
    return champs === null ? null : { champs, fichiers: [] };
  }
  // les pièces jointes hors service (sans la 559) : un envoi avec fichiers est refusé comme avant (page neutre)
  if (type !== 'multipart/form-data' || !o.fichiers) return null;
  const longueur = Number(req.headers.get('content-length') ?? 'NaN');
  if (!Number.isFinite(longueur) || longueur <= 0) return null;
  if (longueur > ENVOI_MAX_OCTETS + CORPS_MAX) return 'trop_gros';
  let donnees: FormData;
  try { donnees = await req.formData(); } catch { return null; }
  const champs: Record<string, string> = {};
  const fichiers: FichierRecu[] = [];
  let texte = 0;
  for (const [k, v] of donnees.entries()) {
    if (typeof v === 'string') {
      // un champ « fichier » laissé vide peut arriver comme un texte vide : ignoré (un texte NON vide sous ce nom : refusé)
      if (k.startsWith(PREFIXE_CHAMP_PIECE)) { if (v === '') continue; return null; }
      if (Object.hasOwn(champs, k)) return null;
      texte += k.length + v.length;
      if (texte > CORPS_MAX) return null;
      champs[k] = v;
      continue;
    }
    if (!k.startsWith(PREFIXE_CHAMP_PIECE)) return null;
    if (v.size === 0 && (v.name ?? '') === '') continue;
    fichiers.push({ cle: k.slice(PREFIXE_CHAMP_PIECE.length), nom: v.name ?? '', taille: v.size, octets: new Uint8Array(await v.arrayBuffer()) });
  }
  return { champs, fichiers };
}

const chemin = (jeton: string, arret = false): string => `/complement/${jeton}${arret ? '/arret' : ''}`;

function formulaire(jeton: string, l: LecturePublique, csrf: string, extra: { saisie?: { valeurs: Record<string, string>; erreurs: Record<string, string> }; commentaire?: string; alerte?: string;
  pieces?: boolean } = {}): Response {
  return html(pageFormulaire({ ...l, champs: l.champs, action: chemin(jeton), actionArret: chemin(jeton, true), csrf, ...extra }), 200);
}
/** Les pièces jointes sont-elles en service ? (jamais d'exception : sinon, la page d'avant) */
const avecPieces = async (deps: DepsPage): Promise<boolean> => (deps.piecesDisponibles === undefined ? false : await deps.piecesDisponibles().catch(() => false));

export async function afficher(req: Request, jeton: string, deps: DepsPage = DEPS_PAR_DEFAUT): Promise<Response> {
  const debut = deps.maintenant();
  try {
    const empreinte = empreinteDe(jeton);
    if (empreinte === null) { await deps.journaliser(null, 'ouverture', 'invalide', ipDe(req), agentDe(req)); return auPlusTot(debut, deps, neutre()); }
    const l = await deps.lire(empreinte, 'ouverture', ipDe(req), agentDe(req));
    if (l === null) return auPlusTot(debut, deps, neutre());
    return auPlusTot(debut, deps, formulaire(jeton, l, signerCsrf(empreinte, deps.maintenant()), { pieces: await avecPieces(deps) }));
  } catch (e) {
    console.error('[complement] page publique (affichage)', (e as Error)?.message);
    return auPlusTot(debut, deps, neutre());
  }
}

export async function envoyer(req: Request, jeton: string, deps: DepsPage = DEPS_PAR_DEFAUT): Promise<Response> {
  const debut = deps.maintenant();
  const ip = ipDe(req);
  const agent = agentDe(req);
  try {
    const empreinte = empreinteDe(jeton);
    if (empreinte === null) { await deps.journaliser(null, 'envoi', 'invalide', ip, agent); return auPlusTot(debut, deps, neutre()); }
    if (!origineAdmise(req)) { await deps.journaliser(empreinte, 'envoi', 'refus_csrf', ip, agent); return auPlusTot(debut, deps, neutre()); }
    const pieces = await avecPieces(deps);
    const envoi = await lireEnvoi(req, { fichiers: pieces });
    if (envoi === null) { await deps.journaliser(empreinte, 'envoi', 'refus_forme', ip, agent); return auPlusTot(debut, deps, neutre()); }
    const l = await deps.lire(empreinte, 'lecture_envoi', ip, agent);
    if (l === null) return auPlusTot(debut, deps, neutre());
    // 🔴 (Arno, 14/12/2026) des fichiers trop lourds pour l'envoi entier : rien n'est lu, le formulaire revient avec la raison (les saisies sont à refaire)
    if (envoi === 'trop_gros') {
      await deps.journaliser(empreinte, 'envoi', 'refus_taille', ip, agent);
      return auPlusTot(debut, deps, formulaire(jeton, l, signerCsrf(empreinte, deps.maintenant()), { pieces,
        alerte: 'Les fichiers joints dépassent 100 Mo pour un seul envoi : rien n’a été envoyé. Joignez-en moins à la fois (20 Mo au plus par fichier), puis renvoyez.' }));
    }
    const { csrf, site_web: piege, commentaire: commentaireBrut, ...champs } = envoi.champs;
    const commentaire = validerCommentaire(commentaireBrut);
    const nouveauCsrf = signerCsrf(empreinte, deps.maintenant());
    if (!verifierCsrf(empreinte, csrf, deps.maintenant())) {
      await deps.journaliser(empreinte, 'envoi', 'refus_csrf', ip, agent);
      return auPlusTot(debut, deps, formulaire(jeton, l, nouveauCsrf, { saisie: { valeurs: champs, erreurs: {} }, commentaire: typeof commentaireBrut === 'string' ? commentaireBrut.slice(0, 4000) : '',
        pieces, alerte: 'Cette page était ouverte depuis trop longtemps. Vérifiez vos informations, puis cliquez à nouveau sur « Envoyer mes informations ».' }));
    }
    if ((piege ?? '') !== '') { await deps.journaliser(empreinte, 'envoi', 'refus_robot', ip, agent); return auPlusTot(debut, deps, html(pageMerci(), 200)); }
    // 🔴🔴 (Arno, 05/12/2026) une adresse n'est acceptée que CHOISIE dans les suggestions : sa signature (posée par le relais) doit être la nôtre
    const erreursAdresse: Record<string, string> = {};
    for (const c of l.champs) {
      if (descripteur(c)?.type !== 'adresse') continue;
      const a = { voie: champs[`${c}_voie`] ?? '', codePostal: champs[`${c}_codePostal`] ?? '', commune: champs[`${c}_commune`] ?? '' };
      if (a.voie.trim() === '' && a.codePostal.trim() === '' && a.commune.trim() === '') continue;
      if (!verifierAdresse(empreinte, a, champs[`${c}_signature`])) erreursAdresse[c] = MOTIF_ADRESSE_NON_CHOISIE;
    }
    if (Object.keys(erreursAdresse).length > 0) {
      await deps.journaliser(empreinte, 'envoi', 'refus_valeur', ip, agent);
      const valeurs = Object.fromEntries(Object.entries(champs).filter(([k]) => !/_(voie|codePostal|commune|signature)$/.test(k)).map(([k, x]) => [k, x.slice(0, 300)]));
      return auPlusTot(debut, deps, formulaire(jeton, l, nouveauCsrf, { saisie: { valeurs, erreurs: erreursAdresse }, commentaire: typeof commentaireBrut === 'string' ? commentaireBrut.slice(0, 4000) : '',
        pieces, alerte: 'Certaines informations ne sont pas valides : corrigez-les (en rouge), puis renvoyez.' }));
    }
    const v = validerReponse(l.champs, champs, deps.aujourdhui());
    if (!v.ok && v.raison === 'champ') { await deps.journaliser(empreinte, 'envoi', 'refus_champ', ip, agent); return auPlusTot(debut, deps, neutre()); }
    const renvoyer = (erreurs: Record<string, string>, alerte: string): Response => formulaire(jeton, l, nouveauCsrf, {
      saisie: { valeurs: Object.fromEntries(Object.entries(champs).map(([k, x]) => [k, x.slice(0, 300)])), erreurs },
      commentaire: typeof commentaireBrut === 'string' ? commentaireBrut.slice(0, 4000) : '', pieces, alerte });
    if (!v.ok || !commentaire.ok) {
      await deps.journaliser(empreinte, 'envoi', !v.ok && v.raison === 'taille' ? 'refus_taille' : !commentaire.ok ? 'refus_taille' : 'refus_valeur', ip, agent);
      return auPlusTot(debut, deps, renvoyer(v.ok ? {} : v.erreurs,
        !commentaire.ok ? 'Le commentaire est trop long (4 000 caractères au plus).' : 'Certaines informations ne sont pas valides : corrigez-les (en rouge), puis renvoyez.'));
    }
    // 🔴🔴 (Arno, 14/12/2026, (A)) le bloc du décompte rempli : son DOCUMENT est obligatoire (contrôlé même quand aucun fichier n'est joint)
    const sansDocument = documentDecompteManquant(l.champs, v.valeurs, envoi.fichiers);
    if (sansDocument !== null) {
      await deps.journaliser(empreinte, 'envoi', 'refus_valeur', ip, agent);
      return auPlusTot(debut, deps, renvoyer(sansDocument, 'Le décompte de charges est obligatoire quand son bloc est rempli : joignez-le (en rouge), ou laissez tout le bloc vide, puis renvoyez.'));
    }
    // 🔴🔴 (Arno, 14/12/2026) LES PIÈCES JOINTES : contrôlées avec leur information, AVANT tout dépôt ; un fichier pour une information non demandée (ou qui
    //    n'en accepte pas) : la page neutre, comme un champ inconnu ; un fichier refusé : le formulaire revient, la raison en rouge sous son champ
    let controlees: PieceControlee[] = [];
    if (envoi.fichiers.length > 0) {
      if (!pieces || deps.stocker === undefined || deps.deposerAvecPieces === undefined) {
        await deps.journaliser(empreinte, 'envoi', 'refus_forme', ip, agent);
        return auPlusTot(debut, deps, renvoyer({}, 'Les fichiers ne peuvent pas être reçus pour le moment : renvoyez vos informations sans fichier.'));
      }
      const c = controlerPieces(l.champs, envoi.fichiers, v.valeurs);
      if (!c.ok && c.intrus) { await deps.journaliser(empreinte, 'envoi', 'refus_champ', ip, agent); return auPlusTot(debut, deps, neutre()); }
      if (!c.ok) { await deps.journaliser(empreinte, 'envoi', 'refus_valeur', ip, agent); return auPlusTot(debut, deps, renvoyer(c.erreurs, c.alerte)); }
      controlees = c.pieces;
    }
    if (Object.keys(v.valeurs).length === 0 && commentaire.texte === null) {
      return auPlusTot(debut, deps, formulaire(jeton, l, nouveauCsrf, { pieces, alerte: 'Aucune information n’a été saisie : remplissez au moins une rubrique, puis renvoyez.' }));
    }
    if (controlees.length === 0) {
      const r = await deps.deposer(empreinte, 'reponse', v.valeurs, commentaire.texte, ip, agent);
      if (r !== 'ok') return auPlusTot(debut, deps, neutre());
    } else {
      // les fichiers sur le STOCKAGE d'abord (jamais en base, jamais dans le Drive à la réception), puis la réponse et leurs références ENSEMBLE ; un échec
      // efface ce qui a été posé (rien d'orphelin)
      const deposees: PieceDeposee[] = [];
      const effacer = async (): Promise<void> => { for (const x of deposees) await deps.effacer?.(x.cle_stockage).catch(() => undefined); };
      for (const p of controlees) {
        const s = await deps.stocker!(p.octets, p.type).catch((e: unknown) => ({ depose: false as const, motif: (e as Error)?.message ?? 'stockage indisponible' }));
        if (!s.depose) {
          await effacer();
          console.error('[complement] dépôt d’une pièce sur le stockage', s.motif);
          return auPlusTot(debut, deps, renvoyer({}, 'Vos fichiers n’ont pas pu être reçus (incident de notre côté) : rien n’a été envoyé. Réessayez dans un instant, ou renvoyez sans fichier.'));
        }
        deposees.push({ cle: p.cle, nom: p.nom, type: p.type, taille: p.taille, empreinte: s.empreinte, cle_stockage: s.cle });
      }
      const r = await deps.deposerAvecPieces!(empreinte, v.valeurs, commentaire.texte, deposees, ip, agent).catch(() => 'invalide' as const);
      if (r !== 'ok') { await effacer(); return auPlusTot(debut, deps, neutre()); }
    }
    void deps.apresDepot();
    return auPlusTot(debut, deps, html(pageMerci(), 200));
  } catch (e) {
    console.error('[complement] page publique (envoi)', (e as Error)?.message);
    return auPlusTot(debut, deps, neutre());
  }
}

export async function afficherArret(req: Request, jeton: string, deps: DepsPage = DEPS_PAR_DEFAUT): Promise<Response> {
  const debut = deps.maintenant();
  try {
    const empreinte = empreinteDe(jeton);
    if (empreinte === null) { await deps.journaliser(null, 'arret', 'invalide', ipDe(req), agentDe(req)); return auPlusTot(debut, deps, neutre()); }
    const l = await deps.lire(empreinte, 'lecture_arret', ipDe(req), agentDe(req));
    if (l === null) return auPlusTot(debut, deps, neutre());
    // 🔴🔴 (Arno, 05/12/2026) ce qui manque ENCORE (les intitulés seulement) ; l'adresse du bien et la salutation, rien d'autre de notre base
    const cles = deps.manquants === undefined ? [] : (await deps.manquants(empreinte).catch(() => null)) ?? [];
    return auPlusTot(debut, deps, html(pageArret({ action: chemin(jeton, true), csrf: signerCsrf(empreinte, deps.maintenant()), lienSaisie: chemin(jeton),
      manquants: cles.filter((c) => descripteur(c) !== undefined).map((c) => libelleComplet(c)), salutation: { prenom: l.prenom, nom: l.nom, civilite: l.civilite ?? null },
      adresse: l.adresse }), 200));
  } catch (e) {
    console.error('[complement] page publique (arrêt)', (e as Error)?.message);
    return auPlusTot(debut, deps, neutre());
  }
}

export async function arreter(req: Request, jeton: string, deps: DepsPage = DEPS_PAR_DEFAUT): Promise<Response> {
  const debut = deps.maintenant();
  const ip = ipDe(req);
  const agent = agentDe(req);
  try {
    const empreinte = empreinteDe(jeton);
    if (empreinte === null) { await deps.journaliser(null, 'arret', 'invalide', ip, agent); return auPlusTot(debut, deps, neutre()); }
    if (!origineAdmise(req)) { await deps.journaliser(empreinte, 'arret', 'refus_csrf', ip, agent); return auPlusTot(debut, deps, neutre()); }
    const corps = await lireFormulaire(req);
    if (corps === null || Object.keys(corps).some((k) => k !== 'csrf')) { await deps.journaliser(empreinte, 'arret', 'refus_forme', ip, agent); return auPlusTot(debut, deps, neutre()); }
    if (!verifierCsrf(empreinte, corps.csrf, deps.maintenant())) {
      await deps.journaliser(empreinte, 'arret', 'refus_csrf', ip, agent);
      return afficherArret(req, jeton, deps);
    }
    const r = await deps.deposer(empreinte, 'arret', {}, null, ip, agent);
    if (r !== 'ok') return auPlusTot(debut, deps, neutre());
    void deps.apresDepot();
    return auPlusTot(debut, deps, html(pageArretFait({ lienSaisie: chemin(jeton) }), 200));
  } catch (e) {
    console.error('[complement] page publique (arrêt)', (e as Error)?.message);
    return auPlusTot(debut, deps, neutre());
  }
}

/* ══ 🔴🔴 LE RELAIS D'ADRESSE DE LA PAGE PUBLIQUE (Arno, 05/12/2026) — GET /complement/<jeton>/adresse?q=… ════════════════════════════════════════
 * Les suggestions viennent UNIQUEMENT de la Base Adresse Nationale, interrogée par NOTRE serveur (le navigateur n'appelle aucun domaine tiers).
 * Il exige un jeton valide et ouvert (vérifié par le rôle dédié, comme la page), dont la demande porte une rubrique d'adresse ; il est limité en débit
 * (par jeton et par IP : ici, et dans la base) et en longueur de saisie (3 à 120 caractères) ; il ne rend que les champs d'adresse nécessaires, chacun
 * SIGNÉ (le serveur refuse ensuite toute adresse qui n'en porte pas la signature). Il n'interroge JAMAIS nos tables métier.
 */
export const MOTIF_ADRESSE_NON_CHOISIE = 'Choisissez l’adresse dans la liste proposée (ou laissez cette rubrique vide et indiquez-la dans le champ Commentaires).';
export const RELAIS_PAR_MINUTE = 30;
const fenetresRelais = new Map<string, number[]>();
/** La limite du relais en mémoire : 30 requêtes par minute et par clé (jeton, IP). Vrai : trop. */
export function relaisTrop(cle: string, maintenant: number): boolean {
  const l = (fenetresRelais.get(cle) ?? []).filter((t) => t > maintenant - 60_000);
  l.push(maintenant);
  fenetresRelais.set(cle, l);
  if (fenetresRelais.size > 5000) fenetresRelais.clear();
  return l.length > RELAIS_PAR_MINUTE;
}
const chercherBanServeur = async (q: string): Promise<AdresseOfficielle[]> => {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 4000);
  try {
    const r = await fetch(urlRechercheAdresse(q, 7), { signal: c.signal, cache: 'no-store' });
    return r.ok ? adressesDepuisReponse(await r.json()) : [];
  } finally { clearTimeout(t); }
};
const json = (corps: unknown, status: number): Response => new Response(JSON.stringify(corps), { status, headers: {
  'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store, max-age=0', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' } });

export async function suggererAdresses(req: Request, jeton: string, deps: DepsPage = DEPS_PAR_DEFAUT): Promise<Response> {
  const vide = (status: number) => json({ suggestions: [] }, status);
  try {
    const empreinte = empreinteDe(jeton);
    if (empreinte === null) return vide(404);
    const ip = ipDe(req);
    const maintenant = deps.maintenant();
    if (relaisTrop(`j:${empreinte.toString('hex')}`, maintenant) || (!ip.startsWith('partage:') && relaisTrop(`ip:${ip}`, maintenant))) return vide(429);
    const q = (new URL(req.url).searchParams.get('q') ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim();
    if (q.length < 3 || q.length > 120) return vide(400);
    const l = await deps.lire(empreinte, 'lecture_adresse', ip, agentDe(req));
    if (l === null) return vide(404);
    if (!l.champs.some((c) => descripteur(c)?.type === 'adresse')) return vide(404);
    const trouvees = await (deps.chercherBan ?? chercherBanServeur)(q).catch(() => [] as AdresseOfficielle[]);
    const suggestions = trouvees.slice(0, 7).map((a) => {
      const d = adresseDepuisBan({ label: a.libelle, name: a.voie, postcode: a.codePostal, city: a.commune });
      const p = { voie: (d?.voie ?? a.voie).slice(0, 200), codePostal: (d?.codePostal ?? a.codePostal).slice(0, 5), commune: (d?.commune ?? a.commune).slice(0, 100) };
      return { libelle: a.libelle.slice(0, 250), ...p, signature: signerAdresse(empreinte, p) };
    }).filter((x) => /^\d{5}$/.test(x.codePostal) && x.voie !== '' && x.commune !== '');
    return json({ suggestions }, 200);
  } catch (e) {
    console.error('[complement] relais d’adresse', (e as Error)?.message);
    return vide(404);
  }
}
