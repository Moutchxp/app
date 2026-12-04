import 'server-only';
import { query, withTransaction } from '../db/client';
import { envoyerSiBesoin, lireReglageTaches, poserDemande } from '../gestion/acceptationRepo';
import { adresseApplication } from '../gestion/adresseApplication';
import { PREFIXE_EMPREINTE, empreinteContenuRdv, lireReglageAgenda, marquerASynchroniser, synchroniserTache } from '../gestion/agendaSynchroRepo';
import type { Auteur } from '../gestion/gestes';
import { edlsDisponible } from './edlsRepo';
import { perimetreDuGeste } from './perimetreDuGeste';
import { avecPerimetreTest } from './perimetreTest';
import { previsiteDisponible } from './previsiteBase';
import { LIBELLE_ACTION, enTeteRdv, ligneSimulation, planRattrapage, type ActionRattrapage, type EtatMailDemande, type InviteRattrapage, type RdvRattrapage, type StatutDemande } from './rattrapageRdvPreavis';
import { contenuRdvAgenda } from './rdvAgendaRepo';

/**
 * ══ 🔴🔴 Arno (04/12/2026) — LE RATTRAPAGE DES RENDEZ-VOUS DE PRÉAVIS À VENIR : LES FAITS EN BASE, LA SIMULATION, L'APPLICATION ══════════════
 * La règle : `rattrapageRdvPreavis.ts`. Ici :
 *   · `faitsRattrapage` LIT (lecture seule) les rendez-vous à venir (pré-visite, état des lieux de sortie ; non clos, à faire, début après
 *     maintenant), leurs collègues (invités actifs et retirés, demande courante, état du mail, événement, contenu à jour ou non) et leur créateur ;
 *   · `rattraperRdvPreavis({ appliquer: false })` (défaut) n'écrit RIEN et rend le plan ; `appliquer: true` agit, rendez-vous par rendez-vous,
 *     dans le périmètre d'un éventuel préavis de test, puis resynchronise l'agenda (création, réécriture ou suppression de NOS événements, jamais
 *     un second). Aucun mail aux locataires ni aux propriétaires. Refusé si l'envoi des invitations ou l'envoi vers l'agenda est coupé.
 */

export const AUTEUR_RATTRAPAGE: Auteur = { id: null, libelle: 'Rattrapage des rendez-vous (mise en production)' };

interface LigneRdv { id: string; sorte: 'previsite' | 'edl'; jour: string; heure: string | null; createur: string | null; createur_nom: string | null }
interface LigneInvite {
  invite_id: string | null; tache_id: string; collaborateur_id: string | null; libelle: string; retire: boolean;
  demande_id: string | null; statut: string | null; mail_etat: string | null; automatique: boolean | null; agenda: string | null; evenement: string | null;
}

/** Les rendez-vous de préavis à venir (lecture seule). */
async function rdvAVenir(): Promise<LigneRdv[]> {
  const sources: string[] = [];
  const debut = `(t.jour + coalesce(t.heure, time '23:59')) > (now() AT TIME ZONE 'Europe/Paris')`;
  const createur = `(SELECT a.auteur_id::text FROM gestion_tache_action a WHERE a.tache_id = t.id AND a.action = 'creation' ORDER BY a.id LIMIT 1) AS createur,
    (SELECT a.auteur_libelle FROM gestion_tache_action a WHERE a.tache_id = t.id AND a.action = 'creation' ORDER BY a.id LIMIT 1)`;
  if (await previsiteDisponible().catch(() => false)) {
    sources.push(`SELECT t.id::text AS id, 'previsite' AS sorte, to_char(t.jour, 'YYYY-MM-DD') AS jour, to_char(t.heure, 'HH24:MI') AS heure, ${createur} AS createur_nom
      FROM gestion_location_previsite p JOIN gestion_tache t ON t.id = p.tache_id WHERE p.clos_le IS NULL AND t.etat = 'a_faire' AND ${debut}`);
  }
  if (await edlsDisponible().catch(() => false)) {
    sources.push(`SELECT t.id::text AS id, 'edl' AS sorte, to_char(t.jour, 'YYYY-MM-DD') AS jour, to_char(t.heure, 'HH24:MI') AS heure, ${createur} AS createur_nom
      FROM gestion_location_edls e JOIN gestion_tache t ON t.id = e.tache_id WHERE e.clos_le IS NULL AND t.etat = 'a_faire' AND ${debut}`);
  }
  if (sources.length === 0) return [];
  const { rows } = await query<LigneRdv>(`SELECT DISTINCT ON (id) * FROM (${sources.join(' UNION ALL ')}) x ORDER BY id, jour`);
  return rows.sort((a, b) => `${a.jour} ${a.heure ?? ''}`.localeCompare(`${b.jour} ${b.heure ?? ''}`) || Number(a.id) - Number(b.id));
}

