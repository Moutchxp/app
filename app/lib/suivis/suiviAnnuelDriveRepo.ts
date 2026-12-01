import { query } from '../db/client';
import { dossierDuBail, DEPS_PAR_DEFAUT, type DepsBrancheBail } from '../location/brancheBailDriveRepo';
import { deposerCopieDansDossier, niveauxSousDossier, teteDrive, type IssueDossier } from '../location/driveEntretienRepo';
import { config, ligneDuSuivi } from './suiviAnnuelRepo';
import type { CleSuiviAnnuel } from './modelesSuivis';

/**
 * ══ 🔴🔴 LES SUIVIS ANNUELS — LE DRIVE (Arno, 01/12/2026, 21h28). IMPUR (base + Drive). Séparé de `suiviAnnuelRepo` : le dépôt Drive est « server-only »,
 * et les commandes (le jeu de démonstration) lisent `suiviAnnuelRepo` sans jamais l'atteindre (le garde `serverOnly.guard`).
 */
// ── LE DRIVE ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Le dossier Drive de l'échéance, dans l'arborescence validée du 19/10/2026 — retrouvé par sa CLÉ, créé une fois s'il manque (les deux garde-fous) :
 *   · Assurance locataire : « 6 Locataires › Bail … › 5 Assurances › Assurance habitation › {année} » (clés `{bail}:5`, `{bail}:5:s`, `y:{…}:{année}`).
 */
export async function dossierDriveSuivi(c: CleSuiviAnnuel, o: { lotId: number; echeanceId: number; annee: number; auteur: string; creer?: boolean }, deps: DepsBrancheBail = DEPS_PAR_DEFAUT): Promise<IssueDossier> {
  const x = await ligneDuSuivi(c, o.lotId, o.echeanceId);
  if (x === undefined) return { ok: false, motif: 'Cette ligne n’est plus suivie.' };
  const chemin = config(c).cheminDrive({ sorte: c, nom: null }, o.annee);
  if (c === 'assurance_locataire') {
    if (x.source.bailId === null) return { ok: false, motif: 'Le bail de ce locataire n’est pas connu : son dossier Drive ne peut pas être trouvé.' };
    const n7 = await dossierDuBail(x.source.bailId);
    if (n7 === null) return { ok: false, motif: 'Le dossier Drive du bail n’existe pas encore : créez-le depuis la fiche du locataire (« Créer le dossier »). Rien n’est créé ici.' };
    const tete = await teteDrive(n7.driveId);
    if (tete === undefined) return { ok: false, motif: 'Le dossier du bail n’est pas enregistré dans l’arborescence : rien n’est créé.' };
    const n8 = `${tete.cle}:5`; const n9 = `${n8}:s`;
    return niveauxSousDossier({ departId: n7.driveId, tete, bailId: x.source.bailId, chemin, auteur: o.auteur, creer: o.creer, niveaux: [
      { cle: n8, sorte: 'piece_bail', niveau: 8, nom: '5 Assurances', annee: null },
      { cle: n9, sorte: 'sous_piece_bail', niveau: 9, nom: 'Assurance habitation', annee: null },
      { cle: `y:${n9}:${o.annee}`, sorte: 'annee', niveau: 10, nom: String(o.annee), annee: o.annee }] }, deps);
  }
  // 🔴 (22h52) PNO, taxe foncière : « 1 Propriétaire › PNO | Taxe foncière › {année} » sous le dossier du BIEN (N5 `b:{bien}`), arborescence du 19/10
  const { rows: n5 } = await query<{ drive_id: string }>('SELECT drive_id FROM gestion_drive_noeud WHERE cle = $1 ORDER BY id LIMIT 1', [`b:${o.lotId}`]);
  if (n5[0] === undefined) return { ok: false, motif: 'Le dossier Drive de ce bien n’est pas dans l’arborescence : rien n’est créé.' };
  const tete = await teteDrive(n5[0].drive_id);
  if (tete === undefined) return { ok: false, motif: 'Le dossier du bien n’est pas enregistré dans l’arborescence : rien n’est créé.' };
  const n6 = `r:${o.lotId}:1`; const n7 = `pr:${o.lotId}:${c === 'assurance_pno' ? 0 : 1}`;
  return niveauxSousDossier({ departId: n5[0].drive_id, tete, bailId: null, chemin, auteur: o.auteur, creer: o.creer, niveaux: [
    { cle: n6, sorte: 'rubrique', niveau: 6, nom: '1 Propriétaire', annee: null },
    { cle: n7, sorte: 'sous_rubrique', niveau: 7, nom: c === 'assurance_pno' ? 'PNO' : 'Taxe foncière', annee: null },
    { cle: `y:${n7}:${o.annee}`, sorte: 'annee', niveau: 8, nom: String(o.annee), annee: o.annee }] }, deps);
}

/** « Justificatif reçu » — déposer aussi le document dans son dossier Drive : APRÈS l'enregistrement, jamais à sa place. */
export async function deposerJustificatifSuiviDrive(c: CleSuiviAnnuel, o: { lotId: number; echeanceId: number; annee: number; auteur: { id: number | null; libelle: string };
  pieceId?: number | null; fichier?: { nom: string; typeMime: string | null; octets: Buffer } | null }, deps: DepsBrancheBail = DEPS_PAR_DEFAUT) {
  const d = await dossierDriveSuivi(c, { lotId: o.lotId, echeanceId: o.echeanceId, annee: o.annee, auteur: o.auteur.libelle }, deps)
    .catch((e: unknown) => ({ ok: false as const, motif: (e as Error)?.message ?? 'Drive indisponible.' }));
  if (!d.ok) return [{ entretienId: o.echeanceId, chemin: null, etat: 'echec' as const, motif: d.motif }];
  const i = await deposerCopieDansDossier({ ...d, pieceId: o.pieceId, fichier: o.fichier, auteur: o.auteur }, deps);
  return i === null ? [] : [{ entretienId: o.echeanceId, ...i }];
}
