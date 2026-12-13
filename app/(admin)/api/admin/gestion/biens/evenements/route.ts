import 'server-only';
import { exigerCompteActif } from '../../../../../../lib/admin/garde';
import { auteurDeLaRequete } from '../../../../../../lib/gestion/auteur';
import { MOT_INTITULE_OBLIGATOIRE } from '../../../../../../lib/gestion/evenementSansMail';
import {
  contexteCreationSurLeBien, creerEvenementSurLeBien, MOTIF_BIEN_INCONNU,
} from '../../../../../../lib/gestion/evenementSurLeBien';
import { evenementsDuBien, friseDeLEvenement } from '../../../../../../lib/gestion/mongaEtapeRepo';
import { ouvreursDesEvenements } from '../../../../../../lib/gestion/ouvreurEvenementRepo';
import { resumesNouveautes } from '../../../../../../lib/gestion/nouveautesColleguesRepo';
import type { ResumeNouveautes } from '../../../../../../lib/gestion/nouveautesCollegues';

/**
 * ══ 🔴🔴 LOT MONGA-2, POINT 4 — LES ÉVÉNEMENTS D'UN BIEN, POUR LA FICHE ══════════════════════════════════════════
 *
 * Arno : « Dans la fiche du BIEN, UNIQUEMENT si le bien a au moins un événement : un bloc “Événements” placé
 * juste au-dessus du moteur Historique. Les événements en cours sont dépliés avec leur frise, les clos sont
 * repliés (une ligne : titre, dates, dernière étape). »
 *
 * 🔴 LA LISTE VIDE EST LA RÉPONSE, et c'est elle qui tient la promesse « uniquement si » : l'écran n'affiche
 * aucun bloc quand elle est vide. Rendre un bloc vide aurait ajouté un titre sur TOUTES les fiches — ce que la
 * preuve d'empreintes du point 4 interdit.
 *
 * 🔴 LA DERNIÈRE ÉTAPE EST CALCULÉE ICI, pas par l'écran : un événement clos s'affiche replié sur une seule
 * ligne, et il lui faut ce mot sans avoir à charger sa frise entière. Les événements EN COURS, eux, reçoivent
 * leur frise complète — c'est ce qu'« dépliés avec leur frise » veut dire.
 *
 * 🔒 `exigerCompteActif` : ces lignes portent des adresses et des objets d'intervention. `private, no-store`.
 * Runtime Node (driver pg).
 */
export const runtime = 'nodejs';

