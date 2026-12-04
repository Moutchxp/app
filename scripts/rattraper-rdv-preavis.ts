/**
 * ══ 🔴🔴 Arno (04/12/2026) — RATTRAPAGE DES RENDEZ-VOUS DE PRÉAVIS À VENIR (pré-visite, état des lieux de sortie), À LA MISE EN PRODUCTION ══════
 *
 *   npm run location:rdv:rattraper                 → SIMULATION (défaut) : LECTURE SEULE STRICTE, rien n'est écrit, rien ne part ;
 *   npm run location:rdv:rattraper -- --appliquer  → APPLICATION : invitations des collègues jamais invités (a), rendez-vous complets dans
 *                                                    les agendas des collègues confirmés (b), créateur confirmé d'office (c), collègues
 *                                                    retirés nettoyés (d). Jamais rien aux locataires ni aux propriétaires.
 *   --rapport=<fichier ou dossier>                 → où écrire le rapport (défaut : .captures/rattraper-rdv-preavis/rapport-<date>.txt).
 *
 * La règle : `app/lib/location/rattrapageRdvPreavis.ts` ; les faits et l'application : `rattrapageRdvPreavisRepo.ts` (sous `server-only`,
 * d'où la condition `react-server` du lancement et l'emplacement HORS de `app/scripts/`, dont aucun script ne doit atteindre `server-only`).
 * En simulation, la session de base est en LECTURE SEULE (`default_transaction_read_only`) : une écriture serait refusée par PostgreSQL.
 * Séquence prévue en production : PASSATION.md, « Rattrapage des rendez-vous de préavis ».
 */
import { writeFileSync } from 'node:fs';

const appliquer = process.argv.includes('--appliquer');
const demande = process.argv.find((a) => a.startsWith('--rapport='))?.slice('--rapport='.length) ?? null;
if (!appliquer) {
  // 🔴 lecture seule STRICTE : posée avant la première connexion à la base
  process.env.PGOPTIONS = `${process.env.PGOPTIONS ?? ''} -c default_transaction_read_only=on`.trim();
}

async function principal(): Promise<void> {
  const { rattraperRdvPreavis, texteRattrapage } = await import('../app/lib/location/rattrapageRdvPreavisRepo');
  const { cheminRapport } = await import('../app/lib/ops/rapportScript');
  const { closePool, query } = await import('../app/lib/db/client');
  try {
    if (!appliquer) {
      const { rows } = await query<{ l: string }>(`SELECT current_setting('default_transaction_read_only') AS l`);
      if (rows[0]?.l !== 'on') throw new Error('la session de simulation n’est pas en lecture seule : arrêt, rien n’a été lu ni écrit');
    }
    const bilan = await rattraperRdvPreavis({ appliquer });
    const texte = texteRattrapage(bilan, appliquer);
    const chemin = cheminRapport({ nomScript: 'rattraper-rdv-preavis', demande, prefixe: appliquer ? 'application' : 'simulation' });
    writeFileSync(chemin, `${texte}\n`);
    console.log(texte);
    console.log(`\nRapport : ${chemin}`);
    if (bilan.refus !== null) process.exitCode = 2;
  } finally {
    await closePool();
  }
}

void principal().catch((e) => { console.error('Rattrapage impossible :', (e as Error)?.message ?? e); process.exitCode = 1; });
