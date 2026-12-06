// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MesCompteurs } from './MesCompteurs';
import { lireTauxDuCollegue, MOT_TAUX_COMMISSION, repartitionDeDepart, URL_MANDAT, URL_REFERENCES, URL_TAUX, URL_VENTE } from './NouveauCompromis';
import { manquesCreateur } from '../../../../lib/mon-espace/compromisCommun';
import { FormulaireDossier, etatRepartitionDe } from '../transaction/FormulaireDossier';
import { avecTaux, BlocRepartition, changerNegociateur, motifTauxCote, tauxADemander, type EtatRepartition, type TauxLu } from '../transaction/Repartition';

/**
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — DÉCISION 4 : LE TAUX DE COMMISSION D'UN COLLÈGUE ══════════════════════════════════════════════════
 * « On garde le pré-remplissage, à l'identique à l'écran. Mais le serveur n'envoie plus la liste des taux de tous les collègues à l'ouverture de
 * la page : il renvoie seulement le taux du collègue choisi, au moment du choix, et uniquement si l'utilisateur connecté a le droit de créer ce
 * compromis. Même délai perçu, même champ, même comportement d'« Enregistrer ». »
 *
 * Le VRAI écran (« Mon espace » › « + Nouveau compromis »), routes simulées : rien n'est écrit, aucun mail. Données fictives ; des taux que rien
 * d'autre à l'écran ne peut produire (61,5 — 37,25 — 18,75 — 22,5), pour chercher sans ambiguïté s'ils sont dans la page.
 *   · ÉCRAN IDENTIQUE : le même parcours joué avec le serveur d'AVANT (tous les taux dans la page) et celui d'APRÈS (le taux demandé au
 *     choix) donne, à chaque étape, le même HTML, et le même dossier envoyé ;
 *   · ACCÈS BLOQUÉ : aucun taux d'un autre collègue dans la page avant de le choisir ; une seule lecture par choix, pour le collègue choisi ;
 *   · le délai : pendant l'aller-retour, rien d'autre que la liste ne bouge ; « Enregistrer » demandé entre-temps part quand le taux est là ;
 *   · le serveur refuse ou ne répond pas : le champ reste à saisir, sans prétendre que le profil n'a pas de taux.
 * (Le refus côté serveur — sans droit, autre structure, n° pris — est éprouvé sur la vraie route : `api/admin/mon-espace/taux/route.test.ts`.)
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
type Profil = { id: number; nom: string; societe: 'criterimmo' | 'macj' | 'les_deux'; tauxCommission?: number; commissionne?: boolean };
const LEA: Profil = { id: 5, nom: 'Léa MARTIN', societe: 'criterimmo', tauxCommission: 61.5 };
const PAUL: Profil = { id: 6, nom: 'Paul BERNARD', societe: 'criterimmo' };
const MARC: Profil = { id: 7, nom: 'Marc DURAND', societe: 'macj', tauxCommission: 37.25 };
// une administratrice NON COMMISSIONNÉE dont le profil porte pourtant un taux : l'écran dit « Non commissionné », jamais ce taux
const ZOE: Profil = { id: 8, nom: 'Zoé PETIT', societe: 'macj', commissionne: false, tauxCommission: 22.5 };
const ANNE: Profil = { id: 10, nom: 'Anne LEROY', societe: 'criterimmo', tauxCommission: 18.75 };
const PROFILS = [LEA, PAUL, MARC, ZOE, ANNE];
const TAUX_DES_AUTRES = /37[,.]25|18[,.]75|22[,.]5/;
const vide = { nb: 0, ids: [] as number[], ca: { htC: 0, ttcC: 0 } };

/** Le serveur simulé : celui d'AVANT (la liste entière des taux dans les références, aucune route « taux ») ou celui d'APRÈS. */
let serveur: 'avant' | 'apres';
/** Les lectures de taux parties du navigateur (adresses complètes). */
let lectures: string[];
/** Ce que la route « taux » répond : la réponse du profil (défaut), ou une réponse que l'épreuve tient en main. */
let repondreTaux: (id: number) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
let posts: { url: string; corps: Record<string, unknown> }[];
let container: HTMLDivElement;
let root: Root;

const reponse = (data: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => (status === 200 ? { etat: 'ok', data } : data) });
const tauxDuProfil = (id: number) => { const n = PROFILS.find((x) => x.id === id); return reponse({ id, tauxCommission: n?.commissionne === false ? null : n?.tauxCommission ?? null }); };
const pourLaPage = () => (serveur === 'avant' ? PROFILS : PROFILS.map((n) => { const c = { ...n }; if (n.id !== LEA.id || n.commissionne === false) delete c.tauxCommission; return c; }));

