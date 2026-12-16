import { describe, expect, it, vi } from 'vitest';
import {
  causeReleve, cleUnite, controler, ETAT_VIDE, executer, lireEtat, lireReglages, noterEnAttente, planifier, planifierEchecUnite, prochaineTentativeReleve,
  REGLAGES_DEFAUT, rendreEssai, SEUILS, type Controles, type EnvoisEnAttente, type ErreurReleve, type Etat, type EtatUnite, type Mail, type Sondes,
} from './surveillance';

// Horloge simulée : 14/10/2026 10:00 heure de Paris (UTC+2) — la même quel que soit le fuseau du processus.
const T0 = new Date('2026-10-14T08:00:00Z');
const plus = (d: Date, minutes: number) => new Date(d.getTime() + minutes * 60_000);
const H = 60;
const SANS_RECAP = { ...REGLAGES_DEFAUT, recapQuotidien: false };

const ACTIF: EtatUnite = { charge: 'loaded', actif: 'active', sousEtat: 'running', fichier: 'enabled' };
const ABSENT: EtatUnite = { charge: 'not-found', actif: 'inactive', sousEtat: 'dead', fichier: '' };

/** Un serveur en parfaite santé, automatismes NON installés (la situation d'avant bascule). */
function sondesSaines(maintenant: Date, surcharges: Partial<Sondes> = {}, unites: Record<string, EtatUnite> = {}): Sondes {
  return {
    etatUnite: async (u) => unites[u] ?? (u.startsWith('svav-') && u !== 'svav-next.service' && u !== 'svav-minio.service' ? ABSENT : ACTIF),
    unitesSvavEnEchec: async () => [],
    site: async () => ({ statut: 200, dureeMs: 420 }),
    certificat: async () => ({ expireLe: plus(maintenant, 60 * 24 * H) }),
    derniereSauvegardeLocale: async () => plus(maintenant, -6 * H),
    estMonte: async () => true,
    derniereSauvegardeOvh: async () => plus(maintenant, -5 * H),
    occupation: async () => 0.42,
    base: async () => ({ derniereReleveOk: plus(maintenant, -1) }),
    ...surcharges,
  };
}

const cles = (c: Controles) => c.problemes.map((p) => p.cle).sort();

