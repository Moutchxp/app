/**
 * ══ RELEVÉ DE NUIT — QUI INTERROGE LA BOÎTE PROFESSIONNELLE EN IMAP, ET QUAND (Arno, 14/12/2026) ══════════════════════════════════════
 * Module PUR : aucun fichier, aucun réseau, aucune base. Il lit trois relevés déjà faits en LECTURE SEULE et en tire un bilan.
 *
 * POURQUOI. Depuis la connexion gardée de la relève Gestion (9a42be69, en service le 13/12), le jour est propre ; la nuit (22 h → 10 h 30),
 * la connexion tombe toutes les 20 à 30 min et Gmail refuse de la rouvrir (« Account exceeded command or bandwidth limits »). Cette limite
 * est celle de la BOÎTE, tous logiciels confondus (docs/PLAN_CORRECTION_RELEVE_2026-12.md, § 6). La question : QUI d'autre interroge la
 * boîte la nuit, combien, et à quels moments.
 *
 * LES TROIS RELEVÉS (formats produits par `scripts/releve-nuit-boite.sh` et `scripts/releve-nuit-mail.sh`) :
 *   · le SERVEUR — lignes à onglets : `M` (méta), `J` (une ligne de journal d'un service, adresses déjà masquées), `R` (une ligne de
 *     releve_run : relève automatique, approfondie, à la main), `C` (une passe de capture des envoyés), `E` (une collecte impossible) ;
 *   · ce MAC — `M`, `A`/`L` (agents launchd de l'application), `X` (processus), `N` (connexions IMAP par programme), `P` (veille/réveil, pmset) ;
 *   · l'ÉCOUTE DE MAIL — par minute : commandes IMAP envoyées par Mail, connexions, connexions nouvelles, LOGOUT, refus, BYE, alertes, verbes.
 * Ce module ne conclut pas : il compte, range par nuit et par heure, et rapproche chaque refus de l'état du Mac à cet instant.
 */

/** La nuit étudiée : de 22 h 00 à 10 h 30, heure de Paris (le relevé de la relève du 14/12 : refus de 22 h à 10 h 30). */
export const NUIT = { debutHeure: 22, finHeure: 10, finMinute: 30 } as const;

/** Une étape de la veille dont la durée atteint ce seuil s'est très probablement connectée (TLS + authentification Gmail) ; sans IMAP, elle dure 0,0 à 0,2 s. */
export const SEUIL_ETAPE_CONNECTEE_S = 0.5;

export type Source =
  | 'gestion'             // la relève Gestion (svav-gestion-continu)
  | 'veille-releve'       // la veille : relève automatique (releve_run « planifie »)
  | 'veille-approfondie'  // la veille : relève approfondie (releve_run « approfondi »)
  | 'veille-precochage'   // la veille : pré-cochage « répondu » (dossier envoyés)
  | 'veille-capture'      // la veille : capture des envoyés hors outil (dossier envoyés)
  | 'veille'              // la veille : la connexion unique de la passe (journal « [veille] session IMAP ouverte », après le lot du 14/12)
  | 'web';                // le serveur web : relève à la main, boutons (releve_run autres déclencheurs, lignes « imap » du journal)

export const LIBELLE_SOURCE: Record<Source, string> = {
  gestion: 'relève Gestion',
  'veille-releve': 'veille › relève automatique',
  'veille-approfondie': 'veille › relève approfondie',
  'veille-precochage': 'veille › pré-cochage (envoyés)',
  'veille-capture': 'veille › capture des envoyés',
  veille: 'veille › connexion de la passe',
  web: 'serveur web (à la main)',
};
const ORDRE_SOURCES: Source[] = ['gestion', 'veille', 'veille-releve', 'veille-approfondie', 'veille-precochage', 'veille-capture', 'web'];

/** session = une session IMAP ouverte (ou tentée et aboutie) ; refus = Gmail a refusé (limite de la boîte) ; perte = connexion tombée ;
 *  echec = une autre erreur ; probable = étape dont la DURÉE laisse penser qu'elle s'est connectée (elle n'écrit rien quand elle réussit). */
export type Nature = 'session' | 'refus' | 'perte' | 'echec' | 'probable';
const NATURES: Nature[] = ['session', 'refus', 'perte', 'echec', 'probable'];

export interface Evenement { quand: Date; source: Source; nature: Nature }

/** Le type d'une erreur IMAP d'après son texte. Seule la limite de la boîte compte comme « refus ». PUR. */
export function natureErreur(texte: string): 'refus' | 'perte' | 'echec' {
  if (/exceeded command or bandwidth|Too many simultaneous connections/i.test(texte)) return 'refus';
  if (/NoConnection|connexion IMAP perdue|Connection not available|connexion fermée|ECONNRESET|ETIMEDOUT|ETIMEOUT|Socket timeout|EPIPE|socket hang up/i.test(texte)) return 'perte';
  return 'echec';
}

