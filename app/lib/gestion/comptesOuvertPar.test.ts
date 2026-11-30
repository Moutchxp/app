import { describe, it, expect } from 'vitest';
import { tableauBordEvenements, type FaitsEvenement } from './tableauBordEvenements';
import { appliquerFiltres, basculer, choisirOuvreurs, comptesOuvreurs, LIGNE_PAR_DEFAUT, type EtatLigne } from './ligneFiltresEvenements';
import type { CarteEvenement } from './fileRepo';

/**
 * ══ 🔴🔴 (Arno, 30/11/2026, 12h46) « OUVERT PAR » NE PORTE QUE SUR L'ÉTAT CHOISI ══════════════════════════════════════════════════════════════
 * « le filtre affiche 32 événements sélectionnables alors qu'il n'y a que 20 événements en cours […] on ne doit pouvoir sélectionner que 20. »
 * Le cas d'Arno : 32 événements, 20 en cours et 12 clôturés ; Alexandra DA SILVA en a ouvert 31, Arnaud JOREL 1 (en cours). Les ensembles sont
 * ceux du SERVEUR (`tableauBordEvenements`, la même fonction que la production) ; les nombres, ceux de la liste (`appliquerFiltres`).
 */
const ALEXANDRA = { id: 5, prenom: 'Alexandra', nom: 'DA SILVA' };
const ARNAUD = { id: 2, prenom: 'Arnaud', nom: 'JOREL' };
const CEDRIC = { id: 9, prenom: 'Cédric', nom: 'JULLIEN' }; // accès Gestion, aucun événement
const COLLEGUES = [ALEXANDRA, ARNAUD, CEDRIC];

/** 1-20 en cours, 21-32 clôturés ; n° 1 ouvert par Arnaud, les autres par Alexandra ; types et Monga répartis. */
const id = Array.from({ length: 32 }, (_, i) => i + 1);
const enCours = (n: number) => n <= 20;
const type = (n: number) => (n % 3 === 0 ? 'travaux' : n % 3 === 1 ? 'fuite_eau' : null);
const monga = (n: number) => n % 4 === 0;
const ouvreur = (n: number) => (n === 1 ? ARNAUD : ALEXANDRA);
const fait = (n: number): FaitsEvenement => ({
  id: n, ouvreur: { sorte: 'utilisateur', cle: `u${ouvreur(n).id}`, nom: `${ouvreur(n).prenom} ${ouvreur(n).nom}` },
  type: type(n), urgence: null, ouvert: enCours(n), ouvertureLe: '2026-11-01T08:00:00Z', clotureLe: enCours(n) ? null : '2026-11-20T08:00:00Z',
  premierDevisLe: null, acceptationLe: null, interventionLe: null, montantAttenteCents: 0, montantAccepteCents: 0, nbDevisEnAttente: 0,
  nbDevisAcceptes: 0, nbDevisRefuses: 0, nbReouvertures: 0, derniereActiviteLe: '2026-11-25T08:00:00Z', avecMonga: monga(n), avecBien: true,
});
const carte = (n: number): CarteEvenement => ({
  evenementId: n, reference: `GES-2026-${String(n).padStart(6, '0')}`, objet: `Dossier ${n}`, demandeur: null, adresseLibre: null,
  etat: enCours(n) ? 'en_cours' : 'traite', ouvertLe: '2026-11-01T08:00:00Z', dernierEchangeLe: null, nbFils: 1, nbMailsDeplaces: 0, attend: false,
  derniereEtape: null, derniereEtapeMonga: null, mongaMajLe: null, vuLe: null, mongaRefs: [], categorie: type(n), urgence: null,
  nbRecusNonLus: 0, nouveauteLe: null, bien: null, nbBiens: 0,
});
const tb = tableauBordEvenements(id.map(fait), id.map((n) => ({ evenementId: n, du: '2026-11-01T08:00:00Z', au: enCours(n) ? null : '2026-11-20T08:00:00Z' })),
  new Date('2026-11-30T12:00:00Z'), COLLEGUES);
const CARTES = id.map(carte);
const comptes = (e: EtatLigne) => Object.fromEntries(comptesOuvreurs(CARTES, e, tb.idsParFiltre, tb.ouvreurs).map((c) => [c.mot, c.n]));
const total = (e: EtatLigne) => Object.values(comptes(e)).reduce((s: number, n) => s + (n ?? 0), 0);

