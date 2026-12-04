import { modelePour, type ChaineRelance } from './chainesRelances';
import { cleModeleReglage, type CleSuiviReglable } from './reglagesSuivis';

/**
 * ══ 🔴🔴 LE MODE D'AUTOMATISATION D'UN SUIVI ET L'« ENVOI AUTO » DE SES MODÈLES (Arno, 04/12/2026). PUR — LA SEULE SOURCE. ═══════════════════════════════════
 * Deux interrupteurs : ① « Envoi automatique du premier mail », ② « Relances automatiques ». D'eux seuls :
 *   · le MODE — 🔴🔴 TROIS SEULEMENT (Arno, 04/12/2026 : « Semi-auto — relances auto » supprimé, « il ne sert à rien ») : « Manuel » (aucun), « Semi-auto —
 *     premier mail auto » (① seul), « Automatique » (① et ②) ; un suivi « Inactif » n'envoie rien : « Manuel — suivi inactif » ;
 *   · 🔴🔴 LA COMBINAISON INTERDITE : ② activé avec ① désactivé ne peut plus exister — l'écran grise ②, le serveur la refuse, désactiver ① désactive ②, et le
 *     moteur ne lance aucune relance sans ① (`relancesAutomatiques`) ; les mêmes règles ici pour les trois ;
 *   · les modèles qui partent TOUT SEULS (« Envoi auto ») : le modèle du premier mail si ① est activé ; chaque modèle d'une étape de relance (après le premier
 *     mail, les deux versions d'une suite commune) si ② est activé — les autres : « Envoi manuel ».
 * Le moteur des relances lit les mêmes fonctions (`relancesAutomatiques`, `modelePour`) : l'écran ne peut pas dire autre chose que ce qui part.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` (l'écran le lit).
 */
export interface EtatAutomatisation { /** ① */ premier: boolean; /** ② */ relances: boolean }
export type ModeAutomatisation = 'manuel' | 'semi_premier' | 'automatique';

/** La phrase sous ② grisé, et le refus du serveur. */
export const ACTIVEZ_D_ABORD_PREMIER = 'Activez d’abord l’envoi automatique du premier mail.';
/** L'avertissement avant de désactiver ① quand ② est activé. */
export const RELANCES_AUSSI_DESACTIVEES = 'Les relances automatiques seront aussi désactivées.';
/** Le motif de la conversion des états existants (migration 548). */
export const MOTIF_SEMI_RELANCES_SUPPRIME = 'mode Semi-auto — relances auto supprimé';

/** ② peut-il être activé ? Seulement si ① l'est. PUR. */
export const relancesActivables = (premier: boolean): boolean => premier === true;
/** Le refus d'une combinaison : ② activé sans ① ; `null` : permise. PUR. */
export const refusCombinaison = (e: EtatAutomatisation): string | null => (e.relances && !e.premier ? ACTIVEZ_D_ABORD_PREMIER : null);
/** ② : les relances automatiques partent-elles ? Il faut ② ET ① (le moteur des relances le lit). PUR. */
export const relancesAutomatiques = (r: { relancesActives: boolean }, premier: boolean): boolean => r.relancesActives === true && relancesActivables(premier);

/** Le mode, d'après les deux interrupteurs (② sans ① ne part pas : « Manuel »). PUR. */
export function modeAutomatisation(e: EtatAutomatisation): ModeAutomatisation {
  if (e.premier && e.relances) return 'automatique';
  if (e.premier) return 'semi_premier';
  return 'manuel';
}

