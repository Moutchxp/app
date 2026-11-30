import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (30/11/2026) — bail 549 (42 Rue Rosenwald, PASGRIMAUD) : « l'agence a loué le bien et facturé les honoraires. Option 1 : la marque
 * « locataire en place » est une erreur de saisie. » La correction de CE SEUL bail. Base simulée : l'état relevé en production le 30/11/2026, 22h28.
 */
interface Etat {
  bail: { lot_id: string; entree: string | null; en_place: boolean; adresse: string } | null;
  ligne: { bail_id: string | null; type: string; d: string; hp: string; hl: string; annulee: boolean; convertie: boolean; negociateur: string | null } | null;
  autres: string[];
  formulaire: { id: string; p: string | null; a: string | null } | null;
}
const RELEVE = (): Etat => ({
  bail: { lot_id: '448', entree: '2026-11-27', en_place: true, adresse: '42 Rue Rosenwald PARIS' },
  ligne: { bail_id: '549', type: 'gestion_seule', d: '2026-11-30', hp: '0.00', hl: '0.00', annulee: false, convertie: false, negociateur: 'Jean-Baptiste PONS' },
  autres: [],
  formulaire: { id: '18', p: '540.44', a: '67555' },
});
let etat: Etat;
let ecrits: { sql: string; p: unknown[] }[];
const q = vi.fn(async (sql: string, p: unknown[] = []) => {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (/^(UPDATE|INSERT|DELETE)/.test(s)) {
    ecrits.push({ sql: s, p });
    if (s.startsWith('UPDATE gestion_bail SET en_place_prise_gestion = false') && etat.bail) etat.bail.en_place = false;
    if (s.startsWith('UPDATE gestion_location_activite') && etat.ligne) etat.ligne = { ...etat.ligne, type: 'bail', d: String(p[1]), hp: String(p[2]), hl: String(p[3]) };
    return { rows: [] };
  }
  if (s.includes('FROM gestion_bail b JOIN gestion_annuaire_lot')) return { rows: etat.bail ? [etat.bail] : [] };
  if (s.includes('FROM gestion_location_activite WHERE id = $1')) return { rows: etat.ligne ? [etat.ligne] : [] };
  if (s.includes("type = 'bail' AND annule_le IS NULL AND id <> $2")) return { rows: etat.autres.map((id) => ({ id })) };
  if (s.includes('FROM gestion_location_conditions_entree')) return { rows: etat.formulaire ? [etat.formulaire] : [] };
  throw new Error(`requête inattendue : ${s}`);
});
vi.mock('../../db/client', () => ({ query: (sql: string, p?: unknown[]) => q(sql, p), withTransaction: async (fn: (x: typeof q) => unknown) => fn(q) }));

import { jugerCas549, CAS_549 } from './correctionBail549';
import { appliquerCas549, lireCas549 } from './correctionBail549Repo';
import { lireMode } from '../../../scripts/corriger-bail-549';

const AUTEUR = { id: null, libelle: 'script location:bail-549:corriger (décision d’Arno du 30/11/2026)' };
beforeEach(() => { etat = RELEVE(); ecrits = []; q.mockClear(); });

describe('🔴 la correction du bail 549 — l’essai montre l’avant et l’après, sans rien écrire', () => {
  it('l’état relevé le 30/11/2026 : à faire ; l’avant et l’après en clair ; aucune écriture', async () => {
    const v = jugerCas549(await lireCas549());
    expect(v.etat).toBe('a_faire');
    expect(v.avant).toEqual([
      'bail 549 (bien 448, 42 Rue Rosenwald PARIS) : entrée le 27/11/2026 ; marque « locataire en place à la prise en gestion » : OUI',
      'ligne du Suivi n° 861 : « Mandat de gestion seul » du 30/11/2026, bail 549, honoraires 0,00 € + 0,00 € = 0,00 € HT ; négociateur Jean-Baptiste PONS ; reporting : non compté (ligne vide)',
      'formulaire locataire n° 18 : honoraires 450,37 € + 562,96 € = 1 013,33 € HT',
    ]);
    expect(v.etat === 'a_faire' && v.apres[1]).toBe('ligne du Suivi n° 861 : « Mandat de gestion seul » du 30/11/2026 → « Bail » du 27/11/2026 (date d’entrée du bail), honoraires 0,00 € + 0,00 € = 0,00 € HT → 450,37 € + 562,96 € = 1 013,33 € HT — journalisé');
    expect(v.etat === 'a_faire' && v.apres[2]).toBe('reporting : la ligne n° 861 y est comptée 1 013,33 € HT (mois de 11/2026)');
    expect(ecrits).toEqual([]);
  });
});

