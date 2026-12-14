// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
const nav = vi.hoisted(() => ({ chemin: '/admin/gestion', push: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.chemin, useRouter: () => ({ push: nav.push }) }));
import { ResumeBienFiche } from './ResumeBien';
import { ModifierFicheBien } from './ModifierFicheBien';
import { EVENEMENT_BIEN_MODIFIE, AVERTISSEMENT_SORTIE, HistoriqueEncart, INTERVALLE_VERSION_MS } from './EditionEncart';
import { valeursDepuis } from '../../../../lib/location/encartBien';
import { gestesPour } from '../../../../lib/gestion/statutBien';
import type { ComplementsFiche } from '../../../../lib/location/bienComplet';
import type { FicheLot } from '../../../../lib/gestion/annuaireRepo';
import type { LectureFiche } from '../../../../lib/location/ficheBienEntiereRepo';
import { choisirAdresseBan } from '../location/choisirAdresseEssai';

/**
 * 🔴 Arno (23/10/2026, réponse « B », puis sa précision du même jour : la PAGE « Ajouter un nouveau bien », à l'identique, sans le bloc
 * « Propriétaire(s) », numérotation d'origine, barre « Reste à renseigner », « Enregistrer les modifications ») — LA FICHE DU BIEN SE
 * MODIFIE EN ENTIER, avec les vrais composants et un `fetch` simulé :
 *   · UN seul « Modifier » (les cinq « Modifier » par groupe sont retirés, accord d'Arno) ouvre le formulaire « Nouveau bien » ENTIER,
 *     pré-rempli (adresse, famille, caractéristiques, situation, annexes, copropriété, DPE, PNO, statut, commentaire) ;
 *   · aucune valeur perdue : relue telle quelle, la saisie ne compte aucun changement, et l'envoi rend chaque valeur lue ;
 *   · Valider → contre-validation « Champ : ancienne → nouvelle » → Confirmer → UNE requête (version jointe) → succès ; refus, conflit
 *     de version (« Ce bien a été modifié par ailleurs — recharger ? ») ; Annuler / Échap ; « Modifications non enregistrées » ;
 *   · la mise à jour automatique : l'empreinte relue toutes les quelques secondes ; un changement prévient la page et le formulaire ;
 *   · le MÊME composant dans la Gestion et dans la Location.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data }) }) as unknown as Response;

const FICHE = { id: 7, numero: '373', nature: 'Appartement', typeBien: 'T3', immeuble: '15 rue Carle Hebert', adresse: '15 rue Carle Hebert', commune: 'COURBEVOIE',
  codePostal: '92400', debut: '2019-03-01', fin: null, absent: false, surfaceM2: null, proprietaireId: 146, proprietaireNom: 'X' } as unknown as FicheLot;
const RESUME = {
  caracteristiques: { famille: 'Logement', type: 'Appartement', meuble: false, nombrePieces: 3, etage: '2', porte: '21', batiment: 'B', escalier: null, numLotCopro: '12',
    surfaceHabitableM2: 64.2, surfaceCarrezM2: 61.8, surfaceExterieureM2: null, surfaceM2: null, annexes: [], familleCle: 'logement', typeLogement: 'Appartement',
    typeLocal: null, parkingSituation: null, parkingType: null, epoqueConstruction: null, chauffage: null, annexesDetail: [] },
  situation: { batiment: 'B', escalier: null, etage: '2', porte: '21', precisionAcces: null, ascenseur: true, digicode: false, digicodeCode: null },
  copropriete: { numLotCopro: '12', syndic: null, derniereAg: null, agApplicable: true },
  dpe: { classe: 'D', nonSoumis: false, date: '2024-03-01', assurancePno: null, pnoDateAnniversaire: null },
  commentaire: 'Avant.',
  proprietaires: [], gestion: { enGestionBien: true, zone: 'autre', bareme: null, entretienAPrevoir: false, entretiens: [] },
  location: { statut: 'libre', locataires: [], entree: null, loyer: null, loyerSource: null, depot: null, prelevement: null },
};
const VALEURS = valeursDepuis({ categorie: 'logement', adresse: '15 rue Carle Hebert', codePostal: '92400', commune: 'COURBEVOIE', etage: '2', porte: '21', numLotCopro: '12',
  surfaceCarrezM2: 61.8, surfaceExterieureM2: null },
{ typeLogement: 'appartement', meuble: false, nombrePieces: 3, surfaceHabitableM2: 64.2, batiment: 'B', ascenseur: true, digicode: false, commentaire: 'Avant.',
  dpeClasse: 'D', dpeDate: '2024-03-01', entretienAPrevoir: true, entretiens: [{ sorte: 'chaudiere', nom: null, dateAnniversaire: '2026-11-01' }], assurancePno: true,
  pnoDateAnniversaire: '2026-05-01', epoqueConstruction: '1949-1974', chauffage: null, idFiscal: '921234567890', chargesCopro: 'agence', derniereAg: '2026-06-15',
  syndicId: 31, syndicNom: 'CABINET ESSAI', precisionAcces: 'Au fond', escalier: '2' } as unknown as ComplementsFiche);
const CAVE = { id: 31, categorie: 'cave' as const, etage: '-1', porte: '', numLotCopro: '40', nomAnnexe: '', annotation: 'Clé chez le gardien', detachee: false,
  parkingSituation: '', parkingType: '', autreAdresse: false, adresse: '15 rue Carle Hebert', codePostal: '92400', commune: 'COURBEVOIE', adresseModifiable: true };
const LECTURE: LectureFiche = {
  version: 'v1',
  encart: { valeurs: VALEURS, famille: 'logement', annexe: false, avecIdFiscal: true, avecCharges: true, avecAg: true, avecEntretien: true, adresseModifiable: true, avecPno: true,
    digicodeImmeuble: null, categorie: 'logement', adresse: '15 rue Carle Hebert', codePostal: '92400', commune: 'COURBEVOIE', nomAnnexe: null },
  annexes: [CAVE],
  statut: { statut: 'en_gestion', depuis: '2019-03-01', gestes: gestesPour('en_gestion'), disponible: true, suitLot: null },
  proprietaires: ['DURAND Léa'], mandat: { sorte: 'gestion', lignes: ['Mandat de gestion n° MG-41'] },
};

let container: HTMLDivElement;
let root: Root;
let reponsePost: () => Promise<Response>;
let version: string;
let lecture: LectureFiche;
let occupees: unknown[];
let appels: { url: string; init?: RequestInit }[];
let ficheLot: FicheLot;
const RETOUR = { href: '/admin/gestion?ecran=annuaire&fiche=lot-7', mot: 'Fiche du bien' };
beforeEach(() => {
  nav.chemin = '/admin/gestion'; nav.push.mockReset(); ficheLot = FICHE;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  appels = []; version = 'v1'; lecture = LECTURE; occupees = [];
  reponsePost = async () => ok({ changements: [{ cle: 'commentaire', champ: 'Commentaire libre', avant: 'Avant.', apres: 'Après.' }], notes: [] });
  global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    appels.push({ url: u, init });
    if (init?.method === 'POST') return reponsePost();
    if (u.includes('?resume=')) return ok(RESUME);
    if (u.includes('?versionBien=')) return ok({ version });
    if (u.includes('?ficheEntiere=')) return ok(lecture);
    if (u.includes('?apercuArchivage=')) return ok({ occupees });
    if (u.startsWith('/api/admin/gestion/annuaire?lot=')) return ok(ficheLot);
    return ok(null);
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ''; vi.restoreAllMocks(); vi.useRealTimers(); });

const attendre = async () => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };
const rendre = async (modifiable = true) => { await act(async () => { root.render(createElement(ResumeBienFiche, { f: FICHE, ouvrir: () => {}, modifiable })); }); await attendre(); };
const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const clic = async (sel: string | HTMLElement) => { const e = typeof sel === 'string' ? q(sel) : sel; if (!e) throw new Error(`absent : ${String(sel)}`); await act(async () => { e.click(); }); await attendre(); };
const saisir = async (e: HTMLInputElement | HTMLTextAreaElement, v: string) => {
  const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); });
  await attendre();
};
/** Le champ d'un libellé du formulaire (« Commune », « Surface Carrez/Boutin m² »…). */
const champ = (mot: string): HTMLInputElement | HTMLTextAreaElement => {
  const l = [...document.querySelectorAll('form.loc-page label')].find((x) => (x.firstChild?.textContent ?? x.textContent ?? '').trim().startsWith(mot));
  const e = l?.querySelector('input, textarea, select');
  if (!e) throw new Error(`champ absent : ${mot}`);
  return e as HTMLInputElement;
};
const commentaire = () => q('form.loc-page textarea[maxlength="4000"]') as HTMLTextAreaElement;
const modale = () => q('.mis-boite') as HTMLElement | null;
const posts = () => appels.filter((a) => a.init?.method === 'POST');
/** La PAGE « Modifier » (celle de `/admin/{gestion|location}/bien/[id]/modifier`). */
const ouvrir = async () => { await act(async () => { root.render(createElement(ModifierFicheBien, { lotId: 7, retour: RETOUR })); }); await attendre(); };

