import 'server-only';
import { query, withTransaction } from '../db/client';
import { adresseComplete, lienFicheBien } from '../gestion/agendaTache';
import { MENTION_LIEN_LOCAL, adresseApplication } from '../gestion/adresseApplication';
import {
  PREFIXE_EMPREINTE, empreinteContenuRdv, lireReglageAgenda, marquerASynchroniser, synchroniserTache, type ContenuRdvAgenda,
} from '../gestion/agendaSynchroRepo';
import { batimentOuCage } from '../gestion/batimentsCopropriete';
import { cheminCompteRendu } from './cheminCompteRendu';
import { edlsDisponible } from './edlsRepo';
import { ficheDepuisEncart, nomFiche } from './ficheIntervention';
import type { ReponseDuCollegue } from './previsite';
import { previsiteDisponible, reponsesDesTaches } from './previsiteBase';
import { descriptionRdvAgenda, titreRdvAgenda, type DonneesRdvAgenda, type SorteRdvAgenda } from './rdvAgendaPreavis';
import { motCartoucheLocataires, type EtatLocataires } from './reponsesRdv';
import { etatsDesRdv } from './reponsesRdvRepo';
import { encartDuBail } from './sortieLocatairesRepo';
import { etageFr, lignesEncart } from './sortieLocataires';

/**
 * ══ 🔴🔴 Arno (04/12/2026) — LE RENDEZ-VOUS D'AGENDA D'UN PRÉAVIS : LES DONNÉES, EN BASE (lecture seule) ════════════════════════════════════
 * `contenuRdvAgenda` lit tout ce que la description promet (`rdvAgendaPreavis.ts`) pour la tâche d'une pré-visite ou d'un état des lieux de
 * sortie ; `null` pour toute autre tâche. Branché dans la synchronisation par `agendaSynchroRepo.ts`.
 * `rafraichirRdvAgenda` (minuterie du serveur web, toutes les 5 minutes) remet à jour l'événement EXISTANT d'un rendez-vous dont le contenu a
 * changé hors d'un geste sur le rendez-vous (fiche du bien, coordonnées des locataires, digicode, réponse d'un locataire…) : par la
 * synchronisation habituelle (modification de NOTRE événement, jamais un second).
 */

const RAPPEL_STATUT: Record<string, string> = { acceptee: 'Confirmé', en_attente: 'En attente', refusee: 'Refusé' };

/** La pré-visite ou l'état des lieux de sortie dont cette tâche est le rendez-vous, ou `null`. */
async function lienDeLaTache(tacheId: number): Promise<{ sorte: SorteRdvAgenda; occupationIds: number[]; recuLe?: string | null } | null> {
  if (await previsiteDisponible().catch(() => false)) {
    const { rows } = await query<{ occ: string[]; recu: string | null }>(
      'SELECT occupation_ids::text[] AS occ, recu_le::text AS recu FROM gestion_location_previsite WHERE tache_id = $1 ORDER BY id DESC LIMIT 1', [tacheId]);
    if (rows[0]) return { sorte: 'previsite', occupationIds: rows[0].occ.map(Number), recuLe: rows[0].recu };
  }
  if (await edlsDisponible().catch(() => false)) {
    const { rows } = await query<{ occ: string[] }>(
      'SELECT occupation_ids::text[] AS occ FROM gestion_location_edls WHERE tache_id = $1 ORDER BY id DESC LIMIT 1', [tacheId]);
    if (rows[0]) return { sorte: 'edl', occupationIds: rows[0].occ.map(Number) };
  }
  return null;
}

