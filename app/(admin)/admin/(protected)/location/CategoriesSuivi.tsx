'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ENTETE_CONFIRMATION } from '../../../../lib/location/confirmationEnregistrement';
import {
  bornesDeLaCoupure, chargerVersion, compteursCategories, coteDeLaCategorie, couperCategorie, deplacerCoupure, erreursConfig, legendeDeLaCategorie, memeConfig,
  nouvelIdentifiant, ordreDesBandes, PALETTE, phraseDeplacement, refusCoupe, refusSuppression, resumeChangements, supprimerCategorie, vocabulaire,
  type Categorie, type CleSuiviCategories, type ConfigCategories, type ErreurConfig, type Position,
} from '../../../../lib/suivis/categoriesSuivi';

/**
 * ══ 🔴🔴 PARAMÈTRES LOCATION › SUIVIS › « CATÉGORIES ET PÉRIODES » — L'ÉDITEUR GRAPHIQUE (Arno, 03/12/2026, réponses 1a et 2a) ═══════════════════════════
 * « une FRISE horizontale : axe du temps autour de la date de référence (passé à gauche, J au centre marqué, avenir à droite) ; chaque catégorie temporelle =
 * un bloc de sa couleur avec son nom, ses bornes en jours et le nombre de lignes qu'elle contient […] BROUILLON VISIBLE AVANT VALIDATION […] la frise
 * ACTUELLE et la frise MODIFIÉE côte à côte […] Résumé chiffré calculé sur les vraies lignes […] « Valider » (fenêtre de confirmation qui reprend le résumé ;
 * grisé tant qu'il reste une erreur) et « Annuler » […] Historique […] « Revenir à la configuration d'origine ». »
 * Tout passe par `categoriesSuivi` (la seule source : le classement des écrans, les compteurs, les légendes, les verrous — la même validation qu'au serveur).
 * Le mur J (1a) : la coupure 0, fixe, dessinée comme un mur ; aucune poignée ne le franchit ni ne le touche.
 */
const API_LECTURE = '/api/admin/location';
const API_SUIVIS = '/api/admin/location/suivis';

interface Lecture {
  config: ConfigCategories; version: number; valideLe: string | null; validePar: string | null; disponible: boolean;
  origine: ConfigCategories; versions: { version: number; motif: string; valideLe: string; validePar: string; config: ConfigCategories }[];
  positions: Position[]; aujourdhui: string; seuilAJour: number; echeanceMoisJour: string | null;
}
type Selection = { id: string } | null;

/** Un jour par 4 pixels de glissement : la poignée se règle au jour près, sans dépendre de la largeur de l'écran. */
export const PIXELS_PAR_JOUR = 4;
/** Les bornes courtes d'un bloc, en jours (convention c[k-1] ≤ r < c[k]) : « J−∞ … J−1 », « J … J+15 », « J+46 … ». PUR. */
export function bornesCourtes(c: ConfigCategories, k: number): string {
  const bas = k === 0 ? null : c.coupures[k - 1];
  const haut = k === c.coupures.length ? null : c.coupures[k] - 1;
  const t = (v: number) => (v === 0 ? 'J' : v > 0 ? `J+${v}` : `J${v}`);
  return bas === null ? `… ${t(haut!)}` : haut === null ? `${t(bas)} …` : bas === haut ? t(bas) : `${t(bas)} … ${t(haut)}`;
}

