// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { infosADemander } from '../../../../lib/location/mailVingtPourcent';
import type { LigneVingtPourcent, SuiviVingtLu } from '../../../../lib/location/vingtPourcent';

/**
 * 🔴🔴 Arno (16/12/2026, 11h08) — « Dans la catégorie "Dates / copropriétés manquantes", lorsque l'on ouvre cette catégorie, il faut avant d'afficher les
 * lignes des locataires faire 2 sous-catégories matérialisées en 2 lignes distinctes : une catégorie "Aucune demande en cours" (avec une icône d'enveloppe
 * barrée […]) et une autre "Mail envoyé, demande en cours" (avec une icône d'enveloppe avec une flèche […]). Chaque ligne locataire doit être obligatoirement
 * dans une seule de ces 2 catégories. » L'écran (Gestion ET Location : le même), routes simulées : rien n'est écrit, rien ne part.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../gestion/FicheCopropriete', () => ({ FicheCopropriete: () => null }));
// le module d'écriture (Redaction) doublé : « envoyer » fait ce que fait la vraie fenêtre une fois l'envoi accepté par la route (`onEnvoye`)
vi.mock('../gestion/Redaction', () => ({
  Redaction: (p: { brouillon: { a: string[] }; onEnvoye: () => void; onFerme: () => void }) => createElement('div', { 'data-stub-redaction': (p.brouillon.a ?? []).join(',') },
    createElement('button', { 'data-stub-envoyer': '', onClick: () => p.onEnvoye() }, 'envoyer')),
}));
vi.mock('../../../../lib/gestion/nouveauMessageBien', () => ({
  brouillonNouveauDepuisLeBien: async (base: Record<string, unknown>) => ({ ...base, cibles: [{ sorte: 'lot', cle: 'L2', id: 2, libelle: '2 rue B' }], suggestionsBien: [] }),
}));
const { EcranVingtPourcent, DELAIS_RELECTURE_APRES_ENVOI } = await import('./VingtPourcent');

const CONTEXTE = { schemaPret: true, peutEnvoyer: true, jetonPresent: true, signature: '— Gestion', signatureHtml: '', nomExpediteur: 'CRITERIMMO',
  adresseGestion: 'gestion@criterimmo.fr', delaiAnnulationS: 10, piecesDisponibles: false, htmlDisponible: false, classementDisponible: false, interneDisponible: false,
  corbeilleBrouillon: false };
const SANS_AGO = { etat: 'sans_ago' as const, exercice: null, mention: 'Dernière AGO inconnue' };
const MAIL_16 = { le: '2026-11-20T10:12', a: ['syndic@exemple.test'], copies: 0, modele: 'syndic', lien: null };
/** copro-20 : MARTIN (colocataires, aucun mail) et BERNARD (un mail au syndic) ; immeuble-c : SANS Copro, dont l'envoi a ÉCHOUÉ (le serveur ne le rend pas) ;
 *  DUPONT Alice : une autre catégorie (« AGO > 1 mois – En attente »), qui ne change pas. */
const ligne = (x: Partial<LigneVingtPourcent> & Pick<LigneVingtPourcent, 'sortieId'>): LigneVingtPourcent => ({ lotId: 2, locataires: [], logement: '2 rue B', dateSortie: '2026-10-01',
  valideLe: '2026-10-02', copropriete: { id: 20, libelle: 'Copro B', aRattacher: false }, arrete: null, suivi: SANS_AGO, cleCopro: 'copro-20', ...x });
const MARTIN = ligne({ sortieId: 6, locataires: ['MARTIN Paul', 'MARTIN Léa'] });
const BERNARD = ligne({ sortieId: 16, locataires: ['BERNARD Zoé'], dateSortie: '2026-10-05', syndic: 'CABINET X', mails: [MAIL_16] });
const SANS_COPRO = ligne({ sortieId: 9, lotId: 9, locataires: ['SANS Copro'], logement: '9 rue C', copropriete: null, cleCopro: 'immeuble-c', immeuble: 'c', dateSortie: '2026-10-09', mails: [] });
const DUPONT = ligne({ sortieId: 5, lotId: 1, locataires: ['DUPONT Alice'], logement: '1 rue A', copropriete: { id: 10, libelle: 'Copro A', aRattacher: false }, cleCopro: 'copro-10',
  arrete: { jour: 31, mois: 12 }, suivi: { etat: 'ok', exercice: '2026-12-31', ago: { date: '2027-03-25', statut: 'projetee' }, incertaine: false, limite: '2027-04-25', alerte: 'a_venir', joursRestants: 153 } });
