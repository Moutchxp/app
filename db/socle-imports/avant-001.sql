-- ══ SOCLE DES IMPORTS — la STRUCTURE (aucune donnée) des tables que les outils d'import créent et qu'AUCUNE migration ne crée ══════════════════════════
-- (Arno, 06/12/2026) Lu par `scripts/verif-migrations.ts` AVANT la migration 001, sur une base vide JETABLE seulement : sur les vraies bases, ces tables
-- existent parce que les imports les ont créées (BD TOPO : batiment, bdtopo_* ; BAN : adresse_ban ; cadastre : parcelle ; BDNB ; monuments ; LiDAR :
-- mns_lidar_brut, mnt_lidar_brut — structure seulement, jamais une tuile). Ce N'EST PAS une migration : il n'est jamais appliqué ailleurs.
-- Produit le 06/12/2026 par `pg_dump --schema-only --no-owner --no-privileges --no-comments -t <table>…` sur la recette (lecture seule).
-- À régénérer si un import ajoute une table dont une migration dépend (le rejeu le dira : « relation … does not exist »).
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_raster;

--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: adresse_ban; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.adresse_ban (
    fid integer NOT NULL,
    cleabs character varying(24),
    date_creation timestamp with time zone,
    date_modification timestamp with time zone,
    date_d_apparition date,
    date_de_confirmation date,
    numero integer,
    suffixe character varying,
    identifiant_voie character varying,
    nom_voie character varying,
    insee_commune character varying,
    nom_commune character varying,
    insee_commune_deleguee character varying,
    nom_commune_deleguee character varying,
    type_position character varying,
    lieu_dit character varying,
    source_adresse character varying,
    certification_commune boolean,
    parcelles_cadastrales character varying,
    identifiant_adresse character varying,
    cle_d_interoperabilite character varying,
    geom public.geometry(Point,2154)
);


--
-- Name: adresse_ban_fid_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.adresse_ban_fid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: adresse_ban_fid_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.adresse_ban_fid_seq OWNED BY public.adresse_ban.fid;


--
-- Name: batiment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.batiment (
    fid integer NOT NULL,
    cleabs character varying(24),
    nature character varying,
    usage_1 character varying,
    usage_2 character varying,
    construction_legere boolean,
    etat_de_l_objet character varying,
    date_creation timestamp with time zone,
    date_modification timestamp with time zone,
    date_d_apparition date,
    date_de_confirmation date,
    sources character varying,
    identifiants_sources character varying,
    methode_d_acquisition_planimetrique character varying,
    methode_d_acquisition_altimetrique character varying,
    precision_planimetrique double precision,
    precision_altimetrique double precision,
    nombre_de_logements integer,
    nombre_d_etages integer,
    materiaux_des_murs character varying,
    materiaux_de_la_toiture character varying,
    hauteur double precision,
    altitude_minimale_sol double precision,
    altitude_minimale_toit double precision,
    altitude_maximale_toit double precision,
    altitude_maximale_sol double precision,
    origine_du_batiment character varying,
    appariement_fichiers_fonciers character varying,
    identifiants_rnb character varying,
    geom public.geometry(MultiPolygonZ,2154)
);


--
-- Name: batiment_fid_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.batiment_fid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: batiment_fid_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.batiment_fid_seq OWNED BY public.batiment.fid;


--
-- Name: bdnb_annee_batiment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bdnb_annee_batiment (
    cleabs character varying NOT NULL,
    annee_construction integer,
    source text
);


--
-- Name: bdtopo_eau_plan; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bdtopo_eau_plan (
    fid integer NOT NULL,
    cleabs character varying(24),
    code_hydrographique character varying,
    nature character varying,
    toponyme character varying,
    statut_du_toponyme character varying,
    importance character varying,
    date_creation timestamp with time zone,
    date_modification timestamp with time zone,
    date_d_apparition date,
    date_de_confirmation date,
    sources character varying,
    identifiants_sources character varying,
    statut character varying,
    influence_de_la_maree boolean,
    caractere_permanent boolean,
    altitude_moyenne double precision,
    referentiel_de_l_altitude_moyenne character varying,
    mode_d_obtention_de_l_altitude_moy character varying,
    precision_de_l_altitude_moyenne character varying,
    hauteur_d_eau_maximale double precision,
    mode_d_obtention_de_la_hauteur character varying,
    commentaire_sur_l_objet_hydro character varying,
    geom public.geometry(MultiPolygon,2154)
);


