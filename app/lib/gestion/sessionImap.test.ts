import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ErreurConnexion, motifErreurImap, type ClientDossier } from './clientSurveille';
import { boucleContinue, REGLAGES_CONTINU_DEFAUT, type IssuePasse } from './releveContinue';
import { executerReleveGestion, type DepsReleveGestion } from './releve';
import { annexesDues, compteurApres, type CompteurAnnexes } from './rythmeDossiersAnnexes';
import { CONFIG_GESTION_DEFAUT } from './config';
import type { RapportCapture } from './capture';
import { ouvrirSessionImap, type ConnexionReleve, type SessionImap } from './sessionImap';

/**
 * ══ 🔴🔴 (Arno, 07/12/2026) LA RELÈVE GARDE UNE CONNEXION IMAP — alertes « Relève Gestion : aucune passe réussie depuis N min » ══════════
 *
 * MESURÉ sur svav-prod (lecture seule, `.captures/diagnostic-releve-2026-12-07/`) : à chaque trou, Gmail refuse l'OUVERTURE DE SESSION de
 * la relève — « NO [ALERT] Account exceeded command or bandwidth limits. (Failure) », 204 échecs sur 205 — et l'attente croissante
 * (30 s … 15 min) étire le refus en trous de 17, 32, 47 ou 62 min. La relève ouvrait une session NEUVE à chaque passe (une par minute).
 *
 * Ici, UNE FAUSSE BOÎTE (aucun réseau) qui compte les ouvertures de session et sait les refuser comme Gmail ; on éprouve :
 *   ① le blocage tel qu'il a été mesuré (une session par passe → refus → trous), et sa disparition avec la connexion gardée ;
 *   ② la connexion gardée ne coûte AUCUNE passe quand elle tombe pendant l'attente ;
 *   ③ une connexion douteuse n'est jamais reprise, et rien ne reste ouvert derrière un refus ou un arrêt.
 */

/** Le refus de Gmail tel qu'imapflow le rend (vérifié avec la vraie bibliothèque : `sessionImapReelle.test.ts`). */
const refusGmail = (): Error => Object.assign(new Error('Command failed'), {
  responseStatus: 'NO', responseText: 'Account exceeded command or bandwidth limits. (Failure)', serverResponseCode: 'ALERT',
  executedCommand: '3 AUTHENTICATE PLAIN',
});
const MOTIF_GMAIL = 'Command failed (réponse du serveur : NO Account exceeded command or bandwidth limits. (Failure) ; code ALERT ; commande AUTHENTICATE)';

/** Une fausse boîte : elle compte, et on lui dit quoi faire de chaque connexion. */
function fausseBoite() {
  const b = {
    sessionsDemandees: 0, sessionsOuvertes: 0, sessionsRefusees: 0, logouts: 0, coupes: 0, commandes: [] as string[],
    connexions: [] as { ouverte: boolean; fermee: boolean; erreur: boolean; morteSansLeDire: boolean; logoutMuet: boolean; dossier: string | null }[],
    /** Vrai : la prochaine ouverture de session est refusée, comme Gmail. */
    refuser: (() => false) as () => boolean,
    compte: true,
    fabriquer: async (): Promise<ConnexionReleve | null> => {
      if (!b.compte) return null;
      const c = { ouverte: false, fermee: false, erreur: false, morteSansLeDire: false, logoutMuet: false, dossier: null as string | null };
      b.connexions.push(c);
      const vivante = (quoi: string): void => {
        if (c.morteSansLeDire || c.fermee || !c.ouverte) { c.erreur = true; throw new ErreurConnexion(`connexion à la boîte perdue pendant ${quoi} : Socket timeout`); }
      };
      const client: ClientDossier = {
        ouvrir: async () => {
          b.sessionsDemandees += 1;
          if (b.refuser()) { b.sessionsRefusees += 1; throw refusGmail(); }
          b.sessionsOuvertes += 1; c.ouverte = true;
        },
        ouvrirBoite: async (chemin) => {
          vivante(`l'ouverture du dossier « ${chemin} »`);
          if (chemin === 'introuvable') throw Object.assign(new Error('Command failed'), { responseStatus: 'NO', responseText: '[NONEXISTENT] Unknown Mailbox', executedCommand: '9 EXAMINE introuvable' });
          c.dossier = chemin; b.commandes.push(`EXAMINE ${chemin}`);
        },
        chercher: async () => { vivante('la recherche des messages'); b.commandes.push('UID SEARCH'); return [1, 2, 3]; },
        telechargerMessage: async () => { throw new Error('non utilisé'); },
        uidValidite: () => (c.dossier === null ? null : '7'),
        fermer: async () => { b.logouts += 1; if (c.logoutMuet) await new Promise<void>(() => undefined); c.fermee = true; },
      };
      return { client, saine: () => c.ouverte && !c.fermee && !c.erreur, couper: () => { b.coupes += 1; c.fermee = true; } };
    },
  };
  return b;
}

