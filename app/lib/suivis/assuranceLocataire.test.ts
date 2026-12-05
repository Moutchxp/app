import { REGLAGES_PAR_DEFAUT } from './reglagesSuivis';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CONFIG_ASSURANCE_LOCATAIRE, configDuSuivi } from './configSuivis';
import {
  libelleModeleSuivi, marqueSuivi, modeleDuRangSuivi, modeleSuiteAppelSuivi, modelesProposesSuivi, refusModeleSuivi, texteInformationSuivi, texteModeleSuivi, texteRemerciementSuivi,
} from './modelesSuivis';
import { mailAlerteSuivi, planAlertesSuivi, planRappelsSuivi, cleTraceRappelSuivi } from './passagesSuivis';
import type { LigneEntretien } from '../location/suiviEntretien';

/**
 * ══ 🔴🔴 (Arno, 01/12/2026, 21h28 et 21h48) L2 — « ASSURANCE LOCATAIRE », PREMIÈRE CONFIGURATION NOUVELLE DU MOTEUR COMMUN ═══════════════════════════════
 */
const ADR = '1 rue _TEST Assurance, 92300 LEVALLOIS-PERRET';
const J = '2026-12-01';
const ligne = (o: Partial<LigneEntretien> & { d: string | null; issue?: boolean }): LigneEntretien => ({
  cle: '548-593', lotId: 548, lotCle: 'W548', logement: ADR, colocataires: [], realisations: [],
  locataire: { locataireId: 593, occupationId: 77, nom: '_TEST Locataire', emails: ['a.jorel+al@sansvisavis.com'], entree: '2019-12-10', telephones: ['06 00 00 00 01'] },
  echeances: [{ entretienId: 77, sorte: 'assurance_locataire' as never, nom: null, dateAnniversaire: o.d, periodiciteMois: 12, issueDUneRealisation: o.issue ?? false }], ...o,
});

describe('🔴🔴 la configuration « Assurance locataire »', () => {
  it('nom, destinataire (le locataire, vert), J-15, écran et page, Drive du bail, saisie de la date d’entrée', () => {
    const c = CONFIG_ASSURANCE_LOCATAIRE;
    expect([c.titre, c.destinataire, c.regles, c.ecranGestion, c.pagePleine, c.saisieDate]).toEqual(['Assurance locataire', 'locataire',
      { joursAlerte: 15 }, 'assurance_locataire', '/admin/location/assurance-locataire', 'entree']);
    // 🔴 (03/12/2026) J-15 et les alertes tous les 15 jours : les réglages par défaut du suivi (Paramètres › Suivis)
    expect([REGLAGES_PAR_DEFAUT.assurance_locataire.joursAvant, REGLAGES_PAR_DEFAUT.assurance_locataire.cadenceAlerteJours]).toEqual([15, 15]);
    expect(c.cheminDrive({ sorte: 'assurance_locataire', nom: null }, 2026)).toBe('5 Assurances › Assurance habitation › 2026');
    expect(c.titresCategories).toEqual({ depasse: 'Dépassé', alerte: 'Alerte / À faire', a_venir: 'À venir', date_a_renseigner: 'Date à renseigner', a_jour: 'À jour' });
    // la prochaine échéance après un justificatif : l'occurrence suivante de la date anniversaire (elle ne bouge pas)
    expect(c.prochaineEcheance({ sorte: 'x', nom: null, dateAnniversaire: '2026-12-10', periodiciteMois: 12 }, '2026-11-25')).toBe('2027-12-10');
    expect(configDuSuivi('assurance_locataire')).toBe(c);
    expect(configDuSuivi('inconnu')).toBeNull();
  });
});