describe('🔴 UN seul « Modifier » mène à la page « Ajouter un nouveau bien », pré-remplie', () => {
  it('sans droit de modifier : aucun « Modifier »', async () => {
    await rendre(false);
    expect(q('[data-modifier-fiche]')).toBeNull();
  });

  it('un seul « Modifier » — un LIEN vers la page de la tuile ; les cinq « Modifier » par groupe ont disparu ; l’encart n’a aucun champ', async () => {
    await rendre();
    expect(document.querySelectorAll('[data-modifier-fiche]')).toHaveLength(1);
    expect(q('[data-modifier-fiche]')?.getAttribute('href')).toBe('/admin/gestion/bien/7/modifier');
    act(() => root.unmount()); root = createRoot(container); nav.chemin = '/admin/location/bien/7';
    await rendre();
    expect(q('[data-modifier-fiche]')?.getAttribute('href')).toBe('/admin/location/bien/7/modifier');
    expect(document.querySelectorAll('[data-modifier-groupe]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-resume-bien] input, [data-resume-bien] textarea, [data-resume-bien] select')).toHaveLength(0);
  });

  it('la page : TOUS les blocs de « Nouveau bien » SAUF « Propriétaire(s) », numérotation d’origine (2…8), pré-remplis', async () => {
    await ouvrir();
    expect(q('.loc-titre')?.textContent).toBe('Modifier le bien');
    expect(q('.loc-retour a')?.getAttribute('href')).toBe(RETOUR.href);
    expect(q('[aria-labelledby="loc-b1"]')).toBeNull();
    expect(q('[data-rappel-proprietaires]')).toBeNull();
    expect([...document.querySelectorAll('form.loc-page section.loc-section > h3 .pastille-bloc')] /* (29/11/2026, décision (a)) la pastille partagée */.map((x) => x.textContent)).toEqual(['2', '3', '4', '5', '6', '7', '8']);
    expect(q('[data-famille="logement"]')?.getAttribute('aria-pressed')).toBe('true');
    expect((q('[data-bloc-bien] [aria-label="Type de logement"] [aria-pressed="true"]'))?.textContent).toMatch(/Appartement/);
    expect(champ('Surface Carrez/Boutin m²').value).toBe('61,8');
    expect(champ('Surface habitable (m²)').value).toBe('64,2');
    expect(champ('Code postal').value).toBe('92400');
    expect(champ('Commune').value).toBe('Courbevoie'); // 🔴 (lot 7a) le RAPPEL de la commune : la fonction d'affichage unique (la valeur enregistrée reste celle d'avant)
    // (17/11/2026) le bâtiment attend la lecture des digicodes (« chargement… ») : on attend qu'elle ait répondu
    for (let i = 0; i < 40 && q('[data-digicodes-charge]') !== null; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
    expect(champ('Bâtiment').value).toBe('B');
    expect(champ('Escalier').value).toBe('2');
    expect(champ('N° de lot (règlement de copropriété)').value).toBe('12');
    expect((q('[data-id-fiscal] input') as HTMLInputElement).value).toBe('921234567890');
    expect((q('[data-derniere-ag] input') as HTMLInputElement).value).toBe('2026-06-15');
    expect((q('[data-pno-date] input') as HTMLInputElement).value).toBe('2026-05-01');
    expect(q('[data-annexe-id="31"]')).not.toBeNull();
    expect(q('[data-bloc-statut-modification]')?.textContent).toContain('Mandat de gestion n° MG-41');
    expect(commentaire().value).toBe('Avant.');
    // La barre de « Nouveau bien » : « Reste à renseigner » (une information), « Annuler », le bouton rouge.
    expect(q('[data-etat-modification]')?.textContent).toBe('Tout l’obligatoire est renseigné.');
    expect(q('[data-valider-modification]')?.textContent).toBe('Enregistrer les modifications');
    expect((q('[data-valider-modification]') as HTMLButtonElement).disabled).toBe(false);
    expect(document.querySelectorAll('[data-modifier-groupe], [data-bascule-detail]')).toHaveLength(0);
    // Rien de changé : rien à enregistrer, et c'est dit.
    await clic('[data-valider-modification]');
    expect(modale()?.textContent).toContain('Aucune modification');
    expect(posts()).toHaveLength(0);
  });

  it('les valeurs de l’import WIPPIMMO, quand la Location est vide, sont DITES (jamais recopiées)', async () => {
    lecture = { ...LECTURE, encart: { ...LECTURE.encart, valeurs: { ...VALEURS, typeLogement: '', nombrePieces: '', meuble: '' } } };
    ficheLot = { ...FICHE, nature: 'Appartement meublé', typeBien: 'T3' } as FicheLot;
    await ouvrir();
    expect(q('[data-importe]')?.textContent).toBe('Affiché d’après l’import WIPPIMMO tant que ces champs sont vides : Type : Logement · Appartement · Meublé : oui · Pièces : 3.');
    // « Reste à renseigner » le dit — sans bloquer : une fiche existante ne l'est jamais par les obligatoires de la création.
    expect(q('[data-etat-modification]')?.textContent).toBe('Reste à renseigner (1) : Le type de logement est obligatoire.');
  });
});

describe('🔴 aucune valeur perdue, contre-validation, enregistrement', () => {
  it('un changement → contre-validation « Champ : ancienne → nouvelle » ; Confirmer → UNE requête qui rend CHAQUE valeur lue ; succès ; la page est prévenue', async () => {
    await ouvrir();
    await saisir(commentaire(), 'Après.');
    await clic('[data-valider-modification]');
    expect([...document.querySelectorAll('[data-contre-validation] li')].map((l) => l.textContent)).toEqual(['Commentaire libre : Avant. → Après.']);
    const annonces: unknown[] = [];
    const ecoute = (e: Event) => annonces.push((e as CustomEvent).detail);
    window.addEventListener(EVENEMENT_BIEN_MODIFIE, ecoute);
    const confirmer = q('[data-confirmer-modification]')!;
    await act(async () => { confirmer.click(); confirmer.click(); });
    await attendre();
    expect(posts()).toHaveLength(1);
    const p = posts()[0];
    expect((p.init?.headers as Record<string, string>)['x-svav-confirmation']).toBe('propre');
    expect(p.url).toBe('/api/admin/gestion/annuaire/location');
    const corps = JSON.parse(String(p.init?.body));
    expect(corps).toMatchObject({ action: 'modifier-fiche-bien', id: 7, saisie: { version: 'v1', statut: null } });
    // AUCUN CHAMP PERDU : chaque valeur lue repart telle quelle, seul le commentaire change.
    expect(corps.saisie.valeurs).toEqual({ ...VALEURS, commentaire: 'Après.' });
    const { adresseModifiable: _x, ...cave } = CAVE;
    expect(corps.saisie.annexes).toEqual([cave]);
    expect(modale()?.textContent).toContain('Modifications enregistrées');
    expect(annonces).toContainEqual({ lotId: 7 });
    window.removeEventListener(EVENEMENT_BIEN_MODIFIE, ecoute);
    await clic('[data-fermer-succes-modification]');
    expect(nav.push).toHaveBeenCalledWith(RETOUR.href);   // retour à la fiche
  });

  it('« Revenir à la saisie » garde la saisie ; refus du serveur → modale rouge, la saisie reste', async () => {
    await ouvrir();
    await saisir(commentaire(), 'Après.');
    await clic('[data-valider-modification]');
    await clic('[data-revenir-saisie]');
    expect(commentaire().value).toBe('Après.');
    reponsePost = async () => ({ ok: false, status: 400, json: async () => ({ etat: 'refus', motif: 'La date du DPE ne peut pas être dans le futur.' }) }) as unknown as Response;
    await clic('[data-valider-modification]');
    await clic('[data-confirmer-modification]');
    expect(modale()?.getAttribute('role')).toBe('alertdialog');
    expect(modale()?.textContent).toContain('La date du DPE ne peut pas être dans le futur.');
    await clic('[data-fermer-erreur-modification]');
    expect(commentaire().value).toBe('Après.');
  });

  it('le statut : seules les transitions permises ; la contre-validation dit ce que le dossier Drive deviendra', async () => {
    await ouvrir();
    expect([...document.querySelectorAll('[data-statut-vers]')].map((e) => (e as HTMLElement).dataset.statutVers)).toEqual(['inchange', 'ancienne_gestion', 'location_seule']);
    await clic('[data-statut-vers="location_seule"]');
    await clic('[data-valider-modification]');
    const lignes = [...document.querySelectorAll('[data-contre-validation] li')].map((l) => l.textContent);
    expect(lignes[0]).toMatch(/^Statut du bien : En gestion → Location seule \(au \d{2}\/\d{2}\/\d{4}\)$/);
    expect(modale()?.textContent).toContain('son dossier Drive passe dans « Base de données location seule »');
    expect(modale()?.textContent).toContain('Le mail de portefeuille part');
  });

  it('« Supprimer » une annexe existante = la sortir du portefeuille ; louée : l’avertissement, puis la confirmation part avec la saisie', async () => {
    occupees = [{ occupationId: 4 }];
    await ouvrir();
    const carte = q('[data-annexe-id="31"]')!;
    await clic([...carte.querySelectorAll('button')].find((b) => b.textContent === 'Supprimer') as HTMLElement);
    expect(q('[data-confirmer-suppression]')?.textContent).toContain('Sortir cette annexe du portefeuille à la validation');
    await clic([...document.querySelectorAll('[data-confirmer-suppression] button')].find((b) => b.textContent === 'Oui, supprimer') as HTMLElement);
    expect(q('[data-annexe-sortie="31"]')).not.toBeNull();
    await clic('[data-valider-modification]');
    expect(modale()?.textContent).toContain('est louée : la sortir du portefeuille clôt sa location en cours');
    await clic('[data-confirmer-modification]');
    expect(JSON.parse(String(posts()[0].init?.body)).saisie).toMatchObject({ confirmeOccupation: true, annexes: [{ id: 31, sortir: true }] });
  });
});

describe('🔴 « Ce bien a été modifié par ailleurs — recharger ? » et la mise à jour automatique', () => {
  it('le serveur refuse une version dépassée → la modale le dit ; « Recharger » relit la fiche', async () => {
    await ouvrir();
    reponsePost = async () => ({ ok: true, status: 200, json: async () => ({ etat: 'conflit', motif: 'Ce bien a été modifié par ailleurs — recharger ?' }) }) as unknown as Response;
    await saisir(commentaire(), 'Après.');
    await clic('[data-valider-modification]');
    await clic('[data-confirmer-modification]');
    expect(modale()?.textContent).toContain('Ce bien a été modifié par ailleurs — recharger ?');
    const lectures = () => appels.filter((a) => a.url.includes('?ficheEntiere=')).length;
    const avant = lectures();
    lecture = { ...LECTURE, version: 'v2', encart: { ...LECTURE.encart, valeurs: { ...VALEURS, commentaire: 'D’un collègue.' } } };
    await clic('[data-recharger-conflit]');
    expect(lectures()).toBe(avant + 1);
    expect(commentaire().value).toBe('D’un collègue.');
  });

  it('toutes les quelques secondes : une autre empreinte prévient la page ET le formulaire ouvert (bandeau « Recharger »)', async () => {
    vi.useFakeTimers();
    await ouvrir();
    expect(q('[data-conflit-version]')).toBeNull();
    const annonces: unknown[] = [];
    window.addEventListener(EVENEMENT_BIEN_MODIFIE, (e) => annonces.push((e as CustomEvent).detail));
    version = 'v2';
    await act(async () => { await vi.advanceTimersByTimeAsync(INTERVALLE_VERSION_MS); });
    await attendre();
    expect(annonces).toContainEqual({ lotId: 7 });   // la page est prévenue
    expect(q('[data-conflit-version]')?.textContent).toContain('Ce bien a été modifié par ailleurs — recharger ?');
    expect(q('[data-etat-modification]')?.textContent).toBe('Ce bien a été modifié par ailleurs — recharger ?');
  });
});

describe('🔴 Annuler, Échap, sortie de page', () => {
  it('sans changement : « Annuler » (et Échap) revient à la fiche ; avec changement : la question, « Abandonner » revient ; rien d’écrit', async () => {
    await ouvrir();
    await clic('[data-annuler-modification]');
    expect(nav.push).toHaveBeenLastCalledWith(RETOUR.href);
    nav.push.mockReset();
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    await attendre();
    expect(nav.push).toHaveBeenLastCalledWith(RETOUR.href);
    nav.push.mockReset();
    await saisir(commentaire(), 'Après.');
    await clic('[data-annuler-modification]');
    expect(modale()?.textContent).toContain('Abandonner les modifications ?');
    expect(nav.push).not.toHaveBeenCalled();
    await clic('[data-abandonner-modification]');
    expect(nav.push).toHaveBeenLastCalledWith(RETOUR.href);
    expect(posts()).toHaveLength(0);
  });

  it('« Modifications non enregistrées » en quittant, seulement s’il y a des changements', async () => {
    await ouvrir();
    const quitter = () => { const e = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent; window.dispatchEvent(e); return e; };
    expect(quitter().defaultPrevented).toBe(false);
    await saisir(commentaire(), 'Après.');
    expect(quitter().defaultPrevented).toBe(true);
    expect(AVERTISSEMENT_SORTIE).toMatch(/^Modifications non enregistrées/);
    const lien = document.createElement('a'); lien.href = '/admin/location'; document.body.appendChild(lien);
    const question = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const e = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }); lien.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(question).toHaveBeenCalledWith(`${AVERTISSEMENT_SORTIE} Quitter quand même ?`);
  });

  it('la fiche reste celle d’avant : « Voir le détail du bien » déplie et replie l’encart', async () => {
    await rendre();
    await clic('[data-bascule-detail]');
    expect(q('[data-resume-bien]')?.dataset.deplie).toBe('oui');
    await clic('[data-bascule-detail]');
    expect(q('[data-resume-bien]')?.dataset.deplie).toBe('non');
  });
});

