import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ATTENTES_REPRISE_S, attenteAvantReprise, creerCommandeReprise, envoyerAvecReprise, LIMITE_REPRISE_MS, PAS_REPRISE_S, reponseVientDuServeur,
} from './repriseEnvoi';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) « réessayer automatiquement côté écran (5 s, 15 s, 30 s, puis toutes les 30 s pendant 10 min) … La MÊME clé unique
 * est renvoyée à chaque tentative … Après 10 min sans succès : message clair » ══════════════════════════════════════════════════════════════════
 */
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** Laisse les promesses déjà prêtes se résoudre (sans avancer l'horloge). */
const souffler = async (n = 6) => { for (let i = 0; i < n; i++) await Promise.resolve(); };
const avancer = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); await souffler(); };

describe('attenteAvantReprise — 5 s, 15 s, 30 s, puis toutes les 30 s', () => {
  it('les paliers d’Arno, puis le pas sans changer', () => {
    expect(ATTENTES_REPRISE_S).toEqual([5, 15, 30]);
    expect(PAS_REPRISE_S).toBe(30);
    expect([1, 2, 3, 4, 5, 20].map(attenteAvantReprise)).toEqual([5, 15, 30, 30, 30, 30]);
    expect(attenteAvantReprise(0)).toBe(5);
    expect(attenteAvantReprise(Number.NaN)).toBe(5);
    expect(LIMITE_REPRISE_MS).toBe(10 * 60 * 1000);
  });
});

describe('reponseVientDuServeur — un refus de NOTRE route n’est pas une coupure', () => {
  it('tout statut hors 502/503/504 vient du serveur ; un 503 avec notre JSON aussi ; un 502/504 sans JSON, non', () => {
    expect(reponseVientDuServeur(200, { ok: true })).toBe(true);
    expect(reponseVientDuServeur(422, { erreur: 'Indiquez un objet.' })).toBe(true);
    expect(reponseVientDuServeur(500, {})).toBe(true);
    expect(reponseVientDuServeur(503, { erreur: 'mise en file impossible', code: 'base' })).toBe(true);
    expect(reponseVientDuServeur(503, { etat: 'erreur' })).toBe(true);
    expect(reponseVientDuServeur(502, {})).toBe(false);
    expect(reponseVientDuServeur(503, null)).toBe(false);
    expect(reponseVientDuServeur(504, '<html>Gateway Timeout</html>')).toBe(false);
  });
});

/** Une requête qui échoue `n` fois (serveur non atteint) puis répond. Le corps envoyé est compté : il doit être LE MÊME à chaque fois. */
function requeteQuiTombe(n: number, reponse: Record<string, unknown> = { ok: true }) {
  const corps = JSON.stringify({ cleIdempotence: 'cle-fixe-0001', objet: 'essai' });
  const envois: string[] = [];
  let restants = n;
  return {
    envois,
    requete: async () => {
      envois.push(corps);
      if (restants > 0) { restants -= 1; throw new TypeError('Failed to fetch'); }
      return reponse;
    },
  };
}

