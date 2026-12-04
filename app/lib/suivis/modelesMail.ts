import {
  baseDuModele, demandeProposee, echeancesDuModele, libelleModeleEntretien, ligneEquipementsConcernes, listeEntretiens, listeEntretiensAppel, MODELE_DEMANDE_PROPRIETAIRE,
  MODELES_ENTRETIEN, MODELES_INFO_PROPRIETAIRE, MODELES_PROPRIETAIRE, nomsEntretiensObjet, pourDuModele, refusModeleHorsReserve, texteModeleEntretien,
  type CleModeleEntretien, type ReserveModeles,
} from '../location/mailEntretien';
import { dateLimiteLigne, type EcheanceEntretien, type StatutEcheance } from '../location/suiviEntretien';
import { ajouterJours, joursAvant, type StatutSuivi } from './moteurSuivi';
import { couleurDuBandeau } from './couleursCategories';
import {
  catalogueSuivi, cleModeleSuivi, DESTINATAIRE_SUIVI, libelleModeleSuivi, listeDesBiens, refusModeleSuivi, reservesDeCategorie, texteModeleSuivi,
  type BienDuModele, type CleModeleSuivi, type CleSuiviAnnuel,
} from './modelesSuivis';
import type { CleSuiviReglable } from './reglagesSuivis';

/**
 * ══ 🔴🔴 LES MODÈLES DE MAIL, SUIVI PAR SUIVI (Arno, 03/12/2026 ; choix 1a et 2a) — PUR, lisible par l'écran (aucun import qui tire `pg`). ══════════════════════
 * « Dans chaque sous-onglet, une carte « Modèles de mail du suivi » […] Lire, Modifier, Dupliquer, Supprimer ; + Ajouter un modèle. » Décisions d'Arno :
 *   · 1a — la catégorie (réserve) d'un modèle se choisit à sa création ; une copie reprend celle de l'original ; 🔴🔴 (04/12/2026) celle d'un modèle d'origine
 *     se change aussi (sauf le premier mail), « Revenir au texte d'origine » la rétablit ;
 *   · 2a — un modèle d'origine NON modifié garde EXACTEMENT son comportement (les fonctions du code, avec leurs variantes) ; modifié, il devient un texte fixe à
 *     CHAMPS DE FUSION ({date_echeance}, {jours_de_retard}, {rang}, {liste_entretiens}…), avec l'avertissement, et « Revenir au texte d'origine ».
 * Les modèles ajoutés ont la clé « perso_<n> » (« p_perso_<n> » pour un propriétaire) ; un modèle supprimé l'est LOGIQUEMENT (l'historique le nomme toujours).
 */
export type ReserveModele = 'demande' | 'rappel' | 'urgence' | 'appel';
export const LIBELLES_RESERVE: Readonly<Record<ReserveModele, string>> = {
  demande: 'Demande initiale', rappel: 'Rappels — date non dépassée', urgence: 'Urgence — date dépassée', appel: 'Suite à un appel',
};
/** Un modèle tel que la base le connaît : un modèle d'origine modifié ou supprimé, ou un modèle ajouté (migration 542). */
export interface ModeleEnBase {
  id: number; cle: string; nom: string; reserve: ReserveModele; origine: 'systeme' | 'perso';
  /** le texte enregistré (gabarit à champs de fusion) ; `null` : le texte du code (un modèle d'origine non modifié) */
  objet: string | null; corps: string | null;
  supprime: boolean;
}
export interface Bibliotheque { suivi: CleSuiviReglable; modeles: readonly ModeleEnBase[] }
export const bibliothequeVide = (suivi: CleSuiviReglable): Bibliotheque => ({ suivi, modeles: [] });
export const estClePerso = (cle: string | null | undefined): boolean => typeof cle === 'string' && /^(p_)?perso_[1-9]\d{0,9}$/.test(cle);
export const clePerso = (id: number, pour: 'locataire' | 'proprietaire'): string => `${pour === 'proprietaire' ? 'p_' : ''}perso_${id}`;

