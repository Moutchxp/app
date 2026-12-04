import { query, withTransaction, type RequeteTx } from '../db/client';
import type { Auteur } from '../gestion/gestes';
import { colonneExisteMemo } from '../location/sondeLocation';
import type { LigneEntretien } from '../location/suiviEntretien';
import { echeancesDuModele, type CleModeleEntretien } from '../location/mailEntretien';
import {
  bibliothequeVide, catalogueDuSuivi, champsDeFusion, clePerso, estClePerso, gabaritDepuisCode, LIBELLES_RESERVE, modeleEnBase, jumelleDe, modelesVivants, NOMS_CATEGORIE, PREMIER_SANS_CHANGEMENT_CATEGORIE, reserveDOrigine, texteDuModele,
  type Bibliotheque, type ChampFusion, type DonneesTexte, type ModeleEnBase, type ReserveModele,
} from './modelesMail';
import { alignerChainesDuSuivi, baseDeModele, cleModeleReglage, menuDuSuivi, pourDuSuivi, type CleSuiviReglable, type ReglagesSuivi } from './reglagesSuivis';
import { changeDeCote, retirerAvantChangementDeCote } from './chainesRelances';
import { ecrireReglagesTx, lireReglagesSuivi, relanceParModeleDisponible } from './reglagesSuivisRepo';
import { DELAI_RELANCE_DEFAUT, MAX_RELANCES_DEFAUT } from './reglagesSuivis';
import { badgesDuModele as badgesSelon, type Badge } from './modeAutomatisation';
import { lireEtatAutomatisation } from './modeAutomatisationRepo';
import { moduleSuiviActif } from './modulesSuivisRepo';

/**
 * ══ 🔴🔴 LES MODÈLES DE MAIL DES SUIVIS (Arno, 03/12/2026 ; 1a, 2a) — LA BASE (migration 542). IMPUR. ══════════════════════════════════════════════════════
 * Sans la 542 : la bibliothèque est vide — tous les modèles sont ceux du code, et rien ne s'enregistre. Chaque geste (création, modification, duplication,
 * suppression, retour au texte d'origine) écrit une VERSION : qui, quand, l'ancienne et la nouvelle (nom, catégorie, objet, corps). Un modèle d'origine
 * n'a de ligne qu'à son premier geste ; sa suppression, comme celle d'un modèle ajouté, est LOGIQUE.
 */
export const modelesDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_suivi_modele', 'reserve');
export const SANS_542 = 'Mise à jour de la base à appliquer (migration 542) : les modèles ne s’enregistrent pas encore (ceux d’origine s’appliquent).';
type Q = RequeteTx | typeof query;
interface Ligne { id: string; cle: string; nom: string; reserve: ReserveModele; origine: 'systeme' | 'perso'; objet: string | null; corps: string | null; supprime: boolean }
const versModele = (r: Ligne): ModeleEnBase => ({ id: Number(r.id), cle: r.cle, nom: r.nom, reserve: r.reserve, origine: r.origine, objet: r.objet, corps: r.corps, supprime: r.supprime === true });

/** La bibliothèque d'un suivi : ses modèles d'origine modifiés ou supprimés, ses modèles ajoutés (supprimés compris, pour l'historique). LECTURE SEULE. */
export async function lireBibliotheque(c: CleSuiviReglable, q: Q = query, o: { verrouiller?: boolean } = {}): Promise<Bibliotheque> {
  if (!(await modelesDisponible())) return bibliothequeVide(c);
  const { rows } = await (q as typeof query)<Ligne>(
    `SELECT id::text, cle, nom, reserve, origine, objet, corps, supprime_le IS NOT NULL AS supprime FROM gestion_suivi_modele WHERE suivi = $1 AND cle IS NOT NULL ORDER BY id${o.verrouiller === true ? ' FOR UPDATE' : ''}`, [c]);
  return { suivi: c, modeles: rows.map(versModele) };
}

