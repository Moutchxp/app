/**
 * CLI `location:bail-542:rattacher` — LE SEUL RATTACHEMENT DU BAIL 542 À LA LIGNE DU SUIVI 847 (28 Avenue Marceau, Courbevoie, JEULIN / PIEULHET) —
 * décision d'Arno du 02/12/2026, 15h10 et 15h19 : « le bail 542 […] est DÉJÀ compté dans le Suivi d'octobre 2026 par la ligne importée n° 847 « historique »
 * (JEULIN / PIEULHET, 425,66 € HT). »
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * Pose UNIQUEMENT le lien : la ligne 847 reçoit `bail_id = 542`. Aucune ligne créée, aucun montant ni aucune date modifiés ; journalisé. Refusé si la ligne a
 * changé (date, total HT, libellés, bien), si elle est rattachée à un autre bail, ou si le bail a déjà sa ligne : rien n'est écrit.
 *
 * 🔒 `--essai` : montre l'AVANT et l'APRÈS, et la liste des AUTRES baux concernés (une ligne du Suivi semble leur correspondre), sans rien écrire ; refuse de
 * lire si la base ne confirme pas la lecture seule (le lanceur pose PGOPTIONS default_transaction_read_only=on). `--appliquer` : écrit le seul lien du bail
 * 542, dans une transaction, puis relit — il ne touche à AUCUN autre bail.
 *
 * USAGE (sur le serveur, après la mise en production de ce script) :
 *   npm run location:bail-542:rattacher -- --essai
 *   npm run location:bail-542:rattacher -- --appliquer
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
import '../lib/chargerEnv';
import { query, closePool } from '../lib/db/client';
import { jugerCas542 } from '../lib/location/suivi/rattachementBail542';
import { appliquerCas542, autresBauxConcernes, lireCas542 } from '../lib/location/suivi/rattachementBail542Repo';

const P = '[location:bail-542:rattacher]';
const AUTEUR = { id: null, libelle: 'script location:bail-542:rattacher (décision d’Arno du 02/12/2026)' };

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
    const v = jugerCas542(await lireCas542());
    lignes('AVANT', v.avant);
    if (v.etat === 'refus') lignes('REFUS — le rattachement ne s’appliquerait pas', v.motifs.map((m) => `❌ ${m}`));
    else if (v.etat === 'deja') console.log(`\n${P} DÉJÀ RATTACHÉ — rien à faire`);
    else lignes('APRÈS (ce que le rattachement ferait)', v.apres);
    const autres = await autresBauxConcernes();
    lignes(`AUTRES BAUX CONCERNÉS (essai seulement, rien n’est écrit) : ${autres.length}`, autres.length === 0 ? ['aucun'] : autres);
    if (v.etat === 'refus') { process.exitCode = 1; return; }
    console.log(`\n${P} ESSAI TERMINÉ — rien n’a été écrit`);
    return;
  }
  const r = await appliquerCas542(AUTEUR);
  lignes('AVANT', r.verdict.avant);
  if (r.verdict.etat === 'refus') { lignes('REFUS — rien n’a été écrit', r.verdict.motifs.map((m) => `❌ ${m}`)); process.exitCode = 1; return; }
  if (r.verdict.etat === 'deja') { console.log(`\n${P} DÉJÀ RATTACHÉ — rien à faire`); console.log(`\n${P} RATTACHEMENT TERMINÉ`); return; }
  lignes('APPLIQUÉ', r.verdict.apres);
  lignes('APRÈS (relu dans la base)', r.apres ?? []);
  console.log(`\n${P} RATTACHEMENT TERMINÉ`);
}

if (process.argv[1]?.endsWith('rattacher-bail-542.ts')) {
  principal().catch((e) => { console.error(`${P} ❌`, e); process.exitCode = 1; }).finally(() => closePool());
}
