import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * ══ 🔴🔴 Arno (30/11/2026, après le bail 549) — le dernier rempart, côté serveur : un bail dont le formulaire porte des honoraires de location n'est
 * JAMAIS marqué « locataire en place » (l'écran demande d'abord ; un autre chemin qui l'oublierait est refusé ici, sans rien écrire). ════════════
 */
let formulaire: { p: string | null; a: string | null } | null;
const transaction = vi.fn(async (fn: (q: unknown) => Promise<unknown>) => fn(async () => ({ rows: [{ id: '549' }] })));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
vi.mock('../db/client', () => ({
  query: vi.fn(async (sql: string) => {
    if (sql.includes('FROM gestion_bail b JOIN gestion_annuaire_lot l')) return { rows: [{ lot_id: '448', entree: '2026-11-27', en_place: false, entre_occupe: true, depuis: '2026-11-30' }] };
    if (sql.includes('FROM gestion_location_conditions_entree')) return { rows: formulaire === null ? [] : [formulaire] };
    return { rows: [] };
  }),
  withTransaction: (fn: (q: unknown) => Promise<unknown>) => transaction(fn),
}));
vi.mock('server-only', () => ({}));

import { marquerBailEnPlace } from './rentreOccupeRepo';
import { MOT_REFUS_EN_PLACE_AVEC_HONORAIRES } from './rentreOccupe';

const AUTEUR = { id: 5, libelle: 'jb.pons@sansvisavis.com' };
beforeEach(() => { transaction.mockClear(); });

describe('🔴 marquer « locataire en place » : refusé si le formulaire porte des honoraires de location', () => {
  it('le formulaire du bail 549 (540,44 € TTC propriétaire, 675,55 € TTC locataire) : refus, aucune transaction', async () => {
    formulaire = { p: '540.44', a: '67555' };
    expect(await marquerBailEnPlace(549, AUTEUR)).toEqual({ etat: 'refus', motif: MOT_REFUS_EN_PLACE_AVEC_HONORAIRES });
    expect(transaction).not.toHaveBeenCalled();
  });
  it('une seule des deux parts > 0 suffit', async () => {
    formulaire = { p: '0', a: '67555' };
    expect((await marquerBailEnPlace(549, AUTEUR)).etat).toBe('refus');
    formulaire = { p: '540.44', a: '0' };
    expect((await marquerBailEnPlace(549, AUTEUR)).etat).toBe('refus');
  });
  it('honoraires à 0, ou aucun formulaire : la marque se pose comme avant', async () => {
    formulaire = { p: '0', a: '0' };
    expect(await marquerBailEnPlace(549, AUTEUR)).toEqual({ etat: 'ok', data: { lotId: 448, dateMandat: '2026-11-30' } });
    expect(transaction).toHaveBeenCalledTimes(1);
    formulaire = null;
    expect((await marquerBailEnPlace(549, AUTEUR)).etat).toBe('ok');
  });
});