/** Ce que fait une capture de la connexion : ouvrir, EXAMINE, chercher — et « refermer la boîte » quoi qu'il arrive (son `finally`). */
async function lireDossier(client: ClientDossier, chemin = '_GESTION BOITE MAIL'): Promise<number[]> {
  try {
    await client.ouvrir();
    await client.ouvrirBoite(chemin);
    return await client.chercher({ depuis: new Date('2026-12-04T00:00:00Z') });
  } finally {
    await client.fermer();
  }
}
/** Une passe complète, comme `relever` : une passe en erreur ne garde pas sa connexion. */
async function passe(session: SessionImap, chemins = ['_GESTION BOITE MAIL']): Promise<'ok' | 'inactif' | string> {
  const client = await session.client();
  if (client === null) return 'inactif';
  try {
    for (const c of chemins) await lireDossier(client, c);
    return 'ok';
  } catch (e) {
    await session.abandonner();
    return motifErreurImap(e);
  }
}

describe('🔴 la connexion est GARDÉE : une ouverture de session, pas une par passe', () => {
  it('60 passes (une heure) : UNE ouverture de session — 60 quand chaque passe ouvre la sienne, comme avant', async () => {
    const boite = fausseBoite();
    const session = ouvrirSessionImap(boite.fabriquer);
    for (let i = 0; i < 60; i++) expect(await passe(session)).toBe('ok');
    expect(boite.sessionsDemandees).toBe(1);
    expect(boite.logouts).toBe(0); // rendue à la session entre deux passes, jamais fermée
    expect(session.compteurs()).toEqual({ connexions: 1, dossiersSurLaConnexion: 60 });

    const avant = fausseBoite(); // l'ancien câblage : une connexion neuve par passe, ouverte puis fermée
    for (let i = 0; i < 60; i++) await lireDossier((await avant.fabriquer())!.client);
    expect(avant.sessionsDemandees).toBe(60);
  });

  it('chaque passe relit bien la boîte : EXAMINE puis recherche, à chaque fois (rien n’est sauté parce que la connexion est gardée)', async () => {
    const boite = fausseBoite();
    const session = ouvrirSessionImap(boite.fabriquer);
    await passe(session); await passe(session); await passe(session);
    expect(boite.commandes).toEqual(['EXAMINE _GESTION BOITE MAIL', 'UID SEARCH', 'EXAMINE _GESTION BOITE MAIL', 'UID SEARCH', 'EXAMINE _GESTION BOITE MAIL', 'UID SEARCH']);
  });

  it('le spam et la corbeille passent par la MÊME connexion (3 dossiers, aucune ouverture de session de plus), et l’UIDVALIDITY suit le dossier ouvert', async () => {
    const boite = fausseBoite();
    const session = ouvrirSessionImap(boite.fabriquer);
    expect(await passe(session, ['_GESTION BOITE MAIL', '[Gmail]/Spam', '[Gmail]/Corbeille'])).toBe('ok');
    expect(await passe(session)).toBe('ok');
    expect(boite.sessionsDemandees).toBe(1);
    expect(boite.connexions[0].dossier).toBe('_GESTION BOITE MAIL');
    expect((await session.client())!.uidValidite?.()).toBe('7');
  });

  it('une ligne au journal par ouverture de session — aucune par passe', async () => {
    const boite = fausseBoite();
    const lignes: string[] = [];
    const session = ouvrirSessionImap(boite.fabriquer, (l) => lignes.push(l));
    for (let i = 0; i < 25; i++) await passe(session);
    expect(lignes).toEqual(['connexion IMAP ouverte (n° 1 depuis le démarrage — démarrage)']);
  });

  it('🔴🔴 (Arno, 15/12/2026) le rythme de nuit : « reposer » ferme la connexion entre deux relèves ; la suivante en rouvre une, et le journal dit pourquoi', async () => {
    const boite = fausseBoite();
    const lignes: string[] = [];
    const session = ouvrirSessionImap(boite.fabriquer, (l) => lignes.push(l));
    await passe(session);
    await session.reposer?.();
    expect(session.compteurs().connexions).toBe(1);
    await passe(session);
    expect(lignes).toEqual(['connexion IMAP ouverte (n° 1 depuis le démarrage — démarrage)',
      'connexion IMAP ouverte (n° 2 depuis le démarrage — rythme de nuit : fermée entre deux relèves)']);
  });
});

