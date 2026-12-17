'use client';

import { LienRetour } from '../_composants/NavigationRetour';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { ecrireEtatModale, lireEtatModale, OUTILS_SUIVI, PARAM_LISTE, PARAM_MODALE, PARAM_PAGE, PARAM_SUIVI, useRechercheAdresse } from './etatModaleParametres';
import { adresseSuivis, type AdresseSuivi } from './parametresAdresse';
import type { ListeDestinataires } from './parametresAdresse';
import { DELAI_MAX_MOIS, DELAI_MIN_MOIS, dureeMois, verifierDelai } from '../../../../lib/gestion/finGestion';
import { verifierContactGestion } from '../../../../lib/location/complement/contactGestion';
import { memeReglage, TITRE_ENVOI_DECOMPTE, verifierReglageEnvoiDecompte } from '../../../../lib/location/complement/envoiDecompte';
import { usePathname } from 'next/navigation';
import { verifierDestinataires, type Destinataire } from '../../../../lib/location/mailNouvelleLocation';
import { refusVersionBareme, type VersionBareme } from '../../../../lib/location/honorairesProprietaire';
import { erreurLigne } from './EnvoiAdhocMonga';
import { CSS_ONGLETS_SUIVI, OngletApporteurs, OngletCommissions } from './OngletsSuivi';
import { OngletSuivis, PiedSuivisCtx, type EtatPiedSuivis } from './ParametresSuivis';
import { CSS_INDICES, OngletIndices } from './IndicesLoyers';

/**
 * ══ 🔴🔴 LOCATION — L'ESPACE DE CONFIGURATION (roue crantée) (Arno, 21/10/2026) ═════════════════════════════════════════════
 * Sur la page d'ACCUEIL du module Location seulement, une icône roue crantée dans la barre blanche du haut, sous le lien rouge
 * « Déconnexion » (libellé accessible « Paramètres Location », cible ≥ 44 px), visible des ADMINISTRATEURS uniquement. Au clic :
 * une modale à deux onglets, plein écran au téléphone, « Enregistrer » / « Annuler » en bas à droite.
 *   · « Destinataires du mail » : la liste par défaut du mail « Nouvelle location » — modifier, supprimer, « + Ajouter »,
 *     réordonner, contrôle du format ; la personne qui envoie reçoit toujours une copie d'office ;
 *   · « Barèmes d'honoraires » : les tarifs au m² (zone très tendue, zone tendue, autres zones, état des lieux). 🔴 « Enregistrer »
 *     crée une NOUVELLE VERSION (« Applicable à partir du », aujourd'hui par défaut, jamais antérieure à la précédente) ; une
 *     version utilisée par un bail ne se modifie pas ; une version FUTURE jamais utilisée se corrige ; l'historique est affiché.
 * Le serveur (`/api/admin/location/parametres`) relit le rôle à chaque appel et applique les mêmes règles ; le verrou est en base.
 */

const API = '/api/admin/location/parametres';
export const ACCUEIL_LOCATION = '/admin/location';

interface Parametres {
  archivage?: { mois: number; disponible: boolean };
  destinataires: Destinataire[]; destinatairesSaisis: { le: string; par: string } | null;
  versions: VersionBareme[]; aujourdhui: string; manquantes: string[];
  /** 🔴 426 — la date de bascule de la règle des annexes (lecture seule). */
  basculeAnnexes?: string | null;
  /** 🔴 Arno (05/11/2026, 460) — les trois listes ; `parSorte` : la 460 est appliquée. */
  listes?: Record<SorteListe, { liste: Destinataire[]; saisis: { le: string; par: string } | null }>;
  parSorte?: boolean;
  /** 🔴🔴 (Arno, 15/12/2026) les coordonnées de la gestion montrées au propriétaire (complément ; 561) */
  contactGestion?: { telephone: string | null; email: string | null; emailParDefaut: string | null; saisi: { le: string; par: string } | null; disponible: boolean };
  /** 🔴🔴 (Arno, 15/12/2026) l'envoi du décompte de charges reçu d'un propriétaire : automatique ou manuel, et ses destinataires (568) */
  envoiDecompte?: { disponible: boolean; automatique: boolean; destinataires: { nom: string; email: string }[]; saisi: { le: string; par: string } | null };
}
export type Onglet = 'destinataires' | 'baremes' | 'archivage' | 'complement' | 'apporteurs' | 'commissions' | 'indices' | 'entretiens' | 'suivis';
type SorteListe = 'nouvelle_location' | 'preavis' | 'sortie' | 'restitution_vingt';
/**
 * 🔴 Arno (05/11/2026) — les trois SOUS-ONGLETS de « Destinataires mails » : leur liste, leur libellé court, leur aide, et leur valeur
 * dans l'adresse (`&liste=…` ; null = « Nouvelles locations », ouvert par défaut).
 */
export const ONGLETS_DESTINATAIRES: readonly { liste: ListeDestinataires | null; sorte: SorteListe; mot: string; aide: string }[] = [
  { liste: null, sorte: 'nouvelle_location', mot: 'Nouvelles locations',
    aide: 'Les destinataires du mail « Nouvelle location » (bouton « Envoi ADHOC & MONGA »), dans l’ordre d’envoi.' },
  { liste: 'preavis', sorte: 'preavis', mot: 'Préavis',
    aide: 'Les partenaires informés à la validation d’un préavis (mail d’information, avec la copie de l’accusé envoyé aux locataires), dans l’ordre d’envoi. Liste vide : aucun mail partenaire.' },
  { liste: 'sorties', sorte: 'sortie', mot: 'Sorties',
    aide: 'Les partenaires informés à la validation d’une sortie de locataire(s) (récapitulatif de la sortie), dans l’ordre d’envoi. Liste vide : aucun mail partenaire.' },
  // 🔴🔴 Arno (25/11/2026, 22h06) — « après le bouton Sorties ajouter le bouton Restitution des 20 % » (migration 517)
  { liste: 'restitution', sorte: 'restitution_vingt', mot: 'Restitution des 20 %',
    aide: 'Les partenaires à qui l’on peut faire suivre l’information de la restitution des 20 % : ils sont proposés, une case chacun (décochée), dans la fenêtre « Faire restitution ». Liste vide : aucun partenaire proposé.' },
];
const sousOnglet = (l: ListeDestinataires | null) => ONGLETS_DESTINATAIRES.find((x) => x.liste === l) ?? ONGLETS_DESTINATAIRES[0];
/** Arno (22/10/2026, 406) — les onglets du suivi de l'activité enregistrent par leurs propres boutons (une ligne = un geste). */
const ONGLETS_SUIVI: readonly Onglet[] = ['apporteurs', 'commissions', 'indices', 'entretiens', 'suivis'];
interface SaisieBareme { depuis: string; tresTendue: string; tendue: string; autre: string; etatDesLieux: string; source: string }

const dateFr = (iso: string | null | undefined): string => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const virgule = (t: string): string => t.replace('.', ',');
let compteur = 0;

