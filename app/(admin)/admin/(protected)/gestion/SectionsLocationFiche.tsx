'use client';

import { BoutonRdc, CSS_CONFIRMATION_SAISIE, useConfirmationsSaisie } from '../location/ConfirmationSaisie';
import { etageInhabituel } from '../../../../lib/location/saisiesAConfirmer';
import { MarqueProprietaire } from '../location/ComplementsProprietaireFiche';
import { eurosHonoraire, type EcartHonoraire } from '../../../../lib/location/suivi/formulaireVersSuivi';
import type { MandatDUnBien } from '../../../../lib/location/mandatParBienRepo';
import { PropositionRattachement } from '../location/PropositionRattachement';
import { adresseImmeuble } from '../../../../lib/gestion/syndics';
import type { IssueEnvoi } from '../../../../lib/gestion/digicodesEnvoi';
import { ChampCodeDigicode, CSS_CHAMP_CODE_DIGICODE, ChoixBatimentCopro, DigicodesBien, ModifierDigicodesLus, digicodesBienEnvoi, digicodesBienLisibles, saisieDigicodesBien, type DigicodesAdresseSaisis, type DigicodesPourBienLu, useRetraitsBatiment } from './DigicodesCopropriete';
import { annoncerBienModifie, useRelectureBien } from './EditionEncart';
import { mentionEnGestionProprietaire, type ComptesStatuts } from '../../../../lib/gestion/statutBien';
import { useCallback, useEffect, useRef, useState } from 'react';
// 🔴🔴 (Arno, 17/12/2026, 2e lot) une clé par clic pour la sortie / le retour du portefeuille (mail de portefeuille) et sa reprise si le serveur n'est pas atteint
import { nouvelleCleGeste } from '../../../../lib/gestion/gesteIdempotent';
import { MOTIF_ARRET_REPRISE, requeteAvecReprise, type RepriseGeste } from '../../../../lib/gestion/gesteReprise';
import { ENTETES_CONFIRMATION_REPRISE } from '../../../../lib/location/confirmationEnregistrement';
import { LignesGesteReprise, useGesteAvecReprise, type AvecReprise } from '../location/GesteAvecReprise';
import { CSS_LOCATION, LocationCarte } from './LocationCarte';
import { CSS_ANNEXE_CARTE, CSS_LOCATION_ECRANS, CSS_PILULES } from '../location/commun';
import { MOTIF_SANS_MIGRATION } from '../../../../lib/gestion/annuaireEdition';
import { formaterDateIso, periodeOccupation } from '../../../../lib/gestion/annuaireRecherche';
import { estAncienLocataire, parEntreeLaPlusRecente } from '../../../../lib/gestion/historiqueBien';
import {
  CATEGORIES, CATEGORIES_ANNEXE, categorieDuBien, LIBELLE_CATEGORIE, libelleEtage, resumeBien, verifierChampsBien,
  type BienLocation, type Categorie,
} from '../../../../lib/location/locationBien';
import {
  CHAUFFAGES, CLASSES_DPE, EPOQUES_CONSTRUCTION, familleDeCategorie, LIBELLE_FAMILLE, LIBELLE_SITUATION_PARKING, LIBELLE_TYPE_LOCAL,
  LIBELLE_TYPE_LOGEMENT, LIBELLE_TYPE_PARKING, SITUATIONS_PARKING, TYPES_LOCAL, TYPES_LOGEMENT, TYPES_PARKING, type ComplementsFiche,
  type SituationParking, type TypeLocal, type TypeLogement, type TypeParking,
} from '../../../../lib/location/bienComplet';
import { aRenseignerDuBien, AVERTISSEMENT_ID_FISCAL, CHARGES_COPRO, idFiscalInhabituel, DPE_NON_SOUMIS, LIBELLE_CHARGES_COPRO, LIBELLE_DPE_NON_SOUMIS, PAYEES_PAR, titreAnnexe } from '../../../../lib/location/bienComplet';
import { resumeAnnexe } from '../../../../lib/location/annexeLocation';
import { AdresseBien, CSS_ADRESSE_BIEN } from '../location/AdresseBien';
import { CSS_CHAMP_ADRESSE } from './ChampAdresseBan';
import { FenetreCarte } from './CartesPersonnes';
import { TITRE_SANS_NUMERO_PERSONNE, texteSansNumeroPersonne } from '../../../../lib/gestion/adresseSaisie';
import { adresseBienEnLigne, adresseBienTouchee, metaAdresseBien, refusAdresseBienEcran, sansNumeroAConfirmer, type AdresseBienSaisie } from '../../../../lib/location/adresseBienSaisie';
import { libelleEntretien } from '../../../../lib/location/entretien';
import { BlocEntretien, CSS_ENTRETIEN, versEnvoiEntretien, versSaisieEntretien } from '../location/EntretienBien';
import { CSS_ZONE_AUTO, ZoneAuto } from '../location/ZoneAuto';
import { ModaleArchivage } from '../location/ModaleArchivage';
import { BlocConditionsEntree, CSS_CONDITIONS } from '../location/ConditionsEntree';
import {
  manquesConditions, versEnvoiConditions, versSaisieConditions, type ConditionsEntreeLues, type SaisieConditions,
  LIBELLE_CHARGES_COPRO_LIGNE,
} from '../../../../lib/location/conditionsEntree';
import { QuestionOrigine } from '../location/QuestionOrigine';
import { aujourdhuiParisEcran, CSS_PREAVIS, GestesPreavis, MentionPreavis } from '../location/Preavis';
import type { PreavisAffiche } from '../../../../lib/location/preavis';
import { libelleBien, phraseArchivage, type ApercuArchivage, type OrigineArchivage } from '../../../../lib/location/archivage';
import { LIBELLE_AG } from '../../../../lib/location/immeubleAg';
import { Libelle } from '../location/ChampsComplement';
import { majusculesDigicode } from '../../../../lib/location/digicodeImmeuble';
import { AgCopropriete } from './AgCopropriete';
import type { SortiePortefeuille } from '../../../../lib/location/recherchePortefeuille';
import type {
  FicheBienLocation, FicheLocataireLocation, FicheProprietaireLocation,
} from '../../../../lib/location/locationRepo';
import type { FicheUrl } from '../../../../lib/gestion/ecranUrl';
import { ChampNombre } from '../location/ChampNombre';

/**
 * ══ 🔴🔴 FICHE COMMUNE — LES SECTIONS « LOCATION » (règle d'Arno du 17/10/2026 : « une seule fiche ») ═══════════════════
 *
 * « Il ne doit exister QU'UN SEUL type de fiche propriétaire, de fiche locataire et de fiche bien : celles du module
 * Gestion, PARTAGÉES entre les tuiles Location et Gestion. Ce qui avait été ajouté aux fiches de la Location rejoint la
 * FICHE COMMUNE, SANS rien retirer ni déplacer de ce qui existe, en sections repliables discrètes. » (Arno)
 *
 * 🔴 AJOUTÉES À LA FIN des trois fiches (`VueProprietaire`, `VueLot`, `VueLocataire`), REPLIÉES par défaut : rien de ce
 * que la fiche montrait ne bouge. Elles lisent et écrivent par `/api/admin/gestion/annuaire/location` (droit Gestion,
 * comme toute la fiche) avec les mêmes fonctions du dépôt que la tuile Location.
 * 🔴 Les liens ouvrent la fiche par `ouvrir` — celui de la tuile où l'on est (Gestion ou Location).
 */
const API = '/api/admin/gestion/annuaire/location';
type Ouvrir = (sorte: FicheUrl['sorte'], id: number) => void;
type Lu<T> = { etat: 'charge' } | { etat: 'erreur'; message: string } | { etat: 'ok'; data: T };

function useFiche<T>(parametres: string): { lu: Lu<T>; relire: () => void } {
  const [lu, setLu] = useState<{ cle: string; etat: Lu<T> } | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let vivant = true;
    void (async () => {
      try {
        const res = await fetch(`${API}?${parametres}`, { cache: 'no-store' });
        const d = await res.json() as { etat?: string; data?: T; message?: string };
        if (!vivant) return;
        if (d.etat === 'ok' && d.data !== undefined) setLu({ cle: parametres, etat: { etat: 'ok', data: d.data } });
        else setLu({ cle: parametres, etat: { etat: 'erreur', message: d.etat === 'sans_schema' ? MOTIF_SANS_MIGRATION : d.message ?? 'Lecture impossible.' } });
      } catch {
        if (vivant) setLu({ cle: parametres, etat: { etat: 'erreur', message: 'Lecture impossible : le serveur n’a pas répondu.' } });
      }
    })();
    return () => { vivant = false; };
  }, [parametres, n]);
  return { lu: lu !== null && lu.cle === parametres ? lu.etat : { etat: 'charge' }, relire: useCallback(() => setN((x) => x + 1), []) };
}

/** Le dernier état de mail rendu par la route (sortie / réactivation, Arno 18/10/2026) — lu juste après `envoyer`. */
let dernierMail: { envoye: boolean; ignore: boolean; motif: string | null } | undefined;
/** 🔴 Arno (30/11/2026) — le dernier refus « la ligne du Suivi porte d'autres honoraires » : ce qu'il remplacerait (ancienne → nouvelle). */
let derniersEcartsSuivi: EcartHonoraire[] = [];

type ReponseFiche = { etat?: string; motif?: string; message?: string; mail?: { envoye: boolean; ignore: boolean; motif: string | null }; ecartsSuivi?: EcartHonoraire[] };
/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) UN GESTE QUI ENVOIE UN MAIL (la sortie / le retour du portefeuille) : la clé du clic dans le corps, et le même corps qui
 * repart tant que le serveur n'est pas atteint (5 s, 15 s, 30 s, puis 30 s, 10 min) ; l'hôte des confirmations se tait sur une coupure (`reprise`). Rend
 * ce qu'`envoyer` rend (le motif, ou `null`), plus `reprise` quand le serveur n'a jamais répondu.
 */
async function envoyerAvecReprise(corps: Record<string, unknown>, cle: string, reprise: RepriseGeste): Promise<AvecReprise & { motif: string | null }> {
  dernierMail = undefined;
  derniersEcartsSuivi = [];
  const body = JSON.stringify({ ...corps, cleIdempotence: cle });
  const i = await requeteAvecReprise(() => fetch(API, { method: 'POST', headers: { ...ENTETES_CONFIRMATION_REPRISE }, body }), reprise);
  if (i.issue !== 'reponse') return { motif: i.issue === 'arret' ? MOTIF_ARRET_REPRISE : null, reprise: i.issue, essais: i.essais };
  const d = (typeof i.d === 'object' && i.d !== null ? i.d : {}) as ReponseFiche;
  return { motif: lireReponseFiche(d) };
}
/** Ce que l'écran dit d'une réponse de la fiche : `null` (fait, le mail noté dans `dernierMail`), ou le motif. */
function lireReponseFiche(d: ReponseFiche): string | null {
  if (d.etat === 'ok') { dernierMail = d.mail; return null; }
  if (Array.isArray(d.ecartsSuivi)) derniersEcartsSuivi = d.ecartsSuivi;
  if (d.etat === 'sans_schema') return MOTIF_SANS_MIGRATION;
  if (d.etat === 'inconnu') return 'Cette fiche n’existe plus dans l’annuaire.';
  return d.motif ?? d.message ?? 'Enregistrement refusé.';
}

async function envoyer(corps: Record<string, unknown>): Promise<string | null> {
  dernierMail = undefined;
  derniersEcartsSuivi = [];
  try {
    const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
    const d = await res.json() as { etat?: string; motif?: string; message?: string; mail?: { envoye: boolean; ignore: boolean; motif: string | null }; ecartsSuivi?: EcartHonoraire[] };
    if (d.etat === 'ok') { dernierMail = d.mail; return null; }
    if (Array.isArray(d.ecartsSuivi)) derniersEcartsSuivi = d.ecartsSuivi;
    if (d.etat === 'sans_schema') return MOTIF_SANS_MIGRATION;
    if (d.etat === 'inconnu') return 'Cette fiche n’existe plus.';
    return d.motif ?? d.message ?? 'Enregistrement refusé.';
  } catch {
    return 'Enregistrement impossible : le serveur n’a pas répondu. Rien n’a été modifié.';
  }
}

const liste = <T,>(x: readonly T[] | null | undefined): readonly T[] => (Array.isArray(x) ? x : []);

/** Le cadre repliable, discret, commun aux trois fiches. */
function Repli({ titre, resume, children }: { titre: string; resume?: string; children: React.ReactNode }) {
  return (
    <details className="slf" data-section-location>
      <summary><span className="slf-titre">{titre}</span>{resume !== undefined && resume !== '' && <span className="slf-resume"> · {resume}</span>}</summary>
      <style>{CSS_CHAMP_CODE_DIGICODE + CSS_LOCATION_ECRANS + CSS_LOCATION + CSS_SECTIONS + CSS_ANNEXE_CARTE + CSS_ENTRETIEN + CSS_ZONE_AUTO + CSS_PREAVIS + CSS_CONDITIONS}</style>
      <div className="slf-corps loc-page">{children}</div>
    </details>
  );
}

function Lecture<T>({ lu, children }: { lu: Lu<T>; children: (d: T) => React.ReactNode }) {
  if (lu.etat === 'charge') return <p className="gst-info" role="status">Chargement…</p>;
  if (lu.etat === 'erreur') return <p className="gst-erreur" role="alert">{lu.message}</p>;
  return <>{children(lu.data)}</>;
}

/** Un lien qui ouvre une fiche dans la tuile où l'on est. */
function LienFiche({ sorte, id, ouvrir, children }: { sorte: FicheUrl['sorte']; id: number; ouvrir: Ouvrir; children: React.ReactNode }) {
  return <button type="button" className="slf-lien" onClick={() => ouvrir(sorte, id)}>{children}</button>;
}

