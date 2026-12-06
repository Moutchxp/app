import { describe, expect, it } from 'vitest';
import { lecturesDesEcrans } from './sondeEcrans';

/**
 * ══ 🔴🔴 SONDE DES ÉCRANS DU SERVEUR DE RECETTE (Arno, 01/12/2026, 23h48 : « Ton banc ne l'a pas vu ») — LECTURE SEULE, À LANCER À LA DEMANDE ═════════════
 * La panne du 01/12/2026 (« Lecture impossible : le serveur n'a pas répondu » sur « 20 % à restituer » et « Assurance PNO ») était celle du SERVEUR EN COURS :
 * le rechargement à chaud de Turbopack avait perdu un module de la route `/api/admin/gestion/preavis` (« module factory is not available », 318 réponses 500) ;
 * le code était juste — ni un test unitaire ni le banc ne la voient. Cette sonde interroge le VRAI serveur, comme l'écran : chaque lecture de chaque écran
 * (Gestion ET Location), code HTTP, durée, données présentes.
 *   · la session : signée EN MÉMOIRE par le mécanisme de l'application (`signerJeton`) pour le compte de RECETTE donné, jamais écrite ni affichée ;
 *   · REFUS si la base n'est pas « svav_recette » ou le serveur pas sur localhost ; des GET seulement : rien n'est écrit, aucun mail.
 * Lancement (n'écrit rien) : DATABASE_URL=…/svav_recette SONDE_COMPTE=<identifiant> npx vitest run --config vitest.integration.config.ts app/lib/suivis/sondeEcrans.itest.ts
 */
describe('🔴🔴 le serveur de recette répond sur chaque écran', () => {
  it('chaque lecture : 200 et ses données (durées affichées)', async () => {
    const { nomDeBase } = await import('../recette/garde');
    if (nomDeBase(process.env.DATABASE_URL) !== 'svav_recette') throw new Error('⛔ REFUS : la base n’est pas svav_recette.');
    const serveur = process.env.SONDE_SERVEUR ?? 'http://localhost:3000';
    if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(serveur)) throw new Error('⛔ REFUS : la sonde n’interroge que le serveur local.');
    const { query } = await import('../db/client');
    const { NOM_COOKIE, signerJeton, permsToutes } = await import('../admin/session');
    const { empreinteMotDePasse, lireEtatCompte } = await import('../admin/etatSession');
    const { rows } = await query<{ id: string; role: 'administrateur' | 'collaborateur'; mot_de_passe: string }>('SELECT id::text, role, mot_de_passe FROM admin_utilisateur WHERE identifiant = $1 AND actif', [process.env.SONDE_COMPTE ?? '']);
    if (rows[0] === undefined) throw new Error('⛔ Compte de recette introuvable (SONDE_COMPTE).');
    // 🔴 (06/12/2026) un jeton sans l'empreinte du mot de passe du compte n'est plus accepté : la sonde la lit en base, comme la connexion.
    const jeton = await signerJeton({ sub: Number(rows[0].id), identifiant: process.env.SONDE_COMPTE ?? null, role: rows[0].role, perms: permsToutes(), doitChanger: false, peutModifierPermis: false,
      empreinteMdp: empreinteMotDePasse(rows[0].mot_de_passe), versionSession: (await lireEtatCompte(Number(rows[0].id)))?.versionSession ?? undefined });
    const echecs: string[] = [];
    for (const l of lecturesDesEcrans()) {
      const t0 = performance.now();
      const r = await fetch(`${serveur}${l.chemin}`, { headers: { cookie: `${NOM_COOKIE}=${jeton}` }, cache: 'no-store' }).catch(() => null);
      const ms = Math.round(performance.now() - t0);
      const corps = r === null ? null : await r.json().catch(() => null) as Record<string, unknown> | null;
      const data = corps !== null && 'etat' in corps ? corps.data : corps;
      const ok = r !== null && r.status === 200 && l.donnees(data);
      if (!ok) echecs.push(`${l.tuile} ${l.ecran} (${r?.status ?? 'sans réponse'})`);
      const n = data !== null && typeof data === 'object' && Array.isArray((data as { lignes?: unknown }).lignes) ? ` · ${(data as { lignes: unknown[] }).lignes.length} lignes` : '';
      console.log(`${ok ? '✓' : '✗'} ${l.tuile.padEnd(8)} ${l.ecran.padEnd(34)} ${String(r?.status ?? '—').padEnd(4)} ${String(ms).padStart(6)} ms${n}`);
    }
    expect(echecs).toEqual([]);
  }, 120_000);
});
