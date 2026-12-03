// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OngletSuivis, PiedSuivisCtx, type EtatPiedSuivis } from './ParametresSuivis';
import { adressePageDepuisModale, adresseSuivis, SOUS_ONGLETS_SUIVIS, type AdresseSuivi } from './parametresAdresse';
import { lireEtatModale } from './etatModaleParametres';
import { reglagesParDefaut, type CleSuiviReglable } from '../../../../lib/suivis/reglagesSuivis';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) PARAMÈTRES LOCATION › « SUIVIS » — un sous-onglet par suivi, chacun SA page ; les 6 cartes dans le même ordre pour tous (et les
 * alertes d'avant à la suite : rien n'est retiré) ; les anciennes adresses redirigées ; l'enregistrement des réglages ; l'interrupteur des relances,
 * DÉSACTIVÉ, qui demande une confirmation. Vrai composant, routes simulées : rien n'est écrit. ══
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let posts: { url: string; corps: Record<string, unknown> }[];
let relancesAjoutees: { modele: string; delaiJours: number; maxRelances: number; modeleRelance: string; actif: boolean }[] = [];
let container: HTMLDivElement; let root: Root;
const inter = { actif: false, poseLe: null, posePar: null, journal: [] };
const annuel = (quinze: boolean) => ({ disponible: true, jour: quinze ? '2027-09-15' : '2026-12-04', ...(quinze ? { quinzeSeptembre: true, jourAlertes: '2026-12-04' } : {}),
  rappel: { interrupteur: inter, prevus: [{ cle: '5-p2', logement: '5 rue _TEST', nom: '_TEST Martin', a: ['martin@exemple.test'], echeance: '2026-12-18', ...(quinze ? { biens: 2 } : {}) }],
    ignores: [{ cle: '6-p3', logement: '6 rue _TEST', nom: '_TEST Roux', motif: 'adresse e-mail manquante' }], passages: [{ jour: '2026-12-03', sorte: 'interrupteur_coupe', envoyes: 0, ignores: 1, le: '03/12/2026 09:05' }] },
  alerte: { interrupteur: inter, prevues: [], passages: [] } });
