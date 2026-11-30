import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 (Arno, 30/11/2026, 15h44) « lorsque l'on valide un nouveau locataire on reçoit un mail qui synthétise la nouvelle gestion et ici dans le
 * récapitulatif financier tout est à zéro, il faut aussi régler ce problème. » — décision (b) complétée ═══════════════════════════════════════════
 * Le VRAI code d'envoi (`notifierPortefeuille`, `mailApresPremierLocataire`, `donneesDuMail`, la composition) sur une base SIMULÉE : biens,
 * locations, journal du bien ; le transport est factice (aucun envoi), chaque mail « parti » est capturé.
 *   · bien LOUÉ à la prise en gestion : rien à la création ; UN mail « Nouveau mandat de gestion » à la validation du locataire en place, juste ;
 *   · bien VIDE : mail de création « Valorisation : à venir avec le premier locataire » (jamais 0,00 €), puis « Valorisation du mandat de gestion »
 *     au premier locataire, juste, une seule fois ; le 2ᵉ locataire : rien ;
 *   · taux absent : le mail nomme « taux de gestion non renseigné » ;
 *   · nouveau propriétaire ET propriétaire existant (déjà un autre bien) ; un bien d'avant la règle : aucun mail rétroactif.
 */
interface Lot { id: number; adresse: string; proprietaireId: number; enGestion: boolean; entreOccupe: boolean }
interface Occ { lotId: number; bailId: number; locataire: string; loyer: number | null; taux: number | null }
interface Ligne { entite: string; entite_id: number; action: string; valeur_apres: string | null; commentaire: string | null; survenu_le: string }
let lots: Lot[] = [];
let occs: Occ[] = [];
let journal: Ligne[] = [];
let tauxPropose: number | null = 6;
const PROPRIETAIRES: Record<number, string> = { 357: 'PASGRIMAUD Aymeric', 900: 'NOUVEAU Paul' };
const norme = (s: string): string => s.replace(/\s+/g, ' ');

async function repondre(sql: string, p: unknown[] = []): Promise<{ rows: unknown[]; rowCount: number }> {
  const s = norme(sql);
  const r = (rows: unknown[]) => ({ rows, rowCount: rows.length });
  const ids = (x: unknown): number[] => (Array.isArray(x) ? x.map(Number) : [Number(x)]);
  if (s.includes('pg_advisory_xact_lock')) return r([{}]);
  if (s.includes('SELECT count(*)::int AS n FROM gestion_annuaire_lot lo WHERE lo.id')) return r([{ n: lots.filter((l) => ids(p[0]).includes(l.id) && l.enGestion).length }]);
  if (s.includes('AND entre_occupe IS TRUE')) return r(lots.filter((l) => ids(p[0]).includes(l.id) && l.entreOccupe).map((l) => ({ id: String(l.id) })));
  if (s.startsWith('SELECT annexe_id::text')) return r([]);
  if (s.startsWith('SELECT identifiant, prenom, nom FROM admin_utilisateur')) return r([{ identifiant: 'jb.pons@sansvisavis.com', prenom: 'Jean-Baptiste', nom: 'PONS' }]);
  if (s.startsWith('SELECT identifiant FROM admin_utilisateur WHERE actif')) return r([{ identifiant: 'a.jorel@sansvisavis.com' }]);
  if (s.includes('FROM gestion_annuaire_lot lo WHERE lo.id = ANY($1::bigint[]) ORDER BY lo.adresse_normalisee')) {
    return r(lots.filter((l) => ids(p[0]).includes(l.id)).map((l) => ({ id: String(l.id), adresse: l.adresse, numero: 'app-x', categorie: 'logement', type_logement: null,
      nature: 'Appartement', surface: '44.65', etage: '1', porte: null, parent: null, proprietaire_id: String(l.proprietaireId) })));
  }
  if (s.includes('FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire l')) {
    return r(occs.filter((o) => ids(p[0]).includes(o.lotId)).map((o) => ({ lot_id: String(o.lotId), locataire: o.locataire, sortie: null,
      loyer_hc: o.loyer === null ? null : String(o.loyer), provisions: null, taux: o.taux === null ? null : String(o.taux), base: 'hc', cle: `b${o.bailId}`, bail_id: String(o.bailId) })));
  }
  if (s.includes('SELECT DISTINCT x.pid::text AS id')) return r([...new Set(lots.filter((l) => ids(p[0]).includes(l.id)).map((l) => l.proprietaireId))].map((id) => ({ id: String(id) })));
  if (s.includes('FROM gestion_annuaire_proprietaire p WHERE p.id = ANY')) {
    return r(ids(p[0]).map((id) => ({ id: String(id), nom: PROPRIETAIRES[id], tel: null, email: null, adresse: null, mg: null, mt: null })));
  }
  if (s.startsWith('INSERT INTO gestion_journal')) {
    const manuel = s.includes("VALUES ('annuaire_lot', $1");
    journal.push(manuel
      ? { entite: 'annuaire_lot', entite_id: Number(p[0]), action: String(p[1]), valeur_apres: p[2] as string, commentaire: p[3] as string, survenu_le: '2026-11-30T13:41:00Z' }
      : { entite: String(p[0]), entite_id: Number(p[1]), action: 'location_mail_portefeuille', valeur_apres: p[2] as string, commentaire: p[3] as string, survenu_le: '2026-11-30T13:41:00Z' });
    return r([]);
  }
  if (s.includes("FROM gestion_journal WHERE entite = 'annuaire_lot' AND entite_id = $1 AND action = ANY")) {
    return r(journal.filter((j) => j.entite === 'annuaire_lot' && j.entite_id === Number(p[0]) && (p[1] as string[]).includes(j.action))
      .map((j) => ({ action: j.action, valeur: j.valeur_apres, commentaire: j.commentaire, le: j.survenu_le })));
  }
  throw new Error(`requête inattendue : ${s.slice(0, 140)}`);
}

