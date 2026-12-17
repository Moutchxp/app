'use client';

import { LienRetour } from '../_composants/NavigationRetour';
import { useCallback, useEffect, useState } from 'react';
import { MOTIF_SANS_MIGRATION } from '../../../../lib/gestion/annuaireEdition';
import { causeDeLaReponse, MOTIF_DROIT, type CauseEchec } from '../../../../lib/location/issueEnregistrement';
import { ENTETE_CONFIRMATION, VALEUR_CONFIRMATION_REPRISE } from '../../../../lib/location/confirmationEnregistrement';
// 🔴🔴 (Arno, 17/12/2026) la reprise d'un geste qui porte une clé : tant que le serveur n'est pas atteint, le même corps repart (module partagé avec le composeur)
import { MOTIF_ARRET_REPRISE, motifLimiteReprise, requeteAvecReprise, type RepriseGeste } from '../../../../lib/gestion/gesteReprise';
import type { GestesCartes } from '../gestion/CartesPersonnes';
import { CSS_LIGNE_MANQUES } from './LigneManques';

/**
 * ══ TUILE LOCATION — CE QUE TOUS SES ÉCRANS PARTAGENT ═══════════════════════════════════════════════════════════════
 * Les appels à `/api/admin/location` (la seule porte de la tuile), l'en-tête avec son retour, et la feuille de style.
 * 🔴 Correction d'Arno (17/10/2026) : les écrans de la Location vivent ICI, jamais dans la Gestion ; seules les DONNÉES
 * sont communes.
 */
export const API = '/api/admin/location';

export type Chargement<T> = { etat: 'charge' } | { etat: 'erreur'; message: string } | { etat: 'ok'; data: T };

/**
 * Lit `/api/admin/location?…` et rend l'état de chargement. `rafraichir` relit sans recharger la page.
 * 🔴 Arno (10/11/2026) — `base` : une autre route de LECTURE (les préavis lus côté Gestion) ; absente : la route de la Location, comme avant.
 */
export function useLecture<T>(parametres: string | null, base: string = API): { etat: Chargement<T>; rafraichir: () => void } {
  /**
   * 🔴🔴 CORRECTIF DU 17/10/2026 (plantage de l'accueil sur les vraies données de recette) — LA RÉPONSE EST LIÉE À LA
   * DEMANDE QUI L'A PRODUITE. Avant, changer d'onglet rendait UNE fois l'écran avec les lignes de l'onglet précédent
   * (la remise à « chargement » n'arrivait qu'après, dans l'effet) : des propriétaires étaient lus comme des biens, sans
   * `annexes`, et l'écran tombait. Désormais une réponse n'est montrée que pour SES paramètres ; pour toute autre
   * demande, on est « en chargement » DÈS LE RENDU — sans attendre l'effet. Un simple rafraîchissement (mêmes
   * paramètres, après un geste) garde l'affichage en place jusqu'à la nouvelle réponse : pas de clignotement.
   */
  const [lu, setLu] = useState<{ cle: string; etat: Chargement<T> } | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (parametres === null) return;
    let vivant = true;
    const poser = (etat: Chargement<T>): void => { if (vivant) setLu({ cle: parametres, etat }); };
    void (async () => {
      try {
        const res = await fetch(`${base}?${parametres}`, { cache: 'no-store' });
        if (res.status === 403) { poser({ etat: 'erreur', message: base === API ? 'Accès refusé : droit « Location » requis.' : 'Accès refusé.' }); return; }
        const d = await res.json() as { etat?: string; data?: T; message?: string };
        if (d.etat === 'ok' && d.data !== undefined) poser({ etat: 'ok', data: d.data });
        else if (d.etat === 'inconnu') poser({ etat: 'erreur', message: 'Cette fiche n’existe plus.' });
        else if (d.etat === 'sans_schema') poser({ etat: 'erreur', message: MOTIF_SANS_MIGRATION });
        else poser({ etat: 'erreur', message: d.message ?? 'Lecture impossible.' });
      } catch {
        poser({ etat: 'erreur', message: 'Lecture impossible : le serveur n’a pas répondu.' });
      }
    })();
    return () => { vivant = false; };
  }, [parametres, n, base]);
  const etat: Chargement<T> = lu !== null && parametres !== null && lu.cle === parametres ? lu.etat : { etat: 'charge' };
  return { etat, rafraichir: useCallback(() => setN((x) => x + 1), []) };
}

/** Une liste attendue : toujours un tableau, même si la réponse n'en porte pas (jamais `undefined.map`). */
export const liste = <T,>(x: readonly T[] | null | undefined): readonly T[] => (Array.isArray(x) ? x : []);

/** Envoie un geste. Rend `null` si c'est enregistré, sinon le motif (jamais une exception). */
/** L'état du mail de confirmation d'un mouvement du portefeuille (Arno, 18/10/2026) — `undefined` quand rien n'est envoyé. */
export interface EtatMail { envoye: boolean; ignore: boolean; motif: string | null;
  /** 🔴 Arno (05/11/2026) — les adresses RÉELLEMENT utilisées et l'objet (récapitulatif de sortie) : la modale de confirmation les montre. */
  destinataires?: string[]; objet?: string | null;
  /** 🔴 Arno (06/11/2026) — le texte tel qu'il est parti (récapitulatif interne de la sortie). */
  texte?: string }

/** « Enregistré, mais mail non envoyé : … » — `null` quand il n'y a rien à dire (envoyé, ou rien à envoyer). */
/** Arno (05/11/2026) — l'issue des mails automatiques du préavis et de la sortie, telle que la route la rend. */
export type EtatMailsAvis =
  | { etat: 'ok'; envois: { sorte: string; objet: string; a: string[]; cc: string[]; envoye: boolean; motif: string | null }[] }
  | { etat: 'sans_schema' | 'echec'; motif: string };

/** Une phrase par mail (« Mail « … » envoyé à … » / « non envoyé : … »), ou la raison pour laquelle aucun n'est parti. PUR. */
export function phrasesMailsAvis(m: EtatMailsAvis | undefined): { ok: boolean; texte: string }[] {
  if (m === undefined) return [];
  if (m.etat !== 'ok') return [{ ok: false, texte: m.motif }];
  return m.envois.map((e) => (e.envoye ? { ok: true, texte: `Mail « ${e.objet} » envoyé à ${e.a.join(', ')}${e.cc.length > 0 ? ` (copie : ${e.cc.join(', ')})` : ''}.` }
    : { ok: false, texte: `Mail « ${e.objet} » non envoyé${e.motif ? ` : ${e.motif}` : ''}.` }));
}

export function phraseMail(m: EtatMail | undefined): string | null {
  if (m === undefined || m.ignore || m.envoye) return null;
  return `Enregistré, mais mail de confirmation non envoyé${m.motif ? ` : ${m.motif}` : ''}.`;
}

/**
 * La porte d'écriture de la Location. Arno (21/10/2026) — PLUS AUCUN ÉCHEC SILENCIEUX : un refus dit aussi sa `cause` (droit,
 * saisie, base, technique — `issueEnregistrement.ts`), et un 401 / 403 de la garde (`{ erreur: 'ACCES_REVOQUE' }`, sans `motif`)
 * n'est plus lu « Enregistrement refusé. » mais dit le droit manquant ou la session expirée. Une réponse réussie : inchangée.
 */
