/**
 * ══ 🔴🔴 (Arno, 17/12/2026) UN ENVOI QUI N'A PAS ABOUTI — CE QUE L'ÉCRAN RETIENT ET CE QU'IL SIGNALE. MODULE PUR, sans aucun import ═════════════
 *
 * « Après 10 min sans succès : message clair, brouillon conservé, alerte à l'administrateur. Si l'onglet est fermé pendant l'attente, le
 * brouillon reste marqué « envoi non abouti » en tête de la boîte. »
 *
 * LE PROBLÈME À RÉSOUDRE : quand le serveur ne répond pas, l'écran ne peut rien lui dire. Il retient donc l'envoi en attente DANS LE NAVIGATEUR
 * (`localStorage`, clé `CLE_STOCKAGE_ENVOIS_EN_ATTENTE`) dès la première coupure, et le signale au serveur dès qu'il le peut : à la limite des
 * 10 minutes, à la fermeture de la fenêtre ou de l'onglet (`sendBeacon`), et au prochain chargement de la boîte si le signal n'est pas parti
 * (`RepriseEnvoisNonAboutis`). Le serveur marque alors le brouillon (migration 572) et prévient l'administrateur — une fois.
 *
 * ⚠️ CE MODULE EST CHARGÉ PAR LE NAVIGATEUR (le composeur, la boîte) ET PAR LE SERVEUR (la route) : il n'importe rien, et surtout rien qui
 * touche à la base (`clientBoundary.guard.test.ts`).
 */

export const CLE_STOCKAGE_ENVOIS_EN_ATTENTE = 'svv.gestion.envoisEnAttente';
export const CHEMIN_SIGNALER_NON_ABOUTI = '/api/admin/gestion/envois/non-abouti';
/** Au-delà, les entrées les plus anciennes sont oubliées : un navigateur n'a jamais vingt envois en attente à la fois. */
export const ENVOIS_EN_ATTENTE_MAX = 20;

export type MotifNonAbouti = 'limite' | 'onglet_ferme';
export const MOTIFS_NON_ABOUTI: readonly MotifNonAbouti[] = ['limite', 'onglet_ferme'];

/** Ce que le navigateur garde d'un envoi qui attend le serveur. */
export interface EnvoiEnAttente {
  /** La clé d'idempotence de la demande d'envoi — la même à chaque tentative. */
  cle: string;
  brouillonId: number | null;
  /** L'instant du premier échec, ISO. */
  depuis: string;
  essais: number;
  objet: string | null;
  /** Posé quand l'écran a su pourquoi l'envoi n'aboutirait pas (la limite, la fermeture) ; absent tant que la reprise court. */
  motif?: MotifNonAbouti;
}

/** Le strict nécessaire d'un `Storage` : de quoi éprouver sans navigateur. */
export interface StockageMinimal {
  getItem(cle: string): string | null;
  setItem(cle: string, valeur: string): void;
  removeItem(cle: string): void;
}

function entreeRecue(brut: unknown): EnvoiEnAttente | null {
  if (typeof brut !== 'object' || brut === null) return null;
  const e = brut as Record<string, unknown>;
  if (typeof e.cle !== 'string' || e.cle.trim() === '') return null;
  const brouillonId = typeof e.brouillonId === 'number' && Number.isInteger(e.brouillonId) && e.brouillonId > 0 ? e.brouillonId : null;
  const depuis = typeof e.depuis === 'string' && !Number.isNaN(Date.parse(e.depuis)) ? e.depuis : new Date(0).toISOString();
  const essais = typeof e.essais === 'number' && Number.isInteger(e.essais) && e.essais >= 0 ? e.essais : 0;
  const objet = typeof e.objet === 'string' ? e.objet.slice(0, 500) : null;
  const motif = e.motif === 'limite' || e.motif === 'onglet_ferme' ? e.motif : undefined;
  return { cle: e.cle, brouillonId, depuis, essais, objet, ...(motif ? { motif } : {}) };
}

