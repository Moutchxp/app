import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demarrerFauxServeurImap, type FauxServeurImap, REFUS_GMAIL } from '../gestion/fauxServeurImap.fixture';
import { creerClientApprofondi, creerClientBoite, creerClientEnvoyes, creerPasseImap, type PasseImap } from './imap';
import { motifErreurImap } from '../gestion/clientSurveille';

/**
 * ══ 🔴🔴 UNE SEULE CONNEXION IMAP PAR PASSE DE VEILLE (Arno, 14/12/2026) — LA PREUVE SUR LA VRAIE BIBLIOTHÈQUE ═════════════════════════
 * La VRAIE imapflow, face au faux serveur IMAP local (127.0.0.1, aucune vraie boîte) qui compte les ouvertures de session et note les
 * commandes reçues, connexion par connexion. On rejoue une passe de veille — relève automatique, deux relèves approfondies, pré-cochage,
 * capture des envoyés — avec et sans `PasseImap` :
 *   · sans passe (comme avant) : CINQ connexions, cinq ouvertures de session ;
 *   · avec la passe : UNE connexion, UNE ouverture de session, et — vu du SERVEUR — exactement les mêmes commandes de lecture (EXAMINE,
 *     LIST, UID SEARCH, UID FETCH), dans le même ordre ; aucune connexion ne reste ouverte après la passe ;
 *   · Gmail refuse : une seule demande de session pour toute la passe, au lieu d'une par étape.
 */
const DEPUIS = new Date('2026-12-01T00:00:00Z');
// le travail d'une session (ouverture, authentification, fin) : tout le reste est LECTURE de la boîte
const SESSION = new Set(['CAPABILITY', 'ID', 'AUTHENTICATE', 'NAMESPACE', 'ENABLE', 'COMPRESS', 'LOGOUT', 'IDLE', 'DONE', 'NOOP']);
const lectures = (commandes: string[]): string[] => commandes.filter((c) => !SESSION.has(c));

let serveur: FauxServeurImap;
const compte = () => ({ host: '127.0.0.1', port: serveur.port, tls: false, user: 'essai@exemple.test', pass: 'sans-importance' });

async function passeDeVeille(passe?: PasseImap): Promise<void> {
  const boite = creerClientBoite(compte(), { passe });
  try { await boite.ouvrir(); await boite.chercher({ depuis: DEPUIS, from: 'mairie.fr' }); await boite.messageIds([1, 2]); } finally { await boite.fermer(); }
  for (let i = 0; i < 2; i += 1) {
    const a = passe === undefined ? creerClientApprofondi(compte(), () => undefined) : creerClientApprofondi(compte(), undefined, undefined, passe);
    try {
      await a.ouvrir();
      for (const b of await a.listerBoites()) { await a.ouvrirBoite(b); await a.chercher({ depuis: DEPUIS, from: 'mairie.fr' }); }
    } finally { await a.fermer(); }
  }
  const precochage = creerClientEnvoyes(compte(), { passe });
  try { await precochage.ouvrir(); expect(precochage.aBoiteEnvoyes()).toBe(true); await precochage.lireEntetesReponses(['<m@mairie.fr>'], DEPUIS); } finally { await precochage.fermer(); }
  const capture = creerClientEnvoyes(compte(), { passe });
  try { await capture.ouvrir(); await capture.lireSortantsComplets(['<m@mairie.fr>'], DEPUIS); } finally { await capture.fermer(); }
}

beforeEach(async () => {
  serveur = await demarrerFauxServeurImap(3, { dossiers: [{ nom: 'INBOX' }, { nom: 'Sent', attributs: ['\\Sent'] }, { nom: '[Gmail]', attributs: ['\\Noselect'] }] });
});
afterEach(async () => { await serveur.arreter(); });

const attendreFermeture = async (): Promise<void> => { for (let i = 0; i < 50 && serveur.connexionsOuvertes() > 0; i += 1) await new Promise((r) => setTimeout(r, 10)); };

describe('vu du serveur : une passe de veille, UNE session au lieu de cinq — les mêmes lectures', () => {
  it('sans passe (comme avant) : cinq connexions, cinq sessions', async () => {
    await passeDeVeille();
    await attendreFermeture();
    expect(serveur.compteurs()).toMatchObject({ connexions: 5, sessionsDemandees: 5, sessionsAcceptees: 5, sessionsRefusees: 0 });
    expect(serveur.connexionsOuvertes()).toBe(0);
  });

  it('avec la passe : une connexion, une session, et exactement les mêmes commandes de lecture, dans le même ordre', async () => {
    await passeDeVeille();
    await attendreFermeture();
    const avant = serveur.commandes().flatMap(lectures);
    expect(avant).toContain('EXAMINE');
    expect(avant).toContain('UID SEARCH');

    await serveur.arreter();
    serveur = await demarrerFauxServeurImap(3, { dossiers: [{ nom: 'INBOX' }, { nom: 'Sent', attributs: ['\\Sent'] }, { nom: '[Gmail]', attributs: ['\\Noselect'] }] });
    const journal: string[] = [];
    const passe = creerPasseImap({ journal: (l) => journal.push(l) });
    await passeDeVeille(passe);
    expect(serveur.connexionsOuvertes()).toBe(1); // la connexion de la passe, encore ouverte entre les étapes
    await passe.fermer();
    await attendreFermeture();

    expect(serveur.compteurs()).toMatchObject({ connexions: 1, sessionsDemandees: 1, sessionsAcceptees: 1 });
    expect(serveur.connexionsOuvertes()).toBe(0);           // aucune connexion orpheline après la passe
    expect(serveur.commandes()).toHaveLength(1);
    expect(lectures(serveur.commandes()[0])).toEqual(avant); // ce que la veille LIT ne change pas
    expect(serveur.commandes()[0].filter((c) => c === 'LOGOUT')).toHaveLength(1);
    expect(serveur.commandes()[0]).not.toContain('SELECT'); // toujours EXAMINE : lecture seule
    expect(journal).toHaveLength(2);
  });

  it('Gmail refuse : UNE demande de session pour toute la passe (au lieu d’une par étape), et sa réponse exacte au journal', async () => {
    serveur.refuserLesSessions(true);
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const journal: string[] = [];
      const passe = creerPasseImap({ journal: (l) => journal.push(l), motif: motifErreurImap });
      const issues: string[] = [];
      for (const etape of [
        () => creerClientBoite(compte(), { passe }).ouvrir(),
        () => creerClientApprofondi(compte(), undefined, undefined, passe).ouvrir(),
        () => creerClientEnvoyes(compte(), { passe }).ouvrir(),
        () => creerClientEnvoyes(compte(), { passe }).ouvrir(),
      ]) issues.push(await etape().then(() => 'ok', () => 'échec'));
      await passe.fermer();
      await attendreFermeture();
      expect(issues).toEqual(['échec', 'échec', 'échec', 'échec']);
      expect(serveur.compteurs()).toMatchObject({ connexions: 1, sessionsDemandees: 1, sessionsRefusees: 1 });
      expect(journal).toHaveLength(1);
      expect(journal[0]).toContain('[veille] session IMAP non ouverte — aucune nouvelle tentative avant la passe suivante');
      expect(journal[0]).toContain(REFUS_GMAIL.replace('[ALERT] ', ''));
      expect(serveur.connexionsOuvertes()).toBe(0);
    } finally { erreurs.mockRestore(); }
  });
});