describe('🔴🔴 la bibliothèque : réserves par catégorie, textes adaptés (courtois et ferme, aucun article de loi)', () => {
  it('« Demande initiale » et « Suite à un appel » partout ; « Rappels » en Alerte et À venir ; « Urgence » en Dépassé seulement', () => {
    const groupes = (c: Parameters<typeof modelesProposesSuivi>[1]) => [...new Set(modelesProposesSuivi('assurance_locataire', c).map((m) => m.groupe))];
    expect(groupes('alerte')).toEqual(['Demande initiale', 'Rappels — date non dépassée', 'Suite à un appel']);
    expect(groupes('a_venir')).toEqual(['Demande initiale', 'Rappels — date non dépassée', 'Suite à un appel']);
    expect(groupes('depasse')).toEqual(['Demande initiale', 'Urgence — date dépassée', 'Suite à un appel']);
    expect(groupes('date_a_renseigner')).toEqual(['Demande initiale', 'Suite à un appel']);
    expect(groupes('a_jour')).toEqual(['Demande initiale', 'Suite à un appel']);
    expect(modelesProposesSuivi('assurance_locataire', 'depasse').map((m) => m.libelle)).toEqual(['Demande d’attestation d’assurance habitation',
      'Attestation non reçue — urgence', '2e relance — attestation non reçue', 'Relance n°… — attestation toujours non reçue', 'Suite à appel — échange', 'Suite à appel — message laissé']);
  });
  it('les textes : l’obligation, les risques en cas de sinistre, la date anniversaire, l’attestation en réponse ; aucun article de loi', () => {
    for (const cle of ['demande', 'rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n', 'appel_echange', 'appel_message'] as const) {
      const t = texteModeleSuivi('assurance_locataire', cle, { logement: ADR, echeance: cle.startsWith('depasse') ? '2026-11-10' : '2026-12-10', aujourdhui: J, rang: 3 });
      expect(t.objet, cle).toContain(ADR);
      expect(`${t.objet} ${t.texte}`, cle).toMatch(/assurance habitation/i);
      expect(t.texte, cle).not.toMatch(/article|loi n°|code civil/i);
      expect(t.texte, cle).toMatch(/réponse à ce mail|en simple réponse|nous la transmettre/);
    }
    expect(texteModeleSuivi('assurance_locataire', 'rappel', { logement: ADR, echeance: '2026-12-10', aujourdhui: J })).toEqual({
      objet: `Rappel — attestation d’assurance habitation avant le 10/12/2026 — ${ADR}`,
      texte: [`Votre assurance habitation pour le logement situé ${ADR} arrive à sa date anniversaire le 10/12/2026.`,
        'Comme chaque année, nous vous remercions de nous transmettre, en réponse à ce mail, l’attestation d’assurance habitation qui couvre la nouvelle période.',
        'Pour rappel, être assuré pour les risques locatifs est une obligation du locataire pendant toute la durée du bail. En cas de sinistre sans assurance, les dommages causés au logement, à l’immeuble ou à vos voisins resteraient à votre charge.',
        'Nous vous remercions par avance de votre retour.'].join('\n\n') });
    expect(texteModeleSuivi('assurance_locataire', 'depasse_2', { logement: ADR, echeance: '2026-11-10', aujourdhui: J }).texte).toContain('dépassée depuis le 10/11/2026, soit 21 jours');
    expect(texteModeleSuivi('assurance_locataire', 'depasse_n', { logement: ADR, echeance: '2026-11-10', aujourdhui: J, rang: 4 }).objet).toBe(`Relance n°4 — attestation d’assurance habitation toujours non reçue — ${ADR}`);
    expect(texteRemerciementSuivi('assurance_locataire', { logement: ADR, echeance: '2026-12-10', prochaine: '2027-12-10' }).texte).toContain('le 10/12/2027');
    expect(texteInformationSuivi('assurance_locataire', { logement: ADR, echeance: '2026-12-10', prochaine: '2027-12-10' })?.objet).toBe(`Votre bien ${ADR} — attestation d’assurance du locataire reçue`);
  });
  it('le serveur : un modèle d’une autre réserve, ou d’un autre suivi, est refusé ; le message libre passe toujours', () => {
    expect(refusModeleSuivi('assurance_locataire', null, 'depasse')).toBeNull();
    expect(refusModeleSuivi('assurance_locataire', 'demande', 'a_jour')).toBeNull();
    expect(refusModeleSuivi('assurance_locataire', 'rappel', 'depasse')).toContain('« Urgence — date dépassée »');
    expect(refusModeleSuivi('assurance_locataire', 'depasse', 'alerte')).toContain('n’est pas dépassée');
    expect(refusModeleSuivi('assurance_locataire', 'p_rappel', 'alerte')).toContain('n’appartient pas à ce suivi');
    expect(libelleModeleSuivi('assurance_locataire', 'relance')).toBe('Relance — attestation à transmettre');
    expect(libelleModeleSuivi('assurance_locataire', null)).toBe('Message libre');
    expect([modeleSuiteAppelSuivi('assurance_locataire', 'joint'), modeleSuiteAppelSuivi('assurance_locataire', 'messagerie'), modeleSuiteAppelSuivi('assurance_locataire', 'injoignable')])
      .toEqual(['appel_echange', 'appel_message', null]);
    expect([1, 2, 3, 7].map((r) => modeleDuRangSuivi('assurance_locataire', r))).toEqual(['depasse', 'depasse_2', 'depasse_n', 'depasse_n']);
  });
  it('la marque d’un envoi : le suivi, le bien, LE locataire (jamais un propriétaire pour ce suivi), le modèle du suivi', () => {
    expect(marqueSuivi({ suivi: 'assurance_locataire', lotId: 548, locataireId: 593, modele: 'rappel' })).toEqual({ suivi: 'assurance_locataire', lotId: 548, locataireId: 593, modele: 'rappel' });
    expect(marqueSuivi({ suivi: 'assurance_locataire', lotId: 548, proprietaireId: 9, modele: null })).toBeNull();
    expect(marqueSuivi({ suivi: 'assurance_locataire', lotId: 548, locataireId: 593, modele: 'p_rappel' })?.modele).toBeNull();
    expect(marqueSuivi({ lotId: 548, locataireId: 593 })).toBeNull(); // la marque des Entretiens : pas un suivi annuel
  });
});

