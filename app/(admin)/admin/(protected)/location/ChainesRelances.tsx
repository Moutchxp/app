'use client';

import { useEffect, useRef } from 'react';
import { BORNES_CHAINE, ENVOIS_DERNIERE_DEFAUT, DELAI_ETAPE_DEFAUT, categorieDuPremier, categoriesDansLOrdre, coteCategorie, datesExemple, erreursChaine, erreursRangement,
  alignerChaine, erreursCalendrier, phraseChaine, phraseSansLimite, rangerManquantes, retirerAvantChangementDeCote, type ChaineRelance, type CoteEtape, type PourChaine, type RelanceBibliotheque } from '../../../../lib/suivis/chainesRelances';
import { calendrierRelances, dateExemple, jourEnLettres } from '../../../../lib/suivis/calendrierRelances';
import type { ConfigCategories } from '../../../../lib/suivis/categoriesSuivi';
import { jumelleDe, pastilleDeCategorie, type Bibliotheque, type ReserveModele } from '../../../../lib/suivis/modelesMail';
import { cleModeleReglage, erreurNombre, libelleEtape, modelesPermisChaine, relancesDuSuivi, type CleSuiviReglable } from '../../../../lib/suivis/reglagesSuivis';
import { ChampNombre } from './ChampNombre';
import { ListeChoix } from './ListeChoix';
import { OeilModele } from './OeilModele';

/**
 * ══ 🔴🔴 LES RELANCES RANGÉES DANS LES CATÉGORIES DE LA FRISE (Arno, 04/12/2026) — la carte « Relances automatiques ». ═══════════════════════════════════
 * Les CATÉGORIES TEMPORELLES de la frise ENREGISTRÉE, dans l'ordre de lecture (le temps qui passe), leurs couleurs, leurs noms, et le mur « Date
 * anniversaire » (« Échéance ») sur TOUTE la hauteur des blocs ; les catégories d'état n'y figurent pas.
 *   · 🔴🔴 UN SUJET = UN SEUL DESTINATAIRE : chaque catégorie a UNE suite de mails. Un suivi à deux destinataires (Entretiens) : chaque mail a un délai et une
 *     date communs et DEUX versions — « Si un locataire est en place à la date anniversaire → au locataire » (trame verte), « Sinon (bien vacant ou locataire
 *     sorti avant la date anniversaire) → au propriétaire » (trame rouge) ; le moteur choisit au moment de chaque envoi. Un seul destinataire : une version ;
 *   · le délai : le 1er mail de la chaîne, X jours AVANT la date anniversaire ; le 1er après le mur, X jours APRÈS la date anniversaire ; les autres, après le
 *     précédent ; la date d'exemple (celle du calendrier) ; le dernier mail : renvoyé tous les [D] jours, « [N] envois au total (le mail + N-1 renvois) » ou
 *     « sans limite » ;
 *   · l'ŒIL « Voir le mail » à côté de chaque modèle et sur chaque ligne de la liste : l'aperçu en lecture seule (valeurs d'exemple signalées) ;
 *   · ◀ ▶ ; les contrôles en rouge (date hors de la catégorie, mauvais côté du mur, doublon, délai) ; brouillon jusqu'au « Enregistrer » du pied.
 *   · 🔴🔴 (Arno, 04/12/2026) LA CHAÎNE = LA BIBLIOTHÈQUE : chaque mail EST un modèle de relance de la bibliothèque (son nom et l'œil, plus de menu côté
 *     locataire) ; « + Nouveau modèle de relance » ouvre la création dans la bibliothèque (la catégorie du côté du mur), le modèle entre à sa place ; plus de
 *     « ✕ » : on retire un mail en supprimant son modèle, ou en le rangeant en « Suite à un appel » ; la version « propriétaire » garde son menu — manquante,
 *     elle est signalée en orange (« version propriétaire manquante — créer »), sans bloquer.
 */
/** L'évènement qui ouvre la création d'un modèle dans la bibliothèque de la page (« + Nouveau modèle de relance », « créer » une version propriétaire). */
export const EVENEMENT_NOUVEAU_MODELE = 'svav-nouveau-modele-relance';
export interface DemandeNouveauModele { reserve: 'rappel' | 'urgence'; pour: 'locataire' | 'proprietaire' }
const demanderNouveauModele = (d: DemandeNouveauModele): void => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<DemandeNouveauModele>(EVENEMENT_NOUVEAU_MODELE, { detail: d })); };
export interface SaisieChaine {
  pour: PourChaine;
  etapes: { modele: string; delaiJours: string; envois: string; categorie: string; /** une suite commune : la version « propriétaire » */ modeleProprietaire: string }[];
  renvoiJours: string; sansLimite: boolean;
}
export interface PermisChaine { pour: 'locataire' | 'proprietaire'; avant: { cle: string; libelle: string }[]; apres: { cle: string; libelle: string }[];
  /** 🔴🔴 (04/12/2026) les modèles de RELANCE de la bibliothèque, dans l'ordre (la chaîne = la bibliothèque) ; absent : pas de réalignement à l'écran */
  relances?: RelanceBibliotheque[] }
/** Les réglages du calcul des dates d'exemple (la carte 1). */
export interface ReglagesExemple { joursAvant: number; reportJourOuvre: boolean; heureDebut: number; heureFin: number; mmjj: string }