/**
 * Arno (23/10/2026) — l'ANNUAIRE DES APPORTEURS à portée de main : la MÊME modale que la roue, ouverte sur l'onglet « Apporteurs »
 * (création, collègue de rattachement). Un seul écran à maintenir. `rendu` dessine le déclencheur (une brique, un lien).
 */
/**
 * ══ 🔴 Arno (24/10/2026) — L'ÉTAT DE LA MODALE EST DANS L'ADRESSE ═══════════════════════════════════════════════════════════════
 * « On navigue et on valide autant qu'on veut DANS la modale » : son ouverture, son onglet, la carte et le panneau ouverts sont portés
 * par l'URL (`?parametres=apporteurs&apporteur=123&panneau=rattachement`). Un rechargement de la page — quelle qu'en soit la cause
 * (rafraîchissement, « Fast Refresh » du serveur de développement, retour arrière) — la rouvre EXACTEMENT au même endroit. L'adresse
 * est réécrite sur place (`history.replaceState`) : aucune navigation, aucun remontage de la page.
 */
export function OuvrirAnnuaireApporteurs({ rendu, onFerme }: { rendu: (ouvrir: () => void) => ReactNode; onFerme?: () => void }) {
  const recherche = useRechercheAdresse();
  const [local, setLocal] = useState<boolean | null>(null);
  const etat = lireEtatModale(recherche);
  const ouvert = local ?? etat.onglet !== null;
  return (
    <>
      {rendu(() => { setLocal(true); ecrireEtatModale({ [PARAM_MODALE]: 'apporteurs' }); })}
      {ouvert && <ModaleParametresLocation ongletInitial={etat.onglet ?? 'apporteurs'} listeInitiale={etat.liste} suiviInitial={etat.suivi} url
        onFermer={() => { setLocal(false); ecrireEtatModale({ [PARAM_MODALE]: null, [PARAM_LISTE]: null, [PARAM_SUIVI]: null, apporteur: null, panneau: null }); onFerme?.(); }} />}
    </>
  );
}

/** La roue (dans la barre du haut) : rien hors de l'accueil Location, rien pour un compte qui n'est pas administrateur. */
export function RoueParametresLocation({ administrateur }: { administrateur: boolean }) {
  const chemin = usePathname();
  const recherche = useRechercheAdresse();
  const [local, setLocal] = useState<boolean | null>(null);
  if (!administrateur || chemin !== ACCUEIL_LOCATION) return null;
  const etat = lireEtatModale(recherche);
  const ouvert = local ?? etat.onglet !== null;
  return (
    <>
      <style>{CSS_PARAMETRES}</style>
      <button type="button" className="plo-roue" aria-label="Paramètres Location" title="Paramètres Location" onClick={() => { setLocal(true); ecrireEtatModale({ [PARAM_MODALE]: 'destinataires' }); }} data-roue-parametres>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
          <path fill="currentColor" d="M19.14 12.94a7.07 7.07 0 0 0 .05-.94 7.07 7.07 0 0 0-.05-.94l2.03-1.58a.48.48 0 0 0 .12-.62l-1.92-3.32a.48.48 0 0 0-.59-.21l-2.39.96a7 7 0 0 0-1.62-.94l-.36-2.54A.48.48 0 0 0 13.93 2h-3.86a.48.48 0 0 0-.48.41l-.36 2.54a7 7 0 0 0-1.62.94l-2.39-.96a.48.48 0 0 0-.59.21L2.71 8.46a.48.48 0 0 0 .12.62l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.48.48 0 0 0-.12.62l1.92 3.32c.12.22.38.3.59.21l2.39-.96c.5.38 1.04.7 1.62.94l.36 2.54c.04.24.24.41.48.41h3.86c.24 0 .44-.17.48-.41l.36-2.54a7 7 0 0 0 1.62-.94l2.39.96c.22.09.47 0 .59-.21l1.92-3.32a.48.48 0 0 0-.12-.62l-2.03-1.58ZM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7Z" />
        </svg>
      </button>
      {ouvert && <ModaleParametresLocation ongletInitial={etat.onglet ?? 'destinataires'} listeInitiale={etat.liste} suiviInitial={etat.suivi} url
        onFermer={() => { setLocal(false); ecrireEtatModale({ [PARAM_MODALE]: null, [PARAM_LISTE]: null, [PARAM_SUIVI]: null, apporteur: null, panneau: null }); }} />}
    </>
  );
}