// ── L'heure de Paris ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const FORMAT_PARIS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Le jour (AAAA-MM-JJ), l'heure et la minute d'un instant, à Paris. PUR (indépendant du fuseau de la machine). */
export function enParis(d: Date): { jour: string; heure: number; minute: number } {
  const p: Record<string, string> = {};
  for (const x of FORMAT_PARIS.formatToParts(d)) p[x.type] = x.value;
  return { jour: `${p.year}-${p.month}-${p.day}`, heure: Number(p.hour) % 24, minute: Number(p.minute) };
}

/** L'instant d'une heure LÉGALE de Paris (« 2026-12-14 22:15 ») — le décalage (hiver/été) est celui de Paris à cet instant. PUR. */
export function depuisHeureParis(jour: string, heure: number, minute: number): Date {
  const voulu = Date.UTC(Number(jour.slice(0, 4)), Number(jour.slice(5, 7)) - 1, Number(jour.slice(8, 10)), heure, minute);
  let t = voulu - 3_600_000; // Paris est en avance d'une ou deux heures : deux corrections suffisent
  for (let i = 0; i < 2; i += 1) {
    const p = enParis(new Date(t));
    const lu = Date.UTC(Number(p.jour.slice(0, 4)), Number(p.jour.slice(5, 7)) - 1, Number(p.jour.slice(8, 10)), p.heure, p.minute);
    t += voulu - lu;
  }
  return new Date(t);
}

