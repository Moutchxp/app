import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { EventEmitter } from 'node:events';

/**
 * ══ 🔴🔴 UNE SEULE CONNEXION IMAP PAR PASSE DE VEILLE (Arno, 14/12/2026) ══════════════════════════════════════════════════════════════
 * Un FAUX imapflow (aucune connexion, aucune vraie boîte) qui note, instance par instance, ce qu'on lui demande. On rejoue une passe de veille
 * telle que la veille la fait — relève automatique (INBOX), deux relèves approfondies (tous les dossiers), pré-cochage puis capture (dossier
 * envoyés) — avec et sans `PasseImap`, et l'on prouve :
 *   · avec la passe : UNE instance, UNE ouverture de session, un LOGOUT à la fin de la passe, et rien avant ;
 *   · les MÊMES lectures, dans le même ordre, qu'avec une connexion par étape (dossiers en lecture seule, recherches, téléchargements) ;
 *   · un REFUS de Gmail ne se retente pas dans la passe : les étapes suivantes échouent aussitôt avec la même erreur ;
 *   · une connexion PERDUE en cours de passe fait échouer l'étape suivante (jamais un résultat vide), sans reconnexion ;
 *   · rien n'est ouvert tant qu'aucune étape ne lit la boîte ; une passe inconnue est refusée.
 * La même preuve, sur la VRAIE bibliothèque et le faux serveur local : `imapPasseReelle.test.ts`.
 */
const F = vi.hoisted(() => ({ etat: { instances: [] as unknown[], refuser: false } }));

vi.mock('imapflow', async () => {
  const { EventEmitter: EE } = await import('node:events');
  class FauxImapFlow extends EE {
    options: Record<string, unknown>;
    appels: string[] = [];
    usable = false;
    constructor(options: Record<string, unknown>) { super(); this.options = options; F.etat.instances.push(this); }
    async connect(): Promise<void> {
      this.appels.push('connect');
      if (F.etat.refuser) {
        this.emit('close'); // imapflow ferme le socket après un refus d'authentification
        throw Object.assign(new Error('Command failed'), {
          responseStatus: 'NO', responseText: '[ALERT] Account exceeded command or bandwidth limits. (Failure)', serverResponseCode: 'ALERT',
          executedCommand: '2 AUTHENTICATE PLAIN secret',
        });
      }
      this.usable = true;
    }
    async list() {
      this.appels.push('list');
      return [
        { path: 'INBOX', flags: new Set<string>() },
        { path: '[Gmail]/Messages envoyés', specialUse: '\\Sent', flags: new Set<string>() },
        { path: '[Gmail]', flags: new Set<string>(['\\Noselect']) },
      ];
    }
    async mailboxOpen(chemin: string, opts?: { readOnly?: boolean }) { this.appels.push(`examine ${chemin}${opts?.readOnly === true ? '' : ' EN ÉCRITURE'}`); return { uidValidity: 7 }; }
    async search(critere: unknown) { this.appels.push(`search ${JSON.stringify(critere)}`); return [1, 2]; }
    async *fetch(plage: string, quoi: Record<string, unknown>) {
      this.appels.push(`fetch ${plage} ${Object.keys(quoi).join('+')}`);
      yield { uid: 1, envelope: { messageId: '<a@x>', inReplyTo: '<m@mairie>', to: [{ address: 'urba@mairie.fr' }], cc: [] }, headers: Buffer.from('References: <m@mairie>\r\n') };
    }
    async fetchOne(uid: number) { this.appels.push(`fetchOne ${uid}`); return false; }
    async logout(): Promise<void> { this.appels.push('logout'); this.usable = false; this.emit('close'); }
    close(): void { this.appels.push('close'); this.usable = false; }
  }
  return { ImapFlow: FauxImapFlow };
});

import { creerClientApprofondi, creerClientBoite, creerClientEnvoyes, creerPasseImap, ErreurConnexionImap, type PasseImap } from './imap';
import { motifErreurImap } from '../gestion/clientSurveille';

