import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 (Arno, 01/12/2026, 23h48) « règle-la dans le projet […] pour que npm test passe sur une copie neuve du dépôt » ═══════════════════════════════════════
 * Mesuré le 01/12/2026 : le typage SANS cache (`tsconfig.tsbuildinfo` absent — une copie neuve, un cache effacé) monte à ~5,4 Go de mémoire, au-delà de la
 * limite par défaut de Node (~4,3 Go) : `tsc` mourait (« JavaScript heap out of memory ») avant le premier test ; avec le cache : ~2 Go. Les deux scripts
 * qui vérifient les types donnent donc 8 Go à `tsc` (la même valeur que les contrôles faits à la main). Rien d'autre ne change.
 */
describe('🔴🔴 la mémoire du typage', () => {
  it('« npm test » et « npm run typecheck » donnent 8 Go à tsc', () => {
    const s = (JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }).scripts;
    expect(s.test).toBe('node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit && vitest run');
    expect(s.typecheck).toBe('node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit');
  });
});
