import { describe, it, expect } from 'vitest';
import {
  civilitesDesSuggestions, filtrerSuggestions, LIBELLES_NATURE_SYNDIC_IMMEUBLE, natureSyndicImmeuble, rangerSuggestions, roleAffiche, sansAccents,
  syndicPuisCopropriete, type SuggestionAdresse,
} from './suggestionsBien';

/**
 * ══ 🔴🔴 LOT MAIL-DEPUIS-BIEN-RATTACHEMENT-ET-SUGGESTIONS — LES ADRESSES PROPOSÉES (PUR) ══════════════════════════════
 * Les trois groupes dans l'ordre, une adresse une seule fois, le filtre sans accents ni casse, les adresses déjà
 * ajoutées exclues.
 */
const l = (adresse: string, o: Partial<SuggestionAdresse> = {}): SuggestionAdresse => ({
  adresse, nom: null, role: 'r', ton: 'neutre', propre: true, civilite: null, nomFamille: null, ...o,
});

describe('les trois groupes', () => {
  // 🔴 Arno (14/12/2026) — CE QU'IL DISAIT AVANT : « Immeuble ». « Renommer "Immeuble" en "Syndic/Immeuble" » ; les deux autres intertitres inchangés.
  it('toujours dans l’ordre CLIENTS, SYNDIC / IMMEUBLE, AUTRES, avec leurs intertitres — même vides', () => {
    const g = rangerSuggestions({ autres: [l('z@x.fr')], clients: [l('a@x.fr')] });
    expect(g.map((x) => [x.cle, x.titre])).toEqual([
      ['clients', 'Clients de l’agence'], ['immeuble', 'Syndic / Immeuble'], ['autres', 'Autres adresses liées au bien']]);
    expect(g[1].lignes).toEqual([]);
  });
  it('une adresse n’apparaît qu’une fois : la première place gagne (un client n’est jamais redit en « autre »)', () => {
    const g = rangerSuggestions({
      clients: [l('A@x.fr', { ton: 'proprietaire' })], immeuble: [l('a@x.fr', { ton: 'syndic' }), l('g@x.fr')],
      autres: [l('g@x.fr'), l('n@x.fr')],
    });
    expect(g.map((x) => x.lignes.map((y) => y.adresse))).toEqual([['a@x.fr'], ['g@x.fr'], ['n@x.fr']]);
    expect(g[0].lignes[0].ton).toBe('proprietaire');
  });
  it('l’ordre À L’INTÉRIEUR d’un groupe est celui reçu (propriétaires, puis locataires : la lecture le fixe)', () => {
    const g = rangerSuggestions({ clients: [l('p@x.fr', { ton: 'proprietaire' }), l('l@x.fr', { ton: 'locataire' })] });
    expect(g[0].lignes.map((x) => x.ton)).toEqual(['proprietaire', 'locataire']);
  });
});

