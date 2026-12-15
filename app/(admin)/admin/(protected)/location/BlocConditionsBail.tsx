'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BlocConditionsEntree, type SaisieHonoraires } from './ConditionsEntree';
import { LoyersRevises } from './IndicesLoyers';
import { useLecture } from './commun';
import { montantHonorairesSaisi, MOTIF_MONTANT_SAISI, type CalculHonoraires } from '../../../../lib/location/honorairesProprietaire';
import { BlocEntretien, versEnvoiEntretien, versSaisieEntretien, type SaisieEntretien } from './EntretienBien';
import {
  COMPTES, CONDITIONS_VIDES, enCentimes, LIBELLE_COMPTE, LIBELLE_HONORAIRES_BLOC, MANQUE_HONORAIRES_LOCATAIRE, MANQUE_HONORAIRES_PROPRIETAIRE, manquesConditions, montantSaisi,
  MOT_HONORAIRES_LOCATAIRE, MOT_HONORAIRES_PROPRIETAIRE, versEnvoiConditions, versSaisieConditions, type SaisieConditions,
} from '../../../../lib/location/conditionsEntree';
import type { HonorairesTtcFormulaire } from '../../../../lib/location/suivi/formulaireVersSuivi';
import { chargesDesLots, signalCharges } from '../../../../lib/location/chargesDesLots';
import { manquesEntretien } from '../../../../lib/location/bienComplet';
import { changementsDossier, type ChangementDossier, type ComptesHonoraires, type LectureDossier, type NomsDossier, type SaisieDossier } from '../../../../lib/location/dossierLocation';
import { Pilules } from './Pilules';

const API = '/api/admin/gestion/annuaire/location';

/**
 * 🔴 Arno (27/10/2026) — LE BLOC 2 « LE BIEN LOUÉ » D'UN BAIL : le MÊME contenu dans le Dossier de location et dans la « Fiche locataire »
 * du Suivi du mois (aucune copie) — le bien, ses lots, la date d'entrée (un bail ne change ni de bien ni de date ici) et « Caractéristiques
 * du bien loué ». Lecture seule, comme au Dossier.
 */
export function ContenuBienLoue({ l, onCaracteristiques, repere }: { l: LectureDossier; onCaracteristiques: () => void; repere: string }) {
  return (
    <>
      <p className="mdl-bien"><strong>{l.bien.titre}</strong></p>
      <ul className="mdl-lots" data-lots-dossier>{l.lots.map((x) => <li key={x.id}>{x.libelle}</li>)}</ul>
      <p className="loc-muet" data-entree-dossier>Date d’entrée : {l.entree === null ? '—' : l.entree.split('-').reverse().join('/')} · un bail ne change ni de bien ni de date ici.</p>
      <button type="button" className="svv-btn svv-btn-outline gst-btn loc-bouton-bien" onClick={onCaracteristiques} data-caracteristiques-bien={repere}>Caractéristiques du bien loué</button>
    </>
  );
}

/**
 * ══ 🔴 Arno (25/10/2026) — LE BLOC 3 « CONDITIONS D'ENTRÉE ET SOMMES DUES » D'UN BAIL, EN MODIFICATION ═══════════════════════════════════
 * Le MÊME contenu dans le Dossier de location et dans la « Fiche locataire » du Suivi du mois (aucune copie) : les conditions de
 * « Nouveau locataire » (`BlocConditionsEntree`, dossier complet), l'entretien du bien, le paiement des charges présélectionné depuis le
 * bien, les loyers révisés réels, les lignes d'honoraires propriétaire.
 */
