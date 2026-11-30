import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../../gestion/traceJournal', () => ({ colonnesTrace: async () => ({ colonnes: '', marques: '', valeurs: [] }) }));
vi.mock('../sondeLocation', () => ({ colonneExisteMemo: async () => true }));

import { ecartsAvecLaLigne, honorairesDuFormulaire, planHonorairesLigne, TOLERANCE_ARRONDI_CENTIMES } from './formulaireVersSuivi';
import { RefusHonorairesSuivi, synchroniserHonorairesSuivi } from './honorairesSuiviRepo';
import { classer, type BailLu } from '../../../scripts/rattraperHonorairesSuiviOptions';
import type { RequeteTx } from '../../db/client';

/**
 * ══ 🔴🔴 Arno (30/11/2026) — « pour les honoraires HT recalculés (TTC ÷ 1,2), un écart d'au plus 0,01 € avec la valeur du suivi n'est PAS une
 * différence. Pas de fenêtre « ancienne → nouvelle » et pas d'écriture : la valeur saisie est gardée. Cela vaut à l'enregistrement du formulaire,
 * dans le rattrapage 8 et dans le contrôle en lecture seule. Au-delà de 0,01 €, la règle actuelle s'applique. » ═══════════════════════════════════
 * Les deux cas de l'essai du rattrapage 8 en production : bail 546 (286,58 au Suivi, 286,59 au formulaire), bail 5 (518,46 au Suivi, 518,45).
 */
const F = (proprietaireHt: number | null, locataireHt: number | null) => ({ proprietaireHt, locataireHt });

describe('🔴 la règle : 0,01 € toléré, 0,02 € est une différence', () => {
  it('0,01 € de part ou d’autre : rien (la valeur du Suivi est gardée)', () => {
    expect(TOLERANCE_ARRONDI_CENTIMES).toBe(1);
    expect(planHonorairesLigne({ proprietaireHt: 286.58, locataireHt: 0 }, F(286.59, null))).toEqual({ remplir: [], differents: [] });
    expect(planHonorairesLigne({ proprietaireHt: 518.46, locataireHt: 0 }, F(518.45, null))).toEqual({ remplir: [], differents: [] });
    expect(planHonorairesLigne({ proprietaireHt: 100, locataireHt: 200 }, F(100.01, 199.99))).toEqual({ remplir: [], differents: [] });
  });
  it('0,02 € : une différence, comme avant (fenêtre « ancienne → nouvelle »)', () => {
    expect(planHonorairesLigne({ proprietaireHt: 286.57, locataireHt: 0 }, F(286.59, null)).differents)
      .toEqual([{ champ: 'Honoraires propriétaire HT', colonne: 'hono_proprietaire_ht', avant: 286.57, apres: 286.59 }]);
    expect(planHonorairesLigne({ proprietaireHt: 518.47, locataireHt: 0 }, F(518.45, null)).differents).toHaveLength(1);
  });
  it('une case VIDE reste une case à remplir, même pour 0,01 € ; identique : rien', () => {
    expect(planHonorairesLigne({ proprietaireHt: 0, locataireHt: 0 }, F(0.01, 450.37)).remplir.map((e) => e.apres)).toEqual([0.01, 450.37]);
    expect(planHonorairesLigne({ proprietaireHt: 450.37, locataireHt: 562.96 }, F(450.37, 562.96))).toEqual({ remplir: [], differents: [] });
  });
  it('les centimes sont des entiers : aucune erreur de flottant (0,1 + 0,2 ; 286,58 vs 343,91 TTC ÷ 1,2)', () => {
    expect(planHonorairesLigne({ proprietaireHt: 0.3, locataireHt: 0 }, F(0.1 + 0.2, null))).toEqual({ remplir: [], differents: [] });
    expect(honorairesDuFormulaire({ totalProprietaireTtc: '343.91', honorairesAgenceCentimes: null }).proprietaireHt).toBe(286.59);
  });
});

