import { query } from '../db/client';
import { chaineParents } from '../gestion/drive';
import { porteLeNomProtege } from '../gestion/driveGardeFou';
import { creerDossierEtiquete, DEPS_PAR_DEFAUT, dossierDuBail, enfants, jetonOk, refusDeCreer, type DepsBrancheBail } from './brancheBailDriveRepo';
import { cheminDossierEntretien, clesDossierEntretien, lienDossierDrive, NOM_N8_ENTRETIEN, nomDossierEntretien, refusCheminScannes } from './driveEntretien';
import type { SorteEntretien } from './entretien';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS — LE DOSSIER DRIVE D'UN ENTRETIEN, DANS LE BAIL DU LOCATAIRE (décision d'Arno, 01/12/2026, option 1). IMPUR (base + Drive). ═══
 * « Le bouton « Drive » de la ligne ouvre le dossier existant du bail dans l'arborescence validée le 19/10 : « 6 Locataires › Bail JJ/MM/AAAA – NOMS ›
 * 6 Entretien › {entretien concerné} › {année en cours} ». Le dossier de l'année est créé une seule fois s'il manque, et le sous-dossier de l'entretien aussi
 * s'il s'agit d'un « Autre entretien ». »
 *   · le BAIL : celui de l'occupation en cours du locataire dans ce bien ; son N7 : `dossierDuBail` (le dossier créé par « Nouveau locataire », ou celui de
 *     l'arborescence d'origine) — absent : refus, rien n'est créé (le dossier du bail se crée depuis sa fiche) ;
 *   · chaque niveau manquant (« 6 Entretien », l'entretien, l'année) : retrouvé par sa CLÉ sous son parent (jamais par son nom), sinon créé UNE fois, puis
 *     enregistré dans `gestion_drive_noeud` (`ON CONFLICT DO NOTHING`) ;
 *   · 🔴 DEUX GARDE-FOUS avant chaque création, et avant tout dépôt : la règle commune (`refusDeCreer`, « Documents clients scannés » à toute profondeur)
 *     ET le garde-fou supplémentaire de ce lot (`refusCheminScannes` sur la chaîne complète des parents) ; un nom protégé est refusé (`porteLeNomProtege`) ;
 *   · rien n'est supprimé, déplacé, renommé ni partagé. En RECETTE, le `fetch` est intercepté : aucune écriture Drive ne part (l'écran le dit).
 */
export type IssueDossier = { ok: true; driveId: string; lien: string; chemin: string; crees: string[] } | { ok: false; motif: string };

async function gardeChemin(deps: DepsBrancheBail, jeton: string, parentId: string): Promise<string | null> {
  const chaine = await chaineParents(jeton, parentId, { fetch: deps.fetch }).catch(() => []);
  return refusCheminScannes(chaine);
}

/** Le dossier « 6 Entretien › {entretien} › {année} » du bail du locataire ; créé niveau par niveau s'il manque (`creer`). */
export async function dossierEntretien(o: { lotId: number; locataireId: number; entretienId: number; annee: number; auteur: string; creer?: boolean },
  deps: DepsBrancheBail = DEPS_PAR_DEFAUT): Promise<IssueDossier> {
  const { rows: e } = await query<{ sorte: SorteEntretien; nom: string | null }>(
    'SELECT sorte, nom FROM gestion_lot_entretien WHERE id = $1 AND lot_id = $2 AND retire_le IS NULL', [o.entretienId, o.lotId]);
  if (e[0] === undefined) return { ok: false, motif: 'Cet entretien n’est plus en cours sur ce bien.' };
  const ent = e[0];
  const { rows: b } = await query<{ bail: string | null }>(
    `SELECT o.bail_id::text AS bail FROM gestion_annuaire_occupation o
      WHERE o.lot_id = $1 AND o.locataire_id = $2 AND o.sortie IS NULL AND o.absent_le IS NULL ORDER BY o.entree DESC NULLS LAST, o.id DESC LIMIT 1`, [o.lotId, o.locataireId]);
  const bailId = b[0]?.bail == null ? null : Number(b[0].bail);
  if (bailId === null) return { ok: false, motif: 'Le bail de ce locataire n’est pas connu : son dossier Drive ne peut pas être trouvé.' };
  const n7 = await dossierDuBail(bailId);
  if (n7 === null) return { ok: false, motif: 'Le dossier Drive du bail n’existe pas encore : créez-le depuis la fiche du locataire (« Créer le dossier »). Rien n’est créé ici.' };
  const tete = await teteDrive(n7.driveId);
  if (tete === undefined) return { ok: false, motif: 'Le dossier du bail n’est pas enregistré dans l’arborescence : rien n’est créé.' };
  const cles = clesDossierEntretien(tete.cle, ent, o.annee);
  const niveaux = [
    { cle: cles.n8, sorte: 'piece_bail', niveau: 8, nom: NOM_N8_ENTRETIEN, annee: null as number | null },
    { cle: cles.n9, sorte: 'sous_piece_bail', niveau: 9, nom: nomDossierEntretien(ent), annee: null as number | null },
    { cle: cles.n10, sorte: 'annee', niveau: 10, nom: String(o.annee), annee: o.annee as number | null },
  ];
  return niveauxSousDossier({ departId: n7.driveId, tete, bailId, niveaux, chemin: cheminDossierEntretien(ent, o.annee), auteur: o.auteur, creer: o.creer }, deps);
}