function jourPrecedent(jour: string): string {
  return new Date(Date.parse(`${jour}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/** La NUIT (désignée par le jour du soir : « 2026-12-13 » = nuit du 13 au 14) ou le JOUR d'un instant, et son heure à Paris. PUR. */
export function creneau(d: Date): { periode: 'nuit' | 'jour'; cle: string; heure: number } {
  const p = enParis(d);
  if (p.heure >= NUIT.debutHeure) return { periode: 'nuit', cle: p.jour, heure: p.heure };
  if (p.heure < NUIT.finHeure || (p.heure === NUIT.finHeure && p.minute < NUIT.finMinute)) return { periode: 'nuit', cle: jourPrecedent(p.jour), heure: p.heure };
  return { periode: 'jour', cle: p.jour, heure: p.heure };
}

/** Début et fin d'une nuit (désignée par le jour du soir). PUR. */
export function bornesNuit(cle: string): { debut: Date; fin: Date } {
  const lendemain = new Date(Date.parse(`${cle}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return { debut: depuisHeureParis(cle, NUIT.debutHeure, 0), fin: depuisHeureParis(lendemain, NUIT.finHeure, NUIT.finMinute) };
}

// ── Le relevé du SERVEUR ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface ReleveServeur {
  maintenant: Date | null;
  depuis: Date | null;
  revision: string;
  evenements: Evenement[];
  toursGestion: { quand: Date; ok: boolean }[];
  passesVeille: Date[];
  alertesSurveillance: Date[];
  collectesImpossibles: string[];
  lignesIllisibles: number;
}

function date(iso: string): Date | null {
  const d = new Date(iso.trim());
  return Number.isNaN(d.getTime()) ? null : d;
}

const TOUR_GESTION = /^\s*\[\d{4}-\d\d-\d\dT[\d:.]+Z\] (.*)$/;
const TOUR_ECHEC = /^.chec \d+ . nouvelle tentative dans \d+ s(?: . (.*))?$/;
const ETAPE_VEILLE = /^\[veille\] étape (\w+) : (\d+(?:\.\d+)?) s(.*)$/;

/** Lit le relevé du serveur (lignes à onglets, cf. en-tête). Une ligne illisible est comptée, jamais devinée. PUR. */
export function lireReleveServeur(texte: string): ReleveServeur {
  const r: ReleveServeur = {
    maintenant: null, depuis: null, revision: '', evenements: [], toursGestion: [], passesVeille: [], alertesSurveillance: [],
    collectesImpossibles: [], lignesIllisibles: 0,
  };
  // LA VEILLE, PASSE PAR PASSE. Avant la connexion unique (lot du 14/12/2026), chaque étape ouvrait sa session : on compte ses traces (releve_run,
  //   captures, échecs écrits, et le pré-cochage « probable »). Après, la passe écrit elle-même SA session (« ouverte », « non ouverte ») : c'est
  //   elle qu'on compte, une fois ; les traces des étapes de cette passe ne sont plus des sessions (elles empruntent la même) et sont écartées.
  let debutDeLaPasse: Date | null = null;
  let differesDeLaPasse: Evenement[] = [];   // probables et échecs d'étape : comptés seulement pour une passe d'AVANT
  let pertesDeLaPasse: Evenement[] = [];     // la connexion de la passe perdue : comptée seulement si elle avait été ouverte
  let passeOuverte = false;
  let passeRefusee = false;
  const passesUniques: { debut: Date; fin: Date }[] = [];
  const finDePasse = (fin: Date | null): void => {
    const nouvelle = passeOuverte || passeRefusee;
    if (!nouvelle) r.evenements.push(...differesDeLaPasse);
    if (passeOuverte && !passeRefusee) r.evenements.push(...pertesDeLaPasse.slice(0, 1));
    if (nouvelle && debutDeLaPasse !== null && fin !== null) passesUniques.push({ debut: debutDeLaPasse, fin });
    debutDeLaPasse = null; differesDeLaPasse = []; pertesDeLaPasse = []; passeOuverte = false; passeRefusee = false;
  };
  for (const brute of texte.split('\n')) {
    const ligne = brute.replace(/\r$/, '');
    if (ligne.trim() === '') continue;
    const c = ligne.split('\t');
    switch (c[0]) {
      case 'M': {
        if (c[1] === 'maintenant') r.maintenant = date(c[2] ?? '');
        else if (c[1] === 'depuis') r.depuis = date(c[2] ?? '');
        else if (c[1] === 'revision') r.revision = (c[2] ?? '').trim();
        break;
      }
      case 'E': r.collectesImpossibles.push(c.slice(1).join(' — ')); break;
      case 'J': {
        const quand = date(c[1] ?? '');
        const unite = c[2] ?? '';
        const msg = c.slice(3).join('\t');
        if (quand === null) { r.lignesIllisibles += 1; break; }
        if (unite === 'gestion') {
          if (/^connexion IMAP ouverte/.test(msg.trim())) { r.evenements.push({ quand, source: 'gestion', nature: 'session' }); break; }
          const t = TOUR_GESTION.exec(msg);
          if (t === null) break;
          if (/^(rien de nouveau|\d+ message\(s\) captur)/.test(t[1])) { r.toursGestion.push({ quand, ok: true }); break; }
          const e = TOUR_ECHEC.exec(t[1]);
          if (e !== null) {
            r.toursGestion.push({ quand, ok: false });
            r.evenements.push({ quand, source: 'gestion', nature: natureErreur(e[1] ?? '') });
          }
        } else if (unite === 'veille') {
          if (/^\[veille\] passe complète/.test(msg)) { r.passesVeille.push(quand); finDePasse(quand); break; }
          debutDeLaPasse = debutDeLaPasse ?? quand;
          if (/^\[veille\] session IMAP ouverte/.test(msg)) { r.evenements.push({ quand, source: 'veille', nature: 'session' }); passeOuverte = true; break; }
          const refus = /^\[veille\] session IMAP non ouverte[^:]*: (.*)$/.exec(msg);
          if (refus !== null) { r.evenements.push({ quand, source: 'veille', nature: natureErreur(refus[1]) }); passeRefusee = true; break; }
          if (/^\[imap\] connexion de la passe de veille — connexion IMAP perdue/.test(msg)) { pertesDeLaPasse.push({ quand, source: 'veille', nature: 'perte' }); break; }
          const m = /(pré-cochage « répondu »|capture des envoyés) — échec IMAP, passe abandonnée : (.*)$/.exec(msg);
          if (m !== null) {
            differesDeLaPasse.push({ quand, source: m[1].startsWith('pré') ? 'veille-precochage' : 'veille-capture', nature: natureErreur(m[2]) });
            break;
          }
          const s = ETAPE_VEILLE.exec(msg);
          if (s !== null && s[1] === 'preCochageRepondu' && !/en erreur/.test(s[3]) && Number(s[2]) >= SEUIL_ETAPE_CONNECTEE_S) {
            differesDeLaPasse.push({ quand, source: 'veille-precochage', nature: 'probable' });
          }
        } else if (unite === 'web') {
          r.evenements.push({ quand, source: 'web', nature: natureErreur(msg) });
        } else if (unite === 'surveillance') {
          if (/mail envoy/.test(msg)) r.alertesSurveillance.push(quand);
        }
        break;
      }
      case 'R': {
        // R  demarre  termine  declencheur  resultat  erreur — chaque ligne de releve_run est UNE tentative d'ouverture de session
        const quand = date(c[1] ?? '');
        const declencheur = (c[3] ?? '').trim();
        const resultat = (c[4] ?? '').trim();
        if (quand === null) { r.lignesIllisibles += 1; break; }
        if (resultat === 'ignore') break;
        const source: Source = declencheur === 'planifie' ? 'veille-releve' : declencheur === 'approfondi' ? 'veille-approfondie' : 'web';
        r.evenements.push({ quand, source, nature: resultat === 'ok' ? 'session' : resultat === 'erreur' ? natureErreur(c[5] ?? '') : 'echec' });
        break;
      }
      case 'C': {
        const quand = date(c[1] ?? '');
        if (quand === null) { r.lignesIllisibles += 1; break; }
        r.evenements.push({ quand, source: 'veille-capture', nature: 'session' });
        break;
      }
      default: r.lignesIllisibles += 1;
    }
  }
  finDePasse(null);
  // les traces d'étapes (releve_run, captures) d'une passe à connexion unique : ce ne sont pas des sessions — la passe a compté la sienne
  const dansPasseUnique = (d: Date): boolean => passesUniques.some((p) => d.getTime() >= p.debut.getTime() && d.getTime() <= p.fin.getTime());
  const SOURCES_DE_LA_PASSE: Source[] = ['veille-releve', 'veille-approfondie', 'veille-capture'];
  r.evenements = r.evenements.filter((e) => !(SOURCES_DE_LA_PASSE.includes(e.source) && dansPasseUnique(e.quand)));
  r.evenements.sort((a, b) => a.quand.getTime() - b.quand.getTime());
  return r;
}

// ── Le relevé de CE MAC ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type EtatMac = 'eveille' | 'maintenance' | 'veille';
export const LIBELLE_ETAT_MAC: Record<EtatMac | 'inconnu', string> = {
  eveille: 'éveillé', maintenance: 'réveil de maintenance', veille: 'en veille', inconnu: 'inconnu',
};

export interface ReleveMac {
  maintenant: Date | null;
  etats: { quand: Date; etat: EtatMac }[];
  agents: { label: string; active: string; charge: string }[];
  processus: { nom: string; nombre: number }[];
  connexions: { programme: string; google: number; autres: number }[];
  lignesIllisibles: number;
}

/** pmset : « Wake » = éveillé ; « DarkWake » = réveil de maintenance ; « Sleep » = veille, sauf « Entering DarkWake… » (maintenance). PUR. */
export function etatPmset(type: string, message: string): EtatMac | null {
  if (type === 'Wake') return 'eveille';
  if (type === 'DarkWake') return 'maintenance';
  if (type === 'Sleep') return /^Entering DarkWake/i.test(message.trim()) ? 'maintenance' : 'veille';
  return null;
}

export function lireReleveMac(texte: string): ReleveMac {
  const r: ReleveMac = { maintenant: null, etats: [], agents: [], processus: [], connexions: [], lignesIllisibles: 0 };
  const agents = new Map<string, { label: string; active: string; charge: string }>();
  const agent = (label: string) => agents.get(label) ?? agents.set(label, { label, active: '?', charge: '?' }).get(label)!;
  for (const brute of texte.split('\n')) {
    const ligne = brute.replace(/\r$/, '');
    if (ligne.trim() === '') continue;
    const c = ligne.split('\t');
    switch (c[0]) {
      case 'M': if (c[1] === 'maintenant') r.maintenant = date(c[2] ?? ''); break;
      case 'A': agent(c[1] ?? '?').active = (c[2] ?? '?').trim(); break;
      case 'L': agent(c[1] ?? '?').charge = (c[2] ?? '?').trim(); break;
      case 'X': r.processus.push({ nom: c[1] ?? '?', nombre: Number(c[2] ?? 0) || 0 }); break;
      case 'N': r.connexions.push({ programme: c[1] ?? '?', google: Number(c[2] ?? 0) || 0, autres: Number(c[3] ?? 0) || 0 }); break;
      case 'P': {
        const quand = date(c[1] ?? '');
        const etat = etatPmset((c[2] ?? '').trim(), c[3] ?? '');
        if (quand === null || etat === null) { r.lignesIllisibles += 1; break; }
        r.etats.push({ quand, etat });
        break;
      }
      default: r.lignesIllisibles += 1;
    }
  }
  r.agents = [...agents.values()];
  r.etats.sort((a, b) => a.quand.getTime() - b.quand.getTime());
  return r;
}

/** L'état du Mac à un instant : le dernier changement connu avant lui (« inconnu » avant l'historique ou après le relevé). PUR. */
export function etatMacA(mac: ReleveMac, quand: Date): EtatMac | 'inconnu' {
  if (mac.maintenant !== null && quand.getTime() > mac.maintenant.getTime()) return 'inconnu';
  let etat: EtatMac | 'inconnu' = 'inconnu';
  for (const e of mac.etats) { if (e.quand.getTime() > quand.getTime()) break; etat = e.etat; }
  return etat;
}

/** Minutes passées dans chaque état entre deux instants (bornés par l'historique et par l'heure du relevé). PUR. */
export function minutesParEtat(mac: ReleveMac, debut: Date, fin: Date): Record<EtatMac | 'inconnu', number> {
  const m: Record<EtatMac | 'inconnu', number> = { eveille: 0, maintenance: 0, veille: 0, inconnu: 0 };
  // l'heure du relevé coupe aussi : au-delà, l'état est inconnu (le Mac a pu changer d'état depuis)
  const coupures = [...mac.etats.map((e) => e.quand.getTime()), ...(mac.maintenant !== null ? [mac.maintenant.getTime()] : [])]
    .filter((t) => t > debut.getTime() && t < fin.getTime()).sort((a, b) => a - b);
  const points = [debut.getTime(), ...coupures, fin.getTime()];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const etat = mac.maintenant !== null && points[i] >= mac.maintenant.getTime() ? 'inconnu' : etatMacA(mac, new Date(points[i]));
    m[etat] += (points[i + 1] - points[i]) / 60_000;
  }
  return m;
}

