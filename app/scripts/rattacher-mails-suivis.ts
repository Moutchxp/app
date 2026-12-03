/**
 * CLI `suivis:rattacher-mails` — 🔴🔴 RATTRAPAGE (Arno, 03/12/2026) : les mails de suivi sans le bien de leur ligne.
 *
 * CE QU'ELLE FAIT, ET RIEN D'AUTRE : elle liste les mails des Échanges d'une ligne de suivi (20 %, entretiens, assurance locataire, PNO, taxe foncière) qui
 * n'ont pas de lien vers le bien de la ligne, et — avec --appliquer — les y rattache par LA porte existante (`rattacher` : journalisée, réversible, aucun
 * doublon). Rien n'est supprimé, aucun autre champ n'est modifié. Un lien déjà décidé par une personne vers ce bien (retiré, rejeté, sorti du suivi) n'est
 * jamais défait : le mail est laissé tel quel.
 *
 * DEUX MODES :
 *   • DÉFAUT (sans --appliquer) = ESSAI. La base est LUE, la liste est écrite au rapport, RIEN n'est écrit en base ;
 *   • --appliquer = VRAIE PASSE (idempotente : une seconde passe ne trouve plus rien).
 * Rapport : .captures/rattacher-mails-suivis/rapport-<date>.txt (ou --rapport=<fichier|dossier>).
 *
 * 🔴 PRODUCTION : script PRÉPARÉ, à lancer par Arno plus tard (d'abord sans --appliquer, puis avec) ; l'agent ne le lance JAMAIS sur le serveur.
 */
import '../lib/chargerEnv';
import { writeFileSync } from 'node:fs';
import { estPointEntree } from '../lib/scripts/pointEntree';
import { cheminRapport, optionLigne } from '../lib/ops/rapportScript';
import { decompte, type MailSansBien } from '../lib/suivis/rattrapageBiensSuivisRepo';

const ORIGINES: Record<string, string> = { envoye_suivi: 'envoyé depuis le suivi', automatique: 'envoi automatique (premier mail / relance)', recu_reponse: 'reçu en réponse' };

/** Le texte du rapport. PUR. */
export function texteRapport(o: { appliquer: boolean; base: string; trouves: readonly MailSansBien[]; poses: number; refus: readonly { messageId: number; motif: string }[] }): string {
  const l: string[] = [`[suivis:rattacher-mails] ${o.appliquer ? 'VRAIE PASSE' : 'ESSAI (aucune écriture)'} — base « ${o.base} »`, ''];
  l.push(`mails de suivi sans le bien de leur ligne : ${o.trouves.length} (réels : ${o.trouves.filter((x) => !x.essai).length}, essais _TEST : ${o.trouves.filter((x) => x.essai).length})`);
  for (const d of decompte(o.trouves)) l.push(`  · ${d.suivi} — ${ORIGINES[d.origine] ?? d.origine} : ${d.reels} réel(s), ${d.essais} essai(s)`);
  l.push('', 'détail :');
  for (const x of o.trouves) l.push(`  mail ${x.messageId} (${x.sens}, ${(x.le ?? '').slice(0, 16)}) « ${x.objet ?? ''} » → bien ${x.cle} — ${x.libelle}${x.essai ? ' [essai]' : ''}`);
  if (o.appliquer) {
    l.push('', `rattachés : ${o.poses}`);
    for (const r of o.refus) l.push(`  ⚠ mail ${r.messageId} non rattaché : ${r.motif}`);
  } else l.push('', 'ⓘ ESSAI : rien n’a été écrit. Pour exécuter : relancer avec --appliquer');
  return l.join('\n');
}

async function main(): Promise<void> {
  const appliquer = process.argv.includes('--appliquer');
  const { query } = await import('../lib/db/client');
  const base = (await query<{ b: string }>('SELECT current_database() AS b')).rows[0]?.b ?? '';
  const { rattraperMailsDeSuivi } = await import('../lib/suivis/rattrapageBiensSuivisRepo');
  const r = await rattraperMailsDeSuivi({ appliquer });
  const texte = texteRapport({ appliquer, base, ...r });
  const chemin = cheminRapport({ nomScript: 'rattacher-mails-suivis', demande: optionLigne(process.argv, 'rapport') });
  writeFileSync(chemin, `${texte}\n`);
  console.log(texte);
  console.log(`\nrapport : ${chemin}`);
}

if (estPointEntree(import.meta.url)) {
  void main()
    .catch((e) => { console.error('[suivis:rattacher-mails] échec', e); process.exitCode = 1; })
    .finally(async () => { const { closePool } = await import('../lib/db/client'); await closePool(); });
}
