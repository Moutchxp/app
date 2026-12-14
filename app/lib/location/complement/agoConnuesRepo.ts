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

/**
 * 🔴🔴 (15/12/2026) LA FICHE A-T-ELLE OBTENU L'AGO DEPUIS LA DEMANDE ? — la dernière et la prochaine AGO de la fiche (la même lecture que ci-dessus),
 * chacune ENREGISTRÉE STRICTEMENT APRÈS la création de la demande (l'agence l'a obtenue entre-temps : la rubrique est réglée). Une AGO connue AVANT la
 * demande ne la règle pas : elle est redemandée « chaque année » (`resteADemander`). Sans historique des AG ou sans immeuble : rien n'est réglé. LECTURE SEULE.
 */
export async function agoEnregistreesDepuis(lotId: number, demandeId: number): Promise<{ derniere: boolean; prochaine: boolean }> {
  const non = { derniere: false, prochaine: false };
  if (!(await historiqueAgDisponible())) return non;
  const c = await contexteAgDuLot(lotId);
  if (c === null || c.immeuble === null) return non;
  const r = resumeAgCopropriete(await entreesAg({ coproprieteId: c.copropriete?.id ?? null, cle: c.immeuble.cle, lotId: null }), jourParis(new Date()));
  const ids = [r.derniere, r.prochaine].flatMap((e) => (e !== null && e.date !== null ? [e.id] : []));
  if (ids.length === 0) return non;
  const { rows } = await query<{ id: string }>(`SELECT h.id::text FROM gestion_copropriete_ag h JOIN location_complement_demande d ON d.id = $2
    WHERE h.id = ANY($1::bigint[]) AND h.saisie_le > d.cree_le`, [ids, demandeId]);
  const apres = new Set(rows.map((x) => Number(x.id)));
  return { derniere: r.derniere !== null && apres.has(r.derniere.id), prochaine: r.prochaine !== null && apres.has(r.prochaine.id) };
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
