/**
 * 🔴🔴 DEMANDE DE COMPLÉMENTS — LE STYLE DES CHAMPS, partagé par la modale interne (client) et la page publique. MODULE PUR, SANS AUCUN IMPORT
 * (il entre dans le paquet du navigateur : ni `node:crypto`, ni `pg`).
 */
/**
 * 🔴🔴 LA SALUTATION (Arno, 05/12/2026, remplace la règle « Bonjour Prénom Nom, ») : la CIVILITÉ et le NOM tel qu'il est enregistré sur la fiche.
 *   · Monsieur → « Bonjour Monsieur Bercier, » ; Madame → « Bonjour Madame Bercier, » ;
 *   · société ou personne morale (Sté, SCI, SARL…, ou un nom qui commence par sa forme juridique) → « Bonjour Madame, Monsieur, » ;
 *   · un couple (« Mme et M. », « M. et Mme »…) → « Bonjour Madame, Monsieur Bercier, » ;
 *   · civilité inconnue (une demande d'avant la règle) → « Bonjour Madame, Monsieur Bercier, ».
 * Plus JAMAIS « Bonjour, » seul vers un particulier : une nouvelle demande exige la civilité (modale et serveur). PUR.
 */
export type SorteCivilite = 'monsieur' | 'madame' | 'couple' | 'societe' | 'inconnue';
const FORMES_JURIDIQUES = /^(sci|sarl|sas|sasu|eurl|sa|snc|scp|scm|sccv|selarl|soci[ée]t[ée]|st[ée]|ets|[ée]tablissements|groupe|cabinet|indivision|consorts|succession)(?=$|[\s.,'’-])/i;
export function sorteCivilite(civilite: string | null | undefined, nom?: string | null): SorteCivilite {
  const c = (civilite ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (FORMES_JURIDIQUES.test(c) || FORMES_JURIDIQUES.test((nom ?? '').trim())) return 'societe';
  const mots = c.replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean);
  const homme = mots.some((m) => ['m', 'mr', 'monsieur', 'mm', 'messieurs'].includes(m));
  const femme = mots.some((m) => ['mme', 'madame', 'mlle', 'mademoiselle', 'ms', 'mmes', 'mesdames'].includes(m));
  if (homme && femme) return 'couple';
  if (homme) return 'monsieur';
  if (femme) return 'madame';
  return 'inconnue';
}
/** La civilité ENREGISTRÉE sur la fiche pour le choix de la modale (les valeurs déjà employées par l'annuaire). */
export const CIVILITES_CHOIX: readonly { valeur: string; libelle: string }[] = [
  { valeur: 'M.', libelle: 'Monsieur' }, { valeur: 'Mme', libelle: 'Madame' }, { valeur: 'Sté', libelle: 'Société (personne morale)' }];
export function salutation(d: { civilite?: string | null; prenom?: string | null; nom: string | null }): string {
  const nom = (d.nom ?? '').trim();
  const s = sorteCivilite(d.civilite, nom);
  if (s === 'societe' || nom === '') return 'Bonjour Madame, Monsieur,';
  if (s === 'monsieur') return `Bonjour Monsieur ${nom},`;
  if (s === 'madame') return `Bonjour Madame ${nom},`;
  return `Bonjour Madame, Monsieur ${nom},`;
}

export const echapper = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Les grands champs du formulaire du bien (« .loc-ample .loc-champ »), les pilules Oui / Non, la pastille des blocs : les mêmes mesures. */
export const CSS_CHAMPS_COMPLEMENT = `
.cpl-bloc{border:1px solid var(--color-svv-line);border-radius:26px;padding:24px 26px;background:var(--color-svv-surface);display:flex;flex-direction:column;gap:18px;margin:0 0 18px}
.cpl-bloc > h2,.cpl-bloc > h3{margin:0;font-size:1.3rem;font-weight:800;display:flex;align-items:center;gap:12px;color:var(--color-svv-ink)}
/* 🔴🔴 (Arno, 14/12/2026) le bloc « Demande de décompte de charges annuelle » : « On doit pouvoir facilement l'identifier comme étant différente » — son fond,
   son cadre, sa pastille, son badge (icône + « Information complémentaire — hors fiche du bien ») ; clair et sombre par les jetons « complementaire » */
.cpl-bloc--complementaire{background:var(--color-svv-complementaire-soft);border:2px solid var(--color-svv-complementaire)}
.cpl-bloc--complementaire .cpl-pastille{background:var(--color-svv-complementaire);color:var(--color-svv-surface)}
.cpl-badge-complementaire{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;margin:0;padding:6px 14px;border-radius:999px;background:var(--color-svv-complementaire);color:var(--color-svv-surface);font-size:.92rem;font-weight:800;line-height:1.3}
.cpl-badge-complementaire svg{flex:none}
.cpl-pastille{flex:none;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:1.6em;height:1.6em;padding:0 .3em;border-radius:999px;background:var(--color-svv-ink);color:var(--color-svv-surface);font-size:.95em;font-weight:800;line-height:1}
.cpl-grille{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:18px 22px}
.cpl-champ{display:flex;flex-direction:column;gap:8px;font-size:1rem;font-weight:600;color:var(--color-svv-ink);min-width:0;border:0;margin:0;padding:0}
.cpl-champ > legend{padding:0;margin:0 0 8px;font-weight:600}
.cpl-champ input,.cpl-champ select,.cpl-champ textarea{box-sizing:border-box;width:100%;min-height:58px;font:inherit;font-size:1.1rem;font-weight:400;border-radius:16px;border:2px solid var(--color-svv-line);padding:0 16px;background:var(--color-svv-surface);color:var(--color-svv-ink)}
.cpl-champ textarea{padding:14px 16px;min-height:9rem;resize:vertical;line-height:1.5}
.cpl-champ input:focus,.cpl-champ select:focus,.cpl-champ textarea:focus{border-color:var(--color-svv-ink);outline:none}
.cpl-aide{font-size:.9rem;font-weight:500;color:var(--color-svv-muted)}
.cpl-aide--connue{font-style:italic}
.cpl-erreur{color:var(--color-svv-red);font-size:.95rem;font-weight:700;margin:0}
.cpl-champ--erreur input,.cpl-champ--erreur select{border-color:var(--color-svv-red)}
.cpl-pilules{display:flex;flex-wrap:wrap;gap:10px}
.cpl-pilules label{position:relative;display:inline-flex}
.cpl-pilules input{position:absolute;opacity:0;width:1px;height:1px;min-height:0;margin:0}
.cpl-pilules span{display:inline-flex;align-items:center;min-height:54px;padding:0 22px;border-radius:999px;border:2px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);font-weight:700;font-size:1.05rem;cursor:pointer}
.cpl-pilules input:checked + span{background:var(--color-svv-red);border-color:var(--color-svv-red);color:var(--color-svv-surface)}
.cpl-pilules input:focus-visible + span{outline:3px solid var(--color-svv-red);outline-offset:2px}
.cpl-adresse{display:grid;grid-template-columns:1fr;gap:12px}
.cpl-rangee{grid-column:1/-1;display:flex;flex-direction:column;gap:10px;min-width:0}
.cpl-rangee-titre{margin:0;font-weight:800;font-size:1rem;color:var(--color-svv-ink)}
.cpl-rangee-champs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 22px;min-width:0}
@media (max-width:600px){.cpl-rangee-champs{grid-template-columns:minmax(0,1fr)}}
.cpl-intitule-bloc{color:var(--color-svv-red);font-weight:800}
.cpl-intitule-adresse{display:block;margin:0 0 4px;color:var(--color-svv-red);font-weight:800;font-size:1.02rem;letter-spacing:.01em}
.cpl-libelle-adresse{display:block;font-weight:600}
.cpl-champ--adresse > legend{display:block}
.cpl-grille > .cpl-champ:has(> .cpl-adresse),.cpl-grille > * > .cpl-champ:has(> .cpl-adresse){grid-column:1/-1}
/* 🔴 (Arno, 05/12/2026) « ordinaire » en ROUGE ; les sous-groupes discrets de l'encart du bien (situation, description et surfaces, copropriété) */
.cpl-libelle{display:block}
.cpl-ordinaire{color:var(--color-svv-red);font-weight:800}
.cpl-sous-groupe{display:flex;flex-direction:column;gap:12px;min-width:0}
.cpl-sous-groupe + .cpl-sous-groupe{border-top:1px solid var(--color-svv-line);padding-top:16px}
.cpl-sous-groupe-titre{margin:0;font-size:.85rem;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:var(--color-svv-muted)}
/* 🔴 (Arno, 05/12/2026) iPhone (Safari, navigateur de Gmail) : un champ de date ne déborde JAMAIS de son encart ; aucun champ non plus */
.cpl-champ input,.cpl-champ select,.cpl-champ textarea{min-width:0;max-width:100%}
.cpl-champ input[type="date"]{-webkit-appearance:none;appearance:none;display:block;width:100%;min-width:0;line-height:54px}
.cpl-champ input[type="date"]::-webkit-date-and-time-value{text-align:left}
.cpl-champ input[type="date"]::-webkit-datetime-edit{padding:0}
/* 🔴 (Arno, 05/12/2026) des champs CÔTE À CÔTE : intitulés sur la même rangée (alignés en bas, même si l'un passe sur deux lignes), contrôles sur la même rangée */
@supports (grid-template-rows:subgrid){
  .cpl-grille > .cpl-champ:not(.cpl-champ--adresse),.cpl-rangee-champs > .cpl-champ:not(.cpl-champ--adresse),
  .cpl-grille > .cplm-champ:not(:has(.cpl-champ--adresse)),.cpl-rangee-champs > .cplm-champ:not(:has(.cpl-champ--adresse)){display:grid;grid-row:span 4;grid-template-rows:subgrid;row-gap:8px;align-items:end;align-content:start}
  .cplm-champ:not(:has(.cpl-champ--adresse)) > .cpl-champ{display:contents}
}
@media (min-width:640px){ .cpl-adresse{grid-template-columns:2fr 1fr 1.4fr} }
/* 🔴🔴 (Arno, 14/12/2026) le digicode d'UNE entrée (le code, ou la case « Pas de digicode ») ; les équipements à entretenir (des cases en pilules, et
   « Aucun »), sur toute la largeur du bloc */
.cpl-digicode-entree{display:flex;flex-direction:column;gap:6px;min-width:0}
.cpl-aucun{display:inline-flex;align-items:center;gap:10px;min-height:44px;margin:0;font-weight:600;color:var(--color-svv-ink);cursor:pointer}
.cpl-aucun input{width:22px;height:22px;min-height:0;margin:0;accent-color:var(--color-svv-red)}
.cpl-grille > .cpl-champ--equipements,.cpl-grille > * > .cpl-champ--equipements{grid-column:1/-1}
.cpl-cases .cpl-cases-aucun span{border-style:dashed}
`;