--
-- Name: bdtopo_eau_plan_fid_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.bdtopo_eau_plan_fid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: bdtopo_eau_plan_fid_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.bdtopo_eau_plan_fid_seq OWNED BY public.bdtopo_eau_plan.fid;


--
-- Name: bdtopo_eau_surface; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bdtopo_eau_surface (
    fid integer NOT NULL,
    cleabs character varying(24),
    code_hydrographique character varying,
    code_du_pays character varying,
    nature character varying,
    position_par_rapport_au_sol character varying,
    etat_de_l_objet character varying,
    date_creation timestamp with time zone,
    date_modification timestamp with time zone,
    date_d_apparition date,
    date_de_confirmation date,
    sources character varying,
    identifiants_sources character varying,
    methode_d_acquisition_planimetrique character varying,
    precision_planimetrique double precision,
    methode_d_acquisition_altimetrique character varying,
    precision_altimetrique double precision,
    mode_d_obtention_des_coordonnees character varying,
    mode_d_obtention_de_l_altitude character varying,
    statut character varying,
    persistance character varying,
    salinite boolean,
    origine character varying,
    commentaire_sur_l_objet_hydro character varying,
    liens_vers_plan_d_eau character varying,
    liens_vers_cours_d_eau character varying,
    lien_vers_entite_de_transition character varying(24),
    cpx_toponyme_de_plan_d_eau character varying,
    cpx_toponyme_de_cours_d_eau character varying,
    cpx_toponyme_d_entite_de_transition character varying,
    geom public.geometry(MultiPolygonZ,2154)
);


--
-- Name: bdtopo_eau_surface_fid_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.bdtopo_eau_surface_fid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: bdtopo_eau_surface_fid_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.bdtopo_eau_surface_fid_seq OWNED BY public.bdtopo_eau_surface.fid;


--
-- Name: bdtopo_next_batiment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bdtopo_next_batiment (
    fid integer NOT NULL,
    cleabs character varying(24),
    date_creation timestamp with time zone,
    date_modification timestamp with time zone,
    hauteur double precision,
    altitude_maximale_toit double precision,
    nombre_d_etages integer
);


--
-- Name: bdtopo_next_batiment_fid_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.bdtopo_next_batiment_fid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: bdtopo_next_batiment_fid_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.bdtopo_next_batiment_fid_seq OWNED BY public.bdtopo_next_batiment.fid;


--
-- Name: bdtopo_vegetation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bdtopo_vegetation (
    fid integer NOT NULL,
    cleabs character varying,
    date_d_apparition date,
    date_de_confirmation date,
    methode_d_acquisition_planimetrique character varying,
    precision_planimetrique double precision,
    nature character varying,
    sources character varying,
    identifiants_sources character varying,
    date_creation timestamp with time zone,
    date_modification timestamp with time zone,
    geom public.geometry(MultiPolygon,2154)
);


--
-- Name: bdtopo_vegetation_fid_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.bdtopo_vegetation_fid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: bdtopo_vegetation_fid_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.bdtopo_vegetation_fid_seq OWNED BY public.bdtopo_vegetation.fid;


--
-- Name: deno_affichage; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deno_affichage (
    deno text NOT NULL,
    affichable boolean NOT NULL
);


--
-- Name: inventaire_general; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventaire_general (
    id bigint NOT NULL,
    ref text NOT NULL,
    deno text,
    nom text,
    commune_insee text,
    datation text,
    adresse text,
    cada_ref text,
    statut text DEFAULT 'bati_patrimonial'::text NOT NULL,
    cleabs text,
    mode_rattachement text,
    dist_m numeric,
    desamb_serree boolean DEFAULT false NOT NULL,
    badge_actif boolean DEFAULT true NOT NULL,
    geom_point public.geometry(Point,2154)
);


