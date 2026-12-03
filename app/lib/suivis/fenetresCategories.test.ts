import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fenetresDesCategories, fenetresVingt, jourMoisLisible, seuilAlerteDuSuivi } from './fenetresCategories';
import { ajouterJours, statutEcheanceSuivi } from './moteurSuivi';
import { cycleTf, reglageTf } from './calendrierTaxeFonciere';
import { categorieVingt } from '../location/vingtPourcent';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) l'« espace temps » de chaque bande : le texte de chaque bande de chaque suivi, la mise à jour quand le seuil change, et la
 * COHÉRENCE avec le classement (une ligne à J-seuil et une à J-(seuil+1) tombent dans la bande annoncée). ══
 */
const AUJ = '2026-12-03';

describe('🔴🔴 le texte de chaque bande, avec les seuils actuels', () => {
  it('Entretiens (45 jours, la règle du classement)', () => {
    expect(seuilAlerteDuSuivi('entretiens')).toBe(45);
    expect(fenetresDesCategories('entretiens', { seuilJours: 45 })).toEqual({ date_a_renseigner: 'Aucune date anniversaire saisie', depasse: 'Date anniversaire dépassée',
      alerte: 'Date anniversaire dans 45 jours ou moins', a_venir: 'Date anniversaire dans plus de 45 jours', a_jour: 'Entretien réalisé — prochaine date anniversaire dans plus de 45 jours' });
  });
  it.each(['assurance_locataire', 'assurance_pno'] as const)('%s (15 jours)', (c) => {
    expect(seuilAlerteDuSuivi(c)).toBe(15);
    expect(fenetresDesCategories(c, { seuilJours: 15 })).toEqual({ date_a_renseigner: 'Aucune date anniversaire saisie', depasse: 'Date anniversaire dépassée',
      alerte: 'Date anniversaire dans 15 jours ou moins', a_venir: 'Date anniversaire dans plus de 15 jours', a_jour: 'Attestation reçue — prochaine date anniversaire dans plus de 15 jours' });
  });
  it('Taxe foncière : l’échéance RÉGLÉE (15 octobre) et sa fenêtre RÉGLÉE (30 jours)', () => {
    expect(seuilAlerteDuSuivi('taxe_fonciere', { echeanceMoisJour: '10-15', joursFenetre: 30, lancement: '2026-12-02' })).toBe(30);
    expect(fenetresDesCategories('taxe_fonciere', { seuilJours: 30, echeanceMoisJour: '10-15' })).toEqual({ date_a_renseigner: 'Aucun propriétaire avec adresse e-mail en fiche',
      depasse: 'Échéance du 15 octobre dépassée, avis non reçu', alerte: 'Échéance du 15 octobre dans 30 jours ou moins', a_venir: 'Échéance du 15 octobre dans plus de 30 jours',
      a_jour: 'Avis de taxe foncière de l’année reçu' });
    expect(jourMoisLisible('03-01')).toBe('1er mars');
  });
  it('20 % à restituer : la règle de ses bandes (ses constantes)', () => {
    expect(fenetresVingt()).toEqual({ manquantes: 'Aucune date d’AGO calculable', retard: 'Date limite de restitution dépassée',
      urgence: 'AGO passée depuis 19 jours ou plus, date limite non dépassée', ag_passee: 'AGO aujourd’hui ou passée depuis 18 jours ou moins',
      a_preparer: 'AGO dans 30 jours ou moins', en_attente: 'AGO dans plus de 30 jours' });
  });
});

describe('🔴🔴 le seuil change → la mention change aussitôt ; l’accord', () => {
  it('la fenêtre réglée de la taxe foncière (20 jours, puis 1 jour) ; l’échéance réglée (1er mars)', () => {
    expect(seuilAlerteDuSuivi('taxe_fonciere', { echeanceMoisJour: '10-15', joursFenetre: 20, lancement: '2026-12-02' })).toBe(20);
    expect(fenetresDesCategories('taxe_fonciere', { seuilJours: 20, echeanceMoisJour: '03-01' }).alerte).toBe('Échéance du 1er mars dans 20 jours ou moins');
    expect(fenetresDesCategories('assurance_locataire', { seuilJours: 1 }).alerte).toBe('Date anniversaire dans 1 jour ou moins');
    expect(fenetresDesCategories('assurance_locataire', { seuilJours: 1 }).a_venir).toBe('Date anniversaire dans plus de 1 jour');
  });
  it('les chiffres ne sont jamais en dur dans les textes', () => {
    const src = readFileSync('app/lib/suivis/fenetresCategories.ts', 'utf8').split('export type CleSuiviFenetre')[1];
    expect(src).not.toMatch(/\b(15|30|45|19|18) jours\b/);
  });
});