describe('envoyerAvecReprise — reprend tant que le serveur n’est pas atteint, avec la même requête', () => {
  it('🔴🔴 trois coupures puis une réponse : 4 tentatives, attentes 5 s, 15 s, 30 s, et le MÊME corps (même clé) à chaque fois', async () => {
    const r = requeteQuiTombe(3);
    const attentes: number[] = [];
    const commande = creerCommandeReprise();
    const p = envoyerAvecReprise({ requete: r.requete, attendre: commande.attendre, maintenant: Date.now, surAttente: (e) => attentes.push(e.prochaineDansS) });
    await souffler();
    expect(r.envois).toHaveLength(1);
    await avancer(4_999); expect(r.envois).toHaveLength(1);
    await avancer(1); expect(r.envois).toHaveLength(2);
    await avancer(15_000); expect(r.envois).toHaveLength(3);
    await avancer(30_000); expect(r.envois).toHaveLength(4);
    const issue = await p;
    expect(issue).toEqual({ issue: 'reponse', reponse: { ok: true }, essais: 4 });
    expect(attentes).toEqual([5, 15, 30]);
    expect(new Set(r.envois).size).toBe(1); // une seule clé, un seul corps : jamais deux mails
  });

  it('une réponse du premier coup : aucune attente, aucun compte rendu d’attente', async () => {
    const r = requeteQuiTombe(0, { ok: false, erreur: 'Indiquez un objet.' });
    const surAttente = vi.fn();
    const commande = creerCommandeReprise();
    const issue = await envoyerAvecReprise({ requete: r.requete, attendre: commande.attendre, maintenant: Date.now, surAttente });
    expect(issue).toEqual({ issue: 'reponse', reponse: { ok: false, erreur: 'Indiquez un objet.' }, essais: 1 });
    expect(surAttente).not.toHaveBeenCalled();
  });

  it('🔴 « Réessayer maintenant » raccourcit l’attente : la tentative part tout de suite', async () => {
    const r = requeteQuiTombe(2);
    const commande = creerCommandeReprise();
    const p = envoyerAvecReprise({ requete: r.requete, attendre: commande.attendre, maintenant: Date.now, surAttente: () => undefined });
    await souffler();
    expect(r.envois).toHaveLength(1);
    await avancer(1_000);
    commande.reessayer();
    await souffler();
    expect(r.envois).toHaveLength(2);
    // la 2e a échoué : l'attente suivante (15 s) court normalement
    await avancer(14_999); expect(r.envois).toHaveLength(2);
    await avancer(1); expect(r.envois).toHaveLength(3);
    expect((await p).issue).toBe('reponse');
  });

  it('« Garder en brouillon » arrête la reprise, et dit pourquoi', async () => {
    const r = requeteQuiTombe(99);
    const commande = creerCommandeReprise();
    const p = envoyerAvecReprise({ requete: r.requete, attendre: commande.attendre, maintenant: Date.now, surAttente: () => undefined });
    await souffler();
    commande.arreter('garder');
    expect(await p).toEqual({ issue: 'arret', motif: 'garder', essais: 1 });
    await avancer(60_000);
    expect(r.envois).toHaveLength(1); // plus rien ne repart
  });

  it('⚠️ un arrêt demandé PENDANT la tentative en vol est retenu pour l’attente suivante (fermeture de la fenêtre)', async () => {
    let liberer: (() => void) | null = null;
    const requete = () => new Promise<never>((_, rej) => { liberer = () => rej(new TypeError('Failed to fetch')); });
    const commande = creerCommandeReprise();
    const p = envoyerAvecReprise({ requete, attendre: commande.attendre, maintenant: Date.now, surAttente: () => undefined });
    await souffler();
    commande.arreter('fermeture'); // la fenêtre se ferme pendant que la requête est en vol
    liberer!();
    expect(await p).toEqual({ issue: 'arret', motif: 'fermeture', essais: 1 });
  });

  it('🔴🔴 au bout de 10 minutes sans succès : « limite », et la dernière attente est raccourcie pour tomber juste', async () => {
    const r = requeteQuiTombe(999);
    const attentes: number[] = [];
    const commande = creerCommandeReprise();
    const debut = Date.now();
    const p = envoyerAvecReprise({ requete: r.requete, attendre: commande.attendre, maintenant: Date.now, surAttente: (e) => attentes.push(e.prochaineDansS) });
    await souffler();
    await avancer(LIMITE_REPRISE_MS + 1_000);
    const issue = await p;
    expect(issue.issue).toBe('limite');
    if (issue.issue !== 'limite') return;
    // 0, 5, 20, 50, 80, 110, …, 560, 590, puis 600 : 23 tentatives en 10 minutes, la dernière attente ramenée à 10 s
    expect(issue.essais).toBe(23);
    expect(issue.depuisMs).toBe(LIMITE_REPRISE_MS);
    expect(Date.now() - debut).toBeGreaterThanOrEqual(LIMITE_REPRISE_MS);
    expect(attentes.slice(0, 4)).toEqual([5, 15, 30, 30]);
    expect(attentes[attentes.length - 1]).toBe(10);
    expect(r.envois).toHaveLength(23);
    expect(new Set(r.envois).size).toBe(1);
  });

  it('une limite plus courte (injectée) est respectée', async () => {
    const r = requeteQuiTombe(999);
    const commande = creerCommandeReprise();
    const p = envoyerAvecReprise({ requete: r.requete, attendre: commande.attendre, maintenant: Date.now, surAttente: () => undefined, limiteMs: 12_000 });
    await souffler();
    await avancer(13_000);
    const issue = await p;
    expect(issue.issue).toBe('limite');
    expect(r.envois).toHaveLength(3); // 0 s, 5 s, 12 s (attente 15 s ramenée à 7 s)
  });
});
