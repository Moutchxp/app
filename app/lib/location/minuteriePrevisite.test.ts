import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * 🔴🔴 LA PRÉ-VISITE — LA MINUTERIE DU SERVEUR WEB ET LE VERROU DE LA RECETTE (Arno, 10/11/2026) :
 *   · la minuterie : toutes les 5 minutes (la première passe après 1 minute), une seule par processus, jamais deux passes à la fois,
 *     jamais sous les tests, un journal muet sur une passe calme ;
 *   · lancée par le démarrage du serveur web APRÈS le verrou de la recette ; jamais par le démon ;
 *   · VERROU RECETTE = AUCUN ENVOI : un mail de pré-visite passe par le transport des mails de la Location, dont l'envoi Gmail est
 *     intercepté (boîte de test) — le vrai `fetch` n'est jamais atteint.
 * Aucun accès réseau : `fetch` de base faux, boîte de test relevée en mémoire, identifiants Google simulés.
 */
const { depots } = vi.hoisted(() => ({ depots: [] as Record<string, unknown>[] }));
vi.mock('../recette/boite', async (orig) => ({ ...(await orig<typeof import('../recette/boite')>()), deposerDansBoite: (e: Record<string, unknown>) => { depots.push(e); } }));
vi.mock('../gestion/google', async (orig) => ({
  ...(await orig<typeof import('../gestion/google')>()),
  lireIdentifiants: () => ({ clientId: 'id', clientSecret: 'secret' }),
  rafraichirJeton: async () => ({ ok: true, valeur: 'jeton-factice' }),
}));
vi.mock('../gestion/googleJeton', async (orig) => ({ ...(await orig<typeof import('../gestion/googleJeton')>()), lireJeton: () => ({ refreshToken: 'r' }) }));

import { demarrerMinuteriePrevisite, INTERVALLE_PREVISITE_MS, oublierMinuteriePrevisite, PREMIERE_PASSE_MS } from './minuteriePrevisite';
import { demarrerServeurNode } from '../recette/demarrageNode';
import { installerVerrouRecette, retirerVerrouRecette, verrouRecettePose } from '../recette/installer';
import { transportReel } from '../gestion/envoiDemandeTache';
import { mailPrevisite, MENTION_AUTOMATIQUE } from './previsite';

const POSE = Symbol.for('svav.recette.verrouPose');
const drapeaux = globalThis as unknown as Record<symbol, boolean | undefined>;
const fetchOrigine = globalThis.fetch;
const DEV = { NODE_ENV: 'development' };

