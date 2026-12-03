import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  categorieDesEcheances, classerLignesSuivi, compteursDesCategories, filtrerLignesSuivi, jourDuRappelSuivi, joursDesRangsSuivi, occurrenceLaPlusProche,
  ORDRE_CATEGORIES_SUIVI, statutEcheanceSuivi,
} from './moteurSuivi';
import { CONFIG_ENTRETIENS } from './configSuivis';
import * as E from '../location/suiviEntretien';
import { jourDuRappel } from '../location/rappelEntretien';
import { REGLAGES_PAR_DEFAUT } from './reglagesSuivis';
import { joursDesRangs } from '../location/alerteEntretien';

/**
 * ══ 🔴🔴 (Arno, 01/12/2026, 21h28) LE MOTEUR COMMUN DES SUIVIS — « AUCUNE copie » ; les Entretiens en sont la première configuration, à l'identique. ══
 */
const e = (d: string | null, issue = false) => ({ dateAnniversaire: d, issueDUneRealisation: issue });
const J = '2026-12-01';

describe('🔴🔴 le moteur : les catégories pour un seuil d’alerte donné', () => {
  it('J-15 (les nouveaux suivis) : 15 jours = Alerte, 16 = À venir ; la veille = Alerte ; le lendemain = Dépassé ; sans date = Date à renseigner', () => {
    expect(['2026-12-16', '2026-12-17', '2026-12-01', '2026-11-30', null].map((d) => statutEcheanceSuivi(e(d), J, 15))).toEqual(['alerte', 'a_venir', 'alerte', 'depasse', 'date_a_renseigner']);
    expect(statutEcheanceSuivi(e('2027-06-01', true), J, 15)).toBe('a_jour');
  });
  it('une ligne : la plus urgente de ses échéances ; l’ordre d’affichage commence par « Date à renseigner »', () => {
    expect(categorieDesEcheances([e('2027-06-01'), e('2026-11-20')], J, 15)).toBe('depasse');
    expect(categorieDesEcheances([], J, 15)).toBe('date_a_renseigner');
    expect(ORDRE_CATEGORIES_SUIVI).toEqual(['date_a_renseigner', 'depasse', 'alerte', 'a_venir', 'a_jour']);
  });
  it('classement, compteurs (pastille = Date à renseigner + Dépassé + Alerte), recherche sans accents', () => {
    const ls = [{ n: 'Élise', d: '2026-11-20' }, { n: 'Bruno', d: null }, { n: 'Anne', d: '2026-12-10' }, { n: 'Zoé', d: '2027-08-01' }];
    const c = classerLignesSuivi(ls, (l) => statutEcheanceSuivi(e(l.d), J, 15), (l) => l.n);
    expect(compteursDesCategories(c)).toEqual({ date_a_renseigner: 1, depasse: 1, alerte: 1, a_venir: 1, a_jour: 0, pastille: 3 });
    expect(filtrerLignesSuivi(ls, 'elise', (l) => l.n).map((l) => l.n)).toEqual(['Élise']);
  });
  it('le rappel à J-x au jour ouvré ; les alertes internes : rang 1 au lendemain ouvré, puis tous les N jours', () => {
    expect(jourDuRappelSuivi('2026-12-31', 15)).toBe('2026-12-16');
    expect(jourDuRappelSuivi('2026-12-20', 15)).toBe('2026-12-07'); // J-15 un samedi (05/12) → lundi 07/12
    expect(joursDesRangsSuivi('2026-11-13', '2026-12-01', 15)).toEqual(['2026-11-16', '2026-12-01']);
    expect(occurrenceLaPlusProche('2026-11-30', '2026-12-02', 12)).toBe('2027-12-02');
  });
});

