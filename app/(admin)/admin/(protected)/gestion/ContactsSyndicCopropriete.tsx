'use client';

import { accordContact } from '../../../../lib/gestion/accordContact';
import { useState } from 'react';
import { contactRepond } from '../../../../lib/gestion/rechercheContactSyndic';
import type { GestionnaireSyndic } from '../../../../lib/gestion/copropriete';
import { type DoublonEmail } from '../../../../lib/gestion/doublonEmailSyndic';
import { contactVersSaisie, contactVide, coordonneeVide, formaterTelephone, type ContactForm, type ContactSaisi, type EditionContact } from '../../../../lib/gestion/syndics';
import { ContactEnModification, CSS_FICHE_SYNDIC, EpureeContexte } from './FicheSyndic';
import { FenetreDoublonEmail } from './DoublonEmailSyndic';
import { FenetreCarte } from './CartesPersonnes';
import { CSS_MODIFICATION } from '../_composants/FenetreConfirmerModification';
import { differenceSelection, ordreApresCreation, phraseSelection, selectionChangee, trierContacts, type DifferenceSelection } from '../../../../lib/gestion/selectionContactsSyndic';

/**
 * ══ 🔴🔴 LES CONTACTS DU SYNDIC DE CETTE COPROPRIÉTÉ (Arno, 20/11/2026) ════════════════════════════════════════════════════════════════════════════════
 * « Un syndic peut être énorme et avoir beaucoup de personnel, mais en général il n'y a que 2, 3 ou 4 de ses contacts affectés à une copropriété. »
 * Monté par la fiche Copropriété (le MÊME composant pour la fiche et la modale) :
 *   · les contacts rattachés (nom, fonction, téléphone, e-mail), chacun avec un rond « − » qui le DÉTACHE de la copropriété après confirmation —
 *     jamais supprimé de l'annuaire du syndic ;
 *   · « + Créer/Rattacher un contact syndic » (Arno, 29/11/2026, point 3 ; c était « + Rattacher un contact du syndic ») : la recherche dans l'annuaire COMPLET du syndic (nom, prénom, fonction, téléphone, e-mail), un ou
 *     plusieurs contacts cochés, rattachés à CETTE copropriété.
 * Gestes immédiats, journalisés ; aucun mail ; usage interne (ces coordonnées ne sont jamais montrées à un client).
 */
const API = '/api/admin/gestion/coproprietes/fiche';

export { nomGestionnaire } from './ContactEnLignes';

export type Trouve = GestionnaireSyndic & { rattache: boolean };

// (Arno, 29/11/2026, 17h16) le contact en lignes vit dans son module (la fenêtre du syndic s'en sert aussi, sans cycle d'import) ; ré-exporté ici, inchangé
export { ContactEnLignes, CoordonneesEnLignes, CSS_CONTACT_EN_LIGNES, LIBELLE_EMAIL, LIBELLE_TELEPHONE, Surligne, type ContactAffichable } from './ContactEnLignes';
import { ContactEnLignes, CSS_CONTACT_EN_LIGNES, nomGestionnaire } from './ContactEnLignes';
type Nouveau = { civilite: '' | 'M.' | 'Mme'; prenom: string; nom: string; titre: string; telephone: string; email: string };

/** 🔴 (Arno, 20/11/2026, point 2) le formulaire de création, pré-rempli avec ce qui a été cherché (un e-mail, un numéro, sinon le nom). PUR. */
export function nouveauDepuisRecherche(q: string): Nouveau {
  const t = q.trim();
  const vide: Nouveau = { civilite: '', prenom: '', nom: '', titre: '', telephone: '', email: '' };
  if (t.includes('@')) return { ...vide, email: t };
  if (t.replace(/\D/g, '').length >= 6 && !/[a-zA-ZÀ-ÿ]/.test(t)) return { ...vide, telephone: t };
  return { ...vide, nom: t };
}
export type Lu = { etat: 'ok'; syndic: { id: number; nom: string }; contacts: Trouve[]; total: number } | { etat: 'sans_syndic' };
/** La réponse d'un geste (rattacher, détacher, créer) : la liste des contacts affectés, ou le doublon d'e-mail, ou le refus. */
export type ReponseCsc = { etat?: string; motif?: string; gestionnaires?: GestionnaireSyndic[]; syndic?: string; doublons?: DoublonEmail[];
  /** (18h20) l'identifiant du contact créé (formulaire unique : créé sans rattachement, coché à l'écran) */ cree?: number };
