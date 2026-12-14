/**
 * ══ 🔴🔴 « COMPLÉMENT PROPRIÉTAIRE » — DEUX RÉPONSES ÉCRITES AU « VALIDER » PAR LEUR MODULE (Arno, 14/12/2026). IMPUR (base). ═══════════════════════
 *
 * ARNO : « il y a des informations en attente dans la fiche bien qu'il n'est pas possible de demander au propriétaire, je pense notamment au digicode.
 * À quoi sert ce bloc [« À compléter par l'agence (jamais demandé au propriétaire) : Entretien à prévoir »] ? »
 *
 *   · LE DIGICODE D'UNE ENTRÉE (la porte de l'adresse, un bâtiment) : son code ou « pas de digicode », écrit par le chemin serveur UNIQUE des digicodes
 *     (`ecrireDigicode`), en PREMIÈRE VALEUR — refusé si l'entrée a déjà un code (jamais à la place d'un code connu : l'agence corrige depuis la fiche) ;
 *     journalisé par le registre (l'historique du bien) ;
 *   · LES ÉQUIPEMENTS À ENTRETENIR (« Entretien à prévoir ») : écrits par le module Entretiens, comme à la main (`enregistrerEntretiens`) — une ligne par
 *     équipement, sans date (sa date se demande ensuite, avec l'attestation) ; « Aucun » : « Entretien à prévoir : Non », seulement si aucun entretien n'est
 *     déjà enregistré (« Aucun » ne retire rien).
 */
import { withTransaction } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { premiereValeur } from '../../gestion/digicodes';
import { digicodesPourBien } from '../../gestion/digicodesBienRepo';
import { ecrireDigicode, RefusDigicode } from '../../gestion/digicodesRepo';
import { PERIODICITE_DEFAUT, type Entretien } from '../entretien';
import { enregistrerEntretiens, lireEntretiens } from '../entretienAnnexeRepo';
import { cleDigicodeEntree, lireCleDigicodeEntree, VALEUR_AUCUN } from './catalogue';

/** Le digicode d'une entrée, écrit au « Valider ». `null` : écrit ; sinon le motif du refus (la valeur reste « À valider »). */
export async function ecrireDigicodeEntree(lotId: number, cle: string, v: unknown, auteur: Auteur): Promise<string | null> {
  const e = lireCleDigicodeEntree(cle);
  if (e === null) return 'Cette entrée n’existe pas.';
  const valeur = premiereValeur(v === false ? { code: '', aucun: true } : { code: String(v ?? '').trim(), aucun: false });
  if (valeur === null) return 'Aucun code dans la réponse.';
  const d = await digicodesPourBien({ lotId });
  if (d === null) return 'La base unique des digicodes n’est pas installée (ou le bien n’a pas d’adresse) : rien n’est enregistré.';
  // le bâtiment de la clé : celui de la fiche dont la clé réduite est la même (une ligne de digicode, ou un bâtiment du registre de l'adresse)
  let batiment: string | null = null;
  if (e.batiment !== null) {
    const b = [...d.adresse.batiments, ...d.connus].find((x) => cleDigicodeEntree(x.cle) === cle);
    if (b === undefined) return 'Ce bâtiment n’est plus au registre de la copropriété : saisissez son code depuis la fiche du bien.';
    batiment = b.libelle;
  }
  try {
    await withTransaction(async (q) => {
      const r = await ecrireDigicode(q, { adresseCle: d.adresseCle, adresseLibelle: d.adresse.voie, batiment, valeur, nature: 'saisie', origine: 'fiche_bien', lotId,
        copropriete: d.copropriete }, auteur);
      if (!r.ok) throw new RefusDigicode(r.motif);
    });
    return null;
  } catch (x) {
    return x instanceof RefusDigicode ? x.message : `Le digicode n’a pas pu être enregistré : ${(x as Error).message}`;
  }
}

/** Un équipement coché → l'entretien du module (chaudière, ramonage, ou un entretien NOMMÉ). PUR. */
export function entretienDeLEquipement(x: string): Pick<Entretien, 'sorte' | 'nom'> | null {
  if (x === 'chaudiere') return { sorte: 'chaudiere', nom: null };
  if (x === 'ramonage') return { sorte: 'ramonage', nom: null };
  if (x === 'climatisation') return { sorte: 'autre', nom: 'Climatisation' };
  if (x === 'vmc') return { sorte: 'autre', nom: 'VMC' };
  return null;
}

/**
 * Les entretiens à écrire : ceux déjà enregistrés (intacts), plus chaque équipement coché qui n'y est pas encore (sans date). `null` : rien à ajouter. PUR.
 */
export function entretiensApres(enregistres: readonly Entretien[], coches: readonly string[]): Entretien[] | null {
  const memes = (a: Pick<Entretien, 'sorte' | 'nom'>, b: Pick<Entretien, 'sorte' | 'nom'>): boolean =>
    a.sorte === b.sorte && (a.sorte !== 'autre' || (a.nom ?? '').trim().toLocaleLowerCase('fr-FR') === (b.nom ?? '').trim().toLocaleLowerCase('fr-FR'));
  const ajouts = coches.map(entretienDeLEquipement).filter((x): x is Pick<Entretien, 'sorte' | 'nom'> => x !== null)
    .filter((a) => !enregistres.some((e) => memes(e, a)));
  if (ajouts.length === 0) return null;
  return [...enregistres, ...ajouts.map((a) => ({ ...a, dateAnniversaire: null, periodiciteMois: PERIODICITE_DEFAUT }))];
}

/** « Entretien à prévoir » (les équipements à entretenir), écrit au « Valider » par le module Entretiens. `null` : écrit ; sinon le motif du refus. */
export async function ecrireEquipements(lotId: number, v: unknown, auteur: Auteur): Promise<string | null> {
  const lus = await lireEntretiens(lotId);
  if (lus === null) return 'Le module Entretiens n’est pas installé : rien n’est écrit.';
  const valeur = String(v ?? '');
  if (valeur === VALEUR_AUCUN) {
    if (lus.entretiens.length > 0) {
      return `Ce bien a déjà ${lus.entretiens.length === 1 ? 'un entretien enregistré' : `${lus.entretiens.length} entretiens enregistrés`} : « Aucun » ne les retire pas — vérifiez la fiche du bien.`;
    }
    if (lus.aPrevoir === false) return null;
    const r = await enregistrerEntretiens(lotId, false, [], auteur);
    return r.ok ? null : r.motif;
  }
  const liste = entretiensApres(lus.entretiens, valeur.split(',').filter(Boolean));
  if (liste === null && lus.aPrevoir === true) return null;
  const r = await enregistrerEntretiens(lotId, true, liste ?? lus.entretiens, auteur);
  return r.ok ? null : r.motif;
}
