import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { motifErreurImap, type ClientDossier } from './clientSurveille';
import { demarrerFauxServeurImap, type FauxServeurImap } from './fauxServeurImap.fixture';
import { connexionReleveDe } from './releveReelle';
import { ouvrirSessionImap, type SessionImap } from './sessionImap';

/**
 * ══ 🔴🔴 (Arno, 07/12/2026) LA CONNEXION GARDÉE, AVEC LA VRAIE BIBLIOTHÈQUE imapflow ET LA VRAIE FABRIQUE DE LA RELÈVE ══════════════════
 *
 * Les épreuves de `sessionImap.test.ts` jouent sur une fausse boîte en mémoire. Celles-ci vont jusqu'au fil : un faux serveur IMAP local
 * (127.0.0.1, aucune vraie boîte), la vraie bibliothèque, le vrai adaptateur (`creerClientApprofondi`) et la vraie surveillance
 * (`connexionReleveDe`). Elles tiennent ce que les fausses ne peuvent pas prouver :
 *   · combien d'ouvertures de session le SERVEUR reçoit (c'est lui qui les refuse) ;
 *   · que le refus de Gmail arrive bien avec la raison lue sur svav-prod, à la lettre ;
 *   · qu'imapflow dit vrai sur l'état de la connexion (fermée par le serveur, lien figé), et que rien ne reste ouvert.
 * La mise en IDLE automatique d'imapflow (15 s après la dernière commande) ne s'attend pas dans une suite : elle est vérifiée en temps
 * réel par `.captures/diagnostic-releve-2026-12-07/essai-imapflow-reel.mts`.
 */
const DOSSIER = '_GESTION BOITE MAIL';
const MOTIF_GMAIL = 'Command failed (réponse du serveur : NO Account exceeded command or bandwidth limits. (Failure) ; code ALERT ; commande AUTHENTICATE)';

let serveur: FauxServeurImap;
let session: SessionImap | null = null;
const journal: string[] = [];
const compte = () => ({ host: '127.0.0.1', port: serveur.port, tls: false, user: 'essai@exemple.test', pass: 'sans-importance' });
// Délai d'inactivité LARGE (20 s) : une suite chargée ne doit pas faire tomber la connexion gardée entre deux passes de l'épreuve.
const fabriquer = (socketMs = 20_000) => () => connexionReleveDe(compte(), { connexionMs: 5000, accueilMs: 5000, socketMs });
const attendre = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });
/** Attend qu'une condition devienne vraie (au plus 2 s) : les fermetures de socket ne sont pas instantanées. */
async function jusqua(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !condition(); i++) await attendre(10);
  expect(condition()).toBe(true);
}

/** Ce que fait une capture : ouvrir, EXAMINE, chercher — et refermer la boîte quoi qu'il arrive. */
async function lire(client: ClientDossier, dossier = DOSSIER): Promise<number[]> {
  try {
    await client.ouvrir();
    await client.ouvrirBoite(dossier);
    return await client.chercher({ depuis: new Date('2026-12-04T00:00:00Z') });
  } finally {
    await client.fermer();
  }
}
/** Une passe de la relève continue, comme `relever` : en erreur, elle ne garde pas sa connexion. */
async function passe(s: SessionImap, dossier = DOSSIER): Promise<string> {
  try {
    return `ok ${(await lire((await s.client())!, dossier)).length}`;
  } catch (e) {
    await s.abandonner();
    return motifErreurImap(e);
  }
}

beforeEach(async () => { serveur = await demarrerFauxServeurImap(); journal.length = 0; });
afterEach(async () => { await session?.fermer(); session = null; await serveur.arreter(); });

