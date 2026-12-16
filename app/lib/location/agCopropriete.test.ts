import { describe, expect, it } from 'vitest';
import { quandRestitution, unMoisApres, prochaineAgConnue, resumeAgCopropriete, phraseDateAg, libelleCaseMentionAg,
  avecMentionAgLocataire, avecMentionAgProprietaire, derniereAgTenue, entreesAAjouter, ligneEntreeAg, lignesAg, moisAnnee, propositionAg, prochaineAgoLaPlusProche,
  sansMentionAg, unAnApres, verifierSaisieAg, MENTION_PROJECTION, MOTIF_AG_DERNIERE, MOTIF_AG_PROCHAINE, MOTIF_AG_STATUT, type EntreeAg, verifierPv, mentionAg, LIBELLE_DERNIERE_AGO, LIBELLE_PROCHAINE_AGO, AIDE_AGO, projectionPassee, texteAlerteProjection, MOTIF_AG_PROJETEE_PASSEE, pvsDeLaCopropriete, LIBELLE_NATURE_AG, MOTIF_PV_DATE, MOTIF_PV_FUTUR, MOTIF_PV_NATURE } from './agCopropriete';
import { mailsValidationSortie, PARAGRAPHE_RETENUE_LOCATAIRE, PHRASE_RETENUE_PROPRIETAIRE, type DonneesValidationSortie } from './validationSortie';

/** 🔴🔴 Arno (16/11/2026, 475) — les dates d'AG de la copropriété dans « Valider la sortie » (case 20 % cochée) : les règles pures. */
let n = 0;
const E = (o: Partial<EntreeAg>): EntreeAg => ({ id: ++n, type: 'derniere', statut: 'officielle', date: '2026-03-12', confirmation: false, origine: 'fiche_bien',
  saisieLe: '2026-04-01T10:00:00.000Z', saisiePar: 'Claire Test', sortieId: null, aRattacher: false, ...o });
const AUJ = '2026-11-16';

describe('le préremplissage depuis l’historique', () => {
  it('la dernière AG tenue = la plus récente saisie « dernière » ; une date retirée ensuite : plus rien', () => {
    const h = [E({ date: '2025-03-10', saisieLe: '2025-04-01T10:00:00Z' }), E({ date: '2026-03-12', saisieLe: '2026-04-01T10:00:00Z', saisiePar: 'Arnaud JOREL' })];
    expect(derniereAgTenue(h)).toMatchObject({ date: '2026-03-12', saisiePar: 'Arnaud JOREL' });
    expect(derniereAgTenue([...h, E({ date: null, saisieLe: '2026-05-01T10:00:00Z' })])).toBeNull();
    expect(derniereAgTenue([])).toBeNull();
  });
  it('« + 1 an » : la prochaine AG projetée à la même période, avec la mention ; le 29 février devient le 28', () => {
    expect(unAnApres('2026-03-12')).toBe('2027-03-12');
    expect(unAnApres('2024-02-29')).toBe('2025-02-28');
    expect(unAnApres('x')).toBeNull();
    expect(propositionAg([E({ saisiePar: 'Claire Test' })], AUJ)).toEqual({
      derniere: { date: '2026-03-12', par: 'Claire Test', le: '2026-04-01T10:00:00.000Z' },
      prochaine: { date: '2027-03-12', statut: null, mention: MENTION_PROJECTION, par: null, le: null } });
    expect(MENTION_PROJECTION).toBe('projection — généralement à la même période chaque année');
  });
  it('une prochaine AG OFFICIELLE à venir est proposée EN PRIORITÉ (statut officielle, avec qui l’a saisie) ; passée : la projection reprend', () => {
    const off = E({ type: 'prochaine', statut: 'officielle', date: '2027-04-02', saisiePar: 'Paul Syndic', saisieLe: '2026-10-01T09:00:00Z' });
    expect(prochaineAgoLaPlusProche([E({}), off], AUJ)).toBe(off);
    expect(propositionAg([E({}), off], AUJ).prochaine).toEqual({ date: '2027-04-02', statut: 'officielle', mention: null, par: 'Paul Syndic', le: '2026-10-01T09:00:00Z' });
    // 🔴 (décision d'Arno, 29/11/2026, 12h57, point 4) passée, l'AGO officielle du 02/04/2026 DEVIENT la dernière AGO (règle de dc81e107) : la
    // projection repart d'elle. CE QU'IL Y AVAIT : la dernière restait l'AGO tenue du 12/03/2026, projection 12/03/2027.
    expect(propositionAg([E({}), { ...off, date: '2026-04-02' }], AUJ)).toMatchObject({ derniere: { date: '2026-04-02' }, prochaine: { date: '2027-04-02', statut: null } });
    // une projection n'est jamais proposée comme officielle
    expect(propositionAg([E({}), { ...off, statut: 'projetee' }], AUJ).prochaine?.statut).toBeNull();
  });
  it('🔴 (décision d’Arno, 29/11/2026, 12h57, point 4) « Valider la sortie » suit LA règle de la fiche copropriété : la prochaine = la plus PROCHE AGO officielle à venir (pas la plus récemment saisie) ; une AGE n’y entre jamais', () => {
    const loin = E({ id: 7, type: 'prochaine', statut: 'officielle', date: '2027-06-01', saisieLe: '2026-11-20T09:00:00Z' });
    const proche = E({ id: 8, type: 'prochaine', statut: 'officielle', date: '2027-02-01', saisieLe: '2026-10-01T09:00:00Z' });
    const age = E({ id: 9, type: 'prochaine', statut: 'officielle', date: '2026-12-15', nature: 'age', saisieLe: '2026-11-25T09:00:00Z' });
    expect(propositionAg([E({}), loin, proche, age], AUJ).prochaine?.date).toBe('2027-02-01');
    // la même réponse que le résumé de la fiche copropriété
    const r = resumeAgCopropriete([E({}), loin, proche, age], AUJ);
    expect([r.prochaine?.date, r.derniere?.date]).toEqual(['2027-02-01', propositionAg([E({}), loin, proche, age], AUJ).derniere?.date]);
  });
  it('rien de connu : les deux champs vides', () => {
    expect(propositionAg([], AUJ)).toEqual({ derniere: null, prochaine: null });
  });
});

