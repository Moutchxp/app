/**
 * ══ 🔴🔴 (Arno, 10/12/2026) « CRÉER UN ÉVÉNEMENT » DEPUIS LA FICHE D'UN BIEN, SANS PASSER PAR UN MAIL ═════════════════
 *
 * DEMANDE D'ARNO, mot pour mot : « que l'on puisse créer un événement via un bouton “créer un événement” et que l'on
 * ne soit pas obligé de passer par un mail pour le faire (… il faut conserver aussi cette technique actuelle) ».
 *
 * CE FICHIER NE CRÉE RIEN LUI-MÊME. Il prépare ce que la création depuis un mail reçoit de son écran, puis il appelle
 * la porte d'écriture (`creerEvenementSansMail`, `gestes.ts`), qui passe par la MÊME fonction de création que les deux
 * créations depuis un mail.
 *
 * 🔴 LE BIEN, SON PROPRIÉTAIRE ET SON LOCATAIRE SONT LUS ICI, PAR LE SERVEUR — ils ne sont pas pris dans ce que le
 * navigateur envoie. Depuis un mail, l'écran les lit sur la fiche du mail ; ici il n'y a pas de mail, mais la clé du
 * bien suffit, et c'est déjà ainsi que l'encart Monga ouvre un événement sur un lot choisi (`creerEvenementEtRelier`) :
 * `personnesDesBiens` au jour d'aujourd'hui, puis `personnesEnVigueur` (le propriétaire en cours, le locataire en place).
 *
 * 🔴 CE QUE LE NAVIGATEUR PEUT DIRE, ET RIEN D'AUTRE : le titre, le type, l'urgence, la date de début, la date de
 * clôture, la note, et le choix modifié des personnes concernées. L'auteur vient de la session et l'instant de
 * l'horloge du serveur : aucun champ du corps ne les nomme, et tout champ en plus est ignoré.
 *
 * ⚠️ PAS DE `import 'server-only'` (convention du module : les épreuves et les scripts le chargent). Il touche `pg` par
 * ses dépôts : jamais importé d'un composant `'use client'` (garde `clientBoundary.guard.test.ts`).
 */
import { personnesDesBiens } from './contactExterneRepo';
import { jourCivilParis } from './ecran';
import { libelleBienDuMail, type PartieCarteNeuve } from './evenementDuMail';
import { creerEvenementSansMail, type Auteur, type Issue } from './gestes';
import { personnesEnVigueur } from './monga';
import { evenementQualifieDisponible } from './schema';

/** Le refus quand la clé ne désigne aucun bien de l'annuaire. */
export const MOTIF_BIEN_INCONNU = 'Ce bien n’existe pas (ou plus) dans l’annuaire.';

/** Ce que la fenêtre « Créer un événement » a besoin de savoir AVANT d'écrire. */
export interface ContexteCreationSurLeBien {
  cle: string;
  /** « adresse — lot N » : le même libellé que dans la fenêtre « Événement de ce mail ». */
  libelle: string;
  /** Les propriétaires en cours du bien (toujours concernés), pour le bloc « Parties concernées ». */
  proprietaires: string[];
  /** La migration 268 est-elle là ? Sans elle, ni type ni urgence — une sonde voyage avec ce qu'elle conditionne. */
  qualifie: boolean;
}

/** Le bien tel que la carte neuve le portera : sa partie « lot », son propriétaire en cours, son locataire en place. */
async function bienEtSesParties(lotCle: string): Promise<{
  cle: string; libelle: string; parties: PartieCarteNeuve[]; proprietaires: string[];
} | null> {
  const cle = lotCle.trim();
  if (cle === '') return null;
  const fiche = (await personnesDesBiens([cle], jourCivilParis())).find((b) => b.cle === cle);
  if (fiche === undefined) return null;
  const libelle = libelleBienDuMail({ adresseComplete: fiche.adresseComplete, numeroLot: fiche.cle });
  const enVigueur = personnesEnVigueur(fiche.personnes);
  return {
    cle: fiche.cle,
    libelle,
    parties: [
      { sorte: 'lot', cle: fiche.cle, libelle },
      ...enVigueur.map((p) => ({ sorte: p.sorte, cle: p.cle, libelle: p.nom })),
    ],
    proprietaires: [...new Set(enVigueur.filter((p) => p.sorte === 'proprietaire').map((p) => p.nom))],
  };
}

/** LECTURE SEULE — de quoi monter la fenêtre : le libellé du bien, ses propriétaires, et la sonde de la 268. `null` : bien inconnu. */
export async function contexteCreationSurLeBien(lotCle: string): Promise<ContexteCreationSurLeBien | null> {
  const bien = await bienEtSesParties(lotCle);
  if (bien === null) return null;
  return { cle: bien.cle, libelle: bien.libelle, proprietaires: bien.proprietaires, qualifie: await evenementQualifieDisponible() };
}

/** Un champ de texte du corps, ou `null`. Tout autre type est tenu pour absent. PUR. */
const champ = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/**
 * CRÉE L'ÉVÉNEMENT SUR CE BIEN. `corps` est ce que l'écran a envoyé (`nouveau`), relu champ par champ.
 *
 * 🔴 LA RÈGLE DES PERSONNES CONCERNÉES EST CELLE DE LA CRÉATION DEPUIS UN MAIL (`corpsCreation`) : un choix MODIFIÉ
 * remplace les locataires en place — le propriétaire reste —, et un choix non modifié n'est pas envoyé du tout.
 */
export async function creerEvenementSurLeBien(lotCle: string, corps: unknown, auteur: Auteur): Promise<Issue> {
  const c = (typeof corps === 'object' && corps !== null ? corps : {}) as Record<string, unknown>;
  const bien = await bienEtSesParties(lotCle);
  if (bien === null) return { ok: false, motif: MOTIF_BIEN_INCONNU };
  const choixModifie = Array.isArray(c.concernes);
  return creerEvenementSansMail({
    objet: champ(c.objet) ?? '',
    categorie: champ(c.categorie),
    urgence: champ(c.urgence),
    debutLe: champ(c.debutLe),
    closLe: champ(c.closLe),
    note: champ(c.note),
    parties: choixModifie ? bien.parties.filter((p) => p.sorte !== 'locataire') : bien.parties,
    ...(choixModifie ? { concernes: c.concernes } : {}),
  }, auteur);
}
