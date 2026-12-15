import { describe, expect, it } from 'vitest';
import { adresseEtBien, identificationBien as identifier, INSECABLE, type BienAIdentifier } from './identificationBien';
import { mailAccuse, paragraphesDemande } from './mails';
import { pageArret, pageFormulaire } from './rendu';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026, après-midi) LE BIEN, IDENTIFIÉ PRÉCISÉMENT ════════════════════════════════════════════════════════════════════════════════════
 * « Lorsque l'on indique l'adresse du bien, ajouter le type de bien, l'étage, le numéro de lot et de porte (du logement principal), les annexes, le nom du
 * locataire actuellement en place s'il y en a un (uniquement les informations dont nous disposons, ne pas inventer). » — PUR ; la lecture en base :
 * `identificationBien.itest.ts`.
 */
/** Le texte, ses espaces insécables lus comme des espaces (l'épreuve « typographie » les exige à leur place). */
const identificationBien = (b: BienAIdentifier): string | null => identifier(b)?.replace(/\u00a0/g, ' ') ?? null;
const VIDE: BienAIdentifier = { famille: null, typeLogement: null, typeLocal: null, parkingType: null, etage: null, numLotCopro: null, porte: null, annexes: [], locataires: [] };
const COMPLET: BienAIdentifier = { famille: 'logement', typeLogement: 'appartement', typeLocal: null, parkingType: null, etage: '3', numLotCopro: '12', porte: '31',
  annexes: [{ categorie: 'cave', parkingType: null, numLotCopro: '45' }, { categorie: 'parking', parkingType: 'box_simple', numLotCopro: '102' }], locataires: ['DUPONT Jean'] };

describe('🔴🔴 le bien identifié : tout ce qui est connu, RIEN d’autre', () => {
  it('complet : le type, l’étage, le lot, la porte ; les annexes (type et lot) ; le locataire en place', () => {
    expect(identificationBien(COMPLET)).toBe('appartement, 3e étage, lot n° 12, porte 31 ; annexes : cave (lot n° 45), box simple (lot n° 102) ; locataire en place : DUPONT Jean');
  });
  it('la typographie : espace insécable après « n° » et « porte », avant « ; » et « : » (aucune ligne ne commence par « ; » ni ne coupe un numéro)', () => {
    expect(INSECABLE).toBe('\u00a0');
    expect(identifier(COMPLET)).toBe('appartement, 3e étage, lot n°\u00a012, porte\u00a031\u00a0; annexes\u00a0: cave (lot n°\u00a045), box simple (lot n°\u00a0102)'
      + '\u00a0; locataire en place\u00a0: DUPONT Jean');
  });
  it('une information absente n’apparaît pas — ni « — », ni « non renseigné »', () => {
    const t = identificationBien({ ...COMPLET, etage: null, porte: '  ', annexes: [{ categorie: 'cave', parkingType: null, numLotCopro: null }], locataires: [] })!;
    expect(t).toBe('appartement, lot n° 12 ; annexe : cave');
    expect(t).not.toMatch(/—|non renseign|undefined|null/);
    expect(identificationBien(VIDE)).toBeNull();
    expect(identificationBien({ ...VIDE, annexes: [{ categorie: null, parkingType: null, numLotCopro: null }] })).toBeNull();
  });
  it('les mots justes : rez-de-chaussée, sous-sol, la place d’un parking, plusieurs locataires ; le type inconnu → la famille', () => {
    expect(identificationBien({ ...VIDE, famille: 'logement', etage: '0' })).toBe('logement, rez-de-chaussée');
    expect(identificationBien({ ...VIDE, famille: 'parking', parkingType: 'place_simple', etage: '-1', porte: '207' })).toBe('place simple, sous-sol 1, place n° 207');
    expect(identificationBien({ ...VIDE, famille: 'local', typeLocal: 'commercial', locataires: ['A B', 'C D'] })).toBe('local commercial ; locataires en place : A B, C D');
    expect(identificationBien({ ...VIDE, annexes: [{ categorie: null, parkingType: null, numLotCopro: '9' }] })).toBe('annexe : annexe (lot n° 9)');
  });
  it('le type : saisi dans l’application, sinon la nature et le type importés de WIPPIMMO tels quels (sans doublon), sinon la catégorie', () => {
    expect(identificationBien({ ...VIDE, famille: 'logement', nature: 'Appartement meublé', typeBien: 'Type 2', etage: '2' })).toBe('appartement meublé type 2, 2e étage');
    expect(identificationBien({ ...VIDE, famille: 'logement', typeLogement: 'studio', nature: 'Appartement', typeBien: 'Type 1' })).toBe('studio');
    expect(identificationBien({ ...VIDE, famille: 'parking', nature: 'Garage', typeBien: 'Garage' })).toBe('garage');
    expect(identificationBien({ ...VIDE, famille: 'logement', typeLogement: 'autre' })).toBe('logement');
    // une annexe importée : sa nature (« garage », pas la catégorie qu’on en déduirait) ; un type de parking resté sur une cave n’est pas repris
    expect(identificationBien({ ...VIDE, annexes: [{ categorie: null, parkingType: null, numLotCopro: '102', nature: 'Garage', typeBien: 'Garage' },
      { categorie: 'cave', parkingType: 'box_simple', numLotCopro: '45' }] })).toBe('annexes : garage (lot n° 102), cave (lot n° 45)');
  });
  it('après l’adresse, entre parenthèses ; rien de connu : l’adresse seule', () => {
    expect(adresseEtBien('8 rue _TEST, 92400 Courbevoie', 'appartement, 3e étage')).toBe('8 rue _TEST, 92400 Courbevoie (appartement, 3e étage)');
    expect(adresseEtBien('8 rue _TEST, 92400 Courbevoie', null)).toBe('8 rue _TEST, 92400 Courbevoie');
  });
});

