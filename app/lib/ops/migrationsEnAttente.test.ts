import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyserMigration, instructions, planifier } from './migrationsNouvelles';

// Migrations de RÉVEIL préparées la nuit du 16/10/2026. 362 (réveil de 216) : DÉCIDÉE par Arno le 16/10, déplacée dans
// db/migrations (part à la prochaine mise à jour). 361 (réveil de 212) : toujours EN ATTENTE hors de db/migrations (la mise à
// jour de la prod ne la voit pas). Ces tests garantissent qu'elles passent le garde, reproduisent exactement l'original et
// fournissent ce que le code lit.
const lire = (dossier: string, fichier: string) => readFileSync(path.join(process.cwd(), dossier, fichier), 'utf8');
const ATTENTE = 'db/migrations-en-attente';
const MIGRATIONS = 'db/migrations';
/** 🔴🔴 (Arno, 15/12/2026, 14h10 : pas de destinataire écrit en dur) la 566, désignée par son NUMÉRO, lu dans le dossier : le nom de son fichier (l'historique) n'est pas recopié ici. */
const M566 = readdirSync(path.join(process.cwd(), MIGRATIONS)).find((n) => n.startsWith('566_')) ?? '566 absente';

/** Instructions exécutées, sans transactions, sans commentaires de colonnes/tables, sans SELECT de vérification. */
function coeur(sql: string): string[] {
  return instructions(sql)
    .map((i) => i.replace(/\s+/g, ' ').trim())
    .filter((i) => !/^(BEGIN|COMMIT)$/i.test(i) && !/^COMMENT ON /i.test(i) && !/^SELECT /i.test(i));
}

describe.each([
  [ATTENTE, '361_permis_emprise_numero_reveil.sql', '212_permis_emprise_numero.sql'],
  [MIGRATIONS, '362_permis_cerfa_ia_reveil.sql', '216_permis_cerfa_ia.sql'],
])('%s/%s (réveil de %s)', (dossier, reveil, original) => {
  const contenu = lire(dossier, reveil);
  const a = analyserMigration({ fichier: reveil, contenu });

  it('passe le garde de la mise à jour (aucun refus), enveloppée dans une transaction, sans en-tête irréversible', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
  });
  it('déclare remplacer l’original, sans le réécrire', () => {
    expect(a.remplace).toEqual([original]);
  });
  it('exécute EXACTEMENT les mêmes instructions que l’original (hors transactions, commentaires et vérifications)', () => {
    expect(coeur(contenu)).toEqual(coeur(lire('db/migrations', original)));
  });
});

describe('ce que le code lit et écrit existe bien', () => {
  it('361 : colonne numero + compteur permis_emprise_numero (dossier_id, dernier_numero), comme empriseReconstruiteRepo', () => {
    const repo = readFileSync(path.join(process.cwd(), 'app/lib/permis/empriseReconstruiteRepo.ts'), 'utf8');
    expect(repo).toContain('INSERT INTO permis_emprise_numero (dossier_id, dernier_numero)');
    const a = analyserMigration({ fichier: '361_x.sql', contenu: lire(ATTENTE, '361_permis_emprise_numero_reveil.sql') });
    expect(a.tablesCreees).toEqual(['permis_emprise_numero']);
    expect(a.colonnesAjoutees).toEqual([{ table: 'permis_emprise_reconstruite', colonne: 'numero' }]);
  });
  it('362 : toutes les colonnes de permis_cerfa_ia lues ou écrites par compteRenduIaRepo', () => {
    const sql = lire(MIGRATIONS, '362_permis_cerfa_ia_reveil.sql');
    for (const col of ['dossier_id', 'transmission', 'lecture', 'modele', 'cout_usd', 'empreinte_ged', 'statut', 'motif', 'passe_le']) {
      expect(sql, col).toMatch(new RegExp(`^\\s+${col}\\s`, 'm'));
    }
  });
});

