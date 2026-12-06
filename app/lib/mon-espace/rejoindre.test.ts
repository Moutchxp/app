import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LigneVente, Vente } from '../transaction/modele';
import type { DossierSaisie } from '../transaction/saisie';
import { normaliserMandat } from '../transaction/mandat';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat M12) — « REJOINDRE UNE VENTE » : LE SERVEUR EXIGE CE QUE L'ÉCRAN SUPPOSE.
 *
 * L'écran n'arrive à une affaire à rejoindre que par « Vérifier et continuer » (`/mandat`) : dans une structure qui m'est permise, la vente
 * VIVANTE qui porte ce n°. Lire l'affaire entière (`/vente`) puis s'y inscrire (`POST … rejoindre`) ne comparaient que le n° à celui de la
 * vente désignée par son identifiant. Sans passer par l'écran, on lisait donc (vendeurs, acquéreurs et leurs coordonnées, prix, honoraires)
 * et on rejoignait la vente d'une AUTRE structure, ou un compromis ANNULÉ.
 *
 * Dépôts simulés (aucune base). Léa (5) est rattachée à CRITERIMMO seulement ; Zoé (8) aux deux structures ; Arno (1) est administrateur.
 */
const ligne = (o: Partial<LigneVente> & Pick<LigneVente, 'negociateur' | 'role'>): LigneVente => ({ id: 1, montantTtc: null, nature: 'compromis', compte: true, origine: 'saisie',
  sourceFichier: null, sourceOnglet: null, sourceLigne: null, note: null, ...o });
const vente = (o: Partial<Vente> & Pick<Vente, 'id' | 'societe' | 'numeroMandat'>): Vente => ({ libelle: `Affaire ${o.id}`, honorairesTtc: 12000, statut: 'compromis', annee: 2027, mois: null,
  dateCompromis: null, apporteur: null, note: 'note interne', origine: 'saisie', sourceFichier: null, sourceOnglet: null, sourceLigne: null, double: null, version: 3,
  repartition: { retroApporteurTtc: 0, parties: [{ sorte: 'entree', compteId: 7, negociateur: 'Marc DURAND', societe: o.societe, nom: null, coordonnees: null, pourcentage: 100, montantHt: null }] },
  dossier: { adresseBien: '3 rue des Lilas', dateActePrevue: null, dateActe: null, entree: { id: 7, nom: 'Marc DURAND' }, sortie: null, apporteurId: null,
    personnes: [{ id: 1, role: 'vendeur', nom: 'VENDEUR Jean', telephone: '06 00 00 00 01', email: 'jean@exemple.fr', adresse: null }] as never },
  lignes: [ligne({ negociateur: 'Marc DURAND', role: 'negociateur', cote: 'entree', montantHt: 2499.99, montantTtc: 2999.99, taux: 47, mode: 'manuelle' })], ...o } as Vente);

const CHEZ_MOI = vente({ id: 10, societe: 'criterimmo', numeroMandat: 'C-100' });
const AUTRE_STRUCTURE = vente({ id: 11, societe: 'macj', numeroMandat: 'M-200' });
const ANNULEE = vente({ id: 12, societe: 'criterimmo', numeroMandat: 'C-300', statut: 'annulee' as Vente['statut'] });
const DEUX_COTES_TENUS = vente({ id: 13, societe: 'criterimmo', numeroMandat: 'C-400',
  dossier: { adresseBien: null, dateActePrevue: null, dateActe: null, entree: { id: 7, nom: 'Marc DURAND' }, sortie: { id: 9, nom: 'Inès PETIT' }, apporteurId: null, personnes: [] } });
const SANS_DOSSIER = vente({ id: 14, societe: 'criterimmo', numeroMandat: 'C-500', dossier: undefined, repartition: undefined });
// le même n° qu'un compromis annulé, repris par une vente vivante : c'est ELLE que l'écran propose
const VIVANTE_MEME_NUMERO = vente({ id: 15, societe: 'criterimmo', numeroMandat: 'C-300' });
const VENTES = [CHEZ_MOI, AUTRE_STRUCTURE, ANNULEE, DEUX_COTES_TENUS, SANS_DOSSIER, VIVANTE_MEME_NUMERO];

const PERIODES = new Map<number, { societe: 'criterimmo' | 'macj' | 'les_deux'; depuis: string }[]>([
  [5, [{ societe: 'criterimmo', depuis: '2020-01-01' }]], [8, [{ societe: 'les_deux', depuis: '2020-01-01' }]], [1, [{ societe: 'criterimmo', depuis: '2015-01-01' }]] ]);
const { enregistrerDossier, venteDuMandat } = vi.hoisted(() => ({ enregistrerDossier: vi.fn(), venteDuMandat: vi.fn() }));

vi.mock('../admin/schemaDroits', () => ({ mandatDisponible: async () => true, personneTypeDisponible: async () => true, prixVenteDisponible: async () => true,
  repartitionDisponible: async () => true, uniteCommissionDisponible: async () => false }));
