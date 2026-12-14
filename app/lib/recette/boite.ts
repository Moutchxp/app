/**
 * ══ MODE RECETTE — LA « BOÎTE DE TEST » (lot RECETTE-MAC) ═════════════════════════════════════════════════════════════
 *
 * Tout ce qui AURAIT eu un effet réel (mail SMTP ou Gmail, écriture Gmail, Agenda, Drive) est noté ici au lieu de partir :
 * une ligne dans le journal du serveur (`[RECETTE] …`) et un fichier JSON dans `.recette/boite/` (hors git), lus par la
 * page /admin/recette. JAMAIS de jeton, d'en-tête d'autorisation ni de mot de passe : seulement le canal, l'adresse
 * appelée (sans paramètres), les destinataires, l'objet et un aperçu du texte.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** 🔴🔴 (Arno, 14/12/2026, (B)) un lien d'un mail de complément : celui du mail, et son pendant sur CE Mac (« Ouvrir en local »). */
export interface LienBoite { original: string; local: string; sorte: 'formulaire' | 'arret' }

export interface EntreeBoite {
  quand: string;
  /** 🔴 (Arno, 14/12/2026, (B)) `complement` : un mail de complément propriétaire, noté avec ses LIENS (simulé ou parti vers l'adresse d'essai) */
  canal: 'smtp' | 'gmail_envoi' | 'gmail_ecriture' | 'agenda' | 'drive' | 'google_lot' | 'complement';
  /** 🔴 `envoye_reel` (15/11/2026) : parti pour de vrai au titre de l'exception `RECETTE_ENVOI_REEL_VERS` (tous les destinataires = l'adresse permise). */
  issue: 'intercepte' | 'simule' | 'refuse' | 'envoye_reel';
  a?: string | null;
  objet?: string | null;
  apercu?: string | null;
  pieces?: string[];
  requete?: string | null; // « POST https://hote/chemin » — sans paramètres ni en-têtes
  /**
   * 🔴 LOT GESTION-INVITATIONS-TACHES — le message ENTIER d'un envoi Gmail intercepté, rangé à côté (`<nom>.eml`, même
   * dossier hors git), pour le relire tel qu'il serait parti (HTML, pièces jointes). Jamais d'en-tête d'autorisation :
   * c'est le message RFC 822 lui-même, pas la requête.
   */
  eml?: string | null;
  /**
   * 🔴🔴 (Arno, 14/12/2026, (B)) « en recette, la boîte de test /admin/recette affiche pour chaque mail de complément, à côté du lien original, un lien
   * « Ouvrir en local » (http://localhost:3000/complement/…) » — ces liens portent le jeton du formulaire : la boîte est locale (hors git), recette seule.
   */
  liens?: LienBoite[];
}

/** Les liens du formulaire de complément d'un texte de mail (et de l'arrêt des rappels), avec leur pendant sur CE Mac. PUR. */
export function liensComplementDuTexte(texte: string, local = 'http://localhost:3000'): LienBoite[] {
  const vus = new Set<string>();
  const r: LienBoite[] = [];
  for (const m of texte.matchAll(/https?:\/\/[^\s"'<>()]+?\/complement\/[A-Za-z0-9_-]+(?:\/arret)?(?![A-Za-z0-9_\/-])/g)) {
    const original = m[0];
    if (vus.has(original)) continue;
    vus.add(original);
    let chemin: string;
    try { chemin = new URL(original).pathname; } catch { continue; }
    r.push({ original, local: `${local}${chemin}`, sorte: chemin.endsWith('/arret') ? 'arret' : 'formulaire' });
  }
  return r;
}

export function dossierBoite(): string {
  return path.join(process.cwd(), '.recette', 'boite');
}

let compteur = 0;

/** Dépose une entrée (fichier + ligne de journal). Ne lève jamais : la boîte ne doit pas casser l'écran testé. */
export function deposerDansBoite(e: Omit<EntreeBoite, 'quand' | 'eml'>, message?: string | null): void {
  const entree: EntreeBoite = { quand: new Date().toISOString(), ...e };
  const resume = [entree.canal, entree.issue, entree.a ? `à ${entree.a}` : null, entree.objet ? `« ${entree.objet} »` : null, entree.requete]
    .filter(Boolean).join(' — ');
  console.info(`[RECETTE] aucun effet réel : ${resume}`);
  try {
    mkdirSync(dossierBoite(), { recursive: true });
    const nom = `${entree.quand.replace(/[:.]/g, '-')}-${process.pid}-${++compteur}.json`;
    if (message) {
      const eml = nom.replace(/\.json$/, '.eml');
      writeFileSync(path.join(dossierBoite(), eml), message);
      entree.eml = eml;
    }
    writeFileSync(path.join(dossierBoite(), nom), JSON.stringify(entree, null, 2));
  } catch (err) {
    console.error('[RECETTE] boîte de test indisponible', (err as Error)?.message);
  }
}

/** Les entrées de la boîte, la plus récente d'abord (au plus `max`). */
export function lireBoite(max = 200): EntreeBoite[] {
  let fichiers: string[] = [];
  try { fichiers = readdirSync(dossierBoite()).filter((f) => f.endsWith('.json')).sort().reverse().slice(0, max); } catch { return []; }
  const entrees: EntreeBoite[] = [];
  for (const f of fichiers) {
    try { entrees.push(JSON.parse(readFileSync(path.join(dossierBoite(), f), 'utf8')) as EntreeBoite); } catch { /* fichier illisible : ignoré */ }
  }
  return entrees;
}

/** « POST https://hote/chemin » — jamais les paramètres (ils peuvent porter un identifiant). PUR. */
export function requeteLisible(url: string, methode: string): string {
  try { const u = new URL(url); return `${methode.toUpperCase()} ${u.origin}${u.pathname}`; } catch { return methode.toUpperCase(); }
}
