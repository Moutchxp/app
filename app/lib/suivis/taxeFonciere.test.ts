import { describe, expect, it } from 'vitest';
import { CONFIG_TAXE_FONCIERE, configDuSuivi, quinzeOctobreProchain } from './configSuivis';
import { modelesProposesSuivi, refusModeleSuivi, texteModeleSuivi, texteRemerciementSuivi, titreReserveSuivi } from './modelesSuivis';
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
  it('au propriétaire (rouge), J-15, sa date du formulaire du bien, Drive « 1 Propriétaire › Taxe foncière › année », le 15/10 proposé', () => {
    const c = CONFIG_TAXE_FONCIERE;
    expect([c.titre, c.destinataire, c.regles.joursRappel, c.saisieDate, c.ecranGestion, c.pagePleine, c.parametreLecture]).toEqual(['Taxe foncière', 'proprietaire', 15, 'anniversaire',
      'taxe_fonciere', '/admin/location/taxe-fonciere', 'suiviTaxeFonciere']);
    expect(c.cheminDrive({ sorte: 'taxe_fonciere', nom: null }, 2026)).toBe('1 Propriétaire › Taxe foncière › 2026');
    expect(c.textes.legendeJustificatif).toBe('Justificatif (copie de l’avis de taxe foncière) *');
    expect(configDuSuivi('taxe_fonciere')).toBe(c);
    expect(quinzeOctobreProchain(new Date('2026-12-01T09:00:00Z'))).toBe('2027-10-15');
  });
});

describe('🔴🔴 la bibliothèque : « Relance » à la place d’« Urgence » ; aucun risque, aucune urgence, aucune responsabilité', () => {
  it('« Relance » en « Dépassé » ; les autres réserves comme les autres suivis', () => {
    expect(titreReserveSuivi('taxe_fonciere', 'urgence')).toBe('Relance');
    expect([...new Set(modelesProposesSuivi('taxe_fonciere', 'depasse').map((m) => m.groupe))]).toEqual(['Demande initiale', 'Relance', 'Suite à un appel']);
    expect(modelesProposesSuivi('taxe_fonciere', 'depasse').filter((m) => m.groupe === 'Relance').map((m) => m.libelle))
      .toEqual(['Nouvelle demande — avis de taxe foncière', '2e demande — avis de taxe foncière', 'Demande n°… — avis de taxe foncière']);
    expect(refusModeleSuivi('taxe_fonciere', 'p_rappel', 'depasse')).toContain('« Relance »');
  });
  it('chaque texte : la copie de l’avis de l’année, en réponse au mail ; jamais risque, sinistre, responsabilité, urgence, délai, obligation ; aucun article de loi', () => {
    for (const b of BASES) {
      const t = texteModeleSuivi('taxe_fonciere', `p_${b}`, { logement: ADR, echeance: b.startsWith('depasse') ? '2026-10-15' : '2026-12-15', aujourdhui: J, rang: 4 });
      const tout = `${t.objet}\n${t.texte}`;
      expect(tout, b).toMatch(/avis de taxe foncière 2026/);
      expect(tout, b).toMatch(/en réponse à ce mail|en simple réponse/);
      expect(tout, b).not.toMatch(/risque|sinistre|responsab|urgen|sans délai|sous huit jours|obligat|pénalit|article|loi n°/i);
    }
    expect(texteModeleSuivi('taxe_fonciere', 'p_demande', { logement: ADR, echeance: '2027-10-15', aujourdhui: J })).toEqual({
      objet: `Taxe foncière 2027 — copie de l’avis pour le dossier de votre bien — ${ADR}`,
      texte: [`Dans le cadre de la gestion de votre bien situé ${ADR}, nous conservons chaque année une copie de l’avis de taxe foncière dans le dossier du bien.`,
        'Pourriez-vous nous transmettre, en réponse à ce mail, une copie de votre avis de taxe foncière 2027 ? Une photo ou un scan lisible suffit.',
        'Nous vous remercions par avance et restons à votre disposition pour tout complément d’information.'].join('\n\n') });
    expect(texteRemerciementSuivi('taxe_fonciere', { logement: ADR, echeance: '2026-10-15', prochaine: '2027-10-15' }).texte).toContain('vers le 15/10/2027');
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