/** Le modèle en base d'une clé (supprimé compris), ou `undefined`. PUR. */
export const modeleEnBase = (b: Bibliotheque | null | undefined, cle: string | null): ModeleEnBase | undefined =>
  (cle === null || b == null ? undefined : b.modeles.find((m) => m.cle === cle));
export const estSupprime = (b: Bibliotheque | null | undefined, cle: string | null): boolean => modeleEnBase(b, cle)?.supprime === true;
/** Le gabarit enregistré d'un modèle vivant, ou `null` (le texte du code). PUR. */
export function gabaritEnBase(b: Bibliotheque | null | undefined, cle: string): { objet: string; corps: string } | null {
  const m = modeleEnBase(b, cle);
  return m === undefined || m.supprime || m.objet === null || m.corps === null ? null : { objet: m.objet, corps: m.corps };
}

// ── LE CATALOGUE D'ORIGINE DE CHAQUE SUIVI ───────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface ModeleCatalogue { cle: string; libelle: string; reserve: ReserveModele; pour: 'locataire' | 'proprietaire' }
const reserveEntretien = (cle: string): ReserveModele => {
  const b = baseDuModele(cle as CleModeleEntretien);
  return cle === 'p_demande' ? 'demande' : cle === 'p_info_echange' || cle === 'p_info_message' || b === 'appel_echange' || b === 'appel_message' ? 'appel'
    : b === 'rappel' || b === 'relance' ? 'rappel' : 'urgence';
};
/** Les modèles d'origine d'un suivi (Entretiens : ceux du locataire, leurs versions « (propriétaire) », et les trois au propriétaire). PUR. */
export function catalogueDuSuivi(s: CleSuiviReglable): ModeleCatalogue[] {
  if (s === 'entretiens') {
    return [...MODELES_ENTRETIEN, ...MODELES_PROPRIETAIRE, MODELE_DEMANDE_PROPRIETAIRE, ...MODELES_INFO_PROPRIETAIRE]
      .map((m) => ({ cle: m.cle, libelle: m.libelle, reserve: reserveEntretien(m.cle), pour: pourDuModele(m.cle) }));
  }
  return catalogueSuivi(s).map((m) => ({ cle: m.cle, libelle: m.libelle, reserve: m.reserve, pour: DESTINATAIRE_SUIVI[s] }));
}
/**
 * 🔴🔴 (Arno, 04/12/2026) LA CATÉGORIE D'UN MODÈLE D'ORIGINE SE CHANGE : sa catégorie ACTUELLE est celle de sa ligne en base (posée à son premier geste, égale
 * à celle du code tant qu'on n'y touche pas) ; « Revenir au texte d'origine » la remet à celle du code. Les menus, la chaîne et les refus suivent la catégorie
 * actuelle. PUR.
 */
export const reserveDOrigine = (s: CleSuiviReglable, cle: string): ReserveModele | undefined => catalogueDuSuivi(s).find((m) => m.cle === cle)?.reserve;
/** 🔴🔴 (04/12/2026) LE PREMIER MAIL NE CHANGE PAS DE CATÉGORIE tant qu'il est le premier mail (les deux versions, aux Entretiens) — l'écran et le serveur. */
export const PREMIER_SANS_CHANGEMENT_CATEGORIE = 'Ce modèle est le premier mail du suivi : sa catégorie ne change pas tant qu’il l’est. Choisissez d’abord un autre « Modèle de mail utilisé » (carte 1), puis changez sa catégorie.';
/** Un modèle d'ORIGINE dont la catégorie a été changée (il n'est plus proposé dans son groupe d'origine, mais dans sa nouvelle catégorie). PUR. */
export function categorieChangee(s: CleSuiviReglable, cle: string, b: Bibliotheque | null | undefined): boolean {
  const m = modeleEnBase(b, cle);
  const o = reserveDOrigine(s, cle);
  return m !== undefined && m.origine === 'systeme' && !m.supprime && o !== undefined && m.reserve !== o;
}

