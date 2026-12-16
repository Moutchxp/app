import { query } from '../../db/client';
import { contactsDesPersonnes, proprietairesDesBiens } from '../../gestion/annuaireRepo';
import { sqlPersonneVivante } from '../../gestion/personneVivanteSql';
import { proprietairesDeLaDemande, type ProprietaireSuivi } from './proprietairesDemande';

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 10h21) LA COLONNE « PROPRIÉTAIRE » DE CHAQUE DEMANDE DU SUIVI, EN LECTURES GROUPÉES ════════════════════════════════
 *
 * « on puisse aussi y voir les coordonnées du propriétaire : téléphone et mail » — pour TOUTES les demandes de la liste à la fois (la liste les lit
 * toutes : une lecture par ligne se verrait) :
 *   ① les propriétaires de leurs biens, la règle et l'ordre de la fiche du bien (`proprietairesDesBiens`, une requête) ;
 *   ② les destinataires qui n'en font pas partie (vivants ; rien à lire le plus souvent : le destinataire est sur la fiche) ;
 *   ③ les coordonnées de toutes ces personnes, celles de la fiche (`contactsDesPersonnes`, une requête).
 * 🔒 LECTURE SEULE : aucune donnée n'est écrite. Rend, par demande, ses personnes (`proprietairesDeLaDemande`, la règle pure de la colonne).
 */
export async function proprietairesDesDemandes(
  demandes: readonly { id: number; lotId: number | null; proprietaireId: number }[],
): Promise<Map<number, ProprietaireSuivi[]>> {
  const parDemande = new Map<number, ProprietaireSuivi[]>();
  if (demandes.length === 0) return parDemande;
  const parBien = await proprietairesDesBiens(demandes.flatMap((d) => (d.lotId === null ? [] : [d.lotId])));
  const personnes = new Map<number, { id: number; nom: string }>();
  for (const liste of parBien.values()) for (const p of liste) personnes.set(p.id, p);
  const horsBien = [...new Set(demandes.map((d) => d.proprietaireId))].filter((id) => Number.isSafeInteger(id) && id > 0 && !personnes.has(id));
  if (horsBien.length > 0) {
    const { rows } = await query<{ id: string; nom: string | null }>(
      `SELECT pe.id::text AS id, pe.nom_complet AS nom FROM gestion_annuaire_proprietaire pe
        WHERE pe.id = ANY($1::bigint[]) AND ${await sqlPersonneVivante('pe')}`, [horsBien]);
    for (const r of rows) personnes.set(Number(r.id), { id: Number(r.id), nom: (r.nom ?? '').trim() });
  }
  const coordonnees = await contactsDesPersonnes('proprietaire', [...personnes.keys()]);
  for (const d of demandes) parDemande.set(d.id, proprietairesDeLaDemande(d, { parBien, personnes, coordonnees }));
  return parDemande;
}
