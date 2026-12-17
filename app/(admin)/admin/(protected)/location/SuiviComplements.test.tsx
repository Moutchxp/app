// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { nombreEnCours, SuiviComplements, texteEtatPiece } from './SuiviComplements';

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
    // 🔴🔴 (Arno, 15/12/2026, après-midi) « Sollicité en cours » : 1 en attente + 1 retour partiel + 1 retour complet — ni l'arrêtée ni la classée
    expect($('[data-cpls-compteur="en_cours"]').textContent).toBe('Sollicité en cours : 3');
    expect(container.textContent).not.toContain('Sollicités au total');
    // plus de rangée de pastilles-filtres : quatre bandes, de haut en bas, chacune son nombre de lignes et sa teinte
    const bandes = [...container.querySelectorAll('[data-cpls-categorie]')] as HTMLElement[];
    expect(bandes.map((b) => [b.dataset.cplsCategorie, b.querySelector('summary')?.firstChild?.textContent?.trim(), b.querySelector('[data-vgp-compteur]')?.textContent]))
      .toEqual([['en_attente', 'En attente', '1'], ['retour_partiel', 'Retour partiel', '1'], ['completee', 'Retour complet', '1'], ['classees', 'Classées définitivement', '2'],
        ['annulees', 'Relances annulées par le propriétaire', '0']]); // 🔴 (05/12/2026) la 5ᵉ bande
    expect(bandes.map((b) => [...b.classList].find((c) => c.startsWith('vgp-teinte--')))).toEqual(['vgp-teinte--preparer', 'vgp-teinte--urgence', 'vgp-teinte--attente', 'vgp-teinte--faites', 'vgp-teinte--annulees']);
    // repliées par défaut ; une flèche (summary) déplie
    expect(bandes.every((b) => !(b.querySelector('details') as HTMLDetailsElement).open)).toBe(true);
    // 🔴 (Arno, 05/12/2026) UN SEUL badge « À valider · N » : sur la bande (demandes) ET sur la ligne (informations)
    expect([...bandes[0]!.querySelectorAll('[data-cpls-badge]')].map((x) => x.textContent)).toEqual(['À valider · 1']);
    // (05/12/2026) + le statut des relances, sur chaque ligne
    expect([...container.querySelectorAll('[data-cpls-demande="1"] [data-cpls-badge-ligne]')].map((x) => x.textContent)).toEqual(['À valider · 2', 'Relances actives']);
    // « Classées définitivement » : arrêtées et classées à la main, le MOTIF sur chaque ligne
    expect([...bandes[3]!.querySelectorAll('[data-cpls-motif]')].map((x) => x.textContent))
      .toEqual(['Arrêtée — Envoi d’essai vers une adresse erronée', 'Classée définitivement — Vendu']);
    // la recherche : 🔴🔴 (Arno, 15/12/2026, après-midi) filtrée SUR PLACE (plus de lecture du serveur par lettre) ; les catégories qui contiennent un résultat
    //    se déplient d'elles-mêmes
    const lectures = gets.length;
    await act(async () => { const i = $('[data-cpls-recherche]') as HTMLInputElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(i, 'DUPONT'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); }); await calmer();
    expect(gets.length).toBe(lectures);
    expect(gets.every((g) => g.includes('suivi=1&q=') && !/q=[^&]/.test(g))).toBe(true);
    expect(([...container.querySelectorAll('[data-cpls-categorie] details')] as HTMLDetailsElement[]).map((d) => d.open)).toEqual([true, true, true, true, false]); // la 5ᵉ, sans résultat : repliée
  });
  it('🔴 (Arno, 05/12/2026) ligne dépliée : un seul état « À valider » (Valider / Refuser), « Validé » en vert, « Refusé » barré ; saisie sur place ; commentaire du propriétaire', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    await clic($('[data-cpls-demande="1"] [data-vgp-deplier]'));
    expect([...container.querySelectorAll('[data-cpls-detail="1"] [data-cpls-nature]')].map((n) => (n as HTMLElement).dataset.cplsNature))
      .toEqual(['coordonnees', 'bien', 'caracteristiques']); // (05/12/2026) le bien principal : UNE carte
    const etat = (cle: string) => ($(`[data-cpls-champ="${cle}"]`) as HTMLElement).dataset.cplsEtatAffiche;
    // proposée ET recopiée non validée : le même « À valider » ; validée : « Validé » ; refusée : « Refusé »
    expect(['surfaceM2', 'copropriete', 'idFiscal', 'dpeClasse', 'chauffage', 'prenom'].map(etat)).toEqual(['demande', 'a_valider', 'a_valider', 'valide', 'agence', 'refuse']);
    expect($('[data-cpls-champ="idFiscal"] [data-cpls-etat]').textContent).toBe('✉ À valider');
    expect($('[data-cpls-champ="copropriete"] [data-cpls-etat]').textContent).toBe('✉ À valider');
    expect($('[data-cpls-champ="idFiscal"] [data-cpls-valeur-proprio]').textContent).toContain('Reçu du propriétaire le 05/12/2026');
    expect($('[data-cpls-champ="dpeClasse"] [data-cpls-etat]').textContent).toBe('✓ Validé');
    expect($('[data-cpls-champ="dpeClasse"] [data-cpls-valeur-valide]').textContent).toBe('✓ CValidé le 05/12/2026 par collegue');
    expect($('[data-cpls-champ="chauffage"] [data-cpls-etat]').textContent).toBe('✓ Complété par l’agence');
    expect($('[data-cpls-champ="prenom"] [data-cpls-valeur-refusee]').textContent).toContain('Jean');
    // plus de « Pris en compte » ni d'« Accepter » : « Valider » / « Refuser » sur chaque valeur à valider
    expect(container.querySelector('[data-cpls-pris], [data-cpls-accepter], [data-cpls-tout-pris]')).toBeNull();
    await clic($('[data-cpls-valider="idFiscal"]'));
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'valider', cle: 'idFiscal' });
    await clic($('[data-cpls-refuser="copropriete"]'));
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'refuser', cle: 'copropriete' });
    // la saisie par l'agence : fermée par défaut, ouverte sur place
    await clic($('[data-cpls-ouvrir-completer="surfaceM2"]'));
    await act(async () => { const i = $('[data-cpls-saisie="surfaceM2"] input') as HTMLInputElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(i, '12'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await clic($('[data-cpls-completer="surfaceM2"]'));
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'completer', cle: 'surfaceM2', valeurs: { surfaceM2: '12' } });
    // 🔴 le commentaire du propriétaire : encadré distinct, badge posé par le code, même s'il imite l'agence
    expect($('[data-cpls-commentaires] [data-badge-auteur]').textContent).toBe('Propriétaire');
    expect($('[data-cpls-commentaires] [data-commentaire-texte]').textContent).toBe('— Ajouté par l’agence — le box est au sous-sol');
  });

  it('🔴 étape 1 « Valider les informations reçues » : « Tout valider », avec la confirmation « Valider les N informations reçues ? »', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    await clic($('[data-cpls-demande="1"] [data-vgp-deplier]'));
    const e1 = $('[data-cpls-detail="1"] [data-cpls-etape="1"]');
    expect(e1.querySelector('h4')?.textContent).toBe('1Valider les informations reçues');
    expect(e1.textContent).toContain('2 informations à valider. Chaque ligne a aussi ses propres boutons « Valider » et « Refuser ».');
    await clic(e1.querySelector('[data-cpls-tout-valider]')!);
    expect(document.querySelector('[data-fenetre-carte]')?.textContent).toContain('Valider les 2 informations reçues ?');
    await clic([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Tout valider')!);
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'valider' });
  });

  it('🔴 « Tout valider » en partie refusé par la fiche : le motif est DIT (la valeur reste « À valider »), la liste se relit', async () => {
    const lectures = gets.length;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { valides: ['idFiscal'], refus: [{ cle: 'copropriete', motif: 'Refus de la fiche (essai).' }] } }) } as unknown as Response; }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 1, en_attente: 1, retour_partiel: 0, completee: 0, arretee: 0, classee: 0, a_valider: 1, a_traiter: 1 }, demandes: [demande(1, 'en_attente')] });
    }) as unknown as typeof fetch;
    await clic($('[data-cpls-demande="1"] [data-vgp-deplier]'));
    await clic($('[data-cpls-detail="1"] [data-cpls-tout-valider]'));
    await clic([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Tout valider')!);
    expect($('[data-cpls-refus]').textContent).toBe('Validé : 1. Reste à valider — Le bien est-il en copropriété ? : Refus de la fiche (essai).');
    expect(gets.length).toBeGreaterThan(lectures + 1);
  });

  it('🔴 étape 2, « En attente » : relancer, rythme, rubriques, arrêter (la ligne reste En attente) / reprendre, classer définitivement ; « Historique » en lien discret', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    await clic($('[data-cpls-demande="1"] [data-vgp-deplier]'));
    const e2 = $('[data-cpls-detail="1"] [data-cpls-etape="2"]');
    expect(e2.querySelector('h4')?.textContent).toBe('2Suite de la demande');
    expect([...e2.querySelectorAll('[data-cpls-barre] button')].map((b) => b.textContent))
      .toEqual(['Relancer maintenant', 'Rythme', 'Rubriques demandées', 'Arrêter les relances', 'Classer définitivement']);
    await clic(e2.querySelector('[data-cpls-relancer]')!);
    // 🔴🔴 (Arno, 17/12/2026) les gestes qui ENVOIENT un mail portent la clé du clic (`cleIdempotence`) : SuiviComplements.reprise.test.tsx
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'relancer', cleIdempotence: expect.stringMatching(/^complement-relancer-/) });
    await clic(e2.querySelector('[data-cpls-arreter]')!);
    expect(document.querySelector('[data-fenetre-carte]')?.textContent).toContain('La demande reste « En attente »');
    await clic([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Arrêter les relances')!);
    expect(posts.at(-1)).toEqual({ demandeId: 1, action: 'arreter' });
    await clic($('[data-cpls-detail="1"] [data-cpls-ouvrir-historique]'));
    expect($('[data-cpls-historique]').textContent).toContain('Demande créée');
  });

  it('🔴 étape 2, « Retour partiel » avec des manques : « Classer définitivement » (motifs) ou « Continuer à demander » (rubriques manquantes, rythme, message)', async () => {
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 1, en_attente: 0, retour_partiel: 1, completee: 0, arretee: 0, classee: 0, a_valider: 1, a_traiter: 1 },
        demandes: [demande(2, 'retour_partiel', { relancesActives: false, aDemander: ['surfaceM2'] })] });
    }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    await clic($('[data-cpls-demande="2"] [data-vgp-deplier]'));
    const e2 = $('[data-cpls-detail="2"] [data-cpls-etape="2"]');
    expect(e2.textContent).toContain('Il manque encore 1 information : Surface (m²).');
    // 🔴 (Arno, 14/12/2026) CE QU'IL DISAIT AVANT : « Continuer à demander les informations manquantes » — le même geste, nommé « Redemander »
    expect([...e2.querySelectorAll('[data-cpls-choix] strong')].map((x) => x.textContent)).toEqual(['Classer définitivement', 'Redemander']);
    // ② continuer : seules les informations encore manquantes, pré-cochées ; « Relancer le propriétaire »
    await clic(e2.querySelector('[data-cpls-continuer]')!);
    // 🔴🔴 (Arno, 15/12/2026, 23h52) des informations du propriétaire restent à valider : la vérification d'abord (« Confirmer » poursuit)
    expect(document.querySelector('[data-fenetre-carte] #cpf-titre')?.textContent).toBe('Redemander ?');
    await clic([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Confirmer')!);
    // la rubrique manquante pré-cochée ; une valeur REFUSÉE (le prénom) peut se redemander, décochée
    expect([...e2.querySelectorAll('[data-cpls-continuer-rubriques] label')].map((l) => [l.textContent?.trim(), (l.querySelector('input') as HTMLInputElement).checked]))
      .toEqual([['Surface (m²)', true], ['Prénom', false]]);
    await act(async () => { const t = e2.querySelector('[data-cpls-continuer-message]') as HTMLTextAreaElement; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(t, 'Merci !'); t.dispatchEvent(new Event('input', { bubbles: true })); });
    await clic(e2.querySelector('[data-cpls-relancer-proprietaire]')!);
    expect(posts.at(-1)).toEqual({ demandeId: 2, action: 'continuer', cleIdempotence: expect.stringMatching(/^complement-continuer-/), champs: ['surfaceM2'], rythmeJours: 2, relancesMax: '5', message: 'Merci !' });
    // ① classer : la liste des motifs, dans l'ordre ; « Classer » grisé tant qu'aucun motif ; « Autre motif » exige son texte
    await clic(e2.querySelector('[data-cpls-classer]')!);
    // 🔴🔴 (Arno, 15/12/2026, 23h52) la vérification d'abord (des informations restent à valider) ; « Confirmer » mène au motif
    expect(document.querySelector('[data-fenetre-carte] #cpf-titre')?.textContent).toBe('Classer définitivement ?');
    await clic([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Confirmer')!);
    expect([...document.querySelectorAll('[data-cpls-motif-choix]')].map((x) => (x as HTMLInputElement).dataset.cplsMotifChoix)).toEqual([
      'Informations déjà saisies dans la fiche du bien', 'Informations reçues par téléphone', 'Informations reçues par texto', 'Informations reçues par e-mail',
      'Le propriétaire ne souhaite pas répondre', 'Le bien n’est plus en gestion', 'Autre motif']);
    const bouton = () => [...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Classer') as HTMLButtonElement;
    expect(bouton().disabled).toBe(true);
    await clic(document.querySelector('[data-cpls-motif-choix="Autre motif"]')!);
    expect(bouton().disabled).toBe(true);
    await clic(document.querySelector('[data-cpls-motif-choix="Informations déjà saisies dans la fiche du bien"]')!);
    expect(bouton().disabled).toBe(false);
    await clic(bouton());
    expect(posts.at(-1)).toEqual({ demandeId: 2, action: 'classer', motif: 'Informations déjà saisies dans la fiche du bien' });
  });

  it('🔴🔴 (Arno, 05/12/2026) NOUVELLE RÉPONSE : en tête de sa catégorie, badge et liseré rouges ; la bande « Nouvelle réponse · N » (rouge), « À valider » en gris ; bandeau si plusieurs', async () => {
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 3, en_attente: 0, retour_partiel: 3, completee: 0, arretee: 0, classee: 0, a_valider: 3, a_traiter: 3 },
        demandes: [demande(5, 'retour_partiel'), demande(6, 'retour_partiel', { nouvelleReponseLe: '2026-12-05 15:04:00+01' }), demande(7, 'retour_partiel', { nouvelleReponseLe: '2026-12-05 15:10:00+01' })] });
    }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    const bande = $('[data-cpls-categorie="retour_partiel"]');
    // en tête : les nouvelles réponses (la plus récente d'abord)
    expect([...bande.querySelectorAll('[data-cpls-demande]')].map((x) => (x as HTMLElement).dataset.cplsDemande)).toEqual(['7', '6', '5']);
    expect(bande.querySelector('[data-cpls-badge="nouvelle"]')?.textContent).toBe('Nouvelle réponse · 2');
    expect(bande.querySelector('[data-cpls-badge="nouvelle"]')?.className).toContain('vgp-capsule--rouge');
    expect(bande.querySelector('[data-cpls-badge="a_valider"]')?.className).not.toContain('rouge');
    expect(bande.querySelector('[data-vgp-compteur]')?.className).toContain('vgp-pastille');
    expect($('[data-cpls-demande="7"] [data-cpls-badge-ligne="nouvelle"]').textContent).toBe('Nouvelle réponse — reçue le 05/12 à 15:10');
    expect($('[data-cpls-demande="7"]').className).toContain('cpls-ligne--nouvelle');
    expect($('[data-cpls-demande="5"] [data-cpls-badge-ligne="nouvelle"]')).toBeNull();
    // plusieurs : le bandeau, et des liens directs ; un lien ouvre la ligne — qui n'est alors plus « nouvelle » (journalisé côté serveur)
    expect($('[data-cpls-bandeau-nouvelles] strong').textContent).toBe('2 nouvelles réponses');
    await clic($('[data-cpls-aller="6"]'));
    expect($('[data-cpls-detail="6"]')).not.toBeNull();
    expect(posts).toEqual([{ demandeId: 6, action: 'vu' }]);
    // une ligne sans nouvelle réponse : rien n'est envoyé à son ouverture
    await clic($('[data-cpls-demande="5"] [data-vgp-deplier]'));
    expect(posts).toEqual([{ demandeId: 6, action: 'vu' }]);
  });

  it('🔴🔴 arrivée par la pastille ROUGE (?nouvelle=1) : la catégorie et la PREMIÈRE ligne à nouvelle réponse s’ouvrent d’elles-mêmes', async () => {
    window.history.replaceState(null, '', '/admin/location/complements?nouvelle=1');
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 2, en_attente: 1, retour_partiel: 1, completee: 0, arretee: 0, classee: 0, a_valider: 0, a_traiter: 2 },
        demandes: [demande(8, 'en_attente', { champs: [] }), demande(9, 'retour_partiel', { champs: [], nouvelleReponseLe: '2026-12-05 15:10:00+01' })] });
    }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer(); await calmer();
    expect(($('[data-cpls-categorie="retour_partiel"] details') as HTMLDetailsElement).open).toBe(true);
    expect($('[data-cpls-detail="9"]')).not.toBeNull();
    expect(posts).toEqual([{ demandeId: 9, action: 'vu' }]);
    window.history.replaceState(null, '', '/');
  });

  it('🔴 (Arno, 05/12/2026) « Tout valider » : texte à gauche, bouton à droite ; à faire (contour), fait (« ✓ Tout validé », désactivé), rien (« Aucune information à valider. »)', async () => {
    const champ = (etat: string, extra: Record<string, unknown> = {}) => ({ cle: 'idFiscal', libelle: 'Identifiant fiscal du bien', etat, origine: 'proprietaire', rempli_le: '2026-12-05T11:00:00Z',
      rempli_par: null, propose: '1', valeur: '1', prisEnCompte: false, prisLe: null, prisPar: null, ...extra });
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 3, en_attente: 0, retour_partiel: 3, completee: 0, arretee: 0, classee: 0, a_valider: 1, a_traiter: 3 },
        demandes: [demande(11, 'retour_partiel', { champs: [champ('recu')] }), demande(12, 'retour_partiel', { champs: [champ('recu', { prisEnCompte: true, prisLe: '2026-12-05T12:00:00Z', prisPar: 'Arnaud Jorel' })] }),
          demande(13, 'retour_partiel', { champs: [champ('demande', { origine: null, propose: null })] })] });
    }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    const e1 = async (id: number) => { await clic($(`[data-cpls-demande="${id}"] [data-vgp-deplier]`)); return $(`[data-cpls-detail="${id}"] [data-cpls-etape="1"]`); };
    let e = await e1(11);
    const ligne = e.querySelector('.cpls-etape-ligne')!;
    expect([...ligne.children].map((x) => x.tagName)).toEqual(['P', 'BUTTON']); // le texte, PUIS le bouton (à droite)
    const btn = e.querySelector('[data-cpls-tout-valider]') as HTMLButtonElement;
    expect([btn.textContent, btn.disabled, btn.className.includes('cpls-btn-tout-valider--fait')]).toEqual(['Tout valider (1)', false, false]);
    e = await e1(12);
    const fait = e.querySelector('[data-cpls-tout-valide]') as HTMLButtonElement;
    expect([fait.textContent, fait.disabled, fait.className.includes('cpls-btn-tout-valider--fait')]).toEqual(['✓ Tout validé', true, true]);
    e = await e1(13);
    expect(e.querySelector('[data-cpls-rien-a-valider]')?.textContent).toBe('Aucune information à valider.');
    expect(e.querySelector('button')).toBeNull();
    // les styles : contour vert au repos, plein au survol, plein une fois fait ; le bouton de relance à droite, après une marge
    const css = document.querySelector('[data-suivi-complements] style')?.textContent ?? '';
    // (05/12/2026) fond BLANC au repos (la surface des cartes en Sombre)
    expect(css).toContain('.cpls-etape .cpls-btn-tout-valider{margin-left:auto;background:var(--color-svv-surface);border:2px solid var(--color-svv-green-ink);color:var(--color-svv-green-ink)');
    expect(css).toContain('.cpls-btn-tout-valider:hover:not(:disabled)');
    expect(css).not.toContain('.cpls-btn-valider{background:var(--color-svv-green-ink)');
    expect(css).toContain('.cpls-actions-droite{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:flex-end;margin-top:20px}');
  });
});

