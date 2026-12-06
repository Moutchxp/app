import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { epoqueHorsFormulaire, etageDuFormulaire, etageHorsFormulaire, hauteurDuFormulaire, hauteurHorsFormulaire, MESSAGE_HORS_FORMULAIRE, typeBienHorsFormulaire } from './bornesFormulaire';
import { HAUTEUR_SOUS_PLAFOND_DEFAUT_M, HAUTEUR_SOUS_PLAFOND_MAX_M, HAUTEUR_SOUS_PLAFOND_MIN_M, HAUTEUR_SOUS_PLAFOND_PAS_M } from '../svv/config';
import { EPOQUES, TYPES_BIEN } from '../tunnel/repriseCaracteristiques';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E12, décision 3) — « le serveur applique EXACTEMENT les bornes que le formulaire impose
 * déjà, sans en ajouter une seule ». Ces épreuves rejouent les boutons de l'écran et vérifient que la règle du serveur admet tout ce qu'ils
 * produisent, et rien d'autre.
 */
/** Les boutons de l'écran, recopiés de `app/page.tsx` (`ajusterHauteur`, `ajusterEtage`) — la garde de dérive ci-dessous vérifie la copie. */
const ajusterHauteur = (h: number, delta: number): number => Math.min(4.5, Math.max(2.4, Math.round((h + delta) * 10) / 10));
const ajusterEtage = (v: string, delta: number): string => (v === '' ? '0' : String(Math.max(0, Number(v) + delta)));

function hauteursDesBoutons(): number[] {
  const vues = new Set<number>([HAUTEUR_SOUS_PLAFOND_DEFAUT_M]);
  // tous les chemins : monter jusqu'au plafond, redescendre jusqu'au plancher, remonter (les flottants pourraient différer selon le sens)
  let h = HAUTEUR_SOUS_PLAFOND_DEFAUT_M;
  for (let i = 0; i < 30; i++) { h = ajusterHauteur(h, 0.1); vues.add(h); }
  for (let i = 0; i < 30; i++) { h = ajusterHauteur(h, -0.1); vues.add(h); }
  for (let i = 0; i < 30; i++) { h = ajusterHauteur(h, 0.1); vues.add(h); }
  return [...vues].sort((a, b) => a - b);
}

describe('hauteur sous plafond', () => {
  it('UTILISATEUR AUTORISÉ INCHANGÉ : les boutons produisent 22 valeurs — toutes admises, quel que soit le chemin de clics', () => {
    const h = hauteursDesBoutons();
    expect(h).toEqual([2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4, 4.1, 4.2, 4.3, 4.4, 4.5]);
    for (const v of h) { expect(hauteurDuFormulaire(v), String(v)).toBe(true); expect(hauteurHorsFormulaire(v), String(v)).toBe(false); }
  });

  it('… y compris après un aller-retour JSON (le navigateur) et un aller-retour texte (la colonne numeric de la base)', () => {
    for (const v of hauteursDesBoutons()) {
      expect(hauteurDuFormulaire(JSON.parse(JSON.stringify({ v })).v)).toBe(true);
      expect(hauteurDuFormulaire(Number(String(v)))).toBe(true);
    }
  });

  it.each([60, 100, 4.6, 4.51, 4.5000001, 2.39, 2.3, 2.45, 2.4000001, 2.5000000000000004, 3.05, 1e9, Infinity])('ACCÈS BLOQUÉ : %s m est refusé', (v) => {
    expect(hauteurDuFormulaire(v)).toBe(false);
    expect(hauteurHorsFormulaire(v)).toBe(true);
  });

  it('absente, nulle, ≤ 0 ou pas un nombre : ni « du formulaire » ni refusée — ignorée comme avant (2,50 m s’applique)', () => {
    for (const v of [undefined, null, 0, -1, -2.5, NaN, '2.5', '60', true, {}]) {
      expect(hauteurDuFormulaire(v), String(v)).toBe(false);
      expect(hauteurHorsFormulaire(v), String(v)).toBe(false);
    }
  });

  it('les bornes sont celles de la configuration du moteur (CLAUDE.md § 4), en dixièmes de mètre', () => {
    expect([HAUTEUR_SOUS_PLAFOND_MIN_M, HAUTEUR_SOUS_PLAFOND_MAX_M, HAUTEUR_SOUS_PLAFOND_PAS_M, HAUTEUR_SOUS_PLAFOND_DEFAUT_M]).toEqual([2.4, 4.5, 0.1, 2.5]);
    expect(hauteurDuFormulaire(HAUTEUR_SOUS_PLAFOND_MIN_M)).toBe(true);
    expect(hauteurDuFormulaire(HAUTEUR_SOUS_PLAFOND_MAX_M)).toBe(true);
    expect(hauteurDuFormulaire(HAUTEUR_SOUS_PLAFOND_DEFAUT_M)).toBe(true);
  });
});

