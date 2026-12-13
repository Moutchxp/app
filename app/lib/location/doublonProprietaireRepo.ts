import { query } from '../db/client';
import { sqlPersonneVivante } from '../gestion/personneVivanteSql';
import { conditionCoordonneeVivante } from '../gestion/coordonneeVivante';
import type { Auteur } from '../gestion/gestes';
import { verifierCoordonnees, type CoordonneeSaisie } from '../gestion/annuaireEdition';
import { nomDuCompte } from '../gestion/mailSyndic';
import { sqlDansPortefeuille } from './portefeuilleRepo';
import { biensDe } from './rattachementProprietairesRepo';
import type { FicheComparee } from './doublonProprietaire';

/**
 * ══ 🔴🔴 « NOUVEAU BIEN » : LE CONTRÔLE ANTI-DOUBLON DU COPROPRIÉTAIRE NON CLIENT — LES LECTURES (Arno, 13/12/2026) ══════════════════════════
 * « Il faut vérifier que le numéro de téléphone et/ou le mail ne font pas déjà partie de nos clients propriétaires, pour éviter les doublons. »
 * LECTURE SEULE : aucune écriture, aucune fusion — la fiche trouvée est montrée (le comparatif) ; la rattacher ou en créer une autre reste un choix de
 * l'écran, écrit par la création du bien.
 */

/**
 * Les fiches PROPRIÉTAIRES vivantes qui portent déjà un téléphone ou un e-mail de la carte : la même comparaison que le dédoublonnage à la saisie
 * (`chercherDoublons` — la forme canonique de l'annuaire, les coordonnées vivantes), limitée aux propriétaires.
 */
export async function proprietairesEnDoublon(coordonnees: readonly CoordonneeSaisie[] | undefined): Promise<{ id: number; nom: string }[]> {
  const canoniques: string[] = [];
  for (const c of (coordonnees ?? []).slice(0, 20)) {
    if ((c.sorte !== 'telephone' && c.sorte !== 'email') || c.valeur.trim() === '') continue;
    const v = verifierCoordonnees([{ sorte: c.sorte, valeur: c.valeur, libelle: '' }]);
    if (v.ok && v.retenues[0] !== undefined && !canoniques.includes(v.retenues[0].valeur)) canoniques.push(v.retenues[0].valeur);
  }
  if (canoniques.length === 0) return [];
  const vivante = await sqlPersonneVivante('p');
  const coordVivante = await conditionCoordonneeVivante('c');
  const { rows } = await query<{ id: string; nom: string }>(
    `SELECT DISTINCT p.id::text, p.nom_complet AS nom
       FROM gestion_annuaire_contact c
       JOIN gestion_annuaire_proprietaire p ON p.id = c.sujet_id AND ${vivante}
      WHERE c.sujet = 'proprietaire' AND c.valeur = ANY($1::text[]) AND c.absent_le IS NULL${coordVivante}
      ORDER BY 2, 1`, [canoniques]);
  return rows.map((x) => ({ id: Number(x.id), nom: x.nom }));
}

/** Le comparatif : chaque fiche désignée (vivante), ses téléphones et e-mails vivants, son adresse, ses biens du portefeuille, et si elle y est. */
export async function fichesComparees(ids: readonly number[]): Promise<FicheComparee[]> {
  const propres = [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 10);
  if (propres.length === 0) return [];
  const vivante = await sqlPersonneVivante('p');
  const coordVivante = await conditionCoordonneeVivante('c');
  const { rows } = await query<{ id: string; civilite: string | null; nom: string | null; prenom: string | null; nom_complet: string | null;
    adresse: string | null; code_postal: string | null; commune: string | null }>(
    `SELECT p.id::text, p.civilite, p.nom, p.prenom, p.nom_complet, p.adresse, p.code_postal, p.commune
       FROM gestion_annuaire_proprietaire p WHERE p.id = ANY($1::bigint[]) AND ${vivante}`, [propres]);
  const { rows: coords } = await query<{ sujet_id: string; sorte: string; valeur: string }>(
    `SELECT c.sujet_id::text, c.sorte, c.valeur FROM gestion_annuaire_contact c
      WHERE c.sujet = 'proprietaire' AND c.sujet_id = ANY($1::bigint[]) AND c.sorte IN ('telephone', 'email') AND c.absent_le IS NULL${coordVivante}
      ORDER BY c.sujet_id, c.rang, c.id`, [propres]);
  const { rows: dedans } = await query<{ id: string }>(
    `SELECT p.id::text FROM gestion_annuaire_proprietaire p WHERE p.id = ANY($1::bigint[]) AND ${vivante}${await sqlDansPortefeuille('p')}`, [propres]);
  const biens = await biensDe(propres);
  return propres.map((id) => rows.find((r) => Number(r.id) === id)).filter((r) => r !== undefined).map((r) => {
    const id = Number(r.id);
    const de = (sorte: string) => [...new Set(coords.filter((c) => Number(c.sujet_id) === id && c.sorte === sorte).map((c) => c.valeur))];
    const adresse = [r.adresse, [r.code_postal, r.commune].filter((x) => (x ?? '').trim() !== '').join(' ')].filter((x) => (x ?? '').trim() !== '').join(', ');
    return {
      id, civilite: r.civilite, nom: r.nom, prenom: r.prenom, nomComplet: r.nom_complet ?? [r.nom, r.prenom].filter((x) => x).join(' '),
      telephones: de('telephone'), emails: de('email'), adresse: adresse === '' ? null : adresse,
      biens: [...new Set(biens.filter((b) => b.proprietaires.includes(id)).map((b) => b.adresse))],
      dansPortefeuille: dedans.some((x) => Number(x.id) === id),
    };
  });
}

/** « Prénom NOM » du compte qui confirme (le journal d'Arno) ; à défaut, son libellé. */
export async function nomDeLAuteur(auteur: Auteur): Promise<string> {
  if (auteur.id === null) return auteur.libelle;
  const { rows } = await query<{ prenom: string | null; nom: string | null }>('SELECT prenom, nom FROM admin_utilisateur WHERE id = $1', [auteur.id]);
  return nomDuCompte(rows[0]?.prenom, rows[0]?.nom) ?? auteur.libelle;
}
