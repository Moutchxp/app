import { describe, expect, it } from 'vitest';
import { manqueBloquant, manquesBloquants, manquesDuBien } from '../bienComplet';
import {
  BLOCS, clesDemandables, descripteur, estEnvoyable, groupesRubriques, intituleAdresse, libelleComplet, lireCleAnnexe, manquesAnnexe, manquesBien, rangees,
  validerReponse,
} from './catalogue';
import { lignesRubriques } from './mails';
import { pageFormulaire } from './rendu';
import { raisonDuSocle } from '../../../(admin)/admin/(protected)/location/ModaleComplement';

/** 🔴🔴 Arno (05/12/2026) — renommage, annexes demandables, DPE / PNO séparés, verrous du socle (points 3 à 6). */

describe('③ « Adresse et situation du bien loué »', () => {
  it('🔴 (Arno, 05/12/2026) UN encart pour le bien principal, selon la famille : « Logement loué » / « Local loué » / « Parking loué » (page, mail)', () => {
    expect(BLOCS.find((b) => b.bloc === 'situation')?.titre).toBe('Adresse et situation du bien loué'); // le titre du bloc lui-même (formulaire sans famille)
    expect(lignesRubriques(['etage', 'surfaceCarrezM2', 'copropriete'], undefined, 'logement')).toEqual(['Logement loué : étage, surface Carrez/Boutin (m²), le bien est-il en copropriété ?']);
    expect(lignesRubriques(['etage'], undefined, 'local')).toEqual(['Local loué : étage']);
    expect(lignesRubriques(['parkingType'], undefined, 'parking')).toEqual(['Parking loué : type de parking']);
    const h = pageFormulaire({ adresse: 'x', prenom: null, nom: 'N', civilite: 'M.', famille: 'logement', champs: ['etage', 'surfaceCarrezM2', 'copropriete'], action: '/a', actionArret: '/b', csrf: 'c' });
    expect(h).toMatch(/<section class="cpl-bloc" data-bloc="bien"><h2>[^]*Logement loué<\/h2>/);
    expect([...h.matchAll(/data-sous-groupe="(\w+)"><p class="cpl-sous-groupe-titre">([^<]+)</g)].map((m) => [m[1], m[2]]))
      .toEqual([['situation', 'Situation'], ['bien', 'Description et surfaces'], ['copropriete', 'Copropriété']]);
    expect(h.match(/<section class="cpl-bloc"/g)).toHaveLength(2); // l'encart du bien + « Commentaires »
  });
});

