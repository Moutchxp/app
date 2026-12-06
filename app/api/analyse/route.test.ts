import { describe, it, expect, vi, beforeEach } from 'vitest';

// Moteur + canal analytique mockés : on teste la ROUTE, pas le calcul ni la base.
vi.mock('../../lib/db/pipeline', () => ({ analyserAdresse: vi.fn() }));
vi.mock('../../lib/analytics/writer', () => ({ incrementerCompteur: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../lib/analytics/commune', () => ({ communeDuPoint: vi.fn().mockResolvedValue(null) }));
// Lot ZONE SANS LiDAR : couverture MNT et journal détaillé, mockés (leurs propres tests couvrent la base et le repli).
vi.mock('../../lib/db/couvertureLidar', () => ({ mntSousLePoint: vi.fn() }));
vi.mock('../../lib/analytics/sansLidar', () => ({ journaliserAnalyseSansLidar: vi.fn().mockResolvedValue(undefined) }));
// Cadence + session : mockées pour piloter le verdict sans base (le limiteur a ses propres tests).
const { verifierCadence, purgerCadence, internauteConnecteDepuisCookies } = vi.hoisted(() => ({
  verifierCadence: vi.fn(),
  purgerCadence: vi.fn().mockResolvedValue(undefined),
  internauteConnecteDepuisCookies: vi.fn().mockResolvedValue(null),
}));
vi.mock('../../lib/cadence/limiteur', () => ({ verifierCadence, purgerCadence }));
vi.mock('../../lib/internaute/gardeEspace', () => ({ internauteConnecteDepuisCookies }));
// `after()` : on EXÉCUTE le callback (microtâche) pour prouver qu'un throw dedans ne casse jamais la réponse.
vi.mock('next/server', async (orig) => {
  const actual = (await orig()) as Record<string, unknown>;
  return { ...actual, after: (fn: () => unknown) => { void Promise.resolve().then(() => fn()).catch(() => {}); } };
});

import { POST } from './route';
import { analyserAdresse } from '../../lib/db/pipeline';
import { incrementerCompteur } from '../../lib/analytics/writer';
import { communeDuPoint } from '../../lib/analytics/commune';
import { mntSousLePoint } from '../../lib/db/couvertureLidar';
import { journaliserAnalyseSansLidar } from '../../lib/analytics/sansLidar';

const analyser = analyserAdresse as unknown as ReturnType<typeof vi.fn>;
const incr = incrementerCompteur as unknown as ReturnType<typeof vi.fn>;
const commune = communeDuPoint as unknown as ReturnType<typeof vi.fn>;
const mnt = mntSousLePoint as unknown as ReturnType<typeof vi.fn>;
const journal = journaliserAnalyseSansLidar as unknown as ReturnType<typeof vi.fn>;

const RESULTAT_FAKE = {
  verdict: { verdict: 'SANS_VIS_A_VIS', distanceM: 61 },
  score: { total: 42, libelle: 'x' },
  distanceAxePrincipalM: 61,
};

function requete(corps: Record<string, unknown>): Request {
  return new Request('http://test/api/analyse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
  });
}
const CORPS_OK = { lat: 48.90693, lon: 2.269431, azimut: 90, etage: 2, dernierEtage: false };
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  vi.clearAllMocks();
  // Par défaut la cadence PASSE : les tests historiques ne changent pas de comportement.
  verifierCadence.mockResolvedValue({ autorise: true, retryApresS: 0, code: 'cadence_depassee', sansCompte: true });
  internauteConnecteDepuisCookies.mockResolvedValue(null);
});

