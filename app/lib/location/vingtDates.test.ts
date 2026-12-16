import { describe, expect, it } from 'vitest';
import { datesAgoDuCadre, exerciceEnLignes, exerciceEtAgo, jourMoisFr, lireJourMois, modeEcritureAgo, phraseModificationCopro, verifierDateAgo } from './vingtDates';
import { categorieVingt, suiviVingtPourcent } from './vingtPourcent';
import type { ArreteComptes } from './arreteComptes';
import { prochaineAgoLaPlusProche, resumeAgCopropriete, type EntreeAg } from './agCopropriete';

/**
 * 🔴🔴 Arno (16/12/2026, 15h48) — les trois dates de la copropriété dans le cadre d'une ligne du 20 % ; la dernière et la prochaine AGO DÉDUITES de
 * l'historique : « dès que la date de la prochaine AGO saisie est dépassée par la date du jour, cette date passe immédiatement en statut "dernière AGO",
 * et la date qui avait avant le statut "dernière AGO" passe dans l'historique des AGO. »
 */
describe('dernière et prochaine AGO, déduites de l’historique — 🔴🔴 (17h18, réponse 4) par LA règle de la fiche copropriété', () => {
  let n = 0;
  /** une AGO de l'historique : saisie depuis le cadre (« fiche copropriété »), officielle ; `saisie` = l'ordre de saisie */
  const E = (type: 'derniere' | 'prochaine', date: string, o: Partial<EntreeAg> = {}): EntreeAg => ({ id: ++n, type, statut: 'officielle', date, confirmation: false,
    origine: 'fiche_copropriete', saisieLe: `2026-01-01T10:00:${String(n % 60).padStart(2, '0')}.000Z`, saisiePar: '_TEST', sortieId: null, aRattacher: false, nature: 'ago', ...o });
  // trois AGO tenues (saisies comme « dernière »), la prochaine annoncée (saisie comme « prochaine »)
  const HISTO = [E('derniere', '2024-05-14'), E('derniere', '2025-05-13'), E('derniere', '2026-05-12'), E('prochaine', '2027-05-11')];
  it('dernière = la plus récente AGO tenue ; prochaine = la plus proche AGO officielle à venir', () => {
    expect(datesAgoDuCadre(HISTO, '2026-12-16')).toEqual({ derniere: '2026-05-12', prochaine: '2027-05-11' });
  });
  it('🔴 « dès que la date […] est DÉPASSÉE par la date du jour » : le jour même, l’AGO est encore la prochaine ; le LENDEMAIN, elle devient la dernière (sans traitement de nuit) ; l’ancienne dernière reste dans l’historique', () => {
    expect(datesAgoDuCadre(HISTO, '2027-05-10')).toEqual({ derniere: '2026-05-12', prochaine: '2027-05-11' });
    // CE QU'IL Y AVAIT (15h48) : le jour même, elle était déjà la dernière (la fiche copropriété : le lendemain) — une seule règle désormais
    expect(datesAgoDuCadre(HISTO, '2027-05-11')).toEqual({ derniere: '2026-05-12', prochaine: '2027-05-11' });
    expect(datesAgoDuCadre(HISTO, '2027-05-12')).toEqual({ derniere: '2027-05-11', prochaine: null });
    expect(resumeAgCopropriete(HISTO, '2027-05-12').historique.map((e) => e.date)).toContain('2026-05-12'); // rien n'est effacé
  });
  it('🔴 deux AGO à venir saisies DANS LE DÉSORDRE : la plus PROCHE, quel que soit l’ordre de saisie ; doublons sans effet ; une AGE ou une date projetée n’y entrent jamais ; rien : null', () => {
    const proche = '2027-05-11'; const loin = '2028-05-16';
    for (const h of [[E('prochaine', proche), E('prochaine', loin)], [E('prochaine', loin), E('prochaine', proche)], [E('prochaine', proche), E('prochaine', loin), E('prochaine', proche)]]) {
      expect(datesAgoDuCadre(h, '2026-12-16').prochaine).toBe(proche);
    }
    expect(datesAgoDuCadre([E('prochaine', '2027-02-01', { nature: 'age' }), E('prochaine', '2027-03-01', { statut: 'projetee' }), E('prochaine', loin)], '2026-12-16').prochaine).toBe(loin);
    expect(datesAgoDuCadre([], '2026-12-16')).toEqual({ derniere: null, prochaine: null });
  });
  it('🔴 la même date que la fiche copropriété et la fiche du bien : une seule fonction, `prochaineAgoLaPlusProche`', () => {
    const h = [E('derniere', '2026-05-12'), E('prochaine', '2027-05-11'), E('prochaine', '2028-05-16')];
    expect([datesAgoDuCadre(h, '2026-12-16').prochaine, resumeAgCopropriete(h, '2026-12-16').prochaine?.date, prochaineAgoLaPlusProche(h, '2026-12-16')?.date])
      .toEqual(['2027-05-11', '2027-05-11', '2027-05-11']);
  });
});

