import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

/**
 * ══ 🔴🔴 L'ADRESSE PUBLIQUE DE LA RECETTE (Arno, 14/12/2026, (B)) ═══════════════════════════════════════════════════════════════════════════════════
 * « au démarrage de la recette, si RECETTE_URL_PUBLIQUE ne répond pas, un avertissement clair s'affiche dans le terminal et dans le bandeau RECETTE
 * (« Adresse publique injoignable : les liens des mails ne s'ouvriront pas hors de ce Mac ») ». Épreuves : la lecture d'une sonde ; la sonde (réseau
 * doublé) ; la mémoire du processus ; le terminal ; le bandeau ; hors recette, rien. Et la boîte de test : « Ouvrir en local ».
 */
const boite = vi.hoisted(() => ({ entrees: [] as unknown[] }));
vi.mock('./boite', async (importOriginal) => ({ ...(await importOriginal<typeof import('./boite')>()), lireBoite: vi.fn(() => boite.entrees) }));
vi.mock('./installer', () => ({ verrouRecettePose: vi.fn(() => true) }));
vi.mock('next/navigation', () => ({ notFound: vi.fn(() => { throw new Error('404'); }) }));
import { CHEMIN_SONDE, etatAdressePubliqueCourant, lireSonde, MOT_ADRESSE_INJOIGNABLE, MOT_SANS_ADRESSE_PUBLIQUE, oublierAdressePublique, sonderAdresse,
  suivreAdressePublique } from './adressePublique';
import AdminGroupLayout from '../../(admin)/layout';
import PageRecette from '../../(admin)/admin/(protected)/recette/page';

const TUNNEL = 'https://essai-svav.trycloudflare.com';
const RECETTE = { SVAV_RECETTE: '1', GESTION_URL_APPLICATION: TUNNEL };
const reponse = (statut: number) => vi.fn(async () => new Response(null, { status: statut }));
const panne = (code: string) => vi.fn(async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code } }); });
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
beforeEach(() => { oublierAdressePublique(); boite.entrees = []; });
afterEach(() => { oublierAdressePublique(); vi.unstubAllEnvs(); });

describe('🔴 la lecture d’une sonde, la sonde', () => {
  it('injoignable : réseau en échec, tunnel introuvable (530), passerelle en défaut (sauf au démarrage) ; sinon joignable', () => {
    expect(lireSonde({ erreur: 'ENOTFOUND' })).toEqual({ joignable: false, motif: 'ENOTFOUND' });
    expect(lireSonde({ statut: 530 })).toEqual({ joignable: false, motif: 'tunnel introuvable (530)' });
    expect(lireSonde({ statut: 502 }).joignable).toBe(false);
    expect(lireSonde({ statut: 502 }, { auDemarrage: true }).joignable).toBe(true);
    expect([lireSonde({ statut: 200 }).joignable, lireSonde({ statut: 404 }).joignable]).toEqual([true, true]);
  });
  it('une lecture GET du fichier public, jamais d’exception', async () => {
    const f = reponse(200);
    expect(await sonderAdresse(TUNNEL, f as unknown as typeof fetch)).toEqual({ joignable: true, motif: 'répond (200)' });
    expect(f).toHaveBeenCalledWith(`${TUNNEL}${CHEMIN_SONDE}`, expect.objectContaining({ method: 'GET' }));
    expect(await sonderAdresse(TUNNEL, panne('ENOTFOUND') as unknown as typeof fetch)).toEqual({ joignable: false, motif: 'ENOTFOUND' });
  });
});

