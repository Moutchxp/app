import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { erreursCalendrier, erreursRangement, type ChaineRelance } from './chainesRelances';
import { configDeDepart } from './categoriesSuivi';
import { catalogueDuSuivi } from './modelesMail';
import { coteDuModeleSuivi, reglagesParDefaut, SUIVIS_REGLABLES, verifierReglages, type ReglagesSuivi } from './reglagesSuivis';
import { planRelances, type EnvoiDuJournal, type UniteRelance } from './relancesSuivis';

/**
 * ══ 🔴🔴 (Arno, 04/12/2026) LE CALENDRIER DES RELANCES — un mail « avant » au plus tard la VEILLE de la date ; l'ÉCART MINIMUM entre deux mails automatiques
 * (7 jours par défaut, renvois et passage du mur compris) ; le moteur DÉCALE ; les mails à la main ne sont jamais bloqués ; les chaînes de départ recalées ;
 * un nom par modèle. PUR (le serveur : `verifierReglages`). ══
 */
const etapes = (...x: [string, number, number | null][]) => x.map(([modele, delaiJours, envois]) => ({ modele, delaiJours, envois }));
const AL = (e: ChaineRelance['etapes'], renvoiJours = 15): ChaineRelance => ({ pour: 'locataire', renvoiJours, etapes: e });
const cote = (m: string) => coteDuModeleSuivi('assurance_locataire', m, 'locataire');

describe('🔴 un mail « avant » part au plus tard la VEILLE de la date (le contrôle qui ne se déclenchait pas)', () => {
  it('le constat d’Arno (Assurance locataire : ① J-15, ② 15 j après = le jour même, ③ J+1) : l’erreur sous le délai du ② ; l’écart trop court sous le ③', () => {
    const ch = AL(etapes(['rappel', 15, 1], ['relance', 15, 1], ['depasse', 1, 1], ['depasse_2', 15, 1], ['depasse_n', 15, 3]));
    expect(erreursCalendrier(ch, { joursAvant: 15, ecartMinJours: 7 }, cote)).toEqual({
      'chaine.locataire.1.delaiJours': 'Un mail « avant » part au plus tard la veille de la date anniversaire : celui-ci partirait le jour même.',
      'chaine.locataire.2.delaiJours': 'Au moins 7 jours entre deux mails automatiques : celui-ci partirait 1 jour après le précédent.',
    });
    // POURQUOI le contrôle des catégories ne le voyait pas : dans la frise, le jour J est encore « Alerte / À faire » (0 ≤ r ≤ N jours avant la date)
    expect(erreursRangement({ ...ch, etapes: ch.etapes.map((e, k) => ({ ...e, categorie: k < 2 ? 'alerte' : 'depasse' })) }, configDeDepart('assurance_locataire'), '2027-03-15',
      { joursAvant: 15, reportJourOuvre: false }, cote, (d) => d)).toEqual({});
  });
  it('un mail « avant » APRÈS la date : l’erreur le dit ; la veille : admis ; le premier mail (« jours avant » = 0) aussi', () => {
    expect(erreursCalendrier(AL(etapes(['rappel', 15, 1], ['relance', 18, 1], ['depasse', 10, 3])), { joursAvant: 15, ecartMinJours: 7 }, cote)['chaine.locataire.1.delaiJours'])
      .toBe('Un mail « avant » part au plus tard la veille de la date anniversaire : celui-ci partirait 3 jours après.');
    expect(erreursCalendrier(AL(etapes(['rappel', 15, 1], ['relance', 14, 1], ['depasse', 7, 3])), { joursAvant: 15, ecartMinJours: 7 }, cote)).toEqual({});
    expect(erreursCalendrier(AL(etapes(['rappel', 0, 1], ['depasse', 7, 3])), { joursAvant: 0, ecartMinJours: 7 }, cote, 'l’échéance').joursAvant)
      .toBe('Un mail « avant » part au plus tard la veille de l’échéance : celui-ci partirait le jour même.');
  });
});

