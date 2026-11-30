/**
 * CLI `location:honoraires-suivi:rattraper` — LES HONORAIRES DU FORMULAIRE LOCATAIRE QUI NE SONT PAS SUR LA LIGNE DU SUIVI (Arno, 30/11/2026, 14h55-14h56).
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 CE QU'ELLE FAIT. La correction f5def5cf fait nourrir la ligne du Suivi (et donc le reporting du chiffre d'affaires) par chaque
 * enregistrement du formulaire locataire. Les formulaires enregistrés AVANT elle ont laissé des lignes aux honoraires vides. Cette commande
 * applique la MÊME règle (`synchroniserHonorairesSuivi`, journal de la ligne), une fois, aux seules CASES VIDES.
 *   · une valeur déjà sur la ligne et différente : JAMAIS changée — listée pour Arno ;
 *   · 🔴 (décision transmise pour Arno, 30/11/2026) un bail sans ligne du Suivi en reçoit une « À qualifier » : datée de l'entrée du bail,
 *     honoraires du formulaire, négociateur = l'auteur de l'enregistrement du formulaire du bail lu dans le journal ; auteur introuvable (ou
 *     date d'entrée inconnue, ou ligne importée qui décrit peut-être déjà la location) : rien n'est créé, le bail est listé pour Arno ;
 *   · un locataire en place à la prise en gestion (« Mandat de gestion seul ») : aucun honoraire de location, jamais touché.
 *
 * 🔒 `--essai` : LISTE ce qu'elle ferait, sans rien écrire ; refuse de lire si la base ne confirme pas la lecture seule (le lanceur pose
 * PGOPTIONS default_transaction_read_only=on). `--appliquer` : écrit les cases vides, puis relit ce qui reste. Rien n'est supprimé.
 * Ni Gmail, ni Drive, aucun envoi.
 *
 * USAGE (sur le serveur, après la mise en production de la correction) :
 *   npm run location:honoraires-suivi:rattraper -- --essai [--plafond=2000]
 *   npm run location:honoraires-suivi:rattraper -- --appliquer [--plafond=2000]
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
import '../lib/chargerEnv';
import { query, closePool } from '../lib/db/client';
import { bauxAvecHonoraires, creerLesLignesManquantes, remplirLesCasesVides } from '../lib/location/suivi/rattrapageHonorairesRepo';
import { classer, ligneBail, lireOptions, type Classement } from './rattraperHonorairesSuiviOptions';

const P = '[location:honoraires-suivi:rattraper]';

function lister(titre: string, c: Classement): void {
  console.log(`\n${P} ── ${titre} : ${c.aRemplir.length} ligne(s), ${c.aRemplir.reduce((n, b) => n + b.remplir.length, 0)} case(s) vide(s) à remplir`);
  for (const b of c.aRemplir) console.log(`${P} ${ligneBail(b, 'remplir')}`);
  console.log(`\n${P} ── DIFFÉRENCES (jamais modifiées, pour Arno) : ${c.differents.length} ligne(s)`);
  for (const b of c.differents) console.log(`${P} ${ligneBail(b, 'differents')}`);
  console.log(`\n${P} ── BAUX SANS LIGNE DU SUIVI, LIGNE « À QUALIFIER » À CRÉER : ${c.aCreer.length} bail(s)`);
  for (const b of c.aCreer) console.log(`${P} ${ligneBail(b, 'creer')}`);
  console.log(`\n${P} ── BAUX SANS LIGNE DU SUIVI, NON CRÉÉE (pour Arno) : ${c.sansLigne.length} bail(s)`);
  for (const b of c.sansLigne) console.log(`${P} ${ligneBail(b, 'sans_ligne')}`);
  console.log(`\n${P} déjà à jour : ${c.aJour} · locataires en place (sans honoraire de location) : ${c.enPlace}`);
}

async function principal(): Promise<void> {
  const o = lireOptions(process.argv.slice(2));
  if ('refus' in o) { console.error(`${P} ❌ ${o.refus}`); process.exitCode = 2; return; }
  const { rows } = await query<{ base: string; lecture_seule: string }>(
    `SELECT current_database() AS base, current_setting('default_transaction_read_only') AS lecture_seule`);
  console.log(`${P} base ${rows[0].base} — mode ${o.mode === 'essai' ? 'ESSAI (rien n’est écrit)' : 'APPLIQUER (cases vides seulement)'} — plafond ${o.plafond}`);
  if (o.mode === 'essai' && rows[0].lecture_seule !== 'on') {
    console.error(`${P} ❌ ESSAI REFUSÉ : la base ne confirme pas la lecture seule (default_transaction_read_only = ${rows[0].lecture_seule}). Lancer avec PGOPTIONS="-c default_transaction_read_only=on".`);
    process.exitCode = 2;
    return;
  }
  console.log(`${P} lecture seule confirmée par la base : ${rows[0].lecture_seule}`);
  const lus = await bauxAvecHonoraires(o.plafond);
  const avant = classer(lus);
  lister(o.mode === 'essai' ? 'CE QUE LE RATTRAPAGE FERAIT' : 'AVANT', avant);
  if (lus.length >= o.plafond) console.log(`${P} ⚠️ plafond atteint : relancer après, ou monter --plafond`);
  if (o.mode === 'essai') { console.log(`\n${P} ESSAI TERMINÉ — rien n’a été écrit`); return; }

  const issue = await remplirLesCasesVides(avant.aRemplir);
  const creation = await creerLesLignesManquantes(avant.aCreer);
  const echecs = [...issue.echecs, ...creation.echecs];
  console.log(`\n${P} ── APPLIQUÉ : ${issue.lignes} ligne(s), ${issue.cases} case(s) remplie(s) ; ${creation.creees.length} ligne(s) « À qualifier » créée(s)${creation.creees.length > 0 ? ` (n° ${creation.creees.join(', ')})` : ''}, journalisées${issue.renonces.length > 0 ? ` ; baux laissés tels quels (une case remplie entre-temps) : ${issue.renonces.join(', ')}` : ''}${creation.nonCreees.length > 0 ? ` ; non créées : ${creation.nonCreees.map((x) => `bail ${x.bailId} (${x.motif})`).join(', ')}` : ''}${echecs.length > 0 ? ` ; baux en échec : ${echecs.join(', ')}` : ''}`);
  const apres = classer(await bauxAvecHonoraires(o.plafond));
  console.log(`\n${P} APRÈS (ce qui reste) : ${apres.aRemplir.length} ligne(s) à remplir, ${apres.differents.length} différence(s), ${apres.aCreer.length} ligne(s) à créer, ${apres.sansLigne.length} bail(s) sans ligne non créée`);
  if (echecs.length > 0) process.exitCode = 1;
  console.log(`\n${P} ${echecs.length > 0 ? 'RATTRAPAGE INCOMPLET' : 'RATTRAPAGE TERMINÉ'}`);
}

principal().catch((e) => { console.error(`${P} ❌`, e); process.exitCode = 1; }).finally(() => closePool());