// ── L'écoute de MAIL ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface MinuteMail {
  minute: Date; commandes: number; connexions: number; nouvelles: number; logout: number; refus: number; bye: number; alertes: number;
  verbes: Record<string, number>;
}

/** Lit un fichier de l'écoute de Mail (l'en-tête est sauté ; une ligne illisible est ignorée). La minute est l'heure LÉGALE de Paris. PUR. */
export function lireEcouteMail(texte: string): MinuteMail[] {
  const r: MinuteMail[] = [];
  for (const brute of texte.split('\n')) {
    const c = brute.replace(/\r$/, '').split('\t');
    const m = /^(\d{4}-\d\d-\d\d) (\d\d):(\d\d)$/.exec(c[0] ?? '');
    if (m === null) continue;
    const n = (i: number): number => Number(c[i] ?? 0) || 0;
    const verbes: Record<string, number> = {};
    for (const morceau of (c[8] ?? '').split(',')) {
      const v = /^(.+)=(\d+)$/.exec(morceau.trim());
      if (v !== null) verbes[v[1]] = (verbes[v[1]] ?? 0) + Number(v[2]);
    }
    r.push({ minute: depuisHeureParis(m[1], Number(m[2]), Number(m[3])), commandes: n(1), connexions: n(2), nouvelles: n(3), logout: n(4), refus: n(5), bye: n(6), alertes: n(7), verbes });
  }
  return r.sort((a, b) => a.minute.getTime() - b.minute.getTime());
}

