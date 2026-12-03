import { describe, expect, it } from 'vitest';
import {
  bornesDeLaCoupure, categorieDeLaPosition, categorieDuLien, compteursCategories, configDeDepart, coteDeLaCategorie, couperCategorie, deplacerCoupure,
  erreursConfig, legendeDeLaCategorie, memeConfig, nouvelIdentifiant, ordreDesBandes, phraseDeplacement, refusCoupe, refusSuppression, resumeChangements,
  supprimerCategorie, SUIVIS_CATEGORIES, type Position,
} from './categoriesSuivi';
import { positionDeLaLigneSuivi, statutMetier, vocabulaireDuSuivi } from './positionsSuivi';
import { ajouterJours, URGENCE_SUIVI } from './moteurSuivi';

/** ══ 🔴🔴 (Arno, 03/12/2026) LE MODÈLE DES CATÉGORIES : départ identique, bornes, gestes, verrous, légendes, liens. PUR. ══ */
const AUJ = '2026-12-03';
const ech = (r: number | null, recu = false) => ({ entretienId: 1, sorte: 'chaudiere', nom: null, periodiciteMois: 12, dateAnniversaire: r === null ? null : ajouterJours(AUJ, r), issueDUneRealisation: recu }) as never as import('../location/suiviEntretien').LigneEntretien['echeances'][number];
const pos = (r: number): Position => ({ r });
const NOUV = (id: string, nom: string) => ({ id, nom, couleur: 'faites', legende: true, pastille: false });

describe('🔴🔴 la configuration de départ = le classement d’aujourd’hui, ligne par ligne', () => {
  it.each(SUIVIS_CATEGORIES.filter((s) => s !== 'taxe_fonciere'))('%s : toutes les combinaisons d’échéances, même catégorie qu’avant', (s) => {
    const cfg = configDeDepart(s); const st = statutMetier(s, AUJ);
    const rs = [-400, -31, -30, -1, 0, 1, 14, 15, 16, 44, 45, 46, 47, 300];
    const echeances = [...rs.flatMap((r) => [ech(r), ech(r, true)]), ech(null)];
    for (const a of echeances) for (const b of [null, ...echeances]) {
      const l = { echeances: b === null ? [a] : [a, b] };
      const avant = URGENCE_SUIVI.find((x) => l.echeances.some((e) => st(e) === x)) ?? 'date_a_renseigner';
      expect(categorieDeLaPosition(positionDeLaLigneSuivi(s, l, AUJ), cfg)).toBe(avant);
    }
  });
  it('les coupures de départ : [0, 46] entretiens, [0, 16] assurances, [0, 31] taxe foncière (sa fenêtre réglée, 30)', () => {
    expect(SUIVIS_CATEGORIES.map((s) => configDeDepart(s).coupures)).toEqual([[0, 46], [0, 16], [0, 16], [0, 31]]);
    expect(erreursConfig(configDeDepart('taxe_fonciere'))).toEqual([]);
    expect(ordreDesBandes(configDeDepart('taxe_fonciere')).map((k) => k.nom)).toEqual(['Propriétaire à renseigner', 'Dépassé', 'Alerte / À faire', 'À venir', 'À jour']);
  });
});

