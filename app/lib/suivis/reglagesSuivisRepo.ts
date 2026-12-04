import { query, withTransaction, type RequeteTx } from '../db/client';
import { refusCombinaison } from './modeAutomatisation';
import type { Auteur } from '../gestion/gestes';
import { colonneExisteMemo } from '../location/sondeLocation';
import { chainesDeDepart, differencesReglages, menuDuSuivi, reglagesParDefaut, verifierReglages, type CleSuiviReglable, type ReglagesSuivi } from './reglagesSuivis';
import { avecPremierMail, rangerChaine, type ChaineRelance } from './chainesRelances';
import type { Bibliotheque } from './modelesMail';
import type { EnvoiDuJournal, RaisonArret, SorteEnvoi } from './relancesSuivis';

/**
 * ══ 🔴🔴 LES RÉGLAGES DES SUIVIS ET LE JOURNAL DES ENVOIS (Arno, 03/12/2026) — LA BASE (migration 541). IMPUR. ═══════════════════════════════════════════
 * Sans la 541 (ou sans ligne) : les valeurs par défaut du code — celles d'avant — et aucune relance ne part (pas de journal des envois, pas de garde). Chaque
 * modification enregistre qui, quand, ancienne → nouvelle valeur (`gestion_suivi_reglage_journal`, en ajout seul).
 */
export const reglagesDisponibles = (): Promise<boolean> => colonneExisteMemo('gestion_suivi_reglage', 'cadence_alerte_jours');
export const journalEnvoisDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_suivi_envoi', 'raison');
/** 🔴 (03/12/2026, 543) la relance par modèle (un modèle ajouté) */
export const relanceParModeleDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_suivi_reglage_relance', 'actif');
/** 🔴 (03/12/2026, 545) le plafond anti-harcèlement ; sans la migration : les valeurs par défaut (6 mails / 60 jours) */
export const plafondDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_suivi_reglage', 'plafond_mails');
/** 🔴🔴 (04/12/2026, 551) l'écart minimum entre deux mails automatiques ; sans la migration : 7 jours */
export const ecartDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_suivi_reglage', 'ecart_min_jours');
/** 🔴🔴 (04/12/2026, 552) la bascule de l'année de l'avis et la période de transition (taxe foncière) ; sans la migration : 20/09, 01/09, 31/10 */
export const datesAnneeTfDisponibles = (): Promise<boolean> => colonneExisteMemo('gestion_suivi_reglage', 'tf_bascule_mois_jour');
/** 🔴 (04/12/2026, 546) les chaînes d'escalade ; sans la migration : les chaînes de départ (calculées des réglages) */
export const chainesDisponibles = (): Promise<boolean> => colonneExisteMemo('gestion_suivi_chaine', 'renvoi_jours');
/** 🔴 (04/12/2026, 547) la suite COMMUNE (une ligne « commun ») et le motif du destinataire au journal ; sans la 547 : deux lignes, comme avant */
export const communDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_suivi_envoi', 'motif_destinataire');
export const SANS_541 = 'Mise à jour de la base à appliquer (migration 541) : les réglages ne s’enregistrent pas encore (les valeurs d’avant s’appliquent).';

type Q = RequeteTx | typeof query;
interface LigneReglage { jours_avant: number; heure_debut: number; heure_fin: number; report_jour_ouvre: boolean; modele_premier: string; relances_actives: boolean;
  periodicites: Record<string, number> | null; echeance_mois_jour: string | null; jours_fenetre: number | null; lancement: string | null; cadence_alerte_jours: number; plafond_mails?: number | null; plafond_jours?: number | null; ecart_min_jours?: number | null;
  tf_bascule_mois_jour?: string | null; tf_transition_debut?: string | null; tf_transition_fin?: string | null }