function Frise({ titre, c, autre, positions, mode, selection, onSelection, onDeplacer, coupuresEnErreur }: {
  titre: string; c: ConfigCategories; autre: ConfigCategories; positions: readonly Position[];
  mode: 'actuelle' | 'modifiee'; selection: Selection; onSelection?: (s: Selection) => void; onDeplacer?: (i: number, v: number) => void; coupuresEnErreur: ReadonlySet<number>;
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
            const v = i < c.coupures.length ? c.coupures[i] : null;
            const mur = v === 0;
            const deplacee = mode === 'modifiee' && v !== null && !mur && !coupuresAutre.has(v);
            const b = v === null ? null : bornesDeLaCoupure(c, i);
            return [
              <button type="button" key={k.id} className={`cat-bloc cat-teinte--${k.couleur}${nouvelle ? ' cat-bloc--nouvelle' : ''}${supprimee ? ' cat-bloc--supprimee' : ''}${erreur ? ' cat-bloc--erreur' : ''}${selection?.id === k.id ? ' cat-bloc--choisi' : ''}`}
                onClick={onSelection === undefined ? undefined : () => onSelection({ id: k.id })} disabled={onSelection === undefined}
                aria-pressed={selection?.id === k.id} data-bloc={k.id} data-bloc-nombre={comptes[k.id] ?? 0} title={`${k.nom} — ${bornesCourtes(c, i)}`}>
                <span className="cat-bloc-nom">{k.nom}</span>
                <span className="cat-bloc-bornes">{bornesCourtes(c, i)}</span>
                <span className="cat-bloc-nombre">{comptes[k.id] ?? 0} ligne{(comptes[k.id] ?? 0) > 1 ? 's' : ''}</span>
                {nouvelle && <span className="cat-marque" data-marque="nouvelle">nouvelle</span>}
                {supprimee && <span className="cat-marque" data-marque="supprimee">supprimée</span>}
              </button>,
              v === null ? null : (
                <span key={`c${i}`} className={`cat-coupure${mur ? ' cat-mur' : ''}${deplacee ? ' cat-coupure--deplacee' : ''}${coupuresEnErreur.has(i) ? ' cat-coupure--erreur' : ''}`}
                  data-coupure={i} data-coupure-valeur={v}
                  role={mur || onDeplacer === undefined ? undefined : 'slider'} aria-valuenow={v} aria-valuemin={b?.min} aria-valuemax={b?.max}
                  aria-label={mur ? 'J — la date de référence (mur fixe)' : `Borne ${v} jours (glisser, ou flèches gauche / droite)`} tabIndex={mur || onDeplacer === undefined ? -1 : 0}
                  onKeyDown={mur || onDeplacer === undefined || b === null ? undefined : (e) => {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); onDeplacer(i, Math.min(b.max, Math.max(b.min, v + (e.key === 'ArrowRight' ? 1 : -1)))); }
                  }}
                  onPointerDown={mur || onDeplacer === undefined || b === null ? undefined : (e) => {
                    // 🔴 (2b) la poignée s'arrête à 1 jour de sa voisine, jamais sur J ni de l'autre côté (`bornesDeLaCoupure`)
                    const depart = e.clientX;
                    const bouger = (ev: PointerEvent) => onDeplacer(i, Math.min(b.max, Math.max(b.min, v + Math.round((ev.clientX - depart) / PIXELS_PAR_JOUR))));
                    const fin = () => { window.removeEventListener('pointermove', bouger); window.removeEventListener('pointerup', fin); };
                    window.addEventListener('pointermove', bouger); window.addEventListener('pointerup', fin);
                  }}>
                  <span className="cat-coupure-etiquette">{mur ? 'J' : `${v > 0 ? '+' : ''}${v} j`}{deplacee ? ' ●' : ''}</span>
                </span>),
            ];
          })}
        </div>
      </div>
      <p className="cat-legende-axe"><span>← date dépassée</span><span>J = date de référence (mur fixe)</span><span>date à venir →</span></p>
    </div>
  );
}

