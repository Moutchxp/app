/**
 * ══ 🔴🔴 CE QUI SE DEMANDE ENCORE (Arno, 05/12/2026, point 4 — corrigé le 15/12/2026) — module PUR ══════════════════════════════════════════════════════
 *
 * L'INCIDENT (production, demande n° 1, journal public) : le 14/12/2026 à 22h09:25, une demande portant le SEUL bloc « Demande de décompte de charges
 * annuelle » ; à 22h11:07, la minuterie de la Location (toutes les 5 minutes) l'a dite « complétée par l'agence » (ses deux rubriques marquées
 * « remplies par l'agence », son lien fermé), puis classée « Toutes les informations reçues ont été validées » — 13 secondes avant que le propriétaire
 * ne valide son envoi, refusé alors (« Ce lien n'est plus valide »). Rien n'avait été reçu.
 *
 * LA CAUSE : la règle tenait pour OBTENUE toute rubrique qui ne MANQUE pas sur la fiche du bien. Or trois rubriques ne manquent jamais sur la fiche quand on
 * les demande : le décompte (HORS FICHE : rien ne s'y écrit, « jamais compté comme manquant »), la dernière et la prochaine AGO (proposées même quand la
 * fiche les a, « pour pouvoir le redemander chaque année »). Pour elles, la fiche ne dit RIEN de la réponse : seule la demande le dit.
 *
 * LA RÈGLE (une seule, pour la minuterie, les gestes du suivi, les relances, le classement d'une réponse) — une rubrique demandée est OBTENUE quand :
 *   · le propriétaire l'a donnée (reçue, ou proposée à valider) ou l'agence l'a complétée (« Compléter ») — l'état de la rubrique dans la demande ;
 *   · rubrique de la fiche : elle n'y manque plus (l'agence l'a remplie) — inchangé ;
 *   · AGO : la fiche en a enregistré une DEPUIS la création de la demande (l'agence l'a obtenue entre-temps), ou elle est sans objet (copropriété « Non ») ;
 *   · décompte : jamais par la fiche.
 * Une valeur REFUSÉE se redemande (inchangé). La prochaine AGO reste FACULTATIVE (Arno, 14/12 : « Une prochaine AGO laissée vide n'empêche pas un « Retour
 * complet » ») : laissée vide dans une réponse du propriétaire, elle ne se demande plus ; AVANT toute réponse, elle se demande.
 */
import { descripteur, estRetiree } from './catalogue';

/** La dernière et la prochaine AGO réglées par la FICHE (enregistrées depuis la demande, ou sans objet). */
export interface AgoReglees { derniere: boolean; prochaine: boolean }
export const AUCUNE_AGO_REGLEE: Readonly<AgoReglees> = { derniere: false, prochaine: false };

/** Une rubrique dont la fiche du bien ne dit pas si le propriétaire a répondu : le décompte (hors fiche), la dernière et la prochaine AGO. PUR. */
export function sansTemoinSurLaFiche(cle: string): boolean {
  return cle === 'agoDerniere' || cle === 'agoProchaine' || descripteur(cle)?.bloc === 'decompte';
}

/**
 * Les rubriques demandées que la FICHE ne règle pas : les manques (inchangé) ; le décompte, toujours ; une AGO, tant que la fiche n'en a pas enregistré une
 * depuis la demande. L'état des rubriques dans la demande (reçue, proposée, complétée) est le second filtre (`resteADemander`). PUR.
 */
export function restantsDeLaDemande(champs: readonly string[], manques: ReadonlySet<string>, ago: AgoReglees): string[] {
  return champs.filter((c) => {
    // 🔴🔴 (Arno, 15/12/2026) une rubrique RETIRÉE (l'« exercice concerné ») ne se demande plus, même à une demande d'avant qui la porte
    if (estRetiree(c)) return false;
    if (c === 'agoDerniere') return !ago.derniere;
    if (c === 'agoProchaine') return !ago.prochaine;
    if (sansTemoinSurLaFiche(c)) return true;
    return manques.has(c);
  });
}

/**
 * Ce qui se demande ENCORE : les restants sans réponse du propriétaire (reçue, proposée) ni complément de l'agence — `obtenues`, les rubriques dans l'un de
 * ces états ; une valeur refusée n'y est pas : elle se redemande. `prochaineLaisseeVide` : la prochaine AGO, toujours « demandée », alors qu'une réponse du
 * propriétaire est arrivée — facultative, elle ne se demande plus. PUR.
 */
export function resteADemander(restants: readonly string[], obtenues: ReadonlySet<string>, prochaineLaisseeVide: boolean): string[] {
  return restants.filter((c) => !obtenues.has(c) && !(c === 'agoProchaine' && prochaineLaisseeVide));
}

/**
 * ══ 🔴🔴 « REMPLI PAR L'AGENCE » : SEULEMENT S'IL L'EST VRAIMENT (Arno, 15/12/2026, après-midi) ═════════════════════════════════════════════════════════════
 * Arno : « Pourquoi j'ai des champs qui sont indiqués comme "remplis par l'agence" en cartouche vert alors qu'il n'y a aucune information en base et rien
 * n'a été saisi ? » — LA CAUSE : la minuterie posait l'état « rempli par l'agence » sur toute rubrique que la fiche ne disait pas manquante ; or la fiche ne
 * dit RIEN du décompte ni des AGO (`sansTemoinSurLaFiche`) : elles passaient « remplies » sans rien (production, demandes n° 1 et 2). La règle des relances
 * tenait ensuite cet état pour une rubrique OBTENUE.
 * Une rubrique « remplie par l'agence » ne compte (à l'écran, pour les relances, pour le classement) que si l'agence l'a VRAIMENT saisie (« Compléter » /
 * « Modifier », journalisés) ou si la fiche la règle (elle n'est pas « restante ») ; sinon elle est « Demandé » (encore demandée) ou « Non demandé ».
 * Aucune donnée n'est modifiée : l'état gardé en base est relu ainsi. PUR.
 */
export type EtatRempliAgence = 'agence' | 'demande' | 'non_demande';
export function etatRempliAgence(o: { saisieParLAgence: boolean; restante: boolean; demandee: boolean }): EtatRempliAgence {
  if (o.saisieParLAgence || !o.restante) return 'agence';
  return o.demandee ? 'demande' : 'non_demande';
}
/**
 * 🔴🔴 (Arno, 15/12/2026, 23h52 — demande n° 2 de la production : « Décompte : exercice concerné », « Complété par l'agence », « — ») une rubrique RETIRÉE que
 * la minuterie a posée « remplie par l'agence » SANS aucune saisie (ni valeur du propriétaire, ni « Compléter » / « Modifier » journalisé) : rien n'a été
 * reçu ni saisi — elle ne se montre pas, comme une rubrique retirée encore « demandée ». L'état gardé en base n'est pas modifié : il est relu. PUR.
 */
export function artefactDeRubriqueRetiree(o: { retiree: boolean; etat: string; valeurProprietaire?: string | null; saisieParLAgence: boolean }): boolean {
  return o.retiree && o.etat === 'rempli_agence' && (o.valeurProprietaire ?? null) === null && !o.saisieParLAgence;
}
/** Les événements du journal d'une VRAIE saisie de l'agence (leur `detail.cle` est la rubrique). */
export const EVENEMENTS_SAISIE_AGENCE = ['completer_agence', 'modifier_agence'] as const;
