import { query, withTransaction, type RequeteTx } from '../db/client';
// 🔴🔴 (Arno, 03/12/2026) un mail de suivi part TOUJOURS avec le bien de sa ligne (sa clé) — sinon rien n'est mis en file, l'échec est journalisé
import { relancesAutomatiques } from './modeAutomatisation';
import { premierAutomatiqueActif } from './modeAutomatisationRepo';
import { exigerBienDuSuivi } from '../location/bienDuSuivi';
import { brouillonMailSyndic, formulePour } from '../gestion/mailSyndic';
import { momentParis } from '../location/alerteVingt';
import { colonneExisteMemo } from '../location/sondeLocation';
import { personneDeLigne, planDuPassage } from '../location/rappelEntretien';
import { refusModeleHorsReserve, reserveDeLigne, texteModeleEntretien, type CleModeleEntretien } from '../location/mailEntretien';
import { statutEcheance, type LigneEntretien } from '../location/suiviEntretien';
import type { DepsRappels } from '../location/rappelEntretienRepo';
import { categorieDesEcheances, statutEcheanceSuivi } from './moteurSuivi';
import { CONFIGS_SUIVIS } from './configSuivis';
import { refusModeleSuivi, texteModeleSuivi, type CleModeleSuivi } from './modelesSuivis';
import { destinatairesDeLaLigne, planMailQuinzeSeptembre, planRappelsSuivi } from './passagesSuivis';
import { cleModeleReglage, coteDuModeleSuivi, dansLeCreneau, jourDuPremierEnvoi, jourDuProchainPassageRegle, libelleModeleReglage, type CleSuiviReglable, type ReglagesSuivi } from './reglagesSuivis';
import { journalDesEnvois, journalEnvoisDisponible, lireReglagesSuivi, noterEnvoi } from './reglagesSuivisRepo';
import { cleDestinataire, cleEnvoiRelance, LIBELLES_ARRET, planRelances, type EnvoiDuJournal, type RelancePrevue, type UniteRelance } from './relancesSuivis';
import { moduleSuiviActif } from './modulesSuivisRepo';
import type { LigneDestinee } from './destinataireDossier';
import { refusModeleBiblio, texteDuModele, type Bibliotheque } from './modelesMail';
import { lireBibliotheque } from './modelesMailRepo';

/**
 * ══ 🔴🔴 LES RELANCES AUTOMATIQUES DES SUIVIS (Arno, 03/12/2026) — LA PASSE ET L'APERÇU. IMPUR (base, mise en file). ═══════════════════════════════════════
 * La chaîne (`relancesSuivis.ts`) appliquée aux lignes du suivi : appelée par la minuterie du serveur web, APRÈS le premier mail du jour, dans le créneau réglé
 * du suivi. Interrupteur des relances DÉSACTIVÉ (défaut) : AUCUN mail, rien n'est écrit (l'aperçu dit ce qui partirait). Module inactif : rien. Sans la 541
 * (pas de journal des envois, donc aucune garde contre le double envoi) : rien. Activé : SOUS VERROU, chaque relance est notée au journal (index unique : une
 * par destinataire et par jour) avec le lien mail ↔ ligne (origine « automatique »), les arrêts (« relances épuisées, à traiter à la main », « adresse
 * e-mail manquante ») aussi ; PUIS les mails sont mis en file — la boîte Gestion, un seul destinataire, sans copie ni copie cachée, le bien pour cible.
 */
const VERROU: Record<CleSuiviReglable, number> = { entretiens: 1, assurance_locataire: 2, assurance_pno: 3, taxe_fonciere: 4 };
const titre = (c: CleSuiviReglable): string => CONFIGS_SUIVIS[c]!.titre;
export const auteurRelance = (c: CleSuiviReglable): string => `Relance automatique — ${titre(c)}`;