export async function GET(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  const url = new URL(request.url);
  const cle = (url.searchParams.get('bien') ?? '').trim();
  if (cle === '') return Response.json({ erreur: 'Bien attendu.' }, { status: 400 });
  try {
    /**
     * 🔴🔴 (Arno, 10/12/2026) `?creation=1` — CE QUE LA FENÊTRE « CRÉER UN ÉVÉNEMENT » DOIT SAVOIR AVANT D'ÉCRIRE : le libellé
     * du bien, ses propriétaires en cours, et si le type et l'urgence sont installés (migration 268). LECTURE SEULE.
     * Sans ce paramètre, la réponse est celle d'avant, au caractère près.
     */
    if (url.searchParams.get('creation') !== null) {
      const contexte = await contexteCreationSurLeBien(cle);
      return contexte === null
        ? Response.json({ erreur: MOTIF_BIEN_INCONNU }, { status: 404 })
        : Response.json({ etat: 'ok', ...contexte }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const evenements = await evenementsDuBien(cle);
    // 🔴🔴 (Arno, 27/11/2026, 09h48) qui a ouvert chaque événement (la règle commune)
    const ouvreurs = await ouvreursDesEvenements(evenements.map((e) => e.id));
    /* 🔴🔴 (Arno, 13/12/2026, migration 556) ce que les collègues ont ajouté ou modifié et que la session, CRÉATRICE de l'événement, n'a pas vu :
       la ligne est cerclée de rouge. Une lecture qui échoue se tait (les lignes restent celles d'avant). */
    const nouveautes = await resumesNouveautes(await auteurDeLaRequete(request), evenements.map((e) => e.id)).catch((err: unknown) => {
      console.error('[gestion/biens/evenements] nouveautés des collègues illisibles — aucune ligne cerclée', err);
      return new Map<number, ResumeNouveautes>();
    });
    /**
     * ⚠️ UNE LECTURE DE FRISE PAR ÉVÉNEMENT, ET C'EST BORNÉ PAR LE RÉEL : un bien porte un ou deux événements,
     * pas cinquante (mesuré le 06/10/2026 : le seul bien qui en a en porte **un**). Une requête unique à
     * jointures aurait été plus savante et moins lisible, pour un gain qui n'existe pas à cette échelle.
     */
    const avecFrise = await Promise.all(evenements.map(async (e) => {
      const etapes = await friseDeLEvenement(e.id);
      const majeures = etapes.filter((x) => x.source === 'monga' || x.certitude !== 'ecartee');
      const derniere = majeures.length === 0 ? null : majeures[majeures.length - 1];
      return {
        ...e,
        /**
         * 🔴🔴 LOT ETAT-PAR-LA-FRISE — `clos` DIT CE QUI SE REPLIE, ET C'EST LA FRISE QUI LE DIT.
         *
         * Il valait « l'état fait foi, et `traiteLe` le confirme » — deux lectures de la même colonne, et
         * toutes deux fausses sur GES-2026-000001, dont la carte Clôture avait été retirée. `ouvert` vient
         * maintenant des cartes de BORNE (`evenementsDuBien`), et il n'y a plus qu'une réponse.
         */
        clos: !e.ouvert,
        ...(ouvreurs.has(e.id) ? { ouvreur: ouvreurs.get(e.id) } : {}),
        ...(nouveautes.has(e.id) ? { nouveautesTiers: nouveautes.get(e.id) } : {}),
        nbEtapes: etapes.length,
        derniereEtapeType: derniere?.type ?? null,
        /* 🔴 LOT FRISE-DATE-VIDE-PAR-DEFAUT — une dernière carte validée SANS date n'en donne aucune : `null`, et
           l'écran écrit alors « dernière étape : Devis reçu » sans « le … ». Son jour n'est qu'un repli. */
        derniereEtapeLe: derniere === null || derniere.jourConnu === false ? null : derniere.survenuLe,
      };
    }));
    return Response.json(
      { etat: 'ok', evenements: avecFrise },
      { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    console.error('[gestion/biens/evenements] lecture impossible', e);
    return Response.json({ erreur: 'Lecture impossible : erreur interne du serveur.' }, { status: 503 });
  }
}

/**
 * ══ 🔴🔴 (Arno, 10/12/2026) `POST` — « CRÉER UN ÉVÉNEMENT » DEPUIS LA FICHE DU BIEN, SANS MAIL ═══════════════════════
 *
 * Arno : « que l'on puisse créer un événement via un bouton “créer un événement” et que l'on ne soit pas obligé de
 * passer par un mail pour le faire ». Corps : `{ bien: "<clé du lot>", nouveau: { objet, categorie, urgence, debutLe,
 * closLe, note, concernes? } }` — les champs du formulaire partagé, plus la date de début.
 *
 * 🔴 L'AUTEUR VIENT DE LA SESSION (`auteurDeLaRequete`), L'INSTANT DE L'HORLOGE DU SERVEUR : rien, dans le corps, ne
 * peut dire qui crée ni quand. Les parties (bien, propriétaire, locataire) sont lues par le serveur sur la clé du bien.
 *
 * 🔴 UN REFUS EST UNE RÉPONSE 409 QUI DIT POURQUOI et RIEN n'est écrit ; un bien inconnu rend 404. Les refus :
 *   · l'un des QUATRE CHAMPS OBLIGATOIRES manque (Arno, 10/12/2026 : « Les 4 champs [Titre, Date de début, Catégorie,
 *     Urgence] doivent obligatoirement être renseignés pour pouvoir valider l'événement ») — intitulé absent, vide ou fait
 *     d'espaces ; date de début absente ou vide ; catégorie ou urgence absente, vide ou hors de la liste (« non
 *     précisée » n'est pas une réponse) ;
 *   · la date de début est dans le futur ou illisible, la clôture précède la création, la session est sans compte.
 *
 * 🔒 `exigerCompteActif` relit le compte en base ; le proxy refuse déjà ce verbe à un observateur (garde centrale).
 */
export async function POST(request: Request): Promise<Response> {
  const refus = await exigerCompteActif(request, 'gestion');
  if (refus) return refus;
  let corps: { bien?: unknown; nouveau?: unknown };
  try { corps = (await request.json()) as typeof corps; }
  catch { return Response.json({ erreur: 'Demande illisible.' }, { status: 422 }); }
  const cle = typeof corps.bien === 'string' ? corps.bien.trim().slice(0, 64) : '';
  if (cle === '') return Response.json({ erreur: 'Bien attendu.' }, { status: 400 });
  if (typeof corps.nouveau !== 'object' || corps.nouveau === null) {
    /* 🔴🔴 (Arno, 10/12/2026) sans formulaire, donc sans intitulé : la phrase de l'intitulé obligatoire (source unique). */
    return Response.json({ erreur: MOT_INTITULE_OBLIGATOIRE }, { status: 400 });
  }
  try {
    const issue = await creerEvenementSurLeBien(cle, corps.nouveau, await auteurDeLaRequete(request));
    if (!issue.ok) {
      return Response.json({ erreur: issue.motif }, { status: issue.motif === MOTIF_BIEN_INCONNU ? 404 : 409 });
    }
    return Response.json({ ok: true, evenementId: issue.evenementId, reference: issue.reference });
  } catch (e) {
    console.error('[gestion/biens/evenements] création impossible', e);
    return Response.json({ erreur: 'Création impossible : erreur interne du serveur.' }, { status: 503 });
  }
}
