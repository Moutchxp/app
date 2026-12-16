import { changements, type Changement } from '../gestion/confirmerModification';
/**
 * ══ 🔴🔴 LES ASSEMBLÉES GÉNÉRALES D'UNE COPROPRIÉTÉ (Arno, 16/11/2026, migration 475). MODULE PUR. ═══════════════════════════════════════════
 *
 * Les AG appartiennent à la COPROPRIÉTÉ (le syndicat des copropriétaires, `gestion_copropriete`), jamais au syndic : un changement de syndic
 * ne fait rien perdre. Une copropriété peut couvrir plusieurs adresses : elles partagent ses AG. L'historique s'écrit en AJOUT SEUL : la
 * valeur « en cours » est la plus récente saisie de son type.
 *
 * « Valider la sortie », case « Retenue de 20 % » cochée (et seulement alors) :
 *   a) « Dernière assemblée générale connue » — préremplie avec la dernière AG tenue (« saisie par … le … »), « Confirmer cette date comme
 *      référence », modifiable ; vide si rien n'est connu ;
 *   b) « Prochaine assemblée générale » — la prochaine AG OFFICIELLE à venir si elle existe (statut officielle, avec qui l'a saisie), sinon
 *      dernière AG + 1 an (« projection — généralement à la même période chaque année ») ; statut OBLIGATOIRE : « Date projetée » ou « Date
 *      officielle », aucun présélectionné (sauf l'officielle déjà connue) ;
 *   c) rien ne part tant que la dernière AG est vide, ou que la prochaine n'a pas de date ET de statut.
 * ⚠️ AUCUN IMPORT.
 */

export type TypeAg = 'derniere' | 'prochaine';
export type StatutAg = 'officielle' | 'projetee';
export type OrigineAg = 'reprise' | 'sortie' | 'fiche_bien' | 'creation_bien' | 'fiche_copropriete'
  /** 🔴 (Arno, 17/11/2026 : « un PV saisi depuis « Nouveau bien » ou « Modifier le bien » doit apparaître dans l'historique comme « (fiche du bien) » », migration 483) : un PV saisi sur la fiche du bien */
  | 'fiche_bien_pv';
/** 🔴 (Arno, 17/11/2026, migration 481) AGO : l'assemblée ordinaire, qui clôture les comptes ; AGE : extraordinaire (un PV seulement). */
export type NatureAg = 'ago' | 'age';

/** Une entrée de l'historique, telle que lue. */
export interface EntreeAg {
  id: number;
  type: TypeAg;
  statut: StatutAg;
  /** AAAA-MM-JJ ; `null` : la date a été retirée (champ vidé sur la fiche du bien) */
  date: string | null;
  confirmation: boolean;
  origine: OrigineAg;
  /** ISO */
  saisieLe: string;
  saisiePar: string;
  sortieId: number | null;
  /** `true` : saisie pour un bien relié à aucune copropriété, et sa clé n'en est toujours pas une */
  aRattacher: boolean;
  /** 🔴 (481) AGO / AGE ; avant la 481 (ou absente) : AGO */
  nature?: NatureAg;
  /** 🔴 (481) la note facultative du PV */
  note?: string | null;
  /** 🔴 (481) « Corriger » : ce que cette entrée a CORRIGÉ (la ligne d'avant reste en base, intacte) */
  corrige?: { id: number; date: string | null; nature: NatureAg; note: string | null } | null;
}

export const LIBELLE_TYPE_AG: Record<TypeAg, string> = { derniere: 'Dernière AG tenue', prochaine: 'Prochaine AG' };
export const LIBELLE_STATUT_AG: Record<StatutAg, string> = { officielle: 'officielle', projetee: 'projetée' };
export const LIBELLE_ORIGINE_AG: Record<OrigineAg, string> = { reprise: 'reprise (ancienne saisie)', sortie: 'sortie', fiche_bien: 'fiche du bien', creation_bien: 'création du bien',
  fiche_copropriete: 'fiche copropriété', fiche_bien_pv: 'fiche du bien' };
/** Les origines d'un PV (historique daté) : saisi sur la fiche Copropriété, ou sur la fiche du bien (483). PUR. */
export const estOriginePv = (o: OrigineAg): boolean => o === 'fiche_copropriete' || o === 'fiche_bien_pv';
export const LIBELLE_NATURE_AG: Record<NatureAg, string> = { ago: 'AGO (assemblée générale ordinaire)', age: 'AGE (assemblée générale extraordinaire)' };
export const SIGLE_NATURE_AG: Record<NatureAg, string> = { ago: 'AGO', age: 'AGE' };
export const natureDe = (e: Pick<EntreeAg, 'nature'>): NatureAg => (e.nature === 'age' ? 'age' : 'ago');
export const MENTION_PROJECTION = 'projection — généralement à la même période chaque année';
export const A_RATTACHER = 'à rattacher à une copropriété';
export const TITRE_BLOC_AG = 'AG de la copropriété';

