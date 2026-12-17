import type { Client as ClientPg } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) « SUIVIS ET HISTORIQUES » DE LA FICHE DU BIEN — EN BASE RÉELLE ═════════════════════════════════════════════════════════════
 * « Un mail envoyé ou reçu ici apparaît aussitôt dans le module, dans la boîte générale et dans le flux de l'historique du bien — et inversement. » ;
 * « Tests (ligne créée seulement si le suivi est utilisé, compteur juste, ordre, un mail écrit depuis la fiche visible dans le module et inversement, aucune
 * donnée dupliquée). »
 * Un mail de suivi est RANGÉ par la route d'envoi (`noterMailSuivi`, `noterMailEntretien` : la marque que le module d'écriture — le même, depuis la fiche
 * ou depuis le module — met dans le brouillon), puis capturé dans son fil ; ici, ces gestes sont rejoués par les VRAIES fonctions, sur la base de RECETTE,
 * dans UNE transaction ANNULÉE (rien n'est écrit) ; la fiche (`suivisDuBien`) et le module (`mailsDeLaBoite`, `lireSuiviAnnuel`) relisent la même chose.
 * Aucun mail ne part. À lancer seul :
 *   npx vitest run --config vitest.integration.config.ts app/lib/gestion/suivisDuBien.itest.ts
 */
const H = vi.hoisted(() => ({ c: null as unknown, n: 0 }));
vi.mock('../db/client', () => {
  const q = (text: string, params?: unknown[]) => {
    if (/^\s*(BEGIN|COMMIT|ROLLBACK|END|START\s+TRANSACTION)\b/i.test(text)) throw new Error(`épreuve : « ${text.trim().slice(0, 20)} » refusé (transaction annulée)`);
    return (H.c as ClientPg).query(text, params as never);
  };
  return {
    query: q,
    pool: { query: q, connect: async () => ({ query: q, release: () => undefined }) },
    closePool: async () => undefined,
    withTransaction: async <T,>(fn: (x: typeof q) => Promise<T>): Promise<T> => {
      const nom = `app_tx_${(H.n += 1)}`;
      await q(`SAVEPOINT ${nom}`);
      try { const r = await fn(q); await q(`RELEASE SAVEPOINT ${nom}`); return r; } catch (e) { await q(`ROLLBACK TO SAVEPOINT ${nom}`); throw e; }
    },
  };
});

const { Client } = await import('pg');
const { suivisDuBien } = await import('./suivisDuBienRepo');
const { mailsDeLaBoite } = await import('./boitesAnnexesRepo');
const { noterMailSuivi, lireSuiviAnnuel } = await import('../suivis/suiviAnnuelRepo');
const { noterMailEntretien } = await import('../location/mailEntretienRepo');

const URL_BASE = process.env.SUIVIS_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
const c = new Client({ connectionString: URL_BASE });
H.c = c;
let pret = false;
let lot = 0; let loc = 0; let fil = 0;
const ESSAI = '_TEST SUIVIS ET HISTORIQUES ITEST';

/** Un mail « parti » de la boîte d'un suivi, comme après l'envoi : la marque rangée par la route, l'envoi « envoye », le mail capturé dans un fil. */
async function mailParti(o: { cle: string; le: string; filId?: number; ranger: () => Promise<void>; simule?: boolean }): Promise<{ filId: number; messageId: number }> {
  await o.ranger();
  const filId = o.filId ?? Number((await c.query<{ id: string }>(`INSERT INTO gestion_fil (cle, objet_initial, etat) VALUES ($1, $2, 'a_classer') RETURNING id::text`,
    [`itest-suivis-historiques-${o.cle}`, `${ESSAI} — ${o.cle}`])).rows[0].id);
  const gmail = `${o.simule === true ? 'recette-' : ''}itest-suivis-historiques-${o.cle}`;
  await c.query(`INSERT INTO gestion_envoi (cle_idempotence, fil_id, message_id_rfc, dest_a, objet, auteur_libelle, etat, gmail_message_id, parti_le, parties_demandees)
    VALUES ($1, NULL, $2, '["a.jorel+itest@sansvisavis.com"]'::jsonb, $3, 'itest', 'envoye', $4, $5::timestamptz, false)`, [o.cle, `<${gmail}@test.invalid>`, `${ESSAI} — ${o.cle}`, gmail, o.le]);
  const { rows: [m] } = await c.query<{ id: string }>(`INSERT INTO gestion_message (fil_id, message_id, sens, de_adresse, de_nom, objet, recu_le, gmail_message_id, corps_texte)
    VALUES ($1, $2, 'envoye', 'gestion@test.invalid', 'Gestion', $3, $4::timestamptz, $5, 'itest') RETURNING id::text`, [filId, `<${gmail}@test.invalid>`, `${ESSAI} — ${o.cle}`, o.le, gmail]);
  return { filId, messageId: Number(m.id) };
}
/** Une réponse reçue dans un fil (elle le rejoint par ses en-têtes, comme à la relève). */
async function reponse(filId: number, le: string): Promise<void> {
  await c.query(`INSERT INTO gestion_message (fil_id, message_id, sens, de_adresse, de_nom, objet, recu_le, gmail_message_id, corps_texte)
    VALUES ($1, $2, 'recu', 'a.jorel+itest@sansvisavis.com', $3, 'RE: itest', $4::timestamptz, $5, 'itest')`, [filId, `<itest-rep-${le}@test.invalid>`, ESSAI, le, `itest-rep-${le}`]);
}
/** Les comptes qui diraient une copie : les tables du schéma, et les lignes des tables des suivis et des mails. */
async function empreinte(): Promise<string> {
  const { rows } = await c.query<{ x: string }>(`SELECT concat_ws('|', (SELECT count(*) FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace),
    (SELECT count(*) FROM gestion_suivi_mail), (SELECT count(*) FROM gestion_location_mail_entretien), (SELECT count(*) FROM gestion_location_mail_vingt),
    (SELECT count(*) FROM gestion_envoi), (SELECT count(*) FROM gestion_message), (SELECT count(*) FROM gestion_rattachement), (SELECT count(*) FROM gestion_journal)) AS x`);
  return rows[0].x;
}

beforeAll(async () => {
  try { await c.connect(); } catch { return; }
  const { rows } = await c.query<{ b: string; t: boolean }>(`SELECT current_database() AS b, to_regclass('public.gestion_suivi_mail') IS NOT NULL AS t`);
  if (rows[0]?.b !== 'svav_recette' || rows[0]?.t !== true) return;
  await c.query('BEGIN');
  lot = Number((await c.query<{ id: string }>(`INSERT INTO gestion_annuaire_lot (wippimmo_id, proprietaire_texte, statut_bien, adresse, code_postal, commune, entretien_a_prevoir, categorie)
    VALUES ('itest-suivis-historiques', $1, 'en_gestion', '2 rue _TEST Suivis itest', '92300', 'LEVALLOIS-PERRET', true, 'logement') RETURNING id::text`, [ESSAI])).rows[0].id);
  loc = Number((await c.query<{ id: string }>(`INSERT INTO gestion_annuaire_locataire (cle_personne, wippimmo_id, nom, prenom, nom_normalise) VALUES ('itest-suivis-loc', 'itest-suivis-loc', $1, 'Léa', lower($1)) RETURNING id::text`,
    [ESSAI])).rows[0].id);
  await c.query(`INSERT INTO gestion_annuaire_occupation (wippimmo_id, lot_wippimmo_id, lot_id, locataire_id, entree) VALUES ('itest-suivis-occ', 'itest-suivis-historiques', $1, $2, '2022-01-10')`, [lot, loc]);
  pret = true;
}, 30000);
afterAll(async () => { if (pret) await c.query('ROLLBACK'); await c.end().catch(() => undefined); });

describe('🔴🔴 « Suivis et historiques » sur la base de recette (transaction annulée)', () => {
  it('la base de recette est là, avec les tables des suivis (sinon RIEN ne serait éprouvé : l’épreuve échoue au lieu de passer à vide)', () => {
    expect(pret).toBe(true);
  });

  it('aucune ligne tant qu’aucun suivi n’est utilisé (le bien est pourtant suivi par les modules)', async () => {
    if (!pret) return;
    expect(await suivisDuBien(lot)).toEqual([]);
  });

  it('un mail écrit depuis la fiche (la marque de son module, rangée par la route d’envoi) : visible DANS LE MODULE, le même — et la ligne « Suivi … » naît', async () => {
    if (!pret) return;
    const m = await mailParti({ cle: 'itest-sh-al-1', le: '2026-12-01T10:00:00+01:00',
      ranger: () => noterMailSuivi({ suivi: 'assurance_locataire', lotId: lot, locataireId: loc, cleIdempotence: 'itest-sh-al-1', modele: 'rappel' }) });
    fil = m.filId;
    const fiche = await suivisDuBien(lot);
    expect(fiche.map((s) => [s.titre, s.mails])).toEqual([['Suivi Assurance locataire', 1]]);
    expect(fiche[0].dossiers.map((d) => [d.cle, d.intitule, d.echanges.nombre])).toEqual([[`${lot}-${loc}`, `Léa ${ESSAI} (locataire)`, 1]]);
    // le MODULE : sa boîte (la lecture commune) et son écran (`lireSuiviAnnuel`) montrent CE mail, sur la ligne du même dossier
    const boite = await mailsDeLaBoite('assurance_locataire', [lot]);
    expect(boite.get(`${lot}-${loc}`)?.map((x) => [x.messageId, x.filId])).toEqual([[m.messageId, m.filId]]);
    expect(fiche[0].dossiers[0].mails.map((x) => [x.messageId, x.filId])).toEqual([[m.messageId, m.filId]]);
    const ecran = await lireSuiviAnnuel('assurance_locataire', { nonLus: false });
    const ligne = ecran.lignes.find((x) => x.lotId === lot);
    expect(ligne?.cle).toBe(`${lot}-${loc}`);
    expect(ligne?.echanges?.nombre).toBe(fiche[0].dossiers[0].echanges.nombre);
  }, 60000);

  it('et inversement : la réponse reçue dans le fil, un mail écrit depuis un autre module — la fiche les compte, dans l’ordre du plus récemment actif', async () => {
    if (!pret) return;
    await mailParti({ cle: 'itest-sh-ent-1', le: '2026-12-05T09:00:00+01:00',
      ranger: () => noterMailEntretien({ lotId: lot, locataireId: loc, cleIdempotence: 'itest-sh-ent-1', modele: 'rappel' }) });
    expect((await suivisDuBien(lot)).map((s) => [s.module, s.mails, s.dernierLe])).toEqual([['entretiens', 1, '2026-12-05T09:00'], ['assurance_locataire', 1, '2026-12-01T10:00']]);
    await reponse(fil, '2026-12-10T11:30:00+01:00');
    const fiche = await suivisDuBien(lot);
    expect(fiche.map((s) => [s.module, s.mails, s.dernierLe])).toEqual([['assurance_locataire', 2, '2026-12-10T11:30'], ['entretiens', 1, '2026-12-05T09:00']]);
    const ecran = await lireSuiviAnnuel('assurance_locataire', { nonLus: false });
    expect(ecran.lignes.find((x) => x.lotId === lot)?.echanges?.nombre).toBe(2);
  }, 60000);

  it('un envoi SIMULÉ de la recette (« recette-… », jamais parti) ne compte ni pour le module ni pour la fiche', async () => {
    if (!pret) return;
    await mailParti({ cle: 'itest-sh-tf-simule', le: '2026-12-11T09:00:00+01:00', simule: true,
      ranger: () => noterMailSuivi({ suivi: 'taxe_fonciere', lotId: lot, proprietaireId: null, locataireId: loc, cleIdempotence: 'itest-sh-tf-simule', modele: 'demande' }) });
    expect((await suivisDuBien(lot)).some((s) => s.module === 'taxe_fonciere')).toBe(false);
    expect((await mailsDeLaBoite('taxe_fonciere', [lot])).size).toBe(0);
  }, 60000);

  it('🔴 AUCUNE DONNÉE DUPLIQUÉE : lire la fiche n’écrit rien, ne crée aucune table — les mails restent ceux des modules', async () => {
    if (!pret) return;
    const avant = await empreinte();
    await suivisDuBien(lot); await suivisDuBien(lot);
    expect(await empreinte()).toBe(avant);
    const { rows } = await c.query<{ n: string }>(`SELECT count(*)::text AS n FROM gestion_suivi_mail WHERE lot_id = $1`, [lot]);
    expect(rows[0].n).toBe('2');
  }, 60000);
});