describe('🔴 relecture et Historique', () => {
  it('le bien modifié ailleurs dans la page ou le retour sur l’onglet : l’encart se relit', async () => {
    await rendre();
    const resumes = () => appels.filter((a) => a.url.includes('?resume=')).length;
    const avant = resumes();
    await act(async () => { window.dispatchEvent(new CustomEvent(EVENEMENT_BIEN_MODIFIE, { detail: { lotId: 7 } })); });
    await attendre();
    expect(resumes()).toBe(avant + 1);
    await act(async () => { window.dispatchEvent(new CustomEvent(EVENEMENT_BIEN_MODIFIE, { detail: { lotId: 8 } })); });
    await attendre();
    expect(resumes()).toBe(avant + 1);
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    await attendre();
    expect(resumes()).toBe(avant + 2);
  });

  it('« Modifications de la fiche du bien » : repliée avec son compte ; dépliée : la ligne, la date, l’auteur', async () => {
    global.fetch = vi.fn(async (url: string) => { appels.push({ url: String(url) }); return ok([{ id: 12, quand: '2026-10-21 23:55:18.553996+02', texte: 'Commentaire — Commentaire libre : Avant. → Après.', par: 'arno@exemple.test' }]); }) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(HistoriqueEncart, { lotId: 7 })); }); await attendre();
    expect(q('[data-historique-encart] .gst-compte')?.textContent).toBe('1');
    await clic('[data-historique-encart] button');
    expect(q('[data-modification-encart="12"]')?.textContent).toBe('Commentaire — Commentaire libre : Avant. → Après.21/10/2026 à 23:55 · par arno@exemple.test');
  });
});