function monterEcran(): void {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
}
function demonterEcran(): void { act(() => { root.unmount(); }); container.remove(); }

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  serveur = 'apres'; lectures = []; posts = []; repondreTaux = async (id) => tauxDuProfil(id);
  try { window.localStorage.setItem('trx-affichage-montants', 'ttc'); } catch { /* sans stockage */ }
  monterEcran();
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (init?.method === 'POST') { posts.push({ url: u, corps: JSON.parse(String(init.body)) }); return reponse(99); }
    if (u.startsWith(URL_TAUX)) {
      lectures.push(u);
      if (serveur === 'avant') throw new Error('le serveur d’avant n’a pas de route « taux » : elle ne doit pas être appelée');
      return repondreTaux(Number(new URL(u, 'http://local').searchParams.get('negociateur')));
    }
    if (u.startsWith(URL_REFERENCES)) return reponse({ disponible: true, aujourdhui: '2026-12-06', titulaireId: LEA.id, administrateur: false, lotD: true, personneType: true, prixVente: true,
      mandat: true, uniteCommission: true, negociateurs: pourLaPage(), apporteurs: [], personnes: [], collegues: [], structureImposee: 'criterimmo' });
    if (u.startsWith(URL_MANDAT)) return reponse({ libre: true, numero: 'M 42/é' });
    if (u.startsWith(URL_VENTE)) return reponse(null);
    return reponse({ disponible: true, aujourdhui: '2026-12-06', titulaire: { id: LEA.id, prenom: 'Léa', administrateur: false }, ventes: [],
      schema: { lotD: true, personneType: true, uniteCommission: true, prixVente: true, mandat: true }, compteurs: { compromis: vide, actees: { ...vide, annee: 2026 }, parAnnee: [] } });
  }) as unknown as typeof fetch;
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-06T10:00:00Z'));
});
afterEach(() => { demonterEcran(); vi.useRealTimers(); vi.restoreAllMocks(); });

