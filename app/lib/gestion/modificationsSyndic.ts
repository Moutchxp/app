import { libelleCategorieImmeuble, type ContactImmeubleLu, type ContactImmeubleSaisi, type ContactSaisi, type CoordonneeSaisie, type SyndicSaisi } from './syndics';
import { changement, changements, type Changement } from './confirmerModification';
import { telephoneLisible } from './telephoneAffichage';

/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 15h31, point 2) LA FENÊTRE DU SYNDIC : LES INFORMATIONS DÉJÀ SAISIES QU'UN « VALIDER » MODIFIE ═══════════════════════════════════
 * Les champs qui déclenchent « Modifier … ? » (ancienne → nouvelle) : du CABINET, le nom, l'adresse (rue), le code postal, la ville, la note, chacun de ses
 * téléphones et e-mails déjà enregistrés (modifié ou retiré) ; de chaque CONTACT déjà enregistré, le titre, la civilité, le prénom, le nom, chacun de ses
 * téléphones et e-mails (modifié ou retiré). Une première saisie (champ vide jusque-là), un contact nouveau, une coordonnée nouvelle : aucune fenêtre.
 * Un contact retiré ou parti a déjà sa propre confirmation. La même fonction à l'écran (avant l'envoi) et au serveur (la fiche relue en base). PUR.
 */
const texte = (k: CoordonneeSaisie): string => (k.sorte === 'telephone' ? telephoneLisible(k.valeur) : k.valeur);
const mot = (k: CoordonneeSaisie): string => `${k.sorte === 'telephone' ? 'le téléphone' : 'l’e-mail'}${k.libelle.trim() !== '' ? ` « ${k.libelle.trim()} »` : ''}`;

function coordonnees(de: string, avant: readonly CoordonneeSaisie[], apres: readonly CoordonneeSaisie[]): Changement[] {
  return avant.filter((a) => a.id != null && a.valeur.trim() !== '').map((a) => {
    const b = apres.find((x) => x.id === a.id);
    return changement(`${mot(a)} ${de}`, texte(a), b === undefined ? '' : texte(b));
  }).filter((x): x is Changement => x !== null);
}

/** « M. Jean DUPONT », sinon son titre, sinon « ce contact ». PUR. */
export const quiContact = (c: Pick<ContactSaisi, 'civilite' | 'prenom' | 'nom' | 'titre'>): string =>
  [c.civilite, c.prenom, c.nom.toLocaleUpperCase('fr-FR')].filter((x) => (x ?? '').trim() !== '').join(' ') || c.titre.trim() || 'ce contact';

export function modificationsDejaSaisiesSyndic(avant: SyndicSaisi, apres: SyndicSaisi): Changement[] {
  const out = changements([
    ['le nom du cabinet', avant.nom, apres.nom], ['l’adresse du cabinet', avant.adresse, apres.adresse],
    ['le code postal du cabinet', avant.codePostal, apres.codePostal], ['la ville du cabinet', avant.ville, apres.ville], ['la note du cabinet', avant.note, apres.note],
  ]);
  if (avant.coordonneesCabinet !== undefined && apres.coordonneesCabinet !== undefined) out.push(...coordonnees('du cabinet', avant.coordonneesCabinet, apres.coordonneesCabinet));
  else out.push(...changements([['le téléphone du cabinet', telephoneLisible(avant.telephone), telephoneLisible(apres.telephone)],
    ['le second téléphone du cabinet', telephoneLisible(avant.telephone2), telephoneLisible(apres.telephone2)], ['l’e-mail du cabinet', avant.email, apres.email]]));
  for (const c of apres.contacts) {
    if (c.id == null || c.parti === true) continue;
    const a = avant.contacts.find((x) => x.id === c.id);
    if (a === undefined) continue;
    const qui = quiContact(a);
    out.push(...changements([[`le titre de ${qui}`, a.titre, c.titre], [`la civilité de ${qui}`, a.civilite ?? '', c.civilite ?? ''],
      [`le prénom de ${qui}`, a.prenom, c.prenom], [`le nom de ${qui}`, a.nom, c.nom]]));
    out.push(...coordonnees(`de ${qui}`, a.coordonnees, c.coordonnees));
  }
  return out;
}

/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 15h31, point 2) LA FICHE COPROPRIÉTÉ : LES INFORMATIONS DÉJÀ SAISIES QU'UN « VALIDER » MODIFIE ════════════════════════════════
 * Les champs qui déclenchent « Modifier … ? » : le nom de la copropriété (résidence), « hors copropriété » déjà coché, et de chaque HABITANT / GARDIEN déjà
 * enregistré, son statut (catégorie), sa civilité, son prénom, son nom, sa note et chacun de ses téléphones et e-mails (modifié ou retiré). La date d'arrêté
 * des comptes et les dates d'AG ont leur propre fenêtre (même composant), à leur enregistrement. Les adresses, le syndic et les digicodes ont déjà leurs
 * confirmations (« Retirer cette adresse », changement de syndic, « Modifier » daté d'un digicode). PUR.
 */
export function modificationsDejaSaisiesCopro(lue: { nom: string | null; horsCopropriete: boolean; contacts: readonly ContactImmeubleLu[] },
  s: { nom: string | null; horsCopropriete: boolean | null; contacts: readonly ContactImmeubleSaisi[] | null }): Changement[] {
  const out = changements([['le nom de la copropriété', lue.nom, s.nom ?? '']]);
  if (lue.horsCopropriete && s.horsCopropriete === false) out.push({ champ: '« hors copropriété »', ancienne: 'oui', nouvelle: 'non' });
  for (const c of s.contacts ?? []) {
    if (c.id === null) continue;
    const a = lue.contacts.find((x) => x.id === c.id);
    if (a === undefined) continue;
    const qui = [a.civilite, a.prenom, (a.nom ?? '').toLocaleUpperCase('fr-FR')].filter((x) => (x ?? '').trim() !== '').join(' ') || 'cet habitant';
    out.push(...changements([[`le statut de ${qui}`, libelleCategorieImmeuble(a.categorie, a.libelle), libelleCategorieImmeuble(c.categorie, c.libelle)],
      [`la civilité de ${qui}`, a.civilite ?? '', c.civilite ?? ''], [`le prénom de ${qui}`, a.prenom, c.prenom], [`le nom de ${qui}`, a.nom, c.nom],
      [`la note de ${qui}`, a.note, c.note]]));
    out.push(...coordonnees(`de ${qui}`, a.coordonnees.map((k) => ({ id: k.id, sorte: k.sorte, libelle: k.libelle ?? '', valeur: k.valeur })), c.coordonnees));
  }
  return out;
}
