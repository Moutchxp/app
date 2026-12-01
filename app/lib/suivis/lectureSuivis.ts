import { lireSuiviAnnuel, pastilleSuiviAnnuel, piecesConversationSuivi } from './suiviAnnuelRepo';
import { CONFIGS_SUIVIS } from './configSuivis';
import type { CleSuiviAnnuel } from './modelesSuivis';
import type { nonLusDesMessages } from '../gestion/lectureGmail';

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
    if (/^[1-9]\d{0,15}$/.test(lot) && /^\d+-p?\d+$/.test(ligne)) return { data: await piecesConversationSuivi(s, Number(lot), ligne) };
  }
  return undefined;
}
