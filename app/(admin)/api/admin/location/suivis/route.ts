import 'server-only';
import { exigerLocation } from '../../../../../lib/location/garde';
import { exigerAdministrateur } from '../../../../../lib/admin/garde';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { PIECE_MAX_OCTETS } from '../../../../../lib/location/validationSortie';
import { envoyerPrevenir, justificatifPiece, ligneDeLaCle, lirePrevenir, refusPrevenir } from '../../../../../lib/location/prevenirJustificatifRepo';
import { deposerJustificatifSuiviDrive, dossierDriveSuivi } from '../../../../../lib/suivis/suiviAnnuelDriveRepo';
import {
  enregistrerJustificatifSuivi, justificatifStockeSuivi, noterAppelSuivi, noterMailSuivi, poserDateAnniversaireSuivi, poserDateEntreeSuivi,
} from '../../../../../lib/suivis/suiviAnnuelRepo';
import { poserInterrupteurSuivi } from '../../../../../lib/suivis/passagesSuivisRepo';
import { estSuiviAnnuel } from '../../../../../lib/suivis/lectureSuivis';
import type { CleSuiviAnnuel } from '../../../../../lib/suivis/modelesSuivis';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic : « Justificatif reçu » avec « Prévenir » met des mails en file — la garde du composeur, étendue (573)
import { cleGesteRecue } from '../../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../../lib/gestion/gesteIdempotentRepo';

/**
 * ══ 🔴🔴 LES ÉCRITURES DES SUIVIS ANNUELS DE JUSTIFICATIF (Arno, 01/12/2026, 21h28) — la route des Entretiens, pour le moteur commun ═══════════════════════
 * Les mêmes gestes que `/api/admin/location/entretiens`, le suivi désigné (`suivi`) : « Justificatif reçu » (JSON avec une pièce jointe, multipart avec un
 * fichier), le dossier Drive, « Noter un appel », la date manquante saisie sur la ligne, les interrupteurs de Paramètres. Droit Location (relu en base) ;
 * l'auteur est celui de la session ; tous les refus AVANT la première écriture ; « Prévenir (facultatif) » APRÈS la réussite seulement.
 */
export const runtime = 'nodejs';
const ENTETES = { 'Cache-Control': 'private, no-store' } as const;
const json = (x: unknown, status = 200): Response => Response.json(x, { status, headers: ENTETES });
const anneeParis = (): number => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric' }).format(new Date()));
const id = (brut: unknown): number | null => { const s = String(brut ?? ''); return /^[1-9]\d{0,15}$/.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : null; };
/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — LES GESTES DE « PARAMÈTRES LOCATION › SUIVIS » SONT RÉSERVÉS AUX ADMINISTRATEURS, CÔTÉ SERVEUR AUSSI.
 * La page Paramètres (et sa roue) n'existe que pour un administrateur, mais la route n'exigeait que le droit Location : un collaborateur pouvait,
 * en appelant la route directement, réécrire les MODÈLES des mails envoyés automatiquement aux locataires et aux propriétaires, les RÉGLAGES d'un
 * suivi (délais, relances, plafonds) et ses CATÉGORIES. Le rôle est relu en base (`exigerAdministrateur`). Les interrupteurs de l'écran du suivi
 * (`interrupteur`, `relances-interrupteur`), posés aussi depuis l'écran de travail, ne sont PAS concernés (à décider par Arno).
 */
const ACTIONS_PARAMETRES = new Set(['modele-enregistrer', 'modele-dupliquer', 'modele-supprimer', 'modele-origine', 'categories', 'reglages']);
const MOTIF_PARAMETRES = 'Paramètres Location : réservé aux administrateurs.';
const noter = (c: CleSuiviAnnuel) => (o: { lotId: number; locataireId?: number; proprietaireId?: number; cleIdempotence: string }) => noterMailSuivi({ suivi: c, ...o, modele: null });

