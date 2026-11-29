'use client';

import { useEffect, useState } from 'react';
import type { GestionnaireSyndic } from '../../../../lib/gestion/copropriete';
import { telephoneLisible } from '../../../../lib/gestion/telephoneAffichage';
import { morceauxSurlignes } from '../../../../lib/gestion/rechercheContactSyndic';
import { cleEmailDoublon, type DoublonEmail } from '../../../../lib/gestion/doublonEmailSyndic';
import { contactVersSaisie, contactVide, coordonneeVide, formaterTelephone, type ContactForm, type ContactSaisi, type EditionContact } from '../../../../lib/gestion/syndics';
import { ContactEnModification, CSS_FICHE_SYNDIC, EpureeContexte } from './FicheSyndic';
import { FenetreDoublonEmail } from './DoublonEmailSyndic';
import { FenetreCarte } from './CartesPersonnes';
import { CSS_MODIFICATION } from '../_composants/FenetreConfirmerModification';
import { differenceSelection, phraseSelection, selectionChangee, type DifferenceSelection } from '../../../../lib/gestion/selectionContactsSyndic';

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

export const nomGestionnaire = (g: Pick<GestionnaireSyndic, 'civilite' | 'prenom' | 'nom'>): string =>
  [g.civilite, g.prenom, (g.nom ?? '').toLocaleUpperCase('fr-FR')].filter(Boolean).join(' ');

export type Trouve = GestionnaireSyndic & { rattache: boolean };

/**
 * 🔴 (Arno, 29/11/2026, 10h53, point 2) « la partie syndic est brouillon » — UN CONTACT EN LIGNES : ligne 1 = civilité, Prénom, NOM (en gras, la fonction
 * à la suite, comme avant), et `droite` au bout (le « − ») ; puis un téléphone par ligne (par paires, 9ec784e8), puis un e-mail par ligne. La même
 * présentation dans la liste des rattachés et dans les résultats de la recherche. CE QU'IL Y AVAIT : tout sur une ligne, séparé par « · ».
 */
/** 🔴 (Arno, 29/11/2026, 11h24, point 2) ce qu'il faut pour afficher un contact en lignes : un contact du syndic OU un habitant / gardien de l'immeuble. */
export interface ContactAffichable {
  id: number | null; civilite: string | null; prenom: string | null; nom: string | null; titre?: string | null;
  /** 🔴 (Arno, 29/11/2026, 16h49, point 1) `libelle` : « Standard », « Ligne directe », « Portable »… ou personnalisé — à droite de sa ligne ; absent : rien */
  coordonnees: ReadonlyArray<{ sorte: 'telephone' | 'email'; valeur: string; libelle?: string | null }>;
}
/** 🔴 (Arno, 29/11/2026, 11h50, point 0) le texte, la partie qui répond à la recherche surlignée (les règles de la recherche, rechercheContactSyndic). */
export function Surligne({ texte, terme }: { texte: string; terme: string }) {
  if (terme.trim() === '') return <>{texte}</>;
  return <>{morceauxSurlignes(texte, terme).map((m, i) => (m.trouve ? <mark key={i} className="csc-trouve" data-csc-trouve>{m.texte}</mark> : <span key={i}>{m.texte}</span>))}</>;
}

