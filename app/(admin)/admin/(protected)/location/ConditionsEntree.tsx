'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { InfoBulle, INFOBULLE_CSS } from '../InfoBulle';
import { htVersTtc, lireMontant, ttcVersHt } from '../../../../lib/location/suivi/suivi';
import { LIBELLE_OUI_NON, OUI_NON, Pilules, versOuiNon } from './Pilules';
import {
  ASSURANCES, CHOIX_GLI, choixGliDe, COMPTES, DEPOTS, estGarantme, formaterCentimes, LIBELLE_CHOIX_GLI, JOURS_PRELEVEMENT, LIBELLE_ASSURANCE, LIBELLE_COMPTE, LIBELLE_DEPOT, LIBELLE_JOUR,
  LIBELLE_REGLEMENT, LIBELLE_SOMME, REGLEMENTS, SOMMES, enCentimes, formuleProrata, montantDeuxDecimales, prorataEntree, totalCentimes,
  totalLoyerCentimes, LIBELLE_CHARGES_COPRO_LIGNE, LIBELLE_HONORAIRES_BLOC, LIBELLE_PRELEVEMENT, type SaisieConditions,
} from '../../../../lib/location/conditionsEntree';
import {
  eurosAffiches, LIBELLE_ZONE, lignesHonoraires, MENTION_SAISI_MAIN, montantHonorairesSaisi, montantPourChamp, tarifAffiche, lireDecimal,
  totalDesHonoraires, ZERO, type CalculHonoraires,
} from '../../../../lib/location/honorairesProprietaire';
import type { SaisieIndice } from '../../../../lib/location/indicesLoyers';
import type { ChargesCopro } from '../../../../lib/location/bienComplet';
import { ORDRE_BOUTONS_CHARGES } from '../../../../lib/location/chargesDesLots';

/**
 * 🔴 Arno (25/10/2026) — « Agence » / « Propriétaire » : deux boutons exclusifs, côte à côte sur UNE ligne, comme Chèque / Virement / Autre ;
 * aucun choix par défaut inventé : seule la fiche du bien présélectionne (l'hôte, `chargesDesLots`). Les valeurs en base ne changent pas (agence / proprietaire) ; le mail garde « payées par l'agence / … ».
 */
const CHARGES_AFFICHEES = ORDRE_BOUTONS_CHARGES;
const LIBELLE_PAYEES: Record<ChargesCopro, string> = { agence: 'Agence', proprietaire: 'Propriétaire' };
import { BlocIndiceLoyers, CSS_INDICES } from './IndicesLoyers';
import { ChampNombre } from './ChampNombre';

/** La plus petite taille de police d'un intitulé (Arno, 20/10/2026) : en dessous, on le signale plutôt que de réduire encore. */
export const POLICE_MIN_INTITULE_PX = 13;

/**
 * UN INTITULÉ SUR UNE SEULE LIGNE (Arno, 20/10/2026) : jamais de retour à la ligne, jamais « … ». S'il ne tient pas à la largeur
 * de sa case, sa police est réduite JUSTE ce qu'il faut (par demi-pixel), sans descendre sous 13 px ; s'il ne tient toujours
 * pas, `data-trop-long="oui"` le signale (vérifié aux largeurs 360 → 1440 px). Recalculé quand la case change de largeur.
 */
function Intitule({ htmlFor, children }: { htmlFor: string; children: string }) {
  const ref = useRef<HTMLLabelElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const ajuster = (): void => {
      el.style.fontSize = '';
      let px = parseFloat(getComputedStyle(el).fontSize) || 16;
      while (el.scrollWidth > el.clientWidth + 0.5 && px > POLICE_MIN_INTITULE_PX) {
        px = Math.max(POLICE_MIN_INTITULE_PX, px - 0.5);
        el.style.fontSize = `${px}px`;
      }
      if (el.scrollWidth > el.clientWidth + 0.5) el.dataset.tropLong = 'oui'; else delete el.dataset.tropLong;
    };
    ajuster();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(ajuster) : null;
    ro?.observe(el.parentElement ?? el);
    return () => ro?.disconnect();
  }, [children]);
  return <label ref={ref} htmlFor={htmlFor} className="loc-intitule">{children}<span className="loc-invisible"> en euros</span></label>;
}

/** Une case de montant avec « € » en suffixe, À L'INTÉRIEUR, à droite : gris, non sélectionnable, sans gêner la saisie. */
/** La case d'un montant : « € » dans le champ, à droite (partagée avec le Suivi commercial, Arno 24/10/2026). */
export function CaseEuros(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className="loc-case-euros">
      <ChampNombre {...props} />
      <span className="loc-suffixe-euros" aria-hidden="true">€</span>
    </span>
  );
}

/**
 * ══ 🔴🔴 TUILE LOCATION — LE BLOC « CONDITIONS D'ENTRÉE » (Arno, 20/10/2026) ═══════════════════════════════════════════════
 *
 * La fiche papier « Nouveau dossier » de l'agence, en ENCADRÉS comme l'écran « Nouveau bien » (mêmes pilules, mêmes
 * tailles, mêmes états : rouge + « ✓ », jamais la couleur seule). UN SEUL composant : le bloc 3 de « Nouveau locataire »
 * ET « Modifier » de l'encart de la fiche du locataire. La règle est `conditionsEntree.ts` (la même que le serveur).
 * Le point 4, « Entretien à prévoir », est la donnée DU BIEN : l'écran hôte le passe (`entretien`), c'est `BlocEntretien`.
 *
 * RETOUCHES (Arno, 20/10/2026) : le montant du dépôt s'ouvre sous son choix — JUMEAU du « Dépôt de garantie (€) » des
 * sommes dues (une seule donnée) ; jours au 1er / 5 / 10 / 15 ; les GARANTS (contacts « Garant » du bloc 1) listés sous
 * « Garant personne physique », ou « Ajouter un garant » ; l'encadré « HONORAIRES PROPRIÉTAIRE » calculé (surface du bien ×
 * barème daté de la zone) et le « Total des honoraires » dessous.
 */
