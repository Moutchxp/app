import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (14/12/2026) — « Reprendre les relances » quand le maximum est atteint : « la fenêtre le dit (« 5 relances sur 5 déjà envoyées ») et propose de
 * démarrer un nouveau cycle avec le rythme choisi (par défaut tous les 2 jours, 5 au maximum) ; le compteur repart pour ce cycle, l'historique garde les
 * relances passées. Plus jamais d'état « actif » affiché sans relance réellement programmée. »
 * LE SERVEUR : rien ne se rallume qui ne partirait pas (ni « Reprendre » sans nouveau cycle, ni « Rythme » avec le maximum déjà atteint). Base simulée
 * (routage par fragments, paramètres liés vérifiés) ; le journal réel écrit dans la base simulée.
 */
const base = vi.hoisted(() => ({ demande: {} as Record<string, unknown>, ecritures: [] as { sql: string; params: unknown[] }[] }));
vi.mock('../../db/client', () => {
  const q = async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('information_schema.columns')) return { rows: [{ n: 0 }] };
    if (s.includes('FROM location_complement_demande WHERE id = $1') && s.includes('relances_faites, relances_max')) return { rows: [base.demande] };
    base.ecritures.push({ sql: s, params });
    return { rows: [] };
  };
  return { query: vi.fn(q), withTransaction: vi.fn(async (f: (x: typeof q) => Promise<unknown>) => f(q)) };
});

import { oublierSchemaLocation } from '../sondeLocation';
import { modifierRythme, reprendreRelances } from './suiviRepo';

const AUTEUR = { id: 2, libelle: 'a.jorel@sansvisavis.com' };
const update = () => base.ecritures.filter((e) => e.sql.startsWith('UPDATE location_complement_demande'));
const journal = () => base.ecritures.filter((e) => e.sql.includes('INSERT INTO location_complement_journal')).map((e) => [e.params[2], e.params[6] === null ? null : JSON.parse(String(e.params[6]))]);

beforeEach(() => {
  oublierSchemaLocation();
  base.ecritures = [];
  // la demande 192 de la recette : 5 relances envoyées sur 5
  base.demande = { id: '192', lot_id: '699', proprietaire_id: '1', statut: 'en_attente', champs: ['telephone'], relances_faites: 5, relances_max: 5 };
});

describe('🔴 « Reprendre les relances » au maximum atteint', () => {
  it('sans nouveau cycle : REFUSÉ, avec ce qu’il faut faire — rien n’est écrit (CE QU’IL FAISAIT : l’interrupteur et une date, et rien ne serait parti)', async () => {
    expect(await reprendreRelances(192, AUTEUR)).toEqual({ etat: 'refus', motif: '5 relances sur 5 déjà envoyées : démarrez un nouveau cycle de relances (rythme et nombre) pour reprendre.' });
    expect(base.ecritures).toEqual([]);
  });
  it('un NOUVEAU CYCLE : le compteur repart à zéro, le rythme et le nombre choisis, une relance programmée ; le journal garde le nombre de l’ancien cycle', async () => {
    expect(await reprendreRelances(192, AUTEUR, { nouveauCycle: true, rythmeJours: 2, relancesMax: '5' })).toEqual({ etat: 'ok' });
    const [u] = update();
    expect(u!.sql).toContain('relances_faites = 0');
    expect(u!.sql).toContain('relances_actives = true');
    expect(u!.sql).toContain('prochaine_relance_le = now() + make_interval(days => $2)');
    expect(u!.params).toEqual([192, 2, 5]);
    expect(journal()).toEqual([['reprendre', { nouveauCycle: true, rythme: 2, max: 5, relancesPrecedentes: 5 }]]);
  });
  it('un rythme ou un nombre hors liste : refusé, rien n’est écrit', async () => {
    expect((await reprendreRelances(192, AUTEUR, { nouveauCycle: true, rythmeJours: 0, relancesMax: '5' })).etat).toBe('refus');
    expect(base.ecritures).toEqual([]);
  });
  it('le maximum PAS atteint : la reprise de toujours (au rythme de la demande), sans fenêtre ni nouveau cycle', async () => {
    base.demande = { ...base.demande, relances_faites: 2 };
    expect(await reprendreRelances(192, AUTEUR)).toEqual({ etat: 'ok' });
    const [u] = update();
    expect(u!.sql).not.toContain('relances_faites = 0');
    expect(u!.sql).toContain('prochaine_relance_le = now() + make_interval(days => rythme_jours)');
    expect(journal()).toEqual([['reprendre', null]]);
  });
});

describe('🔴 « Rythme » : jamais « actives » au maximum atteint', () => {
  it('rallumer avec le maximum atteint (même nombre) : refusé, la raison et ce qui relance vraiment', async () => {
    expect(await modifierRythme(192, 2, '5', true, AUTEUR)).toEqual({ etat: 'refus',
      motif: '5 relances sur 5 déjà envoyées : augmentez le nombre de relances, ou démarrez un nouveau cycle par « Reprendre les relances ».' });
    expect(base.ecritures).toEqual([]);
  });
  it('relever le nombre (5 → 10) : accepté, les relances reprennent ; couper : accepté', async () => {
    expect(await modifierRythme(192, 2, '10', true, AUTEUR)).toEqual({ etat: 'ok' });
    expect(update()[0]!.params).toEqual([192, 2, 10, true]);
    base.ecritures = [];
    expect(await modifierRythme(192, 2, '5', false, AUTEUR)).toEqual({ etat: 'ok' });
    expect(update()[0]!.params).toEqual([192, 2, 5, false]);
  });
});
