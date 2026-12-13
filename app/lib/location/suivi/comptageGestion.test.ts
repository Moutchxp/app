import { describe, expect, it, vi } from 'vitest';
import { motComptageGestion, type ComptageGestion } from './tableauBord';

vi.mock('server-only', () => ({}));
vi.mock('../../db/client', () => ({ query: vi.fn(), withTransaction: vi.fn() }));

/**
 * ══ 🔴🔴 Arno (13/12/2026, dossier ROFFI) — « Quand une nouvelle gestion du Suivi est comptée un autre mois au Portefeuille, la ligne l'indique
 * (ex. “comptée en octobre 2026 — mandat du 05/10/2026, bien rentré occupé”). Pour ROFFI, après correction : “comptée en décembre 2026 —
 * exception (mandat du 05/10/2026)”. » Les cas sont ceux relevés en production le 13/12/2026 (ROFFI, CHALAH-OURAHMOUN, DAKIK), plus les autres
 * règles de datation du Suivi (premier locataire, correction « rentré occupé », pas encore compté). ══
 */
const c = (x: Partial<ComptageGestion> & Pick<ComptageGestion, 'compteLe' | 'origineLe'>): ComptageGestion =>
  ({ corrigeLe: null, occupe: null, mandatLe: null, ...x });

describe('🔴🔴 la mention « comptée en … » d’une nouvelle gestion du Suivi (Arno, 13/12/2026)', () => {
  it('ROFFI AVANT la correction : la ligne de décembre, le bien compté en octobre (date du mandat, rentré occupé)', () => {
    expect(motComptageGestion(c({ compteLe: '2026-10-05', origineLe: '2026-10-05', occupe: true, mandatLe: '2026-10-05' }), '2026-12-01'))
      .toBe('comptée en octobre 2026 — mandat du 05/10/2026, bien rentré occupé');
  });

  it('ROFFI APRÈS la correction : compté en décembre par EXCEPTION — dit même si le mois est celui de la ligne', () => {
    expect(motComptageGestion(c({ compteLe: '2026-12-01', origineLe: '2026-10-05', corrigeLe: '2026-12-01', occupe: true, mandatLe: '2026-10-05' }), '2026-12-01'))
      .toBe('comptée en décembre 2026 — exception (mandat du 05/10/2026)');
  });

  it('compté le mois de la ligne, sans exception : rien à dire (CHALAH-OURAHMOUN, DAKIK en décembre)', () => {
    expect(motComptageGestion(c({ compteLe: '2026-12-04', origineLe: '2026-12-04', occupe: true, mandatLe: '2026-12-04' }), '2026-12-05')).toBeNull();
    expect(motComptageGestion(c({ compteLe: '2026-12-15', origineLe: '2026-12-08', occupe: false, mandatLe: '2026-12-08' }), '2026-12-15')).toBeNull();
  });

  it('un bien rentré vide compté à l’entrée de son premier locataire, un autre mois', () => {
    expect(motComptageGestion(c({ compteLe: '2027-01-10', origineLe: '2026-12-08', occupe: false, mandatLe: '2026-12-08' }), '2026-12-15'))
      .toBe('comptée en janvier 2027 — entrée du premier locataire le 10/01/2027');
  });

  it('une correction « rentré occupé » (date corrigée = date du mandat) : « mandat du …, bien rentré occupé », jamais « exception »', () => {
    expect(motComptageGestion(c({ compteLe: '2026-09-01', origineLe: '2026-10-20', corrigeLe: '2026-09-01', occupe: true, mandatLe: '2026-09-01' }), '2026-10-20'))
      .toBe('comptée en septembre 2026 — mandat du 01/09/2026, bien rentré occupé');
    /* sans date de mandat sur la fiche : la date corrigée tient lieu de date du mandat */
    expect(motComptageGestion(c({ compteLe: '2026-09-01', origineLe: '2026-10-20', corrigeLe: '2026-09-01', occupe: true }), '2026-10-20'))
      .toBe('comptée en septembre 2026 — mandat du 01/09/2026, bien rentré occupé');
  });

  it('compté à sa date d’origine, un autre mois ; pas encore compté ; rien de lu', () => {
    expect(motComptageGestion(c({ compteLe: '2026-08-01', origineLe: '2026-08-01', occupe: false }), '2026-10-01'))
      .toBe('comptée en août 2026 — entrée en gestion du 01/08/2026');
    expect(motComptageGestion(c({ compteLe: null, origineLe: '2026-11-20', occupe: false }), '2026-12-01'))
      .toBe('pas encore comptée au Portefeuille — en attente de locataire');
    expect(motComptageGestion(null, '2026-12-01')).toBeNull();
    expect(motComptageGestion(undefined, '2026-12-01')).toBeNull();
  });

  it('le comptage lu du serveur : les dates « AAAA-MM-JJ », rentré occupé en booléen ; illisible → rien', async () => {
    const { comptageGestionLu } = await import('./tableauBordRepo');
    expect(comptageGestionLu({ compteLe: '2026-12-01', origineLe: '2026-10-05', corrigeLe: '2026-12-01', occupe: true, mandatLe: '2026-10-05' }))
      .toEqual({ compteLe: '2026-12-01', origineLe: '2026-10-05', corrigeLe: '2026-12-01', occupe: true, mandatLe: '2026-10-05' });
    expect(comptageGestionLu({ compteLe: null, origineLe: '2026-11-20T00:00:00', corrigeLe: null, occupe: null, mandatLe: null }))
      .toEqual({ compteLe: null, origineLe: '2026-11-20', corrigeLe: null, occupe: null, mandatLe: null });
    expect([comptageGestionLu(null), comptageGestionLu('x'), comptageGestionLu({ compteLe: '2026-12-01' })]).toEqual([null, null, null]);
  });
});