export function CarteCategoriesSuivi({ suivi }: { suivi: CleSuiviCategories }) {
  const [lu, setLu] = useState<Lecture | null>(null);
  const [erreurLecture, setErreurLecture] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [brouillon, setBrouillon] = useState<ConfigCategories | null>(null);
  const [motif, setMotif] = useState('modification dans l’éditeur');
  const [selection, setSelection] = useState<Selection>(null);
  const [saisies, setSaisies] = useState<Record<number, string>>({});
  const [coupe, setCoupe] = useState<{ nom: string; borne: string } | null>(null);
  const [supprimer, setSupprimer] = useState<'precedente' | 'suivante' | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  useEffect(() => {
    let vivant = true;
    fetch(`${API_LECTURE}?categoriesSuivi=${suivi}&v=${version}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: Lecture; motif?: string }>)
      .then((x) => { if (!vivant) return; if (x.etat === 'ok' && x.data !== undefined && x.data.config !== undefined && Array.isArray(x.data.positions)) { setLu(x.data); setBrouillon(structuredClone(x.data.config)); setSaisies({}); setMotif('modification dans l’éditeur'); } else setErreurLecture(x.motif ?? 'Lecture impossible.'); })
      .catch(() => { if (vivant) setErreurLecture('Lecture impossible : le serveur n’a pas répondu.'); });
    return () => { vivant = false; };
  }, [suivi, version]);
  if (lu === null || brouillon === null) return <p className="plo-muet" role="status">{erreurLecture ?? 'Lecture des catégories…'}</p>;

  const v = vocabulaire(suivi, { seuilAJour: lu.seuilAJour, echeanceMoisJour: lu.echeanceMoisJour });
  // 🔴 (2b) LES ERREURS EN DIRECT : la validation même du serveur, plus les saisies illisibles d'une borne
  const erreursSaisie: ErreurConfig[] = Object.entries(saisies).filter(([, t]) => !/^-?\d+$/.test(t.trim())).map(([i]) => ({ champ: `coupure.${i}`, message: 'Une borne est un nombre entier de jours (ex. 15, ou −30 après la date).' }));
  const erreurs = [...erreursSaisie, ...erreursConfig(brouillon).filter((e) => !erreursSaisie.some((s) => s.champ === e.champ))];
  const erreurDe = (champ: string): string | undefined => erreurs.find((e) => e.champ === champ)?.message;
  const coupuresEnErreur = new Set(erreurs.filter((e) => e.champ.startsWith('coupure.')).map((e) => Number(e.champ.slice(8))));
  const change = JSON.stringify(brouillon) !== JSON.stringify(lu.config);
  const resume = resumeChangements(lu.positions, lu.config, brouillon);
  const maj = (c: ConfigCategories): void => { setBrouillon(c); setMessage(null); };
  const choisi = selection === null ? null : ordreDesBandes(brouillon).find((k) => k.id === selection.id) ?? null;
  const k = choisi === null ? -1 : brouillon.temporelles.findIndex((x) => x.id === choisi.id);
  const majCategorie = (x: Partial<Categorie>): void => {
    if (choisi === null) return;
    maj({ ...brouillon, temporelles: brouillon.temporelles.map((t) => (t.id === choisi.id ? { ...t, ...x } : t)), etats: brouillon.etats.map((t) => (t.id === choisi.id ? { ...t, ...x, id: t.id } : t)) });
  };
  const refusCoupeSaisie = coupe === null || k < 0 ? null : !/^-?\d+$/.test(coupe.borne.trim()) ? 'La borne est un nombre entier de jours.' : refusCoupe(brouillon, k, Number(coupe.borne));
  const nomCoupe = coupe?.nom.trim() ?? '';
  const refusNomCoupe = coupe === null ? null : nomCoupe === '' ? 'Le nom est obligatoire.' : ordreDesBandes(brouillon).some((x) => x.nom.trim().toLowerCase() === nomCoupe.toLowerCase()) ? 'Nom déjà utilisé : chaque catégorie a un nom unique.' : null;
  const valider = async (): Promise<void> => {
    setEnvoi(true); setMessage(null);
    try {
      const r = await fetch(API_SUIVIS, { method: 'POST', headers: { 'Content-Type': 'application/json', [ENTETE_CONFIRMATION]: 'propre' }, body: JSON.stringify({ action: 'categories', suivi, config: brouillon, motif }) });
      const x = await r.json().catch(() => ({})) as { etat?: string; version?: number; motif?: string };
      if (x.etat === 'ok') { setConfirmer(false); setSelection(null); setMessage({ ok: true, texte: `Validé ✓ — version ${x.version} en vigueur, au journal des réglages.` }); setVersion((n) => n + 1); return; }
      setMessage({ ok: false, texte: x.motif ?? 'Validation refusée : rien n’est enregistré.' }); setConfirmer(false);
    } catch { setMessage({ ok: false, texte: 'Validation impossible : le serveur n’a pas répondu. Rien n’est enregistré.' }); setConfirmer(false); } finally { setEnvoi(false); }
  };
  const resumeTexte: ReactNode = resume.deplacements.length === 0
    ? <p className="plo-note" data-resume-vide>Aucune ligne ne change de catégorie{change ? ' (noms, couleurs, légendes ou pastilles seulement).' : '.'}</p>
    : <ul className="cat-resume" data-resume>{resume.deplacements.map((d) => <li key={`${d.de}-${d.vers}`}>{phraseDeplacement(d, lu.config, brouillon)}</li>)}</ul>;

  return (
    <section className="pls-carte cat-carte" data-carte-suivi="categories" aria-labelledby={`cat-titre-${suivi}`}>
      <style href="svv-categories-suivi" precedence="default">{CSS_CATEGORIES}</style>
      <h3 id={`cat-titre-${suivi}`} className="pls-titre">Catégories et périodes</h3>
      <p className="plo-note">Les bandes de l’écran du suivi, leurs périodes (en jours avant ou après la {v.reference.toLowerCase()}), leurs couleurs, leurs légendes et ce qui compte dans la pastille. Chaque modification reste un <strong>brouillon</strong> jusqu’à « Valider ». Deux périodes ne se chevauchent jamais et ne laissent aucun trou ; J (la date de référence) est un mur fixe.
        {' '}<span className="plo-muet">Version {lu.version}{lu.valideLe !== null ? ` — validée par ${lu.validePar}` : ''}.</span></p>
      {!lu.disponible && <p className="plo-erreur" role="alert">Mise à jour de la base à appliquer (migration 544) : la configuration affichée est celle de départ ; rien ne pourra être validé.</p>}
      <div className="cat-cote-a-cote">
        <Frise titre="Configuration actuelle" c={lu.config} autre={brouillon} positions={lu.positions} mode="actuelle" selection={null} coupuresEnErreur={new Set()} />
        <Frise titre={change ? 'Configuration modifiée (brouillon)' : 'Configuration modifiée (identique)'} c={brouillon} autre={lu.config} positions={lu.positions}
          mode="modifiee" selection={selection} onSelection={(s) => { setSelection(s); setCoupe(null); setSupprimer(null); }}
          onDeplacer={(i, x) => { setSaisies((s) => { const n = { ...s }; delete n[i]; return n; }); maj(deplacerCoupure(brouillon, i, x)); }} coupuresEnErreur={coupuresEnErreur} />
      </div>
      <div className="cat-etats" data-etats>
        {brouillon.etats.map((e) => (
          <button type="button" key={e.id} className={`cat-etat cat-teinte--${e.couleur}${selection?.id === e.id ? ' cat-bloc--choisi' : ''}`} onClick={() => { setSelection({ id: e.id }); setCoupe(null); setSupprimer(null); }}
            aria-pressed={selection?.id === e.id} data-etat={e.id}>
            <span aria-hidden="true">🔒</span> {e.nom} <span className="cat-etat-nombre">{compteursCategories(lu.positions, brouillon).par[e.id]}</span></button>))}
        <span className="plo-muet">Catégories d’état : elles ne dépendent pas d’un délai et priment sur les périodes.</span>
      </div>

      <div className="cat-bornes" data-bornes>
        {brouillon.coupures.map((x, i) => (x === 0 ? null : (
          <label key={`b${i}`} className="pls-champ">Borne entre « {brouillon.temporelles[i].nom} » et « {brouillon.temporelles[i + 1].nom} » (jours ; négatif : après la date)
            <input className={`pls-saisie${erreurDe(`coupure.${i}`) !== undefined ? ' cat-saisie--erreur' : ''}`} type="text" inputMode="numeric" value={saisies[i] ?? String(x)} data-borne={i}
              onChange={(ev) => { const t = ev.target.value; setSaisies((s) => ({ ...s, [i]: t })); if (/^-?\d+$/.test(t.trim())) maj(deplacerCoupure(brouillon, i, Number(t.trim()))); }} aria-invalid={erreurDe(`coupure.${i}`) !== undefined} />
            {erreurDe(`coupure.${i}`) !== undefined && <span className="pls-erreur" role="alert" data-erreur-champ={`coupure.${i}`}>{erreurDe(`coupure.${i}`)}</span>}
          </label>)))}
        <p className="plo-muet cat-j">J (borne 0) : la date de référence — mur fixe, ni déplaçable ni supprimable.</p>
      </div>

      {choisi !== null && (
        <div className="cat-edition" data-edition={choisi.id}>
          <p className="cat-edition-titre">{k < 0 ? <><span aria-hidden="true">🔒</span> Catégorie d’état : « {choisi.nom} »</> : <>« {choisi.nom} » — {bornesCourtes(brouillon, k)} — {coteDeLaCategorie(brouillon, choisi.id) === 'apres' ? 'après J : modèles « Après date anniversaire / urgence »' : 'avant J : modèles « Avant date anniversaire / rappel »'}</>}</p>
          {k < 0 && <p className="plo-note" data-cadenas>Elle ne dépend pas d’un délai et ne peut pas être supprimée : ses lignes n’auraient plus de place. Son nom, sa couleur, sa légende et sa pastille se règlent.</p>}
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
          <p className="plo-muet">Légende : « {legendeDeLaCategorie(brouillon, choisi.id, v)} »</p>
          {k >= 0 && (
            <div className="plo-boutons cat-gestes">
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => { setCoupe({ nom: '', borne: '' }); setSupprimer(null); }} data-couper>+ Couper en deux</button>
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => { setSupprimer(refusSuppression(brouillon, k, 'precedente') === null ? 'precedente' : 'suivante'); setCoupe(null); }} data-supprimer>Supprimer…</button>
            </div>)}
          {coupe !== null && k >= 0 && (
            <div className="cat-sous" data-coupe>
              <p className="plo-note">La partie à partir de la borne (vers la droite) devient une nouvelle catégorie ; la borne doit être strictement à l’intérieur de « {choisi.nom} » ({bornesCourtes(brouillon, k)}).</p>
              <div className="pls-champs cat-deux">
                <label className="pls-champ">Nom de la nouvelle catégorie<input className="pls-saisie" type="text" value={coupe.nom} maxLength={60} onChange={(ev) => setCoupe({ ...coupe, nom: ev.target.value })} data-coupe-nom />
                  {refusNomCoupe !== null && coupe.nom !== '' && <span className="pls-erreur" role="alert">{refusNomCoupe}</span>}</label>
                <label className="pls-champ">Borne (jours)<input className="pls-saisie" type="text" inputMode="numeric" value={coupe.borne} onChange={(ev) => setCoupe({ ...coupe, borne: ev.target.value })} data-coupe-borne />
                  {refusCoupeSaisie !== null && coupe.borne !== '' && <span className="pls-erreur" role="alert" data-coupe-refus>{refusCoupeSaisie}</span>}</label>
              </div>
              <div className="plo-boutons"><button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={refusCoupeSaisie !== null || refusNomCoupe !== null}
                onClick={() => { const id = nouvelIdentifiant(brouillon); maj(couperCategorie(brouillon, k, Number(coupe.borne), { id, nom: nomCoupe, couleur: 'faites', legende: true, pastille: false })); setCoupe(null); setSelection({ id }); }} data-coupe-ok>Couper</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setCoupe(null)}>Fermer</button></div>
            </div>)}
          {supprimer !== null && k >= 0 && (
            <div className="cat-sous" data-suppression>
              <p className="plo-note">Ses lignes passent dans la voisine choisie (sa période s’y ajoute) ; aucune ligne n’est perdue ni masquée.</p>
              {(['precedente', 'suivante'] as const).map((s) => {
                const refus = refusSuppression(brouillon, k, s);
                const voisine = brouillon.temporelles[s === 'precedente' ? k - 1 : k + 1];
                return <label key={s} className="pls-case"><input type="radio" name="voisine" checked={supprimer === s} disabled={refus !== null} onChange={() => setSupprimer(s)} data-voisine={s} />
                  {' '}Vers {s === 'precedente' ? 'la précédente' : 'la suivante'}{voisine !== undefined ? ` (« ${voisine.nom} »)` : ''}{refus !== null ? <span className="plo-muet"> — {refus}</span> : null}</label>;
              })}
              <div className="plo-boutons"><button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={refusSuppression(brouillon, k, supprimer) !== null}
                onClick={() => { maj(supprimerCategorie(brouillon, k, supprimer)); setSupprimer(null); setSelection(null); }} data-suppression-ok>Supprimer (brouillon)</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setSupprimer(null)}>Fermer</button></div>
            </div>)}
        </div>)}

      <div className="cat-pied">
        <div className="cat-resume-bloc"><p className="cat-frise-titre">Ce que le brouillon change (sur les {lu.positions.length} lignes du suivi)</p>{resumeTexte}</div>
        {erreurs.length > 0 && <ul className="cat-erreurs" role="alert" data-erreurs>{erreurs.map((e, i) => <li key={i}>{e.message}</li>)}</ul>}
        {message !== null && <p className={message.ok ? 'plo-ok' : 'plo-erreur'} role={message.ok ? 'status' : 'alert'} data-message-categories>{message.texte}</p>}
        <div className="plo-boutons">
          <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={!change || envoi} onClick={() => { setBrouillon(structuredClone(lu.config)); setSaisies({}); setSelection(null); setCoupe(null); setSupprimer(null); setMotif('modification dans l’éditeur'); setMessage(null); }} data-annuler-categories>Annuler</button>
          <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={!change || erreurs.length > 0 || envoi || !lu.disponible} onClick={() => setConfirmer(true)} data-valider-categories
            title={erreurs.length > 0 ? 'Corrigez d’abord les erreurs signalées en rouge.' : !change ? 'Aucune modification.' : undefined}>Valider…</button>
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
            <h4 id={`cat-conf-${suivi}`}>Valider les catégories et périodes ?</h4>
            <p className="plo-note">{motif.charAt(0).toUpperCase() + motif.slice(1)} — le classement de l’écran du suivi, ses compteurs, ses légendes et la pastille suivront aussitôt.</p>
            {resumeTexte}
            <p className="plo-muet">Les relances, le premier mail et les modèles de mail ne changent pas de logique (ils suivent la date de référence et le côté de J).</p>
            <div className="plo-boutons">
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setConfirmer(false)} disabled={envoi} data-confirmer-annuler>Annuler</button>
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => { void valider(); }} disabled={envoi} data-confirmer-ok>{envoi ? 'Validation…' : 'Confirmer'}</button>
            </div>
          </div>
        </div>)}
    </section>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme ; la frise defile seule sur un telephone (jamais la page). */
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
.cat-bloc-bornes,.cat-bloc-nombre{font-weight:600}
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
.cat-bornes{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
@media (min-width:700px){.cat-bornes{grid-template-columns:repeat(2,minmax(0,1fr))}}
.cat-j{grid-column:1/-1;margin:0}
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
