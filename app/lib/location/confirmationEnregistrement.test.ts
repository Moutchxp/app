import { describe, expect, it } from 'vitest';
import {
  ACTIONS_SANS_ANNONCE, annonceDeLaReponse, coupureRepriseParLEcran, ENTETES_CONFIRMATION_REPRISE, libelleAction, requeteAConfirmer, VALEUR_CONFIRMATION_REPRISE,
} from './confirmationEnregistrement';

/**
 * 🔴 Arno (21/10/2026) — TUILE LOCATION : chaque enregistrement se confirme (succès vert / erreur rouge, jamais de silence).
 * Ce que l'hôte annonce, requête par requête. PUR.
 */
const POST = (corps: unknown) => JSON.stringify(corps);

describe('🔴 quelles requêtes se confirment', () => {
  it('les ÉCRITURES vers la Location et la fiche commune ; jamais une lecture, une autre route, ni un écran qui confirme lui-même', () => {
    expect(requeteAConfirmer('/api/admin/location', 'POST', POST({ action: 'modifier-bien', id: 3 }), null)).toEqual({ action: 'modifier-bien', corps: { action: 'modifier-bien', id: 3 } });
    expect(requeteAConfirmer('http://h/api/admin/gestion/annuaire/location', 'POST', POST({ action: 'conditions-entree' }), null)?.action).toBe('conditions-entree');
    expect(requeteAConfirmer('/api/admin/gestion/annuaire', 'POST', POST({ action: 'modifier' }), null)?.action).toBe('modifier');
    expect(requeteAConfirmer('/api/admin/location/parametres', 'POST', POST({ action: 'destinataires' }), null)?.action).toBe('destinataires');
    expect(requeteAConfirmer('/api/admin/location/honoraires', 'POST', POST({ action: 'tva' }), null)?.action).toBe('tva');
    expect(requeteAConfirmer('/api/admin/location?lot=3', 'GET', undefined, null)).toBeNull();
    expect(requeteAConfirmer('/api/admin/location/nouvelle-location', 'POST', POST({ bailId: 1 }), null)).toBeNull();   // sa propre fenêtre
    expect(requeteAConfirmer('/api/admin/gestion/taches', 'POST', POST({ action: 'creer' }), null)).toBeNull();
    for (const a of ACTIONS_SANS_ANNONCE) expect(requeteAConfirmer('/api/admin/location', 'POST', POST({ action: a }), null)).toBeNull();
    expect(requeteAConfirmer('/api/admin/location', 'POST', POST({ action: 'modifier-bien' }), new Headers({ 'x-svav-confirmation': 'propre' }))).toBeNull();
  });

  // 🔴🔴 (Arno, 17/12/2026) un écran qui REPREND lui-même une coupure (une clé par clic, même clé à chaque tentative) le dit à l'hôte : il garde ses fenêtres
  // de succès et de refus, et se tait sur la coupure — la ligne « Envoi en attente — il partira automatiquement » la dit déjà
  it('« reprise » : la requête se confirme (succès, refus), marquée reprise ; l’hôte se tait seulement sur une COUPURE (fetch jeté, 502 / 503 / 504 sans notre JSON)', () => {
    const r = requeteAConfirmer('/api/admin/location/complement', 'POST', POST({ action: 'relancer', demandeId: 1, cleIdempotence: 'complement-relancer-k-1' }), new Headers(ENTETES_CONFIRMATION_REPRISE));
    expect(r).toEqual({ action: 'complement:relancer', corps: { action: 'relancer', demandeId: 1, cleIdempotence: 'complement-relancer-k-1' }, reprise: true });
    expect(ENTETES_CONFIRMATION_REPRISE).toEqual({ 'Content-Type': 'application/json', 'x-svav-confirmation': VALEUR_CONFIRMATION_REPRISE });
    expect(coupureRepriseParLEcran(r, null, null)).toBe(true);                                // fetch jeté
    expect(coupureRepriseParLEcran(r, 503, null)).toBe(true);                                 // page d'un frontal pendant un redémarrage
    expect(coupureRepriseParLEcran(r, 502, '<html>Bad Gateway</html>')).toBe(true);
    expect(coupureRepriseParLEcran(r, 503, { erreur: 'mise en file impossible' })).toBe(false); // NOTRE 503 : une réponse, annoncée
    expect(coupureRepriseParLEcran(r, 200, { etat: 'ok' })).toBe(false);
    expect(coupureRepriseParLEcran(r, 409, { etat: 'refus', motif: 'x' })).toBe(false);
    // sans « reprise » : rien ne change — une coupure s'annonce comme avant
    const sans = requeteAConfirmer('/api/admin/location/complement', 'POST', POST({ action: 'relancer', demandeId: 1 }), null);
    expect(sans).toEqual({ action: 'complement:relancer', corps: { action: 'relancer', demandeId: 1 } });
    expect(coupureRepriseParLEcran(sans, null, null)).toBe(false);
    expect(coupureRepriseParLEcran(null, null, null)).toBe(false);
  });
});

