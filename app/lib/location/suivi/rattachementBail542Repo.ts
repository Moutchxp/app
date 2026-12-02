import { query, withTransaction, type RequeteTx } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { lignesCorrespondantesDuBail } from './ligneCorrespondanteRepo';
import { ACTION_RATTACHEE } from './ligneCorrespondante';
import { CAS_542, decrireCas542, jugerCas542, type EtatCas542, type VerdictCas542 } from './rattachementBail542';

/**
 * ══ 🔴🔴 LE SEUL RATTACHEMENT BAIL 542 ↔ LIGNE 847 (Arno, 02/12/2026) — LA BASE. ══════════════════════════════════════════════════════════════════════════════
 * Lecture (sous verrou à l'application), jugement (`rattachementBail542.ts`), puis UN seul UPDATE — `bail_id` de la ligne 847 — qui répète dans son WHERE
 * l'état attendu (sans bail, importée, vivante) ; une ligne au journal. Aucun montant, aucune date, aucune autre colonne.
 * Et, en ESSAI seulement : la liste des AUTRES baux qui ont, eux aussi, une ligne du Suivi qui semble leur correspondre (rien n'est écrit).
 */
export async function lireCas542(q: RequeteTx = query, o: { verrouiller?: boolean } = {}): Promise<EtatCas542> {
  const v = o.verrouiller === true ? ' FOR UPDATE' : '';
  const b = (await q<{ lot: string; entree: string | null }>(`SELECT lot_id::text AS lot, entree::text AS entree FROM gestion_bail WHERE id = $1${v}`, [CAS_542.bailId])).rows[0];
  const lb = (await q<{ id: string }>(`SELECT id::text FROM gestion_location_activite WHERE bail_id = $1 AND type = 'bail' AND annule_le IS NULL ORDER BY id LIMIT 1`, [CAS_542.bailId])).rows[0];
  const l = (await q<{ source: string; type: string; bail: string | null; annule: boolean; d: string; ht: string; prop: string | null; loc: string | null; lot: string | null }>(
    `SELECT source, type, bail_id::text AS bail, annule_le IS NOT NULL AS annule, date_signature::text AS d,
            (coalesce(hono_proprietaire_ht, 0) + coalesce(hono_locataire_ht, 0))::text AS ht, libelle_proprietaire AS prop, libelle_locataire AS loc, lot_id::text AS lot
       FROM gestion_location_activite WHERE id = $1${v}`, [CAS_542.ligneId])).rows[0];
  const correspond = (await lignesCorrespondantesDuBail(CAS_542.bailId, q)).some((x) => x.id === CAS_542.ligneId);
  return {
    bail: { existe: b !== undefined, lotId: b === undefined ? null : Number(b.lot), entree: b?.entree ?? null, ligneBail: lb === undefined ? null : Number(lb.id) },
    ligne: { existe: l !== undefined, source: l?.source ?? null, type: l?.type ?? null, bailId: l?.bail == null ? null : Number(l.bail), annulee: l?.annule === true,
      dateSignature: l?.d ?? null, totalHt: l === undefined ? null : Number(l.ht), libelleProprietaire: l?.prop ?? '', libelleLocataire: l?.loc ?? '', lotId: l?.lot == null ? null : Number(l.lot) },
    correspond,
  };
}

/** APPLIQUER : relire SOUS VERROU, rejuger, puis poser le seul lien et le journal ; relire pour l'« après ». */
export async function appliquerCas542(auteur: Auteur): Promise<{ verdict: VerdictCas542; apres?: string[] }> {
  const r = await withTransaction(async (q) => {
    const verdict = jugerCas542(await lireCas542(q, { verrouiller: true }));
    if (verdict.etat !== 'a_faire') return { verdict };
    const u = await q(`UPDATE gestion_location_activite SET bail_id = $2 WHERE id = $1 AND bail_id IS NULL AND source = 'import' AND type = 'bail' AND annule_le IS NULL`,
      [CAS_542.ligneId, CAS_542.bailId]);
    if ((u.rowCount ?? 0) !== 1) throw new Error(`la ligne ${CAS_542.ligneId} a changé pendant l'écriture : rien n'est écrit`);
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle)
             VALUES ('location_activite', $1, $2, 'sans bail', $3, $4, $5, $6)`,
      [CAS_542.ligneId, ACTION_RATTACHEE, `bail ${CAS_542.bailId}`,
        `script location:bail-542:rattacher (décision d’Arno du 02/12/2026) — la ligne du Suivi n° ${CAS_542.ligneId} (octobre 2026, JEULIN / PIEULHET, 425,66 € HT) est rattachée au bail ${CAS_542.bailId} : seul le lien est posé, aucun montant ni aucune date modifiés, aucune ligne créée`,
        auteur.id, auteur.libelle]);
    return { verdict };
  });
  if (r.verdict.etat !== 'a_faire') return r;
  return { verdict: r.verdict, apres: decrireCas542(await lireCas542()) };
}

/** ESSAI SEULEMENT : les autres baux sans ligne « Bail » dont une ligne du Suivi semble correspondre (la règle du bloc 4). LECTURE SEULE. */
export async function autresBauxConcernes(): Promise<string[]> {
  const { rows } = await query<{ id: string; titre: string; entree: string }>(
    `SELECT b.id::text, coalesce(nullif(btrim(concat_ws(', ', nullif(btrim(l.adresse), ''), nullif(btrim(l.commune), ''))), ''), 'bien ' || l.id) AS titre, b.entree::text AS entree
       FROM gestion_bail b JOIN gestion_annuaire_lot l ON l.id = b.lot_id
      WHERE b.entree IS NOT NULL AND b.id <> $1
        AND NOT EXISTS (SELECT 1 FROM gestion_location_activite a WHERE a.bail_id = b.id AND a.type IN ('bail', 'gestion_seule') AND a.annule_le IS NULL)
      ORDER BY b.id`, [CAS_542.bailId]);
  const out: string[] = [];
  for (const b of rows) {
    const c = await lignesCorrespondantesDuBail(Number(b.id));
    if (c.length === 0) continue;
    out.push(`bail ${b.id} (${b.titre}, entrée le ${b.entree.split('-').reverse().join('/')}) : ${c.map((x) => `ligne n° ${x.id} — ${x.mois} — ${x.proprietaire} / ${x.locataire} — ${x.totalHt.toFixed(2).replace('.', ',')} € HT`).join(' ; ')}${c.length > 1 ? ' (PLUSIEURS : à choisir à la main)' : ''}`);
  }
  return out;
}
