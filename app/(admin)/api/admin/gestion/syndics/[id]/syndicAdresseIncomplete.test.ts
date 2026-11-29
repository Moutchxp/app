import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴 (décision d'Arno, 29/11/2026) « modifier un CONTACT du syndic est permis même si l'adresse du cabinet est incomplète ; l'adresse complète (rue, CP,
 * ville) reste exigée seulement quand on enregistre une modification des coordonnées du CABINET » — au serveur (la route PUT relit la fiche).
 */
vi.mock('server-only', () => ({}));
vi.mock('../../../../../../lib/admin/garde', () => ({ exigerCompteActif: vi.fn(async () => null) }));
vi.mock('../../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 2, libelle: 'a.jorel@sansvisavis.com' }) }));
const repo = vi.hoisted(() => ({ enregistrerSyndic: vi.fn(async () => ({ ok: true, id: 56 })) }));
const LEA = { id: 7, titre: 'Gestionnaire', prenom: 'Léa', nom: 'Durand', civilite: null, tousImmeubles: false, immeubles: [], coordonnees: [] };
const LUE = { id: 56, nom: 'CABINET _TEST', adresse: null, codePostal: '92800', ville: 'Puteaux', telephone: null, telephone2: null, email: null, note: null,
  coordonneesCabinet: [{ id: 1, sorte: 'telephone', libelle: 'Standard', valeur: '0147000000' }], creeLe: '2026-01-01', creeParLibelle: 'x', majLe: null, majParLibelle: null,
  contacts: [LEA], coproprietes: [], historique: [] };
vi.mock('../../../../../../lib/gestion/syndicRepo', () => ({
  enregistrerSyndic: repo.enregistrerSyndic, ficheSyndic: vi.fn(async () => LUE), supprimerSyndic: vi.fn(), syndicsDisponibles: async () => true,
}));
import { PUT } from './route';

const corps = (o: Record<string, unknown> = {}) => ({ nom: 'CABINET _TEST', adresse: '', codePostal: '92800', ville: 'Puteaux', immeubles: [], confirmeModification: true,
  coordonneesCabinet: [{ id: 1, sorte: 'telephone', libelle: 'Standard', valeur: '0147000000' }],
  contacts: [{ ...LEA, coordonnees: [] }], ...o });
const appel = (c: Record<string, unknown>) => PUT(new Request('http://localhost/api/admin/gestion/syndics/56', { method: 'PUT', body: JSON.stringify(c) }), { params: Promise.resolve({ id: '56' }) });
beforeEach(() => { repo.enregistrerSyndic.mockClear(); });

describe('PUT /api/admin/gestion/syndics/[id] — l’adresse du cabinet incomplète', () => {
  it('un CONTACT modifié (le cabinet inchangé) : enregistré', async () => {
    const r = await appel(corps({ contacts: [{ ...LEA, nom: 'Martin', coordonnees: [{ id: null, sorte: 'email', libelle: '', valeur: 'lea@test.invalid' }] }] }));
    expect(r.status).toBe(200);
    expect(repo.enregistrerSyndic).toHaveBeenCalledTimes(1);
  });
  it('une coordonnée du CABINET modifiée (nom, téléphone, note…) : refusée, l’adresse complète exigée, rien n’est écrit', async () => {
    for (const o of [{ nom: 'CABINET _TEST BIS' }, { note: 'nouvelle' }, { coordonneesCabinet: [{ id: 1, sorte: 'telephone', libelle: 'Standard', valeur: '0147000001' }] }]) {
      const r = await appel(corps(o));
      expect(r.status).toBe(422);
      expect(((await r.json()) as { erreur: string }).erreur).toBe('Complétez l’adresse du syndic : rue, code postal (5 chiffres) et ville.');
    }
    expect(repo.enregistrerSyndic).not.toHaveBeenCalled();
  });
  it('l’adresse complétée : enregistrée, même avec le cabinet modifié', async () => {
    expect((await appel(corps({ adresse: '1 rue _TEST', nom: 'CABINET _TEST BIS' }))).status).toBe(200);
  });
});
