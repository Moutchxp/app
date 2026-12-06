-- 553_location_complement_proprietaire.sql — 🔴🔴 DEMANDE DE COMPLÉMENTS AU PROPRIÉTAIRE (décision d'Arno, 05/12/2026 ; docs/COMPLEMENT_PROPRIETAIRE.md).
-- 1. LA DEMANDE, SES JETONS (empreinte SHA-256 seulement, jamais le jeton en clair), LES RÉPONSES EN ATTENTE, L'ÉTAT DE CHAQUE CHAMP, LE JOURNAL (ajout seul).
-- 2. LE RÔLE DÉDIÉ `svav_complement` (page publique /complement/<jeton>) : AUCUN droit sur aucune table ; seulement l'exécution de trois fonctions
--    SECURITY DEFINER qui lisent la demande PAR EMPREINTE de jeton (instantané public : adresse, prénom, nom, clés demandées) et INSÈRENT une réponse en
--    attente. Le recopiage dans la fiche est fait par le code interne, jamais par ce rôle.
--    Le rôle est créé ici si l'utilisateur de la base en a le droit (CREATEROLE) ; sinon un avis le dit, et l'administrateur le crée une fois
--    (docs/COMPLEMENT_PROPRIETAIRE.md § 9) puis rejoue la migration (idempotente) pour poser les droits. Sans rôle : la page publique reste neutre.
-- ADDITIVE : tables nouvelles seulement ; aucune table existante touchée, aucune ligne existante modifiée ni effacée.
-- Pas de BEGIN/COMMIT (psql -1). IDEMPOTENTE.

CREATE TABLE IF NOT EXISTS location_complement_demande (
  id bigserial PRIMARY KEY,
  lot_id bigint REFERENCES gestion_annuaire_lot(id),
  proprietaire_id bigint NOT NULL REFERENCES gestion_annuaire_proprietaire(id),
  destinataire_email text NOT NULL CHECK (length(destinataire_email) BETWEEN 3 AND 254),
  -- L'INSTANTANÉ PUBLIC : la seule chose que la page publique peut lire (pour que le destinataire reconnaisse sa demande).
  public_adresse text CHECK (public_adresse IS NULL OR length(public_adresse) <= 300),
  public_prenom text CHECK (public_prenom IS NULL OR length(public_prenom) <= 100),
  public_nom text NOT NULL CHECK (length(public_nom) BETWEEN 1 AND 200),
  champs text[] NOT NULL CHECK (cardinality(champs) BETWEEN 1 AND 60),
  message_perso text CHECK (message_perso IS NULL OR length(message_perso) <= 2000),
  rythme_jours integer NOT NULL DEFAULT 2 CHECK (rythme_jours BETWEEN 1 AND 7),
  relances_max integer CHECK (relances_max IS NULL OR relances_max BETWEEN 1 AND 100),
  relances_faites integer NOT NULL DEFAULT 0 CHECK (relances_faites >= 0),
  relances_actives boolean NOT NULL DEFAULT true,
  prochaine_relance_le timestamptz,
  dernier_mail_le timestamptz,
  statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente', 'retour_partiel', 'completee', 'arretee', 'classee')),
  motif_arret text CHECK (motif_arret IS NULL OR motif_arret IN ('stoppee', 'refus_relances', 'mail_en_erreur')),
  classement_motif text CHECK (classement_motif IS NULL OR length(btrim(classement_motif)) BETWEEN 1 AND 300),
  cree_le timestamptz NOT NULL DEFAULT now(),
  cree_par bigint,
  cree_par_libelle text NOT NULL CHECK (btrim(cree_par_libelle) <> ''),
  cree_par_email text,
  clos_le timestamptz,
  CHECK (statut <> 'arretee' OR motif_arret IS NOT NULL),
  CHECK (statut <> 'classee' OR classement_motif IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS location_complement_demande_lot ON location_complement_demande (lot_id);
CREATE INDEX IF NOT EXISTS location_complement_demande_proprietaire ON location_complement_demande (proprietaire_id);
CREATE INDEX IF NOT EXISTS location_complement_demande_relance ON location_complement_demande (prochaine_relance_le)
  WHERE relances_actives AND statut IN ('en_attente', 'retour_partiel');
COMMENT ON TABLE location_complement_demande IS 'Demande de compléments au propriétaire (lien sécurisé, relances) — migration 553, docs/COMPLEMENT_PROPRIETAIRE.md.';

CREATE TABLE IF NOT EXISTS location_complement_jeton (
  id bigserial PRIMARY KEY,
  demande_id bigint NOT NULL REFERENCES location_complement_demande(id),
  empreinte bytea NOT NULL UNIQUE CHECK (length(empreinte) = 32),
  cree_le timestamptz NOT NULL DEFAULT now(),
  expire_le timestamptz NOT NULL,
  ferme_le timestamptz,
  ferme_motif text CHECK (ferme_motif IS NULL OR ferme_motif IN ('reponse', 'arret', 'arretee', 'classee', 'completee', 'remplace')),
  CHECK ((ferme_le IS NULL) = (ferme_motif IS NULL))
);
CREATE INDEX IF NOT EXISTS location_complement_jeton_demande ON location_complement_jeton (demande_id);
COMMENT ON TABLE location_complement_jeton IS 'Jetons des liens de complément : EMPREINTE SHA-256 seulement (le jeton en clair n''existe que dans le mail) — migration 553.';

CREATE TABLE IF NOT EXISTS location_complement_reponse (
  id bigserial PRIMARY KEY,
  demande_id bigint NOT NULL REFERENCES location_complement_demande(id),
  jeton_id bigint NOT NULL REFERENCES location_complement_jeton(id),
  sorte text NOT NULL DEFAULT 'reponse' CHECK (sorte IN ('reponse', 'arret')),
  recu_le timestamptz NOT NULL DEFAULT now(),
  valeurs jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(valeurs) = 'object' AND length(valeurs::text) <= 32000),
  commentaire text CHECK (commentaire IS NULL OR length(commentaire) <= 4000),
  ip text CHECK (ip IS NULL OR length(ip) <= 64),
  agent text CHECK (agent IS NULL OR length(agent) <= 300),
  traite_le timestamptz,
  traite_resultat jsonb
);
CREATE INDEX IF NOT EXISTS location_complement_reponse_a_traiter ON location_complement_reponse (recu_le) WHERE traite_le IS NULL;
COMMENT ON TABLE location_complement_reponse IS 'Réponses du propriétaire EN ATTENTE (déposées par le rôle public, traitées par le code interne) — migration 553.';

CREATE TABLE IF NOT EXISTS location_complement_champ (
  id bigserial PRIMARY KEY,
  demande_id bigint NOT NULL REFERENCES location_complement_demande(id),
  cle text NOT NULL CONSTRAINT location_complement_champ_cle_check CHECK (cle ~ '^[a-zA-Z0-9_]{1,64}$'),
  etat text NOT NULL DEFAULT 'demande' CHECK (etat IN ('demande', 'recu', 'rempli_agence', 'propose', 'refuse', 'retire')),
  origine text CHECK (origine IS NULL OR origine IN ('proprietaire', 'agence')),
  rempli_le timestamptz,
  rempli_par_libelle text,
  valeur_proposee jsonb,
  UNIQUE (demande_id, cle)
);
COMMENT ON TABLE location_complement_champ IS 'État de chaque champ demandé (demandé, reçu du propriétaire, rempli par l''agence, proposé, refusé) et son origine — migration 553.';
-- (05/12/2026) les rubriques d'ANNEXE (« annexe_4812_parking_parkingSituation ») : le soulignement et 64 caractères. Un ASSOUPLISSEMENT seulement
-- (aucune ligne existante n'est touchée), posé aussi sur une base où la table existait déjà.
ALTER TABLE location_complement_champ DROP CONSTRAINT IF EXISTS location_complement_champ_cle_check;
ALTER TABLE location_complement_champ ADD CONSTRAINT location_complement_champ_cle_check CHECK (cle ~ '^[a-zA-Z0-9_]{1,64}$');
-- (05/12/2026) UN SEUL GESTE « Valider » / « Refuser » : qui a refusé une valeur du propriétaire, et quand (« Refusé le … par … ») ; la valeur refusée reste
-- dans `valeur_proposee` (rien n'est perdu). Colonnes AJOUTÉES seulement.
ALTER TABLE location_complement_champ ADD COLUMN IF NOT EXISTS refuse_le timestamptz;
ALTER TABLE location_complement_champ ADD COLUMN IF NOT EXISTS refuse_par text CHECK (refuse_par IS NULL OR length(refuse_par) <= 200);
-- (05/12/2026) LA « NOUVELLE RÉPONSE » (pastille rouge) : une réponse du propriétaire que personne n'a encore ouverte (ligne dépliée dans le suivi, ou lien de la
-- notification). Ouverte par un collaborateur : plus nouvelle pour personne (qui, quand). Colonnes AJOUTÉES ; à leur création seulement, les réponses déjà
-- là sont posées « vues » (elles avaient été lues avant la règle) — une nouvelle réponse ne l'est jamais par une nouvelle pose du fichier.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'location_complement_reponse' AND column_name = 'vue_le') THEN
    ALTER TABLE location_complement_reponse ADD COLUMN vue_le timestamptz;
    ALTER TABLE location_complement_reponse ADD COLUMN vue_par text CHECK (vue_par IS NULL OR length(vue_par) <= 200);
    UPDATE location_complement_reponse SET vue_le = coalesce(traite_le, recu_le), vue_par = '(lue avant la règle des nouvelles réponses)';
  END IF;
END $$;

-- 🔴🔴 (Arno, 05/12/2026, après l'essai réel) la CIVILITÉ dans l'instantané (la salutation « Bonjour Madame Nom, ») ; le « PRIS EN COMPTE » d'une valeur
-- reçue du propriétaire (elle reste signalée en rouge jusque-là ; ensuite, une mention discrète « Propriétaire » garde son origine).
ALTER TABLE location_complement_demande ADD COLUMN IF NOT EXISTS public_civilite text;
-- (05/12/2026) la famille du bien (« Logement loué », « Local loué », « Parking loué » : l'intitulé de l'encart du bien sur la page). Colonne AJOUTÉE.
ALTER TABLE location_complement_demande ADD COLUMN IF NOT EXISTS public_famille text CHECK (public_famille IS NULL OR public_famille IN ('logement', 'local', 'parking'));
ALTER TABLE location_complement_champ ADD COLUMN IF NOT EXISTS pris_en_compte_le timestamptz;
ALTER TABLE location_complement_champ ADD COLUMN IF NOT EXISTS pris_en_compte_par text;
-- 🔴🔴 (Arno, 05/12/2026) « MODIFIER » UNE INFORMATION DÉJÀ RENSEIGNÉE (suivi) : qui, quand ; une valeur donnée par le PROPRIÉTAIRE et modifiée par l'agence garde
-- sa valeur d'origine et sa date (« Valeur du propriétaire : … le … »), jamais effacées. Colonnes AJOUTÉES seulement.
ALTER TABLE location_complement_champ ADD COLUMN IF NOT EXISTS modifie_le timestamptz;
ALTER TABLE location_complement_champ ADD COLUMN IF NOT EXISTS modifie_par text CHECK (modifie_par IS NULL OR length(modifie_par) <= 200);
ALTER TABLE location_complement_champ ADD COLUMN IF NOT EXISTS valeur_proprietaire jsonb;
ALTER TABLE location_complement_champ ADD COLUMN IF NOT EXISTS proprietaire_le timestamptz;
-- (06/12/2026) LE JOURNAL est créé ICI, avant l'UPDATE de `rappels_refuses_le` qui le lit : sur une base neuve (la production, le 06/12/2026),
-- il n'existait pas encore à cette ligne et la migration échouait (annulée entière). Seul l'ORDRE change ; le contenu est identique.
CREATE TABLE IF NOT EXISTS location_complement_journal (
  id bigserial PRIMARY KEY,
  demande_id bigint REFERENCES location_complement_demande(id),
  jeton_id bigint REFERENCES location_complement_jeton(id),
  le timestamptz NOT NULL DEFAULT now(),
  evenement text NOT NULL CHECK (evenement ~ '^[a-z_]{1,40}$'),
  resultat text CHECK (resultat IS NULL OR length(resultat) <= 80),
  ip text CHECK (ip IS NULL OR length(ip) <= 64),
  agent text CHECK (agent IS NULL OR length(agent) <= 300),
  auteur_id bigint,
  auteur_libelle text,
  detail jsonb CHECK (detail IS NULL OR length(detail::text) <= 8000)
);
CREATE INDEX IF NOT EXISTS location_complement_journal_demande ON location_complement_journal (demande_id, le);
CREATE INDEX IF NOT EXISTS location_complement_journal_ip ON location_complement_journal (ip, le);
CREATE INDEX IF NOT EXISTS location_complement_journal_jeton ON location_complement_journal (jeton_id, le);
COMMENT ON TABLE location_complement_journal IS 'Journal des demandes de complément (ouvertures, envois, refus, mails, gestes) — ajout seul — migration 553.';

-- Le journal ne se modifie ni ne s'efface — sauf les traces ANONYMES (aucune demande : lien inconnu ou mal formé) de plus de 90 jours, purgées
-- par la minuterie (audit du 05/12/2026 : le journal ne grossit pas sans fin ; durée de conservation des IP et navigateurs anonymes).
CREATE OR REPLACE FUNCTION location_complement_journal_immuable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.demande_id IS NULL AND OLD.le < now() - interval '90 days' THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'location_complement_journal : ajout seul (ni modification ni suppression)';
END $$;
DROP TRIGGER IF EXISTS location_complement_journal_immuable ON location_complement_journal;
CREATE TRIGGER location_complement_journal_immuable BEFORE UPDATE OR DELETE ON location_complement_journal
  FOR EACH ROW EXECUTE FUNCTION location_complement_journal_immuable();
DROP TRIGGER IF EXISTS location_complement_journal_immuable_tr ON location_complement_journal;
CREATE TRIGGER location_complement_journal_immuable_tr BEFORE TRUNCATE ON location_complement_journal
  FOR EACH STATEMENT EXECUTE FUNCTION location_complement_journal_immuable();

-- 🔴🔴 (Arno, 05/12/2026) « NE PLUS RECEVOIR CES RAPPELS », CONFIRMÉ PAR LE PROPRIÉTAIRE : la date (la catégorie « Relances annulées par le propriétaire », le
-- blocage de toute relance). Colonne AJOUTÉE ; posée aussi sur les arrêts déjà enregistrés (la date de leur journal « arret_proprietaire »), rien d'autre ne change.
ALTER TABLE location_complement_demande ADD COLUMN IF NOT EXISTS rappels_refuses_le timestamptz;
UPDATE location_complement_demande d SET rappels_refuses_le = (SELECT min(j.le) FROM location_complement_journal j WHERE j.demande_id = d.id AND j.evenement = 'arret_proprietaire')
 WHERE d.motif_arret = 'refus_relances' AND d.rappels_refuses_le IS NULL
   AND EXISTS (SELECT 1 FROM location_complement_journal j WHERE j.demande_id = d.id AND j.evenement = 'arret_proprietaire');

-- 🔴🔴 (Arno, 05/12/2026) LE COMMENTAIRE DU PROPRIÉTAIRE : rangé À PART (jamais dans le commentaire interne du bien), son auteur posé par le CODE
-- (toujours « proprietaire »), sa date ; l'écran l'affiche avec un badge « Propriétaire » produit par le code, jamais déduit du texte. Ni modifié ni effacé.
CREATE TABLE IF NOT EXISTS location_complement_commentaire (
  id bigserial PRIMARY KEY,
  demande_id bigint NOT NULL REFERENCES location_complement_demande(id),
  lot_id bigint REFERENCES gestion_annuaire_lot(id),
  proprietaire_id bigint NOT NULL REFERENCES gestion_annuaire_proprietaire(id),
  auteur text NOT NULL DEFAULT 'proprietaire' CHECK (auteur = 'proprietaire'),
  texte text NOT NULL CHECK (length(btrim(texte)) BETWEEN 1 AND 4000),
  recu_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS location_complement_commentaire_lot ON location_complement_commentaire (lot_id, recu_le);
COMMENT ON TABLE location_complement_commentaire IS 'Commentaires écrits par le PROPRIÉTAIRE dans la page sécurisée (auteur posé par le code) — migration 553.';
CREATE OR REPLACE FUNCTION location_complement_commentaire_immuable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'location_complement_commentaire : ni modification ni suppression';
END $$;
DROP TRIGGER IF EXISTS location_complement_commentaire_immuable ON location_complement_commentaire;
CREATE TRIGGER location_complement_commentaire_immuable BEFORE UPDATE OR DELETE ON location_complement_commentaire
  FOR EACH ROW EXECUTE FUNCTION location_complement_commentaire_immuable();

-- ══ LES FONCTIONS DE LA PAGE PUBLIQUE (SECURITY DEFINER, search_path figé, tout nom qualifié) ═══════════════════════════════════════════════

-- La limite de débit : 60 requêtes par IP en 10 minutes, 100 par jeton en une heure (les robots d'analyse des messageries ouvrent aussi les
-- liens). Le « seau commun » (aucune IP de confiance, `partage:…`) n'a PAS de limite par IP : sinon un seul visiteur fermerait la page à tous.
-- Au-delà de la limite, plus RIEN n'est écrit au journal (sa taille reste bornée). Vrai = trop.
CREATE OR REPLACE FUNCTION complement_public_trop(p_ip text, p_jeton bigint) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT (p_ip IS NOT NULL AND p_ip NOT LIKE 'partage:%' AND (SELECT count(*) FROM public.location_complement_journal
            WHERE ip = p_ip AND le > now() - interval '10 minutes') >= 60)
      OR (p_jeton IS NOT NULL AND (SELECT count(*) FROM public.location_complement_journal
            WHERE jeton_id = p_jeton AND le > now() - interval '1 hour') >= 100)
$$;

-- Lire la demande par l'empreinte du jeton : l'instantané public et les clés demandées, si le jeton est valide. Toute lecture est journalisée
-- (p_pour : 'ouverture' = la page affichée, 'lecture_envoi' = la relecture d'un envoi, 'lecture_arret' = la page « ne plus recevoir »,
-- 'lecture_adresse' = le relais d'adresse : suggestions de la Base Adresse Nationale, aucune table métier lue).
-- (05/12/2026) la CIVILITÉ rejoint l'instantané public (la salutation « Bonjour Monsieur Bercier, ») : le type de retour change, la fonction est
-- donc recréée (une fonction seulement, aucune donnée ; ses droits sont redonnés plus bas, comme à la première pose).
DROP FUNCTION IF EXISTS complement_public_lire(bytea, text, text, text);
CREATE OR REPLACE FUNCTION complement_public_lire(p_empreinte bytea, p_pour text, p_ip text, p_agent text)
  RETURNS TABLE (etat text, adresse text, prenom text, nom text, champs text[], civilite text, famille text)
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
  v_ip text := left(p_ip, 64);
  v_agent text := left(p_agent, 300);
  v_etat text;
  v_evt text := CASE WHEN p_pour IN ('lecture_envoi', 'lecture_arret', 'lecture_adresse') THEN p_pour ELSE 'ouverture' END;
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 THEN
    IF NOT public.complement_public_trop(v_ip, NULL) THEN
      INSERT INTO public.location_complement_journal (evenement, resultat, ip, agent) VALUES (v_evt, 'invalide', v_ip, v_agent);
    END IF;
    RETURN QUERY SELECT 'invalide'::text, NULL::text, NULL::text, NULL::text, NULL::text[], NULL::text, NULL::text; RETURN;
  END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF public.complement_public_trop(v_ip, j.id) THEN
    v_etat := 'limite';
  ELSIF j.id IS NULL THEN
    v_etat := 'invalide';
  ELSE
    SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
    -- (05/12/2026) les rappels arrêtés PAR LE PROPRIÉTAIRE : son lien reste valable jusqu'à son échéance (il peut encore compléter son dossier)
    IF j.ferme_le IS NULL AND j.expire_le > now() AND (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN v_etat := 'ok'; ELSE v_etat := 'invalide'; END IF;
  END IF;
  IF v_etat <> 'limite' THEN
    INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent)
      VALUES (CASE WHEN j.id IS NULL THEN NULL ELSE j.demande_id END, j.id, v_evt, v_etat, v_ip, v_agent);
  END IF;
  IF v_etat = 'ok' THEN
    RETURN QUERY SELECT 'ok'::text, d.public_adresse, d.public_prenom, d.public_nom, d.champs, d.public_civilite, d.public_famille;
  ELSE
    RETURN QUERY SELECT 'invalide'::text, NULL::text, NULL::text, NULL::text, NULL::text[], NULL::text, NULL::text;
  END IF;
END $$;

-- Déposer la réponse : jeton revérifié (verrouillé), chaque clé reçue doit figurer dans la demande, réponse INSÉRÉE en attente, jeton fermé.
-- p_sorte : 'reponse' (le formulaire) ou 'arret' (« Ne plus recevoir ces rappels »). Rend 'ok', 'invalide' ou 'refus'.
CREATE OR REPLACE FUNCTION complement_public_deposer(p_empreinte bytea, p_sorte text, p_valeurs jsonb, p_commentaire text, p_ip text, p_agent text)
  RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
  v_ip text := left(p_ip, 64);
  v_agent text := left(p_agent, 300);
  v_intrus text[];
  v_evt text := CASE WHEN p_sorte = 'arret' THEN 'arret' ELSE 'envoi' END;
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 OR p_sorte IS NULL OR p_sorte NOT IN ('reponse', 'arret') THEN
    IF NOT public.complement_public_trop(v_ip, NULL) THEN
      INSERT INTO public.location_complement_journal (evenement, resultat, ip, agent) VALUES (v_evt, 'invalide', v_ip, v_agent);
    END IF;
    RETURN 'invalide';
  END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte FOR UPDATE;
  IF public.complement_public_trop(v_ip, j.id) THEN
    RETURN 'invalide';
  END IF;
  IF j.id IS NOT NULL THEN SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id; END IF;
  IF j.id IS NULL OR j.ferme_le IS NOT NULL OR j.expire_le <= now() OR NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN
    INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent)
      VALUES (CASE WHEN j.id IS NULL THEN NULL ELSE j.demande_id END, j.id, v_evt, 'invalide', v_ip, v_agent);
    RETURN 'invalide';
  END IF;
  IF p_sorte = 'reponse' THEN
    IF p_valeurs IS NULL OR jsonb_typeof(p_valeurs) <> 'object' OR length(p_valeurs::text) > 32000
       OR (p_commentaire IS NOT NULL AND length(p_commentaire) > 4000) THEN
      INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent)
        VALUES (j.demande_id, j.id, 'envoi', 'refus_forme', v_ip, v_agent);
      RETURN 'refus';
    END IF;
    SELECT array_agg(k) INTO v_intrus FROM jsonb_object_keys(p_valeurs) AS k WHERE NOT (k = ANY (d.champs));
    IF v_intrus IS NOT NULL THEN
      INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent, detail)
        VALUES (j.demande_id, j.id, 'envoi', 'refus_champ', v_ip, v_agent,
                jsonb_build_object('cles', (SELECT jsonb_agg(left(x, 40)) FROM unnest(v_intrus[1:20]) AS x)));
      RETURN 'refus';
    END IF;
  END IF;
  INSERT INTO public.location_complement_reponse (demande_id, jeton_id, sorte, valeurs, commentaire, ip, agent)
    VALUES (j.demande_id, j.id, p_sorte, CASE WHEN p_sorte = 'reponse' THEN p_valeurs ELSE '{}'::jsonb END,
            CASE WHEN p_sorte = 'reponse' THEN NULLIF(btrim(p_commentaire), '') END, v_ip, v_agent);
  -- TOUS les liens encore ouverts de la demande se ferment (chaque relance porte le sien) : une seule réponse, jamais un rejeu par un ancien mail.
  -- (05/12/2026) l'ARRÊT DES RAPPELS ne ferme plus rien : le lien de saisie reste valable jusqu'à son échéance normale
  IF p_sorte = 'reponse' THEN
    UPDATE public.location_complement_jeton SET ferme_le = now(), ferme_motif = 'reponse'
      WHERE demande_id = j.demande_id AND ferme_le IS NULL;
  END IF;
  INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent)
    VALUES (j.demande_id, j.id, v_evt, 'ok', v_ip, v_agent);
  RETURN 'ok';
END $$;

-- La trace d'un refus décidé AVANT la base (CSRF, robot, forme, taille, champ inconnu) : seulement des mots d'une liste fermée.
CREATE OR REPLACE FUNCTION complement_public_journaliser(p_empreinte bytea, p_evenement text, p_resultat text, p_ip text, p_agent text)
  RETURNS void
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
BEGIN
  IF p_evenement NOT IN ('ouverture', 'envoi', 'arret') OR p_resultat NOT IN ('refus_csrf', 'refus_robot', 'refus_forme', 'refus_taille', 'refus_champ', 'refus_valeur', 'invalide') THEN
    RETURN;
  END IF;
  IF p_empreinte IS NOT NULL AND length(p_empreinte) = 32 THEN
    SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  END IF;
  IF public.complement_public_trop(left(p_ip, 64), j.id) THEN RETURN; END IF;
  INSERT INTO public.location_complement_journal (demande_id, jeton_id, evenement, resultat, ip, agent)
    VALUES (CASE WHEN j.id IS NULL THEN NULL ELSE j.demande_id END, j.id, p_evenement, p_resultat, left(p_ip, 64), left(p_agent, 300));
END $$;

REVOKE ALL ON FUNCTION complement_public_trop(text, bigint) FROM PUBLIC;
-- (05/12/2026) « Ne plus recevoir ces rappels » : les rubriques ENCORE MANQUANTES de la demande (ni reçues, ni proposées, ni complétées par l'agence), pour la
-- page de confirmation — les CLÉS seulement (la page n'en montre que les intitulés). Jeton revérifié comme pour la page ; rien d'autre n'est rendu.
CREATE OR REPLACE FUNCTION complement_public_manquants(p_empreinte bytea)
  RETURNS text[]
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  j public.location_complement_jeton%ROWTYPE;
  d public.location_complement_demande%ROWTYPE;
  r text[];
BEGIN
  IF p_empreinte IS NULL OR length(p_empreinte) <> 32 THEN RETURN NULL; END IF;
  SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;
  IF j.id IS NULL OR j.ferme_le IS NOT NULL OR j.expire_le <= now() THEN RETURN NULL; END IF;
  SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id;
  IF NOT (d.statut IN ('en_attente', 'retour_partiel') OR (d.statut = 'arretee' AND d.motif_arret = 'refus_relances')) THEN RETURN NULL; END IF;
  SELECT coalesce(array_agg(k ORDER BY o), ARRAY[]::text[]) INTO r FROM unnest(d.champs) WITH ORDINALITY AS u(k, o)
   WHERE NOT EXISTS (SELECT 1 FROM public.location_complement_champ c WHERE c.demande_id = d.id AND c.cle = u.k AND c.etat IN ('recu', 'propose', 'rempli_agence', 'retire'));
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION complement_public_manquants(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION complement_public_lire(bytea, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION complement_public_deposer(bytea, text, jsonb, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION complement_public_journaliser(bytea, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION location_complement_journal_immuable() FROM PUBLIC;
REVOKE ALL ON FUNCTION location_complement_commentaire_immuable() FROM PUBLIC;

-- ══ LE RÔLE DÉDIÉ ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement') THEN
    IF (SELECT rolsuper OR rolcreaterole FROM pg_roles WHERE rolname = current_user) THEN
      -- Sans mot de passe : là où l'accès exige un mot de passe, l'administrateur en pose un (ALTER ROLE … PASSWORD) — jamais écrit ici.
      CREATE ROLE svav_complement LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 20;
    ELSE
      RAISE NOTICE 'svav_complement : rôle absent et non créable par %. Le créer en administrateur (docs/COMPLEMENT_PROPRIETAIRE.md § 9), puis rejouer cette migration. La page publique reste neutre en attendant.', current_user;
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'svav_complement') THEN
    IF (SELECT rolsuper OR rolcreaterole FROM pg_roles WHERE rolname = current_user) THEN
      EXECUTE 'ALTER ROLE svav_complement SET statement_timeout = ''5s''';
    END IF;
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_lire(bytea, text, text, text) TO svav_complement';
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_deposer(bytea, text, jsonb, text, text, text) TO svav_complement';
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_journaliser(bytea, text, text, text, text) TO svav_complement';
    EXECUTE 'GRANT EXECUTE ON FUNCTION complement_public_manquants(bytea) TO svav_complement';
  END IF;
END $$;
