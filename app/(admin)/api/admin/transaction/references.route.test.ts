import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; DÉCISION 4) — la tuile Suivi CA envoyait aussi, dans ses références, le TAUX DE COMMISSION DU PROFIL
 * de chaque compte actif (`lireNegociateurs`), alors qu'aucun de ses écrans ne le lit : il ne sert qu'au « + Nouveau compromis » de « Mon
 * espace », qui demande désormais au serveur celui du collègue choisi, au moment du choix. La VRAIE route, dépôts simulés (rien n'est écrit).
 *   · ACCÈS BLOQUÉ : plus aucun taux de profil dans `?vue=references` ni dans `?vue=compromis` ;
 *   · ÉCRAN INCHANGÉ : tout ce que la tuile lit d'un compte (société du jour, historique des structures, statut, commissionné) est rendu tel quel.
 */
vi.mock('server-only', () => ({}));
const garde = vi.fn();
vi.mock('../../../../lib/transaction/garde', () => ({ exigerTransaction: () => garde() }));
vi.mock('../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 3, libelle: 'arno' }) }));
vi.mock('../../../../lib/admin/schemaDroits', () => ({ annulationDisponible: async () => true, interCabinetDisponible: async () => true, mandatDisponible: async () => true,
  prixVenteDisponible: async () => true, repartitionDisponible: async () => true, uniteCommissionDisponible: async () => true, personneTypeDisponible: async () => true }));
// Les comptes tels que la base les rend (données fictives) : chacun avec le taux de son profil
const COMPTES = [
  { id: 5, nom: 'Léa MARTIN', actif: true, societe: 'criterimmo', periodes: [{ societe: 'criterimmo', depuis: '2020-01-01' }], statut: 'salarie', commissionne: true, tauxCommission: 61.5 },
  { id: 7, nom: 'Marc DURAND', actif: true, societe: 'les_deux', periodes: [{ societe: 'macj', depuis: '2019-01-01' }, { societe: 'les_deux', depuis: '2025-01-01' }], statut: 'independant', commissionne: true, tauxCommission: 37.25 },
  { id: 8, nom: 'Zoé PETIT', actif: true, societe: 'macj', periodes: [], statut: 'associe', commissionne: false, tauxCommission: 22.5 },
  { id: 6, nom: 'Paul BERNARD', actif: true, societe: null, periodes: [], statut: null, commissionne: true },
  { id: 9, nom: 'Ancien COMPTE', actif: false, societe: 'macj', periodes: [], statut: null, commissionne: true, tauxCommission: 33 },
];
const repo = { transactionDisponible: vi.fn(async () => true), lireNegociateurs: vi.fn(async () => COMPTES), lirePersonnes: vi.fn(async () => []), lireVentes: vi.fn(async () => []),
  lireStatutsNegociateurs: vi.fn(async () => ({})), nomsAffichesNegociateurs: vi.fn(async () => ({})), libellesDePaye: vi.fn(() => []) };
vi.mock('../../../../lib/transaction/repo', () => repo);
vi.mock('../../../../lib/location/suivi/suiviRepo', () => ({ lireApporteurs: async () => [], lireComptesInterface: async () => [{ id: 5, libelle: 'Léa MARTIN' }], creerApporteur: vi.fn() }));
vi.mock('../../../../lib/mon-espace/compteRepo', () => ({ estAdministrateur: async () => true, peutVoirCouts: async () => true }));
vi.mock('../../../../lib/transaction/locationLue', () => ({ lireLocationCa: async () => ({}) }));

const { GET } = await import('./route');
const lire = async (q: string) => { const r = await GET(new Request(`http://x/api/admin/transaction?${q}`)); const texte = await r.text(); return { status: r.status, texte, data: (JSON.parse(texte) as { data: { negociateurs: Record<string, unknown>[] } }).data }; };

beforeEach(() => { garde.mockReset().mockResolvedValue({ auteurId: 3 }); });

describe('🔴 tuile Suivi CA — le taux de commission du profil ne sort plus de ses références', () => {
  for (const vue of ['vue=references', 'vue=compromis&societe=tous', 'vue=compromis&societe=criterimmo']) {
    it(`?${vue} — ACCÈS BLOQUÉ : aucun taux de profil ; ÉCRAN INCHANGÉ : tout le reste de chaque compte actif, tel quel`, async () => {
      const r = await lire(vue);
      expect(r.status).toBe(200);
      for (const n of r.data.negociateurs) expect(n).not.toHaveProperty('tauxCommission');
      expect(r.texte).not.toMatch(/61[.,]5|37[.,]25|22[.,]5|tauxCommission/);
      // les comptes actifs, dans l'ordre, avec chaque champ que la tuile lit — seul le taux manque
      expect(r.data.negociateurs).toEqual(COMPTES.filter((c) => c.actif).map((c) => { const sans: Record<string, unknown> = { ...c }; delete sans.tauxCommission; return sans; }));
    });
  }

  it('la liste lue en base n’est pas modifiée (le taux reste disponible pour la lecture au moment du choix)', async () => {
    await lire('vue=references');
    expect(COMPTES[0].tauxCommission).toBe(61.5);
  });

  it('sans le droit de la tuile : le refus de la garde, tel quel — rien n’est lu', async () => {
    garde.mockResolvedValue({ refus: new Response('interdit', { status: 403 }) });
    repo.lireNegociateurs.mockClear();
    const r = await GET(new Request('http://x/api/admin/transaction?vue=references'));
    expect(r.status).toBe(403);
    expect(repo.lireNegociateurs).not.toHaveBeenCalled();
  });
});