export function BlocConditionsEntree({ valeur, onChange, manque, entretien, baremeAgence, garants, honoraires, loyer, dateEntree, actionSommes, agenceEnHt = false, indice, charges, complet = false }: {
  valeur: SaisieConditions;
  onChange: (v: SaisieConditions) => void;
  /** Le message « ce qui manque » d'un champ (vide tant qu'on n'a pas tenté d'enregistrer). */
  manque: (cle: string) => ReactNode;
  /** Le point 4 (entretien à prévoir du bien) ; absent, il n'est pas montré (fiche du locataire, parking, cave). */
  entretien?: ReactNode;
  /** Les garants connus (« NOM Prénom ») et le geste « Ajouter un garant » ; absent : rien de plus sous Oui / Non (fiche). */
  garants?: { noms: string[]; onAjouter: () => void };
  /**
   * Les honoraires propriétaire : le calcul (serveur), `charge` pendant la lecture, `null` sans bien choisi ; `lienBien` : la
   * fiche du bien (surface manquante). Absent : l'encadré n'est pas montré.
   */
  honoraires?: ProprieteHonoraires;
  /**
   * Arno (20/10/2026) — le LOYER MENSUEL (loyer de départ, migration 370) : `note` dit d'où vient un pré-remplissage ;
   * `indisponible` : la base n'a pas la migration 370 — les champs restent visibles, désactivés, et le bandeau le dit.
   */
  loyer?: { note?: string | null; indisponible?: boolean };
  /** La date d'entrée dans les lieux (bloc 2), « AAAA-MM-JJ » : la base des deux proratas calculés. */
  dateEntree?: string | null;
  /** Arno (24/10/2026) — un geste COMPACT à droite du titre « Sommes dues à l'entrée » (« Caractéristiques du bien loué »). */
  actionSommes?: ReactNode;
  /**
   * 🔴 Arno (24/10/2026, après 56700ffb) — « Honoraires agence (€ HT) » : saisis et affichés en HT, « soit X € TTC » dessous ; la
   * valeur ENREGISTRÉE reste le TTC (ce que paie le locataire : total des sommes dues, mail). « Nouveau locataire » seulement : la
   * fiche du locataire (même composant) reste en TTC.
   */
  agenceEnHt?: boolean;
  /**
   * 🔴 Arno (25/10/2026) — le BARÈME des « Honoraires agence » (la part du locataire) : le même calcul que la part propriétaire (zone,
   * tarifs au m², date du barème, surface du bien) — le plafond légal du locataire est le même montant. Absent : celui de `honoraires`
   * (« Nouveau locataire ») ; ni l'un ni l'autre : pas de pré-remplissage. `charge` : pendant la lecture.
   */
  baremeAgence?: { calcul: CalculHonoraires | null; charge?: boolean };
  /**
   * 🔴 Arno (25/10/2026, 423) — le bloc « INDICE DES LOYERS », juste à droite de « Loyer mensuel » (même hauteur, même dessin) :
   * « Nouveau locataire » et le Dossier de location. `famille` : celle du bien (la présélection du type). Absent : pas de bloc.
   */
  indice?: { famille: string | null | undefined };
  /**
   * 🔴 Arno (25/10/2026) — le bloc « PAIEMENT DES CHARGES », juste à droite de « Mode de règlement » : la donnée du bien (migration 400).
   * Absent : pas de bloc. Arno (25/10/2026, suite) : le bouton de la fiche du bien est PRÉSÉLECTIONNÉ par l'hôte (`chargesDesLots`) ;
   * `signal` : la phrase « valeurs différentes selon les lots » / « différent de la fiche du bien » ; `onChoix` : un choix À LA MAIN.
   */
  charges?: { indisponible?: boolean; signal?: string | null; onChoix?: (v: ChargesCopro | null) => void };
  /** 🔴 Arno (25/10/2026) — le dossier COMPLET : loyer, dépôt, honoraires agence et honoraires propriétaire obligatoires (titres « * »). */
  complet?: boolean;
}) {
  const s = valeur;
  const [frappeAgence, setFrappeAgence] = useState<string | null>(null);
  /* 423 — la saisie À JOUR pour les gestes automatiques (proratas, indice) : deux mises à jour du même tour ne s'écrasent jamais (la
     seconde part de la première). Relue à chaque rendu avant les effets. */
  const courante = useRef(s);
  useLayoutEffect(() => { courante.current = s; }, [s]);
  // ══ LES PRORATAS (Arno, 20/10/2026) : loyer principal / provision × jours d'occupation ÷ jours du mois d'entrée, recalculés
  //    tant qu'on ne les a pas modifiés à la main. Arrondis au centime à la fin seulement (`prorataEntree`).
  const meres = { prorataLoyer: s.loyer.principal, prorataCharges: s.loyer.provisions } as const;
  const calcul = (k: 'prorataLoyer' | 'prorataCharges') => {
    const c = enCentimes(meres[k]);
    const montant = c === undefined ? null : c;
    const p = prorataEntree(montant, dateEntree);
    return p === null || montant === null ? null : { p, montant };
  };
  const auto = { prorataLoyer: calcul('prorataLoyer'), prorataCharges: calcul('prorataCharges') };
  const valeurAuto = (k: 'prorataLoyer' | 'prorataCharges'): string => { const a = auto[k]; return a === null ? '' : montantDeuxDecimales(a.p.centimes); };
  const cibleLoyer = valeurAuto('prorataLoyer');
  const cibleCharges = valeurAuto('prorataCharges');
  useEffect(() => {
    if (dateEntree === undefined) return; // l'écran hôte ne fournit pas de date : les proratas restent des saisies libres
    const base = courante.current;
    const maj2 = { ...base.sommes };
    let change = false;
    if (!base.prorataManuel.prorataLoyer && base.sommes.prorataLoyer !== cibleLoyer) { maj2.prorataLoyer = cibleLoyer; change = true; }
    if (!base.prorataManuel.prorataCharges && base.sommes.prorataCharges !== cibleCharges) { maj2.prorataCharges = cibleCharges; change = true; }
    if (change) { const n = { ...base, sommes: maj2 }; courante.current = n; onChange(n); }
  }, [cibleLoyer, cibleCharges, s, onChange, dateEntree]);
  const sousProrata = (k: 'prorataLoyer' | 'prorataCharges'): ReactNode => {
    if (s.prorataManuel[k]) {
      return (
        <small className="loc-aide-prorata" data-prorata-manuel={k}>modifié à la main ·{' '}
          <button type="button" className="loc-lien-recalculer" data-recalculer={k}
            onClick={() => onChange({ ...s, prorataManuel: { ...s.prorataManuel, [k]: false }, sommes: { ...s.sommes, [k]: valeurAuto(k) } })}>recalculer</button>
        </small>
      );
    }
    // Arno (20/10/2026) : la FORMULE n'est plus sous le champ — elle est dans la bulle « Détail du calcul » (ⓘ à droite de
    // l'intitulé). Sous le champ ne reste que ce qui demande une action : la date ou le loyer à renseigner.
    return auto[k] === null ? <small className="loc-aide-prorata" data-prorata-manque={k}>Renseignez la date d’entrée et le loyer mensuel</small> : null;
  };
  /** Le détail du calcul d'un prorata, pour sa bulle : montant mensuel, jours (avec les dates), résultat, et la valeur calculée si saisie à la main. */
  const detailProrata = (k: 'prorataLoyer' | 'prorataCharges'): ReactNode => {
    const a = auto[k];
    if (a === null) return <span className="loc-bulle-calcul" data-detail-calcul={k}><span>Pas encore de calcul : renseignez la date d’entrée et le loyer mensuel.</span></span>;
    return (
      <span className="loc-bulle-calcul" data-detail-calcul={k}>
        <span>Montant mensuel : <strong>{formaterCentimes(a.montant)}</strong></span>
        <span>Jours d’occupation : <strong>{a.p.jours}</strong> sur <strong>{a.p.joursDuMois}</strong> jours du mois (du {a.p.du} au {a.p.au})</span>
        <span>{formuleProrata(a.montant, a.p)} = <strong>{formaterCentimes(a.p.centimes)}</strong> (arrondi au centime)</span>
        {s.prorataManuel[k] && <span data-valeur-calculee>Modifié à la main : la valeur calculée serait <strong>{formaterCentimes(a.p.centimes)}</strong>.</span>}
      </span>
    );
  };
  // ══ 🔴 LES HONORAIRES AGENCE (la part du locataire) AU BARÈME (Arno, 25/10/2026) : pré-remplis (TTC enregistré, HT affiché) tant
  //    qu'ils n'ont pas été saisis à la main ; une saisie à la main n'est jamais écrasée (le barème est alors seulement dit).
  const sourceAgence = baremeAgence ?? (honoraires === undefined ? undefined : { calcul: honoraires.calcul, charge: honoraires.charge });
  const calcAgence = calculLisible(sourceAgence?.calcul);
  const cibleAgence = calcAgence !== null && calcAgence.etat === 'ok' ? montantPourChamp(calcAgence) : '';
  const lectureAgence = !agenceEnHt || sourceAgence === undefined || sourceAgence.charge === true || calcAgence === null ? null : cibleAgence;
  useEffect(() => {
    if (lectureAgence === null) return;
    const base = courante.current;
    if (base.agenceManuel === true || base.sommes.honorairesAgence === lectureAgence) return;
    const n = { ...base, sommes: { ...base.sommes, honorairesAgence: lectureAgence } };
    courante.current = n;
    onChange(n);
  }, [lectureAgence, onChange]);
  const agenceManuel = s.agenceManuel === true;
  const detailAgence = calcAgence !== null && calcAgence.etat === 'ok' ? lignesHonoraires(calcAgence) : [];
  const idChamps = useId();
  const maj = (p: Partial<SaisieConditions>): void => onChange({ ...s, ...p });
  // L'indice se pose de lui-même (à la lecture des indices, à un changement de date d'entrée) : sur la saisie À JOUR, jamais une copie ancienne.
  const majIndice = useCallback((v: SaisieIndice): void => { const n = { ...courante.current, indice: v }; courante.current = n; onChange(n); }, [onChange]);
  const total = totalCentimes(s.sommes);
  const illisible = SOMMES.some((k) => s.sommes[k].trim() !== '') && total === null;
  return (
    <div className="loc-cond" data-conditions-entree>
      <div className="loc-cond-bloc" data-cond="depot">
        <h4>Dépôt de garantie <span className="loc-oblig">*</span></h4>
        <Pilules etiquette="Dépôt de garantie" options={DEPOTS} libelle={LIBELLE_DEPOT} valeur={s.depot} onChoix={(v) => maj({ depot: v })} />
        {/* JUMEAU de « Dépôt de garantie (€) » des sommes dues : la MÊME donnée (`sommes.depotGarantie`). */}
        {s.depot !== null && (
          <div className="loc-champ" data-depot-montant>
            <span className="loc-champ-tete"><Intitule htmlFor={`${idChamps}-depot`}>Montant du dépôt de garantie</Intitule></span>
            <CaseEuros id={`${idChamps}-depot`} value={s.sommes.depotGarantie} placeholder="ex. 1 180"
              onChange={(e) => maj({ sommes: { ...s.sommes, depotGarantie: e.target.value } })} />
          </div>
        )}
        {manque('depot')}
      </div>

      <div className="loc-cond-bloc" data-cond="prelevement">
        <h4>{LIBELLE_PRELEVEMENT} <span className="loc-oblig">*</span></h4>
        <Pilules etiquette={LIBELLE_PRELEVEMENT} options={OUI_NON} libelle={LIBELLE_OUI_NON} valeur={versOuiNon(s.prelevement)}
          onChoix={(v) => maj({ prelevement: v === null ? null : v === 'oui', jour: v === 'oui' ? s.jour : null })} />
        {s.prelevement === true && (
          <div className="loc-cond-sous" data-cond-jour>
            <span className="loc-cond-mot">Jour du prélèvement <span className="loc-oblig">*</span></span>
            <Pilules etiquette="Jour du prélèvement" options={JOURS_PRELEVEMENT} libelle={LIBELLE_JOUR} valeur={s.jour} onChoix={(v) => maj({ jour: v })} variante="jour" />
          </div>
        )}
        {manque('prelevement')}{manque('jour')}
      </div>

      <div className="loc-cond-bloc" data-cond="garanties">
        <h4>Garanties <span className="loc-oblig">*</span></h4>
        <div className="loc-cond-sous">
          <span className="loc-cond-mot">Garant personne physique</span>
          <Pilules etiquette="Garant personne physique" options={OUI_NON} libelle={LIBELLE_OUI_NON} valeur={versOuiNon(s.garant)}
            onChoix={(v) => maj({ garant: v === null ? null : v === 'oui' })} />
          {garants !== undefined && garants.noms.length > 0 && (
            <ul className="loc-cond-garants" aria-label="Garants" data-garants>
              {garants.noms.map((n, i) => <li key={`${i}-${n}`}>{n}</li>)}
            </ul>
          )}
          {garants !== undefined && garants.noms.length === 0 && s.garant === true && (
            <button type="button" className="svv-btn svv-btn-outline gst-btn loc-cond-ajout" onClick={garants.onAjouter} data-ajouter-garant>Ajouter un garant</button>
          )}
        </div>
        {manque('garant')}
        <div className="loc-cond-sous">
          <span className="loc-cond-mot">Assurance loyers impayés</span>
          <Pilules etiquette="Assurance loyers impayés" options={ASSURANCES} libelle={LIBELLE_ASSURANCE} valeur={s.assurance}
            onChoix={(v) => {
              // GLI ↔ Autre gardent le texte (comme avant), sauf « Garantme » qui n'est pas un texte saisi ; le n° de visa ne passe jamais à une
              // autre garantie, ni l'inverse. Le choix GLI se redéduit du texte gardé (`choixGliDe`).
              const texteGarde = s.assurance === 'gli' && choixGliDe(s) === 'garantme' ? '' : s.assurancePrecision;
              maj({ assurance: v, gliChoix: undefined,
                assurancePrecision: (v === 'gli' || v === 'autre') && s.assurance !== 'visale' ? texteGarde : v === 'visale' && s.assurance === 'visale' ? s.assurancePrecision : '' });
            }} />
        </div>
        {/* 🔴 Arno (25/10/2026) — « GLI : laquelle ? » : Garantme ou Personnaliser (le champ libre d'avant), aucun choix par défaut. */}
        {s.assurance === 'gli' && (
          <div className="loc-cond-sous" data-cond-gli>
            <span className="loc-cond-mot">GLI : laquelle ? <span className="loc-oblig">*</span></span>
            <Pilules etiquette="GLI : laquelle ?" options={CHOIX_GLI} libelle={LIBELLE_CHOIX_GLI} valeur={choixGliDe(s)}
              onChoix={(v) => maj({ gliChoix: v, assurancePrecision: v === 'garantme' || estGarantme(s.assurancePrecision) ? '' : s.assurancePrecision })} />
          </div>
        )}
        {s.assurance === 'gli' && manque('gliChoix')}
        {((s.assurance === 'gli' && choixGliDe(s) === 'personnaliser') || s.assurance === 'autre') && (
          <label className="loc-champ" data-cond-precision="assurance">
            <span>{s.assurance === 'gli' ? 'GLI personnalisée : laquelle ?' : 'Autre assurance : laquelle ?'} <span className="loc-oblig">*</span></span>
            <input value={s.assurancePrecision} maxLength={120} placeholder={s.assurance === 'gli' ? 'ex. nom de l’assureur ou du contrat' : 'ex. caution bancaire'}
              onChange={(e) => maj({ assurancePrecision: e.target.value, ...(s.assurance === 'gli' ? { gliChoix: 'personnaliser' as const } : {}) })} /></label>
        )}
        {/* Arno (21/10/2026) : le n° de visa Visale, FACULTATIF — repris dans le bandeau vert du mail « Nouvelle location ». */}
        {s.assurance === 'visale' && (
          <label className="loc-champ" data-cond-precision="visa">
            <span>Visale : n° de visa (facultatif)</span>
            <input value={s.assurancePrecision} maxLength={120} placeholder="ex. V123456789" onChange={(e) => maj({ assurancePrecision: e.target.value })} /></label>
        )}
        {manque('assurance')}{manque('assurancePrecision')}
      </div>

      <div className="loc-cond-bloc" data-cond="honoraires">
        <h4>{LIBELLE_HONORAIRES_BLOC} <span className="loc-oblig">*</span></h4>
        <div className="loc-cond-sous">
          <span className="loc-cond-mot">Locataire</span>
          <Pilules etiquette="Honoraires du locataire" options={COMPTES} libelle={LIBELLE_COMPTE} valeur={s.honorairesLocataire}
            onChoix={(v) => maj({ honorairesLocataire: v })} />
        </div>
        {manque('honorairesLocataire')}
        <div className="loc-cond-sous">
          <span className="loc-cond-mot">Propriétaire</span>
          <Pilules etiquette="Honoraires du propriétaire" options={COMPTES} libelle={LIBELLE_COMPTE} valeur={s.honorairesProprietaire}
            onChoix={(v) => maj({ honorairesProprietaire: v })} />
        </div>
        {manque('honorairesProprietaire')}
      </div>

      {/* 🔴 Arno (25/10/2026) — Garanties | Honoraires sur la même rangée ; « Entretien à prévoir » (pleine largeur) juste après. */}
      {entretien !== undefined && <div className="loc-cond-bloc" data-cond="entretien">{entretien}</div>}

      {/* 423 — Loyer mensuel et Indice des loyers côte à côte (une rangée à eux deux sur ordinateur, l'un sous l'autre au téléphone). */}
      <div className={indice === undefined ? 'loc-cond-seul' : 'loc-cond-paire'} data-cond-paire={indice === undefined ? undefined : 'loyer-indice'}>
      <div className="loc-cond-bloc" data-cond="loyer">
        <h4>Loyer mensuel{complet && <> <span className="loc-oblig">*</span></>}</h4>
        {loyer?.indisponible === true && <p className="loc-alerte loc-alerte--orange" style={{ margin: 0 }} data-loyer-sans-migration>Mise à jour de la base à appliquer (migration 370) : le loyer mensuel ne sera pas enregistré.</p>}
        <div className="loc-grille">
          <div className="loc-champ" data-loyer="principal">
            <span className="loc-champ-tete"><Intitule htmlFor={`${idChamps}-loyer`}>Loyer principal</Intitule></span>
            <CaseEuros id={`${idChamps}-loyer`} value={s.loyer.principal} placeholder="ex. 1 180" disabled={loyer?.indisponible === true}
              onChange={(e) => maj({ loyer: { ...s.loyer, principal: e.target.value } })} />
            {manque('loyer-principal')}
          </div>
          <div className="loc-champ" data-loyer="provisions">
            <span className="loc-champ-tete"><Intitule htmlFor={`${idChamps}-provisions`}>Provision pour charges</Intitule></span>
            <CaseEuros id={`${idChamps}-provisions`} value={s.loyer.provisions} placeholder="ex. 90" disabled={loyer?.indisponible === true}
              onChange={(e) => maj({ loyer: { ...s.loyer, provisions: e.target.value } })} />
            {manque('loyer-provisions')}
          </div>
        </div>
        {loyer?.note ? <p className="loc-muet" style={{ margin: 0 }} data-loyer-note>{loyer.note}</p> : null}
        <p className="loc-cond-total" aria-live="polite" data-total-loyer>
          <span>Total loyer charges comprises / mois</span>
          <strong>{((t) => (t === null ? ((s.loyer.principal.trim() !== '' || s.loyer.provisions.trim() !== '') ? 'montant illisible' : '—') : formaterCentimes(t)))(totalLoyerCentimes(s.loyer))}</strong>
        </p>
      </div>
      {indice !== undefined && <BlocIndiceLoyers valeur={s.indice} onChange={majIndice} famille={indice.famille} dateEntree={dateEntree} manque={manque} />}
      </div>

      <div className="loc-cond-bloc" data-cond="sommes">
        {actionSommes === undefined ? <h4>Sommes dues à l’entrée par le(s) locataire(s){complet && <> <span className="loc-oblig">*</span></>}</h4> : (
          <div className="loc-cond-tete"><h4>Sommes dues à l’entrée par le(s) locataire(s){complet && <> <span className="loc-oblig">*</span></>}</h4>{actionSommes}</div>
        )}
        <div className="loc-grille loc-grille-sommes">
          {SOMMES.map((k) => {
            const calcule = (k === 'prorataLoyer' || k === 'prorataCharges') && dateEntree !== undefined;
            const id = `${idChamps}-${k}`;
            const enHt = agenceEnHt && k === 'honorairesAgence';
            const ttcAgence = enHt ? enCentimes(s.sommes.honorairesAgence) : undefined;
            return (
              // Trois rangées partagées par les quatre champs (intitulé · case · sous le champ) : intitulés sur la même
              // ligne et cases à la même hauteur sur ordinateur, quel que soit ce qui s'écrit dessous.
              <div key={k} className="loc-champ loc-champ-somme" data-somme={k}>
                <span className="loc-champ-tete">
                  <Intitule htmlFor={id}>{enHt ? 'Honoraires\u00a0agence\u00a0(€\u00a0HT)' : LIBELLE_SOMME[k]}</Intitule>
                  {calcule && <InfoBulle libelle={LIBELLE_SOMME[k]} etiquette="Détail du calcul" cible={`${idChamps}-${k}-detail`} contenu={detailProrata(k)} dansLEcran />}
                  {enHt && !agenceManuel && detailAgence.length > 0 && (
                    <InfoBulle libelle="Honoraires agence" etiquette="Détail du calcul" cible={`${idChamps}-${k}-bareme`} dansLEcran
                      contenu={<span className="loc-bulle-calcul" data-detail-calcul="agence">{detailAgence.map((l) => (
                        <span key={l.mot}>{l.mot === 'Total honoraires propriétaire' ? 'Total au barème' : l.mot} : {l.detail !== undefined ? `${l.detail} = ` : ''}<strong>{l.valeur}</strong></span>))}
                        <span data-plafond-locataire>Plafond légal du locataire : le même montant que la part du propriétaire.</span>
                        <span data-detail-ht>Soit, hors taxes : {cibleAgence} € TTC ÷ 1,2 = <strong>{htDuTtc(cibleAgence)} € HT</strong></span></span>} />
                  )}
                </span>
                {enHt ? (
                  // HT affiché (TTC ÷ 1,2) ; un HT saisi → TTC enregistré (× 1,2 au centime), une fois, à la frappe — illisible : tel quel.
                  <CaseEuros id={id} value={frappeAgence ?? htDuTtc(s.sommes.honorairesAgence)} placeholder="ex. 983,75" data-agence-ht
                    onChange={(e) => {
                      const v = e.target.value; setFrappeAgence(v); const t = ttcDuHt(v);
                      // Vidé alors qu'aucun barème n'existe : rien de « saisi » (comme la part propriétaire).
                      maj({ sommes: { ...s.sommes, honorairesAgence: t === null ? v : t }, agenceManuel: !(v.trim() === '' && cibleAgence === '') });
                    }}
                    onBlur={() => { if (frappeAgence !== null && ttcDuHt(frappeAgence) !== null) setFrappeAgence(null); }} />
                ) : (
                <CaseEuros id={id} value={s.sommes[k]} placeholder={k === 'prorataLoyer' || k === 'prorataCharges' ? 'calculé' : 'ex. 1 180,50'}
                  onChange={(e) => maj(k === 'prorataLoyer' || k === 'prorataCharges'
                    ? { sommes: { ...s.sommes, [k]: e.target.value }, prorataManuel: { ...s.prorataManuel, [k]: true } }
                    : { sommes: { ...s.sommes, [k]: e.target.value } })} />
                )}
                <span className="loc-champ-pied">{calcule && sousProrata(k)}
                  {enHt && typeof ttcAgence === 'number' && <small className="loc-hono-ttc" data-agence-ttc>soit {formaterCentimes(ttcAgence)} TTC</small>}
                  {enHt && sourceAgence !== undefined && (
                    <span className="loc-hono-mention" data-agence-mention>
                      {agenceManuel ? (
                        <>{MENTION_SAISI_MAIN}{ecartAgence(s.sommes.honorairesAgence, cibleAgence) !== null && <span data-agence-ecart>{' · '}{ecartAgence(s.sommes.honorairesAgence, cibleAgence)}</span>}
                          {cibleAgence !== '' && s.sommes.honorairesAgence !== cibleAgence && <>{' · '}<button type="button" className="loc-lien-recalculer" data-agence-recalculer
                            onClick={() => { setFrappeAgence(null); maj({ sommes: { ...s.sommes, honorairesAgence: cibleAgence }, agenceManuel: false }); }}>recalculer</button></>}</>
                      ) : sourceAgence.charge !== true && calcAgence !== null && calcAgence.etat === 'surface_manquante' ? MENTION_SURFACE_INCONNUE
                        : sourceAgence.charge !== true && calcAgence !== null && calcAgence.etat === 'ok' ? 'calculé avec la surface du bien — modifiable' : null}
                    </span>
                  )}
                  {manque(`somme-${k}`)}</span>
              </div>
            );
          })}
        </div>
        <p className="loc-cond-total" aria-live="polite" data-total>
          <span>Total</span>
          <strong>{total === null ? (illisible ? 'montant illisible' : '—') : formaterCentimes(total)}</strong>
        </p>
      </div>

      {honoraires !== undefined && <EncadreHonoraires h={honoraires} agence={enCentimes(s.sommes.honorairesAgence)} obligatoire={complet} />}

      {/* 🔴 Arno (25/10/2026) — Mode de règlement et Paiement des charges côte à côte (une rangée à eux deux sur ordinateur). */}
      <div className={charges === undefined ? 'loc-cond-seul' : 'loc-cond-paire'} data-cond-paire={charges === undefined ? undefined : 'reglement-charges'}>
      <div className="loc-cond-bloc" data-cond="reglement">
        <h4>Mode de règlement <span className="loc-oblig">*</span></h4>
        <Pilules etiquette="Mode de règlement" options={REGLEMENTS} libelle={LIBELLE_REGLEMENT} valeur={s.reglement}
          onChoix={(v) => maj({ reglement: v, reglementPrecision: v === 'autre' ? s.reglementPrecision : '' })} />
        {s.reglement === 'autre' && (
          <label className="loc-champ" data-cond-precision="reglement">
            <span>Autre mode de règlement : lequel ? <span className="loc-oblig">*</span></span>
            <input value={s.reglementPrecision} maxLength={120} placeholder="ex. espèces, mandat cash"
              onChange={(e) => maj({ reglementPrecision: e.target.value })} /></label>
        )}
        {manque('reglement')}{manque('reglementPrecision')}
      </div>
      {charges !== undefined && (
        <div className="loc-cond-bloc" data-cond="charges">
          <h4>{LIBELLE_CHARGES_COPRO_LIGNE} <span className="loc-oblig">*</span></h4>
          {charges.indisponible === true ? (
            <p className="loc-alerte loc-alerte--orange" style={{ margin: 0 }} data-charges-sans-migration>Mise à jour de la base à appliquer (migration 400) : le paiement des charges ne sera pas enregistré.</p>
          ) : (
            <>
              <Pilules etiquette={LIBELLE_CHARGES_COPRO_LIGNE} options={CHARGES_AFFICHEES} libelle={LIBELLE_PAYEES} valeur={s.chargesCopro ?? null}
                onChoix={(v) => { charges.onChoix?.(v); maj({ chargesCopro: v }); }} />
              <small className="loc-muet" data-charges-aide>Qui règle les charges de copropriété au syndic : c’est la donnée du bien (sa fiche la montre aussi).</small>
              {charges.signal ? <p className="loc-alerte loc-alerte--orange" style={{ margin: 0 }} role="status" data-charges-signal>{charges.signal}</p> : null}
              {manque('chargesCopro')}
            </>
          )}
        </div>
      )}
      </div>

      <div className="loc-cond-bloc loc-cond-bloc--large" data-cond="commentaire">
        <h4>Commentaires</h4>
        <label className="loc-champ">Commentaire libre (facultatif)
          <textarea value={s.commentaire} maxLength={4000} onChange={(e) => maj({ commentaire: e.target.value })} /></label>
      </div>
    </div>
  );
}