describe('🔴 à l’enregistrement du formulaire : pas de fenêtre, pas d’écriture pour 0,01 € ; la fenêtre pour 0,02 €', () => {
  const avecLigne = (p: string) => {
    const ecrits: string[] = [];
    const q = (async (sql: string) => {
      const s = sql.replace(/\s+/g, ' ');
      if (/^\s*(UPDATE|INSERT)/.test(s)) { ecrits.push(s); return { rows: [] }; }
      if (s.includes('SELECT id::text, hono_proprietaire_ht::text AS p')) return { rows: [{ id: '861', p, l: '0' }] };
      return { rows: [] };
    }) as unknown as RequeteTx;
    return { q, ecrits };
  };
  const AUTEUR = { id: 5, libelle: 'jb.pons@sansvisavis.com' };
  it('Suivi 286,58, formulaire 286,59 : rien n’est écrit, aucun refus ; la fenêtre de l’écran ne s’ouvre pas', async () => {
    const { q, ecrits } = avecLigne('286.58');
    await expect(synchroniserHonorairesSuivi(q, 546, F(286.59, null), AUTEUR)).resolves.toEqual({ ligneId: 861, ecrits: [] });
    expect(ecrits).toEqual([]);
    expect(ecartsAvecLaLigne({ proprietaire: '286,58', locataire: '0' }, { proprietaire: 343.91, locataire: null })).toEqual([]);
  });
  it('Suivi 286,57, formulaire 286,59 : refus sans confirmation (la fenêtre), remplacement avec', async () => {
    const a = avecLigne('286.57');
    await expect(synchroniserHonorairesSuivi(a.q, 546, F(286.59, null), AUTEUR)).rejects.toBeInstanceOf(RefusHonorairesSuivi);
    expect(a.ecrits).toEqual([]);
    expect(ecartsAvecLaLigne({ proprietaire: '286,57', locataire: '0' }, { proprietaire: 343.91, locataire: null })).toHaveLength(1);
    const b = avecLigne('286.57');
    expect((await synchroniserHonorairesSuivi(b.q, 546, F(286.59, null), AUTEUR, { confirmer: true })).ecrits).toHaveLength(1);
    expect(b.ecrits.some((s) => s.startsWith('UPDATE gestion_location_activite'))).toBe(true);
  });
});

describe('🔴 dans le rattrapage 8 : les deux baux d’un centime sont « déjà à jour », plus des différences', () => {
  const bail = (bailId: number, suiviHt: number, ttc: string): BailLu => ({
    bailId, lotId: 1, formulaireId: 1, saisiLe: '01/11/2026', adresse: 'x', proprietaires: 'x', proprietaireTtc: ttc, agenceCentimes: null,
    ligne: { id: bailId * 10, proprietaireHt: suiviHt, locataireHt: 0, mois: '2026-11' }, enPlace: false,
  });
  it('bail 546 (286,58 / 343,91 TTC) et bail 5 (518,46 / 622,14 TTC) : à jour ; à 0,02 € : une différence', () => {
    const c = classer([bail(546, 286.58, '343.91'), bail(5, 518.46, '622.14')]);
    expect([c.differents.length, c.aRemplir.length, c.aJour]).toEqual([0, 0, 2]);
    expect(classer([bail(546, 286.57, '343.91')]).differents.map((b) => b.bailId)).toEqual([546]);
  });
});

describe('🔴 dans le contrôle en lecture seule (.captures, hors dépôt) : le même seuil, sur le HT arrondi au centime', () => {
  it('« ligne différente » = plus de 0,01 € d’écart avec le HT du formulaire arrondi au centime', () => {
    let sql = '';
    try { sql = readFileSync('.captures/honoraires-suivi/honoraires-suivi-lecture-seule.sql', 'utf8'); } catch { return; } // hors dépôt : absent ailleurs que sur le Mac
    expect(sql).toContain('abs(a.hono_proprietaire_ht - round(c.hono_total_proprietaire / 1.2, 2)) > 0.01');
    expect(sql).toContain('abs(a.hono_locataire_ht - round(c.honoraires_agence_centimes / 120.0, 2)) > 0.01');
  });
});
