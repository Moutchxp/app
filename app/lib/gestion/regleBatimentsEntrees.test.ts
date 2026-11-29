import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { avertissementApresSaisieDeLAdresse, batimentDe, connusAutresAdresses, nomenclatureEnPlace, referenceDeLAdresse, refusDeLAdresse, type BatimentConnu } from './batimentsCopropriete';

/**
 * 🔴🔴 (Arno, 29/11/2026, 19h14) « vérifie toutes les règles demandées et mets-les en place » — LA règle unique de 28f18072, éprouvée cas par cas, et
 * le garde qui vérifie que CHAQUE entrée qui crée ou nomme un bâtiment / une cage passe par elle (Nouveau bien / Modifier le bien, fiche du bien,
 * fiche copropriété des deux tuiles, serveur à l'enregistrement du bien et de la copropriété). La fenêtre « Modifier un digicode » ne nomme aucun
 * bâtiment (codes et dates des places existantes) ; une annexe n'a pas de champ bâtiment (digicodesBienRepo.ts) : rien à y contrôler.
 * Le cas signalé (Résidence Marceau Normandie, « A » au 53 rue Gaultier) : les autres adresses sont en LETTRES (A, B au 43 avenue Marceau et au 80 rue
 * de Normandie) — même nature, pas de fenêtre : c'est la règle.
 */
const b = (libelle: string, adresseCle: string): BatimentConnu => ({ ...batimentDe(libelle)!, adresseCle });
const MARCEAU = [b('A', '43 avenue marceau'), b('B', '43 avenue marceau'), b('A', '80 rue de normandie'), b('B', '80 rue de normandie')];
const fenetre = (brut: string, connus: readonly BatimentConnu[], adresse: string, enAttente: string[] = []) =>
  avertissementApresSaisieDeLAdresse(brut, connus.filter((x) => x.adresseCle === adresse), nomenclatureEnPlace(connusAutresAdresses(connus, adresse)), enAttente) !== null;

describe('la règle des bâtiments entre les adresses (28f18072), cas par cas', () => {
  it('le cas d’Arno : « A » au 53 rue Gaultier, les autres adresses en lettres → pas de fenêtre ; « 1 » → fenêtre', () => {
    expect(fenetre('A', MARCEAU, '53 rue gaultier')).toBe(false);
    expect(fenetre('1', MARCEAU, '53 rue gaultier')).toBe(true);
  });
  it('1er bâtiment d’une adresse : comparé aux AUTRES adresses ; aucune numérotation ailleurs → pas de fenêtre', () => {
    const chiffres = [b('1', '1 rue x'), b('2', '1 rue x')];
    expect([fenetre('A', chiffres, '9 rue x'), fenetre('10', chiffres, '9 rue x')]).toEqual([true, false]);
    expect([fenetre('A', [], '9 rue x'), fenetre('1', [], '9 rue x')]).toEqual([false, false]);
  });
  it('bâtiments suivants : comparés au 1er de CETTE adresse ; nature différente → fenêtre à CHAQUE fois ; même nature → non', () => {
    const ici = [b('A', '9 rue x')];
    const autres = [b('1', '1 rue x')]; // les autres adresses en chiffres : la règle de l'adresse l'emporte pour les suivants
    expect([fenetre('B', [...ici, ...autres], '9 rue x'), fenetre('1', [...ici, ...autres], '9 rue x'), fenetre('2', [...ici, ...autres], '9 rue x')]).toEqual([false, true, true]);
  });
  it('les bâtiments du formulaire en cours (pas encore enregistrés) comptent ; un 1er confirmé devient la référence de son adresse', () => {
    expect(fenetre('B', MARCEAU, '53 rue gaultier', ['A'])).toBe(false);
    expect(fenetre('2', MARCEAU, '53 rue gaultier', ['A'])).toBe(true);
    expect(fenetre('2', MARCEAU, '53 rue gaultier', ['1'])).toBe(false); // « 1 » confirmé : les suivants le suivent
  });
  it('intitulés libres, majuscules, unicité : inchangés', () => {
    expect(fenetre('Côté cour', MARCEAU, '53 rue gaultier')).toBe(false);
    expect(batimentDe('a')?.libelle).toBe('A');
    expect(fenetre('a', MARCEAU, '43 avenue marceau')).toBe(false); // « A » existe déjà à cette adresse : pas de nouveau bâtiment
  });
  it('au serveur : non confirmé → refusé (le motif de la fenêtre) ; confirmé → accepté', () => {
    const ici: BatimentConnu[] = []; const autres = nomenclatureEnPlace(connusAutresAdresses(MARCEAU, '53 rue gaultier'));
    expect(refusDeLAdresse([{ libelle: '1' }], ici, autres)).toContain('Les autres adresses de cette copropriété utilisent des lettres');
    expect(refusDeLAdresse([{ libelle: '1', confirme: true }], ici, autres)).toBeNull();
    expect(refusDeLAdresse([{ libelle: 'A' }], ici, autres)).toBeNull();
  });
});

