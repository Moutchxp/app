import { describe, expect, it } from 'vitest';
import {
  HEURES, HEURES_PROPOSEES, MINUTES, MINUTES_PROPOSEES, creneauLePlusProche, heureValide, maintenantParis, masquerHeure, morceauxHeure, pasHeure,
  placerFenetreHeure, segmentDuCurseur,
} from './champHeure';

/** 🔴🔴 Arno (13/12/2026) — la saisie d'une heure sans le sélecteur natif : les règles pures du composant commun `ChampHeure`. */
describe('les deux colonnes', () => {
  it('24 heures et 60 minutes, sur deux chiffres', () => {
    expect(HEURES).toHaveLength(24); expect(HEURES[0]).toBe('00'); expect(HEURES[23]).toBe('23');
    expect(MINUTES).toHaveLength(60); expect(MINUTES[5]).toBe('05'); expect(MINUTES[59]).toBe('59');
  });
});

/**
 * 🔴🔴 Arno (14/12/2026) — « limiter le choix des minutes entre "00", "15", "30" ou "45", et pour les heures limiter le choix entre 7 et 21. De
 * cette façon il sera plus facile de sélectionner l'heure. » Seule la LISTE proposée est raccourcie ; la journée entière reste saisissable.
 */
describe('🔴🔴 la grille proposée : 07 à 21, les quarts d’heure', () => {
  it('les heures 07 à 21 (15), les minutes 00, 15, 30, 45 — la journée entière reste là (24 heures, 60 minutes)', () => {
    expect(HEURES_PROPOSEES).toEqual(['07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21']);
    expect(MINUTES_PROPOSEES).toEqual(['00', '15', '30', '45']);
    expect([HEURES.length, MINUTES.length]).toEqual([24, 60]);
  });

  it('le créneau le plus proche, où la fenêtre se place : une valeur de la grille se rend elle-même ; une autre, le créneau voisin', () => {
    const cas: [string, string][] = [
      ['14:30', '14:30'], ['07:00', '07:00'], ['21:45', '21:45'],
      ['14:57', '15:00'], ['14:52', '14:45'], ['14:53', '15:00'], ['14:07', '14:00'], ['14:08', '14:15'],
      ['06:30', '07:00'], ['00:00', '07:00'], ['23:10', '21:45'], ['21:50', '21:45'], ['22:10', '21:45'],
      ['14:', '14:00'], ['', '07:00'],
    ];
    for (const [t, attendu] of cas) expect([t, creneauLePlusProche(t)]).toEqual([t, attendu]);
  });

  it('avec la liste complète (24 heures, 60 minutes), toute heure complète est elle-même son créneau', () => {
    for (const t of ['00:00', '06:30', '14:57', '22:10', '23:59']) expect(creneauLePlusProche(t, HEURES, MINUTES)).toBe(t);
  });

  it('la frappe, la validité et les flèches couvrent toujours la journée entière (rien n’est retiré)', () => {
    expect([heureValide('22:10'), heureValide('06:05'), heureValide('18:40'), heureValide('23:59')]).toEqual([true, true, true, true]);
    expect([masquerHeure('2210'), masquerHeure('1840'), masquerHeure('0605')]).toEqual(['22:10', '18:40', '06:05']);
    expect([pasHeure('21:00', 'heures', 1), pasHeure('07:00', 'heures', -1), pasHeure('10:15', 'minutes', 1)]).toEqual(['22:00', '06:00', '10:16']);
  });
});

describe('une heure valide', () => {
  it.each(['00:00', '09:05', '14:30', '23:59'])('« %s » oui', (t) => expect(heureValide(t)).toBe(true));
  it.each(['', '9:05', '24:00', '12:60', '14:3', '14:', '1430', 'ab:cd'])('« %s » non', (t) => expect(heureValide(t)).toBe(false));
});