export interface ProprieteHonoraires {
  calcul: CalculHonoraires | null; charge?: boolean; lienBien: string | null;
  /**
   * Arno (21/10/2026, 402) — « Nouveau locataire » seulement : le MONTANT des honoraires propriétaire (€ TTC), TOUJOURS présent ;
   * pré-rempli avec le calcul tant qu'il n'a pas été modifié à la main (`manuel`). Absent (fiche du locataire) : lecture seule.
   */
  saisie?: SaisieHonoraires;
}

/** Le montant saisi et s'il a été modifié à la main ; `erreur` : le message sous le champ (montant illisible ou vide). */
export interface SaisieHonoraires { valeur: string; manuel: boolean; onChange: (v: { valeur: string; manuel: boolean }) => void; erreur?: ReactNode }

/**
 * Arno (24/10/2026) — un montant SAISI À LA MAIN n'est jamais écrasé par le calcul (même après une surface modifiée dans
 * « Caractéristiques du bien loué ») : l'écart avec le barème est DIT — « au barème : 935,03 € (écart : +64,97 €) ». `null` : pas de
 * calcul, montant illisible, ou aucun écart. PUR.
 */
export function ecartHonoraires(saisie: string, cible: string, unite = ''): string | null {
  const a = enCentimes(saisie);
  const b = enCentimes(cible);
  if (cible.trim() === '' || typeof a !== 'number' || typeof b !== 'number' || a === b) return null;
  const d = b - a;
  return `au barème : ${formaterCentimes(b)}${unite} (écart : ${d > 0 ? '+' : '−'}${formaterCentimes(Math.abs(d))})`;
}