describe('les saisies', () => {
  it('la clôture « jj/mm » : 31/12, 30.06, 1-7 ; illisible : null ; l’affichage « 31/12 »', () => {
    expect(lireJourMois('31/12')).toEqual({ jour: 31, mois: 12 });
    expect(lireJourMois(' 30.06 ')).toEqual({ jour: 30, mois: 6 });
    expect(lireJourMois('1-7')).toEqual({ jour: 1, mois: 7 });
    for (const x of ['', '31/13', '0/5', '32/01', '3112', '31/12/2026', null, 12]) expect(lireJourMois(x)).toBeNull();
    expect(jourMoisFr({ jour: 1, mois: 7 })).toBe('01/07');
    expect(jourMoisFr(null)).toBe('');
  });
  it('la dernière AGO est tenue (≤ aujourd’hui) ; la prochaine est à venir (> aujourd’hui) ; sinon on dit où la saisir', () => {
    expect(verifierDateAgo('derniere', '2026-05-12', '2026-12-16')).toEqual({ ok: true, date: '2026-05-12' });
    expect(verifierDateAgo('derniere', '2026-12-16', '2026-12-16')).toEqual({ ok: true, date: '2026-12-16' });
    expect(verifierDateAgo('derniere', '2027-05-11', '2026-12-16')).toEqual({ ok: false, motif: 'Le 11/05/2027 n’est pas encore passé : une AGO à venir se saisit en « Prochaine AGO ».' });
    expect(verifierDateAgo('prochaine', '2027-05-11', '2026-12-16')).toEqual({ ok: true, date: '2027-05-11' });
    expect(verifierDateAgo('prochaine', '2026-12-16', '2026-12-16')).toEqual({ ok: false, motif: 'Le 16/12/2026 est passé (ou aujourd’hui) : une AGO tenue se saisit en « Dernière AGO ».' });
    expect(verifierDateAgo('prochaine', '2027-02-30', '2026-12-16').ok).toBe(false);
    expect(verifierDateAgo('derniere', '', '2026-12-16').ok).toBe(false);
    expect(verifierDateAgo('derniere', '1890-01-01', '2026-12-16').ok).toBe(false);
  });
});

describe('🔴 point 4 — la phrase de la fenêtre', () => {
  it('« la modifier ici la modifie aussi pour ses N biens gérés » ; un seul : « son bien géré » ; non lu : « tous ses biens gérés »', () => {
    expect(phraseModificationCopro('Résidence Les Acacias', 4)).toBe('Cette date est celle de la copropriété « Résidence Les Acacias » : la modifier ici la modifie aussi pour ses 4 biens gérés.');
    expect(phraseModificationCopro('Copro A', 1)).toBe('Cette date est celle de la copropriété « Copro A » : la modifier ici la modifie aussi pour son bien géré.');
    expect(phraseModificationCopro('Copro A', null)).toBe('Cette date est celle de la copropriété « Copro A » : la modifier ici la modifie aussi pour tous ses biens gérés.');
    expect(phraseModificationCopro('Copro A', 0)).toBe('Cette date est celle de la copropriété « Copro A » : la modifier ici la modifie aussi pour tous ses biens gérés.');
  });
});