describe('④ les annexes : tout ce qui leur manque se demande', () => {
  it('une annexe incomplète : ses rubriques (autre adresse vide, situation et type d’un parking, étage, porte / place, n° de lot)', () => {
    expect(manquesAnnexe({ repere: 'x0', categorie: 'parking', autreAdresse: true }, null)).toEqual([
      'annexe_x0_parking_adresse', 'annexe_x0_parking_parkingSituation', 'annexe_x0_parking_parkingType', 'annexe_x0_parking_etage', 'annexe_x0_parking_porte',
      'annexe_x0_parking_numLotCopro']);
    // une cave à l'adresse du bien, hors copropriété, étage connu : sa porte seulement
    expect(manquesAnnexe({ repere: 12, categorie: 'cave', autreAdresse: false, etage: '-1' }, false)).toEqual(['annexe_12_cave_porte']);
    expect(manquesAnnexe({ repere: 12, categorie: 'cave', autreAdresse: false, etage: '-1', porte: '4', numLotCopro: '55' }, true)).toEqual([]);
  });
  it('les clés : lues, envoyables, validées (liste fermée, texte borné), libellé complet pour l’historique', () => {
    expect(lireCleAnnexe('annexe_4812_box_parkingType')).toEqual({ repere: '4812', categorie: 'box', champ: 'parkingType' });
    expect(lireCleAnnexe('annexe_4812_cave_parkingType')).toEqual({ repere: '4812', categorie: 'cave', champ: 'parkingType' });
    expect(descripteur('annexe_4812_cave_parkingType')).toBeUndefined(); // une cave n'a pas de type de parking
    expect(estEnvoyable('annexe_4812_cave_etage')).toBe(true);
    expect(estEnvoyable('annexe_abc_cave_etage')).toBe(false);
    expect(descripteur('annexe_9_parking_porte')?.libelle).toBe('N° de place');
    expect(descripteur('annexe_9_cave_porte')?.libelle).toBe('N° de porte (si numéro affiché sur la porte)');
    expect(libelleComplet('annexe_9_parking_etage')).toBe('Annexe — Parking : Étage');
    const v = validerReponse(['annexe_9_parking_parkingType', 'annexe_9_parking_etage'], { annexe_9_parking_parkingType: 'box_simple', annexe_9_parking_etage: '-2' }, '2026-12-05');
    expect(v).toEqual({ ok: true, valeurs: { annexe_9_parking_parkingType: 'box_simple', annexe_9_parking_etage: '-2' } });
    expect(validerReponse(['annexe_9_parking_parkingType'], { annexe_9_parking_parkingType: 'soucoupe' }, '2026-12-05').ok).toBe(false);
    // une clé d'annexe non DEMANDÉE fait refuser la réponse entière (liste blanche)
    expect(validerReponse(['annexe_9_parking_etage'], { annexe_10_parking_etage: '1' }, '2026-12-05')).toMatchObject({ ok: false, raison: 'champ' });
  });
  it('chaque annexe est son propre bloc, titré par son intitulé rouge (numéroté si deux de même sorte), placé avant les caractéristiques', () => {
    const g = groupesRubriques(['dpeClasse', 'annexe_x1_cave_etage', 'annexe_x0_parking_porte', 'annexe_x2_parking_etage', 'etage']);
    expect(g.map((x) => [x.groupe, x.titre, x.intitule])).toEqual([
      ['bien', 'Le bien loué', null],
      ['annexe_x0', 'Annexe — Parking 1', 'Annexe — Parking 1'], ['annexe_x1', 'Annexe — Cave', 'Annexe — Cave'], ['annexe_x2', 'Annexe — Parking 2', 'Annexe — Parking 2'],
      ['caracteristiques', 'Caractéristiques complémentaires', null]]);
    expect(intituleAdresse('annexe_7_box_adresse')).toBe('Annexe — Box');
    expect(intituleAdresse('annexe_7_autre_adresse')).toBe('Annexe — Autre');
    expect(clesDemandables(['annexe_x0_parking_etage', 'interdit', 'dpeClasse', 'chargesCopro'])).toEqual(['annexe_x0_parking_etage', 'dpeClasse']);
  });
  it('la page du propriétaire et le mail : un bloc par annexe, intitulé rouge', () => {
    const h = pageFormulaire({ adresse: 'x', prenom: null, nom: 'N', civilite: 'M.', champs: ['annexe_x0_parking_adresse', 'annexe_x0_parking_etage'], action: '/a', actionArret: '/b', csrf: 'c' });
    expect(h).toMatch(/<section class="cpl-bloc" data-bloc="annexe_x0"><h2><span class="cpl-pastille" aria-hidden="true">1<\/span><span class="cpl-intitule-bloc" data-intitule-annexe><span aria-hidden="true">◆ <\/span>Annexe — Parking<\/span><\/h2>/);
    expect(h).toContain('data-relais="/a/adresse"');
    expect(lignesRubriques(['annexe_x0_parking_etage', 'annexe_x0_parking_porte'])).toEqual(['Annexe — Parking : étage, N° de place']);
  });
});

