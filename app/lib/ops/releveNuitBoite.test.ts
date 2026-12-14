import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  bornesNuit, composerRapport, creneau, depuisHeureParis, enParis, etatMacA, etatPmset, lireEcouteMail, lireReleveMac, lireReleveServeur,
  minutesParEtat, natureErreur,
} from './releveNuitBoite';

/**
 * RELEVÉ DE NUIT (Arno, 14/12/2026) — qui interroge la boîte professionnelle en IMAP, et quand. Le module est PUR : on l'éprouve sur des
 * relevés écrits à la main, aux formats des deux scripts (scripts/releve-nuit-boite.sh, scripts/releve-nuit-mail.sh). Puis une GARDE sur
 * les scripts eux-mêmes : lecture seule partout, une seule commande ssh, rien sur le Bureau, rien qui change le sommeil du Mac.
 */

const SERVEUR = [
  'M\tmaintenant\t2026-12-15T09:00:00+01:00',
  'M\tdepuis\t2026-12-12T20:00:00+01:00',
  'M\trevision\t5f96cfc8',
  'J\t2026-12-14T23:10:00+01:00\tgestion\tconnexion IMAP ouverte (relève Gestion)',
  'J\t2026-12-14T23:11:00+01:00\tgestion\t[2026-12-14T22:11:00.000Z] rien de nouveau',
  'J\t2026-12-14T23:40:00+01:00\tgestion\t[2026-12-14T22:40:00.000Z] échec 1 — nouvelle tentative dans 30 s — Command failed (réponse du serveur : NO [ALERT] Account exceeded command or bandwidth limits. (Failure) ; code ALERT ; commande AUTHENTICATE)',
  'J\t2026-12-14T23:41:00+01:00\tgestion\t[2026-12-14T22:41:00.000Z] échec 2 — nouvelle tentative dans 60 s — Connection not available (NoConnection)',
  'J\t2026-12-14T23:12:00+01:00\tgestion\tspam et corbeille relus',
  // passe 1 (avant la connexion unique) : pré-cochage de 0,9 s → « probable »
  'J\t2026-12-14T23:15:00+01:00\tveille\t[veille] étape preCochageRepondu : 0.9 s',
  'J\t2026-12-14T23:15:30+01:00\tveille\t[veille] passe complète : 31.0 s',
  // passe 2 : pré-cochage sans connexion (0,0 s), capture en échec sans réponse du serveur
  'J\t2026-12-14T23:30:00+01:00\tveille\t[veille] étape preCochageRepondu : 0.0 s',
  'J\t2026-12-14T23:30:10+01:00\tveille\t[veille] capture des envoyés — échec IMAP, passe abandonnée : Command failed',
  'J\t2026-12-14T23:30:20+01:00\tveille\t[veille] passe complète : 12.0 s',
  // passe 3 (après la connexion unique) : la session est écrite ; la durée du pré-cochage ne compte plus
  'J\t2026-12-15T00:00:05+01:00\tveille\t[veille] session IMAP ouverte — une seule pour toute la passe',
  'J\t2026-12-15T00:00:06+01:00\tveille\t[veille] étape preCochageRepondu : 0.7 s',
  'J\t2026-12-15T00:00:30+01:00\tveille\t[veille] passe complète : 25.0 s',
  'J\t2026-12-15T01:00:00+01:00\tweb\t[imap] relève automatique — Connection not available',
  'J\t2026-12-15T01:05:00+01:00\tsurveillance\tmail envoyé : Relève Gestion : aucune passe réussie depuis 12 min',
  'R\t2026-12-14T22:15:00Z\t2026-12-14T22:15:20Z\tplanifie\tok\t',
  'R\t2026-12-14T22:45:00Z\t2026-12-14T22:45:02Z\tplanifie\terreur\tCommand failed (NO Account exceeded command or bandwidth limits.)',
  'R\t2026-12-14T23:00:00Z\t-\tapprofondi\ten_cours\t',
  'R\t2026-12-14T23:05:00Z\t2026-12-14T23:05:01Z\tplanifie\tignore\t',
  'R\t2026-12-15T08:00:00Z\t2026-12-15T08:00:05Z\tmanuel\tok\t',
  'C\t2026-12-14T22:15:25Z\tok',
  'E\tbase\t[code 1] psql: erreur',
  'X\tligne inconnue',
  'M\tfin\tok',
].join('\n');