export function ContenuConditionsBail({ l, conditions, onConditions, entretien, onEntretien, creation, comptes }: {
  /**
   * 🔴🔴 (Arno, 15/12/2026, 564) — le DOSSIER DE LOCATION d'un dossier SANS conditions d'entrée : ses deux comptes d'honoraires (la saisie, ce qui
   * manque) ; absent : rien ne change (la « Fiche locataire » a ses conditions à créer, qui les portent).
   */
  comptes?: { valeur: ComptesHonoraires; onChange: (c: ComptesHonoraires) => void; manques: readonly string[] };
  l: LectureDossier; conditions: SaisieConditions | null; onConditions: (c: SaisieConditions) => void;
  entretien: SaisieEntretien | null; onEntretien: (e: SaisieEntretien) => void;
  /**
   * 🔴 Arno (27/10/2026) — « Fiche locataire » du Suivi du mois, bail SANS conditions d'entrée : le formulaire de « Nouveau locataire »,
   * VIDE et saisissable (`conditions` = la saisie vide), avec le montant des honoraires propriétaire (`hono`), les messages sous les
   * champs (`manque`) et le premier geste de l'utilisateur (`onTouche`). Absent (Dossier de location) : rien ne change.
   */
  creation?: { hono: SaisieHonoraires; manque: (cle: string) => ReactNode; onTouche: () => void };
}) {
  // 🔴 Arno (25/10/2026) — le barème des honoraires agence (part du locataire) : le même calcul que « Nouveau locataire » (bien, date d'entrée).
  const bareme = useLecture<CalculHonoraires>(`honorairesProprietaire=${l.lotId}${l.entree !== null && /^\d{4}-\d{2}-\d{2}$/.test(l.entree) ? `&entree=${l.entree}` : ''}`);
  const formulaire = (c: SaisieConditions): ReactNode => (
    <BlocConditionsEntree valeur={c} onChange={onConditions} manque={creation?.manque ?? (() => null)} dateEntree={l.entree} agenceEnHt indice={{ famille: l.bien.famille }} complet
      loyer={creation !== undefined && l.loyerSansConditions != null && (l.loyerSansConditions.principal !== null || l.loyerSansConditions.provisions !== null)
        ? { note: 'Pré-rempli avec le loyer de départ déjà enregistré pour ce bail — modifiable.' } : {}}
      baremeAgence={{ calcul: bareme.etat.etat === 'ok' ? bareme.etat.data : null, charge: bareme.etat.etat === 'charge' }}
      {...(creation !== undefined ? { honoraires: { calcul: bareme.etat.etat === 'ok' ? bareme.etat.data : null, charge: bareme.etat.etat === 'charge',
        lienBien: `/admin/location/bien/${l.lotId}`, saisie: { ...creation.hono, erreur: creation.manque('honorairesProprietaireMontant') } } } : {})}
      charges={c.chargesCopro === undefined ? undefined
        : { signal: signalCharges(c.chargesCopro, chargesDesLots(l.lots.map((x) => x.chargesCopro))) }}
      entretien={entretien === null ? undefined : creation === undefined ? <BlocEntretien valeur={entretien} onChange={onEntretien} obligatoire confirmerPeriodicite={false} />
        : <BlocEntretien valeur={entretien} onChange={onEntretien} obligatoire confirmerPeriodicite={false}
          manques={{ reponse: creation.manque('entretien'), liste: creation.manque('entretienListe'), autre: (k) => creation.manque(`entretien-autre-${k}`) }} />} />
  );
  return (
    <>
      {conditions === null ? (
        comptes === undefined ? <p className="loc-muet" data-sans-conditions>Aucune condition d’entrée n’est enregistrée pour ce bail : il n’y a rien à modifier ici.</p> : (
          <>
            {/* 🔴🔴 (Arno, 15/12/2026) « ils doivent le renseigner seulement quand on les modifie » : les deux comptes, seuls (pas le reste des conditions). */}
            <p className="loc-muet" data-sans-conditions>Aucune condition d’entrée n’est enregistrée pour ce bail : seuls les comptes des honoraires d’agence se renseignent ici.</p>
            <ComptesSansConditions {...comptes} />
          </>
        )
      ) : creation === undefined ? formulaire(conditions) : (
        /* 🔴 27/10/2026 — en création, le premier geste (clic, frappe) est relevé AVANT d'être appliqué : les pré-remplissages
           automatiques (proratas, indice, honoraires au barème) ne comptent jamais comme une saisie. Le Dossier n'a pas cette enveloppe. */
        <div data-conditions-creation onClickCapture={creation.onTouche} onInputCapture={creation.onTouche} onKeyDownCapture={creation.onTouche}>
          {formulaire(conditions)}
        </div>
      )}
      {conditions === null && entretien !== null && <BlocEntretien valeur={entretien} onChange={onEntretien} obligatoire confirmerPeriodicite={false} />}
      {/* 🔴 Arno (25/10/2026, Q2) — le loyer révisé RÉEL du bail (prioritaire sur le calcul, « réel » dans le tableau mensuel). */}
      <LoyersRevises bailId={l.bailId} />
      {l.conditions !== null && l.conditions.lignesHonoraires.length > 0 && (
        <dl className="mdl-honoraires" data-honoraires-dossier>{l.conditions.lignesHonoraires.map((x) => <div key={x.mot}><dt>{x.mot}</dt><dd>{x.valeur}</dd></div>)}</dl>
      )}
    </>
  );
}

