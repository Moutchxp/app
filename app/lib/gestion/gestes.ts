/**
 * MODULE « GESTION » — LOT 4b : LES DEUX GESTES. C'est le seul fichier du module qui écrit à la demande d'un humain
 * (la capture, elle, écrit ce qu'elle relève). IMPUR : base.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 TROIS RÈGLES, VALABLES POUR CHAQUE GESTE — et aucune n'est négociable :
 *
 * ① ON NE SUPPRIME JAMAIS. Affecter, détacher, classer sans suite, rouvrir : tout est un CHANGEMENT D'ÉTAT ou une LIGNE
 *    DE PLUS. Une affectation défaite reste en base, inactive et datée ; un fil classé sans suite garde ses messages.
 * ② TOUT GESTE EST RÉVERSIBLE, et la réversibilité est un geste à part entière — pas une manipulation de base à faire
 *    « au besoin ». Ce qui ne se défait pas d'un clic ne se fait pas d'un clic.
 * ③ TOUT GESTE EST JOURNALISÉ, avec QUI et QUAND, dans un journal append-only. Le nom de l'auteur est FIGÉ en texte à
 *    côté de son identifiant : il restera lisible des années après, même si le compte est désactivé.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
import { jourParis as jourDeCreation, MOT_OUVERTURE_NON_MODIFIABLE } from './ouvertureEvenement';
import { ecrireConcernes } from './evenementConcerneRepo';
import { query, withTransaction, type RequeteTx } from '../db/client';
import { adresseProposee, nettoyerObjet } from './objet';
/* 🔴🔴 LOT ETAT-PAR-LA-FRISE — « ouvert » se deduit de la frise, et la cloture ne s'ecrit plus a la main. */
import { MOTIF_CLOTURE_PAR_LA_FRISE, etatDeTravail, sqlEvenementOuvertParLaFrise } from './etatParLaFrise';
import {
  deplacementsDeMailsDisponibles, evenementQualifieDisponible, mongaDisponible, rattacheDepuisDisponible,
} from './schema';
/* 🔴 LOT MONGA-LIEN-PAR-LE-GESTE — le lien référence Monga → événement, posé DANS la transaction du geste humain. */
import {
  MOTIF_LIEN_OUVERTURE, MOTIF_LIEN_RATTACHEMENT, PLAN_VIDE, poserLiensMonga, preparerLiensMonga,
  referencesMongaDuFil, referencesMongaDuMail, type LienParGeste,
} from './mongaLienGeste';
import { ORDRE_RATTACHES, sqlEvenementsRattaches } from './evenementRattache';
import {
  /* 🔴🔴 LOT RATTACHEMENT-PONCTUEL, POINT 0 — les bornes et la note, décidées par le module PUR. */
  bornesEvenement, categorieValide, noteEvenement, urgenceValide, type EvenementDuMail,
  /* 🔴🔴 (Arno, 10/12/2026) « Créer un événement » sans mail — la date de début, jugée par le module PUR. */
  debutEvenement,
} from './evenementQualite';
/* 🔴🔴 (Arno, 10/12/2026) l'intitulé obligatoire de la création SANS mail : la phrase du refus, dite une seule fois (module PUR). */
import { MOT_CATEGORIE_OBLIGATOIRE, MOT_INTITULE_OBLIGATOIRE, MOT_URGENCE_OBLIGATOIRE } from './evenementSansMail';
import { anneeParis } from '../temps/paris';

/**
 * LOT 4d-B2 — « cette affectation porte sur TOUT l'échange », en SQL.
 *
 * Depuis la migration 234, une affectation peut ne porter que sur UN mail. Les gestes d'échange (affecter, détacher)
 * doivent donc dire explicitement qu'ils ne s'occupent QUE des affectations d'échange — sans ce prédicat, détacher un
 * échange emporterait au passage les mails qu'on en avait sortis.
 *
 * ⚠️ La condition est VIDE tant que la 234 n'est pas appliquée : la colonne n'existe pas encore, et la nommer ferait
 * échouer la requête. La sonde se fait AVANT la transaction — dans une transaction, PostgreSQL l'abandonne à la
 * première erreur et aucun repli ne peut plus s'exécuter (piège mesuré au lot 4a).
 */
async function seulementLEchange(): Promise<string> {
  return (await deplacementsDeMailsDisponibles()) ? ' AND message_id IS NULL' : '';
}

/** Qui agit. `id` null = voie de secours (mot de passe partagé) : le libellé, lui, est TOUJOURS écrit. */
export interface Auteur { id: number | null; libelle: string }

export type Issue =
  /** `monga` : les références Monga que le geste a reliées (ou trouvées déjà suivies) — lot MONGA-LIEN-PAR-LE-GESTE. */
  | { ok: true; evenementId?: number; reference?: string; monga?: LienParGeste[] }
  | { ok: false; motif: string };

/**
 * ══ 🔴🔴 LOT MONGA-LIEN-PAR-LE-GESTE — RELIER LA RÉFÉRENCE MONGA, SEULEMENT SUR DEMANDE ═══════════════════════════
 *
 * `relierMonga: true` n'est passé QUE par les deux routes des gestes humains (`fils/:id/affectation`,
 * `messages/:id/affectation`). Le classement Monga de la relève appelle `deplacerMessage` SANS cette option : la
 * relève ne relie donc jamais rien — règle d'Arno, et la base la garde aussi (`gestion_monga_lien_humain_chk`).
 * Absente, chaque geste fait exactement ce qu'il faisait avant ce lot.
 */
export interface OptionsGeste { relierMonga?: boolean }

/** La 311 est-elle là, et le lien est-il demandé ? Sondé HORS transaction, comme toutes les sondes de ce fichier. */
async function lienMongaDemande(o: OptionsGeste | undefined): Promise<boolean> {
  return o?.relierMonga === true && await mongaDisponible();
}

/** Longueurs maximales — bornes de SÛRETÉ, jamais des règles métier : on refuse un payload absurde, pas une saisie. */
const MAX_COURT = 300;
const MAX_LONG = 2000;

/** Texte nettoyé et borné ; `null` si vide. PUR. */
export function texte(v: unknown, max = MAX_COURT): string | null {
  const s = typeof v === 'string' ? v.trim() : '';
  return s === '' ? null : s.slice(0, max);
}

/**
 * RÉFÉRENCE d'un événement : `GES-AAAA-NNNNNN`, par un compteur ATOMIQUE par année (`INSERT … ON CONFLICT DO UPDATE
 * … RETURNING`, verrou de ligne). Deux créations simultanées ne peuvent PAS obtenir le même numéro : c'est la base qui
 * tranche, jamais le code. Même patron que `demande_compteur` (053) et `certificat_compteur`.
 */
async function prochaineReference(q: typeof query, annee: number): Promise<string> {
  const { rows } = await q<{ dernier: number }>(
    `INSERT INTO gestion_compteur (annee, dernier) VALUES ($1, 1)
     ON CONFLICT (annee) DO UPDATE SET dernier = gestion_compteur.dernier + 1 RETURNING dernier`, [annee]);
  return `GES-${annee}-${String(rows[0].dernier).padStart(6, '0')}`;
}