// ── LA CARTE : LES MODÈLES, LEURS BADGES, L'APERÇU SUR UN VRAI CAS ────────────────────────────────────────────────────────────────────────────────────
export type { Badge } from './modeAutomatisation';
export interface ModeleDeLaCarte {
  cle: string; nom: string; reserve: ReserveModele; libelleReserve: string; origine: 'systeme' | 'perso'; pour: 'locataire' | 'proprietaire';
  /** un modèle d'origine dont le texte a été modifié */ modifie: boolean;
  /** 🔴🔴 (04/12/2026) la catégorie d'ORIGINE (celle du code ; un modèle ajouté : celle de sa création) */ reserveOrigine: ReserveModele;
  badges: Badge[];
  /** le gabarit modifiable : le texte enregistré, ou celui du code devenu champs de fusion (2a) */ gabarit: { objet: string; corps: string };
  /** l'aperçu sur le cas réel de la recette */ apercu: { objet: string; texte: string } | null;
  versions: { le: string; action: string; par: string; ancienNom: string | null; ancienObjet: string | null; ancienCorps: string | null; ancienneReserve?: ReserveModele | null; nouvelleReserve?: ReserveModele | null }[];
}
/**
 * Les badges d'un modèle : « Premier mail » et « Relance » (un réglage du suivi l'utilise), puis « Envoi auto » / « Envoi manuel » selon les interrupteurs
 * enregistrés (🔴🔴 04/12/2026 : la même fonction que l'écran, `modeAutomatisation`). PUR.
 */
export function badgesDuModele(c: CleSuiviReglable, cle: string, r: Pick<ReglagesSuivi, 'modelePremier' | 'chaines'> & { relancesActives?: boolean }, premierActif = false, suiviActif = true): Badge[] {
  return badgesSelon(c, cle, { premier: premierActif, relances: r.relancesActives === true, modelePremier: r.modelePremier, chaines: r.chaines, suiviActif });
}
/** Les réglages qui utilisent un modèle (pour bloquer sa suppression tant qu'on n'a pas choisi un remplaçant). PUR. */
export function usagesDuModele(c: CleSuiviReglable, cle: string, r: Pick<ReglagesSuivi, 'modelePremier' | 'chaines'>): { premier: boolean; relances: string[] } {
  const meme = (base: string): boolean => cleModeleReglage(c, base, 'locataire') === cle || cleModeleReglage(c, base, 'proprietaire') === cle;
  // 🔴🔴 (04/12/2026) les étapes des chaînes d'escalade qui l'utilisent (« locataire:2 »)
  return { premier: meme(r.modelePremier), relances: r.chaines.flatMap((ch) => ch.etapes.map((e, k) => ({ e, k })).filter((x) => x.k > 0 && (meme(x.e.modele) || (x.e.modeleProprietaire !== undefined && meme(x.e.modeleProprietaire)))).map((x) => `${ch.pour}:${x.k + 1}`)) };
}

/** Le cas réel de l'aperçu : la première ligne du suivi qui a une échéance (sinon une donnée d'exemple). */
async function casReel(c: CleSuiviReglable): Promise<{ libelle: string; ligne: LigneEntretien | null; aujourdhui: string }> {
  const lu = c === 'entretiens'
    ? await (await import('../location/suiviEntretienRepo')).lireSuiviEntretiens({ nonLus: false })
    : await (await import('./suiviAnnuelRepo')).lireSuiviAnnuel(c, { nonLus: false });
  const l = lu.lignes.find((x) => x.sansDestinataire !== true && x.echeances.some((e) => e.dateAnniversaire !== null)) ?? lu.lignes[0] ?? null;
  return { libelle: l === null ? 'aucune ligne dans ce suivi : exemple' : `${l.locataire.nom} — ${l.logement ?? `Bien ${l.lotId}`}`, ligne: l, aujourdhui: lu.aujourdhui };
}
const donneesDuCas = (c: CleSuiviReglable, cle: string, l: LigneEntretien | null, aujourdhui: string, rang = 1): DonneesTexte => {
  const logement = l?.logement ?? '12 rue de l’Exemple, 75000 Paris';
  if (c === 'entretiens') return { logement, aujourdhui, rang, echeances: l === null ? [] : estClePerso(cle) ? [...l.echeances] : echeancesDuModele(cle as CleModeleEntretien, l, aujourdhui) };
  const echeance = l?.echeances[0]?.dateAnniversaire ?? null;
  return { logement, aujourdhui, rang, echeance, ...(c === 'taxe_fonciere' ? { biens: [{ logement }], annee: Number((echeance ?? aujourdhui).slice(0, 4)) } : {}) };
};