/** Un niveau à retrouver (par sa CLÉ) ou à créer sous le précédent. */
export interface NiveauDrive { cle: string; sorte: string; niveau: number; nom: string; annee: number | null }
/** Le nœud de départ, tel qu'enregistré dans l'arborescence (`gestion_drive_noeud`) : ses attributs sont repris par les niveaux créés. */
export interface TeteDrive { cle: string; branche: string | null; proprietaire_id: string | null; lot_id: string | null; bail_entree: string | null; arbre: string }
/** Le nœud enregistré d'un dossier Drive connu (le N7 d'un bail, le N5 d'un bien), ou `undefined`. LECTURE SEULE. */
export async function teteDrive(driveId: string): Promise<TeteDrive | undefined> {
  const { rows } = await query<TeteDrive>(`SELECT cle, branche, proprietaire_id::text, lot_id::text, bail_entree::text, arbre FROM gestion_drive_noeud WHERE drive_id = $1 ORDER BY id LIMIT 1`, [driveId]);
  return rows[0];
}

/**
 * 🔴🔴 (Arno, 01/12/2026, 21h28 — le moteur commun des suivis) LES NIVEAUX SOUS UN DOSSIER CONNU : chacun retrouvé par sa CLÉ (jamais par son nom), sinon
 * créé UNE fois sous le précédent, avec les deux garde-fous avant chaque création, puis enregistré (`ON CONFLICT DO NOTHING`). Les Entretiens (sous le bail)
 * et les suivis annuels (sous le bail, sous le bien) passent tous par ici.
 */
export async function niveauxSousDossier(o: { departId: string; tete: TeteDrive; bailId: number | null; niveaux: readonly NiveauDrive[]; chemin: string; auteur: string; creer?: boolean },
  deps: DepsBrancheBail = DEPS_PAR_DEFAUT): Promise<IssueDossier> {
  const { tete, niveaux, chemin } = o;
  const derniere = niveaux[niveaux.length - 1].cle;
  const { rows: ex } = await query<{ cle: string; drive_id: string }>('SELECT cle, drive_id FROM gestion_drive_noeud WHERE cle = ANY($1::text[])', [niveaux.map((n) => n.cle)]);
  const idDe = new Map(ex.map((x) => [x.cle, x.drive_id]));
  if (idDe.has(derniere)) return { ok: true, driveId: idDe.get(derniere)!, lien: lienDossierDrive(idDe.get(derniere)!), chemin, crees: [] };
  if (o.creer === false) return { ok: false, motif: `Le dossier « ${chemin} » n’existe pas encore.` };
  const jeton = await jetonOk(deps);
  if (typeof jeton !== 'string') return { ok: false, motif: jeton.motif };
  const crees: string[] = [];
  let parentId = o.departId;
  for (const n of niveaux) {
    const connu = idDe.get(n.cle);
    if (connu !== undefined) { parentId = connu; continue; }
    // 🔴 LES DEUX GARDE-FOUS, AVANT LA CRÉATION
    const g = await gardeChemin(deps, jeton, parentId);
    if (g !== null) return { ok: false, motif: g };
    const r = await refusDeCreer(deps, jeton, parentId);
    if (r !== null) return { ok: false, motif: r };
    if (porteLeNomProtege(n.nom)) return { ok: false, motif: `Nom refusé : « ${n.nom} ».` };
    // idempotence côté Drive : un dossier portant déjà cette clé sous ce parent est repris, jamais doublé
    const deja = await enfants(deps, jeton, parentId);
    if (deja === null) return { ok: false, motif: `Le dossier parent de « ${n.nom} » n’a pas pu être lu sur le Drive.` };
    const trouve = deja.find((d) => d.cle === n.cle);
    const cree = trouve !== undefined ? { id: trouve.id } : await creerDossierEtiquete(deps, jeton, { parentId, nom: n.nom, cle: n.cle });
    if ('motif' in cree) return { ok: false, motif: cree.motif };
    await query(
      `INSERT INTO gestion_drive_noeud (cle, sorte, niveau, drive_id, parent_drive_id, branche, proprietaire_id, lot_id, nom_a_la_creation, annee, bail_entree, enregistre_par, bail_id, arbre)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::date, $12, $13, $14) ON CONFLICT (cle) DO NOTHING`,
      [n.cle, n.sorte, n.niveau, cree.id, parentId, tete.branche, tete.proprietaire_id, tete.lot_id, n.nom, n.annee, tete.bail_entree, o.auteur, o.bailId, tete.arbre]);
    if (trouve === undefined) crees.push(n.nom);
    idDe.set(n.cle, cree.id);
    parentId = cree.id;
  }
  return { ok: true, driveId: parentId, lien: lienDossierDrive(parentId), chemin, crees };
}

