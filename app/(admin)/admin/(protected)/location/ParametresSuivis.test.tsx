// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Carte, OngletSuivis, PiedSuivisCtx, type EtatPiedSuivis } from './ParametresSuivis';
import { signalerModelesModifies } from './bibliothequeClient';
import { annoncerModulesModifies, InterrupteurModule } from './InterrupteurModule';
import { BoutonModeSuivi } from './CartoucheMode';
import { adressePageDepuisModale, adresseSuivis, SOUS_ONGLETS_SUIVIS, type AdresseSuivi } from './parametresAdresse';
import { lireEtatModale } from './etatModaleParametres';
import { libelleEtape, modelesPermisChaine, reglagesParDefaut, relancesDuSuivi, type CleSuiviReglable } from '../../../../lib/suivis/reglagesSuivis';
import type { ChaineRelance } from '../../../../lib/suivis/chainesRelances';
import { destinatairesReelsDuSuivi } from '../../../../lib/suivis/chainesRelances';
import { configDeDepart } from '../../../../lib/suivis/categoriesSuivi';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) PARAMÈTRES LOCATION › « SUIVIS » — un sous-onglet par suivi, chacun SA page ; les 6 cartes dans le même ordre pour tous (et les
 * alertes d'avant à la suite : rien n'est retiré) ; les anciennes adresses redirigées ; l'enregistrement des réglages ; l'interrupteur des relances,
 * DÉSACTIVÉ, qui demande une confirmation. Vrai composant, routes simulées : rien n'est écrit. ══
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let posts: { url: string; corps: Record<string, unknown> }[];
let relancesAjoutees: { modele: string; delaiJours: number; maxRelances: number; modeleRelance: string; actif: boolean }[] = [];
/** 🔴 (04/12/2026) des modèles AJOUTÉS « Avant date anniversaire », proposés dans les chaînes (comme la route les envoie) */
let ajoutesAvant: { cle: string; libelle: string }[] = [];
/** 🔴 (04/12/2026) l'interrupteur ② enregistré, et des modèles en plus dans la carte des modèles */
let relancesActivesLues = false; let modelesEnPlus: Record<string, unknown>[] = [];
/** 🔴 (04/12/2026) une chaîne lue autre que celle de départ (une version propriétaire manquante…) */
let chainesLues: ChaineRelance[] | null = null;
let biblioLue = false;
/** 🔴 (04/12/2026) l'état Actif / Inactif de chaque suivi, tel que la route des modules le lit (et l'écrit) */
let modulesLus: Record<string, { actif: boolean; poseLe: string | null; posePar: string | null }> = {};
/** les modèles permis de chaque chaîne, comme la route les calcule */
const permisDe = (c: CleSuiviReglable) => destinatairesReelsDuSuivi(c).map((pour) => { const x = modelesPermisChaine(c, pour);
  return { pour, avant: [...x.avant.map((m) => ({ cle: m, libelle: libelleEtape(c, m, pour) })), ...(pour === 'locataire' ? ajoutesAvant : [])], apres: x.apres.map((m) => ({ cle: m, libelle: libelleEtape(c, m, pour) })),
    // 🔴🔴 (04/12/2026) les modèles de relance de la bibliothèque, dans l'ordre, comme la route les envoie
    relances: relancesDuSuivi(c, pour, '') }; });
let container: HTMLDivElement; let root: Root;
/** 🔴 (04/12/2026) ① « Envoi automatique du premier mail », tel que les routes le lisent (annuels : `inter` ; Entretiens : `rappelsEntretien`) */
let premierLu = false;
const inter = { get actif() { return premierLu; }, poseLe: null, posePar: null, journal: [] };
const annuel = (quinze: boolean) => ({ disponible: true, jour: quinze ? '2027-09-15' : '2026-12-04', ...(quinze ? { quinzeSeptembre: true, jourAlertes: '2026-12-04' } : {}),
  rappel: { interrupteur: inter, prevus: [{ cle: '5-p2', logement: '5 rue _TEST', nom: '_TEST Martin', a: ['martin@exemple.test'], echeance: '2026-12-18', ...(quinze ? { biens: 2 } : {}) }],
    ignores: [{ cle: '6-p3', logement: '6 rue _TEST', nom: '_TEST Roux', motif: 'adresse e-mail manquante' }], passages: [{ jour: '2026-12-03', sorte: 'interrupteur_coupe', envoyes: 0, ignores: 1, le: '03/12/2026 09:05' }] },
  alerte: { interrupteur: inter, prevues: [], passages: [] } });
beforeEach(() => {
  posts = []; relancesAjoutees = []; ajoutesAvant = []; relancesActivesLues = false; modelesEnPlus = []; premierLu = false; chainesLues = null; biblioLue = false; modulesLus = {}; annoncerModulesModifies();
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push({ url, corps });
      if (url.includes('/api/admin/suivis/modules')) { modulesLus[String(corps.module)] = { actif: corps.actif === true, poseLe: '04/12/2026 16:00', posePar: '_TEST a.jorel' };
        return { ok: true, status: 200, json: async () => ({ etat: 'ok' }) } as unknown as Response; }
      return { ok: true, status: 200, json: async () => (corps.action === 'reglages' ? { etat: 'ok', changements: 1, reglages: { ...reglagesParDefaut(corps.suivi as CleSuiviReglable), joursAvant: 30 } } : { etat: 'ok' }) } as unknown as Response;
    }
    // 🔴 (03/12/2026) la carte « Modèles de mail du suivi »
    if (init?.method !== 'POST' && url.includes('modelesSuivi=')) return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { disponible: true, cas: '_TEST Durand — 7 rue _TEST',
      champs: [{ cle: 'adresse_bien', libelle: 'Adresse du bien' }], menu: ['rappel'],
      modeles: [{ cle: 'rappel', nom: 'Rappel d’entretien', reserve: 'rappel', libelleReserve: 'Rappels — date non dépassée', origine: 'systeme', pour: 'locataire', modifie: false,
        badges: ['Premier mail', 'Relance', 'Envoi manuel'], gabarit: { objet: 'Entretien à prévoir — {adresse_bien}', corps: 'Bonjour {adresse_bien}' }, apercu: { objet: 'Entretien à prévoir — 7 rue _TEST', texte: 'Bonjour 7 rue _TEST' }, versions: [] }, ...modelesEnPlus] } }) } as unknown as Response;
    // 🔴 (04/12/2026) la route des modules (l'interrupteur « Actif / Inactif », le mode d'automatisation) : la même que l'écran du suivi
    if (url.includes('/api/admin/suivis/modules')) return ok({ disponible: true, peutModifier: true,
      modules: Object.fromEntries(['vingt_pourcent', 'entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'].map((k) => [k, { ...(modulesLus[k] ?? { actif: true, poseLe: null, posePar: null }), journal: [] }])),
      automatisation: Object.fromEntries(['entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'].map((k) => [k, { premier: premierLu, relances: relancesActivesLues }])) });
    const m = /reglagesSuivi=(\w+)/.exec(url);
    if (m !== null) {
      const c = m[1] as CleSuiviReglable; const r = { ...reglagesParDefaut(c), relancesActives: relancesActivesLues, relances: [...reglagesParDefaut(c).relances, ...relancesAjoutees], ...(chainesLues !== null ? { chaines: chainesLues } : {}) };
      return ok({ disponible: true, reglages: r, defauts: r, menu: r.relances.map((x) => ({ cle: x.modele, libelle: x.modele })), relancables: [],
        relances: { disponible: true, actives: false, jour: '2026-12-04', relances: [{ cle: '5-p2:p2', logement: '5 rue _TEST', nom: '_TEST Martin', a: ['martin@exemple.test'], rang: 1, modele: 'Rappel', origine: 'Rappel', dernier: '2026-11-20' }], arrets: [], ignores: [] },
        envois: [{ le: '03/12/2026 09:06', jour: '2026-12-03', sorte: 'premier', rang: null, raison: null, modele: 'rappel', logement: '5 rue _TEST', personne: 'p2' }],
        journal: [{ le: '03/12/2026 10:00', libelle: 'Premier mail : jours avant l’échéance', ancienne: '15', nouvelle: '20', par: 'a.jorel@sansvisavis.com' }], permisChaines: permisDe(c), categories: configDeDepart(c) });
    }
    if (url.includes('rappelsEntretien=')) return ok({ disponible: true, interrupteur: { actif: premierLu, poseLe: null, posePar: null }, jour: '2026-12-04', reglages: reglagesParDefaut('entretiens'),
      rappels: [], ignores: [{ cle: '8-2', logement: '8 rue _TEST', locataire: '_TEST Petit', raison: 'date_depassee', entretiens: ['Chaudière'], motif: 'date anniversaire dépassée : le modèle « Entretien dépassé — urgence » est à envoyer à la main' }], passages: [] });
    if (url.includes('alertesEntretien=')) return ok({ disponible: true, interrupteur: { actif: false, poseLe: null, posePar: null }, jour: '2026-12-04', destinataire: 'gestion@criterimmo.fr', alertes: [], passages: [], cadence: 15 });
    if (url.includes('alertesDateEntretien=')) return ok({ disponible: true, actif: true, poseLe: null, posePar: null, journal: [] });
    if (url.includes('apercuSuivi=taxe_fonciere')) return ok(annuel(true));
    if (url.includes('apercuSuivi=')) return ok(annuel(false));
    // 🔴 (04/12/2026) la bibliothèque du suivi (l'aperçu d'une catégorie changée) : servie seulement par les épreuves qui la demandent
    if (biblioLue && url.includes('bibliothequeSuivi=')) return ok({ suivi: /bibliothequeSuivi=(\w+)/.exec(url)![1], modeles: [] });
    throw new Error(`lecture non prévue : ${url}`);
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };
const monter = async (suivi: AdresseSuivi, onSuivi: (s: AdresseSuivi) => void = () => undefined) => { await act(async () => { root.render(createElement(OngletSuivis, { suivi, onSuivi })); }); await calmer(); };
const cartes = () => [...container.querySelectorAll('[data-carte-suivi]')].map((c) => c.getAttribute('data-carte-suivi'));
// (le texte du titre, sans le picto « i » de sa bulle)
/** 🔴 (04/12/2026) le nom d'un modèle de la chaîne, sans son cartouche de catégorie */
const sansCartouche = (x: Element): string => { const y = x.cloneNode(true) as HTMLElement; y.querySelectorAll('[data-cartouche-categorie]').forEach((c) => c.remove()); return y.textContent ?? ''; };
const titres = () => [...container.querySelectorAll('.pls-titre')].map((t) => { const x = t.cloneNode(true) as HTMLElement; x.querySelectorAll('.svv-pil-ib, .svv-pil-ib-btn, .pls-pli-resume, .pls-pli-triangle').forEach((b) => b.remove()); return x.textContent; });

