import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026, le soir) QUATRE CHAMPS OBLIGATOIRES POUR CRÉER UN ÉVÉNEMENT PAR LE BOUTON — LA RÈGLE ET LE SERVEUR ══
 *
 * DEMANDE D'ARNO, mot pour mot : « Les 4 champs [Titre, Date de début, Catégorie, Urgence] doivent obligatoirement être
 * renseignés pour pouvoir valider l'événement. Concernant la date, celle qui est déjà instruite par défaut dans son champ
 * est considérée comme validée par défaut, par contre ce champ peut être modifié, mais il ne doit jamais être vide. »
 *
 * CE QUI EST TENU ICI, base SIMULÉE (rien n'est écrit) :
 *   · la règle pure, lue par l'écran ET par le serveur : ce qui manque, champ par champ, et dans quel ordre on le signale ;
 *   · « non précisée » n'est PAS une réponse pour la catégorie ni pour l'urgence ;
 *   · la date : celle du jour est acceptée telle quelle ; vide, elle est refusée ; dans le futur, toujours refusée ;
 *   · le SERVEUR refuse chaque manque avec la phrase que l'écran écrit sous le champ, et n'écrit rien ;
 *   · 🔴 NON-RÉGRESSION : depuis un mail, la catégorie, l'urgence et la date restent facultatives — rien n'a changé.
 * L'écran (bouton inactif, phrases sous les champs, curseur) : `champsObligatoires.test.tsx`.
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
  evenementQualifieDisponible: async () => true, rattacheDepuisDisponible: async () => true,
  evenementConcerneDisponible: async () => true, deplacementsDeMailsDisponibles: async () => true,
}));
vi.mock('./contactExterneRepo', () => ({
  personnesDesBiens: async (cles: readonly string[]) => (cles.includes('900') ? [{
    cle: '900', adresseComplete: '12 rue _TEST OBLIGATOIRES, 75011 PARIS', nature: 'Appartement', typeBien: null,
    personnes: [{ sorte: 'proprietaire', cle: 'P-1', id: 1, nom: '_TEST PROPRIETAIRE', civilite: null, role: 'proprietaire', actif: true }],
  }] : []),
}));

const gestes = await import('./gestes');
const surLeBien = await import('./evenementSurLeBien');
const {
  CHAMPS_OBLIGATOIRES, manquesEvenementSansMail, premierManque,
  MOT_CATEGORIE_OBLIGATOIRE, MOT_DEBUT_OBLIGATOIRE, MOT_INTITULE_OBLIGATOIRE, MOT_URGENCE_OBLIGATOIRE,
} = await import('./evenementSansMail');
const { MOT_DEBUT_DANS_LE_FUTUR, NIVEAUX_URGENCE, TYPES_EVENEMENT } = await import('./evenementQualite');

/** Le compte de la session, fictif : jamais une vraie adresse dans une épreuve neuve. */
const ARNO = { id: 7, libelle: 'collaborateur.test@exemple.test' };
const LOT = [{ sorte: 'lot' as const, cle: '900', libelle: '12 rue _TEST OBLIGATOIRES, 75011 PARIS — lot 900' }];
const AUJOURDHUI = '2026-12-10';
/** Les quatre champs remplis : ce que la fenêtre envoie quand tout est bon. */
const REMPLI = { objet: '_TEST fuite salle de bains', debutLe: AUJOURDHUI, categorie: 'fuite_eau', urgence: 'haute' };
const ecritures = () => emis.filter((e) => /INSERT|UPDATE|DELETE/.test(e.sql));
const creation = () => emis.find((e) => e.sql.includes('INSERT INTO gestion_evenement ('));
/** Ce qui n'est PAS une réponse pour une liste : rien, du vide, le mot de l'option de départ, une valeur que la liste ne connaît pas. */
const PAS_UNE_REPONSE = [undefined, null, '', '   ', 'non précisée', 'Non précisée', 'non_precisee', 'autre', 42, {}, []];

beforeEach(() => {
  emis.length = 0;
  /* Jeudi 10/12/2026, 10 h à Paris : « aujourd'hui » ne dépend pas du jour où l'épreuve tourne. */
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
});
afterEach(() => { vi.useRealTimers(); });