describe('🔴 la connexion tombe PENDANT L’ATTENTE : aucune passe perdue', () => {
  it('fermée par le serveur, et elle le sait : remplacée avant la passe, qui réussit', async () => {
    const boite = fausseBoite();
    const lignes: string[] = [];
    const session = ouvrirSessionImap(boite.fabriquer, (l) => lignes.push(l));
    expect(await passe(session)).toBe('ok');
    boite.connexions[0].fermee = true; // le serveur a clos la session pendant l'attente (imapflow : `usable` passe à faux)
    expect(await passe(session)).toBe('ok');
    expect(boite.sessionsDemandees).toBe(2);
    expect(lignes[1]).toBe('connexion IMAP ouverte (n° 2 depuis le démarrage — la précédente est tombée pendant l’attente)');
  });

  it('morte SANS le savoir (lien figé) : le premier EXAMINE échoue, une connexion neuve est ouverte et la passe réussit — une seule relance', async () => {
    const boite = fausseBoite();
    const lignes: string[] = [];
    const session = ouvrirSessionImap(boite.fabriquer, (l) => lignes.push(l));
    expect(await passe(session)).toBe('ok');
    boite.connexions[0].morteSansLeDire = true;
    expect(await passe(session)).toBe('ok');
    expect(boite.sessionsDemandees).toBe(2);
    expect(boite.logouts).toBe(1); // l'ancienne a bien été fermée (LOGOUT tenté, socket coupé)
    expect(boite.coupes).toBe(1);
    expect(lignes[1]).toBe('connexion IMAP ouverte (n° 2 depuis le démarrage — la précédente ne répondait plus à la reprise)');
  });

  it('…et si Gmail refuse alors la nouvelle session : la passe échoue avec SA raison, mot pour mot celle du serveur', async () => {
    const boite = fausseBoite();
    const session = ouvrirSessionImap(boite.fabriquer);
    expect(await passe(session)).toBe('ok');
    boite.connexions[0].morteSansLeDire = true;
    boite.refuser = () => true;
    expect(await passe(session)).toBe(MOTIF_GMAIL);
    expect(boite.sessionsDemandees).toBe(2); // une seule tentative de reconnexion par passe : on ne martèle pas
  });

  it('un refus du serveur sur une connexion SAINE (dossier introuvable) est rendu tel quel : aucune session de plus', async () => {
    const boite = fausseBoite();
    const session = ouvrirSessionImap(boite.fabriquer);
    expect(await passe(session)).toBe('ok');
    const client = (await session.client())!;
    await client.ouvrir();
    await expect(client.ouvrirBoite('introuvable')).rejects.toThrow('Command failed');
    expect(boite.sessionsDemandees).toBe(1);
  });
});

