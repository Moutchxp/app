'use client';

import { PastilleBloc } from '../_composants/PastilleBloc';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChampAdresseTexte, type NatureSaisie } from '../../../../components/adresse/ChampAdresseTexte';
import { libellePersonne, type Civilite, type PersonneVente, type RepresentantVente } from '../../../../lib/transaction/modele';
import { formeNom, formePrenom } from '../../../../lib/transaction/personnes';
import { telephoneLisible } from '../../../../lib/gestion/telephoneAffichage';

/**
 * ══ 🔴 LOT BJ (Arno, 30/10/2026) — LES VENDEURS ET ACQUÉREURS : PARTICULIER OU SOCIÉTÉ ═══════════════════════════════════════════════════════
 * Le formulaire (« Nouveau compromis », « Modifier », « + Ajouter un vendeur / acquéreur ») : pour chacun, « Particulier » | « Société » ;
 * un particulier : civilité (facultative), nom (obligatoire), prénom, téléphone, e-mail, adresse (auto-complétion) ; une société : son nom
 * (obligatoire) et ses représentants (autant qu'on veut, zéro accepté), chacun comme un particulier. Le lien avec l'annuaire reste (« fiche de
 * l'annuaire n° … »). Passer de l'un à l'autre ne perd rien en silence : s'il y a des champs à perdre, une confirmation le dit.
 * Sur la carte (retrait autorisé par Arno : plus de coordonnées en clair), un BOUTON par personne (« Mme Mira BERCIER », « CRITERIMMO »)
 * ouvre sa fenêtre de détail. Sans la migration 443 : l'ancien formulaire (un nom, des coordonnées) et l'ancien libellé.
 */

export interface PersonneRef { id: number; nom: string; telephone: string | null; email: string | null; adresse: string | null;
  /** 🔴 LOT BJ (443) — absents : une fiche d'avant (un particulier). */
  type?: 'particulier' | 'societe'; civilite?: Civilite | null; prenom?: string | null }
export interface RepresentantEcran { id: number | null; civilite: Civilite | ''; nom: string; prenom: string; telephone: string; email: string; adresse: string;
  /** 🔴 (lot 7d) la nature de la saisie de l'adresse, seulement quand on y a touché */
  adresseNature?: NatureSaisie }
export interface PersonneEcran { id: number | null; role: 'vendeur' | 'acquereur'; type: 'particulier' | 'societe'; civilite: Civilite | ''; nom: string; prenom: string;
  telephone: string; email: string; adresse: string; representants: RepresentantEcran[];
  /** 🔴 (lot 7d) la nature de la saisie de l'adresse, seulement quand on y a touché */
  adresseNature?: NatureSaisie }

export const representantVide = (): RepresentantEcran => ({ id: null, civilite: '', nom: '', prenom: '', telephone: '', email: '', adresse: '' });
export const personneVide = (role: PersonneEcran['role']): PersonneEcran => ({ id: null, role, type: 'particulier', civilite: '', nom: '', prenom: '', telephone: '', email: '', adresse: '', representants: [] });
const representantEcranDe = (r: RepresentantVente): RepresentantEcran => ({ id: r.id, civilite: r.civilite ?? '', nom: r.nom, prenom: r.prenom ?? '', telephone: r.telephone ?? '',
  email: r.email ?? '', adresse: r.adresse ?? '' });
/** Une personne enregistrée → la ligne du formulaire (une fiche d'avant : un particulier, son texte dans « Nom », un prénom vide). PUR. */
export const personneEcranDe = (p: PersonneVente): PersonneEcran => ({ id: p.id, role: p.role, type: p.type ?? 'particulier', civilite: p.civilite ?? '', nom: p.nom,
  prenom: p.prenom ?? '', telephone: p.telephone ?? '', email: p.email ?? '', adresse: p.adresse ?? '', representants: (p.representants ?? []).map(representantEcranDe) });
/** Le libellé d'une fiche de l'annuaire, dans la liste (libellé + téléphone + e-mail). PUR. */
export const decrire = (p: PersonneRef): string => [libellePersonne({ nom: p.nom, type: p.type, civilite: p.civilite ?? null, prenom: p.prenom ?? null }), p.telephone ? telephoneLisible(p.telephone) : p.telephone, p.email]
  .filter((x) => x !== null && x !== '').join(' — ');

/**
 * Ce qu'un passage Particulier ↔ Société ferait perdre (les champs remplis) ; vide : rien, le passage se fait sans question. PUR.
 * Particulier → Société : la civilité, le prénom, le téléphone, l'e-mail et l'adresse (le nom devient celui de la société).
 * Société → Particulier : ses représentants.
 */
