import { query, withTransaction } from '../../db/client';
import type { BailClasse, BailLu, BailSansLigne } from '../../../scripts/rattraperHonorairesSuiviOptions';
import { seulementLesCasesVides } from '../../../scripts/rattraperHonorairesSuiviOptions';
import { creerLigneAQualifier, RefusHonorairesSuivi, synchroniserHonorairesSuivi } from './honorairesSuiviRepo';
import { lignesImporteesCandidates } from './lignesImporteesRepo';

/**
 * ══ 🔴 Arno (30/11/2026, 14h55-14h56, lot 2) — LE RATTRAPAGE DES HONORAIRES DU FORMULAIRE SUR LES LIGNES DU SUIVI ════════════════════════════
 * LECTURE : chaque bail dont le DERNIER formulaire locataire porte des honoraires (total propriétaire calculé ou saisi, honoraires d'agence),
 * sa ligne vivante « Bail » du Suivi, ses propriétaires et son bien. ÉCRITURE : les seules CASES VIDES, une transaction par bail, par la
 * fonction du formulaire (`synchroniserHonorairesSuivi`, journal de la ligne) — une case remplie depuis la lecture fait renoncer à ce bail
 * (rien n'est écrasé). Aucune valeur n'est remplacée, rien n'est supprimé.
 * 🔴 (décision transmise pour Arno, 30/11/2026) un bail SANS ligne en reçoit une « À qualifier » (`creerLigneAQualifier`, la fonction du formulaire) :
 * négociateur = l'auteur de l'enregistrement du formulaire du bail lu dans le JOURNAL (« location_conditions_entree », la première, au nom d'un
 * locataire du bail) ; introuvable : rien n'est créé, le bail est listé.
 */
export const AUTEUR_RATTRAPAGE = { id: null, libelle: 'rattrapage des honoraires du formulaire (8-rattrapage-honoraires-suivi)' } as const;

export async function bauxAvecHonoraires(plafond: number): Promise<BailLu[]> {
  const { rows } = await query<Record<string, string | null>>(
    `SELECT c.bail_id::text AS bail_id, c.lot_id::text AS lot_id, c.id::text AS formulaire, to_char(c.saisi_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY') AS saisi_le,
            CASE WHEN c.hono_total_proprietaire IS NOT NULL AND (c.hono_saisi_main IS TRUE OR (c.hono_surface_m2 IS NOT NULL AND c.hono_bareme_id IS NOT NULL))
                 THEN c.hono_total_proprietaire::text END AS proprietaire_ttc,
            c.honoraires_agence_centimes::text AS agence_centimes,
            coalesce(nullif(btrim(concat_ws(' ', l.adresse, l.commune)), ''), 'Bien n° ' || l.id) AS adresse,
            coalesce((SELECT string_agg(DISTINCT p.nom_complet, ', ') FROM gestion_annuaire_proprietaire p
                       WHERE p.id = l.proprietaire_id OR p.id IN (SELECT lp.proprietaire_id FROM gestion_annuaire_lot_proprietaire lp WHERE lp.lot_id = l.id)),
                     l.proprietaire_texte, '') AS proprietaires,
            a.id::text AS ligne, a.hono_proprietaire_ht::text AS ligne_p, a.hono_locataire_ht::text AS ligne_l, to_char(a.date_signature, 'MM/YYYY') AS mois,
            (EXISTS (SELECT 1 FROM gestion_location_activite g WHERE g.bail_id = c.bail_id AND g.type = 'gestion_seule' AND g.annule_le IS NULL)
              OR coalesce(b.en_place_prise_gestion, false))::text AS en_place,
            b.entree::text AS entree, ja.auteur_id, ja.auteur_libelle
       FROM (SELECT DISTINCT ON (x.bail_id) x.* FROM gestion_location_conditions_entree x WHERE x.bail_id IS NOT NULL ORDER BY x.bail_id, x.id DESC) c
       JOIN gestion_annuaire_lot l ON l.id = c.lot_id
       JOIN gestion_bail b ON b.id = c.bail_id
       LEFT JOIN gestion_location_activite a ON a.bail_id = c.bail_id AND a.type = 'bail' AND a.annule_le IS NULL
       -- l'auteur de l'enregistrement du formulaire du bail : la PREMIÈRE ligne « location_conditions_entree » du journal (une par locataire du bail)
       LEFT JOIN LATERAL (SELECT j.auteur_id::text AS auteur_id, j.auteur_libelle FROM gestion_journal j
                           WHERE j.entite = 'annuaire' AND j.entite_id IN (SELECT o.locataire_id FROM gestion_annuaire_occupation o WHERE o.bail_id = c.bail_id)
                             AND j.action = 'location_conditions_entree' AND j.valeur_apres = c.bail_cle AND btrim(coalesce(j.auteur_libelle, '')) <> ''
                           ORDER BY j.id LIMIT 1) ja ON a.id IS NULL
      WHERE coalesce(c.hono_total_proprietaire, 0) > 0 OR coalesce(c.honoraires_agence_centimes, 0) > 0
      ORDER BY c.saisi_le DESC, c.bail_id LIMIT $1`, [plafond]);
  const baux: BailLu[] = rows.map((r) => ({
    bailId: Number(r.bail_id), lotId: Number(r.lot_id), formulaireId: Number(r.formulaire), saisiLe: r.saisi_le ?? '', adresse: r.adresse ?? '',
    proprietaires: r.proprietaires ?? '', proprietaireTtc: r.proprietaire_ttc, agenceCentimes: r.agence_centimes === null ? null : Number(r.agence_centimes),
    ligne: r.ligne === null ? null : { id: Number(r.ligne), proprietaireHt: Number(r.ligne_p), locataireHt: Number(r.ligne_l), mois: r.mois ?? '' },
    enPlace: r.en_place === 'true',
    entree: r.entree, auteurBail: r.auteur_libelle === null ? null : { id: r.auteur_id === null ? null : Number(r.auteur_id), libelle: r.auteur_libelle },
  }));
  // Un bail sans ligne : la ligne importée qui décrirait peut-être déjà cette location (lecture seule ; la même recherche que le formulaire).
  for (const b of baux) {
    if (b.ligne !== null || b.enPlace || b.entree === null || b.entree === undefined) continue;
    b.importees = (await lignesImporteesCandidates(query, { bailId: b.bailId, lotId: b.lotId, type: 'bail', dateRepere: b.entree })).map((l) => l.id);
  }
  return baux;
}