describe('🔴 une connexion douteuse n’est JAMAIS reprise, et rien ne reste ouvert', () => {
  it('une coupure PENDANT la passe : la connexion est fermée à la fin de la capture, la passe suivante en ouvre une neuve', async () => {
    const boite = fausseBoite();
    const session = ouvrirSessionImap(boite.fabriquer);
    const client = (await session.client())!;
    await client.ouvrir();
    await client.ouvrirBoite('_GESTION BOITE MAIL');
    boite.connexions[0].morteSansLeDire = true;
    await expect(client.chercher({ depuis: new Date() })).rejects.toBeInstanceOf(ErreurConnexion);
    await client.fermer(); // le `finally` de la capture
    expect(boite.logouts).toBe(1);
    expect(await passe(session)).toBe('ok');
    expect(boite.sessionsDemandees).toBe(2);
  });

  it('une passe en erreur (`abandonner`) ne garde pas sa connexion, même saine', async () => {
    const boite = fausseBoite();
    const lignes: string[] = [];
    const session = ouvrirSessionImap(boite.fabriquer, (l) => lignes.push(l));
    expect(await passe(session)).toBe('ok');
    await session.abandonner();
    expect(boite.logouts).toBe(1);
    expect(await passe(session)).toBe('ok');
    expect(lignes[1]).toBe('connexion IMAP ouverte (n° 2 depuis le démarrage — la passe précédente a échoué)');
  });

  it('ouverture REFUSÉE par Gmail : la raison complète, aucune connexion gardée, aucun socket orphelin ; la tentative suivante réessaie', async () => {
    const boite = fausseBoite();
    boite.refuser = () => true;
    const session = ouvrirSessionImap(boite.fabriquer);
    expect(await passe(session)).toBe(MOTIF_GMAIL);
    expect(await passe(session)).toBe(MOTIF_GMAIL);
    expect(boite.sessionsDemandees).toBe(2);
    expect(boite.coupes).toBe(2); // chaque connexion refusée a été coupée
    expect(session.compteurs().connexions).toBe(0);
    boite.refuser = () => false;
    expect(await passe(session)).toBe('ok');
    expect(session.compteurs().connexions).toBe(1);
  });

  it('avant toute ouverture, lire échoue proprement (une promesse rejetée, pas une exception lancée)', async () => {
    const session = ouvrirSessionImap(fausseBoite().fabriquer);
    const client = (await session.client())!;
    await expect(client.chercher({ depuis: new Date() })).rejects.toBeInstanceOf(ErreurConnexion);
    await expect(client.ouvrirBoite('x')).rejects.toBeInstanceOf(ErreurConnexion);
  });

  it('aucun compte IMAP : `client()` rend `null`, rien n’est ouvert (comme avant)', async () => {
    const boite = fausseBoite();
    boite.compte = false;
    const session = ouvrirSessionImap(boite.fabriquer);
    expect(await session.client()).toBeNull();
    expect(await passe(session)).toBe('inactif');
    expect(boite.sessionsDemandees).toBe(0);
  });

  it('une passe qui n’ouvre rien (verrou occupé) ne fabrique pas une connexion de plus à chaque tour', async () => {
    const boite = fausseBoite();
    const session = ouvrirSessionImap(boite.fabriquer);
    await session.client(); await session.client(); await session.client(); // trois tours « occupé » : le client est demandé, jamais ouvert
    expect(boite.connexions).toHaveLength(1);
    expect(await passe(session)).toBe('ok');
    expect(boite.connexions).toHaveLength(1);
  });

  it('l’arrêt du service ferme la connexion (LOGOUT), une seule fois ; fermer deux fois ne fait rien de plus', async () => {
    const boite = fausseBoite();
    const session = ouvrirSessionImap(boite.fabriquer);
    await passe(session);
    await session.fermer();
    await session.fermer();
    expect(boite.logouts).toBe(1);
    expect(boite.connexions[0].fermee).toBe(true);
  });

  it('un LOGOUT qui ne répond jamais ne retient pas l’arrêt : le socket est coupé au bout du délai', async () => {
    const boite = fausseBoite();
    const session = ouvrirSessionImap(boite.fabriquer, undefined, 30);
    await passe(session);
    boite.connexions[0].logoutMuet = true;
    const debut = Date.now();
    await session.fermer();
    expect(Date.now() - debut).toBeLessThan(2000);
    expect(boite.coupes).toBe(1);
  });
});

