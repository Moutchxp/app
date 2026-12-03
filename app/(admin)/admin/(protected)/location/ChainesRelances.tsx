'use client';

import { useEffect, useRef } from 'react';
import { BORNES_CHAINE, ENVOIS_DERNIERE_DEFAUT, DELAI_ETAPE_DEFAUT, categorieDuPremier, categoriesDansLOrdre, coteCategorie, datesExemple, erreursChaine, erreursRangement,
  phraseChaine, phraseSansLimite, type ChaineRelance, type CoteEtape, type PourChaine } from '../../../../lib/suivis/chainesRelances';
import { calendrierRelances, dateExemple, jourEnLettres } from '../../../../lib/suivis/calendrierRelances';
import type { ConfigCategories } from '../../../../lib/suivis/categoriesSuivi';
import { pastilleDeCategorie } from '../../../../lib/suivis/modelesMail';
import { cleModeleReglage, erreurNombre, type CleSuiviReglable } from '../../../../lib/suivis/reglagesSuivis';
import { ChampNombre } from './ChampNombre';
import { ListeChoix } from './ListeChoix';
import { OeilModele } from './OeilModele';

/**
 * ══ 🔴🔴 LES RELANCES RANGÉES DANS LES CATÉGORIES DE LA FRISE (Arno, 04/12/2026) — la carte « Relances automatiques ». ═══════════════════════════════════
 * Les CATÉGORIES TEMPORELLES de la frise ENREGISTRÉE, dans l'ordre de lecture (le temps qui passe), leurs couleurs, leurs noms, et le mur « Date
 * anniversaire » (« Échéance ») sur TOUTE la hauteur des blocs ; les catégories d'état n'y figurent pas.
 *   · 🔴🔴 UN SUJET = UN SEUL DESTINATAIRE : chaque catégorie a UNE suite de mails. Un suivi à deux destinataires (Entretiens) : chaque mail a un délai et une
 *     date communs et DEUX versions — « Si un locataire est en place à la date anniversaire → au locataire » (trame verte), « Sinon (bien vacant ou locataire
 *     sorti avant la date anniversaire) → au propriétaire » (trame rouge) ; le moteur choisit au moment de chaque envoi. Un seul destinataire : une version ;
 *   · le délai : le 1er mail de la chaîne, X jours AVANT la date anniversaire ; le 1er après le mur, X jours APRÈS la date anniversaire ; les autres, après le
 *     précédent ; la date d'exemple (celle du calendrier) ; le dernier mail : renvoyé tous les [D] jours, « [N] envois au total (le mail + N-1 renvois) » ou
 *     « sans limite » ;
 *   · l'ŒIL « Voir le mail » à côté de chaque modèle et sur chaque ligne de la liste : l'aperçu en lecture seule (valeurs d'exemple signalées) ;
 *   · « + », ◀ ▶, ✕ ; les contrôles en rouge (date hors de la catégorie, mauvais côté du mur, doublon, délai) ; brouillon jusqu'au « Enregistrer » du pied.
 */
export interface SaisieChaine {
  pour: PourChaine;
  etapes: { modele: string; delaiJours: string; envois: string; categorie: string; /** une suite commune : la version « propriétaire » */ modeleProprietaire: string }[];
  renvoiJours: string; sansLimite: boolean;
}
export interface PermisChaine { pour: 'locataire' | 'proprietaire'; avant: { cle: string; libelle: string }[]; apres: { cle: string; libelle: string }[] }
/** Les réglages du calcul des dates d'exemple (la carte 1). */
export interface ReglagesExemple { joursAvant: number; reportJourOuvre: boolean; heureDebut: number; heureFin: number; mmjj: string }