describe('le masque de frappe : on tape comme dans le champ natif', () => {
  const taper = (touches: string): string => [...touches].reduce((t, k) => masquerHeure(t + k), '');
  it('« 1430 » → « 14:30 », les deux-points s’ajoutent seuls', () => {
    expect(taper('1')).toBe('1'); expect(taper('14')).toBe('14:'); expect(taper('143')).toBe('14:3'); expect(taper('1430')).toBe('14:30');
  });
  it('un premier chiffre de 3 à 9 vaut « 0X » ; « 2 » puis 4 à 9 vaut « 02 » ; une minute de 6 à 9 vaut « 0X »', () => {
    expect(taper('9')).toBe('09:'); expect(taper('930')).toBe('09:30');
    expect(taper('25')).toBe('02:5'); expect(taper('23')).toBe('23:');
    expect(taper('147')).toBe('14:07');
  });
  it('« : », « h » ou « . » complètent une heure d’un chiffre ; un collage se range', () => {
    expect(masquerHeure('9h')).toBe('09:'); expect(masquerHeure('9h30')).toBe('09:30'); expect(masquerHeure('9.5')).toBe('09:5');
    expect(masquerHeure('0930')).toBe('09:30'); expect(masquerHeure('14:30:00')).toBe('14:30'); expect(masquerHeure(' 14 h 30 ')).toBe('14:30');
  });
  it('effacer ôte les deux-points au lieu de les remettre', () => {
    expect(masquerHeure('14', true)).toBe('14');
    expect(masquerHeure('1', true)).toBe('1');
    expect(masquerHeure('14:', true)).toBe('14:');
    expect(masquerHeure('', true)).toBe('');
  });
  it('rien d’interprétable → vide', () => {
    expect(masquerHeure('abc')).toBe(''); expect(masquerHeure(':30')).toBe('');
  });
});

describe('les flèches et le morceau sous le curseur', () => {
  it('jusqu’à la 2e position : les heures ; ensuite : les minutes', () => {
    expect(segmentDuCurseur(0)).toBe('heures'); expect(segmentDuCurseur(2)).toBe('heures');
    expect(segmentDuCurseur(3)).toBe('minutes'); expect(segmentDuCurseur(5)).toBe('minutes'); expect(segmentDuCurseur(null)).toBe('heures');
  });
  it('↑ ↓ bouclent sans toucher l’autre morceau', () => {
    expect(pasHeure('14:30', 'heures', 1)).toBe('15:30'); expect(pasHeure('23:30', 'heures', 1)).toBe('00:30');
    expect(pasHeure('00:30', 'heures', -1)).toBe('23:30'); expect(pasHeure('14:59', 'minutes', 1)).toBe('14:00');
    expect(pasHeure('14:00', 'minutes', -1)).toBe('14:59');
  });
  it('un champ vide part de 00:00 ; un morceau incomplet part de 00', () => {
    expect(pasHeure('', 'heures', 1)).toBe('01:00'); expect(pasHeure('', 'minutes', -1)).toBe('00:59');
    expect(pasHeure('14:', 'minutes', 1)).toBe('14:01');
  });
  it('les morceaux connus d’une saisie', () => {
    expect(morceauxHeure('14:30')).toEqual({ h: '14', m: '30' }); expect(morceauxHeure('14:')).toEqual({ h: '14', m: null });
    expect(morceauxHeure('14:3')).toEqual({ h: '14', m: null }); expect(morceauxHeure('1')).toEqual({ h: null, m: null });
    expect(morceauxHeure('')).toEqual({ h: null, m: null });
  });
});

describe('« Maintenant » : l’heure et le jour de Paris, quel que soit le fuseau du poste', () => {
  it('hiver (UTC+1) et été (UTC+2), minuit compris', () => {
    expect(maintenantParis(new Date('2026-12-13T19:52:30Z'))).toEqual({ heure: '20:52', jour: '2026-12-13' });
    expect(maintenantParis(new Date('2026-07-01T22:15:00Z'))).toEqual({ heure: '00:15', jour: '2026-07-02' });
    expect(maintenantParis(new Date('2026-12-31T23:00:00Z'))).toEqual({ heure: '00:00', jour: '2027-01-01' });
  });
});

describe('🔴 la place de la fenêtre, et donc du bouton « Maintenant »', () => {
  const ecran = { largeur: 1280, hauteur: 900 };
  const voulu = { largeur: 176, hauteur: 300 };
  it('assez de place dessous : sous le champ (le bouton sera en haut)', () => {
    expect(placerFenetreHeure({ top: 200, bottom: 236, left: 400 }, ecran, voulu)).toEqual({ sens: 'bas', left: 400, top: 240, maxHeight: 300 });
  });
  it('champ en bas de l’écran : au-dessus (le bouton sera en bas)', () => {
    expect(placerFenetreHeure({ top: 760, bottom: 796, left: 400 }, ecran, voulu)).toEqual({ sens: 'haut', left: 400, bottom: 144, maxHeight: 300 });
  });
  it('aucun côté ne suffit : le plus grand, hauteur bornée', () => {
    const p = placerFenetreHeure({ top: 300, bottom: 336, left: 10 }, { largeur: 390, hauteur: 600 }, voulu);
    expect(p.sens).toBe('haut'); expect(p.maxHeight).toBe(280); expect(p.left).toBe(16);
  });
  it('jamais hors de l’écran à droite', () => {
    expect(placerFenetreHeure({ top: 100, bottom: 136, left: 300 }, { largeur: 390, hauteur: 844 }, voulu).left).toBe(198);
  });
});
