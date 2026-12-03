'use client';

import { useEffect, useRef } from 'react';

import { BORNES_CHAINE, ENVOIS_DERNIERE_DEFAUT, DELAI_ETAPE_DEFAUT, categorieDuPremier, categoriesDansLOrdre, coteCategorie, datesExemple, erreursChaine, erreursRangement, phraseChaine,
  phraseSansLimite, type ChaineRelance, type CoteEtape, type PourChaine } from '../../../../lib/suivis/chainesRelances';
import { calendrierRelances, dateExemple, jourEnLettres } from '../../../../lib/suivis/calendrierRelances';
import type { ConfigCategories } from '../../../../lib/suivis/categoriesSuivi';
import { pastilleDeCategorie } from '../../../../lib/suivis/modelesMail';
import { erreurNombre } from '../../../../lib/suivis/reglagesSuivis';
import { ChampNombre } from './ChampNombre';
import { ListeChoix } from './ListeChoix';

/**
 * ══ 🔴🔴 LES RELANCES RANGÉES DANS LES CATÉGORIES DE LA FRISE (Arno, 04/12/2026) — la carte « Relances automatiques ». ═══════════════════════════════════
 * La carte montre les CATÉGORIES TEMPORELLES de la configuration ENREGISTRÉE (pas le brouillon), dans l'ordre de lecture (le temps qui passe : à gauche le plus
 * tôt), avec leurs couleurs et leurs noms, et le mur « Date anniversaire » à sa place ; les catégories d'état n'y figurent pas (aucun envoi).
 *   · dans chaque bloc, une PISTE par destinataire du suivi (Locataire, trame verte ; Propriétaire, trame rouge) : les mails programmés dans cette catégorie,
 *     dans l'ordre, chacun avec son modèle (du bon côté du mur), son délai (le 1er mail de toute la chaîne : X jours AVANT la date ; le 1er après le mur :
 *     X jours APRÈS la date ; les autres : X jours après le mail précédent), sa date d'exemple ; le DERNIER mail : « renvoyé tous les [D] jours », « [N] envois
 *     au total (le mail + N-1 renvois) » ou « sans limite » ;
 *   · « + » dans chaque piste de chaque bloc, ◀ ▶ dans la catégorie, ✕ pour retirer (jamais le 1er mail : c'est celui de la carte 1, « commun » quand le suivi
 *     écrit aux deux) ; une piste vide : « Aucun envoi dans cette catégorie » ;
 *   · les contrôles, en rouge sous le champ (et « Enregistrer » grisé) : la date d'exemple d'un mail doit tomber DANS sa catégorie ; un modèle du mauvais côté ;
 *     un modèle deux fois ; un délai vide ou < 1. La frise enregistrée change : les mails restent dans leur catégorie, signalés s'ils n'y tombent plus.
 * Sous la carte, par destinataire : la phrase-résumé et le calendrier d'exemple (le calcul du moteur). Brouillon jusqu'au « Enregistrer » du pied.
 */
export interface SaisieChaine { pour: PourChaine; etapes: { modele: string; delaiJours: string; envois: string; categorie: string }[]; renvoiJours: string; sansLimite: boolean }
export interface PermisChaine { pour: PourChaine; avant: { cle: string; libelle: string }[]; apres: { cle: string; libelle: string }[] }
/** Les réglages du calcul des dates d'exemple (la carte 1). */
export interface ReglagesExemple { joursAvant: number; reportJourOuvre: boolean; heureDebut: number; heureFin: number; mmjj: string }