describe('/api/analyse — l’instrumentation ne peut jamais casser la certification', () => {
  it('LE TEST DU LOT : répond 200 même si l’émission analytique ÉCHOUE (commune KO + writer KO)', async () => {
    analyser.mockResolvedValue({ validation: { ok: true }, resultat: RESULTAT_FAKE });
    commune.mockRejectedValueOnce(new Error('KNN down'));
    incr.mockRejectedValueOnce(new Error('pool full'));
    const res = await POST(requete(CORPS_OK));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.resultat.verdict.verdict).toBe('SANS_VIS_A_VIS');
    await tick(); // laisse tourner le callback after() : son throw doit rester avalé, sans effet
    expect(res.status).toBe(200);
  });

  it('VERDICT OBSERVÉ, PAS INFLUENCÉ : le resultat renvoyé est EXACTEMENT la sortie du moteur', async () => {
    analyser.mockResolvedValue({ validation: { ok: true }, resultat: RESULTAT_FAKE });
    const json = await (await POST(requete(CORPS_OK))).json();
    expect(json.resultat).toEqual(RESULTAT_FAKE); // aucun champ ajouté/modifié par l'instrumentation
  });

  it('ANONYMAT : l’événement resultat porte verdict+tranche+commune, JAMAIS lat/lon', async () => {
    analyser.mockResolvedValue({ validation: { ok: true }, resultat: RESULTAT_FAKE });
    commune.mockResolvedValueOnce('92004');
    await POST(requete(CORPS_OK));
    await tick();
    expect(incr).toHaveBeenCalledTimes(1);
    const ev = incr.mock.calls[0][0] as Record<string, unknown>;
    expect(ev).toEqual({ nom: 'resultat', verdict: 'SANS_VIS_A_VIS', scoreTranche: 2, communeInsee: '92004' });
    // Aucune coordonnée / adresse dans l'événement.
    expect(JSON.stringify(ev)).not.toMatch(/48\.9|2\.269|lat|lon/i);
    // La commune a bien été dérivée du point EN VOL (lat/lon transitent au lookup, jamais stockés).
    expect(commune).toHaveBeenCalledWith(48.90693, 2.269431);
  });

  it('INDETERMINE (resultat null) : 200, émission verdict=INDETERMINE, tranche null', async () => {
    analyser.mockResolvedValue({ validation: { ok: true }, resultat: null });
    commune.mockResolvedValueOnce('75056');
    const res = await POST(requete(CORPS_OK));
    expect(res.status).toBe(200);
    await tick();
    expect(incr.mock.calls[0][0]).toEqual({ nom: 'resultat', verdict: 'INDETERMINE', scoreTranche: null, communeInsee: '75056' });
  });

  it('une entrée invalide reste un 400 métier (inchangé), sans émission', async () => {
    const res = await POST(requete({ lat: 'x' }));
    expect(res.status).toBe(400);
    await tick();
    expect(incr).not.toHaveBeenCalled();
  });
});

/**
 * Plafond d'attente de la base (chemin public uniquement). Le pipeline est mocké : on prouve le
 * COMPORTEMENT de la route face aux deux manifestations d'un plafond atteint, pas le plafond lui-même
 * (prouvé côté pool dans `lib/db/plafondAnalyse.test.ts`).
 */
describe('/api/analyse — plafond d’attente de la base', () => {
  /** Erreur telle que Postgres la remonte quand `statement_timeout` annule la requête. */
  function erreurStatementTimeout(): Error {
    return Object.assign(
      new Error('canceling statement due to statement timeout\nSELECT b.cleabs, ST_Distance(...) FROM batiment b'),
      { code: '57014' },
    );
  }

  it('statement_timeout (57014) → 503 JSON propre, sans trace technique ni SQL', async () => {
    analyser.mockRejectedValueOnce(erreurStatementTimeout());
    const res = await POST(requete(CORPS_OK));
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(typeof json.erreur).toBe('string');
    // Aucune fuite : ni le SQLSTATE, ni le message pg, ni un fragment de requête ne sortent vers l'écran.
    expect(json.erreur).not.toMatch(/57014|statement timeout|SELECT|ST_Distance|batiment/i);
  });

  it('attente d’une connexion dépassée → 503 aussi (jamais une attente infinie)', async () => {
    analyser.mockRejectedValueOnce(new Error('timeout exceeded when trying to connect'));
    const res = await POST(requete(CORPS_OK));
    expect(res.status).toBe(503);
    expect((await res.json()).ok).toBe(false);
  });

  it('un 503 de plafond n’émet AUCUN événement analytique (la route rend avant after())', async () => {
    analyser.mockRejectedValueOnce(erreurStatementTimeout());
    await POST(requete(CORPS_OK));
    await tick();
    expect(incr).not.toHaveBeenCalled();
  });

  // 🔴 AUDIT DE SÉCURITÉ (06/12/2026) — toujours un 500, mais le message brut de l'erreur ne sort plus du serveur (route publique).
  it('une erreur ORDINAIRE reste un 500, sans le message brut de la base', async () => {
    analyser.mockRejectedValueOnce(new Error('relation "bdtopo_batiment" does not exist — connexion ubuntu@127.0.0.1:5432'));
    const res = await POST(requete(CORPS_OK));
    expect(res.status).toBe(500);
    const corps = await res.json();
    expect(corps.ok).toBe(false);
    expect(typeof corps.erreur).toBe('string');
    for (const interdit of ['bdtopo_batiment', 'relation', 'ubuntu', '127.0.0.1', '5432']) expect(JSON.stringify(corps)).not.toContain(interdit);
  });

  it('le chemin NOMINAL passe par le plafond sans rien changer au résultat rendu', async () => {
    analyser.mockResolvedValue({ validation: { ok: true }, resultat: RESULTAT_FAKE });
    const res = await POST(requete(CORPS_OK));
    expect(res.status).toBe(200);
    expect((await res.json()).resultat).toEqual(RESULTAT_FAKE);
  });
});

