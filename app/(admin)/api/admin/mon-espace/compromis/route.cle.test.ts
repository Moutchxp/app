import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) LE COMPROMIS « MON ESPACE » — UNE CLÉ PAR CLIC, À LA ROUTE : la création d'un compromis commun prévient les collègues
 * par mail. La VRAIE route et la VRAIE garde (`gesteIdempotentRepo`), sur une base SIMULÉE (la table 573 en mémoire ; les lectures de la tuile sont
 * simulées comme dans `route.test.ts`) ; `enregistrerDossier` et l'après-création (les mails) sont COMPTÉS : une même clé n'enregistre et n'envoie
 * qu'une fois.
 */
interface Ligne { fini_le: Date | null; cree_le: Date; statut: number | null; reponse: unknown }
const table = vi.hoisted(() => new Map<string, Ligne>());
const h = vi.hoisted(() => ({ garde: vi.fn(), enregistrer: vi.fn(), apres: vi.fn() }));
vi.mock('../../../../../lib/mon-espace/garde', () => ({ exigerMonEspace: h.garde }));
vi.mock('../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 5, libelle: 'lea@x.fr' }) }));
vi.mock('../../../../../lib/db/client', () => ({
  query: vi.fn(async (brut: string, params: unknown[] = []) => {
    const s = brut.replace(/\s+/g, ' ').trim();
    if (/^INSERT INTO gestion_geste_idempotent/.test(s)) {
      const cle = String(params[0]);
      if (table.has(cle)) return { rows: [], rowCount: 0 };
      table.set(cle, { fini_le: null, cree_le: new Date(), statut: null, reponse: null });
      return { rows: [{ cle }], rowCount: 1 };
    }
    if (/^UPDATE gestion_geste_idempotent/.test(s)) { const l = table.get(String(params[0])); if (l) { l.fini_le = new Date(); l.statut = params[1] as number; l.reponse = JSON.parse(String(params[2])); } return { rows: [], rowCount: 1 }; }
    if (/^SELECT fini_le, cree_le, statut, reponse FROM gestion_geste_idempotent/.test(s)) { const l = table.get(String(params[0])); return { rows: l ? [{ ...l }] : [], rowCount: l ? 1 : 0 }; }
    // la lecture du rôle du compte (route.test.ts) : un collaborateur
    return { rows: [{ role: 'collaborateur' }] };
  }),
  withTransaction: vi.fn(), closePool: vi.fn(),
}));
vi.mock('../../../../../lib/gestion/schema', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), gesteIdempotentDisponible: async () => true }));
vi.mock('../../../../../lib/admin/schemaDroits', () => ({ mandatDisponible: async () => true, repartitionDisponible: async () => true,
  personneTypeDisponible: async () => true, prixVenteDisponible: async () => true, uniteCommissionDisponible: async () => true }));
vi.mock('../../../../../lib/transaction/repo', () => ({ enregistrerDossier: h.enregistrer, lireNegociateurs: async () => [], lireVentes: async () => [],
  lirePeriodesSociete: async (ids: number[]) => new Map(ids.map((id) => [id, []])) }));
const RECAP = { mandat: 'M-42', structure: 'CRITERIMMO', cotes: { entree: 'Léa', sortie: 'Marc' }, partage: [],
  mails: [{ compteId: 7, nom: 'Marc', email: 'marc@x.fr', envoye: true, motif: null }], disponible: true };
vi.mock('../../../../../lib/mon-espace/compromisCommunRepo', async (orig) => ({ ...(await orig<object>()), apresCreationCompromis: (...a: unknown[]) => h.apres(...a) }));
vi.mock('../../../../../lib/transaction/mandatRepo', async (orig) => ({ ...(await orig<object>()), venteDuMandat: async () => null }));

import { POST } from './route';

const dossier = () => ({ societe: 'criterimmo', statut: 'compromis', honorairesTtc: 12000, retroApporteurTtc: 0, numeroMandat: 'M-42',
  personnes: [{ role: 'vendeur', nom: 'DUPONT', prenom: 'Jean', telephone: '0600000000' }], entreeId: 5, sortieId: 7,
  parties: [{ sorte: 'entree', compteId: 5, pourcentage: 50 }, { sorte: 'sortie', compteId: 7, pourcentage: 50 }] });
const poster = async (corps: Record<string, unknown>) => {
  const r = await POST(new Request('http://local/api/admin/mon-espace/compromis', { method: 'POST', body: JSON.stringify(corps) }));
  return { status: r.status, corps: await r.json() as Record<string, unknown> };
};
beforeEach(() => {
  table.clear();
  h.garde.mockReset().mockResolvedValue({ auteurId: 5 });
  h.enregistrer.mockReset().mockResolvedValue({ ok: true, valeur: 99 });
  h.apres.mockReset().mockResolvedValue(RECAP);
});

describe('🔴🔴 créer un compromis commun : la même clé → UN enregistrement, les collègues prévenus UNE fois', () => {
  it('trois requêtes de la même clé : enregistré une fois, un seul passage par l’après-création (les mails) ; les suivantes rejouent la réponse, deja: true', async () => {
    const corps = { dossier: dossier(), cleIdempotence: 'mon-espace-compromis-m1abc-xyz12345' };
    const a = await poster(corps); const b = await poster(corps); const c = await poster(corps);
    expect(h.enregistrer).toHaveBeenCalledTimes(1);
    expect(h.apres).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ status: 200, corps: { etat: 'ok', data: 99, commun: RECAP } });
    expect(b).toEqual({ status: 200, corps: { etat: 'ok', data: 99, commun: RECAP, deja: true } });
    expect(c).toEqual(b);
    expect(table.get('mon-espace-compromis-m1abc-xyz12345')).toMatchObject({ statut: 200 });
  });
  it('deux clés différentes : deux compromis ; sans clé (l’écran d’avant) : à chaque requête, rien dans la table', async () => {
    await poster({ dossier: dossier(), cleIdempotence: 'mon-espace-compromis-m2abc-xyz12345' });
    await poster({ dossier: dossier(), cleIdempotence: 'mon-espace-compromis-m3abc-xyz12345' });
    await poster({ dossier: dossier() }); await poster({ dossier: dossier() });
    expect(h.enregistrer).toHaveBeenCalledTimes(4);
    expect(table.size).toBe(2);
  });
  it('une saisie refusée (sans structure, 422) l’est AVANT la garde : aucune clé posée, rien enregistré', async () => {
    const r = await poster({ dossier: { ...dossier(), societe: null }, cleIdempotence: 'mon-espace-compromis-m4abc-xyz12345' });
    expect(r.status).toBe(422);
    expect(h.enregistrer).not.toHaveBeenCalled();
    expect(table.size).toBe(0);
  });
});