export const versSaisieChaine = (ch: ChaineRelance): SaisieChaine => ({
  pour: ch.pour, renvoiJours: String(ch.renvoiJours), sansLimite: ch.etapes[ch.etapes.length - 1]?.envois === null,
  etapes: ch.etapes.map((e) => ({ modele: e.modele, delaiJours: String(e.delaiJours), envois: e.envois === null ? String(ENVOIS_DERNIERE_DEFAUT) : String(e.envois), categorie: e.categorie ?? '' })),
});
const nombreOuNaN = (t: string): number => (/^\s*\d+\s*$/.test(t) ? Number(t) : Number.NaN);
/** La saisie d'une chaîne, lue (la 1re étape : le premier mail de la carte 1). PUR. */
export function chaineDeLaSaisie(s: SaisieChaine, premier: { modelePremier: string; joursAvant: string }): ChaineRelance {
  const n = s.etapes.length;
  return { pour: s.pour, renvoiJours: nombreOuNaN(s.renvoiJours),
    etapes: s.etapes.map((e, k) => ({ modele: k === 0 ? premier.modelePremier : e.modele, delaiJours: nombreOuNaN(k === 0 ? premier.joursAvant : e.delaiJours),
      envois: k === n - 1 && s.sansLimite ? null : nombreOuNaN(e.envois), ...(e.categorie !== '' ? { categorie: e.categorie } : {}) })) };
}
/** Le côté d'un modèle d'après les modèles permis (la catégorie, côté serveur). PUR. */
export const coteSelonPermis = (p: PermisChaine | undefined) => (m: string): CoteEtape => (p?.apres.some((x) => x.cle === m) === true ? 'apres' : 'avant');
/** La date d'exemple (la même que le calendrier). PUR. */
export const dateDeLExemple = (r: ReglagesExemple): string => dateExemple(new Date().toISOString().slice(0, 10), r.mmjj);

/**
 * Les erreurs des chaînes de la saisie, sous le champ : les nombres comme tous les champs de l'onglet (« Valeur obligatoire. », « Entre 1 et 20. ») ; les
 * modèles (doublon, ordre) par `erreursChaine` ; le RANGEMENT (date hors de la catégorie, mauvais côté du mur) par `erreursRangement`, contre la frise
 * ENREGISTRÉE. Le délai du 1er mail est `joursAvant` (carte 1). PUR.
 */
export function erreursDesChaines(saisies: readonly SaisieChaine[], premier: { modelePremier: string; joursAvant: string }, permis: readonly PermisChaine[],
  config: ConfigCategories | null = null, exemple: ReglagesExemple | null = null): Record<string, string> {
  const e: Record<string, string> = {};
  for (const s of saisies) {
    const p = permis.find((x) => x.pour === s.pour);
    if (p === undefined) continue;
    const base = `chaine.${s.pour}`;
    const v = (k: string, t: string, b: readonly [number, number], u = ''): void => { const x = erreurNombre(t, b, u); if (x !== null) e[k] = x; };
    s.etapes.forEach((x, k) => {
      const dernier = k === s.etapes.length - 1;
      if (k > 0) v(`${base}.${k}.delaiJours`, x.delaiJours, BORNES_CHAINE.delai, 'jours');
      if (!dernier) v(`${base}.${k}.envois`, x.envois, BORNES_CHAINE.envois);
      else if (!s.sansLimite) v(`${base}.${k}.envois`, x.envois, BORNES_CHAINE.renvoiMax);
    });
    v(`${base}.renvoiJours`, s.renvoiJours, BORNES_CHAINE.renvoiJours, 'jours');
    const ch = chaineDeLaSaisie(s, premier);
    const regles = erreursChaine({ ...ch, renvoiJours: 1, etapes: ch.etapes.map((x) => ({ ...x, delaiJours: 1, envois: x.envois === null ? null : 1 })) },
      { avant: p.avant.map((x) => x.cle), apres: p.apres.map((x) => x.cle) }, coteSelonPermis(p));
    for (const [k, t] of Object.entries(regles)) if (e[k] === undefined) e[k] = t;
    // le rangement : seulement sur des nombres lisibles (sinon, la date d'exemple n'existe pas)
    const lisible = Object.keys(e).every((k) => !k.startsWith(`${base}.`) || k.endsWith('.modele') || k.endsWith('.categorie')) && Number.isFinite(ch.etapes[0]?.delaiJours);
    if (config !== null && exemple !== null && lisible) {
      for (const [k, t] of Object.entries(erreursRangement(ch, config, dateDeLExemple(exemple), exemple, coteSelonPermis(p), jourEnLettres))) if (e[k] === undefined) e[k] = t;
    }
  }
  return e;
}

