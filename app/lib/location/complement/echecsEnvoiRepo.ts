/**
 * ══ 🔴🔴 LES ÉCHECS D'ENVOI DE LA PAGE DU PROPRIÉTAIRE, SIGNALÉS À GESTION@ (Arno, 15/12/2026) — l'accès aux données ═══════════════════════════════════
 * Connexion NORMALE de l'application (code interne, jamais le rôle public). Appelé juste après un échec (sans bloquer la page) et à chaque passe de la
 * minuterie de la Location (5 min) : un échec dont le mail n'est pas parti est repris à la passe suivante.
 *   · chaque ligne « envoi / echec_… » du journal (561) des 7 derniers jours, pas encore signalée, est groupée par demande ;
 *   · UN mail de gestion@ à gestion@ par demande (redirigé ou simulé en recette, comme tous les mails du module) ;
 *   · chaque échec signalé reçoit au journal sa ligne « alerte_echec » (le journal est en ajout seul) : jamais deux mails pour le même échec ;
 *   · un verrou consultatif de transaction : deux appels simultanés (la page, la minuterie) n'envoient jamais deux fois.
 */
import { withTransaction } from '../../db/client';
import { adresseApplication } from '../../gestion/adresseApplication';
import { chargerConfigGestion } from '../../gestion/config';
import { journaliser } from './demandeRepo';
import { envoyerMailComplement, type IssueMail, type MailComplement } from './envoi';
import { mailEchecEnvoi, type DemandeEnEchec } from './echecsEnvoi';

export interface DepsSignalement { envoyer?: (m: MailComplement) => Promise<IssueMail>; destinataire?: () => Promise<string> }

export async function signalerEchecsEnvoi(deps: DepsSignalement = {}): Promise<{ signales: number; mails: number }> {
  return withTransaction(async (q) => {
    const { rows: verrou } = await q<{ ok: boolean }>(`SELECT pg_try_advisory_xact_lock(hashtext('svav:complement:signalement-echecs')) AS ok`);
    if (verrou[0]?.ok !== true) return { signales: 0, mails: 0 };
    const { rows } = await q<{ id: string; demande_id: string | null; le: Date; resultat: string; public_adresse: string | null; proprietaire: string | null }>(
      `SELECT j.id::text, j.demande_id::text, j.le, j.resultat, d.public_adresse, nullif(btrim(concat_ws(' ', d.public_prenom, d.public_nom)), '') AS proprietaire
         FROM location_complement_journal j LEFT JOIN location_complement_demande d ON d.id = j.demande_id
        WHERE j.evenement = 'envoi' AND j.resultat LIKE 'echec\\_%' AND j.le > now() - interval '7 days'
          AND NOT EXISTS (SELECT 1 FROM location_complement_journal a WHERE a.evenement = 'alerte_echec' AND a.detail->>'journal' = j.id::text)
        ORDER BY j.id LIMIT 50`);
    if (rows.length === 0) return { signales: 0, mails: 0 };
    const base = adresseApplication(process.env).base;
    const parDemande = new Map<string, DemandeEnEchec>();
    for (const r of rows) {
      const cle = r.demande_id ?? `sans-demande-${r.id}`;
      const d = parDemande.get(cle) ?? { demandeId: r.demande_id === null ? null : Number(r.demande_id), adresse: r.public_adresse, proprietaire: r.proprietaire, echecs: [],
        lienSuivi: r.demande_id === null ? null : `${base}/admin/location/complements?demande=${r.demande_id}` };
      parDemande.set(cle, { ...d, echecs: [...d.echecs, { journalId: Number(r.id), le: new Date(r.le), raison: r.resultat }] });
    }
    const gestion = await (deps.destinataire ?? (async () => (await chargerConfigGestion()).adresseGestion))();
    let signales = 0;
    let mails = 0;
    for (const d of parDemande.values()) {
      const m = mailEchecEnvoi(d);
      const issue = await (deps.envoyer ?? envoyerMailComplement)({ a: [gestion], objet: m.objet, texte: m.texte, html: m.html });
      if (!issue.ok) { console.error('[complement] signalement d’un échec d’envoi : mail non parti', issue.motif); continue; } // repris à la passe suivante
      mails += 1;
      for (const e of d.echecs) {
        await journaliser(q, { demandeId: d.demandeId, evenement: 'alerte_echec', resultat: issue.simule === true ? 'simule' : 'envoye',
          detail: { journal: String(e.journalId), raison: e.raison, a: issue.a, redirige: issue.redirige } });
        signales += 1;
      }
    }
    return { signales, mails };
  });
}
