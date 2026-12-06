import { describe, expect, it, vi } from 'vitest';

/**
 * 🔴 Arno (05/11/2026, PRODUCTION) — la réponse des références du formulaire de compromis de « Mon espace » porte TOUJOURS ses quatre listes,
 * en tableaux : `negociateurs`, `apporteurs`, `collegues`, `personnes`. Les deux dernières avaient glissé dans un commentaire (lots D29 / D38) :
 * absentes de la réponse, elles faisaient tomber la page au choix du côté. Dépôts simulés : aucune base.
 */
vi.mock('../admin/schemaDroits', () => ({ mandatDisponible: async () => true, personneTypeDisponible: async () => true, prixVenteDisponible: async () => true,
  repartitionDisponible: async () => true, uniteCommissionDisponible: async () => true }));
vi.mock('../transaction/repo', () => ({
  lireNegociateurs: async () => [
    { id: 5, nom: 'Léa', societe: 'criterimmo', actif: true },
    { id: 6, nom: 'Parti', societe: 'macj', actif: false },
    // (06/12/2026) un compte tel que la base le rend : historique des structures, statut, commissionné, taux du profil
    { id: 7, nom: 'Marc DURAND', societe: 'les_deux', actif: true, statut: 'associe', commissionne: true, tauxCommission: 47,
      periodes: [{ societe: 'macj', depuis: '2019-01-01', jusqua: '2024-12-31' }, { societe: 'les_deux', depuis: '2025-01-01', jusqua: null }] },
    { id: 8, nom: 'Zoé SALARIÉE', societe: 'macj', actif: true, statut: 'salarie', commissionne: false, periodes: [{ societe: 'macj', depuis: '2026-01-01', jusqua: null }] },
  ],
  lirePeriodesSociete: async () => new Map(), lireVentes: async () => [], enregistrerDossier: vi.fn(),
}));
vi.mock('./apporteursRepo', () => ({ lireMesApporteurs: async () => ({
  apporteurs: [{ id: 1, fiche: { nom: 'DURAND', statutTva: 'particulier' }, recherche: 'durand', libelle: 'DURAND', interne: false }],
  collegues: [{ id: 5, libelle: 'Léa MARTIN' }] }) }));
vi.mock('./compteRepo', () => ({ estAdministrateur: async () => false }));
vi.mock('../db/client', () => ({ query: vi.fn(async () => ({ rows: [] })) }));
const { referencesMonEspace, negociateurDuFormulaire } = await import('./creationRepo');
const { avecTauxDuProfil, changerNegociateur, partiesPour } = await import('../../(admin)/admin/(protected)/transaction/Repartition');

describe('🔴 les références de « Mon espace » : les quatre listes, toujours', () => {
  it('negociateurs (actifs), apporteurs, collegues ET personnes — des tableaux', async () => {
    const r = await referencesMonEspace(5, false, '2026-11-05');
    for (const cle of ['negociateurs', 'apporteurs', 'collegues', 'personnes']) expect(Array.isArray(r[cle]), cle).toBe(true);
    expect(r.collegues).toEqual([{ id: 5, libelle: 'Léa MARTIN' }]);
    expect(r.personnes).toEqual([]);
    expect((r.negociateurs as { id: number }[]).map((n) => n.id)).toEqual([5, 7, 8]);
  });
});

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E10) — la réponse portait l'objet entier de chaque compte actif : l'historique daté de ses
 * rattachements (`periodes`), son statut (associé, salarié, indépendant) et `actif`, qu'aucun écran de « Mon espace » ne lit.
 */