/** Les destinataires (chaînes) des lignes du suivi au `jour` : leurs échéances ouvertes (premier mail dû ou passé, pas de justificatif), leurs mails. PUR. */
export function unitesDesLignes(c: CleSuiviReglable, lignes: readonly LigneEntretien[], jour: string, r: ReglagesSuivi): UniteRelance[] {
  const joursAlerte = CONFIGS_SUIVIS[c]!.regles.joursAlerte;
  const out: UniteRelance[] = [];
  for (const l of lignes) {
    if (l.sansDestinataire === true) continue;
    const ouvertes = l.echeances.filter((e) => {
      if (e.dateAnniversaire === null) return false;
      const s = c === 'entretiens' ? statutEcheance(e, jour) : statutEcheanceSuivi(e, jour, joursAlerte);
      return s !== 'a_jour' && s !== 'date_a_renseigner' && jourDuPremierEnvoi(e.dateAnniversaire, r) <= jour;
    }).map((e) => ({ cle: c === 'entretiens' ? `${e.entretienId}:${e.dateAnniversaire}` : e.dateAnniversaire!, date: e.dateAnniversaire!, periodiciteMois: e.periodiciteMois }));
    if (ouvertes.length === 0) continue;
    const logement = l.logement ?? `Bien ${l.lotId}`;
    const mails = (l.mails ?? []).map((m) => ({ le: m.le, modele: m.modele, a: m.a }));
    if (c === 'entretiens') {
      const d = l as LigneDestinee;
      out.push({ cle: l.cle, lotId: l.lotId, lotCle: l.lotCle, personne: personneDeLigne(l), nom: l.locataire.nom, a: [...l.locataire.emails], pour: l.pour === 'proprietaire' ? 'proprietaire' : 'locataire',
        logement, echeances: ouvertes, mails, ...(l.pour === 'proprietaire' ? { proprietaireId: l.locataire.locataireId } : { locataireId: l.locataire.locataireId }),
        // 🔴🔴 (04/12/2026) les mails partis à l'autre destinataire du bien (la chaîne continue) ; pourquoi ce destinataire
        ...(d.mailsAutreDestinataire !== undefined ? { mailsDuDossier: d.mailsAutreDestinataire.map((m) => ({ le: m.le, modele: m.modele, a: m.a })) } : {}),
        ...(d.motifDestinataire !== undefined ? { motifDestinataire: d.motifDestinataire } : {}) });
      continue;
    }
    for (const d of destinatairesDeLaLigne(l)) {
      // un mail compte pour le destinataire qui l'a reçu (chaque copropriétaire a sa chaîne)
      const siens = l.pour === 'proprietaire' ? mails.filter((m) => m.a.some((x) => d.a.map((y) => y.toLowerCase()).includes(x.toLowerCase()))) : mails;
      out.push({ cle: l.cle, lotId: l.lotId, lotCle: l.lotCle, personne: d.personne, nom: d.nom, a: d.a, pour: l.pour === 'proprietaire' ? 'proprietaire' : 'locataire', logement,
        echeances: ouvertes, mails: siens, ...(d.locataireId !== undefined ? { locataireId: d.locataireId } : {}), ...(d.proprietaireId !== undefined ? { proprietaireId: d.proprietaireId } : {}) });
    }
  }
  return out;
}

/** Le refus du modèle de relance pour la ligne (la réserve de sa catégorie du jour — la règle d'un envoi à la main), ou `null`. PUR. */
export function refusRelance(c: CleSuiviReglable, l: LigneEntretien | undefined, base: string, u: UniteRelance, jour: string, biblio: Bibliotheque | null = null): string | null {
  if (l === undefined) return 'la ligne n’est plus suivie';
  const cle = cleModeleReglage(c, base, u.pour);
  // 🔴 (03/12/2026) la bibliothèque du suivi : un modèle supprimé, ou ajouté hors de sa catégorie, est refusé comme à la main
  const refus = biblio !== null
    ? refusModeleBiblio(c, cle, c === 'entretiens' ? { reserveEntretien: reserveDeLigne(l, jour), pour: u.pour } : { categorieSuivi: categorieDesEcheances(l.echeances, jour, CONFIGS_SUIVIS[c]!.regles.joursAlerte) }, biblio)
    : c === 'entretiens'
      ? refusModeleHorsReserve(cle as CleModeleEntretien, reserveDeLigne(l, jour), u.pour)
      : refusModeleSuivi(c, cle, categorieDesEcheances(l.echeances, jour, CONFIGS_SUIVIS[c]!.regles.joursAlerte));
  return refus === null ? null : `relance « ${libelleModeleReglage(c, base, biblio)} » hors de la réserve de la ligne : à faire à la main`;
}