describe('🔴 le MÊME écran dans la Gestion et dans la Location', () => {
  const src = (f: string) => readFileSync(f, 'utf8');
  it('les deux pages « Modifier » rendent le MÊME composant que « Ajouter un nouveau bien », dans la même section de page', () => {
    expect(src('app/(admin)/admin/(protected)/location/bien/[id]/page.tsx')).toContain('<FicheCommuneLocation');
    expect(src('app/(admin)/admin/(protected)/gestion/Annuaire.tsx')).toContain('<ResumeBienFiche ');
    expect(src('app/(admin)/admin/(protected)/gestion/ResumeBien.tsx')).toContain('href={avecRetour(adresseModifier(f.id, depuisLaLocation), retourDeLaPage())}'); // 🔴 (16h59) le lien de retour transmis
    for (const f of ['location/bien/[id]/modifier/page.tsx', 'gestion/bien/[id]/modifier/page.tsx']) {
      const p = src(`app/(admin)/admin/(protected)/${f}`);
      expect(p, f).toContain('<section className="gst-page">');
      expect(p, f).toContain('<ModifierFicheBien lotId={id} retour={retourVersLaFiche(id, ');
    }
    expect(src('app/(admin)/admin/(protected)/gestion/ModifierFicheBien.tsx')).toContain('<CreationBien ');
    const nouveau = src('app/(admin)/admin/(protected)/location/nouveau-bien/page.tsx');
    expect(nouveau).toContain('<section className="gst-page">');
    expect(nouveau).toContain('<CreationBien proprietairesInitiaux={ids} '); // (16h49, point 3) + le droit de modifier le syndic ouvert en fenêtre
  });
});

describe('🔴 Arno (25/10/2026) — choix en cascade remis à zéro, en MODIFICATION d’un bien existant', () => {
  it('Logement → Local : les champs propres au logement sont vidés (message) ; l’envoi ne porte que le chemin choisi, les champs communs intacts', async () => {
    await ouvrir();
    await clic('[data-famille="local"]');
    expect(q('[data-chemin-efface]')?.textContent).toBe('Les informations propres à « Logement » ont été effacées.');
    await clic([...document.querySelectorAll('[aria-label="Type de local"] button')][1] as HTMLElement);
    // 🔴 (Arno, 04/12/2026) la surface Carrez/Boutin, vidée par la cascade, est OBLIGATOIRE pour un local : la modification est refusée
    // tant qu'elle n'est pas ressaisie (« Il manque : … »), rien n'est envoyé ; ressaisie, elle part avec le chemin choisi.
    expect(champ('Surface Carrez/Boutin m²').value).toBe('');
    await clic('[data-valider-modification]');
    expect(document.querySelector('[data-modale-issue]')?.textContent).toContain('Il manque : Indiquez la surface Carrez/Boutin.');
    expect(posts()).toEqual([]);
    await clic([...document.querySelectorAll('[data-modale-issue] button')].find((b) => b.textContent === 'Fermer') as HTMLElement);
    await saisir(champ('Surface Carrez/Boutin m²'), '45');
    await clic('[data-valider-modification]');
    const confirmer = q('[data-confirmer-modification]')!;
    await act(async () => { confirmer.click(); });
    await attendre();
    const corps = JSON.parse(String(posts()[0].init?.body));
    const v = corps.saisie.valeurs as Record<string, string>;
    expect([v.categorie, v.typeLogement, v.meuble, v.nombrePieces, v.surfaceHabitableM2, v.surfaceCarrezM2]).toEqual(['local', '', '', '', '', '45']);
    expect(v.typeLocal).not.toBe('');
    // Les champs communs ne bougent pas.
    expect([v.adresse, v.codePostal, v.dpeClasse, v.commentaire, v.etage, v.porte]).toEqual([VALEURS.adresse, VALEURS.codePostal, VALEURS.dpeClasse, VALEURS.commentaire, VALEURS.etage, VALEURS.porte]);
  });
});

describe('🔴 Arno (06/11/2026, 461) — « Copropriété : Oui / Non » dans la MODIFICATION du bien', () => {
  it('pré-rempli depuis le bien (Oui) ; « Non » choisi : la contre-validation le dit, la valeur part avec la saisie', async () => {
    lecture = { ...LECTURE, encart: { ...LECTURE.encart, avecCopropriete: true, valeurs: { ...VALEURS, copropriete: 'oui' } } };
    await ouvrir();
    const bloc = q('[data-copropriete]')!;
    expect(bloc.querySelector('h4')?.innerHTML).toBe('Copropriété <span class="loc-oblig">*</span>'); // 🔴 (Arno, 04/12/2026) obligatoire
    const bouton = (mot: string) => [...bloc.querySelectorAll('button')].find((b) => b.textContent?.replace('✓ ', '') === mot) as HTMLButtonElement;
    expect(bouton('Oui').getAttribute('aria-pressed')).toBe('true');
    await clic(bouton('Non'));
    await clic('[data-valider-modification]');
    expect([...document.querySelectorAll('[data-contre-validation] li')].map((l) => l.textContent)).toEqual(['Copropriété : oui → non']);
    await clic('[data-confirmer-modification]');
    expect(JSON.parse(String(posts()[0].init?.body)).saisie.valeurs).toMatchObject({ copropriete: 'non' });
  });
  it('sans la migration 461 (ou sur une annexe) : aucun choix proposé', async () => {
    lecture = { ...LECTURE, encart: { ...LECTURE.encart, avecCopropriete: false } };
    await ouvrir();
    expect(q('[data-copropriete]')).toBeNull();
  });
});