type ReponseLocation = { etat?: string; motif?: string; message?: string; data?: unknown; mail?: EtatMail; erreur?: string; drive?: { ok: boolean; motif: string | null };
  mails?: EtatMailsAvis; adhoc?: EtatMailsAvis };
const MOTIF_SANS_REPONSE = 'Enregistrement impossible : le serveur n’a pas répondu. Rien n’a été modifié.';

export async function envoyer(corps: Record<string, unknown>,
  /** 🔴 Arno (06/11/2026) — `propre` : l'écran confirme lui-même (sa modale) — l'annonce commune ne s'y ajoute pas. */
  o: { propre?: boolean;
    /**
     * 🔴🔴 (Arno, 17/12/2026) LA REPRISE d'un geste qui porte une clé (`cleIdempotence` dans `corps`, fabriquée au clic) : tant que le serveur n'est pas
     * atteint, le MÊME corps repart (5 s, 15 s, 30 s, puis 30 s, pendant 10 min) ; une réponse du serveur, même un refus, est rendue comme avant. Sans
     * `reprise` : la requête d'avant, une fois.
     */
    reprise?: RepriseGeste } = {}): Promise<{ motif: string | null; data?: unknown; mail?: EtatMail; cause?: CauseEchec; etat?: string;
  /** Arno (21/10/2026, 404) — le dossier Drive créé après l'enregistrement (absent : rien tenté). */
  drive?: { ok: boolean; motif: string | null };
  /** Arno (05/11/2026) — les mails automatiques du préavis (`mails`) et de la sortie (`adhoc`) ; absents : rien tenté. */
  mails?: EtatMailsAvis; adhoc?: EtatMailsAvis;
  /** 🔴🔴 (17/12/2026) le geste est passé par la reprise SANS réponse du serveur : la limite des dix minutes, ou un arrêt demandé (`essais` tentatives). */
  reprise?: 'limite' | 'arret'; essais?: number }> {
  // 🔴🔴 (17/12/2026, 2e lot) un geste repris SANS modale propre : l'hôte des confirmations garde ses fenêtres (succès, refus) mais se tait sur une coupure
  const entetes = { 'Content-Type': 'application/json',
    ...(o.propre === true ? { [ENTETE_CONFIRMATION]: 'propre' } : o.reprise !== undefined ? { [ENTETE_CONFIRMATION]: VALEUR_CONFIRMATION_REPRISE } : {}) };
  const body = JSON.stringify(corps);
  let res: Response;
  let d: ReponseLocation | null;
  if (o.reprise !== undefined) {
    const i = await requeteAvecReprise(() => fetch(API, { method: 'POST', headers: entetes, body }), o.reprise);
    if (i.issue === 'limite') return { motif: motifLimiteReprise(i.essais), cause: 'technique', reprise: 'limite', essais: i.essais };
    if (i.issue === 'arret') return { motif: MOTIF_ARRET_REPRISE, cause: 'technique', reprise: 'arret', essais: i.essais };
    res = i.res;
    d = typeof i.d === 'object' && i.d !== null ? i.d as ReponseLocation : null;
  } else {
    try {
      res = await fetch(API, { method: 'POST', headers: entetes, body });
    } catch {
      return { motif: MOTIF_SANS_REPONSE, cause: 'technique' };
    }
    try {
      const lu = await res.json() as ReponseLocation | null;
      d = typeof lu === 'object' && lu !== null ? lu : null;
    } catch { d = null; }
  }
  if (d === null) {
    const cause = causeDeLaReponse({ statut: res.status });
    return { motif: cause === 'droit' ? MOTIF_DROIT : MOTIF_SANS_REPONSE, cause: cause === 'saisie' ? 'technique' : cause };
  }
  if (d.etat === 'ok') {
    return { motif: null, data: d.data, mail: d.mail, ...(d.drive !== undefined ? { drive: d.drive } : {}),
      ...(d.mails !== undefined ? { mails: d.mails } : {}), ...(d.adhoc !== undefined ? { adhoc: d.adhoc } : {}) };
  }
  const cause = causeDeLaReponse({ statut: res.status, etat: d.etat, erreur: d.erreur });
  if (cause === 'droit') return { motif: MOTIF_DROIT, cause };
  if (d.etat === 'sans_schema') return { motif: MOTIF_SANS_MIGRATION, cause };
  if (d.etat === 'inconnu') return { motif: 'Cette fiche n’existe plus.', cause };
  // Un refus garde son état et ses données (ex. `doublon` : le bien existant — Arno, 21/10/2026).
  return { motif: d.motif ?? d.message ?? 'Enregistrement refusé.', cause, etat: d.etat, data: d.data };
}

/**
 * Arno (21/10/2026) — un contrôle de la PAGE a bloqué un enregistrement (champ manquant, format) : il est dit au journal du
 * serveur par un BALISAGE (`sendBeacon`) — sans attente, sans réponse lue, jamais bloquant ; sans `sendBeacon`, rien.
 */
export function journaliserEchecPage(o: { ecran: string; pour: string; cause: string; raison: string }): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return;
    navigator.sendBeacon(API, new Blob([JSON.stringify({ action: 'journal-echec', ...o, raison: o.raison.slice(0, 300) })], { type: 'application/json' }));
  } catch { /* le journal n'empêche jamais rien */ }
}

/**
 * Les gestes des CARTES de personnes (le même composant que la Gestion, pour les mêmes données), branchés sur la porte
 * de la Location. Pas de « Supprimer » ni d'ordre ici : la fiche se corrige, s'archive ou se sépare, comme ailleurs.
 */
export function gestesLocation(modifiable: boolean, apres: () => void): GestesCartes {
  const geste = async (corps: Record<string, unknown>): Promise<string | null> => {
    const r = await envoyer(corps);
    if (r.motif === null) apres();
    return r.motif;
  };
  return {
    modifiable,
    onEnregistrer: (sujet, id, champs) => geste({ action: 'modifier', sujet, id, champs }),
    onArchiver: (sujet, id, archiver) => geste({ action: archiver ? 'archiver' : 'restaurer', sujet, id }),
    onSeparer: (sujet, id, o) => geste({ action: 'separer', sujet, id, ...o }),
    onOrdonner: async () => null,
    onAjouter: () => {},
  };
}

export function EnTeteLocation({ titre, sous, actions, retour = true, retourVers, actionTitre }: {
  titre: string; sous?: React.ReactNode; actions?: React.ReactNode; retour?: boolean;
  /** Arno (23/10/2026) — « Modifier » la fiche du bien : le lien de retour mène à la fiche (Gestion ou Location). Absent : la Location. */
  retourVers?: { href: string; mot: string; surClic?: () => void };
  /**
   * 🔴🔴 (Arno, 14/12/2026) « déplacer le bouton [« Faire une demande de complément propriétaire »] justifié à droite de la ligne de titre "Modifier le
   * bien". On va gagner de l'espace en hauteur. » — une action sur la LIGNE DU TITRE, alignée à droite (le sous-titre reste dessous, sur toute la
   * largeur) ; au téléphone (640 px et moins), sous le titre. ≠ `actions`, posées à droite du bloc titre + sous-titre. Absente : l'en-tête d'avant, à
   * l'identique (mêmes éléments, mêmes classes).
   */
  actionTitre?: React.ReactNode;
}) {
  const h2 = <h2 className="loc-titre">{titre}</h2>;
  return (
    <header className="loc-tete">
      {/* Arno (24/10/2026) — `surClic` : le lien referme une modale au lieu de quitter la page (« Caractéristiques du bien loué »). */}
      {/* 🔴 Arno (11/11/2026) — LE lien « ← Retour » commun : venu d'une autre page, il y ramène (dans son état) ; sinon, comme avant. */}
      {retour && <p className="loc-retour"><LienRetour href={retourVers?.href ?? '/admin/location'} mot={retourVers?.mot ?? 'Location'} surClic={retourVers?.surClic} /></p>}
      <div className="loc-tete-ligne">
        <div className={actionTitre !== undefined ? 'loc-tete-bloc' : undefined}>
          {actionTitre === undefined ? h2 : <div className="loc-titre-ligne">{h2}<div className="loc-titre-action">{actionTitre}</div></div>}
          {sous !== undefined && <p className="loc-sous">{sous}</p>}
        </div>
        {actions !== undefined && <div className="loc-actions">{actions}</div>}
      </div>
    </header>
  );
}

