'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Redaction, type BrouillonEcran, type ContexteRedactionEcran } from '../gestion/Redaction';
import type { GroupeSuggestions } from '../../../../lib/gestion/suggestionsBien';
import { ListeChoix } from './ListeChoix';

/**
 * ══ 🔴🔴 LE MODULE « ENVOYER UN MAIL » D'UNE LIGNE DE SUIVI — partagé par « 20 % à restituer » et « Entretiens » (Arno, 01/12/2026) ══════════════════════
 * « RÉUTILISE LES COMPOSANTS PARTAGÉS DU « 20 % À RESTITUER », SANS AUCUNE COPIE ». Le module du 20 % (Arno, 25/11/2026), sorti de son écran : le module
 * d'envoi EXISTANT (`Redaction`, le même que partout), un brouillon par envoi (un modèle peut en ouvrir un PAR LOCATAIRE), le choix du modèle (la liste
 * verte de la Location), le contrôle « un mail par locataire » à l'écran (le serveur le refait), le classement verrouillé sur le bien de la ligne.
 * Ce que chaque suivi apporte : son brouillon neuf, ses modèles et leur texte, sa marque (`normaliser`), son contrôle (`refus`).
 */
export interface MailSuivi { contexte: ContexteRedactionEcran; onGeste?: (message: string, options?: { rechargerTout?: boolean }) => void }

/** 🔴 (Arno, 01/12/2026, 19h09 ; 19h48 : le 20 % aussi) le libellé du sélecteur de modèles, exactement — le même composant pour tous les suivis. */
export const TITRE_BIBLIOTHEQUE = 'Bibliothèque de mails pré-remplis';