export const versSaisieChaine = (ch: ChaineRelance): SaisieChaine => ({
  pour: ch.pour, renvoiJours: String(ch.renvoiJours), sansLimite: ch.etapes[ch.etapes.length - 1]?.envois === null,
  etapes: ch.etapes.map((e) => ({ modele: e.modele, delaiJours: String(e.delaiJours), envois: e.envois === null ? String(ENVOIS_DERNIERE_DEFAUT) : String(e.envois), categorie: e.categorie ?? '',
    // 🔴 (04/12/2026) une version « propriétaire » absente reste vide (manquante si aucun modèle propriétaire de la même base)
    modeleProprietaire: ch.pour === 'commun' ? e.modeleProprietaire ?? '' : '' })),
});
const nombreOuNaN = (t: string): number => (/^\s*\d+\s*$/.test(t) ? Number(t) : Number.NaN);
/** La saisie d'une chaîne, lue (la 1re étape : le premier mail de la carte 1, la même base pour les deux versions). PUR. */
export function chaineDeLaSaisie(s: SaisieChaine, premier: { modelePremier: string; joursAvant: string }): ChaineRelance {
  const n = s.etapes.length;
  return { pour: s.pour, renvoiJours: nombreOuNaN(s.renvoiJours),
    etapes: s.etapes.map((e, k) => ({ modele: k === 0 ? premier.modelePremier : e.modele, delaiJours: nombreOuNaN(k === 0 ? premier.joursAvant : e.delaiJours),
      envois: k === n - 1 && s.sansLimite ? null : nombreOuNaN(e.envois), ...(e.categorie !== '' ? { categorie: e.categorie } : {}),
      ...(s.pour === 'commun' ? (k === 0 ? { modeleProprietaire: premier.modelePremier } : e.modeleProprietaire !== '' ? { modeleProprietaire: e.modeleProprietaire } : {}) : {}) })) };
}
/** Le côté d'un modèle d'après les modèles permis (la catégorie, côté serveur). PUR. */
export const coteSelonPermis = (p: PermisChaine | undefined) => (m: string): CoteEtape => (p?.apres.some((x) => x.cle === m) === true ? 'apres' : 'avant');
/** Les modèles permis de la version « locataire » (ou du seul destinataire) et de la version « propriétaire » d'une suite. PUR. */
const permisDe = (s: { pour: PourChaine }, permis: readonly PermisChaine[]): { p: PermisChaine | undefined; pP: PermisChaine | undefined } => ({
  p: permis.find((x) => x.pour === (s.pour === 'commun' ? 'locataire' : s.pour)),
  pP: s.pour === 'commun' ? permis.find((x) => x.pour === 'proprietaire') : undefined,
});
/** La date d'exemple (la même que le calendrier). PUR. */
export const dateDeLExemple = (r: ReglagesExemple): string => dateExemple(new Date().toISOString().slice(0, 10), r.mmjj);

/**
 * Les erreurs des chaînes de la saisie, sous le champ : les nombres comme tous les champs de l'onglet ; les modèles (doublon, ordre, la version
 * « propriétaire ») par `erreursChaine` ; le RANGEMENT (date hors de la catégorie, mauvais côté du mur) par `erreursRangement`, contre la frise ENREGISTRÉE. PUR.
 */
export function erreursDesChaines(saisies: readonly SaisieChaine[], premier: { modelePremier: string; joursAvant: string }, permis: readonly PermisChaine[],
  config: ConfigCategories | null = null, exemple: ReglagesExemple | null = null, laDate = 'la date anniversaire',
  /** 🔴🔴 (04/12/2026) l'écart minimum entre deux mails automatiques (absent : le calendrier n'est pas contrôlé) */ ecartMinJours?: number): Record<string, string> {
  const e: Record<string, string> = {};
  for (const s of saisies) {
    const { p, pP } = permisDe(s, permis);
    if (p === undefined) continue;
    const base = `chaine.${s.pour}`;
    const v = (k: string, t: string, b: readonly [number, number], u = ''): void => { const x = erreurNombre(t, b, u); if (x !== null) e[k] = x; };
    s.etapes.forEach((x, k) => {
      const dernier = k === s.etapes.length - 1;
      if (k > 0) v(`${base}.${k}.delaiJours`, x.delaiJours, BORNES_CHAINE.delai, 'jours');
      if (!dernier) v(`${base}.${k}.envois`, x.envois, BORNES_CHAINE.envois);
      else if (!s.sansLimite) v(`${base}.${k}.envois`, x.envois, BORNES_CHAINE.renvoiMax);
    });
    v(`${base}.renvoiJours`, s.renvoiJours, BORNES_CHAINE.renvoiJours, 'jours');
    const ch = chaineDeLaSaisie(s, premier);
    const regles = erreursChaine({ ...ch, renvoiJours: 1, etapes: ch.etapes.map((x) => ({ ...x, delaiJours: 1, envois: x.envois === null ? null : 1 })) },
      { avant: p.avant.map((x) => x.cle), apres: p.apres.map((x) => x.cle) }, coteSelonPermis(p),
      pP === undefined ? undefined : { permis: { avant: pP.avant.map((x) => x.cle), apres: pP.apres.map((x) => x.cle) }, cote: coteSelonPermis(pP) });
    for (const [k, t] of Object.entries(regles)) if (e[k] === undefined) e[k] = t;
    const lisible = Object.keys(e).every((k) => !k.startsWith(`${base}.`) || k.endsWith('.modele') || k.endsWith('.modeleProprietaire') || k.endsWith('.categorie'))
      && Number.isFinite(ch.etapes[0]?.delaiJours);
    if (config !== null && exemple !== null && lisible) {
      for (const [k, t] of Object.entries(erreursRangement(ch, config, dateDeLExemple(exemple), exemple, coteSelonPermis(p), jourEnLettres, laDate))) if (e[k] === undefined) e[k] = t;
    }
    // 🔴🔴 (Arno, 04/12/2026) LE CALENDRIER (la même fonction que le serveur) : un mail « avant » au plus tard la veille, l'écart minimum
    if (ecartMinJours !== undefined) {
      for (const [k, t] of Object.entries(erreursCalendrier(ch, { joursAvant: nombreOuNaN(premier.joursAvant), ecartMinJours }, coteSelonPermis(p), laDate))) if (e[k] === undefined) e[k] = t;
    }
  }
  return e;
}

