'use client';

import { resumeChangementCollaborateur } from '../../../../lib/gestion/modificationRdv';
import { ChoixHeure } from '../location/ChoixHeure';
import { ChampHeure } from '../_composants/ChampHeure';
import { DUREES_PAR_DEFAUT, DUREES_RDV_DEFAUT, MINUTES_RDV_DEFAUT, PLAGE_RDV_DEFAUT } from '../../../../lib/location/minutesRdv';


import { useVerrouDefilement } from '../_composants/verrouDefilement';
import { LegendeConfidentialite } from './LegendeConfidentialite';
import { useEffect, useId, useRef, useState } from 'react';
import {
  cleRappel, echeanceLisible, horodatageLisible, iconeType, MENTION_SANS_ACCES_GESTION, verifierSaisie, type ChampTache, jourParisDe, motRappel, phraseTrace, rappelsParDefaut, rappelsProposes,
  type Rappel,
} from '../../../../lib/gestion/taches';
import { blocContacts, type ContactSource, type ContactTache } from '../../../../lib/gestion/contactsTache';
import { DUREES_RAPIDES_RDV, heureFinRdv, objetType, type ContactManuel, type SorteTache } from '../../../../lib/gestion/taches';
import {
  agirSurTache, creerTache, lireCollaborateurs, signalerTaches, lireContactsDuBien, lireDetailTache, lireEvenementsDuBien,
  lireEvenementsProposes, type CollaborateurEcran, type DetailTache, type EvenementPropose, type GesteTache, type IssueGeste, type SaisieEcran,
} from './tachesClient';
import { BadgeStatutTache, CSS_TACHES } from './LigneTache';
import { BADGE_ACCEPTATION, mentionMail, type AcceptationTache } from '../../../../lib/gestion/acceptationTache';
/* 🔴 LOT GESTION-RECHERCHE-EVENEMENTS — la recherche des événements à rattacher. */
import { CSS_RECHERCHE_EVENEMENTS, RechercheEvenementsTache } from './RechercheEvenementsTache';
/* 🔴 LOT GESTION-INVITATIONS-TACHES — plusieurs invités par tâche : la même liste que la carte. */
import { CSS_INVITES_TACHE, InvitesTache } from './InvitesTache';
import { aUnEmail, CaseInvitation, ChoixContacts, ContactsAffiches, CSS_CONTACTS_TACHE, type ContactPropose } from './ContactsTache';
import { useRecapEnvois } from './RecapEnvoisTache';
// 🔴🔴 (Arno, 17/12/2026, 2e lot) une clé par clic pour les gestes qui envoient (créer, modifier, annuler, renvoyer, changer le destinataire) et leur reprise
import { nouvelleCleGeste } from '../../../../lib/gestion/gesteIdempotent';
import type { RepriseGeste } from '../../../../lib/gestion/gesteReprise';
import { LignesGesteReprise, useGesteAvecReprise } from '../location/GesteAvecReprise';
/* 🔴 LOT TACHES-PIECES-DRIVE — le sélecteur Drive en LECTURE SEULE des tâches. */
import { SelecteurDriveTache, type FichierChoisi } from './SelecteurDriveTache';
/* 🔴 LOT TACHES-AGENDA — la durée d'un rendez-vous (1 h par défaut) et l'état « Agenda » du détail. */
import { DUREE_DEFAUT_MINUTES, DUREES_PROPOSEES, motDuree } from '../../../../lib/gestion/agendaTache';
import { telephoneLisible } from '../../../../lib/gestion/telephoneAffichage';

/**
 * ══ 🔴🔴 LOT TACHES-1 — LA FENÊTRE D'UNE TÂCHE : CRÉER, ET LE DÉTAIL (MODIFIER, ANNULER, ROUVRIR) ═══════════════
 *
 * Arno : « Le bouton ouvre une fenêtre de création : objet, date, heure facultative, personne à qui elle est
 * confiée (moi par défaut), note libre, événement du bien lié (facultatif), rappels. » et « Modifier et Annuler
 * restent accessibles dans le détail de la tâche. »
 *
 * 🔴 UNE SEULE FENÊTRE POUR LES DEUX : le formulaire de création EST celui de la modification. Deux formulaires
 * finiraient par ne plus proposer les mêmes champs.
 *
 * 🔴 RAPPELS PAR DÉFAUT D'ARNO : rendez-vous (avec heure) = la veille + 1 h avant ; repère (sans heure) = le jour
 * même à 9 h. Ajouter ou retirer l'heure remet les rappels par défaut de la nouvelle nature — un « 1 h avant » n'a
 * pas de sens sur un repère de la journée.
 *
 * 🔴 ANNULER DEMANDE UNE CONFIRMATION, DANS LA FENÊTRE (pas de boîte du navigateur) ; une tâche annulée reste en
 * base, grisée, avec sa trace — et « Rouvrir » la remet à faire.
 *
 * ══ 🔴🔴 LOT TACHES-1-BIS — LES CONTACTS DU BIEN DANS LA TÂCHE ═══════════════════════════════════════════════════
 * Section « Contacts de la tâche » entre « Événement du bien lié » et « Rappels » (aucun coché par défaut). Sous la
 * note, l'aperçu du bloc « Contacts » GÉNÉRÉ : il se refait à chaque case, et la note n'est jamais touchée. Dans le
 * détail, les contacts copiés avec leurs liens (tel:, Nouveau message) et « Mettre à jour » quand la fiche a changé.
 * Sans la migration 347 (contacts illisibles), rien de tout cela ne s'affiche : la fenêtre est celle du lot 1.
 *
 * ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
export type ModeFenetre =
  /** 🔴 LOT GESTION-TACHES-SANS-BIEN — `lotId` et `lotCle` à `null` : création SANS bien (bouton « Créer une tâche »). */
  | { sorte: 'creer'; lotId: number | null; lotCle: string | null; adresse: string }
  | { sorte: 'detail'; id: number };

