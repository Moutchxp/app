import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query, withTransaction } from '../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../db/essaiAnnule';
import { creerBienComplet, creerProprietaires } from '../location/creationBienRepo';
import { ajouterOccupantDans, creerPersonne } from './annuaireEditionRepo';
import { ficheLocataire, indicesParEmail } from './annuaireRepo';
import { detacherAnnexe } from '../location/entretienAnnexeRepo';
import { repartirLogementsDuLocataire, titreAnnexe } from './logementsDuLocataire';

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 11h50) LE CAS DU LOCATAIRE 549 DE LA PRODUCTION, REJOUÉ EN BASE — TRANSACTION ANNULÉE ═══════════════════════════════════
 * « Il n'y a qu'un seul bien principal avec 2 annexes et le système affiche 3 cadres de logements alors qu'il n'y en a qu'un seul avec ses annexes. »
 * Le chemin réel : « Nouveau bien » (un logement + une cave + un parking, `creerBienComplet`), puis l'entrée du locataire sur les TROIS lots — une
 * occupation par lot, comme le bail de la Location (`ajouterOccupantDans`, la primitive de `creerLocatairesSurBien`). Sur le vrai schéma : la fiche locataire
 * (`ficheLocataire`) porte le type et le lien d'annexe ; la répartition de l'écran donne UN logement, les deux annexes dans son cadre ; l'encart de la
 * boîte compte UN logement ; détachée, la cave passe dans « Ses annexes » (« Annexe · Cave »).
 * Lancer sur la RECETTE : `DATABASE_URL=…/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`.
 * Tout passe dans UNE transaction annulée (`ouvrirEssaiAnnule`) ; aucun mail, aucun Drive. Données d'essai : « _TEST ANNEXES ».
 */
const AUTEUR = { id: null, libelle: '_TEST ANNEXES itest' };
let essai: EssaiAnnule | null = null;
beforeAll(async () => {
  essai = await ouvrirEssaiAnnule();
  const { rows: [b] } = await query<{ b: string }>('SELECT current_database() AS b');
  if (b?.b !== 'svav_recette' && !String(b?.b).startsWith('svav_test')) throw new Error(`⛔ base « ${b?.b} » : la recette ou une base d’essai seulement`);
});
afterAll(async () => { await essai?.annuler(); });

describe('un logement + ses annexes = UN cadre (base de recette, transaction annulée)', () => {
  it('le cas du 549 : trois occupations, un seul logement ; détachée, la cave passe dans « Ses annexes » ; un garage loué seul est une annexe', async () => {
    const S = Date.now().toString(36);
    const p = await creerProprietaires({ enGestion: false, numeroMandatTransaction: 'MT itest', origine: { origine: 'inconnue' }, cartes: [{ nom: `_TEST ANNEXES Proprio ${S}`, civilite: 'M.',
      coordonnees: [{ sorte: 'telephone' as const, valeur: '06 51 51 51 51', libelle: 'Mobile' }, { sorte: 'email' as const, valeur: `annexes.proprio.${S}@exemple.test`, libelle: 'E-mail' }] }] }, AUTEUR);
    if (p.etat !== 'ok') throw new Error(JSON.stringify(p));
    const b = await creerBienComplet({ proprietaireIds: [p.data.ids[0]!], logement: { adresse: `12 rue _TEST ANNEXES ${S}`, codePostal: '92400', commune: 'Courbevoie', famille: 'logement',
      typeLogement: 'studio', adresseSaisie: { nature: 'hors_liste', horsListeConfirme: true } }, annexes: [{ categorie: 'cave', porte: '191' }, { categorie: 'parking', porte: '119' }] }, AUTEUR);
    if (b.etat !== 'ok') throw new Error(JSON.stringify(b));
    const logement = b.data.logementId; const [cave, parking] = [b.data.annexes[0]!, b.data.annexes[1]!];
    const l = await creerPersonne('locataire', { nom: `_TEST ANNEXES Locataire ${S}`, coordonnees: [{ sorte: 'email' as const, valeur: `annexes.locataire.${S}@exemple.test`, libelle: 'E-mail' }] }, AUTEUR);
    if (l.etat !== 'ok') throw new Error(JSON.stringify(l));
    const locataire = l.data.id;
    // l'entrée du locataire sur les trois lots, une occupation chacun (le bail de la Location)
    await withTransaction(async (q) => { for (const lot of [logement, cave, parking]) await ajouterOccupantDans(q, lot, locataire, '2026-12-15', AUTEUR); });

    const lire = async () => {
      const f = await ficheLocataire(locataire);
      if (f.etat !== 'ok') throw new Error(JSON.stringify(f));
      return repartirLogementsDuLocataire(f.data.logements.filter((o) => o.encours));
    };
    const r = await lire();
    expect(r.logements.map((o) => o.lotId)).toEqual([logement]);
    expect(r.rangees.map((o) => o.lotId).sort((x, y) => x! - y!)).toEqual([cave, parking].sort((x, y) => x - y));
    expect(r.annexes).toEqual([]);
    expect(r.rangees.every((o) => o.annexeDe === logement && o.detachee === false)).toBe(true);
    expect(r.rangees.map((o) => o.categorie).sort()).toEqual(['cave', 'parking']);
    // l'encart de la boîte : UN logement pour le locataire, UN bien pour le propriétaire (ses annexes rattachées ne comptent pas)
    const indices = await indicesParEmail([`annexes.locataire.${S}@exemple.test`, `annexes.proprio.${S}@exemple.test`]);
    if (indices.etat !== 'ok') throw new Error(JSON.stringify(indices));
    expect(indices.data.map((i) => [i.role, i.nbLogements]).sort()).toEqual([['locataire', 1], ['proprietaire', 1]]);
    expect(indices.data.every((i) => i.logement?.startsWith(`12 rue _TEST ANNEXES ${S}`))).toBe(true);

    // « Détacher » (le bouton existant) : la cave devient un bien à part entière — sur la fiche du locataire, dans « Ses annexes »
    const d = await detacherAnnexe(cave, true, AUTEUR);
    expect(d.etat).toBe('ok');
    const r2 = await lire();
    expect(r2.logements.map((o) => o.lotId)).toEqual([logement]);
    expect(r2.annexes.map((o) => [o.lotId, titreAnnexe(o)])).toEqual([[cave, 'Annexe · Cave']]);
    expect(r2.rangees.map((o) => o.lotId)).toEqual([parking]);

    // un garage de l'import loué seul (catégorie vide, nature « Garage ») : une annexe, jamais un logement
    const { rows: [g] } = await query<{ id: string }>(`SELECT id::text FROM gestion_annuaire_lot WHERE categorie IS NULL AND nature ILIKE 'garage'
      AND NOT EXISTS (SELECT 1 FROM gestion_lot_annexe ax WHERE ax.annexe_id = gestion_annuaire_lot.id) ORDER BY id LIMIT 1`);
    if (g !== undefined) {
      await withTransaction(async (q) => { await ajouterOccupantDans(q, Number(g.id), locataire, '2026-12-15', AUTEUR); });
      const r3 = await lire();
      expect(r3.annexes.map((o) => [o.lotId, titreAnnexe(o)])).toContainEqual([Number(g.id), 'Annexe · Garage']);
      expect(r3.logements.map((o) => o.lotId)).toEqual([logement]);
    }
  });
});
