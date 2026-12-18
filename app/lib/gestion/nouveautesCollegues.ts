/**
 * ══ 🔴🔴 LES ÉVÉNEMENTS GÉRÉS À PLUSIEURS — CE QUE LES COLLÈGUES ONT AJOUTÉ OU MODIFIÉ (Arno, 13/12/2026). PUR. ═════════════════════════
 *
 * « Lorsqu'un événement ouvert par un collègue est enrichi d'un commentaire ou d'un carré d'étape par un autre collègue, la ligne d'événement
 * est cerclée de rouge et un message à l'intérieur, en rouge, indique qu'un ou plusieurs commentaires ont été ajoutés par d'autres collègues,
 * idem pour les carrés d'étape. Lorsqu'il rentre dans le détail de l'événement, il atterrit sur la frise déployée, et les points d'information
 * ajoutés apparaissent en rouge, l'invitant à les survoler ; pareil pour les carrés d'étape. »
 *
 * RÈGLES (décidées par Arno) :
 *   · « modification tiers » = une note (point d'information) ou un carré d'étape AJOUTÉ ou MODIFIÉ par un collaborateur différent du créateur
 *     de l'événement (« ouvert par ») ; les ajouts automatiques (Monga, reprises) et ceux du créateur ne comptent pas ;
 *   · seul le créateur voit ces signalements ;
 *   · « non vue » = faite APRÈS la dernière ouverture de la fiche de l'événement par le créateur ; pendant la visite en cours, la date de la
 *     visite PRÉCÉDENTE (les nouveautés restent rouges tant qu'il est sur la page) ; jamais avant la mise en service (rien n'est deviné).
 * Trois modes, pour la consultation en cours seulement : « Non vues » (par défaut), « Toutes les modifications tiers », « Désactivé ».
 * Les dates arrivent du serveur en ISO (UTC) ; l'affichage est en heure de Paris.
 *
 * 🔴🔴 « VU », ÉLÉMENT PAR ÉLÉMENT (Arno, 17/12/2026, migration 576) : « lorsqu'un collègue apporte des informations ou des modifications dans un
 * événement qui n'a pas été créé par lui, alors le créateur de l'événement reçoit une alerte ». Avec la 576, ouvrir la fiche ne vaut plus « vu » :
 *   · « non vue » = une action d'un collègue faite APRÈS ce que le créateur a vu de CET élément — son « Vu » (par élément, par version) — et après
 *     ce que ses visites d'avant la 576 avaient déjà montré (personne ne retrouve d'alerte sur ce qu'il avait vu) ; jamais avant la mise en service ;
 *   · (Arno, 18/12/2026) « quand le créateur modifie lui-même un élément changé par un collègue, cela compte comme « Vu » pour cet élément » : sa
 *     modification (déjà notée : qui, quand) le dit vu jusqu'à son instant ; rien de plus n'est écrit ;
 *   · un élément vu, de nouveau ajouté / modifié par un collègue, redevient non vu ; « Vu » se dit élément par élément (pas de « tout marquer vu ») ;
 *   · la liste (le créateur seul) : la carte en alerte est cerclée de rouge, remontée EN TÊTE — le plus récemment modifié d'abord, quel que soit le
 *     tri — et porte en bas « Événement modifié par un collaborateur » ; le dernier « Vu » l'éteint, elle reprend sa place.
 * Sans la 576, tout est comme avant (le « vu » par la visite), sans remontée ni message.
 */

export type GesteTiers = 'ajout' | 'modification';

/**
 * Une action d'un collègue sur un élément de la frise : ajout ou modification, par qui (« Prénom NOM »), quand (ISO) ; et (576) sa VERSION —
 * « ajout », ou « m<n° de la modification> » — celle que « Vu » enregistre.
 */
export interface ActionTiers { geste: GesteTiers; par: string; le: string; version?: string }

/**
 * 🔴🔴 (576) le « vu » par élément : `seuil` — ce qui était déjà vu pour tout l'événement (la mise en service, les visites d'avant la 576) ;
 * `vus` — par élément (id), l'instant jusqu'où le créateur l'a vu : la dernière version qu'il a dite « Vu », ou (Arno, 18/12/2026) sa propre
 * modification de l'élément — la plus récente des deux.
 */
export interface VusParElement { seuil: string; vus: Record<string, string> }

/** Ce que la frise reçoit, pour le créateur seulement : la mise en service et, par élément (id), les actions des collègues ; (576) le « vu » par élément. */
export interface NouveautesFrise { depuis: string; actions: Record<string, ActionTiers[]>; parVu?: VusParElement }