describe('🔴🔴 les passages : le rappel à J-15, l’alerte interne au passage en dépassé puis tous les 15 jours', () => {
  it('le rappel part le jour J-15 (au jour ouvré), une fois par échéance ; jamais sans adresse ; jamais pour une date dépassée', () => {
    const l = ligne({ d: '2026-12-16' });
    expect(planRappelsSuivi('assurance_locataire', [l], J, new Set()).rappels.map((r) => [r.personne, r.echeance, r.a])).toEqual([['593', '2026-12-16', ['a.jorel+al@sansvisavis.com']]]);
    expect(planRappelsSuivi('assurance_locataire', [ligne({ d: '2026-12-18' })], J, new Set()).rappels).toEqual([]); // J-17 : pas encore
    expect(planRappelsSuivi('assurance_locataire', [l], J, new Set([cleTraceRappelSuivi('assurance_locataire', 548, '593', '2026-12-16')])).rappels).toEqual([]);
    expect(planRappelsSuivi('assurance_locataire', [{ ...l, locataire: { ...l.locataire, emails: [] } }], J, new Set()).ignores.map((i) => i.motif)).toEqual(['adresse e-mail manquante']);
    expect(planRappelsSuivi('assurance_locataire', [ligne({ d: '2026-11-20' })], J, new Set()).rappels).toEqual([]);
  });
  it('l’alerte : rang 1 au lendemain ouvré de l’échéance, rang 2 quinze jours plus tard ; l’objet porte le nom du suivi ; « [RECETTE] » en recette', () => {
    const a = planAlertesSuivi('assurance_locataire', [ligne({ d: '2026-11-13' })], J, new Set());
    expect(a.map((x) => [x.rang, x.joursRetard])).toEqual([[2, 18]]);
    const m = mailAlerteSuivi('assurance_locataire', a[0], { base: 'http://localhost:3000', historique: { mails: [], appels: [], alertes: [] }, recette: true });
    expect(m.objet).toBe(`[RECETTE] Assurance locataire — dépassé — ${ADR} — relance n°2`);
    expect(m.texte).toContain('/admin/gestion?ecran=assurance_locataire&entretienMail=548-593&entretienRang=2');
    expect(planAlertesSuivi('assurance_locataire', [ligne({ d: '2026-12-10' })], J, new Set())).toEqual([]);
  });
});

describe('🔴🔴 la base : la date d’entrée n’écrase jamais une date existante ; le moteur commun, pas une copie', () => {
  it('l’occupation et le bail sont écrits SEULEMENT s’ils sont vides, au journal ; une date future est refusée', () => {
    const r = readFileSync('app/lib/suivis/suiviAnnuelRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(r).toContain("UPDATE gestion_annuaire_occupation SET entree = $2::date WHERE id = $1 AND entree IS NULL");
    expect(r).toContain("UPDATE gestion_bail SET entree = $2::date, modifie_le = now() WHERE id = $1 AND entree IS NULL");
    expect(r).toContain('elle n’est jamais remplacée d’ici');
    expect(r).toContain("'location_assurance_locataire_date_entree'");
    expect(r).toContain('La date d’entrée ne peut pas être dans le futur.');
  });
  it('l’écran, la boîte annexe, les passages et le Drive sont ceux des Entretiens (le moteur commun) ; aucune copie de l’écran', () => {
    expect(readFileSync('app/(admin)/admin/(protected)/location/EntretiensPage.tsx', 'utf8')).toContain('<EcranEntretiens api="/api/admin/location" config={config}');
    expect(readFileSync('app/(admin)/admin/(protected)/location/assurance-locataire/page.tsx', 'utf8')).toContain('<PageSuivi suivi="assurance_locataire" />');
    const repo = readFileSync('app/lib/suivis/suiviAnnuelRepo.ts', 'utf8');
    expect(repo).toContain('boiteDesLignes(lignes,');
    const drive = readFileSync('app/lib/suivis/suiviAnnuelDriveRepo.ts', 'utf8'); // 🔴 (L7) le Drive à part : « server-only », hors de portée des commandes
    expect(drive).toContain('niveauxSousDossier(');
    expect(drive).toContain('deposerCopieDansDossier(');
    expect(readFileSync('app/(admin)/api/admin/gestion/envois/route-logique.ts', 'utf8')).toContain('const suiviAnnuel = marqueSuivi(corps.entretien);');
  });
});