/** LES DONNÉES de la description (sans mise en forme), ou `null` (tâche ordinaire). LECTURE SEULE. */
export async function donneesRdvAgenda(tacheId: number, o: { siteUrl: string | null; lienLocal: boolean }): Promise<(DonneesRdvAgenda & { noms: string[]; adresseTitre: string | null }) | null> {
  const lien = await lienDeLaTache(tacheId);
  if (lien === null || lien.occupationIds.length === 0) return null;
  const { rows: t } = await query<{ jour: string; heure: string | null; lot_id: string | null; confiee: string; adresse: string | null; code_postal: string | null; commune: string | null }>(
    `SELECT to_char(t.jour, 'YYYY-MM-DD') AS jour, to_char(t.heure, 'HH24:MI') AS heure, t.lot_id::text, t.confiee_a_libelle AS confiee,
            l.adresse, l.code_postal, l.commune
       FROM gestion_tache t LEFT JOIN gestion_annuaire_lot l ON l.id = t.lot_id WHERE t.id = $1`, [tacheId]);
  const tache = t[0];
  if (tache === undefined) return null;
  const e = await encartDuBail(lien.occupationIds[0]).catch(() => null);
  const fiche = e === null ? null : ficheDepuisEncart(e, { occupationIds: lien.occupationIds });
  const valeurFiche = (cle: string): string | null => fiche?.logement.find((x) => x.cle === cle)?.valeur ?? null;
  const { rows: pr } = await query<{ recu: string | null; fin: string | null }>(
    `SELECT max(recu_le)::text AS recu, max(date_max)::text AS fin FROM gestion_location_preavis
      WHERE occupation_id = ANY($1::bigint[]) AND remplace_le IS NULL AND annule_le IS NULL`, [lien.occupationIds]).catch(() => ({ rows: [] as { recu: string | null; fin: string | null }[] }));
  const etat = (await etatsDesRdv([{ sorte: lien.sorte, tacheId, jour: tache.jour, heure: tache.heure }]).catch(() => new Map<string, EtatLocataires | null>()))
    .get(`${lien.sorte}:${tacheId}`) ?? null;
  const reponses = (await reponsesDesTaches([tacheId]).catch(() => new Map<number, ReponseDuCollegue[]>())).get(tacheId) ?? [];
  const { rows: fixe } = await query<{ par: string | null }>(
    `SELECT auteur_libelle AS par FROM gestion_tache_action WHERE tache_id = $1 AND action = 'creation' ORDER BY id LIMIT 1`, [tacheId]).catch(() => ({ rows: [] as { par: string | null }[] }));
  const base = (o.siteUrl ?? '').trim().replace(/\/+$/, '');
  const lotId = tache.lot_id === null ? null : Number(tache.lot_id);
  const numeroLot = valeurFiche('lot');
  const lots = [
    ...(numeroLot !== null ? [`lot n° ${numeroLot}${e?.type ? ` (${e.type})` : ''}`] : []),
    ...(fiche?.annexes ?? []).map((a) => `${a.type} : lot n° ${a.numeroLot ?? 'non renseigné'}${a.numero ? ` — ${a.place ? 'place' : 'n°'} ${a.numero}` : ''}`),
  ];
  const adresse = adresseComplete(tache.adresse, tache.code_postal, tache.commune) ?? e?.adresse ?? null;
  const locataires = (fiche?.locataires ?? []).map((l) => ({ nom: nomFiche(l), telephones: l.telephones, emails: l.emails, entree: l.entree }));
  return {
    sorte: lien.sorte,
    lienCompteRendu: lien.sorte === 'previsite' && base !== '' ? `${base}${cheminCompteRendu(lien.occupationIds[0])}` : null,
    mentionLien: o.lienLocal ? MENTION_LIEN_LOCAL : null,
    bien: {
      adresse, batiment: e === null ? null : batimentOuCage(e), etage: e === null ? null : etageFr(e.etage), porte: e?.porte ?? null,
      type: e === null ? null : [e.type, e.meuble === true ? 'meublé' : e.meuble === false ? 'non meublé' : null].filter((x) => x).join(' · ') || null, lots,
    },
    acces: {
      digicodes: e === null ? null : lignesEncart(e).find((x) => x.cle === 'digicode')?.valeur ?? null,
      informations: e?.precisionAcces ?? null,
      ascenseur: e === null || e.ascenseur === null ? null : e.ascenseur ? 'oui' : 'non',
    },
    locataires,
    preavis: { recuLe: pr[0]?.recu ?? lien.recuLe ?? null, finLe: pr[0]?.fin ?? null },
    confirmationLocataires: etat === null ? null : motCartoucheLocataires(etat),
    proprietaires: (fiche?.proprietaires ?? []).map((p) => ({ nom: nomFiche(p), telephones: p.telephones, emails: p.emails })),
    collaborateurs: reponses.length > 0
      ? reponses.map((r) => `${r.libelle} — ${r.statut === null ? 'statut non renseigné' : RAPPEL_STATUT[r.statut]}`)
      : [tache.confiee].filter((x) => (x ?? '').trim() !== ''),
    fixePar: fixe[0]?.par ?? null,
    lienFiche: lotId === null ? null : lienFicheBien(base === '' ? null : base, lotId),
    noms: locataires.map((l) => l.nom),
    adresseTitre: adresse,
  };
}