export function ModuleMailSuivi({ donnees, mail, fermeture, onFermer, reponse = null, brouillonNeuf, options, choisirModele, aide, refus, lotFiche, verrou,
  filtreSuggestions, normaliser, modeleInitial = null, titreModeles, noteVerrou, legende, onEnvoye }: {
  /** 🔴 (Arno, 01/12/2026, 17h29) la phrase sous « Rattaché » : `null` = aucune (Entretiens) ; absente = celle du 20 % */
  noteVerrou?: string | null;
  /** 🔴🔴 (Arno, 16/12/2026, 11h08) un mail de ce module vient d'être envoyé (la route l'a accepté), en plus de son retrait ; absent : comme avant */
  onEnvoye?: () => void;
  /** les attributs `data-…` du module (les repères des tests) */
  donnees: Record<string, string | number>;
  mail: MailSuivi; fermeture: number; onFermer: () => void;
  /** « Répondre » : le brouillon de réponse (pas de modèle : il remplacerait le message cité) ; absent : un nouveau message */
  reponse?: BrouillonEcran | null;
  brouillonNeuf: () => Promise<BrouillonEcran>;
  /** les modèles proposés (« Message libre » toujours en tête) */
  /** `bloque` + `mention` (🔴 19h09) : un modèle MONTRÉ mais pas choisissable, et pourquoi */
  options: readonly { id: string; libelle: string; groupe?: string; bloque?: boolean; mention?: string; destinataire?: 'proprietaire' | 'locataire';
    /** 🔴 (Arno, 03/12/2026) la pastille de la catégorie du modèle (la couleur du bandeau de l'écran du suivi) */ pastille?: { nom: string; fond: string; bord: string } }[];
  /** 🔴 (Arno, 01/12/2026, 19h48) une légende discrète sous le sélecteur (Entretiens : « rouge : propriétaire · vert : locataire ») */
  legende?: ReactNode;
  /** le modèle choisi → ses brouillons, et le modèle retenu (« '' » : message libre — le suivi peut refuser un modèle devenu sans objet) */
  choisirModele?: (cle: string, base: BrouillonEcran) => Promise<{ modele: string; brouillons: BrouillonEcran[] }>;
  /** les mentions sous le choix du modèle */
  aide?: (modele: string, brouillons: number) => ReactNode;
  refus: (b: BrouillonEcran) => string | null;
  lotFiche: number; verrou: string;
  filtreSuggestions?: (g: readonly GroupeSuggestions[]) => GroupeSuggestions[];
  /** chaque modification du brouillon : la cible (le seul bien de la ligne) et la marque du suivi */
  normaliser: (nouveau: BrouillonEcran, avant: BrouillonEcran) => BrouillonEcran;
  /** 🔴 (lot F2) le modèle choisi d'office à l'ouverture (le lien de l'alerte au service gestion) ; absent : « Message libre » */
  modeleInitial?: string | null;
  /** 🔴 (Arno, 01/12/2026, 15h35) le nom de la liste des modèles ; absent : « Bibliothèque de mails pré-remplis » (🔴 19h48 : le 20 % aussi, même composant) */
  titreModeles?: string;
}) {
  const [brouillons, setBrouillons] = useState<BrouillonEcran[] | null>(reponse !== null ? [reponse] : null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fermer, setFermer] = useState(0);
  const [base, setBase] = useState<BrouillonEcran | null>(null);
  const [modele, setModele] = useState('');
  const [generation, setGeneration] = useState(0);
  const choisir = async (cle: string): Promise<void> => {
    if (base === null) return;
    const r = cle === '' || choisirModele === undefined ? { modele: '', brouillons: [base] } : await choisirModele(cle, base);
    setModele(r.modele);
    setBrouillons(r.modele === '' ? [base] : r.brouillons);
    setGeneration((g) => g + 1);
  };
  const demande = fermeture + fermer;
  // rien d'ouvert dans l'éditeur (lecture en cours ou en échec) : fermer, c'est replier
  useEffect(() => { if (demande > 0 && (brouillons === null || brouillons.length === 0)) onFermer(); }, [demande]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (reponse !== null) return;
    let vivant = true;
    brouillonNeuf()
      .then(async (b) => {
        if (!vivant) return;
        setBase(b);
        // 🔴 (lot F2) arrivé par le lien de l'alerte : la fenêtre s'ouvre sur le modèle du rang (destinataire et texte pré-remplis ; rien ne part sans « Envoyer »)
        if (modeleInitial !== null && modeleInitial !== '' && choisirModele !== undefined) {
          const r = await choisirModele(modeleInitial, b);
          if (!vivant) return;
          setModele(r.modele); setBrouillons(r.modele === '' ? [b] : r.brouillons); setGeneration((g) => g + 1);
          return;
        }
        setBrouillons([b]);
      })
      .catch(() => { if (vivant) setErreur('Le module d’envoi n’a pas pu s’ouvrir : réessayez.'); });
    return () => { vivant = false; };
    // une ouverture = un brouillon ; la ligne relue ne le refait pas
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // le dernier module refermé (ou envoyé) replie la ligne — prévenir la ligne HORS de la mise à jour d'état (jamais pendant un rendu)
  const retirer = (i: number): void => {
    const n = (brouillons ?? []).filter((_, j) => j !== i);
    setBrouillons(n);
    if (n.length === 0) onFermer();
  };
  return (
    <div className="vgp-mail" {...donnees}>
      {erreur !== null && <p className="cp-refus" role="alert">{erreur}</p>}
      {brouillons === null && erreur === null && <p className="loc-muet" role="status">Ouverture du module…</p>}
      {base !== null && (
        <div className="vgp-mail-modele">
          <span data-suivi-titre-modeles>{titreModeles ?? TITRE_BIBLIOTHEQUE}</span>
          {/* la liste VERTE de la Location (jamais de <select> natif, règle d'Arno du 24/10/2026) */}
          <ListeChoix options={options} valeur={modele} vide="Message libre" libelle="Modèle de texte"
            onChange={(id) => { void choisir(id); }} donnees={{ 'data-vgp-mail-modele': '' }} />
          {legende}
          {aide?.(modele, (brouillons ?? []).length)}
        </div>)}
      {(brouillons ?? []).map((b, i) => {
        const r = refus(b);
        return (
          <div key={`${generation}:${i}`} className="vgp-mail-module" data-vgp-mail-module={i}>
            {/* 🔴 le contrôle à l'écran : le même motif que le refus du serveur */}
            {r !== null && <p className="cp-refus" role="alert" data-vgp-mail-refus>{r}</p>}
            <Redaction brouillon={b} contexte={mail.contexte} lotFiche={lotFiche} fermetureDemandee={demande} classementVerrouille={{ libelle: verrou, ...(noteVerrou !== undefined ? { note: noteVerrou } : {}) }}
              {...(filtreSuggestions !== undefined ? { filtreSuggestions } : {})}
              onChange={(nb) => setBrouillons((bs) => (bs ?? []).map((x, j) => (j === i ? normaliser(nb, x) : x)))}
              onFerme={() => retirer(i)}
              onEnvoye={() => { retirer(i); onEnvoye?.(); }}
              onGeste={(m, o) => mail.onGeste?.(m, o)} />
          </div>
        );
      })}
      <div className="vgp-actions">
        <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setFermer((n) => n + 1)} data-vgp-mail-fermer>Fermer</button>
      </div>
    </div>
  );
}
