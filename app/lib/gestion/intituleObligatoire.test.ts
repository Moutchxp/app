import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) L'INTITULÉ VIERGE ET OBLIGATOIRE DE « CRÉER UN ÉVÉNEMENT » — LES MOTS ET LE SERVEUR ══════
 *
 * DEMANDE D'ARNO, mot pour mot : « il faut que le champ de l'intitulé soit vierge avec l'obligation de le compléter
 * pour qualifier l'événement ».
 *
 * CE QUI EST TENU ICI, base SIMULÉE (rien n'est écrit, tout est « _TEST ») :
 *   · les trois phrases de la demande, à la lettre ;
 *   · le SERVEUR refuse une création sans mail dont l'intitulé est absent, vide ou fait d'espaces — et n'écrit rien ;
 *   · un intitulé saisi crée l'événement, enregistré sans espaces de début ni de fin ;
 *   · 🔴 NON-RÉGRESSION : les deux créations depuis un mail gardent leur propre refus, mot pour mot.
 * L'écran (champ vierge, bouton inactif, phrase sous le champ, aperçu) est tenu par `intituleObligatoire.test.tsx`.
 */
const emis: { sql: string; params: unknown[] }[] = [];
vi.mock('../db/client', () => {
  const query = async (sql: string, params: unknown[] = []) => {
    emis.push({ sql, params });
    if (sql.includes('INSERT INTO gestion_compteur')) return { rows: [{ dernier: 31 }], rowCount: 1 };
    if (sql.includes('INSERT INTO gestion_evenement (')) return { rows: [{ id: 31 }], rowCount: 1 };
    if (sql.includes('FROM gestion_fil')) return { rows: [{ id: 3, etat: 'a_classer' }], rowCount: 1 };
    if (sql.includes('FROM gestion_message WHERE id = $1 FOR UPDATE')) return { rows: [{ id: 77, fil_id: 3, objet: 'x' }], rowCount: 1 };
    if (sql.includes('INSERT INTO gestion_affectation')) return { rows: [{ id: 501 }], rowCount: 1 };
    if (sql.includes('SELECT reference FROM gestion_evenement')) return { rows: [{ reference: 'GES-2026-000031' }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  };
  return { query, withTransaction: async (fn: (q: typeof query) => unknown) => fn(query) };
});
vi.mock('./schema', async (orig) => ({
  ...(await orig<typeof import('./schema')>()),
  evenementQualifieDisponible: async () => true,
  rattacheDepuisDisponible: async () => true,
  evenementConcerneDisponible: async () => true,
  deplacementsDeMailsDisponibles: async () => true,
}));
/** Le bien d'essai, tel que le dépôt de l'annuaire le rendrait. */
vi.mock('./contactExterneRepo', () => ({
  personnesDesBiens: async (cles: readonly string[]) => (cles.includes('900') ? [{
    cle: '900', adresseComplete: '12 rue _TEST INTITULE, 75011 PARIS', nature: 'Appartement', typeBien: null,
    personnes: [
      { sorte: 'proprietaire', cle: 'P-1', id: 1, nom: '_TEST PROPRIETAIRE', civilite: null, role: 'proprietaire', actif: true },
      { sorte: 'locataire', cle: 'L-1', id: 3, nom: '_TEST LOCATAIRE', civilite: null, role: 'locataire_occupant' },
    ],
  }] : []),
}));

const gestes = await import('./gestes');
const surLeBien = await import('./evenementSurLeBien');
const {
  EXEMPLE_INTITULE, intituleManquant, MOT_INTITULE_A_SAISIR, MOT_INTITULE_OBLIGATOIRE, corpsCreationSansMail,
} = await import('./evenementSansMail');

const ARNO = { id: 7, libelle: 'a.jorel@sansvisavis.com' };
const LOT = [{ sorte: 'lot' as const, cle: '900', libelle: '12 rue _TEST INTITULE, 75011 PARIS — lot 900' }];
const ecritures = () => emis.filter((e) => /INSERT|UPDATE|DELETE/.test(e.sql));
const creation = () => emis.find((e) => e.sql.includes('INSERT INTO gestion_evenement ('));
/** Ce qu'un intitulé « vide » peut être : absent, vide, des espaces, une tabulation, un retour, des espaces insécables. */
const VIDES: unknown[] = [undefined, null, '', ' ', '      ', '\t', ' \n ', '  ', ' '];

beforeEach(() => {
  emis.length = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
});
afterEach(() => { vi.useRealTimers(); });

describe('🔴🔴 les mots de la demande d’Arno, à la lettre', () => {
  it('le texte d’aide du champ, le refus, et le mot de l’aperçu', () => {
    expect(EXEMPLE_INTITULE).toBe('Ex. : Fuite salle de bains, Remplacement chaudière…');
    expect(MOT_INTITULE_OBLIGATOIRE).toBe('Donnez un intitulé à l’événement pour le qualifier.');
    expect(MOT_INTITULE_A_SAISIR).toBe('(intitulé à saisir)');
  });
  it('le refus du serveur et celui de l’écran sont la MÊME phrase (une seule source)', () => {
    expect(gestes.MOTIF_EVENEMENT_SANS_TITRE).toBe(MOT_INTITULE_OBLIGATOIRE);
  });
  it('« l’intitulé manque » : absent, vide ou fait d’espaces — et rien d’autre', () => {
    for (const v of VIDES) expect(intituleManquant(v), JSON.stringify(v)).toBe(true);
    for (const v of [42, {}, [], true]) expect(intituleManquant(v), JSON.stringify(v)).toBe(true);   // jamais un intitulé
    for (const v of ['Fuite', '  Fuite salle de bains  ', '.', '0']) expect(intituleManquant(v), v).toBe(false);
  });
});

describe('🔴🔴 le SERVEUR refuse une création sans mail sans intitulé — et n’écrit rien', () => {
  it('par la porte d’écriture : absent, vide, espaces, tabulation, espaces insécables', async () => {
    for (const objet of VIDES) {
      emis.length = 0;
      const r = await gestes.creerEvenementSansMail({ objet, parties: LOT } as never, ARNO);
      expect(r, JSON.stringify(objet)).toEqual({ ok: false, motif: MOT_INTITULE_OBLIGATOIRE });
      expect(ecritures(), JSON.stringify(objet)).toEqual([]);
    }
  });
  it('par ce que la route appelle (`creerEvenementSurLeBien`) : le corps du navigateur, relu champ par champ', async () => {
    for (const corps of [{}, { objet: '' }, { objet: '   ' }, { objet: 42 }, { objet: null }, { objet: ['Fuite'] }, { titre: 'Fuite' }]) {
      emis.length = 0;
      const r = await surLeBien.creerEvenementSurLeBien('900', corps, ARNO);
      expect(r, JSON.stringify(corps)).toEqual({ ok: false, motif: MOT_INTITULE_OBLIGATOIRE });
      expect(ecritures(), JSON.stringify(corps)).toEqual([]);
    }
  });
  it('un intitulé qui n’est fait que de préfixes de mail (« Re: TR: ») ne qualifie rien non plus', async () => {
    expect(await gestes.creerEvenementSansMail({ objet: 'Re: TR: ', parties: LOT } as never, ARNO))
      .toEqual({ ok: false, motif: MOT_INTITULE_OBLIGATOIRE });
    expect(ecritures()).toEqual([]);
  });
  it('le reste du formulaire ne rachète pas un intitulé vide (type, urgence, note, date de début remplis)', async () => {
    const r = await surLeBien.creerEvenementSurLeBien('900',
      { objet: '  ', categorie: 'fuite_eau', urgence: 'haute', note: '_TEST note', debutLe: '2026-12-07' }, ARNO);
    expect(r).toEqual({ ok: false, motif: MOT_INTITULE_OBLIGATOIRE });
    expect(ecritures()).toEqual([]);
  });
});

describe('🔴🔴 intitulé saisi → l’événement est créé, enregistré sans espaces de début ni de fin', () => {
  it('par ce que la route appelle : le titre est celui qu’on a saisi, débarrassé de ses espaces autour', async () => {
    /* 🔴🔴 (Arno, 10/12/2026, le soir) la date de début, la catégorie et l'urgence sont obligatoires elles aussi : le corps les
       porte désormais (leurs refus sont tenus par `champsObligatoires.test.ts`). L'objet de ce cas reste l'intitulé. */
    const r = await surLeBien.creerEvenementSurLeBien('900',
      { objet: '   _TEST fuite salle de bains \t ', debutLe: '2026-12-10', categorie: 'fuite_eau', urgence: 'haute' }, ARNO);
    expect(r).toEqual({ ok: true, evenementId: 31, reference: 'GES-2026-000031' });
    expect(creation()!.params[1]).toBe('_TEST fuite salle de bains');
    /* l'adresse du bien ne s'y glisse pas : elle est sur la partie « lot », pas dans le titre */
    expect(String(creation()!.params[1])).not.toContain('12 rue');
    expect(emis.some((e) => e.sql.includes('INSERT INTO gestion_evenement_partie') && e.params[1] === 'lot' && e.params[2] === '900')).toBe(true);
    expect(emis.some((e) => e.sql.includes('gestion_affectation'))).toBe(false);   // toujours sans mail
  });
  it('le nettoyage est celui de toute création (`nettoyerObjet`) : rien autour, une seule espace entre deux mots, les mots intacts', async () => {
    await gestes.creerEvenementSansMail({ objet: ' _TEST Remplacement \t chaudière — 3e étage ', parties: LOT,
      debutLe: '2026-12-10', categorie: 'travaux', urgence: 'normale' } as never, ARNO);
    expect(creation()!.params[1]).toBe('_TEST Remplacement chaudière — 3e étage');
  });
  it('l’écran envoie déjà l’intitulé sans ses espaces autour (corps de la requête)', () => {
    const corps = corpsCreationSansMail('900', { objet: '  _TEST fuite  ', categorie: '', urgence: '', closLe: null, note: null }, true, null);
    expect(corps.nouveau.objet).toBe('_TEST fuite');
  });
});

describe('🔴 NON-RÉGRESSION — les deux créations depuis un mail gardent LEUR refus, mot pour mot', () => {
  it('toute la conversation : « Indiquez l’événement à rattacher, ou donnez un objet au nouvel événement. »', async () => {
    const r = await gestes.affecter(3, { nouveau: { objet: '   ' } as never }, ARNO);
    expect(r).toEqual({ ok: false, motif: 'Indiquez l’événement à rattacher, ou donnez un objet au nouvel événement.' });
    expect(ecritures()).toEqual([]);
  });
  it('ce mail seul : « Donnez un objet au nouvel événement. »', async () => {
    const r = await gestes.deplacerMessageVersNouveau(77, { objet: '   ' } as never, ARNO);
    expect(r).toEqual({ ok: false, motif: 'Donnez un objet au nouvel événement.' });
    expect(ecritures()).toEqual([]);
  });
  it('et un titre de mail (prérempli par l’écran) crée comme avant : aucun refus d’intitulé ne s’y invite', async () => {
    const r = await gestes.deplacerMessageVersNouveau(77, { objet: '12 rue _TEST INTITULE, 75011 PARIS — lot 900', parties: LOT } as never, ARNO);
    expect(r).toMatchObject({ ok: true, evenementId: 31 });
    expect(creation()!.params[1]).toBe('12 rue _TEST INTITULE, 75011 PARIS — lot 900');
  });
});