export function EtatLecture({ etat }: { etat: Chargement<unknown> }) {
  if (etat.etat === 'charge') return <p className="gst-info" role="status">Chargement…</p>;
  if (etat.etat === 'erreur') return <p className="gst-erreur" role="alert">{etat.message}</p>;
  return null;
}

export const CSS_LOCATION_ECRANS = `
.loc-page{display:flex;flex-direction:column;gap:16px}
.loc-retour{margin:0 0 6px}
.loc-tete-ligne{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:flex-start}
.loc-titre{margin:0;font-size:1.3rem;font-weight:800}
.loc-sous{margin:4px 0 0;color:var(--color-svv-muted)}
.loc-tete-bloc{flex:1 1 100%;min-width:0}
.loc-titre-ligne{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}
.loc-titre-action{margin-left:auto}
@media (max-width:640px){.loc-titre-action{flex:1 1 100%;margin-left:0}.loc-titre-ligne + .loc-sous{margin-top:10px}}
.loc-actions{display:flex;flex-wrap:wrap;gap:8px}
.loc-bloc{border:1px solid var(--color-svv-line);border-radius:14px;padding:14px 16px;background:var(--color-svv-surface)}
.loc-bloc h3{margin:0 0 10px;font-size:1rem}
.loc-grille{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px 14px}
.loc-champ{display:flex;flex-direction:column;gap:4px;font-size:.85rem;color:var(--color-svv-muted)}
.loc-champ input,.loc-champ select{min-width:0;max-width:100%;min-height:44px;border:1px solid var(--color-svv-line);border-radius:9px;padding:0 10px;font:inherit;color:var(--color-svv-ink);background:var(--color-svv-surface)}
.loc-boutons{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:10px}
/* 🔴 (Arno, 05/12/2026) iPhone : un champ de date tient dans sa colonne (largeur 100 %, largeur minimale nulle, apparence neutre) */
.loc-champ input[type="date"]{-webkit-appearance:none;appearance:none;display:block;width:100%;min-width:0;box-sizing:border-box;line-height:42px}
.loc-champ input[type="date"]::-webkit-date-and-time-value{text-align:left}
/* 🔴 (Arno, 05/12/2026) des champs côte à côte (bloc 6, copropriété) : intitulés sur la même rangée (alignés en bas), contrôles sur la même rangée */
@supports (grid-template-rows:subgrid){
  .loc-ample .loc-grille.loc-grille--debut > .loc-champ,.loc-ample .loc-grille.loc-grille--copro > .loc-champ{display:grid;grid-row:span 4;grid-template-rows:subgrid;row-gap:4px;align-items:end;align-content:start}
}
.loc-actions .svv-btn,.loc-boutons .svv-btn,.loc-alerte .svv-btn{width:auto}
/* Bouton rouge plein : texte en couleur de SURFACE (convention de la Gestion, cf. .hdb-petit--actif) — blanc en Clair, encre
   sombre sur le rouge clair du thème Sombre (≈ 5,8:1, contre 2,78:1 pour du blanc). Limité à la tuile Location. */
.loc-page .svv-btn-primary{color:var(--color-svv-surface)}
.loc-select{min-height:44px;border:1px solid var(--color-svv-line);border-radius:9px;padding:0 10px;font:inherit;color:var(--color-svv-ink);background:var(--color-svv-surface);max-width:100%}
.loc-liste{list-style:none;margin:0;padding:0}
.loc-liste > li{display:flex;flex-wrap:wrap;gap:6px 12px;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--color-svv-line)}
.loc-liste > li:last-child{border-bottom:0}
.loc-liste a{font-weight:600}
.loc-muet{color:var(--color-svv-muted);font-size:.88rem}
.loc-pastille{display:inline-block;border-radius:999px;padding:1px 9px;font-size:.75rem;font-weight:700;background:var(--color-svv-field);color:var(--color-svv-muted)}
.loc-pastille--vert{background:var(--color-svv-green-soft);color:var(--color-svv-green-ink)}
.loc-pastille--violet{background:var(--color-svv-violet-soft);color:var(--color-svv-violet)}
.loc-pastille--bleu{background:var(--color-svv-blue-soft);color:var(--color-svv-blue)}
.loc-arbre{list-style:none;margin:0;padding:0}
.loc-arbre > li{border:1px solid var(--color-svv-line);border-radius:10px;padding:10px 12px;margin:0 0 8px;display:flex;flex-wrap:wrap;gap:6px 12px;justify-content:space-between;align-items:center}
.loc-arbre > li.loc-enfant{margin-left:28px;position:relative}
.loc-arbre > li.loc-enfant::before{content:"";position:absolute;left:-18px;top:-9px;bottom:50%;width:14px;border-left:2px solid var(--color-svv-line);border-bottom:2px solid var(--color-svv-line);border-bottom-left-radius:6px}
.loc-onglets{display:flex;gap:4px;border-bottom:1px solid var(--color-svv-line);margin:0 0 8px;flex-wrap:wrap}
.loc-onglets button{border:0;background:transparent;padding:10px 14px;min-height:44px;font:inherit;font-weight:700;color:var(--color-svv-muted);cursor:pointer}
.loc-onglets button[aria-selected="true"]{color:var(--color-svv-red);border-bottom:3px solid var(--color-svv-red)}
.loc-recherche{display:flex;gap:8px;align-items:center;border:2px solid var(--color-svv-ink);border-radius:12px;padding:4px 6px 4px 14px;background:var(--color-svv-surface)}
.loc-recherche input{flex:1;border:0;min-height:44px;font:inherit;font-size:1rem;--svv-champ-taille:1rem;background:transparent;color:var(--color-svv-ink);outline:none}
.loc-alerte{border-radius:10px;padding:10px 12px;background:var(--color-svv-blue-soft);color:var(--color-svv-blue);font-size:.92rem}
.loc-alerte a{color:inherit}
.loc-alerte--orange{background:var(--color-svv-amber-soft);color:var(--color-svv-amber)}
/* Arno (21/10/2026) : un enregistrement reussi, dit sur la page une fois la modale fermee. */
.loc-alerte--verte{background:var(--color-svv-green-soft);color:var(--color-svv-green-ink)}
.loc-cartes{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(300px,100%),1fr));gap:12px}
/* La carte commune de la Gestion se cale sur la largeur de l'ÉCRAN ; dans un bloc de la Location, sur celle de sa colonne. */
.loc-cartes .cp-carte{width:auto;max-width:100%;min-width:0}
.loc-recherche--large{border-width:2px;padding:6px 8px 6px 16px}
.loc-recherche--large input{font-size:1.08rem;--svv-champ-taille:1.08rem;min-height:48px}
.loc-groupes{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:12px 20px}
.loc-groupe h3{margin:0 0 4px;font-size:.95rem}
/* Les 3 grosses cases : le style des tuiles de l'accueil admin (GrilleModules : fond champ, bordure ligne, radius 14), en plus grand. */
.loc-cases{list-style:none;margin:0;padding:0;display:grid;gap:14px;grid-template-columns:repeat(3,minmax(0,1fr))}
.loc-case{display:flex;flex-direction:column;gap:8px;height:100%;box-sizing:border-box;min-height:9rem;background:var(--color-svv-field);border:1px solid var(--color-svv-line);border-radius:14px;padding:20px 22px;text-decoration:none}
.loc-case:hover{border-color:var(--color-svv-line-strong-hover)}
.loc-case:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.loc-case-titre{font-weight:800;font-size:1.12rem;color:var(--color-svv-ink)}
.loc-case-phrase{font-size:.9rem;color:var(--color-svv-muted)}
.loc-cases--accueil .loc-case{min-height:18rem;padding:28px 30px;gap:14px;border-radius:20px}
.loc-cases--deux{grid-template-columns:repeat(2,minmax(0,1fr))}
.loc-case--bouton{width:100%;font:inherit;color:inherit;text-align:left;cursor:pointer}
.loc-orange{color:var(--color-svv-amber);font-weight:800}
.loc-cases--accueil .loc-case-titre{font-size:1.5rem;line-height:1.25}
.loc-case-ligne{display:block}
/* Arno (17/10/2026) — LA ZONE DE RÉSULTATS RÉSERVÉE : toujours là, hauteur FIXE (celle d'une zone à un résultat, mesurée
   101 px au bureau et 128 px au téléphone avant ce lot) ; les 3 cases ne bougent jamais. Trop de résultats : on défile dans
   le PANNEAU (.loc-panneau), jamais dans l'espace réservé.
   🔴 Arno (11/11/2026) — L'ESPACE RÉSERVÉ NE CAPTE JAMAIS LA MOLETTE : il n'est qu'une hauteur. Avant, overflow-y:auto +
   overscroll-behavior:contain en faisaient une zone de défilement VIDE (rien à faire défiler) qui retenait la molette : la
   page ne défilait plus le pointeur au-dessus de l'espace sous la recherche, ni de celui sous les trois cartes. Ni l'un ni
   l'autre ne revient ici (épreuve : defilementZonesVides.test.tsx). */
.loc-zone-resultats{box-sizing:border-box;height:101px;flex:0 0 auto}
.loc-zone-resultats--vide{border:0;background:transparent;padding:0}
/* L'EFFET 3D des 3 grosses cases : soulèvement + petit agrandissement + ombre forte et diffuse, ~200 ms ; au survol (souris
   seulement — rien sur un écran tactile) et au focus clavier. Ombre en couleurs du thème : sombre en Clair ; en Sombre, un
   halo clair (une ombre noire ne se verrait pas sur le fond le plus sombre du thème). */
.loc-cases--accueil,.loc-gros-boutons--3d{--loc-ombre-case:0 22px 44px -12px color-mix(in srgb, var(--color-svv-ink) 38%, transparent),0 8px 16px -8px color-mix(in srgb, var(--color-svv-ink) 22%, transparent)}
.svv-adm-root[data-theme='dark'] .loc-cases--accueil,.svv-adm-root[data-theme='dark'] .loc-gros-boutons--3d{--loc-ombre-case:0 22px 48px -10px color-mix(in srgb, var(--color-svv-line-strong-hover) 55%, transparent),0 0 0 1px var(--color-svv-line-strong-hover)}
@media (prefers-color-scheme: dark){ .svv-adm-root[data-theme='system'] .loc-cases--accueil,.svv-adm-root[data-theme='system'] .loc-gros-boutons--3d{--loc-ombre-case:0 22px 48px -10px color-mix(in srgb, var(--color-svv-line-strong-hover) 55%, transparent),0 0 0 1px var(--color-svv-line-strong-hover)} }
/* Le MÊME effet sur les 3 cases de l'accueil ET sur les 2 gros boutons de l'écran ① (Arno, 17/10/2026). */
.loc-cases--accueil .loc-case,.loc-gros-boutons--3d .loc-gros-bouton{transition:transform .2s ease,box-shadow .2s ease,border-color .2s ease}
.loc-cases--accueil .loc-case:focus-visible,.loc-gros-boutons--3d .loc-gros-bouton:focus-visible{transform:translateY(-6px) scale(1.02);box-shadow:var(--loc-ombre-case);border-color:var(--color-svv-line-strong-hover)}
@media (hover:hover) and (pointer:fine){
  .loc-cases--accueil .loc-case:hover,.loc-gros-boutons--3d .loc-gros-bouton:hover{transform:translateY(-6px) scale(1.02);box-shadow:var(--loc-ombre-case);border-color:var(--color-svv-line-strong-hover)}
}
@media (prefers-reduced-motion:reduce){ .loc-cases--accueil .loc-case,.loc-gros-boutons--3d .loc-gros-bouton{transition:none} .loc-cases--accueil .loc-case:hover,.loc-cases--accueil .loc-case:focus-visible,.loc-gros-boutons--3d .loc-gros-bouton:hover,.loc-gros-boutons--3d .loc-gros-bouton:focus-visible{transform:none} }
.loc-tete-comme-accueil.svv-page-head{margin:0}
.loc-cases--accueil .loc-case-phrase{font-size:1rem;line-height:1.5}
.loc-bascule{display:inline-flex;border:1px solid var(--color-svv-line-strong);border-radius:10px;overflow:hidden}
.loc-bascule button{border:0;background:var(--color-svv-surface);color:var(--color-svv-ink);padding:0 14px;min-height:44px;font:inherit;font-weight:600;cursor:pointer}
.loc-bascule button + button{border-left:1px solid var(--color-svv-line-strong)}
.loc-bascule button[aria-pressed="true"]{background:var(--color-svv-red);color:var(--color-svv-surface)}
/* Arno (21/10/2026) — TEXTE CENTRÉ, même sur deux lignes (un long libellé au téléphone) : la coche est
   posée EN ABSOLU dans une marge intérieure SYMÉTRIQUE (même place à gauche et à droite) ; visible au choix, la largeur ne
   change pas au clic. */
.loc-bascule button[aria-pressed]{position:relative;padding:0 calc(14px + 1em)}
.loc-bascule button[aria-pressed]::before{content:"✓";position:absolute;left:14px;top:50%;transform:translateY(-50%);visibility:hidden}
.loc-bascule button[aria-pressed="true"]::before{visibility:visible}
.loc-sortie{border-radius:10px;padding:10px 12px;background:var(--color-svv-amber-soft);color:var(--color-svv-amber);display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between}
.loc-confirmation{border:1px solid var(--color-svv-line-strong);border-radius:10px;padding:12px;background:var(--color-svv-field);color:var(--color-svv-ink)}
.loc-choix{list-style:none;margin:6px 0 0;padding:0;border:1px solid var(--color-svv-line);border-radius:10px;max-height:16rem;overflow:auto}
.loc-choix button{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 10px;width:100%;text-align:left;border:0;border-bottom:1px solid var(--color-svv-line);background:var(--color-svv-surface);color:var(--color-svv-ink);padding:10px 12px;min-height:44px;font:inherit;cursor:pointer}
.loc-choix button[aria-pressed="true"]{background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);font-weight:700}
@media (max-width:760px){ .loc-cases{grid-template-columns:1fr} .loc-zone-resultats{height:128px} }
@media (max-width:640px){ .loc-arbre > li.loc-enfant{margin-left:16px} }
`;

