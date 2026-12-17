import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 LE LIEN DU MAIL AU PROPRIÉTAIRE (Arno, 14/12/2026, (B)) ═══════════════════════════════════════════════════════════════════════════════════
 * ARNO : « vérifier que le mail envoyé au propriétaire contient bien un lien valide pour qu'il puisse rentrer ses informations, car à chaque fois que je
 * clique dessus j'arrive sur une page d'erreur. »
 * Épreuves : en PRODUCTION SIMULÉE, le lien généré est https://authentification.sansvisavis.com/complement/<jeton> et, OUVERT, il donne le FORMULAIRE
 * (200) ; en recette : l'adresse publique (le tunnel) ou, sans elle, ce Mac ; hors recette, jamais un tunnel ; un lien expiré, déjà utilisé, inconnu, ou
 * une panne : la page claire en français, jamais une erreur technique ; la route publique passe le jeton tel quel.
 */
const boite = vi.hoisted(() => ({ depots: [] as Record<string, unknown>[] }));
vi.mock('../../recette/boite', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../recette/boite')>()),
  deposerDansBoite: vi.fn((e: Record<string, unknown>) => { boite.depots.push(e); }),
}));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: vi.fn(async () => ({ adresseGestion: 'gestion@criterimmo.fr' })) }));
import { genererJeton } from './jeton';
import { liensPublics } from './demandeRepo';
import { afficher, type DepsPage } from './pagePublique';
import { AIDE_NEUTRE, MESSAGE_NEUTRE } from './rendu';
import type { LecturePublique } from './publicRepo';
import { envoyerMailComplement } from './envoi';
import { liensComplementDuTexte } from '../../recette/boite';

const PROD = { GESTION_URL_APPLICATION: 'https://authentification.sansvisavis.com', NODE_ENV: 'production' };
const LECTURE: LecturePublique = { adresse: '8 rue _TEST COMPLEMENT, 92400 Courbevoie', prenom: 'Paul', nom: '_TEST', civilite: 'M.', champs: ['surfaceM2', 'etage'] };
function deps(o: { lecture?: LecturePublique | null; panne?: boolean } = {}): DepsPage {
  return {
    lire: vi.fn(async () => { if (o.panne) throw new Error('base injoignable'); return o.lecture === undefined ? LECTURE : o.lecture; }),
    deposer: vi.fn(async () => 'ok' as const), journaliser: vi.fn(async () => {}), apresDepot: vi.fn(async () => {}),
    maintenant: () => 1_800_000_000_000, attendre: vi.fn(async () => {}), aujourdhui: () => '2026-12-14', piecesDisponibles: async () => true,
  };
}
beforeEach(() => { vi.stubEnv('GESTION_JETON_CLE', 'cd'.repeat(32)); boite.depots = []; });
afterEach(() => { vi.unstubAllEnvs(); });

describe('🔴🔴 en production simulée : le lien généré, puis OUVERT, donne le formulaire', () => {
  it('https://authentification.sansvisavis.com/complement/<jeton> (et l’arrêt des rappels) ; jamais localhost, jamais un tunnel', () => {
    const { jeton } = genererJeton();
    expect(liensPublics(jeton, PROD)).toEqual({ lien: `https://authentification.sansvisavis.com/complement/${jeton}`,
      lienArret: `https://authentification.sansvisavis.com/complement/${jeton}/arret` });
    // hors recette, un tunnel est refusé : jamais un lien mort en production (repli sur ce serveur)
    expect(liensPublics(jeton, { GESTION_URL_APPLICATION: 'https://essai-mort.trycloudflare.com' }).lien).toBe(`http://localhost:3000/complement/${jeton}`);
  });
  it('le lien ouvert : 200, le formulaire (son envoi revient au même lien), aucune page d’erreur', async () => {
    const { jeton } = genererJeton();
    const { lien } = liensPublics(jeton, PROD);
    const r = await afficher(new Request(lien, { headers: { host: 'authentification.sansvisavis.com' } }), jeton, deps());
    const html = await r.text();
    expect(r.status).toBe(200);
    expect(html).toContain(`<form method="post" action="/complement/${jeton}"`);
    expect(html).toContain('Envoyer mes informations');
    expect(html).toContain('8 rue _TEST COMPLEMENT, 92400 Courbevoie');
    expect(html).not.toContain(MESSAGE_NEUTRE);
  });
});

describe('🔴 en recette : l’adresse publique (le tunnel), sinon ce Mac', () => {
  it('tunnel posé par « npm run recette » : les liens le prennent ; sans lui : http://localhost:3000', () => {
    const { jeton } = genererJeton();
    expect(liensPublics(jeton, { SVAV_RECETTE: '1', GESTION_URL_APPLICATION: 'https://essai-svav.trycloudflare.com' }).lien).toBe(`https://essai-svav.trycloudflare.com/complement/${jeton}`);
    expect(liensPublics(jeton, { SVAV_RECETTE: '1' }).lien).toBe(`http://localhost:3000/complement/${jeton}`);
  });
});