/** Les destinataires qui reçoivent un premier mail ce jour (« lot:personne ») : jamais une relance le même jour. */
function premiersDuJour(c: CleSuiviReglable, lignes: readonly LigneEntretien[], jour: string, r: ReglagesSuivi, journal: readonly EnvoiDuJournal[], traces?: ReadonlySet<string>): Set<string> {
  const out = new Set(journal.filter((j) => j.sorte === 'premier' && j.jour === jour).map((j) => cleDestinataire(j.lotId, j.personne)));
  if (traces === undefined) return out;
  if (c === 'entretiens') for (const x of planDuPassage(lignes, jour, traces, r).rappels) out.add(cleDestinataire(x.lotId, x.pour === 'proprietaire' ? `p${x.locataireId}` : String(x.locataireId)));
  else if (c === 'taxe_fonciere') for (const x of planMailQuinzeSeptembre(lignes, jour, traces, r).mails) for (const b of x.lots) out.add(cleDestinataire(b.lotId, x.personne));
  else for (const x of planRappelsSuivi(c, lignes, jour, traces, r).rappels) out.add(cleDestinataire(x.lotId, x.personne));
  return out;
}

async function lignesDuSuivi(c: CleSuiviReglable, jour: string): Promise<LigneEntretien[]> {
  // 🔴🔴 (Arno, 04/12/2026) un sujet = un seul destinataire : chaque échéance au locataire en place à la date anniversaire, sinon au propriétaire
  if (c === 'entretiens') return (await import('./destinataireDossierRepo')).lignesDesEnvoisAuto((await (await import('../location/suiviEntretienRepo')).lireSuiviEntretiens({ nonLus: false, aujourdhui: jour })).lignes);
  return (await (await import('./suiviAnnuelRepo')).lireSuiviAnnuel(c, { nonLus: false, aujourdhui: jour })).lignes;
}

/** Le mail d'une relance (UN destinataire ; taxe foncière : tous ses biens). PUR. */
export function texteRelance(c: CleSuiviReglable, x: { unite: UniteRelance; ligne: LigneEntretien; modele: string; rang: number; jour: string; biens?: { logement: string; vacant?: boolean }[] },
  biblio: Bibliotheque | null = null): { objet: string; texte: string } {
  const cle = cleModeleReglage(c, x.modele, x.unite.pour);
  if (biblio !== null) {
    const ouvertesB = new Set(x.unite.echeances.map((e) => e.cle));
    const echeanceB = [...x.unite.echeances].sort((a, b) => a.date.localeCompare(b.date))[0].date;
    const t = texteDuModele(c, cle, c === 'entretiens'
      ? { logement: x.unite.logement, aujourdhui: x.jour, rang: x.rang, echeances: x.ligne.echeances.filter((e) => ouvertesB.has(`${e.entretienId}:${e.dateAnniversaire}`)) }
      : { logement: x.unite.logement, aujourdhui: x.jour, rang: x.rang, echeance: echeanceB, ...(x.biens !== undefined && x.biens.length > 1 ? { biens: x.biens, annee: Number(echeanceB.slice(0, 4)) } : {}) }, biblio);
    if (t !== null) return t;
  }
  if (c === 'entretiens') {
    const ouvertes = new Set(x.unite.echeances.map((e) => e.cle));
    return texteModeleEntretien(cle as CleModeleEntretien, { logement: x.unite.logement, echeances: x.ligne.echeances.filter((e) => ouvertes.has(`${e.entretienId}:${e.dateAnniversaire}`)), aujourdhui: x.jour, rang: x.rang });
  }
  const echeance = [...x.unite.echeances].sort((a, b) => a.date.localeCompare(b.date))[0].date;
  return texteModeleSuivi(c, cle as CleModeleSuivi, { logement: x.unite.logement, echeance, aujourdhui: x.jour, rang: x.rang,
    ...(x.biens !== undefined && x.biens.length > 1 ? { biens: x.biens, annee: Number(echeance.slice(0, 4)) } : {}) });
}

/** Les relances regroupées par mail : un mail par destinataire ; la taxe foncière, un par propriétaire et par modèle (tous ses biens, comme le 15 septembre). PUR. */
export function regrouperRelances(c: CleSuiviReglable, relances: readonly RelancePrevue[]): RelancePrevue[][] {
  if (c !== 'taxe_fonciere') return relances.map((x) => [x]);
  const par = new Map<string, RelancePrevue[]>();
  for (const x of relances) par.set(`${x.unite.personne}|${x.modele}`, [...(par.get(`${x.unite.personne}|${x.modele}`) ?? []), x]);
  return [...par.values()];
}

