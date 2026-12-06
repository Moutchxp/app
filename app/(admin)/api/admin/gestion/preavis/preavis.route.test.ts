import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 LES PRÉAVIS LUS CÔTÉ GESTION (Arno, 10/11/2026, option A) — la route de LECTURE : au droit « Gestion » (relu en base), la MÊME donnée
 * que la Location (mêmes fonctions) ; AUCUNE écriture n'y est atteignable. Base et droits simulés.
 */
let droitGestion = true;
/** (06/12/2026) le rôle, relu en base par `exigerAdministrateur` (simulé) : administrateur par défaut, comme avant. */
let administrateur = true;
vi.mock('../../../../../lib/admin/garde', () => ({
  exigerCompteActif: async (_r: Request, module: string) => (module === 'gestion' && !droitGestion ? new Response(null, { status: 403 }) : null),
  exigerAdministrateur: async () => (administrateur ? { ok: true } : { refus: new Response(null, { status: 403 }) }),
}));
const apercuSuivi = vi.fn(async (c: string) => ({ suivi: c, partiraient: [{ a: ['proprietaire@exemple.fr'] }] }));
vi.mock('../../../../../lib/suivis/passagesSuivisRepo', () => ({ apercuSuivi: (c: string) => apercuSuivi(c) }));
// 🔴🔴 (Arno, 05/12/2026) un seul suivi : la personne connectée (ses préavis de TEST), comme la Location
vi.mock('../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 2, libelle: 'Arnaud Jorel' }) }));
vi.mock('../../../../../lib/location/preavisTestRepo', () => ({ testDisponible: async () => true }));
const LIGNES = { disponible: true, etatDesLieux: true, planification: true, lignes: [{ cle: 'A' }] };
const preavisEnCours = vi.fn(async (_o?: unknown) => LIGNES);
const avecPrevisites = vi.fn(async (r: unknown) => ({ ...(r as object), previsite: true }));
const encartDuBail = vi.fn(async (id: number) => (id === 11 ? { lotId: 7 } : null));
vi.mock('../../../../../lib/location/preavisRepo', () => ({ preavisEnCours: (o?: unknown) => preavisEnCours(o) }));
vi.mock('../../../../../lib/location/previsiteRepo', () => ({ avecPrevisites: (r: unknown) => avecPrevisites(r) }));
vi.mock('../../../../../lib/location/sortieLocatairesRepo', () => ({ encartDuBail: (id: number) => encartDuBail(id) }));

import * as route from './route';

const get = (q: string) => route.GET(new Request(`http://localhost/api/admin/gestion/preavis?${q}`));
beforeEach(() => { droitGestion = true; administrateur = true; preavisEnCours.mockClear(); avecPrevisites.mockClear(); encartDuBail.mockClear(); apercuSuivi.mockClear(); });

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 5) — `apercuSuivi` est la lecture de Paramètres Location (réservé aux administrateurs) : les
 * deux interrupteurs d'un suivi annuel, les mails qui partiraient au prochain passage, le journal. La porte commune des suivis annuels la
 * servait aussi ici, au seul droit Gestion, sans qu'aucun écran ne la demande.
 */
describe('🔴 l’aperçu de Paramètres Location n’est plus servi côté Gestion à un collaborateur', () => {
  it('ACCÈS BLOQUÉ : compte Gestion non administrateur → 403, rien n’est lu', async () => {
    administrateur = false;
    const r = await get('apercuSuivi=assurance_locataire');
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ etat: 'refus', motif: 'Paramètres Location : réservé aux administrateurs.' });
    expect(apercuSuivi).not.toHaveBeenCalled();
  });
  it('UTILISATEUR AUTORISÉ INCHANGÉ : un administrateur le lit comme avant', async () => {
    const r = await get('apercuSuivi=assurance_locataire');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ etat: 'ok', data: { suivi: 'assurance_locataire', partiraient: [{ a: ['proprietaire@exemple.fr'] }] } });
  });
  it('INCHANGÉ : les lectures de travail de la Gestion ne demandent pas le rôle (l’encart du logement, pour un collaborateur)', async () => {
    administrateur = false;
    expect(await (await get('encartBail=11')).json()).toEqual({ etat: 'ok', data: { lotId: 7 } });
  });
});

describe('la lecture des préavis côté Gestion', () => {
  it('compte Gestion : la même donnée que la Location (`lireSuiviPreavis` : préavis de TEST de la personne connectée compris)', async () => {
    const r = await get('preavisEnCours=1');
    expect(r.status).toBe(200);
    // 🔴 Arno (18/11/2026) — + les minutes autorisées des rendez-vous (sans la 498 : 00, 15, 30, 45)
    expect(await r.json()).toEqual({ etat: 'ok', data: { ...LIGNES, previsite: true, preavisTest: { administrateur: true, disponible: true }, minutesRdv: [0, 15, 30, 45], plageRdv: { debutMin: '08:00', debutMax: '20:00', finMax: '21:00' }, dureesRdv: { durees: [15, 30, 45, 60], defaut: 30, defauts: { previsite: 30, edl: 60, rdvTache: 30, tache: 15 } } } });
    expect(preavisEnCours).toHaveBeenCalledTimes(1);
    expect(preavisEnCours).toHaveBeenCalledWith({ tests: { visiteur: 2 } }); // 🔴 05/12 : avant, `preavisEnCours()` — sans les préavis de TEST
    expect(avecPrevisites).toHaveBeenCalledWith(LIGNES);
  });
  it('l’encart du logement de la ligne dépliée', async () => {
    expect(await (await get('encartBail=11')).json()).toEqual({ etat: 'ok', data: { lotId: 7 } });
    expect(await (await get('encartBail=12')).json()).toEqual({ etat: 'inconnu' });
  });
  it('sans le droit « Gestion » : refusé, rien n’est lu', async () => {
    droitGestion = false;
    expect((await get('preavisEnCours=1')).status).toBe(403);
    expect(preavisEnCours).not.toHaveBeenCalled();
  });
  it('🔴🔴 05/12 — UN SEUL ÉTAT : les deux routes (Gestion, Location) rendent `lireSuiviPreavis`, et rien d’autre pour `preavisEnCours=1`', async () => {
    const { readFileSync } = await import('node:fs');
    for (const f of ['app/(admin)/api/admin/gestion/preavis/route.ts', 'app/(admin)/api/admin/location/route.ts']) {
      const src = readFileSync(f, 'utf8');
      expect(src).toContain("data: await lireSuiviPreavis({ visiteurId: moi.id, administrateur: !('refus' in (await exigerAdministrateur(request))) })");
      expect(src).not.toMatch(/preavisEnCours\(/); // plus aucune lecture propre à une vue
    }
  });
  it('🔴 AUCUNE ÉCRITURE atteignable : la route n’exporte que GET', () => {
    expect(Object.keys(route).filter((k) => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(k))).toEqual([]);
  });
});
