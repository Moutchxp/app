import { modelePour, type ChaineRelance } from './chainesRelances';
import { cleModeleReglage, type CleSuiviReglable } from './reglagesSuivis';

/**
 * ══ 🔴🔴 LE MODE D'AUTOMATISATION D'UN SUIVI ET L'« ENVOI AUTO » DE SES MODÈLES (Arno, 04/12/2026). PUR — LA SEULE SOURCE. ═══════════════════════════════════
 * Deux interrupteurs indépendants : ① « Envoi automatique du premier mail », ② « Relances automatiques ». D'eux seuls :
 *   · le MODE : « Manuel » (aucun), « Semi-auto » (un seul — « premier mail auto » ou « relances auto »), « Automatique » (les deux) ; un suivi « Inactif »
 *     n'envoie rien, quels que soient les interrupteurs : « Manuel — suivi inactif » ;
 *   · les modèles qui partent TOUT SEULS (« Envoi auto ») : le modèle du premier mail si ① est activé ; chaque modèle d'une étape de relance (après le premier
 *     mail, les deux versions d'une suite commune) si ② est activé — les autres : « Envoi manuel ».
 * Le moteur des relances lit les mêmes fonctions (`relancesAutomatiques`, `modelePour`) : l'écran ne peut pas dire autre chose que ce qui part.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` (l'écran le lit).
 */
export interface EtatAutomatisation { /** ① */ premier: boolean; /** ② */ relances: boolean }
export type ModeAutomatisation = 'manuel' | 'semi_premier' | 'semi_relances' | 'automatique';

/** ② : les relances automatiques partent-elles ? (le moteur des relances le lit) PUR. */
export const relancesAutomatiques = (r: { relancesActives: boolean }): boolean => r.relancesActives === true;

/** Le mode, d'après les deux interrupteurs. PUR. */
export function modeAutomatisation(e: EtatAutomatisation): ModeAutomatisation {
  if (e.premier && e.relances) return 'automatique';
  if (e.premier) return 'semi_premier';
  if (e.relances) return 'semi_relances';
  return 'manuel';
}

export interface CartoucheMode {
  /** la couleur du cartouche (« inactif » : le suivi est coupé) */ teinte: 'manuel' | 'semi' | 'automatique' | 'inactif';
  mode: ModeAutomatisation; libelle: string; precision: string | null;
  /** le texte du cartouche : « Semi-auto — relances auto », « Manuel — suivi inactif » */ texte: string;
  infobulle: string;
}
const etatMot = (v: boolean): string => (v ? 'activé' : 'désactivé');
/** Le cartouche du mode : le texte, sa couleur, l'info-bulle qui l'explique. Un suivi inactif : « Manuel — suivi inactif ». PUR. */
export function cartoucheMode(e: EtatAutomatisation, suiviActif = true): CartoucheMode {
  const mode = modeAutomatisation(e);
  const interrupteurs = `Envoi automatique du premier mail : ${etatMot(e.premier)} ; relances automatiques : ${etatMot(e.relances)}.`;
  if (!suiviActif) {
    return { teinte: 'inactif', mode, libelle: 'Manuel', precision: 'suivi inactif', texte: 'Manuel — suivi inactif',
      infobulle: `Suivi inactif : aucun mail ne part automatiquement, quels que soient les interrupteurs des Paramètres (${interrupteurs.slice(0, -1)}). Les envois à la main restent possibles.` };
  }
  const t = {
    manuel: { libelle: 'Manuel', precision: null, explication: 'Aucun mail ne part tout seul : le premier mail et les relances s’envoient à la main.' },
    semi_premier: { libelle: 'Semi-auto', precision: 'premier mail auto', explication: 'Le premier mail part automatiquement ; les relances s’envoient à la main.' },
    semi_relances: { libelle: 'Semi-auto', precision: 'relances auto', explication: 'Le premier mail s’envoie à la main ; les relances partent automatiquement, à partir du premier mail envoyé.' },
    automatique: { libelle: 'Automatique', precision: null, explication: 'Le premier mail et les relances partent automatiquement.' },
  }[mode];
  return { teinte: mode === 'automatique' ? 'automatique' : mode === 'manuel' ? 'manuel' : 'semi', mode, libelle: t.libelle, precision: t.precision,
    texte: t.precision === null ? t.libelle : `${t.libelle} — ${t.precision}`, infobulle: `${t.libelle} : ${t.explication.charAt(0).toLowerCase()}${t.explication.slice(1)} ${interrupteurs}` };
}

export interface EtatEnvoiAuto extends EtatAutomatisation { modelePremier: string; chaines: readonly ChaineRelance[] }
/** Les clés de modèle qui partent automatiquement selon cet état (① : le premier mail ; ② : les étapes de relance, les deux versions). PUR. */
export function modelesEnvoiAuto(c: CleSuiviReglable, e: EtatEnvoiAuto): Set<string> {
  const cles = new Set<string>();
  const poser = (base: string, pour: 'locataire' | 'proprietaire'): void => { if (base !== '') cles.add(cleModeleReglage(c, base, pour)); };
  for (const ch of e.chaines) {
    const pours: ('locataire' | 'proprietaire')[] = ch.pour === 'commun' ? ['locataire', 'proprietaire'] : [ch.pour];
    if (e.premier) for (const p of pours) poser(e.modelePremier, p);
    if (relancesAutomatiques({ relancesActives: e.relances })) for (const et of ch.etapes.slice(1)) for (const p of pours) poser(modelePour(et, p), p);
  }
  if (e.premier && e.chaines.length === 0) { poser(e.modelePremier, 'locataire'); poser(e.modelePremier, 'proprietaire'); }
  return cles;
}
/** « Envoi auto » ou « Envoi manuel » pour un modèle. PUR. */
export const envoiDuModele = (c: CleSuiviReglable, cle: string, e: EtatEnvoiAuto): 'Envoi auto' | 'Envoi manuel' => (modelesEnvoiAuto(c, e).has(cle) ? 'Envoi auto' : 'Envoi manuel');

export type Badge = 'Premier mail' | 'Relance' | 'Envoi auto' | 'Envoi manuel';
/**
 * Les badges d'un modèle de la carte « Modèles de mail du suivi » : « Premier mail » et « Relance » (un réglage du suivi l'utilise), puis « Envoi auto » ou
 * « Envoi manuel » (selon les interrupteurs). Le serveur (l'état enregistré) et l'écran (l'état affiché, à chaque geste) appellent cette même fonction. PUR.
 */
export function badgesDuModele(c: CleSuiviReglable, cle: string, e: EtatEnvoiAuto): Badge[] {
  const meme = (base: string): boolean => cleModeleReglage(c, base, 'locataire') === cle || cleModeleReglage(c, base, 'proprietaire') === cle;
  return [...(meme(e.modelePremier) ? ['Premier mail' as const] : []),
    ...(e.chaines.some((ch) => ch.etapes.slice(1).some((x) => meme(x.modele) || (x.modeleProprietaire !== undefined && meme(x.modeleProprietaire)))) ? ['Relance' as const] : []),
    envoiDuModele(c, cle, e)];
}
