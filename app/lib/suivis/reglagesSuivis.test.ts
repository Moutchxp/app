import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  dansLeCreneau, differencesReglages, jourDuPremierEnvoi, jourDuProchainPassageRegle, MODELES_RELANCABLES, phraseRelance, erreurNombre, REGLAGES_PAR_DEFAUT, reglagesParDefaut,
  verifierReglages, type ReglagesSuivi,
} from './reglagesSuivis';
import { jourDuMailQuinzeSeptembre } from './passagesSuivis';
import { REGLAGE_TF_DEFAUT } from './calendrierTaxeFonciere';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) LES RÉGLAGES DES SUIVIS — « Plus AUCUN délai ni date en dur : tout se règle dans la page du suivi, avec en valeur par défaut
 * les valeurs actuelles, pour que le comportement ne change pas tant qu'Arno ne touche à rien. » Le calendrier réglé (jour ouvré, créneau, délai avant
 * l'échéance), la saisie, la traçabilité, et la migration 541 qui insère les MÊMES valeurs. ══
 */
const E = REGLAGES_PAR_DEFAUT.entretiens;

describe('🔴🔴 les valeurs par défaut sont celles d’avant', () => {
  it('Entretiens : J-45, 9 h-11 h, jour ouvré suivant, « Rappel d’entretien », 12 mois par type, alertes tous les 15 jours, relances DÉSACTIVÉES', () => {
    expect(E).toMatchObject({ joursAvant: 45, heureDebut: 9, heureFin: 11, reportJourOuvre: true, modelePremier: 'rappel', relancesActives: false, cadenceAlerteJours: 15,
      periodicites: { chaudiere: 12, ramonage: 12, autre: 12 } });
  });
  it('Assurance locataire et PNO : J-15 ; taxe foncière : 30 jours avant le 15/10 (le 15/09), « Alerte » 30 jours, lancement le 02/12/2026', () => {
    expect([REGLAGES_PAR_DEFAUT.assurance_locataire.joursAvant, REGLAGES_PAR_DEFAUT.assurance_pno.joursAvant]).toEqual([15, 15]);
    expect(REGLAGES_PAR_DEFAUT.taxe_fonciere).toMatchObject({ joursAvant: 30, modelePremier: 'demande', echeanceMoisJour: '10-15', joursFenetre: 30, lancement: '2026-12-02' });
    expect(REGLAGE_TF_DEFAUT).toEqual({ moisJour: '10-15', joursFenetre: 30, lancement: '2026-12-02' });
  });
  it('les relances : DÉSACTIVÉES partout ; par modèle prérempli, 15 jours, 3 au plus, le même modèle', () => {
    for (const c of ['entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'] as const) {
      const r = REGLAGES_PAR_DEFAUT[c];
      expect(r.relancesActives).toBe(false);
      expect(r.relances.map((x) => x.modele)).toEqual([...MODELES_RELANCABLES[c]]);
      for (const x of r.relances) expect(x).toEqual({ modele: x.modele, delaiJours: 15, maxRelances: 3, modeleRelance: x.modele });
    }
    // les Entretiens : « Rappel d'entretien » ET « Entretien dépassé — urgence » (et les autres modèles des deux réserves)
    expect(MODELES_RELANCABLES.entretiens).toEqual(['rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n']);
  });
  it('le mail du 15 septembre, réglé par défaut : le 15/09 ou le jour ouvré suivant — comme avant', () => {
    expect(jourDuMailQuinzeSeptembre(2027)).toBe('2027-09-15');
    expect(jourDuMailQuinzeSeptembre(2029)).toBe('2029-09-17'); // samedi 15/09/2029 → lundi 17
    expect(jourDuMailQuinzeSeptembre(2027, { ...REGLAGES_PAR_DEFAUT.taxe_fonciere, joursAvant: 45 })).toBe('2027-08-31');
  });
});