/** Le 1er mail rangé là où tombe son délai (la carte 1) ; un délai illisible : sa catégorie reste. PUR. */
export function rangerPremier(s: SaisieChaine, config: ConfigCategories, joursAvant: string): SaisieChaine {
  const n = nombreOuNaN(joursAvant);
  if (!Number.isFinite(n) || s.etapes.length === 0) return s;
  return { ...s, etapes: s.etapes.map((e, k) => (k === 0 ? { ...e, categorie: categorieDuPremier(config, n) } : e)) };
}
/** Remet les mails dans l'ordre des catégories (le 1er mail toujours en tête ; l'ordre reçu à l'intérieur d'une catégorie). PUR. */
export function ordonnerSaisie(s: SaisieChaine, config: ConfigCategories): SaisieChaine {
  const ordre = categoriesDansLOrdre(config).map((c) => c.id);
  const rang = (id: string): number => { const i = ordre.indexOf(id); return i < 0 ? ordre.length : i; };
  const [premier, ...reste] = s.etapes;
  const tries = reste.map((e, i) => ({ e, i })).sort((a, b) => rang(a.e.categorie) - rang(b.e.categorie) || a.i - b.i).map((x) => x.e);
  return { ...s, etapes: premier === undefined ? [] : [premier, ...tries] };
}
/** 🔴🔴 (04/12/2026) un mail peut-il passer avant (-1) / après (1) son voisin ? Seulement dans sa catégorie (le premier mail ne bouge pas). PUR. */
export function peutDeplacerEtape(s: SaisieChaine, k: number, d: -1 | 1): boolean {
  const j = k + d;
  return k > 0 && j > 0 && j < s.etapes.length && s.etapes[j].categorie === s.etapes[k].categorie;
}
/**
 * 🔴🔴 (04/12/2026) DÉPLACER un mail d'un cran dans sa catégorie — le geste de la chaîne (◀ ▶) ET de la bibliothèque (UN seul ordre) ; la répétition
 * (N envois / sans limite) reste sur le DERNIER. Un déplacement impossible rend la saisie telle quelle. PUR.
 */
export function deplacerEtapeSaisie(s: SaisieChaine, k: number, d: -1 | 1): SaisieChaine {
  if (!peutDeplacerEtape(s, k, d)) return s;
  const n = s.etapes.length;
  const t = [...s.etapes]; [t[k], t[k + d]] = [t[k + d], t[k]];
  if (k === n - 1 || k + d === n - 1) { const autre = k === n - 1 ? k + d : k; const a = t[n - 1].envois; t[n - 1] = { ...t[n - 1], envois: t[autre].envois }; t[autre] = { ...t[autre], envois: a }; }
  return { ...s, etapes: t };
}
/** L'étape d'une saisie dont le modèle (version locataire ou propriétaire) est `base` ; -1 : aucune. PUR. */
export const etapeDuModele = (s: SaisieChaine, base: string): number => s.etapes.findIndex((e, k) => k > 0 && (e.modele === base || e.modeleProprietaire === base));

/**
 * 🔴🔴 (04/12/2026) LA SAISIE RÉALIGNÉE SUR LA BIBLIOTHÈQUE (le même `alignerChaine` que le serveur) — quand le premier mail change (carte 1) : la relance
 * devenue premier mail sort de la chaîne, l'ancien premier mail y rentre (s'il est une relance), à sa place ; la répétition reste sur le dernier. PUR.
 */
export function realignerSaisie(s: SaisieChaine, premier: { modelePremier: string; joursAvant: string }, permis: readonly PermisChaine[], config: ConfigCategories | null,
  /** 🔴🔴 (04/12/2026) un modèle qui change de CÔTÉ du mur : retiré de sa place d'abord (il revient à la fin de son nouveau côté) */ changeDeCoteCle?: string): SaisieChaine {
  const { p, pP } = permisDe(s, permis);
  if (p?.relances === undefined || config === null) return s;
  const ch0 = chaineDeLaSaisie(s, premier);
  const ch = changeDeCoteCle !== undefined ? retirerAvantChangementDeCote(ch0, changeDeCoteCle) : ch0;
  const proprio = [...(pP?.avant ?? []), ...(pP?.apres ?? [])].map((x) => x.cle);
  const alignee = alignerChaine(ch, p.relances, (cle) => (proprio.includes(cle) ? cle : undefined));
  if (alignee === ch) return s;
  const n = Number(premier.joursAvant);
  const rangee = rangerManquantes(alignee, config, { joursAvant: Number.isFinite(n) ? n : 0 }, coteSelonPermis(p));
  const neuve = versSaisieChaine(rangee);
  // les champs saisis des étapes gardées restent tels quels (une valeur en cours de frappe n'est pas réécrite) ; si le DERNIER a changé, les envois
  //    suivent l'alignement (la répétition passe sur le nouveau dernier)
  const dernierChange = neuve.etapes.at(-1)?.modele !== s.etapes.at(-1)?.modele;
  return { ...neuve, renvoiJours: s.renvoiJours, sansLimite: s.sansLimite,
    etapes: neuve.etapes.map((e, k) => {
      const avant = k > 0 ? s.etapes.find((x, j) => j > 0 && x.modele === e.modele) : s.etapes[0];
      return avant === undefined ? e : { ...avant, ...(k === 0 ? { categorie: e.categorie } : {}), envois: dernierChange ? e.envois : avant.envois };
    }) };
}

/**
 * 🔴🔴 (Arno, 04/12/2026) L'APERÇU D'UN CHANGEMENT DE CATÉGORIE (carte « Modèles de mail du suivi », avant « Enregistrer ») : les modèles permis de chaque
 * chaîne recalculés sur la bibliothèque où ce modèle a sa NOUVELLE catégorie (les mêmes fonctions que le serveur) ; sans bibliothèque lue : inchangés. PUR.
 */
