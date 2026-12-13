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
 */

export type GesteTiers = 'ajout' | 'modification';

/** Une action d'un collègue sur un élément de la frise : ajout ou modification, par qui (« Prénom NOM »), quand (ISO). */
export interface ActionTiers { geste: GesteTiers; par: string; le: string }

/** Ce que la frise reçoit, pour le créateur seulement : la mise en service et, par élément (id), les actions des collègues. */
export interface NouveautesFrise { depuis: string; actions: Record<string, ActionTiers[]> }

/** Le résumé d'une ligne d'événement (non vues seulement) : combien de commentaires et d'étapes, par qui, ajoutés ou modifiés. */
export interface ResumeNouveautes { commentaires: number; etapes: number; auteurs: string[]; gestes: GesteTiers[] }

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

/** Le nombre d'éléments en rouge dans un mode (le compte du bouton). */
export function nombreDElementsTiers(n: NouveautesFrise, mode: ModeNouveautes, seuil: string): number {
  return Object.values(n.actions).filter((a) => actionAMontrer(a, mode, seuil) !== null).length;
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

/** Le libellé de chaque mode du bouton (« Non vues (2) », « Toutes les modifications tiers (5) », « Désactivé »). */
export function libelleMode(mode: ModeNouveautes, nombre: number): string {
  return mode === 'non_vues' ? `Non vues (${nombre})` : mode === 'toutes' ? `Toutes les modifications tiers (${nombre})` : 'Désactivé';
}