describe('🔴🔴 la convention de bornes (incluse à gauche, exclue à droite) et les lignes sur une borne', () => {
  const c = configDeDepart('assurance_locataire'); const v = vocabulaireDuSuivi('assurance_locataire');
  it('J-15, J-16, J, J+1 : une seule catégorie, celle que la légende annonce', () => {
    expect([15, 16, 0, -1].map((r) => categorieDeLaPosition(pos(r), c))).toEqual(['alerte', 'a_venir', 'alerte', 'depasse']);
    expect(legendeDeLaCategorie(c, 'alerte', v)).toBe('Aujourd’hui ≤ Date anniversaire ≤ 15 jours');
    expect(legendeDeLaCategorie(c, 'a_venir', v)).toBe('16 jours ≤ Date anniversaire ≤ prochaine date anniversaire');
    expect(legendeDeLaCategorie(c, 'depasse', v)).toBe('Date anniversaire dépassée');
  });
  it('découpages avant et après J : les légendes au format fourchette', () => {
    let x = couperCategorie(c, 2, 46, NOUV('categorie_1', 'Plus tard'));
    x = couperCategorie(x, 0, -30, NOUV('categorie_2', 'Dépassé < 30 jours'));
    expect(x.coupures).toEqual([-30, 0, 16, 46]);
    expect(x.temporelles.map((k) => [k.nom, legendeDeLaCategorie(x, k.id, v)])).toEqual([
      ['Dépassé', 'Date anniversaire dépassée de plus de 30 jours'], ['Dépassé < 30 jours', 'Date anniversaire dépassée de 1 à 30 jours'],
      ['Alerte / À faire', 'Aujourd’hui ≤ Date anniversaire ≤ 15 jours'], ['À venir', '16 jours ≤ Date anniversaire ≤ 45 jours'],
      ['Plus tard', '46 jours ≤ Date anniversaire ≤ prochaine date anniversaire']]);
    expect([-31, -30, -1, 0, 15, 16, 45, 46].map((r) => categorieDeLaPosition(pos(r), x))).toEqual(['depasse', 'categorie_2', 'categorie_2', 'alerte', 'alerte', 'a_venir', 'a_venir', 'categorie_1']);
    expect(legendeDeLaCategorie(x, 'a_jour', v)).toBe('Attestation reçue — prochaine date anniversaire dans plus de 15 jours');
  });
  it('taxe foncière : « Échéance du 15 octobre » ; accord « 1 jour »', () => {
    const t = configDeDepart('taxe_fonciere'); const vt = vocabulaireDuSuivi('taxe_fonciere', '10-15');
    expect(legendeDeLaCategorie(t, 'alerte', vt)).toBe('Aujourd’hui ≤ Échéance du 15 octobre ≤ 30 jours');
    expect(legendeDeLaCategorie(t, 'a_venir', vt)).toBe('31 jours ≤ Échéance du 15 octobre ≤ prochaine échéance');
    const u = deplacerCoupure(c, 1, 2);
    expect(legendeDeLaCategorie(u, 'alerte', v)).toBe('Aujourd’hui ≤ Date anniversaire ≤ 1 jour');
  });
});

describe('🔴🔴 ajouter, supprimer (fusion vers la voisine choisie), déplacer : chaque ligne dans la bonne catégorie, la somme constante', () => {
  const c = configDeDepart('entretiens');
  const positions: Position[] = [...[-200, -40, -5, 0, 10, 45, 46, 60, 100].map(pos), { etat: 'date_a_renseigner' }, { etat: 'a_jour' }];
  it('ajout puis suppression vers la précédente / la suivante', () => {
    const a = couperCategorie(c, 2, 61, NOUV(nouvelIdentifiant(c), 'Plus tard'));
    expect(a.temporelles.map((k) => k.id)).toEqual(['depasse', 'alerte', 'a_venir', 'categorie_1']);
    expect(compteursCategories(positions, a).total).toBe(positions.length);
    const r = resumeChangements(positions, c, a);
    expect(r.deplacements).toEqual([{ de: 'a_venir', vers: 'categorie_1', nombre: 1 }]);
    expect(phraseDeplacement(r.deplacements[0], c, a)).toBe('1 ligne passe de « À venir » à « Plus tard »');
    const versPrec = supprimerCategorie(a, 3, 'precedente');
    expect(versPrec.coupures).toEqual([0, 46]);
    expect(memeConfig(versPrec, c)).toBe(true);
    expect(categorieDuLien(versPrec, 'categorie_1')).toBe('a_venir');
    const versSuiv = supprimerCategorie(a, 2, 'suivante');
    expect(versSuiv.coupures).toEqual([0, 46]); // la borne entre elles disparaît : « Plus tard » couvre désormais [46 ; ∞[
    expect(categorieDeLaPosition(pos(50), versSuiv)).toBe('categorie_1');
    expect(categorieDuLien(versSuiv, 'a_venir')).toBe('categorie_1');
    expect(compteursCategories(positions, versSuiv).total).toBe(positions.length);
  });
  it('déplacer une borne : la poignée s’arrête à 1 jour de la voisine, jamais sur J ni de l’autre côté ; J ne bouge pas', () => {
    const a = couperCategorie(c, 0, -30, NOUV('categorie_1', 'Très dépassé'));
    expect(bornesDeLaCoupure(a, 0)).toEqual({ min: -3650, max: -1 });
    expect(bornesDeLaCoupure(a, 1)).toBeNull();
    expect(bornesDeLaCoupure(a, 2)).toEqual({ min: 1, max: 3650 });
    expect(deplacerCoupure(a, 1, 5)).toBe(a);
    const b = deplacerCoupure(a, 2, 20);
    expect(resumeChangements(positions, a, b).deplacements).toEqual([{ de: 'alerte', vers: 'a_venir', nombre: 1 }]);
  });
  it('🔴 refus : couper hors du bloc ou sur J ; supprimer une catégorie d’état, ou la dernière d’un côté de J', () => {
    expect(refusCoupe(c, 1, 46)).toMatch(/à l’intérieur de la période/);
    expect(refusCoupe(c, 1, 0)).toMatch(/date anniversaire est déjà une limite fixe/);
    expect(refusCoupe(c, 1, 10.5)).toMatch(/entier/);
    expect(refusCoupe(c, 1, 10)).toBeNull();
    expect(refusSuppression(c, 0, 'suivante')).toMatch(/autre côté de la date anniversaire/);
    expect(refusSuppression(c, 0, 'precedente')).toMatch(/Aucune catégorie avant/);
    expect(refusSuppression(c, 1, 'precedente')).toMatch(/autre côté/);
    expect(refusSuppression(c, 1, 'suivante')).toBeNull();
    expect(refusSuppression(c, -1, 'suivante')).toMatch(/d’état ne se suppriment pas/);
  });
  it('le côté de J d’une catégorie (les modèles de mail le suivent) : J et J+1', () => {
    const a = couperCategorie(c, 0, -30, NOUV('categorie_1', 'Très dépassé'));
    expect(a.temporelles.map((k) => coteDeLaCategorie(a, k.id))).toEqual(['apres', 'apres', 'avant', 'avant']);
    expect(coteDeLaCategorie(a, categorieDeLaPosition(pos(0), a))).toBe('avant');
    expect(coteDeLaCategorie(a, categorieDeLaPosition(pos(-1), a))).toBe('apres');
    expect(coteDeLaCategorie(a, 'a_jour')).toBeNull();
  });
});

