import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ATTENTE_PANNE_S, CLES_PANNE_MAX, attenteEchecNonEnregistre, estSchemaAbsent, nombreDeClesRetenues, oublierPannes, retenirApresEchecDEcriture,
  retenirEchecNonEnregistre, signalerPanneEssais, verdictApresEchecDeLecture, verdictCompteursIllisibles } from './pannesEssais';

/** 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat M19) — la mémoire des pannes de la limite d'essais. PUR : le temps est passé en paramètre. */
describe('pannesEssais — la limite d’essais se ferme quand ses compteurs sont en panne', () => {
  beforeEach(() => { oublierPannes(); });

  it('compteurs illisibles : refus, à réessayer dans 30 s', () => {
    expect(ATTENTE_PANNE_S).toBe(30);
    expect(verdictCompteursIllisibles()).toEqual({ bloque: true, retryAfter: 30 });
  });

  it('une clé sans échec non enregistré n’attend rien', () => {
    expect(attenteEchecNonEnregistre('adm:arno', 1_000)).toBe(0);
  });

  it('🔴 un échec non enregistré ferme SA clé pendant 30 s, puis la clé se rouvre d’elle-même (jamais un verrou définitif)', () => {
    retenirEchecNonEnregistre('adm:arno', 1_000_000);
    expect(attenteEchecNonEnregistre('adm:arno', 1_000_000)).toBe(30);
    expect(attenteEchecNonEnregistre('adm:arno', 1_000_000 + 12_400)).toBe(18); // arrondi par excès : jamais « 0 » trop tôt
    expect(attenteEchecNonEnregistre('adm:arno', 1_000_000 + 29_999)).toBe(1);
    expect(attenteEchecNonEnregistre('adm:arno', 1_000_000 + 30_000)).toBe(0);
    expect(nombreDeClesRetenues()).toBe(0); // la clé échue est oubliée
  });

  it('une autre clé n’est pas touchée (un compte attaqué ne ferme pas les autres)', () => {
    retenirEchecNonEnregistre('adm:lea', 5_000);
    expect(attenteEchecNonEnregistre('adm:arno', 5_000)).toBe(0);
    expect(attenteEchecNonEnregistre('int:lea', 5_000)).toBe(0); // administration et espace client : préfixes distincts
  });

  it('un nouvel échec non enregistré repousse l’échéance de la clé', () => {
    retenirEchecNonEnregistre('adm:arno', 0);
    retenirEchecNonEnregistre('adm:arno', 20_000);
    expect(attenteEchecNonEnregistre('adm:arno', 30_000)).toBe(20);
    expect(nombreDeClesRetenues()).toBe(1);
  });

  it('mémoire BORNÉE : au-delà du plafond, la plus ancienne clé sort ; les clés échues sont retirées au passage', () => {
    for (let i = 0; i < CLES_PANNE_MAX + 50; i++) retenirEchecNonEnregistre(`adm:c${i}`, 1_000);
    expect(nombreDeClesRetenues()).toBe(CLES_PANNE_MAX);
    expect(attenteEchecNonEnregistre('adm:c0', 1_000)).toBe(0); // sortie (la plus ancienne)
    expect(attenteEchecNonEnregistre(`adm:c${CLES_PANNE_MAX + 49}`, 1_000)).toBe(30);
    retenirEchecNonEnregistre('adm:nouvelle', 1_000 + 31_000); // toutes les autres sont échues
    expect(nombreDeClesRetenues()).toBe(1);
  });

  it('le journal du serveur : une ligne par minute au plus, sans identifiant ni adresse', () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    signalerPanneEssais('lecture', 100_000);
    signalerPanneEssais('écriture', 100_500);
    signalerPanneEssais('lecture', 159_999);
    expect(erreur).toHaveBeenCalledTimes(1);
    signalerPanneEssais('écriture', 160_000);
    expect(erreur).toHaveBeenCalledTimes(2);
    for (const [ligne] of erreur.mock.calls) {
      expect(String(ligne)).toMatch(/^\[limite-essais\] compteurs indisponibles \((lecture|écriture)\)/);
      expect(String(ligne)).not.toMatch(/@|adm:|int:|ip:/);
    }
    erreur.mockRestore();
  });
});

/**
 * 🔴 UNE TABLE ABSENTE N'EST PAS UNE PANNE. Sur une base où la migration des compteurs n'a jamais été appliquée, la limite n'a jamais fonctionné
 * (l'ancien « laisser passer » le cachait). La fermer là enfermerait tout le monde dehors pour toujours — Arno compris — sans qu'aucun
 * attaquant y soit pour rien : personne ne supprime une table de l'extérieur. Le comportement d'avant est gardé, et le journal le dit.
 */
describe('🔴 table des compteurs absente : jamais un enfermement dehors', () => {
  const TABLE_ABSENTE = Object.assign(new Error('relation "login_echec" does not exist'), { code: '42P01' });
  const COLONNE_ABSENTE = Object.assign(new Error('column "ts" does not exist'), { code: '42703' });
  const PANNES = [new Error('timeout exceeded when trying to connect'), Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' }),
    Object.assign(new Error('could not extend file: No space left on device'), { code: '53100' }), Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' }),
    Object.assign(new Error('deadlock detected'), { code: '40P01' }), 'erreur sans forme', null, undefined];
  beforeEach(() => { oublierPannes(); vi.spyOn(console, 'error').mockImplementation(() => undefined); });

  it('reconnaît une table ou une colonne inconnue, et rien d’autre', () => {
    expect(estSchemaAbsent(TABLE_ABSENTE)).toBe(true);
    expect(estSchemaAbsent(COLONNE_ABSENTE)).toBe(true);
    for (const e of PANNES) expect(estSchemaAbsent(e), String((e as Error)?.message ?? e)).toBe(false);
  });

  it('lecture : table absente → l’essai passe, comme avant ; toute vraie panne → refus', () => {
    expect(verdictApresEchecDeLecture(TABLE_ABSENTE)).toEqual({ bloque: false, retryAfter: 0 });
    expect(verdictApresEchecDeLecture(COLONNE_ABSENTE)).toEqual({ bloque: false, retryAfter: 0 });
    for (const e of PANNES) expect(verdictApresEchecDeLecture(e)).toEqual({ bloque: true, retryAfter: 30 });
  });

  it('écriture : table absente → la clé n’est pas retenue ; toute vraie panne → retenue 30 s', () => {
    retenirApresEchecDEcriture('adm:arno', TABLE_ABSENTE);
    expect(attenteEchecNonEnregistre('adm:arno')).toBe(0);
    retenirApresEchecDEcriture('adm:arno', PANNES[2]);
    expect(attenteEchecNonEnregistre('adm:arno')).toBeGreaterThan(0);
  });

  it('le journal dit en clair qu’une migration manque (sans identifiant)', () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    verdictApresEchecDeLecture(TABLE_ABSENTE);
    expect(String(erreur.mock.calls[0][0])).toMatch(/table des compteurs est ABSENTE.*migration à appliquer/);
  });
});
