'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { CleSuiviReglable } from '../../../../lib/suivis/reglagesSuivis';

/**
 * ══ 🔴🔴 L'ŒIL « VOIR LE MAIL » (Arno, 04/12/2026) — la carte « Relances automatiques ». ══════════════════════════════════════════════════════════════════
 * À côté du modèle choisi de chaque mail, et sur chaque ligne de la liste des modèles (cliquer l'œil ne choisit pas le modèle) : un APERÇU EN LECTURE SEULE —
 * l'objet et le texte du modèle (le gabarit de la carte « Modèles de mail du suivi »), ses champs de fusion remplis avec des valeurs d'EXEMPLE clairement
 * signalées, le destinataire type, et « Modifier ce modèle » (la carte des modèles, sa fiche ouverte). Fermeture : × ou Échap. Rien n'est écrit.
 */
const API = '/api/admin/location';
interface ModeleLu { cle: string; nom: string; pour: 'locataire' | 'proprietaire'; gabarit: { objet: string; corps: string } }
interface Carte { modeles: ModeleLu[]; champs: { cle: string; libelle: string }[] }
const memoire = new Map<string, Promise<Carte>>();
/** Les modèles d'un suivi (la carte des modèles), lus une fois. LECTURE SEULE. */
function lireCarte(suivi: string): Promise<Carte> {
  const deja = memoire.get(suivi);
  if (deja !== undefined) return deja;
  const p = fetch(`${API}?modelesSuivi=${suivi}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: Carte }>)
    .then((x) => { if (x.etat === 'ok' && x.data !== undefined) return x.data; throw new Error('Lecture impossible.'); });
  memoire.set(suivi, p);
  p.catch(() => memoire.delete(suivi));
  return p;
}
const fr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
/** Les valeurs d'EXEMPLE des champs de fusion (jamais celles d'un vrai dossier). PUR. */
export function valeursExemple(date: string): Record<string, string> {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '2027-03-15';
  return {
    adresse_bien: '12 rue de l’Exemple, 75011 Paris', date_echeance: fr(d), jours_de_retard: '16 jours', rang: '2', date_du_jour: fr(d), annee: d.slice(0, 4),
    liste_entretiens: `– Chaudière : entretien annuel à faire avant le ${fr(d)}`, liste_entretiens_appel: `– Chaudière (date anniversaire : ${fr(d)})`,
    noms_entretiens: 'Chaudière', equipements_concernes: 'Équipement concerné : Chaudière',
    liste_biens: '– 12 rue de l’Exemple, 75011 Paris\n– 3 avenue du Modèle, 92200 Neuilly-sur-Seine (actuellement vacant)',
  };
}
/** Le texte d'un gabarit, ses champs `{…}` remplis par l'exemple et MARQUÉS (un champ inconnu : son libellé entre crochets). PUR. */
export function remplirExemple(gabarit: string, valeurs: Record<string, string>, libelles: Record<string, string>): ReactNode[] {
  return gabarit.split(/(\{[a-z_]+\})/g).map((x, i) => {
    const m = /^\{([a-z_]+)\}$/.exec(x);
    if (m === null) return x;
    const v = valeurs[m[1]] ?? `[${libelles[m[1]] ?? m[1]}]`;
    return <mark key={i} className="oeil-exemple" title={`Valeur d’exemple — champ « ${libelles[m[1]] ?? m[1]} »`} data-champ-exemple={m[1]}>{v}</mark>;
  });
}

export function OeilModele({ suivi, cle, pour, date }: { suivi: CleSuiviReglable; cle: string; pour: 'locataire' | 'proprietaire'; date: string }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button type="button" className="oeil-bouton" title="Voir le mail" aria-label="Voir le mail" data-oeil={cle}
        onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOuvert(true); }}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M1.5 12S5.5 4.5 12 4.5 22.5 12 22.5 12 18.5 19.5 12 19.5 1.5 12 1.5 12Z" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
      </button>
      {ouvert && typeof document !== 'undefined' && createPortal(<Apercu suivi={suivi} cle={cle} pour={pour} date={date} onFermer={() => setOuvert(false)} />,
        // dans la racine de l'administration : l'aperçu suit le thème (Clair / Sombre)
        document.querySelector('.svv-adm-root') ?? document.body)}
    </>
  );
}

function Apercu({ suivi, cle, pour, date, onFermer }: { suivi: CleSuiviReglable; cle: string; pour: 'locataire' | 'proprietaire'; date: string; onFermer: () => void }) {
  const [carte, setCarte] = useState<Carte | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => { let vivant = true; lireCarte(suivi).then((c) => { if (vivant) setCarte(c); }).catch(() => { if (vivant) setErreur('Lecture impossible : le serveur n’a pas répondu.'); }); return () => { vivant = false; }; }, [suivi]);
  useEffect(() => {
    const echap = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onFermer(); } };
    document.addEventListener('keydown', echap, true);
    return () => document.removeEventListener('keydown', echap, true);
  }, [onFermer]);
  const m = carte?.modeles.find((x) => x.cle === cle);
  const libelles = Object.fromEntries((carte?.champs ?? []).map((c) => [c.cle, c.libelle]));
  const valeurs = valeursExemple(date);
  const modifier = (): void => {
    onFermer();
    // la carte « Modèles de mail du suivi » de la même page : la fiche du modèle, ouverte en modification
    const ligne = document.querySelector(`[data-modele="${cle}"]`) as HTMLElement | null;
    ligne?.scrollIntoView({ block: 'center' });
    (ligne?.querySelector('[data-modele-action="modifier"]') as HTMLButtonElement | null)?.click();
  };
  return (
    <div className="oeil-voile" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <style>{CSS_OEIL}</style>
      <div className="oeil-fenetre" role="dialog" aria-modal="true" aria-label="Aperçu du mail" data-apercu-modele={cle}>
        <div className="oeil-tete">
          <h3 className="oeil-titre">{m?.nom ?? 'Aperçu du mail'}</h3>
          <button type="button" className="oeil-fermer" onClick={onFermer} aria-label="Fermer l’aperçu" data-apercu-fermer>×</button>
        </div>
        {erreur !== null && <p className="plo-erreur" role="alert">{erreur}</p>}
        {carte === null && erreur === null && <p className="plo-muet" role="status">Lecture…</p>}
        {carte !== null && m === undefined && <p className="plo-erreur" role="alert">Ce modèle n’existe plus dans ce suivi.</p>}
        {m !== undefined && <>
          <p className={`oeil-destinataire oeil-destinataire--${pour}`} data-apercu-destinataire={pour}>Destinataire type : {pour === 'proprietaire' ? 'le propriétaire' : 'le locataire'}</p>
          <p className="oeil-note">Lecture seule. Les passages <mark className="oeil-exemple">surlignés</mark> sont des <strong>valeurs d’exemple</strong> : au moment de l’envoi, ils prennent celles du dossier.</p>
          <p className="oeil-objet" data-apercu-objet><span className="oeil-etiquette">Objet</span> {remplirExemple(m.gabarit.objet, valeurs, libelles)}</p>
          <div className="oeil-corps" data-apercu-corps>{remplirExemple(m.gabarit.corps, valeurs, libelles)}</div>
          <div className="oeil-pied"><button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={modifier} data-apercu-modifier>Modifier ce modèle</button></div>
        </>}
      </div>
    </div>
  );
}

export const CSS_OEIL = `
.oeil-bouton{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;min-width:36px;min-height:36px;margin-left:auto;border:1px solid var(--color-svv-line-strong);border-radius:8px;background:var(--color-svv-surface);color:var(--color-svv-ink);cursor:pointer}
.oeil-bouton:hover,.oeil-bouton:focus-visible{border-color:var(--color-svv-ink)}
.oeil-voile{position:fixed;inset:0;z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px;background:color-mix(in srgb, var(--color-svv-ink) 45%, transparent)}
.oeil-fenetre{width:min(720px,100%);max-height:calc(100vh - 32px);overflow:auto;background:var(--color-svv-surface);color:var(--color-svv-ink);border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:10px;box-shadow:0 20px 50px color-mix(in srgb, var(--color-svv-ink) 30%, transparent)}
.oeil-tete{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.oeil-titre{margin:0;font-size:1.05rem;font-weight:800;overflow-wrap:anywhere}
.oeil-fermer{min-width:40px;min-height:40px;border:1px solid var(--color-svv-line-strong);border-radius:50%;background:transparent;color:var(--color-svv-ink);font-size:1.3rem;cursor:pointer}
.oeil-destinataire{margin:0;font-weight:700;padding:4px 8px;border-radius:8px;border-left:4px solid}
.oeil-destinataire--locataire{border-left-color:var(--color-svv-green);background:color-mix(in srgb, var(--color-svv-green) 8%, transparent)}
.oeil-destinataire--proprietaire{border-left-color:var(--color-svv-red);background:color-mix(in srgb, var(--color-svv-red) 7%, transparent)}
.oeil-note{margin:0;font-size:.82rem;color:var(--color-svv-muted)}
.oeil-objet{margin:0;font-weight:700;overflow-wrap:anywhere}
.oeil-etiquette{display:inline-block;margin-right:6px;font-size:.72rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:var(--color-svv-muted)}
.oeil-corps{white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--color-svv-line);border-radius:10px;padding:10px;background:var(--color-svv-field);line-height:1.45}
.oeil-exemple{background:var(--color-svv-amber-soft);color:var(--color-svv-ink);border-radius:4px;padding:0 3px;box-shadow:inset 0 -2px 0 var(--color-svv-amber)}
.oeil-pied{display:flex;justify-content:flex-end}
.oeil-pied .gst-btn{width:auto;flex:0 0 auto}
`;
