import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  blocHook, commandeHook, fusionner, installerDansFichier, lireArguments, MARQUE_GARDE, MESSAGE_INSTALLE, REGLES_DENY, verifier,
} from '../../../scripts/installer-garde-processus.mjs';

/**
 * 🔴 Arno (17/12/2026) — l'installation du garde « processus » dans `.claude/settings.local.json` (hook PreToolUse + 4 règles deny), que
 * l'agent n'a pas le droit d'écrire : `scripts/installer-garde-processus.mts`, lancé par Arno via `.captures/drive-jeton/4-installer-garde.sh`.
 * Éprouvé ici sur des COPIES dans un dossier temporaire — jamais sur le vrai fichier. Si le vrai fichier existe sur ce Mac, une copie de
 * travail en est prise aussi (c'est le cas qu'Arno vivra), sans jamais le toucher.
 */
const RACINE = process.cwd();
const SCRIPT = path.join(RACINE, 'scripts', 'installer-garde-processus.mts');
const VRAI = path.join(RACINE, '.claude', 'settings.local.json');
const QUAND = new Date(2026, 11, 17, 21, 0, 0);

/** Un réglage de la forme du vrai fichier (allow / deny / ask / defaultMode), avec des règles fictives mais plausibles. */
const REGLAGES = {
  permissions: {
    allow: ['Read', 'Edit', 'Bash(npm *)', 'Bash(ps *)', "Bash(printf '\\\\n')", 'Bash(/usr/bin/grep -c "Module not found\\\\|Build Error")'],
    deny: ['Bash(rm -rf /)', 'Bash(rm -rf ~*)', 'Bash(mkdir -p ~/Desktop/*)'],
    ask: ['Bash(git push *)', 'Bash(ssh *)', 'WebFetch'],
    defaultMode: 'dontAsk',
  },
};
const texte = (o: unknown) => JSON.stringify(o, null, 2) + '\n';

let dossier: string;
let fichier: string;
let sauvegardes: string;
beforeEach(() => {
  dossier = mkdtempSync(path.join(tmpdir(), 'garde-install-'));
  fichier = path.join(dossier, 'settings.local.json');
  sauvegardes = path.join(dossier, 'captures');                            // n'existe pas encore : le script doit le créer
  writeFileSync(fichier, texte(REGLAGES));
});
afterEach(() => { rmSync(dossier, { recursive: true, force: true }); });

const options = (extra: Partial<Parameters<typeof installerDansFichier>[0]> = {}) => ({ fichier, racine: '/dépôt/fictif', sauvegardes, maintenant: QUAND, ...extra });

describe('fusionner — pur', () => {
  it('ajoute les 4 règles deny et le hook ; ne retire ni ne réordonne rien ; ne modifie pas l’entrée', () => {
    const avant = JSON.parse(JSON.stringify(REGLAGES)) as Record<string, unknown>;
    const f = fusionner(avant, '/dépôt/fictif');
    expect(avant).toEqual(REGLAGES);
    const p = f.reglages.permissions as { allow: string[]; deny: string[]; ask: string[]; defaultMode: string };
    expect(p.allow).toEqual(REGLAGES.permissions.allow);
    expect(p.ask).toEqual(REGLAGES.permissions.ask);
    expect(p.defaultMode).toBe('dontAsk');
    expect(p.deny).toEqual([...REGLAGES.permissions.deny, ...REGLES_DENY]);
    expect(Object.keys(f.reglages)).toEqual(['permissions', 'hooks']);
    expect(Object.keys(p)).toEqual(['allow', 'deny', 'ask', 'defaultMode']);
    expect(f.reglages.hooks).toEqual({ PreToolUse: [blocHook('/dépôt/fictif')] });
    expect(f.ajouts).toEqual([...REGLES_DENY.map((r) => `deny ${r}`), `hook PreToolUse (Bash) → ${MARQUE_GARDE}`]);
    expect(commandeHook('/dépôt/fictif')).toBe('node "${CLAUDE_PROJECT_DIR:-/dépôt/fictif}/scripts/garde-processus.mts"');
  });
  it('n’ajoute que ce qui manque : deux règles déjà là, un autre hook PreToolUse conservé, un hook du garde déjà écrit autrement', () => {
    const partiel = {
      permissions: { deny: ['Bash(ps aux*)', 'X', 'Bash(pgrep -fl*)'] },
      hooks: { PreToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'echo autre' }] }], Stop: [{ hooks: [{ type: 'command', command: 'echo fin' }] }] },
      autre: { gardé: true },
    };
    const f = fusionner(partiel, '/r');
    expect((f.reglages.permissions as { deny: string[] }).deny).toEqual(['Bash(ps aux*)', 'X', 'Bash(pgrep -fl*)', 'Bash(pgrep -lf*)', 'Bash(ps -ef*)']);
    expect((f.reglages.hooks as { PreToolUse: unknown[] }).PreToolUse).toEqual([partiel.hooks.PreToolUse[0], blocHook('/r')]);
    expect((f.reglages.hooks as { Stop: unknown[] }).Stop).toEqual(partiel.hooks.Stop);
    expect(f.reglages.autre).toEqual({ gardé: true });
    expect(f.ajouts).toEqual(['deny Bash(pgrep -lf*)', 'deny Bash(ps -ef*)', `hook PreToolUse (Bash) → ${MARQUE_GARDE}`]);
    const deja = { permissions: { deny: [...REGLES_DENY] }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `node /ailleurs/${MARQUE_GARDE}` }] }] } };
    expect(fusionner(deja, '/r')).toEqual({ reglages: deja, ajouts: [] });
    expect(fusionner({}, '/r').reglages).toEqual({ permissions: { deny: [...REGLES_DENY] }, hooks: { PreToolUse: [blocHook('/r')] } });
  });
  it('refuse une structure impossible plutôt que de l’écraser', () => {
    expect(() => fusionner({ permissions: [] }, '/r')).toThrow(/permissions/);
    expect(() => fusionner({ permissions: { deny: 'x' } }, '/r')).toThrow(/deny/);
    expect(() => fusionner({ hooks: 'x' }, '/r')).toThrow(/hooks/);
    expect(() => fusionner({ hooks: { PreToolUse: {} } }, '/r')).toThrow(/PreToolUse/);
  });
});

