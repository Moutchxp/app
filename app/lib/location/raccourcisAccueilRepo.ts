import 'server-only';
import type { RaccourcisAccueil } from './raccourcisAccueil';
import { lireModulesSuivis } from '../suivis/modulesSuivisRepo';
import { pastillesVingt } from './vingtPourcentRepo';
import { pastilleEntretiens } from './suiviEntretienRepo';
import { pastilleSuiviAnnuel } from '../suivis/suiviAnnuelRepo';
import { configDuSuivi, CONFIG_ENTRETIENS } from '../suivis/configSuivis';
import { pastilleComplements } from './complement/suiviRepo';

/** 🔴 (Arno, 05/12/2026, audit de la lenteur) les raccourcis de l'accueil Location, lus EN PARALLÈLE pour le premier rendu ; un échec : `null` (le raccourci relit). */
export async function lireRaccourcisAccueil(): Promise<RaccourcisAccueil> {
  const sur = <T,>(p: Promise<T>): Promise<T | null> => p.catch((e: unknown) => { console.error('[location] raccourci de l’accueil', (e as Error)?.message); return null; });
  const annuels = ['assurance_locataire', 'assurance_pno', 'taxe_fonciere'] as const;
  const [modules, vingt, entretiens, complements, ...lus] = await Promise.all([sur(lireModulesSuivis(false)), sur(pastillesVingt()), sur(pastilleEntretiens()),
    sur(pastilleComplements()), ...annuels.map((c) => sur(pastilleSuiviAnnuel(c)))]);
  const suivis: RaccourcisAccueil['suivis'] = { [CONFIG_ENTRETIENS.parametrePastille]: entretiens };
  annuels.forEach((c, i) => { const cfg = configDuSuivi(c); if (cfg !== undefined && cfg !== null) suivis[cfg.parametrePastille] = lus[i] ?? null; });
  return { modules, vingt, suivis, complements };
}