/** Les collègues d'un rendez-vous : chaque invité (actif ou retiré) avec sa demande courante, puis les demandes courantes sans invité. */
async function collegues(tacheId: number): Promise<LigneInvite[]> {
  const { rows } = await query<LigneInvite>(
    `SELECT i.id::text AS invite_id, i.tache_id::text, i.collaborateur_id::text, i.libelle, (i.retire_le IS NOT NULL) AS retire,
            d.id::text AS demande_id, d.statut, d.mail_etat, d.automatique, i.google_agenda AS agenda, i.google_evenement_id AS evenement
       FROM gestion_tache_invite i
       LEFT JOIN LATERAL (SELECT * FROM gestion_tache_demande x WHERE x.invite_id = i.id AND x.statut <> 'remplacee' ORDER BY x.id DESC LIMIT 1) d ON true
      WHERE i.tache_id = $1
     UNION ALL
     -- une demande courante SANS invité, dont la personne n'est plus invitée : toujours affichée, donc « retirée » (d) ; celle d'une personne
     -- encore invitée n'est pas reprise (son invité porte sa demande)
     SELECT NULL, d.tache_id::text, d.destinataire_id::text, d.destinataire_libelle, true,
            d.id::text, d.statut, d.mail_etat, d.automatique, NULL, NULL
       FROM gestion_tache_demande d
      WHERE d.tache_id = $1 AND d.invite_id IS NULL AND d.statut <> 'remplacee'
        AND NOT EXISTS (SELECT 1 FROM gestion_tache_invite a WHERE a.tache_id = d.tache_id AND a.retire_le IS NULL AND a.collaborateur_id IS NOT DISTINCT FROM d.destinataire_id)`, [tacheId]);
  return rows;
}

/** Le dernier contenu posé dans CET agenda pour cette tâche est-il le contenu complet actuel ? */
async function agendaAJour(tacheId: number, agenda: string | null, empreinte: string | null): Promise<boolean> {
  if (agenda === null || empreinte === null) return false;
  const { rows } = await query<{ detail: string | null }>(
    `SELECT detail FROM gestion_tache_agenda_appel WHERE tache_id = $1 AND lower(agenda) = lower($2) AND resultat = 'ok'
        AND operation IN ('creation', 'modification') ORDER BY id DESC LIMIT 1`, [tacheId, agenda]);
  return rows[0]?.detail === `${PREFIXE_EMPREINTE}${empreinte}`;
}

const statutLu = (s: string | null): StatutDemande | null => (s === 'en_attente' || s === 'acceptee' || s === 'refusee' ? s : null);

