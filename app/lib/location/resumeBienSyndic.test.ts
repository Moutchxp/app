import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 LE RÉSUMÉ DE LA FICHE, « Copropriété › Syndic » (Arno, 14/12/2026 : « aligne la ligne « Copropriété › Syndic » du résumé de la fiche sur le syndic
 * de la copropriété (même source que le bouton Syndic et que « Modifier »). Aucune donnée modifiée. ») — le RACCORD dans `resumeDuBien` : le syndic que
 * le bien porte ; à défaut, celui de sa copropriété (`syndicDeLaCoproprieteDuLot`, la fonction de « Modifier »), lu SEULEMENT alors. Toutes les autres
 * lectures du résumé sont simulées (vides) ; aucune écriture n'existe sur ce chemin.
 */
const h = vi.hoisted(() => ({
  complements: null as Record<string, unknown> | null,
  copro: vi.fn(async (_lot: number): Promise<{ id: number; nom: string; ville: string | null } | null> => null),
  requetes: [] as string[],
}));
vi.mock('../db/client', () => ({
  query: vi.fn(async (sql: string) => { h.requetes.push(sql.replace(/\s+/g, ' ')); return { rows: / AS j/.test(sql) ? [{ j: '2026-12-14' }] : [] }; }),
  withTransaction: vi.fn(async () => { throw new Error('aucune écriture attendue'); }),
}));
vi.mock('../gestion/statutBienRepo', () => ({ sqlStatutBien: async () => "'en_gestion'" }));
vi.mock('./locationRepo', () => ({
  ficheBienLocation: vi.fn(async () => ({ etat: 'ok', data: {
    bien: { categorie: 'appartement', codePostal: '92600', commune: 'Asnières-sur-Seine', etage: null, porte: null, numLotCopro: null,
      surfaceCarrezM2: null, surfaceExterieureM2: null, parentId: null },
    complements: h.complements, annexes: [], fiche: { occupations: [] } } })),
}));
vi.mock('./honorairesProprietaireRepo', () => ({ lireBaremes: async () => [], reglesZones: async () => [] }));
vi.mock('./conditionsEntreeRepo', () => ({ conditionsParOccupation: async () => new Map() }));
vi.mock('./loyerEntreeRepo', () => ({ loyerConnuDuBien: async () => null, loyerDesOccupations: async () => null }));
vi.mock('./rattachementsRepo', () => ({ contactsRattachesDuBien: async () => [] }));
vi.mock('./mandatParBienRepo', () => ({ mandatDuBien: async () => null }));
vi.mock('./mandatBienRepo', () => ({ mandatsDesProprietaires: async () => [] }));
vi.mock('./ligneTauxGestionRepo', () => ({ lireLigneTauxGestion: async () => null }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => false }));
vi.mock('./syndicLocationRepo', () => ({ syndicDeLaCoproprieteDuLot: h.copro }));

import { resumeDuBien } from './resumeBienRepo';

beforeEach(() => {
  h.complements = null; h.requetes = [];
  h.copro.mockReset(); h.copro.mockResolvedValue(null);
});

describe('🔴🔴 le résumé de la fiche : « Copropriété › Syndic » = le syndic du bien, à défaut celui de sa copropriété', () => {
  it('le bien ne porte pas de syndic : celui de sa COPROPRIÉTÉ (le bouton « Syndic »), marqué — lu pour CE bien', async () => {
    h.complements = { syndicId: null, syndicNom: null };
    h.copro.mockResolvedValue({ id: 2, nom: 'TEST ARNAUD', ville: 'Asnieres Sur Seine' });
    expect((await resumeDuBien(176))?.copropriete?.syndic).toEqual({ id: 2, nom: 'TEST ARNAUD', deLaCopropriete: true });
    expect(h.copro.mock.calls).toEqual([[176]]);
  });

  it('le bien porte son syndic : le SIEN, sans marque, et la copropriété n’est même pas lue', async () => {
    h.complements = { syndicId: 31, syndicNom: 'CABINET ESSAI' };
    h.copro.mockResolvedValue({ id: 2, nom: 'TEST ARNAUD', ville: null });
    expect((await resumeDuBien(176))?.copropriete?.syndic).toEqual({ id: 31, nom: 'CABINET ESSAI' });
    expect(h.copro).not.toHaveBeenCalled();
  });

  it('aucun syndic nulle part, ou la lecture de la copropriété échoue : « non renseigné », comme avant (le résumé ne tombe pas)', async () => {
    expect((await resumeDuBien(176))?.copropriete?.syndic).toBeNull();
    h.copro.mockRejectedValue(new Error('base indisponible'));
    const r = await resumeDuBien(176);
    expect(r).not.toBeNull();
    expect(r?.copropriete?.syndic).toBeNull();
  });

  it('aucune donnée modifiée : le résumé ne fait que des SELECT', async () => {
    h.copro.mockResolvedValue({ id: 2, nom: 'TEST ARNAUD', ville: null });
    await resumeDuBien(176);
    expect(h.requetes.length).toBeGreaterThan(0);
    expect(h.requetes.filter((s) => !/^ ?SELECT /i.test(s))).toEqual([]);
  });
});
