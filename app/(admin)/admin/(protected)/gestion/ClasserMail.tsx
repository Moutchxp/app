'use client';

import { PastilleBloc } from '../_composants/PastilleBloc'; // 🔴 (Arno, 29/11/2026, 12h57, point 2) blocs numérotés : 1 Que faire, 2 Portée (l'une OU l'autre), 3 Bien concerné, 4 Pièces jointes (quand il y en a)
import { confirmerSortieDesBiens } from './confirmerSortieSuivi';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CSS_MODIFIER_RATTACHEMENT } from './ModifierRattachement';
// LOT STATUT-PAR-MAIL — le plan de la validation est un module PUR, éprouvé sans écran ni base.
import {
  planClassement, type GesteHorsGestion, type LienExistant, type PorteeClassement,
} from '../../../../lib/gestion/gesteClassement';
import { MOTIFS_HORS_GESTION } from '../../../../lib/gestion/statutClassement';
import type { ContexteClassement } from '../../../../lib/gestion/classementBien';
/* 🔴🔴 LOT PIECES-RECUPEREES-ET-INTERNE-SYMETRIQUE, POINT 2 — « Marquer interne détachera : <liste> », module PUR. */
import { messageDetachement, phrasePorteeInterne, porteeInterneADemander } from '../../../../lib/gestion/interneDetache';
/* 🔴🔴 LOT RATTACHEMENT-CONVERSATION — la MÊME glissière que le panneau « Interne » de l'encart (trois positions). */
import { CSS_GLISSIERE_PORTEE, GlissierePortee } from './GlissierePortee';
import type { ChoixInterne } from '../../../../lib/gestion/interneDuMail';
import { definitionAffichee, type PositionPortee } from '../../../../lib/gestion/porteeSuivi';

const POSITIONS_INTERNE: readonly PositionPortee[] = ['one_shot', 'suite', 'conversation'];
const positionDuChoix = (c: ChoixInterne): PositionPortee => (c === 'mail' ? 'one_shot' : c);
const choixDeLaPosition = (p: PositionPortee): ChoixInterne => (p === 'one_shot' ? 'mail' : p === 'suite' ? 'suite' : 'conversation');
import type { LienAffiche } from '../../../../lib/gestion/rattachementRepo';

