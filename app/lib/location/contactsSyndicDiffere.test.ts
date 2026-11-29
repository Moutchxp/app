import { describe, expect, it } from 'vitest';
import { gesteDiffere, gestionnairesChoisis, idEnAttente, rechercheDifferee } from './contactsSyndicDiffere';

/** 🔴🔴 (Arno, 29/11/2026, 16h16, point 1) les contacts du syndic d'un bien, gardés pour l'enregistrement — les gestes du bloc sur la saisie. */
const FICHE = { coproprietes: [], contacts: [
  { id: 7, civilite: 'Mme' as const, prenom: 'Claire', nom: '_TEST', titre: 'Gestionnaire', tousImmeubles: false, immeubles: [], coordonnees: [{ id: 1, sorte: 'email' as const, libelle: null, valeur: 'claire@test.invalid' }] },
  { id: 8, civilite: null, prenom: 'Paul', nom: 'Compta', titre: 'Comptable', tousImmeubles: false, immeubles: [], coordonnees: [{ id: 2, sorte: 'telephone' as const, libelle: 'Bureau', valeur: '0140000008' }] }] };
const VIDE = { contactsIds: [], nouveauxContacts: [] };

describe('les contacts du syndic, gardés pour l’enregistrement du bien', () => {
  it('la recherche : les règles de la fiche copropriété (mots, chiffres d’un numéro) ; « déjà rattaché » = déjà choisi', () => {
    expect(rechercheDifferee(FICHE, { id: 41, nom: 'S' }, VIDE, 'compta').contacts.map((c) => c.id)).toEqual([8]);
    expect(rechercheDifferee(FICHE, { id: 41, nom: 'S' }, VIDE, '01 40 00').contacts.map((c) => c.id)).toEqual([8]);
    expect(rechercheDifferee(FICHE, { id: 41, nom: 'S' }, { ...VIDE, contactsIds: [7] }, '').contacts.map((c) => [c.id, c.rattache])).toEqual([[7, true], [8, false]]);
  });
  it('rattacher (contacts de CE syndic seulement), « − » retire ; créer garde la saisie entière, avec un identifiant d’écran négatif', () => {
    let r = gesteDiffere(FICHE, 'S', VIDE, { action: 'rattacher-contacts-syndic', contactIds: [7, 999] });
    expect(r.choix.contactsIds).toEqual([7]);
    expect(r.reponse.gestionnaires?.map((g) => g.id)).toEqual([7]);
    const saisie = { id: null, titre: 'Assistante', prenom: 'Zoé', nom: '_Test', civilite: 'Mme', tousImmeubles: false, immeubles: [],
      coordonnees: [{ id: null, sorte: 'telephone', libelle: '', valeur: '0699990011' }, { id: null, sorte: 'email', libelle: '', valeur: 'zoe@test.invalid' }] };
    r = gesteDiffere(FICHE, 'S', r.choix, { action: 'creer-contact-syndic', contact: saisie });
    expect(r.choix.nouveauxContacts).toEqual([{ civilite: 'Mme', prenom: 'Zoé', nom: '_Test', fonction: 'Assistante', telephone: '0699990011', email: 'zoe@test.invalid', saisie }]);
    expect(gestionnairesChoisis(FICHE, r.choix).map((g) => [g.id, g.nom])).toEqual([[7, '_TEST'], [-1, '_Test']]);
    r = gesteDiffere(FICHE, 'S', r.choix, { action: 'detacher-contact-syndic', contactId: -1 });
    expect(r.choix).toEqual({ contactsIds: [7], nouveauxContacts: [] });
    r = gesteDiffere(FICHE, 'S', r.choix, { action: 'detacher-contact-syndic', contactId: 7 });
    expect(r.choix).toEqual(VIDE);
  });
  it('🔴 (Arno, 29/11/2026, 18h20) le formulaire unique (`rattacher: false`) : le contact créé ATTEND (dans la liste, non choisi) ; « Valider la sélection » (rattacher son id) le fait passer aux choisis ; non validé, jamais choisi', () => {
    const saisie = { id: null, titre: 'Assistante', prenom: 'Zoé', nom: '_Test', civilite: 'Mme', tousImmeubles: false, immeubles: [],
      coordonnees: [{ id: null, sorte: 'email', libelle: '', valeur: 'zoe@test.invalid' }] };
    let r = gesteDiffere(FICHE, 'S', VIDE, { action: 'creer-contact-syndic', contact: saisie, rattacher: false });
    expect(r.reponse).toMatchObject({ etat: 'ok', gestionnaires: [], cree: idEnAttente(0) });
    expect(r.choix.nouveauxContacts).toEqual([]);
    expect(r.choix.enAttente).toHaveLength(1);
    // dans la liste de l'annuaire, non choisi
    expect(rechercheDifferee(FICHE, { id: 41, nom: 'S' }, r.choix, '', true).contacts.map((c) => [c.id, c.nom, c.rattache])).toEqual([[7, '_TEST', false], [8, 'Compta', false], [idEnAttente(0), '_Test', false]]);
    // « Valider la sélection » : rattacher son identifiant d'écran (et un contact existant)
    r = gesteDiffere(FICHE, 'S', r.choix, { action: 'rattacher-contacts-syndic', contactIds: [idEnAttente(0), 8] });
    expect(r.choix.contactsIds).toEqual([8]);
    expect(r.choix.nouveauxContacts.map((n) => n.nom)).toEqual(['_Test']);
    expect(r.choix.enAttente).toEqual([]);
    expect(r.reponse.gestionnaires?.map((g) => g.nom)).toEqual(['Compta', '_Test']);
  });
  it('🔴 (décision d’Arno, 29/11/2026) un e-mail porté par un contact créé EN ATTENTE ou déjà choisi (pas encore enregistrés) : doublon aussi ; la liste montre les choisis, cochés', () => {
    const zoe = { id: null, titre: '', prenom: 'Zoé', nom: '_Test', tousImmeubles: false, immeubles: [], coordonnees: [{ id: null, sorte: 'email', libelle: '', valeur: 'zoe@test.invalid' }] };
    const enAttente = gesteDiffere(FICHE, 'S', VIDE, { action: 'creer-contact-syndic', contact: zoe, rattacher: false }).choix;
    const autre = { ...zoe, prenom: 'Autre', nom: '_Test Bis', coordonnees: [{ id: null, sorte: 'email', libelle: '', valeur: 'ZOE@test.invalid' }] };
    const r = gesteDiffere(FICHE, 'S', enAttente, { action: 'creer-contact-syndic', contact: autre, rattacher: false });
    expect(r.reponse.etat).toBe('doublon_email');
    expect(r.reponse.doublons?.map((d) => d.existant.id)).toEqual([idEnAttente(0)]);
    expect(r.choix).toEqual(enAttente); // rien n'est gardé
    // validé (choisi pour le bien) : il compte toujours, et la liste le montre coché
    const choisi = gesteDiffere(FICHE, 'S', enAttente, { action: 'rattacher-contacts-syndic', contactIds: [idEnAttente(0)] }).choix;
    expect(gesteDiffere(FICHE, 'S', choisi, { action: 'creer-contact-syndic', contact: autre, rattacher: false }).reponse.doublons?.map((d) => d.existant.id)).toEqual([-1]);
    expect(rechercheDifferee(FICHE, { id: 41, nom: 'S' }, choisi, '', true).contacts.map((c) => [c.id, c.rattache])).toEqual([[7, false], [8, false], [-1, true]]);
    // « Créer quand même » : la confirmation lève le doublon
    expect(gesteDiffere(FICHE, 'S', choisi, { action: 'creer-contact-syndic', contact: { ...autre, doublonsEmailAcceptes: ['zoe@test.invalid'] }, rattacher: false }).choix.enAttente).toHaveLength(1);
  });
  it('un e-mail déjà porté par un contact du syndic : « doublon_email » (la fenêtre), rien n’est gardé ; confirmé (« Créer quand même ») : gardé', () => {
    const saisie = { id: null, titre: '', prenom: '', nom: 'Autre', tousImmeubles: false, immeubles: [], coordonnees: [{ id: null, sorte: 'email', libelle: '', valeur: 'CLAIRE@test.invalid' }] };
    const r = gesteDiffere(FICHE, 'S', VIDE, { action: 'creer-contact-syndic', contact: saisie });
    expect(r.reponse.etat).toBe('doublon_email');
    expect(r.reponse.doublons?.map((d) => d.existant.id)).toEqual([7]);
    expect(r.choix).toEqual(VIDE);
    expect(gesteDiffere(FICHE, 'S', VIDE, { action: 'creer-contact-syndic', contact: { ...saisie, doublonsEmailAcceptes: ['claire@test.invalid'] } }).choix.nouveauxContacts).toHaveLength(1);
  });
});