describe('🔴🔴 (Arno, 05/12/2026) statuts : « Tout valider », « Demandé », relances, ordre des blocs', () => {
  const rendre = async (demandes: ReturnType<typeof demande>[]) => {
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      return ok({ disponible: true, compteurs: { total: demandes.length, en_attente: 0, retour_partiel: 0, completee: 0, arretee: 0, classee: 0, a_valider: 0, a_traiter: 0 }, demandes });
    }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
  };
  const deplier = async (id: number) => clic($(`[data-cpls-demande="${id}"] [data-vgp-deplier]`));
  const valide = { cle: 'etage', libelle: 'Étage', etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-05T11:00:00Z', rempli_par: 'Propriétaire', propose: '4', valeur: '4',
    prisEnCompte: true, prisLe: '2026-12-05T12:00:00Z', prisPar: 'Arnaud Jorel' };

  it('« Tout valider » : fond blanc au repos (contour vert), contour marqué au survol, vert plein au clic (et tant que la confirmation est ouverte)', async () => {
    await rendre([demande(1, 'en_attente')]);
    await deplier(1);
    const btn = $('[data-cpls-detail="1"] [data-cpls-tout-valider]');
    expect(btn.className).not.toContain('--clique');
    await clic(btn);
    expect($('[data-cpls-detail="1"] [data-cpls-tout-valider]').className).toContain('cpls-btn-tout-valider--clique');
    const css = document.querySelector('[data-suivi-complements] style')?.textContent ?? '';
    expect(css).toContain('.cpls-etape .cpls-btn-tout-valider:hover:not(:disabled){background:var(--color-svv-surface);color:var(--color-svv-green-ink);box-shadow:0 0 0 2px var(--color-svv-green-ink)}');
    expect(css).toContain('.cpls-etape .cpls-btn-tout-valider:active:not(:disabled),.cpls-etape .cpls-btn-tout-valider.cpls-btn-tout-valider--clique{background:var(--color-svv-green-ink);color:var(--color-svv-bg);box-shadow:none}');
    expect(css).toContain('.cpls-btn-tout-valider--fait.cpls-btn-tout-valider--lignes:disabled{background:var(--color-svv-surface);color:var(--color-svv-green-ink)}');
  });
  it('« ✓ Tout validé » : vert plein par le bouton ; contour vert sur fond blanc si tout a été validé ligne par ligne (cas de la demande 192)', async () => {
    await rendre([demande(1, 'completee', { champs: [valide], toutValideParBouton: false }), demande(2, 'completee', { champs: [valide], toutValideParBouton: true })]);
    await deplier(1);
    const l = $('[data-cpls-detail="1"] [data-cpls-tout-valide]') as HTMLButtonElement;
    expect([l.dataset.cplsToutValide, l.className.includes('cpls-btn-tout-valider--lignes'), l.disabled]).toEqual(['lignes', true, true]);
    await deplier(2);
    const b = $('[data-cpls-detail="2"] [data-cpls-tout-valide]') as HTMLButtonElement;
    expect([b.dataset.cplsToutValide, b.className.includes('cpls-btn-tout-valider--lignes'), b.disabled]).toEqual(['bouton', false, true]);
  });
  it('« Demandé » : contour et texte rouges, fond rouge transparent ; son icône ○ (« À valider » garde ✉)', async () => {
    await rendre([demande(1, 'en_attente')]);
    await deplier(1);
    const css = document.querySelector('[data-suivi-complements] style')?.textContent ?? '';
    expect(css).toContain('.cpls-etat--demande{background:color-mix(in srgb,var(--color-svv-red) 10%,transparent);border-color:var(--color-svv-red);color:var(--color-svv-red)}');
    expect($('[data-cpls-champ="surfaceM2"] [data-cpls-etat]').textContent).toBe('○ Demandé');
    expect($('[data-cpls-champ="copropriete"] [data-cpls-etat]').textContent).toBe('✉ À valider');
  });
  it('la pastille des relances, sur CHAQUE ligne (repliée et dépliée), à côté de l’état ; la raison au survol', async () => {
    await rendre([
      demande(1, 'en_attente', { relances: { actives: true, bulle: 'Prochaine relance le 07/12/2026 à 11:00 (2 sur 5)' } }),
      demande(2, 'retour_partiel', { relances: { actives: false, bulle: 'Relances arrêtées par Arnaud Jorel le 05/12/2026' } }),
      demande(3, 'en_attente', { relancesFaites: 5, relancesActives: false, prochaineRelanceLe: null }), // sans calcul du serveur : la même règle, ici
      demande(4, 'classee', { relancesActives: false, prochaineRelanceLe: null, classementMotif: 'Vendu', champs: [] })]);
    const p = (id: number) => $(`[data-cpls-demande="${id}"] [data-cpls-badge-ligne^="relances_"]`);
    expect([1, 2, 3, 4].map((id) => [p(id).textContent, p(id).getAttribute('title')])).toEqual([
      ['Relances actives', 'Prochaine relance le 07/12/2026 à 11:00 (2 sur 5)'], ['Relances arrêtées', 'Relances arrêtées par Arnaud Jorel le 05/12/2026'],
      // 🔴 (Arno, 14/12/2026) le maximum atteint : « Relances terminées » (gris), plus « arrêtées »
      ['Relances terminées', 'Nombre maximum atteint : 5 relances sur 5 déjà envoyées, plus aucune ne partira'], ['Relances arrêtées', 'Demande classée']]);
    expect(p(1).className).toBe('cpls-relances cpls-relances--actives');
    expect(p(1).nextElementSibling?.matches('[data-cpls-statut]')).toBe(true); // à côté de la pastille d'état
    await deplier(1);
    expect(p(1).textContent).toBe('Relances actives'); // dépliée : toujours là
  });
  it('l’ordre des blocs : réponse reçue → ① Valider, les cartes, ② Suite EN DERNIER ; rien reçu → ① ② puis les cartes (inchangé)', async () => {
    const vide = [{ cle: 'surfaceM2', libelle: 'Surface (m²)', etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null, valeur: null, prisEnCompte: false, prisLe: null, prisPar: null }];
    await rendre([demande(1, 'retour_partiel', { aRepondu: true }), demande(2, 'en_attente', { champs: vide, commentaires: [], aRepondu: false })]);
    const ordre = (id: number) => [...$(`[data-cpls-detail="${id}"]`).children].map((x) => (x as HTMLElement).dataset.cplsEtape ? `etape${(x as HTMLElement).dataset.cplsEtape}`
      : x.matches('[data-cpls-synthese]') ? 'cartes' : x.matches('[data-cpls-commentaires]') ? 'commentaire' : null).filter(Boolean);
    await deplier(1);
    expect([$('[data-cpls-detail="1"]').dataset.cplsOrdre, ordre(1)]).toEqual(['reponse', ['etape1', 'cartes', 'commentaire', 'etape2']]);
    expect([...$('[data-cpls-detail="1"]').querySelectorAll('.cpls-etape-numero')].map((x) => x.textContent)).toEqual(['1', '2']);
    await deplier(2);
    expect([$('[data-cpls-detail="2"]').dataset.cplsOrdre, ordre(2)]).toEqual(['sans_reponse', ['etape1', 'etape2', 'cartes']]);
  });
});

