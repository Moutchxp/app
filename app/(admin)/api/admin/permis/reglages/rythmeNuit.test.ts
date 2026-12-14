import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 15/12/2026) « Réglages (section relève) : début, fin et rythme de nuit (défauts 21:30, 07:00, 30 min), journalisés » — la route des réglages
 * Permis écrit, dans la MÊME transaction que le changement, une ligne de journal (avant, après, qui) ; rien pour un autre réglage, rien si rien ne change.
 */
const B = vi.hoisted(() => ({ avant: { debut: '21:30', fin: '07:00', minutes: 30 }, apres: { debut: '21:30', fin: '07:00', minutes: 30 }, ecrits: [] as { sql: string; p: unknown[] }[] }));
vi.mock('server-only', () => ({}));
vi.mock('../../../../../lib/admin/garde', () => ({ exigerAdministrateur: async () => ({ compte: { id: 3 } }) }));
vi.mock('../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 3, libelle: 'Arno' }) }));
vi.mock('../../../../../lib/sitadel/veilleConfig', () => ({ chargerConfigVeille: async () => ({ profilDemandeurDefaut: 'entreprise' }) }));
vi.mock('../../../../../lib/db/client', () => {
  const q = async (sql: string, p: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('pg_get_constraintdef')) return { rows: [{ def: 'CHECK (((releve_nuit_minutes >= 5) AND (releve_nuit_minutes <= 120)))' }, { def: 'CHECK (((releve_intervalle_minutes >= 15) AND (releve_intervalle_minutes <= 1440)))' }] };
    if (s.includes('FOR UPDATE')) return { rows: [B.avant] };
    if (s.startsWith('SELECT releve_nuit_debut')) return { rows: [B.apres] };
    if (s.includes('FROM config_demandeur')) return { rows: [] };
    B.ecrits.push({ sql: s, p });
    return { rows: [] };
  };
  return { query: q, withTransaction: async (fn: (x: typeof q) => Promise<unknown>) => fn(q) };
});

import { PATCH } from './route';

const patch = (veille: Record<string, unknown>) => PATCH(new Request('https://x/api/admin/permis/reglages', { method: 'PATCH', body: JSON.stringify({ veille }), headers: { 'content-type': 'application/json' } }));
beforeEach(() => { B.ecrits = []; B.avant = { debut: '21:30', fin: '07:00', minutes: 30 }; B.apres = { debut: '21:30', fin: '07:00', minutes: 30 }; });

describe('le journal du rythme de nuit', () => {
  it('un changement : l’écriture, PUIS la ligne de journal (avant, après, qui)', async () => {
    B.apres = { debut: '22:00', fin: '07:00', minutes: 30 };
    const r = await patch({ releve_nuit_debut: '22:00' });
    expect(r.status).toBe(200);
    expect(B.ecrits.map((e) => e.sql)).toEqual([expect.stringContaining('UPDATE config_veille SET "releve_nuit_debut"'), expect.stringContaining('INSERT INTO releve_rythme_journal')]);
    const j = B.ecrits[1]!.p;
    expect([JSON.parse(String(j[0])), JSON.parse(String(j[1])), j[2], j[3]]).toEqual([B.avant, B.apres, 3, 'Arno']);
  });
  it('la même valeur réécrite : aucune ligne ; un autre réglage : aucune ligne', async () => {
    await patch({ releve_nuit_minutes: 30 });
    await patch({ releve_intervalle_minutes: 30 });
    expect(B.ecrits.filter((e) => e.sql.includes('releve_rythme_journal'))).toEqual([]);
  });
  it('une heure fausse : refusée (422), rien n’est écrit', async () => {
    const r = await patch({ releve_nuit_fin: '7h' });
    expect(r.status).toBe(422);
    expect(B.ecrits).toEqual([]);
  });
});
