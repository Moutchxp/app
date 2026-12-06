// 🔴 MON ESPACE, LOT 5 (Arno, 02/11/2026) — CRÉER UN COMPROMIS DEPUIS « MON ESPACE » : les lectures du parcours et l'écriture. L'écriture est
// `enregistrerDossier` de la tuile Suivi CA, telle quelle (aucune copie de logique) ; la recherche du n° est `venteDuMandat` (lot 2). Pas de
// `import 'server-only'` (même convention que les dépôts de la Transaction, lus par les épreuves).
import { mandatDisponible, personneTypeDisponible, prixVenteDisponible, repartitionDisponible, uniteCommissionDisponible } from '../admin/schemaDroits';
import { enregistrerDossier, lireNegociateurs, lirePeriodesSociete, lireVentes, type AuteurTx, type Issue, type NegociateurCompte } from '../transaction/repo';
import { societeALaDate, societeDOffice } from '../transaction/societeNegociateur';
import { venteDuMandat } from '../transaction/mandatRepo';
import { LIBELLE_SOCIETE, libellePersonne, type Societe } from '../transaction/modele';
import type { DossierSaisie } from '../transaction/saisie';
import { motifStructureImposee, refusCreation, type TransactionDuMandat } from './creation';

import { estAdministrateur } from './compteRepo';
import { lireMesApporteurs } from './apporteursRepo';
import { MANQUE_TAUX, manquesCreateur, tauxManquants } from './compromisCommun';
import { commissionnesDesComptes } from '../admin/commissionneCompte';
import { apresCreationCompromis, partageDefiniSaisie, type RecapCommun } from './compromisCommunRepo';
import type { TransportDemande } from '../gestion/envoiDemandeTache';
export { estAdministrateur };

/**
 * 🔴 Décision 12 (Arno, 02/11/2026) — LA STRUCTURE DE MON PROFIL, aujourd'hui : le rattachement enregistré sur le compte (`transaction_societe_compte`,
 * daté ; `societeALaDate`) — CRITERIMMO ou MACJ : imposée (la question « Pour quelle structure ? » n'est pas posée) ; les deux, ou aucun rattachement
 * enregistré : null (la question reste). LECTURE SEULE.
 */
export async function structureImposee(compteId: number, aujourdhui: string): Promise<Societe | null> {
  return societeDOffice(societeALaDate((await lirePeriodesSociete([compteId])).get(compteId) ?? [], aujourdhui));
}
/** Côté serveur : un COLLABORATEUR rattaché à une seule structure ne travaille que dans la sienne (un administrateur : le mode agence, inchangé). */
export async function refusStructure(compteId: number, societe: Societe, aujourdhui: string): Promise<string | null> {
  if (await estAdministrateur(compteId)) return null;
  const imposee = await structureImposee(compteId, aujourdhui);
  return imposee === null || imposee === societe ? null : motifStructureImposee(LIBELLE_SOCIETE[imposee]);
}

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E10) — CE QUE LE FORMULAIRE LIT D'UN NÉGOCIATEUR, ET RIEN D'AUTRE. La réponse portait l'objet
 * entier de chaque compte actif : en plus, l'HISTORIQUE DATÉ de ses rattachements à CRITERIMMO / MACJ (`periodes`), son STATUT (associé,
 * salarié, indépendant) et `actif` — qu'aucun écran de « Mon espace » ne lit (le type du formulaire, `NegociateurRef`, ne les porte pas).
 * Restent les cinq champs lus : `id`, `nom`, `societe` (la structure d'aujourd'hui), `commissionne` et `tauxCommission`.
 * ⚠️ Le TAUX d'un collègue reste envoyé : il est AFFICHÉ (décision d'Arno du 07/11/2026 — choisir un collègue sur l'autre côté pré-remplit
 * son champ « Taux de commission (%) », modifiable pour ce compromis). Le retirer viderait ce champ et bloquerait « Enregistrer ». PUR.
 */
export function negociateurDuFormulaire(n: NegociateurCompte): Pick<NegociateurCompte, 'id' | 'nom' | 'societe' | 'commissionne' | 'tauxCommission'> {
  return { id: n.id, nom: n.nom, societe: n.societe, ...(n.commissionne !== undefined ? { commissionne: n.commissionne } : {}),
    ...(n.tauxCommission !== undefined ? { tauxCommission: n.tauxCommission } : {}) };
}

/**
 * Ce que le formulaire de compromis propose depuis « Mon espace » : les négociateurs actifs (pour l'autre côté, décision 2), MES apporteurs (🔴 lot 9 :
 * ceux de l'onglet « Mes apporteurs », la même règle — rattachés à moi, sur mes ventes, que j'utilise ; un administrateur : tous) et les collègues
 * (« + Nouvel apporteur » : rattachement d'un externe), les migrations appliquées. Aucune fiche de vendeur / acquéreur de l'agence n'est proposée
 * (pas d'annuaire des clients hors de la Transaction). LECTURE SEULE.
 */
