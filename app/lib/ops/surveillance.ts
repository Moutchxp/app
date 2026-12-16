/**
 * ══ SURVEILLANCE DU SERVEUR — ÊTRE PRÉVENU PAR MAIL (lot SURVEILLANCE DU SERVEUR, 14/10/2026) ═══════════════════════════
 *
 * Toutes les 5 minutes (svav-surveillance.timer), on OBSERVE le serveur et l'on prévient Arno par mail :
 *   1. services essentiels actifs (svav-next, svav-minio, caddy, postgresql) ; les automatismes de deploy/systemd/
 *      (relève Gestion, veille, empreintes Drive, statistiques) SEULEMENT s'ils sont installés ET activés — un
 *      automatisme absent ou non activé n'est pas une alerte (ils sont volontairement éteints avant la bascule) ;
 *      toute unité svav-* en échec ;
 *   2. le site répond 200 en moins de 10 s ; son certificat https vaut encore plus de 20 jours
 *      (réglable ; sinon UN mail par jour, décompte recalculé, et « résolu » au renouvellement) ;
 *   3. la dernière sauvegarde locale (…/sauvegardes/<x>/TERMINEE) et la dernière svav-*.tar.zst.age de l'espace OVH
 *      (Roubaix) ont moins de 26 h ; l'espace OVH est monté ;
 *   4. disque / et espace OVH remplis à 85 % au plus ;
 *   5. PostgreSQL répond ; si la relève Gestion est activée, elle a une passe réussie de moins de 10 min.
 * Et, appelée par OnFailure= des unités svav-* (svav-alerte@.service), un mail IMMÉDIAT à l'échec d'une unité, avec les
 * 30 dernières lignes de son journal — au 3e échec CONSÉCUTIF pour une unité déclenchée par un minuteur (05/12/2026).
 *   6. (05/12/2026) si la veille est activée, DiDo (Sitadel) injoignable depuis plus de 24 h : un mail, un « de nouveau joignable ».
 *
 * ANTI-AVALANCHE : un mail à l'apparition d'un problème, un rappel toutes les 6 h tant qu'il dure, un mail « résolu »
 * quand il disparaît ; les événements d'une même passe partent dans UN seul mail. Récapitulatif quotidien à 8 h (réglage,
 * activé par défaut). L'état tient dans un petit fichier JSON (un problème n'y entre qu'une fois son mail PARTI).
 * Si l'envoi échoue : écrit dans le journal système, puis plus aucun essai pendant 30 min — jamais de boucle d'échec, et
 * jamais de mail sur l'échec d'un mail.
 *
 * 🔒 LA SURVEILLANCE NE CORRIGE RIEN : elle ne redémarre aucun service, n'écrit jamais en base (connexion en lecture
 * seule, `default_transaction_read_only`). Ce module est PUR : horloge, système et transport sont INJECTÉS (tests sans
 * réseau ni envoi) ; les sondes réelles sont dans `surveillanceSysteme.ts`.
 */

import { MARQUE_SOURCE_INDISPONIBLE } from '../sitadel/sourceExterieure';
import { estDeNuit, heureLisible, prochaineReleveDeNuit, type ReglageNuit } from '../gestion/rythmeNuit';
import { attenteApresEchecS } from '../gestion/releveContinue';

// ── Réglages et seuils ─────────────────────────────────────────────────────────────────────────────────────────────

export const SEUILS = {
  siteDelaiMs: 10_000,
  sauvegardeHeuresMax: 26,
  disqueMax: 0.85,
  /** LE JOUR : 10 min sans passe réussie. La relève réessaie au plus toutes les 5 min (16/12/2026) : dix minutes, c'est au moins deux échecs d'affilée. */
  releveMinutesMax: 10,
  /**
   * 🔴🔴 (Arno, 16/12/2026) LA NUIT (rythme de nuit, 562 : une relève toutes les 30 min) : 65 min — DEUX créneaux manqués (un seul créneau refusé fait un
   * trou de 60 min, et la nuit la relève ne réessaie qu'au créneau suivant : on ne réveille pas Arno pour un créneau). « Nuit : seuil 65 min » (réponse
   * d'Arno du 16/12, 23h20, à la proposition 45 / 65). Remplace la tolérance du 15/12 (10 + 2 × 30 = 70 min).
   */
  releveNuitMinutesMax: 65,
  /**
   * 🔴🔴 (Arno, 16/12/2026) « seuil 10 min le jour » : le mail part au PREMIER contrôle qui voit le retard. La marge de confirmation du 04/12 (10 min de plus,
   * contre les passes lentes isolées) est retirée : avec des tentatives toutes les 5 min au plus, dix minutes sans passe réussie ne sont plus une passe lente,
   * c'est une panne qui commence. 0 = sans marge.
   */
  releveConfirmationMinutes: 0,
  /**
   * 🔴🔴 (Arno, 16/12/2026) « “Résolu” envoyé dès la première passe réussie (plus 30 min d'attente) ». Les 30 min de stabilité du 04/12 sont retirées : une
   * panne qui revient fait un nouveau « ⚠ » puis un nouveau « ✅ » — c'est ce qui est demandé. 0 = aussitôt.
   */
  releveResolutionMinutes: 0,
  rappelHeures: 6,
  echecEnvoiAttenteMinutes: 30,
  /**
   * 🔴🔴 (Arno, 05/12/2026) UNITÉS DÉCLENCHÉES PAR UN MINUTEUR (svav-veille.service et ses semblables, reconnues par `TriggeredBy=…timer`) :
   * le mail « ⚠ Échec » ne part qu'au 3e échec CONSÉCUTIF, puis UN seul « ✅ Résolu » quand l'unité RÉUSSIT de nouveau (une passe qui
   * redémarre ne suffit pas). Le contrôle reste affiché dès le 1er échec. Les services permanents gardent l'alerte immédiate.
   */
  echecsMinuteesAvantMail: 3,
  /**
   * 🔴🔴 (Arno, 05/12/2026) DiDo (Sitadel) injoignable sans interruption depuis plus de N heures → UN mail ; UN « DiDo de nouveau
   * joignable » au retour ; aucun rappel entre les deux. Compté sur `veille_run` (passes marquées `MARQUE_SOURCE_INDISPONIBLE`).
   */
  didoIndisponibleHeures: 24,
  /**
   * 🔴🔴 (Arno, 16/12/2026, 21h36) LES ENVOIS DE LA BOÎTE GESTION : « si un mail est en attente depuis plus de 30 min, mail d'alerte à a.jorel@sansvisavis.com
   * avec la cause ». Un envoi dont une tentative a échoué n'est plus remis en brouillon : il reste en file et repart tout seul (5 s, 20 s, 60 s, puis 2 min) —
   * c'est l'ATTENTE qui fait l'alerte, pas l'échec. Par la surveillance (SMTP, toutes les 5 min), donc par un AUTRE canal que celui qui est en panne.
   */
  envoisAttenteMinutes: 30,
} as const;

/** Clé d'état de l'indisponibilité prolongée de DiDo. */
export const CLE_DIDO = 'source-dido';
/** (16/12/2026) Clé d'état des mails de la boîte Gestion en attente d'envoi. */
export const CLE_ENVOIS = 'envois-attente';

/** Toujours actifs sur le serveur. Un service arrêté est une alerte. */
export const SERVICES_ESSENTIELS = ['svav-next.service', 'svav-minio.service', 'caddy.service', 'postgresql.service'] as const;

