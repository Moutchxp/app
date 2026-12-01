import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * ══ 🔴🔴 (Arno, 30/11/2026, 12h16) UNE RÉPONSE ENVOYÉE HÉRITE DU SUIVI DE FOND DE SA CONVERSATION ═══════════════════════════════════════
 * Cas de production : fil 40615, mail reçu 63523 classé sur 5 biens « ce mail + futurs échanges », réponse envoyée depuis l'application
 * restée « À classer ». Base simulée : rien n'est écrit. (Le parcours réel, cas par cas, a été rejoué en recette dans une transaction
 * annulée : `.captures/suivi-reponses/reproduction-recette-2026-11-30.txt`.)
 */
const requetes: { sql: string; params: unknown[] }[] = [];
let lignes: unknown[] = [];
vi.mock('../db/client', () => ({
  query: async (sql: string, params: unknown[] = []) => { requetes.push({ sql, params }); return { rows: lignes }; },
}));
let avecIntentions = true;
vi.mock('./schema', async (orig) => ({
  ...(await orig<typeof import('./schema')>()),
  periodesDisponibles: async () => true,
  envoiClassementDisponible: async () => avecIntentions,
}));

const { heriterLesReponsesEnvoyees, reponsesNonHeritees, sqlReponsesNonHeritees, AUTEUR_HERITAGE } = await import('./heritageReponsesRepo');
const { projeter } = await import('./periodesConversation');
type R = Awaited<ReturnType<typeof reponsesNonHeritees>>[number];

const plat = (s: string) => s.replace(/\s+/g, ' ');
const BIENS_40615 = ['480', '481', '482', '483', '484'].map((cle) => ({ cle, libelle: `bien ${cle}` }));
const reponse = (messageId: number, filId: number, o: Partial<R> = {}): R => ({
  messageId, filId, recuLe: '2026-11-30 12:07:00+01', objet: 'Re: Date d’Intervention SNC RD PROMOTION', fenetreId: 9,
  manquants: BIENS_40615, voie: 'repondre', ...o,
});
function deps(trouvees: R[], echoue: number[] = []) {
  const appels: { filId: number; auteur: unknown }[] = [];
  return {
    appels,
    d: {
      reponses: async () => trouvees,
      heriter: async (filId: number, auteur: unknown) => {
        appels.push({ filId, auteur });
        if (echoue.includes(filId)) throw new Error('base indisponible');
        return trouvees.filter((r) => r.filId === filId).reduce((n, r) => n + r.manquants.length, 0);
      },
    },
  };
}

beforeEach(() => { requetes.length = 0; lignes = []; avecIntentions = true; });

describe('🔴 la réponse envoyée DEPUIS L’APPLICATION hérite des biens de son suivi de fond', () => {
  it('le cas d’Arno : une réponse, 5 biens du fond, son fil projeté une fois par la passe de la relève, sans auteur humain', async () => {
    const { d, appels } = deps([reponse(63530, 40615)]);
    const issue = await heriterLesReponsesEnvoyees({ deps: d });
    expect(appels).toEqual([{ filId: 40615, auteur: AUTEUR_HERITAGE }]);
    expect(AUTEUR_HERITAGE).toEqual({ id: null, libelle: 'suivi de la conversation' });
    expect(issue).toEqual({ reponses: 1, fils: 1, gestes: 5, enEchec: [] });
  });
  it('la capture immédiate d’un envoi lance la passe APRÈS les intentions du composeur (« ce mail uniquement » posé à l’envoi passe d’abord)', () => {
    const src = readFileSync(path.join(__dirname, 'captureImmediateReelle.ts'), 'utf8');
    const bloc = src.slice(src.indexOf('appliquerIntentions: async'), src.indexOf('},\n  };'));
    const i = (s: string) => bloc.indexOf(s);
    expect(i('heriterLesReponsesEnvoyees()')).toBeGreaterThan(-1);
    for (const avant of ['appliquerCiblesEnAttente', 'appliquerClassementsEnAttente', 'appliquerPartiesEnAttente', 'appliquerInterneEnAttente', 'appliquerHorsGestionEnAttente']) {
      expect(i(avant)).toBeGreaterThan(-1);
      expect(i(avant)).toBeLessThan(i('heriterLesReponsesEnvoyees()'));
    }
  });
  it('un envoi dont le rattachement choisi dans le composeur n’est pas encore appliqué (dans ce fil) attend : il passe d’abord', () => {
    expect(plat(sqlReponsesNonHeritees(true))).toContain('FROM gestion_envoi_classement ec JOIN gestion_envoi e ON e.id = ec.envoi_id WHERE ec.applique_le IS NULL AND e.etat = \'envoye\' AND e.fil_id = m.fil_id');
    expect(plat(sqlReponsesNonHeritees(false))).not.toContain('gestion_envoi_classement'); // sans la migration 351 : la table n'est nommée nulle part
  });
});