describe('🔴🔴 un lien inconnu, ou une panne : la page claire en français, jamais une erreur technique', () => {
  it.each([['inconnu (la base ne le rend pas)', { lecture: null }], ['une panne de la base', { panne: true }]] as const)('%s', async (_n, o) => {
    const { jeton } = genererJeton();
    const r = await afficher(new Request(liensPublics(jeton, PROD).lien), jeton, deps(o));
    const html = await r.text();
    expect(r.status).toBe(404);
    expect(html).toContain('<title>Lien non valide');
    expect(html).toContain(MESSAGE_NEUTRE);
    expect(html).toContain(AIDE_NEUTRE);
    expect(html).not.toMatch(/Error|stack|exception/i);
  });
  it('un jeton illisible : la même page', async () => {
    const r = await afficher(new Request('https://authentification.sansvisavis.com/complement/pas-un-jeton'), 'pas-un-jeton', deps());
    expect([r.status, (await r.text()).includes(MESSAGE_NEUTRE)]).toEqual([404, true]);
  });
  it('les mots : « Ce lien n’est plus valide. Contactez votre gestionnaire. », et quoi faire — 🔴🔴 (Arno, 17/12/2026) jamais une durée ni « expiré »', () => {
    expect(MESSAGE_NEUTRE).toBe('Ce lien n’est plus valide. Contactez votre gestionnaire.');
    expect(AIDE_NEUTRE).toBe('Pour transmettre des informations, votre gestionnaire peut vous envoyer un nouveau lien.');
    expect(`${MESSAGE_NEUTRE} ${AIDE_NEUTRE}`).not.toMatch(/expir|jours|durée|échéance/i);
  });
});

describe('🔴 la route publique passe le jeton tel quel à la page', () => {
  it('GET /complement/<jeton> → afficher(requête, jeton)', async () => {
    vi.resetModules();
    const afficherEspion = vi.fn(async () => new Response('ok'));
    vi.doMock('../../../lib/location/complement/pagePublique', () => ({ afficher: afficherEspion, envoyer: vi.fn() }));
    vi.doMock('server-only', () => ({}));
    const route = await import('../../../complement/[jeton]/route');
    const req = new Request('https://authentification.sansvisavis.com/complement/JETON_TEST');
    await route.GET(req, { params: Promise.resolve({ jeton: 'JETON_TEST' }) });
    expect(afficherEspion).toHaveBeenCalledWith(req, 'JETON_TEST');
    vi.doUnmock('../../../lib/location/complement/pagePublique');
  });
});

describe('🔴🔴 la boîte de test : chaque mail de complément, ses liens et « Ouvrir en local »', () => {
  const texte = (base: string, j: string) => `Bonjour,\n\nCompléter mes informations : ${base}/complement/${j}\nNe plus recevoir ces rappels : ${base}/complement/${j}/arret\n`;
  it('les liens du texte : le formulaire et l’arrêt, chacun avec son pendant sur ce Mac ; une seule fois chacun ; rien d’autre', () => {
    const t = `${texte('https://essai-svav.trycloudflare.com', 'AbC_d-9')}\nRevoir : https://essai-svav.trycloudflare.com/complement/AbC_d-9\nAutre : https://exemple.fr/admin/x`;
    expect(liensComplementDuTexte(t)).toEqual([
      { original: 'https://essai-svav.trycloudflare.com/complement/AbC_d-9', local: 'http://localhost:3000/complement/AbC_d-9', sorte: 'formulaire' },
      { original: 'https://essai-svav.trycloudflare.com/complement/AbC_d-9/arret', local: 'http://localhost:3000/complement/AbC_d-9/arret', sorte: 'arret' }]);
  });
  const MAIL = (base: string) => ({ a: ['proprietaire@exemple.test'], objet: 'Votre dossier — _TEST', texte: texte(base, 'JETON_ESSAI'), html: '<p>…</p>' });
  it('recette sans adresse d’essai : simulé, noté AVEC ses liens', async () => {
    const r = await envoyerMailComplement(MAIL('http://localhost:3000'), { env: { SVAV_RECETTE: '1' } });
    expect(r).toMatchObject({ ok: true, simule: true });
    expect(boite.depots).toHaveLength(1);
    expect(boite.depots[0]).toMatchObject({ canal: 'complement', issue: 'simule', a: 'proprietaire@exemple.test', objet: 'Votre dossier — _TEST',
      liens: [{ local: 'http://localhost:3000/complement/JETON_ESSAI', sorte: 'formulaire' }, { sorte: 'arret' }] });
  });
  it('recette avec l’adresse d’essai : parti (redirigé), noté avec ses liens ; hors recette : rien dans la boîte', async () => {
    const transport = { envoyer: vi.fn(async () => ({ ok: true as const, id: 'gmail-1', factice: true })) };
    const r = await envoyerMailComplement(MAIL('https://essai-svav.trycloudflare.com'), { env: { SVAV_RECETTE: '1', RECETTE_ENVOI_REEL_VERS: 'a.jorel@sansvisavis.com' }, transport });
    expect(r).toMatchObject({ ok: true, redirige: true });
    expect(boite.depots[0]).toMatchObject({ canal: 'complement', issue: 'envoye_reel',
      liens: [{ original: 'https://essai-svav.trycloudflare.com/complement/JETON_ESSAI', local: 'http://localhost:3000/complement/JETON_ESSAI' }, { sorte: 'arret' }] });
    boite.depots = [];
    await envoyerMailComplement(MAIL('https://authentification.sansvisavis.com'), { env: { NODE_ENV: 'production' }, transport });
    expect(boite.depots).toEqual([]);
  });
});
