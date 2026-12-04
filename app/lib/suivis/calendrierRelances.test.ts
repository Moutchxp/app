import { describe, expect, it } from 'vitest';
import { calendrierRelances, dateExemple, jourEnLettres } from './calendrierRelances';
import { reglagesParDefaut } from './reglagesSuivis';
import { planRelances, type EnvoiDuJournal, type UniteRelance } from './relancesSuivis';

// 🔴🔴 (Arno, 03-04/12/2026) le calendrier d'exemple = le calcul du moteur, sur la chaîne d'escalade
const R = { ...reglagesParDefaut('entretiens'), reportJourOuvre: false };
const CH = R.chaines[0];
const D = '2027-03-15';
const lignes = (e: ReturnType<typeof calendrierRelances>) => e.evenements.map((x) => `${x.jour} ${x.sorte} ${x.modele} e${x.etape}/${x.envoi}`);

describe('calendrierRelances', () => {
  it('🔴🔴 (04/12/2026) la chaîne = la bibliothèque : ① J − 45, ② 15 jours après, mur, ③ le lendemain de la date, ④ 15 jours après, ⑤ 15 jours après puis tous les 15 jours, 3 envois ; puis fin', () => {
    const c = calendrierRelances(D, { ...R, plafondMails: 50, plafondJours: 60 }, CH);
    expect(lignes(c)).toEqual([
      '2027-01-29 premier rappel e1/1', '2027-02-13 relance relance e2/1',
      '2027-03-16 relance depasse e3/1', '2027-03-31 relance depasse_2 e4/1',
      '2027-04-15 relance depasse_n e5/1', '2027-04-30 relance depasse_n e5/2', '2027-05-15 relance depasse_n e5/3',
    ]);
    expect(c.tronque).toBe(false);
  });
  it('une chaîne de départ = un seul mail par modèle (sauf la dernière étape, renvoyée)', () => {
    const c = calendrierRelances(D, { ...R, plafondMails: 50, plafondJours: 60 }, CH);
    expect(c.evenements.filter((x) => x.modele === 'rappel')).toHaveLength(1);
    expect(c.evenements.filter((x) => x.modele === 'relance')).toHaveLength(1);
  });
  it('le plafond barre les envois retenus (« plafond atteint ») : 2 mails sur 60 jours', () => {
    const c = calendrierRelances(D, { ...R, plafondMails: 2, plafondJours: 60 }, CH);
    expect(c.evenements.filter((x) => x.sorte === 'plafond').length).toBeGreaterThan(0);
    const envoyes = c.evenements.filter((x) => x.sorte !== 'plafond');
    for (const a of envoyes) {
      const fin = new Date(`${a.jour}T12:00:00Z`); fin.setUTCDate(fin.getUTCDate() + 59);
      expect(envoyes.filter((b) => b.jour >= a.jour && b.jour <= fin.toISOString().slice(0, 10)).length).toBeLessThanOrEqual(2);
    }
  });
  it('« sans limite » : le calendrier continue jusqu’à l’horizon (« … ») ; une chaîne d’un seul mail : rien après', () => {
    const sl = { ...CH, etapes: CH.etapes.map((e, k) => (k === CH.etapes.length - 1 ? { ...e, envois: null } : e)) };
    expect(calendrierRelances(D, { ...R, plafondMails: 50, plafondJours: 60 }, sl).tronque).toBe(true);
    const seul = { ...CH, etapes: [{ ...CH.etapes[0], envois: 1 }] };
    expect(lignes(calendrierRelances(D, { ...R, plafondMails: 6, plafondJours: 60 }, seul))).toEqual(['2027-01-29 premier rappel e1/1']);
  });
  it('calendrier = moteur : chaque envoi du calendrier est celui que planRelances fait partir ce jour-là, et aucun autre', () => {
    const r = { ...R, plafondMails: 4, plafondJours: 60 };
    const c = calendrierRelances(D, r, CH);
    const envoyes = c.evenements.filter((x) => x.sorte !== 'plafond');
    const journal: EnvoiDuJournal[] = [];
    for (let j = '2027-01-30'; j <= '2027-06-30'; j = new Date(Date.parse(`${j}T12:00:00Z`) + 864e5).toISOString().slice(0, 10)) {
      const u: UniteRelance = { cle: 'x', lotId: 1, lotCle: null, personne: '1', nom: 'x', a: ['a@b.fr'], pour: 'locataire', logement: 'x',
        echeances: [{ cle: 'e', date: D, periodiciteMois: 12 }], mails: envoyes.filter((x) => x.jour < j).map((x) => ({ le: `${x.jour}T09:00:00`, modele: x.modele, a: ['a@b.fr'] })) };
      const p = planRelances([u], j, { ...r, chaines: [CH] }, journal);
      const attendu = envoyes.find((x) => x.jour === j && x.sorte === 'relance');
      expect(p.relances[0] === undefined ? null : `${p.relances[0].modele} e${p.relances[0].etape}/${p.relances[0].envoi}`).toBe(attendu === undefined ? null : `${attendu.modele} e${attendu.etape}/${attendu.envoi}`);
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