const recentes = (e: readonly EntreeAg[]): EntreeAg[] => [...e].sort((a, b) => b.saisieLe.localeCompare(a.saisieLe) || b.id - a.id);

/**
 * La dernière AGO TENUE : 🔴 (Arno, 17/11/2026 : « seule l'AGO compte, car c'est elle qui clôture les comptes […] Le pré-remplissage ne lit QUE les AGO de la copropriété (jamais une AGE) »).
 * Les PV de la fiche Copropriété (481) sont un HISTORIQUE daté, saisi dans n'importe quel ordre : le plus récent par sa DATE ; les autres
 * saisies (fiche du bien, sortie, reprise) gardent leur règle d'avant — la plus récente saisie vaut (une date retirée ensuite : plus rien) ;
 * la plus récente des deux dates l'emporte. Une AGE n'est jamais lue. Sans PV : exactement la règle d'avant. PUR.
 */
export function derniereAgTenue(entrees: readonly EntreeAg[]): EntreeAg | null {
  const ago = entrees.filter((e) => e.type === 'derniere' && natureDe(e) === 'ago');
  const pvs = ago.filter((e) => estOriginePv(e.origine) && e.date !== null);
  const autre = recentes(ago.filter((e) => !estOriginePv(e.origine)))[0];
  const candidats = [...pvs, ...(autre !== undefined && autre.date !== null ? [autre] : [])];
  if (candidats.length === 0) return null;
  return [...candidats].sort((a, b) => (b.date as string).localeCompare(a.date as string) || b.saisieLe.localeCompare(a.saisieLe) || b.id - a.id)[0];
}

/**
 * ══ 🔴🔴 LA PROCHAINE AGO — UNE SEULE RÈGLE PARTOUT (Arno, 16/12/2026, 17h18, réponse 4 : « la plus proche AGO future de l'historique de la copropriété ») ══
 * L'AGO OFFICIELLE à venir la plus PROCHE (date ≥ aujourd'hui : le jour même, elle est encore la prochaine — « dès que la date […] est dépassée par la date
 * du jour », elle devient la dernière, donc le lendemain) ; à date égale, la plus récemment saisie. Une AGE n'y entre jamais, une date projetée non plus.
 * La lisent : la fiche copropriété (`resumeAgCopropriete`, règle du 29/11/2026), « Valider la sortie » (`propositionAg`), la fiche du bien
 * (`lireProchaineAg`) et le cadre du 20 % (`datesAgoDuCadre`). CE QU'IL Y AVAIT sur la fiche du bien : la plus récemment SAISIE (`prochaineAgOfficielle`,
 * retirée) — deux AGO futures saisies dans le désordre n'y donnaient pas la même date qu'ailleurs. PUR.
 */
export function prochaineAgoLaPlusProche(entrees: readonly EntreeAg[], aujourdhui: string): EntreeAg | null {
  return entrees.filter((e) => e.type === 'prochaine' && natureDe(e) === 'ago' && e.statut === 'officielle' && e.date !== null && e.date >= aujourdhui)
    .sort((a, b) => (a.date as string).localeCompare(b.date as string) || b.saisieLe.localeCompare(a.saisieLe) || b.id - a.id)[0] ?? null;
}

/** La date + 1 an (le 29 février devient le 28). PUR. */
export function unAnApres(jour: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour);
  if (m === null) return null;
  const a = Number(m[1]) + 1; const mo = Number(m[2]); let j = Number(m[3]);
  const dernierDuMois = new Date(Date.UTC(a, mo, 0)).getUTCDate();
  if (j > dernierDuMois) j = dernierDuMois;
  return `${a}-${String(mo).padStart(2, '0')}-${String(j).padStart(2, '0')}`;
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** « mars 2027 ». PUR. */
export function moisAnnee(jour: string): string {
  const [a, m] = jour.split('-').map(Number);
  return `${MOIS[(m || 1) - 1]} ${a}`;
}
/** « 12/03/2026 ». PUR. */
export const dateFr = (jour: string): string => { const [a, m, j] = jour.split('-'); return `${j}/${m}/${a}`; };
/** « 12/03/2026 » d'un horodatage ISO, à Paris. PUR. */
export const jourFrDe = (iso: string): string => new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });

/** Ce que la fenêtre propose au départ. PUR. */
export interface PropositionAg {
  derniere: { date: string; par: string; le: string } | null;
  prochaine: { date: string; statut: StatutAg | null; mention: string | null; par: string | null; le: string | null } | null;
  /** 🔴 (Arno, 17/11/2026 : « PROJECTION PÉRIMÉE : si « dernière AGO + 1 an » tombe à une date déjà passée (ex. dernière AGO 12/03/2015 → 12/03/2016), la date projetée n'est PAS conservée. Une fenêtre d'alerte explique l'incohérence […] et demande de saisir à la main la date, avec le choix « Date projetée » ou « Date officielle » ; le champ reste vide et la sortie ne peut pas être validée tant qu'une date future (projetée) ou une date officielle n'a pas été saisie. Même contrôle si l'utilisateur tape lui-même une date projetée déjà passée. »)
   *  la projection « dernière AGO + 1 an » déjà PASSÉE (elle n'est pas proposée : la fenêtre d'alerte la dit) ; sinon absente */
  projectionPerimee?: string | null;
}
export function propositionAg(entrees: readonly EntreeAg[], aujourdhui: string): PropositionAg {
  // 🔴 (décision d'Arno, 29/11/2026, 12h57, point 4) « Valider la sortie » lit la dernière / la prochaine AGO par LA règle de la fiche copropriété
  // (`resumeAgCopropriete`, dc81e107) : la dernière = la plus récente des AGO tenues et des AGO officielles passées ; la prochaine = la plus PROCHE AGO
  // officielle à venir. CE QU'IL Y AVAIT : `derniereAgTenue` seule, et la prochaine officielle la plus récemment SAISIE (`prochaineAgOfficielle`).
  const r = resumeAgCopropriete(entrees, aujourdhui);
  const d = r.derniere;
  const o = r.prochaine;
  const derniere = d === null ? null : { date: d.date as string, par: d.saisiePar, le: d.saisieLe };
  if (o !== null) return { derniere, prochaine: { date: o.date as string, statut: 'officielle', mention: null, par: o.saisiePar, le: o.saisieLe } };
  const p = derniere === null ? null : unAnApres(derniere.date);
  // la projection déjà passée n'est PAS conservée : le champ reste vide, la fenêtre d'alerte la dit
  if (p !== null && p < aujourdhui) return { derniere, prochaine: null, projectionPerimee: p };
  return { derniere, prochaine: p === null ? null : { date: p, statut: null, mention: MENTION_PROJECTION, par: null, le: null } };
}

/** La projection « dernière AGO + 1 an » si elle est déjà PASSÉE, sinon `null`. PUR. */
export function projectionPassee(derniere: string, aujourdhui: string): string | null {
  const p = unAnApres(derniere);
  return p !== null && p < aujourdhui ? p : null;
}

/** La fenêtre d'alerte : l'explication de l'incohérence, mot pour mot (la date calculée, ou la date projetée tapée). PUR. */
export function texteAlerteProjection(date: string, sorte: 'calculee' | 'saisie'): string {
  return sorte === 'calculee'
    ? `La prochaine AGO calculée, le ${dateFr(date)}, est déjà passée : une AGO plus récente a sans doute eu lieu.`
    : `La date projetée de la prochaine AGO, le ${dateFr(date)}, est déjà passée : une AGO plus récente a sans doute eu lieu.`;
}
export const CONSIGNE_ALERTE_PROJECTION = 'Saisissez à la main la date de la prochaine AGO, puis choisissez « Date projetée » (une date à venir) ou « Date officielle ».';
export const MOTIF_AG_PROJETEE_PASSEE = 'Une date projetée doit être à venir : saisissez une date future, ou choisissez « Date officielle » si la date est connue.';

/** La saisie de la fenêtre. */
export interface SaisieAg { derniere: string; derniereConfirmee: boolean; prochaine: string; statut: StatutAg | null }
export type ChampAg = 'derniere' | 'prochaine' | 'statut';
export const MOTIF_AG_DERNIERE = 'Renseignez la date de la dernière AGO connue (assemblée générale ordinaire).';
export const MOTIF_AG_PROCHAINE = 'Renseignez la date de la prochaine AGO.';
export const MOTIF_AG_STATUT = 'Choisissez le statut de la prochaine AGO : « Date projetée » ou « Date officielle ».';
/** 🔴 (Arno, 17/11/2026) les libellés de la fenêtre « Valider la sortie » et la phrase d'aide, mot pour mot */
export const LIBELLE_DERNIERE_AGO = 'Dernière AGO connue (assemblée générale ordinaire) *';
export const LIBELLE_PROCHAINE_AGO = 'Prochaine AGO *';
export const AIDE_AGO = 'Seule l’AGO compte : c’est l’assemblée qui clôture les comptes de la copropriété.';

const estJour = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)
  && (() => { const [a, m, j] = x.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1, j)); return a >= 1900 && d.getUTCMonth() === m - 1 && d.getUTCDate() === j; })();