describe('🔴🔴 partout où l’adresse est citée au propriétaire : la demande (et ses relances), l’accusé, sa page', () => {
  const D = { prenom: 'Paul', nom: 'DUPONT', civilite: 'M.', adresse: '8 rue _TEST, 92400 Courbevoie', cles: ['etage'], lien: 'https://x/c/j', lienArret: 'https://x/c/j/arret',
    messagePerso: null, relance: 0, famille: 'logement' as const };
  const BIEN = 'appartement, 3e étage, lot n° 12, porte 31 ; locataire en place : DUPONT Jean';
  it('la demande et une relance sans réponse : « le bien situé <adresse> (<détail>) » ; sans détail connu : comme avant', () => {
    expect(paragraphesDemande({ ...D, bien: BIEN }).avant.join(' ')).toContain(`le bien situé 8 rue _TEST, 92400 Courbevoie (${BIEN}) que vous nous avez confié`);
    expect(paragraphesDemande({ ...D, relance: 2, bien: BIEN }).avant.join(' ')).toContain(`(${BIEN})`);
    expect(paragraphesDemande(D).avant.join(' ')).toContain('le bien situé 8 rue _TEST, 92400 Courbevoie que vous nous avez confié');
  });
  it('l’accusé de réception', () => {
    expect(mailAccuse({ ...D, bien: BIEN }, '').texte).toContain(`pour le bien situé 8 rue _TEST, 92400 Courbevoie (${BIEN}). Merci pour votre retour.`);
    expect(mailAccuse(D, '').texte).toContain('pour le bien situé 8 rue _TEST, 92400 Courbevoie. Merci pour votre retour.');
  });
  it('la page du propriétaire : le détail après l’adresse ; inconnu : rien', () => {
    const base = { adresse: '8 rue _TEST, 92400 Courbevoie', prenom: 'Paul', nom: 'DUPONT', action: '#', actionArret: '#', csrf: 'x', champs: ['etage'], famille: 'logement' as const };
    expect(pageFormulaire({ ...base, bien: BIEN })).toContain(`<span class="cpl-bien">8 rue _TEST, 92400 Courbevoie</span> <span class="cpl-bien-detail" data-bien-detail>(appartement, 3e étage, lot n° 12, porte 31 ; locataire en place : DUPONT Jean)</span>, nous vous remercions`);
    expect(pageFormulaire(base)).not.toContain('data-bien-detail');
  });
  it('la page « Ne plus recevoir ces rappels » : le même détail après l’adresse', () => {
    const arret = { action: '#', csrf: 'x', adresse: '8 rue _TEST, 92400 Courbevoie' };
    expect(pageArret({ ...arret, bien: BIEN })).toContain(`<span class="cpl-bien">8 rue _TEST, 92400 Courbevoie</span> <span class="cpl-bien-detail" data-bien-detail>(${BIEN})</span> ?</p>`);
    expect(pageArret(arret)).not.toContain('data-bien-detail');
  });
});
