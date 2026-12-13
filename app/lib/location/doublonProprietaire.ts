import { verifierCoordonnees, type CoordonneeSaisie } from '../gestion/annuaireEdition';
import { normaliserTexte } from '../gestion/annuaire';

/**
 * ══ 🔴🔴 « NOUVEAU BIEN » : LE CONTRÔLE ANTI-DOUBLON DU COPROPRIÉTAIRE NON CLIENT (Arno, 13/12/2026) ═════════════════════════════════════════
 *
 * « Il faut vérifier que le numéro de téléphone et/ou le mail ne font pas déjà partie de nos clients propriétaires, pour éviter les doublons. Si ça
 * arrive, ouvrir une modale pour prévenir l'utilisateur et demander s'il s'agit bien du même propriétaire (faire un comparatif), et lui proposer soit
 * de continuer à créer son nouveau propriétaire, soit de rattacher le propriétaire déjà créé (et donc d'effacer le nouveau en cours de création), soit
 * d'annuler la création et revenir en arrière (avant le clic sur "Ajouter"). »
 *
 * Chaque téléphone et chaque e-mail de la carte, sous la FORME CANONIQUE de l'annuaire (`verifierCoordonnees` : le téléphone au format international,
 * l'e-mail sans majuscules ni espaces), est comparé aux coordonnées vivantes des propriétaires (au « Valider » de la carte, puis de nouveau par le
 * serveur à l'enregistrement). Le comparatif surligne ce qui est identique. Rien n'est jamais fusionné : « Rattacher » rattache la fiche existante au
 * bien, « Continuer la création » crée la nouvelle (et le journal le dit). PUR.
 */
export const TITRE_DOUBLON_PROPRIETAIRE = 'Ce propriétaire existe peut-être déjà';
export const PHRASE_DOUBLON_CONFIRME = 'doublon signalé, création confirmée par';

/** Une fiche propriétaire existante, telle que le comparatif la montre. */
export interface FicheComparee {
  id: number; civilite: string | null; nom: string | null; prenom: string | null; nomComplet: string;
  telephones: string[]; emails: string[]; adresse: string | null; biens: string[]; dansPortefeuille: boolean;
}
/** La carte en cours de saisie, comparable. */
export interface SaisieComparee { civilite: string | null; nom: string; prenom: string | null; telephones: string[]; emails: string[]; adresse: string | null }

/** Les téléphones et e-mails remplis, sous la forme canonique de l'annuaire (une ligne illisible est ignorée : le formulaire l'a déjà refusée). PUR. */
export function coordonneesCanoniques(k: readonly CoordonneeSaisie[] | undefined): { telephones: string[]; emails: string[] } {
  const telephones: string[] = []; const emails: string[] = [];
  for (const c of k ?? []) {
    if (c.valeur.trim() === '') continue;
    const v = verifierCoordonnees([c]);
    const r = v.ok ? v.retenues[0] : undefined;
    if (r === undefined) continue;
    const liste = r.sorte === 'email' ? emails : telephones;
    if (!liste.includes(r.valeur)) liste.push(r.valeur);
  }
  return { telephones, emails };
}

/** La carte, comparable : ses coordonnées canoniques, son adresse en une ligne. PUR. */
export function saisieComparee(c: { civilite?: string | null; nom?: string; prenom?: string | null; adresse?: string | null; codePostal?: string | null; commune?: string | null;
  coordonnees?: readonly CoordonneeSaisie[] }): SaisieComparee {
  const adresse = [c.adresse, [c.codePostal, c.commune].filter((x) => (x ?? '').trim() !== '').join(' ')].filter((x) => (x ?? '').trim() !== '').join(', ');
  return { civilite: c.civilite ?? null, nom: (c.nom ?? '').trim(), prenom: c.prenom ?? null, ...coordonneesCanoniques(c.coordonnees), adresse: adresse === '' ? null : adresse };
}

/** Ce qui est IDENTIQUE entre la carte et une fiche (surligné dans le comparatif). PUR. */
export interface Identiques { nom: boolean; prenom: boolean; telephones: string[]; emails: string[]; adresse: boolean }
const pareil = (a: string | null | undefined, b: string | null | undefined): boolean => {
  const x = normaliserTexte(a ?? ''); const y = normaliserTexte(b ?? '');
  return x !== '' && x === y;
};
export function identiques(s: SaisieComparee, f: FicheComparee): Identiques {
  return {
    nom: pareil(s.nom, f.nom), prenom: pareil(s.prenom, f.prenom),
    telephones: s.telephones.filter((t) => f.telephones.includes(t)), emails: s.emails.filter((e) => f.emails.includes(e)),
    adresse: pareil(s.adresse, f.adresse),
  };
}

/** La note du journal de la fiche créée malgré le signalement : « doublon signalé, création confirmée par Prénom NOM » et les fiches signalées. PUR. */
export function noteDoublonConfirme(auteur: string, fiches: readonly { id: number; nom: string }[]): string {
  return `${PHRASE_DOUBLON_CONFIRME} ${auteur} (mêmes coordonnées que : ${fiches.map((f) => `${f.nom}, fiche n° ${f.id}`).join(' ; ')})`;
}