/** Le contrôle (la fenêtre et le serveur) : les champs en défaut, et le motif du premier. PUR. */
export function verifierSaisieAg(s: { derniere?: unknown; prochaine?: unknown; statut?: unknown }, aujourdhui?: string): { ok: true } | { ok: false; motif: string; champs: ChampAg[] } {
  const champs: ChampAg[] = [];
  if (!estJour(s.derniere)) champs.push('derniere');
  if (!estJour(s.prochaine)) champs.push('prochaine');
  if (s.statut !== 'officielle' && s.statut !== 'projetee') champs.push('statut');
  if (champs.length === 0 && (s.prochaine as string) <= (s.derniere as string)) {
    return { ok: false, motif: 'La prochaine AGO doit être après la dernière.', champs: ['prochaine'] };
  }
  // 🔴 (Arno, 17/11/2026 : « PROJECTION PÉRIMÉE : si « dernière AGO + 1 an » tombe à une date déjà passée (ex. dernière AGO 12/03/2015 → 12/03/2016), la date projetée n'est PAS conservée. Une fenêtre d'alerte explique l'incohérence […] et demande de saisir à la main la date, avec le choix « Date projetée » ou « Date officielle » ; le champ reste vide et la sortie ne peut pas être validée tant qu'une date future (projetée) ou une date officielle n'a pas été saisie. Même contrôle si l'utilisateur tape lui-même une date projetée déjà passée. »)
  if (champs.length === 0 && aujourdhui !== undefined && s.statut === 'projetee' && (s.prochaine as string) < aujourdhui) {
    return { ok: false, motif: MOTIF_AG_PROJETEE_PASSEE, champs: ['prochaine'] };
  }
  if (champs.length === 0) return { ok: true };
  const motif = champs[0] === 'derniere' ? MOTIF_AG_DERNIERE : champs[0] === 'prochaine' ? MOTIF_AG_PROCHAINE : MOTIF_AG_STATUT;
  return { ok: false, motif, champs };
}

/** La saisie propre (après `verifierSaisieAg`) : `null` si elle ne tient pas. PUR. */
export function saisieAgPropre(brut: unknown, aujourdhui?: string): SaisieAg | null {
  const o = (brut ?? {}) as Record<string, unknown>;
  const v = verifierSaisieAg(o, aujourdhui);
  if (!v.ok) return null;
  return { derniere: o.derniere as string, derniereConfirmee: o.derniereConfirmee === true, prochaine: o.prochaine as string, statut: o.statut as StatutAg };
}

/**
 * Les entrées à AJOUTER à l'historique à la confirmation de la sortie : la dernière AG si elle a été saisie, modifiée ou confirmée comme
 * référence ; la prochaine AG (officielle : sur la copropriété, pour tous ses biens ; projetée : avec la sortie, montrée comme projection),
 * sauf si elle est exactement l'officielle déjà connue. PUR.
 */
export function entreesAAjouter(s: SaisieAg, connue: PropositionAg): { type: TypeAg; statut: StatutAg; date: string; confirmation: boolean }[] {
  const out: { type: TypeAg; statut: StatutAg; date: string; confirmation: boolean }[] = [];
  const memeDerniere = connue.derniere !== null && connue.derniere.date === s.derniere;
  if (!memeDerniere) out.push({ type: 'derniere', statut: 'officielle', date: s.derniere, confirmation: false });
  else if (s.derniereConfirmee) out.push({ type: 'derniere', statut: 'officielle', date: s.derniere, confirmation: true });
  const dejaOfficielle = connue.prochaine !== null && connue.prochaine.statut === 'officielle' && connue.prochaine.date === s.prochaine && s.statut === 'officielle';
  if (!dejaOfficielle) out.push({ type: 'prochaine', statut: s.statut as StatutAg, date: s.prochaine, confirmation: false });
  return out;
}

/** « Dernière AG : 12/03/2026 » / « Prochaine AG : 12/03/2027 (projetée) » : les deux lignes du récapitulatif et des mails internes. PUR. */
export function lignesAg(s: Pick<SaisieAg, 'derniere' | 'prochaine' | 'statut'>): [string, string][] {
  return [['Dernière AGO (assemblée générale ordinaire)', dateFr(s.derniere)],
    ['Prochaine AGO', `${dateFr(s.prochaine)} (${s.statut === null ? 'statut à choisir' : `date ${LIBELLE_STATUT_AG[s.statut]}`})`]];
}

// ── Le paragraphe « 20 % » : la mention de la prochaine AG (proposée, modifiable) ──────────────────────────────────────────────────────

