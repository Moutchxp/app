/**
 * ══ 🔴🔴 « SUIVIS ET HISTORIQUES » DANS LA FICHE DU BIEN (Arno, 17/12/2026) — LES RÈGLES. PUR. ═════════════════════════════════════════════════════════
 *
 * ARNO : « les catégories s'accumulent… ça devient un bloc énorme qui commence à devenir illisible ».
 *
 * UNE LIGNE REPLIABLE « Suivis et historiques », juste sous « Non affectés », REPLIÉE à l'ouverture de la fiche. Elle contient, dans cet ordre :
 *   a. une ligne par MODULE DE SUIVI réellement utilisé sur ce bien — au moins une conversation initiée ou reçue depuis ce module —, intitulée
 *      « Suivi <nom du module> », avec son nombre de mails ; AUCUNE ligne pour un suivi jamais utilisé ; du plus récemment actif au plus ancien.
 *      Plusieurs dossiers d'un même module (deux restitutions pour deux locataires…) = UNE ligne, les conversations distinguées par leur intitulé ;
 *   b. puis, telles qu'elles sont : Historique des tâches, Historique de gestion du bien (et sa phrase), Modifications de la fiche du bien.
 * L'ancienne bande « Complément propriétaire — mails et réponses » devient la ligne « Suivi Complément propriétaire » (déplacée, rien de retiré).
 *
 * LES MODULES (l'inventaire du 17/12/2026) : les cinq suivis à boîte mail annexe (`BOITES_ANNEXES` : 20 % à restituer, Entretiens, Assurance locataire,
 * Assurance PNO, Taxe foncière — une conversation par ligne du module) et le Complément propriétaire (ses mails et les réponses du formulaire sécurisé).
 * Les envois de la Location sans conversation (nouvelle location, préavis, pré-visite, sortie) n'ont pas de ligne « Suivi … » : leurs bandes, telles
 * quelles, viennent dans le bloc APRÈS les trois historiques, avec l'historique des annexes et les tiers ajoutés par une tâche (décision d'Arno du
 * 17/12/2026 : « tous les blocs/catégories en dessous de Non affectés »).
 *
 * LE NOMBRE DE MAILS d'un suivi : celui que ses « Échanges » montrent (`echangesDeLaLigne` : les mails de ses fils, envoyés + reçus, et les mails partis
 * pas encore capturés), chaque fil compté une fois ; pour le Complément, les lignes de sa bande (mails et réponses). AUCUNE donnée n'est recopiée : tout
 * est relu à la source, par les fonctions des modules.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
import { MODULES_SUIVI, TITRES_MODULES, type ModuleSuivi } from '../suivis/modulesSuivis';
import type { EchangesVingt, MailVingtEnvoye } from '../location/vingtPourcent';

export const TITRE_SUIVIS_ET_HISTORIQUES = 'Suivis et historiques';
export const API_SUIVIS_DU_BIEN = '/api/admin/gestion/historique/suivis';

/** Les modules d'un bien : les cinq suivis à boîte annexe, et le Complément propriétaire. */
export type ModuleDuBien = ModuleSuivi | 'complement';
/** L'ordre de départage (même activité au même instant) : celui des boutons des suivis, le Complément en tête. */
export const MODULES_DU_BIEN: readonly ModuleDuBien[] = ['complement', ...MODULES_SUIVI];
export const estModuleDuBien = (x: unknown): x is ModuleDuBien => typeof x === 'string' && (MODULES_DU_BIEN as readonly string[]).includes(x);

/** « Suivi 20 % à restituer », « Suivi Complément propriétaire »… — le nom du module tel que ses écrans le portent. PUR. */
export const titreSuivi = (m: ModuleDuBien): string => `Suivi ${m === 'complement' ? 'Complément propriétaire' : TITRES_MODULES[m]}`;

/** Un dossier d'un suivi sur ce bien : une ligne du module (sa clé de boîte), son intitulé, ses mails partis et ses échanges (les mêmes que le module). */
export interface DossierDeSuivi {
  /** la clé de la ligne dans la boîte du module : la sortie (20 %), « bien-locataire » ou « bien-p{propriétaire} » (Entretiens, Assurance locataire), le bien (PNO, taxe foncière) */
  cle: string;
  /** l'intitulé qui distingue les dossiers : le(s) locataire(s), le(s) propriétaire(s), la date de sortie */
  intitule: string;
  /** les mails RÉELLEMENT partis de la boîte de la ligne (`mailsDeLaBoite`), du plus ancien au plus récent */
  mails: MailVingtEnvoye[];
  /** ses échanges (`echangesDeLaLigne`) : ses fils, le nombre de mails, le dernier */
  echanges: EchangesVingt;
}

/** Une ligne « Suivi … » du bloc. */
export interface SuiviDuBien {
  module: ModuleDuBien; titre: string;
  /** le nombre de mails (envoyés + reçus) */
  mails: number;
  /** le dernier mail (AAAA-MM-JJTHH:MM, heure de Paris) ; `null` : inconnu */
  dernierLe: string | null;
  /** les dossiers du module sur ce bien, du plus récemment actif au plus ancien ; [] pour le Complément (sa bande a ses lignes) */
  dossiers: DossierDeSuivi[];
  /** Complément : les dates d'AGO modifiées par le propriétaire qui attendent une décision (visibles même repliées) */
  ecartsEnAttente?: number;
}