/* 🔴🔴 Arno (14/12/2026) — « Redemander » : « Si une information n'est pas validée (erreur suspectée), il doit être possible de relancer une nouvelle demande
   (retour en "En attente") avec l'envoi d'un nouveau mail uniquement pour les informations redemandées […] ajouter du texte […] erronée, ou manquante […]
   par défaut une relance tous les 2 jours et 5 relances au maximum. » */
describe('🔴 « Redemander » (Arno, 14/12/2026)', () => {
  const monter = async (d: ReturnType<typeof demande>): Promise<HTMLElement> => {
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 1, en_attente: 0, retour_partiel: 1, completee: 0, arretee: 0, classee: 0, a_valider: 0, a_traiter: 1 }, demandes: [d] });
    }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    await clic($(`[data-cpls-demande="${d.id}"] [data-vgp-deplier]`));
    return $(`[data-cpls-detail="${d.id}"] [data-cpls-etape="2"]`);
  };
  it('une valeur REFUSÉE (erreur suspectée) : cochée, le message « erronées », le rythme de départ (2 jours, 5) même si la demande en avait un autre ; l’envoi', async () => {
    const d = demande(6, 'retour_partiel', { relancesActives: false, rythmeJours: 7, relancesMax: 10, aDemander: ['surfaceM2'],
      champs: [{ cle: 'surfaceM2', libelle: 'Surface (m²)', etat: 'refuse', origine: null, rempli_le: '2026-12-05T11:00:00Z', rempli_par: null, propose: '12', valeur: null,
        prisEnCompte: false, prisLe: null, prisPar: null }] });
    const e2 = await monter(d);
    await clic(e2.querySelector('[data-cpls-continuer]')!);
    expect([...e2.querySelectorAll('[data-cpls-continuer-rubriques] label')].map((l) => [l.textContent?.trim(), (l.querySelector('input') as HTMLInputElement).checked]))
      .toEqual([['Surface (m²)', true]]);
    expect((e2.querySelector('[data-cpls-continuer-message]') as HTMLTextAreaElement).value)
      .toBe('Certaines informations que vous nous avez transmises semblent erronées : merci de les vérifier et de nous renvoyer celles listées ci-dessus.');
    expect(e2.querySelector('[data-cpls-continuer-rubriques] legend')?.textContent).toBe('Informations redemandées (cochées : celles refusées ou encore manquantes)');
    await clic(e2.querySelector('[data-cpls-relancer-proprietaire]')!);
    expect(posts.at(-1)).toEqual({ demandeId: 6, action: 'continuer', cleIdempotence: expect.stringMatching(/^complement-continuer-/), champs: ['surfaceM2'], rythmeJours: 2, relancesMax: '5',
      message: 'Certaines informations que vous nous avez transmises semblent erronées : merci de les vérifier et de nous renvoyer celles listées ci-dessus.' });
  });
  it('un retour incomplet (rien de refusé) : le message « manquantes » ; il se modifie avant l’envoi', async () => {
    const e2 = await monter(demande(7, 'retour_partiel', { relancesActives: false, aDemander: ['surfaceM2'] }));
    await clic(e2.querySelector('[data-cpls-continuer]')!);
    // 🔴🔴 (Arno, 15/12/2026, 23h52) des informations du propriétaire restent à valider : la vérification d'abord (« Confirmer » ouvre le panneau)
    await clic([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Confirmer')!);
    const t = e2.querySelector('[data-cpls-continuer-message]') as HTMLTextAreaElement;
    expect(t.value).toBe('Il manque encore les informations listées ci-dessus : merci de les renseigner pour compléter le dossier de votre bien.');
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(t, 'Il manque la surface du parking.'); t.dispatchEvent(new Event('input', { bubbles: true })); });
    await clic(e2.querySelector('[data-cpls-relancer-proprietaire]')!);
    expect(posts.at(-1)).toMatchObject({ action: 'continuer', message: 'Il manque la surface du parking.' });
  });
  it('sur une ligne « Retour complet » à laquelle il manque une information refusée : « Redemander » est là', async () => {
    const e2 = await monter(demande(8, 'completee', { relancesActives: false, aDemander: ['surfaceM2'],
      champs: [{ cle: 'surfaceM2', libelle: 'Surface (m²)', etat: 'refuse', origine: null, rempli_le: null, rempli_par: null, propose: '12', valeur: null, prisEnCompte: false, prisLe: null, prisPar: null }] }));
    expect([...e2.querySelectorAll('[data-cpls-choix] strong')].map((x) => x.textContent)).toEqual(['Classer définitivement', 'Redemander']);
  });
});