describe('🔴 l’écart minimum entre deux mails automatiques', () => {
  it('d’un mail au suivant, au passage du mur, entre les envois d’un mail, entre les renvois du dernier', () => {
    const r = { joursAvant: 30, ecartMinJours: 7 };
    expect(erreursCalendrier(AL(etapes(['rappel', 30, 1], ['relance', 5, 1], ['depasse', 1, 3])), r, cote)['chaine.locataire.1.delaiJours'])
      .toBe('Au moins 7 jours entre deux mails automatiques : celui-ci partirait 5 jours après le précédent.');
    expect(erreursCalendrier(AL(etapes(['rappel', 30, 1], ['relance', 26, 1], ['depasse', 1, 3])), r, cote)['chaine.locataire.2.delaiJours']).toContain('5 jours après le précédent');
    expect(erreursCalendrier(AL(etapes(['rappel', 30, 1], ['relance', 7, 2], ['depasse', 10, 1])), { joursAvant: 30, ecartMinJours: 8 }, cote)['chaine.locataire.1.delaiJours'])
      .toBe('Au moins 8 jours entre deux mails automatiques : celui-ci partirait 7 jours après le précédent.');
    expect(erreursCalendrier(AL(etapes(['rappel', 30, 1], ['depasse', 1, 3]), 5), r, cote)['chaine.locataire.renvoiJours'])
      .toBe('Au moins 7 jours entre deux mails automatiques : renvoyé tous les 5 jours.');
    expect(erreursCalendrier(AL(etapes(['rappel', 30, 1], ['depasse', 1, 1]), 5), r, cote)).toEqual({}); // un seul envoi : pas de renvoi
  });
  it('le SERVEUR refuse la même chose (une seule source), et l’écart hors bornes ; l’écran le dit sous le délai (voir ParametresSuivis.test)', () => {
    const actuels = reglagesParDefaut('assurance_locataire');
    const corps = (ch: ReglagesSuivi['chaines'][number], ecart = 7) => ({ ecartMinJours: ecart, chaines: [{ pour: ch.pour, renvoiJours: ch.renvoiJours, etapes: ch.etapes }] });
    const fautive = { ...actuels.chaines[0], etapes: actuels.chaines[0].etapes.map((e, k) => (k === 1 ? { ...e, delaiJours: 15 } : e)) };
    expect(verifierReglages('assurance_locataire', corps(fautive), actuels)).toEqual({ ok: false, motif: 'Relances (locataire) : Un mail « avant » part au plus tard la veille de la date anniversaire : celui-ci partirait le jour même.' });
    expect(verifierReglages('assurance_locataire', corps(actuels.chaines[0], 10), actuels)).toEqual({ ok: false, motif: expect.stringContaining('Au moins 10 jours entre deux mails automatiques') });
    expect(verifierReglages('assurance_locataire', corps(actuels.chaines[0], 0), actuels)).toEqual({ ok: false, motif: 'L’écart minimum entre deux mails automatiques est un nombre entier de jours, de 1 à 365.' });
    const ok = verifierReglages('assurance_locataire', corps(actuels.chaines[0], 6), actuels);
    expect(ok.ok && ok.reglages.ecartMinJours).toBe(6);
  });
});

describe('🔴 le MOTEUR : il décale plutôt que d’envoyer trop tôt ; les mails à la main ne sont jamais bloqués', () => {
  const A = ['_test@exemple.test'];
  const R: ReglagesSuivi = { ...reglagesParDefaut('assurance_locataire'), relancesActives: true, reportJourOuvre: false,
    chaines: [AL(etapes(['rappel', 15, 1], ['relance', 2, 1], ['depasse', 1, 1], ['depasse_2', 15, 1], ['depasse_n', 15, 3]))] };
  const unite = (mails: [string, string | null][]): UniteRelance => ({ cle: '7-1', lotId: 7, lotCle: null, personne: '1', nom: '_TEST Durand', a: A, pour: 'locataire',
    logement: '7 rue _TEST', echeances: [{ cle: '2027-03-15', date: '2027-03-15', periodiciteMois: 12 }], mails: mails.map(([j, modele]) => ({ le: `${j}T09:00`, modele, a: A })), locataireId: 1 });
  const premier: EnvoiDuJournal = { lotId: 7, personne: '1', echeance: '2027-03-15', sorte: 'premier', rang: null, jour: '2027-02-28', raison: null, modele: 'rappel' };
  it('une relance due 2 jours après le premier mail AUTOMATIQUE part 7 jours après lui (décalée), jamais avant', () => {
    const u = unite([['2027-02-28', 'rappel']]);
    expect(planRelances([u], '2027-03-02', R, [premier]).relances).toEqual([]);
    expect(planRelances([u], '2027-03-06', R, [premier]).relances).toEqual([]);
    expect(planRelances([u], '2027-03-07', R, [premier]).relances.map((x) => x.modele)).toEqual(['relance']);
  });
  it('un mail « avant » décalé jusqu’au jour de la date ne part plus : la chaîne passe aux mails « après »', () => {
    const tard: EnvoiDuJournal = { ...premier, jour: '2027-03-10' };
    const u = unite([['2027-03-10', 'rappel']]);
    expect(planRelances([u], '2027-03-14', R, [tard]).relances).toEqual([]);
    expect(planRelances([u], '2027-03-15', R, [tard]).relances).toEqual([]);
    expect(planRelances([u], '2027-03-17', R, [tard]).relances.map((x) => x.modele)).toEqual(['depasse']);
  });
  it('les mails À LA MAIN : en nombre illimité entre deux mails automatiques, ils ne comptent pas dans l’écart (ils repoussent seulement l’étape suivante)', () => {
    const R7 = { ...R, chaines: [AL(etapes(['rappel', 30, 1], ['relance', 7, 1], ['depasse', 1, 3]))] };
    const p0 = { ...premier, jour: '2027-02-10' };
    // trois mails à la main (messages libres) en 3 jours : la relance part 7 jours après le DERNIER mail (règle du délai), pas bloquée par l'écart
    const u = unite([['2027-02-10', 'rappel'], ['2027-02-11', null], ['2027-02-12', null], ['2027-02-13', null]]);
    expect(planRelances([u], '2027-02-19', R7, [p0]).relances).toEqual([]);
    expect(planRelances([u], '2027-02-20', R7, [p0]).relances.map((x) => x.modele)).toEqual(['relance']);
  });
});

