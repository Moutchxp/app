import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { query } from '../../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../../db/essaiAnnule';

/**
 * 🔴🔴 Arno (05/12/2026) — le suivi « Compléments propriétaires » en base réelle (RECETTE), dans UNE transaction annulée : compteurs, recherche,
 * compléter (jamais d'écrasement), accepter / refuser une proposition, informations demandées (envoyables et encore vides seulement), rythme,
 * arrêter, classer (motif obligatoire) — chaque geste journalisé avec son auteur, rien n'est effacé.
 * `DATABASE_URL=postgresql://localhost:5432/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`
 */
vi.mock('./publicRepo', () => ({ complementDisponible: () => true }));
vi.mock('../mailPortefeuilleRepo', () => ({ emailDeLAuteur: async () => ({ email: 'collegue@exemple.test', nom: 'Collègue' }) }));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));
import { creerDemande } from './demandeRepo';
import { accepterPropose, arreterDemande, classerDemande, completerChamp, lireSuivi, modifierChampsDemandes, modifierRythme, refuserPropose } from './suiviRepo';

const AUTEUR = { id: null, libelle: '_TEST SUIVI COMPLEMENT itest' };
let essai: EssaiAnnule | null = null;
let lotId = 0;
let proprietaireId = 0;
let demandeId = 0;
const deps = { envoyer: async (m: { a: string[] }) => ({ ok: true as const, a: m.a, redirige: false }), signature: async () => '', disponible: () => true };
const journal = async () => (await query<{ evenement: string; auteur_libelle: string | null }>('SELECT evenement, auteur_libelle FROM location_complement_journal WHERE demande_id = $1 ORDER BY id', [demandeId])).rows;

beforeAll(async () => {
  essai = await ouvrirEssaiAnnule();
  const { rows } = await query<{ id: string; p: string }>(`SELECT id::text, proprietaire_id::text AS p FROM gestion_annuaire_lot WHERE proprietaire_id IS NOT NULL AND categorie = 'parking' ORDER BY id LIMIT 1`);
  lotId = Number(rows[0]!.id); proprietaireId = Number(rows[0]!.p);
  await query(`UPDATE gestion_annuaire_lot SET parking_type = NULL, parking_situation = NULL, surface_m2 = NULL, copropriete = NULL, num_lot_copro = NULL, id_fiscal = NULL, assurance_pno = NULL WHERE id = $1`, [lotId]);
  const r = await creerDemande({ lotId, destinataire: { id: proprietaireId }, email: null, champs: ['parkingType', 'surfaceM2', 'idFiscal', 'copropriete'], rythmeJours: 2, relancesMax: 5,
    message: null, civilite: 'M.' }, AUTEUR, deps); // (05/12/2026) la civilité exigée : celle choisie dans la modale
  if (r.etat !== 'ok') throw new Error(JSON.stringify(r));
  demandeId = r.data.demandeId;
});
afterAll(async () => { await essai?.annuler(); });

