import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { conclusionAppliquer, inscriptionsDuRegistre, MOT_DEJA_FAITE } from './conclusionAppliquer';

/**
 * ══ 🔴🔴 (Arno, 02/12/2026, après la mise en production de 14h33) « quand le serveur répond « DÉJÀ EN SERVICE — rien à faire » pour le HEAD attendu, [l'étape D]
 * ne doit plus afficher « ÉTAPE D EN ÉCHEC » mais « DÉJÀ EN SERVICE — rien à faire, mise à jour déjà faite », sans KO. Il vérifie seulement que les migrations
 * attendues sont déjà inscrites au registre. » ══
 */
const sha = (f: string): string => createHash('sha256').update(readFileSync(path.join('db/migrations', f))).digest('hex');
const M = ['539_suivis_mail_plusieurs_biens.sql', '540_suivis_interrupteur_module.sql'].map((fichier) => ({ fichier, sha256: sha(fichier) }));
// le journal RÉEL du 2e lancement, le 02/12/2026 à 14h36 (sans le chemin des dépôts)
const DEJA = `== Envoi au serveur (--appliquer, bfd120837148, journal /home/ubuntu/sansvisavis/maj/20261202-143651_bfd12083.log) ==
[14:36:52] ▶ 0. Préconditions
  OK   en service : /home/ubuntu/sansvisavis/releases/bfd120837148d90194feb5789f64d6390fec1365 (bfd120837148d90194feb5789f64d6390fec1365)
  OK   ce commit est DÉJÀ en service — rien à faire

[14:36:52] ═══ DÉJÀ EN SERVICE — rien à faire ═══ (0 s)

Terminé : déjà en service — rien à faire
`;
const REUSSIE = `== Envoi au serveur (--appliquer, bfd120837148, journal x) ==
  OK   migration 539_suivis_mail_plusieurs_biens.sql appliquée et inscrite
  OK   migration 540_suivis_interrupteur_module.sql appliquée et inscrite
[14:33:10] ═══ MISE À JOUR RÉUSSIE — bfd120837148 en service ═══ (300 s)`;
const registre = (lignes: string[]): string => ['  fichier | n', '', ...lignes].join('\n');
const inscrite = (m: { fichier: string; sha256: string }, origine = 'mise_a_jour') => `${m.fichier}\t${m.sha256}\t${origine}`;

describe('🔴🔴 la conclusion de l’étape D', () => {
  it('« DÉJÀ EN SERVICE » pour le commit attendu, 539 et 540 inscrites : « mise à jour déjà faite », sans KO (le faux échec de 14h36)', () => {
    const c = conclusionAppliquer({ journal: DEJA, attendu: 'bfd12083', migrations: M, registre: registre(M.map((m) => inscrite(m))) });
    expect(c.etat).toBe('deja_faite');
    expect(c.lignes.at(-1)).toBe(MOT_DEJA_FAITE);
    expect(MOT_DEJA_FAITE).toBe('DÉJÀ EN SERVICE — rien à faire, mise à jour déjà faite');
    expect(c.lignes.join('\n')).not.toMatch(/KO|ÉCHEC/);
  });
  it('« DÉJÀ EN SERVICE » mais une migration absente, inscrite deux fois, d’une autre empreinte ou d’une autre origine : ÉCHEC, et ce qui manque', () => {
    expect(conclusionAppliquer({ journal: DEJA, attendu: 'bfd12083', migrations: M, registre: registre([inscrite(M[0])]) }).lignes).toContain('KO   540_suivis_interrupteur_module.sql absente du registre de la production');
    expect(conclusionAppliquer({ journal: DEJA, attendu: 'bfd12083', migrations: M, registre: registre([inscrite(M[0]), inscrite(M[0]), inscrite(M[1])]) }).etat).toBe('echec');
    expect(conclusionAppliquer({ journal: DEJA, attendu: 'bfd12083', migrations: M, registre: registre([inscrite(M[0]), inscrite({ ...M[1], sha256: '0'.repeat(64) })]) }).etat).toBe('echec');
    expect(conclusionAppliquer({ journal: DEJA, attendu: 'bfd12083', migrations: M, registre: registre([inscrite(M[0]), inscrite(M[1], 'ecartee')]) }).etat).toBe('echec');
    expect(conclusionAppliquer({ journal: DEJA, attendu: 'bfd12083', migrations: M, registre: null }).etat).toBe('echec');
  });
  it('« DÉJÀ EN SERVICE » pour un AUTRE commit que l’attendu : ÉCHEC', () => {
    expect(conclusionAppliquer({ journal: DEJA, attendu: '7841682f', migrations: M, registre: registre(M.map((m) => inscrite(m))) }).etat).toBe('echec');
  });
  it('« MISE À JOUR RÉUSSIE » : réussie si les migrations appliquées sont les attendues, dans l’ordre ; sinon ÉCHEC ; sans réponse du serveur : ÉCHEC', () => {
    expect(conclusionAppliquer({ journal: REUSSIE, attendu: 'bfd12083', migrations: M, registre: null }).etat).toBe('reussie');
    expect(conclusionAppliquer({ journal: REUSSIE, attendu: 'bfd12083', migrations: [M[0]], registre: null }).etat).toBe('echec');
    expect(conclusionAppliquer({ journal: 'Connexion coupée', attendu: 'bfd12083', migrations: M, registre: null }).etat).toBe('echec');
  });
  it('le registre lu : « fichier<TAB>sha256<TAB>origine », le reste ignoré', () => {
    const r = inscriptionsDuRegistre(registre([inscrite(M[0]), 'NOTICE bla', inscrite(M[1])]));
    expect([...r.keys()]).toEqual(M.map((m) => m.fichier));
  });
  it('la commande : « DÉJÀ EN SERVICE … mise à jour déjà faite », code 0 ; un registre incomplet : « ÉCHEC », code 1', () => {
    const d = mkdtempSync(path.join(tmpdir(), 'conclure-'));
    writeFileSync(path.join(d, 'journal.txt'), DEJA);
    writeFileSync(path.join(d, 'registre.txt'), registre(M.map((m) => inscrite(m))));
    writeFileSync(path.join(d, 'incomplet.txt'), registre([inscrite(M[0])]));
    const lancer = (reg: string) => { try { return { code: 0, sortie: execFileSync('npx', ['tsx', 'scripts/conclure-appliquer.ts', '--journal', path.join(d, 'journal.txt'), '--attendu', 'bfd12083',
      '--migrations', M.map((m) => m.fichier).join(' '), '--registre', path.join(d, reg)], { encoding: 'utf8' }) }; } catch (e) { const x = e as { status: number; stdout: string }; return { code: x.status, sortie: x.stdout }; } };
    const ok = lancer('registre.txt');
    expect(ok.code).toBe(0);
    expect(ok.sortie.trim().split('\n').at(-1)).toBe('DÉJÀ EN SERVICE — rien à faire, mise à jour déjà faite');
    expect(ok.sortie).not.toMatch(/ÉCHEC|KO/);
    const ko = lancer('incomplet.txt');
    expect(ko.code).toBe(1);
    expect(ko.sortie.trim().split('\n').at(-1)).toBe('ÉCHEC');
  }, 60_000);
});