/** Crée la ligne « À qualifier » de chaque bail sans ligne (une transaction chacun ; la fonction re-vérifie tout et ne crée rien sinon). */
export async function creerLesLignesManquantes(baux: readonly BailSansLigne[]): Promise<{ creees: number[]; nonCreees: { bailId: number; motif: string }[]; echecs: number[] }> {
  const creees: number[] = []; const nonCreees: { bailId: number; motif: string }[] = []; const echecs: number[] = [];
  for (const b of baux) {
    if (b.auteurBail === null || b.auteurBail === undefined) { nonCreees.push({ bailId: b.bailId, motif: 'auteur introuvable' }); continue; }
    const negociateur = b.auteurBail;
    try {
      const r = await withTransaction((q) => creerLigneAQualifier(q, b.bailId, b.formulaire, negociateur, AUTEUR_RATTRAPAGE, { ecran: 'Rattrapage 8-rattrapage-honoraires-suivi' }));
      if (r.ligneId !== null) creees.push(r.ligneId); else nonCreees.push({ bailId: b.bailId, motif: r.motif ?? 'non créée' });
    } catch (e) { echecs.push(b.bailId); console.error(`bail ${b.bailId} :`, e); }
  }
  return { creees, nonCreees, echecs };
}

/** Écrit les cases vides de chaque bail (une transaction chacun). Rend ce qui a été écrit, et les baux auxquels on a renoncé. */
export async function remplirLesCasesVides(baux: readonly BailClasse[]): Promise<{ lignes: number; cases: number; renonces: number[]; echecs: number[] }> {
  let lignes = 0; let cases = 0;
  const renonces: number[] = []; const echecs: number[] = [];
  for (const b of baux) {
    try {
      const r = await withTransaction((q) => synchroniserHonorairesSuivi(q, b.bailId, seulementLesCasesVides(b), AUTEUR_RATTRAPAGE,
        { ecran: 'Rattrapage 8-rattrapage-honoraires-suivi' }));
      if (r.ecrits.length > 0) { lignes += 1; cases += r.ecrits.length; }
    } catch (e) {
      // une case remplie depuis la lecture (valeur différente) : on n'écrase jamais — ce bail est laissé tel quel.
      if (e instanceof RefusHonorairesSuivi) renonces.push(b.bailId); else { echecs.push(b.bailId); console.error(`bail ${b.bailId} :`, e); }
    }
  }
  return { lignes, cases, renonces, echecs };
}
