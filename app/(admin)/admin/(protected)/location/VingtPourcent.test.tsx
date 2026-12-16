// @vitest-environment jsdom
import { infosADemander as infosADemanderEcran } from '../../../../lib/location/mailVingtPourcent';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import type { DecompteRecu, SuiviVingtLu } from '../../../../lib/location/vingtPourcent';
import { nombreAPreparer, nombreRetards, nombreSansDate, nombreUrgences } from '../../../../lib/location/vingtPourcent';
import { API_MODULES_SUIVI } from '../../../../lib/suivis/modulesSuivis';
import { ENTETE_CONFIRMATION, requeteAConfirmer } from '../../../../lib/location/confirmationEnregistrement';

/* 🔴 (Arno, 05/12/2026, audit de la lenteur) les raccourcis lisent `?pastillesVingt=1` : les COMPTEURS calculés par le serveur sur la même lecture (`pastillesVingt`,
   sans les non-lus Gmail). Chaque simulation de ce fichier rend la lecture entière (`?vingtPourcent=1`) : la route légère y est traduite, avec les MÊMES fonctions
   pures que le serveur — toutes les assertions des pastilles restent celles d'avant. */
{
  // chaque simulation posée garde son rang : une simulation qui en enveloppe une autre (`const f = global.fetch; global.fetch = vi.fn(… f(u, i))`) la retrouve
  const pile: (typeof fetch)[] = [(async () => { throw new Error('fetch non simulé'); }) as unknown as typeof fetch];
  const couche = (k: number): typeof fetch => {
    const f = (async (u: string | URL | Request, init?: RequestInit) => {
      const url = String(u);
      if (!url.includes('pastillesVingt=1')) return pile[k]!(u, init);
      const r = await pile[k]!(url.replace('pastillesVingt=1', 'vingtPourcent=1'), init);
      const d = (await r.json()) as { etat?: string; data?: SuiviVingtLu };
      if (d.etat !== 'ok' || d.data === undefined) return new Response(JSON.stringify(d), { status: r.status, headers: { 'Content-Type': 'application/json' } });
      return new Response(JSON.stringify({ etat: 'ok', data: { copros: nombreSansDate(d.data), urgences: nombreUrgences(d.data), retards: nombreRetards(d.data), aPreparer: nombreAPreparer(d.data) } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as unknown as typeof fetch;
    Object.defineProperty(f, 'mock', { get: () => (pile[k] as unknown as { mock?: unknown }).mock });
    return f;
  };
  Object.defineProperty(globalThis, 'fetch', { configurable: true, get: () => couche(pile.length - 1), set: (f: typeof fetch) => { pile.push(f); } });
}

/** 🔴 Arno (23/11/2026) — « 20 % à restituer » : l'écran (point 3) et ses accès (point 4), routes simulées : rien n'est écrit, rien ne part. */
const fiche = vi.fn();
vi.mock('../gestion/FicheCopropriete', () => ({
  FicheCopropriete: (p: { immeuble?: string | null; onFerme: () => void }) => { fiche(p); return createElement('button', { 'data-stub-fiche': p.immeuble ?? '', onClick: p.onFerme }, 'fermer'); },
}));
// 🔴 (25/11/2026) « Envoyer un mail » : le module d'envoi (Redaction) et la lecture des adresses du bien, doublés — rien ne part, rien n'est lu
const redaction = vi.fn();
vi.mock('../gestion/Redaction', () => ({
  Redaction: (p: { brouillon: { a: string[] }; fermetureDemandee?: number; onFerme: () => void; onChange: (b: unknown) => void }) => {
    redaction(p);
    return createElement('div', { 'data-stub-redaction': (p.brouillon.a ?? []).join(','), 'data-fermeture': p.fermetureDemandee ?? 0 },
      createElement('button', { 'data-stub-fermer': '', onClick: p.onFerme }, 'fermer'),
      createElement('button', { 'data-stub-deux-locataires': '', onClick: () => p.onChange({ ...p.brouillon, a: ['alice@exemple.test', 'leo@exemple.test'] }) }, 'deux'));
  },
}));
const nouveauDepuisLeBien = vi.fn();
vi.mock('../../../../lib/gestion/nouveauMessageBien', () => ({
  brouillonNouveauDepuisLeBien: async (base: Record<string, unknown>, bien: unknown) => {
    nouveauDepuisLeBien(bien);
    return { ...base, cibles: [{ sorte: 'lot', cle: 'L1', id: 1, libelle: '1 rue A' }], appel: { formule: 'Bonjour Madame, Monsieur,', civilites: {} },
      // 🔴 (25/11/2026) les propositions du bien : un contact du syndic, un propriétaire (adresse propre)
      suggestionsBien: [{ cle: 'clients', titre: 'Clients', lignes: [{ adresse: 'jean@exemple.test', nom: 'Jean DURAND', role: 'Propriétaire', ton: 'proprietaire', propre: true, civilite: null, nomFamille: null }] },
        { cle: 'immeuble', titre: 'Immeuble', lignes: [{ adresse: 'syndic@exemple.test', nom: 'Cabinet X', role: 'Syndic', ton: 'syndic', propre: true, civilite: null, nomFamille: null }] }] };
  },
}));
const { CSS_VINGT_POURCENT, EcranVingtPourcent } = await import('./VingtPourcent');
const { texteConfirmationRestitution } = await import('../../../../lib/location/vingtPourcent');
const { BoutonVingtPourcent } = await import('./BoutonVingtPourcent');
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
/**
 * 🔴🔴 (Arno, 16/12/2026, 17h18) le cadre d'une ligne, SIX cases dans cet ordre : « 1. date de sortie, 2. date de clôture d'exercice, 3. date d'exercice
 * concerné, 4. dernière AGO, 5. prochaine AGO, 6. montant retenu » (avant, 15h48 : clôture, dernière, prochaine, puis l'exercice)
 */
const CADRE_17_18 = ['Date de sortie', 'Date de clôture d’exercice', 'Exercice concerné', 'Dernière AGO', 'Prochaine AGO', 'Montant retenu (20 %)'];
/** la valeur d'une case (sa ligne de valeur seule : ni la note, ni l'action), espaces normalisés */
const valeurCase = (r: Element, cle: string): string | undefined => r.querySelector(`[data-vgp-case="${cle}"] [data-vgp-case-valeur]`)?.textContent?.replace(/\s+/g, ' ').trim();

const LU: SuiviVingtLu = {
  aujourdhui: '2026-11-23',
  manquantes: [{ cle: 'copro-20', coproprieteId: 20, libelle: 'Copro B', immeuble: 'b', lotId: 2, manque: ['derniere_ago', 'arrete'], locataires: ['MARTIN Paul', 'MARTIN Léa'] }],
  lignes: [
    { sortieId: 5, lotId: 1, locataires: ['DUPONT Alice'], logement: '1 rue A, 92800 Puteaux', dateSortie: '2026-11-15', valideLe: '2026-11-20',
      copropriete: { id: 10, libelle: 'Copro A', aRattacher: false }, arrete: { jour: 31, mois: 12 },
      suivi: { etat: 'ok', exercice: '2026-12-31', ago: { date: '2027-03-25', statut: 'projetee' }, incertaine: false, limite: '2027-04-25', alerte: 'a_venir', joursRestants: 153 } },
    { sortieId: 7, lotId: 3, locataires: ['DURAND Léo'], logement: null, dateSortie: '2026-01-10', valideLe: '2026-01-12',
      copropriete: { id: 30, libelle: 'Copro C', aRattacher: false }, arrete: null,
      // 🔴 (25/11/2026, nouvelle règle d'Arno) en « Urgence » : AGO (provisoire) le 01/11, 23e jour le 23/11, date limite 01/12 non dépassée
      suivi: { etat: 'ok', exercice: null, ago: { date: '2026-11-01', statut: 'officielle' }, incertaine: true, limite: '2026-12-01', alerte: 'proche', joursRestants: 8 } },
    { sortieId: 6, lotId: 2, locataires: ['MARTIN Paul', 'MARTIN Léa'], logement: '2 rue B', dateSortie: '2026-10-01', valideLe: '2026-10-02',
      copropriete: { id: 20, libelle: 'Copro B', aRattacher: false }, arrete: null, suivi: { etat: 'sans_ago', exercice: null, mention: 'Dernière AGO inconnue' } },
  ],
};
/** 🔴 (25/11/2026) une ligne « Alerte restitution en retard » : AGO OFFICIELLE (arrêté connu), date limite dépassée. */
const RETARD = { ...LU.lignes[1], sortieId: 8, lotId: 8, locataires: ['RETARD Rémi'], logement: '8 rue R', arrete: { jour: 31, mois: 12 }, cleCopro: 'copro-30',
  suivi: { etat: 'ok' as const, exercice: '2025-12-31', ago: { date: '2026-09-15', statut: 'officielle' as const }, incertaine: false, limite: '2026-10-15', alerte: 'depassee' as const, joursRestants: -39 } };
/** Un bien SANS copropriété, sans aucune date (« Dates / copropriétés manquantes »). */
const SANS_COPRO_MANQ = { cle: 'immeuble-c', coproprieteId: null, libelle: '9 rue C', immeuble: 'c', lotId: 9, manque: ['derniere_ago' as const, 'arrete' as const], locataires: ['SANS Copro'] };
const SANS_COPRO = { ...LU.lignes[2], sortieId: 9, lotId: 9, locataires: ['SANS Copro'], logement: '9 rue C', copropriete: null, cleCopro: 'immeuble-c', immeuble: 'c' };
let container: HTMLDivElement; let root: Root; let lectures: string[]; let donnees: SuiviVingtLu;
/**
 * 🔴🔴 (Arno, 06/12/2026) LES LECTURES DE L'ÉCRAN, SANS CELLE DE L'ÉTAT DES MODULES — chaque simulation de `fetch` note ses lectures par ICI.
 * `InterrupteurModule.tsx` partage UNE lecture de `/api/admin/suivis/modules` entre tous les boutons d'une page et ne la refait que si elle a
 * plus d'une seconde. Elle part donc, ou non, selon ce qui s'est joué AVANT : une épreuve jouée seule la voit toujours ; dans le fichier
 * entier, seulement si la précédente date de plus d'une seconde. Six épreuves comptaient TOUTES les lectures (« la liste se relit » : 2) et
 * dépendaient ainsi de l'ordre et de la vitesse de la machine — rouges à tous les coups jouées seules, rouges par intermittence en suite
 * entière (constaté le 06/12/2026). L'état des modules se lit à part (il a ses propres épreuves) : il n'est jamais noté ici, et « 2 » veut
 * dire, partout et toujours, deux lectures du suivi.
 */
const noter = (u: string | URL | Request): void => { const url = String(u); if (!url.startsWith(API_MODULES_SUIVI)) lectures.push(url); };
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); lectures = []; donnees = LU; fiche.mockClear();
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    expect(init?.method ?? 'GET').toBe('GET'); // LECTURE SEULE
    noter(u);
    // 🔴 (Arno, 30/11/2026) « ce qui manque » à une sortie : la réponse du serveur, par LA fonction de l'écran (`infosADemander`) sur la ligne
    const infos = /vingtInfos=(\d+)/.exec(String(u));
    if (infos !== null) {
      const l = donnees.lignes.find((x) => x.sortieId === Number(infos[1]));
      return { status: 200, json: async () => (l === undefined ? { etat: 'inconnu' } : { etat: 'ok', data: infosADemanderEcran(l) }) } as Response;
    }
    return { status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); }); };
const rendre = async (el: ReturnType<typeof createElement>) => { await act(async () => { root.render(el); }); await calmer(); };

describe('point 3 — l’écran « 20 % à restituer »', () => {
  it('lit la route qu’on lui donne ; « Dates / copropriétés manquantes » EN TÊTE : copropriété, ce qui manque, locataires, « Compléter la fiche Copropriété »', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis' }));
    // (02/12/2026, 10h34) l'état des modules se lit à part (`/api/admin/suivis/modules`) : la lecture du suivi est la première des autres
    expect(lectures.filter((u) => !u.includes('/suivis/modules'))[0]).toMatch(/^\/api\/admin\/gestion\/preavis\?vingtPourcent=1/);
    const blocs = [...container.querySelectorAll('section')].map((s) => s.getAttribute('aria-label'));
    // 🔴 Arno (24/11/2026) — cinq catégories exclusives, dans cet ordre (« Dates / copropriétés manquantes » toujours en tête)
    // 🔴 Arno (25/11/2026) — l'ancienne « Alerte du lundi » est remplacée par « Alerte restitution en retard », absente ici (personne en retard)
    expect(blocs).toEqual(['Dates / copropriétés manquantes', 'Urgence', 'AGO passée — restitution à faire', 'AGO < 1 mois – À préparer', 'AGO > 1 mois – En attente', 'Restitutions faites']);
    const m = container.querySelector('[data-vgp-manque="copro-20"]')!;
    expect(m.textContent).toContain('Copro B');
    // 🔴 (Arno, 24/11/2026, 23h40) un bloc de trois lignes : l'immeuble, les locataires concernés, ce qui manque (orange)
    expect(m.querySelector('[data-vgp-ce-qui-manque]')?.textContent).toBe('Manque : dernière AGO et arrêté des comptes');
    expect(m.querySelector('[data-vgp-locataires]')?.textContent).toBe('MARTIN Paul, MARTIN Léa');
  });
  it('« Compléter la fiche Copropriété » ouvre LA fenêtre de la fiche (même composant que l’annuaire) ; à sa fermeture, la liste se relit', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await act(async () => { (container.querySelector('[data-vgp-completer="copro-20"]') as HTMLButtonElement).click(); });
    expect(fiche).toHaveBeenCalledWith(expect.objectContaining({ immeuble: 'b' }));
    donnees = { ...LU, manquantes: [], lignes: [LU.lignes[0]] }; // la fiche complétée : plus rien ne manque
    await act(async () => { (container.querySelector('[data-stub-fiche]') as HTMLButtonElement).click(); });
    await calmer();
    expect(lectures).toHaveLength(2);
    // 🔴 (Arno, 25/11/2026, 10h14) plus rien à compléter : le bloc n'apparaît plus (avant : « Toutes les copropriétés concernées ont… »)
    expect(container.querySelector('[data-vgp-manquantes]')).toBeNull();
  });
  it('chaque locataire : logement, copropriété, sortie, exercice, AGO qui compte (projetée / officielle, incertaine), limite, alerte EN MOTS', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const a = container.querySelector('[data-vgp-sortie="5"]')!;
    expect(a.textContent).toContain('1 rue A, 92800 Puteaux');
    // 🔴 (Arno, 24/11/2026, 23h16) deux lignes + détail : l'arrêté a sa rubrique dans le détail ; l'AGO est sur la ligne, en court
    // 🔴🔴 (Arno, 16/12/2026, 15h48, point 3) l'exercice ET l'AGO qui concerne la restitution ; 🔴🔴 (17h18) sur deux lignes courtes, « estimée » en petit
    expect(valeurCase(a, 'exercice')).toBe('Clos le 31/12/2026 → AGO du 25/03/2027 estimée');
    expect(a.querySelector('[data-vgp-exercice] [data-vgp-estimee]')?.textContent).toBe('estimée');
    expect(a.querySelector('[data-vgp-arrete]')).toBeNull(); // 🔴 (25/11/2026) rubrique retirée : doublon de « Exercice clos le … »
    expect(a.querySelector('[data-vgp-ago]')?.textContent).toBe('AGO vers mars 2027 (projetée)');
    // 🔴 (Arno, 24/11/2026, 23h40) la date limite et son compte à rebours sur la 3e ligne ; le détail ne les répète plus
    expect(a.querySelector('[data-vgp-limite]')?.textContent).toBe('Restitution au plus tard le 25/04/2027 AG dans 122 jours');
    expect(a.querySelector('[data-vgp-alerte-texte]')).toBeNull();
    const c = container.querySelector('[data-vgp-sortie="7"]')!;
    expect(c.getAttribute('data-vgp-alerte')).toBe('proche');
    expect(c.querySelector('[data-vgp-ago]')?.textContent).toBe('AGO 01/11/2026 (officielle)');
    expect(c.querySelector('[data-vgp-incertaine]')?.textContent).toBe('date provisoire — arrêté manquant');
    expect(c.querySelector('[data-vgp-limite]')?.textContent).toBe('Restitution au plus tard le 01/12/2026 J-8');
    // sans date : la sortie 6 n'a de ligne que dans le détail du bloc de sa copropriété (« Dates / copropriétés manquantes »)
    expect(container.querySelector('[data-vgp-sortie="6"]')).toBeNull();
    // 🔴 (Arno, 30/11/2026, 20h42) seul de son bloc : l'encadré des autres catégories dit le manque (« Aucune AGO officielle »)
    // 🔴🔴 (Arno, 16/12/2026, 17h18) « Valeur manquante : « À renseigner » en orange […], jamais un long texte qui casse la case » (avant : « Aucune AGO officielle »)
    expect(container.querySelector('[data-vgp-concerne="6"] [data-vgp-derniere-ago] [data-vgp-date-valeur]')?.textContent).toBe('À renseigner');
  });
});

describe('point 4 — les accès : colonne de gauche de la Gestion et accueil Location avec pastille', () => {
  it('la pastille ROUGE dit le total des alertes (🔴 26/11 : 2 locataires sans date + DURAND Léo en urgence) ; le bouton ouvre la pleine page', async () => {
    await rendre(createElement(BoutonVingtPourcent));
    const b = container.querySelector('a[data-bouton-vingt-pourcent]')!;
    expect(b.getAttribute('href')).toBe('/admin/location/vingt-pourcent');
    expect(b.querySelector('[data-pastille-vingt-total]')?.textContent).toBe('3');
    expect(lectures[0]).toMatch(/^\/api\/admin\/location\?vingtPourcent=1/);
  });
  it('AUCUNE pastille à 0', async () => {
    donnees = { ...LU, manquantes: [], lignes: LU.lignes.filter((l) => l.sortieId === 5) }; // ni urgence, ni retard, ni locataire sans date
    await rendre(createElement(BoutonVingtPourcent));
    expect(container.querySelector('a[data-bouton-vingt-pourcent]')).not.toBeNull();
    expect(container.querySelector('[data-pastille-vingt-total]')).toBeNull();
  });
  it('accueil Location : le bouton est dans la zone « actions » de la ligne de titre, rien d’autre ne change', () => {
    const page = readFileSync('app/(admin)/admin/(protected)/location/page.tsx', 'utf8');
    // 🔴 (Arno, 27/11/2026, 23h30) le titre porte le nombre de lots vacants ; le bouton « 20 % à restituer » reste dans la zone « actions » (il ne bouge pas)
    // 🔴 (Arno, 01/12/2026) « Entretiens » s'ajoute juste après, sur la même ligne de titre (rien d'autre ne change)
    expect(page).toContain('<FournisseurRaccourcis valeurs={raccourcis}><BoutonVingtPourcent seulementActif /><BoutonEntretiens seulementActif /><BoutonSuivi suivi="assurance_locataire" seulementActif /><BoutonSuivi suivi="assurance_pno" seulementActif /><BoutonSuivi suivi="taxe_fonciere" seulementActif /><BoutonComplements /></FournisseurRaccourcis>'); // 🔴 (21h28) + les trois suivis, après « Entretiens » ; 🔴 (05/12/2026) seulement les suivis actifs, + « Compléments propriétaires »
    expect(page).toContain('<EnTetePage titre={vacants === null ? titreLocation(null)');
    expect(page).toContain('<AccueilLocation gestion={gestion} />');
    expect(readFileSync('app/(admin)/admin/(protected)/location/vingt-pourcent/page.tsx', 'utf8')).toContain('<PageVingtPourcent />');
  });
  it('colonne de gauche de la Gestion : « 20 % à restituer » JUSTE SOUS « Préavis », avant « Syndics » ; l’ordre des autres est gardé', () => {
    const s = readFileSync('app/(admin)/admin/(protected)/gestion/PleinEcranBoite.tsx', 'utf8');
    const i = (x: string) => s.indexOf(x);
    expect(i('data-raccourci="taches"')).toBeLessThan(i('data-raccourci="preavis"'));
    expect(i('data-raccourci="preavis"')).toBeLessThan(i('data-raccourci="vingt-pourcent"'));
    expect(i('data-raccourci="vingt-pourcent"')).toBeLessThan(i('{onSyndics && ('));
    const g = readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8');
    // 🔴 (02/12/2026, 01h16) ouvert depuis la colonne de la boîte : elle reste à gauche (`col: 'boite'`)
    expect(g).toContain("onVingtPourcent={() => { setPanneau(null); aller({ ...ETAT_DEFAUT, ecran: 'vingt_pourcent', col: 'boite' }); }}");
    expect(g).toContain('<EcranVingtPourcent api={API_PREAVIS_GESTION}');
  });
});

