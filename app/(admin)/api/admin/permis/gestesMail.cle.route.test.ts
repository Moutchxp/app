import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) LES ENVOIS DES PERMIS QUI ÉCRIVENT À UNE MAIRIE OU À LA CADA — UNE CLÉ PAR CLIC : « Envoyer à la mairie » (demande de
 * pièces), « Envoyer la réponse » (réponse libre), « Envoyer » (relance / annonce de cascade partielle), « Lancer la demande CADA ». Les VRAIES routes et la
 * VRAIE garde, base SIMULÉE (la table 573 en mémoire) ; les orchestrateurs qui envoient (SMTP) sont simulés et COMPTÉS.
 */
interface Ligne { fini_le: Date | null; cree_le: Date; statut: number | null; reponse: unknown }
const table = vi.hoisted(() => new Map<string, Ligne>());
vi.mock('server-only', () => ({}));
vi.mock('../../../../lib/db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (/^INSERT INTO gestion_geste_idempotent/.test(s)) {
      const cle = String(params[0]);
      if (table.has(cle)) return { rows: [], rowCount: 0 };
      table.set(cle, { fini_le: null, cree_le: new Date(), statut: null, reponse: null });
      return { rows: [{ cle }], rowCount: 1 };
    }
    if (/^UPDATE gestion_geste_idempotent/.test(s)) { const l = table.get(String(params[0])); if (l) { l.fini_le = new Date(); l.statut = params[1] as number; l.reponse = JSON.parse(String(params[2])); } return { rows: [], rowCount: 1 }; }
    if (/^SELECT fini_le, cree_le, statut, reponse FROM gestion_geste_idempotent/.test(s)) { const l = table.get(String(params[0])); return { rows: l ? [{ ...l }] : [], rowCount: l ? 1 : 0 }; }
    return { rows: [], rowCount: 0 };
  }),
  withTransaction: vi.fn(), closePool: vi.fn(),
}));
vi.mock('../../../../lib/gestion/schema', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), gesteIdempotentDisponible: async () => true }));
vi.mock('../../../../lib/admin/garde', () => ({ exigerAdministrateur: async () => ({ auteurId: 1 }) }));
vi.mock('../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 1, libelle: 'a.jorel@x.fr' }) }));
const h = vi.hoisted(() => ({ pieces: vi.fn(), reponse: vi.fn(), cascade: vi.fn(), saisine: vi.fn() }));
vi.mock('../../../../lib/permis/demanderPiecesRepo', () => ({
  lireEtatDemandePieces: vi.fn(), executerDemandePieces: (...a: unknown[]) => h.pieces(...a), depsReellesDemandePieces: () => ({}), declarerRelanceComplement: vi.fn(),
  depsReellesDeclaration: () => ({}), annulerDeclaration: vi.fn(), executerReponseLibre: (...a: unknown[]) => h.reponse(...a), depsReellesReponse: () => ({}),
}));
vi.mock('../../../../lib/permis/testAnalyseRepo', () => ({ retirerTestAnalyse: vi.fn(async () => undefined) }));
vi.mock('../../../../lib/permis/famillesRefRepo', () => ({ chargerFamillesRef: async () => [{ code: 'plans' }, { code: 'notice' }] }));
vi.mock('../../../../lib/veille/cascadePartielleRepo', () => ({ executerRelancePartielle: (...a: unknown[]) => h.cascade(...a), depsReellesRelancePartielle: () => ({}) }));
vi.mock('../../../../lib/sitadel/envoiSaisineCada', () => ({ lancerSaisinePourDemande: (...a: unknown[]) => h.saisine(...a) }));
vi.mock('../../../../lib/veille/saisinesSuivi', () => ({ chargerSuiviSaisines: vi.fn() }));
vi.mock('../../../../lib/veille/saisineCadaRepo', () => ({ marquerSaisineDeposee: vi.fn(), enregistrerAvisSaisine: vi.fn(), SaisineCadaError: class extends Error { raison = 'x'; }, SENS_AVIS: ['favorable', 'defavorable', 'sans_suite'] }));
vi.mock('../../../../lib/veille/demandeRelanceRepo', () => ({ abandonnerRelance: vi.fn() }));

import { POST as pieces } from './demander-pieces/route';
import { POST as repondre } from './repondre/route';
import { POST as cascade } from './cascade-partielle/route';
import { POST as saisines } from './saisines/route';

const req = (chemin: string, corps: unknown) => new Request(`http://localhost/api/admin/permis/${chemin}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
beforeEach(() => {
  table.clear();
  for (const f of Object.values(h)) f.mockReset();
  h.pieces.mockResolvedValue({ ok: true, destinataire: 'urbanisme@mairie-essai.fr' });
  h.reponse.mockResolvedValue({ ok: true, destinataire: 'urbanisme@mairie-essai.fr' });
  h.cascade.mockResolvedValue({ ok: true, destinataire: 'urbanisme@mairie-essai.fr', etape: 'relance', rang: 1 });
  h.saisine.mockResolvedValue({ ok: true, canal: 'email' });
});

describe('🔴🔴 « Envoyer à la mairie » (demande de pièces) : la même clé → UN mail', () => {
  it('trois requêtes de la même clé : l’orchestrateur appelé UNE fois ; les suivantes rejouent la réponse (deja: true)', async () => {
    const corps = { dossierId: 12, familles: ['plans'], objet: 'Pièces manquantes', corps: 'Bonjour…', cleIdempotence: 'permis-demander-pieces-m1abc-xyz12345' };
    const a = await pieces(req('demander-pieces', corps)); const b = await pieces(req('demander-pieces', corps)); const c = await pieces(req('demander-pieces', corps));
    expect(h.pieces).toHaveBeenCalledTimes(1);
    expect(await a.json()).toEqual({ ok: true, destinataire: 'urbanisme@mairie-essai.fr' });
    expect(await b.json()).toEqual({ ok: true, destinataire: 'urbanisme@mairie-essai.fr', deja: true });
    expect(await c.json()).toEqual({ ok: true, destinataire: 'urbanisme@mairie-essai.fr', deja: true });
  });
  it('un refus (422) est rejoué tel quel ; deux clés : deux envois ; sans clé : comme avant ; aucune famille : refusé AVANT la garde', async () => {
    h.pieces.mockResolvedValue({ ok: false, motif: 'objet vide' });
    const corps = { dossierId: 12, familles: ['plans'], objet: '', corps: 'x', cleIdempotence: 'permis-demander-pieces-m2abc-xyz12345' };
    await pieces(req('demander-pieces', corps));
    const b = await pieces(req('demander-pieces', corps));
    expect(b.status).toBe(422);
    expect(await b.json()).toEqual({ erreur: 'objet vide', deja: true });
    await pieces(req('demander-pieces', { ...corps, cleIdempotence: 'permis-demander-pieces-m3abc-xyz12345' }));
    await pieces(req('demander-pieces', { dossierId: 12, familles: ['plans'], objet: 'o', corps: 'c' }));
    await pieces(req('demander-pieces', { dossierId: 12, familles: ['plans'], objet: 'o', corps: 'c' }));
    expect(h.pieces).toHaveBeenCalledTimes(4);
    const r = await pieces(req('demander-pieces', { dossierId: 12, familles: [], objet: 'o', corps: 'c', cleIdempotence: 'permis-demander-pieces-m4abc-xyz12345' }));
    expect(r.status).toBe(400);
    expect(table.size).toBe(2);
  });
});

describe('🔴🔴 « Envoyer la réponse » (réponse libre à la mairie) : la même clé → UN mail', () => {
  it('deux requêtes de la même clé : UN envoi, la réponse rejouée ; sans clé : comme avant', async () => {
    const corps = { reponseId: 77, objet: 'Re : votre message', corps: 'Bonjour…', cleIdempotence: 'permis-repondre-m5abc-xyz12345' };
    const a = await repondre(req('repondre', corps)); const b = await repondre(req('repondre', corps));
    expect(h.reponse).toHaveBeenCalledTimes(1);
    expect(await a.json()).toEqual({ ok: true, destinataire: 'urbanisme@mairie-essai.fr' });
    expect(await b.json()).toEqual({ ok: true, destinataire: 'urbanisme@mairie-essai.fr', deja: true });
    await repondre(req('repondre', { reponseId: 77, objet: 'o', corps: 'c' }));
    await repondre(req('repondre', { reponseId: 77, objet: 'o', corps: 'c' }));
    expect(h.reponse).toHaveBeenCalledTimes(3);
  });
});

describe('🔴🔴 « Envoyer » la relance / l’annonce de cascade partielle : la même clé → UN mail (et la reprise ne bute plus sur le créneau réservé)', () => {
  it('deux requêtes de la même clé : UN envoi, la réponse rejouée', async () => {
    const corps = { demandeId: 31, etape: 'relance', rang: 1, objet: 'Relance', corps: 'Bonjour…', cleIdempotence: 'permis-cascade-partielle-m6abc-xyz12345' };
    const a = await cascade(req('cascade-partielle', corps)); const b = await cascade(req('cascade-partielle', corps));
    expect(h.cascade).toHaveBeenCalledTimes(1);
    expect(h.cascade.mock.calls[0][1]).toMatchObject({ demandeId: 31, etape: 'relance', rang: 1, auteur: 'admin:1' });
    expect(await a.json()).toEqual({ ok: true, destinataire: 'urbanisme@mairie-essai.fr', etape: 'relance', rang: 1 });
    expect(await b.json()).toEqual({ ok: true, destinataire: 'urbanisme@mairie-essai.fr', etape: 'relance', rang: 1, deja: true });
  });
});

describe('🔴🔴 « Lancer la demande CADA » : la même clé → UNE saisine (la reprise rejoue la réponse au lieu d’un 409 « déjà en cours »)', () => {
  it('trois requêtes de la même clé : l’orchestrateur appelé UNE fois ; les suivantes rejouent la réponse (deja: true) ; sans clé : comme avant', async () => {
    const corps = { action: 'lancer', demandeId: 31, cleIdempotence: 'permis-saisine-lancer-m7abc-xyz12345' };
    const a = await saisines(req('saisines', corps)); const b = await saisines(req('saisines', corps)); const c = await saisines(req('saisines', corps));
    expect(h.saisine).toHaveBeenCalledTimes(1);
    expect(h.saisine).toHaveBeenCalledWith(31, '1');
    expect(await a.json()).toEqual({ ok: true, canal: 'email' });
    expect(await b.json()).toEqual({ ok: true, canal: 'email', deja: true });
    expect(await c.json()).toEqual({ ok: true, canal: 'email', deja: true });
    await saisines(req('saisines', { action: 'lancer', demandeId: 31 }));
    expect(h.saisine).toHaveBeenCalledTimes(2);
  });
});
