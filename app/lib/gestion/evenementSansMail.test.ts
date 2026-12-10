import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) « CRÉER UN ÉVÉNEMENT » SANS PASSER PAR UN MAIL — POINT 1 ════════════════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « que l'on puisse créer un événement via un bouton “créer un événement” et que l'on
 * ne soit pas obligé de passer par un mail pour le faire (… il faut conserver aussi cette technique actuelle) ».
 *
 * CE QUI EST TENU ICI, base SIMULÉE (rien n'est écrit) :
 *   · les champs requis (titre, bien) et les refus (date de début dans le futur, illisible ; clôture avant la création) ;
 *     🔴🔴 depuis le soir du 10/12/2026, la date de début, la catégorie et l'urgence sont OBLIGATOIRES elles aussi (Arno :
 *     « Les 4 champs […] doivent obligatoirement être renseignés ») — tenu par `champsObligatoires.test.ts` ; les créations
 *     de ce fichier portent donc toutes les quatre champs (`COMPLET`) ;
 *   · le créateur et l'instant viennent du SERVEUR — rien de ce que le navigateur envoie n'y entre ;
 *   · la carte naît par la fonction de création partagée, SANS affectation (il n'y a pas de mail) ;
 *   · la date de début devient la date de début de rattachement, jamais la date d'ouverture ;
 *   · 🔴 NON-RÉGRESSION : les deux créations depuis un mail écrivent exactement ce qu'elles écrivaient.
 */
const emis: { sql: string; params: unknown[] }[] = [];
let colonne410 = true;
let migration268 = true;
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
  evenementQualifieDisponible: async () => migration268,
  rattacheDepuisDisponible: async () => colonne410,
  evenementConcerneDisponible: async () => true,
  deplacementsDeMailsDisponibles: async () => true,
}));
/** Le bien d'essai, tel que le dépôt de l'annuaire le rendrait : un propriétaire en cours, un ancien ; un locataire en place, un sorti. */
const personnesDesBiens = vi.fn(async (cles: readonly string[]) => (cles.includes('900') ? [{
  cle: '900', adresseComplete: '12 rue _TEST BOUTON, 75011 PARIS', nature: 'Appartement', typeBien: null,
  personnes: [
    { sorte: 'proprietaire', cle: 'P-1', id: 1, nom: '_TEST PROPRIETAIRE', civilite: null, role: 'proprietaire', actif: true },
    { sorte: 'proprietaire', cle: 'P-0', id: 2, nom: '_TEST ANCIEN PROPRIETAIRE', civilite: null, role: 'proprietaire', actif: false },
    { sorte: 'locataire', cle: 'L-1', id: 3, nom: '_TEST LOCATAIRE', civilite: null, role: 'locataire_occupant' },
    { sorte: 'locataire', cle: 'L-0', id: 4, nom: '_TEST LOCATAIRE SORTI', civilite: null, role: 'locataire_sortant' },
  ],
}] : []));
vi.mock('./contactExterneRepo', () => ({ personnesDesBiens: (...a: [readonly string[]]) => personnesDesBiens(...a) }));

const gestes = await import('./gestes');
const surLeBien = await import('./evenementSurLeBien');
const {
  debutEvenement, MOT_DEBUT_DANS_LE_FUTUR, MOT_DEBUT_ILLISIBLE, MOT_DEBUT_OBLIGATOIRE, MOT_CLOTURE_AVANT_OUVERTURE,
} = await import('./evenementQualite');
const { corpsCreationSansMail, motEvenementCree, MOT_CREER_UN_EVENEMENT } = await import('./evenementSansMail');

const norm = (s: string) => s.replace(/\s+/g, ' ');
const ARNO = { id: 7, libelle: 'a.jorel@sansvisavis.com' };
const LOT = [{ sorte: 'lot' as const, cle: '900', libelle: '12 rue _TEST BOUTON, 75011 PARIS — lot 900' }];
/** Les champs que la création sans mail EXIGE en plus du titre (Arno, 10/12/2026, le soir) : le bien, la date de début, la catégorie, l'urgence. */
const COMPLET = { parties: LOT, debutLe: '2026-12-10', categorie: 'travaux', urgence: 'normale' };
const creation = () => emis.find((e) => e.sql.includes('INSERT INTO gestion_evenement ('));
const journal = () => emis.filter((e) => e.sql.includes('INSERT INTO gestion_journal'));
const debut = () => emis.find((e) => e.sql.includes('SET rattache_depuis'));
const parties = () => emis.filter((e) => e.sql.includes('INSERT INTO gestion_evenement_partie')).map((e) => `${e.params[1]}:${e.params[2]}`);

