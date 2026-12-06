import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; DÉCISION 4) — la VRAIE route GET /api/admin/mon-espace/taux, base simulée (lecture seule : rien n'est
 * écrit). « Le serveur n'envoie plus la liste des taux de tous les collègues à l'ouverture de la page : il renvoie seulement le taux du collègue
 * choisi, au moment du choix, et uniquement si l'utilisateur connecté a le droit de créer ce compromis. »
 *   · ACCÈS BLOQUÉ : sans le droit « Mon espace », hors de sa structure, sur un n° de mandat déjà pris, sans n°, sans structure, pour un compte
 *     que le formulaire ne propose pas — aucun taux ne sort, et la liste des comptes n'est même pas lue quand la garde refuse ;
 *   · UTILISATEUR AUTORISÉ : un seul taux, celui du collègue choisi ; rien d'autre dans la réponse.
 */
const h = vi.hoisted(() => ({ garde: vi.fn(), role: 'collaborateur', statut: null as string | null, mandat: true, prise: null as unknown, lireNegociateurs: vi.fn(),
  periodes: [] as { societe: string; depuis: string }[] }));
vi.mock('../../../../../lib/mon-espace/garde', () => ({ exigerMonEspace: h.garde }));
// le compte connecté, relu en base : son rôle, et son statut (« observateur » : lecture seule)
vi.mock('../../../../../lib/db/client', () => ({ query: async () => ({ rows: [{ role: h.role, statut: h.statut }] }) }));
vi.mock('../../../../../lib/admin/schemaDroits', () => ({ mandatDisponible: async () => h.mandat, repartitionDisponible: async () => true,
  personneTypeDisponible: async () => true, prixVenteDisponible: async () => true, uniteCommissionDisponible: async () => true }));
vi.mock('../../../../../lib/transaction/repo', () => ({ enregistrerDossier: vi.fn(), lireNegociateurs: h.lireNegociateurs, lireVentes: async () => [],
  lirePeriodesSociete: async (ids: number[]) => new Map(ids.map((id) => [id, h.periodes])) }));
vi.mock('../../../../../lib/transaction/mandatRepo', async (orig) => ({ ...(await orig<object>()), venteDuMandat: async () => h.prise }));

import { GET } from './route';
import { MOTIF_CREATION_SANS_449, motifStructureImposee } from '../../../../../lib/mon-espace/creation';
import { MOTIF_TAUX_COLLEGUE_INCONNU, MOTIF_TAUX_LECTURE_SEULE, MOTIF_TAUX_MANDAT_OBLIGATOIRE, MOTIF_TAUX_MANDAT_PRIS } from '../../../../../lib/mon-espace/creationRepo';

// Les comptes tels que la base les rend (données fictives) : Marc 47 %, Paul sans taux, Zoé non commissionnée (son profil porte 22,5 %),
// un compte désactivé (33 %), et moi (Léa, n° 5, 61 %).
const COMPTES = [
  { id: 5, nom: 'Léa MARTIN', societe: 'criterimmo', actif: true, commissionne: true, tauxCommission: 61, periodes: [] },
  { id: 6, nom: 'Paul BERNARD', societe: 'criterimmo', actif: true, commissionne: true, periodes: [] },
  { id: 7, nom: 'Marc DURAND', societe: 'macj', actif: true, commissionne: true, tauxCommission: 47, periodes: [] },
  { id: 8, nom: 'Zoé PETIT', societe: 'macj', actif: true, commissionne: false, tauxCommission: 22.5, periodes: [] },
  { id: 9, nom: 'Ancien COMPTE', societe: 'macj', actif: false, commissionne: true, tauxCommission: 33, periodes: [] },
];
const lire = async (q: Record<string, string>) => {
  const r = await GET(new Request(`http://local/api/admin/mon-espace/taux?${new URLSearchParams(q).toString()}`));
  const texte = await r.text();
  return { status: r.status, cache: r.headers.get('cache-control'), texte, corps: JSON.parse(texte) as { etat?: string; motif?: string; erreur?: string; data?: unknown } };
};
const BON = { societe: 'criterimmo', numero: 'M-42', negociateur: '7' };
/** Aucun taux d'aucun compte dans un refus. */
const sansAucunTaux = (texte: string): void => { expect(texte).not.toMatch(/47|61|22[.,]5|33/); };

beforeEach(() => {
  h.garde.mockReset().mockResolvedValue({ auteurId: 5 }); h.role = 'collaborateur'; h.statut = null; h.mandat = true; h.prise = null; h.periodes = [];
  h.lireNegociateurs.mockReset().mockResolvedValue(COMPTES);
});

