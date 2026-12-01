import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, option 1) — LE DOSSIER DRIVE D'UN ENTRETIEN, DANS LE BAIL : « 6 Locataires › Bail … › 6 Entretien › {entretien} › {année} » ═════
 * Les clés de l'arborescence validée, le dossier de l'année créé UNE fois, le sous-dossier d'un « Autre entretien » créé s'il manque, AUCUNE nouvelle
 * rubrique sous le bien, et le garde-fou supplémentaire : rien sous « Documents clients scannés ». Base et Drive simulés : rien n'est écrit.
 */
const { clesDossierEntretien, nomDossierEntretien, cheminDossierEntretien, refusCheminScannes, NOM_N8_ENTRETIEN, NOM_N9_CHAUDIERE, MOTIF_SCANNES, lienDossierDrive } = await import('./driveEntretien');

describe('🔴 l’arborescence validée du 19/10 : les clés et les noms', () => {
  it('les noms de « 6 Entretien » et « Chaudière » sont ceux de l’arborescence', async () => {
    const a = await import('../gestion/arborescenceDrive');
    expect(NOM_N8_ENTRETIEN).toBe(a.PIECES_BAIL[5]);
    expect(NOM_N9_CHAUDIERE).toBe(a.SOUS_PIECES_BAIL[6]);
  });
  it('Chaudière : les clés déjà posées (`{bail}:6`, `{bail}:6:s`, `y:{bail}:6:s:{année}`) ; Ramonage et « Autre » : un sous-dossier propre', () => {
    expect(clesDossierEntretien('bl:12', { sorte: 'chaudiere', nom: null }, 2026)).toEqual({ n8: 'bl:12:6', n9: 'bl:12:6:s', n10: 'y:bl:12:6:s:2026' });
    expect(clesDossierEntretien('l:1:2025-11-19', { sorte: 'chaudiere', nom: null }, 2026).n10).toBe('y:l:1:2025-11-19:6:s:2026'); // une clé de l'arborescence d'origine
    expect(clesDossierEntretien('bl:12', { sorte: 'ramonage', nom: null }, 2027)).toEqual({ n8: 'bl:12:6', n9: 'bl:12:6:e:ramonage', n10: 'y:bl:12:6:e:ramonage:2027' });
    const a = clesDossierEntretien('bl:12', { sorte: 'autre', nom: '_TEST VMC' }, 2026);
    expect(a.n9).toMatch(/^bl:12:6:e:a-[0-9a-f]{8}$/);
    expect(clesDossierEntretien('bl:12', { sorte: 'autre', nom: '  _test vmc ' }, 2026).n9).toBe(a.n9); // stable : casse et espaces sans effet
    expect(nomDossierEntretien({ sorte: 'autre', nom: '_TEST VMC' })).toBe('_TEST VMC');
    expect(cheminDossierEntretien({ sorte: 'chaudiere', nom: null }, 2026)).toBe('6 Entretien › Chaudière › 2026');
    expect(lienDossierDrive('abc')).toBe('https://drive.google.com/drive/folders/abc');
  });
});

describe('🔴🔴 le garde-fou supplémentaire : « Documents clients scannés » n’est JAMAIS modifié', () => {
  const ok = [{ nom: '2026', parentId: 'p1' }, { nom: 'Chaudière', parentId: 'p2' }, { nom: 'Base de données locative', parentId: null }];
  it('une chaîne hors de « Documents clients scannés », complète jusqu’à la racine : permis', () => {
    expect(refusCheminScannes(ok)).toBeNull();
  });
  it('« Documents clients scannés » n’importe où dans la chaîne — accents, casse, espaces, nom partiel : REFUS', () => {
    for (const nom of ['Documents clients scannés', 'documents clients scannes', 'DOCUMENTS  CLIENTS SCANNÉS', 'Copie de Documents clients scannés', 'Document client scanné'])
      expect(refusCheminScannes([ok[0], { nom, parentId: 'x' }, ok[2]])).toBe(MOTIF_SCANNES);
  });
  it('dans le doute, REFUS : chaîne vide, ou qui n’atteint pas la racine', () => {
    expect(refusCheminScannes([])).not.toBeNull();
    expect(refusCheminScannes([{ nom: '2026', parentId: 'p1' }])).not.toBeNull();
  });
});