describe('🔴 ce qui s’annonce', () => {
  const ok = (action: string, corps: Record<string, unknown> = {}, json: unknown = { etat: 'ok' }) => annonceDeLaReponse({ action, corps: { action, ...corps }, statut: 200, json, fiche: 'DUPONT Paul' });

  it('le SUCCÈS : le titre de l’action, la fiche ; les remarques non bloquantes (mail, Drive)', () => {
    expect(ok('conditions-entree')).toEqual({ sorte: 'succes', titre: 'Conditions d’entrée enregistrées', lignes: [['Fiche', 'DUPONT Paul']], notes: [] });
    expect(ok('detacher-annexe', { detacher: true })).toMatchObject({ titre: 'Annexe détachée' });
    expect(ok('detacher-annexe', { detacher: false })).toMatchObject({ titre: 'Annexe rattachée à son bien' });
    expect(ok('sortir', { sujet: 'bien' })).toMatchObject({ titre: 'Bien sorti du portefeuille' });
    expect(ok('dossier-drive-bien', { geste: 'deplacer' })).toMatchObject({ titre: 'Dossier Drive déplacé' });
    expect(ok('reactiver', {}, { etat: 'ok', mail: { envoye: false, ignore: false, motif: 'aucun destinataire' } }))
      .toMatchObject({ notes: ['Enregistré, mais le mail de confirmation n’est pas parti : aucun destinataire.'] });
    expect(ok('statut-bien', {}, { etat: 'ok', drive: { ok: false, motif: 'RECETTE' } })).toMatchObject({ notes: ['Enregistré, mais le dossier Drive n’a pas été fait : RECETTE.'] });
    expect(ok('action-inconnue')).toMatchObject({ titre: 'Modification enregistrée' });
    expect(annonceDeLaReponse({ action: 'modifier', corps: {}, statut: 200, json: null, fiche: null })).toMatchObject({ sorte: 'succes', lignes: [] });
  });

  it('l’ÉCHEC : quoi, pourquoi, quoi faire, en français simple ; la saisie est conservée', () => {
    const r = annonceDeLaReponse({ action: 'complements-bien', corps: {}, statut: 200, json: { etat: 'refus', motif: 'La date du DPE est invalide.' }, fiche: null });
    expect(r).toEqual({ sorte: 'erreur', titre: 'Les informations du bien n’ont pas été enregistrées', echec: {
      quoi: 'Les informations du bien n’ont pas été enregistrées.', pourquoi: 'La date du DPE est invalide.',
      faire: 'Corrigez ce point, puis cliquez à nouveau sur le bouton.', conserve: 'Rien n’a été enregistré. Votre saisie est conservée : vous pouvez réessayer.' } });
    expect(annonceDeLaReponse({ action: 'modifier', corps: {}, statut: 403, json: { erreur: 'ACCES_REVOQUE' }, fiche: null })).toMatchObject({ echec: { pourquoi: 'Votre compte n’a pas le droit « Location », ou votre session a expiré.' } });
    expect(annonceDeLaReponse({ action: 'modifier', corps: {}, statut: 200, json: { etat: 'sans_schema' }, fiche: null })).toMatchObject({ echec: { faire: expect.stringContaining('mise à jour de la base') } });
    expect(annonceDeLaReponse({ action: 'modifier', corps: {}, statut: null, json: null, fiche: null })).toMatchObject({ echec: { pourquoi: 'Le serveur n’a pas répondu ou a rencontré une erreur technique.' } });
    expect(annonceDeLaReponse({ action: 'modifier', corps: {}, statut: 200, json: { etat: 'inconnu' }, fiche: null })).toMatchObject({ echec: { pourquoi: 'Cette fiche n’existe plus.' } });
    // L'échec d'un changement de statut se lit DANS sa fenêtre de confirmation (on y corrige) : pas de seconde modale.
    expect(annonceDeLaReponse({ action: 'statut-bien', corps: {}, statut: 200, json: { etat: 'refus', motif: 'x' }, fiche: null })).toBeNull();
  });

  it('chaque action recensée a ses mots (succès et échec)', () => {
    const actions = ['modifier', 'ordonner', 'archiver', 'restaurer', 'supprimer', 'separer', 'creer', 'ajouter-proprietaire', 'remplacer-proprietaire', 'ajouter-occupant',
      'depart', 'numero-mandat', 'en-gestion', 'modifier-bien', 'complements-bien', 'ajouter-annexe', 'rattacher-annexe', 'creer-locataire', 'ajouter-contact-syndic',
      'reactiver', 'sortir-biens', 'sortie-locataires', 'corriger-sortie-locataires', 'annuler-sortie-locataires', 'enregistrer-preavis', 'corriger-preavis',
      'annuler-preavis', 'corriger-preavis-groupe', 'annuler-preavis-groupe', 'planifier-edls', 'deplacer-edls', 'reattribuer-edls', 'etat-des-lieux', 'conditions-location', 'conditions-entree', 'creer-dossier-bail',
      'statut-bien', 'reglages', 'bareme', 'corriger-bareme', 'tva', 'destinataires', 'detacher-annexe', 'sortir', 'dossier-drive-bien'];
    for (const a of actions) {
      const l = libelleAction(a, {});
      expect(l.succes, a).not.toBe('Modification enregistrée');
      expect(l.echec, a).toMatch(/n’a pas|n’ont pas/);
    }
  });
});