describe('🔴🔴 le calendrier réglé : jour ouvré, créneau, délai avant l’échéance', () => {
  it('le délai avant l’échéance : J-45 un mardi ; samedi, dimanche, Noël, Ascension → le jour ouvré suivant ; case décochée → le jour même', () => {
    expect(jourDuPremierEnvoi('2027-01-15', E)).toBe('2026-12-01');
    expect(jourDuPremierEnvoi('2027-01-19', E)).toBe('2026-12-07'); // samedi 05/12 → lundi 07/12
    expect(jourDuPremierEnvoi('2027-01-20', E)).toBe('2026-12-07'); // dimanche 06/12
    expect(jourDuPremierEnvoi('2027-02-08', E)).toBe('2026-12-28'); // vendredi 25/12 (Noël)
    expect(jourDuPremierEnvoi('2027-06-20', E)).toBe('2027-05-07'); // jeudi 06/05 (Ascension)
    expect(jourDuPremierEnvoi('2027-01-19', { ...E, reportJourOuvre: false })).toBe('2026-12-05');
    expect(jourDuPremierEnvoi('2027-01-15', { ...E, joursAvant: 30 })).toBe('2026-12-16');
    expect(jourDuPremierEnvoi('2027-01-15', { ...E, joursAvant: 0 })).toBe('2027-01-15');
  });
  it('le créneau : de l’heure de début (incluse) à l’heure de fin (exclue), un jour ouvré si la case est cochée', () => {
    expect([8, 9, 10, 11].map((heure) => dansLeCreneau({ jour: '2026-12-01', heure }, E))).toEqual([false, true, true, false]);
    expect(dansLeCreneau({ jour: '2026-12-05', heure: 10 }, E)).toBe(false); // samedi
    expect(dansLeCreneau({ jour: '2026-12-25', heure: 10 }, E)).toBe(false); // Noël
    expect(dansLeCreneau({ jour: '2026-12-05', heure: 10 }, { ...E, reportJourOuvre: false })).toBe(true);
    const r = { ...E, heureDebut: 14, heureFin: 17 };
    expect([13, 14, 16, 17].map((heure) => dansLeCreneau({ jour: '2026-12-01', heure }, r))).toEqual([false, true, true, false]);
  });
  it('le prochain passage : aujourd’hui si le créneau n’est pas passé, sinon le prochain jour d’envoi', () => {
    expect(jourDuProchainPassageRegle({ jour: '2026-12-01', heure: 8 }, E)).toBe('2026-12-01');
    expect(jourDuProchainPassageRegle({ jour: '2026-12-01', heure: 11 }, E)).toBe('2026-12-02');
    expect(jourDuProchainPassageRegle({ jour: '2026-12-04', heure: 14 }, E)).toBe('2026-12-07'); // vendredi après-midi → lundi
    expect(jourDuProchainPassageRegle({ jour: '2026-12-04', heure: 14 }, { ...E, reportJourOuvre: false })).toBe('2026-12-05');
    expect(jourDuProchainPassageRegle({ jour: '2026-12-01', heure: 15 }, { ...E, heureFin: 17 })).toBe('2026-12-01');
  });
  it('la phrase d’explication des relances, en français simple', () => {
    expect(phraseRelance({ delaiJours: 10, maxRelances: 3 })).toBe('Après ce mail, 3 relances au maximum partent automatiquement, une tous les 10 jours. Pour cette étape : 1 mail + 3 relances = 4 mails au maximum. Tout s’arrête dès que le justificatif est enregistré.');
    // 🔴🔴 (Arno, 03/12/2026) la phrase exacte, avec les modèles
    expect(phraseRelance({ delaiJours: 15, maxRelances: 3 }, { depart: 'Rappel d’entretien', relance: 'Rappel d’entretien — Locataire' })).toBe('Après l’envoi de « Rappel d’entretien », 3 relances au maximum partent automatiquement, une tous les 15 jours, avec le modèle « Rappel d’entretien — Locataire ». Pour cette étape : 1 mail + 3 relances = 4 mails au maximum. Tout s’arrête dès que le justificatif est enregistré.');
    // 🔴 (Arno, 03/12/2026) l'accord, et 0 : aucune relance
    expect(phraseRelance({ delaiJours: 1, maxRelances: 1 })).toBe('Après ce mail, 1 relance au maximum part automatiquement, chaque jour. Pour cette étape : 1 mail + 1 relance = 2 mails au maximum. Tout s’arrête dès que le justificatif est enregistré.');
    expect(phraseRelance({ delaiJours: 15, maxRelances: 0 })).toBe('Aucune relance automatique après ce mail.');
    expect([erreurNombre('3', [0, 20]), erreurNombre(' ', [0, 20]), erreurNombre('-1', [0, 20]), erreurNombre('1.5', [0, 20]), erreurNombre('abc', [0, 20]), erreurNombre('0', [1, 365], 'jours')])
      .toEqual([null, 'Valeur obligatoire.', 'Un nombre négatif n’est pas accepté.', 'Un nombre entier est attendu (sans virgule).', 'Un nombre entier est attendu (sans virgule).', 'Entre 1 et 365 jours.']);
  });
});

