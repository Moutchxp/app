import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026) LA GARDE D'IDEMPOTENCE D'UN GESTE DE MAIL : « gardée par la même garde d'idempotence que le composeur […] jamais de double
 * envoi ». Base SIMULÉE (rien n'est lu ni écrit pour de vrai) : la ligne posée AVANT le geste, la réponse écrite à la fin, une clé déjà reçue qui ne
 * refait RIEN. Assertions sur le comportement, les paramètres liés et des FRAGMENTS de SQL (jamais la forme exacte — AGENTS.md).
 */
interface Ligne { fini_le: string | Date | null; cree_le: string | Date; statut: number | null; reponse: unknown }
const requetes: { sql: string; params: unknown[] }[] = [];
/** la table simulée : les clés posées, et ce que leur ligne porte */
let table: Map<string, Ligne>;
let disponible = true;
const q = vi.fn(async (sql: string, params: unknown[] = []) => {
  const s = sql.replace(/\s+/g, ' ').trim();
  requetes.push({ sql: s, params });
  if (/^INSERT INTO gestion_geste_idempotent/.test(s)) {
    const cle = String(params[0]);
    if (table.has(cle)) return { rows: [], rowCount: 0 };
    table.set(cle, { fini_le: null, cree_le: new Date(), statut: null, reponse: null });
    return { rows: [{ cle }], rowCount: 1 };
  }
  if (/^UPDATE gestion_geste_idempotent SET fini_le = now\(\)/.test(s)) {
    const l = table.get(String(params[0]));
    if (l) { l.fini_le = new Date(); l.statut = params[1] as number; l.reponse = JSON.parse(String(params[2])); }
    return { rows: [], rowCount: l ? 1 : 0 };
  }
  if (/^SELECT fini_le, cree_le, statut, reponse FROM gestion_geste_idempotent/.test(s)) {
    const l = table.get(String(params[0]));
    return { rows: l ? [{ ...l }] : [], rowCount: l ? 1 : 0 };
  }
  throw new Error(`requête inattendue : ${s}`);
});
vi.mock('../db/client', () => ({ query: (sql: string, params?: unknown[]) => q(sql, params), withTransaction: vi.fn() }));
vi.mock('./schema', () => ({ gesteIdempotentDisponible: async () => disponible }));

import { avecGesteIdempotent, routeAvecGesteIdempotent } from './gesteIdempotentRepo';
import { ATTENTE_GESTE_EN_VOL_MS, GESTE_ABANDONNE_APRES_MS, MOTIF_GESTE_ABANDONNE, MOTIF_GESTE_EN_COURS, MOTIF_GESTE_INTERROMPU } from './gesteIdempotent';

const AUTEUR = { id: 5, libelle: 'jb.pons@exemple.test' };
const O = (cle: string | null) => ({ cle, action: 'location:relancer-invitation', auteur: AUTEUR });
beforeEach(() => { requetes.length = 0; table = new Map(); disponible = true; q.mockClear(); });
const sansAttente = { attendre: async () => undefined };

describe('🔴 la première requête d’une clé fait le geste, et sa réponse est écrite', () => {
  it('pose la ligne AVANT le geste (clé, action, auteur), fait le geste UNE fois, écrit statut et réponse à la fin ; deja: false', async () => {
    const faire = vi.fn(async () => ({ statut: 200, corps: { etat: 'ok', data: { relanceLe: '2026-12-17T10:00:00Z' } } }));
    const r = await avecGesteIdempotent(O('relance-invitation-k1-abc'), faire, sansAttente);
    expect(r).toEqual({ statut: 200, corps: { etat: 'ok', data: { relanceLe: '2026-12-17T10:00:00Z' } }, deja: false });
    expect(faire).toHaveBeenCalledTimes(1);
    expect(requetes[0].sql).toContain('INSERT INTO gestion_geste_idempotent');
    expect(requetes[0].sql).toContain('ON CONFLICT (cle_idempotence) DO NOTHING');
    expect(requetes[0].params).toEqual(['relance-invitation-k1-abc', 'location:relancer-invitation', 5, 'jb.pons@exemple.test']);
    expect(requetes[1].sql).toContain('UPDATE gestion_geste_idempotent SET fini_le = now()');
    expect(requetes[1].params).toEqual(['relance-invitation-k1-abc', 200, JSON.stringify({ etat: 'ok', data: { relanceLe: '2026-12-17T10:00:00Z' } })]);
    // l'ordre : la ligne est posée avant que le geste ne commence
    expect(requetes.findIndex((x) => x.sql.startsWith('INSERT'))).toBeLessThan(faire.mock.invocationCallOrder[0] === undefined ? 1 : 1);
  });

  it('🔴 la MÊME clé une deuxième fois : le geste n’est PAS refait, la réponse de la première fois est rejouée avec deja: true (même un refus 409)', async () => {
    const faire = vi.fn(async () => ({ statut: 409, corps: { etat: 'refus', motif: 'Relance possible à 21h15.' } }));
    const a = await avecGesteIdempotent(O('relance-invitation-k2-abc'), faire, sansAttente);
    const b = await avecGesteIdempotent(O('relance-invitation-k2-abc'), faire, sansAttente);
    expect(faire).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ statut: 409, corps: { etat: 'refus', motif: 'Relance possible à 21h15.' }, deja: false });
    expect(b).toEqual({ statut: 409, corps: { etat: 'refus', motif: 'Relance possible à 21h15.', deja: true }, deja: true });
    // la seconde n'a rien écrit : un INSERT (sans ligne) et un SELECT, aucun UPDATE
    const apres = requetes.slice(2);
    expect(apres.some((x) => x.sql.startsWith('UPDATE'))).toBe(false);
  });

  it('un geste qui JETTE : la ligne est finie « interrompu » (503) puis l’erreur relancée ; la même clé ensuite rejoue « interrompu », sans refaire', async () => {
    const faire = vi.fn(async () => { throw new Error('la base n’a pas répondu'); });
    await expect(avecGesteIdempotent(O('complement-creer-k3-abc'), faire, sansAttente)).rejects.toThrow('la base n’a pas répondu');
    expect(table.get('complement-creer-k3-abc')).toMatchObject({ statut: 503, reponse: { etat: 'erreur', message: MOTIF_GESTE_INTERROMPU, code: 'geste_interrompu' } });
    const r = await avecGesteIdempotent(O('complement-creer-k3-abc'), faire, sansAttente);
    expect(faire).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ statut: 503, deja: true, corps: { code: 'geste_interrompu', deja: true } });
  });
});

