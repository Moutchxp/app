import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { query } from '../../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../../db/essaiAnnule';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026, 23h52) LA DEMANDE N° 2 DE LA PRODUCTION : « Décompte : exercice concerné », « Complété par l'agence », « — » — EN BASE, ANNULÉ ═══
 * La rubrique RETIRÉE le 15/12 n'est jamais « restante » ; la minuterie de la Location la posait « remplie par l'agence » sur une demande ouverte qui la
 * portait encore « demandée ». Désormais : la minuterie n'y touche plus, et une ligne déjà posée ainsi (sans saisie) ne se montre pas. Une vraie saisie de
 * l'agence, ou une valeur reçue du propriétaire, restent lisibles.
 * Lancer sur la RECETTE : `DATABASE_URL=postgresql://localhost:5432/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`.
 * Tout passe dans UNE transaction annulée (`ouvrirEssaiAnnule`) ; aucun mail ne part. Données d'essai : « _TEST RETIREE ».
 */
vi.mock('./publicRepo', () => ({ complementDisponible: () => true }));
vi.mock('../mailPortefeuilleRepo', () => ({ emailDeLAuteur: async () => ({ email: 'collegue@exemple.test', nom: 'Collègue' }) }));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));

import { creerBienComplet, creerProprietaires } from '../creationBienRepo';
import { creerDemande, journaliser } from './demandeRepo';
import { reclasserDemandesOuvertes } from './traitementRepo';
import { lireSuivi } from './suiviRepo';

const AUTEUR = { id: null, libelle: '_TEST RETIREE itest' };
let essai: EssaiAnnule | null = null;
const deps = { envoyer: async (m: { a: string[] }) => ({ ok: true as const, a: m.a, redirige: false }), signature: async () => '' };

beforeAll(async () => { essai = await ouvrirEssaiAnnule(); });
afterAll(async () => { await essai?.annuler(); });

describe('une rubrique retirée dans une demande d’avant (base de recette, transaction annulée)', () => {
  it('de bout en bout', async () => {
    const S = Date.now().toString(36);
    const p = await creerProprietaires({ enGestion: false, numeroMandatTransaction: 'MT itest', origine: { origine: 'inconnue' }, cartes: [{ nom: `_TEST RETIREE ${S}`, civilite: 'M.',
      coordonnees: [{ sorte: 'telephone' as const, valeur: '06 32 32 32 32', libelle: 'Mobile' }, { sorte: 'email' as const, valeur: `retiree.${S}@exemple.test`, libelle: 'E-mail' }] }] }, AUTEUR);
    if (p.etat !== 'ok') throw new Error(JSON.stringify(p));
    const b = await creerBienComplet({ proprietaireIds: [p.data.ids[0]!], logement: { adresse: `9 rue _TEST RETIREE ${S}`, codePostal: '75011', commune: 'Paris', famille: 'logement',
      typeLogement: 'studio', adresseSaisie: { nature: 'hors_liste', horsListeConfirme: true } }, annexes: [] }, AUTEUR);
    if (b.etat !== 'ok') throw new Error(JSON.stringify(b));
    const r = await creerDemande({ lotId: b.data.logementId, destinataire: { id: p.data.ids[0]! }, email: null, champs: ['etage'], rythmeJours: 2, relancesMax: 5, message: null },
      AUTEUR, { ...deps, disponible: () => true });
    if (r.etat !== 'ok') throw new Error(JSON.stringify(r));
    const id = r.data.demandeId;
    // une demande d'AVANT le 15/12 : elle porte l'« exercice concerné », encore « demandé »
    await query(`UPDATE location_complement_demande SET champs = array_append(champs, 'decompteExercice') WHERE id = $1`, [id]);
    await query(`INSERT INTO location_complement_champ (demande_id, cle, etat) VALUES ($1, 'decompteExercice', 'demande')`, [id]);
    const etat = async () => (await query<{ etat: string }>(`SELECT etat FROM location_complement_champ WHERE demande_id = $1 AND cle = 'decompteExercice'`, [id])).rows[0]!.etat;
    const ligne = async () => (await lireSuivi(`_TEST RETIREE ${S}`)).demandes.find((d) => d.id === id)!;

    // 1. la minuterie n'y touche plus (CE QU'IL Y AVAIT : « rempli_agence », par « Relances automatiques ») ; la ligne ne se montre pas (retirée, demandée)
    await reclasserDemandesOuvertes({ demandeId: id });
    expect(await etat()).toBe('demande');
    expect((await ligne()).champs.map((c) => c.cle)).toEqual(['etage']);

    // 2. une ligne DÉJÀ posée ainsi par la minuterie d'avant (la production, demande n° 2) : elle ne se montre pas — jamais « Complété par l'agence », « — »
    await query(`UPDATE location_complement_champ SET etat = 'rempli_agence', origine = 'agence', rempli_le = now(), rempli_par_libelle = 'Relances automatiques'
      WHERE demande_id = $1 AND cle = 'decompteExercice'`, [id]);
    expect((await ligne()).champs.map((c) => c.cle)).toEqual(['etage']);

    // 3. une VRAIE saisie de l'agence (journalisée) : elle reste, « Complété par l'agence »
    await journaliser((s, x) => query(s, x), { demandeId: id, evenement: 'completer_agence', resultat: 'ok', auteur: AUTEUR, detail: { cle: 'decompteExercice' } });
    expect((await ligne()).champs.find((c) => c.cle === 'decompteExercice')?.etat).toBe('rempli_agence');

    // 4. une valeur REÇUE du propriétaire : lisible
    await query(`UPDATE location_complement_champ SET etat = 'recu', origine = 'proprietaire', valeur_proposee = '"2025"'::jsonb WHERE demande_id = $1 AND cle = 'decompteExercice'`, [id]);
    expect((await ligne()).champs.find((c) => c.cle === 'decompteExercice')).toMatchObject({ etat: 'recu', propose: '2025' });
  });
});