/**
 * 🔴 Arno (24/10/2026) — LES HONORAIRES PROPRIÉTAIRE SE SAISISSENT EN HT. La valeur ENREGISTRÉE reste le TTC (le barème légal est en
 * € TTC/m², le mail ADHOC & MONGA, le total des honoraires et les conditions d'entrée lisent le TTC) : rien ne change en base. Le
 * HT AFFICHÉ = TTC ÷ 1,2 ; un HT SAISI → TTC = HT × 1,2 au centime, UNE fois, à la frappe (aller-retour exact au centime :
 * l'écart d'arrondi du TTC, ≤ 0,005 €, fait ≤ 0,0042 € de HT). Les mêmes fonctions que le « Suivi commercial » : une seule valeur.
 */
const deuxDecimales = (x: number): string => x.toFixed(2).replace('.', ',');
export const htDuTtc = (ttc: string): string => { const v = lireMontant(ttc); return typeof v === 'number' ? deuxDecimales(ttcVersHt(v)) : ''; };
/** Un HT saisi → le TTC (texte) ; '' si vide ; null si illisible. */
export const ttcDuHt = (ht: string): string | null => {
  // La même lecture que le montant saisi : au centime au plus (« 12,345 » est refusé, jamais arrondi en silence).
  const m = montantHonorairesSaisi(ht);
  return m === null ? '' : m === false ? null : deuxDecimales(htVersTtc(Number(m)));
};