describe('🔴 la saisie', () => {
  const avant = reglagesParDefaut('entretiens');
  it('une saisie juste : enregistrée ; ce qui n’est pas dit garde sa valeur ; l’interrupteur des relances n’y passe jamais', () => {
    const v = verifierReglages('entretiens', { joursAvant: '30', heureDebut: 8, heureFin: '12', reportJourOuvre: false, relancesActives: true,
      relances: [{ modele: 'depasse', delaiJours: 7, maxRelances: '5', modeleRelance: 'depasse_2' }], periodicites: { ramonage: 24 } }, avant);
    expect(v.ok).toBe(true);
    const r = (v as { reglages: ReglagesSuivi }).reglages;
    expect(r).toMatchObject({ joursAvant: 30, heureDebut: 8, heureFin: 12, reportJourOuvre: false, modelePremier: 'rappel', relancesActives: false, periodicites: { chaudiere: 12, ramonage: 24, autre: 12 } });
    expect(r.relances.find((x) => x.modele === 'depasse')).toEqual({ modele: 'depasse', delaiJours: 7, maxRelances: 5, modeleRelance: 'depasse_2' });
    expect(r.relances.find((x) => x.modele === 'rappel')).toEqual({ modele: 'rappel', delaiJours: 15, maxRelances: 3, modeleRelance: 'rappel' });
  });
  it('refusée, avec la raison : un créneau à l’envers, un nombre hors bornes, un modèle d’un autre suivi', () => {
    expect(verifierReglages('entretiens', { heureDebut: 11, heureFin: 9 }, avant)).toEqual({ ok: false, motif: 'L’heure de fin du créneau doit être après l’heure de début.' });
    expect(verifierReglages('entretiens', { joursAvant: 400 }, avant).ok).toBe(false);
    expect(verifierReglages('entretiens', { joursAvant: 'trente' }, avant).ok).toBe(false);
    expect(verifierReglages('entretiens', { modelePremier: 'demande' }, avant).ok).toBe(false); // « demande » : un modèle des suivis annuels
    expect(verifierReglages('entretiens', { relances: [{ modele: 'rappel', delaiJours: 0 }] }, avant).ok).toBe(false);
    expect(verifierReglages('entretiens', { periodicites: { chaudiere: 0 } }, avant).ok).toBe(false);
    expect(verifierReglages('taxe_fonciere', { echeanceMoisJour: '02-30' }, reglagesParDefaut('taxe_fonciere')).ok).toBe(false);
    expect(verifierReglages('taxe_fonciere', { echeanceMoisJour: '10-31', joursFenetre: 45, lancement: '2027-01-01' }, reglagesParDefaut('taxe_fonciere')))
      .toMatchObject({ ok: true, reglages: { echeanceMoisJour: '10-31', joursFenetre: 45, lancement: '2027-01-01' } });
  });
  it('la traçabilité : une ligne par champ changé, « ancienne → nouvelle », en français ; rien de changé : rien', () => {
    expect(differencesReglages('entretiens', avant, avant)).toEqual([]);
    const apres = { ...avant, joursAvant: 30, relancesActives: true, relances: avant.relances.map((x) => (x.modele === 'depasse' ? { ...x, maxRelances: 5 } : x)) };
    expect(differencesReglages('entretiens', avant, apres)).toEqual([
      { champ: 'joursAvant', libelle: 'Premier mail : jours avant l’échéance', ancienne: '45', nouvelle: '30' },
      { champ: 'relancesActives', libelle: 'Relances automatiques', ancienne: 'désactivées', nouvelle: 'activées' },
      { champ: 'relance.depasse.maxRelances', libelle: 'Relance « Entretien dépassé — urgence » : maximum', ancienne: '3', nouvelle: '5' },
    ]);
  });
});

