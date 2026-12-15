import { describe, expect, it } from 'vitest';
import {
  AUTEUR_AUTOMATIQUE, lignesHistoriqueComplements, valeurInformation,
  type DemandeLue, type JournalLu, type MailGarde, type ReponseLue,
} from './historiqueBien';

/**
 * 🔴🔴 Arno (14/12/2026) — « tous les mails envoyés via la fonction "Complément propriétaire" sont forcément rattachés à un bien, et l'ensemble des mails
 * envoyés et reçus depuis cette fonction doivent être stockés aussi dans l'historique mail du bien concerné. »
 * Le premier cas est la demande 301 de la recette telle que son journal l'a gardée (14/12/2026) : demande, copie, réponse partielle du propriétaire
 * (surface 19, « BLA BLA »), accusé, notification, puis « Redemander » de l'identifiant fiscal avec un texte. Rien n'est inventé : sans la 558, ni objet ni
 * texte ; le message n'est montré que là où il est certain.
 */
const ARNO = 'Arnaud Jorel';
const D301: DemandeLue = { id: 301, destinataire: 'proprietaire@exemple.test', proprietaire: 'Paul _TEST', creePar: 'a.jorel@sansvisavis.com',
  messagePerso: 'Il manque encore les informations listées ci-dessus : merci de les renseigner pour compléter le dossier de votre bien.' };
const J = (id: number, le: string, evenement: string, resultat: string | null, auteur: string | null, detail: Record<string, unknown> | null = null): JournalLu =>
  ({ id, demandeId: 301, le: `2026-12-14T${le}.000Z`, evenement, resultat, auteur, detail });
const JOURNAL_301: JournalLu[] = [
  J(2684, '10:02:27', 'creation', 'ok', ARNO, { max: 5, champs: ['surfaceM2', 'idFiscal'], rythme: 2, message: false, origine: 'fiche_bien' }),
  J(2685, '10:02:28', 'mail_proprietaire', 'envoye', ARNO, { a: ['a.jorel@sansvisavis.com'], redirige: true }),
  J(2686, '10:02:29', 'mail_copie', 'envoye', ARNO, { a: ['a.jorel@sansvisavis.com'] }),
  J(2690, '10:16:42', 'ouverture', 'ok', null),
  J(2691, '10:17:33', 'lecture_envoi', 'ok', null),
  J(2692, '10:17:33', 'envoi', 'ok', null),
  J(2693, '10:17:33', 'reponse', 'retour_partiel', 'Propriétaire (formulaire sécurisé)', { recus: ['surfaceM2'], proposes: [], manquants: ['idFiscal'], commentaire: true }),
  J(2694, '10:17:34', 'mail_accuse', 'envoye', null, { a: ['a.jorel@sansvisavis.com'] }),
  J(2695, '10:17:34', 'mail_notification', 'envoye', null, { a: ['a.jorel@sansvisavis.com'], sorte: 'partielle' }),
  J(2696, '10:17:48', 'reponse_ouverte', 'ok', ARNO, { reponses: 1 }),
  J(2697, '10:19:28', 'valider', 'ok', ARNO, { cles: ['surfaceM2'], tout: false, refus: [] }),
  J(2698, '10:19:48', 'continuer', 'ok', ARNO, { max: 5, champs: ['idFiscal'], rythme: 2, message: true }),
  J(2699, '10:19:48', 'relance', 'envoye', ARNO, { a: ['a.jorel@sansvisavis.com'], rang: 1, champs: ['idFiscal'], manuelle: true }),
];
// l'ordre réel (recette, 233) : reçue 11:17:33.294, reprise 11:17:33.361, événement « reponse » du journal 11:17:33.387 — toujours après la reprise
const REPONSE_301: ReponseLue = { id: 233, demandeId: 301, sorte: 'reponse', recuLe: '2026-12-14T10:17:32.800Z', valeurs: { surfaceM2: 19 }, commentaire: 'BLA BLA',
  traiteLe: '2026-12-14T10:17:32.900Z', traite: { recus: ['surfaceM2'], proposes: [], commentaire: true } };

