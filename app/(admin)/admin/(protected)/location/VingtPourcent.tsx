'use client';

import { allerALaConversation, CSS_ENVELOPPE, EnveloppeLigne } from './EnveloppeConversation';
import { BandeauModuleInactif, InterrupteurModule } from './InterrupteurModule';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CSS_LOCATION_ECRANS } from './commun';
import { ChampNombre } from './ChampNombre';
import { FicheCopropriete } from '../gestion/FicheCopropriete';
import { brouillonReponseDeLaLigne, MENTION_ENVOI_NON_AUTORISE, ModuleMailLigne, type MailVingt } from './MailVingtPourcent';
import { EchangesLigne } from './EchangesVingt';
import { CSS_FENETRE_RESTITUTION, FenetreRestitutionVingt } from './FenetreRestitutionVingt';
import type { BrouillonEcran } from '../gestion/Redaction';
import { BlocCategorieSuivi, CarteLigneSuivi } from './SuiviCartes';
import {
  agoAConfirmer, agoOfficielleDuDossier, mentionMailsEchanges, mentionNonLus, nombreDeMailsEchanges, type EchangesVingt, origineDite, blocsOuvertsPourRecherche, type BlocRepliableVingt, capsulesAgo, datesManquantesVisibles, MENTION_AGO_A_CONFIRMER, categorieVingt, classerVingtPourcent, filtrerVingtPourcent, PLACEHOLDER_RECHERCHE_VINGT, rechercheActive, compteAReboursVingt, locatairesDeLaLigne, etiquetteAgo, MENTION_DATE_PROVISOIRE, montantFr, TITRE_RESTITUTIONS_FAITES, type RestitutionFaite, libelleExercice, nombreCoproprietesACompleter, TITRES_CATEGORIES, TITRE_VINGT_POURCENT,
  coordonneesDuContact, nomContactAffiche, type CategorieVingt, type ContactsSortie, type GroupeManquant, type LigneDatesManquantes, type LigneVingtPourcent, type SuiviVingtLu,
  montantEuros, type MontantVingt,
} from '../../../../lib/location/vingtPourcent';
import { CapsuleDecompte } from './CapsuleDecompte';
import { BANDEAU_SANS_COPRO, exerciceEnLignes, exerciceEtAgo, jourMoisFr, LIBELLE_CHAMP_DATE, lireJourMois, MOT_A_RENSEIGNER, phraseModificationCopro, type ChampDateVingt } from '../../../../lib/location/vingtDates';
import { AnnonceEnregistre, BadgeEnregistre, CSS_RETOUR_ENREGISTRE, ENTETES_CONFIRMATION_PROPRE, useRetourEnregistre, type RetourEnregistre } from './RetourEnregistre';
import { createPortal } from 'react-dom';
import { blocDeLaSousCategorie, dernierMailParti, locatairesDesGroupes, phraseDernierMail, repartirManquantes, SOUS_CATEGORIES_MANQUANTES, sousCategorieDeLaLigne,
  sousCategoriesOuvertesPourRecherche, type BlocSousCategorie, type SousCategorieManquantes } from '../../../../lib/location/vingtSousCategories';

/**
 * 🔴🔴 (Arno, 16/12/2026, 11h08) « Juste après un envoi, la ligne passe dans « Mail envoyé » » : la route d'envoi met le mail en file et rend la main avant
 * qu'il parte ; un mail ne compte qu'une fois RÉELLEMENT parti. Après un envoi depuis une ligne de « Dates / copropriétés manquantes », l'écran se relit donc
 * à ces délais (ms), jusqu'à ce que le mail compte ; un envoi en échec ou annulé ne compte jamais : la ligne reste où elle est.
 */
export const DELAIS_RELECTURE_APRES_ENVOI = [1500, 4000, 8000, 15000, 30000] as const;

/**
 * ══ 🔴🔴 « 20 % À RESTITUER » (Arno, 23/11/2026) ═════════════════════════════════════════════════════════════════════════════════════════════════
 * En tête, la rubrique « DATES MANQUANTES » : les copropriétés d'au moins un locataire en attente, à qui il manque la dernière AGO et/ou la date
 * d'arrêté des comptes — ce qui manque, les locataires concernés, « Compléter la fiche Copropriété » (la fenêtre de la fiche, la même que dans
 * l'annuaire ; à sa fermeture la liste se relit : une copropriété complétée en sort). Puis les locataires sortis avec 20 % retenus : logement,
 * copropriété, date de sortie, exercice concerné, AGO qui compte (projetée / officielle, « incertaine » si besoin), limite de restitution,
 * alerte (toujours en mots). Tout est CALCULÉ à la lecture (`lireSuiviVingtPourcent`), rien n'est stocké par locataire. LECTURE SEULE.
 * 🔴🔴 Arno (24/11/2026) — CINQ CATÉGORIES EXCLUSIVES (`classerVingtPourcent`) : « Dates / copropriétés manquantes » (par copropriété, chaque locataire concerné
 * avec sa ligne complète dessous — rien n'est masqué), « Urgence », « AGO passée — restitution à faire », « AGO < 1 mois – À préparer », « AGO > 1 mois – En attente » ; chacune
 * repliable, avec son compteur, triée de la restitution la plus urgente à la plus lointaine.
 * Le même écran sert la Location (`/api/admin/location`) et la Gestion (`/api/admin/gestion/preavis`). Jetons --color-svv-* ; cibles ≥ 44 px.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` (les types du dépôt seulement).
 */


const dateFr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
/** 🔴 Arno (24/11/2026) — les gestes (« Restitution faite », « Annuler ») passent par la route de la Location, depuis la Gestion comme depuis la Location
 *  (la route de la Gestion reste en lecture seule). */
export const API_GESTES_VINGT = '/api/admin/location';
/** 🔴 (Arno, 24/11/2026, 23h53) « Le bouton « Restitution faite » devient « Faire restitution » partout ; la modale ne change pas. » */
export const LIBELLE_FAIRE_RESTITUTION = 'Faire restitution';
/** 🔴 (Arno, 25/11/2026, 22h51) « Restitution validée le » : la date de la restitution, dans « Restitutions faites » (avant : « Restituée le »). */
export const LIBELLE_RESTITUTION_VALIDEE_LE = 'Restitution validée le';
/**
 * 🔴🔴 (Arno, 16/12/2026, 17h18, réponse 3) « Remplacer la fenêtre « ✓ Modification enregistrée » qui suit chaque date ET le montant des 20 % (côté Location) par
 * le retour discret « ✓ Enregistré » (non bloquant, disparaît seul, annoncé aux lecteurs d'écran), comme dans les Compléments. » : `propre` dit à l'hôte des
 * confirmations « je confirme moi-même » — l'écran pose « ✓ Enregistré » sur la case, l'annonce (`role="status"`) et dit un échec sous le champ (`role="alert"`).
 * Les autres gestes (« Annuler » une restitution…) gardent la fenêtre de l'hôte.
 */
