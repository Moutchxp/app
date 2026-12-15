import type { Auteur } from '../../gestion/gestes';
import { contexteAgDuLot } from '../agCoproprieteRepo';
import { arreteDisponible, enregistrerArrete, lireArrete } from '../arreteComptesRepo';
import type { ArreteComptes } from '../arreteComptes';
import { arreteDeJourMois } from './clotureComptes';

/**
 * ══ 🔴🔴 LA DATE DE CLÔTURE DES COMPTES DE LA COPROPRIÉTÉ D'UN BIEN (Arno, 15/12/2026) — lue et écrite par la fiche copropriété (512) ═══════════════════
 * « Date de clôture annuelle des comptes de la copropriété » = la date d'ARRÊTÉ DES COMPTES de la COPROPRIÉTÉ (partagée par tous ses biens, comme l'AGO).
 * Elle se lit et s'écrit par `arreteComptesRepo.ts` (le même geste que la fiche copropriété : journal « copropriete_arrete_comptes », qui, quand) ; une
 * date déjà saisie n'est JAMAIS remplacée par celle du propriétaire.
 */

/** La copropriété d'un bien (celle de son immeuble) ; `null` : aucune rattachée. */
export async function coproprieteDuLot(lotId: number): Promise<{ id: number; libelle: string } | null> {
  const c = await contexteAgDuLot(lotId);
  return c?.copropriete === null || c?.copropriete === undefined ? null : { id: c.copropriete.id, libelle: c.copropriete.libelle };
}

/** La date d'arrêté des comptes de la copropriété d'un bien ; `null` : pas de copropriété, pas de date, ou base sans la 512. */
export async function arreteDuLot(lotId: number): Promise<ArreteComptes | null> {
  if (!(await arreteDisponible())) return null;
  const c = await coproprieteDuLot(lotId);
  return c === null ? null : (await lireArrete(c.id))?.arrete ?? null;
}

/**
 * La copropriété d'un bien a-t-elle DÉJÀ sa date de clôture ? Vrai aussi quand rien ne peut l'accueillir (base sans la 512, bien sans copropriété
 * rattachée) : alors elle ne se demande pas (rien ne l'enregistrerait).
 */
export async function clotureConnueDuLot(lotId: number | null): Promise<boolean> {
  if (lotId === null || !(await arreteDisponible())) return true;
  const c = await coproprieteDuLot(lotId);
  return c === null ? true : (await lireArrete(c.id))?.arrete !== null;
}

/**
 * À la VALIDATION de la date donnée par le propriétaire : écrite sur la copropriété SEULEMENT si elle n'en a toujours pas (journalisée : qui, quand) ;
 * une date déjà saisie depuis est gardée. Rend `null` (rien à redire) ou le motif d'un refus (rien n'est écrit).
 */
export async function enregistrerClotureDuProprietaire(lotId: number, valeur: unknown, auteur: Auteur): Promise<{ motif: string | null; ecrite: boolean }> {
  const arrete = arreteDeJourMois(valeur);
  if (arrete === null) return { motif: 'La date de clôture des comptes est illisible.', ecrite: false };
  if (!(await arreteDisponible())) return { motif: 'La date de clôture des comptes ne peut pas être enregistrée sur cette base (migration 512 absente).', ecrite: false };
  const c = await coproprieteDuLot(lotId);
  if (c === null) return { motif: 'Ce bien n’est rattaché à aucune copropriété : la date de clôture des comptes ne s’y range pas.', ecrite: false };
  const deja = (await lireArrete(c.id))?.arrete ?? null;
  if (deja !== null) return { motif: null, ecrite: false };
  const r = await enregistrerArrete({ coproprieteId: c.id, jour: arrete.jour, mois: arrete.mois }, auteur);
  if (r.etat === 'ok') return { motif: null, ecrite: true };
  // une date saisie entre-temps (« a_confirmer » : jamais remplacée sans la fiche) — gardée
  if (r.etat === 'a_confirmer') return { motif: null, ecrite: false };
  return { motif: r.etat === 'refus' ? r.motif : 'La date de clôture des comptes n’a pas pu être enregistrée.', ecrite: false };
}