/**
 * 🔴 Arno (25/10/2026) — les honoraires agence saisis à la main et le barème qui diffère : « barème : 779,19 € HT — votre saisie :
 * 800,00 € HT » (en HT, comme le champ). `null` : pas de barème, montant illisible, ou aucun écart. PUR.
 */
export function ecartAgence(saisieTtc: string, cibleTtc: string): string | null {
  const a = enCentimes(htDuTtc(saisieTtc));
  const b = enCentimes(htDuTtc(cibleTtc));
  if (cibleTtc.trim() === '' || typeof a !== 'number' || typeof b !== 'number' || a === b) return null;
  return `barème : ${formaterCentimes(b)} HT — votre saisie : ${formaterCentimes(a)} HT`;
}

/** Une réponse de calcul inattendue se lit comme « pas de calcul » (jamais un écran qui tombe). */
function calculLisible(c: CalculHonoraires | null | undefined): CalculHonoraires | null {
  return c != null && ['ok', 'surface_manquante', 'sans_bareme', 'saisi'].includes((c as { etat?: string }).etat ?? '') ? c : null;
}

/** La mention sous un champ vide sans surface (Arno, 21/10/2026). */
export const MENTION_SURFACE_INCONNUE = 'Surface inconnue : saisissez le montant';

/**
 * L'encadré « HONORAIRES PROPRIÉTAIRE » et, dessous, le « Total des honoraires » = honoraires agence (locataire, des sommes
 * dues) + total honoraires propriétaire. Surface manquante : on le dit, avec le lien vers la fiche.
 * Arno (21/10/2026, 402) — avec `saisie` (« Nouveau locataire ») : le champ « Montant des honoraires propriétaire (€ TTC) »,
 * toujours là ; pré-rempli par le calcul (bulle ⓘ), librement modifiable ; modifié → « saisi à la main · recalculer ».
 */