describe('rangement : 362 appliquée en prod, 363 (invitations), 364 (résidence du compte) et 365 (invités des tâches) partent à la prochaine mise à jour, 361 reste en attente', () => {
  const dossier = path.join(process.cwd(), MIGRATIONS);
  const existants = readdirSync(dossier).filter((n) => n.endsWith('.sql')).map((n) => ({ fichier: n, contenu: readFileSync(path.join(dossier, n), 'utf8') }));
  const ECARTEES = ['148_mention_sources_graphiques.sql', '212_permis_emprise_numero.sql', '216_permis_cerfa_ia.sql', '262_gestion_piece_classement.sql'];
  // Pas encore appliquées en prod (16/10/2026, après la publication de 4c8cd637 qui a appliqué la 362).
  // 365 : lot GESTION-INVITATIONS-TACHES (17/10/2026). 369 : lot L0, rapprochement des fiches de l'application (17/10/2026).
  // 370 : lot L1, loyer de départ, taux et honoraires de gestion (17/10/2026). 371 : droit de la tuile Location (17/10/2026).
  // 372 : fiche du bien, annexes en arbre, N° de mandat (tuile Location, 17/10/2026). 373 : sortie du portefeuille.
  // 374 : formulaire complet du bien (tuile Location, 17/10/2026). 375 : « propriétaire(s) en gestion ? ».
  // 376 : famille de bien, parking, accès, annexe à une autre adresse (tuile Location, 17/10/2026).
  // 377 : date de la dernière AG de copropriété, par immeuble (tuile Location, 18/10/2026).
  // 378 : nom d'une annexe « Autre », assurance PNO et sa date anniversaire (tuile Location, 18/10/2026).
  // 379 : entretien à prévoir, annotation et détachement d'une annexe, mandat de transaction (tuile Location, 18/10/2026).
  // 380 : origine de l'archivage d'un propriétaire (tuile Location, 18/10/2026).
  // 381 : origine de la sortie d'un bien (tuile Location, 18/10/2026).
  // 382 : « Non soumis » au DPE (tuile Location, 18/10/2026).
  // 383 : préavis du locataire et zone tendue (tuiles Location / Gestion, 18/10/2026).
  // 384 : date de l'état des lieux de sortie prévu (accueil Location, 18/10/2026).
  // 385 : état des lieux de sortie planifié — lien vers la tâche du module de tâches (accueil Location, 19/10/2026).
  // 386 : fiche bien = lots loués ensemble — regroupement, lot orphelin en bien autonome, réintégration (19/10/2026).
  // 387 : rapprochement des dossiers clients copiés — propositions et décisions (tuile Gestion, 19/10/2026).
  // 388 : dossier attitré d'un bien et rapprochement des biens (tuile Gestion, 19/10/2026).
  // 389 : identifiants de l'arborescence Drive validée N3 → N10 (tuile Gestion, 19/10/2026).
  // 390 : « Bien en gestion ? » propre à chaque bien (tuile Location, 20/10/2026).
  // 391 : conditions d'entrée d'un bail, écran « Nouveau locataire » (tuile Location, 20/10/2026).
  // 392 : jours de prélèvement 1/5/10/15, honoraires propriétaire (barèmes datés, zone très tendue) (tuile Location, 20/10/2026).
  // 393 : le bail devient une fiche ; garants et contacts rattachés ; verrou ni DELETE ni TRUNCATE (Location / Gestion, 20/10/2026).
  // 394 : la branche « BAIL » du Drive rattachée au bail (bail_id sur gestion_drive_noeud) (Location, 20/10/2026).
  // 395 : le mail « Nouvelle location » (destinataires, journal des envois) et les versions des barèmes (Location, 21/10/2026).
  // 396 : le digicode porté par l'immeuble (adresse normalisée), son journal (Location / Gestion, 21/10/2026).
  // 397 : la date de signature des mandats de gestion et de transaction (fiche propriétaire) (Location, 21/10/2026).
  // 398 : le message d'accompagnement dans le journal d'envoi du mail « Nouvelle location » (Location, 21/10/2026).
  // 399 : un digicode par bâtiment (immeuble = adresse normalisée + bâtiment normalisé), journal du bâtiment (Gestion / Location, 21/10/2026).
  // 400 : « Paiement des charges » de copropriété sur le bien (propriétaire / agence) (Location, 21/10/2026).
  // 401 : « ID fiscal du bien » (avis de taxe foncière), sur le bien principal (Location, 21/10/2026).
  // 402 : honoraires propriétaire saisis à la main (marque « saisi à la main ») (Location, 21/10/2026).
  // 403 : le statut du bien — en gestion / ancienne gestion / location seule — et le journal de ses transitions (Gestion / Location, 21/10/2026).
  // 404 : l'arbre « Base de données location seule » du Drive (arbre de chaque nœud, racine inscrite) (Gestion / Location, 21/10/2026).
  // 405 : la fin de gestion en deux temps — marque d'archivage, réglages datés de la Location (délai d'archivage) (Gestion, 21/10/2026).
  // 406 : « Outils de suivi » — l'activité location (une ligne par bail), apporteurs, règle de commission, « Voir les commissions » (Location, 22/10/2026).
  // 407 : origine du contact, annuaire des apporteurs rattachés à un collègue (daté), choix de prime (Location, 23/10/2026).
  // 408 : l'historique du suivi — mandats de gestion perdus du fichier, écarts expliqués avec le fichier (Location, 23/10/2026).
  // 409 : rattachement d'un apporteur à son collègue « depuis toujours » (date d'effet vide) (Location, 23/10/2026).
  // 410 : la date de début de rattachement des mails d'un événement (`rattache_depuis`), avec reprise (Gestion, 23/10/2026).
  // 411 : l'origine du contact « Personnalisé » et son texte (Location, 24/10/2026).
  // 412 : la prime de nouvelle gestion d'un local (montant de la règle, catégorie « local ») (Location, 24/10/2026).
  // 413 : la commission d'apporteur « One shot » / « Récurrent », part location + part gestion (Location, 24/10/2026).
  // 414 : le nom de famille et le prénom des apporteurs, séparés (reprise : dernier mot = nom) (Location, 24/10/2026).
  // 415 : l'origine du contact « Propriétaire déjà client » (Location, 24/10/2026).
  // 416 : le « mot de passe oublié » de l'administration (liens et demandes) (Administration, 24/10/2026).
  // 417 : la traçabilité du journal (sujet, champ, session, écran) des fiches modifiées depuis « Suivi du mois » (Location, 24/10/2026).
  // 418 : le journal accepte les entités « location_activite » et « location_bail » (Dossier de location, réparation de catégorie) (24/10/2026).
  // 419 : apporteurs internes (liés à un compte) / externes, durée du récurrent, rémunération du collègue de rattachement (Location, 24/10/2026).
  // 422 : la date du passage d'un apporteur externe en interne (dossiers passés inchangés) (Location, 24/10/2026).
  // 421 : la fiche d'identité d'un apporteur externe (civilité, adresse, notes, autres téléphones et e-mails) (Location, 24/10/2026).
  // 420 : une règle d'apporteur ou une rémunération de collègue « depuis toujours » (Location, 24/10/2026).
  // 423 : les indices de révision (IRL, ILC, ILAT, ICC), l'indice du bail et sa date de révision, les loyers révisés (Location, 25/10/2026).
  // 424 : le « Statut du bien » validé à la main sur une ligne du Suivi du mois (Location, 25/10/2026).
  // 425 : l'origine du contact portée par le propriétaire, héritée par ses locations (Location, 25/10/2026).
  // 426 : la date de bascule de la règle des annexes (1 lot principal = 1 gestion) (Location, 25/10/2026).
  // 427 : la « Marge GLI » versionnée (Location, 25/10/2026).
  // 428 : le droit « Accès au Résultat net de l'agence », à faux pour tous les comptes (Location, 26/10/2026).
  // 429 : la correction manuelle de la frise d'un événement (valeur d'origine auto_*, corrige_*) (Gestion, 26/10/2026).
  // 430 : le bien « rentré occupé » (réponse sur le bien, bail du locataire en place) (Location, 26/10/2026).
  // 431 : bascules du 01/10/2026 (annexes, entrée au 1er locataire) et conversion d'une ligne en « Mandat de gestion seul » (Location, 26/10/2026).
  // 432 : les rattachements manuels d'un libellé de négociateur à un compte collaborateur (Location, 26/10/2026).
  // 433 : la tuile « Transaction » (droit perm_transaction, ventes, rétrocessions, gestion du mois, journal) (Transaction, 27/10/2026).
  // 434 : l'onglet « Compromis », la société des collaborateurs et la répartition de la commission (Transaction, 27/10/2026).
  // 435 : le prix de vente d'un compromis ou d'une vente (Transaction, 27/10/2026).
  // 436 : l'annulation d'un compromis (motif, date, note) (Transaction, 27/10/2026).
  // 437 : les commissions versées (négociateurs, apporteur) saisies en HT ou en TTC (Transaction, 28/10/2026).
  // 438 : un collaborateur des deux sociétés (« CRITERIMMO et MACJ », société choisie vente par vente) (Transaction, 28/10/2026).
  // 439 : le statut de chaque personne (associé, salarié, indépendant, observateur), figé sur chaque côté de vente (Comptes, 28/10/2026).
  // 440 : l'inter-cabinet entre nos sociétés (registre des lignes miroir) et le taux de rémunération des négociateurs (Transaction, 28/10/2026).
  // 441 : « Commissionné / Non commissionné » d'un administrateur, figé sur chaque côté de vente (Comptes, Transaction, 28/10/2026).
  // 442 : le mode de chaque commission de négociateur (calculée / saisie à la main) (Transaction, 29/10/2026).
  // 443 : les vendeurs et acquéreurs — particulier ou société, civilité, prénom, représentants (Transaction, 30/10/2026).
  // 444 : le statut d'un négociateur SANS compte, par libellé des fichiers (Transaction, LOT BX, 30/10/2026).
  // 445 : le prénom et le nom d'un négociateur sans compte (Transaction, LOT CG, 31/10/2026).
  // 446 : le coût MONGA HT de la gestion du mois (Transaction › Gestion, LOT GE3, 31/10/2026).
  // 447 : les salaires chargés de la Location, mois par mois (Suivi CA › Location, LOT LO11, 01/11/2026).
  // 448 : le droit de la tuile « Mon espace » (lot 1 de docs/PLAN_MON_ESPACE.md, 02/11/2026).
  // 449 : le n° de mandat d'une vente, unique par structure (lot 2 de docs/PLAN_MON_ESPACE.md, 02/11/2026).
  // 450 : « L'utiliser » — les apporteurs qu'un collaborateur utilise (lot 9 de docs/PLAN_MON_ESPACE.md, 02/11/2026).
  // 451 : les coûts saisis (salaires par salarié, « Autres ») et la fonction des profils (Mon espace « Les coûts », lot 2, 03/11/2026).
  // 452 : la validation d'un poste du mois (« Saisir les coûts du mois », Mon espace « Les coûts », lot 3, 03/11/2026).
  // 453 : les fonctions datées, l'activité principale (salaire) et le salaire rattaché au collaborateur (Mon espace « Les coûts », D35, 03/11/2026).
  // 454 : une case de permission pour chaque tuile du menu — Audit, Sources de données, « Les coûts » (Administratif › Comptes, D37, 04/11/2026).
  // 455 : l'apporteur Particulier / Professionnel (statut TVA de la fiche, statut d'une rétrocession — D38, 04/11/2026).
  // 456 : le « New » d'un événement, état propre (seuil du dernier mail reçu vu — lot NEW-EVENEMENT-PROPRE, 04/11/2026).
  // 457 : le journal des mails automatiques du préavis et de la sortie (accusé aux locataires, information ADHOC — 05/11/2026).
  // 458 : le compte du négociateur sur les lignes de commission et les rétrocessions (Mon espace, cloisonnement — 05/11/2026).
  // 459 : le compromis commun à deux collaborateurs (marque « clients à renseigner », journal des mails — 05/11/2026).
  // 460 : les destinataires des mails de préavis et de sortie (trois listes dans « Paramètres Location » — 05/11/2026).
  const A_VENIR = ['363_admin_invitation.sql', '364_internaute_residence.sql', '365_gestion_tache_invite.sql', '366_gestion_tache_evenement.sql',
    '367_gestion_tache_evenement_reprise.sql', '368_gestion_tache_sans_bien.sql', '369_gestion_annuaire_rapprochement.sql',
    '370_gestion_honoraires_gestion.sql', '371_location_droit.sql', '372_location_biens_annexes.sql',
    '373_location_sortie_portefeuille.sql', '374_location_bien_complet.sql',
    '375_location_proprietaire_en_gestion.sql', '376_location_bien_famille.sql', '377_location_immeuble_ag.sql',
    '378_location_annexe_nom_pno.sql', '379_location_entretien_annexe_mandat.sql', '380_location_origine_archivage.sql',
    '381_location_origine_sortie_bien.sql', '382_location_dpe_non_soumis.sql', '383_location_preavis.sql', '384_location_etat_des_lieux.sql',
    '385_location_edls.sql', '386_location_regroupement.sql', '387_gestion_rapprochement_dossiers.sql',
    '388_gestion_dossier_attitre_bien.sql', '389_gestion_drive_noeud.sql', '390_location_bien_en_gestion.sql',
    '391_location_conditions_entree.sql', '392_location_honoraires_proprietaire.sql', '393_location_bail_rattachements.sql',
    '394_location_bail_drive.sql', '395_location_mail_nouvelle_location.sql', '396_gestion_immeuble_digicode.sql', '397_location_mandat_date_signature.sql', '398_location_mail_message.sql',
    '399_gestion_immeuble_digicode_batiment.sql', '400_location_charges_copro.sql',
    '401_location_id_fiscal.sql', '402_location_honoraires_saisis.sql', '403_gestion_statut_bien.sql',
    '404_gestion_drive_arbre_location_seule.sql', '405_gestion_fin_de_gestion_archivage.sql', '406_location_suivi_activite.sql', '407_location_suivi_origine_apporteurs.sql',
    '408_location_suivi_historique.sql', '409_location_apporteur_depuis_toujours.sql', '410_gestion_evenement_rattache_depuis.sql',
    '411_location_origine_personnalisee.sql', '412_location_prime_local.sql', '413_location_commission_apporteur_gestion.sql', '414_location_apporteur_nom_prenom.sql', '415_location_origine_proprietaire_deja_client.sql', '416_admin_reinitialisation_mot_de_passe.sql',
    '417_gestion_journal_trace.sql', '418_gestion_journal_location.sql', '419_location_apporteur_interne_remuneration.sql', '420_location_apporteur_depuis_toujours_versions.sql', '421_location_apporteur_fiche_identite.sql', '422_location_apporteur_interne_depuis.sql', '423_location_indices_loyers.sql', '424_location_statut_bien_manuel.sql',
    '425_location_origine_proprietaire.sql', '426_location_bascule_annexes.sql', '427_location_marge_gli.sql', '428_admin_droit_resultat_net.sql',
    '429_gestion_etape_correction.sql', '430_location_rentre_occupe.sql', '431_location_bascules_octobre_conversion.sql', '432_location_negociateur_alias.sql',
    '433_transaction.sql', '434_transaction_compromis_repartition.sql', '435_transaction_prix_vente.sql', '436_transaction_annulation_compromis.sql',
    '437_transaction_commissions_unite.sql', '438_transaction_societe_les_deux.sql',
    '439_admin_statut_compte.sql', '440_transaction_inter_cabinet.sql', '441_admin_commissionne.sql',
    '442_transaction_mode_commission.sql', '443_transaction_personne_type.sql', '444_transaction_negociateur_statut.sql',
    '445_transaction_negociateur_nom.sql', '446_transaction_gestion_monga.sql', '447_transaction_location_salaires.sql',
    '448_mon_espace_droit.sql', '449_transaction_numero_mandat.sql', '450_mon_espace_apporteur_utilise.sql', '451_couts_saisis.sql', '452_couts_validation.sql',
    '453_fonctions_datees_activite_principale.sql', '454_permissions_tuiles.sql', '455_apporteur_particulier_professionnel.sql',
    '456_gestion_evenement_nouveaute.sql', '457_location_mails_preavis_sortie.sql', '458_transaction_negociateur_compte.sql', '459_mon_espace_compromis_commun.sql', '460_location_destinataires_preavis_sortie.sql',
    '461_location_lot_copropriete.sql', '462_admin_taux_commission.sql', '463_gestion_monga_traduction.sql', '464_location_previsite.sql', '465_gestion_tache_invitation_contacts.sql', '466_location_mails_texte_modifiable.sql',
    '467_location_validation_sortie_edls.sql', '468_location_sortie_pieces_retenue.sql', '469_gestion_tache_sorte_rdv.sql', '470_gestion_tache_creneau_sans_heure.sql', '471_ca_gestion_saisie.sql', '472_couts_remunerations_associes.sql',
    '473_location_preavis_test.sql', '474_location_previsite_brouillon.sql', '475_location_copropriete_ag_historique.sql', '476_gestion_fiche_copropriete.sql', '477_gestion_digicode_depuis_fiche_copropriete.sql',
    '478_gestion_digicode_unifie.sql', '479_gestion_digicode_mails.sql', '480_adresse_nature_personnes.sql', '481_location_copropriete_ag_pv.sql', '482_gestion_digicode_code_15.sql', '483_location_copropriete_ag_origine_fiche_bien.sql', '484_gestion_digicode_mail_gestion.sql', '485_adresse_nature_biens.sql', '486_adresse_apporteurs.sql', '487_gestion_digicode_retrait.sql', '488_gestion_copropriete_batiment_retrait.sql', '489_gestion_copropriete_batiment_adresse.sql', '490_gestion_copropriete_batiment_unicite_adresse.sql', '491_gestion_copropriete_rattachement_refus.sql', '492_location_mandat_par_bien.sql', '493_gestion_collaborateurs_prevenus.sql', '494_gestion_regles_courrier_location.sql', '495_location_reponses_rdv_locataires.sql', '496_gestion_regles_courrier_rdv.sql', '497_location_rdv_non_invites.sql', '498_location_minutes_rdv.sql', '499_location_plage_horaire_rdv.sql', '500_gestion_regle_courrier_rdv_modifie.sql', '501_location_durees_rdv.sql', '502_gestion_annulation_tache.sql', '503_gestion_durees_par_defaut.sql', '504_gestion_copropriete_regroupement.sql', '505_gestion_adresse_officielle_ban.sql', '506_gestion_journal_copropriete.sql', '507_code_postal_insee.sql', '508_gestion_adresse_unification.sql', '509_gestion_personne_adresse_ban.sql', '510_gestion_adresse_ban_transaction_syndic.sql',
    // 🔴 (Arno, 23/11/2026) la 512 (arrêté des comptes) ; la 511 reste réservée à la 361 en attente
    '512_gestion_copropriete_arrete_comptes.sql',
    // 🔴 (Arno, 24/11/2026) la 513 (« Restitution faite » des 20 %) et la 514 (alerte du lundi) ; la 361 en attente prendra le premier numéro libre suivant (515)
    '513_location_restitution_vingt_pourcent.sql', '514_location_alerte_vingt_pourcent.sql',
    // 🔴 (Arno, 25/11/2026) la 515 (« x mails envoyés depuis cette page » du module 20 %) ; la 361 en attente prendra la 516
    '515_location_mail_vingt_pourcent.sql',
    // 🔴 (Arno, 25/11/2026, 22h06) la 516 (montant des 20 % retenus) ; la 361 en attente prendra la 517
    '516_location_montant_vingt_pourcent.sql',
    // 🔴 (Arno, 25/11/2026, 22h06) la 517 (liste « Restitution des 20 % » des Paramètres Location) ; la 361 en attente prendra la 518
    '517_location_destinataires_restitution_vingt.sql',
    // 🔴 (Arno, 25/11/2026, 22h06) la 518 (fenêtre « Faire restitution » : 20 %, motif, mails marqués) ; la 361 en attente prendra la 519
    '518_location_restitution_vingt_montant_motif.sql',
    // 🔴🔴 (décision d'Arno du 26/11/2026) la 520 (exclusivité des adresses EN BASE) ; la 519 n'est PAS utilisée ; la 361 en attente prendra la 521
    // (décision d'Arno du 26/11/2026 : elle n'est pas prête et ne part pas avec la 520)
    '520_gestion_copropriete_adresse_exclusive.sql',
    // 🔴🔴 (demande du 28/11/2026) la 522 (abréviations d'adresse dans la clé de la 520) ; 🔴🔴 (décision d'Arno du 28/11/2026) la 361 ne part pas avec elle :
    // elle prendra la 523 (la 521 n'est pas utilisée)
    '522_gestion_cle_adresse_abreviations.sql',
    // 🔴🔴 (décision d'Arno du 28/11/2026, « 1A ») la 524 (coordonnées du cabinet d'un syndic en liste) ; la 523 reste réservée à la 361
    '524_gestion_syndic_coordonnees_cabinet.sql',
    // 🔴🔴 (demande d'Arno du 01/12/2026, 10h50) la 526 (périodicité des entretiens d'un bien) ; la 525 n'est pas prise (réservée à la 361 en attente)
    '526_location_entretien_periodicite.sql',
    // 🔴🔴 (demande d'Arno du 01/12/2026, 11h34) la 527 (suivi des entretiens : réalisations, « Facture reçue »)
    '527_location_entretien_realisation.sql',
    // 🔴🔴 (lot E2) la 528 (suivi des entretiens : la boîte mail annexe de chaque ligne)
    '528_location_mail_entretien.sql',
    // 🔴🔴 (lot E3) la 529 (suivi des entretiens : le rappel automatique J-45, son interrupteur, ses traces et son journal)
    '529_location_rappel_entretien_auto.sql',
    // 🔴🔴 (lot F1) la 530 (suivi des entretiens : l'alerte interne « entretien dépassé » au service gestion)
    '530_location_alerte_entretien_interne.sql',
    // 🔴🔴 (lot F2) la 531 (suivi des entretiens : « Noter un appel », modèles par rang)
    '531_location_appel_entretien.sql',
    // 🔴 (01/12/2026, 15h54) la 532 (les deux mails « Suite à un appel »)
    '532_location_mail_entretien_appel.sql',
    // 🔴 (01/12/2026, 16h20) la 533 (le propriétaire d'un bien vacant pour destinataire)
    '533_location_entretien_proprietaire.sql',
    // 🔴 (01/12/2026, 18h04) la 534 (le modèle « Demande au propriétaire »)
    '534_location_mail_entretien_demande_proprietaire.sql',
    // 🔴 (01/12/2026, 18h04) la 535 (l'alerte interne « date d'entretien à renseigner »)
    '535_location_alerte_date_entretien.sql',
    // 🔴 (01/12/2026, 19h09) la 536 (le dernier entretien déclaré, sans justificatif)
    '536_location_entretien_dernier_declare.sql',
    // 🔴 (01/12/2026, 21h28) la 537 (les tables communes des suivis annuels de justificatif)
    '537_location_suivis_justificatif.sql',
    // 🔴 (01/12/2026, 22h52) la 538 (périodicité PNO, date anniversaire et périodicité de la taxe foncière)
    '538_location_pno_periodicite_taxe_fonciere.sql',
    // 🔴 (02/12/2026, 10h42) la 539 (un mail de suivi, plusieurs biens : la taxe foncière)
    '539_suivis_mail_plusieurs_biens.sql',
    // 🔴 (02/12/2026, 10h34) la 540 (l'interrupteur par module des suivis)
    '540_suivis_interrupteur_module.sql',
    // 🔴 (03/12/2026) la 541 (les réglages des suivis et les relances automatiques)
    '541_suivis_reglages_relances.sql',
    // 🔴 (03/12/2026) la 542 (les modèles de mail des suivis)
    '542_suivis_modeles_mail.sql',
    // 🔴 (03/12/2026) la 543 (la relance d'un modèle ajouté, désactivée par défaut)
    '543_suivis_relance_par_modele_active.sql',
    // 🔴 (03/12/2026) la 544 (les catégories et périodes des suivis, réglées par Arno)
    '544_suivis_categories_periodes.sql',
    // 🔴 (03/12/2026) la 545 (le plafond anti-harcèlement des relances)
    '545_suivis_plafond_relances.sql',
    // 🔴 (04/12/2026) la 546 (la chaîne d'escalade des relances)
    '546_suivis_chaine_relances.sql',
    // 🔴 (04/12/2026) la 547 (un sujet = un seul destinataire)
    '547_suivis_destinataire_unique.sql',
    // 🔴 (04/12/2026) la 548 (le mode « Semi-auto — relances auto » supprimé)
    '548_suivis_mode_semi_relances_supprime.sql',
    // 🔴 (04/12/2026) la 549 (la chaîne = la bibliothèque)
    '549_suivis_chaine_bibliotheque.sql',
    // 🔴 (04/12/2026) la 550 (un nom par modèle) et la 551 (l'écart minimum, les chaînes recalées) ; la 552 (taxe foncière : montants, dates de l'année de l'avis)
    // 🔴 (05/12/2026) la 553 (demande de compléments au propriétaire : tables, rôle dédié, fonctions de la page publique)
    // 🔴 (06/12/2026) la 554 (« Relancer l'invitation » : les liens émis par les relances d'une invitation à un rendez-vous)
    // 🔴 (13/12/2026) la 555 (le taux de gestion d'un bien sans locataire, proposé au bail suivant — décision d'Arno)
    // 🔴 (13/12/2026) la 556 (les nouveautés des collègues : visites, modifications de la frise, mise en service — décision d'Arno)
    // 🔴 (13/12/2026) la 557 (« Échange téléphonique » : la contrainte de type de la frise rejouée, une valeur de plus — décision d'Arno)
    // 🔴 (14/12/2026) la 558 (les mails du complément propriétaire gardés pour l'historique du bien, table en ajout seul — décision d'Arno)
    // 🔴 (14/12/2026) la 559 (les pièces jointes du complément : leurs références, leur rangement, le dépôt du rôle public — « migration 559 acceptée », Arno)
    // 🔴 (14/12/2026, soir) la 560 (le dépôt du complément admet les pièces de l'AGO et du décompte de charges : la fonction de la 559, liste élargie)
    // 🔴🔴 (Arno, 15/12/2026) la 561 (la réponse du propriétaire n'est plus perdue en silence : journal des échecs, état d'un lien utilisé, coordonnées de la gestion)
    // 🔴🔴 (Arno, 15/12/2026) la 562 (le rythme de nuit de la boîte : trois réglages, leur journal, l'heure de la dernière lecture de la veille)
    // 🔴🔴 (Arno, 15/12/2026) la 563 (un lien fermé autrement que par la réponse se dit tel : demande close, lien remplacé, expiré ; l'envoi perdu journalisé)
    // 🔴🔴 (Arno, 15/12/2026) la 564 (les deux comptes des honoraires d'un dossier sans conditions d'entrée, sur la ligne du Suivi ; NULL = non renseigné)
    // 🔴🔴 (Arno, 15/12/2026) la 565 (le complément propriétaire : les dates d'AGO connues pré-remplies, l'écart d'une date modifiée et la décision de l'agence)
    // 🔴🔴 (Arno, 15/12/2026, après-midi) la 566 (le décompte reçu envoyé au destinataire réglé : l'adresse réglée, chaque envoi par fichier, un seul envoi automatique)
    // 🔴🔴 (Arno, 15/12/2026, après-midi) la 567 (le bien identifié — type, étage, lot, porte, annexes, locataire en place — gardé pour la page du propriétaire)
    // 🔴🔴 (Arno, 15/12/2026, 14h10) la 568 (l'envoi du décompte à des destinataires réglables : automatique ou manuel, un suivi par fichier et par destinataire)
    // 🔴🔴 (Arno, 15/12/2026, 15h29) la 569 (les trois modèles « dernière AGO » du 20 % : la liste des modèles admis par la marque s'élargit)
    // 🔴🔴 (Arno, 16/12/2026, 21h36) la 570 (la prochaine tentative d'un envoi de la file : 5 s, 20 s, 60 s, puis 2 min — plus de retour en brouillon)
    // 🔴🔴 (Arno, 16/12/2026, 21h36) la 571 (le transport d'un mail de service mis en file après un échec : expéditeur et Message-ID du service)
    // 🔴🔴 (Arno, 17/12/2026) la 572 (la marque « envoi non abouti » d'un brouillon : le serveur n'a pas répondu pendant 10 min, ou la fenêtre a été fermée pendant l'attente)
    // 🔴🔴 (Arno, 17/12/2026) la 573 (une clé par geste pour les mails de service — relance d'invitation, complément propriétaire, décompte : la garde d'idempotence du composeur, étendue)
    // 🔴🔴 (Arno, 17/12/2026) la 574 (le lien du complément propriétaire sans durée de vie : les sept fonctions de la page publique ne lisent plus l'échéance)
    // 🔴🔴 (Arno, 17/12/2026) la 575 (les liens des relances restent ouverts, la première réponse les ferme tous : la règle d'un lien ouvert, une seule réponse par demande)
    // 🔴🔴 (Arno, 17/12/2026) la 576 (« Vu » du créateur, élément par élément et version par version : l'alerte d'un événement modifié par un collaborateur)
    '550_suivis_noms_modeles_uniques.sql', '551_suivis_ecart_min_chaines_recalees.sql', '552_location_taxe_fonciere_montants.sql', '553_location_complement_proprietaire.sql', '554_gestion_tache_relance.sql', '555_gestion_taux_gestion_bien.sql', '556_gestion_nouveautes_collegues.sql', '557_gestion_etape_echange_telephonique.sql', '558_location_complement_mail.sql', '559_location_complement_pieces.sql', '560_location_complement_pieces_ago_decompte.sql', '561_location_complement_envoi_sur.sql', '562_releve_rythme_nuit.sql', '563_location_complement_lien_ferme.sql', '564_location_comptes_honoraires_ligne.sql', '565_location_complement_ago_ecart.sql', M566, '567_location_complement_bien_identifie.sql', '568_location_complement_envoi_decompte.sql', '569_location_mail_vingt_derniere_ago.sql', '570_gestion_envoi_file_attente.sql', '571_gestion_envoi_file_transport.sql', '572_gestion_brouillon_envoi_non_abouti.sql', '573_gestion_geste_idempotent.sql', '574_location_complement_lien_sans_duree.sql', '575_location_complement_liens_relances_ouverts.sql', '576_gestion_etape_vu.sql'];
  const registre = existants.filter((f) => !A_VENIR.includes(f.fichier)).map((f) => ({
    fichier: f.fichier, sha256: analyserMigration(f).sha256, origine: ECARTEES.includes(f.fichier) ? 'ecartee' : 'amorcage',
  }));
  const inscrire = (noms: string[]) => [...registre, ...existants.filter((f) => noms.includes(f.fichier)).map((f) => ({ fichier: f.fichier, sha256: analyserMigration(f).sha256 }))];

  it('362 est dans db/migrations et plus dans db/migrations-en-attente ; 361 y reste', () => {
    expect(existsSync(path.join(process.cwd(), MIGRATIONS, '362_permis_cerfa_ia_reveil.sql'))).toBe(true);
    expect(existsSync(path.join(process.cwd(), ATTENTE, '362_permis_cerfa_ia_reveil.sql'))).toBe(false);
    expect(existsSync(path.join(process.cwd(), ATTENTE, '361_permis_emprise_numero_reveil.sql'))).toBe(true);
    expect(existsSync(path.join(process.cwd(), MIGRATIONS, '361_permis_emprise_numero_reveil.sql'))).toBe(false);
  });

  it('363 à 510, puis 512 à 518, la 520, la 522, la 524, la 526 à la 576 sont les seules nouvelles, sans refus ; 362 appliquée : 216 n’est plus rappelée, 212 et 262 le restent', () => {
    const plan = planifier(existants, registre);
    expect(plan.refus).toEqual([]);
    expect(plan.nouvelles.map((n) => n.fichier)).toEqual(A_VENIR);
    const avert = planifier(existants, inscrire(A_VENIR)).avertissements.join('\n');
    expect(avert).not.toMatch(/216_/);
    expect(avert).toMatch(/212_permis_emprise_numero\.sql : écartée/);
    expect(avert).toMatch(/262_gestion_piece_classement\.sql : écartée/);
  });

  // 🔴 (Arno, 23/11/2026) « la 511 reste réservée à la 361 en attente » : la 512 l'a dépassée. Le plan refuse toute nouvelle migration numérotée SOUS la
  // dernière INSCRITE : la 511 passe si elle part avec la 512 (ou avant), et serait REFUSÉE une fois la 512 inscrite (elle prendrait alors la 513).
  // 🔴 (Arno, 24/11/2026) la 513 (« Restitution faite ») et la 514 (alerte du lundi) sont prises ; 🔴 (25/11/2026) la 515 aussi (mails du module 20 %) :
  // une fois inscrites, la 361 prend la 516.
  it('la 361 : telle quelle REFUSÉE ; en 511, acceptée avec 512 à 522 dans la même mise à jour, REFUSÉE une fois inscrites ; 519 et 521 non utilisés, la 361 prendra la 523', () => {
    const contenu361 = lire(ATTENTE, '361_permis_emprise_numero_reveil.sql');
    const jusqua510 = inscrire(A_VENIR.filter((f) => !['512_gestion_copropriete_arrete_comptes.sql', '513_location_restitution_vingt_pourcent.sql', '514_location_alerte_vingt_pourcent.sql', '515_location_mail_vingt_pourcent.sql', '516_location_montant_vingt_pourcent.sql', '517_location_destinataires_restitution_vingt.sql', '518_location_restitution_vingt_montant_motif.sql', '520_gestion_copropriete_adresse_exclusive.sql', '522_gestion_cle_adresse_abreviations.sql', '524_gestion_syndic_coordonnees_cabinet.sql', '526_location_entretien_periodicite.sql', '527_location_entretien_realisation.sql', '528_location_mail_entretien.sql', '529_location_rappel_entretien_auto.sql', '530_location_alerte_entretien_interne.sql', '531_location_appel_entretien.sql', '532_location_mail_entretien_appel.sql', '533_location_entretien_proprietaire.sql', '534_location_mail_entretien_demande_proprietaire.sql', '535_location_alerte_date_entretien.sql', '536_location_entretien_dernier_declare.sql', '537_location_suivis_justificatif.sql', '538_location_pno_periodicite_taxe_fonciere.sql', '539_suivis_mail_plusieurs_biens.sql', '540_suivis_interrupteur_module.sql', '541_suivis_reglages_relances.sql', '542_suivis_modeles_mail.sql', '543_suivis_relance_par_modele_active.sql', '544_suivis_categories_periodes.sql', '545_suivis_plafond_relances.sql', '546_suivis_chaine_relances.sql', '547_suivis_destinataire_unique.sql', '548_suivis_mode_semi_relances_supprime.sql', '549_suivis_chaine_bibliotheque.sql', '550_suivis_noms_modeles_uniques.sql', '551_suivis_ecart_min_chaines_recalees.sql', '552_location_taxe_fonciere_montants.sql', '553_location_complement_proprietaire.sql', '554_gestion_tache_relance.sql', '555_gestion_taux_gestion_bien.sql', '556_gestion_nouveautes_collegues.sql', '557_gestion_etape_echange_telephonique.sql', '558_location_complement_mail.sql', '559_location_complement_pieces.sql', '560_location_complement_pieces_ago_decompte.sql', '561_location_complement_envoi_sur.sql', '562_releve_rythme_nuit.sql', '563_location_complement_lien_ferme.sql', '564_location_comptes_honoraires_ligne.sql', '565_location_complement_ago_ecart.sql', M566, '567_location_complement_bien_identifie.sql', '568_location_complement_envoi_decompte.sql', '569_location_mail_vingt_derniere_ago.sql', '570_gestion_envoi_file_attente.sql', '571_gestion_envoi_file_transport.sql', '572_gestion_brouillon_envoi_non_abouti.sql', '573_gestion_geste_idempotent.sql', '574_location_complement_lien_sans_duree.sql', '575_location_complement_liens_relances_ouverts.sql', '576_gestion_etape_vu.sql'].includes(f)));
    const telleQuelle = planifier([...existants, { fichier: '361_permis_emprise_numero_reveil.sql', contenu: contenu361 }], jusqua510);
    expect(telleQuelle.refus.join('\n')).toMatch(/361_permis_emprise_numero_reveil\.sql : numérotée sous la dernière migration appliquée \(510\)/);
    const avec512 = planifier([...existants, { fichier: '511_permis_emprise_numero_reveil.sql', contenu: contenu361 }], jusqua510);
    expect(avec512.refus).toEqual([]);
    expect(avec512.nouvelles.map((n) => n.fichier)).toEqual(['511_permis_emprise_numero_reveil.sql', '512_gestion_copropriete_arrete_comptes.sql', '513_location_restitution_vingt_pourcent.sql', '514_location_alerte_vingt_pourcent.sql', '515_location_mail_vingt_pourcent.sql', '516_location_montant_vingt_pourcent.sql', '517_location_destinataires_restitution_vingt.sql', '518_location_restitution_vingt_montant_motif.sql', '520_gestion_copropriete_adresse_exclusive.sql', '522_gestion_cle_adresse_abreviations.sql', '524_gestion_syndic_coordonnees_cabinet.sql', '526_location_entretien_periodicite.sql', '527_location_entretien_realisation.sql', '528_location_mail_entretien.sql', '529_location_rappel_entretien_auto.sql', '530_location_alerte_entretien_interne.sql', '531_location_appel_entretien.sql', '532_location_mail_entretien_appel.sql', '533_location_entretien_proprietaire.sql', '534_location_mail_entretien_demande_proprietaire.sql', '535_location_alerte_date_entretien.sql', '536_location_entretien_dernier_declare.sql', '537_location_suivis_justificatif.sql', '538_location_pno_periodicite_taxe_fonciere.sql', '539_suivis_mail_plusieurs_biens.sql', '540_suivis_interrupteur_module.sql', '541_suivis_reglages_relances.sql', '542_suivis_modeles_mail.sql', '543_suivis_relance_par_modele_active.sql', '544_suivis_categories_periodes.sql', '545_suivis_plafond_relances.sql', '546_suivis_chaine_relances.sql', '547_suivis_destinataire_unique.sql', '548_suivis_mode_semi_relances_supprime.sql', '549_suivis_chaine_bibliotheque.sql', '550_suivis_noms_modeles_uniques.sql', '551_suivis_ecart_min_chaines_recalees.sql', '552_location_taxe_fonciere_montants.sql', '553_location_complement_proprietaire.sql', '554_gestion_tache_relance.sql', '555_gestion_taux_gestion_bien.sql', '556_gestion_nouveautes_collegues.sql', '557_gestion_etape_echange_telephonique.sql', '558_location_complement_mail.sql', '559_location_complement_pieces.sql', '560_location_complement_pieces_ago_decompte.sql', '561_location_complement_envoi_sur.sql', '562_releve_rythme_nuit.sql', '563_location_complement_lien_ferme.sql', '564_location_comptes_honoraires_ligne.sql', '565_location_complement_ago_ecart.sql', M566, '567_location_complement_bien_identifie.sql', '568_location_complement_envoi_decompte.sql', '569_location_mail_vingt_derniere_ago.sql', '570_gestion_envoi_file_attente.sql', '571_gestion_envoi_file_transport.sql', '572_gestion_brouillon_envoi_non_abouti.sql', '573_gestion_geste_idempotent.sql', '574_location_complement_lien_sans_duree.sql', '575_location_complement_liens_relances_ouverts.sql', '576_gestion_etape_vu.sql']);
    const apres512 = planifier([...existants, { fichier: '511_permis_emprise_numero_reveil.sql', contenu: contenu361 }], inscrire(A_VENIR));
    expect(apres512.refus.join('\n')).toMatch(/511_permis_emprise_numero_reveil\.sql : numérotée sous la dernière migration appliquée \(576\)/);
    // 🔴🔴 (décision d'Arno du 26/11/2026) « la 361 en attente prendra le numéro 521 » ; la 519 n'est pas utilisée : aucun fichier 519 ni 521 dans
    // db/migrations, l'en-tête de la 361 le dit ; en 519 elle serait REFUSÉE après la 520 ; en 521 elle passe, seule nouvelle
    expect(existants.some((f) => /^(519|521|523)_/.test(f.fichier))).toBe(false);
    // 🔴🔴 (décision d'Arno du 28/11/2026) « la 361 prendra le numéro 523 (elle ne part pas avec la 522) »
    expect(contenu361).toContain('NUMÉRO À PRENDRE : 523');
    const en519apres520 = planifier([...existants, { fichier: '519_permis_emprise_numero_reveil.sql', contenu: contenu361 }], inscrire(A_VENIR));
    expect(en519apres520.refus.join('\n')).toMatch(/519_permis_emprise_numero_reveil\.sql : numérotée sous la dernière migration appliquée \(576\)/);
    const en521apres522 = planifier([...existants, { fichier: '521_permis_emprise_numero_reveil.sql', contenu: contenu361 }], inscrire(A_VENIR));
    expect(en521apres522.refus.join('\n')).toMatch(/521_permis_emprise_numero_reveil\.sql : numérotée sous la dernière migration appliquée \(576\)/);
    // 🔴🔴 (28/11/2026, 524) la 523 reste réservée à la 361, mais l'outil refuse une migration numérotée sous la dernière INSCRITE : en 523, la 361 passe
    // AVEC la 524 (même mise à jour, ou avant) ; une fois la 524 inscrite, elle est REFUSÉE (elle prendrait alors la 525)
    // 🔴 (01/12/2026, 526) de même avec la 526 : en 523 la 361 passe AVEC la 524 et la 526 ; une fois la 526 inscrite, elle est REFUSÉE
    const sans524 = inscrire(A_VENIR.filter((f) => !['524_gestion_syndic_coordonnees_cabinet.sql', '526_location_entretien_periodicite.sql', '527_location_entretien_realisation.sql', '528_location_mail_entretien.sql', '529_location_rappel_entretien_auto.sql', '530_location_alerte_entretien_interne.sql', '531_location_appel_entretien.sql', '532_location_mail_entretien_appel.sql', '533_location_entretien_proprietaire.sql', '534_location_mail_entretien_demande_proprietaire.sql', '535_location_alerte_date_entretien.sql', '536_location_entretien_dernier_declare.sql', '537_location_suivis_justificatif.sql', '538_location_pno_periodicite_taxe_fonciere.sql', '539_suivis_mail_plusieurs_biens.sql', '540_suivis_interrupteur_module.sql', '541_suivis_reglages_relances.sql', '542_suivis_modeles_mail.sql', '543_suivis_relance_par_modele_active.sql', '544_suivis_categories_periodes.sql', '545_suivis_plafond_relances.sql', '546_suivis_chaine_relances.sql', '547_suivis_destinataire_unique.sql', '548_suivis_mode_semi_relances_supprime.sql', '549_suivis_chaine_bibliotheque.sql', '550_suivis_noms_modeles_uniques.sql', '551_suivis_ecart_min_chaines_recalees.sql', '552_location_taxe_fonciere_montants.sql', '553_location_complement_proprietaire.sql', '554_gestion_tache_relance.sql', '555_gestion_taux_gestion_bien.sql', '556_gestion_nouveautes_collegues.sql', '557_gestion_etape_echange_telephonique.sql', '558_location_complement_mail.sql', '559_location_complement_pieces.sql', '560_location_complement_pieces_ago_decompte.sql', '561_location_complement_envoi_sur.sql', '562_releve_rythme_nuit.sql', '563_location_complement_lien_ferme.sql', '564_location_comptes_honoraires_ligne.sql', '565_location_complement_ago_ecart.sql', M566, '567_location_complement_bien_identifie.sql', '568_location_complement_envoi_decompte.sql', '569_location_mail_vingt_derniere_ago.sql', '570_gestion_envoi_file_attente.sql', '571_gestion_envoi_file_transport.sql', '572_gestion_brouillon_envoi_non_abouti.sql', '573_gestion_geste_idempotent.sql', '574_location_complement_lien_sans_duree.sql', '575_location_complement_liens_relances_ouverts.sql', '576_gestion_etape_vu.sql'].includes(f)));
    const en523avec524 = planifier([...existants, { fichier: '523_permis_emprise_numero_reveil.sql', contenu: contenu361 }], sans524);
    expect(en523avec524.refus).toEqual([]);
    expect(en523avec524.nouvelles.map((n) => n.fichier)).toEqual(['523_permis_emprise_numero_reveil.sql', '524_gestion_syndic_coordonnees_cabinet.sql', '526_location_entretien_periodicite.sql', '527_location_entretien_realisation.sql', '528_location_mail_entretien.sql', '529_location_rappel_entretien_auto.sql', '530_location_alerte_entretien_interne.sql', '531_location_appel_entretien.sql', '532_location_mail_entretien_appel.sql', '533_location_entretien_proprietaire.sql', '534_location_mail_entretien_demande_proprietaire.sql', '535_location_alerte_date_entretien.sql', '536_location_entretien_dernier_declare.sql', '537_location_suivis_justificatif.sql', '538_location_pno_periodicite_taxe_fonciere.sql', '539_suivis_mail_plusieurs_biens.sql', '540_suivis_interrupteur_module.sql', '541_suivis_reglages_relances.sql', '542_suivis_modeles_mail.sql', '543_suivis_relance_par_modele_active.sql', '544_suivis_categories_periodes.sql', '545_suivis_plafond_relances.sql', '546_suivis_chaine_relances.sql', '547_suivis_destinataire_unique.sql', '548_suivis_mode_semi_relances_supprime.sql', '549_suivis_chaine_bibliotheque.sql', '550_suivis_noms_modeles_uniques.sql', '551_suivis_ecart_min_chaines_recalees.sql', '552_location_taxe_fonciere_montants.sql', '553_location_complement_proprietaire.sql', '554_gestion_tache_relance.sql', '555_gestion_taux_gestion_bien.sql', '556_gestion_nouveautes_collegues.sql', '557_gestion_etape_echange_telephonique.sql', '558_location_complement_mail.sql', '559_location_complement_pieces.sql', '560_location_complement_pieces_ago_decompte.sql', '561_location_complement_envoi_sur.sql', '562_releve_rythme_nuit.sql', '563_location_complement_lien_ferme.sql', '564_location_comptes_honoraires_ligne.sql', '565_location_complement_ago_ecart.sql', M566, '567_location_complement_bien_identifie.sql', '568_location_complement_envoi_decompte.sql', '569_location_mail_vingt_derniere_ago.sql', '570_gestion_envoi_file_attente.sql', '571_gestion_envoi_file_transport.sql', '572_gestion_brouillon_envoi_non_abouti.sql', '573_gestion_geste_idempotent.sql', '574_location_complement_lien_sans_duree.sql', '575_location_complement_liens_relances_ouverts.sql', '576_gestion_etape_vu.sql']);
    const en523apres524 = planifier([...existants, { fichier: '523_permis_emprise_numero_reveil.sql', contenu: contenu361 }], inscrire(A_VENIR));
    expect(en523apres524.refus.join('\n')).toMatch(/523_permis_emprise_numero_reveil\.sql : numérotée sous la dernière migration appliquée \(576\)/);
  });
});

