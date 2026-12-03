'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import type { ApercuRappels } from '../../../../lib/location/rappelEntretienRepo';
import { CONFIGS_SUIVIS } from '../../../../lib/suivis/configSuivis';
import { pastilleDeCategorie, type ReserveModele } from '../../../../lib/suivis/modelesMail';
import { BORNES, erreurNombre, LIBELLES_PERIODICITE, libelleModeleReglage, phraseRelance, texteCreneau, type CleSuiviReglable, type ReglagesSuivi } from '../../../../lib/suivis/reglagesSuivis';
import { calendrierRelances, dateExemple, jourEnLettres } from '../../../../lib/suivis/calendrierRelances';
import { ChampNombre } from './ChampNombre';
import { API_ENTRETIENS, API_LECTURE_LOCATION } from './Entretiens';
import { ListeChoix } from './ListeChoix';
import { SOUS_ONGLETS_SUIVIS, type AdresseSuivi } from './parametresAdresse';
import { BasculeConfirmee, CSS_RAPPELS, dateFr, MOT_PASSAGE, SectionAlertesDate, SectionAlertesGestion, TITRE_INTERRUPTEUR } from './RappelsEntretien';
import { BlocAlertesSuivi, poserInterrupteurAnnuel, type ApercuSuiviAnnuel, type Interrupteur } from './RappelsSuivis';
import { CarteModelesSuivi, CSS_MODELES } from './ModelesSuivi';
import { CarteCategoriesSuivi, type EtatCategories } from './CategoriesSuivi';

/**
 * ══ 🔴🔴 PARAMÈTRES LOCATION › « SUIVIS » (Arno, 03/12/2026) ═════════════════════════════════════════════════════════════════════════════════════════
 * « Fusionner « Rappels d'entretien » et « Suivis annuels » en UN SEUL onglet « Suivis ». Sous cet onglet, une barre de SOUS-ONGLETS, un par suivi. Chaque
 * suivi a SA page dédiée. Jamais deux suivis de nature différente sur la même page. » Les suivis recensés : Entretiens (ses types — chaudière, ramonage,
 * autres — à l'intérieur), Assurance locataire, Assurance PNO, Taxe foncière.
 * STRUCTURE IMPOSÉE, la même pour tous, des cartes séparées avec un titre clair :
 *   1 Envoi automatique du premier mail — l'interrupteur d'AVANT (son état CONSERVÉ), J-x, le créneau, le jour ouvré suivant, le modèle ;
 *   2 Relances automatiques — DÉSACTIVÉES par défaut ; par modèle prérempli : délai depuis le mail précédent, maximum, modèle de relance ;
 *   3 Échéances et périodicité ;
 *   4 Mails qui partiraient au prochain passage (l'existant) + les relances (« Relance n°k ») ;
 *   5 Ignorés au prochain passage (l'existant, la raison en rouge) ;
 *   6 Journal des passages (l'existant) — premiers envois et relances distingués, les arrêts, les modifications des réglages (qui, quand, ancienne → nouvelle) ;
 *   et, pour ne RIEN retirer de l'existant : 8 Alertes au service gestion ; 9 (Entretiens) Alertes internes : date d'entretien à renseigner.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` (les types du dépôt seulement).
 */
const API_SUIVIS = '/api/admin/location/suivis';

/**
 * 🔴🔴 (Arno, 03/12/2026) « Toute modification […] doit être réellement enregistrée, et Arno doit le VOIR » : le bouton « Enregistrer » du PIED de la modale
 * (à côté d'« Annuler », comme les autres onglets des Paramètres), actif dès qu'une valeur a changé et qu'aucune n'est refusée ; « Enregistré ✓ » ensuite.
 * La page du suivi lui dit où elle en est (`PiedSuivisCtx`).
 */
export interface EtatPiedSuivis { modifie: boolean; disponible: boolean; /** 🔴 (03/12/2026) la liste des erreurs, sous le pied — chacune cliquable (elle mène à son champ) */ listeErreurs?: { texte: string; aller?: () => void }[]; erreurs: number; envoi: boolean; message: { ok: boolean; texte: string } | null; enregistrer: () => void }
export const PiedSuivisCtx = createContext<((p: EtatPiedSuivis | null) => void) | null>(null);

/** Les valeurs refusées de la saisie, champ par champ (la clé : le `data-reglage` du champ). PUR. */
export function erreursDeLaSaisie(c: CleSuiviReglable, s: Saisie): Record<string, string> {
  const e: Record<string, string> = {};
  const v = (k: string, t: string, b: readonly [number, number], u = ''): void => { const x = erreurNombre(t, b, u); if (x !== null) e[k] = x; };
  v('joursAvant', s.joursAvant, BORNES.joursAvant, 'jours'); v('heureDebut', s.heureDebut, [0, 23], 'h'); v('heureFin', s.heureFin, [1, 24], 'h');
  if (e.heureDebut === undefined && e.heureFin === undefined && Number(s.heureFin) <= Number(s.heureDebut)) e.heureFin = 'L’heure de fin doit être après l’heure de début.';
  for (const r of s.relances) { v(`relance.${r.modele}.delaiJours`, r.delaiJours, BORNES.delai, 'jours'); v(`relance.${r.modele}.maxRelances`, r.maxRelances, BORNES.max); }
  for (const [k, t] of Object.entries(s.periodicites)) v(`periodicite.${k}`, t, BORNES.periodicite, 'mois');
  if (c === 'taxe_fonciere') {
    if (!/^\s*\d{1,2}\s*\/\s*\d{1,2}\s*$/.test(s.echeance)) e.echeanceMoisJour = 'Un jour et un mois, au format JJ/MM.';
    v('joursFenetre', s.joursFenetre, BORNES.fenetre, 'jours');
  }
  v('cadenceAlerteJours', s.cadenceAlerteJours, BORNES.cadence, 'jours');
  v('plafondMails', s.plafondMails, BORNES.plafondMails, 'mails'); v('plafondJours', s.plafondJours, BORNES.plafondJours, 'jours');
  return e;
}
const cleDe = (a: AdresseSuivi): CleSuiviReglable => SOUS_ONGLETS_SUIVIS.find((x) => x.adresse === a)!.cle;

export function OngletSuivis({ suivi, onSuivi }: { suivi: AdresseSuivi; onSuivi: (s: AdresseSuivi) => void }) {
  return (
    <section className="rpe pls" data-onglet-suivis>
      <style>{CSS_RAPPELS + CSS_SUIVIS + CSS_MODELES}</style>
      <div className="pls-sous" role="tablist" aria-label="Suivis">
        {SOUS_ONGLETS_SUIVIS.map((x) => (
          <button key={x.adresse} type="button" role="tab" aria-selected={suivi === x.adresse} className="pls-sous-onglet" data-sous-suivi={x.adresse}
            onClick={() => onSuivi(x.adresse)}>{x.mot}</button>))}
      </div>
      <PageSuivi key={suivi} cle={cleDe(suivi)} />
    </section>
  );
}