describe('🔴🔴 la règle pure : ce qui manque, champ par champ', () => {
  it('les quatre champs remplis : rien ne manque', () => {
    const m = manquesEvenementSansMail(REMPLI);
    expect(m).toEqual({ intitule: null, debut: null, categorie: null, urgence: null });
    expect(premierManque(m)).toBeNull();
  });

  it('chaque phrase est celle qu’Arno lira sous le champ', () => {
    expect(manquesEvenementSansMail({ objet: '', debutLe: '', categorie: '', urgence: '' })).toEqual({
      intitule: 'Donnez un intitulé à l’événement pour le qualifier.',
      debut: 'Indiquez la date de début.',
      categorie: 'Choisissez une catégorie.',
      urgence: 'Choisissez un niveau d’urgence.',
    });
    expect([MOT_INTITULE_OBLIGATOIRE, MOT_DEBUT_OBLIGATOIRE, MOT_CATEGORIE_OBLIGATOIRE, MOT_URGENCE_OBLIGATOIRE]).toEqual([
      'Donnez un intitulé à l’événement pour le qualifier.', 'Indiquez la date de début.', 'Choisissez une catégorie.', 'Choisissez un niveau d’urgence.',
    ]);
  });

  it.each([
    ['intitule', { ...REMPLI, objet: '   ' }], ['debut', { ...REMPLI, debutLe: '' }],
    ['categorie', { ...REMPLI, categorie: '' }], ['urgence', { ...REMPLI, urgence: '' }],
  ] as const)('un seul manque (%s) : lui seul est signalé', (champ, v) => {
    const m = manquesEvenementSansMail(v);
    expect(Object.entries(m).filter(([, phrase]) => phrase !== null).map(([c]) => c)).toEqual([champ]);
    expect(premierManque(m)).toBe(champ);
  });

  it('🔴🔴 « non précisée » n’est PAS une réponse : ni pour la catégorie, ni pour l’urgence', () => {
    for (const v of PAS_UNE_REPONSE) {
      expect(manquesEvenementSansMail({ ...REMPLI, categorie: v }).categorie, `catégorie ${JSON.stringify(v)}`).toBe(MOT_CATEGORIE_OBLIGATOIRE);
      expect(manquesEvenementSansMail({ ...REMPLI, urgence: v }).urgence, `urgence ${JSON.stringify(v)}`).toBe(MOT_URGENCE_OBLIGATOIRE);
    }
  });

  it('toute VRAIE valeur de la liste est une réponse — la liste est lue à sa source', () => {
    expect(TYPES_EVENEMENT.length).toBeGreaterThan(0);
    expect(NIVEAUX_URGENCE.length).toBeGreaterThan(0);
    for (const t of TYPES_EVENEMENT) expect(manquesEvenementSansMail({ ...REMPLI, categorie: t.cle }).categorie, t.cle).toBeNull();
    for (const n of NIVEAUX_URGENCE) expect(manquesEvenementSansMail({ ...REMPLI, urgence: n.cle }).urgence, n.cle).toBeNull();
    /* le MOT affiché n'est pas la clé : « Travaux » ne passe pas pour « travaux » */
    expect(manquesEvenementSansMail({ ...REMPLI, categorie: 'Travaux' }).categorie).toBe(MOT_CATEGORIE_OBLIGATOIRE);
    expect(manquesEvenementSansMail({ ...REMPLI, urgence: 'Urgent' }).urgence).toBe(MOT_URGENCE_OBLIGATOIRE);
  });

  it('la date : vide, elle MANQUE ; présente, elle ne manque pas — même dans le futur (c’est un autre refus)', () => {
    for (const v of [undefined, null, '', '   ']) expect(manquesEvenementSansMail({ ...REMPLI, debutLe: v }).debut, JSON.stringify(v)).toBe(MOT_DEBUT_OBLIGATOIRE);
    for (const v of [AUJOURDHUI, '2026-12-01', '2026-12-11', 'demain']) expect(manquesEvenementSansMail({ ...REMPLI, debutLe: v }).debut, v).toBeNull();
  });

  it('on signale dans l’ordre de la fenêtre : titre, date de début, catégorie, urgence', () => {
    expect([...CHAMPS_OBLIGATOIRES]).toEqual(['intitule', 'debut', 'categorie', 'urgence']);
    expect(premierManque(manquesEvenementSansMail({ objet: '', debutLe: '', categorie: '', urgence: '' }))).toBe('intitule');
    expect(premierManque(manquesEvenementSansMail({ ...REMPLI, debutLe: '', categorie: '', urgence: '' }))).toBe('debut');
    expect(premierManque(manquesEvenementSansMail({ ...REMPLI, categorie: '', urgence: '' }))).toBe('categorie');
    expect(premierManque(manquesEvenementSansMail({ ...REMPLI, urgence: '' }))).toBe('urgence');
  });
});

