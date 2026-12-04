import { describe, expect, it } from 'vitest';
import { planRelances, type EnvoiDuJournal, type UniteRelance } from './relancesSuivis';
import { reglagesParDefaut, type ReglagesSuivi } from './reglagesSuivis';
import type { ChaineRelance } from './chainesRelances';

/**
 * ══ 🔴🔴 LA CHAÎNE D'ESCALADE DES RELANCES (Arno, 04/12/2026 — remplace les « séries par modèle » du 03/12) : chaque mail prérempli part UNE fois, seule la
 * dernière étape se répète (N fois ou sans limite) ; la date passée saute les étapes « avant » ; un mail à la main repousse l'étape suivante, et une étape
 * envoyée à la main est faite ; le justificatif arrête tout, le cycle suivant repart ; le plafond retient. PUR. ══
 */
const CH: ChaineRelance = { pour: 'locataire', renvoiJours: 15, etapes: [
  { modele: 'rappel', delaiJours: 45, envois: 1, categorie: 'alerte' }, { modele: 'relance', delaiJours: 10, envois: 1, categorie: 'alerte' },
  // 🔴 (04/12/2026) le 1er mail après la date : « 1 jour APRÈS LA DATE » (l'ancrage)
  { modele: 'depasse', delaiJours: 1, envois: 3, categorie: 'depasse' }] };
const R: ReglagesSuivi = { ...reglagesParDefaut('entretiens'), relancesActives: true, reportJourOuvre: false, chaines: [CH, { ...CH, pour: 'proprietaire' }] };
const ECH = { cle: '12:2027-01-15', date: '2027-01-15', periodiciteMois: 12 };
const A = ['durand@exemple.test'];
const m = (jour: string, modele: string | null) => ({ le: `${jour}T09:05`, modele, a: A });
const unite = (o: Partial<UniteRelance> = {}): UniteRelance => ({ cle: '7-1', lotId: 7, lotCle: null, personne: '1', nom: '_TEST Durand', a: A,
  pour: 'locataire', logement: '7 rue _TEST', echeances: [ECH], mails: [m('2026-12-01', 'rappel')], locataireId: 1, ...o });
const relance = (jour: string, rang: number, modele = 'relance'): EnvoiDuJournal => ({ lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'relance', rang, jour, raison: null, modele });
const justificatif = (jour: string): EnvoiDuJournal => ({ lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'arret', rang: null, jour, raison: 'justificatif', modele: null });
const resume = (p: ReturnType<typeof planRelances>) => p.relances.map((x) => `${x.modele} e${x.etape}/${x.envoi}`);

