import { describe, expect, it } from 'vitest';
import { catalogueDuSuivi, champsDeFusion, gabaritDepuisCode, rendreGabarit, texteDuModele, valeursDesChamps, type DonneesTexte } from './modelesMail';
import { ajouterJours } from './moteurSuivi';
import { echeancesDuModele, type CleModeleEntretien } from '../location/mailEntretien';
import type { EcheanceEntretien } from '../location/suiviEntretien';
import type { CleSuiviReglable } from './reglagesSuivis';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026, 2a) LES MODÈLES D'ORIGINE : NON modifiés, EXACTEMENT le texte du code ; leur gabarit à champs de fusion, rempli avec les mêmes
 * données (dans la variante de leur réserve), redonne ce texte mot pour mot. ══
 */
const SUIVIS: CleSuiviReglable[] = ['entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'];
const donnees = (s: CleSuiviReglable, cle: string, reserve: string): DonneesTexte => {
  const echeance = '2027-05-20';
  const aujourdhui = reserve === 'urgence' ? ajouterJours(echeance, 23) : '2027-04-10';
  const sansDate = cle === 'p_demande' || cle === 'p_info_echange' || cle === 'p_info_message';
  const e: EcheanceEntretien = { entretienId: 4, sorte: 'chaudiere', nom: null, dateAnniversaire: sansDate ? null : echeance, periodiciteMois: 12, issueDUneRealisation: false };
  return s === 'entretiens'
    ? { logement: '12 rue _TEST, 92300 Levallois-Perret', aujourdhui, rang: 4, echeances: echeancesDuModele(cle as CleModeleEntretien, { echeances: [e] }, aujourdhui) }
    : { logement: '12 rue _TEST, 92300 Levallois-Perret', aujourdhui, rang: 4, echeance, ...(s === 'taxe_fonciere' ? { biens: [{ logement: '12 rue _TEST, 92300 Levallois-Perret' }, { logement: '3 av. _TEST' }], annee: 2027 } : {}) };
};

describe('🔴🔴 2a : le gabarit d’un modèle d’origine redonne le texte du code', () => {
  for (const s of SUIVIS) {
    for (const m of catalogueDuSuivi(s)) {
      it(`${s} › ${m.libelle}`, () => {
        const d = donnees(s, m.cle, m.reserve);
        const code = texteDuModele(s, m.cle, d, null)!;
        const g = gabaritDepuisCode(s, m.cle)!;
        expect(g.objet + g.corps).not.toMatch(/ⓐ|ⓑ|ⓔ|2031|487|n°73/);
        // seuls les champs du suivi (vu à l'écran le 03/12/2026 : « {liste_biens} » dans l'objet de l'Assurance locataire)
        for (const [, k] of (g.objet + g.corps).matchAll(/\{([a-z_]+)\}/g)) expect(champsDeFusion(s).map((c) => c.cle)).toContain(k);
        expect(rendreGabarit(g, valeursDesChamps(s, d))).toEqual(code);
      });
    }
  }
  it('les catalogues : Assurance locataire, ses huit modèles ; Entretiens, dix-sept ; taxe foncière, cinq', () => {
    expect(catalogueDuSuivi('assurance_locataire').map((m) => m.libelle)).toEqual(['Demande d’attestation d’assurance habitation', 'Rappel — attestation d’assurance habitation',
      'Relance — attestation à transmettre', 'Attestation non reçue — urgence', '2e relance — attestation non reçue', 'Relance n°… — attestation toujours non reçue',
      'Suite à appel — échange', 'Suite à appel — message laissé']);
    expect(catalogueDuSuivi('entretiens')).toHaveLength(17);
    expect(catalogueDuSuivi('taxe_fonciere')).toHaveLength(5);
  });
});