describe('⑤ DPE et PNO séparés : chacun sa ligne, ses deux champs côte à côte', () => {
  it('les rangées du bloc « Caractéristiques complémentaires »', () => {
    const c = ['epoqueConstruction', 'chauffage', 'dpeClasse', 'dpeDate', 'assurancePno', 'pnoDateAnniversaire'].map((k) => descripteur(k)!);
    expect(rangees(c).map((r) => [r.rangee, r.titre, r.champs.map((d) => d.cle)])).toEqual([
      ['construction', null, ['epoqueConstruction', 'chauffage']],
      ['dpe', 'DPE', ['dpeClasse', 'dpeDate']],
      ['pno', 'Assurance propriétaire non occupant (PNO)', ['assurancePno', 'pnoDateAnniversaire']]]);
    // seulement une partie manque : jamais mêlés (la date du DPE seule reste sur la ligne DPE)
    expect(rangees([descripteur('dpeDate')!, descripteur('assurancePno')!]).map((r) => r.rangee)).toEqual(['dpe', 'pno']);
  });
  it('la page : une rangée par paire (deux colonnes, l’une sous l’autre au téléphone)', () => {
    const h = pageFormulaire({ adresse: 'x', prenom: null, nom: 'N', civilite: 'M.', champs: ['dpeClasse', 'dpeDate', 'assurancePno', 'pnoDateAnniversaire'], action: '/a', actionArret: '/b', csrf: 'c' });
    expect(h).toMatch(/<div class="cpl-rangee" data-rangee="dpe"><p class="cpl-rangee-titre">DPE<\/p><div class="cpl-rangee-champs">[\s\S]*name="dpeClasse"[\s\S]*name="dpeDate"[\s\S]*<\/div><\/div><div class="cpl-rangee" data-rangee="pno">/);
    expect(h).toContain('.cpl-rangee-champs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(h).toContain('@media (max-width:600px){.cpl-rangee-champs{grid-template-columns:minmax(0,1fr)}}');
  });
  it('le n° de porte du logement est désormais demandable', () => {
    expect(manquesBien({ famille: 'logement' })).toContain('porte');
    expect(manquesBien({ famille: 'parking' })).not.toContain('porte');
  });
});

describe('⑥ les verrous du socle', () => {
  const base = { proprietaireIds: [1], adresse: '3 rue du Port', famille: 'local', typeLocal: 'bureaux', dpeClasse: 'C', dpeDate: '2020-01-01', entretienAPrevoir: false, aujourdhui: '2026-12-05' };
  it('🔴 l’autre adresse d’une annexe RATTACHÉE ne bloque plus ; celle d’une annexe DÉTACHÉE (un bien à part) bloque toujours', () => {
    const m = manquesDuBien({ ...base, annexes: [{ autreAdresse: 'oui', adresse: '', categorie: 'cave' }, { autreAdresse: true, adresse: '', categorie: 'parking', detachee: true }] });
    expect(m['annexe-0']).toBe('Annexe 1 : l’autre adresse est à renseigner.');
    expect(manqueBloquant('annexe-0', m['annexe-0']!)).toBe(false);
    expect(Object.values(manquesBloquants(m))).toEqual(['Annexe 2 (détachée : un bien à part) : l’autre adresse est à renseigner.']);
  });
  it('« Loué au moment de la prise en gestion ? » reste bloquant (le mail « Nouveau mandat de gestion » se décide à l’enregistrement)', () => {
    expect(manqueBloquant('entreOccupe', 'Le bien est-il loué au moment de la prise en gestion ? Oui ou Non.')).toBe(true);
  });
  it('la raison écrite près des boutons grisés', () => {
    expect(raisonDuSocle([])).toBeNull();
    expect(raisonDuSocle(['L’adresse du logement est obligatoire'])).toBe('Renseignez d’abord l’adresse du logement.');
    expect(raisonDuSocle(['Choisissez l’adresse du logement dans la liste proposée', 'Le bien est-il loué au moment de la prise en gestion ? Oui ou Non.']))
      .toBe('Avant d’enregistrer : Choisissez l’adresse du logement dans la liste proposée · Le bien est-il loué au moment de la prise en gestion ? Oui ou Non.');
  });
});
