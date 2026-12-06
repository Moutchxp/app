import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * 🔴 AUDIT DE SÉCURITÉ (06/12/2026, constat E4 du 13/11/2026) — `/api/sante` est PUBLIQUE : un visiteur n'y apprend rien de la base
 * (ni version, ni colonnes, ni comptage, ni message d'erreur) ; le détail reste lisible par un administrateur connecté.
 */
vi.mock('server-only', () => ({}));
const query = vi.fn();
const exigerAdministrateur = vi.fn();
vi.mock('../../lib/db/client', () => ({ query: (...a: unknown[]) => query(...a) }));
vi.mock('../../lib/admin/garde', () => ({ exigerAdministrateur: (...a: unknown[]) => exigerAdministrateur(...a) }));
const { GET } = await import('./route');

const REFUS = { refus: Response.json({ erreur: 'INTERDIT' }, { status: 403 }) };
const appeler = () => GET(new Request('http://x/api/sante'));
const sqlEmis = (): string[] => query.mock.calls.map((c) => String(c[0]).replace(/\s+/g, ' ').trim());

function baseQuiRepond(): void {
  query.mockImplementation(async (sql: string) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('version() AS v') && !s.includes('PostGIS')) return { rows: [{ v: 'PostgreSQL 17.11 on x86_64' }] };
    if (s.includes('PostGIS_Version')) return { rows: [{ v: '3.5 USE_GEOS=1' }] };
    if (s.includes('count(*)')) return { rows: [{ n: 1234567 }] };
    if (s.includes('information_schema.columns')) return { rows: [{ column_name: 'cleabs', data_type: 'text' }] };
    return { rows: [{ '?column?': 1 }] };
  });
}

beforeEach(() => {
  query.mockReset();
  exigerAdministrateur.mockReset();
});

describe('/api/sante — visiteur sans session', () => {
  it('ne rend que { ok: true } : ni version, ni colonnes, ni comptage', async () => {
    exigerAdministrateur.mockResolvedValue(REFUS);
    baseQuiRepond();
    const r = await appeler();
    expect(r.status).toBe(200);
    const corps = await r.json();
    expect(corps).toEqual({ ok: true });
    const texte = JSON.stringify(corps);
    for (const interdit of ['PostgreSQL', 'postgres', 'postgis', '17.11', 'cleabs', 'colonnes', 'nbBatiments', '1234567']) expect(texte).not.toContain(interdit);
    expect(r.headers.get('cache-control')).toContain('no-store');
  });

  it('ne lance AUCUNE requête coûteuse ni indiscrète : un seul « SELECT 1 »', async () => {
    exigerAdministrateur.mockResolvedValue(REFUS);
    baseQuiRepond();
    await appeler();
    expect(sqlEmis()).toEqual(['SELECT 1']);
  });

  it('base en panne : { ok: false }, sans le message de la base', async () => {
    exigerAdministrateur.mockResolvedValue(REFUS);
    query.mockRejectedValue(new Error('password authentication failed for user "ubuntu" at 127.0.0.1:5432'));
    const r = await appeler();
    expect(r.status).toBe(500);
    const corps = await r.json();
    expect(corps).toEqual({ ok: false });
    expect(JSON.stringify(corps)).not.toContain('ubuntu');
  });

  it('la garde elle-même échoue (base injoignable) : traité comme un visiteur, rien ne fuit', async () => {
    exigerAdministrateur.mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:5432'));
    query.mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:5432'));
    const r = await appeler();
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ ok: false });
  });

  it('un collaborateur connecté (non administrateur) est traité comme un visiteur', async () => {
    exigerAdministrateur.mockResolvedValue(REFUS);
    baseQuiRepond();
    expect(await (await appeler()).json()).toEqual({ ok: true });
  });
});

describe('/api/sante — administrateur connecté', () => {
  it('garde le détail d’avant (versions, comptage, colonnes)', async () => {
    exigerAdministrateur.mockResolvedValue({ auteurId: 1 });
    baseQuiRepond();
    const r = await appeler();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      ok: true, postgres: 'PostgreSQL 17.11 on x86_64', postgis: '3.5 USE_GEOS=1', nbBatiments: 1234567,
      colonnes: [{ column_name: 'cleabs', data_type: 'text' }],
    });
  });

  it('garde le message d’erreur de la base', async () => {
    exigerAdministrateur.mockResolvedValue({ auteurId: 1 });
    query.mockRejectedValue(new Error('relation "bdtopo_batiment" does not exist'));
    const r = await appeler();
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ ok: false, erreur: 'relation "bdtopo_batiment" does not exist' });
  });
});