/** Automatismes de deploy/systemd/ : surveillés SEULEMENT s'ils sont installés et activés. */
export const AUTOMATISMES: readonly { nom: string; unite: string }[] = [
  { nom: 'Relève Gestion', unite: 'svav-gestion-continu.service' },
  { nom: 'Veille', unite: 'svav-veille.timer' },
  { nom: 'Empreintes Drive', unite: 'svav-drive-empreintes.timer' },
  { nom: 'Statistiques', unite: 'svav-analytics-maintenance.timer' },
];
export const UNITE_RELEVE = 'svav-gestion-continu.service';

export const PREFIXE_OBJET = '[SVAV serveur]';
export const FUSEAU = 'Europe/Paris';

export interface Reglages {
  destinataire: string;
  urlSite: string;
  dossierSauvegardesLocales: string;
  pointOvh: string;
  recapQuotidien: boolean;
  recapHeure: number;
  /** Alerte du certificat https à partir de N jours restants (SURVEILLANCE_CERT_JOURS). */
  certJours: number;
  /** Rappel du certificat tous les N jours civils (SURVEILLANCE_CERT_RAPPEL_JOURS ; 1 = un mail par jour). */
  certRappelJours: number;
}

export const REGLAGES_DEFAUT: Reglages = {
  destinataire: 'a.jorel@sansvisavis.com',
  urlSite: 'https://authentification.sansvisavis.com/',
  dossierSauvegardesLocales: '/home/ubuntu/sauvegardes',
  pointOvh: '/mnt/svav-ovh',
  recapQuotidien: true,
  recapHeure: 8,
  certJours: 20,
  certRappelJours: 1,
};

/** Réglages lus dans l'environnement (`.env`), avec repli sûr sur les défauts. PUR. */
export function lireReglages(env: Record<string, string | undefined>): Reglages {
  const txt = (cle: string, defaut: string) => (env[cle] ?? '').trim() || defaut;
  const heure = Number((env.SURVEILLANCE_RECAP_HEURE ?? '').trim());
  const recap = (env.SURVEILLANCE_RECAP ?? '').trim().toLowerCase();
  const entier = (cle: string, min: number, max: number, defaut: number) => {
    const brut = (env[cle] ?? '').trim();
    const n = Number(brut);
    return brut !== '' && Number.isInteger(n) && n >= min && n <= max ? n : defaut;
  };
  return {
    destinataire: txt('SURVEILLANCE_DESTINATAIRE', REGLAGES_DEFAUT.destinataire),
    urlSite: txt('SURVEILLANCE_URL', REGLAGES_DEFAUT.urlSite),
    dossierSauvegardesLocales: txt('SURVEILLANCE_SAUVEGARDES_LOCALES', REGLAGES_DEFAUT.dossierSauvegardesLocales),
    pointOvh: txt('SURVEILLANCE_OVH', REGLAGES_DEFAUT.pointOvh),
    recapQuotidien: !['non', 'off', '0', 'false'].includes(recap),
    recapHeure: Number.isInteger(heure) && heure >= 0 && heure <= 23 && (env.SURVEILLANCE_RECAP_HEURE ?? '').trim() !== ''
      ? heure : REGLAGES_DEFAUT.recapHeure,
    certJours: entier('SURVEILLANCE_CERT_JOURS', 1, 90, REGLAGES_DEFAUT.certJours),
    certRappelJours: entier('SURVEILLANCE_CERT_RAPPEL_JOURS', 1, 30, REGLAGES_DEFAUT.certRappelJours),
  };
}

// ── Sondes (injectées) ─────────────────────────────────────────────────────────────────────────────────────────────

/** `systemctl show -p LoadState,ActiveState,SubState,UnitFileState`. */
export interface EtatUnite {
  charge: string; // LoadState : loaded | not-found | …
  actif: string; // ActiveState : active | inactive | failed | activating | …
  sousEtat: string; // SubState
  fichier: string; // UnitFileState : enabled | disabled | static | …
  /** Result : success | exit-code | timeout | … (05/12/2026 — facultatifs : unités déclenchées par un minuteur) */
  resultat?: string;
  /** Fin de la dernière exécution (ExecMainExitTimestamp, à défaut InactiveEnterTimestamp) : identifie UN échec, pour ne le compter qu'une fois. */
  finLe?: string;
  /** TriggeredBy : p. ex. « svav-veille.timer » pour une unité déclenchée par un minuteur. */
  declenchePar?: string;
}

/** L'unité est-elle déclenchée par un minuteur (svav-veille.service…) ? PUR. */
export function estMinutee(e: EtatUnite | null | undefined): boolean {
  return (e?.declenchePar ?? '').split(/\s+/).some((u) => u.endsWith('.timer'));
}

/** Ce que `veille_run` dit de DiDo (lu en lecture seule) : passes marquées « source indisponible » APRÈS la dernière passe où DiDo a répondu. */
export interface HistoriqueDido {
  premierEchec: Date | null;
  dernierEchec: Date | null;
  derniereErreur: string | null;
  dernierJoignable: Date | null;
}

/**
 * 🔴🔴 (Arno, 16/12/2026) LES MAILS DE LA BOÎTE GESTION PAS ENCORE PARTIS — la file d'envoi (`gestion_envoi_file`, 271), en lecture seule.
 * `null` : la file n'existe pas (migration absente) — pas surveillée.
 */
export interface EnvoisEnAttente {
  n: number;
  /** Le clic le plus ancien parmi les mails en attente. */
  plusAncienLe: Date | null;
  /** La cause, en français (écrite par le travailleur), du plus ancien mail dont une tentative a échoué. */
  cause: string | null;
  /** La prochaine tentative programmée la plus proche (570), si elle est encore à venir. */
  prochaineLe: Date | null;
}

/** 🔴🔴 (16/12/2026) Le dernier échec de la relève depuis sa dernière passe réussie (journal `gestion_releve_run`, lecture seule). */
export interface ErreurReleve {
  /** La fin (ou le début) de la dernière passe en erreur. */
  le: Date;
  /** La raison écrite par la relève (la réponse du serveur IMAP comprise). */
  texte: string | null;
  /** Les passes en erreur d'affilée depuis la dernière réussie. */
  consecutifs: number;
}

export interface Sondes {
  etatUnite(unite: string): Promise<EtatUnite>;
  unitesSvavEnEchec(): Promise<string[]>;
  site(url: string, delaiMs: number): Promise<{ statut: number | null; dureeMs: number; erreur?: string }>;
  certificat(url: string): Promise<{ expireLe: Date | null; erreur?: string }>;
  derniereSauvegardeLocale(dossier: string): Promise<Date | null>;
  estMonte(point: string): Promise<boolean>;
  derniereSauvegardeOvh(point: string): Promise<Date | null>;
  /** Fraction occupée (0..1), comme `df`. */
  occupation(chemin: string): Promise<number>;
  /**
   * Ping de la base (lecture seule) ; avec `releve`, la fin de la dernière passe de relève réussie — et 🔴🔴 (15/12/2026) le RYTHME DE NUIT de la boîte
   * (Permis › Réglages, migration 562 ; absent : aucune tolérance de nuit, comme avant).
   */
  base(releve: boolean): Promise<{
    derniereReleveOk: Date | null; rythmeNuit?: ReglageNuit | null;
    /** 🔴🔴 (16/12/2026) le dernier échec depuis la dernière passe réussie — pour dire la CAUSE et la prochaine tentative. Absent : cause non lue. */
    derniereErreur?: ErreurReleve | null;
  }>;
  /** (05/12/2026) Indisponibilité de DiDo lue dans `veille_run` (lecture seule). Absente : contrôle non fait. */
  sourceDido?(): Promise<HistoriqueDido>;
  /** 🔴🔴 (16/12/2026) Les mails de la boîte Gestion en attente d'envoi (lecture seule). Absente : contrôle non fait. */
  envoisEnAttente?(): Promise<EnvoisEnAttente | null>;
}

