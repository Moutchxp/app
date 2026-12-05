import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { query } from '../../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../../db/essaiAnnule';

/**
 * ══ 🔴🔴 (Arno, 05/12/2026) « NE PLUS RECEVOIR CES RAPPELS » CONFIRMÉ, « RELANCES ANNULÉES PAR LE PROPRIÉTAIRE » — EN BASE RÉELLE, ANNULÉ ═════════════════
 * Lancer sur la RECETTE : `DATABASE_URL=postgresql://localhost:5432/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`.
 * Tout passe dans UNE transaction annulée (`ouvrirEssaiAnnule`) ; aucun mail ne part (envoi simulé, capturé). Données d'essai : « _TEST ARRET RAPPELS ».
 */
vi.mock('./publicRepo', () => ({ complementDisponible: () => true }));
vi.mock('../mailPortefeuilleRepo', () => ({ emailDeLAuteur: async () => ({ email: 'collegue@exemple.test', nom: 'Collègue' }) }));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));

import { creerBienComplet, creerProprietaires } from '../creationBienRepo';
import { creerDemande } from './demandeRepo';
import { envoyerRelance, traiterReponsesEnAttente } from './traitementRepo';
import { classerDemande, continuerDemande, lireSuivi, modifierRythme, pastilleComplements, relancerMaintenant, reprendreRelances } from './suiviRepo';
import { motifRappelsRefuses } from './statutsSuivi';

const AUTEUR = { id: null, libelle: '_TEST ARRET RAPPELS itest' };
let essai: EssaiAnnule | null = null;
let pret = false;
const mails: { a: string[]; objet: string; texte: string }[] = [];
const deps = { envoyer: async (m: { a: string[]; objet: string; texte: string; html: string }) => { mails.push(m); return { ok: true as const, a: m.a, redirige: false }; }, signature: async () => '' };
const jetonDu = (m: { texte: string }): string => /\/complement\/([A-Za-z0-9_-]{43})/.exec(m.texte)![1]!;
const emp = (jeton: string): Buffer => createHash('sha256').update(jeton).digest();
const deposer = async (jeton: string, sorte: 'reponse' | 'arret', valeurs: object = {}) => (await query<{ r: string }>('SELECT complement_public_deposer($1, $2, $3::jsonb, $4, $5, $6) AS r',
  [emp(jeton), sorte, JSON.stringify(valeurs), null, '203.0.113.7', 'vitest'])).rows[0]?.r;
const lirePage = async (jeton: string) => (await query<{ etat: string }>('SELECT etat FROM complement_public_lire($1, $2, $3, $4)', [emp(jeton), 'ouverture', '203.0.113.7', 'vitest'])).rows[0]?.etat;

beforeAll(async () => {
  const { rows } = await query<{ ok: boolean }>(`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'location_complement_demande' AND column_name = 'rappels_refuses_le') AS ok`);
  pret = rows[0]?.ok === true;
  if (pret) essai = await ouvrirEssaiAnnule();
});
afterAll(async () => { await essai?.annuler(); });

