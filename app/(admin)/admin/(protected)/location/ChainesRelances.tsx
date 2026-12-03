'use client';

import { BORNES_CHAINE, ENVOIS_DERNIERE_DEFAUT, DELAI_ETAPE_DEFAUT, erreursChaine, phraseChaine, phraseSansLimite, type ChaineRelance, type CoteEtape, type PourChaine } from '../../../../lib/suivis/chainesRelances';
import { calendrierRelances, dateExemple, jourEnLettres } from '../../../../lib/suivis/calendrierRelances';
import { pastilleDeCategorie } from '../../../../lib/suivis/modelesMail';
import { erreurNombre } from '../../../../lib/suivis/reglagesSuivis';
import { ChampNombre } from './ChampNombre';
import { ListeChoix } from './ListeChoix';

/**
 * ══ 🔴🔴 LA CHAÎNE D'ESCALADE, DESSINÉE (Arno, 04/12/2026) — la carte « Relances automatiques », à la place des blocs « Après … ». ═════════════════════════
 * Une ligne par type de destinataire (trame verte = locataire, rouge = propriétaire, comme les modèles) : les étapes reliées par des flèches, le mur « Date
 * anniversaire » entre la dernière étape « avant » et la première « après » ; chaque étape : son modèle, son délai, son nombre d'envois ; « + » entre les étapes,
 * ◀ ▶ pour l'ordre, ✕ pour retirer (jamais la 1re : c'est le premier mail de la carte 1, dont elle reprend le modèle et le délai) ; la dernière : « Renvoyer ce
 * mail tous les [D] jours », « [N] fois » ou « sans limite ». Sous chaque chaîne : sa phrase-résumé et son calendrier d'exemple (le calcul du moteur).
 * Brouillon jusqu'au bouton « Enregistrer » du bas de la fenêtre.
 */
export interface SaisieChaine { pour: PourChaine; etapes: { modele: string; delaiJours: string; envois: string }[]; renvoiJours: string; sansLimite: boolean }
export interface PermisChaine { pour: PourChaine; avant: { cle: string; libelle: string }[]; apres: { cle: string; libelle: string }[] }

export const versSaisieChaine = (ch: ChaineRelance): SaisieChaine => ({
  pour: ch.pour, renvoiJours: String(ch.renvoiJours), sansLimite: ch.etapes[ch.etapes.length - 1]?.envois === null,
  etapes: ch.etapes.map((e) => ({ modele: e.modele, delaiJours: String(e.delaiJours), envois: e.envois === null ? String(ENVOIS_DERNIERE_DEFAUT) : String(e.envois) })),
});
const nombreOuNaN = (t: string): number => (/^\s*\d+\s*$/.test(t) ? Number(t) : Number.NaN);
/** La saisie d'une chaîne, lue (la 1re étape : le premier mail de la carte 1). PUR. */
export function chaineDeLaSaisie(s: SaisieChaine, premier: { modelePremier: string; joursAvant: string }): ChaineRelance {
  const n = s.etapes.length;
  return { pour: s.pour, renvoiJours: nombreOuNaN(s.renvoiJours),
    etapes: s.etapes.map((e, k) => ({ modele: k === 0 ? premier.modelePremier : e.modele, delaiJours: nombreOuNaN(k === 0 ? premier.joursAvant : e.delaiJours),
      envois: k === n - 1 && s.sansLimite ? null : nombreOuNaN(e.envois) })) };
}
/** Le côté d'un modèle d'après les modèles permis (la catégorie, côté serveur). PUR. */
export const coteSelonPermis = (p: PermisChaine | undefined) => (m: string): CoteEtape => (p?.apres.some((x) => x.cle === m) === true ? 'apres' : 'avant');
/**
 * Les erreurs des chaînes de la saisie, sous le champ : les nombres comme tous les champs de l'onglet (« Valeur obligatoire. », « Entre 1 et 20. ») ; les
 * modèles (doublon, ordre avant/après la date) par la règle commune `erreursChaine`. Le délai de la 1re étape est `joursAvant` (carte 1). PUR.
 */
export function erreursDesChaines(saisies: readonly SaisieChaine[], premier: { modelePremier: string; joursAvant: string }, permis: readonly PermisChaine[]): Record<string, string> {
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
  }
  return e;
}

