import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import type { PoolClient } from 'pg';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) LE SEUL PLANTAGE DES 14 JOURS, ET CE QUI L'EMPÊCHE DE REVENIR ════════════════════════════════════════════════
 *
 * Journal de svav-gestion-continu, 03/12/2026 07:00:33 : « error: terminating connection due to administrator command … Emitted 'error' event
 * on Client instance … throw er; // Unhandled 'error' event » → « Main process exited, code=exited, status=1/FAILURE », relance 07:01:33.
 * PostgreSQL redémarré par la mise à jour automatique du système pendant une passe ; le client prêté par le pool (verrou de session de la
 * relève) n'avait AUCUN écouteur 'error'. Le filet `pool.on('error')` ne couvre que les clients inactifs.
 *
 * CE QUI EST TENU ICI : ① un client prêté qui émet 'error' ne fait plus tomber le processus — l'erreur est journalisée, le client marqué cassé
 * et rendu DÉTRUIT au pool (`release(true)`) ; ② sans erreur, il est rendu normalement, une seule fois ; ③ un client factice sans `on` (l'essai
 * annulé des itests) est rendu tel quel ; ④ les trois endroits qui prêtent un client (transaction, verrou de la relève, essai annulé) passent
 * par cette surveillance, et un ROLLBACK impossible ne masque plus l'erreur d'origine.
 */
process.env.DATABASE_URL ??= 'postgresql://essai:essai@127.0.0.1:5432/essai_jamais_ouverte';
const { surveillerClientPrete } = await import('./client');

function clientFactice(): PoolClient & { release: ReturnType<typeof vi.fn> } {
  const c = new EventEmitter() as unknown as PoolClient & { release: ReturnType<typeof vi.fn> };
  (c as unknown as { release: unknown }).release = vi.fn();
  return c;
}

let erreurs: ReturnType<typeof vi.spyOn>;
beforeEach(() => { erreurs = vi.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { erreurs.mockRestore(); });

describe('surveillerClientPrete — le client prêté écoute ses erreurs', () => {
  it('🔴🔴 « terminating connection due to administrator command » hors requête : journalisé, PAS de processus qui tombe, client rendu détruit', () => {
    const c = clientFactice();
    const garde = surveillerClientPrete(c, 'verrou de la relève');
    expect(c.listenerCount('error')).toBe(1);
    // sans écouteur, `emit('error')` d'un EventEmitter JETTE — c'est exactement ce qui a tué le service le 03/12
    expect(() => c.emit('error', new Error('terminating connection due to administrator command'))).not.toThrow();
    expect(garde.casse()).toBe(true);
    expect(erreurs).toHaveBeenCalledTimes(1);
    expect(String(erreurs.mock.calls[0][0])).toContain('verrou de la relève');
    garde.fin();
    expect(c.release).toHaveBeenCalledWith(true);
    expect(c.listenerCount('error')).toBe(0);
  });

  it('sans erreur : rendu normalement (sans destruction), et UNE seule fois même si `fin` est rappelée', () => {
    const c = clientFactice();
    const garde = surveillerClientPrete(c, 'transaction');
    garde.fin(); garde.fin();
    expect(garde.casse()).toBe(false);
    expect(c.release).toHaveBeenCalledTimes(1);
    expect(c.release).toHaveBeenCalledWith(undefined);
    expect(c.listenerCount('error')).toBe(0);
  });

  it('⚠️ un client factice sans `on` (essai annulé) est rendu tel quel, sans écouteur ni erreur', () => {
    const release = vi.fn();
    const garde = surveillerClientPrete({ release } as unknown as PoolClient, 'essai annulé');
    expect(garde.casse()).toBe(false);
    garde.fin(); garde.fin();
    expect(release).toHaveBeenCalledTimes(1);
  });
});

describe('🔴 les trois prêts de client passent par la surveillance', () => {
  const client = readFileSync('app/lib/db/client.ts', 'utf8');
  const capture = readFileSync('app/lib/gestion/captureRepo.ts', 'utf8');
  const essai = readFileSync('app/lib/db/essaiAnnule.ts', 'utf8');

  it('withTransaction : surveillé, et un ROLLBACK impossible ne remplace pas l’erreur d’origine', () => {
    expect(client).toContain("const garde = surveillerClientPrete(client, 'transaction')");
    expect(client).toContain("try { await client.query('ROLLBACK'); }");
    expect(client).toMatch(/catch \(r\) \{ console\.error\('\[db\/client\] ROLLBACK impossible[^\n]*\n\s*throw e;/);
    expect(client).toContain('garde.fin();');
  });

  it('le verrou de la relève (celui du 03/12) : surveillé, rendu par la garde, et un verrou tombé avec la connexion n’est pas réclamé', () => {
    expect(capture).toContain("garde = surveillerClientPrete(client, 'verrou de la relève')");
    expect(capture).toContain("if (garde?.casse() !== true) await client.query('SELECT pg_advisory_unlock($1)', [CLE_VERROU_GESTION])");
    expect(capture).toContain('finally { garde?.fin(); garde = null; client = null; }');
    expect(capture).not.toContain('finally { client.release(); client = null; }');
  });

  it('l’essai annulé : surveillé, rendu par la garde', () => {
    expect(essai).toContain("const garde = surveillerClientPrete(client, 'essai annulé')");
    expect(essai).toContain('garde.fin();');
    expect(essai).not.toContain('      client.release();');
  });
});