/**
 * 🔴🔴 (Arno, 15/12/2026, 564) — LES DEUX COMPTES DES HONORAIRES D'UN DOSSIER SANS CONDITIONS D'ENTRÉE (Dossier de location) : les MÊMES pilules que
 * le bloc « Honoraires d'agence » de « Nouveau locataire » (aucun choix par défaut ; un second clic désélectionne) ; obligatoires pour enregistrer
 * une modification du dossier (« Mandat de gestion seul » : le bloc n'est pas montré).
 */
function ComptesSansConditions({ valeur, onChange, manques }: { valeur: ComptesHonoraires; onChange: (c: ComptesHonoraires) => void; manques: readonly string[] }) {
  return (
    <div className="loc-cond-bloc mdl-comptes" data-comptes-honoraires>
      <h4>{LIBELLE_HONORAIRES_BLOC} <span className="loc-oblig">*</span></h4>
      <div className="loc-cond-sous">
        <span className="loc-cond-mot">Locataire</span>
        <Pilules etiquette={MOT_HONORAIRES_LOCATAIRE} options={COMPTES} libelle={LIBELLE_COMPTE} valeur={valeur.locataire}
          onChoix={(v) => onChange({ ...valeur, locataire: v })} />
      </div>
      {manques.includes(MANQUE_HONORAIRES_LOCATAIRE) && <p className="mdl-comptes-manque" data-manque-compte="locataire">À renseigner pour enregistrer une modification de ce dossier.</p>}
      <div className="loc-cond-sous">
        <span className="loc-cond-mot">Propriétaire</span>
        <Pilules etiquette={MOT_HONORAIRES_PROPRIETAIRE} options={COMPTES} libelle={LIBELLE_COMPTE} valeur={valeur.proprietaire}
          onChoix={(v) => onChange({ ...valeur, proprietaire: v })} />
      </div>
      {manques.includes(MANQUE_HONORAIRES_PROPRIETAIRE) && <p className="mdl-comptes-manque" data-manque-compte="proprietaire">À renseigner pour enregistrer une modification de ce dossier.</p>}
    </div>
  );
}

/**
 * 🔴 Arno (25/10/2026) — « Paiement des charges » modifié dans la fiche du bien (« Caractéristiques du bien loué ») : la saisie SUIT la
 * fiche relue, sauf un choix fait ici à la main (gardé, et signalé « différent de la fiche du bien »). PUR.
 */
export function conditionsApresRelecture(c: SaisieConditions | null, chargesAvant: string | null, chargesApres: SaisieConditions['chargesCopro'] | undefined): SaisieConditions | null {
  if (chargesApres === undefined || c === null || c.chargesCopro === undefined || (c.chargesCopro ?? null) !== chargesAvant) return c;
  return { ...c, chargesCopro: chargesApres };
}

