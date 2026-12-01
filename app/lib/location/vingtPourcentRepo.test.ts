import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴 Arno (23/11/2026) — « 20 % à restituer », la LECTURE sur une base SIMULÉE : les sorties validées avec retenue (jamais une sortie annulée
 * depuis), les AGO OFFICIELLES de la copropriété (jamais les projetées enregistrées à la sortie), l'arrêté des comptes, le calcul à la lecture.
 */
const appels: string[] = [];
let sorties: Record<string, unknown>[] = [];
let faites: Record<string, unknown>[] = [];
let mailsLus: Record<string, unknown>[] = [];
const lecture = async (sql: string, _p?: unknown[]) => {
  const s = sql.replace(/\s+/g, ' ');
  appels.push(s);
  if (s.includes('AS j')) return { rows: [{ j: '2026-11-23' }] };
  // 🔴 (25/11/2026) les échanges suivent la SORTIE jusque dans « Restitutions faites » : une restitution, ses mails, le compte de son fil
  if (s.includes('FROM gestion_location_restitution_vingt f JOIN gestion_location_sortie_validee')) return { rows: faites };
  if (s.includes('FROM gestion_location_mail_vingt l JOIN gestion_envoi e')) return { rows: mailsLus };
  if (s.includes('FROM gestion_message m WHERE m.fil_id = ANY')) return { rows: [{ fil: '77', nombre: '3', dernier: '2026-11-20T09:00' }] };
  if (s.includes('FROM gestion_location_sortie_validee')) return { rows: sorties };
  return { rows: [] };
};
const query = vi.fn(lecture);
vi.mock('../db/client', () => ({ query: (sql: string, p?: unknown[]) => query(sql, p) }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
// 🔴 jamais la vraie boîte Gmail dans une épreuve : connexion absente
vi.mock('../gestion/lectureGmailReel', () => ({ depsNonLusCibles: () => ({ jeton: async () => null, lot: async () => ({ ok: false, motif: 'épreuve' }) }) }));
vi.mock('./agCoproprieteRepo', () => ({
  contexteAgDuLot: vi.fn(async (lotId: number) => (lotId === 9 ? { lotId, immeuble: { cle: 'c', libelle: '9 rue C' }, copropriete: null } : lotId === 1
    ? { lotId, immeuble: { cle: 'a', libelle: 'A rue' }, copropriete: { id: 10, libelle: 'Copro A', cle: 'a' } }
    : { lotId, immeuble: { cle: 'b', libelle: 'B rue' }, copropriete: { id: 20, libelle: 'Copro B', cle: 'b' } })),
  entreesAg: vi.fn(async (c: { coproprieteId: number | null }) => (c.coproprieteId === null
    ? [{ type: 'derniere', statut: 'officielle', date: '2026-02-01', nature: 'ago', origine: 'sortie' }, { type: 'derniere', statut: 'officielle', date: '2025-05-05', nature: 'ago', origine: 'fiche_bien' }]
    : c.coproprieteId === 10
    ? [{ type: 'derniere', statut: 'officielle', date: '2026-03-25', nature: 'ago' }, { type: 'prochaine', statut: 'projetee', date: '2027-01-01', nature: 'ago' }]
    : [])),
}));
vi.mock('./arreteComptesRepo', () => ({ arretesDe: vi.fn(async () => new Map([[10, { jour: 31, mois: 12 }]])) }));
const { lireSuiviVingtPourcent } = await import('./vingtPourcentRepo');

beforeEach(() => {
  appels.length = 0; faites = []; mailsLus = [];
  sorties = [
    { id: '5', lot_id: '1', date_sortie: '2026-11-15', valide_le: '2026-11-20', logement: '1 rue A', noms: ['DUPONT Alice'] },
    { id: '6', lot_id: '2', date_sortie: '2026-10-01', valide_le: '2026-10-02', logement: '2 rue B', noms: ['MARTIN Paul', 'MARTIN Léa'] },
  ];
});

describe('lireSuiviVingtPourcent', () => {
  it('seules les sorties AVEC retenue et toujours sorties (une sortie annulée n’y figure plus) ; lecture seule', async () => {
    await lireSuiviVingtPourcent();
    const s = appels.find((x) => x.includes('FROM gestion_location_sortie_validee'))!;
    expect(s).toContain('WHERE s.retenue_20');
    expect(s).toContain('AND o.sortie IS NULL');
    expect(appels.some((x) => /^(UPDATE|INSERT|DELETE)/.test(x))).toBe(false);
  });
  it('le calcul à la lecture : la projetée enregistrée à la sortie (01/01/2027) est IGNORÉE ; l’AGO qui compte = 25/03/2027 projetée', async () => {
    const r = await lireSuiviVingtPourcent();
    const a = r.lignes.find((l) => l.sortieId === 5)!;
    expect(a).toMatchObject({ locataires: ['DUPONT Alice'], copropriete: { id: 10, libelle: 'Copro A' }, arrete: { jour: 31, mois: 12 },
      suivi: { etat: 'ok', exercice: '2026-12-31', ago: { date: '2027-03-25', statut: 'projetee' }, limite: '2027-04-25' } });
  });
  it('« Dates / copropriétés manquantes » : la copropriété sans AGO ni arrêté, avec ses locataires ; la copropriété complète n’y est pas', async () => {
    const r = await lireSuiviVingtPourcent();
    expect(r.manquantes).toEqual([{ cle: 'copro-20', coproprieteId: 20, libelle: 'Copro B', immeuble: 'b', lotId: 2, manque: ['derniere_ago', 'arrete'], locataires: ['MARTIN Paul', 'MARTIN Léa'] }]);
    expect(r.lignes.find((l) => l.sortieId === 6)!.suivi).toEqual({ etat: 'sans_ago', exercice: null, mention: 'Dernière AGO inconnue' });
  });
  // 🔴 Arno (23/11/2026) — « cette date remonte dans la copropriété et redescend dans l'ensemble des biens concernés par les 20 % »
  it('l’arrêté, écrit UNE fois sur la copropriété, vaut pour TOUS ses locataires en attente (un autre bien, une autre sortie)', async () => {
    sorties = [
      { id: '5', lot_id: '1', date_sortie: '2026-11-15', valide_le: '2026-11-20', logement: '1 rue A', noms: ['DUPONT Alice'] },
      { id: '8', lot_id: '1', date_sortie: '2026-05-10', valide_le: '2026-05-12', logement: '1 rue A bis', noms: ['VOISIN Marc'] },
    ];
    const r = await lireSuiviVingtPourcent();
    expect(r.lignes.map((l) => [l.sortieId, l.arrete, l.suivi.etat === 'ok' ? l.suivi.exercice : null])).toEqual([
      [5, { jour: 31, mois: 12 }, '2026-12-31'], [8, { jour: 31, mois: 12 }, '2026-12-31']]);
    expect(r.manquantes).toEqual([]);
  });
  // 🔴 Arno (23/11/2026) — « Ne pas rattacher maintenant » : le bien figure dans « Dates / copropriétés manquantes » sous « Bien sans copropriété » (compté)
  it('un bien SANS copropriété : dans « Dates / copropriétés manquantes » (arrêté manquant), les dates gardées avec une sortie n’y comptent plus', async () => {
    sorties = [{ id: '12', lot_id: '9', date_sortie: '2026-11-10', valide_le: '2026-11-12', logement: '9 rue C', noms: ['SANS Copro'] }];
    const r = await lireSuiviVingtPourcent();
    expect(r.manquantes).toEqual([{ cle: 'immeuble-c', coproprieteId: null, libelle: '9 rue C', immeuble: 'c', lotId: 9, manque: ['arrete'], locataires: ['SANS Copro'] }]);
    const l = r.lignes[0];
    expect(l.copropriete).toBeNull();
    // la dernière AGO de la fiche du bien (05/05/2025) sert ; celle gardée avec une sortie (01/02/2026) non
    expect(l.suivi).toMatchObject({ etat: 'ok', ago: { date: '2027-05-05', statut: 'projetee' }, incertaine: true });
  });
});

/** 🔴🔴 Arno (24/11/2026, 23h53) — les coordonnées au strict minimum : « Prénom NOM », premier e-mail, premier téléphone formaté (lecture seule). */
describe('🔴🔴 les coordonnées des locataires et des propriétaires', () => {
  it('par sortie : ses locataires et les propriétaires du bien (titulaire puis indivision) ; premier e-mail, premier téléphone « 06 12 34 56 78 » ; « tel: » ; absent : null', async () => {
    query.mockImplementation(async (sql: string) => {
      const s = sql.replace(/\s+/g, ' '); appels.push(s);
      if (s.includes('AS j')) return { rows: [{ j: '2026-11-23' }] };
      // 🔴 (01/12/2026) la construction des coordonnées est partagée avec les entretiens : d'abord les locataires de chaque sortie, puis leurs fiches
      if (s.includes('AS sortie, o.locataire_id::text AS loc')) return { rows: [{ sortie: '5', loc: '101' }, { sortie: '6', loc: '102' }] };
      if (s.includes('FROM gestion_annuaire_locataire l WHERE l.id = ANY')) return { rows: [{ id: '101', nom: 'DUPONT', prenom: 'Alice' }, { id: '102', nom: 'MARTIN', prenom: null }] };
      if (s.includes('JOIN gestion_annuaire_proprietaire p ON p.id = x.pid')) return { rows: [{ lot: '1', id: '7', nom: 'DURAND', prenom: 'Jean', complet: 'DURAND Jean', civilite: 'M.' }, { lot: '1', id: '8', nom: 'SCI', prenom: null, complet: 'SCI Les Tilleuls', civilite: 'SCI' }] };
      if (s.includes('FROM gestion_annuaire_contact c')) return { rows: [
        { sujet: 'locataire', sujet_id: '101', sorte: 'email', valeur: 'alice@exemple.test', brute: 'alice@exemple.test' },
        { sujet: 'locataire', sujet_id: '101', sorte: 'email', valeur: 'autre@exemple.test', brute: 'autre@exemple.test' },
        { sujet: 'locataire', sujet_id: '101', sorte: 'telephone', valeur: '+33612345678', brute: '0612345678' },
        { sujet: 'proprietaire', sujet_id: '7', sorte: 'telephone', valeur: '+33145678901', brute: '01 45 67 89 01' }] };
      if (s.includes('FROM gestion_location_sortie_validee') && s.includes('array_agg(l.nom')) return { rows: sorties };
      return { rows: [] };
    });
    const lu = await lireSuiviVingtPourcent();
    const a = lu.lignes.find((l) => l.sortieId === 5)!;
    // 🔴 (25/11/2026, 22h06) + civilité, NOM de famille, adresse (mails de restitution)
    expect(a.contacts).toEqual({
      // 🔴 (Arno, 25/11/2026) + `emails` : toutes les adresses valables (« Envoyer un mail »), la première restant `email`
      // 🔴🔴 (Arno, 27/11/2026, 22h17) + `prenom` / `nomSepare` (les champs séparés de la fiche) et `telephones` (tous)
      locataires: [{ nom: 'Alice DUPONT', civilite: null, nomFamille: 'DUPONT', adresse: null, emails: ['alice@exemple.test', 'autre@exemple.test'], email: 'alice@exemple.test', telephone: { affiche: '06 12 34 56 78', lien: 'tel:+33612345678' },
        prenom: 'Alice', nomSepare: 'DUPONT', telephones: [{ affiche: '06 12 34 56 78', lien: 'tel:+33612345678' }] }],
      // 🔴 (Arno, 25/11/2026) + `nomCivil` : la civilité de PERSONNE devant le nom (« M. Jean DURAND ») ; une société garde son nom seul
      proprietaires: [{ nom: 'Jean DURAND', nomCivil: 'M. Jean DURAND', civilite: 'M.', nomFamille: 'DURAND', adresse: null, emails: [], email: null, telephone: { affiche: '01 45 67 89 01', lien: 'tel:+33145678901' },
        prenom: 'Jean', nomSepare: 'DURAND', telephones: [{ affiche: '01 45 67 89 01', lien: 'tel:+33145678901' }] },
        { nom: 'SCI Les Tilleuls', nomCivil: 'SCI Les Tilleuls', civilite: null, nomFamille: 'SCI', adresse: null, emails: [], email: null, telephone: null, prenom: null, nomSepare: 'SCI', telephones: [] }],
    });
    expect(lu.lignes.find((l) => l.sortieId === 6)!.contacts).toEqual({ locataires: [{ nom: 'MARTIN', civilite: null, nomFamille: 'MARTIN', adresse: null, emails: [], email: null, telephone: null, prenom: null, nomSepare: 'MARTIN', telephones: [] }], proprietaires: [] });
    expect(appels.some((x) => /^(INSERT|UPDATE|DELETE)/.test(x))).toBe(false);
  });
});

/** 🔴 Arno (25/11/2026) — pour le mail au syndic : les numéros de lot (le bien, puis ses annexes rattachées), le bâtiment, l'étage, le nom de la copropriété. */
describe('🔴 Arno (25/11/2026) — lots, bâtiment, étage, nom de la copropriété', () => {
  it('lus sur la fiche (colonnes présentes) : numLots = le lot puis ses annexes non détachées, sans doublon ; nom de la copropriété à part de son libellé', async () => {
    sorties = [{ id: '5', lot_id: '1', lot_cle: 'W1', num_lot: '12', num_annexes: ['45', '12', '78'], batiment: 'A', etage: '3', date_sortie: '2026-11-15', valide_le: '2026-11-20', logement: '1 rue A', noms: ['DUPONT Alice'] }];
    query.mockImplementation(async (sql: string) => {
      const s = sql.replace(/\s+/g, ' '); appels.push(s);
      if (s.includes('AS j')) return { rows: [{ j: '2026-11-23' }] };
      if (s.includes('FROM gestion_copropriete WHERE id = ANY')) return { rows: [{ id: '10', nom: 'Résidence Les Tilleuls' }] };
      if (s.includes('FROM gestion_location_sortie_validee')) return { rows: sorties };
      return { rows: [] };
    });
    const l = (await lireSuiviVingtPourcent()).lignes[0];
    expect([l.numLots, l.batiment, l.etage, l.copropriete?.nom, l.copropriete?.libelle]).toEqual([['12', '45', '78'], 'A', '3', 'Résidence Les Tilleuls', 'Copro A']);
    const s = appels.find((x) => x.includes('FROM gestion_location_sortie_validee'))!;
    expect(s).toContain('FROM gestion_lot_annexe ax JOIN gestion_annuaire_lot af ON af.id = ax.annexe_id WHERE ax.parent_id = lo.id AND af.annexe_detachee_le IS NULL');
    expect(s).toContain("nullif(btrim(lo.batiment), '') AS batiment");
  });
});

/** 🔴🔴 Arno (25/11/2026) — « l'historique des mails doit suivre le locataire quelle que soit la catégorie » : rattaché à la SORTIE, jusque dans « Restitutions faites ». */
describe('les échanges suivent la sortie', () => {
  it('une restitution faite garde les mails et les échanges de sa sortie (fil, nombre, dernier) ; lecture seule', async () => {
    query.mockImplementation(lecture); // une épreuve plus haut remplace la lecture simulée
    faites = [{ id: '1', sortie: '30', noms: ['FAIT Zoé'], logement: '8 rue Haute', date_sortie: '2026-09-01', date: '2026-11-21', restitue: '312.5', retenu: null, commentaire: null, par: 'Arno', le: '2026-11-21 10:00:00' }];
    mailsLus = [{ sortie: '30', modele: 'syndic', le: '2026-11-10T09:00', a: ['syndic@x.test'], cc: [], cci: [], message: '700', fil: '77' }];
    const r = await lireSuiviVingtPourcent();
    expect(r.faites![0]).toMatchObject({ sortieId: 30, mails: [{ messageId: 700, filId: 77, modele: 'syndic' }], echanges: { fils: [77], nombre: 3, dernierLe: '2026-11-20T09:00' } });
    const lu = appels.find((x) => x.includes('FROM gestion_location_mail_vingt l JOIN gestion_envoi e'))!;
    expect(lu).toContain('l.sortie_validee_id = ANY($1::bigint[])');
    expect(query.mock.calls.filter((c) => String(c[0]).includes('FROM gestion_location_mail_vingt')).at(-1)![1]).toEqual([[5, 6, 30]]);
    expect(appels.some((x) => /^(UPDATE|INSERT|DELETE)/.test(x))).toBe(false);
  });
  it('🔴🔴 (Arno, 25/11/2026, 22h51) une restitution faite porte la LIGNE de sa sortie (copropriété, AGO, exercice, dernière AGO) ; elle n’entre ni dans les catégories ni dans « Dates manquantes »', async () => {
    query.mockImplementation(async (sql: string, p?: unknown[]) => {
      const s = sql.replace(/\s+/g, ' ');
      // la sortie de la restitution, relue par son identifiant (lot 1 : copropriété 10, AGO du 25/03/2026, arrêté 31/12)
      if (s.includes('WHERE s.id = ANY($1::bigint[])') && s.includes('AS num_annexes')) {
        appels.push(s);
        return { rows: (p![0] as number[]).includes(30) ? [{ id: '30', lot_id: '1', date_sortie: '2026-03-31', valide_le: '2026-04-02', logement: '8 rue Haute', noms: ['FAIT Zoé'] }] : [] };
      }
      return lecture(sql, p);
    });
    faites = [{ id: '1', sortie: '30', noms: ['FAIT Zoé'], logement: '8 rue Haute', date_sortie: '2026-03-31', date: '2026-11-21', restitue: '312.5', retenu: null, commentaire: null, par: 'Arno', le: '2026-11-21 10:00:00' }];
    const r = await lireSuiviVingtPourcent();
    const l = r.faites![0].ligne!;
    expect(l).toMatchObject({ sortieId: 30, lotId: 1, locataires: ['FAIT Zoé'], copropriete: { id: 10, libelle: 'Copro A' }, immeuble: 'a', derniereAgo: '2026-03-25',
      suivi: { etat: 'ok', exercice: '2026-12-31' } });
    expect(r.lignes.map((x) => x.sortieId)).toEqual([5, 6]);
    expect(r.manquantes.flatMap((m) => m.locataires)).not.toContain('FAIT Zoé');
    const lu = appels.find((x) => x.includes('WHERE s.id = ANY($1::bigint[])') && x.includes('AS num_annexes'))!;
    expect(lu).not.toContain('NOT EXISTS (SELECT 1 FROM gestion_location_restitution_vingt');
    expect(query.mock.calls.find((c) => String(c[0]).replace(/\s+/g, ' ').includes('WHERE s.id = ANY($1::bigint[])') && String(c[0]).includes('AS num_annexes'))![1]).toEqual([[30]]);
    expect(appels.some((x) => /^(UPDATE|INSERT|DELETE)/.test(x))).toBe(false);
  });
  it('sans restitution faite : la sortie n’est pas relue (aucune requête de plus)', async () => {
    query.mockImplementation(lecture);
    await lireSuiviVingtPourcent();
    expect(appels.some((x) => x.includes('WHERE s.id = ANY($1::bigint[])') && x.includes('AS num_annexes'))).toBe(false);
  });
  it('🔴 (Arno, 25/11/2026, 22h51) les mails de la fenêtre « Faire restitution » (locataire ET partenaire) sont dans les échanges de la restitution, réponses comprises, et comptent', async () => {
    const fils: unknown[][] = [];
    query.mockImplementation(async (sql: string, p?: unknown[]) => {
      // le fil du locataire : le mail de restitution + SA réponse (rattachée au fil par la relève) ; le fil du partenaire : le mail seul
      if (sql.replace(/\s+/g, ' ').includes('FROM gestion_message m WHERE m.fil_id = ANY')) {
        fils.push(p![0] as unknown[]);
        return { rows: [{ fil: '81', nombre: '2', dernier: '2026-11-26T08:30' }, { fil: '82', nombre: '1', dernier: '2026-11-25T23:01' }] };
      }
      return lecture(sql, p);
    });
    faites = [{ id: '5', sortie: '40', noms: ['LACROIX Manon'], logement: '11 rue de l’Abreuvoir', date_sortie: '2026-03-31', date: '2026-11-25', restitue: '263.9', retenu: '36.1',
      commentaire: null, motif: 'régularisation de charges', par: 'Arnaud JOREL', le: '2026-11-25 23:00:00' }];
    mailsLus = [
      { sortie: '40', modele: 'restitution_locataire', le: '2026-11-25T23:00', a: ['a.jorel+locataire-lacroix@sansvisavis.com'], cc: [], cci: [], message: '910', fil: '81' },
      { sortie: '40', modele: 'restitution_partenaire', le: '2026-11-25T23:01', a: ['partenaire@exemple.test'], cc: [], cci: [], message: '911', fil: '82' }];
    const r = await lireSuiviVingtPourcent();
    const f = r.faites![0];
    expect(f.mails!.map((m) => [m.modele, m.filId, m.messageId])).toEqual([['restitution_locataire', 81, 910], ['restitution_partenaire', 82, 911]]);
    // 2 (mail + réponse du locataire) + 1 (partenaire) = 3 ; le dernier = la réponse
    // nonLus 0 : la base simulée ne rend aucun reçu à demander à Gmail (rien de non lu, sans appel) — voir nonLusCibles.test.ts
    expect(f.echanges).toEqual({ fils: [81, 82], nombre: 3, dernierLe: '2026-11-26T08:30', nonLus: 0 });
    expect(fils.at(-1)).toEqual([81, 82]);
    expect(appels.some((x) => /^(UPDATE|INSERT|DELETE)/.test(x))).toBe(false);
  });
});

/** 🔴 (Arno, 25/11/2026, 22h06) le NOM de famille d'une fiche, pour « Bonjour Madame BENOÎT » (mail de restitution). */
describe('nomDeFamille', () => {
  it('prénom à part : le nom ; fiche « NOM Prénom » : les mots en MAJUSCULES ; rien de sûr : null', async () => {
    const { nomDeFamille } = await import('./vingtPourcentRepo');
    expect(nomDeFamille('Sarah', 'BENOÎT')).toBe('BENOÎT');
    expect(nomDeFamille(null, 'BENOÎT Sarah')).toBe('BENOÎT');
    expect(nomDeFamille(null, 'DE LA TOUR Anne-Marie')).toBe('DE LA TOUR');
    expect(nomDeFamille(null, 'Sarah Benoît')).toBeNull();
    expect(nomDeFamille(null, '  ')).toBeNull();
  });
});