describe('🔴🔴 le SERVEUR refuse chaque manque, avec la phrase de l’écran — et n’écrit rien', () => {
  const porte = async (nouveau: Record<string, unknown>) => {
    emis.length = 0;
    const r = await gestes.creerEvenementSansMail({ parties: LOT, ...nouveau } as never, ARNO);
    return { r, ecrit: ecritures() };
  };

  it('les quatre champs remplis : l’événement est créé, avec sa catégorie et son urgence', async () => {
    const { r } = await porte(REMPLI);
    expect(r).toEqual({ ok: true, evenementId: 31, reference: 'GES-2026-000031' });
    expect(creation()!.params).toContain('fuite_eau');
    expect(creation()!.params).toContain('haute');
  });

  it('🔴 titre vide ou fait d’espaces', async () => {
    for (const objet of ['', '   ', '\t', undefined, null]) {
      const { r, ecrit } = await porte({ ...REMPLI, objet });
      expect(r, JSON.stringify(objet)).toEqual({ ok: false, motif: MOT_INTITULE_OBLIGATOIRE });
      expect(ecrit).toEqual([]);
    }
  });

  it('🔴🔴 catégorie absente, vide, « non précisée » ou inconnue', async () => {
    for (const categorie of PAS_UNE_REPONSE) {
      const { r, ecrit } = await porte({ ...REMPLI, categorie });
      expect(r, JSON.stringify(categorie)).toEqual({ ok: false, motif: MOT_CATEGORIE_OBLIGATOIRE });
      expect(ecrit, JSON.stringify(categorie)).toEqual([]);
    }
    const { r } = await porte({ objet: REMPLI.objet, debutLe: AUJOURDHUI, urgence: 'haute' });   // le champ n'est pas envoyé du tout
    expect(r).toEqual({ ok: false, motif: MOT_CATEGORIE_OBLIGATOIRE });
  });

  it('🔴🔴 urgence absente, vide, « non précisée » ou inconnue', async () => {
    for (const urgence of PAS_UNE_REPONSE) {
      const { r, ecrit } = await porte({ ...REMPLI, urgence });
      expect(r, JSON.stringify(urgence)).toEqual({ ok: false, motif: MOT_URGENCE_OBLIGATOIRE });
      expect(ecrit, JSON.stringify(urgence)).toEqual([]);
    }
    const { r } = await porte({ objet: REMPLI.objet, debutLe: AUJOURDHUI, categorie: 'travaux' });
    expect(r).toEqual({ ok: false, motif: MOT_URGENCE_OBLIGATOIRE });
  });

  it('🔴🔴 date de début : celle du jour est acceptée ; vide ou absente, elle est refusée ; dans le futur, toujours refusée', async () => {
    expect((await porte({ ...REMPLI, debutLe: AUJOURDHUI })).r).toMatchObject({ ok: true });
    expect((await porte({ ...REMPLI, debutLe: '2026-12-01' })).r).toMatchObject({ ok: true });   // modifiée vers le passé
    for (const debutLe of ['', '   ', null, undefined]) {
      const { r, ecrit } = await porte({ ...REMPLI, debutLe });
      expect(r, JSON.stringify(debutLe)).toEqual({ ok: false, motif: MOT_DEBUT_OBLIGATOIRE });
      expect(ecrit).toEqual([]);
    }
    const sansLeChamp = await porte({ objet: REMPLI.objet, categorie: 'travaux', urgence: 'normale' });
    expect(sansLeChamp.r).toEqual({ ok: false, motif: MOT_DEBUT_OBLIGATOIRE });
    const futur = await porte({ ...REMPLI, debutLe: '2026-12-11' });
    expect(futur.r).toEqual({ ok: false, motif: MOT_DEBUT_DANS_LE_FUTUR });
    expect(futur.ecrit).toEqual([]);
  });

  it('toute vraie valeur de chaque liste est acceptée', async () => {
    for (const t of TYPES_EVENEMENT) for (const n of NIVEAUX_URGENCE) {
      expect((await porte({ ...REMPLI, categorie: t.cle, urgence: n.cle })).r, `${t.cle} / ${n.cle}`).toMatchObject({ ok: true });
    }
  });

  it('par ce que la route appelle (`creerEvenementSurLeBien`) : le corps du navigateur, relu champ par champ', async () => {
    const corps = (c: Record<string, unknown>) => surLeBien.creerEvenementSurLeBien('900', c, ARNO);
    emis.length = 0;
    expect(await corps({ ...REMPLI, categorie: null })).toEqual({ ok: false, motif: MOT_CATEGORIE_OBLIGATOIRE });
    expect(await corps({ ...REMPLI, categorie: 'non précisée' })).toEqual({ ok: false, motif: MOT_CATEGORIE_OBLIGATOIRE });
    expect(await corps({ ...REMPLI, urgence: null })).toEqual({ ok: false, motif: MOT_URGENCE_OBLIGATOIRE });
    expect(await corps({ ...REMPLI, urgence: ['haute'] })).toEqual({ ok: false, motif: MOT_URGENCE_OBLIGATOIRE });
    expect(await corps({ ...REMPLI, debutLe: null })).toEqual({ ok: false, motif: MOT_DEBUT_OBLIGATOIRE });
    expect(await corps({ ...REMPLI, debutLe: '' })).toEqual({ ok: false, motif: MOT_DEBUT_OBLIGATOIRE });
    expect(await corps({ ...REMPLI, objet: ' ' })).toEqual({ ok: false, motif: MOT_INTITULE_OBLIGATOIRE });
    expect(ecritures()).toEqual([]);
    expect(await corps(REMPLI)).toEqual({ ok: true, evenementId: 31, reference: 'GES-2026-000031' });
  });

  it('plusieurs manques : le serveur rend le premier, dans l’ordre titre, date, catégorie, urgence', async () => {
    expect((await porte({})).r).toEqual({ ok: false, motif: MOT_INTITULE_OBLIGATOIRE });
    expect((await porte({ objet: '_TEST' })).r).toEqual({ ok: false, motif: MOT_DEBUT_OBLIGATOIRE });
    expect((await porte({ objet: '_TEST', debutLe: AUJOURDHUI })).r).toEqual({ ok: false, motif: MOT_CATEGORIE_OBLIGATOIRE });
    expect((await porte({ objet: '_TEST', debutLe: AUJOURDHUI, categorie: 'litige' })).r).toEqual({ ok: false, motif: MOT_URGENCE_OBLIGATOIRE });
  });
});