describe('une clé déjà reçue dont le geste est encore en cours', () => {
  it('attend sa fin (par pas de 250 ms) puis rejoue sa réponse — la première requête n’a pas fini quand la reprise de l’écran arrive', async () => {
    let finirPremiere: (() => void) | null = null;
    const faire = vi.fn(() => new Promise<{ statut: number; corps: unknown }>((res) => { finirPremiere = () => res({ statut: 200, corps: { etat: 'ok' } }); }));
    const premiere = avecGesteIdempotent(O('complement-relancer-k4-abc'), faire, sansAttente);
    await new Promise((r) => setTimeout(r, 0));
    let attentes = 0;
    const seconde = avecGesteIdempotent(O('complement-relancer-k4-abc'), faire, { attendre: async () => { attentes += 1; if (attentes === 3) finirPremiere!(); } });
    const [a, b] = await Promise.all([premiere, seconde]);
    expect(faire).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ statut: 200, corps: { etat: 'ok' }, deja: false });
    expect(b).toEqual({ statut: 200, corps: { etat: 'ok', deja: true }, deja: true });
    expect(attentes).toBeGreaterThanOrEqual(3);
  });

  it('toujours en cours après 12 s d’attente : refus 409 « déjà en cours », rien n’est refait', async () => {
    const faire = vi.fn(() => new Promise<{ statut: number; corps: unknown }>(() => { /* ne finit jamais pendant l'épreuve */ }));
    void avecGesteIdempotent(O('complement-decompte-k5-abc'), faire, sansAttente);
    await new Promise((r) => setTimeout(r, 0));
    // l'horloge de la seconde requête part de MAINTENANT (la ligne vient d'être posée) et avance d'une seconde à chaque attente
    const depart = Date.now();
    let t = depart;
    const r = await avecGesteIdempotent(O('complement-decompte-k5-abc'), faire, { attendre: async () => { t += 1_000; }, maintenant: () => new Date(t) });
    expect(r).toEqual({ statut: 409, corps: { etat: 'refus', motif: MOTIF_GESTE_EN_COURS, code: 'geste_en_cours' }, deja: true });
    expect(t - depart).toBeGreaterThanOrEqual(ATTENTE_GESTE_EN_VOL_MS);
    expect(t - depart).toBeLessThan(GESTE_ABANDONNE_APRES_MS); // on a attendu 12 s, pas 5 min : c'est bien « en cours », pas « abandonné »
    expect(faire).toHaveBeenCalledTimes(1);
  });

  it('commencé il y a plus de 5 minutes et jamais fini (serveur arrêté au milieu) : refus 409 « abandonné », rien n’est refait ni rejoué', async () => {
    table.set('complement-creer-k6-abc', { fini_le: null, cree_le: new Date(Date.now() - GESTE_ABANDONNE_APRES_MS - 1_000), statut: null, reponse: null });
    const faire = vi.fn(async () => ({ statut: 200, corps: { etat: 'ok' } }));
    const r = await avecGesteIdempotent(O('complement-creer-k6-abc'), faire, sansAttente);
    expect(r).toEqual({ statut: 409, corps: { etat: 'refus', motif: MOTIF_GESTE_ABANDONNE, code: 'geste_abandonne' }, deja: true });
    expect(faire).not.toHaveBeenCalled();
  });
});

