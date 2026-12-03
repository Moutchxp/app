import { describe, expect, it } from 'vitest';
import { calendrierRelances, dateExemple, jourEnLettres } from './calendrierRelances';
import { reglagesParDefaut } from './reglagesSuivis';
import { planRelances, type EnvoiDuJournal, type UniteRelance } from './relancesSuivis';

// 🔴🔴 (Arno, 03/12/2026) le calendrier d'exemple = le calcul du moteur
const R = { ...reglagesParDefaut('entretiens'), joursAvant: 45, reportJourOuvre: false };
const D = '2027-03-15';

describe('calendrierRelances', () => {
  it('premier mail à J − 45, relances tous les 15 jours jusqu’à la date, puis l’urgence (à la main) et sa série', () => {
    const e = calendrierRelances(D, { ...R, plafondMails: 50, plafondJours: 60 });
    expect(e.map((x) => `${x.jour} ${x.sorte} ${x.rang ?? ''}`)).toEqual([
      '2027-01-29 premier ', '2027-02-13 relance 1', '2027-02-28 relance 2', '2027-03-15 relance 3',
      '2027-03-16 manuel ', '2027-03-31 relance 1', '2027-04-15 relance 2', '2027-04-30 relance 3',
    ]);
    expect(e[4].modele).toBe('depasse');
  });
  it('la série « avant » s’arrête à la date : 6 relances réglées, seules celles d’avant le 15 mars partent', () => {
    const e = calendrierRelances(D, { ...R, plafondMails: 50, plafondJours: 60, relances: R.relances.map((x) => (x.modele === 'rappel' ? { ...x, maxRelances: 6 } : x)) });
    expect(e.filter((x) => x.serie === 'avant' && x.sorte === 'relance').map((x) => x.jour)).toEqual(['2027-02-13', '2027-02-28', '2027-03-15']);
  });
  it('le plafond barre les mails retenus (« plafond atteint ») : 4 mails sur 60 jours', () => {
    const e = calendrierRelances(D, { ...R, plafondMails: 4, plafondJours: 60 });
    expect(e.filter((x) => x.sorte === 'plafond').length).toBeGreaterThan(0);
    // jamais plus de 4 mails envoyés sur une fenêtre de 60 jours… hors le mail manuel, jamais bloqué
    const envoyes = e.filter((x) => x.sorte !== 'plafond');
    for (const a of envoyes) {
      const fin = new Date(`${a.jour}T12:00:00Z`); fin.setUTCDate(fin.getUTCDate() + 59);
      const dans = envoyes.filter((b) => b.sorte !== 'manuel' && b.jour >= a.jour && b.jour <= fin.toISOString().slice(0, 10)).length;
      expect(dans).toBeLessThanOrEqual(4);
    }
  });
  it('N = 0 : aucune relance après le premier mail', () => {
    const e = calendrierRelances(D, { ...R, plafondMails: 6, plafondJours: 60, relances: R.relances.map((x) => ({ ...x, maxRelances: 0 })) });
    expect(e.map((x) => x.sorte)).toEqual(['premier', 'manuel']);
  });
  it('calendrier = moteur : chaque relance du calendrier est celle que planRelances fait partir ce jour-là, et aucune autre', () => {
    const r = { ...R, plafondMails: 5, plafondJours: 60 };
    const e = calendrierRelances(D, r);
    const mails = e.filter((x) => x.sorte !== 'plafond');
    const journal: EnvoiDuJournal[] = [];
    for (let j = '2027-01-30'; j <= '2027-05-10'; j = new Date(Date.parse(`${j}T12:00:00Z`) + 864e5).toISOString().slice(0, 10)) {
      const avant = mails.filter((m) => m.jour < j);
      const u: UniteRelance = { cle: 'x', lotId: 1, lotCle: null, personne: '1', nom: 'x', a: ['a@b.fr'], pour: 'locataire', logement: 'x',
        echeances: [{ cle: 'e', date: D, periodiciteMois: 12 }], mails: avant.map((m) => ({ le: `${m.jour}T09:00:00`, modele: m.modele, a: ['a@b.fr'] })) };
      const p = planRelances([u], j, r, journal);
      const attendu = e.find((x) => x.jour === j && x.sorte === 'relance');
      if (e.some((x) => x.jour === j && x.sorte === 'manuel')) continue;
      expect(p.relances.length === 1 ? p.relances[0].rang : null).toBe(attendu?.rang ?? null);
      if (p.relances[0] !== undefined) journal.push({ lotId: 1, personne: '1', echeance: 'e', sorte: 'relance', rang: p.relances[0].rang, jour: j, raison: null, modele: p.relances[0].modele });
      for (const a of p.arrets) journal.push({ lotId: 1, personne: '1', echeance: 'e', sorte: 'arret', rang: null, jour: j, raison: a.raison, modele: a.origine });
    }
  });
  it('la date d’exemple et les dates en lettres', () => {
    expect(dateExemple('2026-12-03')).toBe('2027-03-15');
    expect(dateExemple('2027-03-15')).toBe('2028-03-15');
    expect(jourEnLettres('2027-02-01')).toBe('1er février');
    expect(jourEnLettres('2027-03-16')).toBe('16 mars');
  });
});