const calmer = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); };
const cliquer = async (sel: string) => { await act(async () => { (container.querySelector(sel) as HTMLElement).click(); }); await calmer(); };
const saisir = async (sel: string, valeur: string) => {
  const el = container.querySelector(sel) as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => { set.call(el, valeur); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
const texte = (sel: string): string | null => container.querySelector(sel)?.textContent?.replace(/\s/g, ' ') ?? null;
const valeur = (sel: string): string | null => container.querySelector<HTMLInputElement>(sel)?.value ?? null;
const boutonEnregistrer = () => container.querySelector<HTMLButtonElement>('[data-enregistrer-dossier]')!;
const soumettre = async () => { await act(async () => { (container.querySelector('[data-formulaire-dossier] form') as HTMLFormElement).requestSubmit(); }); await calmer(); };
/** Jusqu'au formulaire, du côté voulu ; les honoraires et mes clients renseignés. */
const formulaire = async (cote: 'entree' | 'sortie' | 'deux') => {
  await act(async () => { root.render(createElement(MesCompteurs)); }); await calmer();
  await cliquer('[data-nouveau-compromis-mon-espace]');
  await saisir('[data-parcours-mandat]', 'M 42/é');
  await cliquer('[data-parcours-verifier]');
  await cliquer(`[data-cote="${cote}"]`);
  await saisir('[data-formulaire-dossier] [data-champ="commission"]', '12000');
  for (const [bloc, nom] of [['vendeurs', 'DUPONT'], ['acquereurs', 'MARTIN']] as const) {
    await saisir(`[data-bloc-dossier="${bloc}"] [data-personne-nom]`, nom);
    await saisir(`[data-bloc-dossier="${bloc}"] [data-personne-prenom]`, 'Jean');
    await saisir(`[data-bloc-dossier="${bloc}"] [data-personne-telephone]`, '0600000000');
  }
};
const choisir = async (cote: 'entree' | 'sortie', id: number | '') => { await cliquer(`[data-champ="${cote}"]`); await cliquer(`[role="option"][data-option="${id}"]`); };
/** Le HTML de l'écran, les identifiants techniques de React (`useId`) neutralisés — ils changent d'un montage à l'autre, jamais à l'œil. */
const photo = (racine: Element = container): string => racine.innerHTML.replace(/_r_[0-9a-z]+_|:r[0-9a-z]+:|«r[0-9a-z]+»/g, '⟨id⟩');
/** Le même HTML, sans la liste « Négociateur » d'un côté (celle qui montre déjà le choix pendant l'aller-retour). */
const photoHorsListe = (cote: 'entree' | 'sortie'): string => {
  const copie = container.cloneNode(true) as HTMLElement;
  copie.querySelector(`[data-champ="${cote}"]`)!.closest('.lch')!.remove();
  return photo(copie);
};
/** Une réponse que l'épreuve tient en main : le serveur « réfléchit » jusqu'à ce qu'elle la lâche. */
function serveurLent(): { demandes: number[]; repondre: (i?: number) => Promise<void>; refuser: (statut: number, i?: number) => Promise<void>; couper: (i?: number) => Promise<void> } {
  const file: { id: number; ok: (r: ReturnType<typeof reponse>) => void; ko: (e: Error) => void }[] = [];
  const demandes: number[] = [];
  repondreTaux = (id) => new Promise((ok, ko) => { demandes.push(id); file.push({ id, ok, ko }); });
  const lacher = async (f: () => void) => { await act(async () => { f(); }); await calmer(); };
  return { demandes,
    repondre: (i = 0) => lacher(() => { const d = file.splice(i, 1)[0]; d.ok(tauxDuProfil(d.id)); }),
    refuser: (statut, i = 0) => lacher(() => { file.splice(i, 1)[0].ok(reponse({ etat: 'refus', motif: 'refusé' }, statut)); }),
    couper: (i = 0) => lacher(() => { file.splice(i, 1)[0].ko(new TypeError('Failed to fetch')); }) };
}

describe('🔴 ÉCRAN IDENTIQUE — le même parcours par le chemin d’AVANT (le taux lu dans la page) et par celui d’APRÈS (le taux demandé au choix) : le même HTML à chaque étape, le même dossier envoyé', () => {
  /**
   * Le formulaire tel que « + Nouveau compromis » l'ouvre (les mêmes propriétés, la même répartition de départ).
   *   · AVANT : la liste entière des taux dans les références et AUCUNE lecture (`lireTaux` absent) — le chemin d'avant, resté tel quel dans le code ;
   *   · APRÈS : la liste réduite (mon seul taux) et la lecture au moment du choix, par la vraie fonction du navigateur et la route simulée.
   */
  const envoyes: Record<string, unknown>[] = [];
  beforeEach(() => { envoyes.length = 0; });
  const monter = async (quel: 'avant' | 'apres', cote: 'entree' | 'sortie' | 'deux') => {
    serveur = quel;
    const negos = pourLaPage();
    const depart = repartitionDeDepart(etatRepartitionDe(null, negos, true), cote, LEA.id, 'criterimmo', negos);
    await act(async () => { root.render(createElement(FormulaireDossier, { societe: 'criterimmo', vente: null, onFermer: () => {}, onFait: () => {}, mandatFixe: 'M 42/é', partageASaisir: true,
      references: { lotD: true, negociateurs: negos, apporteurs: [], personnes: [], collegues: [], uniteCommission: true, mandat: true, prixVente: true, personneType: true },
      repartitionInitiale: depart, tauxDuProfil: true, motTaux: MOT_TAUX_COMMISSION, parCote: true, message: 'Structure : CRITERIMMO (celle de votre profil).',
      envoyer: async (corps: { dossier: Record<string, unknown> }) => { envoyes.push(corps.dossier); return { motif: null, data: 99 }; },
      controleCreation: ({ personnes, repartition: rep, partageDefini }) => manquesCreateur({ entreeId: rep.entreeId, sortieId: rep.sortieId, partageDefini,
        personnes: personnes.map((p) => ({ role: p.role, type: p.type, nom: p.nom, prenom: p.prenom, telephone: p.telephone, email: p.email })) }, LEA.id),
      ...(quel === 'apres' ? { lireTaux: (id: number) => lireTauxDuCollegue('criterimmo', 'M 42/é', id) } : {}) })); });
    await calmer();
    await saisir('[data-champ="commission"]', '12000');
    for (const [bloc, nom] of [['vendeurs', 'DUPONT'], ['acquereurs', 'MARTIN']] as const) {
      await saisir(`[data-bloc-dossier="${bloc}"] [data-personne-nom]`, nom);
      await saisir(`[data-bloc-dossier="${bloc}"] [data-personne-prenom]`, 'Jean');
      await saisir(`[data-bloc-dossier="${bloc}"] [data-personne-telephone]`, '0600000000');
    }
  };
  /** Le parcours : chaque étape rend la « photo » de l'écran. */
  const parcours = async (quel: 'avant' | 'apres'): Promise<Record<string, string>> => {
    const etapes: Record<string, string> = {};
    await monter(quel, 'entree');
    etapes['ouverture : mon taux pré-rempli'] = photo();
    await choisir('sortie', MARC.id);
    etapes['collègue choisi : son taux pré-rempli'] = photo();
    await saisir('[data-partie-pct="0"]', '60');
    etapes['parts saisies : les commissions calculées'] = photo();
    await saisir('[data-taux="commission-sortie"]', '40');
    etapes['le taux du collègue modifié pour ce compromis'] = photo();
    await choisir('sortie', PAUL.id);
    etapes['collègue SANS taux : champ vide, message'] = photo();
    await saisir('[data-partie-pct="0"]', '55');
    etapes['collègue SANS taux, parts saisies : « Enregistrer » bloqué par le taux'] = photo();
    await soumettre();
    etapes['« Enregistrer » tenté sans taux : rien ne part'] = photo();
    await saisir('[data-taux="commission-sortie"]', '45');
    etapes['taux saisi à la main : « Enregistrer » débloqué'] = photo();
    await choisir('sortie', ZOE.id);
    etapes['collègue non commissionné'] = photo();
    await choisir('sortie', '');
    etapes['négociateur retiré'] = photo();
    await choisir('sortie', LEA.id);
    etapes['moi-même des deux côtés'] = photo();
    await choisir('sortie', ANNE.id);
    etapes['autre collègue : son taux'] = photo();
    await saisir('[data-partie-pct="0"]', '70');
    etapes['parts ressaisies'] = photo();
    await soumettre();
    etapes['enregistré'] = photo();
    return etapes;
  };

  it('quatorze étapes (collègue avec taux, SANS taux, non commissionné, retiré, moi-même…) : HTML identique ; un seul envoi, identique', async () => {
    const avant = await parcours('avant');
    const envoyesAvant = envoyes.splice(0);
    expect(lectures).toEqual([]); // le chemin d'avant ne demande rien au serveur
    demonterEcran(); monterEcran();
    const apres = await parcours('apres');
    expect(Object.keys(apres)).toHaveLength(14);
    for (const etape of Object.keys(avant)) expect(apres[etape] === avant[etape], `étape « ${etape} »`).toBe(true);
    // le parcours a bien montré ce qu'il fallait (les photos ne sont pas identiques parce qu'elles seraient vides)
    expect(avant['ouverture : mon taux pré-rempli']).toContain('value="61,5"');
    expect(avant['collègue choisi : son taux pré-rempli']).toContain('value="37,25"');
    expect(avant['collègue SANS taux : champ vide, message']).toContain('Saisissez le taux de commission de Paul BERNARD (entre 0 et 100 %) : aucun taux n’est renseigné dans son profil.');
    expect(avant['collègue SANS taux, parts saisies : « Enregistrer » bloqué par le taux']).toContain('data-enregistrer-bloque-taux');
    expect(avant['taux saisi à la main : « Enregistrer » débloqué']).not.toContain('data-enregistrer-bloque');
    expect(avant['collègue non commissionné']).toContain('Non commissionné');
    expect(avant['négociateur retiré']).toContain('Commission versée : choisissez d’abord le négociateur.');
    expect(avant['autre collègue : son taux']).toContain('value="18,75"');
    // un seul enregistrement dans chaque monde (celui tenté sans taux n'est pas parti), et le même dossier, champ pour champ
    expect([envoyesAvant.length, envoyes.length]).toEqual([1, 1]);
    expect(envoyes[0]).toEqual(envoyesAvant[0]);
    expect(envoyes[0]).toMatchObject({ entreeId: LEA.id, sortieId: ANNE.id, commissions: { entree: { taux: '61,5' }, sortie: { taux: '18,75' } } });
    // après : une lecture par collègue COMMISSIONNÉ choisi, dans l'ordre ; aucune pour Zoé, pour « — à choisir — », pour moi
    expect(lectures.map((u) => new URL(u, 'http://local').searchParams.get('negociateur'))).toEqual([String(MARC.id), String(PAUL.id), String(ANNE.id)]);
  });

  it('une collègue NON COMMISSIONNÉE enregistrée sur un côté : même écran ; le dossier envoyé ne diffère que par son taux, que l’écran n’affiche pas et que le serveur n’écrit pas — il ne part plus', async () => {
    const jouer = async (quel: 'avant' | 'apres') => {
      await monter(quel, 'entree');
      await choisir('sortie', ZOE.id);
      await saisir('[data-partie-pct="0"]', '50');
      const ecran = photo();
      await soumettre();
      return { ecran, dossier: envoyes.splice(0)[0] as { commissions: { sortie: { taux: string | null } } } };
    };
    const avant = await jouer('avant');
    demonterEcran(); monterEcran();
    const apres = await jouer('apres');
    expect(apres.ecran === avant.ecran).toBe(true);
    expect(avant.dossier.commissions.sortie.taux).toBe('22,5'); // (avant : le taux du profil de Zoé partait, sans jamais s'afficher)
    expect(apres.dossier.commissions.sortie.taux).toBe('');
    expect({ ...apres.dossier, commissions: { ...apres.dossier.commissions, sortie: { ...apres.dossier.commissions.sortie, taux: '22,5' } } }).toEqual(avant.dossier);
    expect(JSON.stringify(apres.dossier)).not.toMatch(/22[,.]5/);
    expect(lectures).toEqual([]);
  });

  it('le VRAI écran, « Les deux côtés » et « collègue avec taux » : la page d’avant (tous les taux) et celle d’après donnent le même HTML', async () => {
    for (const cote of ['deux', 'entree'] as const) {
      const jouer = async (quel: 'avant' | 'apres') => { serveur = quel; await formulaire(cote); if (cote === 'entree') await choisir('sortie', MARC.id); return photo(); };
      const avant = await jouer('avant');
      expect(lectures, `avant, ${cote}`).toEqual([]);
      demonterEcran(); monterEcran();
      expect((await jouer('apres')) === avant, cote).toBe(true);
      expect(valeur('[data-taux="commission-entree"]')).toBe('61,5');
      if (cote === 'entree') expect(valeur('[data-taux="commission-sortie"]')).toBe('37,25');
      expect(lectures.length, `après, ${cote}`).toBe(cote === 'deux' ? 0 : 1);
      demonterEcran(); monterEcran(); lectures = [];
    }
  });
});

describe('🔴 ACCÈS BLOQUÉ — aucun taux d’un autre collègue dans la page ; une lecture par choix, pour le collègue choisi, pour CE compromis', () => {
  it('à l’ouverture : mon taux, et aucun autre — ni dans la page, ni dans les références ; aucune lecture n’est partie', async () => {
    await formulaire('entree');
    expect(valeur('[data-taux="commission-entree"]')).toBe('61,5');
    expect(document.documentElement.outerHTML).not.toMatch(TAUX_DES_AUTRES);
    expect(JSON.stringify(pourLaPage())).not.toMatch(TAUX_DES_AUTRES);
    expect(lectures).toEqual([]);
  });

  it('je choisis Marc : UNE lecture — la structure, le n° de mandat vérifié (encodé), Marc ; son taux arrive dans son champ ; celui d’Anne n’est toujours nulle part', async () => {
    await formulaire('entree');
    await choisir('sortie', MARC.id);
    expect(lectures).toEqual([`${URL_TAUX}?societe=criterimmo&numero=${encodeURIComponent('M 42/é')}&negociateur=7`]);
    expect(valeur('[data-taux="commission-sortie"]')).toBe('37,25');
    expect(document.documentElement.outerHTML).not.toMatch(/18[,.]75|22[,.]5/);
  });

  it('aucune lecture pour une collègue non commissionnée (son taux ne s’affiche jamais), pour « — à choisir — », ni pour moi-même', async () => {
    await formulaire('entree');
    await choisir('sortie', ZOE.id);
    expect(texte('[data-non-commissionne-form="sortie"]')).toBe('Non commissionné');
    await choisir('sortie', '');
    await choisir('sortie', LEA.id);
    expect(valeur('[data-taux="commission-sortie"]')).toBe('61,5');
    expect(lectures).toEqual([]);
    expect(document.documentElement.outerHTML).not.toMatch(TAUX_DES_AUTRES);
  });
});

describe('🔴 LE DÉLAI — pendant l’aller-retour, seule la liste montre le choix ; le choix et son taux se posent ensemble', () => {
  it('avant la réponse : la liste dit « Marc DURAND », tout le reste de l’écran est EXACTEMENT celui d’avant le clic (ni champ vide, ni message) ; à la réponse : tout, d’un coup', async () => {
    const lent = serveurLent();
    await formulaire('entree');
    const avantLeClic = photoHorsListe('sortie');
    const enregistrerAvant = boutonEnregistrer().disabled;
    await choisir('sortie', MARC.id);
    expect(lent.demandes).toEqual([MARC.id]);
    expect(texte('[data-champ="sortie"]')).toBe('Marc DURAND — MACJ');
    expect(photoHorsListe('sortie') === avantLeClic).toBe(true);
    expect(container.querySelector('[data-motif-taux], [data-taux="commission-sortie"]')).toBeNull();
    expect(texte('[data-commission-sans-negociateur="sortie"]')).toBe('Commission versée : choisissez d’abord le négociateur.');
    expect(boutonEnregistrer().disabled).toBe(enregistrerAvant);
    await lent.repondre();
    expect(valeur('[data-taux="commission-sortie"]')).toBe('37,25');
    expect(texte('[data-societe-partie="1"]')).toBe('MACJ');
    expect(container.querySelector('[data-motif-taux]')).toBeNull();
  });

  it('collègue SANS taux, serveur lent : jamais de message avant la réponse ; à la réponse, le champ vide et le message d’avant, « Enregistrer » bloqué', async () => {
    const lent = serveurLent();
    await formulaire('entree');
    await choisir('sortie', PAUL.id);
    expect(container.querySelector('[data-motif-taux], [data-enregistrer-bloque-taux]')).toBeNull();
    await lent.repondre();
    expect(valeur('[data-taux="commission-sortie"]')).toBe('');
    expect(texte('[data-motif-taux="sortie"]')).toBe('Saisissez le taux de commission de Paul BERNARD (entre 0 et 100 %) : aucun taux n’est renseigné dans son profil.');
    await saisir('[data-partie-pct="0"]', '50');
    expect(boutonEnregistrer().disabled).toBe(true);
    expect(texte('[data-enregistrer-bloque-taux]')).toContain('Saisissez le taux de commission de Paul BERNARD');
    await soumettre();
    expect(posts).toEqual([]);
    await saisir('[data-taux="commission-sortie"]', '45');
    expect(boutonEnregistrer().disabled).toBe(false);
    await soumettre();
    expect((posts[0].corps.dossier as { commissions: { sortie: { taux: string } } }).commissions.sortie.taux).toBe('45');
  });

  it('un autre choix pendant l’attente : la réponse du premier est ignorée, quel que soit l’ordre d’arrivée', async () => {
    for (const ordre of ['le premier d’abord', 'le second d’abord'] as const) {
      const lent = serveurLent();
      await formulaire('entree');
      await choisir('sortie', MARC.id);
      await choisir('sortie', ANNE.id);
      expect(lent.demandes).toEqual([MARC.id, ANNE.id]);
      expect(texte('[data-champ="sortie"]')).toBe('Anne LEROY — CRITERIMMO');
      if (ordre === 'le premier d’abord') { await lent.repondre(0); expect(container.querySelector('[data-taux="commission-sortie"]')).toBeNull(); await lent.repondre(0); }
      else { await lent.repondre(1); await lent.repondre(0); }
      expect([texte('[data-champ="sortie"]'), valeur('[data-taux="commission-sortie"]')], ordre).toEqual(['Anne LEROY — CRITERIMMO', '18,75']);
      expect(container.innerHTML).not.toMatch(/37[,.]25/);
      demonterEcran(); monterEcran();
    }
  });

  it('« — à choisir — » pendant l’attente : le côté reste vide, la réponse tardive ne pose rien', async () => {
    const lent = serveurLent();
    await formulaire('entree');
    await choisir('sortie', MARC.id);
    await choisir('sortie', '');
    expect(texte('[data-champ="sortie"]')).toBe('— à choisir —');
    await lent.repondre();
    expect(texte('[data-champ="sortie"]')).toBe('— à choisir —');
    expect(texte('[data-commission-sans-negociateur="sortie"]')).toBe('Commission versée : choisissez d’abord le négociateur.');
    expect(container.innerHTML).not.toMatch(/37[,.]25/);
  });

  it('une frappe ailleurs pendant l’attente n’est pas perdue : le choix s’applique à l’écran tel qu’il est À L’ARRIVÉE de la réponse', async () => {
    const lent = serveurLent();
    await formulaire('entree');
    await choisir('sortie', MARC.id);
    await saisir('[data-champ="retro"]', '600');
    await saisir('[data-formulaire-dossier] [data-champ="libelle"]', 'Dupont / Martin');
    await lent.repondre();
    expect([valeur('[data-champ="retro"]'), valeur('[data-formulaire-dossier] [data-champ="libelle"]'), valeur('[data-taux="commission-sortie"]')]).toEqual(['600', 'Dupont / Martin', '37,25']);
  });

  it('le formulaire fermé pendant l’attente : la réponse tardive ne fait rien (aucune erreur)', async () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {});
    const lent = serveurLent();
    await formulaire('entree');
    await choisir('sortie', MARC.id);
    await cliquer('[data-annuler-dossier]');
    expect(container.querySelector('[data-formulaire-dossier]')).toBeNull();
    await lent.repondre();
    expect(erreurs).not.toHaveBeenCalled();
    expect(posts).toEqual([]);
  });
});

