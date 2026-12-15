'use client';

import { majusculesDigicode } from '../../../../lib/location/digicodeImmeuble';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { formaterDateIso, titreLogement } from '../../../../lib/gestion/annuaireRecherche';
import type { FicheLot } from '../../../../lib/gestion/annuaireRepo';
import type { FicheUrl } from '../../../../lib/gestion/ecranUrl';
import { libelleEntretien } from '../../../../lib/location/entretien';
import type { ResumeBien } from '../../../../lib/location/resumeBienRepo';
import { DPE_NON_SOUMIS, LIBELLE_DPE_NON_SOUMIS, PAYEES_PAR } from '../../../../lib/location/bienComplet';
import { libelleEtage } from '../../../../lib/location/locationBien';
import { batimentOuCage, LIBELLE_BATIMENT_CAGE } from '../../../../lib/gestion/batimentsCopropriete';
import { lignesResume } from '../../../../lib/location/resumeBienLignes';
import { CSS_EDITION_ENCART, useRelectureBien, useVersionBien } from './EditionEncart';
import { adresseModifier } from '../../../../lib/gestion/ficheBienAdresses';
import { avecRetour } from '../../../../lib/navigation/retour';
import { retourDeLaPage } from '../_composants/NavigationRetour';
import { ANCRE_TAUX_GESTION, mentionOrigineTaux, motTauxGestion, suiteTauxGestion, type LigneTauxGestion } from '../../../../lib/location/tauxGestionBien';
import { lignesVertes, partiesDuBloc, TEXTE_CARTOUCHE_COMPLEMENT, valeursValidees } from '../../../../lib/location/complement/valeursVertes';
import { LigneComplementsProprietaire, useComplementsDuBien } from '../location/ComplementsProprietaireFiche';

/**
 * ══ 🔴🔴 FICHE BIEN — L'ENCART : UN RÉSUMÉ TOUJOURS VISIBLE, UN DÉTAIL DÉPLIABLE (Arno, 20/10/2026) ═══════════════════════════
 *
 * « En haut, le résumé “Caractéristiques” : adresse, immeuble, type, meublé, pièces, étage, surfaces, annexes, époque de
 * construction, chauffage — UNE SEULE ligne par information, la Location d'abord, l'import WIPPIMMO à défaut, jamais deux
 * valeurs contradictoires (`resumeBienLignes.ts`). Dessous, replié par défaut : Situation et accès · Copropriété · DPE et
 * entretiens · Commentaire. Un clic sur l'encart, ou “Voir le détail du bien ⌄”, le déplie en douceur ; “Masquer le détail ⌃”
 * le replie. Même comportement sur téléphone et ordinateur. »
 * 🔴 Les groupes « Gestion » et « Location en cours » sont RETIRÉS de l'encart (décision d'Arno du 20/10/2026), sans être
 *    déplacés. Un groupe du détail entièrement vide garde son titre et dit « non renseigné ».
 * Lu à la source (`resumeBienRepo.ts`) ; tant que la lecture n'est pas arrivée — ou si elle échoue — les lignes tirées de la
 * fiche (adresse, immeuble, type, pièces, surface) s'affichent seules.
 * 🔴 Arno (23/10/2026) : les cinq « Modifier » par groupe sont REMPLACÉS par UN seul « Modifier » (en tête de l'encart) qui mène
 *    DIRECTEMENT à la page « Ajouter un nouveau bien », pré-remplie (`/admin/{location|gestion}/bien/[id]/modifier`,
 *    `ModifierFicheBien.tsx`) — l'encart lui-même n'a aucun champ de saisie. La fiche se met à jour toute seule : son empreinte est
 *    relue toutes les quelques secondes (`useVersionBien`).
 */
const API = '/api/admin/gestion/annuaire/location';

const rien = (mot = 'non renseigné'): ReactNode => <span className="ann-inconnu">{mot}</span>;
const m2 = (n: number): string => `${String(n).replace('.', ',')} m²`;
const ouiNon = (v: boolean | null | undefined, feminin = false): ReactNode => (v === true ? 'oui' : v === false ? 'non' : rien(feminin ? 'non renseignée' : 'non renseigné'));