export interface ApercuRelances {
  disponible: boolean; actives: boolean; jour: string;
  relances: { cle: string; logement: string; nom: string; a: string[]; rang: number; modele: string; origine: string; dernier: string }[];
  arrets: { cle: string; logement: string; nom: string; motif: string }[];
  ignores: { cle: string; logement: string; nom: string; motif: string }[];
}

/** 🔴 Carte 4 : les relances qui partiraient au prochain passage (« Relance n°k »), même désactivées ; les arrêts et les relances ignorées. LECTURE SEULE. */
export async function apercuRelances(c: CleSuiviReglable, o: { maintenant?: Date } = {}): Promise<ApercuRelances> {
  const r = await lireReglagesSuivi(c);
  const jour = jourDuProchainPassageRegle(momentParis(o.maintenant ?? new Date()), r);
  const disponible = await journalEnvoisDisponible();
  if (!disponible) return { disponible, actives: r.relancesActives, jour, relances: [], arrets: [], ignores: [] };
  const lignes = await lignesDuSuivi(c, jour);
  const journal = await journalDesEnvois(c);
  const traces = await tracesPremiers(c);
  const biblio = await lireBibliotheque(c);
  const plan = planRelances(unitesDesLignes(c, lignes, jour, r), jour, r, journal,
    { exclus: premiersDuJour(c, lignes, jour, r, journal, traces), refusModele: (m, u) => refusRelance(c, lignes.find((l) => l.cle === u.cle), m, u, jour, biblio), cote: (m, pour) => coteDuModeleSuivi(c, m, pour, biblio) });
  return {
    disponible, actives: r.relancesActives, jour,
    relances: plan.relances.map((x) => ({ cle: `${x.unite.cle}:${x.unite.personne}`, logement: x.unite.logement, nom: x.unite.nom, a: [...x.unite.a], rang: x.rang,
      modele: libelleModeleReglage(c, x.modele, biblio), origine: libelleModeleReglage(c, x.origine, biblio), dernier: x.dernier })),
    arrets: plan.arrets.map((x) => ({ cle: `${x.unite.cle}:${x.unite.personne}`, logement: x.unite.logement, nom: x.unite.nom, motif: LIBELLES_ARRET[x.raison] })),
    ignores: plan.ignores.map((x) => ({ cle: `${x.unite.cle}:${x.unite.personne}`, logement: x.unite.logement, nom: x.unite.nom, motif: x.motif })),
  };
}

/** Les traces des premiers mails (le plan du premier mail les exclut ; ici, pour ne pas relancer le jour même d'un premier mail). LECTURE SEULE. */
async function tracesPremiers(c: CleSuiviReglable): Promise<Set<string> | undefined> {
  try {
    if (c === 'entretiens') {
      const avec533 = await colonneExisteMemo('gestion_location_rappel_entretien', 'proprietaire_id');
      const { rows } = await query<{ loc: string; ent: string; d: string }>(
        `SELECT ${avec533 ? "coalesce(locataire_id::text, 'p' || proprietaire_id::text)" : 'locataire_id::text'} AS loc, entretien_id::text AS ent, date_anniversaire::text AS d FROM gestion_location_rappel_entretien`);
      return new Set(rows.map((x) => `${x.loc}:${x.ent}:${x.d}`));
    }
    if (c === 'taxe_fonciere') {
      const { rows } = await query<{ p: string; a: string }>(`SELECT personne AS p, extract(year FROM echeance)::int::text AS a FROM gestion_suivi_rappel WHERE suivi = 'taxe_fonciere' AND to_char(echeance, 'MM-DD') = '09-15'`);
      return new Set(rows.map((x) => `${x.p}:${x.a}`));
    }
    const { rows } = await query<{ lot: string; p: string; e: string }>('SELECT lot_id::text AS lot, personne AS p, echeance::text AS e FROM gestion_suivi_rappel WHERE suivi = $1', [c]);
    return new Set(rows.map((x) => `${c}:${x.lot}:${x.p}:${x.e}`));
  } catch { return undefined; }
}