describe('🔴🔴 chaque étape intermédiaire part UNE fois ; la dernière se répète', () => {
  it('le premier mail du 01/12 : l’étape ② part 10 jours après (le 11/12), pas avant', () => {
    expect(planRelances([unite()], '2026-12-10', R, []).relances).toEqual([]);
    expect(resume(planRelances([unite()], '2026-12-11', R, []))).toEqual(['relance e2/1']);
  });
  it('l’étape ② envoyée : elle ne repart JAMAIS ; l’urgence (après la date) attend le lendemain de la date', () => {
    const u = unite({ mails: [m('2026-12-01', 'rappel'), m('2026-12-11', 'relance')] });
    const j = [relance('2026-12-11', 1)];
    expect(planRelances([u], '2026-12-21', R, j).relances).toEqual([]);
    expect(planRelances([u], '2027-01-15', R, j).relances).toEqual([]);
    expect(resume(planRelances([u], '2027-01-16', R, j))).toEqual(['depasse e3/1']);
  });
  it('la dernière étape : renvoyée tous les 15 jours, 3 envois en tout, puis « relances épuisées » (une fois)', () => {
    const base = [m('2026-12-01', 'rappel'), m('2026-12-11', 'relance'), m('2027-01-16', 'depasse')];
    const j = [relance('2026-12-11', 1), relance('2027-01-16', 2, 'depasse')];
    expect(planRelances([unite({ mails: base })], '2027-01-30', R, j).relances).toEqual([]);
    expect(resume(planRelances([unite({ mails: base })], '2027-01-31', R, j))).toEqual(['depasse e3/2']);
    const trois = [...base, m('2027-01-31', 'depasse'), m('2027-02-15', 'depasse')];
    const j3 = [...j, relance('2027-01-31', 3, 'depasse'), relance('2027-02-15', 4, 'depasse')];
    const p = planRelances([unite({ mails: trois })], '2027-03-10', R, j3);
    expect(p.relances).toEqual([]);
    expect(p.arrets.map((x) => x.raison)).toEqual(['relances_epuisees']);
    const deja: EnvoiDuJournal = { lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'arret', rang: null, jour: '2027-03-10', raison: 'relances_epuisees', modele: 'depasse' };
    expect(planRelances([unite({ mails: trois })], '2027-03-11', R, [...j3, deja]).arrets).toEqual([]);
  });
  it('« sans limite » : la dernière étape repart encore après 6 envois ; elle s’arrête au justificatif, ou au plafond', () => {
    const sl: ReglagesSuivi = { ...R, chaines: [{ ...CH, etapes: CH.etapes.map((e, k) => (k === 2 ? { ...e, envois: null } : e)) }] };
    const six = [m('2026-12-01', 'rappel'), m('2026-12-11', 'relance'), ...['2027-01-16', '2027-01-31', '2027-02-15', '2027-03-02', '2027-03-17', '2027-04-01'].map((d) => m(d, 'depasse'))];
    expect(resume(planRelances([unite({ mails: six })], '2027-04-16', { ...sl, plafondMails: 50, plafondJours: 60 }, []))).toEqual(['depasse e3/7']);
    expect(planRelances([unite({ mails: six })], '2027-04-16', sl, [justificatif('2027-04-10')]).relances).toEqual([]);
    const p = planRelances([unite({ mails: six })], '2027-04-16', { ...sl, plafondMails: 3, plafondJours: 60 }, []);
    expect(p.relances).toEqual([]);
    expect(p.arrets.map((x) => x.raison)).toEqual(['plafond']);
  });
  it('une étape intermédiaire à 2 envois : renvoyée une fois, à son délai, puis l’étape suivante', () => {
    const r2: ReglagesSuivi = { ...R, chaines: [{ ...CH, etapes: CH.etapes.map((e, k) => (k === 1 ? { ...e, envois: 2 } : e)) }] };
    const u = unite({ mails: [m('2026-12-01', 'rappel'), m('2026-12-11', 'relance')] });
    expect(resume(planRelances([u], '2026-12-21', r2, [relance('2026-12-11', 1)]))).toEqual(['relance e2/2']);
  });
});

describe('🔴🔴 la date dépassée en cours de chaîne : les étapes « avant » sont sautées', () => {
  it('l’étape ② due APRÈS la date ne part pas : la chaîne passe à l’urgence, ancrée sur la date (1 jour après) ; aucun mail « avant » après la date', () => {
    const u = unite({ mails: [m('2027-01-10', 'rappel')] }); // ② due le 20/01, après la date (15/01)
    expect(planRelances([u], '2027-01-15', R, []).relances).toEqual([]);
    const p = planRelances([u], '2027-01-16', R, []);
    expect(resume(p)).toEqual(['depasse e3/1']);
    for (let d = 16; d <= 31; d += 1) {
      const x = planRelances([u], `2027-01-${String(d).padStart(2, '0')}`, R, []);
      expect(x.relances.every((y) => y.modele !== 'relance' && y.modele !== 'rappel')).toBe(true);
    }
  });
  // 🔴🔴 (Arno, 04/12/2026) « un mail « avant » doit partir AU PLUS TARD la veille de la date anniversaire » (remplace « le jour même, l’étape « avant » part
  //    encore ») : le jour même, elle est sautée — la chaîne passe aux mails « après »
  it('le jour même de la date, l’étape « avant » NE part PLUS (au plus tard la veille) : la chaîne passe aux mails « après »', () => {
    expect(planRelances([unite({ mails: [m('2027-01-05', 'rappel')] })], '2027-01-15', R, []).relances).toEqual([]);
    expect(resume(planRelances([unite({ mails: [m('2027-01-05', 'rappel')] })], '2027-01-14', R, []))).toEqual([]); // dû le 15 seulement
    expect(planRelances([unite({ mails: [m('2027-01-05', 'rappel')] })], '2027-01-16', R, []).relances.map((x) => x.modele)).toEqual(['depasse']);
  });
  it('aucune étape « après » dans la chaîne : la date passée, la chaîne est finie', () => {
    const av: ReglagesSuivi = { ...R, chaines: [{ ...CH, etapes: CH.etapes.slice(0, 2) }] };
    const p = planRelances([unite({ mails: [m('2027-01-10', 'rappel')] })], '2027-01-25', av, []);
    expect(p.relances).toEqual([]);
    expect(p.arrets.map((x) => x.raison)).toEqual(['relances_epuisees']);
  });
});