export interface CartoucheMode {
  /** la couleur du cartouche (« inactif » : le suivi est coupé) */ teinte: 'manuel' | 'semi' | 'automatique' | 'inactif';
  mode: ModeAutomatisation; libelle: string; precision: string | null;
  /** le texte du cartouche : « Semi-auto — premier mail auto », « Manuel — suivi inactif » */ texte: string;
  infobulle: string;
}
const etatMot = (v: boolean): string => (v ? 'activé' : 'désactivé');
/** Le cartouche du mode : le texte, sa couleur, l'info-bulle qui l'explique. Un suivi inactif : « Manuel — suivi inactif ». PUR. */
/** Le nom et l'explication de chaque mode (la seule source : le cartouche, le bouton, la fenêtre de réactivation). */
export const EXPLICATIONS_MODES: Readonly<Record<ModeAutomatisation, { libelle: string; precision: string | null; explication: string; aLaReactivation: string }>> = {
  manuel: { libelle: 'Manuel', precision: null, explication: 'Aucun mail ne part tout seul : le premier mail et les relances s’envoient à la main.',
    aLaReactivation: 'Aucun mail ne partira tout seul : le premier mail et les relances s’enverront à la main.' },
  semi_premier: { libelle: 'Semi-auto', precision: 'premier mail auto', explication: 'Le premier mail part automatiquement ; les relances s’envoient à la main.',
    aLaReactivation: 'Le premier mail partira automatiquement ; les relances s’enverront à la main.' },
  automatique: { libelle: 'Automatique', precision: null, explication: 'Le premier mail et les relances partent automatiquement.',
    aLaReactivation: 'Le premier mail et les relances partiront automatiquement.' },
};
/**
 * 🔴🔴 (Arno, 04/12/2026) LA FENÊTRE DE RÉACTIVATION d'un suivi rappelle le mode qui va s'appliquer : « Mode réglé : « Semi-auto — premier mail auto ». Le
 * premier mail partira automatiquement ; … ». PUR.
 */
export function rappelModeALaReactivation(e: EtatAutomatisation): string {
  const m = modeAutomatisation(e);
  const t = EXPLICATIONS_MODES[m];
  return `Mode réglé : « ${t.precision === null ? t.libelle : `${t.libelle} — ${t.precision}`} ». ${t.aLaReactivation}`;
}
export function cartoucheMode(e: EtatAutomatisation, suiviActif = true): CartoucheMode {
  const mode = modeAutomatisation(e);
  const interrupteurs = `Envoi automatique du premier mail : ${etatMot(e.premier)} ; relances automatiques : ${etatMot(e.relances)}.`;
  const t = EXPLICATIONS_MODES[mode];
  const reel = t.precision === null ? t.libelle : `${t.libelle} — ${t.precision}`;
  if (!suiviActif) {
    // 🔴🔴 (Arno, 04/12/2026) le mode RÉELLEMENT réglé, avec la pause en plus — on ne réactive jamais un suivi en croyant être en « Manuel »
    return { teinte: 'inactif', mode, libelle: t.libelle, precision: t.precision, texte: mode === 'manuel' ? 'Manuel (suivi inactif)' : `${reel} (en pause : suivi inactif)`,
      infobulle: `Suivi inactif : aucun mail ne part automatiquement pour l’instant. Mode réglé : « ${reel} »${mode === 'manuel' ? '' : `, en pause`} (${interrupteurs.slice(0, -1)}). À la réactivation : ${t.aLaReactivation.charAt(0).toLowerCase()}${t.aLaReactivation.slice(1)} Les envois à la main restent possibles.` };
  }
  return { teinte: mode === 'automatique' ? 'automatique' : mode === 'manuel' ? 'manuel' : 'semi', mode, libelle: t.libelle, precision: t.precision,
    texte: t.precision === null ? t.libelle : `${t.libelle} — ${t.precision}`, infobulle: `${t.libelle} : ${t.explication.charAt(0).toLowerCase()}${t.explication.slice(1)} ${interrupteurs}` };
}

// ── LE CHOIX DU MODE DEPUIS L'ÉCRAN DU SUIVI (Arno, 04/12/2026) ─────────────────────────────────────────────────────────────────────────────────────────
export const MODES_AUTOMATISATION: readonly ModeAutomatisation[] = ['manuel', 'semi_premier', 'automatique'];
/** Les deux interrupteurs qu'un mode pose (① premier mail, ② relances). PUR. */
export const interrupteursDuMode = (m: ModeAutomatisation): EtatAutomatisation => ({ premier: m === 'semi_premier' || m === 'automatique', relances: m === 'automatique' });
/** Le nom d'un mode (« Semi-auto — premier mail auto »). PUR. */
export const libelleMode = (m: ModeAutomatisation): string => cartoucheMode(interrupteursDuMode(m)).texte;
/** La fenêtre qui explique un mode en clair : ce qui part tout seul, ce qui reste à la main, l'arrêt au justificatif, le suivi inactif, les interrupteurs posés. PUR. */
export function explicationMode(m: ModeAutomatisation, suiviActif: boolean): string[] {
  const i = interrupteursDuMode(m);
  const corps: Record<ModeAutomatisation, string[]> = {
    manuel: ['Rien ne part tout seul.', 'Le premier mail et les relances restent à la main : vous les envoyez depuis l’écran du suivi.'],
    semi_premier: ['Le premier mail part tout seul, au délai et dans le créneau réglés dans Paramètres Location › Suivis.', 'Les relances restent à la main.'],
    automatique: ['Le premier mail et les relances partent tout seuls, selon les réglages de Paramètres Location › Suivis.', 'Rien ne reste à faire à la main, sauf ce que vous choisissez d’envoyer vous-même.'],
  };
  return [...corps[m],
    ...(m === 'manuel' ? [] : ['Tout s’arrête dès que le justificatif est enregistré.']),
    ...(suiviActif ? [] : ['Ce suivi est « Inactif » : rien ne part, quel que soit le mode, tant qu’il n’est pas réactivé.']),
    `Valider règle les deux interrupteurs : « Envoi automatique du premier mail » ${etatMot(i.premier)}, « Relances automatiques » ${etatMot(i.relances)}.`];
}

