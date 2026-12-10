// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { BlocEvenement, ChampsEvenement } from './BlocEvenement';
import { CSS_FENETRE_EVENEMENT_BIEN, FenetreEvenementBien } from './FenetreEvenementBien';
import { FenetreEvenementMail } from './FenetreEvenementMail';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) L'INTITULÉ VIERGE ET OBLIGATOIRE DE « CRÉER UN ÉVÉNEMENT » — À L'ÉCRAN ═══════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « il faut que le champ de l'intitulé soit vierge avec l'obligation de le compléter
 * pour qualifier l'événement ».
 *
 * Avec les VRAIS composants et des routes simulées (rien n'est écrit, tout est « _TEST ») :
 *   · la fenêtre du bouton « Créer un événement » de la fiche du bien s'ouvre avec un titre VIDE et un exemple grisé ;
 *   · tant que l'intitulé est vide ou fait d'espaces, « Créer l'événement » est inactif et n'envoie rien ; y appuyer
 *     écrit « Donnez un intitulé à l'événement pour le qualifier. » SOUS le champ, et y pose le curseur ;
 *   · l'aperçu suit le titre saisi, et dit « (intitulé à saisir) » tant qu'il est vide — jamais l'adresse du bien ;
 *   · 🔴 NON-RÉGRESSION : la création depuis un mail (fenêtre du mail, bloc de la conversation) garde son titre
 *     PRÉREMPLI, son texte d'aide, son aperçu et son bouton, comme avant.
 * Le serveur (refus, enregistrement sans espaces autour) est tenu par `app/lib/gestion/intituleObligatoire.test.ts`.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown, statut = 200) => ({ ok: statut < 400, status: statut, json: async () => corps }) as unknown as Response;

const EXEMPLE = 'Ex. : Fuite salle de bains, Remplacement chaudière…';
const REFUS = 'Donnez un intitulé à l’événement pour le qualifier.';
const A_SAISIR = '(intitulé à saisir)';
const AIDE_DU_MAIL = 'Ce dont il s’agit, en une ligne';
const LIBELLE = '12 rue _TEST INTITULE, 75011 PARIS — lot 900';
const MAIL = 9123;
const LIBELLE_DU_MAIL = '1 rue du Banc _TEST, 92400 COURBEVOIE — lot 1';
const ficheDuMail = (avecBien: boolean) => ({
  filId: 77, objet: 'Facture', nbMailsDuFil: 2, horsGestion: false, messageRecentId: MAIL,
  enTete: { messageId: MAIL, de: 'banc@exemple.test', deNom: 'BANC _TEST', recuLe: '2026-09-24T07:40:27Z', objet: 'Re: _TEST facture diagnostic' },
  disponible: true,
  biens: avecBien ? [{
    cle: 'L-1', lotId: 1, adresseComplete: '1 rue du Banc _TEST, 92400 COURBEVOIE', numeroLot: '1', nature: 'Appartement',
    typeBien: 'Studio', surfaceM2: 20, statut: 'classe', dateMail: '2026-09-24', nbMails: 1, dossierDriveId: null,
    lienIds: [100], personnes: [
      { role: 'proprietaire', cle: 'P-9', id: 9, nom: '_TEST PROPRIO', civilite: null, expediteur: false, telephones: [], emails: [] },
    ],
  }] : [],
});

let hote: HTMLDivElement;
let racine: Root;
let appels: { url: string; init?: RequestInit }[];
let reponseCreation: { corps: unknown; statut: number };
let fiche: ReturnType<typeof ficheDuMail>;

