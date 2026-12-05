/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS AU PROPRIÉTAIRE — LE CATALOGUE DES CHAMPS (Arno, 05/12/2026). MODULE PUR. ═══════════════════════════════
 *
 * La SEULE liste des champs qu'une demande peut porter (docs/COMPLEMENT_PROPRIETAIRE.md § 2). Chaque champ dit s'il entre dans la
 * complétude, s'il est ENVOYABLE au propriétaire (et pourquoi), son type et sa validation STRICTE. La modale, la page publique, le
 * serveur et le recopiage lisent tous ce module : une clé absente d'ici n'existe pas.
 *
 * Règles d'Arno : tout ce qui décrit notre organisation interne n'est JAMAIS envoyable ; aucun champ fichier en v1 ; une fiche
 * propriétaire complète = nom, prénom, adresse de résidence principale, au moins un téléphone, au moins un e-mail.
 */
import {
  CHAUFFAGES, CLASSES_DPE, DPE_NON_SOUMIS, EPOQUES_CONSTRUCTION, LIBELLE_DPE_NON_SOUMIS, LIBELLE_SITUATION_PARKING, LIBELLE_TYPE_LOCAL,
  LIBELLE_TYPE_LOGEMENT, LIBELLE_TYPE_PARKING, SITUATIONS_PARKING, TYPES_LOCAL, TYPES_LOGEMENT, TYPES_PARKING, type Famille,
} from '../bienComplet';

export type TypeChamp = 'liste' | 'ouiNon' | 'entier' | 'nombre' | 'date' | 'texte' | 'email' | 'telephone' | 'adresse';
export type BlocComplement = 'identite' | 'situation' | 'bien' | 'copropriete' | 'caracteristiques';
export type CibleChamp = 'bien' | 'proprietaire';

export interface Option { valeur: string; libelle: string }

export interface DescripteurChamp {
  cle: string;
  libelle: string;
  bloc: BlocComplement;
  cible: CibleChamp;
  /** Les familles de bien où le champ existe (absent : toutes ; sans objet pour le propriétaire). */
  familles?: readonly Famille[];
  type: TypeChamp;
  options?: readonly Option[];
  /** Longueur maximale d'un texte (refus au-delà, jamais tronqué). */
  max?: number;
  /** La phrase d'aide sous le champ (page publique comme modale). */
  aide?: string;
  /** 🔴 (Arno, 05/12/2026) une ADRESSE : l'intitulé ROUGE au-dessus du bloc (« Adresse principale », « Logement loué », « Annexe — Parking »…) */
  intitule?: string;
  /** Le champ peut-il être demandé au propriétaire ? (`raison` dit pourquoi, dans le tableau du § 2) */
  envoyable: boolean;
  raison: string;
}

/** Le titre des blocs, dans l'ordre du formulaire (l'identité du propriétaire d'abord). */
export const BLOCS: readonly { bloc: BlocComplement; titre: string }[] = [
  { bloc: 'identite', titre: 'Vos coordonnées' },
  { bloc: 'situation', titre: 'Adresse et situation' },
  { bloc: 'bien', titre: 'Le bien' },
  { bloc: 'copropriete', titre: 'Copropriété' },
  { bloc: 'caracteristiques', titre: 'Caractéristiques complémentaires' },
];
/** Le titre interne (modale) du bloc d'identité : « Vos coordonnées » est le mot de la page du propriétaire. */
export const TITRE_IDENTITE_INTERNE = 'Le propriétaire';

const OUI_NON: readonly Option[] = [{ valeur: 'oui', libelle: 'Oui' }, { valeur: 'non', libelle: 'Non' }];
const opts = (l: readonly string[], lib?: Record<string, string>): Option[] => l.map((v) => ({ valeur: v, libelle: lib?.[v] ?? v }));
const LOGEMENT_LOCAL: readonly Famille[] = ['logement', 'local'];

