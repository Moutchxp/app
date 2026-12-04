'use client';

import { AIDE_BASCULE, AIDE_TRANSITION, incoherenceReglageAnneeTf, jjmm, versMoisJour } from '../../../../lib/location/taxeFonciere';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import type { ApercuRappels } from '../../../../lib/location/rappelEntretienRepo';
import { CONFIGS_SUIVIS } from '../../../../lib/suivis/configSuivis';
import { pastilleDeCategorie, profilDuModele, type ReserveModele } from '../../../../lib/suivis/modelesMail';
import { changeDeCote } from '../../../../lib/suivis/chainesRelances';
import { useBibliotheque } from './bibliothequeClient';
import { BORNES, cleModeleReglage, erreurNombre, LIBELLES_PERIODICITE, libelleModeleReglage, phraseRelance, texteCreneau, type CleSuiviReglable, type ReglagesSuivi } from '../../../../lib/suivis/reglagesSuivis';
import { chaineDeLaSaisie, ChainesRelances, CSS_CHAINES, deplacerEtapeSaisie, erreursDesChaines, etapeDuModele, peutDeplacerEtape, permisAvecCategorie, phraseApercuCategorie, rangerPremier, realignerSaisie, versSaisieChaine, type PermisChaine, type ReglagesExemple, type SaisieChaine } from './ChainesRelances';
import type { ConfigCategories } from '../../../../lib/suivis/categoriesSuivi';
import { CSS_OEIL } from './OeilModele';
import { ChampNombre } from './ChampNombre';
import { API_ENTRETIENS, API_LECTURE_LOCATION } from './Entretiens';
import { ListeChoix } from './ListeChoix';
import { SOUS_ONGLETS_SUIVIS, type AdresseSuivi } from './parametresAdresse';
import { BasculeConfirmee, CSS_RAPPELS, dateFr, MOT_PASSAGE, SectionAlertesDate, SectionAlertesGestion, TITRE_INTERRUPTEUR } from './RappelsEntretien';
import { BlocAlertesSuivi, poserInterrupteurAnnuel, type ApercuSuiviAnnuel, type Interrupteur } from './RappelsSuivis';
import { CarteModelesSuivi, CSS_MODELES, type ChaineDesModeles, type EnvoiDesModeles } from './ModelesSuivi';
import { InfoBulle, INFOBULLE_CSS } from '../InfoBulle';
import { CarteCategoriesSuivi, type EtatCategories } from './CategoriesSuivi';
import { BoutonModeSuivi } from './CartoucheMode';
import { InterrupteurModule } from './InterrupteurModule';
import { ACTIVEZ_D_ABORD_PREMIER, relancesActivables, RELANCES_AUSSI_DESACTIVEES } from '../../../../lib/suivis/modeAutomatisation';
import { annoncerModulesModifies, useModulesSuivis } from './InterrupteurModule';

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
/** Les réglages des dates d'exemple tirés de la saisie (la carte 1), ou `null` si elle est illisible. PUR. */
export function exempleDeLaSaisie(s: Saisie, mmjj: string): ReglagesExemple | null {
  const ok = (t: string, b: readonly [number, number]) => erreurNombre(t, b) === null;
  if (!ok(s.joursAvant, BORNES.joursAvant) || !ok(s.heureDebut, [0, 23]) || !ok(s.heureFin, [1, 24])) return null;
  return { joursAvant: Number(s.joursAvant), reportJourOuvre: s.reportJourOuvre, heureDebut: Number(s.heureDebut), heureFin: Number(s.heureFin), mmjj };
}
/** 🔴🔴 (04/12/2026) la saisie avec le 1er mail de chaque chaîne rangé là où tombe son délai (la frise enregistrée). PUR. */
export const saisieRangee = (s: Saisie, config: ConfigCategories | null | undefined): Saisie =>
  (config == null ? s : { ...s, chaines: s.chaines.map((x) => rangerPremier(x, config, s.joursAvant)) });
