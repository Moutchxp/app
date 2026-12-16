import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (16/12/2026) — la file d'envoi en base : « Nouvelles tentatives : 5 s, 20 s, 60 s, puis toutes les 2 min, sans limite de nombre ; plus JAMAIS
 * de retour en brouillon automatique. » Base SIMULÉE : rien n'est lu ni écrit pour de vrai. Assertions sur les paramètres liés et des FRAGMENTS de SQL
 * (jamais la forme exacte d'une requête — AGENTS.md).
 */
const requetes: { sql: string; params: unknown[] }[] = [];
let colonne570 = true;
const q = vi.fn(async (sql: string, params: unknown[] = []) => {
  requetes.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
  if (/^SELECT/i.test(sql.trim())) {
    return { rows: [{ id: '7', cle_idempotence: 'k7', brouillon_id: '42', fil_id: '3', objet: 'Relance', dest_a: ['a@b.fr'], dest_cc: [], dest_cci: [],
      demande_le: '2026-12-16T14:00:00Z', essais: 2, alerte_le: null, etat: 'attente', derniere_erreur: 'Gmail a refusé l’envoi : HTTP 429.' }] };
  }
  return { rows: [], rowCount: 1 };
});
vi.mock('../db/client', () => ({
  query: (sql: string, params?: unknown[]) => q(sql, params),
  withTransaction: async (f: (x: typeof q) => Promise<unknown>) => f(q),
}));
vi.mock('./schema', () => ({
  fileEnvoiDisponible: async () => true,
  envoiFileAttenteDisponible: async () => colonne570,
  envoiIgnoreDisponible: async () => true,
  envoiInterneFileDisponible: async () => false,
  envoiHorsGestionFileDisponible: async () => false,
  envoiFileRattachementDisponible: async () => false,
}));

import { lignesAPrendre, marquerEchec, remettreEnBrouillon, reporterTentative } from './fileEnvoiRepo';

beforeEach(() => { requetes.length = 0; colonne570 = true; q.mockClear(); });

describe('🔴🔴 prendre des lignes : une tentative échouée attend son heure (570)', () => {
  it('avec la 570, une ligne « attente » n’est prise que si sa prochaine tentative est passée (ou jamais posée) ; le bail des « en cours » reste', async () => {
    const lignes = await lignesAPrendre(5);
    const prise = requetes[0].sql;
    expect(prise).toContain("(etat = 'attente' AND (prochaine_tentative_le IS NULL OR prochaine_tentative_le <= now()))");
    expect(prise).toContain("etat = 'en_cours' AND (pris_le IS NULL OR pris_le < now() - ($2 || ' seconds')::interval)");
    expect(prise).toContain('FOR UPDATE SKIP LOCKED');
    expect(requetes[0].params).toEqual([5, '300']);
    // la prise : état en cours, bail posé, une tentative de plus
    expect(requetes[1].sql).toContain("SET etat = 'en_cours', pris_le = now(), essais = essais + 1");
    expect(lignes).toMatchObject([{ id: 7, essais: 2, brouillonId: 42, estUneAlerte: false }]);
  });

  it('sans la 570 : la requête d’avant, mot pour mot — une ligne « attente » est reprise à la passe suivante', async () => {
    colonne570 = false;
    await lignesAPrendre(5);
    expect(requetes[0].sql).toContain("WHERE (etat = 'attente') OR (etat = 'en_cours'");
    expect(requetes[0].sql).not.toContain('prochaine_tentative_le');
  });
});

describe('🔴🔴 reporter une tentative : la ligne reste en file, avec sa cause et son heure — jamais « Non envoyé »', () => {
  it('rend le bail, garde la cause, pose la prochaine tentative dans N secondes ; ne touche ni termine_le ni le brouillon', async () => {
    await reporterTentative(7, 'Gmail a refusé l’envoi : HTTP 429.', 20);
    expect(requetes).toHaveLength(1);
    const r = requetes[0];
    expect(r.sql).toContain("SET etat = 'attente', pris_le = NULL, derniere_erreur = $2, prochaine_tentative_le = now() + ($3 || ' seconds')::interval");
    expect(r.sql).toContain("WHERE id = $1 AND etat = 'en_cours'");
    expect(r.sql).not.toContain('termine_le');
    expect(r.sql).not.toContain('gestion_brouillon');
    expect(r.params).toEqual([7, 'Gmail a refusé l’envoi : HTTP 429.', '20']);
  });

  it('sans la 570 : la cause est gardée, la ligne rendue à la file, sans heure', async () => {
    colonne570 = false;
    await reporterTentative(7, 'cause', 120);
    expect(requetes[0].sql).toContain("SET etat = 'attente', pris_le = NULL, derniere_erreur = $2 WHERE id = $1 AND etat = 'en_cours'");
    expect(requetes[0].params).toEqual([7, 'cause']);
  });

  it('une attente absurde (négative, NaN) vaut 0 s ; une cause trop longue est coupée', async () => {
    await reporterTentative(7, 'x'.repeat(3000), Number.NaN);
    expect((requetes[0].params[1] as string).length).toBe(2000);
    expect(requetes[0].params[2]).toBe('0');
  });

  it('les gestes d’avant (« marquer en échec », « remettre en brouillon ») existent toujours — à la main, jamais par le travailleur', async () => {
    await marquerEchec(7, 'cause');
    expect(requetes[0].sql).toContain("SET etat = 'echec'");
    await remettreEnBrouillon(42);
    expect(requetes[1].sql).toContain('UPDATE gestion_brouillon SET envoye_le = NULL');
    const { readFileSync } = await import('node:fs');
    const travailleur = readFileSync('app/lib/gestion/travailleurEnvoiReel.ts', 'utf8');
    expect(travailleur).toContain('reporterTentative,');
    expect(travailleur).not.toMatch(/\bmarquerEchec\b/);
    expect(travailleur).not.toMatch(/\bremettreEnBrouillon\b/);
  });
});