describe('ajouter ou corriger (« jamais d’effacement »)', () => {
  it('rien d’enregistré : ajout ; la même date : rien ; une prochaine déjà connue : correction (elle a été déplacée)', () => {
    expect(modeEcritureAgo('prochaine', '2027-05-11', null)).toBe('ajout');
    expect(modeEcritureAgo('prochaine', '2027-05-11', '2027-05-11')).toBe('identique');
    expect(modeEcritureAgo('prochaine', '2027-05-18', '2027-05-11')).toBe('correction');
    expect(modeEcritureAgo('prochaine', '2028-05-01', '2027-05-11')).toBe('correction');
  });
  it('la dernière : d’une année postérieure, une AGO de plus (ajout, l’ancienne reste) ; de la même année ou antérieure, correction', () => {
    expect(modeEcritureAgo('derniere', '2026-05-12', null)).toBe('ajout');
    expect(modeEcritureAgo('derniere', '2026-05-12', '2025-05-13')).toBe('ajout');
    expect(modeEcritureAgo('derniere', '2026-05-19', '2026-05-12')).toBe('correction');
    expect(modeEcritureAgo('derniere', '2024-05-14', '2026-05-12')).toBe('correction');
  });
});

/**
 * 🔴🔴 Arno (16/12/2026, 15h48) — POINT 3, EXERCICE CONCERNÉ : « un locataire qui quitte l'appartement le 10 décembre avec des comptes de copropriété clos au
 * 31 décembre se verra restituer ses 20 % à la prochaine AGO ; si ce même locataire quitte le 10 janvier pour la même date de clôture, l'AGO qui comptera ne
 * sera pas la prochaine mais celle d'après. » E = la première clôture ≥ la sortie ; AGO concernée = la première AGO après E — celle qui range la ligne.
 */