/** Un groupe du détail ; entièrement vide, il garde son titre et dit « non renseigné ». */
function Groupe({ titre, cle, vide, children }: { titre: string; cle: string; vide: boolean; children: ReactNode }) {
  return (
    <section className="rb-groupe" data-groupe={cle}>
      <div className="eden-tete"><h4 className="rb-titre">{titre}</h4></div>
      {vide ? <p className="rb-vide" data-rb-vide={cle}>{rien()}</p> : <dl className="ann-champs">{children}</dl>}
    </section>
  );
}

/**
 * 🔴🔴 Arno (13/12/2026) — LA LIGNE « TAUX DE GESTION » sous « Mandat de gestion » : « 4,16 % HT — sur charges comprises — soit 54,08 € HT /
 * mois » (le taux du bail en cours, sinon la proposition de la Location, dite en petit) ; une annexe rattachée : « sans objet ». Le petit
 * « Modifier » mène à la page « Modifier », sur le champ (le même geste que le « Modifier » de l'encart, avec son récapitulatif).
 */
function LigneTauxGestionFiche({ l, modifier }: { l: LigneTauxGestion; modifier: string | null }) {
  if (l.annexeDe !== null) {
    return (<><dt>Taux de gestion</dt>
      <dd data-rb="taux-gestion" data-taux-sans-objet>sans objet <span className="rb-note">— annexe comptée avec son logement ({l.annexeDe.libelle})</span></dd></>);
  }
  if (l.taux === null) return null;
  const mention = mentionOrigineTaux(l.taux.origine);
  // Le texte et le « Modifier » côte à côte (le lien passe dessous s'il manque de place) ; le montant ne se coupe pas (« soit 54,08 € HT / mois »).
  return (<><dt>Taux de gestion</dt>
    <dd data-rb="taux-gestion" data-taux-origine={l.taux.origine} className="rb-taux">
      <span className="rb-taux-texte">{motTauxGestion(l.taux)} — <span className="rb-insecable">{suiteTauxGestion(l.taux)}</span>
        {mention !== null && <span className="rb-note" data-taux-mention> · {mention}</span>}</span>
      {modifier !== null && <>{' '}<a className="rb-lien rb-modifier-taux" href={modifier} data-modifier-taux>Modifier</a></>}</dd></>);
}

/**
 * 🔴🔴 Arno (15/12/2026, 22h41) — « ajouter dans le bloc Caractéristiques, en première ligne juste à gauche du bouton "Modifier", un cartouche vert
 * "Complément propriétaire" qui indique que certaines caractéristiques de ce bien ont été fournies directement depuis le formulaire envoyé au propriétaire ».
 * Présent seulement quand au moins une ligne du bloc est verte. Sa bulle s'ouvre au survol, au toucher (un appui l'ouvre, un autre la ferme) et au clavier
 * (Entrée) ; Échap ou un appui ailleurs la referme. Le survol n'est jamais le seul chemin.
 */
function CartoucheComplement() {
  const [clic, setClic] = useState(false);
  const [survol, setSurvol] = useState(false);
  const ouvert = clic || survol;
  const zone = useRef<HTMLSpanElement>(null);
  const idBulle = useId();
  const fermer = (): void => { setClic(false); setSurvol(false); };
  /**
   * La bulle, calée sous le cartouche par la droite, ne sort JAMAIS de l'écran (au téléphone, le cartouche n'est pas au bord : mesuré le 15/12/2026, elle
   * débordait de 36 px à gauche à 390 px) — le décalage se calcule AVANT l'ouverture, depuis la place du cartouche et la plus grande largeur de la bulle.
   */
  const [decalage, setDecalage] = useState(0);
  const placer = (): void => {
    if (zone.current === null || typeof document === 'undefined') return;
    const ecran = document.documentElement.clientWidth || window.innerWidth;
    const droite = zone.current.getBoundingClientRect().right;
    const largeur = Math.min(280, ecran - 40);
    let d = droite - largeur < 8 ? 8 - (droite - largeur) : 0;
    if (droite + d > ecran - 8) d = ecran - 8 - droite;
    setDecalage(d);
  };
  useEffect(() => {
    if (!ouvert) return;
    const hors = (e: Event): void => { if (zone.current !== null && !zone.current.contains(e.target as Node)) fermer(); };
    const echap = (e: KeyboardEvent): void => { if (e.key === 'Escape') fermer(); };
    document.addEventListener('mousedown', hors);
    document.addEventListener('touchstart', hors);
    document.addEventListener('keydown', echap);
    return () => { document.removeEventListener('mousedown', hors); document.removeEventListener('touchstart', hors); document.removeEventListener('keydown', echap); };
  }, [ouvert]);
  return (
    <span className="rb-cartouche" ref={zone} onMouseEnter={() => { placer(); setSurvol(true); }} onMouseLeave={() => setSurvol(false)}>
      {/* le toucher « survole » d'abord : l'appui qui suit garde la bulle ouverte ; un second appui la ferme */}
      <button type="button" className="rb-cartouche-btn" aria-expanded={ouvert} aria-describedby={ouvert ? idBulle : undefined} data-cartouche-complement
        onClick={() => { if (clic) fermer(); else { placer(); setClic(true); } }}>
        <span className="rb-cartouche-pastille">Complément propriétaire</span>
      </button>
      {ouvert && <span className="rb-cartouche-bulle" role="tooltip" id={idBulle} data-cartouche-bulle
        style={decalage === 0 ? undefined : { right: `${-decalage}px` }}>{TEXTE_CARTOUCHE_COMPLEMENT}</span>}
    </span>
  );
}

