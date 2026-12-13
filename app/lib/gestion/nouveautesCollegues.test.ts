import { describe, expect, it } from 'vitest';
import {
  actionAMontrer, enteteActionTiers, jourEtHeure, libelleMode, mentionActionTiers, nombreDElementsTiers, nomsDesAuteurs, phraseNouveautes,
  resumeASignaler, seuilNonVu, type ActionTiers, type NouveautesFrise,
} from './nouveautesCollegues';

/**
 * ══ 🔴🔴 Arno (13/12/2026) — « notre organisation interne nous demande de gérer parfois à plusieurs les mêmes événements. Lorsqu'un événement
 * ouvert par un collègue est enrichi d'un commentaire ou d'un carré d'étape par un autre collègue, la ligne d'événement est cerclée de rouge et
 * un message à l'intérieur, en rouge, indique qu'un ou plusieurs commentaires ont été ajoutés par d'autres collègues. » Les règles pures. ══
 */
const a = (geste: ActionTiers['geste'], par: string, le: string): ActionTiers => ({ geste, par, le });

describe('🔴🔴 la phrase rouge de la ligne', () => {
  it('l’exemple d’Arno : « 2 commentaires et 1 étape ajoutés par Alexandra DA SILVA »', () => {
    expect(phraseNouveautes({ commentaires: 2, etapes: 1, auteurs: ['Alexandra DA SILVA'], gestes: ['ajout'] }))
      .toBe('2 commentaires et 1 étape ajoutés par Alexandra DA SILVA');
  });
  it('accordée : une étape ajoutée, des étapes modifiées, un commentaire ajouté', () => {
    expect(phraseNouveautes({ commentaires: 0, etapes: 1, auteurs: ['Alexandra DA SILVA'], gestes: ['ajout'] })).toBe('1 étape ajoutée par Alexandra DA SILVA');
    expect(phraseNouveautes({ commentaires: 0, etapes: 2, auteurs: ['Cédric MARTIN'], gestes: ['modification'] })).toBe('2 étapes modifiées par Cédric MARTIN');
    expect(phraseNouveautes({ commentaires: 1, etapes: 0, auteurs: ['Cédric MARTIN'], gestes: ['ajout'] })).toBe('1 commentaire ajouté par Cédric MARTIN');
  });
  it('ajouts ET modifications : « ajoutés ou modifiés » ; plusieurs auteurs : « par 2 collègues », leurs noms pour le survol', () => {
    const r = { commentaires: 1, etapes: 1, auteurs: ['Cédric MARTIN', 'Alexandra DA SILVA'], gestes: ['ajout', 'modification'] as ActionTiers['geste'][] };
    expect(phraseNouveautes(r)).toBe('1 commentaire et 1 étape ajoutés ou modifiés par 2 collègues');
    expect(nomsDesAuteurs(r)).toBe('Cédric MARTIN, Alexandra DA SILVA');
  });
  it('rien à signaler sans élément', () => {
    expect(resumeASignaler({ commentaires: 0, etapes: 0, auteurs: [], gestes: [] })).toBe(false);
    expect(resumeASignaler(undefined)).toBe(false);
    expect(resumeASignaler({ commentaires: 0, etapes: 1, auteurs: ['x'], gestes: ['ajout'] })).toBe(true);
  });
});

describe('🔴🔴 « non vue » : après la visite PRÉCÉDENTE, jamais avant la mise en service', () => {
  const depuis = '2026-12-13T18:00:00.000Z';
  it('le seuil : la visite précédente, sinon la mise en service (rien n’est deviné avant)', () => {
    expect(seuilNonVu(null, depuis)).toBe(depuis);
    expect(seuilNonVu('2026-12-14T09:00:00.000Z', depuis)).toBe('2026-12-14T09:00:00.000Z');
    expect(seuilNonVu('2026-12-01T09:00:00.000Z', depuis)).toBe(depuis);
  });
  const actions = [a('ajout', 'Alexandra DA SILVA', '2026-12-14T08:00:00.000Z'), a('modification', 'Cédric MARTIN', '2026-12-14T10:00:00.000Z')];
  const seuil = '2026-12-14T09:00:00.000Z';
  it('« Non vues » : la plus récente des actions d’après le seuil ; « Toutes » : la plus récente de toute la vie ; « Désactivé » : aucune', () => {
    expect(actionAMontrer(actions, 'non_vues', seuil)).toEqual(actions[1]);
    expect(actionAMontrer([actions[0]], 'non_vues', seuil)).toBeNull();
    expect(actionAMontrer([actions[0]], 'toutes', seuil)).toEqual(actions[0]);
    expect(actionAMontrer(actions, 'desactive', seuil)).toBeNull();
    expect(actionAMontrer(undefined, 'toutes', seuil)).toBeNull();
  });
  it('les nombres du bouton : non vues, toutes', () => {
    const n: NouveautesFrise = { depuis, actions: { 11: [actions[0]], 12: actions, 13: [a('ajout', 'X', '2026-12-13T19:00:00.000Z')] } };
    expect(nombreDElementsTiers(n, 'non_vues', seuil)).toBe(1);
    expect(nombreDElementsTiers(n, 'toutes', seuil)).toBe(3);
    expect(nombreDElementsTiers(n, 'desactive', seuil)).toBe(0);
  });
});

describe('🔴🔴 la fenêtre du point et la mention du carré (heure de Paris)', () => {
  it('« Ajouté par Prénom NOM le JJ/MM à HHhMM » ; « Modifié par … »', () => {
    expect(jourEtHeure('2026-12-14T13:05:00.000Z')).toBe('14/12 à 14h05');
    expect(enteteActionTiers(a('ajout', 'Alexandra DA SILVA', '2026-12-14T13:05:00.000Z'))).toBe('Ajouté par Alexandra DA SILVA le 14/12 à 14h05');
    expect(enteteActionTiers(a('modification', 'Cédric MARTIN', '2026-07-01T06:30:00.000Z'))).toBe('Modifié par Cédric MARTIN le 01/07 à 08h30');
  });
  it('sous le carré : « ajouté par Prénom NOM » / « modifié par … »', () => {
    expect(mentionActionTiers(a('ajout', 'Alexandra DA SILVA', '2026-12-14T13:05:00.000Z'))).toBe('ajouté par Alexandra DA SILVA');
    expect(mentionActionTiers(a('modification', 'Cédric MARTIN', '2026-12-14T13:05:00.000Z'))).toBe('modifié par Cédric MARTIN');
  });
  it('les libellés du bouton à 3 états', () => {
    expect([libelleMode('non_vues', 2), libelleMode('toutes', 5), libelleMode('desactive', 0)])
      .toEqual(['Non vues (2)', 'Toutes les modifications tiers (5)', 'Désactivé']);
  });
});