describe('🔴🔴 (Arno, 14/12/2026) le bloc « Assemblée générale (AGO) » dans le suivi', () => {
  it('sa carte à part, entre le bien et les caractéristiques : la dernière et la prochaine AGO, chacune son état', async () => {
    const ago = (cle: string, libelle: string, propose: string) => ({ cle, libelle, etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-14T09:00:00Z', rempli_par: 'Propriétaire',
      propose, valeur: propose, prisEnCompte: false, prisLe: null, prisPar: null });
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 1, en_attente: 0, retour_partiel: 0, completee: 1, arretee: 0, classee: 0, a_valider: 2, a_traiter: 2 },
        demandes: [demande(1, 'completee', { champsDemandes: ['surfaceM2', 'agoDerniere', 'agoProchaine'], champs: [
          { cle: 'surfaceM2', libelle: 'Surface (m²)', etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null, valeur: null, prisEnCompte: false, prisLe: null, prisPar: null },
          ago('agoProchaine', 'Prochaine AGO', '2027-06-10'), ago('agoDerniere', 'Dernière AGO', '2026-06-12'),
          { cle: 'dpeClasse', libelle: 'DPE : classe énergie', etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null, valeur: null, prisEnCompte: false, prisLe: null, prisPar: null }] })] });
    }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    await clic($('[data-cpls-demande="1"] [data-vgp-deplier]'));
    expect([...container.querySelectorAll('[data-cpls-detail="1"] [data-cpls-nature]')].map((n) => (n as HTMLElement).dataset.cplsNature)).toEqual(['bien', 'ago', 'caracteristiques']);
    const carte = $('[data-cpls-detail="1"] [data-cpls-nature="ago"]');
    expect(carte.querySelector('.cpls-nature-titre')?.textContent).toBe('Assemblée générale (AGO)');
    expect([...carte.querySelectorAll('[data-cpls-champ]')].map((x) => [(x as HTMLElement).dataset.cplsChamp, (x as HTMLElement).dataset.cplsEtatAffiche]))
      .toEqual([['agoDerniere', 'a_valider'], ['agoProchaine', 'a_valider']]);
  });
});