const MAC = [
  'M\tmaintenant\t2026-12-15T09:00:00+01:00',
  'A\tcom.sansvisavis.veille\tdisabled',
  'L\tcom.sansvisavis.veille\tnon-charge',
  'X\tMail\t1',
  'N\tMail\t2\t0',
  "P\t2026-12-14T21:00:00+01:00\tWake\tWake from Deep Idle [CDNVA] : due to lid",
  "P\t2026-12-14T23:00:00+01:00\tSleep\tEntering DarkWake state due to 'Clamshell Sleep'",
  "P\t2026-12-14T23:00:05+01:00\tSleep\tEntering Sleep state due to 'Clamshell Sleep'",
  'P\t2026-12-15T01:00:00+01:00\tDarkWake\tDarkWake from Deep Idle [CDNP]',
  "P\t2026-12-15T01:01:00+01:00\tSleep\tEntering Sleep state due to 'Maintenance Sleep'",
  'P\t2026-12-15T08:00:00+01:00\tWake\tWake from Deep Idle [CDNVA]',
].join('\n');

const MAIL = [
  'minute\tcommandes\tconnexions\tnouvelles\tlogout\trefus\tbye\talertes\tverbes',
  '2026-12-14 22:15\t61\t1\t1\t1\t0\t0\t0\tSTATUS=53,UID FETCH=3,SELECT=3,LOGOUT=1,CLOSE=1',
  '2026-12-15 03:10\t4\t1\t1\t0\t1\t0\t1\tLOGIN=1,CAPABILITY=3',
  'ligne cassée',
].join('\n');

describe('l’heure de Paris — la nuit va de 22h00 à 10h30, et elle porte le nom du soir', () => {
  it('l’hiver (UTC+1) et l’été (UTC+2)', () => {
    expect(enParis(new Date('2026-12-14T21:59:00Z'))).toEqual({ jour: '2026-12-14', heure: 22, minute: 59 });
    expect(enParis(new Date('2026-07-01T20:00:00Z'))).toEqual({ jour: '2026-07-01', heure: 22, minute: 0 });
    expect(depuisHeureParis('2026-12-14', 22, 15).toISOString()).toBe('2026-12-14T21:15:00.000Z');
    expect(depuisHeureParis('2026-07-01', 22, 0).toISOString()).toBe('2026-07-01T20:00:00.000Z');
  });
  it('le jour du passage à l’heure d’été (29/03/2026, 2h → 3h) : avant et après', () => {
    expect(depuisHeureParis('2026-03-29', 1, 30).toISOString()).toBe('2026-03-29T00:30:00.000Z');
    expect(depuisHeureParis('2026-03-29', 4, 0).toISOString()).toBe('2026-03-29T02:00:00.000Z');
  });
  it('22h59 → nuit du soir même ; 10h29 → nuit de la veille ; 10h30 → le jour', () => {
    expect(creneau(new Date('2026-12-14T21:59:00Z'))).toEqual({ periode: 'nuit', cle: '2026-12-14', heure: 22 });
    expect(creneau(new Date('2026-12-15T09:29:00Z'))).toEqual({ periode: 'nuit', cle: '2026-12-14', heure: 10 });
    expect(creneau(new Date('2026-12-15T09:30:00Z'))).toEqual({ periode: 'jour', cle: '2026-12-15', heure: 10 });
    expect(creneau(new Date('2026-12-14T23:30:00Z'))).toEqual({ periode: 'nuit', cle: '2026-12-14', heure: 0 });
  });
  it('les bornes d’une nuit', () => {
    const b = bornesNuit('2026-12-14');
    expect(b.debut.toISOString()).toBe('2026-12-14T21:00:00.000Z');
    expect(b.fin.toISOString()).toBe('2026-12-15T09:30:00.000Z');
  });
});

describe('le type d’une erreur IMAP — seule la limite de la boîte est un « refus »', () => {
  it('refus : la limite de la boîte, ou trop de connexions simultanées', () => {
    expect(natureErreur('Command failed (réponse du serveur : NO [ALERT] Account exceeded command or bandwidth limits. (Failure) ; code ALERT ; commande AUTHENTICATE)')).toBe('refus');
    expect(natureErreur('NO [ALERT] Too many simultaneous connections. (Failure)')).toBe('refus');
  });
  it('perte : la connexion est tombée ; échec : tout le reste — dont « Command failed » sans la réponse du serveur', () => {
    expect(natureErreur('Connection not available (NoConnection)')).toBe('perte');
    expect(natureErreur('relève automatique — connexion IMAP perdue : read ECONNRESET')).toBe('perte');
    expect(natureErreur('Command failed')).toBe('echec');
  });
});

