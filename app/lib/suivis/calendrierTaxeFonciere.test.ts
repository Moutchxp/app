import { describe, expect, it } from 'vitest';
import { avisNonRecusTf, cycleTf, echeanceTfDeLAnnee, REGLAGE_TF_DEFAUT, ouvertureTf } from './calendrierTaxeFonciere';
import { categorieDesEcheances, compteursDesCategories, classerLignesSuivi, statutEcheanceSuivi } from './moteurSuivi';
import { CONFIG_TAXE_FONCIERE } from './configSuivis';

/**
 * ══ 🔴🔴 (Arno, 02/12/2026, 10h22 ; 10h42 : 1a, 2a ; « a ») LE CALENDRIER DE LA TAXE FONCIÈRE : « la date butoir est au 15 octobre de chaque année […] entre
 * le 15 septembre et le 15 octobre (catégorie Alerte), et passé le 15 octobre on passe en Dépassé » ; le suivi démarre avec 2027. ══
 */
const rien = new Set<number>();
const cycle = (aujourdhui: string, anneesRecues: ReadonlySet<number> = rien, derogation: string | null = null) => cycleTf({ derogation, aujourdhui, anneesRecues });

describe('🔴🔴 le 15/10 pour tous : les dates limites', () => {
  it('14/09 « À venir », 15/09 « Alerte », 15/10 « Alerte » (inclus), 16/10 « Dépassé »', () => {
    expect(cycle('2027-09-14').statut).toBe('a_venir');
    expect(cycle('2027-09-15').statut).toBe('alerte');
    expect(cycle('2027-10-15').statut).toBe('alerte');
    expect(cycle('2027-10-16').statut).toBe('depasse');
    expect(cycle('2027-10-16').echeance).toBe('2027-10-15');
    expect(ouvertureTf('2027-10-15')).toBe('2027-09-15');
  });
  it('1a : « Dépassé » jusqu’au 15/09 suivant, où l’année nouvelle démarre en « Alerte » ; jamais d’années cumulées', () => {
    expect(cycle('2028-09-14')).toMatchObject({ annee: 2027, statut: 'depasse' });
    expect(cycle('2028-09-15')).toMatchObject({ annee: 2028, statut: 'alerte', echeance: '2028-10-15' });
    expect(avisNonRecusTf({ derogation: null, aujourdhui: '2028-09-15', anneesRecues: rien })).toEqual([2027]);
    expect(avisNonRecusTf({ derogation: null, aujourdhui: '2028-09-14', anneesRecues: rien })).toEqual([]);
    expect(avisNonRecusTf({ derogation: null, aujourdhui: '2029-09-15', anneesRecues: new Set([2028]) })).toEqual([2027]);
  });
  it('« À jour » dès l’avis de l’année reçu, jusqu’au 15/09 suivant ; un avis reçu en avance (l’année suivante) est la prochaine échéance', () => {
    expect(cycle('2027-10-20', new Set([2027]))).toMatchObject({ statut: 'a_jour', echeanceOuverte: '2028-10-15' });
    expect(cycle('2028-09-14', new Set([2027])).statut).toBe('a_jour');
    expect(cycle('2028-09-15', new Set([2027])).statut).toBe('alerte');
    expect(cycle('2027-09-01', new Set([2027]))).toMatchObject({ annee: 2027, statut: 'a_jour' });
  });
});

describe('🔴🔴 « a » : le suivi démarre avec 2027', () => {
  it('le lancement : les échéances passées (15/10/2026) ne comptent pas — « À venir » jusqu’au 15/09/2027', () => {
    expect(REGLAGE_TF_DEFAUT).toEqual({ moisJour: '10-15', joursFenetre: 30, lancement: '2026-12-02' }); // 🔴 (03/12/2026) les réglages par défaut du suivi
    expect(cycle('2026-12-02')).toMatchObject({ annee: 2027, statut: 'a_venir', echeance: '2027-10-15' });
    expect(cycle('2027-06-30').statut).toBe('a_venir');
    expect(avisNonRecusTf({ derogation: null, aujourdhui: '2027-12-01', anneesRecues: rien })).toEqual([]);
  });
  it('2a : une date dérogatoire remplace le 15/10 (jour et mois) ; « Alerte » les 30 jours avant ; sa fenêtre déjà ouverte au lancement compte', () => {
    expect(echeanceTfDeLAnnee(2027, '2025-03-31')).toBe('2027-03-31');
    expect(cycle('2027-03-01', rien, '2025-03-31')).toMatchObject({ statut: 'alerte', echeance: '2027-03-31' });
    expect(cycle('2027-02-28', rien, '2025-03-31').statut).toBe('a_venir');
    expect(cycle('2027-04-01', rien, '2025-03-31').statut).toBe('depasse');
    // le 20/12 : la fenêtre s'est ouverte le 20/11/2026, avant le lancement ; l'échéance est après — elle compte
    expect(cycle('2026-12-02', rien, '2024-12-20')).toMatchObject({ annee: 2026, statut: 'alerte', echeance: '2026-12-20' });
    // le 01/11 : échéance passée au lancement — l'année suivante, « À venir »
    expect(cycle('2026-12-02', rien, '2024-11-01')).toMatchObject({ annee: 2027, statut: 'a_venir' });
    expect(echeanceTfDeLAnnee(2027, '2024-02-29')).toBe('2027-02-28');
  });
});

describe('🔴🔴 le moteur lit le statut posé : catégories, compteurs, pastille (Alerte + Dépassé + Propriétaire à renseigner)', () => {
  it('statutImpose fait foi ; « Date à renseigner » s’intitule « Propriétaire à renseigner »', () => {
    expect(statutEcheanceSuivi({ dateAnniversaire: '2027-10-15', issueDUneRealisation: false, statutImpose: 'a_venir' }, '2027-10-20', 30)).toBe('a_venir');
    expect(CONFIG_TAXE_FONCIERE.titresCategories.date_a_renseigner).toBe('Propriétaire à renseigner');
    expect(CONFIG_TAXE_FONCIERE.regles.joursAlerte).toBe(30);
    const l = (s: 'alerte' | 'depasse' | 'a_venir' | 'a_jour' | 'date_a_renseigner') => ({ echeances: [{ dateAnniversaire: '2027-10-15', issueDUneRealisation: false, statutImpose: s }] });
    const lignes = [l('alerte'), l('depasse'), l('date_a_renseigner'), l('a_venir'), l('a_jour')];
    const c = compteursDesCategories(classerLignesSuivi(lignes, (x) => categorieDesEcheances(x.echeances, '2027-09-20', 30), () => ''));
    expect(c.pastille).toBe(3);
  });
});