/* 🔴 Arno (14/12/2026) — « Afficher d'abord les contacts syndic, puis les contacts de la copropriété. » */
describe('🔴 « Syndic / Immeuble » : le syndic d’abord, la copropriété ensuite', () => {
  const gestionnaire = l('gestion@cab.fr', { nom: 'Léa GESTION', role: 'Syndic — Gestionnaire de copropriété', ton: 'syndic' });
  const assistant = l('assistant@cab.fr', { nom: 'Alix AIDE', role: 'Syndic — Assistant gestionnaire', ton: 'syndic' });
  const cabinet = l('contact@cab.fr', { nom: 'CABINET', role: 'Syndic — CABINET', ton: 'syndic' });
  const gardien = l('gardien@x.fr', { nom: 'Rose PETIT', role: 'Gardien', ton: 'immeuble' });
  const habitant = l('habitant@x.fr', { nom: 'Hugo HABITANT', role: 'Habitant', ton: 'immeuble' });
  it('reçues mêlées : les lignes du syndic (contacts, e-mail du cabinet) passent devant, chaque groupe dans son ordre reçu', () => {
    const g = rangerSuggestions({ immeuble: [gardien, gestionnaire, habitant, assistant, cabinet] });
    expect(g[1].lignes.map((x) => x.adresse)).toEqual(['gestion@cab.fr', 'assistant@cab.fr', 'contact@cab.fr', 'gardien@x.fr', 'habitant@x.fr']);
  });
  it('déjà dans l’ordre (la lecture du bien) : inchangé ; aucune ligne ne se perd ni ne change', () => {
    const recu = [gestionnaire, assistant, cabinet, gardien, habitant];
    const g = rangerSuggestions({ immeuble: recu });
    expect(g[1].lignes).toEqual(recu);
    expect(syndicPuisCopropriete([habitant, cabinet])).toEqual([cabinet, habitant]);
    expect(syndicPuisCopropriete([])).toEqual([]);
  });
  it('les autres rubriques gardent leur ordre reçu (aucune autre rubrique ne change)', () => {
    const g = rangerSuggestions({
      clients: [l('loc@x.fr', { ton: 'locataire' }), l('prop@x.fr', { ton: 'proprietaire' })],
      autres: [l('vu@x.fr', { ton: 'neutre' }), l('syn@x.fr', { ton: 'syndic' })],
    });
    expect(g[0].lignes.map((x) => x.adresse)).toEqual(['loc@x.fr', 'prop@x.fr']);
    expect(g[2].lignes.map((x) => x.adresse)).toEqual(['vu@x.fr', 'syn@x.fr']);
  });
});

describe('le filtre de la frappe', () => {
  const G = rangerSuggestions({
    clients: [l('jean.dupont@x.fr', { nom: 'DUPONT Jean', ton: 'proprietaire' }), l('lea@x.fr', { nom: 'Léa Hélène', ton: 'locataire' })],
    immeuble: [l('gardien@x.fr', { nom: 'Rose', role: 'Gardien', ton: 'immeuble' })],
    autres: [l('autre@y.fr')],
  });
  it('sans rien taper : tout', () => {
    expect(filtrerSuggestions(G, '', []).map((g) => g.lignes.length)).toEqual([2, 1, 1]);
  });
  it('sur le nom OU l’adresse, sans tenir compte des accents ni de la casse', () => {
    expect(filtrerSuggestions(G, 'HELENE', []).flatMap((g) => g.lignes.map((x) => x.adresse))).toEqual(['lea@x.fr']);
    expect(filtrerSuggestions(G, 'dupont@', []).flatMap((g) => g.lignes.map((x) => x.adresse))).toEqual(['jean.dupont@x.fr']);
    expect(filtrerSuggestions(G, 'léa', []).flatMap((g) => g.lignes.map((x) => x.adresse))).toEqual(['lea@x.fr']);
    expect(filtrerSuggestions(G, 'gardien', []).flatMap((g) => g.lignes.map((x) => x.adresse))).toEqual(['gardien@x.fr']);
  });
  it('un groupe vidé par le filtre disparaît (pas d’intertitre au-dessus de rien)', () => {
    expect(filtrerSuggestions(G, 'autre@', []).map((g) => g.cle)).toEqual(['autres']);
    expect(filtrerSuggestions(G, 'introuvable', [])).toEqual([]);
  });
  it('une adresse déjà présente dans À, Cc ou Cci n’est plus proposée (casse comprise)', () => {
    const r = filtrerSuggestions(G, '', ['Jean.Dupont@x.fr', 'gardien@x.fr']);
    expect(r.flatMap((g) => g.lignes.map((x) => x.adresse))).toEqual(['lea@x.fr', 'autre@y.fr']);
  });
  /* 🔴 LOT DEUX-ECARTS-SUGGESTIONS (écart 748023a5) — le nom du cabinet, visible et cherchable. */
  it('taper le nom du cabinet propose ses contacts ET son e-mail général', () => {
    const S = rangerSuggestions({
      immeuble: [
        l('resp@cab.fr', { nom: 'Arnaud JOREL', role: 'Syndic — Responsable de copropriété', cabinet: 'TEST ARNAUD', ton: 'syndic' }),
        l('compta@cab.fr', { nom: 'Mathis BERCIER', role: 'Syndic — Service comptabilité', cabinet: 'TEST ARNAUD', ton: 'syndic' }),
        l('contact@cab.fr', { nom: 'TEST ARNAUD', role: 'Syndic — TEST ARNAUD', ton: 'syndic' }),
        l('gardien@x.fr', { nom: 'Rose', role: 'Gardien', ton: 'immeuble' }),
      ],
      autres: [l('autre@y.fr')],
    });
    expect(filtrerSuggestions(S, 'test arn', []).flatMap((g) => g.lignes.map((x) => x.adresse)))
      .toEqual(['resp@cab.fr', 'compta@cab.fr', 'contact@cab.fr']);
    expect(filtrerSuggestions(S, 'rose', []).flatMap((g) => g.lignes.map((x) => x.adresse))).toEqual(['gardien@x.fr']);
  });
  it('roleAffiche : « rôle · cabinet » pour un contact de syndic, le rôle seul sinon (rien d’autre ne change)', () => {
    expect(roleAffiche({ role: 'Syndic — Responsable de copropriété', cabinet: 'TEST ARNAUD' }))
      .toBe('Syndic — Responsable de copropriété · TEST ARNAUD');
    expect(roleAffiche({ role: 'Syndic — TEST ARNAUD' })).toBe('Syndic — TEST ARNAUD');
    expect(roleAffiche({ role: 'Gardien', cabinet: '  ' })).toBe('Gardien');
    expect(roleAffiche({ role: 'Propriétaire' })).toBe('Propriétaire');
  });
  it('sansAccents', () => {
    expect(sansAccents('  Léa   HÉLÈNE ')).toBe('lea helene');
  });
});