describe('🔴🔴 (Arno, 14/12/2026) le décompte de charges dans le suivi : hors fiche du bien, distinct, en dernier', () => {
  it('sa carte, la DERNIÈRE, sa teinte, son badge ; l’exercice et la date « À valider »', async () => {
    const recu = (cle: string, libelle: string, propose: string) => ({ cle, libelle, etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-14T09:00:00Z', rempli_par: 'Propriétaire',
      propose, valeur: propose, prisEnCompte: false, prisLe: null, prisPar: null });
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 1, en_attente: 0, retour_partiel: 0, completee: 1, arretee: 0, classee: 0, a_valider: 3, a_traiter: 3 },
        demandes: [demande(1, 'completee', { champsDemandes: ['decompteExercice', 'decompteAgo', 'agoProchaine', 'dpeClasse'], champs: [
          recu('decompteAgo', 'Décompte : date de l’AGO qui l’a validé', '2026-06-12'), recu('decompteExercice', 'Décompte : exercice concerné', '2025'),
          { cle: 'dpeClasse', libelle: 'DPE : classe énergie', etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null, valeur: null, prisEnCompte: false, prisLe: null, prisPar: null },
          recu('agoProchaine', 'Prochaine AGO', '2027-06-10')] })] });
    }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    await clic($('[data-cpls-demande="1"] [data-vgp-deplier]'));
    expect([...container.querySelectorAll('[data-cpls-detail="1"] [data-cpls-nature]')].map((n) => (n as HTMLElement).dataset.cplsNature)).toEqual(['ago', 'caracteristiques', 'decompte']);
    const carte = $('[data-cpls-detail="1"] [data-cpls-nature="decompte"]');
    expect(carte.classList.contains('cpls-nature--decompte')).toBe(true);
    expect(carte.querySelector('.cpls-nature-titre')?.textContent).toBe('Demande de décompte de charges annuelle');
    expect(carte.querySelector('[data-cpls-badge-complementaire]')?.textContent).toBe('Information complémentaire — hors fiche du bien');
    expect([...carte.querySelectorAll('[data-cpls-champ]')].map((x) => [(x as HTMLElement).dataset.cplsChamp, (x as HTMLElement).dataset.cplsEtatAffiche]))
      .toEqual([['decompteExercice', 'a_valider'], ['decompteAgo', 'a_valider']]);
    expect(container.querySelectorAll('[data-cpls-badge-complementaire]').length).toBe(1);
  });
  it('🔴 (Arno, 14/12/2026, décision (A) ④) le document joint : rangé à la validation, comme les autres pièces (« 4 Syndic › Décomptes de charges › {exercice} »)', () => {
    expect(texteEtatPiece({ etat: 'a_ranger', chemin: null, nomDrive: null, motif: null })).toBe('Rangée dans le Drive du bien à la validation');
    expect(texteEtatPiece({ etat: 'rangee', chemin: '4 Syndic › Décomptes de charges › 2025', nomDrive: 'Décompte de charges – 8 rue _TEST – 2025 – 12-06-2026.pdf', motif: null }))
      .toBe('Rangée dans le Drive : 4 Syndic › Décomptes de charges › 2025 › Décompte de charges – 8 rue _TEST – 2025 – 12-06-2026.pdf');
  });
});

/* 🔴🔴 (Arno, 15/12/2026) « si le propriétaire modifie la date déjà enregistrée, il faut l'indiquer […] dans l'écran de suivi, et indiquer qu'il a saisi une date
   d'AGO différente de celle déjà enregistrée ; on peut donc de notre côté ignorer cette date si besoin, ou la confirmer » */
