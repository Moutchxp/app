import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { transportAvecFile, type IssueTransport, type TransportDemande } from './transportFile';
import type { MessageAEnvoyer } from './envoiGmail';

/**
 * 🔴🔴 Arno (16/12/2026, 21h36) — « Le complément propriétaire et les mails [de la nouvelle location] passent aussi par cette file (mêmes garanties), sans changer leur
 * contenu. » Éprouvé sans réseau ni base : le transport direct et la mise en file sont simulés.
 */
const MESSAGE: MessageAEnvoyer = {
  de: 'gestion@criterimmo.fr', deNom: 'Gestion', a: ['proprietaire@exemple.test'], cc: [], cci: [], objet: 'Votre décompte', corps: 'Bonjour',
  corpsHtml: '<p>Bonjour</p>', messageId: '<m-1@criterimmo.fr>',
};
const direct = (issue: IssueTransport | Error): TransportDemande & { appels: MessageAEnvoyer[] } => {
  const appels: MessageAEnvoyer[] = [];
  return { appels, async envoyer(m) { appels.push(m); if (issue instanceof Error) throw issue; return issue; } };
};

describe('🔴🔴 le transport des mails de service, avec la file derrière', () => {
  it('quand Gmail accepte : le résultat du direct, tel quel (identifiant Gmail compris) — la file n’est pas touchée', async () => {
    const d = direct({ ok: true, id: 'g-12', factice: false }); let enFile = 0;
    const r = await transportAvecFile(d, async () => { enFile += 1; return 1; }, () => {}).envoyer(MESSAGE);
    expect(r).toEqual({ ok: true, id: 'g-12', factice: false });
    expect(d.appels).toEqual([MESSAGE]);
    expect(enFile).toBe(0);
  });

  it('🔴 quand Gmail refuse : le MÊME message entre en file, et le service reçoit « ok, différé » — rien n’est perdu, rien à refaire', async () => {
    const d = direct({ ok: false, motif: 'Gmail a refusé l’envoi (HTTP 429).' }); const mis: MessageAEnvoyer[] = []; const journal: string[] = [];
    const r = await transportAvecFile(d, async (m) => { mis.push(m); return 42; }, (l) => journal.push(l)).envoyer(MESSAGE);
    expect(r).toEqual({ ok: true, id: null, factice: false, differe: true });
    expect(mis).toEqual([MESSAGE]);
    expect(journal).toEqual(['[gestion/transport] envoi direct refusé (Gmail a refusé l’envoi (HTTP 429).) : mis en file n° 42 — il repartira automatiquement']);
    // ⚠️ le journal du serveur ne nomme ni le destinataire ni l'objet
    expect(journal[0]).not.toContain('exemple.test'); expect(journal[0]).not.toContain('décompte');
  });

  it('🔴 quand le direct JETTE (réseau, jeton) : même chose, le message entre en file', async () => {
    const d = direct(new Error('fetch failed')); const mis: MessageAEnvoyer[] = [];
    const r = await transportAvecFile(d, async (m) => { mis.push(m); return 7; }, () => {}).envoyer(MESSAGE);
    expect(r).toMatchObject({ ok: true, differe: true });
    expect(mis).toHaveLength(1);
  });

  it('🔴 la file ne prend pas le message (pièces, pas de file, pas de colonne 571) : l’échec d’origine est rendu, comme avant', async () => {
    const d = direct({ ok: false, motif: 'refus' });
    expect(await transportAvecFile(d, async () => null, () => {}).envoyer(MESSAGE)).toEqual({ ok: false, motif: 'refus' });
  });

  it('🔴 la mise en file elle-même échoue (base muette) : l’échec d’origine est rendu, et c’est dit au journal', async () => {
    const d = direct({ ok: false, motif: 'refus' }); const journal: string[] = [];
    expect(await transportAvecFile(d, async () => { throw new Error('connect ECONNREFUSED'); }, (l) => journal.push(l)).envoyer(MESSAGE)).toEqual({ ok: false, motif: 'refus' });
    expect(journal).toEqual(['[gestion/transport] mise en file impossible : connect ECONNREFUSED']);
  });

  it('garanties STATIQUES : ce module n’importe que des types ; `transportReel` est bien le direct AVEC la file (`mettreEnFileTransport`) ; sous les tests, toujours factice', () => {
    const src = readFileSync('app/lib/gestion/transportFile.ts', 'utf8');
    expect(src.match(/^import .*$/gm)).toEqual(["import type { MessageAEnvoyer } from './envoiGmail';"]);
    const t = readFileSync('app/lib/gestion/envoiDemandeTache.ts', 'utf8').replace(/\s+/g, ' ');
    expect(t).toContain('export const transportReel: TransportDemande = transportAvecFile(envoiGmailDirect, (m) => mettreEnFileTransport(m, null));');
    expect(t).toContain("return env.VITEST || env.NODE_ENV === 'test' ? transportFactice : transportReel;");
    // les douze services importent toujours `TransportDemande` de `envoiDemandeTache` : le type y est ré-exporté
    expect(t).toContain('export type { IssueTransport, TransportDemande };');
  });
});
