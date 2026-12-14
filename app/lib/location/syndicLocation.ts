import { contactVersSaisie, type ContactForm } from '../gestion/syndics';
import { bienEnGestion } from '../gestion/bienEnGestion';
/**
 * TUILE LOCATION — LE SYNDIC DU BIEN : les formes échangées entre l'écran et le serveur. MODULE PUR (aucune base).
 * Voir `syndicLocationRepo.ts` (fonctions de la Gestion) et `BlocSyndicBien.tsx` (l'écran).
 */
export interface SyndicSuggere { id: number; nom: string; ville: string | null; motif: string }

export interface NouveauContactSyndic {
  civilite?: 'M.' | 'Mme' | null; prenom?: string; nom?: string; fonction?: string; email?: string; telephone?: string;
  /** 🔴 (Arno, 29/11/2026, 14h48, point 3) la saisie ENTIÈRE du composant d'édition de la fiche syndic (`contactVersSaisie` : titre, civilité, prénom, nom,
   *  téléphones et e-mails libellés, e-mails en doublon confirmés) ; les champs à plat ci-dessus n'en sont que le résumé affiché. Absente : l'ancienne forme. */
  saisie?: unknown;
}

export interface SyndicDuBien { id: number; contactsIds?: number[]; nouveauxContacts?: NouveauContactSyndic[] }

/**
 * 🔴🔴 LE SYNDIC D'UN BIEN, UNE SEULE RÈGLE (Arno, 14/12/2026 : « Modifier » (D), puis « aligne la ligne « Copropriété › Syndic » du résumé de la fiche
 * sur le syndic de la copropriété (même source que le bouton Syndic et que « Modifier »). Aucune donnée modifiée. ») : celui que le bien porte lui-même ;
 * à défaut, celui de sa COPROPRIÉTÉ — celui du bouton « Syndic » de la fiche. `deLaCopropriete` : repris de la copropriété, jamais écrit sur le bien sans
 * un choix. PUR.
 */
export function syndicDuBienAffiche<S extends { id: number; nom: string }>(duBien: S | null, deLaCopropriete: S | null): (S & { deLaCopropriete?: true }) | null {
  if (duBien !== null) return duBien;
  return deLaCopropriete === null ? null : { ...deLaCopropriete, deLaCopropriete: true as const };
}

// ── LE DÉTAIL DU SYNDIC : LES BIENS GÉRÉS, PAR ADRESSE D'IMMEUBLE (Arno, 17/10/2026) ───────────────────────────────────

export interface LotDuDetail {
  id: number; numero: string; adresse: string | null; commune: string | null; type?: string | null; proprietaires?: string[];
  /** 🔴 Arno (19/11/2026) — le statut de gestion (définition partagée `bienEnGestion`) ; absents : en gestion (lecture d'avant). */
  fin?: string | null; statut?: 'en_gestion' | 'ancienne_gestion' | 'location_seule';
}
export interface CoproDuDetail { libelle: string; codePostal: string | null; commune: string | null; lots: readonly LotDuDetail[] }
export interface GroupeAdresse { adresse: string; codePostal: string | null; commune: string | null; lots: LotDuDetail[] }