/** Le 1er mail rangé là où tombe son délai (la carte 1) ; un délai illisible : sa catégorie reste. PUR. */
export function rangerPremier(s: SaisieChaine, config: ConfigCategories, joursAvant: string): SaisieChaine {
  const n = nombreOuNaN(joursAvant);
  if (!Number.isFinite(n) || s.etapes.length === 0) return s;
  return { ...s, etapes: s.etapes.map((e, k) => (k === 0 ? { ...e, categorie: categorieDuPremier(config, n) } : e)) };
}
/** Remet les mails dans l'ordre des catégories (le 1er mail toujours en tête ; l'ordre reçu à l'intérieur d'une catégorie). PUR. */
export function ordonnerSaisie(s: SaisieChaine, config: ConfigCategories): SaisieChaine {
  const ordre = categoriesDansLOrdre(config).map((c) => c.id);
  const rang = (id: string): number => { const i = ordre.indexOf(id); return i < 0 ? ordre.length : i; };
  const [premier, ...reste] = s.etapes;
  const tries = reste.map((e, i) => ({ e, i })).sort((a, b) => rang(a.e.categorie) - rang(b.e.categorie) || a.i - b.i).map((x) => x.e);
  return { ...s, etapes: premier === undefined ? [] : [premier, ...tries] };
}
/** « 3 envois au total (le mail + 2 renvois) ». PUR. */
export function texteEnvoisTotal(t: string): string {
  const n = nombreOuNaN(t);
  if (!Number.isFinite(n) || n < 1) return 'envois au total';
  return n === 1 ? 'envoi au total (le mail seul, sans renvoi)' : `envois au total (le mail + ${n - 1} renvoi${n - 1 > 1 ? 's' : ''})`;
}

const MOT_POUR: Record<PourChaine, string> = { locataire: 'Locataire', proprietaire: 'Propriétaire' };
const NUM = '①②③④⑤⑥⑦⑧⑨⑩';
const num = (k: number): string => NUM[k] ?? `${k + 1}.`;