vi.mock('../transaction/repo', () => ({ lireVentes: async () => VENTES, lireJournal: async () => [], lireNegociateurs: async () => [], enregistrerDossier,
  lirePeriodesSociete: async (ids: number[]) => new Map(ids.filter((i) => PERIODES.has(i)).map((i) => [i, PERIODES.get(i)!])) }));
vi.mock('../transaction/mandatRepo', () => ({ venteDuMandat }));
vi.mock('./compteRepo', () => ({ estAdministrateur: async (id: number) => id === 1 }));
vi.mock('./apporteursRepo', () => ({ lireMesApporteurs: async () => ({ apporteurs: [], collegues: [] }) }));
vi.mock('./mesAffairesRepo', () => ({ moiDansLesVentes: async (compteId: number) => ({ compteId, libelles: new Set<string>() }) }));
vi.mock('../db/client', () => ({ query: vi.fn(async () => ({ rows: [] })) }));

const { venteARejoindre, modifierDepuisMonEspace, aUnCoteLibre } = await import('./modificationRepo');
const { MOTIF_REJOINDRE_MANDAT } = await import('./modification');

const JOUR = '2026-12-06';
const AUTEUR = { id: 5, libelle: 'Léa' } as never;
const LEA = 5, ZOE = 8, ARNO = 1;
const saisie = (o: Partial<DossierSaisie> = {}): DossierSaisie => ({ societe: 'criterimmo', statut: 'compromis', libelle: null, honorairesTtc: 12000, dateCompromis: null, dateActePrevue: null,
  dateActe: null, adresseBien: null, note: null, entreeId: 7, sortieId: LEA, apporteurId: null, apporteurNom: null, retroApporteurTtc: 0, retroUnite: 'ttc', personnes: [],
  parties: [{ sorte: 'entree', compteId: 7, nom: null, coordonnees: null, pourcentage: 50, montantHt: null }, { sorte: 'sortie', compteId: LEA, nom: null, coordonnees: null, pourcentage: 50, montantHt: null }],
  prixVente: null, lignes: [], ...o });

beforeEach(() => {
  enregistrerDossier.mockReset().mockResolvedValue({ ok: true, valeur: 10 });
  // La recherche de `/mandat`, comme la base la fait : la vente VIVANTE (ni retirée ni annulée) de CETTE structure qui porte ce n°.
  venteDuMandat.mockReset().mockImplementation(async (societe: string, numero: string) => {
    const n = normaliserMandat(numero);
    const v = VENTES.find((x) => x.societe === societe && x.statut !== ('annulee' as Vente['statut']) && normaliserMandat(x.numeroMandat ?? null) === n);
    return v === undefined ? null : { id: v.id, societe: v.societe, numero: v.numeroMandat, libelle: v.libelle, statut: v.statut, dateCompromis: null, dateActe: null, adresseBien: null };
  });
});

describe('🔴 GET /vente — lire l’affaire à rejoindre', () => {
  it('ACCÈS BLOQUÉ : la vente d’une AUTRE structure que la mienne n’est plus rendue, même avec son vrai n° de mandat', async () => {
    expect(await venteARejoindre(LEA, AUTRE_STRUCTURE.id, 'M-200', JOUR)).toBeNull();
  });

  it('ACCÈS BLOQUÉ : un compromis ANNULÉ n’est plus rendu (l’écran ne le propose jamais : son n° y est « libre »)', async () => {
    expect(await venteARejoindre(LEA, ANNULEE.id, 'C-300', JOUR)).toBeNull();
    expect(await venteARejoindre(ARNO, ANNULEE.id, 'C-300', JOUR)).toBeNull(); // l'écran est le même pour un administrateur
  });

  it('ACCÈS BLOQUÉ : une vente dont les deux côtés sont tenus n’est plus rendue (l’écran n’appelle pas : « demandez à un administrateur »)', async () => {
    expect(aUnCoteLibre(DEUX_COTES_TENUS)).toBe(false);
    expect(await venteARejoindre(LEA, DEUX_COTES_TENUS.id, 'C-400', JOUR)).toBeNull();
  });

  it('toujours refusé, comme avant : un n° qui n’est pas celui de l’affaire, une affaire inconnue', async () => {
    expect(await venteARejoindre(LEA, CHEZ_MOI.id, 'C-999', JOUR)).toBeNull();
    expect(await venteARejoindre(LEA, 999, 'C-100', JOUR)).toBeNull();
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : la vente vivante de MA structure, un côté libre → la même réponse qu’avant, champ pour champ', async () => {
    const lue = await venteARejoindre(LEA, CHEZ_MOI.id, 'c 100', JOUR); // le n° est comparé normalisé, comme avant
    expect(lue).toEqual({ ...CHEZ_MOI, lignes: [], mesCotes: [], commissionsRetirees: true }); // sans la commission de Marc, comme avant
    expect(lue?.dossier).toBe(CHEZ_MOI.dossier);
    expect(lue?.version).toBe(3);
  });

  it('INCHANGÉ : une vente d’avant le dossier (aucun côté renseigné) reste rejoignable ; le n° repris par une vente vivante désigne celle-ci', async () => {
    expect((await venteARejoindre(LEA, SANS_DOSSIER.id, 'C-500', JOUR))?.id).toBe(14);
    expect((await venteARejoindre(LEA, VIVANTE_MEME_NUMERO.id, 'C-300', JOUR))?.id).toBe(15);
  });

  it('INCHANGÉ : un compte des DEUX structures et un administrateur lisent les ventes des deux', async () => {
    expect((await venteARejoindre(ZOE, AUTRE_STRUCTURE.id, 'M-200', JOUR))?.id).toBe(11);
    expect((await venteARejoindre(ZOE, CHEZ_MOI.id, 'C-100', JOUR))?.id).toBe(10);
    const pourArno = await venteARejoindre(ARNO, AUTRE_STRUCTURE.id, 'M-200', JOUR);
    expect(pourArno?.lignes).toHaveLength(1); // un administrateur garde les commissions, comme avant
  });
});

