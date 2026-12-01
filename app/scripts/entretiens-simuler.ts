/**
 * ══ 🔴🔴 npm run entretiens:simuler -- --date=AAAA-MM-JJ — RECETTE SEULEMENT (Arno, 01/12/2026, 14h07, lot F3) ═════════════════════════════════════════
 * Un passage complet du suivi des entretiens « comme si l'on était à cette date » (10 h 30, Paris), sans toucher à l'horloge : les rappels J-45 aux
 * locataires, puis les alertes au service gestion — chacun selon SON interrupteur (Paramètres Location › Rappels d'entretien) ; puis le travailleur
 * d'envoi expédie la file, SOUS LE VERROU DE LA RECETTE (posé et auto-contrôlé ici, avant tout envoi) : seule a.jorel@sansvisavis.com reçoit pour de
 * vrai ; tout autre destinataire est intercepté (boîte de test /admin/recette).
 *   · REFUS si la base n'est pas « svav_recette » (adresse ET current_database()), si le mode recette n'est pas actif, si l'auto-contrôle échoue ;
 *   · rejouer le même jour ne renvoie rien (un passage par jour ; une trace par échéance et par rang) ;
 *   · le rapport : `.captures/entretiens-simuler/rapport-<horodatage>.txt` (jamais le Bureau).
 * Lancé par `scripts/entretiens-recette.sh` (base svav_recette, SVAV_RECETTE=1). JAMAIS sur la production.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { cheminRapport, optionLigne } from '../lib/ops/rapportScript';

async function principal(): Promise<void> {
  const date = optionLigne(process.argv.slice(2), 'date');
  if (date === null || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00Z`))) {
    console.error('⛔ Usage : npm run entretiens:simuler -- --date=AAAA-MM-JJ'); process.exit(1);
  }
  const { nomDeBase, politiqueSortie } = await import('../lib/recette/garde');
  // 🔴 svav_recette, ou une COPIE JETABLE « svav_test_… » pour l'épreuve (là, tout est intercepté : l'exception d'envoi réel n'existe que pour svav_recette)
  const copie = process.env.ENTRETIENS_DEMO_COPIE === '1' && /^svav_test_/.test(nomDeBase(process.env.DATABASE_URL) ?? '');
  if (nomDeBase(process.env.DATABASE_URL) !== 'svav_recette' && !copie) { console.error('⛔ REFUS : la base n’est pas svav_recette. Rien n’est fait.'); process.exit(2); }
  const { pool, query } = await import('../lib/db/client');
  const base = (await query<{ b: string }>('SELECT current_database() AS b')).rows[0]?.b;
  if (base !== 'svav_recette' && !(copie && base === nomDeBase(process.env.DATABASE_URL))) { console.error('⛔ REFUS : la base connectée n’est pas svav_recette. Rien n’est fait.'); await pool.end(); process.exit(2); }
  if (politiqueSortie(process.env, '', { demarrage: true }) !== 'recette') { console.error('⛔ REFUS : le mode recette n’est pas actif. Rien n’est fait.'); await pool.end(); process.exit(2); }
  const { autoControleRecette, installerVerrouRecette } = await import('../lib/recette/installer');
  installerVerrouRecette('recette');
  const controle = await autoControleRecette(process.env, '');
  if (!controle.ok) { console.error(`⛔ REFUS : l’interception de la recette n’est pas active (${controle.motif}). Rien n’est fait.`); await pool.end(); process.exit(3); }

  const maintenant = new Date(`${date}T09:30:00Z`); // 10 h 30 à Paris en hiver (11 h 30 en été : l'heure est ramenée ci-dessous)
  const heureParis = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(maintenant));
  if (heureParis >= 11) maintenant.setUTCHours(maintenant.getUTCHours() - (heureParis - 10));
  const lignes: string[] = [`Simulation du suivi des entretiens — passage du ${date.split('-').reverse().join('/')} (base svav_recette, verrou de recette auto-contrôlé)`];
  const { passeRappelsEntretien } = await import('../lib/location/rappelEntretienRepo');
  const { passeAlertesEntretien } = await import('../lib/location/alerteEntretienRepo');
  const rien = (): void => undefined;
  const r = await passeRappelsEntretien({ maintenant, lancer: rien });
  lignes.push(`Rappels J-45 aux locataires : ${JSON.stringify(r)}`);
  const a = await passeAlertesEntretien({ maintenant, lancer: rien, env: process.env });
  lignes.push(`Alertes au service gestion : ${a.etat}${a.etat === 'passe' ? ` — ${a.envoyes} alerte(s), ${a.echecs} échec(s)` : ''}`);
  if (a.etat === 'passe') for (const x of a.alertes) lignes.push(`  → à ${x.a.join(', ')} : « ${x.objet} » (rang ${x.rang})`);
  // le travailleur d'envoi de la boîte Gestion, SOUS le verrou de la recette
  const { passeFileEnvoi } = await import('../lib/gestion/travailleurEnvoiReel');
  // le travailleur expédie par paquets : on enchaîne les passes tant qu'il reste des mails en attente (au plus 20 passes)
  let envoyes = 0; let echecs = 0;
  for (let i = 0; i < 20; i += 1) {
    const p = await passeFileEnvoi().catch(() => null);
    envoyes += p?.envoyes ?? 0; echecs += p?.echecs ?? 0;
    const reste = Number((await query<{ n: string }>(`SELECT count(*)::text AS n FROM gestion_envoi_file WHERE etat = 'attente'`)).rows[0]?.n ?? 0);
    if (p === null || reste === 0 || ((p.envoyes ?? 0) === 0 && (p.echecs ?? 0) === 0)) break;
  }
  lignes.push(`File d'envoi de la boîte Gestion (sous le verrou de la recette) : ${envoyes} traité(s), ${echecs} échec(s)`);
  const f = cheminRapport({ nomScript: 'entretiens-simuler', prefixe: `rapport-${date}` });
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, `${lignes.join('\n')}\n`);
  console.log(lignes.join('\n'));
  console.log(`Rapport : ${f}`);
  await pool.end();
  process.exit(0);
}

principal().catch((e: unknown) => { console.error(`⛔ ${(e as Error)?.message ?? e}`); process.exit(1); });
