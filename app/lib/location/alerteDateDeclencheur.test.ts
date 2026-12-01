import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * 🔴🔴 Arno (01/12/2026, 18h04, point 3) — LE DÉCLENCHEUR : création du bien (« Entretien à prévoir » non renseigné → Oui), passage de Non à Oui sur un bien
 * déjà en gestion ; jamais quand c'était déjà Oui. Base simulée ; l'alerte elle-même est doublée (elle a son épreuve : alerteDateEntretien.test.ts).
 */
const h = vi.hoisted(() => ({ avant: null as boolean | null, appels: [] as unknown[][] }));
vi.mock('../db/client', () => {
  const q = async (s: string) => (s.includes('SELECT entretien_a_prevoir AS a FROM gestion_annuaire_lot WHERE id = $1 FOR UPDATE') ? { rows: [{ a: h.avant }] } : { rows: [] });
  return { query: q, withTransaction: async (f: (x: typeof q) => unknown) => f(q) };
});
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
vi.mock('./alerteDateEntretienRepo', () => ({ signalerDateARenseigner: async (...a: unknown[]) => { h.appels.push(a); return { etat: 'envoye' }; } }));
const { enregistrerEntretiens } = await import('./entretienAnnexeRepo');
const { categorieLigne } = await import('./suiviEntretien');
const AUTEUR = { id: 3, libelle: 'jb.pons@sansvisavis.com' };
const SANS_DATE = [{ sorte: 'chaudiere', nom: null, dateAnniversaire: null, periodiciteMois: 12 }];
beforeEach(() => { h.appels = []; });

describe('🔴🔴 le déclencheur, après la transaction', () => {
  it('création du bien (non renseigné → Oui) et passage Non → Oui : l’alerte « entretien_oui » ; déjà Oui : rien ; Non : rien', async () => {
    for (const [avant, voulu, attendu] of [[null, 'oui', 1], [false, 'oui', 1], [true, 'oui', 0], [null, 'non', 0]] as const) {
      h.avant = avant; h.appels = [];
      expect((await enregistrerEntretiens(548, voulu, voulu === 'oui' ? SANS_DATE : [], AUTEUR as never)).ok, String(avant)).toBe(true);
      expect(h.appels.length, `${avant} → ${voulu}`).toBe(attendu);
      if (attendu === 1) expect(h.appels[0]).toEqual([548, AUTEUR, 'entretien_oui']);
    }
  });
  it('le nouveau bien sans date arrive dans « Date à renseigner »', () => {
    expect(categorieLigne({ echeances: [{ entretienId: 1, sorte: 'chaudiere', nom: null, dateAnniversaire: null, periodiciteMois: 12, issueDUneRealisation: false }] }, '2026-12-01')).toBe('date_a_renseigner');
  });
});
