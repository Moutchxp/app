import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** 🔴 (Arno, 29/11/2026, 17h16, point 4) « Annuaire des contacts de cette copropriété » → « Contact(s) syndic rattaché(s) à cette copropriété », PARTOUT. */
describe('le titre des contacts du syndic d’une copropriété', () => {
  it('l’ancien titre n’est plus AFFICHÉ nulle part (ni texte de balise, ni chaîne) ; le nouveau est celui du bloc', () => {
    const trouves = execSync("grep -rlE \"(>|['\\\"])Annuaire des contacts de cette copropriété\" app --include='*.ts' --include='*.tsx' --exclude='*.test.ts' --exclude='*.test.tsx' || true", { encoding: 'utf8' })
      .split('\n').filter((f) => f !== '');
    expect(trouves).toEqual([]);
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/ContactsSyndicCopropriete.tsx', 'utf8')).toContain('data-csc-titre>Contact(s) syndic rattaché(s) à cette copropriété</p>');
  });
});
