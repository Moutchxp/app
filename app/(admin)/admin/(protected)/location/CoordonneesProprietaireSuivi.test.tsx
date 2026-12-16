// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';

/**
 * 🔴🔴 Arno (16/12/2026, 10h21) — « Je veux que lorsque l'on déploie totalement une ligne propriétaire, on puisse aussi y voir les coordonnées du
 * propriétaire : téléphone et mail. » Location › Compléments, demande dépliée : dans le cadre résumé (État / Demandée / Relances / Bien), une colonne
 * « Propriétaire » — nom, téléphone(s), e-mail ; plusieurs copropriétaires : tous, le destinataire de la demande marqué ; téléphone en `tel:` ; e-mail :
 * la rédaction depuis gestion@ de la fiche du bien (le même module, un mail = un destinataire), sinon un lien mailto: simple. Rien d'autre ne change.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// les fenêtres de rédaction de la boîte Gestion : on retient ce qui s'y ouvre (le vrai module d'écriture, `useEcrireFlottant`, reste en place)
const ouvertes = vi.hoisted(() => ({ brouillons: [] as { a: string[] }[] }));
vi.mock('../gestion/FenetresRedaction', () => ({
  useFenetresRedaction: () => ({
    fenetres: [], brouillons: new Map(), fermetures: new Map(),
    ouvrirFenetre: (cle: string, b: { a: string[] }) => { ouvertes.brouillons.push(b); void cle; return null; },
    majBrouillon: vi.fn(), fermerLa: vi.fn(), demanderFermeture: vi.fn(), changerLEtat: vi.fn(),
  }),
  FenetresRedaction: () => null,
}));

import { SuiviComplements } from './SuiviComplements';

const json = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { 'Content-Type': 'application/json' } });
const coord = (id: number, sorte: 'telephone' | 'email', affichage: string, valeur = affichage) => ({ id, sorte, valeur, affichage, libelle: sorte === 'email' ? 'E-mail' : 'Mobile',
  typeAnnotation: null, note: null, absent: false });
const PAUL = { id: 1, nom: 'M. DUPONT Paul', destinataire: true, coordonnees: [coord(11, 'telephone', '06 41 41 41 41', '+33641414141'), coord(12, 'email', 'paul.dupont@exemple.test')] };
const CLAIRE = { id: 2, nom: 'Mme DUPONT Claire', destinataire: false, coordonnees: [coord(21, 'email', 'claire.dupont@exemple.test')] };
const demande = (proprietaires: unknown[] | undefined) => ({ id: 7, statut: 'en_attente', motifArret: null, classementMotif: null, lotId: 9, proprietaireId: 1,
  proprietaire: 'Paul DUPONT', email: 'paul.dupont@exemple.test', adresse: '3 rue du Port, 92400 COURBEVOIE', creeLe: '2026-12-05T10:00:00Z', creePar: 'collegue',
  dernierMailLe: null, relancesFaites: 1, relancesMax: 5, rythmeJours: 2, relancesActives: true, prochaineRelanceLe: '2026-12-18T09:00:00Z', champsDemandes: ['etage'],
  champs: [{ cle: 'etage', libelle: 'Étage', etat: 'demande', origine: null, rempli_le: null, rempli_par: null, propose: null, valeur: null, prisEnCompte: false, prisLe: null, prisPar: null }],
  historique: [], commentaires: [], aDemander: ['etage'], ...(proprietaires === undefined ? {} : { proprietaires }) });
const CONTEXTE = { schemaPret: true, peutEnvoyer: true, jetonPresent: true, signature: '— Gestion', signatureHtml: '', nomExpediteur: 'CRITERIMMO',
  adresseGestion: 'gestion@criterimmo.fr', delaiAnnulationS: 10, piecesDisponibles: false, htmlDisponible: false, classementDisponible: false, interneDisponible: false,
  corbeilleBrouillon: false };

let hote: HTMLDivElement; let racine: Root; let lues: string[]; let proprietaires: unknown[] | undefined; let peutEnvoyer: boolean;
beforeEach(() => {
  const adm = document.createElement('div'); adm.className = 'svv-adm-root'; document.body.appendChild(adm);
  lues = []; proprietaires = [PAUL]; peutEnvoyer = true; ouvertes.brouillons.length = 0;
  history.replaceState(null, '', '/admin/location/complements?demande=7');
  window.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    lues.push(`${init?.method ?? 'GET'} ${String(url)}`);
    if (String(url).startsWith('/api/admin/gestion/redaction')) return json({ ...CONTEXTE, peutEnvoyer });
    return json({ etat: 'ok', data: { disponible: true, compteurs: { total: 1, en_attente: 1, retour_partiel: 0, completee: 0, arretee: 0, classee: 0, a_valider: 0, a_traiter: 1 },
      demandes: [demande(proprietaires)] } });
  }) as unknown as typeof fetch;
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
});
afterEach(() => { act(() => racine.unmount()); document.body.innerHTML = ''; vi.restoreAllMocks(); history.replaceState(null, '', '/'); });
const calmer = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const monter = async (props: { droitGestion?: boolean } = {}) => { await act(async () => { racine.render(createElement(SuiviComplements, props)); }); await calmer(); };
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const colonne = () => $('[data-cpls-detail="7"] dl.cpls-entete [data-cpls-proprietaires]');

describe('la colonne « Propriétaire » du cadre résumé de la ligne dépliée', () => {
  it('un propriétaire avec téléphone ET e-mail : la 5ᵉ colonne du cadre, après État / Demandée / Relances / Bien ; nom, téléphone (tel:), e-mail ; aucune marque', async () => {
    await monter();
    const dl = $('[data-cpls-detail="7"] dl.cpls-entete')!;
    expect(dl.classList.contains('cpls-entete--proprietaires')).toBe(true);
    // rien d'autre ne change : les quatre groupes d'avant, dans leur ordre, puis le nouveau
    expect([...dl.querySelectorAll(':scope > div > dt')].map((x) => x.textContent)).toEqual(['État', 'Demandée', 'Relances', 'Bien', 'Propriétaire']);
    expect(dl.querySelector('a[href="/admin/location/bien/9"]')?.textContent).toBe('Ouvrir la fiche du bien');
    const c = colonne()!;
    expect(c.querySelector('.cpls-proprietaire-nom')?.textContent).toBe('M. DUPONT Paul');
    const appeler = c.querySelector('a[data-cpls-appeler]') as HTMLAnchorElement;
    expect(appeler.textContent).toBe('06 41 41 41 41');
    expect(appeler.getAttribute('href')).toBe('tel:+33641414141');
    // sans le droit Gestion : un lien mailto: simple, et le contexte d'écriture n'est PAS lu (sa route le refuserait)
    expect((c.querySelector('a[data-cpls-mailto]') as HTMLAnchorElement).getAttribute('href')).toBe('mailto:paul.dupont@exemple.test');
    expect(c.querySelector('[data-cpls-ecrire]')).toBeNull();
    expect(lues.some((l) => l.includes('/api/admin/gestion/redaction'))).toBe(false);
    expect(c.querySelector('[data-cpls-destinataire]')).toBeNull();
    expect([...c.querySelectorAll('.cpls-coord-titre')].map((x) => x.textContent)).toEqual(['Mobile', 'E-mail']);
  });

  it('un propriétaire SANS téléphone : son e-mail seulement, aucun lien tel:', async () => {
    proprietaires = [{ ...CLAIRE, destinataire: true }];
    await monter();
    const c = colonne()!;
    expect(c.querySelector('.cpls-proprietaire-nom')?.textContent).toBe('Mme DUPONT Claire');
    expect(c.querySelector('a[href^="tel:"]')).toBeNull();
    expect($$('[data-cpls-detail="7"] [data-cpls-coordonnee]').map((x) => x.getAttribute('data-cpls-coordonnee'))).toEqual(['email']);
  });

  it('deux copropriétaires : tous les deux, dans l’ordre reçu ; « destinataire de la demande » sur celui à qui elle a été envoyée, seulement', async () => {
    proprietaires = [{ ...PAUL, destinataire: false }, { ...CLAIRE, destinataire: true }];
    await monter();
    const c = colonne()!;
    expect(c.querySelector('dt')?.textContent).toBe('Propriétaires');
    expect([...c.querySelectorAll('[data-cpls-proprietaire]')].map((x) => x.querySelector('strong')?.textContent)).toEqual(['M. DUPONT Paul', 'Mme DUPONT Claire']);
    const marques = [...c.querySelectorAll('[data-cpls-destinataire]')];
    expect(marques.map((x) => x.getAttribute('data-cpls-proprietaire'))).toEqual(['2']);
    expect(marques[0]!.querySelector('.cpls-destinataire')?.textContent).toBe('destinataire de la demande');
    expect(c.querySelectorAll('a[href^="tel:"]')).toHaveLength(1);
    expect([...c.querySelectorAll('a[href^="mailto:"]')].map((a) => a.getAttribute('href'))).toEqual(['mailto:paul.dupont@exemple.test', 'mailto:claire.dupont@exemple.test']);
  });

  it('avec le droit Gestion : l’e-mail ouvre la rédaction depuis gestion@ de la fiche du bien — un mail, UN destinataire ; aucune requête d’écriture', async () => {
    proprietaires = [{ ...PAUL, destinataire: false }, { ...CLAIRE, destinataire: true }];
    await monter({ droitGestion: true });
    expect(lues.filter((l) => l === 'GET /api/admin/gestion/redaction')).toHaveLength(1);
    const ecrire = $('[data-cpls-detail="7"] [data-cpls-ecrire="claire.dupont@exemple.test"]')!;
    expect(ecrire.tagName).toBe('BUTTON');
    expect(ecrire.getAttribute('title')).toBe('Écrire depuis gestion@');
    expect($('[data-cpls-detail="7"] a[href^="mailto:"]')).toBeNull();
    await act(async () => { ecrire.click(); }); await calmer();
    expect(ouvertes.brouillons.map((b) => b.a)).toEqual([['claire.dupont@exemple.test']]);
    expect(lues.filter((l) => !l.startsWith('GET '))).toEqual([]);
  });

  it('avec le droit Gestion mais SANS le droit d’envoi : le lien mailto: simple, comme la fiche', async () => {
    peutEnvoyer = false;
    await monter({ droitGestion: true });
    expect((colonne()!.querySelector('a[data-cpls-mailto]') as HTMLAnchorElement).getAttribute('href')).toBe('mailto:paul.dupont@exemple.test');
    expect(colonne()!.querySelector('[data-cpls-ecrire]')).toBeNull();
  });

  it('rien de connu (ou une lecture d’avant) : pas de colonne, le cadre d’avant à l’identique', async () => {
    for (const p of [[], undefined]) {
      proprietaires = p;
      await monter();
      const dl = $('[data-cpls-detail="7"] dl.cpls-entete')!;
      expect(dl.className).toBe('cpls-entete');
      expect(colonne()).toBeNull();
      expect([...dl.querySelectorAll(':scope > div > dt')].map((x) => x.textContent)).toEqual(['État', 'Demandée', 'Relances', 'Bien']);
      act(() => racine.unmount()); racine = createRoot(hote);
    }
  });

  it('une coordonnée « retirée de l’export » le dit, une note du numéro reste sous lui ; ce qui n’est pas un numéro n’est pas un lien', async () => {
    proprietaires = [{ ...PAUL, coordonnees: [{ ...coord(31, 'telephone', 'poste 42'), note: null }, { ...coord(32, 'telephone', '01 45 45 45 45', '+33145454545'), libelle: 'Fixe',
      note: 'M. Moreau', absent: true }] }];
    await monter();
    const lignes = $$('[data-cpls-detail="7"] [data-cpls-coordonnee="telephone"]');
    expect(lignes[0]!.querySelector('a')).toBeNull();
    expect(lignes[0]!.textContent).toContain('poste 42');
    expect(lignes[1]!.querySelector('a')?.getAttribute('href')).toBe('tel:+33145454545');
    expect(lignes[1]!.querySelector('.cpls-coord-absent')?.textContent).toBe('retiré de l’export');
    expect(lignes[1]!.querySelector('.cpls-coord-note')?.textContent).toBe('M. Moreau');
  });
});

describe('le câblage', () => {
  it('la page passe le droit Gestion du compte ; la lecture du suivi porte la colonne ; la disposition suit la largeur du cadre', () => {
    expect(readFileSync('app/(admin)/admin/(protected)/location/complements/page.tsx', 'utf8')).toContain('<SuiviComplements droitGestion={gestion} />');
    const repo = readFileSync('app/lib/location/complement/suiviRepo.ts', 'utf8');
    expect(repo).toContain('await proprietairesDesDemandes(demandes.map((d) => ({ id: d.id, lotId: d.lotId, proprietaireId: d.proprietaireId })))');
    const css = readFileSync('app/(admin)/admin/(protected)/location/ProprietairesDemande.tsx', 'utf8').replace(/\s+/g, ' ');
    // la largeur du CADRE décide (requête de conteneur sur la ligne dépliée) : colonne à droite sur deux lignes, puis 5ᵉ colonne ; plus étroit, la grille d'avant
    expect(css).toContain('.cpls-detail{container:cpls-detail / inline-size}');
    expect(css).toContain('@container cpls-detail (min-width:640px){ .cpls-entete--proprietaires{grid-template-columns:repeat(2,minmax(0,1fr)) minmax(240px,.9fr);grid-template-rows:auto 1fr} .cpls-entete--proprietaires > .cpls-entete-proprietaires{grid-column:3;grid-row:1 / span 2} }');
    expect(css).toContain('@container cpls-detail (min-width:1000px){ .cpls-entete--proprietaires{grid-template-columns:repeat(4,minmax(0,1fr)) minmax(240px,1.3fr);grid-template-rows:none} .cpls-entete--proprietaires > .cpls-entete-proprietaires{grid-column:5;grid-row:1} }');
    // la grille d'avant, intacte (téléphone : une colonne, « Propriétaire » en dernier dans l'ordre du document)
    expect(readFileSync('app/(admin)/admin/(protected)/location/SuiviComplements.tsx', 'utf8'))
      .toContain('.cpls-entete{margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr))');
  });

  it('un e-mail long se coupe après « @ » (le texte du lien reste l’adresse entière)', async () => {
    await monter();
    const a = colonne()!.querySelector('a[data-cpls-mailto]')!;
    expect(a.innerHTML).toBe('paul.dupont@<wbr>exemple.test');
    expect(a.textContent).toBe('paul.dupont@exemple.test');
  });
});