/**
 * ══ LES ÉCRANS DE CRÉATION (Arno, 17/10/2026) — « AÉRÉ, inspiration légèrement playschool mais pro : grosses cases, gros
 * boutons, gros champs de saisie, coins arrondis, espacements larges, une section = une grande carte. » ══════════════════
 * Uniquement les variables du thème (Clair / Sombre / Système), comme tout le reste de la tuile. Portée : `.loc-ample`.
 */
/**
 * Les boutons de choix en pilule (`Pilules`, `.loc-pilules`) : leur seule feuille de style, partagée par les écrans de la
 * Location (dans `CSS_LOCATION_CREATION`) et par la fiche locataire de la Gestion (formulaire « Modifier » des conditions
 * d'entrée — Arno, 21/10/2026), sans le reste des règles de création.
 */
export const CSS_PILULES = `
.loc-pilules{display:flex;flex-wrap:wrap;gap:10px}
.loc-pilules button{min-height:54px;padding:0 22px;border-radius:999px;border:2px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-size:1.05rem;font-weight:700;cursor:pointer}
.loc-pilules button[aria-pressed="true"]{background:var(--color-svv-red);border-color:var(--color-svv-red);color:var(--color-svv-surface)}
/* Arno (20/10/2026) : la place de la coche est RÉSERVÉE dans tout bouton à choix — la sélection ne fait plus passer le
   bouton à la ligne ; la coche n'apparaît (visible) que sur le choix retenu. */
.loc-pilules button[aria-pressed]::before{content:"✓ ";visibility:hidden}
.loc-pilules button[aria-pressed="true"]::before{visibility:visible}
/* Arno (21/10/2026) — LE TEXTE CENTRÉ, sélectionné ou non : la place de la coche est réservée À GAUCHE (visible au choix)
   ET la même place À DROITE (toujours invisible). Écarts gauche et droit égaux ; aucune largeur ne change au clic. */
.loc-pilules button[aria-pressed]::after{content:" ✓";visibility:hidden}
.loc-pilules button:focus-visible{outline:3px solid var(--color-svv-red);outline-offset:2px}
/* Arno (23/10/2026) — les 4 JOURS DE PRÉLÈVEMENT sur UNE ligne, quelle que soit la largeur (390 px compris) : largeur égale, texte
   qui suit la largeur de la ligne (cqi), 44 px de haut (jamais sous 40). Même pilule, même rouge, même coche ; la coche de fin,
   invisible et seulement là pour centrer, est retirée pour gagner la place. */
.loc-pilules--jour{flex-wrap:nowrap;gap:4px;container-type:inline-size;width:100%}
.loc-pilules--jour button{flex:1 1 0;min-width:0;min-height:44px;padding:0 2px;white-space:nowrap;font-size:clamp(.72rem,4.2cqi,1.05rem)}
.loc-pilules--jour button[aria-pressed]::after{content:none}
`;

