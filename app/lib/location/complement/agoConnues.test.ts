import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 14/12/2026) « Il faut aussi afficher dans ce bloc la dernière date d'AGO connue dans le système, pour savoir si on demande ou non cette
 * date. Important : cette date d'AGO appartient à la copropriété ; elle a pu être saisie sur un autre bien, elle est remontée dans la base des dates
 * d'AGO de la copropriété et a ruisselé vers tous les autres biens de la même copropriété. »
 * L'en-tête (PUR) ; la lecture au niveau de la COPROPRIÉTÉ — deux biens de la même copropriété (436, 437) lisent la même date, et d'où elle vient ;
 * le calcul « manquant » lit la même date (la dernière AGO connue de la copropriété n'est plus demandée d'office ; la prochaine n'est jamais un manque).
 * Base simulée (routage par fragments, paramètres liés).
 */
const base = vi.hoisted(() => ({
  historique: true,
  contextes: new Map<number, unknown>(),
  entreesParCopro: new Map<number, unknown[]>(),
  lectures: [] as { coproprieteId: number | null; cle: string | null; lotId: number | null }[],
  lots: new Map<string, Record<string, unknown>>(),
}));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, p: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    // le bien où une date a été saisie (l'entrée n° 91 : sur le 437)
    if (s.includes('FROM gestion_copropriete_ag h LEFT JOIN gestion_annuaire_lot lo')) {
      return { rows: [p[0] === 91 ? { lot: '437', adresse: '10 rue _TEST AGO' } : { lot: null, adresse: null }] };
    }
    if (s.includes('FROM gestion_annuaire_lot WHERE id = $1') && s.includes('surface_habitable_m2')) return { rows: base.lots.has(String(p[0])) ? [base.lots.get(String(p[0]))] : [] };
    return { rows: [] };
  }),
  withTransaction: vi.fn(),
}));
vi.mock('../agCoproprieteRepo', () => ({
  historiqueAgDisponible: vi.fn(async () => base.historique),
  contexteAgDuLot: vi.fn(async (lot: number) => base.contextes.get(lot) ?? null),
  // la clé d'un immeuble se normalise (« 10 rue _TEST AGO » → « 10 rue test ago ») : les deux formes désignent la copropriété n° 236
  coproprieteDeCle: vi.fn(async (cle: string) => (/_?test ago/i.test(cle) ? { id: 236, libelle: '10 rue _TEST AGO', cle } : null)),
  entreesAg: vi.fn(async (cible: { coproprieteId: number | null; cle: string | null; lotId: number | null }) => {
    base.lectures.push(cible);
    return base.entreesParCopro.get(cible.coproprieteId ?? -1) ?? [];
  }),
}));
// la date de la fiche et du calcul des manques (`lireAg`) : celle de l'IMMEUBLE de la copropriété, la même pour ses biens
vi.mock('../immeubleAgRepo', () => ({
  immeubleAgDuLot: vi.fn(async (lot: number) => (lot === 900 ? { cle: '5 rue _test autre', libelle: '5 rue _TEST AUTRE' } : { cle: '10 rue _test ago', libelle: '10 rue _TEST AGO' })),
  lireAg: vi.fn(async (cle: string) => (cle === '10 rue _test ago' ? '2026-06-12' : null)),
  lireProchaineAg: vi.fn(async () => null),
}));
vi.mock('../taxeFonciereRepo', () => ({ historiqueTaxeFonciere: vi.fn(async () => []) }));

import { dateAgoFr, lignesAgoConnues, MOT_AUCUNE_CONNUE, sourceAgo } from './agoConnues';
import { agoConnuesDuLot, agoConnuesPourAdresse } from './agoConnuesRepo';
import { lireLot } from './demandeRepo';
import { manquesBien } from './catalogue';

const entree = (o: Record<string, unknown>) => ({ confirmation: false, saisieLe: '2026-06-13T10:00:00.000Z', saisiePar: 'Arno', sortieId: null, aRattacher: false, nature: 'ago', ...o });
const copro236 = { id: 236, libelle: '10 rue _TEST AGO', cle: '10 rue _test ago' };
const contexte = (lotId: number, immeuble: { cle: string; libelle: string } | null, copropriete: unknown) =>
  ({ lotId, immeuble, copropriete, adresse: { libelle: null, codePostal: null, commune: null, normalisee: null }, coproprieteSaisie: true });
const lot = (id: string) => ({ id, adresse: '10 rue _TEST AGO', code_postal: '75001', commune: 'Paris', categorie: 'appartement', copropriete: true });

beforeEach(() => {
  base.historique = true; base.lectures = [];
  base.contextes = new Map<number, unknown>([
    [436, contexte(436, { cle: '10 rue _test ago', libelle: '10 rue _TEST AGO' }, copro236)],
    [437, contexte(437, { cle: '10 rue _test ago', libelle: '10 rue _TEST AGO' }, copro236)],
    [900, contexte(900, { cle: '5 rue _test autre', libelle: '5 rue _TEST AUTRE' }, { id: 300, libelle: '5 rue _TEST AUTRE', cle: '5 rue _test autre' })],
    [950, contexte(950, null, null)],
  ]);
  base.entreesParCopro = new Map<number, unknown[]>([[236, [
    entree({ id: 92, type: 'prochaine', statut: 'officielle', date: '2030-06-10', origine: 'fiche_bien' }),
    entree({ id: 91, type: 'derniere', statut: 'officielle', date: '2026-06-12', origine: 'fiche_bien' }),
  ]]]);
  base.lots = new Map([['436', lot('436')], ['437', lot('437')], ['900', { ...lot('900'), adresse: '5 rue _TEST AUTRE' }]]);
});