describe('🔴🔴 un sous-onglet par suivi, chacun sa page', () => {
  it('les quatre suivis recensés, dans l’ordre ; le clic change de sous-onglet', async () => {
    const vus: string[] = [];
    await monter('entretiens', (s) => vus.push(s));
    expect([...container.querySelectorAll('[data-sous-suivi]')].map((b) => b.textContent)).toEqual(['Entretiens', 'Assurance locataire', 'Assurance PNO', 'Taxe foncière']);
    expect(container.querySelector('[data-sous-suivi="entretiens"]')?.getAttribute('aria-selected')).toBe('true');
    await act(async () => { (container.querySelector('[data-sous-suivi="taxe-fonciere"]') as HTMLButtonElement).click(); });
    expect(vus).toEqual(['taxe-fonciere']);
  });
  it.each(SOUS_ONGLETS_SUIVIS.map((x) => [x.adresse, x.cle] as const))('%s : les 6 cartes, dans l’ordre, chacune son titre ; puis les alertes d’avant', async (adresse, cle) => {
    await monter(adresse);
    expect(container.querySelectorAll('[data-page-suivi]')).toHaveLength(1);
    expect(container.querySelector('[data-page-suivi]')?.getAttribute('data-page-suivi')).toBe(cle);
    const attendues = ['premier', 'relances', 'modeles', 'echeances', 'apercu', 'ignores', 'journal', 'alertes', ...(cle === 'entretiens' ? ['alertes-date'] : [])];
    expect(cartes()).toEqual(attendues);
    expect(titres().slice(0, 7).map((t) => t?.replace(/^\d/, ''))).toEqual(['Envoi automatique du premier mail', 'Relances automatiques', 'Modèles de mail du suivi', 'Échéances et périodicité',
      cle === 'taxe_fonciere' ? 'Mails qui partiraient au prochain 15/09' : 'Mails qui partiraient au prochain passage', 'Ignorés au prochain passage', 'Journal des passages']);
  });
});