describe('🔴 Arno (23/11/2026) — « Bien sans copropriété » dans « Dates / copropriétés manquantes » (compté dans la pastille)', () => {
  it('l’étiquette « Bien sans copropriété », le lien pour créer la fiche ; la pastille le compte', async () => {
    donnees = { ...LU, manquantes: [...LU.manquantes, SANS_COPRO_MANQ], lignes: [...LU.lignes, SANS_COPRO] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const m = container.querySelector('[data-vgp-manque="immeuble-c"]')!;
    expect(m.querySelector('[data-vgp-bien-sans-copro]')?.textContent).toBe('Bien sans copropriété');
    expect(m.querySelector('[data-vgp-completer]')).not.toBeNull();
    act(() => root.unmount()); root = createRoot(container);
    await rendre(createElement(BoutonVingtPourcent));
    expect(container.querySelector('[data-pastille-vingt-total]')?.textContent).toBe('4'); // 🔴 26/11 : 3 locataires sans date (MARTIN ×2, SANS Copro) + DURAND Léo en urgence
  });
});

/** 🔴🔴 Arno (24/11/2026) — les catégories exclusives : un locataire = une catégorie ; titre + compteur, repliable ; jours restants. */
describe('🔴🔴 Arno (24/11/2026) — les cinq catégories de l’écran', () => {
  const ligne = (sortieId: number, ago: string, limite: string, joursRestants: number, statut: 'officielle' | 'projetee' = 'projetee') => ({
    sortieId, lotId: sortieId, locataires: [`LOC ${sortieId}`], logement: `${sortieId} rue Test`, dateSortie: '2026-01-15', valideLe: '2026-01-20',
    copropriete: { id: 50, libelle: 'Copro OK', aRattacher: false }, arrete: { jour: 31, mois: 12 }, cleCopro: 'copro-50',
    suivi: { etat: 'ok' as const, exercice: '2025-12-31', ago: { date: ago, statut }, incertaine: false, limite, alerte: 'a_venir' as const, joursRestants } });
  it('chaque ligne dans UNE catégorie, compteurs, « Date limite dépassée de N jours » en rouge ; « Dates / copropriétés manquantes » garde la ligne complète sous sa copropriété', async () => {
    donnees = { ...LU, lignes: [...LU.lignes,
      ligne(11, '2026-09-01', '2026-10-01', -53), // 🔴 (25/11, nouvelle règle) limite dépassée, AGO projetée : « Alerte »
      ligne(12, '2026-11-10', '2026-12-10', 16), // AGO passée
      ligne(13, '2026-12-10', '2027-01-10', 47, 'projetee'), // à préparer (AG dans 16 jours)
      ligne(14, '2026-12-12', '2027-01-12', 50, 'officielle'), // à préparer (officielle à 19 jours ; 🔴 25/11 : plus de « lointaine »)
    ] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const dans = (cat: string) => [...container.querySelectorAll(`[data-vgp-categorie="${cat}"] [data-vgp-sortie]`)].map((x) => Number(x.getAttribute('data-vgp-sortie')));
    // 🔴 (Arno, 25/11/2026) DURAND Léo (7) : arrêté manquant, date PROVISOIRE, 23e jour après l'AGO, limite non dépassée → « Urgence » ;
    //    11 : date limite dépassée → « Alerte », même sur une AGO projetée (choix d'Arno)
    expect(dans('retard')).toEqual([11]);
    expect(dans('urgence')).toEqual([7]);
    expect(dans('ag_passee')).toEqual([12]);
    expect(dans('a_preparer')).toEqual([13, 14]);
    expect(dans('en_attente')).toEqual([5]);
    expect([...container.querySelectorAll('[data-vgp-categorie="manquantes"] [data-vgp-concerne]')].map((x) => [x.getAttribute('data-vgp-concerne'), x.getAttribute('data-vgp-concerne-categorie')]))
      .toEqual([['6', 'manquantes']]); // Copro B (6, sans date) ; Copro C n'est pas dans les copropriétés lues ici (épreuve dédiée plus bas)
    // un locataire n'apparaît qu'une fois sur tout l'écran
    expect(container.querySelectorAll('[data-vgp-sortie="7"]')).toHaveLength(1);
    // 🔴🔴 (Arno, 26/11/2026) « Dates / copropriétés manquantes » compte des LOCATAIRES, comme les autres : MARTIN Paul et MARTIN Léa (sortie 6)
    // 🔴 (25/11, nouvelle règle) « Alerte » apparaît (11) : manquantes, retard, urgence, AGO passée, à préparer, en attente
    expect([...container.querySelectorAll('[data-vgp-categorie] > details > summary [data-vgp-compteur]')].map((x) => x.textContent)).toEqual(['2', '1', '1', '1', '2', '1']);
    // 🔴 (Arno, 25/11/2026) « par défaut toutes les lignes de chaque catégorie sont fermées » : les catégories aussi (épreuve dédiée plus bas)
    expect(container.querySelectorAll('[data-vgp-categorie] > details[open]')).toHaveLength(0);
    const u = container.querySelector('[data-vgp-sortie="11"] [data-vgp-rebours]')!;
    expect([u.textContent, u.className]).toEqual(['Dépassé de 53 jours', 'vgp-rebours vgp-rebours--rouge']);
    expect(container.querySelector('[data-vgp-sortie="12"] [data-vgp-rebours]')?.textContent).toBe('J-16');
    const d = container.querySelector('[data-vgp-categorie="urgence"] [data-vgp-sortie="7"]')!;
    expect(d.querySelector('[data-vgp-rebours]')?.textContent).toBe('J-8');
    expect(d.querySelector('[data-vgp-incertaine]')?.textContent).toBe('date provisoire — arrêté manquant');
  });
});

/** 🔴🔴 Arno (24/11/2026) — « Restitution faite » (fenêtre, POST vers la route de la Location) et « Restitutions faites (N) » repliée, avec « Annuler ». */
describe('🔴🔴 Arno (24/11/2026) — « Restitution faite » et « Restitutions faites »', () => {
  let posts: Record<string, unknown>[];
  beforeEach(() => {
    posts = [];
    donnees = { ...LU, restitutionDisponible: true, faites: [{ id: 9, sortieId: 3, locataires: ['FAIT Jean'], logement: '3 rue F', dateSortie: '2026-01-01', date: '2026-11-02',
      montantRestitue: 312.5, montantRetenuCharges: 40, commentaire: 'Virement _TEST', par: 'Arno Test', le: '2026-11-02 10:15' }] };
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'POST') { posts.push(JSON.parse(String(init?.body)) as Record<string, unknown>); return { status: 200, json: async () => ({ etat: 'ok', data: { id: 1 } }) } as Response; }
      noter(u);
      return { status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
  });
  const saisir = (el: HTMLInputElement | HTMLTextAreaElement, v: string) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  it('chaque ligne a « Restitution faite » ; la fenêtre vérifie la saisie, puis envoie à la route de la Location ; la liste se relit', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis' }));
    expect(container.querySelectorAll('[data-vgp-restituer]')).toHaveLength(2); // les lignes datées
    expect(container.querySelectorAll('[data-vgp-restituer-concerne]')).toHaveLength(1); // et, dans « Dates / copropriétés manquantes », chaque locataire concerné
    await act(async () => { (container.querySelector('[data-vgp-restituer="5"]') as HTMLButtonElement).click(); });
    const f = container.querySelector('[data-fenetre-restitution="5"]')!;
    expect((f.querySelector('[data-restitution-date]') as HTMLInputElement).value).toBe('2026-11-23');
    // montant manquant : refus à l'écran, rien n'est envoyé
    await act(async () => { (f.querySelector('[data-restitution-enregistrer]') as HTMLButtonElement).click(); });
    expect(f.querySelector('[data-restitution-refus]')?.textContent).toContain('Indiquez le montant restitué');
    expect(posts).toEqual([]);
    // 🔴 (22h06) les 20 % retenus (inconnus ici) d'abord ; le montant restitué se préremplit au même montant
    await act(async () => { saisir(f.querySelector('[data-restitution-vingt]') as HTMLInputElement, '312,50'); });
    expect((f.querySelector('[data-restitution-montant]') as HTMLInputElement).value).toBe('312,50');
    await act(async () => { saisir(f.querySelector('[data-restitution-commentaire]') as HTMLTextAreaElement, 'Virement _TEST'); });
    await act(async () => { (f.querySelector('[data-restitution-enregistrer]') as HTMLButtonElement).click(); }); await calmer();
    // 🔴 (25/11/2026) la confirmation d'abord : rien n'est écrit avant « Confirmer la restitution »
    expect(posts).toEqual([]);
    await act(async () => { (container.querySelector('[data-confirmation-confirmer]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ action: 'restitution-20-faite', sortieId: 5, date: '2026-11-23', montantRestitue: '312,50', montantVingt: '312,50', motifDifference: '', commentaire: 'Virement _TEST' }]);
    expect((global.fetch as unknown as { mock: { calls: [string, RequestInit | undefined][] } }).mock.calls.find(([, i]) => i?.method === 'POST')?.[0]).toBe('/api/admin/location');
    expect(container.querySelector('[data-fenetre-restitution]')).toBeNull();          // aucun mail à envoyer (Location) : elle se ferme
    expect(lectures.filter((u) => !u.includes('partenairesRestitution'))).toHaveLength(2);
  });
  it('« Restitutions faites (1) » repliée en bas de page : la restitution, puis « Annuler » → confirmation → POST d’annulation', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const blocs = [...container.querySelectorAll('section')].map((s) => s.getAttribute('aria-label'));
    expect(blocs.at(-1)).toBe('Restitutions faites'); // 🔴 (25/11/2026) la dernière, l'alerte du lundi étant passée en deuxième
    const d = container.querySelector('[data-vgp-faites] > details') as HTMLDetailsElement;
    expect(d.open).toBe(false);
    expect(d.querySelector('summary')?.textContent).toBe('Restitutions faites (1)');
    expect(d.querySelector('[data-vgp-faite-montant]')?.textContent).toBe('312,50 €');
    expect(d.querySelector('[data-vgp-faite-retenu]')?.textContent).toBe('40,00 €');
    await act(async () => { (d.querySelector('[data-vgp-annuler="9"]') as HTMLButtonElement).click(); });
    expect(posts).toEqual([]);
    await act(async () => { (d.querySelector('[data-vgp-annuler-oui="9"]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ action: 'restitution-20-annuler', restitutionId: 9 }]);
    expect(lectures).toHaveLength(2);
    // 🔴 (Arno, 16/12/2026, 17h18, réponse 3 : seules les dates et le montant changent) « Annuler » une restitution garde la fenêtre de l'hôte des confirmations
    const appel = (global.fetch as unknown as { mock: { calls: [string, RequestInit | undefined][] } }).mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(new Headers(appel[1]!.headers).get(ENTETE_CONFIRMATION)).toBeNull();
    expect(requeteAConfirmer(appel[0], 'POST', appel[1]!.body, new Headers(appel[1]!.headers))).not.toBeNull();
  });
});

/** 🔴 Arno (24/11/2026) — le MODE ESSAI de l'alerte du lundi : une LECTURE (GET), le mail tel qu'il partirait, rien n'est envoyé. */
describe('🔴 Arno (24/11/2026) — le mode essai de l’alerte par mail (🔴 25/11 : dans « Alerte restitution en retard »)', () => {
  it('« Voir le mail tel qu’il partirait » lit la route de l’écran (GET ?alerteVingtEssai=1) et montre l’objet et le texte ; aucun envoi', async () => {
    const methodes: string[] = [];
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      methodes.push(init?.method ?? 'GET'); noter(u);
      if (String(u).includes('alerteVingtEssai=1')) return { status: 200, json: async () => ({ etat: 'ok', data: { etat: 'essai', mail: { a: ['gestion@exemple.test'], objet: '[Urgent] 20 % à restituer — 1 locataire', texte: 'Bonjour,\n\n- LOC 1', nombre: 1 } } }) } as Response;
      return { status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
    donnees = { ...LU, lignes: [...LU.lignes, RETARD] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis' }));
    expect(container.querySelector('[data-vgp-categorie="retard"] [data-vgp-alerte-essai]')).not.toBeNull();
    await act(async () => { (container.querySelector('[data-vgp-alerte-essai]') as HTMLButtonElement).click(); }); await calmer();
    expect(lectures.at(-1)).toBe('/api/admin/gestion/preavis?alerteVingtEssai=1');
    expect(methodes.every((m) => m === 'GET')).toBe(true);
    expect(container.querySelector('[data-vgp-alerte-objet]')?.textContent).toBe('[Urgent] 20 % à restituer — 1 locataire');
    expect(container.querySelector('[data-vgp-alerte-texte-mail]')?.textContent).toContain('- LOC 1');
  });
});

/** 🔴🔴 Arno (24/11/2026) — la seconde pastille : les locataires en « Urgence », rouge vif ; la première (copropriétés à compléter) est gardée. */
describe('🔴🔴 Arno (24/11/2026) — la pastille « Urgence » (accueil Location et colonne de gauche de la Gestion)', () => {
  const urgence = { sortieId: 21, lotId: 21, locataires: ['URG Ent'], logement: null, dateSortie: '2026-03-01', valideLe: '2026-03-03',
    copropriete: { id: 60, libelle: 'Copro U', aRattacher: false }, arrete: { jour: 30, mois: 6 }, cleCopro: 'copro-60',
    suivi: { etat: 'ok' as const, exercice: '2026-06-30', ago: { date: '2026-09-15', statut: 'officielle' as const }, incertaine: false, limite: '2026-10-15', alerte: 'depassee' as const, joursRestants: -39 } };
  it('accueil Location : les locataires en urgence comptent dans la pastille unique (🔴 25/11 : plus de seconde pastille)', async () => {
    donnees = { ...LU, lignes: [...LU.lignes, urgence, { ...urgence, sortieId: 22 }] };
    await rendre(createElement(BoutonVingtPourcent));
    // 🔴 (25/11) les deux ajoutées (AGO officielle, limite dépassée) sont « en retard » ; DURAND Léo (provisoire) en urgence ; 🔴 26/11 : + 2 locataires sans date
    const t = container.querySelector('[data-pastille-vingt-total]')!;
    expect([t.textContent, t.className]).toEqual(['5', 'bvp-pastille']);
    expect(container.querySelector('a[data-bouton-vingt-pourcent]')?.getAttribute('aria-label')).toBe('20 % à restituer — 2 locataires en retard de restitution · 1 locataire en urgence · 2 locataires sans date d’AGO (copropriété à compléter)');
    act(() => root.unmount()); root = createRoot(container);
    donnees = { ...LU, lignes: LU.lignes.filter((l) => l.sortieId !== 7) }; // personne en urgence
    await rendre(createElement(BoutonVingtPourcent));
    expect(container.querySelector('[data-pastille-vingt-total]')?.textContent).toBe('2'); // MARTIN Paul et MARTIN Léa, sans date
  });
  it('colonne de gauche de la Gestion : la pastille unique sur « 20 % à restituer », lue sur la route de la Gestion ; le reste inchangé', () => {
    const g = readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8');
    expect(g).toContain('const pastillesVingt = usePastillesVingt(API_PREAVIS_GESTION);');
    expect(g).toContain('vingtCopros={pastillesVingt.copros}');
    expect(g).toContain('vingtUrgences={pastillesVingt.urgences}');
    const s = readFileSync('app/(admin)/admin/(protected)/gestion/PleinEcranBoite.tsx', 'utf8');
    const entree = s.slice(s.indexOf('data-raccourci="vingt-pourcent"'), s.indexOf('{onSyndics && ('));
    expect(entree).toContain('className="cm-pastille-jour cm-pastille-vif" data-pastille-vingt-total={p.total}');
    expect(entree).not.toContain('data-pastille-vingt-copros');
    expect(readFileSync('app/globals.css', 'utf8').match(/--color-svv-rouge-vif:/g)).toHaveLength(3); // clair, sombre, système
  });
});

/**
 * 🔴🔴 Arno (24/11/2026, 23h16) — « chaque bloc de locataire est trop important : le limiter à deux lignes qui se déploient à la demande. Jamais
 * d'information en doublon. » Ligne repliée : adresse, nom(s) ; à droite l'AGO (ou ce qui manque), « Fiche copropriété », « Restitution faite ».
 */
describe('🔴🔴 Arno (24/11/2026, 23h16) — deux lignes qui se déploient', () => {
  const ligne = (id: number) => container.querySelector(`[data-vgp-sortie="${id}"]`)!;
  it('repliée par défaut : adresse puis noms à gauche ; à droite l’AGO, « Fiche copropriété », « Restitution faite » ; le détail caché', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const a = ligne(5);
    expect([a.querySelector('[data-vgp-adresse]')?.textContent, a.querySelector('[data-vgp-noms]')?.textContent]).toEqual(['1 rue A, 92800 Puteaux', 'DUPONT Alice']);
    expect([...a.querySelectorAll('.vgp-ligne-droite button')].map((x) => x.textContent)).toEqual(['Fiche copropriété', 'Faire restitution']);
    expect((a.querySelector('[data-vgp-detail]') as HTMLElement).hidden).toBe(true);
    // une ligne par sortie, colocataires ensemble
    expect(container.querySelector('[data-vgp-manque="copro-20"] [data-vgp-noms]')?.textContent).toBe('MARTIN Paul, MARTIN Léa'); // colocataires : une ligne
  });
  it('un clic sur la ligne (hors boutons) déplie / replie ; un clic sur un bouton ne déplie pas ; le détail ne répète RIEN de la ligne', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const a = ligne(5);
    await act(async () => { (a.querySelector('[data-vgp-adresse]') as HTMLElement).click(); });
    expect((a.querySelector('[data-vgp-detail]') as HTMLElement).hidden).toBe(false);
    expect(a.querySelector('[data-vgp-deplier]')?.getAttribute('aria-expanded')).toBe('true');
    const detail = a.querySelector('[data-vgp-detail]')!.textContent ?? '';
    for (const deja of ['1 rue A, 92800 Puteaux', 'DUPONT Alice', 'AGO vers mars 2027']) expect(detail).not.toContain(deja);
    // 🔴 (Arno, 24/11/2026, 23h40) ni la date limite ni les jours restants : ils sont sur la ligne
    // 🔴 (22h06) + le montant des 20 % ; 🔴🔴 (Arno, 16/12/2026, 17h18) six cases dans l'ordre d'Arno ; la copropriété (qui n'est pas l'adresse) au-dessus
    expect([...a.querySelectorAll('[data-vgp-detail] dt')].map((x) => x.textContent)).toEqual(CADRE_17_18);
    expect(a.querySelector('[data-vgp-detail] [data-vgp-copropriete]')?.textContent).toBe('Copropriété : Copro A');
    expect(detail).not.toContain('25/04/2027');
    await act(async () => { (a.querySelector('[data-vgp-adresse]') as HTMLElement).click(); });
    expect((a.querySelector('[data-vgp-detail]') as HTMLElement).hidden).toBe(true);
    await act(async () => { (a.querySelector('[data-vgp-restituer]') as HTMLElement).click(); });
    expect((a.querySelector('[data-vgp-detail]') as HTMLElement).hidden).toBe(true);
    expect(container.querySelector('[data-fenetre-restitution="5"]')).not.toBeNull(); // la modale, inchangée
  });
  it('« Fiche copropriété » ouvre LA fiche par l’immeuble (ou par le bien sans copropriété : « Créer la copropriété ») ; à sa fermeture tout se relit', async () => {
    donnees = { ...LU, lignes: [{ ...LU.lignes[0], immeuble: 'copro a' }, { ...LU.lignes[1], copropriete: null, immeuble: null, cleCopro: 'lot-3' }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(ligne(7).querySelector('[data-vgp-fiche]')?.textContent).toBe('Créer la copropriété');
    expect(ligne(7).querySelector('[data-vgp-manque-ligne]')).toBeNull(); // une date provisoire existe : elle est montrée
    await act(async () => { (ligne(5).querySelector('[data-vgp-fiche]') as HTMLButtonElement).click(); });
    expect(fiche).toHaveBeenLastCalledWith(expect.objectContaining({ immeuble: 'copro a', lotId: null }));
    await act(async () => { (container.querySelector('[data-stub-fiche]') as HTMLButtonElement).click(); }); await calmer();
    expect(lectures).toHaveLength(2);
    await act(async () => { (ligne(7).querySelector('[data-vgp-fiche]') as HTMLButtonElement).click(); });
    expect(fiche).toHaveBeenLastCalledWith(expect.objectContaining({ immeuble: null, lotId: 3 }));
  });
});

/**
 * 🔴🔴 Arno (24/11/2026, 23h40) — « Dates / copropriétés manquantes » : « réduire sur 3 lignes le bloc principal, déployable comme les autres ; tous les blocs
 * principaux doivent avoir la même taille ». UN bloc par copropriété à compléter ; déplié, chaque locataire concerné avec « Restitution faite ».
 */
describe('🔴🔴 Arno (24/11/2026, 23h40) — « Dates / copropriétés manquantes » : un bloc de trois lignes par copropriété', () => {
  const bloc = (cle: string) => container.querySelector(`[data-vgp-manque="${cle}"]`)!;
  // 🔴🔴 DÉCISION D'ARNO (26/11/2026) — le bloc suit le CLASSEMENT : seuls les locataires sans AUCUNE date ; une copropriété à qui ne manque que l'arrêté
  //    des comptes (Copro C de DURAND Léo, en « Urgence ») n'a plus de bloc ici — avant : « TOUTES les copropriétés de la pastille ».
  it('🔴 26/11 : seulement les copropriétés de locataires SANS date ; trois lignes, un seul bouton, même hauteur ; la pastille compte des locataires', async () => {
    donnees = { ...LU, manquantes: [...LU.manquantes, { cle: 'copro-30', coproprieteId: 30, libelle: '3 rue C', immeuble: 'c', lotId: 3, manque: ['arrete'], locataires: ['DURAND Léo'] }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect([...container.querySelectorAll('[data-vgp-manque]')].map((x) => x.getAttribute('data-vgp-manque'))).toEqual(['copro-20']); // plus de bloc « copro-30 »
    const c = bloc('copro-20');
    expect([...c.querySelectorAll('.vgp-ligne-gauche > p')].map((x) => x.textContent)).toEqual(['Copro B', 'MARTIN Paul, MARTIN Léa', 'Manque : dernière AGO et arrêté des comptes']);
    // un seul « Fiche copropriété » (plus de doublon) ; 🔴 (Arno, 30/11/2026, 20h42) un seul locataire : son « Faire restitution » à droite, comme ailleurs
    expect([...c.querySelectorAll('.vgp-ligne-tete button')].map((x) => x.textContent)).toEqual(['▸', 'Fiche copropriété', 'Faire restitution']);
    expect(c.querySelector('.vgp-ligne-tete')?.className).toBe('vgp-ligne-tete'); // la même tête (même hauteur) que les autres lignes
    expect(container.querySelector('[data-vgp-categorie="manquantes"] [data-vgp-compteur]')?.textContent).toBe('2'); // MARTIN Paul + MARTIN Léa (LOCATAIRES)
  });
  it('🔴 26/11 : aucun doublon — DURAND Léo (arrêté manquant) seulement dans sa catégorie, avec « date provisoire — arrêté manquant » et « Fiche copropriété »', async () => {
    donnees = { ...LU, manquantes: [...LU.manquantes, { cle: 'copro-30', coproprieteId: 30, libelle: '3 rue C', immeuble: 'c', lotId: 3, manque: ['arrete'], locataires: ['DURAND Léo'] }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(container.querySelector('[data-vgp-categorie="manquantes"] [data-vgp-concerne="7"]')).toBeNull();
    expect(container.querySelectorAll('[data-vgp-sortie="7"], [data-vgp-concerne="7"]')).toHaveLength(1);
    const d = container.querySelector('[data-vgp-categorie="urgence"] [data-vgp-sortie="7"]')!;
    expect(d.querySelector('[data-vgp-incertaine]')?.textContent).toBe('date provisoire — arrêté manquant');
    await act(async () => { (d.querySelector('[data-vgp-fiche="7"]') as HTMLButtonElement).click(); });
    expect(fiche).toHaveBeenLastCalledWith(expect.objectContaining({ immeuble: null })); // la fiche de la copropriété du bien (logement inconnu ici)
    expect(d.querySelector('[data-vgp-fiche="7"]')?.textContent).toBe('Fiche copropriété');
  });
  it('déplié : une ligne par locataire sans date (nom, date de sortie, « Sans date »), chacune avec « Faire restitution » ; « Fiche copropriété »', async () => {
    const seul = { ...LU.lignes[2], locataires: ['MARTIN Paul'] };
    donnees = { ...LU, lignes: [LU.lignes[0], LU.lignes[1], seul, { ...seul, sortieId: 16, locataires: ['MARTIN Léa'], logement: '2 bis rue B' }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const c = bloc('copro-20');
    expect((c.querySelector('[data-vgp-detail]') as HTMLElement).hidden).toBe(true);
    await act(async () => { (c.querySelector('[data-vgp-adresse]') as HTMLElement).click(); });
    expect((c.querySelector('[data-vgp-detail]') as HTMLElement).hidden).toBe(false);
    expect([...c.querySelectorAll('[data-vgp-concerne]')].map((x) => [x.getAttribute('data-vgp-concerne'), x.getAttribute('data-vgp-concerne-categorie')])).toEqual([['6', 'manquantes'], ['16', 'manquantes']]);
    // la ligne (sans ses échanges, dits à part : « Échanges (0) » comme dans les autres catégories)
    const sansEchanges = (el: Element | null): string | null => { if (el === null) return null; const x = el.cloneNode(true) as HTMLElement; x.querySelectorAll('[data-vgp-concerne-echanges]').forEach((n) => n.remove()); return x.textContent; };
    // 🔴 (Arno, 30/11/2026, 20h42) la tête du locataire (nom, logement s'il diffère, état, « Faire restitution »), puis l'encadré des autres catégories
    expect(c.querySelector('[data-vgp-concerne="6"] .vgp-concerne-tete')?.textContent).toBe('MARTIN Paul — 2 rue B — Sans dateFaire restitution');
    expect([...c.querySelectorAll('[data-vgp-concerne="6"] [data-vgp-encadre-sortie] dt')].map((x) => x.textContent)).toEqual(CADRE_17_18);
    expect(c.querySelector('[data-vgp-concerne="6"] [data-vgp-date-sortie]')?.textContent).toBe('01/10/2026');
    expect(sansEchanges(c.querySelector('[data-vgp-concerne="6"] .vgp-coords-ligne'))).toContain('Envoyer un mail');
    expect(c.querySelector('[data-vgp-concerne="6"] [data-vgp-echanges="0"]')).not.toBeNull();
    await act(async () => { (c.querySelector('[data-vgp-restituer-concerne="6"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-fenetre-restitution="6"]')).not.toBeNull();
    await act(async () => { (c.querySelector('[data-vgp-completer="copro-20"]') as HTMLButtonElement).click(); });
    expect(fiche).toHaveBeenLastCalledWith(expect.objectContaining({ immeuble: 'b' }));
  });
  it('un bien sans copropriété : « Bien sans copropriété » + « Aucune copropriété » en orange, et « Créer la copropriété »', async () => {
    donnees = { ...LU, manquantes: [SANS_COPRO_MANQ], lignes: [SANS_COPRO] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const c = bloc('immeuble-c');
    expect(c.querySelector('[data-vgp-ce-qui-manque]')?.textContent).toBe('Bien sans copropriété Aucune copropriété');
    expect(c.querySelector('[data-vgp-completer]')?.textContent).toBe('Créer la copropriété');
  });
});

/** 🔴🔴 Arno (24/11/2026, 23h40) — la ligne repliée sur TROIS lignes : étiquette d'AG colorée, compte à rebours avant / pendant / après. */
describe('🔴🔴 Arno (24/11/2026, 23h40) — trois lignes, étiquette colorée, compte à rebours', () => {
  it('trois lignes à gauche (adresse, noms, date limite + compte à rebours), chacune sur UNE ligne ; à droite l’étiquette puis les boutons', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const a = container.querySelector('[data-vgp-sortie="5"]')!;
    expect([...a.querySelectorAll('.vgp-ligne-gauche > p')].map((x) => x.textContent)).toEqual(['1 rue A, 92800 Puteaux', 'DUPONT Alice', 'Restitution au plus tard le 25/04/2027 AG dans 122 jours']);
    // 3e ligne : la date cède de la place (une ligne, points de suspension), le compte à rebours JAMAIS
    expect(a.querySelector('[data-vgp-limite] .vgp-limite-texte')?.className).toBe('vgp-limite-texte vgp-une-ligne');
    expect(a.querySelector('[data-vgp-limite] [data-vgp-rebours]')?.className).toBe('vgp-rebours vgp-rebours--gris');
    const e = a.querySelector('[data-vgp-ago]')!;
    expect(e.className).toBe('vgp-etiquette vgp-etiquette--rouge');
    expect(container.querySelector('[data-vgp-sortie="7"] [data-vgp-ago]')?.className).toBe('vgp-etiquette vgp-etiquette--vert');
    // même hauteur : la place de la mention est gardée même vide
    expect(a.querySelector('.vgp-ligne-ago .vgp-incertaine')?.getAttribute('aria-hidden')).toBe('true');
    expect(readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8')).toContain('.vgp-ligne-tete{display:flex;align-items:center;gap:10px;cursor:pointer;min-width:0;min-height:92px;'); // 🔴 26/11 : hauteur minimale (le texte peut passer à la ligne)
  });
});

/** 🔴 Arno (26/11/2026, 11h36) — « rien ne doit se chevaucher : le texte passe à la ligne dans sa colonne, le bouton garde sa place. Rien n'est retiré ni raccourci. » */
describe('🔴 Arno (26/11/2026, 11h36) — l’étiquette d’AGO et les mentions orange ne débordent plus sur les boutons (ordinateur)', () => {
  it('l’étiquette et les mentions passent à la ligne dans leur colonne ; les boutons ne rétrécissent pas ; hauteur minimale 92 px', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8');
    const css = src.slice(src.indexOf('export const CSS_VINGT_POURCENT'));
    const ordinateur = css.slice(0, css.indexOf('@media (max-width:640px){ .vgp-ligne-tete'));
    expect(ordinateur).toContain('.vgp-ligne-ago{display:flex;flex-direction:column;align-items:flex-end;gap:2px;min-width:9.5rem;flex:1 1 auto;text-align:right}');
    // la droite garde sa largeur, plafonnée à « la ligne moins la gauche minimale » ; plus de plafond à 60 % qui écrasait l'étiquette sur les boutons
    expect(ordinateur).toContain('.vgp-ligne-droite{flex:0 0 auto;display:flex;align-items:center;gap:10px;justify-content:flex-end;cursor:default;max-width:calc(100% - 8.5rem - 52px)}');
    expect(ordinateur).toContain('.vgp-ligne-ago .vgp-etiquette{white-space:normal;max-width:100%;box-sizing:border-box}');
    // les mentions ne sont plus coupées (« rien n'est raccourci ») : ni insécables, ni points de suspension
    expect(ordinateur).toContain('.vgp-ligne-ago .vgp-une-ligne{white-space:normal;overflow:visible;text-overflow:clip}');
    expect(ordinateur).toContain('.vgp-ligne-actions{display:flex;flex-direction:column;align-items:flex-end;gap:2px;min-width:0;flex:0 0 auto}');
    expect(ordinateur).toContain('min-height:92px;box-sizing:border-box}');
    expect(ordinateur).toContain('.vgp-ligne-gauche{flex:1 1 auto;min-width:8.5rem;display:flex;flex-direction:column;gap:2px}'); // la gauche cède d'abord
    expect(ordinateur).not.toMatch(/\.vgp-ligne-tete\{[^}]*[^-]height:92px/);
  });
});

/** 🔴 Arno (24/11/2026, 23h40) — 390 px : « les 3 lignes de gauche en haut, l'étiquette AG puis les boutons pleine largeur dessous ; même hauteur entre blocs d'une même catégorie ». */
describe('🔴 Arno (24/11/2026, 23h40) — 390 px', () => {
  it('la règle du téléphone : tête en colonne (gauche, puis étiquette, puis boutons pleine largeur), hauteurs réservées, compte à rebours jamais tronqué', () => {
    const css = readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8');
    const mobile = css.slice(css.indexOf('@media (max-width:640px){ .vgp-ligne-tete'));
    expect(mobile).toContain('.vgp-ligne-tete{flex-wrap:wrap;height:auto;align-items:flex-start}');
    expect(mobile).toContain('.vgp-ligne-droite{flex:1 1 100%;max-width:none;justify-content:stretch;flex-direction:column;align-items:stretch;gap:6px}');
    expect(mobile).toContain('.vgp-ligne-boutons{flex-direction:column} .vgp-ligne-boutons .gst-btn{width:100%}');
    expect(mobile).toContain('-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.3;min-height:2.6em}');
    expect(css).toContain('.vgp-rebours{font-weight:800;flex:0 0 auto}');
    expect(mobile).toContain('.vgp-ligne-gauche > .vgp-ligne-limite{flex-wrap:wrap;white-space:normal;line-height:1.3;height:2.6em;overflow:hidden;row-gap:0}');
  });
});

/** 🔴 Arno (24/11/2026, 23h53) — « Restitution faite » devient « Faire restitution » partout ; la modale et la section « Restitutions faites » gardent leurs mots. */
describe('🔴 Arno (24/11/2026, 23h53) — « Faire restitution »', () => {
  it('lignes et « Dates / copropriétés manquantes » : « Faire restitution » ; plus aucun bouton « Restitution faite » ; la modale garde son titre, la section le sien', async () => {
    donnees = { ...LU, faites: [] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const boutons = [...container.querySelectorAll('button')].map((b) => b.textContent);
    expect(boutons.filter((t) => t === 'Faire restitution').length).toBe(container.querySelectorAll('[data-vgp-restituer],[data-vgp-restituer-concerne]').length);
    expect(boutons).not.toContain('Restitution faite');
    await act(async () => { (container.querySelector('[data-vgp-restituer="5"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-fenetre-restitution="5"] h2')?.textContent).toBe('Restitution faite — DUPONT Alice');
    expect(container.querySelector('[data-vgp-faites] summary')?.textContent).toBe('Restitutions faites (0)');
  });
});

/** 🔴🔴 Arno (24/11/2026, 23h53) — « Il y a toujours des doublons d'information » : rien de ce qui est sur les lignes ne se répète dans le détail. */
describe('🔴🔴 Arno (24/11/2026, 23h53) — aucun doublon', () => {
  const MANQ = { cle: 'copro-40', coproprieteId: 40, libelle: '4 rue D', immeuble: '4 rue d', lotId: 40, manque: ['arrete' as const], locataires: ['UN Seul', 'DEUX Autre'] };
  const L = (id: number, noms: string[], logement: string) => ({ ...LU.lignes[2], sortieId: id, lotId: id, locataires: noms, logement, cleCopro: 'copro-40',
    copropriete: { id: 40, libelle: '4 rue D', aRattacher: false } });
  it('« Dates / copropriétés manquantes » : un seul locataire concerné → ni nom ni adresse dans le détail ; statut court « Sans date »', async () => {
    donnees = { ...LU, manquantes: [{ ...MANQ, locataires: ['UN Seul'] }], lignes: [L(41, ['UN Seul'], '4 rue D, 75011 Paris')] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const r = container.querySelector('[data-vgp-concerne="41"]')!;
    expect(r.querySelector('[data-vgp-concerne-nom]')).toBeNull();
    // 🔴 (Arno, 30/11/2026, 20h42) seul : pas de tête (la tête du bloc porte « Faire restitution ») ; la date de sortie dans l'encadré, une fois
    expect(r.querySelector('.vgp-concerne-tete')).toBeNull();
    expect(r.querySelector('[data-vgp-date-sortie]')?.textContent).toBe('01/10/2026');
    expect(container.querySelector('[data-vgp-manque="copro-40"] .vgp-ligne-tete [data-vgp-restituer-concerne="41"]')).not.toBeNull();
  });
  it('plusieurs locataires dans le bloc : le nom de chacun (pour les distinguer), jamais l’adresse déjà dite', async () => {
    donnees = { ...LU, manquantes: [MANQ], lignes: [L(41, ['UN Seul'], '4 rue D, 75011 Paris'), L(42, ['DEUX Autre'], '4 Rue D, 75011 PARIS')] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect([...container.querySelectorAll('[data-vgp-concerne] .vgp-concerne-tete')].map((r) => r.textContent)).toEqual([
      'UN Seul — Sans dateFaire restitution', 'DEUX Autre — Sans dateFaire restitution']);
  });
  it('« N copropriétés à compléter » retiré (la pastille de la rubrique le dit) ; l’aide reste', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(container.querySelector('[data-vgp-coproprietes-a-completer]')).toBeNull();
    // 🔴 (26/11) l'aide dit désormais ce que sont ces locataires (aucune AGO officielle connue)
    expect(container.querySelector('[data-vgp-categorie="manquantes"]')?.textContent).toContain('Ces locataires n’ont aucune date d’AGO officielle connue');
  });
  it('lignes datées : le détail ne répète ni l’adresse, ni les noms, ni l’AG, ni la date limite ; la copropriété seulement si ce n’est pas l’adresse de la ligne', async () => {
    donnees = { ...LU, lignes: [{ ...LU.lignes[0], copropriete: { id: 10, libelle: '1 rue A', aRattacher: false } }, LU.lignes[1]] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    for (const id of [5, 7]) {
      const li = container.querySelector(`[data-vgp-sortie="${id}"]`)!;
      const tete = li.querySelector('.vgp-ligne-tete')!; const detail = li.querySelector('[data-vgp-detail]')!.textContent ?? '';
      for (const p of [...tete.querySelectorAll('[data-vgp-adresse],[data-vgp-noms],[data-vgp-ago]')].map((x) => x.textContent ?? '')) expect(detail).not.toContain(p);
      expect(detail).not.toContain(li.querySelector('[data-vgp-limite]')?.getAttribute('data-vgp-limite')?.split('-').reverse().join('/'));
    }
    expect(container.querySelector('[data-vgp-sortie="5"] [data-vgp-copropriete]')).toBeNull(); // « 1 rue A » = l'adresse de la ligne
    expect(container.querySelector('[data-vgp-sortie="7"] [data-vgp-copropriete]')?.textContent).toBe('Copropriété : Copro C'); // un vrai nom : gardé (au-dessus des cases)
  });
});

/** 🔴🔴 (Arno, 27/11/2026, 22h17) un bloc par contact : ses lignes (nom, puis chaque téléphone, puis chaque e-mail). */
const blocsContacts = (el: Element | null): string[][] => [...(el?.querySelectorAll('[data-vgp-personne]') ?? [])].map((p) => [...p.querySelectorAll('.vgp-coord-ligne')].map((x) => x.textContent ?? ''));
/** 🔴🔴 Arno (24/11/2026, 23h53) — dans le détail déplié, « Locataire(s) » et « Propriétaire(s) » : « Prénom NOM · e-mail · téléphone », compact, cliquable. */
describe('🔴🔴 Arno (24/11/2026, 23h53) — les coordonnées dans le détail', () => {
  const CONTACTS = { locataires: [{ nom: 'Alice DUPONT', email: 'alice@exemple.test', telephone: { affiche: '06 12 34 56 78', lien: 'tel:+33612345678' } }],
    proprietaires: [{ nom: 'Jean DURAND', email: null, telephone: null }, { nom: 'SCI Les Tilleuls', email: 'sci@exemple.test', telephone: null }] };
  it('ligne datée : deux rubriques, une ligne par personne, « — » si absent, e-mail « mailto: », téléphone « tel: »', async () => {
    donnees = { ...LU, lignes: [{ ...LU.lignes[0], contacts: CONTACTS }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const d = container.querySelector('[data-vgp-sortie="5"] [data-vgp-detail]')!;
    expect(d.querySelector('[data-vgp-coordonnees="locataires"] .vgp-coord-titre')?.textContent).toBe('Locataire');
    expect(d.querySelector('[data-vgp-coordonnees="proprietaires"] .vgp-coord-titre')?.textContent).toBe('Propriétaires');
    // 🔴🔴 (Arno, 27/11/2026, 22h17) un bloc par contact, le nom TOUJOURS (fiche sans champs séparés : tel qu'enregistré), téléphones puis e-mails
    expect(blocsContacts(d)).toEqual([['Alice DUPONT', '06 12 34 56 78', 'alice@exemple.test'], ['Jean DURAND', 'aucun téléphone ni e-mail'], ['SCI Les Tilleuls', 'sci@exemple.test']]);
    expect(d.querySelector('[data-vgp-email]')?.getAttribute('href')).toBe('mailto:alice@exemple.test');
    expect(d.querySelector('[data-vgp-telephone]')?.getAttribute('href')).toBe('tel:+33612345678');
    // pas de doublon avec la ligne repliée : ni l'adresse, ni l'AG, ni la date limite
    expect(d.textContent).not.toContain('1 rue A, 92800 Puteaux');
  });
  it('« Dates / copropriétés manquantes » : les coordonnées sous chaque locataire concerné', async () => {
    donnees = { ...LU, lignes: [LU.lignes[0], { ...LU.lignes[2], contacts: { locataires: [{ nom: 'Paul MARTIN', email: null, telephone: { affiche: '06 00 00 00 00', lien: 'tel:+33600000000' } }], proprietaires: [] } }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const r = container.querySelector('[data-vgp-concerne="6"]')!;
    // la sortie 6 a deux colocataires (MARTIN Paul, MARTIN Léa) : le nom reste
    expect(blocsContacts(r)).toEqual([['Paul MARTIN', '06 00 00 00 00']]); // 🔴 (27/11/2026, 22h17) un bloc par contact
    expect(r.querySelector('[data-vgp-coordonnees="proprietaires"]')?.textContent).toBe('Propriétaire—');
  });
});

describe('🔴🔴 Arno (27/11/2026, 22h17) — un bloc par contact : « NOM Prénom », tous ses téléphones, tous ses mails ; gauche locataires, droite propriétaires', () => {
  const t = (n: string) => ({ affiche: n, lien: `tel:${n.replace(/\s/g, '')}` });
  it('deux locataires (champs séparés), un propriétaire société : jamais deux contacts sur une ligne ; chaque téléphone et chaque mail sur sa ligne, cliquables', async () => {
    donnees = { ...LU, lignes: [{ ...LU.lignes[0], locataires: ['BENOÎT Sarah', 'PONS Jean-Baptiste'], contacts: {
      locataires: [
        { nom: 'Sarah BENOÎT', prenom: 'SARAH', nomSepare: 'benoît', email: 's1@exemple.test', emails: ['s1@exemple.test', 's2@exemple.test'], telephone: t('06 11 11 11 11'), telephones: [t('06 11 11 11 11'), t('01 22 22 22 22')] },
        { nom: 'Jean-Baptiste PONS', prenom: 'jean-baptiste', nomSepare: 'Pons', email: null, emails: [], telephone: t('07 33 33 33 33'), telephones: [t('07 33 33 33 33')] }],
      proprietaires: [{ nom: 'SCI LES TILLEULS (représentée par M. Durand)', prenom: null, nomSepare: 'SCI LES TILLEULS', email: 'sci@exemple.test', emails: ['sci@exemple.test'], telephone: null, telephones: [] }] } }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const d = container.querySelector('[data-vgp-sortie="5"] [data-vgp-detail]')!;
    expect(blocsContacts(d.querySelector('[data-vgp-coordonnees="locataires"]'))).toEqual([
      ['BENOÎT Sarah', '06 11 11 11 11', '01 22 22 22 22', 's1@exemple.test', 's2@exemple.test'], ['PONS Jean-Baptiste', '07 33 33 33 33']]);
    expect(blocsContacts(d.querySelector('[data-vgp-coordonnees="proprietaires"]'))).toEqual([['SCI LES TILLEULS (représentée par M. Durand)', 'sci@exemple.test']]);
    expect([...d.querySelectorAll('[data-vgp-coordonnees="locataires"] [data-vgp-email]')].map((a) => a.getAttribute('href'))).toEqual(['mailto:s1@exemple.test', 'mailto:s2@exemple.test']);
    expect([...d.querySelectorAll('[data-vgp-coordonnees="locataires"] [data-vgp-telephone]')].map((a) => a.getAttribute('href'))).toEqual(['tel:0611111111', 'tel:0122222222', 'tel:0733333333']);
    // gauche : locataires, droite : propriétaires (dans cet ordre dans la grille, empilés au téléphone)
    expect([...d.querySelectorAll('.vgp-coords > [data-vgp-coordonnees]')].map((x) => x.getAttribute('data-vgp-coordonnees'))).toEqual(['locataires', 'proprietaires']);
  });
});

/** 🔴🔴 Arno (24/11/2026, 23h53) — la recherche : sous le titre, au-dessus du listing ; instantanée ; compteurs filtrés ; catégories vides masquées ; « Aucun résultat » ; la croix. */
describe('🔴🔴 Arno (24/11/2026, 23h53) — la recherche sur l’écran', () => {
  const taper = async (v: string) => {
    const el = container.querySelector('[data-vgp-recherche]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  const visibles = () => [...container.querySelectorAll('section')].map((s) => s.getAttribute('aria-label'));
  it('le champ (texte d’exemple) est sous le titre, avant la première catégorie ; filtrage instantané avec accents ; compteurs mis à jour ; catégories vides masquées', async () => {
    donnees = { ...LU, faites: [] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const champ = container.querySelector('[data-vgp-recherche]') as HTMLInputElement;
    expect(champ.placeholder).toBe('Rechercher un locataire, une adresse ou un propriétaire');
    expect(champ.compareDocumentPosition(container.querySelector('[data-vgp-categorie]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector('h1')!.compareDocumentPosition(champ) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await taper('LÉO dur');
    expect(visibles()).toEqual(['Urgence']);
    expect(container.querySelector('[data-vgp-categorie="urgence"] [data-vgp-compteur]')?.textContent).toBe('1');
    await taper('martin');
    expect(visibles()).toEqual(['Dates / copropriétés manquantes']); // 🔴 (25/11) personne en urgence dans les résultats : pas d'alerte du lundi
    expect(container.querySelector('[data-vgp-categorie="manquantes"] [data-vgp-compteur]')?.textContent).toBe('2'); // 🔴 26/11 : en locataires
  });
  it('« Aucun résultat » ; la croix efface la recherche et tout revient ; les pastilles de l’accueil ne lisent pas la recherche', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await taper('zzz introuvable');
    expect(container.querySelector('[data-vgp-aucun-resultat]')?.textContent).toBe('Aucun résultat');
    await act(async () => { (container.querySelector('[data-vgp-recherche-effacer]') as HTMLButtonElement).click(); });
    expect((container.querySelector('[data-vgp-recherche]') as HTMLInputElement).value).toBe('');
    expect(container.querySelector('[data-vgp-aucun-resultat]')).toBeNull();
    expect(visibles().slice(0, 5)).toEqual(['Dates / copropriétés manquantes', 'Urgence', 'AGO passée — restitution à faire', 'AGO < 1 mois – À préparer', 'AGO > 1 mois – En attente']);
    expect(readFileSync('app/(admin)/admin/(protected)/location/BoutonVingtPourcent.tsx', 'utf8')).not.toContain('recherche');
  });
});

/** 🔴🔴 Arno (27/11/2026, 22h17) — « il faut aussi avoir le nom » : il est TOUJOURS dit, un seul locataire compris (remplace la règle du 25/11/2026, qui
 *  l'omettait pour un locataire seul) ; un contact par bloc, jamais deux sur une ligne. */
describe('🔴 Arno (27/11/2026, 22h17) — le nom de chaque contact, toujours, un bloc chacun', () => {
  const P = (nom: string) => ({ nom, email: `${nom.split(' ')[0].toLowerCase()}@exemple.test`, telephone: null });
  it('ligne datée : un locataire avec son nom ; deux colocataires, deux blocs ; le propriétaire nommé', async () => {
    donnees = { ...LU, lignes: [
      { ...LU.lignes[0], contacts: { locataires: [P('Alice DUPONT')], proprietaires: [P('Jean DURAND')] } },
      { ...LU.lignes[0], sortieId: 15, locataires: ['MARTIN Paul', 'MARTIN Léa'], contacts: { locataires: [P('Paul MARTIN'), P('Léa MARTIN')], proprietaires: [] } }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const lignes = (id: number) => blocsContacts(container.querySelector(`[data-vgp-sortie="${id}"]`));
    expect(lignes(5)).toEqual([['Alice DUPONT', 'alice@exemple.test'], ['Jean DURAND', 'jean@exemple.test']]);
    expect(lignes(15)).toEqual([['Paul MARTIN', 'paul@exemple.test'], ['Léa MARTIN', 'léa@exemple.test']]);
  });
  it('« Dates / copropriétés manquantes » : un seul locataire comme plusieurs → chacun son bloc, avec son nom', async () => {
    const MANQ = { cle: 'copro-40', coproprieteId: 40, libelle: '4 rue D', immeuble: '4 rue d', lotId: 40, manque: ['arrete' as const], locataires: ['UN Seul'] };
    const L = (id: number, noms: string[]) => ({ ...LU.lignes[2], sortieId: id, lotId: id, locataires: noms, logement: '4 rue D', cleCopro: 'copro-40',
      copropriete: { id: 40, libelle: '4 rue D', aRattacher: false }, contacts: { locataires: noms.map((n) => P(n)), proprietaires: [] } });
    donnees = { ...LU, manquantes: [MANQ], lignes: [L(41, ['UN Seul'])] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(blocsContacts(container.querySelector('[data-vgp-concerne="41"]'))).toEqual([['UN Seul', 'un@exemple.test']]);
    act(() => root.unmount()); root = createRoot(container);
    donnees = { ...LU, manquantes: [{ ...MANQ, locataires: ['UN Seul', 'DEUX Autre'] }], lignes: [L(41, ['UN Seul']), L(42, ['DEUX Autre'])] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(blocsContacts(container.querySelector('[data-vgp-concerne="42"]'))).toEqual([['DEUX Autre', 'deux@exemple.test']]);
  });
});

/** 🔴🔴 Arno (25/11/2026) — « par défaut toutes les lignes de chaque catégorie sont fermées » ; une recherche ouvre les catégories qui ont des résultats ; effacée, tout se replie. */
describe('🔴🔴 Arno (25/11/2026) — tout replié à l’ouverture', () => {
  const taper = async (v: string) => {
    const el = container.querySelector('[data-vgp-recherche]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  const ouverts = () => [...container.querySelectorAll('section > details')].filter((d) => (d as HTMLDetailsElement).open).map((d) => d.parentElement!.getAttribute('aria-label'));
  const lignesOuvertes = () => container.querySelectorAll('[data-vgp-ouvert="1"]').length;
  const FAITE = { id: 9, sortieId: 3, locataires: ['FAIT Jean'], logement: '3 rue F', dateSortie: '2026-01-01', date: '2026-11-02',
    montantRestitue: 312.5, montantRetenuCharges: null, commentaire: null, par: 'Arno Test', le: '2026-11-02 10:15' };
  it('à l’ouverture : toutes les catégories repliées (titre et compteur visibles), toutes les lignes repliées', async () => {
    donnees = { ...LU, faites: [FAITE] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(ouverts()).toEqual([]);
    expect(lignesOuvertes()).toBe(0);
    for (const s of container.querySelectorAll('[data-vgp-categorie]')) expect(s.querySelector('summary [data-vgp-compteur]')).not.toBeNull();
  });
  it('une recherche ouvre les catégories qui ont des résultats (lignes toujours repliées) ; effacée, tout se replie, lignes dépliées comprises', async () => {
    donnees = { ...LU, faites: [FAITE] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await taper('léo');
    expect(ouverts()).toEqual(['Urgence']);
    expect(lignesOuvertes()).toBe(0);
    await taper('rue');
    expect(ouverts()).toEqual(['Dates / copropriétés manquantes', 'AGO > 1 mois – En attente', 'Restitutions faites']);
    // une ligne dépliée à la main pendant la recherche…
    await act(async () => { (container.querySelector('[data-vgp-sortie="5"] [data-vgp-adresse]') as HTMLElement).click(); });
    expect(lignesOuvertes()).toBe(1);
    // …la croix efface : tout se replie
    await act(async () => { (container.querySelector('[data-vgp-recherche-effacer]') as HTMLButtonElement).click(); });
    expect(ouverts()).toEqual([]);
    expect(lignesOuvertes()).toBe(0);
    // effacer au clavier : pareil
    await taper('martin');
    expect(ouverts()).toEqual(['Dates / copropriétés manquantes']);
    await taper('');
    expect(ouverts()).toEqual([]);
  });
  it('une catégorie s’ouvre et se ferme à la main ; une relecture (après la fiche Copropriété) garde ce qui est ouvert', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const d = container.querySelector('[data-vgp-categorie="en_attente"] > details') as HTMLDetailsElement;
    await act(async () => { d.open = true; d.dispatchEvent(new Event('toggle')); });
    expect(ouverts()).toEqual(['AGO > 1 mois – En attente']);
    await act(async () => { (container.querySelector('[data-vgp-completer="copro-20"]') as HTMLButtonElement).click(); });
    await act(async () => { (container.querySelector('[data-stub-fiche]') as HTMLButtonElement).click(); }); await calmer();
    expect(lectures).toHaveLength(2);
    expect(ouverts()).toEqual(['AGO > 1 mois – En attente']);
  });
});

/** 🔴 Arno (25/11/2026) — « passer le bloc "Alerte du lundi" en deuxième position » ; 🔴 (25/11) « Alerte restitution en retard » l'a remplacé, même place. */
describe('🔴 Arno (25/11/2026) — la 2e position : « Alerte restitution en retard » (à la place de « Alerte du lundi »)', () => {
  it('ordre : Dates / copropriétés manquantes, Alerte restitution en retard, Urgence, AGO passée, À préparer, En attente, Restitutions faites ; l’essai du mail est dans son bloc', async () => {
    donnees = { ...LU, lignes: [...LU.lignes, RETARD], faites: [] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect([...container.querySelectorAll('section')].map((s) => s.getAttribute('aria-label'))).toEqual(
      ['Dates / copropriétés manquantes', 'Alerte restitution en retard', 'Urgence', 'AGO passée — restitution à faire', 'AGO < 1 mois – À préparer', 'AGO > 1 mois – En attente', 'Restitutions faites']);
    const a = container.querySelector('[data-vgp-categorie="retard"]')!;
    expect(a.querySelector('[data-vgp-alerte-essai]')?.textContent).toBe('Voir le mail tel qu’il partirait (essai : rien n’est envoyé)');
    expect((a.querySelector('details') as HTMLDetailsElement).open).toBe(false);
    expect(container.querySelector('[data-vgp-alerte-lundi]')).toBeNull(); // l'ancien bloc n'existe plus
  });
  it('sans « Dates / copropriétés manquantes » (recherche qui ne les trouve pas), elle passe en tête', async () => {
    donnees = { ...LU, lignes: [...LU.lignes, RETARD] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const el = container.querySelector('[data-vgp-recherche]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, 'rémi'); el.dispatchEvent(new Event('input', { bubbles: true })); });
    expect([...container.querySelectorAll('section')].map((s) => s.getAttribute('aria-label'))).toEqual(['Alerte restitution en retard']);
  });
});

/**
 * 🔴🔴 Arno (25/11/2026) — « une couleur de trame de fond par catégorie, du moins urgent en vert au plus urgent, l'Alerte du lundi en rouge, en passant
 * par l'orange » ; teintes claires en clair, foncées en sombre ; texte toujours lisible ; mêmes couleurs pour le liseré et le fond du titre.
 */
describe('🔴🔴 Arno (25/11/2026) — une trame de fond par catégorie', () => {
  const css = readFileSync('app/globals.css', 'utf8');
  const valeurs = (nom: string): string[] => [...css.matchAll(new RegExp(`${nom}:\\s*(#[0-9a-fA-F]{6})`, 'g'))].map((m) => m[1].toLowerCase());
  const lum = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contraste = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const TEINTES = ['alerte', 'urgence', 'agpassee', 'preparer', 'attente', 'faites'] as const;
  it('chaque bloc porte sa teinte : Alerte restitution en retard rouge (🔴 25/11, à la place de l’Alerte du lundi), Urgence rouge orangé, AGO passée orange, À préparer orange clair, En attente vert, Restitutions faites gris ; Dates / copropriétés manquantes inchangée', async () => {
    donnees = { ...LU, lignes: [...LU.lignes, RETARD], faites: [] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    // 🔴 (25/11) le rouge de l'ancienne « Alerte du lundi » est à « Alerte restitution en retard », même place
    expect([...container.querySelectorAll('section')].map((s) => [s.getAttribute('aria-label'), s.getAttribute('data-vgp-teinte')])).toEqual([
      ['Dates / copropriétés manquantes', null], ['Alerte restitution en retard', 'alerte'], ['Urgence', 'urgence'], ['AGO passée — restitution à faire', 'agpassee'],
      ['AGO < 1 mois – À préparer', 'preparer'], ['AGO > 1 mois – En attente', 'attente'], ['Restitutions faites', 'faites']]);
    expect(container.querySelector('[data-vgp-categorie="urgence"]')?.className).toContain('vgp-teinte vgp-teinte--urgence');
    expect(container.querySelector('[data-vgp-categorie="manquantes"]')?.className).not.toContain('vgp-teinte');
    const src = readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8');
    for (const t of TEINTES) expect(src).toContain(`.vgp-teinte--${t}{--vgp-fond:var(--color-svv-vgp-${t}-fond);--vgp-accent:var(--color-svv-vgp-${t}-accent)}`);
    // le liseré ET le fond du titre : la même couleur (-accent)
    expect(src).toContain('.vgp-bloc.vgp-teinte{background:var(--vgp-fond);border:2px solid var(--vgp-accent);');
    expect(src).toContain('.vgp-teinte > .vgp-repli > summary{margin-inline:-14px;padding:8px 14px;background:var(--vgp-accent);color:var(--color-svv-ink)}');
  });
  it('les jetons existent en clair, en sombre et en système (sombre = système) ; teintes claires en clair, foncées en sombre ; six teintes distinctes', () => {
    for (const t of TEINTES) for (const r of ['fond', 'accent']) {
      const v = valeurs(`--color-svv-vgp-${t}-${r}`);
      expect(v, `${t}-${r}`).toHaveLength(3);
      expect(v[2]).toBe(v[1]);
      expect(lum(v[0])).toBeGreaterThan(0.4); // clair
      expect(lum(v[1])).toBeLessThan(0.1); // sombre
    }
    for (const i of [0, 1]) for (const r of ['fond', 'accent']) expect(new Set(TEINTES.map((t) => valeurs(`--color-svv-vgp-${t}-${r}`)[i])).size).toBe(6);
  });
  it('texte toujours lisible : encre ≥ 7:1 sur le fond et sur le titre, texte gris ≥ 4,5:1 sur le fond, en clair comme en sombre', () => {
    const [encreClair, encreSombre] = valeurs('--color-svv-ink');
    const [grisClair, grisSombre] = valeurs('--color-svv-muted');
    for (const t of TEINTES) {
      const [fc, fs] = valeurs(`--color-svv-vgp-${t}-fond`); const [ac, as] = valeurs(`--color-svv-vgp-${t}-accent`);
      for (const [encre, fond] of [[encreClair, fc], [encreClair, ac], [encreSombre, fs], [encreSombre, as]]) expect(contraste(encre, fond), `${t} ${fond}`).toBeGreaterThanOrEqual(7);
      expect(contraste(grisClair, fc), `${t} gris clair`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(grisSombre, fs), `${t} gris sombre`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

/**
 * 🔴🔴 Arno (25/11/2026) — « pour chaque bloc de catégorie, afficher sur deux lignes l'une au-dessus de l'autre une capsule verte "AGO officielle" […] et
 * la même chose en rouge pour "AGO projetée" ; le cumul des deux doit être égal au chiffre indiqué à droite de l'intitulé ».
 */
describe('🔴🔴 Arno (25/11/2026) — les capsules « AGO officielle » / « AGO projetée »', () => {
  const L = (sortieId: number, ago: string, limite: string, statut: 'officielle' | 'projetee', locataires: string[], incertaine = false) => ({
    sortieId, lotId: sortieId, locataires, logement: `${sortieId} rue Capsule`, dateSortie: '2026-01-15', valideLe: '2026-01-20',
    copropriete: { id: 50, libelle: 'Copro OK', aRattacher: false }, arrete: incertaine ? null : { jour: 31, mois: 12 }, cleCopro: 'copro-50',
    suivi: { etat: 'ok' as const, exercice: '2025-12-31', ago: { date: ago, statut }, incertaine, limite, alerte: 'a_venir' as const, joursRestants: 0 } });
  const DONNEES = { ...LU, faites: [], lignes: [...LU.lignes,
    L(11, '2026-09-01', '2026-10-01', 'officielle', ['OFF Un', 'OFF Deux']), // 🔴 (25/11) retard : 2 locataires, officielle, limite dépassée
    L(12, '2026-09-02', '2026-10-02', 'projetee', ['PROJ Trois']), // 🔴 (25/11, nouvelle règle) retard : projetée, limite dépassée (AGO à confirmer)
    L(13, '2026-11-10', '2026-12-10', 'officielle', ['PROV Quatre'], true), // AGO passée : officielle MAIS provisoire → projetée
    L(14, '2026-12-12', '2027-01-12', 'officielle', ['LOIN Cinq']), // à préparer : officielle (dans les 30 jours)
  ] };
  const capsules = (cat: string) => {
    const s = container.querySelector(`[data-vgp-categorie="${cat}"]`)!;
    const n = (k: string) => Number(s.querySelector(`summary [data-vgp-capsule="${k}"]`)?.getAttribute('data-vgp-capsule-nombre'));
    return { compteur: Number(s.querySelector('summary [data-vgp-compteur]')?.textContent), officielle: n('officielle'), projetee: n('projetee'), nombre: Number(s.getAttribute('data-vgp-nombre')) };
  };
  it('dans chaque catégorie, officielle + projetée = le compteur, qui compte des LOCATAIRES (colocataires comptés un par un) ; la date provisoire compte projetée', async () => {
    donnees = DONNEES;
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    // 🔴 (25/11, nouvelle règle) retard : 11 (2 officielle) + 12 (projetée, limite dépassée) ; urgence : DURAND Léo 7 (officielle mais provisoire → projetée)
    expect(capsules('retard')).toEqual({ compteur: 3, officielle: 2, projetee: 1, nombre: 3 });
    expect(capsules('urgence')).toEqual({ compteur: 1, officielle: 0, projetee: 1, nombre: 1 });
    expect(capsules('ag_passee')).toEqual({ compteur: 1, officielle: 0, projetee: 1, nombre: 1 });
    expect(capsules('a_preparer')).toEqual({ compteur: 1, officielle: 1, projetee: 0, nombre: 1 });
    expect(capsules('en_attente')).toEqual({ compteur: 1, officielle: 0, projetee: 1, nombre: 1 });
    for (const cat of ['retard', 'urgence', 'ag_passee', 'a_preparer', 'en_attente']) { const c = capsules(cat); expect(c.officielle + c.projetee).toBe(c.compteur); }
    // le compteur compte des locataires, pas des sorties : 2 lignes en retard (11 et 12), 3 locataires
    expect(container.querySelectorAll('[data-vgp-categorie="retard"] [data-vgp-sortie]')).toHaveLength(2);
  });
  it('deux capsules empilées dans l’en-tête (visibles repliée) : verte « AGO officielle · N », rouge « AGO projetée · N », grisée à 0', async () => {
    donnees = DONNEES;
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const s = container.querySelector('[data-vgp-categorie="a_preparer"]')!;
    expect((s.querySelector('details') as HTMLDetailsElement).open).toBe(false);
    expect([...s.querySelectorAll('summary [data-vgp-capsules] > *')].map((x) => [x.textContent, x.className])).toEqual([
      ['AGO officielle · 1', 'vgp-capsule vgp-capsule--vert'], ['AGO projetée · 0', 'vgp-capsule vgp-capsule--zero']]);
    expect(container.querySelector('[data-vgp-categorie="urgence"] [data-vgp-capsule="projetee"]')?.className).toBe('vgp-capsule vgp-capsule--rouge');
    const src = readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8');
    expect(src).toContain('.vgp-capsules{margin-left:auto;display:flex;flex-direction:column;'); // l'une au-dessus de l'autre
  });
  it('pas de capsules sur « Dates / copropriétés manquantes », la rubrique du mail ni « Restitutions faites » ; 🔴 (25/11) « Alerte restitution en retard » a les siennes', async () => {
    donnees = DONNEES;
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    for (const sel of ['[data-vgp-categorie="manquantes"]', '[data-vgp-alerte-mail]', '[data-vgp-faites]']) expect(container.querySelector(`${sel} [data-vgp-capsules]`)).toBeNull();
    expect(container.querySelectorAll('[data-vgp-capsules]')).toHaveLength(5);
  });
  it('avec une recherche, capsules et compteurs reflètent les résultats filtrés', async () => {
    donnees = DONNEES;
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const el = container.querySelector('[data-vgp-recherche]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, 'off'); el.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(capsules('retard')).toEqual({ compteur: 2, officielle: 2, projetee: 0, nombre: 2 });
    expect(container.querySelector('[data-vgp-categorie="urgence"]')).toBeNull();
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, 'léo'); el.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(capsules('urgence')).toEqual({ compteur: 1, officielle: 0, projetee: 1, nombre: 1 });
  });
});

/** 🔴 Arno (25/11/2026) — « compter en locataires partout » : la pastille « Urgence » (accueil Location, et colonne de gauche de la Gestion par le même `usePastillesVingt`) compte des LOCATAIRES. */
describe('🔴 Arno (25/11/2026) — la pastille « Urgence » compte des locataires', () => {
  it('une colocation en urgence (une ligne, deux locataires) + DURAND Léo : pastille 3, = le compteur de la catégorie', async () => {
    const coloc = { ...LU.lignes[1], sortieId: 31, lotId: 31, locataires: ['COLOC Un', 'COLOC Deux'] };
    donnees = { ...LU, lignes: [...LU.lignes, coloc] };
    await rendre(createElement(BoutonVingtPourcent));
    expect(container.querySelector('[data-pastille-vingt-total]')?.textContent).toBe('5'); // 3 locataires en urgence + 🔴 26/11 : 2 locataires sans date
    expect(container.querySelector('a[data-bouton-vingt-pourcent]')?.getAttribute('aria-label')).toBe('20 % à restituer — 0 locataire en retard de restitution · 3 locataires en urgence · 2 locataires sans date d’AGO (copropriété à compléter)');
    act(() => root.unmount()); root = createRoot(container);
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(container.querySelector('[data-vgp-categorie="urgence"] [data-vgp-compteur]')?.textContent).toBe('3');
    expect(container.querySelectorAll('[data-vgp-categorie="urgence"] [data-vgp-sortie]')).toHaveLength(2);
    // la Gestion lit la même pastille (même hook, même calcul)
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8')).toContain('const pastillesVingt = usePastillesVingt(API_PREAVIS_GESTION);');
  });
});

/** 🔴 Arno (25/11/2026, 10h14) — « pour les 2 blocs gris d'extrémité, agrandir légèrement l'espace avec les autres blocs en contact » : le double de l'écart des blocs colorés. */
describe('🔴 Arno (25/11/2026, 10h14) — l’écart des deux blocs gris d’extrémité', () => {
  it('écart des blocs colorés inchangé (14 px) ; « Dates / copropriétés manquantes » et « Restitutions faites » : 14 px de plus, sans règle propre au téléphone', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8');
    const css = src.slice(src.indexOf('export const CSS_VINGT_POURCENT'));
    expect(css).toContain('.vgp{display:flex;flex-direction:column;gap:14px;min-width:0}');
    expect(css).toContain('.vgp-bloc.vgp-manquantes{margin-bottom:14px}');
    expect(css).toContain('.vgp-bloc.vgp-faites{margin-top:14px}');
    const mobile = css.slice(css.indexOf('@media (max-width:640px)'));
    expect(mobile).not.toMatch(/vgp-manquantes|vgp-faites|\.vgp\{/);
  });
});

/** 🔴 Arno (25/11/2026, 10h14) — « Le bloc Dates / copropriétés manquantes ne doit apparaître que s'il contient des locataires ». */
describe('🔴 Arno (25/11/2026, 10h14) — le bloc des dates manquantes seulement s’il contient des locataires', () => {
  const taper = async (v: string) => {
    const el = container.querySelector('[data-vgp-recherche]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  const blocs = () => [...container.querySelectorAll('section')].map((s) => s.getAttribute('data-vgp-categorie') ?? s.getAttribute('data-vgp-teinte'));
  it('aucune copropriété à compléter : bloc absent, le bloc suivant passe en tête (son écart disparaît avec lui)', async () => {
    donnees = { ...LU, manquantes: [], lignes: [LU.lignes[0], LU.lignes[1], RETARD], faites: [] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(container.querySelector('[data-vgp-categorie="manquantes"]')).toBeNull();
    expect(blocs()[0]).toBe('retard');
  });
  it('des copropriétés à compléter mais aucun locataire en attente dedans : bloc absent', async () => {
    donnees = { ...LU, manquantes: [{ ...LU.manquantes[0], cle: 'copro-99', coproprieteId: 99, locataires: [] }], lignes: [LU.lignes[0]], faites: [] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(container.querySelector('[data-vgp-categorie="manquantes"]')).toBeNull();
  });
  it('avec des locataires : présent ; la recherche qui n’y trouve rien le retire, l’effacer le rend', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(blocs()[0]).toBe('manquantes');
    await taper('dupont');
    expect(container.querySelector('[data-vgp-categorie="manquantes"]')).toBeNull();
    await taper('');
    expect(blocs()[0]).toBe('manquantes');
  });
  it('la pastille de l’accueil reste masquée à 0', async () => {
    donnees = { ...LU, manquantes: [], lignes: LU.lignes.filter((l) => l.sortieId === 5) };
    await rendre(createElement(BoutonVingtPourcent));
    expect(container.querySelector('[data-pastille-vingt-total]')).toBeNull();
  });
});

/** 🔴 Arno (25/11/2026, 10h14) — « Dates manquantes » s'appelle désormais « Dates / copropriétés manquantes », partout. */
describe('🔴 Arno (25/11/2026, 10h14) — « Dates / copropriétés manquantes »', () => {
  it('titre et nom du bloc à l’écran ; l’ancien intitulé n’apparaît plus nulle part (écran, colonne de gauche de la Gestion)', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const b = container.querySelector('[data-vgp-categorie="manquantes"]')!;
    expect(b.getAttribute('aria-label')).toBe('Dates / copropriétés manquantes');
    expect(b.querySelector('summary')?.firstChild?.textContent).toBe('Dates / copropriétés manquantes');
    expect(container.textContent).not.toContain('Dates manquantes');
    for (const f of ['app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'app/lib/location/vingtPourcent.ts', 'app/(admin)/admin/(protected)/gestion/PleinEcranBoite.tsx',
      'app/(admin)/admin/(protected)/location/BoutonVingtPourcent.tsx', 'app/lib/location/alerteVingt.ts']) expect(readFileSync(f, 'utf8'), f).not.toMatch(/[Dd]ates manquantes/);
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/PleinEcranBoite.tsx', 'utf8')).toContain('date limite de restitution, dates / copropriétés manquantes');
  });
});

/** 🔴🔴 Arno (25/11/2026) — « faire une seule capsule rouge qui cumule le nombre d'alertes » (bouton de l'accueil Location ET entrée de la colonne de gauche de la Gestion). */
describe('🔴🔴 Arno (25/11/2026) — une seule pastille rouge qui cumule les alertes', () => {
  const urgents = (n: number) => Array.from({ length: n }, (_, i) => ({ ...LU.lignes[1], sortieId: 100 + i, lotId: 100 + i, locataires: [`URG ${i}`] }));
  // 🔴 (26/11) 4 locataires SANS date, chacun dans sa copropriété sans AGO
  const sansDate = (n: number) => Array.from({ length: n }, (_, i) => ({ ...LU.lignes[2], sortieId: 200 + i, lotId: 200 + i, locataires: [`SANS ${i}`],
    copropriete: { id: 200 + i, libelle: `Copro ${i}`, aRattacher: false }, cleCopro: `copro-${200 + i}` }));
  it('accueil Location : UNE pastille rouge vif en haut à droite, total = urgences + locataires sans date (2 + 4 = 6) ; le détail au survol et pour les lecteurs d’écran', async () => {
    donnees = { ...LU, manquantes: [], lignes: [...urgents(2), ...sansDate(4)] };
    await rendre(createElement(BoutonVingtPourcent));
    const b = container.querySelector('a[data-bouton-vingt-pourcent]')!;
    const p = b.querySelectorAll('.bvp-pastille');
    expect(p).toHaveLength(1);
    expect(p[0].textContent).toBe('6');
    expect(p[0].getAttribute('title')).toBe('0 locataire en retard de restitution · 2 locataires en urgence · 4 locataires sans date d’AGO (copropriété à compléter)');
    expect(b.getAttribute('aria-label')).toBe('20 % à restituer — 0 locataire en retard de restitution · 2 locataires en urgence · 4 locataires sans date d’AGO (copropriété à compléter)');
    const css = readFileSync('app/(admin)/admin/(protected)/location/BoutonVingtPourcent.tsx', 'utf8');
    expect(css).toContain('.bvp-pastille{position:absolute;top:-8px;right:-8px;');
    expect(css).toContain('background:var(--color-svv-rouge-vif)');
    expect(css).not.toContain('bvp-pastille--urgence');
  });
  it('un seul côté : « 1 locataire en urgence · 0 locataire sans date » ; masquée à 0 (nom accessible : le titre seul)', async () => {
    donnees = { ...LU, manquantes: [], lignes: urgents(1) };
    await rendre(createElement(BoutonVingtPourcent));
    expect(container.querySelector('[data-pastille-vingt-total]')?.getAttribute('title')).toBe('0 locataire en retard de restitution · 1 locataire en urgence · 0 locataire sans date d’AGO (copropriété à compléter)');
    act(() => root.unmount()); root = createRoot(container);
    donnees = { ...LU, manquantes: [], lignes: [] };
    await rendre(createElement(BoutonVingtPourcent));
    expect(container.querySelector('.bvp-pastille')).toBeNull();
    expect(container.querySelector('a[data-bouton-vingt-pourcent]')?.getAttribute('aria-label')).toBe('20 % à restituer');
  });
  it('colonne de gauche de la Gestion : une seule pastille, même total, même détail au survol et pour les lecteurs d’écran', () => {
    const s = readFileSync('app/(admin)/admin/(protected)/gestion/PleinEcranBoite.tsx', 'utf8');
    const entree = s.slice(s.indexOf('{onVingtPourcent && ('), s.indexOf('{onEntretiens && (')) /* (01/12/2026) « Entretiens » suit le 20 %, avant « Syndics » */;
    // une seule pastille ROUGE ; 🔴 (25/11) plus la pastille VERTE des restitutions à préparer ou à faire
    expect(entree.match(/cm-pastille-jour cm-pastille-vif/g)).toHaveLength(1);
    expect(entree.match(/cm-pastille-jour cm-pastille-vert/g)).toHaveLength(1);
    expect(entree).toContain("pastilleVingt({ retards: vingtRetards, urgences: vingtUrgences, copros: vingtCopros })");
    expect(entree).toContain('title={p.detail} aria-label={p.detail}>{p.total}</span>)}');
    expect(entree).not.toMatch(/data-pastille-vingt-(copros|urgence)/);
  });
  it('les compteurs de l’écran « 20 % à restituer » : 🔴 26/11 « Dates / copropriétés manquantes » en locataires (= le 3e terme de la pastille)', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(container.querySelector('[data-vgp-categorie="manquantes"] [data-vgp-compteur]')?.textContent).toBe('2');
    expect(container.querySelector('[data-vgp-categorie="urgence"] [data-vgp-compteur]')?.textContent).toBe('1');
  });
});

/** 🔴 Arno (25/11/2026) — « renommer « En attente » en « AGO > 1 mois – En attente » et « À préparer » en « AGO < 1 mois – À préparer » » ; classement inchangé. */
describe('🔴 Arno (25/11/2026) — les titres « AGO > 1 mois – En attente » et « AGO < 1 mois – À préparer »', () => {
  const L = (sortieId: number, ago: string, limite: string, statut: 'officielle' | 'projetee') => ({ ...LU.lignes[0], sortieId, lotId: sortieId, locataires: [`LOC ${sortieId}`], cleCopro: 'copro-10',
    suivi: { etat: 'ok' as const, exercice: '2025-12-31', ago: { date: ago, statut }, incertaine: false, limite, alerte: 'a_venir' as const, joursRestants: 0 } });
  it('titres et noms accessibles ; 🔴 (25/11) une AGO officielle lointaine va dans « AGO > 1 mois – En attente » ; l’ancien intitulé seul n’apparaît plus', async () => {
    donnees = { ...LU, faites: [], lignes: [...LU.lignes, L(13, '2026-12-10', '2027-01-10', 'projetee'), L(14, '2027-09-01', '2027-10-01', 'officielle')] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const titre = (cat: string) => container.querySelector(`[data-vgp-categorie="${cat}"] summary`)?.firstChild?.textContent;
    expect(titre('a_preparer')).toBe('AGO < 1 mois – À préparer');
    expect(titre('en_attente')).toBe('AGO > 1 mois – En attente');
    expect(container.querySelector('[data-vgp-categorie="a_preparer"]')?.getAttribute('aria-label')).toBe('AGO < 1 mois – À préparer');
    expect(container.querySelector('[data-vgp-categorie="en_attente"]')?.getAttribute('aria-label')).toBe('AGO > 1 mois – En attente');
    expect([...container.querySelectorAll('[data-vgp-categorie="a_preparer"] [data-vgp-sortie]')].map((x) => x.getAttribute('data-vgp-sortie'))).toEqual(['13']);
    expect([...container.querySelectorAll('[data-vgp-categorie="en_attente"] [data-vgp-sortie]')].map((x) => x.getAttribute('data-vgp-sortie'))).toEqual(['5', '14']); // par date limite : 25/04/2027 puis 01/10/2027
    const texte = (container.textContent ?? '').replace(/AGO [<>] 1 mois – (À préparer|En attente)/g, '');
    expect(texte).not.toMatch(/À préparer|En attente/);
  });
  it('le mail du lundi ne cite pas ces titres (rien à renommer)', () => {
    expect(readFileSync('app/lib/location/alerteVingt.ts', 'utf8')).not.toMatch(/À préparer|En attente/);
  });
});

/**
 * 🔴 Arno (25/11/2026) — « n'afficher la ligne "Alerte du lundi" que si elle contient un locataire » ; 🔴🔴 (25/11) remplacée par la catégorie
 * « Alerte restitution en retard », elle aussi ABSENTE SI VIDE (recherche comprise).
 */
describe('🔴🔴 Arno (25/11/2026) — « Alerte restitution en retard » : une catégorie, absente si vide', () => {
  const taper = async (v: string) => {
    const el = container.querySelector('[data-vgp-recherche]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  it('personne en retard : catégorie absente (et son espace) ; « Urgence » suit « Dates / copropriétés manquantes »', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(container.querySelector('[data-vgp-categorie="retard"]')).toBeNull();
    expect([...container.querySelectorAll('section')].map((s) => s.getAttribute('aria-label')).slice(0, 2)).toEqual(['Dates / copropriétés manquantes', 'Urgence']);
  });
  it('une ligne en retard : catégorie présente, comme les autres (compteur, capsules, ligne, « Faire restitution », « Dépassé de N jours » en rouge)', async () => {
    donnees = { ...LU, lignes: [...LU.lignes, RETARD] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const c = container.querySelector('[data-vgp-categorie="retard"]')!;
    expect(c.querySelector('summary [data-vgp-compteur]')?.textContent).toBe('1');
    expect(c.querySelector('summary [data-vgp-compteur]')?.className).toBe('vgp-pastille');
    expect(c.querySelector('[data-vgp-capsule="officielle"]')?.textContent).toBe('AGO officielle · 1');
    const r = c.querySelector('[data-vgp-sortie="8"]')!;
    expect([r.querySelector('[data-vgp-rebours]')?.textContent, r.querySelector('[data-vgp-rebours]')?.className]).toEqual(['Dépassé de 39 jours', 'vgp-rebours vgp-rebours--rouge']);
    expect(r.querySelector('[data-vgp-restituer]')?.textContent).toBe('Faire restitution');
    // un locataire n'est que dans une catégorie
    expect(container.querySelectorAll('[data-vgp-sortie="8"]')).toHaveLength(1);
  });
  it('recherche : présente si les résultats contiennent un locataire en retard, absente sinon ; l’effacer la rend', async () => {
    donnees = { ...LU, lignes: [...LU.lignes, RETARD] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await taper('rémi');
    expect(container.querySelector('[data-vgp-categorie="retard"]')).not.toBeNull();
    expect((container.querySelector('[data-vgp-categorie="retard"] > details') as HTMLDetailsElement).open).toBe(true);
    await taper('dupont');
    expect(container.querySelector('[data-vgp-categorie="retard"]')).toBeNull();
    await taper('');
    expect(container.querySelector('[data-vgp-categorie="retard"]')).not.toBeNull();
  });
  it('🔴 (25/11, choix d’Arno) une AGO PROJETÉE dont la date limite est passée va en « Alerte », en gardant la mention orange « AGO à confirmer — saisir la date officielle »', async () => {
    const proj = { ...RETARD, sortieId: 9, lotId: 9, locataires: ['PROJ Paul'], suivi: { ...RETARD.suivi, ago: { date: '2026-09-15', statut: 'projetee' as const } } };
    donnees = { ...LU, lignes: [...LU.lignes, proj] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(container.querySelector('[data-vgp-categorie="urgence"] [data-vgp-sortie="9"]')).toBeNull();
    const l = container.querySelector('[data-vgp-categorie="retard"] [data-vgp-sortie="9"]')!;
    expect(container.querySelector('[data-vgp-categorie="retard"] [data-vgp-capsule="projetee"]')?.getAttribute('data-vgp-capsule-nombre')).toBe('1');
    expect(l.querySelector('[data-vgp-ago-a-confirmer]')?.textContent).toBe('AGO à confirmer — saisir la date officielle');
    expect(l.querySelector('[data-vgp-ago-a-confirmer]')?.className).toBe('vgp-incertaine vgp-une-ligne'); // orange
    // une date provisoire (arrêté manquant) garde sa mention
    expect(container.querySelector('[data-vgp-sortie="7"] [data-vgp-incertaine]')?.textContent).toBe('date provisoire — arrêté manquant');
    // arrêté connu : pas de mention « arrêté manquant » sous « AGO à confirmer »
    expect(l.querySelector('[data-vgp-incertaine]')).toBeNull();
  });
  // 🔴🔴 DÉCISION D'ARNO (26/11/2026) — le cas « _TEST ARRETE COMPTES 20 POURCENT Locataire 3 » : copropriété avec une AGO connue mais SANS arrêté des
  //    comptes, AGO projetée dont la limite est passée → « Alerte restitution en retard » SEULEMENT, avec « AGO à confirmer » ET « date provisoire —
  //    arrêté manquant » (avant, « AGO à confirmer » la remplaçait : l'arrêté manquant n'était dit que par le bloc de la copropriété) + « Fiche copropriété »
  it('🔴 26/11 : AGO projetée dépassée ET arrêté manquant → « Alerte » seulement, les deux mentions, « Fiche copropriété » ; absent de « Dates / copropriétés manquantes »', async () => {
    const l3 = { ...RETARD, sortieId: 19, lotId: 19, locataires: ['_TEST Locataire 3'], arrete: null, immeuble: 'trois', cleCopro: 'copro-312',
      copropriete: { id: 312, libelle: '3 rue T', aRattacher: false },
      suivi: { etat: 'ok' as const, exercice: null, ago: { date: '2026-09-22', statut: 'projetee' as const }, incertaine: true, limite: '2026-10-22', alerte: 'depassee' as const, joursRestants: -32 } };
    donnees = { ...LU, manquantes: [...LU.manquantes, { cle: 'copro-312', coproprieteId: 312, libelle: '3 rue T', immeuble: 'trois', lotId: 19, manque: ['arrete'], locataires: ['_TEST Locataire 3'] }],
      lignes: [...LU.lignes, l3] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect([...container.querySelectorAll('[data-vgp-sortie="19"], [data-vgp-concerne="19"]')].map((x) => x.closest('[data-vgp-categorie]')?.getAttribute('data-vgp-categorie'))).toEqual(['retard']);
    expect(container.querySelector('[data-vgp-manque="copro-312"]')).toBeNull();
    const l = container.querySelector('[data-vgp-categorie="retard"] [data-vgp-sortie="19"]')!;
    expect(l.querySelector('[data-vgp-ago-a-confirmer]')?.textContent).toBe('AGO à confirmer — saisir la date officielle');
    expect(l.querySelector('[data-vgp-incertaine]')?.textContent).toBe('date provisoire — arrêté manquant');
    expect(l.querySelector('[data-vgp-fiche="19"]')?.textContent).toBe('Fiche copropriété');
    await act(async () => { (l.querySelector('[data-vgp-fiche="19"]') as HTMLButtonElement).click(); });
    expect(fiche).toHaveBeenLastCalledWith(expect.objectContaining({ immeuble: 'trois' }));
    // la pastille du bloc et celle du bouton : en locataires, sans doublon (MARTIN Paul + MARTIN Léa ; Locataire 3 compté une seule fois, en retard)
    expect(container.querySelector('[data-vgp-categorie="manquantes"] [data-vgp-compteur]')?.textContent).toBe('2');
    act(() => root.unmount()); root = createRoot(container);
    await rendre(createElement(BoutonVingtPourcent));
    expect(container.querySelector('[data-pastille-vingt-total]')?.getAttribute('title')).toBe('1 locataire en retard de restitution · 1 locataire en urgence · 2 locataires sans date d’AGO (copropriété à compléter)');
  });
});

/**
 * 🔴🔴 Arno (25/11/2026) — « Couleur des boutons de raccourci « 20 % à restituer » : rouge si au moins 1 locataire en « Alerte restitution en retard » ;
 * sinon orange si au moins 1 en « Urgence » ; sinon couleur d'origine. Pastille unique conservée […], détail au survol mis à jour avec les trois nombres. »
 */
describe('🔴🔴 Arno (25/11/2026) — la couleur des boutons « 20 % à restituer »', () => {
  const sansUrgence = LU.lignes.filter((l) => l.sortieId !== 7);
  const bouton = () => container.querySelector('a[data-bouton-vingt-pourcent]')!;
  it('accueil Location : rouge (un en retard), orange (une urgence, aucun retard), d’origine (ni l’un ni l’autre)', async () => {
    donnees = { ...LU, lignes: [...LU.lignes, RETARD] };
    await rendre(createElement(BoutonVingtPourcent));
    expect([bouton().getAttribute('data-vgp-niveau'), bouton().className]).toEqual(['rouge', 'svv-btn svv-btn-outline gst-btn bvp bvp--rouge trame-alerte']); // 🔴 (01/12/2026, 17h29) la trame partagée
    // total = 1 retard + 1 urgence (DURAND Léo) + 🔴 26/11 : 2 locataires sans date ; le détail dit les trois
    const p = bouton().querySelector('[data-pastille-vingt-total]')!;
    expect([p.textContent, p.getAttribute('title')]).toEqual(['4', '1 locataire en retard de restitution · 1 locataire en urgence · 2 locataires sans date d’AGO (copropriété à compléter)']);
    act(() => root.unmount()); root = createRoot(container);
    donnees = LU;
    await rendre(createElement(BoutonVingtPourcent));
    expect([bouton().getAttribute('data-vgp-niveau'), bouton().className]).toEqual(['orange', 'svv-btn svv-btn-outline gst-btn bvp bvp--orange']);
    act(() => root.unmount()); root = createRoot(container);
    donnees = { ...LU, lignes: sansUrgence };
    await rendre(createElement(BoutonVingtPourcent));
    expect([bouton().getAttribute('data-vgp-niveau'), bouton().className]).toEqual(['origine', 'svv-btn svv-btn-outline gst-btn bvp']);
    expect(bouton().querySelector('[data-pastille-vingt-total]')?.textContent).toBe('2'); // 🔴 26/11 : MARTIN Paul et MARTIN Léa, sans date
  });
  it('couleurs lisibles en clair et en sombre : paires de jetons fond / texte (rouge-soft / red-dark, orange-soft / orange), liseré coloré', () => {
    const b = readFileSync('app/(admin)/admin/(protected)/location/BoutonVingtPourcent.tsx', 'utf8');
    // 🔴 (Arno, 01/12/2026, 17h29) le rouge d'alerte : UNE règle partagée (globals.css, .trame-alerte), plus de copie dans les boutons
    expect(readFileSync('app/globals.css', 'utf8')).toContain('.svv-btn.trame-alerte,.svv-btn.trame-alerte:hover,.cm-entree.trame-alerte,.cm-entree.trame-alerte:hover{background:var(--color-svv-red-soft);border-color:var(--color-svv-red);color:var(--color-svv-red-dark)}');
    expect(b).not.toContain('.bvp.bvp--rouge{');
    expect(b).toContain('.bvp.bvp--orange{background:var(--color-svv-orange-soft);border-color:var(--color-svv-urgence-orange);color:var(--color-svv-orange)}');
    const c = readFileSync('app/(admin)/admin/(protected)/gestion/ColonneMode.tsx', 'utf8');
    expect(c).not.toContain('.cm-entree.cm-entree--vgp-rouge{');
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/PleinEcranBoite.tsx', 'utf8')).toContain("${p.niveau === 'rouge' ? ' trame-alerte' : ''}${actifR('vingt_pourcent')}`} aria-current={courantR('vingt_pourcent')} data-raccourci=\"vingt-pourcent\"");
    expect(c).toContain('.cm-entree.cm-entree--vgp-orange{background:var(--color-svv-orange-soft);border-color:var(--color-svv-urgence-orange);color:var(--color-svv-orange)}');
    // contraste mesuré sur les vraies valeurs des jetons (clair, puis sombre)
    const css = readFileSync('app/globals.css', 'utf8');
    const v = (n: string): string[] => [...css.matchAll(new RegExp(`${n}:\\s*(#[0-9a-fA-F]{6})`, 'g'))].map((m) => m[1]);
    const lum = (h: string): number => { const [r, g, bb] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * bb; };
    const ct = (a: string, bb: string): number => { const [x, y] = [lum(a), lum(bb)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    for (const i of [0, 1]) {
      expect(ct(v('--color-svv-red-dark')[i], v('--color-svv-red-soft')[i])).toBeGreaterThanOrEqual(4.5);
      expect(ct(v('--color-svv-orange')[i], v('--color-svv-orange-soft')[i])).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('colonne de gauche de la Gestion : même règle (rouge / orange / d’origine), lue sur la même pastille', () => {
    const s = readFileSync('app/(admin)/admin/(protected)/gestion/PleinEcranBoite.tsx', 'utf8');
    const entree = s.slice(s.indexOf('{onVingtPourcent && ('), s.indexOf('{onEntretiens && (')) /* (01/12/2026) « Entretiens » suit le 20 %, avant « Syndics » */;
    expect(entree).toContain("className={`cm-entree${p.niveau !== null ? ` cm-entree--vgp-${p.niveau}` : ''}${p.niveau === 'rouge' ? ' trame-alerte' : ''}${actifR('vingt_pourcent')}`}"); // 🔴 (17h29) la trame partagée
    expect(entree).toContain("data-vgp-niveau={p.niveau ?? 'origine'}");
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8')).toContain('vingtRetards={pastillesVingt.retards}');
  });
});

/** 🔴 Arno (25/11/2026) — renommer « AG passée — restitution à faire » en « AGO passée — restitution à faire » partout ; règles inchangées. */
describe('🔴 Arno (25/11/2026) — « AGO passée — restitution à faire »', () => {
  it('titre et nom accessible ; la ligne d’AGO du 10/11 y reste (règle inchangée) ; l’ancien intitulé n’apparaît plus, ni à l’écran ni dans le mail', async () => {
    const L12 = { ...LU.lignes[0], sortieId: 12, lotId: 12, locataires: ['PASSEE Paul'], cleCopro: 'copro-10',
      suivi: { etat: 'ok' as const, exercice: '2025-12-31', ago: { date: '2026-11-10', statut: 'officielle' as const }, incertaine: false, limite: '2026-12-10', alerte: 'a_venir' as const, joursRestants: 17 } };
    donnees = { ...LU, lignes: [...LU.lignes, L12] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const c = container.querySelector('[data-vgp-categorie="ag_passee"]')!;
    expect(c.getAttribute('aria-label')).toBe('AGO passée — restitution à faire');
    expect(c.querySelector('summary')?.firstChild?.textContent).toBe('AGO passée — restitution à faire');
    expect([...c.querySelectorAll('[data-vgp-sortie]')].map((x) => x.getAttribute('data-vgp-sortie'))).toEqual(['12']);
    expect(container.textContent).not.toMatch(/(^|[^O])AG passée/);
    for (const f of ['app/lib/location/vingtPourcent.ts', 'app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'app/lib/location/alerteVingt.ts'])
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/\bAG passée/);
  });
});

/**
 * 🔴🔴 Arno (25/11/2026) — « lorsque l'on clique sur l'un des deux cartouches AGO à droite de la ligne de catégorie, il ne doit s'afficher que les
 * locataires concernés par ce statut, et pas l'autre ; lorsque l'on clique ailleurs sur la ligne, ne pas changer le comportement actuel ».
 */
describe('🔴🔴 Arno (25/11/2026) — les capsules AGO filtrent la catégorie', () => {
  const L = (sortieId: number, statut: 'officielle' | 'projetee', nom: string, incertaine = false) => ({ ...LU.lignes[0], sortieId, lotId: sortieId, locataires: [nom], logement: `${sortieId} rue F`,
    cleCopro: 'copro-10', arrete: incertaine ? null : { jour: 31, mois: 12 },
    suivi: { etat: 'ok' as const, exercice: '2025-12-31', ago: { date: '2026-12-12', statut }, incertaine, limite: '2027-01-12', alerte: 'a_venir' as const, joursRestants: 300 } });
  // « AGO < 1 mois – À préparer » : deux officielles (dont une provisoire → projetée) ; une projetée proche
  const PREP = [L(31, 'officielle', 'OFF Anne'), L(32, 'officielle', 'PROV Bruno', true), { ...L(33, 'projetee', 'PROJ Carla'),
    suivi: { etat: 'ok' as const, exercice: '2025-12-31', ago: { date: '2026-12-10', statut: 'projetee' as const }, incertaine: false, limite: '2027-01-10', alerte: 'a_venir' as const, joursRestants: 48 } }];
  const sec = () => container.querySelector('[data-vgp-categorie="a_preparer"]')!;
  const det = () => sec().querySelector('details') as HTMLDetailsElement;
  const caps = (k: string) => sec().querySelector(`summary [data-vgp-capsule="${k}"]`) as HTMLElement;
  const vues = () => [...sec().querySelectorAll('[data-vgp-sortie]')].map((x) => Number(x.getAttribute('data-vgp-sortie')));
  const cliquer = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); };
  const taper = async (v: string) => {
    const el = container.querySelector('[data-vgp-recherche]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  beforeEach(() => { donnees = { ...LU, lignes: [...LU.lignes, ...PREP], faites: [] }; });
  it('« AGO officielle · N » : la catégorie s’ouvre et n’affiche que ses officielles ; capsule pressée ; compteur et capsules inchangés', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(det().open).toBe(false);
    await cliquer(caps('officielle'));
    expect(det().open).toBe(true);
    expect(vues()).toEqual([31]);
    expect(caps('officielle').getAttribute('aria-pressed')).toBe('true');
    expect(caps('officielle').getAttribute('aria-label')).toBe('AGO officielle · 1 — filtre actif, cliquer pour tout afficher');
    expect(sec().querySelector('[data-vgp-filtre-actif]')?.textContent).toContain('Filtre actif : AGO officielle (1 locataire)');
    expect(sec().querySelector('summary [data-vgp-compteur]')?.textContent).toBe('3');
    expect([caps('officielle').textContent, caps('projetee').textContent]).toEqual(['AGO officielle · 1', 'AGO projetée · 2']);
  });
  it('« AGO projetée · N » : les projetées, date provisoire comprise ; l’autre capsule bascule le filtre ; la même le retire', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await cliquer(caps('projetee'));
    expect(vues().sort((a, b) => a - b)).toEqual([32, 33]);
    await cliquer(caps('officielle'));
    expect(vues()).toEqual([31]);
    expect(caps('projetee').getAttribute('aria-pressed')).toBe('false');
    await cliquer(caps('officielle')); // même capsule : filtre retiré, tout le contenu ; la catégorie reste ouverte
    expect(vues().sort((a, b) => a - b)).toEqual([31, 32, 33]);
    expect(det().open).toBe(true);
    expect(sec().querySelector('[data-vgp-filtre-actif]')).toBeNull();
  });
  it('un clic ailleurs sur l’en-tête : comportement d’avant (ouvrir / fermer) et filtre retiré', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await cliquer(caps('officielle'));
    expect(vues()).toEqual([31]);
    await cliquer(sec().querySelector('summary [data-vgp-compteur]')!); // ailleurs sur l'en-tête : la catégorie se ferme
    expect(det().open).toBe(false);
    await cliquer(sec().querySelector('summary')!); // et se rouvre avec TOUT le contenu
    expect(det().open).toBe(true);
    expect(vues().sort((a, b) => a - b)).toEqual([31, 32, 33]);
    expect(sec().getAttribute('data-vgp-filtre')).toBe('');
  });
  it('capsule à 0 : grisée, pas un bouton, le clic ne fait rien (ni filtre, ni ouverture)', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const zero = container.querySelector('[data-vgp-categorie="en_attente"] [data-vgp-capsule="officielle"]')!;
    expect([zero.tagName, zero.className, zero.textContent]).toEqual(['SPAN', 'vgp-capsule vgp-capsule--zero', 'AGO officielle · 0']);
    await cliquer(zero);
    expect((container.querySelector('[data-vgp-categorie="en_attente"] > details') as HTMLDetailsElement).open).toBe(false);
    // les capsules non nulles sont des boutons, utilisables au clavier
    expect(caps('officielle').tagName).toBe('BUTTON');
    expect(caps('officielle').getAttribute('type')).toBe('button');
  });
  it('se combine avec la recherche ; propre à chaque catégorie ; retiré quand la recherche est effacée', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await cliquer(caps('projetee'));
    await taper('carla'); // la recherche ne garde que PROJ Carla : le filtre « projetée » tient
    expect(vues()).toEqual([33]);
    expect(caps('projetee').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-vgp-categorie="en_attente"]')?.getAttribute('data-vgp-filtre') ?? '').toBe(''); // les autres catégories : sans filtre
    await taper('');
    expect(sec().getAttribute('data-vgp-filtre')).toBe('');
    expect(det().open).toBe(false); // tout se replie (décision du 25/11), filtre compris
    await act(async () => { det().open = true; det().dispatchEvent(new Event('toggle')); });
    expect(vues().sort((a, b) => a - b)).toEqual([31, 32, 33]);
  });
});

/**
 * 🔴🔴 Arno (25/11/2026) — « lorsque l'on enregistre la validation de restitution, il faut afficher une modale qui indique qu'en confirmant son choix
 * l'utilisateur confirme que la restitution de la somme d'argent est effective, que ce locataire sortira du suivi de restitution et qu'il passera
 * dans l'historique "Restitutions faites" ».
 */
describe('🔴🔴 Arno (25/11/2026) — la confirmation avant d’enregistrer une restitution', () => {
  let posts: Record<string, unknown>[];
  let resoudre: (() => void) | null;
  beforeEach(() => {
    posts = []; resoudre = null;
    donnees = { ...LU, restitutionDisponible: true, faites: [], lignes: [{ ...LU.lignes[0], contacts: { locataires: [{ nom: 'Alice DUPONT', email: null, telephone: null }], proprietaires: [] } }, LU.lignes[1], LU.lignes[2]] };
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'POST') {
        posts.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        await new Promise<void>((r) => { resoudre = r; }); // l'enregistrement « prend du temps » : un double clic tombe pendant l'envoi
        return { status: 200, json: async () => ({ etat: 'ok', data: { id: 1 } }) } as Response;
      }
      noter(u);
      return { status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
  });
  const saisir = (el: HTMLInputElement | HTMLTextAreaElement, v: string) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const ouvrir = async (montant: string, retenu = '') => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await act(async () => { (container.querySelector('[data-vgp-restituer="5"]') as HTMLButtonElement).click(); });
    const f = container.querySelector('[data-fenetre-restitution="5"]')!;
    // 🔴 (22h06) les 20 % retenus valent le montant restitué + l'ancien « retenu » ; une différence exige un motif
    const v = montant === '' ? '' : String(Number(montant.replace(',', '.')) + Number(retenu === '' ? 0 : retenu)).replace('.', ',');
    await act(async () => { saisir(f.querySelector('[data-restitution-vingt]') as HTMLInputElement, v); });
    await act(async () => { saisir(f.querySelector('[data-restitution-montant]') as HTMLInputElement, montant); });
    if (retenu !== '') await act(async () => { saisir(f.querySelector('[data-restitution-motif]') as HTMLTextAreaElement, 'régularisation de charges'); });
    await act(async () => { saisir(f.querySelector('[data-restitution-commentaire]') as HTMLTextAreaElement, 'Virement _TEST'); });
    await act(async () => { (f.querySelector('[data-restitution-enregistrer]') as HTMLButtonElement).click(); });
    return f;
  };
  const conf = () => container.querySelector('[data-confirmation-restitution="5"]');
  it('après les contrôles du formulaire : la confirmation, son titre, le récapitulatif (🔴 22h06) et l’attestation d’avant ; rien n’est écrit', async () => {
    await ouvrir('312,50');
    expect(conf()?.querySelector('[role="alertdialog"] h2')?.textContent).toBe('Confirmer la restitution');
    expect(conf()?.querySelector('[data-confirmation-recap]')?.textContent).toBe('Vous allez valider la restitution de 312,50 € et n’envoyer aucun mail.');
    expect([...conf()!.querySelectorAll('[data-confirmation-texte]')].map((p) => p.textContent)).toEqual([
      'En confirmant, vous attestez que la restitution de 312,50 € à Alice DUPONT a bien été effectuée le 23/11/2026. Ce locataire sortira du suivi des 20 % et passera dans l’historique « Restitutions faites ».']);
    expect([...conf()!.querySelectorAll('button')].map((b) => [b.textContent, b.className])).toEqual([
      ['Revenir', 'svv-btn svv-btn-outline gst-btn'], ['Confirmer la restitution', 'svv-btn svv-btn-primary gst-btn']]);
    expect(posts).toEqual([]);
  });
  it('un formulaire incomplet ne va pas jusqu’à la confirmation (contrôles habituels)', async () => {
    await ouvrir('');
    expect(conf()).toBeNull();
    expect(container.querySelector('[data-restitution-refus]')?.textContent).toContain('Indiquez le montant restitué');
  });
  it('🔴 (22h06) avec une différence : la somme conservée et son MOTIF (à la place de l’ancien « Montant retenu au titre des charges »)', async () => {
    await ouvrir('300', '40');
    expect([...conf()!.querySelectorAll('[data-confirmation-texte]')].map((p) => p.textContent)).toEqual([
      'En confirmant, vous attestez que la restitution de 300,00 € à Alice DUPONT a bien été effectuée le 23/11/2026. Ce locataire sortira du suivi des 20 % et passera dans l’historique « Restitutions faites ».']);
    expect(conf()?.querySelector('[data-confirmation-difference]')?.textContent).toBe('40,00 € conservés — motif : régularisation de charges');
  });
  it('« Revenir » : la confirmation se ferme, rien n’est écrit, la saisie est conservée', async () => {
    const f = await ouvrir('312,50', '40');
    await act(async () => { (container.querySelector('[data-confirmation-revenir]') as HTMLButtonElement).click(); });
    expect(conf()).toBeNull();
    expect(posts).toEqual([]);
    expect([(f.querySelector('[data-restitution-montant]') as HTMLInputElement).value, (f.querySelector('[data-restitution-motif]') as HTMLTextAreaElement).value,
      (f.querySelector('[data-restitution-commentaire]') as HTMLTextAreaElement).value]).toEqual(['312,50', 'régularisation de charges', 'Virement _TEST']);
    expect(container.querySelector('[data-fenetre-restitution="5"]')).not.toBeNull();
  });
  it('« Confirmer la restitution » : UN enregistrement, même sur un double clic ; puis la fenêtre se ferme et la liste se relit', async () => {
    await ouvrir('312,50');
    const b = container.querySelector('[data-confirmation-confirmer]') as HTMLButtonElement;
    await act(async () => { b.click(); b.click(); });
    await act(async () => { b.click(); });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toEqual({ action: 'restitution-20-faite', sortieId: 5, date: '2026-11-23', montantRestitue: '312,50', montantVingt: '312,5', motifDifference: '', commentaire: 'Virement _TEST' });
    await act(async () => { resoudre?.(); }); await calmer();
    expect(container.querySelector('[data-fenetre-restitution]')).toBeNull();
    expect(lectures.filter((u) => !u.includes('partenairesRestitution'))).toHaveLength(2);
  });
  it('colocataires : « A et B », au pluriel ; l’annulation depuis « Restitutions faites » est inchangée (sans confirmation nouvelle)', () => {
    expect(texteConfirmationRestitution({ noms: ['Paul MARTIN', 'Léa MARTIN'], date: '2026-11-20', montantRestitue: 100, montantRetenuCharges: null })).toEqual([
      'En confirmant, vous attestez que la restitution de 100,00 € à Paul MARTIN et Léa MARTIN a bien été effectuée le 20/11/2026. Ces locataires sortiront du suivi des 20 % et passeront dans l’historique « Restitutions faites ».']);
    const src = readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8');
    // 🔴 (22h51) la ligne de la restitution porte son annulation : même geste, même route
    expect(src).toContain("const motif = await geste({ action: 'restitution-20-annuler', restitutionId: f.id });");
  });
});

/** 🔴 Arno (25/11/2026) — le compteur de « AGO passée » et de « AGO < 1 mois – À préparer » : une pastille à fond VERT, comme les rouges des autres. */
describe('🔴 Arno (25/11/2026) — pastilles vertes de « AGO passée » et « AGO < 1 mois – À préparer »', () => {
  const L = (sortieId: number, ago: string, limite: string) => ({ ...LU.lignes[0], sortieId, lotId: sortieId, locataires: [`V ${sortieId}`], cleCopro: 'copro-10',
    suivi: { etat: 'ok' as const, exercice: '2025-12-31', ago: { date: ago, statut: 'officielle' as const }, incertaine: false, limite, alerte: 'a_venir' as const, joursRestants: 0 } });
  it('vertes quand la catégorie a des locataires ; grises à 0 ; les autres catégories gardent leur pastille (rouge / grise)', async () => {
    donnees = { ...LU, lignes: [...LU.lignes, L(12, '2026-11-10', '2026-12-10'), L(13, '2026-12-12', '2027-01-12')] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const cls = (cat: string) => container.querySelector(`[data-vgp-categorie="${cat}"] summary [data-vgp-compteur]`)?.className;
    expect(cls('ag_passee')).toBe('vgp-pastille vgp-pastille--vert');
    expect(cls('a_preparer')).toBe('vgp-pastille vgp-pastille--vert');
    expect(cls('urgence')).toBe('vgp-pastille');
    expect(cls('en_attente')).toBe('loc-pastille');
    act(() => root.unmount()); root = createRoot(container);
    donnees = LU;
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(container.querySelector('[data-vgp-categorie="ag_passee"] summary [data-vgp-compteur]')?.className).toBe('loc-pastille');
  });
  it('texte lisible en clair et en sombre : chiffre --color-svv-surface sur --color-svv-green-ink (≥ 4,5:1)', () => {
    expect(readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8')).toContain('.vgp-pastille.vgp-pastille--vert{background:var(--color-svv-green-ink)}');
    const css = readFileSync('app/globals.css', 'utf8');
    const v = (n: string): string[] => [...css.matchAll(new RegExp(`${n}:\\s*(#[0-9a-fA-F]{6})`, 'g'))].map((m) => m[1]);
    const lum = (h: string): number => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ct = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    for (const i of [0, 1]) expect(ct(v('--color-svv-surface')[i], v('--color-svv-green-ink')[i]), `thème ${i}`).toBeGreaterThanOrEqual(4.5);
  });
});

/** 🔴 Arno (25/11/2026) — en plus de la pastille rouge, une pastille VERTE en haut à gauche des boutons : « AGO passée » + « AGO < 1 mois – À préparer ». */
describe('🔴 Arno (25/11/2026) — la pastille verte des boutons « 20 % à restituer »', () => {
  const L = (sortieId: number, ago: string, limite: string, locataires = [`V ${sortieId}`]) => ({ ...LU.lignes[0], sortieId, lotId: sortieId, locataires, cleCopro: 'copro-10',
    suivi: { etat: 'ok' as const, exercice: '2025-12-31', ago: { date: ago, statut: 'officielle' as const }, incertaine: false, limite, alerte: 'a_venir' as const, joursRestants: 0 } });
  // 1 en « AGO passée » + 2 en « AGO < 1 mois – À préparer » (une colocation de deux) = 3
  const AVEC = [...LU.lignes, L(12, '2026-11-10', '2026-12-10'), L(13, '2026-12-12', '2027-01-12', ['CO Un', 'CO Deux'])];
  const bouton = () => container.querySelector('a[data-bouton-vingt-pourcent]')!;
  it('accueil Location : pastille verte en haut à gauche (1 + 2 = 3), la rouge inchangée en haut à droite ; détail « 3 restitutions à préparer ou à faire »', async () => {
    donnees = { ...LU, lignes: AVEC };
    await rendre(createElement(BoutonVingtPourcent));
    const v = bouton().querySelector('[data-pastille-vingt-preparer]')!;
    expect([v.textContent, v.className, v.getAttribute('title')]).toEqual(['3', 'bvp-pastille bvp-pastille--vert', '3 restitutions à préparer ou à faire']);
    const r = bouton().querySelector('[data-pastille-vingt-total]')!;
    expect([r.textContent, r.className]).toEqual(['3', 'bvp-pastille']); // DURAND Léo (urgence) + 🔴 26/11 : 2 locataires sans date
    expect(bouton().getAttribute('aria-label')).toBe('20 % à restituer — 0 locataire en retard de restitution · 1 locataire en urgence · 2 locataires sans date d’AGO (copropriété à compléter) · 3 restitutions à préparer ou à faire');
    expect(bouton().getAttribute('data-vgp-niveau')).toBe('orange'); // couleur du bouton inchangée (urgence → orange)
    const css = readFileSync('app/(admin)/admin/(protected)/location/BoutonVingtPourcent.tsx', 'utf8');
    expect(css).toContain('.bvp-pastille.bvp-pastille--vert{right:auto;left:-8px;background:var(--color-svv-green-ink)}');
  });
  it('masquée à 0 ; singulier « 1 restitution à préparer ou à faire »', async () => {
    await rendre(createElement(BoutonVingtPourcent));
    expect(bouton().querySelector('[data-pastille-vingt-preparer]')).toBeNull();
    act(() => root.unmount()); root = createRoot(container);
    donnees = { ...LU, lignes: [...LU.lignes, L(12, '2026-11-10', '2026-12-10')] };
    await rendre(createElement(BoutonVingtPourcent));
    expect(bouton().querySelector('[data-pastille-vingt-preparer]')?.getAttribute('title')).toBe('1 restitution à préparer ou à faire');
  });
  it('colonne de gauche de la Gestion : la verte à gauche de la rouge, même nombre et même détail ; la rouge inchangée', () => {
    const s = readFileSync('app/(admin)/admin/(protected)/gestion/PleinEcranBoite.tsx', 'utf8');
    const entree = s.slice(s.indexOf('{onVingtPourcent && ('), s.indexOf('{onEntretiens && (')) /* (01/12/2026) « Entretiens » suit le 20 %, avant « Syndics » */;
    expect(entree.indexOf('cm-pastille-vert')).toBeLessThan(entree.indexOf('cm-pastille-vif'));
    expect(entree).toContain('data-pastille-vingt-preparer={preparer} title={detailAPreparer(preparer)} aria-label={detailAPreparer(preparer)}');
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8')).toContain('vingtAPreparer={pastillesVingt.aPreparer}');
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/ColonneMode.tsx', 'utf8')).toContain('.cm-pastille-jour.cm-pastille-vert{background:var(--color-svv-green-ink)}');
  });
});

/** 🔴 Arno (25/11/2026, retrait accordé) — plus de rubrique « Arrêté des comptes » dans le détail déplié : doublon de « Exercice clos le … ». */
describe('🔴 Arno (25/11/2026) — « Arrêté des comptes » retiré du détail', () => {
  it('le détail : Copropriété, Date de sortie, Exercice concerné, Dernière AGO ; l’exercice dit la clôture, ou que l’arrêté manque', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const a = container.querySelector('[data-vgp-sortie="5"] [data-vgp-detail]')!;
    expect([...a.querySelectorAll('dt')].map((x) => x.textContent)).not.toContain('Arrêté des comptes');
    // 🔴🔴 (Arno, 16/12/2026, 17h18) « Clos le 31/12/2026 » / « → AGO du … » ; la clôture inconnue : « À renseigner » et « date de clôture manquante »
    expect(valeurCase(a, 'exercice')).toBe('Clos le 31/12/2026 → AGO du 25/03/2027 estimée');
    const sept = container.querySelector('[data-vgp-sortie="7"]')!;
    expect(valeurCase(sept, 'exercice')).toBe('À renseigner');
    expect(sept.querySelector('[data-vgp-exercice] [data-vgp-note-cloture]')?.textContent).toBe('date de clôture manquante');
    expect(container.querySelectorAll('[data-vgp-arrete]')).toHaveLength(0);
  });
});

/**
 * 🔴🔴 Arno (25/11/2026) — « Bouton « Envoyer un mail », aligné à droite sur la ligne « LOCATAIRE / PROPRIÉTAIRE » du détail. Clic : notre module d'envoi de
 * mail EXISTANT […] s'ouvre juste en dessous, à l'intérieur de la ligne dépliée ; nouveau clic ou « Fermer » le replie. » Décisions 1A et 2A.
 */
describe('🔴🔴 Arno (25/11/2026) — « Envoyer un mail » dans la ligne dépliée', () => {
  const CONTACTS = { locataires: [{ nom: 'Alice DUPONT', email: 'alice@exemple.test', emails: ['alice@exemple.test'], telephone: null }],
    proprietaires: [{ nom: 'Jean DURAND', email: 'jean@exemple.test', emails: ['jean@exemple.test'], telephone: null }] };
  const CONTEXTE = { schemaPret: true, peutEnvoyer: true, jetonPresent: true, signature: '— Gestion', signatureHtml: '<p>— Gestion</p>', nomExpediteur: 'CRITERIMMO',
    adresseGestion: 'gestion@exemple.test', delaiAnnulationS: 10 } as never;
  beforeEach(() => {
    redaction.mockClear(); nouveauDepuisLeBien.mockClear();
    donnees = { ...LU, lignes: [{ ...LU.lignes[0], lotCle: 'L1', contacts: CONTACTS }, { ...LU.lignes[1], contacts: { locataires: [{ nom: 'Léo DURAND', email: 'leo@exemple.test', emails: ['leo@exemple.test'], telephone: null }], proprietaires: [] } }, LU.lignes[2]] };
  });
  const ligne = () => container.querySelector('[data-vgp-sortie="5"]')!;
  it('le bouton est à droite de la ligne « Locataire / Propriétaire » du détail', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE } }));
    const rangee = ligne().querySelector('[data-vgp-detail] .vgp-coords-ligne')!;
    // 🔴🔴 (Arno, 15/12/2026, 15h29) « en trame rouge avec l'écriture blanche » : le style partagé des boutons principaux, et son focus
    expect([...rangee.children].map((c) => c.className)).toEqual(['vgp-coords', 'svv-btn svv-btn-primary gst-btn vgp-envoyer-mail']);
    expect(CSS_VINGT_POURCENT).toContain('.vgp-envoyer-mail:focus-visible{outline:3px solid var(--color-svv-ink);outline-offset:2px}');
    // 🔴🔴 (réponse d'Arno, 15/12/2026) « en thème sombre aussi, fond rouge foncé de la charte et texte BLANC » : des jetons que AUCUN bloc sombre ne
    //    redéfinit ; les autres boutons rouges gardent --color-svv-red (la règle ne vise que .vgp-envoyer-mail)
    expect(CSS_VINGT_POURCENT).toContain('.vgp-envoyer-mail.svv-btn-primary:not(:disabled){background:var(--color-svv-red-charte);color:var(--color-svv-red-charte-texte)}');
    expect(CSS_VINGT_POURCENT).toContain('.vgp-envoyer-mail.svv-btn-primary:not(:disabled):hover{background:var(--color-svv-red-charte-dark)}');
    const globals = readFileSync('app/globals.css', 'utf8');
    expect(globals).toContain('--color-svv-red-charte: #a30402;');
    expect(globals).toContain('--color-svv-red-charte-dark: #850302;');
    expect(globals).toContain('--color-svv-red-charte-texte: #fff;');
    expect(globals.match(/--color-svv-red-charte(-dark|-texte)?:/g)).toHaveLength(3); // déclarés une fois (@theme), jamais redéfinis par un thème
    expect(rangee.querySelector('[data-vgp-envoyer-mail]')?.textContent).toBe('Envoyer un mail');
  });
  it('Gestion : un clic ouvre LE module existant (Redaction) dans la ligne, le bien pré-coché, la sortie marquée ; un nouveau clic le referme par sa porte', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE } }));
    await act(async () => { (ligne().querySelector('[data-vgp-envoyer-mail]') as HTMLButtonElement).click(); }); await calmer();
    const m = ligne().querySelector('[data-vgp-mail="5"]')!;
    expect(m.querySelector('[data-stub-redaction]')).not.toBeNull();
    expect(nouveauDepuisLeBien).toHaveBeenCalledWith({ lotId: 1, cle: 'L1', libelle: '1 rue A, 92800 Puteaux' });
    const p = redaction.mock.calls.at(-1)![0] as { brouillon: { vingtPourcent: unknown; cibles: unknown[] }; lotFiche: number; contexte: unknown };
    expect(p.brouillon.vingtPourcent).toEqual({ sortieId: 5 });
    expect(p.lotFiche).toBe(1);
    expect(p.contexte).toBe(CONTEXTE);
    expect(ligne().querySelector('[data-vgp-envoyer-mail]')?.getAttribute('aria-expanded')).toBe('true');
    // nouveau clic : la demande de fermeture passe à l'éditeur (c'est lui qui décide du brouillon) ; il rend la main → replié
    await act(async () => { (ligne().querySelector('[data-vgp-envoyer-mail]') as HTMLButtonElement).click(); });
    expect(m.querySelector('[data-stub-redaction]')?.getAttribute('data-fermeture')).toBe('1');
    await act(async () => { (m.querySelector('[data-stub-fermer]') as HTMLButtonElement).click(); });
    expect(ligne().querySelector('[data-vgp-mail]')).toBeNull();
  });
  it('« Fermer » sous le module : même porte ; rien n’est envoyé (aucun POST)', async () => {
    const methodes: string[] = [];
    const f = global.fetch; global.fetch = vi.fn(async (u: string | URL | Request, i?: RequestInit) => { methodes.push(i?.method ?? 'GET'); return f(u, i); }) as unknown as typeof fetch;
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE } }));
    await act(async () => { (ligne().querySelector('[data-vgp-envoyer-mail]') as HTMLButtonElement).click(); }); await calmer();
    await act(async () => { (ligne().querySelector('[data-vgp-mail-fermer]') as HTMLButtonElement).click(); });
    expect(ligne().querySelector('[data-stub-redaction]')?.getAttribute('data-fermeture')).toBe('1');
    expect(methodes.every((m) => m === 'GET')).toBe(true);
  });
  it('un mail par locataire, contrôlé à l’écran : deux locataires dans le même mail → le motif s’affiche au-dessus du module', async () => {
    donnees = { ...donnees, lignes: [{ ...donnees.lignes[0], contacts: { ...CONTACTS, locataires: [...CONTACTS.locataires, { nom: 'Léo DURAND', email: 'leo@exemple.test', emails: ['leo@exemple.test'], telephone: null }] } }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE } }));
    await act(async () => { (ligne().querySelector('[data-vgp-envoyer-mail]') as HTMLButtonElement).click(); }); await calmer();
    expect(ligne().querySelector('[data-vgp-mail-refus]')).toBeNull();
    await act(async () => { (ligne().querySelector('[data-stub-deux-locataires]') as HTMLButtonElement).click(); });
    expect(ligne().querySelector('[data-vgp-mail-refus]')?.textContent).toBe('Un mail par locataire : ce message s’adresse à plusieurs locataires. Écrivez à chacun séparément.');
  });
  it('Location : le bouton reste à la même place et mène à la même ligne sur l’écran Gestion, module déplié ; aucun module ici', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const b = ligne().querySelector('[data-vgp-envoyer-mail]')!;
    expect([b.tagName, b.getAttribute('href')]).toEqual(['A', '/admin/gestion?ecran=vingt_pourcent&vingtMail=5']);
    expect(redaction).not.toHaveBeenCalled();
  });
  it('Gestion sans droit d’envoi : bouton inactif, qui dit pourquoi', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: null }));
    const b = ligne().querySelector('[data-vgp-envoyer-mail]') as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.title).toContain('Envoi de mails non autorisé pour votre compte'); // 🔴 (Arno, 27/11/2026, 22h17)
  });
  it('arrivée depuis la Location (?vingtMail=5) : la catégorie et la ligne s’ouvrent, module déplié', async () => {
    window.history.replaceState(null, '', '/admin/gestion?ecran=vingt_pourcent&vingtMail=5');
    try {
      await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE } }));
      await calmer();
      expect((container.querySelector('[data-vgp-categorie="en_attente"] > details') as HTMLDetailsElement).open).toBe(true);
      expect(ligne().getAttribute('data-vgp-ouvert')).toBe('1');
      expect(ligne().querySelector('[data-stub-redaction]')).not.toBeNull();
    } finally { window.history.replaceState(null, '', '/'); }
  });
  it('la Gestion passe son module d’envoi à l’écran ; le module part avec la marque de la sortie', () => {
    const g = readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8');
    // 🔴🔴 (Arno, 27/11/2026, 22h17) la Gestion ET la Location passent le module par LA même règle (mailVingtDuContexte) : le droit d'envoi décide
    expect(g).toContain('mail={mailVingtDuContexte(redaction, (m, o) => {');
    const r = readFileSync('app/(admin)/admin/(protected)/gestion/Redaction.tsx', 'utf8');
    expect(r).toContain('vingtPourcent: b.vingtPourcent != null ? { sortieId: b.vingtPourcent.sortieId, modele: b.vingtPourcent.modele ?? null,');
    expect(r).toContain('...(b.vingtPourcent.demande !== undefined ? { demande: b.vingtPourcent.demande } : {}) } : undefined,'); // 🔴 (30/11/2026) ce que le mail demande
    const page = readFileSync('app/(admin)/admin/(protected)/location/VingtPourcentPage.tsx', 'utf8');
    expect(page).toContain('const redaction = useContexteRedaction();');
    expect(page).toContain('mail={mailVingtDuContexte(redaction, onGeste)}');
  });
});

/** 🔴🔴 Arno (25/11/2026) — les quatre modèles au choix dans le module : destinataires d'office (modifiables), un module par locataire pour le modèle d. */
describe('🔴🔴 Arno (25/11/2026) — les modèles du module « Envoyer un mail »', () => {
  const CONTEXTE = { schemaPret: true, peutEnvoyer: true, jetonPresent: true, signature: '— Gestion', signatureHtml: '<p>— Gestion</p>', nomExpediteur: 'CRITERIMMO',
    adresseGestion: 'gestion@exemple.test', delaiAnnulationS: 10 } as never;
  const LOCS = [{ nom: 'Alice DUPONT', email: 'alice@exemple.test', emails: ['alice@exemple.test'], telephone: null }, { nom: 'Léo DUPONT', email: 'leo@exemple.test', emails: ['leo@exemple.test'], telephone: null }];
  beforeEach(() => {
    redaction.mockClear();
    donnees = { ...LU, lignes: [{ ...LU.lignes[0], lotCle: 'L1', locataires: ['DUPONT Alice', 'DUPONT Léo'],
      contacts: { locataires: LOCS, proprietaires: [{ nom: 'Jean DURAND', nomCivil: 'M. Jean DURAND', email: 'jean@exemple.test', emails: ['jean@exemple.test'], telephone: null }] } }] };
  });
  const ouvrir = async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE } }));
    await act(async () => { (container.querySelector('[data-vgp-sortie="5"] [data-vgp-envoyer-mail]') as HTMLButtonElement).click(); }); await calmer();
  };
  it('🔴 (Arno, 01/12/2026, 19h48) le sélecteur du 20 % s’intitule aussi « Bibliothèque de mails pré-remplis » (même composant que les Entretiens)', async () => {
    await ouvrir();
    expect(container.querySelector('[data-vgp-mail] [data-suivi-titre-modeles], [data-suivi-titre-modeles]')?.textContent).toBe('Bibliothèque de mails pré-remplis');
  });
  // la liste verte de la Location (ListeChoix) : ouvrir, puis cliquer l'option
  const choisir = async (v: string) => {
    await act(async () => { (container.querySelector('[data-vgp-mail-modele]') as HTMLButtonElement).click(); });
    await act(async () => { (document.querySelector(`[role="option"][data-option="${v}"]`) as HTMLElement).click(); });
    await calmer(); // 🔴 (30/11/2026) un modèle de demande relit d'abord ce qui manque (le serveur, l'aperçu)
  };
  const modules = () => [...container.querySelectorAll('[data-stub-redaction]')].map((x) => x.getAttribute('data-stub-redaction'));
  const derniers = (n: number) => redaction.mock.calls.slice(-n).map((c) => c[0] as { brouillon: { a: string[]; cc: string[]; objet: string; corps: string; vingtPourcent: unknown } });
  // 🔴🔴 (Arno, 15/12/2026, 15h29) les trois modèles « dernière AGO », après les trois « prochaine AGO » (l'arrêté de cette ligne est connu : pas de clôture)
  it('le sélecteur : « Message libre » puis les sept modèles, dans cet ordre', async () => {
    await ouvrir();
    await act(async () => { (container.querySelector('[data-vgp-mail-modele]') as HTMLButtonElement).click(); });
    expect([...document.querySelectorAll('[role="option"]')].map((o) => o.textContent?.replace('✓', ''))).toEqual(['Message libre',
      'Syndic — date de la prochaine AGO', 'Propriétaire — date de la prochaine AGO', 'Syndic, propriétaire(s) en copie — date de la prochaine AGO',
      'Syndic — date de la dernière AGO', 'Propriétaire — date de la dernière AGO', 'Syndic, propriétaire(s) en copie — date de la dernière AGO',
      'Locataire — restitution du solde effectuée']);
  });
  it('a. le syndic en « À » ; b. le propriétaire ; c. le syndic, le propriétaire EN COPIE ; texte et objet du modèle, signature dessous', async () => {
    await ouvrir();
    await choisir('syndic');
    expect(modules()).toEqual(['syndic@exemple.test']);
    let b = derniers(1)[0].brouillon;
    expect(b.objet).toBe('Date de la prochaine AGO — 1 rue A, 92800 Puteaux');
    expect(b.corps).toContain('Nous sommes le cabinet CRITERIMMO, gestionnaire du lot situé 1 rue A, 92800 Puteaux, pour le compte de notre client M. Jean DURAND, copropriétaire dans cet immeuble, dont vous êtes le syndic.');
    expect(b.corps.trim().endsWith('— Gestion')).toBe(true);
    // 🔴 (25/11) le modèle part avec la marque ; 🔴 (30/11) et ce qu'il demande : l'AGO de cette ligne est PROJETÉE (manquante), l'arrêté connu
    expect(b.vingtPourcent).toEqual({ sortieId: 5, modele: 'syndic', demande: ['ago'] });
    await choisir('proprietaire');
    expect(modules()).toEqual(['jean@exemple.test']);
    expect(derniers(1)[0].brouillon.corps).toContain('Suite au départ de vos locataires Alice DUPONT et Léo DUPONT le 15/11/2026');
    await choisir('syndic_copie');
    b = derniers(1)[0].brouillon;
    expect([b.a, b.cc]).toEqual([['syndic@exemple.test'], ['jean@exemple.test']]);
    expect(b.corps).toContain('M. Jean DURAND, propriétaire, est en copie de ce mail.');
  });
  // 🔴🔴 (Arno, 30/11/2026, 16h39) « demander uniquement les informations qui nous manquent »
  // 🔴🔴 (Arno, 15/12/2026, 15h29) « les modèles existants restent, seul leur texte s'adapte » ; « pour les demandes de dernière AGO et d'AGO à venir, laisser
  //    le choix à l'utilisateur » : plus aucun modèle retiré (le 30/11, les trois « prochaine AGO » l'étaient) ; la note, reformulée (réponse d'Arno)
  it('🔴 les deux dates connues (AGO officielle, arrêté) : tous les modèles restent proposés, sans la clôture ; la note ; choisi, le modèle s’applique', async () => {
    donnees = { ...donnees, lignes: [{ ...donnees.lignes[0], arrete: { jour: 31, mois: 12 }, suivi: { ...(donnees.lignes[0].suivi as object), ago: { date: '2027-03-25', statut: 'officielle' } } as never }] };
    await ouvrir();
    await calmer();
    expect(container.querySelector('[data-vgp-cloture-connue]')?.textContent).toBe('Date de clôture des comptes déjà connue : elle ne sera pas demandée.');
    expect(container.querySelector('[data-vgp-rien-a-demander]')).toBeNull();
    await act(async () => { (container.querySelector('[data-vgp-mail-modele]') as HTMLButtonElement).click(); });
    expect([...document.querySelectorAll('[role="option"]')].map((o) => o.textContent?.replace('✓', ''))).toEqual(['Message libre',
      'Syndic — date de la prochaine AGO', 'Propriétaire — date de la prochaine AGO', 'Syndic, propriétaire(s) en copie — date de la prochaine AGO',
      'Syndic — date de la dernière AGO', 'Propriétaire — date de la dernière AGO', 'Syndic, propriétaire(s) en copie — date de la dernière AGO',
      'Locataire — restitution du solde effectuée']);
    await act(async () => { (container.querySelector('[data-vgp-mail-modele]') as HTMLButtonElement).click(); });
    await choisir('syndic');
    const b = derniers(1)[0].brouillon;
    expect(b.objet).toBe('Date de la prochaine AGO — 1 rue A, 92800 Puteaux');
    expect(b.corps).not.toContain('date de clôture des comptes');
    expect(b.vingtPourcent).toEqual({ sortieId: 5, modele: 'syndic', demande: ['ago'] });
    expect(container.querySelector('[data-vgp-envoyer-mail="5"]')).not.toBeNull();
  });
  it('🔴 rien connu : les libellés et le mail demandent les deux ; une date d’arrêté SAISIE entre l’ouverture et le choix n’est pas redemandée', async () => {
    donnees = { ...donnees, lignes: [{ ...donnees.lignes[0], arrete: null }] };
    await ouvrir();
    await calmer();
    await act(async () => { (container.querySelector('[data-vgp-mail-modele]') as HTMLButtonElement).click(); });
    expect(document.querySelector('[role="option"][data-option="syndic"]')?.textContent).toContain('Syndic — date de la prochaine AGO et date de clôture des comptes');
    await act(async () => { (container.querySelector('[data-vgp-mail-modele]') as HTMLButtonElement).click(); });
    // l'arrêté est saisi dans la fiche de la copropriété pendant que le module est ouvert : le serveur le voit à l'aperçu
    donnees = { ...donnees, lignes: [{ ...donnees.lignes[0], arrete: { jour: 31, mois: 12 } }] };
    await choisir('syndic');
    const b = derniers(1)[0].brouillon;
    expect(b.objet).toBe('Date de la prochaine AGO — 1 rue A, 92800 Puteaux');
    expect(b.corps).not.toContain('date de clôture des comptes');
    expect(b.vingtPourcent).toEqual({ sortieId: 5, modele: 'syndic', demande: ['ago'] });
    expect(lectures.filter((u) => u.includes('vingtInfos=5')).length).toBeGreaterThanOrEqual(2); // à l'ouverture ET au choix
  });
  // 🔴🔴 (réponse d'Arno, 15/12/2026) « Quand la clôture est connue : « Date de clôture des comptes déjà connue : elle ne sera pas demandée. » Quand elle
  //    est inconnue : pas de note. » — l'AGO n'y change rien (ici : projetée, donc inconnue)
  it('la note : clôture connue (AGO projetée) → affichée ; clôture inconnue → aucune note', async () => {
    await ouvrir();
    await calmer();
    expect(container.querySelector('[data-vgp-cloture-connue]')?.textContent).toBe('Date de clôture des comptes déjà connue : elle ne sera pas demandée.');
    act(() => { root.unmount(); }); root = createRoot(container);
    donnees = { ...donnees, lignes: [{ ...donnees.lignes[0], arrete: null }] };
    await ouvrir();
    await calmer();
    expect(container.querySelector('[data-vgp-mail]')).not.toBeNull();
    expect(container.querySelector('[data-vgp-cloture-connue]')).toBeNull();
    expect(container.querySelector('[data-vgp-mail]')?.textContent).not.toContain('déjà connue');
  });
  // 🔴🔴 (Arno, 15/12/2026, 15h29) « reprendre l'adresse de la copropriété et son identité si elle a été saisie » : l'adresse et le nom lus par le serveur
  //    arrivent au mail ; sans copropriété, l'adresse du bien ; la clôture seulement si elle manque
  it('« dernière AGO » : l’adresse et le nom de la copropriété ; sans copropriété, l’adresse du bien ; la clôture seulement si elle manque', async () => {
    donnees = { ...donnees, lignes: [{ ...donnees.lignes[0], copropriete: { id: 10, libelle: 'Copro A', aRattacher: false, nom: 'Les Tilleuls', adresse: '5 rue des Tilleuls, 92800 Puteaux' } }] };
    await ouvrir();
    await choisir('syndic_derniere');
    expect(modules()).toEqual(['syndic@exemple.test']);
    const b = derniers(1)[0].brouillon;
    expect(b.objet).toBe('Date de la dernière AGO — 5 rue des Tilleuls, 92800 Puteaux');
    expect(b.corps).toContain('pour le compte de notre client M. Jean DURAND, copropriétaire de la résidence Les Tilleuls, située 5 rue des Tilleuls, 92800 Puteaux, dont vous êtes le syndic.');
    expect(b.corps).not.toContain('clôture');
    expect(b.vingtPourcent).toEqual({ sortieId: 5, modele: 'syndic_derniere', demande: [] });
  });
  it('« dernière AGO », bien sans copropriété (clôture inconnue) : l’adresse du bien, et la clôture demandée', async () => {
    donnees = { ...donnees, lignes: [{ ...donnees.lignes[0], copropriete: null, arrete: null }] };
    await ouvrir();
    await choisir('proprietaire_derniere');
    expect(modules()).toEqual(['jean@exemple.test']);
    const b = derniers(1)[0].brouillon;
    expect(b.objet).toBe('Date de la dernière AGO et date de clôture des comptes — 1 rue A, 92800 Puteaux');
    expect(b.corps).toContain('par l’assemblée générale de la copropriété située 1 rue A, 92800 Puteaux.');
    expect(b.corps).toContain('ainsi que la date de clôture des comptes (date d’arrêté de l’exercice) de la copropriété ?');
    expect(b.vingtPourcent).toEqual({ sortieId: 5, modele: 'proprietaire_derniere', demande: ['cloture'] });
  });
  it('d. un module PAR LOCATAIRE (colocation) : chacun adressé à son seul locataire ; aucun refus « un mail par locataire »', async () => {
    await ouvrir();
    await choisir('locataire');
    expect(modules()).toEqual(['alice@exemple.test', 'leo@exemple.test']);
    expect(container.querySelector('[data-vgp-mail-refus]')).toBeNull();
    expect(derniers(2).map((p) => p.brouillon.objet)).toEqual(['Restitution du solde de votre dépôt de garantie — 1 rue A, 92800 Puteaux', 'Restitution du solde de votre dépôt de garantie — 1 rue A, 92800 Puteaux']);
    expect(container.querySelector('[data-vgp-mail]')?.textContent).toContain('Un mail par locataire : un module chacun.');
    // retour au message libre : un seul module, vide
    await choisir('');
    expect(modules()).toEqual(['']);
  });
});

/**
 * 🔴🔴 Arno (25/11/2026) — « Lorsqu'un mail a été envoyé depuis le module 20 %, il faut que cela soit indiqué dans le bloc en format fermé (x mail(s)
 * envoyé(s) depuis cette page) » ; dans le détail, la liste (date, destinataire, modèle) avec le lien vers le mail ; aucune information en doublon.
 */
// 🔴🔴 (25/11/2026) la carte de la boîte Gestion (MessageConversation) et la lecture d'un corps, doublées : le test éprouve l'écran (ordre, origine,
//    « Répondre » dans le même fil), la carte elle-même est éprouvée côté Gestion
const carte = vi.fn();
vi.mock('../gestion/Conversation', () => ({
  CSS_CONVERSATION: '',
  MessageConversation: (p: { message: { messageId: number; sens: string; de: string; pieces?: Array<{ pieceId: number }> }; filId: number; ouvert: boolean; onBasculer: () => void;
    onRepondre?: (v: string) => void; onVisualiser?: (id: number) => void }) => {
    carte(p);
    const piece = p.message.pieces?.[0];
    return createElement('div', { 'data-stub-carte': p.message.messageId, 'data-stub-fil': p.filId, 'data-stub-ouvert': p.ouvert ? '1' : '0' },
      createElement('button', { 'data-stub-entete': p.message.messageId, onClick: p.onBasculer }, `${p.message.sens} ${p.message.de}`),
      p.onRepondre ? createElement('button', { 'data-stub-repondre': p.message.messageId, onClick: () => p.onRepondre!('repondre') }, 'Répondre') : null,
      piece !== undefined && p.onVisualiser ? createElement('button', { 'data-stub-oeil': piece.pieceId, onClick: () => p.onVisualiser!(piece.pieceId) }, 'œil') : null);
  },
}));
// 🔴 (21h24) la liseuse habituelle (ApercuFichierDrive), doublée : on éprouve CE qu'on lui donne
const liseuse = vi.fn();
vi.mock('../gestion/ApercuFichierDrive', () => ({
  ApercuFichierDrive: (p: { fichier: { id: string; nom: string; source?: string }; joindreAutorise: boolean; onFermer: () => void }) => {
    liseuse(p);
    return createElement('div', { 'data-stub-liseuse': p.fichier.id }, createElement('button', { 'data-stub-liseuse-fermer': '', onClick: p.onFermer }, 'fermer'));
  },
}));
vi.mock('../gestion/chargerCorps', () => ({ chargerCorpsDuMessage: async () => ({ texte: 'Bonjour', html: null, cssMail: '' }) }));

/**
 * 🔴🔴 Arno (25/11/2026) — « la conversation doit aussi être préservée et construite ici dans la ligne dépliée du locataire » ; « par défaut une ligne
 * que l'on déploie se présente […] sans que l'espace de création de mail soit déployé, et l'historique des mails doit être directement visible » ;
 * « sous le cartouche de statut de l'AGO, on doit voir si ce bloc a fait usage de la boîte mail et combien de mails ont été échangés ».
 */
describe('🔴🔴 Arno (25/11/2026) — les échanges de la ligne', () => {
  const MAILS = [{ le: '2026-11-24T09:05', a: ['syndic@exemple.test'], copies: 1, modele: 'syndic_copie', lien: '/admin/gestion?fil=55&message=901', messageId: 901, filId: 55 },
    { le: '2026-11-25T10:12', a: ['jean@exemple.test'], copies: 0, modele: null, lien: null, messageId: null, filId: null }];
  const M = (messageId: number, sens: string, de: string, recuLe: string) => ({ messageId, sens, de, deNom: null, recuLe, objet: 'Date de la prochaine AGO',
    corps: null, extrait: '…', pieces: [], destA: [{ adresse: 'gestion@exemple.test' }], destCc: [], destinatairesFondus: null, html: null });
  const FILS: Record<string, unknown[]> = {
    55: [{ ...M(903, 'recu', 'syndic@exemple.test', '2026-11-25T08:00:00+01:00'), pieces: [{ pieceId: 77, nomFichier: 'Convocation.pdf', typeMime: 'application/pdf', tailleOctets: 700,
      disponible: true, motifNonStocke: null, nomOrigine: 'Convocation.pdf', empreinte: 'x' }] }, M(901, 'envoye', 'gestion@exemple.test', '2026-11-24T09:05:00+01:00')],
    56: [M(904, 'recu', 'jean@exemple.test', '2026-11-24T18:30:00+01:00')],
  };
  const avecFils = (): void => {
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      expect(init?.method ?? 'GET').toBe('GET'); // LECTURE SEULE
      noter(u);
      const f = /\/gestion\/fils\/(\d+)\/messages/.exec(String(u));
      if (f) return { ok: true, status: 200, json: async () => ({ messages: FILS[f[1]] ?? [] }) } as Response;
      return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
  };
  const LIGNE = () => ({ ...LU.lignes[0], mails: MAILS, echanges: { fils: [55, 56], nombre: 4, dernierLe: '2026-11-25T10:12' } });
  beforeEach(() => { carte.mockClear(); redaction.mockClear(); avecFils(); });

  // ══ 🔴🔴 Arno (30/11/2026, 21h08) — l'enveloppe rouge devant « n mails échangés » : au moins un mail REÇU de la conversation de la ligne jamais ouvert
  for (const api of ['/api/admin/gestion/preavis', '/api/admin/location'] as const) {
    it(`🔴 enveloppe (${api.includes('gestion') ? 'Gestion' : 'Location'}) : un reçu non lu → l'enveloppe, « 1 mail non lu » ; ouvert dans la messagerie générale → au retour sur la page, plus d'enveloppe`, async () => {
      donnees = { ...LU, lignes: [{ ...LIGNE(), echanges: { ...LIGNE().echanges, nonLus: 1 } }] };
      await rendre(createElement(EcranVingtPourcent, { api }));
      const ago = () => container.querySelector('[data-vgp-sortie="5"] .vgp-ligne-tete .vgp-ligne-ago')!;
      const env = ago().querySelector('[data-vgp-non-lus]')!;
      expect([env.getAttribute('title'), env.getAttribute('aria-label'), env.getAttribute('role')]).toEqual(['1 mail non lu', '1 mail non lu', 'img']);
      // devant la phrase, qui ne change pas
      expect(env.nextElementSibling?.getAttribute('data-vgp-mails-echanges')).toBe('4');
      expect(ago().querySelector('[data-vgp-mails-echanges]')?.textContent).toBe('Dernier mail échangé le 25/11/2026');
      // lu ailleurs (la boîte de l'équipe le dit maintenant) : on revient sur la page → relu, plus d'enveloppe
      donnees = { ...LU, lignes: [{ ...LIGNE(), echanges: { ...LIGNE().echanges, nonLus: 0 } }] };
      const avant = lectures.length;
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
      await act(async () => { window.dispatchEvent(new Event('focus')); });
      await calmer();
      vi.restoreAllMocks();
      expect(lectures.length).toBeGreaterThan(avant);
      expect(ago().querySelector('[data-vgp-non-lus]')).toBeNull();
      expect(ago().querySelector('[data-vgp-mails-echanges]')?.textContent).toBe('Dernier mail échangé le 25/11/2026');
    });
  }
  for (const api of ['/api/admin/gestion/preavis', '/api/admin/location'] as const) {
    it(`🔴 Gmail indisponible (${api.includes('gestion') ? 'Gestion' : 'Location'}) : le serveur ne rend aucun état (null) → aucune enveloppe, aucune erreur ; la phrase reste`, async () => {
      donnees = { ...LU, lignes: [{ ...LIGNE(), echanges: { ...LIGNE().echanges, nonLus: null } }] };
      await rendre(createElement(EcranVingtPourcent, { api }));
      expect(container.querySelectorAll('[data-vgp-non-lus]')).toHaveLength(0);
      expect(container.querySelector('[data-vgp-sortie="5"] [data-vgp-mails-echanges]')?.textContent).toBe('Dernier mail échangé le 25/11/2026');
      expect(container.textContent).not.toMatch(/Gmail|impossible|indisponible|non lu/i);
      expect(container.querySelector('[role="alert"]')).toBeNull();
    });
  }
  it('🔴 aucune enveloppe : tout lu (0), état illisible (absent), ou aucun échange', async () => {
    donnees = { ...LU, lignes: [{ ...LIGNE(), echanges: { ...LIGNE().echanges, nonLus: 0 } }, { ...LU.lignes[1], echanges: { fils: [56], nombre: 1, dernierLe: '2026-11-24T18:30' } }, LU.lignes[2]] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(container.querySelectorAll('[data-vgp-non-lus]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-vgp-mails-echanges]')).toHaveLength(2);
  });
  it('🔴 ouvert dans l’espace de la ligne : un REÇU déplié est marqué lu par la route de la messagerie générale (une fois), puis l’écran se relit — plus d’enveloppe ; un ENVOYÉ ne marque rien', async () => {
    const posts: string[] = [];
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      noter(u);
      if ((init?.method ?? 'GET') === 'POST') {
        posts.push(`${String(u)} ${String(init!.body)}`);
        donnees = { ...LU, lignes: [{ ...LIGNE(), echanges: { ...LIGNE().echanges, nonLus: 0 } }] }; // la boîte de l'équipe : lu
        return { ok: true, status: 200, json: async () => ({ etat: 'ok', lu: true }) } as Response;
      }
      const f = /\/gestion\/fils\/(\d+)\/messages/.exec(String(u));
      if (f) return { ok: true, status: 200, json: async () => ({ messages: FILS[f[1]] ?? [] }) } as Response;
      return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
    donnees = { ...LU, lignes: [{ ...LIGNE(), echanges: { ...LIGNE().echanges, nonLus: 1 } }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    await act(async () => { (container.querySelector('[data-vgp-sortie="5"] [data-vgp-deplier]') as HTMLElement).click(); });
    await calmer();
    expect(container.querySelector('[data-vgp-sortie="5"] [data-vgp-non-lus]')).not.toBeNull();
    // l'envoyé (901) : rien n'est marqué
    await act(async () => { (container.querySelector('[data-stub-entete="901"]') as HTMLElement).click(); });
    await calmer();
    expect(posts).toEqual([]);
    // le reçu (903, fil 55) : marqué lu, une fois, même rouvert
    await act(async () => { (container.querySelector('[data-stub-entete="903"]') as HTMLElement).click(); });
    await calmer();
    await act(async () => { (container.querySelector('[data-stub-entete="903"]') as HTMLElement).click(); });
    await act(async () => { (container.querySelector('[data-stub-entete="903"]') as HTMLElement).click(); });
    await calmer();
    expect(posts).toEqual(['/api/admin/gestion/fils/55/lecture {"lu":true}']);
    expect(container.querySelector('[data-vgp-sortie="5"] [data-vgp-non-lus]')).toBeNull();
    expect(container.querySelector('[data-vgp-sortie="5"]')?.getAttribute('data-vgp-ouvert')).toBe('1'); // la ligne reste ouverte
  });
  it('ligne repliée : « 4 mails échangés — dernier le 25/11/2026 » SOUS la capsule AGO (singulier « 1 mail échangé ») ; rien sans échange ; plus de « envoyés depuis cette page »', async () => {
    donnees = { ...LU, lignes: [LIGNE(), { ...LU.lignes[1], echanges: { fils: [56], nombre: 1, dernierLe: '2026-11-24T18:30' } }, LU.lignes[2]] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const ago = (id: number) => container.querySelector(`[data-vgp-sortie="${id}"] .vgp-ligne-tete .vgp-ligne-ago`)!;
    expect(ago(5).querySelector('[data-vgp-mails-echanges]')?.textContent).toBe('Dernier mail échangé le 25/11/2026');
    expect(ago(7).querySelector('[data-vgp-mails-echanges]')?.textContent).toBe('Dernier mail échangé le 24/11/2026');
    // sous le cartouche de l'AGO : après l'étiquette
    const enfants = [...ago(5).children];
    // 🔴 (30/11/2026) la phrase et son enveloppe rouge éventuelle forment un seul élément de la colonne (`.vgp-mails-ligne`)
    expect(enfants.indexOf(ago(5).querySelector('[data-vgp-mails-echanges]')!.closest('.vgp-mails-ligne')!)).toBeGreaterThan(enfants.indexOf(ago(5).querySelector('[data-vgp-ago]')!));
    expect(container.querySelector(`[data-vgp-sortie="${LU.lignes[2].sortieId}"] [data-vgp-mails-echanges]`)).toBeNull();
    expect(container.querySelector('[data-vgp-mails-envoyes]')).toBeNull();
    expect(container.textContent).not.toContain('envoyés depuis cette page');
    expect(lectures.some((u) => u.includes('/gestion/fils/'))).toBe(false); // repliée : rien n'est lu
  });

  it('ligne dépliée : « Échanges (4) » visible, tous fils mêlés 🔴 (21h24) du plus RÉCENT au plus ancien (le mail pas encore capturé en tête), le mail parti d’ici porte son modèle et son lien ; le module FERMÉ', async () => {
    donnees = { ...LU, lignes: [LIGNE()] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    await act(async () => { (container.querySelector('[data-vgp-sortie="5"] [data-vgp-deplier]') as HTMLElement).click(); });
    await calmer();
    const e = container.querySelector('[data-vgp-sortie="5"] [data-vgp-detail] [data-vgp-echanges]')!;
    expect(e.querySelector('.vgp-echanges-titre')?.textContent).toBe('Échanges (4)');
    expect([...e.querySelectorAll('[data-stub-carte]')].map((c) => [c.getAttribute('data-stub-carte'), c.getAttribute('data-stub-fil')]))
      .toEqual([['903', '55'], ['904', '56'], ['901', '55']]);
    // le mail pas encore capturé (le plus récent) est au-dessus de tous ; chaque bandeau « Envoyé depuis cette page » reste au-dessus de SON mail
    const ordre = [...e.querySelectorAll('[data-vgp-echange-attente], [data-vgp-echange]')].map((x) => x.getAttribute('data-vgp-echange') ?? 'attente');
    expect(ordre).toEqual(['attente', '903', '904', '901']);
    const bloc901 = e.querySelector('[data-vgp-echange="901"]')!;
    expect(bloc901.firstElementChild?.hasAttribute('data-vgp-echange-modele')).toBe(true);
    expect(e.querySelector('[data-vgp-echange="901"] [data-vgp-echange-modele]')?.textContent).toBe('Envoyé depuis cette page — Syndic, propriétaire(s) en copie — date de la prochaine AGO — Voir dans l’historique');
    expect(e.querySelector('[data-vgp-echange="903"] [data-vgp-echange-modele]')).toBeNull();
    expect(e.querySelector('[data-vgp-echange-attente]')?.textContent).toBe('25/11/2026 à 10:12 — jean@exemple.test — Message libre — dans la conversation dès la prochaine relève');
    // 🔴 (21h24) « tous les mails doivent être fermés par défaut » : aucun ouvert, aucun contenu lu
    expect([...e.querySelectorAll('[data-stub-carte]')].map((c) => c.getAttribute('data-stub-ouvert'))).toEqual(['0', '0', '0']);
    // le module d'écriture reste fermé
    expect(container.querySelector('[data-vgp-mail]')).toBeNull();
    expect(redaction).not.toHaveBeenCalled();
  });

  it('🔴 (21h24) fermés par défaut ; un clic sur l’en-tête ouvre, un second referme ; plusieurs ouverts ensemble ; « Répondre » n’ouvre ni ne ferme le mail', async () => {
    donnees = { ...LU, lignes: [LIGNE()] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    await act(async () => { (container.querySelector('[data-vgp-sortie="5"] [data-vgp-deplier]') as HTMLElement).click(); });
    await calmer();
    const ouvert = (id: number) => container.querySelector(`[data-stub-carte="${id}"]`)?.getAttribute('data-stub-ouvert');
    const clic = async (sel: string) => { await act(async () => { (container.querySelector(sel) as HTMLElement).click(); }); await calmer(); };
    expect([ouvert(903), ouvert(904), ouvert(901)]).toEqual(['0', '0', '0']);
    await clic('[data-stub-entete="904"]');
    expect([ouvert(903), ouvert(904), ouvert(901)]).toEqual(['0', '1', '0']);
    await clic('[data-stub-entete="901"]');
    expect([ouvert(903), ouvert(904), ouvert(901)]).toEqual(['0', '1', '1']);        // plusieurs ouverts ensemble
    await clic('[data-stub-entete="904"]');
    expect([ouvert(903), ouvert(904), ouvert(901)]).toEqual(['0', '0', '1']);        // un second clic referme
    await clic('[data-stub-repondre="903"]');
    expect(ouvert(903)).toBe('0');                                                    // « Répondre » n'ouvre pas le mail
    expect(container.querySelector('[data-vgp-mail]')).not.toBeNull();               // il ouvre le module
  });
  it('🔴 (21h24) l’œil de la pièce jointe ouvre la LISEUSE habituelle sur cette pièce (sans « Ranger » ni téléchargement) ; « fermer » la referme', async () => {
    liseuse.mockClear();
    donnees = { ...LU, lignes: [LIGNE()] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    await act(async () => { (container.querySelector('[data-vgp-sortie="5"] [data-vgp-deplier]') as HTMLElement).click(); });
    await calmer();
    expect(container.querySelector('[data-stub-liseuse]')).toBeNull();
    await act(async () => { (container.querySelector('[data-stub-oeil="77"]') as HTMLElement).click(); });
    expect(container.querySelector('[data-stub-liseuse]')?.getAttribute('data-stub-liseuse')).toBe('77');
    expect(liseuse.mock.calls.at(-1)![0]).toMatchObject({ fichier: { id: '77', nom: 'Convocation.pdf', source: 'piece' }, joindreAutorise: false });
    await act(async () => { (container.querySelector('[data-stub-liseuse-fermer]') as HTMLElement).click(); });
    expect(container.querySelector('[data-stub-liseuse]')).toBeNull();
    expect(lectures.every((u) => !u.includes('/gestion/pieces/'))).toBe(true);        // rien n'est téléchargé
  });
  it('« Répondre » sur un mail : le module s’ouvre EN RÉPONSE dans le même fil (destinataire, « Re: », mail visé, fil), bien verrouillé, sortie marquée ; la règle « un mail par locataire » tient', async () => {
    donnees = { ...LU, lignes: [{ ...LIGNE(), contacts: { locataires: [{ nom: 'Alice', email: 'alice@exemple.test', telephone: null }, { nom: 'Léo', email: 'leo@exemple.test', telephone: null }], proprietaires: [] } }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    await act(async () => { (container.querySelector('[data-vgp-sortie="5"] [data-vgp-deplier]') as HTMLElement).click(); });
    await calmer();
    await act(async () => { (container.querySelector('[data-stub-repondre="903"]') as HTMLElement).click(); });
    await calmer();
    const b = (redaction.mock.calls.at(-1)![0] as { brouillon: Record<string, unknown> }).brouillon;
    expect(b).toMatchObject({ voie: 'repondre', a: ['syndic@exemple.test'], repondALeMessageId: 903, filId: 55, interne: false,
      vingtPourcent: { sortieId: 5 }, cibles: [{ sorte: 'lot', id: 1, libelle: '1 rue A, 92800 Puteaux' }] });
    expect(String(b.objet)).toMatch(/^Re: /);
    expect(container.querySelector('[data-vgp-mail-modele]')).toBeNull();          // pas de modèle sur une réponse
    expect(container.querySelector('[data-vgp-mail-refus]')).toBeNull();
    // deux locataires ajoutés à la réponse : le refus d'écran (le même motif que celui du serveur)
    await act(async () => { (container.querySelector('[data-stub-deux-locataires]') as HTMLElement).click(); });
    expect(container.querySelector('[data-vgp-mail-refus]')?.textContent).toBeTruthy();
  });

  it('sans droit d’écrire (Location) : la conversation se lit, sans « Répondre »', async () => {
    donnees = { ...LU, lignes: [LIGNE()] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await act(async () => { (container.querySelector('[data-vgp-sortie="5"] [data-vgp-deplier]') as HTMLElement).click(); });
    await calmer();
    expect(container.querySelectorAll('[data-stub-carte]')).toHaveLength(3);
    expect(container.querySelector('[data-stub-repondre]')).toBeNull();
  });

  it('🔴 (niveau 2) sans aucun échange : « Échanges (0) » et « Aucun échange pour l’instant », rien n’est lu ; le module reste fermé', async () => {
    donnees = { ...LU, lignes: [LU.lignes[0]] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    await act(async () => { (container.querySelector('[data-vgp-sortie="5"] [data-vgp-deplier]') as HTMLElement).click(); });
    await calmer();
    const e = container.querySelector('[data-vgp-sortie="5"] [data-vgp-detail] [data-vgp-echanges]')!;
    expect(e.querySelector('.vgp-echanges-titre')?.textContent).toBe('Échanges (0)');
    expect(e.querySelector('[data-vgp-echanges-aucun]')?.textContent).toBe('Aucun échange pour l’instant');
    expect(lectures.some((u) => u.includes('/gestion/fils/'))).toBe(false);
    expect(container.querySelector('[data-vgp-mail]')).toBeNull();
    // l'ordre du niveau 2 : le détail (date de sortie, exercice, dernière AGO, coordonnées), PUIS les échanges
    const d = container.querySelector('[data-vgp-sortie="5"] [data-vgp-detail]')!;
    const enfants = [...d.children];
    expect(enfants.indexOf(d.querySelector('.vgp-dl')!)).toBeLessThan(enfants.indexOf(e.closest('.vgp-concerne-echanges')!));
  });
  it('🔴 (rappel d’Arno, 25/11) « Dates / copropriétés manquantes » : le bloc dit « N mails échangés » ; le locataire déplié montre sa conversation, « Répondre » dans le même fil', async () => {
    donnees = { ...LU, lignes: [LU.lignes[2] && { ...LU.lignes[2], mails: MAILS, echanges: { fils: [55, 56], nombre: 4, dernierLe: '2026-11-25T10:12' } }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    const bloc = container.querySelector('[data-vgp-manque="copro-20"]')!;
    expect(bloc.querySelector('.vgp-ligne-tete [data-vgp-mails-echanges]')?.textContent).toBe('Dernier mail échangé le 25/11/2026');
    expect(lectures.some((u) => u.includes('/gestion/fils/'))).toBe(false);          // bloc replié : rien n'est lu
    await act(async () => { (bloc.querySelector('[data-vgp-deplier]') as HTMLElement).click(); });
    await calmer();
    const r = bloc.querySelector('[data-vgp-concerne="6"] [data-vgp-concerne-echanges]')!;
    expect([...r.querySelectorAll('[data-stub-carte]')].map((c) => c.getAttribute('data-stub-carte'))).toEqual(['903', '904', '901']); // 🔴 (21h24) du plus récent au plus ancien
    await act(async () => { (r.querySelector('[data-stub-repondre="903"]') as HTMLElement).click(); });
    await calmer();
    expect((redaction.mock.calls.at(-1)![0] as { brouillon: Record<string, unknown> }).brouillon).toMatchObject({ voie: 'repondre', a: ['syndic@exemple.test'], repondALeMessageId: 903, filId: 55, vingtPourcent: { sortieId: 6 } });
  });
  it('sans mail : aucune mention sur le bloc ; déplié, « Échanges (0) » comme dans les autres catégories (🔴 Arno, 30/11/2026, 16h39 : « le même système »)', async () => {
    donnees = { ...LU, lignes: [LU.lignes[2]] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    const bloc = container.querySelector('[data-vgp-manque="copro-20"]')!;
    expect(bloc.querySelector('[data-vgp-mails-echanges]')).toBeNull();
    await act(async () => { (bloc.querySelector('[data-vgp-deplier]') as HTMLElement).click(); });
    expect(bloc.querySelector('[data-vgp-concerne-echanges] [data-vgp-echanges="0"]')?.textContent).toContain('Aucun échange pour l’instant');
  });
  it('le modèle choisi part avec la marque (et y reste quand on modifie le message)', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/location/MailVingtPourcent.tsx', 'utf8');
    expect(src).toContain('vingtPourcent: { sortieId: l.sortieId, modele: cle, ...(deDemande ? { demande: demandeDuModele(cle, demander) } : {}) } };');
    expect(src).toContain('vingtPourcent: x.vingtPourcent ?? { sortieId: l.sortieId }');
  });
});
const CONTEXTE_E = { schemaPret: true, peutEnvoyer: true, jetonPresent: true, signature: '— Gestion', signatureHtml: '<p>— Gestion</p>', nomExpediteur: 'CRITERIMMO',
  adresseGestion: 'gestion@exemple.test', delaiAnnulationS: 10 } as never;

/** 🔴 Arno (25/11/2026) — le compte à rebours « J-15 » passe en rouge ; « Dépassé de N jours » reste rouge ; « AG dans N jours » reste gris. */
describe('🔴 Arno (25/11/2026) — « J-N » en rouge', () => {
  it('J-N rouge, Dépassé rouge, AG dans N jours gris ; rouge du thème (lisible en clair et en sombre)', async () => {
    const L = (sortieId: number, ago: string, limite: string, joursRestants: number) => ({ ...LU.lignes[0], sortieId, lotId: sortieId, cleCopro: 'copro-10',
      suivi: { etat: 'ok' as const, exercice: '2025-12-31', ago: { date: ago, statut: 'officielle' as const }, incertaine: false, limite, alerte: 'a_venir' as const, joursRestants } });
    donnees = { ...LU, lignes: [L(12, '2026-11-10', '2026-12-10', 17), L(13, '2026-09-01', '2026-10-01', -53), L(14, '2027-03-25', '2027-04-25', 153)] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const r = (id: number) => container.querySelector(`[data-vgp-sortie="${id}"] [data-vgp-rebours]`)!;
    expect([r(12).textContent, r(12).className]).toEqual(['J-17', 'vgp-rebours vgp-rebours--normal']);
    expect([r(13).textContent, r(13).className]).toEqual(['Dépassé de 53 jours', 'vgp-rebours vgp-rebours--rouge']);
    expect(r(14).className).toBe('vgp-rebours vgp-rebours--gris');
    const css = readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8');
    expect(css).toContain('.vgp-rebours--normal{color:var(--color-svv-red)}');
    expect(css).toContain('.vgp-rebours--gris{color:var(--color-svv-muted);font-weight:700}');
  });
});

/** 🔴🔴 Arno (25/11/2026, 22h06) — le montant des 20 % retenus suit la sortie : détail de la ligne (ou « à saisir », avec la saisie), fenêtre de restitution. */
describe('🔴🔴 Arno (25/11/2026, 22h06) — le montant des 20 % retenus', () => {
  it('détail : « 400,00 € (calculé : 20 % de 2 000,00 €) » ; saisi : « (saisi à la main) » ; inconnu : « Montant des 20 % à saisir » + saisie qui enregistre puis relit', async () => {
    const posts: Record<string, unknown>[] = [];
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'POST') { posts.push(JSON.parse(String(init!.body))); return { status: 200, json: async () => ({ etat: 'ok', data: {} }) } as Response; }
      noter(u);
      return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
    donnees = { ...LU, lignes: [{ ...LU.lignes[0], montantVingt: { montant: 400, origine: 'calcule', depot: 2000 } },
      { ...LU.lignes[1], montantVingt: { montant: 380, origine: 'saisi', depot: null } }, { ...LU.lignes[0], sortieId: 15, lotId: 15, montantVingt: null }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const dd = (id: number) => container.querySelector(`[data-vgp-sortie="${id}"] [data-vgp-montant-vingt]`)!;
    // 🔴🔴 (Arno, 16/12/2026, 17h18) la case ⑥ : le montant en gras, son origine en note dessous ; manquant : « À renseigner » et « Saisir » (replié)
    expect([dd(5).querySelector('[data-vgp-case-valeur]')?.textContent, dd(5).querySelector('[data-vgp-montant-origine]')?.textContent]).toEqual(['400,00 €', 'calculé : 20 % de 2 000,00 €']);
    expect([dd(7).querySelector('[data-vgp-case-valeur]')?.textContent, dd(7).querySelector('[data-vgp-montant-origine]')?.textContent]).toEqual(['380,00 €', 'saisi à la main']);
    expect(dd(5).querySelector('[data-vgp-case-ouvrir]')).toBeNull(); // enregistré : il ne se modifie pas ici (ajout seul, 516)
    expect(dd(15).querySelector('[data-vgp-case-valeur]')?.textContent).toBe('À renseigner');
    expect(dd(15).querySelector('input')).toBeNull();
    await act(async () => { (dd(15).querySelector('[data-vgp-case-ouvrir="montant"]') as HTMLElement).click(); });
    const champ = dd(15).querySelector('input[data-vgp-montant-champ]') as HTMLInputElement;
    expect(champ.getAttribute('placeholder')).toBe('ex. 400,00');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(champ, '412,50');
      champ.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const avant = lectures.length;
    await act(async () => { (dd(15).querySelector('[data-vgp-case-enregistrer="montant"]') as HTMLElement).click(); });
    await calmer();
    expect(posts).toEqual([{ action: 'montant-20-saisi', sortieId: 15, montant: '412,50' }]);
    expect(lectures.length).toBeGreaterThan(avant);                                 // l'écran est relu
  });
  it('la fenêtre « Faire restitution » rappelle les 20 % retenus à la sortie ; « Restitutions faites » les garde', async () => {
    donnees = { ...LU, restitutionDisponible: true, lignes: [{ ...LU.lignes[0], montantVingt: { montant: 400, origine: 'calcule', depot: 2000 } }],
      faites: [{ id: 9, sortieId: 3, locataires: ['FAIT Jean'], logement: '3 rue F', dateSortie: '2026-01-01', date: '2026-11-02', montantRestitue: 370, montantRetenuCharges: 30,
        commentaire: null, par: 'Arno', le: '2026-11-02 10:00', montantVingt: { montant: 400, origine: 'saisi', depot: null } }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(container.querySelector('[data-vgp-faite="9"] [data-vgp-faite-montant-vingt]')?.textContent).toBe('400,00 €');
    await act(async () => { (container.querySelector('[data-vgp-restituer="5"]') as HTMLElement).click(); });
    expect(document.querySelector('[data-fenetre-montant-vingt]')?.textContent).toBe('20 % retenus à la sortie : 400,00 € (calculé : 20 % de 2 000,00 €)');
  });
});

/** 🔴 Arno (25/11/2026, 22h06) — « l'ajouter dans le prolongement de la ligne Date de sortie / Exercice concerné / Dernière AGO, à droite […] et encapsuler toute la ligne ». */
describe('🔴 Arno (25/11/2026, 22h06) — la ligne de détail encadrée', () => {
  it('Date de sortie, Exercice concerné, Dernière AGO, puis Montant retenu (20 %) à droite, dans UN encadré teinté (thème) ; en pile au téléphone ; « Restitutions faites » inchangé', async () => {
    donnees = { ...LU, lignes: [{ ...LU.lignes[0], copropriete: { id: 10, libelle: '1 rue A, 92800 Puteaux', aRattacher: false }, montantVingt: { montant: 400, origine: 'calcule', depot: 2000 } }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    // 🔴🔴 (Arno, 16/12/2026, 17h18) l'encadré teinté porte la GRILLE des six cases : trois par ligne, même hauteur ; une colonne quand la place manque
    const dl = container.querySelector('[data-vgp-sortie="5"] [data-vgp-detail] [data-vgp-encadre-sortie]')!;
    expect(dl.className).toBe('vgp-cadre');
    expect(dl.querySelector('dl[data-vgp-grille]')?.className).toBe('vgp-grille');
    expect([...dl.querySelectorAll('dt')].map((x) => x.textContent)).toEqual(CADRE_17_18);
    const src = readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8');
    expect(src).toContain('.vgp-cadre{container-type:inline-size;display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:12px;border:1px solid var(--color-svv-line);');
    expect(src).toContain('.vgp-grille{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:1fr;gap:10px;margin:0}');
    // une colonne dès que trois cellules ne laissent plus à un champ date sa date entière (mesuré à l'écran : la grille fait 878 px à 1 280)
    expect(src).toContain('@container (max-width:860px){.vgp-grille{grid-template-columns:minmax(0,1fr)}}');
    expect(src).toContain('background:color-mix(in srgb,var(--color-svv-ink) 4%,transparent)}');
    // l'encadré de « Restitutions faites » garde le sien
    expect(src).toContain('.vgp-dl-sortie{grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));padding:10px 14px;border-radius:12px;border:1px solid var(--color-svv-line);');
    // 🔴 (22h51) le deuxième encadré (« Restitution ») s'empile de même au téléphone
    expect(src).toContain('.vgp-dl-sortie,.vgp-encadre > .vgp-dl{grid-template-columns:1fr;gap:8px}');
  });
});

/**
 * 🔴🔴 Arno (25/11/2026, 22h06) — la fenêtre « Faire restitution » retravaillée : 20 % prérempli, restitué prérempli, différence et motif OBLIGATOIRE ;
 * une case par locataire (cochée s'il a une adresse), une par partenaire (DÉCOCHÉE) ; UN mail par destinataire ; récapitulatif ; « Renvoyer ».
 */
describe('🔴🔴 Arno (25/11/2026, 22h06) — « Faire restitution » : montants, mails aux locataires et aux partenaires', () => {
  const envois: Record<string, unknown>[] = []; const gestes: Record<string, unknown>[] = [];
  let echecPartenaire = 0;
  let droitEnvoi = true;
  const LIGNE_R = { ...LU.lignes[0], lotCle: 'W1', montantVingt: { montant: 400, origine: 'calcule' as const, depot: 2000 }, numLots: ['58'], batiment: 'D', etage: '6', syndic: 'Agence Rivière Copropriétés',
    contacts: { locataires: [{ nom: 'BENOÎT Sarah', email: 'a.jorel+locataire-benoit@sansvisavis.com', telephone: null, civilite: 'Mme', nomFamille: 'BENOÎT', adresse: null },
      { nom: 'SANS Mail', email: null, telephone: null, civilite: null, nomFamille: 'SANS', adresse: null }],
      proprietaires: [{ nom: 'Didier PERRIN', nomCivil: 'M. Didier PERRIN', email: 'a.jorel+proprio-perrin@sansvisavis.com', telephone: null, civilite: 'M.', nomFamille: 'PERRIN', adresse: null }] } };
  beforeEach(() => {
    envois.length = 0; gestes.length = 0; echecPartenaire = 0; droitEnvoi = true;
    donnees = { ...LU, restitutionDisponible: true, lignes: [LIGNE_R] };
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      const url = String(u);
      if ((init?.method ?? 'GET') === 'POST') {
        const b = JSON.parse(String(init!.body)) as Record<string, unknown>;
        if (url.includes('/gestion/envois')) {
          envois.push(b);
          if ((b.a as string[])[0] === 'partenaire@exemple.test' && echecPartenaire-- > 0) return { ok: false, status: 422, json: async () => ({ erreur: 'Refus d’essai.' }) } as Response;
          return { ok: true, status: 200, json: async () => ({ ok: true, enFile: true }) } as Response;
        }
        gestes.push(b);
        return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { id: 1 } }) } as Response;
      }
      // 🔴 (Arno, 27/11/2026, 22h17) le contexte d'écriture de la boîte Gestion, lu par la page de la Location (droit d'envoi simulé)
      if (url.includes('/api/admin/gestion/redaction')) return { ok: true, status: 200, json: async () => ({ ...(CONTEXTE_E as object), peutEnvoyer: droitEnvoi }) } as Response;
      noter(url);
      if (url.includes('partenairesRestitution=1')) return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { liste: [{ adresse: 'partenaire@exemple.test', libelle: 'ADHOC' }] } }) } as Response;
      return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
  });
  const saisir = (el: HTMLInputElement | HTMLTextAreaElement, v: string) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const ouvrirFenetre = async (avecMail = true) => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', ...(avecMail ? { mail: { contexte: CONTEXTE_E } } : {}) }));
    await act(async () => { (container.querySelector('[data-vgp-restituer="5"]') as HTMLButtonElement).click(); });
    await calmer();
    return container.querySelector('[data-fenetre-restitution="5"]')!;
  };
  it('préremplis : 20 % = 400,00, restitué = 400,00, différence 0 ; locataire avec adresse COCHÉ, sans adresse grisé ; partenaire DÉCOCHÉ', async () => {
    const f = await ouvrirFenetre();
    expect((f.querySelector('[data-restitution-vingt]') as HTMLInputElement).value).toBe('400,00');
    expect((f.querySelector('[data-restitution-montant]') as HTMLInputElement).value).toBe('400,00');
    expect(f.querySelector('[data-restitution-difference]')?.textContent).toBe('Différence : 0,00 € — restitution totale');
    expect(f.querySelector('[data-restitution-motif]')).toBeNull();
    const loc = (i: number) => f.querySelector(`[data-restitution-locataire="${i}"] input`) as HTMLInputElement;
    expect([loc(0).checked, loc(0).disabled, loc(1).checked, loc(1).disabled]).toEqual([true, false, false, true]);
    const par = f.querySelector('[data-restitution-partenaire="partenaire@exemple.test"] input') as HTMLInputElement;
    expect([par.checked, par.disabled]).toEqual([false, false]);
    expect([...f.querySelectorAll('[data-restitution-apercu]')].map((x) => x.getAttribute('data-restitution-apercu'))).toEqual(['loc-0']);
  });
  it('différence ≠ 0 : « Motif de la différence » OBLIGATOIRE (refus à l’écran, rien n’est écrit) ; restitué > 20 % : refus', async () => {
    const f = await ouvrirFenetre();
    await act(async () => { saisir(f.querySelector('[data-restitution-montant]') as HTMLInputElement, '370'); });
    expect(f.querySelector('[data-restitution-difference]')?.textContent).toBe('Différence : 30,00 €');
    await act(async () => { (f.querySelector('[data-restitution-enregistrer]') as HTMLButtonElement).click(); });
    expect(f.querySelector('[data-restitution-refus]')?.textContent).toContain('Indiquez le motif de la différence');
    await act(async () => { saisir(f.querySelector('[data-restitution-montant]') as HTMLInputElement, '450'); });
    await act(async () => { (f.querySelector('[data-restitution-enregistrer]') as HTMLButtonElement).click(); });
    expect(f.querySelector('[data-restitution-refus]')?.textContent).toContain('ne peut pas dépasser les 20 % retenus');
    expect([...gestes, ...envois]).toEqual([]);
  });
  it('récapitulatif « … et envoyer 2 mails à : … » ; confirmé : la restitution D’ABORD, puis UN mail par destinataire (une seule adresse chacun), marqués et classés sur le bien', async () => {
    const f = await ouvrirFenetre();
    await act(async () => { saisir(f.querySelector('[data-restitution-montant]') as HTMLInputElement, '370'); });
    await act(async () => { saisir(f.querySelector('[data-restitution-motif]') as HTMLTextAreaElement, 'régularisation de charges'); });
    await act(async () => { (f.querySelector('[data-restitution-partenaire="partenaire@exemple.test"] input') as HTMLInputElement).click(); });
    const texteLoc = (f.querySelector('[data-restitution-texte="loc-0"]') as HTMLTextAreaElement).value;
    expect(texteLoc).toContain('Bonjour Madame BENOÎT,');
    expect(texteLoc).toContain('La somme de 30,00 € a été conservée pour le motif suivant : régularisation de charges.');
    await act(async () => { (f.querySelector('[data-restitution-enregistrer]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-confirmation-recap]')?.textContent).toBe(
      'Vous allez valider la restitution de 370,00 € et envoyer 2 mails à : BENOÎT Sarah (locataire) ; ADHOC — partenaire@exemple.test (partenaire).');
    await act(async () => { (container.querySelector('[data-confirmation-confirmer]') as HTMLButtonElement).click(); }); await calmer();
    expect(gestes).toEqual([{ action: 'restitution-20-faite', sortieId: 5, date: '2026-11-23', montantRestitue: '370', montantVingt: '400,00', motifDifference: 'régularisation de charges', commentaire: '' }]);
    expect(envois.map((e) => [e.a, (e.vingtPourcent as { modele: string }).modele])).toEqual([
      [['a.jorel+locataire-benoit@sansvisavis.com'], 'restitution_locataire'], [['partenaire@exemple.test'], 'restitution_partenaire']]);
    for (const e of envois) {
      expect(e).toMatchObject({ cc: [], cci: [], voie: 'nouveau', interne: false, vingtPourcent: { sortieId: 5 }, cibles: [{ sorte: 'lot', cle: 'W1', id: 1 }] });
      expect(String(e.cleIdempotence).length).toBeGreaterThanOrEqual(8);
      expect(String(e.corps)).toContain('— Gestion');                               // la signature du compte
    }
    expect(String(envois[1].objet)).toBe('Restitution du solde du dépôt de garantie — 1 rue A, 92800 Puteaux — BENOÎT et SANS');
    expect(String(envois[1].corpsHtml)).toContain('<p><strong>Le bien</strong></p>');
    expect([...container.querySelectorAll('[data-restitution-envoi]')].map((x) => x.getAttribute('data-restitution-envoi'))).toEqual(['ok', 'ok']);
  });
  it('un envoi refusé : la restitution reste enregistrée, l’échec est dit avec « Renvoyer » (nouvelle clé) ; « Fermer » relit la liste', async () => {
    echecPartenaire = 1;
    const f = await ouvrirFenetre();
    await act(async () => { (f.querySelector('[data-restitution-partenaire="partenaire@exemple.test"] input') as HTMLInputElement).click(); });
    await act(async () => { (f.querySelector('[data-restitution-enregistrer]') as HTMLButtonElement).click(); });
    await act(async () => { (container.querySelector('[data-confirmation-confirmer]') as HTMLButtonElement).click(); }); await calmer();
    expect(gestes).toHaveLength(1);
    const echec = container.querySelector('[data-restitution-envoi="echec"]')!;
    expect(echec.textContent).toContain('Échec de l’envoi à ADHOC — partenaire@exemple.test (partenaire) : Refus d’essai.');
    const cle1 = envois[1].cleIdempotence;
    await act(async () => { (echec.querySelector('[data-restitution-renvoyer]') as HTMLButtonElement).click(); }); await calmer();
    expect(envois).toHaveLength(3);
    expect(envois[2].cleIdempotence).not.toBe(cle1);
    expect([...container.querySelectorAll('[data-restitution-envoi]')].map((x) => x.getAttribute('data-restitution-envoi'))).toEqual(['ok', 'ok']);
    const avant = lectures.length;
    await act(async () => { (container.querySelector('[data-restitution-fermer]') as HTMLButtonElement).click(); }); await calmer();
    expect(container.querySelector('[data-fenetre-restitution]')).toBeNull();
    expect(lectures.length).toBeGreaterThan(avant);
  });
  // ══ 🔴🔴 Arno (27/11/2026, 22h17) — « pourquoi je ne peux pas envoyer de mail ici ? » : depuis la LOCATION, le droit d'envoi décide ══
  const ouvrirDepuisLaLocation = async () => {
    const { PageVingtPourcent } = await import('./VingtPourcentPage');
    await rendre(createElement(PageVingtPourcent));
    await calmer();
    await act(async () => { (container.querySelector('[data-vgp-restituer="5"]') as HTMLButtonElement).click(); });
    await calmer();
    return container.querySelector('[data-fenetre-restitution="5"]')!;
  };
  it('🔴 22h17 — LOCATION avec le droit d’envoi : cases actives, aperçus, puis la restitution (route Location) et UN mail par destinataire par la porte d’envoi de la Gestion', async () => {
    const f = await ouvrirDepuisLaLocation();
    expect(f.querySelector('[data-restitution-sans-envoi]')).toBeNull();
    expect((f.querySelector('[data-restitution-locataire="0"] input') as HTMLInputElement).disabled).toBe(false);
    expect((f.querySelector('[data-restitution-partenaire="partenaire@exemple.test"] input') as HTMLInputElement).disabled).toBe(false);
    await act(async () => { (f.querySelector('[data-restitution-partenaire="partenaire@exemple.test"] input') as HTMLInputElement).click(); });
    expect(f.querySelectorAll('[data-restitution-apercu]')).toHaveLength(2);
    await act(async () => { (f.querySelector('[data-restitution-enregistrer]') as HTMLButtonElement).click(); });
    await act(async () => { (container.querySelector('[data-confirmation-confirmer]') as HTMLButtonElement).click(); }); await calmer();
    expect(gestes.map((g) => g.action)).toEqual(['restitution-20-faite']);
    expect((global.fetch as unknown as { mock: { calls: [string, RequestInit | undefined][] } }).mock.calls
      .filter(([, i]) => i?.method === 'POST').map(([u]) => String(u))).toEqual(['/api/admin/location', '/api/admin/gestion/envois', '/api/admin/gestion/envois']);
    expect(envois.map((e) => [e.a, (e.vingtPourcent as { sortieId: number }).sortieId])).toEqual([[['a.jorel+locataire-benoit@sansvisavis.com'], 5], [['partenaire@exemple.test'], 5]]);
    // le bouton de la ligne : le module ici même (plus un lien vers la Gestion)
    expect(container.querySelector('[data-vgp-envoyer-mail]')?.tagName).toBe('BUTTON');
  });
  it('🔴 22h17 — LOCATION sans droit d’envoi : la mention, cases désactivées, la restitution s’enregistre, AUCUN envoi', async () => {
    droitEnvoi = false;
    const f = await ouvrirDepuisLaLocation();
    expect(f.querySelector('[data-restitution-sans-envoi]')?.textContent).toBe('Envoi de mails non autorisé pour votre compte : la restitution s’enregistrera sans mail.');
    expect((f.querySelector('[data-restitution-locataire="0"] input') as HTMLInputElement).disabled).toBe(true);
    expect((f.querySelector('[data-restitution-partenaire="partenaire@exemple.test"] input') as HTMLInputElement).disabled).toBe(true);
    await act(async () => { (f.querySelector('[data-restitution-enregistrer]') as HTMLButtonElement).click(); });
    await act(async () => { (container.querySelector('[data-confirmation-confirmer]') as HTMLButtonElement).click(); }); await calmer();
    expect(gestes.map((g) => g.action)).toEqual(['restitution-20-faite']);
    expect(envois).toEqual([]);
    const b = container.querySelector('[data-vgp-envoyer-mail]') as HTMLButtonElement;
    expect([b.tagName, b.disabled, b.title.startsWith('Envoi de mails non autorisé pour votre compte')]).toEqual(['BUTTON', true, true]);
  });
  // ══ 🔴🔴 Arno (27/11/2026, 22h17) — « je veux aussi pouvoir ajouter une adresse mail libre si je veux » ══
  const champLibre = (f: Element, i: number, sel: string) => f.querySelectorAll('[data-restitution-libre]')[i].querySelector(sel) as HTMLInputElement;
  it('🔴 22h17 — « + Ajouter une adresse » sous PARTENAIRES : format vérifié, doublon refusé, « × » retire, plusieurs possibles', async () => {
    const f = await ouvrirFenetre();
    const ajouter = () => act(async () => { (f.querySelector('[data-restitution-ajouter-adresse]') as HTMLButtonElement).click(); });
    expect(f.querySelector('[data-restitution-partenaires] [data-restitution-ajouter-adresse]')?.textContent).toBe('+ Ajouter une adresse');
    await ajouter();
    expect(champLibre(f, 0, '[data-restitution-libre-coche]').checked).toBe(true);
    expect(f.querySelector('[data-restitution-libre] [data-restitution-libre-choix="partenaire"]')?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => { saisir(champLibre(f, 0, '[data-restitution-libre-adresse]'), 'pas-une-adresse'); });
    await act(async () => { champLibre(f, 0, '[data-restitution-libre-adresse]').dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    expect(f.querySelector('[data-restitution-libre-refus]')?.textContent).toBe('Adresse e-mail invalide (exemple : nom@domaine.fr).');
    await act(async () => { saisir(champLibre(f, 0, '[data-restitution-libre-adresse]'), 'cabinet@exemple.test'); });
    expect(f.querySelector('[data-restitution-libre-refus]')).toBeNull();
    // un doublon : d'une autre adresse ajoutée, ou d'un partenaire de la liste
    await ajouter();
    await act(async () => { saisir(champLibre(f, 1, '[data-restitution-libre-adresse]'), 'CABINET@exemple.test'); });
    expect(f.querySelectorAll('[data-restitution-libre]')[1].querySelector('[data-restitution-libre-refus]')?.textContent).toBe('Cette adresse est déjà dans la fenêtre : un seul mail par adresse.');
    await act(async () => { saisir(champLibre(f, 1, '[data-restitution-libre-adresse]'), 'partenaire@exemple.test'); });
    expect(f.querySelectorAll('[data-restitution-libre]')[1].querySelector('[data-restitution-libre-refus]')?.textContent).toContain('déjà dans la fenêtre');
    // invalide et cochée : « Valider » refuse et le dit ; rien ne part
    await act(async () => { (f.querySelector('[data-restitution-enregistrer]') as HTMLButtonElement).click(); });
    expect(f.querySelector('[data-restitution-refus]')?.textContent).toBe('Adresse ajoutée n° 2 : Cette adresse est déjà dans la fenêtre : un seul mail par adresse.');
    expect(container.querySelector('[data-confirmation-restitution]')).toBeNull();
    await act(async () => { (f.querySelectorAll('[data-restitution-libre-retirer]')[1] as HTMLButtonElement).click(); });
    expect(f.querySelectorAll('[data-restitution-libre]')).toHaveLength(1);
    expect([...gestes, ...envois]).toEqual([]);
  });
  it('🔴 22h17 — chaque adresse ajoutée reçoit SON mail (un seul destinataire), modèle « Partenaire » par défaut ou « Locataire », texte modifiable, récapitulatif ; rien dans les Paramètres', async () => {
    const f = await ouvrirFenetre();
    for (const [i, a, nom] of [[0, 'cabinet@exemple.test', 'Cabinet _TEST'], [1, 'garant@exemple.test', '']] as const) {
      await act(async () => { (f.querySelector('[data-restitution-ajouter-adresse]') as HTMLButtonElement).click(); });
      await act(async () => { saisir(champLibre(f, i, '[data-restitution-libre-adresse]'), a); });
      if (nom) await act(async () => { saisir(champLibre(f, i, '[data-restitution-libre-nom]'), nom); });
    }
    await act(async () => { (f.querySelectorAll('[data-restitution-libre]')[1].querySelector('[data-restitution-libre-choix="locataire"]') as HTMLButtonElement).click(); });
    const apercus = [...f.querySelectorAll('[data-restitution-apercu] summary')].map((x) => x.textContent);
    expect(apercus).toHaveLength(3); // le locataire coché + les deux adresses ajoutées
    expect(apercus[1]).toMatch(/^À cabinet@exemple\.test — Restitution du solde du dépôt de garantie — /);
    expect(apercus[2]).toMatch(/^À garant@exemple\.test — Restitution du solde de votre dépôt de garantie — /);
    const texte = f.querySelector('[data-restitution-texte^="libre-a2-locataire"]') as HTMLTextAreaElement;
    expect(texte.value.startsWith('Bonjour Madame, Monsieur,')).toBe(true);
    await act(async () => { saisir(texte, 'Bonjour,\n\nTexte retouché pour le garant.'); });
    await act(async () => { (f.querySelector('[data-restitution-enregistrer]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-confirmation-recap]')?.textContent).toBe('Vous allez valider la restitution de 400,00 € et envoyer 3 mails à : BENOÎT Sarah (locataire) ; '
      + 'Cabinet _TEST — cabinet@exemple.test (adresse ajoutée, modèle Partenaire) ; garant@exemple.test (adresse ajoutée, modèle Locataire).');
    await act(async () => { (container.querySelector('[data-confirmation-confirmer]') as HTMLButtonElement).click(); }); await calmer();
    expect(envois.map((e) => [e.a, e.cc, e.cci, (e.vingtPourcent as { modele: string }).modele])).toEqual([
      [['a.jorel+locataire-benoit@sansvisavis.com'], [], [], 'restitution_locataire'],
      [['cabinet@exemple.test'], [], [], 'restitution_partenaire'],
      [['garant@exemple.test'], [], [], 'restitution_locataire'],
    ]);
    expect(String(envois[2].corps)).toContain('Texte retouché pour le garant.');
    // chaque mail est classé sur le bien de la ligne (historique du bien, échanges) ; la liste des Paramètres n'est jamais écrite
    expect(envois.every((e) => (e.cibles as { sorte: string }[])[0].sorte === 'lot')).toBe(true);
    expect(gestes.map((g) => g.action)).toEqual(['restitution-20-faite']);
  });
  it('🔴 22h17 — sans droit d’envoi : « + Ajouter une adresse » visible, inactif (rien ne partirait)', async () => {
    const f = await ouvrirFenetre(false);
    expect((f.querySelector('[data-restitution-ajouter-adresse]') as HTMLButtonElement).disabled).toBe(true);
  });
  it('sans droit d’envoi (Gestion ou Location) : cases grisées, la restitution s’enregistre sans mail, et on le dit (🔴 Arno, 27/11/2026, 22h17)', async () => {
    const f = await ouvrirFenetre(false);
    expect((f.querySelector('[data-restitution-locataire="0"] input') as HTMLInputElement).disabled).toBe(true);
    expect(f.querySelector('[data-restitution-sans-envoi]')?.textContent).toBe('Envoi de mails non autorisé pour votre compte : la restitution s’enregistrera sans mail.');
    expect(f.querySelector('[data-restitution-apercus]')).toBeNull();
  });
});

/**
 * 🔴🔴 Arno (25/11/2026, 22h51, point 2) — « le dernier mail envoyé aux locataires depuis la modale de validation de la restitution doit lui aussi se
 * trouver dans l'historique des mails échangés de ce module » : les mails de la fenêtre « Faire restitution » (locataire ET partenaire) apparaissent dans
 * « Échanges » de la restitution, avec leur bandeau, comptent dans « N mails échangés », et la réponse du locataire (même fil) y est aussi.
 */
describe('🔴🔴 Arno (25/11/2026, 22h51) — les mails de la restitution dans les échanges', () => {
  const M2 = (messageId: number, sens: string, de: string, recuLe: string) => ({ messageId, sens, de, deNom: null, recuLe, objet: 'Restitution du solde de votre dépôt de garantie',
    corps: null, extrait: '…', pieces: [], destA: [{ adresse: 'gestion@exemple.test' }], destCc: [], destinatairesFondus: null, html: null });
  const FILS_R: Record<string, unknown[]> = {
    81: [M2(910, 'envoye', 'gestion@exemple.test', '2026-11-25T23:00:00+01:00'), M2(912, 'recu', 'a.jorel+locataire-lacroix@sansvisavis.com', '2026-11-26T08:30:00+01:00')],
    82: [M2(911, 'envoye', 'gestion@exemple.test', '2026-11-25T23:01:00+01:00')],
  };
  const FAITE_R = { id: 4, sortieId: 40, locataires: ['LACROIX Manon'], logement: '11 rue de l’Abreuvoir, 92400 Courbevoie', dateSortie: '2026-03-31', date: '2026-11-25',
    montantRestitue: 263.9, montantRetenuCharges: 36.1, motifDifference: 'régularisation de charges', commentaire: null, par: 'Arnaud JOREL', le: '2026-11-25 23:00',
    mails: [
      { le: '2026-11-25T23:00', a: ['a.jorel+locataire-lacroix@sansvisavis.com'], copies: 0, modele: 'restitution_locataire', lien: '/admin/gestion?fil=81&message=910', messageId: 910, filId: 81 },
      { le: '2026-11-25T23:01', a: ['partenaire@exemple.test'], copies: 0, modele: 'restitution_partenaire', lien: '/admin/gestion?fil=82&message=911', messageId: 911, filId: 82 }],
    echanges: { fils: [81, 82], nombre: 3, dernierLe: '2026-11-26T08:30' } };
  beforeEach(() => {
    donnees = { ...LU, restitutionDisponible: true, faites: [FAITE_R] };
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      expect(init?.method ?? 'GET').toBe('GET'); // LECTURE SEULE
      noter(u);
      const f = /\/gestion\/fils\/(\d+)\/messages/.exec(String(u));
      if (f) return { ok: true, status: 200, json: async () => ({ messages: FILS_R[f[1]] ?? [] }) } as Response;
      return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
  });
  /** ouvre « Restitutions faites » et, s'il y en a un, déplie la restitution (le chevron de sa ligne) */
  const ouvrirFaite = async (): Promise<Element> => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    const d = container.querySelector('[data-vgp-faites] > details') as HTMLDetailsElement;
    await act(async () => { d.open = true; d.dispatchEvent(new Event('toggle')); });
    const chevron = container.querySelector('[data-vgp-faite="4"] [data-vgp-deplier]') as HTMLButtonElement | null;
    if (chevron !== null) await act(async () => { chevron.click(); });
    await calmer();
    return container.querySelector('[data-vgp-faite="4"]')!;
  };
  it('« 3 mails échangés » ; « Échanges (3) » : les deux mails de la fenêtre avec « Envoyé depuis cette page — Locataire / Partenaire — restitution du solde validée », et la RÉPONSE du locataire (même fil, sans bandeau)', async () => {
    const f = await ouvrirFaite();
    expect(f.querySelector('[data-vgp-mails-echanges]')?.textContent).toBe('Dernier mail échangé le 26/11/2026');
    const e = f.querySelector('[data-vgp-echanges]')!;
    expect(e.querySelector('.vgp-echanges-titre')?.textContent).toBe('Échanges (3)');
    expect([...e.querySelectorAll('[data-stub-carte]')].map((c) => [c.getAttribute('data-stub-carte'), c.getAttribute('data-stub-fil')])).toEqual([['912', '81'], ['911', '82'], ['910', '81']]);
    expect(e.querySelector('[data-vgp-echange="910"] [data-vgp-echange-modele]')?.textContent)
      .toBe('Envoyé depuis cette page — Locataire — restitution du solde validée — Voir dans l’historique');
    expect(e.querySelector('[data-vgp-echange="911"] [data-vgp-echange-modele]')?.textContent)
      .toBe('Envoyé depuis cette page — Partenaire — restitution du solde validée — Voir dans l’historique');
    expect(e.querySelector('[data-vgp-echange="912"] [data-vgp-echange-modele]')).toBeNull();
    expect(lectures.filter((u) => u.includes('/gestion/fils/')).sort()).toEqual(['/api/admin/gestion/fils/81/messages', '/api/admin/gestion/fils/82/messages']);
  });
  it('pas encore capturé par la relève : le mail est déjà dans les échanges (« dans la conversation dès la prochaine relève »), avec son modèle', async () => {
    donnees = { ...LU, restitutionDisponible: true, faites: [{ ...FAITE_R, mails: [{ le: '2026-11-25T23:00', a: ['a.jorel+locataire-lacroix@sansvisavis.com'], copies: 0,
      modele: 'restitution_locataire', lien: null, messageId: null, filId: null }], echanges: { fils: [], nombre: 1, dernierLe: '2026-11-25T23:00' } }] };
    const f = await ouvrirFaite();
    expect(f.querySelector('[data-vgp-mails-echanges]')?.textContent).toBe('Dernier mail échangé le 25/11/2026');
    expect(f.querySelector('[data-vgp-echange-attente]')?.textContent)
      .toBe('25/11/2026 à 23:00 — a.jorel+locataire-lacroix@sansvisavis.com — Locataire — restitution du solde validée — dans la conversation dès la prochaine relève');
  });
});

/**
 * 🔴🔴 Arno (25/11/2026, 22h51, point 3) — doublons et libellés dans « Restitutions faites » : « Restituée le » (en double) disparaît, remplacée par
 * « 20 % retenus à la sortie » (le montant global initial) ; la date sous « Restitution validée le » ; « Retenu au titre des charges » devient
 * « Montant retenu », suivi de « Motif ».
 */
describe('🔴🔴 Arno (25/11/2026, 22h51) — « Restitutions faites » : doublons et libellés', () => {
  const FAITE_L = { id: 4, sortieId: 40, locataires: ['LACROIX Manon'], logement: '11 rue de l’Abreuvoir, 92400 Courbevoie', dateSortie: '2026-03-31', date: '2026-11-21',
    montantRestitue: 243.6, montantRetenuCharges: 36.4, motifDifference: 'régularisation de charges', commentaire: 'Remis en main propre', par: 'Arnaud JOREL', le: '2026-11-25 21:38',
    montantVingt: { montant: 280, origine: 'calcule' as const, depot: 1400 } };
  const rubriques = (): string[] => [...container.querySelectorAll('[data-vgp-faite="4"] dt')].map((x) => x.textContent ?? '');
  const valeur = (dt: string): string | null => {
    const d = [...container.querySelectorAll('[data-vgp-faite="4"] dt')].find((x) => x.textContent === dt);
    return d?.nextElementSibling?.textContent ?? null;
  };
  const ouvrir = async (): Promise<void> => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const d = container.querySelector('[data-vgp-faites] > details') as HTMLDetailsElement;
    await act(async () => { d.open = true; d.dispatchEvent(new Event('toggle')); });
    const chevron = container.querySelector('[data-vgp-faite="4"] [data-vgp-deplier]') as HTMLButtonElement | null;
    if (chevron !== null) await act(async () => { chevron.click(); });
  };
  it('« Restituée le » a disparu ; « 20 % retenus à la sortie » ; « Restitution validée le 21/11/2026 » ; « Montant retenu » puis « Motif » ; plus « Retenu au titre des charges »', async () => {
    donnees = { ...LU, restitutionDisponible: true, faites: [FAITE_L] };
    await ouvrir();
    const r = rubriques();
    expect(r).not.toContain('Restituée le');
    expect(r).not.toContain('Retenu au titre des charges');
    expect(r).not.toContain('Motif de la différence');
    expect(valeur('20 % retenus à la sortie')).toBe('280,00 €');
    expect(valeur('Restitution validée le')).toBe('21/11/2026');
    expect(valeur('Montant restitué')).toBe('243,60 €');
    expect(valeur('Montant retenu')).toBe('36,40 €');
    expect(valeur('Motif')).toBe('régularisation de charges');
    expect(r.indexOf('Motif')).toBe(r.indexOf('Montant retenu') + 1);
    // la date n'est dite qu'une fois
    expect(r.filter((x) => /restitu(é|ée|tion validée) le/i.test(x))).toEqual(['Restitution validée le']);
    // rien d'autre ne disparaît : commentaire, auteur, montant restitué, « Annuler »
    expect(valeur('Note interne')).toBe('Remis en main propre'); // 🔴 (23h42) « COMMENTAIRE » → « NOTE INTERNE »
    expect(r).toContain('Enregistrée par');
    expect(container.querySelector('[data-vgp-annuler="4"]')).not.toBeNull();
  });
  it('sans montant connu des 20 % : la rubrique reste, « non renseigné » ; sans retenue ni motif : ni « Montant retenu » ni « Motif »', async () => {
    donnees = { ...LU, restitutionDisponible: true, faites: [{ ...FAITE_L, montantVingt: null, montantRetenuCharges: null, motifDifference: null, commentaire: null }] };
    await ouvrir();
    expect(valeur('20 % retenus à la sortie')).toBe('non renseigné');
    expect(rubriques()).not.toContain('Montant retenu');
    expect(rubriques()).not.toContain('Motif');
    expect(rubriques()).not.toContain('Note interne');
  });
});

/**
 * 🔴🔴 Arno (25/11/2026, 22h51, point 1) — « quand on clique sur la catégorie Restitutions faites, le listing des locataires qui y sont arrivés s'affiche
 * par défaut avec le même format que dans les catégories précédentes, c'est-à-dire le bloc originel de 3 lignes, qui est déployable. »
 */
describe('🔴🔴 Arno (25/11/2026, 22h51) — « Restitutions faites » au format des autres catégories', () => {
  const LIGNE_F = { ...LU.lignes[0], sortieId: 40, lotId: 44, locataires: ['LACROIX Manon'], logement: '11 rue de l’Abreuvoir, 92400 Courbevoie', dateSortie: '2026-03-31',
    copropriete: { id: 77, libelle: 'Résidence Les Acacias', aRattacher: false }, immeuble: '11 rue de l abreuvoir 92400 courbevoie', derniereAgo: '2026-10-05',
    suivi: { etat: 'ok' as const, exercice: '2026-06-30', ago: { date: '2026-10-05', statut: 'officielle' as const }, incertaine: false, limite: '2026-11-05', alerte: 'depassee' as const, joursRestants: -18 },
    contacts: { locataires: [{ nom: 'Manon LACROIX', email: 'a.jorel+locataire-lacroix@sansvisavis.com', telephone: null }],
      proprietaires: [{ nom: 'François LEFÈVRE', email: 'a.jorel+proprio-lefevre@sansvisavis.com', telephone: null }] } };
  const FAITE_F = { id: 4, sortieId: 40, locataires: ['LACROIX Manon'], logement: '11 rue de l’Abreuvoir, 92400 Courbevoie', dateSortie: '2026-03-31', date: '2026-11-21',
    montantRestitue: 243.6, montantRetenuCharges: 36.4, motifDifference: 'régularisation de charges', commentaire: null, par: 'Gestion locative', le: '2026-11-25 21:38',
    montantVingt: { montant: 280, origine: 'calcule' as const, depot: 1400 }, echanges: { fils: [81], nombre: 4, dernierLe: '2026-11-22T09:02' }, ligne: LIGNE_F };
  let posts: Record<string, unknown>[];
  beforeEach(() => {
    posts = [];
    donnees = { ...LU, restitutionDisponible: true, faites: [FAITE_F] };
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'POST') { posts.push(JSON.parse(String(init?.body)) as Record<string, unknown>); return { status: 200, json: async () => ({ etat: 'ok', data: { id: 1 } }) } as Response; }
      noter(u);
      if (/\/gestion\/fils\//.test(String(u))) return { ok: true, status: 200, json: async () => ({ messages: [] }) } as Response;
      return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
  });
  const ouvrirSection = async (): Promise<Element> => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const d = container.querySelector('[data-vgp-faites] > details') as HTMLDetailsElement;
    await act(async () => { d.open = true; d.dispatchEvent(new Event('toggle')); });
    return container.querySelector('[data-vgp-faite="4"]')!;
  };
  const rubriques = (el: Element | null): string[] => [...(el?.querySelectorAll('dt') ?? [])].map((x) => x.textContent ?? '');
  it('NIVEAU 1 (replié par défaut) : le bloc de trois lignes des catégories — adresse / NOM Prénom / « Restitution validée le … — … restitués » ; capsule AGO, « N mails échangés » dessous ; « Fiche copropriété »', async () => {
    const li = await ouvrirSection();
    expect(li.className).toBe('vgp-ligne vgp-ligne--faite');
    expect(li.getAttribute('data-vgp-ouvert')).toBe('0');
    expect((li.querySelector('[data-vgp-detail]') as HTMLElement).hidden).toBe(true);
    const gauche = [...li.querySelectorAll('.vgp-ligne-tete .vgp-ligne-gauche > p')].map((p) => p.textContent);
    expect(gauche).toEqual(['11 rue de l’Abreuvoir, 92400 Courbevoie', 'LACROIX Manon', 'Restitution validée le 21/11/2026 — 243,60 € restitués']);
    const ago = li.querySelector('.vgp-ligne-tete .vgp-ligne-ago')!;
    expect(ago.querySelector('[data-vgp-ago]')?.textContent).toBe('AGO 05/10/2026 (officielle)');
    expect(ago.querySelector('[data-vgp-mails-echanges]')?.textContent).toBe('Dernier mail échangé le 22/11/2026');
    const enfants = [...ago.children];
    expect(enfants.indexOf(ago.querySelector('[data-vgp-mails-echanges]')!.closest('.vgp-mails-ligne')!)).toBeGreaterThan(enfants.indexOf(ago.querySelector('[data-vgp-ago]')!));
    expect(li.querySelector('.vgp-ligne-tete [data-vgp-fiche-faite="4"]')?.textContent).toBe('Fiche copropriété');
    // « Annuler » n'est pas sur la ligne repliée : il est au niveau 2
    expect(li.querySelector('.vgp-ligne-tete [data-vgp-annuler]')).toBeNull();
    expect(li.querySelector('[data-vgp-detail] [data-vgp-annuler="4"]')).not.toBeNull();
    // replié : la conversation n'est pas lue
    expect(lectures.some((u) => u.includes('/gestion/fils/'))).toBe(false);
  });
  it('« Fiche copropriété » ouvre LA fiche de la copropriété (par l’immeuble), sans déplier la ligne ; sans copropriété : « Créer la copropriété » (par le bien)', async () => {
    const li = await ouvrirSection();
    fiche.mockClear();
    await act(async () => { (li.querySelector('[data-vgp-fiche-faite="4"]') as HTMLButtonElement).click(); });
    expect(fiche).toHaveBeenCalledTimes(1);
    expect(fiche.mock.calls[0][0]).toMatchObject({ immeuble: '11 rue de l abreuvoir 92400 courbevoie' });
    expect(li.getAttribute('data-vgp-ouvert')).toBe('0');
    act(() => root.unmount()); root = createRoot(container);
    donnees = { ...LU, restitutionDisponible: true, faites: [{ ...FAITE_F, ligne: { ...LIGNE_F, copropriete: null, immeuble: null } }] };
    const li2 = await ouvrirSection();
    fiche.mockClear();
    expect(li2.querySelector('[data-vgp-fiche-faite="4"]')?.textContent).toBe('Créer la copropriété');
    await act(async () => { (li2.querySelector('[data-vgp-fiche-faite="4"]') as HTMLButtonElement).click(); });
    expect(fiche.mock.calls[0][0]).toMatchObject({ immeuble: null, lotId: 44 });
  });
  it('NIVEAU 2 (déplié) : l’encadré habituel, locataire et propriétaire, l’encadré « Restitution », puis « Échanges (N) », puis « Annuler »', async () => {
    const li = await ouvrirSection();
    await act(async () => { (li.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); }); await calmer();
    expect(li.getAttribute('data-vgp-ouvert')).toBe('1');
    const detail = li.querySelector('[data-vgp-detail]') as HTMLElement;
    expect(detail.hidden).toBe(false);
    const sortie = detail.querySelector('dl[data-vgp-encadre-sortie]')!;
    expect(sortie.className).toBe('vgp-dl vgp-dl-sortie');
    expect(rubriques(sortie)).toEqual(['Copropriété', 'Date de sortie', 'Exercice concerné', 'Dernière AGO', '20 % retenus à la sortie']);
    expect([...sortie.querySelectorAll('dd')].map((x) => x.textContent)).toEqual(['Résidence Les Acacias', '31/03/2026', 'Exercice clos le 30/06/2026', '05/10/2026', '280,00 €']);
    // 🔴🔴 (Arno, 27/11/2026, 22h17) « Restitutions faites » : le même affichage — un bloc par contact, son nom, ses coordonnées
    expect(blocsContacts(detail.querySelector('[data-vgp-coordonnees="locataires"]'))).toEqual([['Manon LACROIX', 'a.jorel+locataire-lacroix@sansvisavis.com']]);
    expect(detail.querySelector('[data-vgp-coordonnees="proprietaires"]')?.textContent).toContain('François LEFÈVRE');
    const restitution = detail.querySelector('[data-vgp-encadre-restitution]')!;
    expect(restitution.querySelector('.vgp-coord-titre')?.textContent).toBe('Restitution');
    expect(rubriques(restitution)).toEqual(['Restitution validée le', 'Montant restitué', 'Montant retenu', 'Motif', 'Enregistrée par']);
    expect([...restitution.querySelectorAll('dd')].map((x) => x.textContent)).toEqual(['21/11/2026', '243,60 €', '36,40 €', 'régularisation de charges', 'Gestion locative, le 25/11/2026 à 21h38']);
    // l'ordre : encadré de la sortie, coordonnées, encadré « Restitution », échanges, « Annuler »
    const ordre = [...detail.children].map((x) => (x.hasAttribute('data-vgp-encadre-sortie') ? 'sortie' : x.hasAttribute('data-vgp-encadre-restitution') ? 'restitution'
      : x.querySelector('[data-vgp-coordonnees]') || x.hasAttribute('data-vgp-coordonnees') ? 'coordonnees' : x.hasAttribute('data-vgp-echanges') ? 'echanges' : x.hasAttribute('data-vgp-annuler') ? 'annuler' : x.tagName));
    expect(ordre).toEqual(['sortie', 'coordonnees', 'restitution', 'echanges', 'annuler']);
    expect(detail.querySelector('[data-vgp-echanges] .vgp-echanges-titre')?.textContent).toBe('Échanges (4)');
    // en lecture : pas de « Répondre », pas d'« Envoyer un mail », pas de « Faire restitution »
    expect(detail.querySelector('[data-vgp-envoyer-mail], [data-vgp-restituer]')).toBeNull();
  });
  it('le commentaire n’est dit que s’il existe ; rien n’est en double entre la ligne et le détail (adresse et nom absents du détail)', async () => {
    donnees = { ...LU, restitutionDisponible: true, faites: [{ ...FAITE_F, commentaire: 'Remis en main propre' }] };
    const li = await ouvrirSection();
    const restitution = li.querySelector('[data-vgp-encadre-restitution]')!;
    expect(rubriques(restitution).at(-1)).toBe('Note interne');
    expect(restitution.querySelector('[data-vgp-faite-commentaire]')?.textContent).toBe('Remis en main propre');
    expect(rubriques(li.querySelector('[data-vgp-detail]'))).not.toContain('Logement');
  });
  it('« Annuler » (niveau 2) : la confirmation, puis le même geste qu’avant ; la liste se relit', async () => {
    const li = await ouvrirSection();
    await act(async () => { (li.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); });
    await act(async () => { (li.querySelector('[data-vgp-annuler="4"]') as HTMLButtonElement).click(); });
    expect(li.querySelector('[data-vgp-confirmer-annulation="4"]')?.textContent).toContain('Annuler cette restitution ?');
    expect(posts).toEqual([]);
    const avant = lectures.length;
    await act(async () => { (li.querySelector('[data-vgp-annuler-oui="4"]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ action: 'restitution-20-annuler', restitutionId: 4 }]);
    expect(lectures.length).toBeGreaterThan(avant);
  });
  it('sans la ligne de sa sortie (non relue) : le bloc reste, avec ce que la restitution sait (aucune information inventée)', async () => {
    donnees = { ...LU, restitutionDisponible: true, faites: [{ ...FAITE_F, ligne: undefined, echanges: undefined }] };
    const li = await ouvrirSection();
    expect([...li.querySelectorAll('.vgp-ligne-tete .vgp-ligne-gauche > p')].map((p) => p.textContent))
      .toEqual(['11 rue de l’Abreuvoir, 92400 Courbevoie', 'LACROIX Manon', 'Restitution validée le 21/11/2026 — 243,60 € restitués']);
    expect(li.querySelector('[data-vgp-ago]')).toBeNull();
    expect(li.querySelector('[data-vgp-fiche-faite]')).toBeNull();
    expect(rubriques(li.querySelector('dl[data-vgp-encadre-sortie]'))).toEqual(['Date de sortie', '20 % retenus à la sortie']);
    expect(li.querySelector('[data-vgp-annuler="4"]')).not.toBeNull();
  });
  it('les mêmes classes que les lignes des catégories (trois lignes de même hauteur, 390 px compris) ; le deuxième encadré teinté du thème, empilé au téléphone', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8');
    expect(src).toContain('<li className="vgp-ligne vgp-ligne--faite" data-vgp-faite={f.id}');
    expect(src).toContain('.vgp-encadre{display:flex;flex-direction:column;gap:6px;padding:10px 14px;border-radius:12px;border:1px solid var(--color-svv-line);background:color-mix(in srgb,var(--color-svv-ink) 4%,transparent);min-width:0}');
  });
});

/**
 * 🔴 Arno (25/11/2026, 23h42) — « À quoi sert le commentaire facultatif ? […] Si c'est une note qui reste en interne, il faut préciser (note interne — non
 * envoyée aux tiers). » ; « Corriger l'intitulé en "Date de validation de la restitution" ».
 */
describe('🔴 Arno (25/11/2026, 23h42) — note interne et date de validation de la restitution', () => {
  const envois: Record<string, unknown>[] = []; const gestes: Record<string, unknown>[] = [];
  const LIGNE_N = { ...LU.lignes[0], lotCle: 'W1', montantVingt: { montant: 400, origine: 'calcule' as const, depot: 2000 },
    contacts: { locataires: [{ nom: 'DUMONT Claire', email: 'a.jorel+locataire-dumont@sansvisavis.com', telephone: null, civilite: 'Mme', nomFamille: 'DUMONT', adresse: null }], proprietaires: [] } };
  beforeEach(() => {
    envois.length = 0; gestes.length = 0;
    donnees = { ...LU, restitutionDisponible: true, lignes: [LIGNE_N] };
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      const url = String(u);
      if ((init?.method ?? 'GET') === 'POST') {
        const b = JSON.parse(String(init!.body)) as Record<string, unknown>;
        if (url.includes('/gestion/envois')) { envois.push(b); return { ok: true, status: 200, json: async () => ({ ok: true, enFile: true }) } as Response; }
        gestes.push(b); return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { id: 1 } }) } as Response;
      }
      noter(url);
      if (url.includes('partenairesRestitution=1')) return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { liste: [{ adresse: 'partenaire@exemple.test', libelle: 'ADHOC' }] } }) } as Response;
      return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
  });
  const saisir = (el: HTMLInputElement | HTMLTextAreaElement, v: string) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const ouvrirFenetre = async (): Promise<Element> => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    await act(async () => { (container.querySelector('[data-vgp-restituer="5"]') as HTMLButtonElement).click(); });
    await calmer();
    return container.querySelector('[data-fenetre-restitution="5"]')!;
  };
  it('les intitulés : « Date de validation de la restitution * » ; « Note interne (facultatif) — non envoyée aux tiers » et son aide', async () => {
    const f = await ouvrirFenetre();
    expect(f.querySelector('[data-restitution-date]')!.closest('label')!.querySelector('span')?.textContent).toBe('Date de validation de la restitution *');
    expect(f.querySelector('[data-restitution-commentaire]')!.closest('label')!.querySelector('span')?.textContent).toBe('Note interne (facultatif) — non envoyée aux tiers');
    expect(f.querySelector('[data-restitution-note-aide]')?.textContent)
      .toBe('Visible uniquement dans le détail de la restitution (catégorie « Restitutions faites ») et dans l’historique du bien.');
    expect(f.textContent).not.toContain('Date de restitution');
    expect(f.textContent).not.toContain('Commentaire (facultatif)');
  });
  it('la note interne part avec la restitution (enregistrée) mais dans AUCUN mail — ni au locataire, ni au partenaire ; le mail au partenaire dit la date de validation SAISIE', async () => {
    const f = await ouvrirFenetre();
    await act(async () => { saisir(f.querySelector('[data-restitution-date]') as HTMLInputElement, '2026-11-20'); });
    await act(async () => { saisir(f.querySelector('[data-restitution-commentaire]') as HTMLTextAreaElement, 'NOTE INTERNE _TEST xyz'); });
    await act(async () => { (f.querySelector('[data-restitution-partenaire="partenaire@exemple.test"] input') as HTMLInputElement).click(); });
    await act(async () => { (f.querySelector('[data-restitution-enregistrer]') as HTMLButtonElement).click(); });
    await act(async () => { (container.querySelector('[data-confirmation-confirmer]') as HTMLButtonElement).click(); }); await calmer();
    expect(gestes[0]).toMatchObject({ action: 'restitution-20-faite', date: '2026-11-20', commentaire: 'NOTE INTERNE _TEST xyz' });
    expect(envois.map((e) => (e.vingtPourcent as { modele: string }).modele)).toEqual(['restitution_locataire', 'restitution_partenaire']);
    for (const e of envois) {
      expect(String(e.corps)).not.toContain('NOTE INTERNE _TEST xyz');
      expect(String(e.corpsHtml ?? '')).not.toContain('NOTE INTERNE _TEST xyz');
      expect(String(e.objet)).not.toContain('NOTE INTERNE _TEST xyz');
    }
    expect(String(envois[1].corps)).toContain('Date de validation : 20/11/2026');
  });
  it('les refus de la date disent « date de validation de la restitution »', async () => {
    const { verifierRestitution } = await import('../../../../lib/location/vingtPourcent');
    expect(verifierRestitution({ date: '', montantRestitue: '1' }, { dateSortie: '2026-01-01', aujourdhui: '2026-11-23' })).toMatchObject({ ok: false, motif: 'Indiquez la date de validation de la restitution.' });
    expect(verifierRestitution({ date: '2026-12-01', montantRestitue: '1' }, { dateSortie: '2026-01-01', aujourdhui: '2026-11-23' }))
      .toMatchObject({ ok: false, motif: 'La date de validation de la restitution ne peut pas être dans le futur.' });
  });
});

/**
 * 🔴🔴 Arno (25/11/2026, 23h52) — PANNE DE LA RECHERCHE : « lorsque j'efface le mot, quand j'arrive à la dernière lettre […] le système m'envoie directement
 * sur l'écran "Nouveau message" (… &vingtMail=35) ». Le n° de la ligne visée par l'adresse ne sert qu'UNE fois ; la recherche n'ouvre jamais rien seule.
 */
describe('🔴🔴 Arno (25/11/2026, 23h52) — la recherche n’ouvre jamais un module ni une ligne', () => {
  const champ = (): HTMLInputElement => container.querySelector('[data-vgp-recherche]') as HTMLInputElement;
  const taper = async (v: string): Promise<void> => {
    const el = champ();
    el.focus();
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
    await calmer();
  };
  const etat = () => ({
    modules: container.querySelectorAll('[data-stub-redaction]').length,
    lignesOuvertes: [...container.querySelectorAll('[data-vgp-ouvert="1"]')].map((x) => x.getAttribute('data-vgp-sortie')),
    categoriesOuvertes: [...container.querySelectorAll('section > details')].filter((d) => (d as HTMLDetailsElement).open).length,
  });
  const arriver = async (adresse: string): Promise<void> => {
    window.history.replaceState(null, '', adresse);
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    await calmer();
  };
  afterEach(() => { window.history.replaceState(null, '', '/'); });
  it('arrivée par l’adresse (?vingtMail=5) : la ligne s’ouvre UNE fois, puis vingtMail est retiré de l’adresse (ecran gardé)', async () => {
    await arriver('/admin/gestion?ecran=vingt_pourcent&vingtMail=5');
    expect(etat()).toMatchObject({ modules: 1, lignesOuvertes: ['5'] });
    expect(window.location.search).toBe('?ecran=vingt_pourcent');
  });
  it('frappe puis effacement LETTRE PAR LETTRE jusqu’à vide : la ligne visée qui réapparaît reste FERMÉE, aucun module, le curseur reste dans le champ ; vide → état normal', async () => {
    await arriver('/admin/gestion?ecran=vingt_pourcent&vingtMail=5');
    const mot = 'durand';
    for (let i = 1; i <= mot.length; i++) { await taper(mot.slice(0, i)); expect(document.activeElement).toBe(champ()); }
    expect(container.querySelector('[data-vgp-sortie="5"]')).toBeNull();          // DUPONT Alice masquée par la recherche
    for (let i = mot.length - 1; i >= 1; i--) {
      await taper(mot.slice(0, i));
      expect(etat().modules).toBe(0);
      expect(etat().lignesOuvertes).toEqual([]);
      expect(document.activeElement).toBe(champ());
    }
    expect(container.querySelector('[data-vgp-sortie="5"]')).not.toBeNull();      // « d » : DUPONT Alice réapparue… fermée
    await taper('');
    expect(etat()).toEqual({ modules: 0, lignesOuvertes: [], categoriesOuvertes: 0 });
    expect(document.activeElement).toBe(champ());
    expect(window.location.search).not.toContain('vingtMail');
  });
  it('la croix « × » : même retour à l’état normal (catégories fermées, aucune ligne, aucun module)', async () => {
    await arriver('/admin/gestion?ecran=vingt_pourcent&vingtMail=5');
    await taper('durand');
    await taper('d');
    await act(async () => { (container.querySelector('[data-vgp-recherche-effacer]') as HTMLButtonElement).click(); });
    await calmer();
    expect(champ().value).toBe('');
    expect(etat()).toEqual({ modules: 0, lignesOuvertes: [], categoriesOuvertes: 0 });
  });
  it('un SEUL résultat : sa catégorie s’ouvre, mais la ligne reste fermée et aucun module ne s’ouvre', async () => {
    await arriver('/admin/gestion?ecran=vingt_pourcent');
    await taper('dupont');
    expect(container.querySelectorAll('[data-vgp-sortie]')).toHaveLength(1);
    expect(etat()).toMatchObject({ modules: 0, lignesOuvertes: [], categoriesOuvertes: 1 });
  });
  it('un module ouvert À LA MAIN ne se rouvre pas tout seul après une recherche', async () => {
    await arriver('/admin/gestion?ecran=vingt_pourcent');
    await taper('dupont');
    await act(async () => { (container.querySelector('[data-vgp-sortie="5"] [data-vgp-deplier]') as HTMLButtonElement).click(); });
    await act(async () => { (container.querySelector('[data-vgp-sortie="5"] [data-vgp-envoyer-mail]') as HTMLButtonElement).click(); });
    expect(etat().modules).toBe(1);
    await taper('durand');
    await taper('d');
    expect(etat()).toMatchObject({ modules: 0, lignesOuvertes: [] });
    await taper('');
    expect(etat().modules).toBe(0);
  });
  it('la ligne visée n’existe pas (restitution faite depuis) : vingtMail est oublié, rien ne s’ouvrira plus tard', async () => {
    await arriver('/admin/gestion?ecran=vingt_pourcent&vingtMail=999');
    expect(window.location.search).toBe('?ecran=vingt_pourcent');
    expect(etat().modules).toBe(0);
  });
});

/** 🔴 (Arno, 26/11/2026) « Enregistrée par » : « Prénom NOM, le JJ/MM/AAAA à HHhMM ». */
describe('🔴 Arno (26/11/2026) — « Enregistrée par » dans « Restitutions faites »', () => {
  it('« Arnaud JOREL, le 26/11/2026 à 00h02 »', async () => {
    donnees = { ...LU, restitutionDisponible: true, faites: [{ id: 6, sortieId: 40, locataires: ['LACROIX Manon'], logement: '11 rue de l’Abreuvoir', dateSortie: '2026-03-31',
      date: '2026-11-21', montantRestitue: 243.6, montantRetenuCharges: 36.4, motifDifference: 'm', commentaire: null, par: 'Arnaud JOREL', le: '2026-11-26 00:02' }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(container.querySelector('[data-vgp-faite="6"] [data-vgp-faite-par]')?.textContent).toBe('Arnaud JOREL, le 26/11/2026 à 00h02');
  });
});

/**
 * 🔴🔴 Arno (30/11/2026, 16h39) — « je n'ai pas de touche pour envoyer un mail dans cette catégorie […] je voudrais le même système que pour les autres
 * catégories » : « Dates / copropriétés manquantes » a LE bouton « Envoyer un mail » des autres catégories, sous les coordonnées de chaque locataire, le
 * même module et les mêmes échanges (un seul code : `useMailDeLaLigne`) ; Gestion et Location ; bien sans copropriété compris ; rien d'autre ne bouge.
 */
describe('🔴🔴 Arno (30/11/2026, 16h39) — « Envoyer un mail » dans « Dates / copropriétés manquantes »', () => {
  const deplier = async (cle: string) => {
    const b = container.querySelector(`[data-vgp-manque="${cle}"]`)!;
    await act(async () => { (b.querySelector('[data-vgp-deplier]') as HTMLElement).click(); });
    await calmer();
    return b;
  };
  it('Gestion : le bouton sous les coordonnées du locataire ouvre LE module de la ligne (la même marque de sortie) ; les boutons du bloc restent', async () => {
    donnees = { ...LU, lignes: [LU.lignes[2]] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    const b = await deplier('copro-20');
    const bouton = b.querySelector('[data-vgp-concerne="6"] .vgp-coords-ligne [data-vgp-envoyer-mail="6"]') as HTMLButtonElement;
    expect([bouton.tagName, bouton.textContent, bouton.disabled]).toEqual(['BUTTON', 'Envoyer un mail', false]);
    // rien de retiré ni déplacé : « Fiche copropriété » sur le bloc, « Faire restitution » sur la ligne
    expect(b.querySelector('[data-vgp-completer="copro-20"]')?.textContent).toBe('Fiche copropriété');
    expect(b.querySelector('[data-vgp-restituer-concerne="6"]')).not.toBeNull();
    redaction.mockClear();
    await act(async () => { bouton.click(); });
    await calmer();
    expect(b.querySelector('[data-vgp-concerne="6"] [data-vgp-mail="6"]')).not.toBeNull();
    expect((redaction.mock.calls.at(-1)![0] as { brouillon: Record<string, unknown> }).brouillon).toMatchObject({ vingtPourcent: { sortieId: 6 } });
  });
  it('Gestion, bien SANS copropriété : le même bouton, le même module ; « Créer la copropriété » reste', async () => {
    donnees = { ...LU, manquantes: [SANS_COPRO_MANQ], lignes: [SANS_COPRO] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    const b = await deplier('immeuble-c');
    expect(b.querySelector('[data-vgp-completer="immeuble-c"]')?.textContent).toBe('Créer la copropriété');
    await act(async () => { (b.querySelector('[data-vgp-envoyer-mail="9"]') as HTMLButtonElement).click(); });
    await calmer();
    expect(b.querySelector('[data-vgp-mail="9"]')).not.toBeNull();
  });
  it('Location : le bouton est le lien vers la même ligne sur l’écran Gestion (module déplié), comme les autres catégories', async () => {
    donnees = { ...LU, lignes: [LU.lignes[2]] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const b = await deplier('copro-20');
    const lien = b.querySelector('[data-vgp-envoyer-mail="6"]')!;
    expect([lien.tagName, lien.getAttribute('href')]).toEqual(['A', '/admin/gestion?ecran=vingt_pourcent&vingtMail=6']);
  });
  it('Gestion sans droit d’envoi : le bouton est là, inactif, et dit pourquoi', async () => {
    donnees = { ...LU, lignes: [LU.lignes[2]] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: null }));
    const b = await deplier('copro-20');
    const bouton = b.querySelector('[data-vgp-envoyer-mail="6"]') as HTMLButtonElement;
    expect([bouton.disabled, bouton.title.includes('Envoi de mails non autorisé pour votre compte')]).toEqual([true, true]);
  });
  it('arrivée depuis la Location (?vingtMail=6) : la rubrique, le bloc et le module s’ouvrent', async () => {
    window.history.replaceState(null, '', '/admin/gestion?ecran=vingt_pourcent&vingtMail=6');
    try {
      donnees = { ...LU, lignes: [LU.lignes[2]] };
      await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
      await calmer();
      const b = container.querySelector('[data-vgp-manque="copro-20"]')!;
      expect(b.getAttribute('data-vgp-ouvert')).toBe('1');
      expect(b.querySelector('[data-vgp-mail="6"]')).not.toBeNull();
    } finally { window.history.replaceState(null, '', '/'); }
  });
});

/**
 * 🔴🔴 Arno (30/11/2026, 20h42) — « harmoniser les lignes de la catégorie "date/copropriété manquante" sur le modèle des autres catégories […] on doit aussi
 * pouvoir saisir le montant des 20 % retenu si celui-ci n'a pas été validé en amont » : le MÊME corps (`CorpsDeLaLigne`) que les autres catégories.
 */
describe('🔴🔴 Arno (30/11/2026, 20h42) — « Dates / copropriétés manquantes » sur le modèle des autres catégories', () => {
  const deplier = async (cle: string) => {
    const b = container.querySelector(`[data-vgp-manque="${cle}"]`)!;
    await act(async () => { (b.querySelector('[data-vgp-deplier]') as HTMLElement).click(); });
    await calmer();
    return b;
  };
  it('bien SANS copropriété : en-tête (pastille, « Créer la copropriété », « Faire restitution ») ; encadré en 4 colonnes, le manque en clair ; LOCATAIRE / PROPRIÉTAIRE et « Envoyer un mail » ; Échanges', async () => {
    donnees = { ...LU, manquantes: [SANS_COPRO_MANQ], lignes: [{ ...SANS_COPRO, contacts: { locataires: [{ nom: 'SANS Copro', email: 'sans@exemple.test', emails: ['sans@exemple.test'], telephone: null }],
      proprietaires: [{ nom: 'Jean DURAND', email: 'jean@exemple.test', emails: ['jean@exemple.test'], telephone: null }] } }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    const b = await deplier('immeuble-c');
    expect(b.querySelector('[data-vgp-bien-sans-copro]')?.textContent).toBe('Bien sans copropriété');
    expect([...b.querySelectorAll('.vgp-ligne-tete .vgp-ligne-boutons button')].map((x) => x.textContent)).toEqual(['Créer la copropriété', 'Faire restitution']);
    const r = b.querySelector('[data-vgp-concerne="9"]')!;
    // 🔴🔴 (Arno, 16/12/2026, 17h18) UN bandeau en haut du cadre, avec « Créer la copropriété » ; les six cases, le manque en un mot (« À renseigner »)
    expect(r.querySelector('[data-vgp-sans-copro-bandeau] span')?.textContent).toBe('Créez d’abord la copropriété pour saisir ces dates');
    expect(r.querySelector('[data-vgp-sans-copro-bandeau] button')?.textContent).toBe('Créer la copropriété');
    expect([...r.querySelectorAll('[data-vgp-case]')].map((d) => [d.querySelector('dt')?.textContent, d.querySelector('[data-vgp-case-valeur]')?.textContent]))
      .toEqual([['Date de sortie', '01/10/2026'], ['Date de clôture d’exercice', 'À renseigner'], ['Exercice concerné', 'À renseigner'], ['Dernière AGO', 'À renseigner'],
        ['Prochaine AGO', 'À renseigner'], ['Montant retenu (20 %)', '—']]);
    expect([...r.querySelectorAll('[data-vgp-coordonnees]')].map((x) => x.getAttribute('data-vgp-coordonnees'))).toEqual(['locataires', 'proprietaires']);
    expect(r.querySelector('.vgp-coords-ligne [data-vgp-envoyer-mail="9"]')).not.toBeNull();
    expect(r.querySelector('[data-vgp-echanges="0"]')).not.toBeNull();
    expect(r.querySelector('[data-vgp-alerte-texte]')).toBeNull(); // le manque est dit par l'encadré, pas en doublon
  });
  it('🔴 la saisie des 20 % (montant non enregistré en amont) : le même champ, la même route ; puis « Faire restitution » reprend le montant', async () => {
    const posts: Record<string, unknown>[] = [];
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'POST') {
        posts.push(JSON.parse(String(init!.body)));
        // le serveur enregistre : la relecture rend la ligne avec son montant
        donnees = { ...donnees, lignes: donnees.lignes.map((x) => (x.sortieId === 6 ? { ...x, montantVingt: { montant: 412.5, origine: 'saisi' as const, depot: null } } : x)) };
        return { status: 200, json: async () => ({ etat: 'ok', data: {} }) } as Response;
      }
      noter(u);
      return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
    donnees = { ...LU, restitutionDisponible: true, lignes: [{ ...LU.lignes[2], montantVingt: null }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const b = await deplier('copro-20');
    const dd = b.querySelector('[data-vgp-concerne="6"] [data-vgp-montant-vingt]')!;
    expect(dd.querySelector('[data-vgp-case-valeur]')?.textContent).toBe('À renseigner');
    // 🔴🔴 (Arno, 16/12/2026, 17h18) la saisie est repliée derrière « Saisir »
    await act(async () => { (dd.querySelector('[data-vgp-case-ouvrir="montant"]') as HTMLElement).click(); });
    const champ = dd.querySelector('input[data-vgp-montant-champ]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(champ, '412,50');
      champ.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { (dd.querySelector('[data-vgp-case-enregistrer="montant"]') as HTMLElement).click(); });
    await calmer();
    expect(posts).toEqual([{ action: 'montant-20-saisi', sortieId: 6, montant: '412,50' }]);
    const b2 = container.querySelector('[data-vgp-manque="copro-20"]')!;
    if (b2.getAttribute('data-vgp-ouvert') !== '1') await deplier('copro-20');
    const apres = container.querySelector('[data-vgp-concerne="6"] [data-vgp-montant-vingt]')!;
    expect([apres.querySelector('[data-vgp-case-valeur]')?.textContent, apres.querySelector('[data-vgp-montant-origine]')?.textContent]).toEqual(['412,50 €', 'saisi à la main']);
    expect(apres.querySelector('[data-retour-enregistre]')?.textContent).toBe('✓ Enregistré'); // la case refermée le dit, discrètement
    await act(async () => { (container.querySelector('[data-vgp-restituer-concerne="6"]') as HTMLElement).click(); });
    expect(document.querySelector('[data-fenetre-montant-vingt]')?.textContent).toBe('20 % retenus à la sortie : 412,50 € (saisi à la main)');
  });
  it('non-régression : chaque autre catégorie garde tous ses boutons (« Fiche copropriété », « Faire restitution », « Envoyer un mail ») et son encadré', async () => {
    donnees = { ...LU, lignes: [LU.lignes[0], LU.lignes[1], RETARD] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE_E } }));
    for (const id of [5, 7, 8]) {
      const l = container.querySelector(`[data-vgp-sortie="${id}"]`)!;
      expect([...l.querySelectorAll('.vgp-ligne-boutons button')].map((x) => x.textContent)).toEqual(['Fiche copropriété', 'Faire restitution']);
      expect(l.querySelector('[data-vgp-detail] [data-vgp-envoyer-mail]')?.textContent).toBe('Envoyer un mail');
      expect([...l.querySelectorAll('[data-vgp-encadre-sortie] dt')].map((x) => x.textContent)).toEqual(CADRE_17_18);
    }
  });
});

/** 🔴🔴 (Arno, 14/12/2026, décision (A) ②) « capsule « Décompte reçu — prêt à restituer » (pas de catégorie à part), avec le lien du document, repris dans
 *  « Faire restitution » ». */
describe('🔴🔴 (Arno, 14/12/2026) le décompte de charges reçu et validé, sur la ligne et dans « Faire restitution »', () => {
  const ligneD = (sortieId: number, decompte: DecompteRecu | null) => ({
    sortieId, lotId: sortieId, locataires: [`LOC ${sortieId}`], logement: `${sortieId} rue _TEST`, dateSortie: '2026-01-15', valideLe: '2026-01-20',
    copropriete: { id: 50, libelle: 'Copro OK', aRattacher: false }, arrete: { jour: 31, mois: 12 }, cleCopro: 'copro-50',
    suivi: { etat: 'ok' as const, exercice: '2025-12-31', ago: { date: '2026-11-10', statut: 'officielle' as const }, incertaine: false, limite: '2026-12-10', alerte: 'a_venir' as const,
      joursRestants: 16 }, decompte });
  const DECOMPTE = { demandeId: 305, lotId: 21, exercice: 2025, ago: '2026-06-12', valideLe: '2026-12-14T10:00:00',
    document: { id: 2, nom: '_TEST décompte 2025.pdf', lien: 'https://drive.google.com/file/d/_TEST/view' } };
  it('la capsule et le lien sur la ligne, qui reste dans SA catégorie ; une ligne sans décompte : rien ; repris dans la fenêtre « Faire restitution »', async () => {
    donnees = { ...LU, restitutionDisponible: true, lignes: [...LU.lignes, ligneD(21, DECOMPTE), ligneD(22, null)] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const l = container.querySelector('[data-vgp-sortie="21"]')!;
    expect(l.closest('[data-vgp-categorie]')?.getAttribute('data-vgp-categorie')).toBe('ag_passee');
    expect(l.querySelector('.vgp-decompte-capsule')?.textContent).toBe('Décompte reçu — prêt à restituer');
    expect(l.querySelector('[data-vgp-decompte]')?.getAttribute('title')).toBe('Décompte de charges : exercice 2025, AGO du 12/06/2026');
    const a = l.querySelector('[data-vgp-decompte-document]') as HTMLAnchorElement;
    expect([a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel'), a.textContent]).toEqual(['https://drive.google.com/file/d/_TEST/view', '_blank', 'noopener noreferrer', 'Voir le décompte']);
    expect(container.querySelector('[data-vgp-sortie="22"] [data-vgp-decompte]')).toBeNull();
    await act(async () => { (l.querySelector('[data-vgp-restituer]') as HTMLElement).click(); });
    await calmer();
    const f = container.querySelector('[data-fenetre-restitution="21"] [data-restitution-decompte="305"]')!;
    expect(f.querySelector('[data-vgp-decompte-texte]')?.textContent).toBe('Décompte de charges : exercice 2025, AGO du 12/06/2026');
    expect(f.querySelector('[data-vgp-decompte-document]')?.getAttribute('href')).toBe('https://drive.google.com/file/d/_TEST/view');
  });
});

/**
 * 🔴🔴 Arno (16/12/2026, 15h48) — POINTS 1-2 : « en dessous on doit pouvoir saisir ou modifier cette date, qui vient directement instruire la fiche
 * copropriété » — la clôture, la dernière et la prochaine AGO dans le cadre de la ligne (Gestion = Location : le même composant), chacune avec sa valeur,
 * son champ et « Enregistrer » ; le geste part vers la COPROPRIÉTÉ de la ligne, puis l'écran se relit. Route simulée : rien n'est écrit.
 */
describe('🔴🔴 Arno (16/12/2026, 15h48) — les trois dates de la copropriété, affichées et saisissables dans le cadre', () => {
  const posts: Record<string, unknown>[] = [];
  let reponse: Record<string, unknown> = { etat: 'ok' };
  const saisir = async (el: Element, v: string) => {
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  beforeEach(() => {
    posts.length = 0; reponse = { etat: 'ok', data: {} };
    donnees = { ...LU, lignes: [{ ...LU.lignes[0], derniereAgo: '2026-05-12', prochaineAgo: null }] };
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'POST') {
        const corps = JSON.parse(String(init!.body)) as Record<string, unknown>;
        posts.push(corps);
        // le serveur écrit sur la copropriété : la relecture rend la ligne avec sa prochaine AGO
        if (reponse.etat === 'ok' && corps.champ === 'prochaine') donnees = { ...donnees, lignes: donnees.lignes.map((x) => ({ ...x, prochaineAgo: String(corps.valeur) })) };
        return { status: 200, json: async () => reponse } as Response;
      }
      noter(u);
      return { status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
  });
  const cadre = () => container.querySelector('[data-vgp-sortie="5"] [data-vgp-encadre-sortie]')!;
  const valeur = (champ: string) => cadre().querySelector(`[data-vgp-date-valeur="${champ}"]`)?.textContent;
  const champ = (c: string) => cadre().querySelector(`[data-vgp-date-champ="${c}"]`) as HTMLInputElement;
  const bouton = (c: string) => cadre().querySelector(`[data-vgp-case-enregistrer="${c}"]`) as HTMLButtonElement;
  /** 🔴 (Arno, 16/12/2026, 17h18) la saisie est REPLIÉE : « Saisir » / « Modifier » l'ouvre */
  const ouvrirCase = async (c: string, r: Element = cadre()) => { await act(async () => { (r.querySelector(`[data-vgp-case-ouvrir="${c}"]`) as HTMLButtonElement).click(); }); await calmer(); };

  it('chaque date : sa valeur, puis UNE action repliée (« Modifier » / « Saisir ») ; ouverte : le champ (focus), « Enregistrer » et « Annuler » ; UN seul champ ouvert à la fois', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect([valeur('cloture'), valeur('derniere'), valeur('prochaine')]).toEqual(['31/12', '12/05/2026', 'À renseigner']);
    expect(cadre().querySelectorAll('input')).toHaveLength(0); // 🔴 (17h18) tout est replié
    expect(['cloture', 'derniere', 'prochaine'].map((c) => cadre().querySelector(`[data-vgp-case-ouvrir="${c}"]`)?.textContent)).toEqual(['Modifier', 'Modifier', 'Saisir']);
    await ouvrirCase('cloture');
    // l'exemple commence par « ex. » (règle de la tuile Location) ; le format est dit à l'intitulé accessible
    expect([champ('cloture').type, champ('cloture').value, champ('cloture').placeholder, champ('cloture').getAttribute('aria-label')])
      .toEqual(['text', '31/12', 'ex. 31/12', 'Date de clôture d’exercice (jj/mm)']);
    expect(document.activeElement).toBe(champ('cloture'));
    expect([bouton('cloture').textContent, bouton('cloture').disabled]).toEqual(['Enregistrer', true]); // inactif tant que rien n'a changé
    expect(cadre().querySelector('[data-vgp-case-annuler="cloture"]')?.textContent).toBe('Annuler');
    expect(cadre().querySelector('[data-vgp-case-ouvrir="cloture"]')).toBeNull(); // l'action est remplacée par la saisie, sur la même ligne
    // un seul champ ouvert à la fois : ouvrir la dernière AGO referme la clôture
    await ouvrirCase('derniere');
    expect(champ('cloture')).toBeNull();
    expect([champ('derniere').type, champ('derniere').value]).toEqual(['date', '2026-05-12']);
    await ouvrirCase('prochaine');
    expect(champ('derniere')).toBeNull();
    expect([champ('prochaine').type, champ('prochaine').value]).toEqual(['date', '']);
  });
  it('saisir la prochaine AGO : le geste `vingt-date` part vers la COPROPRIÉTÉ de la ligne (jamais la ligne), puis l’écran se relit et l’affiche', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis' }));
    const avant = lectures.length;
    await ouvrirCase('prochaine');
    await saisir(champ('prochaine'), '2027-05-11');
    expect(bouton('prochaine').disabled).toBe(false);
    await act(async () => { bouton('prochaine').click(); }); await calmer();
    expect(posts).toEqual([{ action: 'vingt-date', coproprieteId: 10, champ: 'prochaine', valeur: '2027-05-11' }]);
    expect(lectures.length).toBeGreaterThan(avant);
    // 🔴 (Arno, 16/12/2026, 17h18) la case se referme sur la nouvelle valeur, « ✓ Enregistré » discret ; « Modifier » désormais
    expect(valeur('prochaine')).toBe('11/05/2027');
    expect(champ('prochaine')).toBeNull();
    expect(cadre().querySelector('[data-vgp-case="prochaine"] [data-retour-enregistre]')?.textContent).toBe('✓ Enregistré');
    expect(cadre().querySelector('[data-vgp-case-ouvrir="prochaine"]')?.textContent).toBe('Modifier');
  });
  it('la clôture « 30/06 » (première saisie) part telle quelle ; un refus du serveur est dit sous le champ, la saisie reste', async () => {
    donnees = { ...donnees, lignes: donnees.lignes.map((x) => ({ ...x, arrete: null })) };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    reponse = { etat: 'refus', motif: 'Date de clôture illisible : le jour et le mois, par exemple 31/12.' };
    await ouvrirCase('cloture');
    await saisir(champ('cloture'), '30/06');
    await act(async () => { bouton('cloture').click(); }); await calmer();
    expect(posts).toEqual([{ action: 'vingt-date', coproprieteId: 10, champ: 'cloture', valeur: '30/06' }]);
    expect(cadre().querySelector('[data-vgp-date-refus="cloture"]')?.textContent).toBe('Date de clôture illisible : le jour et le mois, par exemple 31/12.');
    expect(champ('cloture').value).toBe('30/06'); // la saisie reste ouverte
  });

  /**
   * 🔴🔴 Arno (16/12/2026, 15h48) — POINTS 4-5-6 : « Si une date déjà saisie est modifiée, il faut afficher une modale expliquant que modifier une date ici
   * la modifiera aussi pour l'ensemble des biens de la copropriété gérés, demander une nouvelle validation, ou permettre de revenir en arrière. »
   */
  const fenetre = () => document.querySelector('[data-vgp-date-fenetre]');
  it('🔴 point 4 : modifier une date DÉJÀ enregistrée ouvre la fenêtre — la copropriété, ses N biens gérés ; « Revenir » a le focus et garde la saisie ; « Valider » confirme', async () => {
    donnees = { ...donnees, lignes: donnees.lignes.map((x) => ({ ...x, biensGeres: 4, copropriete: { ...x.copropriete!, nom: 'Résidence Les Acacias' } })) };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await ouvrirCase('derniere');
    await saisir(champ('derniere'), '2026-05-19');
    await act(async () => { bouton('derniere').click(); }); await calmer();
    expect(posts).toEqual([]); // rien ne part avant la confirmation
    const f = fenetre()!;
    expect(f.getAttribute('data-vgp-date-fenetre')).toBe('derniere');
    expect(f.querySelector('[role="alertdialog"]')?.getAttribute('aria-modal')).toBe('true');
    expect(f.querySelector('[data-vgp-date-fenetre-texte]')?.textContent)
      .toBe('Cette date est celle de la copropriété « Résidence Les Acacias » : la modifier ici la modifie aussi pour ses 4 biens gérés.');
    expect(f.querySelector('[data-vgp-date-fenetre-recap]')?.textContent).toBe('Dernière AGO : 12/05/2026 → 19/05/2026');
    expect(document.activeElement).toBe(f.querySelector('[data-vgp-date-revenir]'));
    expect([...f.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Revenir', 'Valider']);
    // « Revenir » : la fenêtre se ferme, RIEN ne part, la saisie reste
    await act(async () => { (f.querySelector('[data-vgp-date-revenir]') as HTMLButtonElement).click(); }); await calmer();
    expect(fenetre()).toBeNull();
    expect(posts).toEqual([]);
    expect(champ('derniere').value).toBe('2026-05-19');
    // « Valider » : la date part, CONFIRMÉE
    await act(async () => { bouton('derniere').click(); }); await calmer();
    await act(async () => { (fenetre()!.querySelector('[data-vgp-date-valider]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ action: 'vingt-date', coproprieteId: 10, champ: 'derniere', valeur: '2026-05-19', confirme: true }]);
    expect(fenetre()).toBeNull();
    expect(champ('derniere')).toBeNull(); // enregistrée : la case se referme
  });
  it('point 4 : une première saisie (date vide) part SANS fenêtre ; Échap ferme la fenêtre comme « Revenir » ; un seul bien : « pour son bien géré »', async () => {
    donnees = { ...donnees, lignes: donnees.lignes.map((x) => ({ ...x, biensGeres: 1 })) };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await ouvrirCase('prochaine');
    await saisir(champ('prochaine'), '2027-05-11');
    await act(async () => { bouton('prochaine').click(); }); await calmer();
    expect(fenetre()).toBeNull();
    expect(posts).toEqual([{ action: 'vingt-date', coproprieteId: 10, champ: 'prochaine', valeur: '2027-05-11' }]);
    await ouvrirCase('cloture');
    await saisir(champ('cloture'), '30/06');
    await act(async () => { bouton('cloture').click(); }); await calmer();
    expect(fenetre()?.querySelector('[data-vgp-date-fenetre-texte]')?.textContent).toBe('Cette date est celle de la copropriété « Copro A » : la modifier ici la modifie aussi pour son bien géré.');
    expect(fenetre()?.querySelector('[data-vgp-date-fenetre-recap]')?.textContent).toBe('Date de clôture d’exercice : 31/12 → 30/06');
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); }); await calmer();
    expect(fenetre()).toBeNull();
    expect(posts).toHaveLength(1);
    expect(champ('cloture').value).toBe('30/06');
  });
  it('🔴 bien SANS copropriété (Arno, 17h18) : UN bandeau en haut du cadre et « Créer la copropriété » ; ② ④ ⑤ leur valeur sans bouton ; le montant ⑥ reste saisissable', async () => {
    donnees = { ...LU, manquantes: [SANS_COPRO_MANQ], lignes: [{ ...SANS_COPRO, montantVingt: null }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/gestion/preavis' }));
    const b = container.querySelector('[data-vgp-manque="immeuble-c"]')!;
    await act(async () => { (b.querySelector('[data-vgp-deplier]') as HTMLElement).click(); }); await calmer();
    expect([...b.querySelectorAll('.vgp-ligne-tete .vgp-ligne-boutons button')].map((x) => x.textContent)).toContain('Créer la copropriété'); // celui de la ligne reste
    const r = b.querySelector('[data-vgp-concerne="9"] [data-vgp-encadre-sortie]')!;
    expect(r.querySelectorAll('[data-vgp-sans-copro-bandeau]')).toHaveLength(1);
    expect(r.querySelector('[data-vgp-sans-copro-bandeau] span')?.textContent).toBe('Créez d’abord la copropriété pour saisir ces dates');
    for (const c of ['cloture', 'derniere', 'prochaine']) {
      expect(valeurCase(r, c)).toBe('À renseigner');
      expect(r.querySelector(`[data-vgp-case="${c}"] button`)).toBeNull(); // sans bouton
    }
    expect(r.querySelector('[data-vgp-case-ouvrir="montant"]')?.textContent).toBe('Saisir');
    // le bouton du bandeau : le même geste que « Créer la copropriété » de la ligne (la fiche Copropriété s'ouvre, rien n'est créé d'office)
    fiche.mockClear();
    await act(async () => { (r.querySelector('[data-vgp-creer-copro-bandeau]') as HTMLButtonElement).click(); }); await calmer();
    expect(fiche).toHaveBeenCalledWith(expect.objectContaining({ immeuble: 'c' })); // la fiche s'ouvre par l'immeuble de la ligne, comme depuis la ligne
    expect(posts).toEqual([]);
  });
  it('🔴 point 6 : enregistrée, la date range la ligne dans sa NOUVELLE catégorie, sans recharger la page ; les compteurs suivent', async () => {
    // la ligne 6 (Copro B) n'a aucune AGO : « Dates / copropriétés manquantes » ; sa dernière AGO saisie, le serveur la range « AGO > 1 mois »
    donnees = { ...LU, lignes: [LU.lignes[2]] };
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'POST') {
        posts.push(JSON.parse(String(init!.body)) as Record<string, unknown>);
        donnees = { ...donnees, manquantes: [], lignes: [{ ...LU.lignes[2], arrete: { jour: 31, mois: 12 }, derniereAgo: '2026-05-12',
          suivi: { etat: 'ok', exercice: '2026-12-31', ago: { date: '2027-05-11', statut: 'projetee' }, incertaine: false, limite: '2027-06-11', alerte: 'a_venir', joursRestants: 200 } }] };
        return { status: 200, json: async () => ({ etat: 'ok', data: {} }) } as Response;
      }
      noter(u);
      return { status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const compteur = (cat: string) => container.querySelector(`[data-vgp-categorie="${cat}"] > details > summary [data-vgp-compteur]`)?.textContent ?? null;
    expect(container.querySelector('[data-vgp-categorie="manquantes"] [data-vgp-concerne="6"]')).not.toBeNull();
    expect(compteur('en_attente')).toBe('0');
    const f = container.querySelector('[data-vgp-concerne="6"] [data-vgp-encadre-sortie]')!;
    await ouvrirCase('derniere', f);
    await saisir(f.querySelector('[data-vgp-date-champ="derniere"]')!, '2026-05-12');
    await act(async () => { (f.querySelector('[data-vgp-case-enregistrer="derniere"]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ action: 'vingt-date', coproprieteId: 20, champ: 'derniere', valeur: '2026-05-12' }]);
    expect(container.querySelector('[data-vgp-categorie="manquantes"] [data-vgp-concerne="6"]')).toBeNull();
    const ici = container.querySelector('[data-vgp-categorie="en_attente"] [data-vgp-sortie="6"]')!;
    expect(ici).not.toBeNull();
    expect(compteur('en_attente')).toBe('2'); // les deux colocataires de la ligne
    // la case renaît dans sa nouvelle catégorie et dit encore « ✓ Enregistré »
    expect(ici.querySelector('[data-vgp-case="derniere"] [data-retour-enregistre]')?.textContent).toBe('✓ Enregistré');
  });

  /** 🔴🔴 Arno (16/12/2026, 17h18) — « Échap = Annuler » ; « Valeur manquante : « À renseigner » en orange » ; l'ordre des six cases, en Gestion comme en Location. */
  it('« Annuler » et Échap referment la saisie : rien ne part, la valeur reste, la saisie abandonnée est oubliée', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await ouvrirCase('derniere');
    await saisir(champ('derniere'), '2026-05-30');
    await act(async () => { (cadre().querySelector('[data-vgp-case-annuler="derniere"]') as HTMLButtonElement).click(); }); await calmer();
    expect(champ('derniere')).toBeNull();
    expect(valeur('derniere')).toBe('12/05/2026');
    await ouvrirCase('derniere');
    expect(champ('derniere').value).toBe('2026-05-12'); // la saisie abandonnée est oubliée
    await saisir(champ('derniere'), '2026-05-30');
    await act(async () => { champ('derniere').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }); await calmer();
    expect(champ('derniere')).toBeNull();
    expect(valeur('derniere')).toBe('12/05/2026');
    expect(posts).toEqual([]);
  });
  it('les valeurs manquantes : « À renseigner » en orange (un mot, jamais un long texte) ; l’exercice sans clôture dit « date de clôture manquante »', async () => {
    donnees = { ...LU, lignes: [{ ...LU.lignes[2], montantVingt: null }] };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    const r = container.querySelector('[data-vgp-concerne="6"] [data-vgp-encadre-sortie]')!;
    for (const c of ['cloture', 'exercice', 'derniere', 'prochaine', 'montant']) {
      expect(valeurCase(r, c)).toBe('À renseigner');
      expect(r.querySelector(`[data-vgp-case="${c}"] [data-vgp-case-valeur]`)?.classList.contains('vgp-a-renseigner')).toBe(true);
    }
    expect(r.querySelector('[data-vgp-case="exercice"] [data-vgp-note-cloture]')?.textContent).toBe('date de clôture manquante');
    expect(r.querySelector('[data-vgp-case="sortie"] [data-vgp-case-valeur]')?.classList.contains('vgp-a-renseigner')).toBe(false);
  });
  it('🔴 l’ordre des six cases, le même en Gestion et en Location ; chaque case : titre, valeur, au plus UNE action ; ① et ③ en lecture seule', async () => {
    for (const api of ['/api/admin/location', '/api/admin/gestion/preavis']) {
      await rendre(createElement(EcranVingtPourcent, { api }));
      expect([...cadre().querySelectorAll('[data-vgp-case] > dt')].map((x) => x.textContent)).toEqual(CADRE_17_18);
      expect([...cadre().querySelectorAll('[data-vgp-case]')].map((x) => x.getAttribute('data-vgp-case'))).toEqual(['sortie', 'cloture', 'exercice', 'derniere', 'prochaine', 'montant']);
      for (const cas of cadre().querySelectorAll('[data-vgp-case]')) {
        expect(cas.querySelectorAll(':scope > dt')).toHaveLength(1);
        expect(cas.querySelectorAll('[data-vgp-case-valeur]')).toHaveLength(1);
        expect(cas.querySelectorAll('.vgp-cellule-action').length).toBeLessThanOrEqual(1);
      }
      expect(cadre().querySelector('[data-vgp-case="sortie"] .vgp-cellule-action')).toBeNull();
      expect(cadre().querySelector('[data-vgp-case="exercice"] .vgp-cellule-action')).toBeNull();
      await act(async () => { root.render(createElement('div')); });
    }
  });
  it('🔴 aucun nom de classe partagé avec la fenêtre « Faire restitution » (même balise <style>) : ses cases à cocher `.vgp-case` gardent leur allure', async () => {
    // constaté à l'écran le 16/12/2026 : les cellules du cadre s'appelaient d'abord `.vgp-case`, le nom des cases à cocher de la fenêtre — chacune prenait le
    // style de l'autre (cellules rétrécies, cases à cocher encadrées). Les cellules s'appellent `.vgp-cellule`.
    const { CSS_FENETRE_RESTITUTION } = await import('./FenetreRestitutionVingt');
    const classes = (css: string) => new Set([...css.matchAll(/\.([a-z][a-z0-9-]*)\s*\{/g)].map((m) => m[1]));
    const communes = [...classes(CSS_VINGT_POURCENT)].filter((x) => classes(CSS_FENETRE_RESTITUTION).has(x));
    expect(communes).toEqual([]);
    expect(classes(CSS_FENETRE_RESTITUTION).has('vgp-case')).toBe(true);
    expect(CSS_VINGT_POURCENT).toContain('.vgp-cellule{display:flex;flex-direction:column;');
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    expect(cadre().querySelectorAll('.vgp-cellule')).toHaveLength(6);
    expect(container.querySelectorAll('[data-vgp-encadre-sortie] .vgp-case')).toHaveLength(0);
  });
});

/**
 * 🔴🔴 Arno (16/12/2026, 17h18) — RÉPONSE 3 : « Remplacer la fenêtre « ✓ Modification enregistrée » qui suit chaque date ET le montant des 20 % (côté Location) par
 * le retour discret « ✓ Enregistré » (non bloquant, disparaît seul, annoncé aux lecteurs d'écran), comme dans les Compléments. »
 */
describe('🔴🔴 réponse 3 — après une date ou le montant : « ✓ Enregistré » discret, plus de fenêtre « Modification enregistrée »', () => {
  const envois: { url: string; init: RequestInit }[] = [];
  let reponse: Record<string, unknown> = { etat: 'ok', data: {} };
  const saisir = async (el: Element, v: string) => {
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  beforeEach(() => {
    envois.length = 0; reponse = { etat: 'ok', data: {} };
    donnees = { ...LU, lignes: [{ ...LU.lignes[0], derniereAgo: '2026-05-12', prochaineAgo: null, montantVingt: null }] };
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'POST') { envois.push({ url: String(u), init: init! }); return { status: 200, json: async () => reponse } as Response; }
      noter(u);
      return { status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
    }) as unknown as typeof fetch;
  });
  const cadre = () => container.querySelector('[data-vgp-sortie="5"] [data-vgp-encadre-sortie]')!;
  const ouvrirCase = async (c: string) => { await act(async () => { (cadre().querySelector(`[data-vgp-case-ouvrir="${c}"]`) as HTMLButtonElement).click(); }); await calmer(); };
  const enregistrer = async (c: string) => { await act(async () => { (cadre().querySelector(`[data-vgp-case-enregistrer="${c}"]`) as HTMLButtonElement).click(); }); await calmer(); };
  const annonce = () => container.querySelector('[data-annonce-enregistre]');
  /** ce que l'hôte des confirmations (monté sur toute la Location) ferait de cette requête : `null` = AUCUNE fenêtre */
  const hote = (e: { url: string; init: RequestInit }, enTetes: Headers | null = new Headers(e.init.headers)) => requeteAConfirmer(e.url, 'POST', e.init.body, enTetes);

  it('🔴 une date : la requête dit « je confirme moi-même » — AUCUNE fenêtre de l’hôte ; la case dit « ✓ Enregistré », la zone d’annonce (toujours là) le dit aux lecteurs d’écran', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    // la zone d'annonce est là AVANT tout enregistrement (une zone qui apparaît avec son texte n'est pas toujours lue)
    expect([annonce()?.getAttribute('role'), annonce()?.getAttribute('aria-live'), annonce()?.textContent]).toEqual(['status', 'polite', '']);
    await ouvrirCase('prochaine');
    await saisir(cadre().querySelector('[data-vgp-date-champ="prochaine"]')!, '2027-05-11');
    await enregistrer('prochaine');
    expect(envois).toHaveLength(1);
    expect(envois[0].url).toBe('/api/admin/location');
    expect(new Headers(envois[0].init.headers).get(ENTETE_CONFIRMATION)).toBe('propre');
    expect(hote(envois[0])).toBeNull();
    // la contre-épreuve : la même requête SANS l'en-tête ouvrait la fenêtre « Modification enregistrée »
    expect(hote(envois[0], null)).not.toBeNull();
    expect(cadre().querySelector('[data-vgp-case="prochaine"] [data-retour-enregistre]')?.textContent).toBe('✓ Enregistré');
    expect(cadre().querySelector('[data-vgp-case="prochaine"] [data-retour-enregistre]')?.getAttribute('aria-hidden')).toBe('true'); // l'annonce le dit déjà
    expect(annonce()?.textContent).toBe('Prochaine AGO enregistrée');
    expect(container.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull(); // rien de bloquant
  });
  it('🔴 une date déjà enregistrée : la fenêtre de confirmation d’Arno reste (« Valider ») ; la requête confirmée dit aussi « je confirme moi-même »', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await ouvrirCase('derniere');
    await saisir(cadre().querySelector('[data-vgp-date-champ="derniere"]')!, '2026-05-19');
    await enregistrer('derniere');
    expect(envois).toHaveLength(0);
    await act(async () => { (document.querySelector('[data-vgp-date-valider]') as HTMLButtonElement).click(); }); await calmer();
    expect(envois).toHaveLength(1);
    expect(JSON.parse(String(envois[0].init.body))).toMatchObject({ action: 'vingt-date', champ: 'derniere', confirme: true });
    expect(hote(envois[0])).toBeNull();
    expect(annonce()?.textContent).toBe('Dernière AGO enregistrée');
  });
  it('🔴 le montant des 20 % : même chose — aucune fenêtre de l’hôte, « ✓ Enregistré » sur la case, « Montant des 20 % enregistré » annoncé', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await ouvrirCase('montant');
    await saisir(cadre().querySelector('[data-vgp-montant-champ]')!, '400,00');
    await enregistrer('montant');
    expect(envois).toHaveLength(1);
    expect(JSON.parse(String(envois[0].init.body))).toEqual({ action: 'montant-20-saisi', sortieId: 5, montant: '400,00' });
    expect(hote(envois[0])).toBeNull();
    expect(hote(envois[0], null)).not.toBeNull();
    expect(cadre().querySelector('[data-vgp-case="montant"] [data-retour-enregistre]')?.textContent).toBe('✓ Enregistré');
    expect(annonce()?.textContent).toBe('Montant des 20 % enregistré');
    // la relecture rend encore « aucun montant » : la case montre DÉJÀ le montant enregistré, « saisi à la main »
    expect(valeurCase(cadre(), 'montant')).toBe('400,00 €');
    expect(cadre().querySelector('[data-vgp-montant-origine]')?.getAttribute('data-vgp-montant-origine')).toBe('saisi');
  });
  it('🔴 la case montre TOUT DE SUITE la valeur enregistrée ; une relecture LENTE n’efface pas « ✓ Enregistré » avant (il reprend ses 4 s quand elle arrive)', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await ouvrirCase('prochaine');
    await saisir(cadre().querySelector('[data-vgp-date-champ="prochaine"]')!, '2027-05-11');
    const badge = () => cadre().querySelector('[data-vgp-case="prochaine"] [data-retour-enregistre]');
    vi.useFakeTimers();
    try {
      // la relecture qui suit l'enregistrement met 3 s à venir (constaté sur le serveur de recette), puis rend la nouvelle date
      let enregistre = false;
      global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
        if ((init?.method ?? 'GET') === 'POST') { enregistre = true; envois.push({ url: String(u), init: init! }); return { status: 200, json: async () => ({ etat: 'ok', data: {} }) } as Response; }
        noter(u);
        if (enregistre) {
          await new Promise((r) => setTimeout(r, 3000));
          donnees = { ...donnees, lignes: donnees.lignes.map((x) => ({ ...x, prochaineAgo: '2027-05-11' })) };
        }
        return { status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as Response;
      }) as unknown as typeof fetch;
      await enregistrer('prochaine');
      expect(valeurCase(cadre(), 'prochaine')).toBe('11/05/2027'); // tout de suite, la relecture n'est pas là
      expect(badge()?.textContent).toBe('✓ Enregistré');
      await act(async () => { vi.advanceTimersByTime(3000); }); await calmer(); // la relecture arrive
      expect(valeurCase(cadre(), 'prochaine')).toBe('11/05/2027');
      await act(async () => { vi.advanceTimersByTime(3999); });
      expect(badge()).not.toBeNull(); // 4 s après la NOUVELLE valeur relue, pas après l'enregistrement
      await act(async () => { vi.advanceTimersByTime(1); });
      expect(badge()).toBeNull();
      expect(annonce()?.textContent).toBe('Prochaine AGO enregistrée'); // une seule annonce (le même texte n'est pas relu)
    } finally { vi.useRealTimers(); }
  });
  it('🔴 un échec n’est jamais tu : l’hôte ne l’affiche plus, l’ÉCRAN le dit sous le champ (role="alert") ; rien n’est annoncé comme enregistré', async () => {
    reponse = { etat: 'refus', motif: 'Enregistrement impossible.' };
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await ouvrirCase('prochaine');
    await saisir(cadre().querySelector('[data-vgp-date-champ="prochaine"]')!, '2027-05-11');
    await enregistrer('prochaine');
    expect(hote(envois[0])).toBeNull();
    const refus = cadre().querySelector('[data-vgp-date-refus="prochaine"]');
    expect([refus?.textContent, refus?.getAttribute('role')]).toEqual(['Enregistrement impossible.', 'alert']);
    expect(cadre().querySelector('[data-vgp-date-champ="prochaine"]')).not.toBeNull(); // la saisie reste ouverte, rien n'est perdu
    expect(cadre().querySelector('[data-retour-enregistre]')).toBeNull();
    expect(annonce()?.textContent).toBe('');
  });
  it('« ✓ Enregistré » disparaît seul (non bloquant) : rien à fermer', async () => {
    await rendre(createElement(EcranVingtPourcent, { api: '/api/admin/location' }));
    await ouvrirCase('prochaine');
    await saisir(cadre().querySelector('[data-vgp-date-champ="prochaine"]')!, '2027-05-11');
    vi.useFakeTimers();
    try {
      await enregistrer('prochaine');
      expect(cadre().querySelector('[data-retour-enregistre]')).not.toBeNull();
      await act(async () => { vi.advanceTimersByTime(3999); });
      expect(cadre().querySelector('[data-retour-enregistre]')).not.toBeNull();
      await act(async () => { vi.advanceTimersByTime(1); });
      expect(cadre().querySelector('[data-retour-enregistre]')).toBeNull();
    } finally { vi.useRealTimers(); }
  });
});