// ── Contrôles ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface Probleme {
  cle: string;
  titre: string; // court, sert d'objet de mail
  detail: string;
  /** Objet du mail « résolu » (défaut : le titre). */
  titreResolu?: string;
  /** Rappel tous les N jours CIVILS (heure de Paris), au lieu du rappel toutes les 6 h — le certificat https. */
  rappelJours?: number;
  /**
   * 🔴🔴 (04/12/2026) Délai de CONFIRMATION : le problème n'est annoncé que s'il est vu sans interruption depuis au moins N minutes (noté dans `Etat.enAttente`) ;
   * disparu avant : aucun mail (ni « ⚠ », ni « ✅ »). Absent : annoncé dès la première passe, comme avant.
   */
  confirmerMinutes?: number;
  /**
   * 🔴🔴 (04/12/2026) Délai de STABILITÉ avant « résolu » : le problème annoncé doit être absent sans interruption depuis au moins N minutes (noté dans
   * `ProblemeSuivi.absentDepuis`) ; revenu avant : le même incident continue, aucun mail. Absent : « résolu » dès la première passe sans lui, comme avant.
   */
  resolutionMinutes?: number;
  /** 🔴🔴 (05/12/2026) annoncé seulement quand `Etat.echecsUnites[cle].n` atteint ce nombre (unité déclenchée par un minuteur). */
  seuilEchecs?: number;
  /** 🔴🔴 (05/12/2026) « résolu » seulement quand le rétablissement est CONSTATÉ (`Controles.retablis`), jamais sur une simple absence. */
  resolutionConstatee?: boolean;
  /** 🔴🔴 (05/12/2026) aucun rappel « Toujours en cours » : un mail à l'apparition, un au retour (DiDo). */
  sansRappel?: boolean;
}
/** (05/12/2026) Ce qu'une passe a vu d'une unité déclenchée par un minuteur. */
export interface ObservationMinutee {
  cle: string;
  unite: string;
  issue: 'echec' | 'reussite' | 'en_cours';
  finLe: string | null;
}
export interface LigneControle {
  quoi: string;
  /** true = OK ; false = problème ; null = non concerné (automatisme non installé…). */
  ok: boolean | null;
  detail: string;
}
export interface Controles {
  lignes: LigneControle[];
  problemes: Probleme[];
  /** (05/12/2026) unités déclenchées par un minuteur observées pendant la passe */
  minutees?: ObservationMinutee[];
  /** (05/12/2026) clés dont le rétablissement est CONSTATÉ (unité minutée réussie, DiDo de nouveau joignable) */
  retablis?: string[];
}

/** Clé d'état d'une unité : la même pour le contrôle périodique et pour l'alerte OnFailure (jamais deux mails). */
export function cleUnite(unite: string): string {
  return `unite:${/\.[a-z]+$/.test(unite) ? unite : `${unite}.service`}`;
}