describe('🔴🔴 l’en-tête du bloc AGO (PUR)', () => {
  it('« Dernière AGO connue pour la copropriété : JJ/MM/AAAA (saisie depuis : …) » et « Prochaine AGO connue : … » — ou « aucune connue »', () => {
    expect(lignesAgoConnues({ portee: 'copropriete', libelle: 'C', derniere: { date: '2026-06-12', source: 'fiche copropriété' }, prochaine: { date: '2030-06-10' } }))
      .toEqual({ derniere: 'Dernière AGO connue pour la copropriété : 12/06/2026 (saisie depuis : fiche copropriété)', prochaine: 'Prochaine AGO connue : 10/06/2030' });
    expect(lignesAgoConnues({ portee: 'copropriete', libelle: 'C', derniere: null, prochaine: null }))
      .toEqual({ derniere: `Dernière AGO connue pour la copropriété : ${MOT_AUCUNE_CONNUE}`, prochaine: `Prochaine AGO connue : ${MOT_AUCUNE_CONNUE}` });
    expect(lignesAgoConnues({ portee: 'immeuble', libelle: 'I', derniere: null, prochaine: null }).derniere)
      .toBe('Dernière AGO connue pour l’immeuble (aucune copropriété rattachée) : aucune connue');
    expect(dateAgoFr('2026-06-12')).toBe('12/06/2026');
  });
  it('d’où vient la date : l’adresse du bien (« ce bien » ou son numéro), la fiche copropriété, la reprise de l’ancienne date', () => {
    expect(sourceAgo({ origine: 'fiche_bien', lotId: 437, adresse: '10 rue _TEST AGO', lotCourant: 436 })).toBe('10 rue _TEST AGO (bien 437)');
    expect(sourceAgo({ origine: 'fiche_bien', lotId: 437, adresse: '10 rue _TEST AGO', lotCourant: 437 })).toBe('10 rue _TEST AGO (ce bien)');
    expect(sourceAgo({ origine: 'creation_bien', lotId: 437, adresse: null, lotCourant: null })).toBe('adresse inconnue (bien 437)');
    expect(sourceAgo({ origine: 'fiche_copropriete', lotId: null, adresse: null, lotCourant: 436 })).toBe('fiche copropriété');
    expect(sourceAgo({ origine: 'reprise', lotId: null, adresse: null, lotCourant: 436 })).toBe('reprise de l’ancienne date de l’immeuble');
  });
});

describe('🔴🔴 lues au niveau de la COPROPRIÉTÉ : la même date pour tous ses biens', () => {
  it('saisie sur le 437, elle est connue du 436 (même copropriété) : même date, même prochaine ; d’où elle vient', async () => {
    const a = await agoConnuesDuLot(436);
    const b = await agoConnuesDuLot(437);
    expect(a).toEqual({ portee: 'copropriete', libelle: '10 rue _TEST AGO', derniere: { date: '2026-06-12', source: '10 rue _TEST AGO (bien 437)' },
      prochaine: { date: '2030-06-10' } });
    expect(b).toEqual({ ...a, derniere: { date: '2026-06-12', source: '10 rue _TEST AGO (ce bien)' } });
    // l'historique lu est celui de la copropriété (jamais celui du seul bien)
    expect(base.lectures).toEqual([{ coproprieteId: 236, cle: '10 rue _test ago', lotId: null }, { coproprieteId: 236, cle: '10 rue _test ago', lotId: null }]);
  });
  it('une copropriété sans AG : « aucune connue » ; un parking nu (aucun immeuble) ou sans l’historique des AG : rien à dire', async () => {
    expect(await agoConnuesDuLot(900)).toEqual({ portee: 'copropriete', libelle: '5 rue _TEST AUTRE', derniere: null, prochaine: null });
    expect(await agoConnuesDuLot(950)).toBeNull();
    base.historique = false;
    expect(await agoConnuesDuLot(436)).toBeNull();
  });
  it('un bien à créer, par son adresse : la copropriété de l’adresse, sa date', async () => {
    expect(await agoConnuesPourAdresse('10 rue _TEST AGO')).toMatchObject({ portee: 'copropriete', derniere: { date: '2026-06-12', source: '10 rue _TEST AGO (bien 437)' } });
  });
});

describe('🔴🔴 le calcul « manquant » lit la même date (celle de la copropriété)', () => {
  it('436 et 437 (même copropriété, une AGO connue) : la dernière AGO ne manque pas ; 900 (sans AG) : elle manque ; la prochaine, jamais', async () => {
    const l436 = (await lireLot(436))!; const l437 = (await lireLot(437))!; const l900 = (await lireLot(900))!;
    expect([l436.etat.derniereAg, l437.etat.derniereAg, l900.etat.derniereAg]).toEqual(['2026-06-12', '2026-06-12', null]);
    expect(manquesBien(l436.etat)).not.toContain('agoDerniere');
    expect(manquesBien(l437.etat)).not.toContain('agoDerniere');
    expect(manquesBien(l900.etat)).toContain('agoDerniere');
    for (const l of [l436, l437, l900]) expect(manquesBien(l.etat)).not.toContain('agoProchaine');
  });
});