/** 🔴 (Arno, 29/11/2026, 13h46, point 3) les libellés des lignes de coordonnées */
export const LIBELLE_TELEPHONE = 'Téléphone :';
export const LIBELLE_EMAIL = 'E-mail :';
type CoordAffichable = ContactAffichable['coordonnees'][number];
export function ContactEnLignes({ g, avant = null, droite = null, apres = null, surligne = '', emailsEnRouge = [], valeur, actions }: {
  g: ContactAffichable;
  /** 🔴 (Arno, 29/11/2026, 17h16, points 2 et 3) la valeur d'une coordonnée habillée par l'écran (le lien d'appel, « Écrire depuis gestion@ ») ; absente : le texte */
  valeur?: (k: CoordAffichable, texte: React.ReactNode) => React.ReactNode;
  /** 🔴 (17h16, point 3) les gestes d'une coordonnée (« Copier », la case, « Écrire »), à DROITE après le libellé, alignés en colonne */
  actions?: (k: CoordAffichable) => React.ReactNode;
  /** (point 2 de 11h24) le badge de statut d'un habitant (Gardien, Copropriétaire…), au début de la ligne 1 */ avant?: React.ReactNode;
  droite?: React.ReactNode; apres?: React.ReactNode;
  /** (point 0 de 11h50) la recherche : ce qui y répond est surligné (nom, prénom, fonction, téléphone, e-mail) */ surligne?: string;
  /** (point 1 de 12h04) les e-mails en cause d'un doublon (clés `cleEmailDoublon`), écrits en ROUGE */ emailsEnRouge?: readonly string[];
}) {
  const tels = g.coordonnees.filter((k) => k.sorte === 'telephone');
  const mails = g.coordonnees.filter((k) => k.sorte === 'email');
  const nom = nomGestionnaire({ civilite: g.civilite, prenom: (g.prenom ?? '').trim(), nom: (g.nom ?? '').trim() }) || '—';
  /* 🔴 (Arno, 29/11/2026, 13h46, point 1) « afficher le numéro de téléphone à partir de l'écriture du dessus et pas directement sous le cartouche ; la zone
     d'écriture doit commencer au même endroit pour tous les contacts affichés » : une GRILLE — colonne 1 le badge, colonne 2 le nom PUIS les téléphones et
     les e-mails (même bord gauche), colonne 3 l'action (« − », « Modifier ») sur toute la hauteur du contact. Dans une liste `csc-grille`, les colonnes sont
     PARTAGÉES par tous les contacts (subgrid) : la colonne du badge a la largeur du plus long, le bord est le même pour tous. */
  const lignes = 1 + tels.length + mails.length;
  /* 🔴 (Arno, 29/11/2026, 16h49, point 1) le libellé de la coordonnée (Standard, Ligne directe, Portable… ou personnalisé), aligné à DROITE sur sa ligne ;
     sans libellé, rien à droite */
  const habiller = (k: CoordAffichable, texte: React.ReactNode): React.ReactNode => (valeur ? valeur(k, texte) : texte);
  // avec des gestes, le libellé garde sa colonne (vide s'il n'y en a pas) : les gestes s'alignent d'une ligne à l'autre
  const gestes = (k: CoordAffichable): React.ReactNode => (actions ? <span className="csc-actions" data-csc-actions>{actions(k)}</span> : null);
  const etiquette = (l: string | null | undefined) => ((l ?? '').trim() === '' ? (actions ? <span className="csc-etiquette" aria-hidden="true" /> : null) : <span className="csc-etiquette" data-csc-etiquette>{(l ?? '').trim()}</span>);
  return (
    <span className="csc-contact" data-csc-contact={g.id ?? ''}>
      {avant !== null && <span className="csc-badge">{avant}</span>}
      <span className="csc-l1">
        <span className="csc-texte"><strong><Surligne texte={nom} terme={surligne} /></strong>
          {g.titre ? <span className="loc-muet"> · <Surligne texte={g.titre} terme={surligne} /></span> : null}{apres}</span>
      </span>
      {droite !== null && <span className="csc-droite" style={{ gridRow: `1 / span ${lignes}` }}>{droite}</span>}
      {/* 🔴 (Arno, 29/11/2026, 13h46, point 3) « Téléphone : » / « E-mail : » devant chaque ligne (libellé discret, valeur normale) ; la colonne des
          libellés a une largeur fixe : les valeurs s'alignent d'une ligne à l'autre et d'un contact à l'autre */}
      {tels.map((k, i) => (
        <span key={`t${i}`} className={`csc-coord${actions ? ' csc-coord--actions' : ''}`}><span className="csc-libelle">{LIBELLE_TELEPHONE}</span>
          <span className="csc-valeur" data-csc-tel>{habiller(k, <Surligne texte={telephoneLisible(k.valeur)} terme={surligne} />)}</span>{etiquette(k.libelle)}{gestes(k)}</span>))}
      {mails.map((k, i) => {
        const rouge = emailsEnRouge.includes(cleEmailDoublon(k.valeur));
        return (
          <span key={`m${i}`} className={`csc-coord${actions ? ' csc-coord--actions' : ''}`}><span className="csc-libelle">{LIBELLE_EMAIL}</span>
            <span className={`csc-valeur${rouge ? ' csc-coord--alerte' : ''}`} data-csc-mail {...(rouge ? { 'data-csc-mail-doublon': '' } : {})}>{habiller(k, <Surligne texte={k.valeur} terme={surligne} />)}</span>{etiquette(k.libelle)}{gestes(k)}</span>);
      })}
    </span>
  );
}
/** La feuille d'un contact en lignes : rendue par le bloc des contacts du syndic ET par le bloc « Habitants et gardiens » (l'un peut être seul). */
export const CSS_CONTACT_EN_LIGNES = `
/* (Arno, 29/11/2026, 13h46, point 1) colonne 1 le badge, colonne 2 le nom puis les coordonnees (meme bord), colonne 3 l action ; dans une liste
   csc-grille les colonnes sont partagees par tous les contacts (subgrid) : un seul bord gauche pour tout le bloc */
.csc-contact{display:grid;grid-template-columns:max-content minmax(0,1fr) auto;align-items:baseline;min-width:0;flex:1 1 auto}
.csc-badge{grid-column:1;grid-row:1;margin-right:.5em}
.csc-l1{grid-column:2;grid-row:1;min-width:0}
.csc-droite{grid-column:3;align-self:start;margin-left:8px;display:flex;align-items:flex-start}
.csc-texte{min-width:0;overflow-wrap:anywhere}
.csc-coord{grid-column:2;min-width:0;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
/* (Arno, 29/11/2026, 13h46, point 3) le libelle discret dans une colonne de largeur FIXE (celle de « Telephone : »), la valeur ensuite : alignees partout */
.csc-coord{display:grid;grid-template-columns:5.6em minmax(0,1fr) auto;column-gap:.35em;align-items:baseline}
/* (Arno, 29/11/2026, 16h49, point 1) le libelle de la coordonnee, a droite de sa ligne, discret */
.csc-etiquette{grid-column:3;justify-self:end;text-align:right;color:var(--color-svv-muted);font-size:.85em;white-space:nowrap;padding-left:.6em}
/* ecran etroit : le numero d un seul tenant, le libelle de droite passe sur deux lignes s il le faut */
@media (max-width: 600px){.csc-valeur[data-csc-tel]{white-space:nowrap}.csc-etiquette{white-space:normal;max-width:6.5em}}
/* (Arno, 29/11/2026, 17h16, point 3) avec des gestes : libelle | valeur | libelle de la coordonnee (colonne FIXE) | gestes (colonne FIXE) — alignes en colonnes */
.csc-coord--actions{grid-template-columns:5.6em minmax(0,1fr) 8.5em auto}
.csc-actions{grid-column:4;display:flex;align-items:center;justify-content:flex-end;gap:6px;padding-left:.6em}
@media (max-width: 600px){.csc-coord--actions{grid-template-columns:5.6em minmax(0,1fr) auto}.csc-coord--actions .csc-actions{grid-column:1 / -1;justify-content:flex-start;padding:2px 0 4px}}
.csc-libelle{color:var(--color-svv-muted);font-size:.85em;white-space:nowrap}
.csc-valeur{min-width:0;overflow-wrap:anywhere}
ul.csc-grille{display:grid;grid-template-columns:max-content minmax(0,1fr) auto}
ul.csc-grille > li{grid-column:1 / -1;display:grid;grid-template-columns:subgrid}
/* (Arno, 29/11/2026, 13h46, point 2) interligne RESSERRE dans un contact (nom, telephones, e-mails) ; un espace plus GRAND entre deux contacts */
.csc-contact{line-height:1.3;row-gap:0}
ul.csc-grille{row-gap:14px}
ul.csc-grille > li{padding:0;margin:0}
ul.csc-grille > li > .csc-contact{grid-column:1 / -1;grid-template-columns:subgrid}
/* ecran etroit : la place ne permet pas le badge a gauche (le texte se couperait en plein mot) — le badge passe AU-DESSUS, le nom puis les coordonnees
   partent tous du meme bord gauche, sur toute la largeur ; l action reste a droite */
@media (max-width: 600px){
  ul.csc-grille,.csc-contact{grid-template-columns:minmax(0,1fr) auto}
  .csc-badge{grid-column:1;grid-row:1;margin:0 0 2px;justify-self:start}
  .csc-badge ~ .csc-l1{grid-row:2}
  .csc-l1{grid-column:1}
  .csc-droite{grid-column:2}
  /* (13h46, point 3) l action ne couvre que le haut du contact (badge et nom) : dessous, les coordonnees prennent toute la largeur (pas de coupure) */
  .csc-contact > .csc-droite{grid-row:1 / span 2 !important}
  .csc-coord{grid-column:1 / -1}
}
.csc-coord--alerte{color:var(--color-svv-red);font-weight:700}
.csc-trouve{background:color-mix(in srgb, var(--color-svv-red) 22%, transparent);color:inherit;border-radius:3px;padding:0 1px;box-decoration-break:clone;-webkit-box-decoration-break:clone}
`;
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
export type ReponseCsc = { etat?: string; motif?: string; gestionnaires?: GestionnaireSyndic[]; syndic?: string; doublons?: DoublonEmail[] };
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
export function phraseRattachement(nomCopropriete: string): string {
  const n = nomCopropriete.trim();
  return n !== '' ? `Sera rattaché à la copropriété ${n}` : 'Sera rattaché à cette copropriété';
}

