'use client';

import { useEffect, useRef, useState } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import { jumelleDe, nomCategorie, ORDRE_CATEGORIES, pastilleDeCategorie, PREMIER_SANS_CHANGEMENT_CATEGORIE, trierModeles, type ChampFusion, type ReserveModele } from '../../../../lib/suivis/modelesMail';
import type { CleSuiviReglable } from '../../../../lib/suivis/reglagesSuivis';
import { badgesDuModele, type EtatEnvoiAuto } from '../../../../lib/suivis/modeAutomatisation';
import { signalerModelesModifies } from './bibliothequeClient';
import { API_LECTURE_LOCATION } from './Entretiens';
import { ListeChoix } from './ListeChoix';
import { EVENEMENT_NOUVEAU_MODELE, type DemandeNouveauModele } from './ChainesRelances';
import { ModaleIssue } from './ModaleIssue';

/**
 * ══ 🔴🔴 PARAMÈTRES LOCATION › SUIVIS — « MODÈLES DE MAIL DU SUIVI » (Arno, 03/12/2026 ; choix 1a et 2a) ═══════════════════════════════════════════════
 * UNIQUEMENT les modèles du suivi ; pour chacun, une ligne repliée (nom, catégorie, badges « Premier mail », « Relance », « Envoi auto » ou « Envoi manuel ») et quatre actions :
 * Lire (objet et corps, rempli sur un vrai cas de la recette), Modifier (objet et corps à liseré, les champs de fusion insérables d'un clic ; Annuler /
 * Enregistrer ; la confirmation visuelle), Dupliquer (une copie modifiable, même catégorie), Supprimer (confirmation ; un modèle utilisé par un réglage exige un
 * remplaçant, dans la même fenêtre ; suppression LOGIQUE). En bas : « + Ajouter un modèle ». Un modèle d'origine modifié : l'avertissement, « Revenir au
 * texte d'origine ». ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
const API_SUIVIS = '/api/admin/location/suivis';
interface Modele {
  cle: string; nom: string; reserve: ReserveModele; libelleReserve: string; origine: 'systeme' | 'perso'; pour: 'locataire' | 'proprietaire'; modifie: boolean;
  /** 🔴🔴 (04/12/2026) la catégorie d'origine (« Revenir au texte d'origine » la rétablit) ; absente (ancien serveur) : l'actuelle */ reserveOrigine?: ReserveModele;
  badges: string[]; gabarit: { objet: string; corps: string }; apercu: { objet: string; texte: string } | null;
  versions: { le: string; action: string; par: string; ancienNom: string | null; ancienObjet: string | null; ancienCorps: string | null; ancienneReserve?: ReserveModele | null; nouvelleReserve?: ReserveModele | null }[];
}
interface Donnees { disponible: boolean; modeles: Modele[]; champs: ChampFusion[]; cas: string; menu: string[] }
interface Edition { cle: string | null; nom: string; reserve: ReserveModele | ''; pour: 'locataire' | 'proprietaire' | ''; objet: string; corps: string; origine: 'systeme' | 'perso' }
const MOT_ACTION: Record<string, string> = { creation: 'créé', modification: 'modifié', suppression: 'supprimé', retour_origine: 'revenu au texte d’origine', duplication: 'créé par duplication' };

const reservesDu = (_c: CleSuiviReglable): ReserveModele[] => [...ORDRE_CATEGORIES];
/** 🔴 (Arno, 03/12/2026) les destinataires possibles d'un modèle du suivi : les Entretiens écrivent aux deux ; l'Assurance locataire au locataire ; PNO, taxe foncière au propriétaire. */
const destinatairesDu = (c: CleSuiviReglable): ('locataire' | 'proprietaire')[] => (c === 'entretiens' ? ['locataire', 'proprietaire'] : c === 'assurance_locataire' ? ['locataire'] : ['proprietaire']);
const MOT_POUR: Record<'locataire' | 'proprietaire', string> = { locataire: 'Locataire', proprietaire: 'Propriétaire' };
/** La pastille d'une catégorie : son nom, la couleur du bandeau de l'écran du suivi (la source commune). */
function Pastille({ reserve, suivi }: { reserve: ReserveModele; suivi: CleSuiviReglable }) {
  const p = pastilleDeCategorie(reserve, suivi);
  return <span className="pls-pastille" style={{ background: p.fond, borderColor: p.bord }} data-pastille-categorie={reserve}>{p.nom}</span>;
}

/**
 * 🔴🔴 (Arno, 04/12/2026) les cartouches « Envoi auto » / « Envoi manuel » À JOUR INSTANTANÉMENT : la page passe l'état AFFICHÉ (les interrupteurs, le modèle du
 * premier mail, la chaîne en cours de saisie) et l'état ENREGISTRÉ ; les badges sont recalculés à chaque geste par la même fonction que le serveur
 * (`badgesDuModele` de `modeAutomatisation`) ; un badge qui ne vaut que pour la saisie : « (non enregistré) ». Sans eux : les badges lus du serveur.
 */