describe('🔴🔴 NON-RÉGRESSION — depuis un mail, la catégorie, l’urgence et la date restent facultatives', () => {
  it('toute la conversation → événement neuf, sans catégorie ni urgence : créé, comme avant', async () => {
    const r = await gestes.affecter(3, { nouveau: { objet: '_TEST depuis un mail' } as never }, ARNO);
    expect(r).toMatchObject({ ok: true, evenementId: 31 });
    const ins = creation()!;
    expect(ins.params).not.toContain('fuite_eau');
    /* catégorie et urgence : NULL en base, c'est-à-dire « non précisée » — permis depuis un mail */
    expect(ins.sql.replace(/\s+/g, ' ')).toContain('categorie, urgence, ouvert_par');
    expect(ins.params[3]).toBeNull();
    expect(ins.params[4]).toBeNull();
  });

  it('ce mail seul → événement neuf, « non précisée » pour les deux : créé, comme avant', async () => {
    const r = await gestes.deplacerMessageVersNouveau(77, { objet: '_TEST depuis un mail', categorie: null, urgence: null } as never, ARNO);
    expect(r).toMatchObject({ ok: true, evenementId: 31 });
    expect(creation()!.params[3]).toBeNull();
    expect(creation()!.params[4]).toBeNull();
  });

  it('les trois phrases ne sont rendues QUE par la porte de la création sans mail', async () => {
    for (const r of [
      await gestes.affecter(3, { nouveau: { objet: '_TEST', categorie: 'non précisée', urgence: '' } as never }, ARNO),
      await gestes.deplacerMessageVersNouveau(77, { objet: '_TEST', categorie: '', urgence: 'inconnue' } as never, ARNO),
    ]) {
      expect(JSON.stringify(r)).not.toContain(MOT_CATEGORIE_OBLIGATOIRE);
      expect(JSON.stringify(r)).not.toContain(MOT_URGENCE_OBLIGATOIRE);
      expect(JSON.stringify(r)).not.toContain(MOT_DEBUT_OBLIGATOIRE);
      expect(r).toMatchObject({ ok: true });
    }
  });
});
