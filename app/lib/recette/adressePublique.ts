/**
 * ══ 🔴🔴 L'ADRESSE PUBLIQUE DE LA RECETTE : LES LIENS DES MAILS S'OUVRIRONT-ILS HORS DE CE MAC ? (Arno, 14/12/2026, (B)) ══════════════════════════
 *
 * ARNO : « vérifier que le mail envoyé au propriétaire contient bien un lien valide pour qu'il puisse rentrer ses informations, car à chaque fois que je
 * clique dessus j'arrive sur une page d'erreur. »
 *
 * En recette, les liens des mails partent de l'ADRESSE PUBLIQUE (le tunnel `RECETTE_URL_PUBLIQUE`, posé en `GESTION_URL_APPLICATION` par
 * `npm run recette`) ; tunnel arrêté ou remplacé : chaque lien mène à une page d'erreur (ni la nôtre, ni celle du site). L'adresse est SONDÉE au
 * démarrage du serveur, puis chaque minute (une lecture GET d'un fichier public, jamais d'écriture) ; injoignable : le TERMINAL et le BANDEAU RECETTE
 * le disent. Sans adresse publique : les liens sont ceux de ce Mac (http://localhost:3000), le bandeau le dit aussi. Hors recette : rien.
 * La mémoire est celle du PROCESSUS (`globalThis`) : le démarrage la remplit, le bandeau la lit sans jamais attendre le réseau.
 */
import { adresseApplication, URL_LOCALE } from '../gestion/adresseApplication';
import { etatRecette } from './modeEtat';

export const MOT_ADRESSE_INJOIGNABLE = 'Adresse publique injoignable : les liens des mails ne s’ouvriront pas hors de ce Mac';
export const MOT_SANS_ADRESSE_PUBLIQUE = 'Aucune adresse publique : les liens des mails ne s’ouvrent que sur ce Mac';
/** Le fichier sondé : public, servi sans compilation (une page ferait compiler le serveur de développement, et la sonde attendrait). */
export const CHEMIN_SONDE = '/logo-rond.png';

export interface EtatAdressePublique {
  etat: 'joignable' | 'injoignable' | 'absente' | 'inconnu';
  adresse: string | null;
  motif: string | null;
  /** la dernière sonde (ms depuis l'époque) ; `null` : aucune */
  le: number | null;
}

/** L'adresse publique des liens des mails de recette (le tunnel admis en recette) ; `null` : aucune (liens de ce Mac) ou hors recette. PUR. */
export function adressePubliqueDeRecette(env: Record<string, string | undefined>): string | null {
  if (!etatRecette(env).actif) return null;
  const a = adresseApplication(env);
  return a.locale ? null : a.base;
}

/**
 * LIRE UNE SONDE : injoignable si le réseau échoue (nom inconnu, refus, délai dépassé) ou si Cloudflare dit le tunnel introuvable (530) ; une passerelle en
 * défaut (502 à 504) veut dire que le tunnel ne mène plus à ce Mac — sauf `auDemarrage` (le terminal sonde AVANT que le site n'écoute). PUR.
 */
export function lireSonde(r: { statut: number } | { erreur: string }, o: { auDemarrage?: boolean } = {}): { joignable: boolean; motif: string } {
  if ('erreur' in r) return { joignable: false, motif: r.erreur };
  if (r.statut === 530) return { joignable: false, motif: 'tunnel introuvable (530)' };
  if (!o.auDemarrage && r.statut >= 502 && r.statut <= 504) return { joignable: false, motif: `le tunnel ne mène plus à ce Mac (${r.statut})` };
  return { joignable: true, motif: `répond (${r.statut})` };
}

/** Sonder l'adresse : une lecture GET du fichier public, `delaiMs` au plus. Jamais d'exception. */
export async function sonderAdresse(adresse: string, f: typeof fetch = fetch, delaiMs = 8000): Promise<{ joignable: boolean; motif: string }> {
  try {
    const r = await f(`${adresse}${CHEMIN_SONDE}`, { method: 'GET', redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(delaiMs) });
    return lireSonde({ statut: r.status });
  } catch (e) {
    const x = e as { name?: string; cause?: { code?: string } } | null;
    return lireSonde({ erreur: x?.cause?.code ?? (x?.name === 'TimeoutError' ? 'délai dépassé' : 'erreur réseau') });
  }
}