const LU: SuiviVingtLu = {
  aujourdhui: '2026-11-23',
  manquantes: [
    { cle: 'copro-20', coproprieteId: 20, libelle: 'Copro B', immeuble: 'b', lotId: 2, manque: ['derniere_ago', 'arrete'], locataires: ['MARTIN Paul', 'MARTIN Léa', 'BERNARD Zoé'] },
    { cle: 'immeuble-c', coproprieteId: null, libelle: '9 rue C', immeuble: 'c', lotId: 9, manque: ['derniere_ago', 'arrete'], locataires: ['SANS Copro'] }],
  lignes: [DUPONT, MARTIN, BERNARD, SANS_COPRO],
};

let container: HTMLDivElement; let root: Root; let lectures: string[]; let reponses: SuiviVingtLu[]; let ecritures: string[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  lectures = []; ecritures = []; reponses = [LU];
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    if ((init?.method ?? 'GET') !== 'GET') { ecritures.push(url); return { status: 200, json: async () => ({ etat: 'ok' }) } as Response; }
    const infos = /vingtInfos=(\d+)/.exec(url);
    if (infos !== null) return { status: 200, json: async () => ({ etat: 'ok', data: infosADemander(LU.lignes.find((x) => x.sortieId === Number(infos[1]))!) }) } as Response;
    if (url.includes('vingtPourcent=1')) {
      lectures.push(url);
      // chaque lecture du suivi rend la réponse suivante (la dernière ensuite) : le serveur avant / après le départ réel du mail
      const d = reponses.length > 1 ? reponses.shift()! : reponses[0];
      return { status: 200, json: async () => ({ etat: 'ok', data: d }) } as Response;
    }
    return { status: 200, json: async () => ({ etat: 'ok', data: {} }) } as Response;
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const rendre = async (props: Record<string, unknown>) => { await act(async () => { root.render(createElement(EcranVingtPourcent, props as never)); }); await calmer(); };
const $ = (s: string) => container.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...container.querySelectorAll(s)] as HTMLElement[];
const cat = () => $('[data-vgp-categorie="manquantes"]')!;
const sous = (s: string) => $(`[data-vgp-sous-categorie="${s}"]`)!;
const ouvrirCategorie = async () => { const d = cat().querySelector('details')!; await act(async () => { d.open = true; d.dispatchEvent(new Event('toggle')); }); };
const clic = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const lignesDe = (s: string) => [...sous(s).querySelectorAll('[data-vgp-concerne]')].map((x) => Number(x.getAttribute('data-vgp-concerne'))).sort((a, b) => a - b);
const avancer = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await calmer(); };