/**
 * Le résumé d'une ligne d'événement (non vues seulement) : combien de commentaires et d'étapes, par qui, ajoutés ou modifiés ; (576) l'instant de
 * la plus récente action non vue (`derniere` : l'ordre de la remontée en tête) et `parVu` — la règle du « Vu » est en service.
 */
export interface ResumeNouveautes { commentaires: number; etapes: number; auteurs: string[]; gestes: GesteTiers[]; derniere?: string; parVu?: boolean }

/** Ce que la visite (ouverture de la fiche) rend : la visite précédente, si l'on est le créateur, la mise en service. */
export interface VisiteEvenement { precedente: string | null; estCreateur: boolean; depuis: string }

export type ModeNouveautes = 'non_vues' | 'toutes' | 'desactive';
export const MODE_PAR_DEFAUT: ModeNouveautes = 'non_vues';
export const MODES_NOUVEAUTES: readonly ModeNouveautes[] = ['non_vues', 'toutes', 'desactive'];

const instant = (iso: string): number => { const t = Date.parse(iso); return Number.isNaN(t) ? 0 : t; };

/** Le seuil du « non vu » pendant la visite : la visite PRÉCÉDENTE, jamais avant la mise en service. */
export function seuilNonVu(precedente: string | null, depuis: string): string {
  return precedente !== null && instant(precedente) > instant(depuis) ? precedente : depuis;
}

/** L'action à montrer pour un élément : la plus récente des actions des collègues (« toutes »), ou des seules non vues ; aucune en « désactivé ». */
export function actionAMontrer(actions: readonly ActionTiers[] | undefined, mode: ModeNouveautes, seuil: string): ActionTiers | null {
  if (mode === 'desactive' || actions === undefined || actions.length === 0) return null;
  const s = instant(seuil);
  const retenues = mode === 'toutes' ? actions : actions.filter((a) => instant(a.le) > s);
  return retenues.reduce<ActionTiers | null>((m, a) => (m === null || instant(a.le) >= instant(m.le) ? a : m), null);
}

/** Le nombre d'éléments en rouge dans un mode (le compte du bouton) ; le seuil est commun, ou (576) propre à chaque élément (son id). */
export function nombreDElementsTiers(n: NouveautesFrise, mode: ModeNouveautes, seuil: string | ((id: string) => string)): number {
  return Object.entries(n.actions).filter(([id, a]) => actionAMontrer(a, mode, typeof seuil === 'string' ? seuil : seuil(id)) !== null).length;
}

/** Le plus tardif de deux instants ISO (un absent ne compte pas). */
export function plusTard(a: string | null | undefined, b: string | null | undefined): string | null {
  if (typeof a !== 'string') return typeof b === 'string' ? b : null;
  return typeof b === 'string' && instant(b) > instant(a) ? b : a;
}

/**
 * 🔴🔴 (576) LE SEUIL DU « NON VU » D'UN ÉLÉMENT : ce qui était déjà vu pour tout l'événement, sinon la dernière version de CET élément que le
 * créateur a dite « Vu » — au serveur (`vus`) ou dans la page, depuis le chargement (`vusDeLaPage`).
 */
export function seuilDeLElement(v: VusParElement, id: string, vusDeLaPage: Readonly<Record<string, string>> = {}): string {
  return plusTard(plusTard(v.seuil, v.vus[id]), vusDeLaPage[id]) ?? v.seuil;
}

/** L'instant de la plus récente action d'un collègue de la frise — tout est vu jusque-là quand il ne reste aucune « non vue ». */
export function derniereActionTiers(n: NouveautesFrise): string | null {
  return Object.values(n.actions).flat().reduce<string | null>((m, a) => plusTard(m, a.le), null);
}

/**
 * 🔴🔴 (576) LA LIGNE DE LA LISTE EST-ELLE EN ALERTE ? Le créateur seul reçoit un résumé ; il est en alerte s'il signale quelque chose, sous la
 * règle du « Vu » (`parVu`), et que la page n'a pas tout vu depuis (`vuJusqua` : le dernier « Vu » de la fiche, l'instant jusqu'où tout est vu).
 * Une relecture qui apporte une action plus récente que `vuJusqua` rallume l'alerte. Sans la 576 : jamais (la règle d'avant, la visite, s'applique).
 */
export function enAlerte(r: ResumeNouveautes | null | undefined, vuJusqua?: string | null): r is ResumeNouveautes & { derniere: string; parVu: true } {
  if (!resumeASignaler(r) || r.parVu !== true || typeof r.derniere !== 'string') return false;
  return typeof vuJusqua !== 'string' || instant(r.derniere) > instant(vuJusqua);
}

/** 🔴🔴 (Arno, 17/12/2026) le message rouge en bas de la carte en alerte, mot pour mot. */
export const MESSAGE_ALERTE_COLLABORATEUR = 'Événement modifié par un collaborateur';