export const CATALOGUE: readonly DescripteurChamp[] = [
  // ── Le propriétaire ──
  { cle: 'prenom', libelle: 'Prénom', bloc: 'identite', cible: 'proprietaire', type: 'texte', max: 100, envoyable: true, raison: 'Identité du propriétaire.' },
  { cle: 'adresseResidence', libelle: 'Adresse de résidence principale', bloc: 'identite', cible: 'proprietaire', type: 'adresse', envoyable: true, intitule: 'Adresse principale',
    aide: 'Adresse introuvable ? Laissez cette rubrique vide et indiquez-la dans le champ Commentaires.',
    raison: 'Recopiée si la Base Adresse Nationale la retrouve, sinon proposée.' },
  { cle: 'telephone', libelle: 'Téléphone', bloc: 'identite', cible: 'proprietaire', type: 'telephone', envoyable: true, raison: 'Ajouté à la fiche, jamais à la place d’un numéro.' },
  { cle: 'email', libelle: 'E-mail', bloc: 'identite', cible: 'proprietaire', type: 'email', envoyable: true, raison: 'Ajouté à la fiche, jamais à la place d’une adresse.' },
  // ── Adresse et situation ──
  { cle: 'etage', libelle: 'Étage', bloc: 'situation', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'texte', max: 10, aide: 'Par exemple : RDC, 3, 3e.', envoyable: true, raison: 'Texte court.' },
  { cle: 'ascenseur', libelle: 'Ascenseur', bloc: 'situation', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'ouiNon', options: OUI_NON, envoyable: true, raison: 'Oui / Non.' },
  // ── Le bien ──
  { cle: 'typeLogement', libelle: 'Type de logement', bloc: 'bien', cible: 'bien', familles: ['logement'], type: 'liste',
    options: opts(TYPES_LOGEMENT, LIBELLE_TYPE_LOGEMENT), envoyable: true, raison: 'Liste fermée.' },
  { cle: 'typeLocal', libelle: 'Type de local', bloc: 'bien', cible: 'bien', familles: ['local'], type: 'liste',
    options: opts(TYPES_LOCAL, LIBELLE_TYPE_LOCAL), envoyable: true, raison: 'Liste fermée.' },
  { cle: 'parkingType', libelle: 'Type de parking', bloc: 'bien', cible: 'bien', familles: ['parking'], type: 'liste',
    options: opts(TYPES_PARKING, LIBELLE_TYPE_PARKING), envoyable: true, raison: 'Liste fermée.' },
  { cle: 'parkingSituation', libelle: 'Situation du parking', bloc: 'bien', cible: 'bien', familles: ['parking'], type: 'liste',
    options: opts(SITUATIONS_PARKING, LIBELLE_SITUATION_PARKING), envoyable: true, raison: 'Liste fermée.' },
  { cle: 'meuble', libelle: 'Meublé', bloc: 'bien', cible: 'bien', familles: ['logement'], type: 'ouiNon', options: OUI_NON, envoyable: true, raison: 'Oui / Non.' },
  { cle: 'nombrePieces', libelle: 'Nombre de pièces', bloc: 'bien', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'entier', envoyable: true, raison: 'Entier de 1 à 50.' },
  { cle: 'surfaceHabitableM2', libelle: 'Surface habitable (m²)', bloc: 'bien', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'nombre', envoyable: true, raison: 'Nombre positif.' },
  { cle: 'surfaceCarrezM2', libelle: 'Surface Carrez/Boutin (m²)', bloc: 'bien', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'nombre', envoyable: true, raison: 'Nombre positif.' },
  { cle: 'surfaceM2', libelle: 'Surface (m²)', bloc: 'bien', cible: 'bien', familles: ['parking'], type: 'nombre', envoyable: true, raison: 'Nombre positif.' },
  // ── Copropriété ──
  { cle: 'copropriete', libelle: 'Le bien est-il en copropriété ?', bloc: 'copropriete', cible: 'bien', type: 'ouiNon', options: OUI_NON, envoyable: true, raison: 'Oui / Non.' },
  { cle: 'numLotCopro', libelle: 'N° de lot de copropriété', bloc: 'copropriete', cible: 'bien', type: 'texte', max: 40, aide: 'Seulement si le bien est en copropriété.',
    envoyable: true, raison: 'Texte court.' },
  { cle: 'idFiscal', libelle: 'Identifiant fiscal du bien', bloc: 'copropriete', cible: 'bien', type: 'texte', max: 40,
    aide: 'Il figure sur l’avis de taxe foncière (12 chiffres en général).', envoyable: true, raison: 'Texte de 40 caractères au plus.' },
  { cle: 'syndic', libelle: 'Syndic', bloc: 'copropriete', cible: 'bien', type: 'texte', envoyable: false,
    raison: 'Se choisit dans notre annuaire des syndics (registre interne).' },
  { cle: 'chargesCopro', libelle: 'Paiement des charges de copropriété', bloc: 'copropriete', cible: 'bien', type: 'liste',
    options: [{ valeur: 'proprietaire', libelle: 'Propriétaire' }, { valeur: 'agence', libelle: 'Agence' }], envoyable: false,
    raison: 'Organisation interne (agence / propriétaire).' },
  // ── Caractéristiques complémentaires ──
  { cle: 'epoqueConstruction', libelle: 'Époque de construction', bloc: 'caracteristiques', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'liste',
    options: opts(EPOQUES_CONSTRUCTION), envoyable: true, raison: 'Liste fermée.' },
  { cle: 'chauffage', libelle: 'Chauffage', bloc: 'caracteristiques', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'liste', options: opts(CHAUFFAGES),
    envoyable: true, raison: 'Liste fermée.' },
  { cle: 'dpeClasse', libelle: 'DPE : classe énergie', bloc: 'caracteristiques', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'liste',
    options: [...opts(CLASSES_DPE), { valeur: DPE_NON_SOUMIS, libelle: LIBELLE_DPE_NON_SOUMIS }], envoyable: true, raison: 'A à G, ou « Non soumis ».' },
  { cle: 'dpeDate', libelle: 'DPE : date du diagnostic', bloc: 'caracteristiques', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'date',
    aide: 'Sauf « Non soumis ».', envoyable: true, raison: 'Date valide, jamais dans le futur.' },
  { cle: 'assurancePno', libelle: 'Assurance propriétaire non occupant (PNO)', bloc: 'caracteristiques', cible: 'bien', type: 'ouiNon', options: OUI_NON,
    envoyable: true, raison: 'Oui / Non.' },
  { cle: 'pnoDateAnniversaire', libelle: 'Assurance PNO : date anniversaire du contrat', bloc: 'caracteristiques', cible: 'bien', type: 'date',
    aide: 'Seulement si vous avez une assurance PNO.', envoyable: true, raison: 'Date valide.' },
  { cle: 'entretien', libelle: 'Entretien à prévoir', bloc: 'caracteristiques', cible: 'bien', familles: LOGEMENT_LOCAL, type: 'texte', envoyable: false,
    raison: 'Liste structurée (chaudière, ramonage, dates, périodicités) : à compléter par l’agence en v1.' },
];