describe('🔴 « ENREGISTRER » — le même comportement ; demandé pendant l’aller-retour, il n’enregistre jamais l’état d’avant le choix', () => {
  // Le formulaire seul (celui de « Mon espace », sans les obligations du créateur) : Léa à l'entrée, Marc à la sortie, 50 / 50, tout est prêt.
  const negos = () => pourLaPage();
  const depart = (): EtatRepartition => {
    const base = etatRepartitionDe(null, negos(), true);
    return avecTaux(avecTaux(changerNegociateur(changerNegociateur(base, 'entree', LEA.id, negos()), 'sortie', MARC.id, negos()), 'entree', 61.5), 'sortie', 37.25);
  };
  const envoyer = vi.fn<(corps: { id: number | null; dossier: Record<string, unknown> }) => Promise<{ motif: string | null; data: number | null }>>(async () => ({ motif: null, data: 99 }));
  const monter = async (lireTaux: (id: number) => Promise<TauxLu>) => {
    envoyer.mockClear();
    await act(async () => { root.render(createElement(FormulaireDossier, { societe: 'criterimmo', vente: null, onFermer: () => {}, onFait: () => {}, envoyer, mandatFixe: 'M-42',
      references: { lotD: true, negociateurs: negos(), apporteurs: [], personnes: [], uniteCommission: true, mandat: true, prixVente: true, personneType: true },
      repartitionInitiale: depart(), tauxDuProfil: true, motTaux: 'Taux de commission (%)', parCote: true, lireTaux })); });
    await saisir('[data-champ="commission"]', '12000');
  };
  type Dossier = { sortieId: number; commissions: { sortie: { taux: string; montant: string } } };
  const dossierEnvoye = (): Dossier => envoyer.mock.calls[0][0].dossier as unknown as Dossier;

  it('sans attente : « Enregistrer » envoie tout de suite, comme avant', async () => {
    await monter(async () => ({ taux: null }));
    await soumettre();
    expect(envoyer).toHaveBeenCalledTimes(1);
    expect(dossierEnvoye()).toMatchObject({ sortieId: MARC.id, commissions: { sortie: { taux: '37,25' } } });
  });

  it('demandé PENDANT l’aller-retour : rien ne part avec l’ancien collègue ; à l’arrivée du taux, UN envoi, avec le nouveau collègue et SON taux — le bouton n’a pas changé d’allure', async () => {
    let lacher: (r: TauxLu) => void = () => {};
    await monter(() => new Promise<TauxLu>((ok) => { lacher = ok; }));
    await choisir('sortie', ANNE.id);
    expect(boutonEnregistrer().disabled).toBe(false);
    await soumettre();
    await soumettre(); // (deux appuis : un seul envoi)
    expect(envoyer).not.toHaveBeenCalled();
    await act(async () => { lacher({ taux: 18.75 }); }); await calmer();
    expect(envoyer).toHaveBeenCalledTimes(1);
    expect(dossierEnvoye()).toMatchObject({ sortieId: ANNE.id, commissions: { sortie: { taux: '18,75' } } });
  });

  it('demandé pendant l’aller-retour, et le taux n’a pas pu être lu : rien ne part, le champ est à saisir (les contrôles d’avant s’appliquent à l’état arrivé)', async () => {
    let lacher: (r: TauxLu) => void = () => {};
    await monter(() => new Promise<TauxLu>((ok) => { lacher = ok; }));
    await choisir('sortie', ANNE.id);
    await soumettre();
    await act(async () => { lacher({ illisible: true }); }); await calmer();
    expect(envoyer).not.toHaveBeenCalled();
    expect(texte('[data-motif-taux="sortie"]')).toBe('Saisissez le taux de commission de Anne LEROY (entre 0 et 100 %) : son profil n’a pas pu être lu.');
    await saisir('[data-taux="commission-sortie"]', '20');
    await soumettre();
    expect(envoyer).toHaveBeenCalledTimes(1);
    expect(dossierEnvoye()).toMatchObject({ sortieId: ANNE.id, commissions: { sortie: { taux: '20' } } });
  });

  it('les DEUX côtés en attente en même temps (deux collègues choisis coup sur coup) : chaque réponse se pose sur SON côté, dans n’importe quel ordre ; « Enregistrer » attend la dernière', async () => {
    const lachers = new Map<number, (r: TauxLu) => void>();
    await monter((id) => new Promise<TauxLu>((ok) => { lachers.set(id, ok); }));
    await choisir('entree', ANNE.id);
    await choisir('sortie', PAUL.id);
    expect([texte('[data-champ="entree"]'), texte('[data-champ="sortie"]')]).toEqual(['Anne LEROY — CRITERIMMO', 'Paul BERNARD — CRITERIMMO']);
    // rien d'autre n'a bougé : les commissions affichées sont encore celles de Léa et de Marc
    expect([valeur('[data-taux="commission-entree"]'), valeur('[data-taux="commission-sortie"]')]).toEqual(['61,5', '37,25']);
    await soumettre();
    // la réponse de la sortie d'abord (Paul : sans taux), puis celle de l'entrée (Anne)
    await act(async () => { lachers.get(PAUL.id)!({ taux: null }); }); await calmer();
    expect(envoyer).not.toHaveBeenCalled(); // (l'entrée est encore attendue)
    expect([texte('[data-societe-partie="1"]'), valeur('[data-taux="commission-sortie"]'), valeur('[data-taux="commission-entree"]')]).toEqual(['CRITERIMMO', '', '61,5']);
    await act(async () => { lachers.get(ANNE.id)!({ taux: 18.75 }); }); await calmer();
    expect([valeur('[data-taux="commission-entree"]'), valeur('[data-taux="commission-sortie"]')]).toEqual(['18,75', '']);
    // « Enregistrer », demandé pendant l'attente, est reparti à la dernière réponse — et le contrôle d'avant l'arrête : le taux de Paul manque
    expect(envoyer).not.toHaveBeenCalled();
    expect(texte('[data-motif-taux="sortie"]')).toBe('Saisissez le taux de commission de Paul BERNARD (entre 0 et 100 %) : aucun taux n’est renseigné dans son profil.');
    await saisir('[data-taux="commission-sortie"]', '30');
    await soumettre();
    expect(envoyer).toHaveBeenCalledTimes(1);
    expect(envoyer.mock.calls[0][0].dossier).toMatchObject({ entreeId: ANNE.id, sortieId: PAUL.id, commissions: { entree: { taux: '18,75' }, sortie: { taux: '30' } } });
  });

  it('une lecture qui rejetterait (jamais, par contrat) est traitée comme « illisible » : pas de plantage', async () => {
    await monter(() => Promise.reject(new Error('panne')));
    await choisir('sortie', ANNE.id);
    expect(texte('[data-champ="sortie"]')).toBe('Anne LEROY — CRITERIMMO');
    expect(texte('[data-motif-taux="sortie"]')).toContain('son profil n’a pas pu être lu');
  });
});