--
-- Name: inventaire_general_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.inventaire_general ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.inventaire_general_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: mns_lidar_brut; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mns_lidar_brut (
    rid integer NOT NULL,
    rast public.raster,
    CONSTRAINT enforce_height_rast CHECK ((public.st_height(rast) = ANY (ARRAY[256, 208]))),
    CONSTRAINT enforce_nodata_values_rast CHECK ((public._raster_constraint_nodata_values(rast) = '{-9999.0000000000}'::numeric[])),
    CONSTRAINT enforce_num_bands_rast CHECK ((public.st_numbands(rast) = 1)),
    CONSTRAINT enforce_out_db_rast CHECK ((public._raster_constraint_out_db(rast) = '{f}'::boolean[])),
    CONSTRAINT enforce_pixel_types_rast CHECK ((public._raster_constraint_pixel_types(rast) = '{32BF}'::text[])),
    CONSTRAINT enforce_same_alignment_rast CHECK (public.st_samealignment(rast, '0100000000000000000000E03F000000000000E0BF00000080DFB623410000001008335A41000000000000000000000000000000006A08000001000100'::public.raster)),
    CONSTRAINT enforce_scalex_rast CHECK ((round((public.st_scalex(rast))::numeric, 10) = round(0.5, 10))),
    CONSTRAINT enforce_scaley_rast CHECK ((round((public.st_scaley(rast))::numeric, 10) = round('-0.5'::numeric, 10))),
    CONSTRAINT enforce_srid_rast CHECK ((public.st_srid(rast) = 2154)),
    CONSTRAINT enforce_width_rast CHECK ((public.st_width(rast) = ANY (ARRAY[256, 208])))
);


--
-- Name: mns_lidar_brut_rid_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.mns_lidar_brut_rid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: mns_lidar_brut_rid_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.mns_lidar_brut_rid_seq OWNED BY public.mns_lidar_brut.rid;


--
-- Name: mnt_lidar_brut; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mnt_lidar_brut (
    rid integer NOT NULL,
    rast public.raster,
    CONSTRAINT enforce_height_rast CHECK ((public.st_height(rast) = ANY (ARRAY[256, 208]))),
    CONSTRAINT enforce_nodata_values_rast CHECK ((public._raster_constraint_nodata_values(rast) = '{-9999.0000000000}'::numeric[])),
    CONSTRAINT enforce_num_bands_rast CHECK ((public.st_numbands(rast) = 1)),
    CONSTRAINT enforce_out_db_rast CHECK ((public._raster_constraint_out_db(rast) = '{f}'::boolean[])),
    CONSTRAINT enforce_pixel_types_rast CHECK ((public._raster_constraint_pixel_types(rast) = '{32BF}'::text[])),
    CONSTRAINT enforce_same_alignment_rast CHECK (public.st_samealignment(rast, '0100000000000000000000E03F000000000000E0BF00000080DFB623410000001008335A41000000000000000000000000000000006A08000001000100'::public.raster)),
    CONSTRAINT enforce_scalex_rast CHECK ((round((public.st_scalex(rast))::numeric, 10) = round(0.5, 10))),
    CONSTRAINT enforce_scaley_rast CHECK ((round((public.st_scaley(rast))::numeric, 10) = round('-0.5'::numeric, 10))),
    CONSTRAINT enforce_srid_rast CHECK ((public.st_srid(rast) = 2154)),
    CONSTRAINT enforce_width_rast CHECK ((public.st_width(rast) = ANY (ARRAY[256, 208])))
);


--
-- Name: mnt_lidar_brut_rid_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.mnt_lidar_brut_rid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: mnt_lidar_brut_rid_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.mnt_lidar_brut_rid_seq OWNED BY public.mnt_lidar_brut.rid;


--
-- Name: monument_emblematique_batiment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.monument_emblematique_batiment (
    monument_id bigint NOT NULL,
    cleabs text NOT NULL,
    source text NOT NULL,
    dist_m numeric,
    created timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT monument_emblematique_batiment_source_check CHECK ((source = ANY (ARRAY['auto'::text, 'manuel'::text])))
);


--
-- Name: monuments_emblematiques; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.monuments_emblematiques (
    id bigint NOT NULL,
    code text NOT NULL,
    nom text,
    geom_point public.geometry(Point,2154),
    actif boolean DEFAULT true NOT NULL
);


--
-- Name: monuments_emblematiques_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.monuments_emblematiques ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.monuments_emblematiques_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: monuments_historiques; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.monuments_historiques (
    id bigint NOT NULL,
    ref text,
    tico text,
    deno text,
    statut text NOT NULL,
    geom public.geometry(Point,2154),
    cleabs character varying(24)
);


--
-- Name: monuments_historiques_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.monuments_historiques_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: monuments_historiques_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.monuments_historiques_id_seq OWNED BY public.monuments_historiques.id;