/**
 * 🔴🔴 (04/12/2026) LA VERSION JUMELLE d'un modèle d'origine des Entretiens (« relance » ↔ « p_relance ») : les deux versions sont UN mail de la suite
 * commune (une étape, ses deux destinataires) — elles changent de catégorie ENSEMBLE. Aucune ailleurs, ni pour un modèle ajouté, ni pour les modèles qui ne
 * s'adressent qu'au propriétaire (« p_demande », « p_info_… »). PUR.
 */
export function jumelleDe(s: CleSuiviReglable, cle: string): string | undefined {
  if (s !== 'entretiens' || estClePerso(cle)) return undefined;
  const autre = cle.startsWith('p_') ? cle.slice(2) : `p_${cle}`;
  const cat = catalogueDuSuivi(s);
  return cat.some((m) => m.cle === cle) && cat.some((m) => m.cle === autre) ? autre : undefined;
}

/** Tous les modèles vivants d'un suivi : le catalogue d'origine moins les supprimés (dans leur catégorie ACTUELLE), plus les modèles ajoutés. PUR. */
export function modelesVivants(s: CleSuiviReglable, b: Bibliotheque | null | undefined): ModeleCatalogue[] {
  const origine = catalogueDuSuivi(s).filter((m) => !estSupprime(b, m.cle)).map((m) => (categorieChangee(s, m.cle, b) ? { ...m, reserve: modeleEnBase(b, m.cle)!.reserve } : m));
  const ajoutes = (b?.modeles ?? []).filter((m) => m.origine === 'perso' && !m.supprime)
    .map((m) => ({ cle: m.cle, libelle: m.nom, reserve: m.reserve, pour: (m.cle.startsWith('p_') ? 'proprietaire' : 'locataire') as 'locataire' | 'proprietaire' }));
  return [...origine, ...ajoutes];
}

// ── LES CHAMPS DE FUSION ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface ChampFusion { cle: string; libelle: string }
const COMMUNS: ChampFusion[] = [
  { cle: 'adresse_bien', libelle: 'Adresse du bien' }, { cle: 'date_echeance', libelle: 'Date d’échéance (JJ/MM/AAAA)' },
  { cle: 'jours_de_retard', libelle: 'Jours de retard (« 12 jours »)' }, { cle: 'rang', libelle: 'Rang de la relance (n°)' }, { cle: 'date_du_jour', libelle: 'Date du jour' },
];
/** Les champs de fusion d'un suivi : ceux que le moteur sait déjà remplir. PUR. */
export function champsDeFusion(s: CleSuiviReglable): ChampFusion[] {
  if (s === 'entretiens') return [...COMMUNS, { cle: 'liste_entretiens', libelle: 'Liste des entretiens dus (une ligne chacun)' },
    { cle: 'liste_entretiens_appel', libelle: 'Liste des entretiens (version « Suite à un appel »)' }, { cle: 'noms_entretiens', libelle: 'Noms des entretiens (« Chaudière et Ramonage »)' },
    { cle: 'equipements_concernes', libelle: 'Ligne « Équipement(s) concerné(s) : … »' }];
  if (s === 'taxe_fonciere') return [...COMMUNS, { cle: 'annee', libelle: 'Année de l’avis' }, { cle: 'liste_biens', libelle: 'Liste des biens du propriétaire' }];
  return COMMUNS;
}

/** Les données d'un texte : celles des Entretiens (`echeances`) ou d'un suivi annuel (`echeance`, et la taxe foncière : `biens`, `annee`). */
export interface DonneesTexte { logement: string; aujourdhui: string; rang?: number; echeance?: string | null; echeances?: readonly EcheanceEntretien[];
  biens?: readonly BienDuModele[]; annee?: number }
const fr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const nJours = (n: number): string => `${n} jour${n > 1 ? 's' : ''}`;