export function FenetreTache({ mode, onFermer, onEcrire, onCree }: {
  mode: ModeFenetre;
  onFermer: () => void;
  /** Ouvre le composeur « Nouveau message » avec l'adresse pré-remplie. Rien n'est envoyé. Absent ⇒ adresse en texte. */
  onEcrire?: (email: string) => void;
  /** 🔴 Une tâche vient d'être CRÉÉE : la fenêtre se ferme, et l'appelant AFFICHE la confirmation (jamais en silence). */
  onCree?: (confirmation: string) => void;
}) {
  const idFenetre = useId();
  // 🔴 Arno (11/11/2026) — la fenêtre bloque le défilement de la page, COMPTÉ (commun à toutes les fenêtres ; toujours rendu à la dernière fermée).
  useVerrouDefilement();
  /** `invites` : la migration 365 est là — la fenêtre propose « Inviter aussi » (plusieurs invités par tâche). */
  const [collab, setCollab] = useState<{ liste: CollaborateurEcran[]; moi: number | null; invites?: boolean; dureeRdvDefaut?: number } | null>(null);
  const [detail, setDetail] = useState<DetailTache | null>(null);
  /** 🔴 LOT TACHES-1-BIS — les contacts du bien (fiche d'aujourd'hui) ; `null` ⇒ section absente. */
  const [sources, setSources] = useState<ContactSource[] | null>(null);
  const [choisis, setChoisis] = useState<string[]>([]);
  /** 🔴 Arno (10/11/2026) — les contacts cochés « Envoyer une invitation » (décochés par défaut) ; `null` : sans la migration 465. */
  const [invitesContacts, setInvitesContacts] = useState<string[]>([]);
  /** 🔴 Arno (10/11/2026) — le récapitulatif avant envoi, puis le résultat : la même fenêtre pour tous les gestes. */
  /* ══ 🔴🔴 (Arno, 17/12/2026, 2e lot) UNE CLÉ PAR CLIC pour les gestes qui ENVOIENT un mail (créer, modifier, annuler, renvoyer la demande, renvoyer une
     invitation, changer le destinataire) : fabriquée au clic, mise dans la requête, renvoyée telle quelle tant que le serveur n'est pas atteint (5 s, 15 s,
     30 s, puis 30 s, 10 min — le récapitulatif dit « Envoi en attente — il partira automatiquement ») ; le serveur ne refait JAMAIS un geste dont il a la clé
     (573). Dix minutes : « non abouti », l'administrateur prévenu, « Réessayer maintenant » reprend la MÊME clé (`cleEnAttente`). Un nouveau clic = une clé neuve. */
  const gr = useGesteAvecReprise();
  const cleEnAttente = useRef<string | null>(null);
  const dernierGesteMail = useRef<{ libelle: string; prefixe: string; faire: (o: { cle: string; reprise: RepriseGeste }) => Promise<IssueGeste> } | null>(null);
  const gesteMail = (libelle: string, prefixe: string, faire: (o: { cle: string; reprise: RepriseGeste }) => Promise<IssueGeste>): Promise<IssueGeste> => {
    const cle = cleEnAttente.current ?? nouvelleCleGeste(prefixe);
    dernierGesteMail.current = { libelle, prefixe, faire };
    return gr.executer<IssueGeste>({ cle, libelle }, async (reprise) => {
      const r = await faire({ cle, reprise });
      // dix minutes sans serveur : la clé est GARDÉE pour « Réessayer maintenant » ; une réponse du serveur (ou un arrêt) : le prochain clic aura une clé neuve
      cleEnAttente.current = !r.ok && r.reprise === 'limite' ? cle : null;
      return r;
    });
  };
  const recap = useRecapEnvois({ reprise: gr });
  /** 🔴 LOT TACHES-PIECES-DRIVE — à la création : les fichiers choisis (envoyés avec la tâche) ; le sélecteur. */
  const [piecesChoisies, setPiecesChoisies] = useState<FichierChoisi[]>([]);
  const [selecteurDrive, setSelecteurDrive] = useState(false);
  const [evenements, setEvenements] = useState<{ id: number; reference: string; objet: string; ouvert: boolean }[]>([]);
  /** 🔴 LOT GESTION-TACHES-EVENEMENTS — `null` = pas de sélecteur (migration 366 absente, ou lecture impossible). */
  const [evProposes, setEvProposes] = useState<EvenementPropose[] | null>(null);
  /** 🔴 LOT GESTION-TACHES-EVENEMENTS-FUSION — l'ancien champ est repris (367) : il ne s'affiche plus. */
  const [repriseFaite, setRepriseFaite] = useState(false);
  const [saisie, setSaisie] = useState<SaisieEcran>(() => ({
    objet: '', jour: jourParisDe(new Date()), heure: null, note: '', confieeA: null, evenementId: null,
    rappels: rappelsParDefaut(false), dureeMinutes: null,
  }));
  const [occupe, setOccupe] = useState(false);
  /* ══ 🔴🔴 Arno (11/11/2026, lot C) — « RENDEZ-VOUS » OU « TÂCHE », CHOIX OBLIGATOIRE EN TÊTE DE LA FENÊTRE ════════════════════════════════
     Rendez-vous : objet proposé « Demande de rendez-vous le JJ/MM/AAAA à HHhMM » (suit la date et l'heure tant qu'on ne l'a pas modifié ;
     toujours modifiable), date, heure de début et DURÉE obligatoires (choix rapides + saisie libre), heure de fin affichée ; l'invitation
     d'agenda prend cette durée. Tâche : la date seule est obligatoire, heure facultative, pas de durée. Tant qu'aucun n'est choisi : le reste
     de la fenêtre est inactif. */
  const [objetTouche, setObjetTouche] = useState(mode.sorte === 'detail');
  const [dureeRdv, setDureeRdv] = useState<number | null>(null);
  const choisi = saisie.sorte !== undefined || mode.sorte === 'detail';
  const estRdv = saisie.sorte === 'rdv';
  /* 🔴 Arno (11/11/2026) — changer de type EFFACE l'heure et la durée : une tâche part sans heure (facultative) ; un rendez-vous redemande
     l'heure de début et la durée (champs vides à remplir). Les rappels reprennent ceux d'une entrée sans heure. */
  const choisirSorte = (x: SorteTache) => {
    if (saisie.sorte === x) return;
    setDureeRdv(null);
    setSaisie((s) => ({ ...s, sorte: x, heure: null, rappels: s.heure === null ? s.rappels : rappelsParDefaut(false),
      ...(s.dureeMinutes !== undefined ? { dureeMinutes: null } : {}) }));
  };
  // L'objet type du type choisi SUIT la date et l'heure — tant que la personne ne l'a pas modifié elle-même.
  const modeleObjet = saisie.sorte === undefined ? null : objetType(saisie.sorte, saisie.jour, saisie.heure);
  useEffect(() => {
    if (modeleObjet !== null && !objetTouche) setSaisie((s) => (s.objet === modeleObjet ? s : { ...s, objet: modeleObjet }));
  }, [modeleObjet, objetTouche]);
  /**
   * 🔴🔴 RÈGLE D'ARNO (13/10/2026) — « un refus, qu'il vienne du formulaire ou du serveur, affiche TOUJOURS un message
   * clair en français, à côté du champ concerné ET en haut de la fenêtre. Jamais de clic sans effet visible. »
   * `champ` désigne le champ fautif (`null` = la tâche entière) ; le message s'affiche en haut (bandeau, lu par les
   * lecteurs d'écran) ET sous ce champ, et la fenêtre remonte jusqu'au bandeau.
   */
  const [message, setMessage] = useState<{ ok: boolean; texte: string; champ?: ChampTache | null } | null>(null);
  const alerte = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (message !== null && !message.ok) alerte.current?.scrollIntoView?.({ block: 'nearest' });
  }, [message]);
  /** Le message sous un champ, quand le refus le concerne. */
  const erreurDe = (champ: ChampTache) => (message !== null && !message.ok && message.champ === champ
    ? <span className="tchf-erreur" role="alert">{message.texte}</span> : null);
  const invalide = (champ: ChampTache) => message !== null && !message.ok && message.champ === champ;
  const [version, setVersion] = useState(0);
  const premier = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let annule = false;
    void (async () => {
      const c = await lireCollaborateurs();
      if (annule) return;
      setCollab(c === null ? { liste: [], moi: null } : { liste: c.collaborateurs, moi: c.moi, invites: c.invites === true, dureeRdvDefaut: c.dureesParDefaut?.rdvTache });
      if (mode.sorte === 'creer' && c !== null) {
        // MOI PAR DÉFAUT — si j'ai un compte avec l'accès Gestion ; sinon le premier de la liste.
        const moi = c.collaborateurs.find((x) => x.id === c.moi)?.id ?? c.collaborateurs[0]?.id ?? null;
        setSaisie((s) => ({ ...s, confieeA: s.confieeA ?? moi }));
      }
    })();
    return () => { annule = true; };
  }, [mode.sorte]);

  useEffect(() => {
    if (mode.sorte !== 'detail') return;
    let annule = false;
    void (async () => {
      const d = await lireDetailTache(mode.id);
      if (annule) return;
      setDetail(d);
      if (d !== null && version === 0) {
        const t = d.tache;
        setSaisie({
          objet: t.objet, jour: t.jour, heure: t.heure, note: t.note ?? '', confieeA: t.confieeA,
          evenementId: t.evenement?.id ?? null, rappels: t.rappels,
          ...(t.sorte !== undefined ? { sorte: t.sorte } : {}),
          ...(t.dureeMinutes !== undefined ? { dureeMinutes: t.dureeMinutes } : {}),
          ...(t.invites !== undefined
            ? { invites: t.invites.filter((i) => !i.principal && i.collaborateurId !== null).map((i) => Number(i.collaborateurId)) } : {}),
          ...(t.evenements !== undefined ? { evenements: t.evenements.map((e) => e.id) } : {}),
        });
        setDureeRdv(t.dureeMinutes ?? (t.rdvPreavis === true ? t.dureesRdv?.defaut ?? DUREES_RDV_DEFAUT.defaut : 60)); // 🔴 (19/11/2026) rendez-vous de préavis : 30 min d'office
        setChoisis(d.contacts.map((c) => c.cle));
        setInvitesContacts(d.contacts.filter((c) => c.inviter === true).map((c) => c.cle));
      }
    })();
    return () => { annule = true; };
    // `version` relit le détail (trace comprise) après un geste, sans écraser une saisie en cours.
  }, [mode, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const lotCle = mode.sorte === 'creer' ? mode.lotCle : detail?.tache.lotCle ?? null;
  /** 🔴 LOT GESTION-TACHES-SANS-BIEN — tâche sans bien (création simple, ou tâche déjà créée ainsi). */
  const sansBien = mode.sorte === 'creer' ? mode.lotId === null : detail !== null && detail.tache.lotId === null;
  /* Le détail est-il connu ? (en création, tout de suite) — avant, on ne sait pas encore s'il y a un bien. */
  const pret = mode.sorte === 'creer' || detail !== null;
  useEffect(() => {
    if (!pret) return;
    let annule = false;
    if (lotCle !== null) void lireEvenementsDuBien(lotCle).then((e) => { if (!annule) setEvenements(e); });
    /* 🔴 LOT GESTION-TACHES-EVENEMENTS — les événements en cours qu'on peut rattacher (ceux du bien d'abord ; sans bien :
       tous les événements en cours). */
    void lireEvenementsProposes(lotCle).then((e) => { if (!annule) { setEvProposes(e?.liste ?? null); setRepriseFaite(e?.reprise === true); } });
    return () => { annule = true; };
  }, [lotCle, pret]);
  /** 🔴 LOT GESTION-TACHES-SANS-BIEN — les contacts SAISIS À LA MAIN, à ajouter à l'enregistrement. */
  const [nouveauxContacts, setNouveauxContacts] = useState<ContactManuel[]>([]);

  const lotId = mode.sorte === 'creer' ? mode.lotId : detail?.tache.lotId ?? null;
  useEffect(() => {
    if (lotId === null) return;
    let annule = false;
    void lireContactsDuBien(lotId).then((c) => { if (!annule) setSources(c); });
    return () => { annule = true; };
  }, [lotId, version]);

  useEffect(() => { premier.current?.focus(); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onFermer(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onFermer]);

  const tache = detail?.tache ?? null;
  const terminee = tache !== null && tache.etat !== 'a_faire';
  const lectureSeule = mode.sorte === 'detail' && (tache === null || terminee);

  const changerHeure = (h: string) => setSaisie((s) => {
    const heure = h === '' ? null : h;
    // Changer de NATURE (journée ↔ rendez-vous) remet les rappels par défaut de la nouvelle nature.
    const rappels = (heure === null) !== (s.heure === null) ? rappelsParDefaut(heure !== null) : s.rappels;
    return { ...s, heure, rappels, ...(heure === null && s.dureeMinutes !== undefined ? { dureeMinutes: null } : {}) };
  });

  const basculerRappel = (r: Rappel) => setSaisie((s) => {
    const k = cleRappel(r);
    const deja = s.rappels.some((x) => cleRappel(x) === k);
    return { ...s, rappels: deja ? s.rappels.filter((x) => cleRappel(x) !== k) : [...s.rappels, r] };
  });

  /* 🔴 LOT TACHES-1-BIS — ce qu'on propose à la case : la fiche d'aujourd'hui, PLUS les contacts déjà copiés qui n'y
     sont plus (syndic changé, locataire sorti) — leur copie reste lisible et décochable, rien ne s'efface. */
  const copies = detail?.contacts ?? [];
  const proposes: ContactPropose[] = sources === null ? [] : [
    ...sources,
    // Les contacts saisis à la main ont leur propre section (ci-dessous) : ils ne sont pas « plus liés au bien ».
    ...copies.filter((c) => !sources.some((x) => x.cle === c.cle) && !c.cle.startsWith('manuel:')).map((c) => ({ ...c, plusLie: true })),
  ];
  /* Le bloc « Contacts » tel qu'il sera écrit : la COPIE pour un contact déjà dans la tâche, la fiche sinon. */
  const pourLeBloc = choisis
    .map((cle) => copies.find((c) => c.cle === cle) ?? sources?.find((c) => c.cle === cle))
    .filter((c): c is ContactSource => c !== undefined);
  const basculerContact = (cle: string) => {
    setChoisis((l) => (l.includes(cle) ? l.filter((x) => x !== cle) : [...l, cle]));
    // Un contact décoché ne peut pas rester invité.
    if (choisis.includes(cle)) setInvitesContacts((l) => l.filter((x) => x !== cle));
  };
  const basculerInvite = (cle: string) => setInvitesContacts((l) => (l.includes(cle) ? l.filter((x) => x !== cle) : [...l, cle]));

  // 🔴 Arno (19/11/2026, 503) — un RENDEZ-VOUS qu'on crée : 30 min d'office (réglage) ; une modification garde la durée du rendez-vous
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (mode.sorte === 'creer' && estRdv && dureeRdv === null && collab !== null) setDureeRdv(collab.dureeRdvDefaut ?? DUREES_PAR_DEFAUT.rdvTache);
  }, [mode.sorte, estRdv, dureeRdv, collab]);
  const enregistrer = async () => {
    if (!choisi) { setMessage({ ok: false, texte: 'Choisissez d’abord « Rendez-vous » ou « Tâche ».', champ: 'sorte' }); return; }
    // Un rendez-vous part avec SA durée (obligatoire) ; une tâche, sans durée.
    const saisieTypee: SaisieEcran = estRdv ? { ...saisie, dureeMinutes: dureeRdv } : saisie.sorte === 'tache' ? Object.fromEntries(Object.entries(saisie).filter(([k]) => k !== 'dureeMinutes')) as SaisieEcran : saisie;
    const refus = verifierSaisie(saisieTypee);
    if (refus !== null) { setMessage({ ok: false, texte: refus.message, champ: refus.champ }); return; }
    setOccupe(true);
    setMessage(null);
    // Les contacts ne voyagent que si la section existe : sans elle, ils ne sont pas touchés.
    /* 🔴 LOT GESTION-TACHES-SANS-BIEN — sans bien : les copies gardées (cochées) et les contacts saisis à la main. */
    const avecContacts0: SaisieEcran = sansBien ? { ...saisieTypee, contacts: choisis, contactsManuels: nouveauxContacts, invitesContacts: invitesContacts.filter((c) => choisis.includes(c)) }
      : sources === null ? saisieTypee : { ...saisieTypee, contacts: choisis, contactsManuels: nouveauxContacts, invitesContacts: invitesContacts.filter((c) => choisis.includes(c)) };
    /* 🔴 LOT GESTION-INVITATIONS-TACHES — les autres invités ne voyagent que si le serveur sait les recevoir (365). */
    const avecContacts1: SaisieEcran = collab?.invites === true
      ? { ...avecContacts0, invites: (avecContacts0.invites ?? []).filter((id) => id !== avecContacts0.confieeA) }
      : Object.fromEntries(Object.entries(avecContacts0).filter(([k]) => k !== 'invites')) as SaisieEcran;
    /* 🔴 LOT GESTION-TACHES-EVENEMENTS — les événements ne voyagent que si le sélecteur est là (migration 366). */
    const avecContacts: SaisieEcran = evProposes !== null
      ? { ...avecContacts1, evenements: avecContacts1.evenements ?? [] }
      : Object.fromEntries(Object.entries(avecContacts1).filter(([k]) => k !== 'evenements')) as SaisieEcran;
    const envoi: SaisieEcran = mode.sorte === 'creer' && piecesChoisies.length > 0
      ? { ...avecContacts, pieces: piecesChoisies.map((p) => p.id) } : avecContacts;
    /* 🔴🔴 Arno (19/11/2026) — un rendez-vous dont SEULS les collaborateurs changent (date, heure et durée inchangées) : le résumé mot pour mot en tête
       du récapitulatif, et sa phrase dans le résultat. */
    const nomCollab = (id: number): string => collab?.liste.find((c) => c.id === id)?.libelle ?? tache?.invites?.find((i) => i.collaborateurId === id)?.libelle
      ?? (tache?.confieeA === id ? tache.confieeALibelle : null) ?? `compte ${id}`;
    const personnes = (confiee: number | null | undefined, autres: readonly number[]): { id: number; libelle: string }[] =>
      [...new Set([...(confiee ? [confiee] : []), ...autres])].map((id) => ({ id, libelle: nomCollab(id) }));
    const finAvant = tache?.heure ? heureFinRdv(tache.heure, tache.dureeMinutes ?? 60) : null;
    const maintien = mode.sorte === 'detail' && tache !== null && estRdv && tache.heure !== null && finAvant !== null
      && envoi.jour === tache.jour && envoi.heure === tache.heure && (dureeRdv ?? 60) === (tache.dureeMinutes ?? 60)
      ? resumeChangementCollaborateur({ jour: tache.jour, debut: tache.heure, fin: finAvant,
        avant: personnes(tache.confieeA, (tache.invites ?? []).filter((i) => !i.principal && i.collaborateurId !== null).map((i) => Number(i.collaborateurId))),
        apres: personnes(envoi.confieeA, envoi.invites ?? (tache.invites ?? []).filter((i) => !i.principal && i.collaborateurId !== null).map((i) => Number(i.collaborateurId))),
        moiId: collab?.moi ?? null }) : null;
    /* 🔴 Arno (10/11/2026) — AVANT tout envoi : le récapitulatif (« Revenir » garde toute la saisie), puis le résultat. */
    const r = await recap.demander({ ...(maintien !== null ? { maintien } : {}),
      titre: mode.sorte === 'creer' ? (estRdv ? 'Rendez-vous créé' : 'Tâche créée') : (estRdv ? 'Rendez-vous modifié' : 'Tâche modifiée'),
      apercu: { geste: mode.sorte === 'creer' ? 'creer' : 'modifier', tacheId: mode.sorte === 'detail' ? mode.id : null,
        lotId: mode.sorte === 'creer' ? mode.lotId : (tache?.lotId ?? null), ...envoi },
      // 🔴 Arno (10/11/2026) — `rt` : le texte modifié des mails aux contacts extérieurs (« Modifier le texte » du récapitulatif).
      action: (rt) => gesteMail(`${mode.sorte === 'creer' ? 'Création' : 'Modification'} : « ${saisie.objet.trim()} »`, mode.sorte === 'creer' ? 'tache-creer' : 'tache-modifier',
        (o) => (mode.sorte === 'creer' ? creerTache(mode.lotId, envoi, rt, o) : agirSurTache(mode.id, { geste: 'modifier', ...envoi }, rt, o))),
    });
    setOccupe(false);
    if (r === null) return; // « Revenir » : rien n'est fait, la saisie reste
    if (!r.ok) { setMessage({ ok: false, texte: r.message, champ: r.champ ?? null }); return; }
    if (mode.sorte === 'creer') {
      /* 🔴 LOT TACHES-ACCEPTATION — confiée à un collègue : la confirmation dit aussi « en attente d'acceptation » et l'état
         du mail (« mail non envoyé (envoi désactivé) » tant que le réglage est coupé). */
      const suite = r.message.startsWith('Tâche créée, ') ? ` — ${r.message.slice('Tâche créée, '.length).replace(/\.$/, '')}` : '';
      onCree?.(`${estRdv ? 'Rendez-vous créé' : 'Tâche créée'} : « ${saisie.objet.trim()} » — ${echeanceLisible(saisie.jour, saisie.heure)}${suite}.`);
      onFermer();
      return;
    }
    setMessage({ ok: true, texte: r.message });
    setNouveauxContacts([]);
    setVersion((v) => v + 1);
  };

  const mettreAJour = async (cle: string) => {
    if (mode.sorte !== 'detail') return;
    setOccupe(true);
    setMessage(null);
    const r = await agirSurTache(mode.id, { geste: 'actualiserContact', cle });
    setOccupe(false);
    setMessage({ ok: r.ok, texte: r.message });
    if (r.ok) setVersion((v) => v + 1);
  };
  /** Dans le DÉTAIL, ajouter ou retirer une pièce est un geste immédiat, tracé — comme « Mettre à jour » un contact. */
  const gestePiece = async (g: { geste: 'ajouterPieces'; pieces: string[] } | { geste: 'retirerPiece'; driveId: string }) => {
    if (mode.sorte !== 'detail') return;
    setOccupe(true);
    setMessage(null);
    const r = await agirSurTache(mode.id, g);
    setOccupe(false);
    setMessage(r.ok ? { ok: true, texte: r.message } : { ok: false, texte: r.message, champ: r.champ ?? 'pieces' });
    if (r.ok) setVersion((v) => v + 1);
  };
  const choisirPieces = (f: FichierChoisi[]) => {
    if (mode.sorte === 'detail') { void gestePiece({ geste: 'ajouterPieces', pieces: f.map((x) => x.id) }); return; }
    setPiecesChoisies((l) => [...l, ...f.filter((x) => !l.some((y) => y.id === x.id))]);
  };
  const ecrire = onEcrire === undefined ? undefined : (email: string) => { onFermer(); onEcrire(email); };

  const renvoyer = async () => {
    if (mode.sorte !== 'detail') return;
    setOccupe(true);
    setMessage(null);
    const id = mode.id;
    const r = await recap.demander({ titre: 'Demande renvoyée', apercu: { geste: 'renvoyerDemande', tacheId: id },
      action: () => gesteMail('Renvoi de la demande d’acceptation', 'tache-renvoyer-demande', (o) => agirSurTache(id, { geste: 'renvoyerDemande' }, undefined, o)) });
    setOccupe(false);
    if (r === null) return;
    setMessage(r.ok ? { ok: true, texte: r.message } : { ok: false, texte: r.message, champ: r.champ ?? null });
    if (r.ok) setVersion((v) => v + 1);
  };

  /** 🔴 LOT GESTION-INVITATIONS-TACHES — un geste sur un invité (changer le destinataire…), puis relecture. */
  const agirInvite = async (g: GesteTache) => {
    if (mode.sorte !== 'detail') return;
    setOccupe(true);
    setMessage(null);
    const id = mode.id;
    /* 🔴 Arno (10/11/2026) — renvoi d'une invitation, changement de destinataire : le récapitulatif, puis le résultat. */
    const r = g.geste === 'renvoyerInvitation' || g.geste === 'changerDestinataire'
      ? await recap.demander({ titre: g.geste === 'renvoyerInvitation' ? 'Invitation renvoyée' : 'Destinataire changé',
        apercu: { geste: g.geste, tacheId: id, inviteId: g.inviteId, ...(g.geste === 'changerDestinataire' ? { collaborateurId: g.collaborateurId } : {}) },
        action: () => gesteMail(g.geste === 'renvoyerInvitation' ? 'Renvoi d’une invitation' : 'Changement de destinataire d’une invitation', `tache-${g.geste}`, (o) => agirSurTache(id, g, undefined, o)) })
      : await agirSurTache(id, g);
    setOccupe(false);
    if (r === null) return;
    setMessage(r.ok ? { ok: true, texte: r.message } : { ok: false, texte: r.message, champ: r.champ ?? null });
    if (r.ok) setVersion((v) => v + 1);
  };

  const reessayerAgenda = async () => {
    if (mode.sorte !== 'detail') return;
    setOccupe(true);
    setMessage(null);
    const r = await agirSurTache(mode.id, { geste: 'reessayerAgenda' });
    setOccupe(false);
    setMessage(r.ok ? { ok: true, texte: r.message } : { ok: false, texte: r.message, champ: null });
    setVersion((v) => v + 1);
  };

  const geste = async (g: 'annuler' | 'rouvrir') => {
    setOccupe(true);
    setMessage(null);
    const id = (mode as { id: number }).id;
    // 🔴 Arno (10/11/2026) — l'annulation prévient les contacts extérieurs invités : le récapitulatif d'abord (aucun envoi : sans fenêtre).
    const r = g === 'annuler'
      ? await recap.demander({ titre: 'Tâche annulée', apercu: { geste: 'annuler', tacheId: id }, annulation: true,
        action: (rt) => gesteMail('Annulation de la tâche (avis aux collègues, locataires et contacts)', 'tache-annuler', (o) => agirSurTache(id, { geste: g }, rt, o)) })
      : await agirSurTache(id, { geste: g });
    setOccupe(false);
    if (r === null) return; // « Revenir » : rien n'est fait
    // 🔴 Arno (19/11/2026, choix A) — annulée (la confirmation fermée) : la tâche disparaît de l'interface, la fenêtre se ferme avec elle
    if (g === 'annuler' && r.ok) { signalerTaches(); onFermer(); return; }
    setMessage({ ok: r.ok, texte: r.message });
    if (r.ok) setVersion((v) => v + 1);
  };

  const titre = mode.sorte === 'creer' ? (estRdv ? 'Nouveau rendez-vous' : saisie.sorte === 'tache' ? 'Nouvelle tâche' : 'Nouveau RDV / tâche') : (estRdv ? 'Rendez-vous' : 'Tâche');
  const adresse = sansBien ? 'sans bien' : mode.sorte === 'creer' ? mode.adresse : tache?.adresseBien ?? '';

  return (
    <div className="tchf-voile" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <style>{CSS_TACHES}{CSS_FENETRE}{CSS_CONTACTS_TACHE}{CSS_RECHERCHE_EVENEMENTS}</style>
      {recap.fenetre}
      {selecteurDrive && (lotId !== null || sansBien) && (
        <SelecteurDriveTache lotId={lotId} onChoisir={choisirPieces} onFermer={() => setSelecteurDrive(false)} />
      )}
      <div className="tchf" role="dialog" aria-modal="true" aria-labelledby="tchf-titre">
        <header className="tchf-tete">
          <h2 className="tchf-titre" id="tchf-titre">
            {titre}
            {adresse !== '' && <span className="tchf-adresse"> — {adresse}</span>}
          </h2>
          <button type="button" className="tchf-croix" onClick={onFermer} aria-label="Fermer">×</button>
        </header>
        {message !== null && !message.ok && (
          <p ref={alerte} className="tchf-alerte" role="alert">{message.texte}</p>
        )}

        {mode.sorte === 'detail' && detail === null && <p className="tch-vide">Lecture de la tâche…</p>}
        {/* 🔴 PARTIE A — dans le détail : l'ÉCHÉANCE en évidence, et la création en PETIT, en dessous. */}
        {tache !== null && (
          <p className="tchf-echeance">
            <b>{echeanceLisible(tache.jour, tache.heure)}</b>
            {terminee && <span className="tchf-etat"> — {tache.etat === 'faite' ? 'Faite' : 'Annulée'}</span>}
          </p>
        )}
        {tache !== null && (
          <p className="tchf-creee">Créée le {horodatageLisible(tache.creeLe)} par {tache.creeParLibelle}</p>
        )}
        {/* 🔴 LOT GESTION-STATUTS-TACHES (Arno, 17/10/2026) — EN TÊTE : le statut GLOBAL de la tâche, le même badge que la
            carte (`BadgeStatutTache`, règle `statutTache`), au-dessus de l'état du « Confiée à » et de la liste des invités. */}
        {tache !== null && (tache.acceptation || (tache.invites ?? []).length > 0) && (
          <p className="tchf-statut-tache" data-statut-tache>
            <span className="tchf-statut-tache-mot">Statut de la tâche</span> <BadgeStatutTache tache={tache} />
          </p>
        )}
        {/* ══ 🔴🔴 LOT TACHES-ACCEPTATION — LE STATUT D'ACCEPTATION, et ce que le demandeur peut faire : renvoyer la
            demande, ou réattribuer (changer « Confiée à » puis enregistrer : une nouvelle demande part). */}
        {tache?.acceptation && (
          <div className="tchf-acceptation" data-acceptation={tache.acceptation.statut}>
            <p className="tchf-acceptation-ligne">
              <span className={`tch-badge tch-badge--${tache.acceptation.statut}`}>{BADGE_ACCEPTATION[tache.acceptation.statut]}</span>
              {' '}{phraseAcceptation(tache.acceptation)}
            </p>
            {tache.acceptation.statut === 'refusee' && tache.acceptation.motif && (
              <p className="tchf-acceptation-ligne">Motif du refus : {tache.acceptation.motif}</p>
            )}
            {!terminee && tache.acceptation.statut !== 'acceptee' && (
              <p className="tchf-acceptation-actions">
                <button type="button" className="svv-btn svv-btn-outline gst-btn tch-btn" disabled={occupe}
                  onClick={() => void renvoyer()}>
                  Renvoyer la demande
                </button>
                <span className="tchf-aide">Pour réattribuer : choisissez une autre personne dans « Confiée à », puis enregistrez.</span>
              </p>
            )}
          </div>
        )}

        {/* 🔴 LOT GESTION-INVITATIONS-TACHES — chaque invité, son état, « N acceptées sur M ». */}
        {tache !== null && (tache.invites ?? []).length > 0 && (
          <div className="tchf-acceptation tchf-invites">
            <style>{CSS_INVITES_TACHE}</style>
            <InvitesTache tache={tache} terminee={terminee} occupe={occupe} agir={agirInvite} />
          </div>
        )}

        {/* 🔴 LOT TACHES-AGENDA — l'état « Agenda » de la tâche ; un échec se dit, avec « Réessayer ». */}
        {tache?.agenda && (
          <div className={`tchf-agenda tch-agenda--${tache.agenda.etat}`} data-agenda={tache.agenda.etat}>
            <p className="tchf-acceptation-ligne">
              {tache.agenda.texte}{tache.agenda.motif ? ` — ${tache.agenda.motif}` : ''}
            </p>
            {tache.agenda.peutReessayer && (
              <button type="button" className="svv-btn svv-btn-outline gst-btn tch-btn" disabled={occupe}
                onClick={() => void reessayerAgenda()}>
                Réessayer
              </button>
            )}
          </div>
        )}

        <div className="tchf-corps">
          {/* 🔴 Arno (11/11/2026, lot C) — le choix OBLIGATOIRE : « Rendez-vous » ou « Tâche » (le type est enregistré). */}
          {(mode.sorte === 'creer' || saisie.sorte !== undefined) && (
            <div className="tchf-sorte" role="group" aria-label="Type" data-choix-sorte>
              {(['rdv', 'tache'] as const).map((x) => (
                <button key={x} type="button" className={`svv-btn gst-btn tchf-sorte-btn${saisie.sorte === x ? ' svv-btn-primary tchf-sorte-btn--choisi' : ' svv-btn-outline'}`}
                  aria-pressed={saisie.sorte === x} disabled={lectureSeule} onClick={() => choisirSorte(x)} data-sorte={x}>{x === 'rdv' ? 'Rendez-vous' : 'Tâche'}</button>
              ))}
              {!choisi && <span className="tchf-aide" data-choix-sorte-aide>Choisissez d’abord « Rendez-vous » ou « Tâche ».</span>}
              {erreurDe('sorte')}
            </div>
          )}
          <fieldset className="tchf-sous-choix" disabled={!choisi} data-formulaire-actif={choisi ? 'oui' : 'non'}>
          <label className="tchf-champ">
            <span className="tch-etiquette">Objet</span>
            <input ref={premier} type="text" value={saisie.objet} maxLength={300} disabled={lectureSeule}
              aria-invalid={invalide('objet') || undefined} data-champ-objet
              onChange={(e) => { setObjetTouche(true); setSaisie((s) => ({ ...s, objet: e.target.value })); }} />
            {erreurDe('objet')}
          </label>
          {/* 🔴 Arno (11/11/2026) — l'objet modifié à la main est gardé ; ce lien reprend le modèle du type choisi. */}
          {objetTouche && modeleObjet !== null && saisie.objet !== modeleObjet && !lectureSeule && (
            <button type="button" className="tchf-lien-retablir" onClick={() => setObjetTouche(false)} data-retablir-objet>Rétablir l’objet type</button>
          )}
          <div className="tchf-rangee">
            <label className="tchf-champ">
              <span className="tch-etiquette">Date</span>
              <input type="date" value={saisie.jour} disabled={lectureSeule} aria-invalid={invalide('jour') || undefined}
                onChange={(e) => setSaisie((s) => ({ ...s, jour: e.target.value }))} />
              {erreurDe('jour')}
            </label>
            <label className="tchf-champ">
              <span className="tch-etiquette" id={`${idFenetre}-heure`}>{estRdv ? 'Heure de début *' : 'Heure (facultative)'}</span>
              <span className="tchf-heure">
                {/* 🔴 Arno (18/11/2026) — un rendez-vous de préavis (pré-visite, état des lieux) : l'heure et les minutes du réglage ; les autres tâches,
                    le champ d'heure de toujours */}
                {tache?.rdvPreavis === true
                  ? <ChoixHeure libelle="Heure de début" etiquetteId={`${idFenetre}-heure`} valeur={saisie.heure ?? ''} minutes={tache.minutesRdv ?? MINUTES_RDV_DEFAUT} plage={tache.plageRdv ?? PLAGE_RDV_DEFAUT} role="debut" garder={tache.heure ? [tache.heure] : []} donnees="data-champ-heure"
                    desactive={lectureSeule} onChange={(v) => changerHeure(v)} />
                  /* 🔴🔴 (Arno, 13/12/2026) le champ heure commun, avec « Maintenant » (l'heure de Paris, et la date du jour si « Date » est vide) */
                  : <ChampHeure valeur={saisie.heure ?? ''} desactive={lectureSeule} invalide={invalide('heure')} etire
                    onChange={(v) => changerHeure(v)} date={saisie.jour} onDate={(jour) => setSaisie((s) => ({ ...s, jour }))}
                    donnees={{ 'data-champ-heure': '' }} />}
                {/* 🔴 Arno (11/11/2026) — « Effacer l'heure » : toujours là pour une tâche, la vide en un clic. */}
                {!estRdv && (
                  <button type="button" className="svv-btn svv-btn-outline gst-btn tchf-effacer-heure" disabled={lectureSeule || saisie.heure === null}
                    onClick={() => changerHeure('')} aria-label="Effacer l’heure" title="Effacer l’heure" data-effacer-heure>×</button>
                )}
              </span>
              {erreurDe('heure')}
            </label>
          </div>
          {!estRdv && (
            <p className="tchf-aide">
              {'Sans heure : la tâche est placée en début de journée dans l’agenda.'}
            </p>
          )}
          {estRdv && (
            <fieldset className="tchf-groupe tchf-duree-rdv" data-duree-rdv>
              <legend className="tch-etiquette">Durée *</legend>
              <div className="tchf-rappels">
                {/* 🔴 Arno (19/11/2026) — un rendez-vous de préavis : les durées du réglage (15, 30, 45 min, 1 h) ; les autres tâches : celles de toujours */}
                {(tache?.rdvPreavis === true ? tache.dureesRdv?.durees ?? DUREES_RDV_DEFAUT.durees : DUREES_RAPIDES_RDV).map((d) => (
                  <button key={d} type="button" className={`svv-btn gst-btn tch-btn${dureeRdv === d ? ' svv-btn-primary tchf-sorte-btn--choisi' : ' svv-btn-outline'}`}
                    aria-pressed={dureeRdv === d} disabled={lectureSeule} onClick={() => setDureeRdv(d)} data-duree-rapide={d}>{motDuree(d)}</button>
                ))}
                <label className="tchf-case">Autre (min)
                  <input type="number" min={5} max={1440} step={5} value={dureeRdv ?? ''} disabled={lectureSeule} className="tchf-duree-libre"
                    aria-invalid={invalide('duree') || undefined} onChange={(e) => setDureeRdv(e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))))} data-duree-libre />
                </label>
              </div>
              <p className="tchf-aide" data-heure-fin>{heureFinRdv(saisie.heure, dureeRdv) ? `Fin : ${heureFinRdv(saisie.heure, dureeRdv)!.replace(':', 'h')}` : 'Fin : indiquez l’heure de début et la durée.'}</p>
              {erreurDe('duree')}
            </fieldset>
          )}
          {/* 🔴 LOT TACHES-AGENDA — « Durée » : seulement pour un rendez-vous ; 1 h par défaut (durée de l'événement
              dans l'agenda Google). */}
          {saisie.sorte === undefined && saisie.heure !== null && saisie.dureeMinutes !== undefined && (
            <label className="tchf-champ tchf-duree">
              <span className="tch-etiquette">Durée</span>
              <select value={saisie.dureeMinutes ?? DUREE_DEFAUT_MINUTES} disabled={lectureSeule} data-champ-duree
                onChange={(e) => setSaisie((s) => ({ ...s, dureeMinutes: Number(e.target.value) === DUREE_DEFAUT_MINUTES ? null : Number(e.target.value) }))}>
                {[...new Set([...DUREES_PROPOSEES, saisie.dureeMinutes ?? DUREE_DEFAUT_MINUTES])].sort((a, b) => a - b).map((d) => (
                  <option key={d} value={d}>{motDuree(d)}{d === DUREE_DEFAUT_MINUTES ? ' (par défaut)' : ''}</option>
                ))}
              </select>
            </label>
          )}
          <label className="tchf-champ">
            <span className="tch-etiquette">Confiée à</span>
            <select value={saisie.confieeA ?? ''} disabled={lectureSeule || collab === null}
              aria-invalid={invalide('confieeA') || undefined}
              onChange={(e) => setSaisie((s) => ({ ...s, confieeA: e.target.value === '' ? null : Number(e.target.value) }))}>
              {saisie.confieeA === null && <option value="">— choisir —</option>}
              {(collab?.liste ?? []).map((c) => (
                /* 🔴 RÈGLE D'ARNO DU 13/10/2026 — toute personne active de notre Workspace, moi en tête (ordre du serveur) ;
                   sans la tuile Gestion, elle est proposée AVEC la mention, qui dit où elle verra la tâche. */
                <option key={c.id} value={c.id}>
                  {c.libelle}{c.id === collab?.moi ? ' (moi)' : ''}{c.accesGestion === false ? ` ${MENTION_SANS_ACCES_GESTION}` : ''}
                </option>
              ))}
              {/* Une tâche confiée à quelqu'un qui n'a plus l'accès reste lisible : son nom figé. */}
              {tache !== null && tache.confieeA !== null && !(collab?.liste ?? []).some((c) => c.id === tache.confieeA) && (
                <option value={tache.confieeA}>{tache.confieeALibelle}</option>
              )}
            </select>
            {erreurDe('confieeA')}
          </label>
          {/* 🔴 LOT GESTION-INVITATIONS-TACHES — « Inviter aussi » : d'autres collaborateurs, chacun SA propre invitation (son
              lien, sa réponse). Seulement quand le serveur sait les recevoir (migration 365). */}
          {collab?.invites === true && (
            <fieldset className="tchf-groupe tchf-invites-choix" disabled={lectureSeule}>
              <legend className="tch-etiquette">Inviter aussi (chacun reçoit sa propre invitation)</legend>
              <div className="tchf-rappels">
                {collab.liste.filter((c) => c.id !== saisie.confieeA).map((c) => (
                  <label key={c.id} className="tchf-case">
                    <input type="checkbox" data-invite-choix={c.id} checked={(saisie.invites ?? []).includes(c.id)}
                      onChange={() => setSaisie((s) => {
                        const l = s.invites ?? [];
                        return { ...s, invites: l.includes(c.id) ? l.filter((x) => x !== c.id) : [...l, c.id] };
                      })} />
                    {c.libelle}{c.id === collab.moi ? ' (moi)' : ''}
                  </label>
                ))}
              </div>
              {erreurDe('invites')}
            </fieldset>
          )}
          {/* ══ 🔴🔴 LOT GESTION-TACHES-EVENEMENTS-FUSION (accord d'Arno, 17/10/2026) — « Événement du bien lié » est FUSIONNÉ
              dans le sélecteur multiple ci-dessous : il ne s'affiche plus dès que la reprise (migration 367) est faite —
              l'événement qu'il portait y est coché d'office. Sa donnée reste en base, et la saisie la renvoie telle quelle.
              Tant que la reprise n'est pas faite (base sans la 366/367), il reste ici, exactement comme avant. */}
          {!(evProposes !== null && repriseFaite) && <label className="tchf-champ">
            <span className="tch-etiquette">Événement du bien lié (facultatif)</span>
            <select value={saisie.evenementId ?? ''} disabled={lectureSeule}
              onChange={(e) => setSaisie((s) => ({ ...s, evenementId: e.target.value === '' ? null : Number(e.target.value) }))}>
              <option value="">Aucun</option>
              {evenements.map((ev) => (
                <option key={ev.id} value={ev.id}>{ev.reference} — {ev.objet}{ev.ouvert ? '' : ' (clos)'}</option>
              ))}
              {tache?.evenement && !evenements.some((ev) => ev.id === tache.evenement?.id) && (
                <option value={tache.evenement.id}>{tache.evenement.reference} — {tache.evenement.objet}</option>
              )}
            </select>
            {erreurDe('evenementId')}
          </label>}
          {/* ══ 🔴🔴 LOT GESTION-TACHES-EVENEMENTS — RATTACHER À UN OU PLUSIEURS ÉVÉNEMENTS EN COURS (Arno). Ceux du bien
              d'abord. Décocher retire le rattachement (tracé, jamais effacé). Un rattachement déjà posé à un événement
              clos depuis reste listé, pour pouvoir le retirer. Le champ « Événement du bien lié » au-dessus ne change pas. */}
          {evProposes !== null && (
            /* 🔴 LOT GESTION-RECHERCHE-EVENEMENTS — un MOTEUR DE RECHERCHE remplace la liste de tous les événements en
               cours ; tâche d'un bien : ses événements ouverts restent proposés d'office. */
            <RechercheEvenementsTache rattaches={tache?.evenements ?? []} choisis={saisie.evenements ?? []}
              duBien={lotCle === null ? [] : evProposes.filter((e) => e.duBien)} desactive={lectureSeule}
              onBasculer={(id) => setSaisie((s) => {
                const l = s.evenements ?? [];
                return { ...s, evenements: l.includes(id) ? l.filter((x) => x !== id) : [...l, id] };
              })} />
          )}
          {erreurDe('evenements')}
          {sources !== null && !sansBien && (
            <ChoixContacts proposes={proposes} choisis={choisis} onBasculer={basculerContact} desactive={lectureSeule}
              invites={invitesContacts} onBasculerInvite={basculerInvite} />
          )}
          {/* 🔴 Arno (10/11/2026) — sur la tâche d'un bien AUSSI : un contact saisi à la main (s'il n'est pas dans l'historique du bien, il y est
              ajouté comme « tiers indépendant » quand la tâche n'est rattachée qu'à ce bien). */}
          {sources !== null && !sansBien && (
            <ContactsManuels copies={copies.filter((c) => c.cle.startsWith('manuel:'))} choisis={choisis} onBasculer={basculerContact} nouveaux={nouveauxContacts}
              onNouveaux={setNouveauxContacts} desactive={lectureSeule} invites={invitesContacts} onBasculerInvite={basculerInvite} surUnBien />
          )}
          {/* 🔴 LOT GESTION-TACHES-SANS-BIEN — sans bien, pas de fiche : les contacts se SAISISSENT À LA MAIN. */}
          {sansBien && (
            <ContactsManuels copies={copies} choisis={choisis} onBasculer={basculerContact} nouveaux={nouveauxContacts}
              onNouveaux={setNouveauxContacts} desactive={lectureSeule} invites={invitesContacts} onBasculerInvite={basculerInvite} />
          )}
          {erreurDe('contacts')}

          {/* ══ 🔴🔴 LOT TACHES-PIECES-DRIVE — PIÈCES JOINTES, entre « Contacts de la tâche » et « Rappels » (Arno).
              Des RÉFÉRENCES au Drive : on ouvre le fichier dans le Drive ; « Retirer » l'enlève de la TÂCHE, jamais
              du Drive. */}
          {(lotId !== null || sansBien) && (
            <div className="tchf-champ tchf-pieces">
              <span className="tch-etiquette">Pièces jointes</span>
              <ul className="tchf-pieces-liste">
                {(mode.sorte === 'detail' ? (detail?.pieces ?? []).map((p) => ({ id: p.driveId, nom: p.nom, typeMime: p.typeMime ?? '', lien: p.lien }))
                  : piecesChoisies).map((p) => (
                  <li key={p.id} className="tchf-piece" data-piece={p.id}>
                    <span aria-hidden="true">{iconeType(p.typeMime)}</span>
                    {p.lien
                      ? <a className="tchc-lien" href={p.lien} target="_blank" rel="noopener noreferrer">{p.nom} ↗</a>
                      : <span>{p.nom}</span>}
                    {!lectureSeule && (
                      <button type="button" className="svv-btn svv-btn-outline gst-btn tchf-retirer" disabled={occupe}
                        title="Retirer de la tâche (le fichier du Drive n’est pas touché)"
                        onClick={() => (mode.sorte === 'detail'
                          ? void gestePiece({ geste: 'retirerPiece', driveId: p.id })
                          : setPiecesChoisies((l) => l.filter((x) => x.id !== p.id)))}>
                        Retirer
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {!lectureSeule && (
                <button type="button" className="svv-btn svv-btn-outline gst-btn tch-btn tchf-ajout-piece" disabled={occupe}
                  onClick={() => setSelecteurDrive(true)}>
                  + Pièce jointe (Drive)
                </button>
              )}
              {erreurDe('pieces')}
            </div>
          )}
          <fieldset className="tchf-rappels" disabled={lectureSeule}>
            <legend className="tch-etiquette">Rappels</legend>
            {rappelsProposes(saisie.heure !== null).map((r) => (
              <label key={cleRappel(r)} className="tchf-case">
                <input type="checkbox" checked={saisie.rappels.some((x) => cleRappel(x) === cleRappel(r))}
                  onChange={() => basculerRappel(r)} />
                {motRappel(r)}
              </label>
            ))}
          </fieldset>
          <label className="tchf-champ">
            <span className="tch-etiquette">Note</span>
            <textarea rows={3} value={saisie.note} maxLength={5000} disabled={lectureSeule}
              aria-invalid={invalide('note') || undefined}
              onChange={(e) => setSaisie((s) => ({ ...s, note: e.target.value }))} />
            {erreurDe('note')}
          </label>
          {/* 🔴 LOT TACHES-1-BIS — le bloc « Contacts » GÉNÉRÉ, à la suite de la note : texte de la tâche = note +
              ce bloc. Il se refait à chaque case cochée ou décochée ; la note, au-dessus, n'est jamais touchée. */}
          {sources !== null && pourLeBloc.length > 0 && (
            <div className="tchf-champ">
              {/* 🔴 Arno (10/11/2026) — la légende de confidentialité, au-dessus de chaque liste de coordonnées. */}
              <LegendeConfidentialite />
              <span className="tch-etiquette">Texte de la tâche — bloc « Contacts » (généré)</span>
              <pre className="tchc-apercu" data-bloc-contacts>{blocContacts(pourLeBloc)}</pre>
            </div>
          )}

          {detail !== null && detail.contacts.length > 0 && <LegendeConfidentialite />}
          {detail !== null && (
            <ContactsAffiches contacts={detail.contacts} sources={sources} onEcrire={ecrire}
              onMettreAJour={terminee ? undefined : (cle) => void mettreAJour(cle)} occupe={occupe} />
          )}

          {detail !== null && detail.traces.length > 0 && (
            <section className="tchf-trace" aria-label="Historique de la tâche">
              <h3 className="tch-etiquette">Historique</h3>
              <ul>
                {detail.traces.map((t, i) => <li key={i}>{phraseTrace(t)}</li>)}
              </ul>
            </section>
          )}
          </fieldset>
        </div>

        {message && <p className={`tch-message${message.ok ? '' : ' tch-message--erreur'}`} role="status">{message.texte}</p>}
        {/* 🔴🔴 (17/12/2026) un geste de mail SANS récapitulatif (aucun envoi annoncé) qui n'atteint pas le serveur : l'attente, puis « non abouti » (même clé) */}
        <LignesGesteReprise g={gr} onReessayer={(cle) => { const d = dernierGesteMail.current; if (d !== null) { cleEnAttente.current = cle; void gesteMail(d.libelle, d.prefixe, d.faire).then((r) => { setMessage({ ok: r.ok, texte: r.message }); if (r.ok) setVersion((v) => v + 1); }); } }} />

        <footer className="tchf-pied">
          {!lectureSeule && (
            <button type="button" className="svv-btn gst-btn tch-btn" disabled={occupe || !choisi} onClick={() => void enregistrer()} data-enregistrer-tache>
              {/* Le clic a TOUJOURS un effet visible : le bouton dit qu'il travaille tant que le serveur n'a pas répondu. */}
              {occupe ? 'Enregistrement…' : mode.sorte === 'creer' ? (estRdv ? 'Créer le rendez-vous' : 'Créer la tâche') : 'Enregistrer les modifications'}
            </button>
          )}
          {mode.sorte === 'detail' && tache !== null && !terminee && (
            // 🔴 Arno (19/11/2026) — UNE seule fenêtre pour annuler (accord d'Arno) : l'étape « Confirmer l'annulation / Ne pas annuler » du pied est
            // fusionnée dans la fenêtre qui dit la phrase et la liste des personnes prévenues (ses boutons : « Confirmer l'annulation » / « Ne pas annuler »)
            <button type="button" className="svv-btn svv-btn-outline gst-btn tch-btn" disabled={occupe}
              onClick={() => void geste('annuler')} data-annuler-tache>
              Annuler la tâche
            </button>
          )}
          {mode.sorte === 'detail' && terminee && (
            <button type="button" className="svv-btn svv-btn-outline gst-btn tch-btn" disabled={occupe}
              onClick={() => void geste('rouvrir')}>
              Rouvrir
            </button>
          )}
          <button type="button" className="svv-btn svv-btn-outline gst-btn tch-btn" onClick={onFermer}>Fermer</button>
        </footer>
      </div>
    </div>
  );
}

/* ⚠️ CSS DANS UN GABARIT : jamais d'accent grave dans un commentaire ci-dessous. */
const CSS_FENETRE = `
.tchf-voile{position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;
  padding:2vh 16px;background:rgba(0,0,0,.45)}
.tchf{display:flex;flex-direction:column;gap:10px;width:min(560px,100%);max-height:94vh;overflow:auto;padding:14px;
  border:1px solid var(--color-svv-line);border-radius:.8rem;background:var(--color-svv-surface);
  box-shadow:0 18px 50px rgba(0,0,0,.28);color:var(--color-svv-ink)}
/* Arno (15/11/2026) : regle commune des fenetres — les blocs ne retrecissent jamais (la fenetre defile si elle depasse l'ecran) */
.tchf > *{flex-shrink:0}
.tchf-tete{display:flex;align-items:flex-start;gap:10px}
.tchf-titre{flex:1 1 auto;min-width:0;margin:0;font-size:1rem;font-weight:700;overflow-wrap:anywhere}
.tchf-adresse{font-weight:500;color:var(--color-svv-muted)}
.tchf-croix{flex:0 0 auto;min-width:44px;min-height:44px;font-size:1.3rem;line-height:1;background:none;
  border:1px solid transparent;border-radius:.5rem;color:var(--color-svv-ink);cursor:pointer}
.tchf-croix:hover{background:var(--color-svv-field)}
.tchf-croix:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.tchf-echeance{margin:0;font-size:1.05rem;color:var(--color-svv-ink)}
.tchf-creee{margin:-6px 0 0;font-size:.76rem;color:var(--color-svv-muted)}
.tchf-etat{font-weight:600;color:var(--color-svv-muted)}
.tchf-corps{display:flex;flex-direction:column;gap:8px}
.tchf-rangee{display:flex;flex-wrap:wrap;gap:8px}
.tchf-rangee > .tchf-champ{flex:1 1 10rem}
.tchf-champ{display:flex;flex-direction:column;gap:3px;min-width:0}
/* LOT GESTION-INVITATIONS / TACHES-EVENEMENTS : les groupes de CASES (inviter aussi, evenements) ne sont PAS des champs de
   saisie — .tchf-champ input donnerait a chaque case 100 % de large et 44 px de haut. */
.tchf-groupe{display:flex;flex-direction:column;gap:3px;min-width:0;margin:0;padding:0;border:0}
.tchf-groupe legend{padding:0;margin-bottom:3px}
.tch-etiquette{font-size:.78rem;font-weight:600;color:var(--color-svv-muted);margin:0}
.tchf-champ input,.tchf-champ select,.tchf-champ textarea{min-height:44px;padding:.4rem .5rem;border:1px solid var(--color-svv-line-strong);
  border-radius:.4rem;background:var(--color-svv-field);color:var(--color-svv-ink);font:inherit;width:100%;box-sizing:border-box}
.tchf-champ textarea{min-height:5rem;resize:vertical}
.tchf-aide{margin:-2px 0 0;font-size:.8rem;color:var(--color-svv-muted)}
.tchf-rappels{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0;padding:6px 8px;border:1px solid var(--color-svv-line);
  border-radius:.5rem}
.tchf-case{display:inline-flex;align-items:center;gap:.4rem;min-height:36px;font-size:.88rem}
/* 🔴 Arno (19/11/2026) — « Inviter aussi » (les collaborateurs) : cases sur UNE colonne a gauche, noms au meme retrait, lignes regulieres de 44 px,
   toute la ligne cliquable — comme les destinataires de la pre-visite */
.tchf-invites-choix .tchf-rappels{flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:0}
.tchf-invites-choix .tchf-case{display:grid;grid-template-columns:20px minmax(0,1fr);align-items:center;column-gap:10px;min-height:44px;text-align:left}
.tchf-invites-choix .tchf-case input{width:20px;height:20px;margin:0}
.tchf-trace ul{margin:4px 0 0;padding-left:1.1rem;font-size:.84rem;color:var(--color-svv-ink)}
.tchf-pied{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
.tchf-alerte{margin:0;padding:8px 10px;border:1px solid var(--color-svv-red);border-left-width:4px;border-radius:.5rem;
  background:var(--color-svv-red-soft);color:var(--color-svv-ink);font-size:.88rem;font-weight:600}
.tchf-erreur{display:block;margin-top:2px;font-size:.8rem;font-weight:600;color:var(--color-svv-red)}
.tchf-champ [aria-invalid='true']{border-color:var(--color-svv-red);border-width:2px}
.tchf-pieces-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.tchf-piece{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;font-size:.88rem;overflow-wrap:anywhere}
.tchf-retirer{width:auto;min-height:36px;padding:0 .6rem;font-size:.8rem}
.tchf-ajout-piece{align-self:flex-start}
.tchf-acceptation{display:flex;flex-direction:column;gap:4px;padding:6px 8px;border:1px solid var(--color-svv-line);border-radius:.5rem}
.tchf-acceptation-ligne{margin:0;font-size:.86rem;color:var(--color-svv-ink)}
.tchf-statut-tache{margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:.4rem;font-size:.86rem;color:var(--color-svv-ink)}
.tchf-statut-tache-mot{font-weight:700}
.tchf-acceptation-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0}
.tchf-danger{color:var(--color-svv-red);border-color:var(--color-svv-red)}
.tchf-agenda{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:6px 8px;border:1px solid var(--color-svv-line);border-radius:.5rem}
.tchf-agenda.tch-agenda--a_resynchroniser{border-color:var(--color-svv-red)}
.tchf-duree{max-width:14rem}
.tchf-sorte{display:grid;grid-template-columns:1fr 1fr;gap:8px;align-items:stretch}
.tchf-sorte > :not(.tchf-sorte-btn){grid-column:1 / -1}
@media (max-width:600px){.tchf-sorte{grid-template-columns:1fr}}
.tchf-sorte .tchf-sorte-btn{min-height:44px;width:100%;margin:0;justify-content:center}
.tchf-sorte-btn--choisi{background:var(--color-svv-red);color:#fff;border-color:var(--color-svv-red)}
.tchf-lien-retablir{align-self:flex-start;background:none;border:0;padding:2px 0;color:var(--color-svv-ink);text-decoration:underline;font-size:.85rem;cursor:pointer;min-height:28px}
.tchf-heure{display:flex;gap:6px;align-items:stretch}
.tchf-heure input{flex:1 1 auto;min-width:0;width:auto}
.tchf-heure .tchf-effacer-heure{flex:0 0 44px;width:44px;min-width:44px;min-height:40px;padding:0;margin:0;font-size:1.1rem;justify-content:center}
.tchf-sous-choix{border:0;margin:0;padding:0;min-width:0;display:flex;flex-direction:column;gap:inherit}
.tchf-sous-choix:disabled{opacity:.55}
.tchf-duree-libre{width:6rem;min-height:40px}
`;

/** La phrase du statut, dans le détail : qui, quand, et l'état du mail. PUR. */
function phraseAcceptation(a: AcceptationTache): string {
  if (a.statut === 'acceptee') {
    return a.automatique ? `d’office (tâche confiée à ${a.destinataireLibelle})`
      : `par ${a.reponduParLibelle ?? a.destinataireLibelle}${a.reponduLe ? ` le ${horodatageLisible(a.reponduLe)}` : ''}`;
  }
  if (a.statut === 'refusee') {
    return `par ${a.reponduParLibelle ?? a.destinataireLibelle}${a.reponduLe ? ` le ${horodatageLisible(a.reponduLe)}` : ''} — à réattribuer`;
  }
  const mail = mentionMail(a.mailEtat) ?? (a.mailEtat === 'envoye' ? 'mail envoyé' : null);
  return `— demande adressée à ${a.destinataireLibelle} par ${a.demandeurLibelle} le ${horodatageLisible(a.demandeLe)}${mail ? ` (${mail})` : ''}`;
}

/**
 * 🔴 LOT GESTION-TACHES-SANS-BIEN — LES CONTACTS D'UNE TÂCHE SANS BIEN, SAISIS À LA MAIN : nom (obligatoire), rôle,
 * téléphone, e-mail. Ceux déjà dans la tâche restent cochés (décocher les retire — tracé, jamais effacé).
 */
function ContactsManuels({ copies, choisis, onBasculer, nouveaux, onNouveaux, desactive, invites, onBasculerInvite, surUnBien = false }: {
  copies: readonly ContactTache[]; choisis: readonly string[]; onBasculer: (cle: string) => void;
  nouveaux: readonly ContactManuel[]; onNouveaux: (l: ContactManuel[]) => void; desactive: boolean;
  invites: readonly string[]; onBasculerInvite: (cle: string) => void;
  /** Tâche d'un bien : la phrase qui dit ce que devient un contact absent de l'historique du bien. */
  surUnBien?: boolean;
}) {
  const vide = { nom: '', qualite: '', telephone: '', email: '' };
  const [f, setF] = useState(vide);
  const ajouter = () => {
    if (f.nom.trim() === '') return;
    onNouveaux([...nouveaux, {
      nom: f.nom.trim(), qualite: f.qualite.trim() || null, telephone: f.telephone.trim() || null, email: f.email.trim() || null,
    }]);
    setF(vide);
  };
  return (
    <fieldset className="tchf-groupe tchf-contacts-manuels" disabled={desactive}>
      <legend className="tch-etiquette">Contacts de la tâche (saisis à la main)</legend>
      {surUnBien && (
        <p className="tchf-aide" data-aide-tiers>
          Si la tâche n’est rattachée qu’à ce bien, un contact absent de l’historique du bien y est ajouté comme « tiers indépendant ».
        </p>
      )}
      {copies.length > 0 && (
        <div className="tchf-rappels">
          {copies.map((c) => (
            <div key={c.cle} className="tchc-contact">
              <label className="tchf-case">
                <input type="checkbox" data-contact-manuel={c.cle} checked={choisis.includes(c.cle)} onChange={() => onBasculer(c.cle)} />
                {c.nom}{c.qualite ? ` · ${c.qualite}` : ''}
              </label>
              {choisis.includes(c.cle) && <CaseInvitation cle={c.cle} coche={invites.includes(c.cle)} possible={aUnEmail(c)} onBasculer={() => onBasculerInvite(c.cle)} />}
            </div>
          ))}
        </div>
      )}
      {nouveaux.length > 0 && (
        <ul className="tchf-pieces-liste">
          {nouveaux.map((c, i) => (
            <li key={`${c.nom}-${i}`} className="tchf-piece" data-contact-nouveau={i}>
              <span>{c.nom}{c.qualite ? ` · ${c.qualite}` : ''}{c.telephone ? ` · ${telephoneLisible(c.telephone)}` : ''}{c.email ? ` · ${c.email}` : ''}</span>
              <CaseInvitation cle={`nouveau-${i}`} coche={c.inviter === true} possible={c.email !== null}
                onBasculer={() => onNouveaux(nouveaux.map((x, j) => (j === i ? { ...x, inviter: x.inviter !== true } : x)))} />
              <button type="button" className="svv-btn svv-btn-outline gst-btn tch-btn" onClick={() => onNouveaux(nouveaux.filter((_, j) => j !== i))}>
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="tchf-rangee">
        <label className="tchf-champ"><span className="tch-etiquette">Nom</span>
          <input type="text" data-champ-contact="nom" value={f.nom} maxLength={200} onChange={(e) => setF({ ...f, nom: e.target.value })} /></label>
        <label className="tchf-champ"><span className="tch-etiquette">Rôle (facultatif)</span>
          <input type="text" data-champ-contact="qualite" value={f.qualite} maxLength={200} onChange={(e) => setF({ ...f, qualite: e.target.value })} /></label>
      </div>
      <div className="tchf-rangee">
        <label className="tchf-champ"><span className="tch-etiquette">Téléphone (facultatif)</span>
          <input type="tel" data-champ-contact="telephone" value={f.telephone} maxLength={40} onChange={(e) => setF({ ...f, telephone: e.target.value })} /></label>
        <label className="tchf-champ"><span className="tch-etiquette">E-mail (facultatif)</span>
          <input type="email" data-champ-contact="email" value={f.email} maxLength={200} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      </div>
      <button type="button" className="svv-btn svv-btn-outline gst-btn tch-btn tchf-ajout-piece" disabled={f.nom.trim() === ''} onClick={ajouter}>
        + Ajouter ce contact
      </button>
    </fieldset>
  );
}
