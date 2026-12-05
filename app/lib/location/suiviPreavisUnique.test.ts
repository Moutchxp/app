import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * 🔴🔴 Arno (05/12/2026) — « il n'existe qu'UN SEUL état du suivi des préavis, quel que soit l'endroit d'où on le consulte ». La cause du double état
 * (Gestion « Tous (4) », Location « Tous (9) ») : la Location lisait les préavis de TEST de la personne connectée, la Gestion non. Une seule lecture
 * serveur (`lireSuiviPreavis`), un seul composant (`BlocPreavisAccueil`), une seule mémoire d'ordre et de filtre par type d'écran.
 */
const preavisEnCours = vi.fn(async (_o?: unknown) => ({ disponible: true, lignes: [{ cle: 'A' }, { cle: 'T', test: true }] }));
vi.mock('server-only', () => ({}));
vi.mock('./preavisRepo', () => ({ preavisEnCours: (o?: unknown) => preavisEnCours(o) }));
vi.mock('./previsiteRepo', () => ({ avecPrevisites: async (r: object) => ({ ...r, previsite: true }) }));
vi.mock('./reponsesRdvRepo', () => ({ avecReponsesRdv: async (r: object) => r }));
vi.mock('./minutesRdvRepo', () => ({ minutesRdvAutorisees: async () => [0, 30], plageRdvAutorisee: async () => ({ debutMin: '08:00' }), dureesRdvReglees: async () => ({ durees: [30], defaut: 30 }) }));
vi.mock('./preavisTestRepo', () => ({ testDisponible: async () => true }));

describe('🔴🔴 un seul état du suivi des préavis', () => {
  it('la lecture unique : les préavis de TEST de la personne connectée compris, le droit de créer un test, les réglages des rendez-vous', async () => {
    const { lireSuiviPreavis } = await import('./suiviPreavisRepo');
    expect(await lireSuiviPreavis({ visiteurId: 2, administrateur: true })).toEqual({ disponible: true, lignes: [{ cle: 'A' }, { cle: 'T', test: true }], previsite: true,
      preavisTest: { administrateur: true, disponible: true }, minutesRdv: [0, 30], plageRdv: { debutMin: '08:00' }, dureesRdv: { durees: [30], defaut: 30 } });
    expect(preavisEnCours).toHaveBeenCalledWith({ tests: { visiteur: 2 } });
    expect((await lireSuiviPreavis({ visiteurId: 5, administrateur: false })).preavisTest).toEqual({ administrateur: false, disponible: false });
  });
  it('les deux routes (Gestion, Location) rendent cette lecture et rien d’autre', () => {
    for (const f of ['app/(admin)/api/admin/gestion/preavis/route.ts', 'app/(admin)/api/admin/location/route.ts']) {
      expect(readFileSync(f, 'utf8')).toContain('data: await lireSuiviPreavis({ visiteurId: moi.id, administrateur:');
    }
  });
  it('le composant : « Créer un préavis de test » dans toutes les vues (droit Location) ; ordre et filtre mémorisés en COMMUN (Location et Gestion)', () => {
    const c = readFileSync('app/(admin)/admin/(protected)/location/PreavisAccueil.tsx', 'utf8');
    expect(c).toContain("{ecriture && d!.preavisTest?.administrateur === true && <CreerPreavisTest");
    expect(c).not.toContain("lecture === 'location' && d!.preavisTest");
    expect(c).toContain("const cleTriRdv = `svav.preavis.triRdv.v2:${plein ? 'plein' : 'bloc'}:location`;");
    expect(c).toContain("const cleFiltre = `svav.preavis.filtre:${plein ? 'plein' : 'bloc'}:location`;");
  });
});