/**
 * Cadence (résidu G4) — la route doit rendre un 429 EXPLOITABLE par le parcours : code distinct du 429
 * générique de saturation, `Retry-After` en secondes, et le repère « sans compte » qui décide de la phrase
 * d'invitation. Le limiteur lui-même est prouvé dans `lib/cadence/limiteur.test.ts`.
 */
describe('/api/analyse — limitation de cadence', () => {
  const refus = (retryApresS: number, sansCompte: boolean) =>
    verifierCadence.mockResolvedValueOnce({ autorise: false, retryApresS, code: 'cadence_depassee', sansCompte });

  it('SOUS le seuil → 200, le calcul a bien lieu', async () => {
    analyser.mockResolvedValue({ validation: { ok: true }, resultat: RESULTAT_FAKE });
    const res = await POST(requete(CORPS_OK));
    expect(res.status).toBe(200);
    expect(analyser).toHaveBeenCalledTimes(1);
  });

  it('AU seuil → 429 + Retry-After, et le calcul n’est JAMAIS lancé', async () => {
    refus(360, true);
    const res = await POST(requete(CORPS_OK));
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('360');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.code).toBe('cadence_depassee'); // code DISTINCT du 429 générique
    expect(json.sansCompte).toBe(true);
    expect(analyser).not.toHaveBeenCalled(); // c'est le calcul qu'on protège
  });

  it('un 429 de cadence n’émet AUCUN événement analytique', async () => {
    refus(60, true);
    await POST(requete(CORPS_OK));
    await tick();
    expect(incr).not.toHaveBeenCalled();
  });

  it('TITULAIRE DE COMPTE au seuil → sansCompte:false (pas d’invitation à créer un compte)', async () => {
    internauteConnecteDepuisCookies.mockResolvedValue('internaute-A');
    refus(540, false);
    const json = await (await POST(requete(CORPS_OK))).json();
    expect(json.sansCompte).toBe(false);
    // La cadence est vérifiée POUR CE COMPTE, jamais pour une adresse.
    expect(verifierCadence).toHaveBeenCalledWith('analyse', expect.any(String), 'internaute-A');
  });

  it('session illisible → traité comme un visiteur, jamais comme une erreur', async () => {
    internauteConnecteDepuisCookies.mockRejectedValueOnce(new Error('cookie corrompu'));
    analyser.mockResolvedValue({ validation: { ok: true }, resultat: RESULTAT_FAKE });
    const res = await POST(requete(CORPS_OK));
    expect(res.status).toBe(200);
    expect(verifierCadence).toHaveBeenCalledWith('analyse', expect.any(String), null);
  });

  it('une entrée INVALIDE ne consomme pas de quota (400 avant toute vérification)', async () => {
    const res = await POST(requete({ lat: 'x' }));
    expect(res.status).toBe(400);
    expect(verifierCadence).not.toHaveBeenCalled();
  });
});