describe('🔴 POST /compromis { rejoindre } — s’inscrire sur l’affaire', () => {
  const rejoindre = (compte: number, v: Vente, numero: string, s: DossierSaisie = saisie({ societe: v.societe, sortieId: compte,
    parties: [{ sorte: 'entree', compteId: 7, nom: null, coordonnees: null, pourcentage: 50, montantHt: null }, { sorte: 'sortie', compteId: compte, nom: null, coordonnees: null, pourcentage: 50, montantHt: null }] })) =>
    modifierDepuisMonEspace(compte, v.id, s, { version: 3, rejoindre: { numero } }, JOUR, AUTEUR);

  it('ACCÈS BLOQUÉ : rejoindre la vente d’une autre structure → 403 (le motif de structure existant), rien d’enregistré', async () => {
    const r = await rejoindre(LEA, AUTRE_STRUCTURE, 'M-200');
    expect(r).toMatchObject({ ok: false, statut: 403 });
    expect((r as { motif: string }).motif).toContain('CRITERIMMO');
    expect(enregistrerDossier).not.toHaveBeenCalled();
  });

  it('ACCÈS BLOQUÉ : rejoindre un compromis annulé → 403 « Le n° de mandat ne correspond pas à cette affaire », rien d’enregistré', async () => {
    expect(await rejoindre(LEA, ANNULEE, 'C-300')).toEqual({ ok: false, statut: 403, motif: MOTIF_REJOINDRE_MANDAT });
    expect(await rejoindre(ARNO, ANNULEE, 'C-300')).toEqual({ ok: false, statut: 403, motif: MOTIF_REJOINDRE_MANDAT });
    expect(enregistrerDossier).not.toHaveBeenCalled();
  });

  it('UTILISATEUR AUTORISÉ INCHANGÉ : rejoindre le côté libre d’une vente de ma structure → enregistré, avec la garde de version', async () => {
    const s = saisie();
    expect(await rejoindre(LEA, CHEZ_MOI, 'C-100', s)).toEqual({ ok: true, id: 10 });
    expect(enregistrerDossier).toHaveBeenCalledTimes(1);
    expect(enregistrerDossier).toHaveBeenCalledWith(10, s, JOUR, AUTEUR, 3);
  });

  it('INCHANGÉ : Zoé (les deux structures) rejoint une vente MACJ ; les refus d’avant restent (mauvais n°, côté déjà tenu)', async () => {
    enregistrerDossier.mockResolvedValue({ ok: true, valeur: 11 });
    expect(await rejoindre(ZOE, AUTRE_STRUCTURE, 'M-200')).toEqual({ ok: true, id: 11 });
    expect(await rejoindre(LEA, CHEZ_MOI, 'C-999')).toEqual({ ok: false, statut: 403, motif: MOTIF_REJOINDRE_MANDAT });
    const surLeCoteTenu = saisie({ entreeId: LEA, sortieId: null });
    expect(await rejoindre(LEA, CHEZ_MOI, 'C-100', surLeCoteTenu)).toMatchObject({ ok: false, statut: 422 });
  });

  it('INCHANGÉ : « Modifier » (sans rejoindre) n’est pas concerné par ces contrôles', async () => {
    const mienne = vente({ id: 10, societe: 'criterimmo', numeroMandat: 'C-100',
      dossier: { adresseBien: null, dateActePrevue: null, dateActe: null, entree: { id: 7, nom: 'Marc DURAND' }, sortie: { id: LEA, nom: 'Léa MARTIN' }, apporteurId: null, personnes: [] } });
    VENTES[0] = mienne;
    try {
      expect(await modifierDepuisMonEspace(LEA, 10, saisie(), { version: 3, rejoindre: null }, JOUR, AUTEUR)).toEqual({ ok: true, id: 10 });
      expect(venteDuMandat).not.toHaveBeenCalled();
    } finally { VENTES[0] = CHEZ_MOI; }
  });
});