function EncadreHonoraires({ h, agence, obligatoire = false }: { h: ProprieteHonoraires; agence: number | null | undefined; obligatoire?: boolean }) {
  const idHono = useId();
  // Une réponse inattendue se lit comme « pas de calcul » (jamais un écran qui tombe).
  const c = h.calcul != null && ['ok', 'surface_manquante', 'sans_bareme', 'saisi'].includes((h.calcul as { etat?: string }).etat ?? '') ? h.calcul : null;
  const sa = h.saisie;
  const manuel = sa !== undefined && sa.manuel;
  // Le pré-remplissage : le calcul, tant que le champ n'a pas été modifié à la main (et il suit le calcul s'il change).
  const cible = c !== null && c.etat === 'ok' ? montantPourChamp(c) : '';
  useEffect(() => {
    if (sa === undefined || sa.manuel || h.charge === true || sa.valeur === cible) return;
    sa.onChange({ valeur: cible, manuel: false });
  }, [sa, cible, h.charge]);
  // Le total : le montant saisi à la main s'il l'est, sinon le calcul (exact).
  const saisi = manuel ? montantHonorairesSaisi(sa.valeur) : null;
  const pourTotal: CalculHonoraires | null = manuel
    ? (typeof saisi === 'string' ? { etat: 'saisi', zone: 'autre', date: '', dateSupposee: false, total: saisi } : null)
    : c;
  const total = totalDesHonoraires(agence === undefined ? null : agence, pourTotal);
  const idChamp = `${idHono}-montant`;
  const detail = c !== null && c.etat === 'ok' ? lignesHonoraires(c) : [];
  // 🔴 Arno (24/10/2026) — le champ montre le HT ; pendant la frappe, il garde ce qui est tapé (et un montant illisible reste visible).
  const [frappe, setFrappe] = useState<string | null>(null);
  const htAffiche = frappe ?? (sa === undefined ? '' : htDuTtc(sa.valeur));
  const ttcLu = sa === undefined ? undefined : enCentimes(sa.valeur);
  return (
    <>
      <div className="loc-cond-bloc" data-cond="honoraires-proprietaire" aria-live="polite">
        <h4>Honoraires propriétaire{obligatoire && <> <span className="loc-oblig">*</span></>}</h4>
        {sa !== undefined && (
          <div className="loc-champ loc-hono-champ" data-hono-montant>
            <span className="loc-champ-tete">
              <label htmlFor={idChamp} className="loc-hono-libelle">Montant des honoraires propriétaire (€{'\u00a0'}HT)</label>
              {!manuel && detail.length > 0 && (
                <InfoBulle libelle="Montant des honoraires propriétaire" etiquette="Détail du calcul" cible={`${idHono}-bulle`} dansLEcran
                  contenu={<span className="loc-bulle-calcul" data-detail-calcul="montant">{detail.map((l) => (
                    <span key={l.mot}>{l.mot} : {l.detail !== undefined ? `${l.detail} = ` : ''}<strong>{l.valeur}</strong></span>))}
                    {/* Le barème légal est en € TTC/m² : le HT du champ en est déduit (÷ 1,2). */}
                    <span data-detail-ht>Soit, hors taxes : {montantPourChamp(c)} € TTC ÷ 1,2 = <strong>{htDuTtc(montantPourChamp(c))} € HT</strong></span></span>} />
              )}
            </span>
            {/* 🔴 25/10/2026 — le MÊME format que « Honoraires agence (€ HT) » : largeur (une colonne des sommes dues), hauteur, police, « € », rayon, exemple. */}
            <CaseEuros id={idChamp} value={htAffiche} placeholder="ex. 983,75" data-hono-saisie
              onChange={(e) => {
                const v = e.target.value;
                setFrappe(v);
                const ttc = ttcDuHt(v);
                // Vidé alors qu'aucun calcul n'existe : rien de « saisi » (le champ redevient simplement vide). Illisible : le texte tel quel
                // (le motif « un montant en euros » s'affiche, rien n'est envoyé).
                sa.onChange({ valeur: ttc === null ? v : ttc, manuel: !(v.trim() === '' && cible === '') });
              }}
              onBlur={() => { if (frappe !== null && ttcDuHt(frappe) !== null) setFrappe(null); }} />
            {typeof ttcLu === 'number' && <small className="loc-hono-ttc" data-hono-ttc>soit {formaterCentimes(ttcLu)} TTC</small>}
            <span className="loc-hono-mention" data-hono-mention>
              {manuel ? (
                <>{MENTION_SAISI_MAIN}{ecartHonoraires(htDuTtc(sa.valeur), htDuTtc(cible), ' HT') !== null && <span data-hono-ecart>{' · '}{ecartHonoraires(htDuTtc(sa.valeur), htDuTtc(cible), ' HT')}</span>}
                  {cible !== '' && <>{' · '}<button type="button" className="loc-lien-recalculer" data-hono-recalculer
                  onClick={() => { setFrappe(null); sa.onChange({ valeur: cible, manuel: false }); }}>recalculer</button></>}</>
              ) : h.charge !== true && c !== null && c.etat === 'surface_manquante' ? MENTION_SURFACE_INCONNUE
                : h.charge !== true && c !== null && c.etat === 'ok' ? 'calculé avec la surface du bien — modifiable' : null}
            </span>
            {sa.erreur}
          </div>
        )}
        {h.charge === true ? <p className="loc-muet" style={{ margin: 0 }}>Calcul…</p>
          : c === null ? <p className="loc-muet" style={{ margin: 0 }}>Choisissez le bien loué : le calcul part de sa surface Carrez/Boutin.</p>
            : c.etat === 'surface_manquante' ? (
              <p className="loc-alerte loc-alerte--orange" style={{ margin: 0 }} data-surface-manquante>
                {c.motif}.{h.lienBien !== null && <>{' '}<a href={h.lienBien}>Ouvrir la fiche du bien</a></>}</p>
            ) : c.etat === 'sans_bareme' ? (
              <p className="loc-alerte loc-alerte--orange" style={{ margin: 0 }} data-sans-bareme>{c.motif}.</p>
            ) : c.etat === 'saisi' ? (
              /* Arno (21/10/2026, 402) : un montant saisi à la main (relu) — dit comme tel, sans barème. */
              <dl className="loc-cond-calcul" data-hono-saisi>
                {lignesHonoraires(c).map((l) => <div key={l.mot} className="loc-cond-calcul-total"><dt>{l.mot}</dt><dd>{l.valeur}</dd></div>)}
              </dl>
            ) : manuel ? null : (
              <>
                <dl className="loc-cond-calcul">
                  {lignesHonoraires(c).map((l, i) => (
                    <div key={l.mot} className={l.detail === undefined ? 'loc-cond-calcul-total' : undefined}>
                      <dt>
                        <span className="loc-champ-tete">{l.mot}
                          {/* Arno (20/10/2026) : la formule passe dans la bulle « Détail du calcul ». */}
                          {l.detail !== undefined && (
                            <InfoBulle libelle={l.mot} etiquette="Détail du calcul" cible={`${idHono}-${i}`} dansLEcran
                              contenu={<span className="loc-bulle-calcul" data-detail-calcul={l.mot}><span>{l.detail}</span><span>= <strong>{l.valeur}</strong></span></span>} />
                          )}
                        </span>
                      </dt><dd>{l.valeur}{sa !== undefined ? ' TTC' : ''}</dd>
                    </div>
                  ))}
                </dl>
                <p className="loc-muet" style={{ margin: 0 }} data-zone-tarif>
                  Zone : <strong>{LIBELLE_ZONE[c.zone]}</strong> — tarif {tarifAffiche(lireDecimal(c.tarifZone) ?? ZERO)}, état des lieux {tarifAffiche(lireDecimal(c.tarifEdl) ?? ZERO)} ;
                  barème du {c.baremeDepuis.split('-').reverse().join('/')}{c.dateSupposee ? ' (date d’entrée non saisie : barème du jour)' : ''}.</p>
              </>
            )}
      </div>
      <p className="loc-cond-total loc-cond-total--general" data-total-honoraires>
        <span>Total des honoraires <small>(agence + propriétaire)</small></span>
        <strong>{total === null ? '—' : eurosAffiches(total)}</strong>
      </p>
    </>
  );
}

