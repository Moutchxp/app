import { describe, it, expect, vi } from 'vitest';
vi.mock('../db/client', () => ({ query: async () => ({ rows: [] }) }));
import { nonLusDesMessages, type DepsNonLusCibles, type MessageACiblerGmail } from './lectureGmail';
import { corpsLotLectures, ESSAIS_LOT_GMAIL, lireReponseLot, lotLecturesGmail, TAILLE_LOT_GMAIL } from './google';

/**
 * ══ 🔴🔴 (Arno, 30/11/2026, après 21h08) « L'état non lu doit être calculé à partir des seules conversations des lignes affichées, en interrogeant
 * directement leurs identifiants de fil, par lots, et non à partir de la liste globale des non lus. Il ne doit dépendre d'aucun plafond. » ═══════════════
 * Une fausse boîte Gmail : 250 messages non lus, dont UN seul dans la conversation d'une ligne.
 */
interface MsgGmail { id: string; thread: string; rfc: string; nonLu: boolean }
const BOITE: MsgGmail[] = [
  ...Array.from({ length: 250 }, (_, i) => ({ id: `g${i}`, thread: `t${i}`, rfc: `<autre${i}@x>`, nonLu: i !== 0 })), // 249 non lus ailleurs
  { id: 'gL1', thread: 'tLigne', rfc: '<recu-ligne@syndic.fr>', nonLu: true },    // LE non-lu de la conversation de la ligne
  { id: 'gL2', thread: 'tLigne', rfc: '<recu-lu@syndic.fr>', nonLu: false },
  { id: 'gL3', thread: 'tAutre', rfc: '<recu-sans-fil@proprio.fr>', nonLu: false },
];
const fausseBoite = (boite: MsgGmail[], appels: string[][]): DepsNonLusCibles => ({
  jeton: async () => 'jeton',
  lot: async (_j, chemins) => {
    appels.push([...chemins]);
    return { ok: true, valeur: chemins.map((c) => {
      const t = /\/threads\/([^?]+)/.exec(c)?.[1];
      if (t !== undefined) {
        const msgs = boite.filter((m) => m.thread === decodeURIComponent(t));
        return msgs.length === 0 ? { statut: 404, corps: null } : { statut: 200, corps: { messages: msgs.map((m) => ({ labelIds: m.nonLu ? ['UNREAD', 'INBOX'] : ['INBOX'], payload: { headers: [{ name: 'Message-Id', value: m.rfc }] } })) } };
      }
      const q = decodeURIComponent(/q=([^&]+)/.exec(c)![1]);
      const rfc = /rfc822msgid:(\S+)/.exec(q)![1];
      const trouve = boite.filter((m) => m.rfc.replace(/[<>]/g, '').toLowerCase() === rfc && (!q.includes('is:unread') || m.nonLu));
      return { statut: 200, corps: trouve.length ? { messages: trouve.map((m) => ({ id: m.id, threadId: m.thread })) } : { resultSizeEstimate: 0 } };
    }) };
  },
});
// les reçus de la conversation de la ligne : un au fil Gmail connu (non lu), un connu lu, un au fil inconnu (lu)
const CIBLES: MessageACiblerGmail[] = [
  { id: 903, messageIdRfc: '<recu-ligne@syndic.fr>', threadId: 'tLigne' },
  { id: 904, messageIdRfc: '<recu-lu@syndic.fr>', threadId: 'tLigne' },
  { id: 905, messageIdRfc: '<recu-sans-fil@proprio.fr>', threadId: null },
];

describe('🔴 les non-lus des seules conversations affichées, sans plafond', () => {
  it('250 non-lus dans la boîte, dont 1 dans la conversation de la ligne : il est trouvé ; UN envoi groupé ; jamais la liste globale', async () => {
    const appels: string[][] = [];
    expect(await nonLusDesMessages(fausseBoite(BOITE, appels), CIBLES)).toEqual(new Set([903]));
    expect(appels).toHaveLength(1);
    expect(appels[0]).toHaveLength(2); // le fil connu (une fois pour 903 et 904) + la recherche de 905
    expect(appels[0].some((c) => c.includes('threads/tLigne'))).toBe(true);
    expect(appels[0].every((c) => !/q=is%3Aunread&/.test(c) && !c.endsWith('q=is%3Aunread'))).toBe(true);
  });
  it('un reçu au fil Gmail INCONNU et non lu : trouvé par son Message-ID parmi les non-lus', async () => {
    const boite = BOITE.map((m) => (m.id === 'gL3' ? { ...m, nonLu: true } : m));
    expect(await nonLusDesMessages(fausseBoite(boite, []), CIBLES)).toEqual(new Set([903, 905]));
  });
  it('tout est lu : aucun', async () => {
    const boite = BOITE.map((m) => ({ ...m, nonLu: false }));
    expect(await nonLusDesMessages(fausseBoite(boite, []), CIBLES)).toEqual(new Set());
  });
  it('un fil effacé de Gmail (404) n’est pas « non lu » ; aucun reçu à demander : aucun appel', async () => {
    const appels: string[][] = [];
    expect(await nonLusDesMessages(fausseBoite([], appels), [{ id: 1, messageIdRfc: '<a@b>', threadId: 'disparu' }])).toEqual(new Set());
    expect(await nonLusDesMessages(fausseBoite(BOITE, appels), [{ id: 2, messageIdRfc: null, threadId: null }])).toEqual(new Set());
    expect(appels).toHaveLength(1);
  });
  it('🔴 Gmail indisponible (pas de connexion, envoi refusé, sous-requête refusée, panne) : null — aucun état plutôt qu’un faux', async () => {
    const base = fausseBoite(BOITE, []);
    expect(await nonLusDesMessages({ ...base, jeton: async () => null }, CIBLES)).toBeNull();
    expect(await nonLusDesMessages({ ...base, lot: async () => ({ ok: false, motif: 'HTTP 503' }) }, CIBLES)).toBeNull();
    expect(await nonLusDesMessages({ ...base, lot: async (_j, c) => ({ ok: true, valeur: c.map(() => ({ statut: 429, corps: null })) }) }, CIBLES)).toBeNull();
    expect(await nonLusDesMessages({ ...base, lot: async () => { throw new Error('réseau'); } }, CIBLES)).toBeNull();
  });
});

