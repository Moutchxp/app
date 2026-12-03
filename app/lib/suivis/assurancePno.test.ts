import { REGLAGES_PAR_DEFAUT } from './reglagesSuivis';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CONFIG_ASSURANCE_PNO, configDuSuivi } from './configSuivis';
import { marqueSuivi, modelesProposesSuivi, refusModeleSuivi, texteModeleSuivi, texteRemerciementSuivi, avecInformation } from './modelesSuivis';
import { planAlertesSuivi, planRappelsSuivi } from './passagesSuivis';
import type { LigneEntretien } from '../location/suiviEntretien';

/**
 * ══ 🔴🔴 (Arno, 01/12/2026, 21h28 et 22h52) L4 — « ASSURANCE PNO » : une ligne par bien en gestion (vacant compris), au(x) propriétaire(s), la date du bloc
 * existant « Assurance PNO » du bien ; « Non » ou non renseignée : suivie quand même, en « Date à renseigner », sans rappel ; « Non » : « PNO déclarée absente ». ══
 */
const ADR = '2 rue _TEST PNO, 92300 LEVALLOIS-PERRET';
const J = '2026-12-01';
const ligne = (d: string | null, o: Partial<LigneEntretien> = {}): LigneEntretien => ({
  cle: '600-p40', lotId: 600, lotCle: 'W600', logement: ADR, pour: 'proprietaire', colocataires: ['_TEST Indivisaire'], realisations: [],
  locataire: { locataireId: 40, occupationId: 0, nom: '_TEST Propriétaire', emails: ['a.jorel+pno40@sansvisavis.com'], entree: null, telephones: ['06 00 00 00 40'] },
  proprietaires: [{ id: 40, nom: '_TEST Propriétaire', emails: ['a.jorel+pno40@sansvisavis.com'] }, { id: 41, nom: '_TEST Indivisaire', emails: ['a.jorel+pno41@sansvisavis.com'] }],
  echeances: [{ entretienId: 600, sorte: 'assurance_pno' as never, nom: null, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: false }], ...o,
});

describe('🔴🔴 la configuration « Assurance PNO »', () => {
  it('le propriétaire (rouge), J-15, saisie de la date anniversaire, Drive du bien « 1 Propriétaire › PNO › année »', () => {
    const c = CONFIG_ASSURANCE_PNO;
    expect([c.titre, c.destinataire, REGLAGES_PAR_DEFAUT[c.cle as 'assurance_pno'].joursAvant, c.saisieDate, c.ecranGestion, c.pagePleine]).toEqual(['Assurance PNO', 'proprietaire', 15, 'anniversaire', 'assurance_pno', '/admin/location/assurance-pno']);
    expect(c.cheminDrive({ sorte: 'assurance_pno', nom: null }, 2026)).toBe('1 Propriétaire › PNO › 2026');
    expect(configDuSuivi('assurance_pno')).toBe(c);
  });
});

describe('🔴🔴 la bibliothèque PNO : au propriétaire (clés « p_ »), courtoise et ferme, aucun article de loi', () => {
  it('les réserves par catégorie ; le message au propriétaire ; un modèle « locataire » refusé', () => {
    expect(modelesProposesSuivi('assurance_pno', 'depasse').map((m) => m.cle)).toEqual(['p_demande', 'p_depasse', 'p_depasse_2', 'p_depasse_n', 'p_appel_echange', 'p_appel_message']);
    expect(modelesProposesSuivi('assurance_pno', 'date_a_renseigner').map((m) => m.groupe)).toEqual(['Demande initiale', 'Suite à un appel', 'Suite à un appel']);
    expect(refusModeleSuivi('assurance_pno', 'rappel', 'alerte')).toContain('n’appartient pas à ce suivi');
    expect(refusModeleSuivi('assurance_pno', 'p_rappel', 'alerte')).toBeNull();
    for (const b of ['demande', 'rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n', 'appel_echange', 'appel_message'] as const) {
      const t = texteModeleSuivi('assurance_pno', `p_${b}`, { logement: ADR, echeance: b.startsWith('depasse') ? '2026-11-10' : '2026-12-10', aujourdhui: J, rang: 3 });
      expect(t.objet, b).toContain('PNO');
      expect(t.texte, b).not.toMatch(/article|loi n°|code civil/i);
      expect(t.texte, b).toMatch(/en réponse à ce mail|en simple réponse/);
    }
    expect(texteModeleSuivi('assurance_pno', 'p_demande', { logement: ADR, echeance: '2026-12-10', aujourdhui: J }).texte).toContain('une obligation pour le propriétaire d’un bien en copropriété');
    expect(texteRemerciementSuivi('assurance_pno', { logement: ADR, echeance: '2026-12-10', prochaine: '2027-12-10' }).objet).toBe(`Assurance PNO — attestation bien reçue, ${ADR}`);
    expect(avecInformation('assurance_pno')).toBe(false); // au propriétaire : un remerciement, pas d'« information »
  });
  it('la marque d’un envoi : un PROPRIÉTAIRE (jamais un locataire pour ce suivi)', () => {
    expect(marqueSuivi({ suivi: 'assurance_pno', lotId: 600, proprietaireId: 41, modele: 'p_rappel' })).toEqual({ suivi: 'assurance_pno', lotId: 600, proprietaireId: 41, modele: 'p_rappel' });
    expect(marqueSuivi({ suivi: 'assurance_pno', lotId: 600, locataireId: 7, modele: null })).toBeNull();
  });
});