describe('le statut obligatoire et le blocage', () => {
  it('dernière AG vide, prochaine vide, statut non choisi : refus, champs en défaut, message clair', () => {
    expect(verifierSaisieAg({ derniere: '', prochaine: '', statut: null })).toEqual({ ok: false, motif: MOTIF_AG_DERNIERE, champs: ['derniere', 'prochaine', 'statut'] });
    expect(verifierSaisieAg({ derniere: '2026-03-12', prochaine: '', statut: 'projetee' })).toEqual({ ok: false, motif: MOTIF_AG_PROCHAINE, champs: ['prochaine'] });
    expect(verifierSaisieAg({ derniere: '2026-03-12', prochaine: '2027-03-12', statut: null })).toEqual({ ok: false, motif: MOTIF_AG_STATUT, champs: ['statut'] });
    expect(verifierSaisieAg({ derniere: '2026-02-30', prochaine: '2027-03-12', statut: 'projetee' })).toMatchObject({ ok: false, champs: ['derniere'] });
    expect(verifierSaisieAg({ derniere: '2026-03-12', prochaine: '2026-03-01', statut: 'officielle' })).toMatchObject({ ok: false, champs: ['prochaine'] });
    expect(verifierSaisieAg({ derniere: '2026-03-12', prochaine: '2027-03-12', statut: 'projetee' })).toEqual({ ok: true });
  });
});

describe('ce qui entre dans l’historique à la confirmation (ajout seul)', () => {
  const connue = propositionAg([E({})], AUJ);
  it('dernière AG inchangée et non confirmée : rien ; confirmée comme référence : une entrée « confirmation » ; modifiée : une entrée', () => {
    expect(entreesAAjouter({ derniere: '2026-03-12', derniereConfirmee: false, prochaine: '2027-03-12', statut: 'projetee' }, connue))
      .toEqual([{ type: 'prochaine', statut: 'projetee', date: '2027-03-12', confirmation: false }]);
    expect(entreesAAjouter({ derniere: '2026-03-12', derniereConfirmee: true, prochaine: '2027-03-12', statut: 'projetee' }, connue)[0])
      .toEqual({ type: 'derniere', statut: 'officielle', date: '2026-03-12', confirmation: true });
    expect(entreesAAjouter({ derniere: '2026-03-20', derniereConfirmee: false, prochaine: '2027-03-12', statut: 'officielle' }, connue))
      .toEqual([{ type: 'derniere', statut: 'officielle', date: '2026-03-20', confirmation: false }, { type: 'prochaine', statut: 'officielle', date: '2027-03-12', confirmation: false }]);
  });
  it('la prochaine OFFICIELLE déjà connue, reprise telle quelle : pas de doublon ; rien de connu : les deux entrées', () => {
    const c = propositionAg([E({}), E({ type: 'prochaine', statut: 'officielle', date: '2027-04-02' })], AUJ);
    expect(entreesAAjouter({ derniere: '2026-03-12', derniereConfirmee: false, prochaine: '2027-04-02', statut: 'officielle' }, c)).toEqual([]);
    expect(entreesAAjouter({ derniere: '2026-03-12', derniereConfirmee: false, prochaine: '2027-03-12', statut: 'projetee' }, { derniere: null, prochaine: null })).toHaveLength(2);
  });
});

