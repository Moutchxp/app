import { describe, expect, it } from 'vitest';
import { planRelances, type EnvoiDuJournal, type UniteRelance } from './relancesSuivis';
import { REGLAGES_PAR_DEFAUT, type ReglagesSuivi } from './reglagesSuivis';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) LA CHAÎNE DE RELANCES — le délai compté depuis le mail PRÉCÉDENT réellement envoyé (automatique ou à la main), le maximum
 * (« relances épuisées, à traiter à la main »), l'ARRÊT DÉFINITIF à l'enregistrement du justificatif, l'arrêt à la sortie du locataire, jamais deux mails le
 * même jour, jamais sans adresse. PUR. ══
 */
const R: ReglagesSuivi = { ...REGLAGES_PAR_DEFAUT.entretiens, relancesActives: true,
  relances: REGLAGES_PAR_DEFAUT.entretiens.relances.map((x) => (x.modele === 'rappel' ? { ...x, delaiJours: 10, maxRelances: 2 } : x)) };
const ECH = { cle: '12:2027-01-15', date: '2027-01-15', periodiciteMois: 12 };
const unite = (o: Partial<UniteRelance> = {}): UniteRelance => ({ cle: '7-1', lotId: 7, lotCle: null, personne: '1', nom: '_TEST Durand', a: ['durand@exemple.test'],
  pour: 'locataire', logement: '7 rue _TEST', echeances: [ECH], mails: [{ le: '2026-12-01T09:05', modele: 'rappel', a: ['durand@exemple.test'] }], locataireId: 1, ...o });
const relance = (jour: string, rang: number): EnvoiDuJournal => ({ lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'relance', rang, jour, raison: null, modele: 'rappel' });

describe('🔴🔴 le délai depuis le mail précédent', () => {
  it('le premier mail du 01/12 : la relance part 10 jours après (le 11/12), pas avant', () => {
    expect(planRelances([unite()], '2026-12-10', R, []).relances).toEqual([]);
    const p = planRelances([unite()], '2026-12-11', R, []);
    expect(p.relances.map((x) => ({ rang: x.rang, modele: x.modele, origine: x.origine, dernier: x.dernier }))).toEqual([{ rang: 1, modele: 'rappel', origine: 'rappel', dernier: '2026-12-01' }]);
  });
  it('quel que soit le mode d’envoi : un mail écrit À LA MAIN le 08/12 repousse la relance au 18/12 (et redevient le mail d’origine)', () => {
    const u = unite({ mails: [{ le: '2026-12-01T09:05', modele: 'rappel', a: [] }, { le: '2026-12-08T15:30', modele: 'rappel', a: [] }] });
    expect(planRelances([u], '2026-12-17', R, []).relances).toEqual([]);
    expect(planRelances([u], '2026-12-18', R, []).relances[0].dernier).toBe('2026-12-08');
  });
  it('la relance n°2 part 10 jours après la relance n°1 (le dernier mail envoyé, automatique) ; reporté au jour ouvré suivant', () => {
    const u = unite({ mails: [{ le: '2026-12-01T09:05', modele: 'rappel', a: [] }, { le: '2026-12-11T09:10', modele: 'rappel', a: [] }] });
    const j = [relance('2026-12-11', 1)];
    expect(planRelances([u], '2026-12-18', R, j).relances).toEqual([]);
    // 11/12 + 10 = lundi 21/12
    expect(planRelances([u], '2026-12-21', R, j).relances.map((x) => x.rang)).toEqual([2]);
    // sans le report : 21/12 aussi (un lundi) ; un délai de 8 jours tombe le samedi 19 → lundi 21 avec la case, samedi 19 sans
    const huit = { ...R, relances: R.relances.map((x) => (x.modele === 'rappel' ? { ...x, delaiJours: 8 } : x)) };
    expect(planRelances([u], '2026-12-19', huit, j).relances).toEqual([]);
    expect(planRelances([u], '2026-12-19', { ...huit, reportJourOuvre: false }, j).relances.map((x) => x.rang)).toEqual([2]);
  });
  it('le réglage du modèle d’origine s’applique, et son modèle de relance ; un message libre n’a pas de relance', () => {
    const avecAutre = { ...R, relances: R.relances.map((x) => (x.modele === 'depasse' ? { ...x, delaiJours: 5, modeleRelance: 'depasse_2' } : x)) };
    const u = unite({ mails: [{ le: '2027-01-20T10:00', modele: 'depasse', a: [] }] });
    expect(planRelances([u], '2027-01-25', avecAutre, []).relances.map((x) => [x.origine, x.modele])).toEqual([['depasse', 'depasse_2']]);
    expect(planRelances([unite({ mails: [{ le: '2026-12-01T09:05', modele: null, a: [] }] })], '2027-01-01', R, []).relances).toEqual([]);
    // la version « (propriétaire) » suit le réglage de son modèle
    expect(planRelances([unite({ pour: 'proprietaire', personne: 'p3', mails: [{ le: '2026-12-01T09:05', modele: 'p_rappel', a: [] }] })], '2026-12-11', R, []).relances).toHaveLength(1);
  });
  it('aucun mail parti pour cette échéance : aucune relance (une relance suit toujours un mail)', () => {
    expect(planRelances([unite({ mails: [] })], '2027-03-01', R, []).relances).toEqual([]);
  });
});

