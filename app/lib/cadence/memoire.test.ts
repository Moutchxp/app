import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLES_MAX, oublierRythmes, refusDeRythme, REGLES_CADENCE, verifierRythme } from './memoire';
import { CHEMIN_ANALYSE_PHOTO, gardeAnalysePhoto, TAILLE_MAX_CORPS_ANALYSE_PHOTO } from './gardeAnalysePhoto';
import { SUJET_PARTAGE } from './ip';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — les routes publiques qui n'avaient aucune limite ont un rythme maximum : une machine ne peut
 * plus enchaîner sans fin les enregistrements, les émissions de certificat (donc les mails), les dépôts de photo ni les analyses par l'IA.
 */

const T0 = 1_800_000_000_000;
beforeEach(() => { oublierRythmes(); });

describe('fenêtre glissante par adresse et plafond global', () => {
  it('laisse passer jusqu’au maximum, puis refuse avec le temps à attendre', () => {
    const { maximum, secondes } = REGLES_CADENCE.emission.parAdresse;
    for (let i = 0; i < maximum; i++) expect(verifierRythme('emission', '203.0.113.7', T0 + i * 1000)).toEqual({ autorise: true });
    const refus = verifierRythme('emission', '203.0.113.7', T0 + maximum * 1000);
    expect(refus.autorise).toBe(false);
    if (!refus.autorise) { expect(refus.retryApresS).toBeGreaterThan(0); expect(refus.retryApresS).toBeLessThanOrEqual(secondes); }
  });

  it('une autre adresse n’est pas touchée, une autre action non plus', () => {
    for (let i = 0; i < REGLES_CADENCE.emission.parAdresse.maximum; i++) verifierRythme('emission', '203.0.113.7', T0);
    expect(verifierRythme('emission', '203.0.113.7', T0).autorise).toBe(false);
    expect(verifierRythme('emission', '198.51.100.9', T0).autorise).toBe(true);
    expect(verifierRythme('ingestion', '203.0.113.7', T0).autorise).toBe(true);
  });

  it('la fenêtre se rouvre quand les actions anciennes en sortent', () => {
    const { maximum, secondes } = REGLES_CADENCE.photo.parAdresse;
    for (let i = 0; i < maximum; i++) verifierRythme('photo', '203.0.113.7', T0);
    expect(verifierRythme('photo', '203.0.113.7', T0 + 1000).autorise).toBe(false);
    expect(verifierRythme('photo', '203.0.113.7', T0 + secondes * 1000 + 1).autorise).toBe(true);
  });

  it('🔴 plafond global : mille adresses différentes ne font pas partir mille certificats', () => {
    const { maximum } = REGLES_CADENCE.emission.global;
    let admises = 0;
    for (let i = 0; i < 1000; i++) if (verifierRythme('emission', `198.51.${Math.floor(i / 250)}.${i % 250}`, T0 + i).autorise) admises++;
    expect(admises).toBe(maximum);
  });

  it('adresse inconnue (aucun mandataire de confiance) : pas de compteur commun par adresse, seulement le plafond global', () => {
    const { maximum } = REGLES_CADENCE.ingestion.global;
    for (let i = 0; i < maximum; i++) expect(verifierRythme('ingestion', SUJET_PARTAGE, T0 + i).autorise).toBe(true);
    expect(verifierRythme('ingestion', SUJET_PARTAGE, T0 + maximum).autorise).toBe(false);
  });

  it('un visiteur bloqué ne consomme pas le plafond de tous', () => {
    const parAdresse = REGLES_CADENCE.emission.parAdresse.maximum;
    for (let i = 0; i < parAdresse + 500; i++) verifierRythme('emission', '203.0.113.7', T0);
    let admises = 0;
    for (let i = 0; i < 1000; i++) if (verifierRythme('emission', `198.51.${Math.floor(i / 250)}.${i % 250}`, T0).autorise) admises++;
    expect(admises).toBe(REGLES_CADENCE.emission.global.maximum - parAdresse);
  });

  it('la mémoire des compteurs est bornée', () => {
    // une adresse différente par seconde : le plafond global (par minute) n'est jamais atteint, seule la mémoire grossit
    for (let i = 0; i < CLES_MAX + 50; i++) expect(verifierRythme('carte', `2001:db8::${i.toString(16)}`, T0 + i * 1000).autorise).toBe(true);
    expect(verifierRythme('carte', '203.0.113.7', T0 + (CLES_MAX + 50) * 1000).autorise).toBe(true);
  });
});