describe('l’affichage : récapitulatif, fiche (auteur), paragraphe « 20 % »', () => {
  it('les deux dates avec leur statut', () => {
    expect(lignesAg({ derniere: '2026-03-12', prochaine: '2027-03-12', statut: 'projetee' })).toEqual([
      ['Dernière AGO (assemblée générale ordinaire)', '12/03/2026'], ['Prochaine AGO', '12/03/2027 (date projetée)']]);
    expect(lignesAg({ derniere: '2026-03-12', prochaine: '2027-04-02', statut: 'officielle' })[1][1]).toBe('02/04/2027 (date officielle)');
  });
  it('une entrée de la fiche : date, type, statut, qui, quand, d’où ; « à rattacher » si aucune copropriété', () => {
    expect(ligneEntreeAg(E({ type: 'prochaine', statut: 'projetee', date: '2027-03-12', origine: 'sortie', sortieId: 12, saisieLe: '2026-11-16T10:00:00Z', saisiePar: 'Arnaud JOREL' })))
      .toBe('12/03/2027 — prochaine AGO, projetée — saisie par Arnaud JOREL le 16/11/2026 (sortie n° 12)');
    expect(ligneEntreeAg(E({ origine: 'reprise', confirmation: true, aRattacher: true })))
      .toBe('12/03/2026 — dernière AG tenue (AGO) (confirmée comme référence) — saisie par Claire Test le 01/04/2026 (reprise (ancienne saisie)) — à rattacher à une copropriété');
  });
  // 🔴🔴 Arno (23/11/2026) — texte plus « rond », base légale complète, phrase de la date (exercice + AGO qui compte) après « … l'approbation des comptes. »
  it('la phrase de la date dans le paragraphe des locataires et la phrase des propriétaires (MÊME date) ; retirée sans trace ; texte modifié gardé', () => {
    expect(moisAnnee('2027-03-12')).toBe('mars 2027');
    const p = avecMentionAgLocataire(PARAGRAPHE_RETENUE_LOCATAIRE, '2028-03-25', 'projetee', '2027-12-31');
    expect(p).toContain('dans le mois qui suit l’approbation des comptes. Pour votre logement, il s’agit de l’exercice clos le 31/12/2027, dont les comptes seront approuvés lors de l’assemblée générale ordinaire attendue vers mars 2028 (date approximative, estimée d’après les précédentes assemblées de la copropriété) ; le solde vous sera donc restitué ou ajusté vers avril 2028. Notre équipe reviendra vers vous');
    expect(p).not.toContain('25/03/2028');
    // officielle = « prévue le JJ/MM/AAAA » ; une mention déjà là est REMPLACÉE
    const o = avecMentionAgLocataire(p, '2028-03-15', 'officielle', '2027-12-31');
    expect(o).toContain('dont les comptes seront approuvés lors de l’assemblée générale ordinaire prévue le 15/03/2028 ; le solde vous sera donc restitué ou ajusté au plus tard le 15/04/2028.');
    expect(o).not.toContain('mars 2028 (date approximative');
    // arrêté inconnu : sans exercice
    expect(avecMentionAgLocataire(PARAGRAPHE_RETENUE_LOCATAIRE, '2027-09-22', null)).toContain('Pour votre logement, les comptes concernés seront approuvés lors de l’assemblée générale ordinaire attendue vers septembre 2027');
    expect(sansMentionAg(p)).toBe(PARAGRAPHE_RETENUE_LOCATAIRE);
    expect(sansMentionAg(o)).toBe(PARAGRAPHE_RETENUE_LOCATAIRE);
    // les anciennes mentions se retirent aussi
    expect(sansMentionAg('comptes, prévue en principe lors de l’assemblée générale ordinaire de mars 2027. Fin')).toBe('comptes. Fin');
    expect(sansMentionAg('occupation, lors de l’assemblée générale ordinaire prévue le 17/07/2027. Fin')).toBe('occupation. Fin');
    // un paragraphe modifié sans l'ancre : la phrase de la date va à la fin
    expect(avecMentionAgLocataire('Provision conservée.', '2027-03-12', 'officielle')).toBe('Provision conservée. Pour votre logement, les comptes concernés seront approuvés lors de l’assemblée générale ordinaire prévue le 12/03/2027 ; le solde vous sera donc restitué ou ajusté au plus tard le 12/04/2027.');
    // la phrase de date du PROPRIÉTAIRE (sur un texte libre : le texte par défaut des propriétaires est désormais `texteProprietaire`, 23/11)
    expect(avecMentionAgProprietaire('Une provision est conservée jusqu’à l’approbation des comptes de la copropriété, dans le mois qui suit l’approbation des comptes.', '2028-03-25', 'projetee', '2027-12-31'))
      .toContain('dans le mois qui suit l’approbation des comptes. Il s’agit de l’exercice clos le 31/12/2027, dont les comptes seront approuvés lors de l’assemblée générale ordinaire attendue vers mars 2028 (date approximative, estimée d’après les précédentes assemblées de la copropriété) ; le solde lui sera donc restitué ou ajusté vers avril 2028.');
  });
  it('la base légale citée EN ENTIER, une fois, dans les deux textes', () => {
    const loi = 'l’article 22 de la loi n° 89-462 du 6 juillet 1989 tendant à améliorer les rapports locatifs et portant modification de la loi n° 86-1290 du 23 décembre 1986 (dans sa rédaction issue de la loi n° 2014-366 du 24 mars 2014, dite loi ALUR)';
    for (const t of [PARAGRAPHE_RETENUE_LOCATAIRE, PHRASE_RETENUE_PROPRIETAIRE]) { expect(t.split(loi)).toHaveLength(2); expect(t).not.toContain("'"); }
  });
  it('les mails : la phrase des propriétaires avec la mention ; la copie interne porte les deux dates ; sans date : texte actuel inchangé', () => {
    const d: DonneesValidationSortie = { adresse: '4 rue X', date: '2026-11-10', compteRendu: '', vacant: true, copropriete: true, destinataires: [
      { cle: 'loc-1', famille: 'locataire', nom: 'BERNARD', prenom: 'Alice', emails: ['a@x.test'], telephones: [] },
      { cle: 'pro-5', famille: 'proprietaire', nom: 'DUPONT Jean', prenom: null, emails: ['j@x.test'], telephones: [] }],
    sortants: [{ nom: 'BERNARD', prenom: 'Alice' }], expediteur: 'g@x.test', qui: { prenom: 'Arnaud', nomFamille: 'Jorel', email: 'a.j@x.test' } as never,
    signature: { texte: '', html: '' }, internes: ['g@x.test'],
    retenue: { appliquee: true, paragrapheLocataire: avecMentionAgLocataire(PARAGRAPHE_RETENUE_LOCATAIRE, '2027-03-12', 'projetee'),
      phraseProprietaire: avecMentionAgProprietaire(PHRASE_RETENUE_PROPRIETAIRE, '2027-03-12', 'projetee'), ag: { derniere: '2026-03-12', prochaine: '2027-03-12', statut: 'projetee' } } };
    const m = mailsValidationSortie(d);
    expect(m.parties[0].mail.texte).toContain('assemblée générale ordinaire attendue vers mars 2027 (date approximative, estimée d’après les précédentes assemblées de la copropriété)');
    expect(m.parties[0].mail.texte).not.toContain('12/03/2027');
    // 🔴 Arno (23/11/2026) — le propriétaire : la MÊME date que le locataire
    expect(m.parties[1].mail.texte).toContain('Les comptes concernés seront approuvés lors de l’assemblée générale ordinaire attendue vers mars 2027 (date approximative, estimée d’après les précédentes assemblées de la copropriété) ; le solde lui sera donc restitué ou ajusté vers avril 2027.');
    expect(m.interne!.texte).toContain('Dernière AGO (assemblée générale ordinaire) : 12/03/2026\nProchaine AGO : 12/03/2027 (date projetée)');
    const sans = mailsValidationSortie({ ...d, retenue: { appliquee: true, paragrapheLocataire: PARAGRAPHE_RETENUE_LOCATAIRE } });
    expect(sans.parties[1].mail.texte).toContain(PHRASE_RETENUE_PROPRIETAIRE);
    expect(sans.parties[0].mail.texte).not.toContain('assemblée générale');
    expect(sans.interne!.texte).not.toContain('assemblée générale');
  });
});

