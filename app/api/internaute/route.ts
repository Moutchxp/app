import { NextResponse } from 'next/server';
import { validerCorpsIngestion } from '../../lib/internaute/ingestion';
import { ingererProfil, ErreurAucunConsentement } from '../../lib/internaute/socle';
import { signerJetonRectification, signerJetonEmission } from '../../lib/internaute/jetonRectification';
import { exigerInternaute } from '../../lib/internaute/authGarde';
import { lireCompte } from '../../lib/internaute/espace';
import { champsVidesACompleter } from '../../lib/internaute/coordonneesConnues';
import { validerRectification } from '../../lib/internaute/rectification';
import { rectifierInternaute, declarerResidence } from '../../lib/internaute/cycleVie';
import { residenceDeclaree, type DeclarationProjet } from '../../lib/internaute/residenceCompte';
import { refusDeRythme } from '../../lib/cadence/memoire';
import { appliquerAdresseDuFormulaire } from '../../lib/internaute/adresseDuFormulaire';

/**
 * Internaute CONNECTÉ dont le compte n'avait pas tout (lot COORDONNEES-CONNU, décision 3a d'Arno du 16/10/2026) : la page
 * ne lui a demandé QUE ce qui manquait. On complète les CASES VIDES de SON compte — jamais d'écrasement, jamais l'e-mail —
 * par le chemin de rectification existant (`validerRectification` + `rectifierInternaute`, journalisé, canal 'tunnel').
 * Même geste pour l'ADRESSE DE RÉSIDENCE déclarée par l'analyse (lot COORDONNEES-CONNU-REEL) : elle remplace celle du compte.
 * VERROU : uniquement si la SESSION désigne ce même dossier (sinon quiconque connaît un e-mail remplirait le compte d'un
 * autre). Non connecté : rien n'est écrit sur un compte. Best-effort : un échec ne bloque jamais l'ingestion ni le certificat.
 */
async function completerCompteConnecte(
  request: Request,
  internauteId: string,
  identite: { prenom: string; nom: string; telephone: string | null },
  projet: DeclarationProjet,
) {
  try {
    const garde = await exigerInternaute(request);
    if ('refus' in garde || garde.internauteId !== internauteId) return;
    const patch = champsVidesACompleter(await lireCompte(internauteId), identite);
    const v = Object.keys(patch).length > 0 ? validerRectification(patch) : null;
    if (v?.ok) await rectifierInternaute(internauteId, v.champs, null, 'tunnel');
    // Lot COORDONNEES-CONNU-REEL (16/10/2026) — « Oui » → l'adresse du bien analysé devient la résidence du compte ;
    // « Non » + adresse saisie → l'adresse saisie. La plus récente remplace la précédente ; journalisé (cycleVie).
    const residence = residenceDeclaree(projet);
    if (residence) await declarerResidence(internauteId, residence.adresse, residence.source, 'tunnel');
  } catch (e) {
    console.error('[internaute] complétion du compte connecté indisponible', (e as Error)?.name ?? 'Erreur');
  }
}

// Runtime Node explicite (comme /api/analyse) : le driver `pg` (socle.ts) exige Node, jamais l'edge runtime.
export const runtime = 'nodejs';