/**
 * ══ LA NUIT REJOUÉE — la boucle continue, la passe (`executerReleveGestion`) et l'attente croissante sont les VRAIES ; seule la boîte est fausse.
 *
 * LE MODÈLE DE LA BOÎTE, dit comme tel : Gmail ne publie pas ses seuils. On sait ce qu'il a fait (relevé du 04/12 : une quinzaine de passes
 * à trois sessions, puis des ouvertures refusées plus d'une demi-heure) ; la fausse boîte fait la même chose — au-delà de `MAX` ouvertures
 * de session par heure glissante, elle refuse les suivantes pendant `VERROU` minutes. Ce que l'épreuve prouve ne dépend pas de ces deux
 * chiffres : une relève qui ouvre une session par passe finit par dépasser n'importe quel budget d'ouvertures ; celle qui garde sa
 * connexion n'en consomme qu'une.
 */
describe('🔴🔴 la nuit rejouée : le blocage mesuré sur svav-prod, puis sa disparition', () => {
  const MAX = 45;      // ouvertures de session tolérées par heure glissante (modèle)
  const VERROU = 35;   // minutes de refus une fois le budget dépassé (modèle)
  const rapport = (n: number): RapportCapture => ({
    mode: 'applique', dossier: '_GESTION BOITE MAIL', depuis: null, uidsServeur: n, plafondAtteint: false, vus: 0, dejaConnus: 0, captures: 0, recus: 0,
    envoyes: 0, exclus: 0, filsCrees: 0, filsFusionnes: 0, piecesDeposees: 0, piecesNonDeposees: 0, echecsLecture: 0, parRegle: {}, dejaVusEcartes: n,
    resteInconnus: 0, reconnexions: 0, dureeTotaleMs: 0, dureeMedianeMs: 0, dureeMaxMs: 0, octetsLus: 0, lesPlusLents: [],
  });

  /** Joue `heures` de relève continue (horloge simulée, une passe = 12 s). `garder` : la connexion gardée, ou une session par passe. */
  /** 🔴 (16/12/2026) l'attente après échec d'ALORS (30 s … 15 min) : la reconstitution du 07/12 la garde ; le jour vaut désormais 1, 2, 4 puis 5 min au plus. */
  const REGLAGES_DU_07_12 = { backoffBaseS: 30, backoffMaxS: 900, attenteVerrouS: 10 };
  async function nuit(garder: boolean, heures: number, reglages: typeof REGLAGES_CONTINU_DEFAUT = REGLAGES_CONTINU_DEFAUT) {
    let maintenant = Date.parse('2026-12-07T00:00:00+01:00');
    const fin = maintenant + heures * 3_600_000;
    const boite = fausseBoite();
    const ouvertures: number[] = [];
    let verrouJusqua = 0;
    boite.refuser = () => {
      if (maintenant < verrouJusqua) return true;
      const recentes = ouvertures.filter((t) => t > maintenant - 3_600_000).length;
      if (recentes >= MAX) { verrouJusqua = maintenant + VERROU * 60_000; return true; }
      ouvertures.push(maintenant);
      return false;
    };
    const session = garder ? ouvrirSessionImap(boite.fabriquer) : undefined;
    const journal: string[] = [];
    const reussies: number[] = [];
    let compteur: CompteurAnnexes = null;
    let runs = 0;

    const relever = async (): Promise<IssuePasse> => {
      const avecAnnexes = annexesDues(compteur);
      let courant: ClientDossier | null = null;
      const fabriquer = async (): Promise<ClientDossier | null> => (session ? session.client() : ((await boite.fabriquer())?.client ?? null));
      const deps: DepsReleveGestion = {
        maintenant: () => new Date(maintenant),
        config: async () => CONFIG_GESTION_DEFAUT,
        creerClient: async () => { courant = await fabriquer(); return courant; },
        acquerirVerrou: async () => true,
        libererVerrou: async () => undefined,
        insererRun: async () => { runs += 1; return runs; },
        finaliserRun: async () => undefined,
        // comme `releveReelle` : la boîte de gestion, puis — une passe réussie sur dix — le spam et la corbeille, chacun avec SON client
        capturer: async () => {
          const uids = await lireDossier(courant!);
          if (avecAnnexes) for (const d of ['[Gmail]/Spam', '[Gmail]/Corbeille']) { courant = await fabriquer(); await lireDossier(courant!, d); }
          maintenant += 12_000;
          return rapport(uids.length);
        },
      };
      const issue = await executerReleveGestion(deps, true);
      if (issue.resultat === 'erreur') await session?.abandonner(); // la règle de `relever`
      compteur = compteurApres(compteur, issue.resultat, avecAnnexes);
      if (issue.resultat === 'ok') reussies.push(maintenant);
      return { resultat: issue.resultat, captures: issue.rapport?.captures ?? null, ...(issue.resultat === 'erreur' ? { raison: issue.raison } : {}) };
    };

    await boucleContinue({
      relever, intervalle: async () => 60, attendre: async (s) => { maintenant += s * 1000; }, journal: (l) => journal.push(l),
      continuer: () => maintenant < fin, maintenant: () => new Date(maintenant),
    }, reglages);

    const trous = reussies.slice(1).map((t, i) => (t - reussies[i]) / 60_000).filter((min) => min > 10);
    return { boite, journal, reussies, trous, echecs: journal.filter((l) => l.includes('échec ')) };
  }

  it('AVANT (une session par passe, l’attente d’alors) : Gmail refuse, l’attente croissante étire le refus — des trous de plus de 20 min, comme sur svav-prod', async () => {
    const n = await nuit(false, 8, REGLAGES_DU_07_12);
    expect(n.boite.sessionsRefusees).toBeGreaterThan(20);
    expect(n.trous.length).toBeGreaterThanOrEqual(5);
    expect(Math.max(...n.trous)).toBeGreaterThan(20); // la surveillance alerte à 20 min sans passe réussie
    // la ligne du journal est celle relevée sur le serveur, à la lettre
    expect(n.echecs[0]).toMatch(new RegExp(`^\\[.*\\] échec 1 — nouvelle tentative dans 30 s — ${MOTIF_GMAIL.replace(/[()[\].]/g, '\\$&')}$`));
    // et les attentes sont bien 30 s, 60 s, 120 s, 240 s, 480 s, 900 s… : c'est l'escalier qui donne des trous de 17, 32, 47, 62 min
    expect(n.echecs.slice(0, 6).map((l) => /dans (\d+) s/.exec(l)![1])).toEqual(['30', '60', '120', '240', '480', '900']);
    expect(n.trous.every((min) => [17, 32, 47, 62].some((palier) => Math.abs(min - palier) < 1.5))).toBe(true);
  });

  /** 🔴🔴 Arno (16/12/2026) : « tentatives à 1, 2, 4 puis toutes les 5 min AU PLUS ; jamais 15, 30 ou 60 min » — même sans la connexion gardée, le refus n'est plus étiré. */
  it('AVEC LA RÈGLE DU JOUR (16/12), une session par passe : chaque attente ≤ 5 min, et aucun trou ne dépasse le verrou de Gmail de plus de 6 min', async () => {
    const n = await nuit(false, 8);
    expect(n.boite.sessionsRefusees).toBeGreaterThan(0);                  // Gmail refuse toujours dans ce modèle…
    expect(n.echecs.every((l) => Number(/dans (\d+) s/.exec(l)![1]) <= 300)).toBe(true); // …mais on réessaie au plus toutes les 5 min
    expect(Math.max(...n.trous)).toBeLessThan(VERROU + 6);                  // le trou, c'est le verrou de Gmail, plus une attente au plus
    expect(Math.max(...n.trous)).toBeLessThan(47);                          // plus jamais les paliers 47 et 62 min d'avant
  });

  it('APRÈS (la connexion gardée) : la même nuit, la même boîte — UNE ouverture de session, aucun refus, aucun trou', async () => {
    const n = await nuit(true, 8);
    expect(n.boite.sessionsDemandees).toBe(1);
    expect(n.boite.sessionsRefusees).toBe(0);
    expect(n.echecs).toEqual([]);
    expect(n.trous).toEqual([]);
    expect(n.reussies.length).toBeGreaterThan(380); // une passe toutes les 72 s pendant 8 h : le rythme n'a pas changé
    // le spam et la corbeille ont été relus une passe sur dix, sur la même connexion
    expect(n.boite.commandes.filter((c) => c === 'EXAMINE [Gmail]/Spam').length).toBeGreaterThan(35);
  });

  it('la connexion gardée survit à un refus de Gmail tant qu’elle tient : il ne frappe que les OUVERTURES de session', async () => {
    const boite = fausseBoite();
    const session = ouvrirSessionImap(boite.fabriquer);
    expect(await passe(session)).toBe('ok');
    boite.refuser = () => true; // la boîte dépasse sa limite (un autre logiciel la lit aussi) : toute nouvelle session serait refusée
    for (let i = 0; i < 30; i++) expect(await passe(session)).toBe('ok');
    expect(boite.sessionsRefusees).toBe(0);
  });
});