describe('le relevé du SERVEUR', () => {
  const r = lireReleveServeur(SERVEUR);
  const compte = (source: string, nature: string) => r.evenements.filter((e) => e.source === source && e.nature === nature).length;

  it('les méta, et ce qui n’a pas pu être lu (compté, jamais deviné)', () => {
    expect(r.maintenant?.toISOString()).toBe('2026-12-15T08:00:00.000Z');
    expect(r.depuis?.toISOString()).toBe('2026-12-12T19:00:00.000Z');
    expect(r.revision).toBe('5f96cfc8');
    expect(r.collectesImpossibles).toEqual(['base — [code 1] psql: erreur']);
    expect(r.lignesIllisibles).toBe(1);
  });
  it('la relève Gestion : ses ouvertures de session, ses tours, et le type de chaque échec', () => {
    expect(compte('gestion', 'session')).toBe(1);
    expect(compte('gestion', 'refus')).toBe(1);
    expect(compte('gestion', 'perte')).toBe(1);
    expect(r.toursGestion.map((t) => t.ok)).toEqual([true, false, false]);
  });
  it('la veille : « probable » seulement pour une passe d’AVANT la connexion unique ; après, la session écrite compte, une fois', () => {
    expect(compte('veille-precochage', 'probable')).toBe(1); // la passe 1 (0,9 s) ; ni la passe 2 (0,0 s) ni la passe 3 (session écrite)
    expect(compte('veille', 'session')).toBe(1);
    expect(compte('veille-capture', 'echec')).toBe(1);       // « Command failed » sans réponse du serveur : ni refus ni perte
    expect(r.passesVeille).toHaveLength(3);
  });
  it('releve_run : une ligne = une tentative ; « ignore » ne compte pas ; à la main = serveur web', () => {
    expect(compte('veille-releve', 'session')).toBe(1);
    expect(compte('veille-releve', 'refus')).toBe(1);
    expect(compte('veille-approfondie', 'echec')).toBe(1);   // restée « en_cours » : le processus n'a pas fini
    expect(compte('web', 'session')).toBe(1);
    expect(compte('veille-capture', 'session')).toBe(1);     // une passe de capture inscrite
    expect(compte('web', 'perte')).toBe(1);                  // la ligne « imap » du serveur web
  });
  it('la surveillance : ses mails comptés ; les événements sont rangés dans l’ordre du temps', () => {
    expect(r.alertesSurveillance).toHaveLength(1);
    const t = r.evenements.map((e) => e.quand.getTime());
    expect([...t].sort((a, b) => a - b)).toEqual(t);
  });
});

describe('la veille APRÈS la connexion unique (14/12/2026) : la session de la passe compte une fois ; les traces de ses étapes, non', () => {
  const r = lireReleveServeur([
    // passe A : Gmail refuse la session de la passe ; les étapes suivantes échouent avec la même erreur, sans nouvelle tentative
    'J\t2026-12-16T02:00:00+01:00\tveille\t[veille] étape releveAuto : début',
    'J\t2026-12-16T02:00:01+01:00\tveille\t[veille] session IMAP non ouverte — aucune nouvelle tentative avant la passe suivante : Command failed (réponse du serveur : NO [ALERT] Account exceeded command or bandwidth limits. (Failure) ; code ALERT ; commande AUTHENTICATE)',
    'J\t2026-12-16T02:00:01+01:00\tveille\t[imap] connexion de la passe de veille — connexion IMAP perdue (NoConnection) : connexion fermée par le serveur',
    'J\t2026-12-16T02:00:09+01:00\tveille\t[veille] pré-cochage « répondu » — échec IMAP, passe abandonnée : Command failed',
    'J\t2026-12-16T02:00:10+01:00\tveille\t[veille] capture des envoyés — échec IMAP, passe abandonnée : Command failed',
    'J\t2026-12-16T02:00:30+01:00\tveille\t[veille] passe complète : 30.0 s',
    // passe B : la session s'ouvre, puis la connexion tombe en cours de passe (une perte, une fois)
    'J\t2026-12-16T02:15:00+01:00\tveille\t[veille] étape releveAuto : début',
    'J\t2026-12-16T02:15:01+01:00\tveille\t[veille] session IMAP ouverte — une seule pour toute la passe (relève, approfondie, envoyés)',
    'J\t2026-12-16T02:15:20+01:00\tveille\t[imap] connexion de la passe de veille — connexion IMAP perdue (ECONNRESET) : read ECONNRESET',
    'J\t2026-12-16T02:15:21+01:00\tveille\t[veille] étape preCochageRepondu : 1.2 s',
    'J\t2026-12-16T02:15:30+01:00\tveille\t[veille] session IMAP de la passe fermée',
    'J\t2026-12-16T02:15:31+01:00\tveille\t[veille] passe complète : 31.0 s',
    // releve_run et captures : DANS une passe à connexion unique → écartés ; HORS passe (bouton) → gardés
    'R\t2026-12-16T01:00:02Z\t2026-12-16T01:00:03Z\tplanifie\terreur\tCommand failed',
    'R\t2026-12-16T01:15:05Z\t2026-12-16T01:15:15Z\tplanifie\tok\t',
    'C\t2026-12-16T01:15:25Z\tok',
    'R\t2026-12-16T01:40:00Z\t2026-12-16T01:40:05Z\tmanuel\tok\t',
  ].join('\n'));
  const compte = (source: string, nature: string) => r.evenements.filter((e) => e.source === source && e.nature === nature).length;

  it('le refus de la passe : UN refus (sa réponse de Gmail), et ni la perte qui le suit, ni les échecs des étapes qui suivent', () => {
    expect(compte('veille', 'refus')).toBe(1);
    expect(compte('veille-precochage', 'echec')).toBe(0);
    expect(compte('veille-capture', 'echec')).toBe(0);
  });
  it('la session ouverte puis perdue : une session, une perte ; le pré-cochage n’est plus « probable »', () => {
    expect(compte('veille', 'session')).toBe(1);
    expect(compte('veille', 'perte')).toBe(1);
    expect(compte('veille-precochage', 'probable')).toBe(0);
  });
  it('releve_run et captures d’une passe à connexion unique ne sont pas des sessions ; la relève à la main, si', () => {
    expect(compte('veille-releve', 'echec') + compte('veille-releve', 'session')).toBe(0);
    expect(compte('veille-capture', 'session')).toBe(0);
    expect(compte('web', 'session')).toBe(1);
  });
});

