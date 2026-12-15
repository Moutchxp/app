import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { query } from '../../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../../db/essaiAnnule';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026, 23h52) « MODIFIER » : VIDER UNE INFORMATION DONNÉE PAR LE PROPRIÉTAIRE — EN BASE RÉELLE, ANNULÉ ═════════════════════════════
 * « pouvoir sauvegarder une info du propriétaire en enregistrant un champ vide » : la fiche du bien redevient « non renseigné » ; l'ancienne valeur et celle du
 * propriétaire restent au journal.
 * Lancer sur la RECETTE : `DATABASE_URL=postgresql://localhost:5432/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`.
 * Tout passe dans UNE transaction annulée (`ouvrirEssaiAnnule`) ; aucun mail ne part (envoi simulé, capturé). Données d'essai : « _TEST VIDER ».
 */
vi.mock('./publicRepo', () => ({ complementDisponible: () => true }));
vi.mock('../mailPortefeuilleRepo', () => ({ emailDeLAuteur: async () => ({ email: 'collegue@exemple.test', nom: 'Collègue' }) }));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));

import { creerBienComplet, creerProprietaires } from '../creationBienRepo';
import { creerDemande } from './demandeRepo';
import { traiterReponsesEnAttente } from './traitementRepo';
import { completerChamp, lireSuivi, modifierChamp } from './suiviRepo';
import { validerValeurs } from './validationRepo';

const AUTEUR = { id: null, libelle: '_TEST VIDER itest' };
let essai: EssaiAnnule | null = null;
let pret = false;
const mails: { a: string[]; objet: string; texte: string }[] = [];
const deps = { envoyer: async (m: { a: string[]; objet: string; texte: string; html: string }) => { mails.push(m); return { ok: true as const, a: m.a, redirige: false }; }, signature: async () => '' };
const jetonDu = (m: { texte: string }): string => /\/complement\/([A-Za-z0-9_-]{43})/.exec(m.texte)![1]!;
const deposer = async (jeton: string, valeurs: object) => (await query<{ r: string }>('SELECT complement_public_deposer($1, $2, $3::jsonb, $4, $5, $6) AS r',
  [createHash('sha256').update(jeton).digest(), 'reponse', JSON.stringify(valeurs), null, 'itest', 'vitest'])).rows[0]?.r;

beforeAll(async () => {
  const { rows } = await query<{ ok: boolean }>(`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'location_complement_champ' AND column_name = 'valeur_proprietaire') AS ok`);
  pret = rows[0]?.ok === true;
  if (pret) essai = await ouvrirEssaiAnnule();
});
afterAll(async () => { await essai?.annuler(); });