describe('le câblage : seule la relève CONTINUE garde sa connexion', () => {
  const reelle = readFileSync('app/lib/gestion/releveReelle.ts', 'utf8');
  const continu = readFileSync('app/scripts/relever-gestion-continu.ts', 'utf8');

  it('la relève continue ouvre UNE session et la passe à chaque tour ; elle la ferme en sortant, quoi qu’il arrive', () => {
    expect(continu).toContain('const session = ouvrirSessionReleve(');
    expect(continu).toContain('{ automatique: true, session, ...(avecAnnexes ? {} : { sansDossiersAnnexes: true }) }');
    expect(continu.replace(/\s+/g, ' ')).toMatch(/\} finally \{ \/\/[^\n]*? await session\.fermer\(\); \}/);
  });

  it('la passe prend la façade de la session quand il y en a une ; sinon une connexion neuve par passe, comme avant (bouton, CLI)', () => {
    expect(reelle).toContain('options.session !== undefined ? options.session.client() : ((await fabriquerConnexionReleve())?.client ?? null)');
    // (16/12/2026) une passe en erreur ne jette plus sa connexion si elle est saine (`abandonnerSiTombee`) ; une session d'avant garde la règle du 07/12
    expect(reelle.replace(/\s+/g, ' ')).toContain("if (issue.resultat === 'erreur') { if (options.session?.abandonnerSiTombee) await options.session.abandonnerSiTombee(); else await options.session?.abandonner(); }");
    expect(readFileSync('app/(admin)/api/admin/gestion/relever/route.ts', 'utf8')).not.toContain('session');
    expect(readFileSync('app/scripts/relever-gestion.ts', 'utf8')).not.toContain('ouvrirSessionReleve');
  });

  it('la connexion est jugée saine sur DEUX signes : aucune erreur notée ET un socket encore ouvert (une fermeture par le serveur n’émet pas « error »)', () => {
    expect(reelle).toContain('saine: () => etat.erreur === null && reel.estUtilisable()');
    expect(readFileSync('app/lib/email/imap.ts', 'utf8')).toMatch(/estUtilisable\(\): boolean \{\s*return client\.usable === true;\s*\}/);
  });
});

