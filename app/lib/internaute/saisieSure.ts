/**
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — CE QU'UN VISITEUR PEUT ÉCRIRE DANS UN CHAMP D'IDENTITÉ ══════════════════════════════════════
 *
 * Le parcours public est ouvert à tous, sans compte. Avant ce lot, un « prénom » n'avait qu'une règle : ne pas être vide. Or il est
 * recopié dans le mail du certificat (« Bonjour <prénom>, »), envoyé depuis la boîte de l'agence à l'adresse saisie : un prénom de
 * plusieurs lignes avec un lien faisait partir, en deux requêtes, un mail d'hameçonnage signé de l'agence vers n'importe qui. Il est
 * aussi recopié dans l'export des internautes (un tableur exécute une valeur qui commence par « = »).
 *
 * Module PUR (aucun import) : les règles ci-dessous sont appliquées par le SERVEUR à l'enregistrement (`ingestion.ts`) et à toute
 * rectification (`rectification.ts`). Elles ne refusent rien qu'un vrai nom, une vraie adresse ou un vrai téléphone contient.
 */

export const LONGUEUR_MAX_NOM = 80;
export const LONGUEUR_MAX_EMAIL = 254;
export const LONGUEUR_MAX_TELEPHONE = 40;
export const LONGUEUR_MAX_ADRESSE = 300;
/** Les données d'analyse jointes au projet (quelques centaines de caractères en pratique) : au-delà, ce n'est plus un projet. */
export const TAILLE_MAX_PAYLOAD = 16 * 1024;

/** Caractères de contrôle (retours à la ligne et tabulations compris), séparateurs de ligne Unicode, marques invisibles et de sens d'écriture. */
const INVISIBLES = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;

/**
 * Un prénom ou un nom : 80 caractères au plus, au moins une lettre, sur une seule ligne. Refusés : tout caractère invisible, les
 * signes qui font une adresse web, une adresse mail, une balise ou une formule (`< > @ / \ : = ; | " { } [ ]`), « www. », et plus de
 * quatre chiffres (un nom ne porte pas un numéro de téléphone). Lettres de toutes les langues, espaces, apostrophes, traits d'union,
 * points, virgules, parenthèses et « & » restent permis.
 */
export function nomAdmissible(valeur: string): boolean {
  const v = valeur.trim();
  if (v === '' || v.length > LONGUEUR_MAX_NOM) return false;
  if (INVISIBLES.test(v)) return false;
  if (/[<>@/\\:=;|"{}[\]]/.test(v)) return false;
  if (/www\./i.test(v)) return false;
  if ((v.match(/\d/g) ?? []).length > 4) return false;
  return /\p{L}/u.test(v);
}

/**
 * Une adresse mail : 254 caractères au plus, une seule « @ », un point dans le domaine, aucun espace, aucun caractère invisible, et
 * aucun des signes qu'un lecteur d'adresses interprète (`< > ( ) [ ] , ; : " \`) — une adresse n'est jamais un groupe, un commentaire
 * ni une liste.
 */
export function emailAdmissible(valeur: string): boolean {
  const v = valeur.trim();
  if (v === '' || v.length > LONGUEUR_MAX_EMAIL) return false;
  if (INVISIBLES.test(v)) return false;
  return /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\]+$/.test(v);
}

/** Un téléphone : 40 caractères au plus, des chiffres, des espaces et `+ . - ( )` ; au moins un chiffre. */
export function telephoneAdmissible(valeur: string): boolean {
  const v = valeur.trim();
  if (v === '' || v.length > LONGUEUR_MAX_TELEPHONE) return false;
  return /^[0-9 +.()-]+$/.test(v) && /\d/.test(v);
}

/** Une adresse postale en texte libre : 300 caractères au plus, sur une seule ligne, sans caractère invisible ni chevron. */
export function adresseAdmissible(valeur: string): boolean {
  if (valeur.length > LONGUEUR_MAX_ADRESSE) return false;
  if (INVISIBLES.test(valeur)) return false;
  return !/[<>]/.test(valeur);
}

/** Les données jointes à un projet tiennent-elles dans la taille permise ? (mesurée sur leur écriture JSON) */
export function payloadAdmissible(payload: unknown): boolean {
  try {
    return JSON.stringify(payload).length <= TAILLE_MAX_PAYLOAD;
  } catch {
    return false; // une structure qui ne s'écrit pas en JSON (cycle) n'est pas un projet
  }
}

/**
 * Une valeur d'export qu'un tableur lirait comme une FORMULE (elle commence par `=`, `@`, une tabulation ou un retour chariot ; ou par
 * `+` / `-` sans être un simple nombre ou un téléphone). L'export la fait précéder d'une apostrophe : le tableur l'affiche, sans la calculer.
 */
export function formuleDeTableur(valeur: string): boolean {
  if (/^[=@\t\r]/.test(valeur)) return true;
  return /^[+-]/.test(valeur) && !/^[0-9 .,()+-]+$/.test(valeur); // des chiffres et des signes seuls : un nombre ou un téléphone, rien à exécuter
}
