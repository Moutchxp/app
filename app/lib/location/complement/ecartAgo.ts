/**
 * ══ 🔴🔴 LES DATES D'AGO PRÉ-REMPLIES, L'ÉCART SIGNALÉ (Arno, 15/12/2026) — MODULE PUR ═════════════════════════════════════════════════════════════════
 *
 * ARNO : « si on a déjà la date de la dernière AGO, on peut la laisser afficher pour rappeler au propriétaire de quelle AGO on parle (par contre si on n'a
 * pas cette date, il faut laisser le champ sans date saisie pour l'inviter à saisir la date). Par contre si le propriétaire modifie la date déjà enregistrée,
 * il faut l'indiquer dans le compte rendu/mail retourné par le propriétaire et cela doit aussi être indiqué dans l'écran de suivi, et indiquer qu'il a saisi
 * une date d'AGO différente de celle déjà enregistrée ; on peut donc de notre côté ignorer cette date si besoin, ou la confirmer et écraser la date de l'AGO
 * de l'année déjà enregistrée dans le système. »
 *
 *   · PRÉ-REMPLISSAGE : la « Dernière AGO » et la date de l'AGO du décompte reprennent la dernière AGO tenue de la copropriété ; la « Prochaine AGO », la
 *     prochaine AGO officielle. Aucune date connue : le champ reste VIDE. Relevé quand le lien part (`ecartAgoRepo.ts`), montré par la page du propriétaire ;
 *   · À LA RÉCEPTION, chaque date reçue est comparée à la date ENREGISTRÉE à ce moment : différente → l'ÉCART (les deux dates gardées, rien n'est écrit) ;
 *     identique → rien ; aucune date enregistrée → la date se reprend à la validation, comme avant ;
 *   · l'écart se TRANCHE : « Confirmer la nouvelle date » (elle remplace celle de la copropriété ; l'ancienne reste dans son historique des AG) ou « Ignorer »
 *     (la date enregistrée est gardée). Tant qu'un écart attend, la demande ne passe ni en « Retour complet », ni en « Classées définitivement ».
 */
import { dateAgoFr } from './agoConnues';

/** Les rubriques qui portent une date d'AGO de la copropriété. */
export const CLES_DATE_AGO = ['agoDerniere', 'agoProchaine', 'decompteAgo'] as const;
export type CleDateAgo = (typeof CLES_DATE_AGO)[number];
export const estCleDateAgo = (c: string): c is CleDateAgo => (CLES_DATE_AGO as readonly string[]).includes(c);

/** Les dates enregistrées pour la copropriété d'un bien : la dernière AGO tenue, la prochaine AGO officielle (`null` : aucune). */
export interface DatesAgoEnregistrees { derniere: string | null; prochaine: string | null }

const estDateIso = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** La date enregistrée qu'une rubrique MONTRE au propriétaire et à laquelle sa réponse se compare. PUR. */
export const dateEnregistreePour = (cle: CleDateAgo, connues: DatesAgoEnregistrees): string | null =>
  (cle === 'agoProchaine' ? connues.prochaine : connues.derniere);

/** Le pré-remplissage d'une demande : pour ses rubriques de date d'AGO, la date enregistrée ; aucune : `null` (les champs restent vides). PUR. */
export function valeursPreRemplies(champs: readonly string[], connues: DatesAgoEnregistrees): Record<string, string> | null {
  const r: Record<string, string> = {};
  for (const c of champs) {
    if (!estCleDateAgo(c)) continue;
    const d = dateEnregistreePour(c, connues);
    if (estDateIso(d)) r[c] = d;
  }
  return Object.keys(r).length === 0 ? null : r;
}

/** Les valeurs pré-remplies lues de la base (la page publique) : seulement des dates d'AGO bien formées ; rien d'autre ne passe. PUR. */
export function preRemplissageLisible(brut: unknown): Record<string, string> | null {
  if (brut === null || typeof brut !== 'object' || Array.isArray(brut)) return null;
  const r: Record<string, string> = {};
  for (const [k, v] of Object.entries(brut as Record<string, unknown>)) if (estCleDateAgo(k) && estDateIso(v)) r[k] = v;
  return Object.keys(r).length === 0 ? null : r;
}

/**
 * L'ÉCART d'une date reçue : la date ENREGISTRÉE quand le propriétaire en a donné une autre ; `null` quand elle est identique, quand aucune date n'est
 * enregistrée (elle se reprend à la validation, comme avant) ou quand la rubrique n'est pas une date d'AGO. PUR.
 */
export function ecartDe(cle: string, recue: unknown, connues: DatesAgoEnregistrees): string | null {
  if (!estCleDateAgo(cle) || !estDateIso(recue)) return null;
  const enregistree = dateEnregistreePour(cle, connues);
  return estDateIso(enregistree) && enregistree !== recue ? enregistree : null;
}

/** Les écarts d'une réponse : une entrée par date d'AGO reçue qui diffère de la date enregistrée. PUR. */
export function ecartsDeLaReponse(valeurs: Readonly<Record<string, unknown>>, connues: DatesAgoEnregistrees): { cle: CleDateAgo; enregistree: string; saisie: string }[] {
  return CLES_DATE_AGO.flatMap((cle) => {
    const enregistree = ecartDe(cle, valeurs[cle], connues);
    return enregistree === null ? [] : [{ cle, enregistree, saisie: valeurs[cle] as string }];
  });
}

