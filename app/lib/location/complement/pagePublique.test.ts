import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { genererJeton, signerCsrf } from './jeton';
import { afficher, afficherArret, arreter, DUREE_MINIMALE_MS, envoyer, type DepsPage } from './pagePublique';
import type { LecturePublique } from './publicRepo';
import { MESSAGE_NEUTRE } from './rendu';

/**
 * 🔴🔴 Arno (05/12/2026) — « strictement impossible de donner accès à nos données à des personnes extérieures ». La page publique : neutre
 * pour toute cause, aucune donnée de la base hormis l'adresse et le nom prévus, liste blanche des champs, rejeu impossible, en-têtes stricts.
 */
const HOTE = 'recette.exemple.fr';
const LECTURE: LecturePublique = { adresse: '12 rue des Essais, 75011 Paris', prenom: 'Camille', nom: 'TESTEUR', civilite: 'Mme', champs: ['prenom', 'telephone', 'dpeClasse', 'copropriete'] };

function fausses(over: Partial<DepsPage> & { valide?: Set<string> } = {}) {
  const journal: string[] = [];
  const depots: { sorte: string; valeurs: Record<string, unknown>; commentaire: string | null }[] = [];
  let horloge = 1_800_000_000_000;
  const attentes: number[] = [];
  const valide = over.valide ?? new Set<string>();
  const deps: DepsPage = {
    lire: vi.fn(async (e: Buffer) => (valide.has(e.toString('hex')) ? LECTURE : null)),
    deposer: vi.fn(async (e: Buffer, sorte, valeurs, commentaire) => {
      if (!valide.has(e.toString('hex'))) return 'invalide' as const;
      valide.delete(e.toString('hex')); // le jeton se ferme au premier dépôt
      depots.push({ sorte, valeurs, commentaire });
      return 'ok' as const;
    }),
    journaliser: vi.fn(async (_e, evenement, resultat) => { journal.push(`${evenement}:${resultat}`); }),
    apresDepot: vi.fn(async () => {}),
    maintenant: () => horloge,
    attendre: vi.fn(async (ms: number) => { attentes.push(ms); horloge += ms; }),
    aujourdhui: () => '2026-12-05',
    ...over,
  };
  return { deps, journal, depots, attentes, avancer: (ms: number) => { horloge += ms; }, maintenant: () => horloge };
}

const get = (chemin: string, entetes: Record<string, string> = {}) => new Request(`https://${HOTE}${chemin}`, { headers: { host: HOTE, ...entetes } });
const post = (chemin: string, corps: Record<string, string> | string, entetes: Record<string, string> = {}) => new Request(`https://${HOTE}${chemin}`, {
  method: 'POST', body: typeof corps === 'string' ? corps : new URLSearchParams(corps).toString(),
  headers: { host: HOTE, origin: `https://${HOTE}`, 'content-type': 'application/x-www-form-urlencoded', ...entetes },
});

