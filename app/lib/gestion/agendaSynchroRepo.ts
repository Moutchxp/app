import 'server-only';
import { brancherContenuRdv } from './agendaSynchro';

/**
 * ══ 🔴🔴 LOT TACHES-AGENDA — LA SYNCHRONISATION D'UNE TÂCHE VERS L'AGENDA : la porte côté serveur ═══════════════════
 * Le code vit dans `agendaSynchro.ts` (sans garde, pour la CLI de rattrapage — motif F1) ; les écrans, les routes et
 * les dépôts l'importent ICI, sous `server-only`.
 */
export * from './agendaSynchro';

/* 🔴 Arno (04/12/2026) — le titre et la description d'un rendez-vous de pré-visite ou d'état des lieux de sortie, lus par la Location.
   Chargés à la demande (import tardif) : aucun cycle d'imports au démarrage, et la CLI de rattrapage, qui n'importe pas ce fichier, n'en
   dépend pas. */
brancherContenuRdv(async (tacheId, o) => (await import('../location/rdvAgendaRepo')).contenuRdvAgenda(tacheId, o));