const nomCourt = (u: string) => u.replace(/\.service$/, '');
const heures = (ms: number) => Math.floor(ms / 3_600_000);
const pourcent = (f: number) => `${Math.floor(f * 100)} %`;
const motif = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Exécute tous les contrôles. Chaque sonde est isolée : une sonde qui casse donne un problème, jamais un plantage. */
export async function controler(sondes: Sondes, reglages: Reglages, maintenant: Date, unitesSuivies: readonly string[] = []): Promise<Controles> {
  const lignes: LigneControle[] = [];
  const problemes: Probleme[] = [];
  const minutees: ObservationMinutee[] = [];
  const retablis: string[] = [];
  const ok = (quoi: string, detail: string): void => { lignes.push({ quoi, ok: true, detail }); };
  const sansObjet = (quoi: string, detail: string): void => { lignes.push({ quoi, ok: null, detail }); };
  const ko = (quoi: string, p: Probleme) => { lignes.push({ quoi, ok: false, detail: p.detail }); problemes.push(p); };
  const essayer = async (quoi: string, cle: string, f: () => Promise<void>) => {
    try { await f(); } catch (e) { ko(quoi, { cle, titre: `Contrôle impossible : ${quoi}`, detail: motif(e) }); }
  };

  // 1. Services essentiels.
  for (const unite of SERVICES_ESSENTIELS) {
    await essayer(`Service ${nomCourt(unite)}`, cleUnite(unite), async () => {
      const e = await sondes.etatUnite(unite);
      if (e.actif === 'active') ok(`Service ${nomCourt(unite)}`, `actif (${e.sousEtat})`);
      else if (e.charge === 'not-found') ko(`Service ${nomCourt(unite)}`, { cle: cleUnite(unite), titre: `Service ${nomCourt(unite)} introuvable`, detail: 'unité non installée' });
      else ko(`Service ${nomCourt(unite)}`, { cle: cleUnite(unite), titre: `Service ${nomCourt(unite)} arrêté (${e.actif})`, detail: `état ${e.actif}/${e.sousEtat}` });
    });
  }

  // 1 bis. Automatismes, seulement installés ET activés.
  let releveActive = false;
  let veilleActive = false;
  let etatReleve: EtatUnite | null = null;
  for (const a of AUTOMATISMES) {
    await essayer(a.nom, cleUnite(a.unite), async () => {
      const e = await sondes.etatUnite(a.unite);
      if (e.charge !== 'loaded') return sansObjet(a.nom, `${a.unite} non installé — pas surveillé`);
      if (e.fichier !== 'enabled' && e.fichier !== 'enabled-runtime') return sansObjet(a.nom, `${a.unite} installé, non activé (${e.fichier || 'inconnu'}) — pas surveillé`);
      if (a.unite === UNITE_RELEVE) { releveActive = true; etatReleve = e; }
      if (a.unite === 'svav-veille.timer') veilleActive = true;
      if (e.actif === 'active') ok(a.nom, `${a.unite} actif (${e.sousEtat})`);
      else ko(a.nom, { cle: cleUnite(a.unite), titre: `${a.nom} arrêtée (${a.unite} : ${e.actif})`, detail: `${a.unite} activé mais ${e.actif}/${e.sousEtat}` });
    });
  }

  // 1 ter. Toute unité svav-* en échec (sauf celles déjà signalées ci-dessus sous la même clé).
  await essayer('Unités svav-* en échec', 'unites-echec', async () => {
    const echecs = await sondes.unitesSvavEnEchec();
    const dejaVues = new Set(problemes.map((p) => p.cle));
    const nouvelles = echecs.filter((u) => !dejaVues.has(cleUnite(u)));
    if (echecs.length === 0) ok('Unités svav-* en échec', 'aucune');
    else if (nouvelles.length === 0) lignes.push({ quoi: 'Unités svav-* en échec', ok: false, detail: echecs.join(', ') });
    for (const u of nouvelles) {
      // 🔴🔴 (05/12/2026) une unité déclenchée par un minuteur : affichée dès le 1er échec, annoncée au 3e consécutif, résolue sur réussite.
      let e: EtatUnite | null = null;
      try { e = await sondes.etatUnite(u); } catch { /* état illisible : alerte immédiate, comme avant */ }
      const base = { cle: cleUnite(u), titre: `Unité ${u} en échec`, detail: `systemctl status ${u} ; journalctl -u ${u}` };
      if (e && estMinutee(e)) {
        minutees.push({ cle: base.cle, unite: u, issue: 'echec', finLe: e.finLe || null });
        ko('Unités svav-* en échec', { ...base, seuilEchecs: SEUILS.echecsMinuteesAvantMail, resolutionConstatee: true });
      } else ko('Unités svav-* en échec', base);
    }
    // Les unités minutées suivies (échecs comptés ou alerte en cours) qui ne sont pas en échec : réussie, ou en cours d'exécution ?
    const enEchec = new Set(echecs.map(cleUnite));
    for (const u of unitesSuivies) {
      const cle = cleUnite(u);
      if (enEchec.has(cle)) continue;
      try {
        const e = await sondes.etatUnite(u);
        const issue = e.charge === 'not-found' || ((e.actif === 'inactive' || e.actif === 'active') && e.resultat === 'success') ? 'reussite'
          : e.actif === 'failed' ? 'echec' : 'en_cours';
        minutees.push({ cle, unite: u, issue, finLe: e.finLe || null });
        if (issue === 'reussite') retablis.push(cle);
      } catch { /* illisible : rien n'est conclu à cette passe */ }
    }
  });

  // 2. Site et certificat.
  await essayer('Site', 'site', async () => {
    const r = await sondes.site(reglages.urlSite, SEUILS.siteDelaiMs);
    const duree = `${(r.dureeMs / 1000).toFixed(1).replace('.', ',')} s`;
    if (r.statut === 200 && r.dureeMs < SEUILS.siteDelaiMs) ok('Site', `${reglages.urlSite} → 200 en ${duree}`);
    else if (r.statut === null) ko('Site', { cle: 'site', titre: 'Site injoignable', detail: `${reglages.urlSite} : ${r.erreur ?? 'pas de réponse'} (${duree})` });
    else if (r.statut !== 200) ko('Site', { cle: 'site', titre: `Site en erreur (HTTP ${r.statut})`, detail: `${reglages.urlSite} → HTTP ${r.statut} en ${duree}` });
    else ko('Site', { cle: 'site', titre: `Site lent (${duree})`, detail: `${reglages.urlSite} → 200 en ${duree} (seuil ${SEUILS.siteDelaiMs / 1000} s)` });
  });
  await essayer('Certificat https', 'certificat', async () => {
    const c = await sondes.certificat(reglages.urlSite);
    if (!c.expireLe) return ko('Certificat https', { cle: 'certificat', titre: 'Certificat https invalide', detail: c.erreur ?? 'certificat illisible' });
    // Décompte RECALCULÉ à chaque passe : chaque mail (apparition, rappel quotidien) porte le nombre de jours du moment.
    const jours = Math.floor((c.expireLe.getTime() - maintenant.getTime()) / 86_400_000);
    const fin = `expire le ${dateLisible(c.expireLe)}`;
    const le = jourCivil(c.expireLe);
    if (c.erreur) ko('Certificat https', { cle: 'certificat', titre: 'Certificat https invalide', detail: `${c.erreur} (${fin})` });
    else if (jours > reglages.certJours) ok('Certificat https', `${fin} (dans ${jours} jours)`);
    else ko('Certificat https', {
      cle: 'certificat',
      titre: jours < 0 ? `Certificat https expiré (le ${le})` : `Certificat https : coupure dans ${jours} jour${jours > 1 ? 's' : ''} (le ${le})`,
      detail: `${fin} — renouvellement à faire (seuil d'alerte : ${reglages.certJours} jours restants)`,
      titreResolu: 'Certificat https renouvelé',
      rappelJours: reglages.certRappelJours,
    });
  });

  // 3. Sauvegardes.
  const fraicheur = (quoi: string, cle: string, nom: string, d: Date | null) => {
    if (!d) return ko(quoi, { cle, titre: `${nom} introuvable`, detail: 'aucune sauvegarde trouvée' });
    const age = maintenant.getTime() - d.getTime();
    if (age < SEUILS.sauvegardeHeuresMax * 3_600_000) ok(quoi, `dernière le ${dateLisible(d)} (il y a ${heures(age)} h)`);
    else ko(quoi, { cle, titre: `${nom} absente depuis ${heures(age)} h`, detail: `dernière le ${dateLisible(d)} (seuil ${SEUILS.sauvegardeHeuresMax} h)` });
  };
  await essayer('Sauvegarde locale', 'sauvegarde-locale', async () => {
    fraicheur('Sauvegarde locale', 'sauvegarde-locale', 'Sauvegarde locale', await sondes.derniereSauvegardeLocale(reglages.dossierSauvegardesLocales));
  });
  let ovhMonte = false;
  await essayer('Espace OVH monté', 'ovh-monte', async () => {
    ovhMonte = await sondes.estMonte(reglages.pointOvh);
    if (ovhMonte) ok('Espace OVH monté', reglages.pointOvh);
    else ko('Espace OVH monté', { cle: 'ovh-monte', titre: 'Espace OVH non monté', detail: `${reglages.pointOvh} n'est pas monté` });
  });
  if (ovhMonte) {
    await essayer('Sauvegarde Roubaix', 'sauvegarde-roubaix', async () => {
      fraicheur('Sauvegarde Roubaix', 'sauvegarde-roubaix', 'Sauvegarde Roubaix', await sondes.derniereSauvegardeOvh(reglages.pointOvh));
    });
  } else sansObjet('Sauvegarde Roubaix', 'non vérifiable : espace OVH non monté');

  // 4. Disques.
  const disque = async (quoi: string, cle: string, chemin: string) => essayer(quoi, cle, async () => {
    const f = await sondes.occupation(chemin);
    if (f <= SEUILS.disqueMax) ok(quoi, `${pourcent(f)} occupé`);
    else ko(quoi, { cle, titre: `${quoi} plein à ${pourcent(f)}`, detail: `${chemin} : ${pourcent(f)} occupé (seuil ${pourcent(SEUILS.disqueMax)})` });
  });
  await disque('Disque /', 'disque-racine', '/');
  if (ovhMonte) await disque('Espace OVH', 'disque-ovh', reglages.pointOvh);
  else sansObjet('Espace OVH', 'non vérifiable : non monté');

  // 5. Base et relève.
  let releve: Date | null = null;
  let rythme: ReglageNuit | null = null;
  let erreur: ErreurReleve | null = null;
  let baseOk = false;
  try {
    const b = await sondes.base(releveActive);
    releve = b.derniereReleveOk;
    rythme = b.rythmeNuit ?? null;
    erreur = b.derniereErreur ?? null;
    baseOk = true;
    ok('PostgreSQL', 'répond');
  } catch (e) {
    ko('PostgreSQL', { cle: 'base', titre: 'PostgreSQL ne répond pas', detail: motif(e) });
  }
  /**
   * ══ 🔴🔴 (Arno, 16/12/2026) LA RELÈVE : 10 MIN LE JOUR, 45 LA NUIT ; « RÉSOLU » AUSSITÔT ; LE MAIL DIT LA CAUSE ════════════════════════════════════
   * « Je veux un arrêt définitif de ces erreurs de relève à répétition ! » Le mail d'alerte dit la CAUSE (refus Gmail / délai / connexion / plantage,
   * d'après la raison écrite par la relève) et l'HEURE DE LA PROCHAINE TENTATIVE (le jour : la règle 1, 2, 4 puis 5 min ; la nuit : le créneau suivant).
   */
  const quoiReleve = 'Relève Gestion (fraîcheur)';
  const problemeReleve = (titre: string, detail: string): Probleme => {
    const diag = diagnosticReleve(erreur, etatReleve, rythme, maintenant);
    return {
      cle: 'releve', titre: `${titre} — ${diag.cause}`, detail: `${detail} ; ${diag.detail}`, titreResolu: 'Relève Gestion : de nouveau des passes réussies',
      confirmerMinutes: SEUILS.releveConfirmationMinutes, resolutionMinutes: SEUILS.releveResolutionMinutes,
    };
  };
  if (!releveActive) sansObjet(quoiReleve, 'relève non activée — pas surveillée');
  else if (!baseOk) sansObjet(quoiReleve, 'non vérifiable : base injoignable');
  else if (!releve) ko(quoiReleve, problemeReleve('Relève Gestion : aucune passe réussie', 'aucune passe « ok » dans gestion_releve_run'));
  else {
    const minutes = Math.floor((maintenant.getTime() - releve.getTime()) / 60_000);
    // (Arno, 15/12/2026) la nuit — ou au matin, quand la dernière passe réussie est de la nuit — une relève toutes les N minutes : le seuil de nuit s'applique
    const deNuit = rythme !== null && (estDeNuit(maintenant, rythme) || estDeNuit(releve, rythme));
    const seuil = deNuit ? SEUILS.releveNuitMinutesMax : SEUILS.releveMinutesMax;
    const note = deNuit && rythme !== null ? ` (rythme de nuit : une relève toutes les ${rythme.minutes} min, de ${rythme.debut} à ${rythme.fin} ; seuil ${seuil} min)` : '';
    if (minutes < seuil) ok(quoiReleve, `dernière passe réussie il y a ${minutes} min${note}`);
    else ko(quoiReleve, problemeReleve(`Relève Gestion : aucune passe réussie depuis ${minutes} min`, `dernière passe réussie le ${dateLisible(releve)}${note}`));
  }

  // 6. 🔴🔴 (05/12/2026) Source DiDo (Sitadel), si la veille est activée : un mail au-delà de 24 h d'indisponibilité continue, un au retour.
  if (veilleActive && sondes.sourceDido) {
    const quoi = 'Source DiDo (Sitadel)';
    await essayer(quoi, CLE_DIDO, async () => {
      const h = await sondes.sourceDido!();
      if (h.premierEchec === null) {
        if (h.dernierJoignable) { ok(quoi, `joignable (dernière réponse le ${dateLisible(h.dernierJoignable)})`); retablis.push(CLE_DIDO); }
        else sansObjet(quoi, 'aucune passe de veille ne l\'a encore interrogée');
        return;
      }
      const heuresIndispo = (maintenant.getTime() - h.premierEchec.getTime()) / 3_600_000;
      const { code, rid } = lireMotifDido(h.derniereErreur);
      const detail = `injoignable depuis le ${dateLisible(h.premierEchec)} (premier échec) ; dernier échec le ${dateLisible(h.dernierEchec ?? h.premierEchec)}`
        + ` ; dernier code : ${code ?? 'pas de réponse'} ; rid ${rid ?? 'inconnu'}`;
      if (heuresIndispo <= SEUILS.didoIndisponibleHeures) {
        // Une indisponibilité de moins de 24 h n'est pas une alerte : affichée, sans mail (la veille réessaie toutes les 15 min).
        sansObjet(quoi, `${detail} — mail au-delà de ${SEUILS.didoIndisponibleHeures} h`);
        return;
      }
      ko(quoi, { cle: CLE_DIDO, titre: `DiDo (Sitadel) injoignable depuis plus de ${SEUILS.didoIndisponibleHeures} h`, detail,
        titreResolu: 'DiDo de nouveau joignable', resolutionConstatee: true, sansRappel: true });
    });
  }

  /**
   * ══ 7. 🔴🔴 (Arno, 16/12/2026, 21h36) LES ENVOIS DE LA BOÎTE GESTION ════════════════════════════════════════════════════════════════════════════════
   * « Ma collègue […] me dit que parfois les mails qu'elle écrit ne partent pas. » Un mail en attente d'envoi depuis plus de 30 min : UN mail d'alerte, avec
   * le nombre, la cause (en français, celle que l'écran montre), la prochaine tentative et le geste possible ; « Résolu » DÈS que tout est parti (pas de délai
   * de stabilité : un mail parti est parti). Rappel toutes les 6 h tant que ça dure, comme tout problème. Sous 30 min : affiché, sans mail (les tentatives
   * s'enchaînent toutes seules). Par SMTP, vers Arno : l'autre canal que l'API Gmail de gestion@, celui qui marche quand elle ne marche pas.
   */
  if (sondes.envoisEnAttente) {
    const quoi = 'Envois Gestion';
    await essayer(quoi, CLE_ENVOIS, async () => {
      const e = await sondes.envoisEnAttente!();
      if (e === null) return sansObjet(quoi, 'file d’envoi absente (migration 271) — pas surveillée');
      if (e.n === 0 || e.plusAncienLe === null) return ok(quoi, 'aucun mail en attente');
      const minutes = Math.floor((maintenant.getTime() - e.plusAncienLe.getTime()) / 60_000);
      const mails = `${e.n} mail${e.n > 1 ? 's' : ''} en attente`;
      const prochaine = e.prochaineLe !== null && e.prochaineLe.getTime() > maintenant.getTime()
        ? `prochaine tentative à ${heureLisible(e.prochaineLe)}` : 'nouvelle tentative imminente';
      const detail = `${mails} ; le plus ancien demandé le ${dateLisible(e.plusAncienLe)} (il y a ${minutes} min) ; cause : ${e.cause ?? 'aucune tentative n’a encore échoué'}`
        + ` ; ${prochaine} ; ils repartiront automatiquement (toutes les 2 min), rien à refaire — « Réessayer maintenant » dans la boîte`;
      if (minutes < SEUILS.envoisAttenteMinutes) return sansObjet(quoi, `${detail} — alerte au-delà de ${SEUILS.envoisAttenteMinutes} min`);
      ko(quoi, { cle: CLE_ENVOIS, titre: `Envois Gestion : ${mails} depuis ${minutes} min`, detail, titreResolu: 'Envois Gestion : tout est parti' });
    });
  }

  return { lignes, problemes, ...(minutees.length ? { minutees } : {}), ...(retablis.length ? { retablis } : {}) };
}

