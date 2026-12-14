import { describe, expect, it } from 'vitest';
import { aRecuUneReponse, arretManuel, statutRelances, toutValideParBouton, type EtatRelances } from './statutsSuivi';

/** 🔴🔴 Arno (05/12/2026) — les statuts du suivi, calculés côté serveur : relances (vert / rouge + raison), « Tout validé » (bouton / lignes), réponse reçue. */
const BASE: EtatRelances = { statut: 'en_attente', relancesActives: true, prochaineRelanceLe: '2026-12-07T09:30:00Z', relancesFaites: 1, relancesMax: 5, motifArret: null };

describe('🔴🔴 l’état des relances de chaque ligne : UN SEUL à la fois (Arno, 14/12/2026)', () => {
  const r = (x: Partial<EtatRelances>, arret: Parameters<typeof statutRelances>[1] = null) => statutRelances({ ...BASE, ...x }, arret);
  it('« Relances actives » (vert) : une relance automatique RÉELLEMENT programmée ; la bulle dit sa date (heure de Paris) et son rang', () => {
    expect(statutRelances(BASE)).toEqual({ actives: true, etat: 'actives', mot: 'Relances actives', prochaine: BASE.prochaineRelanceLe, maxAtteint: false,
      bulle: 'Prochaine relance le 07/12/2026 à 10:30 (2 sur 5)' });
    expect(r({ relancesMax: null }).bulle).toBe('Prochaine relance le 07/12/2026 à 10:30 (2, sans limite)');
    expect(r({ statut: 'retour_partiel' }).etat).toBe('actives'); // relancée après « Redemander »
  });
  it('🔴 le cas d’Arno (_TEST CLAVIERS) : « Reprendre » sur 5 relances déjà envoyées sur 5 — interrupteur et date en base, mais rien ne partira → « Relances terminées »', () => {
    const arno = r({ relancesFaites: 5, relancesActives: true, prochaineRelanceLe: '2026-12-16T10:39:31Z' });
    expect(arno).toEqual({ actives: false, etat: 'terminees', mot: 'Relances terminées', prochaine: null, maxAtteint: true,
      bulle: 'Nombre maximum atteint : 5 relances sur 5 déjà envoyées, plus aucune ne partira' });
    // la 5e relance partie (l'envoi coupe l'interrupteur) : le même état
    expect(r({ relancesFaites: 5, relancesActives: false, prochaineRelanceLe: null }).etat).toBe('terminees');
    // puis un NOUVEAU CYCLE (compteur à zéro, une vraie date) : « Relances actives », avec cette date
    expect(r({ relancesFaites: 0, relancesActives: true, prochaineRelanceLe: '2026-12-16T10:45:00Z' })).toMatchObject({ etat: 'actives', mot: 'Relances actives',
      prochaine: '2026-12-16T10:45:00Z', bulle: 'Prochaine relance le 16/12/2026 à 11:45 (1 sur 5)' });
  });
  it('« Relances arrêtées » (rouge) : par un collaborateur — et les autres arrêts (classée, mail en erreur, réponse partielle reçue)', () => {
    expect(r({ relancesActives: false, prochaineRelanceLe: null }, { par: 'Arnaud Jorel', le: '2026-12-05T15:00:00Z' }))
      .toEqual({ actives: false, etat: 'arretees', mot: 'Relances arrêtées', prochaine: null, maxAtteint: false, bulle: 'Relances arrêtées par Arnaud Jorel le 05/12/2026' });
    expect(r({ statut: 'classee', relancesActives: false, prochaineRelanceLe: null })).toMatchObject({ etat: 'arretees', bulle: 'Demande classée' });
    expect(r({ statut: 'arretee', motifArret: 'mail_en_erreur', relancesActives: false, prochaineRelanceLe: null })).toMatchObject({ etat: 'arretees', bulle: 'Mail en erreur : les relances sont arrêtées' });
    expect(r({ statut: 'retour_partiel', relancesActives: false, prochaineRelanceLe: null }))
      .toMatchObject({ etat: 'arretees', bulle: 'Relances suspendues : le propriétaire a répondu (la suite se décide dans le suivi)' });
    // actives mais rien de programmé : jamais « actives »
    expect(r({ prochaineRelanceLe: null })).toMatchObject({ etat: 'arretees', bulle: 'Aucune relance programmée' });
  });
  it('« Relances terminées » (gris) : plus rien ne partira — le maximum atteint, ou le retour complet', () => {
    expect(r({ statut: 'completee', relancesActives: false, prochaineRelanceLe: null })).toMatchObject({ etat: 'terminees', mot: 'Relances terminées',
      bulle: 'Retour complet : plus rien à demander' });
    // le maximum atteint l'emporte sur un arrêt manuel d'avant (rien ne partirait de toute façon)
    expect(r({ relancesFaites: 5, relancesActives: false, prochaineRelanceLe: null }, { par: 'Arnaud Jorel', le: '2026-12-05T15:00:00Z' }).etat).toBe('terminees');
  });
  it('« Annulées par le propriétaire » : son arrêt confirmé (comportement inchangé), même si une date traîne', () => {
    expect(r({ statut: 'arretee', motifArret: 'refus_relances', relancesActives: false, prochaineRelanceLe: null, rappelsRefusesLe: '2026-12-05T17:26:27Z' }))
      .toMatchObject({ etat: 'annulees', mot: 'Annulées par le propriétaire', bulle: 'Annulées par le propriétaire le 05/12/2026' });
    expect(r({ rappelsRefusesLe: '2026-12-05T17:26:27Z' }).etat).toBe('annulees');
    expect(r({ statut: 'arretee', motifArret: 'refus_relances', relancesActives: false, prochaineRelanceLe: null }).mot).toBe('Annulées par le propriétaire');
  });
  it('🔴 AUCUNE combinaison contradictoire : « actives » seulement avec une relance réellement programmée — le filtre exact de la passe des relances', () => {
    const statuts = ['en_attente', 'retour_partiel', 'completee', 'arretee', 'classee'];
    let vus = 0;
    for (const statut of statuts) for (const relancesActives of [true, false]) for (const prochaineRelanceLe of [null, '2026-12-16T10:39:31Z'])
      for (const relancesFaites of [0, 4, 5, 6]) for (const relancesMax of [5, null]) for (const rappelsRefusesLe of [null, '2026-12-05T17:26:27Z']) {
        const e = r({ statut, relancesActives, prochaineRelanceLe, relancesFaites, relancesMax, rappelsRefusesLe });
        const programmee = relancesActives && (statut === 'en_attente' || statut === 'retour_partiel') && prochaineRelanceLe !== null
          && (relancesMax === null || relancesFaites < relancesMax) && rappelsRefusesLe === null;
        expect(e.etat === 'actives', JSON.stringify({ statut, relancesActives, prochaineRelanceLe, relancesFaites, relancesMax, rappelsRefusesLe })).toBe(programmee);
        expect(e.actives).toBe(e.etat === 'actives');
        expect(e.prochaine).toBe(programmee ? prochaineRelanceLe : null);
        expect(e.mot).toBe({ actives: 'Relances actives', arretees: 'Relances arrêtées', terminees: 'Relances terminées', annulees: 'Annulées par le propriétaire' }[e.etat]);
        vus++;
      }
    expect(vus).toBe(5 * 2 * 2 * 4 * 2 * 2);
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