/** Les réglages d'un suivi : la ligne en base posée sur les valeurs par défaut (un modèle sans ligne garde son défaut). LECTURE SEULE. */
export async function lireReglagesSuivi(c: CleSuiviReglable, q: Q = query, o: { verrouiller?: boolean } = {}): Promise<ReglagesSuivi> {
  const defaut = reglagesParDefaut(c);
  if (!(await reglagesDisponibles())) return defaut;
  const { rows } = await (q as typeof query)<LigneReglage>(
    `SELECT jours_avant, heure_debut, heure_fin, report_jour_ouvre, modele_premier, relances_actives, periodicites, echeance_mois_jour, jours_fenetre,
            lancement::text AS lancement, cadence_alerte_jours${(await plafondDisponible()) ? ', plafond_mails, plafond_jours' : ''}${(await ecartDisponible()) ? ', ecart_min_jours' : ''}${(await datesAnneeTfDisponibles()) ? ', tf_bascule_mois_jour, tf_transition_debut, tf_transition_fin' : ''} FROM gestion_suivi_reglage WHERE suivi = $1${o.verrouiller === true ? ' FOR UPDATE' : ''}`, [c]);
  const r = rows[0];
  if (r === undefined) return defaut;
  // 🔴 (03/12/2026, 543) + les lignes des modèles AJOUTÉS encore vivants (celle d'un modèle supprimé n'est plus montrée ; elle reste en base, pour le journal)
  const avec543 = await relanceParModeleDisponible();
  const rel = (await (q as typeof query)<{ modele: string; delai_jours: number; max_relances: number; modele_relance: string; actif?: boolean }>(
    `SELECT r.modele, r.delai_jours, r.max_relances, r.modele_relance${avec543 ? ', r.actif' : ''} FROM gestion_suivi_reglage_relance r WHERE r.suivi = $1
      ${avec543 ? `AND (r.modele !~ 'perso_' OR EXISTS (SELECT 1 FROM gestion_suivi_modele m WHERE m.suivi = r.suivi AND m.cle = r.modele AND m.supprime_le IS NULL))` : "AND r.modele !~ 'perso_'"}
      ORDER BY r.modifie_le, r.modele`, [c])).rows;
  const parModele = new Map(rel.map((x) => [x.modele, x]));
  const ajoutes = rel.filter((x) => /perso_/.test(x.modele)).map((x) => ({ modele: x.modele, delaiJours: Number(x.delai_jours), maxRelances: Number(x.max_relances), modeleRelance: x.modele_relance, actif: x.actif === true }));
  const lu: ReglagesSuivi = {
    suivi: c, joursAvant: Number(r.jours_avant), heureDebut: Number(r.heure_debut), heureFin: Number(r.heure_fin), reportJourOuvre: r.report_jour_ouvre === true,
    modelePremier: r.modele_premier, relancesActives: r.relances_actives === true,
    relances: [...defaut.relances.map((d) => { const x = parModele.get(d.modele); return x === undefined ? d : { modele: d.modele, delaiJours: Number(x.delai_jours), maxRelances: Number(x.max_relances), modeleRelance: x.modele_relance }; }),
      ...ajoutes],
    periodicites: { ...defaut.periodicites, ...Object.fromEntries(Object.entries(r.periodicites ?? {}).filter(([k, v]) => k in defaut.periodicites && Number.isInteger(v)).map(([k, v]) => [k, Number(v)])) },
    echeanceMoisJour: c === 'taxe_fonciere' ? (r.echeance_mois_jour ?? defaut.echeanceMoisJour) : null,
    joursFenetre: c === 'taxe_fonciere' ? (r.jours_fenetre ?? defaut.joursFenetre) : null,
    lancement: c === 'taxe_fonciere' ? (r.lancement ?? defaut.lancement) : null,
    tfBascule: c === 'taxe_fonciere' ? (r.tf_bascule_mois_jour ?? defaut.tfBascule) : null,
    tfTransitionDebut: c === 'taxe_fonciere' ? (r.tf_transition_debut ?? defaut.tfTransitionDebut) : null,
    tfTransitionFin: c === 'taxe_fonciere' ? (r.tf_transition_fin ?? defaut.tfTransitionFin) : null,
    cadenceAlerteJours: Number(r.cadence_alerte_jours),
    plafondMails: r.plafond_mails != null ? Number(r.plafond_mails) : defaut.plafondMails, plafondJours: r.plafond_jours != null ? Number(r.plafond_jours) : defaut.plafondJours,
    ecartMinJours: r.ecart_min_jours != null ? Number(r.ecart_min_jours) : defaut.ecartMinJours,
    chaines: [],
  };
  // 🔴🔴 (04/12/2026, 546) les chaînes : celles en base, sinon les chaînes de départ tirées de ces réglages ; la 1re étape = le premier mail
  const enBase = (await chainesDisponibles())
    ? (await (q as typeof query)<{ pour: 'locataire' | 'proprietaire'; etapes: { modele: string; delai_jours: number; envois: number | null; categorie?: string; modele_proprietaire?: string }[]; renvoi_jours: number }>(
      'SELECT pour, etapes, renvoi_jours FROM gestion_suivi_chaine WHERE suivi = $1', [c])).rows : [];
  // 🔴🔴 (04/12/2026) rangées dans les catégories de la frise ENREGISTRÉE ; une chaîne de la 546 (sans catégories) est rangée à la lecture, aux mêmes dates
  const config = (await (await import('./categoriesSuiviRepo')).lireCategories(c, lu.joursFenetre ?? undefined)).config;
  const { coteDuModeleSuivi, alignerChainesDuSuivi } = await import('./reglagesSuivis');
  // 🔴🔴 (Arno, 04/12/2026) la chaîne = la bibliothèque : lue (sans la 542, vide), pour aligner la chaîne sur ses modèles de relance
  const biblio = await (await import('./modelesMailRepo')).lireBibliotheque(c, q).catch(() => null);
  lu.chaines = chainesDeDepart(c, lu, config, biblio).map((d) => {
    let x = enBase.find((y) => y.pour === d.pour);
    // 🔴🔴 (04/12/2026) une suite COMMUNE sans sa ligne (avant la 547 ou avant le premier enregistrement) : les deux pistes de la 546 FUSIONNÉES — la piste du
    //    locataire (ses délais, ses catégories), chaque mail avec la version « propriétaire » de la même place
    if (x === undefined && d.pour === 'commun') {
      const loc = enBase.find((y) => y.pour === 'locataire'); const pro = enBase.find((y) => y.pour === 'proprietaire');
      if (loc !== undefined) x = { ...loc, pour: 'commun' as never, etapes: loc.etapes.map((e, k) => ({ ...e, modele_proprietaire: pro?.etapes[k]?.modele ?? e.modele })) };
    }
    const ch: ChaineRelance = x === undefined ? d : rangerChaine({ pour: d.pour, renvoiJours: Number(x.renvoi_jours),
      etapes: x.etapes.map((e) => ({ modele: e.modele, delaiJours: Number(e.delai_jours), envois: e.envois === null ? null : Number(e.envois), ...(e.categorie !== undefined ? { categorie: e.categorie } : {}),
        // 🔴 (04/12/2026) une version « propriétaire » absente reste absente (manquante, signalée) — plus de repli silencieux sur la base du locataire
        ...(d.pour === 'commun' && e.modele_proprietaire != null ? { modeleProprietaire: e.modele_proprietaire } : {}) })) },
      config, lu.joursAvant, (m) => coteDuModeleSuivi(c, m, d.pour));
    return avecPremierMail(ch, lu);
  });
  lu.chaines = alignerChainesDuSuivi(c, lu.chaines, lu, config, biblio);
  return lu;
}