/**
 * ══ 🔴🔴 (Arno, 16/12/2026) LA CAUSE D'UN ÉCHEC DE RELÈVE, EN UN MOT — « refus Gmail / délai / connexion / plantage » ═══════════════════════════════════
 * D'après la raison que la relève écrit (la réponse du serveur IMAP comprise, `IssuePasse.raison`). Lue dans cet ordre : un refus de Gmail d'abord (c'est
 * la cause des trous mesurés : « NO [ALERT] Account exceeded command or bandwidth limits », « [THROTTLED] »), puis un délai dépassé, puis une connexion
 * impossible ou coupée (DNS, socket) ; le reste est « inconnue », et le texte est donné à côté. `serviceActif = false` : le service lui-même est tombé. PUR.
 */
export type CauseReleve = 'refus Gmail' | 'délai' | 'connexion' | 'plantage' | 'inconnue';
export function causeReleve(texte: string | null, serviceActif = true): CauseReleve {
  if (!serviceActif) return 'plantage';
  const t = (texte ?? '').toLowerCase();
  if (t.trim() === '') return 'inconnue';
  if (/exceeded|bandwidth|too many|throttl|\[alert\]|\[auth|authenticat|invalid credentials|\bno \[|\(failure\)/.test(t)) return 'refus Gmail';
  if (/timeout|timed out|délai|etimedout/.test(t)) return 'délai';
  if (/enotfound|eai_again|econnreset|econnrefused|ehostunreach|enetunreach|epipe|socket|closed|connection|connexion|network|réseau|tls|certificate/.test(t)) return 'connexion';
  return 'inconnue';
}

/**
 * L'HEURE DE LA PROCHAINE TENTATIVE de la relève après son dernier échec : la nuit, le créneau suivant (rythme de nuit, 562) ; le jour, l'attente de la
 * relève continue après N échecs d'affilée (1, 2, 4 puis 5 min au plus — `attenteApresEchecS`, la même fonction que la relève). PUR.
 */
export function prochaineTentativeReleve(e: ErreurReleve, rythme: ReglageNuit | null): Date {
  const nuit = rythme === null ? null : prochaineReleveDeNuit(e.le, rythme);
  if (nuit !== null) return nuit.a;
  return new Date(e.le.getTime() + attenteApresEchecS(e.consecutifs) * 1000);
}

/** Ce que le mail d'alerte dit de la panne : la cause en un mot (pour le titre) et le détail (raison, nombre d'échecs, prochaine tentative). PUR. */
export function diagnosticReleve(e: ErreurReleve | null, unite: EtatUnite | null, rythme: ReglageNuit | null, maintenant: Date): { cause: CauseReleve; detail: string } {
  if (unite !== null && unite.actif !== 'active') {
    return { cause: 'plantage', detail: `cause : plantage — le service de la relève n'est pas actif (${unite.actif}/${unite.sousEtat}) ; systemd le relance dans la minute` };
  }
  if (e === null) {
    return { cause: 'plantage', detail: 'cause : plantage ou blocage — aucune passe en erreur depuis la dernière réussie, et aucune réussie depuis : la relève ne termine plus ses passes' };
  }
  const cause = causeReleve(e.texte, true);
  const prochaine = prochaineTentativeReleve(e, rythme);
  const quand = prochaine.getTime() > maintenant.getTime()
    ? `prochaine tentative à ${heureLisible(prochaine)}` : `prochaine tentative imminente (prévue à ${heureLisible(prochaine)})`;
  const texte = (e.texte ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
  return {
    cause,
    detail: `cause : ${cause}${texte !== '' ? ` (${texte})` : ''} ; ${e.consecutifs} échec${e.consecutifs > 1 ? 's' : ''} d'affilée, le dernier le ${dateLisible(e.le)} ; ${quand}`,
  };
}

/** Code HTTP et rid lus dans le motif écrit par la veille (`SourceIndisponibleError`). PUR. */
export function lireMotifDido(erreur: string | null): { code: string | null; rid: string | null } {
  const texte = erreur ?? '';
  const code = /HTTP (\d{3})/.exec(texte)?.[1];
  return { code: code ? `HTTP ${code}` : null, rid: /rid ([0-9a-f-]{36})/i.exec(texte)?.[1] ?? null };
}

/** Motif SQL (`LIKE`) des passes de veille closes sur une source indisponible. */
export const MOTIF_SQL_SOURCE_INDISPONIBLE = `${MARQUE_SOURCE_INDISPONIBLE}%`;

// ── État et anti-avalanche ─────────────────────────────────────────────────────────────────────────────────────────

export interface ProblemeSuivi {
  titre: string;
  detail: string;
  depuis: string; // ISO
  dernierEnvoi: string; // ISO
  titreResolu?: string;
  /** 🔴🔴 (04/12/2026) délai de stabilité avant « résolu » (repris du problème) et première passe sans lui (ISO), tant qu'il n'est pas confirmé résolu */
  resolutionMinutes?: number;
  absentDepuis?: string;
  /** 🔴🔴 (05/12/2026) repris du problème : « résolu » sur rétablissement constaté seulement ; jamais de rappel */
  resolutionConstatee?: true;
  sansRappel?: true;
}
/** 🔴🔴 (05/12/2026) échecs consécutifs d'une unité déclenchée par un minuteur : nombre, premier échec (ISO), identifiant du dernier compté */
export interface EchecsUnite { n: number; depuis: string; dernier: string }
export interface Etat {
  version: 1;
  problemes: Record<string, ProblemeSuivi>;
  dernierRecap?: string; // AAAA-MM-JJ (heure de Paris)
  envoiEnEchec?: { depuis: string; prochainEssai: string; motif: string };
  /** 🔴🔴 (04/12/2026) les problèmes à confirmer (`Probleme.confirmerMinutes`), vus mais pas encore annoncés : clé → première vue (ISO) */
  enAttente?: Record<string, string>;
  /** 🔴🔴 (05/12/2026) unités déclenchées par un minuteur : échecs consécutifs (remis à zéro à la première réussite constatée) */
  echecsUnites?: Record<string, EchecsUnite>;
}

export const ETAT_VIDE: Etat = { version: 1, problemes: {} };

/** Relit un état JSON ; tout contenu illisible repart d'un état vide (au pire : un mail d'apparition en double). PUR. */
export function lireEtat(texte: string | null): Etat {
  if (!texte) return { ...ETAT_VIDE, problemes: {} };
  try {
    const e = JSON.parse(texte) as Partial<Etat>;
    if (e && e.version === 1 && e.problemes && typeof e.problemes === 'object') return e as Etat;
  } catch { /* illisible */ }
  return { ...ETAT_VIDE, problemes: {} };
}

export interface Mail {
  sujet: string;
  corps: string;
}
/** Un mail à envoyer, et ce qu'il change à l'état S'IL PART. */
export interface Envoi {
  mail: Mail;
  appliquer(e: Etat): Etat;
}

/** Date et heure lisibles, heure de Paris, quel que soit le fuseau du processus. PUR. */
export function dateLisible(d: Date): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d).replace(',', ' à');
}
function jourEtHeure(d: Date): { jour: string; heure: number } {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: FUSEAU, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return { jour: `${v('year')}-${v('month')}-${v('day')}`, heure: Number(v('hour')) };
}
/** Date civile jj/mm/aaaa, heure de Paris. PUR. */
export function jourCivil(d: Date): string {
  const [a, m, j] = jourEtHeure(d).jour.split('-');
  return `${j}/${m}/${a}`;
}
/** Nombre de jours CIVILS (heure de Paris) entre deux instants : 23 h 59 → 00 h 01 = 1 jour. PUR. */
function ecartJoursCivils(avant: Date, apres: Date): number {
  const utc = (d: Date) => { const [a, m, j] = jourEtHeure(d).jour.split('-').map(Number); return Date.UTC(a, m - 1, j); };
  return Math.round((utc(apres) - utc(avant)) / 86_400_000);
}

/** « 3 échecs consécutifs depuis le … » pour une unité minutée (vide sinon). PUR. */
function serieEchecs(etat: Etat, cle: string): string {
  const s = etat.echecsUnites?.[cle];
  return s ? `\n    ${s.n} échec${s.n > 1 ? 's' : ''} consécutif${s.n > 1 ? 's' : ''} depuis le ${dateLisible(new Date(s.depuis))}` : '';
}

const tronquer = (s: string, n = 180) => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);
const PIED = [
  '',
  '—',
  'La surveillance observe et prévient : elle ne corrige rien, ne redémarre rien et n\'écrit jamais en base.',
  'Réglages et mode d\'emploi : docs/BASCULE_CHECKLIST.md, section « Surveillance du serveur ».',
];