describe('controler', () => {
  it('serveur sain, automatismes non installés : aucun problème, automatismes « non concernés »', async () => {
    const c = await controler(sondesSaines(T0), REGLAGES_DEFAUT, T0);
    expect(c.problemes).toEqual([]);
    expect(c.lignes.filter((l) => l.ok === null).map((l) => l.quoi)).toEqual(
      ['Relève Gestion', 'Veille', 'Empreintes Drive', 'Statistiques', 'Relève Gestion (fraîcheur)']);
  });

  it('un automatisme installé mais non activé n\'est pas une alerte', async () => {
    const c = await controler(sondesSaines(T0, {}, { 'svav-veille.timer': { charge: 'loaded', actif: 'inactive', sousEtat: 'dead', fichier: 'disabled' } }), REGLAGES_DEFAUT, T0);
    expect(c.problemes).toEqual([]);
  });

  it('un automatisme activé mais arrêté est une alerte ; la relève activée est contrôlée en fraîcheur', async () => {
    const base = vi.fn(async () => ({ derniereReleveOk: plus(T0, -23) }));
    const c = await controler(sondesSaines(T0, { base }, {
      'svav-veille.timer': { charge: 'loaded', actif: 'inactive', sousEtat: 'dead', fichier: 'enabled' },
      'svav-gestion-continu.service': ACTIF,
    }), REGLAGES_DEFAUT, T0);
    expect(base).toHaveBeenCalledWith(true);
    expect(cles(c)).toEqual(['releve', 'unite:svav-veille.timer']);
    // (16/12/2026) le titre dit la cause ; une sonde qui ne rapporte aucun échec : « plantage » (la relève ne termine plus ses passes)
    expect(c.problemes.find((p) => p.cle === 'releve')?.titre).toBe('Relève Gestion : aucune passe réussie depuis 23 min — plantage');
  });

  it('relève non activée : la base est sondée sans lire le journal de relève', async () => {
    const base = vi.fn(async () => ({ derniereReleveOk: null }));
    await controler(sondesSaines(T0, { base }), REGLAGES_DEFAUT, T0);
    expect(base).toHaveBeenCalledWith(false);
  });

  it('services essentiels arrêtés ou absents', async () => {
    const c = await controler(sondesSaines(T0, {}, {
      'svav-next.service': { charge: 'loaded', actif: 'failed', sousEtat: 'failed', fichier: 'enabled' },
      'caddy.service': ABSENT,
    }), REGLAGES_DEFAUT, T0);
    expect(c.problemes.map((p) => p.titre)).toEqual(['Service svav-next arrêté (failed)', 'Service caddy introuvable']);
  });

  it('une unité svav-* en échec déjà signalée par son service ne fait pas un second problème', async () => {
    const c = await controler(sondesSaines(T0, { unitesSvavEnEchec: async () => ['svav-next.service', 'svav-veille.service'] }, {
      'svav-next.service': { charge: 'loaded', actif: 'failed', sousEtat: 'failed', fichier: 'enabled' },
    }), REGLAGES_DEFAUT, T0);
    expect(cles(c)).toEqual(['unite:svav-next.service', 'unite:svav-veille.service']);
  });

  it('site : injoignable, en erreur, lent (10 s est déjà trop)', async () => {
    const titre = async (site: Sondes['site']) => (await controler(sondesSaines(T0, { site }), REGLAGES_DEFAUT, T0)).problemes[0]?.titre;
    expect(await titre(async () => ({ statut: null, dureeMs: 10_000, erreur: 'timeout' }))).toBe('Site injoignable');
    expect(await titre(async () => ({ statut: 502, dureeMs: 80 }))).toBe('Site en erreur (HTTP 502)');
    expect(await titre(async () => ({ statut: 200, dureeMs: 10_000 }))).toBe('Site lent (10,0 s)');
    expect(await titre(async () => ({ statut: 200, dureeMs: 9_999 }))).toBeUndefined();
  });

  it('certificat : alerte à 20 jours restants ou moins (réglable), et s\'il est invalide', async () => {
    const titre = async (certificat: Sondes['certificat'], r = REGLAGES_DEFAUT) => (await controler(sondesSaines(T0, { certificat }), r, T0)).problemes[0]?.titre;
    expect(await titre(async () => ({ expireLe: plus(T0, 21 * 24 * H) }))).toBeUndefined();
    expect(await titre(async () => ({ expireLe: plus(T0, 20 * 24 * H) }))).toBe('Certificat https : coupure dans 20 jours (le 03/11/2026)');
    expect(await titre(async () => ({ expireLe: plus(T0, 30 * H) }))).toBe('Certificat https : coupure dans 1 jour (le 15/10/2026)');
    expect(await titre(async () => ({ expireLe: plus(T0, -H) }))).toBe('Certificat https expiré (le 14/10/2026)');
    expect(await titre(async () => ({ expireLe: null, erreur: 'ECONNREFUSED' }))).toBe('Certificat https invalide');
    expect(await titre(async () => ({ expireLe: plus(T0, 20 * 24 * H) }), { ...REGLAGES_DEFAUT, certJours: 14 })).toBeUndefined();
  });

  it('sauvegardes : plus de 26 h, absentes, espace OVH non monté (sans double alerte)', async () => {
    const c = await controler(sondesSaines(T0, {
      derniereSauvegardeLocale: async () => plus(T0, -27 * H),
      derniereSauvegardeOvh: async () => null,
    }), REGLAGES_DEFAUT, T0);
    expect(c.problemes.map((p) => p.titre)).toEqual(['Sauvegarde locale absente depuis 27 h', 'Sauvegarde Roubaix introuvable']);

    const nonMonte = await controler(sondesSaines(T0, { estMonte: async () => false, derniereSauvegardeOvh: async () => { throw new Error('ne doit pas être lu'); } }), REGLAGES_DEFAUT, T0);
    expect(cles(nonMonte)).toEqual(['ovh-monte']);

    const limite = await controler(sondesSaines(T0, { derniereSauvegardeLocale: async () => plus(T0, -26 * H + 1) }), REGLAGES_DEFAUT, T0);
    expect(limite.problemes).toEqual([]);
  });

  it('disques : au-delà de 85 %', async () => {
    const c = await controler(sondesSaines(T0, { occupation: async (ch) => (ch === '/' ? 0.91 : 0.86) }), REGLAGES_DEFAUT, T0);
    expect(c.problemes.map((p) => p.titre)).toEqual(['Disque / plein à 91 %', 'Espace OVH plein à 86 %']);
    expect((await controler(sondesSaines(T0, { occupation: async () => 0.85 }), REGLAGES_DEFAUT, T0)).problemes).toEqual([]);
  });

  it('base injoignable, et une sonde qui plante ne fait pas planter la passe', async () => {
    const c = await controler(sondesSaines(T0, {
      base: async () => { throw new Error('connect ECONNREFUSED'); },
      site: async () => { throw new Error('boum'); },
    }), REGLAGES_DEFAUT, T0);
    expect(c.problemes.map((p) => p.titre)).toEqual(['Contrôle impossible : Site', 'PostgreSQL ne répond pas']);
  });
});