describe('🔴 la demande 301 (recette) dans l’historique du bien, depuis ses seules traces', () => {
  const lignes = lignesHistoriqueComplements({ demandes: [D301], journal: JOURNAL_301, mails: [], reponses: [REPONSE_301] });

  it('six lignes, de la plus récente à la plus ancienne : redemande, notification, accusé, réponse, copie, demande', () => {
    expect(lignes.map((l) => `${l.sens}:${l.sorte}`)).toEqual(['envoye:redemande', 'envoye:notification', 'envoye:accuse', 'recu:reponse', 'envoye:copie', 'envoye:demande']);
    expect(lignes.every((l) => l.demandeId === 301)).toBe(true);
  });

  it('« Redemander » : la relance qui suit « continuer », avec l’information redemandée, le texte d’explication, l’auteur ; en recette, à qui elle a été remise', () => {
    const r = lignes[0]!;
    expect(r).toMatchObject({ titre: 'Redemande au propriétaire (« Redemander »)', de: 'Gestion', a: ['proprietaire@exemple.test'], remisA: ['a.jorel@sansvisavis.com'],
      par: ARNO, statut: 'envoye', quand: '2026-12-14T10:19:48.000Z', objet: null, texte: null });
    expect(r.informations).toEqual([{ libelle: 'Identifiant fiscal du bien' }]);
    // seuls la création et « continuer » écrivent le message ; « continuer » est le dernier : le message gardé est celui de CE mail
    expect(r.message).toBe(D301.messagePerso);
  });

  it('la réponse du propriétaire : reçue, ce qu’il a transmis, ce qui reste sans réponse, son commentaire', () => {
    const r = lignes.find((l) => l.sorte === 'reponse')!;
    expect(r).toMatchObject({ titre: 'Réponse du propriétaire (formulaire sécurisé) — retour partiel', de: 'Paul _TEST (formulaire sécurisé)', a: ['Gestion'],
      statut: 'recu', quand: REPONSE_301.recuLe, commentaire: 'BLA BLA', manquantes: ['Identifiant fiscal du bien'] });
    expect(r.informations).toEqual([{ libelle: 'Surface (m²)', valeur: '19' }]);
  });

  it('la demande et sa copie : les informations demandées, le destinataire prévu (le propriétaire ; la copie au collaborateur), sans message inventé', () => {
    const d = lignes.find((l) => l.sorte === 'demande')!;
    expect(d).toMatchObject({ titre: 'Demande de compléments au propriétaire', a: ['proprietaire@exemple.test'], remisA: ['a.jorel@sansvisavis.com'], par: ARNO, message: null });
    expect(d.informations.map((i) => i.libelle)).toEqual(['Surface (m²)', 'Identifiant fiscal du bien']);
    const c = lignes.find((l) => l.sorte === 'copie')!;
    // la copie est allée là où elle devait : rien à signaler
    expect(c).toMatchObject({ a: ['a.jorel@sansvisavis.com'], remisA: null, message: null });
  });

  it('l’accusé et la notification : envoi automatique ; la notification dit de quel retour il s’agit', () => {
    expect(lignes.find((l) => l.sorte === 'accuse')).toMatchObject({ titre: 'Accusé de réception au propriétaire', par: AUTEUR_AUTOMATIQUE, a: ['proprietaire@exemple.test'] });
    expect(lignes.find((l) => l.sorte === 'notification')).toMatchObject({ titre: 'Notification interne — retour partiel du propriétaire', par: AUTEUR_AUTOMATIQUE,
      a: ['a.jorel@sansvisavis.com'], cc: [] });
  });

  it('les traces de lecture et les gestes sans mail (ouverture, valider, continuer…) ne font pas de ligne', () => {
    expect(lignes.some((l) => /ouverture|valider|continuer/.test(l.cle))).toBe(false);
    expect(lignes).toHaveLength(6);
  });
});