describe('verifier — la relecture', () => {
  it('rien à redire sur une fusion correcte ; chaque perte est nommée', () => {
    const f = fusionner(REGLAGES, '/r');
    expect(verifier(REGLAGES, f.reglages)).toEqual([]);
    const sansAllow = JSON.parse(JSON.stringify(f.reglages)) as { permissions: { allow: string[]; deny: string[] } };
    sansAllow.permissions.allow.splice(2, 1);
    sansAllow.permissions.deny.pop();
    expect(verifier(REGLAGES, sansAllow)).toEqual(['règle allow disparue : "Bash(npm *)"', 'règle deny absente : Bash(ps -ef*)']);
    expect(verifier(REGLAGES, { permissions: REGLAGES.permissions })).toEqual([...REGLES_DENY.map((r) => `règle deny absente : ${r}`), 'hook du garde absent de hooks.PreToolUse']);
    expect(verifier(REGLAGES, 'pas un objet')).toEqual(['le fichier relu n’est pas un objet JSON']);
    expect(verifier({ ...REGLAGES, env: { A: '1' } }, { ...f.reglages, env: { A: '2' } })).toEqual(['clé « env » modifiée']);
  });
});

describe('installerDansFichier — sur une copie de travail', () => {
  it('sauvegarde (identique), écrit, relit, vérifie ; le fichier écrit est valide, complet, et porte le garde ; « GARDE INSTALLÉE »', () => {
    const r = installerDansFichier(options());
    expect(r.code).toBe(0);
    expect(r.sauvegarde).toBe(path.join(sauvegardes, 'settings.local.json.avant-garde-2026-12-17-210000'));
    expect(readFileSync(r.sauvegarde!, 'utf8')).toBe(texte(REGLAGES));
    const ecrit = JSON.parse(readFileSync(fichier, 'utf8')) as Record<string, unknown>;
    expect(ecrit).toEqual(fusionner(REGLAGES, '/dépôt/fictif').reglages);
    expect(readFileSync(fichier, 'utf8')).toBe(texte(ecrit));                 // indenté à 2 espaces, saut de ligne final
    expect(verifier(REGLAGES, ecrit)).toEqual([]);
    expect(r.lignes.some((l) => l.startsWith(MESSAGE_INSTALLE))).toBe(true);
    expect(r.lignes.join('\n')).toContain('5 ajouts');
    expect(r.lignes.join('\n')).toContain('/hooks');
  });
  it('relancé : rien ne change, pas de nouvelle sauvegarde, « GARDE INSTALLÉE (déjà en place … » ', () => {
    installerDansFichier(options());
    const apres = readFileSync(fichier, 'utf8');
    const r = installerDansFichier(options({ maintenant: new Date(2026, 11, 17, 21, 1, 0) }));
    expect(r).toEqual({ code: 0, lignes: [`${MESSAGE_INSTALLE} (déjà en place : rien n’a changé dans ${fichier})`], sauvegarde: null, ajouts: [] });
    expect(readFileSync(fichier, 'utf8')).toBe(apres);
    expect(existsSync(path.join(sauvegardes, 'settings.local.json.avant-garde-2026-12-17-210100'))).toBe(false);
  });
  it('vérification ratée (écriture simulée invalide) : la sauvegarde est remise, le fichier est exactement ce qu’il était, code 1', () => {
    const r = installerDansFichier(options({ simulerEchec: true }));
    expect(r.code).toBe(1);
    expect(readFileSync(fichier, 'utf8')).toBe(texte(REGLAGES));
    expect(r.lignes.join('\n')).toContain('REMISE');
    expect(r.lignes.join('\n')).toContain('JSON invalide après écriture');
    expect(r.lignes.some((l) => l.startsWith(MESSAGE_INSTALLE))).toBe(false);
  });
  it('fichier absent ou JSON illisible : rien n’est fait, code 2, aucune sauvegarde', () => {
    expect(installerDansFichier(options({ fichier: path.join(dossier, 'absent.json') })).code).toBe(2);
    writeFileSync(fichier, '{ "permissions": ');
    const r = installerDansFichier(options());
    expect(r.code).toBe(2);
    expect(r.lignes[0]).toContain('n’est pas un JSON lisible');
    expect(readFileSync(fichier, 'utf8')).toBe('{ "permissions": ');
    expect(existsSync(sauvegardes)).toBe(false);
  });
  it('le script lancé par node (comme le fait 4-installer-garde.sh) : mêmes effets, « GARDE INSTALLÉE » sur la sortie, code 0 puis 0', () => {
    const lancer = () => spawnSync(process.execPath, [SCRIPT, `--fichier=${fichier}`, '--racine=/dépôt/fictif', `--sauvegardes=${sauvegardes}`], { encoding: 'utf8', timeout: 30_000 });
    const r1 = lancer();
    expect(r1.status, r1.stderr).toBe(0);
    expect(r1.stdout).toContain(MESSAGE_INSTALLE);
    expect(r1.stdout).toContain('sauvegarde : ');
    expect(verifier(REGLAGES, JSON.parse(readFileSync(fichier, 'utf8')))).toEqual([]);
    const r2 = lancer();
    expect(r2.status).toBe(0);
    expect(r2.stdout).toContain('déjà en place');
    expect(lireArguments(['--fichier=/f.json', '--racine=/r'], '/défaut')).toEqual({ fichier: '/f.json', racine: '/r', sauvegardes: '/r/.captures/drive-jeton', simulerEchec: false });
    expect(lireArguments([], '/défaut')).toEqual({ fichier: '/défaut/.claude/settings.local.json', racine: '/défaut', sauvegardes: '/défaut/.captures/drive-jeton', simulerEchec: false });
  });
  it.skipIf(!existsSync(VRAI))('sur une COPIE du vrai settings.local.json de ce Mac : tout l’existant est conservé, les ajouts sont exactement le garde', () => {
    const copie = path.join(dossier, 'copie-du-vrai.json');
    writeFileSync(copie, readFileSync(VRAI));
    const avant = JSON.parse(readFileSync(VRAI, 'utf8')) as Record<string, unknown>;
    const r = installerDansFichier(options({ fichier: copie, racine: RACINE }));
    expect(r.code, r.lignes.join('\n')).toBe(0);
    const apres = JSON.parse(readFileSync(copie, 'utf8')) as Record<string, unknown>;
    expect(verifier(avant, apres)).toEqual([]);
    const pAvant = avant.permissions as { allow: string[]; deny: string[]; ask: string[] };
    const pApres = apres.permissions as { allow: string[]; deny: string[]; ask: string[] };
    expect(pApres.allow).toEqual(pAvant.allow);
    expect(pApres.ask).toEqual(pAvant.ask);
    expect(pApres.deny.slice(0, pAvant.deny.length)).toEqual(pAvant.deny);
    expect(pApres.deny.filter((x) => !pAvant.deny.includes(x))).toEqual(REGLES_DENY.filter((x) => !pAvant.deny.includes(x)));
    expect(readFileSync(VRAI, 'utf8')).toBe(JSON.stringify(avant, null, 2) + '\n');   // le vrai fichier n'a pas bougé
  });
});
