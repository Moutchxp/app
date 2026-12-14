import { beforeEach, describe, expect, it, vi } from 'vitest';

/** 🔴🔴 (Arno, 15/12/2026) les coordonnées de la gestion : lecture (la dernière ligne vaut ; sans la 561 : non disponible) et enregistrement (ajout seul). */
const B = vi.hoisted(() => ({ table: true, lignes: [] as Record<string, unknown>[], inserts: [] as unknown[][] }));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, p: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes("to_regclass('public.location_complement_contact')")) return { rows: [{ ok: B.table }] };
    if (s.includes('FROM location_complement_contact ORDER BY id DESC LIMIT 1')) return { rows: B.lignes };
    if (s.includes('INSERT INTO location_complement_contact')) { B.inserts.push(p); return { rows: [] }; }
    throw new Error(`requête inattendue : ${s}`);
  }),
}));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@exemple.test' }) }));

import { enregistrerContactGestion, lireContactGestion } from './contactGestionRepo';
import { MOTIF_EMAIL } from './contactGestion';

beforeEach(() => { B.table = true; B.lignes = []; B.inserts = []; });

describe('les coordonnées de la gestion (561)', () => {
  it('sans la 561 : non disponibles, l’e-mail par défaut quand même ; rien ne s’enregistre', async () => {
    B.table = false;
    expect(await lireContactGestion()).toEqual({ telephone: null, email: null, emailParDefaut: 'gestion@exemple.test', saisi: null, disponible: false });
    expect(await enregistrerContactGestion({ telephone: '01 23 45 67 89' }, { id: 1, libelle: 'Arno' })).toEqual({ etat: 'sans_schema' });
    expect(B.inserts).toEqual([]);
  });
  it('la dernière ligne vaut, avec sa date et son auteur', async () => {
    B.lignes = [{ telephone: '01 23 45 67 89', email: null, le: '2026-12-15 10:00:00+01', par: 'Arno' }];
    expect(await lireContactGestion()).toEqual({ telephone: '01 23 45 67 89', email: null, emailParDefaut: 'gestion@exemple.test',
      saisi: { le: '2026-12-15 10:00:00+01', par: 'Arno' }, disponible: true });
  });
  it('enregistrer : une ligne de plus (contrôlée, normalisée, avec l’auteur) ; une valeur fausse : refusée, rien d’écrit', async () => {
    expect(await enregistrerContactGestion({ telephone: ' 01 23 45 67 89 ', email: 'Gestion@Exemple.test' }, { id: 1, libelle: 'Arno' })).toEqual({ etat: 'ok' });
    expect(B.inserts).toEqual([['01 23 45 67 89', 'gestion@exemple.test', 'Arno']]);
    expect(await enregistrerContactGestion({ email: 'pas-une-adresse' }, { id: 1, libelle: 'Arno' })).toEqual({ etat: 'refus', motif: MOTIF_EMAIL });
    expect(B.inserts).toHaveLength(1);
  });
});
