import { normaliserTexte } from './annuaire';
import type { GestionnaireSyndic } from './copropriete';

/**
 * ══ 🔴 (Arno, 29/11/2026, 11h50, point 0) LA RECHERCHE DANS L'ANNUAIRE DU SYNDIC — SES RÈGLES, UNE SEULE FOIS ══════════════════════════════════════════
 * « Dans chaque résultat, SURLIGNE la partie qui correspond à la recherche (nom, prénom, fonction, téléphone ou e-mail), pour qu'on voie pourquoi le
 * contact est trouvé. » Le serveur (`contactRepond`, contactsSyndicCoproRepo) trouve avec CES règles, l'écran surligne avec CES règles : ce qui est
 * surligné est exactement ce qui a fait trouver le contact. Les champs cherchés ne changent pas : civilité, prénom, nom, fonction, téléphones, e-mails.
 *   · les MOTS : accents, casse et ponctuation ignorés (`normaliserTexte`), chacun cherché tel quel dans le texte ;
 *   · les CHIFFRES d'un numéro tapé (4 au moins), espaces ignorés, « +33 » comme « 0 ».
 * PUR (aucune base) : importable par l'écran.
 */
export const MIN_CHIFFRES_RECHERCHE = 4;

/** Les mots cherchés, normalisés. PUR. */
export function motsRecherche(terme: string): string[] {
  return normaliserTexte(terme).split(' ').filter((m) => m !== '');
}

/** Les chiffres cherchés (« +33 » → « 0 ») ; vide sous 4 chiffres. PUR. */
export function chiffresRecherche(terme: string): string {
  const c = terme.replace(/\D/g, '').replace(/^33/, '0');
  return c.length >= MIN_CHIFFRES_RECHERCHE ? c : '';
}

export interface Morceau { texte: string; trouve: boolean }

/** Le texte affiché découpé en morceaux, ceux qui répondent à la recherche marqués `trouve`. PUR. */
export function morceauxSurlignes(texte: string, terme: string): Morceau[] {
  const marques = new Array<boolean>(texte.length).fill(false);
  // un caractère normalisé par caractère affiché (les positions se correspondent)
  const norme = [...texte].length === texte.length
    ? [...texte].map((ch) => (normaliserTexte(ch) || ' ').charAt(0)).join('')
    : texte.toLowerCase();
  for (const mot of motsRecherche(terme)) {
    for (let i = norme.indexOf(mot); i !== -1; i = norme.indexOf(mot, i + 1)) for (let k = i; k < i + mot.length; k += 1) marques[k] = true;
  }
  const chiffres = chiffresRecherche(terme);
  if (chiffres !== '') {
    const positions: number[] = [];
    for (let i = 0; i < texte.length; i += 1) if (/\d/.test(texte[i])) positions.push(i);
    const suite = positions.map((p) => texte[p]).join('');
    const marquer = (s: string, decalage: number): void => {
      for (let i = s.indexOf(chiffres); i !== -1; i = s.indexOf(chiffres, i + 1)) {
        // du premier au dernier chiffre trouvé, espaces compris : un seul surlignage continu
        const debut = positions[i + decalage];
        const fin = positions[i + chiffres.length - 1 + decalage];
        for (let k = debut; k <= fin; k += 1) marques[k] = true;
      }
    };
    marquer(suite, 0);
    // un numéro affiché en « +33 6… » répond à « 06… » (la recherche ramène +33 à 0)
    if (suite.startsWith('33')) marquer(`0${suite.slice(2)}`, 1);
  }
  const morceaux: Morceau[] = [];
  for (let i = 0; i < texte.length; i += 1) {
    const dernier = morceaux[morceaux.length - 1];
    if (dernier !== undefined && dernier.trouve === marques[i]) dernier.texte += texte[i];
    else morceaux.push({ texte: texte[i], trouve: marques[i] });
  }
  return morceaux;
}

/** Le texte de recherche d'un contact (nom, prénom, fonction, téléphones en chiffres, e-mails). PUR. */
export function texteRechercheContact(c: GestionnaireSyndic): string {
  const k = c.coordonnees.map((x) => (x.sorte === 'telephone' ? x.valeur.replace(/\D/g, '').replace(/^33/, '0') : x.valeur)).join(' ');
  return normaliserTexte(`${c.civilite ?? ''} ${c.prenom ?? ''} ${c.nom ?? ''} ${c.titre ?? ''} ${k}`);
}

/** Le contact répond-il à la recherche (tous les mots ; les chiffres d'un numéro tapé avec espaces) ? PUR. */
export function contactRepond(c: GestionnaireSyndic, terme: string): boolean {
  // 🔴 (Arno, 29/11/2026, 11h50, point 0) les règles de la recherche vivent dans rechercheContactSyndic : l'écran surligne avec les mêmes
  const mots = motsRecherche(terme);
  if (mots.length === 0) return true;
  const texte = texteRechercheContact(c);
  const chiffres = chiffresRecherche(terme);
  if (chiffres !== '' && texte.replace(/ /g, '').includes(chiffres)) return true;
  return mots.every((m) => texte.includes(m));
}