beforeEach(() => {
  emis.length = 0; colonne410 = true; migration268 = true; personnesDesBiens.mockClear();
  /* Jeudi 10/12/2026, 10 h à Paris : « aujourd'hui » ne dépend pas du jour où l'épreuve tourne. */
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
});
afterEach(() => { vi.useRealTimers(); });

describe('🔴 la date de début, jugée par le module PUR', () => {
  /**
   * 🔴🔴 (Arno, 10/12/2026, le soir) « ce champ peut être modifié, mais il ne doit jamais être vide ».
   * CE QUE CE CAS EXIGEAIT LE MATIN DU MÊME JOUR : « vide ou absente → aujourd'hui (rien à écrire) » — `refus: null`. Le
   * défaut « aujourd'hui » est désormais posé par l'ÉCRAN, dans le champ ; vide, la date manque et rien n'est créé.
   */
  it('🔴🔴 vide ou absente → REFUSÉE (« Indiquez la date de début. ») ; aujourd’hui → rien à écrire', () => {
    for (const v of [undefined, null, '', '   ']) expect(debutEvenement('2026-12-10', v)).toEqual({ debutLe: null, avantLaCreation: null, refus: MOT_DEBUT_OBLIGATOIRE });
    expect(MOT_DEBUT_OBLIGATOIRE).toBe('Indiquez la date de début.');
    expect(debutEvenement('2026-12-10', '2026-12-10')).toEqual({ debutLe: '2026-12-10', avantLaCreation: null, refus: null });
  });
  it('un jour passé est retenu : c’est lui qui s’écrira', () => {
    expect(debutEvenement('2026-12-10', '2026-12-07')).toEqual({ debutLe: '2026-12-07', avantLaCreation: '2026-12-07', refus: null });
  });
  it('🔴 un jour dans le futur est REFUSÉ, même d’un seul jour', () => {
    expect(debutEvenement('2026-12-10', '2026-12-11').refus).toBe(MOT_DEBUT_DANS_LE_FUTUR);
    expect(debutEvenement('2026-12-10', '2027-01-01').refus).toBe(MOT_DEBUT_DANS_LE_FUTUR);
  });
  it('une valeur présente mais illisible est refusée : on ne la remplace pas en silence par aujourd’hui', () => {
    for (const v of ['demain', '2026-02-31', '10/12/2026', 20261210]) expect(debutEvenement('2026-12-10', v).refus).toBe(MOT_DEBUT_ILLISIBLE);
  });
});

describe('🔴🔴 créer sans mail : les champs requis et les refus — rien n’est écrit par un refus', () => {
  const refuse = async (nouveau: Record<string, unknown>, auteur = ARNO) => {
    const r = await gestes.creerEvenementSansMail(nouveau as never, auteur as never);
    expect(emis.filter((e) => /INSERT|UPDATE/.test(e.sql))).toEqual([]);
    return r;
  };
  it('sans titre', async () => {
    expect(await refuse({ objet: '   ', parties: LOT })).toEqual({ ok: false, motif: gestes.MOTIF_EVENEMENT_SANS_TITRE });
    expect(await refuse({ objet: 'Re: TR: ', parties: LOT })).toEqual({ ok: false, motif: gestes.MOTIF_EVENEMENT_SANS_TITRE });
  });
  it('sans bien : un événement sans mail ne tiendrait à rien', async () => {
    expect(await refuse({ objet: '_TEST fuite' })).toEqual({ ok: false, motif: gestes.MOTIF_EVENEMENT_SANS_BIEN });
    expect(await refuse({ objet: '_TEST fuite', parties: [{ sorte: 'proprietaire', cle: 'P-1' }] }))
      .toEqual({ ok: false, motif: gestes.MOTIF_EVENEMENT_SANS_BIEN });
  });
  it('🔴 date de début dans le futur : refusée PAR LE SERVEUR aussi', async () => {
    expect(await refuse({ objet: '_TEST fuite', parties: LOT, debutLe: '2026-12-11' })).toEqual({ ok: false, motif: MOT_DEBUT_DANS_LE_FUTUR });
  });
  it('date de début illisible', async () => {
    expect(await refuse({ objet: '_TEST fuite', parties: LOT, debutLe: 'hier' })).toEqual({ ok: false, motif: MOT_DEBUT_ILLISIBLE });
  });
  it('clôture avant le jour de la création : la règle de la création depuis un mail, rendue en refus', async () => {
    expect(await refuse({ objet: '_TEST fuite', ...COMPLET, closLe: '2026-12-01' })).toEqual({ ok: false, motif: MOT_CLOTURE_AVANT_OUVERTURE });
  });
  it('🔴 sans utilisateur connecté (session sans compte) : jamais un événement sans auteur', async () => {
    for (const a of [{ id: null, libelle: 'accès de secours' }, { id: 0, libelle: 'x' }]) {
      expect(await refuse({ objet: '_TEST fuite', parties: LOT }, a as never)).toEqual({ ok: false, motif: gestes.MOTIF_OUVERTURE_SANS_AUTEUR });
    }
  });
  it('sans la migration 268 (pas de table des parties) : refus qui le dit', async () => {
    migration268 = false;
    expect(await refuse({ objet: '_TEST fuite', ...COMPLET })).toEqual({ ok: false, motif: gestes.MOTIF_EVENEMENT_SANS_PARTIES });
    /* et c'est CETTE phrase qui est rendue, même sans catégorie ni urgence : sur une telle base elles n'ont nulle part où s'écrire */
    expect(await refuse({ objet: '_TEST fuite', parties: LOT, debutLe: '2026-12-10' })).toEqual({ ok: false, motif: gestes.MOTIF_EVENEMENT_SANS_PARTIES });
  });
});