export function permisAvecCategorie(c: CleSuiviReglable, permis: readonly PermisChaine[], biblio: Bibliotheque | null, x: { cle: string; reserve: ReserveModele }): PermisChaine[] {
  if (biblio === null) return [...permis];
  // (aux Entretiens, la version jumelle — locataire ou propriétaire — change de catégorie avec lui : `jumelleDe`)
  let modeles = [...biblio.modeles];
  for (const cle of [x.cle, ...(jumelleDe(c, x.cle) !== undefined ? [jumelleDe(c, x.cle)!] : [])]) {
    modeles = modeles.some((m) => m.cle === cle) ? modeles.map((m) => (m.cle === cle ? { ...m, reserve: x.reserve } : m))
      : [...modeles, { id: -1, cle, nom: cle, reserve: x.reserve, origine: 'systeme', objet: null, corps: null, supprime: false }];
  }
  const b: Bibliotheque = { suivi: c, modeles };
  const libelles = new Map(permis.flatMap((p) => [...p.avant, ...p.apres].map((o) => [`${p.pour}|${o.cle}`, o.libelle] as const)));
  return permis.map((p) => {
    const m = modelesPermisChaine(c, p.pour, b);
    const lib = (k: string) => ({ cle: k, libelle: libelles.get(`${p.pour}|${k}`) ?? libelleEtape(c, k, p.pour, b) });
    return { ...p, avant: m.avant.map(lib), apres: m.apres.map(lib), ...(p.relances !== undefined ? { relances: relancesDuSuivi(c, p.pour, '', b) } : {}) };
  });
}
/** Les clés (de la bibliothèque) d'une étape : la version locataire — ou du seul destinataire — et, dans une suite commune, la version propriétaire. PUR. */
export const clesDeLEtape = (c: CleSuiviReglable, pour: PourChaine, e: { modele: string; modeleProprietaire: string }): string[] => (pour === 'commun'
  ? [cleModeleReglage(c, e.modele, 'locataire'), ...(e.modeleProprietaire !== '' ? [cleModeleReglage(c, e.modeleProprietaire, 'proprietaire')] : [])]
  : [cleModeleReglage(c, e.modele, pour === 'proprietaire' ? 'proprietaire' : 'locataire')]);
/** La phrase de l'aperçu, dans la fenêtre de modification : le modèle entre dans la chaîne, en sort, ou y change de place. PUR. */
export function phraseApercuCategorie(c: CleSuiviReglable, cle: string, avant: readonly SaisieChaine[], apres: readonly SaisieChaine[]): string {
  const place = (chs: readonly SaisieChaine[]): { k: number; n: number; dernier: boolean } | null => {
    for (const ch of chs) {
      const k = ch.etapes.findIndex((e, j) => j > 0 && clesDeLEtape(c, ch.pour, e).includes(cle));
      if (k > 0) return { k: k + 1, n: ch.etapes.length, dernier: k === ch.etapes.length - 1 };
    }
    return null;
  };
  const a = place(avant); const b = place(apres);
  const voir = ' Voir la carte 2 « Relances automatiques ».';
  if (a === null && b === null) return `Aperçu (non enregistré) : ce modèle reste hors de la chaîne de relances (envoi manuel uniquement).`;
  if (a === null) return `Aperçu (non enregistré) : ce modèle entre dans la chaîne de relances — mail ${b!.k} sur ${b!.n}${b!.dernier ? ', le dernier : il reprend la répétition' : ''}.${voir}`;
  if (b === null) return `Aperçu (non enregistré) : ce modèle sort de la chaîne de relances (envoi manuel uniquement)${a.dernier ? ' ; le mail précédent devient le dernier et reprend la répétition' : ''}.${voir}`;
  return a.k === b.k ? `Aperçu (non enregistré) : ce modèle reste le mail ${b.k} sur ${b.n} de la chaîne de relances.${voir}`
    : `Aperçu (non enregistré) : ce modèle change de côté de la date — mail ${a.k} → mail ${b.k} sur ${b.n}${b.dernier ? ', le dernier : il reprend la répétition' : ''}.${voir}`;
}

/** « 3 envois au total (le mail + 2 renvois) ». PUR. */
export function texteEnvoisTotal(t: string): string {
  const n = nombreOuNaN(t);
  if (!Number.isFinite(n) || n < 1) return 'envois au total';
  return n === 1 ? 'envoi au total (le mail seul, sans renvoi)' : `envois au total (le mail + ${n - 1} renvoi${n - 1 > 1 ? 's' : ''})`;
}
/** Les deux conditions d'une suite commune (le choix du destinataire au moment de l'envoi). */
export const CONDITION_LOCATAIRE = 'Si un locataire est en place à la date anniversaire → au locataire';
export const CONDITION_PROPRIETAIRE = 'Sinon (bien vacant ou locataire sorti avant la date anniversaire) → au propriétaire';

const NUM = '①②③④⑤⑥⑦⑧⑨⑩';
const num = (k: number): string => NUM[k] ?? `${k + 1}.`;
const MOT_POUR: Record<PourChaine, string> = { locataire: 'Au locataire', proprietaire: 'Au propriétaire', commun: 'Au locataire ou au propriétaire' };