describe('🔴 la réponse partie de GMAIL directement (relève) est cherchée aussi', () => {
  it('aucune ligne d’envoi n’est exigée : seul le sens « envoyé » compte', () => {
    const sql = plat(sqlReponsesNonHeritees(true));
    expect(sql).toContain("m.sens = 'envoye'");
    expect(sql).toContain('FROM envois r'); // la voie est lue À CÔTÉ (sous-requête), jamais par une jointure qui l'exigerait
    expect(sql).toContain("coalesce(r.voie, '') <> 'transferer'");
  });
  it('la voie rendue : null = Gmail directement', async () => {
    lignes = [{ message_id: '63531', fil_id: '40615', recu_le: 'x', objet: 'Re: …', fenetre_id: '9', voie: null, manquants: BIENS_40615 },
      { message_id: '63532', fil_id: '40615', recu_le: 'x', objet: 'Re: …', fenetre_id: '9', voie: '', manquants: [BIENS_40615[0]] }];
    const r = await reponsesNonHeritees({ fenetre: '30 days', plafond: 10 });
    expect(r.map((x) => [x.messageId, x.voie, x.manquants.length])).toEqual([[63531, null, 5], [63532, 'sans brouillon', 1]]);
    // 🔴 (19h09) la sonde des boîtes annexes passe avant : la requête de la passe est celle qui lit « FROM envois r »
    expect(requetes.find((q) => q.sql.includes('FROM envois r'))?.params).toEqual(['30 days', 10, 5, 'document criterimmo']);
  });
  it('la relève lance la passe AVANT ses retours anticipés : un envoi qui vient de recevoir ses adresses n’y échappe plus', () => {
    const src = readFileSync(path.join(__dirname, 'suiteReleveReel.ts'), 'utf8');
    const corps = src.slice(src.indexOf('appliquerHorsGestionEnAttente()'));
    const passe = corps.indexOf('await heriterLesReponsesEnvoyees()');
    expect(passe).toBeGreaterThan(-1);
    expect(passe).toBeLessThan(corps.indexOf('const aFaire = await messagesSansAdresses()'));
    expect(passe).toBeLessThan(corps.indexOf("return issueSansRattachement('rien de nouveau à rattacher')"));
  });
});

describe('🔴 « Ce mail uniquement » : la réponse n’hérite pas (règle inchangée)', () => {
  it('une exception sur le mail reçu ne couvre pas la réponse : la projection ne lui donne aucun bien', () => {
    const exception = { messageId: 63523, classement: { sorte: 'biens' as const, biens: BIENS_40615 } };
    const p = projeter([63523, 63530], [], [exception]);
    expect(p.get(63523)?.biens).toHaveLength(5);
    expect(p.get(63530)).toBeUndefined();
  });
  it('la passe ne cherche que les réponses couvertes par une FENÊTRE vivante sur des biens — une exception n’en est pas une', () => {
    const sql = plat(sqlReponsesNonHeritees(true));
    expect(sql).toContain('FROM gestion_fil_periode p JOIN gestion_message d ON d.id = p.depuis_message_id');
    expect(sql).toContain('p.remplacee_le IS NULL AND d.fil_id = r.fil_id AND (d.recu_le, d.id) <= (r.recu_le, r.id)');
    expect(sql).toContain('ORDER BY d.recu_le DESC, d.id DESC, p.id DESC LIMIT 1');
    expect(sql).toContain("f.sorte = 'biens'");
  });
  it('une réponse qui porte elle-même « ce mail uniquement » (posé dans le composeur) garde sa décision', () => {
    expect(plat(sqlReponsesNonHeritees(true))).toContain('NOT EXISTS (SELECT 1 FROM gestion_message_exception e WHERE e.message_id = m.id AND e.retiree_le IS NULL)');
  });
});