/** 🔴 Le dernier contrôle avant un DÉPÔT dans le dossier : le garde-fou supplémentaire sur la chaîne complète de la cible. */
export async function refusDepotEntretien(dossierId: string, deps: DepsBrancheBail = DEPS_PAR_DEFAUT): Promise<string | null> {
  const jeton = await jetonOk(deps);
  if (typeof jeton !== 'string') return jeton.motif;
  const g = await gardeChemin(deps, jeton, dossierId);
  return g ?? refusDeCreer(deps, jeton, dossierId);
}

export interface IssueDepotEntretien { entretienId: number; chemin: string | null; etat: 'depose' | 'deja' | 'echec'; motif?: string; lien?: string | null }

/**
 * 🔴🔴 « JUSTIFICATIF REÇU » — DÉPOSER AUSSI LE DOCUMENT DANS LE DRIVE DU BAIL (décision d'Arno, 01/12/2026) : pour chaque entretien réalisé, le dossier
 * « 6 Entretien › {entretien} › {année en cours} » (créé une fois s'il manque), les deux garde-fous, puis une COPIE — la pièce d'un mail par la porte de la
 * boîte (`deposerPieces` : doublon reconnu, « déjà là »), un fichier téléversé par le même transport. APRÈS l'enregistrement du justificatif, jamais dans sa
 * transaction : un Drive en échec ne défait rien (le document reste rattaché au bien dans l'application), l'écran dit ce qui s'est passé. Une issue par
 * entretien.
 */
export async function deposerJustificatifDrive(o: { lotId: number; locataireId: number; entretienIds: readonly number[]; annee: number;
  auteur: { id: number | null; libelle: string }; pieceId?: number | null; fichier?: { nom: string; typeMime: string | null; octets: Buffer } | null },
deps: DepsBrancheBail = DEPS_PAR_DEFAUT): Promise<IssueDepotEntretien[]> {
  const out: IssueDepotEntretien[] = [];
  for (const entretienId of o.entretienIds) {
    const d = await dossierEntretien({ lotId: o.lotId, locataireId: o.locataireId, entretienId, annee: o.annee, auteur: o.auteur.libelle }, deps)
      .catch((e: unknown) => ({ ok: false as const, motif: (e as Error)?.message ?? 'Drive indisponible.' }));
    if (!d.ok) { out.push({ entretienId, chemin: null, etat: 'echec', motif: d.motif }); continue; }
    const i = await deposerCopieDansDossier({ ...d, pieceId: o.pieceId, fichier: o.fichier, auteur: o.auteur }, deps);
    if (i !== null) out.push({ entretienId, ...i });
  }
  return out;
}

/**
 * 🔴🔴 (Arno, 01/12/2026, 21h28 — le moteur commun des suivis) UNE COPIE DÉPOSÉE DANS UN DOSSIER TROUVÉ : le garde-fou supplémentaire sur la chaîne complète,
 * la règle commune, puis la pièce d'un mail (porte de la boîte, doublon reconnu) ou le fichier téléversé. `null` : rien à déposer.
 */
export async function deposerCopieDansDossier(o: { driveId: string; chemin: string; pieceId?: number | null; fichier?: { nom: string; typeMime: string | null; octets: Buffer } | null;
  auteur: { id: number | null; libelle: string } }, deps: DepsBrancheBail = DEPS_PAR_DEFAUT): Promise<Omit<IssueDepotEntretien, 'entretienId'> | null> {
  const { depsReellesDepot } = await import('../gestion/depotDriveReel');
  const { deposerPieces } = await import('../gestion/depotDrive');
  const refus = await refusDepotEntretien(o.driveId, deps).catch(() => 'Le Drive n’a pas répondu : par précaution, rien n’est déposé.');
  if (refus !== null) return { chemin: o.chemin, etat: 'echec', motif: refus };
  const jeton = await jetonOk(deps);
  if (typeof jeton !== 'string') return { chemin: o.chemin, etat: 'echec', motif: jeton.motif };
  try {
    if (o.pieceId != null) {
      const [i] = await deposerPieces(depsReellesDepot(), jeton, [o.pieceId], o.driveId, { id: o.auteur.id, libelle: o.auteur.libelle });
      return i.etat === 'echec' ? { chemin: o.chemin, etat: 'echec', motif: i.motif } : { chemin: o.chemin, etat: i.etat, lien: i.lien };
    }
    if (o.fichier != null) {
      const r = await depsReellesDepot().deposer(jeton, { nom: o.fichier.nom, typeMime: o.fichier.typeMime, octets: new Uint8Array(o.fichier.octets), dossierId: o.driveId });
      return r.ok ? { chemin: o.chemin, etat: 'depose', lien: r.valeur.webViewLink } : { chemin: o.chemin, etat: 'echec', motif: r.motif };
    }
    return null;
  } catch (e) {
    return { chemin: o.chemin, etat: 'echec', motif: (e as Error)?.message ?? 'dépôt impossible' };
  }
}