/** La carte « Modèles de mail du suivi » : les modèles vivants du suivi, leurs badges, gabarits, aperçus et versions ; les champs de fusion. LECTURE SEULE. */
export async function modelesDeLaCarte(c: CleSuiviReglable): Promise<{ disponible: boolean; modeles: ModeleDeLaCarte[]; champs: ChampFusion[]; cas: string; menu: string[] }> {
  const disponible = await modelesDisponible();
  const biblio = await lireBibliotheque(c);
  const reglages = await lireReglagesSuivi(c);
  // 🔴🔴 (04/12/2026) « Envoi auto » : l'interrupteur ① enregistré (② est dans les réglages)
  const premierActif = await lireEtatAutomatisation(c).then((x) => x.premier).catch(() => false);
  // 🔴🔴 (décision d'Arno, 04/12/2026) suivi « Inactif » : rien ne part — « Envoi manuel » partout
  const suiviActif = await moduleSuiviActif(c);
  const cas = await casReel(c).catch(() => ({ libelle: 'exemple', ligne: null, aujourdhui: new Date().toISOString().slice(0, 10) }));
  const versions = disponible ? (await query<{ cle: string; le: string; action: string; par: string; nom: string | null; objet: string | null; corps: string | null; ar: ReserveModele | null; nr: ReserveModele | null }>(
    `SELECT cle, to_char(pose_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, action, pose_par AS par, ancien_nom AS nom, ancien_objet AS objet, ancien_corps AS corps,
            ancienne_reserve AS ar, nouvelle_reserve AS nr
       FROM gestion_suivi_modele_version WHERE suivi = $1 ORDER BY pose_le DESC, id DESC LIMIT 400`, [c])).rows : [];
  // la catégorie de création des modèles ajoutés (« Revenir au texte d'origine » la rétablit)
  const creations = disponible ? new Map((await query<{ cle: string; reserve: ReserveModele }>(
    `SELECT DISTINCT ON (cle) cle, nouvelle_reserve AS reserve FROM gestion_suivi_modele_version WHERE suivi = $1 AND action IN ('creation', 'duplication') AND nouvelle_reserve IS NOT NULL ORDER BY cle, id`, [c])).rows
    .map((x) => [x.cle, x.reserve])) : new Map<string, ReserveModele>();
  const modeles = modelesVivants(c, biblio).map((m): ModeleDeLaCarte => {
    const enBase = modeleEnBase(biblio, m.cle);
    const gabarit = enBase?.objet != null && enBase.corps != null ? { objet: enBase.objet, corps: enBase.corps } : gabaritDepuisCode(c, m.cle) ?? { objet: '', corps: '' };
    return {
      cle: m.cle, nom: m.libelle, reserve: m.reserve, libelleReserve: LIBELLES_RESERVE[m.reserve], origine: enBase?.origine ?? 'systeme', pour: m.pour,
      modifie: enBase?.origine === 'systeme' && enBase.objet !== null, reserveOrigine: reserveOrigineDe(c, m.cle, m.reserve, creations), badges: badgesDuModele(c, m.cle, reglages, premierActif, suiviActif), gabarit,
      apercu: texteDuModele(c, m.cle, donneesDuCas(c, m.cle, cas.ligne, cas.aujourdhui), biblio),
      versions: versions.filter((v) => v.cle === m.cle).slice(0, 20).map((v) => ({ le: v.le, action: v.action, par: v.par, ancienNom: v.nom, ancienObjet: v.objet, ancienCorps: v.corps, ancienneReserve: v.ar, nouvelleReserve: v.nr })),
    };
  });
  return { disponible, modeles, champs: champsDeFusion(c), cas: cas.libelle, menu: menuDuSuivi(c, biblio) };
}

/** La catégorie d'origine d'un modèle : celle du code (modèle d'origine), celle de sa création (modèle ajouté), sinon l'actuelle. PUR. */
const reserveOrigineDe = (c: CleSuiviReglable, cle: string, actuelle: ReserveModele, creations: ReadonlyMap<string, ReserveModele>): ReserveModele =>
  reserveDOrigine(c, cle) ?? creations.get(cle) ?? actuelle;

// ── LES GESTES ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type IssueModele = { etat: 'ok'; cle: string; /** ce qui n'a pas été fait, et pourquoi */ note?: string } | { etat: 'refus'; motif: string } | { etat: 'sans_schema'; motif: string };
const RESERVES: readonly ReserveModele[] = ['demande', 'rappel', 'urgence', 'appel'];
const texte = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() !== '' && v.length <= max ? v.replace(/\r\n/g, '\n') : null);

/**
 * 🔴🔴 (Arno, 04/12/2026) LA CHAÎNE = LA BIBLIOTHÈQUE : après un changement de catégorie (ou une suppression), la chaîne relue sur la bibliothèque à jour
 * (alignée à la lecture : le modèle entre ou sort) est enregistrée et journalisée si elle a changé. `avant` : les réglages lus AVANT le geste. Dans la transaction.
 */