export function ChainesRelances({ suivi, saisies, onChange, premier, onPremier, permis, erreurs, erreurDe, plafond, exemple, config, repere = 'Date anniversaire' }: {
  /** le suivi (l'aperçu des modèles, l'œil) */ suivi: CleSuiviReglable;
  saisies: readonly SaisieChaine[]; onChange: (s: SaisieChaine[]) => void;
  premier: { modelePremier: string; joursAvant: string }; onPremier: (p: Partial<{ modelePremier: string; joursAvant: string }>) => void;
  permis: readonly PermisChaine[]; erreurs: Record<string, string>; erreurDe: (k: string) => React.ReactNode;
  plafond: { plafondMails: number; plafondJours: number } | null;
  /** les réglages des dates d'exemple (`null` : une saisie invalide, pas de dates ni de calendrier) */ exemple: ReglagesExemple | null;
  /** la frise ENREGISTRÉE */ config: ConfigCategories;
  /** le repère de la frise (« Date anniversaire » ; la taxe foncière : « Échéance ») */ repere?: string;
}) {
  const laDate = repere === 'Échéance' ? 'l’échéance' : 'la date anniversaire';
  const maj = (i: number, s: SaisieChaine): void => onChange(saisies.map((x, j) => (j === i ? ordonnerSaisie(s, config) : x)));
  const cats = categoriesDansLOrdre(config);
  const iMur = cats.findIndex((c) => coteCategorie(config, c.id) === 'apres');
  const date = exemple !== null ? dateDeLExemple(exemple) : '';
  // la position de départ : la catégorie du premier mail au bord gauche (le mur à sa droite, visible)
  const refDefile = useRef<HTMLDivElement>(null);
  const premiereCategorie = saisies[0]?.etapes[0]?.categorie ?? '';
  useEffect(() => {
    const el = refDefile.current;
    const bloc = el?.querySelector(`[data-categorie-relance="${premiereCategorie}"]`) as HTMLElement | null;
    if (el !== null && bloc !== null) el.scrollLeft = Math.max(0, bloc.offsetLeft - 8);
  }, [premiereCategorie]);
  const contexte = saisies.map((s) => {
    const { p, pP } = permisDe(s, permis);
    const cote = coteSelonPermis(p);
    const tous = [...(p?.avant ?? []), ...(p?.apres ?? [])];
    const tousP = [...(pP?.avant ?? []), ...(pP?.apres ?? [])];
    const libelle = (m: string): string => tous.find((x) => x.cle === m)?.libelle ?? m;
    const libelleP = (m: string): string => tousP.find((x) => x.cle === m)?.libelle ?? m;
    const ch = chaineDeLaSaisie(s, premier);
    const sansErreur = !Object.keys(erreurs).some((x) => x.startsWith(`chaine.${s.pour}`)) && Number.isFinite(ch.etapes[0]?.delaiJours);
    const dates = exemple !== null && ch.etapes.every((e) => Number.isFinite(e.delaiJours)) ? datesExemple(ch, date, exemple, cote) : null;
    return { s, p, pP, cote, libelle, libelleP, ch, sansErreur, dates };
  });
  const orphelines = [...new Set(saisies.flatMap((s) => s.etapes.filter((e, k) => k > 0 && !cats.some((c) => c.id === e.categorie)).map((e) => e.categorie)))];
  /** la liste d'un modèle : les modèles du bon côté, l'œil sur chaque ligne */
  // 🔴🔴 (Arno, 04/12/2026) LE CARTOUCHE DE CATÉGORIE de chaque mail : « Avant / Après date anniversaire » (la taxe foncière : « Avant / Après l’échéance »), aux
  //    couleurs de la bibliothèque — dans les listes ET sur les mails montrés par leur nom seul, versions locataire et propriétaire
  const pastilleCote = (cote: CoteEtape) => { const x = pastilleDeCategorie(cote === 'apres' ? 'urgence' : 'rappel');
    return suivi === 'taxe_fonciere' ? { ...x, nom: cote === 'apres' ? 'Après l’échéance' : 'Avant l’échéance' } : x; };
  const cartouche = (cote: CoteEtape, repere: string) => { const x = pastilleCote(cote);
    return <span className="lch-pastille" style={{ background: x.fond, borderColor: x.bord }} data-cartouche-categorie={repere} data-cote={cote}>{x.nom}</span>; };
  const options = (pm: PermisChaine | undefined, coteBloc: CoteEtape | null, k: number, pour: 'locataire' | 'proprietaire') => {
    const avant = (pm?.avant ?? []).map((x) => ({ id: x.cle, libelle: x.libelle, pastille: pastilleCote('avant'), destinataire: pour }));
    const apres = (pm?.apres ?? []).map((x) => ({ id: x.cle, libelle: x.libelle, pastille: pastilleCote('apres'), destinataire: pour }));
    return k === 0 || coteBloc === 'avant' ? avant : coteBloc === 'apres' ? apres : [...avant, ...apres];
  };
  const tousP = (pm: PermisChaine | undefined): string[] => [...(pm?.avant ?? []), ...(pm?.apres ?? [])].map((x) => x.cle);
  const oeil = (pour: 'locataire' | 'proprietaire') => (id: string) => <OeilModele suivi={suivi} cle={cleModeleReglage(suivi, id, pour)} pour={pour} date={date} />;
  const suite = (i: number, categorie: string, coteBloc: CoteEtape | null) => {
    const { s, p, pP, dates } = contexte[i];
    const commun = s.pour === 'commun';
    const pourSeul: 'locataire' | 'proprietaire' = s.pour === 'proprietaire' ? 'proprietaire' : 'locataire';
    const n = s.etapes.length;
    const ici = s.etapes.map((e, k) => ({ e, k })).filter(({ e }) => e.categorie === categorie);
    const iApres = s.etapes.findIndex((e, k) => k > 0 && coteCategorie(config, e.categorie) === 'apres');
    const setEtape = (k: number, y: Partial<SaisieChaine['etapes'][number]>): void => maj(i, { ...s, etapes: s.etapes.map((e, j) => (j === k ? { ...e, ...y } : e)) });
    // 🔴🔴 (04/12/2026) « + Nouveau modèle de relance » : la création dans la bibliothèque, de ce côté du mur ; le modèle entre dans la chaîne à sa place
    const nouveau = (): void => demanderNouveauModele({ reserve: coteBloc === 'apres' ? 'urgence' : 'rappel', pour: pourSeul });
    const deplacer = (k: number, d: -1 | 1): void => maj(i, deplacerEtapeSaisie(s, k, d));
    return (
      <div key={s.pour} className={`chn-suite${commun ? '' : ` chn-suite--${pourSeul}`}`} data-suite={`${categorie}.${s.pour}`}>
        {!commun && <span className={`chn-piste-titre pls-etiquette--${pourSeul}`}>{MOT_POUR[s.pour]}</span>}
        {ici.length === 0 && <p className="plo-muet chn-vide" data-piste-vide>Aucun envoi dans cette catégorie</p>}
        {ici.map(({ e, k }) => {
          const dernier = k === n - 1;
          const cle = `chaine.${s.pour}.${k}`;
          const modele = k === 0 ? premier.modelePremier : e.modele;
          const memeCat = (j: number): boolean => j > 0 && j < n && s.etapes[j].categorie === categorie;
          const ancrage = k === 0 ? `jours avant ${laDate}` : k === iApres ? `jours après ${laDate}` : 'jours après le mail précédent';
          // 🔴🔴 (04/12/2026) un mail de relance EST un modèle de la bibliothèque : son nom et l'œil (le premier mail garde le menu de la carte 1)
          const coteDe = (pour: 'locataire' | 'proprietaire', valeur: string): CoteEtape => coteSelonPermis(pour === 'proprietaire' && pP !== undefined ? pP : p)(valeur);
          const nomModele = (pour: 'locataire' | 'proprietaire', valeur: string, libelle: string) => (
            <div className="chn-modele-ligne">
              <span className="chn-modele-fixe" data-modele-nom={`${cle}.${pour}`}>{cartouche(coteDe(pour, valeur), `${cle}.${pour}`)}{libelle}</span>
              <OeilModele suivi={suivi} cle={cleModeleReglage(suivi, valeur, pour)} pour={pour} date={date} />
            </div>
          );
          const choixModele = (pour: 'locataire' | 'proprietaire', pm: PermisChaine | undefined, valeur: string, champ: 'modele' | 'modeleProprietaire') => (
            <div className="chn-modele-ligne">
              <div className="chn-modele-liste">
                <ListeChoix options={options(pm, coteBloc, k, pour)} valeur={valeur} vide={null} classe="pls-saisie" libelle={`Mail ${k + 1} — modèle ${pour === 'proprietaire' ? 'propriétaire' : 'locataire'}`}
                  multiligne largeurMenuMin={420} actionOption={oeil(pour)}
                  onChange={(x) => (k === 0 ? onPremier({ modelePremier: x }) : setEtape(k, champ === 'modele' ? { modele: x } : { modeleProprietaire: x }))}
                  donnees={{ 'data-reglage': `${cle}.${champ}` }} />
              </div>
              <OeilModele suivi={suivi} cle={cleModeleReglage(suivi, valeur, pour)} pour={pour} date={date} />
            </div>
          );
          return (
            <div key={`e-${k}`} className={`chn-mail${erreurs[`${cle}.categorie`] !== undefined || erreurs[`${cle}.modele`] !== undefined || erreurs[`${cle}.modeleProprietaire`] !== undefined ? ' chn-mail--erreur' : ''}`}
              data-chaine-etape={`${s.pour}.${k}`}>
              <div className="chn-tete"><span className="chn-num" aria-hidden="true">{num(k)}</span>
                {dates !== null && <span className="chn-date" data-date-exemple={`${s.pour}.${k}`}>≈ {jourEnLettres(dates[k])}</span>}
                {k > 0 && <span className="chn-ordre">
                  <button type="button" className="chn-mini" disabled={!memeCat(k - 1)} onClick={() => deplacer(k, -1)} aria-label="Déplacer avant" data-chaine-avant={`${s.pour}.${k}`}>◀</button>
                  <button type="button" className="chn-mini" disabled={!memeCat(k + 1)} onClick={() => deplacer(k, 1)} aria-label="Déplacer après" data-chaine-apres={`${s.pour}.${k}`}>▶</button>
                </span>}
              </div>
              {commun ? <>
                <div className="chn-version chn-version--locataire" data-version={`${s.pour}.${k}.locataire`}>
                  <span className="chn-condition">{CONDITION_LOCATAIRE}</span>
                  {k === 0 ? choixModele('locataire', p, modele, 'modele') : nomModele('locataire', modele, contexte[i].libelle(modele))}{erreurDe(`${cle}.modele`)}
                </div>
                <div className="chn-version chn-version--proprietaire" data-version={`${s.pour}.${k}.proprietaire`}>
                  <span className="chn-condition">{CONDITION_PROPRIETAIRE}</span>
                  {k === 0
                    ? <div className="chn-modele-ligne"><span className="chn-modele-fixe" data-modele-fixe>{cartouche(coteDe('proprietaire', modele), `${cle}.proprietaire`)}{contexte[i].libelleP(modele)}</span>
                      <OeilModele suivi={suivi} cle={cleModeleReglage(suivi, modele, 'proprietaire')} pour="proprietaire" date={date} /></div>
                    : (() => {
                      // la version « propriétaire » : choisie, sinon la même base si elle existe ; aucune : MANQUANTE (orange, « créer »), sans bloquer
                      const valeurP = e.modeleProprietaire !== '' ? e.modeleProprietaire : tousP(pP).includes(e.modele) ? e.modele : '';
                      return <>
                        {valeurP === '' && <p className="chn-manquante" role="note" data-version-manquante={`${s.pour}.${k}`}>version propriétaire manquante —{' '}
                          <button type="button" className="chn-lien" onClick={() => demanderNouveauModele({ reserve: coteCategorie(config, e.categorie) === 'apres' ? 'urgence' : 'rappel', pour: 'proprietaire' })}
                            data-creer-version={`${s.pour}.${k}`}>créer</button></p>}
                        {valeurP === '' ? <div className="chn-modele-liste">
                          <ListeChoix options={options(pP, coteBloc, k, 'proprietaire')} valeur="" vide="— choisir un modèle propriétaire —" classe="pls-saisie" libelle={`Mail ${k + 1} — modèle propriétaire`}
                            multiligne largeurMenuMin={420} actionOption={oeil('proprietaire')} onChange={(x) => setEtape(k, { modeleProprietaire: x })} donnees={{ 'data-reglage': `${cle}.modeleProprietaire` }} />
                        </div> : choixModele('proprietaire', pP, valeurP, 'modeleProprietaire')}
                      </>;
                    })()}
                  {erreurDe(`${cle}.modeleProprietaire`)}
                </div>
              </> : <div className="pls-champ">Modèle{k === 0 ? choixModele(pourSeul, p, modele, 'modele') : nomModele(pourSeul, modele, contexte[i].libelle(modele))}{erreurDe(`${cle}.modele`)}</div>}
              {k === 0 && <p className="plo-muet chn-note" data-premier-mail>Le premier mail (carte 1){commun ? ' : la version propriétaire du même modèle' : ''}.</p>}
              <label className="pls-champ chn-champ">Délai{commun ? ' (commun)' : ''}
                <span className="chn-ligne-champ">
                  <ChampNombre className="pls-saisie chn-nombre" decimales={0} inputMode="numeric" value={k === 0 ? premier.joursAvant : e.delaiJours}
                    onChange={(x) => (k === 0 ? onPremier({ joursAvant: x.target.value }) : setEtape(k, { delaiJours: x.target.value }))} data-reglage={`${cle}.delaiJours`} />
                  <span data-ancrage={`${s.pour}.${k}`}>{ancrage}</span></span>
                {k === 0 ? erreurDe('joursAvant') : erreurDe(`${cle}.delaiJours`)}</label>
              {!dernier && <label className="pls-champ chn-champ">Nombre d’envois de ce mail
                <ChampNombre className="pls-saisie chn-nombre" decimales={0} inputMode="numeric" value={e.envois} onChange={(x) => setEtape(k, { envois: x.target.value })} data-reglage={`${cle}.envois`} />
                {erreurDe(`${cle}.envois`)}</label>}
              {dernier && <div className="chn-renvoi" data-chaine-renvoi={s.pour}>
                <label className="pls-champ chn-champ">Renvoyé tous les
                  <span className="chn-ligne-champ"><ChampNombre className="pls-saisie chn-nombre" decimales={0} inputMode="numeric" value={s.renvoiJours}
                    onChange={(x) => maj(i, { ...s, renvoiJours: x.target.value })} data-reglage={`chaine.${s.pour}.renvoiJours`} /> jours</span>
                  {erreurDe(`chaine.${s.pour}.renvoiJours`)}</label>
                {!s.sansLimite && <label className="pls-champ chn-champ"><span className="chn-ligne-champ">
                  <ChampNombre className="pls-saisie chn-nombre" decimales={0} inputMode="numeric" value={e.envois} onChange={(x) => setEtape(k, { envois: x.target.value })} data-reglage={`${cle}.envois`} />
                  <span data-envois-total={s.pour}>{texteEnvoisTotal(e.envois)}</span></span>{erreurDe(`${cle}.envois`)}</label>}
                <label className="pls-case"><input type="checkbox" checked={s.sansLimite} onChange={(x) => maj(i, { ...s, sansLimite: x.target.checked })} data-reglage={`chaine.${s.pour}.sansLimite`} /> sans limite</label>
                {s.sansLimite && plafond !== null && <p className="plo-note" data-phrase-sans-limite>{phraseSansLimite(plafond)}</p>}
              </div>}
              {erreurDe(`${cle}.categorie`)}
            </div>
          );
        })}
        {coteBloc !== null && <button type="button" className="chn-bouton-plus" onClick={nouveau} data-chaine-plus={`${s.pour}.${categorie}`}
          title={`Créer un modèle de relance « ${coteBloc === 'apres' ? 'Après date anniversaire' : 'Avant date anniversaire'} » dans la bibliothèque : il entre dans la chaîne à sa place`}>+ Nouveau modèle de relance</button>}
      </div>
    );
  };
  return (
    <div className="chn" data-chaines>
      <div className="chn-defile" ref={refDefile} data-defile-relances>
        <div className="chn-blocs">
          {cats.map((c, j) => [
            ...(j === iMur && j > 0 ? [<div key="mur" className="chn-mur" data-chaine-mur aria-label={repere}><span>{repere}</span></div>] : []),
            <section key={c.id} className={`chn-categorie cat-teinte--${c.couleur}`} data-categorie-relance={c.id}>
              <h4 className="chn-categorie-nom">{c.nom}</h4>
              {saisies.map((_, i) => suite(i, c.id, coteCategorie(config, c.id)))}
            </section>,
          ])}
          {orphelines.map((id) => (
            <section key={`o-${id}`} className="chn-categorie chn-categorie--orpheline" data-categorie-relance={`hors-frise:${id}`}>
              <h4 className="chn-categorie-nom">Catégorie supprimée de la frise</h4>
              {saisies.map((s, i) => (s.etapes.some((e, k) => k > 0 && e.categorie === id) ? suite(i, id, null) : null))}
            </section>))}
        </div>
      </div>
      <p className="cat-legende-axe chn-legende"><span>← date encore loin</span><span>le temps passe →</span><span>{repere === 'Échéance' ? 'échéance dépassée' : 'date anniversaire dépassée'} →</span></p>
      {contexte.map(({ s, libelle, libelleP, ch, sansErreur, cote }) => {
        const cal = exemple !== null && plafond !== null && sansErreur
          ? calendrierRelances(date, { ...exemple, modelePremier: premier.modelePremier, ...plafond }, ch, (m) => cote(m)) : null;
        const nom = (m: string, k: number): string => (s.pour === 'commun' ? `${libelle(m)} (propriétaire : ${libelleP(ch.etapes[k]?.modeleProprietaire ?? m)})` : libelle(m));
        return (
          <section key={`r-${s.pour}`} className={`chn-resume-bloc${s.pour === 'commun' ? '' : ` chn-ligne--${s.pour}`}`} data-chaine={s.pour}>
            <h4 className="chn-titre">{MOT_POUR[s.pour]}</h4>
            {s.pour === 'commun' && <p className="plo-muet chn-note">Au moment de chaque envoi : au locataire s’il est en place à la date anniversaire, sinon au propriétaire — jamais les deux pour un même dossier.</p>}
            <p className="chn-resume" data-phrase-chaine={s.pour}>{sansErreur && plafond !== null ? phraseChaine(ch, libelle, plafond) : 'Corrigez d’abord les champs signalés.'}</p>
            {cal === null ? <p className="plo-note" data-calendrier="invalide">Exemple : corrigez d’abord les champs signalés.</p> : (
              <div className="pls-calendrier" data-calendrier={`${s.pour}:${date}`}>
                <p className="pls-calendrier-titre"><strong>Exemple pour {repere === 'Échéance' ? 'une échéance' : 'une date anniversaire'} au {jourEnLettres(date)}</strong> (sans justificatif reçu ; calcul identique à celui des envois) :</p>
                <ol className="pls-calendrier-liste">
                  {cal.evenements.map((x, j) => {
                    const t = <>{jourEnLettres(x.jour)} — {num(x.etape - 1)} {nom(x.modele, x.etape - 1)}{x.envoi > 1 ? ` (renvoi ${x.envoi - 1})` : ''}</>;
                    return <li key={`${x.jour}-${j}`} data-evenement={x.sorte}>{x.sorte === 'plafond' ? <><s>{t}</s> <span className="pls-plafond-atteint">plafond atteint</span></> : t}</li>;
                  })}
                  {cal.tronque && <li className="plo-muet" data-evenement="suite">… et ainsi de suite jusqu’au justificatif (ou au plafond).</li>}
                </ol>
              </div>)}
          </section>
        );
      })}
    </div>
  );
}