describe('🔴 le message au propriétaire : montré seulement là où il est certain', () => {
  const d: DemandeLue = { ...D301, messagePerso: 'Merci de compléter.' };
  it('message écrit à la création et jamais remplacé : la demande, la copie et les relances le portent', () => {
    const journal = [J(1, '09:00:00', 'creation', 'ok', ARNO, { champs: ['idFiscal'], message: true }), J(2, '09:00:01', 'mail_proprietaire', 'envoye', ARNO, { a: ['p@x.test'] }),
      J(3, '09:00:02', 'mail_copie', 'envoye', ARNO, { a: ['a.jorel@sansvisavis.com'] }), J(4, '11:00:00', 'relance', 'envoye', 'Relances automatiques', { rang: 1, a: ['p@x.test'], champs: ['idFiscal'] })];
    const l = lignesHistoriqueComplements({ demandes: [d], journal, mails: [], reponses: [] });
    expect(l.map((x) => [x.sorte, x.message])).toEqual([['relance', 'Merci de compléter.'], ['copie', 'Merci de compléter.'], ['demande', 'Merci de compléter.']]);
    expect(l[0]).toMatchObject({ titre: 'Relance n° 1 au propriétaire', par: 'Relances automatiques' });
  });
  it('un « Redemander » est venu après : les mails d’avant n’ont plus de message certain (il a été remplacé), ceux d’après le portent', () => {
    const journal = [J(1, '09:00:00', 'creation', 'ok', ARNO, { champs: ['idFiscal'], message: true }), J(2, '09:00:01', 'mail_proprietaire', 'envoye', ARNO, { a: ['p@x.test'] }),
      J(3, '10:00:00', 'continuer', 'ok', ARNO, { champs: ['idFiscal'], message: true }), J(4, '10:00:00', 'relance', 'envoye', ARNO, { rang: 1, a: ['p@x.test'], champs: ['idFiscal'], manuelle: true }),
      J(5, '12:00:00', 'relance', 'envoye', 'Relances automatiques', { rang: 2, a: ['p@x.test'], champs: ['idFiscal'] })];
    const l = lignesHistoriqueComplements({ demandes: [d], journal, mails: [], reponses: [] });
    expect(l.map((x) => [x.sorte, x.message])).toEqual([['relance', 'Merci de compléter.'], ['redemande', 'Merci de compléter.'], ['demande', null]]);
  });
  it('« Relancer maintenant » n’est pas une redemande ; un geste écrit sans message (message: false) n’en montre aucun', () => {
    const journal = [J(1, '09:00:00', 'creation', 'ok', ARNO, { champs: ['idFiscal'], message: false }), J(2, '09:00:01', 'mail_proprietaire', 'envoye', ARNO, { a: ['p@x.test'] }),
      J(3, '10:00:00', 'relance', 'envoye', ARNO, { rang: 1, a: ['p@x.test'], champs: ['idFiscal'], manuelle: true })];
    const l = lignesHistoriqueComplements({ demandes: [{ ...d, messagePerso: null }], journal, mails: [], reponses: [] });
    expect(l[0]).toMatchObject({ sorte: 'relance', titre: 'Relance n° 1 au propriétaire (« Relancer maintenant »)', message: null });
  });
});