type Geste = (corps: Record<string, unknown>, o?: { propre?: boolean }) => Promise<string | null>;
const geste: Geste = async (corps, o = {}) => {
  try {
    const r = await fetch(API_GESTES_VINGT, { method: 'POST', headers: o.propre === true ? { ...ENTETES_CONFIRMATION_PROPRE } : { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps) });
    const d = await r.json().catch(() => ({})) as { etat?: string; motif?: string };
    return d.etat === 'ok' ? null : d.motif ?? (r.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement impossible.');
  } catch { return 'Enregistrement impossible : le serveur n’a pas répondu.'; }
};

export { nombreCoproprietesACompleter, TITRE_VINGT_POURCENT };

/** Le modèle d'un mail parti : son libellé, ou « Message libre » (défini avec les échanges, qui l'affichent). PUR. */
export { libelleModeleVingt } from './EchangesVingt';

/** 🔴 (Arno, 25/11/2026) l'adresse de la ligne sur l'écran Gestion › « 20 % à restituer », module d'envoi déplié (le bouton de la Location y mène). */
export const lienMailGestion = (sortieId: number): string => `/admin/gestion?ecran=vingt_pourcent&vingtMail=${sortieId}`;
/** 🔴 (23h52) retire vingtMail de l'adresse (sans recharger ni ajouter d'entrée à l'historique) : un rechargement ne rouvre plus le module. */
const retirerMailDeLAdresse = (): void => {
  if (typeof window === 'undefined') return;
  const u = new URL(window.location.href);
  if (!u.searchParams.has('vingtMail')) return;
  u.searchParams.delete('vingtMail');
  window.history.replaceState(window.history.state, '', `${u.pathname}${u.search}${u.hash}`);
};
const lireMailInitial = (): number | null => {
  if (typeof window === 'undefined') return null;
  const n = Number(new URLSearchParams(window.location.search).get('vingtMail'));
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * `mail` (Arno, 25/11/2026, « Envoyer un mail ») : absent = l'écran de la Location (le bouton mène à la Gestion) ; `null` = la Gestion sans droit
 * d'envoi (bouton inactif, dit pourquoi) ; sinon le contexte du module d'envoi de la Gestion.
 */
export function EcranVingtPourcent({ api, retour, mail }: { api: string; retour?: ReactNode; mail?: MailVingt | null }) {
  // 🔴 (Arno, 25/11/2026) arrivé de la Location par « Envoyer un mail » : la ligne s'ouvre, sa catégorie aussi, module déplié (une fois)
  // 🔴🔴 (Arno, 25/11/2026, 23h52) PANNE : « quand j'arrive à la dernière lettre […] le système m'envoie directement sur l'écran "Nouveau message" ». CAUSE :
  //    le n° de la ligne restait dans l'adresse (vingtMail) et dans l'écran ; chaque fois que la recherche faisait réapparaître la ligne, elle se recréait
  //    et rouvrait son module, qui prenait le curseur. Désormais le n° sert UNE fois : la ligne visée l'utilise à sa première apparition, puis il est
  //    oublié (`consommerMailInitial`) et retiré de l'adresse — ni une recherche, ni un rechargement ne rouvrent le module.
  const [mailInitial, setMailInitial] = useState<number | null>(() => (mail !== undefined ? lireMailInitial() : null));
  const consommerMailInitial = (): void => { setMailInitial(null); retirerMailDeLAdresse(); };
  const [lu, setLu] = useState<{ etat: 'charge' } | { etat: 'erreur'; message: string } | { etat: 'ok'; data: SuiviVingtLu }>({ etat: 'charge' });
  const [version, setVersion] = useState(0);
  const [fiche, setFiche] = useState<{ immeuble: string | null; lotId: number } | null>(null);
  const [restituer, setRestituer] = useState<LigneVingtPourcent | null>(null);
  const [recherche, setRecherche] = useState('');
  // 🔴🔴 (Arno, 16/12/2026, 17h18) le cadre des dates : UNE seule saisie ouverte dans tout l'écran ; le « ✓ Enregistré » de la case qui vient d'enregistrer
  //    (gardé ici : la ligne relue peut changer de catégorie, la case renaît ailleurs et le dit encore)
  const [champOuvert, setChampOuvert] = useState<string | null>(null);
  const { retour: retourEnregistre, annonce, signaler } = useRetourEnregistre();
  // « ✓ Enregistré » se voit AVEC la nouvelle valeur : quand la relecture qui suit l'enregistrement arrive (la ligne a pu changer de catégorie), il reprend
  // ses quelques secondes — une relecture lente ne l'efface pas avant (constaté à l'écran le 16/12/2026). Une lecture partie AVANT l'enregistrement n'y touche pas.
  const derniereLecture = useRef(0);
  const aRedire = useRef<{ cle: string; phrase: string; apres: number } | null>(null);
  const signalerEnregistre = useCallback((cle: string, phrase: string): void => {
    aRedire.current = { cle, phrase, apres: derniereLecture.current };
    signaler(cle, phrase);
  }, [signaler]);
  const active = rechercheActive(recherche);
  // 🔴🔴 Arno (25/11/2026) — « par défaut toutes les lignes de chaque catégorie sont fermées » : tout replié à l'ouverture ; une recherche ouvre les
  //    catégories qui ont des résultats ; effacée, tout se replie (catégories ET lignes : `replis` les remonte fermées)
  // 🔴🔴 (Arno, 16/12/2026, 11h08) les deux sous-catégories de « Dates / copropriétés manquantes » se replient et suivent la recherche comme les catégories
  const [ouverts, setOuverts] = useState<ReadonlySet<BlocRepliableVingt | BlocSousCategorie>>(new Set());
  const [replis, setReplis] = useState(0);
  const chercher = (q: string): void => {
    setRecherche(q);
    if (lu.etat === 'ok') setOuverts(new Set([...blocsOuvertsPourRecherche(lu.data, q), ...sousCategoriesOuvertesPourRecherche(lu.data, q)]));
    if (!rechercheActive(q)) setReplis((r) => r + 1);
  };
  const ouvert = (b: BlocRepliableVingt | BlocSousCategorie) => ({ ouvert: ouverts.has(b), onBasculer: (o: boolean) => setOuverts((s) => {
    if (s.has(b) === o) return s;
    const n = new Set(s); if (o) n.add(b); else n.delete(b); return n;
  }) });
  // 🔴🔴 (Arno, 16/12/2026, 11h08) après un envoi depuis une ligne de « Dates / copropriétés manquantes » : relire (`DELAIS_RELECTURE_APRES_ENVOI`) jusqu'à
  //    ce que son mail compte ; la ligne passe alors dans « Mail envoyé, demande en cours », qui s'ouvre pour la montrer
  const attentesEnvoi = useRef(new Map<number, number>());
  const minuteursEnvoi = useRef<ReturnType<typeof setTimeout>[]>([]);
  const onMailParti = useCallback((sortieId: number, avant: number): void => {
    attentesEnvoi.current.set(sortieId, avant);
    for (const t of minuteursEnvoi.current) clearTimeout(t);
    minuteursEnvoi.current = DELAIS_RELECTURE_APRES_ENVOI.map((ms) => setTimeout(() => { if (attentesEnvoi.current.size > 0) setVersion((v) => v + 1); }, ms));
  }, []);
  useEffect(() => () => { for (const t of minuteursEnvoi.current) clearTimeout(t); }, []);
  useEffect(() => {
    if (lu.etat !== 'ok' || attentesEnvoi.current.size === 0) return;
    let passee = false;
    for (const [id, avant] of [...attentesEnvoi.current]) {
      const l = lu.data.lignes.find((x) => x.sortieId === id);
      if (l === undefined) { attentesEnvoi.current.delete(id); continue; }
      if ((l.mails ?? []).length > avant) {
        attentesEnvoi.current.delete(id);
        if (categorieVingt(l, lu.data.aujourdhui) === 'manquantes') passee = true;
      }
    }
    if (passee) setOuverts((s) => new Set([...s, 'manquantes', blocDeLaSousCategorie('mail_envoye')]));
    if (attentesEnvoi.current.size === 0) { for (const t of minuteursEnvoi.current) clearTimeout(t); minuteursEnvoi.current = []; }
  }, [lu]);
  useEffect(() => {
    let vivant = true;
    derniereLecture.current = version;
    fetch(`${api}?vingtPourcent=1&v=${version}`, { cache: 'no-store' })
      .then(async (r) => ({ statut: r.status, d: await r.json() as { etat?: string; data?: SuiviVingtLu; message?: string } }))
      .then(({ statut, d }) => {
        if (!vivant) return;
        if (d.etat === 'ok' && d.data) {
          setLu({ etat: 'ok', data: d.data });
          const r = aRedire.current;
          if (r !== null && version > r.apres) { aRedire.current = null; signaler(r.cle, r.phrase); }
        } else setLu({ etat: 'erreur', message: statut === 403 ? 'Accès refusé.' : d.message ?? 'Lecture impossible.' });
      })
      .catch(() => { if (vivant) setLu({ etat: 'erreur', message: 'Lecture impossible : le serveur n’a pas répondu.' }); });
    return () => { vivant = false; };
  }, [api, version, signaler]);
  /* 🔴 Arno (30/11/2026, 21h08) — « en revenant sur « 20 % à restituer », l'enveloppe a disparu sans rechargement manuel » : l'écran se relit quand on y
     revient (onglet ou fenêtre de nouveau au premier plan) — au plus une fois toutes les 5 s ; les lignes ouvertes restent ouvertes. */
  useEffect(() => {
    let derniere = Date.now();
    const relire = (): void => {
      if (document.visibilityState !== 'visible' || Date.now() - derniere < 5000) return;
      derniere = Date.now();
      setVersion((v) => v + 1);
    };
    document.addEventListener('visibilitychange', relire);
    window.addEventListener('focus', relire);
    return () => { document.removeEventListener('visibilitychange', relire); window.removeEventListener('focus', relire); };
  }, []);
  useEffect(() => {
    if (mailInitial === null || lu.etat !== 'ok') return;
    const l = lu.data.lignes.find((x) => x.sortieId === mailInitial);
    // ligne absente (restitution faite depuis, sortie annulée) : le n° est oublié, rien ne s'ouvrira plus tard
    if (l === undefined) { consommerMailInitial(); return; }
    const cat = categorieVingt(l, lu.data.aujourdhui);
    // 🔴 (Arno, 16/12/2026, 11h08) une ligne de « Dates / copropriétés manquantes » : sa sous-catégorie s'ouvre aussi
    const sous = cat === 'manquantes' ? blocDeLaSousCategorie(sousCategorieDeLaLigne(l)) : null;
    setOuverts((s) => (s.has(cat) && (sous === null || s.has(sous)) ? s : new Set([...s, cat, ...(sous === null ? [] : [sous])])));
    const t = setTimeout(() => document.querySelector(`[data-vgp-sortie="${mailInitial}"], [data-vgp-concerne="${mailInitial}"]`)?.scrollIntoView({ block: 'start' }), 50);
    return () => clearTimeout(t);
  }, [mailInitial, lu]);
  return (
    <div className="loc-page vgp" data-ecran-vingt-pourcent>
      <style>{CSS_LOCATION_ECRANS + CSS_VINGT_POURCENT + CSS_FENETRE_RESTITUTION + CSS_ENVELOPPE + CSS_RETOUR_ENREGISTRE}</style>
      {/* 🔴 (Arno, 16/12/2026, 17h18, réponse 3) l'annonce de « ✓ Enregistré » aux lecteurs d'écran : TOUJOURS présente (une zone qui apparaît avec son texte
          n'est pas toujours lue) */}
      <AnnonceEnregistre texte={annonce} />
      {retour}
      <header className="svv-page-head">
        {/* 🔴🔴 (Arno, 02/12/2026, 10h34) le bouton coulissant du module, en haut à droite */}
        <div className="svv-page-head-ligne"><h1 className="svv-page-title">{TITRE_VINGT_POURCENT}</h1><InterrupteurModule module="vingt_pourcent" /></div>
        <p className="svv-page-sub">Les locataires sortis avec 20 % du dépôt de garantie retenus : l’AGO qui arrête leurs comptes et la date limite de restitution (un mois après l’AGO).</p>
      </header>
      <BandeauModuleInactif module="vingt_pourcent" />
      {lu.etat === 'charge' ? <p className="loc-muet" role="status">Lecture…</p>
        : lu.etat === 'erreur' ? <p className="cp-refus" role="alert">{lu.message}</p> : <SaisieCadre.Provider value={{ ouvert: champOuvert, ouvrir: setChampOuvert, retour: retourEnregistre, signaler: signalerEnregistre }}><GestesLigne.Provider value={{ onFiche: setFiche, mail, mailInitial, onMailInitialConsomme: consommerMailInitial, onRelire: () => setVersion((v) => v + 1), onMailParti }}>
          {/* 🔴🔴 Arno (24/11/2026, 23h53) — la recherche, sous le titre et au-dessus du listing : filtrage instantané, sur toutes les catégories */}
          <div className="vgp-recherche" role="search">
            <input type="search" value={recherche} onChange={(e) => chercher(e.target.value)} placeholder={PLACEHOLDER_RECHERCHE_VINGT}
              aria-label={PLACEHOLDER_RECHERCHE_VINGT} autoComplete="off" data-vgp-recherche />
            {active && <button type="button" className="vgp-recherche-effacer" onClick={() => chercher('')} aria-label="Effacer la recherche" data-vgp-recherche-effacer>×</button>}
          </div>
          {(() => {
            const vu = filtrerVingtPourcent(lu.data, recherche);
            const cl = classerVingtPourcent(vu);
            const rien = active && vu.lignes.length === 0 && vu.manquantes.length === 0 && (vu.faites ?? []).length === 0;
            return <>
              {rien && <p className="loc-muet vgp-aucun-resultat" role="status" data-vgp-aucun-resultat>Aucun résultat</p>}
              {/* 🔴 (Arno, 25/11/2026, 10h14) le bloc n'apparaît que s'il contient des locataires (et, en recherche, s'il y trouve quelque chose) */}
              {datesManquantesVisibles(vu) && <DatesManquantes key={`manquantes:${replis}`} {...ouvert('manquantes')} groupes={cl.manquantes} aujourdhui={vu.aujourdhui} onCompleter={setFiche} onRestituer={setRestituer}
                sousOuvert={(s) => ouvert(blocDeLaSousCategorie(s))} />}
              {/* 🔴🔴 Arno (25/11/2026) — « Alerte restitution en retard » REMPLACE le bloc « Alerte du lundi », même place (2e), fond rouge : une catégorie
                  comme les autres (AGO officielle, date limite dépassée), ABSENTE SI VIDE (recherche comprise) ; le mode essai du mail est dans son bloc */}
              {cl.retard.length > 0 && <Categorie key={`retard:${replis}`} {...ouvert('retard')} cle="retard" lignes={cl.retard} aujourdhui={vu.aujourdhui} onRestituer={setRestituer}>
                <AlerteMail api={api} /></Categorie>}
              {(['urgence', 'ag_passee', 'a_preparer', 'en_attente'] as const).filter((k) => !(active && cl[k].length === 0))
                .map((k) => <Categorie key={`${k}:${replis}`} {...ouvert(k)} cle={k} lignes={cl[k]} aujourdhui={vu.aujourdhui} onRestituer={setRestituer} />)}
              {lu.data.lignes.length === 0 && <p className="loc-muet" data-vgp-aucun>Aucun locataire sorti avec 20 % retenus.</p>}
              {!(active && (vu.faites ?? []).length === 0) && <RestitutionsFaites key={`faites:${replis}`} {...ouvert('faites')} faites={vu.faites ?? []} onAnnule={() => setVersion((v) => v + 1)} />}
            </>;
          })()}
        </GestesLigne.Provider></SaisieCadre.Provider>}
      {/* 🔴🔴 (Arno, 25/11/2026, 22h06) la fenêtre « Faire restitution » retravaillée (montants, motif, mails aux locataires et aux partenaires) */}
      {restituer !== null && lu.etat === 'ok' && <FenetreRestitutionVingt l={restituer} aujourdhui={lu.data.aujourdhui} mail={mail}
        onFermer={(fait) => { setRestituer(null); if (fait) setVersion((v) => v + 1); }} />}
      {fiche !== null && <FicheCopropriete immeuble={fiche.immeuble} lotId={fiche.immeuble === null ? fiche.lotId : null}
        onFerme={() => { setFiche(null); setVersion((v) => v + 1); }} />}
    </div>
  );
}

/**
 * 🔴🔴 Arno (25/11/2026) — « une couleur de trame de fond par catégorie, du moins urgent en vert au plus urgent, l'Alerte du lundi en rouge, en passant
 * par l'orange » : la teinte de chaque bloc (jetons --color-svv-vgp-<teinte>-fond / -accent de globals.css ; -accent = liseré ET fond du titre).
 * « Dates / copropriétés manquantes » garde son allure actuelle (pas de teinte).
 */
// 🔴 (25/11/2026) le rouge de l'ancienne « Alerte du lundi » passe à « Alerte restitution en retard », à la même place
export const TEINTES_BLOCS_VINGT = {
  retard: 'alerte', urgence: 'urgence', ag_passee: 'agpassee', a_preparer: 'preparer', en_attente: 'attente', faites: 'faites',
} as const;
const teinte = (b: keyof typeof TEINTES_BLOCS_VINGT): string => ` vgp-teinte vgp-teinte--${TEINTES_BLOCS_VINGT[b]}`;

/** 🔴 Arno (25/11/2026) — l'état replié / ouvert d'un bloc, tenu par l'écran (fermé par défaut ; la recherche l'ouvre). */
type Repli = { ouvert: boolean; onBasculer: (ouvert: boolean) => void };

/** 🔴 Arno (24/11/2026) — une catégorie (b à e) : titre, compteur, repliable ; lignes par date limite croissante. */
function Categorie({ cle, lignes, aujourdhui, onRestituer, ouvert, onBasculer, children }: { cle: Exclude<CategorieVingt, 'manquantes'>; lignes: readonly LigneVingtPourcent[];
  aujourdhui: string; onRestituer: (l: LigneVingtPourcent) => void; children?: ReactNode } & Repli) {
  const rouge = (cle === 'urgence' || cle === 'retard') && lignes.length > 0;
  // 🔴 (Arno, 25/11/2026) « AGO passée » et « AGO < 1 mois – À préparer » : le compteur devient une pastille à fond VERT (grise à 0, comme les rouges)
  const vert = (cle === 'ag_passee' || cle === 'a_preparer') && lignes.length > 0;
  // 🔴🔴 Arno (25/11/2026) — « lorsque l'on clique sur l'un des deux cartouches AGO à droite de la ligne de catégorie, il ne doit s'afficher que les
  //    locataires concernés par ce statut, et pas l'autre ; lorsque l'on clique ailleurs sur la ligne, ne pas changer le comportement actuel ».
  //    Filtre PROPRE à la catégorie (état local : retiré au rechargement, et quand la recherche est effacée — la catégorie est alors remontée) ;
  //    il porte sur les lignes déjà filtrées par la recherche ; une date provisoire compte comme projetée ; le compteur et les capsules ne changent pas.
  const [filtre, setFiltre] = useState<'officielle' | 'projetee' | null>(null);
  // 🔴 (Arno, 25/11/2026) le compteur compte des LOCATAIRES (avant : des sorties) — le même total que les deux capsules
  const c = capsulesAgo(lignes);
  const actif = filtre !== null && c[filtre] > 0 ? filtre : null;
  const vues = actif === null ? lignes : lignes.filter((l) => (agoOfficielleDuDossier(l) ? 'officielle' : 'projetee') === actif);
  const capsule = (k: 'officielle' | 'projetee', ton: 'vert' | 'rouge', libelle: string) => {
    const n = c[k];
    // à 0 : grisée, NON cliquable (le clic ne fait rien, pas même ouvrir ou fermer la catégorie)
    if (n === 0) return <span className="vgp-capsule vgp-capsule--zero" data-vgp-capsule={k} data-vgp-capsule-nombre={0} onClick={(e) => e.preventDefault()}>{libelle} · 0</span>;
    const presse = actif === k;
    return (
      <button type="button" className={`vgp-capsule vgp-capsule--${ton}`} data-vgp-capsule={k} data-vgp-capsule-nombre={n} aria-pressed={presse}
        aria-label={`${libelle} · ${n} — ${presse ? 'filtre actif, cliquer pour tout afficher' : 'afficher seulement ces locataires'}`}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setFiltre(presse ? null : k); if (!presse) onBasculer(true); }}>{libelle} · {n}</button>
    );
  };
  // 🔴 (01/12/2026) l'enveloppe du bloc est PARTAGÉE avec le suivi des entretiens (`BlocCategorieSuivi`) : le rendu est le même qu'avant
  return (
    <BlocCategorieSuivi classes={`vgp-cat--${cle}${rouge ? ' vgp-cat--a-faire' : ''}${teinte(cle)}`} titre={TITRES_CATEGORIES[cle]} compteur={c.total}
      ton={rouge ? 'rouge' : vert ? 'vert' : null} ouvert={ouvert} onBasculer={onBasculer}
      donnees={{ 'data-vgp-filtre': actif ?? '', 'data-vgp-teinte': TEINTES_BLOCS_VINGT[cle], 'data-vgp-categorie': cle, 'data-vgp-nombre': c.total }}
      // un clic ailleurs sur l'en-tête : le comportement d'avant (ouvrir / fermer, tout le contenu) — le filtre est retiré
      onClicTitre={() => setFiltre(null)}
      enTete={/* 🔴🔴 Arno (25/11/2026) — deux capsules empilées, visibles même repliée : verte « AGO officielle · N », rouge « AGO projetée · N » ; à 0, grisée */
        <span className="vgp-capsules" data-vgp-capsules>
          {capsule('officielle', 'vert', 'AGO officielle')}
          {capsule('projetee', 'rouge', 'AGO projetée')}
        </span>}>
      {actif !== null && <p className="vgp-filtre-actif" role="status" data-vgp-filtre-actif={actif}>
        Filtre actif : {actif === 'officielle' ? 'AGO officielle' : 'AGO projetée'} ({c[actif]} locataire{c[actif] > 1 ? 's' : ''}) — cliquez sur le titre pour tout afficher.</p>}
      {lignes.length === 0 ? <p className="loc-muet" data-vgp-categorie-vide>Aucun locataire.</p>
        : <ul className="vgp-liste">{vues.map((l) => <LigneLocataire key={l.sortieId} l={l} aujourdhui={aujourdhui} onRestituer={onRestituer} />)}</ul>}
      {children}
    </BlocCategorieSuivi>
  );
}

/** 🔴 (Arno, 24/11/2026, 23h53) « Jamais d'information en doublon » : un texte déjà sur la ligne (forme normalisée : sans accents, majuscules ni ponctuation). PUR. */
const sansMarques = (x: string): string => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const dejaDit = (texte: string | null | undefined, sur: string | null | undefined): boolean =>
  texte != null && sur != null && sansMarques(texte) !== '' && sansMarques(sur).startsWith(sansMarques(texte));

/**
 * 🔴🔴 Arno (24/11/2026, 23h53) — « quand on déploie un bloc, voir toutes les coordonnées des locataires et des propriétaires réduites au strict
 * minimum : nom, prénom, e-mail, téléphone, ça doit rester compact ». Deux petites rubriques, une ligne par personne : « Prénom NOM · e-mail ·
 * téléphone » (« — » si absent ; e-mail et téléphone cliquables). Écran interne : rien n'est envoyé à qui que ce soit.
 */
/** 🔴 (01/12/2026) PARTAGÉ avec le suivi des entretiens (« comme dans le suivi des 20 % ») : les colonnes LOCATAIRE / PROPRIÉTAIRE(S). */
export function Coordonnees({ c, unSeulLocataire = false, action }: { c: ContactsSortie | undefined; unSeulLocataire?: boolean; action?: ReactNode }) {
  // 🔴 (Arno, 25/11/2026) « Envoyer un mail », aligné à droite sur la ligne « LOCATAIRE / PROPRIÉTAIRE »
  if (c === undefined) return action === undefined ? null : <div className="vgp-coords-ligne"><div className="vgp-coords" />{action}</div>;
  // 🔴🔴 (Arno, 27/11/2026, 22h17) « il faut aussi avoir le nom (en majuscules) et le prénom […], avec le ou les téléphones et le ou les mails ; un seul
  //    locataire ou propriétaire par ligne, on ne mélange pas deux contacts sur une même ligne ; un contact long […] peut occuper plusieurs lignes ; on
  //    garde la partie gauche locataire et droite propriétaire. » UN BLOC PAR CONTACT : « NOM Prénom » (nomContactAffiche ; sinon le nom tel qu'il est
  //    enregistré), puis TOUS ses téléphones et TOUS ses mails, cliquables, chacun sur sa ligne. Le nom est toujours dit (remplace la règle du 25/11 qui
  //    l'omettait pour un locataire seul). Locataires à gauche, propriétaires à droite ; empilés au téléphone.
  void unSeulLocataire;
  const rubrique = (titre: string, cle: string, gens: ContactsSortie['locataires']) => (
    <div className="vgp-coord" data-vgp-coordonnees={cle}>
      <p className="vgp-coord-titre">{titre}</p>
      {/* 🔴 (Arno, 02/12/2026, 01h16) « — » seulement s'il n'y a vraiment personne ; un bien SANS locataire en place : « Bien vacant » */}
      {gens.length === 0 ? (cle === 'locataires' && c.vacant === true ? <p className="vgp-coord-ligne loc-muet" data-vgp-bien-vacant>Bien vacant</p>
        : <p className="vgp-coord-ligne loc-muet">—</p>) : gens.map((g, i) => {
        const k = coordonneesDuContact(g);
        return (
          <div key={i} className="vgp-contact" data-vgp-personne>
            <p className="vgp-coord-ligne vgp-coord-nom" data-vgp-nom>{nomContactAffiche(g)}</p>
            {k.telephones.map((t) => <p key={t.lien} className="vgp-coord-ligne"><a href={t.lien} data-vgp-telephone>{t.affiche}</a></p>)}
            {k.emails.map((e) => <p key={e} className="vgp-coord-ligne"><a href={`mailto:${e}`} data-vgp-email>{e}</a></p>)}
            {k.telephones.length === 0 && k.emails.length === 0 && <p className="vgp-coord-ligne loc-muet" data-vgp-sans-coordonnees>aucun téléphone ni e-mail</p>}
          </div>);
      })}
    </div>
  );
  const coords = <div className="vgp-coords">{rubrique(c.locataires.length > 1 ? 'Locataires' : 'Locataire', 'locataires', c.locataires)}
    {rubrique(c.proprietaires.length > 1 ? 'Propriétaires' : 'Propriétaire', 'proprietaires', c.proprietaires)}</div>;
  return action === undefined ? coords : <div className="vgp-coords-ligne">{coords}{action}</div>;
}