beforeEach(() => { vi.stubEnv('GESTION_JETON_CLE', 'cd'.repeat(32)); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('page neutre — aucune cause ne se distingue', () => {
  it('jeton inconnu, expiré/fermé (la base dit non), modifié d’un caractère, de forme fausse : même page, même code, même durée minimale', async () => {
    const { jeton, empreinte } = genererJeton();
    const modifie = `${jeton.slice(0, 5)}${jeton[5] === 'a' ? 'b' : 'a'}${jeton.slice(6)}`;
    const corps: string[] = [];
    for (const j of [genererJeton().jeton, jeton, modifie, 'court', `${jeton}%3Cscript%3E`]) {
      const f = fausses({ valide: new Set() }); // aucun jeton valide : la base répond « invalide » (inconnu, expiré, fermé)
      const r = await afficher(get(`/complement/${j}`), j, f.deps);
      expect(r.status).toBe(404);
      expect(f.attentes.reduce((a, b) => a + b, 0)).toBe(DUREE_MINIMALE_MS);
      corps.push(await r.text());
    }
    expect(new Set(corps).size).toBe(1);
    expect(corps[0]).toContain(MESSAGE_NEUTRE);
    expect(empreinte).toHaveLength(32);
  });
  it('les en-têtes : noindex, pas de cache, no-referrer, CSP sans script, pas d’encadrement', async () => {
    const f = fausses();
    const r = await afficher(get('/complement/x'), 'x', f.deps);
    expect(r.headers.get('x-robots-tag')).toContain('noindex');
    expect(r.headers.get('cache-control')).toContain('no-store');
    expect(r.headers.get('referrer-policy')).toBe('no-referrer');
    const csp = r.headers.get('content-security-policy') ?? '';
    expect(csp).toMatch(/script-src 'sha256-[A-Za-z0-9+/=]+'/); // 🔴 (05/12/2026) le seul script autorisé : l'auto-complétion d'adresse, par son empreinte
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("default-src 'none'");
    expect(csp).not.toContain('unsafe-inline');
    expect(r.headers.get('x-frame-options')).toBe('DENY');
  });
});

describe('le formulaire — aucune donnée de la base hormis l’adresse et le nom', () => {
  it('affiche l’adresse, le prénom et le nom, les blocs demandés VIDES, « Commentaires » vide ; aucun lien vers l’admin, aucun script', async () => {
    const { jeton, empreinte } = genererJeton();
    const f = fausses({ valide: new Set([empreinte.toString('hex')]) });
    const r = await afficher(get(`/complement/${jeton}`), jeton, f.deps);
    expect(r.status).toBe(200);
    const h = await r.text();
    expect(h).toContain('12 rue des Essais, 75011 Paris');
    expect(h).toContain('Bonjour Madame TESTEUR,'); // 🔴 (Arno, 05/12/2026) la civilité et le nom de la fiche
    expect(h).toContain('name="telephone" value=""');
    expect(h).toContain('name="prenom" value=""');
    expect(h).toMatch(/<textarea[^>]*name="commentaire"[^>]*><\/textarea>/);
    expect(h.replace(/<style>[\s\S]*?<\/style>/, '')).not.toMatch(/ checked| selected/);
    expect(h).not.toContain('/admin');
    expect(h).not.toMatch(/<script|<img|<link|<iframe|https?:\/\//i);
    // Les seules valeurs venues de la base : l'adresse, le prénom, le nom (les clés demandées ne sont que des noms de champs).
    const texte = h.replace(/<style>[\s\S]*?<\/style>/, '');
    expect(texte.split('TESTEUR').length - 1).toBe(1);
    expect(texte).toContain('Envoyer mes informations');
    expect(texte).toContain('Ne plus recevoir ces rappels');
  });
});

describe('l’envoi — contrôles stricts', () => {
  function pret() {
    const { jeton, empreinte } = genererJeton();
    const f = fausses({ valide: new Set([empreinte.toString('hex')]) });
    const csrf = signerCsrf(empreinte, f.maintenant());
    return { jeton, empreinte, f, csrf };
  }
  it('réponse valide → déposée (valeurs normalisées), page de remerciement, traitement interne lancé ; rejeu → page neutre', async () => {
    const { jeton, f, csrf } = pret();
    const r = await envoyer(post(`/complement/${jeton}`, { csrf, site_web: '', prenom: 'Camille', telephone: '06 11 22 33 44', dpeClasse: 'C', copropriete: 'non', commentaire: 'Merci' }), jeton, f.deps);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('Merci, vos informations ont bien été transmises.');
    expect(f.depots).toEqual([{ sorte: 'reponse', valeurs: { prenom: 'Camille', telephone: '06 11 22 33 44', dpeClasse: 'C', copropriete: false }, commentaire: 'Merci' }]);
    expect(f.deps.apresDepot).toHaveBeenCalledTimes(1);
    const rejeu = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'Autre' }), jeton, f.deps);
    expect(rejeu.status).toBe(404);
    expect(await rejeu.text()).toContain(MESSAGE_NEUTRE);
    expect(f.depots).toHaveLength(1);
  });
  it('🔴 champ non demandé injecté (ou d’un autre bien / propriétaire) → rien de déposé, page neutre, refus journalisé', async () => {
    for (const intrus of ['email', 'syndic', 'commentaireInterne', 'lot_id', 'proprietaire_7_telephone']) {
      const { jeton, f, csrf } = pret();
      const r = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'Camille', [intrus]: 'x' }), jeton, f.deps);
      expect(r.status).toBe(404);
      expect(f.depots).toEqual([]);
      expect(f.journal).toContain('envoi:refus_champ');
    }
  });
  it('script dans un champ ou texte trop long → rien de déposé, le formulaire revient avec le message, la saisie ÉCHAPPÉE', async () => {
    const { jeton, f, csrf } = pret();
    const r = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: '<script>alert(1)</script>' }), jeton, f.deps);
    const h = await r.text();
    expect(f.depots).toEqual([]);
    expect(h).not.toContain('<script>alert(1)</script>');
    expect(h).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(f.journal).toContain('envoi:refus_valeur');
    const long = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'x'.repeat(5000) }), jeton, f.deps);
    expect(long.status).toBe(200);
    expect(f.depots).toEqual([]);
    expect(f.journal).toContain('envoi:refus_taille');
    const commentaireLong = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'A', commentaire: 'y'.repeat(4001) }), jeton, f.deps);
    expect(await commentaireLong.text()).toContain('Le commentaire est trop long');
    expect(f.depots).toEqual([]);
  });
  it('CSRF absent ou faux → rien de déposé ; autre origine → page neutre ; envoi de fichier (multipart) ou corps trop gros → page neutre', async () => {
    const { jeton, f, csrf } = pret();
    await envoyer(post(`/complement/${jeton}`, { prenom: 'A' }), jeton, f.deps);
    // (05/12/2026) le dernier caractère CHANGÉ à coup sûr (le remplacer par « 0 » laissait le jeton intact une fois sur seize : épreuve intermittente)
    await envoyer(post(`/complement/${jeton}`, { csrf: `${csrf.slice(0, -1)}${csrf.endsWith('0') ? '1' : '0'}`, prenom: 'A' }), jeton, f.deps);
    expect(f.depots).toEqual([]);
    expect(f.journal.filter((x) => x === 'envoi:refus_csrf')).toHaveLength(2);
    const ailleurs = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'A' }, { origin: 'https://pirate.exemple' }), jeton, f.deps);
    expect(ailleurs.status).toBe(404);
    const siteTiers = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'A' }, { 'sec-fetch-site': 'cross-site' }), jeton, f.deps);
    expect(siteTiers.status).toBe(404);
    const fichier = await envoyer(post(`/complement/${jeton}`, '--x\r\nContent-Disposition: form-data; name="prenom"\r\n\r\nA\r\n--x--', { 'content-type': 'multipart/form-data; boundary=x' }), jeton, f.deps);
    expect(fichier.status).toBe(404);
    const gros = await envoyer(post(`/complement/${jeton}`, `csrf=${csrf}&prenom=${'a'.repeat(40_000)}`), jeton, f.deps);
    expect(gros.status).toBe(404);
    const doublon = await envoyer(post(`/complement/${jeton}`, `csrf=${csrf}&prenom=A&prenom=B`), jeton, f.deps);
    expect(doublon.status).toBe(404);
    expect(f.depots).toEqual([]);
  });
  it('champ piège rempli (robot) → rien de déposé, remerciement affiché, refus journalisé', async () => {
    const { jeton, f, csrf } = pret();
    const r = await envoyer(post(`/complement/${jeton}`, { csrf, site_web: 'http://spam', prenom: 'A' }), jeton, f.deps);
    expect(r.status).toBe(200);
    expect(f.depots).toEqual([]);
    expect(f.journal).toContain('envoi:refus_robot');
  });
  it('aucune information saisie → le formulaire revient, rien de déposé', async () => {
    const { jeton, f, csrf } = pret();
    const r = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: '', commentaire: ' ' }), jeton, f.deps);
    expect(await r.text()).toContain('Aucune information n’a été saisie');
    expect(f.depots).toEqual([]);
  });
});

