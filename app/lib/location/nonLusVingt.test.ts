import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 (Arno, 30/11/2026, 21h08) « une enveloppe en rouge devant cette phrase si dans cet espace mail au moins un mail n'a pas été ouvert » ════════════
 * Le compte côté serveur : les mails REÇUS non lus (le lu / non lu unique de la boîte, Gmail) des SEULS fils de la conversation de la ligne. Base simulée.
 */
interface Msg { id: number; fil: number; sens: 'recu' | 'envoye'; deplace?: boolean }
const MESSAGES: Msg[] = [
  { id: 903, fil: 55, sens: 'recu' },            // reçu, non lu → compte
  { id: 901, fil: 55, sens: 'envoye' },          // envoyé par nous, « non lu » pour Gmail → ne compte JAMAIS
  { id: 905, fil: 55, sens: 'recu', deplace: true }, // déplacé vers une autre carte : hors de la conversation de la ligne
  { id: 904, fil: 56, sens: 'recu' },            // reçu, lu
  { id: 990, fil: 99, sens: 'recu' },            // un mail du BIEN hors de la conversation de la ligne, non lu → ne compte pas
];
vi.mock('../db/client', () => ({
  query: async (sql: string, p: unknown[]) => {
    const s = sql.replace(/\s+/g, ' ');
    expect(s).toContain("m.sens = 'recu'");
    expect(s).toContain('NOT EXISTS (SELECT 1 FROM gestion_affectation am WHERE am.message_id = m.id AND am.actif)');
    const fils = (p[0] as number[]).map(Number); const nonLus = new Set((p[1] as number[]).map(Number));
    const par = new Map<number, number>();
    for (const m of MESSAGES) if (fils.includes(m.fil) && m.sens === 'recu' && nonLus.has(m.id) && !m.deplace) par.set(m.fil, (par.get(m.fil) ?? 0) + 1);
    return { rows: [...par].map(([fil, n]) => ({ fil: String(fil), n: String(n) })) };
  },
}));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));

import { recusNonLusDesFils } from './mailVingtPourcentRepo';
import { mentionNonLus } from './vingtPourcent';

describe('🔴 le compte des reçus non lus d’une ligne', () => {
  const NON_LUS_GMAIL = new Set([903, 901, 905, 990]); // ce que la boîte dit non lu (904 a été ouvert)
  it('un reçu non lu de la conversation compte ; l’envoyé, le déplacé et le mail du bien hors conversation ne comptent pas', async () => {
    expect(await recusNonLusDesFils([55, 56], NON_LUS_GMAIL)).toEqual(new Map([[55, 1]]));
  });
  it('ouvert (dans la messagerie générale ou dans l’espace de la ligne) : la boîte ne le dit plus non lu → 0', async () => {
    expect(await recusNonLusDesFils([55, 56], new Set([901, 990]))).toEqual(new Map());
  });
  it('aucun fil, ou rien de non lu : aucune requête utile, 0', async () => {
    expect(await recusNonLusDesFils([], NON_LUS_GMAIL)).toEqual(new Map());
    expect(await recusNonLusDesFils([55], new Set())).toEqual(new Map());
  });
});

describe('la phrase de l’enveloppe', () => {
  it('« n mail(s) non lu(s) » ; rien si 0, si illisible, ou sans échange', () => {
    expect(mentionNonLus({ fils: [55], nombre: 4, dernierLe: null, nonLus: 1 })).toBe('1 mail non lu');
    expect(mentionNonLus({ fils: [55], nombre: 4, dernierLe: null, nonLus: 3 })).toBe('3 mails non lus');
    expect(mentionNonLus({ fils: [55], nombre: 4, dernierLe: null, nonLus: 0 })).toBeNull();
    expect(mentionNonLus({ fils: [55], nombre: 4, dernierLe: null })).toBeNull();
    expect(mentionNonLus(null)).toBeNull();
  });
});

describe('🔴 une seule source : le lu / non lu de la boîte (Gmail), lu pour les deux écrans par la même fonction', () => {
  it('lireSuiviVingtPourcent demande l’état des SEULS reçus des fils des lignes (plus la liste globale des non-lus) ; l’alerte du lundi n’interroge pas Gmail ; aucune nouvelle table', () => {
    const repo = readFileSync('app/lib/location/vingtPourcentRepo.ts', 'utf8');
    expect(repo).toContain('await recusDesFils(fils).catch(() => null)');
    expect(repo).toContain('await nonLusDesMessages(depsNonLusCibles(), recus).catch(() => null)');
    expect(repo).toContain('await recusNonLusDesFils(fils, lus).catch(() => null)');
    expect(repo).not.toContain('nonLusGmail');
    expect(repo).toContain('nonLus: e.fils.reduce((n, f) => n + (recusNonLus.get(f) ?? 0), 0)');
    expect(readFileSync('app/lib/location/alerteVingtRepo.ts', 'utf8')).toContain('lireSuiviVingtPourcent({ nonLus: false })');
    // les deux écrans lisent la même fonction
    expect(readFileSync('app/(admin)/api/admin/location/route.ts', 'utf8')).toContain('data: await lireSuiviVingtPourcent()');
    expect(readFileSync('app/(admin)/api/admin/gestion/preavis/route.ts', 'utf8')).toContain('data: await lireSuiviVingtPourcent()');
    // l'espace de la ligne marque lu par LA route de la messagerie générale
    expect(readFileSync('app/(admin)/admin/(protected)/location/EchangesVingt.tsx', 'utf8')).toContain('fetch(`/api/admin/gestion/fils/${filId}/lecture`');
  });
});