describe('les civilités pour la formule d’appel', () => {
  it('les contacts nommés seulement : ni l’e-mail général du syndic, ni les « autres adresses »', () => {
    const G = rangerSuggestions({
      clients: [l('p@x.fr', { ton: 'proprietaire', civilite: 'M.', nomFamille: 'DUPONT' })],
      immeuble: [l('s@x.fr', { ton: 'syndic', nom: 'Cabinet' }), l('c@x.fr', { ton: 'syndic', civilite: 'Mme', nomFamille: 'Durand' })],
      autres: [l('a@x.fr')],
    });
    expect(civilitesDesSuggestions(G)).toEqual({
      'p@x.fr': { civilite: 'M.', nom: 'DUPONT' }, 'c@x.fr': { civilite: 'Mme', nom: 'Durand' } });
  });
});

/* 🔴 Arno (14/12/2026) — « Pour les contacts de la copropriété, utiliser la même puce, mais en creux, pour distinguer les contacts syndic et les
   contacts copropriété. » Qui est qui dans « Syndic / Immeuble ». */
describe('🔴 la nature d’une ligne de « Syndic / Immeuble » (puce pleine ou creuse)', () => {
  it('syndic (contacts, e-mail du cabinet) ⇒ « contact syndic » ; carnet de la copropriété ⇒ « contact de la copropriété » ; autres tons : rien', () => {
    expect(natureSyndicImmeuble({ ton: 'syndic' })).toBe('syndic');
    expect(natureSyndicImmeuble({ ton: 'immeuble' })).toBe('copropriete');
    for (const ton of ['proprietaire', 'locataire', 'ancien_locataire', 'independant', 'neutre'] as const) expect(natureSyndicImmeuble({ ton }), ton).toBeNull();
    expect(LIBELLES_NATURE_SYNDIC_IMMEUBLE).toEqual({ syndic: 'contact syndic', copropriete: 'contact de la copropriété' });
  });
});