describe('🔴 les nombres de la fenêtre comptent l’ÉTAT choisi', () => {
  it('avant ce lot : les nombres du serveur mêlaient tout (31 + 1 = 32)', () => {
    expect(Object.fromEntries(tb.ouvreurs.map((o) => [o.mot, o.n]))).toEqual({ 'Alexandra DA SILVA': 31, 'Arnaud JOREL': 1, 'Cédric JULLIEN': 0 });
  });
  it('« En cours » (défaut) : 19 + 1 = 20', () => {
    expect(comptes(LIGNE_PAR_DEFAUT)).toEqual({ 'Alexandra DA SILVA': 19, 'Arnaud JOREL': 1, 'Cédric JULLIEN': 0 });
    expect(total(LIGNE_PAR_DEFAUT)).toBe(20);
  });
  it('« Clôturés » : 12', () => {
    const e = basculer(LIGNE_PAR_DEFAUT, 'clos');
    expect(comptes(e)).toEqual({ 'Alexandra DA SILVA': 12, 'Arnaud JOREL': 0, 'Cédric JULLIEN': 0 });
    expect(total(e)).toBe(12);
  });
  it('« Tous » : 32', () => {
    expect(total(basculer(LIGNE_PAR_DEFAUT, 'tous'))).toBe(32);
  });
  it('la liste des collègues reste complète, 0 compris, dans l’ordre du serveur', () => {
    expect(comptesOuvreurs(CARTES, basculer(LIGNE_PAR_DEFAUT, 'clos'), tb.idsParFiltre, tb.ouvreurs).map((c) => c.mot))
      .toEqual(['Alexandra DA SILVA', 'Arnaud JOREL', 'Cédric JULLIEN']);
  });
  it('ensembles pas encore lus : aucun nombre (jamais un faux)', () => {
    expect(comptesOuvreurs(CARTES, LIGNE_PAR_DEFAUT, null, tb.ouvreurs).every((c) => c.n === null)).toBe(true);
  });
});

describe('🔴 combinés avec les autres filtres : les nombres = ce que la liste afficherait', () => {
  const verifier = (e: EtatLigne) => {
    for (const c of comptesOuvreurs(CARTES, e, tb.idsParFiltre, tb.ouvreurs)) {
      expect(c.n).toBe(appliquerFiltres(CARTES, choisirOuvreurs(e, [c.cle]), tb.idsParFiltre).length);
    }
  };
  it('Type « Travaux », En cours : n° 3, 6, … 18 → 6, tous d’Alexandra', () => {
    const e = basculer(LIGNE_PAR_DEFAUT, 'type:travaux');
    expect(comptes(e)).toEqual({ 'Alexandra DA SILVA': 6, 'Arnaud JOREL': 0, 'Cédric JULLIEN': 0 });
    verifier(e);
  });
  it('Type « Fuite d’eau », En cours : 7 dont celui d’Arnaud', () => {
    const e = basculer(LIGNE_PAR_DEFAUT, 'type:fuite_eau');
    expect(comptes(e)).toEqual({ 'Alexandra DA SILVA': 6, 'Arnaud JOREL': 1, 'Cédric JULLIEN': 0 });
    verifier(e);
  });
  it('Avec Monga, En cours : 5 ; Clôturés : 3 ; Tous : 8', () => {
    const m = basculer(LIGNE_PAR_DEFAUT, 'monga');
    expect(total(m)).toBe(5);
    expect(total(basculer(m, 'clos'))).toBe(3);
    expect(total(basculer(m, 'tous'))).toBe(8);
    verifier(m); verifier(basculer(m, 'clos'));
  });
  it('Type « Travaux » + Sans Monga, Clôturés : n° 21, 27, 30 → 3', () => {
    const e = basculer(basculer(basculer(LIGNE_PAR_DEFAUT, 'type:travaux'), 'sans-monga'), 'clos');
    expect(total(e)).toBe(3);
    verifier(e);
  });
});

describe('🔴 « Ouvert par » appliqué n’affiche jamais un clôturé quand l’état est « En cours »', () => {
  it('Alexandra choisie : 19 cartes, toutes en cours ; Tous : 31', () => {
    const e = choisirOuvreurs(LIGNE_PAR_DEFAUT, ['ouvert:u5']);
    const l = appliquerFiltres(CARTES, e, tb.idsParFiltre);
    expect(l).toHaveLength(19);
    expect(l.every((c) => c.etat !== 'traite' && c.evenementId <= 20)).toBe(true);
    expect(appliquerFiltres(CARTES, basculer(e, 'tous'), tb.idsParFiltre)).toHaveLength(31);
  });
  it('même avant l’arrivée des ensembles, aucun clôturé en « En cours »', () => {
    const l = appliquerFiltres(CARTES, choisirOuvreurs(LIGNE_PAR_DEFAUT, ['ouvert:u5']), null);
    expect(l.every((c) => c.etat !== 'traite')).toBe(true);
  });
});