/** 🔴 (Arno, 24/11/2026, 23h40) « Manque : dernière AGO et arrêté des comptes ». */
const MOT_MANQUE: Record<'derniere_ago' | 'arrete', string> = { derniere_ago: 'dernière AGO', arrete: 'arrêté des comptes' };

/**
 * La rubrique « Dates / copropriétés manquantes » : en tête de l'écran.
 * 🔴🔴 DÉCISION D'ARNO (26/11/2026) — « Le bloc n'affiche plus que les locataires réellement classés « manquantes » (aucune AGO officielle connue :
 * bien sans copropriété, ou copropriété sans AGO officielle). Il suit désormais la même règle que le classement (categorieVingt), et non plus
 * datesManquantes. La pastille du bloc compte des LOCATAIRES, comme les autres catégories. Un locataire classé ailleurs n'y apparaît plus (aucun
 * doublon). » Les blocs viennent des groupes de `classerVingtPourcent` (un par copropriété / bien sans copropriété), avec leurs seuls locataires sans
 * date ; une copropriété à qui ne manque que l'arrêté des comptes n'a plus de bloc ici : ses locataires portent « date provisoire — arrêté manquant »
 * et « Fiche copropriété » sur leur ligne, dans leur catégorie.
 * 🔴🔴 Arno (24/11/2026, 23h40) — « pourquoi ces blocs sont aussi grands avec des boutons en doublon : réduire sur 3 lignes le bloc principal,
 * déployable comme les autres ; tous les blocs principaux doivent avoir la même taille ». UN bloc de trois lignes par copropriété à compléter
 * (TOUTES celles de la pastille, même si leurs locataires ont une date provisoire) : l'immeuble, les locataires concernés, ce qui manque (orange) ;
 * à droite « Fiche copropriété » ; déplié : une ligne par locataire concerné (logement, sortie, catégorie où il apparaît), avec « Restitution faite ».
 */
function DatesManquantes({ groupes, aujourdhui, onCompleter, onRestituer, ouvert, onBasculer, sousOuvert }: { groupes: readonly GroupeManquant[];
  aujourdhui: string; onCompleter: (l: LigneDatesManquantes) => void; onRestituer: (l: LigneVingtPourcent) => void;
  /** 🔴🔴 (Arno, 16/12/2026, 11h08) l'état replié / ouvert de chaque sous-catégorie, tenu par l'écran (la recherche l'ouvre) */ sousOuvert: (s: SousCategorieManquantes) => Repli } & Repli) {
  // 🔴 Arno (24/11/2026) — les copropriétés dans l'ordre de leur locataire sorti le plus anciennement (déjà fait par `classerVingtPourcent`)
  // 🔴🔴 (Arno, 26/11/2026) le compteur : les LOCATAIRES sans date (colocataires un par un), comme les autres catégories
  const nombre = groupes.reduce((n, g) => n + g.lignes.reduce((k, l) => k + locatairesDeLaLigne(l), 0), 0);
  // 🔴🔴 (Arno, 16/12/2026, 11h08) chaque locataire dans UNE sous-catégorie ; la somme de leurs compteurs est celui de la catégorie
  const reparties = repartirManquantes(groupes);
  return (
    <section className={`vgp-bloc vgp-manquantes${nombre > 0 ? ' vgp-manquantes--a-faire' : ''}`} aria-label={TITRES_CATEGORIES.manquantes} data-vgp-manquantes={nombre} data-vgp-categorie="manquantes" data-vgp-nombre={nombre}>
      <details open={ouvert} onToggle={(e) => onBasculer(e.currentTarget.open)} className="vgp-repli">
      <summary className="vgp-titre">{TITRES_CATEGORIES.manquantes} <span className={nombre > 0 ? 'vgp-pastille' : 'loc-pastille'} data-vgp-compteur>{nombre}</span></summary>
      {groupes.length === 0 ? <p className="loc-muet" data-vgp-manquantes-aucune>Aucun locataire sans date d’AGO.</p> : <>
        <p className="loc-muet vgp-aide">Ces locataires n’ont aucune date d’AGO officielle connue (bien sans copropriété, ou copropriété sans AGO officielle) : complétez la fiche de la copropriété pour calculer leur date de restitution.</p>
        {/* 🔴 (Arno, 24/11/2026, 23h53) « N copropriétés à compléter » retiré : la pastille de la rubrique le dit déjà */}
        {/* 🔴🔴 (Arno, 16/12/2026, 11h08) « avant d'afficher les lignes des locataires faire 2 sous-catégories matérialisées en 2 lignes distinctes » : « Aucune
            demande en cours » (enveloppe barrée) et « Mail envoyé, demande en cours » (enveloppe avec une flèche), repliées, chacune sur ses blocs de
            copropriété (le même bloc qu'avant, avec ses seuls locataires de la sous-catégorie) */}
        <ul className="vgp-liste vgp-sous-categories" data-vgp-sous-categories>
          {SOUS_CATEGORIES_MANQUANTES.map((s) => (
            <SousCategorie key={s.cle} s={s} groupes={reparties[s.cle]} {...sousOuvert(s.cle)}>
              {reparties[s.cle].map((g) => <BlocCoproACompleter key={g.copro.cle} m={g.copro} aujourdhui={aujourdhui} onCompleter={onCompleter} onRestituer={onRestituer} concernes={g.lignes} />)}
            </SousCategorie>))}
        </ul>
      </>}
      </details>
    </section>
  );
}

/** 🔴🔴 (Arno, 16/12/2026, 11h08) l'icône d'une sous-catégorie, au trait des enveloppes de l'écran (`EnveloppeConversation`) : barrée (aucun mail envoyé
 *  depuis ce module), avec une flèche (mail envoyé depuis ce module) ; son libellé pour les lecteurs d'écran et en info-bulle. */
function IconeSousCategorie({ cle, libelle }: { cle: SousCategorieManquantes; libelle: string }) {
  const t = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <span className={`vgp-sous-cat-icone vgp-sous-cat-icone--${cle}`} role="img" aria-label={libelle} title={libelle} data-vgp-sous-icone={cle}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
        {cle === 'sans_demande'
          ? <><rect x="2.5" y="5.5" width="19" height="13" rx="2" {...t} /><path d="M3.3 6.6 12 12.8l8.7-6.2" {...t} /><path d="M3.5 3.5l17 17" {...t} /></>
          : <><rect x="2.5" y="8.5" width="15" height="11" rx="1.6" {...t} /><path d="M3.2 9.6 10 14.3l6.8-4.7" {...t} /><path d="M13.5 5h8" {...t} /><path d="M18.5 2l3 3-3 3" {...t} /></>}
      </svg>
    </span>
  );
}

/**
 * 🔴🔴 (Arno, 16/12/2026, 11h08) une sous-catégorie de « Dates / copropriétés manquantes » : une ligne (▸/▾, icône, titre, compteur de LOCATAIRES), repliée
 * par défaut, dépliable sur ses blocs de copropriété. Ses blocs restent montés repliée (cachés), comme ceux d'une catégorie fermée : l'arrivée par
 * « Envoyer un mail » de la Location retrouve sa ligne.
 */
function SousCategorie({ s, groupes, ouvert, onBasculer, children }: { s: (typeof SOUS_CATEGORIES_MANQUANTES)[number]; groupes: readonly GroupeManquant[];
  children: ReactNode } & Repli) {
  const id = useId();
  const n = locatairesDesGroupes(groupes);
  return (
    <li className={`vgp-sous-cat vgp-sous-cat--${s.cle}`} data-vgp-sous-categorie={s.cle} data-vgp-sous-nombre={n} data-vgp-sous-ouvert={ouvert ? '1' : '0'}>
      <div className="vgp-sous-cat-tete" onClick={() => onBasculer(!ouvert)}>
        <button type="button" className="vgp-chevron" aria-expanded={ouvert} aria-controls={id} data-vgp-sous-deplier
          aria-label={`${ouvert ? 'Replier' : 'Déplier'} « ${s.titre} »`} onClick={(e) => { e.stopPropagation(); onBasculer(!ouvert); }}>{ouvert ? '▾' : '▸'}</button>
        <IconeSousCategorie cle={s.cle} libelle={s.icone} />
        <span className="vgp-sous-cat-titre" data-vgp-sous-titre>{s.titre}</span>
        <span className="loc-pastille vgp-sous-cat-compteur" data-vgp-sous-compteur>{n}</span>
      </div>
      <div id={id} className="vgp-sous-cat-contenu" hidden={!ouvert} data-vgp-sous-contenu>
        {groupes.length === 0 ? <p className="loc-muet" data-vgp-sous-vide>Aucun locataire.</p> : <ul className="vgp-liste">{children}</ul>}
      </div>
    </li>
  );
}

/** Un bloc de « Dates / copropriétés manquantes » : même taille que les lignes des autres catégories. */
/**
 * ══ 🔴🔴 Arno (30/11/2026, 16h39) — « je voudrais le même système que pour les autres catégories » : LE MAIL D'UNE LIGNE, partagé par TOUTES les catégories
 * (« Dates / copropriétés manquantes » comprise) — un seul code, pas de copie : le bouton « Envoyer un mail » (la Location : le lien vers la Gestion ;
 * sans droit d'envoi : inactif, dit pourquoi), les « Échanges (N) » de la sortie avec « Répondre », et le module d'écriture (`ModuleMailLigne`) déplié
 * dessous. `ouvertInitial` : la ligne visée par l'adresse (arrivée de la Location), module déplié une fois.
 * 🔴🔴 (Arno, 17/12/2026) EXPORTÉ, tel quel : la ligne « Suivi 20 % à restituer » de la fiche du bien (Gestion › « Suivis et historiques ») monte LE MÊME
 * code pour chaque dossier du bien, sous `GestesLigne` — même bouton, mêmes « Échanges », même module d'écriture, aucune copie.
 */
export function useMailDeLaLigne(l: LigneVingtPourcent, ouvertInitial: boolean, suivreEnvoi = false) {
  const { mail, onRelire, onMailParti } = useContext(GestesLigne);
  // 🔴🔴 (Arno, 25/11/2026) « Envoyer un mail » : le module existant, déplié sous les coordonnées ; un nouveau clic (ou « Fermer ») le replie
  const [mailOuvert, setMailOuvert] = useState(ouvertInitial && mail != null);
  const [fermetureMail, setFermetureMail] = useState(0);
  // 🔴🔴 (Arno, 25/11/2026) « Répondre » sur un mail des échanges : le module s'ouvre en réponse (même fil) ; `n` remonte l'éditeur à chaque réponse
  const [reponse, setReponse] = useState<{ b: BrouillonEcran; n: number } | null>(null);
  const [maintenant] = useState(() => new Date());
  // 🔴🔴 (Arno, 15/12/2026, 15h29) « le bouton "Envoyer un mail" doit être en trame rouge avec l'écriture blanche » : le style PARTAGÉ des boutons principaux
  //    (.svv-btn-primary, celui des Entretiens depuis le 01/12/2026) ; le focus, net (`.vgp-envoyer-mail:focus-visible`) ; 🔴🔴 (réponse d'Arno, 15/12)
  //    en SOMBRE aussi, le rouge foncé de la charte et le texte blanc (`.vgp-envoyer-mail.svv-btn-primary`, CSS_VINGT_POURCENT)
  const bouton = mail === undefined
    ? <a className="svv-btn svv-btn-primary gst-btn vgp-envoyer-mail" href={lienMailGestion(l.sortieId)} data-vgp-envoyer-mail={l.sortieId}
      title="Ouvre cette ligne sur l’écran Gestion › « 20 % à restituer », module d’envoi déplié">Envoyer un mail</a>
    : <button type="button" className="svv-btn svv-btn-primary gst-btn vgp-envoyer-mail" data-vgp-envoyer-mail={l.sortieId} aria-expanded={mailOuvert}
      disabled={mail === null} title={mail === null ? `${MENTION_ENVOI_NON_AUTORISE} (ou mise à jour de la base manquante).` : undefined}
      onClick={() => { if (mailOuvert) setFermetureMail((n) => n + 1); else { setReponse(null); setMailOuvert(true); } }}>Envoyer un mail</button>;
  /** Sous les coordonnées : les échanges (ligne dépliée), puis le module quand il est ouvert. */
  const suite = (deplie: boolean) => <>
    {/* 🔴🔴 (Arno, 25/11/2026) « Échanges (N) » : la conversation de la ligne, présentée comme dans la boîte Gestion ; le module d'écriture reste fermé */}
    {deplie && <EchangesLigne l={l} maintenant={maintenant} onLu={onRelire}
      onRepondre={mail != null ? (voie, m, filId, corps) => {
        setReponse((r) => ({ b: brouillonReponseDeLaLigne(l, mail.contexte, voie, m, filId, corps), n: (r?.n ?? 0) + 1 }));
        setMailOuvert(true);
      } : undefined} />}
    {mailOuvert && mail != null && <ModuleMailLigne key={reponse?.n ?? 0} l={l} mail={mail} fermeture={fermetureMail} reponse={reponse?.b ?? null}
      onFermer={() => { setMailOuvert(false); setFermetureMail(0); setReponse(null); }}
      // 🔴🔴 (Arno, 16/12/2026, 11h08) une ligne de « Dates / copropriétés manquantes » : son envoi la fera passer dans « Mail envoyé, demande en cours »
      {...(suivreEnvoi && onMailParti !== undefined ? { onEnvoye: () => onMailParti(l.sortieId, (l.mails ?? []).length) } : {})} />}
  </>;
  return { bouton, suite };
}

/**
 * 🔴🔴 (Arno, 30/11/2026, 20h42) un locataire du bloc « Dates / copropriétés manquantes », SUR LE MODÈLE DES AUTRES CATÉGORIES : `CorpsDeLaLigne` (l'encadré
 * gris en 4 colonnes avec la saisie des 20 %, LOCATAIRE / PROPRIÉTAIRE et « Envoyer un mail », les échanges). Plusieurs locataires dans le bloc : une
 * petite tête par locataire (son nom, son état, son « Faire restitution ») ; un seul : sa tête est celle du bloc (rien en doublon).
 */