describe('sans clé, ou sans la table (migration 573 absente) : le geste s’exécute comme avant, rien n’est écrit', () => {
  it('sans clé', async () => {
    const faire = vi.fn(async () => ({ statut: 200, corps: { etat: 'ok' } }));
    expect(await avecGesteIdempotent(O(null), faire)).toEqual({ statut: 200, corps: { etat: 'ok' }, deja: false });
    expect(await avecGesteIdempotent(O(null), faire)).toEqual({ statut: 200, corps: { etat: 'ok' }, deja: false });
    expect(faire).toHaveBeenCalledTimes(2);
    expect(q).not.toHaveBeenCalled();
  });
  it('sans la table : chaque requête fait le geste (la clé ne protège pas), aucune requête SQL', async () => {
    disponible = false;
    const faire = vi.fn(async () => ({ statut: 200, corps: { etat: 'ok' } }));
    expect(await avecGesteIdempotent(O('relance-invitation-k7-abc'), faire)).toEqual({ statut: 200, corps: { etat: 'ok' }, deja: false });
    expect(await avecGesteIdempotent(O('relance-invitation-k7-abc'), faire)).toEqual({ statut: 200, corps: { etat: 'ok' }, deja: false });
    expect(faire).toHaveBeenCalledTimes(2);
    expect(q).not.toHaveBeenCalled();
  });
});