describe('🔴 « Sortir du suivi » est respecté', () => {
  it('un bien sorti du suivi sur la réponse n’est pas « manquant » : elle n’est pas recherchée pour lui', () => {
    expect(plat(sqlReponsesNonHeritees(true))).toContain("x.cible_cle = b.cible_cle AND x.statut IN ('confirme', 'sorti')");
  });
  it('la projection est lancée SANS auteur humain : c’est la forme qui ne repose jamais un bien sorti (garde de projeterLeFil)', async () => {
    const { d, appels } = deps([reponse(63530, 40615, { manquants: [BIENS_40615[1]] })]);
    await heriterLesReponsesEnvoyees({ deps: d });
    expect(appels[0].auteur).toEqual({ id: null, libelle: 'suivi de la conversation' });
    const src = readFileSync(path.join(__dirname, 'periodeRepo.ts'), 'utf8');
    expect(src).toContain("if (sortis.has(`${m}|${b.cle}`)) continue;");
  });
});

describe('🔴 plusieurs biens, plusieurs réponses, plusieurs fils', () => {
  it('deux réponses du même fil : le fil n’est projeté qu’une fois ; un autre fil, une fois aussi', async () => {
    const { d, appels } = deps([reponse(63530, 40615), reponse(63533, 40615, { manquants: [BIENS_40615[4]] }), reponse(70001, 41000, { manquants: BIENS_40615.slice(0, 2) })]);
    const issue = await heriterLesReponsesEnvoyees({ deps: d });
    expect(appels.map((a) => a.filId)).toEqual([40615, 41000]);
    expect(issue).toEqual({ reponses: 3, fils: 2, gestes: 8, enEchec: [] });
  });
  it('un fil en échec n’arrête pas les autres, et la passe ne lève jamais (rien ne peut faire échouer un envoi ni une relève)', async () => {
    const { d, appels } = deps([reponse(1, 10), reponse(2, 20)], [10]);
    const issue = await heriterLesReponsesEnvoyees({ deps: d });
    expect(appels.map((a) => a.filId)).toEqual([10, 20]);
    expect(issue.enEchec).toEqual([10]);
    expect(issue.fils).toBe(1);
    const issue2 = await heriterLesReponsesEnvoyees({ deps: { reponses: async () => { throw new Error('x'); }, heriter: async () => 0 } });
    expect(issue2).toEqual({ reponses: 0, fils: 0, gestes: 0, enEchec: [] });
  });
  it('les biens manquants sont TOUS ceux du fond qui manquent (un par ligne de la fenêtre), lus dans la même requête', () => {
    const sql = plat(sqlReponsesNonHeritees(true));
    expect(sql).toContain('FROM gestion_fil_periode_bien b WHERE b.periode_id = f.id');
    expect(sql).toContain('x.manquants IS NOT NULL');
  });
  it('rien à faire : aucune projection', async () => {
    const { d, appels } = deps([]);
    expect(await heriterLesReponsesEnvoyees({ deps: d })).toEqual({ reponses: 0, fils: 0, gestes: 0, enEchec: [] });
    expect(appels).toEqual([]);
  });
});

describe('🔴 l’événement : la réponse suit l’événement du mail auquel elle répond', () => {
  it('mail reçu rangé dans un événement (« ce mail seul ») : la capture fait suivre la réponse (suivreLeMailDeplace), journalisé', async () => {
    const { suivreLeMailDeplace } = await import('./gestes');
    const vues: { sql: string; params: unknown[] }[] = [];
    const q = (async (sql: string, params: unknown[] = []) => {
      vues.push({ sql, params });
      if (sql.includes('FROM unnest')) return { rows: [{ rang: 1, evenement_id: 77, reference: 'GES-2026-000077' }] };
      if (sql.includes('INSERT INTO gestion_affectation')) return { rows: [{ id: 501 }] };
      return { rows: [] };
    }) as never;
    const r = await suivreLeMailDeplace(q, 63530, 40615, ['<63523@tcpe.fr>']);
    expect(r).toEqual({ suivi: true, evenementId: 77 });
    expect(vues.find((v) => v.sql.includes('INSERT INTO gestion_affectation'))?.params).toEqual([40615, 77, 63530, 'réponse à un mail déplacé : suit le mail', 'automatique']);
    expect(vues.some((v) => v.sql.includes('INSERT INTO gestion_journal'))).toBe(true);
  });
  it('et elle est appelée par l’écriture du message — celle de la relève ET de la capture immédiate (la même fonction)', () => {
    const capture = readFileSync(path.join(__dirname, 'captureRepo.ts'), 'utf8');
    expect(capture).toContain('await suivreLeMailDeplace(q, rows[0].id, filId, citationsDuMessage(m));');
    expect(readFileSync(path.join(__dirname, 'captureImmediateReelle.ts'), 'utf8')).toContain("const { ecrireMessage } = await import('./captureRepo');");
  });
});
