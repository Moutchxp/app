import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { query } from '../../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../../db/essaiAnnule';

/**
 * ══ 🔴🔴 (Arno, 05/12/2026) « MODIFIER » UNE INFORMATION RENSEIGNÉE, ÉTAGE ET DIGICODE INHABITUELS — EN BASE RÉELLE, ANNULÉ ═════════════════════════════
 * Lancer sur la RECETTE : `DATABASE_URL=postgresql://localhost:5432/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`.
 * Tout passe dans UNE transaction annulée (`ouvrirEssaiAnnule`) ; aucun mail ne part (envoi simulé, capturé). Données d'essai : « _TEST MODIFIER ».
 */
vi.mock('./publicRepo', () => ({ complementDisponible: () => true }));
vi.mock('../mailPortefeuilleRepo', () => ({ emailDeLAuteur: async () => ({ email: 'collegue@exemple.test', nom: 'Collègue' }) }));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));

import { creerBienComplet, creerProprietaires } from '../creationBienRepo';
import { modifierBien } from '../locationRepo';
import { creerDemande } from './demandeRepo';
import { traiterReponsesEnAttente } from './traitementRepo';
import { completerChamp, lireSuivi, modifierChamp } from './suiviRepo';
import { validerValeurs } from './validationRepo';
import { motifConfirmationPage, motifNonConfirme } from '../saisiesAConfirmer';

const AUTEUR = { id: null, libelle: '_TEST MODIFIER itest' };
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