describe('🔴🔴 créer sans mail : la carte naît par la création partagée, sans affectation', () => {
  it('référence au compteur, parties, journal — et AUCUNE affectation', async () => {
    const r = await gestes.creerEvenementSansMail({ objet: '_TEST fuite cuisine', ...COMPLET, categorie: 'fuite_eau', urgence: 'haute', note: 'à suivre' }, ARNO);
    expect(r).toEqual({ ok: true, evenementId: 31, reference: 'GES-2026-000031' });
    const ins = creation()!;
    expect(ins.params[0]).toBe('GES-2026-000031');
    expect(ins.params[1]).toBe('_TEST fuite cuisine');
    expect(ins.params).toContain('fuite_eau');
    expect(ins.params).toContain('haute');
    expect(ins.params).toContain('à suivre');
    expect(parties()).toEqual(['lot:900']);
    expect(emis.some((e) => e.sql.includes('gestion_affectation'))).toBe(false);
    expect(emis.some((e) => e.sql.includes('gestion_fil'))).toBe(false);
    expect(emis.some((e) => /DELETE\s+FROM|TRUNCATE/i.test(e.sql))).toBe(false);
  });

  it('🔴🔴 le créateur et l’instant sont posés par le serveur : l’auteur de la session, et now()', async () => {
    await gestes.creerEvenementSansMail({
      objet: '_TEST fuite', ...COMPLET, ouvertLe: '2020-01-01',
      /* ce qu'un navigateur malveillant pourrait ajouter : aucun de ces champs n'existe pour la création */
      ...({ ouvertPar: 42, ouvertParLibelle: 'quelqu’un d’autre', ouvert_par: 42, auteur: { id: 42 } } as object),
    } as never, ARNO);
    const ins = creation()!;
    expect(ins.params[5]).toBe(7);                              // ouvert_par : le compte de la session
    expect(ins.params[6]).toBe('a.jorel@sansvisavis.com');      // ouvert_par_libelle : son identifiant, écrit en texte
    expect(ins.params[9]).toBeNull();                           // l'ouverture : NULL ⇒ coalesce(…, now()) — l'horloge du serveur
    expect(ins.params).not.toContain(42);
    expect(ins.params).not.toContain('quelqu’un d’autre');
    expect(ins.params).not.toContain('2020-01-01');
    /* le journal de la création porte le même auteur, et dit d'où la carte est née */
    const j = journal().find((e) => e.params[2] === 'ouverture')!;
    expect(j.params).toContain(7);
    expect(j.params).toContain('a.jorel@sansvisavis.com');
    expect(j.params).toContain('carte GES-2026-000031 ouverte depuis la fiche du bien, sans mail');
    /* la reprise des ouvertures reconnaît la ligne de création à ce début-là */
    expect(readFileSync('app/lib/gestion/repriseOuverturesRepo.ts', 'utf8')).toContain("j.commentaire LIKE 'carte % ouverte%'");
  });

  it('🔴 la date de début devient le début de rattachement : aujourd’hui ⇒ la création ; un jour passé ⇒ le début de ce jour, à Paris', async () => {
    /* 🔴🔴 (Arno, 10/12/2026, le soir) ce cas commençait par une création SANS date (« vide ⇒ la création ») : une date vide
       est désormais refusée (voir `champsObligatoires.test.ts`). Restent les deux dates qu'on peut saisir. */
    await gestes.creerEvenementSansMail({ objet: '_TEST fuite', ...COMPLET, debutLe: '2026-12-10' }, ARNO);
    expect(debut()!.params).toEqual([31, null]);
    emis.length = 0;
    await gestes.creerEvenementSansMail({ objet: '_TEST fuite', ...COMPLET, debutLe: '2026-12-07' }, ARNO);
    const p = debut()!;
    expect(p.params).toEqual([31, '2026-12-07']);
    const sql = norm(p.sql);
    expect(sql).toContain("($2::date)::timestamp AT TIME ZONE 'Europe/Paris'");
    expect(sql).toContain('e.ouvert_le), e.ouvert_le)');       // jamais après la création, et la création quand rien n'est choisi
    /* 🔴 l'ouverture, elle, n'a pas bougé : toujours NULL ⇒ now() */
    expect(creation()!.params[9]).toBeNull();
    expect(creation()!.params).not.toContain('2026-12-07');
  });

  it('sans la migration 410 : la carte naît quand même, sans date de début écrite', async () => {
    colonne410 = false;
    expect((await gestes.creerEvenementSansMail({ objet: '_TEST fuite', ...COMPLET, debutLe: '2026-12-07' }, ARNO)).ok).toBe(true);
    expect(debut()).toBeUndefined();
  });

  it('une clôture à la création ferme la carte, comme depuis un mail', async () => {
    await gestes.creerEvenementSansMail({ objet: '_TEST fuite', ...COMPLET, debutLe: '2026-12-08', closLe: '2026-12-10' }, ARNO);
    expect(creation()!.params).toContain('2026-12-10');
  });
});