/** LES FAITS de tous les rendez-vous à venir. LECTURE SEULE. */
export async function faitsRattrapage(): Promise<(RdvRattrapage & { lignes: string[]; createurNom: string | null })[]> {
  const adresse = adresseApplication();
  const out: (RdvRattrapage & { lignes: string[]; createurNom: string | null })[] = [];
  for (const r of await rdvAVenir()) {
    const tacheId = Number(r.id);
    const contenu = await contenuRdvAgenda(tacheId, { siteUrl: adresse.base, lienLocal: adresse.locale }).catch(() => null);
    const empreinte = contenu === null ? null : empreinteContenuRdv(contenu);
    const invites: InviteRattrapage[] = [];
    const lignes: string[] = [];
    for (const c of await collegues(tacheId)) {
      const statut = statutLu(c.statut);
      const i: InviteRattrapage = {
        inviteId: c.invite_id === null ? null : Number(c.invite_id), collaborateurId: c.collaborateur_id === null ? null : Number(c.collaborateur_id),
        libelle: c.libelle, retire: c.retire === true,
        demande: c.demande_id === null || statut === null ? null
          : { id: Number(c.demande_id), statut, mailEtat: (c.mail_etat ?? 'aucun') as EtatMailDemande, automatique: c.automatique === true },
        evenement: c.evenement, agendaAJour: c.evenement !== null && await agendaAJour(tacheId, c.agenda, empreinte),
      };
      invites.push(i);
      lignes.push(`   · ${i.libelle}${i.retire ? ' (retiré)' : ''} — ${i.demande === null ? 'aucune demande' : `${i.demande.statut}${i.demande.automatique ? ' (d’office)' : ''}, mail ${i.demande.mailEtat}`}`
        + ` — agenda : ${i.evenement === null ? 'aucun RDV' : i.agendaAJour ? 'RDV complet à jour' : 'RDV ancien ou incomplet'}`);
    }
    out.push({ tacheId, sorte: r.sorte, dossier: contenu?.titre ?? `tâche ${tacheId}`, jour: r.jour, heure: r.heure,
      createurId: r.createur === null ? null : Number(r.createur), createurNom: r.createur_nom, invites, lignes });
  }
  return out;
}

export interface BilanRattrapage {
  reglages: { envoiMail: boolean; envoiAgenda: boolean };
  rdv: number;
  actions: (ActionRattrapage & { ligne: string; resultat?: string })[];
  details: string[];
  refus: string | null;
}

/** LA SIMULATION (défaut) ou L'APPLICATION (`appliquer: true`). */
export async function rattraperRdvPreavis(o: { appliquer: boolean }): Promise<BilanRattrapage> {
  const reglages = { envoiMail: (await lireReglageTaches()).envoiMail, envoiAgenda: await lireReglageAgenda() };
  const faits = await faitsRattrapage();
  const bilan: BilanRattrapage = { reglages, rdv: faits.length, actions: [], details: [], refus: null };
  for (const r of faits) {
    const createur = r.invites.find((i) => i.collaborateurId !== null && i.collaborateurId === r.createurId)?.libelle ?? r.createurNom ?? (r.createurId === null ? 'inconnu' : `compte ${r.createurId}`);
    bilan.details.push(`${enTeteRdv(r)} | ${r.sorte === 'previsite' ? 'pré-visite' : 'état des lieux de sortie'} | créé par ${createur}`, ...r.lignes);
    for (const a of planRattrapage(r)) bilan.actions.push({ ...a, ligne: ligneSimulation(r, a) });
  }
  if (!o.appliquer) return bilan;
  if (!reglages.envoiMail || !reglages.envoiAgenda) {
    bilan.refus = `Application refusée : ${!reglages.envoiMail ? 'l’envoi des invitations par mail' : 'l’envoi vers l’agenda Google'} est coupé dans les réglages des tâches — rien n’a été écrit.`;
    return bilan;
  }
  for (const r of faits) {
    const actions = bilan.actions.filter((a) => a.tacheId === r.tacheId);
    if (actions.length === 0) continue;
    const per = await perimetreDuGeste({ tacheIds: [r.tacheId] });
    if (!per.ok) { for (const a of actions) a.resultat = `non appliqué : ${per.motif}`; continue; }
    await avecPerimetreTest(per.perimetre, async () => {
      for (const a of actions) {
        try { a.resultat = await appliquer(r, a); } catch (e) { a.resultat = `échec : ${(e as Error)?.message ?? 'erreur'}`; }
      }
      await withTransaction((q) => marquerASynchroniser(q, r.tacheId));
      const s = await synchroniserTache(r.tacheId);
      const agenda = s.etat === 'ok' ? 'agenda à jour' : s.etat === 'echec' ? `agenda à resynchroniser (${s.motif})` : `agenda : ${s.etat}`;
      for (const a of actions) a.resultat = `${a.resultat ?? ''} — ${agenda}`;
    });
  }
  return bilan;
}