describe('anti-avalanche', () => {
  const machine = 'svav-ovh';
  const c = (...p: [string, string][]): Controles => ({ lignes: [], problemes: p.map(([cle, titre]) => ({ cle, titre, detail: `détail ${cle}` })) });
  const appliquerTout = (e: Etat, envois: ReturnType<typeof planifier>) => envois.reduce((acc, x) => x.appliquer(acc), e);

  it('apparition → un mail ; 5 min après → rien ; 6 h après → rappel ; disparition → résolu', () => {
    const probleme = c(['sauvegarde-roubaix', 'Sauvegarde Roubaix absente depuis 27 h']);
    const e0 = lireEtat(null);
    const p1 = planifier(e0, probleme, T0, SANS_RECAP, machine);
    expect(p1.map((x) => x.mail.sujet)).toEqual(['[SVAV serveur] ⚠ Sauvegarde Roubaix absente depuis 27 h']);
    const e1 = appliquerTout(e0, p1);

    expect(planifier(e1, probleme, plus(T0, 5), SANS_RECAP, machine)).toEqual([]);
    expect(planifier(e1, probleme, plus(T0, 6 * H - 1), SANS_RECAP, machine)).toEqual([]);
    const p2 = planifier(e1, probleme, plus(T0, 6 * H), SANS_RECAP, machine);
    expect(p2[0].mail.sujet).toBe('[SVAV serveur] ⚠ Toujours en cours : Sauvegarde Roubaix absente depuis 27 h');
    const e2 = appliquerTout(e1, p2);
    expect(e2.problemes['sauvegarde-roubaix'].depuis).toBe(T0.toISOString());
    expect(planifier(e2, probleme, plus(T0, 6 * H + 5), SANS_RECAP, machine)).toEqual([]);

    const p3 = planifier(e2, c(), plus(T0, 7 * H), SANS_RECAP, machine);
    expect(p3[0].mail.sujet).toBe('[SVAV serveur] ✅ Résolu : Sauvegarde Roubaix absente depuis 27 h');
    expect(appliquerTout(e2, p3).problemes).toEqual({});
  });

  it('plusieurs événements d\'une même passe → un seul mail', () => {
    const e1 = appliquerTout(lireEtat(null), planifier(lireEtat(null), c(['site', 'Site injoignable']), T0, SANS_RECAP, machine));
    const p = planifier(e1, c(['disque-racine', 'Disque / plein à 91 %'], ['base', 'PostgreSQL ne répond pas']), plus(T0, 5), SANS_RECAP, machine);
    expect(p).toHaveLength(1);
    expect(p[0].mail.sujet).toBe('[SVAV serveur] ⚠ 2 problèmes : Disque / plein à 91 % ; PostgreSQL ne répond pas (+ 1 résolu)');
    expect(p[0].mail.corps).toContain('RÉSOLU :');
    expect(Object.keys(appliquerTout(e1, p).problemes).sort()).toEqual(['base', 'disque-racine']);
  });

  it('récapitulatif quotidien : une fois par jour, à partir de 8 h heure de Paris, désactivable', () => {
    const avant8h = new Date('2026-10-14T05:55:00Z'); // 07:55 à Paris
    const a8h = new Date('2026-10-14T06:00:00Z'); // 08:00 à Paris
    expect(planifier(lireEtat(null), c(), avant8h, REGLAGES_DEFAUT, machine)).toEqual([]);
    const p = planifier(lireEtat(null), c(), a8h, REGLAGES_DEFAUT, machine);
    expect(p.map((x) => x.mail.sujet)).toEqual(['[SVAV serveur] Récapitulatif du 14/10/2026 : tout va bien']);
    const e = appliquerTout(lireEtat(null), p);
    expect(e.dernierRecap).toBe('2026-10-14');
    expect(planifier(e, c(), plus(a8h, 5 * H), REGLAGES_DEFAUT, machine)).toEqual([]);
    expect(planifier(e, c(), plus(a8h, 24 * H), REGLAGES_DEFAUT, machine)).toHaveLength(1);
    expect(planifier(lireEtat(null), c(), a8h, { ...REGLAGES_DEFAUT, recapQuotidien: false }, machine)).toEqual([]);
    const enCours = planifier(e, c(['base', 'PostgreSQL ne répond pas']), plus(a8h, 24 * H), REGLAGES_DEFAUT, machine);
    expect(enCours.map((x) => x.mail.sujet)).toEqual([
      '[SVAV serveur] ⚠ PostgreSQL ne répond pas',
      '[SVAV serveur] Récapitulatif du 15/10/2026 : 1 problème en cours',
    ]);
  });

  it('échec d\'unité (OnFailure) : mail immédiat avec le journal, puis le contrôle périodique ne le redouble pas', () => {
    const e = planifierEchecUnite(lireEtat(null), 'svav-veille.service', 'ligne 1\nligne 30', T0, machine);
    expect(e?.mail.sujet).toBe('[SVAV serveur] ⚠ Échec de svav-veille.service');
    expect(e?.mail.corps).toContain('ligne 30');
    const e1 = e!.appliquer(lireEtat(null));
    expect(Object.keys(e1.problemes)).toEqual([cleUnite('svav-veille.service')]);

    // Passe suivante : l'unité est toujours en échec → pas de nouveau mail ; un nouvel échec dans les 6 h → rien.
    const toujours = c([cleUnite('svav-veille.service'), 'Unité svav-veille.service en échec']);
    expect(planifier(e1, toujours, plus(T0, 5), SANS_RECAP, machine)).toEqual([]);
    expect(planifierEchecUnite(e1, 'svav-veille.service', '', plus(T0, 15), machine)).toBeNull();
    expect(planifierEchecUnite(e1, 'svav-veille.service', '', plus(T0, 6 * H), machine)).not.toBeNull();
    // Unité revenue → résolu.
    expect(planifier(e1, c(), plus(T0, 20), SANS_RECAP, machine)[0].mail.sujet).toBe('[SVAV serveur] ✅ Résolu : Échec de svav-veille.service');
  });

  it('cleUnite : même clé pour « svav-next » et « svav-next.service »', () => {
    expect(cleUnite('svav-next')).toBe(cleUnite('svav-next.service'));
    expect(cleUnite('svav-veille.timer')).toBe('unite:svav-veille.timer');
  });
});

