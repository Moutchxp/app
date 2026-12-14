'use client';

import { lignesAgoConnues, type AgoConnues } from '../../../../lib/location/complement/agoConnues';

/**
 * 🔴🔴 (Arno, 14/12/2026) L'EN-TÊTE DU BLOC « ASSEMBLÉE GÉNÉRALE (AGO) », CÔTÉ AGENCE : « Dernière AGO connue pour la copropriété : JJ/MM/AAAA (saisie
 * depuis : adresse du bien / fiche copropriété) » et « Prochaine AGO connue : JJ/MM/AAAA » — ou « aucune connue » —, « pour savoir si on demande ou non
 * cette date ». Lu au niveau de la COPROPRIÉTÉ. Le sélecteur du complément et la modale « Il manque des informations » le montrent ; jamais la page du
 * propriétaire.
 */
export function EnteteAgoConnues({ ago }: { ago: AgoConnues }) {
  const l = lignesAgoConnues(ago);
  return (
    <div className="cpl-ago-connues" role="note" data-ago-connues={ago.portee}>
      <p data-ago-derniere-connue={ago.derniere === null ? 'aucune' : ago.derniere.date}>{l.derniere}</p>
      <p data-ago-prochaine-connue={ago.prochaine === null ? 'aucune' : ago.prochaine.date}>{l.prochaine}</p>
    </div>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme ; le texte passe a la ligne au telephone. */
export const CSS_AGO_CONNUES = `
.cpl-ago-connues{margin:0 0 10px;padding:10px 14px;border-radius:12px;border:1px solid var(--color-svv-line);background:var(--color-svv-surface);display:flex;flex-direction:column;gap:4px}
.cpl-ago-connues p{margin:0;font-size:.95rem;line-height:1.45;color:var(--color-svv-ink);overflow-wrap:anywhere}
`;
