import type { SorteEntretien } from './entretien';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS — LE DOSSIER DRIVE D'UN ENTRETIEN, DANS L'ARBORESCENCE VALIDÉE DU 19/10/2026 (décision d'Arno, 01/12/2026, option 1). PUR. ═══
 * « 6 Locataires › Bail JJ/MM/AAAA – NOMS › 6 Entretien › {entretien concerné} › {année en cours} » — AUCUNE nouvelle rubrique sous le bien :
 *   · N8 « 6 Entretien » : clé `{bail}:6` (déjà posée par l'arborescence) ;
 *   · N9 l'entretien : « Chaudière » = `{bail}:6:s` (déjà prévu) ; « Ramonage » et un « Autre entretien » : `{bail}:6:e:{repère}`, créé une fois s'il manque ;
 *   · N10 l'année en cours : `y:{N9}:{année}`, créé une fois s'il manque.
 * Rien n'est supprimé, déplacé ni renommé : on CRÉE ce qui manque (retrouvé par sa clé, jamais par son nom), on DÉPOSE une copie du justificatif.
 */
// les noms de l'arborescence validée (`PIECES_BAIL[5]`, `SOUS_PIECES_BAIL[6]` de `arborescenceDrive.ts`), recopiés pour que l'écran lise ce module sans
// `node:crypto` — une épreuve tient les deux égaux
export const NOM_N8_ENTRETIEN = '6 Entretien';
export const NOM_N9_CHAUDIERE = 'Chaudière';

/** Le nom du N9 d'un entretien. PUR. */
export function nomDossierEntretien(e: { sorte: SorteEntretien; nom: string | null }): string {
  if (e.sorte === 'chaudiere') return NOM_N9_CHAUDIERE;
  if (e.sorte === 'ramonage') return 'Ramonage';
  return (e.nom ?? '').trim() || 'Autre entretien';
}

/** Un repère court et stable d'un nom (FNV-1a 32 bits, hexadécimal) — sans `node:crypto`, l'écran peut lire ce module. PUR. */
export function repereNom(s: string): string {
  let h = 0x811c9dc5;
  for (const c of s) { h ^= c.codePointAt(0)!; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

const sansAccents = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Les clés des trois niveaux sous le N7 d'un bail (`cleBail`). PUR. */
export function clesDossierEntretien(cleBail: string, e: { sorte: SorteEntretien; nom: string | null }, annee: number): { n8: string; n9: string; n10: string } {
  const n8 = `${cleBail}:6`;
  const n9 = e.sorte === 'chaudiere' ? `${n8}:s`
    : e.sorte === 'ramonage' ? `${n8}:e:ramonage`
      : `${n8}:e:a-${repereNom(sansAccents(nomDossierEntretien(e)))}`;
  return { n8, n9, n10: `y:${n9}:${annee}` };
}

/** « 6 Entretien › Chaudière › 2026 ». PUR. */
export const cheminDossierEntretien = (e: { sorte: SorteEntretien; nom: string | null }, annee: number): string =>
  `${NOM_N8_ENTRETIEN} › ${nomDossierEntretien(e)} › ${annee}`;

/** L'adresse d'un dossier dans Drive. PUR. */
export const lienDossierDrive = (id: string): string => `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`;

/**
 * 🔴🔴 LE GARDE-FOU SUPPLÉMENTAIRE (décision d'Arno, 01/12/2026) : « Documents clients scannés » n'est JAMAIS modifié. Indépendant de la règle commune
 * (`peutCreerDossier`, `verdictDeposer`) : sur la chaîne COMPLÈTE des parents de la cible (elle comprise), un nom qui ressemble à « Documents clients
 * scannés » — sans accents, sans casse, espaces réduits, même partiel — et c'est NON ; une chaîne qui n'atteint pas la racine (`parentId` non nul au
 * dernier maillon) ou vide : NON aussi (dans le doute, refus). Rend le motif, ou `null`. PUR.
 */
export const MOTIF_SCANNES = '« Documents clients scannés » n’est jamais modifié : aucune création ni aucun dépôt sous ce dossier.';
export function refusCheminScannes(chaine: readonly { nom: string; parentId: string | null }[]): string | null {
  if (chaine.length === 0) return 'Emplacement inconnu sur le Drive : par précaution, rien n’y est créé ni déposé.';
  if (chaine.some((m) => /documents? clients? scann/.test(sansAccents(m.nom)))) return MOTIF_SCANNES;
  if (chaine[chaine.length - 1].parentId !== null) return 'Cet emplacement n’a pas pu être situé jusqu’à la racine : par précaution, rien n’y est créé ni déposé.';
  return null;
}
