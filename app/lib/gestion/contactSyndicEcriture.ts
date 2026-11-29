import type { RequeteTx } from '../db/client';
import type { Auteur } from './gestes';
import type { ContactSaisi, CoordonneeSaisie } from './syndics';

/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 10h53, point 5) L'ÉCRITURE D'UN CONTACT DANS L'ANNUAIRE DU SYNDIC — UNE SEULE ════════════════════════════════════════════
 * « Validation : crée le contact dans l'annuaire du syndic (même fonction serveur que la fenêtre syndic, journalisée) ET le rattache à cette
 * copropriété. Une seule base syndic. » Ces deux fonctions sont celles de la fenêtre syndic (`enregistrerContacts`, syndicRepo), sorties telles
 * quelles pour être appelées aussi par la fiche copropriété (`creerEtRattacherContactSyndic`) : la même ligne `gestion_syndic_contact`, les mêmes
 * coordonnées libellées dans `gestion_syndic_coordonnee`. Le rattachement à la copropriété et le journal restent chez l'appelant.
 */
const nul = (s: string | null | undefined): string | null => {
  const t = (s ?? '').trim();
  return t === '' ? null : t;
};

/** UN contact NOUVEAU dans l'annuaire du syndic (sans coordonnées ni affectation) ; rend son identifiant. */
export async function insererContactSyndic(q: RequeteTx, syndicId: number, c: ContactSaisi, rang: number, auteur: Auteur): Promise<number> {
  const { rows } = await q<{ id: string }>(
    `INSERT INTO gestion_syndic_contact (syndic_id, titre, prenom, nom, rang, cree_par_libelle, tous_immeubles, civilite)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id::text`,
    [syndicId, nul(c.titre), nul(c.prenom), nul(c.nom), rang, auteur.libelle, c.tousImmeubles, c.civilite ?? null]);
  return Number(rows[0]?.id);
}

/** Les coordonnées d'un contact : mises à jour (celles qu'on connaît), insérées (les nouvelles), retirées (les absentes) — jamais effacées. */
export async function ecrireCoordonneesContact(q: RequeteTx, contactId: number, coordonnees: readonly CoordonneeSaisie[]): Promise<void> {
  const { rows: kx } = await q<{ id: string }>(
    `SELECT id::text FROM gestion_syndic_coordonnee WHERE contact_id = $1 AND retire_le IS NULL`, [contactId]);
  const kIds = new Set(kx.map((r) => Number(r.id)));
  const kGardes = new Set<number>();
  for (const [kr, k] of coordonnees.entries()) {
    if (k.id != null && kIds.has(k.id)) {
      kGardes.add(k.id);
      await q(`UPDATE gestion_syndic_coordonnee SET sorte = $2, libelle = $3, valeur = $4, rang = $5 WHERE id = $1`,
        [k.id, k.sorte, nul(k.libelle), k.valeur, kr]);
    } else {
      await q(`INSERT INTO gestion_syndic_coordonnee (contact_id, sorte, libelle, valeur, rang) VALUES ($1, $2, $3, $4, $5)`,
        [contactId, k.sorte, nul(k.libelle), k.valeur, kr]);
    }
  }
  const kRetires = [...kIds].filter((x) => !kGardes.has(x));
  if (kRetires.length > 0) {
    await q(`UPDATE gestion_syndic_coordonnee SET retire_le = now() WHERE id = ANY($1::bigint[])`, [kRetires]);
  }
}