describe('🔴🔴 (Arno, 15/12/2026) une date d’AGO modifiée par le propriétaire : signalée sur la ligne et dans le détail, tranchée par deux boutons', () => {
  const rendre = async (demandes: ReturnType<typeof demande>[]) => {
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      return ok({ disponible: true, compteurs: { total: demandes.length, en_attente: 0, retour_partiel: 0, completee: 0, arretee: 0, classee: 0, a_valider: 0, a_traiter: 0 }, demandes });
    }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
  };
  const deplier = async (id: number) => clic($(`[data-cpls-demande="${id}"] [data-vgp-deplier]`));
  const attente = { cle: 'agoDerniere', libelle: 'Dernière AGO', etat: 'propose', origine: null, rempli_le: '2026-12-15T10:00:00Z', rempli_par: null, propose: '15/06/2026', valeur: null,
    prisEnCompte: false, prisLe: null, prisPar: null, ecart: { cle: 'agoDerniere', enregistree: '2026-06-12', saisie: '2026-06-15', decision: null, decideLe: null, decidePar: null } };
  const ignore = { cle: 'decompteAgo', libelle: 'Décompte : date de l’AGO qui l’a validé', etat: 'recu', origine: 'proprietaire', rempli_le: '2026-12-15T10:00:00Z', rempli_par: 'Propriétaire',
    propose: '15/06/2026', valeur: null, prisEnCompte: true, prisLe: '2026-12-15T11:00:00Z', prisPar: 'Arnaud Jorel',
    ecart: { cle: 'decompteAgo', enregistree: '2026-06-12', saisie: '2026-06-15', decision: 'ignoree', decideLe: '2026-12-15T10:00:00.000Z', decidePar: 'Arnaud Jorel' } };

  it('la ligne de la demande : « Date d’AGO modifiée par le propriétaire » (contour rouge) tant qu’un écart attend ; plus rien une fois tranché', async () => {
    await rendre([demande(1, 'retour_partiel', { champs: [attente], champsDemandes: ['agoDerniere'], aDemander: [] }),
      demande(2, 'retour_partiel', { champs: [ignore], champsDemandes: ['decompteAgo'], aDemander: [] })]);
    expect($('[data-cpls-demande="1"] [data-cpls-badge-ligne="ecart_ago"]').textContent).toBe('Date d’AGO modifiée par le propriétaire');
    expect($('[data-cpls-demande="1"] [data-cpls-badge-ligne="ecart_ago"]').className).toContain('cpls-capsule-ecart');
    expect($('[data-cpls-demande="2"] [data-cpls-badge-ligne="ecart_ago"]')).toBeNull();
    const css = [...container.querySelectorAll('style')].map((x) => x.textContent ?? '').join('');
    expect(css).toContain('.cpls-capsule-ecart{background:var(--color-svv-surface);border:1px solid var(--color-svv-red);color:var(--color-svv-red);font-weight:700}');
  });

  it('le détail : la mention en rouge, « Confirmer la nouvelle date » et « Ignorer » (chacun son geste) ; plus de « Valider » sur la ligne (Arno), « Refuser » reste ; l’étape 1 prévient', async () => {
    await rendre([demande(1, 'retour_partiel', { champs: [attente], champsDemandes: ['agoDerniere'], aDemander: [] })]);
    await deplier(1);
    const e = $('[data-cpls-detail="1"] [data-cpls-ecart="agoDerniere"]');
    expect(e.className).toBe('cpls-ecart cpls-ecart--attente');
    expect(e.querySelector('.cpls-ecart-texte')?.textContent).toBe('⚠ Date d’AGO modifiée par le propriétaire : enregistrée 12/06/2026, saisie 15/06/2026');
    expect([...e.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Confirmer la nouvelle date', 'Ignorer']);
    // 🔴🔴 (Arno, 15/12/2026, après-midi) « Retirer « Valider » des lignes en écart » — CE QU'IL Y AVAIT : « Valider » à côté de « Confirmer la nouvelle date »
    expect($('[data-cpls-detail="1"] [data-cpls-valider="agoDerniere"]')).toBeNull();
    expect($('[data-cpls-detail="1"] [data-cpls-refuser="agoDerniere"]')).not.toBeNull();
    expect($('[data-cpls-detail="1"] [data-cpls-ecarts-rappel]').textContent)
      .toBe(' Une date d’AGO modifiée par le propriétaire est à trancher sur sa ligne (« Confirmer la nouvelle date » ou « Ignorer ») : « Tout valider » ne la tranche pas.');
    // rien ne manque, mais l'écart attend : la demande n'est pas « Retour complet » — dit à l'étape 2
    expect($('[data-cpls-detail="1"] [data-cpls-suite-rien]').textContent)
      .toBe('Rien ne manque ; une date d’AGO modifiée par le propriétaire reste à trancher (étape 1) : la demande passera ensuite en « Retour complet ».');
    await clic($('[data-cpls-detail="1"] [data-cpls-ecart-confirmer="agoDerniere"]'));
    await clic($('[data-cpls-detail="1"] [data-cpls-ecart-ignorer="agoDerniere"]'));
    expect(posts).toEqual([{ demandeId: 1, action: 'ecart', cle: 'agoDerniere', decision: 'confirmer' }, { demandeId: 1, action: 'ecart', cle: 'agoDerniere', decision: 'ignorer' }]);
  });

  it('tranché : la mention reste (neutre), avec la décision, qui, quand ; un écart IGNORÉ montre la date gardée (l’enregistrée)', async () => {
    await rendre([demande(2, 'classee', { champs: [ignore], champsDemandes: ['decompteAgo'] })]);
    await deplier(2);
    const e = $('[data-cpls-detail="2"] [data-cpls-ecart="decompteAgo"]');
    expect([e.className, e.dataset.cplsEcartDecision, e.querySelectorAll('button').length]).toEqual(['cpls-ecart', 'ignoree', 0]);
    expect(e.querySelector('[data-cpls-ecart-tranche]')?.textContent).toBe('Écart ignoré le 15/12/2026 à 11h00 par Arnaud Jorel : la date enregistrée (12/06/2026) est gardée');
    expect($('[data-cpls-detail="2"] [data-cpls-champ="decompteAgo"] .cpls-valeur-valide-texte').textContent).toBe('✓ 12/06/2026');
  });
});

describe('🔴🔴 (Arno, 15/12/2026, après-midi) « Sollicité en cours » : ce qui est EN COURS seulement', () => {
  it('En attente + Retour partiel + Retour complet ; jamais les classées définitivement ni les relances annulées par le propriétaire', () => {
    expect(nombreEnCours({ en_attente: 2, retour_partiel: 1, completee: 1 })).toBe(4);
    const compteurs = { total: 11, en_attente: 2, retour_partiel: 1, completee: 1, arretee: 4, classee: 3, annulees: 2, a_valider: 0, a_traiter: 0 };
    expect(nombreEnCours(compteurs)).toBe(4);
  });
});

/* 🔴🔴 (Arno, 15/12/2026, après-midi) « j'ai l'impression que le moteur de recherche ne fonctionne pas : dès que je tape une lettre, je dois recliquer dans le
   champ de saisie et aucun filtre ne s'applique » */
describe('🔴🔴 (Arno, 15/12/2026, après-midi) la recherche : le champ garde le focus, le filtre s’applique en direct', () => {
  const lignesVues = (): string[] => [...container.querySelectorAll('[data-cpls-demande]')].map((x) => (x as HTMLElement).dataset.cplsDemande!);
  const compteurs = (): string[] => [...container.querySelectorAll('[data-cpls-categorie]')].map((b) => `${(b as HTMLElement).dataset.cplsCategorie}:${b.querySelector('[data-vgp-compteur]')?.textContent}`);
  const taper = async (i: HTMLInputElement, valeur: string) => {
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(i, valeur); i.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  beforeEach(() => {
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 3, en_attente: 2, retour_partiel: 1, completee: 0, arretee: 0, classee: 0, a_valider: 0, a_traiter: 3 },
        demandes: [demande(1, 'en_attente', { proprietaire: 'Hélène MARTIN', email: 'helene.martin@exemple.test', adresse: '12 rue de l’Église, 92400 COURBEVOIE', lotId: 436 }),
          demande(2, 'en_attente', { proprietaire: 'Paul DUPONT', email: 'p.dupont@exemple.test', adresse: '3 rue du Port, 92600 ASNIÈRES-SUR-SEINE', lotId: 9 }),
          demande(3, 'retour_partiel', { proprietaire: 'Zoé LÉGER', email: 'zoe@exemple.test', adresse: '8 avenue Foch, 75016 PARIS', lotId: 77 })] });
    }) as unknown as typeof fetch;
  });

  it('lettre après lettre : le MÊME champ, toujours sous le curseur ; aucune lecture du serveur ; le filtre et les compteurs suivent', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    const i = $('[data-cpls-recherche]') as HTMLInputElement;
    await act(async () => { i.focus(); });
    const lectures = gets.length;
    for (const v of ['h', 'he', 'hel', 'hele', 'helen', 'helene']) {
      await taper(i, v);
      await calmer();
      expect($('[data-cpls-recherche]'), v).toBe(i);
      expect(document.activeElement, v).toBe(i);
    }
    expect(gets.length).toBe(lectures);
    expect(lignesVues()).toEqual(['1']);
    expect(compteurs()).toEqual(['en_attente:1', 'retour_partiel:0', 'completee:0', 'classees:0', 'annulees:0']);
  });

  it('sans accents ni casse ; par propriétaire, adresse, e-mail ou bien ; plusieurs mots ; la croix vide et tout revient', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    const i = $('[data-cpls-recherche]') as HTMLInputElement;
    const cas: [string, string[]][] = [['HÉLÈNE', ['1']], ['leger', ['3']], ['asnieres', ['2']], ['eglise', ['1']], ['P.DUPONT@', ['2']], ['bien 77', ['3']],
      ['rue courbevoie', ['1']], ['rue paris', []]];
    for (const [v, attendu] of cas) { await taper(i, v); await calmer(); expect(lignesVues(), v).toEqual(attendu); }
    expect($('[data-cpls-aucun-resultat]').textContent).toBe('Aucune demande pour cette recherche.');
    await clic($('.vgp-recherche-effacer'));
    expect((($('[data-cpls-recherche]') as HTMLInputElement).value)).toBe('');
    expect(lignesVues()).toEqual(['1', '2', '3']);
    expect(compteurs()).toEqual(['en_attente:2', 'retour_partiel:1', 'completee:0', 'classees:0', 'annulees:0']);
  });
});

