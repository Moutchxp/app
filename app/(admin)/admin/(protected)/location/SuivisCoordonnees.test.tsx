// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import type { SuiviEntretiensLu } from '../../../../lib/location/suiviEntretien';
import type { ContactsSortie, PersonneContact } from '../../../../lib/location/vingtPourcent';
import type { GroupeSuggestions } from '../../../../lib/gestion/suggestionsBien';

/**
 * ══ 🔴🔴 (Arno, 02/12/2026, 01h16) LES COORDONNÉES DES LOCATAIRES ET DES PROPRIÉTAIRES DANS LES QUATRE SUIVIS ══════════════════════════════════════════
 * « je ne vois aucune coordonnée des locataires lorsque je déplie les détails pour le suivi PNO ; […] afficher toutes les coordonnées à la fois des
 * propriétaires et des locataires (juste les mails et les téléphones) […] Ne rien changer à l'agencement validé ». Dans la ligne dépliée de CHAQUE suivi
 * (Entretiens, Assurance locataire, Assurance PNO, Taxe foncière) : LOCATAIRE et PROPRIÉTAIRE(S) avec nom, téléphones, e-mails — tous les colocataires ;
 * « Bien vacant » pour un bien sans locataire ; « — » seulement s'il n'y a vraiment personne. Le champ « À » : les locataires ET les propriétaires du
 * bien, avec leur rôle. Le VRAI écran ; la fenêtre d'écriture doublée : rien ne part.
 */
vi.mock('../gestion/Redaction', () => ({
  Redaction: (p: { brouillon: { a: string[]; objet: string } }) => createElement('div', { 'data-redaction': '', 'data-a': p.brouillon.a.join(','), 'data-objet': p.brouillon.objet }),
}));
vi.mock('../../../../lib/gestion/nouveauMessageBien', () => ({ brouillonNouveauDepuisLeBien: async (b: unknown) => ({ ...(b as object), suggestionsBien: [] }) }));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { EcranEntretiens } = await import('./Entretiens');
const { CONFIG_ENTRETIENS, CONFIG_ASSURANCE_LOCATAIRE, CONFIG_ASSURANCE_PNO, CONFIG_TAXE_FONCIERE } = await import('../../../../lib/suivis/configSuivis');
const { suggestionsDeLaLigne, groupesUnDestinataire } = await import('../../../../lib/location/mailEntretien');

const personne = (nom: string, email: string | null, tel: string | null): PersonneContact => ({
  nom, email, emails: email === null ? [] : [email], telephone: tel === null ? null : { affiche: tel, lien: `tel:${tel.replace(/\s/g, '')}` },
  telephones: tel === null ? [] : [{ affiche: tel, lien: `tel:${tel.replace(/\s/g, '')}` }], prenom: null, nomSepare: null });
const NOEL = personne('_TEST NOEL Rachel', 'a.jorel+noel@sansvisavis.com', '06 11 22 33 44');
const COLOC = personne('_TEST DUPONT Léa', 'a.jorel+dupont@sansvisavis.com', '06 55 66 77 88');
const MARTIN = personne('_TEST MARTIN Ludovic', 'a.jorel+martin@sansvisavis.com', '06 99 88 77 66');
const LOUE: ContactsSortie = { locataires: [NOEL], proprietaires: [MARTIN] };
const COLOCATION: ContactsSortie = { locataires: [NOEL, COLOC], proprietaires: [MARTIN] };
const VACANT: ContactsSortie = { locataires: [], proprietaires: [MARTIN], vacant: true };

type Cas = 'loue' | 'colocation' | 'vacant';
const SUIVIS = [
  ['Entretiens', CONFIG_ENTRETIENS, 'chaudiere'], ['Assurance locataire', CONFIG_ASSURANCE_LOCATAIRE, 'assurance_locataire'],
  ['Assurance PNO', CONFIG_ASSURANCE_PNO, 'assurance_pno'], ['Taxe foncière', CONFIG_TAXE_FONCIERE, 'taxe_fonciere'],
] as const;
const lignePour = (sorte: string, proprietaire: boolean, cas: Cas, lot: number) => ({
  cle: proprietaire ? `${lot}-p9` : `${lot}-7`, lotId: lot, lotCle: `W${lot}`, logement: `11bis rue _TEST ${lot}, 95170 DEUIL LA BARRE`, colocataires: [], realisations: [],
  ...(proprietaire ? { pour: 'proprietaire' } : {}),
  proprietaires: [{ id: 9, nom: MARTIN.nom, emails: MARTIN.emails }],
  echeances: [{ entretienId: lot, sorte, nom: null, dateAnniversaire: null, periodiciteMois: 12, issueDUneRealisation: false }],
  locataire: proprietaire ? { locataireId: 9, occupationId: 0, nom: MARTIN.nom, emails: MARTIN.emails, entree: null, telephones: [] }
    : { locataireId: 7, occupationId: 70, nom: NOEL.nom, emails: NOEL.emails, entree: '2025-01-01', telephones: [] },
  contacts: cas === 'loue' ? LOUE : cas === 'colocation' ? COLOCATION : VACANT,
});

