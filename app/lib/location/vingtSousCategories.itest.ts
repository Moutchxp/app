import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query } from '../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../db/essaiAnnule';
import { mailsEnvoyesDesSorties } from './mailVingtPourcentRepo';
import { sousCategorieDeLaLigne } from './vingtSousCategories';

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 11h08) « MAIL ENVOYÉ, DEMANDE EN COURS » : SEUL UN MAIL RÉELLEMENT PARTI COMPTE — EN BASE, ANNULÉ ══════════════════════════════
 * La sous-catégorie d'une ligne de « Dates / copropriétés manquantes » lit `mails`, c'est-à-dire `mailsEnvoyesDesSorties` (la lecture de l'écran). Sur le vrai
 * schéma : un mail tracé par le module (`gestion_location_mail_vingt`) dont l'envoi est en ÉCHEC, encore EN FILE (« en_cours »), ANNULÉ, ou SIMULÉ par la recette
 * (« recette-… ») ne compte pas — la ligne reste « Aucune demande en cours » ; un envoi réellement parti la fait passer dans « Mail envoyé, demande en cours ».
 * Lancer sur la RECETTE : `DATABASE_URL=…/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`.
 * Tout passe dans UNE transaction annulée (`ouvrirEssaiAnnule`) : aucune donnée existante n'est modifiée, aucun mail ne part. Données d'essai : « _TEST-SOUSCAT ».
 */
let essai: EssaiAnnule | null = null;
beforeAll(async () => {
  essai = await ouvrirEssaiAnnule();
  const { rows: [b] } = await query<{ b: string }>('SELECT current_database() AS b');
  if (b?.b !== 'svav_recette' && !String(b?.b).startsWith('svav_test')) throw new Error(`⛔ base « ${b?.b} » : la recette ou une base d’essai seulement`);
});
afterAll(async () => { await essai?.annuler(); });

describe('la sous-catégorie d’une ligne, sur la vraie lecture de l’écran (base de recette, transaction annulée)', () => {
  it('échec, en file, annulé, simulé : « Aucune demande en cours » ; réellement parti : « Mail envoyé, demande en cours »', async () => {
    const S = Date.now().toString(36);
    // une sortie validée sans aucun mail parti de son module (rien de ce qui suit ne reste : la transaction est annulée)
    const { rows: [s] } = await query<{ id: string }>(`SELECT v.id::text FROM gestion_location_sortie_validee v
      WHERE NOT EXISTS (SELECT 1 FROM gestion_location_mail_vingt l JOIN gestion_envoi e ON e.cle_idempotence = l.cle_idempotence WHERE l.sortie_validee_id = v.id)
      ORDER BY v.id LIMIT 1`);
    expect(s).toBeDefined();
    const id = Number(s!.id);
    const ligne = async () => ({ mails: (await mailsEnvoyesDesSorties([id])).get(id) ?? [] });
    expect(sousCategorieDeLaLigne(await ligne())).toBe('sans_demande');

    const tracer = async (etat: 'echec' | 'en_cours' | 'annule' | 'envoye', gmail: string | null, parti: boolean): Promise<void> => {
      const cle = `_TEST-SOUSCAT-${S}-${etat}-${gmail ?? 'sans'}`;
      await query(`INSERT INTO gestion_envoi (cle_idempotence, message_id_rfc, auteur_libelle, etat, parti_le, gmail_message_id, dest_a, dest_cc, dest_cci)
        VALUES ($1, $2, '_TEST-SOUSCAT itest', $3, $4, $5, $6::jsonb, '[]'::jsonb, '[]'::jsonb)`,
      [cle, `<${cle}@exemple.test>`, etat, parti ? new Date().toISOString() : null, gmail, JSON.stringify(['syndic.souscat@exemple.test'])]);
      await query(`INSERT INTO gestion_location_mail_vingt (sortie_validee_id, cle_idempotence, modele) VALUES ($1, $2, 'syndic')`, [id, cle]);
    };
    await tracer('echec', null, false);
    await tracer('en_cours', null, false);
    await tracer('annule', null, false);
    await tracer('envoye', `recette-${S}`, true); // intercepté par la recette : pas parti
    expect((await ligne()).mails).toEqual([]);
    expect(sousCategorieDeLaLigne(await ligne())).toBe('sans_demande');

    await tracer('envoye', `itest-${S}`, true); // réellement parti
    const apres = await ligne();
    expect(apres.mails).toHaveLength(1);
    expect(apres.mails[0]).toMatchObject({ a: ['syndic.souscat@exemple.test'], modele: 'syndic' });
    expect(sousCategorieDeLaLigne(apres)).toBe('mail_envoye');
  });
});