/**
 * ══ 🔴🔴 (Arno, 16/12/2026) IMAP PERSISTANT — après une passe en erreur, la connexion n'est fermée QUE si elle est tombée ══════════════════════════
 * Le 07/12, une passe en erreur jetait sa connexion quelle que soit la cause ; la tentative suivante rouvrait une session — la commande que Gmail refuse
 * quand la boîte est à sa limite. Ici : un refus du serveur sur une commande garde la connexion ; une connexion tombée est fermée, comme avant.
 */
describe('🔴🔴 (16/12/2026) IMAP persistant : une passe en erreur garde sa connexion si elle est saine', () => {
  it('🔴 un refus du serveur sur une commande (connexion saine) : la connexion est GARDÉE, dite au journal, et la passe suivante ne rouvre PAS de session', async () => {
    const boite = fausseBoite(); const journal: string[] = [];
    const session = ouvrirSessionImap(boite.fabriquer, (l) => journal.push(l));
    const client = (await session.client())!;
    await client.ouvrir(); await client.ouvrirBoite('_GESTION BOITE MAIL');
    await expect(client.ouvrirBoite('introuvable')).rejects.toThrow(); // un NO du serveur : la connexion, elle, va bien
    await client.fermer();
    expect(await session.abandonnerSiTombee!()).toBe('gardee');
    expect(journal.some((l) => l.includes('connexion IMAP gardée malgré l’échec de la passe'))).toBe(true);
    expect(await lireDossier((await session.client())!)).toEqual([1, 2, 3]);
    expect(boite.sessionsDemandees).toBe(1);                         // AUCUNE ouverture de session de plus
    expect(session.compteurs().connexions).toBe(1);
  });

  it('🔴 la connexion est TOMBÉE pendant la passe : fermée, et la passe suivante en ouvre une neuve (comme avant)', async () => {
    const boite = fausseBoite(); const session = ouvrirSessionImap(boite.fabriquer);
    const client = (await session.client())!;
    await client.ouvrir(); await client.ouvrirBoite('_GESTION BOITE MAIL');
    boite.connexions[0].morteSansLeDire = true;
    await expect(client.chercher({ depuis: new Date('2026-12-16T00:00:00Z') })).rejects.toThrow(ErreurConnexion);
    await client.fermer(); // la capture referme toujours la boîte : une connexion tombée est fermée là
    expect(['fermee', 'aucune']).toContain(await session.abandonnerSiTombee!());
    expect(await lireDossier((await session.client())!)).toEqual([1, 2, 3]);
    expect(boite.sessionsDemandees).toBe(2);
  });

  it('sans connexion ouverte (rien à garder ni à fermer) : « aucune » ; et `relever` préfère cette règle à l’abandon systématique du 07/12', async () => {
    const boite = fausseBoite(); const session = ouvrirSessionImap(boite.fabriquer);
    expect(await session.abandonnerSiTombee!()).toBe('aucune');
    const code = readFileSync('app/lib/gestion/releveReelle.ts', 'utf8').replace(/\s+/g, ' ');
    expect(code).toContain("if (options.session?.abandonnerSiTombee) await options.session.abandonnerSiTombee(); else await options.session?.abandonner();");
  });
});