describe('364 (adresse de résidence sur le compte) : additive, enveloppée, sans toucher aux données', () => {
  const contenu = lire(MIGRATIONS, '364_internaute_residence.sql');
  const a = analyserMigration({ fichier: '364_internaute_residence.sql', contenu });
  it('passe le garde, enveloppée, réversible, 3 colonnes ajoutées sur internaute et rien d’autre', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.tablesCreees).toEqual([]);
    expect(a.colonnesAjoutees).toEqual([
      { table: 'internaute', colonne: 'adresse_residence' },
      { table: 'internaute', colonne: 'adresse_residence_maj_a' },
      { table: 'internaute', colonne: 'adresse_residence_source' },
    ]);
  });
  it('aucune écriture de données (ni UPDATE, ni INSERT, ni DELETE, ni DEFAULT posé sur les lignes existantes)', () => {
    const sql = coeur(contenu).join('\n');
    expect(sql).not.toMatch(/\b(UPDATE|INSERT|DELETE|TRUNCATE|DEFAULT)\b/i);
  });
  it('les sources acceptées sont celles que le code écrit', () => {
    const code = readFileSync(path.join(process.cwd(), 'app/lib/internaute/residenceCompte.ts'), 'utf8');
    for (const s of ['tunnel_bien_analyse', 'tunnel_adresse_saisie', 'espace_client']) {
      expect(contenu).toContain(`'${s}'`);
      expect(code).toContain(`'${s}'`);
    }
  });
});