/**
 * 🔴🔴 (Arno, 29/11/2026, 16h16, point 1) L'ACCÈS AUX DONNÉES du bloc — par défaut la fiche copropriété (sa route, immédiate) ; « Nouveau bien » / « Modifier
 * le bien » dont la copropriété n'a pas encore ce syndic en fournit un autre (les choix GARDÉS, appliqués à la copropriété à l'enregistrement du bien).
 * Le bloc, lui, ne change pas : même affichage, mêmes gestes.
 */
export interface AccesContactsSyndic { chercher: (q: string, tous?: boolean) => Promise<Lu>; poster: (corps: Record<string, unknown>) => Promise<ReponseCsc> }

/**
 * 🔴 (Arno, 29/11/2026, 10h53, point 4) le bouton « Créer un nouveau contact dans l'annuaire syndic » passe au ROUGE (rebond, puis pulsation douce) quand
 * la recherche saisie ne donne AUCUN résultat ; il s'éteint dès qu'un résultat réapparaît ou que le champ est vidé. PUR.
 */
export function creerEnAlerte(q: string, lu: Lu | null): boolean {
  return q.trim() !== '' && lu !== null && lu.etat === 'ok' && lu.total === 0;
}
/**
 * Le formulaire de création au clic : vide ; s'il était rouge, le texte recherché repris dans « Nom ». 🔴 (point 5) C'est le contact NOUVEAU de la fenêtre
 * syndic (`contactVide`), avec une ligne de téléphone et une ligne d'e-mail déjà ouvertes (« + téléphone » / « + e-mail » en ajoutent d'autres).
 */
export function nouveauAuClic(q: string, alerte: boolean): EditionContact {
  // le texte cherché (rouge seulement) : dans « Nom » ; un e-mail ou un numéro tapé dans la recherche garde sa place d'avant (sa ligne)
  const d = alerte ? nouveauDepuisRecherche(q) : nouveauDepuisRecherche('');
  const c: ContactForm = { ...contactVide(), nom: d.nom,
    coordonnees: [{ ...coordonneeVide('telephone'), valeur: formaterTelephone(d.telephone) }, { ...coordonneeVide('email'), valeur: d.email }] };
  return { cle: c.cle, brouillon: c, nouveau: true, depart: { ...c, coordonnees: c.coordonnees.map((k) => ({ ...k })) } };
}

/**
 * 🔴 (Arno, 29/11/2026, 11h50, point 3) « Sera rattaché à : 43 Avenue Marceau » était FAUX : le contact est rattaché à la COPROPRIÉTÉ (toutes ses
 * adresses — `gestion_syndic_contact_copropriete.copropriete_id`). La phrase suit le nom saisi dans Identité, à chaque frappe. PUR.
 */
export function phraseRattachement(nomCopropriete: string, civilite: string | null = null): string {
  const n = nomCopropriete.trim();
  const ee = accordContact(civilite).e; // 🔴 (20h59, point 2) « Sera rattachée … et ajoutée » pour Mme
  // 🔴 (Arno, 29/11/2026, 18h41, point 2) la phrase dit les DEUX gestes : le rattachement à la copropriété et l'ajout à l'annuaire du syndic
  return n !== '' ? `Sera rattaché${ee} à la copropriété ${n} et ajouté${ee} à l’annuaire du syndic` : `Sera rattaché${ee} à cette copropriété et ajouté${ee} à l’annuaire du syndic`;
}