/* 🔴🔴 (Arno, 15/12/2026, après-midi) « Pourquoi j'ai des champs qui sont indiqués comme "remplis par l'agence" en cartouche vert alors qu'il n'y a aucune
   information en base et rien n'a été saisi ? » — l'état gardé en base est relu (`rempliAgence`, calculé par le serveur) */
describe('🔴🔴 (Arno, 15/12/2026, après-midi) « Complété par l’agence » seulement s’il l’est vraiment', () => {
  const ligne = (cle: string, libelle: string, rempliAgence: 'agence' | 'demande' | 'non_demande') => ({ cle, libelle, etat: 'rempli_agence', origine: 'agence',
    rempli_le: '2026-12-14T21:11:07Z', rempli_par: 'Relances automatiques', propose: null, valeur: null, prisEnCompte: false, prisLe: null, prisPar: null, rempliAgence });
  it('« Demandé » (avec « Compléter »), « Non demandé », « Complété par l’agence » : chacun selon ce qui a VRAIMENT eu lieu', async () => {
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 1, en_attente: 0, retour_partiel: 1, completee: 0, arretee: 0, classee: 0, a_valider: 0, a_traiter: 1 },
        demandes: [demande(2, 'retour_partiel', { champsDemandes: ['decompteAgo', 'etage'], aDemander: ['decompteAgo'], champs: [
          ligne('decompteAgo', 'Décompte : date de l’AGO qui l’a validé', 'demande'), ligne('agoProchaine', 'Prochaine AGO (si elle est connue)', 'non_demande'),
          { ...ligne('etage', 'Étage', 'agence'), valeur: '3' }] })] });
    }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    await clic($('[data-cpls-demande="2"] [data-vgp-deplier]'));
    const etat = (cle: string) => $(`[data-cpls-detail="2"] [data-cpls-champ="${cle}"] [data-cpls-etat]`).textContent?.trim();
    expect([etat('decompteAgo'), etat('agoProchaine'), etat('etage')]).toEqual(['○ Demandé', '– Non demandé', '✓ Complété par l’agence']);
    expect($('[data-cpls-detail="2"] [data-cpls-ouvrir-completer="decompteAgo"]')).not.toBeNull();
    expect($('[data-cpls-detail="2"] [data-cpls-ouvrir-completer="agoProchaine"]')).toBeNull();
  });
});

/* 🔴🔴 (Arno, 15/12/2026) « Suivi par destinataire : « Envoyé à <nom> le … » ; « Renvoyer à <nom> » en cas d'échec » ; « Mode Manuel : rien ne part à la
   réception ; sur l'écran Compléments […] bouton « Envoyer le décompte aux destinataires » » ; « Aucun destinataire → rien ne part, alerte sur l'écran Compléments ». */
describe('🔴🔴 (Arno, 15/12/2026) le décompte envoyé aux destinataires réglés, sur l’écran Compléments', () => {
  const COMPTABLE = { nom: '_TEST COMPTABLE', email: 'comptable.essai@exemple.test' };
  const SYNDIC = { nom: '_TEST SYNDIC', email: 'syndic.essai@exemple.test' };
  const envoi = (d: { nom: string; email: string }, etat: 'envoye' | 'echec', motif: string | null = null) => ({ ...d, etat, le: '2026-12-15T09:01:00.000Z', motif, automatique: true });
  const piece = (id: number, envois: unknown[]) => ({ id, demandeId: 7, reponseId: 70, cle: 'decompteAgo', nom: `_TEST décompte ${id}.pdf`, type: 'application/pdf', taille: 412000,
    recuLe: '2026-12-15T09:00:00.000Z', etat: 'a_ranger', chemin: null, nomDrive: null, lien: null, motif: null, le: null, envois });
  const decompte = { cle: 'decompteAgo', libelle: 'Décompte : date de l’AGO qui l’a validé', etat: 'propose', origine: null, rempli_le: '2026-12-15T09:00:00Z', rempli_par: null,
    propose: '12/06/2026', valeur: null, prisEnCompte: false, prisLe: null, prisPar: null };
  const rendre = async (pieces: unknown[], reglage: { automatique: boolean; destinataires: { nom: string; email: string }[] }) => {
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 1, en_attente: 0, retour_partiel: 1, completee: 0, arretee: 0, classee: 0, a_valider: 1, a_traiter: 1 },
        demandes: [demande(7, 'retour_partiel', { champsDemandes: ['decompteAgo'], aDemander: [], champs: [decompte], pieces })],
        envoiDecompte: { disponible: true, saisi: null, ...reglage } });
    }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
  };
  const textes = (sel: string) => [...document.querySelectorAll(sel)].map((e) => e.textContent);
  it('envoyé à chacun : « Envoyé à <nom> le … » par destinataire ; ni alerte, ni bouton', async () => {
    await rendre([piece(1, [envoi(COMPTABLE, 'envoye'), envoi(SYNDIC, 'envoye')])], { automatique: true, destinataires: [COMPTABLE, SYNDIC] });
    expect($('[data-cpls-demande="7"] [data-cpls-badge-ligne="envoi_echec"]')).toBeNull();
    expect($('[data-cpls-demande="7"] [data-cpls-badge-ligne="envoi_a_faire"]')).toBeNull();
    await clic($('[data-cpls-demande="7"] [data-vgp-deplier]'));
    expect(textes('[data-cpls-detail="7"] [data-cpls-piece-envoi]')).toEqual(['Envoyé à _TEST COMPTABLE le 15/12/2026 à 10h01', 'Envoyé à _TEST SYNDIC le 15/12/2026 à 10h01']);
    expect([$('[data-cpls-detail="7"] [data-cpls-renvoyer]'), $('[data-cpls-detail="7"] [data-cpls-envoi-decompte]')]).toEqual([null, null]);
    expect($('[data-cpls-envoi-aucun-destinataire]')).toBeNull();
  });
  it('en échec pour l’un : l’alerte sur la ligne, son motif en rouge, « Renvoyer à <nom> » — à lui seul', async () => {
    await rendre([piece(1, [envoi(COMPTABLE, 'envoye'), envoi(SYNDIC, 'echec', 'adresse refusée')])], { automatique: true, destinataires: [COMPTABLE, SYNDIC] });
    expect($('[data-cpls-demande="7"] [data-cpls-badge-ligne="envoi_echec"]').textContent).toBe('Décompte : envoi en échec');
    await clic($('[data-cpls-demande="7"] [data-vgp-deplier]'));
    expect($(`[data-cpls-detail="7"] [data-cpls-piece-envoi="echec"][data-cpls-destinataire="${SYNDIC.email}"]`).textContent)
      .toBe('Envoi à _TEST SYNDIC en échec le 15/12/2026 à 10h01 : adresse refusée');
    expect(textes('[data-cpls-detail="7"] [data-cpls-renvoyer]')).toEqual(['Renvoyer à _TEST SYNDIC']);
    await clic($(`[data-cpls-detail="7"] [data-cpls-renvoyer="${SYNDIC.email}"]`));
    expect(posts).toEqual([{ demandeId: 7, action: 'envoi_decompte', email: SYNDIC.email, cleIdempotence: expect.stringMatching(/^complement-envoi_decompte-/) }]);
  });
  it('MANUEL, rien encore : « Pas encore envoyé à <nom> », « Décompte à envoyer » sur la ligne, et « Envoyer le décompte aux destinataires » (son geste)', async () => {
    await rendre([piece(1, [])], { automatique: false, destinataires: [COMPTABLE, SYNDIC] });
    expect($('[data-cpls-demande="7"] [data-cpls-badge-ligne="envoi_a_faire"]').textContent).toBe('Décompte à envoyer');
    await clic($('[data-cpls-demande="7"] [data-vgp-deplier]'));
    expect(textes('[data-cpls-detail="7"] [data-cpls-piece-envoi="attente"]')).toEqual(['Pas encore envoyé à _TEST COMPTABLE', 'Pas encore envoyé à _TEST SYNDIC']);
    expect($('[data-cpls-detail="7"] [data-cpls-envoi-decompte="envoyer"]').textContent).toBe('Envoyer le décompte aux destinataires');
    await clic($('[data-cpls-detail="7"] [data-cpls-envoi-decompte="envoyer"]'));
    expect(posts).toEqual([{ demandeId: 7, action: 'envoi_decompte', cleIdempotence: expect.stringMatching(/^complement-envoi_decompte-/) }]);
  });
  it('AUCUN destinataire réglé : l’alerte en tête de l’écran ; sur le décompte, « parti à personne », aucun bouton', async () => {
    await rendre([piece(1, [])], { automatique: true, destinataires: [] });
    expect($('[data-cpls-envoi-aucun-destinataire]').textContent).toBe('Aucun destinataire n’est réglé pour l’envoi du décompte de charges : rien ne part (Location › Paramètres › Complément propriétaire).');
    await clic($('[data-cpls-demande="7"] [data-vgp-deplier]'));
    expect($('[data-cpls-detail="7"] [data-cpls-envoi-aucun]').textContent).toBe('Aucun destinataire n’est réglé : le décompte n’est parti à personne.');
    expect($('[data-cpls-detail="7"] [data-cpls-envoi-decompte]')).toBeNull();
  });
});