describe('🔴🔴 depuis la fiche du bien : le serveur lit le bien, son propriétaire et son locataire', () => {
  it('les parties viennent de la clé du bien — pas de ce que le navigateur envoie', async () => {
    const r = await surLeBien.creerEvenementSurLeBien('900', {
      objet: '_TEST dégât des eaux', categorie: 'fuite_eau', urgence: 'urgent', note: null, closLe: null, debutLe: '2026-12-08',
      parties: [{ sorte: 'lot', cle: '999', libelle: 'un autre bien' }, { sorte: 'locataire', cle: 'INTRUS', libelle: 'x' }],
      ouvertPar: 42, ouvertLe: '2020-01-01', messageOrigine: 5,
    }, ARNO);
    expect(r).toEqual({ ok: true, evenementId: 31, reference: 'GES-2026-000031' });
    /* le bien de la fiche, son propriétaire EN COURS, son locataire EN PLACE — ni l'ancien propriétaire, ni le locataire sorti */
    expect(parties()).toEqual(['lot:900', 'proprietaire:P-1', 'locataire:L-1']);
    expect(emis.find((e) => e.sql.includes('INSERT INTO gestion_evenement_partie'))!.params[3]).toBe('12 rue _TEST BOUTON, 75011 PARIS — lot 900');
    expect(creation()!.params[5]).toBe(7);
    expect(creation()!.params).not.toContain(42);
    expect(debut()!.params).toEqual([31, '2026-12-08']);
    expect(personnesDesBiens).toHaveBeenCalledWith(['900'], '2026-12-10');   // les personnes au jour d'aujourd'hui, à Paris
  });
  it('un bien inconnu : refus, et rien n’est écrit', async () => {
    expect(await surLeBien.creerEvenementSurLeBien('12345', { objet: '_TEST' }, ARNO)).toEqual({ ok: false, motif: surLeBien.MOTIF_BIEN_INCONNU });
    expect(await surLeBien.creerEvenementSurLeBien('   ', { objet: '_TEST' }, ARNO)).toEqual({ ok: false, motif: surLeBien.MOTIF_BIEN_INCONNU });
    expect(emis).toEqual([]);
  });
  it('un choix MODIFIÉ des personnes concernées remplace les locataires en place (le propriétaire reste) — la règle de la création depuis un mail', async () => {
    await surLeBien.creerEvenementSurLeBien('900', {
      objet: '_TEST', debutLe: '2026-12-10', categorie: 'travaux', urgence: 'normale',
      concernes: [{ sorte: 'libre', nom: '_TEST Voisin du dessous', email: null, telephone: null }],
    }, ARNO);
    expect(parties()).toEqual(['lot:900', 'proprietaire:P-1']);
    const c = emis.filter((e) => e.sql.includes('INSERT INTO gestion_evenement_concerne'));
    expect(c).toHaveLength(1);
    expect(c[0].params).toContain('_TEST Voisin du dessous');
  });
  it('le contexte de la fenêtre : le libellé du bien, ses propriétaires en cours, la sonde de la 268 — lecture seule', async () => {
    expect(await surLeBien.contexteCreationSurLeBien('900')).toEqual({
      cle: '900', libelle: '12 rue _TEST BOUTON, 75011 PARIS — lot 900', proprietaires: ['_TEST PROPRIETAIRE'], qualifie: true,
    });
    expect(await surLeBien.contexteCreationSurLeBien('12345')).toBeNull();
    expect(emis).toEqual([]);
  });
});

