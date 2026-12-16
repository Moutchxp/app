import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { traiterSignalNonAbouti, type DepsNonAbouti } from './route-logique';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) « Après 10 min sans succès : message clair, brouillon conservé, alerte » ; « Si l'onglet est fermé pendant l'attente, le
 * brouillon reste marqué « envoi non abouti » » ═══════════════════════════════════════════════════════════════════════════════════════════════
 * Ce fichier éprouve le CONTRAT de la route, dépôt et alerte remplacés : qui est marqué, qui est alerté, ce qui est rendu.
 */
const requete = (corps: unknown) => new Request('http://local/api/admin/gestion/envois/non-abouti', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: typeof corps === 'string' ? corps : JSON.stringify(corps),
});
const SIGNAL = { cle: '42-1765960000000-abcdefgh', brouillonId: 42, motif: 'limite', essais: 21, depuis: '2026-12-17T09:00:00.000Z', objet: 'Relance de loyer' };

let deps: { marquer: ReturnType<typeof vi.fn>; alerter: ReturnType<typeof vi.fn>; auteur: ReturnType<typeof vi.fn> };
let avert: ReturnType<typeof vi.spyOn>; let erreurs: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  deps = { marquer: vi.fn(async () => 'marque'), alerter: vi.fn(async () => true), auteur: vi.fn(async () => ({ id: 7, libelle: 'collegue' })) };
  avert = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  erreurs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { avert.mockRestore(); erreurs.mockRestore(); });
const D = () => deps as unknown as DepsNonAbouti;

describe('le signal d’un envoi non abouti', () => {
  it('🔴🔴 brouillon marqué → alerte à l’administrateur, avec l’auteur, le motif, l’objet, les essais ; 200 { marque, alerte: true }', async () => {
    const res = await traiterSignalNonAbouti(requete(SIGNAL), D());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ etat: 'ok', resultat: 'marque', alerte: true });
    expect(deps.marquer).toHaveBeenCalledWith(42, 'limite');
    expect(deps.alerter).toHaveBeenCalledTimes(1);
    expect(deps.alerter.mock.calls[0][0]).toMatchObject({ cle: SIGNAL.cle, brouillonId: 42, motif: 'limite', essais: 21, objet: 'Relance de loyer', auteur: 'collegue', resultat: 'marque' });
  });

  it('déjà marqué → PAS de seconde alerte ; déjà PARTI → rien à signaler ; disparu → rien', async () => {
    for (const [resultat, attendu] of [['deja', 'deja'], ['envoye', 'envoye'], ['absent', 'absent']] as const) {
      deps.marquer.mockResolvedValueOnce(resultat);
      const res = await traiterSignalNonAbouti(requete(SIGNAL), D());
      expect(await res.json()).toEqual({ etat: 'ok', resultat: attendu, alerte: false });
    }
    expect(deps.alerter).not.toHaveBeenCalled();
  });

  it('sans brouillon (fenêtre du 20 %) : rien à marquer, mais l’alerte part, avec le libellé', async () => {
    const res = await traiterSignalNonAbouti(requete({ cle: 'vingt-restitution-9-loc-0-1765', motif: 'limite', essais: 21, libelle: 'locataire n° 1' }), D());
    expect(await res.json()).toEqual({ etat: 'ok', resultat: 'sans_brouillon', alerte: true });
    expect(deps.marquer).not.toHaveBeenCalled();
    expect(deps.alerter.mock.calls[0][0]).toMatchObject({ brouillonId: null, libelle: 'locataire n° 1', resultat: 'sans_brouillon' });
  });

  it('migration 572 absente : la marque est impossible, l’alerte part quand même (elle dit l’état)', async () => {
    deps.marquer.mockResolvedValueOnce('sans_schema');
    const res = await traiterSignalNonAbouti(requete(SIGNAL), D());
    expect(await res.json()).toEqual({ etat: 'ok', resultat: 'sans_schema', alerte: true });
  });

  it('⚠️ l’alerte qui échoue ne fait pas échouer le geste : la marque est posée, la réponse le dit (alerte: false), la cause est au journal', async () => {
    deps.alerter.mockRejectedValueOnce(new Error('SMTP injoignable'));
    const res = await traiterSignalNonAbouti(requete(SIGNAL), D());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ etat: 'ok', resultat: 'marque', alerte: false });
    expect(erreurs).toHaveBeenCalled();
  });

  it('la base qui ne répond pas → 503, et aucune alerte (on ne dit pas « marqué » quand on ne sait pas)', async () => {
    deps.marquer.mockRejectedValueOnce(new Error('connexion perdue'));
    const res = await traiterSignalNonAbouti(requete(SIGNAL), D());
    expect(res.status).toBe(503);
    expect(deps.alerter).not.toHaveBeenCalled();
  });

  it('signal illisible → 422, rien n’est marqué, personne n’est alerté', async () => {
    for (const corps of ['{pas du json', { cle: 'court', motif: 'limite' }, { cle: SIGNAL.cle, motif: 'autre' }, { cle: SIGNAL.cle, motif: 'limite', brouillonId: 'x' }]) {
      const res = await traiterSignalNonAbouti(requete(corps), D());
      expect(res.status).toBe(422);
    }
    expect(deps.marquer).not.toHaveBeenCalled();
    expect(deps.alerter).not.toHaveBeenCalled();
  });
});

describe('la route réelle', () => {
  const route = readFileSync('app/(admin)/api/admin/gestion/envois/non-abouti/route.ts', 'utf8');
  it('garde « gestion » d’abord, puis la logique branchée sur le dépôt réel, l’alerte réelle et l’auteur de la requête', () => {
    expect(route).toContain("exigerCompteActif(request, 'gestion')");
    expect(route).toContain('traiterSignalNonAbouti(request, { marquer: marquerEnvoiNonAbouti, alerter: alerterEnvoiNonAbouti, auteur: auteurDeLaRequete })');
    expect(route).toContain("import 'server-only'");
  });
});