// ══ LE PRÉAVIS (Arno, 18/10/2026) : statut « en préavis » / « préavis échu », avec « Corriger » / « Annuler » ══════════════

type PreavisDeLaFiche = { occupationId: number; preavis: PreavisAffiche & { dureeProposee: number | null } };

/** Le bloc des préavis OUVERTS d'une fiche : le locataire reste OCCUPANT ; gestes journalisés (mêmes fonctions que la Location). */
function BlocPreavis({ lignes, apres }: {
  lignes: { cle: number; libelle: React.ReactNode; entree: string | null; p: PreavisDeLaFiche['preavis'] }[];
  apres: () => void;
}) {
  if (lignes.length === 0) return null;
  const jour = aujourdhuiParisEcran();
  return (
    <section className="loc-bloc" data-preavis-fiche>
      <h3>Préavis en cours</h3>
      <ul className="loc-liste">
        {lignes.map((l) => (
          <li key={l.cle} style={{ display: 'block' }}>
            <p style={{ margin: '0 0 6px' }}>{l.libelle} <MentionPreavis p={l.p} jour={jour} /></p>
            <GestesPreavis p={l.p} entree={l.entree} envoyerGeste={envoyer} apres={apres} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** « en préavis » dans le résumé replié d'une section (visible sans l'ouvrir). PUR. */
function resumePreavis(liste: readonly PreavisDeLaFiche[] | undefined): string | null {
  const n = (liste ?? []).length;
  if (n === 0) return null;
  const jour = aujourdhuiParisEcran();
  return (liste ?? []).some((x) => x.preavis.dateMax < jour) ? 'préavis échu — sortie à saisir' : n > 1 ? `${n} locataires en préavis` : 'locataire en préavis';
}

// ══ « SUPPRIMER » = SORTIR DU PORTEFEUILLE (jamais un effacement), réactivable ═════════════════════════════════════════

/**
 * Ce que la sortie fera (biens, locations en cours, biens partagés…) — l'APERÇU du serveur, le même calcul que l'écriture.
 * Rend le motif (texte) si la lecture échoue.
 */
async function lireApercu(sujet: ApercuArchivage['sujet'], id: number): Promise<ApercuArchivage | string> {
  try {
    const res = await fetch(`${API}?apercuArchivage=${id}&sujet=${sujet}`, { cache: 'no-store' });
    const d = await res.json() as { etat?: string; data?: ApercuArchivage; message?: string };
    if (d.etat === 'ok' && d.data !== undefined) return d.data;
    if (d.etat === 'inconnu') return 'Cette fiche n’existe plus.';
    return d.message ?? 'Lecture impossible.';
  } catch {
    return 'Lecture impossible : le serveur n’a pas répondu. Rien n’a été modifié.';
  }
}

/**
 * 🔴 RÈGLE D'ARNO DU 18/10/2026 — elle REMPLACE « sortie refusée si locataire en place » : une location en cours ne
 * bloque plus ; l'écran montre d'abord l'AVERTISSEMENT (la modale des biens occupés, la même que l'écran « Archiver un
 * propriétaire »), puis la sortie clôt ces locations à la date du jour. Sans location en cours : la confirmation simple.
 */
export function BlocSortie({ sujet, id, sortie, apres, explication }: {
  sujet: 'proprietaire' | 'locataire' | 'bien'; id: number; sortie: SortiePortefeuille | null; apres: () => void; explication: string;
}) {
  const [apercu, setApercu] = useState<ApercuArchivage | null>(null);
  const [motif, setMotif] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  // Un PROPRIÉTAIRE : la dernière question (origine de l'archivage) avant le seul clic qui écrit (Arno, 18/10/2026).
  const [etapeOrigine, setEtapeOrigine] = useState(false);
  const [mailEchec, setMailEchec] = useState<string | null>(null);
  /* 🔴🔴 (17/12/2026) « Confirmer la sortie » / « Réactiver » fabrique une clé neuve ; le même corps repart tant que le serveur n'est pas atteint (la section le dit) ;
     dix minutes : « non abouti », « Réessayer maintenant » reprend la MÊME clé et le même geste — jamais deux mails de portefeuille (573) */
  const g = useGesteAvecReprise();
  const dernier = useRef<{ action: 'sortir' | 'reactiver'; confirmeOccupation: boolean; origine?: OrigineArchivage } | null>(null);
  const agir = async (action: 'sortir' | 'reactiver', confirmeOccupation = false, origine?: OrigineArchivage, cleExistante: string | null = null): Promise<void> => {
    setEnvoi(true);
    dernier.current = { action, confirmeOccupation, ...(origine === undefined ? {} : { origine }) };
    const cle = cleExistante ?? nouvelleCleGeste(`${sujet}-${action}`);
    const r = await g.executer({ cle, libelle: `${action === 'sortir' ? 'Sortie' : 'Retour'} du portefeuille (${sujet} n° ${id})` }, (reprise) =>
      envoyerAvecReprise({ action, sujet, id, ...(confirmeOccupation ? { confirmeOccupation: true } : {}), ...(origine === undefined ? {} : { origine }) }, cle, reprise));
    setEnvoi(false);
    if (r.reprise === 'limite') return; // la ligne « non abouti » le dit (« Réessayer maintenant », même clé)
    const m = r.motif;
    setMotif(m);
    // Arno (18/10/2026) : le mail de confirmation ne bloque jamais — mais un échec se DIT.
    const dm = dernierMail as { envoye: boolean; ignore: boolean; motif: string | null } | undefined;
    setMailEchec(m === null && dm !== undefined && !dm.envoye && !dm.ignore ? `Enregistré, mais mail de confirmation non envoyé${dm.motif ? ` : ${dm.motif}` : ''}.` : null);
    if (m === null) { setApercu(null); setEtapeOrigine(false); apres(); }
  };
  const preparer = async (): Promise<void> => {
    setMotif(null);
    setEnvoi(true);
    const a = await lireApercu(sujet, id);
    setEnvoi(false);
    if (typeof a === 'string') setMotif(a); else setApercu(a);
  };
  const date = (iso: string): string => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const occupe = apercu !== null && apercu.occupees.length > 0;
  return (
    <section aria-label="Portefeuille">
      {sortie !== null ? (
        <div className="loc-sortie" role="status" data-sortie>
          {sujet === 'proprietaire'
            ? <span data-origine-archivage><strong>Archivé le {date(sortie.le)}{sortie.par === null ? '' : ` par ${sortie.par}`}{sortie.origine ? ` — ${sortie.origine}` : ''}</strong> · sorti du portefeuille, la fiche reste consultable, rien n’a été effacé.</span>
            : <span data-origine-sortie><strong>Sorti du portefeuille</strong> le {date(sortie.le)}{sortie.par === null ? '' : ` par ${sortie.par}`}{sortie.origine ? ` — ${sortie.origine}` : ''} — la fiche reste consultable, rien n’a été effacé.</span>}
          <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={envoi} onClick={() => void agir('reactiver')}>Réactiver</button>
        </div>
      ) : apercu === null || occupe ? (
        <div className="loc-boutons" style={{ justifyContent: 'flex-start', marginTop: 0 }}>
          <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={envoi} onClick={() => { setEtapeOrigine(false); void preparer(); }}>Sortir du portefeuille…</button>
        </div>
      ) : etapeOrigine ? (
        <div className="loc-confirmation" role="alertdialog" aria-label="Dernière question avant l’archivage définitif" data-etape="origine">
          <QuestionOrigine envoi={envoi} motif={motif} onRetour={() => { setEtapeOrigine(false); setMotif(null); }} onArchiver={(o) => void agir('sortir', false, o)} />
        </div>
      ) : (
        <div className="loc-confirmation" role="alertdialog" aria-label="Confirmer la sortie du portefeuille">
          <p style={{ margin: '0 0 8px' }}><strong>Sortir du portefeuille ?</strong> {explication}</p>
          {apercu.partages.length > 0 && (
            <p className="loc-sortie" style={{ margin: '0 0 8px' }} data-biens-partages>Non archivé{apercu.partages.length > 1 ? 's' : ''}, détenu{apercu.partages.length > 1 ? 's' : ''} aussi par un autre propriétaire actif : {apercu.partages.map((p) => `${libelleBien(p)} (avec ${p.autres.join(', ')})`).join(' ; ')}.</p>
          )}
          <p className="loc-muet" style={{ margin: '0 0 8px' }}>{phraseArchivage(sujet)}</p>
          <div className="loc-boutons" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setApercu(null)}>Annuler</button>
            <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={envoi}
              onClick={() => { if (sujet === 'proprietaire') setEtapeOrigine(true); else void agir('sortir'); }}>Confirmer la sortie</button>
          </div>
        </div>
      )}
      {occupe && sortie === null && (
        <ModaleArchivage apercu={apercu} envoi={envoi} motif={motif} demanderOrigine={sujet === 'proprietaire'}
          onConfirmer={(o) => void agir('sortir', true, o)} onAnnuler={() => { setApercu(null); setMotif(null); }} />
      )}
      {motif !== null && !occupe && !etapeOrigine && <p className="cp-refus" role="alert">{motif}</p>}
      {/* 🔴🔴 (17/12/2026) le serveur n'a pas été atteint : la reprise court (même clé) ; dix minutes : non abouti, « Réessayer maintenant » (même clé, même geste) */}
      <LignesGesteReprise g={g} onReessayer={(k) => { const d = dernier.current; if (d !== null) void agir(d.action, d.confirmeOccupation, d.origine, k); }} />
      {mailEchec !== null && <p className="loc-alerte loc-alerte--orange" role="alert" data-mail-echec>{mailEchec}</p>}
    </section>
  );
}

// ══ ① LE PROPRIÉTAIRE : en gestion ? · N° de mandat · portefeuille ═══════════════════════════════════════════════════

export function SectionLocationProprietaire({ proprietaireId }: { proprietaireId: number }) {
  const { lu, relire } = useFiche<FicheProprietaireLocation>(`proprietaire=${proprietaireId}`);
  const resume = lu.etat === 'ok'
    ? lu.data.mandatsBiens !== undefined
      // 🔴🔴 (Arno, 18/11/2026, « Mandat par bien ») les n° de SES BIENS
      ? [lu.data.statutsBiens ? mentionEnGestionProprietaire(lu.data.statutsBiens) : null,
        ...[...new Set(lu.data.mandatsBiens.filter((m) => m.numero !== null).map((m) => `${m.sorte === 'transaction' ? 'mandat de transaction' : 'mandat'} ${m.numero}`))],
        lu.data.sortie === null ? null : `archivé${lu.data.sortie.origine ? ` — ${lu.data.sortie.origine}` : ''}`].filter((x) => x).join(' · ')
      : [lu.data.statutsBiens ? mentionEnGestionProprietaire(lu.data.statutsBiens) : null, lu.data.numeroMandat === null ? null : `mandat ${lu.data.numeroMandat}`,
      lu.data.numeroMandatTransaction ? `mandat de transaction ${lu.data.numeroMandatTransaction}` : null,
      lu.data.mandatGestionSigneLe ? `mandat de gestion signé le ${lu.data.mandatGestionSigneLe.split('-').reverse().join('/')}` : null,
      lu.data.mandatTransactionSigneLe ? `mandat de transaction signé le ${lu.data.mandatTransactionSigneLe.split('-').reverse().join('/')}` : null,
      lu.data.sortie === null ? null : `archivé${lu.data.sortie.origine ? ` — ${lu.data.sortie.origine}` : ''}`].filter((x) => x).join(' · ')
    : '';
  return (
    <Repli titre="Location — gestion, mandat et portefeuille" resume={resume}>
      <Lecture lu={lu}>{(d) => (
        <>
          {/* Arno (21/10/2026) — la bascule « en gestion » (une colonne plus lue) est remplacée par la mention CALCULÉE sur les
              statuts de ses biens, en lecture seule (accord d'Arno pour ce retrait ; la colonne reste en base). */}
          <EnGestionCalcule comptes={d.statutsBiens} />
          {/* 🔴🔴 Arno (18/11/2026, « Mandat par bien », réponse 2) — « les champs « N° de mandat de gestion / de transaction » deviennent, avec l'accord
              d'Arno, la liste en lecture seule des n° de ses biens (chacun modifiable sur son bien) » ; sans la 492 : les champs d'avant. */}
          {d.mandatsBiens !== undefined ? (
            <MandatsDesBiens mandats={d.mandatsBiens} ancien={{ gestion: d.numeroMandat, transaction: d.numeroMandatTransaction ?? null }} />
          ) : (
            <>
              {d.location372 && <Mandat proprietaireId={proprietaireId} valeur={d.numeroMandat} apres={relire} signeLe={d.mandatGestionSigneLe} />}
              {d.location372 && d.numeroMandatTransaction !== undefined
                && <Mandat proprietaireId={proprietaireId} valeur={d.numeroMandatTransaction} apres={relire} sorte="transaction" signeLe={d.mandatTransactionSigneLe} />}
            </>
          )}
          <BlocSortie sujet="proprietaire" id={proprietaireId} sortie={d.sortie ?? null} apres={relire}
            explication="Le propriétaire sort avec ses biens encore dans le portefeuille (et leurs annexes) ; un bien qu’un autre propriétaire actif détient aussi reste." />
          <p className="loc-muet" style={{ margin: 0 }}>
            <a href={`/admin/location/nouveau-bien?proprietaires=${proprietaireId}`}>+ Ajouter un bien à ce propriétaire (formulaire de la Location)</a>
          </p>
        </>
      )}</Lecture>
    </Repli>
  );
}

/**
 * 🔴🔴 Arno (18/11/2026, « Mandat par bien ») — LES N° DE MANDAT DE SES BIENS, en lecture seule : chacun avec son bien (lien vers la fiche, où il se
 * modifie). Un n° encore sur la fiche du propriétaire (d'avant le mandat par bien, pas encore repris sur ses biens) est dit, jamais perdu.
 */
function MandatsDesBiens({ mandats, ancien }: { mandats: MandatDUnBien[]; ancien: { gestion: string | null; transaction: string | null } }) {
  const date = (d: string | null): string => (d === null ? '' : `, signé le ${d.split('-').reverse().join('/')}`);
  const repris = (sorte: 'gestion' | 'transaction', n: string | null): boolean => n === null || mandats.some((m) => m.sorte === sorte && m.numero === n);
  return (
    <section className="loc-bloc" data-mandats-des-biens>
      <h3>N° de mandat de ses biens</h3>
      {mandats.length === 0 ? <p className="loc-muet" style={{ margin: 0 }}>Aucun n° de mandat sur ses biens.</p> : (
        <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {mandats.map((m) => (
            <li key={`${m.lotId}-${m.sorte}`} data-mandat-du-bien={m.lotId} style={{ overflowWrap: 'anywhere' }}>
              {m.sorte === 'transaction' ? 'Mandat de transaction locative' : 'Mandat de gestion'}{m.numero ? ` n° ${m.numero}` : ''}{date(m.signeLe)} — <a href={`/admin/location/bien/${m.lotId}`}>{m.adresse}</a>
            </li>))}
        </ul>
      )}
      {!repris('gestion', ancien.gestion) && <p className="loc-muet" style={{ margin: 0 }} data-mandat-ancien="gestion">N° de mandat de gestion encore sur la fiche du propriétaire (d’avant le mandat par bien) : {ancien.gestion}</p>}
      {!repris('transaction', ancien.transaction) && <p className="loc-muet" style={{ margin: 0 }} data-mandat-ancien="transaction">N° de mandat de transaction locative encore sur la fiche du propriétaire (d’avant le mandat par bien) : {ancien.transaction}</p>}
      <p className="loc-muet" style={{ margin: 0 }}>Chaque n° se modifie sur la fiche de son bien (« Modifier le bien »).</p>
    </section>
  );
}

/** « En gestion : oui (N biens) » — calculé sur les statuts de ses biens, en lecture seule. */
function EnGestionCalcule({ comptes }: { comptes: ComptesStatuts | undefined }) {
  if (comptes === undefined) return null;
  return (
    <section className="loc-bloc" data-en-gestion-calcule>
      <h3>Propriétaire en gestion ?</h3>
      <p style={{ margin: 0 }}>{mentionEnGestionProprietaire(comptes)}</p>
      <p className="loc-muet" style={{ margin: '4px 0 0' }}>Calculé sur le statut de ses biens (il se change bien par bien, sur la fiche du bien).</p>
    </section>
  );
}

function Mandat({ proprietaireId, valeur, apres, sorte = 'gestion', signeLe }: { proprietaireId: number; valeur: string | null; apres: () => void; sorte?: 'gestion' | 'transaction';
  /** Arno (21/10/2026, 397) — la date de signature, saisie à « Nouveau bien » (affichée). */
  signeLe?: string | null }) {
  const [texte, setTexte] = useState(valeur ?? '');
  const [motif, setMotif] = useState<string | null>(null);
  const [fait, setFait] = useState(false);
  return (
    <section className="loc-bloc" data-mandat={sorte}>
      <h3>{sorte === 'transaction' ? 'N° de mandat de transaction locative' : 'N° de mandat de gestion'}</h3>
      {signeLe ? <p className="loc-muet" style={{ margin: 0 }} data-mandat-signe={sorte}>Signé le {signeLe.split('-').reverse().join('/')}</p> : null}
      <form className="loc-actions" style={{ alignItems: 'flex-end' }} onSubmit={(e) => {
        e.preventDefault();
        void envoyer({ action: 'numero-mandat', id: proprietaireId, numeroMandat: texte, sorte }).then((m) => {
          setMotif(m); setFait(m === null); if (m === null) apres();
        });
      }}>
        <label className="loc-champ" style={{ flex: '1 1 16rem' }}>Texte libre, facultatif — jamais généré ni numéroté par l’outil
          <input value={texte} onChange={(e) => { setTexte(e.target.value); setFait(false); }} placeholder={sorte === 'transaction' ? 'ex. MT 2026-041' : 'ex. MG 2026-041'} /></label>
        <button type="submit" className="svv-btn svv-btn-primary gst-btn">Enregistrer</button>
      </form>
      {fait && <p className="loc-muet" role="status">Enregistré.</p>}
      {motif !== null && <p className="cp-refus" role="alert">{motif}</p>}
    </section>
  );
}

// ══ ② LE BIEN : portefeuille · annexes en arbre · caractéristiques · compléments · loyer de départ et taux ═══════════

export function SectionLocationBien({ lotId, ouvrir }: { lotId: number; ouvrir: Ouvrir }) {
  const { lu, relire: relireSeul } = useFiche<FicheBienLocation>(`lot=${lotId}`);
  /* Arno (21/10/2026) — UNE SEULE source avec l'encart du bien : chaque enregistrement d'ici prévient la page (l'encart se relit),
     et cette section se relit quand l'encart (ou un autre bloc) enregistre, ou au retour sur l'onglet. */
  useRelectureBien(lotId, relireSeul);
  const relire = (): void => { relireSeul(); annoncerBienModifie(lotId); };
  const resume = lu.etat === 'ok'
    ? [lu.data.parent !== null ? 'annexe' : liste(lu.data.annexes).length > 0 ? `${liste(lu.data.annexes).length} annexe(s)` : null,
      lu.data.complements?.typeLogement ? LIBELLE_TYPE_LOGEMENT[lu.data.complements.typeLogement as TypeLogement] : null,
      lu.data.sortie === null || lu.data.sortie === undefined ? null : 'sorti du portefeuille',
      resumePreavis(lu.data.preavis),
      // Arno (18/10/2026) : « DPE à renseigner » / « Entretien à renseigner » d'un bien existant — visibles, jamais bloquants.
      // Un import WIPPIMMO n'a pas de catégorie : sa famille se DÉDUIT de sa nature (la règle commune `categorieDuBien`).
      ...(lu.data.parent === null && lu.data.complements ? aRenseignerDuBien(lu.data.complements, familleDeCategorie(categorieDuBien(lu.data.bien))) : [])].filter((x) => x).join(' · ')
    : '';
  return (
    <Repli titre="Location — annexes, caractéristiques, loyer et portefeuille" resume={resume}>
      <Lecture lu={lu}>{(d) => {
        const b = d.bien;
        const f = d.fiche;
        const logement = d.parent ?? b;
        const annexes = d.parent === null ? liste(d.annexes) : [];
        const conditions = new Map(liste(d.locations).map((l) => [l.occupationId, l.location]));
        const enregistrerConditions = async (occupationId: number, c: Record<string, unknown>): Promise<string | null> => {
          const m = await envoyer({ action: 'conditions-location', occupationId, conditions: c });
          if (m === null) relire();
          return m;
        };
        // Arno (20/10/2026) : les baux du bien du plus récent au plus ancien, selon la date d'entrée.
        const occupations = [...liste(f.occupations)].sort(parEntreeLaPlusRecente);
        return (
          <>
            {d.parent !== null && (
              <p className="loc-alerte">Annexe du logement <LienFiche sorte="lot" id={d.parent.id} ouvrir={ouvrir}>
                {[d.parent.adresse, d.parent.commune].filter((x) => x).join(', ')}{d.parent.etage === null ? '' : ` — ${libelleEtage(d.parent.etage)}`}
              </LienFiche> : ce lien est gardé pour toujours.</p>
            )}
            <FichesAutonomes d={d} ouvrir={ouvrir} />
            <section className="loc-bloc" data-arbre>
              <h3>Le logement et ses annexes</h3>
              <ul className="loc-arbre">
                <LigneArbre b={logement} courant={logement.id === b.id} ouvrir={ouvrir} />
                {annexes.map((a) => <LigneArbre key={a.id} b={a} enfant courant={a.id === b.id} ouvrir={ouvrir} carte={d.location372 ? relire : undefined}
                  ficheAutonome={liste(d.autonomes).find((g) => g.statut === 'active' && g.lotIds.includes(a.id))?.teteId ?? a.id} />)}
              </ul>
              {d.parent === null && d.location372 && <AjoutAnnexes parentId={b.id} rattachables={[...liste(d.rattachables)]} apres={relire} />}
            </section>
            <BlocPreavis apres={relire} lignes={liste(d.preavis).map((x) => {
              const o = occupations.find((y) => y.occupationId === x.occupationId);
              return { cle: x.occupationId, entree: o?.entree ?? null, p: x.preavis,
                libelle: o === undefined ? <strong>Occupation {x.occupationId}</strong> : <LienFiche sorte="locataire" id={o.locataireId} ouvrir={ouvrir}>{o.nom}</LienFiche> };
            })} />
            <Caracteristiques b={b} modifiable={d.location372} apres={relire} />
            {d.complements !== null && d.complements !== undefined
              && <Complements id={b.id} c={d.complements} apres={relire} annexe={b.parentId !== null} categorie={b.categorie}
                familleMention={familleDeCategorie(categorieDuBien(b))} />}
            {d.location372 !== false && occupations.length > 0 && (
              <section className="loc-bloc" data-loyers>
                <h3>Loyer de départ et taux de gestion</h3>
                <ul className="loc-liste">
                  {occupations.map((o) => (
                    <li key={o.occupationId} style={{ display: 'block' }}>
                      <p style={{ margin: '0 0 6px' }}>
                        <LienFiche sorte="locataire" id={o.locataireId} ouvrir={ouvrir}>{o.nom}</LienFiche>{' '}
                        <span className="loc-muet">{o.encours ? `en place${o.entree === null ? '' : ` depuis le ${formaterDateIso(o.entree)}`}` : periodeOccupation(o.entree, o.sortie)}</span>
                      </p>
                      <div className="cp-lignes">
                        <LocationCarte location={conditions.get(o.occupationId) ?? null} modifiable={f.modifiable} onEnregistrer={enregistrerConditions} lecture={!o.encours} />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <BlocSortie sujet="bien" id={b.id} sortie={d.sortie ?? null} apres={relire}
              explication={d.parent === null ? 'Le bien sort avec ses annexes.' : 'Cette annexe sort seule ; son lien avec le logement est gardé.'} />
          </>
        );
      }}</Lecture>
    </Repli>
  );
}

/**
 * Arno (19/10/2026) — LES FICHES AUTONOMES d'un bien (migration 386) : pour un lot qui en fait partie, « Issu de : [bien
 * d'origine] » et les lots de ce bien autonome ; une fiche réintégrée reste consultable, avec son statut. Pour une fiche
 * d'origine, les lots RÉINTÉGRÉS : leur historique reste visible depuis ici (lien vers la fiche du lot, qui le porte).
 */
function FichesAutonomes({ d, ouvrir }: { d: FicheBienLocation; ouvrir: Ouvrir }) {
  const toutes = liste(d.autonomes);
  const siennes = toutes.filter((g) => g.lotIds.includes(d.bien.id));
  const active = siennes.find((g) => g.statut === 'active') ?? null;
  const reintegrees = siennes.filter((g) => g.statut === 'reintegree');
  const deLOrigine = d.parent === null ? toutes.filter((g) => g.origineId === d.bien.id && g.statut === 'reintegree') : [];
  if (active === null && reintegrees.length === 0 && deLOrigine.length === 0) return null;
  const date = (iso: string | null): string => (iso === null ? '' : formaterDateIso(iso.slice(0, 10)));
  return (
    <section className="loc-bloc" data-fiches-autonomes>
      {active !== null && (
        <div data-fiche-autonome-active>
          <p style={{ margin: 0 }}><strong>Bien autonome</strong> — issu de : <LienFiche sorte="lot" id={active.origineId} ouvrir={ouvrir}>{active.origineTitre}</LienFiche>
            {' '}<span className="loc-muet">(depuis le {date(active.creeLe)})</span></p>
          {active.lotIds.length > 1 && (
            <p style={{ margin: 0 }} data-lots-autonomes>Lots de ce bien : {active.lotIds.map((id, i) => (
              <span key={id}>{i > 0 ? ' · ' : ''}{id === d.bien.id ? <strong>ce lot</strong> : <LienFiche sorte="lot" id={id} ouvrir={ouvrir}>lot {id}</LienFiche>}</span>))}</p>
          )}
        </div>
      )}
      {reintegrees.map((g) => (
        <p key={g.id} className="loc-muet" style={{ margin: 0 }} data-fiche-reintegree={g.id}>
          Fiche autonome du {date(g.creeLe)} : <strong>réintégrée dans</strong> <LienFiche sorte="lot" id={g.origineId} ouvrir={ouvrir}>{g.origineTitre}</LienFiche> le {date(g.closLe)}.</p>
      ))}
      {deLOrigine.length > 0 && (
        <div data-lots-reintegres>
          <p style={{ margin: 0 }}><strong>Lots réintégrés</strong> — leur historique reste visible :</p>
          <ul className="loc-liste">
            {[...new Set(deLOrigine.flatMap((g) => g.lotIds))].map((id) => {
              const g = deLOrigine.find((x) => x.lotIds.includes(id))!;
              return <li key={id}><LienFiche sorte="lot" id={id} ouvrir={ouvrir}>Lot {id} — historique</LienFiche> <span className="loc-muet">réintégré le {date(g.closLe)}</span></li>;
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

function LigneArbre({ b, enfant = false, courant, ouvrir, carte, ficheAutonome }: {
  b: BienLocation; enfant?: boolean; courant: boolean; ouvrir: Ouvrir;
  /** Arno (19/10/2026) — la fiche du bien autonome d'une annexe détachée (le lot qui la présente). */
  ficheAutonome?: number;
  /** Arno, 18/10/2026 — sous le logement, chaque annexe porte sa carte (annotation, Supprimer · Détacher · Fermer). */
  carte?: () => void;
}) {
  const parking = [b.parkingSituation ? LIBELLE_SITUATION_PARKING[b.parkingSituation as SituationParking] : null,
    b.parkingType ? LIBELLE_TYPE_PARKING[b.parkingType as TypeParking] : null].filter((x) => x).join(' · ');
  const titre = enfant
    ? `${titreAnnexe(b, LIBELLE_CATEGORIE[b.categorie])}${b.porte === null ? '' : ` n° ${b.porte}`}${parking === '' ? '' : ` (${parking})`}`
      + (b.adresseAutre ? ` — autre adresse : ${[b.adresse, b.commune].filter((x) => x).join(', ')}` : '')
    : `${LIBELLE_CATEGORIE[b.categorie]} · ${[b.adresse, b.commune].filter((x) => x).join(', ')}`;
  return (
    <li className={enfant ? 'loc-enfant' : undefined} data-annexe={enfant ? 'oui' : undefined}>
      <span>
        {courant ? <strong>{titre}</strong> : <LienFiche sorte="lot" id={b.id} ouvrir={ouvrir}>{titre}</LienFiche>}
        {resumeBien(b) !== '' && <span className="loc-muet"> · {resumeBien(b)}</span>}
      </span>
      {/* Arno (19/10/2026) — sous le logement, l'annexe détachée : « Bien autonome — détaché le JJ/MM/AAAA », avec le lien vers sa fiche. */}
      <span className="loc-muet">{b.detachee ? (
        <span className="loc-etiquette-detachee" data-bien-autonome>Bien autonome{b.detacheeLe ? ` — détaché le ${formaterDateIso(b.detacheeLe.slice(0, 10))}` : ''}</span>
      ) : null}{b.detachee && enfant ? <>{' '}<LienFiche sorte="lot" id={ficheAutonome ?? b.id} ouvrir={ouvrir}>sa fiche</LienFiche></> : null}{' '}
        {b.sorti ? 'sorti du portefeuille' : b.locataireEnPlace === null ? 'libre' : `loué à ${b.locataireEnPlace}`}</span>
      {enfant && carte !== undefined && !b.sorti && <CarteAnnexe b={b} apres={carte} />}
    </li>
  );
}

/**
 * La carte d'une annexe dans la fiche du logement (Arno, 18/10/2026) : « Annotation » (2 lignes, s'agrandit), et « Supprimer »
 * (après confirmation : l'annexe SORT du portefeuille comme les autres fiches — jamais d'effacement en base), « Détacher » /
 * « Rattacher » (une marque ; le lien avec le logement est gardé), « Fermer » (une ligne résumée ; un clic la rouvre).
 */
function CarteAnnexe({ b, apres }: { b: BienLocation; apres: () => void }) {
  const [fermee, setFermee] = useState(false);
  const [aConfirmer, setAConfirmer] = useState(false);
  const [annotation, setAnnotation] = useState(b.annotation ?? '');
  const [motif, setMotif] = useState<string | null>(null);
  const [fait, setFait] = useState(false);
  const [occupee, setOccupee] = useState<ApercuArchivage | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const geste = async (corps: Record<string, unknown>): Promise<void> => {
    setEnvoi(true);
    const m = await envoyer(corps);
    setEnvoi(false);
    setMotif(m);
    if (m === null) { setOccupee(null); apres(); }
  };
  // « Oui, supprimer » : une annexe LOUÉE (un parking, par exemple) passe d'abord par l'avertissement — règle d'Arno du
  // 18/10/2026, la même que pour un bien ou un propriétaire.
  const supprimer = async (): Promise<void> => {
    setAConfirmer(false);
    const a = await lireApercu('bien', b.id);
    if (typeof a === 'string') { setMotif(a); return; }
    if (a.occupees.length > 0) { setOccupee(a); return; }
    await geste({ action: 'sortir', sujet: 'bien', id: b.id });
  };
  return (
    <div className={`loc-carte-annexe${fermee ? ' loc-carte-annexe--fermee' : ''}`} data-carte-annexe={b.id}>
      <div className="loc-annexe-tete">
        {fermee
          ? <button type="button" className="loc-annexe-resume" onClick={() => setFermee(false)} aria-expanded={false} data-resume-annexe>{resumeAnnexe(b)}</button>
          : <span className="loc-annexe-titre loc-muet">{resumeAnnexe(b)}</span>}
        <span className="loc-annexe-actions">
          <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setAConfirmer(true)}>Supprimer</button>
          <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => void geste({ action: 'detacher-annexe', id: b.id, detacher: !b.detachee })}>
            {b.detachee ? 'Rattacher' : 'Détacher'}</button>
          <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setFermee((x) => !x)} aria-expanded={!fermee}>{fermee ? 'Ouvrir' : 'Fermer'}</button>
        </span>
      </div>
      {aConfirmer && (
        <div className="loc-confirmer" role="alert" data-confirmer-suppression>
          <span>Supprimer cette annexe ? Elle sort du portefeuille (rien n’est effacé : son historique et son lien avec le logement restent).</span>
          <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => void supprimer()}>Oui, supprimer</button>
          <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setAConfirmer(false)}>Non</button>
        </div>
      )}
      {!fermee && (
        <form className="loc-grille" onSubmit={(e) => { e.preventDefault(); void envoyer({ action: 'modifier-bien', id: b.id, champs: {
          categorie: b.categorie, etage: b.etage ?? '', porte: b.porte ?? '', numLotCopro: b.numLotCopro ?? '',
          surfaceCarrezM2: b.surfaceCarrezM2 ?? '', surfaceExterieureM2: b.surfaceExterieureM2 ?? '', annotation,
        } }).then((m) => { setMotif(m); setFait(m === null); if (m === null) apres(); }); }}>
          {b.detachee && <p className="loc-muet loc-pleine" style={{ margin: 0 }}>Louable séparément : hors de l’ensemble loué avec le logement, mais rattachée à lui pour toujours.</p>}
          <ZoneAuto etiquette="Annotation" valeur={annotation} placeholder="ex. Accès par la cour, clé chez le gardien" onChange={(v) => { setAnnotation(v); setFait(false); }} />
          <div className="loc-boutons loc-pleine"><button type="submit" className="svv-btn svv-btn-primary gst-btn">Enregistrer l’annotation</button></div>
        </form>
      )}
      {occupee !== null && (
        <ModaleArchivage apercu={occupee} envoi={envoi} motif={motif}
          onConfirmer={() => void geste({ action: 'sortir', sujet: 'bien', id: b.id, confirmeOccupation: true })} onAnnuler={() => { setOccupee(null); setMotif(null); }} />
      )}
      {fait && <p className="loc-muet" role="status">Enregistré.</p>}
      {motif !== null && occupee === null && <p className="cp-refus" role="alert">{motif}</p>}
    </div>
  );
}

function AjoutAnnexes({ parentId, rattachables, apres }: { parentId: number; rattachables: BienLocation[]; apres: () => void }) {
  const [categorie, setCategorie] = useState<Categorie | null>(null);
  const [champs, setChamps] = useState({ etage: '', numLotCopro: '', porte: '', nomAnnexe: '' });
  const [choisi, setChoisi] = useState('');
  const [motif, setMotif] = useState<string | null>(null);
  // 🔴🔴 (Arno, 05/12/2026) un étage inhabituel (ni un nombre ni « RDC ») se confirme d'abord ; l'indicateur part avec lui
  const { demander, modale } = useConfirmationsSaisie();
  const ajouter = async (): Promise<void> => {
    if (!(await demander([{ sorte: 'etage', valeur: champs.etage, champ: () => document.getElementById(`loc-annexe-etage-${parentId}`) }]))) return;
    const m = await envoyer({ action: 'ajouter-annexe', id: parentId, champs: { ...champs, categorie, ...(etageInhabituel(champs.etage) ? { etageConfirme: true } : {}) } });
    setMotif(m);
    if (m === null) { setCategorie(null); setChamps({ etage: '', numLotCopro: '', porte: '', nomAnnexe: '' }); apres(); }
  };
  const rattacher = async (): Promise<void> => {
    const m = await envoyer({ action: 'rattacher-annexe', id: parentId, annexeId: Number(choisi) });
    setMotif(m);
    if (m === null) { setChoisi(''); apres(); }
  };
  return (
    <div style={{ marginTop: 10 }}>
      <div className="loc-actions">
        {(['cave', 'parking', 'autre'] as const).map((c) => (
          <button key={c} type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setCategorie(c)}>
            + {c === 'autre' ? 'Autre annexe' : LIBELLE_CATEGORIE[c]}
          </button>
        ))}
      </div>
      {modale}
      {categorie !== null && (
        <form className="loc-bloc" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); void ajouter(); }}>
          <style>{CSS_CONFIRMATION_SAISIE}</style>
          <div className="loc-grille">
            {categorie === 'autre' && (
              <label className="loc-champ loc-pleine" data-nom-annexe>Nom de l’annexe <span className="loc-oblig">*</span>
                <input value={champs.nomAnnexe} maxLength={80} placeholder="ex. Cellier, Grenier, Local vélo" autoFocus
                  onChange={(e) => setChamps({ ...champs, nomAnnexe: e.target.value })} /></label>
            )}
            <label className="loc-champ">Catégorie
              <select value={categorie} onChange={(e) => setCategorie(e.target.value as Categorie)}>
                {CATEGORIES_ANNEXE.map((c) => <option key={c} value={c}>{LIBELLE_CATEGORIE[c]}</option>)}
              </select></label>
            <label className="loc-champ">Étage<span className="loc-etage-ligne"><input id={`loc-annexe-etage-${parentId}`} value={champs.etage} onChange={(e) => setChamps({ ...champs, etage: e.target.value })} placeholder="ex. -1" inputMode="numeric" />
              <BoutonRdc onChoisir={(x) => setChamps({ ...champs, etage: x })} /></span></label>
            <label className="loc-champ">N° de lot de copropriété<input value={champs.numLotCopro} onChange={(e) => setChamps({ ...champs, numLotCopro: e.target.value })} /></label>
            <label className="loc-champ">{categorie === 'parking' || categorie === 'box' ? 'N° de place' : 'N° de porte'}
              <input autoFocus={categorie !== 'autre'} value={champs.porte} onChange={(e) => setChamps({ ...champs, porte: e.target.value })} /></label>
          </div>
          <div className="loc-boutons">
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setCategorie(null)}>Annuler</button>
            <button type="submit" className="svv-btn svv-btn-primary gst-btn">Ajouter l’annexe</button>
          </div>
          <p className="loc-muet">L’annexe hérite de l’adresse et du propriétaire du logement ; son lien avec lui est gardé pour toujours.</p>
        </form>
      )}
      {rattachables.length > 0 && (
        <div className="loc-actions" style={{ marginTop: 10, alignItems: 'center' }}>
          <select className="loc-select" value={choisi} onChange={(e) => setChoisi(e.target.value)} aria-label="Bien existant à rattacher">
            <option value="">Rattacher un bien existant du même propriétaire…</option>
            {rattachables.map((r) => (
              <option key={r.id} value={r.id}>{LIBELLE_CATEGORIE[r.categorie]} · {[r.adresse, r.commune].filter((x) => x).join(', ')} (réf. {r.numero})</option>
            ))}
          </select>
          <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={choisi === ''} onClick={() => void rattacher()}>Rattacher comme annexe</button>
        </div>
      )}
      {motif !== null && <p className="cp-refus" role="alert">{motif}</p>}
    </div>
  );
}

function Caracteristiques({ b, modifiable, apres }: { b: BienLocation; modifiable: boolean; apres: () => void }) {
  const initial = {
    categorie: b.categorie as string, etage: b.etage ?? '', porte: b.porte ?? '', numLotCopro: b.numLotCopro ?? '',
    surfaceCarrezM2: b.surfaceCarrezM2 === null ? '' : String(b.surfaceCarrezM2).replace('.', ','),
    surfaceExterieureM2: b.surfaceExterieureM2 === null ? '' : String(b.surfaceExterieureM2).replace('.', ','),
    adresse: b.adresse ?? '', codePostal: b.codePostal ?? '', commune: b.commune ?? '', nomAnnexe: b.nomAnnexe ?? '',
  };
  const [edition, setEdition] = useState(false);
  const [v, setV] = useState(initial);
  const [motif, setMotif] = useState<string | null>(null);
  /* 🔴🔴 (Arno, 17/11/2026, « Adresses uniformisées », lot 3) l'adresse d'un bien créé ici : ChampAdresseBan tel quel (code postal et commune remplis
     par le choix), « hors liste » confirmée, « sans numéro » confirmée ; une adresse non touchée n'est ni revérifiée ni requalifiée */
  const adrInitial = { verifiee: true, nature: b.adresseNature ?? null, horsListeConfirme: false, sansNumeroConfirme: false };
  const [adrEtat, setAdrEtat] = useState<Omit<AdresseBienSaisie, 'adresse' | 'codePostal' | 'commune'>>(adrInitial);
  const [fenetreSansNumero, setFenetreSansNumero] = useState(false);
  const adr: AdresseBienSaisie = { adresse: v.adresse, codePostal: v.codePostal, commune: v.commune, ...adrEtat };
  const changerAdr = (f: (x: AdresseBienSaisie) => AdresseBienSaisie): void => {
    const n = f(adr);
    setV((x) => ({ ...x, adresse: n.adresse, codePostal: n.codePostal, commune: n.commune }));
    setAdrEtat({ verifiee: n.verifiee, nature: n.nature, horsListeConfirme: n.horsListeConfirme, sansNumeroConfirme: n.sansNumeroConfirme });
  };
  const adrTouchee = b.creeDansLApplication && adresseBienTouchee(adr, { adresse: initial.adresse, codePostal: initial.codePostal, commune: initial.commune, nature: b.adresseNature ?? null });
  /* 🔴 Arno (25/10/2026) — choix en cascade remis à zéro : quitter « Autre annexe » vide son nom (le message le dit) ; seul le chemin choisi part. */
  const [nomEfface, setNomEfface] = useState(false);
  const changerCategorie = (val: string): void => {
    setNomEfface(v.categorie === 'autre' && val !== 'autre' && v.nomAnnexe.trim() !== '');
    setV((x) => ({ ...x, categorie: val, ...(x.categorie === 'autre' && val !== 'autre' ? { nomAnnexe: '' } : {}) }));
  };
  const champ = (k: keyof typeof initial, mot: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="loc-champ">{mot}{props.inputMode === 'decimal' ? <ChampNombre value={v[k]} surface={/^surface/.test(String(k))} onChange={(e) => { const val = e.target.value; setV((x) => ({ ...x, [k]: val })); }} {...props} /> : <input value={v[k]} onChange={(e) => { const val = e.target.value; setV((x) => ({ ...x, [k]: val })); }} {...props} />}</label>
  );
  // 🔴🔴 (Arno, 05/12/2026) un étage inhabituel CHANGÉ se confirme d'abord (modale) ; déjà enregistré et inchangé : rien ne se redemande
  const { demander, modale } = useConfirmationsSaisie();
  const enregistrer = async (sansNumeroOk = adr.sansNumeroConfirme): Promise<void> => {
    const etageChange = v.etage.trim() !== initial.etage.trim();
    if (etageChange && !(await demander([{ sorte: 'etage', valeur: v.etage, champ: () => document.getElementById(`loc-etage-${b.id}`) }]))) return;
    const etageConfirme = etageInhabituel(v.etage);
    const verdict = verifierChampsBien({ ...v, etageConfirme });
    if (!verdict.ok) { setMotif(verdict.motif); return; }
    const refusAdr = refusAdresseBienEcran(adr, adrTouchee);
    if (refusAdr !== null) { setMotif(refusAdr); return; }
    if (sansNumeroAConfirmer({ ...adr, sansNumeroConfirme: sansNumeroOk }, adrTouchee)) { setFenetreSansNumero(true); return; }
    const champs = { ...(v.categorie === 'autre' ? v : { ...v, nomAnnexe: '' }), ...(etageConfirme ? { etageConfirme: true } : {}),
      ...(adrTouchee ? { adresseSaisie: metaAdresseBien({ ...adr, sansNumeroConfirme: sansNumeroOk }) } : {}) };
    const m = await envoyer({ action: 'modifier-bien', id: b.id, champs });
    setMotif(m);
    if (m === null) { setEdition(false); apres(); }
  };
  return (
    <section className="loc-bloc">
      {modale}
      <h3>Caractéristiques</h3>
      {!edition ? (
        <>
          <dl className="loc-grille" style={{ margin: 0 }}>
            {[...(b.categorie === 'autre' ? [['Nom de l’annexe', b.nomAnnexe ?? null]] : []),
              ['Catégorie', LIBELLE_CATEGORIE[b.categorie]], ['Étage', libelleEtage(b.etage)], ['N° de porte / place', b.porte],
              ['N° de lot de copropriété', b.numLotCopro],
              ['Surface Carrez/Boutin m²', b.surfaceCarrezM2 === null ? null : `${String(b.surfaceCarrezM2).replace('.', ',')} m²`],
              ['Surface extérieure', b.surfaceExterieureM2 === null ? null : `${String(b.surfaceExterieureM2).replace('.', ',')} m²`]]
              .map(([mot, val]) => (
                <div key={mot}><dt className="loc-muet">{mot}</dt><dd style={{ margin: 0 }}>{val ?? <span className="loc-muet">non renseigné</span>}
                  {/* 🔴🔴 (Arno, 05/12/2026) la valeur du propriétaire (rouge jusqu'au « Pris en compte ») ; hors fiche de la Location : rien */}<MarqueProprietaire libelle={mot as string} /></dd></div>
              ))}
          </dl>
          {modifiable && <div className="loc-boutons"><button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => { setV(initial); setAdrEtat(adrInitial); setEdition(true); }}>Modifier</button></div>}
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void enregistrer(); }}>
          <style>{CSS_CONFIRMATION_SAISIE}</style>
          <div className="loc-grille">
            <label className="loc-champ">Catégorie
              <select value={v.categorie} onChange={(e) => changerCategorie(e.target.value)} data-categorie-fiche>
                {CATEGORIES.map((c) => <option key={c} value={c}>{LIBELLE_CATEGORIE[c]}</option>)}
              </select>
              {nomEfface && <small className="loc-muet" role="status" data-chemin-efface="autre">Les informations propres à « {LIBELLE_CATEGORIE.autre} » ont été effacées.</small>}</label>
            {v.categorie === 'autre' && champ('nomAnnexe', 'Nom de l’annexe *', { placeholder: 'ex. Cellier, Grenier, Local vélo', maxLength: 80 })}
            <label className="loc-champ">Étage<span className="loc-etage-ligne"><input id={`loc-etage-${b.id}`} value={v.etage} onChange={(e) => { const val = e.target.value; setV((x) => ({ ...x, etage: val })); }}
              placeholder="ex. 3, RDC, -1" inputMode="numeric" /><BoutonRdc onChoisir={(x) => setV((y) => ({ ...y, etage: x }))} /></span></label>
            {champ('porte', 'N° de porte / de place')}
            {champ('numLotCopro', 'N° de lot de copropriété')}
            {champ('surfaceCarrezM2', 'Surface Carrez/Boutin m²', { inputMode: 'decimal' })}
            {champ('surfaceExterieureM2', 'Surface extérieure (m²)', { inputMode: 'decimal' })}
          </div>
          {b.creeDansLApplication && <AdresseBien nom="caracteristiques" id={`loc-adresse-car-${b.id}`} etiquette="Adresse" valeur={adr} onChange={changerAdr} />}
          {/* 🔴🔴 (Arno, 17/11/2026, « Adresses multiples d'une copropriété ») « Rattacher à la copropriété <nom> — <adresses> ? » */}
          {b.creeDansLApplication && <PropositionRattachement adresse={{ libelle: v.adresse, codePostal: v.codePostal, commune: v.commune }} />}
          {!b.creeDansLApplication && <p className="loc-muet">L’adresse de ce bien est tenue par WIPPIMMO : elle se corrige là-bas.</p>}
          <div className="loc-boutons">
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setEdition(false)}>Annuler</button>
            <button type="submit" className="svv-btn svv-btn-primary gst-btn">Enregistrer</button>
          </div>
        </form>
      )}
      {motif !== null && <p className="cp-refus" role="alert">{motif}</p>}
      {fenetreSansNumero && (
        <FenetreCarte titre={TITRE_SANS_NUMERO_PERSONNE} lignes={texteSansNumeroPersonne(adresseBienEnLigne(adr))}
          boutons={[{ mot: 'Annuler', onClic: () => setFenetreSansNumero(false) }, /* (décision d'Arno, 29/11/2026) « Corriger » devient « Annuler », même effet */
            { mot: 'Confirmer', principal: true, onClic: () => { setAdrEtat((x) => ({ ...x, sansNumeroConfirme: true })); setFenetreSansNumero(false); void enregistrer(true); } }]}
          onFermer={() => setFenetreSansNumero(false)} />
      )}
      {edition && b.creeDansLApplication && <style>{CSS_CHAMP_ADRESSE + CSS_ADRESSE_BIEN}</style>}
    </section>
  );
}

/** Les informations complémentaires du bien (migration 374) : saisies au formulaire complet, complétables ici. */
/** (exporté pour l'épreuve des digicodes unifiés, lot 4) */
export function Complements({ id, c, apres, annexe = false, categorie, familleMention = null }: {
  id: number; c: ComplementsFiche; apres: () => void; annexe?: boolean; categorie: string;
  /** La famille DÉDUITE (nature WIPPIMMO pour un import) — seulement pour les mentions « à renseigner », rien d'autre. */
  familleMention?: ReturnType<typeof familleDeCategorie>;
}) {
  // La famille se DÉDUIT de la catégorie (migration 376) : elle choisit les champs montrés. Une annexe : parking, accès, commentaire.
  const famille = familleDeCategorie(categorie);
  const parking = famille === 'parking' || categorie === 'box';
  const initial = {
    batiment: c.batiment ?? '', escalier: c.escalier ?? '', typeLogement: c.typeLogement ?? '', nombrePieces: c.nombrePieces === null ? '' : String(c.nombrePieces),
    meuble: c.meuble === null ? '' : c.meuble ? 'oui' : 'non', surfaceHabitableM2: c.surfaceHabitableM2 === null ? '' : String(c.surfaceHabitableM2).replace('.', ','),
    syndicId: c.syndicId === null ? '' : String(c.syndicId), epoqueConstruction: c.epoqueConstruction ?? '', chauffage: c.chauffage ?? '',
    dpeClasse: c.dpeNonSoumis === true ? DPE_NON_SOUMIS : c.dpeClasse ?? '', dpeDate: c.dpeDate ?? '', commentaire: c.commentaire ?? '',
    typeLocal: c.typeLocal ?? '', parkingSituation: c.parkingSituation ?? '', parkingType: c.parkingType ?? '',
    surfaceM2: c.surfaceM2 === null ? '' : String(c.surfaceM2).replace('.', ','),
    ascenseur: c.ascenseur === null ? '' : c.ascenseur ? 'oui' : 'non', digicode: c.digicode === null ? '' : c.digicode ? 'oui' : 'non',
    digicodeCode: c.digicodeCode ?? '', precisionAcces: c.precisionAcces ?? '', derniereAg: c.derniereAg ?? '',
    assurancePno: c.assurancePno === undefined || c.assurancePno === null ? '' : c.assurancePno ? 'oui' : 'non', pnoDateAnniversaire: c.pnoDateAnniversaire ?? '',
    chargesCopro: c.chargesCopro ?? '', idFiscal: c.idFiscal ?? '',
    copropriete: c.copropriete === undefined || c.copropriete === null ? '' : c.copropriete ? 'oui' : 'non',
  };
  // La dernière AG (Arno, 18/10/2026) : celle de l'IMMEUBLE du bien, partagée par ses lots ; masquée sans immeuble (parking nu).
  const avecAg = !annexe && c.agApplicable === true;
  // L'entretien à prévoir (Arno, 18/10/2026, migration 379) : sur le bien, pas sur une annexe ; absent sans la migration.
  const avecEntretien = !annexe && c.entretiens !== undefined;
  // « Paiement des charges » (Arno, 21/10/2026, migration 400) : sur le bien, pas une annexe ; absent sans la migration.
  const avecCharges = !annexe && c.chargesCopro !== undefined;
  // « ID fiscal du bien » (Arno, 21/10/2026, migration 401) : le bien principal, JAMAIS une annexe ; absent sans la migration.
  const avecIdFiscal = !annexe && c.idFiscal !== undefined;
  // 🔴 Arno (06/11/2026, 461) — « Copropriété : Oui / Non » : sur le bien (pas une annexe) ; absente sans la migration.
  const avecCopropriete = !annexe && c.copropriete !== undefined;
  const [entretien, setEntretien] = useState(() => versSaisieEntretien(c.entretienAPrevoir, c.entretiens));
  const [edition, setEdition] = useState(false);
  const [v, setV] = useState(initial);
  const [motif, setMotif] = useState<string | null>(null);
  const [syndics, setSyndics] = useState<{ id: number; nom: string }[]>([]);
  useEffect(() => {
    if (!edition) return;
    let vivant = true;
    void fetch(`${API}?syndics=1`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: { id: number; nom: string }[] }>).then((d) => {
      if (vivant) setSyndics(d.etat === 'ok' && Array.isArray(d.data) ? d.data : []);
    }).catch(() => {});
    return () => { vivant = false; };
  }, [edition]);
  /*
   * 🔴🔴 (« Digicodes unifiés », lot 4) avec la 478 : LE MÊME COMPOSANT que la fiche Copropriété — le bâtiment choisi au menu de la copropriété,
   * les codes connus lus (« Corriger une erreur »), une place sans code à saisir (avec « Enregistrer »). Sans la 478 (`null`) : comme avant.
   */
  const [digiBien, setDigiBien] = useState<DigicodesPourBienLu | null>(null);
  const [digiSaisie, setDigiSaisie] = useState<DigicodesAdresseSaisis | null>(null);
  const [batimentConfirme, setBatimentConfirme] = useState(false);
  /** 🔴 (Arno, 17/11/2026 : « Chaque bâtiment créé dans la copropriété doit avoir SA ligne, visible et persistante ») les bâtiments créés au menu
   *  pendant la saisie : chacun garde sa ligne de digicode et entre au registre de la copropriété à l'enregistrement */
  const [batimentsCrees, setBatimentsCrees] = useState<{ libelle: string; confirme: boolean }[]>([]);
  /* 🔴 (Arno, 17/11/2026 : « il ne propose QUE les bâtiments qui ont une ligne de digicode affichée à l'écran […] s'il est recréé, il revient. Si la valeur du
     champ désigne un bâtiment retiré, le champ est vidé avec un message court. ») */
  const retraitsBatiment = useRetraitsBatiment(v.batiment, () => { setV((x) => ({ ...x, batiment: '' })); setBatimentConfirme(false); });
  const creerBatiment = (libelle: string, confirme: boolean): void => { setBatimentsCrees((x) => [...x.filter((y) => y.libelle !== libelle), { libelle, confirme }]); retraitsBatiment.reprendre(libelle); };
  const [digiRelire, setDigiRelire] = useState(0);
  /* 🔴 (Arno, 17/11/2026 — l'écart du lot 4) tant que la lecture n'a pas répondu : ni l'ancien système ni le composant ; l'ancien système ne
     s'affiche plus QUE sur une base sans la migration 478 (le serveur répond `null`) — un bien sans adresse reçoit une place vide. */
  const [digiCharge, setDigiCharge] = useState(true);
  // 🔴 (Arno, 17/11/2026) lus AUSSI hors édition : chaque code connu y porte son « Modifier » (ModifierDigicodesLus)
  useEffect(() => {
    let vivant = true;
    void fetch(`${API}?digicodesBien=${id}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: DigicodesPourBienLu | null }>)
      .then((d) => { if (!vivant) return; const lu = d.etat === 'ok' ? digicodesBienLisibles(d.data) : null; setDigiBien(lu); setDigiCharge(false); setDigiSaisie(lu === null ? null : saisieDigicodesBien(lu)); })
      .catch(() => { if (vivant) { setDigiBien(null); setDigiSaisie(null); setDigiCharge(false); } });
    return () => { vivant = false; };
  }, [edition, id, digiRelire]);
  const digiEnvoi = digiBien !== null && digiSaisie !== null ? digicodesBienEnvoi(digiSaisie, v.batiment, batimentConfirme, batimentsCrees, digiBien.connus) : null;
  /** 🔴 (« Digicodes unifiés », lot 6) l'écran des destinataires et l'envoi, par la route de la fiche du bien. */
  /** 🔴🔴 (17/12/2026) la reprise du changement de digicode (« Valider la mise à jour et envoyer ») */
  const gDigi = useGesteAvecReprise();
  const echangeDigi = async <T,>(corpsGeste: Record<string, unknown>): Promise<T | string> => {
    if (digiBien === null) return 'Les digicodes ne sont pas chargés.';
    if (digiEnvoi !== null && (digiEnvoi.commun !== null || digiEnvoi.codeBatiment !== null)) return 'Enregistrez (ou effacez) d’abord les digicodes en cours de saisie : rien n’est enregistré.';
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...corpsGeste, immeuble: digiBien.copropriete.cle }) });
      const d = (await r.json()) as { etat?: string; data?: T; motif?: string };
      return d.etat === 'ok' && d.data !== undefined ? d.data : (d.motif ?? 'Refusé.');
    } catch { return 'Le serveur n’a pas répondu. Rien n’a été modifié.'; }
  };
  /* ══ 🔴🔴 (Arno, 17/12/2026, 2e lot) UNE CLÉ PAR CLIC : « Valider la mise à jour et envoyer » planifie le changement de digicode ET prévient (locataires,
     propriétaires, Gestion) — la clé est fabriquée au clic et renvoyée telle quelle tant que le serveur n'est pas atteint (l'écran des destinataires dit
     « Envoi en attente — il partira automatiquement ») ; le serveur ne refait JAMAIS un geste dont il a la clé (573). Dix minutes : « non abouti »,
     « Réessayer maintenant » reprend la MÊME clé (`cle`). `null` : la ligne le dit, rien d'autre. */
  const envoyerDigicodes = async (corpsGeste: Record<string, unknown>, cle?: string): Promise<IssueEnvoi | string | null> => {
    if (digiBien === null) return 'Les digicodes ne sont pas chargés.';
    if (digiEnvoi !== null && (digiEnvoi.commun !== null || digiEnvoi.codeBatiment !== null)) return 'Enregistrez (ou effacez) d’abord les digicodes en cours de saisie : rien n’est enregistré.';
    const k = cle ?? nouvelleCleGeste('digicode-envoyer');
    const body = JSON.stringify({ ...corpsGeste, immeuble: digiBien.copropriete.cle, cleIdempotence: k });
    const i = await gDigi.executer<AvecReprise & { r?: IssueEnvoi | string }>({ cle: k, libelle: `Changement de digicode (bien n° ${id}) : mails aux locataires, propriétaires ou à la Gestion` }, async (reprise) => {
      const x = await requeteAvecReprise(() => fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }), reprise);
      if (x.issue !== 'reponse') return { reprise: x.issue, essais: x.essais };
      const d = (typeof x.d === 'object' && x.d !== null ? x.d : {}) as { etat?: string; data?: IssueEnvoi; motif?: string };
      return { essais: x.essais, r: d.etat === 'ok' && d.data !== undefined ? d.data : (d.motif ?? 'Refusé.') };
    });
    if (i.reprise === 'limite') return null;
    if (i.reprise === 'arret') return MOTIF_ARRET_REPRISE;
    return i.r ?? 'Refusé.';
  };
  const gesteDigi = (action: 'digicode-corriger' | 'digicode-arbitrer', adresseCle: string, batiment: string | null, x: { digicode: boolean; code: string | null }): Promise<string | null> =>
    appelDigi({ action, adresseCle, batiment, digicode: x.digicode, code: x.code });
  const appelDigi = async (corpsGeste: Record<string, unknown>): Promise<string | null> => {
    if (digiBien === null) return 'Les digicodes ne sont pas chargés.';
    if (digiEnvoi !== null && (digiEnvoi.commun !== null || digiEnvoi.codeBatiment !== null)) return 'Enregistrez (ou effacez) d’abord les digicodes en cours de saisie : rien n’est enregistré.';
    const m = await envoyer({ ...corpsGeste, immeuble: digiBien.copropriete.cle });
    if (m === null) setDigiRelire((n) => n + 1);
    return m;
  };
  // 🔴 (Arno, 17/11/2026) les messages du digicode n'apparaissent qu'après une tentative d'enregistrement
  const [tenteDigi, setTenteDigi] = useState(false);
  const enregistrer = async (): Promise<void> => {
    setTenteDigi(true);
    const { derniereAg, assurancePno, pnoDateAnniversaire, chargesCopro, idFiscal, copropriete, ...reste } = v;
    // L'assurance PNO (Arno, 18/10/2026) : sur le bien (pas sur une annexe) ; Non (ou non renseigné) vide la date.
    const pno = annexe ? {} : { assurancePno, pnoDateAnniversaire: assurancePno === 'oui' ? pnoDateAnniversaire : '' };
    // « Paiement des charges » (Arno, 21/10/2026, migration 400) : sur le bien (pas une annexe), seulement si la fiche le montre.
    const charges = { ...(avecCharges ? { chargesCopro } : {}), ...(avecIdFiscal ? { idFiscal } : {}),
      ...(avecCopropriete ? { copropriete: copropriete === 'oui' ? true : copropriete === 'non' ? false : null } : {}) };
    const m = await envoyer({ action: 'complements-bien', id, champs: { ...(avecAg ? { ...reste, derniereAg } : reste), ...pno, ...charges, ...(avecEntretien ? versEnvoiEntretien(entretien) : {}),
      ...(digiEnvoi !== null ? { digicodesBien: digiEnvoi } : {}) } });
    setMotif(m);
    if (m === null) { setEdition(false); apres(); }
  };
  const date = c.dpeDate === null ? null : new Date(`${c.dpeDate}T12:00:00`).toLocaleDateString('fr-FR');
  const ouiNon = (x: boolean | null): string | null => (x === null ? null : x ? 'oui' : 'non');
  const lignesAcces: [string, string | null][] = [
    ['Ascenseur', ouiNon(c.ascenseur)],
    // Arno (21/10/2026, 396) : le digicode de l'IMMEUBLE — la mention dit qu'il est commun à tous les biens de l'adresse.
    ['Digicode', c.digicode === null ? null : `${c.digicode ? `oui${c.digicodeCode ? ` · code ${majusculesDigicode(c.digicodeCode)}` : ''}` : 'non'}${c.digicodeImmeuble?.mention ? ` — ${c.digicodeImmeuble.mention}${c.digicodeImmeuble.source === 'bien' ? ' (ancien code de ce bien : l’immeuble n’en a pas encore)' : ''}` : ''}`],
    ['Précision d’accès', c.precisionAcces],
  ];
  const lignesParking: [string, string | null][] = [
    ['Intérieur / extérieur', c.parkingSituation === null ? null : LIBELLE_SITUATION_PARKING[c.parkingSituation]],
    ['Type de parking', c.parkingType === null ? null : LIBELLE_TYPE_PARKING[c.parkingType]],
  ];
  const lignesPrincipal: [string, string | null][] = [
    ['Famille', famille === null ? null : LIBELLE_FAMILLE[famille]],
    ...(famille === 'local' ? [['Type de local', c.typeLocal === null ? null : LIBELLE_TYPE_LOCAL[c.typeLocal]] as [string, string | null]] : []),
    ...(parking ? [...lignesParking, ['Surface', c.surfaceM2 === null ? null : `${String(c.surfaceM2).replace('.', ',')} m²`] as [string, string | null]] : []),
  ];
  const lignesBrutes: [string, string | null][] = [
    ['Type de logement', c.typeLogement === null ? null : LIBELLE_TYPE_LOGEMENT[c.typeLogement as TypeLogement] ?? c.typeLogement],
    ['Nombre de pièces', c.nombrePieces === null ? null : String(c.nombrePieces)],
    ['Meublé', c.meuble === null ? null : c.meuble ? 'Meublé' : 'Non meublé'],
    ['Surface habitable', c.surfaceHabitableM2 === null ? null : `${String(c.surfaceHabitableM2).replace('.', ',')} m²`],
    ['Bâtiment', c.batiment], ['Escalier', c.escalier],
    // Arno (21/10/2026, 401) : l'ID fiscal avec la copropriété (syndic, charges), comme au bloc « Copropriété & ID fiscal ».
    ...(avecIdFiscal ? [['ID fiscal', c.idFiscal ?? null] as [string, string | null]] : []),
    ...(avecCopropriete ? [['Copropriété', c.copropriete === null || c.copropriete === undefined ? null : c.copropriete ? 'oui' : 'non'] as [string, string | null]] : []),
    ['Syndic', c.syndicNom],
    ...(avecCharges ? [['Charges de copropriété', c.chargesCopro ? PAYEES_PAR[c.chargesCopro] : null] as [string, string | null]] : []),
    ['Époque de construction', c.epoqueConstruction], ['Chauffage', c.chauffage],
    ['DPE', c.dpeNonSoumis === true ? 'non soumis (bien dispensé de DPE)' : c.dpeClasse === null && date === null ? null : [c.dpeClasse === null ? null : `classe ${c.dpeClasse}`, date === null ? null : `du ${date}`].filter((x) => x).join(' ')],
    ...(avecAg ? [[LIBELLE_AG, c.derniereAg ? new Date(`${c.derniereAg}T12:00:00`).toLocaleDateString('fr-FR') : null] as [string, string | null]] : []),
    ['Assurance PNO', c.assurancePno === undefined || c.assurancePno === null ? null : c.assurancePno
      ? `oui${c.pnoDateAnniversaire ? ` · date anniversaire le ${new Date(`${c.pnoDateAnniversaire}T12:00:00`).toLocaleDateString('fr-FR')}` : ''}` : 'non'],
    ...(avecEntretien ? [['Entretien à prévoir', c.entretienAPrevoir === null || c.entretienAPrevoir === undefined ? null : !c.entretienAPrevoir ? 'non'
      : (c.entretiens ?? []).length === 0 ? 'oui' : (c.entretiens ?? []).map((e) => `${libelleEntretien(e)}${e.dateAnniversaire ? ` (le ${new Date(`${e.dateAnniversaire}T12:00:00`).toLocaleDateString('fr-FR')})` : ''}`).join(' · ')] as [string, string | null]] : []),
    ['Commentaire', c.commentaire],
  ];
  // Ce qui ne concerne pas la famille n'est pas montré (un parking n'a ni pièces, ni meublé, ni DPE…).
  const horsParking = new Set(['Type de logement', 'Nombre de pièces', 'Meublé', 'Surface habitable', 'Époque de construction', 'Chauffage', 'DPE']);
  // Les mentions « à renseigner » (Arno, 18/10/2026) : logement / local seulement, jamais sur une annexe ; jamais bloquantes.
  const aRenseigner = annexe ? [] : aRenseignerDuBien(c, famille ?? familleMention);
  const mentionDe = (mot: string): string | null => (mot === 'DPE' && aRenseigner.includes('DPE à renseigner') ? 'DPE à renseigner'
    : mot === 'Entretien à prévoir' && aRenseigner.includes('Entretien à renseigner') ? 'Entretien à renseigner' : null);
  const lignes: [string, string | null][] = annexe
    ? [...(parking ? lignesParking : []), ...lignesAcces, ['Commentaire', c.commentaire]]
    : [...lignesPrincipal, ...lignesBrutes.filter(([mot]) => !(parking && horsParking.has(mot))
      && !(famille === 'local' && (mot === 'Type de logement' || mot === 'Meublé'))), ...lignesAcces];
  const champ = (k: keyof typeof initial, mot: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="loc-champ">{mot}{props.inputMode === 'decimal' || k === 'nombrePieces' ? <ChampNombre decimales={k === 'nombrePieces' ? 0 : 2} surface={/^surface/.test(String(k))} value={v[k]} onChange={(e) => { const val = e.target.value; setV((x) => ({ ...x, [k]: val })); }} {...props} /> : <input value={v[k]} onChange={(e) => { const val = e.target.value; setV((x) => ({ ...x, [k]: val })); }} {...props} />}</label>
  );
  const choix = (k: keyof typeof initial, mot: string, options: readonly (readonly [string, string])[]) => (
    <label className="loc-champ">{mot}
      <select value={v[k]} onChange={(e) => { const val = e.target.value; setV((x) => ({ ...x, [k]: val })); }}>
        <option value="">— non renseigné —</option>{options.map(([val, lib]) => <option key={val} value={val}>{lib}</option>)}
      </select></label>
  );
  return (
    <section className="loc-bloc" data-complements>
      <h3>Informations complémentaires</h3>
      {!edition ? (
        <>
          {aRenseigner.length > 0 && (
            <p className="loc-a-renseigner-ligne" data-a-renseigner-bien>{aRenseigner.map((m, i) => <span key={`${i}-${m}`} className="loc-a-renseigner">{m}</span>)}</p>
          )}
          <dl className="loc-grille" style={{ margin: 0 }}>
            {lignes.map(([mot, val]) => {
              const mention = val === null ? mentionDe(mot) : null;
              return (
                <div key={mot}><dt className="loc-muet">{mot}</dt><dd style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                  {val ?? (mention !== null ? <span className="loc-a-renseigner" data-a-renseigner={mot}>{mention}</span> : <span className="loc-muet">non renseigné</span>)}
                  {/* 🔴 (Arno, 17/11/2026) à côté du digicode affiché : un « Modifier » par code connu (commun, bâtiment), la même fenêtre datée */}
                  {mot === 'Digicode' && digiBien !== null && digiSaisie !== null && (
                    <ModifierDigicodesLus donnees={digiBien} s={digiSaisie} batiment={c.batiment ?? ''} reprise={gDigi}
                      onPlanifier={(a, appliqueLe, changements) => appelDigi({ action: 'digicode-planifier', adresseCle: a, appliqueLe, changements })}
                      onApercu={(a, appliqueLe, changements) => echangeDigi({ action: 'digicode-apercu-envoi', adresseCle: a, appliqueLe, changements })}
                      onEnvoyer={async (a, appliqueLe, changements, proprietaires, options, cle) => { const r = await envoyerDigicodes({ action: 'digicode-planifier-envoyer', adresseCle: a, appliqueLe, changements, proprietaires, ...(options ?? {}) }, cle);
                        if (typeof r !== 'string' && r !== null) { setDigiRelire((n) => n + 1); apres(); } return r; }} />)}
                  {/* 🔴🔴 (Arno, 05/12/2026) la valeur du propriétaire (rouge jusqu'au « Pris en compte ») ; hors fiche de la Location : rien */}<MarqueProprietaire libelle={mot} /></dd></div>
              );
            })}
          </dl>
          {/* 🔴 Arno (16/11/2026, 475) — l'historique des AG de la copropriété du bien, à côté du digicode (lecture seule) */}
          {avecAg && <AgCopropriete lotId={id} />}
          <div className="loc-boutons"><button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => { setV(initial); setEntretien(versSaisieEntretien(c.entretienAPrevoir, c.entretiens)); setMotif(null); setEdition(true); }}>Modifier</button></div>
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void enregistrer(); }}>
          <div className="loc-grille">
            {parking && choix('parkingSituation', 'Intérieur / extérieur', SITUATIONS_PARKING.map((t) => [t, LIBELLE_SITUATION_PARKING[t]] as const))}
            {parking && choix('parkingType', 'Type de parking', TYPES_PARKING.map((t) => [t, LIBELLE_TYPE_PARKING[t]] as const))}
            {parking && !annexe && champ('surfaceM2', 'Surface (m²)', { inputMode: 'decimal' })}
            {!annexe && famille === 'local' && choix('typeLocal', 'Type de local', TYPES_LOCAL.map((t) => [t, LIBELLE_TYPE_LOCAL[t as TypeLocal]] as const))}
            {choix('ascenseur', 'Ascenseur', [['oui', 'Oui'], ['non', 'Non']])}
            {digiBien !== null && digiSaisie !== null ? (
              /* 🔴 (« Digicodes unifiés », lot 4, accord d'Arno) CE QU'IL Y AVAIT : « Digicode » Oui / Non, « Code du digicode » et la mention ; avec la
                 478 : le composant unique (code commun et code du bâtiment, lus ou à saisir, « Corriger une erreur ») */
              <div style={{ gridColumn: '1 / -1' }} data-digicodes-unifies><span className="loc-champ">Digicode</span>
                <DigicodesBien donnees={digiBien} s={digiSaisie} enAttente={batimentsCrees.map((x) => x.libelle)} onChange={setDigiSaisie} batiment={v.batiment} desactive={false} tente={tenteDigi} reprise={gDigi}
                  onCorriger={(a, bt, x) => gesteDigi('digicode-corriger', a, bt, x)} onArbitrer={(a, bt, x) => gesteDigi('digicode-arbitrer', a, bt, x)}
                  onPlanifier={(a, appliqueLe, changements) => appelDigi({ action: 'digicode-planifier', adresseCle: a, appliqueLe, changements })}
                  onAnnulerChangement={(a, ligneId) => appelDigi({ action: 'digicode-annuler-changement', adresseCle: a, ligneId })}
                  onRetirer={(a, batiment) => appelDigi({ action: 'digicode-retirer', adresseCle: a, batiment, lotId: id })}
                  onRetirerBatiment={(a, batiment) => appelDigi({ action: 'digicode-retirer-batiment', adresseCle: a, batiment })}
                  onRetirerEnAttente={(l) => { setBatimentsCrees((x) => x.filter((y) => y.libelle !== l)); retraitsBatiment.retirer(l); }} retires={retraitsBatiment.retires}
                  onApercu={(a, appliqueLe, changements) => echangeDigi({ action: 'digicode-apercu-envoi', adresseCle: a, appliqueLe, changements })}
                  onEnvoyer={async (a, appliqueLe, changements, proprietaires, options, cle) => { const r = await envoyerDigicodes({ action: 'digicode-planifier-envoyer', adresseCle: a, appliqueLe, changements, proprietaires, ...(options ?? {}) }, cle);
                    if (typeof r !== 'string' && r !== null) setDigiRelire((n) => n + 1); return r; }} /></div>
            ) : digiCharge ? <p className="loc-muet" style={{ margin: 0, gridColumn: '1 / -1' }} data-digicodes-charge>Digicode : chargement…</p> : <>
            {choix('digicode', 'Digicode', [['oui', 'Oui'], ['non', 'Non']])}
            {/* 🔴 (Arno, 26/11/2026, 14h35) le code en MAJUSCULES pendant la frappe */}
            {v.digicode === 'oui' && <label className="loc-champ">Code du digicode<ChampCodeDigicode valeur={v.digicodeCode}
              onCode={(val) => setV((x) => ({ ...x, digicodeCode: val }))} data-sl-code-digicode /></label>}
            {c.digicodeImmeuble?.mention && <p className="loc-muet" style={{ margin: 0, gridColumn: '1 / -1' }} data-digicode-immeuble>Digicode : {c.digicodeImmeuble.mention}. Le modifier ici le modifie pour tous ces biens.</p>}
            </>}
            {champ('precisionAcces', 'Précision d’accès')}
          </div>
          {!annexe && <div className="loc-grille" style={{ marginTop: 10 }}>
            {!parking && famille !== 'local' && choix('typeLogement', 'Type de logement', TYPES_LOGEMENT.map((t) => [t, LIBELLE_TYPE_LOGEMENT[t]] as const))}
            {!parking && champ('nombrePieces', famille === 'local' ? 'Nombre de bureaux / pièces' : 'Nombre de pièces', { inputMode: 'numeric' })}
            {!parking && famille !== 'local' && choix('meuble', 'Meublé', [['oui', 'Meublé'], ['non', 'Non meublé']])}
            {!parking && champ('surfaceHabitableM2', famille === 'local' ? 'Surface (m²)' : 'Surface habitable (m²)', { inputMode: 'decimal' })}
            {/* 🔴 (« Digicodes unifiés », lot 4, accord d'Arno) CE QU'IL Y AVAIT : « Bâtiment » en texte libre ; avec la 478 : le menu de la copropriété */}
            {digiBien !== null
              ? <ChoixBatimentCopro autresAdresses={digiBien.autresAdresses} /* 🔴 (Arno, 29/11/2026, 14h48, point 1) la règle entre les adresses */ sansAdresse={digiBien.adresseCle === ''} adresse={digiBien.plusieursAdresses === true ? adresseImmeuble(digiBien.adresse.voie, digiBien.adresse.codePostal, digiBien.adresse.commune) : null} valeur={v.batiment} connus={digiBien.connus} nomenclature={digiBien.nomenclature} escalier={v.escalier} desactive={false}
                  onCree={creerBatiment} retires={retraitsBatiment.retires} avis={retraitsBatiment.avis}
                  /* 🔴 Arno (18/11/2026) — les bâtiments créés pendant la saisie comptent pour la numérotation (comme sur « Nouveau bien ») */
                  enAttente={batimentsCrees.map((x) => x.libelle)}
                  onChoix={(l, conf) => { retraitsBatiment.effacerAvis(); setV((x) => ({ ...x, batiment: l })); setBatimentConfirme(conf); }} />
              : digiCharge ? <p className="loc-muet" style={{ margin: 0 }} data-digicodes-charge>Bâtiment : chargement…</p>
              : champ('batiment', 'Bâtiment')}
            {/* 🔴 « Escalier » RETIRÉ à la demande expresse d'Arno (17/11/2026 : « Le champ « Escalier » est RETIRÉ […] ici ET partout où un bien se crée
                ou se modifie ») : la valeur reste en base et repart telle quelle ; notée, elle est proposée dans le menu du bâtiment. Sans la 478, le champ reste. */}
            {digiBien === null && !digiCharge && champ('escalier', 'Escalier')}
            {avecIdFiscal && <span data-id-fiscal>{champ('idFiscal', 'ID fiscal du bien', { inputMode: 'numeric', maxLength: 60, placeholder: 'ex. 921234567890' })}
              <small className="loc-muet">Sur l’avis de taxe foncière</small>
              {idFiscalInhabituel(v.idFiscal) && <small className="loc-muet" role="status" style={{ display: 'block', color: 'var(--color-svv-amber)', fontWeight: 600 }} data-id-fiscal-avert>{AVERTISSEMENT_ID_FISCAL}</small>}</span>}
            {choix('syndicId', 'Syndic (Gestion)', [...(c.syndicId !== null && !syndics.some((s) => s.id === c.syndicId) ? [[String(c.syndicId), c.syndicNom ?? `Syndic ${c.syndicId}`] as const] : []),
              ...syndics.map((x) => [String(x.id), x.nom] as const)])}
            {avecCopropriete && choix('copropriete', 'Copropriété', [['oui', 'Oui'], ['non', 'Non']])}
            {avecCharges && choix('chargesCopro', LIBELLE_CHARGES_COPRO_LIGNE, CHARGES_COPRO.map((x) => [x, LIBELLE_CHARGES_COPRO[x]] as const))}
            {!parking && choix('epoqueConstruction', 'Époque de construction', EPOQUES_CONSTRUCTION.map((x) => [x, x] as const))}
            {!parking && choix('chauffage', 'Chauffage', CHAUFFAGES.map((x) => [x, x] as const))}
            {!parking && choix('dpeClasse', 'Classe DPE', [...CLASSES_DPE.map((x) => [x, x] as const), [DPE_NON_SOUMIS, LIBELLE_DPE_NON_SOUMIS] as const])}
            {!parking && champ('dpeDate', 'Date du DPE', { type: 'date', disabled: v.dpeClasse === DPE_NON_SOUMIS })}
            {choix('assurancePno', 'Assurance PNO', [['oui', 'Oui'], ['non', 'Non']])}
            {v.assurancePno === 'oui' && <span data-pno-date>{champ('pnoDateAnniversaire', 'Date anniversaire (PNO)', { type: 'date' })}</span>}
            {avecAg && <label className="loc-champ" data-derniere-ag><span><Libelle texte={LIBELLE_AG} /></span>
              <input type="date" value={v.derniereAg} onChange={(e) => { const val = e.target.value; setV((x) => ({ ...x, derniereAg: val })); }} />
              <small className="loc-muet">Partagée par tous les lots de l’immeuble : la modifier ici la met à jour pour eux.</small></label>}
          </div>}
          {avecEntretien && <div style={{ marginTop: 10 }}><BlocEntretien valeur={entretien} onChange={setEntretien} /></div>}
          <div className="loc-grille" style={{ marginTop: 10 }}>
            <label className="loc-champ" style={{ gridColumn: '1 / -1' }}>Commentaire
              <textarea className="slf-texte" value={v.commentaire} onChange={(e) => { const val = e.target.value; setV((x) => ({ ...x, commentaire: val })); }} maxLength={4000} rows={4} /></label>
          </div>
          {motif !== null && <p className="cp-refus" role="alert">{motif}</p>}
          <div className="loc-boutons">
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setEdition(false)}>Annuler</button>
            <button type="submit" className="svv-btn svv-btn-primary gst-btn">Enregistrer</button>
          </div>
        </form>
      )}
    </section>
  );
}

// ══ ③ LE LOCATAIRE : ses locations (loyer de départ, taux) · portefeuille ═══════════════════════════════════════════

export function SectionLocationLocataire({ locataireId, ouvrir }: { locataireId: number; ouvrir: Ouvrir }) {
  const { lu, relire } = useFiche<FicheLocataireLocation>(`locataire=${locataireId}`);
  const resume = lu.etat === 'ok'
    ? [`${liste(lu.data.locations).length} location(s)`, lu.data.sortie === null ? null : 'sorti du portefeuille', resumePreavis(lu.data.preavis)].filter((x) => x).join(' · ')
    : '';
  return (
    <Repli titre="Location — loyers, taux et portefeuille" resume={resume}>
      <Lecture lu={lu}>{(d) => {
        const enregistrerConditions = async (occupationId: number, c: Record<string, unknown>): Promise<string | null> => {
          const m = await envoyer({ action: 'conditions-location', occupationId, conditions: c });
          if (m === null) relire();
          return m;
        };
        return (
          <>
            <section className="loc-bloc" data-loyers>
              <h3>Ses locations — loyer de départ et taux de gestion</h3>
              {liste(d.locations).length === 0 ? <p className="loc-muet">Aucune location connue.</p> : (
                <ul className="loc-liste">
                  {/* Arno (20/10/2026) : ses locations du plus récent au plus ancien, selon la date d'entrée. */}
                  {[...liste(d.locations)].sort(parEntreeLaPlusRecente).map((l) => (
                    <li key={l.occupationId} style={{ display: 'block' }}>
                      <p style={{ margin: '0 0 6px' }}>
                        {l.lotId === null ? <strong>Lot hors gestion</strong>
                          : <LienFiche sorte="lot" id={l.lotId} ouvrir={ouvrir}>{[l.adresse, l.commune].filter((x) => x).join(', ') || `Bien ${l.lotId}`}</LienFiche>}{' '}
                        <span className="loc-muet">{periodeOccupation(l.entree, l.sortie)}</span>
                      </p>
                      <div className="cp-lignes">
                        <LocationCarte location={l.location} modifiable={d.fiche.modifiable} onEnregistrer={enregistrerConditions} lecture={estAncienLocataire(l)} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {/* Arno (20/10/2026) : « Conditions d'entrée » et « Garants et contacts » ont fusionné dans l'encart du bail, en tête
                de la fiche (`ResumeBail.tsx`) — une seule fois chaque information. */}
            <BlocPreavis apres={relire} lignes={liste(d.preavis).map((x) => {
              const l = liste(d.locations).find((y) => y.occupationId === x.occupationId);
              return { cle: x.occupationId, entree: l?.entree ?? null, p: x.preavis,
                libelle: l === undefined || l.lotId === null ? <strong>Location {x.occupationId}</strong>
                  : <LienFiche sorte="lot" id={l.lotId} ouvrir={ouvrir}>{[l.adresse, l.commune].filter((z) => z).join(', ') || `Bien ${l.lotId}`}</LienFiche> };
            })} />
            <BlocSortie sujet="locataire" id={locataireId} sortie={d.sortie ?? null} apres={relire}
              explication="S’il a une location en cours, elle est close à la date du jour, après avertissement." />
          </>
        );
      }}</Lecture>
    </Repli>
  );
}

/**
 * ══ LES GESTES DES CONDITIONS D'ENTRÉE D'UN BAIL (Arno, 20/10/2026) ══════════════════════════════════════════════════════════
 * L'ancien encart « Conditions d'entrée » de la fiche locataire a FUSIONNÉ dans l'encart du bail (`ResumeBail.tsx`, décision
 * d'Arno) : sa lecture y est, une seule fois. Ses gestes restent, ici, rendus par l'encart : « Modifier » ouvre LE MÊME
 * formulaire que le bloc 3 de « Nouveau locataire » (`BlocConditionsEntree`) et AJOUTE une ligne ; « Calculer les honoraires
 * avec la surface actuelle » (faille 8) montre le résultat, écrit seulement par « Enregistrer ».
 */
export function GestesConditionsBail({ c, l, modifiable, apres }: {
  c: ConditionsEntreeLues;
  /** L'occupation qui porte le geste, son bien et sa date d'entrée. */
  l: { occupationId: number; lotId: number | null; entree: string | null } | undefined;
  modifiable: boolean; apres: () => void;
}) {
  const [saisie, setSaisie] = useState<SaisieConditions | null>(null);
  const [tente, setTente] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  /* Arno (20/10/2026, faille 8) — des honoraires enregistrés SANS surface, et la surface Carrez/Boutin du bien connue depuis :
     « Calculer les honoraires avec la surface actuelle » (barème de la date d'entrée) montre le résultat ; seul « Enregistrer »
     l'écrit. Rien n'est jamais recalculé automatiquement. */
  const [recalcul, setRecalcul] = useState<CalculHonoraires | null>(null);
  const [recalculMotif, setRecalculMotif] = useState<string | null>(null);
  const surfaceConnue = c.surfaceActuelle !== null && c.surfaceActuelle !== undefined && Number(c.surfaceActuelle) > 0;
  // Arno (21/10/2026, 402) : un montant SAISI À LA MAIN peut aussi être remplacé par le calcul — mais seulement après confirmation.
  const saisiMain = c.honoraires?.etat === 'saisi';
  const proposerRecalcul = (c.honoraires?.etat === 'surface_manquante' || saisiMain) && surfaceConnue;
  const [confirmerRemplacement, setConfirmerRemplacement] = useState(false);
  /* 🔴 Arno (30/11/2026, 14h55) — la ligne du Suivi du bail porte déjà d'AUTRES honoraires : « ancienne → nouvelle », une seule confirmation. */
  const [ecartsSuivi, setEcartsSuivi] = useState<EcartHonoraire[]>([]);
  const manque = saisie === null ? {} : manquesConditions(versEnvoiConditions(saisie));
  const manqueDe = (k: string): React.ReactNode => (tente && manque[k] !== undefined ? <p className="loc-manque" role="alert">{manque[k]}</p> : null);
  const enregistrer = async (confirmerHonorairesSuivi = false): Promise<void> => {
    if (saisie === null || l === undefined) return;
    setTente(true);
    if (Object.keys(manque).length > 0) { setMotif(`Reste à renseigner : ${Object.values(manque).map((m) => m.replace(/[.?]$/, '')).join(' · ')}.`); return; }
    setEnvoi(true);
    const m = await envoyer({ action: 'conditions-entree', occupationId: l.occupationId, conditions: versEnvoiConditions(saisie),
      ...(recalcul !== null ? { recalculerHonoraires: true, ...(saisiMain ? { remplacerSaisie: true } : {}) } : {}),
      ...(confirmerHonorairesSuivi ? { confirmerHonorairesSuivi: true } : {}) });
    setEnvoi(false);
    if (m !== null && derniersEcartsSuivi.length > 0 && !confirmerHonorairesSuivi) { setEcartsSuivi(derniersEcartsSuivi); setMotif(null); return; }
    if (m !== null) { setMotif(m); return; }
    setEcartsSuivi([]);
    setSaisie(null); setTente(false); setMotif(null); setRecalcul(null); apres();
  };
  const calculer = async (): Promise<void> => {
    if (l === undefined || l.lotId === null) return;
    setRecalculMotif(null);
    const date = l.entree !== null && /^\d{4}-\d{2}-\d{2}$/.test(l.entree) ? `&entree=${l.entree}` : '';
    const r = await fetch(`/api/admin/location?honorairesProprietaire=${l.lotId}${date}`, { cache: 'no-store' })
      .then((x) => x.json() as Promise<{ etat?: string; data?: CalculHonoraires }>).catch(() => null);
    if (r === null || r.etat !== 'ok' || r.data === undefined) { setRecalculMotif('Le calcul n’a pas pu être fait : réessayez.'); return; }
    if (r.data.etat === 'surface_manquante' || r.data.etat === 'sans_bareme') { setRecalculMotif(`${r.data.motif} : rien n’est recalculé.`); return; }
    if (r.data.etat !== 'ok') { setRecalculMotif('Le calcul n’a pas pu être fait : réessayez.'); return; }
    setRecalcul(r.data);
    setSaisie(versSaisieConditions(c.conditions, c.loyer ?? null));
  };
  return (
    <div className="loc-cond-bail" data-conditions-bail={c.bailCle}>
      {/* Arno (21/10/2026) : la feuille des pilules aussi — les boutons du formulaire « Modifier » sont centrés comme ailleurs. */}
      <style>{CSS_LOCATION_ECRANS + CSS_PILULES + CSS_CONDITIONS + CSS_SECTIONS}</style>
      {saisie === null ? (
        <>
          {modifiable && l !== undefined && (
            <div className="loc-boutons" style={{ justifyContent: 'flex-start' }}>
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setSaisie(versSaisieConditions(c.conditions, c.loyer ?? null))} data-modifier-conditions>Modifier</button>
              {proposerRecalcul && l.lotId !== null && (
                <button type="button" className="svv-btn svv-btn-outline gst-btn" data-recalculer-honoraires
                  onClick={() => { if (saisiMain) setConfirmerRemplacement(true); else void calculer(); }}>
                  Calculer les honoraires avec la surface actuelle</button>
              )}
            </div>
          )}
          {/* 🔴 Un montant saisi à la main ne se remplace JAMAIS sans confirmation (le serveur l'exige aussi). */}
          {confirmerRemplacement && (
            <div className="loc-alerte loc-alerte--orange" role="alertdialog" aria-label="Remplacer le montant saisi à la main" data-confirmer-remplacement>
              <p style={{ margin: 0 }}>Les honoraires propriétaire de ce bail ont été <strong>saisis à la main</strong>. Les remplacer par le calcul (surface actuelle,
                barème de la date d’entrée) ? Rien n’est enregistré avant « Enregistrer ».</p>
              <div className="loc-boutons" style={{ justifyContent: 'flex-start' }}>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setConfirmerRemplacement(false)} data-garder-saisie>Garder le montant saisi</button>
                <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => { setConfirmerRemplacement(false); void calculer(); }} data-remplacer-saisie>Calculer quand même</button>
              </div>
            </div>
          )}
          {recalculMotif !== null && <p className="cp-refus" role="alert">{recalculMotif}</p>}
        </>
      ) : (
        <>
          {/* Les honoraires propriétaire : ceux CALCULÉS À L'ENTRÉE, relus (jamais recalculés après coup). */}
          {recalcul !== null && (
            <p className="loc-alerte loc-alerte--orange" style={{ margin: 0 }} role="status" data-recalcul-apercu>
              Honoraires recalculés avec la surface actuelle ({recalcul.etat === 'ok' ? `${recalcul.surface.replace('.', ',')} m²` : ''}) au barème
              du {formaterDateIso(recalcul.date)} : rien n’est enregistré tant que vous n’avez pas cliqué « Enregistrer ».</p>
          )}
          <BlocConditionsEntree valeur={saisie} onChange={(v) => { setSaisie(v); setMotif(null); }} manque={manqueDe}
            honoraires={{ calcul: recalcul ?? c.honoraires ?? null, lienBien: null }} dateEntree={l?.entree ?? null} />
          {motif !== null && <p className="cp-refus" role="alert">{motif}</p>}
          {/* 🔴 Arno (30/11/2026) — rien n'est écrit tant que « Remplacer et enregistrer » n'est pas cliqué ; « Revenir » laisse tout tel quel. */}
          {ecartsSuivi.length > 0 && (
            <div className="loc-alerte loc-alerte--orange" role="alertdialog" aria-label="Remplacer les honoraires de la ligne du Suivi" data-confirmer-ecarts-suivi>
              <p style={{ margin: 0 }}>La ligne du <strong>Suivi du mois</strong> de ce bail porte déjà d’autres honoraires. Ceux du formulaire les remplaceront :</p>
              <ul style={{ margin: 0 }}>{ecartsSuivi.map((e) => <li key={e.champ} data-ecart-suivi={e.colonne}>{e.champ} : {eurosHonoraire(e.avant)} → <strong>{eurosHonoraire(e.apres)}</strong></li>)}</ul>
              <div className="loc-boutons" style={{ justifyContent: 'flex-start' }}>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setEcartsSuivi([])} data-revenir-ecarts-suivi>Revenir</button>
                <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={envoi} onClick={() => { void enregistrer(true); }} data-confirmer-ecarts-suivi-bouton>Remplacer et enregistrer</button>
              </div>
            </div>
          )}
          <div className="loc-boutons" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={envoi} onClick={() => { void enregistrer(); }} data-enregistrer-conditions>
              {envoi ? 'Enregistrement…' : 'Enregistrer'}</button>
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => { setSaisie(null); setTente(false); setMotif(null); setRecalcul(null); }}>Annuler</button>
          </div>
        </>
      )}
    </div>
  );
}

/** Le calcul des honoraires propriétaire, tel que les conditions d'entrée le portent. */
type CalculHonoraires = NonNullable<ConditionsEntreeLues['honoraires']>;

const CSS_SECTIONS = `
.loc-cond-bail{display:flex;flex-direction:column;gap:8px;padding:12px 0;border-top:1px solid var(--color-svv-line)}
.loc-cond-bail:first-of-type{border-top:0;padding-top:0}
.loc-cond-bail .slf-lien{display:inline-flex;align-items:center;min-height:44px}
.loc-cond-detail{color:var(--color-svv-muted)}
.loc-a-renseigner-ligne{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}
.loc-a-renseigner{display:inline-block;border-radius:999px;padding:2px 10px;background:var(--color-svv-amber-soft);color:var(--color-svv-amber);font-weight:700;font-size:.85rem}
.slf{margin-top:14px;border:1px solid var(--color-svv-line);border-radius:12px;background:var(--color-svv-surface)}
.slf > summary{cursor:pointer;list-style:none;padding:12px 14px;min-height:44px;box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:4px;color:var(--color-svv-ink)}
.slf > summary::-webkit-details-marker{display:none}
.slf > summary::before{content:"▸";margin-right:8px;color:var(--color-svv-muted)}
.slf[open] > summary::before{content:"▾"}
.slf-titre{font-weight:700;font-size:.92rem}
.slf-resume{font-size:.85rem;color:var(--color-svv-muted)}
.slf-corps{padding:0 14px 14px;gap:12px}
.slf-lien{border:0;background:none;padding:0;font:inherit;font-weight:600;color:var(--color-svv-ink);text-decoration:underline;cursor:pointer;text-align:left}
.slf-texte{border:1px solid var(--color-svv-line);border-radius:9px;padding:10px;font:inherit;color:var(--color-svv-ink);background:var(--color-svv-surface)}
`;
