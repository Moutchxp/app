import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { verifierComplements } from '../location/bienComplet';
import { champsDuGroupe, changementsEncart, libelleValeur, valeursDepuis, type PorteeEncart } from '../location/encartBien';

/**
 * ══ 🔴🔴 (Arno, 01/12/2026, 22h52) L3 — LES CHAMPS DU FORMULAIRE DU BIEN : « enrichis le bloc existant « Assurance PNO » […] Ajoute-lui « Périodicité » (12 mois
 * par défaut, 1 à 120), la fenêtre « ancienne → nouvelle » et le journal » ; « Taxe foncière » (15/10 proposé, jamais écrit sans enregistrement, 12 mois). ══
 */
const portee = (o: Partial<PorteeEncart> = {}): PorteeEncart => ({ famille: 'logement', annexe: false, avecIdFiscal: true, avecCharges: true, avecAg: true, avecEntretien: true,
  avecPno: true, avecSuivisBien: true, ...o });
const bien = { etage: null, porte: null, numLotCopro: null, surfaceCarrezM2: null, surfaceExterieureM2: null } as never;

describe('🔴🔴 la validation commune (création et modification)', () => {
  it('périodicités de 1 à 120 mois (vide = 12) ; une date de taxe foncière valide ; la périodicité PNO seulement avec une PNO « Oui »', () => {
    const ok = verifierComplements({ assurancePno: true, pnoDateAnniversaire: '2027-03-01', pnoPeriodiciteMois: '24', tfDateAnniversaire: '2027-10-15', tfPeriodiciteMois: '12' });
    expect(ok.ok && [ok.valeurs.pnoPeriodiciteMois, ok.valeurs.tfDateAnniversaire, ok.valeurs.tfPeriodiciteMois]).toEqual([24, '2027-10-15', 12]);
    const non = verifierComplements({ assurancePno: false, pnoPeriodiciteMois: '24' });
    expect(non.ok && non.valeurs.pnoPeriodiciteMois).toBeNull();
    expect(verifierComplements({ assurancePno: true, pnoPeriodiciteMois: '121' })).toEqual({ ok: false, motif: 'Assurance PNO : la périodicité va de 1 à 120 mois.' });
    expect(verifierComplements({ tfDateAnniversaire: '2027-02-30' })).toEqual({ ok: false, motif: 'La date anniversaire de la taxe foncière n’est pas une date valide.' });
    // absents (une fiche qui ne les montre pas) : jamais touchés
    const absent = verifierComplements({});
    expect(absent.ok && ['pnoPeriodiciteMois', 'tfDateAnniversaire', 'tfPeriodiciteMois'].some((k) => k in absent.valeurs)).toBe(false);
  });
});

describe('🔴🔴 la fenêtre « ancienne → nouvelle » et le journal (la liste des champs de la fiche)', () => {
  it('la périodicité de la PNO à côté de sa date ; la taxe foncière ; jamais sur une annexe ni sans la 538', () => {
    const mots = champsDuGroupe('dpe', portee()).map((c) => c.mot);
    expect(mots).toEqual(expect.arrayContaining(['Assurance PNO', 'Assurance PNO (date anniversaire)', 'Assurance PNO (périodicité)', 'Taxe foncière (date anniversaire)', 'Taxe foncière (périodicité)']));
    expect(champsDuGroupe('dpe', portee({ annexe: true })).map((c) => c.mot)).not.toContain('Taxe foncière (date anniversaire)');
    expect(champsDuGroupe('dpe', portee({ avecSuivisBien: false })).map((c) => c.mot)).not.toContain('Assurance PNO (périodicité)');
  });
  it('« Champ : ancienne → nouvelle » en mots ; NULL en base = 12 mois (aucun faux changement)', () => {
    const avant = valeursDepuis(bien, { assurancePno: true, pnoDateAnniversaire: '2027-03-01', pnoPeriodiciteMois: null, tfDateAnniversaire: null, tfPeriodiciteMois: null } as never);
    expect([avant.pnoPeriodicite, avant.tfDateAnniversaire, avant.tfPeriodicite]).toEqual(['12', '', '']);
    const apres = { ...avant, pnoPeriodicite: '24', tfDateAnniversaire: '2027-10-15', tfPeriodicite: '12' };
    const c = changementsEncart(champsDuGroupe('dpe', portee()), avant, apres).map((x) => `${x.champ} : ${x.avant} → ${x.apres}`);
    expect(c).toEqual(['Assurance PNO (périodicité) : 12 mois → 24 mois', 'Taxe foncière (date anniversaire) : non renseigné → 15/10/2027', 'Taxe foncière (périodicité) : non renseigné → 12 mois']);
    expect(changementsEncart(champsDuGroupe('dpe', portee()), avant, avant)).toEqual([]);
    expect(libelleValeur({ cle: 'tfDateAnniversaire', mot: 'x' }, apres)).toBe('15/10/2027');
  });
});

describe('🔴🔴 la base : écrit seulement ce que la fiche envoie ; rien d’office', () => {
  it('la modification et la création : la périodicité PNO et la taxe foncière seulement si présentes ; la 538 sondée', () => {
    const r = readFileSync('app/lib/location/creationBienRepo.ts', 'utf8');
    expect(r).toContain("if (Object.prototype.hasOwnProperty.call(brut, 'pnoPeriodiciteMois')) await q('UPDATE gestion_annuaire_lot SET pno_periodicite_mois = $2 WHERE id = $1'");
    expect(r).toContain("if (Object.prototype.hasOwnProperty.call(brut, 'tfDateAnniversaire')) {");
    expect(r).toContain("colonneExisteMemo('gestion_annuaire_lot', 'tf_periodicite_mois')");
    const m = readFileSync('db/migrations/538_location_pno_periodicite_taxe_fonciere.sql', 'utf8');
    expect(m).toContain('ALTER TABLE gestion_annuaire_lot ADD COLUMN IF NOT EXISTS tf_date_anniversaire date;');
    expect(m).not.toMatch(/UPDATE gestion_annuaire_lot/);
  });
});