describe('365 (invités des tâches) : enveloppée, sans refus, une table neuve et deux colonnes, reprise sans perte', () => {
  const contenu = lire(MIGRATIONS, '365_gestion_tache_invite.sql');
  const a = analyserMigration({ fichier: '365_gestion_tache_invite.sql', contenu });
  it('passe le garde, enveloppée, réversible', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.tablesCreees).toEqual(['gestion_tache_invite']);
    expect(a.colonnesAjoutees).toEqual([
      { table: 'gestion_tache_demande', colonne: 'invite_id' },
      { table: 'gestion_tache_demande', colonne: 'raison' },
    ]);
  });
  it('aucune suppression de ligne ; la table des invités refuse la suppression (déclencheurs de la 346)', () => {
    const sql = coeur(contenu).join('\n');
    expect(sql).not.toMatch(/\b(DELETE|TRUNCATE)\b(?! ON)/i);
    expect(sql).toContain('CREATE TRIGGER gestion_tache_invite_no_delete BEFORE DELETE ON gestion_tache_invite');
    expect(sql).not.toMatch(/UPDATE gestion_tache SET/i);
  });
  it('les raisons acceptées sont celles que le code écrit', () => {
    const code = readFileSync(path.join(process.cwd(), 'app/lib/gestion/acceptationRepo.ts'), 'utf8');
    for (const r of ['creation', 'ajout', 'relance', 'renvoi', 'destinataire_change']) {
      expect(contenu).toContain(`'${r}'`);
      expect(code).toContain(`'${r}'`);
    }
  });
});

describe('366 (tâches ↔ événements) : enveloppée, une table neuve, aucune donnée touchée', () => {
  const contenu = lire(MIGRATIONS, '366_gestion_tache_evenement.sql');
  const a = analyserMigration({ fichier: '366_gestion_tache_evenement.sql', contenu });
  it('passe le garde, enveloppée, réversible, une seule table créée, aucune colonne ajoutée ailleurs', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.tablesCreees).toEqual(['gestion_tache_evenement']);
    expect(a.colonnesAjoutees).toEqual([]);
  });
  it('aucune écriture de données ; la suppression est refusée par les déclencheurs de la 346', () => {
    const sql = coeur(contenu).join('\n');
    expect(sql).not.toMatch(/\b(UPDATE|INSERT|DELETE FROM|TRUNCATE gestion)\b/i);
    expect(sql).toContain('CREATE TRIGGER gestion_tache_evenement_no_delete BEFORE DELETE ON gestion_tache_evenement');
  });
});

describe('367 (reprise de « Événement du bien lié ») : enveloppée, un seul INSERT idempotent, la donnée d’origine intacte', () => {
  const contenu = lire(MIGRATIONS, '367_gestion_tache_evenement_reprise.sql');
  const a = analyserMigration({ fichier: '367_gestion_tache_evenement_reprise.sql', contenu });
  it('passe le garde, enveloppée, réversible, ni table ni colonne', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.tablesCreees).toEqual([]);
    expect(a.colonnesAjoutees).toEqual([]);
  });
  it('n’écrit QUE dans gestion_tache_evenement, sans doublon ; gestion_tache n’est ni modifiée ni vidée', () => {
    const sql = coeur(contenu);
    expect(sql).toHaveLength(1);
    expect(sql[0]).toMatch(/^INSERT INTO gestion_tache_evenement /);
    expect(sql[0]).toContain('NOT EXISTS');
    expect(sql.join('\n')).not.toMatch(/\b(UPDATE|DELETE|TRUNCATE|ALTER|DROP)\b/i);
  });
});

describe('368 (tâche sans bien) : enveloppée, lot_id facultatif, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '368_gestion_tache_sans_bien.sql');
  const a = analyserMigration({ fichier: '368_gestion_tache_sans_bien.sql', contenu });
  it('passe le garde, enveloppée, réversible, ni table ni colonne nouvelle', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.tablesCreees).toEqual([]);
    expect(a.colonnesAjoutees).toEqual([]);
  });
  it('une seule instruction : DROP NOT NULL sur gestion_tache.lot_id ; aucune donnée écrite, la clé étrangère reste', () => {
    const sql = coeur(contenu);
    expect(sql).toEqual(['ALTER TABLE gestion_tache ALTER COLUMN lot_id DROP NOT NULL']);
    expect(contenu).not.toMatch(/\b(UPDATE|INSERT|DELETE|TRUNCATE|DROP CONSTRAINT|DROP TABLE)\b/i);
  });
});

describe('369 (lot L0, rapprochement des fiches de l’application) : enveloppée, colonnes facultatives, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '369_gestion_annuaire_rapprochement.sql');
  const a = analyserMigration({ fichier: '369_gestion_annuaire_rapprochement.sql', contenu });
  it('passe le garde, enveloppée, réversible ; cle_import et rapproche_le sur propriétaires, locataires, occupations', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.tablesCreees).toEqual([]);
    expect(a.colonnesAjoutees).toEqual(['proprietaire', 'locataire', 'occupation'].flatMap((s) => [
      { table: `gestion_annuaire_${s}`, colonne: 'cle_import' }, { table: `gestion_annuaire_${s}`, colonne: 'rapproche_le' }]));
  });
  it('aucune donnée écrite ni supprimée', () => {
    expect(contenu).not.toMatch(/\b(INSERT|DELETE|TRUNCATE|DROP)\b/i);
    expect(contenu).not.toMatch(/^\s*UPDATE\b/im);
  });
});