/** Les valeurs des champs de fusion pour un mail (les mêmes calculs que les textes du code). PUR. */
export function valeursDesChamps(s: CleSuiviReglable, d: DonneesTexte): Record<string, string> {
  const v: Record<string, string> = { adresse_bien: d.logement, date_du_jour: fr(d.aujourdhui), rang: String(d.rang !== undefined && d.rang >= 1 ? d.rang : 3) };
  if (s === 'entretiens') {
    const es = d.echeances ?? [];
    const limite = dateLimiteLigne({ echeances: [...es] });
    const retard = Math.max(0, ...es.filter((e) => e.dateAnniversaire !== null).map((e) => -joursAvant(e.dateAnniversaire!, d.aujourdhui)));
    return { ...v, date_echeance: limite === null ? '[date à compléter]' : fr(limite), jours_de_retard: nJours(retard), liste_entretiens: listeEntretiens(es, d.aujourdhui),
      liste_entretiens_appel: listeEntretiensAppel(es, d.aujourdhui), noms_entretiens: nomsEntretiensObjet(es), equipements_concernes: ligneEquipementsConcernes(es) };
  }
  const e = d.echeance ?? null;
  const retard = e === null ? 0 : Math.max(0, -joursAvant(e, d.aujourdhui));
  return { ...v, date_echeance: e === null ? '[date à compléter]' : fr(e), jours_de_retard: nJours(retard),
    annee: String(d.annee ?? (e !== null ? Number(e.slice(0, 4)) : Number(d.aujourdhui.slice(0, 4)))),
    liste_biens: listeDesBiens(d.biens !== undefined && d.biens.length > 0 ? d.biens : [{ logement: d.logement }]) };
}
/** Un gabarit rempli : chaque {champ} connu remplacé par sa valeur (un champ inconnu reste tel quel, visible). PUR. */
export function rendreGabarit(g: { objet: string; corps: string }, valeurs: Readonly<Record<string, string>>): { objet: string; texte: string } {
  const r = (t: string): string => t.replace(/\{([a-z_]+)\}/g, (x, k: string) => (Object.hasOwn(valeurs, k) ? valeurs[k] : x));
  return { objet: r(g.objet), texte: r(g.corps) };
}

// ── LE TEXTE D'UN MODÈLE ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * LE TEXTE D'UN MODÈLE pour un mail : son gabarit enregistré s'il en a un (modifié, ou ajouté) ; sinon EXACTEMENT le texte du code (2a). Un modèle ajouté sans
 * gabarit, ou supprimé, n'a pas de texte : `null`. PUR.
 */
export function texteDuModele(s: CleSuiviReglable, cle: string, d: DonneesTexte, b?: Bibliotheque | null): { objet: string; texte: string } | null {
  const g = gabaritEnBase(b, cle);
  if (g !== null) return rendreGabarit(g, valeursDesChamps(s, d));
  if (estClePerso(cle) || estSupprime(b, cle)) return null;
  if (s === 'entretiens') return texteModeleEntretien(cle as CleModeleEntretien, { logement: d.logement, echeances: d.echeances ?? [], aujourdhui: d.aujourdhui, ...(d.rang !== undefined ? { rang: d.rang } : {}) });
  return texteModeleSuivi(s, cle as CleModeleSuivi, { logement: d.logement, echeance: d.echeance ?? null, aujourdhui: d.aujourdhui, ...(d.rang !== undefined ? { rang: d.rang } : {}),
    ...(d.biens !== undefined ? { biens: d.biens } : {}), ...(d.annee !== undefined ? { annee: d.annee } : {}) });
}
/** Le libellé d'un modèle (ajouté : son nom, même supprimé ; d'origine : son libellé ; inconnu : « Message libre »). PUR. */
export function libelleDuModele(s: CleSuiviReglable, cle: string | null, b?: Bibliotheque | null): string {
  if (cle === null) return 'Message libre';
  const m = modeleEnBase(b, cle);
  if (m !== undefined && m.origine === 'perso') return m.supprime ? `${m.nom} (supprimé)` : m.nom;
  return s === 'entretiens' ? libelleModeleEntretien(cle) : libelleModeleSuivi(s, cle);
}

