import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 29/11/2026, 15h31, point 2) « contrôle aussi côté serveur si une valeur existante est écrasée » : la route PUT de la fiche syndic relit la fiche
 * en base ; une information déjà saisie changée, sans `confirmeModification`, est refusée (409 + les changements) et RIEN n'est écrit.
 */
vi.mock('server-only', () => ({}));
vi.mock('../../../../../../lib/admin/garde', () => ({ exigerCompteActif: vi.fn(async () => null) }));
vi.mock('../../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 2, libelle: 'a.jorel@sansvisavis.com' }) }));
const repo = vi.hoisted(() => ({ enregistrerSyndic: vi.fn(async () => ({ ok: true, id: 54 })) }));
const LUE = { id: 54, nom: 'CABINET _TEST', adresse: '1 rue _TEST', codePostal: '75001', ville: 'Paris', telephone: null, telephone2: null, email: null, note: null,
  coordonneesCabinet: [], creeLe: '2026-01-01', creeParLibelle: 'x', majLe: null, majParLibelle: null, contacts: [], coproprietes: [], historique: [] };
vi.mock('../../../../../../lib/gestion/syndicRepo', () => ({
  enregistrerSyndic: repo.enregistrerSyndic, ficheSyndic: vi.fn(async () => LUE), supprimerSyndic: vi.fn(), syndicsDisponibles: async () => true,
}));
import { PUT } from './route';

const corps = (o: Record<string, unknown> = {}) => ({ nom: 'CABINET _TEST', adresse: '1 rue _TEST', codePostal: '75001', ville: 'Lyon', immeubles: [], contacts: [], coordonneesCabinet: [], ...o });
const appel = (c: Record<string, unknown>) => PUT(new Request('http://localhost/api/admin/gestion/syndics/54', { method: 'PUT', body: JSON.stringify(c) }), { params: Promise.resolve({ id: '54' }) });
beforeEach(() => { repo.enregistrerSyndic.mockClear(); });

describe('PUT /api/admin/gestion/syndics/[id] — une information déjà saisie', () => {
  it('changée sans confirmation : 409, les changements (ancienne → nouvelle), rien n’est écrit', async () => {
    const r = await appel(corps());
    expect(r.status).toBe(409);
    const j = await r.json() as { erreur: string; aConfirmer: unknown[] };
    expect(j.aConfirmer).toEqual([{ champ: 'la ville du cabinet', ancienne: 'Paris', nouvelle: 'Lyon' }]);
    expect(j.erreur).toBe('Confirmez d’abord la modification (la ville du cabinet) : rien n’a été enregistré.');
    expect(repo.enregistrerSyndic).not.toHaveBeenCalled();
  });
  it('confirmée par l’écran : enregistrée ; rien de changé (ou une première saisie) : enregistrée sans confirmation', async () => {
    expect((await appel(corps({ confirmeModification: true }))).status).toBe(200);
    expect((await appel(corps({ ville: 'Paris', note: 'Première note' }))).status).toBe(200);
    expect(repo.enregistrerSyndic).toHaveBeenCalledTimes(2);
  });
});
