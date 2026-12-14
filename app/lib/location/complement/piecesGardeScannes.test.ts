import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (14/12/2026) — « « Documents clients scannés » (Drive) : aucune action, jamais (ni écriture, création, renommage, déplacement, suppression,
 * corbeille, partage, copie vers lui). Garde-fou codé + test qui le prouve. »
 * LA PREUVE, avec les VRAIS modules du Drive (`niveauxSousDossier`, `deposerCopieDansDossier`, `chaineParents`) et un faux Google qui répond aux seules
 * lectures : le dossier du bien est (par erreur) rangé SOUS « Documents clients scannés ». Que le dossier de l'année existe déjà (aucune création) ou
 * qu'il faille le créer, le rangement d'une pièce du complément est REFUSÉ avec la raison, et AUCUNE requête d'écriture n'atteint Google.
 */
const base = vi.hoisted(() => ({ niveauxConnus: true, rangements: [] as unknown[][] }));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('information_schema.columns')) return { rows: [{ n: 1 }] };
    if (s.includes('FROM location_complement_piece p LEFT JOIN LATERAL')) {
      return { rows: [{ id: '1', demande_id: '305', reponse_id: '240', cle: 'derniereAg', nom: 'PV AG 2025.pdf', type_mime: 'application/pdf', taille: 5,
        cle_stockage: 'location/complements/entrantes/00000000-0000-4000-8000-000000000001.pdf', recu_le: new Date('2026-12-10T10:00:00Z'), etat: null }] };
    }
    if (s.includes('FROM location_complement_demande WHERE id = $1')) return { rows: [{ lot: '781', adresse: '8 rue _TEST COMPLEMENT' }] };
    if (s.includes('SELECT cle, valeur_proposee AS v FROM location_complement_champ')) return { rows: [{ cle: 'derniereAg', v: '2025-06-12' }] };
    if (s.includes('SELECT drive_id FROM gestion_drive_noeud WHERE cle = $1')) return { rows: [{ drive_id: 'N5' }] };
    if (s.includes('FROM gestion_drive_noeud WHERE drive_id = $1')) return { rows: [{ cle: 'b:781', branche: 'Actifs', proprietaire_id: '490', lot_id: '781', bail_entree: null, arbre: 'locative' }] };
    if (s.includes('SELECT cle, drive_id FROM gestion_drive_noeud WHERE cle = ANY')) {
      return { rows: base.niveauxConnus ? [{ cle: 'r:781:4', drive_id: 'R4' }, { cle: 'ag:781', drive_id: 'AG' }, { cle: 'y:ag:781:2025', drive_id: 'Y2025' }] : [] };
    }
    if (s.includes('INSERT INTO location_complement_piece_rangement')) { base.rangements.push(params); return { rows: [] }; }
    return { rows: [] };
  }),
  withTransaction: vi.fn(),
}));

import { oublierSchemaLocation } from '../sondeLocation';
import { MOTIF_SCANNES } from '../driveEntretien';
import { rangerPiecesValidees, type DepsRangement } from './piecesRepo';

/** Le faux Google : la chaîne des parents (lectures seulement) ; le dossier du bien sous « Documents clients scannés ». */
const ARBRE: Record<string, { name: string; parents: string[] }> = {
  Y2025: { name: '2025', parents: ['AG'] }, AG: { name: 'Assemblées générales', parents: ['R4'] }, R4: { name: '4 Syndic', parents: ['N5'] },
  N5: { name: '8 rue _TEST COMPLEMENT', parents: ['SCAN'] }, SCAN: { name: 'Documents clients scannés', parents: [] },
};
let appels: { methode: string; url: string }[];
const fauxGoogle = vi.fn(async (entree: RequestInfo | URL, init?: RequestInit) => {
  const url = String(entree);
  appels.push({ methode: (init?.method ?? 'GET').toUpperCase(), url });
  const m = /\/drive\/v3\/files\/([^/?]+)\?/.exec(url);
  if ((init?.method ?? 'GET').toUpperCase() === 'GET' && m !== null && ARBRE[decodeURIComponent(m[1]!)] !== undefined) {
    const n = ARBRE[decodeURIComponent(m[1]!)]!;
    return new Response(JSON.stringify({ id: m[1], name: n.name, parents: n.parents, mimeType: 'application/vnd.google-apps.folder' }), { status: 200 });
  }
  if ((init?.method ?? 'GET').toUpperCase() === 'GET') return new Response(JSON.stringify({ files: [] }), { status: 200 });
  return new Response('{}', { status: 200 });
});
const deps = (): DepsRangement => ({ drive: { fetch: fauxGoogle as unknown as typeof fetch, jeton: async () => ({ etat: 'ok', jeton: 'J' }) } as unknown as DepsRangement['drive'],
  octets: async () => new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), nomsDansDossier: async () => new Set(), noterRecette: () => undefined, recette: () => false });
const AUTEUR = { id: 2, libelle: 'a.jorel@sansvisavis.com' };
const vraiFetch = global.fetch;

beforeEach(() => {
  oublierSchemaLocation();
  appels = []; base.rangements = []; base.niveauxConnus = true;
  // le transport réel du dépôt ne doit JAMAIS être atteint : il échouerait bruyamment
  global.fetch = vi.fn(async () => { throw new Error('écriture vers Google interdite dans cette épreuve'); }) as unknown as typeof fetch;
});
afterEach(() => { global.fetch = vraiFetch; });

describe('🔴🔴 « Documents clients scannés » : jamais une écriture, même pour une pièce du complément', () => {
  it('le dossier de l’année existe déjà (aucune création) : le dernier contrôle avant le DÉPÔT remonte la chaîne et refuse', async () => {
    const [i] = await rangerPiecesValidees(305, ['derniereAg'], AUTEUR, deps());
    expect(i).toMatchObject({ etat: 'echec', motif: MOTIF_SCANNES });
    expect(appels.filter((a) => a.methode !== 'GET')).toEqual([]);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(base.rangements.map((p) => [p[1], p[5]])).toEqual([['echec', MOTIF_SCANNES]]);
  });
  it('les dossiers à créer : le contrôle AVANT la première création refuse — rien n’est créé', async () => {
    base.niveauxConnus = false;
    const [i] = await rangerPiecesValidees(305, ['derniereAg'], AUTEUR, deps());
    expect(i).toMatchObject({ etat: 'echec', motif: MOTIF_SCANNES });
    expect(appels.filter((a) => a.methode !== 'GET')).toEqual([]);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