--
-- Name: parcelle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.parcelle (
    fid integer NOT NULL,
    id character varying,
    commune character varying,
    prefixe character varying,
    section character varying,
    numero character varying,
    contenance integer,
    arpente boolean,
    created date,
    updated date,
    geom public.geometry(MultiPolygon,2154)
);


--
-- Name: parcelle_fid_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.parcelle_fid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: parcelle_fid_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.parcelle_fid_seq OWNED BY public.parcelle.fid;


--
-- Name: parcs_jardins_92; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.parcs_jardins_92 (
    id text NOT NULL,
    nom text,
    categlib text,
    surftotha numeric,
    dateouvert text,
    geom public.geometry(MultiPolygon,2154)
);


--
-- Name: adresse_ban fid; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.adresse_ban ALTER COLUMN fid SET DEFAULT nextval('public.adresse_ban_fid_seq'::regclass);


--
-- Name: batiment fid; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batiment ALTER COLUMN fid SET DEFAULT nextval('public.batiment_fid_seq'::regclass);


--
-- Name: bdtopo_eau_plan fid; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bdtopo_eau_plan ALTER COLUMN fid SET DEFAULT nextval('public.bdtopo_eau_plan_fid_seq'::regclass);


--
-- Name: bdtopo_eau_surface fid; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bdtopo_eau_surface ALTER COLUMN fid SET DEFAULT nextval('public.bdtopo_eau_surface_fid_seq'::regclass);


--
-- Name: bdtopo_next_batiment fid; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bdtopo_next_batiment ALTER COLUMN fid SET DEFAULT nextval('public.bdtopo_next_batiment_fid_seq'::regclass);


--
-- Name: bdtopo_vegetation fid; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bdtopo_vegetation ALTER COLUMN fid SET DEFAULT nextval('public.bdtopo_vegetation_fid_seq'::regclass);


--
-- Name: mns_lidar_brut rid; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mns_lidar_brut ALTER COLUMN rid SET DEFAULT nextval('public.mns_lidar_brut_rid_seq'::regclass);


--
-- Name: mnt_lidar_brut rid; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mnt_lidar_brut ALTER COLUMN rid SET DEFAULT nextval('public.mnt_lidar_brut_rid_seq'::regclass);


--
-- Name: monuments_historiques id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monuments_historiques ALTER COLUMN id SET DEFAULT nextval('public.monuments_historiques_id_seq'::regclass);


--
-- Name: parcelle fid; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.parcelle ALTER COLUMN fid SET DEFAULT nextval('public.parcelle_fid_seq'::regclass);


--
-- Name: adresse_ban adresse_ban_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.adresse_ban
    ADD CONSTRAINT adresse_ban_pkey PRIMARY KEY (fid);


--
-- Name: batiment batiment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batiment
    ADD CONSTRAINT batiment_pkey PRIMARY KEY (fid);


--
-- Name: bdnb_annee_batiment bdnb_annee_batiment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bdnb_annee_batiment
    ADD CONSTRAINT bdnb_annee_batiment_pkey PRIMARY KEY (cleabs);


--
-- Name: bdtopo_eau_plan bdtopo_eau_plan_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bdtopo_eau_plan
    ADD CONSTRAINT bdtopo_eau_plan_pkey PRIMARY KEY (fid);


--
-- Name: bdtopo_eau_surface bdtopo_eau_surface_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bdtopo_eau_surface
    ADD CONSTRAINT bdtopo_eau_surface_pkey PRIMARY KEY (fid);


--
-- Name: bdtopo_next_batiment bdtopo_next_batiment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bdtopo_next_batiment
    ADD CONSTRAINT bdtopo_next_batiment_pkey PRIMARY KEY (fid);


--
-- Name: bdtopo_vegetation bdtopo_vegetation_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bdtopo_vegetation
    ADD CONSTRAINT bdtopo_vegetation_pkey PRIMARY KEY (fid);


--
-- Name: deno_affichage deno_affichage_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deno_affichage
    ADD CONSTRAINT deno_affichage_pkey PRIMARY KEY (deno);


--
-- Name: inventaire_general inventaire_general_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventaire_general
    ADD CONSTRAINT inventaire_general_pkey PRIMARY KEY (id);


--
-- Name: inventaire_general inventaire_general_ref_cleabs_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventaire_general
    ADD CONSTRAINT inventaire_general_ref_cleabs_key UNIQUE (ref, cleabs);