describe('🔴 les références ne portent d’un négociateur que ce que le formulaire lit', () => {
  const COMPLETS = [
    { id: 7, nom: 'Marc DURAND', societe: 'les_deux' as const, actif: true, statut: 'associe' as const, commissionne: true, tauxCommission: 47,
      periodes: [{ societe: 'macj' as const, depuis: '2019-01-01', jusqua: '2024-12-31' }] },
    { id: 8, nom: 'Zoé SALARIÉE', societe: 'macj' as const, actif: true, statut: 'salarie' as const, commissionne: false, periodes: [] },
    { id: 9, nom: 'Sans taux', societe: 'criterimmo' as const, actif: true, statut: null, commissionne: true, periodes: [] },
    { id: 10, nom: 'Sans structure', societe: null, actif: true, periodes: [] },
  ];

  it('ACCÈS BLOQUÉ : ni l’historique des structures, ni le statut, ni « actif » ne sortent — pour un collaborateur comme pour un administrateur', async () => {
    for (const administrateur of [false, true]) {
      const r = await referencesMonEspace(5, administrateur, '2026-12-06');
      for (const n of r.negociateurs as Record<string, unknown>[]) {
        expect(Object.keys(n).every((k) => ['id', 'nom', 'societe', 'commissionne', 'tauxCommission'].includes(k)), JSON.stringify(n)).toBe(true);
        for (const interdit of ['periodes', 'statut', 'actif']) expect(n).not.toHaveProperty(interdit);
      }
      expect(JSON.stringify(r.negociateurs)).not.toMatch(/2019-01-01|associe|salarie/);
    }
  });

  it('les cinq champs lus sont rendus tels quels (un taux absent reste absent : « à saisir »)', async () => {
    const r = await referencesMonEspace(5, false, '2026-12-06');
    expect(r.negociateurs).toEqual([
      { id: 5, nom: 'Léa', societe: 'criterimmo' },
      { id: 7, nom: 'Marc DURAND', societe: 'les_deux', commissionne: true, tauxCommission: 47 },
      { id: 8, nom: 'Zoé SALARIÉE', societe: 'macj', commissionne: false },
    ]);
  });

  it('ÉCRAN INCHANGÉ : le formulaire calcule le MÊME état avec la réponse réduite qu’avec la réponse entière (côtés, structure, taux pré-rempli)', () => {
    const reduits = COMPLETS.map((n) => negociateurDuFormulaire(n as never));
    for (const [entree, sortie] of [[7, 8], [8, 7], [9, 10], [7, 7], [10, null], [null, 9]] as [number | null, number | null][]) {
      expect(partiesPour(reduits, entree, sortie), `parties ${entree}/${sortie}`).toEqual(partiesPour(COMPLETS, entree, sortie));
      const depart = { entreeId: null, sortieId: null, parties: [], apporteurId: null, apporteurNom: '', retro: '', retroUnite: 'ttc' as const,
        commissions: { entree: { montant: '', unite: 'ht' as const, taux: '' }, sortie: { montant: '', unite: 'ht' as const, taux: '' } } };
      const etat = (negos: typeof reduits) => {
        let e = changerNegociateur(depart as never, 'entree', entree, negos);
        e = changerNegociateur(e, 'sortie', sortie, negos);
        return avecTauxDuProfil(avecTauxDuProfil(e, 'entree', negos), 'sortie', negos);
      };
      expect(etat(reduits), `état ${entree}/${sortie}`).toEqual(etat(COMPLETS as never));
      // le pré-remplissage est bien exercé : le taux du profil de Marc (47 %) arrive dans le champ du côté où on le choisit, et là seulement
      const c = etat(reduits).commissions!;
      expect(c.entree.taux, `taux entrée ${entree}`).toBe(entree === 7 ? '47' : '');
      expect(c.sortie.taux, `taux sortie ${sortie}`).toBe(sortie === 7 ? '47' : '');
    }
  });

  it('le taux d’un collègue reste envoyé : il est AFFICHÉ (pré-remplissage du 07/11/2026) — le retirer viderait son champ', () => {
    expect(negociateurDuFormulaire(COMPLETS[0] as never)).toEqual({ id: 7, nom: 'Marc DURAND', societe: 'les_deux', commissionne: true, tauxCommission: 47 });
  });
});