async function appliquer(r: RdvRattrapage, a: ActionRattrapage): Promise<string> {
  const i = r.invites.find((x) => x.inviteId === a.inviteId && x.libelle === a.collegue && (a.demandeId === null || x.demande?.id === a.demandeId));
  if (i === undefined) return 'collègue introuvable';
  const nom = AUTEUR_RATTRAPAGE.libelle;
  if (a.code === 'd') {
    await withTransaction(async (q) => {
      if (i.demande !== null) {
        await q(`UPDATE gestion_tache_demande SET statut = 'remplacee', remplacee_le = now() WHERE id = $1 AND statut <> 'remplacee'`, [i.demande.id]);
      }
      await q(`INSERT INTO gestion_tache_action (tache_id, action, avant, apres, auteur_id, auteur_libelle) VALUES ($1, 'modification', $2::jsonb, $3::jsonb, NULL, $4)`,
        [r.tacheId, JSON.stringify({ invite: i.libelle, statut: i.demande?.statut ?? null }), JSON.stringify({ rattrapage: 'statut nettoyé (collègue retiré)' }), nom]);
    });
    return 'statut nettoyé';
  }
  if (a.code === 'b') return 'rendez-vous à (ré)écrire';
  // a (invitation) ou c (créateur confirmé d'office) : une nouvelle demande pour CET invité ; son ancien lien cesse d'agir
  const auteur: Auteur = a.code === 'c' ? { id: r.createurId, libelle: i.libelle } : AUTEUR_RATTRAPAGE;
  const d = await withTransaction((q) => poserDemande(q, {
    tacheId: r.tacheId, confieeA: i.collaborateurId, confieeLibelle: i.libelle, auteur, nom: a.code === 'c' ? i.libelle : nom,
    inviteId: i.inviteId, raison: 'renvoi', motifTrace: 'rattrapage',
  }));
  if (a.code === 'c') return d.statut === 'acceptee' ? 'confirmé d’office' : `statut inattendu : ${d.statut}`;
  const m = await envoyerSiBesoin(d);
  return `invitation ${m === 'envoye' ? 'envoyée' : `: ${m ?? 'non envoyée'}`}`;
}

/** Le rapport lisible (simulation ou application). PUR à partir du bilan. */
export function texteRattrapage(b: BilanRattrapage, appliquer: boolean): string {
  const l = [
    `RATTRAPAGE DES RENDEZ-VOUS DE PRÉAVIS À VENIR — ${appliquer ? 'APPLICATION' : 'SIMULATION (rien n’est écrit, rien ne part)'}`,
    `Réglages : envoi des invitations par mail ${b.reglages.envoiMail ? 'ALLUMÉ' : 'COUPÉ'} ; envoi vers l’agenda Google ${b.reglages.envoiAgenda ? 'ALLUMÉ' : 'COUPÉ'}`,
    `${b.rdv} rendez-vous à venir (pré-visite, état des lieux de sortie) ; ${b.actions.length} action(s) prévue(s).`,
    '', 'ACTIONS (date | dossier | tâche | collègue | action | cause' + (appliquer ? ' | résultat' : '') + ')',
    ...(b.actions.length === 0 ? ['  aucune'] : b.actions.map((a) => `  ${a.ligne}${appliquer ? ` | ${a.resultat ?? 'non appliqué'}` : ''}`)),
    '', 'ÉTAT LU DE CHAQUE RENDEZ-VOUS (vérifications)', ...b.details.map((x) => `  ${x}`),
    '', 'Légende : ' + Object.entries(LIBELLE_ACTION).map(([k, v]) => `${k} = ${v}`).join(' ; '),
    'Jamais : réinviter qui a répondu, écrire aux locataires ou aux propriétaires, toucher un rendez-vous passé.',
  ];
  if (b.refus) l.push('', `⛔ ${b.refus}`);
  return l.join('\n');
}
