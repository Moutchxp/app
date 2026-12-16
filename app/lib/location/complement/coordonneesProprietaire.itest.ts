import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { query } from '../../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../../db/essaiAnnule';

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 10h21) LA COLONNE « PROPRIÉTAIRE » DE LA LIGNE DÉPLIÉE — EN BASE, ANNULÉ ══════════════════════════════════════════════
 * « Je veux que lorsque l'on déploie totalement une ligne propriétaire, on puisse aussi y voir les coordonnées du propriétaire : téléphone et mail. »
 * Les requêtes RÉELLES (`proprietairesDesBiens`, `contactsDesPersonnes`) contre le vrai schéma : la colonne de chaque demande montre les MÊMES
 * personnes, dans le MÊME ordre, avec les MÊMES coordonnées que la fiche du bien (`ficheLot`) — un propriétaire avec téléphone et e-mail, un sans
 * téléphone, deux copropriétaires (le destinataire marqué).
 * Lancer sur la RECETTE : `DATABASE_URL=…/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`.
 * Tout passe dans UNE transaction annulée (`ouvrirEssaiAnnule`) ; aucun mail ne part (envoi simulé). Données d'essai : « _TEST COORDONNEES ».
 */
vi.mock('./publicRepo', () => ({ complementDisponible: () => true }));
vi.mock('../mailPortefeuilleRepo', () => ({ emailDeLAuteur: async () => ({ email: 'collegue@exemple.test', nom: 'Collègue' }) }));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));

import { creerBienComplet, creerProprietaires } from '../creationBienRepo';
import { creerDemande } from './demandeRepo';
import { lireSuivi } from './suiviRepo';
import { ficheLot } from '../../gestion/annuaireRepo';
import { marquerDestinataire } from './proprietairesDemande';

const AUTEUR = { id: null, libelle: '_TEST COORDONNEES itest' };
let essai: EssaiAnnule | null = null;
const envoyes: string[][] = [];
const deps = { envoyer: async (m: { a: string[] }) => { envoyes.push(m.a); return { ok: true as const, a: m.a, redirige: false }; }, signature: async () => '' };

beforeAll(async () => {
  essai = await ouvrirEssaiAnnule();
  const { rows: [b] } = await query<{ b: string }>('SELECT current_database() AS b');
  if (b?.b !== 'svav_recette' && !String(b?.b).startsWith('svav_test')) throw new Error(`⛔ base « ${b?.b} » : la recette ou une base d’essai seulement`);
});
afterAll(async () => { await essai?.annuler(); });

describe('la colonne « Propriétaire » (base de recette, transaction annulée)', () => {
  it('les personnes, l’ordre et les coordonnées de la fiche du bien ; le destinataire marqué quand ils sont plusieurs', async () => {
    const S = Date.now().toString(36);
    const p = await creerProprietaires({ enGestion: false, numeroMandatTransaction: 'MT itest', origine: { origine: 'inconnue' }, cartes: [
      { nom: `_TEST COORDONNEES A ${S}`, civilite: 'M.', coordonnees: [{ sorte: 'telephone' as const, valeur: '06 41 41 41 41', libelle: 'Mobile' },
        { sorte: 'email' as const, valeur: `coord.a.${S}@exemple.test`, libelle: 'E-mail' }] },
      { nom: `_TEST COORDONNEES B ${S}`, civilite: 'Mme', coordonnees: [{ sorte: 'email' as const, valeur: `coord.b.${S}@exemple.test`, libelle: 'E-mail' }] },
    ] }, AUTEUR);
    if (p.etat !== 'ok') throw new Error(JSON.stringify(p));
    const [idA, idB] = [p.data.ids[0]!, p.data.ids[1]!];
    const bien = async (ids: number[], n: number) => {
      const b = await creerBienComplet({ proprietaireIds: ids, logement: { adresse: `${n} rue _TEST COORDONNEES ${S}`, codePostal: '75011', commune: 'Paris', famille: 'logement',
        typeLogement: 'studio', adresseSaisie: { nature: 'hors_liste', horsListeConfirme: true } }, annexes: [] }, AUTEUR);
      if (b.etat !== 'ok') throw new Error(JSON.stringify(b));
      return b.data.logementId;
    };
    const demande = async (lotId: number, destinataire: number) => {
      const r = await creerDemande({ lotId, destinataire: { id: destinataire }, email: null, champs: ['etage'], rythmeJours: 2, relancesMax: 5, message: null },
        AUTEUR, { ...deps, disponible: () => true });
      if (r.etat !== 'ok') throw new Error(JSON.stringify(r));
      return r.data.demandeId;
    };
    const lotCopro = await bien([idA, idB], 11);
    const lotA = await bien([idA], 13);
    const lotB = await bien([idB], 15);
    const dCopro = await demande(lotCopro, idB);
    const dA = await demande(lotA, idA);
    const dB = await demande(lotB, idB);

    const suivi = await lireSuivi(`_TEST COORDONNEES`);
    const colonne = (id: number) => suivi.demandes.find((d) => d.id === id)!.proprietaires!;
    const fiche = async (lotId: number) => {
      const f = await ficheLot(lotId);
      if (f.etat !== 'ok') throw new Error(JSON.stringify(f));
      return f.data.proprietaires.filter((x) => !x.archive);
    };
    const pareilQueLaFiche = async (id: number, lotId: number) => {
      const c = colonne(id); const f = await fiche(lotId);
      expect(c.map((x) => x.id)).toEqual(f.map((x) => x.id));
      expect(c.map((x) => x.nom)).toEqual(f.map((x) => x.nomAffiche.trim()));
      expect(c.map((x) => x.coordonnees)).toEqual(f.map((x) => x.contacts));
      return c;
    };

    // deux copropriétaires : tous les deux, comme la fiche ; la demande est partie à B, marquée ; A a téléphone et e-mail, B n'a pas de téléphone
    const copro = await pareilQueLaFiche(dCopro, lotCopro);
    expect(copro.map((x) => x.id).sort()).toEqual([idA, idB].sort());
    expect(copro.filter((x) => marquerDestinataire(copro, x)).map((x) => x.id)).toEqual([idB]);
    expect(copro.find((x) => x.id === idA)!.coordonnees.map((c) => [c.sorte, c.affichage])).toEqual([['telephone', '06 41 41 41 41'], ['email', `coord.a.${S}@exemple.test`]]);
    expect(copro.find((x) => x.id === idB)!.coordonnees.map((c) => c.sorte)).toEqual(['email']);

    // un propriétaire avec téléphone ET e-mail, seul sur son bien : lui seul, destinataire, sans marque
    const seulA = await pareilQueLaFiche(dA, lotA);
    expect(seulA.map((x) => [x.id, x.destinataire, marquerDestinataire(seulA, x)])).toEqual([[idA, true, false]]);
    expect(seulA[0]!.coordonnees.map((c) => c.sorte)).toEqual(['telephone', 'email']);

    // un propriétaire SANS téléphone : son e-mail seulement
    const seulB = await pareilQueLaFiche(dB, lotB);
    expect(seulB.map((x) => x.id)).toEqual([idB]);
    expect(seulB[0]!.coordonnees.map((c) => c.sorte)).toEqual(['email']);

    // les seuls « envois » sont ceux, SIMULÉS, des demandes de l'essai (aucun mail réel) : vers les adresses d'essai
    expect(envoyes.flat().every((a) => a.endsWith('@exemple.test'))).toBe(true);
  });
});