describe('🔴🔴 un mail envoyé à la main', () => {
  it('un message libre le 08/12 repousse l’étape suivante au 18/12 (son délai repart de ce mail)', () => {
    const u = unite({ mails: [m('2026-12-01', 'rappel'), m('2026-12-08', null)] });
    expect(planRelances([u], '2026-12-11', R, []).relances).toEqual([]);
    expect(resume(planRelances([u], '2026-12-18', R, []))).toEqual(['relance e2/1']);
  });
  it('envoyé avec le modèle d’une étape FUTURE : cette étape est faite (pas de doublon automatique)', () => {
    const u = unite({ mails: [m('2026-12-01', 'rappel'), m('2026-12-05', 'relance')] });
    expect(planRelances([u], '2026-12-15', R, []).relances).toEqual([]); // ② déjà faite à la main : pas renvoyée
    expect(resume(planRelances([u], '2027-01-16', R, []))).toEqual(['depasse e3/1']);
    // l'urgence envoyée à la main après la date : son renvoi suit, 15 jours plus tard
    const v = unite({ mails: [m('2026-12-01', 'rappel'), m('2027-01-17', 'depasse')] });
    expect(planRelances([v], '2027-01-31', R, []).relances).toEqual([]);
    expect(resume(planRelances([v], '2027-02-01', R, []))).toEqual(['depasse e3/2']);
  });
  it('seulement des messages libres : la chaîne n’a pas commencé — aucune relance', () => {
    expect(planRelances([unite({ mails: [m('2026-12-01', null)] })], '2026-12-30', R, []).relances).toEqual([]);
  });
});

describe('🔴🔴 le justificatif, le cycle suivant, le plafond, les arrêts', () => {
  it('justificatif enregistré : plus rien pour cette échéance ; une autre échéance de la ligne garde sa chaîne', () => {
    expect(planRelances([unite()], '2026-12-11', R, [justificatif('2026-12-09')]).relances).toEqual([]);
    expect(planRelances([unite()], '2027-02-01', R, [justificatif('2026-12-09')]).relances).toEqual([]);
    const deux = unite({ echeances: [ECH, { cle: '13:2027-01-20', date: '2027-01-20', periodiciteMois: 12 }] });
    expect(planRelances([deux], '2026-12-11', R, [justificatif('2026-12-09')]).relances).toHaveLength(1);
  });
  it('le cycle suivant (justificatif enregistré, échéance de l’année d’après) : la chaîne repart de zéro', () => {
    const suivante = { cle: '12:2028-01-15', date: '2028-01-15', periodiciteMois: 12 };
    const u = unite({ echeances: [suivante], mails: [m('2026-12-01', 'rappel'), m('2026-12-11', 'relance'), m('2027-01-16', 'depasse'), m('2027-12-01', 'rappel')] });
    expect(resume(planRelances([u], '2027-12-11', R, [relance('2026-12-11', 1), relance('2027-01-16', 2, 'depasse'), justificatif('2027-02-01')]))).toEqual(['relance e2/1']);
  });
  it('le plafond retient un envoi : noté une fois (« relance non envoyée : plafond atteint »), puis seulement montré', () => {
    const u = unite({ mails: [m('2026-12-01', 'rappel'), m('2026-12-03', null), m('2026-12-05', null)] });
    const r3 = { ...R, plafondMails: 3, plafondJours: 60 };
    const p = planRelances([u], '2026-12-16', r3, []);
    expect(p.relances).toEqual([]);
    expect(p.arrets.map((x) => x.raison)).toEqual(['plafond']);
    const note: EnvoiDuJournal = { lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'arret', rang: null, jour: '2026-12-16', raison: 'plafond', modele: 'relance' };
    const q = planRelances([u], '2026-12-17', r3, [note]);
    expect(q.arrets).toEqual([]);
    expect(q.ignores[0].motif).toBe('relance non envoyée : plafond atteint (3 mails en 60 jours pour ce destinataire)');
    expect(resume(planRelances([u], '2026-12-16', { ...R, plafondMails: 3, plafondJours: 10 }, [note]))).toEqual(['relance e2/1']); // sur 10 jours : sous le plafond
  });
  it('le locataire sorti (sa ligne n’est plus suivie) ; l’adresse manquante (une fois) ; jamais deux mails le même jour ; la réserve de la ligne', () => {
    expect(planRelances([], '2026-12-11', R, [])).toEqual({ relances: [], arrets: [], ignores: [] });
    expect(planRelances([unite({ echeances: [] })], '2026-12-11', R, []).relances).toEqual([]);
    expect(planRelances([unite({ a: [] })], '2026-12-11', R, []).arrets.map((x) => x.raison)).toEqual(['adresse_manquante']);
    expect(planRelances([unite()], '2026-12-11', R, [], { exclus: new Set(['7:1']) }).relances).toEqual([]);
    expect(planRelances([unite({ mails: [m('2026-12-01', 'rappel'), { le: '2026-12-11T08:30', modele: 'appel_echange', a: A }] })], '2026-12-11', R, []).relances).toEqual([]);
    const p = planRelances([unite()], '2026-12-11', R, [], { refusModele: () => 'hors de la réserve : à faire à la main' });
    expect(p.ignores.map((x) => x.motif)).toEqual(['hors de la réserve : à faire à la main']);
  });
  it('le propriétaire : sa chaîne, avec ses mails « p_… » reconnus comme les étapes', () => {
    const u = unite({ pour: 'proprietaire', personne: 'p3', mails: [m('2026-12-01', 'p_rappel'), m('2026-12-11', 'p_relance')] });
    expect(planRelances([u], '2026-12-21', R, []).relances).toEqual([]);
    expect(resume(planRelances([u], '2027-01-16', R, []))).toEqual(['depasse e3/1']);
  });
});

