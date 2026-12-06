// 🔴 MON ESPACE, LOT 5 (Arno, 02/11/2026) — CRÉER UN COMPROMIS DEPUIS « MON ESPACE » : les lectures du parcours et l'écriture. L'écriture est
// `enregistrerDossier` de la tuile Suivi CA, telle quelle (aucune copie de logique) ; la recherche du n° est `venteDuMandat` (lot 2). Pas de
// `import 'server-only'` (même convention que les dépôts de la Transaction, lus par les épreuves).
import { mandatDisponible, personneTypeDisponible, prixVenteDisponible, repartitionDisponible, uniteCommissionDisponible } from '../admin/schemaDroits';
import { enregistrerDossier, lireNegociateurs, lirePeriodesSociete, lireVentes, type AuteurTx, type Issue, type NegociateurCompte } from '../transaction/repo';
import { societeALaDate, societeDOffice } from '../transaction/societeNegociateur';
import { venteDuMandat } from '../transaction/mandatRepo';
import { LIBELLE_SOCIETE, libellePersonne, type Societe } from '../transaction/modele';
import type { DossierSaisie } from '../transaction/saisie';
import { MOTIF_CREATION_SANS_449, motifStructureImposee, refusCreation, type TransactionDuMandat } from './creation';

import { estAdministrateur, estObservateur } from './compteRepo';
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
 * Restent les champs lus : `id`, `nom`, `societe` (la structure d'aujourd'hui), `commissionne` — et `tauxCommission` pour MON SEUL COMPTE.
 * 🔴 DÉCISION D'ARNO DU 06/12/2026 (décision 4) — LE TAUX D'UN COLLÈGUE N'EST PLUS DANS LA PAGE. Le pré-remplissage du 07/11/2026 est gardé à
 * l'identique (choisir un collègue pré-remplit son champ « Taux de commission (%) »), mais la liste des taux de tous les collègues ne sort plus
 * à l'ouverture : le serveur rend le taux du SEUL collègue choisi, au moment du choix (`tauxDuNegociateurChoisi`, ci-dessous). Mon propre taux
 * reste ici : il pré-remplit mon côté dès l'ouverture du formulaire, et c'est le mien. Un compte NON COMMISSIONNÉ : l'écran affiche « Non
 * commissionné », jamais son taux — il ne sort donc jamais, pas même le mien. PUR.
 */
export function negociateurDuFormulaire(n: NegociateurCompte, titulaireId: number): Pick<NegociateurCompte, 'id' | 'nom' | 'societe' | 'commissionne' | 'tauxCommission'> {
  return { id: n.id, nom: n.nom, societe: n.societe, ...(n.commissionne !== undefined ? { commissionne: n.commissionne } : {}),
    ...(n.id === titulaireId && n.commissionne !== false && n.tauxCommission !== undefined ? { tauxCommission: n.tauxCommission } : {}) };
}

export const MOTIF_TAUX_MANDAT_OBLIGATOIRE = 'Le n° de mandat est obligatoire.';
export const MOTIF_TAUX_MANDAT_PRIS = 'Ce n° de mandat est déjà pris dans cette structure : aucun compromis ne s’y crée.';
export const MOTIF_TAUX_COLLEGUE_INCONNU = 'Collaborateur inconnu.';
export const MOTIF_TAUX_LECTURE_SEULE = 'Lecture seule (observateur) : ce compte ne crée pas de compromis.';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 4, constat E10) — LE TAUX DE COMMISSION DU COLLÈGUE QUE JE VIENS DE CHOISIR, pour le compromis
 * que je crée — et rien d'autre. Rendu SEULEMENT si le compte connecté a le droit de créer CE compromis : les conditions de la création, par
 * les mêmes fonctions (`creerCompromisMonEspace`, et le garde central pour l'observateur) —
 *   ① le n° de mandat existe (migration 449) et il est fourni (la route le lit par `lireNumeroMandat`) ;
 *   ② le compte peut écrire : un OBSERVATEUR (lecture seule — le garde central lui refuse toute écriture, donc toute création) n'a aucun taux ;
 *   ③ la structure est la mienne (`refusStructure` : un collaborateur rattaché à une seule structure ne crée que dans la sienne) ;
 *   ④ le n° est LIBRE dans cette structure (`venteDuMandat` : sur un n° déjà pris, on ne crée pas, on « rejoint » — et là les commissions
 *      ne se voient pas) ;
 *   ⑤ le collègue est un de ceux que le formulaire propose (`lireNegociateurs` : compte actif, jamais un observateur).
 * (Le droit « Mon espace » est exigé par la route, relu en base. « Être soi-même sur un côté » ne se vérifie qu'à l'enregistrement : rien
 * n'est encore écrit au moment du choix.)
 * Rend le taux du profil, ou null : non renseigné — ou compte NON COMMISSIONNÉ, dont l'écran n'affiche jamais le taux. LECTURE SEULE.
 */
export async function tauxDuNegociateurChoisi(compteId: number, o: { societe: Societe; numero: string; negociateurId: number }, aujourdhui: string):
  Promise<{ ok: true; taux: number | null } | { ok: false; statut: 403 | 404 | 422; motif: string }> {
  if (!(await mandatDisponible())) return { ok: false, statut: 422, motif: MOTIF_CREATION_SANS_449 };
  // (les trois contrôles partent ensemble ; les comptes — et leurs taux — ne sont LUS en base qu'une fois le droit établi)
  const [observateur, autre, prise] = await Promise.all([estObservateur(compteId), refusStructure(compteId, o.societe, aujourdhui), venteDuMandat(o.societe, o.numero)]);
  if (observateur) return { ok: false, statut: 403, motif: MOTIF_TAUX_LECTURE_SEULE };
  if (autre !== null) return { ok: false, statut: 403, motif: autre };
  if (prise !== null) return { ok: false, statut: 422, motif: MOTIF_TAUX_MANDAT_PRIS };
  const n = (await lireNegociateurs(aujourdhui)).find((x) => x.id === o.negociateurId && x.actif);
  if (n === undefined) return { ok: false, statut: 404, motif: MOTIF_TAUX_COLLEGUE_INCONNU };
  return { ok: true, taux: n.commissionne === false ? null : n.tauxCommission ?? null };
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
    // 🔴 (06/12/2026, décision 4) seul MON taux est dans la page ; celui d'un collègue est demandé au moment où je le choisis
    uniteCommission: await uniteCommissionDisponible(), negociateurs: negociateurs.filter((x) => x.actif).map((n) => negociateurDuFormulaire(n, compteId)),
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