/** Une date ISO (UTC) en « AAAA-MM-JJTHH:MM », heure de Paris — la forme des dates des boîtes de suivi, pour les comparer. PUR. */
export function versParis(iso: string | null | undefined): string | null {
  if (iso === null || iso === undefined || iso === '') return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

const plusRecente = (a: string | null, b: string | null): string | null => (a === null ? b : b === null ? a : b > a ? b : a);

/**
 * Le nombre de mails et le dernier d'un suivi, à partir de ses dossiers : chaque FIL compté une fois (`comptes` : par fil, comme la conversation les montre),
 * plus les mails partis pas encore capturés. PUR.
 */
export function totalDuSuivi(dossiers: readonly Pick<DossierDeSuivi, 'mails'>[], comptes: ReadonlyMap<number, { nombre: number; dernierLe: string | null }>): { mails: number; dernierLe: string | null } {
  const fils = new Set<number>();
  let mails = 0; let dernierLe: string | null = null;
  for (const d of dossiers) {
    for (const m of d.mails) {
      if (typeof m.filId === 'number' && m.filId > 0) fils.add(m.filId);
      else { mails += 1; dernierLe = plusRecente(dernierLe, m.le); }
    }
  }
  for (const f of fils) {
    const c = comptes.get(f);
    if (c === undefined) continue;
    mails += c.nombre; dernierLe = plusRecente(dernierLe, c.dernierLe);
  }
  return { mails, dernierLe };
}

/**
 * Les lignes du bloc : SEULEMENT les suivis utilisés (au moins un mail), du plus récemment actif au plus ancien ; même instant (ou date inconnue, en
 * dernier) : l'ordre des modules. Leurs dossiers, du plus récemment actif au plus ancien (puis par intitulé). PUR.
 */
export function ordonnerSuivis(suivis: readonly SuiviDuBien[]): SuiviDuBien[] {
  const rang = (m: ModuleDuBien): number => MODULES_DU_BIEN.indexOf(m);
  const parDate = (a: string | null, b: string | null): number => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a > b ? -1 : 1);
  return suivis.filter((s) => s.mails > 0)
    .map((s) => ({ ...s, dossiers: [...s.dossiers].sort((a, b) => parDate(a.echanges.dernierLe, b.echanges.dernierLe) || a.intitule.localeCompare(b.intitule, 'fr')) }))
    .sort((a, b) => parDate(a.dernierLe, b.dernierLe) || rang(a.module) - rang(b.module));
}

/** « 12 mails » (singulier). PUR. */
export const motNombreDeMails = (n: number): string => `${n} mail${n > 1 ? 's' : ''}`;

/** Les noms lus pour les intitulés : locataires et propriétaires par identifiant, sorties validées par identifiant. */
export interface NomsDesDossiers {
  locataires: ReadonlyMap<number, string>;
  proprietaires: ReadonlyMap<number, string>;
  /** 20 % : la sortie validée → ses locataires et sa date de sortie (AAAA-MM-JJ) */
  sorties: ReadonlyMap<number, { locataires: string[]; dateSortie: string | null }>;
  /** PNO, taxe foncière : les propriétaires à qui le suivi a écrit pour ce bien */
  proprietairesEcrits?: Partial<Record<ModuleSuivi, string[]>>;
}

const jourFr = (d: string | null): string | null => (d !== null && /^\d{4}-\d{2}-\d{2}/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : null);

/**
 * L'intitulé d'un dossier — ce qui distingue deux conversations d'un même module : la sortie et ses locataires (20 %), le locataire ou le propriétaire d'un
 * bien vacant (Entretiens, Assurance locataire), les propriétaires à qui l'on a écrit (PNO, taxe foncière). Sans nom lisible : la clé dite en clair. PUR.
 */
export function intituleDuDossier(module: ModuleSuivi, cle: string, noms: NomsDesDossiers): string {
  if (module === 'vingt_pourcent') {
    const s = noms.sorties.get(Number(cle));
    const qui = s === undefined || s.locataires.length === 0 ? `Sortie n° ${cle}` : s.locataires.join(', ');
    const quand = jourFr(s?.dateSortie ?? null);
    return quand === null ? qui : `${qui} — sortie le ${quand}`;
  }
  if (module === 'assurance_pno' || module === 'taxe_fonciere') {
    const p = noms.proprietairesEcrits?.[module] ?? [];
    return p.length === 0 ? 'Propriétaire(s) du bien' : `${p.length > 1 ? 'Propriétaires' : 'Propriétaire'} : ${p.join(', ')}`;
  }
  // Entretiens, Assurance locataire : « <bien>-<locataire> », ou « <bien>-p<propriétaire> » d'un bien vacant
  const m = /^\d+-(p?)(\d+)$/.exec(cle);
  if (m === null) return cle;
  if (m[1] === 'p') return `${noms.proprietaires.get(Number(m[2])) ?? `Propriétaire n° ${m[2]}`} (propriétaire, bien vacant)`;
  return `${noms.locataires.get(Number(m[2])) ?? `Locataire n° ${m[2]}`} (locataire)`;
}

/** Les identifiants des personnes nommées par les clés des dossiers (Entretiens, Assurance locataire). PUR. */
export function personnesDesCles(cles: readonly string[]): { locataires: number[]; proprietaires: number[] } {
  const locataires = new Set<number>(); const proprietaires = new Set<number>();
  for (const c of cles) {
    const m = /^\d+-(p?)(\d+)$/.exec(c);
    if (m === null) continue;
    (m[1] === 'p' ? proprietaires : locataires).add(Number(m[2]));
  }
  return { locataires: [...locataires], proprietaires: [...proprietaires] };
}