describe('« Modifier » et les saisies inhabituelles (base de recette, transaction annulée)', () => {
  it('de bout en bout', async () => {
    expect(pret).toBe(true);
    const S = Date.now().toString(36);
    const p = await creerProprietaires({ enGestion: false, numeroMandatTransaction: 'MT itest', origine: { origine: 'inconnue' }, cartes: [{ nom: `_TEST MODIFIER ${S}`, civilite: 'M.',
      coordonnees: [{ sorte: 'telephone' as const, valeur: '06 30 30 30 30', libelle: 'Mobile' }, { sorte: 'email' as const, valeur: `modifier.${S}@exemple.test`, libelle: 'E-mail' }] }] }, AUTEUR);
    if (p.etat !== 'ok') throw new Error(JSON.stringify(p));
    const proprietaireId = p.data.ids[0]!;
    const logement = { adresse: `7 rue _TEST MODIFIER ${S}`, codePostal: '75011', commune: 'Paris', famille: 'logement', typeLogement: 'studio',
      adresseSaisie: { nature: 'hors_liste', horsListeConfirme: true } };

    // 1. LE SERVEUR : un étage en lettres n'est créé que CONFIRMÉ ; les valeurs déjà enregistrées ne changent pas (renvoyées telles quelles : acceptées)
    expect(await creerBienComplet({ proprietaireIds: [proprietaireId], logement: { ...logement, etage: 'Entresol' }, annexes: [] }, AUTEUR)).toEqual({ etat: 'refus', motif: motifNonConfirme('etage', 'Entresol') });
    const b = await creerBienComplet({ proprietaireIds: [proprietaireId], logement: { ...logement, etage: 'Entresol', etageConfirme: true }, annexes: [] }, AUTEUR);
    if (b.etat !== 'ok') throw new Error(JSON.stringify(b));
    const lotId = b.data.logementId;
    const etage = async () => (await query<{ e: string | null }>('SELECT etage AS e FROM gestion_annuaire_lot WHERE id = $1', [lotId])).rows[0]!.e;
    expect(await etage()).toBe('Entresol');
    expect(await modifierBien(lotId, { categorie: 'logement', etage: 'Entresol', porte: '12' }, AUTEUR)).toMatchObject({ etat: 'ok' }); // inchangé : pas reconfirmé
    expect(await modifierBien(lotId, { categorie: 'logement', etage: 'Mezzanine', porte: '12' }, AUTEUR)).toEqual({ etat: 'refus', motif: motifNonConfirme('etage', 'Mezzanine') }); // changé, non confirmé
    expect(await etage()).toBe('Entresol');
    expect(await modifierBien(lotId, { categorie: 'logement', etage: '', porte: '12' }, AUTEUR)).toMatchObject({ etat: 'ok' }); // vidé pour la suite

    // 2. la demande, la réponse du propriétaire (étage recopié, À VALIDER ; n° de lot recopié puis validé)
    const r = await creerDemande({ lotId, destinataire: { id: proprietaireId }, email: null, champs: ['etage', 'numLotCopro', 'chauffage', 'surfaceCarrezM2'],
      rythmeJours: 2, relancesMax: 5, message: null }, AUTEUR, { ...deps, disponible: () => true });
    if (r.etat !== 'ok') throw new Error(JSON.stringify(r));
    const id = r.data.demandeId;
    expect(await deposer(jetonDu(mails.find((m) => m.a[0] === `modifier.${S}@exemple.test`)!), { etage: '3', numLotCopro: '14' })).toBe('ok');
    await traiterReponsesEnAttente(deps);
    expect(await validerValeurs(id, 'numLotCopro', AUTEUR)).toMatchObject({ etat: 'ok' });
    const ligne = async () => (await lireSuivi(`_TEST MODIFIER ${S}`)).demandes.find((d) => d.id === id)!;
    expect((await ligne()).champs.filter((c) => c.etat === 'recu' && c.origine === 'proprietaire' && !c.prisEnCompte).map((c) => c.cle)).toEqual(['etage']);

    // 3. la valeur de l'AGENCE : « Compléter » le chauffage, puis « Modifier » (journalisé ; reste « Complété par l'agence »)
    expect(await completerChamp(id, 'chauffage', { chauffage: 'Collectif' }, AUTEUR)).toEqual({ etat: 'ok' });
    expect(await modifierChamp(id, 'chauffage', { chauffage: 'Individuel gaz' }, AUTEUR)).toEqual({ etat: 'ok' });
    const chauffage = (await ligne()).champs.find((c) => c.cle === 'chauffage')!;
    expect([chauffage.etat, chauffage.valeur, chauffage.valeurProprietaire, chauffage.modifiePar]).toEqual(['rempli_agence', 'Individuel gaz', null, AUTEUR.libelle]);
    expect((await query<{ c: string }>('SELECT chauffage AS c FROM gestion_annuaire_lot WHERE id = $1', [lotId])).rows[0]!.c).toBe('Individuel gaz');

    // 4. la valeur du PROPRIÉTAIRE « À valider » : un étage en lettres refusé sans confirmation ; confirmé → REMPLACE dans la fiche, « Modifié par l'agence »,
    //    plus « À valider » ; la valeur d'origine GARDÉE (base, suivi, journal)
    expect(await modifierChamp(id, 'etage', { etage: 'Sous-sol' }, AUTEUR)).toEqual({ etat: 'refus', motif: motifConfirmationPage('etage', 'Sous-sol') });
    expect(await etage()).toBe('3');
    expect(await modifierChamp(id, 'etage', { etage: 'Sous-sol', etage_confirme: '1' }, AUTEUR)).toEqual({ etat: 'ok' });
    expect(await etage()).toBe('Sous-sol');
    const e = (await ligne()).champs.find((c) => c.cle === 'etage')!;
    expect([e.etat, e.valeur, e.valeurProprietaire, e.proprietaireLe !== null, e.saisie]).toEqual(['rempli_agence', 'Sous-sol', '3', true, { etage: 'Sous-sol' }]);
    expect((await ligne()).champs.filter((c) => c.etat === 'propose' || (c.etat === 'recu' && c.origine === 'proprietaire' && !c.prisEnCompte))).toEqual([]);
    const base = (await query<{ v: unknown; vp: unknown }>(`SELECT valeur_proposee AS v, valeur_proprietaire AS vp FROM location_complement_champ WHERE demande_id = $1 AND cle = 'etage'`, [id])).rows[0];
    expect(base).toEqual({ v: '3', vp: '3' }); // rien n'est effacé
    const journal = (await query<{ detail: Record<string, unknown>; auteur: string }>(`SELECT detail, auteur_libelle AS auteur FROM location_complement_journal
      WHERE demande_id = $1 AND evenement = 'modifier_agence' ORDER BY id`, [id])).rows;
    expect(journal.map((j) => [j.auteur, j.detail.cle, j.detail.origine, j.detail.apres, j.detail.valeurProprietaire ?? null]))
      .toEqual([[AUTEUR.libelle, 'chauffage', 'agence', 'Individuel gaz', null], [AUTEUR.libelle, 'etage', 'proprietaire', 'Sous-sol', '3']]);
    // une seconde modification : la valeur d'origine du propriétaire ne bouge pas
    expect(await modifierChamp(id, 'etage', { etage: '2' }, AUTEUR)).toEqual({ etat: 'ok' });
    expect(((await ligne()).champs.find((c) => c.cle === 'etage')!).valeurProprietaire).toBe('3');

    // 5. la valeur du propriétaire VALIDÉE : modifiée de même (n° de lot)
    expect(await modifierChamp(id, 'numLotCopro', { numLotCopro: '41' }, AUTEUR)).toEqual({ etat: 'ok' });
    expect(((await ligne()).champs.find((c) => c.cle === 'numLotCopro')!)).toMatchObject({ etat: 'rempli_agence', valeur: '41', valeurProprietaire: '14' });

    // 6. une rubrique jamais renseignée ne se « modifie » pas (elle se complète) ; un digicode tout en lettres non confirmé est refusé
    expect(await modifierChamp(id, 'surfaceCarrezM2', { surfaceCarrezM2: '40' }, AUTEUR)).toEqual({ etat: 'refus', motif: 'Cette information n’est pas renseignée : utilisez « Compléter ».' });
    expect(await creerBienComplet({ proprietaireIds: [proprietaireId], logement: { ...logement, adresse: `9 rue _TEST MODIFIER ${S}`,
      digicodesBien: { commun: { code: 'ABCD', aucun: false }, autres: [] } }, annexes: [] }, AUTEUR)).toEqual({ etat: 'refus', motif: motifNonConfirme('digicode', 'ABCD') });
  });
});