describe('certificat https : un mail par jour, décompte recalculé', () => {
  // Expiration fixe : le 03/11/2026 à 09 h 00, heure de Paris (T0 + 20 jours).
  const EXPIRE = plus(T0, 20 * 24 * H);
  const passe = async (etat: Etat, at: Date, expireLe = EXPIRE) => {
    const c = await controler(sondesSaines(at, { certificat: async () => ({ expireLe }) }), SANS_RECAP, at);
    const envois = planifier(etat, c, at, SANS_RECAP, 'm');
    return { sujets: envois.map((x) => x.mail.sujet), corps: envois.map((x) => x.mail.corps), etat: envois.reduce((acc, x) => x.appliquer(acc), etat) };
  };

  it('25 j → rien ; 20 j → mail ; même jour → rien ; lendemain 19 j → mail « 19 jours » ; renouvellement → résolu', async () => {
    const a25 = await passe(lireEtat(null), plus(T0, -5 * 24 * H));
    expect(a25.sujets).toEqual([]);

    const a20 = await passe(a25.etat, T0);
    expect(a20.sujets).toEqual(['[SVAV serveur] ⚠ Certificat https : coupure dans 20 jours (le 03/11/2026)']);
    expect(a20.corps[0]).toContain('coupure dans 20 jours');

    // Même jour, 5 min puis 13 h 55 plus tard (23 h 55 à Paris) : pas de doublon, malgré le rappel de 6 h des autres contrôles.
    expect((await passe(a20.etat, plus(T0, 5))).sujets).toEqual([]);
    expect((await passe(a20.etat, plus(T0, 13 * H + 55))).sujets).toEqual([]);

    // Lendemain, juste après minuit à Paris : nouveau mail, décompte recalculé (pas le texte de la veille).
    const a19 = await passe(a20.etat, plus(T0, 14 * H + 5));
    expect(a19.sujets).toEqual(['[SVAV serveur] ⚠ Certificat https : coupure dans 19 jours (le 03/11/2026)']);
    expect(a19.corps[0]).toContain('coupure dans 19 jours');
    expect(a19.corps[0]).not.toContain('coupure dans 20 jours');
    expect(a19.corps[0]).toContain('rappel chaque jour');
    expect(a19.etat.problemes.certificat.depuis).toBe(T0.toISOString());
    expect((await passe(a19.etat, plus(T0, 20 * H))).sujets).toEqual([]);

    // Renouvelé : 90 jours de plus → « résolu ».
    const renouvele = await passe(a19.etat, plus(T0, 26 * H), plus(T0, 110 * 24 * H));
    expect(renouvele.sujets).toEqual(['[SVAV serveur] ✅ Résolu : Certificat https renouvelé']);
    expect(renouvele.etat.problemes).toEqual({});
  });

  it('rappel tous les N jours si SURVEILLANCE_CERT_RAPPEL_JOURS le demande', async () => {
    const r = { ...SANS_RECAP, certRappelJours: 2 };
    const etape = async (etat: Etat, at: Date) => {
      const c = await controler(sondesSaines(at, { certificat: async () => ({ expireLe: EXPIRE }) }), r, at);
      const envois = planifier(etat, c, at, r, 'm');
      return { n: envois.length, etat: envois.reduce((acc, x) => x.appliquer(acc), etat) };
    };
    const j0 = await etape(lireEtat(null), T0);
    expect((await etape(j0.etat, plus(T0, 24 * H))).n).toBe(0);
    expect((await etape(j0.etat, plus(T0, 48 * H))).n).toBe(1);
  });

  it('lireReglages : SURVEILLANCE_CERT_JOURS et SURVEILLANCE_CERT_RAPPEL_JOURS', () => {
    expect([REGLAGES_DEFAUT.certJours, REGLAGES_DEFAUT.certRappelJours]).toEqual([20, 1]);
    const r = lireReglages({ SURVEILLANCE_CERT_JOURS: '30', SURVEILLANCE_CERT_RAPPEL_JOURS: '3' });
    expect([r.certJours, r.certRappelJours]).toEqual([30, 3]);
    expect(lireReglages({ SURVEILLANCE_CERT_JOURS: 'vingt', SURVEILLANCE_CERT_RAPPEL_JOURS: '0' }).certJours).toBe(20);
    expect(lireReglages({ SURVEILLANCE_CERT_RAPPEL_JOURS: '0' }).certRappelJours).toBe(1);
  });
});

describe('executer', () => {
  const planUn = (etat: Etat, at: Date) => planifier(etat, { lignes: [], problemes: [{ cle: 'site', titre: 'Site injoignable', detail: '' }] }, at, SANS_RECAP, 'm');

  it('mail parti → état mis à jour', async () => {
    const envoyes: Mail[] = [];
    const e = await executer(lireEtat(null), planUn(lireEtat(null), T0), async (m) => { envoyes.push(m); }, T0, () => undefined);
    expect(envoyes).toHaveLength(1);
    expect(e.problemes.site).toBeDefined();
  });

  it('échec d\'envoi → journal, problème non enregistré, plus aucun essai pendant 30 min, puis nouvel essai', async () => {
    const journal: string[] = [];
    const expedier = vi.fn(async () => { throw new Error('ECONNREFUSED'); });
    const e1 = await executer(lireEtat(null), planUn(lireEtat(null), T0), expedier, T0, (m) => journal.push(m));
    expect(expedier).toHaveBeenCalledTimes(1);
    expect(journal[0]).toContain('ÉCHEC D\'ENVOI');
    expect(e1.problemes).toEqual({});
    expect(e1.envoiEnEchec?.prochainEssai).toBe(plus(T0, 30).toISOString());

    const e2 = await executer(e1, planUn(e1, plus(T0, 5)), expedier, plus(T0, 5), (m) => journal.push(m));
    expect(expedier).toHaveBeenCalledTimes(1); // aucune boucle
    expect(e2).toBe(e1);
    expect(journal[1]).toContain('envoi suspendu');

    const ok = vi.fn(async () => undefined);
    const e3 = await executer(e2, planUn(e2, plus(T0, 30)), ok, plus(T0, 30), () => undefined);
    expect(ok).toHaveBeenCalledTimes(1);
    expect(e3.envoiEnEchec).toBeUndefined();
    expect(e3.problemes.site).toBeDefined();
  });

  it('aucun mail à envoyer → état inchangé (même objet)', async () => {
    const e = lireEtat(null);
    expect(await executer(e, [], async () => { throw new Error('jamais'); }, T0, () => undefined)).toBe(e);
  });
});