describe('🔴🔴 la chaîne de départ : un seul mail par modèle', () => {
  it('🔴🔴 (04/12/2026) Entretiens : ① Rappel d’entretien → ② Relance — entretien à prévoir → mur → ③ urgence (1 j) → ④ 2e relance (15 j) → ⑤ Relance n°… (15 j, 3 envois) ; chaque modèle une fois', () => {
    for (const c of ['entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'] as const) {
      for (const ch of reglagesParDefaut(c).chaines) {
        const mods = ch.etapes.map((e) => e.modele);
        expect(new Set(mods).size).toBe(mods.length);
        expect(ch.etapes.slice(0, -1).every((e) => e.envois === 1)).toBe(true);
        expect([ch.etapes.at(-1)!.envois, ch.renvoiJours]).toEqual([3, 15]);
      }
    }
    expect(reglagesParDefaut('entretiens').chaines.map((ch) => [ch.pour, ch.etapes.map((e) => `${e.modele}:${e.delaiJours}`).join(' ')]))
      .toEqual([['commun', 'rappel:45 relance:15 depasse:1 depasse_2:15 depasse_n:15']]);
    // 🔴🔴 (04/12/2026) un sujet = un seul destinataire : UNE suite, chaque mail avec sa version « propriétaire » (la même base)
    expect(reglagesParDefaut('entretiens').chaines[0].etapes.map((e) => e.modeleProprietaire)).toEqual(['rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n']);
    // 🔴 (04/12/2026) rangée dans les catégories de la frise : « Alerte / À faire », puis « Entretien dépassé »
    expect(reglagesParDefaut('entretiens').chaines[0].etapes.map((e) => e.categorie)).toEqual(['alerte', 'alerte', 'depasse', 'depasse', 'depasse']);
    expect(reglagesParDefaut('taxe_fonciere').chaines.map((ch) => ch.etapes.map((e) => e.modele))).toEqual([['demande', 'rappel', 'depasse']]);
  });
});

describe('🔴🔴 (Arno, 04/12/2026) l’ancrage du 1er mail après la date : X jours APRÈS LA DATE', () => {
  it('l’urgence réglée à 10 jours après la date part le 25/01, quel que soit le jour du dernier mail avant la date ; un mail à la main après la date la repousse', () => {
    const r10: ReglagesSuivi = { ...R, chaines: [{ ...CH, etapes: CH.etapes.map((e, k) => (k === 2 ? { ...e, delaiJours: 10 } : e)) }] };
    const u = unite({ mails: [m('2026-12-01', 'rappel'), m('2026-12-11', 'relance')] });
    expect(planRelances([u], '2027-01-24', r10, []).relances).toEqual([]);
    expect(resume(planRelances([u], '2027-01-25', r10, []))).toEqual(['depasse e3/1']);
    const v = unite({ mails: [m('2026-12-01', 'rappel'), m('2026-12-11', 'relance'), m('2027-01-20', null)] });
    expect(planRelances([v], '2027-01-25', r10, []).relances).toEqual([]);
    expect(resume(planRelances([v], '2027-01-30', r10, []))).toEqual(['depasse e3/1']);
  });
});