/** 🔴🔴 Arno (17/11/2026, 481) : « + Ajouter un PV d'AG » : date du PV (obligatoire), type obligatoire AGO / AGE, note facultative ; QUE des dates OFFICIELLES ; historique du plus récent au plus ancien ; « Corriger » avec trace. */
describe('🔴🔴 les PV d’AG de la fiche copropriété', () => {
  const E = (o: Partial<EntreeAg>): EntreeAg => ({ id: 1, type: 'derniere', statut: 'officielle', date: '2024-03-12', confirmation: false, origine: 'fiche_copropriete',
    saisieLe: '2026-11-17T10:00:00.000Z', saisiePar: 'Arnaud JOREL', sortieId: null, aRattacher: false, ...o });
  it('le contrôle : date obligatoire, jamais à venir (aujourd’hui accepté) ; type obligatoire ; note bornée et nettoyée', () => {
    expect(verifierPv({ nature: 'ago' }, '2026-11-17')).toMatchObject({ ok: false, motif: MOTIF_PV_DATE, champs: ['date'] });
    expect(verifierPv({ date: '2026-11-18', nature: 'ago' }, '2026-11-17')).toMatchObject({ ok: false, motif: MOTIF_PV_FUTUR });
    expect(verifierPv({ date: '2026-11-17' }, '2026-11-17')).toMatchObject({ ok: false, motif: MOTIF_PV_NATURE, champs: ['nature'] });
    expect(verifierPv({ date: '2026-11-17', nature: 'age', note: 'x'.repeat(501) }, '2026-11-17')).toMatchObject({ ok: false, champs: ['note'] });
    expect(verifierPv({ date: '2026-11-17', nature: 'age', note: '  vote   des travaux ' }, '2026-11-17')).toEqual({ ok: true, saisie: { date: '2026-11-17', nature: 'age', note: 'vote des travaux' } });
    expect(verifierPv({ date: '2015-03-12', nature: 'ago', note: '' }, '2026-11-17')).toEqual({ ok: true, saisie: { date: '2015-03-12', nature: 'ago', note: null } });
  });
  it('l’historique des PV : du plus RÉCENT au plus ancien (date du PV), quel que soit l’ordre de saisie ; sans les prochaines AG ni les dates retirées', () => {
    const l = pvsDeLaCopropriete([E({ id: 1, date: '2015-03-12' }), E({ id: 2, date: '2024-03-12' }), E({ id: 3, type: 'prochaine', statut: 'projetee', date: '2027-03-12' }), E({ id: 4, date: null }), E({ id: 5, date: '2019-06-01', nature: 'age' })]);
    expect(l.map((e) => e.id)).toEqual([2, 5, 1]);
  });
  it('la ligne dit le type (AGO / AGE ; avant la 481 : AGO) et la trace d’une correction', () => {
    expect(ligneEntreeAg(E({ nature: 'age' }))).toContain('dernière AG tenue (AGE)');
    expect(ligneEntreeAg(E({}))).toContain('dernière AG tenue (AGO)');
    expect(ligneEntreeAg(E({ corrige: { id: 9, date: '2015-03-12', nature: 'ago', note: null } }))).toContain('corrige la saisie d’avant : 12/03/2015, AGO');
    expect(LIBELLE_NATURE_AG).toEqual({ ago: 'AGO (assemblée générale ordinaire)', age: 'AGE (assemblée générale extraordinaire)' });
  });
});