export function ContactsSyndicCopropriete({ immeuble, copropriete = '', syndicNom, gestionnaires, onChange, acces, adresses = [] }: {
  immeuble: string; /** le « Nom de la copropriété » saisi dans Identité (vide : « cette copropriété ») */ copropriete?: string;
  syndicNom: string; gestionnaires: readonly GestionnaireSyndic[]; onChange: (g: GestionnaireSyndic[]) => void;
  /** 🔴 (16h16, point 1) un autre accès aux données (absent : la route de la fiche copropriété) */
  acces?: AccesContactsSyndic;
  /** 🔴 (16h49, point 2) TOUTES les adresses de la copropriété (la fenêtre de confirmation de la sélection les nomme) */
  adresses?: readonly string[];
}) {
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState('');
  const [lu, setLu] = useState<Lu | null>(null);
  const [choisis, setChoisis] = useState<number[]>([]);
  const [aDetacher, setADetacher] = useState<GestionnaireSyndic | null>(null);
  const [motif, setMotif] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [version, setVersion] = useState(0);
  // 🔴 (point 2) « Créer ce contact dans l'annuaire de [syndic] » : créé ET rattaché en un seul geste (tout ou rien)
  // 🔴🔴 (Arno, 29/11/2026, point 5) le brouillon du contact NOUVEAU, dans LE composant d'édition de la fenêtre syndic
  const [nouveau, setNouveau] = useState<EditionContact | null>(null);
  // 🔴 (12h04, point 1) la fenêtre « déjà utilisée » : les doublons rendus par le serveur, et la saisie à reprendre (« Créer quand même »)
  const [doublon, setDoublon] = useState<{ syndic: string; doublons: DoublonEmail[]; contact: ContactSaisi } | null>(null);

  // la recherche dans l'annuaire complet du syndic (200 ms après la frappe, la précédente annulée)
  useEffect(() => {
    if (!ouvert) return;
    const c = new AbortController();
    const t = setTimeout(() => {
      (acces !== undefined ? acces.chercher(q.trim())
        : fetch(`${API}?contactsSyndic=${encodeURIComponent(immeuble)}&q=${encodeURIComponent(q.trim())}`, { cache: 'no-store', signal: c.signal }).then((r) => r.json() as Promise<Lu>))
        .then((d) => { if (!c.signal.aborted) setLu(d); })
        .catch((e: unknown) => { if ((e as Error)?.name !== 'AbortError') setMotif('La recherche n’a pas pu être faite : le serveur n’a pas répondu.'); });
    }, 200);
    return () => { clearTimeout(t); c.abort(); };
  }, [ouvert, q, immeuble, version, acces]);

  const poster = async (corps: Record<string, unknown>): Promise<boolean> => {
    setEnvoi(true); setMotif(null);
    try {
      const d: ReponseCsc = acces !== undefined ? await acces.poster(corps)
        : await (await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...corps, immeuble }) })).json().catch(() => ({})) as ReponseCsc;
      if (d.etat === 'ok' && Array.isArray(d.gestionnaires)) { onChange(d.gestionnaires); setVersion((v) => v + 1); return true; }
      // 🔴 (Arno, 29/11/2026, 12h04, point 1) un e-mail déjà porté par un contact de ce syndic : rien n'est écrit, la fenêtre s'ouvre (le motif reste dit)
      if (d.etat === 'doublon_email' && Array.isArray(d.doublons) && d.doublons.length > 0 && corps.action === 'creer-contact-syndic') {
        setDoublon({ syndic: d.syndic ?? syndicNom, doublons: d.doublons, contact: corps.contact as ContactSaisi });
        return false;
      }
      setMotif(d.motif ?? 'Le geste n’a pas pu être enregistré.');
      return false;
    } catch {
      setMotif('Le geste n’a pas pu être enregistré : le serveur n’a pas répondu.');
      return false;
    } finally { setEnvoi(false); }
  };
  const rattacher = async (): Promise<void> => {
    if (choisis.length === 0 || envoi) return;
    if (await poster({ action: 'rattacher-contacts-syndic', contactIds: choisis })) setChoisis([]);
  };
  const detacher = async (): Promise<void> => {
    if (aDetacher === null || envoi) return;
    if (await poster({ action: 'detacher-contact-syndic', contactId: aDetacher.id })) setADetacher(null);
  };
  // 🔴 (point 5) la saisie de la fenêtre syndic (`contactVersSaisie`) : le serveur la lit et l'écrit par les fonctions de la fenêtre syndic, puis rattache
  const creer = async (c: ContactForm): Promise<void> => {
    if (envoi) return;
    if (await poster({ action: 'creer-contact-syndic', contact: contactVersSaisie(c) })) { setNouveau(null); setQ(''); }
  };
  /** (12h04, point 1) « Utiliser ce contact existant » : il est RATTACHÉ à cette copropriété, rien n'est créé ; le formulaire se ferme. */
  const utiliserExistant = async (d: DoublonEmail): Promise<void> => {
    if (envoi || d.existant.id === null) return;
    if (await poster({ action: 'rattacher-contacts-syndic', contactIds: [d.existant.id] })) { setDoublon(null); setNouveau(null); setQ(''); }
  };
  /** (12h04, point 1) « Créer quand même ce nouveau contact » : la même saisie, ses e-mails en doublon confirmés (le serveur les exige et le journalise). */
  const creerQuandMeme = async (): Promise<void> => {
    if (envoi || doublon === null) return;
    const contact = { ...doublon.contact, doublonsEmailAcceptes: [...(doublon.contact.doublonsEmailAcceptes ?? []), ...doublon.doublons.map((x) => x.email)] };
    setDoublon(null);
    if (await poster({ action: 'creer-contact-syndic', contact })) { setNouveau(null); setQ(''); }
  };
  const alerte = creerEnAlerte(q, lu);
  const basculer = (id: number): void => setChoisis((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  /* ══ 🔴🔴 (Arno, 29/11/2026, 16h49, point 2) « ANNUAIRE / CONTACTS DU SYNDIC » : la liste complète des contacts actifs du syndic, cases COCHÉES pour ceux
     déjà affectés à cette copropriété ; « Valider la sélection » → si elle change, la fenêtre (la copropriété, toutes ses adresses, ajoutés, retirés) ;
     « Confirmer » → les gestes existants (rattacher, « − »), au niveau de la COPROPRIÉTÉ, journalisés ; « Annuler » : rien. */
  const [annuaire, setAnnuaire] = useState<{ liste: Trouve[]; affectes: number[]; coches: number[] } | null>(null);
  const [aConfirmerSel, setAConfirmerSel] = useState<DifferenceSelection | null>(null);
  const ouvrirAnnuaire = async (): Promise<void> => {
    if (annuaire !== null) { setAnnuaire(null); return; }
    setMotif(null);
    try {
      const d: Lu = acces !== undefined ? await acces.chercher('', true)
        : await (await fetch(`${API}?contactsSyndic=${encodeURIComponent(immeuble)}&q=&tous=1`, { cache: 'no-store' })).json() as Lu;
      if (d.etat !== 'ok') { setMotif('Cette copropriété n’a pas encore de syndic enregistré.'); return; }
      const affectes = d.contacts.filter((c) => c.rattache).map((c) => c.id);
      setAnnuaire({ liste: d.contacts, affectes, coches: [...affectes] });
    } catch { setMotif('L’annuaire du syndic n’a pas pu être lu : le serveur n’a pas répondu.'); }
  };
  const validerSelection = (): void => {
    if (annuaire === null) return;
    const d = differenceSelection(annuaire.affectes, annuaire.coches);
    if (!selectionChangee(d)) { setAnnuaire(null); return; }
    setAConfirmerSel(d);
  };
  const confirmerSelection = async (): Promise<void> => {
    const d = aConfirmerSel;
    if (d === null || envoi) return;
    setAConfirmerSel(null);
    if (d.ajouts.length > 0 && !(await poster({ action: 'rattacher-contacts-syndic', contactIds: d.ajouts }))) return;
    for (const id of d.retraits) if (!(await poster({ action: 'detacher-contact-syndic', contactId: id }))) return;
    setAnnuaire(null);
  };
  const nomDe = (id: number): string => { const c = annuaire?.liste.find((x) => x.id === id); return c === undefined ? `n° ${id}` : nomGestionnaire(c) || c.titre || `n° ${id}`; };

  return (
    <div data-fcp-gestionnaires>
      <style>{CSS_CONTACT_EN_LIGNES + CSS_CSC}</style>
      <p className="fcp-sous-titre" data-csc-titre>Annuaire des contacts de cette copropriété</p>
      {/* 🔴 (Arno, 29/11/2026, 11h50, point 2) aucun contact du syndic : la mention en ROUGE, une ligne d'espace, et le bouton « + Créer/Rattacher » rouge qui
          pulse (la même animation que « Créer un nouveau contact ») ; dès qu'un contact est rattaché, mention retirée et bouton blanc.
          CE QU'IL Y AVAIT : « Aucun gestionnaire affecté. » en gris. */}
      {gestionnaires.length === 0 ? <p className="csc-aucun" data-csc-aucun>Aucun contact du syndic affecté à cette copropriété.</p> : (
        <ul className="fcp-liste csc-grille">{gestionnaires.map((g) => (
          <li key={g.id} className="csc-ligne" data-csc-rattache={g.id}>
            <ContactEnLignes g={g} droite={
              <button type="button" className="csc-moins" onClick={() => { setMotif(null); setADetacher(g); }} disabled={envoi}
                aria-label={`Détacher ${nomGestionnaire(g)} de cette copropriété`} title="Détacher de cette copropriété" data-csc-detacher={g.id}>−</button>} />
          </li>))}</ul>)}

      {aDetacher !== null && (
        <div className="csc-confirmation" role="alertdialog" aria-label="Détacher ce contact" data-csc-confirmer-detacher={aDetacher.id}>
          <p className="fcp-sans-marge">Détacher <strong>{nomGestionnaire(aDetacher)}</strong> de cette copropriété ? Il reste dans l’annuaire de {syndicNom}.</p>
          <div className="csc-boutons">
            <button type="button" className="svv-btn svv-btn-outline gst-btn fcp-mini" onClick={() => setADetacher(null)} disabled={envoi} data-csc-annuler>Annuler</button>
            <button type="button" className="svv-btn svv-btn-primary gst-btn fcp-mini" onClick={() => { void detacher(); }} disabled={envoi} data-csc-confirmer>
              {envoi ? 'Détachement…' : 'Détacher'}</button>
          </div>
        </div>)}

      <button type="button" className={`svv-btn svv-btn-outline gst-btn fcp-mini fcp-bouton-plein${gestionnaires.length === 0 ? ' csc-ouvrir--alerte' : ''}`}
        onClick={() => { setOuvert((o) => !o); setMotif(null); }} aria-expanded={ouvert} data-csc-ouvrir {...(gestionnaires.length === 0 ? { 'data-csc-ouvrir-alerte': '' } : {})}>+ Créer/Rattacher un contact syndic</button>
      <button type="button" className="svv-btn svv-btn-outline gst-btn fcp-mini fcp-bouton-plein trame-syndic csc-annuaire" onClick={() => { void ouvrirAnnuaire(); }}
        aria-expanded={annuaire !== null} disabled={envoi} data-csc-annuaire>Annuaire / contacts du syndic</button>
      {annuaire !== null && (
        <div className="fcp-ajout trame-syndic" data-csc-annuaire-liste>
          <p className="loc-muet fcp-sans-marge">Les contacts actifs de {syndicNom} : cochés, ceux affectés à cette copropriété.</p>
          {annuaire.liste.length === 0 ? <p className="loc-muet fcp-sans-marge">Aucun contact actif dans l’annuaire de {syndicNom}.</p> : (
            <ul className="fcp-liste csc-resultats">{annuaire.liste.map((c) => (
              <li key={c.id}>
                <label className="csc-choix" data-csc-annuaire-contact={c.id}>
                  <input type="checkbox" checked={annuaire.coches.includes(c.id)} disabled={envoi}
                    onChange={() => setAnnuaire({ ...annuaire, coches: annuaire.coches.includes(c.id) ? annuaire.coches.filter((x) => x !== c.id) : [...annuaire.coches, c.id] })} />
                  <ContactEnLignes g={c} />
                </label>
              </li>))}</ul>)}
          <div className="csc-boutons csc-boutons--plein">
            <button type="button" className="svv-btn svv-btn-outline gst-btn fcp-mini" onClick={() => setAnnuaire(null)} disabled={envoi} data-csc-annuaire-annuler>Annuler</button>
            <button type="button" className="svv-btn svv-btn-primary gst-btn fcp-mini" onClick={validerSelection} disabled={envoi} data-csc-annuaire-valider>Valider la sélection</button>
          </div>
        </div>)}
      {aConfirmerSel !== null && (
        <FenetreCarte titre="Modifier les contacts affectés ?" texte={phraseSelection(copropriete, adresses)} onFermer={() => setAConfirmerSel(null)}
          contenu={<ul className="mdf-liste" data-csc-selection-changements><style>{CSS_MODIFICATION}</style>
            {aConfirmerSel.ajouts.length > 0 && <li className="mdf-ligne" data-csc-ajoutes><span className="mdf-champ">Ajoutés : </span><span className="mdf-nouvelle">{aConfirmerSel.ajouts.map(nomDe).join(', ')}</span></li>}
            {aConfirmerSel.retraits.length > 0 && <li className="mdf-ligne" data-csc-retires><span className="mdf-champ">Retirés : </span><del className="mdf-ancienne">{aConfirmerSel.retraits.map(nomDe).join(', ')}</del></li>}
          </ul>}
          boutons={[{ mot: 'Annuler', onClic: () => setAConfirmerSel(null) }, { mot: 'Confirmer', principal: true, onClic: () => { void confirmerSelection(); } }]} />)}
      {ouvert && (
        <div className="fcp-ajout trame-syndic" data-csc-recherche>{/* 🔴 (Arno, 29/11/2026, 16h16, point 2) la recherche dans l’annuaire du syndic : la trame rose */}
          <label className="fcp-champ"><span>Rechercher dans l’annuaire de {syndicNom}</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="nom, prénom, fonction, téléphone, e-mail" data-csc-q autoFocus /></label>
          {lu === null ? <p className="loc-muet fcp-sans-marge" role="status">Recherche…</p>
            : lu.etat === 'sans_syndic' ? <p className="loc-muet fcp-sans-marge">Cette copropriété n’a pas encore de syndic enregistré.</p>
            : (
              <>
                <p className="loc-muet fcp-sans-marge" data-csc-total>{lu.total === 0 ? `Aucun contact de ${lu.syndic.nom} ne correspond.`
                  : `${lu.total} contact${lu.total > 1 ? 's' : ''} dans l’annuaire de ${lu.syndic.nom}${lu.total > lu.contacts.length ? ` (les ${lu.contacts.length} premiers)` : ''}.`}</p>
                <ul className="fcp-liste csc-resultats">{lu.contacts.map((c) => (
                  <li key={c.id}>
                    <label className={`csc-choix${c.rattache ? ' csc-choix--deja' : ''}`} data-csc-resultat={c.id}>
                      {/* 🔴 (Arno, 29/11/2026, 16h49, point 2) la case grisée « déjà rattaché » est retirée (« Annuaire / contacts du syndic » la remplace) ; sa place
                          reste vide (l'alignement), la mention « déjà rattaché » reste */}
                      {c.rattache ? <span className="csc-case-vide" aria-hidden="true" />
                        : <input type="checkbox" checked={choisis.includes(c.id)} disabled={envoi} onChange={() => basculer(c.id)} />}
                      <ContactEnLignes g={c} surligne={q} apres={c.rattache ? <span className="csc-deja" data-csc-deja> · déjà rattaché</span> : null} />
                    </label>
                  </li>))}</ul>
                <button type="button" className="svv-btn svv-btn-primary gst-btn fcp-mini" onClick={() => { void rattacher(); }} disabled={choisis.length === 0 || envoi}
                  data-csc-rattacher>{envoi ? 'Rattachement…' : `Rattacher à cette copropriété${choisis.length > 0 ? ` (${choisis.length})` : ''}`}</button>
                {/* 🔴 (Arno, 20/11/2026, point 2) le contact n'existe pas : le créer dans l'annuaire du syndic (création seulement depuis les résultats) */}
                {/* 🔴 (Arno, 29/11/2026, point 4) CE QU'IL Y AVAIT : un lien « Créer ce contact dans l'annuaire de … ». Un BOUTON pleine largeur, blanc ;
                    rouge (rebond puis pulsation) quand la recherche ne trouve rien ; rouge, il reprend le texte cherché dans « Nom ». */}
                {nouveau === null ? (
                  <button type="button" className={`svv-btn svv-btn-outline gst-btn csc-creer${alerte ? ' csc-creer--alerte' : ''}`}
                    onClick={() => { setMotif(null); setNouveau(nouveauAuClic(q, alerte)); }} disabled={envoi} data-csc-creer {...(alerte ? { 'data-csc-creer-alerte': '' } : {})}>
                    Créer un nouveau contact dans l’annuaire syndic</button>
                ) : (
                  /* 🔴🔴 (Arno, 29/11/2026, point 5) LE composant d'édition de contact de la fenêtre syndic, version épurée (ni « Copier » ni « Écrire ») :
                     Titre (postes + « Personnalisé… »), Civilité M. / Mme, Prénom, Nom, téléphones et e-mails en listes libellées (« + téléphone » /
                     « + e-mail »), téléphone mis en forme par paires pendant la frappe. CE QU'IL Y AVAIT : six champs à plat, un téléphone, un e-mail. */
                  <div className="csc-nouveau fsy-epuree" data-csc-nouveau>
                    <style>{CSS_FICHE_SYNDIC}</style>
                    <p className="fcp-sous-titre fcp-sans-marge">Nouveau contact de {lu.syndic.nom} — créé dans son annuaire et rattaché à cette copropriété</p>
                    <EpureeContexte.Provider value>
                      <ContactEnModification e={nouveau} origine={nouveau.depart ?? null} adresses={[]} rattacheTexte={phraseRattachement(copropriete)}
                        onChange={(b) => setNouveau({ ...nouveau, brouillon: b })} onAnnuler={() => setNouveau(null)}
                        onValider={(p) => { void creer(p ? { ...nouveau.brouillon, ...p } : nouveau.brouillon); }} />
                    </EpureeContexte.Provider>
                    {envoi && <p className="loc-muet fcp-sans-marge" role="status">Création…</p>}
                    {doublon !== null && <FenetreDoublonEmail syndic={doublon.syndic} doublons={doublon.doublons} envoi={envoi}
                      onUtiliser={(d) => { void utiliserExistant(d); }} onCreer={() => { void creerQuandMeme(); }} onAnnuler={() => setDoublon(null)} />}
                  </div>
                )}
              </>)}
        </div>)}
      {motif !== null && <p className="fcp-alerte" role="alert" data-csc-motif>{motif}</p>}
    </div>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons --color-svv-* seulement ; cibles de 44 px. */
const CSS_CSC = `
.csc-ligne{display:block}
/* (Arno, 29/11/2026, 16h49, point 2) la place de la case retiree « deja rattache » ; les deux boutons de la selection, pleine largeur */
.csc-case-vide{flex:0 0 auto;width:22px;height:22px}
.csc-boutons--plein{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.csc-boutons--plein .gst-btn{width:100%;margin:0}
/* (Arno, 29/11/2026, 16h16, point 3) une ligne d espace vide entre le dernier contact et « + Creer/Rattacher un contact syndic » (partout ou ce bloc apparait) */
[data-fcp-gestionnaires] > ul.csc-grille ~ [data-csc-ouvrir]{margin-top:1.5em}
/* (Arno, 29/11/2026, point 2) un contact en lignes : la 1re (nom, fonction, et le « - » aligne a droite), puis une ligne par telephone, puis par e-mail
   — ses regles vivent dans CSS_CONTACT_EN_LIGNES (partagee avec « Habitants et gardiens ») */
.csc-moins{flex:0 0 auto;width:44px;height:44px;border-radius:999px;border:1px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-red);font:inherit;font-size:1.3rem;font-weight:800;cursor:pointer}
.csc-moins:focus-visible{outline:2px solid var(--color-svv-line-strong-hover);outline-offset:2px}
.csc-confirmation{margin:8px 0;padding:10px 12px;border:1px solid var(--color-svv-line-strong);border-radius:12px;background:var(--color-svv-field);display:flex;flex-direction:column;gap:8px}
.csc-boutons{display:flex;flex-wrap:wrap;gap:8px}
.csc-resultats li{list-style:none}
.csc-choix{display:flex;align-items:flex-start;gap:10px;min-height:44px;padding:6px 0;cursor:pointer;overflow-wrap:anywhere}
.csc-choix input{width:22px;height:22px;flex:0 0 auto;margin-top:11px}
.csc-choix .csc-l1{min-height:44px}
.csc-choix--deja{cursor:default;color:var(--color-svv-muted)}
.csc-deja{color:var(--color-svv-green-ink);font-weight:700}
/* (Arno, 29/11/2026, point 4) bouton pleine largeur, fond blanc ; ROUGE quand la recherche ne trouve rien : le rebond leger (ccl-rebond), puis la
   pulsation douce continue (pvv-pulsation) — les animations de nos autres boutons, definies une seule fois dans app/globals.css */
.csc-creer{display:flex;align-items:center;justify-content:center;width:100%;min-height:44px;margin-top:8px;background:var(--color-svv-surface);color:var(--color-svv-ink);text-align:center}
/* (Arno, 29/11/2026, 11h50, point 2) « + Creer/Rattacher un contact syndic » quand aucun contact n est affecte : la MEME regle (meme fond, meme animation) */
.csc-creer--alerte,.csc-creer--alerte:hover,.csc-ouvrir--alerte,.csc-ouvrir--alerte:hover{background:var(--color-svv-red);border-color:var(--color-svv-red);color:var(--color-svv-blanc);
  animation:ccl-rebond 260ms ease-out, pvv-pulsation 1.1s ease-in-out 260ms infinite}
@media (prefers-reduced-motion: reduce){.csc-creer--alerte,.csc-ouvrir--alerte{animation:none}}
.csc-aucun{color:var(--color-svv-red);font-weight:700;margin:0 0 1.5em}
.csc-nouveau{display:flex;flex-direction:column;gap:8px;margin-top:8px;padding:10px 12px;border:1px solid var(--color-svv-line-strong);border-radius:12px;background:var(--color-svv-surface)}
`;