const PAR_CLE = new Map(CATALOGUE.map((d) => [d.cle, d]));

/**
 * 🔴🔴 L'INTITULÉ ROUGE D'UN BLOC D'ADRESSE (Arno, 05/12/2026) — la règle pour TOUT bloc d'adresse, d'aujourd'hui ou de demain : la résidence
 * principale du propriétaire → « Adresse principale » ; le logement loué → « Logement loué » ; une annexe → « Annexe — <type> » (Parking, Cave,
 * Box, Autre…). Une adresse inconnue de cette règle garde un intitulé : son libellé. PUR.
 */
export const TYPES_ANNEXE_INTITULE: Record<string, string> = { parking: 'Parking', cave: 'Cave', box: 'Box', autre: 'Autre' };
export function intituleAdresse(cle: string): string {
  const d = PAR_CLE.get(cle);
  if (d?.intitule) return d.intitule;
  if (cle === 'adresseResidence') return 'Adresse principale';
  if (cle === 'adresseLogement') return 'Logement loué';
  const annexe = /^adresseAnnexe_?([a-z]+)?$/i.exec(cle);
  if (annexe !== null) return annexe[1] ? `Annexe — ${TYPES_ANNEXE_INTITULE[annexe[1].toLowerCase()] ?? annexe[1]}` : 'Annexe';
  return d?.libelle ?? 'Adresse';
}
export const descripteur = (cle: string): DescripteurChamp | undefined => PAR_CLE.get(cle);
export const CLES_ENVOYABLES: ReadonlySet<string> = new Set(CATALOGUE.filter((d) => d.envoyable).map((d) => d.cle));