describe('🔴 GET /api/admin/mon-espace/taux — UTILISATEUR AUTORISÉ : le taux du collègue choisi, au moment du choix', () => {
  it('ma structure, un n° de mandat libre, un collègue de la liste : SON taux, et rien d’autre dans la réponse', async () => {
    const r = await lire(BON);
    expect(r.status).toBe(200);
    expect(r.corps).toEqual({ etat: 'ok', data: { id: 7, tauxCommission: 47 } });
    // ni mon taux, ni celui d'un autre collègue, ni un nom, ni une structure
    expect(r.texte).not.toMatch(/61|22[.,]5|33|Marc|Léa|macj/);
    expect(r.cache).toBe('private, no-store');
  });

  it('collègue sans taux dans son profil : null (le champ s’ouvre vide, « aucun taux n’est renseigné », comme avant)', async () => {
    expect((await lire({ ...BON, negociateur: '6' })).corps).toEqual({ etat: 'ok', data: { id: 6, tauxCommission: null } });
  });

  it('collègue NON COMMISSIONNÉ : null — l’écran affiche « Non commissionné », jamais son taux : il ne sort pas', async () => {
    const r = await lire({ ...BON, negociateur: '8' });
    expect(r.corps).toEqual({ etat: 'ok', data: { id: 8, tauxCommission: null } });
    expect(r.texte).not.toMatch(/22[.,]5/);
  });

  it('mon propre compte : mon taux (il est déjà dans ma page)', async () => {
    expect((await lire({ ...BON, negociateur: '5' })).corps).toEqual({ etat: 'ok', data: { id: 5, tauxCommission: 61 } });
  });

  it('un administrateur (mode agence) : les deux structures ; un compte rattaché aux deux, ou sans rattachement enregistré : de même', async () => {
    h.role = 'administrateur'; h.periodes = [{ societe: 'criterimmo', depuis: '2020-01-01' }];
    for (const societe of ['criterimmo', 'macj']) expect((await lire({ ...BON, societe })).corps).toEqual({ etat: 'ok', data: { id: 7, tauxCommission: 47 } });
    h.role = 'collaborateur';
    for (const periodes of [[], [{ societe: 'les_deux', depuis: '2020-01-01' }]]) {
      h.periodes = periodes;
      for (const societe of ['criterimmo', 'macj']) expect((await lire({ ...BON, societe })).status, `${societe} ${JSON.stringify(periodes)}`).toBe(200);
    }
  });

  it('le n° de mandat est lu par la règle unique (espaces de bord, casse) ; le collègue par son identifiant exact', async () => {
    expect((await lire({ ...BON, numero: '  m-42 ' })).status).toBe(200);
    expect(h.lireNegociateurs).toHaveBeenCalledTimes(1);
  });
});

