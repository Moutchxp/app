/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — UN SEUL GESTE : « VALIDER » (OU « REFUSER ») (Arno, 05/12/2026) ═════════════════════════════════════════════════
 *
 * Toute valeur reçue du propriétaire a UN état : « À valider » (rouge). Deux cas en base :
 *   · recopiée dans la fiche à la réception (le champ était vide) : `etat = 'recu'`, pas encore validée (`pris_en_compte_le` vide) ;
 *   · jamais recopiée (coordonnées, données communes à l'immeuble, taxe foncière, champ déjà rempli) : `etat = 'propose'`.
 * « Valider » : la première est simplement marquée validée ; la seconde est ÉCRITE dans la fiche à ce moment-là, par l'écriture existante de sa donnée
 * (fiche du propriétaire, colonne du bien, fiche de l'annexe, bâtiment, registre des digicodes, AG de l'immeuble, annuaire des syndics, taxe foncière).
 * Elle passe en VERT (« Validé le … par … »). « Refuser » : une valeur recopiée est RETIRÉE de la fiche (le champ retrouve sa valeur d'avant, vide), et la
 * valeur refusée reste lisible dans le suivi (barrée, « Refusé le … par … ») ; tout est journalisé, rien n'est perdu.
 */
import { query, withTransaction } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { modifierPersonne } from '../../gestion/annuaireEditionRepo';
import { ecrireDigicodesDuBien, realignerBatimentDuBien } from '../../gestion/digicodesBienRepo';
import { RefusDigicode } from '../../gestion/digicodesRepo';
import { rapprocherNoms } from '../../gestion/doublonSyndic';
import { journaliser as journaliserBien } from '../encartBienRepo';
import { DPE_NON_SOUMIS } from '../bienComplet';
import { syndicsConnus } from '../creationBienRepo';
import { immeubleAgDuLot, enregistrerAg, enregistrerAgoDuDecompte, enregistrerProchaineAg } from '../immeubleAgRepo';
import { rattacherSyndicAuBien } from '../syndicLocationRepo';
import { enregistrerAnneeTf } from '../taxeFonciereRepo';
import { ecrireAnnexe } from './annexesRepo';
import { descripteur, libelleComplet, lireCleAnnexe, lireCleDigicodeEntree, type AdresseSaisie, type ValeurNormalisee } from './catalogue';
import { ecrireDigicodeEntree, ecrireEquipements } from './ecritureReponseRepo';
import { completerIdentite, journaliser, lireLot } from './demandeRepo';
import { aDemanderEncore, COLONNES_BIEN, reclasserDemandesOuvertes } from './traitementRepo';
import { lireCleEntretien } from './pieces';
import { enregistrerClotureDuProprietaire } from './clotureComptesRepo';
import { ecrireEntretienValide, rangerPiecesValidees, refuserPieces } from './piecesRepo';
import { corrigerDateAgo, datesAgoEnregistrees, ecartsEnBase } from './ecartAgoRepo';
import { dateEnregistreePour, estCleDateAgo, memeAnnee, MOTIF_ECART_A_TRANCHER, type CleDateAgo } from './ecartAgo';
import { dateAgoFr } from './agoConnues';

export type IssueValidation = { etat: 'ok'; data: { valides: string[]; refus: { cle: string; motif: string }[] } } | { etat: 'refus'; motif: string };

interface DemandeV { id: number; lot_id: number | null; proprietaire_id: number; statut: string; champs: string[] }
async function lireDemandeV(id: number): Promise<DemandeV | null> {
  const { rows } = await query<{ id: string; lot_id: string | null; proprietaire_id: string; statut: string; champs: string[] }>(
    'SELECT id::text, lot_id::text, proprietaire_id::text, statut, champs FROM location_complement_demande WHERE id = $1', [id]);
  const r = rows[0];
  return r === undefined ? null : { id: Number(r.id), lot_id: r.lot_id === null ? null : Number(r.lot_id), proprietaire_id: Number(r.proprietaire_id), statut: r.statut, champs: r.champs };
}
const lisible = (v: unknown): string => (v === null || v === undefined ? '—' : typeof v === 'boolean' ? (v ? 'Oui' : 'Non')
  : typeof v === 'object' ? `${(v as AdresseSaisie).voie}, ${(v as AdresseSaisie).codePostal} ${(v as AdresseSaisie).commune}` : String(v));

/**
 * Les valeurs « À valider » d'une demande (toutes, ou une clé). 🔴🔴 (Arno, 15/12/2026) `ecart` : la date d'AGO ENREGISTRÉE quand le propriétaire en a donné
 * une autre et que l'agence n'a pas encore tranché (565) ; sinon `null`.
 */
async function aValider(id: number, cle: string | null): Promise<{ cle: string; etat: 'recu' | 'propose'; v: ValeurNormalisee; ecart: string | null }[]> {
  const { rows } = await query<{ cle: string; etat: 'recu' | 'propose'; v: ValeurNormalisee }>(`SELECT cle, etat, valeur_proposee AS v FROM location_complement_champ
    WHERE demande_id = $1 AND ($2::text IS NULL OR cle = $2)
      AND (etat = 'propose' OR (etat = 'recu' AND origine = 'proprietaire' AND pris_en_compte_le IS NULL)) ORDER BY id`, [id, cle]);
  const ecarts = rows.length > 0 && (await ecartsEnBase()) ? new Map((await query<{ cle: string; e: string }>(`SELECT cle, ecart_enregistree::text AS e FROM location_complement_champ
    WHERE demande_id = $1 AND ecart_enregistree IS NOT NULL AND ecart_decision IS NULL`, [id])).rows.map((x) => [x.cle, x.e])) : new Map<string, string>();
  return rows.map((r) => ({ ...r, ecart: ecarts.get(r.cle) ?? null }));
}

/**
 * ÉCRIRE une valeur dans la fiche (à la validation d'une valeur jamais recopiée, ou quand l'agence complète une rubrique « à valider toujours »).
 * Rend `null` (écrite) ou le motif du refus (rien d'écrit). `toutes` : les autres valeurs reçues de la demande (la taxe foncière s'écrit en paire).
 */
export async function ecrireValeur(d: DemandeV, cle: string, v: ValeurNormalisee, auteur: Auteur, toutes: ReadonlyMap<string, ValeurNormalisee> = new Map(),
  /** 🔴 (05/12/2026) le titre de la ligne d'Historique du bien (« Modifié par l'agence » quand le suivi modifie une valeur) */ titreJournal = 'Valeur du propriétaire, validée'): Promise<string | null> {
  const desc = descripteur(cle);
  if (desc === undefined) return 'Champ inconnu.';
  // le PROPRIÉTAIRE : sa fiche
  if (desc.cible === 'proprietaire') {
    if (cle === 'prenom' || cle === 'adresseResidence') {
      const champs = cle === 'prenom' ? { prenom: String(v) } : { adresse: (v as AdresseSaisie).voie, codePostal: (v as AdresseSaisie).codePostal, commune: (v as AdresseSaisie).commune };
      const r = await modifierPersonne('proprietaire', d.proprietaire_id, champs, auteur);
      return r.etat === 'ok' ? null : ('motif' in r ? r.motif : 'Refusé par la fiche du propriétaire.');
    }
    const r = await completerIdentite(d.proprietaire_id, { [cle]: v } as never, auteur);
    return r.ecrits.includes(cle) ? null : (r.motifs.join(' ') || 'Refusé par la fiche du propriétaire.');
  }
  if (d.lot_id === null) return 'Cette demande ne vise aucun bien.';
  const lotId = d.lot_id;
  const journal = async (avant: string | null, titre = titreJournal): Promise<void> => {
    await journaliserBien(lotId, { titre }, [{ champ: libelleComplet(cle), avant: avant ?? '—', apres: lisible(v) }], auteur).catch(() => undefined);
  };
  // 🔴🔴 (Arno, 14/12/2026) le dernier ENTRETIEN : écrit par le module Entretiens, comme à la main (avec l'attestation : « Facture reçue »)
  if (lireCleEntretien(cle) !== null) {
    const r = await ecrireEntretienValide(d, cle, String(v), auteur);
    if (r === null) await journal(null);
    return r;
  }
  // 🔴🔴 (Arno, 14/12/2026) le DÉCOMPTE DE CHARGES ANNUEL : hors fiche du bien — rien n'y est écrit ; la valeur validée reste DANS LA DEMANDE, où le suivi
  //    des 20 % la retrouve (même bien, même exercice) ; 🔴 (A) ③ la date de son AGO devient une AG TENUE OFFICIELLE de la copropriété (jamais en double)
  if (desc.bloc === 'decompte') {
    // 🔴🔴 (Arno, 15/12/2026) « à la validation : si la copropriété n'avait pas de date de clôture, celle du propriétaire est enregistrée (journalisée,
    //    auteur, date) » — par le geste de la fiche copropriété ; une date saisie depuis est gardée
    if (cle === 'decompteCloture') {
      const r = await enregistrerClotureDuProprietaire(lotId, v, auteur);
      if (r.motif !== null) return r.motif;
      await journal(null, r.ecrite ? 'Date de clôture des comptes de la copropriété, donnée par le propriétaire : enregistrée sur la copropriété'
        : 'Date de clôture des comptes donnée par le propriétaire : la copropriété en avait déjà une (gardée)');
      return null;
    }
    if (cle === 'decompteAgo') {
      const i = await immeubleAgDuLot(lotId).catch(() => null);
      if (i !== null) {
        const r = await enregistrerAgoDuDecompte(i, String(v), lotId, auteur);
        if (!r.ok) return r.motif;
      }
    }
    await journal(null, 'Décompte de charges annuel, validé (information complémentaire, hors fiche du bien : gardé avec la demande)');
    return null;
  }
  // 🔴🔴 (Arno, 14/12/2026) le digicode d'UNE ENTRÉE : le registre des digicodes, en première valeur (jamais à la place d'un code connu)
  if (lireCleDigicodeEntree(cle) !== null) return ecrireDigicodeEntree(lotId, cle, v, auteur);
  // 🔴🔴 (Arno, 14/12/2026) « Entretien à prévoir » (les équipements à entretenir) : le module Entretiens, comme à la main
  if (cle === 'entretien') return ecrireEquipements(lotId, v, auteur);
  // une ANNEXE de ce bien
  if (lireCleAnnexe(cle) !== null) {
    const r = await withTransaction((q) => ecrireAnnexe(q, lotId, cle, v, true));
    if (!r.ecrit) return 'Cette annexe n’est plus rattachée au bien (ou n’est pas à une autre adresse) : rien n’a été écrit.';
    await journal(r.avant);
    return null;
  }
  const lot = await lireLot(lotId);
  const avant = (lot?.etat as unknown as Record<string, unknown> | undefined)?.[cle];
  switch (cle) {
    case 'batiment':
    case 'escalier': {
      await withTransaction(async (q) => {
        await q(`UPDATE gestion_annuaire_lot SET ${cle} = $2 WHERE id = $1`, [lotId, String(v).slice(0, 40)]);
        if (cle === 'batiment') await realignerBatimentDuBien(q, lotId, String(v), auteur);
      });
      await journal(avant === null || avant === undefined ? null : String(avant));
      return null;
    }
    case 'digicode': {
      try {
        const refus = await withTransaction((q) => ecrireDigicodesDuBien(q, lotId, { batiment: null, batimentConfirme: false, commun: { code: String(v), aucun: false },
          codeBatiment: null, autres: [] }, 'fiche_bien', auteur));
        return refus;
      } catch (e) {
        return e instanceof RefusDigicode ? e.message : `Le digicode n’a pas pu être enregistré : ${(e as Error).message}`;
      }
    }
    // 🔴🔴 (Arno, 14/12/2026) le bloc « Assemblée générale (AGO) » : la DERNIÈRE AGO comme avant (« derniereAg », celle des demandes d'avant), la PROCHAINE
    //    dans l'historique des AG (officielle)
    case 'derniereAg':
    case 'agoDerniere': {
      const i = await immeubleAgDuLot(lotId);
      if (i === null) return 'Ce bien n’a pas d’immeuble (parking nu) : la date d’AG ne s’y range pas.';
      const r = await enregistrerAg(i, String(v), lotId, auteur, 'fiche_bien');
      return r.ok ? null : r.motif;
    }
    case 'agoProchaine': {
      const i = await immeubleAgDuLot(lotId);
      if (i === null) return 'Ce bien n’a pas d’immeuble (parking nu) : la date d’AG ne s’y range pas.';
      const r = await enregistrerProchaineAg(i, String(v), lotId, auteur);
      return r.ok ? null : r.motif;
    }
    case 'syndic': {
      // un syndic déjà rattaché au bien (par l'agence) : la réponse est prise acte, rien n'est remplacé
      const { rows } = await query<{ s: string | null; adresse: string | null; cp: string | null; commune: string | null }>(
        'SELECT syndic_id::text AS s, adresse, code_postal AS cp, commune FROM gestion_annuaire_lot WHERE id = $1', [lotId]);
      if (rows[0]?.s !== null && rows[0]?.s !== undefined) return null;
      const memes = (await syndicsConnus()).filter((x) => rapprocherNoms(x.nom, String(v)) === 'identique');
      if (memes.length !== 1) {
        return memes.length === 0 ? `Aucun syndic « ${String(v)} » dans notre annuaire : rattachez-le depuis la fiche du bien (bloc Syndic), puis validez.`
          : `Plusieurs syndics s’appellent « ${String(v)} » : choisissez le bon depuis la fiche du bien (bloc Syndic), puis validez.`;
      }
      const r = await rattacherSyndicAuBien(lotId, { id: memes[0]!.id }, { libelle: rows[0]?.adresse ?? '', codePostal: rows[0]?.cp ?? '', commune: rows[0]?.commune ?? '' }, auteur,
        'le suivi « Compléments propriétaires »');
      if (!r.ok) return r.motif;
      await journal(null);
      return null;
    }
    case 'taxeFonciereMontant':
    case 'taxeFonciereAnnee': {
      const montant = cle === 'taxeFonciereMontant' ? v : toutes.get('taxeFonciereMontant');
      const annee = cle === 'taxeFonciereAnnee' ? v : toutes.get('taxeFonciereAnnee');
      if (montant === undefined || annee === undefined) {
        return `La taxe foncière se valide avec son ${cle === 'taxeFonciereMontant' ? 'année' : 'montant'} : il manque dans la réponse (saisissez-la dans la fiche du bien).`;
      }
      const r = await enregistrerAnneeTf({ lotId, annee, montant, confirmer: true, origine: 'fiche' }, auteur);
      return r.etat === 'ok' ? null : ('motif' in r ? r.motif : 'La taxe foncière n’a pas pu être enregistrée.');
    }
    default: break;
  }
  // une colonne du bien : la valeur du propriétaire REMPLACE (la décision du collaborateur), dite dans l'historique du bien
  if (cle === 'dpeClasse' && v === DPE_NON_SOUMIS) await query(`UPDATE gestion_annuaire_lot SET dpe_non_soumis = true, dpe_classe = NULL, dpe_date = NULL WHERE id = $1`, [lotId]);
  else if (cle === 'dpeClasse') await query(`UPDATE gestion_annuaire_lot SET dpe_classe = $2, dpe_non_soumis = NULL WHERE id = $1`, [lotId, v]);
  else {
    const c = COLONNES_BIEN[cle];
    if (c === undefined) return 'Ce champ ne s’écrit pas ici.';
    await query(`UPDATE gestion_annuaire_lot SET ${c.colonne} = $2 WHERE id = $1`, [lotId, v]);
  }
  await journal(avant === null || avant === undefined ? null : lisible(avant));
  return null;
}

/**
 * 🔴🔴 (Arno, 15/12/2026) « CONFIRMER LA NOUVELLE DATE » d'un écart : « la confirmer et écraser la date de l'AGO de l'année déjà enregistrée dans le système ».
 * La même année : l'AGO enregistrée est CORRIGÉE (`corrigerDateAgo` : une ligne de plus, l'ancienne reste dans l'historique des AG) ; une autre année :
 * l'AGO s'ajoute, par l'écriture de la rubrique (comme un « Valider »). La date enregistrée a changé depuis la réponse (plus aucune AGO à cette date) : la
 * date du propriétaire y est déjà → rien à écrire ; une autre → refusé, en le disant (jamais d'écrasement à l'aveugle). Rend `null` ou le motif du refus.
 */
async function confirmerDateAgo(d: DemandeV, cle: CleDateAgo, saisie: string, enregistree: string, auteur: Auteur, toutes: ReadonlyMap<string, ValeurNormalisee>): Promise<string | null> {
  if (d.lot_id === null) return 'Cette demande ne vise aucun bien.';
  const lotId = d.lot_id;
  if (!memeAnnee(saisie, enregistree)) return ecrireValeur(d, cle, saisie, auteur, toutes);
  const r = await corrigerDateAgo(lotId, cle, enregistree, saisie, auteur);
  if (r.etat === 'refus') return r.motif;
  if (r.etat === 'indisponible') return ecrireValeur(d, cle, saisie, auteur, toutes);
  if (r.etat === 'absente') {
    const maintenant = dateEnregistreePour(cle, await datesAgoEnregistrees(lotId));
    if (maintenant === null) return ecrireValeur(d, cle, saisie, auteur, toutes);
    if (maintenant !== saisie) {
      return `La date d’AGO enregistrée pour la copropriété a changé depuis la réponse (aujourd’hui : ${dateAgoFr(maintenant)}) : vérifiez-la sur la fiche copropriété, puis tranchez.`;
    }
  }
  // le décompte : sa date validée reste DANS LA DEMANDE (le suivi des 20 % la retrouve) — sa ligne d'historique du bien, comme un « Valider »
  if (cle === 'decompteAgo') {
    await journaliserBien(lotId, { titre: 'Décompte de charges annuel, validé (information complémentaire, hors fiche du bien : gardé avec la demande)' },
      [{ champ: libelleComplet(cle), avant: '—', apres: lisible(saisie) }], auteur).catch(() => undefined);
  }
  return null;
}

/**
 * « Valider » une valeur (ou, `cle` nulle, « Tout valider ») : chacune passe en VERT ; une valeur jamais recopiée est écrite dans la fiche à ce moment-là.
 * Une valeur que la fiche refuse reste « À valider », avec le motif (les autres sont validées). Le classement de la demande est revu ensuite.
 * 🔴🔴 (Arno, 15/12/2026) une date d'AGO en ÉCART n'est jamais validée en masse : « Tout valider » la laisse à trancher (et le dit) ; sur sa ligne,
 * « Valider » vaut « Confirmer la nouvelle date » (la décision est gardée et journalisée).
 */
export async function validerValeurs(id: number, cle: string | null, auteur: Auteur): Promise<IssueValidation> {
  const d = await lireDemandeV(id);
  if (d === null) return { etat: 'refus', motif: 'Demande introuvable.' };
  const liste = await aValider(id, cle);
  if (liste.length === 0) return { etat: 'refus', motif: cle === null ? 'Aucune information à valider.' : 'Cette information n’est pas à valider.' };
  const toutes = new Map((await aValider(id, null)).map((x) => [x.cle, x.v]));
  const valides: string[] = []; const refus: { cle: string; motif: string }[] = [];
  const confirmees: { cle: string; enregistree: string; saisie: string }[] = [];
  const deja = new Set<string>();
  for (const x of liste) {
    if (deja.has(x.cle)) continue;
    const ecart = x.ecart !== null && estCleDateAgo(x.cle) && typeof x.v === 'string' ? { cle: x.cle, enregistree: x.ecart, saisie: x.v } : null;
    if (ecart !== null && cle === null) { refus.push({ cle: x.cle, motif: MOTIF_ECART_A_TRANCHER }); continue; }
    const motif = ecart !== null ? await confirmerDateAgo(d, ecart.cle, ecart.saisie, ecart.enregistree, auteur, toutes).catch((e: unknown) => `Erreur : ${(e as Error).message}`)
      : x.etat === 'recu' ? null : await ecrireValeur(d, x.cle, x.v, auteur, toutes).catch((e: unknown) => `Erreur : ${(e as Error).message}`);
    // la taxe foncière s'écrit EN PAIRE : son autre moitié est validée avec elle
    const paire = x.etat === 'propose' && (x.cle === 'taxeFonciereMontant' || x.cle === 'taxeFonciereAnnee') && motif === null
      ? [x.cle, x.cle === 'taxeFonciereMontant' ? 'taxeFonciereAnnee' : 'taxeFonciereMontant'] : [x.cle];
    if (motif !== null) { refus.push({ cle: x.cle, motif }); continue; }
    for (const k of paire) {
      deja.add(k);
      await query(`UPDATE location_complement_champ SET etat = 'recu', origine = 'proprietaire', pris_en_compte_le = now(), pris_en_compte_par = $3
        WHERE demande_id = $1 AND cle = $2 AND (etat = 'propose' OR (etat = 'recu' AND pris_en_compte_le IS NULL))`, [id, k, auteur.libelle]);
      valides.push(k);
    }
    // 🔴🔴 (Arno, 15/12/2026) l'écart tranché : « confirmée », qui, quand (la date d'avant reste lisible : sur la rubrique, et dans l'historique des AG)
    if (ecart !== null) {
      await query(`UPDATE location_complement_champ SET ecart_decision = 'confirmee', ecart_decide_le = now(), ecart_decide_par = $3
        WHERE demande_id = $1 AND cle = $2 AND ecart_enregistree IS NOT NULL AND ecart_decision IS NULL`, [id, x.cle, auteur.libelle]);
      confirmees.push(ecart);
    }
  }
  if (valides.length > 0) await journaliser((s, p) => query(s, p), { demandeId: id, evenement: 'valider', resultat: 'ok', auteur, detail: { cles: valides, refus, tout: cle === null } }); // tout : par le bouton « Tout valider »
  if (confirmees.length > 0) await journaliser((s, p) => query(s, p), { demandeId: id, evenement: 'ecart_ago', resultat: 'confirmee', auteur, detail: { ecarts: confirmees } });
  // 🔴🔴 (Arno, 14/12/2026) LES PIÈCES JOINTES des informations validées : rangées dans le Drive du bien À LA VALIDATION (jamais à la réception), à leur
  //    place et à leur année ; jamais bloquant (une issue par pièce, gardée)
  if (valides.length > 0) await rangerPiecesValidees(id, valides, auteur).catch((e: unknown) => console.error('[complement] rangement des pièces', (e as Error)?.message));
  await reclasserDemandesOuvertes({ demandeId: id }, auteur);
  await classerDemandesTerminees({ demandeId: id }, auteur);
  if (valides.length === 0) return { etat: 'refus', motif: [...new Set(refus.map((r) => r.motif))].join(' ') };
  return { etat: 'ok', data: { valides, refus } };
}

/** 🔴🔴 (Arno, 15/12/2026) « Confirmer la nouvelle date » : la valeur du propriétaire, validée — seulement une date d'AGO en écart, encore à trancher. */
export async function confirmerEcartAgo(id: number, cle: string, auteur: Auteur): Promise<IssueValidation> {
  const [x] = (await aValider(id, cle)).filter((y) => y.ecart !== null);
  if (x === undefined) return { etat: 'refus', motif: 'Aucune date d’AGO à trancher pour cette information (déjà tranchée ?) : rechargez la page.' };
  return validerValeurs(id, cle, auteur);
}

/**
 * 🔴🔴 (Arno, 15/12/2026) « IGNORER » un écart : « garde l'enregistrée ; décision journalisée ». Rien n'est écrit sur la copropriété ; l'information du
 * propriétaire est close (prise en compte : décision « ignorée », qui, quand) et sa date reste lisible sur la rubrique ; le décompte garde la date ENREGISTRÉE
 * comme date de son AGO (le suivi des 20 %, l'année de son dossier Drive). Le classement de la demande est revu ensuite.
 */
export async function ignorerEcartAgo(id: number, cle: string, auteur: Auteur): Promise<IssueValidation> {
  const d = await lireDemandeV(id);
  if (d === null) return { etat: 'refus', motif: 'Demande introuvable.' };
  const [x] = (await aValider(id, cle)).filter((y) => y.ecart !== null);
  if (x === undefined) return { etat: 'refus', motif: 'Aucune date d’AGO à trancher pour cette information (déjà tranchée ?) : rechargez la page.' };
  const fait = await withTransaction(async (q) => {
    const { rows } = await q<{ id: string }>(`UPDATE location_complement_champ SET etat = 'recu', origine = 'proprietaire', pris_en_compte_le = now(), pris_en_compte_par = $3,
        ecart_decision = 'ignoree', ecart_decide_le = now(), ecart_decide_par = $3
      WHERE demande_id = $1 AND cle = $2 AND ecart_enregistree IS NOT NULL AND ecart_decision IS NULL
        AND (etat = 'propose' OR (etat = 'recu' AND pris_en_compte_le IS NULL)) RETURNING id::text`, [id, cle, auteur.libelle]);
    if (rows.length === 0) return false;
    await journaliser(q, { demandeId: id, evenement: 'ecart_ago', resultat: 'ignoree', auteur, detail: { cle, enregistree: x.ecart, saisie: lisible(x.v) } });
    return true;
  });
  if (!fait) return { etat: 'refus', motif: 'Aucune date d’AGO à trancher pour cette information (déjà tranchée ?) : rechargez la page.' };
  // le document du décompte se range comme à la validation (à l'année de la date ENREGISTRÉE)
  if (cle === 'decompteAgo') await rangerPiecesValidees(id, [cle], auteur).catch((e: unknown) => console.error('[complement] rangement des pièces', (e as Error)?.message));
  await reclasserDemandesOuvertes({ demandeId: id }, auteur);
  await classerDemandesTerminees({ demandeId: id }, auteur);
  return { etat: 'ok', data: { valides: [cle], refus: [] } };
}

/**
 * « Refuser » une valeur « À valider » : jamais recopiée → rien dans la fiche ; recopiée à la réception → RETIRÉE de la fiche (le champ retrouve sa valeur
 * d'avant : vide), seulement si la fiche porte encore cette valeur (une saisie faite depuis n'est jamais écrasée). Barrée dans le suivi, journalisée ;
 * la rubrique manque de nouveau (une demande « complétée » repasse en « Retour partiel »).
 */
export async function refuserValeur(id: number, cle: string, auteur: Auteur): Promise<IssueValidation> {
  const d = await lireDemandeV(id);
  if (d === null) return { etat: 'refus', motif: 'Demande introuvable.' };
  const [x] = await aValider(id, cle);
  if (x === undefined) return { etat: 'refus', motif: 'Cette information n’est pas à valider.' };
  let note: string | null = null;
  if (x.etat === 'recu' && d.lot_id !== null) {
    const lotId = d.lot_id;
    const retire = await withTransaction(async (q) => {
      const a = lireCleAnnexe(cle);
      if (a !== null) {
        const col = a.champ === 'adresse' ? 'adresse' : ({ etage: 'etage', porte: 'porte', numLotCopro: 'num_lot_copro', parkingType: 'parking_type', parkingSituation: 'parking_situation' } as Record<string, string>)[a.champ]!;
        const val = a.champ === 'adresse' ? (x.v as AdresseSaisie).voie : String(x.v);
        const { rows } = await q<{ id: string }>(`UPDATE gestion_annuaire_lot SET ${col} = NULL${a.champ === 'adresse' ? ', code_postal = NULL, commune = NULL' : ''}
          WHERE id = $1 AND ${col}::text = $2 AND id IN (SELECT annexe_id FROM gestion_lot_annexe WHERE parent_id = $3) RETURNING id::text`, [Number(a.repere), val, lotId]);
        return rows.length > 0;
      }
      if (cle === 'dpeClasse' && x.v === DPE_NON_SOUMIS) {
        return (await q<{ id: string }>(`UPDATE gestion_annuaire_lot SET dpe_non_soumis = NULL WHERE id = $1 AND dpe_non_soumis IS TRUE AND dpe_classe IS NULL RETURNING id::text`, [lotId])).rows.length > 0;
      }
      const c = COLONNES_BIEN[cle];
      if (c === undefined) return false;
      const egal = c.sorte === 'bool' ? `${c.colonne} = $2::boolean` : c.sorte === 'nombre' || c.sorte === 'entier' ? `${c.colonne}::numeric = $2::numeric` : `${c.colonne}::text = $2::text`;
      return (await q<{ id: string }>(`UPDATE gestion_annuaire_lot SET ${c.colonne} = NULL WHERE id = $1 AND ${egal} RETURNING id::text`, [lotId, x.v])).rows.length > 0;
    });
    if (retire) await journaliserBien(lotId, { titre: 'Valeur du propriétaire refusée (retirée de la fiche)' }, [{ champ: libelleComplet(cle), avant: lisible(x.v), apres: '—' }], auteur).catch(() => undefined);
    else note = 'La fiche porte désormais une autre valeur (saisie depuis) : elle est gardée.';
  }
  await withTransaction(async (q) => {
    await q(`UPDATE location_complement_champ SET etat = 'refuse', refuse_le = now(), refuse_par = $3, rempli_par_libelle = $3 WHERE demande_id = $1 AND cle = $2`, [id, cle, auteur.libelle]);
    await journaliser(q, { demandeId: id, evenement: 'refuser', resultat: 'ok', auteur, detail: { cle, valeur: lisible(x.v), ...(note !== null ? { note } : {}) } });
  });
  // 🔴 (Arno, 14/12/2026) les pièces jointes d'une valeur refusée : marquées « refusées », jamais rangées (la paire de la taxe foncière : l'avis va avec elle)
  await refuserPieces(id, cle === 'taxeFonciereAnnee' ? 'taxeFonciereMontant' : cle, auteur).catch((e: unknown) => console.error('[complement] pièces refusées', (e as Error)?.message));
  // la rubrique manque de nouveau : une demande « complétée » repasse en « Retour partiel » (les deux choix de la suite s'y offrent)
  if (d.statut === 'completee' && (await aDemanderEncore(d)).length > 0) {
    await query(`UPDATE location_complement_demande SET statut = 'retour_partiel', clos_le = NULL WHERE id = $1 AND statut = 'completee'`, [id]);
  }
  // la dernière décision : plus rien à valider ni à demander → « Classées définitivement »
  await classerDemandesTerminees({ demandeId: id }, auteur);
  return { etat: 'ok', data: { valides: [], refus: note === null ? [] : [{ cle, motif: note }] } };
}

/* ══ 🔴🔴 LE CLASSEMENT AUTOMATIQUE (Arno, 05/12/2026) ════════════════════════════════════════════════════════════════════════════════════════════
   Une demande COMPLÉTÉE qui n'a plus aucune information manquante ET plus aucune valeur « À valider » passe d'elle-même dans « Classées définitivement »,
   motif « Toutes les informations reçues ont été validées », journalisé au nom de l'auteur de la dernière décision (validation, refus, saisie de l'agence) ;
   liens fermés, plus aucune relance. « Retour complet » ne garde que les demandes complètes qui ont encore des valeurs à valider. Une valeur refusée qui
   rend sa rubrique vide la fait manquer : la demande repasse en « Retour partiel » (jamais classée). */
export const MOTIF_CLASSEMENT_AUTOMATIQUE = 'Toutes les informations reçues ont été validées';
export async function classerDemandesTerminees(filtre: { demandeId?: number } = {}, auteur: Auteur | null = null): Promise<number> {
  const { rows } = await query<{ id: string; lot_id: string | null; proprietaire_id: string; champs: string[] }>(`SELECT d.id::text, d.lot_id::text, d.proprietaire_id::text, d.champs
    FROM location_complement_demande d
    WHERE d.statut = 'completee' ${filtre.demandeId !== undefined ? 'AND d.id = $1' : ''}
      AND NOT EXISTS (SELECT 1 FROM location_complement_champ c WHERE c.demande_id = d.id
        AND (c.etat = 'propose' OR (c.etat = 'recu' AND c.origine = 'proprietaire' AND c.pris_en_compte_le IS NULL)))
      AND NOT EXISTS (SELECT 1 FROM location_complement_reponse r WHERE r.demande_id = d.id AND r.traite_le IS NULL)
    ORDER BY d.id LIMIT 500`, filtre.demandeId !== undefined ? [filtre.demandeId] : []);
  let n = 0;
  for (const r of rows) {
    const d = { id: Number(r.id), lot_id: r.lot_id === null ? null : Number(r.lot_id), proprietaire_id: Number(r.proprietaire_id), champs: r.champs };
    if ((await aDemanderEncore(d)).length > 0) continue;
    // l'auteur : celui du geste ; à défaut (recalcul à la lecture), celui de la dernière décision journalisée
    const qui: Auteur = auteur ?? await (async () => {
      const { rows: j } = await query<{ id: string | null; libelle: string | null }>(`SELECT auteur_id::text AS id, auteur_libelle AS libelle FROM location_complement_journal
        WHERE demande_id = $1 AND evenement IN ('valider', 'refuser', 'completer_agence', 'pris_en_compte', 'accepter_propose', 'refuser_propose', 'ecart_ago', 'valider_auto') AND auteur_libelle IS NOT NULL
        ORDER BY id DESC LIMIT 1`, [d.id]);
      return j[0] !== undefined ? { id: j[0].id === null ? null : Number(j[0].id), libelle: j[0].libelle! } : { id: null, libelle: 'Classement automatique' };
    })();
    const fait = await withTransaction(async (q) => {
      const { rows: u } = await q<{ id: string }>(`UPDATE location_complement_demande SET statut = 'classee', classement_motif = $2, relances_actives = false, prochaine_relance_le = NULL,
          clos_le = coalesce(clos_le, now()) WHERE id = $1 AND statut = 'completee' RETURNING id::text`, [d.id, MOTIF_CLASSEMENT_AUTOMATIQUE]);
      if (u.length === 0) return false;
      await q(`UPDATE location_complement_jeton SET ferme_le = now(), ferme_motif = 'classee' WHERE demande_id = $1 AND ferme_le IS NULL`, [d.id]);
      await journaliser(q, { demandeId: d.id, evenement: 'classer', resultat: 'ok', auteur: qui, detail: { motif: MOTIF_CLASSEMENT_AUTOMATIQUE, automatique: true } });
      return true;
    });
    if (fait) n++;
  }
  return n;
}