describe('étage', () => {
  it('UTILISATEUR AUTORISÉ INCHANGÉ : tout ce que les boutons − / + produisent est admis — AUCUN maximum (l’écran n’en a pas)', () => {
    let v = '';
    const vus: number[] = [];
    for (let i = 0; i < 80; i++) { v = ajusterEtage(v, 1); vus.push(Number(v)); }
    for (let i = 0; i < 90; i++) { v = ajusterEtage(v, -1); vus.push(Number(v)); }
    expect(Math.min(...vus)).toBe(0);
    expect(Math.max(...vus)).toBe(79);
    for (const e of vus) { expect(etageDuFormulaire(e)).toBe(true); expect(etageHorsFormulaire(e)).toBe(false); }
    expect(etageDuFormulaire(500)).toBe(true); // 🔴 aucune borne ajoutée : c'est une proposition faite à Arno, pas une correction
  });

  it.each([-1, -30, 0.5, 2.5, Infinity, NaN])('ACCÈS BLOQUÉ : %s est refusé', (e) => {
    expect(etageDuFormulaire(e)).toBe(false);
    expect(etageHorsFormulaire(e)).toBe(true);
  });

  it('absent ou nul : pas refusé ici (l’enregistrement l’admet, rejoué au rez-de-chaussée)', () => {
    expect(etageHorsFormulaire(null)).toBe(false);
    expect(etageHorsFormulaire(undefined)).toBe(false);
  });
});

describe('type de bien et époque (imprimés sur le certificat)', () => {
  it('UTILISATEUR AUTORISÉ INCHANGÉ : chaque bouton de l’écran est admis ; absent ou vide aussi', () => {
    for (const t of TYPES_BIEN) expect(typeBienHorsFormulaire(t), t).toBe(false);
    for (const e of EPOQUES) expect(epoqueHorsFormulaire(e), e).toBe(false);
    for (const v of [undefined, null, '']) { expect(typeBienHorsFormulaire(v)).toBe(false); expect(epoqueHorsFormulaire(v)).toBe(false); }
  });
  it('ACCÈS BLOQUÉ : tout autre texte', () => {
    for (const v of ['appartement', 'Villa', ' Maison', 'Maison ', 'x'.repeat(5000), 'https://exemple.org']) expect(typeBienHorsFormulaire(v), v.slice(0, 20)).toBe(true);
    for (const v of ['Après 2000', 'inconnu', '1900']) expect(epoqueHorsFormulaire(v), v).toBe(true);
  });
});

/**
 * 🔴 GARDE DE DÉRIVE — si un jour les boutons de l'écran changent (un pas, une borne, une liste), le serveur refuserait des valeurs que
 * l'écran envoie : ces épreuves échouent d'abord, et disent où regarder.
 */
describe('garde de dérive : la règle du serveur suit les boutons de l’écran', () => {
  const ecran = readFileSync('app/page.tsx', 'utf8');
  it('hauteur : le calcul et les bornes des boutons sont ceux rejoués ici', () => {
    expect(ecran).toContain('const v = Math.round((h + delta) * 10) / 10;');
    expect(ecran).toContain('return Math.min(4.5, Math.max(2.4, v));');
    expect(ecran).toMatch(/ajusterHauteur\(-0\.1\)/);
    expect(ecran).toMatch(/ajusterHauteur\(0\.1\)/);
    expect(ecran).toMatch(/useState(<number>)?\(2\.5\)/); // la valeur de départ
  });
  it('étage : des boutons, un entier, jamais négatif', () => {
    expect(ecran).toContain('setEtage((v) => (v === "" ? "0" : String(Math.max(0, Number(v) + delta))));');
  });
  it('type de bien et époque : des boutons sur les deux listes fermées', () => {
    expect(ecran).toContain('{TYPES_BIEN.map((t) => (');
    expect(ecran).toMatch(/EPOQUES\.map\(/);
  });
  it('le message de refus est une phrase propre (l’écran afficherait le texte d’un refus de l’analyse)', () => {
    expect(MESSAGE_HORS_FORMULAIRE).toMatch(/^Entrées invalides : /);
    expect(MESSAGE_HORS_FORMULAIRE).not.toMatch(/[<>{}]|undefined|null|Error/);
  });
});