type Faux = EventEmitter & { appels: string[]; usable: boolean };
const instances = (): Faux[] => F.etat.instances as Faux[];
const COMPTE = { host: 'imap.exemple.test', port: 993, tls: true, user: 'u', pass: 'p' } as never;
const AUTRE_COMPTE = { host: 'imap.exemple.test', port: 993, tls: true, user: 'autre', pass: 'p' } as never;
const DEPUIS = new Date('2026-12-01T00:00:00Z');
const SESSION = new Set(['connect', 'logout', 'close']);
const lectures = (appels: string[]): string[] => appels.filter((a) => !SESSION.has(a));

/** Une passe de veille, telle que la veille la fait : relève, deux approfondies, pré-cochage, capture. */
async function passeDeVeille(passe?: PasseImap): Promise<void> {
  const boite = creerClientBoite(COMPTE, { passe });
  await boite.ouvrir(); await boite.chercher({ depuis: DEPUIS, from: 'mairie.fr' }); await boite.messageIds([1, 2]); await boite.fermer();
  for (let i = 0; i < 2; i += 1) {
    const a = passe === undefined ? creerClientApprofondi(COMPTE) : creerClientApprofondi(COMPTE, undefined, undefined, passe);
    await a.ouvrir();
    for (const b of await a.listerBoites()) { await a.ouvrirBoite(b); await a.chercher({ depuis: DEPUIS, from: 'mairie.fr' }); }
    await a.fermer();
  }
  const precochage = creerClientEnvoyes(COMPTE, { passe });
  await precochage.ouvrir(); await precochage.lireEntetesReponses(['<m@mairie>'], DEPUIS); await precochage.fermer();
  const capture = creerClientEnvoyes(COMPTE, { passe });
  await capture.ouvrir(); await capture.lireSortantsComplets(['<m@mairie>'], DEPUIS); await capture.fermer();
}