/**
 * POST /api/internaute — INGESTION nominative (module Internaute, LOT 2). Route PUBLIQUE (fin de tunnel).
 *
 * Reçoit identité + consentements acceptés + projet (données moteur capturées en LECTURE SEULE). Persiste en UNE
 * transaction (A identité → B preuves de consentement append-only → C projet). INVARIANT : rien n'est persisté sans
 * AU MOINS UN consentement (parmi F1/F2/F3) — porte structurelle. AUCUNE donnée nominative n'est émise vers M2 ; le
 * moteur n'est ni rappelé ni modifié (golden intact). En cas d'échec, ROLLBACK complet ; la réponse permet au front
 * de rester NON bloquant (le certificat/le flux produit reste affiché).
 */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, erreur: 'corps JSON invalide' }, { status: 422 });
  }

  const validation = validerCorpsIngestion(body);
  if (!validation.ok) {
    return NextResponse.json({ ok: false, erreurs: validation.erreurs }, { status: 422 });
  }

  // 🔴 AUDIT DE SÉCURITÉ (06/12/2026) — route publique qui écrit en base et ouvre droit à une émission : rythme borné (`cadence/memoire.ts`),
  //    APRÈS la validation (une requête mal formée ne consomme rien), AVANT toute écriture.
  const tropVite = refusDeRythme('ingestion', request);
  if (tropVite) return tropVite;

  // NON-COUPLAGE (Commit 2) : le certificat/PDF est dû à TOUS. On n'exige AUCUN consentement pour ingérer — un internaute
  // qui ne coche rien obtient son profil+projet (base légale LIVRAISON) puis son jeton d'émission, exactement comme un
  // consentant. Le CLASSEMENT commercial reste conditionné au consentement : la VUE `internaute_commercial` (Commit 1)
  // exclut PAR CONSTRUCTION tout internaute sans consentement actif. Conditionner l'émission au consentement = violation RGPD.
  try {
    // 🔴 AUDIT DE SÉCURITÉ (06/12/2026, E12) — l'adresse du certificat est une adresse de la liste du point, comme à l'écran (`adresseDuFormulaire.ts`).
    const corps = { ...validation.corps, projet: await appliquerAdresseDuFormulaire(validation.corps.projet) };
    const { internauteId, projetId, creeInternaute } = await ingererProfil(corps);
    // Dossier réutilisé (e-mail déjà en base) : complétion des cases vides SEULEMENT si c'est le compte de la session.
    if (!creeInternaute) await completerCompteConnecte(request, internauteId, corps.identite, corps.projet);
    // Jeton-capacité de rectification publique : frappé UNIQUEMENT si un NOUVEAU dossier a été inséré dans cette
    // requête (creeInternaute). Email pré-existant (get-or-create réutilise) → PAS de jeton → l'internaute ne peut
    // corriger QUE le dossier qu'il vient de créer, jamais celui d'un tiers (fermeture collision email / IDOR).
    let jetonRectification: string | null = null;
    if (creeInternaute) {
      try {
        jetonRectification = await signerJetonRectification(internauteId);
      } catch (e) {
        // Secret manquant / signature impossible : on NE bloque pas l'ingestion (déjà persistée) ; la correction
        // publique sera simplement indisponible (écran en lecture seule). Le certificat reste dû.
        console.error('[internaute] jeton de rectification indisponible', e);
      }
    }
    // Jeton d'ÉMISSION : capacité ÉTROITE bornée à CE projet (sub = projetId), signée TOUJOURS (e-mail neuf OU connu)
    // → ferme le CAS 2 (e-mail connu, jeton de rectification null) sans rouvrir l'IDOR de rectification (scope distinct).
    let jetonEmission: string | null = null;
    try {
      jetonEmission = await signerJetonEmission(projetId);
    } catch (e) {
      // Secret manquant → émission indisponible pour ce parcours (le certificat reste re-émettable) ; ne bloque pas l'ingestion.
      console.error('[internaute] jeton d’émission indisponible', e);
    }
    // `projetId` = id du projet créé à l'Écran A, exposé pour que la complétion de l'Écran B marque CETTE analyse
    // (`certificat_envoye`). Jamais dans l'URL ; l'IDOR est fermé côté complétion (WHERE id ET internaute_id du jeton).
    // 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 2) — l'identifiant interne du dossier ne sort plus : l'écran ne lit que les deux jetons et
    //    `projetId` (`lireIssueIngestion`), et pour une adresse déjà connue c'était l'identifiant du dossier d'UN AUTRE qui partait.
    return NextResponse.json({ ok: true, cree: true, projetId, jetonRectification, jetonEmission });
  } catch (e) {
    if (e instanceof ErreurAucunConsentement) {
      return NextResponse.json({ ok: false, cree: false, erreur: e.message }, { status: 422 });
    }
    console.error('[internaute] ingestion échouée', e);
    return NextResponse.json({ ok: false, cree: false, erreur: 'ingestion indisponible' }, { status: 503 });
  }
}