export interface EnvoiDesModeles { courant: EtatEnvoiAuto; enregistre: EtatEnvoiAuto }
export function badgesAffiches(c: CleSuiviReglable, cle: string, serveur: readonly string[], envoi: EnvoiDesModeles | undefined): { badge: string; nonEnregistre: boolean }[] {
  if (envoi === undefined) return serveur.map((badge) => ({ badge, nonEnregistre: false }));
  const avant = badgesDuModele(c, cle, envoi.enregistre);
  return badgesDuModele(c, cle, envoi.courant).map((badge) => ({ badge, nonEnregistre: !avant.includes(badge) }));
}

/**
 * 🔴🔴 (Arno, 04/12/2026) LA CHAÎNE = LA BIBLIOTHÈQUE — UN SEUL ORDRE : les modèles de relance montrés dans l'ordre de la chaîne (`ordre` : leurs clés réelles),
 * et leurs ◀ ▶ déplacent le mail dans la chaîne (le même geste que la carte « Relances automatiques », brouillon jusqu'à « Enregistrer »).
 */
export interface ChaineDesModeles { ordre: readonly string[]; peut: (cle: string, sens: -1 | 1) => boolean; deplacer: (cle: string, sens: -1 | 1) => void;
  /**
   * 🔴🔴 (Arno, 04/12/2026) L'APERÇU D'UN CHANGEMENT DE CATÉGORIE, avant « Enregistrer » : la carte « Relances automatiques » montre la chaîne avec le modèle
   * entré ou sorti (non enregistré), les badges suivent ; `phrase` le dit dans la fenêtre de modification. `poser(null)` : plus d'aperçu.
   */
  apercu?: { poser: (x: { cle: string; reserve: ReserveModele } | null) => void; phrase: string | null } }

/** Le tri de la carte, les relances dans l'ordre de la chaîne (à l'intérieur de leur destinataire et de leur catégorie ; le premier mail en tête). PUR. */
export function ordonnerSelonChaine<T extends { cle: string; pour: 'locataire' | 'proprietaire'; reserve: ReserveModele }>(l: readonly T[], ordre: readonly string[] | undefined): T[] {
  const tries = trierModeles(l);
  if (ordre === undefined || ordre.length === 0) return tries;
  const groupe = (m: T): string => `${m.pour}|${m.reserve}`;
  const rang = (m: T, i: number): number => { const k = ordre.indexOf(m.cle); return k < 0 ? -1_000_000 + i : k; };
  return tries.map((m, i) => ({ m, i })).sort((a, b) => (groupe(a.m) === groupe(b.m) ? rang(a.m, a.i) - rang(b.m, b.i) : a.i - b.i)).map((x) => x.m);
}