export function pertesBascule(p: PersonneEcran, vers: PersonneEcran['type']): string[] {
  if (p.type === vers) return [];
  if (vers === 'societe') {
    return ([['civilite', 'la civilité'], ['prenom', 'le prénom'], ['telephone', 'le téléphone'], ['email', 'l’e-mail'], ['adresse', 'l’adresse']] as const)
      .filter(([k]) => p[k].trim() !== '').map(([, mot]) => mot);
  }
  const n = p.representants.filter((r) => [r.nom, r.prenom, r.telephone, r.email, r.adresse].some((x) => x.trim() !== '') || r.id !== null).length;
  return n === 0 ? [] : [n === 1 ? 'son représentant' : `ses ${n} représentants`];
}
/** La personne après le passage (les champs perdus vidés, le nom gardé). PUR. */
export function basculer(p: PersonneEcran, vers: PersonneEcran['type']): PersonneEcran {
  return vers === 'societe' ? { ...p, type: 'societe', civilite: '', prenom: '', telephone: '', email: '', adresse: '' } : { ...p, type: 'particulier', representants: [] };
}
const joindre = (xs: readonly string[]): string => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} et ${xs[xs.length - 1]}`);

/** Les champs d'un particulier (ou d'un représentant) : civilité, nom (avec l'annuaire), prénom, téléphone, e-mail, adresse. */
function ChampsParticulier({ cle, v, onChange, onNom, avecType, autoFocus }: {
  cle: string; v: { id: number | null; civilite: Civilite | ''; nom: string; prenom: string; telephone: string; email: string; adresse: string; adresseNature?: NatureSaisie };
  onChange: (x: Partial<RepresentantEcran>) => void; onNom: (texte: string) => void; avecType: boolean; autoFocus?: boolean;
}) {
  return <>
    {avecType && <label>Civilité
      <select value={v.civilite} onChange={(e) => onChange({ civilite: e.target.value as Civilite | '' })} data-civilite={cle}>
        <option value="">non renseignée</option><option value="M.">M.</option><option value="Mme">Mme</option>
      </select></label>}
    {/* 🔴 LOT BL — la mise en forme commune à la sortie du champ (nom en majuscules, prénom « Jean-Baptiste ») ; le serveur l'applique aussi. */}
    <label>Nom<input list="trx-personnes" value={v.nom} onChange={(e) => onNom(e.target.value)} onBlur={() => { if (v.nom !== formeNom(v.nom)) onChange({ nom: formeNom(v.nom) }); }}
      data-personne-nom={cle} autoFocus={autoFocus} />
      {v.id !== null && <span className="loc-muet trx-fiche-annuaire">fiche de l’annuaire n° {v.id}</span>}</label>
    {avecType && <label>Prénom<input value={v.prenom} onChange={(e) => onChange({ prenom: e.target.value })} onBlur={() => { if (v.prenom !== formePrenom(v.prenom)) onChange({ prenom: formePrenom(v.prenom) }); }}
      data-personne-prenom={cle} /></label>}
    <label>Téléphone<input type="tel" inputMode="tel" value={v.telephone} onChange={(e) => onChange({ telephone: e.target.value })} data-personne-telephone={cle} /></label>
    <label>E-mail<input type="email" inputMode="email" autoCapitalize="none" value={v.email} onChange={(e) => onChange({ email: e.target.value })} data-personne-email={cle} /></label>
    {/* 🔴🔴 (Arno, 20/11/2026, lot 7d) le composant unique, dans les deux formulaires ; la saisie libre derrière « Adresse absente de la liste ? » ;
        la chaîne enregistrée reste celle d'avant tant qu'on n'y touche pas */}
    <label data-personne-adresse={cle}>Adresse
      <ChampAdresseTexte id={`trx-adresse-${cle}`} valeur={v.adresse} className={avecType ? 'cp-saisie' : ''} exemple={avecType ? 'ex. 12 rue de la République, 92800 Puteaux' : undefined}
        onChange={(x, nature) => onChange({ adresse: x, adresseNature: nature })} /></label>
  </>;
}

/**
 * 🔴 LOT BJ — LE BLOC « Vendeur(s) » / « Acquéreur(s) » du formulaire. `avecType` faux (sans la 443) : l'ancien bloc (nom et coordonnées).
 */
export function BlocPersonnes({ role, mot, personnes, onChange, annuaire, avecType, focus, cartes = false, bloc, numero }: {
  role: PersonneEcran['role']; mot: string; personnes: readonly PersonneEcran[]; onChange: (x: PersonneEcran[]) => void; annuaire: readonly PersonneRef[];
  avecType: boolean;
  /** L'indice de la ligne qui prend le focus (une ligne ajoutée depuis la carte, ou la personne visée par « Modifier ») ; null : aucune. */
  focus: number | null;
  /** 🔴 D30 — chaque personne dans sa carte numérotée (« Vendeur 1 »), Particulier / Société et « Enlever » dans son en-tête ; le bloc titré
   *  (`bloc` : son repère). Absent : la présentation d'avant. */
  cartes?: boolean; bloc?: string;
  /** 🔴 (Arno, 29/11/2026, 12h57, point 2) son numéro de bloc dans la fenêtre (pastille partagée) */ numero?: number;
}) {
  const mien = (i: number): number => personnes.slice(0, i + 1).filter((x) => x.role === role).length;
  const enlever = (i: number) => <button type="button" className="trx-bouton-lien" onClick={() => onChange(personnes.filter((_, j) => j !== i))}
    {...(cartes ? { 'data-enlever-personne': String(i) } : {})}>Enlever</button>;
  return (
    <fieldset className={cartes ? 'trx-plein trx-parts trx-form-bloc' : 'trx-plein trx-parts'} data-personnes={role} {...(bloc === undefined ? {} : { 'data-bloc-dossier': bloc })}>
      <legend className={cartes ? 'trx-form-bloc-titre' : 'loc-muet'}><PastilleBloc n={numero} />{mot}</legend>
      {personnes.map((p, i) => p.role !== role ? null : cartes
        ? <FichePersonne key={i} cle={i} p={p} annuaire={annuaire} avecType={avecType} autoFocus={focus === i} onChange={(x) => onChange(personnes.map((y, j) => (j === i ? x : y)))}
          titre={`${role === 'vendeur' ? 'Vendeur' : 'Acquéreur'} ${mien(i)}`} actionsTete={enlever(i)} />
        : (
        <FichePersonne key={i} cle={i} p={p} annuaire={annuaire} avecType={avecType} autoFocus={focus === i}
          onChange={(x) => onChange(personnes.map((y, j) => (j === i ? x : y)))}>
          {enlever(i)}
        </FichePersonne>
      ))}
      <p className={cartes ? 'trx-ajouter-personne' : undefined}><button type="button" className="trx-bouton-lien" onClick={() => onChange([...personnes, personneVide(role)])} data-ajouter-personne={role}>+ {role === 'vendeur' ? 'Un vendeur' : 'Un acquéreur'}</button></p>
    </fieldset>
  );
}

/** Choisir une fiche de l'annuaire (par son libellé dans la liste) : reprise, son id gardé (aucun doublon) ; sinon, le nom tapé. PUR. */
function choisirDans(annuaire: readonly PersonneRef[], avecType: boolean, texte: string, type: PersonneEcran['type']): Partial<PersonneEcran> {
  const f = annuaire.find((x) => decrire(x) === texte);
  if (f === undefined) return { nom: texte, id: null };
  return { id: f.id, nom: f.nom, telephone: f.telephone ?? '', email: f.email ?? '', adresse: f.adresse ?? '', civilite: f.civilite ?? '', prenom: f.prenom ?? '',
    ...(avecType ? { type: f.type ?? type } : {}) };
}

/**
 * 🔴 LOT BM — UNE FICHE (un vendeur ou un acquéreur) : Particulier | Société, ses champs (ou le nom de la société et ses représentants), le
 * lien avec l'annuaire, la mise en forme du lot BL. La même dans le formulaire complet (`BlocPersonnes`) et dans la fenêtre « Vendeurs — … » /
 * « Acquéreurs — … » (`FenetrePersonnes`) ; `children` : les boutons de la fiche (« Enlever », « Valider »…), à sa fin.
 */
export function FichePersonne({ cle: i, p, onChange, annuaire, avecType, autoFocus, children, titre, actionsTete }: {
  /** Le repère de la fiche dans les attributs `data-*` (son rang dans la liste). */
  cle: number; p: PersonneEcran; onChange: (x: PersonneEcran) => void; annuaire: readonly PersonneRef[]; avecType: boolean; autoFocus?: boolean; children?: ReactNode;
  /** 🔴 D30 — la carte numérotée du formulaire de la vente : son titre (« Vendeur 1 ») et, dans l'en-tête, Particulier / Société et ses boutons
   *  (« Enlever » en haut à droite). Absent (la fenêtre « Vendeurs — … ») : la présentation d'avant, inchangée. */
  titre?: string; actionsTete?: ReactNode;
}) {
  const [bascule, setBascule] = useState<{ vers: PersonneEcran['type']; pertes: string[] } | null>(null);
  const changer = (x: Partial<PersonneEcran>): void => onChange({ ...p, ...x });
  const changerRep = (k: number, x: Partial<RepresentantEcran>): void => changer({ representants: p.representants.map((r, j) => (j === k ? { ...r, ...x } : r)) });
  const choisir = (texte: string, type: PersonneEcran['type']): Partial<PersonneEcran> => choisirDans(annuaire, avecType, texte, type);
  const demanderBascule = (vers: PersonneEcran['type']): void => {
    const pertes = pertesBascule(p, vers);
    if (pertes.length === 0) changer(basculer(p, vers));
    else setBascule({ vers, pertes });
  };
  return (
    <div className={titre === undefined ? 'trx-part trx-fiche' : 'trx-part trx-fiche trx-carte-personne'} data-personne={i} data-type-personne={p.type}>
      {titre !== undefined && (
        <div className="trx-fiche-tete trx-plein" data-fiche-tete={i}>
          <strong className="trx-fiche-titre">{titre}</strong>
          {avecType && <div className="trx-unites" role="group" aria-label="Particulier ou société">
            {(['particulier', 'societe'] as const).map((t) => (
              <button key={t} type="button" className="trx-unite" aria-pressed={p.type === t} onClick={() => demanderBascule(t)} data-choix-type={`${i}-${t}`}>
                {t === 'particulier' ? 'Particulier' : 'Société'}</button>
            ))}
          </div>}
          <span className="trx-fiche-tete-actions">{actionsTete}</span>
        </div>
      )}
      {titre === undefined && avecType && (
        <div className="trx-unites trx-plein" role="group" aria-label="Particulier ou société">
          {(['particulier', 'societe'] as const).map((t) => (
            <button key={t} type="button" className="trx-unite" aria-pressed={p.type === t} onClick={() => demanderBascule(t)} data-choix-type={`${i}-${t}`}>
              {t === 'particulier' ? 'Particulier' : 'Société'}</button>
          ))}
        </div>
      )}
      {bascule !== null && (
        <p className="loc-alerte loc-alerte--orange trx-plein" role="alertdialog" data-confirmer-bascule={i}>
          Passer en {bascule.vers === 'societe' ? 'Société' : 'Particulier'} : {joindre(bascule.pertes)} {bascule.pertes.length > 1 || bascule.pertes[0]?.startsWith('ses') ? 'ne seront pas gardés' : 'ne sera pas gardé'}. Continuer ?
          {' '}<button type="button" className="trx-bouton-lien" onClick={() => { changer(basculer(p, bascule.vers)); setBascule(null); }} data-oui-bascule>Oui, passer en {bascule.vers === 'societe' ? 'Société' : 'Particulier'}</button>
          {' '}<button type="button" className="trx-bouton-lien" onClick={() => setBascule(null)} data-non-bascule>Annuler</button>
        </p>
      )}
      {p.type === 'societe' && avecType ? <>
        <label>Nom de la société<input list="trx-personnes" value={p.nom} onChange={(e) => changer(choisir(e.target.value, 'societe'))}
          onBlur={() => { if (p.nom !== formeNom(p.nom)) changer({ nom: formeNom(p.nom) }); }} data-personne-nom={i} autoFocus={autoFocus} />
          {p.id !== null && <span className="loc-muet trx-fiche-annuaire">fiche de l’annuaire n° {p.id}</span>}</label>
        <div className="trx-plein trx-representants" data-representants={i}>
          <span className="loc-muet">{p.representants.length === 0 ? 'Aucun représentant' : `${p.representants.length} représentant${p.representants.length > 1 ? 's' : ''}`}</span>
          {p.representants.map((r, k) => (
            <div className="trx-part trx-fiche trx-representant" key={k} data-representant={`${i}-${k}`}>
              <ChampsParticulier cle={`${i}-${k}`} v={r} avecType onChange={(x) => changerRep(k, x)}
                onNom={(t) => { const c = choisir(t, 'particulier'); changerRep(k, { id: c.id ?? null, nom: c.nom ?? t, ...(c.id != null ? { telephone: c.telephone, email: c.email, adresse: c.adresse, civilite: c.civilite, prenom: c.prenom } : {}) }); }} />
              <button type="button" className="trx-bouton-lien" onClick={() => changer({ representants: p.representants.filter((_, j) => j !== k) })} data-enlever-representant={`${i}-${k}`}>Enlever</button>
            </div>
          ))}
          <button type="button" className="trx-bouton-lien" onClick={() => changer({ representants: [...p.representants, representantVide()] })} data-ajouter-representant={i}>+ Un représentant</button>
        </div>
      </> : <ChampsParticulier cle={String(i)} v={p} avecType={avecType} autoFocus={autoFocus} onChange={(x) => changer(x)} onNom={(t) => changer(choisir(t, 'particulier'))} />}
      {children}
    </div>
  );
}

const lienTel = (t: string) => <a href={`tel:${t.replace(/\s/g, '')}`}>{telephoneLisible(t)}</a>;
const lienMail = (e: string) => <a href={`mailto:${e}`}>{e}</a>;
/** Les coordonnées d'une personne (ou d'un représentant), une par ligne ; « à renseigner » pour celles qui manquent. */
function Coordonnees({ p }: { p: { telephone: string | null; email: string | null; adresse: string | null } }) {
  return <dl className="trx-couples">
    <div className="trx-couple"><dt>Téléphone</dt><dd>{p.telephone ? lienTel(p.telephone) : <span className="trx-a-renseigner">à renseigner</span>}</dd></div>
    <div className="trx-couple"><dt>E-mail</dt><dd>{p.email ? lienMail(p.email) : <span className="trx-a-renseigner">à renseigner</span>}</dd></div>
    <div className="trx-couple"><dt>Adresse</dt><dd>{p.adresse ?? <span className="trx-a-renseigner">à renseigner</span>}</dd></div>
  </dl>;
}

/**
 * 🔴 LOT BJ — UNE PERSONNE SUR LA CARTE : un bouton (le style de « + Ajouter un vendeur ») à son libellé ; un clic ouvre sa fenêtre de détail
 * (toutes ses coordonnées, son type, les représentants d'une société) avec « Modifier » ; croix, Échap ou clic dehors la ferment. Sans
 * `onModifier` (observateur, ligne miroir) : en lecture seule.
 */
export function BoutonPersonne({ p, onModifier }: { p: PersonneVente; onModifier?: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    if (!ouvert) return;
    const touche = (e: KeyboardEvent): void => { if (e.key === 'Escape') setOuvert(false); };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [ouvert]);
  const libelle = libellePersonne(p) || 'Sans nom';
  const societe = p.type === 'societe';
  const reps = p.representants ?? [];
  return <>
    <button type="button" className="svv-btn svv-btn-outline gst-btn trx-btn-personne" onClick={() => setOuvert(true)} aria-haspopup="dialog" data-bouton-personne={p.id}>{libelle}</button>
    {ouvert && typeof document !== 'undefined' && createPortal(
      <div className="trx-ap-voile" onClick={(e) => { if (e.target === e.currentTarget) setOuvert(false); }}>
        <div className="trx-ap-fenetre" role="dialog" aria-modal="true" aria-label={libelle} data-fenetre-personne={p.id}>
          <div className="trx-fp-tete"><p className="trx-ap-titre">{libelle}</p>
            <button type="button" className="tdb-x" aria-label="Fermer" onClick={() => setOuvert(false)} data-fermer-personne>×</button></div>
          <p className="loc-muet" data-type-detail>{societe ? 'Société' : 'Particulier'} · {p.role === 'vendeur' ? 'vendeur' : 'acquéreur'}</p>
          {(!societe || p.telephone !== null || p.email !== null || p.adresse !== null) && <Coordonnees p={p} />}
          {societe && <>
            <p className="trx-fp-sous-titre" data-nb-representants>{reps.length === 0 ? 'Aucun représentant' : `${reps.length} représentant${reps.length > 1 ? 's' : ''}`}</p>
            {reps.map((r) => (
              <div className="trx-fp-representant" key={r.id} data-representant-detail={r.id}>
                <strong>{libellePersonne({ ...r, type: 'particulier' })}</strong>
                <Coordonnees p={r} />
              </div>
            ))}
          </>}
          {onModifier !== undefined && <div className="trx-actions">
            <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => { setOuvert(false); onModifier(); }} data-modifier-personne={p.id}>Modifier</button>
          </div>}
        </div>
      </div>, document.querySelector('.svv-adm-root') ?? document.body)}
  </>;
}