describe('le relevé de CE MAC — l’état à chaque instant, d’après pmset', () => {
  const mac = lireReleveMac(MAC);
  it('pmset : Wake = éveillé, DarkWake = maintenance, « Entering DarkWake » = maintenance, Sleep = veille, le reste ignoré', () => {
    expect(etatPmset('Wake', 'Wake from Deep Idle')).toBe('eveille');
    expect(etatPmset('DarkWake', 'DarkWake from Deep Idle')).toBe('maintenance');
    expect(etatPmset('Sleep', "Entering DarkWake state due to 'Clamshell Sleep'")).toBe('maintenance');
    expect(etatPmset('Sleep', "Entering Sleep state due to 'Maintenance Sleep'")).toBe('veille');
    expect(etatPmset('Wake Requests', '[*process=dasd]')).toBeNull();
  });
  it('les agents, les processus, les connexions', () => {
    expect(mac.agents).toEqual([{ label: 'com.sansvisavis.veille', active: 'disabled', charge: 'non-charge' }]);
    expect(mac.processus).toEqual([{ nom: 'Mail', nombre: 1 }]);
    expect(mac.connexions).toEqual([{ programme: 'Mail', google: 2, autres: 0 }]);
  });
  it('l’état à un instant ; « inconnu » avant l’historique et après le relevé', () => {
    const a = (iso: string) => etatMacA(mac, new Date(iso));
    expect(a('2026-12-14T22:30:00+01:00')).toBe('eveille');
    expect(a('2026-12-14T23:00:02+01:00')).toBe('maintenance');
    expect(a('2026-12-14T23:30:00+01:00')).toBe('veille');
    expect(a('2026-12-15T01:00:30+01:00')).toBe('maintenance');
    expect(a('2026-12-15T08:30:00+01:00')).toBe('eveille');
    expect(a('2026-12-14T20:00:00+01:00')).toBe('inconnu');
    expect(a('2026-12-15T09:30:00+01:00')).toBe('inconnu');
  });
  it('les minutes de chaque état sur une nuit : 12 h 30 en tout', () => {
    const b = bornesNuit('2026-12-14');
    const t = minutesParEtat(mac, b.debut, b.fin);
    expect(t.eveille).toBeCloseTo(120, 6);
    expect(t.maintenance).toBeCloseTo(1 + 5 / 60, 6);
    expect(t.inconnu).toBeCloseTo(90, 6);
    expect(t.eveille + t.maintenance + t.veille + t.inconnu).toBeCloseTo(750, 6);
  });
});

describe('l’écoute de MAIL', () => {
  it('une ligne par minute, l’heure légale de Paris, les verbes (« UID FETCH » compris) ; l’en-tête et une ligne cassée sont sautés', () => {
    const m = lireEcouteMail(MAIL);
    expect(m).toHaveLength(2);
    expect(m[0].minute.toISOString()).toBe('2026-12-14T21:15:00.000Z');
    expect(m[0].verbes).toEqual({ STATUS: 53, 'UID FETCH': 3, SELECT: 3, LOGOUT: 1, CLOSE: 1 });
    expect(m[1]).toMatchObject({ commandes: 4, nouvelles: 1, refus: 1, alertes: 1 });
  });
});