export const CSS_LOCATION_CREATION = `
.loc-ample{gap:26px}
.loc-ample .loc-titre{font-size:1.7rem}
.loc-ample .loc-sous{font-size:1.02rem}
.loc-gros-boutons{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
/* Écran ① (Arno, 18/10/2026) : TROIS grosses cases côte à côte — « Supprimer un propriétaire », « Créer… », « Ajouter un bien ». */
.loc-gros-boutons--trois{grid-template-columns:repeat(3,minmax(0,1fr))}
.loc-gros-bouton{display:flex;flex-direction:column;justify-content:center;gap:10px;box-sizing:border-box;height:100%;min-height:9.5rem;padding:26px 30px;border-radius:24px;border:2px solid var(--color-svv-line-strong);background:var(--color-svv-field);color:var(--color-svv-ink);text-decoration:none;font-size:1.45rem;font-weight:800;line-height:1.2;cursor:pointer;text-align:left;font-family:inherit;width:100%}
.loc-gros-bouton:hover{border-color:var(--color-svv-ink)}
.loc-gros-bouton:focus-visible{outline:3px solid var(--color-svv-red);outline-offset:3px}
.loc-gros-bouton small{font-size:1rem;font-weight:500;color:var(--color-svv-muted);line-height:1.45}
.loc-gros-bouton--plein{background:var(--color-svv-red);border-color:var(--color-svv-red);color:var(--color-svv-surface)}
.loc-gros-bouton--plein small{color:var(--color-svv-surface)}
.loc-gros-bouton--plein:hover{border-color:var(--color-svv-ink)}
.loc-gros-bouton:disabled{opacity:.55;cursor:not-allowed}
.loc-gros-bouton--centre{align-items:center;text-align:center}
.loc-oui-non .loc-gros-bouton{min-height:7rem;font-size:1.6rem}
.loc-gros-bouton[aria-pressed="true"]{background:var(--color-svv-red);border-color:var(--color-svv-red);color:var(--color-svv-surface);box-shadow:0 0 0 4px var(--color-svv-red-soft)}
.loc-gros-bouton .loc-legende-bouton{font-size:.85rem;font-weight:500;line-height:1.3;margin-top:-4px;color:var(--color-svv-muted)}
.loc-gros-bouton[aria-pressed="true"] .loc-legende-bouton{color:var(--color-svv-surface)}
/* Le « Enregistrer » des cartes de contact (composant de la Gestion, inchangé là-bas) : ICI un vrai bouton, même taille
   que « Annuler », couleur du bouton principal du thème (Arno, 17/10/2026). */
.loc-ample .cp-form-boutons{flex-wrap:nowrap}
.loc-ample .cp-form-boutons .cp-bouton{flex:1 1 0;width:auto;min-height:52px;border-radius:14px}
.loc-ample .cp-form-boutons button[type="submit"]{background:var(--color-svv-red);border:1px solid var(--color-svv-red);color:var(--color-svv-surface)}
.loc-ample .cp-form-boutons button[type="submit"]:disabled{background:var(--color-svv-field);border-color:var(--color-svv-line);color:var(--color-svv-muted)}
.loc-section{border:1px solid var(--color-svv-line);border-radius:26px;padding:28px 30px;background:var(--color-svv-surface);display:flex;flex-direction:column;gap:18px}
.loc-section > h3{margin:0;font-size:1.35rem;font-weight:800;display:flex;align-items:center;gap:14px;color:var(--color-svv-ink)}
/* (29/11/2026, décision (a)) le titre a deja son ecart (14 px) : la pastille partagee n y ajoute pas sa marge */
.loc-section > h3 > .pastille-bloc{margin-right:0}
/* (Arno, 29/11/2026, décision (a)) le rond gris « .loc-num » est remplacé partout par la pastille partagée (_composants/PastilleBloc, .pastille-bloc dans globals.css) */
.loc-section-phrase{margin:-8px 0 0;color:var(--color-svv-muted);font-size:1rem}
.loc-sous-section{display:flex;flex-direction:column;gap:14px;padding-top:6px}
.loc-sous-section > h4{margin:0;font-size:1.08rem;font-weight:700;color:var(--color-svv-ink)}
.loc-sous-section > h4.loc-sous-titre-acces{font-size:.95rem;font-weight:700;color:var(--color-svv-muted);margin-bottom:-6px}
.loc-ample .loc-grille{grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:18px 22px}
.loc-ample .loc-champ{font-size:1rem;gap:8px;color:var(--color-svv-ink);font-weight:600}
.loc-ample .loc-champ input,.loc-ample .loc-champ select,.loc-ample .loc-champ textarea{min-height:58px;font-size:1.1rem;--svv-champ-taille:1.1rem;font-weight:400;border-radius:16px;border:2px solid var(--color-svv-line);padding:0 16px;background:var(--color-svv-surface);color:var(--color-svv-ink);font-family:inherit;box-sizing:border-box;width:100%}
.loc-ample .loc-champ textarea{padding:14px 16px;min-height:9rem;resize:vertical;line-height:1.5}
.loc-ample .loc-champ input:focus,.loc-ample .loc-champ select:focus,.loc-ample .loc-champ textarea:focus{border-color:var(--color-svv-ink);outline:none}
/* Arno (24/10/2026) — la liste verte (ListeChoix) a l'allure des grands champs des écrans « amples ». */
.loc-ample .loc-champ .lch-champ{min-height:58px;font-size:1.1rem;border-radius:16px;border:2px solid var(--color-svv-line);padding:0 16px}
.loc-oblig{color:var(--color-svv-red)}
.loc-manque{color:var(--color-svv-red);font-size:.95rem;font-weight:600;margin:0}
/* 🔴 (Arno, 04/12/2026) le liseré d'alerte d'un champ obligatoire manquant : la surface Carrez/Boutin, les blocs Copropriété / Paiement des charges */
.loc-champ--manque input{border-color:var(--color-svv-red);box-shadow:0 0 0 1px var(--color-svv-red)}
/* son message se pose SOUS le champ sans décaler la rangée (comme l'aide « balcon, terrasse, jardin ») ; au téléphone (une colonne), dans le flux */
.loc-ample .loc-champ--manque > .loc-manque{position:absolute;top:100%;left:0;margin-top:4px;white-space:nowrap}
@media (max-width:560px){ .loc-ample .loc-champ--manque > .loc-manque{position:static;white-space:normal;margin-top:2px} }
.loc-charges-bloc.loc-charges-bloc--manque{border-color:var(--color-svv-red)}
.loc-ample .svv-btn{min-height:52px;border-radius:16px;font-size:1.02rem;padding:0 22px}
${CSS_PILULES}.loc-puces{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:12px}
.loc-puce{display:inline-flex;align-items:center;gap:12px;border-radius:999px;padding:8px 8px 8px 20px;background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);font-size:1.05rem;font-weight:700;border:2px solid var(--color-svv-green-ink)}
.loc-puce small{font-weight:500;font-size:.9rem}
.loc-puce button{width:40px;height:40px;border-radius:999px;border:0;background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-size:1.1rem;font-weight:800;cursor:pointer}
.loc-ample .loc-recherche{border-radius:18px;padding:6px 10px 6px 18px}
.loc-ample .loc-recherche input{min-height:54px;font-size:1.1rem;--svv-champ-taille:1.1rem}
.loc-ample .loc-choix{border-radius:16px}
.loc-ample .loc-choix button{min-height:58px;font-size:1.05rem;padding:12px 18px}
.loc-annexes{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:14px}
.loc-annexes > li{border:2px solid var(--color-svv-line);border-radius:20px;padding:18px 20px;background:var(--color-svv-field)}
.loc-annexes > li.loc-racine{background:var(--color-svv-surface);font-weight:700;font-size:1.05rem}
.loc-annexes > li.loc-enfant{margin-left:34px;position:relative}
.loc-annexes > li.loc-enfant::before{content:"";position:absolute;left:-24px;top:-16px;bottom:50%;width:18px;border-left:3px solid var(--color-svv-line-strong);border-bottom:3px solid var(--color-svv-line-strong);border-bottom-left-radius:10px}
.loc-annexes .loc-annexe-tete{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin:0 0 12px;font-weight:800;font-size:1.08rem;color:var(--color-svv-ink)}
.loc-collant{position:sticky;bottom:0;z-index:5;display:flex;flex-wrap:wrap;gap:12px 16px;justify-content:flex-end;align-items:center;padding:16px 18px;margin:0 -2px;border:1px solid var(--color-svv-line);border-radius:22px;background:var(--color-svv-surface)}
.loc-collant .loc-manques{flex:1 1 16rem;margin:0;color:var(--color-svv-muted);font-size:.98rem}
/* Un refus dans la barre du bas n'est plus du gris discret : il est en rouge, en gras (Arno, 21/10/2026 — plus d'echec silencieux). */
.loc-collant .loc-manques.loc-manques--refus{color:var(--color-svv-red);font-weight:700}
.loc-collant .svv-btn{width:auto}
.loc-collant .svv-btn-primary{min-height:60px;font-size:1.15rem;padding:0 32px}
.loc-annexe-tete .svv-btn{width:auto}
/* Bloc 6 : libellés et champs alignés EN HAUT (une légende sous un champ ne décale plus ses voisins). */
.loc-ample .loc-grille.loc-grille--debut{align-items:start}
/* Bloc 4 (Arno, 21/10/2026) : N° de lot et ID fiscal côte à côte, même largeur ; le syndic (pleine largeur) dessous. */
.loc-ample .loc-grille.loc-grille--copro{grid-template-columns:repeat(2,minmax(0,1fr))}
/* 🔴 Arno (25/10/2026) — le bloc 1 en RANGÉE QUI DÉFILE (Rangee : accroche douce, fondu à droite, flèches seulement s'il reste du contenu).
   Chaque carte fait 90 % de la colonne d'avant (une colonne sous 780 px de large, deux au-delà, écart 20 px) : à 1200 px, deux cartes
   et le DÉBUT de la 3ᵉ, coupée par le bord ; à 600 px, une carte et le début de la suivante. Le contenu des cartes ne change pas. */
.loc-cartes-creation{container-type:inline-size;gap:20px;align-items:flex-start}
.loc-cartes-creation>*{flex:0 0 calc(100cqw * .9);min-width:0;box-sizing:border-box}
@container (min-width:780px){ .loc-cartes-creation>*{flex-basis:calc((100cqw - 20px) / 2 * .9)} }
.loc-cartes-creation .cp-carte{width:auto;max-width:100%;min-width:0;border-radius:22px;padding:20px}
.loc-ample .cp-saisie{min-height:52px;font-size:1.05rem;--svv-champ-taille:1.05rem;border-radius:12px}
.loc-ample .cp-form-titre{font-size:1.15rem}
/* Arno (17/10/2026) — les champs d'une même ligne ALIGNÉS au même niveau : libellés courts, et si l'un passe sur deux
   lignes, les champs restent alignés EN BAS ; l'aide (« balcon, terrasse, jardin ») se pose SOUS le champ sans le décaler. */
.loc-ample .loc-grille{align-items:end;row-gap:30px}
/* 🔴 Arno (18/11/2026) — la rangée « Bâtiment / cage d'escalier — Étage — N° de porte » : titres et champs toujours à la même hauteur (alignés en haut,
   quoi que la case Bâtiment affiche sous son champ) ; ses légendes dans la ligne pleine largeur dessous (vide : aucune place) ; au téléphone, champs
   empilés, la ligne vient juste sous le champ Bâtiment. */
.loc-grille[data-ligne-situation]{align-items:start}
.loc-legendes-ligne{grid-column:1/-1;display:flex;flex-direction:column;gap:4px;min-width:0}
.loc-ample .loc-legendes-ligne{margin-top:-18px}
.loc-legendes-ligne:empty{display:none}
.loc-legendes-ligne > p{margin:0;overflow-wrap:anywhere}
@media (max-width:560px){ .loc-grille[data-ligne-situation] > *{order:3} .loc-grille[data-ligne-situation] > [data-cbc]{order:1} .loc-grille[data-ligne-situation] > .loc-legendes-ligne{order:2;margin-top:-12px} }
/* 🔴🔴 Arno (05/12/2026) — « Bâtiment / cage d'escalier », « Étage » et « N° de porte » : les CHAMPS sur la MÊME ligne. ① La colonne « N° de porte » est
   plus large (son libellé, gardé tel quel, tient sur une ligne quand la place le permet) — trois colonnes, la 3ᵉ à 1,5 part, dès que la rangée a 760 px ;
   « Étage » jamais sous 280 px (son champ, ▼ ▲ et RDC), « Bâtiment » jamais sous 200 px.
   ② Sinon (libellé sur deux lignes), chaque case se cale sur DEUX rangées partagées (subgrid) : la rangée des libellés, alignés EN BAS, puis celle des
   champs, alignés EN HAUT — ce que la case Bâtiment montre sous son champ (« Ajouter un bâtiment », un message) ne décale plus rien. Au téléphone
   (une colonne), rien ne change : même écart libellé–champ (8 px, celui de .loc-ample .loc-champ). */
.loc-sous-section[data-situation-acces]{container-type:inline-size}
@container (min-width:760px){ .loc-grille[data-ligne-situation]:has(> [data-cbc]){grid-template-columns:minmax(200px,1fr) minmax(280px,1fr) minmax(220px,1.5fr)} }
@supports (grid-template-rows:subgrid){
  .loc-grille[data-ligne-situation] > .loc-champ:not(.loc-pleine){display:grid;grid-row:span 2;grid-template-rows:subgrid;row-gap:4px;align-items:end}
  .loc-ample .loc-grille[data-ligne-situation] > .loc-champ:not(.loc-pleine){row-gap:8px}
  /* le libellé (texte nu d'un <label>, ou le <span> de la case Bâtiment) en bas de sa rangée ; le champ et ce qui le suit en haut de la sienne */
  .loc-grille[data-ligne-situation] > .loc-champ:not(.loc-pleine) > *{align-self:start}
  .loc-grille[data-ligne-situation] > .loc-champ[data-cbc] > span:first-child{align-self:end}
}
.loc-ample .loc-champ{position:relative}
.loc-aide{position:absolute;top:100%;left:0;margin-top:4px;font-size:.82rem;font-weight:400;color:var(--color-svv-muted);white-space:nowrap}
/* Une aide en phrase (dernière AG) : dans le flux, elle passe à la ligne — jamais de débordement au téléphone. */
.loc-aide--long{position:static;white-space:normal;margin-top:2px}
/* Un avertissement discret, NON bloquant, sous un champ (ex. l'ID fiscal qui ne compte pas 12 chiffres — Arno, 21/10/2026). */
.loc-aide--avert{color:var(--color-svv-amber);font-weight:600}
/* Bloc 6 : DPE et assurance PNO — voir CSS_DPE_PNO (BlocDpe.tsx), rangées partagées (Arno, 18/10/2026). */
/* Le rappel des propriétaires rattachés d'office (création propriétaire → bien dans la continuité). */
.loc-rappel-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px;color:var(--color-svv-ink)}
.loc-rappel-liste li{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.loc-pleine{grid-column:1 / -1}
.loc-familles{grid-template-columns:repeat(3,minmax(0,1fr))}
.loc-familles .loc-gros-bouton{min-height:6.5rem;font-size:1.45rem}
/* 🔴 (Arno, 17/11/2026 : « bloc « Accès » : bien aligner tous les champs à la verticale ») : une colonne d'intitulés de même largeur ; les boutons Oui / Non et le bloc des digicodes commencent au MÊME bord gauche ;
   au téléphone, l'intitulé au-dessus et tout au même bord gauche */
.loc-acces{--acces-mot:8.5rem;--acces-ecart:12px;display:flex;flex-direction:column;align-items:stretch;gap:16px}
.loc-acces-bloc{display:flex;flex-wrap:wrap;align-items:center;gap:var(--acces-ecart)}
.loc-acces > .loc-acces-bloc[data-digicode-oui-non]{flex-basis:auto}
.loc-acces-mot{flex:0 0 var(--acces-mot);font-weight:700;font-size:1.02rem;color:var(--color-svv-ink)}
.loc-acces-digicodes{flex-direction:column;align-items:stretch;min-width:0;padding-left:calc(var(--acces-mot) + var(--acces-ecart))}
@media (max-width:640px){
  .loc-acces-bloc{flex-direction:column;align-items:flex-start;gap:8px}
  .loc-acces-mot{flex:0 0 auto}
  .loc-acces-digicodes{padding-left:0}
}
.loc-acces-code{flex:1 1 16rem}
.loc-annexe-adresse{margin:0 0 12px}
.loc-annexe-parking{display:flex;flex-direction:column;gap:10px;margin:0 0 14px}
.loc-puce--contact{background:var(--color-svv-field);color:var(--color-svv-ink);border-color:var(--color-svv-line-strong)}
.loc-carte-badge{margin:0 0 8px}
.loc-recap--contact{border-color:var(--color-svv-line-strong);background:var(--color-svv-field);color:var(--color-svv-ink)}
.loc-ample .cp-champ--en-avant .cp-saisie{border-color:var(--color-svv-ink)}
[data-qualite-menu]{gap:.35rem}
.cp-aide-qualite{font-size:.8rem;color:var(--color-svv-muted)}
/* Arno (17/10/2026) — LE SYNDIC DU BIEN : libellé, loupe, « + » rouge cerclé de rouge ; suggestions ; contacts du cabinet. */
.loc-syndic{display:flex;flex-direction:column;gap:12px}
.loc-syndic-tete{display:flex;flex-wrap:wrap;align-items:center;gap:12px}
.loc-syndic-choisir{min-height:46px;white-space:normal;text-align:center}
.loc-retrait-syndic-voile{position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;padding:16px;background:color-mix(in srgb, var(--color-svv-ink) 45%, transparent)}
.loc-retrait-syndic{width:min(440px,100%);box-sizing:border-box;padding:18px;border-radius:16px;background:var(--color-svv-surface);color:var(--color-svv-ink);border:1px solid var(--color-svv-line);box-shadow:0 18px 48px color-mix(in srgb, var(--color-svv-ink) 25%, transparent)}
.loc-retrait-syndic-titre{margin:0 0 6px;font-weight:800;font-size:1.05rem}
.loc-retrait-syndic-texte{margin:0 0 14px}
.loc-retrait-syndic-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px}
.loc-retrait-syndic .svv-btn-primary{color:var(--color-svv-surface)}
@media (max-width:480px){.loc-retrait-syndic-actions > *{flex:1 1 100%}}
.loc-syndic-mot{font-weight:700;font-size:1rem;color:var(--color-svv-ink)}
.loc-picto{display:inline-flex;align-items:center;justify-content:center;width:46px;height:46px;border-radius:999px;border:2px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-size:1.6rem;font-weight:800;line-height:1;cursor:pointer}
.loc-picto--plus{border-color:var(--color-svv-red);color:var(--color-svv-red)}
.loc-picto:disabled{opacity:.45;cursor:not-allowed}
.loc-picto:focus-visible{outline:3px solid var(--color-svv-red);outline-offset:2px}
.loc-syndic-suggestions{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.loc-syndic-suggestions li{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 14px}
.loc-syndic-suggestions .svv-btn{width:auto}
/* Le syndic choisi : le ROSE du syndic de la Gestion (mêmes variables, Clair comme Sombre) — plus aucun bleu (Arno). */
/* (Arno, 29/11/2026, 15h31, point 4) le fond rose et sa bordure : la classe partagee .trame-syndic (globals.css) */
.loc-syndic-choisi{display:flex;flex-direction:column;gap:10px;border-radius:18px;padding:16px 18px}
.loc-syndic-nom strong{color:var(--color-svv-syndic-texte)}
/* (Arno, 29/11/2026, 16h49, point 3) le nom du syndic, un lien (ouvre sa fiche en fenetre) */
.loc-syndic-lien{border:0;background:none;padding:0;margin:0;font:inherit;color:inherit;cursor:pointer;text-align:left;min-height:44px}
.loc-syndic-lien strong{text-decoration:underline;text-underline-offset:3px}
.loc-syndic-nom{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin:0;font-size:1.08rem}
.loc-syndic-nom .svv-btn{width:auto}
/* (Arno, 29/11/2026, 15h31, point 4) « Retirer le syndic » sur la ligne du nom, a droite ; ecran etroit : dessous, pleine largeur */
.loc-syndic-nom > [data-retirer-syndic]{margin-left:auto}
@media (max-width: 600px){.loc-syndic-nom > [data-retirer-syndic]{flex:1 1 100%;width:100%;margin-left:0}}
.loc-syndic-contacts{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.loc-syndic-contacts label{display:flex;gap:10px;align-items:flex-start;cursor:pointer;color:var(--color-svv-ink)}
.loc-syndic-contacts input{width:20px;height:20px;margin-top:2px;accent-color:var(--color-svv-red)}
.loc-ajouter-contact-syndic{align-self:flex-start;border:2px dashed var(--color-svv-line-strong);border-radius:14px;background:transparent;color:var(--color-svv-ink);font:inherit;font-weight:800;padding:10px 16px;min-height:46px;cursor:pointer}
.loc-syndic-ajout{display:flex;flex-direction:column;gap:12px;border-top:1px solid var(--color-svv-line);padding-top:12px}
.loc-code-digicode{display:inline-flex;align-items:center;gap:10px;font-weight:700;color:var(--color-svv-ink)}
.loc-code-digicode input{width:9rem;min-height:54px;font-size:1.1rem;--svv-champ-taille:1.1rem;border-radius:16px;border:2px solid var(--color-svv-line);padding:0 14px;background:var(--color-svv-surface);color:var(--color-svv-ink);font-family:inherit;box-sizing:border-box}
.loc-code-digicode input:disabled{background:var(--color-svv-field);color:var(--color-svv-muted);cursor:not-allowed}
.loc-recap{display:flex;flex-direction:column;gap:6px;border:2px solid var(--color-svv-green-ink);border-radius:22px;padding:20px;background:var(--color-svv-green-soft);color:var(--color-svv-green-ink)}
.loc-recap strong{font-size:1.15rem}
.loc-recap .loc-boutons{justify-content:flex-start}
.loc-ajouter-carte{display:flex;align-items:center;justify-content:center;min-height:10rem;border:2px dashed var(--color-svv-line-strong);border-radius:22px;background:transparent;color:var(--color-svv-ink);font:inherit;font-size:1.2rem;font-weight:800;cursor:pointer;width:100%}
.loc-ajouter-carte:hover{border-color:var(--color-svv-ink)}
@media (max-width:760px){
  .loc-gros-boutons{grid-template-columns:1fr}
  .loc-familles{grid-template-columns:1fr}
  .loc-ample .loc-grille.loc-grille--copro{grid-template-columns:1fr}
  .loc-familles .loc-gros-bouton{min-height:5rem}
  .loc-gros-bouton{min-height:7.5rem;font-size:1.25rem;padding:22px}
  .loc-section{padding:20px 18px;border-radius:22px}
  .loc-annexes > li.loc-enfant{margin-left:22px}
  .loc-annexes > li.loc-enfant::before{left:-16px;width:12px}
  .loc-collant{padding:12px 14px;gap:8px 10px}
  .loc-collant .loc-manques{flex-basis:100%;font-size:.9rem}
  .loc-collant .svv-btn-primary{flex:1 1 auto;padding:0 18px}
}
${CSS_LIGNE_MANQUES}`;

