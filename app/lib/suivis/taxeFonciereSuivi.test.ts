import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (04/12/2026, option 1) — LE SUIVI TAXE FONCIÈRE : tous les biens suivent l'échéance de Paramètres › Suivis (la date propre au bien n'est plus lue) ;
 * l'action qui posait cette date depuis la ligne du suivi est retirée pour la taxe foncière (la PNO la garde) ; « Justificatif reçu » : le montant de l'avis
 * contrôlé AVANT toute écriture (année obligatoire, année déjà saisie à confirmer).
 */
const lignesTf: { id: string; annee: number; montant: string; saisi_le: string; saisi_par: string; modifie_le: null; modifie_par: null; origine: string }[] = [];
const appels: string[] = [];
vi.mock('../db/client', () => ({
  query: vi.fn(async (sql: string) => {
    const s = sql.replace(/\s+/g, ' ');
    appels.push(s);
    if (s.includes('FROM gestion_location_taxe_fonciere')) return { rows: lignesTf };
    if (s.includes('information_schema')) return { rows: [{ n: 1 }] };
    return { rows: [] };
  }),
  withTransaction: vi.fn(async () => { throw new Error('aucune écriture attendue'); }),
}));
vi.mock('../location/sondeLocation', () => ({ colonneExisteMemo: async () => true }));

const { poserDateAnniversaireSuivi } = await import('./suiviAnnuelRepo');
const { controlerSaisieTf } = await import('../location/taxeFonciereRepo');
beforeEach(() => { lignesTf.length = 0; appels.length = 0; });

describe('plus de date propre au bien pour la taxe foncière', () => {
  it('🔴 « date anniversaire » depuis la ligne du suivi : REFUSÉE pour la taxe foncière, sans rien lire ni écrire', async () => {
    const r = await poserDateAnniversaireSuivi('taxe_fonciere', 7, { date: '2026-12-11', periodicite: 12 }, { id: 1, libelle: '_TEST' });
    expect(r).toEqual({ ok: false, motif: 'L’échéance de la taxe foncière se règle dans Paramètres › Suivis › Taxe foncière, pour tous les biens : rien n’est enregistré.' });
    expect(appels).toEqual([]);
  });
  it('la PNO garde ce geste (il va jusqu’à sa transaction d’écriture)', async () => {
    const { withTransaction } = await import('../db/client');
    vi.mocked(withTransaction).mockClear();
    await poserDateAnniversaireSuivi('assurance_pno', 7, { date: '2026-12-11', periodicite: 12 }, { id: 1, libelle: '_TEST' }).catch(() => null);
    expect(withTransaction).toHaveBeenCalledTimes(1);
  });
  it('la source du suivi ne lit plus la date ni la périodicité du bien pour la taxe foncière (la PNO lit toujours les siennes)', () => {
    const src = readFileSync('app/lib/suivis/suiviAnnuelRepo.ts', 'utf8');
    const branche = src.slice(src.indexOf('async function sourceDuBien'), src.indexOf('const { rows } = await query', src.indexOf('async function sourceDuBien')));
    expect(branche).toContain("'NULL::text AS ref, NULL::integer AS per, NULL::boolean AS pno'");
    expect(branche).not.toContain('tf_date_anniversaire');
    expect(branche).toContain('lo.pno_date_anniversaire');
  });
});

describe('« Justificatif reçu » : le montant de l’avis, contrôlé avant toute écriture', () => {
  it('montant vide : rien (le justificatif s’enregistre comme avant) ; montant sans année : refus ; année libre : prêt', async () => {
    expect(await controlerSaisieTf(7, { montant: '', annee: '2026' })).toEqual({ etat: 'rien' });
    expect(await controlerSaisieTf(7, { montant: '980', annee: '' })).toMatchObject({ etat: 'refus', champ: 'annee' });
    expect(await controlerSaisieTf(7, { montant: '980', annee: '2026' })).toEqual({ etat: 'pret' });
  });
  it('🔴 l’année existe déjà dans l’historique du bien avec un autre montant : à confirmer ; confirmée : prêt', async () => {
    lignesTf.push({ id: '1', annee: 2026, montant: '950.00', saisi_le: '04/12/2026', saisi_par: '_TEST', modifie_le: null, modifie_par: null, origine: 'fiche' });
    expect(await controlerSaisieTf(7, { montant: '980', annee: '2026' })).toMatchObject({ etat: 'a_confirmer', annee: 2026, montantActuel: 950 });
    expect(await controlerSaisieTf(7, { montant: '980', annee: '2026', confirmer: true })).toEqual({ etat: 'pret' });
    expect(await controlerSaisieTf(7, { montant: '950', annee: '2026' })).toEqual({ etat: 'pret' });
  });
});