// ── LES DONNÉES ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
interface ApercuRelances {
  disponible: boolean; actives: boolean; jour: string;
  relances: { cle: string; logement: string; nom: string; a: string[]; rang: number; modele: string; origine: string; dernier: string }[];
  arrets: { cle: string; logement: string; nom: string; motif: string }[];
  ignores: { cle: string; logement: string; nom: string; motif: string }[];
}
interface Donnees {
  disponible: boolean; reglages: ReglagesSuivi; defauts: ReglagesSuivi; menu: { cle: string; libelle: string; reserve?: ReserveModele; pour?: 'locataire' | 'proprietaire' }[]; relancables: { cle: string; libelle: string }[];
  relances: ApercuRelances;
  envois: { le: string; jour: string; sorte: 'premier' | 'relance' | 'arret'; rang: number | null; raison: string | null; modele: string | null; logement: string; personne: string }[];
  journal: { le: string; libelle: string; ancienne: string; nouvelle: string; par: string }[];
}
/** L'aperçu du premier mail, le même pour tous les suivis (Entretiens : `ApercuRappels` ; les autres : `ApercuSuiviAnnuel`). */
interface VuePremier {
  disponible: boolean; sansMigration: string | null; jour: string; quinze: boolean; interrupteur: Interrupteur;
  prevus: { cle: string; nom: string; a: string[]; logement: string; detail: string }[];
  ignores: { cle: string; nom: string; logement: string; detail: string | null; motif: string; raison?: string }[];
  passages: { le: string; sorte: string; envoyes: number; ignores: number | null }[];
  annuel: ApercuSuiviAnnuel | null;
}
function vueEntretiens(lu: ApercuRappels): VuePremier {
  return {
    disponible: lu.disponible, sansMigration: lu.disponible ? null : 'Mise à jour de la base à appliquer (migration 529) : aucun rappel automatique ne part, et l’interrupteur ne s’enregistre pas encore.',
    jour: lu.jour, quinze: false, interrupteur: { ...lu.interrupteur, journal: [] },
    prevus: lu.rappels.map((r) => ({ cle: r.cle, nom: r.locataire, a: r.a, logement: r.logement, detail: r.entretiens.map((e) => `${e.libelle} avant le ${e.date !== null ? dateFr(e.date) : '—'}`).join(' · ') })),
    ignores: lu.ignores.map((i) => ({ cle: `${i.cle}:${i.raison}`, nom: i.locataire, logement: i.logement, detail: i.entretiens.join(' · '), motif: i.motif, raison: i.raison })),
    passages: lu.passages.map((p) => ({ le: p.le, sorte: p.sorte, envoyes: p.envoyes, ignores: p.ignores })), annuel: null,
  };
}
function vueAnnuel(lu: ApercuSuiviAnnuel): VuePremier {
  const quinze = lu.quinzeSeptembre === true;
  return {
    disponible: lu.disponible, sansMigration: lu.disponible ? null : 'Mise à jour de la base à appliquer (migration 537) : rien ne part, et les interrupteurs ne s’enregistrent pas encore.',
    jour: lu.jour, quinze, interrupteur: lu.rappel.interrupteur,
    prevus: lu.rappel.prevus.map((r) => ({ cle: `${r.cle}-${r.a.join()}`, nom: r.nom, a: r.a, logement: r.logement,
      detail: quinze ? `${r.biens ?? 1} bien${(r.biens ?? 1) > 1 ? 's' : ''} · avant le ${dateFr(r.echeance)}` : `échéance le ${dateFr(r.echeance)}` })),
    ignores: lu.rappel.ignores.map((i) => ({ cle: `${i.cle}-${i.nom}`, nom: i.nom, logement: i.logement, detail: null, motif: i.motif })),
    passages: lu.rappel.passages.map((p) => ({ le: p.le, sorte: p.sorte, envoyes: p.envoyes, ignores: null })), annuel: lu,
  };
}