// ── Le BILAN ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
type Compteurs = Record<Nature, number>;
const zero = (): Compteurs => ({ session: 0, refus: 0, perte: 0, echec: 0, probable: 0 });

interface Periode {
  periode: 'nuit' | 'jour';
  cle: string;
  parSource: Map<Source, Compteurs>;
  parHeure: Map<number, Map<Source, Compteurs>>;
  toursOk: number; toursKo: number; passesVeille: number; alertes: number;
  mail: { minutes: number; commandes: number; nouvelles: number; refus: number; bye: number; alertes: number; parHeure: Map<number, { commandes: number; nouvelles: number; refus: number }> };
}

function periodes(serveur: ReleveServeur | null, mail: MinuteMail[]): Map<string, Periode> {
  const p = new Map<string, Periode>();
  const prendre = (d: Date): { per: Periode; heure: number } => {
    const c = creneau(d);
    const k = `${c.periode}:${c.cle}`;
    if (!p.has(k)) {
      p.set(k, { periode: c.periode, cle: c.cle, parSource: new Map(), parHeure: new Map(), toursOk: 0, toursKo: 0, passesVeille: 0, alertes: 0,
        mail: { minutes: 0, commandes: 0, nouvelles: 0, refus: 0, bye: 0, alertes: 0, parHeure: new Map() } });
    }
    return { per: p.get(k)!, heure: c.heure };
  };
  for (const e of serveur?.evenements ?? []) {
    const { per, heure } = prendre(e.quand);
    const s = per.parSource.get(e.source) ?? per.parSource.set(e.source, zero()).get(e.source)!;
    s[e.nature] += 1;
    const h = per.parHeure.get(heure) ?? per.parHeure.set(heure, new Map()).get(heure)!;
    const sh = h.get(e.source) ?? h.set(e.source, zero()).get(e.source)!;
    sh[e.nature] += 1;
  }
  for (const t of serveur?.toursGestion ?? []) { const { per } = prendre(t.quand); if (t.ok) per.toursOk += 1; else per.toursKo += 1; }
  for (const q of serveur?.passesVeille ?? []) prendre(q).per.passesVeille += 1;
  for (const q of serveur?.alertesSurveillance ?? []) prendre(q).per.alertes += 1;
  for (const m of mail) {
    const { per, heure } = prendre(m.minute);
    per.mail.minutes += 1; per.mail.commandes += m.commandes; per.mail.nouvelles += m.nouvelles; per.mail.refus += m.refus;
    per.mail.bye += m.bye; per.mail.alertes += m.alertes;
    const h = per.mail.parHeure.get(heure) ?? per.mail.parHeure.set(heure, { commandes: 0, nouvelles: 0, refus: 0 }).get(heure)!;
    h.commandes += m.commandes; h.nouvelles += m.nouvelles; h.refus += m.refus;
  }
  return p;
}

