/**
 * ══ 🔴🔴 « SUIVIS ET HISTORIQUES » DE LA FICHE DU BIEN — LA LECTURE (Arno, 17/12/2026). LECTURE SEULE. ═════════════════════════════════════════════════
 * Les règles : `suivisDuBien.ts`. Pour UN bien : les suivis réellement utilisés, leur nombre de mails, leur dernier mail, leurs dossiers.
 *   · les cinq suivis à boîte annexe : LA lecture commune des boîtes (`mailsDeLaBoite` : les mails réellement partis de chaque ligne du module, et leur fil),
 *     les comptes de leurs fils (`comptesDesFils`) et leurs échanges (`echangesDeLaLigne`) — les MÊMES fonctions que les écrans des suivis ;
 *   · le Complément propriétaire : les lignes de sa bande (`historiqueComplementsDuLot`), et les écarts de date d'AGO qui attendent une décision.
 * RIEN n'est écrit, RIEN n'est recopié : aucune table n'est créée ni remplie pour ce bloc.
 */
import 'server-only';
import { query } from '../db/client';
import { colonneExisteMemo } from '../location/sondeLocation';
import { comptesDesFils } from '../location/mailVingtPourcentRepo';
import { echangesDeLaLigne, type MailVingtEnvoye } from '../location/vingtPourcent';
import { historiqueComplementsDuLot } from '../location/complement/historiqueBienRepo';
import { mailsDeLaBoite } from './boitesAnnexesRepo';
import { MODULES_SUIVI, type ModuleSuivi } from '../suivis/modulesSuivis';
import {
  intituleDuDossier, ordonnerSuivis, personnesDesCles, titreSuivi, totalDuSuivi, versParis,
  type DossierDeSuivi, type NomsDesDossiers, type SuiviDuBien,
} from './suivisDuBien';

/** « Prénom NOM » d'une personne de l'annuaire (alias donné), sinon son nom seul. */
const SQL_NOM = (a: string): string => `nullif(btrim(concat_ws(' ', nullif(btrim(${a}.prenom), ''), nullif(btrim(${a}.nom), ''))), '')`;

/** 20 % : les sorties validées du bien, leurs locataires (par leurs occupations) et leur date de sortie. LECTURE SEULE. */
export const SQL_SORTIES_DU_BIEN = `
SELECT s.id::text AS id, s.date_sortie::text AS date_sortie,
       coalesce((SELECT array_agg(n.nom ORDER BY n.nom) FROM (SELECT DISTINCT ${SQL_NOM('l')} AS nom
                   FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire l ON l.id = o.locataire_id
                  WHERE o.id = ANY(s.occupation_ids)) n WHERE n.nom IS NOT NULL), '{}') AS locataires
  FROM gestion_location_sortie_validee s
 WHERE s.lot_id = $1
 ORDER BY s.id`;

/** PNO, taxe foncière : les propriétaires à qui le suivi a RÉELLEMENT écrit pour ce bien (la ligne du bien, et les mails de taxe foncière qui le listent). */
const sqlProprietairesEcrits = (avecBiens: boolean): string => `
SELECT DISTINCT x.suivi, ${SQL_NOM('p')} AS nom
  FROM (SELECT m.suivi, m.lot_id, m.proprietaire_id, m.cle_idempotence FROM gestion_suivi_mail m
        ${avecBiens ? `UNION ALL SELECT m.suivi, b.lot_id, m.proprietaire_id, m.cle_idempotence
          FROM gestion_suivi_mail_bien b JOIN gestion_suivi_mail m ON m.cle_idempotence = b.cle_idempotence AND m.lot_id <> b.lot_id` : ''}) x
  JOIN gestion_envoi e ON e.cle_idempotence = x.cle_idempotence
  JOIN gestion_annuaire_proprietaire p ON p.id = x.proprietaire_id
 WHERE x.lot_id = $1 AND x.suivi IN ('assurance_pno', 'taxe_fonciere')
   AND e.etat = 'envoye' AND coalesce(e.gmail_message_id, '') NOT LIKE 'recette-%'
 ORDER BY 1, 2`;

async function nomsDesPersonnes(table: 'gestion_annuaire_locataire' | 'gestion_annuaire_proprietaire', ids: readonly number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const { rows } = await query<{ id: string; nom: string | null }>(`SELECT x.id::text AS id, ${SQL_NOM('x')} AS nom FROM ${table} x WHERE x.id = ANY($1::bigint[])`, [[...ids]]);
  return new Map(rows.filter((r) => r.nom !== null).map((r) => [Number(r.id), r.nom as string]));
}