describe('réglages, état, essai', () => {
  it('lireReglages : défauts et surcharges', () => {
    expect(lireReglages({})).toEqual(REGLAGES_DEFAUT);
    expect(REGLAGES_DEFAUT.destinataire).toBe('a.jorel@sansvisavis.com');
    expect(REGLAGES_DEFAUT.recapQuotidien).toBe(true);
    const r = lireReglages({ SURVEILLANCE_RECAP: 'non', SURVEILLANCE_RECAP_HEURE: '7', SURVEILLANCE_OVH: '/mnt/x' });
    expect([r.recapQuotidien, r.recapHeure, r.pointOvh]).toEqual([false, 7, '/mnt/x']);
    expect(lireReglages({ SURVEILLANCE_RECAP_HEURE: '25' }).recapHeure).toBe(8);
  });

  it('lireEtat : un fichier illisible repart d\'un état vide', () => {
    expect(lireEtat('{pas du json')).toEqual(ETAT_VIDE);
    expect(lireEtat('{"version":2}')).toEqual(ETAT_VIDE);
    const e: Etat = { version: 1, problemes: { site: { titre: 't', detail: 'd', depuis: 'x', dernierEnvoi: 'x' } } };
    expect(lireEtat(JSON.stringify(e))).toEqual(e);
  });

  it('rendreEssai affiche le mail qui partirait, en disant qu\'il ne part pas', async () => {
    const c = await controler(sondesSaines(T0, { occupation: async () => 0.9 }), SANS_RECAP, T0);
    const texte = rendreEssai(c, planifier(lireEtat(null), c, T0, SANS_RECAP, 'm'), 'a.jorel@sansvisavis.com');
    expect(texte).toContain('Objet : [SVAV serveur] ⚠ 2 problèmes : Disque / plein à 90 % ; Espace OVH plein à 90 %');
    expect(texte).toContain('aucun mail envoyé');
  });
});

/**
 * ══ 🔴🔴 (Arno, 04/12/2026) « ⚠ Relève Gestion : aucune passe réussie depuis 10-12 min » puis « ✅ Résolu », en boucle toute la nuit : LA MARGE DE CONFIRMATION.
 * On rejoue la vraie passe de la surveillance (contrôles → première vue notée → mails → état), toutes les 5 min, avec l'âge de la dernière passe réussie.
 */
/**
 * ══ 🔴🔴 (Arno, 16/12/2026) LA RELÈVE : 10 MIN LE JOUR, « RÉSOLU » DÈS LA PREMIÈRE PASSE RÉUSSIE ══════════════════════════════════════════════════════════
 * « Surveillance : seuil 10 min le jour, 45 min la nuit ; « Résolu » envoyé dès la première passe réussie (plus 30 min d'attente) ; le mail dit la cause. »
 * Les marges du 04/12 (10 min de confirmation, 30 min de stabilité) sont retirées ; les tests d'alors sont réécrits pour la règle d'aujourd'hui.
 */