describe('« Ne plus recevoir ces rappels »', () => {
  it('GET = la question (rien n’est fait) ; POST signé = l’arrêt déposé ; un second POST → page neutre', async () => {
    const { jeton, empreinte } = genererJeton();
    const f = fausses({ valide: new Set([empreinte.toString('hex')]) });
    const q = await afficherArret(get(`/complement/${jeton}/arret`), jeton, f.deps);
    expect(await q.text()).toContain('Vous ne souhaitez plus recevoir de rappel');
    expect(f.depots).toEqual([]);
    const csrf = signerCsrf(empreinte, f.maintenant());
    const r = await arreter(post(`/complement/${jeton}/arret`, { csrf }), jeton, f.deps);
    expect(await r.text()).toContain('vous ne recevrez plus de rappel');
    expect(f.depots).toEqual([{ sorte: 'arret', valeurs: {}, commentaire: null }]);
    const encore = await arreter(post(`/complement/${jeton}/arret`, { csrf }), jeton, f.deps);
    expect(encore.status).toBe(404);
  });
  it('un champ en plus dans l’arrêt → page neutre, rien de déposé', async () => {
    const { jeton, empreinte } = genererJeton();
    const f = fausses({ valide: new Set([empreinte.toString('hex')]) });
    const r = await arreter(post(`/complement/${jeton}/arret`, { csrf: signerCsrf(empreinte, f.maintenant()), relances: 'non' }), jeton, f.deps);
    expect(r.status).toBe(404);
    expect(f.depots).toEqual([]);
  });
});