/** 🔴🔴 Arno (17/11/2026) : « RETENUE DES 20 % […] seule l'AGO compte, car c'est elle qui clôture les comptes. […] Le pré-remplissage ne lit QUE les AGO de la copropriété (jamais une AGE). […] La mention dans le paragraphe « 20 % » parle d'« assemblée générale ordinaire ». » */
describe('🔴🔴 la retenue des 20 % : seule l’AGO compte', () => {
  const E = (o: Partial<EntreeAg>): EntreeAg => ({ id: 1, type: 'derniere', statut: 'officielle', date: '2024-03-12', confirmation: false, origine: 'fiche_copropriete',
    saisieLe: '2026-11-17T10:00:00.000Z', saisiePar: 'Arnaud JOREL', sortieId: null, aRattacher: false, ...o });
  it('une AGE n’est JAMAIS lue, même plus récente', () => {
    expect(derniereAgTenue([E({ id: 1, date: '2025-06-01', nature: 'age' }), E({ id: 2, date: '2024-03-12', nature: 'ago' })])?.id).toBe(2);
    expect(derniereAgTenue([E({ id: 1, date: '2025-06-01', nature: 'age' })])).toBeNull();
    expect(propositionAg([E({ id: 1, date: '2025-06-01', nature: 'age' })], '2026-11-17')).toEqual({ derniere: null, prochaine: null });
  });
  it('les PV saisis dans le désordre : la plus récente DATE ; face à une saisie de la fiche du bien, la plus récente des deux dates', () => {
    const pvs = [E({ id: 1, date: '2024-03-12', saisieLe: '2026-11-17T12:00:00.000Z' }), E({ id: 2, date: '2015-03-12', saisieLe: '2026-11-17T13:00:00.000Z' })];
    expect(derniereAgTenue(pvs)?.date).toBe('2024-03-12');
    expect(derniereAgTenue([...pvs, E({ id: 3, origine: 'fiche_bien', date: '2025-04-01', saisieLe: '2026-11-17T09:00:00.000Z' })])?.date).toBe('2025-04-01');
    expect(derniereAgTenue([...pvs, E({ id: 3, origine: 'fiche_bien', date: null, saisieLe: '2026-11-17T14:00:00.000Z' })])?.date).toBe('2024-03-12');
    expect(propositionAg(pvs, '2026-11-17').derniere?.date).toBe('2024-03-12');
  });
  it('la mention « 20 % » dit « assemblée générale ordinaire » ; l’ancienne mention est retirée ou remplacée par la phrase de la date', () => {
    expect(mentionAg('2027-03-12')).toBe(', prévue en principe lors de l’assemblée générale ordinaire de mars 2027');
    expect(sansMentionAg('comptes, prévue en principe lors de l’assemblée générale de mars 2027. Fin')).toBe('comptes. Fin');
    expect(avecMentionAgProprietaire('Une provision est conservée jusqu’à l’approbation des comptes de la copropriété, prévue en principe lors de l’assemblée générale de mars 2026.', '2027-03-12', 'officielle'))
      .toBe('Une provision est conservée jusqu’à l’approbation des comptes de la copropriété. Les comptes concernés seront approuvés lors de l’assemblée générale ordinaire prévue le 12/03/2027 ; le solde lui sera donc restitué ou ajusté au plus tard le 12/04/2027.');
  });
  it('les libellés et la phrase d’aide, mot pour mot', () => {
    expect([LIBELLE_DERNIERE_AGO, LIBELLE_PROCHAINE_AGO, AIDE_AGO]).toEqual(['Dernière AGO connue (assemblée générale ordinaire) *', 'Prochaine AGO *',
      'Seule l’AGO compte : c’est l’assemblée qui clôture les comptes de la copropriété.']);
  });
});