describe('/api/analyse — ZONE SANS LiDAR : dire pourquoi il n’y a pas de verdict (lot du 15/10/2026)', () => {
  /** Origine dans un bâtiment (snappée), sans altitude : ce que rend validerOrigine quand aucune dalle ne couvre le point. */
  const VALIDATION_SANS_ALTITUDE = {
    valide: true, altitudeTerrainOrigineM: null, pointSnappeL93: { x: 642685.2785637568, y: 6853606.124672878 },
  };
  const CORPS_VELIZY = { lat: 48.78132268116829, lon: 2.2205969595575814, azimut: 90, etage: 2, dernierEtage: false };

  it('aucune dalle MNT → 200, resultat null, motif « pas_de_lidar » ; compteur raison hors_lidar ; journal dalle + commune SEULES', async () => {
    analyser.mockResolvedValue({ validation: VALIDATION_SANS_ALTITUDE, resultat: null });
    mnt.mockResolvedValue(false);
    commune.mockResolvedValueOnce('78640');
    const res = await POST(requete({ ...CORPS_VELIZY, adresse: '  1 rue de l’Essai 78140 Vélizy-Villacoublay  ' }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ ok: true, validation: VALIDATION_SANS_ALTITUDE, resultat: null, motif: 'pas_de_lidar' });
    expect(mnt).toHaveBeenCalledWith(VALIDATION_SANS_ALTITUDE.pointSnappeL93);
    await tick();
    expect(incr.mock.calls[0][0]).toEqual({ nom: 'resultat', verdict: 'INDETERMINE', scoreTranche: null, communeInsee: '78640', raison: 'hors_lidar' });
    // 🔒 décision d'Arno (15/10/2026) : ni l'adresse envoyée, ni le point, ni l'heure ne sont journalisés.
    expect(journal).toHaveBeenCalledWith({ dalle: '0642_6854', communeInsee: '78640' });
    expect(JSON.stringify(journal.mock.calls[0][0])).not.toMatch(/Essai|48\.78|2\.22|642685|6853606/);
  });

  it('une adresse envoyée par un ancien client est ignorée : ni calcul, ni journal', async () => {
    analyser.mockResolvedValue({ validation: VALIDATION_SANS_ALTITUDE, resultat: null });
    mnt.mockResolvedValue(false);
    await POST(requete({ ...CORPS_VELIZY, adresse: '1 rue de l’Essai' }));
    await tick();
    expect(Object.keys(journal.mock.calls[0][0]).sort()).toEqual(['communeInsee', 'dalle']);
    expect(analyser.mock.calls[0][0]).not.toHaveProperty('adresse');
  });

  it('dalle MNT présente (trou de valeur) → motif « altitude_indisponible », compteur sans raison, aucun journal', async () => {
    analyser.mockResolvedValue({ validation: VALIDATION_SANS_ALTITUDE, resultat: null });
    mnt.mockResolvedValue(true);
    const json = await (await POST(requete(CORPS_VELIZY))).json();
    expect(json.motif).toBe('altitude_indisponible');
    await tick();
    expect(incr.mock.calls[0][0]).not.toHaveProperty('raison');
    expect(journal).not.toHaveBeenCalled();
  });

  it('vérification de couverture EN ÉCHEC → 200 quand même, motif « altitude_indisponible » (jamais « pas de LiDAR » sans preuve)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    analyser.mockResolvedValue({ validation: VALIDATION_SANS_ALTITUDE, resultat: null });
    mnt.mockRejectedValue(new Error('base indisponible'));
    const res = await POST(requete(CORPS_VELIZY));
    expect(res.status).toBe(200);
    expect((await res.json()).motif).toBe('altitude_indisponible');
    await tick();
    expect(journal).not.toHaveBeenCalled();
  });

  it('origine hors bâtiment → motif « origine_invalide », aucune vérification de couverture', async () => {
    analyser.mockResolvedValue({ validation: { valide: false, altitudeTerrainOrigineM: null, pointSnappeL93: null }, resultat: null });
    const json = await (await POST(requete(CORPS_VELIZY))).json();
    expect(json.motif).toBe('origine_invalide');
    expect(mnt).not.toHaveBeenCalled();
  });

  it('un VRAI résultat → réponse inchangée : pas de champ motif, aucune vérification de couverture, aucun journal', async () => {
    analyser.mockResolvedValue({ validation: { valide: true, altitudeTerrainOrigineM: 41.5 }, resultat: RESULTAT_FAKE });
    const json = await (await POST(requete(CORPS_OK))).json();
    expect(json).toEqual({ ok: true, validation: { valide: true, altitudeTerrainOrigineM: 41.5 }, resultat: RESULTAT_FAKE });
    expect(mnt).not.toHaveBeenCalled();
    await tick();
    expect(journal).not.toHaveBeenCalled();
  });
});

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E12, décision 3) — L'ANALYSE N'ACCEPTE QUE CE QUE LES BOUTONS DE L'ÉCRAN PEUVENT ENVOYER :
 * un étage entier ≥ 0, une des 22 hauteurs sous plafond de 2,40 à 4,50 m. Avant, une hauteur de 60 m ou un étage de 2,5 partaient au moteur.
 */