const MOT_POUR: Record<PourChaine, string> = { locataire: 'Au locataire', proprietaire: 'Au propriétaire' };
const NUM = '①②③④⑤⑥⑦⑧⑨⑩';
const num = (k: number): string => NUM[k] ?? `${k + 1}.`;

export function ChainesRelances({ saisies, onChange, premier, onPremier, permis, erreurs, erreurDe, plafond, calendrier }: {
  saisies: readonly SaisieChaine[]; onChange: (s: SaisieChaine[]) => void;
  premier: { modelePremier: string; joursAvant: string }; onPremier: (p: Partial<{ modelePremier: string; joursAvant: string }>) => void;
  permis: readonly PermisChaine[]; erreurs: Record<string, string>; erreurDe: (k: string) => React.ReactNode;
  plafond: { plafondMails: number; plafondJours: number } | null;
  /** les réglages du calendrier d'exemple (`null` : une saisie invalide, pas de calendrier) */
  calendrier: { joursAvant: number; reportJourOuvre: boolean; heureDebut: number; heureFin: number; mmjj: string } | null;
}) {
  const maj = (i: number, s: SaisieChaine): void => onChange(saisies.map((x, j) => (j === i ? s : x)));
  return (
    <div className="chn" data-chaines>
      {saisies.map((s, i) => {
        const p = permis.find((x) => x.pour === s.pour);
        const cote = coteSelonPermis(p);
        const tous = [...(p?.avant ?? []), ...(p?.apres ?? [])];
        const libelle = (m: string): string => tous.find((x) => x.cle === m)?.libelle ?? m;
        const options = (k: number) => [...(p?.avant ?? []).map((x) => ({ id: x.cle, libelle: x.libelle, pastille: pastilleDeCategorie('rappel') })),
          ...(k === 0 ? [] : (p?.apres ?? []).map((x) => ({ id: x.cle, libelle: x.libelle, pastille: pastilleDeCategorie('urgence') })))];
        const modeleDe = (k: number): string => (k === 0 ? premier.modelePremier : s.etapes[k].modele);
        const etapes = s.etapes.map((e, k) => ({ ...e, modele: modeleDe(k) }));
        const n = etapes.length;
        const premierApres = etapes.findIndex((e) => cote(e.modele) === 'apres');
        const setEtape = (k: number, y: Partial<SaisieChaine['etapes'][number]>): void => maj(i, { ...s, etapes: s.etapes.map((e, j) => (j === k ? { ...e, ...y } : e)) });
        const inserer = (k: number): void => {
          // le modèle proposé : le premier permis pas encore dans la chaîne, du côté de la place (avant le mur : « avant »)
          const apresLeMur = premierApres >= 0 && k > premierApres;
          const libres = (apresLeMur ? p?.apres ?? [] : [...(p?.avant ?? []), ...(p?.apres ?? [])]).filter((x) => !etapes.some((e) => e.modele === x.cle));
          const m = libres[0]?.cle ?? '';
          maj(i, { ...s, etapes: [...s.etapes.slice(0, k), { modele: m, delaiJours: String(DELAI_ETAPE_DEFAUT), envois: '1' }, ...s.etapes.slice(k)] });
        };
        const retirer = (k: number): void => maj(i, { ...s, etapes: s.etapes.filter((_, j) => j !== k) });
        const deplacer = (k: number, d: -1 | 1): void => {
          const t = [...s.etapes]; [t[k], t[k + d]] = [t[k + d], t[k]];
          maj(i, { ...s, etapes: t });
        };
        const ch = chaineDeLaSaisie(s, premier);
        const sansErreur = !Object.keys(erreurs).some((x) => x.startsWith(`chaine.${s.pour}`)) && Number.isFinite(ch.etapes[0]?.delaiJours);
        const cal = calendrier !== null && plafond !== null && sansErreur
          ? calendrierRelances(dateExemple(new Date().toISOString().slice(0, 10), calendrier.mmjj), { ...calendrier, modelePremier: premier.modelePremier, ...plafond }, ch, (m) => cote(m))
          : null;
        const date = calendrier !== null ? dateExemple(new Date().toISOString().slice(0, 10), calendrier.mmjj) : '';
        const plus = (k: number) => <li className="chn-plus" key={`plus-${k}`}><button type="button" className="chn-bouton-plus" onClick={() => inserer(k)} data-chaine-plus={`${s.pour}.${k}`}
          aria-label={`Insérer une étape à la place ${k + 1}`} title="Insérer une étape ici">+</button></li>;
        return (
          <section key={s.pour} className={`chn-ligne chn-ligne--${s.pour}`} data-chaine={s.pour}>
            <h4 className={`chn-titre pls-etiquette--${s.pour}`}>{MOT_POUR[s.pour]}</h4>
            <div className="chn-defile">
              <ol className="chn-etapes">
                {etapes.map((e, k) => {
                  const dernier = k === n - 1;
                  const cle = `chaine.${s.pour}.${k}`;
                  return [
                    ...(k > 0 ? [plus(k)] : []),
                    ...(k === premierApres && k > 0 ? [<li key={`mur-${k}`} className="chn-mur" data-chaine-mur aria-label="Date anniversaire"><span>Date anniversaire</span></li>] : []),
                    <li key={`e-${k}`} className={`chn-etape chn-etape--${cote(e.modele)}`} data-chaine-etape={`${s.pour}.${k}`}>
                      <div className="chn-tete"><span className="chn-num" aria-hidden="true">{num(k)}</span>
                        {k > 0 && <span className="chn-ordre">
                          <button type="button" className="chn-mini" disabled={k <= 1} onClick={() => deplacer(k, -1)} aria-label="Déplacer avant" data-chaine-avant={`${s.pour}.${k}`}>◀</button>
                          <button type="button" className="chn-mini" disabled={dernier} onClick={() => deplacer(k, 1)} aria-label="Déplacer après" data-chaine-apres={`${s.pour}.${k}`}>▶</button>
                          <button type="button" className="chn-mini chn-mini--retirer" onClick={() => retirer(k)} aria-label="Retirer cette étape" data-chaine-retirer={`${s.pour}.${k}`}>✕</button>
                        </span>}
                      </div>
                      <div className="pls-champ">Modèle
                        <ListeChoix options={options(k)} valeur={e.modele} vide={null} classe="pls-saisie" libelle={`Étape ${k + 1} — modèle`}
                          onChange={(v) => (k === 0 ? onPremier({ modelePremier: v }) : setEtape(k, { modele: v }))} donnees={{ 'data-reglage': `${cle}.modele` }} />
                        {erreurDe(`${cle}.modele`)}</div>
                      {k === 0 && <p className="plo-muet chn-note">Le premier mail (carte 1) : commun {s.pour === 'proprietaire' ? 'avec le locataire' : 'au locataire et au propriétaire'} quand le suivi écrit aux deux.</p>}
                      <label className="pls-champ chn-champ">Délai avant ce mail
                        <span className="chn-ligne-champ">
                          <ChampNombre className="pls-saisie chn-nombre" decimales={0} inputMode="numeric" value={k === 0 ? premier.joursAvant : e.delaiJours}
                            onChange={(x) => (k === 0 ? onPremier({ joursAvant: x.target.value }) : setEtape(k, { delaiJours: x.target.value }))} data-reglage={`${cle}.delaiJours`} />
                          {k === 0 ? 'jours avant la date' : 'jours après le mail précédent'}</span>
                        {k === 0 ? erreurDe('joursAvant') : erreurDe(`${cle}.delaiJours`)}</label>
                      {!dernier && <label className="pls-champ chn-champ">Nombre d’envois de ce mail
                        <ChampNombre className="pls-saisie chn-nombre" decimales={0} inputMode="numeric" value={e.envois} onChange={(x) => setEtape(k, { envois: x.target.value })} data-reglage={`${cle}.envois`} />
                        {erreurDe(`${cle}.envois`)}</label>}
                      {dernier && <div className="chn-renvoi" data-chaine-renvoi={s.pour}>
                        <label className="pls-champ chn-champ">Renvoyer ce mail tous les
                          <span className="chn-ligne-champ"><ChampNombre className="pls-saisie chn-nombre" decimales={0} inputMode="numeric" value={s.renvoiJours}
                            onChange={(x) => maj(i, { ...s, renvoiJours: x.target.value })} data-reglage={`chaine.${s.pour}.renvoiJours`} /> jours</span>
                          {erreurDe(`chaine.${s.pour}.renvoiJours`)}</label>
                        {!s.sansLimite && <label className="pls-champ chn-champ"><span className="chn-ligne-champ">
                          <ChampNombre className="pls-saisie chn-nombre" decimales={0} inputMode="numeric" value={e.envois} onChange={(x) => setEtape(k, { envois: x.target.value })} data-reglage={`${cle}.envois`} />
                          fois en tout</span>{erreurDe(`${cle}.envois`)}</label>}
                        <label className="pls-case"><input type="checkbox" checked={s.sansLimite} onChange={(x) => maj(i, { ...s, sansLimite: x.target.checked })} data-reglage={`chaine.${s.pour}.sansLimite`} /> sans limite</label>
                        {s.sansLimite && plafond !== null && <p className="plo-note" data-phrase-sans-limite>{phraseSansLimite(plafond)}</p>}
                      </div>}
                    </li>,
                  ];
                })}
                {plus(n)}
              </ol>
            </div>
            {erreurDe(`chaine.${s.pour}`)}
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
.chn{display:flex;flex-direction:column;gap:14px}
.chn-ligne{border:1px solid var(--color-svv-line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px}
.chn-ligne--locataire{background:color-mix(in srgb, var(--color-svv-green) 7%, transparent);border-left:4px solid var(--color-svv-green)}
.chn-ligne--proprietaire{background:color-mix(in srgb, var(--color-svv-red) 6%, transparent);border-left:4px solid var(--color-svv-red)}
.chn-titre{margin:0;font-size:.95rem;font-weight:800}
.chn-defile{overflow-x:auto;padding-bottom:6px;scrollbar-width:thin}
.chn-defile::-webkit-scrollbar{height:10px}
.chn-defile::-webkit-scrollbar-thumb{background:var(--color-svv-line-strong);border-radius:6px}
.chn-etapes{list-style:none;margin:0;padding:0;display:flex;align-items:stretch;gap:6px;width:max-content}
.chn-etape{flex:0 0 auto;width:280px;border:1px solid var(--color-svv-line);border-radius:10px;background:var(--color-svv-surface);padding:8px;display:flex;flex-direction:column;gap:6px;position:relative}
.chn-etape--apres{border-top:4px solid var(--color-svv-red)}
.chn-etape--avant{border-top:4px solid var(--color-svv-orange)}
.chn-tete{display:flex;align-items:center;justify-content:space-between;gap:6px}
.chn-num{font-size:1.2rem;font-weight:800}
.chn-ordre{display:flex;gap:4px}
.chn-mini{min-width:32px;min-height:32px;border:1px solid var(--color-svv-line-strong);border-radius:8px;background:transparent;cursor:pointer;font-size:.8rem}
.chn-mini:disabled{opacity:.35;cursor:not-allowed}
.chn-mini--retirer{color:var(--color-svv-red)}
.chn-champ{display:flex;flex-direction:column;gap:2px}
.chn-ligne-champ{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.chn-nombre{flex:0 0 auto;width:4.2rem !important;min-width:4.2rem;text-align:center}
.chn-note{margin:0;font-size:.78rem}
.chn-plus{flex:0 0 auto;display:flex;align-items:center;gap:4px}
.chn-plus::before{content:"→";font-size:1.3rem;color:var(--color-svv-muted)}
.chn-etapes > .chn-plus:last-child::before{content:none}
.chn-bouton-plus{min-width:34px;min-height:34px;border-radius:50%;border:1px dashed var(--color-svv-line-strong);background:transparent;font-weight:800;cursor:pointer}
.chn-mur{flex:0 0 auto;display:flex;align-items:center}
.chn-mur span{writing-mode:vertical-rl;transform:rotate(180deg);background:var(--color-svv-ink);color:var(--color-svv-blanc);font-weight:800;font-size:.72rem;padding:8px 4px;border-radius:6px}
.chn-renvoi{display:flex;flex-direction:column;gap:4px;border-top:1px dashed var(--color-svv-line);padding-top:6px}
.chn-resume{margin:0;font-weight:600}
`;