describe('🔴🔴 les cartes', () => {
  it('carte 1 : l’interrupteur d’avant, DÉSACTIVÉ (état conservé) ; J-x, créneau, jour ouvré suivant, modèle — les valeurs d’avant', async () => {
    await monter('assurance-locataire');
    expect(container.querySelector('[data-rps-rappel-interrupteur]')?.getAttribute('data-rps-rappel-interrupteur')).toBe('coupe');
    const v = (k: string) => (container.querySelector(`[data-reglage="${k}"]`) as HTMLInputElement).value;
    expect([v('joursAvant'), v('heureDebut'), v('heureFin')]).toEqual(['15', '9', '11']);
    expect((container.querySelector('[data-reglage="reportJourOuvre"]') as HTMLInputElement).checked).toBe(true);
    expect(container.querySelector('[data-reglage="modelePremier"]')).not.toBeNull();
  });
  it('carte 2 : relances DÉSACTIVÉES ; un bloc par CATÉGORIE de la frise enregistrée (ordre de lecture, mur à sa place), une piste par destinataire ; les mails avec délai et date d’exemple', async () => {
    await monter('entretiens');
    expect(container.querySelector('[data-rlc-interrupteur]')?.getAttribute('data-rlc-interrupteur')).toBe('coupe');
    expect(container.querySelectorAll('[data-reglage-relance]')).toHaveLength(0);
    // 🔴🔴 (Arno, 04/12/2026) les catégories temporelles, dans le sens du temps ; le mur entre « avant » et « après » ; pas les catégories d'état
    const ordre = [...container.querySelector('.chn-blocs')!.children].map((x) => (x.hasAttribute('data-chaine-mur') ? 'MUR' : x.getAttribute('data-categorie-relance')));
    expect(ordre).toEqual(['a_venir', 'alerte', 'MUR', 'depasse']);
    // 🔴🔴 (Arno, 04/12/2026) un sujet = un seul destinataire : UNE suite par catégorie (plus de pistes Locataire / Propriétaire parallèles)
    expect([...container.querySelectorAll('[data-categorie-relance="alerte"] [data-suite]')].map((x) => x.getAttribute('data-suite'))).toEqual(['alerte.commun']);
    expect(container.querySelectorAll('[data-categorie-relance="a_venir"] [data-piste-vide]')).toHaveLength(1);
    const mails = (bloc: string, pour: string) => [...container.querySelectorAll(`[data-suite="${bloc}.${pour}"] [data-chaine-etape]`)].map((x) => x.getAttribute('data-chaine-etape'));
    expect(mails('alerte', 'commun')).toEqual(['commun.0', 'commun.1']);
    // 🔴🔴 (04/12/2026) la chaîne = la bibliothèque : TOUS les modèles de relance — après le mur, l'urgence, la 2e relance, « Relance n°… »
    expect(mails('depasse', 'commun')).toEqual(['commun.2', 'commun.3', 'commun.4']);
    expect([...container.querySelectorAll('[data-chaine-etape] [data-modele-nom$=".locataire"]')].map(sansCartouche)).toEqual([
      'Relance — entretien à prévoir', 'Entretien dépassé — urgence', '2e relance — entretien dépassé', 'Relance n°… — entretien toujours non justifié']);
    // chaque mail : deux versions, chacune avec sa condition (locataire en place / sinon propriétaire)
    expect([...container.querySelectorAll('[data-chaine-etape="commun.2"] [data-version]')].map((x) => [x.getAttribute('data-version'), x.querySelector('.chn-condition')?.textContent])).toEqual([
      ['commun.2.locataire', 'Si un locataire est en place à la date anniversaire → au locataire'],
      ['commun.2.proprietaire', 'Sinon (bien vacant ou locataire sorti avant la date anniversaire) → au propriétaire']]);
    expect((container.querySelector('[data-reglage="chaine.commun.2.modeleProprietaire"]') as HTMLElement).getAttribute('data-valeur')).toBe('depasse');
    // l'œil « Voir le mail » à côté de chaque modèle (les deux versions)
    expect(container.querySelectorAll('[data-chaine-etape="commun.2"] [data-oeil]')).toHaveLength(2);
    // les ancrages : avant la date (le 1er), après le précédent, après la date (le 1er après le mur)
    expect(['0', '1', '2'].map((k) => container.querySelector(`[data-ancrage="commun.${k}"]`)?.textContent)).toEqual(['jours avant la date anniversaire', 'jours après le mail précédent', 'jours après la date anniversaire']);
    expect((container.querySelector('[data-reglage="chaine.commun.2.delaiJours"]') as HTMLInputElement).value).toBe('1');
    // la date d'exemple de chaque mail = celle du calendrier
    const cal = [...container.querySelectorAll('[data-chaine="commun"] [data-evenement]')].map((x) => x.textContent!.split(' — ')[0]);
    expect(['0', '1', '2'].map((k) => container.querySelector(`[data-date-exemple="commun.${k}"]`)?.textContent)).toEqual(cal.slice(0, 3).map((d) => `≈ ${d}`));
    expect(container.querySelector('[data-envois-total="commun"]')?.textContent).toBe('envois au total (le mail + 2 renvois)');
    expect(container.querySelector('[data-chaine-etape="commun.0"] [data-premier-mail]')?.textContent).toBe('Le premier mail (carte 1) : la version propriétaire du même modèle.');
    expect(sansCartouche(container.querySelector('[data-chaine-etape="commun.0"] [data-modele-fixe]')!)).toBe('Rappel d’entretien (propriétaire)');
    expect(container.querySelector('[data-bornes-periodicite]')).not.toBeNull();
    // 🔴 (vérification à l'écran, 03/12/2026) les champs ont leur bordure : on voit qu'ils se modifient
    expect(document.head.innerHTML + container.innerHTML).toContain('.pls-saisie{min-height:44px;border:1px solid var(--color-svv-line-strong)');
    // 🔴🔴 (Arno, 03/12/2026) UN seul style de saisie, sur TOUS les champs modifiables (nombres, dates, texte, menus) ; les valeurs affichées n'en ont pas
    const champs = [...container.querySelectorAll('[data-page-suivi] input:not([type="checkbox"]), [data-page-suivi] textarea, [data-page-suivi] .lch-champ')];
    expect(champs.length).toBeGreaterThan(10);
    expect(champs.filter((c) => !c.classList.contains('pls-saisie'))).toEqual([]);
    expect(container.querySelector('[data-phrase-chaine="commun"]')?.textContent).toBe('Au maximum 7 mails pour ce dossier par cycle : 1 « Rappel d’entretien », 1 « Relance — entretien à prévoir », 1 « Entretien dépassé — urgence », 1 « 2e relance — entretien dépassé », puis « Relance n°… — entretien toujours non justifié » et 2 renvois (tous les 15 jours). Tout s’arrête dès que le justificatif est enregistré.');
    expect((container.querySelector('[data-reglage="chaine.commun.0.delaiJours"]') as HTMLInputElement).value).toBe('45');
    expect(container.querySelectorAll('[data-erreur-champ]')).toHaveLength(0);
  });
  it('🔴🔴 ① désactivé : ② GRISÉ, avec « Activez d’abord l’envoi automatique du premier mail. » ; rien ne s’envoie', async () => {
    await monter('assurance-pno');
    expect((container.querySelector('[data-rlc-bascule]') as HTMLInputElement).disabled).toBe(true);
    expect(container.querySelector('[data-relances-grise]')?.textContent).toBe('Activez d’abord l’envoi automatique du premier mail.');
    expect(posts).toEqual([]);
  });
  it('🔴🔴 désactiver ① alors que ② est activé : l’avertissement « Les relances automatiques seront aussi désactivées. » avant', async () => {
    premierLu = true; relancesActivesLues = true;
    await monter('assurance-pno');
    expect(container.querySelector('[data-relances-grise]')).toBeNull();
    await act(async () => { (container.querySelector('[data-rps-rappel-bascule]') as HTMLInputElement).click(); }); await calmer();
    expect(container.querySelector('[data-rps-rappel-confirmer]')?.textContent).toMatch(/^Les relances automatiques seront aussi désactivées\. /);
    await act(async () => { (container.querySelector('[data-rps-rappel-annuler]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([]);
  });
  it('l’interrupteur des relances (① activé) : activer demande une confirmation ; « Annuler » ne pose rien ; « Activer » l’envoie', async () => {
    premierLu = true;
    await monter('assurance-pno');
    expect(container.querySelector('[data-relances-grise]')).toBeNull();
    await act(async () => { (container.querySelector('[data-rlc-bascule]') as HTMLInputElement).click(); }); await calmer();
    expect(container.querySelector('[data-rlc-confirmer]')?.textContent).toContain('RÉELLEMENT');
    await act(async () => { (container.querySelector('[data-rlc-annuler]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([]);
    await act(async () => { (container.querySelector('[data-rlc-bascule]') as HTMLInputElement).click(); }); await calmer();
    await act(async () => { (container.querySelector('[data-rlc-valider]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ url: '/api/admin/location/suivis', corps: { action: 'relances-interrupteur', suivi: 'assurance_pno', actif: true } }]);
  });
  it('« Enregistrer » envoie TOUS les réglages du suivi ; le message dit le changement', async () => {
    await monter('entretiens');
    const champ = container.querySelector('[data-reglage="joursAvant"]') as HTMLInputElement;
    await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!; set.call(champ, '30'); champ.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { (container.querySelector('[data-enregistrer-reglages="premier"]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toHaveLength(1);
    expect(posts[0].corps).toMatchObject({ action: 'reglages', suivi: 'entretiens', reglages: { joursAvant: 30, heureDebut: 9, heureFin: 11, reportJourOuvre: true, modelePremier: 'rappel' } });
    expect(container.querySelector('[data-message-reglages="premier"]')?.textContent).toBe('Réglages enregistrés (1 changement, au journal).');
  });
  it('cartes 4 à 6 : l’aperçu (et les relances, « Relance n°k »), les ignorés (la raison en rouge), le journal (premiers envois, relances, réglages)', async () => {
    await monter('assurance-locataire');
    expect(container.querySelector('[data-carte-suivi="apercu"]')?.textContent).toContain('Mails qui partiraient au prochain passage — le 04/12/2026 (si l’envoi était activé)');
    expect(container.querySelector('[data-apercu-relance]')?.textContent).toContain('Relance n°1');
    expect(container.querySelector('[data-carte-suivi="ignores"] .rpe-raison')?.textContent).toBe('adresse e-mail manquante');
    const j = container.querySelector('[data-carte-suivi="journal"]')!.textContent;
    expect(j).toContain('Premiers envois : Interrupteur coupé : aucun envoi');
    expect(j).toContain('Premier envoi · 5 rue _TEST');
    expect(j).toContain('Premier mail : jours avant l’échéance : 15 → 20 par a.jorel@sansvisavis.com');
  });
  it('Entretiens, carte 5 : la date anniversaire dépassée, en rouge — « Entretien dépassé — urgence » à envoyer à la main', async () => {
    await monter('entretiens');
    expect(container.querySelector('[data-rpe-ignore="date_depassee"] .rpe-raison')?.textContent).toContain('« Entretien dépassé — urgence » est à envoyer à la main');
  });
  it('taxe foncière, carte 3 : l’échéance (15/10), la fenêtre « Alerte » (30), le lancement ; carte 1 : le mail du 15 septembre', async () => {
    await monter('taxe-fonciere');
    expect((container.querySelector('[data-reglage="echeanceMoisJour"]') as HTMLInputElement).value).toBe('15/10');
    expect((container.querySelector('[data-reglage="joursFenetre"]') as HTMLInputElement).value).toBe('30');
    expect((container.querySelector('[data-reglage="lancement"]') as HTMLInputElement).value).toBe('2026-12-02');
    expect(container.querySelector('[data-carte-suivi="premier"]')?.textContent).toContain('Mail automatique du 15 septembre');
    // 🔴 (vérification à l'écran, 03/12/2026) la taxe foncière n'a pas de périodicité : pas de bornes de périodicité ; les Entretiens, si
    expect(container.querySelector('[data-bornes-periodicite]')).toBeNull();
  });
});

describe('🔴🔴 les adresses : un sous-onglet par adresse ; les anciennes redirigées', () => {
  it('?parametres=suivis&suivi=… : le sous-onglet ; ?parametres=entretiens → suivis/entretiens ; ?parametres=suivis seul → suivis/assurance-locataire', () => {
    expect(adresseSuivis('suivis', 'assurance-pno')).toEqual({ suivi: 'assurance-pno', redirige: false });
    expect(adresseSuivis('entretiens', null)).toEqual({ suivi: 'entretiens', redirige: true });
    expect(adresseSuivis('suivis', null)).toEqual({ suivi: 'assurance-locataire', redirige: true });
    expect(adresseSuivis('suivis', 'inconnu')).toEqual({ suivi: 'assurance-locataire', redirige: true });
    expect(adresseSuivis('apporteurs', null)).toBeNull();
    expect(lireEtatModale('?parametres=suivis&suivi=taxe-fonciere')).toMatchObject({ onglet: 'suivis', suivi: 'taxe-fonciere' });
  });
  it('l’ancienne adresse de la modale sur Outils de suivi → la page, au bon sous-onglet', () => {
    expect(adressePageDepuisModale({ parametres: 'entretiens' })).toBe('/admin/location/outils/parametres?onglet=suivis&suivi=entretiens');
    expect(adressePageDepuisModale({ parametres: 'suivis' })).toBe('/admin/location/outils/parametres?onglet=suivis&suivi=assurance-locataire');
    expect(adressePageDepuisModale({ parametres: 'suivis', suivi: 'assurance-pno' })).toBe('/admin/location/outils/parametres?onglet=suivis&suivi=assurance-pno');
  });
});

describe('🔴🔴 (Arno, 04/12/2026) carte 2 : ajouter, retirer, réordonner un mail dans sa catégorie ; le contrôle « hors de sa catégorie »', () => {
  it('🔴🔴 (Arno, 04/12/2026) la chaîne = la bibliothèque : chaque mail EST un modèle (son nom, l’œil — plus de menu ni de « ✕ ») ; ◀ ▶ dans la catégorie ; la bulle « i »', async () => {
    await monter('entretiens');
    expect(container.querySelectorAll('[data-chaine-retirer]')).toHaveLength(0);
    // le premier mail garde le menu de la carte 1 ; les relances : leur nom, pas de menu
    expect(container.querySelector('[data-reglage="chaine.commun.0.modele"]')).not.toBeNull();
    expect(container.querySelector('[data-reglage="chaine.commun.1.modele"]')).toBeNull();
    expect(container.querySelectorAll('[data-chaine-etape="commun.1"] [data-oeil]')).toHaveLength(2);
    // ◀ : « 2e relance » passe avant l'urgence (même catégorie) ; la répétition reste sur le dernier
    await act(async () => { (container.querySelector('[data-chaine-avant="commun.3"]') as HTMLButtonElement).click(); }); await calmer();
    // 🔴🔴 (Arno, 04/12/2026) l'urgence (1 jour après le précédent) tombe à moins de 7 jours de la 2e relance : l'écart minimum le signale sous son délai
    expect(container.querySelector('[data-erreur-champ="chaine.commun.3.delaiJours"]')?.textContent).toBe('Au moins 7 jours entre deux mails automatiques : celui-ci partirait 1 jour après le précédent.');
    await saisir('chaine.commun.3.delaiJours', '15'); await calmer();
    expect(container.querySelector('[data-phrase-chaine="commun"]')?.textContent).toContain('1 « 2e relance — entretien dépassé », 1 « Entretien dépassé — urgence », puis « Relance n°… — entretien toujours non justifié » et 2 renvois');
    expect((container.querySelector('[data-chaine-avant="commun.1"]') as HTMLButtonElement).disabled).toBe(true);
    expect((container.querySelector('[data-chaine-avant="commun.2"]') as HTMLButtonElement).disabled).toBe(true);
    // la bulle « i » : comment sortir un modèle de la chaîne sans le supprimer
    const bulle = container.querySelector('[data-carte-suivi="relances"] .pls-titre .svv-pil-ib-btn') as HTMLButtonElement;
    await act(async () => { bulle.click(); });
    expect(container.querySelector('[data-carte-suivi="relances"] .svv-pil-ib-bulle')?.textContent).toContain('changez sa catégorie en « Suite à un appel »');
    expect(posts).toEqual([]);
  });
  it('« + Nouveau modèle de relance » : la création s’ouvre dans la bibliothèque, catégorie du côté du mur posée ; rien n’est envoyé', async () => {
    await monter('entretiens');
    const plus = container.querySelector('[data-chaine-plus="commun.depasse"]') as HTMLButtonElement;
    expect(plus.textContent).toBe('+ Nouveau modèle de relance');
    await act(async () => { plus.click(); }); await calmer();
    const f = container.querySelector('[data-modele-edition="nouveau"]') as HTMLElement;
    expect(f).not.toBeNull();
    expect((f.querySelector('[data-modele-champ="reserve"]') as HTMLElement).getAttribute('data-valeur')).toBe('urgence');
    expect((f.querySelector('[data-modele-champ="pour"]') as HTMLElement).getAttribute('data-valeur')).toBe('locataire');
    expect(posts).toEqual([]);
  });
  it('🔴 version « propriétaire » MANQUANTE : signalée en orange (« version propriétaire manquante — créer »), sans bloquer « Enregistrer »', async () => {
    ajoutesAvant = [{ cle: 'perso_4', libelle: '_TEST modèle ajouté' }];
    const d = reglagesParDefaut('entretiens').chaines[0];
    chainesLues = [{ ...d, etapes: [d.etapes[0], d.etapes[1], { modele: 'perso_4', delaiJours: 15, envois: 1, categorie: 'alerte' }, ...d.etapes.slice(2)] }];
    await act(async () => { root.render(createElement(Pied)); }); await calmer();
    expect(container.querySelector('[data-version-manquante="commun.2"]')?.textContent).toBe('version propriétaire manquante — créer');
    expect(container.querySelector('[data-erreur-champ="chaine.commun.2.modeleProprietaire"]')).toBeNull();
    await saisir('chaine.commun.5.envois', '4'); await calmer();
    expect(boutonPied().disabled).toBe(false);
    // « créer » ouvre la création d'un modèle PROPRIÉTAIRE de la même catégorie
    await act(async () => { (container.querySelector('[data-creer-version="commun.2"]') as HTMLButtonElement).click(); }); await calmer();
    expect((container.querySelector('[data-modele-edition="nouveau"] [data-modele-champ="pour"]') as HTMLElement).getAttribute('data-valeur')).toBe('proprietaire');
  });
  it('🔴 un nouveau PREMIER MAIL (carte 1) réaligne la chaîne : la relance devenue premier mail en sort, l’ancien premier mail y rentre à sa place', async () => {
    await monter('entretiens');
    const liste = container.querySelector('[data-reglage="modelePremier"]') as HTMLButtonElement;
    await act(async () => { liste.click(); }); await calmer();
    await act(async () => { (container.querySelector('[data-option="relance"]') as HTMLElement).click(); }); await calmer();
    expect(container.querySelector('[data-phrase-chaine="commun"]')?.textContent).toContain('1 « Relance — entretien à prévoir », 1 « Rappel d’entretien », 1 « Entretien dépassé — urgence »');
    expect(Object.keys(container.querySelectorAll('[data-erreur-champ^="chaine.commun"]'))).toHaveLength(0);
  });
  it('un mail dont la date tombe HORS de sa catégorie : en rouge sous le mail, « Enregistrer » grisé', async () => {
    await act(async () => { root.render(createElement(Pied)); }); await calmer();
    await saisir('chaine.commun.1.delaiJours', '50'); await calmer();
    expect(container.querySelector('[data-erreur-champ="chaine.commun.1.categorie"]')?.textContent).toMatch(/^Ce mail partirait le \d+(er)? \S+, donc dans « Entretien dépassé », pas dans « Alerte \/ À faire »\.$/);
    expect(boutonPied().disabled).toBe(true);
    expect(posts).toEqual([]);
  });
});

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) « J'ai modifié « Nombre maximum de relances » et rien n'a changé […] on ne voit qu'un bouton « Annuler » » : le bouton
 * « Enregistrer » du PIED de la modale (actif dès qu'une valeur a changé), « Enregistré ✓ » ensuite ; la phrase suit la saisie ; les valeurs refusées
 * sous le champ. Le pied est simulé comme ParametresLocation le pose (le contexte `PiedSuivisCtx`). ══
 */
function Pied() {
  const [p, setP] = useState<EtatPiedSuivis | null>(null);
  return createElement(PiedSuivisCtx.Provider, { value: setP },
    createElement(OngletSuivis, { suivi: 'entretiens', onSuivi: () => undefined }),
    createElement('footer', null,
      p?.message != null ? createElement('p', { 'data-pied-suivis-message': '' }, p.message.texte) : null,
      p !== null ? createElement('button', { type: 'button', onClick: p.enregistrer, disabled: p.envoi || !p.disponible || !p.modifie || p.erreurs > 0, 'data-enregistrer-suivis': '' }, 'Enregistrer') : null));
}
const saisir = async (k: string, v: string) => {
  const champ = container.querySelector(`[data-reglage="${k}"]`) as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(champ, v); champ.dispatchEvent(new Event('input', { bubbles: true })); });
};
const phrase = (m: string) => container.querySelector(`[data-phrase-relance="${m}"]`)?.textContent;
const boutonPied = () => container.querySelector('[data-enregistrer-suivis]') as HTMLButtonElement;

describe('🔴🔴 (Arno, 03/12/2026 ; la chaîne, 04/12/2026) les réglages des relances : enregistrés, et Arno le VOIT', () => {
  it('le pied : « Enregistrer » inactif tant que rien n’a changé, actif dès qu’une valeur change ; il envoie TOUS les réglages (les chaînes comprises) ; « Enregistré ✓ »', async () => {
    await act(async () => { root.render(createElement(Pied)); }); await calmer();
    expect(boutonPied().disabled).toBe(true);
    await saisir('chaine.commun.4.envois', '5'); await calmer();
    expect(boutonPied().disabled).toBe(false);
    await act(async () => { boutonPied().click(); }); await calmer();
    expect(posts).toHaveLength(1);
    expect(posts[0].corps).toMatchObject({ action: 'reglages', suivi: 'entretiens' });
    const ch = (posts[0].corps.reglages as { chaines: { pour: string; etapes: { modele: string; envois: number | null }[] }[] }).chaines;
    expect(ch.find((x) => x.pour === 'commun')?.etapes.map((e) => `${e.modele}:${e.envois}`)).toEqual(['rappel:1', 'relance:1', 'depasse:1', 'depasse_2:1', 'depasse_n:5']);
    expect(container.querySelector('[data-pied-suivis-message]')?.textContent).toBe('Enregistré ✓ — 1 changement, au journal des réglages.');
    // la relecture : la saisie reprend les réglages RENDUS par le serveur (ceux enregistrés en base)
    expect((container.querySelector('[data-reglage="joursAvant"]') as HTMLInputElement).value).toBe('30');
  });
  it('la phrase-résumé suit IMMÉDIATEMENT la saisie ; « sans limite » : la phrase du plafond sous la case', async () => {
    await monter('entretiens');
    const ph = () => container.querySelector('[data-phrase-chaine="commun"]')?.textContent;
    await saisir('chaine.commun.4.envois', '1');
    expect(ph()).toBe('Au maximum 5 mails pour ce dossier par cycle : 1 « Rappel d’entretien », 1 « Relance — entretien à prévoir », 1 « Entretien dépassé — urgence », 1 « 2e relance — entretien dépassé », puis « Relance n°… — entretien toujours non justifié ». Tout s’arrête dès que le justificatif est enregistré.');
    await saisir('chaine.commun.1.envois', '2');
    expect(ph()).toContain('Au maximum 6 mails');
    await act(async () => { (container.querySelector('[data-reglage="chaine.commun.sansLimite"]') as HTMLInputElement).click(); }); await calmer();
    expect(ph()).toBe('Pour ce dossier, à chaque cycle : 1 « Rappel d’entretien », 2 « Relance — entretien à prévoir », 1 « Entretien dépassé — urgence », 1 « 2e relance — entretien dépassé », puis « Relance n°… — entretien toujours non justifié » renvoyé tous les 15 jours jusqu’au justificatif, dans la limite du plafond de 6 mails sur 60 jours. Tout s’arrête dès que le justificatif est enregistré.');
    expect(container.querySelector('[data-phrase-sans-limite]')?.textContent).toBe('Le plafond de 6 mails sur 60 jours s’applique toujours ; augmentez-le si vous voulez relancer davantage.');
    expect(container.querySelector('[data-reglage="chaine.commun.4.envois"]')).toBeNull();
    // l'autre chaîne ne bouge pas
  });
  it('le signe « - » et la virgule ne s’écrivent même pas dans ces champs (le champ numérique les ignore) : « -2 » reste « 2 », « 2,5 » devient « 25 », refusé', async () => {
    await monter('entretiens');
    await saisir('chaine.commun.1.envois', '-2');
    expect((container.querySelector('[data-reglage="chaine.commun.1.envois"]') as HTMLInputElement).value).toBe('2');
    await saisir('chaine.commun.1.envois', '2,5');
    expect((container.querySelector('[data-reglage="chaine.commun.1.envois"]') as HTMLInputElement).value).toBe('25');
    expect(container.querySelector('[data-erreur-champ="chaine.commun.1.envois"]')?.textContent).toBe('Entre 1 et 20.');
  });
  it.each([['', 'Valeur obligatoire.'], ['21', 'Entre 1 et 20.']])(
    'la valeur « %s » est refusée sous le champ (« %s ») ; rien n’est envoyé ; le pied reste inactif', async (v, texte) => {
      await act(async () => { root.render(createElement(Pied)); }); await calmer();
      await saisir('chaine.commun.1.envois', v); await calmer();
      expect(container.querySelector('[data-erreur-champ="chaine.commun.1.envois"]')?.textContent).toBe(texte);
      expect(boutonPied().disabled).toBe(true);
      // le bouton de la carte non plus n'envoie rien
      await act(async () => { (container.querySelector('[data-enregistrer-reglages="relances"]') as HTMLButtonElement).click(); }); await calmer();
      expect(posts).toEqual([]);
      expect(container.querySelector('[data-message-reglages="relances"]')?.textContent).toBe('Rien n’est enregistré : corrigez d’abord les valeurs signalées en rouge.');
    });
  it('tous les champs numériques de l’onglet ont leur message de refus (délai d’une étape, jours avant, créneau…)', async () => {
    await monter('entretiens');
    await saisir('chaine.commun.2.delaiJours', '0'); await saisir('joursAvant', '400'); await saisir('heureDebut', '');
    // « jours avant » est aussi le délai de la 1re étape : son refus s'affiche sous les deux champs
    expect([...new Set([...container.querySelectorAll('[data-erreur-champ]')].map((x) => x.getAttribute('data-erreur-champ')))].sort()).toEqual(['chaine.commun.2.delaiJours', 'heureDebut', 'joursAvant']);
  });
});

describe('🔴🔴 (Arno, 03/12/2026, 545 ; la chaîne, 04/12/2026) le plafond et le calendrier d’exemple de la carte « Relances automatiques »', () => {
  it('le plafond 6 / 60 ; le calendrier de chaque chaîne recalculé à la frappe, AVANT Enregistrer — les envois retenus barrés « plafond atteint »', async () => {
    await monter('entretiens');
    const c = container.querySelector('[data-carte-suivi="relances"]') as HTMLElement;
    expect((c.querySelector('[data-reglage="plafondMails"]') as HTMLInputElement).value).toBe('6');
    expect((c.querySelector('[data-reglage="plafondJours"]') as HTMLInputElement).value).toBe('60');
    expect(c.querySelector('[data-reglages-plafond]')?.textContent).toContain('mails par destinataire sur');
    const cal = () => c.querySelector('[data-chaine="commun"] [data-calendrier]') as HTMLElement;
    expect(cal().textContent).toContain('Exemple pour une date anniversaire au 15 mars');
    expect([...cal().querySelectorAll('[data-evenement]')].map((x) => x.textContent?.replace(/^\d+(er)? \S+ — /, ''))).toEqual([
      '① Rappel d’entretien (propriétaire : Rappel d’entretien (propriétaire))', '② Relance — entretien à prévoir (propriétaire : Relance — entretien à prévoir (propriétaire))',
      '③ Entretien dépassé — urgence (propriétaire : Entretien dépassé — urgence (propriétaire))', '④ 2e relance — entretien dépassé (propriétaire : 2e relance — entretien dépassé (propriétaire))',
      '⑤ Relance n°… — entretien toujours non justifié (propriétaire : Relance n°… — entretien toujours non justifié (propriétaire))',
      '⑤ Relance n°… — entretien toujours non justifié (propriétaire : Relance n°… — entretien toujours non justifié (propriétaire)) (renvoi 1)',
      '⑤ Relance n°… — entretien toujours non justifié (propriétaire : Relance n°… — entretien toujours non justifié (propriétaire)) (renvoi 2)']);
    expect(cal().querySelectorAll('[data-evenement="plafond"]')).toHaveLength(0);
    await saisir('plafondMails', '2');
    expect(cal().querySelectorAll('[data-evenement="plafond"]').length).toBeGreaterThan(0);
    expect(cal().querySelector('[data-evenement="plafond"]')?.textContent).toContain('plafond atteint');
    expect(cal().querySelector('[data-evenement="plafond"] s')).not.toBeNull();
    await saisir('plafondMails', '0');
    expect(container.querySelector('[data-erreur-champ="plafondMails"]')).not.toBeNull();
    expect(container.querySelector('[data-chaine="commun"] [data-calendrier="invalide"]')).not.toBeNull();
  });
});

describe('🔴🔴 (Arno, 04/12/2026) le mode d’automatisation en tête de page ; les badges des modèles suivent la saisie, sans rechargement', () => {
  it('en tête : « Manuel » (① et ② désactivés) ; ① activé : « Semi-auto — premier mail auto » ; ① et ② : « Automatique »', async () => {
    await monter('entretiens');
    expect(container.querySelector('[data-page-suivi="entretiens"] .pls-tete [data-mode-auto] .bmo-mot')?.textContent).toBe('Manuel');
    act(() => { root.unmount(); }); root = createRoot(container); premierLu = true; annoncerModulesModifies();
    await monter('assurance-pno');
    expect(container.querySelector('[data-page-suivi] .pls-tete [data-mode-auto] .bmo-mot')?.textContent).toBe('Semi-auto — premier mail auto');
    act(() => { root.unmount(); }); root = createRoot(container); relancesActivesLues = true; annoncerModulesModifies();
    await monter('assurance-pno');
    expect(container.querySelector('[data-page-suivi] .pls-tete [data-mode-auto] .bmo-mot')?.textContent).toBe('Automatique');
  });
  it('① et ② activés : « Relance — entretien à prévoir » (propriétaire) porte « Envoi auto » ; remplacé comme version propriétaire (pas encore enregistré) : « Envoi manuel (non enregistré) », sans relecture', async () => {
    relancesActivesLues = true; premierLu = true;
    modelesEnPlus = [{ cle: 'p_relance', nom: 'Relance — entretien à prévoir (propriétaire)', reserve: 'rappel', libelleReserve: 'Rappels — date non dépassée', origine: 'systeme', pour: 'proprietaire', modifie: false,
      badges: ['Relance', 'Envoi manuel'], gabarit: { objet: 'R', corps: 'R' }, apercu: null, versions: [] }];
    await monter('entretiens');
    const badges = (cle: string) => [...container.querySelectorAll(`[data-modele="${cle}"] [data-badge]`)].map((b) => b.textContent);
    expect([badges('rappel'), badges('p_relance')]).toEqual([['Premier mail', 'Envoi auto'], ['Relance', 'Envoi auto']]);
    const lectures = (global.fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    await act(async () => { (container.querySelector('[data-reglage="chaine.commun.1.modeleProprietaire"]') as HTMLButtonElement).click(); }); await calmer();
    await act(async () => { (container.querySelector('[data-option="demande"]') as HTMLElement).click(); }); await calmer();
    expect(badges('p_relance')).toEqual(['Envoi manuel (non enregistré)']);
    expect((global.fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(lectures);
    expect(posts).toEqual([]);
  });
});


describe('🔴🔴 (Arno, 04/12/2026) changer la catégorie d’un modèle d’origine : le même aperçu avant « Enregistrer »', () => {
  it('« Suite à un appel » choisie dans la fenêtre du modèle : la chaîne de la carte 2 la montre SANS lui (non enregistré), les badges suivent, la fenêtre le dit ; « Annuler » : tout revient — rien n’est envoyé', async () => {
    biblioLue = true; signalerModelesModifies();
    modelesEnPlus = [{ cle: 'relance', nom: 'Relance — entretien à prévoir', reserve: 'rappel', libelleReserve: 'Rappels — date non dépassée', origine: 'systeme', pour: 'locataire', modifie: false,
      badges: ['Relance', 'Envoi manuel'], gabarit: { objet: 'R', corps: 'R' }, apercu: null, versions: [] }];
    await monter('entretiens');
    const phrase = () => container.querySelector('[data-phrase-chaine="commun"]')?.textContent ?? '';
    const badges = () => [...container.querySelectorAll('[data-modele="relance"] [data-badge]')].map((b) => b.textContent);
    expect(phrase()).toContain('« Relance — entretien à prévoir »');
    await act(async () => { (container.querySelector('[data-modele="relance"] [data-modele-action="modifier"]') as HTMLButtonElement).click(); }); await calmer();
    await act(async () => { (container.querySelector('[data-modele-edition="relance"] [data-modele-champ="reserve"]') as HTMLButtonElement).click(); }); await calmer();
    await act(async () => { (container.querySelector('[data-modele-edition="relance"] [data-option="appel"]') as HTMLElement).click(); }); await calmer();
    expect(container.querySelector('[data-apercu-chaine-categorie]')?.textContent).toContain('Aperçu, non enregistré');
    expect(phrase()).not.toContain('« Relance — entretien à prévoir »');
    expect(container.querySelector('[data-apercu-categorie]')?.textContent).toBe('Aperçu (non enregistré) : ce modèle sort de la chaîne de relances (envoi manuel uniquement). Voir la carte 2 « Relances automatiques ».');
    expect(badges()).toEqual(['Envoi manuel']);
    expect(container.querySelectorAll('[data-erreur-champ^="chaine.commun"]')).toHaveLength(0);
    await act(async () => { (container.querySelector('[data-modele-annuler]') as HTMLButtonElement).click(); }); await calmer();
    expect(container.querySelector('[data-apercu-chaine-categorie]')).toBeNull();
    expect(phrase()).toContain('« Relance — entretien à prévoir »');
    expect(badges()).toEqual(['Relance', 'Envoi manuel']);
    expect(posts).toEqual([]);
    biblioLue = false; signalerModelesModifies();
  });
});

describe('🔴🔴 (Arno, 04/12/2026) cartes 5, 6 et 7 repliées par défaut', () => {
  it.each(SOUS_ONGLETS_SUIVIS.map((x) => [x.adresse] as const))('%s : repliées sur une ligne (numéro, titre, résumé, triangle) ; un clic déplie, contenu inchangé ; un second replie ; les autres cartes dépliées', async (adresse) => {
    await monter(adresse);
    for (const donnee of ['apercu', 'ignores', 'journal']) {
      const carte = container.querySelector(`[data-carte-suivi="${donnee}"]`)!;
      const bouton = carte.querySelector(`[data-plier-carte="${donnee}"]`) as HTMLButtonElement;
      const corps = carte.querySelector('.pls-corps-carte') as HTMLElement;
      expect([carte.hasAttribute('data-repliee'), bouton.getAttribute('aria-expanded'), corps.hidden, bouton.textContent?.includes('▶')]).toEqual([true, 'false', true, true]);
      expect(carte.querySelector(`[data-resume-carte="${donnee}"]`)?.textContent).not.toBe('');
      const contenu = corps.innerHTML; // rien n'est retiré : le contenu est là, masqué
      await act(async () => { bouton.click(); });
      expect([carte.hasAttribute('data-repliee'), bouton.getAttribute('aria-expanded'), corps.hidden, bouton.textContent?.includes('▼'), corps.innerHTML]).toEqual([false, 'true', false, true, contenu]);
      await act(async () => { bouton.click(); });
      expect(corps.hidden).toBe(true);
    }
    for (const donnee of ['premier', 'relances', 'modeles', 'echeances', 'alertes']) expect(container.querySelector(`[data-carte-suivi="${donnee}"]`)?.hasAttribute('data-repliee')).toBe(false);
  });
  it('les résumés : nombre de mails et de relances, d’ignorés, d’entrées du journal et de modifications', async () => {
    await monter('assurance-locataire');
    const resume = (d: string) => container.querySelector(`[data-resume-carte="${d}"]`)?.textContent;
    expect([resume('apercu'), resume('ignores'), resume('journal')]).toEqual(['1 mail, 1 relance', '1 ignoré', '2 entrées, 1 modification des réglages']);
  });
});

describe('🔴 une carte repliable qui porte une erreur ou une modification non enregistrée', () => {
  it('reste dépliée (la ligne ne la replie pas)', async () => {
    await act(async () => { root.render(createElement(Carte, { numero: 5, titre: '_TEST', donnee: 'essai', repliable: { resume: 'x', ouverteSi: true }, children: createElement('p', { 'data-contenu': '' }, 'contenu') })); });
    const bouton = container.querySelector('[data-plier-carte="essai"]') as HTMLButtonElement;
    expect([bouton.getAttribute('aria-expanded'), bouton.disabled, (container.querySelector('.pls-corps-carte') as HTMLElement).hidden]).toEqual(['true', true, false]);
  });
});

describe('🔴🔴 (Arno, 04/12/2026) le calendrier des relances, à l’écran', () => {
  const cartouches = (etape: Element) => [...etape.querySelectorAll('[data-cartouche-categorie], [data-pastille-champ]')].map((x) => x.textContent);
  it('un CARTOUCHE de catégorie sur CHAQUE mail de la chaîne (Assurance locataire) : « Avant date anniversaire » pour ① ②, « Après date anniversaire » pour ③ ④ ⑤', async () => {
    await monter('assurance-locataire');
    expect([...container.querySelectorAll('[data-chaine-etape]')].map(cartouches)).toEqual([['Avant date anniversaire'], ['Avant date anniversaire'],
      ['Après date anniversaire'], ['Après date anniversaire'], ['Après date anniversaire']]);
  });
  it('Entretiens : les DEUX versions de chaque mail (locataire et propriétaire), aux couleurs de la bibliothèque', async () => {
    await monter('entretiens');
    expect([...container.querySelectorAll('[data-chaine-etape]')].map(cartouches)).toEqual([
      ['Avant date anniversaire', 'Avant date anniversaire'], ['Avant date anniversaire', 'Avant date anniversaire'],
      ['Après date anniversaire', 'Après date anniversaire'], ['Après date anniversaire', 'Après date anniversaire'], ['Après date anniversaire', 'Après date anniversaire']]);
    const c = container.querySelector('[data-cartouche-categorie="chaine.commun.2.locataire"]') as HTMLElement;
    const b = container.querySelector('[data-cartouche-categorie="chaine.commun.1.locataire"]') as HTMLElement;
    expect(c.style.background).not.toBe(b.style.background); // deux couleurs : celles de la bibliothèque
  });
  it('Taxe foncière : « Avant l’échéance » / « Après l’échéance »', async () => {
    await monter('taxe-fonciere');
    expect([...container.querySelectorAll('[data-chaine-etape]')].map(cartouches)).toEqual([['Avant l’échéance'], ['Avant l’échéance'], ['Après l’échéance']]);
  });
  it('🔴 un mail « avant » le JOUR de la date : l’erreur sous son délai, « Enregistrer » grisé ; rien n’est envoyé', async () => {
    await act(async () => { root.render(createElement(Pied)); }); await calmer();
    await saisir('chaine.commun.1.delaiJours', '45'); await calmer();
    expect(container.querySelector('[data-erreur-champ="chaine.commun.1.delaiJours"]')?.textContent).toBe('Un mail « avant » part au plus tard la veille de la date anniversaire : celui-ci partirait le jour même.');
    expect(boutonPied().disabled).toBe(true);
    expect(posts).toEqual([]);
  });
  it('🔴 « Écart minimum entre deux mails automatiques : [7] jours » : le réglage ; un écart plus grand que des délais → l’erreur sous chacun, « Enregistrer » grisé ; hors bornes → l’erreur sous le champ', async () => {
    await act(async () => { root.render(createElement(Pied)); }); await calmer();
    const champ = container.querySelector('[data-reglage="ecartMinJours"]') as HTMLInputElement;
    expect(champ.value).toBe('7');
    expect(container.querySelector('[data-reglage-ecart]')?.textContent).toContain('Écart minimum entre deux mails automatiques :');
    await saisir('ecartMinJours', '20'); await calmer();
    expect(container.querySelector('[data-erreur-champ="chaine.commun.1.delaiJours"]')?.textContent).toBe('Au moins 20 jours entre deux mails automatiques : celui-ci partirait 15 jours après le précédent.');
    expect(container.querySelector('[data-erreur-champ="chaine.commun.renvoiJours"]')?.textContent).toBe('Au moins 20 jours entre deux mails automatiques : renvoyé tous les 15 jours.');
    expect(boutonPied().disabled).toBe(true);
    await saisir('ecartMinJours', '0'); await calmer();
    expect(container.querySelector('[data-erreur-champ="ecartMinJours"]')).not.toBeNull();
    await saisir('ecartMinJours', '10'); await calmer();
    expect(container.querySelectorAll('[data-erreur-champ]')).toHaveLength(0);
    expect(boutonPied().disabled).toBe(false);
    await act(async () => { boutonPied().click(); }); await calmer();
    expect((posts.at(-1) as unknown as { corps: { reglages: { ecartMinJours: number } } }).corps.reglages.ecartMinJours).toBe(10);
  });
});

describe('🔴🔴 (Arno, 04/12/2026) l’interrupteur « Actif / Inactif » du suivi dans Paramètres : le même que l’écran du suivi', () => {
  const tete = () => container.querySelector('[data-page-suivi] .pls-tete')!;
  const interrupteur = (racine: Element = tete()) => racine.querySelector('[data-interrupteur-module-etat]') as HTMLButtonElement;
  it('en tête, à droite du titre : le bouton de mode (menu des modes) puis l’interrupteur et sa mention — les MÊMES composants ; l’info-bulle « Prend effet immédiatement »', async () => {
    modulesLus = { assurance_locataire: { actif: true, poseLe: '01/12/2026 09:00', posePar: '_TEST a.jorel' } };
    await monter('assurance-locataire');
    expect(tete().querySelector('[data-bouton-mode="assurance_locataire"] .bmo-mot')?.textContent).toBe('Manuel');
    expect(tete().querySelector('[data-interrupteur-module="assurance_locataire"]')).not.toBeNull();
    expect(interrupteur().textContent).toBe('Actif');
    expect(tete().querySelector('[data-interrupteur-module-journal]')?.textContent).toBe('activé le 01/12/2026 09:00 par _TEST a.jorel');
    // l'ordre : le bouton de mode, puis l'interrupteur
    const enfants = [...tete().querySelectorAll('[data-bouton-mode], [data-interrupteur-module]')].map((x) => (x.hasAttribute('data-bouton-mode') ? 'mode' : 'interrupteur'));
    expect(enfants).toEqual(['mode', 'interrupteur']);
    expect(tete().querySelector('[data-interrupteur-module] .svv-pil-ib, [data-interrupteur-module] .svv-pil-ib-btn')).not.toBeNull();
    // le menu des modes : le même que l'écran du suivi
    await act(async () => { (tete().querySelector('[data-bouton-mode] button') as HTMLButtonElement).click(); });
    expect(tete().querySelectorAll('[data-option-mode]').length).toBe(3);
  });
  it('🔴 la bascule : la MÊME confirmation, la même route (journalisée) ; immédiate — elle n’entre pas dans le brouillon et n’attend pas « Enregistrer »', async () => {
    await act(async () => { root.render(createElement(Pied)); }); await calmer();
    await saisir('plafondMails', '9'); await calmer(); // un brouillon en cours
    expect(boutonPied().disabled).toBe(false);
    await act(async () => { interrupteur().click(); });
    expect(document.body.textContent).toContain('Désactiver le suivi « Entretiens »');
    await act(async () => { ([...document.querySelectorAll('button')].find((b) => b.textContent === 'Désactiver') as HTMLButtonElement).click(); }); await calmer();
    expect(posts.map((x) => x.corps)).toEqual([{ module: 'entretiens', actif: false }]); // la route des modules, seule — pas les réglages
    expect(interrupteur().textContent).toBe('Inactif');
    expect(tete().querySelector('[data-interrupteur-module-journal]')?.textContent).toBe('désactivé le 04/12/2026 16:00 par _TEST a.jorel');
    expect(tete().querySelector('[data-mode-auto] .bmo-mot')?.textContent).toBe('Manuel (suivi inactif)');
    // le brouillon est intact
    expect((container.querySelector('[data-reglage="plafondMails"]') as HTMLInputElement).value).toBe('9');
    expect(boutonPied().disabled).toBe(false);
  });
  it('🔴 synchronisée : une bascule dans Paramètres se voit sur l’écran du suivi (le même interrupteur), et inversement — sans rechargement', async () => {
    await monter('assurance-pno');
    const ecran = document.createElement('div'); document.body.appendChild(ecran); const rEcran = createRoot(ecran);
    await act(async () => { rEcran.render(createElement(InterrupteurModule, { module: 'assurance_pno' })); }); await calmer();
    expect([interrupteur().textContent, interrupteur(ecran).textContent]).toEqual(['Actif', 'Actif']);
    // depuis Paramètres
    await act(async () => { interrupteur().click(); });
    await act(async () => { ([...document.querySelectorAll('button')].find((b) => b.textContent === 'Désactiver') as HTMLButtonElement).click(); }); await calmer();
    expect([interrupteur().textContent, interrupteur(ecran).textContent]).toEqual(['Inactif', 'Inactif']);
    // depuis l'écran du suivi
    await act(async () => { interrupteur(ecran).click(); });
    await act(async () => { ([...document.querySelectorAll('button')].find((b) => b.textContent === 'Réactiver') as HTMLButtonElement).click(); }); await calmer();
    expect([interrupteur().textContent, interrupteur(ecran).textContent]).toEqual(['Actif', 'Actif']);
    act(() => { rEcran.unmount(); }); ecran.remove();
  });
  it('🔴 un AUTRE ONGLET a basculé le suivi : au retour sur l’onglet, l’interrupteur et le mode sont relus', async () => {
    await monter('taxe-fonciere');
    expect(interrupteur().textContent).toBe('Actif');
    modulesLus = { taxe_fonciere: { actif: false, poseLe: '04/12/2026 17:00', posePar: '_TEST autre onglet' } };
    await new Promise((r) => setTimeout(r, 1100)); // la lecture partagée a plus d'une seconde
    await act(async () => { window.dispatchEvent(new Event('focus')); }); await calmer();
    expect(interrupteur().textContent).toBe('Inactif');
    expect(tete().querySelector('[data-interrupteur-module-journal]')?.textContent).toBe('désactivé le 04/12/2026 17:00 par _TEST autre onglet');
    expect(posts).toEqual([]);
  });
});

describe('🔴🔴 (Arno, 04/12/2026) suivi INACTIF : le bouton de mode montre le mode RÉELLEMENT réglé, la pause en plus — aux deux endroits', () => {
  const tete = () => container.querySelector('[data-page-suivi] .pls-tete')!;
  const motMode = (r: Element) => r.querySelector('[data-bouton-mode] .bmo-mot')?.textContent;
  it.each([
    [false, false, 'Manuel (suivi inactif)', 'Mode réglé : « Manuel ». Aucun mail ne partira tout seul'],
    [true, false, 'Semi-auto — premier mail auto (en pause : suivi inactif)', 'Mode réglé : « Semi-auto — premier mail auto ». Le premier mail partira automatiquement'],
    [true, true, 'Automatique (en pause : suivi inactif)', 'Mode réglé : « Automatique ». Le premier mail et les relances partiront automatiquement'],
  ] as const)('① %s ② %s : « %s » dans Paramètres ET sur l’écran du suivi (les mêmes composants) ; l’info-bulle ; la réactivation rappelle le mode ; les modèles restent « Envoi manuel »', async (p, r, texte, rappel) => {
    premierLu = p; relancesActivesLues = r; annoncerModulesModifies();
    modulesLus = { entretiens: { actif: false, poseLe: '04/12/2026 15:25', posePar: '_TEST a.jorel' } };
    await monter('entretiens');
    // l'écran du suivi : le même bouton de mode et le même interrupteur
    const ecran = document.createElement('div'); document.body.appendChild(ecran); const rEcran = createRoot(ecran);
    await act(async () => { rEcran.render(createElement('span', null, createElement(BoutonModeSuivi, { suivi: 'entretiens' }), createElement(InterrupteurModule, { module: 'entretiens' }))); }); await calmer();
    expect([motMode(tete()), motMode(ecran)]).toEqual([texte, texte]);
    expect((tete().querySelector('[data-bouton-mode] button') as HTMLButtonElement).title).toContain('Suivi inactif : aucun mail ne part automatiquement pour l’instant.');
    // les cartouches des modèles : « Envoi manuel » tant que le suivi est inactif, quel que soit le mode réglé
    expect([...container.querySelectorAll('[data-modele="rappel"] [data-badge]')].map((b) => b.textContent)).toEqual(['Premier mail', 'Envoi manuel']);
    // la réactivation : la fenêtre rappelle le mode qui va s'appliquer ; Annuler — rien n'est basculé
    await act(async () => { (tete().querySelector('[data-interrupteur-module-etat]') as HTMLButtonElement).click(); });
    expect(document.querySelector('[data-fenetre-carte]')?.textContent).toContain(rappel);
    await act(async () => { ([...document.querySelectorAll('button')].find((b) => b.textContent === 'Annuler') as HTMLButtonElement).click(); });
    expect(posts).toEqual([]);
    act(() => { rEcran.unmount(); }); ecran.remove();
  });
});