function blocControles(lignes: LigneControle[]): string[] {
  return lignes.map((l) => `${l.ok === true ? '  OK   ' : l.ok === false ? '  ⚠    ' : '  —    '}${l.quoi} : ${l.detail}`);
}

/**
 * 🔴🔴 (Arno, 04/12/2026) LA MARGE DE CONFIRMATION : note la première vue de chaque problème à confirmer qui n'est pas encore annoncé, et oublie ceux qui ont
 * disparu (ou qui sont annoncés). Rend l'état d'entrée tel quel s'il n'y a rien à changer. PUR.
 */
export function noterEnAttente(etat: Etat, controles: Controles, maintenant: Date): Etat {
  const iso = maintenant.toISOString();
  const avant = etat.enAttente ?? {};
  const apres: Record<string, string> = {};
  for (const p of controles.problemes) {
    if (!p.confirmerMinutes || etat.problemes[p.cle]) continue;
    apres[p.cle] = avant[p.cle] ?? iso;
  }
  // 🔴🔴 (04/12/2026) la stabilité avant « résolu » : un problème annoncé (à délai de résolution) disparu note sa première passe d'absence ; revenu, il l'oublie
  const presents = new Set(controles.problemes.map((p) => p.cle));
  let problemes = etat.problemes;
  for (const [cle, s] of Object.entries(etat.problemes)) {
    if (!s.resolutionMinutes) continue;
    const absent = !presents.has(cle);
    if (absent && s.absentDepuis === undefined) problemes = { ...problemes, [cle]: { ...s, absentDepuis: iso } };
    else if (!absent && s.absentDepuis !== undefined) { const { absentDepuis: _oublie, ...reste } = s; problemes = { ...problemes, [cle]: reste }; }
  }
  const memes = Object.keys(apres).length === Object.keys(avant).length && Object.entries(apres).every(([k, v]) => avant[k] === v);
  // 🔴🔴 (05/12/2026) unités minutées : un échec observé est compté (une fois), une réussite remet le compte à zéro
  let suite: Etat = etat;
  for (const o of controles.minutees ?? []) {
    if (o.issue === 'echec' && o.finLe) suite = compterEchecUnite(suite, o.cle, o.finLe, maintenant);
    else if (o.issue === 'reussite' && suite.echecsUnites?.[o.cle]) {
      const { [o.cle]: _oublie, ...reste } = suite.echecsUnites;
      suite = { ...suite, echecsUnites: reste };
      if (Object.keys(reste).length === 0) delete suite.echecsUnites;
    }
  }
  if (memes && problemes === etat.problemes && suite === etat) return etat;
  const e: Etat = { ...suite, problemes, enAttente: apres };
  if (Object.keys(apres).length === 0) delete e.enAttente;
  return e;
}

