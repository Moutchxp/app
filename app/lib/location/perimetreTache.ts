import 'server-only';
import { perimetreDuGeste } from './perimetreDuGeste';
import { avecPerimetreTest } from './perimetreTest';

/**
 * ══ 🔴🔴 Arno (06/12/2026) — UNE RÉPONSE À UNE INVITATION, DANS LE PÉRIMÈTRE DU PRÉAVIS DE TEST DE SA TÂCHE ═══════════════════════════════════════
 * « Applique le même périmètre « préavis de test » que le reste : aucun mail réel vers gestion@ ni vers un collègue pour un préavis TEST, en
 * recette comme en production. »
 *
 * CE QUI MANQUAIT. Les routes d'écriture de l'administration s'exécutent dans le périmètre du test qu'elles touchent (`dansLePerimetreDuTest`),
 * et la synchronisation d'agenda retrouve seule celui de sa tâche. Mais les deux routes qui RÉPONDENT à une invitation — le lien du mail
 * (`/api/tache/reponse`, page publique, sans connexion) et « Mes tâches » (`/api/admin/taches/reponse`) — s'exécutaient hors de tout
 * périmètre : pour le rendez-vous d'un préavis de TEST, la confirmation de la réponse visait gestion@ et le collègue qui avait invité, et le
 * récapitulatif partait sans « [TEST] » (constaté le 06/12/2026 au journal de la recette).
 *
 * DÉSORMAIS tout le traitement de la réponse (`f` : la réponse elle-même, l'agenda, le récapitulatif, la confirmation) s'exécute dans le
 * périmètre du test de la tâche : le verrou des mails (`avecVerrouTest`) ne laisse partir un message qu'à l'adresse du créateur du test, objet
 * « [TEST] » ; un message dont il n'est pas destinataire ne part pas (refus dit, tracé comme un échec — comme partout ailleurs). Une tâche
 * ordinaire, ou une base sans la migration 473 : `f` tel quel, rien ne change.
 *
 * 🔒 LE PÉRIMÈTRE NE VIENT QUE DE LA TÂCHE passée par la route — celle que le SERVEUR a retrouvée (le lien, la demande) —, jamais d'un champ du
 * corps de la requête : la page du lien est publique, et une réponse ordinaire ne doit pas pouvoir se glisser dans le périmètre d'un test (ses
 * mails disparaîtraient). C'est pourquoi `dansLePerimetreDuTest`, qui lit le corps, ne convient pas ici.
 * `refus` : la réponse de la route si le périmètre ne peut pas être établi (deux tests pour une tâche) — rien n'est alors traité.
 */
export async function dansLePerimetreDeLaTache<T>(tacheId: number | null, f: () => Promise<T>, refus: (motif: string) => T): Promise<T> {
  if (tacheId === null) return f();
  const p = await perimetreDuGeste({ tacheIds: [tacheId] });
  if (!p.ok) return refus(p.motif);
  return avecPerimetreTest(p.perimetre, f);
}