export function ContactsSyndicCopropriete({ immeuble, copropriete = '', syndicNom, gestionnaires, onChange, acces, adresses = [] }: {
  immeuble: string; /** le « Nom de la copropriété » saisi dans Identité (vide : « cette copropriété ») */ copropriete?: string;
  syndicNom: string; gestionnaires: readonly GestionnaireSyndic[]; onChange: (g: GestionnaireSyndic[]) => void;
  /** 🔴 (16h16, point 1) un autre accès aux données (absent : la route de la fiche copropriété) */
  acces?: AccesContactsSyndic;
  /** 🔴 (16h49, point 2) TOUTES les adresses de la copropriété (la fenêtre de confirmation de la sélection les nomme) */
  adresses?: readonly string[];
}) {
  /* ══ 🔴🔴 (Arno, 29/11/2026, 18h20) UN SEUL FORMULAIRE « Annuaire / créer / rattacher contact syndic » — « fusionner les deux boutons "+ Créer/Rattacher
     un contact syndic" et "Annuaire / contacts du syndic" […] on garde l'organisation de l'annuaire, à laquelle on ajoute le bouton "Créer un nouveau
     contact" en première position des boutons, puis "Valider la sélection", puis "Annuler" ; les deux boutons étaient concurrents pour rien ».
     Ouvert : la recherche (filtre la liste, surlignage), la liste COMPLÈTE des contacts actifs du syndic (cases cochées = affectés), puis, pleine largeur :
     « Créer un nouveau contact dans l'annuaire syndic » (rouge si la recherche ne trouve rien, texte repris dans « Nom » ; contrôle de doublon d'e-mail) ;
     « Valider la sélection » (fenêtre « toutes les adresses » si elle change ; Confirmer → rattacher / « − », journalisés) ; « Annuler » (aucun effet).
     Un contact créé ici rejoint l'annuaire du syndic (sans rattachement), COCHÉ ; il est affecté à « Valider la sélection ».
     CE QU'IL Y AVAIT : deux boutons, deux formulaires — la recherche (cases + « Rattacher à cette copropriété », la création créait ET rattachait) et
     l'annuaire (cases, « Annuler » / « Valider la sélection »). Retrait des deux anciens boutons : accord d'Arno, tout ce qu'ils faisaient est ici. ══ */
  const [annuaire, setAnnuaire] = useState<{ liste: Trouve[]; affectes: number[]; coches: number[] } | null>(null);
  const [q, setQ] = useState('');
  const [aDetacher, setADetacher] = useState<GestionnaireSyndic | null>(null);
  const [motif, setMotif] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  // 🔴🔴 (Arno, 29/11/2026, point 5) le brouillon du contact NOUVEAU, dans LE composant d'édition de la fenêtre syndic
  const [nouveau, setNouveau] = useState<EditionContact | null>(null);
  // 🔴 (12h04, point 1) la fenêtre « déjà utilisée » : les doublons rendus par le serveur, et la saisie à reprendre (« Créer quand même »)
  const [doublon, setDoublon] = useState<{ syndic: string; doublons: DoublonEmail[]; contact: ContactSaisi } | null>(null);
  const [aConfirmerSel, setAConfirmerSel] = useState<DifferenceSelection | null>(null);
  const ouvert = annuaire !== null;

  /** la liste complète des contacts actifs du syndic (`tous`), relue à l'ouverture et après une création */
  const lireAnnuaire = async (): Promise<Lu | null> => {
    try {
      return acces !== undefined ? await acces.chercher('', true)
        : await (await fetch(`${API}?contactsSyndic=${encodeURIComponent(immeuble)}&q=&tous=1`, { cache: 'no-store' })).json() as Lu;
    } catch { setMotif('L’annuaire du syndic n’a pas pu être lu : le serveur n’a pas répondu.'); return null; }
  };
  const fermer = (): void => { setAnnuaire(null); setQ(''); setNouveau(null); setDoublon(null); };
  const ouvrirFormulaire = async (): Promise<void> => {
    if (ouvert) { fermer(); return; }
    setMotif(null);
    const d = await lireAnnuaire();
    if (d === null) return;
    if (d.etat !== 'ok') { setMotif('Cette copropriété n’a pas encore de syndic enregistré.'); return; }
    const affectes = d.contacts.filter((c) => c.rattache).map((c) => c.id);
    // 🔴 (Arno, 29/11/2026, 18h41, point 1) l'ordre, calculé ICI (à l'ouverture) : les rattachés puis les autres, par nom puis prénom
    setAnnuaire({ liste: trierContacts(d.contacts, affectes), affectes, coches: [...affectes] });
  };

  const poster = async (corps: Record<string, unknown>): Promise<ReponseCsc | null> => {
    setEnvoi(true); setMotif(null);
    try {
      const d: ReponseCsc = acces !== undefined ? await acces.poster(corps)
        : await (await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...corps, immeuble }) })).json().catch(() => ({})) as ReponseCsc;
      if (d.etat === 'ok' && Array.isArray(d.gestionnaires)) { onChange(d.gestionnaires); return d; }
      // 🔴 (Arno, 29/11/2026, 12h04, point 1) un e-mail déjà porté par un contact de ce syndic : rien n'est écrit, la fenêtre s'ouvre (le motif reste dit)
      if (d.etat === 'doublon_email' && Array.isArray(d.doublons) && d.doublons.length > 0 && corps.action === 'creer-contact-syndic') {
        setDoublon({ syndic: d.syndic ?? syndicNom, doublons: d.doublons, contact: corps.contact as ContactSaisi });
        return null;
      }
      setMotif(d.motif ?? 'Le geste n’a pas pu être enregistré.');
      return null;
    } catch {
      setMotif('Le geste n’a pas pu être enregistré : le serveur n’a pas répondu.');
      return null;
    } finally { setEnvoi(false); }
  };
  const detacher = async (): Promise<void> => {
    if (aDetacher === null || envoi) return;
    const id = aDetacher.id;
    if (await poster({ action: 'detacher-contact-syndic', contactId: id }) !== null) {
      setADetacher(null);
      // le formulaire ouvert suit : ce contact n'est plus affecté
      setAnnuaire((a) => (a === null ? a : { ...a, affectes: a.affectes.filter((x) => x !== id), coches: a.coches.filter((x) => x !== id) }));
    }
  };
  /** 🔴 (18h20) le contact créé rejoint l'annuaire (relu) et la liste, COCHÉ ; le formulaire de création se ferme, la recherche se vide */
  const apresCreation = async (cree: number | undefined): Promise<void> => {
    setNouveau(null); setDoublon(null); setQ('');
    const d = await lireAnnuaire();
    setAnnuaire((a) => {
      if (a === null) return a;
      const liste = d !== null && d.etat === 'ok' ? ordreApresCreation(a.liste, d.contacts, a.affectes) : a.liste; // (18h41, point 1) l'ordre ne saute pas
      return { ...a, liste, coches: cree === undefined || a.coches.includes(cree) ? a.coches : [...a.coches, cree] };
    });
  };
  // 🔴 (point 5) la saisie de la fenêtre syndic (`contactVersSaisie`) : le serveur la lit et l'écrit par les fonctions de la fenêtre syndic — SANS rattacher (18h20)
  const creer = async (contact: ContactSaisi): Promise<void> => {
    if (envoi) return;
    const d = await poster({ action: 'creer-contact-syndic', contact, rattacher: false });
    if (d !== null) await apresCreation(d.cree);
  };
  /** (12h04, point 1) « Utiliser ce contact existant » : rien n'est créé ; il est COCHÉ dans la liste (affecté à « Valider la sélection », 18h20). */
  const utiliserExistant = (d: DoublonEmail): void => {
    const id = d.existant.id;
    if (id === null) return;
    setDoublon(null); setNouveau(null); setQ('');
    setAnnuaire((a) => (a === null || a.coches.includes(id) ? a : { ...a, coches: [...a.coches, id] }));
  };
  /** (12h04, point 1) « Créer quand même ce nouveau contact » : la même saisie, ses e-mails en doublon confirmés (le serveur les exige et le journalise). */
  const creerQuandMeme = async (): Promise<void> => {
    if (envoi || doublon === null) return;
    const contact = { ...doublon.contact, doublonsEmailAcceptes: [...(doublon.contact.doublonsEmailAcceptes ?? []), ...doublon.doublons.map((x) => x.email)] };
    setDoublon(null);
    await creer(contact);
  };
  const validerSelection = (): void => {
    if (annuaire === null) return;
    const d = differenceSelection(annuaire.affectes, annuaire.coches);
    if (!selectionChangee(d)) { fermer(); return; }
    setAConfirmerSel(d);
  };
  const confirmerSelection = async (): Promise<void> => {
    const d = aConfirmerSel;
    if (d === null || envoi) return;
    setAConfirmerSel(null);
    if (d.ajouts.length > 0 && await poster({ action: 'rattacher-contacts-syndic', contactIds: d.ajouts }) === null) return;
    for (const id of d.retraits) if (await poster({ action: 'detacher-contact-syndic', contactId: id }) === null) return;
    fermer();
  };
  const nomDe = (id: number): string => { const c = annuaire?.liste.find((x) => x.id === id); return c === undefined ? `n° ${id}` : nomGestionnaire(c) || c.titre || `n° ${id}`; };
  // la recherche filtre la liste (les règles de la recherche du serveur : `contactRepond`) ; rien trouvé → « Créer » passe au rouge
  const visibles = annuaire === null ? [] : annuaire.liste.filter((c) => contactRepond(c, q));
  const alerte = annuaire !== null && q.trim() !== '' && visibles.length === 0;
  const basculer = (id: number): void => setAnnuaire((a) => (a === null ? a : { ...a, coches: a.coches.includes(id) ? a.coches.filter((x) => x !== id) : [...a.coches, id] }));

  return (
    <div data-fcp-gestionnaires>
      <style>{CSS_CONTACT_EN_LIGNES + CSS_CSC}</style>
      {/* 🔴 (Arno, 29/11/2026, 17h16, point 4) « Annuaire des contacts de cette copropriété » devient « Contact(s) syndic rattaché(s) à cette copropriété », partout (ce composant est le seul à le porter) */}
      {/* 🔴 (Arno, 29/11/2026, 17h52) une ligne d'espace sous ce titre, avant le premier contact comme avant la mention rouge « Aucun contact… » */}
      <p className="fcp-sous-titre csc-titre" data-csc-titre>Contact(s) syndic rattaché(s) à cette copropriété</p>
      {/* 🔴 (Arno, 29/11/2026, 11h50, point 2) aucun contact du syndic : la mention en ROUGE, une ligne d'espace, et le bouton du formulaire rouge qui pulse
          (la même animation que « Créer un nouveau contact ») ; dès qu'un contact est rattaché, mention retirée et bouton normal. */}
      {gestionnaires.length === 0 ? <p className="csc-aucun" data-csc-aucun>Aucun contact du syndic affecté à cette copropriété.</p> : (
        <ul className="fcp-liste csc-grille">{trierContacts(gestionnaires).map((g) => ( /* (18h41, point 1) par nom puis prénom */
          <li key={g.id} className="csc-ligne" data-csc-rattache={g.id}>
            <ContactEnLignes g={g} droite={
              <button type="button" className="csc-moins" onClick={() => { setMotif(null); setADetacher(g); }} disabled={envoi}
                aria-label={`Détacher ${nomGestionnaire(g)} de cette copropriété`} title="Détacher de cette copropriété" data-csc-detacher={g.id}>−</button>} />
          </li>))}</ul>)}

      {aDetacher !== null && (
        <div className="csc-confirmation" role="alertdialog" aria-label="Détacher ce contact" data-csc-confirmer-detacher={aDetacher.id}>
          {/* 🔴 (Arno, 29/11/2026, 20h59, point 2) « Elle reste » (Mme), « Il reste » (M.), « Ce contact reste » (sans civilité) */}
          <p className="fcp-sans-marge">Détacher <strong>{nomGestionnaire(aDetacher)}</strong> de cette copropriété ? {accordContact(aDetacher.civilite).sujet} reste dans l’annuaire de {syndicNom}.</p>
          <div className="csc-boutons">
            <button type="button" className="svv-btn svv-btn-outline gst-btn fcp-mini" onClick={() => setADetacher(null)} disabled={envoi} data-csc-annuler>Annuler</button>
            <button type="button" className="svv-btn svv-btn-primary gst-btn fcp-mini" onClick={() => { void detacher(); }} disabled={envoi} data-csc-confirmer>
              {envoi ? 'Détachement…' : 'Détacher'}</button>
          </div>
        </div>)}

      <button type="button" className={`svv-btn svv-btn-outline gst-btn fcp-mini fcp-bouton-plein trame-syndic csc-ouvrir${gestionnaires.length === 0 ? ' csc-ouvrir--alerte' : ''}`}
        onClick={() => { void ouvrirFormulaire(); }} aria-expanded={ouvert} disabled={envoi} data-csc-ouvrir
        {...(gestionnaires.length === 0 ? { 'data-csc-ouvrir-alerte': '' } : {})}>Annuaire / créer / rattacher contact syndic</button>
      {annuaire !== null && (
        <div className="fcp-ajout trame-syndic" data-csc-formulaire>
          <label className="fcp-champ"><span>Rechercher dans l’annuaire de {syndicNom}</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="nom, prénom, fonction, téléphone, e-mail" data-csc-q autoFocus /></label>
          <p className="loc-muet fcp-sans-marge" data-csc-total>{annuaire.liste.length === 0 ? `Aucun contact actif dans l’annuaire de ${syndicNom}.`
            : visibles.length === 0 ? `Aucun contact de ${syndicNom} ne correspond.`
            : q.trim() !== '' ? `${visibles.length} contact${visibles.length > 1 ? 's' : ''} sur ${annuaire.liste.length} dans l’annuaire de ${syndicNom} : cochés, ceux affectés à cette copropriété.`
            : `${annuaire.liste.length} contact${annuaire.liste.length > 1 ? 's' : ''} actif${annuaire.liste.length > 1 ? 's' : ''} dans l’annuaire de ${syndicNom} : cochés, ceux affectés à cette copropriété.`}</p>
          {visibles.length > 0 && (
            <ul className="fcp-liste csc-resultats" data-csc-liste>{visibles.map((c) => (
              <li key={c.id}>
                <label className="csc-choix" data-csc-contact-choix={c.id}>
                  <input type="checkbox" checked={annuaire.coches.includes(c.id)} disabled={envoi} onChange={() => basculer(c.id)} />
                  <ContactEnLignes g={c} surligne={q} />
                </label>
              </li>))}</ul>)}
          <div className="csc-boutons-pile">
            {/* 🔴 (Arno, 29/11/2026, point 4) bouton pleine largeur, blanc ; rouge (rebond puis pulsation) quand la recherche ne trouve rien ; rouge, il
                reprend le texte cherché dans « Nom ». (18h20) en PREMIÈRE position des boutons du formulaire */}
            {nouveau === null ? (
              <button type="button" className={`svv-btn svv-btn-outline gst-btn csc-creer${alerte ? ' csc-creer--alerte' : ''}`}
                onClick={() => { setMotif(null); setNouveau(nouveauAuClic(q, alerte)); }} disabled={envoi} data-csc-creer {...(alerte ? { 'data-csc-creer-alerte': '' } : {})}>
                Créer un nouveau contact dans l’annuaire syndic</button>
            ) : (
              /* 🔴🔴 (Arno, 29/11/2026, point 5) LE composant d'édition de contact de la fenêtre syndic, version épurée (ni « Copier » ni « Écrire ») */
              <div className="csc-nouveau fsy-epuree" data-csc-nouveau>
                <style>{CSS_FICHE_SYNDIC}</style>
                <p className="fcp-sous-titre fcp-sans-marge">Nouveau contact de {syndicNom} — créé dans son annuaire, coché ici ; affecté à « Valider la sélection »</p>
                <EpureeContexte.Provider value>
                  <ContactEnModification e={nouveau} origine={nouveau.depart ?? null} adresses={[]} rattacheTexte={phraseRattachement(copropriete, nouveau.brouillon.civilite)}
                    onChange={(b) => setNouveau({ ...nouveau, brouillon: b })} onAnnuler={() => setNouveau(null)}
                    onValider={(p) => { void creer(contactVersSaisie(p ? { ...nouveau.brouillon, ...p } : nouveau.brouillon)); }} />
                </EpureeContexte.Provider>
                {envoi && <p className="loc-muet fcp-sans-marge" role="status">Création…</p>}
                {doublon !== null && <FenetreDoublonEmail syndic={doublon.syndic} doublons={doublon.doublons} envoi={envoi}
                  onUtiliser={(d) => utiliserExistant(d)} onCreer={() => { void creerQuandMeme(); }} onAnnuler={() => setDoublon(null)} />}
              </div>
            )}
            {/* 🔴 (décision d'Arno, 29/11/2026) « Valider la sélection » garde sa couleur, GRISÉ tant que la sélection n'a pas changé (pas de concurrence avec
                « Créer » rouge) ; un espace le sépare de « Créer » */}
            <button type="button" className="svv-btn svv-btn-primary gst-btn fcp-mini csc-valider" onClick={validerSelection}
              disabled={envoi || nouveau !== null || !selectionChangee(differenceSelection(annuaire.affectes, annuaire.coches))} data-csc-valider>Valider la sélection</button>
            <button type="button" className="svv-btn svv-btn-outline gst-btn fcp-mini" onClick={fermer} disabled={envoi} data-csc-fermer>Annuler</button>
          </div>
        </div>)}
      {aConfirmerSel !== null && (
        <FenetreCarte titre="Modifier les contacts affectés ?" texte={phraseSelection(copropriete, adresses)} onFermer={() => setAConfirmerSel(null)}
          contenu={<ul className="mdf-liste" data-csc-selection-changements><style>{CSS_MODIFICATION}</style>
            {aConfirmerSel.ajouts.length > 0 && <li className="mdf-ligne" data-csc-ajoutes><span className="mdf-champ">Ajoutés : </span><span className="mdf-nouvelle">{aConfirmerSel.ajouts.map(nomDe).join(', ')}</span></li>}
            {aConfirmerSel.retraits.length > 0 && <li className="mdf-ligne" data-csc-retires><span className="mdf-champ">Retirés : </span><del className="mdf-ancienne">{aConfirmerSel.retraits.map(nomDe).join(', ')}</del></li>}
          </ul>}
          boutons={[{ mot: 'Annuler', onClic: () => setAConfirmerSel(null) }, { mot: 'Confirmer', principal: true, onClic: () => { void confirmerSelection(); } }]} />)}
      {motif !== null && <p className="fcp-alerte" role="alert" data-csc-motif>{motif}</p>}
    </div>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons --color-svv-* seulement ; cibles de 44 px. */
const CSS_CSC = `
.csc-ligne{display:block}
/* (Arno, 29/11/2026, 16h49, point 2) la place de la case retiree « deja rattache » ; (18h20) les trois boutons du formulaire unique, l un sous l autre, pleine largeur */
.csc-case-vide{flex:0 0 auto;width:22px;height:22px}
.csc-boutons-pile{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.csc-boutons-pile > .gst-btn{width:100%;margin:0;min-height:44px}
/* (decision d Arno, 29/11/2026) un espace entre « Creer un nouveau contact » (ou son formulaire) et « Valider la selection » */
.csc-boutons-pile > .csc-valider{margin-top:.75em}
/* (Arno, 29/11/2026, 16h16, point 3) une ligne d espace vide entre le dernier contact et le bouton du formulaire (partout ou ce bloc apparait) */
[data-fcp-gestionnaires] > ul.csc-grille ~ [data-csc-ouvrir]{margin-top:1.5em}
/* (Arno, 29/11/2026, point 2) un contact en lignes : la 1re (nom, fonction, et le « - » aligne a droite), puis une ligne par telephone, puis par e-mail
   — ses regles vivent dans CSS_CONTACT_EN_LIGNES (partagee avec « Habitants et gardiens ») */
.csc-moins{flex:0 0 auto;width:44px;height:44px;border-radius:999px;border:1px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-red);font:inherit;font-size:1.3rem;font-weight:800;cursor:pointer}
.csc-moins:focus-visible{outline:2px solid var(--color-svv-line-strong-hover);outline-offset:2px}
.csc-confirmation{margin:8px 0;padding:10px 12px;border:1px solid var(--color-svv-line-strong);border-radius:12px;background:var(--color-svv-field);display:flex;flex-direction:column;gap:8px}
.csc-boutons{display:flex;flex-wrap:wrap;gap:8px}
.csc-resultats li{list-style:none}
.csc-choix{display:flex;align-items:flex-start;gap:10px;min-height:44px;padding:6px 0;cursor:pointer;overflow-wrap:anywhere}
/* (Arno, 29/11/2026, 18h01) les coordonnees COLLEES sous la ligne du nom (aucun minimum de hauteur sur cette ligne : la cible tactile reste le libelle
   entier, 44 px au moins) ; la case alignee sur la ligne du NOM (centree sur sa premiere ligne, 1.3em), pas sur tout le bloc */
.csc-choix input{width:22px;height:22px;flex:0 0 auto;font-size:inherit;margin:calc((1.3em - 22px) / 2) 0 0}
.csc-choix--deja{cursor:default;color:var(--color-svv-muted)}
.csc-deja{color:var(--color-svv-green-ink);font-weight:700}
/* (Arno, 29/11/2026, point 4) bouton pleine largeur, fond blanc ; ROUGE quand la recherche ne trouve rien : le rebond leger (ccl-rebond), puis la
   pulsation douce continue (pvv-pulsation) — les animations de nos autres boutons, definies une seule fois dans app/globals.css */
.csc-creer{display:flex;align-items:center;justify-content:center;width:100%;min-height:44px;margin:0;background:var(--color-svv-surface);color:var(--color-svv-ink);text-align:center}
/* (Arno, 29/11/2026, 11h50, point 2 ; 18h20) le bouton du formulaire unique quand aucun contact n est affecte : la MEME regle (meme fond, meme animation), aussi sur la trame syndic */
.csc-creer--alerte,.csc-creer--alerte:hover,.csc-ouvrir--alerte,.csc-ouvrir--alerte:hover,.svv-btn.trame-syndic.csc-ouvrir--alerte{background:var(--color-svv-red);border-color:var(--color-svv-red);color:var(--color-svv-blanc);
  animation:ccl-rebond 260ms ease-out, pvv-pulsation 1.1s ease-in-out 260ms infinite}
@media (prefers-reduced-motion: reduce){.csc-creer--alerte,.csc-ouvrir--alerte{animation:none}}
.csc-aucun{color:var(--color-svv-red);font-weight:700;margin:0 0 1.5em}
/* (Arno, 29/11/2026, 17h52) une ligne d espace sous le titre du bloc, avant le premier contact ou la mention rouge */
.fcp-sous-titre.csc-titre{margin-bottom:1lh}
.csc-nouveau{display:flex;flex-direction:column;gap:8px;margin-top:8px;padding:10px 12px;border:1px solid var(--color-svv-line-strong);border-radius:12px;background:var(--color-svv-surface)}
`;