export function CarteModelesSuivi({ cle, onModifie, envoi: envoiAuto, chaine }: { cle: CleSuiviReglable; onModifie: () => void; envoi?: EnvoiDesModeles; chaine?: ChaineDesModeles }) {
  const [d, setD] = useState<Donnees | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [ouvert, setOuvert] = useState<{ cle: string; mode: 'lire' | 'modifier' } | null>(null);
  const [edition, setEdition] = useState<Edition | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const [succes, setSucces] = useState<{ titre: string; lignes: [string, string][] } | null>(null);
  const [suppression, setSuppression] = useState<{ m: Modele; remplacement: string; motif: string | null } | null>(null);
  const [retour, setRetour] = useState<Modele | null>(null);
  // 🔴🔴 (Arno, 04/12/2026) « + Nouveau modèle de relance » de la chaîne (ou « créer » une version propriétaire) : la création ici, catégorie et destinataire posés
  useEffect(() => {
    // 🔴 (Arno, 06/12/2026) le minuteur du défilement est annulé quand le composant se démonte, et l'élément est vérifié au moment d'y défiler
    let minuteur: ReturnType<typeof setTimeout> | null = null;
    const ouvrirCreation = (ev: Event): void => {
      const x = (ev as CustomEvent<DemandeNouveauModele>).detail;
      const possibles = destinatairesDu(cle);
      setOuvert(null); setMotif(null);
      setEdition({ cle: null, nom: '', reserve: x.reserve, pour: possibles.includes(x.pour) ? x.pour : possibles.length === 1 ? possibles[0] : '', objet: '', corps: '', origine: 'perso' });
      if (minuteur !== null) clearTimeout(minuteur);
      minuteur = setTimeout(() => {
        minuteur = null;
        const el = document.querySelector('[data-modele-edition="nouveau"]');
        if (el !== null && el.isConnected && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
      }, 50);
    };
    window.addEventListener(EVENEMENT_NOUVEAU_MODELE, ouvrirCreation);
    return () => {
      window.removeEventListener(EVENEMENT_NOUVEAU_MODELE, ouvrirCreation);
      if (minuteur !== null) clearTimeout(minuteur);
    };
  }, [cle]);
  // 🔴🔴 (04/12/2026) l'aperçu de la chaîne suit la catégorie choisie dans la fenêtre de modification (un modèle existant, catégorie changée), jusqu'à
  //    « Enregistrer » ou « Annuler »
  const poserApercu = chaine?.apercu?.poser;
  const apercuCle = edition !== null && edition.cle !== null && edition.reserve !== '' && d?.modeles.find((m) => m.cle === edition.cle)?.reserve !== edition.reserve ? edition.cle : null;
  const apercuReserve = apercuCle !== null ? edition!.reserve as ReserveModele : null;
  useEffect(() => {
    if (poserApercu === undefined) return;
    poserApercu(apercuCle !== null && apercuReserve !== null ? { cle: apercuCle, reserve: apercuReserve } : null);
  }, [apercuCle, apercuReserve]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => poserApercu?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let vivant = true;
    fetch(`${API_LECTURE_LOCATION}?modelesSuivi=${cle}&v=${version}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: Donnees; message?: string }>)
      .then((x) => { if (!vivant) return; if (x.etat === 'ok' && x.data) setD(x.data); else setErreur(x.message ?? 'Lecture impossible.'); })
      .catch(() => { if (vivant) setErreur('Lecture impossible : le serveur n’a pas répondu.'); });
    return () => { vivant = false; };
  }, [cle, version]);
  if (d === null) return <p className="plo-muet" role="status">{erreur ?? 'Lecture…'}</p>;
  const relire = (): void => { setVersion((v) => v + 1); signalerModelesModifies(); onModifie(); };
  const poster = async (corps: Record<string, unknown>): Promise<{ etat?: string; motif?: string; message?: string; cle?: string; usages?: unknown; note?: string }> => {
    const r = await fetch(API_SUIVIS, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' }, body: JSON.stringify({ suivi: cle, ...corps }) });
    const x = await r.json().catch(() => ({})) as { etat?: string; motif?: string; message?: string; cle?: string; note?: string };
    if (r.status === 403 && x.etat === undefined) return { etat: 'refus', motif: 'Accès refusé : droit « Location » nécessaire.' };
    return x;
  };
  const enregistrer = async (): Promise<void> => {
    if (edition === null) return;
    if (edition.cle === null && edition.pour === '') { setMotif('Choisissez le destinataire du modèle : Locataire ou Propriétaire.'); return; }
    setEnvoi(true); setMotif(null);
    try {
      const x = await poster({ action: 'modele-enregistrer', ...(edition.cle !== null ? { cle: edition.cle } : {}), nom: edition.nom, reserve: edition.reserve, pour: edition.pour, objet: edition.objet, corps: edition.corps });
      if (x.etat !== 'ok') { setMotif(x.motif ?? x.message ?? 'Enregistrement refusé.'); return; }
      const avantM = edition.cle !== null ? d.modeles.find((m) => m.cle === edition.cle) : undefined;
      const changee = avantM !== undefined && edition.reserve !== '' && avantM.reserve !== edition.reserve;
      setSucces({ titre: edition.cle === null ? 'Modèle ajouté' : 'Modèle enregistré', lignes: [['Modèle', edition.nom], ['Destinataire', edition.pour === '' ? '—' : MOT_POUR[edition.pour]],
        ['Catégorie', edition.reserve === '' ? '—' : changee ? `${nomCategorie(avantM.reserve, cle)} → ${nomCategorie(edition.reserve as ReserveModele, cle)}` : nomCategorie(edition.reserve, cle)],
        ...(changee && chaine?.apercu?.phrase != null ? [['Chaîne de relances', `${chaine.apercu.phrase.replace(/^Aperçu \(non enregistré\) : /, '')} Enregistré, au journal des réglages.`] as [string, string]] : []),
        ['Suivi', 'disponible dans les menus « Modèle de mail utilisé » et « Modèle de relance » de ce suivi, et dans la fenêtre d’écriture des lignes'], ['Traçabilité', 'l’ancienne version est conservée']] });
      setEdition(null); setOuvert(null); relire();
    } catch { setMotif('Enregistrement impossible : le serveur n’a pas répondu. Rien n’a été modifié.'); } finally { setEnvoi(false); }
  };
  const dupliquer = async (m: Modele): Promise<void> => {
    setEnvoi(true); setMotif(null);
    try {
      const x = await poster({ action: 'modele-dupliquer', cle: m.cle });
      if (x.etat !== 'ok') { setMotif(x.motif ?? x.message ?? 'Duplication refusée.'); return; }
      setSucces({ titre: 'Copie créée', lignes: [['Copie de', m.nom], ['Destinataire', MOT_POUR[m.pour]], ['Catégorie', nomCategorie(m.reserve, cle)], ['Suite', 'la copie est rangée avec les modèles de sa catégorie : « Modifier » pour la personnaliser']] });
      relire();
    } catch { setMotif('Duplication impossible : le serveur n’a pas répondu.'); } finally { setEnvoi(false); }
  };
  const supprimer = async (): Promise<void> => {
    if (suppression === null) return;
    setEnvoi(true);
    try {
      const x = await poster({ action: 'modele-supprimer', cle: suppression.m.cle, ...(suppression.remplacement !== '' ? { remplacement: suppression.remplacement } : {}) });
      if (x.etat !== 'ok') { setSuppression({ ...suppression, motif: x.motif ?? x.message ?? 'Suppression refusée.' }); return; }
      setSucces({ titre: 'Modèle supprimé', lignes: [['Modèle', suppression.m.nom], ['Historique', 'les mails déjà envoyés et le journal le nomment toujours (suppression logique)'],
        ...(suppression.remplacement !== '' ? [['Réglages', `remplacé par « ${libelleMenu(suppression.remplacement)} »`] as [string, string]] : [])] });
      setSuppression(null); setOuvert(null); relire();
    } catch { setSuppression({ ...suppression, motif: 'Suppression impossible : le serveur n’a pas répondu. Rien n’a été supprimé.' }); } finally { setEnvoi(false); }
  };
  const revenir = async (): Promise<void> => {
    if (retour === null) return;
    setEnvoi(true);
    try {
      const x = await poster({ action: 'modele-origine', cle: retour.cle });
      if (x.etat !== 'ok') { setMotif(x.motif ?? x.message ?? 'Refusé.'); setRetour(null); return; }
      const cat = retour.reserveOrigine !== undefined && retour.reserveOrigine !== retour.reserve;
      setSucces({ titre: 'Texte d’origine rétabli', lignes: [['Modèle', retour.nom],
        ...(x.note !== undefined ? [['Catégorie', x.note] as [string, string]] : cat ? [['Catégorie', `${nomCategorie(retour.reserve, cle)} → ${nomCategorie(retour.reserveOrigine!, cle)} (catégorie d’origine) ; la chaîne de relances suit`] as [string, string]] : []),
        ['Traçabilité', 'la version remplacée est conservée']] });
      setRetour(null); setEdition(null); setOuvert(null); relire();
    } catch { setMotif('Impossible : le serveur n’a pas répondu.'); } finally { setEnvoi(false); }
  };
  const libelleMenu = (base: string): string => d.modeles.find((m) => m.cle === base || m.cle === `p_${base}`)?.nom ?? base;
  const editer = (m: Modele | null): void => {
    setMotif(null);
    // 🔴 (Arno, 03/12/2026) le destinataire est OBLIGATOIRE : à choisir (Entretiens) ; un suivi qui n'écrit qu'à l'un : déjà posé
    if (m === null) { const possibles = destinatairesDu(cle); setOuvert(null); setEdition({ cle: null, nom: '', reserve: '', pour: possibles.length === 1 ? possibles[0] : '', objet: '', corps: '', origine: 'perso' }); return; }
    setOuvert({ cle: m.cle, mode: 'modifier' });
    setEdition({ cle: m.cle, nom: m.nom, reserve: m.reserve, pour: m.pour, objet: m.gabarit.objet, corps: m.gabarit.corps, origine: m.origine });
  };
  const estPremier = (m: Modele): boolean => m.badges.includes('Premier mail') || badgesAffiches(cle, m.cle, m.badges, envoiAuto).some((b) => b.badge === 'Premier mail');
  const modeleEdite = edition !== null && edition.cle !== null ? d.modeles.find((x) => x.cle === edition.cle) : undefined;
  const formulaire = edition !== null && <FormulaireModele cle={cle} edition={edition} champs={d.champs} envoi={envoi} motif={motif} onChange={setEdition}
    premier={modeleEdite !== undefined && estPremier(modeleEdite)} apercu={apercuCle !== null ? chaine?.apercu?.phrase ?? null : null}
    onAnnuler={() => { setEdition(null); setOuvert(null); setMotif(null); }} onEnregistrer={() => { void enregistrer(); }}
    onRevenir={edition.cle !== null ? (() => { const m = d.modeles.find((x) => x.cle === edition.cle); if (m !== undefined) setRetour(m); }) : undefined}
    peutRevenir={d.modeles.some((x) => x.cle === edition.cle && (x.modifie || (x.reserveOrigine !== undefined && x.reserveOrigine !== x.reserve) || (x.origine === 'perso' && x.versions.some((v) => v.action === 'modification'))))} />;
  return (
    <div className="pls-modeles" data-modeles-suivi={cle}>
      {!d.disponible && <p className="plo-alerte" role="status" data-modeles-sans-542>Mise à jour de la base à appliquer (migration 542) : les modèles d’origine s’appliquent ; ils ne se modifient pas encore.</p>}
      <p className="plo-note">Les modèles de ce suivi seulement. L’aperçu est rempli sur un cas réel : <strong>{d.cas}</strong>.</p>
      {/* 🔴🔴 (Arno, 03/12/2026) la légende, sur une ligne : la trame du destinataire, puis les pastilles de catégorie du suivi */}
      <p className="pls-legende" data-legende-modeles>
        {destinatairesDu(cle).map((p) => <span key={p} className={`pls-legende-trame pls-legende-trame--${p}`} data-legende-destinataire={p}>trame {p === 'locataire' ? 'verte' : 'rouge'} = {MOT_POUR[p]}</span>)}
        {[...new Set(d.modeles.map((m) => m.reserve))].sort((a, b) => ORDRE_CATEGORIES.indexOf(a) - ORDRE_CATEGORIES.indexOf(b)).map((r) => <Pastille key={r} reserve={r} suivi={cle} />)}
      </p>
      <ul className="pls-liste-modeles">
        {ordonnerSelonChaine(d.modeles, chaine?.ordre).map((m) => {
          const lire = ouvert?.cle === m.cle && ouvert.mode === 'lire';
          const modifier = ouvert?.cle === m.cle && ouvert.mode === 'modifier';
          return (
            <li key={m.cle} className={`pls-modele pls-modele--${m.pour}`} data-modele={m.cle} data-destinataire={m.pour}>
              {/* 🔴🔴 (Arno, 03/12/2026) la PREMIÈRE ligne : à gauche l'étiquette, la pastille et le nom (le nom se tronque, « … », texte complet au survol) ;
                  à DROITE, regroupés, les badges d'envoi — jamais repliés */}
              <div className="pls-modele-tete" data-modele-tete>
                <span className="pls-modele-gauche">
                  <span className={`pls-etiquette pls-etiquette--${m.pour}`} data-etiquette-destinataire>{MOT_POUR[m.pour]}</span>
                  <Pastille reserve={m.reserve} suivi={cle} />
                  <strong className="pls-modele-nom" title={m.nom}>{m.nom}</strong>
                  {(m.origine === 'perso' || m.modifie) && <span className="pls-modele-cat">{m.origine === 'perso' ? 'ajouté' : ''}{m.modifie ? 'modifié' : ''}</span>}
                </span>
                <span className="pls-badges" data-badges-envoi>{badgesAffiches(cle, m.cle, m.badges, envoiAuto).map(({ badge: b, nonEnregistre }) => (
                  <span key={b} className={`pls-badge${b === 'Envoi manuel' ? ' pls-badge--doux' : b === 'Envoi auto' ? ' pls-badge--auto' : ''}`} data-badge={b}
                    {...(nonEnregistre ? { 'data-non-enregistre': '', title: 'Selon la saisie en cours : pas encore enregistré' } : {})}>{b}{nonEnregistre ? ' (non enregistré)' : ''}</span>))}</span>
              </div>
              <div className="pls-modele-actions">
                <button type="button" className="svv-btn svv-btn-outline gst-btn" aria-expanded={lire} onClick={() => { setEdition(null); setOuvert(lire ? null : { cle: m.cle, mode: 'lire' }); }} data-modele-action="lire">Lire</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" aria-expanded={modifier} disabled={!d.disponible} onClick={() => (modifier ? (setEdition(null), setOuvert(null)) : editer(m))} data-modele-action="modifier">Modifier</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={!d.disponible || envoi} onClick={() => { void dupliquer(m); }} data-modele-action="dupliquer">Dupliquer</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={!d.disponible} onClick={() => setSuppression({ m, remplacement: '', motif: null })} data-modele-action="supprimer">Supprimer</button>
                {/* 🔴🔴 (04/12/2026) un modèle de relance : sa place dans la chaîne (UN seul ordre), dans sa catégorie */}
                {chaine !== undefined && chaine.ordre.includes(m.cle) && <span className="pls-ordre-chaine" data-ordre-chaine={m.cle}>
                  <button type="button" className="chn-mini" disabled={!chaine.peut(m.cle, -1)} onClick={() => chaine.deplacer(m.cle, -1)} aria-label="Plus tôt dans la chaîne" title="Plus tôt dans la chaîne" data-modele-ordre="avant">◀</button>
                  <button type="button" className="chn-mini" disabled={!chaine.peut(m.cle, 1)} onClick={() => chaine.deplacer(m.cle, 1)} aria-label="Plus tard dans la chaîne" title="Plus tard dans la chaîne" data-modele-ordre="apres">▶</button>
                </span>}
              </div>
              {lire && <div className="pls-lecture" data-modele-lecture={m.cle}>
                {m.apercu === null ? <p className="plo-muet">Aucun aperçu.</p> : <>
                  <p className="pls-objet"><span className="plo-muet">Objet : </span>{m.apercu.objet}</p>
                  <div className="pls-corps">{m.apercu.texte}</div></>}
                {m.versions.length > 0 && <details className="pls-versions"><summary>Versions précédentes ({m.versions.length})</summary>
                  <ol className="rpe-liste">{m.versions.map((v, i) => <li key={i}><strong>{v.le}</strong> — {MOT_ACTION[v.action] ?? v.action} par {v.par}
                    {v.ancienneReserve != null && v.nouvelleReserve != null && v.ancienneReserve !== v.nouvelleReserve && <span className="pls-objet" data-version-categorie><span className="plo-muet">Catégorie : </span>{nomCategorie(v.ancienneReserve, cle)} → {nomCategorie(v.nouvelleReserve, cle)}</span>}
                    {v.ancienObjet !== null && <><span className="pls-objet"><span className="plo-muet">Ancien objet : </span>{v.ancienObjet}</span><span className="pls-corps">{v.ancienCorps}</span></>}</li>)}</ol></details>}
              </div>}
              {modifier && formulaire}
            </li>);
        })}
      </ul>
      {edition !== null && edition.cle === null && formulaire}
      {edition === null && <div className="plo-boutons pls-boutons"><button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={!d.disponible} onClick={() => editer(null)} data-modele-ajouter>+ Ajouter un modèle</button></div>}
      {motif !== null && edition === null && <p className="plo-erreur" role="alert">{motif}</p>}
      {succes !== null && <ModaleIssue sorte="succes" titre={succes.titre} lignes={succes.lignes} onFermer={() => setSucces(null)}
        actions={[{ libelle: 'Fermer', onClick: () => setSucces(null), principal: true, repere: 'fermer-modele' }]} />}
      {retour !== null && <ModaleIssue sorte="attention" titre={`Revenir au texte d’origine de « ${retour.nom} » ?`} onFermer={() => setRetour(null)}
        notes={[retour.origine === 'systeme' ? 'Le modèle retrouve le texte du code, avec ses variantes automatiques. Le texte modifié reste dans les versions.' : 'Le modèle retrouve le texte de sa création. Le texte actuel reste dans les versions.',
          // 🔴🔴 (04/12/2026) et sa catégorie d'origine (sauf le premier mail, qui garde la sienne)
          ...(retour.reserveOrigine !== undefined && retour.reserveOrigine !== retour.reserve ? [estPremier(retour)
            ? `Sa catégorie reste « ${nomCategorie(retour.reserve, cle)} » : c’est le premier mail du suivi.`
            : `Il retrouve aussi sa catégorie d’origine, « ${nomCategorie(retour.reserveOrigine, cle)} » (au lieu de « ${nomCategorie(retour.reserve, cle)} ») : il ${['rappel', 'urgence'].includes(retour.reserveOrigine) ? 'entre dans' : 'sort de'} la chaîne de relances.`] : [])]}
        actions={[{ libelle: 'Annuler', onClick: () => setRetour(null), repere: 'annuler-retour-modele' }, { libelle: envoi ? 'Enregistrement…' : 'Revenir au texte d’origine', onClick: () => { void revenir(); }, principal: true, repere: 'confirmer-retour-modele' }]} />}
      {suppression !== null && (() => {
        // 🔴🔴 (Arno, 04/12/2026) seul le premier mail exige un remplaçant ; une relance sort de la chaîne (l'avant-dernier reprend la répétition)
        const utilise = suppression.m.badges.includes('Premier mail');
        const relance = suppression.m.badges.includes('Relance');
        const profil = (b: string) => d.modeles.find((m) => m.cle === b || m.cle === `p_${b}`);
        const options = d.menu.filter((b) => b !== suppression.m.cle && `p_${b}` !== suppression.m.cle).map((b) => { const p = profil(b);
          return { id: b, libelle: libelleMenu(b), ...(p !== undefined ? { destinataire: p.pour, pastille: pastilleDeCategorie(p.reserve, cle), mention: ` — ${MOT_POUR[p.pour]}` } : {}) }; });
        return (
          <ModaleIssue sorte="attention" titre={`Supprimer le modèle « ${suppression.m.nom} » ?`} onFermer={() => setSuppression(null)}
            notes={['Il disparaîtra des listes et des menus. Il reste conservé : l’historique des mails déjà envoyés et le journal des passages le nommeront toujours.',
              ...(utilise ? ['Il est utilisé par le premier mail : choisissez le modèle qui le remplacera.'] : []),
              ...(relance && !utilise ? ['Il sera retiré de la chaîne de relances ; s’il en était le dernier mail, le précédent devient le dernier et reprend ses réglages de répétition.'] : [])]}
            actions={[{ libelle: 'Annuler', onClick: () => setSuppression(null), repere: 'annuler-suppression-modele' },
              ...((!utilise || suppression.remplacement !== '') ? [{ libelle: envoi ? 'Suppression…' : 'Supprimer', onClick: () => { void supprimer(); }, principal: true, repere: 'confirmer-suppression-modele' }] : [])]}>
            {utilise && <div className="pls-champ" data-remplacement-modele>Modèle de remplacement
              <ListeChoix options={options} valeur={suppression.remplacement} onChange={(v) => setSuppression({ ...suppression, remplacement: v, motif: null })} vide="— choisir le remplaçant —"
                classe="pls-saisie" libelle="Modèle de remplacement" donnees={{ 'data-remplacement-choix': '' }} /></div>}
            {suppression.motif !== null && <p className="plo-erreur" role="alert" data-motif-suppression>{suppression.motif}</p>}
          </ModaleIssue>);
      })()}
    </div>
  );
}

function FormulaireModele({ cle, edition, champs, envoi, motif, onChange, onAnnuler, onEnregistrer, onRevenir, peutRevenir, premier = false, apercu = null }: {
  cle: CleSuiviReglable; edition: Edition; champs: ChampFusion[]; envoi: boolean; motif: string | null; onChange: (e: Edition) => void; onAnnuler: () => void; onEnregistrer: () => void;
  onRevenir?: () => void; peutRevenir: boolean;
  /** 🔴🔴 (04/12/2026) le modèle est le premier mail : catégorie grisée, avec la raison */ premier?: boolean;
  /** la phrase de l'aperçu de la chaîne (catégorie changée, non enregistrée) */ apercu?: string | null }) {
  const objetRef = useRef<HTMLInputElement | null>(null);
  const corpsRef = useRef<HTMLTextAreaElement | null>(null);
  const dernier = useRef<'objet' | 'corps'>('corps');
  const inserer = (champ: string): void => {
    const el = dernier.current === 'objet' ? objetRef.current : corpsRef.current;
    const k = dernier.current;
    const v = edition[k];
    const debut = el?.selectionStart ?? v.length; const fin = el?.selectionEnd ?? v.length;
    const jeton = `{${champ}}`;
    onChange({ ...edition, [k]: v.slice(0, debut) + jeton + v.slice(fin) });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(debut + jeton.length, debut + jeton.length); });
  };
  const perso = edition.origine === 'perso';
  return (
    <div className="pls-edition" data-modele-edition={edition.cle ?? 'nouveau'}>
      {!perso && <p className="plo-alerte" role="note" data-avertissement-variantes>Ce texte s’adapte aujourd’hui tout seul (date à venir ou dépassée, jours de retard, rang de la relance, singulier ou pluriel).
        Si vous changez son objet ou son corps, il deviendra un texte fixe : ces variantes sont remplacées par les champs de fusion ci-dessous. Changer seulement sa catégorie les garde. « Revenir au texte d’origine » rétablit son texte et sa catégorie à tout moment.</p>}
      <div className="pls-champs">
        {perso && <label className="pls-champ">Nom du modèle
          <input className="pls-saisie" value={edition.nom} maxLength={160} onChange={(e) => onChange({ ...edition, nom: e.target.value })} data-modele-champ="nom" /></label>}
        {/* 🔴🔴 (Arno, 04/12/2026) la catégorie se change aussi pour un modèle d'ORIGINE ; celle du premier mail est grisée, avec la raison */}
        <div className="pls-champ">Catégorie (où il est proposé dans la fenêtre d’écriture ; « Avant » et « Après date anniversaire » : dans la chaîne de relances)
          <ListeChoix options={reservesDu(cle).map((r) => ({ id: r, libelle: nomCategorie(r, cle), pastille: pastilleDeCategorie(r, cle) }))} valeur={edition.reserve} onChange={(v) => onChange({ ...edition, reserve: v as ReserveModele })}
            vide={edition.cle === null ? '— choisir —' : null} classe="pls-saisie" libelle="Catégorie du modèle" desactive={premier} donnees={{ 'data-modele-champ': 'reserve' }} />
          {premier && <span className="pls-grise" role="note" data-categorie-verrouillee>{PREMIER_SANS_CHANGEMENT_CATEGORIE}</span>}
          {!premier && edition.cle !== null && jumelleDe(cle, edition.cle) !== undefined && <span className="plo-muet" role="note" data-categorie-jumelle>
            Sa version {edition.cle.startsWith('p_') ? 'locataire' : 'propriétaire'} change de catégorie avec lui : les deux versions sont un même mail de la chaîne de relances.</span>}
          {apercu !== null && !premier && <span className="plo-alerte pls-apercu-categorie" role="status" data-apercu-categorie>{apercu}</span>}</div>
        {/* 🔴🔴 (Arno, 03/12/2026) le destinataire, OBLIGATOIRE à la création (une copie reprend celui de l'original) */}
        {perso && edition.cle === null && <div className="pls-champ">Destinataire *
          <ListeChoix options={destinatairesDu(cle).map((p) => ({ id: p, libelle: MOT_POUR[p], destinataire: p }))} valeur={edition.pour}
            onChange={(v) => onChange({ ...edition, pour: v === 'proprietaire' ? 'proprietaire' : v === 'locataire' ? 'locataire' : '' })} vide={destinatairesDu(cle).length > 1 ? '— choisir —' : null}
            classe="pls-saisie" libelle="Destinataire du modèle" donnees={{ 'data-modele-champ': 'pour' }} /></div>}
      </div>
      <label className="pls-champ">Objet
        <input ref={objetRef} className="pls-saisie" value={edition.objet} maxLength={400} onFocus={() => { dernier.current = 'objet'; }}
          onChange={(e) => onChange({ ...edition, objet: e.target.value })} data-modele-champ="objet" /></label>
      <label className="pls-champ">Corps du mail (la formule d’appel et la signature sont ajoutées à l’envoi)
        <textarea ref={corpsRef} className="pls-saisie" rows={12} value={edition.corps} onFocus={() => { dernier.current = 'corps'; }}
          onChange={(e) => onChange({ ...edition, corps: e.target.value })} data-modele-champ="corps" /></label>
      <div className="pls-fusion" data-champs-fusion>
        <span className="plo-muet">Champs de fusion (cliquez pour insérer à l’endroit du curseur) :</span>
        {champs.map((c) => <button key={c.cle} type="button" className="pls-jeton" title={c.libelle} onMouseDown={(e) => e.preventDefault()} onClick={() => inserer(c.cle)} data-champ-fusion={c.cle}>{`{${c.cle}}`}<span className="pls-jeton-aide"> {c.libelle}</span></button>)}
      </div>
      {motif !== null && <p className="plo-erreur" role="alert" data-motif-modele>{motif}</p>}
      <div className="plo-boutons pls-boutons">
        <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={onAnnuler} disabled={envoi} data-modele-annuler>Annuler</button>
        {onRevenir !== undefined && peutRevenir && <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={onRevenir} disabled={envoi} data-modele-revenir>Revenir au texte d’origine</button>}
        <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={onEnregistrer} disabled={envoi} data-modele-enregistrer>{envoi ? 'Enregistrement…' : 'Enregistrer'}</button>
      </div>
    </div>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme. */
export const CSS_MODELES = `
.pls-modeles{display:flex;flex-direction:column;gap:10px}
.pls-liste-modeles{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.pls-modele{border:1px solid var(--color-svv-line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px}
/* 🔴🔴 (Arno, 03/12/2026) la TRAME du destinataire : fond très léger (transparent), bord gauche de 4 px ; les jetons partagés (rouge : propriétaire, vert : locataire) */
.pls-modele--locataire{background:color-mix(in srgb, var(--color-svv-green) 7%, transparent);border-left:4px solid var(--color-svv-green)}
.pls-modele--proprietaire{background:color-mix(in srgb, var(--color-svv-red) 6%, transparent);border-left:4px solid var(--color-svv-red)}
.pls-etiquette{font-size:.78rem;font-weight:800;text-transform:uppercase;letter-spacing:.02em}
.pls-etiquette--locataire{color:var(--color-svv-green-ink)}
.pls-etiquette--proprietaire{color:var(--color-svv-red)}
/* la PASTILLE de catégorie : pleine, opaque, son nom écrit dessus ; sa couleur vient de la source commune des bandeaux (style en ligne) */
.pls-pastille{display:inline-flex;align-items:center;padding:2px 9px;border:1px solid transparent;border-radius:999px;color:var(--color-svv-ink);font-size:.75rem;font-weight:700;white-space:nowrap}
.pls-legende{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:0;font-size:.82rem}
.pls-legende-trame{padding:2px 8px;border-radius:6px}
.pls-legende-trame--locataire{background:color-mix(in srgb, var(--color-svv-green) 7%, transparent);border-left:4px solid var(--color-svv-green)}
.pls-legende-trame--proprietaire{background:color-mix(in srgb, var(--color-svv-red) 6%, transparent);border-left:4px solid var(--color-svv-red)}
.pls-modele-tete{display:flex;flex-wrap:nowrap;align-items:center;justify-content:space-between;gap:8px;min-width:0}
.pls-modele-gauche{display:flex;align-items:center;gap:6px;min-width:0;flex:1 1 auto;overflow:hidden}
.pls-modele-gauche > *:not(.pls-modele-nom){flex:0 0 auto}
.pls-modele-nom{min-width:0;flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pls-modele-cat{color:var(--color-svv-muted);font-size:.85rem}
.pls-badges{display:flex;flex-wrap:nowrap;gap:4px;flex:0 0 auto;margin-left:auto;justify-content:flex-end}
.pls-badge{display:inline-block;padding:2px 8px;border-radius:999px;background:var(--color-svv-ink);color:var(--color-svv-surface);font-size:.75rem;font-weight:700}
.pls-badge--doux{background:var(--color-svv-line);color:var(--color-svv-ink)}
.pls-ordre-chaine{display:inline-flex;gap:4px;align-items:center;margin-left:auto}
.pls-badge--auto{background:var(--color-svv-green-ink);color:var(--color-svv-surface)}
.pls-modele-actions{display:flex;flex-wrap:wrap;gap:6px}
.pls-modele-actions .gst-btn{min-height:44px;width:auto !important;flex:0 0 auto;padding:0 14px}
.pls-edition .pls-boutons .gst-btn,.pls-modeles > .pls-boutons .gst-btn{width:auto !important}
.pls-lecture{border-top:1px solid var(--color-svv-line);padding-top:8px;display:flex;flex-direction:column;gap:6px}
.pls-objet{margin:0;font-weight:600;overflow-wrap:anywhere;display:block}
.pls-corps{white-space:pre-wrap;overflow-wrap:anywhere;font-size:.92rem;line-height:1.45;display:block}
.pls-versions summary{cursor:pointer;min-height:44px;display:flex;align-items:center}
.pls-edition{display:flex;flex-direction:column;gap:10px;border-top:1px solid var(--color-svv-line);padding-top:10px}
.pls-fusion{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.pls-jeton{min-height:36px;padding:4px 10px;border:1px dashed var(--color-svv-line-strong);border-radius:8px;background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-size:.85rem;cursor:pointer}
.pls-jeton:hover,.pls-jeton:focus-visible{border-color:var(--color-svv-red);outline:none}
.pls-jeton-aide{color:var(--color-svv-muted)}
`;