describe('370 (lot L1, loyer de départ, taux et honoraires de gestion) : enveloppée, ajout seul, aucune ligne existante touchée', () => {
  const contenu = lire(MIGRATIONS, '370_gestion_honoraires_gestion.sql');
  const a = analyserMigration({ fichier: '370_gestion_honoraires_gestion.sql', contenu });
  it('passe le garde, enveloppée, réversible ; trois tables neuves et deux colonnes facultatives sur les lots', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.tablesCreees).toEqual(['gestion_location_conditions', 'gestion_honoraires_reglage', 'gestion_reglage_date']);
    expect(a.colonnesAjoutees).toEqual([
      { table: 'gestion_annuaire_lot', colonne: 'taux_honos_wippimmo' },
      { table: 'gestion_annuaire_lot', colonne: 'base_honos_wippimmo' }]);
  });
  it('aucune ligne existante modifiée ni supprimée : les seuls INSERT visent ses propres tables neuves', () => {
    expect(contenu).not.toMatch(/^\s*(UPDATE|DELETE|TRUNCATE)\b/im);
    expect(contenu).not.toMatch(/\bDROP\s+(TABLE|COLUMN|CONSTRAINT|INDEX)\b/i);
    const cibles = [...contenu.matchAll(/INSERT INTO\s+(\w+)/g)].map((m) => m[1]);
    expect(new Set(cibles)).toEqual(new Set(['gestion_honoraires_reglage', 'gestion_reglage_date']));
  });
});

describe('371 (droit de la tuile Location) : enveloppée, une colonne facultative, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '371_location_droit.sql');
  const a = analyserMigration({ fichier: '371_location_droit.sql', contenu });
  it('passe le garde, enveloppée, réversible ; perm_location sur admin_utilisateur et rien d’autre', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.tablesCreees).toEqual([]);
    expect(a.colonnesAjoutees).toEqual([{ table: 'admin_utilisateur', colonne: 'perm_location' }]);
  });
  it('aucune donnée écrite ni supprimée', () => {
    expect(contenu).not.toMatch(/\b(INSERT|DELETE|TRUNCATE|DROP)\b/i);
    expect(contenu).not.toMatch(/^\s*UPDATE\b/im);
  });
});

describe('372 (tuile Location : bien, annexes, N° de mandat) : enveloppée, ajout seul, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '372_location_biens_annexes.sql');
  const a = analyserMigration({ fichier: '372_location_biens_annexes.sql', contenu });
  it('passe le garde, enveloppée, réversible ; une table neuve et des colonnes facultatives', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.tablesCreees).toEqual(['gestion_lot_annexe']);
    expect(a.colonnesAjoutees).toEqual([
      { table: 'gestion_annuaire_proprietaire', colonne: 'numero_mandat_gestion' },
      ...['categorie', 'etage', 'porte', 'num_lot_copro', 'surface_carrez_m2', 'surface_exterieure_m2']
        .map((colonne) => ({ table: 'gestion_annuaire_lot', colonne }))]);
  });
  it('aucune donnée écrite ni supprimée ; le lien annexe → logement est protégé en base', () => {
    expect(contenu).not.toMatch(/\b(INSERT INTO|DELETE FROM|TRUNCATE TABLE|DROP TABLE|DROP COLUMN)\b/i);
    expect(contenu).not.toMatch(/^\s*UPDATE\b/im);
    expect(contenu).toContain('BEFORE UPDATE OR DELETE ON gestion_lot_annexe');
  });
});

describe('373 (tuile Location : sortie du portefeuille) : enveloppée, colonnes facultatives, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '373_location_sortie_portefeuille.sql');
  const a = analyserMigration({ fichier: '373_location_sortie_portefeuille.sql', contenu });
  it('passe le garde, enveloppée, réversible ; sorti_portefeuille_le / _par sur propriétaires, locataires, biens', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.tablesCreees).toEqual([]);
    expect(a.colonnesAjoutees).toEqual(['proprietaire', 'locataire', 'lot'].flatMap((t) => [
      { table: `gestion_annuaire_${t}`, colonne: 'sorti_portefeuille_le' }, { table: `gestion_annuaire_${t}`, colonne: 'sorti_portefeuille_par' }]));
  });
  it('aucune donnée écrite ni supprimée', () => {
    expect(contenu).not.toMatch(/\b(INSERT INTO|DELETE|TRUNCATE|DROP)\b/i);
    expect(contenu).not.toMatch(/^\s*UPDATE\b/im);
  });
});
describe('374 (tuile Location : formulaire complet du bien) : enveloppée, colonnes facultatives, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '374_location_bien_complet.sql');
  const a = analyserMigration({ fichier: '374_location_bien_complet.sql', contenu });
  it('passe le garde, enveloppée, réversible ; colonnes du bien sur gestion_annuaire_lot seulement', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.tablesCreees).toEqual([]);
    expect(a.colonnesAjoutees.map((c) => c.colonne)).toEqual(['batiment', 'escalier', 'type_logement', 'nombre_pieces', 'meuble',
      'surface_habitable_m2', 'syndic_id', 'epoque_construction', 'chauffage', 'dpe_classe', 'dpe_date', 'commentaire']);
    expect(new Set(a.colonnesAjoutees.map((c) => c.table))).toEqual(new Set(['gestion_annuaire_lot']));
  });
  it('aucune donnée écrite ni supprimée', () => {
    expect(contenu).not.toMatch(/\b(INSERT INTO|DELETE|TRUNCATE|DROP)\b/i);
    expect(contenu).not.toMatch(/^\s*UPDATE\b/im);
  });
});
describe('375 (tuile Location : propriétaire en gestion ?) : enveloppée, une colonne facultative, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '375_location_proprietaire_en_gestion.sql');
  const a = analyserMigration({ fichier: '375_location_proprietaire_en_gestion.sql', contenu });
  it('passe le garde, enveloppée, réversible ; en_gestion sur gestion_annuaire_proprietaire', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([{ table: 'gestion_annuaire_proprietaire', colonne: 'en_gestion' }]);
  });
  it('aucune donnée écrite ni supprimée', () => {
    expect(contenu).not.toMatch(/\b(INSERT INTO|DELETE|TRUNCATE|DROP)\b/i);
    expect(contenu).not.toMatch(/^\s*UPDATE\b/im);
  });
});
describe('376 (tuile Location : famille de bien, parking, accès, annexe à autre adresse) : enveloppée, colonnes facultatives', () => {
  const contenu = lire(MIGRATIONS, '376_location_bien_famille.sql');
  const a = analyserMigration({ fichier: '376_location_bien_famille.sql', contenu });
  it('passe le garde, enveloppée, réversible ; colonnes sur gestion_annuaire_lot seulement', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees.map((c) => c.colonne)).toEqual(['type_local', 'parking_situation', 'parking_type', 'surface_m2',
      'ascenseur', 'digicode', 'digicode_code', 'precision_acces', 'adresse_autre']);
    expect(new Set(a.colonnesAjoutees.map((c) => c.table))).toEqual(new Set(['gestion_annuaire_lot']));
  });
  it('aucune donnée écrite ni supprimée', () => {
    expect(contenu).not.toMatch(/\b(INSERT INTO|DELETE|TRUNCATE|DROP)\b/i);
    expect(contenu).not.toMatch(/^\s*UPDATE\b/im);
  });
});

describe('377 (tuile Location : date de la dernière AG, par immeuble) : enveloppée, une table neuve et rien d’autre', () => {
  const contenu = lire(MIGRATIONS, '377_location_immeuble_ag.sql');
  const a = analyserMigration({ fichier: '377_location_immeuble_ag.sql', contenu });
  it('passe le garde, enveloppée, réversible ; crée gestion_immeuble_ag seulement', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.tablesCreees).toEqual(['gestion_immeuble_ag']);
    expect(a.colonnesAjoutees).toEqual([]);
  });
  it('aucune donnée écrite ni supprimée', () => {
    expect(contenu).not.toMatch(/\b(INSERT INTO|DELETE|TRUNCATE|DROP)\b/i);
    expect(contenu).not.toMatch(/^\s*UPDATE\b/im);
  });
});

describe('378 (tuile Location : nom d’annexe « Autre », assurance PNO) : enveloppée, colonnes facultatives', () => {
  const contenu = lire(MIGRATIONS, '378_location_annexe_nom_pno.sql');
  const a = analyserMigration({ fichier: '378_location_annexe_nom_pno.sql', contenu });
  it('passe le garde, enveloppée, réversible ; 3 colonnes sur gestion_annuaire_lot seulement', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees.map((c) => c.colonne)).toEqual(['nom_annexe', 'assurance_pno', 'pno_date_anniversaire']);
    expect(new Set(a.colonnesAjoutees.map((c) => c.table))).toEqual(new Set(['gestion_annuaire_lot']));
  });
  it('aucune donnée écrite ni supprimée', () => {
    expect(contenu).not.toMatch(/\b(INSERT INTO|DELETE|TRUNCATE|DROP)\b/i);
    expect(contenu).not.toMatch(/^\s*UPDATE\b/im);
  });
});

describe('379 (tuile Location : entretien, annexe annotée / détachée, mandat de transaction) : enveloppée, ajout seul', () => {
  const contenu = lire(MIGRATIONS, '379_location_entretien_annexe_mandat.sql');
  const a = analyserMigration({ fichier: '379_location_entretien_annexe_mandat.sql', contenu });
  it('passe le garde, enveloppée, réversible ; colonnes facultatives et une table neuve', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([
      { table: 'gestion_annuaire_lot', colonne: 'annotation' }, { table: 'gestion_annuaire_lot', colonne: 'entretien_a_prevoir' },
      { table: 'gestion_annuaire_lot', colonne: 'annexe_detachee_le' }, { table: 'gestion_annuaire_lot', colonne: 'annexe_detachee_par_libelle' },
      { table: 'gestion_annuaire_proprietaire', colonne: 'numero_mandat_transaction' },
    ]);
    expect(a.tablesCreees).toEqual(['gestion_lot_entretien']);
  });
  it('aucune donnée écrite ni supprimée ; le lien parent des annexes n’est pas touché', () => {
    expect(contenu).not.toMatch(/\b(INSERT INTO|DELETE|TRUNCATE|DROP)\b/i);
    expect(contenu).not.toMatch(/^\s*UPDATE\b/im);
    expect(contenu).not.toMatch(/ALTER TABLE gestion_lot_annexe/i);
  });
});

describe('382 (tuile Location : « Non soumis » au DPE) : enveloppée, une colonne facultative, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '382_location_dpe_non_soumis.sql');
  const a = analyserMigration({ fichier: '382_location_dpe_non_soumis.sql', contenu });
  it('passe le garde, enveloppée, réversible ; une colonne sur gestion_annuaire_lot, aucune table', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([{ table: 'gestion_annuaire_lot', colonne: 'dpe_non_soumis' }]);
    expect(a.tablesCreees).toEqual([]);
  });
  it('aucune donnée écrite ni supprimée ; la contrainte de la classe DPE (A–G) n’est pas touchée', () => {
    expect(contenu).not.toMatch(/\b(INSERT INTO|DELETE|TRUNCATE|DROP|DEFAULT)\b/i);
    expect(contenu).not.toMatch(/^\s*UPDATE\b/im);
    expect(contenu).not.toMatch(/dpe_classe_chk/);
  });
});

describe('383 (tuiles Location / Gestion : préavis du locataire, zone tendue) : enveloppée, deux tables neuves, aucune ligne existante touchée', () => {
  const contenu = lire(MIGRATIONS, '383_location_preavis.sql');
  const a = analyserMigration({ fichier: '383_location_preavis.sql', contenu });
  it('passe le garde, enveloppée, réversible ; deux tables neuves, aucune colonne ajoutée ailleurs', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([]);
    expect(a.tablesCreees).toEqual(['gestion_zone_tendue', 'gestion_location_preavis']);
  });
  it('les seuls INSERT amorcent SA table de zones tendues ; aucune ligne existante modifiée ni supprimée ; préavis verrouillé en base', () => {
    expect([...contenu.matchAll(/INSERT INTO (\w+)/g)].map((m) => m[1])).toEqual(['gestion_zone_tendue']);
    expect(contenu).not.toMatch(/^\s*(UPDATE|DELETE)\b/im);
    expect(contenu).not.toMatch(/\bTRUNCATE\s+\w+\s*;/i);
    expect(contenu).toMatch(/BEFORE UPDATE OR DELETE ON gestion_location_preavis/);
    expect(contenu).toMatch(/BEFORE TRUNCATE ON gestion_location_preavis/);
    // La migration ne s'appuie pas sur une fonction née en 372 : elle s'applique aussi sur une base sans les migrations Location.
    expect(contenu).not.toMatch(/EXECUTE FUNCTION gestion_ajout_seul_refuser/);
  });
});

describe('384 (accueil Location : date de l’état des lieux de sortie prévu) : enveloppée, une colonne facultative, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '384_location_etat_des_lieux.sql');
  const a = analyserMigration({ fichier: '384_location_etat_des_lieux.sql', contenu });
  it('passe le garde, enveloppée, réversible ; une colonne sur gestion_annuaire_occupation, aucune table', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([{ table: 'gestion_annuaire_occupation', colonne: 'etat_des_lieux_prevu_le' }]);
    expect(a.tablesCreees).toEqual([]);
  });
  it('aucune donnée écrite ni supprimée ; la date de sortie n’est pas touchée', () => {
    expect(contenu).not.toMatch(/\b(INSERT INTO|DELETE|TRUNCATE|DROP|DEFAULT)\b/i);
    expect(contenu).not.toMatch(/^\s*UPDATE\b/im);
    expect(contenu).not.toMatch(/\bsortie\s*=/);
  });
});

describe('385 (accueil Location : EDLS planifié, lien vers la tâche) : enveloppée, une table neuve, aucune ligne existante touchée', () => {
  const contenu = lire(MIGRATIONS, '385_location_edls.sql');
  const a = analyserMigration({ fichier: '385_location_edls.sql', contenu });
  it('passe le garde, enveloppée, réversible ; une table neuve, aucune colonne ajoutée ailleurs, aucune table de tâches en double', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([]);
    expect(a.tablesCreees).toEqual(['gestion_location_edls']);
    expect(contenu).toMatch(/REFERENCES gestion_tache\(id\)/);
  });
  it('aucune donnée écrite ni supprimée ; le lien est verrouillé en base (ni DELETE, ni TRUNCATE, clôture seule)', () => {
    expect(contenu).not.toMatch(/INSERT INTO/);
    expect(contenu).not.toMatch(/^\s*(UPDATE|DELETE)\b/im);
    expect(contenu).toMatch(/BEFORE UPDATE OR DELETE ON gestion_location_edls/);
    expect(contenu).toMatch(/BEFORE TRUNCATE ON gestion_location_edls/);
  });
});