describe('🔴 « ENREGISTRER » sur le VRAI écran — appuyé pendant l’aller-retour, il donne ce qu’il aurait donné juste après', () => {
  it('collègue choisi puis « Enregistrer » aussitôt (parts pas encore saisies) : rien ne part, et l’écran final est le même que le serveur soit rapide ou lent', async () => {
    // serveur rapide : le choix et son taux sont là quand « Enregistrer » est appuyé
    await formulaire('entree');
    await choisir('sortie', MARC.id);
    await soumettre();
    const rapide = photo();
    expect(texte('[data-enregistrer-bloque-creation]')).toContain('À compléter avant d’enregistrer');
    expect(posts).toEqual([]);
    demonterEcran(); monterEcran();
    // serveur lent : « Enregistrer » est appuyé AVANT que le taux soit arrivé
    const lent = serveurLent();
    await formulaire('entree');
    await choisir('sortie', MARC.id);
    const pendant = photoHorsListe('sortie');
    await soumettre();
    expect(photoHorsListe('sortie') === pendant).toBe(true); // (rien ne bouge tant que le taux n'est pas là : ni message, ni envoi)
    expect(posts).toEqual([]);
    await lent.repondre();
    expect(photo() === rapide).toBe(true);
    expect(posts).toEqual([]);
  });
});