const ANCRE_LOCATAIRE = 'couvrant votre période d’occupation';
const ANCRE_PROPRIETAIRE = 'jusqu’à l’approbation des comptes de la copropriété';
/** « , prévue en principe lors de l’assemblée générale ordinaire de mars 2027 » — 🔴 (Arno, 17/11/2026 : « La mention dans le paragraphe
 *  « 20 % » parle d'« assemblée générale ordinaire » ») */
export const mentionAg = (jour: string): string => `, prévue en principe lors de l’assemblée générale ordinaire de ${moisAnnee(jour)}`;
/**
 * 🔴🔴 Arno (23/11/2026) — « lorsque la date de la prochaine AG est une date projetée, elle ne doit pas être mentionnée vis-à-vis du locataire comme
 * une date planifiée […] il faut indiquer qu'il s'agit d'une date approximative déduite des précédentes dates d'AG réalisées dans la copropriété. »
 * La mention POUR LE LOCATAIRE selon le statut : OFFICIELLE → « lors de l'assemblée générale ordinaire prévue le 17/07/2027 » ; PROJETÉE (ou statut
 * pas encore choisi) → « lors de l'assemblée générale ordinaire attendue vers juillet 2027 (date approximative, estimée d'après les dates des
 * précédentes assemblées de la copropriété) » : le mois et l'année seulement, jamais le jour présenté comme fixé. PUR.
 */
export const MENTION_APPROXIMATIVE = 'date approximative, estimée d’après les précédentes assemblées de la copropriété';
/**
 * 🔴🔴 Arno (23/11/2026) — LA PHRASE DE LA DATE (locataire ET propriétaire : la MÊME AGO, celle qui compte), insérée après « … dans le mois qui suit
 * l'approbation des comptes. » : l'exercice concerné, puis l'AGO — OFFICIELLE « prévue le 15/03/2028 » ; PROJETÉE (ou statut à choisir) « attendue
 * vers mars 2028 (date approximative, estimée d'après les précédentes assemblées de la copropriété) » : le mois et l'année seulement. PUR.
 */
/** La date + 1 mois (le 31 devient le dernier jour du mois suivant ; décembre → janvier de l'année suivante). PUR. */
export function unMoisApres(jour: string): string {
  const [a, m, j] = jour.split('-').map(Number);
  const a2 = m === 12 ? a + 1 : a; const m2 = m === 12 ? 1 : m + 1;
  const jj = Math.min(j, new Date(Date.UTC(a2, m2, 0)).getUTCDate());
  return `${a2}-${String(m2).padStart(2, '0')}-${String(jj).padStart(2, '0')}`;
}
/**
 * 🔴🔴 Arno (23/11/2026) — « il faut parler du mois suivant le mois de la tenue de l'AG qui le concerne et non pas du mois de la tenue de l'AG, car il y a
 * un délai d'un mois » : la RESTITUTION — projetée « vers décembre 2027 » (le mois suivant celui de l'AGO), officielle « au plus tard le
 * 15/04/2028 » (un mois après l'AGO). PUR.
 */
export const quandRestitution = (jour: string, statut: StatutAg | null): string => (statut === 'officielle'
  ? `au plus tard le ${dateFr(unMoisApres(jour))}` : `vers ${moisAnnee(unMoisApres(jour))}`);
export function phraseDateAg(jour: string, statut: StatutAg | null, cloture: string | null = null, pour: 'locataire' | 'proprietaire' = 'locataire'): string {
  const quand = statut === 'officielle' ? `prévue le ${dateFr(jour)}` : `attendue vers ${moisAnnee(jour)} (${MENTION_APPROXIMATIVE})`;
  const solde = `le solde ${pour === 'locataire' ? 'vous' : 'lui'} sera donc restitué ou ajusté ${quandRestitution(jour, statut)}`;
  const coeur = cloture !== null
    ? `il s’agit de l’exercice clos le ${dateFr(cloture)}, dont les comptes seront approuvés lors de l’assemblée générale ordinaire ${quand} ; ${solde}.`
    : `les comptes concernés seront approuvés lors de l’assemblée générale ordinaire ${quand} ; ${solde}.`;
  return pour === 'locataire' ? `Pour votre logement, ${coeur}` : `${coeur.charAt(0).toUpperCase()}${coeur.slice(1)}`;
}
/** 🔴 (23/11/2026, f35f53a2) la mention pour le locataire, telle que l'encadré la montre — désormais la phrase de la date, attachée par une espace. */
export const mentionAgLocataire = (jour: string, statut: StatutAg | null, cloture: string | null = null): string => ` ${phraseDateAg(jour, statut, cloture, 'locataire')}`;
/** Le libellé de la case « Mentionner … » selon le statut (8e949180, gardé pour les écrans qui l'emploient). PUR. */
export const libelleCaseMentionAg = (jour: string, statut: StatutAg | null): string => (statut === 'officielle'
  ? `Mentionner dans le paragraphe « 20 % » l’assemblée générale ordinaire prévue le ${dateFr(jour)}`
  : `Mentionner dans le paragraphe « 20 % » l’assemblée générale ordinaire attendue vers ${moisAnnee(jour)} (date approximative)`);