beforeEach(() => { oublierMinuteriePrevisite(); retirerVerrouRecette(); delete drapeaux[POSE]; depots.length = 0; vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { oublierMinuteriePrevisite(); retirerVerrouRecette(); delete drapeaux[POSE]; globalThis.fetch = fetchOrigine; vi.restoreAllMocks(); });

const montage = () => {
  const appels: { f: () => void; ms: number; sorte: string }[] = [];
  return {
    appels,
    programmer: (f: () => void, ms: number) => { appels.push({ f, ms, sorte: 'intervalle' }); return {}; },
    differer: (f: () => void, ms: number) => { appels.push({ f, ms, sorte: 'premiere' }); return {}; },
    // 🔴 (24/11/2026, 25/11 : alerte de retard tous les 2 jours) l'alerte « 20 % à restituer » : doublée (jamais la base sous les tests, quel que soit le jour)
    alerteVingt: async () => ({ etat: 'pas_le_moment' }),
    // 🔴 (01/12/2026, lot E3) le rappel des entretiens : doublé lui aussi (jamais la base sous les tests)
    rappelsEntretien: async () => ({ etat: 'hors_fenetre' }),
    // 🔴 (01/12/2026, 14h07, lot F1) l'alerte interne « entretien dépassé » : doublée (jamais la base sous les tests)
    alertesEntretien: async () => ({ etat: 'hors_fenetre' }),
    // 🔴 (01/12/2026, 21h28) les passes des suivis annuels : doublées (jamais la base sous les tests)
    suivisAnnuels: async () => ({}),
    // 🔴 (03/12/2026) les relances automatiques (muettes ici)
    relances: async () => ({}),
    // 🔴 (05/12/2026) les demandes de compléments au propriétaire : doublées (jamais la base sous les tests)
    complements: async () => ({ etat: 'indisponible' }),
  };
};

describe('la minuterie du serveur web', () => {
  it('jamais sous les tests', () => {
    expect(demarrerMinuteriePrevisite({ env: { VITEST: 'true' } })).toBe(false);
    expect(demarrerMinuteriePrevisite({ env: { NODE_ENV: 'test' } })).toBe(false);
  });
  it('toutes les 5 minutes, la première passe après 1 minute ; une seule minuterie par processus', () => {
    const m = montage();
    expect(demarrerMinuteriePrevisite({ env: DEV, passe: async () => null, ...m })).toBe(true);
    expect(m.appels.map((a) => [a.sorte, a.ms])).toEqual([['premiere', PREMIERE_PASSE_MS], ['intervalle', INTERVALLE_PREVISITE_MS]]);
    expect(INTERVALLE_PREVISITE_MS).toBe(300_000);
    expect(demarrerMinuteriePrevisite({ env: DEV, passe: async () => null, ...m })).toBe(false);
    expect(m.appels).toHaveLength(2);
  });
  it('jamais deux passes à la fois ; une passe calme n’écrit rien, une passe active le dit, une erreur ne remonte pas', async () => {
    const m = montage();
    let liberer: (v: { alertes: number; invitations: number; echecs: number; recapitulatif: boolean }) => void = () => {};
    const passe = vi.fn(() => new Promise<{ alertes: number; invitations: number; echecs: number; recapitulatif: boolean }>((r) => { liberer = r; }));
    const journal = vi.fn();
    demarrerMinuteriePrevisite({ env: DEV, passe, journal, ...m });
    m.appels[0].f(); m.appels[1].f();
    expect(passe).toHaveBeenCalledTimes(1);
    liberer({ alertes: 0, invitations: 0, echecs: 0, recapitulatif: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(journal).not.toHaveBeenCalled();
    passe.mockImplementationOnce(async () => ({ alertes: 3, invitations: 1, echecs: 0, recapitulatif: true }));
    m.appels[1].f();
    await new Promise((r) => setTimeout(r, 0));
    expect(journal).toHaveBeenCalledWith('[pré-visite] récapitulatif des 3 préavis en retard envoyé, 1 invitation(s) au compte rendu, 0 échec(s) (réessayés à la passe suivante)');
    passe.mockImplementationOnce(async () => { throw new Error('base injoignable'); });
    m.appels[1].f();
    await new Promise((r) => setTimeout(r, 0));
    expect(journal).toHaveBeenLastCalledWith('[pré-visite] passe impossible : base injoignable');
  });
});

describe('lancée au démarrage du serveur web, APRÈS le verrou de la recette — jamais par le démon', () => {
  it('recette : le verrou est déjà posé quand la minuterie est lancée', async () => {
    globalThis.fetch = (async () => new Response('faux')) as typeof fetch;
    let verrouAuLancement: boolean | null = null;
    await demarrerServeurNode({ env: { SVAV_RECETTE: '1', NODE_ENV: 'development' }, nomMachine: () => 'mac-arno', sortir: () => {},
      minuterie: () => { verrouAuLancement = verrouRecettePose(); return true; } });
    expect(verrouAuLancement).toBe(true);
  });
  it('production (recette refusée) : la minuterie est lancée, sans verrou', async () => {
    const minuterie = vi.fn(() => true);
    await demarrerServeurNode({ env: { NODE_ENV: 'production' }, nomMachine: () => 'svav-prod', sortir: () => {}, minuterie });
    expect(minuterie).toHaveBeenCalledTimes(1);
    expect(verrouRecettePose()).toBe(false);
  });
  it('recette demandée mais verrou impossible : le serveur s’arrête, la minuterie n’est pas lancée', async () => {
    const minuterie = vi.fn(() => true);
    const sortir = vi.fn();
    await demarrerServeurNode({ env: { SVAV_RECETTE: '1', NODE_ENV: 'development' }, nomMachine: () => { throw new Error('nom illisible'); }, sortir, minuterie });
    expect(sortir).toHaveBeenCalledWith(1);
    expect(minuterie).not.toHaveBeenCalled();
  });
  it('le démon de relève n’envoie rien de la pré-visite', () => {
    const demon = readFileSync('app/scripts/relever-gestion-continu.ts', 'utf8');
    expect(demon).not.toMatch(/previsite/i);
  });
});

describe('🔴 VERROU RECETTE = AUCUN ENVOI', () => {
  it('un mail de pré-visite par le transport des mails Location : intercepté, déposé dans la boîte de test, le vrai fetch jamais atteint pour l’envoi', async () => {
    const base = vi.fn(async (..._a: unknown[]) => new Response('{"ok":1}', { status: 200 }));
    globalThis.fetch = base as unknown as typeof fetch;
    expect(installerVerrouRecette()).toBe(true);
    const m = mailPrevisite({ sorte: 'previsite_alerte', de: 'gestion@exemple.test', a: ['arno@exemple.test'], cc: [], objet: 'Alerte préavis — aucune pré-visite fixée — 4 rue Fictive',
      paragraphes: ['Bonjour,'], qui: { mention: MENTION_AUTOMATIQUE }, signature: { html: '', texte: '' } });
    const r = await transportReel.envoyer({ de: m.de, deNom: 'Gestion', a: m.a, cc: m.cc, cci: [], objet: m.objet, corps: m.texte, corpsHtml: m.html, messageId: '<x@exemple.test>' });
    expect(r).toMatchObject({ ok: true, factice: false });
    expect(base.mock.calls.some((c) => String(c[0]).includes('/messages/send'))).toBe(false);
    expect(depots).toEqual([expect.objectContaining({ canal: 'gmail_envoi', issue: 'intercepte', a: 'arno@exemple.test' })]);
  });
  it('les modules de la pré-visite n’envoient QUE par ce canal (aucun fetch direct, aucun SMTP)', () => {
    for (const f of ['previsiteAuto', 'previsiteBase', 'previsiteRepo', 'previsiteMailTache', 'minuteriePrevisite']) {
      const src = readFileSync(`app/lib/location/${f}.ts`, 'utf8');
      expect(src, f).not.toMatch(/nodemailer|obtenirTransporteur|\bfetch\(|transportReel/);
    }
    expect(readFileSync('app/lib/location/mailsPreavisSortieRepo.ts', 'utf8')).toContain('(deps.transport ?? transportParDefaut()).envoyer(');
  });
});

/** 🔴🔴 Arno (24/11/2026) — la MÊME minuterie porte l'alerte « 20 % à restituer » (🔴 25/11 : de retard, tous les 2 jours ; avant : du lundi) : après la passe de la pré-visite, chaque tour. */
describe('🔴🔴 l’alerte « 20 % à restituer en retard » sur la minuterie existante', () => {
  it('appelée à chaque tour, après la passe ; un envoi ou un échec est dit au journal ; les autres issues sont muettes ; une erreur ne remonte pas', async () => {
    const m = montage();
    const alerteVingt = vi.fn(async () => ({ etat: 'pas_le_moment' } as { etat: string; motif?: string | null; mail?: { nombre: number } | null }));
    const journal = vi.fn();
    demarrerMinuteriePrevisite({ env: DEV, passe: async () => null, journal, ...m, alerteVingt });
    m.appels[0].f(); await new Promise((r) => setTimeout(r, 0));
    expect(alerteVingt).toHaveBeenCalledTimes(1);
    expect(journal).not.toHaveBeenCalled();
    alerteVingt.mockImplementationOnce(async () => ({ etat: 'envoye', motif: null, mail: { nombre: 2 } }));
    m.appels[1].f(); await new Promise((r) => setTimeout(r, 0));
    expect(journal).toHaveBeenLastCalledWith('[20 % à restituer] alerte de retard envoyée (2 locataire(s) en retard)');
    alerteVingt.mockImplementationOnce(async () => ({ etat: 'echec', motif: 'jeton expiré', mail: { nombre: 2 } }));
    m.appels[1].f(); await new Promise((r) => setTimeout(r, 0));
    expect(journal).toHaveBeenLastCalledWith('[20 % à restituer] alerte de retard en échec : jeton expiré (réessayée à la passe suivante)');
    alerteVingt.mockImplementationOnce(async () => { throw new Error('base injoignable'); });
    m.appels[1].f(); await new Promise((r) => setTimeout(r, 0));
    expect(journal).toHaveBeenLastCalledWith('[20 % à restituer] alerte impossible : base injoignable');
  });
});

describe('🔴 (01/12/2026, lot E3) le rappel automatique des entretiens, porté par la même minuterie', () => {
  it('appelé à chaque tour après l’alerte du 20 % ; un passage ou un interrupteur coupé est dit au journal ; hors fenêtre : muet ; une erreur ne remonte pas', async () => {
    const m = montage();
    const rappelsEntretien = vi.fn(async () => ({ etat: 'hors_fenetre' } as { etat: string; envoyes?: number; ignores?: number; echecs?: number; auraientPu?: number }));
    const journal = vi.fn();
    demarrerMinuteriePrevisite({ env: DEV, passe: async () => null, journal, ...m, rappelsEntretien });
    const tour = async () => { m.appels[1].f(); await new Promise((r) => setTimeout(r, 0)); };
    await tour();
    expect(rappelsEntretien).toHaveBeenCalledTimes(1);
    expect(journal).not.toHaveBeenCalled();
    rappelsEntretien.mockResolvedValueOnce({ etat: 'passe', envoyes: 2, ignores: 1, echecs: 0 });
    await tour();
    expect(journal).toHaveBeenLastCalledWith('[entretiens] rappels J-45 : 2 mail(s) mis en file, 1 ignoré(s), 0 échec(s) (journal des passages)');
    rappelsEntretien.mockResolvedValueOnce({ etat: 'interrupteur_coupe', auraientPu: 3 });
    await tour();
    expect(journal).toHaveBeenLastCalledWith('[entretiens] envoi automatique désactivé : aucun rappel (3 seraient partis)');
    rappelsEntretien.mockRejectedValueOnce(new Error('base injoignable'));
    await tour();
    expect(journal).toHaveBeenLastCalledWith('[entretiens] rappels impossibles : base injoignable');
  });
});

describe('🔴 (01/12/2026, 14h07, lot F1) l’alerte interne « entretien dépassé », portée par la même minuterie', () => {
  it('appelée à chaque tour après les rappels ; un passage ou un interrupteur coupé est dit au journal ; une erreur ne remonte pas', async () => {
    const m = montage();
    const alertesEntretien = vi.fn(async () => ({ etat: 'hors_fenetre' } as { etat: string; envoyes?: number; echecs?: number; auraientPu?: number }));
    const journal = vi.fn();
    demarrerMinuteriePrevisite({ env: DEV, passe: async () => null, journal, ...m, alertesEntretien });
    const tour = async () => { m.appels[1].f(); await new Promise((r) => setTimeout(r, 0)); };
    await tour();
    expect(alertesEntretien).toHaveBeenCalledTimes(1);
    expect(journal).not.toHaveBeenCalled();
    alertesEntretien.mockResolvedValueOnce({ etat: 'passe', envoyes: 3, echecs: 0 });
    await tour();
    expect(journal).toHaveBeenLastCalledWith('[entretiens] alertes au service gestion : 3 mail(s) mis en file, 0 échec(s) (journal des passages)');
    alertesEntretien.mockResolvedValueOnce({ etat: 'interrupteur_coupe', auraientPu: 2 });
    await tour();
    expect(journal).toHaveBeenLastCalledWith('[entretiens] alertes au service gestion désactivées : aucune alerte (2 seraient parties)');
    alertesEntretien.mockRejectedValueOnce(new Error('base injoignable'));
    await tour();
    expect(journal).toHaveBeenLastCalledWith('[entretiens] alertes impossibles : base injoignable');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 21h28) les suivis annuels, portés par la même minuterie', () => {
  it('appelées à chaque tour après les alertes des entretiens ; un envoi ou un échec est dit au journal ; une erreur ne remonte pas', async () => {
    oublierMinuteriePrevisite();
    const m = montage();
    const journal = vi.fn();
    demarrerMinuteriePrevisite({ env: {}, ...m, journal, passe: async () => null,
      suivisAnnuels: async () => ({ assurance_locataire: { rappels: { etat: 'passe', envoyes: 2, echecs: 0 }, alertes: { etat: 'interrupteur_coupe' } } }) } as never);
    m.appels.find((x) => x.sorte === 'premiere')!.f();
    await new Promise((r) => setTimeout(r, 20));
    expect(journal).toHaveBeenCalledWith('[assurance_locataire] rappels : 2 mail(s) mis en file, 0 échec(s)');
    oublierMinuteriePrevisite();
  });
});

describe('🔴🔴 (Arno, 05/12/2026) les demandes de compléments au propriétaire sur la minuterie existante', () => {
  it('appelées à chaque tour, après les relances des suivis ; une activité est dite au journal, le calme est muet ; une erreur ne remonte pas', async () => {
    oublierMinuteriePrevisite();
    const appels: { f: () => void }[] = [];
    const journal = vi.fn();
    const complements = vi.fn(async () => ({ etat: 'passe', reponses: 1, completees: 0, envoyes: 2, echecs: 0 }));
    demarrerMinuteriePrevisite({ env: {}, journal, passe: async () => null, alerteVingt: async () => ({ etat: 'pas_le_moment' }),
      rappelsEntretien: async () => ({ etat: 'hors_fenetre' }), alertesEntretien: async () => ({ etat: 'hors_fenetre' }), suivisAnnuels: async () => ({}),
      relances: async () => ({}), complements, programmer: (f: () => void) => { appels.push({ f }); return {}; }, differer: (f: () => void) => { appels.push({ f }); return {}; } });
    appels[0]!.f();
    await new Promise((r) => setTimeout(r, 0));
    expect(complements).toHaveBeenCalledTimes(1);
    expect(journal).toHaveBeenCalledWith('[compléments] 1 réponse(s) traitée(s), 0 complétée(s) par l’agence, 2 relance(s), 0 échec(s)');
    journal.mockClear();
    complements.mockImplementationOnce(async () => ({ etat: 'hors_creneau', reponses: 0, completees: 0, envoyes: 0, echecs: 0 }));
    appels[1]!.f();
    await new Promise((r) => setTimeout(r, 0));
    expect(journal).not.toHaveBeenCalled();
    complements.mockImplementationOnce(async () => { throw new Error('base injoignable'); });
    appels[1]!.f();
    await new Promise((r) => setTimeout(r, 0));
    expect(journal).toHaveBeenCalledWith('[compléments] passe impossible : base injoignable');
    oublierMinuteriePrevisite();
  });
});