// ── LA SAISIE ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
interface Saisie {
  joursAvant: string; heureDebut: string; heureFin: string; reportJourOuvre: boolean; modelePremier: string;
  relances: { modele: string; delaiJours: string; maxRelances: string; modeleRelance: string; actif?: boolean }[];
  periodicites: Record<string, string>; echeance: string; joursFenetre: string; lancement: string; cadenceAlerteJours: string;
  /** 🔴🔴 (Arno, 03/12/2026, 545) le plafond anti-harcèlement */ plafondMails: string; plafondJours: string;
}
const versSaisie = (r: ReglagesSuivi): Saisie => ({
  joursAvant: String(r.joursAvant), heureDebut: String(r.heureDebut), heureFin: String(r.heureFin), reportJourOuvre: r.reportJourOuvre, modelePremier: r.modelePremier,
  relances: r.relances.map((x) => ({ modele: x.modele, delaiJours: String(x.delaiJours), maxRelances: String(x.maxRelances), modeleRelance: x.modeleRelance, ...(x.actif !== undefined ? { actif: x.actif } : {}) })),
  periodicites: Object.fromEntries(Object.entries(r.periodicites).map(([k, v]) => [k, String(v)])),
  echeance: r.echeanceMoisJour === null ? '' : `${r.echeanceMoisJour.slice(3, 5)}/${r.echeanceMoisJour.slice(0, 2)}`,
  joursFenetre: r.joursFenetre === null ? '' : String(r.joursFenetre), lancement: r.lancement ?? '', cadenceAlerteJours: String(r.cadenceAlerteJours),
  plafondMails: String(r.plafondMails), plafondJours: String(r.plafondJours),
});
const nombre = (t: string): number | string => (/^\s*\d+\s*$/.test(t) ? Number(t) : t);
function versCorps(c: CleSuiviReglable, s: Saisie): Record<string, unknown> {
  const m = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(s.echeance);
  return {
    joursAvant: nombre(s.joursAvant), heureDebut: nombre(s.heureDebut), heureFin: nombre(s.heureFin), reportJourOuvre: s.reportJourOuvre, modelePremier: s.modelePremier,
    relances: s.relances.map((x) => ({ modele: x.modele, delaiJours: nombre(x.delaiJours), maxRelances: nombre(x.maxRelances), modeleRelance: x.modeleRelance, ...(x.actif !== undefined ? { actif: x.actif } : {}) })),
    periodicites: Object.fromEntries(Object.entries(s.periodicites).map(([k, v]) => [k, nombre(v)])),
    cadenceAlerteJours: nombre(s.cadenceAlerteJours),
    plafondMails: nombre(s.plafondMails), plafondJours: nombre(s.plafondJours),
    ...(c === 'taxe_fonciere' ? { echeanceMoisJour: m === null ? s.echeance : `${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, joursFenetre: nombre(s.joursFenetre), lancement: s.lancement } : {}),
  };
}

function Carte({ numero, titre, children, donnee }: { numero: number; titre: string; children: ReactNode; donnee: string }) {
  return (
    <section className="pls-carte" data-carte-suivi={donnee} aria-labelledby={`pls-c${numero}-${donnee}`}>
      <h3 id={`pls-c${numero}-${donnee}`} className="pls-titre"><span className="pls-num" aria-hidden="true">{numero}</span>{titre}</h3>
      {children}
    </section>
  );
}

function PageSuivi({ cle }: { cle: CleSuiviReglable }) {
  const cfg = CONFIGS_SUIVIS[cle]!;
  const [d, setD] = useState<Donnees | null>(null);
  const [vue, setVue] = useState<VuePremier | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [saisie, setSaisie] = useState<Saisie | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string; carte: string } | null>(null);
  const [confirmer, setConfirmer] = useState<{ sorte: 'premier' | 'relances'; actif: boolean } | null>(null);
  const relire = (): void => setVersion((v) => v + 1);
  // 🔴🔴 (Arno, 03/12/2026) le pied de la modale : « Enregistrer » actif dès qu'une valeur a changé (et qu'aucune n'est refusée)
  const poserPied = useContext(PiedSuivisCtx);
  const refEnregistrer = useRef<() => void>(() => undefined);
  // 🔴🔴 (Arno, 03/12/2026) « Catégories et périodes » : UN SEUL bouton de validation, « Enregistrer » au pied — actif dès un brouillon valide de la carte,
  //    grisé avec la liste des erreurs sinon ; il ouvre la confirmation de la carte (le résumé chiffré), puis enregistre les autres réglages modifiés
  const [etatCategories, setEtatCategories] = useState<EtatCategories | null>(null);
  const reglagesModifies = useRef(false);
  useEffect(() => {
    if (poserPied === null) return;
    if (d === null || saisie === null) { poserPied(null); return; }
    const modifie = JSON.stringify(versCorps(cle, saisie)) !== JSON.stringify(versCorps(cle, versSaisie(d.reglages)));
    reglagesModifies.current = modifie;
    const errReglages = Object.values(erreursDeLaSaisie(cle, saisie));
    const errCategories = etatCategories?.change === true ? etatCategories.erreurs : [];
    poserPied({ modifie: modifie || etatCategories?.change === true, disponible: d.disponible || etatCategories?.change === true, erreurs: errReglages.length + errCategories.length,
      listeErreurs: [...errCategories, ...errReglages.map((texte) => ({ texte }))], envoi, message: message !== null && message.carte === 'pied' ? { ok: message.ok, texte: message.texte } : null,
      enregistrer: () => (etatCategories?.change === true ? etatCategories.ouvrirConfirmation() : refEnregistrer.current()) });
  }, [d, saisie, envoi, message, cle, poserPied, etatCategories]);
  useEffect(() => () => poserPied?.(null), [poserPied]);
  /** 🔴 (03/12/2026) après un geste sur les modèles : la saisie reprend les réglages relus (un remplaçant a pu être posé), sans démonter la page */
  const resynchroniser = useRef(false);
  useEffect(() => {
    let vivant = true;
    const lire = <T,>(q: string): Promise<T> => fetch(`${API_LECTURE_LOCATION}?${q}&v=${version}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: T; message?: string; motif?: string }>)
      .then((x) => { if (x.etat === 'ok' && x.data !== undefined) return x.data; throw new Error(x.message ?? x.motif ?? 'Lecture impossible.'); });
    Promise.all([lire<Donnees>(`reglagesSuivi=${cle}`), cle === 'entretiens' ? lire<ApercuRappels>('rappelsEntretien=1').then(vueEntretiens) : lire<ApercuSuiviAnnuel>(`apercuSuivi=${cle}`).then(vueAnnuel)])
      .then(([a, b]) => { if (!vivant) return; setD(a); setVue(b); const re = resynchroniser.current; resynchroniser.current = false; setSaisie((s) => (s === null || version === 0 || re ? versSaisie(a.reglages) : s)); })
      .catch((e: unknown) => { if (vivant) setErreur((e as Error)?.message === 'Failed to fetch' ? 'Lecture impossible : le serveur n’a pas répondu.' : (e as Error)?.message ?? 'Lecture impossible.'); });
    return () => { vivant = false; };
  }, [version, cle]);
  if (d === null || vue === null || saisie === null) return <p className="plo-muet" role="status">{erreur ?? 'Lecture…'}</p>;
  const r = d.reglages;
  const maj = (x: Partial<Saisie>): void => { setSaisie({ ...saisie, ...x }); setMessage(null); };
  // 🔴🔴 (Arno, 03/12/2026) les valeurs refusées CLAIREMENT, sous le champ (vide, négative, non entière, hors bornes) ; « Enregistrer » attend qu'il n'y en ait plus
  const erreurs = erreursDeLaSaisie(cle, saisie);
  const erreurDe = (k: string): ReactNode => (erreurs[k] !== undefined ? <span className="pls-erreur" role="alert" data-erreur-champ={k}>{erreurs[k]}</span> : null);
  const enregistrer = async (carte: string): Promise<void> => {
    if (Object.keys(erreursDeLaSaisie(cle, saisie)).length > 0) { setMessage({ ok: false, carte, texte: 'Rien n’est enregistré : corrigez d’abord les valeurs signalées en rouge.' }); return; }
    setEnvoi(true); setMessage(null);
    try {
      const rep = await fetch(API_SUIVIS, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' },
        body: JSON.stringify({ action: 'reglages', suivi: cle, reglages: versCorps(cle, saisie) }) });
      const x = await rep.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string; changements?: number; reglages?: ReglagesSuivi };
      if (x.etat === 'ok') {
        setMessage({ ok: true, carte, texte: x.changements === 0 ? 'Aucun changement : rien n’a été enregistré.'
          : carte === 'pied' ? `Enregistré ✓ — ${x.changements} changement${(x.changements ?? 0) > 1 ? 's' : ''}, au journal des réglages.` : `Réglages enregistrés (${x.changements} changement${(x.changements ?? 0) > 1 ? 's' : ''}, au journal).` });
        if (x.reglages !== undefined) setSaisie(versSaisie(x.reglages));
        relire(); return;
      }
      setMessage({ ok: false, carte, texte: x.motif ?? x.message ?? (rep.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement refusé.') });
    } catch { setMessage({ ok: false, carte, texte: 'Enregistrement impossible : le serveur n’a pas répondu. Rien n’a été modifié.' }); } finally { setEnvoi(false); }
  };
  refEnregistrer.current = () => { void enregistrer('pied'); };
  const poser = async (sorte: 'premier' | 'relances', actif: boolean): Promise<void> => {
    setEnvoi(true); setMessage(null);
    let refus: string | null = null;
    try {
      if (sorte === 'relances') {
        const rep = await fetch(API_SUIVIS, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' }, body: JSON.stringify({ action: 'relances-interrupteur', suivi: cle, actif }) });
        const x = await rep.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string };
        if (x.etat !== 'ok') refus = x.motif ?? x.message ?? 'Enregistrement refusé.';
      } else if (cle === 'entretiens') {
        const rep = await fetch(API_ENTRETIENS, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' }, body: JSON.stringify({ action: 'interrupteur', actif }) });
        const x = await rep.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string };
        if (x.etat !== 'ok') refus = x.motif ?? x.message ?? (rep.status === 403 ? 'Accès refusé : droit « Location » nécessaire.' : 'Enregistrement refusé.');
      } else refus = await poserInterrupteurAnnuel(cfg, 'rappel', actif);
    } catch { refus = 'Enregistrement impossible : le serveur n’a pas répondu. Rien n’a été modifié.'; }
    setEnvoi(false);
    if (refus === null) { setConfirmer(null); relire(); } else setMessage({ ok: false, carte: sorte === 'premier' ? 'premier' : 'relances', texte: refus });
  };
  const n = vue.prevus.length;
  const qui = cle === 'entretiens' || cle === 'assurance_locataire' ? 'locataires' : 'propriétaires';
  const tf = cle === 'taxe_fonciere';
  const echeanceTf = r.echeanceMoisJour === null ? '' : `${r.echeanceMoisJour.slice(3, 5)}/${r.echeanceMoisJour.slice(0, 2)}`;
  const titrePremier = cle === 'entretiens' ? TITRE_INTERRUPTEUR : tf ? 'Mail automatique du 15 septembre' : `Envoi automatique des rappels (J-${r.joursAvant})`;
  const prefixe = cle === 'entretiens' ? 'rpe' : 'rps-rappel';
  const bouton = (carte: string): ReactNode => <>
    <div className="plo-boutons pls-boutons">
      <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={envoi || !d.disponible} onClick={() => { void enregistrer(carte); }} data-enregistrer-reglages={carte}>
        {envoi ? 'Enregistrement…' : 'Enregistrer'}</button>
    </div>
    {message !== null && message.carte === carte && <p className={message.ok ? 'plo-ok' : 'plo-erreur'} role={message.ok ? 'status' : 'alert'} data-message-reglages={carte}>{message.texte}</p>}
  </>;
  // 🔴 (03/12/2026) le libellé d'un modèle : celui du menu vivant (un modèle ajouté y a son nom), sinon celui d'origine
  const libelleModele = (m: string): string => d.menu.find((x) => x.cle === m)?.libelle ?? libelleModeleReglage(cle, m);
  // 🔴🔴 (Arno, 03/12/2026) le code couleur des menus : la trame du destinataire, la pastille de la catégorie, « Locataire » / « Propriétaire »
  const options = d.menu.map((m) => ({ id: m.cle, libelle: m.libelle, ...(m.pour !== undefined ? { destinataire: m.pour, mention: ` — ${m.pour === 'proprietaire' ? 'Propriétaire' : 'Locataire'}` } : {}),
    ...(m.reserve !== undefined ? { pastille: pastilleDeCategorie(m.reserve) } : {}) }));
  return (
    <div className="pls-page" data-page-suivi={cle}>
      <h2 className="plo-h3 pls-nom">{cfg.titre}</h2>
      {!d.disponible && <p className="plo-alerte" role="status" data-reglages-sans-541>Mise à jour de la base à appliquer (migration 541) : les réglages ci-dessous sont les valeurs d’avant ; ils ne s’enregistrent pas encore, et aucune relance ne part.</p>}
      {vue.sansMigration !== null && <p className="plo-alerte" role="status">{vue.sansMigration}</p>}

      {/* 🔴🔴 (Arno, 03/12/2026) « Catégories et périodes », en tête : l'éditeur graphique (frise, brouillon, verrous, historique) */}
      <CarteCategoriesSuivi suivi={cle} onEtat={setEtatCategories} onEnregistre={() => { if (reglagesModifies.current) refEnregistrer.current(); }} />
      <Carte numero={1} titre="Envoi automatique du premier mail" donnee="premier">
        <BasculeConfirmee prefixe={prefixe} titre={titrePremier} etat={vue.interrupteur} disponible={vue.disponible} envoi={envoi} confirmer={confirmer?.sorte === 'premier' ? confirmer.actif : null}
          defaut={tf ? 'réglage par défaut : le mail du 15 septembre ne part pas' : 'réglage par défaut : aucun rappel automatique ne part'}
          onDemande={(v) => { setMessage(null); setConfirmer({ sorte: 'premier', actif: v }); }} onAnnuler={() => setConfirmer(null)} onValider={(v) => { void poser('premier', v); }}
          motActiver={tf ? 'Activer le mail du 15 septembre' : 'Activer l’envoi automatique'}
          texteConfirmer={(v) => (!v ? (cle === 'entretiens' ? 'Plus aucun rappel automatique ne partira. Les mails déjà partis restent dans les échanges et l’historique des biens.' : 'Plus rien ne partira automatiquement. Les mails déjà partis restent dans les échanges et l’historique des biens.')
            : tf ? `Le mail du 15 septembre partira RÉELLEMENT aux propriétaires, depuis gestion@, le ${dateFr(vue.jour)} ${texteCreneau(r)} : un mail par propriétaire, qui liste tous ses biens en attente — ${n} mail${n > 1 ? 's' : ''}, d’après l’aperçu. Rien n’est envoyé pour une année déjà passée.`
              : `Les rappels partiront RÉELLEMENT aux ${qui}, depuis gestion@, à partir du prochain passage (${r.reportJourOuvre ? 'un jour ouvré, ' : ''}${texteCreneau(r)}) : ${n} mail${n > 1 ? 's' : ''} au prochain passage, d’après l’aperçu ci-dessous.`)} />
        <div className="pls-champs">
          <label className="pls-champ">{tf ? `Nombre de jours avant l’échéance du ${echeanceTf}` : 'Nombre de jours avant l’échéance'}
            <ChampNombre className="pls-saisie" decimales={0} inputMode="numeric" value={saisie.joursAvant} onChange={(e) => maj({ joursAvant: e.target.value })} data-reglage="joursAvant" aria-describedby={`pls-defaut-ja-${cle}`} />{erreurDe('joursAvant')}</label>
          <label className="pls-champ">Créneau d’envoi : heure de début
            <ChampNombre className="pls-saisie" decimales={0} inputMode="numeric" value={saisie.heureDebut} onChange={(e) => maj({ heureDebut: e.target.value })} data-reglage="heureDebut" />{erreurDe('heureDebut')}</label>
          <label className="pls-champ">Heure de fin
            <ChampNombre className="pls-saisie" decimales={0} inputMode="numeric" value={saisie.heureFin} onChange={(e) => maj({ heureFin: e.target.value })} data-reglage="heureFin" />{erreurDe('heureFin')}</label>
          <label className="pls-case"><input type="checkbox" checked={saisie.reportJourOuvre} onChange={(e) => maj({ reportJourOuvre: e.target.checked })} data-reglage="reportJourOuvre" />
            Si le jour tombe un samedi, un dimanche ou un jour férié, envoyer le jour ouvré suivant</label>
          <div className="pls-champ pls-champ--large">Modèle de mail utilisé
            <ListeChoix options={options} valeur={saisie.modelePremier} onChange={(v) => maj({ modelePremier: v })} vide={null} classe="pls-saisie" libelle="Modèle du premier mail" donnees={{ 'data-reglage': 'modelePremier' }} /></div>
        </div>
        <p className="plo-note" id={`pls-defaut-ja-${cle}`}>
          {tf ? <>Le mail part {r.joursAvant} jours avant le {echeanceTf} (le {dateFr(vue.jour).slice(0, 5)}){r.reportJourOuvre ? ', ou le jour ouvré suivant' : ''}, {texteCreneau(r)} : un mail par propriétaire, qui liste tous ses biens en attente, avec le modèle « {libelleModele(r.modelePremier)} ». Jamais rattrapé un autre jour.</>
            : <>Le premier mail part {r.joursAvant} jours avant la date anniversaire{r.reportJourOuvre ? ' (le jour ouvré suivant si c’est un samedi, un dimanche ou un jour férié)' : ''}, {texteCreneau(r)} : une seule fois par échéance et par destinataire, un mail par destinataire qui cite toutes ses échéances dues, avec le modèle « {libelleModele(r.modelePremier)} ». Jamais pour une date déjà dépassée, ni sans adresse e-mail.</>}
          {' '}<span className="plo-muet">Valeurs par défaut : {d.defauts.joursAvant} jours, {texteCreneau(d.defauts)}, jour ouvré suivant, « {libelleModele(d.defauts.modelePremier)} ».</span></p>
        {bouton('premier')}
      </Carte>

      <Carte numero={2} titre="Relances automatiques" donnee="relances">
        <BasculeConfirmee prefixe="rlc" titre="Relances automatiques" etat={{ actif: r.relancesActives, poseLe: null, posePar: null }} disponible={d.disponible} envoi={envoi}
          confirmer={confirmer?.sorte === 'relances' ? confirmer.actif : null} defaut={r.relancesActives ? 'les relances partent' : 'réglage par défaut : aucune relance ne part'}
          onDemande={(v) => { setMessage(null); setConfirmer({ sorte: 'relances', actif: v }); }} onAnnuler={() => setConfirmer(null)} onValider={(v) => { void poser('relances', v); }}
          motActiver="Activer les relances"
          texteConfirmer={(v) => (v ? `Les relances partiront RÉELLEMENT aux ${qui}, depuis gestion@, ${texteCreneau(r)}, selon les délais ci-dessous : ${d.relances.relances.length} relance${d.relances.relances.length > 1 ? 's' : ''} au prochain passage, d’après l’aperçu. Elles s’arrêtent dès que le justificatif est enregistré.`
            : 'Plus aucune relance automatique ne partira. Les mails déjà partis restent dans les échanges et l’historique des biens.')} />
        <ul className="pls-relances" data-reglages-relances>
          {saisie.relances.map((x, i) => {
            const delai = Number(x.delaiJours); const max = Number(x.maxRelances);
            const set = (y: Partial<Saisie['relances'][number]>): void => maj({ relances: saisie.relances.map((z, j) => (j === i ? { ...z, ...y } : z)) });
            return (
              <li key={x.modele} className="pls-relance" data-reglage-relance={x.modele}>
                <strong>Après « {libelleModele(x.modele)} »{x.actif !== undefined && <span className="plo-muet"> · modèle ajouté</span>}</strong>
                {/* 🔴🔴 (Arno, 03/12/2026, 543) un modèle AJOUTÉ : sa relance, DÉSACTIVÉE par défaut ; l'interrupteur « Relances automatiques » du suivi reste au-dessus */}
                {x.actif !== undefined && <label className="pls-case"><input type="checkbox" checked={x.actif} onChange={(e) => set({ actif: e.target.checked })} data-reglage={`relance.${x.modele}.actif`} />
                  Relance activée pour ce modèle</label>}
                <div className="pls-champs">
                  {/* 🔴🔴 (Arno, 03/12/2026) les libellés : le maximum est PAR SÉRIE (après CE mail de départ) */}
                  <label className="pls-champ">Délai entre deux mails (jours)
                    <ChampNombre className="pls-saisie" decimales={0} inputMode="numeric" value={x.delaiJours} onChange={(e) => set({ delaiJours: e.target.value })} data-reglage={`relance.${x.modele}.delaiJours`} />{erreurDe(`relance.${x.modele}.delaiJours`)}</label>
                  <label className="pls-champ">Nombre de relances automatiques après ce mail
                    <ChampNombre className="pls-saisie" decimales={0} inputMode="numeric" value={x.maxRelances} onChange={(e) => set({ maxRelances: e.target.value })} data-reglage={`relance.${x.modele}.maxRelances`} />{erreurDe(`relance.${x.modele}.maxRelances`)}</label>
                  <div className="pls-champ pls-champ--large">Modèle de mail de relance
                    <ListeChoix options={options} valeur={x.modeleRelance} onChange={(v) => set({ modeleRelance: v })} vide={null} classe="pls-saisie" libelle={`Modèle de relance après « ${libelleModele(x.modele)} »`} donnees={{ 'data-reglage': `relance.${x.modele}.modeleRelance` }} /></div>
                </div>
                {/* 🔴 (Arno, 03/12/2026) la phrase suit IMMÉDIATEMENT la saisie (délai ET maximum) ; 0 : « Aucune relance automatique pour ce modèle. » */}
                <p className="plo-note" data-phrase-relance={x.modele}>{x.actif === false ? 'Relance désactivée pour ce modèle : aucune relance ne suit un mail envoyé avec lui. ' : ''}{erreurs[`relance.${x.modele}.delaiJours`] === undefined && erreurs[`relance.${x.modele}.maxRelances`] === undefined ? phraseRelance({ delaiJours: delai, maxRelances: max }, { depart: libelleModele(x.modele), relance: libelleModele(x.modeleRelance) }) : 'Saisissez un nombre entier de jours et de relances.'}</p>
              </li>);
          })}
        </ul>
        <p className="plo-note">Le délai est compté depuis le mail précédent réellement envoyé au même destinataire pour la même échéance, qu’il soit parti automatiquement ou à la main. Jamais deux mails le même jour pour la même échéance ; un mail par destinataire, qui regroupe toutes ses échéances dues. La relance s’arrête aussi si le locataire est sorti, si le bien n’est plus en gestion, s’il n’y a plus d’adresse e-mail, ou au nombre maximum (« relances épuisées, à traiter à la main »).</p>
        {/* 🔴🔴 (Arno, 03/12/2026, 545) LE PLAFOND ANTI-HARCÈLEMENT : par destinataire, automatiques et manuels confondus */}
        <div className="pls-plafond" data-reglages-plafond>
          <p className="pls-phrase-plafond">Au maximum{' '}
            <ChampNombre className="pls-saisie pls-saisie--courte" decimales={0} inputMode="numeric" value={saisie.plafondMails} onChange={(e) => maj({ plafondMails: e.target.value })} data-reglage="plafondMails" aria-label="Plafond : nombre de mails" />
            {' '}mails par destinataire sur{' '}
            <ChampNombre className="pls-saisie pls-saisie--courte" decimales={0} inputMode="numeric" value={saisie.plafondJours} onChange={(e) => maj({ plafondJours: e.target.value })} data-reglage="plafondJours" aria-label="Plafond : nombre de jours" />
            {' '}jours, automatiques et manuels confondus.</p>
          {erreurDe('plafondMails')}{erreurDe('plafondJours')}
          <p className="plo-note">Plafond atteint : aucun envoi automatique ne part (noté au journal « relance non envoyée : plafond atteint »). Un envoi à la main n’est jamais bloqué ; la fenêtre d’écriture prévient : « Ce destinataire a déjà reçu {saisie.plafondMails} mails en {saisie.plafondJours} jours. »</p>
        </div>
        {/* 🔴🔴 (Arno, 03/12/2026) LE CALENDRIER D'EXEMPLE : recalculé en direct depuis la saisie, avant « Enregistrer » — le calcul du moteur (planRelances) */}
        <CalendrierExemple saisie={saisie} erreurs={erreurs} libelleModele={libelleModele} mmjj={tf && r.echeanceMoisJour !== null ? r.echeanceMoisJour : '03-15'} />
        {bouton('relances')}
      </Carte>

      {/* 🔴🔴 (Arno, 03/12/2026) « une carte « Modèles de mail du suivi », juste après la carte 2 « Relances automatiques » » */}
      <Carte numero={3} titre="Modèles de mail du suivi" donnee="modeles">
        <CarteModelesSuivi cle={cle} onModifie={() => { resynchroniser.current = true; relire(); }} />
      </Carte>

      <Carte numero={4} titre="Échéances et périodicité" donnee="echeances">
        <div className="pls-champs">
          {Object.keys(saisie.periodicites).map((k) => (
            <label key={k} className="pls-champ">{cle === 'entretiens' ? `${LIBELLES_PERIODICITE[k] ?? k} : périodicité par défaut (mois)` : 'Périodicité par défaut (mois)'}
              <ChampNombre className="pls-saisie" decimales={0} inputMode="numeric" value={saisie.periodicites[k]} onChange={(e) => maj({ periodicites: { ...saisie.periodicites, [k]: e.target.value } })} data-reglage={`periodicite.${k}`} />{erreurDe(`periodicite.${k}`)}</label>))}
          {tf && <>
            <label className="pls-champ">Échéance de chaque année (JJ/MM)
              <input className="pls-saisie" type="text" inputMode="numeric" value={saisie.echeance} onChange={(e) => maj({ echeance: e.target.value })} data-reglage="echeanceMoisJour" placeholder="ex. 15/10" />{erreurDe('echeanceMoisJour')}{erreurDe('echeanceMoisJour')}</label>
            {/* 🔴 (03/12/2026) depuis « Catégories et périodes », ce champ ne règle plus les bandes : il ouvre le cycle (l'avis) de l'année suivante */}
            <label className="pls-champ">Ouverture de l’avis de l’année : nombre de jours avant l’échéance
              <ChampNombre className="pls-saisie" decimales={0} inputMode="numeric" value={saisie.joursFenetre} onChange={(e) => maj({ joursFenetre: e.target.value })} data-reglage="joursFenetre" />{erreurDe('joursFenetre')}</label>
            <label className="pls-champ">Lancement du calendrier (une échéance antérieure ne compte pas)
              <input className="pls-saisie" type="date" value={saisie.lancement} onChange={(e) => maj({ lancement: e.target.value })} data-reglage="lancement" /></label>
          </>}
        </div>
        <p className="plo-note">{cle === 'entretiens' ? 'La périodicité proposée pour un nouvel entretien de ce type (chaque bien garde la sienne, modifiable sur sa fiche).'
          : cle === 'assurance_locataire' ? 'L’attestation se demande à chaque anniversaire de la date d’entrée du locataire, selon cette périodicité.'
            : cle === 'assurance_pno' ? 'La périodicité d’un bien qui n’en a pas sur sa fiche (chaque bien garde la sienne).'
              : `Le 15/10 de chaque année pour tous les biens (un bien en dérogation garde sa date) ; l’avis de l’année s’ouvre ce nombre de jours avant l’échéance. Les bandes et leurs périodes se règlent dans « Catégories et périodes », en tête de cette page.`}
          {' '}<span className="plo-muet">Valeurs par défaut : {[...Object.entries(d.defauts.periodicites).map(([k, v]) => `${cle === 'entretiens' ? `${LIBELLES_PERIODICITE[k] ?? k} ` : ''}${v} mois`), ...(tf ? [`échéance ${echeanceDefaut(d.defauts)}`, `« Alerte » ${d.defauts.joursFenetre} jours`, `lancement le ${dateFr(d.defauts.lancement ?? '')}`] : [])].join(', ')}.</span></p>
        {Object.keys(saisie.periodicites).length > 0 && <p className="plo-muet pls-bornes" data-bornes-periodicite>Bornes : périodicité de {BORNES.periodicite[0]} à {BORNES.periodicite[1]} mois.</p>}
        {bouton('echeances')}
      </Carte>

      <Carte numero={5} titre={vue.quinze ? 'Mails qui partiraient au prochain 15/09' : 'Mails qui partiraient au prochain passage'} donnee="apercu">
        <h4 className="plo-h3">{vue.quinze ? <>Mails qui partiraient au prochain 15/09 — le {dateFr(vue.jour)}</> : <>Mails qui partiraient au prochain passage — le {dateFr(vue.jour)}</>}
          {!vue.interrupteur.actif && <span className="plo-muet"> (si l’envoi était activé)</span>}</h4>
        {n === 0 ? <p className="plo-muet" data-apercu-aucun>{cle === 'entretiens' ? 'Aucun mail ne partirait.' : 'Rien ne partirait.'}</p> : (
          <ul className="rpe-liste" data-apercu-prevus>
            {vue.prevus.map((p) => <li key={p.cle} data-apercu-prevu={p.cle}><strong>{p.nom}</strong> <span className="plo-muet">· {p.a.join(', ')}</span><span className="rpe-bien">{p.logement}</span><span className="rpe-ent">{p.detail}</span></li>)}
          </ul>)}
        <h4 className="plo-h3">Relances qui partiraient au prochain passage — le {dateFr(d.relances.jour)}{!d.relances.actives && <span className="plo-muet"> (si les relances étaient activées)</span>}</h4>
        {d.relances.relances.length === 0 ? <p className="plo-muet" data-apercu-relances-aucune>Aucune relance ne partirait.</p> : (
          <ul className="rpe-liste" data-apercu-relances>
            {d.relances.relances.map((x) => <li key={x.cle} data-apercu-relance={x.cle}><strong>Relance n°{x.rang}</strong> — <strong>{x.nom}</strong> <span className="plo-muet">· {x.a.join(', ')}</span>
              <span className="rpe-bien">{x.logement}</span><span className="rpe-ent">« {x.modele} », {x.dernier !== '' ? `dernier mail le ${dateFr(x.dernier)}` : ''} (après « {x.origine} »)</span></li>)}
          </ul>)}
      </Carte>

      <Carte numero={6} titre="Ignorés au prochain passage" donnee="ignores">
        {vue.ignores.length === 0 && d.relances.ignores.length === 0 && d.relances.arrets.length === 0 ? <p className="plo-muet" data-ignores-aucun>Aucun.</p> : (
          <ul className="rpe-liste" data-apercu-ignores>
            {vue.ignores.map((i) => <li key={i.cle} {...(i.raison !== undefined ? { 'data-rpe-ignore': i.raison } : {})}><strong>{i.nom}</strong> <span className="rpe-bien">{i.logement}</span>
              <span className="rpe-ent">{i.detail !== null ? <>{i.detail} — </> : null}<span className="rpe-raison">{i.motif}</span></span></li>)}
            {d.relances.ignores.map((i) => <li key={`ri-${i.cle}`} data-relance-ignoree={i.cle}><strong>{i.nom}</strong> <span className="rpe-bien">{i.logement}</span> <span className="rpe-raison">{i.motif}</span></li>)}
            {d.relances.arrets.map((i) => <li key={`ra-${i.cle}`} data-relance-arret={i.cle}><strong>{i.nom}</strong> <span className="rpe-bien">{i.logement}</span> <span className="rpe-raison">{i.motif}</span></li>)}
          </ul>)}
      </Carte>

      <Carte numero={7} titre="Journal des passages" donnee="journal">
        {vue.passages.length === 0 && vue.interrupteur.journal.length === 0 && d.envois.length === 0 ? <p className="plo-muet" data-journal-vide>Aucun passage pour l’instant.</p> : (
          <ol className="rpe-liste" data-journal-passages>
            {vue.interrupteur.journal.map((j, i) => <li key={`b${i}`}><strong>{j.le}</strong> — premier mail {j.actif ? 'activé' : 'désactivé'} par {j.par}</li>)}
            {vue.passages.map((p, i) => <li key={`p${i}`} data-passage={p.sorte}><strong>{p.le}</strong> — Premiers envois : {MOT_PASSAGE[p.sorte] ?? p.sorte}
              {p.sorte !== 'echec' && <span className="plo-muet"> · {p.envoyes} envoyé{p.envoyes > 1 ? 's' : ''}{p.ignores !== null ? `, ${p.ignores} ignoré${p.ignores > 1 ? 's' : ''}` : ''}</span>}</li>)}
            {d.envois.map((e, i) => <li key={`e${i}`} data-envoi={e.sorte}><strong>{e.le}</strong> — {e.sorte === 'premier' ? 'Premier envoi' : e.sorte === 'relance' ? `Relance n°${e.rang}` : e.raison === 'plafond' ? 'Relance retenue' : 'Arrêt des relances'} · {e.logement}
              {e.modele !== null && e.sorte !== 'arret' && <span className="plo-muet"> · « {libelleModele(e.modele.replace(/^p_/, ''))} »</span>}
              {e.sorte === 'arret' && <span className="rpe-raison"> — {e.raison === 'justificatif' ? 'justificatif enregistré' : e.raison === 'relances_epuisees' ? 'relances épuisées, à traiter à la main' : e.raison === 'plafond' ? 'relance non envoyée : plafond atteint' : 'adresse e-mail manquante'}</span>}</li>)}
          </ol>)}
        <h4 className="plo-h3">Modifications des réglages</h4>
        {d.journal.length === 0 ? <p className="plo-muet" data-journal-reglages-vide>Aucune modification : les valeurs d’avant s’appliquent.</p> : (
          <ol className="rpe-liste" data-journal-reglages>
            {d.journal.map((j, i) => <li key={i}><strong>{j.le}</strong> — {j.libelle} : {j.ancienne} → {j.nouvelle} <span className="plo-muet">par {j.par}</span></li>)}
          </ol>)}
      </Carte>

      <Carte numero={8} titre="Alertes au service gestion" donnee="alertes">
        <div className="pls-champs">
          <label className="pls-champ">Une alerte tous les (jours), après le passage en « Dépassé »
            <ChampNombre className="pls-saisie" decimales={0} inputMode="numeric" value={saisie.cadenceAlerteJours} onChange={(e) => maj({ cadenceAlerteJours: e.target.value })} data-reglage="cadenceAlerteJours" />{erreurDe('cadenceAlerteJours')}</label>
        </div>
        {bouton('alertes')}
        {cle === 'entretiens' ? <SectionAlertesGestion reglages={r} /> : vue.annuel !== null && <BlocAlertesSuivi cfg={cfg} lu={vue.annuel} reglages={r} onRelire={relire} />}
      </Carte>

      {cle === 'entretiens' && <Carte numero={9} titre="Alertes internes : date d’entretien à renseigner" donnee="alertes-date"><SectionAlertesDate /></Carte>}
    </div>
  );
}
const echeanceDefaut = (r: ReglagesSuivi): string => (r.echeanceMoisJour === null ? '—' : `${r.echeanceMoisJour.slice(3, 5)}/${r.echeanceMoisJour.slice(0, 2)}`);

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme. Mobile d'abord : une colonne, des cibles de 44 px. */
export const CSS_SUIVIS = `
.pls{gap:14px}
.pls-sous{display:flex;flex-wrap:wrap;gap:6px;border-bottom:1px solid var(--color-svv-line);padding-bottom:8px}
.pls-sous-onglet{min-height:44px;padding:8px 14px;border:1px solid var(--color-svv-line);border-radius:999px;background:var(--color-svv-surface);color:var(--color-svv-ink);font-weight:600;cursor:pointer}
.pls-sous-onglet[aria-selected="true"]{background:var(--color-svv-ink);color:var(--color-svv-surface);border-color:var(--color-svv-ink)}
.pls-sous-onglet:focus-visible{outline:2px solid var(--color-svv-ink);outline-offset:2px}
.pls-page{display:flex;flex-direction:column;gap:14px}
.pls-nom{margin:0}
.pls-carte{display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--color-svv-line);border-radius:14px;background:var(--color-svv-surface)}
.pls-titre{display:flex;align-items:center;gap:8px;margin:0;font-size:1.05rem}
.pls-num{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;background:var(--color-svv-ink);color:var(--color-svv-surface);font-size:.85rem;flex:0 0 auto}
.pls-champs{display:grid;grid-template-columns:1fr;gap:10px}
@media (min-width:720px){.pls-champs{grid-template-columns:repeat(2,minmax(0,1fr))}}
.pls-champ{display:flex;flex-direction:column;gap:4px;font-weight:600;min-width:0}
/* 🔴🔴 (Arno, 03/12/2026) LE LISERÉ DE SAISIE — UN SEUL style pour tous les champs modifiables des Suivis (nombres, texte, dates, menus de modèles, zones de
   texte) : fond clair, liseré gris 1 px, coins arrondis ; plus foncé au survol, couleur de l'application au focus. Une valeur affichée n'en a pas. */
.pls-saisie{min-height:44px;border:1px solid var(--color-svv-line-strong);border-radius:8px;padding:0 10px;font:inherit;font-size:.95rem;color:var(--color-svv-ink);background:var(--color-svv-surface);min-width:0;width:100%;box-sizing:border-box;transition:border-color .15s,box-shadow .15s}
.pls-saisie:hover:not(:disabled){border-color:var(--color-svv-line-strong-hover)}
.pls-saisie:focus,.pls-saisie:focus-visible{outline:none;border-color:var(--color-svv-red);box-shadow:0 0 0 2px var(--color-svv-red-soft)}
.pls .lch-champ.pls-saisie{border:1px solid var(--color-svv-line-strong);border-radius:8px;background:var(--color-svv-surface)}
.pls .lch-champ.pls-saisie:hover:not(:disabled){border-color:var(--color-svv-line-strong-hover)}
.pls .lch-champ.pls-saisie:focus-visible,.pls .lch-champ.pls-saisie[aria-expanded="true"]{outline:none;border-color:var(--color-svv-red)}
textarea.pls-saisie{min-height:140px;padding:8px 10px;line-height:1.45;resize:vertical}
@media (prefers-reduced-motion: reduce){.pls-saisie{transition:none}}
.pls-champ--large{grid-column:1/-1}
.pls-case{display:flex;align-items:flex-start;gap:8px;min-height:44px;font-weight:600;grid-column:1/-1}
.pls-case input{width:22px;height:22px;margin-top:2px;flex:0 0 auto}
.pls-relances{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.pls-relance{border:1px solid var(--color-svv-line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px}
.pls-boutons{justify-content:flex-start}
.pls-bornes{margin:0;font-size:.85rem}
.pls-erreur{display:block;color:var(--color-svv-red);font-weight:700;font-size:.82rem;margin-top:2px}
/* 🔴🔴 (03/12/2026, 545) le plafond anti-harcèlement, une phrase à trous ; le calendrier d'exemple */
.pls-plafond{border:1px solid var(--color-svv-line);border-radius:12px;padding:10px;margin-top:10px}
.pls-phrase-plafond{margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-weight:600}
.pls-saisie--courte{width:4.2rem !important;text-align:center}
.pls-calendrier{margin-top:10px;border:1px dashed var(--color-svv-line);border-radius:12px;padding:10px;background:var(--color-svv-field)}
.pls-calendrier-titre{margin:0 0 6px}
.pls-calendrier-liste{margin:0 0 6px;padding-left:1.2rem;display:flex;flex-direction:column;gap:2px}
.pls-calendrier-liste s{color:var(--color-svv-muted)}
.pls-plafond-atteint{color:var(--color-svv-red);font-weight:700;font-size:.82rem}
`;