function ConcerneDuBloc({ l, seul, deplie, aujourdhui, logement, onRestituer }: { l: LigneVingtPourcent; seul: boolean; deplie: boolean; aujourdhui: string;
  logement: string | null; onRestituer: (l: LigneVingtPourcent) => void }) {
  const { mailInitial, onMailInitialConsomme } = useContext(GestesLigne);
  const vise = mailInitial === l.sortieId;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule fois, à la première apparition (comme la ligne d'une autre catégorie)
  useEffect(() => { if (vise) onMailInitialConsomme?.(); }, []);
  const cat = categorieVingt(l, aujourdhui);
  const nom = l.locataires.length > 0 ? l.locataires.join(', ') : `Sortie n° ${l.sortieId}`;
  const dernier = dernierMailParti([l]);
  return (
    <li className={`vgp-concerne${seul ? ' vgp-concerne--seul' : ''}`} data-vgp-concerne={l.sortieId} data-vgp-concerne-categorie={cat}>
      {!seul && (
        <div className="vgp-concerne-tete">
          <span className="vgp-concerne-texte">
            <strong data-vgp-concerne-nom>{nom}</strong>
            {logement !== null && <>{' — '}{logement}</>}
            {' — '}{cat === 'manquantes' ? <span className="loc-muet" data-vgp-statut-court>Sans date</span>
              : <span className="vgp-incertaine" data-vgp-statut-court>Date provisoire → {TITRES_CATEGORIES[cat]}</span>}
            {/* 🔴🔴 (Arno, 16/12/2026, 11h08) plusieurs locataires dans le bloc : le dernier mail de CE locataire */}
            {dernier !== null && <>{' — '}<span className="vgp-dernier-mail-concerne" data-vgp-dernier-mail-concerne>{phraseDernierMail(dernier.m, l, aujourdhui)}</span></>}
          </span>
          <span className="vgp-ligne-boutons">
            <EnveloppeLigne e={l.enveloppe} repere={String(l.sortieId)} onOuvrir={() => allerALaConversation(() => undefined, `[data-vgp-concerne="${l.sortieId}"]`)} />
            <button type="button" className="svv-btn svv-btn-outline gst-btn vgp-restituer" onClick={() => onRestituer(l)} data-vgp-restituer-concerne={l.sortieId}>{LIBELLE_FAIRE_RESTITUTION}</button>
          </span>
        </div>)}
      <CorpsDeLaLigne l={l} deplie={deplie} ouvertInitial={vise} dansUnBloc />
    </li>
  );
}

function BlocCoproACompleter({ m, concernes, aujourdhui, onCompleter, onRestituer }: { m: LigneDatesManquantes; concernes: readonly LigneVingtPourcent[]; aujourdhui: string;
  onCompleter: (l: LigneDatesManquantes) => void; onRestituer: (l: LigneVingtPourcent) => void }) {
  // 🔴 (Arno, 30/11/2026) arrivé de la Location par « Envoyer un mail » sur un de ses locataires : le bloc s'ouvre (le module aussi, plus bas)
  const { mailInitial } = useContext(GestesLigne);
  const [ouvert, setOuvert] = useState(() => mailInitial != null && concernes.some((l) => l.sortieId === mailInitial));
  const detailId = useId();
  const basculer = (): void => setOuvert((o) => !o);
  // 🔴 (Arno, 26/11/2026) les noms : ceux des seuls locataires du bloc (sans date) — jamais un locataire classé ailleurs
  const nomsConcernes = concernes.flatMap((l) => l.locataires);
  const noms = nomsConcernes.length > 0 ? nomsConcernes.join(', ') : m.locataires.join(', ');
  const sansCopro = m.coproprieteId === null;
  // 🔴🔴 (Arno, 16/12/2026, 11h08) le dernier mail parti du module de ses locataires (dans « Mail envoyé, demande en cours ») ; aucun : rien
  const dernier = dernierMailParti(concernes);
  // 🔴🔴 (Arno, 25/11/2026) « tout bloc locataire qui inclut des échanges mails doit apparaître dans le bloc original, en dessous du cartouche de statut
  //    […] qui indique le nombre de mails échangés » : ici aussi, le total des locataires du bloc (envoyés + reçus) et le plus récent
  const echanges = concernes.flatMap((l) => (l.echanges !== undefined ? [l.echanges] : []));
  const total = echanges.length === 0 ? null : { fils: echanges.flatMap((e) => e.fils), nombre: echanges.reduce((n, e) => n + e.nombre, 0),
    dernierLe: echanges.map((e) => e.dernierLe).filter((d): d is string => d !== null).sort().at(-1) ?? null,
    // 🔴 (Arno, 30/11/2026, 21h08) les reçus non lus de ses locataires (l'enveloppe du bloc) ; aucun n'est lisible : rien
    nonLus: echanges.some((e) => typeof e.nonLus === 'number') ? echanges.reduce((n, e) => n + (e.nonLus ?? 0), 0) : null };
  return (
    <li className="vgp-ligne vgp-ligne--manque" data-vgp-manque={m.cle} data-vgp-ouvert={ouvert ? '1' : '0'}>
      <div className="vgp-ligne-tete" onClick={basculer}>
        <button type="button" className="vgp-chevron" aria-expanded={ouvert} aria-controls={detailId} onClick={(e) => { e.stopPropagation(); basculer(); }}
          aria-label={ouvert ? 'Replier les locataires concernés' : 'Déplier les locataires concernés'} data-vgp-deplier>{ouvert ? '▾' : '▸'}</button>
        <div className="vgp-ligne-gauche">
          <p className="vgp-ligne-adresse vgp-une-ligne" title={m.libelle} data-vgp-adresse>{m.libelle}</p>
          <p className="vgp-nom vgp-une-ligne" title={noms} data-vgp-noms data-vgp-locataires={nomsConcernes.length}>{noms}</p>
          <p className="vgp-ligne-limite vgp-ligne-manque vgp-une-ligne" data-vgp-ce-qui-manque={sansCopro ? 'copropriete' : m.manque.join(',')}>
            {/* 🔴 Arno (23/11/2026) — un bien sans copropriété : « Bien sans copropriété » (compté dans la pastille) */}
            {sansCopro ? <><span className="vgp-sans-copro" data-vgp-bien-sans-copro>Bien sans copropriété</span> Aucune copropriété</>
              : `Manque : ${m.manque.map((x) => MOT_MANQUE[x]).join(' et ')}`}</p>
          {/* 🔴🔴 (Arno, 16/12/2026, 11h08) « Mail envoyé, demande en cours » : la date du dernier envoi et son destinataire */}
          {dernier !== null && <p className="vgp-dernier-mail vgp-une-ligne" title={phraseDernierMail(dernier.m, dernier.l, aujourdhui)} data-vgp-dernier-mail>
            {phraseDernierMail(dernier.m, dernier.l, aujourdhui)}</p>}
        </div>
        <div className="vgp-ligne-droite" onClick={(e) => e.stopPropagation()}>
          {mentionMailsEchanges(total) !== null && <span className="vgp-ligne-ago"><PhraseEchanges e={total} /></span>}
          <span className="vgp-ligne-boutons">
            <button type="button" className="svv-btn svv-btn-outline gst-btn vgp-restituer" onClick={() => onCompleter(m)} data-vgp-completer={m.cle}>
              {sansCopro ? 'Créer la copropriété' : 'Fiche copropriété'}</button>
            {/* 🔴🔴 (Arno, 30/11/2026, 20h42) un seul locataire : son « Faire restitution » à droite de la tête, comme dans les autres catégories */}
            {concernes.length === 1 && <button type="button" className="svv-btn svv-btn-outline gst-btn vgp-restituer" onClick={() => onRestituer(concernes[0])}
              data-vgp-restituer-concerne={concernes[0].sortieId}>{LIBELLE_FAIRE_RESTITUTION}</button>}
          </span>
        </div>
      </div>
      <div id={detailId} className="vgp-ligne-detail" hidden={!ouvert} data-vgp-detail>
        {concernes.length === 0 ? <p className="loc-muet">Aucun locataire en attente.</p> : (
          <ul className="vgp-liste vgp-concernes">{concernes.map((l) => (
            // 🔴 (Arno, 24/11/2026, 23h53) « il y a toujours des doublons » : l'adresse n'est redite que si le logement est à une autre adresse de la copropriété
            <ConcerneDuBloc key={l.sortieId} l={l} seul={concernes.length === 1} deplie={ouvert} aujourdhui={aujourdhui} onRestituer={onRestituer}
              logement={dejaDit(m.libelle, l.logement) ? null : l.logement ?? `Bien ${l.lotId}`} />
          ))}</ul>
        )}
      </div>
    </li>
  );
}

/**
 * ══ 🔴🔴 Arno (30/11/2026, 21h08) — « devant la ligne d'information qui donne le nombre d'échanges mails […] mettre une enveloppe en rouge devant cette
 * phrase si dans cet espace mail au moins un mail n'a pas été ouvert » : la phrase « n mails échangés — dernier le … » INCHANGÉE (texte, compte, date,
 * place), précédée de l'enveloppe quand au moins un mail REÇU de la conversation de la ligne n'a jamais été ouvert (`mentionNonLus`) ; infobulle et texte
 * accessible « n mail(s) non lu(s) ». Aucune enveloppe si tout est lu, s'il n'y a aucun échange, ou si l'état n'est pas lisible.
 */
export function PhraseEchanges({ e }: { e: EchangesVingt | null | undefined }) {
  const phrase = mentionMailsEchanges(e);
  if (phrase === null) return null;
  const nonLus = mentionNonLus(e);
  return (
    <span className="vgp-mails-ligne">
      {nonLus !== null && (
        <span className="vgp-enveloppe" role="img" aria-label={nonLus} title={nonLus} data-vgp-non-lus={e?.nonLus ?? 0}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor"
            d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm1.4 2L12 12.2 19.6 7H4.4ZM20 8.3l-7.4 5.1a1 1 0 0 1-1.2 0L4 8.3V17h16V8.3Z" /></svg>
        </span>)}
      <span className="vgp-mails-echanges vgp-une-ligne" data-vgp-mails-echanges={e!.nombre} title={nombreDeMailsEchanges(e!.nombre)}>{phrase}</span>
    </span>);
}

/** 🔴 (Arno, 24/11/2026, 23h16) les gestes d'une ligne qui sortent de l'écran : ouvrir la fiche Copropriété (puis tout relire).
 *  🔴🔴 (17/12/2026) exporté pour la fiche du bien (« Suivis et historiques »), qui le fournit à `useMailDeLaLigne`. */
export const GestesLigne = createContext<{ onFiche: (c: { immeuble: string | null; lotId: number }) => void; mail?: MailVingt | null; mailInitial?: number | null;
  /** 🔴 (23h52) la ligne visée par l'adresse l'a utilisé : il est oublié (et retiré de l'adresse) */ onMailInitialConsomme?: () => void; onRelire?: () => void;
  /** 🔴🔴 (Arno, 16/12/2026, 11h08) un mail vient d'être envoyé depuis une ligne de « Dates / copropriétés manquantes » (et le nombre de ses mails partis
   *  avant lui) : l'écran se relit jusqu'à ce qu'il compte */ onMailParti?: (sortieId: number, avant: number) => void }>({ onFiche: () => {} });

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 17h18) LE CADRE, « PROPRE ET STRUCTURÉ » ══════════════════════════════════════════════════════════════════════════════════════
 * « refais-moi en intégrant de bien structurer le nouveau bloc de saisie, car là c'est vraiment le bazar, ça doit être propre et structuré. » Six cases de
 * même largeur et même hauteur (① sortie · ② clôture · ③ exercice / ④ dernière AGO · ⑤ prochaine AGO · ⑥ montant ; une colonne quand la place manque),
 * chacune : le titre, la valeur en gras sur une ligne (« À renseigner » en orange si elle manque), UNE action sous la valeur. La saisie est REPLIÉE :
 * « Saisir » / « Modifier » ; ouverte, le champ et, sur la même ligne, « Enregistrer » et « Annuler » (Échap = Annuler) ; UNE seule saisie ouverte dans
 * tout l'écran ; enregistrée, la case se referme sur la nouvelle valeur et « ✓ Enregistré ».
 */
const SaisieCadre = createContext<{ ouvert: string | null; ouvrir: (cle: string | null) => void; retour: RetourEnregistre | null; signaler: (cle: string, phrase: string) => void }>(
  { ouvert: null, ouvrir: () => {}, retour: null, signaler: () => {} });

/** Une case du cadre : le titre, la valeur, une note, une action (toutes les cases ont cette structure). */
function CaseCadre({ cle, titre, donnees, valeur, manque = false, note = null, action = null, enregistree = false, deuxLignes = false }: {
  cle: string; titre: string; donnees: Record<string, string>; valeur: ReactNode; manque?: boolean; note?: ReactNode; action?: ReactNode; enregistree?: boolean; deuxLignes?: boolean }) {
  return (
    <div className="vgp-cellule" data-vgp-case={cle}>
      <dt className="vgp-cellule-titre">{titre}</dt>
      <dd className="vgp-cellule-corps" {...donnees}>
        <span className="vgp-cellule-ligne">
          <span className={`${deuxLignes ? 'vgp-cellule-lignes' : 'vgp-cellule-valeur'}${manque ? ' vgp-a-renseigner' : ''}`} data-vgp-case-valeur={cle}>{valeur}</span>
          {enregistree && <BadgeEnregistre cle={cle} />}
        </span>
        {note}
        {action !== null && <span className="vgp-cellule-action">{action}</span>}
      </dd>
    </div>);
}

/**
 * La saisie OUVERTE d'une case : le champ, « Enregistrer » (principal) et « Annuler », sur UNE ligne ; Échap = Annuler. Le champ prend le focus à l'ouverture.
 */
function SaisieEnLigne({ champ, enregistrer, annuler, envoi, pret, cle }: { champ: ReactNode; enregistrer: () => void; annuler: () => void; envoi: boolean; pret: boolean; cle: string }) {
  return (
    <span className="vgp-cellule-saisie" data-vgp-case-saisie={cle}
      onKeyDown={(e) => { if (e.key === 'Escape' && !envoi) { e.preventDefault(); e.stopPropagation(); annuler(); } }}>
      {champ}
      <button type="button" className="svv-btn svv-btn-primary vgp-cellule-enregistrer" onClick={enregistrer} disabled={envoi || !pret} data-vgp-case-enregistrer={cle}>
        {envoi ? 'Envoi…' : 'Enregistrer'}</button>
      <button type="button" className="vgp-cellule-annuler" onClick={annuler} disabled={envoi} data-vgp-case-annuler={cle}>Annuler</button>
    </span>);
}

/** Le bouton discret d'une case repliée : « Saisir » (valeur vide) ou « Modifier » (valeur connue). */
const BoutonSaisir = ({ connue, onClick, cle }: { connue: boolean; onClick: () => void; cle: string }) => (
  <button type="button" className="vgp-cellule-bouton" onClick={onClick} data-vgp-case-ouvrir={cle}>{connue ? 'Modifier' : 'Saisir'}</button>);

/**
 * ⑥ LE MONTANT DES 20 % RETENUS (🔴🔴 Arno, 25/11/2026, 22h06) : « 400,00 € » et son origine (calculé sur le dépôt / saisi à la main), en note ; sans montant :
 * « À renseigner » et « Saisir » (ajout seul, 516 — un montant enregistré ne se modifie pas ici ; la ligne est relue). Même modèle que les dates.
 */
