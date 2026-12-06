import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴 Arno (05/11/2026, PRODUCTION) — la réponse des références du formulaire de compromis de « Mon espace » porte TOUJOURS ses quatre listes,
 * en tableaux : `negociateurs`, `apporteurs`, `collegues`, `personnes`. Les deux dernières avaient glissé dans un commentaire (lots D29 / D38) :
 * absentes de la réponse, elles faisaient tomber la page au choix du côté. Dépôts simulés : aucune base.
 */
// (06/12/2026) les comptes tels que la base les rend : historique des structures, statut, commissionné, taux du profil
const COMPTES = [
  { id: 5, nom: 'Léa', societe: 'criterimmo', actif: true },
  { id: 6, nom: 'Parti', societe: 'macj', actif: false, tauxCommission: 33 },
  { id: 7, nom: 'Marc DURAND', societe: 'les_deux', actif: true, statut: 'associe', commissionne: true, tauxCommission: 47,
    periodes: [{ societe: 'macj', depuis: '2019-01-01', jusqua: '2024-12-31' }, { societe: 'les_deux', depuis: '2025-01-01', jusqua: null }] },
  // une administratrice NON COMMISSIONNÉE dont le profil porte pourtant un taux : l'écran affiche « Non commissionné », jamais ce taux
  { id: 8, nom: 'Zoé SALARIÉE', societe: 'macj', actif: true, statut: 'salarie', commissionne: false, tauxCommission: 22.5, periodes: [{ societe: 'macj', depuis: '2026-01-01', jusqua: null }] },
];
const h = vi.hoisted(() => ({ comptes: [] as Record<string, unknown>[], administrateur: false, observateur: false, periodes: [] as { societe: string; depuis: string }[], mandat: true, prise: null as unknown }));
vi.mock('../admin/schemaDroits', () => ({ mandatDisponible: async () => h.mandat, personneTypeDisponible: async () => true, prixVenteDisponible: async () => true,
  repartitionDisponible: async () => true, uniteCommissionDisponible: async () => true }));
vi.mock('../transaction/repo', () => ({
  lireNegociateurs: async () => h.comptes,
  lirePeriodesSociete: async (ids: number[]) => new Map(ids.map((id) => [id, h.periodes])), lireVentes: async () => [], enregistrerDossier: vi.fn(),
}));
vi.mock('./apporteursRepo', () => ({ lireMesApporteurs: async () => ({
  apporteurs: [{ id: 1, fiche: { nom: 'DURAND', statutTva: 'particulier' }, recherche: 'durand', libelle: 'DURAND', interne: false }],
  collegues: [{ id: 5, libelle: 'Léa MARTIN' }] }) }));
vi.mock('./compteRepo', () => ({ estAdministrateur: async () => h.administrateur, estObservateur: async () => h.observateur }));
vi.mock('../transaction/mandatRepo', async (orig) => ({ ...(await orig<object>()), venteDuMandat: async () => h.prise }));
vi.mock('../db/client', () => ({ query: vi.fn(async () => ({ rows: [] })) }));
const { referencesMonEspace, negociateurDuFormulaire, tauxDuNegociateurChoisi, MOTIF_TAUX_MANDAT_PRIS, MOTIF_TAUX_COLLEGUE_INCONNU, MOTIF_TAUX_LECTURE_SEULE } = await import('./creationRepo');
const { MOTIF_CREATION_SANS_449 } = await import('./creation');
const { avecTaux, avecTauxDuProfil, changerNegociateur, partiesPour, tauxADemander } = await import('../../(admin)/admin/(protected)/transaction/Repartition');

beforeEach(() => { h.comptes = COMPTES; h.administrateur = false; h.observateur = false; h.periodes = []; h.mandat = true; h.prise = null; });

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

  it('les champs lus sont rendus tels quels ; du taux, la page ne porte que LE MIEN', async () => {
    // le compte connecté est Marc (n° 7) : son taux (47 %) pré-remplit son côté dès l'ouverture du formulaire
    expect((await referencesMonEspace(7, false, '2026-12-06')).negociateurs).toEqual([
      { id: 5, nom: 'Léa', societe: 'criterimmo' },
      { id: 7, nom: 'Marc DURAND', societe: 'les_deux', commissionne: true, tauxCommission: 47 },
      { id: 8, nom: 'Zoé SALARIÉE', societe: 'macj', commissionne: false },
    ]);
    // le compte connecté est Léa (n° 5) : le taux de Marc n'est plus dans sa page
    expect((await referencesMonEspace(5, false, '2026-12-06')).negociateurs).toEqual([
      { id: 5, nom: 'Léa', societe: 'criterimmo' },
      { id: 7, nom: 'Marc DURAND', societe: 'les_deux', commissionne: true },
      { id: 8, nom: 'Zoé SALARIÉE', societe: 'macj', commissionne: false },
    ]);
  });
});

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; DÉCISION 4) — « On garde le pré-remplissage, à l'identique à l'écran. Mais le serveur n'envoie plus la
 * liste des taux de tous les collègues à l'ouverture de la page : il renvoie seulement le taux du collègue choisi, au moment du choix, et
 * uniquement si l'utilisateur connecté a le droit de créer ce compromis. »
 */