describe('🔴🔴 le maximum, et les arrêts', () => {
  it('le maximum atteint (2) : plus de relance ; UNE ligne « relances épuisées, à traiter à la main », une seule fois', () => {
    const u = unite({ mails: [{ le: '2026-12-01T09:05', modele: 'rappel', a: [] }, { le: '2026-12-11T09:10', modele: 'rappel', a: [] }, { le: '2026-12-21T09:10', modele: 'rappel', a: [] }] });
    const j = [relance('2026-12-11', 1), relance('2026-12-21', 2)];
    const p = planRelances([u], '2027-01-04', R, j);
    expect(p.relances).toEqual([]);
    expect(p.arrets.map((x) => x.raison)).toEqual(['relances_epuisees']);
    const deja: EnvoiDuJournal = { lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'arret', rang: null, jour: '2027-01-04', raison: 'relances_epuisees', modele: 'rappel' };
    expect(planRelances([u], '2027-01-05', R, [...j, deja]).arrets).toEqual([]);
  });
  it('🔴 ARRÊT DÉFINITIF au justificatif enregistré (« Justificatif reçu » › « Enregistrer ») : plus rien pour cette échéance, même le mail d’avant', () => {
    const arret: EnvoiDuJournal = { lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'arret', rang: null, jour: '2026-12-09', raison: 'justificatif', modele: null };
    expect(planRelances([unite()], '2026-12-11', R, [arret]).relances).toEqual([]);
    expect(planRelances([unite()], '2027-02-01', R, [arret]).relances).toEqual([]);
    // une autre échéance de la même ligne, sans justificatif, garde sa chaîne
    const deux = unite({ echeances: [ECH, { cle: '13:2027-01-20', date: '2027-01-20', periodiciteMois: 12 }] });
    expect(planRelances([deux], '2026-12-11', R, [arret]).relances).toHaveLength(1);
  });
  it('🔴 le locataire sorti (ou le bien plus en gestion) : sa ligne n’est plus suivie — plus aucune relance', () => {
    expect(planRelances([], '2026-12-11', R, [relance('2026-12-01', 1)])).toEqual({ relances: [], arrets: [], ignores: [] });
    // l'échéance n'est plus ouverte (la ligne lue sans elle) : rien non plus
    expect(planRelances([unite({ echeances: [] })], '2026-12-11', R, []).relances).toEqual([]);
  });
  it('plus d’adresse e-mail : arrêt « adresse e-mail manquante », une seule fois ; aucun mail', () => {
    const p = planRelances([unite({ a: [] })], '2026-12-11', R, []);
    expect(p.relances).toEqual([]);
    expect(p.arrets.map((x) => x.raison)).toEqual(['adresse_manquante']);
  });
  it('jamais deux mails le même jour : un premier mail du jour l’emporte ; un mail déjà parti aujourd’hui aussi', () => {
    expect(planRelances([unite()], '2026-12-11', R, [], { exclus: new Set(['7:1']) }).relances).toEqual([]);
    const u = unite({ mails: [{ le: '2026-12-01T09:05', modele: 'rappel', a: [] }, { le: '2026-12-11T08:30', modele: 'appel_echange', a: [] }] });
    expect(planRelances([u], '2026-12-11', R, []).relances).toEqual([]);
  });
  it('le modèle de relance hors de la réserve de la ligne (une date dépassée) : ignoré, avec la raison — à la main', () => {
    const p = planRelances([unite()], '2026-12-11', R, [], { refusModele: () => 'relance « Rappel d’entretien » hors de la réserve de la ligne : à faire à la main' });
    expect(p.relances).toEqual([]);
    expect(p.ignores.map((x) => x.motif)).toEqual(['relance « Rappel d’entretien » hors de la réserve de la ligne : à faire à la main']);
  });
  it('les mails d’un cycle passé (avant l’occurrence précédente) ne comptent pas', () => {
    expect(planRelances([unite({ mails: [{ le: '2025-12-01T09:05', modele: 'rappel', a: [] }] })], '2026-12-11', R, []).relances).toEqual([]);
  });
});