/**
 * 🔴🔴 (Arno, 17/12/2026) « remonté en tête de liste (plusieurs en alerte : le plus récemment modifié d'abord, avant tous les autres, quel que soit
 * le tri choisi) ». PUR : les événements en alerte (`alerteDe` rend l'instant de leur dernière action non vue, `null` sinon) passent devant, du
 * plus récent au plus ancien ; les autres suivent dans l'ordre reçu (celui du tri). Une copie de même longueur : rien n'est retiré ni doublé.
 */
export function remonterLesAlertes<T>(evenements: readonly T[], alerteDe: (e: T) => string | null): T[] {
  const alertes = evenements.map((e, i) => ({ e, i, d: alerteDe(e) })).filter((x): x is { e: T; i: number; d: string } => x.d !== null)
    .sort((a, b) => instant(b.d) - instant(a.d) || a.i - b.i);
  if (alertes.length === 0) return [...evenements];
  const devant = new Set(alertes.map((x) => x.i));
  return [...alertes.map((x) => x.e), ...evenements.filter((_, i) => !devant.has(i))];
}

const JOUR_HEURE = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** « 13/12 à 14h05 », en heure de Paris. */
export function jourEtHeure(iso: string): string {
  const p = Object.fromEntries(JOUR_HEURE.formatToParts(new Date(instant(iso))).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month} à ${p.hour}h${p.minute}`;
}

/** L'en-tête de la fenêtre d'un point : « Ajouté par Prénom NOM le JJ/MM à HHhMM » (« Modifié par … »). */
export function enteteActionTiers(a: ActionTiers): string {
  return `${a.geste === 'ajout' ? 'Ajouté' : 'Modifié'} par ${a.par} le ${jourEtHeure(a.le)}`;
}

/** La mention discrète sous un carré : « ajouté par Prénom NOM » (« modifié par … »). */
export function mentionActionTiers(a: ActionTiers): string {
  return `${a.geste === 'ajout' ? 'ajouté' : 'modifié'} par ${a.par}`;
}

/** Y a-t-il quelque chose à signaler sur la ligne ? */
export function resumeASignaler(r: ResumeNouveautes | null | undefined): r is ResumeNouveautes {
  return r !== null && r !== undefined && r.commentaires + r.etapes > 0;
}

/**
 * La phrase rouge de la ligne : « 2 commentaires et 1 étape ajoutés par Alexandra DA SILVA » ; plusieurs auteurs : « … par 2 collègues »
 * (les noms au survol). Accordée : « 1 étape ajoutée », « 2 étapes modifiées », « 1 commentaire et 1 étape ajoutés ou modifiés ».
 */
export function phraseNouveautes(r: ResumeNouveautes): string {
  const parts = [
    r.commentaires > 0 ? `${r.commentaires} commentaire${r.commentaires > 1 ? 's' : ''}` : null,
    r.etapes > 0 ? `${r.etapes} étape${r.etapes > 1 ? 's' : ''}` : null,
  ].filter((x): x is string => x !== null);
  const accord = `${r.commentaires === 0 ? 'e' : ''}${r.commentaires + r.etapes > 1 ? 's' : ''}`;
  const ajout = r.gestes.includes('ajout');
  const modif = r.gestes.includes('modification');
  const verbe = ajout && modif ? `ajouté${accord} ou modifié${accord}` : modif ? `modifié${accord}` : `ajouté${accord}`;
  const auteurs = [...new Set(r.auteurs)];
  const par = auteurs.length === 1 ? auteurs[0] : `${auteurs.length} collègues`;
  return `${parts.join(' et ')} ${verbe} par ${par}`;
}

/** Les noms, pour le survol de « … par 2 collègues ». */
export function nomsDesAuteurs(r: ResumeNouveautes): string {
  return [...new Set(r.auteurs)].join(', ');
}

/** 🔴🔴 (576) le bouton « Vu » d'un élément : son mot, et ce qu'il dit au lecteur d'écran (quelle version il marque vue). */
export const MOT_VU = 'Vu';
export function descriptionVu(a: ActionTiers): string {
  return `Marquer comme vu : ${enteteActionTiers(a).replace(/^./, (c) => c.toLowerCase())}`;
}

/** Le libellé de chaque mode du bouton (« Non vues (2) », « Toutes les modifications tiers (5) », « Désactivé »). */
export function libelleMode(mode: ModeNouveautes, nombre: number): string {
  return mode === 'non_vues' ? `Non vues (${nombre})` : mode === 'toutes' ? `Toutes les modifications tiers (${nombre})` : 'Désactivé';
}