async function enregistrerChaineAlignee(q: RequeteTx, c: CleSuiviReglable, avant: ReglagesSuivi, auteur: Auteur,
  /** une catégorie changée : un modèle qui change de CÔTÉ du mur est retiré de sa place, puis rajouté à la fin de son nouveau côté */ changement?: { cle: string; de: ReserveModele; vers: ReserveModele }): Promise<void> {
  const relue = await lireReglagesSuivi(c, q);
  const biblio = await lireBibliotheque(c, q);
  let chaines = relue.chaines;
  if (changement !== undefined && changeDeCote(changement.de, changement.vers)) {
    const config = (await (await import('./categoriesSuiviRepo')).lireCategories(c, relue.joursFenetre ?? undefined)).config;
    chaines = alignerChainesDuSuivi(c, avant.chaines.map((ch) => retirerAvantChangementDeCote(ch, changement.cle)), relue, config, biblio);
  }
  await ecrireReglagesTx(q, c, avant, { ...avant, chaines }, auteur, biblio);
}

/** 🔴🔴 (04/12/2026) aux Entretiens, la version jumelle d'un modèle d'origine prend la même catégorie (son texte, lui, ne change pas). Une version. Dans la transaction. */
async function categorieDeLaJumelle(q: RequeteTx, c: CleSuiviReglable, cle: string, reserve: ReserveModele, auteur: Auteur, commentaire: string): Promise<void> {
  const j = jumelleDe(c, cle);
  if (j === undefined) return;
  const t = await ligneOrigine(q, c, j, auteur);
  if (t.supprime || t.reserve === reserve) return;
  await q('UPDATE gestion_suivi_modele SET reserve = $2, modifie_le = now(), modifie_par = $3 WHERE id = $1', [t.id, reserve, auteur.libelle.trim() || 'inconnu']);
  await version(q, { id: t.id, suivi: c, cle: j }, 'modification', { nom: t.nom, reserve: t.reserve, objet: t.objet, corps: t.corps }, { nom: t.nom, reserve, objet: t.objet, corps: t.corps }, auteur,
    `catégorie : ${LIBELLES_RESERVE[t.reserve]} → ${LIBELLES_RESERVE[reserve]} — ${commentaire}`);
}

