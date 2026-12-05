import { describe, expect, it } from 'vitest';
import { aRecuUneReponse, arretManuel, statutRelances, toutValideParBouton, type EtatRelances } from './statutsSuivi';

/** 🔴🔴 Arno (05/12/2026) — les statuts du suivi, calculés côté serveur : relances (vert / rouge + raison), « Tout validé » (bouton / lignes), réponse reçue. */
const BASE: EtatRelances = { statut: 'en_attente', relancesActives: true, prochaineRelanceLe: '2026-12-07T09:30:00Z', relancesFaites: 1, relancesMax: 5, motifArret: null };

describe('le statut des relances de chaque ligne', () => {
  it('« Relances activées » : actives ET une relance automatique à venir ; la bulle dit la date (heure de Paris) et le rang', () => {
    expect(statutRelances(BASE)).toEqual({ actives: true, bulle: 'Prochaine relance le 07/12/2026 à 10:30 (2 sur 5)' });
    expect(statutRelances({ ...BASE, relancesMax: null }).bulle).toBe('Prochaine relance le 07/12/2026 à 10:30 (2, sans limite)');
    expect(statutRelances({ ...BASE, statut: 'retour_partiel' }).actives).toBe(true); // relancée après « Continuer à demander »
  });
  it('« Relances arrêtées », avec SA raison, dans chaque autre cas', () => {
    const r = (x: Partial<EtatRelances>, arret: Parameters<typeof statutRelances>[1] = null) => statutRelances({ ...BASE, ...x }, arret);
    expect(r({ relancesActives: false, prochaineRelanceLe: null }, { par: 'Arnaud Jorel', le: '2026-12-05T15:00:00Z' }))
      .toEqual({ actives: false, bulle: 'Relances arrêtées par Arnaud Jorel le 05/12/2026' });
    expect(r({ relancesFaites: 5, relancesActives: false, prochaineRelanceLe: null })).toEqual({ actives: false, bulle: 'Nombre maximum atteint (5 sur 5)' });
    expect(r({ relancesFaites: 5 }).actives).toBe(false); // le maximum atteint, même si une date traîne : aucune relance ne partira
    expect(r({ statut: 'classee', relancesActives: false, prochaineRelanceLe: null }).bulle).toBe('Demande classée');
    expect(r({ statut: 'arretee', motifArret: 'refus_relances', relancesActives: false, prochaineRelanceLe: null }).bulle).toBe('Le propriétaire a refusé les rappels');
    expect(r({ statut: 'arretee', motifArret: 'mail_en_erreur', relancesActives: false, prochaineRelanceLe: null }).bulle).toBe('Mail en erreur : les relances sont arrêtées');
    expect(r({ statut: 'completee', relancesActives: false, prochaineRelanceLe: null }).bulle).toBe('Demande complétée : plus rien à demander');
    expect(r({ statut: 'retour_partiel', relancesActives: false, prochaineRelanceLe: null }).bulle).toBe('Relances suspendues : le propriétaire a répondu (la suite se décide dans le suivi)');
    expect(r({ prochaineRelanceLe: null }).actives).toBe(false); // actives mais rien de programmé : pas « activées »
  });
  it('l’arrêt manuel : le dernier « arrêter », sauf s’il a été suivi d’une reprise', () => {
    const e = (evenement: string, le: string) => ({ evenement, le, auteur: 'Arnaud Jorel', detail: null });
    expect(arretManuel([e('arreter', '2026-12-05T15:00:00Z'), e('relance', '2026-12-04T09:00:00Z')])).toEqual({ par: 'Arnaud Jorel', le: '2026-12-05T15:00:00Z' });
    expect(arretManuel([e('reprendre', '2026-12-05T16:00:00Z'), e('arreter', '2026-12-05T15:00:00Z')])).toBeNull();
    expect(arretManuel([e('continuer', '2026-12-05T16:00:00Z'), e('arreter', '2026-12-05T15:00:00Z')])).toBeNull();
  });
});

describe('« Tout validé » et la réponse du propriétaire', () => {
  it('par le BOUTON (une validation « tout ») : vert plein ; ligne par ligne : contour', () => {
    const v = (tout: boolean) => ({ evenement: 'valider', le: '2026-12-05T15:00:00Z', auteur: null, detail: { cles: ['etage'], tout } });
    expect(toutValideParBouton([v(false), v(false)])).toBe(false);
    expect(toutValideParBouton([v(false), v(true)])).toBe(true);
    expect(toutValideParBouton([{ evenement: 'valider', le: '', auteur: null, detail: { cles: ['etage'] } }])).toBe(false); // avant la marque : ligne par ligne
  });
  it('a répondu : retour partiel, une valeur reçue ou proposée, ou une réponse traitée ; sinon non', () => {
    const d = (x: Partial<Parameters<typeof aRecuUneReponse>[0]>) => aRecuUneReponse({ statut: 'en_attente', champs: [{ etat: 'demande', origine: null }], historique: [], ...x });
    expect(d({})).toBe(false);
    expect(d({ statut: 'retour_partiel' })).toBe(true);
    expect(d({ champs: [{ etat: 'propose', origine: null }] })).toBe(true);
    expect(d({ champs: [{ etat: 'recu', origine: 'proprietaire' }] })).toBe(true);
    expect(d({ champs: [{ etat: 'rempli_agence', origine: 'agence' }] })).toBe(false);
    expect(d({ historique: [{ evenement: 'reponse', resultat: 'completee' }] })).toBe(true);
  });
});
