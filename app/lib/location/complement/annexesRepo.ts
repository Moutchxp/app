/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — LES ANNEXES DU BIEN (Arno, 05/12/2026 : « s'il manque des informations, quelles qu'elles soient, on doit pouvoir les
 * demander au propriétaire, annexes comprises ») ══════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Une annexe (cave, parking, box, autre) est une fiche à part, rattachée au logement par `gestion_lot_annexe`. Ses rubriques portent l'identifiant de
 * sa fiche (« annexe_4812_parking_etage », `catalogue.ts`). Toute écriture vérifie que l'annexe est bien CELLE DU BIEN de la demande (jamais une autre
 * fiche), et n'écrit que dans un champ VIDE — sauf l'acceptation d'une valeur proposée, qui remplace et le dit dans l'historique du bien.
 */
import { query, type RequeteTx } from '../../db/client';
import { cleAnnexe, lireCleAnnexe, manquesAnnexe, type AdresseSaisie, type CategorieAnnexe, type ChampAnnexe, type ValeurNormalisee } from './catalogue';

export interface AnnexeLue {
  id: number; categorie: string; autreAdresse: boolean; adresse: string | null; codePostal: string | null; commune: string | null;
  etage: string | null; porte: string | null; numLotCopro: string | null; parkingType: string | null; parkingSituation: string | null;
}

type Requete = (sql: string, p: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
const parDefaut: Requete = (sql, p) => query<Record<string, unknown>>(sql, p);

/** Les annexes d'un logement (dans l'ordre de leur création : celui du formulaire). Les annexes sorties du portefeuille n'y sont plus. */
export async function lireAnnexes(lotId: number, q: Requete = parDefaut): Promise<AnnexeLue[]> {
  const { rows } = await q(`SELECT a.id::text AS id, a.categorie, coalesce(a.adresse_autre, false) AS autre, a.adresse, a.code_postal, a.commune, a.etage, a.porte,
      a.num_lot_copro, a.parking_type, a.parking_situation
    FROM gestion_lot_annexe la JOIN gestion_annuaire_lot a ON a.id = la.annexe_id
    WHERE la.parent_id = $1 AND a.sorti_portefeuille_le IS NULL AND a.absent_le IS NULL ORDER BY a.id`, [lotId]);
  const t = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);
  return rows.map((r) => ({ id: Number(r.id), categorie: String(r.categorie ?? ''), autreAdresse: r.autre === true, adresse: t(r.adresse), codePostal: t(r.code_postal),
    commune: t(r.commune), etage: t(r.etage), porte: t(r.porte), numLotCopro: t(r.num_lot_copro), parkingType: t(r.parking_type), parkingSituation: t(r.parking_situation) }));
}

/** Les rubriques d'annexes qui manquent EN BASE pour ce logement. */
export async function manquesAnnexesEnBase(lotId: number, copropriete: boolean | null): Promise<string[]> {
  return (await lireAnnexes(lotId)).flatMap((a) => manquesAnnexe({ repere: a.id, ...a }, copropriete));
}

/**
 * La modale d'un bien PAS ENCORE enregistré désigne ses annexes par leur rang (« annexe_x1_cave_etage ») : à la création de la demande, chacune
 * devient l'identifiant de la fiche créée à ce rang (même catégorie exigée, sinon la rubrique est écartée). Une clé déjà par identifiant est gardée.
 */
export async function traduireClesAnnexes(lotId: number, cles: readonly string[]): Promise<string[]> {
  if (!cles.some((c) => lireCleAnnexe(c)?.repere.startsWith('x'))) return [...cles];
  const annexes = await lireAnnexes(lotId);
  return cles.flatMap((c) => {
    const a = lireCleAnnexe(c);
    if (a === null || !a.repere.startsWith('x')) return [c];
    const cible = annexes[Number(a.repere.slice(1))];
    return cible !== undefined && cible.categorie === a.categorie ? [cleAnnexe(cible.id, a.categorie, a.champ)] : [];
  });
}

const COLONNE: Record<Exclude<ChampAnnexe, 'adresse'>, string> = {
  etage: 'etage', porte: 'porte', numLotCopro: 'num_lot_copro', parkingType: 'parking_type', parkingSituation: 'parking_situation',
};

