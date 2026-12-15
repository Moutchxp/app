/**
 * ══ 🔴🔴 LES VALEURS VENUES DU FORMULAIRE PROPRIÉTAIRE, EN VERT DANS LE BLOC « CARACTÉRISTIQUES » DE LA FICHE DU BIEN (Arno, 15/12/2026, 22h41). PUR. ══════
 *
 * Arno, mot pour mot : « écrire en vert toutes les informations qui sont arrivées depuis le formulaire propriétaire et enregistrées dans le résumé des
 * caractéristiques. Comme ça, quand on déploie le bloc Caractéristiques, on voit directement ce qui a été saisi par nous et ce qui vient directement de la
 * réponse du formulaire propriétaire. »
 *
 * LA RÈGLE : une ligne du bloc est verte quand la valeur qu'elle AFFICHE est égale à la valeur VALIDÉE venue du formulaire (la validation la plus récente de
 * sa rubrique). Modifiée depuis par l'agence, elle n'est plus égale : elle redevient normale. Une ligne faite de plusieurs rubriques (le type d'un parking :
 * type · situation ; le DPE : classe · date) n'est verte que si TOUTES ses parties affichées le sont. Une ligne lue dans l'import WIPPIMMO (à défaut de la
 * Location) n'est jamais verte : elle n'a pas de partie. Rien n'est écrit : on compare deux lectures.
 * Les rubriques que le bloc n'affiche pas (assurance PNO, taxe foncière, coordonnées du propriétaire, décompte, entretiens, annexes) ne colorent rien.
 */
import type { ResumeBien } from '../resumeBienRepo';
import type { LignesResume } from '../resumeBienLignes';
import { DPE_NON_SOUMIS } from '../bienComplet';
import { rapprocherNoms } from '../../gestion/doublonSyndic';
import { descripteur, lireCleDigicodeEntree } from './catalogue';

/** Ce que la fiche reçoit de chaque valeur du propriétaire (`ProposeFiche`) : de quoi retrouver les valeurs VALIDÉES. */
export interface ValeurDuProprietaire {
  cle: string; etat: 'propose' | 'recu' | 'refuse'; prisEnCompte: boolean;
  /** La valeur telle qu'enregistrée (texte, nombre, oui / non) ; absente : la fiche ne peut rien comparer. */
  brute?: unknown;
  decideLe?: string | null;
}

/** Les valeurs VALIDÉES venues du formulaire, la plus récente validation de chaque rubrique (à égalité : la première lue, la plus récente reçue). */
export function valeursValidees(valeurs: readonly ValeurDuProprietaire[]): Map<string, unknown> {
  const m = new Map<string, { v: unknown; le: string }>();
  for (const x of valeurs) {
    if (x.etat !== 'recu' || !x.prisEnCompte || x.brute === undefined || x.brute === null) continue;
    const le = x.decideLe ?? '';
    const deja = m.get(x.cle);
    if (deja === undefined || le > deja.le) m.set(x.cle, { v: x.brute, le });
  }
  return new Map([...m].map(([k, x]) => [k, x.v]));
}

/** Une partie d'une ligne : la valeur qu'elle affiche, et la ou les rubriques du formulaire qui peuvent l'avoir donnée. */
export interface PartieLigne { cles: readonly string[]; affichee: unknown }

const vide = (v: unknown): boolean => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const texte = (v: unknown): string => String(v).normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('fr-FR');

/** La valeur affichée est-elle celle que le propriétaire a donnée pour la rubrique `cle` (valeur validée `v`) ? */
export function memeValeur(cle: string, affichee: unknown, v: unknown): boolean {
  if (vide(affichee) || vide(v)) return false;
  // le syndic : le nom de notre annuaire que la validation a rattaché (« identique » au nom donné, la règle de la validation)
  if (cle === 'syndic') return rapprocherNoms(String(affichee), String(v)) === 'identique';
  const d = descripteur(cle);
  switch (d?.type) {
    case 'ouiNon': return typeof affichee === 'boolean' && typeof v === 'boolean' ? affichee === v : texte(affichee) === texte(v);
    case 'entier':
    case 'nombre': { const a = Number(affichee); const b = Number(v); return Number.isFinite(a) && Number.isFinite(b) && a === b; }
    case 'date': return String(affichee).slice(0, 10) === String(v).slice(0, 10);
    case 'liste': {
      // la fiche affiche le LIBELLÉ (« Appartement »), le formulaire garde la valeur de la liste (« appartement ») : l'un ou l'autre
      const libelle = d.options?.find((o) => o.valeur === v)?.libelle;
      return texte(affichee) === texte(v) || (libelle !== undefined && texte(affichee) === texte(libelle));
    }
    default: return texte(affichee) === texte(v);
  }
}

/** La ligne est-elle verte ? Au moins une partie affichée, et TOUTES les parties affichées viennent du formulaire. */
export function ligneVerte(validees: ReadonlyMap<string, unknown>, parties: readonly PartieLigne[]): boolean {
  const affichees = parties.filter((p) => !vide(p.affichee));
  return affichees.length > 0 && affichees.every((p) => p.cles.some((k) => validees.has(k) && memeValeur(k, p.affichee, validees.get(k))));
}

/**
 * Les parties de chaque ligne du bloc (clé : le `data-rb` de la ligne), avec LES MÊMES conditions d'affichage que le bloc (`ResumeBien.tsx`) : une ligne
 * que le bloc ne montre pas n'a pas de partie. `clesValidees` : pour le digicode, dont la rubrique est celle d'une ENTRÉE (`digicode_commun`, d'un bâtiment).
 */