const plat = (t: string | null | undefined): string => (t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** « 12bis rue des Lilas » → { numero: 12, suffixe: 'bis', voie: 'rue des lilas' } ; sans numéro : numero null. PUR. */
export function decouperAdresse(brut: string | null | undefined): { numero: number | null; suffixe: string; voie: string } {
  const t = plat(brut);
  const m = /^(\d+)\s*([a-z]{0,4})\b[\s,]*(.*)$/.exec(t);
  if (m === null) return { numero: null, suffixe: '', voie: t };
  return { numero: Number(m[1]), suffixe: m[2] ?? '', voie: (m[3] ?? '').trim() };
}

/**
 * « Immeubles et biens gérés, regroupés PAR ADRESSE d'immeuble, triés par commune puis par voie puis par numéro ; sous chaque
 * adresse, ses lots. » (Arno) L'adresse d'un lot est la sienne (une copropriété peut avoir plusieurs adresses), à défaut celle
 * de sa copropriété ; une copropriété sans bien du portefeuille garde sa ligne. PUR.
 */
export function grouperBiensParAdresse(copros: readonly CoproDuDetail[]): GroupeAdresse[] {
  const groupes = new Map<string, GroupeAdresse>();
  const ajouter = (adresse: string, codePostal: string | null, commune: string | null, lot: LotDuDetail | null): void => {
    const cle = `${plat(commune)}|${plat(adresse)}`;
    const g = groupes.get(cle) ?? { adresse, codePostal, commune, lots: [] };
    if (lot !== null && !g.lots.some((x) => x.id === lot.id)) g.lots.push(lot);
    groupes.set(cle, g);
  };
  for (const c of copros) {
    if (c.lots.length === 0) ajouter(c.libelle, c.codePostal, c.commune, null);
    for (const l of c.lots) ajouter((l.adresse ?? '').trim() || c.libelle, c.codePostal, l.commune ?? c.commune, l);
  }
  const num = (n: string): number => (/^\d+$/.test(n) ? Number(n) : Number.MAX_SAFE_INTEGER);
  return [...groupes.values()]
    .map((g) => ({ ...g, lots: [...g.lots].sort((a, b) => num(a.numero) - num(b.numero) || a.numero.localeCompare(b.numero, 'fr')) }))
    .sort((a, b) => {
      const ca = plat(a.commune).localeCompare(plat(b.commune), 'fr');
      if (ca !== 0) return ca;
      const da = decouperAdresse(a.adresse);
      const db = decouperAdresse(b.adresse);
      return da.voie.localeCompare(db.voie, 'fr') || (da.numero ?? Number.MAX_SAFE_INTEGER) - (db.numero ?? Number.MAX_SAFE_INTEGER)
        || da.suffixe.localeCompare(db.suffixe, 'fr');
    });
}

/**
 * 🔴 Arno (19/11/2026) — « Immeubles et biens gérés » : la liste principale ne montre que les biens EN GESTION ACTUELLE ; ceux qui ne le sont plus
 * vont dans la rubrique repliée « Ancienne gestion (N) », au même format (rien n'est supprimé ni masqué définitivement). La règle : `bienEnGestion`,
 * la même que la carte du bien et l'annuaire. Une copropriété sans aucun bien du portefeuille garde sa ligne dans la liste principale ; une
 * copropriété dont tous les biens sont d'ancienne gestion n'y apparaît plus (elle est dans la rubrique). PUR.
 */
export function grouperBiensSelonGestion(copros: readonly CoproDuDetail[]): { enGestion: GroupeAdresse[]; ancienne: GroupeAdresse[]; nbAnciens: number } {
  const en = (l: LotDuDetail): boolean => bienEnGestion({ fin: l.fin ?? null, ...(l.statut ? { statut: l.statut } : {}) });
  const principal = copros
    .filter((c) => c.lots.length === 0 || c.lots.some(en))
    .map((c) => ({ ...c, lots: c.lots.filter(en) }));
  const anciens = copros.map((c) => ({ ...c, lots: c.lots.filter((l) => !en(l)) })).filter((c) => c.lots.length > 0);
  return { enGestion: grouperBiensParAdresse(principal), ancienne: grouperBiensParAdresse(anciens), nbAnciens: anciens.reduce((n, c) => n + c.lots.length, 0) };
}

// ── LE DÉTAIL DU SYNDIC : LES CONTACTS DE CETTE ADRESSE EN TÊTE (Arno, 18/10/2026) ─────────────────────────────────────

/**
 * Les clés d'immeuble de l'adresse du bien : la copropriété proposée et ses adresses secondaires (même immeuble). PUR.
 */
export function clesDeLAdresse(coproCle: string, coproprietes: readonly { cle: string; adresses?: readonly { cle: string }[] }[]): Set<string> {
  const cles = new Set<string>([coproCle]);
  for (const c of coproprietes) {
    const toutes = [c.cle, ...(c.adresses ?? []).map((a) => a.cle)];
    if (toutes.includes(coproCle)) for (const k of toutes) cles.add(k);
  }
  return cles;
}

/**
 * « Les contacts déjà associés à un bien de CETTE adresse (même immeuble) passent EN TÊTE de liste, avec un repère
 * distinctif ; les autres suivent. » (Arno) L'ordre de l'annuaire est gardé à l'intérieur de chaque groupe. PUR.
 */
export function ordonnerContactsSyndic<T extends { immeubles: readonly string[] }>(contacts: readonly T[], cles: ReadonlySet<string>):
  { contact: T; associe: boolean }[] {
  const vus = contacts.map((contact) => ({ contact, associe: contact.immeubles.some((k) => cles.has(k)) }));
  return [...vus.filter((x) => x.associe), ...vus.filter((x) => !x.associe)];
}

/**
 * 🔴 (Arno, 29/11/2026, 14h48, point 3) le contact saisi dans le composant de la fiche syndic → ce qui part avec le bien : la saisie ENTIÈRE (`saisie`, lue
 * au serveur par la fiche syndic), et son résumé à plat (nom, fonction, premier téléphone, premier e-mail) pour la puce « nouveau ». PUR.
 */
export function nouveauContactDuFormulaire(c: ContactForm): NouveauContactSyndic {
  const saisie = contactVersSaisie(c);
  return { civilite: c.civilite ?? null, prenom: c.prenom, nom: c.nom, fonction: saisie.titre,
    telephone: saisie.coordonnees.find((k) => k.sorte === 'telephone' && k.valeur !== '')?.valeur ?? '',
    email: saisie.coordonnees.find((k) => k.sorte === 'email' && k.valeur.trim() !== '')?.valeur ?? '', saisie };
}