async function version(q: RequeteTx, m: { id: number; suivi: string; cle: string }, action: string, avant: { nom: string | null; reserve: string | null; objet: string | null; corps: string | null },
  apres: { nom: string | null; reserve: string | null; objet: string | null; corps: string | null }, auteur: Auteur, commentaire: string | null = null): Promise<void> {
  await q(`INSERT INTO gestion_suivi_modele_version (modele_id, suivi, cle, action, ancien_nom, ancienne_reserve, ancien_objet, ancien_corps, nouveau_nom, nouvelle_reserve, nouvel_objet, nouveau_corps,
             commentaire, pose_par_id, pose_par) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [m.id, m.suivi, m.cle, action, avant.nom, avant.reserve, avant.objet, avant.corps, apres.nom, apres.reserve, apres.objet, apres.corps, commentaire, auteur.id, auteur.libelle.trim() || 'inconnu']);
}
/** La ligne d'un modèle d'origine (posée à son premier geste, texte NULL = celui du code). Dans la transaction. */
async function ligneOrigine(q: RequeteTx, c: CleSuiviReglable, cle: string, auteur: Auteur): Promise<ModeleEnBase> {
  const cat = catalogueDuSuivi(c).find((m) => m.cle === cle)!;
  const par = auteur.libelle.trim() || 'inconnu';
  await q(`INSERT INTO gestion_suivi_modele (suivi, cle, origine, pour, nom, reserve, cree_par, modifie_par) VALUES ($1, $2, 'systeme', $3, $4, $5, $6, $6)
           ON CONFLICT (suivi, cle) WHERE cle IS NOT NULL DO NOTHING`, [c, cle, cat.pour, cat.libelle, cat.reserve, par]);
  return modeleEnBase(await lireBibliotheque(c, q, { verrouiller: true }), cle)!;
}

/**
 * ENREGISTRER un modèle : `cle` absente → un modèle AJOUTÉ au suivi (nom, catégorie, destinataire, objet, corps) ; `cle` d'un modèle d'origine → son texte
 * devient un gabarit à champs de fusion (le nom reste ; 🔴🔴 04/12/2026 : sa catégorie se change, sauf celle du premier mail) ; `cle` d'un modèle ajouté → nom, catégorie, objet, corps. Une version.
 */
export async function enregistrerModele(c: CleSuiviReglable, brut: { cle?: unknown; nom?: unknown; reserve?: unknown; pour?: unknown; objet?: unknown; corps?: unknown }, auteur: Auteur,
  action: 'creation' | 'modification' | 'duplication' = brut.cle === undefined || brut.cle === null ? 'creation' : 'modification'): Promise<IssueModele> {
  if (!(await modelesDisponible())) return { etat: 'sans_schema', motif: SANS_542 };
  const objet = texte(brut.objet, 400); const corps = texte(brut.corps, 20000);
  if (objet === null) return { etat: 'refus', motif: 'L’objet du modèle est obligatoire (400 caractères au plus).' };
  if (corps === null) return { etat: 'refus', motif: 'Le corps du modèle est obligatoire.' };
  const par = auteur.libelle.trim() || 'inconnu';
  return withTransaction(async (q) => {
    const biblio = await lireBibliotheque(c, q, { verrouiller: true });
    const cle = typeof brut.cle === 'string' ? brut.cle : null;
    if (cle !== null && !estClePerso(cle)) {
      if (!catalogueDuSuivi(c).some((m) => m.cle === cle) || modeleEnBase(biblio, cle)?.supprime === true) return { etat: 'refus' as const, motif: 'Ce modèle n’existe plus dans ce suivi (la page a changé) : rechargez-la.' };
      // 🔴🔴 (Arno, 04/12/2026) la catégorie d'un modèle d'origine se change (absente ou invalide : inchangée) — jamais celle du premier mail (refusé AVANT
      //    toute écriture : un refus rendu après une écriture serait validé quand même)
      const actuelle = modeleEnBase(biblio, cle)?.reserve ?? reserveDOrigine(c, cle)!;
      const reserve = RESERVES.includes(brut.reserve as ReserveModele) ? (brut.reserve as ReserveModele) : actuelle;
      const reglages = reserve !== actuelle ? await lireReglagesSuivi(c, q, { verrouiller: true }) : null;
      if (reglages !== null && usagesDuModele(c, cle, reglages).premier) return { etat: 'refus' as const, motif: PREMIER_SANS_CHANGEMENT_CATEGORIE };
      const m = await ligneOrigine(q, c, cle, auteur);
      const avant = { nom: m.nom, reserve: m.reserve, ...(m.objet !== null ? { objet: m.objet, corps: m.corps } : (() => { const g = gabaritDepuisCode(c, cle)!; return { objet: g.objet, corps: g.corps }; })()) };
      const texteChange = avant.objet !== objet || avant.corps !== corps;
      if (!texteChange && reserve === m.reserve) return { etat: 'ok' as const, cle };
      // le texte ne devient un gabarit QUE s'il a changé : une catégorie seule changée garde le texte du code (ses variantes)
      await q('UPDATE gestion_suivi_modele SET objet = $2, corps = $3, reserve = $4, modifie_le = now(), modifie_par = $5 WHERE id = $1',
        [m.id, texteChange ? objet : m.objet, texteChange ? corps : m.corps, reserve, par]);
      await version(q, { id: m.id, suivi: c, cle }, 'modification', avant, { nom: m.nom, reserve, objet, corps }, auteur,
        [texteChange && m.objet === null ? 'premier changement : l’ancienne version est le texte d’origine du code, ses variantes devenues des champs de fusion' : null,
          reserve !== m.reserve ? `catégorie : ${LIBELLES_RESERVE[m.reserve]} → ${LIBELLES_RESERVE[reserve]}` : null].filter((x) => x !== null).join(' ; ') || null);
      if (reserve !== m.reserve) await categorieDeLaJumelle(q, c, cle, reserve, auteur, `suit sa version ${cle.startsWith('p_') ? 'propriétaire' : 'locataire'} (un même mail de la suite commune)`);
      if (reglages !== null) await enregistrerChaineAlignee(q, c, reglages, auteur, { cle, de: m.reserve, vers: reserve });
      return { etat: 'ok' as const, cle };
    }
    const nom = texte(brut.nom, 160)?.trim() ?? null;
    if (nom === null) return { etat: 'refus' as const, motif: 'Le nom du modèle est obligatoire (160 caractères au plus).' };
    const reserve = RESERVES.includes(brut.reserve as ReserveModele) ? (brut.reserve as ReserveModele) : null;
    if (reserve === null) return { etat: 'refus' as const, motif: 'Choisissez la catégorie du modèle.' };
    const doublon = (n: string): boolean => [...catalogueDuSuivi(c).filter((m) => modeleEnBase(biblio, m.cle)?.supprime !== true).map((m) => m.libelle),
      ...biblio.modeles.filter((m) => m.origine === 'perso' && !m.supprime && m.cle !== cle).map((m) => m.nom)].some((x) => x.trim().toLowerCase() === n.toLowerCase());
    if (doublon(nom)) return { etat: 'refus' as const, motif: `Un modèle « ${nom} » existe déjà dans ce suivi : choisissez un autre nom.` };
    if (cle !== null) {
      const m = modeleEnBase(biblio, cle);
      if (m === undefined || m.origine !== 'perso' || m.supprime) return { etat: 'refus' as const, motif: 'Ce modèle n’existe plus dans ce suivi (la page a changé) : rechargez-la.' };
      if (m.nom === nom && m.reserve === reserve && m.objet === objet && m.corps === corps) return { etat: 'ok' as const, cle };
      // 🔴🔴 (04/12/2026) le premier mail ne change pas de catégorie ; une catégorie changée fait entrer ou sortir le modèle de la chaîne (enregistrée, journalisée)
      const reglages = reserve !== m.reserve ? await lireReglagesSuivi(c, q, { verrouiller: true }) : null;
      if (reglages !== null && usagesDuModele(c, cle, reglages).premier) return { etat: 'refus' as const, motif: PREMIER_SANS_CHANGEMENT_CATEGORIE };
      await q('UPDATE gestion_suivi_modele SET nom = $2, reserve = $3, objet = $4, corps = $5, modifie_le = now(), modifie_par = $6 WHERE id = $1', [m.id, nom, reserve, objet, corps, par]);
      await version(q, { id: m.id, suivi: c, cle }, 'modification', { nom: m.nom, reserve: m.reserve, objet: m.objet, corps: m.corps }, { nom, reserve, objet, corps }, auteur);
      if (reglages !== null) await enregistrerChaineAlignee(q, c, reglages, auteur, { cle, de: m.reserve, vers: reserve });
      return { etat: 'ok' as const, cle };
    }
    // un modèle AJOUTÉ : 🔴 (Arno, 03/12/2026) son destinataire est OBLIGATOIRE — à choisir pour les Entretiens (les deux), celui du suivi ailleurs
    const pour = brut.pour === 'locataire' || brut.pour === 'proprietaire' ? brut.pour : c === 'entretiens' ? null : pourDuSuivi(c);
    if (pour === null) return { etat: 'refus' as const, motif: 'Choisissez le destinataire du modèle : Locataire ou Propriétaire.' };
    if (c !== 'entretiens' && pour !== pourDuSuivi(c)) return { etat: 'refus' as const, motif: `Ce suivi n’écrit qu’au ${pourDuSuivi(c) === 'locataire' ? 'locataire' : 'propriétaire'}.` };
    const { rows } = await q<{ id: string }>(`INSERT INTO gestion_suivi_modele (suivi, cle, origine, pour, nom, reserve, objet, corps, cree_par, modifie_par)
      VALUES ($1, NULL, 'perso', $2, $3, $4, $5, $6, $7, $7) RETURNING id::text`, [c, pour, nom, reserve, objet, corps, par]);
    const id = Number(rows[0].id);
    const nouvelle = clePerso(id, pour);
    await q('UPDATE gestion_suivi_modele SET cle = $2 WHERE id = $1', [id, nouvelle]);
    // 🔴🔴 (Arno, 03/12/2026, 543) « sa propre ligne dans la carte 2 […] 3 par défaut, lui-même par défaut. Sa relance est désactivée par défaut. »
    if (await relanceParModeleDisponible()) {
      await q(`INSERT INTO gestion_suivi_reglage_relance (suivi, modele, delai_jours, max_relances, modele_relance, actif, modifie_par) VALUES ($1, $2, $3, $4, $2, false, $5)
               ON CONFLICT (suivi, modele) DO NOTHING`, [c, nouvelle, DELAI_RELANCE_DEFAUT, MAX_RELANCES_DEFAUT, par]);
    }
    await version(q, { id, suivi: c, cle: nouvelle }, action, { nom: null, reserve: null, objet: null, corps: null }, { nom, reserve, objet, corps }, auteur);
    return { etat: 'ok' as const, cle: nouvelle };
  });
}

/** DUPLIQUER : une copie modifiable (« Copie de … »), de la même catégorie (1a) et du même destinataire, avec le texte actuel du modèle. */
export async function dupliquerModele(c: CleSuiviReglable, cle: string, auteur: Auteur): Promise<IssueModele> {
  if (!(await modelesDisponible())) return { etat: 'sans_schema', motif: SANS_542 };
  const biblio = await lireBibliotheque(c);
  const m = modelesVivants(c, biblio).find((x) => x.cle === cle);
  if (m === undefined) return { etat: 'refus', motif: 'Ce modèle n’existe plus dans ce suivi (la page a changé) : rechargez-la.' };
  const enBase = modeleEnBase(biblio, cle);
  const g = enBase?.objet != null && enBase.corps != null ? { objet: enBase.objet, corps: enBase.corps } : gabaritDepuisCode(c, cle);
  if (g === null) return { etat: 'refus', motif: 'Ce modèle n’a pas de texte à copier.' };
  const noms = new Set(modelesVivants(c, biblio).map((x) => x.libelle.toLowerCase()));
  let nom = `Copie de ${m.libelle}`; let i = 2;
  while (noms.has(nom.toLowerCase())) { nom = `Copie ${i} de ${m.libelle}`; i += 1; }
  return enregistrerModele(c, { nom: nom.slice(0, 160), reserve: m.reserve, pour: m.pour, objet: g.objet, corps: g.corps }, auteur, 'duplication');
}

/**
 * SUPPRIMER (logiquement) un modèle. Utilisé par un réglage (premier mail, modèle de relance) : REFUSÉ tant qu'un remplaçant n'est pas choisi ; choisi, les
 * réglages passent au remplaçant (journal des réglages) et le modèle est marqué supprimé, dans la même transaction. Il disparaît des listes et des menus,
 * l'historique le nomme toujours.
 */
export async function supprimerModele(c: CleSuiviReglable, cle: string, remplacement: unknown, auteur: Auteur): Promise<IssueModele | { etat: 'remplacement_requis'; motif: string; usages: { premier: boolean; relances: string[] } }> {
  if (!(await modelesDisponible())) return { etat: 'sans_schema', motif: SANS_542 };
  const par = auteur.libelle.trim() || 'inconnu';
  return withTransaction(async (q) => {
    const biblio = await lireBibliotheque(c, q, { verrouiller: true });
    const vivant = modelesVivants(c, biblio).find((x) => x.cle === cle);
    if (vivant === undefined) return { etat: 'refus' as const, motif: 'Ce modèle n’existe plus dans ce suivi (la page a changé) : rechargez-la.' };
    let avant = await lireReglagesSuivi(c, q, { verrouiller: true });
    const usages = usagesDuModele(c, cle, avant);
    // 🔴🔴 (Arno, 04/12/2026) LA CHAÎNE = LA BIBLIOTHÈQUE : seul le PREMIER MAIL exige un remplaçant ; une relance supprimée sort simplement de la chaîne
    //    (l'avant-dernier devient le dernier et reprend les réglages de répétition — plus bas, après la suppression)
    if (usages.premier) {
      const menu = menuDuSuivi(c, biblio).filter((x) => cleModeleReglage(c, x, 'locataire') !== cle && cleModeleReglage(c, x, 'proprietaire') !== cle);
      if (typeof remplacement !== 'string' || !menu.includes(remplacement)) {
        return { etat: 'remplacement_requis' as const, usages,
          motif: 'Ce modèle est utilisé par le premier mail : choisissez un modèle de remplacement. Rien n’est supprimé.' };
      }
      const meme = (base: string): boolean => cleModeleReglage(c, base, 'locataire') === cle || cleModeleReglage(c, base, 'proprietaire') === cle;
      const apres: ReglagesSuivi = { ...avant, modelePremier: remplacement,
        relances: avant.relances.map((x) => (meme(x.modeleRelance) ? { ...x, modeleRelance: remplacement } : x)),
        // la 1re étape de chaque chaîne EST le premier mail : elle passe au remplaçant (qui sort des relances, s'il y était)
        chaines: avant.chaines.map((ch) => ({ ...ch, etapes: ch.etapes.map((e, k) => (k === 0 ? { ...e, modele: remplacement, ...(e.modeleProprietaire !== undefined ? { modeleProprietaire: remplacement } : {}) } : e))
          .filter((e, k) => k === 0 || baseDeModele(e.modele) !== baseDeModele(remplacement)) })) };
      await ecrireReglagesTx(q, c, avant, apres, auteur, biblio);
      avant = apres;
    }
    const m = estClePerso(cle) ? modeleEnBase(biblio, cle)! : await ligneOrigine(q, c, cle, auteur);
    await q('UPDATE gestion_suivi_modele SET supprime_le = now(), supprime_par = $2, modifie_le = now(), modifie_par = $2 WHERE id = $1', [m.id, par]);
    await version(q, { id: m.id, suivi: c, cle }, 'suppression', { nom: m.nom, reserve: m.reserve, objet: m.objet, corps: m.corps }, { nom: m.nom, reserve: m.reserve, objet: m.objet, corps: m.corps }, auteur,
      usages.premier && typeof remplacement === 'string' ? `remplacé dans les réglages par « ${remplacement} »` : null);
    // 🔴🔴 (04/12/2026) la chaîne relue sur la bibliothèque SANS ce modèle (alignée à la lecture) : enregistrée et journalisée si elle a changé
    if (usages.relances.length > 0) await enregistrerChaineAlignee(q, c, avant, auteur);
    return { etat: 'ok' as const, cle };
  });
}

/**
 * REVENIR AU TEXTE D'ORIGINE : un modèle d'origine retrouve le texte du code (et ses variantes) ; un modèle ajouté, le texte de sa création. 🔴🔴 (Arno,
 * 04/12/2026) Et sa catégorie d'origine (celle du code ; celle de la création) — sauf le premier mail, qui garde la sienne tant qu'il l'est (dit dans `note`) ;
 * la chaîne suit (le modèle y entre ou en sort). Une version.
 */
export async function revenirAuTexteOrigine(c: CleSuiviReglable, cle: string, auteur: Auteur): Promise<IssueModele> {
  if (!(await modelesDisponible())) return { etat: 'sans_schema', motif: SANS_542 };
  const par = auteur.libelle.trim() || 'inconnu';
  return withTransaction(async (q) => {
    const m = modeleEnBase(await lireBibliotheque(c, q, { verrouiller: true }), cle);
    if (m === undefined || m.supprime) return { etat: 'refus' as const, motif: 'Ce modèle n’a pas de texte modifié à annuler.' };
    let objet: string | null = null; let corps: string | null = null; let reserveOrigine: ReserveModele = reserveDOrigine(c, cle) ?? m.reserve;
    if (m.origine === 'perso') {
      const { rows } = await q<{ o: string; c: string; r: ReserveModele | null }>(`SELECT nouvel_objet AS o, nouveau_corps AS c, nouvelle_reserve AS r FROM gestion_suivi_modele_version WHERE modele_id = $1 AND action IN ('creation', 'duplication') ORDER BY id LIMIT 1`, [m.id]);
      if (rows[0] === undefined) return { etat: 'refus' as const, motif: 'Le texte de création de ce modèle est introuvable.' };
      objet = rows[0].o; corps = rows[0].c; reserveOrigine = rows[0].r ?? m.reserve;
    }
    const reglages = reserveOrigine !== m.reserve ? await lireReglagesSuivi(c, q, { verrouiller: true }) : null;
    const premier = reglages !== null && usagesDuModele(c, cle, reglages).premier;
    const reserve = premier ? m.reserve : reserveOrigine;
    if (objet === m.objet && corps === m.corps && reserve === m.reserve) {
      return premier ? { etat: 'ok' as const, cle, note: `La catégorie reste « ${NOMS_CATEGORIE[m.reserve]} » : ${PREMIER_SANS_CHANGEMENT_CATEGORIE}` } : { etat: 'ok' as const, cle };
    }
    await q('UPDATE gestion_suivi_modele SET objet = $2, corps = $3, reserve = $4, modifie_le = now(), modifie_par = $5 WHERE id = $1', [m.id, objet, corps, reserve, par]);
    const g = m.origine === 'systeme' ? gabaritDepuisCode(c, cle) : null;
    await version(q, { id: m.id, suivi: c, cle }, 'retour_origine', { nom: m.nom, reserve: m.reserve, objet: m.objet, corps: m.corps },
      { nom: m.nom, reserve, objet: objet ?? g?.objet ?? null, corps: corps ?? g?.corps ?? null }, auteur,
      [m.origine === 'systeme' ? 'retour au texte du code (avec ses variantes)' : 'retour au texte de création',
        reserve !== m.reserve ? `catégorie d’origine rétablie : ${LIBELLES_RESERVE[m.reserve]} → ${LIBELLES_RESERVE[reserve]}` : null,
        premier ? 'catégorie gardée : modèle du premier mail' : null].filter((x) => x !== null).join(' ; '));
    if (reserve !== m.reserve && m.origine === 'systeme') await categorieDeLaJumelle(q, c, cle, reserve, auteur, 'catégorie d’origine rétablie avec sa version jumelle');
    if (reglages !== null && reserve !== m.reserve) await enregistrerChaineAlignee(q, c, reglages, auteur, { cle, de: m.reserve, vers: reserve });
    return premier ? { etat: 'ok' as const, cle, note: `La catégorie reste « ${NOMS_CATEGORIE[m.reserve]} » : ${PREMIER_SANS_CHANGEMENT_CATEGORIE}` } : { etat: 'ok' as const, cle };
  });
}