describe('🔴 un mail gardé (558) : son objet, son texte, son expéditeur et ses destinataires tels qu’ils sont partis', () => {
  const garde: MailGarde = { id: 41, demandeId: 301, sorte: 'redemande', expediteur: 'gestion@criterimmo.fr', destinataires: ['proprietaire@exemple.test'], copies: [],
    effectifs: ['a.jorel@sansvisavis.com'], redirige: true, simule: false, objet: 'Rappel — quelques informations à compléter', texte: 'Bonjour Monsieur,\n\nIl manque…',
    statut: 'envoye', erreur: null, envoyeLe: '2026-12-15T09:00:00.000Z', auteur: ARNO };
  it('le journal cite le mail : la ligne prend l’objet, le texte, « Gestion <adresse> » ; plus de message déduit (il est dans le texte)', () => {
    const journal = [J(10, '09:00:00', 'creation', 'ok', ARNO, { champs: ['idFiscal'], message: true }),
      { ...J(11, '09:00:00', 'relance', 'envoye', ARNO, { rang: 1, a: ['a.jorel@sansvisavis.com'], champs: ['idFiscal'], redemande: true, mail: 41 }), le: '2026-12-15T09:00:00.000Z' }];
    const [l] = lignesHistoriqueComplements({ demandes: [D301], journal, mails: [garde], reponses: [] });
    expect(l).toMatchObject({ cle: 'mail-11', sorte: 'redemande', de: 'Gestion <gestion@criterimmo.fr>', objet: garde.objet, texte: garde.texte,
      a: ['proprietaire@exemple.test'], remisA: ['a.jorel@sansvisavis.com'], message: null, statut: 'envoye' });
  });
  it('un mail gardé que le journal ne cite pas (journal en échec juste après l’envoi) : montré quand même', () => {
    const l = lignesHistoriqueComplements({ demandes: [D301], journal: [], mails: [garde], reponses: [] });
    expect(l).toEqual([expect.objectContaining({ cle: 'garde-41', sorte: 'redemande', objet: garde.objet, texte: garde.texte, remisA: ['a.jorel@sansvisavis.com'] })]);
  });
  it('un mail d’un AUTRE bien (sa demande n’est pas celle de ce bien) n’apparaît jamais', () => {
    expect(lignesHistoriqueComplements({ demandes: [], journal: JOURNAL_301, mails: [garde], reponses: [REPONSE_301] })).toEqual([]);
  });
});

describe('les issues : en échec, simulé, réponse en cours, refusée, arrêt des rappels', () => {
  it('une relance en échec dit « NON ENVOYÉ » et son motif ; un envoi simulé (recette sans adresse d’essai) le dit', () => {
    const journal = [J(1, '09:00:00', 'creation', 'ok', ARNO, { champs: ['idFiscal'], message: false }), J(2, '09:00:01', 'mail_proprietaire', 'envoye', ARNO, { a: [], redirige: false }),
      J(3, '11:00:00', 'relance', 'echec', 'Relances automatiques', { rang: 1, motif: 'quota Gmail dépassé' })];
    const l = lignesHistoriqueComplements({ demandes: [D301], journal, mails: [], reponses: [] });
    expect(l.map((x) => [x.sorte, x.statut, x.erreur])).toEqual([['relance', 'echec', 'quota Gmail dépassé'], ['demande', 'simule', null]]);
  });
  it('une réponse pas encore reprise : « en cours de traitement » ; refusée au contrôle : « non reprise » ; l’arrêt des rappels a sa ligne', () => {
    const reponses: ReponseLue[] = [
      { ...REPONSE_301, id: 1, traiteLe: null, traite: null, recuLe: '2026-12-14T08:00:00.000Z' },
      { ...REPONSE_301, id: 2, traite: { refus: 'commentaire' }, recuLe: '2026-12-14T09:00:00.000Z', traiteLe: '2026-12-14T09:00:01.000Z' },
      { ...REPONSE_301, id: 3, sorte: 'arret', valeurs: {}, commentaire: null, traite: { sorte: 'arret' }, recuLe: '2026-12-14T10:00:00.000Z', traiteLe: '2026-12-14T10:00:01.000Z' },
    ];
    const l = lignesHistoriqueComplements({ demandes: [D301], journal: [], mails: [], reponses });
    expect(l.map((x) => [x.cle, x.titre, x.statut])).toEqual([
      ['reponse-3', 'Arrêt des rappels demandé par le propriétaire (formulaire sécurisé)', 'recu'],
      ['reponse-2', 'Réponse du propriétaire (formulaire sécurisé) — non reprise (refusée au contrôle)', 'recu'],
      ['reponse-1', 'Réponse du propriétaire (formulaire sécurisé) — en cours de traitement', 'en_cours'],
    ]);
    expect(l[0]!.informations).toEqual([]);
  });
  it('deux réponses : chacune reçoit l’issue écrite par SA reprise (partielle, puis complète)', () => {
    const journal = [J(1, '09:00:00', 'creation', 'ok', ARNO, { champs: ['surfaceM2', 'idFiscal'], message: false }),
      J(2, '09:30:00', 'reponse', 'retour_partiel', 'Propriétaire (formulaire sécurisé)', { manquants: ['idFiscal'] }),
      J(3, '10:30:00', 'reponse', 'completee', 'Propriétaire (formulaire sécurisé)', { manquants: [] })];
    const reponses: ReponseLue[] = [
      { ...REPONSE_301, id: 7, recuLe: '2026-12-14T09:29:59.000Z', traiteLe: '2026-12-14T09:29:59.500Z' },
      { ...REPONSE_301, id: 8, valeurs: { idFiscal: '1234567890123' }, commentaire: null, recuLe: '2026-12-14T10:29:59.000Z', traiteLe: '2026-12-14T10:29:59.500Z' },
    ];
    const l = lignesHistoriqueComplements({ demandes: [D301], journal, mails: [], reponses });
    expect(l.map((x) => [x.cle, x.titre.split(' — ')[1], x.manquantes])).toEqual([['reponse-8', 'retour complet', []], ['reponse-7', 'retour partiel', ['Identifiant fiscal du bien']]]);
    expect(l[0]!.informations).toEqual([{ libelle: 'Identifiant fiscal du bien', valeur: '1234567890123' }]);
  });
});