describe('l’arrêt des rappels confirmé par le propriétaire (base de recette, transaction annulée)', () => {
  it('de bout en bout', async () => {
    expect(pret).toBe(true);
    const S = Date.now().toString(36);
    const p = await creerProprietaires({ enGestion: false, numeroMandatTransaction: 'MT itest', origine: { origine: 'inconnue' }, cartes: [{ nom: `_TEST ARRET RAPPELS ${S}`, civilite: 'M.',
      coordonnees: [{ sorte: 'telephone' as const, valeur: '06 40 40 40 40', libelle: 'Mobile' }, { sorte: 'email' as const, valeur: `arret.${S}@exemple.test`, libelle: 'E-mail' }] }] }, AUTEUR);
    if (p.etat !== 'ok') throw new Error(JSON.stringify(p));
    const proprietaireId = p.data.ids[0]!;
    const b = await creerBienComplet({ proprietaireIds: [proprietaireId], logement: { adresse: `11 rue _TEST ARRET RAPPELS ${S}`, codePostal: '75011', commune: 'Paris', famille: 'logement',
      typeLogement: 'studio', adresseSaisie: { nature: 'hors_liste', horsListeConfirme: true } }, annexes: [] }, AUTEUR);
    if (b.etat !== 'ok') throw new Error(JSON.stringify(b));
    const r = await creerDemande({ lotId: b.data.logementId, destinataire: { id: proprietaireId }, email: null, champs: ['etage', 'porte', 'chauffage'],
      rythmeJours: 2, relancesMax: 5, message: null }, AUTEUR, { ...deps, disponible: () => true });
    if (r.etat !== 'ok') throw new Error(JSON.stringify(r));
    const id = r.data.demandeId;
    const jeton = jetonDu(mails.find((m) => m.a[0] === `arret.${S}@exemple.test`)!);

    // 1. la page de confirmation : les rubriques encore manquantes (les clés ; la page en montre les intitulés)
    expect((await query<{ r: string[] }>('SELECT complement_public_manquants($1) AS r', [emp(jeton)])).rows[0]!.r).toEqual(['etage', 'porte', 'chauffage']);
    expect((await query<{ r: string[] | null }>('SELECT complement_public_manquants($1) AS r', [emp('jeton-inconnu')])).rows[0]!.r).toBeNull();

    // 2. l'arrêt CONFIRMÉ (POST) : « arretee / refus_relances », datée ; le lien RESTE valable ; la notification, une fois ; l'IP au journal
    const avant = mails.length;
    expect(await deposer(jeton, 'arret')).toBe('ok');
    await traiterReponsesEnAttente(deps);
    const etat = async () => (await query<{ statut: string; motif: string | null; refus: Date | null; actives: boolean }>(
      'SELECT statut, motif_arret AS motif, rappels_refuses_le AS refus, relances_actives AS actives FROM location_complement_demande WHERE id = $1', [id])).rows[0]!;
    const e1 = await etat();
    expect([e1.statut, e1.motif, e1.refus instanceof Date, e1.actives]).toEqual(['arretee', 'refus_relances', true, false]);
    expect(await lirePage(jeton)).toBe('ok');
    expect(mails.slice(avant).map((m) => m.objet)).toEqual([expect.stringMatching(/^Rappels refusés par le propriétaire/)]);
    const j = (await query<{ detail: { ip?: string } }>(`SELECT detail FROM location_complement_journal WHERE demande_id = $1 AND evenement = 'arret_proprietaire'`, [id])).rows;
    expect(j.map((x) => x.detail.ip)).toEqual(['203.0.113.7']);
    // un second arrêt : rien de plus (ni notification)
    expect(await deposer(jeton, 'arret')).toBe('ok');
    await traiterReponsesEnAttente(deps);
    expect(mails.length).toBe(avant + 1);

    // 3. PLUS AUCUNE RELANCE : automatique, « Relancer maintenant », « Reprendre », le rythme rallumé, « Continuer à demander » — la raison dite, rien n'est parti
    const motif = motifRappelsRefuses(e1.refus!.toISOString());
    expect(await envoyerRelance(id, AUTEUR, deps)).toEqual({ etat: 'refus', motif });
    expect(await relancerMaintenant(id, AUTEUR)).toEqual({ etat: 'refus', motif });
    expect(await reprendreRelances(id, AUTEUR)).toEqual({ etat: 'refus', motif });
    expect(await continuerDemande(id, { champs: ['etage'], rythmeJours: 2, relancesMax: '5', message: null }, AUTEUR, deps)).toMatchObject({ etat: 'refus' });
    expect(mails.length).toBe(avant + 1);

    // 4. le suivi : la ligne, sa pastille rouge et sa raison ; elle compte « à traiter »
    const ligne = async () => (await lireSuivi(`_TEST ARRET RAPPELS ${S}`)).demandes.find((d) => d.id === id)!;
    const l1 = await ligne();
    expect([l1.statut, l1.motifArret, l1.rappelsRefusesLe !== null, l1.relances?.actives, l1.relances?.bulle])
      .toEqual(['arretee', 'refus_relances', true, false, expect.stringMatching(/^Annulées par le propriétaire le \d{2}\/\d{2}\/\d{4}$/)]);
    expect((await lireSuivi(null)).compteurs.annulees).toBeGreaterThanOrEqual(1);
    expect((await pastilleComplements()).aTraiter).toBeGreaterThanOrEqual(1);
    expect(await modifierRythme(id, 2, '5', true, AUTEUR)).toMatchObject({ etat: 'refus' }); // (demande arrêtée)

    // 5. le propriétaire COMPLÈTE ensuite (son lien est resté valable) : « Retour partiel », l'arrêt reste daté (toujours aucune relance)
    expect(await deposer(jeton, 'reponse', { etage: '2' })).toBe('ok');
    await traiterReponsesEnAttente(deps);
    const l2 = await ligne();
    expect([l2.statut, l2.rappelsRefusesLe !== null]).toEqual(['retour_partiel', true]);
    expect(await relancerMaintenant(id, AUTEUR)).toEqual({ etat: 'refus', motif });

    // 6. l'agence classe définitivement : « Classées définitivement »
    expect(await classerDemande(id, 'Informations reçues par téléphone', AUTEUR)).toEqual({ etat: 'ok' });
    expect((await ligne()).statut).toBe('classee');
  });
});