export type IssueRelances =
  | { etat: 'hors_fenetre' | 'sans_schema' | 'module_inactif'; jour: string }
  | { etat: 'interrupteur_coupe'; jour: string; auraientPu: number }
  | { etat: 'passe'; jour: string; envoyes: number; arrets: number; echecs: number };

/** UNE PASSE DES RELANCES d'un suivi (voir l'en-tête). Ne lève pas pour un mail : un échec de mise en file est compté, les autres partent. */
export async function passeRelancesSuivi(c: CleSuiviReglable, d: DepsRappels = {}): Promise<IssueRelances> {
  const m = momentParis(d.maintenant ?? new Date());
  const r = await lireReglagesSuivi(c);
  if (!dansLeCreneau(m, r)) return { etat: 'hors_fenetre', jour: m.jour };
  if (!(await moduleSuiviActif(c))) return { etat: 'module_inactif', jour: m.jour };
  if (!(await journalEnvoisDisponible())) return { etat: 'sans_schema', jour: m.jour };
  // 🔴 l'interrupteur des relances DÉSACTIVÉ (défaut) : AUCUN mail, RIEN n'est écrit
  // 🔴🔴 (Arno, 04/12/2026) et jamais sans ① « Envoi automatique du premier mail »
  const premierActif = await premierAutomatiqueActif(c);
  if (!relancesAutomatiques(r, premierActif)) return { etat: 'interrupteur_coupe', jour: m.jour, auraientPu: 0 };
  const lignes = await lignesDuSuivi(c, m.jour);
  const avec533 = c === 'entretiens' ? await colonneExisteMemo('gestion_location_rappel_entretien', 'proprietaire_id') : true;
  const biblio = await lireBibliotheque(c);
  const decision = await withTransaction(async (q) => {
    await q('SELECT pg_advisory_xact_lock(541, $1::int)', [VERROU[c]]);
    const relu = await lireReglagesSuivi(c, q);
    if (!relancesAutomatiques(relu, await premierAutomatiqueActif(c)) || !(await moduleSuiviActif(c))) return { mails: [] as RelancePrevue[][], arrets: 0 };
    const journal = await journalDesEnvois(c, q);
    const plan = planRelances(unitesDesLignes(c, lignes, m.jour, relu), m.jour, relu, journal,
      { exclus: premiersDuJour(c, lignes, m.jour, relu, journal), refusModele: (mod, u) => refusRelance(c, lignes.find((l) => l.cle === u.cle), mod, u, m.jour, biblio), cote: (mod, pour) => coteDuModeleSuivi(c, mod, pour, biblio) });
    let arrets = 0;
    for (const a of plan.arrets) {
      if (await noterEnvoi(q, c, { lotId: a.unite.lotId, personne: a.unite.personne, echeance: a.echeance, sorte: 'arret', raison: a.raison, modele: a.origine, jour: m.jour, par: auteurRelance(c) })) arrets += 1;
    }
    const mails: RelancePrevue[][] = [];
    for (const groupe of regrouperRelances(c, plan.relances.filter((x) => c !== 'entretiens' || x.unite.pour !== 'proprietaire' || avec533))) {
      const tete = groupe[0];
      const cle = cleEnvoiRelance(c, tete.unite.lotId, tete.unite.personne, m.jour);
      const retenus: RelancePrevue[] = [];
      for (const x of groupe) {
        const ok = await noterEnvoi(q, c, { lotId: x.unite.lotId, personne: x.unite.personne, echeance: x.echeance, sorte: 'relance', rang: x.rang,
          ...(x.unite.motifDestinataire !== undefined ? { motif: x.unite.motifDestinataire } : {}),
          modele: cleModeleReglage(c, x.modele, x.unite.pour), jour: m.jour, cle, par: auteurRelance(c) });
        if (ok) retenus.push(x);
      }
      if (retenus.length === 0) continue;
      await noterLeMail(q, c, retenus[0], cle);
      if (c === 'taxe_fonciere' && retenus.length > 1) {
        await (await import('./suiviAnnuelRepo')).noterAutresBiensDuMail('taxe_fonciere', cle, retenus[0].unite.lotId, retenus.map((x) => x.unite.lotId), (s, v) => q(s, v));
      }
      mails.push(retenus);
    }
    return { mails, arrets };
  });
  if (decision.mails.length === 0) return { etat: 'passe', jour: m.jour, envoyes: 0, arrets: decision.arrets, echecs: 0 };
  // PUIS la mise en file (le journal est validé : un rejeu n'enverra jamais deux fois le même jour)
  const enFile = d.enFile ?? (await import('../gestion/fileEnvoiRepo')).mettreEnFile;
  const sig = await (d.signature ?? (async () => (await import('../gestion/signatureImagesReel')).signatureHtmlDeGestion().catch(() => '')))();
  let echecs = 0;
  for (const groupe of decision.mails) {
    const tete = groupe[0];
    const ligne = lignes.find((l) => l.cle === tete.unite.cle)!;
    // 🔴🔴 (04/12/2026) {rang} : la place du mail après la date + ses renvois (« Relance n°3 », puis n°4, n°5)
    const t = texteRelance(c, { unite: tete.unite, ligne, modele: tete.modele, rang: tete.rangTexte, jour: m.jour, biens: groupe.map((x) => ({ logement: x.unite.logement })) }, biblio);
    const b = brouillonMailSyndic({ objet: t.objet, surlignage: null, corps: `${formulePour([...tete.unite.a], {})}\n\n${t.texte}\n\n\n` }, { html: sig });
    try {
      // 🔴 un mail nominatif : UNE seule adresse de destinataire (la ligne), sans copie ni copie cachée
      await enFile({ cleIdempotence: cleEnvoiRelance(c, tete.unite.lotId, tete.unite.personne, m.jour), brouillonId: null, filId: null, repondAMessageId: null, voie: 'nouveau',
        a: [...tete.unite.a], cc: [], cci: [], objet: b.objet, corps: b.corps, corpsHtml: b.corpsHtml,
        cibles: exigerBienDuSuivi(groupe.map((x) => ({ sorte: 'lot' as const, cle: x.unite.lotCle, id: x.unite.lotId, libelle: x.unite.logement }))),
        interne: false, horsGestion: false, rattachement: { position: 'suite', retires: [] } }, { id: null, libelle: auteurRelance(c) });
    } catch (e) {
      echecs += 1;
      console.warn('[suivis] relance %s non mise en file : %s', c, (e as Error)?.message ?? 'erreur');
    }
  }
  (d.lancer ?? (() => { void import('../gestion/travailleurEnvoiReel').then((x) => x.lancerPasseEnFond()); }))();
  return { etat: 'passe', jour: m.jour, envoyes: decision.mails.length - echecs, arrets: decision.arrets, echecs };
}

