'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import {
  ajouterCategorie, bornesDeLaCoupure, chargerVersion, compteursCategories, coteDeLaCategorie, coupureDepuisValeur, deplacerCoupure, erreursConfig,
  legendeDeLaCategorie, memeConfig, nouvelIdentifiant, ordreDesBandes, PALETTE, periodeEnClair, phraseDeplacement, phraseLimite, refusAjout, refusSuppression,
  refusValeurLimite, resumeChangements, supprimerCategorie, valeurDeLaLimite, vocabulaire,
  type Categorie, type CleSuiviCategories, type ConfigCategories, type ErreurConfig, type Position, type Vocabulaire,
} from '../../../../lib/suivis/categoriesSuivi';

/**
 * ══ 🔴🔴 PARAMÈTRES LOCATION › SUIVIS › « CATÉGORIES ET PÉRIODES » — L'ÉDITEUR GRAPHIQUE (Arno, 03/12/2026) ══════════════════════════════════════════════
 * « une FRISE horizontale […] BROUILLON VISIBLE AVANT VALIDATION […] Historique […] » ; puis (correction du 03/12/2026) « le rendre compréhensible sans
 * explication » : chaque période EN TOUTES LETTRES (« De 0 à 29 jours avant la date », « Dépassée de 30 jours ou plus »), le repère central « Date
 * anniversaire » (taxe foncière : « Échéance »), une LIMITE par mur avec la phrase de résultat en direct, « Ajouter une catégorie dans cette période », les
 * aides « i », et UN SEUL bouton de validation : « Enregistrer », au pied de la fenêtre des Paramètres (la carte lui dit où elle en est : `onEtat`).
 * Tout passe par `categoriesSuivi` (la seule source : le classement des écrans, les compteurs, les légendes, les verrous — la même validation qu'au serveur).
 */
const API_LECTURE = '/api/admin/location';
const API_SUIVIS = '/api/admin/location/suivis';

interface Lecture {
  config: ConfigCategories; version: number; valideLe: string | null; validePar: string | null; disponible: boolean;
  origine: ConfigCategories; versions: { version: number; motif: string; valideLe: string; validePar: string; config: ConfigCategories }[];
  positions: Position[]; aujourdhui: string; seuilAJour: number; echeanceMoisJour: string | null;
}
type Selection = { id: string } | null;
/** Ce que la carte dit au pied de la fenêtre (« Enregistrer » : actif dès un brouillon valide, grisé avec la liste des erreurs sinon). */
export interface EtatCategories { change: boolean; erreurs: string[]; ouvrirConfirmation: () => void }

/** Un jour par 4 pixels de glissement : la poignée se règle au jour près, sans dépendre de la largeur de l'écran. */
export const PIXELS_PAR_JOUR = 4;

/** 🔴 (03/12/2026) l'aide « i » : un bouton qui ouvre / ferme un court texte (clavier et toucher, jamais au seul survol). */
export function AideI({ id, titre, children }: { id: string; titre: string; children: ReactNode }) {
  const [ouvert, setOuvert] = useState(false);
  const bulle = useRef<HTMLSpanElement | null>(null);
  // la bulle reste DANS la carte (jamais coupée par le bord de la fenêtre) : décalée vers la gauche si elle déborde à droite
  useLayoutEffect(() => {
    const b = bulle.current; if (!ouvert || b === null) return;
    b.style.left = '0px';
    const cadre = b.closest('.cat-carte')?.getBoundingClientRect(); const r = b.getBoundingClientRect();
    if (cadre !== undefined && r.right > cadre.right - 8) b.style.left = `${Math.min(0, cadre.right - 8 - r.right)}px`;
  }, [ouvert]);
  return (
    <span className="cat-aide">
      <button type="button" className="cat-i" aria-expanded={ouvert} aria-controls={id} aria-label={`Aide : ${titre}`} onClick={() => setOuvert((o) => !o)} data-aide={id}>i</button>
      {ouvert && <span id={id} role="note" className="cat-bulle" data-bulle={id} ref={bulle}>{children}</span>}
    </span>
  );
}