describe('🔴 /api/analyse — exactement les bornes du formulaire (E12)', () => {
  it.each([
    ['hauteur de 60 m', { hauteurSousPlafondM: 60 }],
    ['hauteur de 2,45 m (hors du pas de 0,10)', { hauteurSousPlafondM: 2.45 }],
    ['hauteur de 4,6 m', { hauteurSousPlafondM: 4.6 }],
    ['hauteur de 2,3 m', { hauteurSousPlafondM: 2.3 }],
    ['étage négatif', { etage: -1 }],
    ['étage non entier', { etage: 2.5 }],
  ])('ACCÈS BLOQUÉ : %s → 400, le moteur n’est pas appelé, aucune analyse n’est comptée', async (_nom, forge) => {
    const res = await POST(requete({ ...CORPS_OK, ...forge }));
    expect(res.status).toBe(400);
    const corps = await res.json();
    expect(corps.ok).toBe(false);
    expect(corps.erreur).toBe('Entrées invalides : l’étage est un entier positif ou nul ; la hauteur sous plafond va de 2,40 m à 4,50 m, par pas de 0,10 m.');
    expect(analyser).not.toHaveBeenCalled();
    expect(verifierCadence).not.toHaveBeenCalled();
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : chaque hauteur des boutons part au moteur telle quelle, avec l’étage choisi', async () => {
    analyser.mockResolvedValue({ statut: 'ANALYSE', resultat: RESULTAT_FAKE });
    for (const h of [2.4, 2.5, 2.8, 3, 3.3, 4.5]) {
      analyser.mockClear();
      const res = await POST(requete({ ...CORPS_OK, etage: 7, hauteurSousPlafondM: h }));
      expect(res.status, String(h)).toBe(200);
      expect(analyser).toHaveBeenCalledWith(expect.objectContaining({ etage: 7, hauteurSousPlafondM: h, azimutPrincipalDeg: 90, dernierEtage: false }));
    }
  });

  it('INCHANGÉ : hauteur absente, nulle ou ≤ 0 → le moteur applique son défaut de 2,50 m (CLAUDE.md § 4), comme avant', async () => {
    analyser.mockResolvedValue({ statut: 'ANALYSE', resultat: RESULTAT_FAKE });
    for (const corps of [CORPS_OK, { ...CORPS_OK, hauteurSousPlafondM: null }, { ...CORPS_OK, hauteurSousPlafondM: 0 }, { ...CORPS_OK, hauteurSousPlafondM: -3 }]) {
      analyser.mockClear();
      expect((await POST(requete(corps))).status).toBe(200);
      expect(analyser).toHaveBeenCalledWith(expect.objectContaining({ etage: 2, hauteurSousPlafondM: undefined }));
    }
  });

  it('INCHANGÉ : un rez-de-chaussée (étage 0) et un étage élevé passent — l’écran n’a aucun maximum, le serveur n’en ajoute pas', async () => {
    analyser.mockResolvedValue({ statut: 'ANALYSE', resultat: RESULTAT_FAKE });
    for (const etage of [0, 1, 11, 60]) expect((await POST(requete({ ...CORPS_OK, etage }))).status, String(etage)).toBe(200);
  });
});