/* 🔴🔴 (Arno, 15/12/2026, 14h10) « lorsque l'on efface toutes les lettres, il faut que toutes les lignes de catégorie en dessous reprennent leur statut en une seule
   ligne (non déployées). Et je rappelle que lorsque l'on fait une recherche via ce moteur, il faut rechercher dans toutes les catégories du dessous, pas seulement
   dans la catégorie En attente comme aujourd'hui. » LA CAUSE : le navigateur annonce (« toggle ») aussi les ouvertures que la recherche provoque ; l'écran les
   prenait pour des gestes et les figeait. Ici le navigateur simulé les annonce comme le vrai (`annoncer`). */
describe('🔴🔴 (Arno, 15/12/2026, 14h10) les catégories suivent la recherche : dépliées où il y a un résultat, toutes repliées quand elle est vidée', () => {
  const taper = async (i: HTMLInputElement, valeur: string) => {
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(i, valeur); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await calmer();
  };
  const details = () => [...container.querySelectorAll('[data-cpls-categorie] details')] as HTMLDetailsElement[];
  const etat = () => Object.fromEntries([...container.querySelectorAll('[data-cpls-categorie]')].map((b) => [(b as HTMLElement).dataset.cplsCategorie, (b.querySelector('details') as HTMLDetailsElement).open]));
  /** Ce que fait le vrai navigateur après chaque ouverture ou fermeture d'un repli : il l'annonce, que la cause soit un geste ou la recherche. */
  const annoncer = async () => { await act(async () => { for (const d of details()) d.dispatchEvent(new Event('toggle')); }); await calmer(); };
  const TOUTES_REPLIEES = { en_attente: false, retour_partiel: false, completee: false, classees: false, annulees: false };
  beforeEach(() => {
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return ok(null); }
      gets.push(String(url));
      return ok({ disponible: true, compteurs: { total: 4, en_attente: 1, retour_partiel: 1, completee: 0, arretee: 0, classee: 1, a_valider: 0, a_traiter: 2 },
        demandes: [demande(1, 'en_attente', { proprietaire: 'Hélène MARTIN', email: 'helene.martin@exemple.test', adresse: '12 rue de l’Église, 92400 COURBEVOIE', lotId: 436 }),
          demande(3, 'retour_partiel', { proprietaire: 'Zoé LÉGER', email: 'zoe@exemple.test', adresse: '8 avenue Foch, 75016 PARIS', lotId: 77 }),
          demande(4, 'classee', { proprietaire: 'Hélène DURAND', email: 'h.durand@exemple.test', adresse: '5 rue Haute, 92400 COURBEVOIE', lotId: 78, classementMotif: 'Vendu' })] });
    }) as unknown as typeof fetch;
  });

  it('TOUTES les catégories : « Classées définitivement » aussi se déplie ; le focus reste ; effacé lettre à lettre : toutes repliées sur une ligne', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    expect(etat()).toEqual(TOUTES_REPLIEES);
    const i = $('[data-cpls-recherche]') as HTMLInputElement;
    await act(async () => { i.focus(); });
    for (const v of ['h', 'he', 'hel', 'hele', 'helen', 'helene']) { await taper(i, v); await annoncer(); expect(document.activeElement, v).toBe(i); }
    expect(etat()).toEqual({ en_attente: true, retour_partiel: false, completee: false, classees: true, annulees: false });
    for (const v of ['helen', 'hele', 'hel', 'he', 'h', '']) { await taper(i, v); await annoncer(); expect(document.activeElement, v).toBe(i); }
    expect(etat()).toEqual(TOUTES_REPLIEES);
    // une nouvelle recherche : les catégories qui ont un résultat se déplient de nouveau (rien n'a été figé)
    await taper(i, 'zoe'); await annoncer();
    expect(etat()).toEqual({ ...TOUTES_REPLIEES, retour_partiel: true });
  });

  it('la croix : toutes repliées ; un geste fait pendant la recherche ne vaut que jusqu’à la lettre suivante', async () => {
    await act(async () => { root.render(createElement(SuiviComplements)); }); await calmer();
    const i = $('[data-cpls-recherche]') as HTMLInputElement;
    await taper(i, 'courbevoie'); await annoncer();
    expect(etat()).toEqual({ ...TOUTES_REPLIEES, en_attente: true, classees: true });
    // l'utilisateur ouvre « Retour partiel » (sans résultat) : elle reste ouverte…
    const rp = container.querySelector('[data-cpls-categorie="retour_partiel"] details') as HTMLDetailsElement;
    await act(async () => { rp.open = true; rp.dispatchEvent(new Event('toggle')); }); await calmer();
    expect(etat().retour_partiel).toBe(true);
    // … jusqu'à la lettre suivante
    await taper(i, 'courbevoi'); await annoncer();
    expect(etat()).toEqual({ ...TOUTES_REPLIEES, en_attente: true, classees: true });
    await clic($('.vgp-recherche-effacer')); await annoncer();
    expect([i.value, etat()]).toEqual(['', TOUTES_REPLIEES]);
  });
});