// ══ LE DOSSIER (base et Drive simulés) ══════════════════════════════════════════════════════════════════════════════════════════════════════════
const h = vi.hoisted(() => ({ noeuds: new Map<string, string>(), crees: [] as { parentId: string; nom: string; cle: string }[], enregistres: [] as unknown[][],
  chaine: [] as { nom: string; parentId: string | null }[], bail: '12' as string | null, n7: { driveId: 'D7', ancien: false } as { driveId: string; ancien: boolean } | null, refusCommun: null as string | null }));
async function q(sql: string, p: unknown[] = []): Promise<{ rows: unknown[] }> {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (s.startsWith('SELECT sorte, nom FROM gestion_lot_entretien')) return { rows: p[0] === 99 ? [] : [{ sorte: p[0] === 3 ? 'autre' : 'chaudiere', nom: p[0] === 3 ? '_TEST VMC' : null }] };
  if (s.startsWith('SELECT o.bail_id::text AS bail')) return { rows: h.bail === null ? [] : [{ bail: h.bail }] };
  if (s.startsWith('SELECT cle, branche, proprietaire_id::text')) return { rows: [{ cle: 'bl:12', branche: 'Actifs', proprietaire_id: '4', lot_id: '7', bail_entree: '2025-09-01', arbre: 'locative' }] };
  if (s.startsWith('SELECT cle, drive_id FROM gestion_drive_noeud')) return { rows: (p[0] as string[]).filter((c) => h.noeuds.has(c)).map((c) => ({ cle: c, drive_id: h.noeuds.get(c) })) };
  if (s.startsWith('INSERT INTO gestion_drive_noeud')) { h.enregistres.push(p); h.noeuds.set(String(p[0]), String(p[3])); return { rows: [] }; }
  throw new Error(`requête non prévue : ${s.slice(0, 90)}`);
}
vi.mock('../db/client', () => ({ query: (s: string, p?: unknown[]) => q(s, p) }));
vi.mock('../gestion/drive', () => ({ chaineParents: async () => h.chaine }));
vi.mock('./brancheBailDriveRepo', () => ({
  DEPS_PAR_DEFAUT: { fetch: () => { throw new Error('aucun réseau'); }, jeton: async () => ({ etat: 'ok', jeton: 'J' }) },
  dossierDuBail: async () => h.n7,
  jetonOk: async () => 'J',
  enfants: async () => [],
  refusDeCreer: async () => h.refusCommun,
  creerDossierEtiquete: async (_d: unknown, _j: string, o: { parentId: string; nom: string; cle: string }) => { h.crees.push(o); return { id: `ID-${o.cle}` }; },
}));
const { dossierEntretien } = await import('./driveEntretienRepo');
const base = { lotId: 7, locataireId: 1, entretienId: 1, annee: 2026, auteur: '_TEST' };
beforeEach(() => {
  h.noeuds = new Map([['bl:12:6', 'D8'], ['bl:12:6:s', 'D9']]); h.crees = []; h.enregistres = [];
  h.chaine = [{ nom: 'Chaudière', parentId: 'D8' }, { nom: 'Base de données locative', parentId: null }]; h.bail = '12'; h.n7 = { driveId: 'D7', ancien: false }; h.refusCommun = null;
});