export const versSaisieChaine = (ch: ChaineRelance): SaisieChaine => ({
  pour: ch.pour, renvoiJours: String(ch.renvoiJours), sansLimite: ch.etapes[ch.etapes.length - 1]?.envois === null,
  etapes: ch.etapes.map((e) => ({ modele: e.modele, delaiJours: String(e.delaiJours), envois: e.envois === null ? String(ENVOIS_DERNIERE_DEFAUT) : String(e.envois), categorie: e.categorie ?? '',
    modeleProprietaire: ch.pour === 'commun' ? e.modeleProprietaire ?? e.modele : '' })),
});
const nombreOuNaN = (t: string): number => (/^\s*\d+\s*$/.test(t) ? Number(t) : Number.NaN);
/** La saisie d'une chaîne, lue (la 1re étape : le premier mail de la carte 1, la même base pour les deux versions). PUR. */
export function chaineDeLaSaisie(s: SaisieChaine, premier: { modelePremier: string; joursAvant: string }): ChaineRelance {
  const n = s.etapes.length;
  return { pour: s.pour, renvoiJours: nombreOuNaN(s.renvoiJours),
    etapes: s.etapes.map((e, k) => ({ modele: k === 0 ? premier.modelePremier : e.modele, delaiJours: nombreOuNaN(k === 0 ? premier.joursAvant : e.delaiJours),
      envois: k === n - 1 && s.sansLimite ? null : nombreOuNaN(e.envois), ...(e.categorie !== '' ? { categorie: e.categorie } : {}),
      ...(s.pour === 'commun' ? { modeleProprietaire: k === 0 ? premier.modelePremier : (e.modeleProprietaire || e.modele) } : {}) })) };
}
/** Le côté d'un modèle d'après les modèles permis (la catégorie, côté serveur). PUR. */
export const coteSelonPermis = (p: PermisChaine | undefined) => (m: string): CoteEtape => (p?.apres.some((x) => x.cle === m) === true ? 'apres' : 'avant');
/** Les modèles permis de la version « locataire » (ou du seul destinataire) et de la version « propriétaire » d'une suite. PUR. */
const permisDe = (s: { pour: PourChaine }, permis: readonly PermisChaine[]): { p: PermisChaine | undefined; pP: PermisChaine | undefined } => ({
  p: permis.find((x) => x.pour === (s.pour === 'commun' ? 'locataire' : s.pour)),
  pP: s.pour === 'commun' ? permis.find((x) => x.pour === 'proprietaire') : undefined,
});
/** La date d'exemple (la même que le calendrier). PUR. */
export const dateDeLExemple = (r: ReglagesExemple): string => dateExemple(new Date().toISOString().slice(0, 10), r.mmjj);

/**
 * Les erreurs des chaînes de la saisie, sous le champ : les nombres comme tous les champs de l'onglet ; les modèles (doublon, ordre, la version
 * « propriétaire ») par `erreursChaine` ; le RANGEMENT (date hors de la catégorie, mauvais côté du mur) par `erreursRangement`, contre la frise ENREGISTRÉE. PUR.
 */
