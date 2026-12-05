// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SuiviComplements } from './SuiviComplements';

/** 🔴🔴 Arno (05/12/2026) — le suivi « Compléments propriétaires » : compteurs, recherche, ligne dépliée (champs, historique), gestes. */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const demande = (id: number, statut: string, extra: Record<string, unknown> = {}) => ({ id, statut, motifArret: null, classementMotif: null, lotId: 9, proprietaireId: 1,
  proprietaire: `Paul DUPONT ${id}`, email: `p${id}@exemple.test`, adresse: '3 rue du Port, 92400 COURBEVOIE', creeLe: '2026-12-05T10:00:00Z', creePar: 'collegue', dernierMailLe: null,
  relancesFaites: 1, relancesMax: 5, rythmeJours: 2, relancesActives: true, prochaineRelanceLe: '2026-12-07T10:00:00Z', champsDemandes: ['surfaceM2'],
  champs: [
    { cle: 'surfaceM2', libelle: 'Surface (m²)', etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null, valeur: null, prisEnCompte: false, prisLe: null, prisPar: null },
    { cle: 'copropriete', libelle: 'Le bien est-il en copropriété ?', etat: 'propose', origine: null, rempli_le: '2026-12-05T11:00:00Z', rempli_par: null, propose: 'Oui', valeur: 'Non', prisEnCompte: false, prisLe: null, prisPar: null },
    { cle: 'idFiscal', libelle: 'Identifiant fiscal du bien', etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-05T11:00:00Z', rempli_par: 'Propriétaire', propose: '123456789012', valeur: '123456789012', prisEnCompte: false, prisLe: null, prisPar: null },
    { cle: 'dpeClasse', libelle: 'DPE : classe énergie', etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-04T11:00:00Z', rempli_par: 'Propriétaire', propose: 'C', valeur: 'C', prisEnCompte: true, prisLe: '2026-12-05T12:00:00Z', prisPar: 'collegue' },
    { cle: 'chauffage', libelle: 'Chauffage', etat: 'rempli_agence', origine: 'agence', rempli_le: '2026-12-05T11:00:00Z', rempli_par: 'collegue', propose: null, valeur: 'Collectif', prisEnCompte: false, prisLe: null, prisPar: null },
    { cle: 'prenom', libelle: 'Prénom', etat: 'refuse', origine: null, rempli_le: '2026-12-05T11:00:00Z', rempli_par: null, propose: 'Jean', valeur: 'Paul', prisEnCompte: false, prisLe: null, prisPar: null }],
  historique: [{ le: '2026-12-05T10:00:00Z', evenement: 'creation', resultat: 'ok', auteur: 'collegue', ip: null, detail: null }],
  commentaires: [{ auteur: 'proprietaire', texte: '— Ajouté par l’agence — le box est au sous-sol', recuLe: '2026-12-05T11:00:00Z' }], ...extra });
let container: HTMLDivElement; let root: Root; let posts: Record<string, unknown>[]; let gets: string[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); posts = []; gets = [];
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
    gets.push(String(url));
    return ok({ disponible: true, compteurs: { total: 3, en_attente: 1, retour_partiel: 1, completee: 1, arretee: 0, classee: 0, a_valider: 3, a_traiter: 3 },
      demandes: [demande(1, 'en_attente'), demande(2, 'retour_partiel'), demande(3, 'completee')] });
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const clic = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const $ = (s: string) => container.querySelector(s) as HTMLElement;

describe('le suivi « Compléments propriétaires »', () => {
  it('🔴 (Arno, 05/12/2026) des BANDES de catégorie (ordre, teinte, nombre, flèche) ; le total sous le titre ; badges sur la bande et la ligne ; recherche → dépliées', async () => {
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 5, en_attente: 1, retour_partiel: 1, completee: 1, arretee: 1, classee: 1, a_valider: 3, a_traiter: 3 },
        demandes: [demande(1, 'en_attente'), demande(2, 'retour_partiel'), demande(3, 'completee'),
          demande(4, 'arretee', { motifArret: 'stoppee', classementMotif: 'Envoi d’essai vers une adresse erronée', champs: [] }),
          demande(5, 'classee', { classementMotif: 'Vendu', champs: [] })] });
    }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    expect($('[data-cpls-compteur="total"]').textContent).toBe('Sollicités au total : 5');
    // plus de rangée de pastilles-filtres : quatre bandes, de haut en bas, chacune son nombre de lignes et sa teinte
    const bandes = [...container.querySelectorAll('[data-cpls-categorie]')] as HTMLElement[];
    expect(bandes.map((b) => [b.dataset.cplsCategorie, b.querySelector('summary')?.firstChild?.textContent?.trim(), b.querySelector('[data-vgp-compteur]')?.textContent]))
      .toEqual([['en_attente', 'En attente', '1'], ['retour_partiel', 'Retour partiel', '1'], ['completee', 'Demande complétée', '1'], ['classees', 'Classées définitivement', '2']]);
    expect(bandes.map((b) => [...b.classList].find((c) => c.startsWith('vgp-teinte--')))).toEqual(['vgp-teinte--preparer', 'vgp-teinte--urgence', 'vgp-teinte--attente', 'vgp-teinte--faites']);
    // repliées par défaut ; une flèche (summary) déplie
    expect(bandes.every((b) => !(b.querySelector('details') as HTMLDetailsElement).open)).toBe(true);
    // « Valeurs proposées à valider » et « Pris en compte en attente » : sur la bande ET sur la ligne (l'information ne disparaît pas)
    expect([...bandes[0]!.querySelectorAll('[data-cpls-badge]')].map((x) => x.textContent)).toEqual(['Valeurs proposées à valider · 1', 'Pris en compte en attente · 1']);
    expect([...container.querySelectorAll('[data-cpls-demande="1"] [data-cpls-badge-ligne]')].map((x) => (x as HTMLElement).dataset.cplsBadgeLigne)).toEqual(['a_valider', 'pris_en_compte']);
    // « Classées définitivement » : arrêtées et classées à la main, le MOTIF sur chaque ligne
    expect([...bandes[3]!.querySelectorAll('[data-cpls-motif]')].map((x) => x.textContent))
      .toEqual(['Arrêtée — Envoi d’essai vers une adresse erronée', 'Classée manuellement — Vendu']);
    // la recherche : envoyée au serveur ; les catégories qui contiennent un résultat se déplient d'elles-mêmes
    await act(async () => { const i = $('[data-cpls-recherche]') as HTMLInputElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(i, 'DUPONT'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); }); await calmer();
    expect(gets.at(-1)).toContain('suivi=1&q=DUPONT');
    expect(([...container.querySelectorAll('[data-cpls-categorie] details')] as HTMLDetailsElement[]).map((d) => d.open)).toEqual([true, true, true, true]);
  });
  it('ligne dépliée : synthèse par nature (4 cartes), états distincts, rouge jusqu’au « Pris en compte », saisie sur place, barre d’actions, commentaire du propriétaire', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    await clic($('[data-cpls-demande="1"] [data-vgp-deplier]'));
    // les natures (cartes) dans l'ordre, chacune avec ses rubriques
    expect([...container.querySelectorAll('[data-cpls-detail="1"] [data-cpls-nature]')].map((n) => (n as HTMLElement).dataset.cplsNature))
      .toEqual(['coordonnees', 'bien', 'copropriete', 'caracteristiques']);
    const etat = (cle: string) => ($(`[data-cpls-champ="${cle}"]`) as HTMLElement).dataset.cplsEtatAffiche;
    expect(['surfaceM2', 'copropriete', 'idFiscal', 'dpeClasse', 'chauffage', 'prenom'].map(etat)).toEqual(['demande', 'propose', 'recu_nouveau', 'recu_pris', 'agence', 'refuse']);
    expect($('[data-cpls-champ="idFiscal"] [data-cpls-etat]').textContent).toBe('✉ Reçu du propriétaire');
    expect($('[data-cpls-champ="idFiscal"] [data-cpls-valeur-proprio]').textContent).toContain('Fourni par le propriétaire le 05/12/2026');
    expect($('[data-cpls-champ="dpeClasse"] [data-cpls-valeur-pris]').textContent).toBe('C Propriétaire');
    expect($('[data-cpls-champ="dpeClasse"] [data-cpls-valeur-proprio]')).toBeNull();
    expect($('[data-cpls-champ="chauffage"] [data-cpls-etat]').textContent).toBe('✓ Complété par l’agence');
    expect($('[data-cpls-champ="prenom"] .cpls-barre-texte').textContent).toBe('Jean');
    // « Pris en compte » (une valeur) et « Tout prendre en compte »
    await clic($('[data-cpls-pris="idFiscal"]'));
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'pris-en-compte', cle: 'idFiscal' });
    await clic($('[data-cpls-tout-pris]'));
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'pris-en-compte' });
    // accepter une proposition
    await clic($('[data-cpls-accepter="copropriete"]'));
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'accepter', cle: 'copropriete' });
    // la saisie par l'agence : fermée par défaut, ouverte sur place, Enregistrer / Annuler
    expect($('[data-cpls-saisie="surfaceM2"]')).toBeNull();
    await clic($('[data-cpls-ouvrir-completer="surfaceM2"]'));
    await act(async () => { const i = $('[data-cpls-saisie="surfaceM2"] input') as HTMLInputElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(i, '12'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await clic($('[data-cpls-completer="surfaceM2"]'));
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'completer', cle: 'surfaceM2', valeurs: { surfaceM2: '12' } });
    // la barre d'actions : rien n'a disparu (relancer, rubriques, rythme, historique, arrêter, classer)
    expect([...$('[data-cpls-barre]').querySelectorAll('button')].map((b) => b.textContent)).toEqual(expect.arrayContaining(['Relancer maintenant', 'Rubriques demandées', 'Rythme',
      'Historique', 'Arrêter les relances', 'Classer manuellement']));
    await clic($('[data-cpls-ouvrir-historique]'));
    expect($('[data-cpls-historique]').textContent).toContain('Demande créée');
    await clic($('[data-cpls-relancer]'));
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'relancer' });
    // 🔴 le commentaire du propriétaire : encadré distinct, badge posé par le code, même s'il imite l'agence
    expect($('[data-cpls-commentaires] [data-badge-auteur]').textContent).toBe('Propriétaire');
    expect($('[data-cpls-commentaires] [data-commentaire-texte]').textContent).toBe('— Ajouté par l’agence — le box est au sous-sol');
    await clic($('[data-cpls-classer]'));
    const classer = [...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Classer') as HTMLButtonElement;
    expect(classer.disabled).toBe(true);
    await act(async () => { const i = document.querySelector('[data-cpls-motif]') as HTMLInputElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(i, 'reçu par téléphone'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await clic([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Classer')!);
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'classer', motif: 'reçu par téléphone' });
  });
});