/** 🔴🔴 Arno (17/11/2026) : « PROJECTION PÉRIMÉE : si « dernière AGO + 1 an » tombe à une date déjà passée […], la date projetée n'est PAS conservée. Une fenêtre d'alerte explique l'incohérence […] ; le champ reste vide et la sortie ne peut pas être validée tant qu'une date future (projetée) ou une date officielle n'a pas été saisie. Même contrôle si l'utilisateur tape lui-même une date projetée déjà passée. » */
describe('🔴🔴 la projection périmée', () => {
  const E = (o: Partial<EntreeAg>): EntreeAg => ({ id: 1, type: 'derniere', statut: 'officielle', date: '2015-03-12', confirmation: false, origine: 'reprise',
    saisieLe: '2026-11-17T10:00:00.000Z', saisiePar: 'Arnaud JOREL', sortieId: null, aRattacher: false, ...o });
  it('dernière AGO 12/03/2015 → 12/03/2016 déjà passée : AUCUNE prochaine proposée, la projection périmée dite ; à venir : proposée comme avant', () => {
    expect(propositionAg([E({})], '2026-11-17')).toEqual({ derniere: { date: '2015-03-12', par: 'Arnaud JOREL', le: '2026-11-17T10:00:00.000Z' }, prochaine: null, projectionPerimee: '2016-03-12' });
    expect(propositionAg([E({ date: '2026-03-12' })], '2026-11-17').prochaine).toMatchObject({ date: '2027-03-12', statut: null });
    expect(projectionPassee('2015-03-12', '2026-11-17')).toBe('2016-03-12');
    expect(projectionPassee('2026-03-12', '2026-11-17')).toBeNull();
  });
  it('le texte de la fenêtre, mot pour mot', () => {
    expect(texteAlerteProjection('2016-03-12', 'calculee')).toBe('La prochaine AGO calculée, le 12/03/2016, est déjà passée : une AGO plus récente a sans doute eu lieu.');
    expect(texteAlerteProjection('2016-03-12', 'saisie')).toContain('le 12/03/2016, est déjà passée');
  });
  it('le contrôle : projetée passée refusée ; projetée à venir et officielle passée admises ; sans date : refusé', () => {
    const base = { derniere: '2015-03-12' };
    expect(verifierSaisieAg({ ...base, prochaine: '2016-03-12', statut: 'projetee' }, '2026-11-17')).toMatchObject({ ok: false, motif: MOTIF_AG_PROJETEE_PASSEE, champs: ['prochaine'] });
    expect(verifierSaisieAg({ ...base, prochaine: '2027-03-12', statut: 'projetee' }, '2026-11-17')).toEqual({ ok: true });
    expect(verifierSaisieAg({ ...base, prochaine: '2016-03-12', statut: 'officielle' }, '2026-11-17')).toEqual({ ok: true });
    expect(verifierSaisieAg({ ...base, prochaine: '', statut: 'projetee' }, '2026-11-17')).toMatchObject({ ok: false, champs: ['prochaine'] });
  });
});