describe('l’envoi groupé de lectures (le « batch » de Gmail), par 15, en série, les refus 429 renvoyés', () => {
  it('le corps : une sous-requête GET par chemin ; la réponse relue dans l’ordre', () => {
    const c = corpsLotLectures(['/gmail/v1/users/me/threads/a', '/gmail/v1/users/me/messages?q=x'], 'F');
    expect(c).toBe('--F\r\nContent-Type: application/http\r\nContent-ID: <l0>\r\n\r\nGET /gmail/v1/users/me/threads/a\r\n\r\n--F\r\nContent-Type: application/http\r\nContent-ID: <l1>\r\n\r\nGET /gmail/v1/users/me/messages?q=x\r\n\r\n--F--\r\n');
    const rep = '--R\r\nContent-Type: application/http\r\nContent-ID: <response-l1>\r\n\r\nHTTP/1.1 404 Not Found\r\nContent-Type: application/json\r\n\r\n{"error":{"code":404}}\r\n--R\r\nContent-Type: application/http\r\nContent-ID: <response-l0>\r\n\r\nHTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n{"id":"a","messages":[]}\r\n--R--';
    expect(lireReponseLot(rep, 'multipart/mixed; boundary=R', 2)).toEqual([{ statut: 200, corps: { id: 'a', messages: [] } }, { statut: 404, corps: { error: { code: 404 } } }]);
    expect(lireReponseLot(rep, 'multipart/mixed; boundary=R', 3)).toBeNull(); // une réponse manque : illisible, jamais devinée
    expect(lireReponseLot(rep, 'application/json', 2)).toBeNull();
  });
  const fauxGmail = (refuser: (essai: number, k: number) => boolean) => {
    const tailles: number[] = []; let essai = -1; let dernier = '';
    const f = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
      const corps = String(init!.body);
      const e = Number(/lot_svav_(\d+)_/.exec(corps)![1]); if (e !== essai || dernier === '') { essai = e; } dernier = corps;
      const chemins = [...corps.matchAll(/^GET (\S+)/gm)].map((m) => m[1]); tailles.push(chemins.length);
      const b = /boundary=(\S+)/.exec(String((init!.headers as Record<string, string>)['Content-Type']))![1];
      const rep = chemins.map((c, i) => { const k = Number(/t(\d+)$/.exec(c)![1]); const non = refuser(e, k);
        return `--${b}\r\nContent-ID: <response-l${i}>\r\n\r\nHTTP/1.1 ${non ? '429 Too Many Requests' : '200 OK'}\r\n\r\n{"k":${k}}\r\n`; }).join('') + `--${b}--`;
      return new Response(rep, { status: 200, headers: { 'Content-Type': `multipart/mixed; boundary=${b}` } });
    });
    return { f, tailles };
  };
  const CHEMINS = Array.from({ length: 250 }, (_, i) => `/gmail/v1/users/me/threads/t${i}`);
  it('250 chemins : des envois de 15, en série, aucun plafond ; l’ordre des réponses suit celui des chemins', async () => {
    const { f, tailles } = fauxGmail(() => false);
    const r = await lotLecturesGmail('j', CHEMINS, { fetch: f as unknown as typeof fetch, attendre: async () => {} });
    expect(TAILLE_LOT_GMAIL).toBe(15);
    expect(tailles.reduce((a, b) => a + b, 0)).toBe(250);
    expect(Math.max(...tailles)).toBe(15);
    expect(r.ok && r.valeur.map((x) => (x.corps as { k: number }).k)).toEqual(CHEMINS.map((_, i) => i));
    expect(f.mock.calls.every(([u, i]) => String(u) === 'https://gmail.googleapis.com/batch/gmail/v1' && i?.method === 'POST')).toBe(true);
  });
  it('🔴 « 429 Too many concurrent requests » (mesuré sur la vraie boîte) : seules les sous-requêtes refusées sont renvoyées, après une attente croissante', async () => {
    const { f, tailles } = fauxGmail((essai, k) => essai < 2 && k % 3 === 0);
    const attentes: number[] = [];
    const r = await lotLecturesGmail('j', CHEMINS.slice(0, 30), { fetch: f as unknown as typeof fetch, attendre: async (ms) => { attentes.push(ms); } });
    expect(r.ok && r.valeur.every((x) => x.statut === 200)).toBe(true);
    expect(tailles).toEqual([15, 15, 10, 10]); // 30, puis les 10 refusés, deux fois
    expect(attentes).toEqual([400, 800]);
  });
  it('toujours refusées après les essais : rendues en 429 (l’appelant n’affiche alors aucun état)', async () => {
    const { f } = fauxGmail((_e, k) => k === 4);
    const r = await lotLecturesGmail('j', CHEMINS.slice(0, 6), { fetch: f as unknown as typeof fetch, attendre: async () => {} });
    expect(ESSAIS_LOT_GMAIL).toBe(4);
    expect(r.ok && r.valeur.map((x) => x.statut)).toEqual([200, 200, 200, 200, 429, 200]);
    expect(f).toHaveBeenCalledTimes(4);
  });
});
