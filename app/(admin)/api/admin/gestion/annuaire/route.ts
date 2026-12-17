import 'server-only';
import { requeteDepuisLaLocation } from '../../../../../lib/gestion/contexteLocation';
import { enregistrerSortie, notifierSortie } from '../../../../../lib/location/sortieLocatairesRepo';
import { exigerCompteActif } from '../../../../../lib/admin/garde';
import { analyserTerme } from '../../../../../lib/gestion/annuaireRecherche';
import {
  dernierImport, ficheLocataire, ficheLot, ficheLotParCle, ficheProprietaire, indicesParEmail, rechercher,
  rechercherPersonnes,
} from '../../../../../lib/gestion/annuaireRepo';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic : « Enregistrer le départ » envoie le compte rendu interne de sortie — la garde du composeur, étendue (573)
import { cleGesteRecue } from '../../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../../lib/gestion/gesteIdempotentRepo';
import { avecTrace, ecranDemande } from '../../../../../lib/gestion/traceJournal';
import { lireSessionCuration } from '../../../../../lib/admin/sessionServeur';
import type { Auteur } from '../../../../../lib/gestion/gestes';
import type { RepartitionCoordonnee } from '../../../../../lib/gestion/annuaireEdition';
import {
  ajouterOccupant, ajouterProprietaireAuLot, archiverPersonne, creerPersonne,
  supprimerPersonne,
  modifierPersonne, ordonnerPersonnes, remplacerProprietaireDuLot, separerPersonne,
} from '../../../../../lib/gestion/annuaireEditionRepo';
import {
  locationsDuProprietaire, lireOrigineProprietaire, modifierOrigineProprietaire, origineProprietaireDisponible, proprietairesOrigineACompleter, simulerOrigineProprietaire,
} from '../../../../../lib/location/origineProprietaireRepo';
import { verifierOrigineProprietaire } from '../../../../../lib/location/origineProprietaire';

/**
 * /api/admin/gestion/annuaire — LOT ANNUAIRE-1 : LA SEULE PORTE DE LECTURE DE L'ANNUAIRE.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔒 MÊME DROIT QUE LA TUILE GESTION (`exigerCompteActif(request, 'gestion')`), et c'est la seule barrière à tenir :
 * l'annuaire porte les coordonnées de 800 personnes. `private, no-store` : ces réponses ne se mettent en cache nulle
 * part, ni chez le navigateur, ni chez un intermédiaire.
 *
 * 🔴🔴 INVARIANT RÉÉCRIT LE 29/09/2026 — LOT FICHES-ANNUAIRE, ÉTAPE C. Il disait : « LECTURE SEULE,
 * INTÉGRALEMENT […] on n'écrit dans l'annuaire que par la commande d'import, jamais depuis un écran — c'est
 * WIPPIMMO qui fait foi, et une correction saisie ici serait écrasée au prochain import sans prévenir. »
 * Il était JUSTE tant que rien ne protégeait une saisie. Arno a tranché : « ces fiches SONT l'annuaire », elles
 * se modifient, et la migration 278 apporte ce qui rend la promesse tenable — un VERROU PAR CHAMP, que l'import
 * respecte, en signalant la divergence au lieu de l'appliquer. La phrase est donc remplacée, pas supprimée :
 *   · le GET reste strictement en lecture — aucune de ses fonctions n'émet autre chose qu'un SELECT ;
 *   · le POST écrit, et SEULEMENT par `annuaireEditionRepo`, qui journalise et verrouille dans la même
 *     transaction ;
 *   · sans la migration 278, chaque écriture rend `sans_schema` et l'écran grise « Modifier » avec son motif.
 *
 * QUATRE QUESTIONS EN LECTURE, UNE SEULE ROUTE, parce qu'elles partagent exactement le même droit et le même cache :
 *   · `?q=…`             la recherche — elle rend des PERSONNES (lot ANNUAIRE-PERSONNES) ;
 *                        `?q=…&biens=1` rend les LOTS, pour la commande d'épreuve de l'annuaire
 *   · `?proprietaire=N`  `?lot=N`  `?locataire=N`   une fiche
 *   · `?emails=a,b`      le pont avec la boîte mail : qui sont ces expéditeurs ?
 *
 * ⚠️ `sans_schema` (migration 253 non appliquée) n'est PAS une erreur : c'est un état, rendu en 200 avec
 * `etat: 'sans_schema'`. L'écran affiche alors « annuaire pas encore installé » — une erreur 500 laisserait croire
 * à une panne, et une réponse vide à un annuaire sans personne dedans.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
export const runtime = 'nodejs';

const ENTETES = { 'Cache-Control': 'private, no-store' } as const;

/** Un identifiant lu dans l'adresse. Refuse `0` et le non-numérique : inutile d'interroger pour rien. */
function identifiant(brut: string | null): number | null {
  if (brut === null || !/^[1-9]\d{0,15}$/.test(brut)) return null;
  const n = Number(brut);
  return Number.isSafeInteger(n) ? n : null;
}