/** Le lien mail ↔ ligne (origine « automatique ») : il range la relance dans la boîte de la ligne et l'historique du bien. */
async function noterLeMail(q: RequeteTx, c: CleSuiviReglable, x: RelancePrevue, cle: string): Promise<void> {
  const modele = cleModeleReglage(c, x.modele, x.unite.pour);
  if (c === 'entretiens') {
    if (x.unite.pour === 'proprietaire') await q(`INSERT INTO gestion_location_mail_entretien (lot_id, proprietaire_id, cle_idempotence, modele, origine) VALUES ($1, $2, $3, $4, 'automatique') ON CONFLICT (cle_idempotence) DO NOTHING`,
      [x.unite.lotId, x.unite.proprietaireId, cle, modele]);
    else await q(`INSERT INTO gestion_location_mail_entretien (lot_id, locataire_id, cle_idempotence, modele, origine) VALUES ($1, $2, $3, $4, 'automatique') ON CONFLICT (cle_idempotence) DO NOTHING`,
      [x.unite.lotId, x.unite.locataireId, cle, modele]);
    return;
  }
  await q(`INSERT INTO gestion_suivi_mail (suivi, lot_id, locataire_id, proprietaire_id, cle_idempotence, modele, origine) VALUES ($1, $2, $3, $4, $5, $6, 'automatique') ON CONFLICT (cle_idempotence) DO NOTHING`,
    [c, x.unite.lotId, x.unite.locataireId ?? null, x.unite.proprietaireId ?? null, cle, modele]);
}

/** Les passes des relances de tous les suivis, pour la minuterie (un suivi en échec n'arrête pas les autres). */
export async function passesDesRelances(d: DepsRappels = {}): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const c of ['entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'] as const) {
    out[c] = await passeRelancesSuivi(c, d).catch((e: unknown) => ({ etat: 'erreur', motif: (e as Error)?.message }));
  }
  return out;
}

