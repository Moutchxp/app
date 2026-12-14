/**
 * ══ 🔴 Arno (25/10/2026) — LES ADRESSES DE « PARAMÈTRES LOCATION » (module PUR, lisible du serveur comme du navigateur) ═══════════════
 *   · la MODALE (autres raccourcis de l'application) : `?parametres=<onglet>&apporteur=…&panneau=…` sur la page qui l'ouvre ;
 *   · la PAGE (depuis Outils de suivi) : `/admin/location/outils/parametres?onglet=<onglet>&apporteur=…&panneau=…`.
 * Une ancienne adresse de la modale sur Outils de suivi est redirigée vers la page équivalente : aucun lien cassé.
 */
export const PARAM_MODALE = 'parametres';
export const PARAM_PAGE = 'onglet';
export const OUTILS_SUIVI = '/admin/location/outils';
export const PAGE_PARAMETRES = '/admin/location/outils/parametres';
// 🔴🔴 (Arno, 03/12/2026) « entretiens » (l'ancien onglet « Rappels d'entretien ») reste LU pour que l'ancienne adresse marche : il redirige vers « Suivis »
export const ONGLETS_PARAMETRES = ['destinataires', 'baremes', 'archivage', 'complement', 'apporteurs', 'commissions', 'indices', 'entretiens', 'suivis'] as const;
export type OngletParametres = (typeof ONGLETS_PARAMETRES)[number];

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) L'ONGLET « SUIVIS » ET SES SOUS-ONGLETS : un par suivi, chacun sa page — `?parametres=suivis&suivi=entretiens`,
 * `…&suivi=assurance-locataire`, `…&suivi=assurance-pno`, `…&suivi=taxe-fonciere` (en page : `?onglet=suivis&suivi=…`). Les anciennes adresses marchent :
 * `?parametres=entretiens` → `suivis` / `entretiens` ; `?parametres=suivis` sans sous-onglet → `suivis` / `assurance-locataire` (le premier suivi de l'ancien
 * onglet « Suivis annuels »).
 */
export const PARAM_SUIVI = 'suivi';
export const SOUS_ONGLETS_SUIVIS = [
  { cle: 'entretiens', adresse: 'entretiens', mot: 'Entretiens' },
  { cle: 'assurance_locataire', adresse: 'assurance-locataire', mot: 'Assurance locataire' },
  { cle: 'assurance_pno', adresse: 'assurance-pno', mot: 'Assurance PNO' },
  { cle: 'taxe_fonciere', adresse: 'taxe-fonciere', mot: 'Taxe foncière' },
] as const;
export type AdresseSuivi = (typeof SOUS_ONGLETS_SUIVIS)[number]['adresse'];
/** Le sous-onglet de « Suivis » lu dans une adresse (absent, inconnu : null). PUR. */
export function suiviDe(v: string | string[] | undefined | null): AdresseSuivi | null {
  const o = Array.isArray(v) ? v[0] ?? null : v ?? null;
  return SOUS_ONGLETS_SUIVIS.find((x) => x.adresse === o)?.adresse ?? null;
}
/**
 * L'onglet et le sous-onglet à ouvrir, et s'il faut réécrire l'adresse (une ancienne adresse) ; `null` : un autre onglet que « Suivis ». PUR.
 * `?parametres=entretiens` → suivis/entretiens ; `suivis` sans sous-onglet (ou inconnu) → suivis/assurance-locataire.
 */
export function adresseSuivis(onglet: string | null | undefined, suivi: string | null | undefined): { suivi: AdresseSuivi; redirige: boolean } | null {
  if (onglet === 'entretiens') return { suivi: 'entretiens', redirige: true };
  if (onglet !== 'suivis') return null;
  const s = suiviDe(suivi ?? null);
  return s === null ? { suivi: 'assurance-locataire', redirige: true } : { suivi: s, redirige: false };
}
/**
 * 🔴 Arno (05/11/2026) — les SOUS-ONGLETS de « Destinataires mails » : `&liste=preavis` ou `&liste=sorties` ; absent (ou inconnu) :
 * « Nouvelles locations », ouvert par défaut. `?parametres=destinataires` garde donc exactement son sens d'avant.
 */
export const PARAM_LISTE = 'liste';
export const LISTES_DESTINATAIRES = ['preavis', 'sorties', 'restitution'] as const; // 🔴 (25/11/2026, 22h06) + « Restitution des 20 % »
export type ListeDestinataires = (typeof LISTES_DESTINATAIRES)[number];

const un = (v: string | string[] | undefined): string | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

/** L'onglet lu dans une adresse (valeur inconnue : null). PUR. */
export function ongletDe(v: string | string[] | undefined): OngletParametres | null {
  const o = un(v);
  return o !== null && (ONGLETS_PARAMETRES as readonly string[]).includes(o) ? (o as OngletParametres) : null;
}

/** Le sous-onglet de « Destinataires mails » lu dans une adresse (absent, inconnu : null = « Nouvelles locations »). PUR. */
export function listeDe(v: string | string[] | undefined | null): ListeDestinataires | null {
  const o = Array.isArray(v) ? v[0] ?? null : v ?? null;
  return o !== null && (LISTES_DESTINATAIRES as readonly string[]).includes(o) ? (o as ListeDestinataires) : null;
}

/** L'ancienne adresse de la modale sur Outils de suivi → la page équivalente ; null : rien à rediriger. PUR. */
export function adressePageDepuisModale(p: Record<string, string | string[] | undefined>): string | null {
  if (un(p[PARAM_MODALE]) === null) return null;
  const q = new URLSearchParams();
  const o = ongletDe(p[PARAM_MODALE]);
  const s = adresseSuivis(o, un(p[PARAM_SUIVI]));
  q.set(PARAM_PAGE, s !== null ? 'suivis' : o ?? 'destinataires');
  if (s !== null) q.set(PARAM_SUIVI, s.suivi);
  for (const k of [PARAM_LISTE, 'apporteur', 'panneau'] as const) { const v = un(p[k]); if (v !== null && v !== '') q.set(k, v); }
  return `${PAGE_PARAMETRES}?${q.toString()}`;
}