// `ouvrir` reste dans la signature (appelants inchangés) : depuis le retrait de « Location en cours », l'encart n'ouvre plus de fiche.
export function ResumeBienFiche({ f, modifiable = false }: { f: FicheLot; ouvrir: (s: FicheUrl['sorte'], id: number) => void;
  /** Arno (21/10/2026) — l'encart modifiable sur place (le droit d'écrire la fiche). */
  modifiable?: boolean }) {
  const [r, setR] = useState<ResumeBien | null>(null);
  const [deplie, setDeplie] = useState(false);
  const idDetail = useId();
  // Arno (21/10/2026) — la relecture : à chaque modification du bien dans la page, et au retour sur l'onglet (une seule source).
  const [relu, setRelu] = useState(0);
  useRelectureBien(f.id, () => setRelu((x) => x + 1));
  // La page « Modifier » de la tuile d'où l'on vient (la fiche est commune à la Gestion et à la Location).
  const depuisLaLocation = (usePathname() ?? '').startsWith('/admin/location');
  // 🔴🔴 (Arno, 15/12/2026, 22h41) les réponses du propriétaire, lues par la fiche (droit Location) : lignes vertes, cartouche, dernière ligne ; sinon `null`
  const complements = useComplementsDuBien();
  useEffect(() => {
    let vivant = true;
    if (relu === 0) setR(null);
    void (async () => {
      try {
        const res = await fetch(`${API}?resume=${f.id}`, { cache: 'no-store' });
        const d = await res.json() as { etat?: string; data?: ResumeBien };
        if (vivant && d.etat === 'ok' && d.data !== undefined && d.data !== null && typeof d.data === 'object' && 'caracteristiques' in d.data) setR(d.data);
      } catch { /* la lecture a échoué : les lignes de la fiche restent seules */ }
    })();
    return () => { vivant = false; };
  }, [f.id, relu]);
  // Arno (23/10/2026) — la mise à jour automatique : l'empreinte du bien, relue toutes les quelques secondes (après la lecture du résumé).
  useVersionBien(f.id);

  const c = r?.caracteristiques;
  const lr = lignesResume({ nature: f.nature, typeBien: f.typeBien, surfaceM2: f.surfaceM2 }, c === undefined ? undefined : {
    famille: c.famille, familleCle: c.familleCle ?? null, type: c.type, meuble: c.meuble, nombrePieces: c.nombrePieces,
    surfaceHabitableM2: c.surfaceHabitableM2, surfaceCarrezM2: c.surfaceCarrezM2, surfaceExterieureM2: c.surfaceExterieureM2, surfaceM2: c.surfaceM2,
  });
  const s = r?.situation;
  const co = r?.copropriete;
  const d = r?.dpe;
  const g = r?.gestion;
  const parking = lr.famille === 'parking';
  const etage = libelleEtage(s?.etage ?? c?.etage ?? null);
  const annexes = c?.annexesDetail ?? [];
  /**
   * 🔴🔴 Arno (15/12/2026, 22h41) — « écrire en vert toutes les informations qui sont arrivées depuis le formulaire propriétaire et enregistrées dans le
   * résumé des caractéristiques » : une ligne est verte quand ce qu'elle AFFICHE est égal à la valeur VALIDÉE du formulaire (`valeursVertes.ts`) ;
   * modifiée depuis par l'agence, elle redevient normale. En plus du vert, un souligné pointillé (la couleur n'est jamais seule) et, pour un lecteur
   * d'écran, « (fourni par le propriétaire) ». Aucune ligne verte : le bloc est exactement celui d'avant.
   */
  const validees = valeursValidees(complements?.proposes ?? []);
  const vertes = r === null ? new Set<string>() : lignesVertes(validees, partiesDuBloc(r, lr, validees.keys()));
  const vert = (k: string): { className?: string; 'data-rb-proprietaire'?: '' } => (vertes.has(k) ? { className: 'rb-proprietaire', 'data-rb-proprietaire': '' } : {});
  const ditVert = (k: string): ReactNode => (vertes.has(k) ? <span className="sr-only"> (fourni par le propriétaire)</span> : null);
  const modifier = modifiable && r !== null
    ? <a className="eden-bouton" href={avecRetour(adresseModifier(f.id, depuisLaLocation), retourDeLaPage())} data-modifier-fiche>Modifier</a> : null;
  /** Un clic sur l'encart déplie ou replie — sauf sur un lien ou un bouton (qui gardent leur geste) ou une sélection de texte. */
  const surClic = (e: React.MouseEvent<HTMLDivElement>): void => {
    if (r === null) return;
    // Arno (21/10/2026) : un clic DANS le formulaire de modification ou dans une de ses modales garde son geste, comme un champ.
    // 🔴 (15/12/2026) ni dans le cartouche « Complément propriétaire » et sa bulle, ni dans la dernière ligne « Compléments envoyés par le propriétaire »
    if ((e.target as HTMLElement).closest('[data-modifier-fiche-bien], [role="dialog"], [role="alertdialog"], [data-rb-sans-bascule]') !== null) return;
    if ((e.target as HTMLElement).closest('a, button, input, select, textarea') !== null) return;
    if (typeof window.getSelection === 'function' && (window.getSelection()?.toString() ?? '') !== '') return;
    setDeplie((v) => !v);
  };

  // Un groupe du détail est vide quand AUCUNE de ses informations n'est connue.
  const situationVide = s === undefined || [s.batiment, s.escalier, parking ? null : s.porte, s.precisionAcces, s.ascenseur, s.digicode].every((x) => x === null || x === '');
  const coproVide = co === undefined || (co.numLotCopro === null && co.syndic === null && co.derniereAg === null && (co.chargesCopro ?? null) === null && (c?.idFiscal ?? null) === null);
  const entretiens = g === undefined ? null : g.entretienAPrevoir === false ? 'non'
    : g.entretiens.length > 0 ? `oui — ${g.entretiens.map((e) => `${libelleEntretien({ sorte: e.sorte as 'chaudiere' | 'ramonage' | 'autre', nom: e.nom })}${e.dateAnniversaire ? ` (${formaterDateIso(e.dateAnniversaire)})` : ''}`).join(' · ')}`
      : g.entretienAPrevoir === true ? 'oui' : null;
  const dpeVide = (d === undefined || (d.classe === null && !d.nonSoumis && d.date === null)) && entretiens === null;

  return (
    <div className={`rb${deplie ? ' rb--deplie' : ''}`} data-resume-bien data-deplie={deplie ? 'oui' : 'non'} onClick={surClic}>
      <style>{CSS_RESUME_BIEN + CSS_EDITION_ENCART}</style>
      <section className="rb-groupe rb-resume" data-groupe="caracteristiques">
        <div className="eden-tete"><h4 className="rb-titre">Caractéristiques</h4>
          {/* 🔴🔴 (Arno, 15/12/2026, 22h41) le cartouche vert « Complément propriétaire », juste à gauche de « Modifier » — sans ligne verte, rien ne change */}
          {vertes.size > 0 ? <span className="rb-tete-actions" data-rb-sans-bascule><CartoucheComplement />{modifier}</span> : modifier}</div>
        <>
        {/* Arno (20/10/2026) : deux colonnes côte à côte à partir de 768 px — « Le bien » à gauche, « Surfaces et bâti » à droite
            (sans sous-titre visible) ; au téléphone, une seule colonne, la gauche puis la droite. */}
        <div className="rb-colonnes">
          <dl className="ann-champs rb-colonne" data-colonne="bien" aria-label="Le bien">
            <dt>Adresse</dt>
            {/* 🔴🔴 (lot 7b) l'adresse officielle par la fonction unique ; l'écriture d'origine WIPPIMMO en petit, jamais modifiée */}
            <dd data-rb="adresse">{f.adresseOfficielle ? f.adresseOfficielle.libelle : titreLogement(f.adresse, [f.codePostal, f.commune].filter((x) => x).join(' '))}
              {f.adresseOfficielle && <span className="ann-ecriture-origine" style={{ display: 'block' }} data-ecriture-origine>écriture d’origine : {titreLogement(f.adresse, [f.codePostal, f.commune].filter((x) => x).join(' '))}</span>}</dd>
            {f.immeuble && <><dt>Immeuble</dt><dd data-rb="immeuble">{f.immeuble}</dd></>}
            <dt>Type</dt>
            <dd data-rb="type" {...vert('type')}>{lr.type ?? rien()}{ditVert('type')}</dd>
            {lr.meuble !== undefined && <><dt>Meublé</dt><dd data-rb="meuble" {...vert('meuble')}>{ouiNon(lr.meuble)}{ditVert('meuble')}</dd></>}
            {lr.pieces !== undefined && <><dt>{lr.famille === 'local' ? 'Bureaux / pièces' : 'Pièces'}</dt><dd data-rb="pieces" {...vert('pieces')}>{lr.pieces ?? rien('non renseignées')}{ditVert('pieces')}</dd></>}
            <dt>Étage</dt>
            <dd data-rb="etage" {...vert('etage')}>{etage ?? rien()}{ditVert('etage')}</dd>
            {/* Parking : le n° de place dans le résumé (Arno, 20/10/2026) — il quitte alors le détail (une seule ligne par information). */}
            {parking && <><dt>N° de place</dt><dd data-rb="porte" {...vert('porte')}>{s?.porte ?? rien()}{ditVert('porte')}</dd></>}
            {f.proprietaireId === null && (
              <>
                <dt>Propriétaire</dt>
                <dd><span className="ann-inconnu">{f.proprietaireNom || 'non rattaché'} — nom porté par plusieurs fiches WIPPIMMO, non tranché</span></dd>
              </>
            )}
          </dl>
          <dl className="ann-champs rb-colonne" data-colonne="surfaces" aria-label="Surfaces et bâti">
            {lr.surfaces.map((x) => (
              <span key={x.cle} style={{ display: 'contents' }}><dt>{x.mot}</dt><dd data-rb={x.cle} {...vert(x.cle)}>{x.m2 === null ? rien('non renseignée') : m2(x.m2)}{ditVert(x.cle)}</dd></span>
            ))}
            {!parking && c !== undefined && (
              <>
                <dt>Annexes</dt>
                <dd data-rb="annexes" className="rb-liste">{annexes.length === 0 ? rien('aucune') : annexes.map((a) => {
                  const det = [a.detail.split(' · ').slice(1).join(' · ') || null, a.etage ? libelleEtage(a.etage) : null, a.adresse ? `adresse : ${a.adresse}` : null]
                    .filter((x): x is string => x !== null && x !== '');
                  return (
                    <span key={a.id} data-rb-annexe={a.id}>
                      <strong>{a.titre}</strong>{a.detachee ? ' (détachée)' : ''}{det.length > 0 ? ` — ${det.join(' · ')}` : ''}
                      {a.annotation ? <span className="rb-note"> · {a.annotation}</span> : null}
                    </span>
                  );
                })}</dd>
              </>
            )}
            {lr.avecComplements && c !== undefined && (
              <>
                <dt>Époque de construction</dt><dd data-rb="epoque" {...vert('epoque')}>{c.epoqueConstruction ?? rien()}{ditVert('epoque')}</dd>
                <dt>Chauffage</dt><dd data-rb="chauffage" {...vert('chauffage')}>{c.chauffage ?? rien()}{ditVert('chauffage')}</dd>
              </>
            )}
          </dl>
        </div>
        </>
        {r !== null && (
          <button type="button" className="rb-bascule" aria-expanded={deplie} aria-controls={idDetail} data-bascule-detail
            onClick={() => setDeplie((v) => !v)}>{deplie ? 'Masquer le détail ⌃' : 'Voir le détail du bien ⌄'}</button>
        )}
      </section>

      {r !== null && (
        <div className="rb-detail" id={idDetail} data-detail-bien aria-hidden={!deplie} inert={!deplie}>
          <div className="rb-detail-dedans">
            <Groupe titre="Situation et accès" cle="situation" vide={situationVide}>
              {/* 🔴 (Arno, 17/11/2026 : « « Bâtiment / cage » et « Escalier » traitent la même information ») une seule ligne : le bâtiment / cage du
                  bien, avec repli sur l'ancien escalier */}
              <dt>{LIBELLE_BATIMENT_CAGE}</dt><dd data-rb="batiment" {...vert('batiment')}>{(s === undefined ? null : batimentOuCage(s)) ?? rien()}{ditVert('batiment')}</dd>
              {!parking && <><dt>N° de porte</dt><dd data-rb="porte" {...vert('porte')}>{s?.porte ?? rien()}{ditVert('porte')}</dd></>}
              <dt>Précision</dt><dd data-rb="precision" {...vert('precision')}>{s?.precisionAcces ?? rien('non renseignée')}{ditVert('precision')}</dd>
              <dt>Ascenseur</dt><dd data-rb="ascenseur" {...vert('ascenseur')}>{ouiNon(s?.ascenseur)}{ditVert('ascenseur')}</dd>
              <dt>Digicode</dt>
              {/* Le code en clair : outil interne (Arno, 20/10/2026). */}
              <dd data-rb="digicode" {...vert('digicode')}>{s?.digicode === true ? <>oui — code {s.digicodeCode ? <strong>{majusculesDigicode(s.digicodeCode)}</strong> : rien()}</> : ouiNon(s?.digicode)}
                {/* Arno (21/10/2026, 396) : le digicode est celui de l'IMMEUBLE — la mention le dit. */}
                {s?.digicodeMention ? <span className="rb-note" data-rb="digicode-immeuble"> · {s.digicodeMention}{s.digicodeSource === 'bien' ? ' — ancien code de ce bien, l’immeuble n’en a pas encore' : ''}</span> : null}{ditVert('digicode')}</dd>
            </Groupe>
            <Groupe titre="Copropriété" cle="copropriete" vide={coproVide}>
              <dt>N° de lot</dt><dd data-rb="lot-copro" {...vert('lot-copro')}>{co?.numLotCopro ?? rien()}{ditVert('lot-copro')}</dd>
              {/* Arno (21/10/2026, 401) — l'ID fiscal du bien, à côté du N° de lot (jamais pour une annexe : la ligne n'est alors pas fournie). */}
              {c?.idFiscal !== undefined && <><dt>ID fiscal</dt><dd data-rb="id-fiscal" {...vert('id-fiscal')}>{c.idFiscal ?? rien()}{ditVert('id-fiscal')}</dd></>}
              <dt>Syndic</dt>
              {/* 🔴🔴 (Arno, 14/12/2026) le syndic du bien, à défaut celui de sa copropriété : le même que le bouton « Syndic » et que « Modifier » */}
              <dd data-rb="syndic" data-rb-syndic-source={co?.syndic == null ? undefined : co.syndic.deLaCopropriete === true ? 'copropriete' : 'bien'} {...vert('syndic')}>
                {co?.syndic == null ? rien() : <a className="rb-lien" href={`/admin/location/syndic/${co.syndic.id}`}
                  title={co.syndic.deLaCopropriete === true ? 'Le syndic de la copropriété de l’immeuble' : undefined}>{co.syndic.nom}</a>}{ditVert('syndic')}</dd>
              {/* Arno (21/10/2026, 400) — « Paiement des charges » : qui règle les charges de copropriété au syndic (sous le syndic). */}
              {co?.chargesCopro !== undefined && <><dt>Charges de copropriété</dt>
                <dd data-rb="charges-copro">{co.chargesCopro === null ? rien() : PAYEES_PAR[co.chargesCopro]}</dd></>}
              {(lr.avecComplements || co?.agApplicable === true) && <><dt>Dernière AG</dt><dd data-rb="derniere-ag" {...vert('derniere-ag')}>{co?.derniereAg ? formaterDateIso(co.derniereAg) : rien('non renseignée')}{ditVert('derniere-ag')}</dd></>}
            </Groupe>
            {/* Arno (21/10/2026, 397) — le mandat (gestion ou transaction locative, selon « Bien en gestion ? ») : seulement s'il est connu.
                🔴🔴 Arno (13/12/2026) — et, pour un bien EN GESTION, la ligne « Taux de gestion » dessous : le groupe paraît alors même sans n° de
                mandat connu (« non renseigné »). Un bien non géré : rien ne change. */}
            {r.mandat || r.tauxGestion?.gere === true ? (
              <Groupe titre="Mandat" cle="mandat" vide={false}>
                {r.mandat ? (<>
                  <dt>{r.mandat.sorte === 'gestion' ? 'Mandat de gestion' : 'Mandat de transaction locative'}</dt>
                  <dd data-rb="mandat" className="rb-liste">{r.mandat.lignes.map((l, i) => <span key={`${i}-${l}`}>{l.replace(/^Mandat de (gestion|transaction locative) ?/, '').replace(/^, /, '') || l}</span>)}</dd>
                </>) : (<><dt>Mandat de gestion</dt><dd data-rb="mandat">{rien()}</dd></>)}
                {r.tauxGestion?.gere === true && (
                  <LigneTauxGestionFiche l={r.tauxGestion}
                    modifier={modifiable && r.tauxGestion.modifiable ? `${avecRetour(adresseModifier(f.id, depuisLaLocation), retourDeLaPage())}#${ANCRE_TAUX_GESTION}` : null} />
                )}
              </Groupe>
            ) : null}
            {!parking && (
              <Groupe titre="DPE et entretiens" cle="dpe" vide={dpeVide}>
                <dt>DPE</dt>
                <dd data-rb="dpe" {...vert('dpe')}>{d !== undefined && (d.nonSoumis || d.classe === DPE_NON_SOUMIS) ? LIBELLE_DPE_NON_SOUMIS : d?.classe
                  ? <>classe <strong>{d.classe}</strong>{d.date ? ` — du ${formaterDateIso(d.date)}` : <> — {rien('date non renseignée')}</>}</> : rien()}{ditVert('dpe')}</dd>
                <dt>Entretiens à prévoir</dt>
                <dd data-rb="entretiens">{entretiens ?? rien()}</dd>
              </Groupe>
            )}
            <Groupe titre="Commentaire" cle="commentaire" vide={!r.commentaire}>
              <dt>Commentaire libre</dt>
              {/* En entier, avec ses retours à la ligne. */}
              <dd data-rb="commentaire" className="rb-commentaire">{r.commentaire}</dd>
            </Groupe>
          </div>
        </div>
      )}
      {/* 🔴🔴 (Arno, 15/12/2026, 22h41) la DERNIÈRE LIGNE du bloc : « ✉ Compléments envoyés par le propriétaire », repliée par défaut — le récapitulatif
          qui était l'encart du haut de la fiche ; seulement s'il existe au moins une réponse du propriétaire (sinon, rien) */}
      <LigneComplementsProprietaire />
    </div>
  );
}