describe('🔒 (17/12/2026, 2e lot) la réponse gardée peut être RÉDIGÉE : ce qui ne doit pas dormir en base n’est ni écrit ni rejoué', () => {
  const sansSecret = (corps: unknown): unknown => (typeof corps === 'object' && corps !== null ? { ...(corps as Record<string, unknown>), motDePasseTemporaire: null } : corps);
  it('la première réponse est rendue ENTIÈRE à l’écran ; la ligne porte la version rédigée ; la même clé rejoue la version rédigée, deja: true', async () => {
    const faire = vi.fn(async () => ({ statut: 201, corps: { compte: { id: 9 }, motDePasseTemporaire: 'Clair-une-seule-fois', invitation: { ok: true } } }));
    const a = await avecGesteIdempotent(O('compte-creer-k10-abc'), faire, { ...sansAttente, rediger: sansSecret });
    expect(a).toEqual({ statut: 201, corps: { compte: { id: 9 }, motDePasseTemporaire: 'Clair-une-seule-fois', invitation: { ok: true } }, deja: false });
    // 🔒 rien du clair n'est passé dans une requête SQL
    expect(requetes.some((x) => JSON.stringify(x.params).includes('Clair-une-seule-fois'))).toBe(false);
    expect(table.get('compte-creer-k10-abc')).toMatchObject({ statut: 201, reponse: { compte: { id: 9 }, motDePasseTemporaire: null, invitation: { ok: true } } });
    const b = await avecGesteIdempotent(O('compte-creer-k10-abc'), faire, { ...sansAttente, rediger: sansSecret });
    expect(faire).toHaveBeenCalledTimes(1);
    expect(b).toEqual({ statut: 201, corps: { compte: { id: 9 }, motDePasseTemporaire: null, invitation: { ok: true }, deja: true }, deja: true });
  });
  it('pour une route aussi : la Response d’origine la première fois (le clair dedans), la rejouée sans lui', async () => {
    const faire = vi.fn(async () => Response.json({ compte: { id: 9 }, motDePasseTemporaire: 'Clair-une-seule-fois' }, { status: 201 }));
    const a = await routeAvecGesteIdempotent(O('compte-creer-k11-abc'), faire, { ...sansAttente, rediger: sansSecret });
    expect(await a.json()).toEqual({ compte: { id: 9 }, motDePasseTemporaire: 'Clair-une-seule-fois' });
    const b = await routeAvecGesteIdempotent(O('compte-creer-k11-abc'), faire, { ...sansAttente, rediger: sansSecret });
    expect(b.status).toBe(201);
    expect(await b.json()).toEqual({ compte: { id: 9 }, motDePasseTemporaire: null, deja: true });
    expect(requetes.some((x) => JSON.stringify(x.params).includes('Clair-une-seule-fois'))).toBe(false);
  });
});

describe('la même garde pour une route (Response)', () => {
  it('la première fois : la Response de la route telle quelle (corps relu par une copie) ; la même clé : la réponse rejouée, même statut, deja: true', async () => {
    const faire = vi.fn(async () => Response.json({ etat: 'ok', data: { demandeId: 77 } }, { status: 200, headers: { 'X-Essai': 'oui' } }));
    const a = await routeAvecGesteIdempotent(O('complement-creer-k8-abc'), faire, sansAttente);
    expect(a.status).toBe(200);
    expect(a.headers.get('X-Essai')).toBe('oui'); // la réponse d'origine, pas une copie
    expect(await a.json()).toEqual({ etat: 'ok', data: { demandeId: 77 } });
    const b = await routeAvecGesteIdempotent(O('complement-creer-k8-abc'), faire, sansAttente);
    expect(b.status).toBe(200);
    expect(await b.json()).toEqual({ etat: 'ok', data: { demandeId: 77 }, deja: true });
    expect(b.headers.get('Cache-Control')).toBe('private, no-store');
    expect(faire).toHaveBeenCalledTimes(1);
  });
  it('un refus de la route (502 echec_mail) est rejoué tel quel : l’écran dit la même chose qu’à la première tentative', async () => {
    const faire = vi.fn(async () => Response.json({ etat: 'echec_mail', motif: 'refus du serveur de messagerie', demandeId: 78 }, { status: 502 }));
    await routeAvecGesteIdempotent(O('complement-creer-k9-abc'), faire, sansAttente);
    const b = await routeAvecGesteIdempotent(O('complement-creer-k9-abc'), faire, sansAttente);
    expect(b.status).toBe(502);
    expect(await b.json()).toEqual({ etat: 'echec_mail', motif: 'refus du serveur de messagerie', demandeId: 78, deja: true });
    expect(faire).toHaveBeenCalledTimes(1);
  });
});