describe('🔴🔴 les verrous (la même fonction à l’écran et au serveur)', () => {
  const c = configDeDepart('assurance_pno');
  const avec = (coupures: number[]) => ({ ...c, coupures, temporelles: Array.from({ length: coupures.length + 1 }, (_, i) => NOUV(`t${i}`, `T${i}`)) });
  it.each([
    ['coupures égales', avec([0, 16, 16]), 'coupure.2', /aucun jour/],
    ['coupures décroissantes', avec([0, 30, 16]), 'coupure.2', /venir après la précédente/],
    ['tranche de 0 jour autour de J', avec([0, 0]), 'coupure.1', /aucun jour/],
    ['borne non entière', avec([0, 15.5]), 'coupure.1', /entier/],
    ['mur J absent', avec([-3, 16]), 'config', /limite fixe/],
    ['borne hors limite', avec([0, 9999]), 'coupure.1', /3650 jours de la date anniversaire/],
  ] as const)('%s : refusé', (_n, x, champ, motif) => {
    const e = erreursConfig(x);
    expect(e.find((y) => y.champ === champ)?.message).toMatch(motif);
  });
  it('les catégories d’état obligatoires, les noms non vides et uniques, la palette', () => {
    expect(erreursConfig({ ...c, etats: [c.etats[0]] }).map((e) => e.message).join()).toMatch(/« a_jour » est obligatoire/);
    expect(erreursConfig({ ...c, temporelles: c.temporelles.map((k, i) => (i === 0 ? { ...k, nom: '' } : k)) })[0]).toEqual({ champ: 'nom.depasse', message: 'Le nom est obligatoire.' });
    expect(erreursConfig({ ...c, temporelles: c.temporelles.map((k, i) => (i === 0 ? { ...k, nom: 'À JOUR' } : k)) }).map((e) => e.champ)).toContain('nom.a_jour');
    expect(erreursConfig({ ...c, temporelles: c.temporelles.map((k, i) => (i === 0 ? { ...k, couleur: 'rgb(0,0,0)' } : k)) })[0].champ).toBe('couleur.depasse');
    expect(erreursConfig(null)).toEqual([{ champ: 'config', message: 'Configuration illisible.' }]);
  });
  it('les liens entCats existants restent valides ; un identifiant inconnu : null', () => {
    expect(['depasse', 'alerte', 'a_venir', 'date_a_renseigner', 'a_jour'].map((id) => categorieDuLien(c, id))).toEqual(['depasse', 'alerte', 'a_venir', 'date_a_renseigner', 'a_jour']);
    expect(categorieDuLien(c, 'nimporte')).toBeNull();
  });
  it('la pastille : la somme des catégories cochées', () => {
    const p: Position[] = [pos(-2), pos(3), pos(40), { etat: 'date_a_renseigner' }, { etat: 'a_jour' }];
    expect(compteursCategories(p, c)).toEqual({ par: { date_a_renseigner: 1, depasse: 1, alerte: 1, a_venir: 1, a_jour: 1 }, total: 5, pastille: 3 });
    const d = { ...c, temporelles: c.temporelles.map((k) => ({ ...k, pastille: k.id === 'a_venir' })) };
    expect(compteursCategories(p, d).pastille).toBe(2);
  });
});