describe('🔴🔴 le dossier de l’année : créé UNE seule fois, sous l’entretien du bail', () => {
  it('Chaudière : « 6 Entretien » et « Chaudière » existent ; seul « 2026 » est créé (sous « Chaudière »), puis enregistré', async () => {
    const r = await dossierEntretien(base);
    expect(r).toEqual({ ok: true, driveId: 'ID-y:bl:12:6:s:2026', lien: 'https://drive.google.com/drive/folders/ID-y%3Abl%3A12%3A6%3As%3A2026', chemin: '6 Entretien › Chaudière › 2026', crees: ['2026'] });
    expect(h.crees).toEqual([{ parentId: 'D9', nom: '2026', cle: 'y:bl:12:6:s:2026' }]);
    expect(h.enregistres[0].slice(0, 5)).toEqual(['y:bl:12:6:s:2026', 'annee', 10, 'ID-y:bl:12:6:s:2026', 'D9']);
  });
  it('rappelé : déjà là — RIEN n’est recréé', async () => {
    await dossierEntretien(base);
    const r = await dossierEntretien(base);
    expect(r).toMatchObject({ ok: true, crees: [] });
    expect(h.crees).toHaveLength(1);
  });
  it('« Autre entretien » : son sous-dossier sous « 6 Entretien », puis l’année', async () => {
    const r = await dossierEntretien({ ...base, entretienId: 3 });
    expect(r).toMatchObject({ ok: true, chemin: '6 Entretien › _TEST VMC › 2026', crees: ['_TEST VMC', '2026'] });
    expect(h.crees.map((c) => [c.parentId, c.nom])).toEqual([['D8', '_TEST VMC'], [`ID-${h.crees[0].cle}`, '2026']]);
  });
  it('AUCUNE nouvelle rubrique sous le bien : tout se crée sous le dossier du bail (N7) ou plus bas', async () => {
    h.noeuds = new Map();
    await dossierEntretien(base);
    expect(h.crees.map((c) => c.parentId)[0]).toBe('D7'); // « 6 Entretien » manquant : sous le dossier du BAIL
    expect(h.crees.map((c) => c.nom)).toEqual(['6 Entretien', 'Chaudière', '2026']);
  });
  it('🔴 sous « Documents clients scannés » (garde-fou supplémentaire) : REFUS, AUCUNE création', async () => {
    h.chaine = [{ nom: 'Chaudière', parentId: 'x' }, { nom: 'Documents clients scannés', parentId: 'y' }, { nom: 'GESTION LOCATIVE', parentId: null }];
    expect(await dossierEntretien(base)).toEqual({ ok: false, motif: MOTIF_SCANNES });
    expect(h.crees).toEqual([]);
  });
  it('🔴 la règle commune refuse aussi (les deux garde-fous) : AUCUNE création', async () => {
    h.refusCommun = 'archive du cabinet';
    expect(await dossierEntretien(base)).toEqual({ ok: false, motif: 'archive du cabinet' });
    expect(h.crees).toEqual([]);
  });
  it('pas de bail, ou pas encore de dossier de bail : refus, RIEN n’est créé (le dossier du bail se crée depuis sa fiche)', async () => {
    h.bail = null;
    expect((await dossierEntretien(base)).ok).toBe(false);
    h.bail = '12'; h.n7 = null;
    expect(await dossierEntretien(base)).toMatchObject({ ok: false, motif: expect.stringContaining('Créer le dossier') });
    expect(h.crees).toEqual([]);
  });
  it('le dépôt ne part qu’après les deux garde-fous ; rien n’est supprimé, déplacé ni renommé ; la recette reste interceptée (le fetch du verrou)', () => {
    const src = readFileSync('app/lib/location/driveEntretienRepo.ts', 'utf8');
    const i = src.indexOf('const refus = await refusDepotEntretien(o.driveId, deps)'); // 🔴 (21h28) la brique commune `deposerCopieDansDossier`
    expect(i).toBeGreaterThan(0);
    expect(src.indexOf('await deposerPieces(depsReellesDepot()', i)).toBeGreaterThan(i);
    expect(src).not.toMatch(/method: 'DELETE'|trashed: true|removeParents|addParents|name: .*renomm/i);
    expect(readFileSync('app/lib/location/brancheBailDriveRepo.ts', 'utf8')).toContain('const r = await fetchSortant(deps.fetch)(`${API_FICHIERS}?fields=id%2Cname&${PARTAGES}`, {');
  });
});
