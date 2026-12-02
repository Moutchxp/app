/**
 * ══ 🔴🔴 UNE LIGNE DU SUIVI QUI SEMBLE ÊTRE CELLE D'UN BAIL (Arno, 02/12/2026, 15h10) — LA RÈGLE. PUR (l'écran la lit). ═════════════════════════════════════
 * « le bail 542 […] est DÉJÀ compté dans le Suivi d'octobre 2026 par la ligne importée n° 847 « historique » […] Pourtant, son bloc 4 « Suivi commercial » […]
 * se dit vide et propose d'en créer une : ce serait un doublon. » Un bail SANS ligne de suivi rattachée, et une ligne importée (« historique ») SANS bail, non
 * annulée, de nature « Bail », qui :
 *   · porte sur le MÊME BIEN (le même lot, ou la même adresse) — 🔴 (Arno, 15h19, « a ») une ligne SANS bien ni adresse (l'import n'en pose jamais sur une
 *     ligne non rattachée) est admise sur les autres conditions ; une ligne qui porte un bien doit porter celui du bail ;
 *   · a le MÊME PROPRIÉTAIRE : son libellé CONTIENT le nom du propriétaire du bail, sans tenir compte de la casse ni des accents (ou le même identifiant) ;
 *     une ligne SANS libellé propriétaire : ce critère est ignoré ;
 *   · a le MÊME LOCATAIRE (le même identifiant, ou un mot de son nom dans le libellé importé) ;
 *   · est datée du MOIS DE L'ENTRÉE du bail, à un mois près ;
 *   · a le MÊME TOTAL HT que le formulaire du bail (honoraires propriétaire + locataire), à 0,01 € près.
 * JAMAIS AUTOMATIQUE (Arno, 15h19) : une seule, le bloc 4 la PROPOSE (« Rattacher à cette ligne », confirmé) ; plusieurs, il les propose toutes et aucune
 * n'est choisie d'office ; et l'enregistrement d'une nouvelle ligne
 * est REFUSÉ par le serveur tant qu'une ligne correspondante n'est pas écartée (« Ce n'est pas la même location »).
 */
export interface PersonneRepere { id: number | null; nom: string;
  /** le NOM de famille (le propriétaire : « le libellé contient le nom du propriétaire ») ; absent : les mots de `nom` */ nomFamille?: string }
export interface BailRepere { bailId: number; lotId: number; adresse: string | null; entree: string | null; totalHt: number | null;
  proprietaires: readonly PersonneRepere[]; locataires: readonly PersonneRepere[] }
export interface LigneHistorique { id: number; lotId: number | null; adresse: string | null; proprietaireId: number | null; locataireId: number | null;
  libelleProprietaire: string; libelleLocataire: string; dateSignature: string; totalHt: number }
/** Ce que l'écran montre d'une ligne correspondante. */
export interface LigneCorrespondante { id: number; mois: string; proprietaire: string; locataire: string; totalHt: number; dateSignature: string }

