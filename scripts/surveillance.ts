/**
 * ══ npm run surveillance — SURVEILLANCE DU SERVEUR, ÊTRE PRÉVENU PAR MAIL (lot SURVEILLANCE DU SERVEUR) ══
 *
 *   npm run surveillance                          → une passe : contrôles, puis mails dus (apparition / rappel 6 h /
 *                                                    résolu / récapitulatif de 8 h). Lancé toutes les 5 min par
 *                                                    svav-surveillance.timer.
 *   npm run surveillance -- --unite=svav-veille.service
 *                                                  → échec d'une unité (svav-alerte@.service, via OnFailure=) : mail
 *                                                    immédiat avec les 30 dernières lignes de son journal — ou, pour
 *                                                    une unité déclenchée par un minuteur, échec COMPTÉ et mail au
 *                                                    3e consécutif (05/12/2026).
 *   npm run surveillance -- --essai [--unite=…]   → affiche les contrôles et les mails qui partiraient, SANS rien
 *                                                    envoyer et SANS toucher au fichier d'état.
 *
 * Observe seulement : ne redémarre rien, n'écrit jamais en base. Logique et garde-fous : `app/lib/ops/surveillance.ts`.
 * Réglages (`.env`, tous facultatifs) : SURVEILLANCE_DESTINATAIRE, SURVEILLANCE_URL, SURVEILLANCE_SAUVEGARDES_LOCALES,
 * SURVEILLANCE_OVH, SURVEILLANCE_RECAP (oui/non), SURVEILLANCE_RECAP_HEURE, SURVEILLANCE_ETAT (fichier d'état),
 * SURVEILLANCE_CERT_JOURS (alerte du certificat, défaut 20 jours), SURVEILLANCE_CERT_RAPPEL_JOURS (défaut 1 : un mail par jour).
 * Mail : compte SMTP par défaut (SMTP_* + MAIL_FROM). Un envoi raté s'écrit dans le journal système, sans boucle.
 * Code de sortie : toujours 0 sauf panne de la surveillance elle-même — un problème observé n'est pas un échec.
 */
import 'dotenv/config';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lireConfigEmail, obtenirTransporteur } from '../app/lib/email';
import { ENTETE_AUTO_EMISSION, VALEUR_AUTO_EMISSION } from '../app/lib/email/enteteAuto';
import {
  cleUnite, compterEchecUnite, controler, estMinutee, executer, lireEtat, lireReglages, noterEnAttente, planifier, planifierEchecUnite, rendreEssai,
  SEUILS, type Envoi, type Etat, type EtatUnite, type Expedier,
} from '../app/lib/ops/surveillance';
import { finDuJournal, sondesSysteme } from '../app/lib/ops/surveillanceSysteme';

const ESSAI = process.argv.includes('--essai');
const SEUIL_MINUTEES = SEUILS.echecsMinuteesAvantMail;
const UNITE = process.argv.find((a) => a.startsWith('--unite='))?.slice('--unite='.length).trim() || null;
const FICHIER_ETAT = (process.env.SURVEILLANCE_ETAT ?? '').trim() || '/var/lib/svav-surveillance/etat.json';

async function lireFichierEtat(): Promise<Etat> {
  try { return lireEtat(await fs.readFile(FICHIER_ETAT, 'utf8')); } catch { return lireEtat(null); }
}

/** Écriture atomique (fichier temporaire puis renommage) : une passe coupée ne laisse jamais un état à moitié écrit. */
async function ecrireFichierEtat(e: Etat): Promise<void> {
  await fs.mkdir(path.dirname(FICHIER_ETAT), { recursive: true });
  const tmp = `${FICHIER_ETAT}.${process.pid}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(e, null, 2)}\n`, { mode: 0o600 });
  await fs.rename(tmp, FICHIER_ETAT);
}

function expediteur(destinataire: string): Expedier {
  return async (mail) => {
    const config = lireConfigEmail();
    if (!config) throw new Error('compte SMTP par défaut non configuré (SMTP_* ou MAIL_FROM manquant)');
    await obtenirTransporteur(config).sendMail({
      from: config.from, to: destinataire, subject: mail.sujet, text: mail.corps,
      headers: { [ENTETE_AUTO_EMISSION]: VALEUR_AUTO_EMISSION },
    });
  };
}

async function main(): Promise<void> {
  const reglages = lireReglages(process.env);
  const maintenant = new Date();
  const machine = os.hostname();
  const etat = await lireFichierEtat();

  let envois: Envoi[];
  let controles = null;
  // 🔴🔴 (04/12/2026) l'état de la passe : les problèmes à confirmer y notent leur première vue (marge de confirmation)
  let base = etat;
  const sondes = sondesSysteme(process.env.DATABASE_URL);
  if (UNITE) {
    // 🔴🔴 (05/12/2026) une unité déclenchée par un minuteur : l'échec est COMPTÉ ; le mail ne part qu'au 3e consécutif
    let observee: EtatUnite | null = null;
    try { observee = await sondes.etatUnite(UNITE); } catch { /* état illisible : alerte immédiate, comme avant */ }
    const minutee = estMinutee(observee);
    if (minutee) base = compterEchecUnite(etat, cleUnite(UNITE), observee?.finLe || maintenant.toISOString(), maintenant);
    const e = planifierEchecUnite(base, UNITE, await finDuJournal(UNITE), maintenant, machine, { minutee });
    envois = e ? [e] : [];
    if (!e) {
      const n = base.echecsUnites?.[cleUnite(UNITE)]?.n ?? 0;
      console.log(base.problemes[cleUnite(UNITE)]
        ? `[surveillance] échec de ${UNITE} déjà signalé il y a moins de 6 h : pas de nouveau mail.`
        : `[surveillance] échec de ${UNITE} (déclenchée par un minuteur) : ${n} échec(s) consécutif(s), mail au ${SEUIL_MINUTEES}e.`);
    }
  } else {
    // Les unités minutées dont on suit les échecs ou l'alerte : le contrôle regarde si elles ont RÉUSSI depuis.
    const suivies = [...new Set([
      ...Object.keys(etat.echecsUnites ?? {}),
      ...Object.entries(etat.problemes).filter(([, s]) => s.resolutionConstatee).map(([cle]) => cle),
    ].filter((cle) => cle.startsWith('unite:')).map((cle) => cle.slice('unite:'.length)))];
    controles = await controler(sondes, reglages, maintenant, suivies);
    base = noterEnAttente(etat, controles, maintenant);
    envois = planifier(base, controles, maintenant, reglages, machine);
  }

  if (ESSAI) {
    console.log(rendreEssai(controles, envois, reglages.destinataire));
    return;
  }

  if (controles) {
    const n = controles.problemes.length;
    console.log(`[surveillance] ${controles.lignes.length} contrôles, ${n} problème(s)${n ? ` : ${controles.problemes.map((p) => p.titre).join(' ; ')}` : ''}.`);
  }
  const apres = await executer(base, envois, expediteur(reglages.destinataire), maintenant, (m) => console.error(m));
  if (apres !== etat) await ecrireFichierEtat(apres);
}

main().catch((e) => {
  console.error('[surveillance] panne de la surveillance :', e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
