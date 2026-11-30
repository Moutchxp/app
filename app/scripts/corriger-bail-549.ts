/**
 * CLI `location:bail-549:corriger` — LA CORRECTION DU SEUL BAIL 549 (42 Rue Rosenwald, PASGRIMAUD) — décision d'Arno du 30/11/2026 :
 * « OUI, l'agence a loué le bien et facturé les honoraires. Option 1 : la marque « locataire en place » est une erreur de saisie. La règle du
 * 26/10 (migration 430) reste inchangée. »
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * Lève la marque « locataire en place à la prise en gestion » du bail 549 et fait de sa ligne du Suivi n° 861 (« Mandat de gestion seul », 0 €)
 * la ligne « Bail » de la location, datée de l'entrée du bail, avec les honoraires HT de son formulaire (450,37 € + 562,96 €, total calculé) :
 * comptée au reporting. Tout est journalisé ; rien n'est supprimé ; aucun mail ; le mail du mandat de gestion n'est pas touché.
 * Tout état autre que celui relevé le 30/11/2026 à 22h28 est REFUSÉ (rien n'est écrit).
 *
 * 🔒 `--essai` : montre l'AVANT et l'APRÈS, sans rien écrire ; refuse de lire si la base ne confirme pas la lecture seule (le lanceur pose
 * PGOPTIONS default_transaction_read_only=on). `--appliquer` : écrit, dans une seule transaction, puis relit.
 *
 * USAGE (sur le serveur, après la mise en production de ce script) :
 *   npm run location:bail-549:corriger -- --essai
 *   npm run location:bail-549:corriger -- --appliquer
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
import '../lib/chargerEnv';
import { query, closePool } from '../lib/db/client';
import { jugerCas549 } from '../lib/location/suivi/correctionBail549';
import { appliquerCas549, lireCas549 } from '../lib/location/suivi/correctionBail549Repo';

const P = '[location:bail-549:corriger]';
const AUTEUR = { id: null, libelle: 'script location:bail-549:corriger (décision d’Arno du 30/11/2026)' };

export function lireMode(argv: readonly string[]): 'essai' | 'appliquer' | { refus: string } {
  const essai = argv.includes('--essai'); const appliquer = argv.includes('--appliquer');
  const inconnue = argv.find((a) => a !== '--essai' && a !== '--appliquer');
  if (inconnue !== undefined) return { refus: `option inconnue : ${inconnue} (--essai ou --appliquer)` };
  if (essai === appliquer) return { refus: 'préciser --essai (montre l’avant et l’après, n’écrit rien) OU --appliquer (écrit)' };
  return essai ? 'essai' : 'appliquer';
}

const lignes = (titre: string, l: readonly string[]): void => { console.log(`\n${P} ── ${titre}`); for (const x of l) console.log(`${P}   ${x}`); };

async function principal(): Promise<void> {
  const mode = lireMode(process.argv.slice(2));
  if (typeof mode !== 'string') { console.error(`${P} ❌ ${mode.refus}`); process.exitCode = 2; return; }
  const { rows } = await query<{ base: string; lecture_seule: string }>(
    `SELECT current_database() AS base, current_setting('default_transaction_read_only') AS lecture_seule`);
  console.log(`${P} base ${rows[0].base} — mode ${mode === 'essai' ? 'ESSAI (rien n’est écrit)' : 'APPLIQUER'}`);
  if (mode === 'essai' && rows[0].lecture_seule !== 'on') {
    console.error(`${P} ❌ ESSAI REFUSÉ : la base ne confirme pas la lecture seule (default_transaction_read_only = ${rows[0].lecture_seule}). Lancer avec PGOPTIONS="-c default_transaction_read_only=on".`);
    process.exitCode = 2; return;
  }
  console.log(`${P} lecture seule confirmée par la base : ${rows[0].lecture_seule}`);
  if (mode === 'essai') {
    const v = jugerCas549(await lireCas549());
    lignes('AVANT', v.avant);
    if (v.etat === 'refus') { lignes('REFUS — la correction ne s’appliquerait pas', v.motifs.map((m) => `❌ ${m}`)); process.exitCode = 1; return; }
    if (v.etat === 'deja') { console.log(`\n${P} DÉJÀ CORRIGÉ — rien à faire`); console.log(`\n${P} ESSAI TERMINÉ — rien n’a été écrit`); return; }
    lignes('APRÈS (ce que la correction ferait)', v.apres);
    console.log(`\n${P} ESSAI TERMINÉ — rien n’a été écrit`);
    return;
  }
  const r = await appliquerCas549(AUTEUR);
  lignes('AVANT', r.verdict.avant);
  if (r.verdict.etat === 'refus') { lignes('REFUS — rien n’a été écrit', r.verdict.motifs.map((m) => `❌ ${m}`)); process.exitCode = 1; return; }
  if (r.verdict.etat === 'deja') { console.log(`\n${P} DÉJÀ CORRIGÉ — rien à faire`); console.log(`\n${P} CORRECTION TERMINÉE`); return; }
  lignes('APPLIQUÉ', r.verdict.apres);
  lignes('APRÈS (relu dans la base)', r.apres ?? []);
  console.log(`\n${P} CORRECTION TERMINÉE`);
}

if (process.argv[1]?.endsWith('corriger-bail-549.ts')) {
  principal().catch((e) => { console.error(`${P} ❌`, e); process.exitCode = 1; }).finally(() => closePool());
}