--
-- Name: mns_lidar_brut mns_lidar_brut_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mns_lidar_brut
    ADD CONSTRAINT mns_lidar_brut_pkey PRIMARY KEY (rid);


--
-- Name: mnt_lidar_brut mnt_lidar_brut_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mnt_lidar_brut
    ADD CONSTRAINT mnt_lidar_brut_pkey PRIMARY KEY (rid);


--
-- Name: monument_emblematique_batiment monument_emblematique_batiment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monument_emblematique_batiment
    ADD CONSTRAINT monument_emblematique_batiment_pkey PRIMARY KEY (monument_id, cleabs);


--
-- Name: monuments_emblematiques monuments_emblematiques_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monuments_emblematiques
    ADD CONSTRAINT monuments_emblematiques_code_key UNIQUE (code);


--
-- Name: monuments_emblematiques monuments_emblematiques_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monuments_emblematiques
    ADD CONSTRAINT monuments_emblematiques_pkey PRIMARY KEY (id);


--
-- Name: monuments_historiques monuments_historiques_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monuments_historiques
    ADD CONSTRAINT monuments_historiques_pkey PRIMARY KEY (id);


--
-- Name: parcelle parcelle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.parcelle
    ADD CONSTRAINT parcelle_pkey PRIMARY KEY (fid);


--
-- Name: parcs_jardins_92 parcs_jardins_92_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.parcs_jardins_92
    ADD CONSTRAINT parcs_jardins_92_pkey PRIMARY KEY (id);


--
-- Name: adresse_ban_fraicheur; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX adresse_ban_fraicheur ON public.adresse_ban USING btree ("left"((insee_commune)::text, 2), date_modification);


--
-- Name: adresse_ban_geom_geom_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX adresse_ban_geom_geom_idx ON public.adresse_ban USING gist (geom);


--
-- Name: batiment_cleabs_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX batiment_cleabs_idx ON public.batiment USING btree (cleabs);


--
-- Name: batiment_geom_geom_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX batiment_geom_geom_idx ON public.batiment USING gist (geom);


--
-- Name: bdtopo_eau_plan_geom_geom_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bdtopo_eau_plan_geom_geom_idx ON public.bdtopo_eau_plan USING gist (geom);


--
-- Name: bdtopo_eau_surface_geom_geom_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bdtopo_eau_surface_geom_geom_idx ON public.bdtopo_eau_surface USING gist (geom);


--
-- Name: bdtopo_vegetation_geom_geom_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX bdtopo_vegetation_geom_geom_idx ON public.bdtopo_vegetation USING gist (geom);


--
-- Name: inventaire_general_cleabs_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventaire_general_cleabs_idx ON public.inventaire_general USING btree (cleabs);


--
-- Name: me_geom_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX me_geom_idx ON public.monuments_emblematiques USING gist (geom_point);


--
-- Name: meb_cleabs_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX meb_cleabs_idx ON public.monument_emblematique_batiment USING btree (cleabs);


--
-- Name: meb_monument_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX meb_monument_idx ON public.monument_emblematique_batiment USING btree (monument_id);


--
-- Name: mns_lidar_brut_st_convexhull_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mns_lidar_brut_st_convexhull_idx ON public.mns_lidar_brut USING gist (public.st_convexhull(rast));


--
-- Name: mnt_lidar_brut_st_convexhull_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mnt_lidar_brut_st_convexhull_idx ON public.mnt_lidar_brut USING gist (public.st_convexhull(rast));


--
-- Name: monuments_historiques_cleabs_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX monuments_historiques_cleabs_idx ON public.monuments_historiques USING btree (cleabs);


--
-- Name: monuments_historiques_geom_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX monuments_historiques_geom_idx ON public.monuments_historiques USING gist (geom);


--
-- Name: parcelle_geom_geom_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX parcelle_geom_geom_idx ON public.parcelle USING gist (geom);


--
-- Name: parcelle_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX parcelle_id_idx ON public.parcelle USING btree (id);


--
-- Name: parcs_jardins_92_geom_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX parcs_jardins_92_geom_idx ON public.parcs_jardins_92 USING gist (geom);


--
-- Name: monument_emblematique_batiment monument_emblematique_batiment_monument_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monument_emblematique_batiment
    ADD CONSTRAINT monument_emblematique_batiment_monument_id_fkey FOREIGN KEY (monument_id) REFERENCES public.monuments_emblematiques(id);


--
-- PostgreSQL database dump complete
--