function CaseMontant({ l }: { l: LigneVingtPourcent }) {
  const { onRelire } = useContext(GestesLigne);
  const { ouvert, ouvrir, retour, signaler } = useContext(SaisieCadre);
  const cle = `${l.sortieId}:montant`;
  const estOuvert = ouvert === cle;
  const [saisie, setSaisie] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [enregistre, setEnregistre] = useState<number | null>(null);
  // la case s'ouvre toujours vierge : la saisie abandonnée (Annuler, Échap, une autre case ouverte) est oubliée
  const ouvrirVierge = (): void => { setSaisie(''); setRefus(null); ouvrir(cle); };
  const donnees = { 'data-vgp-montant-vingt': '' };
  const enregistree = retour?.cle === cle;
  // 🔴 (Arno, 16/12/2026, 17h18) « la case se referme et affiche la nouvelle valeur » : enregistré, le montant se montre TOUT DE SUITE (saisi à la main) —
  // la relecture le remplace dès qu'elle arrive
  const montant: MontantVingt | null | undefined = l.montantVingt === null && enregistre !== null ? { montant: enregistre, origine: 'saisi', depot: null } : l.montantVingt;
  if (montant === undefined) return <CaseCadre cle="montant" titre="Montant retenu (20 %)" donnees={donnees} valeur="—" />;
  if (montant !== null) {
    return <CaseCadre cle="montant" titre="Montant retenu (20 %)" donnees={donnees} valeur={montantFr(montant.montant)} enregistree={enregistree}
      note={<span className="vgp-cellule-note vgp-montant-origine" data-vgp-montant-origine={montant.origine}>{origineDite(montant)}</span>} />;
  }
  const enregistrer = async (): Promise<void> => {
    setEnvoi(true); setRefus(null);
    const motif = await geste({ action: 'montant-20-saisi', sortieId: l.sortieId, montant: saisie }, { propre: true });
    setEnvoi(false);
    if (motif !== null) { setRefus(motif); return; }
    const lu = montantEuros(saisie);
    if (typeof lu === 'number') setEnregistre(lu);
    ouvrir(null);
    signaler(cle, 'Montant des 20 % enregistré');
    onRelire?.();
  };
  return <CaseCadre cle="montant" titre="Montant retenu (20 %)" donnees={donnees} valeur={MOT_A_RENSEIGNER} manque enregistree={enregistree}
    note={estOuvert && refus !== null ? <span className="cp-refus" role="alert" data-vgp-case-refus="montant">{refus}</span> : null}
    action={estOuvert
      ? <SaisieEnLigne cle="montant" envoi={envoi} pret={saisie.trim() !== ''} enregistrer={() => { void enregistrer(); }} annuler={() => ouvrir(null)}
          champ={<ChampNombre value={saisie} onChange={(e) => { setSaisie(e.target.value); setRefus(null); }} placeholder="ex. 400,00" aria-label="Montant des 20 % retenus (€)"
            disabled={envoi} autoFocus data-vgp-montant-champ />} />
      : <BoutonSaisir cle="montant" connue={false} onClick={ouvrirVierge} />} />;
}

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 15h48) UNE DATE DE LA COPROPRIÉTÉ, AFFICHÉE ET SAISISSABLE DANS LE CADRE ══════════════════════════════════════════════════════
 * « en dessous on doit pouvoir saisir ou modifier cette date, qui vient directement instruire la fiche copropriété » : la valeur, puis le champ et
 * « Enregistrer » (le même geste pour les trois dates : `vingt-date`, écrit sur la COPROPRIÉTÉ, journalisé — jamais sur la ligne). Enregistrée, l'écran se
 * relit : la ligne change de catégorie si son AGO a changé. Clôture « jj/mm » ; AGO : un champ date.
 */
function CaseDate({ l, champ, titre, donnees }: { l: LigneVingtPourcent; champ: ChampDateVingt; titre: string; donnees: Record<string, string> }) {
  const { onRelire } = useContext(GestesLigne);
  const { ouvert, ouvrir, retour, signaler } = useContext(SaisieCadre);
  const cle = `${l.sortieId}:${champ}`;
  const estOuvert = ouvert === cle;
  const actuelleLue = champ === 'cloture' ? (l.arrete === null ? '' : jourMoisFr(l.arrete)) : champ === 'derniere' ? (l.derniereAgo ?? '') : (l.prochaineAgo ?? '');
  // 🔴 (Arno, 16/12/2026, 17h18) « la case se referme et affiche la nouvelle valeur » : TOUT DE SUITE, sans attendre la relecture — qui la remplace dès
  // qu'elle apporte autre chose que l'ancienne valeur (la règle du serveur fait foi)
  const [enregistree, setEnregistree] = useState<{ valeur: string; avant: string } | null>(null);
  const actuelle = enregistree !== null && enregistree.avant === actuelleLue ? enregistree.valeur : actuelleLue;
  const [saisie, setSaisie] = useState(actuelle);
  const [refus, setRefus] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const titreId = useId();
  // la case s'ouvre sur la valeur ENREGISTRÉE (celle de la ligne relue) : la saisie abandonnée (Annuler, Échap, une autre case ouverte) est oubliée
  const ouvrirSurLaValeur = (): void => { setSaisie(actuelle); setRefus(null); setConfirmer(false); ouvrir(cle); };
  // la fenêtre se ferme à Échap comme « Revenir » (la saisie reste)
  useEffect(() => {
    if (!confirmer) return undefined;
    const clavier = (e: KeyboardEvent): void => { if (e.key === 'Escape' && !envoi) { e.stopPropagation(); setConfirmer(false); } };
    window.addEventListener('keydown', clavier);
    return () => window.removeEventListener('keydown', clavier);
  }, [confirmer, envoi]);
  const libelle = LIBELLE_CHAMP_DATE[champ];
  // 🔴 (Arno, 16/12/2026, 17h18) un bien SANS copropriété : la valeur, SANS bouton (le bandeau du cadre dit quoi faire d'abord)
  const sansCopro = l.copropriete === null || l.copropriete.id === null;
  const envoyer = async (confirme: boolean): Promise<void> => {
    setEnvoi(true); setRefus(null);
    const motif = await geste({ action: 'vingt-date', coproprieteId: l.copropriete?.id ?? null, champ, valeur: saisie.trim(), ...(confirme ? { confirme: true } : {}) }, { propre: true });
    setEnvoi(false);
    setConfirmer(false);
    if (motif !== null) { setRefus(motif); return; }
    // la case se referme sur la nouvelle valeur, « ✓ Enregistré » ; l'écran se relit (la ligne change de catégorie, les compteurs suivent, sans recharger)
    const jm = champ === 'cloture' ? lireJourMois(saisie) : null;
    setEnregistree({ valeur: jm !== null ? jourMoisFr(jm) : saisie.trim(), avant: actuelleLue });
    ouvrir(null);
    signaler(cle, `${libelle} enregistrée`);
    onRelire?.();
  };
  // 🔴🔴 (Arno, 16/12/2026, 15h48, point 4) une date DÉJÀ enregistrée : la fenêtre d'abord ; une première saisie (date vide) part sans fenêtre
  const enregistrer = (): void => { if (actuelle !== '') setConfirmer(true); else void envoyer(false); };
  const dite = (x: string): string => (x === '' ? '' : champ === 'cloture' ? x : dateFr(x));
  const fenetre = confirmer && estOuvert && createPortal(
    <div className="vgp-voile vgp-voile--confirmation" data-vgp-date-fenetre={champ}>
      <div className="vgp-boite vgp-boite--confirmation" role="alertdialog" aria-modal="true" aria-labelledby={titreId}>
        <h2 id={titreId} className="vgp-titre">Modifier la date de la copropriété ?</h2>
        <p className="vgp-aide" data-vgp-date-fenetre-texte>{phraseModificationCopro(l.copropriete?.nom ?? l.copropriete?.libelle ?? '', l.biensGeres)}</p>
        <p className="vgp-aide" data-vgp-date-fenetre-recap>{libelle} : {dite(actuelle)} → {dite(saisie.trim())}</p>
        <div className="vgp-actions">
          <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setConfirmer(false)} disabled={envoi} data-vgp-date-revenir autoFocus>Revenir</button>
          <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => { void envoyer(true); }} disabled={envoi} data-vgp-date-valider>
            {envoi ? 'Enregistrement…' : 'Valider'}</button>
        </div>
      </div>
    </div>, hoteDeLaFenetre());
  const champSaisie = champ === 'cloture'
    ? <input type="text" inputMode="numeric" placeholder="ex. 31/12" maxLength={5} value={saisie} disabled={envoi} aria-label={`${libelle} (jj/mm)`} autoFocus
        onChange={(e) => { setSaisie(e.target.value); setRefus(null); }} data-vgp-date-champ={champ} />
    : <input type="date" value={saisie} disabled={envoi} aria-label={libelle} autoFocus onChange={(e) => { setSaisie(e.target.value); setRefus(null); }} data-vgp-date-champ={champ} />;
  return (
    <>
      <CaseCadre cle={champ} titre={titre} donnees={{ ...donnees, 'data-vgp-date-copro': champ }} manque={actuelle === ''} enregistree={retour?.cle === cle}
        valeur={<span data-vgp-date-valeur={champ}>{actuelle === '' ? MOT_A_RENSEIGNER : dite(actuelle)}</span>}
        note={estOuvert && refus !== null ? <span className="cp-refus" role="alert" data-vgp-date-refus={champ}>{refus}</span> : null}
        action={sansCopro ? null : estOuvert
          ? <SaisieEnLigne cle={champ} envoi={envoi} pret={saisie.trim() !== '' && saisie.trim() !== actuelle} enregistrer={enregistrer} annuler={() => ouvrir(null)} champ={champSaisie} />
          : <BoutonSaisir cle={champ} connue={actuelle !== ''} onClick={ouvrirSurLaValeur} />} />
      {fenetre}
    </>);
}
/** La fenêtre de confirmation s'ouvre au niveau de l'écran (elle couvre tout, et garde le thème clair / sombre de l'administration). */
const hoteDeLaFenetre = (): HTMLElement => document.querySelector<HTMLElement>('.svv-adm-root') ?? document.body;

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 17h18) LE CADRE DES SIX CASES, dans l'ordre d'Arno : « 1. date de sortie, 2. date de clôture d'exercice, 3. date d'exercice
 * concerné, 4. dernière AGO, 5. prochaine AGO, 6. montant retenu ». Au-dessus : la copropriété quand elle n'est pas déjà dite (règle du 24/11) ; un bien SANS
 * copropriété : UN bandeau « Créez d'abord la copropriété pour saisir ces dates » et le bouton « Créer la copropriété » (le même geste que sur la ligne) ;
 * ses cases ② ④ ⑤ disent leur valeur sans bouton, le montant ⑥ reste saisissable.
 */
function CadreDates({ l, dansUnBloc }: { l: LigneVingtPourcent; dansUnBloc: boolean }) {
  const { onFiche } = useContext(GestesLigne);
  const adresse = l.logement ?? `Bien ${l.lotId}`;
  const sansCopro = l.copropriete === null || l.copropriete.id === null;
  const ex = exerciceEnLignes(l.suivi);
  return (
    <div className="vgp-cadre" data-vgp-encadre-sortie>
      {/* 🔴 (Arno, 24/11/2026, 23h53) jamais en doublon : la copropriété n'est dite que si elle n'est pas déjà l'adresse de la ligne (ni le bloc) */}
      {!dansUnBloc && l.copropriete !== null && !dejaDit(l.copropriete.libelle, adresse) && (
        <p className="vgp-cadre-copro" data-vgp-copropriete>Copropriété : <strong>{l.copropriete.libelle}</strong>{l.copropriete.aRattacher ? ' (à rattacher à une copropriété)' : ''}</p>)}
      {sansCopro && (
        <div className="vgp-cadre-bandeau" data-vgp-sans-copro-bandeau>
          <span>{BANDEAU_SANS_COPRO}</span>
          <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => onFiche({ immeuble: l.immeuble ?? null, lotId: l.lotId })} data-vgp-creer-copro-bandeau>Créer la copropriété</button>
        </div>)}
      <dl className="vgp-grille" data-vgp-grille>
        <CaseCadre cle="sortie" titre="Date de sortie" donnees={{ 'data-vgp-date-sortie': '' }} valeur={dateFr(l.dateSortie)} />
        <CaseDate l={l} champ="cloture" titre="Date de clôture d’exercice" donnees={{ 'data-vgp-cloture': '' }} />
        <CaseCadre cle="exercice" titre="Exercice concerné" donnees={{ 'data-vgp-exercice': '' }} manque={ex === null} deuxLignes={ex !== null}
          valeur={ex === null ? MOT_A_RENSEIGNER : <><span>{ex.cloture}</span>{' '}<span>{ex.ago}{ex.estimee && <>{' '}<small className="vgp-cellule-estimee" data-vgp-estimee>estimée</small></>}</span></>}
          note={ex === null ? <span className="vgp-cellule-note" data-vgp-note-cloture>date de clôture manquante</span> : null} />
        <CaseDate l={l} champ="derniere" titre="Dernière AGO" donnees={{ 'data-vgp-derniere-ago': '' }} />
        <CaseDate l={l} champ="prochaine" titre="Prochaine AGO" donnees={{ 'data-vgp-prochaine-ago': '' }} />
        <CaseMontant l={l} />
      </dl>
    </div>);
}

/**
 * 🔴🔴 Arno (30/11/2026, 20h42) — « harmoniser les lignes de la catégorie "date/copropriété manquante" sur le modèle des autres catégories » : ce que la
 * colonne « Exercice concerné » et « Dernière AGO » disent quand la date MANQUE — le manque, en clair, sans inventer de date. Ailleurs : comme avant. PUR.
 */
export const MOT_SANS_COPROPRIETE = 'À renseigner — aucune copropriété';
export const MOT_SANS_AGO_OFFICIELLE = 'Aucune AGO officielle';
export function exerciceDit(l: Pick<LigneVingtPourcent, 'copropriete' | 'suivi'>): string {
  // 🔴🔴 (Arno, 16/12/2026, 15h48, point 3) « Exercice clos le 31/12/2026 → AGO du 12/05/2027 » : l'exercice ET l'AGO qui concerne la restitution (celle qui
  //    range la ligne dans sa catégorie) ; avant : « Exercice clos le 31/12/2026 » seul
  return l.copropriete === null && l.suivi.exercice === null ? MOT_SANS_COPROPRIETE : exerciceEtAgo(l.suivi);
}
export function derniereAgoDite(l: Pick<LigneVingtPourcent, 'copropriete' | 'suivi' | 'derniereAgo'>): string {
  if (l.derniereAgo) return dateFr(l.derniereAgo);
  if (l.copropriete === null) return MOT_SANS_COPROPRIETE;
  return l.suivi.etat === 'ok' ? 'non renseignée' : MOT_SANS_AGO_OFFICIELLE;
}

/**
 * ══ 🔴🔴 LE CORPS DÉPLIÉ D'UNE SORTIE — UN SEUL COMPOSANT pour toutes les catégories, « Dates / copropriétés manquantes » comprise (Arno, 30/11/2026, 20h42) ══
 * L'encadré gris (Date de sortie · Exercice concerné · Dernière AGO · Montant retenu (20 %), avec sa saisie quand il n'a pas été enregistré en amont —
 * le MÊME champ, la même route, les mêmes contrôles), puis LOCATAIRE / PROPRIÉTAIRE et « Envoyer un mail », puis les « Échanges (N) » et le module.
 * `dansUnBloc` : la ligne est dans un bloc de copropriété (« Dates / copropriétés manquantes ») — la copropriété est déjà dite par le bloc et le manque
 * par l'encadré : ni colonne « Copropriété », ni phrase « Pas de date limite … » en doublon.
 */
function CorpsDeLaLigne({ l, deplie, ouvertInitial, dansUnBloc = false }: { l: LigneVingtPourcent; deplie: boolean; ouvertInitial: boolean; dansUnBloc?: boolean }) {
  // 🔴🔴 (Arno, 30/11/2026, 16h39) le mail de la ligne : le code partagé par toutes les catégories (`useMailDeLaLigne`)
  const { bouton, suite } = useMailDeLaLigne(l, ouvertInitial, dansUnBloc);
  const s = l.suivi;
  return <>
    {/* 🔴🔴 (Arno, 25/11/2026, 22h06) « encapsuler toute la ligne avec ces différents éléments pour bien la faire ressortir à l'intérieur de l'espace
        locataire » ; 🔴🔴 (Arno, 16/12/2026, 17h18) refait « propre et structuré » : six cases, dans l'ordre d'Arno (`CadreDates`) */}
    <CadreDates l={l} dansUnBloc={dansUnBloc} />
    <Coordonnees c={l.contacts} unSeulLocataire={l.locataires.length <= 1} action={bouton} />
    {/* 🔴🔴 (Arno, 25/11/2026) « Échanges (N) » (la liste « Mails envoyés depuis cette page » y est fondue) et le module : le code partagé */}
    <div className="vgp-concerne-echanges" data-vgp-concerne-echanges={dansUnBloc ? l.sortieId : undefined}>{suite(deplie)}</div>
    {!dansUnBloc && s.etat !== 'ok' && <p className="vgp-alerte vgp-alerte--sans" data-vgp-alerte-texte>Pas de date limite — {s.mention} : à compléter dans la fiche Copropriété.</p>}
  </>;
}

/** Ce qui manque à une ligne SANS date calculable (« Dates / copropriétés manquantes »), à la place de la date. PUR. */
export function manquesDeLaLigne(l: Pick<LigneVingtPourcent, 'copropriete' | 'suivi' | 'arrete'>): string[] {
  if (l.copropriete === null) return ['Aucune copropriété'];
  return [...(l.suivi.etat !== 'ok' ? ['Dernière AGO manquante'] : []), ...(l.arrete === null ? ['Arrêté des comptes manquant'] : [])];
}