export async function GET(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;

  const url = new URL(request.url);
  /* Arno (21/10/2026, 403) — LA VUE DE LA GESTION (`vue=gestion`, posée par l'annuaire et sa barre) écarte les biens en LOCATION
     SEULE ; jamais depuis la Location (la même fiche y montre tout), jamais pour les sélecteurs de mails (ils ne la posent pas). */
  const vue = { horsLocationSeule: url.searchParams.get('vue') === 'gestion' && !requeteDepuisLaLocation(request) };
  try {
    /* 🔴 Arno (25/10/2026, 425) — L'ORIGINE DU CONTACT d'un propriétaire (fiche) et ses locations (le report proposé) ; la liste
       « Origine à compléter » (« Origine inconnue » ou à renseigner). */
    const idOrigine = identifiant(url.searchParams.get('origineProprietaire'));
    if (idOrigine !== null) {
      const [origine, locations] = await Promise.all([lireOrigineProprietaire(idOrigine), locationsDuProprietaire(idOrigine)]);
      return Response.json({ etat: 'ok', data: { disponible: origine !== null, origine, locations } }, { headers: ENTETES });
    }
    if (url.searchParams.get('origineDisponible') === '1') {
      return Response.json({ etat: 'ok', data: { disponible: await origineProprietaireDisponible() } }, { headers: ENTETES });
    }
    if (url.searchParams.get('origineACompleter') === '1') {
      return Response.json({ etat: 'ok', data: await proprietairesOrigineACompleter() }, { headers: ENTETES });
    }
    const idProprietaire = identifiant(url.searchParams.get('proprietaire'));
    if (idProprietaire !== null) return Response.json(await ficheProprietaire(idProprietaire, vue), { headers: ENTETES });

    const idLot = identifiant(url.searchParams.get('lot'));
    if (idLot !== null) return Response.json(await ficheLot(idLot), { headers: ENTETES });

    /**
     * 🔴 LOT MODALE-RATTACHER-PROPRE — LA MÊME FICHE, DEMANDÉE PAR LA CLÉ WIPPIMMO.
     *
     * La pastille « i » de la modale de rattachement ne connaît du bien que sa CLÉ : c'est elle, la cible de
     * rattachement, et l'identifiant interne de l'annuaire ne voyage nulle part dans ce chemin. Elle demande
     * donc la fiche par la clé — la MÊME fiche, par la MÊME fonction (`ficheLotParCle` ne fait que résoudre la
     * clé puis appeler `ficheLot`). Deux lectures de « la fiche d'un bien » finiraient par montrer deux choses.
     */
    const cleLot = (url.searchParams.get('lotCle') ?? '').trim().slice(0, 64);
    if (cleLot !== '') return Response.json(await ficheLotParCle(cleLot), { headers: ENTETES });

    const idLocataire = identifiant(url.searchParams.get('locataire'));
    if (idLocataire !== null) return Response.json(await ficheLocataire(idLocataire, vue), { headers: ENTETES });

    const emails = url.searchParams.get('emails');
    if (emails !== null) {
      // Borné : un fil ne porte jamais des centaines d'expéditeurs, et une liste sans borne serait un levier.
      const liste = emails.split(',').map((e) => e.trim()).filter((e) => e !== '').slice(0, 20);
      return Response.json(await indicesParEmail(liste), { headers: ENTETES });
    }

    /**
     * ══ 🔴🔴 LOT ANNUAIRE-PERSONNES — L'ANNUAIRE RÉPOND PAR DES PERSONNES ═════════════════════════════════════
     *
     * Constat d'Arno : « un annuaire sert à chercher une PERSONNE. Aujourd'hui les résultats sont des biens. »
     * `?q=` rend donc des personnes. Ce que la recherche ACCEPTE n'a pas bougé d'un mot — nom, adresse, commune,
     * téléphone, e-mail, n° de lot — c'est ce qu'elle REND qui change.
     *
     * 🔴 `rechercher` (les LOTS) RESTE APPELABLE par `?q=…&biens=1`, et ce n'est pas une survivance : la commande
     * d'épreuve de l'annuaire (`gestion:annuaire:epreuve`) s'en sert pour vérifier qu'une adresse, une commune et
     * un n° de lot retrouvent bien LEUR LOT. La retirer aurait supprimé le seul contrôle automatique de
     * l'indexation des biens. La recherche de bien du panneau « Rattacher à un bien », elle, passe par
     * `chercherBiens`, un tout autre chemin — aucun des deux n'est touché.
     */
    const terme = analyserTerme(url.searchParams.get('q'));
    if (url.searchParams.get('biens') === '1') {
      const [resultats, importe] = await Promise.all([rechercher(terme), dernierImport()]);
      return Response.json({ ...resultats, terme, importe }, { headers: ENTETES });
    }
    const avecArchivees = url.searchParams.get('archivees') === '1';
    const [personnes, importe] = await Promise.all([
      rechercherPersonnes(terme, { avecArchivees, ...vue }), dernierImport(),
    ]);
    return Response.json({ ...personnes, terme, importe }, { headers: ENTETES });
  } catch (e) {
    // Pas de catch muet : une liste vide se lirait « personne ne correspond », ce qui serait un mensonge.
    console.error('[api/admin/gestion/annuaire] lecture impossible', e);
    return Response.json({ etat: 'erreur', message: 'Lecture impossible : la base n’a pas répondu.' }, { status: 503 });
  }
}