/** Sans accents, minuscules, lettres et chiffres seulement. PUR. */
export const formeNormale = (t: string | null | undefined): string =>
  (t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const mots = (t: string): Set<string> => new Set(formeNormale(t).split(' ').filter((m) => m.length >= 3));

/** Le libellé importé désigne-t-il cette personne ? Même identifiant, ou un mot de son nom (3 lettres et plus) dans le libellé. PUR. */
export function memePersonne(libelle: string, id: number | null, personnes: readonly PersonneRepere[]): boolean {
  if (id !== null && personnes.some((p) => p.id === id)) return true;
  const l = mots(libelle);
  if (l.size === 0) return false;
  return personnes.some((p) => [...mots(p.nom)].some((m) => l.has(m)));
}

/** Le numéro d'un mois (année × 12 + mois) d'une date AAAA-MM-JJ. PUR. */
const numeroMois = (d: string): number => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;
export const TOLERANCE_TOTAL_HT = 0.01;

/** La ligne historique correspond-elle à ce bail ? (les quatre conditions d'Arno). PUR. */
/**
 * Le propriétaire (Arno, 15h19) : le libellé importé CONTIENT le nom du propriétaire du bail, sans casse ni accents ; le même identifiant vaut aussi ; un
 * libellé vide : critère ignoré. PUR.
 */
export function memeProprietaire(libelle: string, id: number | null, proprietaires: readonly PersonneRepere[]): boolean {
  if (id !== null && proprietaires.some((p) => p.id === id)) return true;
  const l = formeNormale(libelle);
  if (l === '') return true;
  return proprietaires.some((p) => {
    const n = formeNormale(p.nomFamille ?? '');
    return n !== '' ? ` ${l} `.includes(` ${n} `) || l.includes(n) : [...mots(p.nom)].some((m) => l.includes(m));
  });
}
export interface OptionsCorrespondance { /** 🔴 (Arno, 15h19, « a ») une ligne SANS bien ni adresse est admise sur les autres conditions (par défaut : oui) */ bienInconnuAdmis?: boolean }
export function correspond(b: BailRepere, l: LigneHistorique, o: OptionsCorrespondance = {}): boolean {
  if (b.entree === null || !/^\d{4}-\d{2}-\d{2}/.test(b.entree) || !/^\d{4}-\d{2}-\d{2}/.test(l.dateSignature) || b.totalHt === null) return false;
  const bienInconnu = l.lotId === null && formeNormale(l.adresse) === '';
  const memeBien = (l.lotId !== null && l.lotId === b.lotId) || (formeNormale(l.adresse) !== '' && formeNormale(l.adresse) === formeNormale(b.adresse))
    || (o.bienInconnuAdmis !== false && bienInconnu);
  if (!memeBien) return false;
  if (!memeProprietaire(l.libelleProprietaire, l.proprietaireId, b.proprietaires)) return false;
  if (!memePersonne(l.libelleLocataire, l.locataireId, b.locataires)) return false;
  if (Math.abs(numeroMois(l.dateSignature) - numeroMois(b.entree)) > 1) return false;
  return Math.abs(Math.round(l.totalHt * 100) - Math.round(b.totalHt * 100)) <= Math.round(TOLERANCE_TOTAL_HT * 100);
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const moisEnClair = (d: string): string => `${MOIS[Number(d.slice(5, 7)) - 1] ?? '—'} ${d.slice(0, 4)}`;
export const euros = (n: number): string => `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`.replace(/ /g, ' ');

/** Les lignes historiques qui correspondent à ce bail, hors celles écartées (« Ce n'est pas la même location »). PUR. */
export function lignesCorrespondantes(b: BailRepere, lignes: readonly LigneHistorique[], ecartees: ReadonlySet<number>, o: OptionsCorrespondance = {}): LigneCorrespondante[] {
  return lignes.filter((l) => !ecartees.has(l.id) && correspond(b, l, o)).sort((x, y) => x.dateSignature.localeCompare(y.dateSignature) || x.id - y.id)
    .map((l) => ({ id: l.id, mois: moisEnClair(l.dateSignature), proprietaire: l.libelleProprietaire || '—', locataire: l.libelleLocataire || '—', totalHt: l.totalHt, dateSignature: l.dateSignature }));
}

/** La phrase du bloc 4 : « Une ligne du Suivi semble correspondre à ce bail : {mois} — {propriétaire} / {locataire} — {total} HT ». PUR. */
export const phraseCorrespondance = (l: LigneCorrespondante): string =>
  `Une ligne du Suivi semble correspondre à ce bail : ${l.mois} — ${l.proprietaire} / ${l.locataire} — ${euros(l.totalHt)} HT`;
/** Le refus d'une nouvelle ligne tant qu'une correspondante n'est pas écartée. PUR. */
export const motifCorrespondance = (lignes: readonly LigneCorrespondante[]): string =>
  `${lignes.length > 1 ? `${lignes.length} lignes du Suivi semblent correspondre à ce bail` : phraseCorrespondance(lignes[0])}. Rattachez-la (« Rattacher à cette ligne ») ou écartez-la (« Ce n’est pas la même location ») : aucune nouvelle ligne n’est créée tant qu’elle n’est pas écartée. Rien n’a été enregistré.`;
export const ACTION_ECARTEE = 'location_ligne_correspondante_ecartee';
export const ACTION_RATTACHEE = 'location_ligne_correspondante_rattachee';