let donnees: SuiviEntretiensLu;
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') throw new Error('rien ne doit être écrit');
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: String(u).includes('pieces') ? [] : donnees }) } as unknown as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); };
const monterEtDeplier = async (config: unknown, cle: string) => {
  await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/location', config } as never)); }); await calmer();
  await act(async () => { (container.querySelector('[data-ent-categorie="date_a_renseigner"] button') as HTMLButtonElement).click(); }); await calmer();
  const l = container.querySelector(`[data-ent-ligne="${cle}"]`) as HTMLElement;
  await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); }); await calmer();
  return l;
};
const colonne = (l: HTMLElement, k: 'locataires' | 'proprietaires') => l.querySelector(`[data-vgp-coordonnees="${k}"]`) as HTMLElement;
const noms = (c: HTMLElement) => [...c.querySelectorAll('[data-vgp-nom]')].map((x) => x.textContent);

describe('🔴🔴 les deux colonnes de la ligne dépliée, dans les QUATRE suivis', () => {
  it.each(SUIVIS)('« %s » — loué : LOCATAIRE (nom, téléphone, e-mail) et PROPRIÉTAIRE (nom, téléphone, e-mail)', async (_t, config, sorte) => {
    const proprio = config.destinataire === 'proprietaire';
    donnees = { aujourdhui: '2026-12-02', disponible: true, realisationDisponible: true, lignes: [lignePour(sorte, proprio, 'loue', 30)] } as never;
    const l = await monterEtDeplier(config, proprio ? '30-p9' : '30-7');
    const loc = colonne(l, 'locataires'); const pro = colonne(l, 'proprietaires');
    expect(noms(loc)).toEqual(['_TEST NOEL Rachel']);
    expect(loc.querySelector('[data-vgp-telephone]')?.textContent).toBe('06 11 22 33 44');
    expect(loc.querySelector('[data-vgp-email]')?.textContent).toBe('a.jorel+noel@sansvisavis.com');
    expect(noms(pro)).toEqual(['_TEST MARTIN Ludovic']);
    expect(pro.querySelector('[data-vgp-telephone]')?.textContent).toBe('06 99 88 77 66');
    expect(pro.querySelector('[data-vgp-email]')?.textContent).toBe('a.jorel+martin@sansvisavis.com');
    expect(loc.textContent).not.toContain('—');
  });
  it.each(SUIVIS)('« %s » — colocation : TOUS les locataires en place, chacun ses coordonnées', async (_t, config, sorte) => {
    const proprio = config.destinataire === 'proprietaire';
    donnees = { aujourdhui: '2026-12-02', disponible: true, realisationDisponible: true, lignes: [lignePour(sorte, proprio, 'colocation', 31)] } as never;
    const l = await monterEtDeplier(config, proprio ? '31-p9' : '31-7');
    const loc = colonne(l, 'locataires');
    expect(loc.querySelector('.vgp-coord-titre')?.textContent).toBe('Locataires');
    expect(noms(loc)).toEqual(['_TEST NOEL Rachel', '_TEST DUPONT Léa']);
    expect([...loc.querySelectorAll('[data-vgp-email]')].map((x) => x.textContent)).toEqual(['a.jorel+noel@sansvisavis.com', 'a.jorel+dupont@sansvisavis.com']);
  });
  it.each(SUIVIS.filter(([, c]) => c.destinataire === 'proprietaire' || c.cle === 'entretiens'))('« %s » — vacant : « Bien vacant » dans LOCATAIRE (pas « — »), le propriétaire à droite', async (_t, config, sorte) => {
    donnees = { aujourdhui: '2026-12-02', disponible: true, realisationDisponible: true, lignes: [lignePour(sorte, true, 'vacant', 32)] } as never;
    const l = await monterEtDeplier(config, '32-p9');
    expect(colonne(l, 'locataires').querySelector('[data-vgp-bien-vacant]')?.textContent).toBe('Bien vacant');
    expect(colonne(l, 'locataires').textContent).not.toContain('—');
    expect(noms(colonne(l, 'proprietaires'))).toEqual(['_TEST MARTIN Ludovic']);
  });
  it('« — » seulement s’il n’y a vraiment personne (aucun locataire, vacance non établie)', async () => {
    donnees = { aujourdhui: '2026-12-02', disponible: true, realisationDisponible: true,
      lignes: [{ ...lignePour('assurance_pno', true, 'loue', 33), contacts: { locataires: [], proprietaires: [MARTIN] } }] } as never;
    const l = await monterEtDeplier(CONFIG_ASSURANCE_PNO, '33-p9');
    expect(colonne(l, 'locataires').querySelector('[data-vgp-bien-vacant]')).toBeNull();
    expect(colonne(l, 'locataires').textContent).toContain('—');
  });
});

