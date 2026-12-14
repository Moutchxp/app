import { describe, expect, it } from 'vitest';
import { AIDE_REDEMANDER, MESSAGE_REDEMANDE_ERRONEE, MESSAGE_REDEMANDE_MANQUANTE, messageRedemande, MOT_REDEMANDER, propositionRedemande, refuseesParmi } from './redemande';

/**
 * 🔴🔴 Arno (14/12/2026) — « Redemander » : « Il faut pouvoir ajouter du texte au mail de relance pour expliquer pourquoi on redemande l'information :
 * erronée, ou manquante si on répond à un retour incomplet. […] par défaut une relance tous les 2 jours et 5 relances au maximum. »
 */
const CHAMPS = [{ cle: 'surfaceM2', etat: 'demande' }, { cle: 'etage', etat: 'refuse' }, { cle: 'prenom', etat: 'refuse' }, { cle: 'dpeClasse', etat: 'recu' }];

describe('🔴 « Redemander » : ce que la fenêtre propose d’emblée', () => {
  it('cochées : les informations refusées ou encore manquantes (une valeur refusée manque) ; une valeur refusée qui ne manque pas (la fiche en a une) : non', () => {
    expect(refuseesParmi(CHAMPS, ['surfaceM2', 'etage'])).toEqual(['etage']);
    expect(propositionRedemande(CHAMPS, ['surfaceM2', 'etage']).cochees).toEqual(['surfaceM2', 'etage']);
  });
  it('le message selon le cas : « erronées » s’il y a une valeur refusée, sinon « manquantes » (un retour incomplet)', () => {
    expect(propositionRedemande(CHAMPS, ['surfaceM2', 'etage']).message).toBe(MESSAGE_REDEMANDE_ERRONEE);
    expect(propositionRedemande(CHAMPS, ['surfaceM2']).message).toBe(MESSAGE_REDEMANDE_MANQUANTE);
    expect(messageRedemande([])).toBe('Il manque encore les informations listées ci-dessus : merci de les renseigner pour compléter le dossier de votre bien.');
    expect(messageRedemande(['etage'])).toBe('Certaines informations que vous nous avez transmises semblent erronées : merci de les vérifier et de nous renvoyer celles listées ci-dessus.');
  });
  it('le rythme de départ, comme au premier envoi : tous les 2 jours, 5 relances au maximum ; le bouton « Redemander »', () => {
    expect(propositionRedemande(CHAMPS, ['surfaceM2'])).toMatchObject({ rythme: '2', plafond: '5' });
    expect([MOT_REDEMANDER, AIDE_REDEMANDER]).toEqual(['Redemander', 'Les informations refusées ou encore manquantes : un nouveau lien, un mail qui ne demande qu’elles.']);
  });
});