describe('les valeurs transmises, lisibles et SANS ARRONDI', () => {
  it('oui / non, nombre à la française tel quel, date JJ/MM/AAAA, adresse, libellé d’une liste fermée', () => {
    expect(valeurInformation('copropriete', true)).toBe('Oui');
    expect(valeurInformation('surfaceM2', 45.123456)).toBe('45,123456');
    expect(valeurInformation('dpeDate', '2024-03-07')).toBe('07/03/2024');
    expect(valeurInformation('adresseResidence', { voie: '1 rue A', codePostal: '75001', commune: 'Paris' })).toBe('1 rue A, 75001 Paris');
    expect(valeurInformation('dpeClasse', 'C')).not.toBe('');
    expect(valeurInformation('etage', null)).toBe('');
  });
});

/* 🔴🔴 (Arno, 15/12/2026) le bouton « Envoyer le décompte aux destinataires » de l'historique du bien : la marque sur la ligne de la réponse */
describe('🔴🔴 (Arno, 15/12/2026) la réponse dont le décompte n’est pas encore parvenu à un destinataire réglé', () => {
  it('marquée sur sa ligne seulement ; les autres réponses, non', async () => {
    const { lignesHistoriqueComplements } = await import('./historiqueBien');
    const demandes = [{ id: 7, destinataire: 'p@exemple.test', proprietaire: '_TEST', creePar: null, messagePerso: null }];
    const reponse = (id: number) => ({ id, demandeId: 7, sorte: 'reponse' as const, recuLe: `2026-12-15T0${id - 90}:00:00.000Z`, valeurs: {}, commentaire: null,
      traiteLe: '2026-12-15T10:00:00.000Z', traite: {}, pieces: [] });
    const l = lignesHistoriqueComplements({ demandes, journal: [], mails: [], reponses: [reponse(91), reponse(92)], decomptesAEnvoyer: new Set([92]) });
    expect(l.filter((x) => x.sorte === 'reponse').map((x) => [x.cle, x.decompteAEnvoyer ?? false])).toEqual([['reponse-92', true], ['reponse-91', false]]);
  });
});