/** 🔴 Arno (17/11/2026) : « un PV saisi depuis « Nouveau bien » ou « Modifier le bien » doit apparaître dans l'historique comme « (fiche du bien) ». » */
describe('🔴 le PV saisi sur la fiche du bien (483)', () => {
  const E = (o: Partial<EntreeAg>): EntreeAg => ({ id: 1, type: 'derniere', statut: 'officielle', date: '2024-03-12', confirmation: false, origine: 'fiche_bien_pv',
    saisieLe: '2026-11-17T10:00:00.000Z', saisiePar: 'Arnaud JOREL', sortieId: null, aRattacher: false, ...o });
  it('lu « (fiche du bien) » ; c’est un PV (la plus récente DATE compte, comme ceux de la fiche Copropriété)', () => {
    expect(ligneEntreeAg(E({}))).toContain('(fiche du bien)');
    expect(derniereAgTenue([E({ id: 1, date: '2024-03-12' }), E({ id: 2, date: '2015-03-12', saisieLe: '2026-11-17T12:00:00.000Z' })])?.date).toBe('2024-03-12');
  });
});

describe('🔴 Arno (23/11/2026) — « pour que les deux mails ne donnent jamais deux dates différentes »', () => {
  it('locataire et propriétaire : la MÊME phrase de date (même AGO, même exercice), seule l’attaque change', () => {
    for (const [jour, statut, cloture] of [['2028-03-25', 'projetee', '2027-12-31'], ['2028-03-15', 'officielle', '2027-12-31'], ['2027-09-22', null, null]] as const) {
      const l = phraseDateAg(jour, statut, cloture, 'locataire');
      const p = phraseDateAg(jour, statut, cloture, 'proprietaire');
      expect(l.replace(/^Pour votre logement, /, '').replace('le solde vous sera', 'le solde lui sera')).toBe(p.charAt(0).toLowerCase() + p.slice(1));
    }
  });
});

