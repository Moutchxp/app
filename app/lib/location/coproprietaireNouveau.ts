import type { CoordonneeSaisie } from '../gestion/annuaireEdition';

/**
 * ══ 🔴🔴 « NOUVEAU BIEN » : LE COPROPRIÉTAIRE NON CLIENT, AJOUTÉ SUR PLACE (Arno, 13/12/2026) ══════════════════════════════════════════════════
 *
 * « lorsque je crée un nouveau bien qui appartient déjà à un de mes clients, mais qu'il en est copropriétaire avec une personne qui ne fait pas
 * déjà partie de nos clients, il faut pouvoir ajouter manuellement un nouveau propriétaire dès cet écran, en affichant à droite du ou des contacts
 * déjà rattachés […] une case du même type que la case "Ajouter" de l'écran Nouveau propriétaire […] On peut alors entrer un nouveau client
 * propriétaire associé à ce nouveau bien. »
 *
 * La carte est le formulaire de « Nouveau propriétaire » (`FormulaireCarte`, exécuté tel quel) ; « Valider » ne crée rien : la fiche est créée À
 * L'ENREGISTREMENT DU BIEN, dans sa transaction, puis rattachée à lui après les propriétaires choisis. Ce qu'elle exige — le nom, un téléphone ET
 * un e-mail —, l'écran et le serveur le lisent ici. PUR.
 */
export const LEGENDE_AJOUT_COPRO = '(Ajout d’un nouveau copropriétaire non encore client)';

/** Une carte ouverte (ajout ou modification) au moment d'enregistrer : elle bloque, comme une carte ouverte de « Nouveau propriétaire ». */
export const MOTIF_COPRO_EN_COURS = 'Un nouveau copropriétaire est en cours de saisie : validez-le (« Valider ») ou annulez-le.';

/** Le rappel en tête de la carte ouverte. */
export const RAPPEL_CARTE_COPRO = 'Sera copropriétaire de ce bien : sa fiche est créée avec le bien, à « Enregistrer ». '
  + 'Obligatoires : le nom, un téléphone ET un e-mail.';

const rempli = (v: string | null | undefined): boolean => (v ?? '').trim() !== '';

/** Ce qui manque à la carte (les clés que le formulaire de carte dit sous chaque champ) ; vide : la carte peut être validée. PUR. */
export function manquesNouveauCopro(f: { nom: string | null | undefined; coordonnees: readonly CoordonneeSaisie[] | undefined }): Record<string, string> {
  const m: Record<string, string> = {};
  if (!rempli(f.nom)) m.nom = 'Le nom est obligatoire.';
  const k = f.coordonnees ?? [];
  if (!k.some((c) => c.sorte === 'telephone' && rempli(c.valeur))) m.telephone = 'Un téléphone est obligatoire.';
  if (!k.some((c) => c.sorte === 'email' && rempli(c.valeur))) m.email = 'Un e-mail est obligatoire.';
  return m;
}