/** la mention — celles d'avant (« prévue en principe … », « lors de l'assemblée … ») et la phrase du 23/11 au soir comprises : retirée ou remplacée de même */
const RE_MENTION = new RegExp([
  ', prévue en principe lors de l’assemblée générale (?:ordinaire )?de [a-zéû]+ \\d{4}',
  ', lors de l’assemblée générale ordinaire (?:prévue le \\d{2}/\\d{2}/\\d{4}|attendue vers [a-zéû]+ \\d{4} \\(date approximative, estimée d’après les dates des précédentes assemblées de la copropriété\\))',
  ' (?:Pour votre logement, )?(?:[Ii]l s’agit de l’exercice clos le \\d{2}/\\d{2}/\\d{4}, dont les comptes|[Ll]es comptes concernés) seront approuvés lors de l’assemblée générale ordinaire (?:prévue le \\d{2}/\\d{2}/\\d{4}|attendue vers [a-zéû]+ \\d{4} \\(date approximative, estimée d’après les précédentes assemblées de la copropriété\\))(?: ; le solde (?:vous|lui) sera donc restitué ou ajusté (?:vers [a-zéû]+ \\d{4}|au plus tard le \\d{2}/\\d{2}/\\d{4}))?\\.',
].join('|'), 'g');

/** Le texte SANS mention de l'AG (pour la retirer, ou la remplacer). PUR. */
export const sansMentionAg = (texte: string): string => texte.replace(RE_MENTION, '');

/** La phrase de la date, juste après « … dans le mois qui suit l'approbation des comptes. » ; à défaut, à la fin. Une mention déjà là est remplacée. PUR. */
const ANCRE_DATE = 'dans le mois qui suit l’approbation des comptes.';
function avecPhraseDate(texte: string, phrase: string): string {
  const t = sansMentionAg(texte);
  const i = t.indexOf(ANCRE_DATE);
  if (i >= 0) return `${t.slice(0, i + ANCRE_DATE.length)} ${phrase}${t.slice(i + ANCRE_DATE.length)}`;
  return `${t.trimEnd()} ${phrase}`;
}
/** Le paragraphe des LOCATAIRES avec la phrase de la date (l'AGO qui compte, avec l'exercice). PUR. */
export function avecMentionAgLocataire(texte: string, jour: string, statut: StatutAg | null = null, cloture: string | null = null): string {
  return avecPhraseDate(texte, phraseDateAg(jour, statut, cloture, 'locataire'));
}
/** La phrase des PROPRIÉTAIRES avec la MÊME date que le locataire. PUR. */
export function avecMentionAgProprietaire(phrase: string, jour: string, statut: StatutAg | null = null, cloture: string | null = null): string {
  return avecPhraseDate(phrase, phraseDateAg(jour, statut, cloture, 'proprietaire'));
}

/** La ligne d'une entrée sur la fiche : « 12/03/2027 — prochaine AG, projetée — saisie par Arnaud JOREL le 16/11/2026 (sortie n° 12) ». PUR. */
export function ligneEntreeAg(e: EntreeAg): string {
  const quoi = e.type === 'derniere' ? `dernière AG tenue (${SIGLE_NATURE_AG[natureDe(e)]})` : `prochaine AGO, ${LIBELLE_STATUT_AG[e.statut]}`;
  const date = e.date === null ? 'date retirée' : dateFr(e.date);
  const ou = e.origine === 'sortie' && e.sortieId !== null ? `sortie n° ${e.sortieId}` : LIBELLE_ORIGINE_AG[e.origine];
  return `${date} — ${quoi}${e.confirmation ? ' (confirmée comme référence)' : ''} — saisie par ${e.saisiePar} le ${jourFrDe(e.saisieLe)} (${ou})${e.aRattacher ? ` — ${A_RATTACHER}` : ''}${e.corrige ? ` — ${traceCorrection(e.corrige)}` : ''}`;
}

// ── 🔴🔴 LES PV D'AG DE LA FICHE COPROPRIÉTÉ (Arno, 17/11/2026, migration 481) ─────────────────────────────────────────────────────────────
// Demande d'Arno : « Ajoute « + Ajouter un PV d'AG » : date du PV (obligatoire), type obligatoire « AGO (assemblée générale ordinaire) » ou
// « AGE (assemblée générale extraordinaire) », note facultative. Dans cette fiche, on ne saisit QUE des dates OFFICIELLES de PV (aucune date
// projetée). Historique des PV du plus récent au plus ancien, avec le type, l'auteur et la date de saisie ; modifier une erreur se fait par
// « Corriger » (avec trace), sans jamais effacer. »