export function ChainesRelances({ saisies, onChange, premier, onPremier, permis, erreurs, erreurDe, plafond, exemple, config, repere = 'Date anniversaire' }: {
  saisies: readonly SaisieChaine[]; onChange: (s: SaisieChaine[]) => void;
  premier: { modelePremier: string; joursAvant: string }; onPremier: (p: Partial<{ modelePremier: string; joursAvant: string }>) => void;
  permis: readonly PermisChaine[]; erreurs: Record<string, string>; erreurDe: (k: string) => React.ReactNode;
  plafond: { plafondMails: number; plafondJours: number } | null;
  /** les réglages des dates d'exemple (`null` : une saisie invalide, pas de dates ni de calendrier) */ exemple: ReglagesExemple | null;
  /** la frise ENREGISTRÉE */ config: ConfigCategories;
  /** le repère de la frise (« Date anniversaire » ; la taxe foncière : « Échéance ») */ repere?: string;
}) {
  const maj = (i: number, s: SaisieChaine): void => onChange(saisies.map((x, j) => (j === i ? ordonnerSaisie(s, config) : x)));
  // la position de départ : la catégorie du premier mail au bord gauche (le mur « Date anniversaire » à sa droite, visible)
  const refDefile = useRef<HTMLDivElement>(null);
  const premiereCategorie = saisies[0]?.etapes[0]?.categorie ?? '';
  useEffect(() => {
    const el = refDefile.current;
    const bloc = el?.querySelector(`[data-categorie-relance="${premiereCategorie}"]`) as HTMLElement | null;
    if (el !== null && bloc !== null) el.scrollLeft = Math.max(0, bloc.offsetLeft - 8);
  }, [premiereCategorie]);
  const cats = categoriesDansLOrdre(config);
  const iMur = cats.findIndex((c) => coteCategorie(config, c.id) === 'apres');
  const date = exemple !== null ? dateDeLExemple(exemple) : '';
  const contexte = saisies.map((s) => {
    const p = permis.find((x) => x.pour === s.pour);
    const cote = coteSelonPermis(p);
    const tous = [...(p?.avant ?? []), ...(p?.apres ?? [])];
    const libelle = (m: string): string => tous.find((x) => x.cle === m)?.libelle ?? m;
    const ch = chaineDeLaSaisie(s, premier);
    const sansErreur = !Object.keys(erreurs).some((x) => x.startsWith(`chaine.${s.pour}`)) && Number.isFinite(ch.etapes[0]?.delaiJours);
    const dates = exemple !== null && Number.isFinite(ch.etapes[0]?.delaiJours) && ch.etapes.every((e) => Number.isFinite(e.delaiJours)) ? datesExemple(ch, date, exemple, cote) : null;
    return { s, p, cote, libelle, ch, sansErreur, dates };
  });
  // les mails dont la catégorie n'est plus dans la frise enregistrée : un bloc à part, en rouge
  const orphelines = [...new Set(saisies.flatMap((s) => s.etapes.filter((e, k) => k > 0 && !cats.some((c) => c.id === e.categorie)).map((e) => e.categorie)))];
  const piste = (i: number, categorie: string, coteBloc: CoteEtape | null) => {
    const { s, p, dates } = contexte[i];
    const n = s.etapes.length;
    const ici = s.etapes.map((e, k) => ({ e, k })).filter(({ e }) => e.categorie === categorie);
    const iApres = s.etapes.findIndex((e, k) => k > 0 && coteCategorie(config, e.categorie) === 'apres');
    const options = (k: number) => {
      const avant = (p?.avant ?? []).map((x) => ({ id: x.cle, libelle: x.libelle, pastille: pastilleDeCategorie('rappel') }));
      const apres = (p?.apres ?? []).map((x) => ({ id: x.cle, libelle: x.libelle, pastille: pastilleDeCategorie('urgence') }));
      return k === 0 || coteBloc === 'avant' ? avant : coteBloc === 'apres' ? apres : [...avant, ...apres];
    };
    const setEtape = (k: number, y: Partial<SaisieChaine['etapes'][number]>): void => maj(i, { ...s, etapes: s.etapes.map((e, j) => (j === k ? { ...e, ...y } : e)) });
    const ajouter = (): void => {
      const cote = coteBloc ?? 'avant';
      const libres = (cote === 'apres' ? p?.apres ?? [] : p?.avant ?? []).filter((x) => !s.etapes.some((e, k) => (k === 0 ? premier.modelePremier : e.modele) === x.cle));
      const neuf = { modele: libres[0]?.cle ?? '', delaiJours: String(cote === 'apres' && iApres < 0 ? 1 : DELAI_ETAPE_DEFAUT), envois: '1', categorie };
      const suivante = ordonnerSaisie({ ...s, etapes: [...s.etapes, neuf] }, config);
      // le nouveau mail devient le dernier : il reprend le nombre d'envois de l'ancien dernier, qui part une fois
      const kNeuf = suivante.etapes.indexOf(neuf);
      if (kNeuf === suivante.etapes.length - 1 && n > 0) suivante.etapes = suivante.etapes.map((e, k) => (k === n - 1 ? { ...e, envois: '1' } : k === kNeuf ? { ...e, envois: s.etapes[n - 1].envois } : e));
      maj(i, suivante);
    };
    const retirer = (k: number): void => {
      const etapes = s.etapes.filter((_, j) => j !== k);
      // le dernier retiré : le nouveau dernier reprend son nombre d'envois
      maj(i, { ...s, etapes: k === n - 1 && etapes.length > 0 ? etapes.map((e, j) => (j === etapes.length - 1 ? { ...e, envois: s.etapes[k].envois } : e)) : etapes });
    };
    const deplacer = (k: number, d: -1 | 1): void => {
      const t = [...s.etapes]; [t[k], t[k + d]] = [t[k + d], t[k]];
      // le nombre d'envois du dernier reste au dernier
      if (k === n - 1 || k + d === n - 1) { const autre = k === n - 1 ? k + d : k; const a = t[n - 1].envois; t[n - 1] = { ...t[n - 1], envois: t[autre].envois }; t[autre] = { ...t[autre], envois: a }; }
      maj(i, { ...s, etapes: t });
    };
    return (
      <div key={s.pour} className={`chn-piste chn-piste--${s.pour}`} data-piste={`${categorie}.${s.pour}`}>
        <span className={`chn-piste-titre pls-etiquette--${s.pour}`}>{MOT_POUR[s.pour]}</span>
        {ici.length === 0 && <p className="plo-muet chn-vide" data-piste-vide>Aucun envoi dans cette catégorie</p>}
        {ici.map(({ e, k }) => {
          const dernier = k === n - 1;
          const cle = `chaine.${s.pour}.${k}`;
          const modele = k === 0 ? premier.modelePremier : e.modele;
          const memeCat = (j: number): boolean => j > 0 && j < n && s.etapes[j].categorie === categorie;
          const ancrage = k === 0 ? 'jours avant la date' : k === iApres ? 'jours après la date' : 'jours après le mail précédent';
          return (
            <div key={`e-${k}`} className={`chn-mail${erreurs[`${cle}.categorie`] !== undefined || erreurs[`${cle}.modele`] !== undefined ? ' chn-mail--erreur' : ''}`} data-chaine-etape={`${s.pour}.${k}`}>
              <div className="chn-tete"><span className="chn-num" aria-hidden="true">{num(k)}</span>
                {dates !== null && <span className="chn-date" data-date-exemple={`${s.pour}.${k}`}>≈ {jourEnLettres(dates[k])}</span>}
                {k > 0 && <span className="chn-ordre">
                  <button type="button" className="chn-mini" disabled={!memeCat(k - 1)} onClick={() => deplacer(k, -1)} aria-label="Déplacer avant" data-chaine-avant={`${s.pour}.${k}`}>◀</button>
                  <button type="button" className="chn-mini" disabled={!memeCat(k + 1)} onClick={() => deplacer(k, 1)} aria-label="Déplacer après" data-chaine-apres={`${s.pour}.${k}`}>▶</button>
                  <button type="button" className="chn-mini chn-mini--retirer" onClick={() => retirer(k)} aria-label="Retirer ce mail" data-chaine-retirer={`${s.pour}.${k}`}>✕</button>
                </span>}
              </div>
              <div className="pls-champ">Modèle
                <ListeChoix options={options(k)} valeur={modele} vide={null} classe="pls-saisie" libelle={`Mail ${k + 1} — modèle`}
                  onChange={(x) => (k === 0 ? onPremier({ modelePremier: x }) : setEtape(k, { modele: x }))} donnees={{ 'data-reglage': `${cle}.modele` }} />
                {erreurDe(`${cle}.modele`)}</div>
              {k === 0 && <p className="plo-muet chn-note" data-premier-mail>Le premier mail (carte 1){saisies.length > 1 ? ' — commun au locataire et au propriétaire' : ''}.</p>}
              <label className="pls-champ chn-champ">Délai
                <span className="chn-ligne-champ">
                  <ChampNombre className="pls-saisie chn-nombre" decimales={0} inputMode="numeric" value={k === 0 ? premier.joursAvant : e.delaiJours}
                    onChange={(x) => (k === 0 ? onPremier({ joursAvant: x.target.value }) : setEtape(k, { delaiJours: x.target.value }))} data-reglage={`${cle}.delaiJours`} />
                  <span data-ancrage={`${s.pour}.${k}`}>{ancrage}</span></span>
                {k === 0 ? erreurDe('joursAvant') : erreurDe(`${cle}.delaiJours`)}</label>
              {!dernier && <label className="pls-champ chn-champ">Nombre d’envois de ce mail
                <ChampNombre className="pls-saisie chn-nombre" decimales={0} inputMode="numeric" value={e.envois} onChange={(x) => setEtape(k, { envois: x.target.value })} data-reglage={`${cle}.envois`} />
                {erreurDe(`${cle}.envois`)}</label>}
              {dernier && <div className="chn-renvoi" data-chaine-renvoi={s.pour}>
                <label className="pls-champ chn-champ">Renvoyé tous les
                  <span className="chn-ligne-champ"><ChampNombre className="pls-saisie chn-nombre" decimales={0} inputMode="numeric" value={s.renvoiJours}
                    onChange={(x) => maj(i, { ...s, renvoiJours: x.target.value })} data-reglage={`chaine.${s.pour}.renvoiJours`} /> jours</span>
                  {erreurDe(`chaine.${s.pour}.renvoiJours`)}</label>
                {!s.sansLimite && <label className="pls-champ chn-champ"><span className="chn-ligne-champ">
                  <ChampNombre className="pls-saisie chn-nombre" decimales={0} inputMode="numeric" value={e.envois} onChange={(x) => setEtape(k, { envois: x.target.value })} data-reglage={`${cle}.envois`} />
                  <span data-envois-total={s.pour}>{texteEnvoisTotal(e.envois)}</span></span>{erreurDe(`${cle}.envois`)}</label>}
                <label className="pls-case"><input type="checkbox" checked={s.sansLimite} onChange={(x) => maj(i, { ...s, sansLimite: x.target.checked })} data-reglage={`chaine.${s.pour}.sansLimite`} /> sans limite</label>
                {s.sansLimite && plafond !== null && <p className="plo-note" data-phrase-sans-limite>{phraseSansLimite(plafond)}</p>}
              </div>}
              {erreurDe(`${cle}.categorie`)}
            </div>
          );
        })}
        {coteBloc !== null && <button type="button" className="chn-bouton-plus" onClick={ajouter} data-chaine-plus={`${s.pour}.${categorie}`}
          aria-label={`Ajouter un mail au ${MOT_POUR[s.pour].toLowerCase()} dans cette catégorie`} title="Ajouter un mail ici">+</button>}
      </div>
    );
  };
  return (
    <div className="chn" data-chaines>
      <div className="chn-defile" ref={refDefile} data-defile-relances>
        <div className="chn-blocs">
          {cats.map((c, j) => [
            ...(j === iMur && j > 0 ? [<div key="mur" className="chn-mur" data-chaine-mur aria-label={repere}><span>{repere}</span></div>] : []),
            <section key={c.id} className={`chn-categorie cat-teinte--${c.couleur}`} data-categorie-relance={c.id}>
              <h4 className="chn-categorie-nom">{c.nom}</h4>
              {saisies.map((_, i) => piste(i, c.id, coteCategorie(config, c.id)))}
            </section>,
          ])}
          {orphelines.map((id) => (
            <section key={`o-${id}`} className="chn-categorie chn-categorie--orpheline" data-categorie-relance={`hors-frise:${id}`}>
              <h4 className="chn-categorie-nom">Catégorie supprimée de la frise</h4>
              {saisies.map((s, i) => (s.etapes.some((e, k) => k > 0 && e.categorie === id) ? piste(i, id, null) : null))}
            </section>))}
        </div>
      </div>
      <p className="cat-legende-axe chn-legende"><span>← date encore loin</span><span>le temps passe →</span><span>{repere === 'Échéance' ? 'échéance dépassée' : 'date dépassée'} →</span></p>
      {contexte.map(({ s, libelle, ch, sansErreur, cote }) => {
        const cal = exemple !== null && plafond !== null && sansErreur
          ? calendrierRelances(date, { ...exemple, modelePremier: premier.modelePremier, ...plafond }, ch, (m) => cote(m)) : null;
        return (
          <section key={`r-${s.pour}`} className={`chn-resume-bloc chn-ligne--${s.pour}`} data-chaine={s.pour}>
            <h4 className={`chn-titre pls-etiquette--${s.pour}`}>Au {MOT_POUR[s.pour].toLowerCase()}</h4>
            <p className="chn-resume" data-phrase-chaine={s.pour}>{sansErreur && plafond !== null ? phraseChaine(ch, libelle, plafond) : 'Corrigez d’abord les champs signalés.'}</p>
            {cal === null ? <p className="plo-note" data-calendrier="invalide">Exemple : corrigez d’abord les champs signalés.</p> : (
              <div className="pls-calendrier" data-calendrier={`${s.pour}:${date}`}>
                <p className="pls-calendrier-titre"><strong>Exemple pour une date anniversaire au {jourEnLettres(date)}</strong> (sans justificatif reçu ; calcul identique à celui des envois) :</p>
                <ol className="pls-calendrier-liste">
                  {cal.evenements.map((x, j) => {
                    const t = <>{jourEnLettres(x.jour)} — {num(x.etape - 1)} {libelle(x.modele)}{x.envoi > 1 ? ` (renvoi ${x.envoi - 1})` : ''}</>;
                    return <li key={`${x.jour}-${j}`} data-evenement={x.sorte}>{x.sorte === 'plafond' ? <><s>{t}</s> <span className="pls-plafond-atteint">plafond atteint</span></> : t}</li>;
                  })}
                  {cal.tronque && <li className="plo-muet" data-evenement="suite">… et ainsi de suite jusqu’au justificatif (ou au plafond).</li>}
                </ol>
              </div>)}
          </section>
        );
      })}
    </div>
  );
}