/** Écrit une ligne de journal. Append-only garanti EN BASE par un trigger : personne ne peut la corriger après coup. */
async function journaliser(
  q: typeof query, entite: string, entiteId: number, action: string,
  auteur: Auteur, commentaire: string, avant: string | null = null, apres: string | null = null,
): Promise<void> {
  await q(
    `INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [entite, entiteId, action, avant, apres, commentaire, auteur.id, auteur.libelle]);
}

export interface NouvelEvenement {
  objet: string;
  demandeurNom?: string | null;
  demandeurEmail?: string | null;
  adresseLibre?: string | null;
  /**
   * 🔴 LOT CONTACTS-ET-EVENEMENT — DE QUOI S'AGIT-IL, ET EST-CE URGENT ? Écrits SEULEMENT si la migration 268 est
   * appliquée ; sinon ils sont ignorés en silence et la carte est celle d'avant. Une valeur hors liste est refusée
   * par la base autant que par `categorieValide` : deux gardes pour la même règle.
   */
  categorie?: string | null;
  urgence?: string | null;
  /**
   * 🔴 SUR QUOI PORTE CETTE CARTE : le bien, son propriétaire, son locataire, tels que la fiche les a identifiés.
   * Demande d'Arno : « le nouvel événement est rattaché au bien identifié, à son propriétaire et à son locataire ».
   */
  parties?: readonly { sorte: 'lot' | 'proprietaire' | 'locataire'; cle: string; libelle?: string | null }[];
  /**
   * ══ 🔴🔴 LOT RATTACHEMENT-PONCTUEL, POINT 0 — LES DEUX DATES ET LA NOTE ═══════════════════════════════════════
   *
   * ACCORD D'ARNO (06/10/2026) : « date d'ouverture » (préremplie à la date du mail quand on vient d'un mail,
   * sinon aujourd'hui), « date de clôture » (facultative) et « note » (facultative).
   *
   * 🔴 AUCUNE MIGRATION : `gestion_evenement` porte déjà `ouvert_le`, `traite_le` et `note` — ce qui manquait
   * était le chemin, pas la place. Vérifié en base avant d'écrire une ligne.
   *
   * ⚠️ DES JOURS CIVILS `AAAA-MM-JJ`, et non des instants. Ils sont ancrés à **midi, heure de Paris** par le SQL,
   * comme toute date DÉCLARÉE dans ce dépôt : à minuit, un décalage d'une heure fait changer de jour, et la carte
   * s'ouvrirait la veille. Les bornes sont validées par `bornesEvenement` (module pur) avant d'arriver ici.
   *
   * ⚠️ `ouvertLe` ABSENT ⇒ LA BASE POSE `now()`, comme avant ce lot. `closLe` présent ⇒ la carte naît CLOSE
   * (`etat = 'traite'`), parce que la contrainte `gestion_evenement_traite_chk` lie les deux — et parce que
   * c'est ce que « donner une date de clôture » veut dire.
   */
  ouvertLe?: string | null;
  closLe?: string | null;
  note?: string | null;
  /**
   * 🔴 Arno (23/10/2026) — LE MAIL D'ORIGINE, quand la carte est créée sur toute la conversation (`affecter`) : sa date devient la
   * date de début de rattachement (`rattache_depuis`). Il n'est retenu que s'il appartient bien à l'échange affecté. Absent ⇒ la
   * date de création. (« Ce mail seul » — `deplacerMessageVersNouveau` — connaît déjà son mail.)
   */
  messageOrigine?: number | null;
  /**
   * 🔴 LOT MARGES-MODALE-ET-LOCATAIRES-DE-L-EVENEMENT — le choix des personnes concernées, envoyé SEULEMENT quand il a
   * été modifié (relu par `concernesDepuisJson`). Absent : le comportement d'avant, à l'identique.
   */
  concernes?: unknown;
  /**
   * 🔴🔴 (Arno, 10/12/2026) « CRÉER UN ÉVÉNEMENT » SANS MAIL — LA DATE DE DÉBUT, un jour civil `AAAA-MM-JJ` : aujourd'hui par
   * défaut, jamais dans le futur (`debutEvenement`). C'est la date de début de RATTACHEMENT (`rattache_depuis`), pas l'ouverture,
   * qui reste l'instant de la création. LUE UNIQUEMENT par `creerEvenementSansMail` : les deux créations depuis un mail
   * l'ignorent — leur début est la date de leur mail.
   */
  debutLe?: string | null;
}

/**
 * 🔴 LES CATÉGORIES, LES URGENCES ET LEURS MOTS VIVENT DANS UN MODULE PUR (`evenementQualite.ts`), et sont
 * seulement RÉEXPORTÉS ici pour les appelants serveur. Ils sont lus des deux côtés de la frontière : le bloc
 * « Événement rattaché » est un composant de NAVIGATEUR, et importer ce fichier-ci le ferait remonter jusqu'à
 * `pg`, donc jusqu'à `dns` — webpack refuserait alors de construire TOUTE l'application (incident du 24/09/2026).
 */
export {
  CATEGORIES_EVENEMENT, URGENCES_EVENEMENT, categorieValide, urgenceValide, motCategorie, motUrgence,
  /* 🔴🔴 LOT URGENCE-EVENEMENT, POINT 2 — la SOURCE UNIQUE des niveaux et de leurs libellés, et le ton de chacun. */
  NIVEAUX_URGENCE, TONS_URGENCE, tonUrgence,
  /* 🔴🔴 LOT RATTACHEMENT-PONCTUEL, POINT 0 — les deux dates et la note d'une carte neuve. */
  bornesEvenement, jourCivil, noteEvenement, MOT_CLOTURE_AVANT_OUVERTURE, NOTE_EVENEMENT_MAX,
} from './evenementQualite';
export type { EvenementDuMail } from './evenementQualite';

/**
 * AFFECTE un échange à un événement : un EXISTANT (`evenementId`) ou un NOUVEAU (`nouveau`). Tout se fait dans UNE
 * transaction — un événement créé sans son affectation serait une carte vide que personne n'aurait demandée.
 *
 * RÉAFFECTATION : l'affectation active précédente est DÉSACTIVÉE (jamais supprimée), une nouvelle ligne est créée, et
 * les deux faits sont journalisés. L'historique dit alors non seulement où est l'échange, mais où il est passé.
 * L'unicité « un fil n'a qu'UNE affectation active » est tenue EN BASE par un index unique partiel : même deux clics
 * simultanés ne peuvent pas en créer deux.
 */
/**
 * 🔴 OUVRE UNE CARTE, DANS LA TRANSACTION DE L'APPELANT. Partagée par les DEUX portées — « toute la conversation »
 * (`affecter`) et « ce mail seul » (`deplacerMessageVersNouveau`).
 *
 * Elle est partagée et non recopiée : deux créations d'événement finiraient par deux formes de carte, et c'est
 * exactement le genre de divergence qu'on ne voit qu'au moment où il faut réparer les deux.
 *
 * ⚠️ SANS LA MIGRATION 268, `categorie`, `urgence` et les PARTIES ne sont nommées nulle part, et la carte créée est
 * mot pour mot celle d'avant ce lot.
 */
async function creerEvenementDansTransaction(
  q: RequeteTx, n: NouvelEvenement, auteur: Auteur, qualifie: boolean,
  /** 🔴 Arno (23/10/2026) — le mail d'origine et l'échange qu'il doit porter (`null` = tout mail), si la migration 410 est là. */
  origine: {
    messageId: number | null; filId: number | null; disponible: boolean;
    /**
     * 🔴🔴 (Arno, 10/12/2026) PRÉSENT ⇒ L'ÉVÉNEMENT NAÎT SANS MAIL (bouton « Créer un événement » de la fiche du bien).
     * `debutLe` : le jour de début choisi s'il PRÉCÈDE la création (`AAAA-MM-JJ`), sinon `null` = la création.
     * ABSENT ⇒ les deux créations depuis un mail, mot pour mot celles d'avant.
     */
    sansMail?: { debutLe: string | null };
  } = { messageId: null, filId: null, disponible: false },
): Promise<{ id: number; reference: string }> {
  const objet = texte(nettoyerObjet(texte(n.objet)));
  /**
   * 🔴🔴 LES BORNES SONT VALIDÉES AVANT D'ÉCRIRE, par le module PUR, et un refus LÈVE : laisser passer une
   * clôture antérieure à l'ouverture aurait faussé tout compte de durée, et la carte serait restée fausse.
   */
  /* 🔴 Arno (23/10/2026, option A) — l'ouverture EST la création : toute date d'ouverture fournie est IGNORÉE, et une date de
     clôture se juge contre le jour de la création. Voir `ouvertureEvenement.ts`. */
  // 🔴🔴 (Arno, 27/11/2026, 11h01) jamais un événement sans auteur, quelle que soit la porte
  if (sansAuteur(auteur)) throw new Error(MOTIF_OUVERTURE_SANS_AUTEUR);
  const bornes = bornesEvenement(jourDeCreation(), n.closLe);
  if (bornes.refus !== null) throw new Error(bornes.refus);
  const reference = await prochaineReference(q, anneeParis(new Date())); // année de PARIS, quel que soit le fuseau de la machine
  /**
   * ══ 🔴🔴 LOT RATTACHEMENT-PONCTUEL, POINT 0 — LES DEUX DATES ET LA NOTE, DANS LE SEUL CHEMIN D'ÉCRITURE ══════
   *
   * 🔴 ANCRÉES À MIDI, HEURE DE PARIS (`'<jour> 12:00:00'::timestamp AT TIME ZONE 'Europe/Paris'`), la forme
   * déjà employée pour toute date DÉCLARÉE dans ce dépôt (`reponsesSuivi`). À minuit, une heure de décalage fait
   * changer de jour, et la carte s'ouvrirait la veille de ce qu'on a saisi.
   *
   * 🔴 `coalesce(…, now())` SUR L'OUVERTURE : la colonne est NOT NULL, et son défaut est `now()`. Un paramètre
   * nul doit donc retomber sur ce défaut, et non faire échouer l'insertion.
   *
   * 🔴 L'ÉTAT SUIT LA CLÔTURE, PARCE QUE LA BASE L'EXIGE : `CHECK ((etat = 'traite') = (traite_le IS NOT NULL))`.
   * Une clôture sans état, ou l'inverse, serait refusée — les deux s'écrivent donc d'un seul geste, et
   * `traite_par` nomme qui l'a décidé.
   */
  const jourParis = (p: string) => `(($${p} || ' 12:00:00')::timestamp AT TIME ZONE 'Europe/Paris')`;
  const { rows } = await q<{ id: number }>(
    qualifie
      ? `INSERT INTO gestion_evenement (reference, objet, demandeur_nom, demandeur_email, adresse_libre,
           categorie, urgence, ouvert_par, ouvert_par_libelle,
           ouvert_le, traite_le, etat, traite_par, traite_par_libelle, note)
         VALUES ($1,$2,$3,$4,$5,$8,$9,$6,$7,
           coalesce(${jourParis('10')}, now()),
           ${jourParis('11')},
           CASE WHEN $11::text IS NULL THEN 'a_traiter' ELSE 'traite' END,
           CASE WHEN $11::text IS NULL THEN NULL ELSE $6::bigint END,
           CASE WHEN $11::text IS NULL THEN NULL ELSE $7::text END,
           $12)
         RETURNING id::int AS id`
      : `INSERT INTO gestion_evenement (reference, objet, demandeur_nom, demandeur_email, adresse_libre,
           ouvert_par, ouvert_par_libelle,
           ouvert_le, traite_le, etat, traite_par, traite_par_libelle, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,
           coalesce(${jourParis('8')}, now()),
           ${jourParis('9')},
           CASE WHEN $9::text IS NULL THEN 'a_traiter' ELSE 'traite' END,
           CASE WHEN $9::text IS NULL THEN NULL ELSE $6::bigint END,
           CASE WHEN $9::text IS NULL THEN NULL ELSE $7::text END,
           $10)
         RETURNING id::int AS id`,
    qualifie
      ? [reference, objet, texte(n.demandeurNom), texte(n.demandeurEmail), texte(n.adresseLibre),
        auteur.id, auteur.libelle, categorieValide(n.categorie), urgenceValide(n.urgence),
        /* ouverture : NULL ⇒ coalesce(…, now()) — l'instant de la création, jamais une date saisie */
        null, bornes.closLe, noteEvenement(n.note)]
      : [reference, objet, texte(n.demandeurNom), texte(n.demandeurEmail), texte(n.adresseLibre),
        auteur.id, auteur.libelle, null, bornes.closLe, noteEvenement(n.note)]);
  const id = rows[0].id;
  /* 🔴🔴 (Arno, 10/12/2026) le journal dit D'OÙ la carte est née. ⚠️ Les deux phrases commencent par « carte <référence> ouverte » :
     c'est à ce début que la reprise des ouvertures reconnaît la ligne de création (`repriseOuverturesRepo`, `SQL_CREATION`). */
  await journaliser(q, 'evenement', id, 'ouverture', auteur, origine.sansMail === undefined
    ? `carte ${reference} ouverte depuis un échange`
    : `carte ${reference} ouverte depuis la fiche du bien, sans mail`);
  /**
   * 🔴🔴 Arno (23/10/2026) — LA DATE DE DÉBUT DE RATTACHEMENT : la date du mail d'origine (jamais dans le futur), sinon la date de
   * création. Distincte de l'ouverture (= la création) : elle ne sert qu'à dire quels mails du fil comptent dans l'événement
   * (`sqlDansUnePeriodeOuverte`), jamais aux statistiques. Écrite seulement si la migration 410 est appliquée.
   */
  if (origine.disponible && origine.sansMail !== undefined) {
    /**
     * 🔴🔴 (Arno, 10/12/2026) SANS MAIL : la date de début CHOISIE quand elle précède la création — le DÉBUT de ce jour, heure de
     * Paris, pour que tous les mails du jour comptent (« à partir de cette date, incluse ») —, sinon la création, comme avant
     * (« sans mail : la date de création »). `LEAST(…, ouvert_le)` : jamais après la création, quoi qu'on ait reçu.
     */
    await q(
      `UPDATE gestion_evenement e
          SET rattache_depuis = LEAST(coalesce(($2::date)::timestamp AT TIME ZONE 'Europe/Paris', e.ouvert_le), e.ouvert_le)
        WHERE e.id = $1`,
      [id, origine.sansMail.debutLe]);
  } else if (origine.disponible) {
    await q(
      `UPDATE gestion_evenement e
          SET rattache_depuis = coalesce(
                (SELECT LEAST(m.recu_le, now()) FROM gestion_message m
                  WHERE m.id = $2::bigint AND ($3::bigint IS NULL OR m.fil_id = $3::bigint)),
                e.ouvert_le)
        WHERE e.id = $1`,
      [id, origine.messageId, origine.filId]);
  }

  /**
   * 🔴 SUR QUOI PORTE CETTE CARTE : le bien, son propriétaire, son locataire — demande d'Arno. Ce n'est pas un
   * ornement : c'est ce qui permettra, la fois d'après, de proposer « les événements de ce bien » en tête de la
   * recherche, au lieu de faire relire tous les objets.
   */
  if (qualifie) {
    for (const partie of n.parties ?? []) {
      const cle = texte(partie.cle);
      if (cle === null) continue;
      await q(
        `INSERT INTO gestion_evenement_partie (evenement_id, sorte, cle, libelle, cree_par, cree_par_libelle)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (evenement_id, sorte, cle) WHERE retire_le IS NULL DO NOTHING`,
        [id, partie.sorte, cle, texte(partie.libelle) ?? '', auteur.id, auteur.libelle]);
    }
  }
  /* 🔴 LOT MARGES-MODALE-ET-LOCATAIRES-DE-L-EVENEMENT — le choix modifié des personnes concernées (migration 343). */
  if (n.concernes !== undefined) await ecrireConcernes(q, id, n.concernes, auteur);
  return { id, reference };
}

/**
 * 🔴🔴 (Arno, 27/11/2026, 11h01) « si l'anonymat d'un événement n'est plus possible, le supprimer » : un événement ne s'ouvre JAMAIS sans
 * utilisateur. Les trois portes de création (échange, mail, Monga) passent par une session à compte (exigerCompteActif refuse toute session sans
 * compte depuis le 15/10/2026) ; ce refus est le verrou de dernier recours, côté serveur.
 * 🔴🔴 (Arno, 10/12/2026) UNE QUATRIÈME PORTE, le bouton « Créer un événement » de la fiche du bien (`creerEvenementSansMail`) : même verrou.
 */
export const MOTIF_OUVERTURE_SANS_AUTEUR = 'Un événement ne peut pas être ouvert sans utilisateur connecté : reconnectez-vous, puis recommencez. Rien n’est enregistré.';
const sansAuteur = (auteur: Auteur): boolean => auteur.id === null || !Number.isSafeInteger(Number(auteur.id)) || Number(auteur.id) <= 0;

export async function affecter(
  filId: number, cible: { evenementId?: number; nouveau?: NouvelEvenement }, auteur: Auteur, motif?: string | null,
  options?: OptionsGeste,
): Promise<Issue> {
  if (cible.evenementId === undefined && cible.nouveau !== undefined && sansAuteur(auteur)) return { ok: false, motif: MOTIF_OUVERTURE_SANS_AUTEUR };
  // LOT 4c — le titre d'une carte NEUVE naît nettoyé de sa cascade de « Re: / TR: / Fwd: », quelle que soit la voie
  //   d'entrée (panneau, ou appel direct de la route). Les cartes DÉJÀ enregistrées gardent le leur : on ne réécrit
  //   aucune donnée posée, un titre est ce qu'un humain a validé ce jour-là.
  const objetNouveau = cible.nouveau ? texte(nettoyerObjet(texte(cible.nouveau.objet))) : null;
  if (cible.evenementId === undefined && objetNouveau === null) {
    return { ok: false, motif: 'Indiquez l’événement à rattacher, ou donnez un objet au nouvel événement.' };
  }
  const surLEchange = await seulementLEchange(); // sondé HORS transaction, cf. le commentaire de la fonction
  // LOT CONTACTS-ET-EVENEMENT — la 268 est-elle là ? Sondée HORS transaction, pour la même raison.
  const qualifie = await evenementQualifieDisponible();
  const rattacheDispo = await rattacheDepuisDisponible();   // sondé HORS transaction, comme les autres
  const relierMonga = await lienMongaDemande(options);     // idem
  return withTransaction(async (q) => {
    const { rows: fil } = await q<{ id: number; etat: string }>(
      `SELECT id::int AS id, etat FROM gestion_fil WHERE id = $1`, [filId]);
    if (!fil[0]) return { ok: false, motif: 'Cet échange n’existe pas.' };

    let evenementId = cible.evenementId;
    let reference: string | undefined;
    if (evenementId === undefined) {
      const n = cible.nouveau!;
      const cree = await creerEvenementDansTransaction(q, n, auteur, qualifie, {
        messageId: Number.isSafeInteger(n.messageOrigine) && (n.messageOrigine as number) > 0 ? n.messageOrigine as number : null,
        filId, disponible: rattacheDispo,
      });
      evenementId = cree.id;
      reference = cree.reference;
    } else {
      const { rows } = await q<{ reference: string }>(
        `SELECT reference FROM gestion_evenement WHERE id = $1`, [evenementId]);
      if (!rows[0]) return { ok: false, motif: 'Cet événement n’existe pas.' };
      reference = rows[0].reference;
    }

    // ⚠️ ON REGARDE AVANT D'ÉCRIRE. `withTransaction` COMMITE dès que cette fonction REND une valeur (client.ts:52-54) :
    //   un refus rendu APRÈS un UPDATE serait un refus… qui aurait quand même écrit. Le piège a été reproduit sur base
    //   réelle (lot 4b) : rattacher un échange à l'événement où il est DÉJÀ répondait « déjà rattaché » tout en ayant
    //   désactivé son affectation ; l'échange restait à l'état « affecte » sans carte, invisible des DEUX côtés de
    //   l'écran. D'où l'ordre ici : LIRE (verrouillé), refuser si rien à faire, et n'écrire qu'ensuite.
    //   Le FOR UPDATE sérialise deux clics simultanés : le second voit l'état laissé par le premier, jamais l'ancien.
    const { rows: active } = await q<{ id: number; evenement_id: number }>(
      `SELECT id::int AS id, evenement_id::int AS evenement_id FROM gestion_affectation
        WHERE fil_id = $1 AND actif${surLEchange} FOR UPDATE`, [filId]);
    if (active[0] && active[0].evenement_id === evenementId) {
      return { ok: false, motif: 'Cet échange est déjà rattaché à cet événement.' };
    }

    /* 🔴 LOT MONGA-LIEN-PAR-LE-GESTE — LIRE (verrouillé) les liens des références Monga de l'échange, AVANT toute
       écriture du geste. Ce temps ne refuse jamais : il ne fait que décider ce qui sera posé plus bas. */
    const planMonga = relierMonga
      ? await preparerLiensMonga(q, await referencesMongaDuFil(q, filId, evenementId), evenementId, auteur)
      : PLAN_VIDE;

    // RÉAFFECTATION : on désactive l'ancienne AVANT d'insérer la nouvelle — l'index unique partiel l'exige, et c'est
    //   aussi l'ordre honnête : un échange n'est jamais « dans deux cartes à la fois », même une fraction de seconde.
    const { rows: ancienne } = active[0]
      ? await q<{ id: number; evenement_id: number }>(
        `UPDATE gestion_affectation SET actif = false, detache_le = now(), detache_par = $2, detache_par_libelle = $3,
                detache_motif = 'réaffecté à un autre événement'
          WHERE fil_id = $1 AND actif${surLEchange} RETURNING id::int AS id, evenement_id::int AS evenement_id`,
        [filId, auteur.id, auteur.libelle])
      : { rows: [] as { id: number; evenement_id: number }[] };
    if (ancienne[0]) {
      await journaliser(q, 'affectation', ancienne[0].id, 'detachement', auteur,
        `échange ${filId} détaché de l’événement ${ancienne[0].evenement_id} (réaffectation)`);
    }

    const { rows: nouvelle } = await q<{ id: number }>(
      `INSERT INTO gestion_affectation (fil_id, evenement_id, motif, affecte_par, affecte_par_libelle)
       VALUES ($1,$2,$3,$4,$5) RETURNING id::int AS id`,
      [filId, evenementId, texte(motif, MAX_LONG) ?? 'rattaché à la main depuis la file', auteur.id, auteur.libelle]);
    await q(`UPDATE gestion_fil SET etat = 'affecte', maj_le = now() WHERE id = $1`, [filId]);
    await journaliser(q, 'affectation', nouvelle[0].id, 'affectation', auteur,
      `échange ${filId} rattaché à l’événement ${reference}`, fil[0].etat, 'affecte');
    if (!relierMonga) return { ok: true, evenementId, reference };
    const monga = await poserLiensMonga(q, planMonga, {
      evenementId, evenementReference: reference ?? '', auteur,
      motif: cible.evenementId === undefined ? MOTIF_LIEN_OUVERTURE : MOTIF_LIEN_RATTACHEMENT,
    });
    return { ok: true, evenementId, reference, monga };
  });
}

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) « CRÉER UN ÉVÉNEMENT » SANS PASSER PAR UN MAIL ═══════════════════════════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « que l'on puisse créer un événement via un bouton “créer un événement” et que l'on
 * ne soit pas obligé de passer par un mail pour le faire (… il faut conserver aussi cette technique actuelle) ».
 *
 * 🔴 LA CARTE NAÎT PAR LA MÊME FONCTION QUE LES DEUX CRÉATIONS DEPUIS UN MAIL (`creerEvenementDansTransaction`) : même
 * référence au compteur, mêmes gardes (titre, type, urgence, clôture, note, utilisateur connecté), même ligne de
 * journal, mêmes parties, mêmes personnes concernées. La seule différence est ce qui MANQUE : aucune affectation
 * n'est écrite, puisqu'il n'y a pas de mail. Un mail pourra y être rattaché ensuite par les gestes existants
 * (« Lier ce mail », l'encart Monga), sans rien de particulier.
 *
 * 🔴 UN ÉVÉNEMENT SANS MAIL TIENT À SON BIEN PAR SA PARTIE « LOT », ET PAR ELLE SEULE : sans elle il ne paraîtrait
 * sur aucune fiche. Elle est donc EXIGÉE ici (et la migration 268, qui porte les parties, avec elle).
 *
 * 🔴 L'AUTEUR ET L'INSTANT SONT POSÉS PAR LE SERVEUR : `auteur` vient de la session (`auteurDeLaRequete`), l'ouverture
 * est `now()` — rien de ce que le navigateur envoie n'y entre. La date de DÉBUT (`debutLe`) est la seule date saisie :
 * un jour civil, jamais dans le futur ; elle devient la date de début de rattachement (`rattache_depuis`).
 *
 * ⚠️ LES REFUS SONT RENDUS AVANT LA TRANSACTION (lire, refuser, puis écrire) : rien n'est écrit par un refus.
 *
 * 🔴🔴 (Arno, 10/12/2026) L'INTITULÉ EST OBLIGATOIRE : « il faut que le champ de l'intitulé soit vierge avec l'obligation de
 * le compléter pour qualifier l'événement ». Un titre absent, vide ou fait d'espaces est refusé ICI aussi, avec la phrase
 * que l'écran écrit sous le champ (`MOT_INTITULE_OBLIGATOIRE`) ; un titre saisi est enregistré sans espaces de début ni de
 * fin (`texte`, par la création partagée). Cette phrase ne vaut que pour cette porte : les deux créations depuis un mail
 * gardent leur propre refus, mot pour mot.
 *
 * 🔴🔴 (Arno, 10/12/2026, le soir) QUATRE CHAMPS SONT OBLIGATOIRES : « Les 4 champs [Titre, Date de début, Catégorie,
 * Urgence] doivent obligatoirement être renseignés pour pouvoir valider l'événement. […] ce champ [la date] peut être
 * modifié, mais il ne doit jamais être vide. » La porte refuse donc aussi, avec les phrases que l'écran écrit sous chaque
 * champ (`evenementSansMail.ts`, `evenementQualite.ts`) :
 *   · une date de début absente ou vide (`debutEvenement` — elle refusait déjà le futur et l'illisible) ;
 *   · une catégorie absente, vide ou hors de la liste — « non précisée » n'est pas une réponse ;
 *   · une urgence absente, vide ou hors de la liste — de même.
 * 🔴 CES TROIS REFUS NE VALENT QUE POUR CETTE PORTE. La création partagée (`creerEvenementDansTransaction`) n'est pas
 * touchée : depuis un mail, la catégorie et l'urgence restent facultatives, comme avant.
 */
export const MOTIF_EVENEMENT_SANS_TITRE = MOT_INTITULE_OBLIGATOIRE;
export const MOTIF_EVENEMENT_SANS_BIEN = 'Un événement créé sans mail doit être rattaché à un bien.';
export const MOTIF_EVENEMENT_SANS_PARTIES =
  'La création d’un événement sans mail n’est pas encore installée sur cette base (mise à jour 268 à appliquer).';

export async function creerEvenementSansMail(nouveau: NouvelEvenement, auteur: Auteur): Promise<Issue> {
  if (sansAuteur(auteur)) return { ok: false, motif: MOTIF_OUVERTURE_SANS_AUTEUR };
  if (texte(nettoyerObjet(texte(nouveau.objet))) === null) return { ok: false, motif: MOTIF_EVENEMENT_SANS_TITRE };
  if (!(nouveau.parties ?? []).some((p) => p.sorte === 'lot' && texte(p.cle) !== null)) {
    return { ok: false, motif: MOTIF_EVENEMENT_SANS_BIEN };
  }
  const jour = jourDeCreation();
  const debut = debutEvenement(jour, nouveau.debutLe);
  if (debut.refus !== null) return { ok: false, motif: debut.refus };
  /* La même règle que la création elle-même (elle la rejouera) : ici elle REND son refus au lieu de le lever. */
  const cloture = bornesEvenement(jour, nouveau.closLe);
  if (cloture.refus !== null) return { ok: false, motif: cloture.refus };
  // Sondées HORS transaction, comme toutes les sondes de ce fichier.
  const qualifie = await evenementQualifieDisponible();
  if (!qualifie) return { ok: false, motif: MOTIF_EVENEMENT_SANS_PARTIES };
  /* 🔴🔴 (Arno, 10/12/2026, le soir) catégorie et urgence OBLIGATOIRES, une vraie valeur de la liste. Jugées APRÈS la sonde :
     sur une base sans la 268 elles n'ont nulle part où s'écrire, et c'est la phrase de la 268 qu'il faut alors rendre. */
  if (categorieValide(nouveau.categorie) === null) return { ok: false, motif: MOT_CATEGORIE_OBLIGATOIRE };
  if (urgenceValide(nouveau.urgence) === null) return { ok: false, motif: MOT_URGENCE_OBLIGATOIRE };
  const rattacheDispo = await rattacheDepuisDisponible();
  return withTransaction(async (q) => {
    const cree = await creerEvenementDansTransaction(q, nouveau, auteur, qualifie, {
      messageId: null, filId: null, disponible: rattacheDispo, sansMail: { debutLe: debut.avantLaCreation },
    });
    return { ok: true, evenementId: cree.id, reference: cree.reference };
  });
}

/**
 * DÉTACHE un échange de son événement : il retourne dans la file. L'affectation n'est pas supprimée, elle est
 * DÉSACTIVÉE et datée — six mois après, on doit pouvoir dire où cet échange a été rangé, et par qui.
 */
export async function detacher(filId: number, auteur: Auteur, motif?: string | null): Promise<Issue> {
  // Détacher l'ÉCHANGE ne touche pas aux mails qu'on en avait sortis : ils appartiennent à leur carte, pas à celle-ci.
  const surLEchange = await seulementLEchange();
  return withTransaction(async (q) => {
    const { rows } = await q<{ id: number; evenement_id: number }>(
      `UPDATE gestion_affectation SET actif = false, detache_le = now(), detache_par = $2, detache_par_libelle = $3,
              detache_motif = $4
        WHERE fil_id = $1 AND actif${surLEchange} RETURNING id::int AS id, evenement_id::int AS evenement_id`,
      [filId, auteur.id, auteur.libelle, texte(motif, MAX_LONG)]);
    if (!rows[0]) return { ok: false, motif: 'Cet échange n’est rattaché à aucun événement.' };
    await q(`UPDATE gestion_fil SET etat = 'a_classer', maj_le = now() WHERE id = $1`, [filId]);
    await journaliser(q, 'affectation', rows[0].id, 'detachement', auteur,
      `échange ${filId} détaché de l’événement ${rows[0].evenement_id} : il revient dans la file`, 'affecte', 'a_classer');
    return { ok: true, evenementId: rows[0].evenement_id };
  });
}

/**
 * CLASSE SANS SUITE : le geste porte sur TOUT l'échange, et le motif est FACULTATIF — exiger une justification pour
 * écarter une facture pour information ferait qu'on n'écarterait plus rien.
 *
 * ⚠️ CE N'EST PAS UNE SUPPRESSION, et ce n'est pas définitif : si un NOUVEAU message non exclu arrive plus tard dans cet
 * échange, il le RAMÈNE dans la file (décision d'Arno, tenue par la capture, et journalisée). Sans quoi une facture
 * mensuelle écartée une fois le resterait pour toujours, relance comprise.
 */
export async function classerSansSuite(filId: number, auteur: Auteur, motif?: string | null): Promise<Issue> {
  return withTransaction(async (q) => {
    const { rows } = await q<{ id: number; etat: string }>(
      `UPDATE gestion_fil SET etat = 'sans_suite', sans_suite_le = now(), sans_suite_par = $2,
              sans_suite_par_libelle = $3, sans_suite_motif = $4, maj_le = now()
        WHERE id = $1 AND etat <> 'sans_suite' RETURNING id::int AS id, etat`,
      [filId, auteur.id, auteur.libelle, texte(motif, MAX_LONG)]);
    if (!rows[0]) return { ok: false, motif: 'Cet échange est déjà classé sans suite, ou n’existe pas.' };
    await journaliser(q, 'fil', filId, 'sans_suite', auteur,
      texte(motif, MAX_LONG) ?? 'classé sans suite, sans motif précisé', 'a_classer', 'sans_suite');
    return { ok: true };
  });
}

/** ROUVRE un échange classé sans suite : il revient dans la file. Le motif d'origine est effacé — il n'a plus cours. */
export async function rouvrir(filId: number, auteur: Auteur): Promise<Issue> {
  return withTransaction(async (q) => {
    const { rows } = await q<{ id: number }>(
      `UPDATE gestion_fil SET etat = 'a_classer', sans_suite_le = NULL, sans_suite_par = NULL,
              sans_suite_par_libelle = NULL, sans_suite_motif = NULL, maj_le = now()
        WHERE id = $1 AND etat = 'sans_suite' RETURNING id::int AS id`, [filId]);
    if (!rows[0]) return { ok: false, motif: 'Cet échange n’est pas classé sans suite.' };
    await journaliser(q, 'fil', filId, 'reprise', auteur, 'rouvert à la main : l’échange revient dans la file', 'sans_suite', 'a_classer');
    return { ok: true };
  });
}

/**
 * DÉPLACE UN SEUL MAIL vers une autre carte que son échange (lot 4d-B2, migration 234).
 *
 * POURQUOI : un fil dérive. On parle d'un préavis de départ, et trois messages plus bas quelqu'un signale une fuite.
 * Sans ce geste, l'une des deux affaires se retrouve rangée sous le titre de l'autre.
 *
 * CE QUI SE PASSE VRAIMENT : rien n'est déplacé. Le mail reste EXACTEMENT là où la relève l'a écrit, dans son fil, avec
 * ses pièces ; on ajoute une affectation qui ne porte que sur LUI et qui prime sur celle de son échange. D'où la
 * réversibilité intégrale : `remettreMessage` désactive la ligne et tout retrouve sa place.
 *
 * ⚠️ LE FIL EST LU SUR LE MESSAGE, jamais reçu de l'appelant : la base ne peut pas vérifier par un CHECK qu'un
 * `message_id` appartient bien au `fil_id` de la même ligne (un CHECK n'interroge pas une autre table). C'est donc ici
 * que la cohérence se tient, et un test l'éprouve.
 *
 * LES RÉPONSES SUIVENT : voir `suivreLeMailDeplace`, appelée par la capture. Déplacer un mail sans emmener ses
 * réponses futures produirait, à la relève suivante, une conversation coupée en deux entre deux cartes.
 */
export async function deplacerMessage(
  messageId: number, evenementId: number, auteur: Auteur,
  /**
   * 🔴🔴 LOT MONGA-1, POINT 2 — LE MOTIF, QUAND CE N'EST PAS UNE MAIN QUI DÉPLACE.
   *
   * Il était écrit en dur : « mail déplacé à la main depuis son échange ». C'était VRAI tant que ce geste n'avait
   * qu'une origine. Le classement Monga en est une seconde, et lui laisser ce motif aurait inscrit en base, et
   * dans le journal, qu'un humain avait fait ce que personne n'a fait. Facultatif, défaut inchangé.
   */
  motif?: string,
  options?: OptionsGeste,
): Promise<Issue> {
  const relierMonga = await lienMongaDemande(options); // sondé HORS transaction
  return withTransaction(async (q) => lierLeMail(q, messageId, evenementId, auteur, motif,
    relierMonga ? MOTIF_LIEN_RATTACHEMENT : null));
}

/**
 * 🔴 LIE CE MAIL À UNE CARTE NEUVE, en UNE transaction — portée « ce mail seul » du bloc « Événement rattaché ».
 *
 * Elle existe pour qu'une création suivie d'un lien ne puisse pas s'arrêter au milieu : une carte ouverte dont
 * aucun mail ne dépend est une carte vide que personne n'a demandée, et il faudrait aller la fermer à la main.
 *
 * ⚠️ ELLE NE RECOPIE NI LA CRÉATION NI LE LIEN : elle appelle les deux fonctions que les autres chemins appellent.
 */
export async function deplacerMessageVersNouveau(
  messageId: number, nouveau: NouvelEvenement, auteur: Auteur,
  /**
   * 🔴🔴 LOT MONGA-1, POINT 3 — LE MÊME MOTIF FACULTATIF QUE `deplacerMessage`, ET POUR LA MÊME RAISON : sans
   * lui, l'affectation du mail depuis lequel Arno a cliqué portait « mail déplacé à la main depuis son échange »
   * — faux, et surtout introuvable par l'« Annuler », qui cherche sa propre signature. Mesuré par l'essai réel :
   * ce mail-là restait seul dans la carte après l'annulation.
   */
  motif?: string,
  options?: OptionsGeste,
): Promise<Issue> {
  if (sansAuteur(auteur)) return { ok: false, motif: MOTIF_OUVERTURE_SANS_AUTEUR }; // 🔴🔴 (Arno, 27/11/2026, 11h01)
  if (texte(nouveau.objet) === null) {
    return { ok: false, motif: 'Donnez un objet au nouvel événement.' };
  }
  const qualifie = await evenementQualifieDisponible(); // sondé HORS transaction, comme partout dans ce fichier
  const rattacheDispo = await rattacheDepuisDisponible();
  const relierMonga = await lienMongaDemande(options);
  return withTransaction(async (q) => {
    /* 🔴 Arno (23/10/2026) — « ce mail seul » : CE mail est le mail d'origine, et sa date le début de rattachement. */
    const cree = await creerEvenementDansTransaction(q, nouveau, auteur, qualifie,
      { messageId, filId: null, disponible: rattacheDispo });
    return lierLeMail(q, messageId, cree.id, auteur, motif, relierMonga ? MOTIF_LIEN_OUVERTURE : null);
  });
}

/** LE CORPS COMMUN du lien mail ↔ carte. Une seule règle d'écriture, donc pas deux comportements possibles. */
async function lierLeMail(
  q: RequeteTx, messageId: number, evenementId: number, auteur: Auteur,
  motif = 'mail déplacé à la main depuis son échange',
  /** 🔴 LOT MONGA-LIEN-PAR-LE-GESTE — le motif du lien Monga à poser, ou `null` : aucun lien (relève, classement). */
  motifLienMonga: string | null = null,
): Promise<Issue> {
  {
    // LIRE AVANT D'ÉCRIRE (withTransaction commite au retour, cf. db/client.ts:52-54) — et verrouiller, pour que deux
    //   clics simultanés se suivent au lieu de se croiser.
    const { rows: msg } = await q<{ id: number; fil_id: number; objet: string | null }>(
      `SELECT id::int AS id, fil_id::int AS fil_id, objet FROM gestion_message WHERE id = $1 FOR UPDATE`, [messageId]);
    if (!msg[0]) return { ok: false, motif: 'Ce message n’existe pas.' };

    const { rows: ev } = await q<{ reference: string }>(
      `SELECT reference FROM gestion_evenement WHERE id = $1`, [evenementId]);
    if (!ev[0]) return { ok: false, motif: 'Cet événement n’existe pas.' };

    const { rows: active } = await q<{ id: number; evenement_id: number }>(
      `SELECT id::int AS id, evenement_id::int AS evenement_id FROM gestion_affectation
        WHERE message_id = $1 AND actif FOR UPDATE`, [messageId]);
    if (active[0] && active[0].evenement_id === evenementId) {
      return { ok: false, motif: 'Ce mail est déjà rattaché à cet événement.' };
    }

    /* 🔴 LOT MONGA-LIEN-PAR-LE-GESTE — LIRE (verrouillé) le lien de la référence Monga de ce mail, avant d'écrire. */
    const planMonga = motifLienMonga !== null
      ? await preparerLiensMonga(q, await referencesMongaDuMail(q, messageId), evenementId, auteur)
      : PLAN_VIDE;

    if (active[0]) {
      await q(
        `UPDATE gestion_affectation SET actif = false, detache_le = now(), detache_par = $2, detache_par_libelle = $3,
                detache_motif = 'redéplacé vers un autre événement'
          WHERE id = $1`, [active[0].id, auteur.id, auteur.libelle]);
      await journaliser(q, 'affectation', active[0].id, 'detachement', auteur,
        `mail ${messageId} retiré de l’événement ${active[0].evenement_id} (redéplacement)`);
    }

    const { rows: nouvelle } = await q<{ id: number }>(
      `INSERT INTO gestion_affectation (fil_id, evenement_id, message_id, motif, affecte_par, affecte_par_libelle)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id::int AS id`,
      [msg[0].fil_id, evenementId, messageId, motif, auteur.id, auteur.libelle]);
    await journaliser(q, 'affectation', nouvelle[0].id, 'affectation', auteur,
      `mail ${messageId} (« ${texte(msg[0].objet) ?? 'sans objet'} ») rattaché à l’événement ${ev[0].reference}, sans son échange`);
    if (motifLienMonga === null) return { ok: true, evenementId, reference: ev[0].reference };
    const monga = await poserLiensMonga(q, planMonga, {
      evenementId, evenementReference: ev[0].reference, auteur, motif: motifLienMonga,
    });
    return { ok: true, evenementId, reference: ev[0].reference, monga };
  }
}

/** REMET un mail déplacé dans son échange. L'affectation n'est pas supprimée : désactivée et datée, comme partout ici. */
export async function remettreMessage(messageId: number, auteur: Auteur): Promise<Issue> {
  return withTransaction(async (q) => {
    const { rows } = await q<{ id: number; evenement_id: number }>(
      `UPDATE gestion_affectation SET actif = false, detache_le = now(), detache_par = $2, detache_par_libelle = $3,
              detache_motif = 'remis dans son échange'
        WHERE message_id = $1 AND actif RETURNING id::int AS id, evenement_id::int AS evenement_id`,
      [messageId, auteur.id, auteur.libelle]);
    if (!rows[0]) return { ok: false, motif: 'Ce mail n’a pas été déplacé.' };
    await journaliser(q, 'affectation', rows[0].id, 'detachement', auteur,
      `mail ${messageId} remis dans son échange (il quitte l’événement ${rows[0].evenement_id})`);
    return { ok: true, evenementId: rows[0].evenement_id };
  });
}

/**
 * LA RÈGLE QUI ÉVITE LES CONVERSATIONS COUPÉES EN DEUX : un message qui RÉPOND à un mail déplacé va, lui aussi, dans
 * la carte où ce mail a été rangé. Appelée par la capture après l'écriture d'un message, avec les `Message-ID` que ses
 * en-têtes `In-Reply-To` et `References` citent.
 *
 * Sans elle, on déplace un mail aujourd'hui et la réponse de demain retombe dans l'échange d'origine : deux moitiés
 * d'une même conversation dans deux cartes, ce qui est pire que de n'avoir rien déplacé du tout.
 *
 * SILENCIEUSE PAR CONSTRUCTION : aucune citation, aucun mail déplacé cité, ou un mail déjà rattaché → elle ne fait
 * rien. Elle ne peut pas non plus écraser un rattachement posé à la main, puisqu'elle ne touche qu'un message SANS
 * affectation active.
 *
 * ══ 🔴🔴 LOT GES-16/21 (10/11/2026) — C'EST LE PARENT LE PLUS PROCHE QUI DÉCIDE, PAS LE PLUS ANCIEN MAIL DÉPLACÉ ══
 *
 * CAS RÉEL (production, GES-2026-000016 « Humidité » et GES-2026-000021 « Fuite d'eau - Toilette ») : le mail 61177
 * de l'artisan a suivi GES-16 à 12:35 ; à 12:37, une personne l'a REMIS dans son échange — il n'était pas de cette
 * affaire. La règle lisait pourtant toutes les citations à plat (`In-Reply-To` et tout `References`) et prenait le
 * mail déplacé le plus récemment rangé, n'importe où dans la conversation : les réponses suivantes de cette branche
 * citaient encore, plus haut, des mails rangés dans GES-16, et elles y sont toutes retombées (61178, 61179, puis
 * 61278 à 18:09). Le geste humain était défait à la relève suivante, sans que personne le voie.
 *
 * 🔴 DÉSORMAIS : les citations arrivent du plus proche au plus lointain (`citationsDuMessage`), et c'est le PREMIER
 * mail CONNU qui décide. Déplacé (affectation de mail active) → la réponse le suit, comme avant. Pas déplacé — resté
 * dans son échange, ou remis dedans à la main → la réponse reste dans son échange, comme son parent. Un mail
 * déplacé plus haut dans la conversation ne l'emporte plus sur le mail auquel on répond vraiment.
 */
export async function suivreLeMailDeplace(
  q: RequeteTx, messageId: number, filId: number, citations: readonly string[],
): Promise<{ suivi: boolean; evenementId?: number }> {
  const cites = citations.map((c) => c.trim()).filter((c) => c !== '').slice(0, 50);
  if (cites.length === 0) return { suivi: false };

  const { rows } = await q<{ rang: number; evenement_id: number | null; reference: string | null }>(
    `SELECT c.rang::int AS rang, a.evenement_id::int AS evenement_id, e.reference
       FROM unnest($1::text[]) WITH ORDINALITY AS c(mid, rang)
       JOIN gestion_message m ON m.message_id = c.mid AND m.id <> $2
       LEFT JOIN gestion_affectation a ON a.message_id = m.id AND a.actif
       LEFT JOIN gestion_evenement e ON e.id = a.evenement_id
      ORDER BY c.rang, a.affecte_le DESC NULLS LAST LIMIT 1`, [cites, messageId]);
  // Aucun mail cité n'est connu, ou le plus proche n'est pas déplacé : la réponse reste dans son échange.
  if (!rows[0] || rows[0].evenement_id === null || rows[0].reference === null) return { suivi: false };

  const { rows: deja } = await q<{ id: number }>(
    `SELECT id FROM gestion_affectation WHERE message_id = $1 AND actif`, [messageId]);
  if (deja[0]) return { suivi: false };

  const { rows: nouvelle } = await q<{ id: number }>(
    `INSERT INTO gestion_affectation (fil_id, evenement_id, message_id, motif, affecte_par_libelle)
     VALUES ($1,$2,$3,$4,$5) RETURNING id::int AS id`,
    [filId, rows[0].evenement_id, messageId, 'réponse à un mail déplacé : suit le mail', 'automatique']);
  await q(
    `INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_libelle)
     VALUES ('affectation', $1, 'affectation', $2, 'automatique')`,
    [nouvelle[0].id, `mail ${messageId} rattaché à ${rows[0].reference} : il répond à un mail déplacé vers cet événement`]);
  return { suivi: true, evenementId: rows[0].evenement_id };
}

/** Les champs d'une carte qu'un humain peut corriger. Tous facultatifs : on modifie ce qu'on veut, pas tout à la fois. */
export interface ChampsEvenement {
  objet?: string | null;
  demandeurNom?: string | null;
  demandeurEmail?: string | null;
  adresseLibre?: string | null;
  /**
   * ══ 🔴🔴 LOT CAPSULE-TYPE-EVENEMENT, POINT 1 — LE TYPE SE CORRIGE ════════════════════════════════════════════
   *
   * CONSTAT FAIT EN OUVRANT CE LOT, et rendu à Arno : le type ne se choisissait QU'À LA CRÉATION. Ni ce champ, ni
   * le formulaire « Modifier les informations de l'événement », ni le `PATCH` ne le portaient — une carte ouverte
   * sans type le restait pour toujours. La capsule « Type à définir » n'aurait donc mené nulle part.
   *
   * ⚠️ `''` VAUT « EFFACER LE TYPE » (comme les autres champs de ce formulaire, où un champ vidé est effacé), et
   * un mot hors liste est REFUSÉ plutôt qu'écrit — `categorieValide` tranche, et la contrainte de la base
   * derrière elle.
   */
  categorie?: string | null;
  /**
   * ══ 🔴🔴 LOT URGENCE-EVENEMENT, POINT 3 — L'URGENCE SE CHANGE EN COURS DE VIE ════════════════════════════════
   *
   * CONSTAT FAIT EN OUVRANT CE LOT, et rendu à Arno : l'urgence ne se posait QU'À LA CRÉATION — exactement le même
   * trou que le type avant le lot CAPSULE-TYPE-EVENEMENT. Ni ce champ, ni le `PATCH` ne la portaient.
   *
   * ⚠️ `''` VAUT « EFFACER LE NIVEAU » (comme les autres champs de ce formulaire), et un mot hors liste est
   * REFUSÉ plutôt qu'écrit — `urgenceValide` tranche, et la contrainte de la base derrière elle. Une page restée
   * ouverte qui enverrait encore `critique` reçoit donc un refus qui le DIT (migration 319).
   */
  urgence?: string | null;
}

/** Les trois états d'une carte. La liste est COURTE exprès (cf. migration 228) : on n'invente pas de workflow. */
export type EtatEvenement = 'a_traiter' | 'en_cours' | 'traite';
const ETATS: readonly EtatEvenement[] = ['a_traiter', 'en_cours', 'traite'];
export const estEtat = (v: unknown): v is EtatEvenement => typeof v === 'string' && (ETATS as readonly string[]).includes(v);

/**
 * MODIFIE ce que porte une carte (quoi / qui demande / adresse). Le pré-remplissage ne devine que ce qui est écrit dans
 * le mail : il fallait donc pouvoir CORRIGER à la main, sinon une proposition approximative serait devenue une vérité.
 *
 * Journalisé champ par champ, avec l'ANCIENNE et la NOUVELLE valeur : six mois après, on doit pouvoir dire qui a changé
 * l'adresse d'une carte, et ce qu'elle disait avant. L'objet ne peut pas être vidé (contrainte en base, et bon sens :
 * une carte sans titre n'est plus retrouvable) ; les autres champs, si — effacer une donnée fausse est légitime.
 */
export async function modifierEvenement(evenementId: number, champs: ChampsEvenement, auteur: Auteur): Promise<Issue> {
  const demande: [keyof ChampsEvenement, string, string | null][] = [];
  if (champs.objet !== undefined) {
    const objet = texte(champs.objet);
    if (objet === null) return { ok: false, motif: 'Le « quoi » ne peut pas être vide : sans lui la carte devient introuvable.' };
    demande.push(['objet', 'objet', objet]);
  }
  if (champs.demandeurNom !== undefined) demande.push(['demandeurNom', 'demandeur_nom', texte(champs.demandeurNom)]);
  if (champs.demandeurEmail !== undefined) demande.push(['demandeurEmail', 'demandeur_email', texte(champs.demandeurEmail)]);
  if (champs.adresseLibre !== undefined) demande.push(['adresseLibre', 'adresse_libre', texte(champs.adresseLibre)]);
  /**
   * 🔴 LOT CAPSULE-TYPE-EVENEMENT — LE TYPE, AVEC SA GARDE. Un mot vide efface le type ; un mot hors liste serait
   * refusé par la base, et l'est d'abord ici pour que le refus dise QUOI plutôt qu'une erreur de contrainte.
   *
   * ⚠️ SANS LA MIGRATION 268, LA COLONNE N'EXISTE PAS : on n'écrit pas un champ qui n'a nulle part où aller, et le
   * refus le DIT. L'écran ne propose de toute façon pas le choix dans ce cas.
   */
  if (champs.categorie !== undefined) {
    const brut = typeof champs.categorie === 'string' ? champs.categorie.trim() : '';
    const valeur = brut === '' ? null : categorieValide(brut);
    if (brut !== '' && valeur === null) return { ok: false, motif: 'Ce type d’événement n’existe pas.' };
    if (!(await evenementQualifieDisponible())) {
      return { ok: false, motif: 'Le type d’événement n’est pas encore installé sur cette base (mise à jour 268 à appliquer).' };
    }
    demande.push(['categorie', 'categorie', valeur]);
  }
  /**
   * 🔴 LOT URGENCE-EVENEMENT, POINT 3 — LE NIVEAU D'URGENCE, AVEC SA GARDE. Même forme, mot pour mot, que le type
   * juste au-dessus : un mot vide efface le niveau, un mot hors liste est refusé ICI pour que le refus dise QUOI
   * plutôt qu'une erreur de contrainte, et sans la migration 268 la colonne n'existe pas — on n'écrit pas un champ
   * qui n'a nulle part où aller.
   */
  if (champs.urgence !== undefined) {
    const brut = typeof champs.urgence === 'string' ? champs.urgence.trim() : '';
    const valeur = brut === '' ? null : urgenceValide(brut);
    if (brut !== '' && valeur === null) return { ok: false, motif: 'Ce niveau d’urgence n’existe pas.' };
    if (!(await evenementQualifieDisponible())) {
      return { ok: false, motif: 'Le niveau d’urgence n’est pas encore installé sur cette base (mise à jour 268 à appliquer).' };
    }
    demande.push(['urgence', 'urgence', valeur]);
  }
  if (demande.length === 0) return { ok: false, motif: 'Rien à modifier.' };

  return withTransaction(async (q) => {
    // LIRE AVANT D'ÉCRIRE : `withTransaction` commite au retour (db/client.ts:52-54), donc un refus rendu après une
    //   écriture serait un refus qui a écrit. Et la lecture sert aussi au journal : sans l'AVANT, une trace ne dit rien.
    /* 🔴 `categorie` ET `urgence` NE SONT LUES QUE SI ELLES SONT DEMANDÉES : sans la 268 ces colonnes n'existent
       pas, et les nommer dans le SELECT ferait échouer une modification de l'objet, qui n'a rien demandé ni au
       type ni au niveau d'urgence.
       ⚠️ ON LIT CE QU'ON ÉCRIT, ET PAS PLUS : la liste est DÉRIVÉE de `demande`, et non recopiée — sans quoi un
       troisième champ de la 268 ajouté plus tard s'écrirait sans que le journal sache dire son « avant ». */
    const relues = (['categorie', 'urgence'] as const).filter((c) => demande.some(([, col]) => col === c));
    const { rows: avant } = await q<Record<string, string | null>>(
      `SELECT objet, demandeur_nom, demandeur_email, adresse_libre, reference
              ${relues.map((c) => `, ${c}`).join('')} FROM gestion_evenement
        WHERE id = $1 FOR UPDATE`, [evenementId]);
    if (!avant[0]) return { ok: false, motif: 'Cet événement n’existe pas.' };

    // Seuls les champs qui CHANGENT VRAIMENT sont écrits et journalisés : rouvrir un formulaire et le valider sans
    //   rien toucher ne doit pas remplir le journal de lignes qui ne racontent rien.
    const changes = demande.filter(([, colonne, valeur]) => (avant[0][colonne] ?? null) !== valeur);
    if (changes.length === 0) return { ok: true, evenementId };

    const set = changes.map(([, colonne], i) => `${colonne} = $${i + 2}`).join(', ');
    await q(`UPDATE gestion_evenement SET ${set}, maj_le = now() WHERE id = $1`,
      [evenementId, ...changes.map(([, , valeur]) => valeur)]);
    for (const [nom, colonne, valeur] of changes) {
      await journaliser(q, 'evenement', evenementId, 'modification', auteur,
        `${nom} modifié sur ${avant[0].reference}`, avant[0][colonne] ?? null, valeur);
    }
    return { ok: true, evenementId };
  });
}

/**
 * ══ 🔴🔴 LOT FRISE-CONSTRUCTIBLE — DÉPLACER LA DATE D'OUVERTURE D'UN ÉVÉNEMENT ═══════════════════════════════════
 *
 * Arno, point 1 : « AU DÉPART : la frise montre seulement le carré “Ouverture” (date d'ouverture de l'événement,
 * MODIFIABLE). »
 *
 * 🔴 UNE SEULE VÉRITÉ, ET C'EST `gestion_evenement.ouvert_le`. La carte d'ouverture de la frise AFFICHE cette
 * date ; la corriger corrige donc l'événement, et non une copie rangée ailleurs. Écrire une étape d'ouverture
 * manuelle à côté aurait donné deux dates d'ouverture libres de diverger — et c'est la carte qu'on regarde en
 * premier sur chaque dossier.
 *
 * ⚠️ ON LIT AVANT D'ÉCRIRE (`FOR UPDATE`) : `withTransaction` commite au retour (db/client.ts), donc un refus
 * rendu après une écriture serait un refus qui a écrit. Piège déjà consigné dans ce fichier.
 *
 * ⚠️ MIDI, ET NON MINUIT. La saisie donne un JOUR (« 2026-10-06 ») ; l'ancrer à minuit en heure locale fait
 * basculer la veille dès qu'un lecteur regarde depuis un fuseau en retard. Convention déjà retenue au lot LOT-1
 * des permis, pour exactement cette raison.
 */
export async function deplacerOuvertureEvenement(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- signature gardée pour la route : le geste est refusé
  _evenementId: number, _jour: string, _auteur: Auteur,
): Promise<Issue> {
  /* 🔴🔴 Arno (23/10/2026, option A, accord explicite) — LA DATE D'OUVERTURE NE SE MODIFIE PLUS : c'est celle de la création.
     Le geste est REFUSÉ ici, pour l'écran comme pour l'API, et la réponse dit où noter une date à venir. Rien n'est écrit. */
  return { ok: false, motif: MOT_OUVERTURE_NON_MODIFIABLE };
}

/**
 * CHANGE L'ÉTAT DE TRAVAIL d'une carte : « à traiter » ou « en cours ».
 *
 * ══ 🔴🔴 LOT ETAT-PAR-LA-FRISE — « TRAITÉ » N'EST PLUS UN ÉTAT QU'ON ÉCRIT ICI ═══════════════════════════════════
 *
 * CONSTAT D'ARNO (08/10/2026) : GES-2026-000001 restait « clos » alors que sa carte Clôture avait été supprimée.
 * La cause tenait à ce que l'état vivait en DEUX endroits — la frise, et cette colonne — et que seul le premier
 * avait changé. Sa règle : « Aucun autre chemin ne doit pouvoir mettre l'état en contradiction avec la frise. »
 *
 * 🔴 CETTE FONCTION ÉTAIT L'AUTRE CHEMIN. Elle écrivait `etat = 'traite'` et `traite_le = now()` depuis le
 * sélecteur à trois boutons de la carte en plein écran, sans qu'aucune carte ne soit posée. Elle REFUSE désormais
 * « traité », et DIT par où passer : poser une carte « Clôture » sur la frise (ou la retirer pour rouvrir).
 *
 * ⚠️ AUCUN BOUTON N'EST RETIRÉ (garde-fou CLAUDE.md) : les trois boutons d'`EtatCarte` sont toujours là, et le
 * troisième répond maintenant par une phrase qui apprend la règle — au lieu d'écrire une valeur que plus
 * personne ne lit, et qui mentait. C'est le seul effet visible de ce lot sur un écran, et il est signalé à Arno.
 *
 * 🔴 LES DEUX PREMIERS ÉTATS RESTENT ÉCRITS ICI, ET C'EST VOULU : « pas encore regardé » contre « je m'en
 * occupe » est un fait que la frise ne connaît pas — aucune carte ne dit qu'on a commencé à regarder.
 *
 * ⚠️ `traite_le` EST EFFACÉE PAR CE GESTE, et la base l'EXIGE (`gestion_evenement_traite_chk` : l'état et la date
 * vont ensemble, migration 228). Un événement repassé « en cours » perd donc sa vieille date de traitement —
 * c'est ce que cette fonction faisait déjà, et la date de clôture qui compte est désormais celle de la carte.
 */
export async function changerEtatEvenement(evenementId: number, etat: EtatEvenement, auteur: Auteur): Promise<Issue> {
  if (!etatDeTravail(etat)) return { ok: false, motif: MOTIF_CLOTURE_PAR_LA_FRISE };
  return withTransaction(async (q) => {
    const { rows } = await q<{ etat: string; reference: string }>(
      `SELECT etat, reference FROM gestion_evenement WHERE id = $1 FOR UPDATE`, [evenementId]);
    if (!rows[0]) return { ok: false, motif: 'Cet événement n’existe pas.' };
    if (rows[0].etat === etat) return { ok: false, motif: `Cet événement est déjà « ${etat} ».` };

    await q(
      `UPDATE gestion_evenement
          SET etat = $2,
              traite_le = CASE WHEN $2 = 'traite' THEN now() ELSE NULL END,
              traite_par = CASE WHEN $2 = 'traite' THEN $3::bigint ELSE NULL END,
              traite_par_libelle = CASE WHEN $2 = 'traite' THEN $4 ELSE NULL END,
              maj_le = now()
        WHERE id = $1`, [evenementId, etat, auteur.id, auteur.libelle]);
    await journaliser(q, 'evenement', evenementId, 'etat', auteur,
      `état de ${rows[0].reference} changé à la main`, rows[0].etat, etat);
    return { ok: true, evenementId };
  });
}

/** Les événements OUVERTS, pour le sélecteur « rattacher à un événement existant ». Les plus récents d'abord. */
export async function listerEvenementsOuverts(limite = 50): Promise<{ id: number; reference: string; objet: string }[]> {
  const { rows } = await query<{ id: number; reference: string; objet: string }>(
    /* 🔴 LOT ETAT-PAR-LA-FRISE — « ouvert » se deduit des cartes de BORNE de la frise. Le selecteur
       « rattacher a un evenement existant » propose donc exactement ce que les frises disent ouvert. */
    `SELECT e.id::int AS id, e.reference, e.objet FROM gestion_evenement e
      WHERE ${sqlEvenementOuvertParLaFrise('e')} ORDER BY e.ouvert_le DESC, e.id DESC LIMIT $1`, [limite]);
  return rows;
}

/**
 * Ce qu'on sait d'un échange pour PRÉ-REMPLIR une nouvelle carte : son objet, et l'interlocuteur du dernier message
 * REÇU (celui qui demande — pas nous). Rien n'est deviné au-delà de ce que le mail contient, et tout reste modifiable
 * à l'écran : la proposition est une commodité, jamais une vérité.
 */
export async function preremplir(filId: number): Promise<NouvelEvenement | null> {
  const { rows } = await query<{ objet: string | null; nom: string | null; email: string | null; corps: string | null }>(
    `SELECT f.objet_initial AS objet,
            (SELECT nullif(btrim(m.de_nom), '') FROM gestion_message m
              WHERE m.fil_id = f.id AND m.sens = 'recu' AND m.exclu_le IS NULL
              ORDER BY m.recu_le DESC LIMIT 1) AS nom,
            (SELECT m.de_adresse FROM gestion_message m
              WHERE m.fil_id = f.id AND m.sens = 'recu' AND m.exclu_le IS NULL
              ORDER BY m.recu_le DESC LIMIT 1) AS email,
            (SELECT left(m.corps_texte, 2000) FROM gestion_message m
              WHERE m.fil_id = f.id AND m.sens = 'recu' AND m.exclu_le IS NULL
              ORDER BY m.recu_le ASC LIMIT 1) AS corps
       FROM gestion_fil f WHERE f.id = $1`, [filId]);
  const r = rows[0];
  if (!r) return null;
  // LOT 4c — l'objet est débarrassé de sa cascade de « Re: / TR: / Fwd: », et l'adresse est LUE dans le mail quand elle
  //   y est écrite (sinon le champ reste vide). Les deux passent par des fonctions PURES, éprouvées sur des objets réels.
  //   On nettoie à la SOURCE : la carte créée à partir de cette proposition naît donc avec un titre propre, sans qu'on
  //   ait jamais à réécrire une donnée déjà enregistrée.
  const objet = nettoyerObjet(r.objet);
  return {
    objet: objet || '(sans objet)',
    demandeurNom: r.nom,
    demandeurEmail: r.email,
    adresseLibre: adresseProposee(r.objet, r.corps),
  };
}

/**
 * 🔴 LOT CONTACTS-ET-EVENEMENT — L'ÉVÉNEMENT EFFECTIF D'UN MAIL. LECTURE SEULE.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 « EFFECTIF » PARCE QU'IL Y EN A DEUX SOURCES, ET QU'ELLES NE DISENT PAS LA MÊME CHOSE :
 *   · l'affectation de CE MAIL (migration 234) — elle prime, parce qu'elle a été posée SUR lui ;
 *   · à défaut, celle de son ÉCHANGE — le cas ordinaire.
 * Afficher l'une pour l'autre ferait croire qu'un mail déplacé est resté avec son fil, ou l'inverse. La `portee`
 * rendue dit donc toujours LAQUELLE des deux on regarde : c'est ce que l'écran affiche, et ce qu'il faut savoir
 * avant de délier.
 *
 * ⚠️ SANS LA MIGRATION 234, la colonne `message_id` n'est nommée nulle part : on ne lit que l'échange, et la
 * portée rendue est toujours `conversation` — exactement le comportement d'avant ce lot.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

export async function evenementDuMail(messageId: number): Promise<EvenementDuMail | null> {
  if (!Number.isSafeInteger(messageId) || messageId <= 0) return null;
  const surLeMail = await deplacementsDeMailsDisponibles();
  const qualifie = await evenementQualifieDisponible();
  const colonnes = qualifie ? 'e.categorie, e.urgence' : 'NULL::text AS categorie, NULL::text AS urgence';
  /* 🔴🔴 LOT EVENEMENT-RATTACHE-COHERENT — « rattaché » a UNE définition (`sqlEvenementsRattaches`), que la pastille
     de la ligne lit aussi : une affectation de CE message, sinon une affectation du fil entier. Même ordre que la
     ligne (en cours d'abord) : le premier rattaché affiché ici est celui que la pastille compte. */
  const { rows } = await query<{
    id: string; reference: string; objet: string; portee: string; etat: string;
    categorie: string | null; urgence: string | null;
  }>(
    `SELECT r.id::text, r.reference, r.objet, r.portee, e.etat, ${colonnes}
       FROM (${sqlEvenementsRattaches(surLeMail, 'ARRAY[$1::bigint]')}) r
       JOIN gestion_evenement e ON e.id = r.id
      ORDER BY ${ORDRE_RATTACHES}
      LIMIT 1`, [messageId]);
  if (!rows[0]) return null;
  return {
    evenementId: Number(rows[0].id), reference: rows[0].reference, objet: rows[0].objet,
    etat: rows[0].etat, portee: rows[0].portee === 'mail' ? 'mail' : 'conversation',
    categorie: rows[0].categorie, urgence: rows[0].urgence,
  };
}