/** La carte d'une annexe (formulaire du bien ET fiche commune) : 3 boutons, repli en une ligne, étiquette « Détachée », confirmation. */
export const CSS_ANNEXE_CARTE = `
/* La carte d'une annexe (Arno, 18/10/2026) : Supprimer · Détacher / Rattacher · Fermer / Ouvrir ; repliée = une ligne résumée. */
.loc-annexe-titre{flex:1 1 auto;min-width:0}
.loc-annexe-actions{display:flex;flex-wrap:wrap;gap:8px}
.loc-annexe-actions .svv-btn{width:auto;min-height:44px}
.loc-annexe-resume{flex:1 1 12rem;min-width:0;text-align:left;border:0;background:transparent;padding:6px 0;font:inherit;font-weight:800;color:var(--color-svv-ink);cursor:pointer;overflow-wrap:anywhere}
.loc-annexe-resume:focus-visible{outline:3px solid var(--color-svv-red);outline-offset:2px;border-radius:8px}
.loc-enfant--fermee .loc-annexe-tete{margin-bottom:0}
.loc-etiquette-detachee{display:inline-flex;align-items:center;border-radius:999px;padding:2px 10px;font-size:.78rem;font-weight:800;text-transform:uppercase;letter-spacing:.03em;background:var(--color-svv-amber-soft);color:var(--color-svv-ink);border:1px solid var(--color-svv-amber)}
.loc-confirmer{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:0 0 12px;padding:10px 12px;border-radius:12px;border:2px solid var(--color-svv-red);background:var(--color-svv-surface);color:var(--color-svv-ink);font-weight:700}
.loc-confirmer .svv-btn{width:auto}
.loc-confirmer .svv-btn-primary{color:var(--color-svv-surface)}
.loc-carte-annexe{display:flex;flex-direction:column;gap:10px;margin:8px 0 4px;padding:12px 14px;border:1px solid var(--color-svv-line);border-radius:14px;background:var(--color-svv-field);flex:1 1 100%;box-sizing:border-box;min-width:0;max-width:100%}
.loc-carte-annexe .loc-annexe-tete{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.loc-carte-annexe .svv-btn{width:auto}
.loc-carte-annexe .loc-boutons .svv-btn-primary{color:var(--color-svv-surface)}
`;