describe('« Modifier » enregistré VIDE (base de recette, transaction annulée)', () => {
  it('de bout en bout', async () => {
    expect(pret).toBe(true);
    const S = Date.now().toString(36);
    const p = await creerProprietaires({ enGestion: false, numeroMandatTransaction: 'MT itest', origine: { origine: 'inconnue' }, cartes: [{ nom: `_TEST VIDER ${S}`, civilite: 'M.',
      coordonnees: [{ sorte: 'telephone' as const, valeur: '06 31 31 31 31', libelle: 'Mobile' }, { sorte: 'email' as const, valeur: `vider.${S}@exemple.test`, libelle: 'E-mail' }] }] }, AUTEUR);
    if (p.etat !== 'ok') throw new Error(JSON.stringify(p));
    const proprietaireId = p.data.ids[0]!;
    const b = await creerBienComplet({ proprietaireIds: [proprietaireId], logement: { adresse: `8 rue _TEST VIDER ${S}`, codePostal: '75011', commune: 'Paris', famille: 'logement',
      typeLogement: 'studio', adresseSaisie: { nature: 'hors_liste', horsListeConfirme: true } }, annexes: [] }, AUTEUR);
    if (b.etat !== 'ok') throw new Error(JSON.stringify(b));
    const lotId = b.data.logementId;
    const colonne = async (c: string) => (await query<{ v: string | null }>(`SELECT ${c}::text AS v FROM gestion_annuaire_lot WHERE id = $1`, [lotId])).rows[0]!.v;

    // la demande et la réponse du propriétaire : n° de lot et étage recopiés ; le n° de lot VALIDÉ, l'étage encore « À valider » ; le chauffage, par l'agence
    const r = await creerDemande({ lotId, destinataire: { id: proprietaireId }, email: null, champs: ['etage', 'numLotCopro', 'chauffage', 'agoDerniere'],
      rythmeJours: 2, relancesMax: 5, message: null }, AUTEUR, { ...deps, disponible: () => true });
    if (r.etat !== 'ok') throw new Error(JSON.stringify(r));
    const id = r.data.demandeId;
    expect(await deposer(jetonDu(mails.find((m) => m.a[0] === `vider.${S}@exemple.test`)!), { etage: '3', numLotCopro: '14', agoDerniere: '2026-06-12' })).toBe('ok');
    await traiterReponsesEnAttente(deps);
    expect(await validerValeurs(id, 'numLotCopro', AUTEUR)).toMatchObject({ etat: 'ok' });
    expect([await colonne('num_lot_copro'), await colonne('etage')]).toEqual(['14', '3']);
    expect(await completerChamp(id, 'chauffage', { chauffage: 'Collectif' }, AUTEUR)).toEqual({ etat: 'ok' });
    const ligne = async () => (await lireSuivi(`_TEST VIDER ${S}`)).demandes.find((d) => d.id === id)!;

    // 1. la valeur VALIDÉE du propriétaire, enregistrée vide : la fiche redevient « non renseigné » ; « Modifié par l'agence », sa valeur d'origine GARDÉE
    expect(await modifierChamp(id, 'numLotCopro', { numLotCopro: '' }, AUTEUR)).toEqual({ etat: 'ok' });
    expect(await colonne('num_lot_copro')).toBeNull();
    expect((await ligne()).champs.find((c) => c.cle === 'numLotCopro')).toMatchObject({ etat: 'rempli_agence', valeur: null, valeurProprietaire: '14' });
    expect((await query<{ v: unknown; vp: unknown }>(`SELECT valeur_proposee AS v, valeur_proprietaire AS vp FROM location_complement_champ WHERE demande_id = $1 AND cle = 'numLotCopro'`,
      [id])).rows[0]).toEqual({ v: '14', vp: '14' });
    const journal = (await query<{ detail: Record<string, unknown> }>(`SELECT detail FROM location_complement_journal WHERE demande_id = $1 AND evenement = 'modifier_agence' ORDER BY id`, [id])).rows;
    expect(journal.map((j) => [j.detail.cle, j.detail.apres, j.detail.vide ?? null, j.detail.valeurProprietaire ?? null])).toEqual([['numLotCopro', null, true, '14']]);
    // l'Historique du bien : la valeur d'avant, et « — » après
    const historique = (await query<{ avant: string; apres: string; commentaire: string }>(`SELECT valeur_avant AS avant, valeur_apres AS apres, commentaire FROM gestion_journal
      WHERE entite = 'annuaire_lot' AND entite_id = $1 AND action = 'location_encart_modifie' AND commentaire LIKE '%information vidée%' ORDER BY id`, [lotId])).rows;
    expect(historique.map((h) => [h.avant, h.apres])).toEqual([['N° de lot de copropriété : 14', 'N° de lot de copropriété : —']]);

    // 2. la valeur du propriétaire encore « À VALIDER » (l'étage recopié) : de même
    expect(await modifierChamp(id, 'etage', { etage: '' }, AUTEUR)).toEqual({ etat: 'ok' });
    expect(await colonne('etage')).toBeNull();
    expect((await ligne()).champs.find((c) => c.cle === 'etage')).toMatchObject({ etat: 'rempli_agence', valeurProprietaire: '3' });

    // 3. ce qui vit ailleurs (la dernière AGO : l'historique des AG de la copropriété) : la raison, rien n'est vidé
    expect(await modifierChamp(id, 'agoDerniere', { agoDerniere: '' }, AUTEUR))
      .toEqual({ etat: 'refus', motif: 'Une date d’AG ne se vide pas ici : l’historique des AG se corrige sur la fiche copropriété.' });
    // 4. une valeur de l'AGENCE vide : refusée, comme avant ; la fiche garde sa valeur
    expect(await modifierChamp(id, 'chauffage', { chauffage: '' }, AUTEUR)).toEqual({ etat: 'refus', motif: 'Valeur vide.' });
    expect(await colonne('chauffage')).toBe('Collectif');
  });
});