describe('🔴🔴 les passages PNO : chaque propriétaire qui a une adresse ; jamais sans date ni sans propriétaire', () => {
  it('le rappel J-15 part à CHAQUE propriétaire (un mail chacun) ; sans adresse : ignoré et dit', () => {
    expect(planRappelsSuivi('assurance_pno', [ligne('2026-12-16')], J, new Set()).rappels.map((r) => [r.personne, r.a])).toEqual([['p40', ['a.jorel+pno40@sansvisavis.com']], ['p41', ['a.jorel+pno41@sansvisavis.com']]]);
    const sansAdresse = ligne('2026-12-16', { proprietaires: [{ id: 40, nom: '_TEST Propriétaire', emails: [] }] });
    expect(planRappelsSuivi('assurance_pno', [sansAdresse], J, new Set()).ignores.map((i) => i.motif)).toEqual(['adresse e-mail manquante']);
  });
  it('« Date à renseigner » (PNO « Non » ou non renseignée) : AUCUN rappel ; « Propriétaire à renseigner » : ni rappel ni alerte', () => {
    expect(planRappelsSuivi('assurance_pno', [ligne(null, { mentionSuivi: 'PNO déclarée absente' })], J, new Set()).rappels).toEqual([]);
    expect(planAlertesSuivi('assurance_pno', [ligne('2026-11-01', { sansDestinataire: true })], J, new Set())).toEqual([]);
    expect(planAlertesSuivi('assurance_pno', [ligne('2026-11-13')], J, new Set()).map((a) => [a.personne, a.rang, a.contacts.map((x) => x.nom)])).toEqual([['p40', 2, ['_TEST Propriétaire', '_TEST Indivisaire']]]);
  });
});

describe('🔴🔴 la base : la date du bloc existant, la ligne de chaque bien, la date saisie sur la ligne', () => {
  it('la source : chaque bien en gestion ; la date seulement si « Oui » ; « PNO déclarée absente » si « Non » ; Drive du bien (clés r:/pr:/y:)', () => {
    const r = readFileSync('app/lib/suivis/suiviAnnuelRepo.ts', 'utf8') + readFileSync('app/lib/suivis/suiviAnnuelDriveRepo.ts', 'utf8');
    expect(r).toContain("CASE WHEN lo.assurance_pno IS TRUE THEN lo.pno_date_anniversaire::text END AS ref");
    expect(r).toContain("...(c === 'assurance_pno' && r.pno === false ? { mention: 'PNO déclarée absente' } : {})");
    expect(r).toContain("const n6 = `r:${o.lotId}:1`; const n7 = `pr:${o.lotId}:${c === 'assurance_pno' ? 0 : 1}`;");
  });
  it('la date saisie sur la ligne : seulement si vide ; « Assurance PNO » passe à « Oui » (dit au journal) ; périodicité 1 à 120', () => {
    const r = readFileSync('app/lib/suivis/suiviAnnuelRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(r).toContain("UPDATE gestion_annuaire_lot SET assurance_pno = true, pno_date_anniversaire = $2::date, pno_periodicite_mois = $3 WHERE id = $1");
    expect(r).toContain('elle se modifie dans le formulaire du bien. Rien n’est enregistré.');
    expect(r).toContain("(Assurance PNO : ${b.pno === false ? 'Non' : 'non renseignée'} → Oui)");
  });
});