vi.mock('../db/client', () => ({
  query: (sql: string, p?: unknown[]) => repondre(sql, p),
  withTransaction: async <T,>(fn: (q: typeof repondre) => Promise<T>) => fn(repondre),
}));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));
vi.mock('./bailRepo', () => ({ bailDisponible: async () => true, sqlConditionsDe: () => 'true' }));
vi.mock('../gestion/statutBienRepo', () => ({ sqlStatutBien: async () => "'en_gestion'" }));
vi.mock('../gestion/coordonneeVivante', () => ({ conditionCoordonneeVivante: async () => '' }));
vi.mock('../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));
vi.mock('./mandatParBienRepo', () => ({ mandatParBienDisponible: async () => false }));
vi.mock('../adresse/personneAdresseRepo', () => ({ adressesOfficiellesDesPersonnes: async () => new Map() }));
vi.mock('../gestion/honorairesGestionRepo', () => ({ lireReglages: async () => ({ tauxDefautHt: 6, baseDefaut: 'hc', tva: [] }) }));
vi.mock('./suivi/suiviRepo', () => ({ tauxGestionDuBien: async () => tauxPropose }));

import { mailApresPremierLocataire, notifierPortefeuille, TRACE_MAIL_APRES_LOCATAIRE, TRACE_MAIL_REPORTE, TRACE_VALORISATION_ATTENDUE } from './mailPortefeuilleRepo';
import type { MessageAEnvoyer } from '../gestion/envoiGmail';
import type { TransportDemande } from '../gestion/envoiDemandeTache';

let partis: MessageAEnvoyer[] = [];
// Les montants portent des espaces insécables (`euros`) : comparés en espaces simples.
const nb = (x: string | null | undefined): string => (x ?? '').replace(/[\u00a0\u202f]/g, ' ');
const transport: TransportDemande = { async envoyer(m: MessageAEnvoyer) { partis.push({ ...m, objet: nb(m.objet), corps: nb(m.corps), corpsHtml: nb(m.corpsHtml) }); return { ok: true as const, id: null, factice: true }; } };
const CTX = { auteur: { id: 4, libelle: 'jb.pons@sansvisavis.com' }, tuile: 'Location' as const };
const creerBien = (lotId: number) => notifierPortefeuille({ sens: 'entree', proprietaireId: null, lotIds: [lotId], origine: null, exigerEnGestion: true, creation: true }, CTX, { transport });
const validerLocataire = (lotId: number, o: Omit<Occ, 'lotId'>) => { occs.push({ lotId, ...o }); return mailApresPremierLocataire([lotId], CTX, { transport }); };
const traces = (lotId: number) => journal.filter((j) => j.entite === 'annuaire_lot' && j.entite_id === lotId && j.action !== 'location_mail_portefeuille').map((j) => [j.action, j.valeur_apres]);

beforeEach(() => { lots = []; occs = []; journal = []; partis = []; tauxPropose = 6; });

describe('🔴 bien LOUÉ au moment de la prise en gestion : un seul mail, à la validation du locataire en place, juste', () => {
  it('propriétaire existant (PASGRIMAUD, déjà un autre bien) : rien à la création ; le mail « Nouveau mandat de gestion » au locataire, 900 € × 6 % = 54 € HT', async () => {
    lots = [{ id: 448, adresse: '42 Rue Rosenwald, PARIS', proprietaireId: 357, enGestion: true, entreOccupe: true },
      { id: 300, adresse: '1 rue Ancienne, PARIS', proprietaireId: 357, enGestion: true, entreOccupe: false }];
    const c = await creerBien(448);
    expect([c.envoye, c.ignore, c.motif, partis.length]).toEqual([false, true, 'reporté à la validation du locataire en place', 0]);
    expect(traces(448)).toEqual([[TRACE_MAIL_REPORTE, 'reporte']]);
    const v = await validerLocataire(448, { bailId: 549, locataire: 'MARTIN Léa', loyer: 900, taux: null });
    expect(v.envoye).toBe(true);
    expect(partis.map((m) => m.objet)).toEqual(['Nouveau mandat de gestion — PASGRIMAUD Aymeric — 1 lot — +54,00 € HT/mois']);
    expect(partis[0].corps).toContain('locataire en place : MARTIN Léa');
    expect(partis[0].corps).toContain('900,00 € × 6 % = 54,00 € HT / mois');
    expect(partis[0].corps).toContain('Honoraires de gestion générés : 54,00 € HT / mois (64,80 € TTC) · 648,00 € HT / an (777,60 € TTC)');
    expect(partis[0].corps).not.toContain('sans locataire en place');
    // son autre bien n'est pas dans ce mail
    expect(partis[0].corps).not.toContain('1 rue Ancienne');
    expect(await validerLocataire(448, { bailId: 550, locataire: 'DURAND Max', loyer: 950, taux: 6 })).toMatchObject({ ignore: true });
    expect(partis.length).toBe(1);
    expect(traces(448)).toEqual([[TRACE_MAIL_REPORTE, 'reporte'], [TRACE_MAIL_APRES_LOCATAIRE, 'nouveau_mandat']]);
  });
});

describe('🔴 bien VIDE : création « à venir », puis « Valorisation du mandat de gestion » au premier locataire, une seule fois', () => {
  it('nouveau propriétaire : la création dit « à venir » (jamais 0,00 €) ; le 1er locataire : la valorisation, juste, avec le rappel ; le 2ᵉ : rien', async () => {
    lots = [{ id: 539, adresse: '2 rue _TEST HONORAIRES, Puteaux', proprietaireId: 900, enGestion: true, entreOccupe: false }];
    const c = await creerBien(539);
    expect(c.envoye).toBe(true);
    expect(partis[0].objet).toBe('Nouveau mandat de gestion — NOUVEAU Paul — 1 lot — valorisation à venir avec le premier locataire');
    expect(partis[0].corps).toContain('sans locataire en place');
    expect(partis[0].corps).toContain('Valorisation : à venir avec le premier locataire');
    expect(partis[0].corps).not.toMatch(/0,00 €/);
    expect(partis[0].corpsHtml).not.toMatch(/0,00 €/);
    expect(traces(539)).toEqual([[TRACE_VALORISATION_ATTENDUE, 'attendue']]);

    await validerLocataire(539, { bailId: 594, locataire: 'LÉA _TEST', loyer: 1200, taux: 5 });
    expect(partis.length).toBe(2);
    expect(partis[1].objet).toBe('Valorisation du mandat de gestion — NOUVEAU Paul — 1 lot — +60,00 € HT/mois');
    expect(partis[1].corps).toContain('RAPPEL : Le mail « Nouveau mandat de gestion — NOUVEAU Paul — 1 lot — valorisation à venir avec le premier locataire » du');
    expect(partis[1].corps).toContain('1 200,00 € × 5 % = 60,00 € HT / mois');
    expect(partis[1].corpsHtml).toContain('Valorisation du mandat de gestion');
    expect(partis[1].a).toEqual(partis[0].a);

    occs = [];
    expect(await validerLocataire(539, { bailId: 601, locataire: 'SUIVANT', loyer: 1300, taux: 5 })).toMatchObject({ ignore: true });
    expect(partis.length).toBe(2);
  });
  it('propriétaire existant : même règle (le mail porte le lot concerné seul)', async () => {
    lots = [{ id: 540, adresse: '3 rue _TEST HONORAIRES C, Puteaux', proprietaireId: 357, enGestion: true, entreOccupe: false },
      { id: 300, adresse: '1 rue Ancienne, PARIS', proprietaireId: 357, enGestion: true, entreOccupe: false }];
    await creerBien(540);
    await validerLocataire(540, { bailId: 595, locataire: 'A', loyer: 900, taux: null });
    expect(partis.map((m) => m.objet)).toEqual(['Nouveau mandat de gestion — PASGRIMAUD Aymeric — 1 lot — valorisation à venir avec le premier locataire',
      'Valorisation du mandat de gestion — PASGRIMAUD Aymeric — 1 lot — +54,00 € HT/mois']);
    expect(partis[1].corps).not.toContain('1 rue Ancienne');
  });
});

describe('🔴 une donnée vraiment absente est nommée, jamais « 0,00 € »', () => {
  it('taux absent partout (bail, location précédente, WIPPIMMO, réglage) : « taux de gestion non renseigné »', async () => {
    tauxPropose = null;
    lots = [{ id: 541, adresse: '3 rue _TEST HONORAIRES D, Puteaux', proprietaireId: 900, enGestion: true, entreOccupe: true }];
    await creerBien(541);
    await validerLocataire(541, { bailId: 596, locataire: 'B', loyer: 900, taux: null });
    expect(partis[0].objet).toBe('Nouveau mandat de gestion — NOUVEAU Paul — 1 lot — valorisation non calculable — taux de gestion non renseigné');
    expect(partis[0].corps).toContain('loyer 900,00 € — taux de gestion non renseigné — lot exclu du total');
    expect(partis[0].corps).not.toMatch(/0,00 € HT/);
  });
  it('loyer absent : « loyer non renseigné »', async () => {
    lots = [{ id: 542, adresse: 'E', proprietaireId: 900, enGestion: true, entreOccupe: true }];
    await creerBien(542);
    await validerLocataire(542, { bailId: 597, locataire: 'C', loyer: null, taux: 6 });
    expect(partis[0].corps).toContain('loyer non renseigné — lot exclu du total');
    expect(partis[0].objet).toContain('valorisation non calculable — loyer non renseigné');
  });
});

describe('🔴 aucun mail rétroactif ; jamais deux mails', () => {
  it('un bien créé avant la règle (aucune trace de création, comme PASGRIMAUD) : la validation d’un locataire n’envoie rien', async () => {
    lots = [{ id: 448, adresse: '42 Rue Rosenwald, PARIS', proprietaireId: 357, enGestion: true, entreOccupe: false }];
    expect(await validerLocataire(448, { bailId: 549, locataire: 'X', loyer: 900, taux: 6 })).toMatchObject({ ignore: true });
    expect(partis.length).toBe(0);
  });
  it('le serveur : verrou du bien, trace posée AVANT l’envoi ; la route l’appelle APRÈS la transaction du locataire ; le rattrapage n’envoie rien', () => {
    const src = readFileSync('app/lib/location/mailPortefeuilleRepo.ts', 'utf8');
    expect(src.indexOf("pg_advisory_xact_lock(hashtext($1))")).toBeLessThan(src.indexOf('TRACE_MAIL_APRES_LOCATAIRE, nature'));
    expect(src.indexOf('TRACE_MAIL_APRES_LOCATAIRE, nature')).toBeLessThan(src.indexOf('const issue = await notifierPortefeuille({'));
    const route = readFileSync('app/(admin)/api/admin/location/route.ts', 'utf8');
    expect(route.indexOf("const r = await creerLocatairesSurBien({")).toBeLessThan(route.indexOf('const m = await mailApresPremierLocataire('));
    expect(route.match(/creation: true \}/g)?.length).toBe(2);
    for (const f of ['app/scripts/rattraper-honoraires-suivi.ts', 'app/lib/location/suivi/rattrapageHonorairesRepo.ts']) {
      expect(readFileSync(f, 'utf8')).not.toMatch(/notifierPortefeuille|mailApresPremierLocataire|transport/);
    }
  });
});
