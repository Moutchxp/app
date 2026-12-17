import { describe, expect, it } from 'vitest';
import {
  intituleDuDossier, MODULES_DU_BIEN, motNombreDeMails, ordonnerSuivis, personnesDesCles, titreSuivi, TITRE_SUIVIS_ET_HISTORIQUES, totalDuSuivi, versParis,
  type DossierDeSuivi, type NomsDesDossiers, type SuiviDuBien,
} from './suivisDuBien';

/**
 * 🔴🔴 Arno (17/12/2026) — « les catégories s'accumulent… ça devient un bloc énorme qui commence à devenir illisible » : le bloc « Suivis et historiques »
 * de la fiche du bien, ses RÈGLES (pures) : une ligne « Suivi <module> » par suivi réellement utilisé, son nombre de mails, du plus récemment actif au plus
 * ancien ; plusieurs dossiers d'un même module = une ligne, distingués par leur intitulé.
 */
const mail = (le: string, filId: number | null, messageId: number | null = null) => ({ le, a: ['x@exemple.test'], copies: 0, modele: null, lien: null, messageId, filId });
const dossier = (cle: string, intitule: string, mails: DossierDeSuivi['mails'], nombre: number, dernierLe: string | null): DossierDeSuivi =>
  ({ cle, intitule, mails, echanges: { fils: [...new Set(mails.map((m) => m.filId).filter((f): f is number => f !== null))], nombre, dernierLe } });
const suivi = (o: Partial<SuiviDuBien> & Pick<SuiviDuBien, 'module'>): SuiviDuBien => ({ titre: titreSuivi(o.module), mails: 1, dernierLe: null, dossiers: [], ...o });

describe('🔴 « Suivis et historiques » — les titres', () => {
  it('le bloc, et « Suivi <nom du module> » : le nom tel que ses écrans le portent (le Complément compris)', () => {
    expect(TITRE_SUIVIS_ET_HISTORIQUES).toBe('Suivis et historiques');
    expect(MODULES_DU_BIEN.map(titreSuivi)).toEqual(['Suivi Complément propriétaire', 'Suivi 20 % à restituer', 'Suivi Entretiens', 'Suivi Assurance locataire',
      'Suivi Assurance PNO', 'Suivi Taxe foncière']);
    expect(motNombreDeMails(1)).toBe('1 mail');
    expect(motNombreDeMails(12)).toBe('12 mails');
  });
});

describe('🔴 le nombre de mails d’un suivi : chaque conversation comptée une fois', () => {
  it('les fils de ses dossiers (comptés comme la conversation les montre) + les mails partis pas encore capturés ; le dernier, le plus récent des deux', () => {
    const comptes = new Map([[10, { nombre: 3, dernierLe: '2026-12-10T09:30' }], [11, { nombre: 2, dernierLe: '2026-12-12T18:05' }]]);
    const d = [
      dossier('77-5', 'A', [mail('2026-12-01T09:00', 10), mail('2026-12-02T09:00', 10), mail('2026-12-15T08:00', null)], 4, '2026-12-15T08:00'),
      // le MÊME fil par un autre dossier (une conversation partagée) : compté une fois
      dossier('77-6', 'B', [mail('2026-12-03T09:00', 11), mail('2026-12-04T09:00', 10)], 5, '2026-12-12T18:05'),
    ];
    expect(totalDuSuivi(d, comptes)).toEqual({ mails: 3 + 2 + 1, dernierLe: '2026-12-15T08:00' });
    expect(totalDuSuivi([], comptes)).toEqual({ mails: 0, dernierLe: null });
  });
});