const NOMS_SANS_BLOC4: NomsDossier = { negociateur: (id) => `n° ${id}`, collegue: (id) => `n° ${id}`, apporteur: (id) => `n° ${id}` };

export type EtatConditionsBail =
  | { sorte: 'aucun' } | { sorte: 'lecture' } | { sorte: 'non_rattache' } | { sorte: 'erreur'; motif: string }
  | { sorte: 'ok'; l: LectureDossier; conditions: SaisieConditions | null; entretien: SaisieEntretien | null;
      /** 🔴 27/10/2026 — le bail n'a pas de conditions d'entrée : `conditions` est la saisie VIDE de « Nouveau locataire » (création). */
      creation?: boolean };

/**
 * 🔴 Arno (27/10/2026) — la saisie de départ d'un bail SANS conditions : vide, comme « Nouveau locataire » ; le loyer de départ déjà connu
 * du bail ; le paiement des charges présélectionné depuis les lots (base avec la 400 seulement). PUR.
 */
export function conditionsDeDepart(l: LectureDossier): SaisieConditions {
  const lo = l.loyerSansConditions ?? null;
  const c: SaisieConditions = { ...CONDITIONS_VIDES, loyer: lo === null ? { principal: '', provisions: '' } : { principal: montantSaisi(lo.principal), provisions: montantSaisi(lo.provisions) } };
  if (!l.lots.some((x) => x.chargesCopro !== undefined)) return c;
  const fiche = chargesDesLots(l.lots.map((x) => x.chargesCopro ?? null));
  return { ...c, chargesCopro: fiche.sorte === 'valeur' ? fiche.valeur : null };
}

/** Ce qui manque au montant des honoraires propriétaire (la règle de « Nouveau locataire »). PUR. */
export function manqueHonorairesSaisis(h: { valeur: string; manuel: boolean }): string | null {
  if (!h.manuel) return h.valeur.trim() === '' ? 'Honoraires propriétaire : le montant (€ HT), 0 si aucun.' : null;
  const m = montantHonorairesSaisi(h.valeur);
  return m === false ? MOTIF_MONTANT_SAISI : m === null ? 'Honoraires propriétaire : saisissez le montant, ou « recalculer ».' : null;
}

/**
 * Le bloc 3 d'une ligne du Suivi, pour la « Fiche locataire » : la lecture du Dossier de location (`activiteId`), la saisie (conditions,
 * entretien), ses changements (bloc 3 seulement) et la saisie à envoyer. `null` : la ligne n'a pas de bail rattaché (rien n'est lu).
 */