function Frise({ titre, c, autre, positions, v, mode, selection, onSelection, onDeplacer, coupuresEnErreur }: {
  titre: string; c: ConfigCategories; autre: ConfigCategories; positions: readonly Position[]; v: Vocabulaire;
  mode: 'actuelle' | 'modifiee'; selection: Selection; onSelection?: (s: Selection) => void; onDeplacer?: (i: number, x: number) => void; coupuresEnErreur: ReadonlySet<number>;
}) {
  const comptes = compteursCategories(positions, c).par;
  const idsAutre = new Set(autre.temporelles.map((k) => k.id));
  const coupuresAutre = new Set(autre.coupures);
  return (
    <div className={`cat-frise cat-frise--${mode}`} data-frise={mode}>
      <p className="cat-frise-titre">{titre}</p>
      <div className="cat-defile">
        <div className="cat-axe">
          {c.temporelles.map((k, i) => {
            const nouvelle = mode === 'modifiee' && !idsAutre.has(k.id);
            const supprimee = mode === 'actuelle' && !idsAutre.has(k.id);
            const erreur = coupuresEnErreur.has(i) || coupuresEnErreur.has(i - 1);
            const x = i < c.coupures.length ? c.coupures[i] : null;
            const mur = x === 0;
            const deplacee = mode === 'modifiee' && x !== null && !mur && !coupuresAutre.has(x);
            const b = x === null ? null : bornesDeLaCoupure(c, i);
            const n = comptes[k.id] ?? 0;
            return [
              <button type="button" key={k.id} className={`cat-bloc cat-teinte--${k.couleur}${nouvelle ? ' cat-bloc--nouvelle' : ''}${supprimee ? ' cat-bloc--supprimee' : ''}${erreur ? ' cat-bloc--erreur' : ''}${selection?.id === k.id ? ' cat-bloc--choisi' : ''}`}
                onClick={onSelection === undefined ? undefined : () => onSelection({ id: k.id })} disabled={onSelection === undefined}
                aria-pressed={selection?.id === k.id} data-bloc={k.id} data-bloc-nombre={n} title={`${k.nom} — ${periodeEnClair(c, i, v)}`}>
                <span className="cat-bloc-nom">{k.nom}</span>
                <span className="cat-bloc-periode" data-bloc-periode>{periodeEnClair(c, i, v)}</span>
                <span className="cat-bloc-nombre">{n} ligne{n > 1 ? 's' : ''}</span>
                {nouvelle && <span className="cat-marque" data-marque="nouvelle">nouvelle</span>}
                {supprimee && <span className="cat-marque" data-marque="supprimee">supprimée</span>}
              </button>,
              x === null ? null : (
                <span key={`c${i}`} className={`cat-coupure${mur ? ' cat-mur' : ''}${deplacee ? ' cat-coupure--deplacee' : ''}${coupuresEnErreur.has(i) ? ' cat-coupure--erreur' : ''}`}
                  data-coupure={i} data-coupure-valeur={x}
                  role={mur || onDeplacer === undefined ? undefined : 'slider'} aria-valuenow={mur ? undefined : valeurDeLaLimite(c, i)}
                  aria-label={mur ? `${v.repere} — limite fixe` : `Limite entre « ${k.nom} » et « ${c.temporelles[i + 1].nom} » (glisser, ou flèches gauche / droite)`}
                  tabIndex={mur || onDeplacer === undefined ? -1 : 0}
                  onKeyDown={mur || onDeplacer === undefined || b === null ? undefined : (e) => {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); onDeplacer(i, Math.min(b.max, Math.max(b.min, x + (e.key === 'ArrowRight' ? 1 : -1)))); }
                  }}
                  onPointerDown={mur || onDeplacer === undefined || b === null ? undefined : (e) => {
                    // 🔴 (2b) la poignée s'arrête à 1 jour de sa voisine, jamais sur la date ni de l'autre côté (`bornesDeLaCoupure`)
                    const depart = e.clientX;
                    const bouger = (ev: PointerEvent) => onDeplacer(i, Math.min(b.max, Math.max(b.min, x + Math.round((ev.clientX - depart) / PIXELS_PAR_JOUR))));
                    const fin = () => { window.removeEventListener('pointermove', bouger); window.removeEventListener('pointerup', fin); };
                    window.addEventListener('pointermove', bouger); window.addEventListener('pointerup', fin);
                  }}>
                  {mur && <span className="cat-coupure-etiquette" data-mur>{v.repere}</span>}
                  {deplacee && <span className="cat-coupure-etiquette cat-deplacee" data-deplacee>modifiée</span>}
                </span>),
            ];
          })}
        </div>
      </div>
      <p className="cat-legende-axe"><span>← date passée</span><span>{v.repere} (limite fixe)</span><span>date encore loin →</span></p>
    </div>
  );
}