describe('les deux sous-catégories de « Dates / copropriétés manquantes »', () => {
  for (const [ecran, api] of [['Location', '/api/admin/location'], ['Gestion', '/api/admin/gestion/preavis']] as const) {
    it(`${ecran} : AVANT les lignes des locataires, « Aucune demande en cours » puis « Mail envoyé, demande en cours » ; icônes dites ; repliées ; compteurs`, async () => {
      await rendre({ api });
      await ouvrirCategorie();
      const lignes = $$('[data-vgp-sous-categories] > [data-vgp-sous-categorie]');
      expect(lignes.map((x) => [x.getAttribute('data-vgp-sous-categorie'), x.querySelector('[data-vgp-sous-titre]')?.textContent])).toEqual([
        ['sans_demande', 'Aucune demande en cours'], ['mail_envoye', 'Mail envoyé, demande en cours']]);
      // les blocs des locataires sont TOUS dans une sous-catégorie (aucun avant, aucun à côté)
      expect($$('[data-vgp-categorie="manquantes"] [data-vgp-manque]').every((b) => b.closest('[data-vgp-sous-categorie]') !== null)).toBe(true);
      expect(sous('sans_demande').querySelector('[data-vgp-sous-icone]')?.getAttribute('aria-label')).toBe('Aucun mail envoyé depuis ce module');
      expect(sous('sans_demande').querySelector('[data-vgp-sous-icone]')?.getAttribute('role')).toBe('img');
      expect(sous('mail_envoye').querySelector('[data-vgp-sous-icone]')?.getAttribute('aria-label')).toBe('Mail envoyé depuis ce module');
      // repliées par défaut, chacune dépliable (▸/▾)
      for (const s of ['sans_demande', 'mail_envoye']) {
        expect(sous(s).getAttribute('data-vgp-sous-ouvert')).toBe('0');
        expect(sous(s).querySelector('[data-vgp-sous-contenu]')?.hasAttribute('hidden')).toBe(true);
        expect(sous(s).querySelector('[data-vgp-sous-deplier]')?.textContent).toBe('▸');
      }
      // compteurs : des LOCATAIRES (MARTIN Paul et Léa + SANS Copro = 3 ; BERNARD Zoé = 1) ; leur somme est celui de la catégorie
      const n = (s: string) => Number(sous(s).querySelector('[data-vgp-sous-compteur]')?.textContent);
      expect([n('sans_demande'), n('mail_envoye')]).toEqual([3, 1]);
      expect(n('sans_demande') + n('mail_envoye')).toBe(Number(cat().querySelector('[data-vgp-compteur]')?.textContent));
      // les autres catégories ne changent pas
      expect($('[data-vgp-categorie="en_attente"] [data-vgp-sortie="5"]')).not.toBeNull();
      expect($('[data-vgp-categorie="en_attente"] [data-vgp-sous-categorie]')).toBeNull();
    });
  }

  it('chaque ligne dans UNE seule sous-catégorie ; sans mail, ou envoi en ÉCHEC (non rendu par le serveur) : « Aucune demande en cours » ; copro-20 partagée', async () => {
    await rendre({ api: '/api/admin/location' });
    await ouvrirCategorie();
    expect(lignesDe('sans_demande')).toEqual([6, 9]);
    expect(lignesDe('mail_envoye')).toEqual([16]);
    expect($$('[data-vgp-categorie="manquantes"] [data-vgp-concerne]').map((x) => x.getAttribute('data-vgp-concerne')).sort()).toEqual(['16', '6', '9']);
    // la copropriété dont un locataire a reçu un mail et l'autre non : un bloc dans chacune, avec ses seuls locataires
    expect(sous('sans_demande').querySelector('[data-vgp-manque="copro-20"] [data-vgp-noms]')?.textContent).toBe('MARTIN Paul, MARTIN Léa');
    expect(sous('mail_envoye').querySelector('[data-vgp-manque="copro-20"] [data-vgp-noms]')?.textContent).toBe('BERNARD Zoé');
  });

  it('« Mail envoyé » : la date du dernier envoi et son destinataire ; « Aucune demande » : rien', async () => {
    await rendre({ api: '/api/admin/location' });
    await ouvrirCategorie();
    expect(sous('mail_envoye').querySelector('[data-vgp-manque="copro-20"] [data-vgp-dernier-mail]')?.textContent).toBe('Dernier mail le 20/11 à 10h12 à syndic CABINET X');
    expect(sous('sans_demande').querySelector('[data-vgp-dernier-mail]')).toBeNull();
  });

  it('une sous-catégorie se déplie et se replie (▸/▾) sur ses lignes', async () => {
    await rendre({ api: '/api/admin/location' });
    await ouvrirCategorie();
    await clic(sous('mail_envoye').querySelector('[data-vgp-sous-deplier]'));
    expect(sous('mail_envoye').getAttribute('data-vgp-sous-ouvert')).toBe('1');
    expect(sous('mail_envoye').querySelector('[data-vgp-sous-deplier]')?.getAttribute('aria-expanded')).toBe('true');
    expect(sous('mail_envoye').querySelector('[data-vgp-sous-contenu]')?.hasAttribute('hidden')).toBe(false);
    expect(sous('sans_demande').getAttribute('data-vgp-sous-ouvert')).toBe('0');
    await clic(sous('mail_envoye').querySelector('[data-vgp-sous-deplier]'));
    expect(sous('mail_envoye').getAttribute('data-vgp-sous-ouvert')).toBe('0');
  });

  it('la recherche : les sous-catégories qui ont un résultat se déplient seules ; champ vidé : tout se replie', async () => {
    await rendre({ api: '/api/admin/location' });
    const taper = async (v: string) => {
      const el = $('[data-vgp-recherche]') as HTMLInputElement;
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
      await calmer();
    };
    await taper('bernard');
    expect(cat().querySelector('details')?.open).toBe(true);
    expect([sous('sans_demande').getAttribute('data-vgp-sous-ouvert'), sous('mail_envoye').getAttribute('data-vgp-sous-ouvert')]).toEqual(['0', '1']);
    await taper('rue');
    expect([sous('sans_demande').getAttribute('data-vgp-sous-ouvert'), sous('mail_envoye').getAttribute('data-vgp-sous-ouvert')]).toEqual(['1', '1']);
    await taper('');
    expect(cat().querySelector('details')?.open).toBe(false);
    expect([sous('sans_demande').getAttribute('data-vgp-sous-ouvert'), sous('mail_envoye').getAttribute('data-vgp-sous-ouvert')]).toEqual(['0', '0']);
  });
});