describe('🔴 les mots et le corps de la requête (module pur)', () => {
  it('le corps est celui de la création depuis un mail, plus la date de début — et sans parties', () => {
    expect(corpsCreationSansMail('900', { objet: '  _TEST fuite ', categorie: 'travaux', urgence: '', closLe: null, note: null, concernes: null }, true, '2026-12-07'))
      .toEqual({ bien: '900', nouveau: { objet: '_TEST fuite', categorie: 'travaux', urgence: null, closLe: null, note: null, debutLe: '2026-12-07' } });
    /* sans la 268 : ni type ni urgence, comme depuis un mail */
    expect(corpsCreationSansMail('900', { objet: 'x', categorie: 'travaux', urgence: 'haute', closLe: null, note: null }, false, null).nouveau)
      .toEqual({ objet: 'x', closLe: null, note: null, debutLe: null });
    /* un choix modifié des personnes concernées part tel quel */
    const c = corpsCreationSansMail('900', { objet: 'x', categorie: '', urgence: '', closLe: null, note: null, concernes: { modifie: true, choix: [{ sorte: 'libre', nom: 'A' }] } }, true, null);
    expect(c.nouveau.concernes).toEqual([{ sorte: 'libre', nom: 'A' }]);
    expect('parties' in c.nouveau).toBe(false);
  });
  it('le bouton s’appelle « Créer un événement », et le compte rendu nomme la référence', () => {
    expect(MOT_CREER_UN_EVENEMENT).toBe('Créer un événement');
    expect(motEvenementCree('GES-2026-000031')).toBe('Événement GES-2026-000031 créé : sa frise est dans le bloc « Événements » de cette fiche.');
    expect(motEvenementCree(null)).toContain('Événement créé');
  });
});

describe('🔴🔴 NON-RÉGRESSION — la création depuis un mail écrit exactement ce qu’elle écrivait', () => {
  it('« ce mail seul » : même journal, même début de rattachement (la date du mail), une affectation', async () => {
    const r = await gestes.deplacerMessageVersNouveau(77, { objet: 'Fuite', debutLe: '2026-12-01' } as never, ARNO);
    expect(r).toMatchObject({ ok: true, evenementId: 31 });
    expect(journal().find((e) => e.params[2] === 'ouverture')!.params).toContain('carte GES-2026-000031 ouverte depuis un échange');
    const p = debut()!;
    expect(norm(p.sql)).toContain('SET rattache_depuis = coalesce( (SELECT LEAST(m.recu_le, now()) FROM gestion_message m');
    expect(p.params).toEqual([31, 77, null]);                    // 🔴 la date de début envoyée est IGNORÉE : le début est la date du mail
    expect(emis.some((e) => e.sql.includes('INSERT INTO gestion_affectation'))).toBe(true);
  });
  it('« toute la conversation » : même journal, même début de rattachement, une affectation de l’échange', async () => {
    const r = await gestes.affecter(3, { nouveau: { objet: 'Fuite', messageOrigine: 77, debutLe: '2026-12-01' } as never }, ARNO);
    expect(r).toMatchObject({ ok: true, evenementId: 31 });
    expect(journal().find((e) => e.params[2] === 'ouverture')!.params).toContain('carte GES-2026-000031 ouverte depuis un échange');
    expect(debut()!.params).toEqual([31, 77, 3]);
    expect(emis.some((e) => e.sql.includes('INSERT INTO gestion_affectation'))).toBe(true);
  });
  it('il n’existe toujours qu’UNE création de carte dans le dépôt, et la nouvelle porte passe par elle', () => {
    const src = readFileSync('app/lib/gestion/gestes.ts', 'utf8');
    expect(src.match(/INSERT INTO gestion_evenement \(/g) ?? []).toHaveLength(2);   // les deux branches (268 ou non) de LA fonction
    expect(src.match(/await creerEvenementDansTransaction\(/g) ?? []).toHaveLength(3); // conversation, mail seul, sans mail
    expect(src).toContain('export async function creerEvenementSansMail(');
  });
});
