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

/* 🔴🔴 (Arno, 06/12/2026) « Relancer l'invitation » : le droit de MODIFIER les rendez-vous (le droit « Location », relu en base par
   `peutModifierRdvPreavis` — simulé). Par défaut : non, comme un compte qui n'a que la Gestion — ses lignes sont celles d'avant. */
let peutModifierRdv = false;
vi.mock('../../../../../lib/location/droitRdvPreavis', () => ({ peutModifierRdvPreavis: async () => peutModifierRdv }));
const relancesDesTaches = vi.fn(async (_ids: readonly number[]) => new Map<string, { demandeId: number; dernierLe: string | null }>());
vi.mock('../../../../../lib/gestion/relanceInvitationRepo', () => ({
  relancesDesTaches: (ids: readonly number[]) => relancesDesTaches(ids), cleRelance: (tacheId: number, compteId: number) => `${tacheId}:${compteId}`,
}));

/* 🔴🔴 (Arno, 11/12/2026) la ligne du ou des propriétaires : `lireSuiviPreavis` les lit (`nomsProprietairesDesBiens`) — simulé ici, jamais une
   vraie base ; aucun propriétaire. Chaque ligne rendue porte donc `proprietaires: []`, et les attentes ci-dessous le disent (`avecProprietaires`). */
vi.mock('../../../../../lib/gestion/annuaireRepo', async (original) => ({
  ...(await original<typeof import('../../../../../lib/gestion/annuaireRepo')>()), nomsProprietairesDesBiens: async () => new Map<number, string[]>(),
}));
const avecProprietaires = <T extends object>(lignes: readonly T[]) => lignes.map((l) => ({ ...l, proprietaires: [] as string[] }));

import * as route from './route';

const get = (q: string) => route.GET(new Request(`http://localhost/api/admin/gestion/preavis?${q}`));
beforeEach(() => { droitGestion = true; administrateur = true; peutModifierRdv = false; preavisEnCours.mockClear(); avecPrevisites.mockClear(); encartDuBail.mockClear(); apercuSuivi.mockClear(); relancesDesTaches.mockClear(); });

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
    expect(await r.json()).toEqual({ etat: 'ok', data: { ...LIGNES, lignes: avecProprietaires(LIGNES.lignes), previsite: true, preavisTest: { administrateur: true, disponible: true }, minutesRdv: [0, 15, 30, 45], plageRdv: { debutMin: '08:00', debutMax: '20:00', finMax: '21:00' }, dureesRdv: { durees: [15, 30, 45, 60], defaut: 30, defauts: { previsite: 30, edl: 60, rdvTache: 30, tache: 15 } } } });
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

/* ══ 🔴🔴 Arno (06/12/2026) — « RELANCER L'INVITATION » : « seuls les utilisateurs qui peuvent modifier ce rendez-vous peuvent relancer […]. Pour les
   autres, l'enveloppe n'apparaît pas. » Le serveur ne rend de quoi relancer (la demande, la dernière relance) qu'à qui peut modifier. ══ */