export async function POST(request: Request): Promise<Response> {
  const g = await exigerLocation(request);
  if ('refus' in g) return g.refus;
  const auteur = await auteurDeLaRequete(request);
  /* ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC : « Justificatif reçu » avec « Prévenir (facultatif) » met des mails en file (clé de file aléatoire : un
     double clic en mettait deux) — « gardée par la même garde d'idempotence que le composeur ». La clé (`cleIdempotence`, corps JSON ou champ du
     formulaire) est posée AVANT l'écriture (`gestion_geste_idempotent`, 573) : une clé déjà reçue n'enregistre RIEN, n'envoie RIEN, et rend la réponse
     de la première fois (`deja: true`). Sans clé (un écran d'avant, les autres actions) : exactement le geste d'avant. */
  const gardeMail = (cle: string | null, suivi: string, faire: () => Promise<Response>): Promise<Response> => routeAvecGesteIdempotent({ cle, action: `suivis:${suivi}:facture-recue`, auteur }, faire);
  try {
    if ((request.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
      const f = await request.formData().catch(() => null);
      if (f === null) return json({ etat: 'refus', motif: 'Envoi illisible.' }, 400);
      const c = f.get('suivi');
      if (!estSuiviAnnuel(c)) return json({ etat: 'refus', motif: 'Suivi non désigné.' }, 400);
      const lot = id(f.get('lotId'));
      const x = f.get('fichier');
      if (lot === null) return json({ etat: 'refus', motif: 'Bien non désigné.' }, 400);
      if (!(x instanceof File)) return json({ etat: 'refus', motif: 'Le justificatif est obligatoire.' }, 400);
      if (x.size > PIECE_MAX_OCTETS) return json({ etat: 'refus', motif: `« ${x.name} » : au-delà de ${PIECE_MAX_OCTETS / (1024 * 1024)} Mo.` }, 409);
      const prev = lirePrevenir(f.get('prevenir'));
      if ('refus' in prev) return json({ etat: 'refus', motif: prev.refus }, 400);
      const ligneP = ligneDeLaCle(f.get('ligne'), lot);
      const refusP = await refusPrevenir(lot, ligneP, prev);
      if (refusP !== null) return json({ etat: 'refus', motif: refusP }, 409);
      const octets = Buffer.from(await x.arrayBuffer());
      const ids = JSON.parse(String(f.get('entretienIds') ?? '[]')) as unknown;
      const autresLots = ((): unknown => { try { return JSON.parse(String(f.get('autresLots') ?? '[]')); } catch { return 'illisible'; } })();
      return await gardeMail(cleGesteRecue(f.get('cleIdempotence')), c, async () => {
        // 🔴 (Arno, 04/12/2026, 552) taxe foncière : le montant de l'avis (facultatif), son année, la confirmation d'une année déjà saisie
        const r = await enregistrerJustificatifSuivi(c, lot, { dateRealisation: f.get('dateRealisation'), entretienIds: ids, autresLots,
          montantAvis: f.get('montantAvis') ?? undefined, anneeAvis: f.get('anneeAvis') ?? undefined, confirmerAnnee: f.get('confirmerAnnee') === '1' }, { nom: x.name, typeMime: x.type || null, octets }, auteur);
        const ech = Array.isArray(ids) && typeof ids[0] === 'number' ? ids[0] : null;
        const drive = r.etat === 'ok' && f.get('drive') === '1' && ech !== null
          ? await deposerJustificatifSuiviDrive(c, { lotId: lot, echeanceId: ech, annee: anneeParis(), auteur, fichier: { nom: x.name, typeMime: x.type || null, octets } }).catch(() => null) : undefined;
        const mails = r.etat === 'ok' && ligneP !== null ? await envoyerPrevenir(lot, ligneP, prev, await justificatifStockeSuivi(c, lot), auteur, { noter: noter(c), prefixe: c }) : undefined;
        return json({ ...r, ...(drive !== undefined ? { drive } : {}), ...(mails !== undefined ? { mails } : {}) }, r.etat === 'ok' ? 200 : 409);
      });
    }
    const corps = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (typeof corps?.action === 'string' && ACTIONS_PARAMETRES.has(corps.action) && 'refus' in (await exigerAdministrateur(request))) {
      return json({ etat: 'refus', motif: MOTIF_PARAMETRES }, 403);
    }
    // 🔴🔴 (Arno, 03/12/2026) Paramètres Location › Suivis : les réglages d'un suivi (les Entretiens compris) et l'interrupteur de ses relances ; chaque
    //    modification est journalisée (qui, quand, ancienne → nouvelle valeur). AUCUN interrupteur d'envoi du premier mail n'est touché ici.
    // 🔴🔴 (Arno, 03/12/2026) les modèles de mail d'un suivi : enregistrer (ajouter, modifier), dupliquer, supprimer (logiquement ; un modèle utilisé par un
    //    réglage exige un remplaçant), revenir au texte d'origine — chaque geste écrit une version (qui, quand, l'ancienne et la nouvelle)
    if (typeof corps?.action === 'string' && ['modele-enregistrer', 'modele-dupliquer', 'modele-supprimer', 'modele-origine'].includes(corps.action)) {
      const { estSuiviReglable } = await import('../../../../../lib/suivis/reglagesSuivis');
      const repo = await import('../../../../../lib/suivis/modelesMailRepo');
      if (!estSuiviReglable(corps.suivi)) return json({ etat: 'refus', motif: 'Suivi non désigné.' }, 400);
      const cle = typeof corps.cle === 'string' ? corps.cle : null;
      if (corps.action !== 'modele-enregistrer' && cle === null) return json({ etat: 'refus', motif: 'Modèle non désigné.' }, 400);
      const r = corps.action === 'modele-enregistrer' ? await repo.enregistrerModele(corps.suivi, { cle: cle ?? undefined, nom: corps.nom, reserve: corps.reserve, pour: corps.pour, objet: corps.objet, corps: corps.corps }, auteur)
        : corps.action === 'modele-dupliquer' ? await repo.dupliquerModele(corps.suivi, cle!, auteur)
          : corps.action === 'modele-supprimer' ? await repo.supprimerModele(corps.suivi, cle!, corps.remplacement, auteur)
            : await repo.revenirAuTexteOrigine(corps.suivi, cle!, auteur);
      return json(r, r.etat === 'ok' ? 200 : 409);
    }
    // 🔴🔴 (Arno, 03/12/2026) « Catégories et périodes » : VALIDER une configuration (le brouillon, une version d'avant, celle d'origine). Le serveur
    //    revalide TOUT (erreursConfig) et relit lui-même les vraies lignes ; il ne fait jamais confiance au navigateur
    if (corps?.action === 'categories') {
      const { SUIVIS_CATEGORIES } = await import('../../../../../lib/suivis/categoriesSuivi');
      const { validerCategories } = await import('../../../../../lib/suivis/categoriesSuiviRepo');
      const { positionsDesLignes } = await import('../../../../../lib/suivis/positionsSuiviRepo');
      if (!SUIVIS_CATEGORIES.includes(corps.suivi as never)) return json({ etat: 'refus', motif: 'Suivi non désigné.' }, 400);
      const motif = typeof corps.motif === 'string' && corps.motif.trim() !== '' ? corps.motif.trim().slice(0, 120) : 'modification dans l’éditeur';
      const { positions } = await positionsDesLignes(corps.suivi as never);
      const r = await validerCategories({ suivi: corps.suivi as never, config: corps.config, motif, auteur, positions });
      return json(r, r.etat === 'ok' ? 200 : 409);
    }
    if (corps?.action === 'reglages' || corps?.action === 'relances-interrupteur') {
      const { estSuiviReglable } = await import('../../../../../lib/suivis/reglagesSuivis');
      const { enregistrerReglagesSuivi, poserRelancesActives } = await import('../../../../../lib/suivis/reglagesSuivisRepo');
      if (!estSuiviReglable(corps.suivi)) return json({ etat: 'refus', motif: 'Suivi non désigné.' }, 400);
      if (corps.action === 'relances-interrupteur' && typeof corps.actif !== 'boolean') return json({ etat: 'refus', motif: 'État de l’interrupteur illisible.' }, 400);
      const r = corps.action === 'reglages' ? await enregistrerReglagesSuivi(corps.suivi, corps.reglages, auteur) : await poserRelancesActives(corps.suivi, corps.actif as boolean, auteur);
      return json(r, r.etat === 'ok' ? 200 : 409);
    }
    const c = corps?.suivi;
    if (!estSuiviAnnuel(c)) return json({ etat: 'refus', motif: 'Suivi non désigné.' }, 400);
    if (corps?.action === 'dossier-drive') {
      const lot = id(corps.lotId); const ech = id(corps.entretienId);
      if (lot === null || ech === null) return json({ etat: 'refus', motif: 'Ligne non désignée.' }, 400);
      const r = await dossierDriveSuivi(c, { lotId: lot, echeanceId: ech, annee: anneeParis(), auteur: auteur.libelle });
      return r.ok ? json({ etat: 'ok', data: r }) : json({ etat: 'refus', motif: r.motif }, 409);
    }
    if (corps?.action === 'appel') {
      const r = await noterAppelSuivi(c, corps, auteur);
      return json(r, r.etat === 'ok' ? 200 : 409);
    }
    if (corps?.action === 'interrupteur') {
      if (typeof corps.actif !== 'boolean' || !['rappel', 'alerte', 'alerte_date'].includes(String(corps.sorte))) return json({ etat: 'refus', motif: 'État de l’interrupteur illisible.' }, 400);
      // 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 5) — les interrupteurs d'ALERTES (« Alertes au service gestion », « date à renseigner »)
      //    ne se posent que dans Paramètres Location, réservé aux administrateurs : rôle exigé ici aussi. Le premier mail automatique
      //    (« rappel ») reste au droit Location : il se pose aussi depuis l'écran de travail du suivi (bouton de mode).
      if (corps.sorte !== 'rappel' && 'refus' in (await exigerAdministrateur(request))) return json({ etat: 'refus', motif: MOTIF_PARAMETRES }, 403);
      const r = await poserInterrupteurSuivi(c, corps.sorte as 'rappel' | 'alerte' | 'alerte_date', corps.actif, auteur);
      // 🔴🔴 (Arno, 04/12/2026) désactiver ① (« rappel ») désactive ② (jamais de relances automatiques sans le premier mail automatique)
      if (r.etat === 'ok' && corps.sorte === 'rappel' && !corps.actif) await (await import('../../../../../lib/suivis/modeAutomatisationRepo')).desactiverRelancesAvecPremier(c, auteur);
      return r.etat === 'ok' ? json({ etat: 'ok' }) : json({ etat: 'sans_schema', motif: 'Mise à jour de la base à appliquer (migration 537) : rien n’est enregistré.' }, 409);
    }
    // 🔴🔴 (Arno, 21h48, VALIDÉ) la date d'entrée manquante (Assurance locataire) : l'occupation et le bail, seulement s'ils sont vides
    if (corps?.action === 'date-entree') {
      if (c !== 'assurance_locataire') return json({ etat: 'refus', motif: 'La date d’entrée ne concerne que l’assurance locataire.' }, 400);
      const lot = id(corps.lotId); const occ = id(corps.entretienId);
      if (lot === null || occ === null) return json({ etat: 'refus', motif: 'Locataire non désigné.' }, 400);
      const r = await poserDateEntreeSuivi(lot, occ, corps.dateEntree, auteur);
      return r.ok ? json({ etat: 'ok', data: r }) : json({ etat: 'refus', motif: r.motif }, 409);
    }
    // 🔴🔴 (Arno, 22h52) PNO, taxe foncière : la date anniversaire et la périodicité manquantes, dans la donnée du formulaire du bien (seulement si vide)
    if (corps?.action === 'date-anniversaire') {
      if (c === 'assurance_locataire') return json({ etat: 'refus', motif: 'L’assurance locataire se date par la date d’entrée.' }, 400);
      const lot = id(corps.lotId);
      if (lot === null) return json({ etat: 'refus', motif: 'Bien non désigné.' }, 400);
      const r = await poserDateAnniversaireSuivi(c, lot, { date: corps.dateAnniversaire, periodicite: corps.periodicite }, auteur);
      return r.ok ? json({ etat: 'ok', data: r }) : json({ etat: 'refus', motif: r.motif }, 409);
    }
    if (corps?.action !== 'facture-recue') return json({ etat: 'refus', motif: 'Action inconnue.' }, 400);
    const lot = id(corps.lotId);
    if (lot === null) return json({ etat: 'refus', motif: 'Bien non désigné.' }, 400);
    const prev = lirePrevenir(corps.prevenir);
    if ('refus' in prev) return json({ etat: 'refus', motif: prev.refus }, 400);
    const ligneP = ligneDeLaCle(corps.ligne, lot);
    const refusP = await refusPrevenir(lot, ligneP, prev);
    if (refusP !== null) return json({ etat: 'refus', motif: refusP }, 409);
    return await gardeMail(cleGesteRecue(corps.cleIdempotence), c, async () => {
      // 🔴 (Arno, 04/12/2026, 552) taxe foncière : le montant de l'avis (facultatif), son année, la confirmation d'une année déjà saisie
      const r = await enregistrerJustificatifSuivi(c, lot, { dateRealisation: corps.dateRealisation, entretienIds: corps.entretienIds, pieceId: corps.pieceId, autresLots: corps.autresLots,
        montantAvis: corps.montantAvis, anneeAvis: corps.anneeAvis, confirmerAnnee: corps.confirmerAnnee === true }, null, auteur);
      const piece = id(corps.pieceId);
      const ech = Array.isArray(corps.entretienIds) && typeof corps.entretienIds[0] === 'number' ? corps.entretienIds[0] as number : null;
      const drive = r.etat === 'ok' && corps.drive === true && piece !== null && ech !== null
        ? await deposerJustificatifSuiviDrive(c, { lotId: lot, echeanceId: ech, annee: anneeParis(), auteur, pieceId: piece }).catch(() => null) : undefined;
      const mails = r.etat === 'ok' && ligneP !== null ? await envoyerPrevenir(lot, ligneP, prev, piece !== null ? await justificatifPiece(piece) : null, auteur, { noter: noter(c), prefixe: c }) : undefined;
      return json({ ...r, ...(drive !== undefined ? { drive } : {}), ...(mails !== undefined ? { mails } : {}) }, r.etat === 'ok' ? 200 : 409);
    });
  } catch (e) {
    console.error('[location/suivis] écriture impossible', e);
    return json({ etat: 'erreur', message: 'Enregistrement impossible : la base n’a pas répondu. Rien n’est enregistré.' }, 503);
  }
}