export const CSS_CHAINES = `
.chn{display:flex;flex-direction:column;gap:12px}
.chn-defile{position:relative;overflow-x:auto;padding-bottom:6px;scrollbar-width:thin}
.chn-defile::-webkit-scrollbar{height:10px}
.chn-defile::-webkit-scrollbar-thumb{background:var(--color-svv-line-strong);border-radius:6px}
.chn-blocs{--cat-fond:var(--color-svv-line-strong);display:flex;align-items:stretch;gap:8px;width:max-content;min-width:100%}
.chn-categorie{flex:0 0 auto;width:340px;min-width:0;border:1px solid var(--color-svv-line);border-top:6px solid var(--cat-fond);border-radius:12px;background:color-mix(in srgb, var(--cat-fond) 18%, var(--color-svv-surface));padding:8px;display:flex;flex-direction:column;gap:8px}
.chn-categorie--orpheline{border-color:var(--color-svv-red);border-style:dashed}
.chn-categorie-nom{margin:0;font-size:.95rem;font-weight:800;text-align:center;overflow-wrap:anywhere}
.chn-suite{border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:6px;min-width:0}
.chn-suite--locataire{background:color-mix(in srgb, var(--color-svv-green) 7%, var(--color-svv-surface));border-left:4px solid var(--color-svv-green)}
.chn-suite--proprietaire{background:color-mix(in srgb, var(--color-svv-red) 6%, var(--color-svv-surface));border-left:4px solid var(--color-svv-red)}
.chn-piste-titre{font-size:.78rem;font-weight:800}
.chn-vide{margin:0;font-size:.8rem}
.chn-mail{border:1px solid var(--color-svv-line);border-radius:10px;background:var(--color-svv-surface);padding:8px;display:flex;flex-direction:column;gap:6px;min-width:0}
.chn-mail--erreur{border-color:var(--color-svv-red);box-shadow:0 0 0 1px var(--color-svv-red)}
.chn-version{border-radius:8px;padding:6px;display:flex;flex-direction:column;gap:4px;min-width:0}
.chn-version--locataire{background:color-mix(in srgb, var(--color-svv-green) 8%, var(--color-svv-surface));border-left:4px solid var(--color-svv-green)}
.chn-version--proprietaire{background:color-mix(in srgb, var(--color-svv-red) 7%, var(--color-svv-surface));border-left:4px solid var(--color-svv-red)}
.chn-condition{font-size:.76rem;font-weight:700;line-height:1.3;overflow-wrap:anywhere}
.chn-modele-ligne{display:flex;align-items:flex-start;gap:6px;min-width:0}
.chn-modele-liste{flex:1 1 auto;min-width:0}
.chn-modele-fixe{flex:1 1 auto;min-width:0;padding:8px 10px;border:1px dashed var(--color-svv-line-strong);border-radius:10px;font-size:.9rem;overflow-wrap:anywhere}
.chn-tete{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.chn-num{font-size:1.2rem;font-weight:800}
.chn-date{font-size:.8rem;font-weight:700;color:var(--color-svv-muted)}
.chn-ordre{display:flex;gap:4px}
.chn-mini{min-width:32px;min-height:32px;border:1px solid var(--color-svv-line-strong);border-radius:8px;background:transparent;color:var(--color-svv-ink);cursor:pointer;font-size:.8rem}
.chn-mini:disabled{opacity:.35;cursor:not-allowed}
.chn-mini--retirer{color:var(--color-svv-red)}
.chn-champ{display:flex;flex-direction:column;gap:2px;min-width:0}
.chn-ligne-champ{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.chn-nombre{flex:0 0 auto;width:4.2rem !important;min-width:4.2rem;text-align:center}
.chn-note{margin:0;font-size:.78rem}
.chn-bouton-plus{align-self:center;min-height:36px;padding:4px 12px;border-radius:999px;border:1px dashed var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);font-weight:700;font-size:.85rem;cursor:pointer}
/* (04/12/2026) la version proprietaire manquante, en orange */
.chn-manquante{margin:0;padding:4px 8px;border-radius:8px;border:1px solid var(--color-svv-orange);background:color-mix(in srgb, var(--color-svv-orange) 12%, var(--color-svv-surface));color:var(--color-svv-ink);font-size:.8rem;font-weight:700}
.chn-lien{border:0;background:none;padding:0;font:inherit;color:inherit;text-decoration:underline;cursor:pointer}
/* 🔴 (Arno, 04/12/2026) le mur sur TOUTE la hauteur des blocs, quelle que soit celle de leur contenu */
.chn-mur{flex:0 0 auto;display:flex;align-items:stretch;align-self:stretch}
.chn-mur span{display:flex;align-items:center;justify-content:center;writing-mode:vertical-rl;transform:rotate(180deg);background:var(--color-svv-ink);color:var(--color-svv-surface);font-weight:800;font-size:.72rem;padding:8px 4px;border-radius:6px}
.chn-renvoi{display:flex;flex-direction:column;gap:4px;border-top:1px dashed var(--color-svv-line);padding-top:6px}
.chn-resume-bloc{border:1px solid var(--color-svv-line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:6px}
.chn-ligne--locataire{background:color-mix(in srgb, var(--color-svv-green) 7%, transparent);border-left:4px solid var(--color-svv-green)}
.chn-ligne--proprietaire{background:color-mix(in srgb, var(--color-svv-red) 6%, transparent);border-left:4px solid var(--color-svv-red)}
.chn-titre{margin:0;font-size:.95rem;font-weight:800}
.chn-resume{margin:0;font-weight:600}
`;