describe('le suivi', () => {
  it('compteurs et recherche (adresse, e-mail ; une recherche sans résultat est vide)', async () => {
    const s = await lireSuivi(null);
    expect(s.disponible).toBe(true);
    expect(s.compteurs.total).toBeGreaterThanOrEqual(1);
    expect(s.compteurs.en_attente).toBeGreaterThanOrEqual(1);
    const d = s.demandes.find((x) => x.id === demandeId)!;
    expect(d.champs.map((c) => [c.cle, c.etat])).toEqual([['parkingType', 'demande'], ['surfaceM2', 'demande'], ['copropriete', 'demande'], ['idFiscal', 'demande']]);
    expect(d.historique.map((h) => h.evenement)).toEqual(expect.arrayContaining(['creation', 'mail_proprietaire', 'mail_copie']));
    expect((await lireSuivi(d.email)).demandes.some((x) => x.id === demandeId)).toBe(true);
    expect((await lireSuivi('zzz-aucun-resultat-zzz')).demandes).toEqual([]);
  });

  it('compléter (au téléphone) : écrit dans la fiche si VIDE, jamais d’écrasement ; valeur refusée si invalide', async () => {
    expect(await completerChamp(demandeId, 'parkingType', { parkingType: 'box_double' }, AUTEUR)).toEqual({ etat: 'ok' });
    expect((await query<{ v: string }>('SELECT parking_type AS v FROM gestion_annuaire_lot WHERE id = $1', [lotId])).rows[0]?.v).toBe('box_double');
    expect(await completerChamp(demandeId, 'parkingType', { parkingType: 'place_simple' }, AUTEUR)).toMatchObject({ etat: 'refus' });
    expect((await query<{ v: string }>('SELECT parking_type AS v FROM gestion_annuaire_lot WHERE id = $1', [lotId])).rows[0]?.v).toBe('box_double');
    expect(await completerChamp(demandeId, 'surfaceM2', { surfaceM2: '<b>12</b>' }, AUTEUR)).toMatchObject({ etat: 'refus' });
    expect(await completerChamp(demandeId, 'chargesCopro', { chargesCopro: 'agence' }, AUTEUR)).toEqual({ etat: 'refus', motif: 'Champ inconnu.' });
    // (05/12/2026) le syndic est demandable : il s'écrit par l'annuaire des syndics — un nom inconnu y est refusé, rien n'est écrit
    expect(await completerChamp(demandeId, 'syndic', { syndic: 'Cabinet introuvable itest' }, AUTEUR)).toMatchObject({ etat: 'refus' });
    const c = (await lireSuivi(null)).demandes.find((x) => x.id === demandeId)!.champs.find((x) => x.cle === 'parkingType')!;
    expect(c).toMatchObject({ etat: 'rempli_agence', origine: 'agence', rempli_par: AUTEUR.libelle });
  });

  it('accepter une valeur proposée : la fiche prend la valeur du propriétaire (historique du bien) ; refuser : la fiche garde la sienne', async () => {
    await query('UPDATE gestion_annuaire_lot SET surface_m2 = 11 WHERE id = $1', [lotId]);
    await query(`UPDATE location_complement_champ SET etat = 'propose', valeur_proposee = '14'::jsonb WHERE demande_id = $1 AND cle = 'surfaceM2'`, [demandeId]);
    expect(await accepterPropose(demandeId, 'surfaceM2', AUTEUR)).toEqual({ etat: 'ok' });
    expect((await query<{ v: string }>('SELECT surface_m2::text AS v FROM gestion_annuaire_lot WHERE id = $1', [lotId])).rows[0]?.v).toBe('14');
    await query(`UPDATE gestion_annuaire_lot SET copropriete = false WHERE id = $1`, [lotId]);
    await query(`UPDATE location_complement_champ SET etat = 'propose', valeur_proposee = 'true'::jsonb WHERE demande_id = $1 AND cle = 'copropriete'`, [demandeId]);
    expect(await refuserPropose(demandeId, 'copropriete', AUTEUR)).toEqual({ etat: 'ok' });
    expect((await query<{ v: boolean }>('SELECT copropriete AS v FROM gestion_annuaire_lot WHERE id = $1', [lotId])).rows[0]?.v).toBe(false);
    expect(await refuserPropose(demandeId, 'copropriete', AUTEUR)).toMatchObject({ etat: 'refus' });
  });

  it('informations demandées : seulement envoyables ET encore vides ; une clé interne ou déjà remplie est écartée', async () => {
    await query(`UPDATE gestion_annuaire_lot SET id_fiscal = NULL, num_lot_copro = NULL, assurance_pno = NULL WHERE id = $1`, [lotId]);
    expect(await modifierChampsDemandes(demandeId, ['syndic', 'chargesCopro', 'statut'], AUTEUR)).toMatchObject({ etat: 'refus' });
    expect(await modifierChampsDemandes(demandeId, ['idFiscal', 'assurancePno', 'parkingType', 'syndic'], AUTEUR)).toEqual({ etat: 'ok' });
    expect((await query<{ c: string[] }>('SELECT champs AS c FROM location_complement_demande WHERE id = $1', [demandeId])).rows[0]?.c).toEqual(['idFiscal', 'assurancePno']);
  });

  it('rythme : 1 à 7 jours ; relances automatiques coupées → plus de prochaine date', async () => {
    expect(await modifierRythme(demandeId, 9, 5, true, AUTEUR)).toMatchObject({ etat: 'refus' });
    expect(await modifierRythme(demandeId, 7, 'sans_limite', false, AUTEUR)).toEqual({ etat: 'ok' });
    expect((await query<Record<string, unknown>>('SELECT rythme_jours, relances_max, relances_actives, prochaine_relance_le FROM location_complement_demande WHERE id = $1', [demandeId])).rows[0])
      .toEqual({ rythme_jours: 7, relances_max: null, relances_actives: false, prochaine_relance_le: null });
  });

  it('classer : motif OBLIGATOIRE ; classée, liens fermés ; jamais effacée ; chaque geste journalisé avec son auteur', async () => {
    expect(await classerDemande(demandeId, '  ', AUTEUR)).toMatchObject({ etat: 'refus' });
    // (05/12/2026) un motif de la LISTE
    expect(await classerDemande(demandeId, 'reçu par téléphone', AUTEUR)).toMatchObject({ etat: 'refus' });
    expect(await classerDemande(demandeId, 'Informations reçues par téléphone', AUTEUR)).toEqual({ etat: 'ok' });
    expect((await query<{ statut: string; classement_motif: string }>('SELECT statut, classement_motif FROM location_complement_demande WHERE id = $1', [demandeId])).rows[0])
      .toEqual({ statut: 'classee', classement_motif: 'Informations reçues par téléphone' });
    expect((await query<{ n: number }>('SELECT count(*)::int AS n FROM location_complement_jeton WHERE demande_id = $1 AND ferme_le IS NULL', [demandeId])).rows[0]?.n).toBe(0);
    expect(await arreterDemande(demandeId, AUTEUR)).toMatchObject({ etat: 'refus' });
    const j = await journal();
    for (const e of ['completer_agence', 'valider', 'refuser', 'modifier_champs', 'modifier_rythme', 'classer']) {
      expect(j.find((x) => x.evenement === e)?.auteur_libelle, e).toBe(AUTEUR.libelle);
    }
  });
});
