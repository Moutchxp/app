import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 04/12/2026) LA COMBINAISON INTERDITE, CÔTÉ ROUTE : une requête qui active ② sans ① est refusée (rien n'est écrit) ; désactiver ① (« rappel »)
 * désactive ② en même temps ; désactiver une alerte ne touche pas ②. Les écritures sont simulées : rien ne part, rien n'est écrit en base. ══
 */
const h = vi.hoisted(() => ({ premier: false, relances: false, poses: [] as unknown[][], cascades: [] as string[] }));
vi.mock('server-only', () => ({}));
vi.mock('../../../../../lib/location/garde', () => ({ exigerLocation: async () => ({ ok: true }) }));
// 🔴 (06/12/2026) les gestes de Paramètres sont réservés aux administrateurs : ces épreuves jouent un administrateur
vi.mock('../../../../../lib/admin/garde', () => ({ exigerAdministrateur: async () => ({ auteurId: 5 }) }));
vi.mock('../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 5, libelle: '_TEST Arno' }) }));
vi.mock('../../../../../lib/suivis/passagesSuivisRepo', () => ({
  poserInterrupteurSuivi: async (c: string, sorte: string, actif: boolean) => { h.poses.push([c, sorte, actif]); if (sorte === 'rappel') h.premier = actif; return { etat: 'ok' }; },
}));
vi.mock('../../../../../lib/suivis/modeAutomatisationRepo', async () => {
  const vrai = await vi.importActual<typeof import('../../../../../lib/suivis/modeAutomatisationRepo')>('../../../../../lib/suivis/modeAutomatisationRepo');
  return { ...vrai, premierAutomatiqueActif: async () => h.premier,
    desactiverRelancesAvecPremier: async (c: string) => { h.cascades.push(c); const avant = h.relances; h.relances = false; return avant; } };
});
vi.mock('../../../../../lib/suivis/reglagesSuivisRepo', async () => {
  const { refusCombinaison } = await import('../../../../../lib/suivis/modeAutomatisation');
  return {
    enregistrerReglagesSuivi: async () => ({ etat: 'ok', changements: 0 }),
    // la règle du vrai `poserRelancesActives` (refus de ② sans ①), sur l'état simulé
    poserRelancesActives: async (_c: string, actif: boolean) => {
      const refus = actif ? refusCombinaison({ premier: h.premier, relances: true }) : null;
      if (refus !== null) return { etat: 'refus', motif: `${refus} Rien n’a été modifié.` };
      h.relances = actif; return { etat: 'ok', changements: 1 };
    },
  };
});
const { POST } = await import('./route');
const poster = (corps: unknown) => POST(new Request('http://x/api/admin/location/suivis', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-svav-confirmation': 'propre' }, body: JSON.stringify(corps) }));
beforeEach(() => { h.premier = false; h.relances = false; h.poses = []; h.cascades = []; });

describe('🔴🔴 ② sans ① : refusé par la route ; désactiver ① désactive ②', () => {
  it('activer ② alors que ① est désactivé : 409, le motif, ② reste désactivé', async () => {
    const r = await poster({ action: 'relances-interrupteur', suivi: 'assurance_locataire', actif: true });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ etat: 'refus', motif: 'Activez d’abord l’envoi automatique du premier mail. Rien n’a été modifié.' });
    expect(h.relances).toBe(false);
  });
  it('① activé : ② s’active ; puis ① désactivé : ② est désactivé en même temps', async () => {
    expect((await poster({ action: 'interrupteur', suivi: 'assurance_locataire', sorte: 'rappel', actif: true })).status).toBe(200);
    expect((await poster({ action: 'relances-interrupteur', suivi: 'assurance_locataire', actif: true })).status).toBe(200);
    expect(h.relances).toBe(true);
    expect((await poster({ action: 'interrupteur', suivi: 'assurance_locataire', sorte: 'rappel', actif: false })).status).toBe(200);
    expect([h.premier, h.relances, h.cascades]).toEqual([false, false, ['assurance_locataire']]);
  });
  it('désactiver l’interrupteur des ALERTES ne touche pas aux relances', async () => {
    await poster({ action: 'interrupteur', suivi: 'assurance_pno', sorte: 'alerte', actif: false });
    expect(h.cascades).toEqual([]);
  });
});