export const CSS_RESUME_BIEN = `
.rb{display:flex;flex-direction:column;gap:8px;cursor:pointer}
.rb-groupe{min-width:0}
.rb-titre{margin:0 0 6px;font-size:.82rem;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:var(--color-svv-ink)}
.rb-bascule{display:inline-flex;align-items:center;min-height:44px;margin-top:4px;padding:0 4px;border:0;background:none;font:inherit;font-weight:700;
  color:var(--color-svv-ink);text-decoration:underline;cursor:pointer}
.rb-bascule:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
/* Le dépli en douceur : la hauteur passe de rien à son contenu (grille 0fr → 1fr), sans la mesurer. */
.rb-detail{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .28s ease,opacity .28s ease}
.rb--deplie .rb-detail{grid-template-rows:1fr;opacity:1}
.rb-detail-dedans{overflow:hidden;min-height:0;display:grid;grid-template-columns:minmax(0,1fr);gap:12px 24px}
.rb--deplie .rb-detail-dedans{padding-top:10px;border-top:1px solid var(--color-svv-line)}
/* Deux colonnes de même largeur, alignées en haut, à partir de 768 px — le résumé ET le détail, sur la même grille (même
   écart), pour que leurs colonnes tombent l'une sous l'autre. Au téléphone : une colonne, la gauche puis la droite. */
.rb-colonnes{display:grid;grid-template-columns:minmax(0,1fr);gap:0 24px;align-items:start}
@media (min-width:768px){
  .rb-colonnes,.rb-detail-dedans{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}
  /* Dans chaque colonne, les intitulés ont tous la largeur du plus long, sur UNE ligne ; les valeurs commencent au même endroit. */
  .rb .ann-champs{grid-template-columns:max-content minmax(0,1fr)}
  .rb .ann-champs dt{white-space:nowrap}
}
@media (prefers-reduced-motion: reduce){ .rb-detail{transition:none} }
.rb-vide{margin:0}
.rb-note{color:var(--color-svv-muted);font-size:.85rem}
.rb-liste{display:flex;flex-direction:column;gap:4px;min-width:0;overflow-wrap:anywhere}
.rb-commentaire{white-space:pre-wrap;overflow-wrap:anywhere}
.rb-lien{display:inline-flex;align-items:center;min-height:44px;font-weight:600;color:var(--color-svv-ink);text-decoration:underline;cursor:pointer}
.rb-taux{display:flex;flex-wrap:wrap;align-items:center;column-gap:12px}
.rb-taux-texte{flex:1 1 14rem;min-width:0;overflow-wrap:anywhere}
.rb-insecable{white-space:nowrap}
/* (Arno, 15/12/2026, 22h41) une valeur venue du formulaire du proprietaire, encore egale a la valeur validee : en VERT de la charte, et un souligne pointille
   (la couleur n'est jamais seule) ; le lien du syndic prend le meme vert */
.rb .ann-champs dd.rb-proprietaire{color:var(--color-svv-green-ink);font-weight:600;text-decoration:underline dotted;text-decoration-thickness:1px;text-underline-offset:3px}
.rb-proprietaire .rb-lien{color:inherit}
/* le cartouche vert « Complement proprietaire », juste a gauche de « Modifier » ; sa bulle sous lui, calee a droite (jamais hors de l'ecran) */
.rb-tete-actions{display:inline-flex;flex-wrap:nowrap;align-items:center;gap:8px;margin-left:auto;cursor:auto}
.rb-cartouche{position:relative;display:inline-flex}
.rb-cartouche-btn{appearance:none;display:inline-flex;align-items:center;min-height:44px;margin:0;padding:0;border:0;background:none;font:inherit;cursor:pointer}
.rb-cartouche-pastille{display:inline-block;padding:3px 10px;border-radius:999px;border:1px solid var(--color-svv-green-ink);background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);font-size:.8rem;font-weight:800;line-height:1.3;white-space:nowrap}
.rb-cartouche-btn:hover .rb-cartouche-pastille,.rb-cartouche-btn[aria-expanded="true"] .rb-cartouche-pastille{box-shadow:0 0 0 1px var(--color-svv-green-ink)}
.rb-cartouche-btn:focus-visible{outline:none}
.rb-cartouche-btn:focus-visible .rb-cartouche-pastille{outline:2px solid var(--color-svv-green-ink);outline-offset:2px}
.rb-cartouche-bulle{position:absolute;top:calc(100% + 2px);right:0;z-index:20;width:max-content;max-width:min(280px,calc(100vw - 40px));padding:.55rem .65rem;
  background:var(--color-svv-tip-bg);color:var(--color-svv-blanc);border-radius:.5rem;box-shadow:0 6px 20px color-mix(in srgb, var(--color-svv-ink) 30%, transparent);
  font-size:.8rem;line-height:1.4;font-weight:400;text-align:left;white-space:normal;overflow-wrap:anywhere;cursor:auto}
`;