export const CSS_CHAINES = `
.chn{display:flex;flex-direction:column;gap:12px}
.chn-defile{position:relative;overflow-x:auto;padding-bottom:6px;scrollbar-width:thin}
.chn-defile::-webkit-scrollbar{height:10px}
.chn-defile::-webkit-scrollbar-thumb{background:var(--color-svv-line-strong);border-radius:6px}
.chn-blocs{--cat-fond:var(--color-svv-line-strong);display:flex;align-items:stretch;gap:8px;width:max-content;min-width:100%}
.chn-categorie{flex:0 0 auto;width:300px;border:1px solid var(--color-svv-line);border-top:6px solid var(--cat-fond);border-radius:12px;background:color-mix(in srgb, var(--cat-fond) 18%, var(--color-svv-surface));padding:8px;display:flex;flex-direction:column;gap:8px}
.chn-categorie--orpheline{border-color:var(--color-svv-red);border-style:dashed}
.chn-categorie-nom{margin:0;font-size:.95rem;font-weight:800;text-align:center}
.chn-piste{border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:6px}
.chn-piste--locataire{background:color-mix(in srgb, var(--color-svv-green) 7%, var(--color-svv-surface));border-left:4px solid var(--color-svv-green)}
.chn-piste--proprietaire{background:color-mix(in srgb, var(--color-svv-red) 6%, var(--color-svv-surface));border-left:4px solid var(--color-svv-red)}
.chn-piste-titre{font-size:.78rem;font-weight:800}
.chn-vide{margin:0;font-size:.8rem}
.chn-mail{border:1px solid var(--color-svv-line);border-radius:10px;background:var(--color-svv-surface);padding:8px;display:flex;flex-direction:column;gap:6px}
.chn-mail--erreur{border-color:var(--color-svv-red);box-shadow:0 0 0 1px var(--color-svv-red)}
.chn-tete{display:flex;align-items:center;justify-content:space-between;gap:6px}
.chn-num{font-size:1.2rem;font-weight:800}
.chn-date{font-size:.8rem;font-weight:700;color:var(--color-svv-muted)}
.chn-ordre{display:flex;gap:4px}
.chn-mini{min-width:32px;min-height:32px;border:1px solid var(--color-svv-line-strong);border-radius:8px;background:transparent;cursor:pointer;font-size:.8rem}
.chn-mini:disabled{opacity:.35;cursor:not-allowed}
.chn-mini--retirer{color:var(--color-svv-red)}
.chn-champ{display:flex;flex-direction:column;gap:2px}
.chn-ligne-champ{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.chn-nombre{flex:0 0 auto;width:4.2rem !important;min-width:4.2rem;text-align:center}
.chn-note{margin:0;font-size:.78rem}
.chn-bouton-plus{align-self:center;min-width:34px;min-height:34px;border-radius:50%;border:1px dashed var(--color-svv-line-strong);background:var(--color-svv-surface);font-weight:800;cursor:pointer}
.chn-mur{flex:0 0 auto;display:flex;align-items:flex-start;padding-top:6px}
.chn-mur span{position:sticky;top:0}
.chn-mur span{writing-mode:vertical-rl;transform:rotate(180deg);background:var(--color-svv-ink);color:var(--color-svv-blanc);font-weight:800;font-size:.72rem;padding:8px 4px;border-radius:6px}
.chn-renvoi{display:flex;flex-direction:column;gap:4px;border-top:1px dashed var(--color-svv-line);padding-top:6px}
.chn-resume-bloc{border:1px solid var(--color-svv-line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:6px}
.chn-ligne--locataire{background:color-mix(in srgb, var(--color-svv-green) 7%, transparent);border-left:4px solid var(--color-svv-green)}
.chn-ligne--proprietaire{background:color-mix(in srgb, var(--color-svv-red) 6%, transparent);border-left:4px solid var(--color-svv-red)}
.chn-titre{margin:0;font-size:.95rem;font-weight:800}
.chn-resume{margin:0;font-weight:600}
`;