/** Les suivis du bien, ordonnés (les suivis jamais utilisés n'y sont pas). LECTURE SEULE. */
export async function suivisDuBien(lotId: number): Promise<SuiviDuBien[]> {
  // ── LES CINQ SUIVIS À BOÎTE ANNEXE : leurs lignes sur ce bien ──────────────────────────────────────────────────────────────────────────────────────
  const sorties = (await colonneExisteMemo('gestion_location_sortie_validee', 'lot_id'))
    ? (await query<{ id: string; date_sortie: string | null; locataires: string[] | null }>(SQL_SORTIES_DU_BIEN, [lotId])).rows : [];
  const boites = new Map<ModuleSuivi, Map<string, MailVingtEnvoye[]>>();
  for (const m of MODULES_SUIVI) {
    const ids = m === 'vingt_pourcent' ? sorties.map((s) => Number(s.id)) : [lotId];
    boites.set(m, ids.length === 0 ? new Map() : await mailsDeLaBoite(m, ids));
  }
  // les comptes de TOUS leurs fils, en une lecture
  const fils = [...new Set([...boites.values()].flatMap((b) => [...b.values()].flat()).map((x) => x.filId).filter((f): f is number => typeof f === 'number' && f > 0))];
  const comptes = await comptesDesFils(fils);
  // les noms des intitulés
  const cles = [...boites.entries()].filter(([m]) => m === 'entretiens' || m === 'assurance_locataire').flatMap(([, b]) => [...b.keys()]);
  const personnes = personnesDesCles(cles);
  const proprietairesEcrits: Partial<Record<ModuleSuivi, string[]>> = {};
  if ((boites.get('assurance_pno')?.size ?? 0) > 0 || (boites.get('taxe_fonciere')?.size ?? 0) > 0) {
    const { rows } = await query<{ suivi: string; nom: string | null }>(sqlProprietairesEcrits(await colonneExisteMemo('gestion_suivi_mail_bien', 'lot_id')), [lotId]);
    for (const r of rows) if (r.nom !== null && (r.suivi === 'assurance_pno' || r.suivi === 'taxe_fonciere')) (proprietairesEcrits[r.suivi] ??= []).push(r.nom);
  }
  const noms: NomsDesDossiers = {
    locataires: await nomsDesPersonnes('gestion_annuaire_locataire', personnes.locataires),
    proprietaires: await nomsDesPersonnes('gestion_annuaire_proprietaire', personnes.proprietaires),
    sorties: new Map(sorties.map((s) => [Number(s.id), { locataires: s.locataires ?? [], dateSortie: s.date_sortie }])),
    proprietairesEcrits,
  };
  const suivis: SuiviDuBien[] = [];
  for (const m of MODULES_SUIVI) {
    const dossiers: DossierDeSuivi[] = [];
    for (const [cle, mails] of boites.get(m) ?? new Map<string, MailVingtEnvoye[]>()) {
      const echanges = echangesDeLaLigne(mails, comptes);
      if (echanges === null) continue;
      dossiers.push({ cle, intitule: intituleDuDossier(m, cle, noms), mails, echanges });
    }
    if (dossiers.length === 0) continue;
    suivis.push({ module: m, titre: titreSuivi(m), ...totalDuSuivi(dossiers, comptes), dossiers });
  }
  // ── LE COMPLÉMENT PROPRIÉTAIRE : les lignes de sa bande ────────────────────────────────────────────────────────────────────────────────────────────
  try {
    const lignes = await historiqueComplementsDuLot(lotId);
    if (lignes.length > 0) {
      const dernierLe = lignes.map((l) => versParis(l.quand)).reduce<string | null>((a, b) => (b === null ? a : a === null || b > a ? b : a), null);
      const ecartsEnAttente = lignes.reduce((n, l) => n + (l.ecarts ?? []).filter((x) => x.decision === null).length, 0);
      suivis.push({ module: 'complement', titre: titreSuivi('complement'), mails: lignes.length, dernierLe, dossiers: [], ecartsEnAttente });
    }
  } catch (e) {
    // le Complément illisible ne cache pas les autres suivis (sa bande, ouverte, dira son propre échec)
    console.error('[gestion/suivis du bien] complément illisible', (e as Error)?.message);
  }
  return ordonnerSuivis(suivis);
}
