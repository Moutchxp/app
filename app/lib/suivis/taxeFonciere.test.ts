import { describe, expect, it } from 'vitest';
import { CONFIG_TAXE_FONCIERE, configDuSuivi, quinzeOctobreProchain } from './configSuivis';
import { marqueSuivi, modeleDuRangSuivi, modelesProposesSuivi, refusModeleSuivi, texteModeleSuivi, texteRemerciementSuivi, titreReserveSuivi } from './modelesSuivis';
import { mailAlerteSuivi, planAlertesSuivi } from './passagesSuivis';
import type { LigneEntretien } from '../location/suiviEntretien';

/**
 * ══ 🔴🔴 (Arno, 01/12/2026, 21h28) L5 — « TAXE FONCIÈRE » : « On ne fait pas les mêmes relances pour obtenir une taxe foncière que pour obtenir un justificatif
 * d'assurance. » Ton simple et courtois, AUCUNE notion de risque, d'urgence ni de responsabilité ; la copie de l'avis de l'année pour le dossier du bien ;
 * « Urgence » devient « Relance » : nouvelle demande, toujours sans pression. ══
 */
const ADR = '3 rue _TEST Taxe, 92300 LEVALLOIS-PERRET';
const J = '2026-12-01';
const BASES = ['demande', 'rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n', 'appel_echange', 'appel_message'] as const;

describe('🔴🔴 la configuration « Taxe foncière »', () => {
  it('au propriétaire (rouge), alerte à 30 jours (le 15/09), sa date du formulaire du bien, Drive « 1 Propriétaire › Taxe foncière › année », le 15/10 proposé', () => {
    const c = CONFIG_TAXE_FONCIERE;
    expect([c.titre, c.destinataire, c.regles.joursAlerte, c.saisieDate, c.ecranGestion, c.pagePleine, c.parametreLecture]).toEqual(['Taxe foncière', 'proprietaire', 30, 'anniversaire',
      'taxe_fonciere', '/admin/location/taxe-fonciere', 'suiviTaxeFonciere']);
    expect(c.cheminDrive({ sorte: 'taxe_fonciere', nom: null }, 2026)).toBe('1 Propriétaire › Taxe foncière › 2026');
    expect(c.textes.legendeJustificatif).toBe('Justificatif (copie de l’avis de taxe foncière) *');
    expect(configDuSuivi('taxe_fonciere')).toBe(c);
    expect(quinzeOctobreProchain(new Date('2026-12-01T09:00:00Z'))).toBe('2027-10-15');
  });
});

