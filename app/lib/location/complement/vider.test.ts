import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { raisonNonVidable, RUBRIQUES_VIDABLES, saisieVide } from './vider';
import { cleAnnexe, cleDigicodeEntree } from './catalogue';

/**
 * 🔴🔴 Arno (15/12/2026, 23h52) — « on doit pouvoir modifier l'info envoyée par le propriétaire et effacer l'information (pouvoir sauvegarder une info du
 * propriétaire en enregistrant un champ vide) ». Se vident ici les informations qui sont une colonne de la fiche du bien, le bâtiment, la cage d'escalier,
 * les champs d'une annexe ; les autres vivent dans un registre ou une autre fiche : la raison est dite.
 */
describe('les informations qui se vident', () => {
  it('toutes les colonnes de la fiche du bien que la réponse recopie (`COLONNES_BIEN`), le bâtiment, la cage d’escalier', () => {
    const src = readFileSync('app/lib/location/complement/traitementRepo.ts', 'utf8');
    const bloc = src.slice(src.indexOf('export const COLONNES_BIEN'), src.indexOf('};', src.indexOf('export const COLONNES_BIEN')));
    const cles = [...bloc.matchAll(/(\w+): \{ colonne:/g)].map((m) => m[1]!);
    expect(cles.length).toBeGreaterThan(20);
    expect(cles.filter((c) => !RUBRIQUES_VIDABLES.has(c))).toEqual([]);
    for (const c of [...cles, 'batiment', 'escalier']) expect(raisonNonVidable(c)).toBeNull();
  });
  it('les champs d’une annexe, sauf son adresse', () => {
    expect(raisonNonVidable(cleAnnexe(4812, 'parking', 'etage'))).toBeNull();
    expect(raisonNonVidable(cleAnnexe(4812, 'cave', 'numLotCopro'))).toBeNull();
    expect(raisonNonVidable(cleAnnexe(4812, 'parking', 'adresse'))).toBe('L’adresse d’une annexe ne se vide pas : corrigez-la.');
  });
  it('ce qui vit ailleurs : la raison, et où le corriger', () => {
    expect(raisonNonVidable('prenom')).toBe('Les coordonnées du propriétaire ne se vident pas ici : elles se corrigent sur sa fiche.');
    expect(raisonNonVidable('adresseResidence')).toContain('coordonnées du propriétaire');
    expect(raisonNonVidable('digicode')).toContain('registre des digicodes');
    expect(raisonNonVidable(cleDigicodeEntree(null))).toContain('registre des digicodes');
    expect(raisonNonVidable('agoDerniere')).toContain('historique des AG');
    expect(raisonNonVidable('agoProchaine')).toContain('historique des AG');
    expect(raisonNonVidable('entretien')).toContain('module Entretiens');
    expect(raisonNonVidable('decompteCloture')).toBe('Le décompte de charges reste avec la demande : il ne se vide pas.');
  });
});

describe('une saisie vide', () => {
  it('rien, des chaînes vides (oui / non décoché, « — Choisir — », champ effacé), l’indicateur de confirmation seul', () => {
    expect(saisieVide('etage', {})).toBe(true);
    expect(saisieVide('etage', { etage: '' })).toBe(true);
    expect(saisieVide('etage', { etage: '  ' })).toBe(true);
    expect(saisieVide('etage', { etage: '', etage_confirme: '1' })).toBe(true);
    expect(saisieVide('ascenseur', { ascenseur: '' })).toBe(true);
    expect(saisieVide('adresseResidence', { adresseResidence_voie: '', adresseResidence_codePostal: '', adresseResidence_commune: '' })).toBe(true);
  });
  it('une valeur, « Pas de digicode », une case cochée : ce n’est pas vide ; une autre rubrique ne compte pas', () => {
    expect(saisieVide('etage', { etage: '3' })).toBe(false);
    expect(saisieVide('digicode_commun', { digicode_commun: '', digicode_commun_aucun: '1' })).toBe(false);
    expect(saisieVide('entretien', { entretien_chaudiere: '1' })).toBe(false);
    expect(saisieVide('porte', { etage: '3', porte: '' })).toBe(true);
  });
});