describe('🔴🔴 au démarrage : le terminal ; puis le bandeau', () => {
  it('tunnel injoignable : le terminal le dit (une fois), la mémoire aussi ; revenu : le terminal le dit', async () => {
    const dire = vi.fn();
    let f: ReturnType<typeof vi.fn> = panne('ENOTFOUND');
    suivreAdressePublique(RECETTE, dire, { f: ((...a: unknown[]) => (f as unknown as (...x: unknown[]) => unknown)(...a)) as unknown as typeof fetch, premierDelaiMs: 0, periodeMs: 20 });
    await attendre(60);
    expect(etatAdressePubliqueCourant(RECETTE)).toMatchObject({ etat: 'injoignable', adresse: TUNNEL, motif: 'ENOTFOUND' });
    expect(dire.mock.calls.filter(([m]) => String(m).includes(MOT_ADRESSE_INJOIGNABLE))).toHaveLength(1);
    f = reponse(200);
    await attendre(60);
    expect(etatAdressePubliqueCourant(RECETTE).etat).toBe('joignable');
    expect(dire).toHaveBeenCalledWith(`[RECETTE] Adresse publique de nouveau joignable : ${TUNNEL}.`);
  });
  it('sans adresse publique : une ligne au terminal, « absente » ; hors recette : rien', () => {
    const dire = vi.fn();
    suivreAdressePublique({ SVAV_RECETTE: '1' }, dire);
    expect(dire).toHaveBeenCalledWith(`[RECETTE] ${MOT_SANS_ADRESSE_PUBLIQUE} (http://localhost:3000).`);
    expect(etatAdressePubliqueCourant({ SVAV_RECETTE: '1' }).etat).toBe('absente');
    const rien = vi.fn();
    suivreAdressePublique({ GESTION_URL_APPLICATION: TUNNEL }, rien);
    expect(rien).not.toHaveBeenCalled();
    expect(etatAdressePubliqueCourant({ GESTION_URL_APPLICATION: TUNNEL }).etat).toBe('inconnu');
  });
  it('le BANDEAU RECETTE : la phrase d’Arno quand le tunnel est injoignable ; « Aucune adresse publique » sans tunnel ; rien quand il répond', async () => {
    for (const [k, v] of Object.entries(RECETTE)) vi.stubEnv(k, v);
    suivreAdressePublique(RECETTE, vi.fn(), { f: panne('ENOTFOUND') as unknown as typeof fetch, premierDelaiMs: 0, periodeMs: 60_000 });
    await attendre(30);
    const h = renderToStaticMarkup(AdminGroupLayout({ children: null }));
    expect(h).toContain('id="bandeau-recette"');
    expect(h).toContain('data-recette-adresse-publique="injoignable"');
    expect(h).toContain(`⚠ ${MOT_ADRESSE_INJOIGNABLE}`);
    vi.stubEnv('GESTION_URL_APPLICATION', '');
    expect(renderToStaticMarkup(AdminGroupLayout({ children: null }))).toContain(MOT_SANS_ADRESSE_PUBLIQUE);
    oublierAdressePublique();
    vi.stubEnv('GESTION_URL_APPLICATION', TUNNEL);
    suivreAdressePublique(RECETTE, vi.fn(), { f: reponse(200) as unknown as typeof fetch, premierDelaiMs: 0, periodeMs: 60_000 });
    await attendre(30);
    expect(renderToStaticMarkup(AdminGroupLayout({ children: null }))).not.toContain('data-recette-adresse-publique');
  });
});

describe('🔴 la sonde démarre au premier affichage si elle ne tourne pas encore (serveur relancé à chaud)', () => {
  it('« demarrer » : la minuterie part, l’état suit ; sans « demarrer » : rien ne part', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(etatAdressePubliqueCourant(RECETTE).etat).toBe('inconnu');
    await attendre(20);
    expect(f).not.toHaveBeenCalled();
    expect(etatAdressePubliqueCourant(RECETTE, { demarrer: true }).etat).toBe('inconnu');
    await attendre(40);
    expect(etatAdressePubliqueCourant(RECETTE).etat).toBe('injoignable');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(MOT_ADRESSE_INJOIGNABLE));
    f.mockRestore(); warn.mockRestore();
  });
});

describe('🔴🔴 la boîte de test : « Ouvrir en local » à côté de chaque lien d’un mail de complément', () => {
  it('le lien original, puis « Ouvrir en local » (http://localhost:3000/complement/…) ; l’arrêt des rappels aussi', async () => {
    vi.stubEnv('SVAV_RECETTE', '1');
    boite.entrees = [{ quand: '2026-12-14T17:00:00.000Z', canal: 'complement', issue: 'simule', a: 'proprietaire@exemple.test', objet: 'Votre dossier — _TEST',
      apercu: 'Simulé', liens: [{ original: `${TUNNEL}/complement/JETON`, local: 'http://localhost:3000/complement/JETON', sorte: 'formulaire' },
        { original: `${TUNNEL}/complement/JETON/arret`, local: 'http://localhost:3000/complement/JETON/arret', sorte: 'arret' }] }];
    const h = renderToStaticMarkup(await PageRecette({ searchParams: Promise.resolve({}) }));
    expect(h).toContain('Mail de complément propriétaire (ses liens)');
    expect(h).toContain(`Formulaire : <a href="${TUNNEL}/complement/JETON" target="_blank" rel="noopener noreferrer" data-boite-lien-original="true">`);
    expect(h).toContain('<a href="http://localhost:3000/complement/JETON" target="_blank" rel="noopener noreferrer" data-boite-ouvrir-local="true"');
    expect(h).toContain('Ouvrir en local');
    expect(h).toContain('href="http://localhost:3000/complement/JETON/arret"');
  });
});