/**
 * 🔴🔴 (05/12/2026) Compte UN échec d'une unité déclenchée par un minuteur. `idEchec` (fin de l'exécution vue par systemd) identifie
 * l'échec : vu par l'alerte OnFailure PUIS par le contrôle périodique, il n'est compté qu'une fois. Rend l'état tel quel s'il est déjà compté. PUR.
 */
export function compterEchecUnite(etat: Etat, cle: string, idEchec: string, maintenant: Date): Etat {
  const avant = etat.echecsUnites?.[cle];
  if (avant && avant.dernier === idEchec) return etat;
  const apres: EchecsUnite = avant ? { ...avant, n: avant.n + 1, dernier: idEchec } : { n: 1, depuis: maintenant.toISOString(), dernier: idEchec };
  return { ...etat, echecsUnites: { ...(etat.echecsUnites ?? {}), [cle]: apres } };
}
/** Le problème à confirmer est-il confirmé (vu sans interruption depuis assez longtemps) ? Sans délai de confirmation : oui. PUR. */
function confirme(etat: Etat, p: Probleme, maintenant: Date): boolean {
  if (p.seuilEchecs && (etat.echecsUnites?.[p.cle]?.n ?? 0) < p.seuilEchecs) return false;
  if (!p.confirmerMinutes) return true;
  const vu = etat.enAttente?.[p.cle];
  return vu !== undefined && maintenant.getTime() - Date.parse(vu) >= p.confirmerMinutes * 60_000;
}

/**
 * Décide des mails d'une passe. PUR. Nouveaux problèmes, rappels (≥ 6 h depuis le dernier mail ; tous les N jours civils
 * pour un problème à `rappelJours`, le certificat https) et résolus partent dans
 * UN seul mail ; le récapitulatif quotidien, s'il est dû, dans un second.
 */
export function planifier(etat: Etat, controles: Controles, maintenant: Date, reglages: Reglages, machine: string): Envoi[] {
  const envois: Envoi[] = [];
  const iso = maintenant.toISOString();
  const actuels = new Map(controles.problemes.map((p) => [p.cle, p]));
  // 🔴🔴 (04/12/2026) un problème à confirmer n'est « nouveau » qu'une fois confirmé (`noterEnAttente` a noté sa première vue)
  const nouveaux = controles.problemes.filter((p) => !etat.problemes[p.cle] && confirme(etat, p, maintenant));
  const rappels = controles.problemes.filter((p) => {
    const s = etat.problemes[p.cle];
    if (!s) return false;
    if (s.sansRappel || p.sansRappel) return false;
    if (p.rappelJours) return ecartJoursCivils(new Date(s.dernierEnvoi), maintenant) >= p.rappelJours;
    return maintenant.getTime() - Date.parse(s.dernierEnvoi) >= SEUILS.rappelHeures * 3_600_000;
  });
  // 🔴🔴 (04/12/2026) « résolu » : absent ET, pour un problème à délai de stabilité, absent depuis assez longtemps (`noterEnAttente`)
  // 🔴🔴 (05/12/2026) et, pour un problème à rétablissement constaté (unité minutée, DiDo), seulement quand le retour est CONSTATÉ
  const retablis = new Set(controles.retablis ?? []);
  const resolus = Object.entries(etat.problemes).filter(([cle, s]) => !actuels.has(cle)
    && (!s.resolutionConstatee || retablis.has(cle))
    && (!s.resolutionMinutes || (s.absentDepuis !== undefined && maintenant.getTime() - Date.parse(s.absentDepuis) >= s.resolutionMinutes * 60_000)));

  if (nouveaux.length + rappels.length + resolus.length > 0) {
    const titres = (l: { titre: string }[]) => l.map((p) => p.titre).join(' ; ');
    let sujet: string;
    if (nouveaux.length === 1) sujet = `⚠ ${nouveaux[0].titre}`;
    else if (nouveaux.length > 1) sujet = `⚠ ${nouveaux.length} problèmes : ${titres(nouveaux)}`;
    // Un rappel à décompte (certificat) porte son titre du jour tel quel : « ⚠ Certificat https : coupure dans 17 jours … ».
    else if (rappels.length > 0) sujet = rappels.every((p) => p.rappelJours) ? `⚠ ${titres(rappels)}` : `⚠ Toujours en cours : ${titres(rappels)}`;
    else sujet = `✅ Résolu : ${resolus.map(([, s]) => s.titreResolu ?? s.titre).join(' ; ')}`;
    if (nouveaux.length > 0 && resolus.length > 0) sujet += ` (+ ${resolus.length} résolu${resolus.length > 1 ? 's' : ''})`;

    const corps: string[] = [`Serveur ${machine}, contrôle du ${dateLisible(maintenant)}.`, ''];
    if (nouveaux.length) corps.push('NOUVEAU PROBLÈME :', ...nouveaux.map((p) => `  ⚠ ${p.titre}\n    ${p.detail}${serieEchecs(etat, p.cle)}`), '');
    if (rappels.length) corps.push('TOUJOURS EN COURS :',
      ...rappels.map((p) => `  ⚠ ${p.titre} — depuis le ${dateLisible(new Date(etat.problemes[p.cle].depuis))} (${p.rappelJours ? (p.rappelJours === 1 ? 'rappel chaque jour' : `rappel tous les ${p.rappelJours} jours`) : `rappel toutes les ${SEUILS.rappelHeures} h`})\n    ${p.detail}`), '');
    if (resolus.length) corps.push('RÉSOLU :', ...resolus.map(([, s]) => `  ✅ ${s.titreResolu ?? s.titre} — apparu le ${dateLisible(new Date(s.depuis))}`), '');
    corps.push('ÉTAT DE TOUS LES CONTRÔLES :', ...blocControles(controles.lignes), ...PIED);

    envois.push({
      mail: { sujet: tronquer(`${PREFIXE_OBJET} ${sujet}`), corps: corps.join('\n') },
      appliquer: (e) => {
        const problemes = { ...e.problemes };
        // « depuis » : la PREMIÈRE vue (un problème confirmé a commencé avant le mail)
        const enAttente = { ...(e.enAttente ?? {}) };
        for (const p of nouveaux) {
          problemes[p.cle] = { titre: p.titre, detail: p.detail, depuis: enAttente[p.cle] ?? iso, dernierEnvoi: iso, ...(p.titreResolu ? { titreResolu: p.titreResolu } : {}),
            ...(p.resolutionMinutes ? { resolutionMinutes: p.resolutionMinutes } : {}),
            ...(p.resolutionConstatee ? { resolutionConstatee: true as const } : {}), ...(p.sansRappel ? { sansRappel: true as const } : {}) };
          delete enAttente[p.cle];
        }
        for (const p of rappels) if (problemes[p.cle]) problemes[p.cle] = { ...problemes[p.cle], titre: p.titre, detail: p.detail, dernierEnvoi: iso };
        for (const [cle] of resolus) delete problemes[cle];
        const suite: Etat = { ...e, problemes, enAttente };
        if (Object.keys(enAttente).length === 0) delete suite.enAttente;
        return suite;
      },
    });
  }

  if (reglages.recapQuotidien) {
    const { jour, heure } = jourEtHeure(maintenant);
    if (heure >= reglages.recapHeure && etat.dernierRecap !== jour) {
      const n = controles.problemes.length;
      const [a, m, j] = jour.split('-');
      envois.push({
        mail: {
          sujet: `${PREFIXE_OBJET} Récapitulatif du ${j}/${m}/${a} : ${n === 0 ? 'tout va bien' : `${n} problème${n > 1 ? 's' : ''} en cours`}`,
          corps: [
            `Serveur ${machine}, récapitulatif du ${dateLisible(maintenant)}.`, '',
            n === 0 ? 'Tout va bien : aucun problème en cours.' : 'PROBLÈMES EN COURS :',
            ...controles.problemes.map((p) => `  ⚠ ${p.titre}${etat.problemes[p.cle] ? ` — depuis le ${dateLisible(new Date(etat.problemes[p.cle].depuis))}` : ''}\n    ${p.detail}`),
            '', 'ÉTAT DE TOUS LES CONTRÔLES :', ...blocControles(controles.lignes), ...PIED,
          ].join('\n'),
        },
        appliquer: (e) => ({ ...e, dernierRecap: jour }),
      });
    }
  }
  return envois;
}