describe('🔴 la réponse d’une route (limite active, comme en service)', () => {
  const requete = (ip: string | null) => new Request('http://x/api/certificat', { method: 'POST', headers: ip === null ? {} : { 'x-forwarded-for': ip } });
  beforeEach(() => { vi.stubEnv('SVAV_CADENCE_EPREUVE', '1'); vi.stubEnv('CADENCE_ENTETE_IP', 'x-forwarded-for'); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('au-delà du rythme : 429, code « cadence_depassee », Retry-After', async () => {
    const { maximum } = REGLES_CADENCE.emission.parAdresse;
    for (let i = 0; i < maximum; i++) expect(refusDeRythme('emission', requete('203.0.113.7'), T0)).toBeNull();
    const r = refusDeRythme('emission', requete('203.0.113.7'), T0);
    expect(r?.status).toBe(429);
    expect(Number(r?.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await r?.json()).toMatchObject({ ok: false, code: 'cadence_depassee' });
    expect(refusDeRythme('emission', requete('198.51.100.9'), T0)).toBeNull();
  });

  it('sous les épreuves ordinaires la limite est inerte (les suites appellent les routes en rafale)', () => {
    vi.stubEnv('SVAV_CADENCE_EPREUVE', '');
    for (let i = 0; i < 500; i++) expect(refusDeRythme('emission', requete('203.0.113.7'), T0)).toBeNull();
  });
});

describe('🔴 /api/analyse-photo (IA payante) : rythme et taille bornés AVANT la route', () => {
  const appel = (o: { ip?: string; longueur?: number; methode?: string } = {}) => new Request(`http://x${CHEMIN_ANALYSE_PHOTO}`, {
    method: o.methode ?? 'POST',
    headers: { ...(o.ip ? { 'x-forwarded-for': o.ip } : {}), ...(o.longueur !== undefined ? { 'content-length': String(o.longueur) } : {}) },
  });
  beforeEach(() => { vi.stubEnv('SVAV_CADENCE_EPREUVE', '1'); vi.stubEnv('CADENCE_ENTETE_IP', 'x-forwarded-for'); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('une analyse ordinaire passe', () => {
    expect(gardeAnalysePhoto(appel({ ip: '203.0.113.7', longueur: 2_500_000 }))).toBeNull();
  });

  it('une « photo » de plus de 10 Mo est refusée (413) sans consommer le rythme', async () => {
    const r = gardeAnalysePhoto(appel({ ip: '203.0.113.7', longueur: TAILLE_MAX_CORPS_ANALYSE_PHOTO + 1 }));
    expect(r?.status).toBe(413);
    expect(await r?.json()).toMatchObject({ ok: false });
    for (let i = 0; i < REGLES_CADENCE.analyse_photo.parAdresse.maximum; i++) expect(gardeAnalysePhoto(appel({ ip: '203.0.113.7', longueur: 1000 }))).toBeNull();
  });

  it('une machine qui enchaîne les analyses est arrêtée (429) ; les autres visiteurs continuent', () => {
    const { maximum } = REGLES_CADENCE.analyse_photo.parAdresse;
    for (let i = 0; i < maximum; i++) expect(gardeAnalysePhoto(appel({ ip: '203.0.113.7', longueur: 1000 }))).toBeNull();
    for (let i = 0; i < 50; i++) expect(gardeAnalysePhoto(appel({ ip: '203.0.113.7', longueur: 1000 }))?.status).toBe(429);
    expect(gardeAnalysePhoto(appel({ ip: '198.51.100.9', longueur: 1000 }))).toBeNull();
  });

  it('autre méthode que POST : laissée à la route', () => {
    expect(gardeAnalysePhoto(appel({ methode: 'GET' }))).toBeNull();
  });
});
