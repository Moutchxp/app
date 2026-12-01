import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 (Arno, 01/12/2026, 23h48) LA ROTATION OVH, INSTALLABLE SEULE ═════════════════════════════════════════════════════════════════════════════════════════
 * « une installation de la rotation SEULE […] qui copie uniquement le script de rotation versionné sur le serveur et prépare son branchement nocturne, sans
 * toucher à l'application, à la base ni à current ». Le fichier construit `deploy/sauvegarde/rotation-ovh-autonome.mjs` : le MÊME code (la règle et ses
 * garde-fous), sans dépendance, à jour de ses sources ; son branchement nocturne porte LE MÊME NOM que celui de l'application (un seul, jamais deux).
 */
const BUNDLE = 'deploy/sauvegarde/rotation-ovh-autonome.mjs';
const SOURCES = ['app/lib/ops/rotationOvh.ts', 'app/scripts/rotation-ovh.ts', 'app/scripts/rotation-ovh-autonome.ts'];
const empreinte = (): string => createHash('sha256').update(SOURCES.map((f) => readFileSync(f, 'utf8')).join('')).digest('hex').slice(0, 16);

describe('🔴🔴 la rotation OVH autonome', () => {
  it('le fichier construit est À JOUR de ses sources (sinon : reconstruire avec la commande ci-dessous)', () => {
    const commande = `node_modules/.bin/esbuild app/scripts/rotation-ovh-autonome.ts --bundle --platform=node --format=esm --target=node18 --outfile=${BUNDLE} `
      + `--banner:js="// SOURCES ${empreinte()} — construit depuis app/scripts/rotation-ovh-autonome.ts (ne pas modifier à la main)"`;
    expect(readFileSync(BUNDLE, 'utf8').split('\n')[0], `fichier périmé — reconstruire : ${commande}`).toBe(`// SOURCES ${empreinte()} — construit depuis app/scripts/rotation-ovh-autonome.ts (ne pas modifier à la main)`);
  });
  it('sans dépendance (modules intégrés de Node seulement) ; la même règle et les mêmes garde-fous ; jamais rm -rf', () => {
    const b = readFileSync(BUNDLE, 'utf8');
    expect([...new Set([...b.matchAll(/from "([^"]+)"/g)].map((m) => m[1]))].sort()).toEqual(['node:fs', 'node:path']);
    expect(b).not.toMatch(/require\(/);
    for (const x of ['/mnt/svav-ovh', '/home/ubuntu/sansvisavis/maj/rotation-ovh.tsv', 'GARDE-FOU', 'EMPREINTE DES RETRAITS', 'ESSAI TERMIN', 'unlinkSync']) expect(b).toContain(x);
    expect(b).not.toMatch(/rmSync|rm -rf|rmdirSync/);
  });
  it('il se charge et refuse sans mode (code 2) — il ne lit ni ne supprime rien', () => {
    let code = 0; let sortie = '';
    try { execFileSync(process.execPath, [BUNDLE], { stdio: 'pipe' }); } catch (e) { code = (e as { status: number }).status; sortie = String((e as { stderr: Buffer }).stderr); }
    expect(code).toBe(2);
    expect(sortie).toContain('un mode, et un seul');
  });
  it('le branchement nocturne autonome : même fichier systemd que celui de l’application, le code hors de current', () => {
    const a = readFileSync('deploy/sauvegarde/rotation-ovh-autonome.conf', 'utf8');
    const app = readFileSync('deploy/sauvegarde/rotation-ovh.conf', 'utf8');
    expect(a).toContain('/etc/systemd/system/svav-sauvegarde.service.d/rotation-ovh.conf');
    expect(app).toContain('/etc/systemd/system/svav-sauvegarde.service.d/rotation-ovh.conf');
    expect(a).toContain('ExecStartPost=+/usr/bin/node /home/ubuntu/sansvisavis/outils/rotation-ovh/rotation-ovh-autonome.mjs --nuit');
    expect(a).not.toContain('/current/');
  });
});