describe('🔴 LE SERVEUR REFUSE OU NE RÉPOND PAS — le champ reste à saisir, sans prétendre que le profil n’a pas de taux', () => {
  it('refus (403 : sans le droit de créer ce compromis) : UNE lecture, pas de nouvel essai ; champ vide, message juste, « Enregistrer » bloqué ; un taux tapé débloque', async () => {
    const lent = serveurLent();
    await formulaire('entree');
    await choisir('sortie', MARC.id);
    await lent.refuser(403);
    expect(lent.demandes).toEqual([MARC.id]);
    expect(valeur('[data-taux="commission-sortie"]')).toBe('');
    expect(texte('[data-motif-taux="sortie"]')).toBe('Saisissez le taux de commission de Marc DURAND (entre 0 et 100 %) : son profil n’a pas pu être lu.');
    expect(container.innerHTML).not.toMatch(/37[,.]25|aucun taux n’est renseigné/);
    await saisir('[data-partie-pct="0"]', '50');
    expect(boutonEnregistrer().disabled).toBe(true);
    await saisir('[data-taux="commission-sortie"]', '30');
    expect(container.querySelector('[data-motif-taux]')).toBeNull();
    expect(boutonEnregistrer().disabled).toBe(false);
  });

  it('le serveur ne répond pas : un second essai ; s’il répond, le taux est là', async () => {
    const lent = serveurLent();
    await formulaire('entree');
    await choisir('sortie', MARC.id);
    await lent.couper();
    expect(lent.demandes).toEqual([MARC.id, MARC.id]);
    await lent.repondre();
    expect(valeur('[data-taux="commission-sortie"]')).toBe('37,25');
  });

  it('le serveur ne répond pas deux fois : on renonce — champ à saisir ; rechoisir le même collègue relance la lecture', async () => {
    const lent = serveurLent();
    await formulaire('entree');
    await choisir('sortie', MARC.id);
    await lent.couper(); await lent.couper();
    expect(lent.demandes).toHaveLength(2);
    expect(texte('[data-motif-taux="sortie"]')).toContain('son profil n’a pas pu être lu');
    await choisir('sortie', MARC.id);
    await lent.repondre();
    expect(valeur('[data-taux="commission-sortie"]')).toBe('37,25');
    expect(container.querySelector('[data-motif-taux]')).toBeNull();
  });
});

