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

// ══ 🔴🔴 (Arno, 03/12/2026) LE CODE COULEUR : destinataire (trame) et catégorie (pastille) de CHAQUE modèle existant ; la couleur lue dans la source des bandeaux ; le tri ══
import { BANDEAU_DE_LA_CATEGORIE, NOMS_CATEGORIE, pastilleDeCategorie, profilDuModele, trierModeles } from './modelesMail';
import { couleurDuBandeau, TEINTES_CATEGORIES_SUIVI } from './couleursCategories';
import { readFileSync as lire } from 'node:fs';

const L = 'locataire'; const P = 'proprietaire';
const TABLE: Record<CleSuiviReglable, [string, string, 'locataire' | 'proprietaire', string][]> = {
  entretiens: [
    ['rappel', 'Rappel d’entretien', L, 'rappel'], ['relance', 'Relance — entretien à prévoir', L, 'rappel'], ['depasse', 'Entretien dépassé — urgence', L, 'urgence'],
    ['depasse_2', '2e relance — entretien dépassé', L, 'urgence'], ['depasse_n', 'Relance n°… — entretien toujours non justifié', L, 'urgence'],
    ['appel_echange', 'Suite à appel — échange', L, 'appel'], ['appel_message', 'Suite à appel — message laissé', L, 'appel'],
    ['p_rappel', 'Rappel d’entretien (propriétaire)', P, 'rappel'], ['p_relance', 'Relance — entretien à prévoir (propriétaire)', P, 'rappel'],
    ['p_depasse', 'Entretien dépassé — urgence (propriétaire)', P, 'urgence'], ['p_depasse_2', '2e relance — entretien dépassé (propriétaire)', P, 'urgence'],
    ['p_depasse_n', 'Relance n°… — entretien toujours non justifié (propriétaire)', P, 'urgence'], ['p_appel_echange', 'Suite à appel — échange (propriétaire, bien vacant)', P, 'appel'],
    ['p_appel_message', 'Suite à appel — message laissé (propriétaire, bien vacant)', P, 'appel'], ['p_demande', 'Demande au propriétaire — date du dernier entretien', P, 'demande'],
    ['p_info_echange', 'Suite à appel — échange (propriétaire, date d’entretien)', P, 'appel'], ['p_info_message', 'Suite à appel — message laissé (propriétaire, date d’entretien)', P, 'appel'],
  ],
  assurance_locataire: [
    ['demande', 'Demande d’attestation d’assurance habitation', L, 'demande'], ['rappel', 'Rappel — attestation d’assurance habitation', L, 'rappel'],
    ['relance', 'Relance — attestation à transmettre', L, 'rappel'], ['depasse', 'Attestation non reçue — urgence', L, 'urgence'],
    ['depasse_2', '2e relance — attestation non reçue', L, 'urgence'], ['depasse_n', 'Relance n°… — attestation toujours non reçue', L, 'urgence'],
    ['appel_echange', 'Suite à appel — échange', L, 'appel'], ['appel_message', 'Suite à appel — message laissé', L, 'appel'],
  ],
  assurance_pno: [], taxe_fonciere: [],
};
describe('🔴🔴 le code couleur : destinataire et catégorie de chaque modèle existant', () => {
  it('Entretiens et Assurance locataire : la table attendue, modèle par modèle', () => {
    for (const s of ['entretiens', 'assurance_locataire'] as const) {
      expect(catalogueDuSuivi(s).map((m) => [m.cle, m.libelle, m.pour, m.reserve])).toEqual(TABLE[s]);
    }
  });
  it('Assurance PNO et taxe foncière : tous au PROPRIÉTAIRE ; leurs catégories', () => {
    expect(catalogueDuSuivi('assurance_pno').map((m) => [m.cle, m.pour, m.reserve])).toEqual([['p_demande', P, 'demande'], ['p_rappel', P, 'rappel'], ['p_relance', P, 'rappel'],
      ['p_depasse', P, 'urgence'], ['p_depasse_2', P, 'urgence'], ['p_depasse_n', P, 'urgence'], ['p_appel_echange', P, 'appel'], ['p_appel_message', P, 'appel']]);
    expect(catalogueDuSuivi('taxe_fonciere').map((m) => [m.cle, m.libelle, m.pour, m.reserve])).toEqual([['p_demande', 'Mail du 15 septembre', P, 'demande'],
      ['p_rappel', 'Relance — taxe foncière', P, 'rappel'], ['p_depasse', 'Relance — avis toujours attendu', P, 'urgence'],
      ['p_appel_echange', 'Suite à appel — échange', P, 'appel'], ['p_appel_message', 'Suite à appel — message laissé', P, 'appel']]);
    expect(profilDuModele('assurance_pno', 'p_rappel')).toEqual({ reserve: 'rappel', pour: P });
  });
  it('les noms des catégories et leur bandeau : « Avant date anniversaire » = Alerte, « Après date anniversaire » = Dépassé, « Demande initiale » = Date à renseigner, « Suite à un appel » : neutre', () => {
    expect(NOMS_CATEGORIE).toEqual({ demande: 'Demande initiale', rappel: 'Avant date anniversaire', urgence: 'Après date anniversaire', appel: 'Suite à un appel' });
    expect(BANDEAU_DE_LA_CATEGORIE).toEqual({ demande: 'date_a_renseigner', rappel: 'alerte', urgence: 'depasse', appel: null });
  });
  it('🔴 la couleur LUE dans la source commune des bandeaux (les jetons du thème), jamais en dur ; l’écran du suivi lit la même table', () => {
    expect(pastilleDeCategorie('rappel')).toEqual({ nom: 'Avant date anniversaire', fond: `var(--color-svv-vgp-${TEINTES_CATEGORIES_SUIVI.alerte}-accent)`, bord: `var(--color-svv-vgp-${TEINTES_CATEGORIES_SUIVI.alerte}-accent)` });
    expect(pastilleDeCategorie('urgence').fond).toBe(`var(--color-svv-vgp-${TEINTES_CATEGORIES_SUIVI.depasse}-accent)`);
    expect(pastilleDeCategorie('demande')).toMatchObject(couleurDuBandeau('date_a_renseigner'));
    expect(pastilleDeCategorie('appel')).toMatchObject({ fond: 'var(--color-svv-line)', bord: 'var(--color-svv-line-strong)' });
    const ecran = lire('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8');
    expect(ecran).toContain('export const TEINTES_ENTRETIEN: Readonly<Record<StatutEcheance, string | null>> = TEINTES_CATEGORIES_SUIVI;');
    expect(ecran).toContain('vgp-teinte vgp-teinte--${t}');
    const css = lire('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8');
    for (const t of ['alerte', 'urgence']) expect(css).toContain(`.vgp-teinte--${t}{--vgp-fond:var(--color-svv-vgp-${t}-fond);--vgp-accent:var(--color-svv-vgp-${t}-accent)}`);
    expect(css).toContain('.vgp-teinte > .vgp-repli > summary{margin-inline:-14px;padding:8px 14px;background:var(--vgp-accent)');
    for (const r of ['rappel', 'urgence', 'demande', 'appel'] as const) expect(JSON.stringify(pastilleDeCategorie(r))).not.toMatch(/#[0-9a-f]{3,6}/i);
  });
  it('le tri : d’abord le Locataire, puis le Propriétaire ; à l’intérieur, Demande initiale → Avant → Après → Suite à un appel', () => {
    const tries = trierModeles(catalogueDuSuivi('entretiens')).map((m) => m.cle);
    expect(tries).toEqual(['rappel', 'relance', 'depasse', 'depasse_2', 'depasse_n', 'appel_echange', 'appel_message',
      'p_demande', 'p_rappel', 'p_relance', 'p_depasse', 'p_depasse_2', 'p_depasse_n', 'p_appel_echange', 'p_appel_message', 'p_info_echange', 'p_info_message']);
    expect(trierModeles([{ pour: P, reserve: 'demande' as const, n: 1 }, { pour: L, reserve: 'appel' as const, n: 2 }, { pour: L, reserve: 'demande' as const, n: 3 }]).map((x) => x.n)).toEqual([3, 2, 1]);
  });
});