describe('🔴🔴 (Arno, 03/12/2026, 543) un modèle AJOUTÉ : sa propre ligne, désactivée par défaut, les mêmes arrêts', () => {
  const ligneAjoutee = (actif: boolean) => ({ modele: 'perso_9', delaiJours: 10, maxRelances: 3, modeleRelance: 'perso_9', actif });
  const u = (o: Partial<UniteRelance> = {}) => unite({ mails: [{ le: '2026-12-01T09:05', modele: 'perso_9', a: [] }], ...o });
  it('désactivée (le défaut) : aucune relance après un mail envoyé avec lui', () => {
    expect(planRelances([u()], '2026-12-11', { ...R, relances: [...R.relances, ligneAjoutee(false)] }, []).relances).toEqual([]);
  });
  it('activée : la relance part après son délai, avec lui-même ; sous sa clé complète (« p_perso_9 » pour un propriétaire)', () => {
    expect(planRelances([u()], '2026-12-11', { ...R, relances: [...R.relances, ligneAjoutee(true)] }, []).relances.map((x) => [x.rang, x.modele])).toEqual([[1, 'perso_9']]);
    const p = { modele: 'p_perso_9', delaiJours: 10, maxRelances: 3, modeleRelance: 'p_perso_9', actif: true };
    expect(planRelances([unite({ pour: 'proprietaire', personne: 'p3', mails: [{ le: '2026-12-01T09:05', modele: 'p_perso_9', a: [] }] })], '2026-12-11', { ...R, relances: [...R.relances, p] }, []).relances).toHaveLength(1);
  });
  it('les mêmes arrêts : le justificatif enregistré, le maximum atteint (« relances épuisées »), le locataire sorti', () => {
    const r = { ...R, relances: [...R.relances, ligneAjoutee(true)] };
    const arret: EnvoiDuJournal = { lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'arret', rang: null, jour: '2026-12-09', raison: 'justificatif', modele: null };
    expect(planRelances([u()], '2026-12-11', r, [arret]).relances).toEqual([]);
    const trois = [1, 2, 3].map((k) => ({ ...relance(`2026-12-1${k}`, k), modele: 'perso_9' }));
    const mails = [{ le: '2026-12-01T09:05', modele: 'perso_9', a: [] }, ...trois.map((x) => ({ le: `${x.jour}T09:10`, modele: 'perso_9', a: [] }))];
    expect(planRelances([u({ mails })], '2027-01-10', r, trois).arrets.map((x) => x.raison)).toEqual(['relances_epuisees']);
    expect(planRelances([], '2026-12-11', r, [])).toEqual({ relances: [], arrets: [], ignores: [] });
  });
});

describe('🔴🔴 (Arno, 03/12/2026) le moteur respecte le maximum DE CHAQUE MODÈLE', () => {
  const avecMax = (max: number): ReglagesSuivi => ({ ...R, relances: R.relances.map((x) => (x.modele === 'rappel' ? { ...x, delaiJours: 10, maxRelances: max } : x)) });
  it('maximum 0 : aucune relance, jamais (et pas d’arrêt « épuisées » non plus)', () => {
    for (const jour of ['2026-12-11', '2026-12-31', '2027-01-10']) expect(planRelances([unite()], jour, avecMax(0), [])).toEqual({ relances: [], arrets: [], ignores: [] });
  });
  it('maximum 1 : une relance, puis plus aucune au-delà (« relances épuisées »)', () => {
    expect(planRelances([unite()], '2026-12-11', avecMax(1), []).relances.map((x) => x.rang)).toEqual([1]);
    const u = unite({ mails: [{ le: '2026-12-01T09:05', modele: 'rappel', a: [] }, { le: '2026-12-11T09:10', modele: 'rappel', a: [] }] });
    const p = planRelances([u], '2027-01-04', avecMax(1), [relance('2026-12-11', 1)]);
    expect(p.relances).toEqual([]);
    expect(p.arrets.map((x) => x.raison)).toEqual(['relances_epuisees']);
  });
  it('le maximum d’un modèle ne vaut que pour lui : « rappel » à 0, « depasse » garde le sien', () => {
    const r = avecMax(0);
    const u = unite({ mails: [{ le: '2027-01-20T10:00', modele: 'depasse', a: [] }] });
    expect(planRelances([u], '2027-02-04', r, []).relances.map((x) => x.origine)).toEqual(['depasse']);
  });
});

