import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query } from '../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../db/essaiAnnule';
import { avecGesteIdempotent, routeAvecGesteIdempotent } from './gesteIdempotentRepo';
import { nouvelleCleGeste } from './gesteIdempotent';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) « TESTS PROUVANT QU'UNE REPRISE AVEC LA MÊME CLÉ NE PRODUIT JAMAIS DEUX MAILS » — SUR LA VRAIE BASE, ANNULÉ ═══════════
 * La garde réelle (`gestion_geste_idempotent`, migration 573) sur la base de recette : la ligne posée AVANT le geste, la contrainte de clé primaire qui
 * tranche, la réponse écrite à la fin et rejouée ; un geste qui compte ses envois n'est appelé qu'UNE fois pour N requêtes de la même clé, même quand
 * la seconde arrive pendant que la première court encore. Tout passe dans UNE transaction annulée (`ouvrirEssaiAnnule`) : rien ne reste, aucun mail.
 * Lancer sur la RECETTE : `DATABASE_URL=…/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`.
 */
let essai: EssaiAnnule | null = null;
beforeAll(async () => {
  essai = await ouvrirEssaiAnnule();
  const { rows: [b] } = await query<{ b: string }>('SELECT current_database() AS b');
  if (b?.b !== 'svav_recette' && !String(b?.b).startsWith('svav_test')) throw new Error(`⛔ base « ${b?.b} » : la recette ou une base d’essai seulement`);
  const { rows: [t] } = await query<{ ok: boolean }>(`SELECT to_regclass('public.gestion_geste_idempotent') IS NOT NULL AS ok`);
  if (t?.ok !== true) throw new Error('⛔ la migration 573 (gestion_geste_idempotent) n’est pas appliquée sur cette base');
});
afterAll(async () => { await essai?.annuler(); });

const AUTEUR = { id: null, libelle: '_TEST-GESTE itest' };

