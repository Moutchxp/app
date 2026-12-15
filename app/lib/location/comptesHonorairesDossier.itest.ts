import type { Client as ClientPg } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026) « LA SÉLECTION OBLIGATOIRE POUR LES 2 QUESTIONS » — LE SERVEUR, EN BASE RÉELLE ═════════════════════════════════════════════
 * « dans l'écran [Nouveau locataire › Conditions d'entrée › Honoraires d'agence], on détermine par quel compte les honoraires de location arrivent dans
 * notre société. J'aimerais que tu vérifies que la sélection soit obligatoire pour les 2 questions » ; « les dossiers existants sans choix ne sont pas
 * modifiés ni bloqués à l'affichage ; ils doivent le renseigner seulement quand on les modifie ».
 * Ici : la base de RECETTE, de VRAIS dossiers sans conditions d'entrée, dans UNE transaction ANNULÉE à la fin (rien n'est écrit, journal compris) ; le
 * code passe par le même client (`db/client` redirigé : une transaction de l'application = un point de sauvegarde ; un BEGIN / COMMIT direct est refusé).
 * À lancer seul (jamais toute la suite d'intégration) :
 *   npx vitest run --config vitest.integration.config.ts app/lib/location/comptesHonorairesDossier.itest.ts
 */
const H = vi.hoisted(() => ({ c: null as unknown, n: 0 }));
vi.mock('../db/client', () => {
  const q = (text: string, params?: unknown[]) => {
    if (/^\s*(BEGIN|COMMIT|ROLLBACK|END|START\s+TRANSACTION)\b/i.test(text)) throw new Error(`épreuve : « ${text.trim().slice(0, 20)} » refusé (transaction annulée)`);
    return (H.c as ClientPg).query(text, params as never);
  };
  const client = () => {
    const pile: string[] = [];
    return {
      query: (text: string, params?: unknown[]) => {
        const t = text.trim().replace(/;$/, '').toUpperCase();
        if (t === 'BEGIN') { const n = `app_cx_${(H.n += 1)}`; pile.push(n); return (H.c as ClientPg).query(`SAVEPOINT ${n}`); }
        if (t === 'COMMIT') { const n = pile.pop(); return n === undefined ? Promise.resolve({ rows: [] }) : (H.c as ClientPg).query(`RELEASE SAVEPOINT ${n}`); }
        if (t === 'ROLLBACK') { const n = pile.pop(); return n === undefined ? Promise.resolve({ rows: [] }) : (H.c as ClientPg).query(`ROLLBACK TO SAVEPOINT ${n}`); }
        return q(text, params);
      },
      release: () => undefined,
    };
  };
  return {
    query: q,
    pool: { query: q, connect: async () => client() },
    closePool: async () => undefined,
    withTransaction: async <T,>(fn: (x: typeof q) => Promise<T>): Promise<T> => {
      const nom = `app_tx_${(H.n += 1)}`;
      await q(`SAVEPOINT ${nom}`);
      try { const r = await fn(q); await q(`RELEASE SAVEPOINT ${nom}`); return r; } catch (e) { await q(`ROLLBACK TO SAVEPOINT ${nom}`); throw e; }
    },
  };
});

const { Client } = await import('pg');
const { lireDossierLocation, modifierDossierLocation } = await import('./dossierLocationRepo');
const { refusDossier } = await import('./dossierLocation');
const { enregistrerActiviteBail } = await import('./suivi/suiviRepo');

const URL_BASE = process.env.COMPTES_ITEST_URL ?? 'postgresql://localhost:5432/svav_recette';
const c = new Client({ connectionString: URL_BASE });
H.c = c;
let pret = false;
const AUTEUR = { id: null, libelle: 'itest comptes honoraires' };
/** Les dossiers éprouvés, choisis dans la base (jamais un numéro écrit en dur). */
let sansConditions: number | undefined;
let avecConditions: number | undefined;
let bailNu: number | undefined;

/** Chaque cas entre un point de sauvegarde et son annulation : les cas ne se voient pas. */
async function cas<T>(f: () => Promise<T>): Promise<T> {
  await c.query('SAVEPOINT cas');
  try { return await f(); } finally { await c.query('ROLLBACK TO SAVEPOINT cas'); }
}
const ligne = async (id: number) => (await c.query<{ l: string | null; p: string | null; modifie: string | null }>(
  'SELECT compte_honoraires_locataire AS l, compte_honoraires_proprietaire AS p, modifie_le::text AS modifie FROM gestion_location_activite WHERE id = $1', [id])).rows[0];
const journal = async (id: number) => (await c.query<{ action: string; avant: string; apres: string }>(
  `SELECT action, valeur_avant AS avant, valeur_apres AS apres FROM gestion_journal WHERE entite = 'location_activite' AND entite_id = $1 AND auteur_libelle = $2 ORDER BY id`,
  [id, AUTEUR.libelle])).rows;

beforeAll(async () => {
  await c.connect();
  const { rows } = await c.query<{ ok: boolean }>(`SELECT current_database() = 'svav_recette'
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'gestion_location_activite' AND column_name = 'compte_honoraires_locataire') AS ok`);
  pret = rows[0]?.ok === true;
  if (!pret) return;
  await c.query('BEGIN');
  // un dossier « Bail » SANS conditions d'entrée dont le suivi s'enregistre SANS AUTRE MANQUE (des lignes reprises du fichier ont des montants à 3 décimales
  // ou deux cases exclusives cochées : leur Dossier de location est refusé pour cela, comme avant ce lot) — choisi par la règle elle-même, en lecture
  const candidats = (await c.query<{ id: number }>(`SELECT a.id::int AS id FROM gestion_location_activite a
      WHERE a.annule_le IS NULL AND a.type = 'bail' AND a.bail_id IS NOT NULL AND a.origine_contact IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM gestion_location_conditions_entree x WHERE x.bail_id = a.bail_id) ORDER BY a.id DESC LIMIT 300`)).rows.map((r) => r.id);
  for (const id of candidats) {
    const l = await lireDossierLocation(id);
    if (l.etat !== 'ok') continue;
    const s = { version: l.data.version, locataires: [], conditions: null, entretien: null, suivi: l.data.suivi, comptes: { locataire: 'agence' as const, proprietaire: 'gestion' as const } };
    if (refusDossier(l.data, s, { comptes: true }) === null) { sansConditions = id; break; }
  }
  avecConditions = (await c.query<{ id: number }>(`SELECT a.id::int AS id FROM gestion_location_activite a
      WHERE a.annule_le IS NULL AND a.type = 'bail' AND EXISTS (SELECT 1 FROM gestion_location_conditions_entree x WHERE x.bail_id = a.bail_id) ORDER BY a.id DESC LIMIT 1`)).rows[0]?.id;
  // un bail SANS conditions et SANS ligne, avec un occupant, qui n'est pas un « locataire en place » à la prise en gestion
  bailNu = (await c.query<{ id: number }>(`SELECT b.id::int AS id FROM gestion_bail b
      WHERE NOT EXISTS (SELECT 1 FROM gestion_location_conditions_entree x WHERE x.bail_id = b.id)
        AND NOT EXISTS (SELECT 1 FROM gestion_location_activite a WHERE a.bail_id = b.id AND a.annule_le IS NULL)
        AND EXISTS (SELECT 1 FROM gestion_annuaire_occupation o WHERE o.bail_id = b.id)
        AND (to_jsonb(b) ->> 'en_place_prise_gestion') IS DISTINCT FROM 'true' ORDER BY b.id DESC LIMIT 1`)).rows[0]?.id;
  if (sansConditions === undefined || avecConditions === undefined || bailNu === undefined) pret = false;
});
afterAll(async () => {
  await c.query('ROLLBACK').catch(() => undefined);
  await c.end().catch(() => undefined);
});

describe('🔴🔴 les deux comptes d’honoraires — le serveur (recette, transaction annulée)', () => {
  it('la base de recette est prête (564, dossiers d’essai trouvés)', () => {
    if (!pret) console.warn(`[comptesHonorairesDossier.itest] ${URL_BASE} : pas la recette, migration 564 absente ou dossiers introuvables — épreuve non jouée.`);
    expect(pret).toBe(true);
  });

  it('un dossier SANS conditions : il se LIT sans blocage, ses deux comptes « non renseignés » ; rien n’est écrit à la lecture', async () => {
    if (!pret) return;
    await cas(async () => {
      const avant = await ligne(sansConditions!);
      const l = await lireDossierLocation(sansConditions!);
      expect(l.etat).toBe('ok');
      if (l.etat !== 'ok') return;
      expect(l.data.conditions).toBeNull();
      expect(l.data.comptesLigne).toEqual({ locataire: null, proprietaire: null });
      expect(await ligne(sansConditions!)).toEqual(avant);
    });
  });

  it('« Modifier » le Dossier de location sans les deux comptes : REFUS du serveur, rien n’est écrit (ligne et journal)', async () => {
    if (!pret) return;
    await cas(async () => {
      const l = await lireDossierLocation(sansConditions!);
      if (l.etat !== 'ok') throw new Error('lecture');
      const avant = await ligne(sansConditions!);
      // une modification du bloc 4, sans les comptes : les DEUX manquent
      const r = await modifierDossierLocation(sansConditions!, { version: l.data.version, suivi: { ...l.data.suivi, origineContactPrecision: 'itest' } }, AUTEUR);
      expect(r).toEqual({ etat: 'refus', motif: 'Honoraires d’agence — reste à renseigner : Honoraires du locataire : compte bancaire transaction ou compte bancaire gestion ? · '
        + 'Honoraires du propriétaire : compte bancaire transaction ou compte bancaire gestion ?' });
      // un seul des deux : l'autre manque encore
      const r2 = await modifierDossierLocation(sansConditions!, { version: l.data.version, comptes: { locataire: 'agence', proprietaire: null } }, AUTEUR);
      expect(r2).toEqual({ etat: 'refus', motif: 'Honoraires d’agence — reste à renseigner : Honoraires du propriétaire : compte bancaire transaction ou compte bancaire gestion ?' });
      expect(await ligne(sansConditions!)).toEqual(avant);
      expect(await journal(sansConditions!)).toEqual([]);
    });
  });

  it('les deux comptes renseignés : écrits sur la LIGNE (564), journalisés champ par champ ; relus tels quels', async () => {
    if (!pret) return;
    await cas(async () => {
      const l = await lireDossierLocation(sansConditions!);
      if (l.etat !== 'ok') throw new Error('lecture');
      const r = await modifierDossierLocation(sansConditions!, { version: l.data.version, comptes: { locataire: 'agence', proprietaire: 'gestion' } }, AUTEUR);
      expect(r).toEqual({ etat: 'ok', data: { changements: [
        { bloc: 3, champ: 'Honoraires du locataire', avant: '(vide)', apres: 'Compte bancaire transaction' },
        { bloc: 3, champ: 'Honoraires du propriétaire', avant: '(vide)', apres: 'Compte bancaire gestion' },
      ] } });
      expect(await ligne(sansConditions!)).toMatchObject({ l: 'agence', p: 'gestion' });
      expect(await journal(sansConditions!)).toEqual([
        { action: 'location_dossier_comptes_honoraires', avant: '(vide)', apres: 'Compte bancaire transaction' },
        { action: 'location_dossier_comptes_honoraires', avant: '(vide)', apres: 'Compte bancaire gestion' },
      ]);
      const relu = await lireDossierLocation(sansConditions!);
      expect(relu.etat === 'ok' && relu.data.comptesLigne).toEqual({ locataire: 'agence', proprietaire: 'gestion' });
      // une valeur inconnue est refusée (jamais écrite)
      const v = relu.etat === 'ok' ? relu.data.version : '';
      expect((await modifierDossierLocation(sansConditions!, { version: v, comptes: { locataire: 'caisse', proprietaire: 'gestion' } }, AUTEUR)).etat).toBe('refus');
      expect(await ligne(sansConditions!)).toMatchObject({ l: 'agence', p: 'gestion' });
    });
  });

  it('la « Fiche locataire » (bloc 4 seul) d’un dossier sans conditions : non bloquée par les comptes (ses conditions les porteront)', async () => {
    if (!pret) return;
    await cas(async () => {
      const l = await lireDossierLocation(sansConditions!);
      if (l.etat !== 'ok') throw new Error('lecture');
      const r = await modifierDossierLocation(sansConditions!, { version: l.data.version, suivi: { ...l.data.suivi, origineContactPrecision: 'itest' } }, AUTEUR, { ficheLocataire: true });
      expect(r.etat === 'refus' && /Honoraires d’agence/.test(r.motif)).toBe(false);
    });
  });

  it('un dossier AVEC conditions : les comptes sont les leurs (obligatoires, NOT NULL) — aucun compte de ligne n’est lu ni exigé', async () => {
    if (!pret) return;
    await cas(async () => {
      const l = await lireDossierLocation(avecConditions!);
      expect(l.etat).toBe('ok');
      if (l.etat !== 'ok') return;
      expect(l.data.conditions).not.toBeNull();
      expect(l.data.comptesLigne).toBeUndefined();
      expect(['agence', 'gestion']).toContain(l.data.conditions!.valeurs.honorairesLocataire);
      expect(['agence', 'gestion']).toContain(l.data.conditions!.valeurs.honorairesProprietaire);
    });
  });

  it('une NOUVELLE ligne « Bail » pour un bail sans conditions d’entrée : REFUS, rien n’est inséré ; ses conditions dans le même geste : elle naît', async () => {
    if (!pret) return;
    await cas(async () => {
      const compte = async () => Number((await c.query('SELECT count(*) AS n FROM gestion_location_activite WHERE bail_id = $1', [bailNu])).rows[0].n);
      const avant = await compte();
      const saisie = { dateSignature: '2026-12-01', origineContact: 'internet', honoProprietaireHt: '100', honoLocataireHt: '100', apporteurTaux: '',
        mandatGestion: false, avecGestion: false, primeMode: 'aucune', ligneImportee: 'nouvelle' };
      const r = await enregistrerActiviteBail(bailNu!, saisie, AUTEUR);
      expect(r).toEqual({ etat: 'refus', motif: 'Honoraires d’agence : renseignez d’abord les conditions d’entrée du bail (le compte du locataire et celui du propriétaire) : rien n’a été enregistré.' });
      expect(await compte()).toBe(avant);
      const r2 = await enregistrerActiviteBail(bailNu!, saisie, AUTEUR, { conditionsEnCreation: true });
      expect(r2.etat === 'refus' && /Honoraires d’agence/.test(r2.motif)).toBe(false);
    });
  });
});