// ── LE GABARIT D'UN MODÈLE D'ORIGINE (2a) : son texte du code, les variantes devenues des champs de fusion ───────────────────────────────────────────────
const S_ADRESSE = 'ⓐADRESSEⓐ'; const S_BIEN2 = 'ⓑBIEN2ⓑ'; const S_ENT = 'ⓔENTⓔ';
const S_ECHEANCE = '2031-03-17'; const S_RETARD = 487; const S_RANG = 73; const S_AUJ_FUTUR = '2030-11-02';
/**
 * Le gabarit à champs de fusion d'un modèle d'ORIGINE : son texte du code calculé sur des valeurs repères, puis chaque repère remplacé par son champ. La
 * variante retenue est celle de sa réserve (« Urgence » : la date dépassée ; sinon : la date à venir). Une épreuve le tient : rempli avec les mêmes données,
 * il redonne le texte du code. PUR.
 */
export function gabaritDepuisCode(s: CleSuiviReglable, cle: string): { objet: string; corps: string } | null {
  const cat = catalogueDuSuivi(s).find((m) => m.cle === cle);
  if (cat === undefined) return null;
  const aujourdhui = cat.reserve === 'urgence' ? ajouterJours(S_ECHEANCE, S_RETARD) : S_AUJ_FUTUR;
  const sansDate = s === 'entretiens' && (cle === 'p_demande' || cle === 'p_info_echange' || cle === 'p_info_message');
  const e: EcheanceEntretien = { entretienId: 1, sorte: 'autre', nom: S_ENT, dateAnniversaire: sansDate ? null : S_ECHEANCE, periodiciteMois: 12, issueDUneRealisation: false };
  const d: DonneesTexte = s === 'entretiens'
    ? { logement: S_ADRESSE, aujourdhui, rang: S_RANG, echeances: echeancesDuModele(cle as CleModeleEntretien, { echeances: [e] }, aujourdhui) }
    : { logement: S_ADRESSE, aujourdhui, rang: S_RANG, echeance: S_ECHEANCE, ...(s === 'taxe_fonciere' ? { biens: [{ logement: S_ADRESSE }, { logement: S_BIEN2 }], annee: 2031 } : {}) };
  const t = texteDuModele(s, cle, d, null);
  if (t === null) return null;
  const v = valeursDesChamps(s, d);
  const repl = (x: string): string => {
    let y = x;
    // les listes d'abord (elles contiennent l'adresse, les noms, les dates), puis les noms, les dates, le retard, le rang, l'adresse
    // (la liste des biens n'existe que pour la taxe foncière : ailleurs, « — {adresse} » n'est PAS une liste)
    for (const k of [...(s === 'taxe_fonciere' ? ['liste_biens'] : []), 'liste_entretiens', 'liste_entretiens_appel', 'equipements_concernes']) if (v[k] !== undefined && v[k] !== '') y = y.split(v[k]).join(`{${k}}`);
    if (s === 'entretiens') y = y.split(S_ENT).join('{noms_entretiens}');
    y = y.split(fr(S_ECHEANCE)).join('{date_echeance}');
    if (cat.reserve === 'urgence') y = y.split(v.jours_de_retard).join('{jours_de_retard}');
    y = y.split(`n°${S_RANG}`).join('n°{rang}');
    if (s === 'taxe_fonciere') y = y.split('2031').join('{annee}');
    return y.split(S_ADRESSE).join('{adresse_bien}');
  };
  return { objet: repl(t.objet), corps: repl(t.texte) };
}

// ── LES MENUS ET LES REFUS ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Les modèles de la bibliothèque d'une réserve, pour la fenêtre d'écriture d'une ligne (ceux de son destinataire) : les modèles AJOUTÉS, et — 🔴🔴 (Arno,
 * 04/12/2026) — les modèles d'ORIGINE dont la catégorie a été changée (ils quittent leur groupe d'origine pour leur nouvelle catégorie). PUR.
 */