export function useConditionsBail(activiteId: number | null, o: { locataireId?: number } = {}) {
  /* 🔴 Arno (20/11/2026) — la FICHE du locataire (Location) : le bail EN COURS, lu par le locataire (`conditionsFicheLocataire`) ; sans bail
     en cours : « aucun ». Sinon, la ligne du Suivi (`dossierLocation`), comme avant. */
  const source = o.locataireId !== undefined ? `conditionsFicheLocataire=${o.locataireId}` : activiteId === null ? null : `dossierLocation=${activiteId}`;
  const [etat, setEtat] = useState<EtatConditionsBail>(source === null ? { sorte: 'non_rattache' } : { sorte: 'lecture' });
  const vue = useRef<LectureDossier | null>(null);
  const charger = useCallback((): Promise<{ etat?: string; data?: LectureDossier } | null> =>
    fetch(`${API}?${source}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: LectureDossier }>).catch(() => null), [source]);
  const appliquer = useCallback((d: { etat?: string; data?: LectureDossier } | null, garder: boolean): void => {
    if (d === null) { setEtat({ sorte: 'erreur', motif: 'Les conditions d’entrée n’ont pas pu être lues : le serveur n’a pas répondu.' }); return; }
    if (d.etat === 'sans_bail') { setEtat({ sorte: 'aucun' }); return; }
    if (d.etat === 'non_rattache') { setEtat({ sorte: 'non_rattache' }); return; }
    if (d.etat !== 'ok' || d.data === undefined) { setEtat({ sorte: 'erreur', motif: d.etat === 'sans_schema' ? 'La base n’est pas à jour pour ce dossier (migration 407).' : 'Les conditions d’entrée n’ont pas pu être lues.' }); return; }
    const l = d.data;
    const avant = vue.current?.conditions?.valeurs.chargesCopro ?? null;
    vue.current = l;
    setEtat((e) => {
      if (garder && e.sorte === 'ok') return { ...e, l, conditions: conditionsApresRelecture(e.conditions, avant, l.conditions?.valeurs.chargesCopro) };
      // 🔴 27/10/2026 — sans conditions : le formulaire VIDE (création), jamais « rien à modifier ».
      return { sorte: 'ok', l, conditions: l.conditions === null ? conditionsDeDepart(l) : versSaisieConditions(l.conditions.valeurs, l.conditions.loyer),
        creation: l.conditions === null,
        entretien: l.entretien === null ? null : versSaisieEntretien(l.entretien.aPrevoir, l.entretien.entretiens as Parameters<typeof versSaisieEntretien>[1]) };
    });
  }, []);
  /** Relire (`garder` : en gardant la saisie en cours — après « Caractéristiques du bien loué »). */
  const lire = useCallback(async (garder: boolean): Promise<void> => { if (source !== null) appliquer(await charger(), garder); }, [source, appliquer, charger]);
  // La lecture à l'ouverture (une ligne sans bail : rien n'est lu, l'état initial le dit).
  useEffect(() => {
    if (source === null) return;
    let vivant = true;
    void charger().then((d) => { if (vivant) appliquer(d, false); });
    return () => { vivant = false; };
  }, [source, charger, appliquer]);
  /* 🔴 Arno (27/10/2026) — CRÉATION : le montant des honoraires propriétaire (pré-rempli au barème par l'encadré, modifiable) ; la saisie
     de départ relevée au PREMIER geste de l'utilisateur (`toucher`) — le bloc n'est exigé et n'est envoyé que s'il diffère de ce départ. */
  const [hono, setHono] = useState<{ valeur: string; manuel: boolean }>({ valeur: '', manuel: false });
  // La saisie de départ, attachée à la VERSION lue : après un enregistrement (ou une relecture), elle ne vaut plus.
  const [departLu, setDepart] = useState<{ version: string; c: SaisieConditions } | null>(null);
  const [tente, setTente] = useState(false);
  // Relevé à la capture du geste, AVANT son effet : `etat` est encore celui d'avant le clic ou la frappe.
  const toucher = (): void => {
    if (etat.sorte !== 'ok' || etat.creation !== true || etat.conditions === null) return;
    const v = etat.l.version;
    const c = etat.conditions;
    setDepart((d) => (d !== null && d.version === v ? d : { version: v, c }));
  };
  const creation = etat.sorte === 'ok' && etat.creation === true;
  const depart = etat.sorte === 'ok' && departLu !== null && departLu.version === etat.l.version ? departLu.c : null;
  const touche = creation && etat.sorte === 'ok' && depart !== null && (hono.manuel || JSON.stringify(etat.conditions) !== JSON.stringify(depart));
  // Les obligatoires de « Nouveau locataire » : les conditions (dossier complet), le montant des honoraires propriétaire, l'entretien du bien.
  const parCle: Record<string, string> = !creation || etat.sorte !== 'ok' || etat.conditions === null ? {} : {
    ...manquesConditions(versEnvoiConditions(etat.conditions), { complet: true, charges: etat.l.lots.some((x) => x.chargesCopro !== undefined) }),
    ...((m): Record<string, string> => (m === null ? {} : { honorairesProprietaireMontant: m }))(manqueHonorairesSaisis(hono)),
    ...(etat.entretien === null ? {} : ((e) => manquesEntretien({ entretienAPrevoir: e.entretienAPrevoir, entretiens: e.entretiens }))(versEnvoiEntretien(etat.entretien))),
  };
  const manques = Object.values(parCle);
  const manqueDe = (k: string): string | null => (tente ? parCle[k] ?? null : null);
  const montantHono = hono.manuel ? montantHonorairesSaisi(hono.valeur) : null;
  const saisie: SaisieDossier | null = etat.sorte !== 'ok' ? null : {
    version: etat.l.version, locataires: [], conditions: creation && !touche ? null : etat.conditions, suivi: etat.l.suivi,
    ...(creation && typeof montantHono === 'string' ? { honorairesSaisis: hono.valeur } : {}),
    entretien: etat.entretien === null ? null : (() => { const e = versEnvoiEntretien(etat.entretien); return { aPrevoir: e.entretienAPrevoir, entretiens: e.entretiens }; })(),
  };
  const changements: ChangementDossier[] = etat.sorte !== 'ok' || saisie === null ? [] : changementsDossier(etat.l, saisie, NOMS_SANS_BLOC4).filter((c) => c.bloc === 3);
  /* 🔴 Arno (30/11/2026, 14h55) — les honoraires de CE formulaire (TTC), tels qu'ils sont à l'écran : propriétaire = le montant du formulaire en
     création (calculé ou saisi), sinon celui enregistré ; locataire = les honoraires d'agence des sommes dues. Le bloc 4 les reprend. */
  const ttcLu = (t: string | null | undefined): number | null => { const c = enCentimes(t ?? ''); return typeof c === 'number' ? c / 100 : null; };
  const honorairesTtc: HonorairesTtcFormulaire | null = etat.sorte !== 'ok' ? null : {
    proprietaire: creation ? ttcLu(hono.valeur) : etat.l.conditions?.honorairesTtc?.proprietaire ?? null,
    locataire: etat.conditions === null ? null : ttcLu(etat.conditions.sommes.honorairesAgence),
  };
  return {
    etat, saisie, changements, lire, creation, touche, manques, manqueDe, tente, setTente, toucher, hono, setHono, honorairesTtc,
    poserConditions: (c: SaisieConditions) => setEtat((e) => (e.sorte === 'ok' ? { ...e, conditions: c } : e)),
    poserEntretien: (x: SaisieEntretien) => setEtat((e) => (e.sorte === 'ok' ? { ...e, entretien: x } : e)),
    /** Ce qui part au serveur (bloc 3 seulement : le serveur ignore le reste). */
    envoi: saisie === null || activiteId === null ? null : { activiteId, saisie: { version: saisie.version, conditions: saisie.conditions, entretien: saisie.entretien,
      ...(saisie.honorairesSaisis !== undefined ? { honorairesSaisis: saisie.honorairesSaisis } : {}) } },
  };
}

/** Les lignes d'honoraires propriétaire du bail (lecture). AUCUN ACCENT GRAVE DANS CE LITTERAL. */
export const CSS_CONDITIONS_BAIL = `
.mdl-honoraires{margin:10px 0 0;display:flex;flex-direction:column;gap:4px;font-size:.88rem}
.mdl-honoraires div{display:flex;justify-content:space-between;gap:10px;border-bottom:1px solid var(--color-svv-line);padding:4px 0}
.mdl-honoraires dt{color:var(--color-svv-muted)}
.mdl-honoraires dd{margin:0;text-align:right}
.mdl-lots{margin:0;padding-left:18px}
.mdl-bien{margin:0 0 6px}
.mdl-comptes{margin:10px 0 0}
.mdl-comptes-manque{margin:2px 0 6px;font-size:.88rem;color:var(--color-svv-red);font-weight:600}
`;