/** 🔴🔴 (Arno, 03/12/2026) le calendrier d'exemple de la carte « Relances automatiques », recalculé à chaque frappe ; une saisie invalide : rien de calculé. */
function CalendrierExemple({ saisie, erreurs, libelleModele, mmjj }: { saisie: Saisie; erreurs: Record<string, string>; libelleModele: (m: string) => string; mmjj: string }) {
  const valide = !Object.keys(erreurs).some((k) => k === 'joursAvant' || k.startsWith('relance.') || k.startsWith('plafond'));
  if (!valide) return <p className="plo-note" data-calendrier="invalide">Exemple : corrigez d’abord les champs signalés.</p>;
  const n = (t: string): number => Number(t.trim());
  const date = dateExemple(new Date().toISOString().slice(0, 10), mmjj);
  const evts = calendrierRelances(date, {
    joursAvant: n(saisie.joursAvant), reportJourOuvre: saisie.reportJourOuvre, modelePremier: saisie.modelePremier, heureDebut: n(saisie.heureDebut), heureFin: n(saisie.heureFin),
    relances: saisie.relances.map((x) => ({ modele: x.modele, delaiJours: n(x.delaiJours), maxRelances: n(x.maxRelances), modeleRelance: x.modeleRelance, ...(x.actif !== undefined ? { actif: x.actif } : {}) })),
    plafondMails: n(saisie.plafondMails), plafondJours: n(saisie.plafondJours),
  });
  const texte = (e: (typeof evts)[number]): string => {
    const urg = e.serie === 'apres' ? 'urgence ' : '';
    if (e.sorte === 'premier') return libelleModele(e.modele);
    if (e.sorte === 'manuel') return `date dépassée : ${libelleModele(e.modele)} (à envoyer à la main)`;
    return `relance ${urg}${e.rang ?? ''}`;
  };
  return (
    <div className="pls-calendrier" data-calendrier={date}>
      <p className="pls-calendrier-titre"><strong>Exemple pour une date anniversaire au {jourEnLettres(date)}</strong> (sans justificatif reçu ; calcul identique à celui des envois) :</p>
      <ol className="pls-calendrier-liste">
        {evts.map((e, i) => (
          <li key={`${e.jour}-${i}`} data-evenement={e.sorte}>
            {e.sorte === 'plafond'
              ? <><s>{jourEnLettres(e.jour)} — {texte({ ...e, sorte: 'relance' })}</s> <span className="pls-plafond-atteint">plafond atteint</span></>
              : <>{jourEnLettres(e.jour)} — {texte(e)}</>}
          </li>))}
      </ol>
      <p className="plo-muet">Tout s’arrête dès que le justificatif est enregistré. Le lendemain de la date, la série « avant la date » s’arrête ; seule la série « urgence » continue.</p>
    </div>
  );
}