export interface EtatEnvoiAuto extends EtatAutomatisation {
  modelePremier: string; chaines: readonly ChaineRelance[];
  /** 🔴🔴 (décision d'Arno, 04/12/2026) suivi « Inactif » : rien ne part — tous les modèles « Envoi manuel » ; absent : actif */ suiviActif?: boolean;
}
/** Les clés de modèle qui partent automatiquement selon cet état (① : le premier mail ; ② : les étapes de relance, les deux versions). PUR. */
export function modelesEnvoiAuto(c: CleSuiviReglable, e: EtatEnvoiAuto): Set<string> {
  const cles = new Set<string>();
  if (e.suiviActif === false) return cles;
  const poser = (base: string, pour: 'locataire' | 'proprietaire'): void => { if (base !== '') cles.add(cleModeleReglage(c, base, pour)); };
  for (const ch of e.chaines) {
    const pours: ('locataire' | 'proprietaire')[] = ch.pour === 'commun' ? ['locataire', 'proprietaire'] : [ch.pour];
    if (e.premier) for (const p of pours) poser(e.modelePremier, p);
    if (relancesAutomatiques({ relancesActives: e.relances }, e.premier)) for (const et of ch.etapes.slice(1)) for (const p of pours) poser(modelePour(et, p), p);
  }
  if (e.premier && e.chaines.length === 0) { poser(e.modelePremier, 'locataire'); poser(e.modelePremier, 'proprietaire'); }
  return cles;
}
/** « Envoi auto » ou « Envoi manuel » pour un modèle. PUR. */
export const envoiDuModele = (c: CleSuiviReglable, cle: string, e: EtatEnvoiAuto): 'Envoi auto' | 'Envoi manuel' => (modelesEnvoiAuto(c, e).has(cle) ? 'Envoi auto' : 'Envoi manuel');

export type Badge = 'Premier mail' | 'Relance' | 'Envoi auto' | 'Envoi manuel';
/** Les clés réelles des modèles des étapes de relance (après le premier mail) : la version de chaque destinataire. PUR. */
export function clesDesRelances(c: CleSuiviReglable, chaines: readonly ChaineRelance[]): Set<string> {
  const cles = new Set<string>();
  for (const ch of chaines) {
    const pours: ('locataire' | 'proprietaire')[] = ch.pour === 'commun' ? ['locataire', 'proprietaire'] : [ch.pour];
    for (const et of ch.etapes.slice(1)) for (const p of pours) cles.add(cleModeleReglage(c, modelePour(et, p), p));
  }
  return cles;
}
/**
 * Les badges d'un modèle de la carte « Modèles de mail du suivi » : « Premier mail » et « Relance » (un réglage du suivi l'utilise), puis « Envoi auto » ou
 * « Envoi manuel » (selon les interrupteurs). Le serveur (l'état enregistré) et l'écran (l'état affiché, à chaque geste) appellent cette même fonction. PUR.
 */
export function badgesDuModele(c: CleSuiviReglable, cle: string, e: EtatEnvoiAuto): Badge[] {
  const meme = (base: string): boolean => cleModeleReglage(c, base, 'locataire') === cle || cleModeleReglage(c, base, 'proprietaire') === cle;
  return [...(meme(e.modelePremier) ? ['Premier mail' as const] : []),
    // 🔴🔴 (04/12/2026) « Relance » : une étape de relance l'utilise — version par version (la version locataire ne badge pas son homologue propriétaire)
    ...(clesDesRelances(c, e.chaines).has(cle) ? ['Relance' as const] : []),
    envoiDuModele(c, cle, e)];
}
