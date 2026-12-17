import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { genererJeton, signerCsrf } from './jeton';
import { afficher, afficherArret, arreter, DUREE_MINIMALE_MS, envoyer, type DepsPage } from './pagePublique';
import type { LecturePublique } from './publicRepo';
import { MESSAGE_DEJA_TRANSMIS, MESSAGE_DEMANDE_INACTIVE, MESSAGE_ECHEC_ENVOI, MESSAGE_LIEN_REMPLACE, MESSAGE_LIMITE, MESSAGE_MERCI, MESSAGE_NEUTRE,
  PHRASE_DOSSIER_COMPLET } from './rendu';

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
      if (sorte === 'reponse') valide.delete(e.toString('hex')); // le jeton se ferme à la réponse (🔴 05/12/2026 : PAS à l'arrêt des rappels)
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
    expect(await r.text()).toContain(MESSAGE_MERCI); // 🔴🔴 (Arno, 15/12/2026) « Merci, vos informations ont bien été transmises au service gestion »
    expect(f.depots).toEqual([{ sorte: 'reponse', valeurs: { prenom: 'Camille', telephone: '06 11 22 33 44', dpeClasse: 'C', copropriete: false }, commentaire: 'Merci' }]);
    expect(f.deps.apresDepot).toHaveBeenCalledTimes(1);
    const rejeu = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'Autre' }), jeton, f.deps);
    expect(rejeu.status).toBe(404);
    expect(await rejeu.text()).toContain(MESSAGE_NEUTRE);
    expect(f.depots).toHaveLength(1);
  });
  /**
   * 🔴🔴 (Arno, 15/12/2026) « Ce lien n'est plus valide » SEULEMENT pour un lien expiré ou déjà utilisé : un champ que la demande ne porte pas, pour un lien
   * VALABLE, est un vrai échec (notre formulaire et la demande ne s'accordent pas) — dit, journalisé, signalé ; rien n'est déposé ; les saisies (des seules
   * rubriques de la demande) reviennent ; l'intrus, jamais.
   */
  it('🔴 champ non demandé injecté (ou d’un autre bien / propriétaire) → rien de déposé ; le message d’échec, les saisies de la demande rendues ; échec journalisé et signalé', async () => {
    for (const intrus of ['email', 'syndic', 'commentaireInterne', 'lot_id', 'proprietaire_7_telephone']) {
      const { jeton, f, csrf } = pret();
      const apresEchec = vi.fn(async () => {});
      const r = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'Camille', [intrus]: 'x-intrus' }), jeton, { ...f.deps, apresEchec });
      const h = await r.text();
      expect(r.status).toBe(200);
      expect(h).toContain('data-echec-envoi');
      expect(h).toContain(MESSAGE_ECHEC_ENVOI);
      expect(h).toContain('value="Camille"');
      expect(h).not.toContain('x-intrus');
      expect(f.depots).toEqual([]);
      expect(f.journal).toContain('envoi:echec_champ');
      expect(apresEchec).toHaveBeenCalledTimes(1);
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
    // 🔴🔴 (Arno, 15/12/2026) le lien est VALABLE : une autre origine, un envoi illisible (fichiers sans la 559, trop gros, nom répété) sont de vrais échecs —
    //    dits (jamais « Ce lien n'est plus valide »), journalisés ; rien n'est déposé
    const ailleurs = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'A' }, { origin: 'https://pirate.exemple' }), jeton, f.deps);
    expect([ailleurs.status, (await ailleurs.text()).includes(MESSAGE_ECHEC_ENVOI)]).toEqual([200, true]);
    const siteTiers = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'A' }, { 'sec-fetch-site': 'cross-site' }), jeton, f.deps);
    expect([siteTiers.status, (await siteTiers.text()).includes(MESSAGE_ECHEC_ENVOI)]).toEqual([200, true]);
    expect(f.journal.filter((x) => x === 'envoi:echec_origine')).toHaveLength(2);
    const fichier = await envoyer(post(`/complement/${jeton}`, '--x\r\nContent-Disposition: form-data; name="prenom"\r\n\r\nA\r\n--x--', { 'content-type': 'multipart/form-data; boundary=x' }), jeton, f.deps);
    expect(fichier.status).toBe(200);
    const gros = await envoyer(post(`/complement/${jeton}`, `csrf=${csrf}&prenom=${'a'.repeat(40_000)}`), jeton, f.deps);
    expect(gros.status).toBe(200);
    const doublon = await envoyer(post(`/complement/${jeton}`, `csrf=${csrf}&prenom=A&prenom=B`), jeton, f.deps);
    expect([doublon.status, (await doublon.text()).includes(MESSAGE_ECHEC_ENVOI)]).toEqual([200, true]);
    expect(f.journal.filter((x) => x === 'envoi:echec_forme')).toHaveLength(3);
    expect(f.depots).toEqual([]);
    // un lien INCONNU, d'une autre origine : la page neutre (rien n'est dit d'un lien qu'on ne reconnaît pas)
    const inconnu = genererJeton().jeton;
    const r = await envoyer(post(`/complement/${inconnu}`, { csrf, prenom: 'A' }, { origin: 'https://pirate.exemple' }), inconnu, f.deps);
    expect([r.status, (await r.text()).includes(MESSAGE_NEUTRE)]).toEqual([404, true]);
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
  it('🔴🔴 (05/12/2026) GET = la CONFIRMATION seule (rien n’est arrêté : un antivirus qui ouvre le lien ne fait rien) ; ce qui manque, « Compléter mon dossier maintenant »', async () => {
    const { jeton, empreinte } = genererJeton();
    const f = fausses({ valide: new Set([empreinte.toString('hex')]), manquants: vi.fn(async () => ['etage', 'digicode']) });
    const q = await afficherArret(get(`/complement/${jeton}/arret`), jeton, f.deps);
    const h = await q.text();
    expect(q.status).toBe(200);
    expect(h).toContain('Bonjour Madame TESTEUR,</p><p>Vous ne souhaitez plus recevoir de rappel pour le bien situé <span class="cpl-bien">12 rue des Essais, 75011 Paris</span>');
    expect(h).toContain('Il nous manque encore les informations suivantes :');
    expect(h).toMatch(/<ul class="cpl-manquants" data-manquants><li>Étage<\/li><li>Code d’accès de l’immeuble \(digicode\)<\/li><\/ul>/);
    expect(h).toContain(`<p>${PHRASE_DOSSIER_COMPLET}</p>`);
    expect(h).toContain(`<a class="cpl-envoyer cpl-bouton-lien" href="/complement/${jeton}" data-completer-dossier>Compléter mon dossier maintenant</a>`);
    expect(h).toMatch(/<form method="post" action="\/complement\/[^"]+\/arret"><input type="hidden" name="csrf" value="[^"]+"><button type="submit" class="cpl-envoyer cpl-envoyer--second" data-confirmer-arret>Confirmer l’arrêt des rappels<\/button><\/form>/);
    expect(f.depots).toEqual([]); // la page seule n'arrête rien
    expect(f.deps.apresDepot).not.toHaveBeenCalled();
  });
  it('plus rien ne manque : UN seul bouton « Confirmer l’arrêt des rappels » ; ni liste ni « Compléter »', async () => {
    const { jeton, empreinte } = genererJeton();
    const f = fausses({ valide: new Set([empreinte.toString('hex')]), manquants: vi.fn(async () => []) });
    const h = await (await afficherArret(get(`/complement/${jeton}/arret`), jeton, f.deps)).text();
    expect(h).not.toContain('Il nous manque encore');
    expect(h).not.toContain('data-completer-dossier');
    expect(h.match(/<button type="submit"/g)).toHaveLength(1);
    expect(h).toContain('<button type="submit" class="cpl-envoyer" data-confirmer-arret>Confirmer l’arrêt des rappels</button>');
  });
  it('POST sans CSRF valable : rien d’arrêté (la question revient) ; POST signé : l’arrêt déposé, la page de remerciement, le lien de saisie reste valable', async () => {
    const { jeton, empreinte } = genererJeton();
    const f = fausses({ valide: new Set([empreinte.toString('hex')]) });
    const sansJeton = await arreter(post(`/complement/${jeton}/arret`, { csrf: 'faux' }), jeton, f.deps);
    expect(await sansJeton.text()).toContain('Confirmer l’arrêt des rappels');
    expect(f.depots).toEqual([]);
    expect(f.journal).toContain('arret:refus_csrf');
    const csrf = signerCsrf(empreinte, f.maintenant());
    const r = await arreter(post(`/complement/${jeton}/arret`, { csrf }), jeton, f.deps);
    const merci = await r.text();
    expect(merci).toContain('Vous ne recevrez plus de rappels.');
    expect(merci).toContain(`Vous pouvez toujours compléter votre dossier avec <a href="/complement/${jeton}" data-lien-saisie>ce lien</a>, ou nous contacter.`);
    expect(f.depots).toEqual([{ sorte: 'arret', valeurs: {}, commentaire: null }]);
    expect(f.deps.apresDepot).toHaveBeenCalledTimes(1);
    // le lien de saisie : toujours valable (le formulaire s'affiche)
    expect((await afficher(get(`/complement/${jeton}`), jeton, f.deps)).status).toBe(200);
  });
  it('jeton invalide (inconnu, expiré, fermé) : la page neutre, à l’affichage comme à l’envoi ; rien de déposé', async () => {
    const { jeton } = genererJeton();
    const f = fausses({ valide: new Set() });
    expect((await afficherArret(get(`/complement/${jeton}/arret`), jeton, f.deps)).status).toBe(404);
    expect((await arreter(post(`/complement/${jeton}/arret`, { csrf: 'x' }), jeton, f.deps)).status).toBe(404);
    expect(f.depots).toEqual([]);
  });
  it('un champ en plus dans l’arrêt → page neutre, rien de déposé', async () => {
    const { jeton, empreinte } = genererJeton();
    const f = fausses({ valide: new Set([empreinte.toString('hex')]) });
    const r = await arreter(post(`/complement/${jeton}/arret`, { csrf: signerCsrf(empreinte, f.maintenant()), relances: 'non' }), jeton, f.deps);
    expect(r.status).toBe(404);
    expect(f.depots).toEqual([]);
  });
});

