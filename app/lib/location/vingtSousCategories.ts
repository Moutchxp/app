import { classerVingtPourcent, coordonneesDuContact, datesManquantesVisibles, filtrerVingtPourcent, locatairesDeLaLigne, nomContactAffiche, rechercheActive,
  type GroupeManquant, type LigneVingtPourcent, type MailVingtEnvoye, type SuiviVingtLu } from './vingtPourcent';

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 11h08) LES DEUX SOUS-CATÉGORIES DE « DATES / COPROPRIÉTÉS MANQUANTES » ═════════════════════════════════════════════════
 *
 * « Dans la catégorie "Dates / copropriétés manquantes", lorsque l'on ouvre cette catégorie, il faut avant d'afficher les lignes des locataires faire 2
 * sous-catégories matérialisées en 2 lignes distinctes : une catégorie "Aucune demande en cours" (avec une icône d'enveloppe barrée pour matérialiser
 * qu'aucun envoi mail n'a été effectué depuis la boîte mail de ce module) et une autre "Mail envoyé, demande en cours" (avec une icône d'enveloppe avec une
 * flèche pour matérialiser l'envoi depuis ce module). Chaque ligne locataire doit être obligatoirement dans une seule de ces 2 catégories. »
 *
 *   · LA RÈGLE : une ligne (une sortie) est dans « Mail envoyé, demande en cours » si au moins un mail est RÉELLEMENT parti de son « Envoyer un mail »
 *     (n'importe quel modèle ou message libre) — c'est `l.mails`, lu par le serveur (`mailsDeLaBoite`, 515 : l'envoi est « envoye », parti, et n'est pas
 *     une simulation de la recette ; ni brouillon, ni envoi en file, ni envoi en échec). Sinon, « Aucune demande en cours ». Rien n'est stocké.
 *   · LES COPROPRIÉTÉS : chaque sous-catégorie garde les blocs de copropriété de la catégorie, chacun avec SES seules lignes de la sous-catégorie (une
 *     copropriété dont un locataire a reçu un mail et l'autre non paraît dans les deux, chaque locataire une seule fois).
 *   · LES COMPTEURS comptent des LOCATAIRES, comme celui de la catégorie : leur somme est son compteur.
 *
 * PUR : l'écran (composant du navigateur) l'importe.
 */
export type SousCategorieManquantes = 'sans_demande' | 'mail_envoye';
/** La clé de repli d'une sous-catégorie, tenue par l'écran avec celles des catégories (jamais l'une d'elles). */
export type BlocSousCategorie = `manquantes_${SousCategorieManquantes}`;

export const SOUS_CATEGORIES_MANQUANTES: readonly { cle: SousCategorieManquantes; bloc: BlocSousCategorie; titre: string; icone: string }[] = [
  { cle: 'sans_demande', bloc: 'manquantes_sans_demande', titre: 'Aucune demande en cours', icone: 'Aucun mail envoyé depuis ce module' },
  { cle: 'mail_envoye', bloc: 'manquantes_mail_envoye', titre: 'Mail envoyé, demande en cours', icone: 'Mail envoyé depuis ce module' },
];

/** La sous-catégorie d'une ligne : un mail réellement parti de son module → « Mail envoyé, demande en cours » ; sinon « Aucune demande en cours ». PUR. */
export const sousCategorieDeLaLigne = (l: Pick<LigneVingtPourcent, 'mails'>): SousCategorieManquantes => ((l.mails ?? []).length > 0 ? 'mail_envoye' : 'sans_demande');
export const blocDeLaSousCategorie = (s: SousCategorieManquantes): BlocSousCategorie => `manquantes_${s}`;

/** Les groupes de la catégorie répartis entre les deux sous-catégories, dans leur ordre ; un groupe sans ligne dans une sous-catégorie n'y est pas. PUR. */
export function repartirManquantes(groupes: readonly GroupeManquant[]): Record<SousCategorieManquantes, GroupeManquant[]> {
  const r: Record<SousCategorieManquantes, GroupeManquant[]> = { sans_demande: [], mail_envoye: [] };
  for (const g of groupes) {
    for (const s of ['sans_demande', 'mail_envoye'] as const) {
      const lignes = g.lignes.filter((l) => sousCategorieDeLaLigne(l) === s);
      if (lignes.length > 0) r[s].push({ copro: g.copro, lignes });
    }
  }
  return r;
}

/** Le compteur d'une liste de groupes : ses LOCATAIRES (colocataires un par un, une sortie sans nom compte pour un), comme la catégorie. PUR. */
export const locatairesDesGroupes = (groupes: readonly GroupeManquant[]): number =>
  groupes.reduce((n, g) => n + g.lignes.reduce((k, l) => k + locatairesDeLaLigne(l), 0), 0);

/** Le dernier mail parti de ces lignes (le plus récent) et sa ligne ; `null` : aucun. PUR. */
export function dernierMailParti(lignes: readonly LigneVingtPourcent[]): { m: MailVingtEnvoye; l: LigneVingtPourcent } | null {
  let dernier: { m: MailVingtEnvoye; l: LigneVingtPourcent } | null = null;
  for (const l of lignes) for (const m of l.mails ?? []) if (dernier === null || m.le > dernier.m.le) dernier = { m, l };
  return dernier;
}

const estModeleSyndic = (modele: string | null): boolean => modele !== null && modele.startsWith('syndic');

/**
 * À qui un mail de la ligne est parti (« À ») : le nom d'un locataire ou d'un propriétaire de la ligne quand l'adresse est la sienne (« DUPONT Jean
 * (propriétaire) ») ; pour un modèle adressé au syndic, « syndic » et son cabinet quand il est connu ; sinon l'adresse telle qu'elle est partie. Sans
 * doublon, dans l'ordre des adresses. Vide : personne en « À ». PUR.
 */
export function destinataireDuMail(m: Pick<MailVingtEnvoye, 'a' | 'modele'>, l: Pick<LigneVingtPourcent, 'contacts' | 'syndic'>): string {
  const personnes = [...(l.contacts?.locataires ?? []).map((p) => ({ p, role: 'locataire' })), ...(l.contacts?.proprietaires ?? []).map((p) => ({ p, role: 'propriétaire' }))];
  const dits: string[] = [];
  for (const brute of m.a) {
    const adresse = brute.trim();
    if (adresse === '') continue;
    const k = adresse.toLocaleLowerCase('fr-FR');
    const x = personnes.find(({ p }) => coordonneesDuContact(p).emails.some((e) => e.toLocaleLowerCase('fr-FR') === k));
    const syndic = (l.syndic ?? '').trim();
    const mot = x !== undefined ? `${nomContactAffiche(x.p)} (${x.role})` : estModeleSyndic(m.modele) && syndic !== '' ? `syndic ${syndic}` : adresse;
    if (!dits.includes(mot)) dits.push(mot);
  }
  return dits.join(', ');
}

/** « Dernier mail le 16/12 à 10h12 à syndic CABINET X » — l'année dite seulement si elle n'est pas celle d'aujourd'hui (AAAA-MM-JJ). PUR. */
export function phraseDernierMail(m: Pick<MailVingtEnvoye, 'le' | 'a' | 'modele'>, l: Pick<LigneVingtPourcent, 'contacts' | 'syndic'>, aujourdhui: string): string {
  const jour = `${m.le.slice(8, 10)}/${m.le.slice(5, 7)}${m.le.slice(0, 4) === aujourdhui.slice(0, 4) ? '' : `/${m.le.slice(0, 4)}`}`;
  const heure = m.le.length >= 16 ? ` à ${m.le.slice(11, 13)}h${m.le.slice(14, 16)}` : '';
  const a = destinataireDuMail(m, l);
  return `Dernier mail le ${jour}${heure}${a === '' ? '' : ` à ${a}`}`;
}

/**
 * La recherche de l'écran : les sous-catégories qui ont un résultat se déplient seules (avec leur catégorie, `blocsOuvertsPourRecherche`) ; recherche
 * vide : aucune (tout se replie). PUR.
 */
export function sousCategoriesOuvertesPourRecherche(lu: SuiviVingtLu, q: string): BlocSousCategorie[] {
  if (!rechercheActive(q)) return [];
  const vu = filtrerVingtPourcent(lu, q);
  if (!datesManquantesVisibles(vu)) return [];
  const r = repartirManquantes(classerVingtPourcent(vu).manquantes);
  return SOUS_CATEGORIES_MANQUANTES.filter((s) => r[s.cle].length > 0).map((s) => s.bloc);
}