/**
 * 🔴🔴 Arno (17/11/2026, « Adresses uniformisées », lot 3) — « les adresses des biens (« Nouveau bien », « Modifier le bien », annexes à une autre
 * adresse) passent sur ChampAdresseBan réutilisé tel quel ; plus de Code postal / Commune tapés à la main ; […] aucune adresse existante réécrite. »
 */
describe('🔴 « Modifier le bien » : l’adresse se choisit dans la liste ; une adresse non touchée part sans rien de plus', () => {
  it('code postal et commune en lecture seule ; une autre modification : l’adresse part telle quelle, sans « adresseSaisie » (jamais requalifiée)', async () => {
    await ouvrir();
    expect((q('[data-adresse-bien="bien"] [data-adresse-cp]') as HTMLInputElement).readOnly).toBe(true);
    expect((q('[data-adresse-bien="bien"] [data-adresse-commune]') as HTMLInputElement).readOnly).toBe(true);
    await saisir(commentaire(), 'Après.');
    await clic('[data-valider-modification]');
    await clic('[data-confirmer-modification]');
    const saisie = JSON.parse(String(posts()[0].init?.body)).saisie;
    expect(saisie).not.toHaveProperty('adresseSaisie');
    expect(saisie.valeurs).toMatchObject({ adresse: '15 rue Carle Hebert', codePostal: '92400', commune: 'COURBEVOIE' });
  });

  it('une adresse tapée sans être choisie : refusée à l’écran, rien n’est envoyé ; choisie : code postal et commune remplis, « liste » envoyée', async () => {
    await ouvrir();
    await saisir(q('[data-adresse-bien="bien"] .cab-enveloppe input') as HTMLInputElement, '17 rue Carle Hebert');
    expect(q('[data-adresse-bien="bien"] [data-adresse-a-choisir]')?.textContent).toContain('Adresse absente de la liste ?');
    await clic('[data-valider-modification]');
    expect(modale()?.textContent).toContain('Choisissez l’adresse dans la liste proposée');
    expect(posts()).toHaveLength(0);
    await clic([...document.querySelectorAll('.mis-boite button')].at(-1) as HTMLElement);
    await choisirAdresseBan(q('[data-adresse-bien="bien"] .cab-enveloppe input') as HTMLInputElement, '17 Rue Carle Hebert', '92400', 'Courbevoie');
    expect((q('[data-adresse-bien="bien"] [data-adresse-commune]') as HTMLInputElement).value).toBe('Courbevoie'); // 🔴 (lot 7a) le RAPPEL de la commune : la fonction d'affichage unique (la valeur enregistrée reste celle d'avant)
    await clic('[data-valider-modification]');
    await clic('[data-confirmer-modification]');
    const saisie = JSON.parse(String(posts()[0].init?.body)).saisie;
    expect(saisie.adresseSaisie).toEqual({ nature: 'liste', pays: null, horsListeConfirme: false, sansNumeroConfirme: false });
    expect(saisie.valeurs).toMatchObject({ adresse: '17 Rue Carle Hebert', codePostal: '92400', commune: 'COURBEVOIE' });
  });

  it('une adresse « hors liste » lue : saisie libre, marquée « hors liste — à vérifier »', async () => {
    lecture = { ...LECTURE, encart: { ...LECTURE.encart, adresseNature: 'hors_liste' } };
    await ouvrir();
    expect(q('[data-adresse-bien="bien"] [data-adresse-marque]')?.textContent).toBe('hors liste — à vérifier');
    expect((q('[data-adresse-bien="bien"] [data-adresse-libre]') as HTMLInputElement).value).toBe('15 rue Carle Hebert');
    expect((q('[data-adresse-bien="bien"] [data-adresse-cp]') as HTMLInputElement).readOnly).toBe(false);
  });

  it('un bien importé de WIPPIMMO : l’adresse reste montrée, figée, comme avant', async () => {
    lecture = { ...LECTURE, encart: { ...LECTURE.encart, adresseModifiable: false } };
    await ouvrir();
    expect(q('[data-adresse-figee]')).not.toBeNull();
    expect(q('[data-adresse-bien="bien"]')).toBeNull();
  });
});

describe('🔴🔴 Arno (13/12/2026) — le TAUX DE GESTION, modifiable dans « Modifier » (double validation, ancienne valeur dite)', () => {
  const LOUE = { gere: true, annexeDe: null, modifiable: true, taux: { tauxHt: 4.5, base: 'cc' as const, origine: 'bail' as const, loue: true, loyerHc: 1215, provisions: 85 } };
  const contre = () => [...document.querySelectorAll('[data-contre-validation] li')].map((l) => l.textContent);

  it('le champ, dans « Statut du bien », pré-rempli au taux actuel rappelé avec son montant ; 4,16 → « Taux de gestion : avant → après » ; Confirmer → envoyé, rien d’autre ne change', async () => {
    lecture = { ...LECTURE, tauxGestion: LOUE };
    await ouvrir();
    const t = q('[data-bloc-statut-modification] [data-taux-gestion-saisie]') as HTMLInputElement;
    expect(t.value).toBe('4,5');
    expect(q('[data-taux-gestion-base]')?.getAttribute('data-valeur')).toBe('cc');
    expect(q('[data-taux-gestion-actuel]')?.textContent).toBe('Actuellement : 4,5 % HT — sur charges comprises — soit 58,50 € HT / mois.');
    await saisir(t, '4,16');
    await clic('[data-valider-modification]');
    expect(contre()).toEqual(['Taux de gestion : 4,5 % HT — sur charges comprises → 4,16 % HT — sur charges comprises']);
    expect(posts()).toHaveLength(0);
    await clic('[data-confirmer-modification]');
    expect(posts()).toHaveLength(1);
    const corps = JSON.parse(String(posts()[0].init?.body));
    expect(corps.saisie.tauxGestion).toEqual({ tauxHt: 4.16, base: 'cc' });
    expect(corps.saisie.valeurs).toEqual(VALEURS);
  });

  it('un taux jamais fixé : l’ancienne valeur le dit dans la contre-validation', async () => {
    lecture = { ...LECTURE, tauxGestion: { ...LOUE, taux: { ...LOUE.taux, origine: 'reglage' as const, loue: false, loyerHc: null, provisions: null } } };
    await ouvrir();
    await saisir(q('[data-taux-gestion-saisie]') as HTMLInputElement, '4,16');
    await clic('[data-valider-modification]');
    expect(contre()).toEqual(['Taux de gestion : 4,5 % HT — sur charges comprises (taux par défaut de l’agence, jamais fixé pour ce bien) → 4,16 % HT — sur charges comprises']);
  });

  it('inchangé : pas de « tauxGestion » dans l’envoi ; illisible : refusé AVANT tout envoi, la raison dite', async () => {
    lecture = { ...LECTURE, tauxGestion: LOUE };
    await ouvrir();
    await saisir(commentaire(), 'Après.');
    await clic('[data-valider-modification]');
    await clic('[data-confirmer-modification]');
    expect(JSON.parse(String(posts()[0].init?.body)).saisie).not.toHaveProperty('tauxGestion');
    act(() => root.unmount()); root = createRoot(container); document.body.innerHTML = ''; container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
    appels = [];
    await ouvrir();
    await saisir(q('[data-taux-gestion-saisie]') as HTMLInputElement, 'quatre');
    expect(q('[data-taux-gestion-refus]')?.textContent).toBe('Le taux de gestion est obligatoire (ex. 4,5).');
    await clic('[data-valider-modification]');
    expect(modale()?.textContent).toContain('Taux de gestion : Le taux de gestion est obligatoire (ex. 4,5).');
    expect(posts()).toHaveLength(0);
  });

  it('un bien non géré, une annexe rattachée, ou rien de lu : pas de champ (rien d’autre ne change)', async () => {
    for (const tauxGestion of [{ gere: false, annexeDe: null, taux: null, modifiable: false }, { gere: true, annexeDe: { id: 1, libelle: 'x' }, taux: null, modifiable: false }, null]) {
      lecture = { ...LECTURE, tauxGestion };
      await ouvrir();
      expect(q('[data-taux-gestion-bien]')).toBeNull();
      expect(q('[data-bloc-statut-modification]')).not.toBeNull();
    }
  });

  it('arrivé par le petit « Modifier » de la ligne de la fiche (#taux-gestion) : le champ vient sous les yeux, le curseur dedans', async () => {
    lecture = { ...LECTURE, tauxGestion: LOUE };
    const vus: Element[] = [];
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) { vus.push(this); };
    window.location.hash = 'taux-gestion';
    try {
      await ouvrir();
      const t = q('[data-taux-gestion-saisie]');
      expect(document.activeElement).toBe(t);
      expect(vus).toContain(t);
      expect(q('#taux-gestion')?.contains(t)).toBe(true);
    } finally { window.location.hash = ''; }
  });

  it('un changement de statut choisi : le champ se retire et le taux n’est pas envoyé', async () => {
    lecture = { ...LECTURE, tauxGestion: LOUE };
    await ouvrir();
    await saisir(q('[data-taux-gestion-saisie]') as HTMLInputElement, '4,16');
    const vers = [...document.querySelectorAll('[data-statut-vers]')].find((e) => e.getAttribute('data-statut-vers') !== 'inchange') as HTMLInputElement;
    await clic(vers);
    expect(q('[data-taux-gestion-bien]')).toBeNull();
  });
});