describe('chaque entrée qui crée ou nomme un bâtiment passe par cette règle', () => {
  const lire = (f: string) => readFileSync(`${process.cwd()}/${f}`, 'utf8');
  const P = 'app/(admin)/admin/(protected)/';
  it('Nouveau bien / Modifier le bien et la fiche du bien (Gestion) : le champ « Bâtiment / cage » reçoit les autres adresses ; le « + » du bloc digicodes y mène', () => {
    for (const f of [`${P}location/CreationBien.tsx`, `${P}gestion/SectionsLocationFiche.tsx`]) expect(lire(f), f).toContain('<ChoixBatimentCopro autresAdresses={digiBien.autresAdresses}');
    expect(lire(`${P}location/CreationBien.tsx`)).toContain("onPlusBatiment={() => (document.querySelector('[data-cbc-champ]') as HTMLInputElement | null)?.focus()}");
  });
  it('le champ (ChampBatiment) et la fiche copropriété (les deux tuiles : le même composant) jugent par adresse', () => {
    const d = lire(`${P}gestion/DigicodesCopropriete.tsx`);
    expect(d).toContain('avertissementApresSaisieDeLAdresse(x, connus, autresAdresses, [...enAttente, ...ajoutes.map((y) => y.libelle)])');
    expect(d).toContain('avertissementsDeLAdresse(nouveaux.map((b) => b.libelle), ici, nomenclatureEnPlace(connusAutresAdresses(connus, g[0].cle)))');
  });
  it('le serveur : à l’enregistrement du bien et de la copropriété, la même règle ; les confirmations journalisées', () => {
    const bien = lire('app/lib/gestion/digicodesBienRepo.ts');
    expect(bien).toContain('refusDeLAdresse(nouveaux, connusIci, autres)');
    expect(bien).toContain('await journaliserConfirmations(');
    expect(lire('app/lib/gestion/coproprieteEcritureRepo.ts')).toContain('refusDeLAdresse(nouveaux, ici, autres)');
  });
});

/** 🔴 (décision d'Arno, 29/11/2026) la référence des suivants d'une adresse : son 1er bâtiment dans l'ordre de création RÉEL, pas la majorité. */
describe('la référence d’une adresse : le 1er bâtiment, par sa date de création', () => {
  const d = (libelle: string, creeLe: string | null): BatimentConnu => ({ ...batimentDe(libelle)!, adresseCle: '9 rue x', creeLe });
  it('« A » puis « 1 » confirmé, puis « B » → pas de fenêtre ; puis « 2 » → fenêtre (dans le formulaire en cours)', () => {
    const autres = nomenclatureEnPlace(connusAutresAdresses([b('1', '1 rue x')], '9 rue x')); // les autres adresses en chiffres
    expect(avertissementApresSaisieDeLAdresse('B', [], autres, ['A', '1'])).toBeNull();
    expect(avertissementApresSaisieDeLAdresse('2', [], autres, ['A', '1', 'B'])).not.toBeNull();
  });
  it('enregistrés : la date fait foi, même quand la majorité dit l’inverse (A d’abord, puis 1 et 2 confirmés : « B » sans fenêtre, « 3 » avec)', () => {
    const ici = [d('2', '2026-11-20T10:00:00Z'), d('A', '2026-11-18T10:00:00Z'), d('1', '2026-11-19T10:00:00Z')];
    expect(referenceDeLAdresse(ici)).toBe('lettres');
    expect(avertissementApresSaisieDeLAdresse('B', ici, null, [])).toBeNull();
    expect(avertissementApresSaisieDeLAdresse('3', ici, null, [])?.motif).toContain('Le premier bâtiment de cette adresse utilise des lettres');
    expect(refusDeLAdresse([{ libelle: '3' }], ici, null)).toContain('Le premier bâtiment de cette adresse utilise des lettres');
  });
  it('ordre introuvable (une date manque, ou égalité de date entre natures différentes) : la majorité, pour cette adresse seulement', () => {
    expect(referenceDeLAdresse([d('A', '2026-11-18T10:00:00Z'), d('1', null), d('2', '2026-11-19T10:00:00Z')])).toBe('chiffres');
    expect(referenceDeLAdresse([d('A', '2026-01-01T00:00:00Z'), d('1', '2026-01-01T00:00:00Z'), d('2', '2026-01-01T00:00:00Z')])).toBe('chiffres');
    expect(referenceDeLAdresse([d('A', '2026-01-01T00:00:00Z'), d('B', '2026-01-01T00:00:00Z'), d('1', '2026-02-01T00:00:00Z')])).toBe('lettres'); // égalité, même nature : connue
    expect(referenceDeLAdresse([d('Côté cour', null)])).toBeNull();
  });
});
