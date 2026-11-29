'use client';

import { accorde } from '../../../../lib/gestion/accordContact';
import { useEffect, useRef } from 'react';
import { cleEmailDoublon, titreDoublonEmail, type DoublonEmail } from '../../../../lib/gestion/doublonEmailSyndic';
import { ContactEnLignes, CSS_CONTACT_EN_LIGNES } from './ContactsSyndicCopropriete';

/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 12h04, point 1) LA FENÊTRE « CETTE ADRESSE E-MAIL EST DÉJÀ UTILISÉE » ════════════════════════════════════════════════════════
 * Montée par la fiche copropriété (« Nouveau contact ») ET par la fenêtre de modification du syndic : la MÊME. Le contact existant en entier (civilité
 * Prénom NOM, fonction, tous ses téléphones par paires, tous ses e-mails — celui en cause en ROUGE —, ses copropriétés) ; trois boutons pleine largeur :
 * « Utiliser ce contact existant », « Créer quand même ce nouveau contact », « Annuler » (retour au formulaire, saisie conservée).
 */
export function FenetreDoublonEmail({ syndic, doublons, envoi = false, onUtiliser, onCreer, onAnnuler }: {
  syndic: string; doublons: readonly DoublonEmail[]; envoi?: boolean;
  onUtiliser: (d: DoublonEmail) => void; onCreer: () => void; onAnnuler: () => void;
}) {
  const premier = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { premier.current?.focus(); }, []);
  // un même contact existant n'est montré qu'une fois (deux e-mails saisis qu'il porte tous deux : les deux en rouge)
  const existants = doublons.filter((d, i) => doublons.findIndex((x) => x.existant === d.existant || (x.existant.id !== null && x.existant.id === d.existant.id)) === i);
  return (
    <div className="dbe-voile" data-doublon-email>
      <style>{CSS_CONTACT_EN_LIGNES + CSS_DBE}</style>
      <div className="dbe" role="alertdialog" aria-modal="true" aria-labelledby="dbe-titre"
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onAnnuler(); } }}>
        <p className="dbe-titre" id="dbe-titre">{titreDoublonEmail(syndic)}</p>
        {existants.map((d, i) => {
          const enCause = doublons.filter((x) => x.existant === d.existant || (x.existant.id !== null && x.existant.id === d.existant.id)).map((x) => cleEmailDoublon(x.email));
          return (
            <div key={i} className="dbe-contact" data-doublon-existant={d.existant.id ?? ''}>
              <ContactEnLignes g={d.existant} emailsEnRouge={enCause} />
              <p className="dbe-copros" data-doublon-copros>{d.existant.coproprietes.length === 0 ? `${accorde(d.existant.civilite, 'Rattaché')} à aucune copropriété.` /* (20h59, point 2) */
                : `${accorde(d.existant.civilite, 'Rattaché')} à : ${d.existant.coproprietes.join(' · ')}`}</p>
            </div>
          );
        })}
        <div className="dbe-boutons">
          <button type="button" ref={premier} className="svv-btn svv-btn-primary gst-btn dbe-bouton" disabled={envoi} onClick={() => onUtiliser(existants[0])} data-doublon-utiliser>
            Utiliser ce contact existant</button>
          <button type="button" className="svv-btn svv-btn-outline gst-btn dbe-bouton" disabled={envoi} onClick={onCreer} data-doublon-creer>Créer quand même ce nouveau contact</button>
          <button type="button" className="svv-btn svv-btn-outline gst-btn dbe-bouton" disabled={envoi} onClick={onAnnuler} data-doublon-annuler>Annuler</button>
        </div>
      </div>
    </div>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons --color-svv-* seulement ; cibles de 44 px ; utilisable a 390 px. */
const CSS_DBE = `
.dbe-voile{position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(17,19,24,.5);text-align:left}
.dbe{width:min(32rem,100%);max-height:90vh;overflow:auto;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:12px;
  background:var(--color-svv-surface);color:var(--color-svv-ink);border:1px solid var(--color-svv-line);box-shadow:0 12px 40px rgba(17,19,24,.3)}
.dbe-titre{margin:0;font-weight:800;font-size:1rem;overflow-wrap:anywhere}
.dbe-contact{padding:8px 12px;border:1px solid var(--color-svv-line-strong);border-radius:10px;background:var(--color-svv-field);display:flex;flex-direction:column;gap:4px}
.dbe-copros{margin:0;color:var(--color-svv-muted);font-size:.86rem;overflow-wrap:anywhere}
.dbe-boutons{display:flex;flex-direction:column;gap:8px}
.dbe-bouton{width:100%;min-height:44px}
`;