/** Les sous-champs d'une adresse (noms des champs du formulaire public : `<cle>_<partie>`). */
export const PARTIES_ADRESSE = ['voie', 'codePostal', 'commune'] as const;
export type AdresseSaisie = { voie: string; codePostal: string; commune: string };

/* ══ LA COMPLÉTUDE ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/** Ce qu'on sait du bien (valeurs de la fiche ou du formulaire, textes ou valeurs brutes ; vide = manquant). */
export interface EtatBien {
  famille: Famille | null;
  etage?: unknown; ascenseur?: unknown; typeLogement?: unknown; typeLocal?: unknown; parkingType?: unknown; parkingSituation?: unknown; meuble?: unknown;
  nombrePieces?: unknown; surfaceHabitableM2?: unknown; surfaceCarrezM2?: unknown; surfaceM2?: unknown; copropriete?: unknown; numLotCopro?: unknown;
  idFiscal?: unknown; syndic?: unknown; chargesCopro?: unknown; epoqueConstruction?: unknown; chauffage?: unknown; dpeClasse?: unknown; dpeDate?: unknown;
  assurancePno?: unknown; pnoDateAnniversaire?: unknown; entretien?: unknown;
}
/** Ce qu'on sait du propriétaire. */
export interface EtatProprietaire { prenom?: unknown; adresse?: unknown; telephones: number; emails: number }

export const estVide = (v: unknown): boolean => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const ouiNonDe = (v: unknown): boolean | null => (v === true || v === 'oui' ? true : v === false || v === 'non' ? false : null);

/** Les clés du BIEN qui manquent, dans l'ordre du catalogue (envoyables ou non). PUR. */
export function manquesBien(b: EtatBien): string[] {
  if (b.famille === null) return [];
  const famille = b.famille;
  const copro = ouiNonDe(b.copropriete);
  const pno = ouiNonDe(b.assurancePno);
  const r: string[] = [];
  for (const d of CATALOGUE) {
    if (d.cible !== 'bien') continue;
    if (d.familles !== undefined && !d.familles.includes(famille)) continue;
    // Les champs conditionnels : demandés tant que la condition n'est pas fausse (le propriétaire peut répondre aux deux d'un coup).
    if ((d.cle === 'numLotCopro' || d.cle === 'syndic' || d.cle === 'chargesCopro') && copro === false) continue;
    if ((d.cle === 'syndic' || d.cle === 'chargesCopro') && copro !== true) continue;
    if (d.cle === 'pnoDateAnniversaire' && pno === false) continue;
    if (d.cle === 'dpeDate' && b.dpeClasse === DPE_NON_SOUMIS) continue;
    const v = (b as unknown as Record<string, unknown>)[d.cle];
    if (estVide(v)) r.push(d.cle);
  }
  return r;
}

/** Les clés du PROPRIÉTAIRE qui manquent (prénom, adresse, téléphone, e-mail). PUR. */
export function manquesProprietaire(p: EtatProprietaire): string[] {
  const r: string[] = [];
  if (estVide(p.prenom)) r.push('prenom');
  if (estVide(p.adresse)) r.push('adresseResidence');
  if (p.telephones === 0) r.push('telephone');
  if (p.emails === 0) r.push('email');
  return r;
}

/** Une demande ne porte que des clés ENVOYABLES, connues, sans doublon — dans l'ordre du catalogue (celui du formulaire). PUR. */
export function clesDemandables(cles: readonly unknown[]): string[] {
  const voulues = new Set(cles.filter((c): c is string => typeof c === 'string' && CLES_ENVOYABLES.has(c)));
  return CATALOGUE.map((d) => d.cle).filter((c) => voulues.has(c));
}

