import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { query } from '../../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../../db/essaiAnnule';

/**
 * ══ 🔴🔴 LE CAS D'ARNO (05/12/2026), EN BASE RÉELLE, ANNULÉ ═══════════════════════════════════════════════════════════════════════════════════════
 * Un bien avec DEUX annexes « à une autre adresse » laissées sans adresse, un propriétaire avec e-mail mais SANS civilité :
 *   · le bien s'enregistre (l'autre adresse d'une annexe rattachée ne bloque plus) ;
 *   · « Enregistrer et envoyer » : la civilité choisie dans la modale est enregistrée sur la fiche ; les rubriques d'annexes, désignées par leur RANG
 *     dans le formulaire, partent dans la demande sous l'identifiant de leur fiche ; le mail dit « Bonjour Monsieur … » ;
 *   · la réponse du propriétaire (adresse et étage d'une annexe) est recopiée dans la fiche de l'ANNEXE, jamais ailleurs.
 * Lancer sur la RECETTE : `DATABASE_URL=postgresql://localhost:5432/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`.
 * Tout passe dans UNE transaction annulée (`ouvrirEssaiAnnule`) ; aucun mail ne part (envoi simulé, capturé).
 */
vi.mock('./publicRepo', () => ({ complementDisponible: () => true }));
vi.mock('../mailPortefeuilleRepo', () => ({ emailDeLAuteur: async () => ({ email: 'collegue@exemple.test', nom: 'Collègue' }) }));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));

import { creerBienComplet, creerProprietaires } from '../creationBienRepo';
import { creerDemande } from './demandeRepo';
import { traiterReponsesEnAttente } from './traitementRepo';

const AUTEUR = { id: null, libelle: '_TEST ANNEXES itest' };
let essai: EssaiAnnule | null = null;
let pret = false;
const mails: { a: string[]; objet: string; texte: string }[] = [];
const deps = { envoyer: async (m: { a: string[]; objet: string; texte: string; html: string }) => { mails.push(m); return { ok: true as const, a: m.a, redirige: false }; }, signature: async () => '' };

beforeAll(async () => {
  const { rows } = await query<{ ok: boolean }>(`SELECT to_regclass('public.location_complement_demande') IS NOT NULL AS ok`);
  pret = rows[0]?.ok === true;
  if (pret) essai = await ouvrirEssaiAnnule();
});
afterAll(async () => { await essai?.annuler(); });