describe('le BILAN', () => {
  const rapport = composerRapport({
    serveur: lireReleveServeur(SERVEUR), mac: lireReleveMac(MAC), mail: lireEcouteMail(MAIL),
    fichiers: { serveur: 'serveur.tsv', mac: 'mac.tsv', mail: ['mail.tsv'] },
  });
  it('par nuit et par logiciel : sessions, refus, pertes, échecs, probables', () => {
    expect(rapport).toContain('── nuit du 14/12 au 15/12');
    expect(rapport).toMatch(/relève Gestion\s+1\s+1\s+1\s+0\s+0/);
    expect(rapport).toMatch(/veille › relève automatique\s+1\s+1\s+0\s+0\s+0/);
    expect(rapport).toMatch(/veille › pré-cochage \(envoyés\)\s+0\s+0\s+0\s+0\s+1/);
    expect(rapport).toContain('relève Gestion : 1 tour(s) réussi(s), 2 en échec · veille : 3 passe(s) · alertes de la surveillance : 1');
    expect(rapport).toContain('Mail (ce Mac) : 65 commande(s), 2 connexion(s) nouvelle(s), 1 refus');
    expect(rapport).toContain('le Mac : éveillé 2h00, réveils de maintenance 0h01, en veille 8h59, inconnu 1h30');
  });
  it('heure par heure : Mail et l’état du Mac', () => {
    expect(rapport).toMatch(/22h {2}.*Mail : 61 cmd, 1 conn\. nouvelle\(s\).*Mac : éveillé 60 min/);
    expect(rapport).toMatch(/03h {2}.*Mail : 4 cmd, 1 conn\. nouvelle\(s\), 1 REFUS/);
    expect(rapport).toMatch(/23h {2}refus : relève Gestion 1, veille › relève automatique 1/);
  });
  it('chaque refus rapproché de l’état du Mac', () => {
    expect(rapport).toContain('la nuit : 2 refus — Mac éveillé 0, en réveil de maintenance 0, en veille 2, inconnu 0');
  });
  it('ce qu’il ne voit pas est écrit ; sans aucun relevé, il le dit sans échouer', () => {
    expect(rapport).toContain('Ce que ce relevé ne voit pas');
    const vide = composerRapport({ serveur: null, mac: null, mail: [], fichiers: { mail: [] } });
    expect(vide).toContain('serveur : AUCUN relevé');
    expect(vide).toContain('aucune nuit dans les relevés');
  });
});

describe('🔴 GARDE — les deux scripts du relevé sont en LECTURE SEULE', () => {
  const sansCommentaires = (f: string) => readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  const boite = sansCommentaires('scripts/releve-nuit-boite.sh');
  const mail = sansCommentaires('scripts/releve-nuit-mail.sh');

  it('le serveur : UNE seule commande ssh, non interactive ; la base en lecture seule ; rien n’est démarré, arrêté ni écrit', () => {
    expect(boite.match(/\bssh\s+-/g)).toHaveLength(1);
    expect(boite).toContain('ssh -o BatchMode=yes');
    expect(boite).toContain('PGOPTIONS=-c default_transaction_read_only=on');
    expect(boite).not.toMatch(/\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP|ALTER|CREATE|GRANT)\b/);
    expect(boite).not.toMatch(/systemctl\s+(start|stop|restart|reload|enable|disable|kill)|launchctl\s+(load|unload|bootstrap|bootout|kickstart|enable|disable)|\bkill\b/);
    expect(boite).not.toMatch(/\.env\b|svav\.conf/); // aucun fichier de réglages lu : aucun secret ne peut sortir
  });
  it('l’écoute de Mail : aucune commande sur le serveur, aucun réglage du Mac touché (sommeil compris), bornée dans le temps', () => {
    expect(mail).not.toMatch(/\bssh\b|\bsudo\b|caffeinate|pmset\s+-a|systemsetup|defaults\s+write/);
    expect(mail).toContain('log stream');
    expect(mail).toContain('alarm shift');
  });
  it('rien sur le Bureau : tout va dans .captures/releve-nuit-boite/', () => {
    for (const s of [boite, mail]) {
      expect(s).not.toMatch(/Desktop|Bureau/);
      expect(s).toContain('.captures/releve-nuit-boite');
    }
  });
});