describe('🔴🔴 Arno (13/12/2026) — le PASSAGE EN GESTION dans « Modifier » : le taux et sa base, mêmes champs, mêmes règles que « Nouveau bien »', () => {
  const SEULE: LectureFiche = { ...LECTURE, mandat: null, tauxGestion: { gere: false, annexeDe: null, taux: null, modifiable: false },
    statut: { statut: 'location_seule', depuis: '2024-01-01', gestes: gestesPour('location_seule'), disponible: true, suitLot: null } };
  const contre = () => [...document.querySelectorAll('[data-contre-validation] li')].map((l) => l.textContent);
  /** 🔴🔴 (Arno, 13/12/2026) au passage en gestion, le mandat de gestion proposé est OBLIGATOIRE (N° et date de signature) : rempli comme un collaborateur. */
  const remplirMandatPropose = async (numero = 'MG-PASSAGE-1', date = '2026-11-02') => {
    await saisir(q('[data-mandat-propose-numero]') as HTMLInputElement, numero);
    await saisir(q('[data-mandat-propose-date]') as HTMLInputElement, date);
  };

  it('🔴🔴 (Arno, 13/12/2026) le mandat de gestion du passage : sans « (facultatif) », N° et date « * » ; vides ou date future : refusé AVANT tout envoi', async () => {
    lecture = SEULE;
    await ouvrir();
    await clic('[data-statut-vers="en_gestion"]');
    const f = q('[data-mandat-propose="gestion"]') as HTMLElement;
    expect(f.querySelector('legend')?.textContent).toBe('Mandat de gestion');
    expect([...f.querySelectorAll('label .loc-oblig')].map((x) => x.textContent)).toEqual(['*', '*']);
    await clic('[data-valider-modification]');
    expect(modale()?.textContent).toContain('Mandat de gestion : le N° de mandat est obligatoire. Mandat de gestion : la date de signature est obligatoire (JJ/MM/AAAA).');
    expect(posts()).toHaveLength(0);
    act(() => root.unmount()); document.body.innerHTML = ''; container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
    lecture = SEULE; appels = [];
    await ouvrir();
    await clic('[data-statut-vers="en_gestion"]');
    await remplirMandatPropose('MG 41', '2999-01-01');
    await clic('[data-valider-modification]');
    expect(modale()?.textContent).toContain('Mandat de gestion : la date de signature ne peut pas être dans le futur.');
    expect(posts()).toHaveLength(0);
  });

  it('« En gestion » choisi : la ligne « Taux de gestion * », pré-remplie à 4,5 % HT, loyer charges comprises ; dans le récapitulatif ; envoyée avec la transition', async () => {
    lecture = SEULE;
    await ouvrir();
    expect(q('[data-taux-gestion-passage]')).toBeNull();
    await clic('[data-statut-vers="en_gestion"]');
    await remplirMandatPropose();
    const f = q('[data-taux-gestion-passage]') as HTMLElement;
    expect(f.querySelector('legend')?.textContent).toBe('Taux de gestion *');
    expect((f.querySelector('[data-taux-gestion-saisie]') as HTMLInputElement).value).toBe('4,5');
    expect(f.querySelector('[data-taux-gestion-base]')?.getAttribute('data-valeur')).toBe('cc');
    expect(f.querySelector('[data-base-calcul="cc"]')?.textContent).toBe('✓ Loyer charges comprises');
    await clic('[data-valider-modification]');
    expect(contre()).toContain('Taux de gestion (passage en gestion) : — → 4,5 % HT — sur charges comprises');
    await clic('[data-confirmer-modification]');
    expect(posts()).toHaveLength(1);
    const corps = JSON.parse(String(posts()[0].init?.body));
    expect(corps.saisie.statut).toMatchObject({ vers: 'en_gestion', mandat: { sorte: 'gestion', numero: 'MG-PASSAGE-1', signeLe: '2026-11-02' } });
    expect(corps.saisie.tauxGestion).toEqual({ tauxHt: 4.5, base: 'cc' });
  });

  it('modifié (« 4,16 », loyer hors charges) : envoyé tel quel', async () => {
    lecture = SEULE;
    await ouvrir();
    await clic('[data-statut-vers="en_gestion"]');
    await remplirMandatPropose();
    await saisir(q('[data-taux-gestion-passage] [data-taux-gestion-saisie]') as HTMLInputElement, '4,16');
    await clic('[data-taux-gestion-passage] [data-base-calcul="hc"]');
    await clic('[data-valider-modification]');
    await clic('[data-confirmer-modification]');
    expect(JSON.parse(String(posts()[0].init?.body)).saisie.tauxGestion).toEqual({ tauxHt: 4.16, base: 'hc' });
  });

  it('vidé ou à 0 : refusé AVANT tout envoi, la raison dite sous le champ et dans la fenêtre', async () => {
    for (const [v, motif] of [['', 'Le taux de gestion est obligatoire (ex. 4,5).'], ['0', 'Le taux de gestion doit être supérieur à 0 et au plus de 100 %.']]) {
      lecture = SEULE; appels = [];
      await ouvrir();
      await clic('[data-statut-vers="en_gestion"]');
      await remplirMandatPropose();
      await saisir(q('[data-taux-gestion-passage] [data-taux-gestion-saisie]') as HTMLInputElement, v);
      expect(q('[data-taux-gestion-passage] [data-taux-gestion-refus]')?.textContent).toBe(motif);
      await clic('[data-valider-modification]');
      expect(modale()?.textContent).toContain(`Taux de gestion : ${motif}`);
      expect(posts()).toHaveLength(0);
      act(() => root.unmount()); document.body.innerHTML = ''; container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
    }
  });

  it('revenir à « Ne pas changer » : la ligne se retire, aucun taux n’est envoyé', async () => {
    lecture = SEULE;
    await ouvrir();
    await clic('[data-statut-vers="en_gestion"]');
    await clic('[data-statut-vers="inchange"]');
    expect(q('[data-taux-gestion-passage]')).toBeNull();
    await saisir(commentaire(), 'Après.');
    await clic('[data-valider-modification]');
    await clic('[data-confirmer-modification]');
    expect(JSON.parse(String(posts()[0].init?.body)).saisie).not.toHaveProperty('tauxGestion');
  });
});