/**
 * 🔴🔴 Arno (24/11/2026, 23h16) — « chaque bloc de locataire est trop important : le limiter à deux lignes qui se déploient à la demande. Jamais
 * d'information en doublon. » UNE ligne par sortie (colocataires ensemble) : à gauche l'adresse du bien puis le(s) nom(s) ; à droite l'AGO qui compte
 * (ou ce qui manque, en orange), « Fiche copropriété » (« Créer la copropriété » si aucune) et « Restitution faite ». Un clic sur la ligne (hors
 * boutons) déplie le détail : RIEN de ce qui est déjà sur la ligne.
 */
function LigneLocataire({ l, aujourdhui, onRestituer }: { l: LigneVingtPourcent; aujourdhui: string; onRestituer: (l: LigneVingtPourcent) => void }) {
  // 🔴 (Arno, 25/11/2026) une AGO PROJETÉE dont la date limite est passée : « AGO à confirmer — saisir la date officielle » (orange), à la place
  //    de la mention de date provisoire (une seule ligne réservée sous l'étiquette)
  const aConfirmer = agoAConfirmer(l, aujourdhui);
  const { onFiche, mailInitial, onMailInitialConsomme } = useContext(GestesLigne);
  const [ouvert, setOuvert] = useState(mailInitial === l.sortieId);
  // 🔴 (23h52) ouverte une fois par l'adresse : le n° est aussitôt oublié (une nouvelle apparition de la ligne, après une recherche, reste FERMÉE)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule fois, à la première apparition
  useEffect(() => { if (mailInitial === l.sortieId) onMailInitialConsomme?.(); }, []);
  const detailId = useId();
  const s = l.suivi;
  const alerte = s.etat === 'ok' ? s.alerte : 'sans';
  const basculer = (): void => setOuvert((o) => !o);
  const manques = s.etat === 'ok' ? [] : manquesDeLaLigne(l);
  const adresse = l.logement ?? `Bien ${l.lotId}`;
  const noms = l.locataires.length > 0 ? l.locataires.join(', ') : `Sortie n° ${l.sortieId}`;
  // 🔴 (01/12/2026) l'enveloppe de la ligne est PARTAGÉE avec le suivi des entretiens (`CarteLigneSuivi`) : le rendu est le même qu'avant
  return (
    <CarteLigneSuivi classes={`vgp-ligne--${alerte}`} donnees={{ 'data-vgp-sortie': l.sortieId, 'data-vgp-alerte': alerte }} ouvert={ouvert} onBasculer={basculer} detailId={detailId}
      gauche={<>
        {/* 🔴 (Arno, 24/11/2026, 23h40) À GAUCHE, trois lignes : l'adresse, le(s) nom(s), la date limite et son compte à rebours */}
          <p className="vgp-ligne-adresse vgp-une-ligne" title={adresse} data-vgp-adresse>{adresse}</p>
          <p className="vgp-nom vgp-une-ligne" title={noms} data-vgp-noms>{noms}</p>
          {s.etat === 'ok' ? (() => {
            const c = compteAReboursVingt(s);
            // le compte à rebours ne se tronque JAMAIS : à l'ordinateur seule la date cède de la place ; au téléphone la ligne passe sur deux lignes réservées
            return <p className="vgp-ligne-limite" data-vgp-limite={s.limite}><span className="vgp-limite-texte vgp-une-ligne">Restitution au plus tard le {dateFr(s.limite)}</span>{' '}
              <span className={`vgp-rebours vgp-rebours--${c.ton}`} data-vgp-rebours={c.ton}>{c.texte}</span></p>;
          })() : <p className="vgp-ligne-limite vgp-ligne-manque vgp-une-ligne" data-vgp-manque-ligne={manques.join(',')}>{manques.join(' · ')}</p>}
      </>}
      droite={<>
        {/* À DROITE : l'étiquette colorée de l'AG (et, dessous, la mention de date provisoire), puis les deux boutons */}
          <span className="vgp-ligne-ago">
            {s.etat === 'ok' && (() => { const e = etiquetteAgo(s.ago); return <span className={`vgp-etiquette vgp-etiquette--${e.ton}`} data-vgp-ago={`${s.ago.date}:${s.ago.statut}`}>{e.texte}</span>; })()}
            <span className="vgp-incertaine vgp-une-ligne" {...(aConfirmer ? { 'data-vgp-ago-a-confirmer': '' } : s.etat === 'ok' && s.incertaine ? { 'data-vgp-incertaine': '' } : { 'aria-hidden': true })}>
              {aConfirmer ? MENTION_AGO_A_CONFIRMER : s.etat === 'ok' && s.incertaine ? MENTION_DATE_PROVISOIRE : '\u00a0'}</span>
            {/* 🔴🔴 (Arno, 26/11/2026) « une copropriété qui n'a que l'arrêté des comptes manquant reste signalée dans la ligne du locataire, à sa catégorie,
                avec la mention « date provisoire — arrêté manquant » » : quand « AGO à confirmer » occupe la ligne réservée, la mention vient dessous */}
            {aConfirmer && s.etat === 'ok' && s.incertaine && <span className="vgp-incertaine vgp-une-ligne" data-vgp-incertaine="">{MENTION_DATE_PROVISOIRE}</span>}
            {/* 🔴🔴 (Arno, 25/11/2026) « avant même d'ouvrir le bloc locataire, sous le cartouche de statut de l'AGO, on doit voir si ce bloc a fait usage
                de la boîte mail et combien de mails ont été échangés » (envoyés + reçus) ; rien s'il n'y en a aucun */}
            <PhraseEchanges e={l.echanges} />
            {/* 🔴🔴 (Arno, 14/12/2026, décision (A) ②) le décompte de charges reçu et validé : la capsule (pas de catégorie à part) et le lien du document */}
            {l.decompte != null && <CapsuleDecompte d={l.decompte} />}
          </span>
          <span className="vgp-ligne-actions">
          <span className="vgp-ligne-boutons">
            {/* 🔴🔴 (Arno, 03/12/2026) l'enveloppe de la conversation, à GAUCHE de la fiche ; au clic, la ligne se déplie sur ses « Échanges » (lecture seule) */}
            <EnveloppeLigne e={l.enveloppe} repere={String(l.sortieId)} onOuvrir={() => allerALaConversation(() => setOuvert(true), `[data-vgp-sortie="${l.sortieId}"]`)} />
            <button type="button" className="svv-btn svv-btn-outline gst-btn vgp-restituer" onClick={() => onFiche({ immeuble: l.immeuble ?? null, lotId: l.lotId })}
              data-vgp-fiche={l.sortieId}>{l.copropriete === null ? 'Créer la copropriété' : 'Fiche copropriété'}</button>
            {/* 🔴 Arno (24/11/2026) — « Restitution faite » : la fenêtre (inchangée) ; enregistrée, la ligne quitte la liste */}
            <button type="button" className="svv-btn svv-btn-outline gst-btn vgp-restituer" onClick={() => onRestituer(l)} data-vgp-restituer={l.sortieId}>{LIBELLE_FAIRE_RESTITUTION}</button>
          </span>
          </span>
      </>}
      // le détail : RIEN de ce qui est déjà sur la ligne (ni la date limite, ni le compte à rebours, ni l'AG)
      detail={<CorpsDeLaLigne l={l} deplie={ouvert} ouvertInitial={mailInitial === l.sortieId} />} />
  );
}

/** 🔴 Arno (24/11/2026) — la fenêtre « Restitution faite » : date, montant restitué, montant retenu au titre des charges (facultatif), commentaire. */

/**
 * 🔴 Arno (24/11/2026) — « Restitutions faites (N) », repliée, en bas de page : l'historique, avec « Annuler » (journalisé) en cas d'erreur.
 * 🔴🔴 (Arno, 25/11/2026, 22h51) « le listing des locataires qui y sont arrivés s'affiche par défaut avec le même format que dans les catégories
 * précédentes, c'est-à-dire le bloc originel de 3 lignes, qui est déployable » : une ligne par restitution (`LigneFaite`), repliée.
 */
function RestitutionsFaites({ faites, onAnnule, ouvert, onBasculer }: { faites: readonly RestitutionFaite[]; onAnnule: () => void } & Repli) {
  return (
    <section className={`vgp-bloc vgp-faites${teinte('faites')}`} data-vgp-teinte={TEINTES_BLOCS_VINGT.faites} aria-label={TITRE_RESTITUTIONS_FAITES} data-vgp-faites={faites.length}>
      <details open={ouvert} onToggle={(e) => onBasculer(e.currentTarget.open)} className="vgp-repli">
        <summary className="vgp-titre">{TITRE_RESTITUTIONS_FAITES} ({faites.length})</summary>
        {faites.length === 0 ? <p className="loc-muet" data-vgp-faites-aucune>Aucune restitution enregistrée.</p> : (
          <ul className="vgp-liste">{faites.map((f) => <LigneFaite key={f.id} f={f} onAnnule={onAnnule} />)}</ul>
        )}
      </details>
    </section>
  );
}

/** 🔴 (Arno, 25/11/2026, 22h51) la 3e ligne d'une restitution faite : « Restitution validée le 21/11/2026 — 243,60 € restitués ». PUR. */
export const ligneRestitutionValidee = (f: Pick<RestitutionFaite, 'date' | 'montantRestitue'>): string =>
  `${LIBELLE_RESTITUTION_VALIDEE_LE} ${dateFr(f.date)} — ${montantFr(f.montantRestitue)} restitués`;

/**
 * 🔴🔴 (Arno, 25/11/2026, 22h51) — UNE restitution faite, au format des lignes des catégories :
 *  - NIVEAU 1 (replié) : l'adresse, le(s) nom(s), « Restitution validée le JJ/MM/AAAA — X,XX € restitués » ; à droite la capsule de l'AGO et
 *    « N mails échangés — dernier le … », puis « Fiche copropriété » ;
 *  - NIVEAU 2 (déplié) : l'encadré habituel (Date de sortie, Exercice concerné, Dernière AGO, 20 % retenus à la sortie), locataire et propriétaire,
 *    un deuxième encadré « Restitution » (validée le, montant restitué, montant retenu, motif, enregistrée par, commentaire s'il existe), « Échanges (N) »
 *    (en lecture : la restitution est faite, pas de « Répondre »), puis « Annuler » (annulation de la restitution, avec confirmation).
 */
function LigneFaite({ f, onAnnule }: { f: RestitutionFaite; onAnnule: () => void }) {
  const { onFiche } = useContext(GestesLigne);
  const [ouvert, setOuvert] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [maintenant] = useState(() => new Date());
  const detailId = useId();
  const l = f.ligne;
  const s = l?.suivi;
  const basculer = (): void => setOuvert((o) => !o);
  const annuler = async (): Promise<void> => {
    setEnvoi(true); setRefus(null);
    const motif = await geste({ action: 'restitution-20-annuler', restitutionId: f.id });
    setEnvoi(false);
    if (motif !== null) { setRefus(motif); return; }
    setConfirmer(false); onAnnule();
  };
  const adresse = f.logement ?? l?.logement ?? `Sortie n° ${f.sortieId}`;
  const noms = f.locataires.length > 0 ? f.locataires.join(', ') : `Sortie n° ${f.sortieId}`;
  return (
    <li className="vgp-ligne vgp-ligne--faite" data-vgp-faite={f.id} data-vgp-ouvert={ouvert ? '1' : '0'}>
      <div className="vgp-ligne-tete" onClick={basculer}>
        <button type="button" className="vgp-chevron" aria-expanded={ouvert} aria-controls={detailId} onClick={(e) => { e.stopPropagation(); basculer(); }}
          aria-label={ouvert ? 'Replier le détail' : 'Déplier le détail'} data-vgp-deplier>{ouvert ? '▾' : '▸'}</button>
        <div className="vgp-ligne-gauche">
          <p className="vgp-ligne-adresse vgp-une-ligne" title={adresse} data-vgp-adresse>{adresse}</p>
          <p className="vgp-nom vgp-une-ligne" title={noms} data-vgp-noms>{noms}</p>
          <p className="vgp-ligne-limite vgp-une-ligne" data-vgp-faite-validee={f.date}>{ligneRestitutionValidee(f)}</p>
        </div>
        <div className="vgp-ligne-droite" onClick={(e) => e.stopPropagation()}>
          <span className="vgp-ligne-ago">
            {s !== undefined && s.etat === 'ok' && (() => { const e = etiquetteAgo(s.ago); return <span className={`vgp-etiquette vgp-etiquette--${e.ton}`} data-vgp-ago={`${s.ago.date}:${s.ago.statut}`}>{e.texte}</span>; })()}
            <PhraseEchanges e={f.echanges} />
          </span>
          {l !== undefined && (
            <span className="vgp-ligne-actions">
              <span className="vgp-ligne-boutons">
                <EnveloppeLigne e={f.enveloppe} repere={`faite-${f.id}`} onOuvrir={() => allerALaConversation(() => setOuvert(true), `[data-vgp-faite="${f.id}"]`)} />
                <button type="button" className="svv-btn svv-btn-outline gst-btn vgp-restituer" onClick={() => onFiche({ immeuble: l.immeuble ?? null, lotId: l.lotId })}
                  data-vgp-fiche-faite={f.id}>{l.copropriete === null ? 'Créer la copropriété' : 'Fiche copropriété'}</button>
              </span>
            </span>)}
        </div>
      </div>
      <div id={detailId} className="vgp-ligne-detail" hidden={!ouvert} data-vgp-detail>
        {/* l'encadré habituel des lignes ; « 20 % retenus à la sortie » : le montant global initial (22h51, copie 5) */}
        <dl className="vgp-dl vgp-dl-sortie" data-vgp-encadre-sortie>
          {l !== undefined && !(l.copropriete !== null && dejaDit(l.copropriete.libelle, adresse)) && (
            <div><dt>Copropriété</dt><dd data-vgp-copropriete>{l.copropriete === null ? 'Bien sans copropriété' : l.copropriete.libelle}</dd></div>)}
          <div><dt>Date de sortie</dt><dd>{dateFr(f.dateSortie)}</dd></div>
          {s !== undefined && <div><dt>Exercice concerné</dt><dd data-vgp-exercice>{libelleExercice(s.exercice)}</dd></div>}
          {l !== undefined && <div><dt>Dernière AGO</dt><dd data-vgp-derniere-ago>{l.derniereAgo ? dateFr(l.derniereAgo) : 'non renseignée'}</dd></div>}
          {f.montantVingt !== undefined && <div><dt>20 % retenus à la sortie</dt><dd data-vgp-faite-montant-vingt>{f.montantVingt === null ? 'non renseigné' : montantFr(f.montantVingt.montant)}</dd></div>}
        </dl>
        <Coordonnees c={l?.contacts} unSeulLocataire={f.locataires.length <= 1} />
        {/* le deuxième encadré : la restitution (22h51, copie 4 : « Restitution validée le » ; « Montant retenu » suivi de « Motif ») */}
        <div className="vgp-encadre" data-vgp-encadre-restitution>
          <p className="vgp-coord-titre">Restitution</p>
          <dl className="vgp-dl">
            <div><dt>{LIBELLE_RESTITUTION_VALIDEE_LE}</dt><dd data-vgp-faite-date>{dateFr(f.date)}</dd></div>
            <div><dt>Montant restitué</dt><dd data-vgp-faite-montant>{montantFr(f.montantRestitue)}</dd></div>
            {f.montantRetenuCharges !== null && <div><dt>Montant retenu</dt><dd data-vgp-faite-retenu>{montantFr(f.montantRetenuCharges)}</dd></div>}
            {f.motifDifference != null && <div><dt>Motif</dt><dd data-vgp-faite-motif>{f.motifDifference}</dd></div>}
            {/* 🔴 (Arno, 26/11/2026) « Prénom NOM » (l'adresse mail en dernier recours), « le JJ/MM/AAAA à HHhMM » */}
            <div><dt>Enregistrée par</dt><dd data-vgp-faite-par>{f.par}, le {dateFr(f.le.slice(0, 10))} à {f.le.slice(11, 13)}h{f.le.slice(14, 16)}</dd></div>
            {/* 🔴 (Arno, 25/11/2026, 23h42) « COMMENTAIRE » devient « NOTE INTERNE » (non envoyée aux tiers) */}
            {f.commentaire !== null && <div><dt>Note interne</dt><dd data-vgp-faite-commentaire>{f.commentaire}</dd></div>}
          </dl>
        </div>
        {/* 🔴🔴 (Arno, 25/11/2026) les échanges de la SORTIE, en lecture (la restitution est faite : pas de « Répondre » ici) ; lus à l'ouverture de la ligne */}
        {ouvert && <EchangesLigne l={f} maintenant={maintenant} onLu={onAnnule} />}
        {confirmer ? (
          <div className="vgp-confirmer" role="group" aria-label="Confirmer l’annulation" data-vgp-confirmer-annulation={f.id}>
            <p className="vgp-aide">Annuler cette restitution ? Elle reste dans l’historique du dossier, et le locataire revient dans la liste « 20 % à restituer ».</p>
            <div className="vgp-actions">
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setConfirmer(false)} disabled={envoi}>Non, garder</button>
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => { void annuler(); }} disabled={envoi} data-vgp-annuler-oui={f.id}>Oui, annuler</button>
            </div>
            {refus !== null && <p className="cp-refus" role="alert">{refus}</p>}
          </div>
        ) : <button type="button" className="svv-btn svv-btn-outline gst-btn vgp-restituer" onClick={() => { setRefus(null); setConfirmer(true); }} data-vgp-annuler={f.id}>Annuler</button>}
      </div>
    </li>
  );
}