describe('la garde réelle, sur la base de recette (transaction annulée)', () => {
  it('trois requêtes de la MÊME clé, l’une après l’autre : UN seul envoi ; les deux autres rejouent la réponse de la première, avec deja: true', async () => {
    const cle = nouvelleCleGeste('_test-geste-suite');
    let envois = 0;
    const geste = async () => { envois += 1; return { statut: 200, corps: { etat: 'ok', data: { relanceLe: '2026-12-17T10:00:00Z', envoi: envois } } }; };
    const a = await avecGesteIdempotent({ cle, action: '_test:relancer', auteur: AUTEUR }, geste);
    const b = await avecGesteIdempotent({ cle, action: '_test:relancer', auteur: AUTEUR }, geste);
    const c = await avecGesteIdempotent({ cle, action: '_test:relancer', auteur: AUTEUR }, geste);
    expect(envois).toBe(1);
    expect(a).toEqual({ statut: 200, corps: { etat: 'ok', data: { relanceLe: '2026-12-17T10:00:00Z', envoi: 1 } }, deja: false });
    expect(b).toEqual({ statut: 200, corps: { etat: 'ok', data: { relanceLe: '2026-12-17T10:00:00Z', envoi: 1 }, deja: true }, deja: true });
    expect(c).toEqual(b);
    const { rows } = await query<{ action: string; auteur_libelle: string; fini: boolean; statut: number }>(
      `SELECT action, auteur_libelle, fini_le IS NOT NULL AS fini, statut FROM gestion_geste_idempotent WHERE cle_idempotence = $1`, [cle]);
    expect(rows).toEqual([{ action: '_test:relancer', auteur_libelle: '_TEST-GESTE itest', fini: true, statut: 200 }]);
  });

  it('la reprise arrive PENDANT que la première requête court encore : elle attend la fin, puis rejoue — toujours un seul envoi', async () => {
    const cle = nouvelleCleGeste('_test-geste-en-vol');
    let envois = 0;
    let finir: (() => void) | null = null;
    const premiere = avecGesteIdempotent({ cle, action: '_test:relancer', auteur: AUTEUR }, () => new Promise((res) => {
      envois += 1;
      finir = () => res({ statut: 200, corps: { etat: 'ok', envoi: envois } });
    }));
    // la seconde requête, 1 s « plus tard » : la ligne existe, sans fin ; elle attend ; la première finit pendant son attente
    await new Promise((r) => setTimeout(r, 50));
    const seconde = avecGesteIdempotent({ cle, action: '_test:relancer', auteur: AUTEUR }, async () => { envois += 1; return { statut: 200, corps: { etat: 'ok', envoi: envois } }; },
      { attendre: async () => { await new Promise((r) => setTimeout(r, 20)); if (finir !== null) { finir(); finir = null; } } });
    const [a, b] = await Promise.all([premiere, seconde]);
    expect(envois).toBe(1);
    expect(a).toEqual({ statut: 200, corps: { etat: 'ok', envoi: 1 }, deja: false });
    expect(b).toEqual({ statut: 200, corps: { etat: 'ok', envoi: 1, deja: true }, deja: true });
  });

  it('deux clés DIFFÉRENTES (deux clics volontaires) : deux envois — la garde ne retient que la clé, jamais le contenu', async () => {
    let envois = 0;
    const geste = async () => { envois += 1; return { statut: 200, corps: { etat: 'ok' } }; };
    await avecGesteIdempotent({ cle: nouvelleCleGeste('_test-geste-clic'), action: '_test:creer', auteur: AUTEUR }, geste);
    await avecGesteIdempotent({ cle: nouvelleCleGeste('_test-geste-clic'), action: '_test:creer', auteur: AUTEUR }, geste);
    expect(envois).toBe(2);
  });

  it('une clé refusée par la base (7 caractères : la contrainte de la table) ne passe pas la garde — la route, elle, la refuse avant (cleGesteRecue)', async () => {
    await expect(query(`INSERT INTO gestion_geste_idempotent (cle_idempotence, action) VALUES ('1234567', '_test')`)).rejects.toThrow();
  });

  it('la garde d’une ROUTE : la réponse d’origine la première fois, la rejouée ensuite (même statut, deja: true), un seul passage dans la route', async () => {
    const cle = nouvelleCleGeste('_test-geste-route');
    let passages = 0;
    const route = async () => { passages += 1; return Response.json({ etat: 'ok', data: { demandeId: 999_001 } }, { status: 200 }); };
    const a = await routeAvecGesteIdempotent({ cle, action: '_test:complement:creer', auteur: AUTEUR }, route);
    const b = await routeAvecGesteIdempotent({ cle, action: '_test:complement:creer', auteur: AUTEUR }, route);
    expect(passages).toBe(1);
    expect(await a.json()).toEqual({ etat: 'ok', data: { demandeId: 999_001 } });
    expect(b.status).toBe(200);
    expect(await b.json()).toEqual({ etat: 'ok', data: { demandeId: 999_001 }, deja: true });
  });

  /* 🔒 (2e lot, 17/12/2026) la création d'un compte rend un mot de passe temporaire : la réponse ÉCRITE dans la table (et donc rejouée) est RÉDIGÉE par
     `deps.rediger` — le secret ne dort jamais en base ; la première réponse, elle, le porte comme avant. */
  it('🔒 `rediger` : la réponse écrite dans la table et rejouée n’a plus le secret de la première réponse (le mot de passe temporaire d’un compte)', async () => {
    const cle = nouvelleCleGeste('_test-geste-redige');
    let passages = 0;
    const route = async () => { passages += 1; return Response.json({ compte: { id: 999_002 }, motDePasseTemporaire: 'Tmp-secret-essai' }, { status: 201 }); };
    const rediger = (corps: unknown) => ({ ...(corps as Record<string, unknown>), motDePasseTemporaire: null });
    const a = await routeAvecGesteIdempotent({ cle, action: '_test:compte:creer', auteur: AUTEUR }, route, { rediger });
    const b = await routeAvecGesteIdempotent({ cle, action: '_test:compte:creer', auteur: AUTEUR }, route, { rediger });
    expect(passages).toBe(1);
    expect(a.status).toBe(201);
    expect(await a.json()).toEqual({ compte: { id: 999_002 }, motDePasseTemporaire: 'Tmp-secret-essai' });
    expect(b.status).toBe(201);
    expect(await b.json()).toEqual({ compte: { id: 999_002 }, motDePasseTemporaire: null, deja: true });
    const { rows: [l] } = await query<{ reponse: string }>(`SELECT reponse::text AS reponse FROM gestion_geste_idempotent WHERE cle_idempotence = $1`, [cle]);
    expect(l.reponse).not.toContain('Tmp-secret-essai');
    expect(JSON.parse(l.reponse)).toMatchObject({ compte: { id: 999_002 }, motDePasseTemporaire: null });
  });
});