describe('point 3 — l’exercice concerné et l’AGO qui compte pour la restitution', () => {
  const DEC: ArreteComptes = { jour: 31, mois: 12 };
  const HISTO = ['2025-05-13', '2026-05-12', '2027-05-11']; // la prochaine AGO : 11/05/2027
  const suivi = (dateSortie: string, aujourdhui: string, o: { arrete?: ArreteComptes | null; officielles?: string[] } = {}) => suiviVingtPourcent({
    dateSortie, valideLe: dateSortie, arrete: o.arrete === undefined ? DEC : o.arrete, officielles: o.officielles ?? HISTO, aujourdhui });
  const ligne = (s: ReturnType<typeof suiviVingtPourcent>) => ({ suivi: s, arrete: DEC, copropriete: { id: 10, libelle: 'Copro', aRattacher: false } });

  it('🔴 Arno : sortie le 10/12 (clôture 31/12) → la PROCHAINE AGO ; sortie le 10/01 → celle D’APRÈS (estimée tant qu’elle n’est pas connue)', () => {
    const s1 = suivi('2026-12-10', '2026-12-16');
    expect(exerciceEtAgo(s1)).toBe('Exercice clos le 31/12/2026 → AGO du 11/05/2027');
    const s2 = suivi('2027-01-10', '2027-01-20');
    expect(exerciceEtAgo(s2)).toBe('Exercice clos le 31/12/2027 → AGO du 11/05/2028 (estimée)');
    // connue plus tard, l'AGO de 2028 n'est plus estimée
    expect(exerciceEtAgo(suivi('2027-01-10', '2027-01-20', { officielles: [...HISTO, '2028-05-16'] }))).toBe('Exercice clos le 31/12/2027 → AGO du 16/05/2028');
  });
  it('sortie le JOUR de la clôture : cet exercice-là (le dernier jour de présence est dans l’exercice clos ce jour)', () => {
    expect(exerciceEtAgo(suivi('2026-12-31', '2027-01-05'))).toBe('Exercice clos le 31/12/2026 → AGO du 11/05/2027');
    expect(exerciceEtAgo(suivi('2027-01-01', '2027-01-05'))).toBe('Exercice clos le 31/12/2027 → AGO du 11/05/2028 (estimée)');
  });
  it('clôture au 30/06 : l’AGO de décembre qui suit la clôture ; sortie après le 30/06 → l’exercice suivant', () => {
    const JUIN: ArreteComptes = { jour: 30, mois: 6 };
    const AGO_DEC = ['2025-12-10', '2026-12-09'];
    expect(exerciceEtAgo(suivi('2026-03-10', '2026-03-20', { arrete: JUIN, officielles: AGO_DEC }))).toBe('Exercice clos le 30/06/2026 → AGO du 09/12/2026');
    expect(exerciceEtAgo(suivi('2026-08-10', '2026-08-20', { arrete: JUIN, officielles: AGO_DEC }))).toBe('Exercice clos le 30/06/2027 → AGO du 09/12/2027 (estimée)');
  });
  it('l’AGO concernée DÉJÀ PASSÉE : elle reste celle de l’exercice (jamais la suivante) — passé la date limite, « Alerte restitution en retard »', () => {
    const s = suivi('2025-12-10', '2026-12-16');
    expect(exerciceEtAgo(s)).toBe('Exercice clos le 31/12/2025 → AGO du 12/05/2026');
    expect(categorieVingt(ligne(s), '2026-12-16')).toBe('retard');
  });
  it('les catégories suivent CETTE AGO : > 1 mois, < 1 mois, AGO passée, urgence, retard', () => {
    const s = suivi('2026-12-10', '2026-12-16'); // AGO concernée : 11/05/2027, date limite 11/06/2027
    expect(categorieVingt(ligne(s), '2026-12-16')).toBe('en_attente');
    expect(categorieVingt(ligne(suivi('2026-12-10', '2027-04-20')), '2027-04-20')).toBe('a_preparer');
    expect(categorieVingt(ligne(suivi('2026-12-10', '2027-05-20')), '2027-05-20')).toBe('ag_passee');
    expect(categorieVingt(ligne(suivi('2026-12-10', '2027-06-01')), '2027-06-01')).toBe('urgence');
    expect(categorieVingt(ligne(suivi('2026-12-10', '2027-06-12')), '2027-06-12')).toBe('retard');
  });
  it('sans AGO connue : « → AGO inconnue », « Dates / copropriétés manquantes » ; clôture inconnue : « Exercice inconnu (date de clôture manquante) »', () => {
    const s = suivi('2026-12-10', '2026-12-16', { officielles: [] });
    expect(exerciceEtAgo(s)).toBe('Exercice clos le 31/12/2026 → AGO inconnue');
    expect(categorieVingt(ligne(s), '2026-12-16')).toBe('manquantes');
    // 🔴 (Arno, 26/11/2026, gardé) sans clôture, la ligne garde sa catégorie sur une date PROVISOIRE (« date provisoire — arrêté manquant ») : seul le
    //    cadre dit ce qui manque
    const sans = suivi('2026-12-10', '2026-12-16', { arrete: null });
    expect(exerciceEtAgo(sans)).toBe('Exercice inconnu (date de clôture manquante)');
    expect(sans.etat === 'ok' && sans.incertaine).toBe(true);
  });

  /** 🔴🔴 Arno (16/12/2026, 17h18) — la case ③ : « deux lignes courtes : « Clos le 31/12/2026 » puis « → AGO du 12/05/2027 », « estimée » en petit si l'AGO n'est pas connue » */
  it('🔴 la case ③ en deux lignes courtes : la clôture, puis l’AGO (« estimée » à part) ; aucune AGO : « → AGO inconnue » ; sans clôture : rien (la case dit « À renseigner »)', () => {
    expect(exerciceEnLignes(suivi('2026-12-10', '2026-12-16'))).toEqual({ cloture: 'Clos le 31/12/2026', ago: '→ AGO du 11/05/2027', estimee: false });
    expect(exerciceEnLignes(suivi('2027-01-10', '2027-01-20'))).toEqual({ cloture: 'Clos le 31/12/2027', ago: '→ AGO du 11/05/2028', estimee: true });
    expect(exerciceEnLignes(suivi('2026-12-10', '2026-12-16', { officielles: [] }))).toEqual({ cloture: 'Clos le 31/12/2026', ago: '→ AGO inconnue', estimee: false });
    expect(exerciceEnLignes(suivi('2026-12-10', '2026-12-16', { arrete: null }))).toBeNull();
    // la même AGO que la phrase d'une ligne (`exerciceEtAgo`) : jamais deux calculs
    const s = suivi('2026-03-10', '2026-03-20', { arrete: { jour: 30, mois: 6 }, officielles: ['2025-12-10', '2026-12-09'] });
    expect(`Exercice clos le ${exerciceEnLignes(s)!.cloture.slice('Clos le '.length)} ${exerciceEnLignes(s)!.ago}`).toBe(exerciceEtAgo(s));
  });
});