/**
 * LOT STATUT-PAR-MAIL — « CLASSER CE MAIL » : LE CHOIX D'UN OU PLUSIEURS BIENS, ET DE LA PORTÉE.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 CE QUI MANQUAIT, ET QU'ARNO A DEMANDÉ. Pour classer un mail il fallait savoir d'avance quel lot viser, et le
 * désigner dans un sélecteur de cible — sans voir qui en était le propriétaire, ni qui l'occupait à la date du mail.
 * Cette fenêtre présente au contraire les biens PROPOSABLES, chacun avec ses parties À CETTE DATE, et laisse en
 * cocher PLUSIEURS : un mail parle parfois de deux appartements du même propriétaire.
 *
 * 🔴 DEUX CHOIX EXPLICITES, JAMAIS DEVINÉS :
 *   · LA PORTÉE — « Ce mail uniquement » (DÉFAUT) ou « Toute la conversation ». La seconde pose le même rattachement
 *     sur les mails de l'échange qui n'ont AUCUN classement manuel, et l'écrit noir sur blanc (« 3 mails classés »).
 *     Le défaut est le geste le plus étroit : c'est le moins regrettable des deux.
 *   · LA CIBLE — un ou plusieurs biens. Celui que l'automatisation a trouvé est PRÉ-COCHÉ et marqué « Recommandé
 *     (automatique) » : jamais une coche silencieuse, on doit pouvoir savoir d'où elle vient.
 *
 * 🔴 RIEN N'EST ÉCRIT AVANT LE CLIC SUR « Valider le classement ». Ouvrir cette fenêtre, cocher, décocher, changer
 * d'avis, fermer : aucune écriture. La validation est OBLIGATOIRE et c'est le seul moment où la base bouge.
 *
 * 🔴 ELLE N'OUVRE AUCUN SECOND CHEMIN D'ÉCRITURE. Elle appelle la porte existante — `POST` et `PATCH` sur
 * `/api/admin/gestion/rattachements` — avec son journal, son auteur et sa réversibilité. Un rattachement retiré passe
 * au statut « retiré » (`PATCH`), il n'est JAMAIS supprimé.
 *
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` : les types passent par `import type`, effacés à la compilation.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
export function ClasserMail({ messageId, filId, objet, onFerme, onFait, onGeste }: {
  messageId: number;
  /** L'échange, quand on le connaît : sans lui, la portée « toute la conversation » n'a pas de sens. */
  filId: number | null;
  objet?: string | null;
  onFerme: () => void;
  /** Appelé après une validation réussie, pour que l'écran recharge ses rattachements. */
  onFait?: () => void | Promise<void>;
  onGeste?: (message: string) => void;
}) {
  const [etat, setEtat] = useState<
    | { v: 'charge' }
    | {
        v: 'ok'; contexte: ContexteClassement; mailsSansManuel: number[]; existants: LienExistant[];
        /** 🔴 Les mails de la portée qui portent DÉJÀ une marque « hors gestion » vivante. */
        dejaHorsGestion: number[];
        /** La migration 266 est-elle appliquée ? Sinon l'option est GRISÉE, avec une info-bulle qui dit pourquoi. */
        horsGestionInstalle: boolean;
        /**
         * 🔴 LOT RATTACHER-EN-ECRIVANT — L'ÉCHANGE porte-t-il DÉJÀ la marque « Interne » ?
         * ⚠️ UN BOOLÉEN POUR L'ÉCHANGE, pas une liste de mails : la marque porte sur la conversation entière.
         */
        dejaInterne: boolean;
        /** La migration 281 est-elle appliquée ? Sinon l'option est GRISÉE, avec son motif. */
        interneInstalle: boolean;
      }
    | { v: 'erreur'; message: string }
  >({ v: 'charge' });
  const [portee, setPortee] = useState<PorteeClassement>('mail');
  const [coches, setCoches] = useState<string[] | null>(null);
  /**
   * 🔴 LA RÉPONSE CHOISIE. `biens` est le DÉFAUT : la règle métier dit qu'un mail de gestion concerne un bien, et
   * « hors gestion » est l'exception qu'on déclare — jamais celle qu'on trouve pré-cochée.
   */
  const [reponse, setReponse] = useState<'biens' | 'interne' | 'hors_gestion'>('biens');
  /**
   * 🔴 LOT RATTACHER-EN-ECRIVANT — « Annuler interne » est un geste À PART, comme « Annuler hors gestion » : il
   * se demande d'un bouton en haut de la fenêtre et s'exécute à la validation.
   */
  const [annulationInterne, setAnnulationInterne] = useState(false);
  /**
   * 🔴🔴 LOT RATTACHEMENT-CONVERSATION (16/10/2026) — LA CONVERSATION, telle que `/suivi` la lit : ses mails dans l'ordre
   * chronologique, et a-t-elle un suivi de fond ? `null` = pas lue (pas de conversation, ou lecture en échec) : le geste
   * reste alors celui d'avant, sur tout l'échange.
   */
  const [fil, setFil] = useState<{
    mails: number[]; nbPeriodes: number; nbExceptions: number; rattachee: boolean; interneEchange: boolean;
  } | null>(null);
  /**
   * La portée « Interne » choisie sur la glissière (règle C). `null` = aucune position : la validation attendrait un choix.
   */
  /* 🔴 LOT GESTION-DETACHER (Arno, 16/10/2026) — pour « Interne », la glissière part sur « One shot » (ce mail seul). */
  const [porteeInterne, setPorteeInterne] = useState<ChoixInterne | null>('mail');
  /** 🔴 RÈGLE A — la portée des biens au premier mail d'une conversation sans suivi : celle du bouton « Rattacher ». */
  const [porteeBiens, setPorteeBiens] = useState<ChoixInterne>('suite');
  const [motifHg, setMotifHg] = useState<string>('');
  /**
   * 🔴 LOT AFFECTATION-PAR-BIEN — LE CLASSEMENT PIÈCE PAR PIÈCE. Éteint par DÉFAUT : la règle d'avant ce lot, où
   * les pièces suivent leur mail, reste la règle. On ne l'allume que pour le cas qui le justifie — un même envoi
   * qui porte une quittance par appartement.
   */
  const [parPiece, setParPiece] = useState(false);
  /** Par pièce : la clé du bien choisi, ou `''` = « tous les biens cochés » (le défaut). */
  const [affectations, setAffectations] = useState<Record<number, string>>({});
  const [envoi, setEnvoi] = useState<{ en_cours: boolean; message: string | null }>({ en_cours: false, message: null });

  const charger = useCallback(async () => {
    setEtat({ v: 'charge' });
    try {
      /**
       * TROIS LECTURES, EN PARALLÈLE : les biens proposables, les mails de l'échange sans classement manuel, et les
       * rattachements déjà posés. La troisième est indispensable : sans elle on reposerait ce qui est déjà là (une
       * ligne de journal pour rien) et on ne saurait pas QUOI retirer quand on décoche.
       */
      const [rc, rp, rl] = await Promise.all([
        fetch(`/api/admin/gestion/classement?message=${messageId}`, { cache: 'no-store' }),
        filId === null
          ? Promise.resolve(null)
          : fetch(`/api/admin/gestion/classement?fil=${filId}&portee=1`, { cache: 'no-store' }),
        fetch(filId === null
          ? `/api/admin/gestion/rattachements?messages=${messageId}`
          : `/api/admin/gestion/rattachements?fil=${filId}`, { cache: 'no-store' }),
      ]);

      const dc = (await rc.json()) as { etat?: string; contexte?: ContexteClassement; message?: string };
      if (dc.etat !== 'ok' || !dc.contexte) {
        setEtat({ v: 'erreur', message: dc.message ?? 'Lecture impossible.' });
        return;
      }
      const dp = rp === null ? null : ((await rp.json()) as { etat?: string; mails?: number[] });
      const dl = (await rl.json()) as {
        etat?: string; data?: LienAffiche[] | Record<string, LienAffiche[]>;
      };

      /**
       * ⚠️ ON NE RETIENT QUE LES RATTACHEMENTS VERS UN LOT. Un lien vers un PROPRIÉTAIRE ou un LOCATAIRE existe
       * aussi, et cette fenêtre ne le propose pas : le compter parmi les « existants » le ferait retirer au premier
       * décochage, alors que personne ne l'a touché.
       */
      const brut = dl.etat !== 'ok' ? [] : Array.isArray(dl.data)
        ? dl.data : Object.values(dl.data ?? {}).flat();
      const existants: LienExistant[] = brut
        .filter((l) => l.statut === 'confirme' && l.cible.sorte === 'lot' && typeof l.cible.cle === 'string')
        .map((l) => ({ id: l.id, messageId: l.messageId, cle: String(l.cible.cle) }));

      /**
       * 🔴 LA QUATRIÈME LECTURE : les marques « hors gestion » de la portée. Elle vient APRÈS les trois autres
       * parce qu'elle a besoin de la liste des mails de l'échange, que la deuxième vient de rendre. Une table dont
       * la migration peut manquer : `sans_schema` n'est pas une erreur, c'est l'état qui grise l'option.
       */
      const mails = dp?.mails ?? [messageId];
      let dejaHorsGestion: number[] = [];
      let horsGestionInstalle = false;
      try {
        const ids = [...new Set([messageId, ...mails])];
        const rh = await fetch(`/api/admin/gestion/hors-gestion?messages=${ids.join(',')}`, { cache: 'no-store' });
        const dh = (await rh.json()) as { etat?: string; data?: Record<string, unknown> };
        horsGestionInstalle = dh.etat === 'ok';
        dejaHorsGestion = Object.keys(dh.data ?? {}).map(Number).filter((n) => Number.isSafeInteger(n));
      } catch { /* l'option reste grisée : on ne propose pas un geste dont on ne sait pas s'il aboutira */ }

      /**
       * 🔴 LA CINQUIÈME LECTURE : la marque « Interne » de l'ÉCHANGE. Sur `filId` et non sur les mails — c'est
       * toute la différence avec « hors gestion » juste au-dessus (voir l'encadré de `interneRepo`).
       *
       * ⚠️ SANS ÉCHANGE (un mail isolé), LE GESTE N'A PAS DE CIBLE : l'option reste grisée, et elle le dit.
       */
      let dejaInterne = false;
      let interneInstalle = false;
      if (filId !== null) {
        try {
          const ri = await fetch(`/api/admin/gestion/interne?fils=${filId}`, { cache: 'no-store' });
          const di = (await ri.json()) as { etat?: string; data?: Record<string, unknown> };
          interneInstalle = di.etat === 'ok';
          dejaInterne = Object.keys(di.data ?? {}).length > 0;
        } catch { /* l'option reste grisée : on ne propose pas un geste dont on ne sait pas s'il aboutira */ }
      }

      /* 🔴🔴 LOT RATTACHEMENT-CONVERSATION — lecture seule, silencieuse en cas d'échec (le geste reste celui d'avant). */
      if (filId !== null) {
        try {
          const rs = await fetch(`/api/admin/gestion/suivi?fil=${filId}&message=${messageId}`, { cache: 'no-store' });
          const ds = (await rs.json()) as {
            etat?: string; mails?: number[]; periodes?: unknown[]; exceptions?: unknown[]; rattachee?: boolean;
            interneEchange?: boolean;
          };
          setFil(ds.etat === 'ok' && Array.isArray(ds.mails) ? {
            mails: ds.mails.map(Number), nbPeriodes: ds.periodes?.length ?? 0, nbExceptions: ds.exceptions?.length ?? 0,
            rattachee: ds.rattachee === true, interneEchange: ds.interneEchange === true,
          } : null);
        } catch { setFil(null); }
      }

      setEtat({
        v: 'ok', contexte: dc.contexte, mailsSansManuel: mails, existants, dejaHorsGestion, horsGestionInstalle,
        dejaInterne, interneInstalle,
      });
      /**
       * 🔴 LA PRÉ-COCHE : le bien recommandé par l'automatisation, et ceux déjà rattachés. Elle n'est posée QU'UNE
       * FOIS, au chargement — si on la recalculait, décocher le bien recommandé le recocherait aussitôt.
       */
      setCoches(dc.contexte.biens.filter((b) => b.recommande || b.dejaRattache).map((b) => b.cle));
    } catch {
      setEtat({ v: 'erreur', message: 'La lecture des biens n’a pas abouti.' });
    }
  }, [messageId, filId]);

  useEffect(() => { void charger(); }, [charger]);

  const selection = coches ?? [];
  /** Ce mail porte-t-il DÉJÀ une marque ? C'est ce qui fait apparaître « Annuler hors gestion ». */
  const dejaMarque = etat.v === 'ok' && etat.dejaHorsGestion.includes(messageId);
  const installe = etat.v === 'ok' && etat.horsGestionInstalle;
  /** 🔴 LOT RATTACHER-EN-ECRIVANT — les deux mêmes dérivés, pour « Interne ». */
  const dejaMarqueInterne = etat.v === 'ok' && etat.dejaInterne;
  /** ⚠️ SANS ÉCHANGE, LE GESTE N'A PAS DE CIBLE : l'option reste inactive, et le titre dit pourquoi. */
  const interneInstalle = etat.v === 'ok' && etat.interneInstalle && filId !== null;
  const motifInterneInactif = filId === null
    ? 'Ce mail n’appartient à aucune conversation : « Interne » porte sur un échange.'
    : 'Mise à jour de la base à appliquer (migration 281) : le statut « Interne » n’est pas encore installé sur '
      + 'cette base.';
  /** Le geste demandé, quand c'en est un. `annuler` est porté par son propre bouton, pas par la validation. */
  const [annulation, setAnnulation] = useState(false);
  const gesteHg: GesteHorsGestion | null = annulation ? { geste: 'annuler' }
    : reponse === 'hors_gestion' ? { geste: 'marquer', motif: motifHg === '' ? null : motifHg } : null;

  /** Le plan, recalculé à chaque coche : c'est LUI qui écrit la phrase du bas, jamais un compte fait à la main. */
  const plan = useMemo(() => etat.v !== 'ok' ? null : planClassement({
    messageId, portee, mailsSansManuel: etat.mailsSansManuel, selection, existants: etat.existants,
    horsGestion: gesteHg, dejaHorsGestion: etat.dejaHorsGestion,
    pieces: !parPiece ? [] : (etat.contexte.pieces ?? []).map((p) => ({
      pieceId: p.pieceId, cle: affectations[p.pieceId] === undefined || affectations[p.pieceId] === ''
        ? null : affectations[p.pieceId],
    })),
  }), [etat, messageId, portee, selection, gesteHg, parPiece, affectations]);

  /** Y a-t-il quelque chose à faire ? La validation est INACTIVE tant que non — et la phrase du bas le DIT. */
  /**
   * 🔴 LOT RATTACHER-EN-ECRIVANT — LES DEUX GESTES « INTERNE » NE PASSENT PAS PAR `planClassement`, et c'est
   * délibéré : ce module pur raisonne sur des MAILS (il compose des listes de `messageId`), alors qu'« Interne »
   * porte sur un ÉCHANGE. Lui faire porter les deux unités l'aurait obligé à distinguer, dans chacune de ses
   * listes, ce qui est un mail de ce qui est un échange — pour un geste qui n'a jamais qu'une seule cible.
   * Ils sont donc décidés ici, en deux booléens, et exécutés à la validation comme les autres.
   */
  const aMarquerInterne = reponse === 'interne' && interneInstalle && !dejaMarqueInterne;
  /**
   * 🔴🔴 LOT RATTACHEMENT-CONVERSATION — RÈGLE C D'ARNO : conversation sans suivi de fond, mail qui n'est pas le premier
   * ⇒ on DEMANDE la portée (glissière). Premier mail (A) ou conversation déjà suivie (B) : le geste d'avant, inchangé.
   */
  const demanderPortee = aMarquerInterne && fil !== null && porteeInterneADemander({
    messageId, mails: fil.mails, nbPeriodes: fil.nbPeriodes, nbExceptions: fil.nbExceptions,
    rattachee: fil.rattachee, interneEchange: dejaMarqueInterne || fil.interneEchange,
  });
  /**
   * ══ 🔴🔴 LOT RATTACHEMENT-CONVERSATION — RÈGLE A, DÉCISION D'ARNO (16/10/2026) ═══════════════════════════════════════
   * « Rattacher le premier mail d'une conversation à un ou plusieurs biens depuis cette fenêtre fixe le suivi de fond,
   * exactement comme le bouton “Rattacher”. » Premier mail, conversation SANS suivi de fond, des biens cochés et pas de
   * classement par pièce ⇒ la décision part à `/api/admin/gestion/suivi` (la porte du bouton « Rattacher »), avec la
   * glissière à trois positions de ce bouton, sur « Ce mail + futurs échanges » comme au premier rattachement.
   * Tous les autres cas : le geste d'avant, inchangé.
   */
  const premierSansFond = fil !== null && filId !== null && fil.mails.length > 0 && fil.mails[0] === messageId
    && fil.nbPeriodes === 0 && fil.nbExceptions === 0 && !fil.rattachee && !fil.interneEchange && !dejaMarqueInterne;
  const parLeSuiviDeFond = premierSansFond && reponse === 'biens' && !parPiece && !annulation;
  const aAnnulerInterne = interneInstalle && dejaMarqueInterne
    // Annuler explicitement, OU rattacher un bien : le second lève la marque, exactement comme pour hors gestion.
    && (annulationInterne || (plan !== null && plan.aPoser.length > 0));
  const aFaire = !(demanderPortee && porteeInterne === null) && plan !== null && (plan.aPoser.length > 0 || plan.aPoserPieces.length > 0 || plan.aRetirer.length > 0
    || plan.aMarquerHorsGestion.length > 0 || plan.aAnnulerHorsGestion.length > 0
    || aMarquerInterne || aAnnulerInterne);

  const basculer = (cle: string) => setCoches((c) => {
    const l = c ?? [];
    return l.includes(cle) ? l.filter((x) => x !== cle) : [...l, cle];
  });

  /**
   * ══ LA VALIDATION — LE SEUL MOMENT OÙ LA BASE BOUGE ═══════════════════════════════════════════════════════════
   *
   * ⚠️ UN APPEL APRÈS L'AUTRE, PAS EN PARALLÈLE. Les rattachements d'un même mail se posent dans une transaction qui
   * lit avant d'écrire (pour confirmer un candidat au lieu d'en créer un second) : deux appels concurrents sur le
   * même mail se marcheraient dessus.
   *
   * ⚠️ ON NE S'ARRÊTE PAS AU PREMIER ÉCHEC, ON LES COMPTE. S'arrêter laisserait un classement à moitié posé sans le
   * dire ; on fait donc tout ce qui peut l'être et on annonce exactement ce qui a manqué.
   */
  const valider = async () => {
    if (plan === null || !aFaire) return;
    /* 🔴🔴 LOT HISTORIQUE-SORTIE-PAR-BIEN-ET-SIX-BOUTONS — un bien décoché ne se retire plus : le mail sort du suivi de
       CE bien (restaurable), et on le demande d'abord, avec la phrase d'Arno. Aucun bien décoché : aucune question. */
    if (plan.aRetirer.length > 0 && etat.v === 'ok') {
      const ok = await confirmerSortieDesBiens(etat.existants.filter((l) => plan.aRetirer.includes(l.id))
        .map((l) => etat.contexte.biens.find((b) => b.cle === l.cle)?.libelle ?? `lot ${l.cle}`));
      if (!ok) return;
    }
    setEnvoi({ en_cours: true, message: null });
    /* 🔴🔴 LOT RATTACHEMENT-CONVERSATION — RÈGLE A : le premier mail fixe le suivi de fond, par la porte du bouton
       « Rattacher » (une seule requête, qui porte la décision entière ; la projection pose les liens des mails suivants). */
    if (parLeSuiviDeFond && selection.length > 0 && etat.v === 'ok') {
      try {
        const res = await fetch('/api/admin/gestion/suivi', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filId, messageId, choix: porteeBiens,
            classement: { sorte: 'biens', biens: selection.map((cle) => ({
              cle, libelle: etat.contexte.biens.find((b) => b.cle === cle)?.libelle ?? cle })) },
          }),
        });
        const d = (await res.json().catch(() => ({}))) as { ok?: boolean; erreur?: string };
        if (!res.ok || d.ok !== true) { setEnvoi({ en_cours: false, message: d.erreur ?? 'Le geste n’a pas abouti.' }); return; }
      } catch { setEnvoi({ en_cours: false, message: 'Le serveur n’a pas répondu.' }); return; }
      setEnvoi({ en_cours: false, message: null });
      onGeste?.(porteeBiens === 'mail' ? 'Rattachement one shot enregistré.'
        : porteeBiens === 'suite' ? 'Suivi de fond posé : les mails suivants de la conversation suivent ce rattachement.'
          : 'Toute la conversation a été rattachée.');
      await onFait?.();
      onFerme();
      return;
    }
    let faits = 0;
    const ratés: string[] = [];

    for (const p of plan.aPoser) {
      try {
        const res = await fetch('/api/admin/gestion/rattachements', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messageId: p.messageId, cible: { sorte: 'lot', cle: p.cle },
            motif: portee === 'conversation' ? 'classé à la main (toute la conversation)' : 'classé à la main',
          }),
        });
        if (res.ok) faits += 1;
        else ratés.push(`mail nº ${p.messageId}`);
      } catch { ratés.push(`mail nº ${p.messageId}`); }
    }
    /**
     * LES PIÈCES RANGÉES À PART — après les rattachements du mail, et par la MÊME porte, avec `pieceId`. Une ligne
     * avec `piece_id` AJOUTE de la précision pour cette pièce ; elle ne retire jamais celle du mail (convention du
     * lot RATTACHEMENT-1). Elles sont donc journalisées et réversibles comme toutes les autres.
     */
    for (const p of plan.aPoserPieces) {
      try {
        const res = await fetch('/api/admin/gestion/rattachements', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messageId: p.messageId, pieceId: p.pieceId, cible: { sorte: 'lot', cle: p.cle },
            motif: 'pièce jointe classée séparément à la main',
          }),
        });
        if (res.ok) faits += 1;
        else ratés.push(`pièce nº ${p.pieceId}`);
      } catch { ratés.push(`pièce nº ${p.pieceId}`); }
    }
    for (const id of plan.aRetirer) {
      try {
        const res = await fetch('/api/admin/gestion/rattachements', {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          // ⚠️ « retire » demandé, « sorti du suivi » de ce bien appliqué par le serveur (`changerStatut`).
          body: JSON.stringify({ lienId: id, statut: 'retire', motif: 'décoché lors du classement du mail' }),
        });
        if (res.ok) faits += 1;
        else ratés.push(`retrait nº ${id}`);
      } catch { ratés.push(`retrait nº ${id}`); }
    }

    /**
     * ══ 🔴 LES GESTES « HORS GESTION » — APRÈS les rattachements, et jamais à leur place ═══════════════════════
     * Après, parce que poser un bien LÈVE la marque côté serveur : annuler d'abord puis rattacher donnerait deux
     * écritures pour le même fait. Un seul appel pour toute la liste de mails : la route les prend en lot.
     */
    if (plan.aMarquerHorsGestion.length > 0) {
      try {
        const res = await fetch('/api/admin/gestion/hors-gestion', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          /* 🔴 LOT TRACE-ONE-SHOT (342) — la portée choisie dans cette fenêtre est enregistrée avec la marque. */
          body: JSON.stringify({ messageIds: plan.aMarquerHorsGestion, motif: plan.motifHorsGestion, portee }),
        });
        if (res.ok) faits += 1;
        else ratés.push('marquage hors gestion');
      } catch { ratés.push('marquage hors gestion'); }
    }
    if (plan.aAnnulerHorsGestion.length > 0) {
      try {
        const res = await fetch('/api/admin/gestion/hors-gestion', {
          method: 'DELETE', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messageIds: plan.aAnnulerHorsGestion,
            motif: annulation ? 'annulé à la main' : 'levé : un bien a été rattaché à ce mail',
          }),
        });
        if (res.ok) faits += 1;
        else ratés.push('annulation hors gestion');
      } catch { ratés.push('annulation hors gestion'); }
    }

    /**
     * ══ 🔴 LOT RATTACHER-EN-ECRIVANT — LES GESTES « INTERNE », APRÈS les rattachements ═════════════════════════
     * Même ordre et même raison que « hors gestion » juste au-dessus : poser un bien lève la marque côté serveur,
     * donc annuler d'abord puis rattacher donnerait deux écritures pour le même fait.
     */
    if (filId !== null && aMarquerInterne) {
      try {
        const res = await fetch('/api/admin/gestion/interne', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          /* 🔴🔴 LOT RATTACHEMENT-CONVERSATION — la portée demandée part avec le geste, comme depuis l'encart. */
          body: JSON.stringify(demanderPortee && fil !== null
            ? { filIds: [filId], messageId, mails: fil.mails, choix: porteeInterne }
            : { filIds: [filId] }),
        });
        if (res.ok) faits += 1; else ratés.push('marquage interne');
      } catch { ratés.push('marquage interne'); }
    }
    if (filId !== null && aAnnulerInterne) {
      try {
        const res = await fetch('/api/admin/gestion/interne', {
          method: 'DELETE', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filIds: [filId],
            motif: annulationInterne ? 'annulé à la main' : 'levé : un bien a été rattaché à cet échange',
          }),
        });
        if (res.ok) faits += 1; else ratés.push('annulation interne');
      } catch { ratés.push('annulation interne'); }
    }

    setEnvoi({ en_cours: false, message: null });
    if (ratés.length > 0) {
      setEnvoi({
        en_cours: false,
        message: `${faits} geste(s) enregistré(s), ${ratés.length} en échec (${ratés.slice(0, 3).join(', ')}).`,
      });
      await charger();
      return;
    }
    onGeste?.(plan.resume);
    await onFait?.();
    onFerme();
  };

  const contexte = etat.v === 'ok' ? etat.contexte : null;
  /** La portée élargie n'a de sens que s'il y a un AUTRE mail à classer dans l'échange. Sinon elle est désactivée. */
  const autresMails = etat.v === 'ok' ? etat.mailsSansManuel.filter((m) => m !== messageId).length : 0;

  return (
    <div className="mrt-voile" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onFerme(); }}>
      <style>{CSS_MODIFIER_RATTACHEMENT}</style>
      <style>{CSS_CLASSER_MAIL}</style>
      <div className="mrt clm" role="dialog" aria-modal="true" aria-labelledby="clm-titre"
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onFerme(); } }}>
        <h2 className="mrt-titre" id="clm-titre">Classer ce mail</h2>
        {objet && <p className="clm-objet">{objet}</p>}

        {/* ══ 🔴 CE MAIL EST DÉJÀ MARQUÉ — on le DIT, et on offre le geste inverse tout de suite ════════════════
            Le bouton est ici, en haut, et non caché au fond d'une option : annuler une marque est le geste qu'on
            vient faire quand on rouvre cette fenêtre sur un mail gris. */}
        {dejaMarque && (
          <p className="clm-marque-vive">
            <span className="clm-capsule-gris">Hors gestion</span>
            {' '}Ce mail est marqué comme ne concernant aucun bien.
            {' '}
            <button type="button" className="gst-lien-bouton" disabled={envoi.en_cours}
              onClick={() => { setAnnulation(true); setReponse('biens'); }}>
              Annuler hors gestion
            </button>
            {annulation && <span className="clm-note"> — sera annulé à la validation.</span>}
          </p>
        )}

        {/* ══ 🔴 LOT RATTACHER-EN-ECRIVANT — CET ÉCHANGE EST DÉJÀ « INTERNE » ═════════════════════════════════
            Le jumeau du bandeau ci-dessus, pour la marque qui porte sur la CONVERSATION. La phrase le dit
            explicitement (« cette conversation ») : sans cela, on chercherait pourquoi un mail qu'on n'a jamais
            touché porte une capsule verte. */}
        {dejaMarqueInterne && (
          <p className="clm-marque-vive">
            <span className="clm-capsule-verte">Interne</span>
            {' '}Cette conversation est marquée comme un échange entre collègues : il n’y a pas de bien à y
            rattacher, réponses comprises.
            {' '}
            <button type="button" className="gst-lien-bouton" disabled={envoi.en_cours}
              onClick={() => { setAnnulationInterne(true); setReponse('biens'); }}>
              Annuler interne
            </button>
            {annulationInterne && <span className="clm-note"> — sera annulé à la validation.</span>}
          </p>
        )}

        {etat.v === 'charge' && <p className="gst-info" role="status">Lecture des biens possibles…</p>}
        {etat.v === 'erreur' && <p className="gst-tronc" role="alert">{etat.message}</p>}

        {/* ⚠️ L'ANNUAIRE OU LA MIGRATION ABSENTS SONT UN ÉTAT, PAS UNE PANNE : on le DIT. Une liste vide se lirait
            « aucun bien ne correspond », ce qui serait faux. */}
        {contexte && !contexte.disponible && (
          <p className="gst-tronc">
            Le classement n’est pas encore installé sur cette base (annuaire des biens ou mise à jour 257 à appliquer).
          </p>
        )}

        {contexte?.disponible && (
          <>
            <p className="clm-date">
              {contexte.dateMail
                ? <>Mail du <strong>{contexte.dateMail.slice(0, 10).split('-').reverse().join('/')}</strong>{' '}
                  — les parties affichées sont celles de <strong>cette date</strong>.</>
                : 'Date du mail inconnue : les parties affichées sont celles d’aujourd’hui.'}
            </p>

            {/* ══ 🔴 QUE FAIRE DE CE MAIL — DEUX RÉPONSES QUI S'EXCLUENT ═══════════════════════════════════════
                Un mail concerne un ou plusieurs BIENS, ou il n'en concerne AUCUN. Les deux ne peuvent pas être
                vraies à la fois : cocher un bien ET « hors gestion » enregistrerait une contradiction.
                🔴 « Rattacher » EST LE DÉFAUT. « Hors gestion » est l'exception qu'on déclare, jamais celle qu'on
                trouve pré-cochée — et elle n'est JAMAIS posée automatiquement (règle métier ④). */}
            <fieldset className="clm-bloc">
              <legend className="clm-legende"><PastilleBloc n={1} />Que faire de ce mail ?</legend>
              <label className="clm-choix">
                <input type="radio" name="clm-reponse" checked={reponse === 'biens'}
                  onChange={() => { setReponse('biens'); setAnnulation(false); }} />
                <span>Le rattacher à un ou plusieurs biens</span>
              </label>
              {/* ══ 🔴 LOT RATTACHER-EN-ECRIVANT — « INTERNE », ENTRE LES DEUX AUTRES ════════════════════════
                  Sa place suit son rang dans la priorité des capsules (Classé > Auto > INTERNE > Hors gestion) :
                  la liste des réponses et l'ordre des statuts disent la même chose, dans le même ordre.

                  🔴 CE QU'IL AJOUTE À « HORS GESTION », qui pourrait sembler le couvrir : il dit POURQUOI il n'y
                  a pas de bien — c'est un échange entre collègues — et il porte sur la CONVERSATION, donc la
                  réponse du collègue en hérite. « Hors gestion » ne fait ni l'un ni l'autre. */}
              <label className={`clm-choix${interneInstalle ? '' : ' clm-choix--inactif'}`}
                title={interneInstalle ? undefined : motifInterneInactif}>
                <input type="radio" name="clm-reponse" checked={reponse === 'interne'} disabled={!interneInstalle}
                  onChange={() => {
                    setReponse('interne'); setAnnulation(false); setAnnulationInterne(false); setCoches([]);
                  }} />
                <span>
                  Interne — échange entre collègues, aucun bien à rattacher
                  {!interneInstalle && ' (pas encore installé sur cette base)'}
                </span>
              </label>
              {reponse === 'interne' && demanderPortee && (
                <div className="clm-portee-interne">
                  <p className="clm-note"><strong>Quel type de suivi appliquer ?</strong> Ce mail n’est pas le premier de
                    la conversation, et la conversation n’a pas encore de suivi.</p>
                  <style>{CSS_GLISSIERE_PORTEE}</style>
                  <GlissierePortee position={porteeInterne === null ? null : positionDuChoix(porteeInterne)} modification
                    positions={POSITIONS_INTERNE} libelleGroupe="Portée du marquage « Interne »" desactivee={envoi.en_cours}
                    onChoisir={(p) => setPorteeInterne(choixDeLaPosition(p))} />
                  <p className="clm-note" role="note">{porteeInterne === null
                    ? 'Choisissez le type de suivi : One shot, Ce mail + futurs échanges ou Toute la conversation. Aucun mail '
                      + 'plus ancien ne change sans que l’option choisie le dise.'
                    : phrasePorteeInterne(porteeInterne)}</p>
                </div>
              )}
              {reponse === 'interne' && !demanderPortee && (
                <p className="clm-note">
                  La marque vaut pour TOUTE la conversation : la réponse d’un collègue héritera du même statut.
                  Rattacher un bien la lève.
                </p>
              )}
              <label className={`clm-choix${installe ? '' : ' clm-choix--inactif'}`}
                title={installe ? undefined
                  : 'Mise à jour de la base à appliquer (migration 266) : le marquage « hors gestion » n’est pas '
                    + 'encore installé sur cette base.'}>
                <input type="radio" name="clm-reponse" checked={reponse === 'hors_gestion'} disabled={!installe}
                  onChange={() => {
                    setReponse('hors_gestion'); setAnnulation(false); setAnnulationInterne(false); setCoches([]);
                  }} />
                <span>
                  Hors gestion — ce mail ne concerne aucun bien
                  {!installe && ' (pas encore installé sur cette base)'}
                </span>
              </label>
              {/* LE MOTIF EST FACULTATIF : exiger une justification ferait cocher n'importe laquelle. */}
              {reponse === 'hors_gestion' && (
                <p className="clm-motif">
                  <label htmlFor="clm-motif-select">Motif (facultatif)</label>{' '}
                  <select id="clm-motif-select" className="clm-select" value={motifHg}
                    onChange={(e) => setMotifHg(e.target.value)}>
                    <option value="">non précisé</option>
                    {MOTIFS_HORS_GESTION.map((m) => <option key={m.cle} value={m.cle}>{m.mot}</option>)}
                  </select>
                </p>
              )}
            </fieldset>

            {/* ══ 🔴🔴 LOT RATTACHEMENT-CONVERSATION — RÈGLE A : premier mail d'une conversation sans suivi de fond. La
                portée est celle du bouton « Rattacher » (même glissière, mêmes trois positions, « Ce mail + futurs
                échanges » d'emblée) : elle remplace ici, et ici seulement, les deux choix ci-dessous. */}
            {parLeSuiviDeFond && (
              <fieldset className="clm-bloc">
                <legend className="clm-legende"><PastilleBloc n={2} />Portée du suivi</legend>
                <p className="clm-note">Premier mail de la conversation : son rattachement devient le suivi de fond.</p>
                <style>{CSS_GLISSIERE_PORTEE}</style>
                <GlissierePortee position={positionDuChoix(porteeBiens)} modification positions={POSITIONS_INTERNE}
                  libelleGroupe="Portée du suivi de ce mail" desactivee={envoi.en_cours}
                  onChoisir={(p) => setPorteeBiens(choixDeLaPosition(p))} />
                <p className="clm-note" role="note">{definitionAffichee(
                  porteeBiens === 'mail' ? 'one_shot' : porteeBiens, selection.length)}</p>
              </fieldset>
            )}
            {/* ══ 🔴 LA PORTÉE — UN CHOIX EXPLICITE, « ce mail » PAR DÉFAUT ═══════════════════════════════════════ */}
            {!parLeSuiviDeFond && (
            <fieldset className="clm-bloc">
              <legend className="clm-legende"><PastilleBloc n={2} />Portée</legend>
              <label className="clm-choix">
                <input type="radio" name="clm-portee" checked={portee === 'mail'}
                  onChange={() => setPortee('mail')} />
                <span>Ce mail uniquement</span>
              </label>
              <label className={`clm-choix${autresMails === 0 ? ' clm-choix--inactif' : ''}`}>
                <input type="radio" name="clm-portee" checked={portee === 'conversation'}
                  disabled={autresMails === 0} onChange={() => setPortee('conversation')} />
                <span>
                  Toute la conversation
                  {autresMails === 0
                    ? ' — aucun autre mail de l’échange n’est à classer'
                    : ` — ${autresMails + 1} mails sans classement posé à la main`}
                </span>
              </label>
              {/* On DIT ce que la portée élargie ne fait pas : elle ajoute, elle ne défait rien ailleurs. */}
              {portee === 'conversation' && (
                <p className="clm-note">
                  Les mails déjà classés à la main par quelqu’un restent intacts ; un retrait ne porte que sur ce mail.
                </p>
              )}
            </fieldset>
            )}

            {/* ══ 🔴 LA CIBLE — UN OU PLUSIEURS BIENS, AVEC LEURS PARTIES À LA DATE DU MAIL ═════════════════════ */}
            <fieldset className="clm-bloc">
              <legend className="clm-legende">
                <PastilleBloc n={3} />Bien concerné
                {contexte.proprietaire && <> — biens de <strong>{contexte.proprietaire.nom}</strong></>}
              </legend>
              {contexte.biens.length === 0 && (
                <p className="clm-note">
                  Aucun bien ne se rattache automatiquement à ce mail. Le sélecteur de cible complet reste disponible
                  depuis le bandeau « Rattaché à » du message.
                </p>
              )}
              <ul className="clm-biens">
                {contexte.biens.map((b) => (
                  <li key={b.cle} className="clm-bien">
                    <label className={`clm-choix${reponse === 'hors_gestion' ? ' clm-choix--inactif' : ''}`}>
                      {/* ⚠️ DÉSACTIVÉES, PAS CACHÉES, quand « hors gestion » est choisi : on doit voir ce à quoi
                          on renonce, et rebasculer d'un clic sans que la liste ait bougé sous les yeux. */}
                      <input type="checkbox" checked={selection.includes(b.cle)} disabled={reponse === 'hors_gestion'}
                        onChange={() => basculer(b.cle)} />
                      <span className="clm-bien-nom">{b.libelle}</span>
                    </label>
                    {/* 🔴 LE MOTIF EST ÉCRIT EN CLAIR, TOUJOURS — lot AFFECTATION-PAR-BIEN. On doit savoir
                        POURQUOI ce bien est proposé, et pourquoi sa case est cochée ou non, sans rouvrir le code. */}
                    <p className="clm-marques">
                      <span className={`clm-marque${b.certitude === 'quasi_certaine' ? ' clm-marque--reco' : ''}`}>
                        {b.certitude === 'quasi_certaine' ? 'Quasi certain' : 'À trancher'}
                      </span>
                      {b.dejaRattache && <span className="clm-marque">déjà rattaché à ce mail</span>}
                      {b.typeBien && <span className="clm-marque clm-marque--muet">{b.typeBien}</span>}
                    </p>
                    <p className="clm-motif-bien">{b.motif}</p>
                    <ul className="clm-parties">
                      {b.parties.length === 0 && <li className="clm-partie">aucune partie connue à cette date</li>}
                      {b.parties.map((p) => (
                        <li key={`${p.role}|${p.cle}`} className="clm-partie">
                          <span className="clm-role">{p.role === 'proprietaire' ? 'propriétaire' : 'locataire'}</span>
                          {' '}{p.nom}
                          {p.depuis && <span className="clm-periode"> — depuis le {p.depuis}</span>}
                          {p.jusqua && <span className="clm-periode"> jusqu’au {p.jusqua}</span>}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </fieldset>

            {/* ══ 🔴 LOT AFFECTATION-PAR-BIEN — CLASSER CHAQUE PIÈCE JOINTE SÉPARÉMENT ═══════════════════════
                Proposé SEULEMENT quand la question se pose : plusieurs biens cochés, et au moins une pièce. Sinon
                l'option n'aurait aucun sens et encombrerait la fenêtre.
                🔴 ÉTEINT PAR DÉFAUT : la règle d'avant ce lot — les pièces suivent leur mail, donc tous les biens
                cochés — reste la règle. On ne l'allume que pour le cas qui le justifie. */}
            {/* ⚠️ `contexte.pieces ?? []` ET NON `contexte.pieces` : une réponse de serveur plus ancienne que ce
                lot ne porte pas du tout le champ, et `undefined.length` ferait tomber TOUTE la fenêtre. Un écran ne
                doit jamais s'écrouler parce qu'un serveur lui parle un langage d'hier — c'est le piège déjà
                rencontré sur `classement`, `nonLus` et `pleinTexte`, attrapé chaque fois par la suite de tests. */}
            {reponse === 'biens' && selection.length > 1 && (contexte.pieces ?? []).length > 0 && (
              <fieldset className="clm-bloc">
                <legend className="clm-legende"><PastilleBloc n={4} />Pièces jointes</legend>
                <label className="clm-choix">
                  <input type="checkbox" checked={parPiece} onChange={() => setParPiece((v) => !v)} />
                  <span>
                    Classer chaque pièce jointe séparément
                    <span className="clm-note"> — par défaut, elles suivent le mail et vont dans tous les biens cochés.</span>
                  </span>
                </label>
                {parPiece && (
                  <ul className="clm-pieces">
                    {(contexte.pieces ?? []).map((pj) => (
                      <li key={pj.pieceId} className="clm-piece">
                        {/* La VIGNETTE quand elle existe ; sinon rien, jamais une image cassée. */}
                        {pj.miniature
                          // eslint-disable-next-line @next/next/no-img-element -- fichier privé servi par une route
                          ? <img className="clm-vignette" alt=""
                            src={`/api/admin/gestion/pieces/${pj.pieceId}/miniature`}
                            loading="lazy" decoding="async" />
                          : <span className="clm-vignette clm-vignette--vide" aria-hidden="true">PJ</span>}
                        <span className="clm-piece-nom">{pj.nom}</span>
                        <label className="clm-piece-choix">
                          <span className="clm-piece-label">Bien</span>
                          <select className="clm-select" value={affectations[pj.pieceId] ?? ''}
                            onChange={(e) => setAffectations((a) => ({ ...a, [pj.pieceId]: e.target.value }))}>
                            {/* « Tous » EST le défaut, et il est écrit : une liste qui s'ouvre sur un bien précis
                                ferait croire qu'un choix a déjà été fait. */}
                            <option value="">tous les biens cochés</option>
                            {contexte.biens.filter((b) => selection.includes(b.cle)).map((b) => (
                              <option key={b.cle} value={b.cle}>{b.libelle}</option>
                            ))}
                          </select>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </fieldset>
            )}

            {reponse === 'hors_gestion' && (
              <p className="clm-note clm-note--large">
                « Hors gestion » et un rattachement à un bien s’excluent : les biens ci-dessus sont donc
                inactifs, et les rattachements déjà posés sur ce mail passeront au statut « retiré » (jamais
                supprimés). Rattacher un bien plus tard lèvera la marque.
              </p>
            )}

            {/* ══ CE QUE LA VALIDATION VA FAIRE, DIT AVANT DE LA FAIRE ══════════════════════════════════════════ */}
            {plan && <p className="clm-resume" role="status">{plan.resume}</p>}
            {/* ══ 🔴🔴 LOT PIECES-RECUPEREES-ET-INTERNE-SYMETRIQUE, POINT 2 — LES BIENS SONT NOMMÉS, PAS COMPTÉS ══

                DÉCISION D'ARNO (04/10/2026) : « AVANT d'appliquer, un message clair : “Marquer interne détachera :
                <liste des biens>” ».

                🔴 CETTE FENÊTRE DÉTACHAIT DÉJÀ LES BIENS quand on coche « Interne » : choisir cette réponse vide
                la sélection, et `planClassement` met alors tous les liens du mail dans `aRetirer`. Ce qui manquait
                est le MOT : son résumé disait « 2 rattachements retirés », un compte dont on ne peut rien déduire.
                On ne décide pas de détacher sans savoir QUOI.

                ⚠️ LE RÉSUMÉ RESTE AU-DESSUS, inchangé : il porte les autres conséquences du geste (mails classés,
                marques levées, pièces rangées). Cette phrase s'ajoute, elle ne remplace rien. */}
            {plan !== null && reponse === 'interne' && plan.aRetirer.length > 0 && etat.v === 'ok' && (
              <p className="clm-resume clm-resume--detache" role="status">
                {/* ⚠️ LE LIBELLÉ VIENT DU CATALOGUE DE CETTE FENÊTRE, avec repli sur le numéro de lot : `LienExistant`
                    ne porte que la clé, et c'est voulu — il sert au PLAN, pas à l'affichage. Inventer un nom ici
                    serait pire qu'un numéro. */}
                {messageDetachement(etat.existants
                  .filter((l) => plan.aRetirer.includes(l.id))
                  .map((l) => ({
                    lienId: l.id,
                    libelle: etat.contexte.biens.find((b) => b.cle === l.cle)?.libelle ?? `lot ${l.cle}`,
                  })))}
              </p>
            )}
          </>
        )}

        {envoi.message && <p className="gst-tronc" role="alert">{envoi.message}</p>}

        <div className="mrt-boutons">
          <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={onFerme} disabled={envoi.en_cours}>
            Annuler
          </button>
          <button type="button" className="svv-btn gst-btn" onClick={() => void valider()}
            disabled={envoi.en_cours || !aFaire}>
            {envoi.en_cours ? 'Enregistrement…' : 'Valider le classement'}
          </button>
        </div>
      </div>
    </div>
  );
}

export const CSS_CLASSER_MAIL = `
.clm{max-width:44rem}
.clm-objet{margin:-6px 0 8px;font-size:.85rem;color:var(--color-svv-muted);overflow-wrap:anywhere}
.clm-date{margin:0 0 10px;font-size:.82rem;color:var(--color-svv-ink)}
.clm-bloc{margin:0 0 12px;padding:10px 12px;border:1px solid var(--color-svv-line);border-radius:10px;min-width:0}
.clm-legende{padding:0 .3rem;font-size:.78rem;font-weight:700;color:var(--color-svv-muted)}
.clm-choix{display:flex;align-items:flex-start;gap:.5rem;min-height:32px;padding:.15rem 0;font-size:.88rem;
  color:var(--color-svv-ink);cursor:pointer}
.clm-choix input{margin-top:.25rem;flex:0 0 auto}
.clm-choix--inactif{color:var(--color-svv-muted);cursor:default}
.clm-note{margin:.3rem 0 0;font-size:.78rem;color:var(--color-svv-muted)}
.clm-biens{display:flex;flex-direction:column;gap:8px;margin:.3rem 0 0;padding:0;list-style:none}
.clm-bien{padding:8px 10px;border:1px solid var(--color-svv-line);border-radius:.6rem;
  background:var(--color-svv-surface);min-width:0}
.clm-bien-nom{font-weight:600;overflow-wrap:anywhere}
.clm-marques{display:flex;flex-wrap:wrap;gap:6px;margin:.2rem 0 0 1.6rem}
.clm-marque{padding:.05rem .4rem;border-radius:999px;border:1px solid var(--color-svv-line-strong);
  font-size:.7rem;font-weight:700;color:var(--color-svv-muted)}
.clm-marque--reco{color:var(--color-svv-green-ink);border-color:var(--color-svv-green-ink)}
.clm-marque--muet{font-weight:400}
/* LOT AFFECTATION-PAR-BIEN — le motif, en clair, sous les marques. Jamais une couleur seule ne dit pourquoi. */
.clm-motif-bien{margin:.25rem 0 0 1.6rem;font-size:.78rem;color:var(--color-svv-muted);overflow-wrap:anywhere}
.clm-parties{display:flex;flex-direction:column;gap:2px;margin:.35rem 0 0 1.6rem;padding:0;list-style:none}
.clm-partie{font-size:.8rem;color:var(--color-svv-ink);overflow-wrap:anywhere}
.clm-role{font-size:.72rem;font-weight:700;letter-spacing:.03em;color:var(--color-svv-muted)}
.clm-role::after{content:' :'}
.clm-periode{color:var(--color-svv-muted)}
.clm-marque-vive{display:flex;flex-wrap:wrap;align-items:baseline;gap:.4rem;margin:0 0 10px;padding:8px 10px;
  border:1px solid var(--color-svv-line);border-radius:8px;background:var(--color-svv-field);font-size:.84rem;
  color:var(--color-svv-ink)}
.clm-capsule-gris{padding:.05rem .4rem;border-radius:999px;font-size:.7rem;font-weight:700;line-height:1.5;
  color:var(--color-svv-muted);border:1px solid var(--color-svv-line-strong)}
/* LOT RATTACHER-EN-ECRIVANT — la capsule « Interne » du bandeau : VERTE, comme celle des listes et des fils.
   Le MOT est ecrit dans les trois endroits ; la couleur ne fait que l'appuyer. */
.clm-capsule-verte{padding:.05rem .4rem;border-radius:999px;font-size:.7rem;font-weight:700;line-height:1.5;
  color:var(--color-svv-green-ink);background:var(--color-svv-green-soft);border:1px solid transparent}
.clm-motif{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin:.4rem 0 0 1.6rem;font-size:.82rem;
  color:var(--color-svv-muted)}
.clm-select{min-height:36px;padding:.2rem .4rem;font:inherit;font-size:.82rem;color:var(--color-svv-ink);
  background:var(--color-svv-surface);border:1px solid var(--color-svv-line);border-radius:.4rem}
.clm-select:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.clm-note--large{margin:0 0 12px}
/* LOT AFFECTATION-PAR-BIEN — les pieces jointes, une par ligne : vignette, nom, et le bien choisi. */
.clm-pieces{display:flex;flex-direction:column;gap:8px;margin:.5rem 0 0;padding:0;list-style:none}
.clm-piece{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:6px 8px;min-width:0;
  border:1px solid var(--color-svv-line);border-radius:.6rem;background:var(--color-svv-surface)}
.clm-vignette{flex:0 0 auto;width:34px;height:44px;object-fit:cover;border-radius:.3rem;
  border:1px solid var(--color-svv-line);background:var(--color-svv-field)}
.clm-vignette--vide{display:inline-flex;align-items:center;justify-content:center;font-size:.65rem;font-weight:700;
  color:var(--color-svv-muted)}
.clm-piece-nom{flex:1 1 10rem;min-width:0;font-size:.82rem;color:var(--color-svv-ink);overflow-wrap:anywhere}
.clm-piece-choix{display:flex;align-items:center;gap:.4rem;flex:0 1 auto;min-width:0}
.clm-piece-label{font-size:.72rem;font-weight:700;color:var(--color-svv-muted)}
.clm-resume{margin:0 0 12px;padding:8px 10px;border-radius:8px;border:1px solid var(--color-svv-line);
  background:var(--color-svv-field);font-size:.85rem;font-weight:600;color:var(--color-svv-ink)}
/* 🔴 LOT PIECES-RECUPEREES-ET-INTERNE-SYMETRIQUE, POINT 2 — la phrase qui NOMME les biens detaches. Ambre : on
   s'apprete a retirer quelque chose, et ce n'est pas la meme nature d'information que le resume au-dessus. Jeton
   du theme, donc lisible en Clair comme en Sombre ; le MOT porte l'information, jamais la seule couleur. */
.clm-resume--detache{border-color:var(--color-svv-amber);background:var(--color-svv-amber-soft);font-weight:600}
`;