/**
 * 🔴🔴 Arno (14/12/2026) — « Il faut que tu m'intègres le bouton [« Faire une demande de complément propriétaire », celui de l'écran Compléments
 * propriétaires] dans les écrans [fiche du bien et Modifier le bien] » : sous le titre « Modifier le bien », LE même bouton ; « s'il y a des modifications
 * non enregistrées, il demande d'abord « Enregistrer / Abandonner / Annuler » avant d'ouvrir la fenêtre, pour que la demande parte sur la fiche à jour ».
 */
describe('🔴 « Faire une demande de complément propriétaire » sur « Modifier le bien »', () => {
  const bouton = () => q('[data-complement-modifier-bouton]') as HTMLButtonElement;
  const selecteurOuvert = () => q('[data-fenetre-complement="selecteur"]') !== null;
  const lecturesSelecteur = () => appels.filter((a) => a.url === '/api/admin/location/complement?selecteur=1&lot=7').length;
  beforeEach(() => { container.className = 'svv-adm-root'; });

  it('🔴 (Arno, 14/12/2026, le soir) UN bouton, SUR LA LIGNE DU TITRE « Modifier le bien », à droite ; le sous-titre dessous ; plus de ligne à lui ; sans modification : la fenêtre de CE bien s’ouvre', async () => {
    await ouvrir();
    expect(document.querySelectorAll('[data-complement-modifier-bouton]')).toHaveLength(1);
    expect([bouton().textContent, bouton().className, bouton().getAttribute('data-complement-modifier-bouton')])
      .toEqual(['Faire une demande de complément propriétaire', 'svv-btn svv-btn-primary gst-btn', '7']);
    // la ligne du titre : le titre, puis l'action (à droite) — dans l'en-tête ; le sous-titre APRÈS cette ligne ; le premier bloc ensuite
    const ligne = bouton().closest('.loc-titre-ligne') as HTMLElement;
    expect([ligne.firstElementChild?.tagName, ligne.firstElementChild?.className, ligne.firstElementChild?.textContent]).toEqual(['H2', 'loc-titre', 'Modifier le bien']);
    expect(bouton().closest('.loc-titre-action')?.parentElement).toBe(ligne);
    expect(bouton().closest('header.loc-tete')).not.toBeNull();
    expect(ligne.compareDocumentPosition(q('.loc-sous')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(q('form.loc-page section.loc-section')!.compareDocumentPosition(bouton()) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    // CE QU'IL Y AVAIT : une ligne à lui, sous le sous-titre (`<p class="mfb-faire-demande">` hors de l'en-tête) — disparue
    expect(document.querySelectorAll('[data-complement-modifier]')).toHaveLength(1);
    expect(q('header.loc-tete + .mfb-faire-demande')).toBeNull();
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('');
    // à droite sur la ligne du titre ; au téléphone, sous le titre, en pleine largeur
    expect(css).toContain('.loc-titre-ligne{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}');
    expect(css).toContain('.loc-titre-action{margin-left:auto}');
    expect(css).toContain('@media (max-width:640px){.loc-titre-action{flex:1 1 100%;margin-left:0}.loc-titre-ligne + .loc-sous{margin-top:10px}}');
    // les mesures de l'écran Compléments (48 px), plus fortes que celle du formulaire (`.loc-ample .svv-btn`, 52 px), posée après ; pleine largeur au téléphone
    expect(css).toContain('.mfb-faire-demande{margin:0}');
    expect(css).toContain('.loc-ample .mfb-faire-demande .svv-btn{width:auto;min-height:48px;margin:0}');
    expect(css).toContain('@media (max-width:640px){.loc-ample .mfb-faire-demande .svv-btn{width:100%}}');
    await clic(bouton());
    expect([lecturesSelecteur(), selecteurOuvert(), bouton().getAttribute('aria-expanded')]).toEqual([1, true, 'true']);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('des modifications non enregistrées : la question d’abord (Enregistrer / Abandonner / Annuler) ; « Annuler » ne touche à rien', async () => {
    await ouvrir();
    await saisir(commentaire(), 'Après.');
    await clic(bouton());
    expect(modale()?.textContent).toContain('Modifications non enregistrées');
    expect(modale()?.textContent).toContain('1 modification non enregistrée. Pour que la demande parte sur la fiche à jour, enregistrez-la d’abord.');
    expect([...modale()!.querySelectorAll('button')].map((b) => b.textContent).filter((t) => ['Enregistrer', 'Abandonner', 'Annuler'].includes(t ?? '')))
      .toEqual(['Enregistrer', 'Abandonner', 'Annuler']);
    expect(selecteurOuvert()).toBe(false);
    await clic('[data-annuler-avant-complement]');
    expect([modale(), selecteurOuvert(), lecturesSelecteur(), commentaire().value, posts().length]).toEqual([null, false, 0, 'Après.', 0]);
  });

  it('« Abandonner » : la fiche enregistrée est relue (la saisie est perdue), puis la fenêtre s’ouvre ; rien n’est écrit', async () => {
    await ouvrir();
    await saisir(commentaire(), 'Après.');
    const lues = appels.filter((a) => a.url.includes('?ficheEntiere=')).length;
    await clic(bouton());
    await clic('[data-abandonner-avant-complement]');
    expect(appels.filter((a) => a.url.includes('?ficheEntiere=')).length).toBe(lues + 1);
    expect([selecteurOuvert(), commentaire().value, posts().length]).toEqual([true, 'Avant.', 0]);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('« Enregistrer » : la contre-validation, l’enregistrement, puis « Faire une demande… » relit la fiche et ouvre la fenêtre — la page reste, non figée', async () => {
    await ouvrir();
    await saisir(commentaire(), 'Après.');
    await clic(bouton());
    await clic('[data-enregistrer-avant-complement]');
    expect(modale()?.textContent).toContain('Valider les modifications ?');
    expect(selecteurOuvert()).toBe(false);
    await clic('[data-confirmer-modification]');
    expect(posts()).toHaveLength(1);
    expect(modale()?.textContent).toContain('Modifications enregistrées');
    expect(q('[data-continuer-demande-complement]')?.textContent).toBe('Faire une demande de complément propriétaire');
    const lues = appels.filter((a) => a.url.includes('?ficheEntiere=')).length;
    lecture = { ...LECTURE, version: 'v2', encart: { ...LECTURE.encart, valeurs: { ...LECTURE.encart.valeurs, commentaire: 'Après.' } } };
    await clic('[data-continuer-demande-complement]');
    expect([selecteurOuvert(), lecturesSelecteur(), appels.filter((a) => a.url.includes('?ficheEntiere=')).length]).toEqual([true, 1, lues + 1]);
    // la fiche enregistrée, relue : le formulaire se modifie de nouveau (rien de figé)
    expect(commentaire().value).toBe('Après.');
    expect((q('form.loc-page button[type="submit"]') as HTMLButtonElement | null)?.disabled ?? false).toBe(false);
    expect(document.body.textContent).not.toContain('✓ Modifications enregistrées.');
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('une demande retirée (« Revenir à la saisie ») ne s’attache pas à l’enregistrement suivant : il revient à la fiche, comme avant', async () => {
    await ouvrir();
    await saisir(commentaire(), 'Après.');
    await clic(bouton());
    await clic('[data-enregistrer-avant-complement]');
    await clic('[data-revenir-saisie]');
    await clic('[data-valider-modification]');
    await clic('[data-confirmer-modification]');
    await clic('[data-fermer-succes-modification]');
    expect(nav.push).toHaveBeenCalledWith(RETOUR.href);
    expect(selecteurOuvert()).toBe(false);
  });

  it('Échap dans la fenêtre ne ferme QUE la fenêtre : le formulaire (qui se referme sur Échap) reste, la page ne bouge pas', async () => {
    await ouvrir();
    await clic(bouton());
    expect(selecteurOuvert()).toBe(true);
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await attendre();
    expect([selecteurOuvert(), q('.loc-titre')?.textContent, nav.push.mock.calls.length]).toEqual([false, 'Modifier le bien', 0]);
  });

  it('la modale de « Nouveau locataire » (le même formulaire) : aucun bouton — la PAGE seulement', async () => {
    await act(async () => { root.render(createElement(ModifierFicheBien, { lotId: 7, retour: RETOUR, modale: { onFermer: () => {}, onEnregistre: () => {} } })); }); await attendre();
    expect(q('.loc-titre')?.textContent).toBe('Modifier le bien');
    expect(q('[data-complement-modifier]')).toBeNull();
  });
});

/** 🔴🔴 (Arno, 14/12/2026, (D)) « lorsque je suis dans une fiche bien et que je clique sur "Modifier", une modale s'ouvre concernant le syndic déjà rattaché
 *  à ce bien et on me redemande de le rattacher. C'est incohérent. Supprimer cette modale lorsque j'ouvre la page Modifier. D'ailleurs le bloc syndic est
 *  vide dans la page détail alors que dans la page d'accueil du bien il y a bien un syndic rattaché. » */
describe('🔴🔴 le syndic de la copropriété : le même que la fiche, aucune fenêtre d’elle-même, rien d’écrit sans choix', () => {
  const SANS_SYNDIC_SUR_LE_BIEN: LectureFiche = { ...LECTURE, encart: { ...LECTURE.encart, valeurs: { ...VALEURS, syndicId: '', syndicNom: '' } },
    syndicCopropriete: { id: 2, nom: 'TEST ARNAUD', ville: 'Asnieres Sur Seine' } };
  beforeEach(() => {
    lecture = SANS_SYNDIC_SUR_LE_BIEN;
    const avant = global.fetch;
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      // l'adresse a un syndic CONNU (celui de sa copropriété) : avant, la fenêtre « Un syndic est déjà connu… » s'ouvrait d'elle-même
      if (String(url).includes('syndicPourAdresse=')) { appels.push({ url: String(url), init }); return ok([{ id: 2, nom: 'TEST ARNAUD', ville: 'Asnieres Sur Seine', origine: 'bien', numero: '373' }]); }
      return (avant as unknown as (u: string, i?: RequestInit) => Promise<Response>)(url, init);
    }) as unknown as typeof fetch;
  });
  it('« Modifier » montre le syndic de la copropriété (comme la fiche), dit d’où il vient ; la fenêtre ne s’ouvre PAS d’elle-même', async () => {
    await ouvrir();
    await act(async () => { await new Promise((r) => setTimeout(r, 700)); }); await attendre();
    expect(appels.some((a) => a.url.includes('syndicPourAdresse='))).toBe(true);
    expect(q('[data-syndic-choisi]')?.textContent).toContain('TEST ARNAUD');
    expect(q('[data-syndic-de-la-copropriete]')?.textContent).toBe('Le syndic de la copropriété de l’immeuble, comme sur la fiche du bien.');
    expect(q('[data-choisir-syndic]')?.textContent).toBe('Changer de syndic');
    expect(document.querySelector('[data-syndic-connu]')).toBeNull();
    expect(document.body.textContent).not.toContain('Un syndic est déjà connu');
  });
  it('enregistrer SANS toucher au syndic : le syndic repart vide (la valeur du bien) — aucun rattachement créé ni modifié', async () => {
    await ouvrir();
    await saisir(commentaire(), 'Après.');
    await clic('[data-valider-modification]');
    expect([...document.querySelectorAll('[data-contre-validation] li')].map((l) => l.textContent)).toEqual(['Commentaire libre : Avant. → Après.']);
    await clic('[data-confirmer-modification]');
    const corps = JSON.parse(String(posts()[0]!.init?.body));
    expect(corps.saisie.valeurs).toMatchObject({ syndicId: '', syndicNom: '', syndicContacts: '', commentaire: 'Après.' });
    expect(corps.saisie.valeurs).toEqual({ ...SANS_SYNDIC_SUR_LE_BIEN.encart.valeurs, commentaire: 'Après.' });
  });
  it('un bien qui PORTE son syndic : inchangé (le sien, sans mention) ; sans syndic nulle part : le bouton « Choisir / créer le syndic »', async () => {
    lecture = { ...LECTURE, syndicCopropriete: { id: 2, nom: 'TEST ARNAUD', ville: null } };
    await ouvrir();
    expect(q('[data-syndic-choisi]')?.textContent).toContain('CABINET ESSAI');
    expect(q('[data-syndic-de-la-copropriete]')).toBeNull();
    act(() => root.unmount()); root = createRoot(container);
    lecture = { ...SANS_SYNDIC_SUR_LE_BIEN, syndicCopropriete: null };
    await ouvrir();
    expect(q('[data-syndic-choisi]')).toBeNull();
    expect(q('[data-choisir-syndic]')?.textContent).toBe('Choisir / créer le syndic');
    // un syndic connu pour l'adresse (proposé) : la fenêtre n'apparaît qu'au CLIC, jamais d'elle-même
    await act(async () => { await new Promise((r) => setTimeout(r, 700)); }); await attendre();
    expect(document.body.textContent).not.toContain('Un syndic est déjà connu');
  });
});

/** 🔴🔴 (Arno, 14/12/2026) « aligne la ligne « Copropriété › Syndic » du résumé de la fiche sur le syndic de la copropriété (même source que le bouton
 *  Syndic et que « Modifier »). Aucune donnée modifiée. » */
describe('🔴🔴 le résumé de la fiche : « Copropriété › Syndic », la même règle que « Modifier »', () => {
  const avecSyndic = (syndic: unknown) => {
    const avant = global.fetch;
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => (String(url).includes('?resume=')
      ? ok({ ...RESUME, copropriete: { ...RESUME.copropriete, syndic } })
      : (avant as unknown as (u: string, i?: RequestInit) => Promise<Response>)(url, init))) as unknown as typeof fetch;
  };
  it('le bien ne porte pas de syndic : celui de sa COPROPRIÉTÉ (lien vers sa fiche), marqué comme tel', async () => {
    avecSyndic({ id: 2, nom: 'TEST ARNAUD', deLaCopropriete: true });
    await rendre();
    const dd = q('[data-rb="syndic"]')!;
    expect(dd.getAttribute('data-rb-syndic-source')).toBe('copropriete');
    const a = dd.querySelector('a')!;
    expect([a.textContent, a.getAttribute('href'), a.getAttribute('title')]).toEqual(['TEST ARNAUD', '/admin/location/syndic/2', 'Le syndic de la copropriété de l’immeuble']);
  });
  it('le bien porte son syndic : le sien, sans mention ; aucun syndic nulle part : rien', async () => {
    avecSyndic({ id: 31, nom: 'CABINET ESSAI' });
    await rendre();
    expect(q('[data-rb="syndic"]')?.getAttribute('data-rb-syndic-source')).toBe('bien');
    expect(q('[data-rb="syndic"] a')?.getAttribute('title')).toBeNull();
    act(() => root.unmount()); root = createRoot(container);
    avecSyndic(null);
    await rendre();
    expect(q('[data-rb="syndic"]')?.hasAttribute('data-rb-syndic-source') ?? false).toBe(false);
  });
});