export function CarteCategoriesSuivi({ suivi, onEtat, onEnregistre }: {
  suivi: CleSuiviCategories;
  /** 🔴 (03/12/2026) le pied de la fenêtre : « Enregistrer » actif dès un brouillon valide (UN seul bouton de validation) */
  onEtat?: (e: EtatCategories | null) => void;
  /** après une validation réussie (le pied enregistre ensuite les autres réglages modifiés, s'il y en a) */
  onEnregistre?: () => void;
}) {
  const [lu, setLu] = useState<Lecture | null>(null);
  const [erreurLecture, setErreurLecture] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [brouillon, setBrouillon] = useState<ConfigCategories | null>(null);
  const [motif, setMotif] = useState('modification dans l’éditeur');
  const [selection, setSelection] = useState<Selection>(null);
  const [saisies, setSaisies] = useState<Record<number, string>>({});
  const [ajout, setAjout] = useState<{ nom: string; jours: string } | null>(null);
  const [supprimer, setSupprimer] = useState<'precedente' | 'suivante' | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  useEffect(() => {
    let vivant = true;
    fetch(`${API_LECTURE}?categoriesSuivi=${suivi}&v=${version}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: Lecture; motif?: string }>)
      .then((x) => {
        if (!vivant) return;
        if (x.etat === 'ok' && x.data !== undefined && x.data.config !== undefined && Array.isArray(x.data.positions)) {
          setLu(x.data); setBrouillon(structuredClone(x.data.config)); setSaisies({}); setMotif('modification dans l’éditeur');
        } else setErreurLecture(x.motif ?? 'Lecture impossible.');
      })
      .catch(() => { if (vivant) setErreurLecture('Lecture impossible : le serveur n’a pas répondu.'); });
    return () => { vivant = false; };
  }, [suivi, version]);
  // les erreurs EN DIRECT (2b) : la validation même du serveur, plus les saisies illisibles d'une limite
  const erreursSaisie: ErreurConfig[] = brouillon === null ? [] : Object.entries(saisies).map(([i, t]) => ({ champ: `coupure.${i}`, message: refusValeurLimite(brouillon, Number(i), t) }))
    .filter((e): e is ErreurConfig => e.message !== null);
  const erreurs = brouillon === null ? [] : [...erreursSaisie, ...erreursConfig(brouillon).filter((e) => !erreursSaisie.some((s) => s.champ === e.champ))];
  const change = lu !== null && brouillon !== null && JSON.stringify(brouillon) !== JSON.stringify(lu.config);
  const cleErreurs = erreurs.map((e) => e.message).join('|');
  // 🔴 (03/12/2026) le pied de la fenêtre suit le brouillon ; il ouvre la confirmation de la carte
  useEffect(() => {
    if (onEtat === undefined) return;
    onEtat(lu === null || !lu.disponible ? null : { change, erreurs: erreurs.map((e) => e.message), ouvrirConfirmation: () => setConfirmer(true) });
  }, [change, cleErreurs, lu]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onEtat?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (lu === null || brouillon === null) return <p className="plo-muet" role="status">{erreurLecture ?? 'Lecture des catégories…'}</p>;

  const v = vocabulaire(suivi, { seuilAJour: lu.seuilAJour, echeanceMoisJour: lu.echeanceMoisJour });
  const erreurDe = (champ: string): string | undefined => erreurs.find((e) => e.champ === champ)?.message;
  const coupuresEnErreur = new Set(erreurs.filter((e) => e.champ.startsWith('coupure.')).map((e) => Number(e.champ.slice(8))));
  const resume = resumeChangements(lu.positions, lu.config, brouillon);
  const maj = (c: ConfigCategories): void => { setBrouillon(c); setMessage(null); };
  const choisi = selection === null ? null : ordreDesBandes(brouillon).find((k) => k.id === selection.id) ?? null;
  const k = choisi === null ? -1 : brouillon.temporelles.findIndex((x) => x.id === choisi.id);
  const majCategorie = (x: Partial<Categorie>): void => {
    if (choisi === null) return;
    maj({ ...brouillon, temporelles: brouillon.temporelles.map((t) => (t.id === choisi.id ? { ...t, ...x } : t)), etats: brouillon.etats.map((t) => (t.id === choisi.id ? { ...t, ...x, id: t.id } : t)) });
  };
  const nomAjout = ajout?.nom.trim() ?? '';
  const refusNomAjout = ajout === null ? null : nomAjout === '' ? 'Le nom est obligatoire.' : ordreDesBandes(brouillon).some((x) => x.nom.trim().toLowerCase() === nomAjout.toLowerCase()) ? 'Nom déjà utilisé : chaque catégorie a un nom unique.' : null;
  const refusJoursAjout = ajout === null || k < 0 || ajout.jours.trim() === '' ? null : refusAjout(brouillon, k, ajout.jours);
  const apercuAjout = ajout !== null && k >= 0 && ajout.jours.trim() !== '' && refusJoursAjout === null
    ? ajouterCategorie(brouillon, k, Number(ajout.jours.trim()), { id: nouvelIdentifiant(brouillon), nom: nomAjout === '' ? 'Nouvelle catégorie' : nomAjout, couleur: 'faites', legende: true, pastille: false }) : null;
  const valider = async (): Promise<void> => {
    setEnvoi(true); setMessage(null);
    try {
      const r = await fetch(API_SUIVIS, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' }, body: JSON.stringify({ action: 'categories', suivi, config: brouillon, motif }) });
      const x = await r.json().catch(() => ({})) as { etat?: string; version?: number; motif?: string };
      if (x.etat === 'ok') { setConfirmer(false); setSelection(null); setMessage({ ok: true, texte: `Enregistré ✓ — catégories et périodes, version ${x.version}, au journal des réglages.` }); setVersion((n) => n + 1); onEnregistre?.(); return; }
      setMessage({ ok: false, texte: x.motif ?? 'Enregistrement refusé : rien n’est enregistré.' }); setConfirmer(false);
    } catch { setMessage({ ok: false, texte: 'Enregistrement impossible : le serveur n’a pas répondu. Rien n’est enregistré.' }); setConfirmer(false); } finally { setEnvoi(false); }
  };
  const resumeTexte: ReactNode = resume.deplacements.length === 0
    ? <p className="plo-note" data-resume-vide>Aucune ligne ne change de catégorie{change ? ' (noms, couleurs, légendes ou pastilles seulement).' : '.'}</p>
    : <ul className="cat-resume" data-resume>{resume.deplacements.map((d) => <li key={`${d.de}-${d.vers}`}>{phraseDeplacement(d, lu.config, brouillon)}</li>)}</ul>;
  const jeter = (): void => { setBrouillon(structuredClone(lu.config)); setSaisies({}); setSelection(null); setAjout(null); setSupprimer(null); setMotif('modification dans l’éditeur'); setMessage(null); };
  const voisineSuppr = supprimer === null || k < 0 ? null : brouillon.temporelles[supprimer === 'precedente' ? k - 1 : k + 1];

  return (
    <section className="pls-carte cat-carte" data-carte-suivi="categories" aria-labelledby={`cat-titre-${suivi}`}>
      <style href="svv-categories-suivi" precedence="default">{CSS_CATEGORIES}</style>
      <h3 id={`cat-titre-${suivi}`} className="pls-titre">Catégories et périodes
        <AideI id={`cat-aide-${suivi}`} titre="mode d’emploi des catégories et périodes">
          Chaque catégorie couvre une période autour de la {v.reference.toLowerCase()}. Pour changer une période, déplacez la limite entre deux catégories voisines :
          la fin de l’une est le début de la suivante, il ne peut donc y avoir ni trou ni chevauchement. Pour créer une catégorie, ajoutez-la dans une période existante
          (exemple : couper « À venir » à 90 jours crée « Plus tard »). Pour en supprimer une, ses lignes vont dans sa voisine. Rien n’est appliqué avant « Enregistrer ».
        </AideI>
      </h3>
      <p className="plo-note">Les bandes de l’écran du suivi : la période de chacune autour de la {v.reference.toLowerCase()}, sa couleur, sa légende et ce qui compte dans la pastille. Vos modifications restent un <strong>brouillon</strong> jusqu’à « Enregistrer », en bas de la fenêtre.
        {' '}<span className="plo-muet">Version {lu.version}{lu.valideLe !== null ? ` — enregistrée par ${lu.validePar}` : ''}.</span></p>
      {!lu.disponible && <p className="plo-erreur" role="alert">Mise à jour de la base à appliquer (migration 544) : la configuration affichée est celle de départ ; rien ne pourra être enregistré.</p>}
      <div className="cat-cote-a-cote">
        <Frise titre="Configuration actuelle" c={lu.config} autre={brouillon} positions={lu.positions} v={v} mode="actuelle" selection={null} coupuresEnErreur={new Set()} />
        <Frise titre={change ? 'Configuration modifiée (brouillon, pas encore enregistrée)' : 'Configuration modifiée (identique)'} c={brouillon} autre={lu.config} positions={lu.positions} v={v}
          mode="modifiee" selection={selection} onSelection={(s) => { setSelection(s); setAjout(null); setSupprimer(null); }}
          onDeplacer={(i, x) => { setSaisies((s) => { const n = { ...s }; delete n[i]; return n; }); maj(deplacerCoupure(brouillon, i, x)); }} coupuresEnErreur={coupuresEnErreur} />
      </div>
      <div className="cat-etats" data-etats>
        {brouillon.etats.map((e) => (
          <button type="button" key={e.id} className={`cat-etat cat-teinte--${e.couleur}${selection?.id === e.id ? ' cat-bloc--choisi' : ''}`} onClick={() => { setSelection({ id: e.id }); setAjout(null); setSupprimer(null); }}
            aria-pressed={selection?.id === e.id} data-etat={e.id}>
            <span aria-hidden="true">🔒</span> {e.nom} <span className="cat-etat-nombre">{compteursCategories(lu.positions, brouillon).par[e.id]}</span></button>))}
        <span className="plo-muet">Catégories sans période
          <AideI id={`cat-aide-etats-${suivi}`} titre="catégories sans période">
            Elles ne dépendent pas d’une date : une ligne « {brouillon.etats.find((x) => x.id === 'a_jour')?.nom} » ou « {brouillon.etats.find((x) => x.id === 'date_a_renseigner')?.nom} » y reste quel que soit le délai.
          </AideI></span>
      </div>

      <div className="cat-limites" data-limites>
        <p className="cat-frise-titre">Les limites entre catégories voisines</p>
        {brouillon.coupures.map((x, i) => {
          if (x === 0) return (
            <p key="mur" className="cat-limite cat-limite--mur" data-limite-mur><span aria-hidden="true">🔒</span> <strong>{v.repere}</strong> — limite fixe entre les catégories « avant » et « après »
              {' '}(« {brouillon.temporelles[i].nom} » / « {brouillon.temporelles[i + 1].nom} »).</p>);
          const avant = x > 0;
          const err = erreurDe(`coupure.${i}`);
          return (
            <div key={`l${i}`} className="cat-limite" data-limite={i}>
              <label className="cat-limite-champ">Limite entre « {brouillon.temporelles[i].nom} » et « {brouillon.temporelles[i + 1].nom} » :
                <input className={`pls-saisie cat-jours${err !== undefined ? ' cat-saisie--erreur' : ''}`} type="text" inputMode="numeric" value={saisies[i] ?? String(valeurDeLaLimite(brouillon, i))} data-borne={i}
                  aria-invalid={err !== undefined} aria-describedby={`cat-phrase-${suivi}-${i}`}
                  onChange={(ev) => { const t = ev.target.value; setSaisies((s) => ({ ...s, [i]: t })); if (refusValeurLimite(brouillon, i, t) === null) maj(deplacerCoupure(brouillon, i, coupureDepuisValeur(brouillon, i, Number(t.trim())))); }} />
                {avant ? `jours avant ${v.laDate}` : `jours après ${v.laDate} (dépassement)`}
              </label>
              {err !== undefined && <span className="pls-erreur" role="alert" data-erreur-champ={`coupure.${i}`}>{err}</span>}
              <p id={`cat-phrase-${suivi}-${i}`} className="plo-muet cat-phrase" data-phrase-limite={i}>{phraseLimite(brouillon, i, v)}</p>
            </div>);
        })}
      </div>

      {choisi !== null && (
        <div className="cat-edition" data-edition={choisi.id}>
          <p className="cat-edition-titre">{k < 0 ? <><span aria-hidden="true">🔒</span> « {choisi.nom} » — catégorie sans période</>
            : <>« {choisi.nom} » — {periodeEnClair(brouillon, k, v).toLowerCase()} — {coteDeLaCategorie(brouillon, choisi.id) === 'apres' ? 'après la date : modèles « Après date anniversaire / urgence »' : 'avant la date : modèles « Avant date anniversaire / rappel »'}</>}</p>
          {k < 0 && <p className="plo-note" data-cadenas>Elle ne dépend pas d’une date et ne peut pas être supprimée : ses lignes n’auraient plus de place. Son nom, sa couleur, sa légende et sa pastille se règlent.</p>}
          <div className="pls-champs cat-deux">
            <label className="pls-champ">Nom
              <input className={`pls-saisie${erreurDe(`nom.${choisi.id}`) !== undefined ? ' cat-saisie--erreur' : ''}`} type="text" value={choisi.nom} maxLength={60} onChange={(ev) => majCategorie({ nom: ev.target.value })} data-nom={choisi.id} />
              {erreurDe(`nom.${choisi.id}`) !== undefined && <span className="pls-erreur" role="alert" data-erreur-champ={`nom.${choisi.id}`}>{erreurDe(`nom.${choisi.id}`)}</span>}
            </label>
            <fieldset className="pls-champ cat-palette"><legend>Couleur</legend>
              {PALETTE.map((p) => (
                <label key={p.id} className={`cat-pastille-couleur cat-teinte--${p.id}`}><input type="radio" name={`couleur-${choisi.id}`} checked={choisi.couleur === p.id} onChange={() => majCategorie({ couleur: p.id })} data-couleur={p.id} /> {p.libelle}</label>))}
            </fieldset>
          </div>
          <label className="pls-case"><input type="checkbox" checked={choisi.legende} onChange={(ev) => majCategorie({ legende: ev.target.checked })} data-case-legende={choisi.id} /> Afficher la légende sur l’écran du suivi</label>
          <label className="pls-case"><input type="checkbox" checked={choisi.pastille} onChange={(ev) => majCategorie({ pastille: ev.target.checked })} data-case-pastille={choisi.id} /> Compter dans la pastille de la tuile Location</label>
          <p className="plo-muet">Légende sur l’écran du suivi : « {legendeDeLaCategorie(brouillon, choisi.id, v)} »</p>
          {k >= 0 && (
            <div className="plo-boutons cat-gestes">
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => { setAjout({ nom: '', jours: '' }); setSupprimer(null); }} data-couper>
                <span aria-hidden="true">✂</span> Ajouter une catégorie dans cette période</button>
              <AideI id={`cat-aide-ajout-${suivi}`} titre="ajouter une catégorie">
                La période de « {choisi.nom} » est partagée en deux : la nouvelle catégorie commence au nombre de jours que vous choisissez
                {coteDeLaCategorie(brouillon, choisi.id) === 'apres' ? ' de dépassement et prend les dossiers les plus en retard' : ' avant la date et prend la partie la plus éloignée de la date'}.
                Exemple : ajouter « Plus tard » dans « À venir » à 90 jours donne « À venir » de 30 à 89 jours et « Plus tard » à 90 jours ou plus.
              </AideI>
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => { setSupprimer(refusSuppression(brouillon, k, 'precedente') === null ? 'precedente' : 'suivante'); setAjout(null); }} data-supprimer>Supprimer cette catégorie…</button>
            </div>)}
          {ajout !== null && k >= 0 && (
            <div className="cat-sous" data-coupe>
              <div className="pls-champs cat-deux">
                <label className="pls-champ">Nom de la nouvelle catégorie<input className="pls-saisie" type="text" value={ajout.nom} maxLength={60} onChange={(ev) => setAjout({ ...ajout, nom: ev.target.value })} data-coupe-nom />
                  {refusNomAjout !== null && ajout.nom !== '' && <span className="pls-erreur" role="alert">{refusNomAjout}</span>}</label>
                <label className="pls-champ">Elle commence à (jours {coteDeLaCategorie(brouillon, choisi.id) === 'apres' ? `de dépassement de ${v.laDate}` : `avant ${v.laDate}`})
                  <input className="pls-saisie" type="text" inputMode="numeric" value={ajout.jours} onChange={(ev) => setAjout({ ...ajout, jours: ev.target.value })} data-coupe-borne />
                  {refusJoursAjout !== null && <span className="pls-erreur" role="alert" data-coupe-refus>{refusJoursAjout}</span>}</label>
              </div>
              {apercuAjout !== null && (() => {
                const kn = apercuAjout.temporelles.findIndex((x) => x.id === nouvelIdentifiant(brouillon));
                const ko = apercuAjout.temporelles.findIndex((x) => x.id === choisi.id);
                return <p className="plo-note" data-coupe-resultat>Résultat : « {choisi.nom} » : {periodeEnClair(apercuAjout, ko, v).toLowerCase()} ; « {apercuAjout.temporelles[kn].nom} » : {periodeEnClair(apercuAjout, kn, v).toLowerCase()}.</p>;
              })()}
              <div className="plo-boutons"><button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={apercuAjout === null || refusNomAjout !== null}
                onClick={() => { if (apercuAjout === null) return; const id = nouvelIdentifiant(brouillon); maj(apercuAjout); setAjout(null); setSelection({ id }); }} data-coupe-ok>Ajouter (brouillon)</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setAjout(null)}>Fermer</button></div>
            </div>)}
          {supprimer !== null && k >= 0 && (
            <div className="cat-sous" data-suppression>
              <p className="plo-note">Sa période s’ajoute à la voisine choisie, qui reçoit ses lignes ; aucune ligne n’est perdue ni masquée.</p>
              {(['precedente', 'suivante'] as const).map((s) => {
                const refus = refusSuppression(brouillon, k, s);
                const voisine = brouillon.temporelles[s === 'precedente' ? k - 1 : k + 1];
                return <label key={s} className="pls-case"><input type="radio" name="voisine" checked={supprimer === s} disabled={refus !== null} onChange={() => setSupprimer(s)} data-voisine={s} />
                  {' '}Vers « {voisine?.nom ?? '—'} »{refus !== null ? <span className="plo-muet"> — {refus}</span> : null}</label>;
              })}
              <div className="plo-boutons"><button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={refusSuppression(brouillon, k, supprimer) !== null}
                onClick={() => { maj(supprimerCategorie(brouillon, k, supprimer)); setSupprimer(null); setSelection(null); }} data-suppression-ok>
                Supprimer cette catégorie — ses lignes iront dans « {voisineSuppr?.nom ?? '—'} »</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setSupprimer(null)}>Fermer</button></div>
            </div>)}
        </div>)}

      <div className="cat-pied">
        <div className="cat-resume-bloc"><p className="cat-frise-titre">Ce que le brouillon change (sur les {lu.positions.length} lignes du suivi)</p>{resumeTexte}</div>
        {erreurs.length > 0 && <ul className="cat-erreurs" role="alert" data-erreurs>{erreurs.map((e, i) => <li key={i}>{e.message}</li>)}</ul>}
        {message !== null && <p className={message.ok ? 'plo-ok' : 'plo-erreur'} role={message.ok ? 'status' : 'alert'} data-message-categories>{message.texte}</p>}
        <div className="plo-boutons">
          <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={!change || envoi} onClick={jeter} data-annuler-categories>Jeter le brouillon</button>
        </div>
      </div>

      <details className="cat-historique" data-historique>
        <summary>Historique et retour en arrière ({lu.versions.length} version{lu.versions.length > 1 ? 's' : ''})</summary>
        <div className="plo-boutons"><button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={memeConfig(lu.config, lu.origine) && JSON.stringify({ ...lu.config, redirections: {} }) === JSON.stringify(lu.origine)}
          onClick={() => { setBrouillon(chargerVersion(lu.origine, lu.config)); setSaisies({}); setSelection(null); setMotif('retour à la configuration d’origine'); }} data-origine>Revenir à la configuration d’origine (brouillon)</button></div>
        <ul className="cat-versions">{lu.versions.map((x) => (
          <li key={x.version}>Version {x.version} — {x.valideLe} — {x.validePar} — {x.motif}{x.version === lu.version ? ' (en vigueur)' : (
            <> <button type="button" className="svv-btn svv-btn-outline gst-btn cat-petit" onClick={() => { setBrouillon(chargerVersion(x.config, lu.config)); setSaisies({}); setSelection(null); setMotif(`retour à la version ${x.version}`); }} data-version={x.version}>Charger dans le brouillon</button></>)}</li>))}</ul>
      </details>

      {confirmer && (
        <div className="cat-voile" role="presentation">
          <div className="cat-modale" role="dialog" aria-modal="true" aria-labelledby={`cat-conf-${suivi}`} data-confirmer-categories>
            <h4 id={`cat-conf-${suivi}`}>Enregistrer les catégories et périodes ?</h4>
            <p className="plo-note">{motif.charAt(0).toUpperCase() + motif.slice(1)} — le classement de l’écran du suivi, ses compteurs, ses légendes et la pastille suivront aussitôt.</p>
            {resumeTexte}
            <p className="plo-muet">Les relances, le premier mail et les modèles de mail ne changent pas de logique (ils suivent la date anniversaire et le côté de la date).</p>
            <div className="plo-boutons">
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setConfirmer(false)} disabled={envoi} data-confirmer-annuler>Annuler</button>
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => { void valider(); }} disabled={envoi} data-confirmer-ok>{envoi ? 'Enregistrement…' : 'Confirmer'}</button>
            </div>
          </div>
        </div>)}
    </section>
  );
}

export const CSS_CATEGORIES = `
.cat-carte{container-type:inline-size}
.cat-cote-a-cote{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
@container (min-width:980px){.cat-cote-a-cote{grid-template-columns:repeat(2,minmax(0,1fr))}}
.cat-frise{display:flex;flex-direction:column;gap:6px;min-width:0;padding:10px;border:1px solid var(--color-svv-line);border-radius:12px;background:var(--color-svv-field)}
.cat-frise-titre{margin:0;font-weight:800;font-size:.9rem}
.cat-defile{overflow-x:auto;padding:20px 0 4px}
.cat-axe{display:flex;align-items:stretch;min-height:92px}
.cat-bloc{flex:1 1 0;min-width:108px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2px;padding:4px;overflow:hidden;border:2px solid transparent;border-radius:8px;background:var(--cat-fond);color:var(--color-svv-ink);font:inherit;font-size:.78rem;text-align:center;cursor:pointer}
.cat-bloc:disabled{cursor:default}
.cat-bloc:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.cat-bloc-nom{font-weight:800;line-height:1.15}
.cat-bloc-periode,.cat-bloc-nombre{font-weight:600}
.cat-bloc--choisi{border-color:var(--color-svv-ink)}
.cat-bloc--nouvelle{border:2px dashed var(--color-svv-ink)}
.cat-bloc--supprimee{background:repeating-linear-gradient(135deg,var(--cat-fond) 0 8px,var(--color-svv-surface) 8px 14px)}
.cat-bloc--erreur{background:repeating-linear-gradient(135deg,var(--color-svv-red-soft) 0 8px,var(--color-svv-surface) 8px 14px);border-color:var(--color-svv-red)}
.cat-marque{font-size:.7rem;font-weight:800;padding:0 6px;border-radius:999px;background:var(--color-svv-surface);color:var(--color-svv-ink);border:1px solid var(--color-svv-ink)}
.cat-coupure{position:relative;flex:0 0 16px;display:flex;justify-content:center;cursor:ew-resize;touch-action:none}
.cat-coupure::before{content:"";position:absolute;top:0;bottom:0;width:4px;border-radius:2px;background:var(--color-svv-ink)}
.cat-coupure:focus-visible{outline:2px solid var(--color-svv-red)}
.cat-coupure-etiquette{position:absolute;top:-17px;font-size:.72rem;font-weight:800;white-space:nowrap;line-height:1}
.cat-coupure--deplacee .cat-coupure-etiquette{color:var(--color-svv-red)}
.cat-coupure--erreur::before{background:var(--color-svv-red)}
.cat-mur{cursor:not-allowed;flex-basis:20px}
.cat-mur::before{width:8px;background:var(--color-svv-ink)}
.cat-legende-axe{display:flex;justify-content:space-between;gap:8px;margin:0;font-size:.75rem;color:var(--color-svv-muted)}
.cat-etats{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.cat-etat{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:4px 12px;border-radius:999px;border:2px solid transparent;background:var(--cat-fond);color:var(--color-svv-ink);font:inherit;font-weight:700;cursor:pointer}
.cat-etat-nombre{font-variant-numeric:tabular-nums}
.cat-limites{display:flex;flex-direction:column;gap:10px}
.cat-limite{display:flex;flex-direction:column;gap:4px;padding:8px 10px;border:1px solid var(--color-svv-line);border-radius:10px}
.cat-limite--mur{flex-direction:row;flex-wrap:wrap;gap:4px;margin:0;background:var(--color-svv-field)}
.cat-limite-champ{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-weight:600}
.cat-limite-champ .cat-jours{width:6.5rem !important;flex:0 0 auto;min-height:40px;text-align:right}
.cat-phrase{margin:0}
.cat-aide{position:relative;display:inline-flex;align-items:center;margin-left:6px}
.cat-i{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;border:1.5px solid var(--color-svv-ink);background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-size:.8rem;font-weight:800;font-style:italic;cursor:pointer}
.cat-i:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.cat-bulle{position:absolute;top:30px;left:0;z-index:5;width:min(360px,80vw);padding:10px 12px;border:1px solid var(--color-svv-line-strong);border-radius:10px;background:var(--color-svv-surface);color:var(--color-svv-ink);font-size:.85rem;font-weight:500;line-height:1.4;box-shadow:0 6px 18px color-mix(in srgb, var(--color-svv-ink) 18%, transparent)}
.cat-deplacee{color:var(--color-svv-red)}
.cat-deux{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
@media (min-width:700px){.cat-deux{grid-template-columns:repeat(2,minmax(0,1fr))}}
.cat-saisie--erreur{border-color:var(--color-svv-red) !important;box-shadow:0 0 0 2px var(--color-svv-red-soft)}
.cat-edition{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--color-svv-line-strong);border-radius:12px}
.cat-edition-titre{margin:0;font-weight:800}
.cat-palette{display:flex;flex-wrap:wrap;gap:6px;border:0;padding:0;margin:0}
.cat-palette legend{font-weight:600;margin-bottom:4px}
.cat-pastille-couleur{display:inline-flex;align-items:center;gap:4px;min-height:36px;padding:2px 10px;border-radius:999px;background:var(--cat-fond);color:var(--color-svv-ink);font-weight:600}
.cat-sous{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px dashed var(--color-svv-line-strong);border-radius:10px}
.cat-pied{display:flex;flex-direction:column;gap:8px}
.cat-resume{margin:0;padding-left:18px}
.cat-erreurs{margin:0;padding:8px 8px 8px 24px;border:1px solid var(--color-svv-red);border-radius:10px;color:var(--color-svv-red);font-weight:700}
.cat-historique summary{cursor:pointer;font-weight:700}
.cat-versions{margin:6px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:6px}
.cat-petit{min-height:32px !important;padding:2px 10px !important;font-size:.8rem}
.cat-voile{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:16px;background:color-mix(in srgb, var(--color-svv-ink) 45%, transparent)}
.cat-modale{display:flex;flex-direction:column;gap:10px;width:min(560px,100%);max-height:90vh;overflow:auto;padding:18px;border-radius:14px;background:var(--color-svv-surface);color:var(--color-svv-ink)}
.cat-modale h4{margin:0;font-size:1.05rem}
.cat-teinte--alerte{--cat-fond:var(--color-svv-vgp-alerte-accent)}
.cat-teinte--urgence{--cat-fond:var(--color-svv-vgp-urgence-accent)}
.cat-teinte--agpassee{--cat-fond:var(--color-svv-vgp-agpassee-accent)}
.cat-teinte--preparer{--cat-fond:var(--color-svv-vgp-preparer-accent)}
.cat-teinte--attente{--cat-fond:var(--color-svv-vgp-attente-accent)}
.cat-teinte--faites{--cat-fond:var(--color-svv-vgp-faites-accent)}
.cat-teinte--neutre{--cat-fond:var(--color-svv-surface);border-color:var(--color-svv-line-strong)}
`;