describe('386 (Location : fiche bien = lots loués ensemble) : enveloppée, une table neuve, le lien annexe → logement intact', () => {
  const contenu = lire(MIGRATIONS, '386_location_regroupement.sql');
  const a = analyserMigration({ fichier: '386_location_regroupement.sql', contenu });
  it('passe le garde, enveloppée, réversible ; une table neuve, aucune colonne ajoutée ailleurs', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([]);
    expect(a.tablesCreees).toEqual(['gestion_bien_regroupement']);
  });
  it('aucune donnée écrite ni supprimée ; gestion_lot_annexe jamais touchée ; verrou en base (clôture seule)', () => {
    expect(contenu).not.toMatch(/INSERT INTO/);
    expect(contenu).not.toMatch(/^\s*(UPDATE|DELETE)\b/im);
    expect(contenu).not.toMatch(/ALTER TABLE gestion_lot_annexe|ON gestion_lot_annexe/);
    expect(contenu).toMatch(/BEFORE UPDATE OR DELETE ON gestion_bien_regroupement/);
    expect(contenu).toMatch(/BEFORE TRUNCATE ON gestion_bien_regroupement/);
  });
});

describe('387 (Gestion : rapprochement des dossiers clients) : enveloppée, deux tables neuves en ajout seul, rien d’autre', () => {
  const contenu = lire(MIGRATIONS, '387_gestion_rapprochement_dossiers.sql');
  const a = analyserMigration({ fichier: '387_gestion_rapprochement_dossiers.sql', contenu });
  it('passe le garde, enveloppée, réversible ; deux tables neuves, aucune colonne ajoutée ailleurs', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([]);
    expect([...a.tablesCreees].sort()).toEqual(['gestion_rapprochement_decision', 'gestion_rapprochement_proposition']);
  });
  it('aucune donnée écrite ; aucune autre table touchée ; verrou en base (ajout seul) sur les deux tables', () => {
    expect(contenu).not.toMatch(/INSERT INTO/);
    expect(contenu).not.toMatch(/^\s*(UPDATE|DELETE)\b/im);
    expect(contenu).not.toMatch(/ALTER TABLE/);
    for (const t of ['gestion_rapprochement_proposition', 'gestion_rapprochement_decision']) {
      expect(contenu).toMatch(new RegExp(`BEFORE UPDATE OR DELETE ON ${t}\\b`));
      expect(contenu).toMatch(new RegExp(`BEFORE TRUNCATE ON ${t}\\b`));
    }
  });
});

describe('388 (Gestion : dossier attitré d’un bien, rapprochement des biens) : une colonne nullable, deux tables neuves en ajout seul', () => {
  const contenu = lire(MIGRATIONS, '388_gestion_dossier_attitre_bien.sql');
  const a = analyserMigration({ fichier: '388_gestion_dossier_attitre_bien.sql', contenu });
  it('passe le garde, enveloppée, réversible ; la seule colonne ajoutée est gestion_annuaire_lot.drive_dossier_id', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([{ table: 'gestion_annuaire_lot', colonne: 'drive_dossier_id' }]);
    expect([...a.tablesCreees].sort()).toEqual(['gestion_rapprochement_bien_decision', 'gestion_rapprochement_bien_proposition']);
  });
  it('aucune donnée écrite (le repointage est l’étape F) ; verrou en base sur les deux tables neuves', () => {
    expect(contenu).not.toMatch(/INSERT INTO/);
    expect(contenu).not.toMatch(/^\s*(UPDATE|DELETE)\b/im);
    expect(contenu).toMatch(/ADD COLUMN IF NOT EXISTS drive_dossier_id text;/);
    expect(contenu).not.toMatch(/drive_dossier_id text NOT NULL|SET DEFAULT/);
    for (const t of ['gestion_rapprochement_bien_proposition', 'gestion_rapprochement_bien_decision']) {
      expect(contenu).toMatch(new RegExp(`BEFORE UPDATE OR DELETE ON ${t}\\b`));
      expect(contenu).toMatch(new RegExp(`BEFORE TRUNCATE ON ${t}\\b`));
    }
  });
});

describe('389 (Gestion : identifiants de l’arborescence Drive validée) : une table neuve, verrou en base, aucune donnée', () => {
  const contenu = lire(MIGRATIONS, '389_gestion_drive_noeud.sql');
  const a = analyserMigration({ fichier: '389_gestion_drive_noeud.sql', contenu });
  it('passe le garde, enveloppée, réversible ; une seule table créée, aucune colonne ajoutée ailleurs', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([]);
    expect([...a.tablesCreees]).toEqual(['gestion_drive_noeud']);
  });
  it('aucune donnée écrite (l’enregistrement est l’étape K) ; ni DELETE ni TRUNCATE ; clé et identifiant Drive uniques', () => {
    expect(contenu).not.toMatch(/INSERT INTO/);
    expect(contenu).not.toMatch(/^\s*(UPDATE|DELETE)\b/im);
    expect(contenu).toMatch(/BEFORE UPDATE OR DELETE ON gestion_drive_noeud\b/);
    expect(contenu).toMatch(/BEFORE TRUNCATE ON gestion_drive_noeud\b/);
    expect(contenu).toMatch(/cle text NOT NULL CONSTRAINT gestion_drive_noeud_cle_uq UNIQUE/);
    expect(contenu).toMatch(/drive_id text NOT NULL CONSTRAINT gestion_drive_noeud_drive_id_uq UNIQUE/);
  });
});

describe('390 (Location : « Bien en gestion ? » propre à chaque bien) : une colonne sur le lot, « en gestion » par défaut', () => {
  const contenu = lire(MIGRATIONS, '390_location_bien_en_gestion.sql');
  const a = analyserMigration({ fichier: '390_location_bien_en_gestion.sql', contenu });
  it('passe le garde, enveloppée, réversible ; la seule colonne ajoutée est gestion_annuaire_lot.en_gestion', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([{ table: 'gestion_annuaire_lot', colonne: 'en_gestion' }]);
    expect(a.tablesCreees).toEqual([]);
  });
  it('les biens existants restent « en gestion » (valeur par défaut true, jamais nulle) ; aucune donnée réécrite', () => {
    expect(contenu).toMatch(/ADD COLUMN IF NOT EXISTS en_gestion boolean NOT NULL DEFAULT true;/);
    expect(contenu).not.toMatch(/INSERT INTO/);
    expect(contenu).not.toMatch(/^\s*(UPDATE|DELETE)\b/im);
  });
});

describe('391 (Location : conditions d’entrée d’un bail) : une table neuve en ajout seul, aucune donnée', () => {
  const contenu = lire(MIGRATIONS, '391_location_conditions_entree.sql');
  const a = analyserMigration({ fichier: '391_location_conditions_entree.sql', contenu });
  it('passe le garde, enveloppée, réversible ; une seule table créée, aucune colonne ajoutée ailleurs', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([]);
    expect([...a.tablesCreees]).toEqual(['gestion_location_conditions_entree']);
  });
  it('aucune donnée écrite ; ni UPDATE, ni DELETE, ni TRUNCATE (verrou en base) ; montants en centimes entiers', () => {
    expect(contenu).not.toMatch(/INSERT INTO/);
    expect(contenu).not.toMatch(/^\s*(UPDATE|DELETE)\b/im);
    expect(contenu).toMatch(/BEFORE UPDATE OR DELETE ON gestion_location_conditions_entree\b/);
    expect(contenu).toMatch(/BEFORE TRUNCATE ON gestion_location_conditions_entree\b/);
    for (const c of ['prorata_loyer_centimes', 'prorata_charges_centimes', 'depot_garantie_centimes', 'honoraires_agence_centimes']) {
      expect(contenu).toMatch(new RegExp(`${c}\\s+bigint`));
    }
  });
});

describe('392 (Location : jours 1/5/10/15, honoraires propriétaire, barèmes datés, zone très tendue) : ajout seul', () => {
  const contenu = lire(MIGRATIONS, '392_location_honoraires_proprietaire.sql');
  const a = analyserMigration({ fichier: '392_location_honoraires_proprietaire.sql', contenu });
  it('passe le garde, enveloppée, réversible ; une table neuve (barèmes), des colonnes facultatives', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect([...a.tablesCreees]).toEqual(['gestion_bareme_honoraires_location']);
  });
  it('les jours deviennent 1, 5, 10, 15 (ajout de valeurs) ; barèmes en ajout seul, amorce du 01/01/2026 aux tarifs officiels', () => {
    expect(contenu).toMatch(/CHECK \(prelevement_jour IN \(1, 5, 10, 15\)\)/);
    expect(contenu).toMatch(/BEFORE UPDATE OR DELETE ON gestion_bareme_honoraires_location\b/);
    expect(contenu).toMatch(/BEFORE TRUNCATE ON gestion_bareme_honoraires_location\b/);
    expect(contenu).toMatch(/SELECT DATE '2026-01-01', 12\.10, 10\.09, 8\.07, 3\.03,/);
    expect(contenu).not.toMatch(/^\s*DELETE\b/im);
  });
  it('« très tendue » : une colonne sur la table des zones, amorcée sur 75/92/93/94 « à vérifier », sautée sans la table 383', () => {
    expect(contenu).toMatch(/ALTER TABLE IF EXISTS gestion_zone_tendue ADD COLUMN IF NOT EXISTS tres_tendue boolean NOT NULL DEFAULT false;/);
    expect(contenu).toMatch(/IF to_regclass\('gestion_zone_tendue'\) IS NOT NULL THEN/);
    expect(contenu).toMatch(/code IN \('75', '92', '93', '94'\)/);
    expect(contenu).toMatch(/à vérifier/);
  });
});

describe('393 (Location / Gestion : le bail, les garants et contacts rattachés, le verrou) : une seule migration, non appliquée', () => {
  const contenu = lire(MIGRATIONS, '393_location_bail_rattachements.sql');
  const a = analyserMigration({ fichier: '393_location_bail_rattachements.sql', contenu });
  it('passe le garde, enveloppée ; deux tables neuves (le bail, les garants)', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees].sort()).toEqual(['gestion_bail', 'gestion_bail_garant']);
  });
  it('aucune ligne supprimée ; pas de table temporaire (marche aussi lancée telle quelle, psql -f) ; anciennes colonnes gardées, dites obsolètes', () => {
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE)\b/im);
    expect(contenu).not.toMatch(/TEMP(ORARY)? TABLE/i);
    expect(contenu).not.toMatch(/DROP COLUMN/i);
    expect(contenu).toMatch(/COMMENT ON COLUMN gestion_location_conditions\.occupation_id IS '[^']*OBSOLÈTE/i);
    expect(contenu).toMatch(/COMMENT ON COLUMN gestion_contact_carte\.lot_cle IS '[^']*OBSOLÈTE/i);
  });
  it('🔴 le verrou : ni DELETE (par instruction) ni TRUNCATE, sur les treize tables, sans exemption de base jetable ; CASCADE → RESTRICT', () => {
    for (const t of ['gestion_annuaire_proprietaire', 'gestion_annuaire_lot', 'gestion_annuaire_lot_proprietaire', 'gestion_bail', 'gestion_annuaire_occupation',
      'gestion_annuaire_locataire', 'gestion_annuaire_contact', 'gestion_contact_carte', 'gestion_bail_garant', 'gestion_location_conditions_entree',
      'gestion_location_conditions', 'gestion_lot_entretien', 'gestion_lot_annexe']) expect(contenu).toContain(`'${t}'`);
    expect(contenu).toMatch(/BEFORE DELETE ON %I FOR EACH STATEMENT/);
    expect(contenu).toMatch(/BEFORE TRUNCATE ON %I FOR EACH STATEMENT/);
    expect(contenu).not.toMatch(/gestion_jetable|svav_test/);
    expect(contenu).toMatch(/REFERENCES gestion_annuaire_locataire\(id\) ON DELETE RESTRICT/);
  });
});

describe('394 (Location : la branche « BAIL » du Drive rattachée au bail) : une seule migration, non appliquée', () => {
  const contenu = lire(MIGRATIONS, '394_location_bail_drive.sql');
  const a = analyserMigration({ fichier: '394_location_bail_drive.sql', contenu });
  it('passe le garde, enveloppée ; aucune table neuve, une colonne facultative vers le bail', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees]).toEqual([]);
    expect(contenu).toMatch(/ALTER TABLE gestion_drive_noeud ADD COLUMN IF NOT EXISTS bail_id bigint REFERENCES gestion_bail\(id\)/);
  });
  it('aucune ligne supprimée ni modifiée ; le verrou de la 389 couvre aussi bail_id', () => {
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|UPDATE)\b/im);
    expect(contenu).not.toMatch(/DROP (COLUMN|TABLE|TRIGGER)/i);
    expect(contenu).toMatch(/NEW\.bail_id\)\s+IS DISTINCT FROM/);
  });
});

describe('395 (Location : le mail « Nouvelle location » et les versions des barèmes) : une seule migration, non appliquée', () => {
  const contenu = lire(MIGRATIONS, '395_location_mail_nouvelle_location.sql');
  const a = analyserMigration({ fichier: '395_location_mail_nouvelle_location.sql', contenu });
  it('passe le garde, enveloppée ; deux tables neuves en ajout seul ; la liste par défaut amorcée', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees].sort()).toEqual(['gestion_location_mail_destinataires', 'gestion_location_mail_envoi']);
    expect(contenu).toMatch(/gestion@criterimmo\.fr[\s\S]*gestion\.criterimmo@gmail\.com[\s\S]*laura@monga\.io/);
  });
  it('🔴 aucune valeur de barème ni d’honoraires modifiée ; aucune ligne supprimée', () => {
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|UPDATE)\b/im);
    expect(contenu).not.toMatch(/DROP (COLUMN|TABLE)/i);
    expect(contenu).not.toMatch(/gestion_location_conditions_entree\s+(SET|DISABLE)/i);
    // Le verrou des versions : une version utilisée ne change plus ; jamais antérieure à la précédente ; rien ne s'efface.
    expect(contenu).toMatch(/hono_bareme_id = OLD\.id/);
    expect(contenu).toMatch(/NEW\.depuis < precedente/);
    expect(contenu).toMatch(/une version ne s''efface jamais/);
  });
});