/** Écrit l'état `apres` (la ligne du suivi et ses modèles) et une ligne de journal par changement. Dans la transaction `q`. */
export async function ecrireReglagesTx(q: RequeteTx, c: CleSuiviReglable, avant: ReglagesSuivi, apres: ReglagesSuivi, auteur: Auteur, biblio?: Bibliotheque | null): Promise<number> {
  const diff = differencesReglages(c, avant, apres, biblio);
  if (diff.length === 0) return 0;
  const par = auteur.libelle.trim() || 'inconnu';
  await q(`INSERT INTO gestion_suivi_reglage (suivi, jours_avant, heure_debut, heure_fin, report_jour_ouvre, modele_premier, relances_actives, periodicites, echeance_mois_jour,
                                              jours_fenetre, lancement, cadence_alerte_jours, modifie_le, modifie_par)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11::date, $12, now(), $13)
           ON CONFLICT (suivi) DO UPDATE SET jours_avant = EXCLUDED.jours_avant, heure_debut = EXCLUDED.heure_debut, heure_fin = EXCLUDED.heure_fin,
             report_jour_ouvre = EXCLUDED.report_jour_ouvre, modele_premier = EXCLUDED.modele_premier, relances_actives = EXCLUDED.relances_actives,
             periodicites = EXCLUDED.periodicites, echeance_mois_jour = EXCLUDED.echeance_mois_jour, jours_fenetre = EXCLUDED.jours_fenetre, lancement = EXCLUDED.lancement,
             cadence_alerte_jours = EXCLUDED.cadence_alerte_jours, modifie_le = now(), modifie_par = EXCLUDED.modifie_par`,
    [c, apres.joursAvant, apres.heureDebut, apres.heureFin, apres.reportJourOuvre, apres.modelePremier, apres.relancesActives, JSON.stringify(apres.periodicites),
      apres.echeanceMoisJour, apres.joursFenetre, apres.lancement, apres.cadenceAlerteJours, par]);
  if ((avant.plafondMails !== apres.plafondMails || avant.plafondJours !== apres.plafondJours) && await plafondDisponible()) {
    await q('UPDATE gestion_suivi_reglage SET plafond_mails = $2, plafond_jours = $3 WHERE suivi = $1', [c, apres.plafondMails, apres.plafondJours]);
  }
  if (avant.ecartMinJours !== apres.ecartMinJours && await ecartDisponible()) {
    await q('UPDATE gestion_suivi_reglage SET ecart_min_jours = $2 WHERE suivi = $1', [c, apres.ecartMinJours]);
  }
  if (c === 'taxe_fonciere' && (avant.tfBascule !== apres.tfBascule || avant.tfTransitionDebut !== apres.tfTransitionDebut || avant.tfTransitionFin !== apres.tfTransitionFin)
    && await datesAnneeTfDisponibles()) {
    await q('UPDATE gestion_suivi_reglage SET tf_bascule_mois_jour = $2, tf_transition_debut = $3, tf_transition_fin = $4 WHERE suivi = $1',
      [c, apres.tfBascule, apres.tfTransitionDebut, apres.tfTransitionFin]);
  }
  // 🔴🔴 (04/12/2026, 546) les chaînes modifiées (la 1re étape s'écrit aussi : le code la relit du premier mail)
  if (await chainesDisponibles()) {
    const commun = await communDisponible();
    for (const ch of apres.chaines) {
      const a = avant.chaines.find((x) => x.pour === ch.pour);
      if (a !== undefined && JSON.stringify(a) === JSON.stringify(ch)) continue;
      const ecrire = (pour: string, etapes: Record<string, unknown>[]) => q(`INSERT INTO gestion_suivi_chaine (suivi, pour, etapes, renvoi_jours, modifie_le, modifie_par) VALUES ($1, $2, $3::jsonb, $4, now(), $5)
               ON CONFLICT (suivi, pour) DO UPDATE SET etapes = EXCLUDED.etapes, renvoi_jours = EXCLUDED.renvoi_jours, modifie_le = now(), modifie_par = EXCLUDED.modifie_par`,
        [c, pour, JSON.stringify(etapes), ch.renvoiJours, par]);
      const base = (e: (typeof ch.etapes)[number], m: string) => ({ modele: m, delai_jours: e.delaiJours, envois: e.envois, ...(e.categorie !== undefined ? { categorie: e.categorie } : {}) });
      if (ch.pour !== 'commun') { await ecrire(ch.pour, ch.etapes.map((e) => base(e, e.modele))); continue; }
      // 🔴🔴 (04/12/2026) la suite commune : sa ligne (547) ; sans la 547, les deux lignes d'avant (la même suite, une version chacune)
      if (commun) await ecrire('commun', ch.etapes.map((e) => ({ ...base(e, e.modele), modele_proprietaire: e.modeleProprietaire ?? e.modele })));
      else { await ecrire('locataire', ch.etapes.map((e) => base(e, e.modele))); await ecrire('proprietaire', ch.etapes.map((e) => base(e, e.modeleProprietaire ?? e.modele))); }
    }
  }
  const avec543 = await relanceParModeleDisponible();
  for (const r of apres.relances) {
    const a = avant.relances.find((x) => x.modele === r.modele);
    if (a !== undefined && a.delaiJours === r.delaiJours && a.maxRelances === r.maxRelances && a.modeleRelance === r.modeleRelance && a.actif === r.actif) continue;
    if (avec543 && r.actif !== undefined) {
      await q(`INSERT INTO gestion_suivi_reglage_relance (suivi, modele, delai_jours, max_relances, modele_relance, actif, modifie_le, modifie_par) VALUES ($1, $2, $3, $4, $5, $6, now(), $7)
               ON CONFLICT (suivi, modele) DO UPDATE SET delai_jours = EXCLUDED.delai_jours, max_relances = EXCLUDED.max_relances, modele_relance = EXCLUDED.modele_relance,
                 actif = EXCLUDED.actif, modifie_le = now(), modifie_par = EXCLUDED.modifie_par`, [c, r.modele, r.delaiJours, r.maxRelances, r.modeleRelance, r.actif, par]);
      continue;
    }
    await q(`INSERT INTO gestion_suivi_reglage_relance (suivi, modele, delai_jours, max_relances, modele_relance, modifie_le, modifie_par) VALUES ($1, $2, $3, $4, $5, now(), $6)
             ON CONFLICT (suivi, modele) DO UPDATE SET delai_jours = EXCLUDED.delai_jours, max_relances = EXCLUDED.max_relances, modele_relance = EXCLUDED.modele_relance,
               modifie_le = now(), modifie_par = EXCLUDED.modifie_par`, [c, r.modele, r.delaiJours, r.maxRelances, r.modeleRelance, par]);
  }
  for (const d of diff) {
    await q(`INSERT INTO gestion_suivi_reglage_journal (suivi, champ, libelle, ancienne, nouvelle, pose_par_id, pose_par) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [c, d.champ, d.libelle, d.ancienne, d.nouvelle, auteur.id, par]);
  }
  return diff.length;
}

export type IssueReglages = { etat: 'ok'; changements: number; reglages: ReglagesSuivi } | { etat: 'refus'; motif: string } | { etat: 'sans_schema'; motif: string };

/** Enregistre la saisie des réglages d'un suivi (relue sous verrou, vérifiée) ; l'interrupteur des relances n'y passe pas (`poserRelancesActives`). */
export async function enregistrerReglagesSuivi(c: CleSuiviReglable, brut: unknown, auteur: Auteur): Promise<IssueReglages> {
  if (!(await reglagesDisponibles())) return { etat: 'sans_schema', motif: SANS_541 };
  // 🔴 (03/12/2026) le menu VIVANT du suivi : ses modèles supprimés retirés, ses modèles ajoutés compris
  const biblio = await (await import('./modelesMailRepo')).lireBibliotheque(c);
  return withTransaction(async (q) => {
    const avant = await lireReglagesSuivi(c, q, { verrouiller: true });
    const v = verifierReglages(c, brut, avant, menuDuSuivi(c, biblio), biblio);
    if (!v.ok) return { etat: 'refus' as const, motif: v.motif };
    const n = await ecrireReglagesTx(q, c, avant, v.reglages, auteur, biblio);
    return { etat: 'ok' as const, changements: n, reglages: v.reglages };
  });
}

/** L'interrupteur des relances automatiques d'un suivi (journalisé : « Relances automatiques : désactivées → activées »). */
export async function poserRelancesActives(c: CleSuiviReglable, actif: boolean, auteur: Auteur): Promise<IssueReglages> {
  if (!(await reglagesDisponibles())) return { etat: 'sans_schema', motif: SANS_541 };
  // 🔴🔴 (Arno, 04/12/2026) ② ne s'active JAMAIS sans ① (la règle de `modeAutomatisation`, la même que l'écran et le moteur)
  if (actif) {
    const { premierAutomatiqueActif } = await import('./modeAutomatisationRepo');
    const refus = refusCombinaison({ premier: await premierAutomatiqueActif(c), relances: true });
    if (refus !== null) return { etat: 'refus', motif: `${refus} Rien n’a été modifié.` };
  }
  return withTransaction(async (q) => {
    const avant = await lireReglagesSuivi(c, q, { verrouiller: true });
    const n = await ecrireReglagesTx(q, c, avant, { ...avant, relancesActives: actif }, auteur);
    return { etat: 'ok' as const, changements: n, reglages: { ...avant, relancesActives: actif } };
  });
}

/** Le journal des modifications des réglages d'un suivi (les plus récentes d'abord). LECTURE SEULE. */
export async function journalDesReglages(c: CleSuiviReglable): Promise<{ le: string; libelle: string; ancienne: string; nouvelle: string; par: string }[]> {
  if (!(await reglagesDisponibles())) return [];
  return (await query<{ le: string; libelle: string; ancienne: string; nouvelle: string; par: string }>(
    `SELECT to_char(pose_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, libelle, ancienne, nouvelle, pose_par AS par
       FROM gestion_suivi_reglage_journal WHERE suivi = $1 ORDER BY pose_le DESC, id DESC LIMIT 60`, [c])).rows;
}

// ── LE JOURNAL DES ENVOIS PAR ÉCHÉANCE ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Le journal des envois d'un suivi (le calcul des relances). LECTURE SEULE. */
export async function journalDesEnvois(c: CleSuiviReglable, q: Q = query): Promise<EnvoiDuJournal[]> {
  if (!(await journalEnvoisDisponible())) return [];
  const { rows } = await (q as typeof query)<{ lot: string; personne: string; echeance: string; sorte: SorteEnvoi; rang: number | null; jour: string; raison: string | null; modele: string | null }>(
    `SELECT lot_id::text AS lot, personne, echeance, sorte, rang, jour::text AS jour, raison, modele FROM gestion_suivi_envoi WHERE suivi = $1 ORDER BY pose_le, id`, [c]);
  return rows.map((r) => ({ lotId: Number(r.lot), personne: r.personne, echeance: r.echeance, sorte: r.sorte, rang: r.rang === null ? null : Number(r.rang), jour: r.jour, raison: r.raison, modele: r.modele }));
}

/** Les dernières lignes du journal des envois, pour la carte « Journal des passages » (premiers envois, relances, arrêts). LECTURE SEULE. */
export async function derniersEnvois(c: CleSuiviReglable): Promise<{ le: string; jour: string; sorte: SorteEnvoi; rang: number | null; raison: string | null; modele: string | null; logement: string; personne: string }[]> {
  if (!(await journalEnvoisDisponible())) return [];
  return (await query<{ le: string; jour: string; sorte: SorteEnvoi; rang: number | null; raison: string | null; modele: string | null; logement: string; personne: string }>(
    `SELECT to_char(e.pose_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS le, e.jour::text AS jour, e.sorte, e.rang, e.raison, e.modele, e.personne,
            coalesce(nullif(concat_ws(', ', nullif(btrim(l.adresse), ''), nullif(btrim(l.commune), '')), ''), 'Bien ' || l.id) AS logement
       FROM gestion_suivi_envoi e JOIN gestion_annuaire_lot l ON l.id = e.lot_id WHERE e.suivi = $1 ORDER BY e.pose_le DESC, e.id DESC LIMIT 60`, [c])).rows;
}

/** Une ligne au journal des envois (dans la transaction de la passe). Le doublon du jour (index unique) n'écrit rien : rend `false`. */
export async function noterEnvoi(q: RequeteTx, c: CleSuiviReglable, e: { lotId: number; personne: string; echeance: string; sorte: SorteEnvoi; rang?: number | null;
  modele?: string | null; raison?: RaisonArret | null; jour: string; cle?: string | null; par: string;
  /** 🔴🔴 (04/12/2026, 547) pourquoi ce destinataire (locataire en place, bien vacant, préavis) */ motif?: string }): Promise<boolean> {
  if (!(await journalEnvoisDisponible())) return true;
  if (e.motif !== undefined && await colonneExisteMemo('gestion_suivi_envoi', 'motif_destinataire')) {
    const r = await q(`INSERT INTO gestion_suivi_envoi (suivi, lot_id, personne, echeance, sorte, rang, modele, raison, jour, cle_idempotence, pose_par, motif_destinataire)
                       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10, $11, $12) ON CONFLICT DO NOTHING RETURNING id`,
      [c, e.lotId, e.personne, e.echeance, e.sorte, e.rang ?? null, e.modele ?? null, e.raison ?? null, e.jour, e.cle ?? null, e.par.trim() || 'inconnu', e.motif]);
    return r.rows.length > 0;
  }
  const r = await q(`INSERT INTO gestion_suivi_envoi (suivi, lot_id, personne, echeance, sorte, rang, modele, raison, jour, cle_idempotence, pose_par)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10, $11) ON CONFLICT DO NOTHING RETURNING id`,
    [c, e.lotId, e.personne, e.echeance, e.sorte, e.rang ?? null, e.modele ?? null, e.raison ?? null, e.jour, e.cle ?? null, e.par.trim() || 'inconnu']);
  return r.rows.length > 0;
}

/**
 * 🔴🔴 LA RÈGLE D'ARRÊT : « La chaîne de relances d'une échéance s'arrête DÉFINITIVEMENT dès qu'un utilisateur valide la réception du justificatif dans la
 * modale « Justificatif reçu » » — appelée par l'enregistrement du justificatif (Entretiens, suivis annuels), après son écriture. Sans la 541 : rien. Ne lève
 * jamais (le justificatif est déjà enregistré ; l'échéance a changé, ce qui arrête la chaîne de toute façon).
 */
export async function noterArretJustificatif(c: CleSuiviReglable, x: { lotId: number; personnes: readonly string[]; echeances: readonly string[]; auteur: Auteur }): Promise<void> {
  try {
    if (!(await journalEnvoisDisponible()) || x.personnes.length === 0 || x.echeances.length === 0) return;
    const jour = (await query<{ j: string }>(`SELECT (now() AT TIME ZONE 'Europe/Paris')::date::text AS j`)).rows[0].j;
    for (const p of x.personnes) for (const e of x.echeances) {
      await query(`INSERT INTO gestion_suivi_envoi (suivi, lot_id, personne, echeance, sorte, raison, jour, pose_par) VALUES ($1, $2, $3, $4, 'arret', 'justificatif', $5::date, $6)`,
        [c, x.lotId, p, e, jour, x.auteur.libelle.trim() || 'inconnu']);
    }
  } catch (e) { console.warn('[suivis] arrêt des relances non noté : %s', (e as Error)?.message ?? 'erreur'); }
}
