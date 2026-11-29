import type { RequeteTx } from '../db/client';
import type { Auteur } from './gestes';

/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 14h48, point 1) UN BÂTIMENT CONFIRMÉ HORS NUMÉROTATION EST JOURNALISÉ ════════════════════════════════════════════════════
 * « une seule fonction de règle partagée, côté écran ET serveur (confirmation transmise et journalisée) ». Chaque intitulé qui a ouvert la fenêtre lettres /
 * chiffres et que l'écran a CONFIRMÉ laisse une ligne au journal : sur la copropriété (sur le bien si la copropriété n'existe pas encore), avec le texte de
 * la fenêtre et l'adresse. Append-only, dans la transaction de l'enregistrement.
 */
export const ACTION_BATIMENT_CONFIRME = 'batiment_numerotation_confirmee';

export async function journaliserConfirmations(q: RequeteTx, o: { coproprieteId: number | null; lotId?: number | null; adresse: string; auteur: Auteur },
  confirmes: readonly { libelle: string; motif: string }[]): Promise<number> {
  const entite = o.coproprieteId !== null ? { nom: 'copropriete', id: o.coproprieteId } : o.lotId != null ? { nom: 'annuaire_lot', id: o.lotId } : null;
  if (entite === null) return 0;
  for (const c of confirmes) {
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, valeur_apres, commentaire, auteur_id, auteur_libelle) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [entite.nom, entite.id, ACTION_BATIMENT_CONFIRME, c.libelle, `${o.adresse} — confirmé : ${c.motif}`, o.auteur.id, o.auteur.libelle]);
  }
  return confirmes.length;
}
