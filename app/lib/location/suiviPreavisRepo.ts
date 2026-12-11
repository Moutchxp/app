import 'server-only';
import { preavisEnCours } from './preavisRepo';
import { avecPrevisites } from './previsiteRepo';
import { avecReponsesRdv } from './reponsesRdvRepo';
import { dureesRdvReglees, minutesRdvAutorisees, plageRdvAutorisee } from './minutesRdvRepo';
import { testDisponible } from './preavisTestRepo';
import type { LignePreavisAccueil } from './preavis';
import { cleRelance, relancesDesTaches } from '../gestion/relanceInvitationRepo';
import { nomsProprietairesDesBiens } from '../gestion/annuaireRepo';

/**
 * ══ 🔴🔴 Arno (05/12/2026) — UN SEUL ÉTAT DU SUIVI DES PRÉAVIS, quel que soit l'endroit d'où on le consulte ═══════════════════════════════════════
 * « Il n'existe qu'UN SEUL état du suivi des préavis » : Gestion › Préavis, accueil Location, pleine page, pastille « Préavis » du menu de la Gestion,
 * compteurs des filtres. CE QUI LES SÉPARAIT (constaté le 05/12/2026 en recette : Gestion « Tous (4) », Location « Tous (9) ») : la route de la Location
 * lisait `preavisEnCours({ tests: { visiteur } })` — AVEC les préavis de TEST de la personne connectée — et celle de la Gestion `preavisEnCours()`,
 * SANS eux ; la Location rendait aussi `preavisTest` (le bouton « Créer un préavis de test »), la Gestion non. Désormais les deux routes rendent CECI,
 * et rien d'autre : mêmes lignes (préavis de TEST de la personne connectée compris, badge « TEST »), même ordre, mêmes compteurs, mêmes informations.
 * Lecture seule ; aucun cache (chaque appel relit la base).
 */
export async function lireSuiviPreavis(o: { visiteurId: number | null; administrateur: boolean }) {
  const suivi = await avecReponsesRdv(await avecPrevisites(await preavisEnCours({ tests: { visiteur: o.visiteurId } })));
  /* 🔴🔴 Arno (11/12/2026) — « on va juste ajouter une ligne destinée à afficher le nom du propriétaire » : le ou les propriétaires de chaque
     bien, tels que la fiche du bien (Gestion) les affiche, posés sur la ligne (une seule lecture pour toute la liste ; une COPIE de chaque ligne,
     les lignes lues ne sont pas modifiées). Les deux routes passent par ICI : la même ligne dans la Location et dans la Gestion (un seul suivi). */
  const proprietaires = await nomsProprietairesDesBiens(suivi.lignes.map((l) => l.lotId));
  const lignes = { ...suivi, lignes: suivi.lignes.map((l) => ({ ...l, proprietaires: proprietaires.get(l.lotId) ?? [] })) };
  return {
    ...lignes,
    preavisTest: { administrateur: o.administrateur, disponible: o.administrateur && await testDisponible() },
    minutesRdv: await minutesRdvAutorisees(), plageRdv: await plageRdvAutorisee(), dureesRdv: await dureesRdvReglees(),
  };
}

/**
 * ══ 🔴🔴 Arno (06/12/2026) — « RELANCER L'INVITATION » : CE QUE L'ENVELOPPE DEMANDE, POSÉ SUR LES LIGNES ════════════════════════════════════════════
 * Pour chaque invité « En attente » ou « Refusé » d'un rendez-vous affiché (pré-visite, état des lieux de sortie) : la demande à relancer et la
 * dernière relance. 🔴 À n'appeler QUE pour un compte qui peut modifier ces rendez-vous (`peutModifierRdvPreavis`, droit relu en base par la
 * route) : sans cet appel, rien de cela n'est rendu, l'écran ne montre aucune enveloppe, et les lignes sont exactement celles d'avant — le suivi
 * lui-même (`lireSuiviPreavis`) reste le même pour tous. Les deux routes (Location, Gestion) passent par ICI. Sans la migration 554 : rien.
 */
export async function poserRelances(lignes: LignePreavisAccueil[]): Promise<void> {
  const aRelancer = (statut: string | null | undefined): boolean => statut === 'en_attente' || statut === 'refusee';
  const taches = lignes.flatMap((l) => [
    l.previsite?.rdv && l.previsite.collegues.some((c) => aRelancer(c.statut)) ? l.previsite.tacheId : null,
    l.edls && aRelancer(l.edls.statut) ? l.edls.tacheId : null,
  ]).filter((x): x is number => typeof x === 'number' && x > 0);
  if (taches.length === 0) return;
  const relances = await relancesDesTaches(taches);
  if (relances.size === 0) return;
  for (const l of lignes) {
    const p = l.previsite;
    if (p && p.rdv && p.tacheId !== null) {
      for (const c of p.collegues) {
        const r = c.collaborateurId !== null && aRelancer(c.statut) ? relances.get(cleRelance(p.tacheId, c.collaborateurId)) : undefined;
        if (r !== undefined) c.relance = r;
      }
    }
    const e = l.edls;
    if (e && e.confieAId !== null && aRelancer(e.statut)) {
      const r = relances.get(cleRelance(e.tacheId, e.confieAId));
      if (r !== undefined) e.relance = r;
    }
  }
}