export function partiesDuBloc(r: ResumeBien, lr: LignesResume, clesValidees: Iterable<string>): Record<string, PartieLigne[]> {
  const c = r.caracteristiques; const s = r.situation; const co = r.copropriete; const d = r.dpe;
  const parking = lr.famille === 'parking';
  const p: Record<string, PartieLigne[]> = {};
  const poser = (ligne: string, ...parties: PartieLigne[]): void => { p[ligne] = parties; };
  // ── le résumé, colonne « Le bien » — le type : seulement s'il vient de la Location (sinon, l'import l'a écrit)
  if (c.type !== null) {
    if (lr.famille === 'parking') poser('type', { cles: ['parkingType'], affichee: c.parkingType ?? null }, { cles: ['parkingSituation'], affichee: c.parkingSituation ?? null });
    else if (lr.famille === 'local') poser('type', { cles: ['typeLocal'], affichee: c.typeLocal ?? null });
    else if (lr.famille === 'logement') poser('type', { cles: ['typeLogement'], affichee: c.typeLogement ?? null });
  }
  if (lr.meuble !== undefined && c.meuble !== null) poser('meuble', { cles: ['meuble'], affichee: c.meuble });
  if (lr.pieces !== undefined && c.nombrePieces !== null) poser('pieces', { cles: ['nombrePieces'], affichee: c.nombrePieces });
  poser('etage', { cles: ['etage'], affichee: s?.etage ?? c.etage });
  if (parking) poser('porte', { cles: ['numeroPlace', 'porte'], affichee: s?.porte ?? null });
  // ── colonne « Surfaces et bâti » — la valeur de la Location seulement (l'import, à défaut, n'est jamais verte)
  for (const x of lr.surfaces) {
    const [cle, v]: [string, number | null] = x.cle === 'surface-habitable' ? ['surfaceHabitableM2', c.surfaceHabitableM2]
      : x.cle === 'surface-carrez' ? ['surfaceCarrezM2', c.surfaceCarrezM2]
        : x.cle === 'surface-exterieure' ? ['surfaceExterieureM2', c.surfaceExterieureM2]
          : x.cle === 'surface-parking' ? ['surfaceM2', c.surfaceM2]
            : c.surfaceM2 !== null ? ['surfaceM2', c.surfaceM2] : ['surfaceHabitableM2', c.surfaceHabitableM2];
    if (v !== null) poser(x.cle, { cles: [cle], affichee: v });
  }
  if (lr.avecComplements) {
    poser('epoque', { cles: ['epoqueConstruction'], affichee: c.epoqueConstruction ?? null });
    poser('chauffage', { cles: ['chauffage'], affichee: c.chauffage ?? null });
  }
  // ── le détail : Situation et accès
  if (s !== undefined) {
    // « Bâtiment / cage » : le bâtiment, à défaut l'ancien escalier (`batimentOuCage`)
    poser('batiment', (s.batiment ?? '').trim() !== '' ? { cles: ['batiment'], affichee: s.batiment } : { cles: ['escalier'], affichee: s.escalier });
    if (!parking) poser('porte', { cles: ['porte'], affichee: s.porte });
    poser('precision', { cles: ['precisionAcces'], affichee: s.precisionAcces });
    poser('ascenseur', { cles: ['ascenseur'], affichee: s.ascenseur });
    const digicodes = [...clesValidees].filter((k) => k === 'digicode' || lireCleDigicodeEntree(k) !== null);
    if (s.digicode === true && digicodes.length > 0) poser('digicode', { cles: digicodes, affichee: s.digicodeCode ?? null });
  }
  // ── Copropriété
  if (co !== undefined) {
    poser('lot-copro', { cles: ['numLotCopro'], affichee: co.numLotCopro });
    poser('syndic', { cles: ['syndic'], affichee: co.syndic?.nom ?? null });
    if (lr.avecComplements || co.agApplicable) poser('derniere-ag', { cles: ['agoDerniere', 'derniereAg'], affichee: co.derniereAg });
  }
  if (c.idFiscal !== undefined) poser('id-fiscal', { cles: ['idFiscal'], affichee: c.idFiscal });
  // ── DPE (jamais sur un parking) : « Non soumis », ou la classe et sa date
  if (!parking && d !== undefined) {
    if (d.nonSoumis || d.classe === DPE_NON_SOUMIS) poser('dpe', { cles: ['dpeClasse'], affichee: DPE_NON_SOUMIS });
    else if (d.classe !== null) poser('dpe', { cles: ['dpeClasse'], affichee: d.classe }, { cles: ['dpeDate'], affichee: d.date });
  }
  return p;
}

/** Les lignes vertes du bloc (leurs `data-rb`). Aucune valeur validée : aucune. */
export function lignesVertes(validees: ReadonlyMap<string, unknown>, parties: Readonly<Record<string, readonly PartieLigne[]>>): Set<string> {
  if (validees.size === 0) return new Set();
  return new Set(Object.entries(parties).filter(([, x]) => ligneVerte(validees, x)).map(([k]) => k));
}

/** Le texte de la bulle du cartouche « Complément propriétaire » (Arno, 15/12/2026, 22h41). */
export const TEXTE_CARTOUCHE_COMPLEMENT = 'Certaines caractéristiques de ce bien ont été fournies par le propriétaire via le formulaire de complément. Elles sont écrites en vert.';