/** Les envois en attente retenus par ce navigateur. Un stockage absent, vide ou abîmé rend une liste vide : jamais une exception. PUR. */
export function lireEnvoisEnAttente(stockage: StockageMinimal | null | undefined): EnvoiEnAttente[] {
  try {
    const brut = stockage?.getItem(CLE_STOCKAGE_ENVOIS_EN_ATTENTE);
    if (!brut) return [];
    const liste = JSON.parse(brut) as unknown;
    if (!Array.isArray(liste)) return [];
    const vues = new Set<string>();
    const out: EnvoiEnAttente[] = [];
    for (const x of liste) {
      const e = entreeRecue(x);
      if (e === null || vues.has(e.cle)) continue;
      vues.add(e.cle); out.push(e);
    }
    return out;
  } catch { return []; }
}

function ecrire(stockage: StockageMinimal, liste: EnvoiEnAttente[]): void {
  try {
    if (liste.length === 0) { stockage.removeItem(CLE_STOCKAGE_ENVOIS_EN_ATTENTE); return; }
    stockage.setItem(CLE_STOCKAGE_ENVOIS_EN_ATTENTE, JSON.stringify(liste.slice(-ENVOIS_EN_ATTENTE_MAX)));
  } catch { /* stockage plein ou refusé : l'écran garde l'envoi en mémoire, le signal partira par la requête de fin */ }
}

/** Retient (ou met à jour, par sa clé) un envoi en attente. PUR hormis l'écriture dans le stockage donné. */
export function noterEnvoiEnAttente(stockage: StockageMinimal | null | undefined, e: EnvoiEnAttente): void {
  if (!stockage) return;
  const autres = lireEnvoisEnAttente(stockage).filter((x) => x.cle !== e.cle);
  ecrire(stockage, [...autres, e]);
}

/** Oublie un envoi en attente (parti, arrêté, ou signalé au serveur). */
export function oublierEnvoiEnAttente(stockage: StockageMinimal | null | undefined, cle: string): void {
  if (!stockage) return;
  const liste = lireEnvoisEnAttente(stockage);
  if (!liste.some((x) => x.cle === cle)) return;
  ecrire(stockage, liste.filter((x) => x.cle !== cle));
}

/** Les mots d'un motif, pour la liste des brouillons, le composeur et l'alerte. PUR. */
export function motifNonAboutiLisible(motif: string | null | undefined): string {
  if (motif === 'limite') return 'le serveur n’a pas répondu pendant 10 minutes';
  if (motif === 'onglet_ferme') return 'la fenêtre a été fermée pendant l’attente du serveur';
  return 'l’envoi n’a pas abouti';
}

/** Ce que l'écran envoie au serveur quand un envoi n'aboutit pas (le corps de `CHEMIN_SIGNALER_NON_ABOUTI`). */
export interface SignalNonAbouti {
  cle: string;
  brouillonId: number | null;
  motif: MotifNonAbouti;
  essais: number;
  /** ISO, ou `null` si l'écran ne l'a pas. */
  depuis: string | null;
  objet: string | null;
  /** Pour un envoi sans brouillon (la fenêtre « Faire restitution » du 20 %) : à qui le mail devait partir, en mots (jamais une adresse). */
  libelle: string | null;
}

/** Le corps d'une requête de signalement, relu STRICTEMENT : tout ce qui n'a pas la forme attendue rend `null`. PUR. */
export function signalNonAboutiRecu(brut: unknown): SignalNonAbouti | null {
  if (typeof brut !== 'object' || brut === null) return null;
  const s = brut as Record<string, unknown>;
  if (typeof s.cle !== 'string' || s.cle.trim().length < 8 || s.cle.length > 100) return null;
  if (s.motif !== 'limite' && s.motif !== 'onglet_ferme') return null;
  const brouillonId = s.brouillonId === null || s.brouillonId === undefined ? null
    : (typeof s.brouillonId === 'number' && Number.isInteger(s.brouillonId) && s.brouillonId > 0 ? s.brouillonId : Number.NaN);
  if (Number.isNaN(brouillonId)) return null;
  const essais = typeof s.essais === 'number' && Number.isInteger(s.essais) && s.essais >= 0 && s.essais <= 10_000 ? s.essais : 0;
  const depuis = typeof s.depuis === 'string' && !Number.isNaN(Date.parse(s.depuis)) ? s.depuis : null;
  const objet = typeof s.objet === 'string' && s.objet.trim() !== '' ? s.objet.trim().slice(0, 500) : null;
  const libelle = typeof s.libelle === 'string' && s.libelle.trim() !== '' ? s.libelle.trim().slice(0, 200) : null;
  return { cle: s.cle.trim(), brouillonId, motif: s.motif, essais, depuis, objet, libelle };
}
