import { lireSuiviAnnuel, pastilleSuiviAnnuel, piecesConversationSuivi } from './suiviAnnuelRepo';
import { CONFIGS_SUIVIS } from './configSuivis';
import type { CleSuiviAnnuel } from './modelesSuivis';
import type { nonLusDesMessages } from '../gestion/lectureGmail';
import type { PieceDeConversation } from '../location/suiviEntretienRepo';

/**
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat F5) — CE QUE LA FENÊTRE « JUSTIFICATIF REÇU » LIT D'UNE PIÈCE DE MAIL, ET RIEN D'AUTRE ══════
 * Les deux listes de la fenêtre (les pièces de la conversation de la ligne ; les autres pièces des mails du bien) sortaient des routes telles
 * que la base les rend. L'écran n'affiche que : pour une pièce de la conversation, son nom, la date du mail et l'expéditeur (et son type, pour
 * l'aperçu) ; pour une autre pièce du bien, son nom, la date et l'objet du mail. Ne sortent donc plus : l'OBJET du mail d'une pièce de la
 * conversation, l'identifiant du message, la taille, « disponible », et le type d'une autre pièce. Les routes Location et Gestion servent le
 * même écran : même réduction des deux côtés. Les lectures internes du serveur (`piecesDeLaConversation`…) ne sont pas touchées. PUR.
 */
export const pieceDeConversationVue = (p: PieceDeConversation): Pick<PieceDeConversation, 'pieceId' | 'nom' | 'typeMime' | 'recuLe' | 'de'> =>
  ({ pieceId: p.pieceId, nom: p.nom, typeMime: p.typeMime, recuLe: p.recuLe, de: p.de });
export const pieceProposeeVue = (p: { id: number; nom: string; recuLe: string | null; objet: string | null }): { id: number; nom: string; recuLe: string | null; objet: string | null } =>
  ({ id: p.id, nom: p.nom, recuLe: p.recuLe, objet: p.objet });

/**
 * 🔴🔴 (Arno, 01/12/2026, 21h28) LES LECTURES DES SUIVIS ANNUELS, communes aux deux routes de tuile (Location, Gestion en lecture) : `?<parametreLecture>=1`
 * (l'écran), `?<parametrePastille>=1` (le bouton raccourci), `?piecesConversation=<bien>&ligne=<clé>&suivi=<suivi>` (« Justificatif reçu »). `undefined` :
 * la requête n'est pas pour un suivi annuel (la route continue). LECTURE SEULE.
 */
export const SUIVIS_ANNUELS: readonly CleSuiviAnnuel[] = ['assurance_locataire', 'assurance_pno', 'taxe_fonciere'];
export const estSuiviAnnuel = (v: unknown): v is CleSuiviAnnuel => typeof v === 'string' && (SUIVIS_ANNUELS as readonly string[]).includes(v) && CONFIGS_SUIVIS[v as CleSuiviAnnuel] !== undefined;

export async function lectureSuiviAnnuel(p: (k: string) => string | null, depsNonLus: () => Parameters<typeof nonLusDesMessages>[0]): Promise<{ data: unknown } | undefined> {
  for (const c of SUIVIS_ANNUELS) {
    const cfg = CONFIGS_SUIVIS[c];
    if (cfg === undefined) continue;
    if (p(cfg.parametrePastille) !== null) return { data: await pastilleSuiviAnnuel(c) };
    if (p(cfg.parametreLecture) !== null) return { data: await lireSuiviAnnuel(c, { depsNonLus: depsNonLus() }) };
  }
  // 🔴 Paramètres : les deux interrupteurs du suivi, ce qui partirait, le journal
  const ap = p('apercuSuivi');
  if (estSuiviAnnuel(ap)) return { data: await (await import('./passagesSuivisRepo')).apercuSuivi(ap) };
  const s = p('suivi');
  if (estSuiviAnnuel(s)) {
    const lot = p('piecesConversation') ?? ''; const ligne = p('ligne') ?? '';
    if (/^[1-9]\d{0,15}$/.test(lot) && /^\d+-p?\d+$/.test(ligne)) return { data: (await piecesConversationSuivi(s, Number(lot), ligne)).map(pieceDeConversationVue) };
  }
  return undefined;
}