describe('🔴🔴 la migration 541 insère les valeurs d’avant (les mêmes que le code)', () => {
  const sql = readFileSync('db/migrations/541_suivis_reglages_relances.sql', 'utf8');
  it('une ligne par suivi, les valeurs par défaut du code ; aucune valeur déjà réglée n’est écrasée', () => {
    const lignes = [...sql.matchAll(/\('(entretiens|assurance_locataire|assurance_pno|taxe_fonciere)',\s+(\d+), (\d+), (\d+), (true|false), '(\w+)',\s+(true|false), '([^']*)'::jsonb,\s+(NULL|'[\d-]+'), (NULL|\d+), (NULL|DATE '[\d-]+'), (\d+),/g)];
    expect(lignes.map((m) => m[1])).toEqual(['entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere']);
    for (const m of lignes) {
      const d = REGLAGES_PAR_DEFAUT[m[1] as keyof typeof REGLAGES_PAR_DEFAUT];
      expect({ joursAvant: Number(m[2]), heureDebut: Number(m[3]), heureFin: Number(m[4]), reportJourOuvre: m[5] === 'true', modelePremier: m[6], relancesActives: m[7] === 'true',
        periodicites: JSON.parse(m[8]), echeanceMoisJour: m[9] === 'NULL' ? null : m[9].slice(1, -1), joursFenetre: m[10] === 'NULL' ? null : Number(m[10]),
        lancement: m[11] === 'NULL' ? null : m[11].slice(6, -1), cadenceAlerteJours: Number(m[12]) })
        .toEqual({ joursAvant: d.joursAvant, heureDebut: d.heureDebut, heureFin: d.heureFin, reportJourOuvre: d.reportJourOuvre, modelePremier: d.modelePremier, relancesActives: false,
          periodicites: d.periodicites, echeanceMoisJour: d.echeanceMoisJour, joursFenetre: d.joursFenetre, lancement: d.lancement, cadenceAlerteJours: d.cadenceAlerteJours });
    }
    expect(sql).toContain('ON CONFLICT (suivi) DO NOTHING');
    expect(sql).toContain('ON CONFLICT (suivi, modele) DO NOTHING');
  });
  it('un réglage de relance par modèle prérempli : 15 jours, 3 au plus, le même modèle', () => {
    const couples = [...sql.matchAll(/\('(entretiens|assurance_locataire|assurance_pno|taxe_fonciere)', '(\w+)'\)/g)].map((m) => `${m[1]}:${m[2]}`);
    expect(couples).toEqual(Object.entries(MODELES_RELANCABLES).flatMap(([c, l]) => l.map((m) => `${c}:${m}`)));
    expect(sql).toContain("SELECT s, m, 15, 3, m, 'migration 541 (valeurs d''avant)'");
  });
  it('le journal des réglages et celui des envois sont EN AJOUT SEUL ; jamais deux mails automatiques au même destinataire le même jour', () => {
    expect(sql).toContain("ARRAY['gestion_suivi_reglage_journal', 'gestion_suivi_envoi']");
    expect(sql.replace(/\s+/g, ' ')).toContain("CREATE UNIQUE INDEX IF NOT EXISTS gestion_suivi_envoi_un_par_jour ON gestion_suivi_envoi (suivi, lot_id, personne, jour) WHERE sorte IN ('premier', 'relance')");
    // aucun interrupteur d'envoi touché : ni la table des Entretiens (529) ni celle des suivis (537)
    expect(sql).not.toMatch(/INSERT INTO gestion_(location_rappel_entretien_interrupteur|suivi_interrupteur|location_alerte_entretien_interrupteur)/);
  });
});

describe('🔴🔴 (Arno, 03/12/2026, 545) le plafond anti-harcèlement', () => {
  it('par défaut 6 mails sur 60 jours, partout ; entiers ≥ 1', async () => {
    const { plafondDuDestinataire, avertissementPlafond, verifierReglages } = await import('./reglagesSuivis');
    for (const c of ['entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'] as const) expect([reglagesParDefaut(c).plafondMails, reglagesParDefaut(c).plafondJours]).toEqual([6, 60]);
    const mails = ['2026-10-05', '2026-10-06', '2026-11-01', '2026-11-20', '2026-12-01', '2026-12-02'].map((d) => ({ le: `${d}T09:00:00` }));
    expect(plafondDuDestinataire(mails, '2026-12-03', { plafondMails: 6, plafondJours: 60 })).toEqual({ nombre: 6, atteint: true }); // 05/10 → 03/12 : 60 jours, bornes comprises
    expect(plafondDuDestinataire(mails, '2026-12-04', { plafondMails: 6, plafondJours: 60 })).toEqual({ nombre: 5, atteint: false });
    expect(avertissementPlafond(6, { plafondJours: 60 })).toBe('Ce destinataire a déjà reçu 6 mails en 60 jours.');
    const d = reglagesParDefaut('entretiens');
    expect(verifierReglages('entretiens', { plafondMails: 0 }, d)).toMatchObject({ ok: false });
    expect(verifierReglages('entretiens', { plafondJours: 2.5 }, d)).toMatchObject({ ok: false });
    expect(verifierReglages('entretiens', { plafondMails: 4, plafondJours: 30 }, d)).toMatchObject({ ok: true });
  });
});