/**
 * ══ 🔴🔴 LES ÉCRITURES DE L'ANNUAIRE — LOT FICHES-ANNUAIRE, ÉTAPE C ═══════════════════════════════════════════════
 *
 * UNE SEULE PORTE, UN `action` PAR GESTE. Tous partagent le même droit (`gestion`), le même auteur et la même règle
 * de refus : ouvrir une route par geste aurait multiplié par dix l'endroit où oublier la garde.
 *
 * 🔒 L'AUTORISATION EST RELUE EN BASE par `exigerCompteActif` AVANT tout ; `auteurDeLaRequete` ne fait que LIRE
 * l'identité déjà validée, pour le journal. Confondre les deux donnerait un nom sans donner un droit.
 *
 * ⚠️ `sans_schema` N'EST PAS UNE ERREUR : c'est un état, rendu en 200. L'écran grise alors « Modifier » et écrit
 * son motif. Une 500 laisserait croire à une panne ; un succès silencieux serait un mensonge.
 *
 * 🔴 AUCUNE SUPPRESSION N'EST ATTEIGNABLE D'ICI. « Archiver » DATE une ligne et se défait ; il n'existe pas
 * d'action qui efface — ni pour une personne, ni pour une coordonnée, ni pour une occupation.
 */
export async function POST(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  const auteur = await auteurDeLaRequete(request);

  let corps: Record<string, unknown>;
  try {
    corps = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ etat: 'refus', motif: 'Demande illisible.' }, { status: 400, headers: ENTETES });
  }

  const action = typeof corps.action === 'string' ? corps.action : '';
  const sujet = corps.sujet === 'proprietaire' || corps.sujet === 'locataire' ? corps.sujet : null;
  const id = typeof corps.id === 'number' && Number.isSafeInteger(corps.id) && corps.id > 0 ? corps.id : null;

  try {
    if (action === 'modifier') {
      if (sujet === null || id === null) return mauvaiseDemande();
      const champs = (corps.champs ?? {}) as Parameters<typeof modifierPersonne>[2];
      // 🔴 Arno (24/10/2026, 417) — depuis un écran tracé (« Suivi du mois ») : la session et l'écran au journal, et le repère
      // d'ouverture (`depuisJournalId`) : une fiche modifiée depuis par quelqu'un d'autre n'est pas écrasée.
      const ecran = ecranDemande(corps.ecran);
      const depuis = typeof corps.depuisJournalId === 'number' && Number.isSafeInteger(corps.depuisJournalId) && corps.depuisJournalId >= 0
        ? corps.depuisJournalId : undefined;
      const trace = ecran === null ? null : { sessionId: (await lireSessionCuration(request)).jti, ecran };
      const issue = await avecTrace(trace, () => modifierPersonne(sujet, id, champs, auteur, depuis === undefined ? {} : { depuisJournalId: depuis }));
      return Response.json(issue, { status: issue.etat === 'conflit' ? 409 : 200, headers: ENTETES });
    }
    // 🔴 Arno (25/10/2026, 425) — l'origine du contact d'un propriétaire, modifiée dans sa fiche ; `reporter` : aux seules locations « à renseigner ».
    if (action === 'origine-proprietaire') {
      if (id === null) return mauvaiseDemande();
      // 🔴 Arno (25/10/2026) — `simuler` : les conséquences, SANS RIEN ÉCRIRE (double validation de l'écran).
      if (corps.simuler === true) return Response.json(await simulerOrigineProprietaire(id, corps.origine, corps.reporter === true), { headers: ENTETES });
      const trace = { sessionId: (await lireSessionCuration(request)).jti, ecran: 'Fiche du propriétaire' as const };
      const issue = await avecTrace(trace, () => modifierOrigineProprietaire(id, corps.origine, corps.reporter === true, auteur));
      return Response.json(issue, { headers: ENTETES });
    }
    if (action === 'ordonner') {
      if (sujet === null || !Array.isArray(corps.ids)) return mauvaiseDemande();
      const ids = corps.ids.filter((x): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x > 0);
      return Response.json(await ordonnerPersonnes(sujet, ids, auteur), { headers: ENTETES });
    }
    if (action === 'archiver' || action === 'restaurer') {
      if (sujet === null || id === null) return mauvaiseDemande();
      return Response.json(
        await archiverPersonne(sujet, id, action === 'archiver', auteur), { headers: ENTETES });
    }
    /**
     * ══ 🔴🔴 LOT SUPPRIMER-CARTE — SUPPRIMER UNE FICHE ═══════════════════════════════════════════════════════
     *
     * 🔒 LE GARDE « au moins un propriétaire » N'EST PAS ICI : il est DANS LA TRANSACTION
     * (`supprimerPersonne`), après un `FOR UPDATE`. Le mettre dans la route le rendrait contournable par une
     * fenêtre restée ouverte pendant qu'un collègue retire l'autre propriétaire — et c'est exactement le cas
     * qu'Arno demande de couvrir « y compris en appel direct ».
     *
     * ⚠️ AUCUN `DELETE` HTTP : le verbe de cette route reste `POST`, comme pour les autres gestes. Un `DELETE`
     * ferait croire à une suppression de ligne, alors que rien n'est effacé en base.
     */
    if (action === 'supprimer') {
      if (sujet === null || id === null) return mauvaiseDemande();
      return Response.json(await supprimerPersonne(sujet, id, auteur), { headers: ENTETES });
    }
    if (action === 'separer') {
      if (sujet === null || id === null) return mauvaiseDemande();
      const premier = typeof corps.premier === 'string' ? corps.premier : '';
      const second = typeof corps.second === 'string' ? corps.second : '';
      const repartition = Array.isArray(corps.repartition) ? corps.repartition as RepartitionCoordonnee[] : [];
      return Response.json(
        await separerPersonne(sujet, id, { premier, second, repartition }, auteur), { headers: ENTETES });
    }
    if (action === 'creer') {
      if (sujet === null || typeof corps.nom !== 'string') return mauvaiseDemande();
      /**
       * 🔴 LOT FICHES-RETOUCHES-2 — LA CRÉATION PORTE TOUTE LA FICHE, coordonnées comprises. L'écran d'ajout est
       * désormais la carte « Modifier », vide : il envoie les mêmes champs, et le dépôt les écrit tous dans UNE
       * transaction. Deux appels laisseraient, au moindre refus du second, une fiche nue dans l'annuaire.
       */
      const champs = (corps.champs ?? {}) as Parameters<typeof creerPersonne>[1];
      // 🔴 Arno (25/10/2026, 425) — un PROPRIÉTAIRE ne se crée qu'avec son origine du contact (« Origine inconnue » est un choix).
      if (sujet === 'proprietaire' && await origineProprietaireDisponible()) {
        const o = verifierOrigineProprietaire(corps.origine);
        if (!o.ok) return Response.json({ etat: 'refus', motif: o.motif }, { headers: ENTETES });
        return Response.json(await creerPersonne(sujet, { ...champs, nom: corps.nom }, auteur, { origine: o.valeur }), { headers: ENTETES });
      }
      return Response.json(
        await creerPersonne(sujet, { ...champs, nom: corps.nom }, auteur), { headers: ENTETES });
    }
    /* ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC : « Enregistrer le départ » écrit la sortie PUIS envoie le compte rendu interne — « gardée par la même garde
       d'idempotence que le composeur ». La clé est posée AVANT l'écriture (`gestion_geste_idempotent`, 573) : une clé déjà reçue ne refait RIEN et rend la
       réponse de la première fois (`deja: true`). Sans clé (un écran d'avant) : exactement le geste d'avant. */
    if (action === 'depart') {
      return await routeAvecGesteIdempotent({ cle: cleGesteRecue(corps.cleIdempotence), action: 'annuaire:depart', auteur },
        async () => Response.json(await gesteDeBien(action, corps, auteur), { headers: ENTETES }));
    }
    if (action === 'ajouter-proprietaire' || action === 'remplacer-proprietaire' || action === 'ajouter-occupant') {
      return Response.json(await gesteDeBien(action, corps, auteur), { headers: ENTETES });
    }
    return mauvaiseDemande();
  } catch (e) {
    console.error('[api/admin/gestion/annuaire] écriture impossible', e);
    return Response.json(
      { etat: 'erreur', message: 'Enregistrement impossible : la base n’a pas répondu. Rien n’a été modifié.' },
      { status: 503 });
  }
}