/* ══ LA VALIDATION STRICTE D'UNE RÉPONSE (page publique ; refaite par le code interne avant recopiage) ═══════════════════════════════════ */

export type ValeurNormalisee = string | number | boolean | AdresseSaisie;
export type IssueValidation =
  | { ok: true; valeurs: Record<string, ValeurNormalisee> }
  | { ok: false; raison: 'champ' | 'valeur' | 'taille'; cles: string[]; erreurs: Record<string, string> };

/** Un texte acceptable : pas de caractère de contrôle, pas de balise. */
const TEXTE_SUR = /^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]*$/;
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
/** La longueur brute au-delà de laquelle un champ est refusé d'office (avant toute autre lecture). */
export const LONGUEUR_BRUTE_MAX = 300;
export const COMMENTAIRE_MAX = 4000;

function dateValide(t: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m === null) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) && Number(m[1]) >= 1900 && Number(m[1]) <= 2100;
}

/** Une valeur d'un champ, déjà réduite à une chaîne non vide. Rend la valeur normalisée, ou le motif du refus. PUR. */
export function validerValeur(d: DescripteurChamp, brut: string, aujourdhui: string): { ok: true; valeur: ValeurNormalisee } | { ok: false; motif: string } {
  const t = brut.trim();
  // un champ d'UNE ligne : ni tabulation ni retour à la ligne (audit du 05/12/2026 : ils remonteraient dans un en-tête de mail ailleurs)
  if (!TEXTE_SUR.test(t) || /[\t\r\n]/.test(t)) return { ok: false, motif: 'Caractères non autorisés.' };
  switch (d.type) {
    case 'liste':
    case 'ouiNon': {
      const o = (d.options ?? []).find((x) => x.valeur === t);
      if (o === undefined) return { ok: false, motif: 'Choisissez une valeur de la liste.' };
      return { ok: true, valeur: d.type === 'ouiNon' ? t === 'oui' : t };
    }
    case 'entier': {
      if (!/^\d{1,2}$/.test(t)) return { ok: false, motif: 'Un nombre entier de 1 à 50.' };
      const n = Number(t);
      return n >= 1 && n <= 50 ? { ok: true, valeur: n } : { ok: false, motif: 'Un nombre entier de 1 à 50.' };
    }
    case 'nombre': {
      const s = t.replace(/[\s  ]/g, '').replace(',', '.');
      if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return { ok: false, motif: 'Un nombre de m², par exemple 41,8.' };
      const n = Number(s);
      return n > 0 && n <= 100_000 ? { ok: true, valeur: n } : { ok: false, motif: 'Un nombre de m² positif.' };
    }
    case 'date': {
      if (!dateValide(t)) return { ok: false, motif: 'Une date valide.' };
      if (d.cle === 'dpeDate' && t > aujourdhui) return { ok: false, motif: 'La date du diagnostic ne peut pas être dans le futur.' };
      return { ok: true, valeur: t };
    }
    case 'email': {
      if (t.length > 254 || !EMAIL.test(t)) return { ok: false, motif: 'Une adresse e-mail valide.' };
      return { ok: true, valeur: t.toLowerCase() };
    }
    case 'telephone': {
      if (!/^[+0-9 ().-]{8,20}$/.test(t) || (t.match(/\d/g) ?? []).length < 8) return { ok: false, motif: 'Un numéro de téléphone valide.' };
      return { ok: true, valeur: t };
    }
    case 'texte': {
      if (t.length > (d.max ?? 100)) return { ok: false, motif: `${d.max ?? 100} caractères au plus.` };
      return { ok: true, valeur: d.cle === 'idFiscal' ? t.replace(/\s+/g, '') : t };
    }
    default:
      return { ok: false, motif: 'Champ inconnu.' };
  }
}

/**
 * La réponse du formulaire public (`champs` : nom → valeur, tels que reçus) contre la liste des clés DEMANDÉES. Tout nom qui n'est
 * pas un champ demandé (ou une partie d'adresse demandée) fait refuser la réponse ENTIÈRE (`raison: 'champ'`). Un champ laissé vide
 * est simplement absent. PUR.
 */
