/**
 * 🔴🔴 DEMANDE DE COMPLÉMENTS — LE STYLE DES CHAMPS, partagé par la modale interne (client) et la page publique. MODULE PUR, SANS AUCUN IMPORT
 * (il entre dans le paquet du navigateur : ni `node:crypto`, ni `pg`).
 */
/**
 * 🔴🔴 LA SALUTATION (Arno, 05/12/2026) : prénom et nom connus → « Bonjour Prénom Nom, » ; prénom inconnu mais civilité connue → « Bonjour Monsieur Nom, »
 * / « Bonjour Madame Nom, » ; sinon → « Bonjour, ». PUR.
 */
export function salutation(d: { civilite?: string | null; prenom: string | null; nom: string | null }): string {
  const prenom = (d.prenom ?? '').trim();
  const nom = (d.nom ?? '').trim();
  if (prenom !== '' && nom !== '') return `Bonjour ${prenom} ${nom},`;
  const c = (d.civilite ?? '').trim().toLowerCase().replace(/\.$/, '');
  const mot = ['m', 'mr', 'monsieur'].includes(c) ? 'Monsieur' : ['mme', 'madame', 'mlle', 'mademoiselle'].includes(c) ? 'Madame' : null;
  if (mot !== null && nom !== '') return `Bonjour ${mot} ${nom},`;
  return 'Bonjour,';
}

export const echapper = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Les grands champs du formulaire du bien (« .loc-ample .loc-champ »), les pilules Oui / Non, la pastille des blocs : les mêmes mesures. */
export const CSS_CHAMPS_COMPLEMENT = `
.cpl-bloc{border:1px solid var(--color-svv-line);border-radius:26px;padding:24px 26px;background:var(--color-svv-surface);display:flex;flex-direction:column;gap:18px;margin:0 0 18px}
.cpl-bloc > h2,.cpl-bloc > h3{margin:0;font-size:1.3rem;font-weight:800;display:flex;align-items:center;gap:12px;color:var(--color-svv-ink)}
.cpl-pastille{flex:none;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:1.6em;height:1.6em;padding:0 .3em;border-radius:999px;background:var(--color-svv-ink);color:var(--color-svv-surface);font-size:.95em;font-weight:800;line-height:1}
.cpl-grille{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:18px 22px}
.cpl-champ{display:flex;flex-direction:column;gap:8px;font-size:1rem;font-weight:600;color:var(--color-svv-ink);min-width:0;border:0;margin:0;padding:0}
.cpl-champ > legend{padding:0;margin:0 0 8px;font-weight:600}
.cpl-champ input,.cpl-champ select,.cpl-champ textarea{box-sizing:border-box;width:100%;min-height:58px;font:inherit;font-size:1.1rem;font-weight:400;border-radius:16px;border:2px solid var(--color-svv-line);padding:0 16px;background:var(--color-svv-surface);color:var(--color-svv-ink)}
.cpl-champ textarea{padding:14px 16px;min-height:9rem;resize:vertical;line-height:1.5}
.cpl-champ input:focus,.cpl-champ select:focus,.cpl-champ textarea:focus{border-color:var(--color-svv-ink);outline:none}
.cpl-aide{font-size:.9rem;font-weight:500;color:var(--color-svv-muted)}
.cpl-erreur{color:var(--color-svv-red);font-size:.95rem;font-weight:700;margin:0}
.cpl-champ--erreur input,.cpl-champ--erreur select{border-color:var(--color-svv-red)}
.cpl-pilules{display:flex;flex-wrap:wrap;gap:10px}
.cpl-pilules label{position:relative;display:inline-flex}
.cpl-pilules input{position:absolute;opacity:0;width:1px;height:1px;min-height:0;margin:0}
.cpl-pilules span{display:inline-flex;align-items:center;min-height:54px;padding:0 22px;border-radius:999px;border:2px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);font-weight:700;font-size:1.05rem;cursor:pointer}
.cpl-pilules input:checked + span{background:var(--color-svv-red);border-color:var(--color-svv-red);color:var(--color-svv-surface)}
.cpl-pilules input:focus-visible + span{outline:3px solid var(--color-svv-red);outline-offset:2px}
.cpl-adresse{display:grid;grid-template-columns:1fr;gap:12px}
.cpl-intitule-adresse{display:block;margin:0 0 4px;color:var(--color-svv-red);font-weight:800;font-size:1.02rem;letter-spacing:.01em}
.cpl-libelle-adresse{display:block;font-weight:600}
.cpl-champ--adresse > legend{display:block}
.cpl-grille > .cpl-champ:has(> .cpl-adresse),.cpl-grille > * > .cpl-champ:has(> .cpl-adresse){grid-column:1/-1}
@media (min-width:640px){ .cpl-adresse{grid-template-columns:2fr 1fr 1.4fr} }
`;

