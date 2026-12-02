import { describe, expect, it } from 'vitest';
import { biensEnAttenteTf, brouillonDuModeleSuivi } from './MailEntretien';
import type { LigneEntretien } from '../../../../lib/location/suiviEntretien';
import type { BrouillonEcran } from '../gestion/Redaction';

/**
 * ══ 🔴🔴 (Arno, 02/12/2026, 10h42 — 3a et « a ») UN MAIL TAXE FONCIÈRE ENVOYÉ À LA MAIN depuis une ligne « liste tous les biens en attente de ce propriétaire,
 * avec la conversation rattachée à chacun » ; l'année choisie dans la fenêtre (2026 comprise). ══
 */
const ligne = (lotId: number, logement: string, proprietaires: number[], o: { vacant?: boolean; recue?: string } = {}): LigneEntretien => ({
  cle: `${lotId}-p${proprietaires[0]}`, lotId, lotCle: `W${lotId}`, logement, pour: 'proprietaire', colocataires: [],
  locataire: { locataireId: proprietaires[0], occupationId: 0, nom: '_TEST P', emails: ['a.jorel+tf@sansvisavis.com'], entree: null, telephones: [] },
  proprietaires: proprietaires.map((id) => ({ id, nom: `_TEST P${id}`, emails: [`a.jorel+tf${id}@sansvisavis.com`] })),
  echeances: [{ entretienId: lotId, sorte: 'chaudiere', nom: null, dateAnniversaire: '2027-10-15', periodiciteMois: 12, issueDUneRealisation: false, statutImpose: 'alerte' }],
  realisations: o.recue === undefined ? [] : [{ id: 1, sorte: 'chaudiere', nom: null, dateAnniversaire: o.recue, dateRealisation: '2027-09-20', periodiciteMois: 12, nouvelleDate: '', factureNom: 'avis.pdf', facturePieceId: 1, saisiLe: '', saisiPar: '' }],
  ...(o.vacant === true ? { contacts: { locataires: [], proprietaires: [], vacant: true } as never } : {}),
});

describe('🔴🔴 {liste} : tous les biens en attente du propriétaire, le bien de la ligne en tête', () => {
  const a = ligne(10, '1 rue _TEST A', [5]);
  const b = ligne(11, '2 rue _TEST B', [5, 6], { vacant: true });
  const c = ligne(12, '3 rue _TEST C', [5], { recue: '2027-10-15' });
  const d = ligne(13, '4 rue _TEST D', [7]);
  it('ses biens (titulaire ou indivision), sans ceux dont l’avis de l’année est reçu, ni ceux d’un autre propriétaire ; « vacant »', () => {
    expect(biensEnAttenteTf(a, [a, b, c, d], 5, 2027)).toEqual([{ lotId: 10, logement: '1 rue _TEST A' }, { lotId: 11, logement: '2 rue _TEST B', vacant: true }]);
    // « a » : pour 2026, l'avis 2027 reçu ne compte pas
    expect(biensEnAttenteTf(a, [a, b, c, d], 5, 2026).map((x) => x.lotId)).toEqual([10, 11, 12]);
    // le copropriétaire reçoit le sien : ses seuls biens
    expect(biensEnAttenteTf(b, [a, b, c, d], 6, 2027).map((x) => x.lotId)).toEqual([11]);
  });
  it('le brouillon : un destinataire, le texte avec la liste et l’année, la marque porte l’année et les AUTRES biens (le serveur les relit)', () => {
    const base = { id: null, a: [], cc: [], cci: [], objet: '', corps: '', cibles: [] } as unknown as BrouillonEcran;
    const biens = biensEnAttenteTf(a, [a, b, c, d], 5, 2026);
    const x = brouillonDuModeleSuivi(base, a, 'taxe_fonciere', 'p_demande', '2027-09-20', { texte: null, html: null }, undefined, { proprietaireId: 5, emails: ['a.jorel+tf5@sansvisavis.com'] },
      { biens, annee: 2026 });
    expect(x.a).toEqual(['a.jorel+tf5@sansvisavis.com']);
    expect(x.objet).toBe('Taxe foncière 2026 — vos biens en gestion');
    expect(x.corps).toContain('— 1 rue _TEST A\n— 2 rue _TEST B (actuellement vacant)\n— 3 rue _TEST C');
    expect(x.corps).toContain('lorsque le bien est loué');
    expect(x.entretien).toEqual({ lotId: 10, proprietaireId: 5, modele: 'p_demande', suivi: 'taxe_fonciere', annee: 2026, lotIds: [11, 12] });
  });
});