export const ajoutesDeLaReserve = (b: Bibliotheque | null | undefined, reserves: readonly ReserveModele[], pour: 'locataire' | 'proprietaire'): ModeleEnBase[] =>
  (b?.modeles ?? []).filter((m) => !m.supprime && reserves.includes(m.reserve) && (m.origine === 'perso'
    ? (m.cle.startsWith('p_') ? 'proprietaire' : 'locataire') === pour
    : categorieChangee(b!.suivi, m.cle, b) && catalogueDuSuivi(b!.suivi).find((x) => x.cle === m.cle)?.pour === pour));
/** Un modèle d'origine proposé dans son groupe d'ORIGINE de la fenêtre d'écriture : vivant, et sa catégorie inchangée. PUR. */
export const aSaPlaceDOrigine = (s: CleSuiviReglable, cle: string, b: Bibliotheque | null | undefined): boolean => !estSupprime(b, cle) && !categorieChangee(s, cle, b);

/**
 * LE REFUS D'UN MODÈLE À L'ENVOI (le serveur, sur la catégorie DU MOMENT), avec la bibliothèque du suivi : un modèle supprimé, ou ajouté hors de sa réserve,
 * est refusé ; les modèles d'origine suivent les règles d'avant. Le message libre passe toujours. PUR.
 */
export function refusModeleBiblio(s: CleSuiviReglable, modele: string | null, ctx: { categorieSuivi?: StatutSuivi; reserveEntretien?: ReserveModeles | null;
  pour?: 'locataire' | 'proprietaire'; categorieEntretien?: StatutEcheance | null }, b?: Bibliotheque | null): string | null {
  if (modele === null) return null;
  if (estSupprime(b, modele)) return `Le modèle « ${libelleDuModele(s, modele, b)} » a été supprimé. Le mail n’est pas envoyé ; votre brouillon est conservé — choisissez un autre modèle ou écrivez un message libre.`;
  // 🔴🔴 (04/12/2026) un modèle d'origine dont la catégorie a changé : la règle des modèles ajoutés, sur sa catégorie ACTUELLE
  const deplace = categorieChangee(s, modele, b);
  if (estClePerso(modele) || deplace) {
    const m = modeleEnBase(b, modele);
    if (m === undefined || (m.origine !== 'perso' && !deplace)) return 'Ce modèle n’appartient pas à ce suivi. Le mail n’est pas envoyé ; votre brouillon est conservé — écrivez un message libre.';
    const pour = deplace ? catalogueDuSuivi(s).find((x) => x.cle === modele)!.pour : modele.startsWith('p_') ? 'proprietaire' : 'locataire';
    if (s === 'entretiens') {
      if (m.reserve === 'demande') return pour === 'proprietaire' && demandeProposee(ctx.categorieEntretien ?? null) ? null : `Le modèle « ${m.nom} » ne convient qu’en « Date à renseigner », au propriétaire. Le mail n’est pas envoyé ; votre brouillon est conservé.`;
      if (pour !== (ctx.pour ?? 'locataire')) return `Le modèle « ${m.nom} » ne s’adresse pas à ce destinataire. Le mail n’est pas envoyé ; votre brouillon est conservé.`;
      if (m.reserve === 'appel' || m.reserve === (ctx.reserveEntretien ?? null)) return null;
    } else if (reservesDeCategorie(ctx.categorieSuivi ?? 'a_jour').includes(m.reserve)) return null;
    return `Le modèle « ${m.nom} » ne convient plus à la catégorie de la ligne. Le mail n’est pas envoyé ; votre brouillon est conservé — choisissez un autre modèle.`;
  }
  return s === 'entretiens'
    ? refusModeleHorsReserve(modele as CleModeleEntretien, ctx.reserveEntretien ?? null, ctx.pour ?? 'locataire', ctx.categorieEntretien ?? null)
    : refusModeleSuivi(s, modele, ctx.categorieSuivi ?? 'a_jour');
}

/** La clé d'un modèle pour le destinataire du suivi annuel (`p_` : le propriétaire) ; un modèle ajouté garde sa clé. PUR. */
export const cleDuSuivi = (s: CleSuiviAnnuel, base: string): string => (estClePerso(base) ? base : cleModeleSuivi(s, base as never));

