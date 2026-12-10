import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) LE CRÉATEUR ET LA DATE DE CRÉATION D'UN ÉVÉNEMENT — POINT 2 ══════════════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « chaque événement est taggé avec le nom de son créateur et la date de création, cela
 * permet de les filtrer après par le filtre “ouvert par” ».
 *
 * CE QUI EST TENU ICI, base SIMULÉE (rien n'est écrit) :
 *   · les TROIS portes de création (toute la conversation, ce mail seul, le bouton sans mail) écrivent le compte de la
 *     SESSION et l'heure du SERVEUR — rien de ce que le navigateur envoie n'y entre ;
 *   · la phrase de l'en-tête de frise : « Créé par Prénom NOM le JJ/MM/AAAA à HHhMM », et « créateur non enregistré »
 *     pour un événement ancien — sans rien remplir après coup ;
 *   · le filtre « Ouvert par » retrouve un événement créé par le bouton, par ce même créateur : aucun second champ.
 */
const emis: { sql: string; params: unknown[] }[] = [];
vi.mock('../db/client', () => {
  const query = async (sql: string, params: unknown[] = []) => {
    emis.push({ sql, params });
    if (sql.includes('INSERT INTO gestion_compteur')) return { rows: [{ dernier: 41 }], rowCount: 1 };
    if (sql.includes('INSERT INTO gestion_evenement (')) return { rows: [{ id: 41 }], rowCount: 1 };
    if (sql.includes('FROM gestion_fil')) return { rows: [{ id: 3, etat: 'a_classer' }], rowCount: 1 };
    if (sql.includes('FROM gestion_message WHERE id = $1 FOR UPDATE')) return { rows: [{ id: 77, fil_id: 3, objet: 'x' }], rowCount: 1 };
    if (sql.includes('INSERT INTO gestion_affectation')) return { rows: [{ id: 501 }], rowCount: 1 };
    if (sql.includes('SELECT reference FROM gestion_evenement')) return { rows: [{ reference: 'GES-2026-000041' }], rowCount: 1 };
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

const gestes = await import('./gestes');
const { jourParis } = await import('./historiqueBien');
const { momentDeCreation, ouvreurDe, texteCreePar, texteOuvertPar, MOT_CREATEUR_NON_ENREGISTRE } = await import('./ouvreurEvenement');
const { tableauBordEvenements } = await import('./tableauBordEvenements');
const { appliquerFiltres, choisirOuvreurs, LIGNE_PAR_DEFAUT } = await import('./ligneFiltresEvenements');

beforeEach(() => { emis.length = 0; });
const SESSION = { id: 7, libelle: 'c.test@exemple.test' };
const LOT = [{ sorte: 'lot' as const, cle: '900', libelle: '12 rue _TEST — lot 900' }];
/** Ce qu'un navigateur pourrait ajouter au formulaire pour se faire passer pour un autre : aucun de ces champs n'existe. */
const INTRUS = { ouvertPar: 42, ouvertParLibelle: 'un.autre@exemple.test', ouvert_par: 42, creePar: 42, auteur: { id: 42 }, ouvertLe: '2020-01-01', creeLe: '2020-01-01' };

describe('🔴🔴 les trois portes de création enregistrent le collaborateur connecté et l’heure du serveur', () => {
  const portes: [string, () => Promise<unknown>][] = [
    ['depuis un mail — toute la conversation', () => gestes.affecter(3, { nouveau: { objet: '_TEST', ...INTRUS } as never }, SESSION)],
    ['depuis un mail — ce mail seul', () => gestes.deplacerMessageVersNouveau(77, { objet: '_TEST', ...INTRUS } as never, SESSION)],
    /* 🔴🔴 (Arno, 10/12/2026, le soir) par le bouton, la date de début, la catégorie et l'urgence sont obligatoires : la porte
       les reçoit. La date est celle du jour où l'épreuve tourne (une date de début n'est refusée que dans le futur). */
    ['par le bouton — sans mail', () => gestes.creerEvenementSansMail({
      objet: '_TEST', parties: LOT, debutLe: jourParis(new Date()), categorie: 'travaux', urgence: 'normale', ...INTRUS } as never, SESSION)],
  ];
  it.each(portes)('%s', async (_nom, creer) => {
    expect(await creer()).toMatchObject({ ok: true, evenementId: 41 });
    const ins = emis.find((e) => e.sql.includes('INSERT INTO gestion_evenement ('))!;
    /* ouvert_par et ouvert_par_libelle : le compte de la SESSION */
    expect(ins.sql.replace(/\s+/g, ' ')).toContain('categorie, urgence, ouvert_par, ouvert_par_libelle, ouvert_le,');
    expect(ins.params[5]).toBe(7);
    expect(ins.params[6]).toBe('c.test@exemple.test');
    /* l'instant : NULL ⇒ coalesce(…, now()) — l'horloge du serveur, jamais une date reçue */
    expect(ins.params[9]).toBeNull();
    expect(ins.sql.replace(/\s+/g, ' ')).toContain(', now()),');
    for (const v of [42, 'un.autre@exemple.test', '2020-01-01']) expect(ins.params).not.toContain(v);
    /* et la ligne de création du journal (append-only, horodatée par la base) porte le même auteur */
    const j = emis.find((e) => e.sql.includes('INSERT INTO gestion_journal') && e.params[2] === 'ouverture')!;
    expect(j.params.slice(-2)).toEqual([7, 'c.test@exemple.test']);
    expect(String(j.params[5])).toMatch(/^carte GES-2026-000041 ouverte /);
    expect(emis.filter((e) => e.sql.includes('INSERT INTO gestion_evenement (')).every((e) => !e.params.includes(42))).toBe(true);
  });

  it('une session sans compte ne crée rien, par aucune porte', async () => {
    const sansCompte = { id: null, libelle: 'accès de secours' };
    expect(await gestes.affecter(3, { nouveau: { objet: '_TEST' } }, sansCompte)).toMatchObject({ ok: false });
    expect(await gestes.deplacerMessageVersNouveau(77, { objet: '_TEST' }, sansCompte)).toMatchObject({ ok: false });
    expect(await gestes.creerEvenementSansMail({ objet: '_TEST', parties: LOT }, sansCompte)).toMatchObject({ ok: false });
    expect(emis.some((e) => e.sql.includes('INSERT INTO gestion_evenement ('))).toBe(false);
  });

  it('les routes prennent l’auteur dans la session (`auteurDeLaRequete`), jamais dans le corps de la requête', () => {
    for (const f of [
      'app/(admin)/api/admin/gestion/fils/[id]/affectation/route.ts',
      'app/(admin)/api/admin/gestion/messages/[id]/affectation/route.ts',
      'app/(admin)/api/admin/gestion/biens/evenements/route.ts',
      'app/(admin)/api/admin/gestion/monga/route-logique.ts',
    ]) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).toContain('auteurDeLaRequete(request)');
      expect(src, f).not.toMatch(/corps\.(auteur|ouvertPar|ouvert_par|creePar)\b/);
    }
  });
});

describe('🔴 aucun champ en double : le créateur EST celui qui a ouvert l’événement', () => {
  it('la lecture commune part de la colonne écrite à la création, sinon de la ligne de création du journal', () => {
    const repo = readFileSync('app/lib/gestion/ouvreurEvenementRepo.ts', 'utf8');
    expect(repo).toContain('e.ouvert_par IS NOT NULL OR nullif(btrim(e.ouvert_par_libelle)');
    expect(repo).toContain("j.entite = 'evenement' AND j.entite_id = e.id AND j.action = 'ouverture' AND j.valeur_avant IS NULL");
  });
  it('la frise reçoit déjà le créateur et l’instant de création : la route n’a pas changé', () => {
    const route = readFileSync('app/(admin)/api/admin/gestion/evenements/[id]/frise/route.ts', 'utf8');
    expect(route).toContain('ouvreur: (await ouvreursDesEvenements([evenementId])).get(evenementId) ?? null,');
    expect(route).toContain("(SELECT to_char(min(j.horodatage) AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD HH24:MI:SS')");
    expect(route).toContain('ouvertureCreeeLe: rows[0].ouverture_creee_le ?? null,');
  });
});

describe('🔴🔴 l’en-tête de la frise : « Créé par Prénom NOM le JJ/MM/AAAA à HHhMM »', () => {
  const arnaud = ouvreurDe({ id: 2, libelle: 'a.jorel@sansvisavis.com', prenom: 'Arnaud', nom: 'Jorel' });
  it('l’instant, par découpage de l’heure de Paris rendue par la route — jamais un calcul de fuseau', () => {
    expect(momentDeCreation('2026-12-10 17:56:37')).toBe('10/12/2026 à 17h56');
    expect(momentDeCreation('2026-01-05T08:03:00')).toBe('05/01/2026 à 08h03');
    for (const v of [null, undefined, '', '10/12/2026', 'inconnu']) expect(momentDeCreation(v)).toBeNull();
  });
  it('un créateur connu : son nom, la date et l’heure', () => {
    expect(texteCreePar(arnaud, '2026-12-10 17:56:37')).toBe('Créé par Arnaud JOREL le 10/12/2026 à 17h56');
  });
  it('🔴 un événement ancien sans créateur : « créateur non enregistré » — rien n’est rempli après coup', () => {
    const nr = ouvreurDe({ id: null, libelle: null, prenom: null, nom: null });
    expect(texteCreePar(nr, '2026-09-23 22:23:23')).toBe(`Créé le 23/09/2026 à 22h23 — ${MOT_CREATEUR_NON_ENREGISTRE}`);
    expect(texteCreePar(nr, null)).toBe('Créateur non enregistré');
    expect(texteCreePar(null, null)).toBe('Créateur non enregistré');
    expect(MOT_CREATEUR_NON_ENREGISTRE).toBe('créateur non enregistré');
  });
  it('un instant absent du journal n’est pas remplacé par une autre date : la phrase s’arrête au nom', () => {
    expect(texteCreePar(arnaud, null)).toBe('Créé par Arnaud JOREL');
    expect(texteCreePar(arnaud, '')).toBe('Créé par Arnaud JOREL');
  });
  it('un événement né d’un automate (avant le 27/11/2026) le dit, comme « ouvert automatiquement »', () => {
    const auto = ouvreurDe({ id: null, libelle: 'relève automatique', prenom: null, nom: null });
    expect(texteCreePar(auto, '2026-10-01 07:00:00')).toBe('Créé automatiquement le 01/10/2026 à 07h00');
    expect(texteOuvertPar(auto)).toBe('ouvert automatiquement');
  });
});

describe('🔴🔴 le filtre « Ouvert par » retrouve un événement créé par le bouton, par son créateur', () => {
  /** Trois événements en cours : deux ouverts par Claire (dont un créé par le BOUTON, sans mail), un par Arnaud. */
  const claire = ouvreurDe({ id: 7, libelle: 'c.test@exemple.test', prenom: 'Claire', nom: 'Test' });
  const arnaud = ouvreurDe({ id: 2, libelle: 'a.jorel@sansvisavis.com', prenom: 'Arnaud', nom: 'Jorel' });
  const fait = (id: number, o: typeof claire) => ({
    id, ouvreur: o, type: null, urgence: null, ouvert: true, ouvertureLe: '2026-12-10T08:00:00Z', clotureLe: null,
    premierDevisLe: null, acceptationLe: null, interventionLe: null, montantAttenteCents: 0, montantAccepteCents: 0, nbDevisEnAttente: 0,
    nbDevisAcceptes: 0, nbDevisRefuses: 0, nbReouvertures: 0, derniereActiviteLe: '2026-12-10T08:00:00Z', avecMonga: false, avecBien: true,
  });
  const carte = (id: number, objet: string, nbFils: number) => ({
    evenementId: id, reference: `GES-2026-${String(id).padStart(6, '0')}`, objet, demandeur: null, adresseLibre: null,
    etat: 'a_traiter', ouvertLe: '2026-12-10T08:00:00Z', dernierEchangeLe: null, nbFils, nbMailsDeplaces: 0, attend: false,
    derniereEtape: null, derniereEtapeMonga: null, mongaMajLe: null, vuLe: null, mongaRefs: [], categorie: null, urgence: null,
    nbRecusNonLus: 0, nouveauteLe: null, bien: null, nbBiens: 1,
  });
  const tb = tableauBordEvenements([fait(41, claire), fait(42, claire), fait(43, arnaud)] as never,
    [41, 42, 43].map((id) => ({ evenementId: id, du: '2026-12-10T08:00:00Z', au: null })), new Date('2026-12-10T12:00:00Z'),
    [{ id: 7, prenom: 'Claire', nom: 'Test' }, { id: 2, prenom: 'Arnaud', nom: 'Jorel' }]);
  const CARTES = [carte(41, '_TEST créé par le bouton, sans mail', 0), carte(42, '_TEST créé depuis un mail', 1), carte(43, '_TEST autre', 1)];

  it('le filtre porte un choix par collègue, avec le nombre d’événements de chacun', () => {
    expect(tb.ouvreurs.map((o) => [o.cle, o.mot, o.n])).toEqual([['ouvert:u2', 'Arnaud JOREL', 1], ['ouvert:u7', 'Claire TEST', 2]]);
  });
  it('« Ouvert par : Claire TEST » liste ses deux événements — celui du bouton comme celui du mail', () => {
    const vus = appliquerFiltres(CARTES as never, choisirOuvreurs(LIGNE_PAR_DEFAUT, ['ouvert:u7']), tb.idsParFiltre).map((c) => c.evenementId);
    expect(vus.sort()).toEqual([41, 42]);
  });
  it('« Ouvert par : Arnaud JOREL » ne les liste pas', () => {
    const vus = appliquerFiltres(CARTES as never, choisirOuvreurs(LIGNE_PAR_DEFAUT, ['ouvert:u2']), tb.idsParFiltre).map((c) => c.evenementId);
    expect(vus).toEqual([43]);
  });
});