describe('le cas d’Arno : annexes sans adresse, propriétaire sans civilité (base de recette, transaction annulée)', () => {
  it('le bien s’enregistre, la demande part avec les rubriques d’annexes, la réponse est recopiée dans la fiche de l’annexe', async () => {
    expect(pret).toBe(true);
    const S = Date.now().toString(36);
    const p = await creerProprietaires({ enGestion: false, numeroMandatTransaction: 'MT itest', origine: { origine: 'inconnue' }, cartes: [{ nom: `_TEST ANNEXES ${S}`,
      coordonnees: [{ sorte: 'telephone' as const, valeur: '06 20 20 20 20', libelle: 'Mobile' }, { sorte: 'email' as const, valeur: `annexes.${S}@exemple.test`, libelle: 'E-mail' }] }] }, AUTEUR);
    if (p.etat !== 'ok') throw new Error(JSON.stringify(p));
    const proprietaireId = p.data.ids[0]!;
    expect((await query<{ c: string | null }>('SELECT civilite AS c FROM gestion_annuaire_proprietaire WHERE id = $1', [proprietaireId])).rows[0]!.c ?? null).toBeNull();

    // 1. le bien, ses deux annexes « autre adresse » SANS adresse : enregistré (le verrou est levé)
    const b = await creerBienComplet({ proprietaireIds: [proprietaireId], logement: { adresse: `3 rue _TEST ANNEXES ${S}`, codePostal: '75011', commune: 'Paris', famille: 'logement', typeLogement: 'studio', adresseSaisie: { nature: 'hors_liste', horsListeConfirme: true } },
      annexes: [{ categorie: 'autre', nomAnnexe: 'Cellier', autreAdresse: true, adresse: '' }, { categorie: 'parking', autreAdresse: true, adresse: '' }] }, AUTEUR);
    if (b.etat !== 'ok') throw new Error(JSON.stringify(b));
    const [cellier, parking] = b.data.annexes as [number, number];
    // une annexe DÉTACHÉE sans son autre adresse reste refusée (son dossier Drive en dépend)
    const detachee = await creerBienComplet({ proprietaireIds: [proprietaireId], logement: { adresse: `4 rue _TEST ANNEXES ${S}`, famille: 'logement', typeLogement: 'studio' },
      annexes: [{ categorie: 'cave', autreAdresse: true, adresse: '', detachee: true }] }, AUTEUR);
    expect(detachee).toMatchObject({ etat: 'refus' });

    // 2. sans civilité : refusée, et rien n'est écrit
    const champs = ['annexe_x0_autre_adresse', 'annexe_x0_autre_etage', 'annexe_x1_parking_adresse', 'annexe_x1_parking_parkingType', 'surfaceCarrezM2'];
    const sans = await creerDemande({ lotId: b.data.logementId, destinataire: { id: proprietaireId }, email: null, champs, rythmeJours: 2, relancesMax: 5, message: null }, AUTEUR, { ...deps, disponible: () => true });
    expect(sans).toEqual({ etat: 'refus', motif: 'Choisissez la civilité du propriétaire (Monsieur, Madame ou Société) : le mail le salue par son nom.' });

    // 3. « Enregistrer et envoyer » avec la civilité choisie : enregistrée sur la fiche ; les rangs deviennent les fiches des annexes
    const r = await creerDemande({ lotId: b.data.logementId, destinataire: { id: proprietaireId }, email: null, champs, rythmeJours: 2, relancesMax: 5, message: null, civilite: 'M.' },
      AUTEUR, { ...deps, disponible: () => true });
    if (r.etat !== 'ok') throw new Error(JSON.stringify(r));
    expect((await query<{ c: string }>('SELECT civilite AS c FROM gestion_annuaire_proprietaire WHERE id = $1', [proprietaireId])).rows[0]!.c).toBe('M.');
    expect(r.data.champs).toEqual([`annexe_${cellier}_autre_adresse`, `annexe_${cellier}_autre_etage`, `annexe_${parking}_parking_adresse`, `annexe_${parking}_parking_parkingType`,
      'surfaceCarrezM2'].sort((x, y) => (x === 'surfaceCarrezM2' ? -1 : y === 'surfaceCarrezM2' ? 1 : 0)));
    const mail = mails.find((m) => m.a[0] === `annexes.${S}@exemple.test`)!;
    expect(mail.texte.split('\n')[0]).toBe(`Bonjour Monsieur _TEST ANNEXES ${S},`);
    expect(mail.texte).toContain('Annexe — Autre : adresse de l’annexe, étage');
    expect(mail.texte).toContain('Annexe — Parking : adresse de l’annexe, type de parking');

    // 4. la réponse du propriétaire : l'adresse et l'étage du cellier → recopiés dans la fiche du CELLIER (vides), rien sur le logement
    const jeton = /\/complement\/([A-Za-z0-9_-]{43})/.exec(mail.texte)![1]!;
    const dep = await query<{ r: string }>('SELECT complement_public_deposer($1, $2, $3::jsonb, $4, $5, $6) AS r', [createHash('sha256').update(jeton).digest(), 'reponse',
      JSON.stringify({ [`annexe_${cellier}_autre_adresse`]: { voie: '8 Rue Denfert-Rochereau', codePostal: '92600', commune: 'Asnières-sur-Seine' }, [`annexe_${cellier}_autre_etage`]: '-1' }),
      null, 'itest', 'vitest']);
    expect(dep.rows[0]!.r).toBe('ok');
    await traiterReponsesEnAttente(deps);
    const lot = async (id: number) => (await query<Record<string, string | null>>('SELECT adresse, code_postal, commune, etage FROM gestion_annuaire_lot WHERE id = $1', [id])).rows[0]!;
    expect(await lot(cellier)).toEqual({ adresse: '8 Rue Denfert-Rochereau', code_postal: '92600', commune: 'Asnières-sur-Seine', etage: '-1' });
    expect(await lot(parking)).toMatchObject({ adresse: null, etage: null });
    expect((await lot(b.data.logementId)).etage).toBeNull();
    const etats = (await query<{ cle: string; etat: string }>('SELECT cle, etat FROM location_complement_champ WHERE demande_id = $1 ORDER BY cle', [r.data.demandeId])).rows;
    expect(Object.fromEntries(etats.map((x) => [x.cle, x.etat]))).toMatchObject({ [`annexe_${cellier}_autre_adresse`]: 'recu', [`annexe_${cellier}_autre_etage`]: 'recu',
      [`annexe_${parking}_parking_adresse`]: 'demande' });
  });
});
