/**
 * CLI `gestion:heritage-reponses:rattraper` — LES RÉPONSES ENVOYÉES QUI N'ONT PAS HÉRITÉ DU SUIVI DE FOND DE LEUR CONVERSATION (Arno, 30/11/2026, 12h16).
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 CE QU'ELLE FAIT. La correction 1e1a160a fait hériter, dès l'envoi ou à la relève, chaque réponse envoyée des biens du suivi de fond
 * de son fil ; mais seulement sur les 3 derniers jours. Les réponses d'avant (dont celle du fil 40615, le 30/11 à 12h07) restent
 * « À classer » tant qu'un mail suivant du même fil ne vient pas les projeter. Cette commande leur applique la MÊME règle, une fois :
 * `heriterLesReponsesEnvoyees`, c'est-à-dire la passe de la relève (`heriterLesNouveauxMails` → `projeterLeFil` → `rattacher`, journalisé).
 * Mêmes exclusions : « ce mail uniquement », « Sortir du suivi », « Transférer », documents automatiques, intention du composeur en attente.
 *
 * 🔒 `--essai` (DÉFAUT EXIGÉ) : LISTE ce qu'elle ferait, sans rien écrire. Elle refuse de lire si la base ne confirme pas la lecture seule
 * (le lanceur pose PGOPTIONS default_transaction_read_only=on). `--appliquer` : écrit, puis relit ce qui reste. Ajout seulement : aucun
 * lien n'est retiré, aucun mail ne sort d'un historique (lot INVARIANT-HISTORIQUE-INALTERABLE). Ni Gmail, ni Drive, ni envoi.
 *
 * USAGE (sur le serveur, après la mise en production de la correction) :
 *   npm run gestion:heritage-reponses:rattraper -- --essai [--jours=30] [--plafond=2000]
 *   npm run gestion:heritage-reponses:rattraper -- --appliquer [--jours=30] [--plafond=2000]
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
import '../lib/chargerEnv';
import { query, closePool } from '../lib/db/client';
import { oublierSchema } from '../lib/gestion/schema';
import { depsEssai, heriterLesReponsesEnvoyees, reponsesNonHeritees, type ReponseNonHeritee } from '../lib/gestion/heritageReponsesRepo';
import { ligneIssue, lireOptions, ligneReponse } from './rattraperHeritageReponsesOptions';

const P = '[gestion:heritage-reponses:rattraper]';

function lister(titre: string, r: readonly ReponseNonHeritee[]): void {
  console.log(`\n${P} ── ${titre} : ${r.length} réponse(s), ${new Set(r.map((x) => x.filId)).size} fil(s)`);
  for (const x of r) console.log(`${P} ${ligneReponse(x)}`);
}

async function principal(): Promise<void> {
  const o = lireOptions(process.argv.slice(2));
  if ('refus' in o) { console.error(`${P} ❌ ${o.refus}`); process.exitCode = 2; return; }
  oublierSchema();
  const { rows } = await query<{ base: string; lecture_seule: string }>(
    `SELECT current_database() AS base, current_setting('default_transaction_read_only') AS lecture_seule`);
  console.log(`${P} base ${rows[0].base} — mode ${o.mode === 'essai' ? 'ESSAI (rien n’est écrit)' : 'APPLIQUER'} — fenêtre ${o.jours} jour(s), plafond ${o.plafond}`);
  if (o.mode === 'essai' && rows[0].lecture_seule !== 'on') {
    console.error(`${P} ❌ ESSAI REFUSÉ : la base ne confirme pas la lecture seule (default_transaction_read_only = ${rows[0].lecture_seule}). Lancer avec PGOPTIONS="-c default_transaction_read_only=on".`);
    process.exitCode = 2;
    return;
  }
  console.log(`${P} lecture seule confirmée par la base : ${rows[0].lecture_seule}`);
  const fenetre = `${o.jours} days`;
  const avant = await reponsesNonHeritees({ fenetre, plafond: o.plafond });
  lister(o.mode === 'essai' ? 'CE QUE LE RATTRAPAGE FERAIT' : 'AVANT', avant);
  const biens = avant.reduce((n, r) => n + r.manquants.length, 0);
  // les biens qui manquent aux réponses listées (couples réponse-bien) ; la projection, elle, rejoue les fils ENTIERS : son compte est celui des gestes
  console.log(`${P} biens manquants sur les réponses listées : ${biens}`);
  if (avant.length >= o.plafond) console.log(`${P} ⚠️ plafond atteint : relancer après, ou monter --plafond`);
  if (o.mode === 'essai') {
    // 🔴 (Arno, 01/12/2026, option b) la MÊME passe et la MÊME projection, écritures d'essai (lecture seule) : le compte exact de l'application
    const essai = await heriterLesReponsesEnvoyees({ fenetre, plafond: o.plafond, deps: await depsEssai() });
    console.log(`\n${P} ── CE QUE LE RATTRAPAGE FERA : ${ligneIssue(essai)}`);
    if (essai.enEchec.length > 0) process.exitCode = 1;
    console.log(`\n${P} ESSAI TERMINÉ — rien n’a été écrit`);
    return;
  }

  const issue = await heriterLesReponsesEnvoyees({ fenetre, plafond: o.plafond });
  console.log(`\n${P} ── APPLIQUÉ : ${ligneIssue(issue)}`);
  const apres = await reponsesNonHeritees({ fenetre, plafond: o.plafond });
  lister('APRÈS (ce qui reste)', apres);
  if (issue.enEchec.length > 0) process.exitCode = 1;
  console.log(`\n${P} ${issue.enEchec.length > 0 ? 'RATTRAPAGE INCOMPLET' : 'RATTRAPAGE TERMINÉ'}`);
}

principal().catch((e) => { console.error(`${P} ❌`, e); process.exitCode = 1; }).finally(() => closePool());