describe('🔴 les chaînes de départ RECALÉES : elles respectent tous les contrôles', () => {
  it.each(SUIVIS_REGLABLES.map((c) => [c] as const))('%s', (c) => {
    const r = reglagesParDefaut(c);
    for (const ch of r.chaines) {
      const cote2 = (m: string) => coteDuModeleSuivi(c, m, ch.pour);
      expect(erreursCalendrier(ch, r, cote2)).toEqual({});
      expect(erreursRangement(ch, configDeDepart(c), c === 'taxe_fonciere' ? '2027-10-15' : '2027-03-15', { joursAvant: r.joursAvant, reportJourOuvre: false }, cote2, (d) => d)).toEqual({});
    }
  });
  it('Assurance locataire (et PNO) : ① J-15 → ② 7 j après (J-8) → ③ 1 j après la date (9 j plus tard) → ④ 15 j → ⑤ 15 j, puis tous les 15 j', () => {
    for (const c of ['assurance_locataire', 'assurance_pno'] as const) {
      expect(reglagesParDefaut(c).chaines[0].etapes.map((e) => `${e.modele}:${e.delaiJours}:${e.envois}`)).toEqual(['rappel:15:1', 'relance:7:1', 'depasse:1:1', 'depasse_2:15:1', 'depasse_n:15:3']);
    }
    expect(reglagesParDefaut('entretiens').chaines[0].etapes.map((e) => e.delaiJours)).toEqual([45, 15, 1, 15, 15]);
    expect(reglagesParDefaut('taxe_fonciere').chaines[0].etapes.map((e) => e.delaiJours)).toEqual([30, 15, 1]);
    expect(SUIVIS_REGLABLES.map((c) => reglagesParDefaut(c).ecartMinJours)).toEqual([7, 7, 7, 7]);
  });
  it('la 551 écrit exactement ces chaînes (réversible, idempotente)', () => {
    const sql = readFileSync('db/migrations/551_suivis_ecart_min_chaines_recalees.sql', 'utf8');
    for (const c of ['assurance_locataire', 'assurance_pno'] as const) {
      const ch = reglagesParDefaut(c).chaines[0];
      const json = JSON.stringify(ch.etapes.map((e) => ({ modele: e.modele, delai_jours: e.delaiJours, envois: e.envois, categorie: e.categorie })));
      expect(sql).toContain(`VALUES ('${c}', '${ch.pour}', '${json}'::jsonb, ${ch.renvoiJours},`);
    }
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS ecart_min_jours integer NOT NULL DEFAULT 7/);
    expect(sql).toMatch(/WHERE etapes_avant_551 IS NULL/);
  });
});

describe('🔴 un nom par modèle (550)', () => {
  it('dans chaque suivi, deux modèles d’origine n’ont jamais le même nom pour le même destinataire et la même catégorie', () => {
    for (const c of SUIVIS_REGLABLES) {
      const vus = catalogueDuSuivi(c).map((m) => `${m.libelle.trim().toLowerCase()}|${m.pour}|${m.reserve}`);
      expect(vus.filter((x, i) => vus.indexOf(x) !== i)).toEqual([]);
    }
    const noms = Object.fromEntries(catalogueDuSuivi('entretiens').filter((m) => /^p_(appel|info)_/.test(m.cle)).map((m) => [m.cle, m.libelle]));
    expect(noms).toEqual({
      p_appel_echange: 'Suite à appel — échange (propriétaire, bien vacant)', p_appel_message: 'Suite à appel — message laissé (propriétaire, bien vacant)',
      p_info_echange: 'Suite à appel — échange (propriétaire, date d’entretien)', p_info_message: 'Suite à appel — message laissé (propriétaire, date d’entretien)' });
  });
  it('la contrainte en base : un index unique sur les modèles VIVANTS (nom, destinataire, catégorie) ; la migration est rejouable', () => {
    const sql = readFileSync('db/migrations/550_suivis_noms_modeles_uniques.sql', 'utf8');
    expect(sql.replace(/\s+/g, ' ')).toContain('CREATE UNIQUE INDEX IF NOT EXISTS gestion_suivi_modele_nom_unique ON gestion_suivi_modele (suivi, lower(btrim(nom)), pour, reserve) WHERE supprime_le IS NULL;');
    expect(sql).toMatch(/DROP CONSTRAINT IF EXISTS gestion_location_mail_entretien_modele_chk/);
    expect(sql).toContain("'p_info_echange', 'p_info_message'");
  });
});