describe('🔴🔴 le verrou EN BASE (migration 544) : le déclencheur refuse ce que la base reçoit, d’où qu’il vienne', () => {
  it('coupures strictement croissantes contenant 0, nombre de catégories = coupures + 1, états obligatoires, noms, doublons ; historique en ajout seul', async () => {
    const { readFileSync } = await import('node:fs');
    const m = readFileSync('db/migrations/544_suivis_categories_periodes.sql', 'utf8').replace(/\s+/g, ' ');
    for (const f of ["IF NOT (0 = ANY (NEW.coupures)) THEN RAISE EXCEPTION", 'IF NEW.coupures[i] <= NEW.coupures[i - 1] THEN', 'jsonb_array_length(NEW.temporelles) <> n + 1',
      "e->>'id' = 'date_a_renseigner'", "e->>'id' = 'a_jour'", "coalesce(btrim(k->>'nom'), '') = ''", '<> n + 3 THEN RAISE EXCEPTION',
      'CREATE TRIGGER gestion_suivi_categories_verifier BEFORE INSERT OR UPDATE ON gestion_suivi_categories',
      'CREATE TRIGGER gestion_suivi_categories_version_verifier BEFORE INSERT OR UPDATE ON gestion_suivi_categories_version',
      'BEFORE UPDATE OR DELETE ON gestion_suivi_categories_version', 'coupures integer[] NOT NULL', 'ARRAY[0, s.n + 1]']) expect(m).toContain(f);
  });
});

describe('🔴 revenir à une version : les liens des catégories disparues mènent à celle qui reprend leurs lignes', () => {
  it('« Plus tard » (ajoutée, puis retour à l’origine) → « À venir » ; « À venir » (supprimée puis rétablie) redevient elle-même', async () => {
    const { chargerVersion } = await import('./categoriesSuivi');
    const origine = configDeDepart('assurance_locataire');
    const v2 = supprimerCategorie(couperCategorie(origine, 2, 61, NOUV('categorie_1', 'Plus tard')), 2, 'suivante');
    expect(v2.redirections).toEqual({ a_venir: 'categorie_1' });
    const retour = chargerVersion(origine, v2);
    expect(retour.redirections).toEqual({ categorie_1: 'a_venir' });
    expect(categorieDuLien(retour, 'a_venir')).toBe('a_venir');
    expect(categorieDuLien(retour, 'categorie_1')).toBe('a_venir');
    expect(erreursConfig(retour)).toEqual([]);
  });
});

