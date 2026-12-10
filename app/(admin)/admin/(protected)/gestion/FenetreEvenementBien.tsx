'use client';

import { useEffect, useRef, useState } from 'react';
import { ChampsEvenement, CSS_BLOC_EVENEMENT } from './BlocEvenement';
import { CSS_FENETRE_EVENEMENT_MAIL } from './FenetreEvenementMail';
import type { ChoixConcernes } from './LocatairesConcernes';
import { CSS_MODIFIER_RATTACHEMENT } from './ModifierRattachement';
/* 🔴 MODULES PURS UNIQUEMENT : ce composant vit dans le navigateur (incident du 24/09/2026, garde `clientBoundary`). */
import { bornesEvenement, debutEvenement } from '../../../../lib/gestion/evenementQualite';
import {
  corpsCreationSansMail, EXEMPLE_INTITULE, intituleManquant, MOT_CREER_UN_EVENEMENT, MOT_EVENEMENT_SANS_MAIL,
  MOT_INTITULE_A_SAISIR, MOT_INTITULE_OBLIGATOIRE, ROUTE_EVENEMENTS_DU_BIEN,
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
 * ══ 🔴🔴 (Arno, 10/12/2026) L'INTITULÉ S'OUVRE VIERGE, ET IL EST OBLIGATOIRE ════════════════════════════════════════
 * DEMANDE D'ARNO, mot pour mot : « il faut que le champ de l'intitulé soit vierge avec l'obligation de le compléter pour
 * qualifier l'événement ».
 *   · Le champ « Titre » n'est plus prérempli par l'adresse du bien (le bien est déjà dit en tête de la fenêtre) ; son
 *     texte d'aide donne un exemple, et l'aperçu écrit « (intitulé à saisir) » tant que rien n'est saisi.
 *   · Tant que l'intitulé est vide ou fait d'espaces, « Créer l'événement » est INACTIF : il a l'aspect du bouton
 *     désactivé et n'écrit rien. Il reçoit pourtant le geste (`aria-disabled`, pas `disabled`) : y appuyer écrit la
 *     raison sous le champ et y pose le curseur — même patron que « Sélectionner minimum un bien » de la fenêtre des
 *     biens (`RattachementsDuFil`). Un bouton `disabled` n'aurait rien dit, surtout au téléphone.
 *   · Le serveur refuse de son côté une création sans intitulé, avec la même phrase (`creerEvenementSansMail`).
 * 🔴 CELA NE VAUT QUE POUR CETTE FENÊTRE : la création depuis un mail garde son titre prérempli et ses mots.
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
  /* 🔴🔴 (Arno, 10/12/2026) l'intitulé s'ouvre VIERGE et le reste tant qu'on ne l'a pas saisi : rien ne le préremplit. */
  const [titre, setTitre] = useState('');
  /** A-t-on tenté de créer sans intitulé ? Dès lors, la phrase reste sous le champ tant qu'il est vide. */
  const [tentative, setTentative] = useState(false);
  const refTitre = useRef<HTMLInputElement>(null);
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
        /* 🔴🔴 (Arno, 10/12/2026) le libellé du bien ne devient PLUS le titre : l'intitulé est à saisir (voir l'encadré). */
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
  const sansIntitule = intituleManquant(titre);
  const creerPossible = pret && !sansIntitule && debut.refus === null && bornes.refus === null && !occupe;
  /* 🔴🔴 (Arno, 10/12/2026) INACTIF FAUTE D'INTITULÉ : le bouton ne crée rien, mais il reçoit le geste, pour dire pourquoi. */
  const inactifSansIntitule = pret && sansIntitule && !occupe;

  const creer = async () => {
    if (contexte.v !== 'ok' || occupe) return;
    /* Sans intitulé : RIEN n'est envoyé. La phrase s'écrit sous le champ, et le curseur y va (le champ est en haut d'une
       fenêtre qui défile, le bouton en bas : sans cela la phrase pourrait s'écrire hors de vue). */
    if (sansIntitule) { setTentative(true); setErreur(null); refTitre.current?.focus(); return; }
    if (!creerPossible) { setErreur(debut.refus ?? bornes.refus); return; }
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
      <style>{CSS_FENETRE_EVENEMENT_BIEN}</style>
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
              intitule={{
                exemple: EXEMPLE_INTITULE, motVide: MOT_INTITULE_A_SAISIR,
                refus: tentative && sansIntitule ? MOT_INTITULE_OBLIGATOIRE : null, refChamp: refTitre,
              }}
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
              {/* 🔴🔴 (Arno, 10/12/2026) sans intitulé : INACTIF mais pas `disabled` — il n'écrit rien, il dit pourquoi (voir l'encadré).
                  Pour toute autre raison (date refusée, envoi en cours, bien illisible) : désactivé, comme avant. */}
              <button type="button" className={`svv-btn svv-btn-primary gst-btn${inactifSansIntitule ? ' feb-inactif' : ''}`}
                disabled={!creerPossible && !inactifSansIntitule}
                aria-disabled={inactifSansIntitule ? true : undefined}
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

/* 🔴 Le commentaire écrit DANS le gabarit ci-dessous est sans accent ni accent grave : un accent grave fermerait le littéral
   et la page rendrait une erreur 500 (piège déjà payé dans ce dépôt). */
export const CSS_FENETRE_EVENEMENT_BIEN = `
/* L aspect du bouton principal desactive de la feuille commune (fond field, texte muted, sans ombre), pose sur un bouton
   qui recoit encore le geste : il n ecrit rien, il fait ecrire la raison sous le champ. Le survol ne le rallume pas. */
.fem .svv-btn-primary.feb-inactif,.fem .svv-btn-primary.feb-inactif:hover{background:var(--color-svv-field);
  color:var(--color-svv-muted);box-shadow:none;cursor:not-allowed}
/* Au telephone, l exemple du champ Titre est plus long que le champ : il finit par des points de suspension au lieu d etre
   coupe net. Borne a cette fenetre (le champ obligatoire) : les champs des ecrans du mail ne sont pas touches. */
[data-fenetre-evenement-bien] .bev-saisie[aria-required="true"]{text-overflow:ellipsis}
`;