export function validerReponse(demandees: readonly string[], champs: Readonly<Record<string, string>>, aujourdhui: string): IssueValidation {
  const permis = new Set<string>();
  for (const c of demandees) {
    const d = descripteur(c);
    if (d === undefined || !d.envoyable) continue;
    // une adresse : ses trois parties et la SIGNATURE de la suggestion choisie (vérifiée par la page publique avant le dépôt)
    if (d.type === 'adresse') { for (const p of PARTIES_ADRESSE) permis.add(`${c}_${p}`); permis.add(`${c}_signature`); }
    else permis.add(c);
  }
  const intrus = Object.keys(champs).filter((k) => !permis.has(k));
  if (intrus.length > 0) return { ok: false, raison: 'champ', cles: intrus.slice(0, 20), erreurs: {} };
  const trop = Object.entries(champs).filter(([, v]) => typeof v !== 'string' || v.length > LONGUEUR_BRUTE_MAX).map(([k]) => k);
  if (trop.length > 0) return { ok: false, raison: 'taille', cles: trop, erreurs: Object.fromEntries(trop.map((k) => [k, `${LONGUEUR_BRUTE_MAX} caractères au plus.`])) };

  const valeurs: Record<string, ValeurNormalisee> = {};
  const erreurs: Record<string, string> = {};
  for (const c of demandees) {
    const d = descripteur(c);
    if (d === undefined || !d.envoyable) continue;
    if (d.type === 'adresse') {
      const voie = (champs[`${c}_voie`] ?? '').trim();
      const cp = (champs[`${c}_codePostal`] ?? '').trim();
      const commune = (champs[`${c}_commune`] ?? '').trim();
      if (voie === '' && cp === '' && commune === '') continue;
      if (voie === '' || cp === '' || commune === '') { erreurs[c] = 'Indiquez la voie, le code postal et la commune.'; continue; }
      if (![voie, cp, commune].every((x) => TEXTE_SUR.test(x) && !/[\t\r\n]/.test(x))) { erreurs[c] = 'Caractères non autorisés.'; continue; }
      if (voie.length > 200 || commune.length > 100) { erreurs[c] = 'Adresse trop longue.'; continue; }
      if (!/^\d{5}$/.test(cp)) { erreurs[c] = 'Le code postal compte 5 chiffres.'; continue; }
      valeurs[c] = { voie, codePostal: cp, commune };
      continue;
    }
    const brut = champs[c];
    if (brut === undefined || brut.trim() === '') continue;
    const v = validerValeur(d, brut, aujourdhui);
    if (v.ok) valeurs[c] = v.valeur; else erreurs[c] = v.motif;
  }
  if (Object.keys(erreurs).length > 0) return { ok: false, raison: 'valeur', cles: Object.keys(erreurs), erreurs };
  return { ok: true, valeurs };
}

/** Un commentaire du propriétaire : texte libre, borné, sans caractère de contrôle (les sauts de ligne sont gardés). PUR. */
export function validerCommentaire(brut: unknown): { ok: true; texte: string | null } | { ok: false } {
  if (brut === undefined || brut === null) return { ok: true, texte: null };
  if (typeof brut !== 'string' || brut.length > COMMENTAIRE_MAX) return { ok: false };
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(brut)) return { ok: false };
  const t = brut.replace(/\r\n?/g, '\n').trim();
  return { ok: true, texte: t === '' ? null : t };
}

/** Les rubriques d'une demande, regroupées par bloc dans l'ordre du formulaire (le mail les liste, la page les montre). PUR. */
export function rubriquesParBloc(cles: readonly string[]): { bloc: BlocComplement; titre: string; champs: DescripteurChamp[] }[] {
  return BLOCS.map((b) => ({ ...b, champs: CATALOGUE.filter((d) => d.bloc === b.bloc && d.envoyable && cles.includes(d.cle)) }))
    .filter((b) => b.champs.length > 0);
}