let erreurs: ReturnType<typeof vi.spyOn>;
beforeEach(() => { F.etat.instances.length = 0; F.etat.refuser = false; erreurs = vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { erreurs.mockRestore(); });

describe('une passe de veille : UNE connexion, ouverte une fois, fermée à la fin', () => {
  it('avec la passe : une instance, une ouverture, et le LOGOUT seulement quand la passe se ferme', async () => {
    const journal: string[] = [];
    const passe = creerPasseImap({ journal: (l) => journal.push(l) });
    await passeDeVeille(passe);
    expect(instances()).toHaveLength(1);
    const [seule] = instances();
    expect(seule.appels.filter((a) => a === 'connect')).toHaveLength(1);
    expect(seule.appels[0]).toBe('connect');
    expect(seule.appels).not.toContain('logout'); // les étapes rendent la connexion, elles ne la ferment pas
    expect(passe.sessions()).toBe(1);
    await passe.fermer();
    expect(seule.appels.slice(-2)).toEqual(['logout', 'close']);
    expect(journal).toEqual([
      '[veille] session IMAP ouverte — une seule pour toute la passe (relève, approfondie, envoyés)',
      '[veille] session IMAP de la passe fermée',
    ]);
  });

  it('les MÊMES lectures, dans le même ordre, qu’avec une connexion par étape — seules l’ouverture et le LOGOUT ne se répètent plus', async () => {
    await passeDeVeille();
    const avant = instances().map((i) => i.appels);
    expect(avant).toHaveLength(5); // relève + 2 approfondies + pré-cochage + capture : une connexion chacune, comme avant
    for (const a of avant) expect(a.filter((x) => x === 'connect')).toHaveLength(1);
    F.etat.instances.length = 0;
    const passe = creerPasseImap({ journal: () => undefined });
    await passeDeVeille(passe);
    await passe.fermer();
    expect(lectures(instances()[0].appels)).toEqual(avant.flatMap(lectures));
    expect(instances()[0].appels.join('\n')).not.toContain('EN ÉCRITURE'); // toujours EXAMINE (lecture seule)
  });

  it('fermer est idempotent ; rien d’ouvert tant qu’aucune étape ne lit la boîte ; un client construit mais jamais ouvert ne connecte rien', async () => {
    const journal: string[] = [];
    const vide = creerPasseImap({ journal: (l) => journal.push(l) });
    await vide.fermer();
    expect(instances()).toHaveLength(0);
    expect(vide.sessions()).toBe(0);

    const passe = creerPasseImap({ journal: (l) => journal.push(l) });
    creerClientEnvoyes(COMPTE, { passe }); // construit, jamais ouvert (ex. aucun candidat au pré-cochage)
    await passe.fermer();
    expect(instances()[0].appels).toEqual([]); // ni connexion, ni LOGOUT
    expect(journal).toEqual([]);

    const p2 = creerPasseImap({ journal: (l) => journal.push(l) });
    const c = creerClientBoite(COMPTE, { passe: p2 }); await c.ouvrir(); await c.fermer();
    await p2.fermer(); await p2.fermer();
    expect(instances()[1].appels.filter((a) => a === 'logout')).toHaveLength(1);
  });

  it('autant d’approfondies qu’on veut : la connexion partagée garde UN écouteur « error » et UN « close » (aucune fuite)', async () => {
    const passe = creerPasseImap({ journal: () => undefined });
    for (let i = 0; i < 20; i += 1) {
      const a = creerClientApprofondi(COMPTE, undefined, undefined, passe);
      await a.ouvrir(); await a.fermer();
    }
    expect(instances()).toHaveLength(1);
    expect(instances()[0].listenerCount('error')).toBe(1);
    expect(instances()[0].listenerCount('close')).toBe(1);
    await passe.fermer();
  });

  it('une boîte = une connexion : un AUTRE compte aurait la sienne (en pratique, la veille ne lit qu’une boîte)', async () => {
    const passe = creerPasseImap({ journal: () => undefined });
    const a = creerClientBoite(COMPTE, { passe }); await a.ouvrir(); await a.fermer();
    const b = creerClientBoite(AUTRE_COMPTE, { passe }); await b.ouvrir(); await b.fermer();
    expect(instances()).toHaveLength(2);
    expect(passe.sessions()).toBe(2);
    await passe.fermer();
    for (const i of instances()) expect(i.appels).toContain('logout');
  });

  it('une passe qui n’a pas été créée par creerPasseImap est refusée, jamais devinée', () => {
    const fausse: PasseImap = { sessions: () => 0, fermer: async () => undefined };
    expect(() => creerClientBoite(COMPTE, { passe: fausse })).toThrow('passe IMAP inconnue');
  });
});

describe('🔴🔴 (Arno, 15/12/2026) le rythme de nuit : la veille note l’heure de chaque ouverture de session (même refusée), une fois par passe', () => {
  it('« avantOuverture » : appelé UNE fois, avant la connexion ; jamais pour une passe qui ne lit pas la boîte ; refusée : noté quand même', async () => {
    const notes: string[] = [];
    const passe = creerPasseImap({ journal: () => undefined, avantOuverture: async () => { notes.push(instances()[0]?.appels.join(',') ?? 'aucune'); } });
    await passeDeVeille(passe);
    await passe.fermer();
    expect(notes).toEqual(['']); // noté AVANT la connexion (aucun appel encore), une seule fois pour toute la passe
    const vide = creerPasseImap({ journal: () => undefined, avantOuverture: async () => { notes.push('ne doit pas'); } });
    await vide.fermer();
    expect(notes).toHaveLength(1);
    F.etat.refuser = true;
    const refusee = creerPasseImap({ journal: () => undefined, avantOuverture: async () => { notes.push('refusee'); } });
    await creerClientBoite(COMPTE, { passe: refusee }).ouvrir().catch(() => undefined);
    await creerClientEnvoyes(COMPTE, { passe: refusee }).ouvrir().catch(() => undefined);
    expect(notes).toEqual(['', 'refusee']);
  });
  it('une note qui échoue ne retient pas la passe', async () => {
    const passe = creerPasseImap({ journal: () => undefined, avantOuverture: async () => { throw new Error('base muette'); } });
    const c = creerClientBoite(COMPTE, { passe });
    await c.ouvrir();
    expect(await c.chercher({ depuis: DEPUIS })).toEqual([1, 2]);
    await passe.fermer();
  });
});

describe('un refus ou une perte ne se retente pas dans la passe : les étapes suivantes échouent aussitôt, la passe suivante réessaie', () => {
  it('Gmail refuse la session : UNE tentative, la même erreur pour chaque étape, et la raison COMPLÈTE au journal', async () => {
    F.etat.refuser = true;
    const journal: string[] = [];
    const passe = creerPasseImap({ journal: (l) => journal.push(l), motif: motifErreurImap });
    const releve = creerClientBoite(COMPTE, { passe });
    const premiere = await releve.ouvrir().catch((e: unknown) => e);
    expect(premiere).toBeInstanceOf(Error);
    const precochage = creerClientEnvoyes(COMPTE, { passe });
    await expect(precochage.ouvrir()).rejects.toBe(premiere);
    const approfondie = creerClientApprofondi(COMPTE, undefined, undefined, passe);
    await expect(approfondie.ouvrir()).rejects.toBe(premiere);
    expect(instances()).toHaveLength(1);
    expect(instances()[0].appels.filter((a) => a === 'connect')).toHaveLength(1);
    expect(passe.sessions()).toBe(1);
    expect(journal).toEqual([
      '[veille] session IMAP non ouverte — aucune nouvelle tentative avant la passe suivante : Command failed (réponse du serveur : NO [ALERT] Account exceeded command or bandwidth limits. (Failure) ; code ALERT ; commande AUTHENTICATE)',
    ]);
    expect(journal.join('\n')).not.toContain('secret');
    await passe.fermer(); // ne lève pas
  });

  it('la connexion tombe entre deux étapes : l’étape suivante ÉCHOUE (ErreurConnexionImap), sans reconnexion', async () => {
    const passe = creerPasseImap({ journal: () => undefined });
    const releve = creerClientBoite(COMPTE, { passe });
    await releve.ouvrir(); await releve.fermer();
    const [seule] = instances();
    seule.emit('error', Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }));
    seule.emit('close');
    const precochage = creerClientEnvoyes(COMPTE, { passe });
    await expect(precochage.ouvrir()).rejects.toBeInstanceOf(ErreurConnexionImap);
    expect(instances()).toHaveLength(1);
    expect(seule.appels.filter((a) => a === 'connect')).toHaveLength(1);
    expect(erreurs).toHaveBeenCalledWith(expect.stringContaining('[imap] connexion de la passe de veille — connexion IMAP perdue'));
    await passe.fermer();
  });

  it('une coupure PENDANT une recherche d’une étape : son résultat n’est jamais pris pour « aucun message »', async () => {
    const passe = creerPasseImap({ journal: () => undefined });
    const releve = creerClientBoite(COMPTE, { passe });
    await releve.ouvrir();
    instances()[0].emit('close'); // le serveur ferme pendant la passe
    await expect(releve.chercher({ depuis: DEPUIS })).rejects.toBeInstanceOf(ErreurConnexionImap);
    await passe.fermer();
  });
});

describe('sans passe, rien ne change : chaque client a sa connexion, ouverte et fermée par lui (relève Gestion, boutons, scripts)', () => {
  it('deux clients, deux connexions, chacune son LOGOUT', async () => {
    const a = creerClientBoite(COMPTE); await a.ouvrir(); await a.fermer();
    const b = creerClientEnvoyes(COMPTE); await b.ouvrir(); await b.fermer();
    expect(instances()).toHaveLength(2);
    for (const i of instances()) expect(i.appels.filter((x) => x === 'connect' || x === 'logout')).toEqual(['connect', 'logout']);
  });
});