describe('🔴🔴 le champ « À » : les locataires ET les propriétaires du bien, avec leur rôle', () => {
  const g = (lignes: GroupeSuggestions['lignes']): GroupeSuggestions[] => [{ cle: 'clients', titre: 'Clients de l’agence', lignes }];
  const sugg = (adresse: string, ton: 'locataire' | 'ancien_locataire' | 'proprietaire' | 'syndic', role: string, nom: string | null = null) =>
    ({ adresse, nom, role, ton, propre: true, civilite: null, nomFamille: null });
  it('loué (ligne PNO, au propriétaire) : le locataire en place est proposé avec « Locataire », le propriétaire avec « Propriétaire »', () => {
    const r = suggestionsDeLaLigne(g([sugg('a.jorel+martin@sansvisavis.com', 'proprietaire', 'Propriétaire')]), LOUE, MARTIN.emails as string[]);
    expect(r[0].lignes.map((x) => [x.adresse, x.nom, x.role])).toEqual([
      ['a.jorel+martin@sansvisavis.com', '_TEST MARTIN Ludovic', 'Propriétaire'], ['a.jorel+noel@sansvisavis.com', '_TEST NOEL Rachel', 'Locataire']]);
  });
  it('colocation : chaque colocataire ; un ancien locataire reste écarté ; le syndic reste', () => {
    const r = suggestionsDeLaLigne(g([sugg('ancien@x.fr', 'ancien_locataire', 'Ancien locataire'), sugg('syndic@x.fr', 'syndic', 'Syndic'),
      sugg('a.jorel+dupont@sansvisavis.com', 'locataire', 'Locataire du bien')]), COLOCATION, NOEL.emails as string[]);
    const a = r.flatMap((x) => x.lignes.map((y) => `${y.adresse}|${y.role}`));
    expect(a).toEqual(['syndic@x.fr|Syndic', 'a.jorel+dupont@sansvisavis.com|Locataire', 'a.jorel+noel@sansvisavis.com|Locataire', 'a.jorel+martin@sansvisavis.com|Propriétaire']);
  });
  it('vacant : le propriétaire seul ; sans coordonnées chargées : l’ancienne règle (le seul locataire de la ligne)', () => {
    expect(suggestionsDeLaLigne(g([]), VACANT, [])[0].lignes.map((x) => x.role)).toEqual(['Propriétaire']);
    const r = suggestionsDeLaLigne(g([sugg('a.jorel+noel@sansvisavis.com', 'locataire', 'Locataire'), sugg('autre@x.fr', 'locataire', 'Locataire')]), undefined, NOEL.emails as string[]);
    expect(r[0].lignes.map((x) => x.adresse)).toEqual(['a.jorel+noel@sansvisavis.com']);
  });
  it('« un mail = un destinataire » : chaque personne des deux colonnes est un groupe (deux personnes dans un mail : refusé à l’envoi)', () => {
    const l = lignePour('assurance_pno', true, 'colocation', 34) as never;
    const gr = groupesUnDestinataire(l);
    expect(gr).toContainEqual(['a.jorel+noel@sansvisavis.com']);
    expect(gr).toContainEqual(['a.jorel+dupont@sansvisavis.com']);
    expect(gr).toContainEqual(['a.jorel+martin@sansvisavis.com']);
  });
});

describe('🔴🔴 la lecture : les locataires EN PLACE des lignes adressées au propriétaire', () => {
  it('PNO et taxe foncière : les locataires en place du bien ; « vacant » seulement sans aucun ; Entretiens : un bien vacant le dit', () => {
    const a = readFileSync('app/lib/suivis/suiviAnnuelRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(a).toContain("const ids = l.pour === 'proprietaire' ? enPlace.get(l.lotId) ?? [] :");
    expect(a).toContain('vacant: (enPlace.get(l.lotId) ?? []).length === 0 && ids.length === 0');
    const e = readFileSync('app/lib/location/suiviEntretienRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(e).toContain("vacant: ids.length === 0 && !occ.some((x) => x.lot === String(l.lotId))");
    const c = readFileSync('app/lib/location/contactsGroupesRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(c).toContain('WHERE o.lot_id = ANY($1::bigint[]) AND o.sortie IS NULL AND o.absent_le IS NULL');
  });
});