beforeEach(() => {
  posts = []; relancesAjoutees = [];
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push({ url, corps });
      return { ok: true, status: 200, json: async () => (corps.action === 'reglages' ? { etat: 'ok', changements: 1, reglages: { ...reglagesParDefaut(corps.suivi as CleSuiviReglable), joursAvant: 30 } } : { etat: 'ok' }) } as unknown as Response;
    }
    // 🔴 (03/12/2026) la carte « Modèles de mail du suivi »
    if (init?.method !== 'POST' && url.includes('modelesSuivi=')) return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { disponible: true, cas: '_TEST Durand — 7 rue _TEST',
      champs: [{ cle: 'adresse_bien', libelle: 'Adresse du bien' }], menu: ['rappel'],
      modeles: [{ cle: 'rappel', nom: 'Rappel d’entretien', reserve: 'rappel', libelleReserve: 'Rappels — date non dépassée', origine: 'systeme', pour: 'locataire', modifie: false,
        badges: ['Premier mail', 'Relance', 'Envoi manuel'], gabarit: { objet: 'Entretien à prévoir — {adresse_bien}', corps: 'Bonjour {adresse_bien}' }, apercu: { objet: 'Entretien à prévoir — 7 rue _TEST', texte: 'Bonjour 7 rue _TEST' }, versions: [] }] } }) } as unknown as Response;
    const m = /reglagesSuivi=(\w+)/.exec(url);
    if (m !== null) {
      const c = m[1] as CleSuiviReglable; const r = { ...reglagesParDefaut(c), relances: [...reglagesParDefaut(c).relances, ...relancesAjoutees] };
      return ok({ disponible: true, reglages: r, defauts: r, menu: r.relances.map((x) => ({ cle: x.modele, libelle: x.modele })), relancables: [],
        relances: { disponible: true, actives: false, jour: '2026-12-04', relances: [{ cle: '5-p2:p2', logement: '5 rue _TEST', nom: '_TEST Martin', a: ['martin@exemple.test'], rang: 1, modele: 'Rappel', origine: 'Rappel', dernier: '2026-11-20' }], arrets: [], ignores: [] },
        envois: [{ le: '03/12/2026 09:06', jour: '2026-12-03', sorte: 'premier', rang: null, raison: null, modele: 'rappel', logement: '5 rue _TEST', personne: 'p2' }],
        journal: [{ le: '03/12/2026 10:00', libelle: 'Premier mail : jours avant l’échéance', ancienne: '15', nouvelle: '20', par: 'a.jorel@sansvisavis.com' }] });
    }
    if (url.includes('rappelsEntretien=')) return ok({ disponible: true, interrupteur: { actif: false, poseLe: null, posePar: null }, jour: '2026-12-04', reglages: reglagesParDefaut('entretiens'),
      rappels: [], ignores: [{ cle: '8-2', logement: '8 rue _TEST', locataire: '_TEST Petit', raison: 'date_depassee', entretiens: ['Chaudière'], motif: 'date anniversaire dépassée : le modèle « Entretien dépassé — urgence » est à envoyer à la main' }], passages: [] });
    if (url.includes('alertesEntretien=')) return ok({ disponible: true, interrupteur: { actif: false, poseLe: null, posePar: null }, jour: '2026-12-04', destinataire: 'gestion@criterimmo.fr', alertes: [], passages: [], cadence: 15 });
    if (url.includes('alertesDateEntretien=')) return ok({ disponible: true, actif: true, poseLe: null, posePar: null, journal: [] });
    if (url.includes('apercuSuivi=taxe_fonciere')) return ok(annuel(true));
    if (url.includes('apercuSuivi=')) return ok(annuel(false));
    throw new Error(`lecture non prévue : ${url}`);
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };
const monter = async (suivi: AdresseSuivi, onSuivi: (s: AdresseSuivi) => void = () => undefined) => { await act(async () => { root.render(createElement(OngletSuivis, { suivi, onSuivi })); }); await calmer(); };
const cartes = () => [...container.querySelectorAll('[data-carte-suivi]')].map((c) => c.getAttribute('data-carte-suivi'));
const titres = () => [...container.querySelectorAll('.pls-titre')].map((t) => t.textContent);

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
  it('carte 2 : relances DÉSACTIVÉES ; un réglage par modèle prérempli (délai, maximum 3, modèle de relance) ; la phrase d’explication', async () => {
    await monter('entretiens');
    expect(container.querySelector('[data-rlc-interrupteur]')?.getAttribute('data-rlc-interrupteur')).toBe('coupe');
    expect([...container.querySelectorAll('[data-reglage-relance]')].map((x) => x.getAttribute('data-reglage-relance'))).toEqual(['rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n']);
    expect(container.querySelector('[data-bornes-periodicite]')).not.toBeNull();
    // 🔴 (vérification à l'écran, 03/12/2026) les champs ont leur bordure : on voit qu'ils se modifient
    expect(document.head.innerHTML + container.innerHTML).toContain('.pls-saisie{min-height:44px;border:1px solid var(--color-svv-line-strong)');
    // 🔴🔴 (Arno, 03/12/2026) UN seul style de saisie, sur TOUS les champs modifiables (nombres, dates, texte, menus) ; les valeurs affichées n'en ont pas
    const champs = [...container.querySelectorAll('[data-page-suivi] input:not([type="checkbox"]), [data-page-suivi] textarea, [data-page-suivi] .lch-champ')];
    expect(champs.length).toBeGreaterThan(10);
    expect(champs.filter((c) => !c.classList.contains('pls-saisie'))).toEqual([]);
    expect(container.querySelector('[data-phrase-relance="depasse"]')?.textContent).toBe('Après l’envoi de « depasse », 3 relances au maximum partent automatiquement, une tous les 15 jours, avec le modèle « depasse ». Pour cette étape : 1 mail + 3 relances = 4 mails au maximum. Tout s’arrête dès que le justificatif est enregistré.');
  });
  it('l’interrupteur des relances : activer demande une confirmation ; « Annuler » ne pose rien ; « Activer » l’envoie', async () => {
    await monter('assurance-pno');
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

describe('🔴🔴 (Arno, 03/12/2026, 543) carte 2 : la ligne d’un modèle AJOUTÉ', () => {
  it('sa ligne, comme les autres (délai, maximum, modèle de relance), et sa case « Relance activée pour ce modèle », DÉCOCHÉE ; les lignes d’origine n’ont pas de case', async () => {
    relancesAjoutees = [{ modele: 'perso_4', delaiJours: 15, maxRelances: 3, modeleRelance: 'perso_4', actif: false }];
    await monter('assurance-locataire');
    const l = container.querySelector('[data-reglage-relance="perso_4"]')!;
    expect((l.querySelector('[data-reglage="relance.perso_4.delaiJours"]') as HTMLInputElement).value).toBe('15');
    expect((l.querySelector('[data-reglage="relance.perso_4.maxRelances"]') as HTMLInputElement).value).toBe('3');
    expect((l.querySelector('[data-reglage="relance.perso_4.actif"]') as HTMLInputElement).checked).toBe(false);
    expect(l.querySelector('[data-phrase-relance]')?.textContent).toContain('Relance désactivée pour ce modèle');
    expect(container.querySelector('[data-reglage="relance.rappel.actif"]')).toBeNull();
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

describe('🔴🔴 (Arno, 03/12/2026) le maximum de relances : enregistré, et Arno le VOIT', () => {
  it('le pied : « Enregistrer » inactif tant que rien n’a changé, actif dès qu’une valeur change ; il envoie TOUS les réglages ; « Enregistré ✓ »', async () => {
    await act(async () => { root.render(createElement(Pied)); }); await calmer();
    expect(boutonPied().disabled).toBe(true);
    await saisir('relance.rappel.maxRelances', '5'); await calmer();
    expect(boutonPied().disabled).toBe(false);
    await act(async () => { boutonPied().click(); }); await calmer();
    expect(posts).toHaveLength(1);
    expect(posts[0].corps).toMatchObject({ action: 'reglages', suivi: 'entretiens' });
    expect((posts[0].corps.reglages as { relances: { modele: string; maxRelances: number }[] }).relances.find((x) => x.modele === 'rappel')?.maxRelances).toBe(5);
    expect(container.querySelector('[data-pied-suivis-message]')?.textContent).toBe('Enregistré ✓ — 1 changement, au journal des réglages.');
    // la relecture : la saisie reprend les réglages RENDUS par le serveur (ceux enregistrés en base)
    expect((container.querySelector('[data-reglage="joursAvant"]') as HTMLInputElement).value).toBe('30');
  });
  it('la phrase suit IMMÉDIATEMENT la saisie (délai ET maximum), avec le bon accord ; 0 : « Aucune relance automatique après ce mail. »', async () => {
    await monter('entretiens');
    await saisir('relance.rappel.maxRelances', '1'); await saisir('relance.rappel.delaiJours', '1');
    expect(phrase('rappel')).toBe('Après l’envoi de « rappel », 1 relance au maximum part automatiquement, chaque jour, avec le modèle « rappel ». Pour cette étape : 1 mail + 1 relance = 2 mails au maximum. Tout s’arrête dès que le justificatif est enregistré.');
    await saisir('relance.rappel.maxRelances', '2'); await saisir('relance.rappel.delaiJours', '20');
    expect(phrase('rappel')).toBe('Après l’envoi de « rappel », 2 relances au maximum partent automatiquement, une tous les 20 jours, avec le modèle « rappel ». Pour cette étape : 1 mail + 2 relances = 3 mails au maximum. Tout s’arrête dès que le justificatif est enregistré.');
    await saisir('relance.rappel.maxRelances', '0');
    expect(phrase('rappel')).toBe('Aucune relance automatique après ce mail.');
    // les autres blocs ne bougent pas
    expect(phrase('relance')).toBe('Après l’envoi de « relance », 3 relances au maximum partent automatiquement, une tous les 15 jours, avec le modèle « relance ». Pour cette étape : 1 mail + 3 relances = 4 mails au maximum. Tout s’arrête dès que le justificatif est enregistré.');
  });
  it('le signe « - » et la virgule ne s’écrivent même pas dans ces champs (le champ numérique les ignore) : « -2 » reste « 2 », « 2,5 » devient « 25 », refusé', async () => {
    await monter('entretiens');
    await saisir('relance.rappel.maxRelances', '-2');
    expect((container.querySelector('[data-reglage="relance.rappel.maxRelances"]') as HTMLInputElement).value).toBe('2');
    await saisir('relance.rappel.maxRelances', '2,5');
    expect((container.querySelector('[data-reglage="relance.rappel.maxRelances"]') as HTMLInputElement).value).toBe('25');
    expect(container.querySelector('[data-erreur-champ="relance.rappel.maxRelances"]')?.textContent).toBe('Entre 0 et 20.');
  });
  it.each([['', 'Valeur obligatoire.'], ['21', 'Entre 0 et 20.']])(
    'la valeur « %s » est refusée sous le champ (« %s ») ; rien n’est envoyé ; le pied reste inactif', async (v, texte) => {
      await act(async () => { root.render(createElement(Pied)); }); await calmer();
      await saisir('relance.rappel.maxRelances', v); await calmer();
      expect(container.querySelector('[data-erreur-champ="relance.rappel.maxRelances"]')?.textContent).toBe(texte);
      expect(boutonPied().disabled).toBe(true);
      // le bouton de la carte non plus n'envoie rien
      await act(async () => { (container.querySelector('[data-enregistrer-reglages="relances"]') as HTMLButtonElement).click(); }); await calmer();
      expect(posts).toEqual([]);
      expect(container.querySelector('[data-message-reglages="relances"]')?.textContent).toBe('Rien n’est enregistré : corrigez d’abord les valeurs signalées en rouge.');
    });
  it('tous les champs numériques de l’onglet ont leur message de refus (délai, jours avant, créneau…)', async () => {
    await monter('entretiens');
    await saisir('relance.depasse.delaiJours', '0'); await saisir('joursAvant', '400'); await saisir('heureDebut', '');
    expect([...container.querySelectorAll('[data-erreur-champ]')].map((x) => x.getAttribute('data-erreur-champ')).sort()).toEqual(['heureDebut', 'joursAvant', 'relance.depasse.delaiJours']);
  });
});

describe('🔴🔴 (Arno, 03/12/2026, 545) le plafond et le calendrier d’exemple de la carte « Relances automatiques »', () => {
  it('les libellés ; le plafond 6 / 60 ; le calendrier recalculé à la frappe, AVANT Enregistrer — les mails retenus barrés « plafond atteint »', async () => {
    await monter('entretiens');
    const c = container.querySelector('[data-carte-suivi="relances"]') as HTMLElement;
    expect([...c.querySelectorAll('[data-reglage-relance="rappel"] .pls-champ')].slice(0, 2).map((l) => l.childNodes[0].textContent?.trim()))
      .toEqual(['Délai entre deux mails (jours)', 'Nombre de relances automatiques après ce mail']);
    expect((c.querySelector('[data-reglage="plafondMails"]') as HTMLInputElement).value).toBe('6');
    expect((c.querySelector('[data-reglage="plafondJours"]') as HTMLInputElement).value).toBe('60');
    expect(c.querySelector('[data-reglages-plafond]')?.textContent).toContain('mails par destinataire sur');
    const cal = () => c.querySelector('[data-calendrier]') as HTMLElement;
    expect(cal().textContent).toContain('Exemple pour une date anniversaire au 15 mars');
    expect(cal().querySelectorAll('[data-evenement="premier"]')).toHaveLength(1);
    expect(cal().querySelector('[data-evenement="manuel"]')?.textContent).toMatch(/^16 mars — date dépassée : /);
    expect(cal().querySelectorAll('[data-evenement="plafond"]')).toHaveLength(0);
    await saisir('plafondMails', '2');
    expect(cal().querySelectorAll('[data-evenement="plafond"]').length).toBeGreaterThan(0);
    expect(cal().querySelector('[data-evenement="plafond"]')?.textContent).toContain('plafond atteint');
    expect(cal().querySelector('[data-evenement="plafond"] s')).not.toBeNull();
    await saisir('plafondMails', '0');
    expect(container.querySelector('[data-erreur-champ="plafondMails"]')).not.toBeNull();
    expect(container.querySelector('[data-calendrier="invalide"]')).not.toBeNull();
  });
});