export function erreursDeLaSaisie(c: CleSuiviReglable, s: Saisie, permis: readonly PermisChaine[] = [], config: ConfigCategories | null = null, mmjj = '03-15'): Record<string, string> {
  const e: Record<string, string> = {};
  const v = (k: string, t: string, b: readonly [number, number], u = ''): void => { const x = erreurNombre(t, b, u); if (x !== null) e[k] = x; };
  v('joursAvant', s.joursAvant, BORNES.joursAvant, 'jours'); v('heureDebut', s.heureDebut, [0, 23], 'h'); v('heureFin', s.heureFin, [1, 24], 'h');
  if (e.heureDebut === undefined && e.heureFin === undefined && Number(s.heureFin) <= Number(s.heureDebut)) e.heureFin = 'L’heure de fin doit être après l’heure de début.';
  for (const r of s.relances) { v(`relance.${r.modele}.delaiJours`, r.delaiJours, BORNES.delai, 'jours'); v(`relance.${r.modele}.maxRelances`, r.maxRelances, BORNES.max); }
  for (const [k, t] of Object.entries(s.periodicites)) v(`periodicite.${k}`, t, BORNES.periodicite, 'mois');
  if (c === 'taxe_fonciere') {
    if (!/^\s*\d{1,2}\s*\/\s*\d{1,2}\s*$/.test(s.echeance)) e.echeanceMoisJour = 'Un jour et un mois, au format JJ/MM.';
    v('joursFenetre', s.joursFenetre, BORNES.fenetre, 'jours');
    // 🔴🔴 (Arno, 04/12/2026, 552) la bascule de l'année de l'avis et la période de transition : jours et mois réels, la bascule ENTRE le début et la fin
    const md = { tfBascule: versMoisJour(s.tfBascule), tfTransitionDebut: versMoisJour(s.tfTransitionDebut), tfTransitionFin: versMoisJour(s.tfTransitionFin) };
    for (const k of ['tfBascule', 'tfTransitionDebut', 'tfTransitionFin'] as const) if (md[k] === null) e[k] = 'Un jour et un mois réels, au format JJ/MM.';
    if (md.tfBascule !== null && md.tfTransitionDebut !== null && md.tfTransitionFin !== null) {
      const x = incoherenceReglageAnneeTf({ bascule: md.tfBascule, debut: md.tfTransitionDebut, fin: md.tfTransitionFin });
      if (x !== null) e.tfBascule = x;
    }
  }
  v('cadenceAlerteJours', s.cadenceAlerteJours, BORNES.cadence, 'jours');
  v('plafondMails', s.plafondMails, BORNES.plafondMails, 'mails'); v('plafondJours', s.plafondJours, BORNES.plafondJours, 'jours');
  v('ecartMinJours', s.ecartMinJours, BORNES.ecart, 'jours');
  // 🔴🔴 (04/12/2026) les chaînes d'escalade (et leur calendrier : un mail « avant » au plus tard la veille, l'écart minimum entre deux mails automatiques)
  const chaines = erreursDesChaines(saisieRangee(s, config).chaines, s, permis, config, exempleDeLaSaisie(s, mmjj), c === 'taxe_fonciere' ? 'l’échéance' : 'la date anniversaire',
    e.ecartMinJours === undefined ? Number(s.ecartMinJours) : undefined);
  for (const [k, t] of Object.entries(chaines)) if (e[k] === undefined) e[k] = t;
  return e;
}
const cleDe = (a: AdresseSuivi): CleSuiviReglable => SOUS_ONGLETS_SUIVIS.find((x) => x.adresse === a)!.cle;