describe('🔴 décision 4 — la page ne porte plus les taux des collègues', () => {
  it('ACCÈS BLOQUÉ : aucun taux d’un AUTRE compte dans les références — collaborateur ou administrateur, quel que soit le compte connecté', async () => {
    for (const administrateur of [false, true]) for (const moi of [5, 6, 7, 8, 999]) {
      h.administrateur = administrateur;
      const r = await referencesMonEspace(moi, administrateur, '2026-12-06');
      const avecTauxPresent = (r.negociateurs as { id: number; tauxCommission?: number }[]).filter((n) => 'tauxCommission' in n).map((n) => n.id);
      expect(avecTauxPresent.filter((id) => id !== moi), `compte ${moi}, administrateur ${administrateur}`).toEqual([]);
      // ni « 47 » (Marc) ni « 22.5 » (Zoé) ni « 33 » (compte désactivé) nulle part dans la réponse d'un autre
      const texte = JSON.stringify(r);
      if (moi !== 7) expect(texte).not.toContain('47');
      expect(texte).not.toContain('22.5');
      expect(texte).not.toContain('33');
    }
  });

  it('un compte NON COMMISSIONNÉ : son taux ne sort jamais, pas même dans sa propre page (l’écran affiche « Non commissionné »)', async () => {
    expect(negociateurDuFormulaire(COMPTES[3] as never, 8)).toEqual({ id: 8, nom: 'Zoé SALARIÉE', societe: 'macj', commissionne: false });
    expect(JSON.stringify(await referencesMonEspace(8, true, '2026-12-06'))).not.toContain('22.5');
  });

  it('UTILISATEUR AUTORISÉ : le taux du collègue choisi, lui seul — non renseigné : null ; non commissionné : null (jamais son taux) ; le mien : le mien', async () => {
    const lire = (negociateurId: number, moi = 5) => tauxDuNegociateurChoisi(moi, { societe: 'criterimmo', numero: 'M-42', negociateurId }, '2026-12-06');
    expect(await lire(7)).toEqual({ ok: true, taux: 47 });
    expect(await lire(5)).toEqual({ ok: true, taux: null });
    expect(await lire(8)).toEqual({ ok: true, taux: null });
    expect(await lire(7, 7)).toEqual({ ok: true, taux: 47 });
  });

  it('ACCÈS BLOQUÉ : sans le droit de créer CE compromis, aucun taux — autre structure (403), lecture seule (403), n° déjà pris (422), sans la 449 (422), compte hors de la liste (404)', async () => {
    const lire = (negociateurId = 7) => tauxDuNegociateurChoisi(5, { societe: 'macj', numero: 'M-42', negociateurId }, '2026-12-06');
    // rattaché à CRITERIMMO seule : un compromis MACJ ne se crée pas, son taux ne se lit pas
    h.periodes = [{ societe: 'criterimmo', depuis: '2020-01-01' }];
    expect(await lire()).toMatchObject({ ok: false, statut: 403 });
    // … un administrateur (mode agence) n'est pas tenu à une structure
    h.administrateur = true;
    expect(await lire()).toEqual({ ok: true, taux: 47 });
    h.administrateur = false; h.periodes = [];
    // un compte en lecture seule (observateur) ne crée aucun compromis — même administrateur
    for (const administrateur of [false, true]) { h.observateur = true; h.administrateur = administrateur; expect(await lire()).toEqual({ ok: false, statut: 403, motif: MOTIF_TAUX_LECTURE_SEULE }); }
    h.observateur = false; h.administrateur = false;
    // le n° est déjà pris dans la structure : on n'y crée pas de compromis (on « rejoint », commissions non visibles)
    h.prise = { id: 3, societe: 'macj', numero: 'M-42', libelle: 'DUPONT / MARTIN', statut: 'compromis', dateCompromis: null, dateActe: null, adresseBien: null };
    expect(await lire()).toEqual({ ok: false, statut: 422, motif: MOTIF_TAUX_MANDAT_PRIS });
    h.prise = null;
    h.mandat = false;
    expect(await lire()).toEqual({ ok: false, statut: 422, motif: MOTIF_CREATION_SANS_449 });
    h.mandat = true;
    // un compte désactivé, ou inconnu (un observateur n'est jamais dans la liste) : pas plus de réponse que le formulaire n'en propose
    for (const id of [6, 999]) expect(await lire(id)).toEqual({ ok: false, statut: 404, motif: MOTIF_TAUX_COLLEGUE_INCONNU });
    // aucun refus ne porte un taux
    for (const refus of [await lire(6), await lire(999)]) expect(JSON.stringify(refus)).not.toMatch(/47|33|22\.5/);
  });

  it('ÉCRAN INCHANGÉ : la page réduite + le taux lu au moment du choix donnent au formulaire le MÊME état que la liste entière d’avant (côtés, structure, taux pré-rempli)', async () => {
    const MOI = 11;
    const COMPLETS = [
      { id: 7, nom: 'Marc DURAND', societe: 'les_deux' as const, actif: true, statut: 'associe' as const, commissionne: true, tauxCommission: 47,
        periodes: [{ societe: 'macj' as const, depuis: '2019-01-01', jusqua: '2024-12-31' }] },
      { id: 8, nom: 'Zoé SALARIÉE', societe: 'macj' as const, actif: true, statut: 'salarie' as const, commissionne: false, periodes: [] },
      { id: 9, nom: 'Sans taux', societe: 'criterimmo' as const, actif: true, statut: null, commissionne: true, periodes: [] },
      { id: 10, nom: 'Sans structure', societe: null, actif: true, periodes: [] },
      { id: MOI, nom: 'Moi MÊME', societe: 'criterimmo' as const, actif: true, commissionne: true, tauxCommission: 61, periodes: [] },
    ];
    h.comptes = COMPLETS;
    const reduits = COMPLETS.map((n) => negociateurDuFormulaire(n as never, MOI));
    // ce que la page porte : mon taux, aucun autre
    expect(reduits.filter((n) => n.tauxCommission !== undefined).map((n) => n.id)).toEqual([MOI]);
    const depart = { entreeId: null, sortieId: null, parties: [], apporteurId: null, apporteurNom: '', retroTexte: '', retroUnite: 'ttc' as const,
      commissions: { entree: { texte: '', unite: 'ht' as const, taux: '' }, sortie: { texte: '', unite: 'ht' as const, taux: '' } } };
    let lectures = 0;
    for (const [entree, sortie] of [[MOI, 7], [7, MOI], [MOI, 8], [MOI, 9], [9, 10], [7, 7], [MOI, MOI], [10, null], [null, 9], [MOI, null]] as [number | null, number | null][]) {
      expect(partiesPour(reduits, entree, sortie), `parties ${entree}/${sortie}`).toEqual(partiesPour(COMPLETS, entree, sortie));
      // AVANT : la liste entière, le taux lu dans la page
      let avant = changerNegociateur(changerNegociateur(depart as never, 'entree', entree, COMPLETS), 'sortie', sortie, COMPLETS);
      avant = avecTauxDuProfil(avecTauxDuProfil(avant, 'entree', COMPLETS), 'sortie', COMPLETS);
      // APRÈS : la liste réduite ; le taux d'un collègue commissionné est demandé au serveur (la vraie fonction), le mien est dans la page
      let apres = changerNegociateur(changerNegociateur(depart as never, 'entree', entree, reduits), 'sortie', sortie, reduits);
      for (const [cote, id] of [['entree', entree], ['sortie', sortie]] as const) {
        const n = reduits.find((x) => x.id === id);
        if (tauxADemander(n)) {
          lectures++;
          const lu = await tauxDuNegociateurChoisi(MOI, { societe: 'criterimmo', numero: 'M-42', negociateurId: n.id }, '2026-12-06');
          if (!lu.ok) throw new Error(`lecture refusée pour ${n.id}`);
          apres = avecTaux(apres, cote, lu.taux);
        } else apres = avecTauxDuProfil(apres, cote, reduits);
      }
      expect(apres, `état ${entree}/${sortie}`).toEqual(avant);
      // le pré-remplissage est bien exercé : 47 % pour Marc, 61 % pour moi, vide pour les autres — du côté où on les choisit, et là seulement
      const attendu = (id: number | null): string => (id === 7 ? '47' : id === MOI ? '61' : '');
      expect([apres.commissions!.entree.taux, apres.commissions!.sortie.taux], `taux ${entree}/${sortie}`).toEqual([attendu(entree), attendu(sortie)]);
    }
    // une lecture par collègue COMMISSIONNÉ choisi ; aucune pour moi, pour une non commissionnée, pour un côté vide
    expect(lectures).toBe(9);
  });
});