describe('🔴🔴 (Arno, 03/12/2026) une RÉPONSE envoyée à la main depuis un suivi : le « dernier mail envoyé », la chaîne continue', () => {
  it('le rappel du 01/12, une réponse libre (sans modèle) le 08/12 : la relance repart du 08/12 (le 18/12), avec le modèle du rappel', () => {
    const u = unite({ mails: [{ le: '2026-12-01T09:05', modele: 'rappel', a: [] }, { le: '2026-12-08T15:30', modele: null, a: [] }] });
    expect(planRelances([u], '2026-12-11', R, []).relances).toEqual([]);
    expect(planRelances([u], '2026-12-17', R, []).relances).toEqual([]);
    expect(planRelances([u], '2026-12-18', R, []).relances.map((x) => ({ rang: x.rang, origine: x.origine, modele: x.modele, dernier: x.dernier })))
      .toEqual([{ rang: 1, origine: 'rappel', modele: 'rappel', dernier: '2026-12-08' }]);
  });
  it('après une relance automatique, une réponse à la main repousse la suivante ; le maximum compte toujours les relances (pas la réponse)', () => {
    const u = unite({ mails: [{ le: '2026-12-01T09:05', modele: 'rappel', a: [] }, { le: '2026-12-11T09:10', modele: 'rappel', a: [] }, { le: '2026-12-15T11:00', modele: null, a: [] }] });
    const j = [relance('2026-12-11', 1)];
    expect(planRelances([u], '2026-12-21', R, j).relances).toEqual([]);
    // 15/12 + 10 = vendredi 25/12, Noël : reporté au jour ouvré suivant, lundi 28/12
    expect(planRelances([u], '2026-12-25', R, j).relances).toEqual([]);
    expect(planRelances([u], '2026-12-28', R, j).relances.map((x) => [x.rang, x.dernier])).toEqual([[2, '2026-12-15']]);
  });
  it('l’arrêt au justificatif enregistré est inchangé : plus rien, réponse ou pas', () => {
    const u = unite({ mails: [{ le: '2026-12-01T09:05', modele: 'rappel', a: [] }, { le: '2026-12-08T15:30', modele: null, a: [] }] });
    const arret: EnvoiDuJournal = { lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'arret', rang: null, jour: '2026-12-09', raison: 'justificatif', modele: null };
    expect(planRelances([u], '2026-12-18', R, [arret]).relances).toEqual([]);
  });
  it('seulement des messages libres : aucune relance (aucun réglage)', () => {
    expect(planRelances([unite({ mails: [{ le: '2026-12-08T15:30', modele: null, a: [] }] })], '2027-01-18', R, []).relances).toEqual([]);
  });
});