/** LE TITRE ET LA DESCRIPTION du rendez-vous de cette tâche, ou `null` (tâche ordinaire). LECTURE SEULE. */
export async function contenuRdvAgenda(tacheId: number, o: { siteUrl: string | null; lienLocal: boolean }): Promise<ContenuRdvAgenda | null> {
  const d = await donneesRdvAgenda(tacheId, o);
  return d === null ? null : { titre: titreRdvAgenda(d.sorte, d.noms, d.adresseTitre), description: descriptionRdvAgenda(d) };
}

/**
 * LA PASSE DE RAFRAÎCHISSEMENT : chaque rendez-vous de préavis à venir, à faire, déjà posé dans un agenda, dont le contenu ne correspond plus à
 * la dernière empreinte envoyée, est remis à jour (`synchroniserTache` : modification de notre événement). Réglage coupé : rien. Ne lève jamais.
 */
export async function rafraichirRdvAgenda(o: { limite?: number } = {}): Promise<{ verifies: number; misAJour: number; echecs: number }> {
  const bilan = { verifies: 0, misAJour: 0, echecs: 0 };
  try {
    if (!(await lireReglageAgenda())) return bilan;
    const sources: string[] = [];
    if (await previsiteDisponible().catch(() => false)) sources.push('SELECT tache_id FROM gestion_location_previsite WHERE clos_le IS NULL AND tache_id IS NOT NULL');
    if (await edlsDisponible().catch(() => false)) sources.push('SELECT tache_id FROM gestion_location_edls WHERE clos_le IS NULL');
    if (sources.length === 0) return bilan;
    const { rows } = await query<{ id: string }>(
      `SELECT DISTINCT t.id::text AS id FROM gestion_tache t
        WHERE t.id IN (${sources.join(' UNION ')}) AND t.etat = 'a_faire' AND t.jour >= (now() AT TIME ZONE 'Europe/Paris')::date
          AND (t.google_evenement_id IS NOT NULL OR EXISTS (SELECT 1 FROM gestion_tache_invite i WHERE i.tache_id = t.id AND i.google_evenement_id IS NOT NULL))
        ORDER BY 1 LIMIT $1`, [o.limite ?? 50]);
    const adresse = adresseApplication();
    for (const r of rows) {
      const id = Number(r.id);
      bilan.verifies += 1;
      const c = await contenuRdvAgenda(id, { siteUrl: adresse.base, lienLocal: adresse.locale });
      if (c === null) continue;
      const { rows: dernier } = await query<{ detail: string | null }>(
        `SELECT detail FROM gestion_tache_agenda_appel WHERE tache_id = $1 AND resultat = 'ok' AND operation IN ('creation', 'modification')
          ORDER BY id DESC LIMIT 1`, [id]);
      if ((dernier[0]?.detail ?? null) === `${PREFIXE_EMPREINTE}${empreinteContenuRdv(c)}`) continue;
      await withTransaction((q) => marquerASynchroniser(q, id));
      const s = await synchroniserTache(id);
      if (s.etat === 'echec') bilan.echecs += 1; else bilan.misAJour += 1;
    }
  } catch (e) {
    console.error('[rendez-vous/agenda] rafraîchissement impossible', (e as Error)?.message);
  }
  return bilan;
}
