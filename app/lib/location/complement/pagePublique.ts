/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — LA PAGE PUBLIQUE /complement/<jeton> (Arno, 05/12/2026 ; docs/COMPLEMENT_PROPRIETAIRE.md § 5) ══════════════
 *
 * Route HORS /admin, sans session : le jeton est la seule autorisation. La base n'est atteinte QUE par le rôle dédié (`publicRepo.ts`).
 *   · GET  /complement/<jeton>         → le formulaire (blocs demandés VIDES), ou la page neutre ;
 *   · POST /complement/<jeton>         → contrôles (forme, taille, origine, CSRF, piège, liste blanche des champs, types), dépôt, merci ;
 *   · GET  /complement/<jeton>/arret   → « Ne plus recevoir ces rappels ? » ; POST → l'arrêt déposé.
 * Tout jeton invalide, expiré, fermé, inconnu ou modifié, toute limite atteinte : LA MÊME page neutre, le même code HTTP (404), la même
 * durée minimale — sans indice sur la cause. Chaque ouverture, chaque envoi et chaque refus sont journalisés (date, IP, agent, résultat).
 */
import { sujetVisiteur } from '../../cadence/ip';
import { validerCommentaire, validerReponse } from './catalogue';
import { empreinteDe, signerCsrf, verifierCsrf } from './jeton';
import { deposerPublic, journaliserPublic, lirePublic, type LecturePublique } from './publicRepo';
import { entetesPublics, pageArret, pageArretFait, pageFormulaire, pageMerci, pageNeutre } from './rendu';

/** La durée minimale de TOUTE réponse (formulaire, neutre, merci) : aucune cause ne se distingue par son temps. */
export const DUREE_MINIMALE_MS = 450;
/** La taille maximale d'un corps de requête (un formulaire complet tient en quelques kilo-octets). */
export const CORPS_MAX = 32 * 1024;

export interface DepsPage {
  lire: typeof lirePublic;
  deposer: typeof deposerPublic;
  journaliser: typeof journaliserPublic;
  /** Après un dépôt réussi : le code INTERNE traite la réponse (recopiage, classement, mails). Jamais bloquant pour la page. */
  apresDepot: () => Promise<void>;
  maintenant: () => number;
  attendre: (ms: number) => Promise<void>;
  aujourdhui: () => string;
}

const aujourdhuiParis = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
export const DEPS_PAR_DEFAUT: DepsPage = {
  lire: lirePublic, deposer: deposerPublic, journaliser: journaliserPublic,
  // Le traitement INTERNE (recopiage, classement, mails ; connexion normale) — la page publique n'en dépend pas pour répondre ; un échec est
  // repris par la passe suivante de la minuterie.
  apresDepot: async () => {
    const m = await import('./traitementRepo').catch(() => null);
    await m?.traiterReponsesEnAttente().catch((e: unknown) => console.error('[complement] traitement après dépôt', (e as Error)?.message));
  },
  maintenant: () => Date.now(), attendre: (ms) => new Promise((r) => setTimeout(r, ms)), aujourdhui: aujourdhuiParis,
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

const chemin = (jeton: string, arret = false): string => `/complement/${jeton}${arret ? '/arret' : ''}`;

function formulaire(jeton: string, l: LecturePublique, csrf: string, extra: { saisie?: { valeurs: Record<string, string>; erreurs: Record<string, string> }; commentaire?: string; alerte?: string } = {}): Response {
  return html(pageFormulaire({ ...l, champs: l.champs, action: chemin(jeton), actionArret: chemin(jeton, true), csrf, ...extra }), 200);
}

export async function afficher(req: Request, jeton: string, deps: DepsPage = DEPS_PAR_DEFAUT): Promise<Response> {
  const debut = deps.maintenant();
  try {
    const empreinte = empreinteDe(jeton);
    if (empreinte === null) { await deps.journaliser(null, 'ouverture', 'invalide', ipDe(req), agentDe(req)); return auPlusTot(debut, deps, neutre()); }
    const l = await deps.lire(empreinte, 'ouverture', ipDe(req), agentDe(req));
    if (l === null) return auPlusTot(debut, deps, neutre());
    return auPlusTot(debut, deps, formulaire(jeton, l, signerCsrf(empreinte, deps.maintenant())));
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
    const corps = await lireFormulaire(req);
    if (corps === null) { await deps.journaliser(empreinte, 'envoi', 'refus_forme', ip, agent); return auPlusTot(debut, deps, neutre()); }
    const l = await deps.lire(empreinte, 'lecture_envoi', ip, agent);
    if (l === null) return auPlusTot(debut, deps, neutre());
    const { csrf, site_web: piege, commentaire: commentaireBrut, ...champs } = corps;
    const commentaire = validerCommentaire(commentaireBrut);
    const nouveauCsrf = signerCsrf(empreinte, deps.maintenant());
    if (!verifierCsrf(empreinte, csrf, deps.maintenant())) {
      await deps.journaliser(empreinte, 'envoi', 'refus_csrf', ip, agent);
      return auPlusTot(debut, deps, formulaire(jeton, l, nouveauCsrf, { saisie: { valeurs: champs, erreurs: {} }, commentaire: typeof commentaireBrut === 'string' ? commentaireBrut.slice(0, 4000) : '',
        alerte: 'Cette page était ouverte depuis trop longtemps. Vérifiez vos informations, puis cliquez à nouveau sur « Envoyer mes informations ».' }));
    }
    if ((piege ?? '') !== '') { await deps.journaliser(empreinte, 'envoi', 'refus_robot', ip, agent); return auPlusTot(debut, deps, html(pageMerci(), 200)); }
    const v = validerReponse(l.champs, champs, deps.aujourdhui());
    if (!v.ok && v.raison === 'champ') { await deps.journaliser(empreinte, 'envoi', 'refus_champ', ip, agent); return auPlusTot(debut, deps, neutre()); }
    if (!v.ok || !commentaire.ok) {
      await deps.journaliser(empreinte, 'envoi', !v.ok && v.raison === 'taille' ? 'refus_taille' : !commentaire.ok ? 'refus_taille' : 'refus_valeur', ip, agent);
      const erreurs = v.ok ? {} : v.erreurs;
      const valeurs = Object.fromEntries(Object.entries(champs).map(([k, x]) => [k, x.slice(0, 300)]));
      return auPlusTot(debut, deps, formulaire(jeton, l, nouveauCsrf, { saisie: { valeurs, erreurs }, commentaire: typeof commentaireBrut === 'string' ? commentaireBrut.slice(0, 4000) : '',
        alerte: !commentaire.ok ? 'Le commentaire est trop long (4 000 caractères au plus).' : 'Certaines informations ne sont pas valides : corrigez-les (en rouge), puis renvoyez.' }));
    }
    if (Object.keys(v.valeurs).length === 0 && commentaire.texte === null) {
      return auPlusTot(debut, deps, formulaire(jeton, l, nouveauCsrf, { alerte: 'Aucune information n’a été saisie : remplissez au moins une rubrique, puis renvoyez.' }));
    }
    const r = await deps.deposer(empreinte, 'reponse', v.valeurs, commentaire.texte, ip, agent);
    if (r !== 'ok') return auPlusTot(debut, deps, neutre());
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
    return auPlusTot(debut, deps, html(pageArret({ action: chemin(jeton, true), csrf: signerCsrf(empreinte, deps.maintenant()) }), 200));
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
    return auPlusTot(debut, deps, html(pageArretFait(), 200));
  } catch (e) {
    console.error('[complement] page publique (arrêt)', (e as Error)?.message);
    return auPlusTot(debut, deps, neutre());
  }
}