describe('🔴 GET /api/admin/mon-espace/taux — ACCÈS BLOQUÉ : sans le droit de créer ce compromis, aucun taux', () => {
  it('sans le droit « Mon espace » : le refus de la garde, tel quel — et la liste des comptes n’est même pas lue', async () => {
    h.garde.mockResolvedValue({ refus: Response.json({ erreur: 'ACCES_REVOQUE' }, { status: 403 }) });
    const r = await lire(BON);
    expect([r.status, r.corps]).toEqual([403, { erreur: 'ACCES_REVOQUE' }]);
    expect(h.lireNegociateurs).not.toHaveBeenCalled();
    sansAucunTaux(r.texte);
  });

  it('session sans identité (auteur inconnu) : 403, rien n’est lu', async () => {
    h.garde.mockResolvedValue({ auteurId: null });
    const r = await lire(BON);
    expect([r.status, r.corps]).toEqual([403, { erreur: 'ACCES_REVOQUE' }]);
    expect(h.lireNegociateurs).not.toHaveBeenCalled();
  });

  it('un compte en LECTURE SEULE (observateur) ne crée aucun compromis — le garde central lui refuse toute écriture : aucun taux pour lui (403), collaborateur ou administrateur ; les autres statuts : accordé', async () => {
    for (const role of ['collaborateur', 'administrateur']) {
      h.role = role; h.statut = 'observateur';
      const r = await lire(BON);
      expect([r.status, r.corps], role).toEqual([403, { etat: 'refus', motif: MOTIF_TAUX_LECTURE_SEULE }]);
      sansAucunTaux(r.texte);
    }
    expect(h.lireNegociateurs).not.toHaveBeenCalled();
    h.role = 'collaborateur';
    for (const statut of ['associe', 'salarie', 'independant', null]) { h.statut = statut; expect((await lire(BON)).status, String(statut)).toBe(200); }
  });

  it('🔴 décision 12 — collaborateur rattaché à CRITERIMMO seule : le taux d’un compromis MACJ est refusé (403, le motif de la création) ; dans sa structure : accordé', async () => {
    h.periodes = [{ societe: 'criterimmo', depuis: '2020-01-01' }];
    const r = await lire({ ...BON, societe: 'macj' });
    expect([r.status, r.corps]).toEqual([403, { etat: 'refus', motif: motifStructureImposee('CRITERIMMO') }]);
    sansAucunTaux(r.texte);
    expect(h.lireNegociateurs).not.toHaveBeenCalled(); // (les comptes et leurs taux ne sont pas même lus en base)
    expect((await lire(BON)).status).toBe(200);
  });

  it('n° de mandat déjà pris dans la structure (on n’y crée pas, on « rejoint » — commissions non visibles) : 422, sans rien dire de la vente', async () => {
    h.prise = { id: 3, societe: 'criterimmo', numero: 'M-42', libelle: 'DUPONT / MARTIN', statut: 'compromis', dateCompromis: '2026-11-02', dateActe: null, adresseBien: '1 rue X' };
    const r = await lire(BON);
    expect([r.status, r.corps]).toEqual([422, { etat: 'refus', motif: MOTIF_TAUX_MANDAT_PRIS }]);
    expect(r.texte).not.toMatch(/DUPONT|rue X|2026-11-02/);
    sansAucunTaux(r.texte);
    expect(h.lireNegociateurs).not.toHaveBeenCalled();
  });

  it('sans n° de mandat, n° illisible ou trop long, sans structure, structure inconnue : 422 — la liste des comptes n’est pas lue', async () => {
    expect([(await lire({ societe: 'criterimmo', negociateur: '7' })).status, (await lire({ ...BON, numero: '   ' })).corps.motif]).toEqual([422, MOTIF_TAUX_MANDAT_OBLIGATOIRE]);
    expect((await lire({ ...BON, numero: '---' })).status).toBe(422);
    expect((await lire({ ...BON, numero: 'M'.repeat(41) })).status).toBe(422);
    expect((await lire({ numero: 'M-42', negociateur: '7' })).status).toBe(422);
    expect((await lire({ ...BON, societe: 'autre' })).status).toBe(422);
    expect(h.lireNegociateurs).not.toHaveBeenCalled();
  });

  it('sans la migration 449 (aucune création possible) : 422, le motif de la création', async () => {
    h.mandat = false;
    const r = await lire(BON);
    expect([r.status, r.corps.motif]).toEqual([422, MOTIF_CREATION_SANS_449]);
    sansAucunTaux(r.texte);
    expect(h.lireNegociateurs).not.toHaveBeenCalled();
  });

  it('un compte que le formulaire ne propose pas — désactivé, inconnu — : 404, jamais son taux', async () => {
    for (const negociateur of ['9', '4242']) {
      const r = await lire({ ...BON, negociateur });
      expect([r.status, r.corps], negociateur).toEqual([404, { etat: 'refus', motif: MOTIF_TAUX_COLLEGUE_INCONNU }]);
      sansAucunTaux(r.texte);
    }
  });

  it('identifiant illisible (texte, négatif, zéro, décimal, plusieurs, injection) : 422 — rien n’est lu, aucun nombre « lu au mieux »', async () => {
    for (const negociateur of ['', 'abc', '-7', '0', '7.5', '7,8', '7 OR 1=1', '7;8', '07', '1e3', ' 7', '9999999999']) {
      const r = await lire({ ...BON, negociateur });
      expect([r.status, r.corps.motif], JSON.stringify(negociateur)).toEqual([422, MOTIF_TAUX_COLLEGUE_INCONNU]);
    }
    expect(h.lireNegociateurs).not.toHaveBeenCalled();
  });

  it('la base ne répond pas : 500 « Lecture impossible » — jamais un « non renseigné » qui mentirait', async () => {
    h.lireNegociateurs.mockRejectedValue(new Error('connexion refusée'));
    const muet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await lire(BON);
    expect([r.status, r.corps]).toEqual([500, { etat: 'erreur', message: 'Lecture impossible.' }]);
    muet.mockRestore();
  });

  it('une seule lecture ne rend jamais plus d’un compte : la réponse ne porte que deux champs', async () => {
    for (const negociateur of ['5', '6', '7', '8']) {
      const d = (await lire({ ...BON, negociateur })).corps.data as Record<string, unknown>;
      expect(Object.keys(d).sort()).toEqual(['id', 'tauxCommission']);
    }
  });
});
