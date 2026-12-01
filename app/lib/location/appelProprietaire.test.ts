import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * 🔴🔴 Arno (01/12/2026, 19h48, point 2) — « Noter un appel » au PROPRIÉTAIRE d'un bien LOUÉ : seulement en « Date à renseigner ». Base simulée.
 */
const h = vi.hoisted(() => ({ occupations: 1, categorie: 'date_a_renseigner' as string | null, ecrit: [] as unknown[][] }));
vi.mock('../db/client', () => {
  const q = async (s: string, v: unknown[] = []) => {
    const t = s.replace(/\s+/g, ' ');
    if (t.includes('AS futur')) return { rows: [{ futur: false }] };
    if (t.includes('SELECT count(*)::text AS n FROM gestion_annuaire_occupation')) return { rows: [{ n: String(h.occupations) }] };
    if (t.includes('AS pid, nullif(btrim(coalesce(c.valeur_brute, c.valeur))')) return { rows: [{ pid: '40', adresse: 'p@exemple.test' }] };
    if (t.includes('FROM gestion_annuaire_proprietaire WHERE id = $1')) return { rows: [{ nom: '_TEST Propriétaire' }] };
    if (t.startsWith('INSERT INTO gestion_location_appel_entretien')) { h.ecrit.push(v); return { rows: [] }; }
    return { rows: [] };
  };
  return { query: q, withTransaction: async (f: (x: typeof q) => unknown) => f(q) };
});
vi.mock('../gestion/coordonneeVivante', () => ({ conditionCoordonneeVivante: async () => '' }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
vi.mock('./suiviEntretienRepo', () => ({ categorieDuBien: async () => h.categorie }));
const { noterAppelEntretien } = await import('./mailEntretienRepo');
const A = { id: 1, libelle: 'a.jorel@sansvisavis.com' };
const appel = { lotId: 548, proprietaireId: 40, appeleLe: '2026-12-01T10:00', resultat: 'joint', commentaire: '' };
beforeEach(() => { h.occupations = 1; h.categorie = 'date_a_renseigner'; h.ecrit = []; });

describe('🔴🔴 l’appel au propriétaire d’un bien loué', () => {
  it('en « Date à renseigner » : enregistré, au nom du propriétaire', async () => {
    expect(await noterAppelEntretien(appel, A)).toEqual({ etat: 'ok' });
    expect(h.ecrit[0]?.slice(0, 2)).toEqual([548, 40]);
  });
  it('ailleurs : refusé, rien n’est écrit ; un bien vacant : comme avant ; un autre propriétaire : refusé', async () => {
    h.categorie = 'depasse';
    expect(await noterAppelEntretien(appel, A)).toMatchObject({ etat: 'refus', motif: expect.stringMatching(/n’est pas en « Date à renseigner »/) });
    expect(h.ecrit).toEqual([]);
    h.occupations = 0;
    expect(await noterAppelEntretien(appel, A)).toEqual({ etat: 'ok' });
    expect(await noterAppelEntretien({ ...appel, proprietaireId: 99 }, A)).toMatchObject({ etat: 'refus' });
  });
  it('la ligne du locataire montre l’appel passé au propriétaire du bien (« au propriétaire … »)', () => {
    const r = readFileSync('app/lib/location/suiviEntretienRepo.ts', 'utf8');
    expect(r).toContain("...(proprios.has(r.loc) ? { proprietaire: proprios.get(r.loc)! } : {})");
    expect(readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8')).toContain('{a.proprietaire !== undefined && <> au propriétaire {a.proprietaire}</>}');
  });
});