/**
 * 🔴🔴 (Arno, 15/12/2026, après-midi) « Une date identique à l'enregistrée est validée d'office (journalisé « identique, validée automatiquement ») » : les
 * rubriques de date d'AGO dont la date reçue est la date ENREGISTRÉE. Aucune date enregistrée : rien (reprise à la validation). PUR.
 */
export function identiquesDeLaReponse(valeurs: Readonly<Record<string, unknown>>, connues: DatesAgoEnregistrees): CleDateAgo[] {
  return CLES_DATE_AGO.filter((cle) => estDateIso(valeurs[cle]) && dateEnregistreePour(cle, connues) === valeurs[cle]);
}
export const MOTIF_IDENTIQUE = 'identique, validée automatiquement';
/** Qui a validé une date identique (le suivi : « Validé le … par … »). */
export const AUTEUR_VALIDATION_IDENTIQUE = 'Validation automatique (date identique à l’enregistrée)';

/** Les deux dates sont-elles de la même année ? (« écraser la date de l'AGO de l'année déjà enregistrée ») PUR. */
export const memeAnnee = (a: string, b: string): boolean => estDateIso(a) && estDateIso(b) && a.slice(0, 4) === b.slice(0, 4);

export type DecisionEcart = 'confirmee' | 'ignoree';
export interface EcartAgo {
  cle: string;
  /** la date enregistrée pour la copropriété au moment de la réponse */ enregistree: string;
  /** la date saisie par le propriétaire */ saisie: string;
  decision: DecisionEcart | null; decideLe: string | null; decidePar: string | null;
}

export const MOT_ECART_AGO = 'Date d’AGO modifiée par le propriétaire';
export const BOUTON_CONFIRMER_ECART = 'Confirmer la nouvelle date';
export const BOUTON_IGNORER_ECART = 'Ignorer';

/** « Date d'AGO modifiée par le propriétaire : enregistrée 12/06/2026, saisie 15/06/2026 ». PUR. */
export const phraseEcart = (e: Pick<EcartAgo, 'enregistree' | 'saisie'>): string =>
  `${MOT_ECART_AGO} : enregistrée ${dateAgoFr(e.enregistree)}, saisie ${dateAgoFr(e.saisie)}`;

/** Un horodatage lu de la base (« 2026-12-15 10:42:07+01 » ou ISO), en « 15/12/2026 à 10h42 » (heure de Paris). PUR. */
export function quandFr(t: string | null): string | null {
  if (t === null) return null;
  const d = new Date(t.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
  if (Number.isNaN(d.getTime())) return t;
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d)) p[x.type] = x.value;
  return `${p.day}/${p.month}/${p.year} à ${p.hour}h${p.minute}`;
}

/** La décision, dite (qui, quand) ; `null` tant que l'écart attend. PUR. */
export function phraseDecision(e: Pick<EcartAgo, 'decision' | 'decideLe' | 'decidePar' | 'enregistree' | 'saisie'>): string | null {
  if (e.decision === null) return null;
  const qui = `${e.decideLe !== null ? ` le ${quandFr(e.decideLe)}` : ''}${e.decidePar !== null && e.decidePar.trim() !== '' ? ` par ${e.decidePar}` : ''}`;
  return e.decision === 'confirmee'
    ? `Nouvelle date confirmée${qui} : le ${dateAgoFr(e.saisie)} remplace le ${dateAgoFr(e.enregistree)} (l’ancienne date reste dans l’historique des AG)`
    : `Écart ignoré${qui} : la date enregistrée (${dateAgoFr(e.enregistree)}) est gardée`;
}

/** Le motif d'un « Tout valider » qui laisse un écart à trancher (jamais validé en masse). PUR. */
export const MOTIF_ECART_A_TRANCHER = `${MOT_ECART_AGO} : à trancher sur sa ligne (« ${BOUTON_CONFIRMER_ECART} » ou « ${BOUTON_IGNORER_ECART} »).`;

/** L'aide sous un champ pré-rempli, quand il montre encore la date enregistrée. PUR. */
export function aidePreRemplie(cle: string): string | null {
  if (!estCleDateAgo(cle)) return null;
  return cle === 'decompteAgo'
    ? 'Date de la dernière AGO enregistrée par notre service : modifiez-la si ce décompte a été validé à une autre assemblée.'
    : 'Date déjà enregistrée par notre service : modifiez-la si elle n’est pas exacte.';
}

/**
 * Le bloc du décompte LAISSÉ TEL QUEL : la date de l'AGO pré-remplie inchangée, ni date de clôture ni document → le bloc est vide (la date montrée n'est
 * pas une réponse ; sans cela, la règle « tout le bloc, ou rien » exigerait le document d'un bloc auquel le propriétaire n'a pas touché). PUR.
 */
export function decompteLaisseTelQuel(champs: Readonly<Record<string, string>>, preRemplies: Readonly<Record<string, string>> | null, avecDocument: boolean): boolean {
  const pre = preRemplies?.decompteAgo;
  if (pre === undefined || avecDocument) return false;
  return (champs.decompteAgo ?? '').trim() === pre && (champs.decompteCloture ?? '').trim() === '';
}
