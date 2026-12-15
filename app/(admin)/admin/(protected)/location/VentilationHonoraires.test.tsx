// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ActiviteLue, ContexteCalcul, DonneesTableau } from '../../../../lib/location/suivi/tableauBord';

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/location/outils/mois', useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams() }));
const { FeuilleDuMois, ResumePeriode } = await import('./FeuilleDuMois');
const { FournisseurUniteSuivi } = await import('./MontantsSuivi');
const { resumeDeLaPeriode } = await import('../../../../lib/location/suivi/resumePeriode');
const { gestionDepuisJanvier } = await import('../../../../lib/location/suivi/tableauBord');
const { gliDepuisJanvier } = await import('../../../../lib/location/suivi/margeGli');
const { regleAnnexesDe } = await import('../../../../lib/location/suivi/annexesGestion');

/**
 * 🔴🔴 (Arno, 15/12/2026) — « VENTILATION VERSEMENT HONORAIRES » À L'ÉCRAN, sur la VRAIE feuille du mois (« Suivi du mois ») : sous « CA par statut du
 * bien » (colonne de gauche du Résumé), même carte et même tableau ; Compte · Dossiers · CA HT (TTC) · Part ; « Compte non renseigné » seulement s'il a
 * des montants ; le Total = celui de « Locations du mois » (HT et TTC) ; chaque ligne se déplie (▸ / ▾) sur ses dossiers et le lien vers chacun ;
 * l'unité « Montants HT | TTC » respectée ; absent du Suivi annuel. Données fictives (« _TEST »), routes simulées.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const n = (t: string | null | undefined) => (t ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
let container: HTMLDivElement;
let root: Root;

const ligne = (o: Partial<ActiviteLue>): ActiviteLue => ({
  id: 1, type: 'bail', dateSignature: '2026-12-02', libelleProprietaire: 'PROPRIO _TEST', libelleLocataire: 'LOCATAIRE _TEST', honoProprietaireHt: 0, honoLocataireHt: 0,
  primeSaisie: 0, mandatGestion: false, categoriePrime: 'logement', apporteurId: null, apporteurNom: null, apporteurTaux: null, commissionSaisie: null,
  negociateurId: null, negociateurLibelle: 'Nég', avecGestion: true, origineProprietaire: null, origineLocataire: null, loyerHc: null, charges: null,
  assurance: null, parking: false, vacanceJours: null, rattachement: 'rattache', origineContact: 'internet', primeMode: 'aucune', lotId: 10, bailId: 20,
  source: 'saisie', locataires: [], lots: [{ id: 10, libelle: 'Appartement — 1 rue _TEST Paris' }], ...o,
});
const LIGNES: ActiviteLue[] = [
  // le dossier MIXTE : locataire → Compte bancaire transaction, propriétaire → Compte bancaire gestion
  ligne({ id: 1, libelleLocataire: 'MARTIN _TEST', libelleProprietaire: 'DURAND _TEST', honoLocataireHt: 500, honoProprietaireHt: 300,
    comptesHonoraires: { locataire: 'agence', proprietaire: 'gestion', source: 'conditions' } }),
  ligne({ id: 2, honoLocataireHt: 229.85, honoProprietaireHt: 416.67, lotId: 11, lots: [{ id: 11, libelle: 'Studio — 2 rue _TEST Paris' }],
    comptesHonoraires: { locataire: 'gestion', proprietaire: 'gestion', source: 'conditions' } }),
  // une ligne reprise du fichier, sans bail ni choix : « Compte non renseigné »
  ligne({ id: 3, libelleProprietaire: 'REPRISE _TEST', source: 'import', bailId: null, lotId: null, lots: [], rattachement: 'non_rattache', honoLocataireHt: 120, honoProprietaireHt: 80.5 }),
  // un mandat de gestion seul : aucun honoraire, sur aucun compte
  ligne({ id: 4, type: 'gestion_seule', honoLocataireHt: 0, honoProprietaireHt: 0 }),
];
const regles = [{ depuis: '2019-01-01', tauxNegociateur: 0.15, primeLogement: 150, primeParking: 15 }];
const ctx: ContexteCalcul = { regles, apporteurs: [], retrocessions: [], recurrents: [], aujourdhui: '2026-12-15' };
const donnees = (lignes: ActiviteLue[]) => ({ disponible: true, annee: 2026, annees: [2026], aujourdhui: '2026-12-15', activites: lignes, regles, apporteurs: [], retrocessions: [],
  negociateurs: [], gestion: { transitions: [], stock: 0, disponible: true }, preavis: {}, voirCommissions: false, gestionLignes: [], collegues: [], annuaire: true, ecartsFichier: [] }) as DonneesTableau;

beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ etat: 'inconnu' }) }) as unknown as Response);
  Element.prototype.scrollIntoView = function scrollIntoView() {};
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); });

async function feuille(u: 'ht' | 'ttc', lignes: ActiviteLue[] = LIGNES, mois = 12): Promise<void> {
  await act(async () => {
    root.render(createElement(FournisseurUniteSuivi, { value: { u, parId: new Map(lignes.map((a) => [String(a.id), a])) } },
      createElement(FeuilleDuMois, { d: donnees(lignes), lignes, ctx, annee: 2026, mois, negociateur: null, onDetail: () => {}, onRelire: () => {} })));
  });
  await act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); });
}
const bloc = () => container.querySelector('[data-famille="ventilation-honoraires"]')!;
const rangee = (c: string) => bloc().querySelector(`[data-ventilation-compte="${c}"]`)!;
const cellules = (c: string) => [...(c === 'total' ? rangee(c).children : rangee(c).querySelector(':scope > tr')!.children)].map((x) => n(x.textContent));
const deplier = async (c: string) => { await act(async () => { (bloc().querySelector(`[data-deplier-compte="${c}"]`) as HTMLButtonElement).click(); }); };

describe('🔴🔴 « Ventilation versement honoraires » — la feuille du mois', () => {
  it('sa place : colonne de gauche du Résumé, juste sous « CA par statut du bien » ; même carte, même tableau ; le titre', async () => {
    await feuille('ht');
    const gauche = container.querySelector('[data-colonne="gauche"]')!;
    expect([...gauche.children].filter((e) => e.hasAttribute('data-famille')).map((e) => e.getAttribute('data-famille'))).toEqual(['resultat', 'statuts', 'ventilation-honoraires']);
    expect(bloc().className).toBe('fdm-famille');
    expect(bloc().querySelector('table')?.className).toContain('fdm-mini');
    expect(n(bloc().querySelector('h4')?.textContent)).toBe('Ventilation versement honoraires');
    expect([...bloc().querySelectorAll('thead th')].map((x) => n(x.textContent))).toEqual(['Compte', 'Dossiers', 'CA HT', 'Part']);
  });

  it('les lignes : transaction, gestion, puis « Compte non renseigné » (il a des montants) ; le dossier mixte compte dans les deux ; Total', async () => {
    await feuille('ht');
    expect([...bloc().querySelectorAll('[data-ventilation-compte]')].map((e) => e.getAttribute('data-ventilation-compte'))).toEqual(['agence', 'gestion', 'non_renseigne', 'total']);
    // (le triangle et le mot : deux éléments, l'écart est celui du style)
    expect(cellules('agence')).toEqual(['▸Compte bancaire transaction', '1', '500,00 € HT (600,00 € TTC)', '30,4 %']);
    expect(cellules('gestion')).toEqual(['▸Compte bancaire gestion', '2', '946,52 € HT (1 135,82 € TTC)', '57,5 %']);
    expect(cellules('non_renseigne')).toEqual(['▸Compte non renseigné', '1', '200,50 € HT (240,60 € TTC)', '12,2 %']);
    expect(cellules('total')).toEqual(['Total', '4', '1 647,02 € HT (1 976,42 € TTC)', '100 %']);
  });

  it('🔴 le TOTAL = celui de « Locations du mois », en HT comme en TTC', async () => {
    for (const u of ['ht', 'ttc'] as const) {
      await feuille(u);
      const locations = n(container.querySelector('[data-total-locations]')?.textContent);
      const total = n(bloc().querySelector('[data-total="ventilation"]')?.textContent);
      expect(locations.endsWith(total)).toBe(true);
      expect(total).toBe(u === 'ht' ? '1 647,02 € HT (1 976,42 € TTC)' : '1 976,42 € TTC (1 647,02 € HT)');
      // et les lignes de comptes s'y ajoutent exactement (TTC : centimes entiers)
      expect(n(bloc().querySelector('[data-ventilation-compte="total"] td[data-mot="Dossiers"]')?.textContent)).toBe('4');
    }
  });

  it('l’unité « Montants HT | TTC » de la page : l’en-tête et chaque montant suivent', async () => {
    await feuille('ttc');
    expect(n(bloc().querySelectorAll('thead th')[2].textContent)).toBe('CA TTC');
    expect(n(bloc().querySelector('[data-total-compte="agence"]')?.textContent)).toBe('600,00 € TTC (500,00 € HT)');
  });

  it('▸ / ▾ : une ligne se déplie sur SES dossiers (bien, locataire, propriétaire, la ou les parts versées sur ce compte, montant, lien) ; un second clic la replie', async () => {
    await feuille('ht');
    expect(bloc().querySelector('[data-detail-compte]')).toBeNull();
    await deplier('gestion');
    const btn = bloc().querySelector('[data-deplier-compte="gestion"]')!;
    expect([btn.getAttribute('aria-expanded'), n(btn.textContent)]).toEqual(['true', '▾Compte bancaire gestion']);
    const dossiers = [...bloc().querySelectorAll('[data-detail-compte="gestion"] [data-ventilation-dossier]')];
    expect(dossiers.map((d) => d.getAttribute('data-ventilation-dossier'))).toEqual(['1', '2']);
    // le mixte : sa SEULE part propriétaire est sur ce compte
    expect(n(dossiers[0].querySelector('[data-ventilation-adresse]')?.textContent)).toBe('Appartement — 1 rue _TEST Paris');
    expect(n(dossiers[0].querySelector('[data-ventilation-locataire]')?.textContent)).toBe('Locataire : MARTIN _TEST');
    expect(n(dossiers[0].querySelector('[data-ventilation-proprietaire]')?.textContent)).toBe('Propriétaire : DURAND _TEST');
    expect(n(dossiers[0].querySelector('[data-ventilation-parts]')?.textContent)).toBe('Part propriétaire');
    expect(n(dossiers[0].querySelector('[data-ventilation-montant]')?.textContent)).toBe('300,00 € HT (360,00 € TTC)');
    // les deux parts sur ce compte : chacune avec son montant, le total à droite
    expect([...dossiers[1].querySelectorAll('.fdm-vent-part')].map((x) => n(x.textContent))).toEqual(['Part locataire : 229,85 € HT (275,82 € TTC)', 'Part propriétaire : 416,67 € HT (500,00 € TTC)']);
    expect(n(dossiers[1].querySelector('[data-ventilation-montant]')?.textContent)).toBe('646,52 € HT (775,82 € TTC)');
    expect(n(dossiers[1].querySelector('[data-ouvrir-dossier]')?.textContent)).toBe('Dossier de location');
    // l'autre ligne s'ouvre aussi (plusieurs à la fois) ; un second clic replie
    await deplier('agence');
    expect(bloc().querySelectorAll('[data-detail-compte]')).toHaveLength(2);
    await deplier('gestion');
    expect([...bloc().querySelectorAll('[data-detail-compte]')].map((e) => e.getAttribute('data-detail-compte'))).toEqual(['agence']);
  });

  it('le lien vers le dossier : son « Dossier de location » (bail rattaché) ; une ligne reprise sans bail : « Voir la ligne », dépliée dans « Locations du mois »', async () => {
    await feuille('ht');
    await deplier('agence');
    await act(async () => { (bloc().querySelector('[data-ouvrir-dossier="1"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-modale-dossier-location="1"]')).not.toBeNull();
    await act(async () => { (container.querySelector('[data-fermer-dossier]') as HTMLButtonElement).click(); });
    await deplier('non_renseigne');
    const lien = bloc().querySelector('[data-ouvrir-dossier="3"]') as HTMLButtonElement;
    expect(n(lien.textContent)).toBe('Voir la ligne');
    await act(async () => { lien.click(); });
    expect(container.querySelector('[data-detail-ligne="3"]')).not.toBeNull();
    expect(container.querySelector('[data-detail-ligne="3"] [data-dossier-non-rattache]')).not.toBeNull();
  });

  it('tout renseigné : pas de ligne « Compte non renseigné » ; un compte sans dossier : 0, rien à déplier ; la note des dossiers sans honoraires', async () => {
    await feuille('ht', [LIGNES[1], LIGNES[3]]);
    expect([...bloc().querySelectorAll('[data-ventilation-compte]')].map((e) => e.getAttribute('data-ventilation-compte'))).toEqual(['agence', 'gestion', 'total']);
    expect((bloc().querySelector('[data-deplier-compte="agence"]') as HTMLButtonElement).disabled).toBe(true);
    expect(cellules('agence').slice(1, 3)).toEqual(['0', '0,00 € HT (0,00 € TTC)']);
    expect(n(bloc().querySelector('[data-ventilation-sans-honoraires]')?.textContent)).toBe('1 dossier sans honoraires de location (mandat de gestion seul…) : sur aucun compte, compté dans le total des dossiers.');
  });

  it('replié à l’arrivée et à CHAQUE AUTRE MOIS (comme « Locations du mois ») ; un compte sans dossier ne se déplie jamais', async () => {
    const avecNovembre = [...LIGNES, ligne({ id: 9, dateSignature: '2026-11-05', honoLocataireHt: 90, honoProprietaireHt: 0, comptesHonoraires: { locataire: 'agence', proprietaire: null, source: 'ligne' } })];
    await feuille('ht', avecNovembre, 12);
    await deplier('agence');
    expect(bloc().querySelector('[data-detail-compte="agence"]')).not.toBeNull();
    await feuille('ht', avecNovembre, 11);
    expect(bloc().querySelector('[data-detail-compte]')).toBeNull();
    expect([...bloc().querySelectorAll('[data-deplier-compte]')].map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'false']);
    await deplier('gestion');
    expect(bloc().querySelector('[data-detail-compte]')).toBeNull();
    await feuille('ht', avecNovembre, 12);
    expect(bloc().querySelector('[data-detail-compte]')).toBeNull();
  });

  it('absent du Suivi annuel (« Résumé de la période ») : il n’est demandé qu’au Suivi du mois', async () => {
    const d = donnees(LIGNES);
    const resume = resumeDeLaPeriode(d, LIGNES, ctx, ['2026-12'], null);
    await act(async () => {
      root.render(createElement(ResumePeriode, { d, resume, unite: 'periode', libelle: 'Année 2026', idp: 'tra', moisCascade: '2026-12',
        cumul: gestionDepuisJanvier([], '2026-12', regleAnnexesDe(d)), cumulTitre: 'Depuis le début', gliCumul: gliDepuisJanvier([], [], '2026-12'), onDetail: () => {} }));
    });
    expect(container.querySelector('[data-famille="statuts"]')).not.toBeNull();
    expect(container.querySelector('[data-famille="ventilation-honoraires"]')).toBeNull();
  });
});
