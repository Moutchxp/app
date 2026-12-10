'use client';

import { useEffect, useState } from 'react';
import { ChampsEvenement, CSS_BLOC_EVENEMENT } from './BlocEvenement';
import { CSS_FENETRE_EVENEMENT_MAIL } from './FenetreEvenementMail';
import type { ChoixConcernes } from './LocatairesConcernes';
import { CSS_MODIFIER_RATTACHEMENT } from './ModifierRattachement';
/* 🔴 MODULES PURS UNIQUEMENT : ce composant vit dans le navigateur (incident du 24/09/2026, garde `clientBoundary`). */
import { bornesEvenement, debutEvenement } from '../../../../lib/gestion/evenementQualite';
import {
  corpsCreationSansMail, MOT_CREER_UN_EVENEMENT, MOT_EVENEMENT_SANS_MAIL, ROUTE_EVENEMENTS_DU_BIEN,
} from '../../../../lib/gestion/evenementSansMail';
import { jourParis } from '../../../../lib/gestion/historiqueBien';

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) LA FENÊTRE « CRÉER UN ÉVÉNEMENT » DE LA FICHE D'UN BIEN — SANS MAIL ═════════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « que l'on puisse créer un événement via un bouton “créer un événement” et que l'on
 * ne soit pas obligé de passer par un mail pour le faire (… il faut conserver aussi cette technique actuelle) ».
 *
 * 🔴 LE FORMULAIRE EST CELUI DE LA CRÉATION DEPUIS UN MAIL, MONTÉ ET NON RECOPIÉ : `ChampsEvenement`, en blocs, comme
 * dans la fenêtre « Événement de ce mail ». Les mêmes champs (titre, clôture facultative, type, urgence, parties
 * concernées, note), le même aperçu de la capsule, les mêmes refus. Ce qui change tient en trois lignes :
 *   · aucun mail : le bien vient de la fiche, et le serveur lit lui-même son propriétaire et son locataire ;
 *   · le champ « Date de début » (aujourd'hui par défaut, jamais dans le futur) — pour un mail, c'est la date du mail ;
 *   · l'écriture passe par `POST /biens/evenements`, qui crée la carte par la MÊME fonction que les deux autres portes.
 *
 * 🔴 NI L'AUTEUR NI L'HEURE NE PARTENT D'ICI : le serveur prend l'auteur dans la session et l'instant à son horloge.
 *
 * ⚠️ RIEN N'EST ÉCRIT SANS UN CLIC SUR « Créer l'événement » ; fermer (bouton, croix, Échap, clic sur le voile) n'écrit
 * rien. La création depuis un mail n'est pas touchée : cette fenêtre est une porte de plus, pas un remplacement.
 */
export function FenetreEvenementBien({ lotCle, onFerme, onFait }: {
  /** La clé WIPPIMMO du bien de la fiche. */
  lotCle: string;
  onFerme: () => void;
  /** Après une création réussie : le parent ferme, relit le bloc « Événements » et se pose sur la frise neuve. */
  onFait: (cree: { evenementId: number; reference: string | null }) => void;
}) {
  const [contexte, setContexte] = useState<
    { v: 'charge' } | { v: 'erreur'; m: string } | { v: 'ok'; libelle: string; proprietaires: string[]; qualifie: boolean }
  >({ v: 'charge' });
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  /* Le formulaire — les mêmes champs que partout (`ChampsEvenement`), plus la date de début. */
  const [titre, setTitre] = useState('');
  const [categorie, setCategorie] = useState('');
  const [urgence, setUrgence] = useState('');
  const [debutLe, setDebutLe] = useState(() => jourParis(new Date()));
  const [closLe, setClosLe] = useState('');
  const [note, setNote] = useState('');
  const [concernes, setConcernes] = useState<ChoixConcernes | null>(null);

  useEffect(() => {
    let vivant = true;
    void (async () => {
      try {
        const res = await fetch(`${ROUTE_EVENEMENTS_DU_BIEN}?bien=${encodeURIComponent(lotCle)}&creation=1`, { cache: 'no-store' });
        const d = (await res.json().catch(() => ({}))) as {
          etat?: string; erreur?: string; libelle?: string; proprietaires?: string[]; qualifie?: boolean;
        };
        if (!vivant) return;
        if (!res.ok || d.etat !== 'ok') { setContexte({ v: 'erreur', m: d.erreur ?? 'Lecture impossible.' }); return; }
        const libelle = d.libelle ?? '';
        setContexte({ v: 'ok', libelle, proprietaires: Array.isArray(d.proprietaires) ? d.proprietaires : [], qualifie: d.qualifie === true });
        /* Le titre part du bien, comme depuis un mail (« ce qu'on écrirait à la main neuf fois sur dix ») — une seule fois. */
        setTitre((t) => (t === '' ? libelle : t));
      } catch {
        if (vivant) setContexte({ v: 'erreur', m: 'Lecture impossible : le serveur n’a pas répondu.' });
      }
    })();
    return () => { vivant = false; };
  }, [lotCle]);

  const aujourdhui = jourParis(new Date());
  const debut = debutEvenement(aujourdhui, debutLe);
  const bornes = bornesEvenement(aujourdhui, closLe);
  const pret = contexte.v === 'ok';
  const creerPossible = pret && titre.trim() !== '' && debut.refus === null && bornes.refus === null && !occupe;

  const creer = async () => {
    if (contexte.v !== 'ok') return;
    if (!creerPossible) { setErreur(debut.refus ?? bornes.refus ?? 'Donnez un titre à l’événement.'); return; }
    setOccupe(true);
    setErreur(null);
    try {
      const res = await fetch(ROUTE_EVENEMENTS_DU_BIEN, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corpsCreationSansMail(lotCle, {
          objet: titre, categorie, urgence, closLe: bornes.closLe,
          note: note.trim() === '' ? null : note.trim(), concernes,
        }, contexte.qualifie, debut.debutLe)),
      });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; erreur?: string; evenementId?: number; reference?: string };
      if (!res.ok || d.ok !== true || typeof d.evenementId !== 'number') {
        setErreur(d.erreur ?? 'La création n’a pas abouti.');
        return;
      }
      onFait({ evenementId: d.evenementId, reference: d.reference ?? null });
    } catch {
      setErreur('La création n’a pas abouti : le serveur n’a pas répondu.');
    } finally {
      setOccupe(false);
    }
  };

  return (
    <div className="mrt-voile" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onFerme(); }}>
      <style>{CSS_MODIFIER_RATTACHEMENT}</style>
      <style>{CSS_BLOC_EVENEMENT}</style>
      <style>{CSS_FENETRE_EVENEMENT_MAIL}</style>
      <div className="mrt fem" role="dialog" aria-modal="true" aria-labelledby="feb-titre" data-fenetre-evenement-bien=""
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onFerme(); } }}>
        <button type="button" className="fem-croix" aria-label="Fermer sans rien créer"
          title="Fermer sans rien créer" onClick={onFerme}>×</button>
        <h2 className="mrt-titre" id="feb-titre">{MOT_CREER_UN_EVENEMENT}</h2>
        <p className="fem-biens">
          <span className="fem-libelle">Bien</span>
          {contexte.v === 'charge' ? 'lecture…' : contexte.v === 'erreur' ? contexte.m : contexte.libelle}
        </p>
        <p className="fem-aide">{MOT_EVENEMENT_SANS_MAIL}</p>

        {contexte.v === 'ok' && (
          <div className="fem-pan">
            <ChampsEvenement enBlocs titre={titre} onTitre={setTitre}
              categorie={categorie} onCategorie={setCategorie}
              urgence={urgence} onUrgence={setUrgence}
              qualifieDisponible={contexte.qualifie}
              libellesDesBiens={[contexte.libelle]}
              debutLe={debutLe} onDebutLe={setDebutLe}
              closLe={closLe} onClosLe={setClosLe}
              note={note} onNote={setNote}
              bienCles={[lotCle]} concernes={concernes} onConcernes={setConcernes}
              proprietaires={contexte.proprietaires} jourReference={null} />
          </div>
        )}

        {erreur !== null && <p className="gst-tronc" role="alert">{erreur}</p>}

        {/* 🔴 LE PIED, FIXE EN BAS : toujours visible, même quand on fait défiler la fenêtre (celui de la fenêtre du mail). */}
        <div className="fem-pied">
          <div className="fem-pied-boutons">
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={onFerme}>Fermer</button>
            <span className="fem-pied-droite">
              <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={!creerPossible}
                data-creer-evenement-valider="" onClick={() => void creer()}>
                {occupe ? 'Création…' : 'Créer l’événement'}
              </button>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
