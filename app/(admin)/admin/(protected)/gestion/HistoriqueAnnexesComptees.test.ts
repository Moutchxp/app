// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { HistoriquePersonne } from './HistoriquePersonne';
import { HistoriqueCible } from './HistoriqueCible';

/**
 * 🔴🔴 Arno (16/12/2026) — une annexe ne doit « jamais être présentée ni comptée comme un logement » (et, au lot de 11h50, « partout où « ses
 * logements » sont comptés ou affichés »). Les deux écrans d'historique d'une fiche, le vrai composant, la route simulée (rien n'est écrit) :
 *   · l'historique de la fiche (`HistoriquePersonne`) — l'en-tête dit le compte de la route, la ligne courte dit « Logements et annexes occupés : » et
 *     « Annexe · Cave, 12 Rue … » ; chaque lien vers l'historique d'un lot reste là ;
 *   · l'écran partagé (`HistoriqueCible`) — « Inclure les mails de ses 1 logement et 2 annexes », « Ne sont montrés que les mails de ses 1 logement et 2
 *     annexes », « tout l’historique de cette annexe → » ; avant : « ses 3 logement(s) », « tout l’historique de ce logement → » sur la cave.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const MAINTENANT = new Date('2026-12-16T12:00:00Z');
const ADRESSE = '12 Rue De L’Abreuvoir, COURBEVOIE';
const OCCUPATIONS = [
  { cle: '625', libelle: ADRESSE, depuis: '2026-12-15', jusqua: null, annexe: null },
  { cle: '626', libelle: ADRESSE, depuis: '2026-12-15', jusqua: null, annexe: 'Annexe · Cave' },
  { cle: '627', libelle: ADRESSE, depuis: '2026-12-15', jusqua: null, annexe: 'Annexe · Parking' },
];
const LOTS_DU_PROPRIETAIRE = OCCUPATIONS.map(({ cle, libelle, annexe }) => ({ cle, libelle, annexe }));
let occupations: unknown[];
let hote: HTMLDivElement;
let racine: Root;
let methodes: string[];
const reponse = (d: unknown) => new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } });
beforeEach(() => {
  occupations = OCCUPATIONS; methodes = [];
  hote = document.createElement('div'); document.body.appendChild(hote); racine = createRoot(hote);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    methodes.push(init?.method ?? 'GET');
    const u = String(url);
    if (u.includes('/historique/pieces')) return reponse({ etat: 'ok', porteurs: [], tronque: false, total: 0 });
    if (u.includes('/historique/frise')) return reponse({ etat: 'ok', data: { tronque: false, mails: [] } });
    if (u.includes('/pieces-drive')) return reponse({ etat: 'ok', depots: [], emplacements: [] });
    const locataire = u.includes('cible=locataire');
    return reponse({ etat: 'ok', data: {
      cible: locataire ? { sorte: 'locataire', cle: 'T549', id: null } : { sorte: 'proprietaire', cle: 'P49', id: null },
      titre: locataire ? 'LOCATAIRE Essai' : 'PROPRIETAIRE Essai',
      sousTitre: locataire ? '1 logement et 2 annexes occupés' : '1 logement et 2 annexes en gestion',
      adresses: [], libelles: {}, proprietaireDuLot: null,
      logementsDuProprietaire: locataire ? [] : LOTS_DU_PROPRIETAIRE,
      occupations: locataire ? occupations : [],
      lignes: [], suite: false, entete: { nbMails: 0 }, selection: { nbMails: 0 },
      interlocuteurs: [], interlocuteursTronques: false, propositions: [],
    } });
  }));
  vi.stubGlobal('open', vi.fn());
});
afterEach(() => { act(() => racine.unmount()); hote.remove(); vi.unstubAllGlobals(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 16; i += 1) await Promise.resolve(); }); };
let ouvert: string | null = null;
async function monterFiche(sorte: 'proprietaire' | 'locataire', cle: string): Promise<void> {
  ouvert = null;
  await act(async () => {
    racine.render(createElement(HistoriquePersonne, {
      cible: { sorte, cle, id: null }, maintenant: MAINTENANT, onRetour: () => {}, onReception: () => {},
      onOuvrirLogement: (c: string) => { ouvert = c; },
      redaction: { schemaPret: true, peutEnvoyer: true, jetonPresent: true, piecesDisponibles: false, signature: 'Service Gestion',
        nomExpediteur: 'Gestion', adresseGestion: 'gestion@exemple.test', delaiAnnulationS: 5, classementDisponible: true } as never,
    } as never));
  });
  await calmer();
}
async function monterEcranPartage(sorte: 'proprietaire' | 'locataire', cle: string): Promise<void> {
  await act(async () => {
    racine.render(createElement(HistoriqueCible, {
      cible: { sorte, cle, id: null }, maintenant: MAINTENANT, onRetour: () => {}, onOuvrirFil: () => {}, onCible: () => {},
    } as never));
  });
  await calmer();
}

describe('l’historique de la FICHE (HistoriquePersonne) : une annexe se dit et se compte annexe', () => {
  it('locataire : l’en-tête « 1 logement et 2 annexes occupés » ; « Logements et annexes occupés : » ; « Annexe · Cave, 12 Rue … » ; les liens restent', async () => {
    await monterFiche('locataire', 'T549');
    expect(hote.querySelector('.hst-sous')?.textContent).toBe('1 logement et 2 annexes occupés');
    const ligne = hote.querySelector('[data-occupations]') as HTMLElement;
    expect(ligne.querySelector('.hdb-occupations-mot')?.textContent).toBe('Logements et annexes occupés :');
    // le titre et sa virgule, d'un seul tenant ; l'espace qui suit est HORS du bloc insécable (sinon le lien d'après déborde à 390 px)
    expect([...ligne.querySelectorAll('[data-occupation-annexe]')].map((x) => [x.textContent, (x as HTMLElement).style.whiteSpace, x.nextSibling?.textContent]))
      .toEqual([['Annexe · Cave,', 'nowrap', ' '], ['Annexe · Parking,', 'nowrap', ' ']]);
    const items = [...ligne.querySelectorAll('.hdb-occupation')].map((x) => x.textContent?.replace(/\s+/g, ' ').trim());
    expect(items[0]).toBe(`${ADRESSE} (depuis le 15/12/2026)`);
    expect(items[1]).toBe(`· Annexe · Cave, ${ADRESSE} (depuis le 15/12/2026)`);
    // chaque lot garde son lien vers son historique (aucune fonction retirée)
    const liens = [...ligne.querySelectorAll('button')];
    expect(liens.length).toBe(3);
    await act(async () => { liens[1].click(); }); await calmer();
    expect(ouvert).toBe('626');
  });
  it('sans annexe : la ligne d’avant, à l’identique (« Logements occupés : », l’adresse seule)', async () => {
    occupations = [OCCUPATIONS[0]];
    await monterFiche('locataire', 'T549');
    const ligne = hote.querySelector('[data-occupations]') as HTMLElement;
    expect(ligne.querySelector('.hdb-occupations-mot')?.textContent).toBe('Logements occupés :');
    expect(ligne.querySelector('[data-occupation-annexe]')).toBeNull();
  });
  it('propriétaire : l’en-tête « 1 logement et 2 annexes en gestion »', async () => {
    await monterFiche('proprietaire', 'P49');
    expect(hote.querySelector('.hst-sous')?.textContent).toBe('1 logement et 2 annexes en gestion');
    expect(methodes.every((m) => m === 'GET')).toBe(true);
  });
});

describe('l’écran partagé (HistoriqueCible) : les mêmes comptes', () => {
  it('propriétaire : « Inclure les mails de ses 1 logement et 2 annexes » ; « Regrouper par logement » reste', async () => {
    await monterEcranPartage('proprietaire', 'P49');
    expect(hote.querySelector('[data-compte-lots-proprietaire]')?.textContent).toBe('Inclure les mails de ses 1 logement et 2 annexes');
    expect(hote.textContent).toContain('Regrouper par logement');
    expect(hote.textContent).not.toContain('logement(s)');
  });
  it('locataire : « ses 1 logement et 2 annexes » ; « Annexe · Cave, 12 Rue … » ; « tout l’historique de cette annexe → »', async () => {
    await monterEcranPartage('locataire', 'T549');
    expect(hote.querySelector('[data-compte-lots-locataire]')?.textContent?.replace(/\s+/g, ' ').trim())
      .toBe('Ne sont montrés que les mails de ses 1 logement et 2 annexes PENDANT son occupation, et ceux qu’il a écrits ou reçus.');
    expect([...hote.querySelectorAll('[data-tranche-annexe]')].map((x) => x.textContent)).toEqual(['Annexe · Cave', 'Annexe · Parking']);
    const boutons = [...hote.querySelectorAll('.hst-tranches-liste button')].map((b) => b.textContent);
    expect(boutons).toEqual(['tout l’historique de ce logement →', 'tout l’historique de cette annexe →', 'tout l’historique de cette annexe →']);
  });
});