export function erreursDesChaines(saisies: readonly SaisieChaine[], premier: { modelePremier: string; joursAvant: string }, permis: readonly PermisChaine[],
  config: ConfigCategories | null = null, exemple: ReglagesExemple | null = null, laDate = 'la date anniversaire'): Record<string, string> {
  const e: Record<string, string> = {};
  for (const s of saisies) {
    const { p, pP } = permisDe(s, permis);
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
      { avant: p.avant.map((x) => x.cle), apres: p.apres.map((x) => x.cle) }, coteSelonPermis(p),
      pP === undefined ? undefined : { permis: { avant: pP.avant.map((x) => x.cle), apres: pP.apres.map((x) => x.cle) }, cote: coteSelonPermis(pP) });
    for (const [k, t] of Object.entries(regles)) if (e[k] === undefined) e[k] = t;
    const lisible = Object.keys(e).every((k) => !k.startsWith(`${base}.`) || k.endsWith('.modele') || k.endsWith('.modeleProprietaire') || k.endsWith('.categorie'))
      && Number.isFinite(ch.etapes[0]?.delaiJours);
    if (config !== null && exemple !== null && lisible) {
      for (const [k, t] of Object.entries(erreursRangement(ch, config, dateDeLExemple(exemple), exemple, coteSelonPermis(p), jourEnLettres, laDate))) if (e[k] === undefined) e[k] = t;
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
/** Les deux conditions d'une suite commune (le choix du destinataire au moment de l'envoi). */
export const CONDITION_LOCATAIRE = 'Si un locataire est en place à la date anniversaire → au locataire';
export const CONDITION_PROPRIETAIRE = 'Sinon (bien vacant ou locataire sorti avant la date anniversaire) → au propriétaire';

const NUM = '①②③④⑤⑥⑦⑧⑨⑩';
const num = (k: number): string => NUM[k] ?? `${k + 1}.`;
const MOT_POUR: Record<PourChaine, string> = { locataire: 'Au locataire', proprietaire: 'Au propriétaire', commun: 'Au locataire ou au propriétaire' };

export function ChainesRelances({ suivi, saisies, onChange, premier, onPremier, permis, erreurs, erreurDe, plafond, exemple, config, repere = 'Date anniversaire' }: {
  /** le suivi (l'aperçu des modèles, l'œil) */ suivi: CleSuiviReglable;
  saisies: readonly SaisieChaine[]; onChange: (s: SaisieChaine[]) => void;
  premier: { modelePremier: string; joursAvant: string }; onPremier: (p: Partial<{ modelePremier: string; joursAvant: string }>) => void;
  permis: readonly PermisChaine[]; erreurs: Record<string, string>; erreurDe: (k: string) => React.ReactNode;
  plafond: { plafondMails: number; plafondJours: number } | null;
  /** les réglages des dates d'exemple (`null` : une saisie invalide, pas de dates ni de calendrier) */ exemple: ReglagesExemple | null;
  /** la frise ENREGISTRÉE */ config: ConfigCategories;
  /** le repère de la frise (« Date anniversaire » ; la taxe foncière : « Échéance ») */ repere?: string;
}) {
  const laDate = repere === 'Échéance' ? 'l’échéance' : 'la date anniversaire';
  const maj = (i: number, s: SaisieChaine): void => onChange(saisies.map((x, j) => (j === i ? ordonnerSaisie(s, config) : x)));
  const cats = categoriesDansLOrdre(config);
  const iMur = cats.findIndex((c) => coteCategorie(config, c.id) === 'apres');
  const date = exemple !== null ? dateDeLExemple(exemple) : '';
  // la position de départ : la catégorie du premier mail au bord gauche (le mur à sa droite, visible)
  const refDefile = useRef<HTMLDivElement>(null);
  const premiereCategorie = saisies[0]?.etapes[0]?.categorie ?? '';
  useEffect(() => {
    const el = refDefile.current;
    const bloc = el?.querySelector(`[data-categorie-relance="${premiereCategorie}"]`) as HTMLElement | null;
    if (el !== null && bloc !== null) el.scrollLeft = Math.max(0, bloc.offsetLeft - 8);
  }, [premiereCategorie]);
  const contexte = saisies.map((s) => {
    const { p, pP } = permisDe(s, permis);
    const cote = coteSelonPermis(p);
    const tous = [...(p?.avant ?? []), ...(p?.apres ?? [])];
    const tousP = [...(pP?.avant ?? []), ...(pP?.apres ?? [])];
    const libelle = (m: string): string => tous.find((x) => x.cle === m)?.libelle ?? m;
    const libelleP = (m: string): string => tousP.find((x) => x.cle === m)?.libelle ?? m;
    const ch = chaineDeLaSaisie(s, premier);
    const sansErreur = !Object.keys(erreurs).some((x) => x.startsWith(`chaine.${s.pour}`)) && Number.isFinite(ch.etapes[0]?.delaiJours);
    const dates = exemple !== null && ch.etapes.every((e) => Number.isFinite(e.delaiJours)) ? datesExemple(ch, date, exemple, cote) : null;
    return { s, p, pP, cote, libelle, libelleP, ch, sansErreur, dates };
  });
  const orphelines = [...new Set(saisies.flatMap((s) => s.etapes.filter((e, k) => k > 0 && !cats.some((c) => c.id === e.categorie)).map((e) => e.categorie)))];
  /** la liste d'un modèle : les modèles du bon côté, l'œil sur chaque ligne */
  const options = (pm: PermisChaine | undefined, coteBloc: CoteEtape | null, k: number, pour: 'locataire' | 'proprietaire') => {
    const avant = (pm?.avant ?? []).map((x) => ({ id: x.cle, libelle: x.libelle, pastille: pastilleDeCategorie('rappel'), destinataire: pour }));
    const apres = (pm?.apres ?? []).map((x) => ({ id: x.cle, libelle: x.libelle, pastille: pastilleDeCategorie('urgence'), destinataire: pour }));
    return k === 0 || coteBloc === 'avant' ? avant : coteBloc === 'apres' ? apres : [...avant, ...apres];
  };
  const oeil = (pour: 'locataire' | 'proprietaire') => (id: string) => <OeilModele suivi={suivi} cle={cleModeleReglage(suivi, id, pour)} pour={pour} date={date} />;
  const suite = (i: number, categorie: string, coteBloc: CoteEtape | null) => {
    const { s, p, pP, dates } = contexte[i];
    const commun = s.pour === 'commun';
    const pourSeul: 'locataire' | 'proprietaire' = s.pour === 'proprietaire' ? 'proprietaire' : 'locataire';
    const n = s.etapes.length;
    const ici = s.etapes.map((e, k) => ({ e, k })).filter(({ e }) => e.categorie === categorie);
    const iApres = s.etapes.findIndex((e, k) => k > 0 && coteCategorie(config, e.categorie) === 'apres');
    const setEtape = (k: number, y: Partial<SaisieChaine['etapes'][number]>): void => maj(i, { ...s, etapes: s.etapes.map((e, j) => (j === k ? { ...e, ...y } : e)) });
    const ajouter = (): void => {
      const cote = coteBloc ?? 'avant';
      const libres = (cote === 'apres' ? p?.apres ?? [] : p?.avant ?? []).filter((x) => !s.etapes.some((e, k) => (k === 0 ? premier.modelePremier : e.modele) === x.cle));
      const m = libres[0]?.cle ?? '';
      const neuf = { modele: m, delaiJours: String(cote === 'apres' && iApres < 0 ? 1 : DELAI_ETAPE_DEFAUT), envois: '1', categorie, modeleProprietaire: commun ? m : '' };
      const suivante = ordonnerSaisie({ ...s, etapes: [...s.etapes, neuf] }, config);
      const kNeuf = suivante.etapes.indexOf(neuf);
      if (kNeuf === suivante.etapes.length - 1 && n > 0) suivante.etapes = suivante.etapes.map((e, k) => (k === n - 1 ? { ...e, envois: '1' } : k === kNeuf ? { ...e, envois: s.etapes[n - 1].envois } : e));
      maj(i, suivante);
    };
    const retirer = (k: number): void => {
      const etapes = s.etapes.filter((_, j) => j !== k);
      maj(i, { ...s, etapes: k === n - 1 && etapes.length > 0 ? etapes.map((e, j) => (j === etapes.length - 1 ? { ...e, envois: s.etapes[k].envois } : e)) : etapes });
    };
    const deplacer = (k: number, d: -1 | 1): void => {
      const t = [...s.etapes]; [t[k], t[k + d]] = [t[k + d], t[k]];
      if (k === n - 1 || k + d === n - 1) { const autre = k === n - 1 ? k + d : k; const a = t[n - 1].envois; t[n - 1] = { ...t[n - 1], envois: t[autre].envois }; t[autre] = { ...t[autre], envois: a }; }
      maj(i, { ...s, etapes: t });
    };
    return (
      <div key={s.pour} className={`chn-suite${commun ? '' : ` chn-suite--${pourSeul}`}`} data-suite={`${categorie}.${s.pour}`}>
        {!commun && <span className={`chn-piste-titre pls-etiquette--${pourSeul}`}>{MOT_POUR[s.pour]}</span>}
        {ici.length === 0 && <p className="plo-muet chn-vide" data-piste-vide>Aucun envoi dans cette catégorie</p>}
        {ici.map(({ e, k }) => {
          const dernier = k === n - 1;
          const cle = `chaine.${s.pour}.${k}`;
          const modele = k === 0 ? premier.modelePremier : e.modele;
          const memeCat = (j: number): boolean => j > 0 && j < n && s.etapes[j].categorie === categorie;
          const ancrage = k === 0 ? `jours avant ${laDate}` : k === iApres ? `jours après ${laDate}` : 'jours après le mail précédent';
          const choixModele = (pour: 'locataire' | 'proprietaire', pm: PermisChaine | undefined, valeur: string, champ: 'modele' | 'modeleProprietaire') => (
            <div className="chn-modele-ligne">
              <div className="chn-modele-liste">
                <ListeChoix options={options(pm, coteBloc, k, pour)} valeur={valeur} vide={null} classe="pls-saisie" libelle={`Mail ${k + 1} — modèle ${pour === 'proprietaire' ? 'propriétaire' : 'locataire'}`}
                  multiligne largeurMenuMin={420} actionOption={oeil(pour)}
                  onChange={(x) => (k === 0 ? onPremier({ modelePremier: x }) : setEtape(k, champ === 'modele' ? { modele: x } : { modeleProprietaire: x }))}
                  donnees={{ 'data-reglage': `${cle}.${champ}` }} />
              </div>
              <OeilModele suivi={suivi} cle={cleModeleReglage(suivi, valeur, pour)} pour={pour} date={date} />
            </div>
          );
          return (
            <div key={`e-${k}`} className={`chn-mail${erreurs[`${cle}.categorie`] !== undefined || erreurs[`${cle}.modele`] !== undefined || erreurs[`${cle}.modeleProprietaire`] !== undefined ? ' chn-mail--erreur' : ''}`}
              data-chaine-etape={`${s.pour}.${k}`}>
              <div className="chn-tete"><span className="chn-num" aria-hidden="true">{num(k)}</span>
                {dates !== null && <span className="chn-date" data-date-exemple={`${s.pour}.${k}`}>≈ {jourEnLettres(dates[k])}</span>}
                {k > 0 && <span className="chn-ordre">
                  <button type="button" className="chn-mini" disabled={!memeCat(k - 1)} onClick={() => deplacer(k, -1)} aria-label="Déplacer avant" data-chaine-avant={`${s.pour}.${k}`}>◀</button>
                  <button type="button" className="chn-mini" disabled={!memeCat(k + 1)} onClick={() => deplacer(k, 1)} aria-label="Déplacer après" data-chaine-apres={`${s.pour}.${k}`}>▶</button>
                  <button type="button" className="chn-mini chn-mini--retirer" onClick={() => retirer(k)} aria-label="Retirer ce mail" data-chaine-retirer={`${s.pour}.${k}`}>✕</button>
                </span>}
              </div>
              {commun ? <>
                <div className="chn-version chn-version--locataire" data-version={`${s.pour}.${k}.locataire`}>
                  <span className="chn-condition">{CONDITION_LOCATAIRE}</span>
                  {choixModele('locataire', p, modele, 'modele')}{erreurDe(`${cle}.modele`)}
                </div>
                <div className="chn-version chn-version--proprietaire" data-version={`${s.pour}.${k}.proprietaire`}>
                  <span className="chn-condition">{CONDITION_PROPRIETAIRE}</span>
                  {k === 0
                    ? <div className="chn-modele-ligne"><span className="chn-modele-fixe" data-modele-fixe>{contexte[i].libelleP(modele)}</span>
                      <OeilModele suivi={suivi} cle={cleModeleReglage(suivi, modele, 'proprietaire')} pour="proprietaire" date={date} /></div>
                    : choixModele('proprietaire', pP, e.modeleProprietaire || e.modele, 'modeleProprietaire')}
                  {erreurDe(`${cle}.modeleProprietaire`)}
                </div>
              </> : <div className="pls-champ">Modèle{choixModele(pourSeul, p, modele, 'modele')}{erreurDe(`${cle}.modele`)}</div>}
              {k === 0 && <p className="plo-muet chn-note" data-premier-mail>Le premier mail (carte 1){commun ? ' : la version propriétaire du même modèle' : ''}.</p>}
              <label className="pls-champ chn-champ">Délai{commun ? ' (commun)' : ''}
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
          aria-label="Ajouter un mail dans cette catégorie" title="Ajouter un mail ici">+</button>}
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
              {saisies.map((_, i) => suite(i, c.id, coteCategorie(config, c.id)))}
            </section>,
          ])}
          {orphelines.map((id) => (
            <section key={`o-${id}`} className="chn-categorie chn-categorie--orpheline" data-categorie-relance={`hors-frise:${id}`}>
              <h4 className="chn-categorie-nom">Catégorie supprimée de la frise</h4>
              {saisies.map((s, i) => (s.etapes.some((e, k) => k > 0 && e.categorie === id) ? suite(i, id, null) : null))}
            </section>))}
        </div>
      </div>
      <p className="cat-legende-axe chn-legende"><span>← date encore loin</span><span>le temps passe →</span><span>{repere === 'Échéance' ? 'échéance dépassée' : 'date anniversaire dépassée'} →</span></p>
      {contexte.map(({ s, libelle, libelleP, ch, sansErreur, cote }) => {
        const cal = exemple !== null && plafond !== null && sansErreur
          ? calendrierRelances(date, { ...exemple, modelePremier: premier.modelePremier, ...plafond }, ch, (m) => cote(m)) : null;
        const nom = (m: string, k: number): string => (s.pour === 'commun' ? `${libelle(m)} (propriétaire : ${libelleP(ch.etapes[k]?.modeleProprietaire ?? m)})` : libelle(m));
        return (
          <section key={`r-${s.pour}`} className={`chn-resume-bloc${s.pour === 'commun' ? '' : ` chn-ligne--${s.pour}`}`} data-chaine={s.pour}>
            <h4 className="chn-titre">{MOT_POUR[s.pour]}</h4>
            {s.pour === 'commun' && <p className="plo-muet chn-note">Au moment de chaque envoi : au locataire s’il est en place à la date anniversaire, sinon au propriétaire — jamais les deux pour un même dossier.</p>}
            <p className="chn-resume" data-phrase-chaine={s.pour}>{sansErreur && plafond !== null ? phraseChaine(ch, libelle, plafond) : 'Corrigez d’abord les champs signalés.'}</p>
            {cal === null ? <p className="plo-note" data-calendrier="invalide">Exemple : corrigez d’abord les champs signalés.</p> : (
              <div className="pls-calendrier" data-calendrier={`${s.pour}:${date}`}>
                <p className="pls-calendrier-titre"><strong>Exemple pour {repere === 'Échéance' ? 'une échéance' : 'une date anniversaire'} au {jourEnLettres(date)}</strong> (sans justificatif reçu ; calcul identique à celui des envois) :</p>
                <ol className="pls-calendrier-liste">
                  {cal.evenements.map((x, j) => {
                    const t = <>{jourEnLettres(x.jour)} — {num(x.etape - 1)} {nom(x.modele, x.etape - 1)}{x.envoi > 1 ? ` (renvoi ${x.envoi - 1})` : ''}</>;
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
.chn-categorie{flex:0 0 auto;width:340px;min-width:0;border:1px solid var(--color-svv-line);border-top:6px solid var(--cat-fond);border-radius:12px;background:color-mix(in srgb, var(--cat-fond) 18%, var(--color-svv-surface));padding:8px;display:flex;flex-direction:column;gap:8px}
.chn-categorie--orpheline{border-color:var(--color-svv-red);border-style:dashed}
.chn-categorie-nom{margin:0;font-size:.95rem;font-weight:800;text-align:center;overflow-wrap:anywhere}
.chn-suite{border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:6px;min-width:0}
.chn-suite--locataire{background:color-mix(in srgb, var(--color-svv-green) 7%, var(--color-svv-surface));border-left:4px solid var(--color-svv-green)}
.chn-suite--proprietaire{background:color-mix(in srgb, var(--color-svv-red) 6%, var(--color-svv-surface));border-left:4px solid var(--color-svv-red)}
.chn-piste-titre{font-size:.78rem;font-weight:800}
.chn-vide{margin:0;font-size:.8rem}
.chn-mail{border:1px solid var(--color-svv-line);border-radius:10px;background:var(--color-svv-surface);padding:8px;display:flex;flex-direction:column;gap:6px;min-width:0}
.chn-mail--erreur{border-color:var(--color-svv-red);box-shadow:0 0 0 1px var(--color-svv-red)}
.chn-version{border-radius:8px;padding:6px;display:flex;flex-direction:column;gap:4px;min-width:0}
.chn-version--locataire{background:color-mix(in srgb, var(--color-svv-green) 8%, var(--color-svv-surface));border-left:4px solid var(--color-svv-green)}
.chn-version--proprietaire{background:color-mix(in srgb, var(--color-svv-red) 7%, var(--color-svv-surface));border-left:4px solid var(--color-svv-red)}
.chn-condition{font-size:.76rem;font-weight:700;line-height:1.3;overflow-wrap:anywhere}
.chn-modele-ligne{display:flex;align-items:flex-start;gap:6px;min-width:0}
.chn-modele-liste{flex:1 1 auto;min-width:0}
.chn-modele-fixe{flex:1 1 auto;min-width:0;padding:8px 10px;border:1px dashed var(--color-svv-line-strong);border-radius:10px;font-size:.9rem;overflow-wrap:anywhere}
.chn-tete{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.chn-num{font-size:1.2rem;font-weight:800}
.chn-date{font-size:.8rem;font-weight:700;color:var(--color-svv-muted)}
.chn-ordre{display:flex;gap:4px}
.chn-mini{min-width:32px;min-height:32px;border:1px solid var(--color-svv-line-strong);border-radius:8px;background:transparent;color:var(--color-svv-ink);cursor:pointer;font-size:.8rem}
.chn-mini:disabled{opacity:.35;cursor:not-allowed}
.chn-mini--retirer{color:var(--color-svv-red)}
.chn-champ{display:flex;flex-direction:column;gap:2px;min-width:0}
.chn-ligne-champ{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.chn-nombre{flex:0 0 auto;width:4.2rem !important;min-width:4.2rem;text-align:center}
.chn-note{margin:0;font-size:.78rem}
.chn-bouton-plus{align-self:center;min-width:34px;min-height:34px;border-radius:50%;border:1px dashed var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);font-weight:800;cursor:pointer}
/* 🔴 (Arno, 04/12/2026) le mur sur TOUTE la hauteur des blocs, quelle que soit celle de leur contenu */
.chn-mur{flex:0 0 auto;display:flex;align-items:stretch;align-self:stretch}
.chn-mur span{display:flex;align-items:center;justify-content:center;writing-mode:vertical-rl;transform:rotate(180deg);background:var(--color-svv-ink);color:var(--color-svv-surface);font-weight:800;font-size:.72rem;padding:8px 4px;border-radius:6px}
.chn-renvoi{display:flex;flex-direction:column;gap:4px;border-top:1px dashed var(--color-svv-line);padding-top:6px}
.chn-resume-bloc{border:1px solid var(--color-svv-line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:6px}
.chn-ligne--locataire{background:color-mix(in srgb, var(--color-svv-green) 7%, transparent);border-left:4px solid var(--color-svv-green)}
.chn-ligne--proprietaire{background:color-mix(in srgb, var(--color-svv-red) 6%, transparent);border-left:4px solid var(--color-svv-red)}
.chn-titre{margin:0;font-size:.95rem;font-weight:800}
.chn-resume{margin:0;font-weight:600}
`;