/** « corrige l'entrée d'avant : 12/03/2015, AGO » : la trace d'une correction. PUR. */
export function traceCorrection(c: NonNullable<EntreeAg['corrige']>): string {
  return `corrige la saisie d’avant : ${c.date === null ? 'date retirée' : dateFr(c.date)}, ${SIGLE_NATURE_AG[c.nature]}${c.note ? `, note « ${c.note} »` : ''}`;
}

/** Les PV (dernières AG tenues, datées), du plus RÉCENT au plus ancien (date du PV, puis saisie). PUR. */
export function pvsDeLaCopropriete(entrees: readonly EntreeAg[]): EntreeAg[] {
  return entrees.filter((e) => e.type === 'derniere' && e.date !== null)
    .sort((a, b) => (b.date as string).localeCompare(a.date as string) || b.saisieLe.localeCompare(a.saisieLe) || b.id - a.id);
}

export interface SaisiePv { date: string; nature: NatureAg; note: string | null }
export type ChampPv = 'date' | 'nature' | 'note';
export const MOTIF_PV_DATE = 'Renseignez la date du PV.';
export const MOTIF_PV_FUTUR = 'Le PV d’une AG porte une date déjà passée (ou celle d’aujourd’hui) : une date à venir n’est pas un PV.';
export const MOTIF_PV_NATURE = 'Choisissez le type : AGO (assemblée générale ordinaire) ou AGE (assemblée générale extraordinaire).';
export const MOTIF_PV_NOTE = 'La note ne doit pas dépasser 500 caractères.';
export const NOTE_PV_MAX = 500;

/** Le contrôle d'un PV (la fiche et le serveur) : date valide et OFFICIELLE (passée ou du jour), type choisi, note bornée. PUR. */
export function verifierPv(s: { date?: unknown; nature?: unknown; note?: unknown }, aujourdhui: string): { ok: true; saisie: SaisiePv } | { ok: false; motif: string; champs: ChampPv[] } {
  const champs: ChampPv[] = [];
  let motif: string | null = null;
  if (!estJour(s.date)) { champs.push('date'); motif = MOTIF_PV_DATE; } else if ((s.date as string) > aujourdhui) { champs.push('date'); motif = MOTIF_PV_FUTUR; }
  if (s.nature !== 'ago' && s.nature !== 'age') { champs.push('nature'); motif ??= MOTIF_PV_NATURE; }
  const note = typeof s.note === 'string' ? s.note.replace(/\s+/g, ' ').trim() : '';
  if (note.length > NOTE_PV_MAX) { champs.push('note'); motif ??= MOTIF_PV_NOTE; }
  if (champs.length > 0) return { ok: false, motif: motif as string, champs };
  return { ok: true, saisie: { date: s.date as string, nature: s.nature as NatureAg, note: note === '' ? null : note } };
}

// ── 🔴🔴 « + Ajouter une AG » DE LA FICHE COPROPRIÉTÉ (Arno, 23/11/2026) ─────────────────────────────────────────────────────────────────────
// Demande d'Arno : « on devrait non seulement pouvoir y ajouter des dates d'AG (date officielle uniquement, bien le préciser lorsqu'on ajoute une date
// via cette modale) » ; précision : « Date officielle uniquement : l'assemblée a eu lieu ou sa date est fixée par convocation. — aucune date projetée ne
// se saisit ici ». Une date passée (ou du jour) : l'AG a eu lieu (un PV, « dernière AG tenue ») ; une date à venir : sa date est fixée par convocation
// (« prochaine AG », OFFICIELLE). Jamais une projection.

export const MENTION_AG_OFFICIELLE = 'Date officielle uniquement : l’assemblée a eu lieu ou sa date est fixée par convocation.';
/** Le type d'une AG officielle saisie sur la fiche : tenue (date passée ou du jour) ou à venir (convocation). PUR. */
export const typeAgOfficielle = (date: string, aujourdhui: string): TypeAg => (date <= aujourdhui ? 'derniere' : 'prochaine');

/** Le contrôle d'une AG OFFICIELLE de la fiche (l'écran et le serveur) : date valide, passée OU à venir ; type AGO / AGE ; note bornée. PUR. */
export const MOTIF_AG_DATE = 'Renseignez la date de l’AG.';
export function verifierAgOfficielle(s: { date?: unknown; nature?: unknown; note?: unknown }): { ok: true; saisie: SaisiePv } | { ok: false; motif: string; champs: ChampPv[] } {
  const v = verifierPv(s, '9999-12-31');
  return v.ok || v.motif !== MOTIF_PV_DATE ? v : { ...v, motif: MOTIF_AG_DATE };
}
/** Une AG officielle en attente (fiche Copropriété pas encore enregistrée), telle que l'écran la garde et l'envoie au « Valider ». */
export const AG_EN_ATTENTE_MAX = 10;