describe('🔴🔴 (Arno, 02/12/2026, 10h22) la bibliothèque : « Mail du 15 septembre », « Relance », « Relance — avis toujours attendu » ; textes EXACTS', () => {
  const LISTE = [{ logement: ADR }, { logement: '8 avenue _TEST Deux, 75017 PARIS' }];
  it('les réserves : « Mail du 15 septembre » et « Suite à un appel » partout ; « Relance » en Alerte ; « Relance — avis toujours attendu » en Dépassé', () => {
    expect(modelesProposesSuivi('taxe_fonciere', 'alerte').map((m) => [m.groupe, m.libelle])).toEqual([
      ['Mail du 15 septembre', 'Mail du 15 septembre'], ['Relance', 'Relance — taxe foncière'],
      ['Suite à un appel', 'Suite à appel — échange'], ['Suite à un appel', 'Suite à appel — message laissé']]);
    expect(modelesProposesSuivi('taxe_fonciere', 'depasse').map((m) => [m.groupe, m.libelle])).toEqual([
      ['Mail du 15 septembre', 'Mail du 15 septembre'], ['Relance — avis toujours attendu', 'Relance — avis toujours attendu'],
      ['Suite à un appel', 'Suite à appel — échange'], ['Suite à un appel', 'Suite à appel — message laissé']]);
    expect(modelesProposesSuivi('taxe_fonciere', 'a_jour').map((m) => m.groupe)).toEqual(['Mail du 15 septembre', 'Suite à un appel', 'Suite à un appel']);
    expect(titreReserveSuivi('taxe_fonciere', 'urgence')).toBe('Relance — avis toujours attendu');
    expect(refusModeleSuivi('taxe_fonciere', 'p_rappel', 'depasse')).toContain('« Relance — avis toujours attendu »');
    expect(refusModeleSuivi('taxe_fonciere', 'p_depasse_2', 'depasse')).not.toBeNull();
    expect(refusModeleSuivi('taxe_fonciere', 'p_demande', 'a_jour')).toBeNull();
    expect(modeleDuRangSuivi('taxe_fonciere', 4)).toBe('p_depasse');
  });
  it('« Mail du 15 septembre » : le texte exact, {année}, {liste}', () => {
    expect(texteModeleSuivi('taxe_fonciere', 'p_demande', { logement: ADR, echeance: '2027-10-15', aujourdhui: '2027-09-15', biens: LISTE })).toEqual({
      objet: 'Taxe foncière 2027 — vos biens en gestion',
      texte: ['Comme chaque année à cette période, vous avez reçu, ou allez prochainement recevoir, votre avis de taxe foncière 2027.',
        'Afin d’assurer une gestion rigoureuse de votre patrimoine, nous vous remercions de bien vouloir nous transmettre une copie de l’avis concernant le ou les biens dont nous assurons la gestion pour votre compte :',
        `— ${ADR}\n— 8 avenue _TEST Deux, 75017 PARIS`,
        'Cet avis nous permet de récupérer auprès de votre locataire la part qui lui revient : la taxe d’enlèvement des ordures ménagères (TEOM), qui figure sur votre avis de taxe foncière.',
        'Il vous suffit de nous l’adresser en réponse à ce mail, si possible avant le 15 octobre 2027. Si un même avis regroupe plusieurs biens, une seule copie suffit.',
        'Nous vous remercions par avance et restons à votre disposition pour tout complément d’information.'].join('\n\n') });
    // « a » : l'année choisie dans la fenêtre (2026)
    expect(texteModeleSuivi('taxe_fonciere', 'p_demande', { logement: ADR, echeance: '2027-10-15', aujourdhui: J, annee: 2026 }).objet).toBe('Taxe foncière 2026 — vos biens en gestion');
  });
  it('« Relance — taxe foncière » et « Relance — avis toujours attendu » : les textes exacts', () => {
    expect(texteModeleSuivi('taxe_fonciere', 'p_rappel', { logement: ADR, echeance: '2027-10-15', aujourdhui: '2027-09-30' })).toEqual({
      objet: 'Taxe foncière 2027 — petit rappel',
      texte: ['Nous nous permettons de revenir vers vous au sujet de votre avis de taxe foncière 2027, pour le ou les biens suivants :', `— ${ADR}`,
        'Si vous l’avez déjà reçu, il vous suffit de nous en transmettre une copie en réponse à ce mail. Nous pourrons ainsi refacturer à votre locataire la TEOM qui lui revient, au bénéfice de votre gestion.',
        'Nous vous remercions de votre aide et restons à votre disposition.'].join('\n\n') });
    expect(texteModeleSuivi('taxe_fonciere', 'p_depasse', { logement: ADR, echeance: '2027-10-15', aujourdhui: '2027-10-20', biens: LISTE })).toEqual({
      objet: 'Taxe foncière 2027 — avis toujours attendu',
      texte: ['Sauf erreur de notre part, nous n’avons pas encore reçu la copie de votre avis de taxe foncière 2027 pour le ou les biens suivants :',
        `— ${ADR}\n— 8 avenue _TEST Deux, 75017 PARIS`,
        'Nous vous serions reconnaissants de bien vouloir nous la transmettre dès que possible, afin que nous puissions procéder à la régularisation de la TEOM auprès de votre locataire.',
        'Si vous rencontrez la moindre difficulté pour accéder à votre avis (par exemple dans votre espace impots.gouv.fr), n’hésitez pas à nous le signaler : nous vous accompagnerons volontiers.',
        'Nous vous remercions pour votre confiance.'].join('\n\n') });
  });
  it('bien vacant : « (actuellement vacant) » après l’adresse ; la phrase de la TEOM « … la part qui revient à votre locataire lorsque le bien est loué »', () => {
    const biens = [{ logement: ADR, vacant: true }];
    const d = texteModeleSuivi('taxe_fonciere', 'p_demande', { logement: ADR, echeance: '2027-10-15', aujourdhui: '2027-09-15', biens }).texte;
    expect(d).toContain(`— ${ADR} (actuellement vacant)`);
    expect(d).toContain('Cet avis nous permet de récupérer la part qui revient à votre locataire lorsque le bien est loué : la taxe d’enlèvement des ordures ménagères (TEOM), qui figure sur votre avis de taxe foncière.');
    expect(texteModeleSuivi('taxe_fonciere', 'p_rappel', { logement: ADR, echeance: '2027-10-15', aujourdhui: '2027-09-30', biens }).texte).toContain('la part qui revient à votre locataire lorsque le bien est loué');
    expect(texteModeleSuivi('taxe_fonciere', 'p_depasse', { logement: ADR, echeance: '2027-10-15', aujourdhui: '2027-10-20', biens }).texte).toContain('la part qui revient à votre locataire lorsque le bien est loué');
  });
  it('aucun reproche, aucune notion de risque ; « Suite à un appel » liste les biens', () => {
    for (const b of BASES) {
      const t = texteModeleSuivi('taxe_fonciere', `p_${b}`, { logement: ADR, echeance: '2027-10-15', aujourdhui: J, rang: 4, biens: LISTE });
      expect(`${t.objet}\n${t.texte}`, b).not.toMatch(/risque|sinistre|responsab|urgen|sans délai|sous huit jours|obligat|pénalit|article|loi n°|retard/i);
    }
    expect(texteModeleSuivi('taxe_fonciere', 'p_appel_echange', { logement: ADR, echeance: '2027-10-15', aujourdhui: J, biens: LISTE }).texte).toContain(`pour les biens suivants :\n— ${ADR}`);
    expect(texteModeleSuivi('taxe_fonciere', 'p_appel_message', { logement: ADR, echeance: '2027-10-15', aujourdhui: J }).texte).toContain(`pour le bien situé ${ADR}.`);
    expect(texteRemerciementSuivi('taxe_fonciere', { logement: ADR, echeance: '2026-10-15', prochaine: '2027-10-15' }).texte).toContain('vers le 15/10/2027');
  });
  it('la marque : les autres biens, seulement pour la taxe foncière au propriétaire', () => {
    expect(marqueSuivi({ suivi: 'taxe_fonciere', lotId: 7, proprietaireId: 3, modele: 'p_demande', lotIds: [8, 9, 7, 'x', 8] })).toEqual({ suivi: 'taxe_fonciere', lotId: 7, proprietaireId: 3, modele: 'p_demande', lotIds: [8, 9] });
    expect(marqueSuivi({ suivi: 'assurance_pno', lotId: 7, proprietaireId: 3, modele: null, lotIds: [8] })).toEqual({ suivi: 'assurance_pno', lotId: 7, proprietaireId: 3, modele: null });
  });
  it('l’alerte interne (au service gestion) dit l’avis non reçu, sans parler d’attestation', () => {
    const l = { cle: '700-p50', lotId: 700, lotCle: 'W700', logement: ADR, pour: 'proprietaire', colocataires: [], realisations: [],
      locataire: { locataireId: 50, occupationId: 0, nom: '_TEST P', emails: ['a.jorel+tf@sansvisavis.com'], entree: null, telephones: [] },
      proprietaires: [{ id: 50, nom: '_TEST P', emails: ['a.jorel+tf@sansvisavis.com'] }],
      echeances: [{ entretienId: 700, sorte: 'taxe_fonciere', nom: null, dateAnniversaire: '2026-10-15', periodiciteMois: 12, issueDUneRealisation: false }] } as unknown as LigneEntretien;
    const a = planAlertesSuivi('taxe_fonciere', [l], J, new Set());
    const m = mailAlerteSuivi('taxe_fonciere', a[0], { base: 'http://localhost:3000', historique: { mails: [], appels: [], alertes: [] }, recette: false });
    expect(m.objet).toBe(`Taxe foncière — dépassé — ${ADR} — relance n°3`); // rangs : 16/10, 02/11 (31/10 un samedi), 17/11 ; le 4e le 02/12
    expect(m.texte).toContain('la copie de l’avis de taxe foncière n’est pas reçue');
    expect(m.texte).not.toContain('attestation');
  });
});
