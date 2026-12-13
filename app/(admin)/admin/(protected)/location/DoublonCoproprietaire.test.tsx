// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { validerSansEnvoyer } from './modaleComplementEssai';
import { CreationBien } from './CreationBien';
import { choisirAdresseBan } from './choisirAdresseEssai';
import {
  coordonneesCanoniques, identiques, noteDoublonConfirme, PHRASE_DOUBLON_CONFIRME, saisieComparee, TITRE_DOUBLON_PROPRIETAIRE, type FicheComparee,
} from '../../../../lib/location/doublonProprietaire';

/**
 * 🔴🔴 Arno (13/12/2026) — « Il faut vérifier que le numéro de téléphone et/ou le mail ne font pas déjà partie de nos clients propriétaires, pour éviter
 * les doublons. Si ça arrive, ouvrir une modale pour prévenir l'utilisateur et demander s'il s'agit bien du même propriétaire (faire un comparatif), et lui
 * proposer soit de continuer à créer son nouveau propriétaire, soit de rattacher le propriétaire déjà créé (et donc d'effacer le nouveau en cours de
 * création), soit d'annuler la création et revenir en arrière (avant le clic sur "Ajouter"). » Les VRAIS composants ; routes simulées : rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;
const FICHE_7: FicheComparee = { id: 7, civilite: 'Mme', nom: 'MARTIN', prenom: 'Claire', nomComplet: 'MARTIN Claire', telephones: ['+33622334455'],
  emails: ['claire.martin@exemple.fr'], adresse: '5 rue Haute, 92400 Courbevoie', biens: ['5 rue Haute, Courbevoie'], dansPortefeuille: true };
const FICHE_8: FicheComparee = { ...FICHE_7, id: 8, prenom: 'Claude', nomComplet: 'MARTIN Claude', telephones: ['+33699999999'], emails: ['claire.martin@exemple.fr'], biens: [] };
let container: HTMLDivElement; let root: Root; let posts: Record<string, unknown>[]; let lus: string[];
let doublons: { sujet: string; id: number; nom: string; valeur: string }[]; let fiches: FicheComparee[];
let reponsePost: (c: Record<string, unknown>) => unknown;
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  posts = []; lus = []; doublons = []; fiches = [];
  reponsePost = () => ({ etat: 'ok', data: { logementId: 9 } });
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const c = JSON.parse(String(init.body)) as Record<string, unknown>; posts.push(c);
      return { ok: true, status: 200, json: async () => reponsePost(c) } as unknown as Response;
    }
    const u = String(url); lus.push(u);
    if (u.includes('cartesProprietaires=7')) return ok([{ id: 7, nom: 'MARTIN Claire', telephone: '+33622334455', email: 'claire.martin@exemple.fr', biens: ['5 rue Haute, Courbevoie'] }]);
    if (u.includes('cartesProprietaires=')) return ok([{ id: 1, nom: 'DUPONT Paul', telephone: '+33611111111', email: 'paul@exemple.fr', biens: ['3 rue du Port'] }]);
    if (u.includes('comparatifProprietaires=')) return ok(fiches.filter((f) => u.split('comparatifProprietaires=')[1].split(',').map(Number).includes(f.id)));
    if (u.includes('telephone=') || u.includes('email=')) return ok(doublons);
    return ok(null);
  }) as unknown as typeof fetch;
  Object.defineProperty(window, 'location', { value: { href: '' }, writable: true, configurable: true });
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); document.body.querySelectorAll('.mis-voile').forEach((m) => m.remove()); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const clic = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await calmer(); };
const saisir = async (el: HTMLInputElement, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
const rendre = async () => { await act(async () => { root.render(createElement(CreationBien, { proprietairesInitiaux: [1] })); }); await calmer(); await calmer(); };
const formulaire = () => container.querySelector('[data-copro-formulaire]') as HTMLElement | null;
const modale = () => document.body.querySelector('[data-doublon-proprietaire]') as HTMLElement | null;
const ajouter = async (nom: string, tel: string, mel: string) => {
  await clic(container.querySelector('[data-ajout-copro-bouton]')!);
  const f = formulaire()!;
  await saisir([...f.querySelectorAll('label.cp-champ')].find((l) => l.querySelector('.cp-champ-mot')?.textContent === 'Nom')!.querySelector('input') as HTMLInputElement, nom);
  const [t, m] = [...f.querySelectorAll('input[aria-label="Valeur"]')] as HTMLInputElement[];
  await saisir(t, tel); await saisir(m, mel);
  await act(async () => { (f.querySelector('[data-enregistrer-carte]') as HTMLButtonElement).click(); }); await calmer(); await calmer();
};
const enregistrerLeBien = async () => {
  await clic(container.querySelector('[data-famille="parking"]')!);
  await clic(container.querySelectorAll('[aria-label="Type de parking"] button')[0]);
  await choisirAdresseBan(container.querySelector('.cab-enveloppe input') as HTMLInputElement, '3 rue du Port');
  await clic([...container.querySelectorAll('[data-copropriete] button')].find((b) => b.textContent?.replace('✓ ', '') === 'Non')!);
  await clic([...container.querySelectorAll('[data-question-gestion="bien"] .loc-oui-non button')].find((b) => b.textContent?.replace('✓ ', '') === 'Location seule')!);
  await act(async () => { (container.querySelector('[data-collant] button[type="submit"]') as HTMLButtonElement).click(); }); await validerSansEnvoyer();
  await calmer(); await calmer();
};
const boutonModale = (mot: string) => [...document.body.querySelectorAll('.mis-voile button')].find((b) => b.textContent?.trim() === mot) as HTMLButtonElement | undefined;

describe('🔴🔴 la comparaison : forme canonique de l’annuaire, ce qui est identique', () => {
  it('le téléphone au format international, l’e-mail sans majuscules ni espaces', () => {
    expect(coordonneesCanoniques([{ sorte: 'telephone', valeur: '06 22 33 44 55', libelle: '' }, { sorte: 'email', valeur: ' Claire.Martin@Exemple.FR ', libelle: '' },
      { sorte: 'telephone', valeur: '+33 6 22 33 44 55', libelle: '' }, { sorte: 'telephone', valeur: '', libelle: '' }]))
      .toEqual({ telephones: ['+33622334455'], emails: ['claire.martin@exemple.fr'] });
  });
  it('identiques : le nom, le prénom, chaque téléphone et e-mail communs, l’adresse ; rien d’inventé', () => {
    const s = saisieComparee({ nom: 'martin', prenom: 'Claire', coordonnees: [{ sorte: 'telephone', valeur: '0622334455', libelle: '' }, { sorte: 'email', valeur: 'autre@exemple.fr', libelle: '' }] });
    expect(identiques(s, FICHE_7)).toEqual({ nom: true, prenom: true, telephones: ['+33622334455'], emails: [], adresse: false });
  });
  it('la note du journal : « doublon signalé, création confirmée par Prénom NOM », et les fiches signalées', () => {
    expect(PHRASE_DOUBLON_CONFIRME).toBe('doublon signalé, création confirmée par');
    expect(noteDoublonConfirme('Arnaud JOREL', [{ id: 7, nom: 'MARTIN Claire' }]))
      .toBe('doublon signalé, création confirmée par Arnaud JOREL (mêmes coordonnées que : MARTIN Claire, fiche n° 7)');
  });
});

describe('🔴🔴 au « Valider » de la carte : le comparatif et ses trois choix', () => {
  it('doublon par TÉLÉPHONE : la modale, côte à côte, l’identique surligné ; les trois choix', async () => {
    doublons = [{ sujet: 'proprietaire', id: 7, nom: 'MARTIN Claire', valeur: '06 22 33 44 55' }]; fiches = [FICHE_7];
    await rendre();
    await ajouter('MARTIN', '06 22 33 44 55', 'autre@exemple.fr');
    expect(lus.some((u) => u.includes('telephone=06%2022%2033%2044%2055'))).toBe(true);
    const m = modale()!;
    expect(m).not.toBeNull();
    expect(document.body.querySelector('[data-modale-issue="attention"] .mis-titre')?.textContent).toBe(`⚠ ${TITRE_DOUBLON_PROPRIETAIRE}`);
    expect(m.querySelectorAll('[data-ldp-carte]')).toHaveLength(2);
    const fiche = m.querySelector('[data-ldp-carte="7"]')!;
    const egaux = [...fiche.querySelectorAll('[data-identique]')].map((e) => (e.matches('.ldp-ligne')
      ? `${e.querySelector('dt')?.textContent} = ${e.querySelector('dd')?.textContent}` : e.textContent));
    expect(egaux).toEqual(expect.arrayContaining(['Nom = MARTIN', '+33 6 22 33 44 55']));
    expect(egaux.some((x) => x?.startsWith('E-mails'))).toBe(false);
    expect(fiche.textContent).toContain('5 rue Haute, Courbevoie');
    expect(boutonModale('Rattacher le propriétaire existant')).toBeDefined();
    expect(boutonModale('Continuer la création')).toBeDefined();
    expect(boutonModale('Annuler')).toBeDefined();
    // rien n'est validé tant qu'on n'a pas choisi
    expect(container.querySelector('[data-copro-saisi]')).toBeNull();
  });

  it('« Continuer la création » : le copropriétaire est validé, et l’envoi dit que le doublon a été vu (le serveur le journalise)', async () => {
    doublons = [{ sujet: 'proprietaire', id: 7, nom: 'MARTIN Claire', valeur: '06 22 33 44 55' }]; fiches = [FICHE_7];
    await rendre();
    await ajouter('MARTIN', '06 22 33 44 55', 'autre@exemple.fr');
    await clic(boutonModale('Continuer la création')!);
    expect(modale()).toBeNull();
    expect(container.querySelector('[data-copro-saisi] .cp-nom')?.textContent).toBe('MARTIN');
    await enregistrerLeBien();
    const envoi = posts.find((p) => p.action === 'creer-bien') as { nouveauxCoproprietaires: { confirmeDoublon?: boolean }[]; proprietaireIds: number[] };
    expect(envoi.proprietaireIds).toEqual([1]);
    expect(envoi.nouveauxCoproprietaires[0].confirmeDoublon).toBe(true);
  });

  it('« Rattacher le propriétaire existant » : la fiche devient une carte propriétaire, la saisie est abandonnée (rien n’est fusionné)', async () => {
    doublons = [{ sujet: 'proprietaire', id: 7, nom: 'MARTIN Claire', valeur: 'claire.martin@exemple.fr' }]; fiches = [FICHE_7];
    await rendre();
    await ajouter('MARTIN', '06 00 00 00 01', 'claire.martin@exemple.fr');
    await clic(boutonModale('Rattacher le propriétaire existant')!);
    expect(modale()).toBeNull();
    expect(container.querySelector('[data-carte-proprietaire="7"]')).not.toBeNull();
    expect(container.querySelector('[data-copro-saisi]')).toBeNull();
    expect(formulaire()).toBeNull();
    expect(container.querySelector('[data-ajout-copro]')).not.toBeNull();
    await enregistrerLeBien();
    const envoi = posts.find((p) => p.action === 'creer-bien') as Record<string, unknown>;
    expect(envoi.proprietaireIds).toEqual([1, 7]);
    expect(envoi).not.toHaveProperty('nouveauxCoproprietaires');
  });

  it('« Annuler » : retour avant « + Ajouter » — carte repliée, rien de saisi', async () => {
    doublons = [{ sujet: 'proprietaire', id: 7, nom: 'MARTIN Claire', valeur: 'claire.martin@exemple.fr' }]; fiches = [FICHE_7];
    await rendre();
    await ajouter('MARTIN', '06 00 00 00 01', 'claire.martin@exemple.fr');
    await clic(boutonModale('Annuler')!);
    expect(modale()).toBeNull();
    expect(formulaire()).toBeNull();
    expect(container.querySelector('[data-copro-saisi]')).toBeNull();
    expect(container.querySelector('[data-ajout-copro]')).not.toBeNull();
    await clic(container.querySelector('[data-ajout-copro-bouton]')!);
    expect(([...formulaire()!.querySelectorAll('input[aria-label="Valeur"]')] as HTMLInputElement[]).map((i) => i.value)).toEqual(['', '']);
  });

  it('doublon par E-MAIL seul, et PLUSIEURS fiches : toutes listées, une ligne « Rattacher » par fiche', async () => {
    doublons = [{ sujet: 'proprietaire', id: 7, nom: 'MARTIN Claire', valeur: 'claire.martin@exemple.fr' }, { sujet: 'proprietaire', id: 8, nom: 'MARTIN Claude', valeur: 'claire.martin@exemple.fr' },
      { sujet: 'locataire', id: 3, nom: 'UN LOCATAIRE', valeur: 'claire.martin@exemple.fr' }];
    fiches = [FICHE_7, FICHE_8];
    await rendre();
    await ajouter('LEROY', '06 00 00 00 02', 'Claire.Martin@Exemple.fr');
    expect(lus.some((u) => u.includes('comparatifProprietaires=7,8'))).toBe(true);
    expect([...modale()!.querySelectorAll('[data-doublon-rattacher]')].map((b) => [b.getAttribute('data-doublon-rattacher'), b.textContent]))
      .toEqual([['7', 'Rattacher cette fiche'], ['8', 'Rattacher cette fiche']]);
    expect(modale()!.querySelectorAll('[data-ldp-carte="7"] [data-identique]').length).toBeGreaterThan(0);
  });

  it('aucun doublon (ou seulement un locataire) : la carte est validée sans modale', async () => {
    doublons = [{ sujet: 'locataire', id: 3, nom: 'UN LOCATAIRE', valeur: '06 22 33 44 55' }];
    await rendre();
    await ajouter('MARTIN', '06 22 33 44 55', 'claire.martin@exemple.fr');
    expect(modale()).toBeNull();
    expect(container.querySelector('[data-copro-saisi]')).not.toBeNull();
  });
});

describe('🔴🔴 de nouveau côté serveur, à l’enregistrement', () => {
  it('le serveur signale un doublon (rien n’est créé) : le comparatif s’ouvre ; « Continuer la création » relance avec le doublon confirmé', async () => {
    await rendre();
    await ajouter('MARTIN', '06 22 33 44 55', 'claire.martin@exemple.fr');   // aucun doublon vu par l'écran
    fiches = [FICHE_7];
    reponsePost = (c) => ((c.nouveauxCoproprietaires as { confirmeDoublon?: boolean }[] | undefined)?.[0]?.confirmeDoublon === true
      ? { etat: 'ok', data: { logementId: 9 } }
      : { etat: 'doublon_proprietaire', motif: TITRE_DOUBLON_PROPRIETAIRE, data: { carte: 0, fiches: [{ id: 7, nom: 'MARTIN Claire' }] } });
    await enregistrerLeBien();
    expect(modale()).not.toBeNull();
    await clic(boutonModale('Continuer la création')!);
    await calmer(); await calmer();
    const envois = posts.filter((p) => p.action === 'creer-bien') as { nouveauxCoproprietaires: { confirmeDoublon?: boolean }[] }[];
    expect(envois).toHaveLength(2);
    expect(envois[0].nouveauxCoproprietaires[0].confirmeDoublon).toBeUndefined();
    expect(envois[1].nouveauxCoproprietaires[0].confirmeDoublon).toBe(true);
  });

  it('la structure : contrôlé AVANT toute écriture, « Continuer » journalisé, aucune écriture dans les lectures du doublon (jamais de fusion)', () => {
    const repo = readFileSync('app/lib/location/creationBienRepo.ts', 'utf8').replace(/\s+/g, ' ');
    const f = repo.slice(repo.indexOf('export async function preparerNouveauxCoproprietaires('), repo.indexOf('async function creerBienInterne('));
    expect(f).toContain('const fiches = await proprietairesEnDoublon(c.coordonnees);');
    expect(f).toContain("if (fiches.length > 0 && item.confirmeDoublon !== true) return { ok: false, motif: TITRE_DOUBLON_PROPRIETAIRE, doublon: { carte: i, fiches } };");
    expect(f).toContain('noteDoublonConfirme(await nomDeLAuteur(auteur), fiches)');
    const annuaire = readFileSync('app/lib/gestion/annuaireEditionRepo.ts', 'utf8');
    expect(annuaire).toContain("coordonnée(s)${options.noteJournal ? ` — ${options.noteJournal}` : ''}`");
    const lectures = readFileSync('app/lib/location/doublonProprietaireRepo.ts', 'utf8');
    expect(lectures).not.toMatch(/\b(INSERT|UPDATE|DELETE|MERGE)\b/);
  });
});
