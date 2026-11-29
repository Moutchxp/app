/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 12h04, point 1) UNE ADRESSE E-MAIL EN DOUBLE DANS L'ANNUAIRE D'UN SYNDIC ═════════════════════════════════════════════════════
 * « Parmi les contacts de l'annuaire du syndic, vérifier qu'il n'y ait aucune adresse mail en doublon ; si un doublon veut être validé, ouvrir une fenêtre
 * qui indique que cette adresse est déjà rattachée à un contact […] et demander si l'utilisateur veut tout de même créer ce nouveau contact, utiliser le
 * contact déjà créé, ou annuler. »
 *   · PÉRIMÈTRE : les contacts ACTIFS du MÊME syndic (un autre syndic ne déclenche pas cette fenêtre) ;
 *   · COMPARAISON : sans les majuscules ni les espaces autour ;
 *   · CHAQUE e-mail saisi est vérifié ; seuls les e-mails NOUVEAUX (ou modifiés) du contact comptent — un e-mail qu'il portait déjà a déjà été vu ;
 *   · « Créer quand même » est une confirmation PAR e-mail (`doublonsEmailAcceptes`), qui voyage avec la saisie et que le serveur exige.
 * Aucune contrainte en base : un doublon reste possible après confirmation. PUR (aucune base) : l'écran et le serveur l'appellent.
 */
export interface ContactPourDoublon {
  id: number | null;
  /** la clé d'écran (fenêtre syndic) : pour « revenir sur ce contact » */
  cle?: string;
  civilite: string | null; prenom: string | null; nom: string | null; titre: string | null;
  coordonnees: ReadonlyArray<{ sorte: 'telephone' | 'email'; valeur: string }>;
  /** les copropriétés auxquelles il est rattaché (libellés lisibles) */
  coproprietes: readonly string[];
}
export interface DoublonEmail { email: string; existant: ContactPourDoublon }

/** La clé de comparaison d'un e-mail : sans majuscules ni espaces autour. PUR. */
export function cleEmailDoublon(v: string): string {
  return v.trim().toLocaleLowerCase('fr-FR');
}

/**
 * Les e-mails NOUVEAUX du contact saisi déjà portés par un AUTRE contact actif du même syndic. `dejaPortes` : les e-mails que ce contact avait avant
 * (une modification ne redemande rien pour eux) ; `acceptes` : ceux déjà confirmés (« Créer quand même »). Un existant par e-mail (le premier). PUR.
 */
export function doublonsEmail(saisi: { coordonnees: ReadonlyArray<{ sorte: string; valeur: string }> }, autres: readonly ContactPourDoublon[],
  dejaPortes: readonly string[] = [], acceptes: readonly string[] = []): DoublonEmail[] {
  const avant = new Set(dejaPortes.map(cleEmailDoublon));
  const ok = new Set(acceptes.map(cleEmailDoublon));
  const vus = new Set<string>();
  const trouves: DoublonEmail[] = [];
  for (const k of saisi.coordonnees) {
    if (k.sorte !== 'email') continue;
    const cle = cleEmailDoublon(k.valeur);
    if (cle === '' || vus.has(cle) || avant.has(cle) || ok.has(cle)) continue;
    vus.add(cle);
    const existant = autres.find((c) => c.coordonnees.some((x) => x.sorte === 'email' && cleEmailDoublon(x.valeur) === cle));
    if (existant !== undefined) trouves.push({ email: k.valeur.trim(), existant });
  }
  return trouves;
}

/** Le titre de la fenêtre. PUR. */
export function titreDoublonEmail(syndic: string): string {
  return `Cette adresse e-mail est déjà utilisée par un contact de ${syndic}`;
}

/** La mention du journal d'une création confirmée malgré le doublon. PUR. */
export function motifDoublonAccepte(doublons: readonly DoublonEmail[]): string {
  const nom = (c: ContactPourDoublon): string => [c.civilite, c.prenom, (c.nom ?? '').toLocaleUpperCase('fr-FR')].filter(Boolean).join(' ') || c.titre || `contact n° ${c.id ?? '?'}`;
  return `doublon d’e-mail accepté : ${doublons.map((d) => `${d.email} (déjà porté par ${nom(d.existant)})`).join(' ; ')}`;
}

/** Le refus du serveur, en clair (un doublon arrivé sans confirmation). PUR. */
export function motifRefusDoublon(doublons: readonly DoublonEmail[], syndic: string): string {
  return `${titreDoublonEmail(syndic)} : ${doublons.map((d) => d.email).join(', ')}. Rien n’a été enregistré : confirmez « Créer quand même », ou utilisez le contact existant.`;
}

/**
 * 🔴 (Arno, 29/11/2026, 14h48, point 3) les contacts d'un syndic LU (sa fiche : `ficheSyndic`), pour la fenêtre « déjà utilisée » du composant d'édition
 * de contact là où il s'ouvre hors de la fiche syndic (« Nouveau bien », détail du syndic « déjà connu ») — `cle` : `id:<n>` (pour « Utiliser ce contact
 * existant »). PUR.
 */
export function contactsPourDoublonDeLaFiche(f: {
  contacts: ReadonlyArray<{ id: number; civilite?: string | null; prenom: string | null; nom: string | null; titre: string | null;
    coordonnees: ReadonlyArray<{ sorte: 'telephone' | 'email'; valeur: string }>; immeubles?: readonly string[] }>;
  coproprietes?: ReadonlyArray<{ cle: string; libelle: string }>;
}): ContactPourDoublon[] {
  return f.contacts.map((c) => ({ id: c.id, cle: `id:${c.id}`, civilite: c.civilite ?? null, prenom: c.prenom, nom: c.nom, titre: c.titre,
    coordonnees: c.coordonnees.filter((k) => k.valeur.trim() !== '').map((k) => ({ sorte: k.sorte, valeur: k.valeur })),
    coproprietes: (c.immeubles ?? []).map((k) => f.coproprietes?.find((x) => x.cle === k)?.libelle ?? k) }));
}
/** La clé d'écran `id:<n>` → l'identifiant du contact ; autre chose : `null`. PUR. */
export const idDeCleDoublon = (cle: string): number | null => { const m = /^id:(\d+)$/.exec(cle); return m === null ? null : Number(m[1]); };