export function OngletSuivis({ suivi, onSuivi }: { suivi: AdresseSuivi; onSuivi: (s: AdresseSuivi) => void }) {
  return (
    <section className="rpe pls" data-onglet-suivis>
      <style>{CSS_RAPPELS + CSS_SUIVIS + CSS_MODELES + CSS_CHAINES + CSS_OEIL + INFOBULLE_CSS}</style>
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
  /** 🔴🔴 (04/12/2026) les modèles permis de chaque chaîne d'escalade */ permisChaines?: PermisChaine[];
  /** 🔴🔴 (04/12/2026) la frise ENREGISTRÉE (les relances sont rangées dans ses catégories) */ categories?: ConfigCategories;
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
  /** 🔴🔴 (Arno, 04/12/2026, 552) taxe foncière : la bascule de l'année de l'avis, le début et la fin de la période de transition (« JJ/MM ») */
  tfBascule: string; tfTransitionDebut: string; tfTransitionFin: string;
  /** 🔴🔴 (Arno, 03/12/2026, 545) le plafond anti-harcèlement */ plafondMails: string; plafondJours: string;
  /** 🔴🔴 (Arno, 04/12/2026, 551) l'écart minimum entre deux mails automatiques */ ecartMinJours: string;
  /** 🔴🔴 (Arno, 04/12/2026, 546) les chaînes d'escalade (la 1re étape : `modelePremier`, `joursAvant`) */ chaines: SaisieChaine[];
}
const versSaisie = (r: ReglagesSuivi): Saisie => ({
  joursAvant: String(r.joursAvant), heureDebut: String(r.heureDebut), heureFin: String(r.heureFin), reportJourOuvre: r.reportJourOuvre, modelePremier: r.modelePremier,
  relances: r.relances.map((x) => ({ modele: x.modele, delaiJours: String(x.delaiJours), maxRelances: String(x.maxRelances), modeleRelance: x.modeleRelance, ...(x.actif !== undefined ? { actif: x.actif } : {}) })),
  periodicites: Object.fromEntries(Object.entries(r.periodicites).map(([k, v]) => [k, String(v)])),
  echeance: r.echeanceMoisJour === null ? '' : `${r.echeanceMoisJour.slice(3, 5)}/${r.echeanceMoisJour.slice(0, 2)}`,
  joursFenetre: r.joursFenetre === null ? '' : String(r.joursFenetre), lancement: r.lancement ?? '', cadenceAlerteJours: String(r.cadenceAlerteJours),
  tfBascule: r.tfBascule ? jjmm(r.tfBascule) : '', tfTransitionDebut: r.tfTransitionDebut ? jjmm(r.tfTransitionDebut) : '', tfTransitionFin: r.tfTransitionFin ? jjmm(r.tfTransitionFin) : '',
  plafondMails: String(r.plafondMails), plafondJours: String(r.plafondJours), ecartMinJours: String(r.ecartMinJours ?? 7),
  chaines: r.chaines.map(versSaisieChaine),
});
/** La date d'exemple (« MM-JJ ») : le 15 mars ; la taxe foncière, son échéance. PUR. */
const mmjjDe = (c: CleSuiviReglable, r: ReglagesSuivi): string => (c === 'taxe_fonciere' && r.echeanceMoisJour !== null ? r.echeanceMoisJour : '03-15');
const nombre = (t: string): number | string => (/^\s*\d+\s*$/.test(t) ? Number(t) : t);
function versCorps(c: CleSuiviReglable, s: Saisie): Record<string, unknown> {
  const m = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(s.echeance);
  return {
    joursAvant: nombre(s.joursAvant), heureDebut: nombre(s.heureDebut), heureFin: nombre(s.heureFin), reportJourOuvre: s.reportJourOuvre, modelePremier: s.modelePremier,
    relances: s.relances.map((x) => ({ modele: x.modele, delaiJours: nombre(x.delaiJours), maxRelances: nombre(x.maxRelances), modeleRelance: x.modeleRelance, ...(x.actif !== undefined ? { actif: x.actif } : {}) })),
    periodicites: Object.fromEntries(Object.entries(s.periodicites).map(([k, v]) => [k, nombre(v)])),
    cadenceAlerteJours: nombre(s.cadenceAlerteJours),
    plafondMails: nombre(s.plafondMails), plafondJours: nombre(s.plafondJours), ecartMinJours: nombre(s.ecartMinJours),
    chaines: s.chaines.map((x) => chaineDeLaSaisie(x, s)),  // (la saisie arrive rangée : `saisieRangee`)
    ...(c === 'taxe_fonciere' ? { echeanceMoisJour: m === null ? s.echeance : `${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, joursFenetre: nombre(s.joursFenetre), lancement: s.lancement,
      tfBascule: versMoisJour(s.tfBascule) ?? s.tfBascule, tfTransitionDebut: versMoisJour(s.tfTransitionDebut) ?? s.tfTransitionDebut, tfTransitionFin: versMoisJour(s.tfTransitionFin) ?? s.tfTransitionFin } : {}),
  };
}

/**
 * 🔴🔴 (Arno, 04/12/2026) UNE CARTE REPLIABLE (`repliable`) : repliée par défaut sur UNE ligne — numéro, titre, court résumé, triangle ; un clic sur la ligne la
 * déplie, contenu inchangé (il reste dans la page, masqué : rien n'est retiré). Une carte qui porte une erreur ou une modification non enregistrée
 * (`ouverteSi`) reste dépliée.
 */
export function Carte({ numero, titre, children, donnee, aide, repliable }: { numero: number; titre: string; children: ReactNode; donnee: string; /** la bulle « i » du titre */ aide?: ReactNode;
  repliable?: { resume: string; ouverteSi?: boolean } }) {
  const [ouverte, setOuverte] = useState(false);
  if (repliable !== undefined) {
    const visible = ouverte || repliable.ouverteSi === true;
    return (
      <section className={`pls-carte${visible ? '' : ' pls-carte--repliee'}`} data-carte-suivi={donnee} data-repliee={visible ? undefined : ''} aria-labelledby={`pls-c${numero}-${donnee}`}>
        <h3 id={`pls-c${numero}-${donnee}`} className="pls-titre pls-titre--repliable">
          <button type="button" className="pls-pli" aria-expanded={visible} aria-controls={`pls-corps-${donnee}`} disabled={repliable.ouverteSi === true}
            onClick={() => setOuverte((o) => !o)} data-plier-carte={donnee}>
            <span className="pls-num" aria-hidden="true">{numero}</span><span className="pls-pli-titre">{titre}</span>
            <span className="pls-pli-resume" data-resume-carte={donnee}>{repliable.resume}</span>
            <span className="pls-pli-triangle" aria-hidden="true">{visible ? '▼' : '▶'}</span>
          </button></h3>
        <div id={`pls-corps-${donnee}`} className="pls-corps-carte" hidden={!visible}>{children}</div>
      </section>
    );
  }
  return (
    <section className="pls-carte" data-carte-suivi={donnee} aria-labelledby={`pls-c${numero}-${donnee}`}>
      <h3 id={`pls-c${numero}-${donnee}`} className="pls-titre"><span className="pls-num" aria-hidden="true">{numero}</span>{titre}
        {aide !== undefined && <InfoBulle libelle={titre} cible={`pls-aide-${donnee}`} contenu={aide} dansLEcran />}</h3>
      {children}
    </section>
  );
}
/** « 2 mails », « aucun mail ». PUR. */
export const compte = (n: number, mot: string, pluriel = `${mot}s`): string => (n === 0 ? `aucun ${mot}` : `${n} ${n > 1 ? pluriel : mot}`);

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
  // 🔴🔴 (Arno, 04/12/2026) le mode d'automatisation tient compte du suivi « Actif / Inactif » (l'état partagé des modules)
  const modules = useModulesSuivis();
  // 🔴🔴 (04/12/2026) l'état du suivi (actif, ①, ②) change ailleurs (le bouton de mode, l'écran du suivi, un autre onglet) : les cartes se relisent — le
  //    brouillon de la page est gardé (seules les données lues changent)
  const cleModules = modules.lu ? JSON.stringify([modules.data.modules[cle], modules.data.automatisation?.[cle]]) : null;
  const vuModules = useRef<string | null>(null);
  useEffect(() => {
    if (cleModules === null) return;
    if (vuModules.current !== null && vuModules.current !== cleModules) setVersion((v) => v + 1);
    vuModules.current = cleModules;
  }, [cleModules]);
  // 🔴🔴 (Arno, 04/12/2026) l'aperçu d'un changement de catégorie (carte 3, avant « Enregistrer ») : la chaîne et les badges le montrent, non enregistré
  const [apercuCat, setApercuCat] = useState<{ cle: string; reserve: ReserveModele } | null>(null);
  const biblioClient = useBibliotheque(cle);
  useEffect(() => {
    if (poserPied === null) return;
    if (d === null || saisie === null) { poserPied(null); return; }
    const modifie = JSON.stringify(versCorps(cle, saisieRangee(saisie, d.categories))) !== JSON.stringify(versCorps(cle, saisieRangee(versSaisie(d.reglages), d.categories)));
    reglagesModifies.current = modifie;
    const errReglages = Object.values(erreursDeLaSaisie(cle, saisie, d.permisChaines ?? [], d.categories ?? null, mmjjDe(cle, d.reglages)));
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
  // 🔴🔴 (04/12/2026) l'APERÇU d'une catégorie changée : les modèles permis recalculés, la chaîne réalignée (le modèle entre, sort, ou change de côté du mur)
  const permisReels = d.permisChaines ?? [];
  const reserveActuelle = apercuCat === null ? undefined : profilDuModele(cle, apercuCat.cle, biblioClient)?.reserve;
  const enApercu = apercuCat !== null && biblioClient !== null && d.categories !== undefined;
  const permisAffiches = enApercu ? permisAvecCategorie(cle, permisReels, biblioClient, apercuCat) : permisReels;
  const saisiesReelles = saisieRangee(saisie, d.categories).chaines;
  const saisiesAffichees = enApercu ? saisiesReelles.map((ch) => realignerSaisie(ch, saisie, permisAffiches, d.categories ?? null,
    reserveActuelle !== undefined && changeDeCote(reserveActuelle, apercuCat.reserve) ? apercuCat.cle : undefined)) : saisiesReelles;
  const phraseApercu = enApercu ? phraseApercuCategorie(cle, apercuCat.cle, saisiesReelles, saisiesAffichees) : null;
  const maj = (x: Partial<Saisie>): void => {
    let suite = { ...saisie, ...x };
    // 🔴🔴 (04/12/2026) la chaîne = la bibliothèque : un nouveau premier mail réaligne les chaînes (la relance devenue premier mail en sort, l'ancien y rentre)
    if (x.modelePremier !== undefined && x.modelePremier !== saisie.modelePremier) {
      suite = { ...suite, chaines: suite.chaines.map((ch) => realignerSaisie(ch, suite, d.permisChaines ?? [], d.categories ?? null)) };
    }
    setSaisie(suite); setMessage(null);
  };
  // 🔴🔴 (Arno, 03/12/2026) les valeurs refusées CLAIREMENT, sous le champ (vide, négative, non entière, hors bornes) ; « Enregistrer » attend qu'il n'y en ait plus
  // (en aperçu : les erreurs de la chaîne montrée ; « Enregistrer » valide toujours la saisie réelle)
  const erreurs = erreursDeLaSaisie(cle, enApercu ? { ...saisie, chaines: saisiesAffichees } : saisie, permisAffiches, d.categories ?? null, mmjjDe(cle, d.reglages));
  const erreurDe = (k: string): ReactNode => (erreurs[k] !== undefined ? <span className="pls-erreur" role="alert" data-erreur-champ={k}>{erreurs[k]}</span> : null);
  const enregistrer = async (carte: string): Promise<void> => {
    if (Object.keys(erreursDeLaSaisie(cle, saisie, d.permisChaines ?? [], d.categories ?? null, mmjjDe(cle, d.reglages))).length > 0) { setMessage({ ok: false, carte, texte: 'Rien n’est enregistré : corrigez d’abord les valeurs signalées en rouge.' }); return; }
    setEnvoi(true); setMessage(null);
    try {
      const rep = await fetch(API_SUIVIS, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' },
        body: JSON.stringify({ action: 'reglages', suivi: cle, reglages: versCorps(cle, saisieRangee(saisie, d.categories)) }) });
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
    // (04/12/2026) la tuile Location et l'écran du suivi relisent le mode d'automatisation
    if (refus === null) { setConfirmer(null); relire(); annoncerModulesModifies(); } else setMessage({ ok: false, carte: sorte === 'premier' ? 'premier' : 'relances', texte: refus });
  };
  // 🔴🔴 (Arno, 04/12/2026) les cartouches « Envoi auto » / « Envoi manuel » des modèles : l'état AFFICHÉ (interrupteurs, premier mail, chaîne saisie) et l'enregistré
  const suiviActif = !(modules.lu && modules.data.modules[cle]?.actif === false);
  const etatEnvoi = (x: Saisie): EnvoiDesModeles['courant'] => ({ premier: vue.interrupteur.actif, relances: r.relancesActives, suiviActif, modelePremier: x.modelePremier,
    chaines: saisieRangee(x, d.categories).chaines.map((ch) => chaineDeLaSaisie(ch, x)) });
  const envoiDesModeles: EnvoiDesModeles = { courant: enApercu ? { ...etatEnvoi(saisie), chaines: saisiesAffichees.map((ch) => chaineDeLaSaisie(ch, saisie)) } : etatEnvoi(saisie),
    enregistre: etatEnvoi(versSaisie(r)) };
  // 🔴🔴 (Arno, 04/12/2026) UN SEUL ORDRE : la bibliothèque montre les relances dans l'ordre de la chaîne, et ses ◀ ▶ déplacent le mail dans la chaîne (brouillon)
  const chainesSaisie = saisieRangee(saisie, d.categories).chaines;
  const baseDe = (m: string): string => (cle === 'entretiens' && !/^(p_)?perso_\d+$/.test(m) ? m.replace(/^p_/, '') : m);
  const ouEst = (m: string): { i: number; k: number } | null => {
    for (const [i, ch] of chainesSaisie.entries()) { const k = etapeDuModele(ch, baseDe(m)); if (k > 0) return { i, k }; }
    return null;
  };
  const chaineDesModeles: ChaineDesModeles = {
    ordre: chainesSaisie.flatMap((ch) => ch.etapes.slice(1).flatMap((e) => ch.pour === 'commun'
      ? [cleModeleReglage(cle, e.modele, 'locataire'), ...(e.modeleProprietaire !== '' ? [cleModeleReglage(cle, e.modeleProprietaire, 'proprietaire')] : [])]
      : [cleModeleReglage(cle, e.modele, ch.pour === 'proprietaire' ? 'proprietaire' : 'locataire')])),
    peut: (m, sens) => { const o = ouEst(m); return o !== null && peutDeplacerEtape(chainesSaisie[o.i], o.k, sens); },
    deplacer: (m, sens) => { const o = ouEst(m); if (o === null) return; maj({ chaines: chainesSaisie.map((ch, i) => (i === o.i ? deplacerEtapeSaisie(ch, o.k, sens) : ch)) }); },
    apercu: { poser: setApercuCat, phrase: phraseApercu },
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
    ...(m.reserve !== undefined ? { pastille: pastilleDeCategorie(m.reserve, cle) } : {}) }));
  return (
    <div className="pls-page" data-page-suivi={cle}>
      {/* 🔴🔴 (Arno, 04/12/2026) en tête : le MODE D'AUTOMATISATION, d'après les deux interrupteurs (et le suivi « Actif / Inactif ») */}
      <div className="pls-tete"><h2 className="plo-h3 pls-nom">{cfg.titre}</h2>
        {/* 🔴🔴 (Arno, 04/12/2026) LES MÊMES COMPOSANTS que l'écran du suivi (aucune copie) : le bouton de mode (menu des modes, explication, Annuler / Valider), puis
            l'interrupteur « Actif / Inactif » et sa mention « activé / désactivé le … par … » — mêmes routes, même confirmation, même journal. Immédiat : hors
            du brouillon de la page. */}
        <span className="ent-tete-droite pls-tete-droite"><BoutonModeSuivi suivi={cle} /><InterrupteurModule module={cle} aide={AIDE_INTERRUPTEUR} /></span></div>
      {!d.disponible && <p className="plo-alerte" role="status" data-reglages-sans-541>Mise à jour de la base à appliquer (migration 541) : les réglages ci-dessous sont les valeurs d’avant ; ils ne s’enregistrent pas encore, et aucune relance ne part.</p>}
      {vue.sansMigration !== null && <p className="plo-alerte" role="status">{vue.sansMigration}</p>}

      {/* 🔴🔴 (Arno, 03/12/2026) « Catégories et périodes », en tête : l'éditeur graphique (frise, brouillon, verrous, historique) */}
      <CarteCategoriesSuivi suivi={cle} onEtat={setEtatCategories} onEnregistre={() => { if (reglagesModifies.current) refEnregistrer.current(); }} />
      <Carte numero={1} titre="Envoi automatique du premier mail" donnee="premier">
        <BasculeConfirmee prefixe={prefixe} titre={titrePremier} etat={vue.interrupteur} disponible={vue.disponible} envoi={envoi} confirmer={confirmer?.sorte === 'premier' ? confirmer.actif : null}
          defaut={tf ? 'réglage par défaut : le mail du 15 septembre ne part pas' : 'réglage par défaut : aucun rappel automatique ne part'}
          onDemande={(v) => { setMessage(null); setConfirmer({ sorte: 'premier', actif: v }); }} onAnnuler={() => setConfirmer(null)} onValider={(v) => { void poser('premier', v); }}
          motActiver={tf ? 'Activer le mail du 15 septembre' : 'Activer l’envoi automatique'}
          texteConfirmer={(v) => (!v ? (r.relancesActives ? `${RELANCES_AUSSI_DESACTIVEES} ` : '') + (cle === 'entretiens' ? 'Plus aucun rappel automatique ne partira. Les mails déjà partis restent dans les échanges et l’historique des biens.' : 'Plus rien ne partira automatiquement. Les mails déjà partis restent dans les échanges et l’historique des biens.')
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

      {/* 🔴🔴 (Arno, 04/12/2026) la bulle « i » : la chaîne = la bibliothèque, et comment en sortir un modèle sans le supprimer */}
      <Carte numero={2} titre="Relances automatiques" donnee="relances" aide={AIDE_RELANCES}>
        {/* 🔴🔴 (Arno, 04/12/2026) ② ne s'active QUE si ① l'est : grisé sinon, avec la phrase (la règle de `modeAutomatisation`, la même que le serveur et le moteur) */}
        <BasculeConfirmee prefixe="rlc" titre="Relances automatiques" etat={{ actif: r.relancesActives, poseLe: null, posePar: null }}
          disponible={d.disponible && (relancesActivables(vue.interrupteur.actif) || r.relancesActives)} envoi={envoi}
          confirmer={confirmer?.sorte === 'relances' ? confirmer.actif : null} defaut={r.relancesActives ? 'les relances partent' : 'réglage par défaut : aucune relance ne part'}
          onDemande={(v) => { setMessage(null); setConfirmer({ sorte: 'relances', actif: v }); }} onAnnuler={() => setConfirmer(null)} onValider={(v) => { void poser('relances', v); }}
          motActiver="Activer les relances"
          texteConfirmer={(v) => (v ? `Les relances partiront RÉELLEMENT aux ${qui}, depuis gestion@, ${texteCreneau(r)}, selon les délais ci-dessous : ${d.relances.relances.length} relance${d.relances.relances.length > 1 ? 's' : ''} au prochain passage, d’après l’aperçu. Elles s’arrêtent dès que le justificatif est enregistré.`
            : 'Plus aucune relance automatique ne partira. Les mails déjà partis restent dans les échanges et l’historique des biens.')} />
        {!relancesActivables(vue.interrupteur.actif) && !r.relancesActives && <p className="pls-grise" role="note" data-relances-grise>{ACTIVEZ_D_ABORD_PREMIER}</p>}
        {/* 🔴🔴 (Arno, 04/12/2026, 551) L'ÉCART MINIMUM entre deux mails automatiques : contrôlé sous chaque délai, au serveur, et par le moteur (qui décale) */}
        <div className="pls-plafond" data-reglage-ecart>
          <p className="pls-phrase-plafond">Écart minimum entre deux mails automatiques :{' '}
            <ChampNombre className="pls-saisie pls-saisie--courte" decimales={0} inputMode="numeric" value={saisie.ecartMinJours} onChange={(e) => maj({ ecartMinJours: e.target.value })} data-reglage="ecartMinJours" aria-label="Écart minimum entre deux mails automatiques, en jours" />
            {' '}jours</p>
          {erreurDe('ecartMinJours')}
          <p className="plo-note">Entre deux mails partis automatiquement au même destinataire, renvois du dernier mail et passage de la date compris : un délai plus court est signalé en rouge sous le mail ; le moteur décale l’envoi plutôt que de l’envoyer trop tôt. Les mails envoyés à la main ne sont jamais bloqués ni comptés dans cet écart (ils repoussent seulement le mail automatique suivant) ; le plafond ci-dessous ne fait que les signaler.</p>
        </div>
        {/* 🔴🔴 (Arno, 04/12/2026) LA CHAÎNE D'ESCALADE, une par destinataire — à la place des blocs « Après … » (séries par modèle du 03/12) */}
        {/* 🔴🔴 (04/12/2026) en aperçu d'une catégorie changée (carte 3) : la chaîne montrée avec le modèle entré ou sorti ; un geste ici s'applique à la chaîne réelle */}
        {enApercu && <p className="plo-alerte" role="status" data-apercu-chaine-categorie>Aperçu, non enregistré : la catégorie d’un modèle est en cours de modification (carte 3 « Modèles de mail du suivi »). La chaîne ci-dessous la montre ; elle ne change qu’à « Enregistrer » dans la fenêtre du modèle.</p>}
        {d.categories !== undefined && <ChainesRelances suivi={cle} saisies={saisiesAffichees}
          onChange={(chaines) => maj({ chaines: enApercu ? chaines.map((ch) => realignerSaisie(ch, saisie, permisReels, d.categories ?? null)) : chaines })} premier={saisie} onPremier={(x) => maj(x)}
          permis={permisAffiches} erreurs={erreurs} erreurDe={erreurDe} config={d.categories}
          plafond={erreurs.plafondMails === undefined && erreurs.plafondJours === undefined ? { plafondMails: Number(saisie.plafondMails), plafondJours: Number(saisie.plafondJours) } : null}
          exemple={exempleDeLaSaisie(saisie, mmjjDe(cle, r))} repere={tf ? 'Échéance' : 'Date anniversaire'} />}
        <p className="plo-note">Chaque mail prérempli part une fois (son nombre d’envois) ; seul le dernier de la chaîne se répète. Chaque délai est compté depuis le dernier mail réellement envoyé au même destinataire, qu’il soit parti automatiquement ou à la main ; un mail envoyé à la main avec le modèle d’une étape compte comme cette étape. La date anniversaire passée, les étapes « avant la date » qui restent sont sautées. Jamais deux mails le même jour ; un mail par destinataire, qui regroupe toutes ses échéances dues. Tout s’arrête au justificatif enregistré, si le locataire est sorti, si le bien n’est plus en gestion, s’il n’y a plus d’adresse e-mail, ou à la fin de la chaîne (« relances épuisées, à traiter à la main ») ; la chaîne repart de zéro au cycle suivant.</p>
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
        {bouton('relances')}
      </Carte>

      {/* 🔴🔴 (Arno, 03/12/2026) « une carte « Modèles de mail du suivi », juste après la carte 2 « Relances automatiques » » */}
      <Carte numero={3} titre="Modèles de mail du suivi" donnee="modeles">
        <CarteModelesSuivi cle={cle} onModifie={() => { setApercuCat(null); resynchroniser.current = true; relire(); }} envoi={envoiDesModeles} chaine={chaineDesModeles} />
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
            {/* 🔴🔴 (Arno, 04/12/2026, 552) l'année de l'avis proposée à la saisie d'un montant (fiche du bien, « Justificatif reçu ») et sa période de transition */}
            <label className="pls-champ">Date de bascule de l’année de l’avis (JJ/MM)
              <input className="pls-saisie" type="text" inputMode="numeric" value={saisie.tfBascule} onChange={(e) => maj({ tfBascule: e.target.value })} data-reglage="tfBascule" placeholder="ex. 20/09" />
              <small className="plo-muet">{AIDE_BASCULE}</small>{erreurDe('tfBascule')}</label>
            <label className="pls-champ">Début de la période de transition (JJ/MM)
              <input className="pls-saisie" type="text" inputMode="numeric" value={saisie.tfTransitionDebut} onChange={(e) => maj({ tfTransitionDebut: e.target.value })} data-reglage="tfTransitionDebut" placeholder="ex. 01/09" />{erreurDe('tfTransitionDebut')}</label>
            <label className="pls-champ">Fin de la période de transition (JJ/MM)
              <input className="pls-saisie" type="text" inputMode="numeric" value={saisie.tfTransitionFin} onChange={(e) => maj({ tfTransitionFin: e.target.value })} data-reglage="tfTransitionFin" placeholder="ex. 31/10" />
              <small className="plo-muet">{AIDE_TRANSITION}</small>{erreurDe('tfTransitionFin')}</label>
          </>}
        </div>
        <p className="plo-note">{cle === 'entretiens' ? 'La périodicité proposée pour un nouvel entretien de ce type (chaque bien garde la sienne, modifiable sur sa fiche).'
          : cle === 'assurance_locataire' ? 'L’attestation se demande à chaque anniversaire de la date d’entrée du locataire, selon cette périodicité.'
            : cle === 'assurance_pno' ? 'La périodicité d’un bien qui n’en a pas sur sa fiche (chaque bien garde la sienne).'
              : `L’échéance de chaque année vaut pour tous les biens (la fiche d’un bien n’en porte plus) ; l’avis de l’année s’ouvre ce nombre de jours avant l’échéance. Les bandes et leurs périodes se règlent dans « Catégories et périodes », en tête de cette page.`}
          {' '}<span className="plo-muet">Valeurs par défaut : {[...Object.entries(d.defauts.periodicites).map(([k, v]) => `${cle === 'entretiens' ? `${LIBELLES_PERIODICITE[k] ?? k} ` : ''}${v} mois`), ...(tf ? [`échéance ${echeanceDefaut(d.defauts)}`, `« Alerte » ${d.defauts.joursFenetre} jours`, `lancement le ${dateFr(d.defauts.lancement ?? '')}`,
            `bascule de l’année de l’avis le ${d.defauts.tfBascule ? jjmm(d.defauts.tfBascule) : '—'}`, `période de transition du ${d.defauts.tfTransitionDebut ? jjmm(d.defauts.tfTransitionDebut) : '—'} au ${d.defauts.tfTransitionFin ? jjmm(d.defauts.tfTransitionFin) : '—'}`] : [])].join(', ')}.</span></p>
        {Object.keys(saisie.periodicites).length > 0 && <p className="plo-muet pls-bornes" data-bornes-periodicite>Bornes : périodicité de {BORNES.periodicite[0]} à {BORNES.periodicite[1]} mois.</p>}
        {bouton('echeances')}
      </Carte>

      {/* 🔴🔴 (Arno, 04/12/2026) cartes 5, 6 et 7 : repliées par défaut sur une ligne (résumé), dépliées d'un clic — lecture seule, rien à enregistrer */}
      <Carte numero={5} titre={vue.quinze ? 'Mails qui partiraient au prochain 15/09' : 'Mails qui partiraient au prochain passage'} donnee="apercu"
        repliable={{ resume: `${compte(n, 'mail')}, ${compte(d.relances.relances.length, 'relance')}` }}>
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

      <Carte numero={6} titre="Ignorés au prochain passage" donnee="ignores"
        repliable={{ resume: compte(vue.ignores.length + d.relances.ignores.length + d.relances.arrets.length, 'ignoré') }}>
        {vue.ignores.length === 0 && d.relances.ignores.length === 0 && d.relances.arrets.length === 0 ? <p className="plo-muet" data-ignores-aucun>Aucun.</p> : (
          <ul className="rpe-liste" data-apercu-ignores>
            {vue.ignores.map((i) => <li key={i.cle} {...(i.raison !== undefined ? { 'data-rpe-ignore': i.raison } : {})}><strong>{i.nom}</strong> <span className="rpe-bien">{i.logement}</span>
              <span className="rpe-ent">{i.detail !== null ? <>{i.detail} — </> : null}<span className="rpe-raison">{i.motif}</span></span></li>)}
            {d.relances.ignores.map((i) => <li key={`ri-${i.cle}`} data-relance-ignoree={i.cle}><strong>{i.nom}</strong> <span className="rpe-bien">{i.logement}</span> <span className="rpe-raison">{i.motif}</span></li>)}
            {d.relances.arrets.map((i) => <li key={`ra-${i.cle}`} data-relance-arret={i.cle}><strong>{i.nom}</strong> <span className="rpe-bien">{i.logement}</span> <span className="rpe-raison">{i.motif}</span></li>)}
          </ul>)}
      </Carte>

      <Carte numero={7} titre="Journal des passages" donnee="journal"
        repliable={{ resume: `${compte(vue.passages.length + vue.interrupteur.journal.length + d.envois.length, 'entrée')}, ${compte(d.journal.length, 'modification des réglages', 'modifications des réglages')}` }}>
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
/** 🔴🔴 (Arno, 04/12/2026) la bulle « i » de la carte « Relances automatiques ». */
/** 🔴🔴 (Arno, 04/12/2026) l'info-bulle de l'interrupteur du suivi, dans Paramètres */
export const AIDE_INTERRUPTEUR = <>
  <p><strong>Prend effet immédiatement.</strong> L’interrupteur « Actif / Inactif » ne fait pas partie des réglages de la page : il n’attend pas « Enregistrer »,
    après une confirmation. C’est le même que sur l’écran du suivi : une bascule ici s’y voit, et inversement.</p>
</>;
export const AIDE_RELANCES = <>
  <p>La chaîne reprend TOUS les modèles de relance de la bibliothèque du suivi (catégories « Avant date anniversaire » et « Après date anniversaire », hors premier
    mail), dans l’ordre de la bibliothèque : chacun part une fois, seul le dernier se répète. Réordonner ici réordonne la bibliothèque, et inversement.</p>
  <p>« + Nouveau modèle de relance » crée un modèle dans la bibliothèque : il entre dans la chaîne à sa place. Supprimer un modèle le retire de la chaîne.</p>
  <p><strong>Pour sortir un modèle de la chaîne sans le supprimer</strong> : changez sa catégorie en « Suite à un appel » dans la bibliothèque (« Modifier ») ; il
    devient un envoi manuel uniquement. Cela vaut aussi pour les modèles d’origine ; aux Entretiens, sa version propriétaire suit. La chaîne montre le
    changement avant « Enregistrer ». Le premier mail ne change pas de catégorie tant qu’il l’est ; « Revenir au texte d’origine » rétablit aussi la catégorie.</p>
</>;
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
.pls-titre--repliable{margin:0}
.pls-pli{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.pls-pli:disabled{cursor:default}
.pls-pli:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px;border-radius:6px}
.pls-pli-titre{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pls-pli-resume{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--color-svv-muted);font-weight:500;font-size:.88rem}
.pls-pli-triangle{flex:0 0 auto;margin-left:auto;color:var(--color-svv-ink);font-size:.85rem;line-height:1}
.pls-carte.pls-carte--repliee{padding-top:6px;padding-bottom:6px}
.pls-grise{margin:0;font-weight:700;font-size:.88rem;color:var(--color-svv-muted)}
.pls-tete{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.pls-tete-droite{display:inline-flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin-left:auto}
.pls-tete-droite .intm{margin-left:0}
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