/**
 * 🔴 Arno (24/11/2026) — LE MODE ESSAI de l'alerte par mail : le mail tel qu'il partirait, lu (GET) — rien n'est envoyé, rien n'est écrit.
 * 🔴 (25/11/2026) plus un bloc à part : une rubrique DANS « Alerte restitution en retard ».
 */
function AlerteMail({ api }: { api: string }) {
  const [vu, setVu] = useState<{ etat: 'rien' } | { etat: 'charge' } | { etat: 'erreur'; message: string }
    | { etat: 'ok'; mail: { a: string[]; objet: string; texte: string; nombre: number } | null }>({ etat: 'rien' });
  const voir = async (): Promise<void> => {
    setVu({ etat: 'charge' });
    try {
      const r = await fetch(`${api}?alerteVingtEssai=1`, { cache: 'no-store' });
      const d = await r.json() as { etat?: string; data?: { mail?: { a: string[]; objet: string; texte: string; nombre: number } | null }; message?: string };
      setVu(d.etat === 'ok' ? { etat: 'ok', mail: d.data?.mail ?? null } : { etat: 'erreur', message: d.message ?? 'Lecture impossible.' });
    } catch { setVu({ etat: 'erreur', message: 'Lecture impossible : le serveur n’a pas répondu.' }); }
  };
  return (
    <div className="vgp-alerte-mail" data-vgp-alerte-mail>
        <p className="vgp-coord-titre">Alerte par mail</p>
        <p className="loc-muet vgp-aide">Tous les 2 jours, le matin à partir de 8 h (heure de Paris), s’il y a au moins un locataire en « Alerte restitution en retard », un mail
          récapitulatif part à l’adresse de la Gestion. Aucun mail si personne n’est en retard ; jamais deux fois le même jour.</p>
        <button type="button" className="svv-btn svv-btn-outline gst-btn vgp-restituer" onClick={() => { void voir(); }} disabled={vu.etat === 'charge'} data-vgp-alerte-essai>
          Voir le mail tel qu’il partirait (essai : rien n’est envoyé)</button>
        {vu.etat === 'charge' && <p className="loc-muet" role="status">Lecture…</p>}
        {vu.etat === 'erreur' && <p className="cp-refus" role="alert">{vu.message}</p>}
        {vu.etat === 'ok' && (vu.mail === null
          ? <p className="loc-muet" data-vgp-alerte-aucune>Aucun locataire en « Alerte restitution en retard » : aucun mail ne partirait.</p>
          : <div className="vgp-carte" data-vgp-alerte-apercu>
            <dl className="vgp-dl"><div><dt>À</dt><dd>{vu.mail.a.join(', ')}</dd></div><div><dt>Objet</dt><dd data-vgp-alerte-objet>{vu.mail.objet}</dd></div></dl>
            <pre className="vgp-texte" data-vgp-alerte-texte-mail>{vu.mail.texte}</pre>
          </div>)}
    </div>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme ; cibles de 44 px ; une colonne au telephone. */
export const CSS_VINGT_POURCENT = `
.vgp{display:flex;flex-direction:column;gap:14px;min-width:0}
.vgp-bloc{display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--color-svv-line);border-radius:16px;background:var(--color-svv-field);min-width:0}
.vgp-manquantes--a-faire,.vgp-cat--a-faire{border-color:var(--color-svv-red)}
/* 🔴 (Arno, 25/11/2026, 10h14) « pour les 2 blocs gris d'extrémité, agrandir légèrement l'espace avec les autres blocs en contact pour bien les
   dissocier du process coloré » : l'écart vaut le DOUBLE de celui des blocs colorés (14 px de gap + 14 px), à l'ordinateur comme au téléphone */
.vgp-bloc.vgp-manquantes{margin-bottom:14px}
.vgp-bloc.vgp-faites{margin-top:14px}
.vgp-repli{display:flex;flex-direction:column;gap:10px;min-width:0}
.vgp-repli > summary{cursor:pointer;min-height:44px;list-style:none}
.vgp-repli > summary::-webkit-details-marker{display:none}
.vgp-repli > summary::before{content:'▸';display:inline-block;width:1em;color:var(--color-svv-muted)}
.vgp-repli[open] > summary::before{content:'▾'}
.vgp-repli[open] > summary{margin-bottom:10px}
/* 🔴 (Arno, 25/11/2026) les trames par catégorie : fond = -fond ; liseré et fond du titre = -accent ; encre du thème (contraste vérifié en épreuve) */
.vgp-bloc.vgp-teinte{background:var(--vgp-fond);border:2px solid var(--vgp-accent);padding:0 14px 14px;overflow:hidden}
.vgp-bloc.vgp-teinte:has(> .vgp-repli:not([open])){padding-bottom:0}
/* replié, Chrome garde l'écart du flex avant le contenu caché : aucune bande de trame sous le titre */
.vgp-teinte > .vgp-repli:not([open]){gap:0}
.vgp-teinte > .vgp-repli > summary{margin-inline:-14px;padding:8px 14px;background:var(--vgp-accent);color:var(--color-svv-ink)}
.vgp-teinte > .vgp-repli > summary::before{color:var(--color-svv-ink)}
.vgp-teinte--alerte{--vgp-fond:var(--color-svv-vgp-alerte-fond);--vgp-accent:var(--color-svv-vgp-alerte-accent)}
.vgp-teinte--urgence{--vgp-fond:var(--color-svv-vgp-urgence-fond);--vgp-accent:var(--color-svv-vgp-urgence-accent)}
.vgp-teinte--agpassee{--vgp-fond:var(--color-svv-vgp-agpassee-fond);--vgp-accent:var(--color-svv-vgp-agpassee-accent)}
.vgp-teinte--preparer{--vgp-fond:var(--color-svv-vgp-preparer-fond);--vgp-accent:var(--color-svv-vgp-preparer-accent)}
.vgp-teinte--attente{--vgp-fond:var(--color-svv-vgp-attente-fond);--vgp-accent:var(--color-svv-vgp-attente-accent)}
.vgp-teinte--faites{--vgp-fond:var(--color-svv-vgp-faites-fond);--vgp-accent:var(--color-svv-vgp-faites-accent)}
.vgp-alerte-mail{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px dashed var(--vgp-accent);border-radius:12px;background:var(--color-svv-surface)}
.vgp-capsules{margin-left:auto;display:flex;flex-direction:column;align-items:flex-end;gap:3px}
.vgp-capsule{display:inline-block;padding:1px 9px;border-radius:999px;font-size:.75rem;font-weight:800;line-height:1.35;white-space:nowrap;border:1px solid}
.vgp-capsule--vert{background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);border-color:var(--color-svv-green)}
.vgp-capsule--rouge{background:var(--color-svv-red-soft);color:var(--color-svv-red-dark);border-color:var(--color-svv-red)}
.vgp-capsule--zero{background:var(--color-svv-field);color:var(--color-svv-muted);border-color:var(--color-svv-line-strong);cursor:default}
/* 🔴 (Arno, 25/11/2026) les capsules filtrent : boutons ; la capsule active a un contour plus marque (sans decaler la mise en page) */
button.vgp-capsule{font:inherit;font-size:.75rem;font-weight:800;line-height:1.35;cursor:pointer;margin:0}
button.vgp-capsule:focus-visible{outline:2px solid var(--color-svv-ink);outline-offset:2px}
button.vgp-capsule[aria-pressed="true"]{box-shadow:0 0 0 2px currentColor}
.vgp-filtre-actif{margin:0;font-size:.85rem;font-weight:700;color:var(--color-svv-ink)}
.vgp-sous-liste{margin-top:6px;padding-left:10px;border-left:3px solid var(--color-svv-line-strong)}
.vgp-dl dd.vgp-depasse{color:var(--color-svv-red);font-weight:800}
.vgp-titre{margin:0;font-size:1.05rem;font-weight:800;color:var(--color-svv-ink);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.vgp-pastille{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;padding:0 7px;border-radius:999px;background:var(--color-svv-red);color:var(--color-svv-surface);font-size:.8rem;font-weight:800}
.vgp-pastille.vgp-pastille--vert{background:var(--color-svv-green-ink)}
.vgp-aide{margin:0;font-size:.9rem}
.vgp-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.vgp-carte{display:flex;flex-direction:column;gap:6px;padding:12px;border:1px solid var(--color-svv-line);border-radius:12px;background:var(--color-svv-surface);min-width:0;overflow-wrap:anywhere}
.vgp-carte--depassee{border-left:4px solid var(--color-svv-red)}
.vgp-carte--proche{border-left:4px solid var(--color-svv-urgence-orange)}
.vgp-nom{margin:0;font-weight:800;color:var(--color-svv-ink)}
.vgp-sans-copro{margin:0;align-self:flex-start;padding:2px 10px;border-radius:999px;font-size:.78rem;font-weight:800;text-transform:uppercase;letter-spacing:.02em;background:var(--color-svv-amber-soft);color:var(--color-svv-ink);border:1px solid var(--color-svv-urgence-orange)}
.vgp-manque,.vgp-locataires{margin:0;color:var(--color-svv-ink)}
.vgp-completer{align-self:flex-start;min-height:44px;width:auto}
.vgp-dl{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr));gap:6px 16px;margin:0}
.vgp-dl > div{display:flex;flex-direction:column;gap:1px;min-width:0}
/* 🔴 (Arno, 25/11/2026, 22h06) l'encadré de la ligne de détail : fond légèrement teinté (tiré de l'encre du thème : clair comme sombre), bord arrondi ;
   les rubriques côte à côte à l'ordinateur, en pile au téléphone */
.vgp-dl-sortie{grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));padding:10px 14px;border-radius:12px;border:1px solid var(--color-svv-line);
  background:color-mix(in srgb,var(--color-svv-ink) 4%,transparent)}
.vgp-encadre{display:flex;flex-direction:column;gap:6px;padding:10px 14px;border-radius:12px;border:1px solid var(--color-svv-line);background:color-mix(in srgb,var(--color-svv-ink) 4%,transparent);min-width:0}
.vgp-encadre > .vgp-dl{grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr))}
.vgp-encadre > .vgp-coord-titre{margin:0}
.vgp-dl dt{font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.03em;color:var(--color-svv-muted)}
.vgp-dl dd{margin:0;color:var(--color-svv-ink)}
.vgp-dl dd.vgp-orange{color:var(--color-svv-orange)}
.vgp-mails-ligne{display:inline-flex;align-items:center;gap:4px;min-width:0;max-width:100%}
.vgp-mails-ligne > .vgp-mails-echanges{min-width:0}
.vgp-enveloppe{flex:0 0 auto;display:inline-flex;color:var(--color-svv-red)}
.vgp-projetee{font-style:italic;text-decoration:underline dashed;text-underline-offset:3px}
.vgp-officielle{font-weight:700}
.vgp-incertaine,.vgp-inconnue{color:var(--color-svv-urgence-orange);font-weight:700}
.vgp-alerte{margin:0;padding:8px 10px;border-radius:10px;font-weight:700;background:var(--color-svv-field);color:var(--color-svv-ink);border:1px solid var(--color-svv-line-strong)}
.vgp-alerte--depassee{background:var(--color-svv-red-soft);color:var(--color-svv-red-dark);border-color:var(--color-svv-red)}
.vgp-alerte--proche{background:var(--color-svv-amber-soft);border-color:var(--color-svv-urgence-orange)}
.vgp-alerte--sans{border-style:dashed;color:var(--color-svv-muted)}
.vgp-restituer{align-self:flex-start;min-height:44px;width:auto}
.vgp-recherche{position:relative;display:block;width:100%;min-width:0}
.vgp-recherche input{box-sizing:border-box;width:100%;min-height:44px;padding:8px 44px 8px 12px;border:1px solid var(--color-svv-line-strong);border-radius:10px;
  background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-size:.95rem}
.vgp-recherche input::-webkit-search-cancel-button{display:none}
.vgp-recherche-effacer{position:absolute;right:4px;top:50%;transform:translateY(-50%);width:40px;height:40px;border:0;border-radius:8px;background:none;color:var(--color-svv-muted);font:inherit;font-size:1.3rem;cursor:pointer}
.vgp-aucun-resultat{margin:0;padding:12px 14px;border:1px dashed var(--color-svv-line-strong);border-radius:12px}
.vgp-ligne{display:flex;flex-direction:column;gap:6px;padding:8px 10px;border:1px solid var(--color-svv-line);border-radius:12px;background:var(--color-svv-surface);min-width:0}
.vgp-ligne--depassee{border-left:4px solid var(--color-svv-red)}
.vgp-ligne--proche{border-left:4px solid var(--color-svv-urgence-orange)}
/* 🔴 (Arno, 26/11/2026, 11h36) « rien ne se chevauche : le texte passe à la ligne dans sa colonne, le bouton garde sa place » : 92 px devient une hauteur
   MINIMALE — la même pour toutes les lignes ordinaires ; seule une ligne dont l'étiquette ou les mentions passent à la ligne grandit */
.vgp-ligne-tete{display:flex;align-items:center;gap:10px;cursor:pointer;min-width:0;min-height:92px;box-sizing:border-box}
.vgp-chevron{flex:0 0 auto;width:32px;min-height:44px;border:0;background:none;color:var(--color-svv-muted);font:inherit;font-size:1rem;cursor:pointer}
/* 🔴 (26/11/2026) la gauche cède la place EN PREMIER (adresse et nom ont déjà leurs points de suspension), jusqu'à 8,5 rem ; ensuite seulement la droite
   se resserre et l'étiquette passe à la ligne (voir .vgp-ligne-droite) */
.vgp-ligne-gauche{flex:1 1 auto;min-width:8.5rem;display:flex;flex-direction:column;gap:2px}
.vgp-une-ligne{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.vgp-ligne-adresse{margin:0;color:var(--color-svv-ink);font-size:.9rem}
.vgp-ligne-limite{margin:0;color:var(--color-svv-ink);font-size:.85rem;display:flex;align-items:baseline;gap:4px;min-width:0;white-space:nowrap}
.vgp-limite-texte{flex:0 1 auto}
.vgp-rebours{font-weight:800;flex:0 0 auto}
.vgp-rebours--gris{color:var(--color-svv-muted);font-weight:700}
.vgp-rebours--rouge{color:var(--color-svv-red)}
/* 🔴 (Arno, 25/11/2026) le compte à rebours « J-15 » (de l'AG à la date limite) passe en ROUGE ; « AG dans N jours » reste gris */
.vgp-rebours--normal{color:var(--color-svv-red)}
/* 🔴 (26/11/2026) la partie droite garde toute sa largeur (étiquette sur une ligne) tant que la gauche a ses 8,5 rem ; au-delà, elle est plafonnée à
   « la ligne moins la gauche minimale et le chevron » et c'est l'étiquette qui passe à la ligne — avant, plafonnée à 60 %, elle écrasait l'étiquette
   sur les boutons */
.vgp-ligne-droite{flex:0 0 auto;display:flex;align-items:center;gap:10px;justify-content:flex-end;cursor:default;max-width:calc(100% - 8.5rem - 52px)}
.vgp-ligne-ago{display:flex;flex-direction:column;align-items:flex-end;gap:2px;min-width:9.5rem;flex:1 1 auto;text-align:right}
/* 🔴 (26/11/2026) l'étiquette et les mentions orange passent à la ligne dans LEUR colonne (avant : l'étiquette, insécable, débordait sur « Fiche
   copropriété », et les mentions étaient coupées par des points de suspension) — rien n'est retiré ni raccourci */
.vgp-ligne-ago .vgp-etiquette{white-space:normal;max-width:100%;box-sizing:border-box}
.vgp-ligne-ago .vgp-une-ligne{white-space:normal;overflow:visible;text-overflow:clip}
.vgp-etiquette{display:inline-block;padding:3px 10px;border-radius:999px;font-size:.82rem;font-weight:800;white-space:nowrap;border:1px solid}
.vgp-etiquette--rouge{background:var(--color-svv-red-soft);color:var(--color-svv-red-dark);border-color:var(--color-svv-red)}
.vgp-etiquette--vert{background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);border-color:var(--color-svv-green)}
.vgp-ligne-ago .vgp-incertaine{font-size:.78rem;max-width:100%}
/* 🔴🔴 (Arno, 14/12/2026, décision (A) ②) « Décompte reçu — prêt à restituer » : la teinte du bloc du décompte (vert feuille, « information complémentaire ») */
.vgp-decompte{display:inline-flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:3px 8px;max-width:100%}
.vgp-decompte-capsule{display:inline-block;padding:1px 9px;border-radius:999px;font-size:.75rem;font-weight:800;line-height:1.35;border:1px solid var(--color-svv-complementaire);background:var(--color-svv-complementaire-soft);color:var(--color-svv-complementaire)}
.vgp-decompte-texte{font-size:.85rem;color:var(--color-svv-ink)}
.vgp-decompte-lien{font-size:.8rem;font-weight:700;color:var(--color-svv-ink);text-decoration:underline;text-underline-offset:2px}
.vgp-ligne-manque{font-weight:700;color:var(--color-svv-urgence-orange-texte)}
.vgp-ligne-boutons{display:flex;gap:6px}
.vgp-ligne-actions{display:flex;flex-direction:column;align-items:flex-end;gap:2px;min-width:0;flex:0 0 auto}
.vgp-mails-echanges{font-size:.75rem;font-weight:700;color:var(--color-svv-muted);max-width:100%}
.vgp-montant-origine{font-size:.8rem}
.vgp-montant-rappel{margin:0;font-weight:700;color:var(--color-svv-ink)}
/* 🔴🔴 (Arno, 16/12/2026, 17h18) LE CADRE DES SIX CASES — « propre et structuré » : même largeur, même hauteur, même structure (titre / valeur / action) ;
   trois par ligne quand la place le permet, une colonne sinon (le cadre mesure sa propre largeur : téléphone, colonne étroite) */
.vgp-cadre{container-type:inline-size;display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:12px;border:1px solid var(--color-svv-line);
  background:color-mix(in srgb,var(--color-svv-ink) 4%,transparent)}
.vgp-cadre-copro{margin:0;font-size:.85rem;color:var(--color-svv-muted)}
.vgp-cadre-copro strong{color:var(--color-svv-ink)}
.vgp-cadre-bandeau{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 12px;padding:8px 12px;border-radius:10px;
  border:1px solid var(--color-svv-orange);background:var(--color-svv-orange-soft);color:var(--color-svv-ink);font-weight:600}
.vgp-grille{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:1fr;gap:10px;margin:0}
@container (max-width:860px){.vgp-grille{grid-template-columns:minmax(0,1fr)}}
.vgp-cellule{display:flex;flex-direction:column;gap:6px;min-width:0;padding:10px;box-sizing:border-box;border-radius:10px;border:1px solid var(--color-svv-line);
  background:var(--color-svv-surface)}
/* au téléphone, la place d'une date entière à côté de « Enregistrer » et « Annuler » (après les règles qu'elle resserre) */
@media (max-width:480px){.vgp-cadre{padding:8px}.vgp-cellule{padding:10px 8px}}
.vgp-cellule-titre{margin:0;font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.03em;color:var(--color-svv-muted)}
.vgp-cellule-corps{margin:0;flex:1;display:flex;flex-direction:column;gap:4px;min-width:0}
.vgp-cellule-ligne{display:flex;align-items:center;gap:8px;min-width:0}
.vgp-cellule-valeur{min-width:0;font-weight:700;color:var(--color-svv-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vgp-cellule-lignes{display:flex;flex-direction:column;min-width:0;font-weight:700;color:var(--color-svv-ink)}
.vgp-cellule-lignes > span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vgp-cellule-valeur.vgp-a-renseigner,.vgp-cellule-lignes.vgp-a-renseigner{color:var(--color-svv-orange)}
.vgp-cellule-estimee{font-size:.75rem;font-weight:600;color:var(--color-svv-muted)}
.vgp-cellule-note{font-size:.78rem;color:var(--color-svv-muted)}
.vgp-cellule-action{margin-top:auto;display:flex;align-items:center;min-width:0;padding-top:2px}
.vgp-cellule-bouton{min-height:44px;padding:0 12px;border-radius:8px;border:1px solid var(--color-svv-line-strong);background:transparent;color:var(--color-svv-ink);
  font:inherit;font-size:.85rem;font-weight:600;cursor:pointer}
.vgp-cellule-bouton:hover{border-color:var(--color-svv-line-strong-hover)}
.vgp-cellule-bouton:focus-visible,.vgp-cellule-annuler:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.vgp-cellule-saisie{display:flex;align-items:center;gap:4px;flex-wrap:nowrap;width:100%;min-width:0}
.vgp-cellule-saisie input{flex:1 1 auto;width:100%;min-width:0;min-height:44px;box-sizing:border-box;border:1px solid var(--color-svv-line-strong);border-radius:8px;
  padding:2px 4px;background:var(--color-svv-field);color:var(--color-svv-ink);font:inherit;font-size:.82rem}
.vgp-cellule-saisie input::-webkit-calendar-picker-indicator{margin-left:2px;padding:0}
.vgp-cellule-saisie .vgp-cellule-enregistrer{flex:none;width:auto;min-height:44px;padding:0 8px;font-size:.8rem;white-space:nowrap}
.vgp-cellule-annuler{flex:none;width:auto;min-height:44px;padding:0 2px;border:0;background:transparent;color:var(--color-svv-muted);font:inherit;font-size:.8rem;font-weight:600;
  text-decoration:underline;cursor:pointer;white-space:nowrap}
.vgp-cellule-bouton{width:auto}
/* 🔴 (Arno, 16/12/2026 : au téléphone, les champs passent à 16 px — Safari iPhone ne zoome plus, globals.css) la ligne ouverte se resserre d'autant pour
   qu'une date entière tienne encore à côté de « Enregistrer » et « Annuler », sur la même ligne (après les règles qu'elle resserre) */
@media (max-width:480px){.vgp-cellule-saisie{gap:2px}.vgp-cellule-saisie input{padding:2px}.vgp-cellule-saisie input::-webkit-calendar-picker-indicator{margin-left:0}
  .vgp-cellule-annuler{padding:0}}
.vgp-orange{color:var(--color-svv-orange);font-weight:700}
.vgp-concerne-echanges{flex:1 1 100%;min-width:0;display:flex;flex-direction:column;gap:8px}
.vgp-ligne-boutons .gst-btn{margin:0;width:auto;min-height:44px;white-space:nowrap}
.vgp-ligne-detail{padding:8px 0 2px 42px;display:flex;flex-direction:column;gap:6px}
.vgp-ligne-detail[hidden]{display:none}
.vgp-ligne--manque{border-left:4px solid var(--color-svv-urgence-orange)}
.vgp-ligne-manque .vgp-sans-copro{margin-right:6px;padding:1px 8px}
.vgp-concernes{gap:6px}
.vgp-concerne{display:flex;flex-direction:column;gap:6px;padding:8px 0;border-top:1px solid var(--color-svv-line);min-width:0}
.vgp-concerne--seul{border-top:0;padding-top:0}
.vgp-concerne-tete{display:flex;align-items:center;justify-content:space-between;gap:6px 10px;min-width:0}
.vgp-coords-ligne{display:flex;align-items:flex-start;gap:10px 16px;min-width:0}
.vgp-coords-ligne > .vgp-coords{flex:1 1 auto}
.vgp-envoyer-mail{flex:0 0 auto;margin:0;width:auto;min-height:44px;white-space:nowrap;text-decoration:none;display:inline-flex;align-items:center}
/* 🔴🔴 (Arno, 15/12/2026) le bouton rouge « Envoyer un mail » (20 % et Entretiens) : un focus clavier bien visible, clair et sombre */
.vgp-envoyer-mail:focus-visible{outline:3px solid var(--color-svv-ink);outline-offset:2px}
/* 🔴🔴 (Arno, 15/12/2026) « en thème sombre aussi, fond rouge foncé de la charte et texte BLANC » — « Les autres boutons rouges de la tuile Location ne
   changent pas » : le rouge de la charte et le blanc dans les DEUX thèmes (jetons --color-svv-red-charte, jamais redéfinis en sombre), survol plus foncé ;
   désactivé, le gris du bouton principal reste */
.vgp-envoyer-mail.svv-btn-primary:not(:disabled){background:var(--color-svv-red-charte);color:var(--color-svv-red-charte-texte)}
.vgp-envoyer-mail.svv-btn-primary:not(:disabled):hover{background:var(--color-svv-red-charte-dark)}
.vgp-mail{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--color-svv-line-strong);border-radius:12px;background:var(--color-svv-surface);min-width:0}
.vgp-mail-modele{display:flex;flex-direction:column;gap:3px;font-size:.88rem;font-weight:700;min-width:0}
.vgp-mail-modele > :nth-child(2){max-width:520px;font-weight:400}
.vgp-mail-module{display:flex;flex-direction:column;gap:6px;min-width:0}
.vgp-coords{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:4px 16px;min-width:0}
.vgp-coord{display:flex;flex-direction:column;gap:1px;min-width:0}
.vgp-coord-titre{margin:0;font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.03em;color:var(--color-svv-muted)}
.vgp-coord-ligne{margin:0;font-size:.85rem;color:var(--color-svv-ink);overflow-wrap:anywhere;line-height:1.35}
.vgp-coord-ligne a{color:var(--color-svv-ink);text-decoration:underline;text-underline-offset:2px}
.vgp-coord-nom{font-weight:700}
.vgp-coord .vgp-contact{display:flex;flex-direction:column;gap:1px;min-width:0;padding:3px 0}
.vgp-coord .vgp-contact + .vgp-contact{border-top:1px solid var(--color-svv-line);margin-top:3px;padding-top:6px}
.vgp-concerne-texte{min-width:0;overflow-wrap:anywhere;font-size:.88rem;color:var(--color-svv-ink)}
.vgp-concerne .gst-btn{margin:0;width:auto;min-height:44px;white-space:nowrap}
.vgp-texte{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;font-size:.88rem;color:var(--color-svv-ink)}
.vgp-voile{position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;background:color-mix(in srgb, var(--color-svv-ink) 45%, transparent)}
.vgp-boite{width:min(560px,100%);max-height:calc(100dvh - 24px);overflow:auto;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:16px;
  border:1px solid var(--color-svv-line);background:var(--color-svv-surface);color:var(--color-svv-ink)}
.vgp-voile.vgp-voile--confirmation{z-index:91}
.vgp-champ{display:flex;flex-direction:column;gap:3px;font-size:.88rem;font-weight:700;min-width:0}
.vgp-champ input,.vgp-champ textarea{min-height:44px;box-sizing:border-box;width:100%;padding:8px 10px;border:1px solid var(--color-svv-line-strong);border-radius:10px;
  background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-weight:400}
.vgp-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
.vgp-actions .gst-btn{min-height:44px;width:auto;margin:0}
.vgp-confirmer{display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:10px;border:1px solid var(--color-svv-line-strong);background:var(--color-svv-field)}
/* 🔴 (Arno, 24/11/2026, 23h40) 390 px : les 3 lignes de gauche en haut, l'étiquette AG puis les boutons pleine largeur dessous ; la hauteur suit le
   contenu, mais chaque élément tient sur UNE ligne (et la place de la mention est gardée) : même hauteur entre blocs d'une même catégorie */
@media (max-width:640px){ .vgp-ligne-tete{flex-wrap:wrap;height:auto;align-items:flex-start} .vgp-ligne-gauche{flex:1 1 calc(100% - 42px)}
  .vgp-ligne-droite{flex:1 1 100%;max-width:none;justify-content:stretch;flex-direction:column;align-items:stretch;gap:6px}
  .vgp-ligne-gauche > .vgp-ligne-adresse,.vgp-ligne-gauche > .vgp-nom{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.3;min-height:2.6em}
  .vgp-ligne-gauche > .vgp-ligne-limite{flex-wrap:wrap;white-space:normal;line-height:1.3;height:2.6em;overflow:hidden;row-gap:0}
  .vgp-ligne-gauche > .vgp-ligne-limite .vgp-une-ligne,.vgp-ligne-gauche > .vgp-ligne-limite.vgp-une-ligne{white-space:normal;overflow:visible;text-overflow:clip}
  .vgp-ligne-limite .vgp-sans-copro{line-height:1.2;padding:0 8px}
  .vgp-ligne-ago{align-items:flex-start;text-align:left} .vgp-ligne-actions{align-items:stretch} .vgp-ligne-boutons{flex-direction:column} .vgp-ligne-boutons .gst-btn{width:100%} .vgp-ligne-detail{padding-left:0} .vgp-dl-sortie,.vgp-encadre > .vgp-dl{grid-template-columns:1fr;gap:8px}
  .vgp-concerne-tete{flex-direction:column;align-items:stretch} .vgp-concerne .gst-btn{width:100%}
  .vgp-coords-ligne{flex-direction:column;align-items:stretch} .vgp-envoyer-mail{width:100%;justify-content:center}
  .vgp-completer,.vgp-restituer{align-self:stretch;width:100%} .vgp-actions{flex-direction:column-reverse} .vgp-actions .gst-btn{width:100%} }
/* (Arno, 16/12/2026, 11h08) les deux sous-catégories de « Dates / copropriétés manquantes » : une ligne chacune (chevron, icône, titre, compteur), puis leurs
   blocs en retrait ; jetons de la charte seulement (clair et sombre) ; cible de la ligne ≥ 44 px */
.vgp-sous-categories{gap:10px;margin-top:4px}
.vgp-sous-cat{display:flex;flex-direction:column;gap:8px;min-width:0}
.vgp-sous-cat-tete{display:flex;align-items:center;gap:8px;min-height:44px;box-sizing:border-box;padding:2px 12px 2px 2px;border:1px solid var(--color-svv-line-strong);border-radius:10px;background:var(--color-svv-field);cursor:pointer;min-width:0}
.vgp-sous-cat-icone{display:inline-flex;flex:0 0 auto;color:var(--color-svv-muted)}
.vgp-sous-cat-icone--mail_envoye{color:var(--color-svv-blue)}
.vgp-sous-cat-titre{flex:1 1 auto;min-width:0;font-weight:800;color:var(--color-svv-ink)}
.vgp-sous-cat-compteur{flex:0 0 auto}
.vgp-sous-cat-tete .vgp-sous-cat-compteur{background:var(--color-svv-surface);color:var(--color-svv-ink);border:1px solid var(--color-svv-line)}
.vgp-sous-cat-contenu{padding-left:16px;min-width:0}
.vgp-sous-cat-contenu[hidden]{display:none}
.vgp-dernier-mail{margin:0;font-size:.85rem;line-height:1.2;color:var(--color-svv-ink)}
@media (max-width:640px){ .vgp-sous-cat-contenu{padding-left:0} .vgp-ligne-gauche > .vgp-dernier-mail.vgp-une-ligne{white-space:normal;overflow:visible;text-overflow:clip;line-height:1.3} }
`;