const jjmm = (cle: string): string => `${cle.slice(8, 10)}/${cle.slice(5, 7)}`;
const lendemain = (cle: string): string => new Date(Date.parse(`${cle}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const hm = (d: Date): string => { const p = enParis(d); return `${jjmm(p.jour)} ${String(p.heure).padStart(2, '0')}h${String(p.minute).padStart(2, '0')}`; };
const duree = (min: number): string => { const t = Math.round(min); return `${Math.floor(t / 60)}h${String(t % 60).padStart(2, '0')}`; };
const HEURES_NUIT = [22, 23, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function ligneCompteurs(libelle: string, c: Compteurs): string {
  return `  ${libelle.padEnd(34)}${String(c.session).padStart(9)}${String(c.refus).padStart(7)}${String(c.perte).padStart(8)}${String(c.echec).padStart(8)}${String(c.probable).padStart(10)}`;
}

function resumeSources(m: Map<Source, Compteurs> | undefined, nature: Nature): string {
  if (m === undefined) return '';
  return ORDRE_SOURCES.filter((s) => (m.get(s)?.[nature] ?? 0) > 0).map((s) => `${LIBELLE_SOURCE[s]} ${m.get(s)![nature]}`).join(', ');
}

export interface EntreeRapport {
  serveur: ReleveServeur | null;
  mac: ReleveMac | null;
  mail: MinuteMail[];
  fichiers: { serveur?: string; mac?: string; mail: string[] };
}

/** Le bilan, en texte. Il compte et rapproche ; il ne conclut pas. PUR. */
export function composerRapport(e: EntreeRapport): string {
  const L: string[] = [];
  const { serveur, mac, mail } = e;
  L.push('RELEVÉ DE NUIT — QUI INTERROGE LA BOÎTE PROFESSIONNELLE EN IMAP, ET QUAND (lecture seule)');
  L.push(`nuit = ${NUIT.debutHeure}h00 → ${String(NUIT.finHeure).padStart(2, '0')}h${NUIT.finMinute}, heure de Paris ; jour = le reste`);
  L.push(serveur === null ? 'serveur : AUCUN relevé (lancer scripts/releve-nuit-boite.sh)'
    : `serveur : relevé du ${serveur.maintenant ? hm(serveur.maintenant) : '?'} (version ${serveur.revision || '?'}), depuis le ${serveur.depuis ? hm(serveur.depuis) : '?'}${e.fichiers.serveur ? ` — ${e.fichiers.serveur}` : ''}`);
  L.push(mac === null ? 'ce Mac : AUCUN relevé' : `ce Mac : relevé du ${mac.maintenant ? hm(mac.maintenant) : '?'}, historique de veille/réveil depuis le ${mac.etats[0] ? hm(mac.etats[0].quand) : '?'}`);
  L.push(mail.length === 0 ? 'écoute de Mail : aucune (scripts/releve-nuit-mail.sh, à lancer le soir)'
    : `écoute de Mail : ${mail.length} minute(s) notée(s), du ${hm(mail[0].minute)} au ${hm(mail[mail.length - 1].minute)} (${e.fichiers.mail.length} fichier(s))`);
  for (const x of serveur?.collectesImpossibles ?? []) L.push(`  ⚠ collecte impossible sur le serveur : ${x}`);
  if ((serveur?.lignesIllisibles ?? 0) + (mac?.lignesIllisibles ?? 0) > 0) L.push(`  (lignes illisibles ignorées : serveur ${serveur?.lignesIllisibles ?? 0}, Mac ${mac?.lignesIllisibles ?? 0})`);

  const per = periodes(serveur, mail);
  const nuits = [...per.values()].filter((p) => p.periode === 'nuit').sort((a, b) => a.cle.localeCompare(b.cle));
  const jours = [...per.values()].filter((p) => p.periode === 'jour').sort((a, b) => a.cle.localeCompare(b.cle));

  L.push('', '== 1. Par nuit : les sessions IMAP sur la boîte et ce qui a échoué, par logiciel');
  L.push(`  ${'source'.padEnd(34)}${'sessions'.padStart(9)}${'refus'.padStart(7)}${'pertes'.padStart(8)}${'échecs'.padStart(8)}${'probables'.padStart(10)}`);
  if (nuits.length === 0) L.push('  aucune nuit dans les relevés');
  for (const n of nuits) {
    const b = bornesNuit(n.cle);
    L.push(`  ── nuit du ${jjmm(n.cle)} au ${jjmm(lendemain(n.cle))}`);
    for (const s of ORDRE_SOURCES) { const c = n.parSource.get(s); if (c !== undefined) L.push(ligneCompteurs(LIBELLE_SOURCE[s], c)); }
    if (n.parSource.size === 0) L.push('  (aucun événement du serveur)');
    if (serveur !== null) L.push(`  relève Gestion : ${n.toursOk} tour(s) réussi(s), ${n.toursKo} en échec · veille : ${n.passesVeille} passe(s) · alertes de la surveillance : ${n.alertes}`);
    if (n.mail.minutes > 0) L.push(`  Mail (ce Mac) : ${n.mail.commandes} commande(s), ${n.mail.nouvelles} connexion(s) nouvelle(s), ${n.mail.refus} refus, ${n.mail.bye} BYE, ${n.mail.alertes} alerte(s) — sur ${n.mail.minutes} minute(s) écoutée(s)`);
    if (mac !== null) {
      const t = minutesParEtat(mac, b.debut, b.fin);
      L.push(`  le Mac : éveillé ${duree(t.eveille)}, réveils de maintenance ${duree(t.maintenance)}, en veille ${duree(t.veille)}${t.inconnu > 0 ? `, inconnu ${duree(t.inconnu)}` : ''}`);
    }
  }

  L.push('', '== 2. Heure par heure, les nuits : refus de Gmail par logiciel, sessions ouvertes, état du Mac, Mail');
  for (const n of nuits) {
    L.push(`  ── nuit du ${jjmm(n.cle)} au ${jjmm(lendemain(n.cle))}`);
    for (const h of HEURES_NUIT) {
      const parts: string[] = [];
      const refus = resumeSources(n.parHeure.get(h), 'refus');
      const sessions = resumeSources(n.parHeure.get(h), 'session');
      const pertes = resumeSources(n.parHeure.get(h), 'perte');
      if (refus !== '') parts.push(`refus : ${refus}`);
      if (pertes !== '') parts.push(`pertes : ${pertes}`);
      if (sessions !== '') parts.push(`sessions : ${sessions}`);
      const mh = n.mail.parHeure.get(h);
      if (mh !== undefined) parts.push(`Mail : ${mh.commandes} cmd, ${mh.nouvelles} conn. nouvelle(s)${mh.refus > 0 ? `, ${mh.refus} REFUS` : ''}`);
      if (mac !== null) {
        const jour = h >= NUIT.debutHeure ? n.cle : lendemain(n.cle);
        const debut = depuisHeureParis(jour, h, 0);
        const fin = h === NUIT.finHeure ? depuisHeureParis(jour, h, NUIT.finMinute)
          : h === 23 ? depuisHeureParis(lendemain(n.cle), 0, 0) : depuisHeureParis(jour, h + 1, 0);
        const t = minutesParEtat(mac, debut, fin);
        const etats = (['eveille', 'maintenance', 'veille', 'inconnu'] as const).filter((k) => t[k] >= 0.5).map((k) => `${LIBELLE_ETAT_MAC[k]} ${Math.round(t[k])} min`);
        parts.push(`Mac : ${etats.join(', ') || '—'}`);
      }
      L.push(`  ${String(h).padStart(2, '0')}h  ${parts.join(' · ') || '—'}`);
    }
  }

  L.push('', '== 3. Chaque refus de Gmail, et l\'état du Mac à cet instant');
  const refus = (serveur?.evenements ?? []).filter((x) => x.nature === 'refus');
  if (refus.length === 0) L.push('  aucun refus dans le relevé du serveur');
  else if (mac === null) L.push(`  ${refus.length} refus — état du Mac inconnu (aucun relevé du Mac)`);
  else {
    for (const periode of ['nuit', 'jour'] as const) {
      const ceux = refus.filter((x) => creneau(x.quand).periode === periode);
      const c: Record<EtatMac | 'inconnu', number> = { eveille: 0, maintenance: 0, veille: 0, inconnu: 0 };
      for (const x of ceux) c[etatMacA(mac, x.quand)] += 1;
      L.push(`  ${periode === 'nuit' ? 'la nuit' : 'le jour'} : ${ceux.length} refus — Mac éveillé ${c.eveille}, en réveil de maintenance ${c.maintenance}, en veille ${c.veille}, inconnu ${c.inconnu}`);
    }
    const derniers = refus.slice(-30);
    L.push(`  les ${derniers.length} derniers :`);
    for (const x of derniers) L.push(`    ${hm(x.quand)}  ${LIBELLE_SOURCE[x.source].padEnd(32)} Mac ${LIBELLE_ETAT_MAC[etatMacA(mac, x.quand)]}`);
  }

  L.push('', '== 4. Le jour, pour comparer (10h30 → 22h00)');
  if (jours.length === 0) L.push('  aucun jour dans les relevés');
  for (const j of jours) {
    L.push(`  ── ${jjmm(j.cle)}`);
    for (const s of ORDRE_SOURCES) { const c = j.parSource.get(s); if (c !== undefined) L.push(ligneCompteurs(LIBELLE_SOURCE[s], c)); }
    if (serveur !== null) L.push(`  relève Gestion : ${j.toursOk} tour(s) réussi(s), ${j.toursKo} en échec · veille : ${j.passesVeille} passe(s)`);
    if (j.mail.minutes > 0) L.push(`  Mail (ce Mac) : ${j.mail.commandes} commande(s), ${j.mail.nouvelles} connexion(s) nouvelle(s), ${j.mail.refus} refus — sur ${j.mail.minutes} minute(s)`);
  }

  if (mail.length > 0) {
    const verbes = new Map<string, number>();
    for (const m of mail) for (const [v, n] of Object.entries(m.verbes)) verbes.set(v, (verbes.get(v) ?? 0) + n);
    L.push('', '== 5. Mail (ce Mac) : les commandes envoyées à Gmail pendant l\'écoute, par nom');
    L.push(`  ${[...verbes.entries()].sort((a, b) => b[1] - a[1]).map(([v, n]) => `${v} ${n}`).join(' · ')}`);
    const refusMail = mail.filter((m) => m.refus > 0 || m.alertes > 0);
    L.push(`  minutes avec un refus ou une alerte pour Mail : ${refusMail.length}${refusMail.length > 0 ? ` (première : ${hm(refusMail[0].minute)})` : ''}`);
  }

  L.push('', '== 6. Ce Mac au moment du relevé');
  if (mac === null) L.push('  aucun relevé du Mac');
  else {
    for (const a of mac.agents) L.push(`  agent ${a.label} : ${a.active === 'disabled' ? 'désactivé' : a.active === 'enabled' ? 'ACTIVÉ' : a.active}, ${a.charge === 'charge' ? 'CHARGÉ' : a.charge === 'non-charge' ? 'non chargé' : a.charge}`);
    for (const x of mac.processus) L.push(`  processus « ${x.nom} » : ${x.nombre}`);
    if (mac.connexions.length === 0) L.push('  connexions IMAP (port 993) : aucune');
    for (const c of mac.connexions) L.push(`  connexions IMAP (port 993) de « ${c.programme} » : ${c.google} vers Google, ${c.autres} ailleurs`);
  }

  L.push('', '== 7. Ce que ce relevé ne voit pas');
  L.push('  · les autres appareils et logiciels branchés sur la boîte (téléphone, tablette, autre ordinateur) : Gmail, en bas à droite de la');
  L.push('    liste des messages, « Détails » (activité du compte) donne le type d\'accès (IMAP…), l\'adresse et l\'heure des derniers accès ;');
  L.push('  · la veille écrit sa session (« ouverte », « non ouverte » et sa raison) depuis la connexion unique (lot du 14/12/2026) ; AVANT, chaque étape avait la sienne,');
  L.push(`    et le pré-cochage n'écrivait rien quand il réussissait : « probable » = une étape d'au moins ${String(SEUIL_ETAPE_CONNECTEE_S).replace('.', ',')} s (sans IMAP : 0,0 à 0,2 s) ;`);
  L.push('    la capture des envoyés n\'inscrit que ses passes réussies ; la relève automatique et l\'approfondie, toutes leurs tentatives (releve_run) ;');
  L.push('    avant la connexion unique, la veille n\'écrivait d\'une erreur IMAP que « Command failed » : un refus y est compté en « échecs » ;');
  L.push('  · Mail ne dit pas QUEL compte il interroge (tous ses comptes Google sont comptés ensemble) ; Mac en veille, l\'écoute dort aussi.');
  return `${L.join('\n')}\n`;
}