export async function referencesMonEspace(compteId: number, _administrateur: boolean, aujourdhui: string): Promise<Record<string, unknown>> {
  const [negociateurs, mes] = await Promise.all([lireNegociateurs(aujourdhui), lireMesApporteurs(compteId)]);
  return { lotD: await repartitionDisponible(), personneType: await personneTypeDisponible(), prixVente: await prixVenteDisponible(), mandat: await mandatDisponible(),
    uniteCommission: await uniteCommissionDisponible(), negociateurs: negociateurs.filter((x) => x.actif).map(negociateurDuFormulaire),
    // 🔴 D29 / D38 : `interne` = avec TVA (collaborateur ou Professionnel).
    apporteurs: mes.apporteurs.map((a) => ({ id: a.id, nom: a.fiche.nom, recherche: a.recherche, libelle: a.libelle, ...(a.interne || a.fiche.statutTva === 'professionnel' ? { interne: true } : {}) })),
    // 🔴 Arno (05/11/2026, production) — `collegues` et `personnes` avaient glissé DANS le commentaire ci-dessus (lots D29 puis D38) : la réponse
    //    ne les portait plus et le formulaire tombait au choix du côté (« Cannot read properties of undefined (reading 'map') »).
    collegues: mes.collegues, personnes: [],
    // 🔴 Décision 12 — la structure de mon profil (null : les deux, ou aucun rattachement enregistré : la question reste)
    structureImposee: await structureImposee(compteId, aujourdhui) };
}

/** La transaction qui porte déjà ce n° dans cette structure (sans montant), ou null : le n° est libre. LECTURE SEULE. */
export async function transactionDuMandat(societe: Societe, numero: string): Promise<TransactionDuMandat | null> {
  const prise = await venteDuMandat(societe, numero);
  if (prise === null) return null;
  const v = (await lireVentes(null)).find((x) => x.id === prise.id);
  const personnes = (role: 'vendeur' | 'acquereur'): string[] => (v?.dossier?.personnes ?? []).filter((p) => p.role === role)
    .map(libellePersonne);
  return { id: prise.id, societe: prise.societe, numero: prise.numero, libelle: prise.libelle, statut: prise.statut, dateCompromis: prise.dateCompromis,
    dateActe: prise.dateActe, adresseBien: prise.adresseBien, vendeurs: personnes('vendeur'), acquereurs: personnes('acquereur'),
    entree: v?.dossier?.entree?.nom ?? null, sortie: v?.dossier?.sortie?.nom ?? null };
}

/**
 * Crée le compromis : les conditions de « Mon espace » (`refusCreation`), puis `enregistrerDossier` de la tuile Suivi CA (qui refuse aussi un n°
 * déjà pris). Rend le statut HTTP d'un refus.
 */
export async function creerCompromisMonEspace(compteId: number, s: DossierSaisie, aujourdhui: string, auteur: AuteurTx, deps: { transport?: TransportDemande } = {}):
  Promise<{ ok: true; id: number; commun: RecapCommun } | { ok: false; statut: 403 | 422; motif: string }> {
  const refus = refusCreation(s, { compteId, administrateur: await estAdministrateur(compteId), mandatDisponible: await mandatDisponible() });
  if (refus !== null) return { ok: false, ...refus };
  const autre = await refusStructure(compteId, s.societe, aujourdhui);
  if (autre !== null) return { ok: false, statut: 403, motif: autre };
  // 🔴 Arno (05/11/2026) — LES OBLIGATIONS DU CRÉATEUR, revérifiées ici (l'écran bloque déjà) : ses clients, le collaborateur de l'autre côté, le partage.
  const manques = manquesCreateur({ entreeId: s.entreeId, sortieId: s.sortieId, personnes: s.personnes, partageDefini: partageDefiniSaisie(s.parties) }, compteId);
  if (manques.length > 0) return { ok: false, statut: 422, motif: manques.map((m) => m.message).join(' ') };
  // 🔴 Arno (07/11/2026) — le taux de commission de chaque collaborateur commissionné est SAISI (aucun 50 % par défaut ; l'écran bloque déjà).
  const ids = [s.entreeId, s.sortieId].filter((x): x is number => x !== null);
  const commissionnes = await commissionnesDesComptes(ids);
  const sansTaux = tauxManquants(s, (id) => commissionnes.get(id) ?? true);
  if (sansTaux.length > 0) return { ok: false, statut: 422, motif: sansTaux.map(MANQUE_TAUX).join(' ') };
  const r: Issue<number> = await enregistrerDossier(null, s, aujourdhui, auteur);
  if (!r.ok) return { ok: false, statut: 422, motif: r.motif };
  // APRÈS l'écriture (jamais avant) : la marque « compromis commun » et le mail aux autres collaborateurs ; un échec ne défait rien.
  const commun = await apresCreationCompromis(r.valeur as number, s, compteId, aujourdhui, auteur, deps);
  return { ok: true, id: r.valeur as number, commun };
}