describe('396 (le digicode porté par l’immeuble) : une seule migration, non appliquée', () => {
  const contenu = lire(MIGRATIONS, '396_gestion_immeuble_digicode.sql');
  const a = analyserMigration({ fichier: '396_gestion_immeuble_digicode.sql', contenu });
  it('passe le garde, enveloppée ; deux tables neuves ; les colonnes du bien restent, signalées obsolètes', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees].sort()).toEqual(['gestion_immeuble', 'gestion_immeuble_digicode_journal']);
    expect(contenu).toMatch(/COMMENT ON COLUMN gestion_annuaire_lot\.digicode_code IS 'OBSOLÈTE/);
  });
  it('🔴 aucune ligne supprimée ni modifiée ; aucun lien au syndic', () => {
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|UPDATE)\b/im);
    expect(contenu).not.toMatch(/DROP (COLUMN|TABLE)/i);
    expect(contenu).not.toMatch(/REFERENCES gestion_(syndic|copropriete)/);
  });
});

describe('397 (la date de signature des mandats) : une seule migration, non appliquée', () => {
  const contenu = lire(MIGRATIONS, '397_location_mandat_date_signature.sql');
  const a = analyserMigration({ fichier: '397_location_mandat_date_signature.sql', contenu });
  it('passe le garde, enveloppée ; aucune table neuve ; deux colonnes facultatives sur la fiche propriétaire ; rien de supprimé ni modifié', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees]).toEqual([]);
    expect(contenu).toMatch(/ADD COLUMN IF NOT EXISTS mandat_gestion_signe_le date/);
    expect(contenu).toMatch(/ADD COLUMN IF NOT EXISTS mandat_transaction_signe_le date/);
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|UPDATE)\b/im);
    expect(contenu).not.toMatch(/DROP /i);
  });
});

describe('398 (le message d’accompagnement dans le journal d’envoi) : une seule migration, non appliquée', () => {
  const contenu = lire(MIGRATIONS, '398_location_mail_message.sql');
  const a = analyserMigration({ fichier: '398_location_mail_message.sql', contenu });
  it('passe le garde, enveloppée ; une colonne facultative ; rien de supprimé ni modifié', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees]).toEqual([]);
    expect(contenu).toMatch(/ALTER TABLE gestion_location_mail_envoi ADD COLUMN IF NOT EXISTS message text/);
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|UPDATE)\b/im);
    expect(contenu).not.toMatch(/DROP /i);
  });
});

describe('399 (un digicode par bâtiment) : une seule migration, non appliquée, rejouable', () => {
  const contenu = lire(MIGRATIONS, '399_gestion_immeuble_digicode_batiment.sql');
  const a = analyserMigration({ fichier: '399_gestion_immeuble_digicode_batiment.sql', contenu });
  it('passe le garde, enveloppée ; une table neuve ; deux colonnes facultatives au journal ; idempotente', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees]).toEqual(['gestion_immeuble_batiment']);
    expect(contenu).toMatch(/CREATE TABLE IF NOT EXISTS gestion_immeuble_batiment/);
    expect(contenu).toMatch(/ADD COLUMN IF NOT EXISTS batiment_cle text/);
    expect(contenu).toMatch(/ADD COLUMN IF NOT EXISTS batiment_libelle text/);
    expect(contenu).toMatch(/DROP TRIGGER IF EXISTS gestion_immeuble_batiment_no_delete/);
  });
  it('🔴 aucune ligne supprimée ni modifiée (les codes de l’immeuble deviennent son code général tels quels) ; aucun lien au syndic', () => {
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|UPDATE|INSERT)\b/im);
    expect(contenu).not.toMatch(/DROP (COLUMN|TABLE|CONSTRAINT)/i);
    expect(contenu).not.toMatch(/REFERENCES gestion_(syndic|copropriete)/);
  });
});

describe('400 (« Paiement des charges » de copropriété) : une seule migration, non appliquée, rejouable', () => {
  const contenu = lire(MIGRATIONS, '400_location_charges_copro.sql');
  const a = analyserMigration({ fichier: '400_location_charges_copro.sql', contenu });
  it('passe le garde, enveloppée ; une colonne facultative (proprietaire / agence / vide) ; idempotente', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees]).toEqual([]);
    expect(contenu).toMatch(/ALTER TABLE gestion_annuaire_lot ADD COLUMN IF NOT EXISTS charges_copro text/);
    expect(contenu).toMatch(/CHECK \(charges_copro IS NULL OR charges_copro IN \('proprietaire', 'agence'\)\)/);
    expect(contenu).toMatch(/IF NOT EXISTS \(SELECT 1 FROM pg_constraint WHERE conname = 'gestion_annuaire_lot_charges_copro_chk'\)/);
  });
  it('🔴 aucune ligne supprimée ni modifiée', () => {
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|UPDATE|INSERT)\b/im);
    expect(contenu).not.toMatch(/DROP /i);
  });
});

describe('401 (« ID fiscal du bien ») : une seule migration, non appliquée, rejouable', () => {
  const contenu = lire(MIGRATIONS, '401_location_id_fiscal.sql');
  const a = analyserMigration({ fichier: '401_location_id_fiscal.sql', contenu });
  it('passe le garde, enveloppée ; une colonne texte facultative ; idempotente ; rien de supprimé ni modifié', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees]).toEqual([]);
    expect(contenu).toMatch(/ALTER TABLE gestion_annuaire_lot ADD COLUMN IF NOT EXISTS id_fiscal text;/);
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|UPDATE|INSERT)\b/im);
    expect(contenu).not.toMatch(/DROP /i);
  });
});

describe('402 (honoraires propriétaire saisis à la main) : une seule migration, non appliquée, rejouable', () => {
  const contenu = lire(MIGRATIONS, '402_location_honoraires_saisis.sql');
  const a = analyserMigration({ fichier: '402_location_honoraires_saisis.sql', contenu });
  it('passe le garde, enveloppée ; une colonne booléenne, faux par défaut ; idempotente ; aucun montant modifié, rien de supprimé', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees]).toEqual([]);
    expect(contenu).toMatch(/ALTER TABLE gestion_location_conditions_entree ADD COLUMN IF NOT EXISTS hono_saisi_main boolean NOT NULL DEFAULT false;/);
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|UPDATE|INSERT)\b/im);
    expect(contenu).not.toMatch(/DROP /i);
  });
});

describe('403 (statut du bien : en gestion / ancienne gestion / location seule) : une seule migration, non appliquée, rejouable', () => {
  const contenu = lire(MIGRATIONS, '403_gestion_statut_bien.sql');
  const a = analyserMigration({ fichier: '403_gestion_statut_bien.sql', contenu });
  it('passe le garde, enveloppée ; deux colonnes et une table en ajout seul ; idempotente', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees]).toEqual(['gestion_bien_statut_transition']);
    expect(contenu).toMatch(/ADD COLUMN IF NOT EXISTS statut_bien text/);
    expect(contenu).toMatch(/ADD COLUMN IF NOT EXISTS statut_bien_depuis date/);
    expect(contenu).toMatch(/CREATE TABLE IF NOT EXISTS gestion_bien_statut_transition/);
    expect(contenu).toMatch(/BEFORE UPDATE OR DELETE ON gestion_bien_statut_transition\s+FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser\(\)/);
    expect(contenu).not.toMatch(/DROP (TABLE|COLUMN|FUNCTION)/i);
  });
  it('🔴 la reprise ne touche QUE les deux colonnes neuves, et seulement des biens sans statut (rejouable) ; aucun effacement', () => {
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE)\b/im);
    const updates = [...contenu.matchAll(/^UPDATE gestion_annuaire_lot lo\s+SET ([\s\S]*?)FROM final f WHERE lo\.id = f\.id;/gm)];
    expect(updates).toHaveLength(1);
    expect(updates[0][1]).toMatch(/^statut_bien = f\.statut,\s+statut_bien_depuis = CASE/);
    expect(contenu).toMatch(/FROM gestion_annuaire_lot lo WHERE lo\.statut_bien IS NULL/);
    expect(contenu).toMatch(/WHERE NOT EXISTS \(SELECT 1 FROM gestion_bien_statut_transition t WHERE t\.lot_id = lo\.id\)/);
    // Les colonnes d'avant ne sont jamais écrites.
    expect(contenu).not.toMatch(/SET\s+(en_gestion|gestion_fin|sorti_portefeuille_le)\s*=/i);
  });
});

describe('404 (l’arbre « Base de données location seule » du Drive) : une seule migration, non appliquée, rejouable', () => {
  const contenu = lire(MIGRATIONS, '404_gestion_drive_arbre_location_seule.sql');
  const a = analyserMigration({ fichier: '404_gestion_drive_arbre_location_seule.sql', contenu });
  it('passe le garde, enveloppée ; la colonne « arbre » (défaut : locative) ; la racine en ajout seul ; aucune ligne modifiée ni supprimée', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees]).toEqual(['gestion_drive_racine']);
    expect(contenu).toMatch(/ADD COLUMN IF NOT EXISTS arbre text NOT NULL DEFAULT 'locative'/);
    expect(contenu).toMatch(/CHECK \(\(arbre = 'locative' AND branche IN \('Actifs', 'Inactifs'\)\) OR \(arbre = 'location_seule' AND branche IS NULL\)\)/);
    expect(contenu).toMatch(/BEFORE UPDATE OR DELETE ON gestion_drive_racine\s+FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser\(\)/);
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|UPDATE|INSERT)\b/im);
    expect(contenu).not.toMatch(/DROP (TABLE|COLUMN|FUNCTION)/i);
    // Le verrou du registre garde tout, sauf le parent, la branche et l'arbre (un déplacement garde l'identifiant).
    expect(contenu).toMatch(/seuls le parent, la branche et l''arbre changent/);
  });
});

describe('405 (fin de gestion en deux temps, archivage automatique) : une seule migration, non appliquée, rejouable', () => {
  const contenu = lire(MIGRATIONS, '405_gestion_fin_de_gestion_archivage.sql');
  const a = analyserMigration({ fichier: '405_gestion_fin_de_gestion_archivage.sql', contenu });
  it('passe le garde, enveloppée ; la marque d’archivage (vide) ; les réglages en ajout seul ; aucune ligne modifiée ni supprimée', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees]).toEqual(['gestion_location_reglage']);
    expect(contenu).toMatch(/ADD COLUMN IF NOT EXISTS statut_archive_le timestamptz;/);
    expect(contenu).toMatch(/CHECK \(statut_archive_le IS NULL OR statut_bien = 'ancienne_gestion'\)/);
    expect(contenu).toMatch(/BEFORE UPDATE OR DELETE ON gestion_location_reglage\s+FOR EACH ROW EXECUTE FUNCTION gestion_ajout_seul_refuser\(\)/);
    // Hors des corps de déclencheurs (qui écrivent au fil des gestes futurs), la migration n'écrit AUCUNE ligne.
    expect(contenu.replace(/\$\$[\s\S]*?\$\$/g, '')).not.toMatch(/^\s*(DELETE|TRUNCATE|UPDATE|INSERT)\b/im);
    expect(contenu).not.toMatch(/DROP (TABLE|COLUMN|FUNCTION)/i);
    // Un statut neuf repart sans archivage ; les annexes rattachées suivent l'archivage.
    expect(contenu).toContain('NEW.statut_archive_le := NULL;');
    expect(contenu).toContain('statut_archive_le = NEW.statut_archive_le WHERE id = a.id');
  });
});

describe('433 (tuile Transaction) : enveloppée, ajout seul, rien n’est effacé ni modifié', () => {
  const contenu = lire(MIGRATIONS, '433_transaction.sql');
  const a = analyserMigration({ fichier: '433_transaction.sql', contenu });
  it('passe le garde, enveloppée, réversible ; perm_transaction et six tables neuves transaction_*', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([{ table: 'admin_utilisateur', colonne: 'perm_transaction' }]);
    expect([...a.tablesCreees].sort()).toEqual(['transaction_ca_a_rattacher', 'transaction_gestion_mois', 'transaction_journal',
      'transaction_retrocession', 'transaction_vente', 'transaction_vente_ligne']);
  });
  it('aucune donnée écrite ni supprimée ; le refus d’effacer est posé sur chaque table', () => {
    expect(contenu).not.toMatch(/^\s*(INSERT|DELETE|TRUNCATE|DROP|UPDATE)\b/im);
    for (const t of ['transaction_vente', 'transaction_vente_ligne', 'transaction_retrocession', 'transaction_ca_a_rattacher', 'transaction_gestion_mois']) {
      expect(contenu, t).toContain(`'${t}'`);
    }
    expect(contenu).toContain('BEFORE UPDATE OR DELETE ON transaction_journal');
  });
});

describe('448 (droit de la tuile « Mon espace ») : enveloppée, une colonne facultative, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '448_mon_espace_droit.sql');
  const a = analyserMigration({ fichier: '448_mon_espace_droit.sql', contenu });
  it('passe le garde, enveloppée, réversible ; perm_mon_espace sur admin_utilisateur et rien d’autre', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([{ table: 'admin_utilisateur', colonne: 'perm_mon_espace' }]);
    expect([...a.tablesCreees]).toEqual([]);
  });
  it('aucune donnée écrite ni supprimée', () => {
    expect(contenu).not.toMatch(/^\s*(INSERT|DELETE|TRUNCATE|DROP|UPDATE)\b/im);
  });
});

describe('449 (n° de mandat d’une vente) : enveloppée, deux colonnes et un index, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '449_transaction_numero_mandat.sql');
  const a = analyserMigration({ fichier: '449_transaction_numero_mandat.sql', contenu });
  it('passe le garde, enveloppée, réversible ; numero_mandat et numero_mandat_normalise sur transaction_vente et rien d’autre', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(a.colonnesAjoutees).toEqual([{ table: 'transaction_vente', colonne: 'numero_mandat' }, { table: 'transaction_vente', colonne: 'numero_mandat_normalise' }]);
    expect([...a.tablesCreees]).toEqual([]);
  });
  it('aucune donnée écrite ni supprimée ; l’unicité ignore les fiches annulées et retirées', () => {
    expect(contenu).not.toMatch(/^\s*(INSERT|DELETE|TRUNCATE|DROP|UPDATE)\b/im);
    const index = contenu.replace(/\s+/g, ' ');
    expect(index).toContain('CREATE UNIQUE INDEX IF NOT EXISTS transaction_vente_mandat_unique ON transaction_vente (societe, numero_mandat_normalise)');
    expect(index).toContain("retire_le IS NULL AND statut <> 'annulee'");
  });
});

describe('450 (« L’utiliser » un apporteur, Mon espace) : enveloppée, une table et un index, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '450_mon_espace_apporteur_utilise.sql');
  const a = analyserMigration({ fichier: '450_mon_espace_apporteur_utilise.sql', contenu });
  it('passe le garde, enveloppée, réversible ; crée mon_espace_apporteur et rien d’autre', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect([...a.tablesCreees]).toEqual(['mon_espace_apporteur']);
    expect(a.colonnesAjoutees).toEqual([]);
  });
  it('aucune donnée écrite ni supprimée ; une seule ligne vivante par (compte, apporteur)', () => {
    expect(contenu).not.toMatch(/^\s*(INSERT|DELETE|TRUNCATE|DROP|UPDATE)\b/im);
    expect(contenu.replace(/\s+/g, ' ')).toContain('CREATE UNIQUE INDEX IF NOT EXISTS mon_espace_apporteur_vivant_idx ON mon_espace_apporteur (compte_id, apporteur_id) WHERE retire_le IS NULL');
  });
});