describe('🔴🔴 (Arno, 03/12/2026) les règles rendues claires : séries, date dépassée, mail manuel, plafond', () => {
  const A = ['durand@exemple.test'];
  const P = { ...R, plafondMails: 50, plafondJours: 60 };
  it('LE MAXIMUM EST PAR SÉRIE : chaque mail de départ a la sienne — la série « urgence » ne consomme pas celle d’avant, et inversement', () => {
    // série « rappel » épuisée (2 relances) avant la date, puis l'urgence envoyée à la main le 16/01 : sa propre série de 3 part
    const u = unite({ mails: [{ le: '2026-12-01T09:05', modele: 'rappel', a: A }, { le: '2026-12-11T09:10', modele: 'rappel', a: A }, { le: '2026-12-21T09:10', modele: 'rappel', a: A },
      { le: '2027-01-16T10:00', modele: 'depasse', a: A }] });
    const j = [relance('2026-12-11', 1), relance('2026-12-21', 2)];
    expect(planRelances([u], '2027-01-29', P, j).relances).toEqual([]); // 16/01 + 15 = 31/01, un dimanche → lundi 01/02
    const p = planRelances([u], '2027-02-01', P, j);
    expect(p.relances.map((x) => [x.rang, x.origine])).toEqual([[1, 'depasse']]);
  });
  it('ARRÊT au justificatif enregistré : la série urgence s’arrête aussi', () => {
    const u = unite({ mails: [{ le: '2027-01-16T10:00', modele: 'depasse', a: A }] });
    const arret: EnvoiDuJournal = { lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'arret', rang: null, jour: '2027-01-20', raison: 'justificatif', modele: null };
    expect(planRelances([u], '2027-02-01', P, [arret]).relances).toEqual([]);
  });
  it('LA DATE DÉPASSÉE ARRÊTE la série « avant la date » : la relance due le lendemain ne part pas (motif dit) ; la veille et le jour même, si', () => {
    const u = unite({ mails: [{ le: '2027-01-05T09:05', modele: 'rappel', a: A }] });
    expect(planRelances([u], '2027-01-15', P, []).relances).toHaveLength(1);
    const p = planRelances([u], '2027-01-16', P, []);
    expect(p.relances).toEqual([]);
    expect(p.ignores[0].motif).toMatch(/^date dépassée : la série « avant la date » s’arrête/);
  });
  it('UN MAIL MANUEL repousse la relance suivante SANS consommer ni remettre à zéro la série (même du même modèle)', () => {
    // série : rappel le 01/12, relance 1 le 11/12, renvoi À LA MAIN du même modèle le 15/12, puis message libre le 18/12
    const u = unite({ mails: [{ le: '2026-12-01T09:05', modele: 'rappel', a: A }, { le: '2026-12-11T09:10', modele: 'rappel', a: A },
      { le: '2026-12-15T14:00', modele: 'rappel', a: A }, { le: '2026-12-18T14:00', modele: null, a: A }] });
    const j = [relance('2026-12-11', 1)];
    expect(planRelances([u], '2026-12-25', P, j).relances).toEqual([]); // repoussée : 18/12 + 10 = 28/12
    const p = planRelances([u], '2026-12-28', P, j);
    expect(p.relances.map((x) => x.rang)).toEqual([2]); // la relance 2 (pas la 1 d'une série remise à zéro)
    // la relance 2 partie : la série (2 au maximum) est épuisée
    expect(planRelances([u], '2027-01-10', P, [...j, relance('2026-12-28', 2)]).arrets.map((x) => x.raison)).toEqual(['relances_epuisees']);
  });
  it('LE PLAFOND bloque l’envoi automatique : noté une fois (« relance non envoyée : plafond atteint »), puis seulement montré ; repart quand la fenêtre le permet', () => {
    const u = unite({ mails: [{ le: '2026-12-01T09:05', modele: 'rappel', a: A }, { le: '2026-12-03T09:05', modele: null, a: A }, { le: '2026-12-05T09:05', modele: null, a: A }] });
    const r3 = { ...R, plafondMails: 3, plafondJours: 60 };
    const p = planRelances([u], '2026-12-16', r3, []);
    expect(p.relances).toEqual([]);
    expect(p.arrets.map((x) => x.raison)).toEqual(['plafond']);
    const note: EnvoiDuJournal = { lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'arret', rang: null, jour: '2026-12-16', raison: 'plafond', modele: 'rappel' };
    const q = planRelances([u], '2026-12-17', r3, [note]);
    expect(q.arrets).toEqual([]);
    expect(q.ignores[0].motif).toBe('relance non envoyée : plafond atteint (3 mails en 60 jours pour ce destinataire)');
    // le premier mail (01/12) sort de la fenêtre de 60 jours le 30/01 ; mais la date (15/01) est passée : la série « avant » est arrêtée de toute façon
    const r10 = { ...R, plafondMails: 3, plafondJours: 10 };
    expect(planRelances([u], '2026-12-16', r10, [note]).relances).toHaveLength(1); // sur 10 jours : 05/12 seul → sous le plafond
  });
  it('N = 0 : aucune relance automatique après ce mail', () => {
    const r0 = { ...P, relances: P.relances.map((x) => (x.modele === 'rappel' ? { ...x, maxRelances: 0 } : x)) };
    expect(planRelances([unite()], '2026-12-20', r0, [])).toEqual({ relances: [], arrets: [], ignores: [] });
  });
});