describe('🔴🔴 relève : alerte au premier contrôle qui voit 10 min, « Résolu » aussitôt, chaque incident dit', () => {
  /** Une suite de passes de la surveillance, toutes les 5 min ; `ages` : l'âge (min) de la dernière passe réussie à chaque contrôle. */
  async function rejouer(ages: (number | null)[], depart = T0, etat0 = lireEtat(null)) {
    let etat = etat0; const mails: string[][] = []; const lignesReleve: (boolean | null)[] = [];
    for (const [i, age] of ages.entries()) {
      const t = plus(depart, i * 5);
      const c = await controler(sondesSaines(t, { base: async () => ({ derniereReleveOk: age === null ? null : plus(t, -age) }) }, { 'svav-gestion-continu.service': ACTIF }), SANS_RECAP, t);
      lignesReleve.push(c.lignes.find((l) => l.quoi === 'Relève Gestion (fraîcheur)')?.ok ?? null);
      const base = noterEnAttente(etat, c, t);
      const envois = planifier(base, c, t, SANS_RECAP, 'svav-prod');
      mails.push(envois.map((e) => e.mail.sujet));
      etat = await executer(base, envois, async () => undefined, t, () => undefined);
    }
    return { etat, mails: mails.flat(), lignesReleve };
  }
  const ALERTE = (min: number) => `[SVAV serveur] ⚠ Relève Gestion : aucune passe réussie depuis ${min} min — plantage`; // sonde sans échec rapporté : « plantage »
  const RESOLU = '[SVAV serveur] ✅ Résolu : Relève Gestion : de nouveau des passes réussies';
  it('les seuils : 10 min le jour, 65 la nuit (Arno, 23h20 : deux créneaux) ; ni marge de confirmation ni attente de stabilité (les 10 et 30 min du 04/12 sont retirés)', () => {
    expect([SEUILS.releveMinutesMax, SEUILS.releveNuitMinutesMax, SEUILS.releveConfirmationMinutes, SEUILS.releveResolutionMinutes]).toEqual([10, 65, 0, 0]);
  });
  it('🔴 un retard de 11 min : le mail part au PREMIER contrôle qui le voit ; la passe réussie suivante : « Résolu » aussitôt, sans attente', async () => {
    const { etat, mails, lignesReleve } = await rejouer([1, 6, 11, 1]);
    expect(lignesReleve).toEqual([true, true, false, true]);
    expect(mails).toEqual([ALERTE(11), RESOLU]);
    expect(etat.enAttente).toBeUndefined();
    expect(etat.problemes).toEqual({});
  });
  it('🔴 une panne qui revient est dite à CHAQUE fois, et chaque retour aussi — plus de « ⚠ » unique pour toute la nuit', async () => {
    const { mails } = await rejouer([1, 6, 11, 16, 1, 1, 11, 16, 21, 1]);
    expect(mails).toEqual([ALERTE(11), RESOLU, ALERTE(11), RESOLU]);
  });
  it('une panne qui dure plus de 6 h : le rappel « Toujours en cours » part, comme pour tout problème (rien n’est masqué)', async () => {
    const { mails } = await rejouer(Array.from({ length: 80 }, (_, i) => 11 + i * 5)); // 6 h 40 sans passe réussie
    expect(mails[0]).toBe(ALERTE(11));
    expect(mails.slice(1).every((m) => m.startsWith('[SVAV serveur] ⚠ Toujours en cours : Relève Gestion'))).toBe(true);
    expect(mails).toHaveLength(2);
  });
  it('« depuis » = le premier contrôle qui a vu le retard (c’est aussi l’heure du mail) ; plus rien n’attend une confirmation', async () => {
    const { etat } = await rejouer([11, 16, 21]);
    expect(etat.problemes.releve.depuis).toBe(T0.toISOString());
    expect(etat.enAttente).toBeUndefined();
    expect(etat.problemes.releve.absentDepuis).toBeUndefined();
    expect(etat.problemes.releve.resolutionMinutes).toBeUndefined();
  });
  it('un retard, une passe réussie, un retard : trois mails (⚠, ✅, ⚠) ; aucune passe « ok » du tout : le mail au premier contrôle, cause comprise', async () => {
    expect((await rejouer([11, 16, 1, 11, 16])).mails).toEqual([ALERTE(11), RESOLU, ALERTE(11)]);
    expect((await rejouer([null, null, null])).mails).toEqual(['[SVAV serveur] ⚠ Relève Gestion : aucune passe réussie — plantage']);
  });
  it('les AUTRES contrôles ne changent pas : un problème sans marge (disque plein) part dès la première passe', async () => {
    const t = T0;
    const c = await controler(sondesSaines(t, { occupation: async (ch) => (ch === '/' ? 0.91 : 0.5) }), SANS_RECAP, t);
    const base = noterEnAttente(lireEtat(null), c, t);
    expect(base.enAttente).toBeUndefined();
    expect(planifier(base, c, t, SANS_RECAP, 'svav-prod').map((e) => e.mail.sujet)).toEqual(['[SVAV serveur] ⚠ Disque / plein à 91 %']);
  });
  it('l’état d’une passe sans changement est RENDU tel quel (aucune écriture inutile du fichier d’état)', async () => {
    const t = T0;
    const c = await controler(sondesSaines(t), SANS_RECAP, t);
    const e = lireEtat(null);
    expect(noterEnAttente(e, c, t)).toBe(e);
  });
});

describe('🔴🔴 (Arno, 15/12/2026) « La surveillance tient compte du rythme de nuit (pas de fausse alerte) »', () => {
  const NUIT = { debut: '21:30', fin: '07:00', minutes: 30 };
  const ligne = async (t: Date, ageMin: number, rythmeNuit: typeof NUIT | null = NUIT) => {
    const c = await controler(sondesSaines(t, { base: async () => ({ derniereReleveOk: plus(t, -ageMin), rythmeNuit }) }, { 'svav-gestion-continu.service': ACTIF }), SANS_RECAP, t);
    return { ligne: c.lignes.find((l) => l.quoi === 'Relève Gestion (fraîcheur)'), cles: cles(c) };
  };
  const NUIT_T = new Date('2026-12-14T22:45:00Z'); // 23h45 à Paris (hiver)
  /** 🔴🔴 (Arno, 16/12/2026, 23h20) « Nuit : seuil 65 min » : un seul créneau refusé (trou de 60 min) ne réveille personne ; deux, si — remplace 10 + 2 × 30 = 70 min du 15/12. */
  it('la nuit : une relève toutes les 30 min — 35, 44 ou 64 min sans passe réussie (un créneau refusé) : pas d’alerte ; la ligne dit le rythme et le seuil', async () => {
    for (const age of [35, 44, 64]) {
      const r = await ligne(NUIT_T, age);
      expect(r.ligne?.ok).toBe(true);
      expect(r.ligne?.detail).toContain('(rythme de nuit : une relève toutes les 30 min, de 21:30 à 07:00 ; seuil 65 min)');
      expect(r.cles).not.toContain('releve');
    }
  });
  it('la nuit : 66 min sans passe réussie (deux créneaux) — l’alerte, avec le rythme dans son détail', async () => {
    const r = await ligne(NUIT_T, 66);
    expect(r.ligne?.ok).toBe(false);
    expect(r.cles).toContain('releve');
    expect((await ligne(NUIT_T, 75)).ligne?.ok).toBe(false);
  });
  it('au matin (7h20), la dernière passe réussie est de la nuit : 50 min → pas d’alerte (seuil de nuit), 70 min → alerte ; le jour, 10 min ; sans réglage : le jour', async () => {
    const matin = new Date('2026-12-15T06:20:00Z'); // 7h20 à Paris
    expect((await ligne(matin, 50)).ligne?.ok).toBe(true);
    expect((await ligne(matin, 70)).ligne?.ok).toBe(false);
    const jour = new Date('2026-12-15T13:00:00Z');   // 14h00
    expect((await ligne(jour, 12)).ligne?.ok).toBe(false);
    expect((await ligne(NUIT_T, 12, null)).ligne?.ok).toBe(false);
  });
});