describe('451 (« Les coûts » : coûts saisis, fonction des profils) : enveloppée, deux tables, le pré-cochage des fonctions, aucune ligne existante touchée', () => {
  const contenu = lire(MIGRATIONS, '451_couts_saisis.sql');
  const a = analyserMigration({ fichier: '451_couts_saisis.sql', contenu });
  it('passe le garde, enveloppée ; crée transaction_cout_ligne et admin_compte_fonction', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees].sort()).toEqual(['admin_compte_fonction', 'transaction_cout_ligne']);
  });
  it('ni UPDATE ni DELETE ni TRUNCATE ; le seul ajout de lignes : le pré-cochage, pour un profil SANS fonction ; jamais effacée (déclencheurs)', () => {
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|UPDATE)\b/im);
    const t = contenu.replace(/\s+/g, ' ');
    expect(t).toContain('WHERE NOT EXISTS (SELECT 1 FROM admin_compte_fonction f WHERE f.compte_id = d.compte_id)');
    expect(t).toContain('BEFORE DELETE ON transaction_cout_ligne');
    expect(t).toContain("CONSTRAINT transaction_cout_ligne_structure CHECK (famille = 'vente' OR societe = 'criterimmo')");
  });
});

describe('452 (« Saisir les coûts du mois » : un poste validé) : enveloppée, une table, aucune ligne touchée', () => {
  const contenu = lire(MIGRATIONS, '452_couts_validation.sql');
  const a = analyserMigration({ fichier: '452_couts_validation.sql', contenu });
  it('passe le garde, enveloppée ; crée transaction_cout_validation et rien d’autre ; ni INSERT ni UPDATE ni DELETE', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees]).toEqual(['transaction_cout_validation']);
    expect(contenu).not.toMatch(/^\s*(INSERT|DELETE|TRUNCATE|UPDATE)\b/im);
    expect(contenu.replace(/\s+/g, ' ')).toContain('CREATE UNIQUE INDEX IF NOT EXISTS transaction_cout_validation_vivante_idx ON transaction_cout_validation (societe, famille, poste, annee, mois) WHERE retire_le IS NULL');
  });
});

describe('453 (D35 : fonctions datées, activité principale, salaire rattaché au collaborateur) : enveloppée, une table, aucune donnée effacée', () => {
  const contenu = lire(MIGRATIONS, '453_fonctions_datees_activite_principale.sql');
  const a = analyserMigration({ fichier: '453_fonctions_datees_activite_principale.sql', contenu });
  it('passe le garde, enveloppée ; crée admin_compte_activite_principale et rien d’autre', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect([...a.tablesCreees]).toEqual(['admin_compte_activite_principale']);
  });
  it('ni DELETE ni TRUNCATE ; les ajouts : le pré-remplissage pour un profil SANS activité principale (une fonction seule, PONS → Location) ; jamais effacée', () => {
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE)\b/im);
    const t = contenu.replace(/\s+/g, ' ');
    expect(t.match(/NOT EXISTS \(SELECT 1 FROM admin_compte_activite_principale p WHERE p.compte_id = \w+\.\w+ AND p.retire_le IS NULL\)/g)).toHaveLength(2);
    expect(t).toContain('HAVING count(*) = 1');
    expect(t).toContain('BEFORE DELETE ON admin_compte_activite_principale');
    // le seul UPDATE : la famille des salaires VIVANTS (elle se calcule) ; une ligne retirée garde la sienne
    expect(contenu.match(/^\s*UPDATE\b.*$/gim)).toEqual(["UPDATE transaction_cout_ligne SET famille = NULL WHERE poste = 'salaires' AND famille IS NOT NULL AND retire_le IS NULL;"]);
    expect(t).toContain('ON transaction_cout_ligne (annee, mois, compte_id) WHERE poste = \'salaires\' AND retire_le IS NULL');
  });
});

describe('454 (D37 : une case par tuile — Audit, Sources de données, « Les coûts ») : enveloppée, trois colonnes, aucun accès ne change', () => {
  const contenu = lire(MIGRATIONS, '454_permissions_tuiles.sql');
  const a = analyserMigration({ fichier: '454_permissions_tuiles.sql', contenu });
  it('passe le garde, enveloppée, réversible ; aucune table créée', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect([...a.tablesCreees]).toEqual([]);
    expect(a.colonnesAjoutees).toEqual([{ table: 'admin_utilisateur', colonne: 'perm_audit' }, { table: 'admin_utilisateur', colonne: 'perm_sources' }]);
  });
  it('rien n’est effacé ; le seul UPDATE pré-coche « Les coûts » pour les associés, à la CRÉATION de la colonne seulement, et il est journalisé', () => {
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|DROP)\b/im);
    const t = contenu.replace(/\s+/g, ' ');
    expect(t).toContain("IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'admin_utilisateur' AND column_name = 'perm_couts') THEN");
    expect(contenu.match(/^\s*UPDATE\b.*$/gim)).toEqual(["    UPDATE admin_utilisateur u SET perm_couts = true WHERE to_jsonb(u) ->> 'statut' = 'associe';"]);
    expect(t).toContain("INSERT INTO admin_utilisateur_log (action, cible_id, auteur_id, avant, apres) SELECT 'changement_permissions'");
    expect(t).toContain('perm_audit boolean NOT NULL DEFAULT false');
    expect(t).toContain('perm_sources boolean NOT NULL DEFAULT false');
  });
});

describe('455 (D38 : l’apporteur Particulier / Professionnel) : enveloppée, deux colonnes, aucun montant réécrit', () => {
  const contenu = lire(MIGRATIONS, '455_apporteur_particulier_professionnel.sql');
  const a = analyserMigration({ fichier: '455_apporteur_particulier_professionnel.sql', contenu });
  it('passe le garde, enveloppée, réversible ; aucune table créée', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect([...a.tablesCreees]).toEqual([]);
  });
  it('rien n’est effacé ; le seul UPDATE pré-remplit « Professionnel » (agence, internet, société) à la CRÉATION de la colonne, journalisé ; les rétrocessions : aucune ligne', () => {
    expect(contenu).not.toMatch(/^\s*(DELETE|TRUNCATE|DROP)\b/im);
    const t = contenu.replace(/\s+/g, ' ');
    expect(t).toContain("IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'gestion_location_apporteur' AND column_name = 'statut_tva') THEN");
    expect(contenu.match(/^\s*UPDATE\b.*$/gim)).toEqual(["    UPDATE gestion_location_apporteur a SET statut_tva = 'professionnel'"]);
    expect(t).toContain("a.type IN ('agence', 'internet') OR nullif(btrim(coalesce(a.societe, '')), '') IS NOT NULL");
    expect(t).toContain("'léonardo', 'michael salle de sport cédric', 'marjorie arthur immo', 'pierre thevenin'");
    expect(t).toContain("INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle) SELECT 'location_apporteur'");
    expect(t).toContain("statut_tva text NOT NULL DEFAULT 'particulier'");
    expect(t).toContain('ALTER TABLE transaction_retrocession ADD COLUMN IF NOT EXISTS statut_apporteur text;');
    expect(t).not.toMatch(/UPDATE transaction_/);
  });
});

/**
 * 🔴 (Arno, 24/11/2026, 23h20) « inscris 513 et 514 au registre de la RECETTE (après vérification qu'elles sont réellement en place), au format
 * existant ». Inscrites le 24/11 (origine « mise_a_jour », commits 5b046e8e / 81f08a64) avec CES empreintes : un fichier modifié depuis serait
 * signalé par le plan (empreinte différente) — elles sont figées ici.
 */
describe('513 et 514 (« 20 % à restituer ») : additives, enveloppées, empreintes inscrites au registre de la recette', () => {
  const cas: [string, string, string[]][] = [
    ['513_location_restitution_vingt_pourcent.sql', '9f0246533215a522e01acc29239418ac802e50cbe37b02e37ca5dd94425c91b6', ['gestion_location_restitution_vingt']],
    ['514_location_alerte_vingt_pourcent.sql', '8dcc418a9a6df5fee6f3c6fa2eab33167f468c59320e65ddc7e8c36ffc783e32', ['gestion_location_alerte_vingt']],
  ];
  for (const [fichier, sha, tables] of cas) {
    it(`${fichier} : passe le garde, enveloppée, crée ${tables.join(', ')}, empreinte ${sha.slice(0, 8)}…`, () => {
      const a = analyserMigration({ fichier, contenu: lire(MIGRATIONS, fichier) });
      expect(a.refus).toEqual([]);
      expect(a.mode).toBe('enveloppee');
      expect(a.tablesCreees).toEqual(tables);
      expect(a.sha256).toBe(sha);
    });
  }
});

describe('🔴 515 (Arno, 25/11/2026 — mails du module « Envoyer un mail » de « 20 % à restituer ») : additive, enveloppée, en ajout seul', () => {
  const contenu = lire(MIGRATIONS, '515_location_mail_vingt_pourcent.sql');
  const a = analyserMigration({ fichier: '515_location_mail_vingt_pourcent.sql', contenu });
  it('passe le garde, enveloppée, une table créée ; ajout seul (ni UPDATE ni DELETE ni TRUNCATE) ; rien d’existant touché', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.tablesCreees).toEqual(['gestion_location_mail_vingt']);
    expect(contenu).toContain('BEFORE UPDATE OR DELETE ON gestion_location_mail_vingt');
    expect(contenu).toContain('BEFORE TRUNCATE ON gestion_location_mail_vingt');
    expect(contenu).toContain('CREATE UNIQUE INDEX IF NOT EXISTS gestion_location_mail_vingt_cle ON gestion_location_mail_vingt (cle_idempotence);');
    expect(contenu).not.toMatch(/^\s*(UPDATE|DELETE|ALTER TABLE (?!gestion_location_mail_vingt))/mi);
  });
});

describe('🔴 516 (Arno, 25/11/2026, 22h06 — montant des 20 % retenus) : additive, enveloppée, en ajout seul', () => {
  const contenu = lire(MIGRATIONS, '516_location_montant_vingt_pourcent.sql');
  const a = analyserMigration({ fichier: '516_location_montant_vingt_pourcent.sql', contenu });
  it('passe le garde, enveloppée, une table créée ; ajout seul (ni UPDATE ni DELETE ni TRUNCATE) ; origine calculé / saisi ; rien d’existant touché', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.tablesCreees).toEqual(['gestion_location_montant_vingt']);
    expect(contenu).toContain('BEFORE UPDATE OR DELETE ON gestion_location_montant_vingt');
    expect(contenu).toContain('BEFORE TRUNCATE ON gestion_location_montant_vingt');
    expect(contenu).toContain("origine text NOT NULL CHECK (origine IN ('calcule', 'saisi'))");
    expect(contenu).not.toMatch(/^\s*(UPDATE|DELETE|ALTER TABLE)/mi);
  });
});

describe('🔴 517 (Arno, 25/11/2026, 22h06 — liste « Restitution des 20 % ») : enveloppée, la contrainte de sorte élargie, aucune adresse posée', () => {
  const contenu = lire(MIGRATIONS, '517_location_destinataires_restitution_vingt.sql');
  const a = analyserMigration({ fichier: '517_location_destinataires_restitution_vingt.sql', contenu });
  it('passe le garde, enveloppée ; la sorte « restitution_vingt » admise en plus des trois autres ; aucune ligne écrite', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(contenu).toContain("CHECK (sorte = ANY (ARRAY['nouvelle_location'::text, 'preavis'::text, 'sortie'::text, 'restitution_vingt'::text]))");
    expect(contenu).not.toMatch(/^\s*(INSERT|UPDATE|DELETE)/mi);
  });
});

describe('🔴 518 (Arno, 25/11/2026, 22h06 — 20 % et motif de la restitution, mails marqués) : enveloppée, colonnes ajoutées, contraintes élargies', () => {
  const contenu = lire(MIGRATIONS, '518_location_restitution_vingt_montant_motif.sql');
  const a = analyserMigration({ fichier: '518_location_restitution_vingt_montant_motif.sql', contenu });
  it('passe le garde, enveloppée ; deux colonnes facultatives ; deux modèles de mail de plus ; aucune ligne écrite ni modifiée', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(contenu).toContain('ADD COLUMN IF NOT EXISTS montant_vingt numeric(12, 2) NULL;');
    expect(contenu).toContain('ADD COLUMN IF NOT EXISTS motif_difference text NULL;');
    expect(contenu).toContain("'restitution_locataire', 'restitution_partenaire'");
    expect(contenu).not.toMatch(/^\s*(INSERT|UPDATE|DELETE)/mi);
  });
});

describe('🔴🔴 520 (décision d’Arno du 26/11/2026 — une adresse, une seule copropriété, EN BASE) : enveloppée, ajout seul, rejouable', () => {
  const contenu = lire(MIGRATIONS, '520_gestion_copropriete_adresse_exclusive.sql');
  const a = analyserMigration({ fichier: '520_gestion_copropriete_adresse_exclusive.sql', contenu });
  it('passe le garde, enveloppée, réversible ; registre + index unique partiel + déclencheurs ; aucune suppression, aucune garde « recette seulement »', () => {
    expect(a.refus).toEqual([]);
    expect(a.mode).toBe('enveloppee');
    expect(a.irreversible).toBe(false);
    expect(contenu).toContain('CREATE TABLE IF NOT EXISTS gestion_copropriete_adresse_exclusive');
    expect(contenu).toContain('CREATE UNIQUE INDEX IF NOT EXISTS gestion_copropriete_adresse_exclusive_ouverte ON gestion_copropriete_adresse_exclusive (cle) WHERE fermee_le IS NULL;');
    expect(contenu).toContain("RAISE EXCEPTION USING ERRCODE = 'unique_violation', CONSTRAINT = 'gestion_copropriete_adresse_exclusive'");
    expect(contenu).toMatch(/DROP TRIGGER IF EXISTS gestion_copropriete_exclusivite ON gestion_copropriete;/);
    expect(contenu).not.toMatch(/\bDELETE\s+FROM\b|\bTRUNCATE\b|DROP\s+(TABLE|COLUMN)/i);
    expect(contenu).not.toMatch(/svav_recette|current_database\(\)/);
  });
});
