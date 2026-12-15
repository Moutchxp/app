/**
 * ══ 🔴🔴 LE BIEN, IDENTIFIÉ PRÉCISÉMENT — LA LECTURE (Arno, 15/12/2026, après-midi) ══════════════════════════════════════════════════════════════════════════
 * La fiche du bien (type saisi ou importé, étage, lot, porte), ses annexes rattachées et non détachées (la règle de la fiche : `gestion_lot_annexe`,
 * `annexe_detachee_le`), ses locataires EN PLACE AUJOURD'HUI (la règle de la vacance, `occupationEnPlace` : entrée passée ou vide, sortie à venir ou vide,
 * occupation non retirée), nommés « NOM Prénom » (`nomComplet`, la forme de l'annuaire) ; composés par `identificationBien.ts` : seulement ce qui est connu.
 * LECTURE SEULE, jamais d'exception (rien de connu, ou un doute : `null`). Le texte se garde aussi sur la demande quand le lien part (567) : la page du
 * propriétaire le montre.
 */
import { query, type RequeteTx } from '../../db/client';
import { nomComplet } from '../../gestion/annuaire';
import { familleDuLotOuImport } from '../bienComplet';
import { colonneExisteMemo } from '../sondeLocation';
import { identificationBien, type AnnexeAIdentifier } from './identificationBien';

type Q = RequeteTx | typeof query;
const texte = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
/** « aujourd'hui » à Paris (la date des occupations) */
const AUJOURDHUI_PARIS = `(now() AT TIME ZONE 'Europe/Paris')::date`;

/** Le bien identifié, d'après son numéro ; inconnu, ou rien de connu : `null`. */
export async function identificationDuBien(lotId: number): Promise<string | null> {
  try {
    const { rows: l } = await query<Record<string, unknown>>(`SELECT categorie, nature, type_bien, type_logement, type_local, parking_type, etage, porte,
        num_lot_copro::text AS num_lot_copro FROM gestion_annuaire_lot WHERE id = $1`, [lotId]);
    const r = l[0];
    if (r === undefined) return null;
    const famille = familleDuLotOuImport({ categorie: texte(r.categorie), nature: texte(r.nature), typeBien: texte(r.type_bien) });
    const avecAnnexes = await colonneExisteMemo('gestion_lot_annexe', 'annexe_id');
    const avecDetache = await colonneExisteMemo('gestion_annuaire_lot', 'annexe_detachee_le');
    const annexes: AnnexeAIdentifier[] = !avecAnnexes ? [] : (await query<Record<string, unknown>>(
      `SELECT af.categorie, af.nature, af.type_bien, af.parking_type, af.num_lot_copro::text AS num_lot_copro
         FROM gestion_lot_annexe ax JOIN gestion_annuaire_lot af ON af.id = ax.annexe_id
        WHERE ax.parent_id = $1${avecDetache ? ' AND af.annexe_detachee_le IS NULL' : ''} ORDER BY ax.id`, [lotId])).rows
      // la catégorie SAISIE seulement ; sans elle, la nature importée telle quelle (jamais le « logement » par défaut d'une déduction)
      .map((a) => ({ categorie: texte(a.categorie), parkingType: texte(a.parking_type), numLotCopro: texte(a.num_lot_copro), nature: texte(a.nature), typeBien: texte(a.type_bien) }));
    const avecAbsent = await colonneExisteMemo('gestion_annuaire_occupation', 'absent_le');
    const { rows: occ } = await query<{ nom: string | null; prenom: string | null }>(`SELECT nullif(btrim(lc.nom), '') AS nom, nullif(btrim(lc.prenom), '') AS prenom
        FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire lc ON lc.id = o.locataire_id
       WHERE o.lot_id = $1 AND (o.entree IS NULL OR o.entree <= ${AUJOURDHUI_PARIS}) AND (o.sortie IS NULL OR o.sortie > ${AUJOURDHUI_PARIS})
         ${avecAbsent ? 'AND o.absent_le IS NULL' : ''}
       ORDER BY lc.nom_normalise, lc.id`, [lotId]);
    const locataires = occ.map((x) => (x.nom === null ? (x.prenom ?? '') : nomComplet(x.nom, x.prenom))).filter((x) => x !== '');
    return identificationBien({ famille, typeLogement: texte(r.type_logement), typeLocal: texte(r.type_local), parkingType: texte(r.parking_type),
      nature: texte(r.nature), typeBien: texte(r.type_bien), etage: texte(r.etage), numLotCopro: texte(r.num_lot_copro), porte: texte(r.porte), annexes, locataires });
  } catch (e) {
    console.error('[complement] identification du bien', (e as Error)?.message);
    return null;
  }
}

/** Garde le bien identifié sur la demande (dans la transaction du lien) ; sans la 567 : rien. */
export async function noterBienPublic(q: Q, demandeId: number, bien: string | null): Promise<void> {
  if (!(await colonneExisteMemo('location_complement_demande', 'public_bien'))) return;
  await q('UPDATE location_complement_demande SET public_bien = $2 WHERE id = $1', [demandeId, bien === null ? null : bien.slice(0, 1000)]);
}