/**
 * ══ 🔴🔴 (Arno, 16/12/2026) « le mail dit la CAUSE (refus Gmail / délai / connexion / plantage) et l'heure de la prochaine tentative » ═════════════════════
 */
describe('🔴🔴 la cause de la panne et l’heure de la prochaine tentative, dans le mail', () => {
  const NUIT = { debut: '21:30', fin: '07:00', minutes: 30 };
  const JOUR = new Date('2026-12-16T13:00:00Z'); // 14h00 à Paris (hiver)
  const probleme = async (t: Date, erreur: ErreurReleve | null, unite: EtatUnite = ACTIF, ageMin = 12) => {
    const c = await controler(sondesSaines(t, { base: async () => ({ derniereReleveOk: plus(t, -ageMin), rythmeNuit: NUIT, derniereErreur: erreur }) },
      { 'svav-gestion-continu.service': unite }), SANS_RECAP, t);
    return c.problemes.find((p) => p.cle === 'releve')!;
  };
  it('refus de Gmail : la cause est dans le TITRE ; la réponse du serveur, le nombre d’échecs et la prochaine tentative (règle du jour : 3 échecs → 4 min après le dernier) dans le détail', async () => {
    const p = await probleme(JOUR, { le: plus(JOUR, -2), texte: 'Command failed: NO [ALERT] Account exceeded command or bandwidth limits. (Failure)', consecutifs: 3 });
    expect(p.titre).toBe('Relève Gestion : aucune passe réussie depuis 12 min — refus Gmail');
    expect(p.detail).toContain('dernière passe réussie le ');
    expect(p.detail).toContain('cause : refus Gmail (Command failed: NO [ALERT] Account exceeded command or bandwidth limits. (Failure))');
    expect(p.detail).toContain('3 échecs d\'affilée');
    expect(p.detail).toContain('prochaine tentative à 14h02'); // 13h58 + 4 min
    expect(p.titreResolu).toBe('Relève Gestion : de nouveau des passes réussies');
  });
  it('la cause en un mot, d’après la raison écrite par la relève', () => {
    expect(causeReleve('getaddrinfo ENOTFOUND imap.gmail.com')).toBe('connexion');
    expect(causeReleve('Connection not available')).toBe('connexion');
    expect(causeReleve('Command failed (réponse du serveur : NO [THROTTLED] ; commande LOGIN)')).toBe('refus Gmail');
    expect(causeReleve('Socket timeout')).toBe('délai');
    expect(causeReleve('connect ETIMEDOUT 142.250.74.109:993')).toBe('délai');
    expect(causeReleve('quelque chose d’inattendu')).toBe('inconnue');
    expect(causeReleve(null)).toBe('inconnue');
    expect(causeReleve('Command failed', false)).toBe('plantage');
  });
  it('la nuit : la prochaine tentative est le CRÉNEAU suivant du rythme de nuit', async () => {
    const nuit = new Date('2026-12-14T22:45:00Z'); // 23h45 à Paris
    const p = await probleme(nuit, { le: plus(nuit, -14), texte: 'getaddrinfo ENOTFOUND imap.gmail.com', consecutifs: 1 }, ACTIF, 70);
    expect(p.titre).toBe('Relève Gestion : aucune passe réussie depuis 70 min — connexion');
    expect(p.detail).toContain('prochaine tentative à 00h00');
    expect(prochaineTentativeReleve({ le: plus(nuit, -14), texte: null, consecutifs: 1 }, NUIT).toISOString()).toBe('2026-12-14T23:00:00.000Z');
    expect(prochaineTentativeReleve({ le: plus(JOUR, -2), texte: null, consecutifs: 5 }, NUIT).toISOString()).toBe(plus(JOUR, 3).toISOString()); // le jour : + 5 min (plafond)
  });
  it('le service de la relève n’est pas actif : « plantage », systemd le relance ; aucun échec rapporté : « plantage ou blocage »', async () => {
    const tombe: EtatUnite = { charge: 'loaded', actif: 'failed', sousEtat: 'failed', fichier: 'enabled' };
    const p = await probleme(JOUR, { le: plus(JOUR, -2), texte: 'x', consecutifs: 1 }, tombe);
    expect(p.titre).toContain('— plantage');
    expect(p.detail).toContain('le service de la relève n\'est pas actif (failed/failed) ; systemd le relance dans la minute');
    const p2 = await probleme(JOUR, null);
    expect(p2.detail).toContain('plantage ou blocage — aucune passe en erreur depuis la dernière réussie');
  });
  it('une tentative déjà due (la relève est en retard sur sa propre règle) : « imminente », avec l’heure prévue', async () => {
    const p = await probleme(JOUR, { le: plus(JOUR, -10), texte: 'Connection not available', consecutifs: 10 });
    expect(p.detail).toContain('prochaine tentative imminente (prévue à 13h55)'); // 13h50 + 5 min, déjà passé
  });
});

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 21h36) LES ENVOIS DE LA BOÎTE GESTION ═══════════════════════════════════════════════════════════════════════════════════════
 * « Ma collègue […] me dit que parfois les mails qu'elle écrit ne partent pas. » Puis : « si un mail est en attente depuis plus de 30 min, mail d'alerte à
 * a.jorel@sansvisavis.com avec la cause ». L'attente fait l'alerte, pas l'échec ; « Résolu » dès que tout est parti.
 */