describe('le blocage, sur le fil : une session par passe (avant) contre une connexion gardée (après)', () => {
  it('AVANT — chaque passe ouvre et ferme sa session : 5 passes, 5 ouvertures de session, une dizaine de commandes à chaque fois', async () => {
    for (let i = 0; i < 5; i++) expect(await lire((await fabriquer()()).client)).toEqual([1, 2, 3]);
    expect(serveur.compteurs().sessionsDemandees).toBe(5);
    const premiere = serveur.commandes()[0];
    expect(premiere.filter((c) => c === 'AUTHENTICATE')).toHaveLength(1);
    expect(premiere.slice(-3)).toEqual(['EXAMINE', 'UID SEARCH', 'LOGOUT']);
    expect(premiere.length).toBeGreaterThanOrEqual(8); // CAPABILITY, ID, AUTHENTICATE, …, LIST, EXAMINE, UID SEARCH, LOGOUT
  });

  it('APRÈS — la connexion gardée : 5 passes, UNE ouverture de session ; ensuite chaque passe ne coûte que EXAMINE + UID SEARCH', async () => {
    session = ouvrirSessionImap(fabriquer(), (l) => journal.push(l));
    for (let i = 0; i < 5; i++) expect(await passe(session)).toBe('ok 3');
    expect(serveur.compteurs()).toMatchObject({ connexions: 1, sessionsDemandees: 1, sessionsAcceptees: 1 });
    const commandes = serveur.commandes()[0];
    expect(commandes.filter((c) => c === 'AUTHENTICATE')).toHaveLength(1);
    expect(commandes.filter((c) => c === 'LOGOUT')).toHaveLength(0);
    expect(commandes.slice(-8)).toEqual(['EXAMINE', 'UID SEARCH', 'EXAMINE', 'UID SEARCH', 'EXAMINE', 'UID SEARCH', 'EXAMINE', 'UID SEARCH']);
    expect(journal).toEqual(['connexion IMAP ouverte (n° 1 depuis le démarrage — démarrage)']);
  });

  it('le spam et la corbeille sur la même connexion : aucune ouverture de session de plus, et la boîte de gestion se relit ensuite', async () => {
    session = ouvrirSessionImap(fabriquer());
    expect(await passe(session)).toBe('ok 3');
    expect(await passe(session, '[Gmail]/Spam')).toBe('ok 3');
    expect(await passe(session, '[Gmail]/Corbeille')).toBe('ok 3');
    expect(await passe(session)).toBe('ok 3');
    expect(serveur.compteurs().sessionsDemandees).toBe(1);
  });

  it('un message arrivé entre deux passes est vu par la passe suivante, sur la connexion gardée', async () => {
    session = ouvrirSessionImap(fabriquer());
    expect(await passe(session)).toBe('ok 3');
    serveur.annoncerMessage();
    expect(await passe(session)).toBe('ok 4');
    expect(serveur.compteurs().sessionsDemandees).toBe(1);
  });
});

describe('ce que fait Gmail, et ce que devient la passe', () => {
  it('🔴 il REFUSE l’ouverture de session : la passe échoue avec la raison relevée sur svav-prod, à la lettre ; aucun socket ne reste ouvert', async () => {
    session = ouvrirSessionImap(fabriquer(), (l) => journal.push(l));
    serveur.refuserLesSessions(true);
    expect(await passe(session)).toBe(MOTIF_GMAIL);
    expect(await passe(session)).toBe(MOTIF_GMAIL);
    expect(serveur.compteurs()).toMatchObject({ sessionsDemandees: 2, sessionsRefusees: 2, sessionsAcceptees: 0 });
    await jusqua(() => serveur.connexionsOuvertes() === 0);
    expect(journal).toEqual([]); // aucune session ouverte : la ligne « échec N » de la boucle dit le refus
    serveur.refuserLesSessions(false);
    expect(await passe(session)).toBe('ok 3');
  });

  it('🔴 la connexion DÉJÀ ouverte continue de servir pendant que Gmail refuse les nouvelles sessions', async () => {
    session = ouvrirSessionImap(fabriquer());
    expect(await passe(session)).toBe('ok 3');
    serveur.refuserLesSessions(true);
    for (let i = 0; i < 10; i++) expect(await passe(session)).toBe('ok 3');
    expect(serveur.compteurs()).toMatchObject({ sessionsDemandees: 1, sessionsRefusees: 0 });
  });

  it('il FERME la connexion pendant l’attente : imapflow le sait, une session neuve est ouverte et la passe réussit', async () => {
    session = ouvrirSessionImap(fabriquer(), (l) => journal.push(l));
    expect(await passe(session)).toBe('ok 3');
    serveur.fermerLesConnexions();
    await jusqua(() => serveur.connexionsOuvertes() === 0);
    await attendre(30); // le temps qu'imapflow voie la fermeture
    expect(await passe(session)).toBe('ok 3');
    expect(serveur.compteurs().sessionsDemandees).toBe(2);
    expect(journal[1]).toBe('connexion IMAP ouverte (n° 2 depuis le démarrage — la précédente est tombée pendant l’attente)');
  });

  it('le lien se FIGE (plus aucune réponse) : la passe attend le délai d’inactivité, puis repart sur une connexion neuve — elle réussit', async () => {
    session = ouvrirSessionImap(fabriquer(2000), (l) => journal.push(l)); // 2 s d'inactivité (90 s en service)
    expect(await passe(session)).toBe('ok 3');
    serveur.seTaire();
    const debut = Date.now();
    expect(await passe(session)).toBe('ok 3');
    expect(Date.now() - debut).toBeGreaterThanOrEqual(1000);
    expect(serveur.compteurs().sessionsDemandees).toBe(2);
    expect(journal[1]).toBe('connexion IMAP ouverte (n° 2 depuis le démarrage — la précédente ne répondait plus à la reprise)');
  }, 20_000);

  it('à l’arrêt, la connexion gardée est rendue proprement (LOGOUT) et plus rien n’est ouvert', async () => {
    session = ouvrirSessionImap(fabriquer());
    expect(await passe(session)).toBe('ok 3');
    await session.fermer();
    expect(serveur.commandes()[0].at(-1)).toBe('LOGOUT');
    await jusqua(() => serveur.connexionsOuvertes() === 0);
  });
});