/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 12h44) LE RÉSUMÉ DE LA FICHE COPROPRIÉTÉ : « Prochaine AGO » puis « Dernière AGO » ═══════════════════════════════════════════
 * « Quand la date de la ligne Prochaine AGO est dépassée, cette AGO passe automatiquement de la première ligne (Prochaine AGO, vert) à la deuxième ligne
 * (Dernière AGO), cette fois affichée en rouge. La dernière AGO qu'elle remplace passe dans l'historique, et la première ligne Prochaine AGO redevient vide
 * en attendant la saisie de la future AGO. » CALCULÉ À L'AFFICHAGE depuis l'historique (aucune réécriture, aucune tâche planifiée) :
 *   · PROCHAINE : la plus proche AGO OFFICIELLE à venir (date ≥ aujourd'hui) ; aucune → `null` (« à saisir ») — une date projetée n'y entre plus ;
 *   · DERNIÈRE : la plus récente des AGO tenues (`derniereAgTenue`, sa règle inchangée) et des AGO officielles dont la date est PASSÉE (le
 *     lendemain de leur date) ;
 *   · HISTORIQUE : toutes les autres entrées (AGO plus anciennes, AGE, dates projetées, dates retirées).
 * Une AGE n'entre jamais dans les deux lignes. PUR.
 */
export interface ResumeAgCopropriete { prochaine: EntreeAg | null; derniere: EntreeAg | null; historique: EntreeAg[] }
export function resumeAgCopropriete(entrees: readonly EntreeAg[], aujourdhui: string): ResumeAgCopropriete {
  const officiellesAgo = entrees.filter((e) => e.type === 'prochaine' && natureDe(e) === 'ago' && e.statut === 'officielle' && e.date !== null);
  // 🔴 (Arno, 16/12/2026, réponse 4) LA règle de la prochaine AGO, la même partout
  const prochaine = prochaineAgoLaPlusProche(entrees, aujourdhui);
  const tenue = derniereAgTenue(entrees);
  const passees = officiellesAgo.filter((e) => (e.date as string) < aujourdhui);
  const derniere = [...(tenue !== null ? [tenue] : []), ...passees]
    .sort((a, b) => (b.date as string).localeCompare(a.date as string) || b.saisieLe.localeCompare(a.saisieLe) || b.id - a.id)[0] ?? null;
  const montrees = new Set([prochaine?.id, derniere?.id].filter((x): x is number => x !== undefined));
  return { prochaine, derniere, historique: entrees.filter((e) => !montrees.has(e.id)) };
}

/**
 * 🔴🔴 Arno (23/11/2026) — « par défaut, la fiche montre la dernière AGO et la prochaine AG connues » : la dernière AGO tenue (la règle de l'arrêté des
 * comptes) et la prochaine AG à venir — l'officielle la plus proche (AGO ou AGE) ; à défaut, la plus récente saisie projetée encore à venir. PUR.
 */
export function prochaineAgConnue(entrees: readonly EntreeAg[], aujourdhui: string): EntreeAg | null {
  const aVenir = entrees.filter((e) => e.type === 'prochaine' && e.date !== null && e.date >= aujourdhui);
  const off = aVenir.filter((e) => e.statut === 'officielle').sort((a, b) => (a.date as string).localeCompare(b.date as string) || b.id - a.id)[0];
  if (off !== undefined) return off;
  return recentes(aVenir.filter((e) => e.statut === 'projetee'))[0] ?? null;
}

/**
 * 🔴🔴 (Arno, 29/11/2026, 15h31, point 2) « Corriger » une AG déjà saisie : les changements à confirmer (date, type, note), ancienne → nouvelle — la
 * même règle à l'écran (la fenêtre) et au serveur (rien n'est écrit sans `confirmeModification`). PUR.
 */
export function changementsAg(avant: { date: string | null; nature?: NatureAg | null; note?: string | null }, apres: { date: string; nature: NatureAg; note: string | null }): Changement[] {
  return changements([
    ['la date de l’AG', avant.date === null ? null : dateFr(avant.date), dateFr(apres.date)],
    ['le type de l’AG', LIBELLE_NATURE_AG[avant.nature ?? 'ago'], LIBELLE_NATURE_AG[apres.nature]],
    ['la note de l’AG', avant.note ?? null, apres.note],
  ]);
}