/**
 * Échec d'une unité (OnFailure=) : mail IMMÉDIAT avec la fin de son journal — sauf si un mail pour cette unité est
 * parti il y a moins de 6 h (une unité qui échoue à chaque passe ne fait pas un mail par passe). PUR.
 */
export function planifierEchecUnite(etat: Etat, unite: string, journal: string, maintenant: Date, machine: string,
  opts: { minutee?: boolean } = {}): Envoi | null {
  const cle = cleUnite(unite);
  const iso = maintenant.toISOString();
  const s = etat.problemes[cle];
  if (s && maintenant.getTime() - Date.parse(s.dernierEnvoi) < SEUILS.rappelHeures * 3_600_000) return null;
  // 🔴🔴 (05/12/2026) unité déclenchée par un minuteur : pas de mail avant le 3e échec consécutif (compté par `compterEchecUnite`)
  if (opts.minutee && !s && (etat.echecsUnites?.[cle]?.n ?? 0) < SEUILS.echecsMinuteesAvantMail) return null;
  const titre = `Échec de ${unite}`;
  return {
    mail: {
      sujet: tronquer(`${PREFIXE_OBJET} ⚠ ${titre}`),
      corps: [
        `Serveur ${machine} : l'unité ${unite} vient d'échouer (${dateLisible(maintenant)}).${serieEchecs(etat, cle).replace(/^\n\s*/, ' ')}`, '',
        `30 DERNIÈRES LIGNES DU JOURNAL (journalctl -u ${unite}) :`, '',
        journal.trim() || '(journal vide ou illisible)', '',
        opts.minutee ? `Un mail « résolu » partira quand l'unité aura de nouveau réussi une passe.` : `Un mail « résolu » partira quand l'unité ne sera plus en échec.`,
        ...PIED,
      ].join('\n'),
    },
    appliquer: (e) => ({
      ...e,
      problemes: {
        ...e.problemes,
        [cle]: s ? { ...s, dernierEnvoi: iso } : { titre, detail: `journalctl -u ${unite}`, depuis: etat.echecsUnites?.[cle]?.depuis ?? iso, dernierEnvoi: iso,
          ...(opts.minutee ? { resolutionConstatee: true as const } : {}) },
      },
    }),
  };
}

// ── Envoi ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export type Expedier = (mail: Mail) => Promise<void>;

/**
 * Envoie les mails dans l'ordre et rend le nouvel état. Un mail parti → son effet est appliqué. Un échec → écrit dans le
 * journal (`journaliser`), plus aucun envoi pendant 30 min ; les mails non partis seront recalculés à la passe suivante.
 */
export async function executer(etat: Etat, envois: Envoi[], expedier: Expedier, maintenant: Date, journaliser: (m: string) => void): Promise<Etat> {
  if (envois.length === 0) return etat;
  if (etat.envoiEnEchec && maintenant.getTime() < Date.parse(etat.envoiEnEchec.prochainEssai)) {
    journaliser(`[surveillance] ${envois.length} mail(s) en attente, envoi suspendu jusqu'au ${dateLisible(new Date(etat.envoiEnEchec.prochainEssai))} (échec précédent : ${etat.envoiEnEchec.motif}) : ${envois.map((e) => e.mail.sujet).join(' | ')}`);
    return etat;
  }
  let courant: Etat = { ...etat };
  delete courant.envoiEnEchec;
  for (const envoi of envois) {
    try {
      await expedier(envoi.mail);
      courant = envoi.appliquer(courant);
      journaliser(`[surveillance] mail envoyé : ${envoi.mail.sujet}`);
    } catch (e) {
      const depuis = etat.envoiEnEchec?.depuis ?? maintenant.toISOString();
      const prochain = new Date(maintenant.getTime() + SEUILS.echecEnvoiAttenteMinutes * 60_000).toISOString();
      journaliser(`[surveillance] ÉCHEC D'ENVOI (prochain essai dans ${SEUILS.echecEnvoiAttenteMinutes} min) : ${envoi.mail.sujet} — ${motif(e)}`);
      return { ...courant, envoiEnEchec: { depuis, prochainEssai: prochain, motif: motif(e) } };
    }
  }
  return courant;
}

/** Ce que `--essai` affiche : les contrôles, puis chaque mail qui PARTIRAIT. PUR. */
export function rendreEssai(controles: Controles | null, envois: Envoi[], destinataire: string): string {
  const l: string[] = [];
  if (controles) l.push('CONTRÔLES :', ...blocControles(controles.lignes), '');
  if (envois.length === 0) l.push('Aucun mail ne partirait.');
  for (const e of envois) l.push('──── MAIL QUI SERAIT ENVOYÉ (mode essai : rien n\'est envoyé) ────', `À : ${destinataire}`, `Objet : ${e.mail.sujet}`, '', e.mail.corps, '');
  l.push('Mode essai : aucun mail envoyé, état non modifié.');
  return l.join('\n');
}