describe('la lecture côté navigateur (`lireTauxDuCollegue`) et les règles pures', () => {
  const avecReponse = (r: unknown) => { globalThis.fetch = vi.fn(async () => r) as unknown as typeof fetch; };
  it('le taux, « non renseigné », ou « illisible » — jamais une valeur devinée ; une réponse qui parle d’un AUTRE compte est écartée', async () => {
    avecReponse(reponse({ id: 7, tauxCommission: 37.25 })); expect(await lireTauxDuCollegue('macj', 'M-1', 7)).toEqual({ taux: 37.25 });
    avecReponse(reponse({ id: 7, tauxCommission: 0 })); expect(await lireTauxDuCollegue('macj', 'M-1', 7)).toEqual({ taux: 0 });
    avecReponse(reponse({ id: 7, tauxCommission: null })); expect(await lireTauxDuCollegue('macj', 'M-1', 7)).toEqual({ taux: null });
    for (const data of [{ id: 8, tauxCommission: 22.5 }, { id: 7, tauxCommission: '37' }, { id: 7 }, { id: '7', tauxCommission: 37.25 }, { id: 7, tauxCommission: Number.NaN }, null, 'x']) {
      avecReponse(reponse(data)); expect(await lireTauxDuCollegue('macj', 'M-1', 7), JSON.stringify(data)).toEqual({ illisible: true });
    }
    for (const statut of [401, 403, 404, 422, 500]) { avecReponse(reponse({ etat: 'refus' }, statut)); expect(await lireTauxDuCollegue('macj', 'M-1', 7), String(statut)).toEqual({ illisible: true }); expect(globalThis.fetch).toHaveBeenCalledTimes(1); }
  });
  it('réponse illisible (pas du JSON) ou réseau coupé : deux essais au plus, puis « illisible »', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('pas du JSON'); } })) as unknown as typeof fetch;
    expect(await lireTauxDuCollegue('criterimmo', 'M-1', 7)).toEqual({ illisible: true });
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });
  it('`tauxADemander` : un collègue commissionné dont le taux n’est pas dans la page ; jamais un non commissionné, ni un compte dont la page porte le taux', () => {
    expect(tauxADemander({ id: 7, nom: 'Marc', societe: 'macj' })).toBe(true);
    expect(tauxADemander({ id: 7, nom: 'Marc', societe: 'macj', commissionne: true })).toBe(true);
    expect(tauxADemander({ id: 5, nom: 'Léa', societe: 'criterimmo', tauxCommission: 61.5 })).toBe(false);
    expect(tauxADemander({ id: 5, nom: 'Léa', societe: 'criterimmo', tauxCommission: 0 })).toBe(false);
    expect(tauxADemander({ id: 8, nom: 'Zoé', societe: 'macj', commissionne: false })).toBe(false);
    expect(tauxADemander(undefined)).toBe(false);
  });
  it('`avecTaux` et `motifTauxCote` : renseigné, non renseigné, illisible — la marque « illisible » ne survit pas à un nouveau choix', () => {
    const base = changerNegociateur(etatRepartitionDe(null, [MARC], true), 'sortie', MARC.id, [MARC]);
    const renseigne = avecTaux(base, 'sortie', 37.25);
    expect([renseigne.commissions!.sortie.taux, renseigne.commissions!.sortie.tauxObligatoire, motifTauxCote(renseigne, 'sortie')]).toEqual(['37,25', true, null]);
    expect(motifTauxCote(avecTaux(base, 'sortie', null), 'sortie')).toBe('Saisissez le taux de commission de Marc DURAND (entre 0 et 100 %) : aucun taux n’est renseigné dans son profil.');
    const illisible = avecTaux(base, 'sortie', null, true);
    expect(motifTauxCote(illisible, 'sortie')).toBe('Saisissez le taux de commission de Marc DURAND (entre 0 et 100 %) : son profil n’a pas pu être lu.');
    expect('tauxIllisible' in avecTaux(illisible, 'sortie', 37.25).commissions!.sortie).toBe(false);
    expect('tauxIllisible' in renseigne.commissions!.sortie).toBe(false);
    // zéro est un taux : jamais confondu avec « non renseigné »
    expect(avecTaux(base, 'sortie', 0).commissions!.sortie.taux).toBe('0');
  });
});

describe('la tuile Suivi CA (sans le pré-remplissage) : rien ne change, aucune lecture', () => {
  it('le bloc sans `tauxDuProfil` : le choix se pose d’un geste, même si une lecture lui est fournie — elle n’est jamais appelée', async () => {
    const lire = vi.fn(async (): Promise<TauxLu> => ({ taux: 12 }));
    const changements: EtatRepartition[] = [];
    const etat = etatRepartitionDe(null, PROFILS, true);
    await act(async () => { root.render(createElement(BlocRepartition, { etat, onChange: (e: EtatRepartition) => { changements.push(e); }, negociateurs: PROFILS, apporteurs: [], honorairesTtc: 12000,
      societeVente: 'criterimmo', lireTaux: lire })); });
    await choisir('sortie', MARC.id);
    expect(lire).not.toHaveBeenCalled();
    expect(changements).toHaveLength(1);
    expect(changements[0].sortieId).toBe(MARC.id);
    // ni taux posé, ni taux obligatoire : la règle de la tuile (vide vaut 50 %)
    expect(changements[0].commissions!.sortie).toEqual(etat.commissions!.sortie);
  });
});