describe('🔴 Arno (06/11/2026) — une LECTURE ne déclenche JAMAIS « Modification enregistrée » (défaut constaté en production)', () => {
  it('l’aperçu des mails du préavis (route Location ET fiche commune) : aucune annonce', () => {
    const corps = POST({ action: 'apercu-preavis', occupationIds: [214], recuLe: '2026-11-06', choix: { mode: 'date_manuelle', dateMax: '2026-12-10' } });
    expect(requeteAConfirmer('/api/admin/location', 'POST', corps, null)).toBeNull();
    expect(requeteAConfirmer('/api/admin/gestion/annuaire/location', 'POST', corps, null)).toBeNull();
  });
  it('toute simulation (`simuler: true`, ex. l’origine du propriétaire) : aucune annonce ; la même action SANS simuler s’annonce', () => {
    expect(requeteAConfirmer('/api/admin/gestion/annuaire', 'POST', POST({ action: 'origine-proprietaire', id: 4, simuler: true }), null)).toBeNull();
    expect(requeteAConfirmer('/api/admin/location/suivi', 'POST', POST({ action: 'origine-activite', id: 4, simuler: true }), null)).toBeNull();
    expect(requeteAConfirmer('/api/admin/gestion/annuaire', 'POST', POST({ action: 'origine-proprietaire', id: 4 }), null)).not.toBeNull();
  });
  it('GARDE : chaque action « apercu-… » des routes confirmées est une lecture (une nouvelle ne pourra plus s’annoncer en succès)', async () => {
    const { readFileSync, readdirSync, statSync } = await import('node:fs');
    const { join } = await import('node:path');
    const racines = ['app/(admin)/api/admin/location', 'app/(admin)/api/admin/gestion/annuaire'];
    const fichiers: string[] = [];
    const parcourir = (d: string): void => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) parcourir(p); else if (n === 'route.ts') fichiers.push(p); } };
    racines.forEach(parcourir);
    const apercus = new Set(fichiers.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/case '(apercu[a-z-]*)'/g)].map((m) => m[1])));
    expect([...apercus].sort()).toEqual(['apercu-compte-rendu-previsite', 'apercu-edls', 'apercu-lots', 'apercu-preavis', 'apercu-previsite', 'apercu-refus-previsite', 'apercu-sortie',
      // 🔴 Arno (11/11/2026, lot 4) — « Valider l'état des lieux de sortie » : l'aperçu est une lecture.
      'apercu-validation-sortie']);
    for (const a of apercus) expect(requeteAConfirmer('/api/admin/location', 'POST', POST({ action: a }), null)).toBeNull();
    // Les routes de la tuile qui SIMULENT : le mot `simuler` est lu → ces requêtes ne s'annoncent pas.
    const simulent = fichiers.filter((f) => readFileSync(f, 'utf8').includes('simuler'));
    expect(simulent.length).toBeGreaterThan(0);
    expect(ACTIONS_SANS_ANNONCE.has('apercu-preavis')).toBe(true);
  });
});
