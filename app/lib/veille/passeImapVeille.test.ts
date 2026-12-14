import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 UNE SEULE CONNEXION IMAP PAR PASSE DE VEILLE (Arno, 14/12/2026) — LE BRANCHEMENT DES ÉTAPES ══════════════════════════════════
 * Les quatre étapes de la veille qui lisent la boîte — relève automatique, relève approfondie, pré-cochage « répondu », capture des envoyés —
 * reçoivent la passe IMAP et la donnent à leur client ; sans passe (bouton « Relever maintenant », CLI), chacune garde sa connexion, comme
 * avant. On remplace imapflow par des espions (aucune connexion, aucune base) et l'on regarde ce que chaque étape demande.
 */
const H = vi.hoisted(() => {
  const COMPTE = { host: 'imap.exemple.test', port: 993, tls: true, user: 'u', pass: 'p' };
  const clientEnvoyes = {
    ouvrir: async () => undefined, aBoiteEnvoyes: () => true, lireEntetesReponses: async () => [], lireSortantsComplets: async () => [], fermer: async () => undefined,
  };
  return {
    COMPTE,
    creerClientBoite: vi.fn((..._a: unknown[]) => ({ tag: 'boite' })),
    creerClientEnvoyes: vi.fn((..._a: unknown[]) => clientEnvoyes),
  };
});
vi.mock('../db/client', () => ({ query: vi.fn(async () => ({ rows: [] })), pool: {}, withTransaction: vi.fn() }));
vi.mock('../sitadel/veilleConfig', () => ({ chargerConfigVeille: vi.fn(async () => ({ releveActive: true, releveProfil: 'entreprise' })) }));
vi.mock('../email', () => ({ lireCompteImap: vi.fn(() => H.COMPTE) }));
vi.mock('../email/imap', () => ({ creerClientBoite: H.creerClientBoite, creerClientEnvoyes: H.creerClientEnvoyes }));

import { depsReellesReleveAuto } from './releveAuto';
import { depsReellesPreCochage } from './preCochageReponduAuto';
import { depsReellesCaptureSortants } from './captureSortantsAuto';
import type { PasseImap } from '../email/imap';

const PASSE: PasseImap = { sessions: () => 0, fermer: async () => undefined };
const DEPUIS = new Date('2026-12-01T00:00:00Z');
beforeEach(() => { vi.clearAllMocks(); });

describe('les étapes de la veille donnent la passe à leur client ; sans passe, une connexion chacune, comme avant', () => {
  it('relève automatique', async () => {
    await depsReellesReleveAuto(PASSE).creerClient('entreprise');
    expect(H.creerClientBoite).toHaveBeenLastCalledWith(H.COMPTE, { passe: PASSE });
    await depsReellesReleveAuto().creerClient('entreprise'); // le bouton « Relever la boîte maintenant », le CLI
    expect(H.creerClientBoite).toHaveBeenLastCalledWith(H.COMPTE, { passe: undefined });
  });

  it('pré-cochage « répondu » (dossier envoyés)', async () => {
    await depsReellesPreCochage(PASSE).lireSortants('entreprise', ['<m@mairie.fr>'], DEPUIS);
    expect(H.creerClientEnvoyes).toHaveBeenLastCalledWith(H.COMPTE, { passe: PASSE });
    await depsReellesPreCochage().lireSortants('entreprise', ['<m@mairie.fr>'], DEPUIS);
    expect(H.creerClientEnvoyes).toHaveBeenLastCalledWith(H.COMPTE, { passe: undefined });
  });

  it('capture des envoyés', async () => {
    await depsReellesCaptureSortants(PASSE).lireSortantsComplets('entreprise', ['<m@mairie.fr>'], DEPUIS);
    expect(H.creerClientEnvoyes).toHaveBeenLastCalledWith(H.COMPTE, { passe: PASSE });
    await depsReellesCaptureSortants().lireSortantsComplets('entreprise', ['<m@mairie.fr>'], DEPUIS);
    expect(H.creerClientEnvoyes).toHaveBeenLastCalledWith(H.COMPTE, { passe: undefined });
  });

  it('relève approfondie : la connexion de la passe (sans écouteur en plus) ; sans passe, la sienne avec son écouteur, comme avant', () => {
    const src = readFileSync('app/lib/veille/releveApprofondie.ts', 'utf8');
    expect(src).toContain('const client = passe === undefined ? creerClientApprofondi(compte, surErreur) : creerClientApprofondi(compte, undefined, undefined, passe);');
    expect(src).toContain('export function depsReellesApprofondie(passe?: PasseImap): DepsApprofondie {');
  });
});

describe('la passe de veille RÉELLE : créée une fois par passe, prêtée aux quatre étapes, fermée après la capture', () => {
  const src = readFileSync('app/lib/sitadel/executerVeille.ts', 'utf8');
  it('les quatre étapes reçoivent LA passe du run ; elle se crée au premier besoin, par import dynamique (imapflow hors du graphe statique)', () => {
    expect(src).toContain('releveAuto: async () => executerReleveAuto(depsReellesReleveAuto(await obtenirPasseImap())),');
    expect(src).toContain('echeanceApprofondie: async () => executerApprofondieAuto(depsReellesApprofondie(await obtenirPasseImap())),');
    expect(src).toContain('preCochageRepondu: async () => executerPreCochageAuto(depsReellesPreCochage(await obtenirPasseImap())),');
    expect(src).toContain('captureSortants: async () => executerCaptureSortantsAuto(depsReellesCaptureSortants(await obtenirPasseImap())),');
    expect(src).toContain("const { creerPasseImap } = await import('../email/imap');");
    expect(src).toContain("import type { PasseImap } from '../email/imap';");
    expect(src).not.toMatch(/^import \{[^}]*\} from '\.\.\/email\/imap'/m);
  });
  it('fermée par la passe : après la capture, et au plus tard en fin de passe', () => {
    expect(src).toContain('fermerConnexionImap: async () => { await passeImap?.fermer(); },');
    expect(src).toContain('try { await deps.fermerConnexionImap?.(); } catch {');
  });
  it('les étapes n’importent imap.ts qu’en TYPE (la bibliothèque reste chargée à la demande)', () => {
    for (const f of ['releveAuto', 'preCochageReponduAuto', 'captureSortantsAuto', 'releveApprofondie']) {
      const s = readFileSync(`app/lib/veille/${f}.ts`, 'utf8');
      expect(s).toContain("import type { PasseImap } from '../email/imap';");
      expect(s).not.toMatch(/^import \{[^}]*\} from '\.\.\/email\/imap'/m);
    }
  });
});