const CLE = Symbol.for('svav.recette.adressePublique');
interface Memoire { etat: EtatAdressePublique; minuterie: ReturnType<typeof setInterval> | null }
function memoire(): Memoire {
  const g = globalThis as unknown as Record<symbol, Memoire | undefined>;
  g[CLE] ??= { etat: { etat: 'inconnu', adresse: null, motif: null, le: null }, minuterie: null };
  return g[CLE];
}
/** Épreuves seulement : oublier l'état et arrêter la minuterie. */
export function oublierAdressePublique(): void {
  const m = memoire();
  if (m.minuterie !== null) clearInterval(m.minuterie);
  m.minuterie = null;
  m.etat = { etat: 'inconnu', adresse: null, motif: null, le: null };
}

/**
 * LE DERNIER ÉTAT CONNU (le bandeau) : jamais d'attente, jamais de réseau ici. Hors recette : « inconnu » (rien à dire). `demarrer` : la sonde ne tourne
 * pas encore dans CE processus (serveur relancé à chaud, démarrage sans l'instrumentation) → elle démarre en tâche de fond (le prochain affichage la lit).
 */
export function etatAdressePubliqueCourant(env: Record<string, string | undefined> = process.env, o: { demarrer?: boolean } = {}): EtatAdressePublique {
  if (!etatRecette(env).actif) return { etat: 'inconnu', adresse: null, motif: null, le: null };
  const adresse = adressePubliqueDeRecette(env);
  if (adresse === null) return { etat: 'absente', adresse: null, motif: null, le: null };
  if (o.demarrer === true && memoire().minuterie === null) suivreAdressePublique(env, undefined, { premierDelaiMs: 0 });
  const e = memoire().etat;
  return e.adresse === adresse ? e : { etat: 'inconnu', adresse, motif: null, le: null };
}

/**
 * AU DÉMARRAGE DE LA RECETTE : la première sonde (après `premierDelaiMs`, le temps que le site écoute), puis une par minute ; le passage à « injoignable »
 * est dit dans le terminal (et le retour aussi). Sans adresse publique : une ligne, une fois. Une seule minuterie par processus.
 */
export function suivreAdressePublique(env: Record<string, string | undefined>, dire: (m: string) => void = (m) => console.warn(m),
  o: { f?: typeof fetch; premierDelaiMs?: number; periodeMs?: number } = {}): void {
  if (!etatRecette(env).actif) return;
  const m = memoire();
  const adresse = adressePubliqueDeRecette(env);
  if (adresse === null) {
    m.etat = { etat: 'absente', adresse: null, motif: null, le: null };
    dire(`[RECETTE] ${MOT_SANS_ADRESSE_PUBLIQUE} (${URL_LOCALE}).`);
    return;
  }
  if (m.minuterie !== null) return;
  const sonder = async (): Promise<void> => {
    const r = await sonderAdresse(adresse, o.f ?? fetch);
    const avant = m.etat.adresse === adresse ? m.etat.etat : 'inconnu';
    m.etat = { etat: r.joignable ? 'joignable' : 'injoignable', adresse, motif: r.motif, le: Date.now() };
    if (!r.joignable && avant !== 'injoignable') {
      dire(`\x1b[41m\x1b[37m ${MOT_ADRESSE_INJOIGNABLE} \x1b[0m (${adresse} — ${r.motif}) : relancez le tunnel, puis la recette avec sa nouvelle adresse.`);
    } else if (r.joignable && avant === 'injoignable') dire(`[RECETTE] Adresse publique de nouveau joignable : ${adresse}.`);
  };
  const premier = setTimeout(() => { void sonder(); }, o.premierDelaiMs ?? 15_000);
  (premier as { unref?: () => void }).unref?.();
  m.minuterie = setInterval(() => { void sonder(); }, o.periodeMs ?? 60_000);
  (m.minuterie as { unref?: () => void }).unref?.();
}