describe('🔴 « Relancer l’invitation » — de quoi relancer n’est rendu qu’à qui peut modifier ces rendez-vous', () => {
  const collegue = (collaborateurId: number, statut: string, createur = false) => ({ collaborateurId, libelle: `Compte ${collaborateurId}`, email: null, statut, motif: null, createur });
  const lignesAvecInvites = () => ({ disponible: true, etatDesLieux: true, planification: true, lignes: [
    { cle: 'A', occupationIds: [11],
      previsite: { statut: 'programmee', rdv: { jour: '2026-12-11', heure: '14:00', dureeMinutes: 30 }, tacheId: 57,
        collegues: [collegue(2, 'refusee'), collegue(5, 'en_attente'), collegue(6, 'acceptee'), collegue(9, 'acceptee', true)], tousRefusent: false, rdvPasse: false, alerteEnvoyeeLe: null },
      edls: { edlsId: 3, tacheId: 60, jour: '2026-12-20', heure: '10:00', dureeMinutes: 60, confieA: 'Compte 5', confieAId: 5, statut: 'en_attente', reponduPar: null, motifRefus: null } },
    { cle: 'B', occupationIds: [12], edls: { edlsId: 4, tacheId: 61, jour: '2026-12-21', heure: '10:00', dureeMinutes: 60, confieA: 'Compte 6', confieAId: 6, statut: 'acceptee', reponduPar: 'Compte 6', motifRefus: null } },
    { cle: 'C', occupationIds: [13] },
  ] });
  const RELANCES = new Map([['57:2', { demandeId: 96, dernierLe: null }], ['57:5', { demandeId: 97, dernierLe: '2026-12-06T20:05:00.000Z' }], ['60:5', { demandeId: 98, dernierLe: null }],
    // (une demande que la liste n'affiche pas comme « En attente » ou « Refusé » ne reçoit jamais d'enveloppe, quoi que la lecture rende)
    ['57:6', { demandeId: 99, dernierLe: null }], ['61:6', { demandeId: 100, dernierLe: null }]]);
  type Ligne = { cle: string; previsite?: { collegues: { collaborateurId: number; relance?: unknown }[] }; edls?: { relance?: unknown } };
  const lire = async (): Promise<Ligne[]> => ((await (await get('preavisEnCours=1')).json()) as { data: { lignes: Ligne[] } }).data.lignes;

  it('ACCÈS BLOQUÉ : un compte qui ne peut pas modifier (Gestion seule, lecture seule) ne reçoit RIEN de la relance — ses lignes sont celles d’avant', async () => {
    preavisEnCours.mockResolvedValueOnce(lignesAvecInvites() as never);
    relancesDesTaches.mockResolvedValue(RELANCES);
    const texte = await (await get('preavisEnCours=1')).text();
    expect(texte).not.toContain('relance');
    expect(texte).not.toContain('demandeId');
    expect(relancesDesTaches).not.toHaveBeenCalled(); // rien n'est même lu
    expect((JSON.parse(texte) as { data: { lignes: unknown[] } }).data.lignes).toEqual(avecProprietaires(lignesAvecInvites().lignes));
  });

  it('UTILISATEUR AUTORISÉ : la demande et la dernière relance de chaque invité « En attente » ou « Refusé » — jamais d’un « Accepté » ni d’un « Confirmé »', async () => {
    peutModifierRdv = true;
    preavisEnCours.mockResolvedValueOnce(lignesAvecInvites() as never);
    relancesDesTaches.mockResolvedValue(RELANCES);
    const lignes = await lire();
    expect(relancesDesTaches).toHaveBeenCalledWith([57, 60]); // les seuls rendez-vous qui ont un invité à relancer
    expect(lignes[0].previsite!.collegues.map((c) => [c.collaborateurId, c.relance ?? null])).toEqual([
      [2, { demandeId: 96, dernierLe: null }], [5, { demandeId: 97, dernierLe: '2026-12-06T20:05:00.000Z' }], [6, null], [9, null]]);
    expect(lignes[0].edls!.relance).toEqual({ demandeId: 98, dernierLe: null });
    expect(lignes[1].edls!.relance).toBeUndefined();
    // le reste de chaque ligne est exactement ce que la lecture commune a rendu
    const sansRelance = JSON.parse(JSON.stringify(lignes, (k, v) => (k === 'relance' ? undefined : v)));
    expect(sansRelance).toEqual(avecProprietaires(lignesAvecInvites().lignes));
  });

  it('autorisé, mais aucun invité à relancer (ou la migration 554 absente : la lecture ne rend rien) : les lignes telles quelles', async () => {
    peutModifierRdv = true;
    relancesDesTaches.mockResolvedValue(new Map());
    preavisEnCours.mockResolvedValueOnce(lignesAvecInvites() as never);
    expect(await lire()).toEqual(avecProprietaires(lignesAvecInvites().lignes));
    relancesDesTaches.mockClear();
    expect((await (await get('preavisEnCours=1')).json()).data.lignes).toEqual([{ cle: 'A', proprietaires: [] }]); // aucune ligne avec invité : rien n'est lu
    expect(relancesDesTaches).not.toHaveBeenCalled();
  });
});
