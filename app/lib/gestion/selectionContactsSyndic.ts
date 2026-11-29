/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 16h49, point 2) « ANNUAIRE / CONTACTS DU SYNDIC » : LA SÉLECTION DES CONTACTS AFFECTÉS À LA COPROPRIÉTÉ ════════════════════════
 * La liste complète des contacts actifs du syndic, chacun avec une case, cochée par défaut s'il est déjà affecté à cette copropriété ; « Valider la
 * sélection » : si elle change, la fenêtre « Cette modification change les contacts du syndic affectés à la copropriété <nom> et à toutes ses adresses :
 * <adresses>. Ajoutés : … Retirés : … » ; « Confirmer » applique au niveau de la COPROPRIÉTÉ (toutes ses adresses), par les gestes existants (le
 * rattachement et le « − »), journalisés. PUR.
 */
export interface DifferenceSelection { ajouts: number[]; retraits: number[] }

/** Ce qui change entre les contacts affectés et les cases cochées. PUR. */
export function differenceSelection(affectes: readonly number[], coches: readonly number[]): DifferenceSelection {
  return { ajouts: coches.filter((id) => !affectes.includes(id)), retraits: affectes.filter((id) => !coches.includes(id)) };
}
export const selectionChangee = (d: DifferenceSelection): boolean => d.ajouts.length > 0 || d.retraits.length > 0;

/** La phrase de la fenêtre : la copropriété (son nom, sinon « cette copropriété ») et TOUTES ses adresses, sans doublon. PUR. */
export function phraseSelection(copropriete: string, adresses: readonly string[]): string {
  const nom = copropriete.trim() !== '' ? `la copropriété ${copropriete.trim()}` : 'cette copropriété';
  const vues = new Set<string>();
  const liste = adresses.map((a) => a.trim()).filter((a) => { const k = a.toLocaleLowerCase('fr-FR'); if (a === '' || vues.has(k)) return false; vues.add(k); return true; });
  return liste.length > 0 ? `Cette modification change les contacts du syndic affectés à ${nom} et à toutes ses adresses : ${liste.join(' ; ')}.`
    : `Cette modification change les contacts du syndic affectés à ${nom} et à toutes ses adresses.`;
}

/**
 * 🔴 (Arno, 29/11/2026, 18h41, point 1) L'ORDRE DES CONTACTS : d'abord ceux rattachés à la copropriété, puis les autres — dans chaque groupe par ordre
 * alphabétique de NOM puis de prénom (sans tenir compte des accents ni des majuscules). Calculé à l'OUVERTURE du formulaire (il ne saute pas pendant qu'on
 * coche) ; le même pour la liste des contacts affectés. PUR.
 */
type Nomme = { id: number; nom: string | null; prenom: string | null };
const comparer = (a: Nomme, b: Nomme): number =>
  (a.nom ?? '').localeCompare(b.nom ?? '', 'fr', { sensitivity: 'base' }) || (a.prenom ?? '').localeCompare(b.prenom ?? '', 'fr', { sensitivity: 'base' }) || a.id - b.id;
export function trierContacts<T extends Nomme>(liste: readonly T[], rattaches: readonly number[] = []): T[] {
  const r = liste.filter((c) => rattaches.includes(c.id));
  const autres = liste.filter((c) => !rattaches.includes(c.id));
  return [...[...r].sort(comparer), ...[...autres].sort(comparer)];
}
/** Après une création, formulaire ouvert : l'ordre d'avant GARDÉ ; les contacts nouveaux (cochés) à la fin du groupe des rattachés, entre eux par nom. PUR. */
export function ordreApresCreation<T extends Nomme>(avant: readonly T[], relue: readonly T[], rattaches: readonly number[]): T[] {
  const parId = new Map(relue.map((c) => [c.id, c]));
  const gardes = avant.filter((c) => parId.has(c.id)).map((c) => parId.get(c.id)!);
  const nouveaux = [...relue.filter((c) => !avant.some((x) => x.id === c.id))].sort(comparer);
  const fin = gardes.filter((c) => rattaches.includes(c.id)).length;
  return [...gardes.slice(0, fin), ...nouveaux, ...gardes.slice(fin)];
}