/** 🔴 Arno (23/11/2026) — « par défaut, la fiche montre la dernière AGO et la prochaine AG connues ». */
describe('🔴 la prochaine AG connue (fiche Copropriété)', () => {
  const E = (o: Partial<EntreeAg>): EntreeAg => ({ id: 1, type: 'prochaine', statut: 'officielle', date: '2027-03-15', confirmation: false, origine: 'fiche_copropriete',
    saisieLe: '2026-11-01T10:00:00.000Z', saisiePar: 'Arnaud JOREL', sortieId: null, aRattacher: false, nature: 'ago', ...o });
  it('l’officielle à venir la plus proche (AGO ou AGE) ; à défaut la projetée à venir la plus récente ; une date passée : aucune', () => {
    expect(prochaineAgConnue([E({ id: 1, date: '2027-06-01' }), E({ id: 2, date: '2027-03-15', nature: 'age' }), E({ id: 3, statut: 'projetee', date: '2027-01-01' })], '2026-11-23')?.id).toBe(2);
    expect(prochaineAgConnue([E({ id: 3, statut: 'projetee', date: '2027-03-12' }), E({ id: 4, statut: 'projetee', date: '2027-04-01', saisieLe: '2026-11-20T10:00:00.000Z' })], '2026-11-23')?.id).toBe(4);
    expect(prochaineAgConnue([E({ date: '2026-03-15' }), E({ id: 5, type: 'derniere', date: '2026-03-15' })], '2026-11-23')).toBeNull();
  });
});

/** 🔴🔴 Arno (23/11/2026) — « il faut parler du mois suivant le mois de la tenue de l'AG qui le concerne et non pas du mois de la tenue de l'AG, car il y a un délai d'un mois. » */
describe('🔴🔴 le mois SUIVANT l’AGO : quand le solde sera restitué ou ajusté', () => {
  it('projetée : « vers [mois suivant] » ; officielle : « au plus tard le [un mois après] » ; décembre → janvier de l’année suivante ; fin de mois', () => {
    expect([unMoisApres('2027-11-25'), unMoisApres('2027-12-15'), unMoisApres('2028-01-31'), unMoisApres('2027-01-31'), unMoisApres('2028-03-15')])
      .toEqual(['2027-12-25', '2028-01-15', '2028-02-29', '2027-02-28', '2028-04-15']);
    expect(quandRestitution('2027-11-25', 'projetee')).toBe('vers décembre 2027');
    expect(quandRestitution('2027-12-10', 'projetee')).toBe('vers janvier 2028');
    expect(quandRestitution('2027-12-10', null)).toBe('vers janvier 2028');
    expect(quandRestitution('2028-03-15', 'officielle')).toBe('au plus tard le 15/04/2028');
    expect(quandRestitution('2027-12-20', 'officielle')).toBe('au plus tard le 20/01/2028');
  });
  it('les phrases d’Arno, mot pour mot (locataire), et la même logique pour le propriétaire', () => {
    expect(phraseDateAg('2027-11-25', 'projetee', null, 'locataire')).toBe('Pour votre logement, les comptes concernés seront approuvés lors de l’assemblée générale ordinaire attendue vers novembre 2027 (date approximative, estimée d’après les précédentes assemblées de la copropriété) ; le solde vous sera donc restitué ou ajusté vers décembre 2027.');
    expect(phraseDateAg('2028-03-15', 'officielle', null, 'locataire')).toBe('Pour votre logement, les comptes concernés seront approuvés lors de l’assemblée générale ordinaire prévue le 15/03/2028 ; le solde vous sera donc restitué ou ajusté au plus tard le 15/04/2028.');
    expect(phraseDateAg('2027-12-10', 'projetee', '2027-06-30', 'proprietaire')).toBe('Il s’agit de l’exercice clos le 30/06/2027, dont les comptes seront approuvés lors de l’assemblée générale ordinaire attendue vers décembre 2027 (date approximative, estimée d’après les précédentes assemblées de la copropriété) ; le solde lui sera donc restitué ou ajusté vers janvier 2028.');
    // la nouvelle phrase se retire et se remplace comme les autres
    const t = avecMentionAgLocataire(PARAGRAPHE_RETENUE_LOCATAIRE, '2027-11-25', 'projetee');
    expect(sansMentionAg(t)).toBe(PARAGRAPHE_RETENUE_LOCATAIRE);
    expect(sansMentionAg(avecMentionAgProprietaire('Une provision est conservée jusqu’à l’approbation des comptes de la copropriété, dans le mois qui suit l’approbation des comptes.', '2028-03-15', 'officielle'))).toBe('Une provision est conservée jusqu’à l’approbation des comptes de la copropriété, dans le mois qui suit l’approbation des comptes.');
  });
});