describe('🔴 les lignes du bloc : seulement les suivis utilisés, du plus récemment actif au plus ancien', () => {
  it('aucune ligne pour un suivi sans mail ; l’ordre : le dernier mail, puis l’ordre des modules ; une date inconnue en dernier', () => {
    const l = ordonnerSuivis([
      suivi({ module: 'taxe_fonciere', mails: 2, dernierLe: '2026-11-02T10:00' }),
      suivi({ module: 'entretiens', mails: 0, dernierLe: null }),
      suivi({ module: 'assurance_locataire', mails: 4, dernierLe: '2026-12-16T09:00' }),
      suivi({ module: 'complement', mails: 3, dernierLe: '2026-12-16T09:00' }),
      suivi({ module: 'vingt_pourcent', mails: 1, dernierLe: null }),
    ]);
    expect(l.map((s) => s.module)).toEqual(['complement', 'assurance_locataire', 'taxe_fonciere', 'vingt_pourcent']);
  });

  it('plusieurs dossiers d’un même module : UNE ligne, ses dossiers du plus récemment actif au plus ancien (puis par intitulé)', () => {
    const [s] = ordonnerSuivis([suivi({ module: 'assurance_locataire', mails: 9, dernierLe: '2026-12-16T09:00', dossiers: [
      dossier('77-5', 'Zoé _TEST (locataire)', [mail('2026-11-01T09:00', 10)], 2, '2026-11-01T09:00'),
      dossier('77-6', 'Albert _TEST (locataire)', [mail('2026-12-16T09:00', 11)], 4, '2026-12-16T09:00'),
      dossier('77-7', 'Bruno _TEST (locataire)', [mail('2026-11-01T09:00', 12)], 3, '2026-11-01T09:00'),
    ] })]);
    expect(s.dossiers.map((d) => d.cle)).toEqual(['77-6', '77-7', '77-5']);
  });
});

describe('🔴 l’intitulé d’un dossier : ce qui distingue deux conversations d’un même module', () => {
  const noms: NomsDesDossiers = {
    locataires: new Map([[5, 'Zoé _TEST'], [6, 'Albert _TEST']]),
    proprietaires: new Map([[40, 'Marie _TEST PROPRIÉTAIRE']]),
    sorties: new Map([[900, { locataires: ['Albert _TEST', 'Zoé _TEST'], dateSortie: '2026-10-15' }], [901, { locataires: [], dateSortie: null }]]),
    proprietairesEcrits: { taxe_fonciere: ['Marie _TEST PROPRIÉTAIRE'], assurance_pno: ['Marie _TEST PROPRIÉTAIRE', 'Paul _TEST'] },
  };
  it('20 % : les locataires de la sortie et sa date ; sans nom : « Sortie n° … »', () => {
    expect(intituleDuDossier('vingt_pourcent', '900', noms)).toBe('Albert _TEST, Zoé _TEST — sortie le 15/10/2026');
    expect(intituleDuDossier('vingt_pourcent', '901', noms)).toBe('Sortie n° 901');
  });
  it('Entretiens, Assurance locataire : le locataire, ou le propriétaire d’un bien vacant ; un inconnu dit son numéro', () => {
    expect(intituleDuDossier('entretiens', '77-5', noms)).toBe('Zoé _TEST (locataire)');
    expect(intituleDuDossier('assurance_locataire', '77-6', noms)).toBe('Albert _TEST (locataire)');
    expect(intituleDuDossier('entretiens', '77-p40', noms)).toBe('Marie _TEST PROPRIÉTAIRE (propriétaire, bien vacant)');
    expect(intituleDuDossier('entretiens', '77-9', noms)).toBe('Locataire n° 9 (locataire)');
  });
  it('PNO, taxe foncière : les propriétaires à qui le suivi a écrit', () => {
    expect(intituleDuDossier('taxe_fonciere', '77', noms)).toBe('Propriétaire : Marie _TEST PROPRIÉTAIRE');
    expect(intituleDuDossier('assurance_pno', '77', noms)).toBe('Propriétaires : Marie _TEST PROPRIÉTAIRE, Paul _TEST');
    expect(intituleDuDossier('assurance_pno', '78', { ...noms, proprietairesEcrits: {} })).toBe('Propriétaire(s) du bien');
  });
  it('les personnes nommées par les clés (« bien-locataire », « bien-p<propriétaire> »)', () => {
    expect(personnesDesCles(['77-5', '77-p40', '77-5', 'x', '77'])).toEqual({ locataires: [5], proprietaires: [40] });
  });
});

describe('🔴 les dates comparées dans le même fuseau', () => {
  it('une date ISO (UTC) → « AAAA-MM-JJTHH:MM » de Paris (heure d’hiver, heure d’été) ; déjà en forme : inchangée', () => {
    expect(versParis('2026-12-14T10:19:48.000Z')).toBe('2026-12-14T11:19');
    expect(versParis('2026-07-01T22:30:00.000Z')).toBe('2026-07-02T00:30');
    expect(versParis('2026-12-14T11:19')).toBe('2026-12-14T11:19');
    expect(versParis(null)).toBeNull();
    expect(versParis('n’importe quoi')).toBeNull();
  });
});
