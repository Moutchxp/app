import { query } from '../../db/client';
import { contexteAgDuLot, coproprieteDeCle, entreesAg, historiqueAgDisponible, type CoproprieteAg } from '../agCoproprieteRepo';
import { resumeAgCopropriete } from '../agCopropriete';
import { immeubleDeLAg } from '../immeubleAg';
import { jourParis } from '../../temps/paris';
import { sourceAgo, type AgoConnues } from './agoConnues';

/**
 * ══ 🔴🔴 LES AGO CONNUES DE LA COPROPRIÉTÉ D'UN BIEN (Arno, 14/12/2026) — LECTURE SEULE ════════════════════════════════════════════════════════════
 *
 * La même lecture que la « Date de la dernière AG » de la fiche et du calcul des manques (`lireAg`) : l'historique des AG de la COPROPRIÉTÉ (ses
 * entrées, et celles saisies sous l'une de ses adresses), sinon celui de l'immeuble. Une date saisie sur un bien vaut donc pour tous les biens de
 * sa copropriété. `null` : aucun immeuble (un parking nu) ou pas d'historique des AG (475).
 */
export async function agoConnuesDuLot(lotId: number): Promise<AgoConnues | null> {
  if (!(await historiqueAgDisponible())) return null;
  const c = await contexteAgDuLot(lotId);
  return c === null || c.immeuble === null ? null : agoConnues(c.copropriete, c.immeuble, lotId);
}

/** 🔴 (Arno, 14/12/2026) les mêmes pour l'ADRESSE d'un bien à créer (son « Immeuble » sera son adresse). LECTURE SEULE. */
export async function agoConnuesPourAdresse(adresse: string): Promise<AgoConnues | null> {
  if (!(await historiqueAgDisponible())) return null;
  const i = immeubleDeLAg({ immeuble: adresse, parking: false });
  return i === null ? null : agoConnues(await coproprieteDeCle(i.cle), i, null);
}

async function agoConnues(copro: CoproprieteAg | null, immeuble: { cle: string; libelle: string }, lotCourant: number | null): Promise<AgoConnues> {
  const r = resumeAgCopropriete(await entreesAg({ coproprieteId: copro?.id ?? null, cle: immeuble.cle, lotId: null }), jourParis(new Date()));
  let derniere: AgoConnues['derniere'] = null;
  if (r.derniere !== null && r.derniere.date !== null) {
    // le bien où la date a été saisie (son adresse), lu par l'entrée elle-même
    const { rows } = await query<{ lot: string | null; adresse: string | null }>(
      'SELECT h.lot_id::text AS lot, lo.adresse FROM gestion_copropriete_ag h LEFT JOIN gestion_annuaire_lot lo ON lo.id = h.lot_id WHERE h.id = $1', [r.derniere.id]);
    const lot = rows[0]?.lot ?? null;
    derniere = { date: r.derniere.date, source: sourceAgo({ origine: r.derniere.origine, lotId: lot === null ? null : Number(lot), adresse: rows[0]?.adresse ?? null, lotCourant }) };
  }
  return { portee: copro !== null ? 'copropriete' : 'immeuble', libelle: copro?.libelle ?? immeuble.libelle, derniere,
    prochaine: r.prochaine !== null && r.prochaine.date !== null ? { date: r.prochaine.date } : null };
}