beforeEach(() => {
  /* Jeudi 10/12/2026, 10 h à Paris : « aujourd'hui » ne dépend pas du jour où l'épreuve tourne. */
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  appels = [];
  fiche = ficheDuMail(true);
  reponseCreation = { corps: { ok: true, evenementId: 31, reference: 'GES-2026-000031' }, statut: 200 };
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    appels.push({ url: u, init });
    const methode = init?.method ?? 'GET';
    if (u.startsWith('/api/admin/gestion/biens/evenements') && methode === 'POST') return json(reponseCreation.corps, reponseCreation.statut);
    if (u.startsWith('/api/admin/gestion/biens/evenements') && u.includes('creation=1')) {
      return json({ etat: 'ok', cle: '900', libelle: LIBELLE, proprietaires: ['_TEST PROPRIETAIRE'], qualifie: true });
    }
    if (methode !== 'GET') return json({ ok: true });
    if (u.includes('/affectation')) return json({ etat: 'ok', qualifie: true, evenement: null, lus: { rattaches: [], duBien: [] } });
    if (u.includes('rattachements?fiche=')) return json({ etat: 'ok', data: fiche });
    if (u.includes('/annuaire?lotCle=')) return json({ etat: 'ok', data: { occupations: [] } });
    return json({ etat: 'ok', resultats: [] });
  }));
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.useRealTimers(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); }); };
const bouton = (texte: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === texte) as HTMLButtonElement | undefined;
const clic = async (e: Element | null | undefined) => { if (!e) throw new Error('élément absent'); await act(async () => { (e as HTMLElement).click(); }); await attendre(); };
const saisir = async (el: Element | null, valeur: string) => {
  if (!(el instanceof HTMLInputElement)) throw new Error('champ absent');
  const poser = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => { poser.call(el, valeur); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
const etiquette = (libelle: string) => [...document.querySelectorAll('.bev-champ')].find((x) => x.querySelector('.bev-label')?.textContent?.trim() === libelle) ?? null;
const champ = (libelle: string) => (etiquette(libelle)?.querySelector('input, select, textarea') as HTMLInputElement | null) ?? null;
const apercu = () => document.querySelector('.bev-apercu .cev-objet')?.textContent ?? null;
/* 🔴🔴 (Arno, 10/12/2026, le soir) la catégorie et l'urgence sont OBLIGATOIRES dans la fenêtre du bouton : les épreuves qui vont
   jusqu'à la création les choisissent (leurs refus à elles sont tenus par `champsObligatoires.test.tsx`). */
const choisir = async (el: Element | null, valeur: string) => {
  if (!(el instanceof HTMLSelectElement)) throw new Error('liste absente');
  const poser = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  await act(async () => { poser.call(el, valeur); el.dispatchEvent(new Event('change', { bubbles: true })); });
};
const qualifier = async () => { await choisir(champ('Catégorie'), 'fuite_eau'); await choisir(champ('Urgence'), 'haute'); };
const refusSousLeTitre = () => document.querySelector('[data-refus-intitule]');
const posts = () => appels.filter((a) => a.init?.method === 'POST');
const creer = () => bouton('Créer l’événement')!;

describe('🔴🔴 la fenêtre « Créer un événement » de la fiche du bien : l’intitulé s’ouvre VIERGE', () => {
  const monter = async (onFait = vi.fn(), onFerme = vi.fn()) => {
    await act(async () => { racine.render(createElement(FenetreEvenementBien, { lotCle: '900', onFait, onFerme })); });
    await attendre();
    return { onFait, onFerme };
  };

  it('le champ « Titre » est vide — plus de préremplissage par l’adresse du bien — et son texte d’aide donne un exemple', async () => {
    await monter();
    const t = champ('Titre')!;
    expect(t.value).toBe('');
    expect(t.placeholder).toBe(EXEMPLE);
    expect(t.getAttribute('aria-required')).toBe('true');
    /* le bien reste dit, en tête de la fenêtre : c'est là qu'on le lit, pas dans le titre */
    expect(document.querySelector('.fem-biens')?.textContent).toContain(LIBELLE);
    /* rien n'est écrit sous le champ tant qu'on n'a pas tenté de créer */
    expect(refusSousLeTitre()).toBeNull();
    expect(t.getAttribute('aria-invalid')).toBeNull();
  });

  it('🔴 l’aperçu dit « (intitulé à saisir) » tant que le titre est vide — jamais l’adresse — puis suit le titre saisi', async () => {
    await monter();
    expect(apercu()).toBe(` — ${A_SAISIR}`);
    expect(document.querySelector('.bev-apercu')?.textContent).not.toContain('12 rue');
    await saisir(champ('Titre'), '_TEST fuite salle de bains');
    expect(apercu()).toBe(' — _TEST fuite salle de bains');
    await saisir(champ('Titre'), '_TEST remplacement chaudière');
    expect(apercu()).toBe(' — _TEST remplacement chaudière');
    await saisir(champ('Titre'), '    ');
    expect(apercu()).toBe(` — ${A_SAISIR}`);
    await saisir(champ('Titre'), '');
    expect(apercu()).toBe(` — ${A_SAISIR}`);
  });

  it('🔴🔴 titre vide : « Créer l’événement » est INACTIF ; y appuyer n’envoie rien, écrit la phrase SOUS le champ et y pose le curseur', async () => {
    const { onFait, onFerme } = await monter();
    const b = creer();
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.classList.contains('feb-inactif')).toBe(true);
    await clic(b);
    expect(posts()).toHaveLength(0);
    expect(onFait).not.toHaveBeenCalled();
    expect(onFerme).not.toHaveBeenCalled();
    expect(document.querySelector('[data-fenetre-evenement-bien]')).not.toBeNull();   // la fenêtre reste ouverte
    const phrase = refusSousLeTitre()!;
    expect(phrase.textContent).toBe(REFUS);
    expect(phrase.getAttribute('role')).toBe('alert');
    /* SOUS le champ : l'élément qui suit immédiatement l'étiquette « Titre » */
    expect(etiquette('Titre')!.nextElementSibling).toBe(phrase);
    const t = champ('Titre')!;
    expect(document.activeElement).toBe(t);
    expect(t.getAttribute('aria-invalid')).toBe('true');
    expect(t.getAttribute('aria-describedby')).toBe(phrase.id);
  });

  it('🔴 titre fait d’espaces : toujours inactif, toujours rien d’envoyé', async () => {
    await monter();
    for (const espaces of [' ', '      ', '\t', '  ']) {
      await saisir(champ('Titre'), espaces);
      expect(creer().getAttribute('aria-disabled'), JSON.stringify(espaces)).toBe('true');
      await clic(creer());
      expect(refusSousLeTitre()?.textContent).toBe(REFUS);
    }
    expect(posts()).toHaveLength(0);
  });

  it('dès qu’un intitulé est saisi : la phrase s’efface et le bouton s’allume ; l’effacer la fait revenir', async () => {
    await monter();
    await qualifier();   // les trois autres champs obligatoires sont remplis : seul l'intitulé manque
    await clic(creer());
    expect(refusSousLeTitre()).not.toBeNull();
    await saisir(champ('Titre'), '_TEST fuite');
    expect(refusSousLeTitre()).toBeNull();
    expect(creer().getAttribute('aria-disabled')).toBeNull();
    expect(creer().disabled).toBe(false);
    expect(creer().classList.contains('feb-inactif')).toBe(false);
    expect(champ('Titre')!.getAttribute('aria-invalid')).toBeNull();
    await saisir(champ('Titre'), '');
    expect(refusSousLeTitre()?.textContent).toBe(REFUS);
    expect(creer().getAttribute('aria-disabled')).toBe('true');
    expect(posts()).toHaveLength(0);
  });

  it('🔴🔴 titre saisi → la création part, avec l’intitulé sans ses espaces de début ni de fin', async () => {
    const { onFait } = await monter();
    await qualifier();
    await saisir(champ('Titre'), '   _TEST fuite salle de bains  ');
    expect(creer().getAttribute('aria-disabled')).toBeNull();
    await clic(creer());
    expect(posts()).toHaveLength(1);
    const corps = JSON.parse(String(posts()[0].init?.body)) as { bien: string; nouveau: Record<string, unknown> };
    expect(corps.bien).toBe('900');
    expect(corps.nouveau.objet).toBe('_TEST fuite salle de bains');
    expect(onFait).toHaveBeenCalledWith({ evenementId: 31, reference: 'GES-2026-000031' });
    expect(refusSousLeTitre()).toBeNull();
  });

  it('si le serveur refuse l’intitulé malgré tout, sa phrase est écrite dans la fenêtre, qui reste ouverte', async () => {
    reponseCreation = { corps: { erreur: REFUS }, statut: 409 };
    const { onFait } = await monter();
    await qualifier();
    await saisir(champ('Titre'), 'Re:');   // l'écran le laisse passer, le serveur n'y voit qu'un préfixe de mail
    await clic(creer());
    expect(posts()).toHaveLength(1);
    expect([...document.querySelectorAll('[role="alert"]')].map((e) => e.textContent)).toContain(REFUS);
    expect(onFait).not.toHaveBeenCalled();
  });

  it('les autres refus gardent le bouton DÉSACTIVÉ, comme avant : une date de début dans le futur, intitulé saisi', async () => {
    await monter();
    await qualifier();
    await saisir(champ('Titre'), '_TEST fuite');
    await saisir(champ('Date de début'), '2026-12-11');
    expect(creer().disabled).toBe(true);
    expect(creer().getAttribute('aria-disabled')).toBeNull();
    expect(refusSousLeTitre()).toBeNull();
  });

  it('l’aspect du bouton inactif : les jetons du bouton désactivé, dans une feuille sans accent ni accent grave', () => {
    expect(CSS_FENETRE_EVENEMENT_BIEN).toContain('.feb-inactif');
    for (const jeton of ['var(--color-svv-field)', 'var(--color-svv-muted)', 'cursor:not-allowed']) expect(CSS_FENETRE_EVENEMENT_BIEN).toContain(jeton);
    expect(CSS_FENETRE_EVENEMENT_BIEN).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);                 // aucune couleur en dur
    expect([...CSS_FENETRE_EVENEMENT_BIEN].every((c) => c.charCodeAt(0) < 128)).toBe(true);   // ni accent, ni accent grave
  });
});