export function ModaleParametresLocation({ onFermer, ongletInitial = 'destinataires', listeInitiale = null, suiviInitial = null, url = false, page = false }: { onFermer: () => void; ongletInitial?: Onglet;
  /** 🔴🔴 (Arno, 03/12/2026) le sous-onglet de « Suivis » écrit dans l'adresse (`&suivi=`) ; une ancienne adresse est redirigée (`adresseSuivis`). */
  suiviInitial?: string | null;
  /** 🔴 Arno (05/11/2026) — le sous-onglet de « Destinataires mails » à l'ouverture (`&liste=`) ; null : « Nouvelles locations ». */
  listeInitiale?: ListeDestinataires | null;
  /** L'état (onglet, carte, panneau) suit l'adresse (voir `lireEtatModale`). */
  url?: boolean;
  /**
   * 🔴 Arno (25/10/2026) — EN PAGE (depuis Outils de suivi) plutôt qu'en modale : le MÊME contenu, les mêmes onglets et comportements ;
   * seule l'enveloppe change (ni voile, ni croix ; l'onglet dans `?onglet=`). « Annuler » ramène aux Outils de suivi (`onFermer`).
   */
  page?: boolean }) {
  const titre = useId();
  // 🔴🔴 (Arno, 03/12/2026) « Rappels d'entretien » et « Suivis annuels » ne font plus qu'UN onglet « Suivis » ; les anciennes adresses y mènent
  const versSuivis = adresseSuivis(ongletInitial, suiviInitial);
  const [onglet, setOnglet] = useState<Onglet>(versSuivis !== null ? 'suivis' : ongletInitial);
  const [suivi, setSuivi] = useState<AdresseSuivi>(versSuivis?.suivi ?? 'entretiens');
  useEffect(() => {
    if (versSuivis?.redirige === true && (url || page)) ecrireEtatModale({ [page ? PARAM_PAGE : PARAM_MODALE]: 'suivis', [PARAM_SUIVI]: versSuivis.suivi });
  }, []);
  const [sous, setSous] = useState<ListeDestinataires | null>(listeInitiale);
  /** La liste éditée : celle du sous-onglet ouvert, et seulement dans « Destinataires mails ». */
  const ldDe = (o: Onglet, l: ListeDestinataires | null) => (o === 'destinataires' ? sousOnglet(l) : null);
  const ldCourant = ldDe(onglet, sous);
  const [lu, setLu] = useState<Parametres | null>(null);
  const [lecture, setLecture] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const [liste, setListe] = useState<(Destinataire & { cle: number })[]>([]);
  const [bareme, setBareme] = useState<SaisieBareme | null>(null);
  const [corrigee, setCorrigee] = useState<VersionBareme | null>(null);
  const [motif, setMotif] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  // 🔴🔴 (Arno, 03/12/2026) l'onglet Suivis : « Enregistrer » au pied, à côté d'« Annuler » (la page du suivi en tient l'état)
  const [piedSuivis, setPiedSuivis] = useState<EtatPiedSuivis | null>(null);
  /** Arno (21/10/2026, 405) — le délai d'archivage saisi (mois). */
  const [delai, setDelai] = useState('24');
  /** 🔴🔴 (Arno, 15/12/2026) les coordonnées de la gestion montrées au propriétaire (complément). */
  const [contact, setContact] = useState({ telephone: '', email: '' });
  /** 🔴🔴 (Arno, 15/12/2026, 14h10) l'envoi du décompte : automatique ou manuel, et ses destinataires (une ligne : le nom, l'adresse ; autant qu'on veut). */
  const [envoiDecompte, setEnvoiDecompte] = useState<{ automatique: boolean; lignes: { cle: number; nom: string; email: string }[] }>({ automatique: true, lignes: [] });
  const changerEnvoiDecompte = (f: (e: { automatique: boolean; lignes: { cle: number; nom: string; email: string }[] }) => typeof e): void => {
    setEnvoiDecompte(f); setMotif(null); setInfo(null);
  };
  const fermerRef = useRef<HTMLButtonElement | null>(null);

  const depuisVersion = (v: VersionBareme | undefined, jour: string): SaisieBareme => ({
    depuis: jour, tresTendue: virgule(v?.tresTendue ?? ''), tendue: virgule(v?.tendue ?? ''), autre: virgule(v?.autre ?? ''),
    etatDesLieux: virgule(v?.etatDesLieux ?? ''), source: '',
  });
  useEffect(() => {
    let vivant = true;
    fetch(API, { headers: { Accept: 'application/json' } }).then((r) => r.json()).then((d: { etat?: string; data?: Parametres; message?: string }) => {
      if (!vivant) return;
      if (d.etat !== 'ok' || d.data === undefined) { setLecture(d.message ?? 'Lecture impossible.'); return; }
      setLu(d.data);
      if (d.data.archivage) setDelai(String(d.data.archivage.mois));
      setContact({ telephone: d.data.contactGestion?.telephone ?? '', email: d.data.contactGestion?.email ?? '' });
      setEnvoiDecompte({ automatique: d.data.envoiDecompte?.automatique ?? true,
        lignes: (d.data.envoiDecompte?.destinataires ?? []).map((x) => ({ cle: ++compteur, nom: x.nom, email: x.email })) });
      const ld = ldDe(onglet, sous);
      setListe((ld === null || d.data.listes === undefined ? d.data.destinataires : (d.data.listes[ld.sorte]?.liste ?? [])).map((x) => ({ ...x, cle: ++compteur })));
      // Pré-rempli avec les valeurs de la version EN VIGUEUR aujourd'hui (la plus récente qui a commencé), à la date du jour.
      const enVigueur = d.data.versions.find((v) => v.depuis <= d.data!.aujourdhui) ?? d.data.versions[0];
      setBareme(depuisVersion(enVigueur, d.data.aujourdhui));
      setCorrigee(null);
    }).catch(() => { if (vivant) setLecture('Lecture impossible : le serveur n’a pas répondu.'); });
    return () => { vivant = false; };
  }, [n]);
  useEffect(() => { if (!page) fermerRef.current?.focus(); }, [page]);
  const fermer = useCallback(() => { if (!envoi) onFermer(); }, [envoi, onFermer]);
  /**
   * 🔴 Arno (24/10/2026) — la modale ne se ferme QUE par la croix, le clic en dehors ou « Annuler ». Échap ne ferme que l'élément
   * interne ouvert (une liste, un panneau, un formulaire) : plus jamais la modale. Le clic en dehors : seulement s'il COMMENCE et FINIT
   * hors de la fenêtre (un glisser depuis un champ, une sélection de texte qui déborde, ne ferment rien).
   */
  const clicDehors = useRef(false);

  const erreurs = liste.map((_, i) => erreurLigne(liste, i));
  /** 🔴 Arno (05/11/2026) — changer d'onglet ou de sous-onglet : la liste affichée devient la sienne (une saisie non enregistrée de l'autre est abandonnée). */
  const changerOnglet = (k: Onglet, l: ListeDestinataires | null = null): void => {
    setOnglet(k); setSous(l); setMotif(null); setInfo(null);
    const ld = ldDe(k, l);
    if (ld !== null && lu !== null) setListe((lu.listes === undefined ? (ld.sorte === 'nouvelle_location' ? lu.destinataires : []) : (lu.listes[ld.sorte]?.liste ?? [])).map((x) => ({ ...x, cle: ++compteur })));
  };
  const deplacer = (i: number, sens: -1 | 1): void => {
    setListe((l) => { const j = i + sens; if (j < 0 || j >= l.length) return l; const c = [...l]; [c[i], c[j]] = [c[j], c[i]]; return c; });
    setMotif(null); setInfo(null);
  };
  const refusBareme = lu === null || bareme === null ? null
    : refusVersionBareme({ depuis: bareme.depuis, versions: lu.versions, aujourdhui: lu.aujourdhui, ...(corrigee === null ? {} : { corrigee }) });

  const poster = async (corps: Record<string, unknown>, reussite: string): Promise<void> => {
    setEnvoi(true); setMotif(null); setInfo(null);
    try {
      // 🔴 Arno (24/10/2026) — rester sur place : la modale confirme elle-même (message sous le bouton), sans la fenêtre verte de la tuile
      // (son « Voir la fiche » rechargeait la page et faisait quitter la modale).
      const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' }, body: JSON.stringify(corps) });
      const d = await r.json() as { etat?: string; motif?: string; message?: string };
      if (d.etat === 'ok') { setInfo(reussite); setN((x) => x + 1); return; }
      setMotif(d.etat === 'sans_schema' ? 'Mise à jour de la base à appliquer (migration 395) : rien n’a été enregistré.'
        : d.etat === 'inconnu' ? 'Cette version n’existe plus.' : d.motif ?? d.message ?? 'Enregistrement refusé.');
    } catch {
      setMotif('Enregistrement impossible : le serveur n’a pas répondu. Rien n’a été modifié.');
    } finally {
      setEnvoi(false);
    }
  };
  const enregistrer = async (): Promise<void> => {
    if (onglet === 'complement') {
      const v = verifierContactGestion(contact);
      if (!v.ok) { setMotif(v.motif); return; }
      // 🔴🔴 (Arno, 15/12/2026, 14h10) l'envoi du décompte (automatique ou manuel, les destinataires) : envoyé seulement s'il a changé
      const r = verifierReglageEnvoiDecompte({ automatique: envoiDecompte.automatique, destinataires: envoiDecompte.lignes.map(({ nom, email }) => ({ nom, email })) });
      if (!r.ok) { setMotif(r.motif); return; }
      const avant = lu?.envoiDecompte;
      const change = avant !== undefined && avant.disponible && !memeReglage(r.reglage, { automatique: avant.automatique, destinataires: avant.destinataires });
      await poster({ action: 'complement-contact', telephone: v.telephone ?? '', email: v.email ?? '', ...(change ? { envoiDecompte: r.reglage } : {}) },
        change ? 'Coordonnées et envoi du décompte enregistrés.' : 'Coordonnées enregistrées : la page du propriétaire les montre dès maintenant.');
      return;
    }
    if (onglet === 'archivage') {
      const v = verifierDelai(delai);
      if (!v.ok) { setMotif(v.motif); return; }
      await poster({ action: 'archivage-delai', mois: v.mois }, `Délai d’archivage enregistré : ${dureeMois(v.mois)} après la fin de gestion.`);
      return;
    }
    const ld = ldCourant;
    if (ld !== null) {
      const v = verifierDestinataires(liste.map((x) => ({ adresse: x.adresse, libelle: x.libelle })), { videAutorise: ld.sorte !== 'nouvelle_location' });
      if (!v.ok) { setMotif(v.motif); return; }
      await poster({ action: 'destinataires', liste: v.liste, sorte: ld.sorte }, v.liste.length === 0 ? 'Liste vide enregistrée : aucun mail partenaire ne partira.' : 'Liste des destinataires enregistrée.');
      return;
    }
    if (bareme === null) return;
    if (refusBareme !== null) { setMotif(refusBareme); return; }
    await poster({ action: corrigee === null ? 'bareme' : 'corriger-bareme', ...(corrigee === null ? {} : { id: corrigee.id }), ...bareme },
      corrigee === null ? 'Nouvelle version du barème enregistrée.' : 'Version corrigée.');
  };

  const champBareme = (k: keyof SaisieBareme, mot: string, type: 'date' | 'texte' | 'tarif' = 'tarif') => (
    <label className="plo-champ" data-champ-bareme={k}>
      <span>{mot}</span>
      <span className="plo-saisie">
        <input type={type === 'date' ? 'date' : 'text'} inputMode={type === 'tarif' ? 'decimal' : undefined} value={bareme?.[k] ?? ''}
          onChange={(e) => { const v = e.target.value; setBareme((b) => (b === null ? b : { ...b, [k]: v })); setMotif(null); setInfo(null); }} />
        {type === 'tarif' && <span className="plo-unite">€/m²</span>}
      </span>
    </label>
  );

  const fenetre = (
      <div className={page ? 'plo-fenetre plo-fenetre--page' : 'plo-fenetre'} {...(page ? { 'data-page-parametres': '' } : { role: 'dialog', 'aria-modal': true, 'data-modale-parametres': '' })}
        aria-labelledby={titre}>
        {page ? <h2 id={titre} className="plo-titre-page">Paramètres Location</h2> : (
          <header className="plo-tete">
            <h2 id={titre}>Paramètres Location</h2>
            <button ref={fermerRef} type="button" className="plo-x" aria-label="Fermer" onClick={fermer}>×</button>
          </header>
        )}
        <div className="plo-onglets" role="tablist" aria-label="Paramètres">
          {/* 🔴 Arno (05/11/2026) — UN onglet « Destinataires mails » (ses trois listes en sous-onglets, dans le corps) : la ligne tient sur une ligne. */}
          {([['destinataires', 'Destinataires mails'], ['baremes', 'Barèmes d’honoraires'], ['archivage', 'Archivage des fins de gestion'],
            // 🔴🔴 (Arno, 15/12/2026) les coordonnées de la gestion montrées au propriétaire (page du complément)
            ['complement', 'Complément propriétaire'],
            ['apporteurs', 'Apporteurs'], ['commissions', 'Commissions'], ['indices', 'Indices'],
            // 🔴🔴 (Arno, 03/12/2026) « Fusionner « Rappels d'entretien » et « Suivis annuels » en UN SEUL onglet « Suivis » » : un sous-onglet par suivi, sa page
            //    (lots E3, F1, 21h28 : les interrupteurs, l'aperçu et les journaux d'avant y sont tous)
            ['suivis', 'Suivis']] as const).map(([k, mot]) => (
            <button key={k} type="button" role="tab" aria-selected={onglet === k} className="plo-onglet" data-onglet={k}
              onClick={() => { changerOnglet(k); if (k === 'suivis') setSuivi('entretiens');
                if (url || page) ecrireEtatModale({ [page ? PARAM_PAGE : PARAM_MODALE]: k, [PARAM_LISTE]: null, [PARAM_SUIVI]: k === 'suivis' ? 'entretiens' : null, apporteur: null, panneau: null }); }}>{mot}</button>
          ))}
        </div>
        <div className="plo-corps" role="tabpanel">
          {onglet === 'apporteurs' ? <OngletApporteurs url={url || page} /> : onglet === 'commissions' ? <OngletCommissions /> : onglet === 'indices' ? <OngletIndices /> : onglet === 'suivis' ? <PiedSuivisCtx.Provider value={setPiedSuivis}><OngletSuivis suivi={suivi}
            onSuivi={(x) => { setSuivi(x); if (url || page) ecrireEtatModale({ [page ? PARAM_PAGE : PARAM_MODALE]: 'suivis', [PARAM_SUIVI]: x }); }} /></PiedSuivisCtx.Provider> : lu === null ? <p className="plo-muet" role="status">{lecture ?? 'Lecture…'}</p> : (
            <>
              {lu.manquantes.length > 0 && <p className="plo-alerte" role="status" data-parametres-sans-migration>Mise à jour de la base à appliquer (migration {lu.manquantes.join(', ')}) :
                la configuration se lit, mais rien ne s’enregistre tant qu’elle n’est pas appliquée.</p>}
              {onglet === 'complement' ? (
                <section data-onglet-complement>
                  {/* 🔴🔴 (Arno, 17/12/2026, soir) le téléphone remis sur les pages « informations transmises » et « demande plus active » : la note les nomme */}
                  <p className="plo-note" data-contact-pages>Les coordonnées montrées au propriétaire sur la page de sa demande de complément quand un envoi n’a pas pu aboutir
                    (« Vos informations n’ont pas pu être transmises au service gestion. Réessayez dans quelques minutes, ou contactez-nous : … »), sur la page
                    d’un lien qui a déjà servi (« Merci, vos informations nous ont bien été transmises… ») et sur celle d’une demande qui n’est plus active
                    (« écrivez à … ou appelez le … »).</p>
                  <div className="plo-grille">
                    <label className="plo-champ" data-champ-contact="telephone">Téléphone de la gestion
                      <input type="tel" inputMode="tel" autoComplete="off" maxLength={40} value={contact.telephone}
                        onChange={(e) => { const v = e.target.value; setContact((c) => ({ ...c, telephone: v })); setMotif(null); setInfo(null); }} /></label>
                    <label className="plo-champ" data-champ-contact="email">E-mail de la gestion
                      <input type="email" inputMode="email" autoComplete="off" maxLength={254} value={contact.email} placeholder={lu.contactGestion?.emailParDefaut ?? ''}
                        onChange={(e) => { const v = e.target.value; setContact((c) => ({ ...c, email: v })); setMotif(null); setInfo(null); }} /></label>
                  </div>
                  <p className="plo-muet plo-petit-texte" data-contact-defaut>{`Sans e-mail : l’adresse de la gestion${lu.contactGestion?.emailParDefaut ? ` (${lu.contactGestion.emailParDefaut})` : ''}. Sans téléphone : l’e-mail seul. Chaque enregistrement est gardé (date, auteur) ; le dernier vaut.`}</p>
                  <p className="plo-muet plo-petit-texte" data-contact-saisi>{lu.contactGestion?.saisi
                    ? `Dernier enregistrement le ${dateFr(lu.contactGestion.saisi.le.slice(0, 10))} par ${lu.contactGestion.saisi.par}.`
                    : 'Jamais enregistré : la page montre l’e-mail de la gestion seulement.'}</p>
                  {lu.contactGestion?.disponible === false && <p className="plo-alerte" role="status">Mise à jour de la base à appliquer (migration 561) : les coordonnées ne s’enregistrent pas encore.</p>}
                  {/* 🔴🔴 (Arno, 15/12/2026, 14h10) « le bloc […] doit être destiné spécifiquement à la gestion de l'envoi automatique ou non (mettre une option
                      automatique ou non pour l'envoi automatique aux destinataires notifiés, saisis en dessous). […] Pour chaque destinataire mettre 2 champs de
                      saisie l'un à côté de l'autre, le premier pour le nom du destinataire et le second pour l'adresse mail. On peut mettre autant de contacts que
                      l'on veut. » Aucun destinataire n'est écrit dans le code : la liste vient du réglage (568). */}
                  <h3 className="plo-h3" data-envoi-decompte-titre>{TITRE_ENVOI_DECOMPTE}</h3>
                  <p className="plo-note">Le décompte de charges annuel reçu d’un propriétaire part à chaque destinataire ci-dessous — un mail par destinataire, à son
                    nom —, avec le nom des locataires en attente de restitution des 20 %.</p>
                  <fieldset className="plo-modes" data-envoi-decompte-mode={envoiDecompte.automatique ? 'automatique' : 'manuel'}>
                    <legend className="plo-legende">Envoi</legend>
                    <label className="plo-mode"><input type="radio" name="envoi-decompte-mode" checked={envoiDecompte.automatique}
                      onChange={() => changerEnvoiDecompte((e) => ({ ...e, automatique: true }))} data-envoi-decompte-choix="automatique" />
                      <span>Automatique<small>Dès la réception du décompte envoyé par le propriétaire.</small></span></label>
                    <label className="plo-mode"><input type="radio" name="envoi-decompte-mode" checked={!envoiDecompte.automatique}
                      onChange={() => changerEnvoiDecompte((e) => ({ ...e, automatique: false }))} data-envoi-decompte-choix="manuel" />
                      <span>Manuel<small>Rien ne part à la réception : bouton « Envoyer le décompte aux destinataires » sur l’écran Compléments et dans l’historique du bien.</small></span></label>
                  </fieldset>
                  <ul className="plo-liste plo-liste--decompte" data-envoi-decompte-destinataires>
                    {envoiDecompte.lignes.map((l, i) => (
                      <li key={l.cle} data-destinataire-decompte={i}>
                        <label className="plo-champ"><span>Nom</span>
                          <input type="text" autoComplete="off" maxLength={200} value={l.nom} data-destinataire-nom
                            onChange={(e) => { const v = e.target.value; changerEnvoiDecompte((x) => ({ ...x, lignes: x.lignes.map((y) => (y.cle === l.cle ? { ...y, nom: v } : y)) })); }} /></label>
                        <label className="plo-champ"><span>Adresse e-mail</span>
                          <input type="email" inputMode="email" autoComplete="off" maxLength={254} value={l.email} data-destinataire-email
                            onChange={(e) => { const v = e.target.value; changerEnvoiDecompte((x) => ({ ...x, lignes: x.lignes.map((y) => (y.cle === l.cle ? { ...y, email: v } : y)) })); }} /></label>
                        <span className="plo-gestes">
                          <button type="button" className="plo-petit" aria-label={`Retirer ${l.nom.trim() || 'ce destinataire'}`} title="Retirer ce destinataire"
                            onClick={() => changerEnvoiDecompte((x) => ({ ...x, lignes: x.lignes.filter((y) => y.cle !== l.cle) }))} data-retirer-destinataire>×</button>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <button type="button" className="svv-btn svv-btn-outline gst-btn plo-ajout"
                    onClick={() => changerEnvoiDecompte((x) => ({ ...x, lignes: [...x.lignes, { cle: ++compteur, nom: '', email: '' }] }))} data-ajouter-destinataire>+ Ajouter un destinataire</button>
                  {envoiDecompte.lignes.length === 0 && <p className="plo-alerte" role="status" data-envoi-decompte-aucun>Aucun destinataire : le décompte ne partira à personne.</p>}
                  <p className="plo-muet plo-petit-texte" data-envoi-decompte-saisi>{lu.envoiDecompte?.saisi
                    ? `Dernier enregistrement le ${dateFr(lu.envoiDecompte.saisi.le.slice(0, 10))} par ${lu.envoiDecompte.saisi.par}.` : 'Jamais enregistré.'}
                    {' '}Chaque enregistrement est gardé (date, auteur, réglage d’avant) ; le dernier vaut.</p>
                  {lu.envoiDecompte?.disponible === false && <p className="plo-alerte" role="status">Mise à jour de la base à appliquer (migration 568) : l’envoi du décompte ne s’enregistre pas encore.</p>}
                </section>
              ) : onglet === 'archivage' ? (
                <section data-onglet-archivage>
                  <label className="plo-champ" data-champ-archivage>Archivage des fins de gestion (mois après la date de fin)
                    <input type="number" min={DELAI_MIN_MOIS} max={DELAI_MAX_MOIS} step={1} inputMode="numeric" value={delai}
                      onChange={(e) => { setDelai(e.target.value); setMotif(null); setInfo(null); }} data-delai-archivage /></label>
                  <p className="plo-muet plo-petit-texte">Un bien en « Gestion terminée » est archivé automatiquement à sa date de fin + ce délai (par défaut 24 mois) :
                    il quitte la Gestion et son dossier Drive passe dans « Inactifs ». Un changement vaut pour les biens PAS ENCORE archivés, jamais pour ceux qui le sont.</p>
                  {lu.archivage?.disponible === false && <p className="plo-alerte" role="status">Mise à jour de la base à appliquer (migration 405) : le délai ne s’enregistre pas encore.</p>}
                  {/* 🔴 Arno (25/10/2026, 426) — la date de bascule de la règle des annexes : un paramètre, en lecture seule à l'écran. */}
                  <div className="plo-champ" data-bascule-annexes>Compteur de gestions par lot principal — à partir du
                    <strong>{lu.basculeAnnexes ? ` ${lu.basculeAnnexes.split('-').reverse().join('/')}` : ' — (migration 426 à appliquer)'}</strong></div>
                  <p className="plo-muet plo-petit-texte">À partir de cette date, une annexe (parking, cave, box…) reliée à son lot principal ne compte jamais comme une
                    gestion, même louée séparément (relocation). Avant cette date, tout est compté comme avant. Lecture seule.</p>
                </section>
              ) : ldCourant !== null ? (
                <section data-onglet-destinataires={ldCourant.sorte}>
                  {/* 🔴 Arno (05/11/2026) — les sous-onglets, plus discrets que la ligne principale : « Nouvelles locations » par défaut. */}
                  <div className="plo-sous-onglets" role="tablist" aria-label="Destinataires mails">
                    {ONGLETS_DESTINATAIRES.map((x) => (
                      <button key={x.sorte} type="button" role="tab" aria-selected={sous === x.liste} className="plo-sous-onglet" data-sous-onglet={x.liste ?? 'nouvelles'}
                        aria-label={`Destinataires — ${x.mot}`}
                        onClick={() => { changerOnglet('destinataires', x.liste); if (url || page) ecrireEtatModale({ [page ? PARAM_PAGE : PARAM_MODALE]: 'destinataires', [PARAM_LISTE]: x.liste, apporteur: null, panneau: null }); }}>{x.mot}</button>
                    ))}
                  </div>
                  <p className="plo-note">{ldCourant.aide}
                    {ldCourant.sorte === 'nouvelle_location'
                      ? <><strong> La personne qui envoie reçoit toujours une copie, automatiquement</strong> : inutile de l’ajouter ici.</>
                      // 🔴 (25/11/2026, 22h06) « Restitution des 20 % » : pas de copie automatique ; les mails partent de gestion@ et restent dans les échanges
                      : ldCourant.sorte === 'restitution_vingt'
                        ? <><strong> Les mails partent de gestion@criterimmo.fr</strong> et restent visibles dans les échanges de la ligne et l’historique du bien.</>
                        : <><strong> La personne qui valide reçoit toujours une copie, ainsi que gestion@criterimmo.fr</strong> : inutile de les ajouter ici.</>}</p>
                  {ldCourant.sorte !== 'nouvelle_location' && lu.parSorte !== true && <p className="plo-alerte" role="status" data-sans-460>Mise à jour de la base à appliquer
                    (migration 460) : cette liste ne s’enregistre pas encore, et aucun mail partenaire ne part.</p>}
                  {liste.length === 0 && <p className="plo-muet" data-liste-vide>Liste vide{ldCourant.sorte === 'nouvelle_location' ? ' : ajoutez au moins un destinataire.' : ' : aucun mail partenaire ne partira.'}</p>}
                  <ol className="plo-liste">
                    {liste.map((d, i) => (
                      <li key={d.cle} data-destinataire-defaut={i}>
                        <label className="plo-champ"><span>Adresse e-mail</span>
                          <input type="email" value={d.adresse} aria-invalid={erreurs[i] !== null} data-adresse
                            onChange={(e) => { const v = e.target.value; setListe((l) => l.map((x) => (x.cle === d.cle ? { ...x, adresse: v } : x))); setMotif(null); setInfo(null); }} /></label>
                        <label className="plo-champ"><span>Libellé</span>
                          <input value={d.libelle} data-libelle
                            onChange={(e) => { const v = e.target.value; setListe((l) => l.map((x) => (x.cle === d.cle ? { ...x, libelle: v } : x))); setMotif(null); setInfo(null); }} /></label>
                        <span className="plo-gestes">
                          <button type="button" className="plo-petit" aria-label={`Monter ${d.adresse || 'cette ligne'}`} disabled={i === 0} onClick={() => deplacer(i, -1)} data-monter>↑</button>
                          <button type="button" className="plo-petit" aria-label={`Descendre ${d.adresse || 'cette ligne'}`} disabled={i === liste.length - 1} onClick={() => deplacer(i, 1)} data-descendre>↓</button>
                          <button type="button" className="plo-petit" aria-label={`Supprimer ${d.adresse || 'cette ligne'}`} onClick={() => { setListe((l) => l.filter((x) => x.cle !== d.cle)); setMotif(null); setInfo(null); }} data-supprimer>×</button>
                        </span>
                        {erreurs[i] !== null && <p className="plo-erreur" role="alert">{erreurs[i]}</p>}
                      </li>
                    ))}
                  </ol>
                  <button type="button" className="svv-btn svv-btn-outline gst-btn plo-ajout" onClick={() => { setListe((l) => [...l, { adresse: '', libelle: '', cle: ++compteur }]); setInfo(null); }} data-ajouter>+ Ajouter</button>
                  {(() => {
                    const s = lu.listes?.[ldCourant.sorte]?.saisis ?? (ldCourant.sorte === 'nouvelle_location' ? lu.destinatairesSaisis : null);
                    return s === null ? null : <p className="plo-muet plo-petit-texte" data-derniere-modification>Dernière modification le {dateFr(s.le)} par {s.par}.</p>;
                  })()}
                </section>
              ) : (
                <section data-onglet-baremes>
                  <p className="plo-note">Les tarifs TTC au m² de surface habitable appliqués automatiquement aux honoraires propriétaire.
                    <strong> « Enregistrer » crée une nouvelle version</strong> : les versions existantes et les honoraires déjà enregistrés ne changent jamais.
                    Un nouveau calcul prend la version en vigueur à la date d’entrée du locataire.</p>
                  {corrigee !== null && (
                    <p className="plo-alerte" role="status" data-correction>Correction de la version applicable à partir du {dateFr(corrigee.depuis)} (future, jamais utilisée).{' '}
                      <button type="button" className="plo-lien" onClick={() => { setCorrigee(null); setBareme(depuisVersion(lu.versions.find((v) => v.depuis <= lu.aujourdhui) ?? lu.versions[0], lu.aujourdhui)); setMotif(null); }}>Revenir à une nouvelle version</button></p>
                  )}
                  <div className="plo-grille">
                    {champBareme('tresTendue', 'Zone très tendue')}
                    {champBareme('tendue', 'Zone tendue')}
                    {champBareme('autre', 'Autres zones')}
                    {champBareme('etatDesLieux', 'État des lieux')}
                    {champBareme('depuis', 'Applicable à partir du', 'date')}
                    {champBareme('source', 'Source (arrêté, décret… — facultatif)', 'texte')}
                  </div>
                  {refusBareme !== null && <p className="plo-erreur" role="alert" data-refus-bareme>{refusBareme}</p>}
                  <h3 className="plo-h3">Historique des versions</h3>
                  <ol className="plo-versions" data-historique-baremes>
                    {lu.versions.map((v) => {
                      const enVigueur = v === (lu.versions.find((x) => x.depuis <= lu.aujourdhui) ?? null);
                      const corrigeable = v.baux === 0 && v.depuis > lu.aujourdhui;
                      return (
                        <li key={v.id} data-version={v.id}>
                          <p className="plo-version-titre"><strong>Applicable à partir du {dateFr(v.depuis)}</strong>
                            {enVigueur && <span className="plo-pastille plo-pastille--vigueur">en vigueur</span>}
                            {v.depuis > lu.aujourdhui && <span className="plo-pastille">à venir</span>}</p>
                          <p className="plo-version-valeurs">Très tendue {virgule(v.tresTendue)} · tendue {virgule(v.tendue)} · autres {virgule(v.autre)} · état des lieux {virgule(v.etatDesLieux)} (€/m²)</p>
                          <p className="plo-muet plo-petit-texte">
                            <span data-baux-version>{v.baux === 0 ? 'Aucun bail' : `${v.baux} ${v.baux > 1 ? 'baux' : 'bail'}`}</span> · créée le {dateFr(v.saisiLe)} par {v.saisiPar}
                            {v.corrigeLe !== null && ` · corrigée le ${dateFr(v.corrigeLe)} par ${v.corrigePar ?? ''}`} · {v.source}</p>
                          {corrigeable ? (
                            <button type="button" className="svv-btn svv-btn-outline gst-btn plo-corriger" data-corriger-version={v.id}
                              onClick={() => { setCorrigee(v); setBareme({ depuis: v.depuis, tresTendue: virgule(v.tresTendue), tendue: virgule(v.tendue), autre: virgule(v.autre), etatDesLieux: virgule(v.etatDesLieux), source: v.source }); setMotif(null); setInfo(null); }}>Corriger</button>
                          ) : <p className="plo-muet plo-petit-texte" data-verrou-version>🔒 {v.baux > 0 ? 'Utilisée par un bail : ne se modifie pas.' : 'Déjà en vigueur : ne se modifie pas.'}</p>}
                        </li>
                      );
                    })}
                  </ol>
                </section>
              )}
            </>
          )}
        </div>
        <footer className="plo-pied">
          {motif !== null && <p className="plo-erreur" role="alert" data-motif-parametres>{motif}</p>}
          {info !== null && <p className="plo-ok" role="status" data-info-parametres>{info}</p>}
          {onglet === 'suivis' && piedSuivis?.message != null && <p className={piedSuivis.message.ok ? 'plo-ok' : 'plo-erreur'} role={piedSuivis.message.ok ? 'status' : 'alert'} data-pied-suivis-message>{piedSuivis.message.texte}</p>}
          {onglet === 'suivis' && piedSuivis !== null && piedSuivis.erreurs > 0 && <div className="plo-erreur" role="alert" data-pied-suivis-erreurs>
            <p style={{ margin: 0 }}>{piedSuivis.erreurs === 1 ? 'Une valeur est refusée' : `${piedSuivis.erreurs} valeurs sont refusées`} : corrigez-la en rouge avant d’enregistrer.</p>
            {(piedSuivis.listeErreurs ?? []).length > 0 && <ul style={{ margin: '4px 0 0', paddingLeft: 18 }} data-pied-liste-erreurs>{(piedSuivis.listeErreurs ?? []).map((e, i) => <li key={i}>{e.aller !== undefined ? <button type="button" onClick={e.aller} style={{ border: 0, background: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left', textDecoration: 'underline', cursor: 'pointer', padding: 0 }} data-pied-erreur={i}>{e.texte}</button> : e.texte}</li>)}</ul>}</div>}
          <div className="plo-boutons">
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={fermer} disabled={envoi} data-annuler-parametres>Annuler</button>
            {/* Apporteurs / Commissions : chaque ligne enregistre par son propre bouton — pas de « Enregistrer » global (il ne ferait rien). */}
            {!ONGLETS_SUIVI.includes(onglet) && (
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => { void enregistrer(); }}
                disabled={envoi || lu === null || (onglet === 'complement' ? lu.contactGestion?.disponible !== true : onglet === 'archivage' ? lu.archivage?.disponible !== true : lu.manquantes.length > 0) || (onglet === 'baremes' && refusBareme !== null)} data-enregistrer-parametres>
                {envoi ? 'Enregistrement…' : 'Enregistrer'}</button>
            )}
            {onglet === 'suivis' && piedSuivis !== null && (
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={piedSuivis.enregistrer}
                disabled={piedSuivis.envoi || !piedSuivis.disponible || !piedSuivis.modifie || piedSuivis.erreurs > 0} data-enregistrer-suivis
                title={!piedSuivis.modifie ? 'Aucune valeur modifiée' : undefined}>{piedSuivis.envoi ? 'Enregistrement…' : 'Enregistrer'}</button>
            )}
          </div>
        </footer>
      </div>
  );
  if (page) return <div className="plo-page"><style>{CSS_PARAMETRES + CSS_ONGLETS_SUIVI + CSS_INDICES}</style>{fenetre}</div>;
  return (
    <div className="plo-voile" onMouseDown={(e) => { clicDehors.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (clicDehors.current && e.target === e.currentTarget) fermer(); clicDehors.current = false; }} data-voile-parametres>
      <style>{CSS_PARAMETRES + CSS_ONGLETS_SUIVI + CSS_INDICES}</style>
      {fenetre}
    </div>
  );
}

/**
 * 🔴 Arno (25/10/2026) — LA PAGE « PARAMÈTRES LOCATION » (depuis Outils de suivi) : le contenu de la modale, en page, dans le gabarit
 * de l'admin (colonne de gauche conservée), « ← Outils de suivi » en haut. L'onglet, la carte et le panneau suivent l'adresse
 * (`?onglet=…&apporteur=…&panneau=…`). « Annuler » ramène aux Outils de suivi, sans rien enregistrer (comme fermer la modale).
 */
export function PageParametresLocation({ ongletInitial, listeInitiale = null, suiviInitial = null }: { ongletInitial: Onglet; listeInitiale?: ListeDestinataires | null; suiviInitial?: string | null }) {
  return (
    <div data-page-parametres-location>
      <p className="plo-retour-page"><LienRetour href={OUTILS_SUIVI} mot="Outils de suivi" data-retour-outils="" /></p>
      <ModaleParametresLocation page ongletInitial={ongletInitial} listeInitiale={listeInitiale} suiviInitial={suiviInitial} onFermer={() => { window.location.assign(OUTILS_SUIVI); }} />
    </div>
  );
}

/** Jetons du thème ; cibles ≥ 44 px ; plein écran au téléphone ; boutons en bas à droite. */
export const CSS_PARAMETRES = `
/* Arno (21/10/2026) : sur la ligne du bandeau, juste à droite de l'heure, SANS CADRE plus haut que les autres éléments —
   la cible reste de 44 px ; la marge négative l'empêche de rehausser la barre. */
.plo-roue{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;margin:-8px -6px;border:0;border-radius:10px;background:transparent;color:var(--color-svv-muted);cursor:pointer;flex:0 0 auto}
.plo-roue:hover{color:var(--color-svv-ink);background:var(--color-svv-surface)}
.plo-roue:focus-visible{outline:3px solid var(--color-svv-line-strong-hover);outline-offset:2px}
.plo-voile{position:fixed;inset:0;z-index:80;background:color-mix(in srgb, var(--color-svv-ink) 45%, transparent);display:flex;align-items:center;justify-content:center;padding:24px}
/* 🔴 (Arno, 04/12/2026) la fenêtre plus large, sur tous les onglets : 92 % de l'écran, au plus 1600 px */
.plo-fenetre{background:var(--color-svv-surface);color:var(--color-svv-ink);border-radius:18px;width:min(1600px,92vw,100%);max-height:calc(100vh - 48px);display:flex;flex-direction:column;box-shadow:0 30px 60px -20px color-mix(in srgb, var(--color-svv-ink) 45%, transparent);overflow:hidden;text-align:left;font-weight:400}
.plo-page{display:flex;flex-direction:column;gap:12px}
.plo-fenetre--page{width:100%;max-height:none;overflow:visible;box-shadow:none;border:1px solid var(--color-svv-line);border-radius:16px}
.plo-fenetre--page .plo-corps{overflow:visible}
.plo-titre-page{margin:0;padding:16px 20px 8px;font-size:1.35rem}
.plo-retour-page{margin:0 0 8px}
.plo-retour-page a{color:var(--color-svv-ink);font-weight:700;text-decoration:none}
.plo-retour-page a:hover{text-decoration:underline}
.plo-tete{flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px 8px}
.plo-tete h2{margin:0;font-size:1.2rem}
.plo-x{width:44px;height:44px;border:0;border-radius:999px;background:var(--color-svv-field);color:var(--color-svv-ink);font-size:1.4rem;cursor:pointer}
.plo-onglets{display:flex;gap:6px;padding:0 20px;border-bottom:1px solid var(--color-svv-line);overflow-x:auto;flex-shrink:0;align-items:center}
.plo-onglet{appearance:none;border:0;border-bottom:3px solid transparent;background:transparent;color:var(--color-svv-muted);font:inherit;font-weight:800;padding:10px 12px;min-height:44px;cursor:pointer;white-space:nowrap}
.plo-onglet[aria-selected="true"]{color:var(--color-svv-ink);border-bottom-color:var(--color-svv-red)}
.plo-sous-onglets{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
.plo-sous-onglet{appearance:none;border:1px solid var(--color-svv-line-strong);border-radius:999px;background:var(--color-svv-surface);color:var(--color-svv-muted);font:inherit;font-size:.85rem;font-weight:700;padding:6px 14px;min-height:36px;cursor:pointer;white-space:nowrap}
.plo-sous-onglet[aria-selected="true"]{background:var(--color-svv-field);color:var(--color-svv-ink);border-color:var(--color-svv-ink)}
.plo-corps{padding:16px 20px;overflow-y:auto;min-height:0;display:flex;flex-direction:column;gap:12px}
.plo-note{margin:0 0 10px;line-height:1.5}
.plo-muet{color:var(--color-svv-muted)}
.plo-petit-texte{margin:4px 0 0;font-size:.85rem;overflow-wrap:anywhere}
.plo-alerte{margin:0;padding:10px 12px;border-radius:10px;background:var(--color-svv-amber-soft);color:var(--color-svv-amber);border:1px solid var(--color-svv-amber)}
.plo-liste,.plo-versions{list-style:none;margin:0 0 10px;padding:0;display:flex;flex-direction:column;gap:8px}
.plo-liste li{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) auto;gap:8px;align-items:end;padding:10px;border:1px solid var(--color-svv-line);border-radius:12px}
.plo-gestes{display:flex;gap:4px}
.plo-petit{width:44px;height:44px;border:1px solid var(--color-svv-line-strong);border-radius:10px;background:var(--color-svv-surface);color:var(--color-svv-ink);font-size:1.1rem;cursor:pointer}
.plo-petit:disabled{opacity:.4;cursor:not-allowed}
.plo-champ{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:.8rem;font-weight:700;color:var(--color-svv-muted)}
.plo-champ input{min-height:44px;border:1px solid var(--color-svv-line-strong);border-radius:10px;padding:0 10px;font:inherit;font-size:.95rem;color:var(--color-svv-ink);background:var(--color-svv-surface);min-width:0;width:100%;box-sizing:border-box}
.plo-champ input[aria-invalid="true"]{border-color:var(--color-svv-red)}
.plo-saisie{display:flex;align-items:center;gap:6px}
.plo-unite{color:var(--color-svv-muted);font-weight:700;white-space:nowrap}
.plo-grille{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px;margin-bottom:6px}
.plo-erreur{grid-column:1 / -1;margin:0;color:var(--color-svv-red);font-weight:700;font-size:.9rem}
.plo-ok{margin:0;color:var(--color-svv-green-ink);font-weight:700}
.plo-ajout{min-height:44px;align-self:flex-start}
.plo-h3{margin:14px 0 6px;font-size:1rem}
.plo-versions li{padding:10px 12px;border:1px solid var(--color-svv-line);border-radius:12px}
.plo-version-titre{margin:0;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.plo-version-valeurs{margin:4px 0 0}
.plo-pastille{font-size:.72rem;font-weight:800;text-transform:uppercase;border-radius:999px;padding:2px 8px;background:var(--color-svv-field);border:1px solid var(--color-svv-line-strong)}
.plo-pastille--vigueur{background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);border-color:transparent}
.plo-corriger{margin-top:6px;min-height:44px;width:auto !important}
.plo-lien{appearance:none;border:0;background:none;color:var(--color-svv-red);font:inherit;font-weight:700;text-decoration:underline;cursor:pointer;min-height:44px;padding:0}
.plo-pied{flex-shrink:0;border-top:1px solid var(--color-svv-line);padding:12px 20px;display:flex;flex-direction:column;gap:8px}
.plo-boutons{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap}
.plo-boutons .gst-btn,.plo-boutons button{min-height:44px;width:auto;flex:0 0 auto}
.plo-ajout{width:auto !important}
@media (max-width:640px){
  .plo-voile{padding:0;align-items:stretch}
  .plo-fenetre{width:100%;max-height:none;height:100%;border-radius:0}
  .plo-liste li{grid-template-columns:minmax(0,1fr)}
  .plo-grille{grid-template-columns:minmax(0,1fr)}
}
/* 🔴🔴 (Arno, 15/12/2026, 14h10) l'envoi du décompte : le choix du mode ; chaque destinataire, le nom et l'adresse l'un à côté de l'autre (empilés sous 481 px) */
.plo-modes{display:flex;flex-direction:column;gap:6px;margin:0 0 10px;padding:0;border:0;min-width:0}
.plo-legende{padding:0;margin:0 0 4px;font-size:.8rem;font-weight:700;color:var(--color-svv-muted)}
.plo-mode{display:flex;align-items:flex-start;gap:10px;min-height:44px;font-weight:700;cursor:pointer}
.plo-mode input{width:20px;height:20px;margin:2px 0 0;flex:0 0 auto;accent-color:var(--color-svv-red)}
.plo-mode small{display:block;font-weight:400;font-size:.85rem;color:var(--color-svv-muted)}
@media (min-width:481px){.plo-liste--decompte li{grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) auto}}
`;