const mauvaiseDemande = (): Response =>
  Response.json({ etat: 'refus', motif: 'Demande incomplète.' }, { status: 400, headers: ENTETES });

/**
 * LES GESTES QUI PORTENT SUR UN BIEN plutôt que sur une personne : ajouter ou remplacer un propriétaire, ajouter
 * un occupant, enregistrer un départ. Rangés à part parce qu'ils lisent d'autres identifiants — un lot, une
 * occupation — et qu'un `if` de plus dans la porte l'aurait rendue illisible.
 */
async function gesteDeBien(
  action: string, corps: Record<string, unknown>, auteur: Auteur,
): Promise<unknown> {
  const nombre = (v: unknown): number | null =>
    typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null;
  const date = (v: unknown): string | null =>
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;

  if (action === 'ajouter-proprietaire') {
    const lotId = nombre(corps.lotId); const pid = nombre(corps.proprietaireId);
    if (lotId === null || pid === null) return { etat: 'refus', motif: 'Demande incomplète.' };
    return ajouterProprietaireAuLot(lotId, pid, date(corps.depuis), auteur);
  }
  if (action === 'remplacer-proprietaire') {
    const lotId = nombre(corps.lotId);
    const ancienId = nombre(corps.ancienId); const nouveauId = nombre(corps.nouveauId);
    if (lotId === null || ancienId === null || nouveauId === null) {
      return { etat: 'refus', motif: 'Demande incomplète.' };
    }
    return remplacerProprietaireDuLot(lotId, { ancienId, nouveauId, date: date(corps.date) }, auteur);
  }
  if (action === 'ajouter-occupant') {
    const lotId = nombre(corps.lotId); const lid = nombre(corps.locataireId);
    if (lotId === null || lid === null) return { etat: 'refus', motif: 'Demande incomplète.' };
    return ajouterOccupant(lotId, lid, date(corps.entree), auteur);
  }
  // 🔴 « UNE SEULE PORTE » (Arno, 18/10/2026) : le départ de la Gestion appelle LA fonction de sortie commune — mêmes
  //    contrôles (date obligatoire, jamais dans le futur ni plus d'un an en arrière, jamais avant l'entrée, aucune date
  //    écrasée), mêmes annexes du bail, même journal, même mail (envoyé APRÈS, jamais bloquant).
  const occupationId = nombre(corps.occupationId);
  if (occupationId === null) return { etat: 'refus', motif: 'Demande incomplète.' };
  const r = await enregistrerSortie({ occupationId, sortants: [occupationId], date: date(corps.sortie) }, auteur);
  if (r.etat !== 'ok') return r;
  const m = await notifierSortie(r.data, auteur);
  return { etat: 'ok', data: undefined, mail: { envoye: m.envoye, ignore: false, motif: m.motif } };
}