describe('🔴 --appliquer : la marque levée, la ligne 861 devient « Bail » 450,37 € + 562,96 €, comptée ; tout journalisé, rien supprimé', () => {
  it('deux écritures et deux lignes au journal, dans la transaction ; l’état relu est celui attendu', async () => {
    const r = await appliquerCas549(AUTEUR);
    expect(r.verdict.etat).toBe('a_faire');
    const debuts = ['UPDATE gestion_bail SET en_place_prise_gestion = false', 'INSERT INTO gestion_journal', "UPDATE gestion_location_activite SET type = 'bail'", 'INSERT INTO gestion_journal'];
    expect(ecrits).toHaveLength(4);
    debuts.forEach((d, i) => expect(ecrits[i].sql.startsWith(d)).toBe(true));
    expect(ecrits[1].sql).toContain("VALUES ('annuaire_lot', $1, 'location_bail_en_place', 'oui', 'non'");
    expect(ecrits[3].sql).toContain("VALUES ('location_activite', $1, 'location_correction_bail_en_place'");
    expect(ecrits[2].p).toEqual([861, '2026-11-27', 450.37, 562.96, AUTEUR.libelle]);
    expect(ecrits[1].p[0]).toBe(448);
    expect(String(ecrits[1].p[1])).toContain('marque « locataire en place à la prise en gestion » LEVÉE');
    expect(ecrits[3].p.slice(0, 3)).toEqual([861, 'Mandat de gestion seul du 30/11/2026 — 0,00 € + 0,00 € HT', 'Bail du 27/11/2026 — 450,37 € + 562,96 € = 1 013,33 € HT']);
    expect(ecrits.some((e) => e.sql.startsWith('DELETE'))).toBe(false);
    expect(r.apres).toContain('ligne du Suivi n° 861 : « Bail » du 27/11/2026, bail 549, honoraires 450,37 € + 562,96 € = 1 013,33 € HT ; négociateur Jean-Baptiste PONS ; reporting : compté 1 013,33 € HT');
    expect(r.apres?.[0]).toContain('marque « locataire en place à la prise en gestion » : non');
    // les verrous : bail et ligne lus FOR UPDATE avant d'écrire
    expect(q.mock.calls.slice(0, 2).every(([sql]) => /FOR UPDATE/.test(String(sql)))).toBe(true);
  });
  it('relancée après coup : « déjà corrigé », rien n’est réécrit', async () => {
    await appliquerCas549(AUTEUR); ecrits = [];
    const r = await appliquerCas549(AUTEUR);
    expect(r.verdict.etat).toBe('deja');
    expect(ecrits).toEqual([]);
  });
});

describe('🔴 tout autre état est REFUSÉ, et rien n’est écrit (le refus sort avant la première écriture)', () => {
  const cas: [string, (e: Etat) => void, RegExp][] = [
    ['formulaire changé', (e) => { e.formulaire!.a = '60000'; }, /le formulaire porte .* et non 450,37 € \+ 562,96 €/],
    ['autre ligne « Bail » vivante', (e) => { e.autres = ['900']; }, /déjà une autre ligne « Bail » vivante \(n° 900\)/],
    ['ligne annulée', (e) => { e.ligne!.annulee = true; }, /est annulée/],
    ['ligne d’un autre bail', (e) => { e.ligne!.bail_id = '550'; }, /n’est pas celle du bail 549/],
    ['bail d’un autre bien', (e) => { e.bail!.lot_id = '447'; }, /n’est pas celui du bien 448/],
    ['marque levée à la main, ligne encore « Mandat de gestion seul »', (e) => { e.bail!.en_place = false; }, /état inattendu/],
    ['ligne retouchée à la main', (e) => { e.ligne!.hp = '100.00'; }, /état inattendu/],
    ['aucun formulaire', (e) => { e.formulaire = null; }, /aucun formulaire locataire/],
  ];
  for (const [nom, changer, motif] of cas) {
    it(nom, async () => {
      changer(etat);
      const r = await appliquerCas549(AUTEUR);
      expect(r.verdict.etat).toBe('refus');
      expect(r.verdict.etat === 'refus' && r.verdict.motifs.join(' | ')).toMatch(motif);
      expect(ecrits).toEqual([]);
    });
  }
});

describe('le script et son lanceur', () => {
  it('mode exigé, une seule option', () => {
    expect(lireMode(['--essai'])).toBe('essai');
    expect(lireMode(['--appliquer'])).toBe('appliquer');
    expect(lireMode([])).toHaveProperty('refus');
    expect(lireMode(['--essai', '--appliquer'])).toHaveProperty('refus');
    expect(lireMode(['--essai', '--bail=12'])).toHaveProperty('refus');
  });
  it('le script npm ; l’essai refuse sans lecture seule confirmée ; aucun envoi, aucun mail, la règle 430 intacte', () => {
    expect(JSON.parse(readFileSync('package.json', 'utf8')).scripts['location:bail-549:corriger']).toBe('tsx app/scripts/corriger-bail-549.ts');
    const s = readFileSync('app/scripts/corriger-bail-549.ts', 'utf8');
    expect(s).toContain("if (mode === 'essai' && rows[0].lecture_seule !== 'on')");
    expect(s).toContain('ESSAI TERMINÉ — rien n’a été écrit');
    // aucun module d'envoi importé (mail, Gmail, SMTP) : la correction n'envoie rien
    for (const f of ['app/scripts/corriger-bail-549.ts', 'app/lib/location/suivi/correctionBail549Repo.ts', 'app/lib/location/suivi/correctionBail549.ts']) {
      expect([...readFileSync(f, 'utf8').matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]).filter((m) => /mail|smtp|gmail|envoi|google/i.test(m))).toEqual([]);
    }
    expect(readFileSync('app/lib/location/suivi/suiviRepo.ts', 'utf8')).toContain("const a: ActiviteVerifiee = seule ? { ...brute, type: 'gestion_seule', honoProprietaireHt: 0, honoLocataireHt: 0 } : brute;");
    expect(CAS_549).toEqual({ bailId: 549, ligneId: 861, lotId: 448, proprietaireHt: 450.37, locataireHt: 562.96 });
  });
});