describe('🔴🔴 NON-RÉGRESSION — la création depuis un mail garde son titre PRÉREMPLI et ses mots', () => {
  const monterFenetreDuMail = async () => {
    await act(async () => {
      racine.render(createElement(FenetreEvenementMail, { messageId: MAIL, filId: 77, onFerme: () => {}, onFait: () => {} }));
    });
    await attendre();
    await clic(bouton('Créer un événement à partir de ce mail'));
  };

  it('fenêtre « Événement de ce mail » : le titre part du bien du mail (« adresse — lot »), comme avant', async () => {
    await monterFenetreDuMail();
    const t = champ('Titre')!;
    expect(t.value).toBe(LIBELLE_DU_MAIL);
    expect(t.placeholder).toBe(AIDE_DU_MAIL);
    expect(t.getAttribute('aria-required')).toBeNull();
    expect(apercu()).toBe(` — ${LIBELLE_DU_MAIL}`);
    expect(creer().disabled).toBe(false);
    expect(creer().getAttribute('aria-disabled')).toBeNull();
    expect(document.body.textContent).not.toContain(A_SAISIR);
    expect(document.body.innerHTML).not.toContain('Ex. : Fuite');
  });

  it('fenêtre « Événement de ce mail », mail sans bien : le titre part de l’objet du mail, comme avant', async () => {
    fiche = ficheDuMail(false);
    await monterFenetreDuMail();
    expect(champ('Titre')!.value).toBe('Re: _TEST facture diagnostic');
    expect(champ('Titre')!.placeholder).toBe(AIDE_DU_MAIL);
  });

  it('fenêtre « Événement de ce mail », titre effacé à la main : « (sans titre) », bouton DÉSACTIVÉ, aucune phrase sous le champ — comme avant', async () => {
    await monterFenetreDuMail();
    await saisir(champ('Titre'), '');
    expect(apercu()).toBe(' — (sans titre)');
    expect(creer().disabled).toBe(true);
    expect(creer().classList.contains('feb-inactif')).toBe(false);
    expect(refusSousLeTitre()).toBeNull();
    expect(posts()).toHaveLength(0);
  });

  it('bloc « Événement rattaché » de la conversation : « Créer un événement » préremplit le titre par le bien classé, comme avant', async () => {
    await act(async () => {
      racine.render(createElement(BlocEvenement, {
        messageId: MAIL, filId: 77, onChange: () => {},
        biens: [{ cle: 'L-1', libelle: LIBELLE_DU_MAIL, parties: [] }],
      }));
    });
    await attendre();
    await clic(bouton('Créer un événement'));
    const t = champ('Titre')!;
    expect(t.value).toBe(LIBELLE_DU_MAIL);
    expect(t.placeholder).toBe(AIDE_DU_MAIL);
    expect(t.getAttribute('aria-required')).toBeNull();
    expect(refusSousLeTitre()).toBeNull();
  });

  const props = {
    titre: '', onTitre: () => {}, categorie: '', onCategorie: () => {}, urgence: '', onUrgence: () => {},
    qualifieDisponible: true, libellesDesBiens: [LIBELLE], closLe: '', onClosLe: () => {}, note: '', onNote: () => {},
  };
  it('le formulaire partagé, sans la propriété « intitule » : le texte d’aide et l’aperçu d’avant, rien sous le titre (les deux mises en page)', () => {
    for (const enBlocs of [false, true]) {
      const html = renderToStaticMarkup(createElement(ChampsEvenement, { ...props, enBlocs }));
      expect(html).toContain(`placeholder="${AIDE_DU_MAIL}"`);
      expect(html).not.toContain('Ex. : Fuite');
      expect(html).not.toContain('aria-required');
      expect(html).not.toContain('data-refus-intitule');
      expect(html).not.toContain(A_SAISIR);
      if (enBlocs) expect(html).toContain('(sans titre)');
    }
  });
  it('avec « intitule » : SEULS le texte d’aide, la mention « obligatoire » et le mot de l’aperçu changent', () => {
    for (const enBlocs of [false, true]) {
      const sans = renderToStaticMarkup(createElement(ChampsEvenement, { ...props, enBlocs }));
      const avec = renderToStaticMarkup(createElement(ChampsEvenement, {
        ...props, enBlocs, intitule: { exemple: EXEMPLE, motVide: A_SAISIR, refus: null },
      }));
      expect(avec).not.toBe(sans);
      const ramene = avec.split(`placeholder="${EXEMPLE}"`).join(`placeholder="${AIDE_DU_MAIL}"`)
        .split(' aria-required="true"').join('').split(A_SAISIR).join('(sans titre)');
      expect(ramene).toBe(sans);
    }
  });
  it('avec un refus : la phrase s’ajoute juste après le champ « Titre », et rien d’autre ne bouge', () => {
    const sansRefus = renderToStaticMarkup(createElement(ChampsEvenement, { ...props, enBlocs: true, intitule: { exemple: EXEMPLE, motVide: A_SAISIR, refus: null } }));
    const avecRefus = renderToStaticMarkup(createElement(ChampsEvenement, { ...props, enBlocs: true, intitule: { exemple: EXEMPLE, motVide: A_SAISIR, refus: REFUS } }));
    const phrase = `<p class="bev-refus" role="alert" id="bev-refus-intitule" data-refus-intitule="">${REFUS}</p>`;
    expect(avecRefus).toContain(`</label>${phrase}`);
    const ramene = avecRefus.split(phrase).join('').split(' aria-invalid="true"').join('').split(' aria-describedby="bev-refus-intitule"').join('');
    expect(ramene).toBe(sansRefus);
  });

  it('les trois écrans qui créent depuis un mail ne passent pas « intitule », et préremplissent toujours leur titre', () => {
    const lire = (f: string) => readFileSync(`app/(admin)/admin/(protected)/gestion/${f}`, 'utf8');
    for (const f of ['BlocEvenement.tsx', 'FenetreEvenementMail.tsx', 'RattachementsDuFil.tsx']) {
      const montages = lire(f).match(/<ChampsEvenement[\s\S]*?\/>/g) ?? [];
      expect(montages.length, f).toBeGreaterThan(0);
      expect(montages.join('\n'), f).not.toContain('intitule');
    }
    expect(lire('BlocEvenement.tsx')).toContain('setTitre(biens[0] ? biens[0].libelle : \'\');');
    expect(lire('FenetreEvenementMail.tsx')).toContain('titrePrerempli(biens.map((b) => b.libelle), fiche.enTete?.objet)');
    expect(lire('RattachementsDuFil.tsx')).toContain('setEvtTitre(premiere === undefined ? \'\' : (libellesDuMail[premiere] ?? premiere));');
    /* et la fenêtre du bouton, elle, ne préremplit plus rien */
    expect(lire('FenetreEvenementBien.tsx')).not.toMatch(/setTitre\(\(t\) =>/);
  });
});