/** Les encadrés : les jetons du thème seulement, le même dessin que les blocs DPE / PNO de « Nouveau bien ». */
export const CSS_CONDITIONS = INFOBULLE_CSS + CSS_INDICES + `
/* 423 — la rangée « Loyer mensuel | Indice des loyers » : deux blocs de même hauteur (une rangée de la grille à eux deux). */
.loc-cond-seul,.loc-cond-paire{display:contents}
@media (min-width:900px){ .loc-cond-paire{display:grid;grid-column:1 / -1;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;align-items:stretch} }
.loc-champ-tete{display:flex;align-items:center;gap:6px;min-width:0;max-width:100%}
/* L'intitulé : une seule ligne, jamais coupé ; sa police s'ajuste (composant Intitule). Le picto le suit, aligné au milieu du texte. */
.loc-intitule{flex:0 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:clip;line-height:1.3}
.loc-champ-tete .svv-pil-ib{flex:0 0 auto}
.loc-champ-tete .svv-pil-ib-btn{margin:-11px -11px -11px -8px}
.loc-invisible{position:absolute;top:0;left:0;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
/* « € » en suffixe dans la case : gris, non sélectionnable, ne prend jamais le clic (la saisie passe dessous). */
.loc-case-euros{position:relative;display:block;min-width:0}
.loc-case-euros input{width:100%;box-sizing:border-box;padding-right:2.2em}
.loc-suffixe-euros{position:absolute;right:.9em;top:50%;transform:translateY(-50%);color:var(--color-svv-muted);pointer-events:none;user-select:none;-webkit-user-select:none;font-weight:600}
.loc-bulle-calcul{display:flex;flex-direction:column;gap:4px}
/* Le montant des honoraires propriétaire (Arno, 21/10/2026) : une case de la largeur des autres montants, la mention dessous. */
.loc-hono-champ{min-width:0}
/* 🔴 Arno (25/10/2026) — bloc moins haut : le libellé (et son ⓘ) à gauche, le champ à DROITE sur la même ligne, aligné sur le bord droit
   du bloc comme les montants « … € TTC » dessous ; « soit X € TTC » et la mention passent sous le champ, alignés à droite. Au téléphone
   (≤ 600 px) : le libellé, puis le champ en pleine largeur. */
@media (min-width:601px){
  .loc-hono-champ{max-width:none;display:grid;grid-template-columns:minmax(0,1fr) var(--l-montant);column-gap:16px;row-gap:4px;align-items:center}
  .loc-hono-champ > .loc-champ-tete{grid-column:1;grid-row:1}
  .loc-hono-champ > .loc-case-euros{grid-column:2;grid-row:1}
  .loc-hono-champ > :not(.loc-champ-tete):not(.loc-case-euros){grid-column:1 / -1;justify-self:end;text-align:right}
  .loc-hono-champ > .loc-hono-mention{justify-content:flex-end}
}
.loc-hono-libelle{font-weight:700;color:var(--color-svv-ink);min-width:0;overflow-wrap:anywhere}
.loc-hono-mention{font-size:.85rem;font-weight:400;color:var(--color-svv-muted);display:flex;flex-wrap:wrap;align-items:center;gap:0 4px;min-height:1.2em}
.loc-hono-mention:empty{display:none}
/* 🔴 25/10/2026 — sous « Honoraires agence » (une colonne étroite) : la mention se lit comme une phrase qui passe à la ligne, pas en morceaux. */
.loc-hono-mention[data-agence-mention]{display:block;line-height:1.45}
.loc-bulle-calcul > span{display:block}
.loc-champ-pied{display:flex;flex-direction:column;gap:4px;min-width:0}
.loc-champ-pied:empty{display:none}
/* Les quatre « Sommes dues » : rangées partagées (sous-grille) — intitulés alignés, cases à la même hauteur. */
.loc-grille-sommes{grid-auto-rows:auto}
/* Paliers fixes (jamais 3 + 1) : 1 colonne au téléphone, 2 en tablette, les 4 sur une rangée dès 960 px. */
.loc-cond-bloc .loc-grille.loc-grille-sommes{grid-template-columns:minmax(0,1fr)}
@media (min-width:560px){ .loc-cond-bloc .loc-grille.loc-grille-sommes{grid-template-columns:repeat(2,minmax(0,1fr))} }
@media (min-width:960px){ .loc-cond-bloc .loc-grille.loc-grille-sommes{grid-template-columns:repeat(4,minmax(0,1fr))} }
.loc-grille-sommes > .loc-champ-somme{display:grid;grid-row:span 3;grid-template-rows:subgrid;align-content:start;row-gap:8px}
.loc-grille-sommes > .loc-champ-somme > .loc-champ-tete{align-self:end}
.loc-cond{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;container-type:inline-size}
/* 🔴 Arno (25/10/2026) — UN SEUL FORMAT POUR LES MONTANTS ISOLÉS DU BLOC 3 (honoraires propriétaire, montant du dépôt) : la largeur EXACTE
   d'un champ des « Sommes dues » (« Honoraires agence (€ HT) ») — une colonne de leur grille (4 dès 960 px, 2 dès 560 px, sinon toute la
   largeur), calculée sur la largeur du formulaire (100cqw) moins le cadre d'un bloc (2 × 20 px de marge + 2 × 2 px de bordure) et les
   écarts de la grille (22 px dans les écrans amples, 14 px sinon). Hauteur, police, « € » et rayon : le même composant (CaseEuros). */
.loc-cond{--g-montant:14px}
.loc-ample .loc-cond{--g-montant:22px}
.loc-cond{--l-montant:100%}
@media (min-width:560px){ .loc-cond{--l-montant:calc((100cqw - 44px - var(--g-montant)) / 2)} }
@media (min-width:960px){ .loc-cond{--l-montant:calc((100cqw - 44px - 3 * var(--g-montant)) / 4)} }
@media (max-width:480px){ .loc-cond{--l-montant:100%} }
.loc-cond-bloc[data-cond="depot"] [data-depot-montant] > .loc-case-euros,.loc-hono-champ > .loc-case-euros{width:var(--l-montant);max-width:100%}
@media (max-width:600px){ .loc-hono-champ > .loc-case-euros{justify-self:end;margin-left:auto} }
@media (min-width:900px){ .loc-cond{grid-template-columns:repeat(2,minmax(0,1fr))} .loc-cond-bloc--large,.loc-cond-bloc[data-cond="sommes"],.loc-cond-bloc[data-cond="entretien"],.loc-cond-bloc[data-cond="honoraires-proprietaire"],.loc-cond-total--general{grid-column:1 / -1} }
.loc-cond-bloc{display:flex;flex-direction:column;gap:12px;min-width:0;border:2px solid var(--color-svv-line);border-radius:20px;padding:18px 20px;background:var(--color-svv-field);box-sizing:border-box}
@media (max-width:480px){ .loc-cond-bloc{padding:16px 12px} }
.loc-hono-ttc{font-size:.82rem;color:var(--color-svv-muted)}
.loc-cond-bloc > h4,.loc-cond-tete > h4{margin:0;font-size:1.08rem;font-weight:700;color:var(--color-svv-ink)}
/* Arno (24/10/2026) — le titre et son geste compact sur UNE ligne : le bouton ne grandit pas la ligne (marges negatives) ni ne decale le titre. */
.loc-cond-tete{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap}
.loc-cond-tete > .loc-bouton-compact{min-height:30px;height:30px;margin:-5px 0;padding:0 12px;font-size:.82rem;width:auto;line-height:1;white-space:nowrap}
.loc-cond-bloc[data-cond="entretien"] > .loc-sous-section{padding-top:0}
.loc-cond-sous{display:flex;flex-direction:column;gap:8px;min-width:0}
.loc-cond-mot{font-weight:700;color:var(--color-svv-ink)}
.loc-cond-bloc .loc-champ input,.loc-cond-bloc .loc-champ textarea{min-height:48px;box-sizing:border-box}
.loc-cond-total{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin:0;padding-top:12px;border-top:2px solid var(--color-svv-line);font-size:1.08rem;color:var(--color-svv-ink)}
.loc-cond-total strong{white-space:nowrap}
.loc-aide-prorata{font-size:.85rem;font-weight:400;color:var(--color-svv-muted);display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.loc-lien-recalculer{border:0;background:none;padding:0 4px;min-height:44px;font:inherit;font-weight:700;color:var(--color-svv-ink);text-decoration:underline;cursor:pointer}
.loc-cond-total--general{border:2px solid var(--color-svv-line);border-radius:20px;padding:14px 20px;background:var(--color-svv-surface)}
.loc-cond-garants{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;font-weight:700;color:var(--color-svv-ink)}
.loc-cond-garants li::before{content:"Garant : ";font-weight:400;color:var(--color-svv-muted)}
.loc-cond-ajout{width:auto;min-height:48px;align-self:flex-start}
.loc-cond-calcul{display:flex;flex-direction:column;gap:8px;margin:0}
.loc-cond-calcul > div{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.loc-cond-calcul dt{display:flex;flex-direction:column;gap:2px;font-weight:700;color:var(--color-svv-ink);min-width:0}
.loc-cond-calcul dt small{font-weight:400;color:var(--color-svv-muted);overflow-wrap:anywhere}
.loc-cond-calcul dd{margin:0;font-weight:700;color:var(--color-svv-ink);white-space:nowrap}
.loc-cond-calcul-total{border-top:2px solid var(--color-svv-line);padding-top:8px}
.loc-cond-lecture{display:grid;grid-template-columns:minmax(0,1fr);gap:4px 16px;margin:0}
@media (min-width:640px){ .loc-cond-lecture{grid-template-columns:minmax(10rem,16rem) minmax(0,1fr)} }
.loc-cond-lecture dt{font-weight:700;color:var(--color-svv-ink)}
.loc-cond-lecture dd{margin:0 0 6px;color:var(--color-svv-ink);overflow-wrap:anywhere;white-space:pre-wrap}
`;