describe('🔴🔴 cohérence avec le classement : J-seuil dans « Alerte / À faire », J-(seuil+1) dans « À venir », le jour même compris, la veille « Dépassé »', () => {
  it.each(['entretiens', 'assurance_locataire', 'assurance_pno'] as const)('%s', (c) => {
    const s = seuilAlerteDuSuivi(c);
    const st = (j: number, recu = false) => statutEcheanceSuivi({ dateAnniversaire: ajouterJours(AUJ, j), issueDUneRealisation: recu }, AUJ, s);
    const f = fenetresDesCategories(c, { seuilJours: s });
    expect([st(s), st(s + 1), st(0), st(-1), st(s + 1, true)]).toEqual(['alerte', 'a_venir', 'alerte', 'depasse', 'a_jour']);
    expect([f.alerte, f.a_venir]).toEqual([`Date anniversaire dans ${s} jours ou moins`, `Date anniversaire dans plus de ${s} jours`]);
    expect(statutEcheanceSuivi({ dateAnniversaire: null, issueDUneRealisation: false }, AUJ, s)).toBe('date_a_renseigner');
  });
  it('taxe foncière : l’échéance du 15/10 à J-30 et J-31 avec la fenêtre de 30 jours ; avec 20 jours, J-21 « À venir »', () => {
    for (const [fen, dedans, dehors] of [[30, '2027-09-15', '2027-09-14'], [20, '2027-09-25', '2027-09-24']] as const) {
      const r = reglageTf({ echeanceMoisJour: '10-15', joursFenetre: fen, lancement: '2026-12-02' });
      const statut = (jour: string) => cycleTf({ derogation: null, aujourdhui: jour, anneesRecues: new Set(), reglage: r }).statut;
      expect([statut(dedans), statut(dehors), statut('2027-10-15'), statut('2027-10-16')]).toEqual(['alerte', 'a_venir', 'alerte', 'depasse']);
      expect(fenetresDesCategories('taxe_fonciere', { seuilJours: seuilAlerteDuSuivi('taxe_fonciere', r as never), echeanceMoisJour: '10-15' }).alerte)
        .toBe(`Échéance du 15 octobre dans ${fen} jours ou moins`);
    }
  });
  it('20 % : AGO à J+30 « À préparer », J+31 « En attente » ; AGO il y a 18 jours « AGO passée », 19 jours « Urgence »', () => {
    const l = (ago: string, limite: string) => ({ suivi: { etat: 'ok', ago: { date: ago, statut: 'officielle' }, limite }, arrete: null, copropriete: null }) as never;
    expect(categorieVingt(l(ajouterJours(AUJ, 30), '2027-12-31'), AUJ)).toBe('a_preparer');
    expect(categorieVingt(l(ajouterJours(AUJ, 31), '2027-12-31'), AUJ)).toBe('en_attente');
    expect(categorieVingt(l(ajouterJours(AUJ, -18), '2027-12-31'), AUJ)).toBe('ag_passee');
    expect(categorieVingt(l(AUJ, '2027-12-31'), AUJ)).toBe('ag_passee');
    expect(categorieVingt(l(ajouterJours(AUJ, -19), '2027-12-31'), AUJ)).toBe('urgence');
    expect(categorieVingt(l(ajouterJours(AUJ, -40), ajouterJours(AUJ, -1)), AUJ)).toBe('retard');
  });
});

describe('🔴 l’en-tête de bande : après le compteur, plus petit, visible replié et déplié (dans le <summary>)', () => {
  it('le composant commun et les deux écrans', () => {
    const b = readFileSync('app/(admin)/admin/(protected)/location/SuiviCartes.tsx', 'utf8');
    expect(b).toContain("data-vgp-compteur>{compteur}</span>\n          {fenetre !== undefined && <span className=\"vgp-fenetre\" style={STYLE_FENETRE} data-vgp-fenetre>{fenetre}</span>}{enTete}</summary>");
    expect(b).toContain("export const STYLE_FENETRE = { fontSize: '.8rem', fontWeight: 500, marginLeft: '.5rem' } as const;");
    expect(readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8')).toContain('seuilJours: d.seuilAlerteJours ?? seuilAlerteDuSuivi(config.cle as CleSuiviFenetre)');
    expect(readFileSync('app/lib/suivis/suiviAnnuelRepo.ts', 'utf8')).toContain('seuilAlerteJours: seuilAlerteDuSuivi(c, reglages)');
  });
});