describe('🔴🔴 les Entretiens rebranchés sur le moteur : STRICTEMENT identiques', () => {
  it('réglages : alerte et rappel à J-45, alertes tous les 15 jours', () => {
    // 🔴 (03/12/2026) le seuil « Alerte » reste dans la configuration ; J-45 et la cadence de 15 jours sont les réglages par défaut du suivi (Paramètres › Suivis)
    expect(E.REGLES_ENTRETIENS).toEqual({ joursAlerte: 45 });
    expect([REGLAGES_PAR_DEFAUT.entretiens.joursAvant, REGLAGES_PAR_DEFAUT.entretiens.cadenceAlerteJours]).toEqual([45, 15]);
    expect(E.statutEcheance(e('2027-01-15'), J)).toBe('alerte');
    expect(E.statutEcheance(e('2027-01-16'), J)).toBe('a_venir');
    expect(jourDuRappel('2027-01-15')).toBe(jourDuRappelSuivi('2027-01-15', 45));
    expect(joursDesRangs('2026-11-13', '2026-12-01')).toEqual(joursDesRangsSuivi('2026-11-13', '2026-12-01', 15));
  });
  it('la configuration de l’écran : les textes d’avant, mot pour mot', () => {
    expect(CONFIG_ENTRETIENS.titre).toBe('Entretiens');
    expect(CONFIG_ENTRETIENS.infobulle).toBe('Les entretiens à prévoir des biens en gestion : date anniversaire, « Alerte / À faire » à 45 jours, entretiens dépassés, justificatifs reçus');
    expect(CONFIG_ENTRETIENS.detailPastille(3)).toBe('3 locataires : date à renseigner, entretien dépassé ou en « Alerte / À faire »');
    expect(CONFIG_ENTRETIENS.titresCategories).toEqual({ depasse: 'Entretien dépassé', alerte: 'Alerte / À faire', a_venir: 'À venir', date_a_renseigner: 'Date à renseigner', a_jour: 'À jour' });
    expect([CONFIG_ENTRETIENS.parametreLecture, CONFIG_ENTRETIENS.parametrePastille, CONFIG_ENTRETIENS.evenementModifie]).toEqual(['suiviEntretiens', 'pastilleEntretiens', 'svav-entretiens-modifies']);
  });
  it('aucune copie : les règles des Entretiens appellent le moteur ; le moteur ne tire ni pg ni node:crypto', () => {
    const lire = (f: string): string => readFileSync(f, 'utf8');
    expect(lire('app/lib/location/suiviEntretien.ts')).toContain("from '../suivis/moteurSuivi'");
    expect(lire('app/lib/location/suiviEntretien.ts')).not.toContain('const URGENCE');
    expect(lire('app/lib/location/rappelEntretien.ts')).not.toContain('function paques');
    expect(lire('app/lib/location/alerteEntretien.ts')).toContain('joursDesRangsSuivi(');
    expect(lire('app/lib/suivis/moteurSuivi.ts')).not.toMatch(/from ['"](pg|node:crypto)/);
  });
});

describe('🔴🔴 (Arno, 21h48, OPTION 2) l’échéance d’un suivi annuel', () => {
  it('sans justificatif : la prochaine occurrence à venir (aujourd’hui compris) — jamais « Dépassé » au départ', async () => {
    const { echeanceSuiviAnnuel, premiereOccurrenceAPartirDe } = await import('./moteurSuivi');
    expect(echeanceSuiviAnnuel({ reference: '2019-03-15', periodiciteMois: 12, derniereCouverte: null, aujourdhui: J })).toEqual({ dateAnniversaire: '2027-03-15', issueDUneRealisation: false });
    expect(echeanceSuiviAnnuel({ reference: '2024-12-01', periodiciteMois: 12, derniereCouverte: null, aujourdhui: J }).dateAnniversaire).toBe('2026-12-01');
    expect(echeanceSuiviAnnuel({ reference: '2024-12-10', periodiciteMois: 12, derniereCouverte: null, aujourdhui: J }).dateAnniversaire).toBe('2026-12-10');
    expect(echeanceSuiviAnnuel({ reference: '2027-02-01', periodiciteMois: 12, derniereCouverte: null, aujourdhui: J }).dateAnniversaire).toBe('2027-02-01'); // entrée future
    expect(premiereOccurrenceAPartirDe('2020-01-31', 1, '2026-02-15')).toBe('2026-02-28');
    expect(echeanceSuiviAnnuel({ reference: null, periodiciteMois: 12, derniereCouverte: null, aujourdhui: J })).toEqual({ dateAnniversaire: null, issueDUneRealisation: false });
  });
  it('avec un justificatif : l’occurrence suivante (« À jour » ensuite) ; restée sans nouveau justificatif, elle finit « Dépassé »', async () => {
    const { echeanceSuiviAnnuel } = await import('./moteurSuivi');
    const e = echeanceSuiviAnnuel({ reference: '2019-03-15', periodiciteMois: 12, derniereCouverte: '2026-03-15', aujourdhui: J });
    expect(e).toEqual({ dateAnniversaire: '2027-03-15', issueDUneRealisation: true });
    expect(statutEcheanceSuivi(e, J, 15)).toBe('a_jour');
    const vieux = echeanceSuiviAnnuel({ reference: '2019-03-15', periodiciteMois: 12, derniereCouverte: '2025-03-15', aujourdhui: J });
    expect([vieux.dateAnniversaire, statutEcheanceSuivi(vieux, J, 15)]).toEqual(['2026-03-15', 'depasse']);
  });
});

describe('🔴🔴 (Arno, 03/12/2026) la catégorie « alerte » s’affiche « Alerte / À faire » dans les quatre suivis qui l’ont — une seule source, identifiants inchangés', () => {
  it('le libellé vient de la constante commune ; la clé technique reste « alerte »', async () => {
    const { LIBELLE_CATEGORIE_ALERTE } = await import('./libelleAlerte');
    const { CONFIGS_SUIVIS } = await import('./configSuivis');
    expect(LIBELLE_CATEGORIE_ALERTE).toBe('Alerte / À faire');
    for (const c of ['entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'] as const) {
      expect(CONFIGS_SUIVIS[c]!.titresCategories.alerte).toBe('Alerte / À faire');
      expect(CONFIGS_SUIVIS[c]!.infobulle).toContain('« Alerte / À faire »');
      expect(CONFIGS_SUIVIS[c]!.detailPastille(2)).toMatch(/ou en « Alerte \/ À faire »$/);
    }
    const { readFileSync } = await import('node:fs');
    for (const f of ['app/lib/suivis/configSuivis.ts', 'app/lib/location/suiviEntretien.ts']) expect(readFileSync(f, 'utf8')).not.toMatch(/alerte: 'Alerte'/);
  });
});