// ── 🔴🔴 (Arno, 03/12/2026) LE CODE COULEUR : DESTINATAIRE (la trame) ET CATÉGORIE (la pastille) ──────────────────────────────────────────────────────────
/** Le nom de chaque catégorie sur sa pastille, dans l'ordre chronologique du suivi. */
export const NOMS_CATEGORIE: Readonly<Record<ReserveModele, string>> = {
  demande: 'Demande initiale', rappel: 'Avant date anniversaire', urgence: 'Après date anniversaire', appel: 'Suite à un appel',
};
export const ORDRE_CATEGORIES: readonly ReserveModele[] = ['demande', 'rappel', 'urgence', 'appel'];
/**
 * Le bandeau de l'écran du suivi dont chaque catégorie prend la couleur : « Avant date anniversaire » = « Alerte » ; « Après date anniversaire » = « Dépassé »
 * (« Entretien dépassé ») ; « Demande initiale » = « Date à renseigner » ; « Suite à un appel » : aucun (neutre).
 */
export const BANDEAU_DE_LA_CATEGORIE: Readonly<Record<ReserveModele, StatutSuivi | null>> = { demande: 'date_a_renseigner', rappel: 'alerte', urgence: 'depasse', appel: null };
/** La pastille d'une catégorie : son nom, et la couleur de son bandeau (la source commune). PUR. */
/**
 * 🔴🔴 (Arno, 04/12/2026) LE NOM AFFICHÉ d'une catégorie, suivi par suivi : la Taxe foncière parle d'ÉCHÉANCE (« Avant l’échéance » / « Après l’échéance ») ;
 * les autres suivis, de date anniversaire. Affichage seulement : les identifiants (« rappel », « urgence ») ne changent pas. PUR.
 */
export function nomCategorie(r: ReserveModele, suivi?: CleSuiviReglable | null): string {
  if (suivi === 'taxe_fonciere' && r === 'rappel') return 'Avant l’échéance';
  if (suivi === 'taxe_fonciere' && r === 'urgence') return 'Après l’échéance';
  return NOMS_CATEGORIE[r];
}
export const pastilleDeCategorie = (r: ReserveModele, suivi?: CleSuiviReglable | null): { nom: string } & ReturnType<typeof couleurDuBandeau> => ({ nom: nomCategorie(r, suivi), ...couleurDuBandeau(BANDEAU_DE_LA_CATEGORIE[r]) });

/** La catégorie et le destinataire d'un modèle du suivi (d'origine : le catalogue ; ajouté : la base) ; inconnu : `undefined`. PUR. */
export function profilDuModele(s: CleSuiviReglable, cle: string, b?: Bibliotheque | null): { reserve: ReserveModele; pour: 'locataire' | 'proprietaire' } | undefined {
  const m = modeleEnBase(b, cle);
  if (m !== undefined && m.origine === 'perso') return { reserve: m.reserve, pour: cle.startsWith('p_') ? 'proprietaire' : 'locataire' };
  const cat = catalogueDuSuivi(s).find((x) => x.cle === cle);
  // 🔴🔴 (04/12/2026) un modèle d'origine : sa catégorie ACTUELLE
  return cat === undefined ? undefined : { reserve: categorieChangee(s, cle, b) ? m!.reserve : cat.reserve, pour: cat.pour };
}
/** Le tri de la carte : d'abord les modèles au LOCATAIRE, puis au PROPRIÉTAIRE ; à l'intérieur, par catégorie dans l'ordre chronologique ; puis l'ordre reçu. PUR. */
export function trierModeles<T extends { pour: 'locataire' | 'proprietaire'; reserve: ReserveModele }>(l: readonly T[]): T[] {
  return l.map((m, i) => ({ m, i })).sort((a, b) => (a.m.pour === b.m.pour ? 0 : a.m.pour === 'locataire' ? -1 : 1)
    || ORDRE_CATEGORIES.indexOf(a.m.reserve) - ORDRE_CATEGORIES.indexOf(b.m.reserve) || a.i - b.i).map((x) => x.m);
}
