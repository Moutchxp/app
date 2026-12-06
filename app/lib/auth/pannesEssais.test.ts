import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ATTENTE_PANNE_S, CLES_PANNE_MAX, attenteEchecNonEnregistre, nombreDeClesRetenues, oublierPannes, retenirEchecNonEnregistre, signalerPanneEssais,
  verdictCompteursIllisibles } from './pannesEssais';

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