describe('🔴🔴 (Arno, 16/12/2026) les envois de la boîte Gestion : alerte au-delà de 30 min d’attente, avec la cause ; résolu dès que tout est parti', () => {
  const attente = (t: Date, e: EnvoisEnAttente | null) => controler(sondesSaines(t, { envoisEnAttente: async () => e }), SANS_RECAP, t);
  const ligne = (c: Controles) => c.lignes.find((l) => l.quoi === 'Envois Gestion');
  const RIEN: EnvoisEnAttente = { n: 0, plusAncienLe: null, cause: null, prochaineLe: null };

  it('sans la sonde : rien de plus (les contrôles d’avant, à l’identique) ; file absente : « pas surveillée » ; rien en attente : OK', async () => {
    expect((await controler(sondesSaines(T0), SANS_RECAP, T0)).lignes.some((l) => l.quoi === 'Envois Gestion')).toBe(false);
    expect(ligne(await attente(T0, null))).toMatchObject({ ok: null, detail: 'file d’envoi absente (migration 271) — pas surveillée' });
    expect(ligne(await attente(T0, RIEN))).toMatchObject({ ok: true, detail: 'aucun mail en attente' });
  });

  it('en attente depuis 29 min : affiché, pas de mail ; depuis 31 min : l’alerte dit le nombre, la cause, la prochaine tentative et le geste', async () => {
    const e: EnvoisEnAttente = { n: 2, plusAncienLe: plus(T0, -29), cause: 'Gmail a refusé l’envoi : HTTP 429.', prochaineLe: plus(T0, 1) };
    const c1 = await attente(T0, e);
    expect(ligne(c1)?.ok).toBeNull();
    expect(ligne(c1)?.detail).toContain('alerte au-delà de 30 min');
    expect(cles(c1)).not.toContain('envois-attente');
    const c2 = await attente(T0, { ...e, plusAncienLe: plus(T0, -31) });
    const p = c2.problemes.find((x) => x.cle === 'envois-attente')!;
    expect(p.titre).toBe('Envois Gestion : 2 mails en attente depuis 31 min');
    expect(p.detail).toContain('cause : Gmail a refusé l’envoi : HTTP 429.');
    expect(p.detail).toContain('prochaine tentative à 10h01'); // T0 = 10h00 à Paris
    expect(p.detail).toContain('ils repartiront automatiquement');
    expect(p.detail).toContain('« Réessayer maintenant » dans la boîte');
    expect(p.titreResolu).toBe('Envois Gestion : tout est parti');
    expect(p.resolutionMinutes).toBeUndefined(); // résolu DÈS que tout est parti
    // une prochaine tentative déjà passée (ou inconnue) : « imminente » ; un seul mail : singulier
    const c3 = await attente(T0, { n: 1, plusAncienLe: plus(T0, -40), cause: null, prochaineLe: plus(T0, -1) });
    const p3 = c3.problemes.find((x) => x.cle === 'envois-attente')!;
    expect(p3.titre).toBe('Envois Gestion : 1 mail en attente depuis 40 min');
    expect(p3.detail).toContain('nouvelle tentative imminente');
    expect(p3.detail).toContain('cause : aucune tentative n’a encore échoué');
  });

  it('de bout en bout : ⚠ au premier contrôle qui voit 30 min d’attente, puis ✅ dès que tout est parti — sans attente de stabilité', async () => {
    let etat = lireEtat(null); const mails: string[] = [];
    const suites: EnvoisEnAttente[] = [
      { n: 1, plusAncienLe: plus(T0, -31), cause: 'x', prochaineLe: null },
      { n: 1, plusAncienLe: plus(T0, -36), cause: 'x', prochaineLe: null },
      RIEN,
    ];
    for (const [i, e] of suites.entries()) {
      const t = plus(T0, i * 5);
      const c = await attente(t, e);
      const base = noterEnAttente(etat, c, t);
      const envois = planifier(base, c, t, SANS_RECAP, 'svav-prod');
      mails.push(...envois.map((x) => x.mail.sujet));
      etat = await executer(base, envois, async () => undefined, t, () => undefined);
    }
    expect(mails).toEqual(['[SVAV serveur] ⚠ Envois Gestion : 1 mail en attente depuis 31 min', '[SVAV serveur] ✅ Résolu : Envois Gestion : tout est parti']);
    expect(etat.problemes).toEqual({});
  });

  it('la sonde réelle lit la file en LECTURE SEULE et ne nomme la colonne de la 570 que si elle existe', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('app/lib/ops/surveillanceSysteme.ts', 'utf8').replace(/\s+/g, ' ');
    expect(src).toContain("to_regclass('public.gestion_envoi_file')");
    expect(src).toContain("column_name = 'prochaine_tentative_le'");
    expect(src).toContain("FROM gestion_envoi_file WHERE etat IN ('attente', 'en_cours')");
    expect(src).toContain('connecterLectureSeule(databaseUrl)');
    expect(/gestion_envoi_file[^;]*\b(UPDATE|INSERT|DELETE)\b/i.test(src)).toBe(false);
  });
});