describe('🔴🔴 (Arno, 03/12/2026) le langage clair de l’éditeur : chaque période en toutes lettres, la phrase de résultat, les limites en jours', () => {
  it('avant / après la date anniversaire, la dernière catégorie ouverte, la taxe foncière', async () => {
    const { periodeEnClair, vocabulaire } = await import('./categoriesSuivi');
    const v = vocabulaire('entretiens', { seuilAJour: 45 });
    const c = deplacerCoupure(configDeDepart('entretiens'), 1, 30);
    expect(c.temporelles.map((_, k) => periodeEnClair(c, k, v))).toEqual(['Date dépassée', 'De 0 à 29 jours avant la date anniversaire', '30 jours ou plus avant la date anniversaire']);
    const d = couperCategorie(couperCategorie(c, 2, 90, NOUV('categorie_1', 'Plus tard')), 0, -29, NOUV('categorie_2', 'Dépassée depuis peu'));
    expect(d.temporelles.map((_, k) => periodeEnClair(d, k, v))).toEqual(['Dépassée de 30 jours ou plus', 'Dépassée de 1 à 29 jours', 'De 0 à 29 jours avant la date anniversaire',
      'De 30 à 89 jours avant la date anniversaire', '90 jours ou plus avant la date anniversaire']);
    const un = deplacerCoupure(configDeDepart('entretiens'), 1, 1);
    expect(periodeEnClair(un, 1, v)).toBe('Le jour même (la date anniversaire)');
    const tf = configDeDepart('taxe_fonciere'); const vt = vocabulaire('taxe_fonciere', { seuilAJour: 30, echeanceMoisJour: '10-15' });
    expect(tf.temporelles.map((_, k) => periodeEnClair(tf, k, vt))).toEqual(['Échéance dépassée', 'De 0 à 30 jours avant l’échéance du 15 octobre', '31 jours ou plus avant l’échéance du 15 octobre']);
    expect([v.repere, vt.repere]).toEqual(['Date anniversaire', 'Échéance']);
  });
  it('la limite en jours : avant la date anniversaire (la suivante commence à N jours), après (la précédente commence à N jours de dépassement) ; la phrase de résultat', async () => {
    const { valeurDeLaLimite, coupureDepuisValeur, phraseLimite, refusValeurLimite, vocabulaire } = await import('./categoriesSuivi');
    const v = vocabulaire('entretiens', { seuilAJour: 45 });
    const c = couperCategorie(deplacerCoupure(configDeDepart('entretiens'), 1, 30), 0, -29, NOUV('categorie_2', 'Dépassée depuis peu'));
    expect(c.coupures).toEqual([-29, 0, 30]);
    expect([valeurDeLaLimite(c, 0), valeurDeLaLimite(c, 2)]).toEqual([30, 30]);
    expect([coupureDepuisValeur(c, 0, 10), coupureDepuisValeur(c, 2, 10)]).toEqual([-9, 10]);
    expect(phraseLimite(c, 2, v)).toBe('« Alerte / À faire » couvre de 0 à 29 jours avant la date anniversaire ; « À venir » commence à 30 jours avant la date anniversaire.');
    expect(phraseLimite(c, 0, v)).toBe('« Dépassée depuis peu » couvre les dates dépassées de 1 à 29 jours ; « Entretien dépassé » commence à 30 jours de dépassement.');
    expect([refusValeurLimite(c, 2, '-3'), refusValeurLimite(c, 2, '2,5'), refusValeurLimite(c, 2, '0'), refusValeurLimite(c, 0, '1'), refusValeurLimite(c, 2, '12')])
      .toEqual(['Un nombre entier de jours (sans signe ni virgule).', 'Un nombre entier de jours (sans signe ni virgule).', 'Au moins 1 jour avant la date anniversaire.',
        'Au moins 2 jours de dépassement (la catégorie la plus proche de la date anniversaire garde le premier jour).', null]);
  });
  it('« Ajouter une catégorie dans cette période » : avant la date anniversaire, la nouvelle prend la partie éloignée ; après, la plus ancienne ; refus hors de la période', async () => {
    const { ajouterCategorie, refusAjout, periodeEnClair, vocabulaire } = await import('./categoriesSuivi');
    const v = vocabulaire('entretiens', { seuilAJour: 45 });
    const c = deplacerCoupure(configDeDepart('entretiens'), 1, 30);
    const a = ajouterCategorie(c, 2, 90, NOUV('categorie_1', 'Plus tard'));
    expect(a.temporelles.map((k, i) => `${k.nom} : ${periodeEnClair(a, i, v)}`)).toEqual(['Entretien dépassé : Date dépassée', 'Alerte / À faire : De 0 à 29 jours avant la date anniversaire',
      'À venir : De 30 à 89 jours avant la date anniversaire', 'Plus tard : 90 jours ou plus avant la date anniversaire']);
    const b = ajouterCategorie(c, 0, 30, NOUV('categorie_2', 'Très en retard'));
    expect(b.temporelles.map((k, i) => `${k.nom} : ${periodeEnClair(b, i, v)}`).slice(0, 2)).toEqual(['Très en retard : Dépassée de 30 jours ou plus', 'Entretien dépassé : Dépassée de 1 à 29 jours']);
    expect(erreursConfig(b)).toEqual([]);
    expect([refusAjout(c, 2, '30'), refusAjout(c, 2, '31'), refusAjout(c, 1, '30'), refusAjout(c, 0, '1'), refusAjout(c, 0, '2'), refusAjout(c, 2, 'x')]).toEqual([
      'Ce nombre de jours doit être à l’intérieur de la période de la catégorie (les deux gardent au moins 1 jour).', null,
      'Ce nombre de jours doit être à l’intérieur de la période de la catégorie (les deux gardent au moins 1 jour).',
      'Ce nombre de jours doit être à l’intérieur de la période de la catégorie (les deux gardent au moins 1 jour).', null, 'Un nombre entier de jours (sans signe ni virgule).']);
  });
});