describe('juste après un envoi, la ligne passe dans « Mail envoyé » sans recharger la page', () => {
  const envoyerDepuis = async (sortieId: number) => {
    await ouvrirCategorie();
    await clic(sous('sans_demande').querySelector('[data-vgp-sous-deplier]'));
    await clic($(`[data-vgp-envoyer-mail="${sortieId}"]`));
    await clic($(`[data-vgp-mail="${sortieId}"] [data-stub-envoyer]`));
  };
  it('la route met le mail en file : relu à 1,5 s (pas encore parti : rien ne bouge), puis à 4 s (parti) : la ligne passe, la sous-catégorie s’ouvre', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const parti = { ...LU, lignes: LU.lignes.map((l) => (l.sortieId === 6 ? { ...l, mails: [{ le: '2026-11-23T11:20', a: ['syndic@exemple.test'], copies: 0, modele: 'syndic', lien: null }], syndic: 'CABINET X' } : l)) };
    await rendre({ api: '/api/admin/gestion/preavis', mail: { contexte: CONTEXTE } });
    await envoyerDepuis(6);
    reponses = [LU, parti];
    const avant = lectures.length;
    expect(lignesDe('sans_demande')).toContain(6);
    await avancer(DELAIS_RELECTURE_APRES_ENVOI[0]);
    expect(lectures.length).toBe(avant + 1);
    expect(lignesDe('sans_demande')).toContain(6);
    await avancer(DELAIS_RELECTURE_APRES_ENVOI[1] - DELAIS_RELECTURE_APRES_ENVOI[0]);
    expect(lectures.length).toBe(avant + 2);
    expect(lignesDe('mail_envoye')).toEqual([6, 16]);
    expect(lignesDe('sans_demande')).toEqual([9]);
    expect(sous('mail_envoye').getAttribute('data-vgp-sous-ouvert')).toBe('1');
    expect(sous('mail_envoye').querySelector('[data-vgp-manque="copro-20"] [data-vgp-dernier-mail]')?.textContent).toBe('Dernier mail le 23/11 à 11h20 à syndic CABINET X');
    // le mail compte : plus aucune relecture programmée
    await avancer(60_000);
    expect(lectures.length).toBe(avant + 2);
    // aucune écriture de l'écran lui-même (le module d'envoi est doublé)
    expect(ecritures).toEqual([]);
  });

  it('un envoi en ÉCHEC (jamais parti) : relu aux délais prévus, puis plus rien ; la ligne reste dans « Aucune demande en cours »', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await rendre({ api: '/api/admin/location', mail: { contexte: CONTEXTE } });
    await envoyerDepuis(9);
    const avant = lectures.length;
    // le temps passe comme en vrai : une relecture à chaque délai (jamais deux en même temps)
    let t = 0;
    for (const [i, ms] of DELAIS_RELECTURE_APRES_ENVOI.entries()) {
      await avancer(ms - t); t = ms;
      expect(lectures.length).toBe(avant + i + 1);
      expect(lignesDe('sans_demande')).toEqual([6, 9]);
    }
    expect(lignesDe('mail_envoye')).toEqual([16]);
    await avancer(120_000);
    expect(lectures.length).toBe(avant + DELAIS_RELECTURE_APRES_ENVOI.length);
  });

  it('un envoi depuis une ligne d’une AUTRE catégorie ne déclenche rien de nouveau (les autres catégories ne changent pas)', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8');
    expect(src).toContain('const { bouton, suite } = useMailDeLaLigne(l, ouvertInitial, dansUnBloc);');
    expect(src).toContain('{...(suivreEnvoi && onMailParti !== undefined ? { onEnvoye: () => onMailParti(l.sortieId, (l.mails ?? []).length) } : {})}');
    // le module partagé (Entretiens compris) : `onEnvoye` facultatif, appelé en plus du retrait d'avant
    expect(readFileSync('app/(admin)/admin/(protected)/location/SuiviMail.tsx', 'utf8')).toContain('onEnvoye={() => { retirer(i); onEnvoye?.(); }}');
  });
});