describe('🔴🔴 (Arno, 15/12/2026) un envoi réussi se CONFIRME ; un vrai échec se DIT ; « Ce lien n’est plus valide » : seulement un lien expiré ou déjà utilisé', () => {
  const RECU = new Date('2026-12-14T21:15:00Z');
  function pret(o: { statut?: 'deja_recu' | 'limite' | 'invalide' | 'close' | 'remplace' } = {}) {
    const { jeton, empreinte } = genererJeton();
    const f = fausses({ valide: new Set([empreinte.toString('hex')]) });
    const statut = vi.fn(async () => ({ etat: o.statut ?? 'invalide' as const, recuLe: o.statut === 'deja_recu' || o.statut === 'close' || o.statut === 'remplace' ? RECU : null }));
    const contact = vi.fn(async () => ({ telephone: '01 23 45 67 89', email: 'gestion@exemple.test' }));
    const apresEchec = vi.fn(async () => {});
    return { jeton, empreinte, f, csrf: signerCsrf(empreinte, f.maintenant()), deps: { ...f.deps, statut, contact, apresEchec }, statut, apresEchec };
  }
  it('le lien a servi : la CONFIRMATION (avec la date de réception), au rechargement comme au lien rouvert depuis le mail ; jamais la page neutre', async () => {
    const { jeton, csrf, deps, f } = pret({ statut: 'deja_recu' });
    const ok = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'Camille' }), jeton, deps);
    expect(await ok.text()).toContain(MESSAGE_MERCI);
    // le jeton est fermé : rechargement (même envoi), puis le lien du mail (GET)
    for (const r of [await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'Camille' }), jeton, deps), await afficher(get(`/complement/${jeton}`), jeton, deps)]) {
      const h = await r.text();
      expect(r.status).toBe(200);
      // 🔴🔴 (Arno, 17/12/2026) mot pour mot : la date de l'envoi (Paris), l'adresse de la gestion — ni heure, ni téléphone
      expect(h).toContain(`${MESSAGE_DEJA_TRANSMIS} le 14/12/2026.`);
      expect(h).toContain('Pour toute modification, écrivez à <a href="mailto:gestion@exemple.test" data-contact-email>gestion@exemple.test</a>.');
      expect(h).not.toContain('tel:');
      expect(h).not.toContain(MESSAGE_NEUTRE);
    }
    expect(f.depots).toHaveLength(1); // rien n'est déposé deux fois
  });
  it('trop de tentatives en peu de temps : « réessayez dans quelques minutes » (429), jamais « Ce lien n’est plus valide »', async () => {
    const { jeton, deps } = pret({ statut: 'limite' });
    const inconnuPourLaBase = { ...deps, lire: vi.fn(async () => null) };
    const r = await afficher(get(`/complement/${jeton}`), jeton, inconnuPourLaBase);
    const h = await r.text();
    expect([r.status, h.includes(MESSAGE_LIMITE), h.includes(MESSAGE_NEUTRE)]).toEqual([429, true, false]);
  });
  it('lien inconnu, OUVERT depuis le mail : la page neutre, comme avant (🔴🔴 17/12/2026 : plus aucun lien « expiré » — la 574)', async () => {
    const { jeton, deps } = pret({ statut: 'invalide' });
    const r = await afficher(get(`/complement/${jeton}`), jeton, { ...deps, lire: vi.fn(async () => null) });
    expect([r.status, (await r.text()).includes(MESSAGE_NEUTRE)]).toEqual([404, true]);
  });
  it('🔴🔴 (563) la demande FERMÉE par le service gestion, ou un lien REMPLACÉ par une relance : leur page — jamais « Ce lien n’est plus valide »', async () => {
    const close = pret({ statut: 'close' });
    const rc = await afficher(get(`/complement/${close.jeton}`), close.jeton, { ...close.deps, lire: vi.fn(async () => null) });
    const hc = await rc.text();
    expect([rc.status, hc.includes(MESSAGE_DEMANDE_INACTIVE), hc.includes(MESSAGE_NEUTRE)]).toEqual([410, true, false]);
    // 🔴🔴 (Arno, 17/12/2026) « … Pour nous transmettre des informations, écrivez à … » — sans date, sans téléphone, sans le mot « close »
    expect(hc).toContain('Pour nous transmettre des informations, écrivez à <a href="mailto:gestion@exemple.test" data-contact-email>gestion@exemple.test</a>.');
    expect(hc.replace(/<style>[\s\S]*?<\/style>/, '')).not.toMatch(/14\/12\/2026|tel:|\bclose\b/i); // (le CSS commun porte des dates dans ses commentaires)
    const remplace = pret({ statut: 'remplace' });
    const rr = await afficher(get(`/complement/${remplace.jeton}`), remplace.jeton, { ...remplace.deps, lire: vi.fn(async () => null) });
    const hr = await rr.text();
    expect([rr.status, hr.includes(MESSAGE_LIEN_REMPLACE), hr.includes(MESSAGE_NEUTRE)]).toEqual([410, true, false]);
    expect(hr).toContain('Un nouveau lien vous a été envoyé le 14/12/2026 à 22h15.');
    // ouvrir un lien n'est pas un envoi : rien de journalisé comme un échec, personne n'est alerté
    expect([close.f.journal, remplace.f.journal].flat().filter((e) => e.startsWith('envoi:'))).toEqual([]);
    expect(close.apresEchec).not.toHaveBeenCalled();
  });
  it('🔴🔴 (563) LE CAS DU 14/12 : un ENVOI sur un lien fermé (demande close, lien remplacé) — « Vos informations n’ont pas pu être transmises », la raison, quoi faire ; journalisé, signalé ; rien de déposé', async () => {
    const attendus = {
      close: ['Vos informations n’ont pas pu être transmises au service gestion : cette demande n’est plus active.',
        'Pour nous transmettre des informations, écrivez à <a href="mailto:gestion@exemple.test" data-contact-email>gestion@exemple.test</a>.'],
      remplace: ['Vos informations n’ont pas pu être transmises au service gestion : ce lien a été remplacé le 14/12/2026 à 22h15 par un lien plus récent.',
        'Renvoyez-les avec le lien de notre dernier message, ou contactez'],
    } as const;
    for (const [s, textes] of Object.entries(attendus) as ['close' | 'remplace', readonly string[]][]) {
      const { jeton, csrf, deps, f, apresEchec } = pret({ statut: s });
      const r = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'Camille' }), jeton, { ...deps, lire: vi.fn(async () => null) });
      const h = await r.text();
      expect(r.status).toBe(410);
      for (const t of textes) expect(h).toContain(t);
      expect(h).toContain(`data-non-transmise="${s === 'close' ? 'demande-inactive' : s}"`);
      expect(h.replace(/<style>[\s\S]*?<\/style>/, '')).not.toMatch(/\bclose\b/i);
      expect(h).not.toContain(MESSAGE_MERCI);
      expect(f.journal).toContain(`envoi:echec_${s}`);
      expect(apresEchec).toHaveBeenCalledTimes(1);
      expect(f.depots).toHaveLength(0);
    }
  });
  it('🔴🔴 (563) le lien se ferme ENTRE la lecture et le dépôt (la demande close à cet instant) : le même message, journalisé, signalé', async () => {
    const { jeton, csrf, deps, f, apresEchec } = pret({ statut: 'close' });
    const r = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'Camille' }), jeton, { ...deps, deposer: vi.fn(async () => 'invalide' as const) });
    const h = await r.text();
    expect([r.status, h.includes('Vos informations n’ont pas pu être transmises au service gestion : cette demande n’est plus active.')]).toEqual([410, true]);
    expect(f.journal).toContain('envoi:echec_close');
    expect(apresEchec).toHaveBeenCalledTimes(1);
  });
  it('un vrai échec (le dépôt lève une erreur) : le message, les coordonnées de la gestion cliquables, les saisies ; journalisé et signalé ; le même lien resservira', async () => {
    const { jeton, csrf, deps, f, apresEchec } = pret();
    const enPanne = { ...deps, deposer: vi.fn(async () => { throw new Error('connexion perdue'); }) };
    const r = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'Camille', telephone: '06 11 22 33 44', commentaire: 'mon mot' }), jeton, enPanne);
    const h = await r.text();
    expect(r.status).toBe(200);
    expect(h).toContain(`${MESSAGE_ECHEC_ENVOI} : <a href="tel:0123456789" data-contact-telephone>01 23 45 67 89</a> — <a href="mailto:gestion@exemple.test" data-contact-email>gestion@exemple.test</a>.`);
    expect(h).toContain('Vos saisies sont conservées ci-dessous.');
    expect(h).toContain('value="Camille"');
    expect(h).toContain('mon mot');
    expect(h).not.toContain(MESSAGE_NEUTRE);
    expect(f.journal).toContain('envoi:echec_depot');
    expect(apresEchec).toHaveBeenCalledTimes(1);
    // rien n'a été consommé : le même lien, réessayé, passe
    const reessai = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'Camille' }), jeton, deps);
    expect(await reessai.text()).toContain(MESSAGE_MERCI);
    expect(f.depots).toHaveLength(1);
  });
  it('sans coordonnées en base : « contactez-nous : votre gestionnaire » (jamais de numéro inventé)', async () => {
    const { jeton, csrf, deps } = pret();
    const r = await envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'Camille', lot_id: 'x' }), jeton, { ...deps, contact: vi.fn(async () => null) });
    expect(await r.text()).toContain(`${MESSAGE_ECHEC_ENVOI} : votre gestionnaire.`);
  });
  it('double clic : le second envoi trouve le lien fermé par le premier — la confirmation, rien de déposé deux fois', async () => {
    const { jeton, csrf, deps, f } = pret({ statut: 'deja_recu' });
    const [a, b] = await Promise.all([envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'A' }), jeton, deps), envoyer(post(`/complement/${jeton}`, { csrf, prenom: 'A' }), jeton, deps)]);
    // le premier : « Merci » ; le second trouve le lien fermé : la page du lien qui a servi (🔴🔴 17/12/2026 : ses mots à elle)
    const merci = (h: string): boolean => h.includes(MESSAGE_MERCI) || h.includes(MESSAGE_DEJA_TRANSMIS);
    expect([merci(await a.text()), merci(await b.text())]).toEqual([true, true]);
    expect(f.depots).toHaveLength(1);
  });
});