/** L'annexe de la clé, si elle est bien une annexe de CE logement ; sinon `null` (rien n'est écrit). */
async function annexeDuBien(q: RequeteTx | Requete, lotId: number, cle: string): Promise<{ id: number; categorie: CategorieAnnexe; champ: ChampAnnexe } | null> {
  const a = lireCleAnnexe(cle);
  if (a === null || a.repere.startsWith('x')) return null;
  const { rows } = await (q as Requete)(`SELECT a.categorie FROM gestion_lot_annexe la JOIN gestion_annuaire_lot a ON a.id = la.annexe_id
    WHERE la.parent_id = $1 AND la.annexe_id = $2`, [lotId, Number(a.repere)]);
  if (rows[0] === undefined || rows[0].categorie !== a.categorie) return null;
  return { id: Number(a.repere), categorie: a.categorie, champ: a.champ };
}

/**
 * 🔴🔴 (Arno, 15/12/2026, 23h52) VIDER une rubrique d'annexe (« Modifier » enregistré vide, sur une information donnée par le propriétaire) — jamais son
 * adresse. Rend la valeur d'avant (pour l'historique) et si quelque chose a été vidé.
 */
export async function viderAnnexe(q: RequeteTx, lotId: number, cle: string): Promise<{ vide: boolean; avant: string | null }> {
  const a = await annexeDuBien(q, lotId, cle);
  if (a === null || a.champ === 'adresse') return { vide: false, avant: null };
  const col = COLONNE[a.champ];
  const { rows: av } = await q<{ v: string | null }>(`SELECT ${col}::text AS v FROM gestion_annuaire_lot WHERE id = $1`, [a.id]);
  const { rows } = await q<{ id: string }>(`UPDATE gestion_annuaire_lot SET ${col} = NULL WHERE id = $1 RETURNING id::text`, [a.id]);
  return { vide: rows.length > 0, avant: av[0]?.v ?? null };
}

/**
 * Écrire UNE rubrique d'annexe. `remplacer` faux : seulement si le champ est encore VIDE (la réponse du propriétaire, la saisie de l'agence) ; vrai :
 * l'acceptation d'une valeur proposée. Rend la valeur d'avant (pour l'historique) et si quelque chose a été écrit.
 */
export async function ecrireAnnexe(q: RequeteTx, lotId: number, cle: string, v: ValeurNormalisee, remplacer = false): Promise<{ ecrit: boolean; avant: string | null; annexeId: number | null }> {
  const a = await annexeDuBien(q, lotId, cle);
  if (a === null) return { ecrit: false, avant: null, annexeId: null };
  if (a.champ === 'adresse') {
    if (typeof v !== 'object') return { ecrit: false, avant: null, annexeId: a.id };
    const x = v as AdresseSaisie;
    const { rows: av } = await q<{ adresse: string | null }>(`SELECT nullif(concat_ws(', ', nullif(btrim(adresse), ''), nullif(btrim(concat_ws(' ', code_postal, commune)), '')), '') AS adresse
      FROM gestion_annuaire_lot WHERE id = $1`, [a.id]);
    // une annexe « à une autre adresse » seulement (une annexe à l'adresse du bien la tient de lui)
    const { rows } = await q<{ id: string }>(`UPDATE gestion_annuaire_lot SET adresse = $2, code_postal = $3, commune = $4
      WHERE id = $1 AND adresse_autre IS TRUE${remplacer ? '' : ` AND (adresse IS NULL OR btrim(adresse) = '')`} RETURNING id::text`, [a.id, x.voie, x.codePostal, x.commune]);
    return { ecrit: rows.length > 0, avant: av[0]?.adresse ?? null, annexeId: a.id };
  }
  const col = COLONNE[a.champ];
  const { rows: av } = await q<{ v: string | null }>(`SELECT ${col}::text AS v FROM gestion_annuaire_lot WHERE id = $1`, [a.id]);
  const { rows } = await q<{ id: string }>(`UPDATE gestion_annuaire_lot SET ${col} = $2 WHERE id = $1${remplacer ? '' : ` AND (${col} IS NULL OR btrim(${col}::text) = '')`} RETURNING id::text`,
    [a.id, String(v)]);
  return { ecrit: rows.length > 0, avant: av[0]?.v ?? null, annexeId: a.id };
}
