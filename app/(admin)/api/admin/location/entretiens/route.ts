import 'server-only';
import { exigerLocation } from '../../../../../lib/location/garde';
import { exigerAdministrateur } from '../../../../../lib/admin/garde';
import { auteurDeLaRequete } from '../../../../../lib/gestion/auteur';
import { enregistrerFactureRecue } from '../../../../../lib/location/suiviEntretienRepo';
import { poserInterrupteur } from '../../../../../lib/location/rappelEntretienRepo';
import { poserInterrupteurAlertes } from '../../../../../lib/location/alerteEntretienRepo';
import { noterAppelEntretien } from '../../../../../lib/location/mailEntretienRepo';
import { deposerJustificatifDrive, dossierEntretien } from '../../../../../lib/location/driveEntretienRepo';
import { PIECE_MAX_OCTETS } from '../../../../../lib/location/validationSortie';
import { poserDateAnniversaireManquante } from '../../../../../lib/location/entretienAnnexeRepo';
import { poserInterrupteurDate } from '../../../../../lib/location/alerteDateEntretienRepo';
import { envoyerPrevenir, justificatifPiece, justificatifStocke, ligneDeLaCle, lirePrevenir, refusPrevenir } from '../../../../../lib/location/prevenirJustificatifRepo';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic : « Justificatif reçu » avec « Prévenir » met des mails en file — la garde du composeur, étendue (573)
import { cleGesteRecue } from '../../../../../lib/gestion/gesteIdempotent';
import { routeAvecGesteIdempotent } from '../../../../../lib/gestion/gesteIdempotentRepo';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS (Arno, 01/12/2026, 11h34) ═══════════════════════════════════════════════════════════════════════════════════════════
 *   · LES LECTURES passent par la route de chaque tuile, comme le 20 % : `/api/admin/location?suiviEntretiens=1` (et `?piecesEntretien=<bien>`), et côté
 *     Gestion `/api/admin/gestion/preavis?suiviEntretiens=1` (lecture seule, droit Gestion) ;
 *   · POST JSON { action: 'facture-recue', lotId, entretienIds, dateRealisation, pieceId } → « Facture reçue » avec une pièce jointe d'un mail ;
 *   · POST multipart (lotId, entretienIds, dateRealisation, fichier) → « Facture reçue » avec un fichier téléversé (stockage de l'application) ;
 *   · 🔴 (01/12/2026, option 1) POST JSON { action: 'dossier-drive', lotId, locataireId, entretienId } → le dossier Drive de l'entretien dans le bail ;
 *     « Justificatif reçu » avec `drive` (et `locataireId`) dépose aussi le document dans ce dossier, APRÈS l'enregistrement ;
 *   · 🔴 (lot E3) POST JSON { action: 'interrupteur', actif } → « Envoi automatique des rappels d'entretien » (une ligne de plus, jamais effacée).
 * Les écritures, comme celles du 20 % : droit Location (relu en base) ; l'auteur est celui de la session.
 */
export const runtime = 'nodejs';
const ENTETES = { 'Cache-Control': 'private, no-store' } as const;
const json = (x: unknown, status = 200): Response => Response.json(x, { status, headers: ENTETES });
/** L'année en cours (Paris) : celle du dossier Drive d'un entretien. */
const anneeParis = (): number => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric' }).format(new Date()));
const id = (brut: unknown): number | null => { const s = String(brut ?? ''); return /^[1-9]\d{0,15}$/.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : null; };

export async function POST(request: Request): Promise<Response> {
  const g = await exigerLocation(request);
  if ('refus' in g) return g.refus;
  const auteur = await auteurDeLaRequete(request);
  /* ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC : « Justificatif reçu » avec « Prévenir (facultatif) » met un ou plusieurs mails en file (clé de file
     aléatoire : un double clic en mettait deux) — « gardée par la même garde d'idempotence que le composeur ». La clé (`cleIdempotence`, corps JSON ou
     champ du formulaire) est posée AVANT l'écriture (`gestion_geste_idempotent`, 573) : une clé déjà reçue n'enregistre RIEN, n'envoie RIEN, et rend la
     réponse de la première fois (`deja: true`). Sans clé (un écran d'avant, les autres actions) : exactement le geste d'avant. */
  const gardeMail = (cle: string | null, faire: () => Promise<Response>): Promise<Response> => routeAvecGesteIdempotent({ cle, action: 'entretiens:facture-recue', auteur }, faire);
  try {
    if ((request.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
      const f = await request.formData().catch(() => null);
      if (f === null) return json({ etat: 'refus', motif: 'Envoi illisible.' }, 400);
      const lot = id(f.get('lotId'));
      const x = f.get('fichier');
      if (lot === null) return json({ etat: 'refus', motif: 'Bien non désigné.' }, 400);
      if (!(x instanceof File)) return json({ etat: 'refus', motif: 'La facture est obligatoire.' }, 400);
      // la taille, AVANT de charger les octets en mémoire
      if (x.size > PIECE_MAX_OCTETS) return json({ etat: 'refus', motif: `« ${x.name} » : au-delà de ${PIECE_MAX_OCTETS / (1024 * 1024)} Mo.` }, 409);
      // 🔴 (Arno, 01/12/2026, 20h23) « Prévenir (facultatif) » : lu et contrôlé AVANT toute écriture
      const prev = lirePrevenir(f.get('prevenir'));
      if ('refus' in prev) return json({ etat: 'refus', motif: prev.refus }, 400);
      const ligneP = ligneDeLaCle(f.get('ligne'), lot);
      const refusP = await refusPrevenir(lot, ligneP, prev);
      if (refusP !== null) return json({ etat: 'refus', motif: refusP }, 409);
      const octets = Buffer.from(await x.arrayBuffer());
      const entretienIds = JSON.parse(String(f.get('entretienIds') ?? '[]')) as unknown;
      return await gardeMail(cleGesteRecue(f.get('cleIdempotence')), async () => {
        const r = await enregistrerFactureRecue(lot, { dateRealisation: f.get('dateRealisation'), entretienIds }, { nom: x.name, typeMime: x.type || null, octets }, auteur);
        // 🔴 (Arno, 01/12/2026) « Justificatif reçu » propose d'y déposer le document : APRÈS l'enregistrement, jamais à sa place
        const loc = id(f.get('locataireId'));
        const drive = r.etat === 'ok' && f.get('drive') === '1' && loc !== null && Array.isArray(entretienIds)
          ? await deposerJustificatifDrive({ lotId: lot, locataireId: loc, entretienIds: entretienIds.filter((v): v is number => typeof v === 'number'), annee: anneeParis(), auteur,
            fichier: { nom: x.name, typeMime: x.type || null, octets } }).catch(() => null) : undefined;
        // les mails, SEULEMENT après la réussite : le justificatif joint = le fichier stocké de la réalisation
        const mails = r.etat === 'ok' && ligneP !== null ? await envoyerPrevenir(lot, ligneP, prev, await justificatifStocke(lot), auteur) : undefined;
        return json({ ...r, ...(drive !== undefined ? { drive } : {}), ...(mails !== undefined ? { mails } : {}) }, r.etat === 'ok' ? 200 : 409);
      });
    }
    const corps = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (corps?.action === 'dossier-drive') {
      // 🔴 (Arno, 01/12/2026, option 1) le bouton « Drive » de la ligne : le dossier « 6 Entretien › {entretien} › {année} » du bail, créé une fois s'il manque
      const lot = id(corps.lotId); const loc = id(corps.locataireId); const ent = id(corps.entretienId);
      if (lot === null || loc === null || ent === null) return json({ etat: 'refus', motif: 'Ligne non désignée.' }, 400);
      const r = await dossierEntretien({ lotId: lot, locataireId: loc, entretienId: ent, annee: anneeParis(), auteur: auteur.libelle });
      return r.ok ? json({ etat: 'ok', data: r }) : json({ etat: 'refus', motif: r.motif }, 409);
    }
    if (corps?.action === 'appel') {
      // 🔴 (lot F2) « Noter un appel » : journalisé avec l'auteur de la session
      const r = await noterAppelEntretien(corps, auteur);
      return json(r, r.etat === 'ok' ? 200 : r.etat === 'sans_schema' ? 409 : 409);
    }
    // 🔴 (Arno, 01/12/2026, 18h04) « Alertes internes : date d'entretien à renseigner » (activé par défaut ; chaque bascule journalisée)
    // 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; décision 5) — les deux interrupteurs d'ALERTES ne se posent que dans Paramètres Location, réservé aux
    //    administrateurs : rôle exigé ici aussi (relu en base). L'interrupteur du premier mail (`interrupteur`) reste au droit Location : il se pose
    //    aussi depuis l'écran de travail du suivi (bouton de mode).
    if ((corps?.action === 'interrupteur-date-a-renseigner' || corps?.action === 'interrupteur-alertes') && 'refus' in (await exigerAdministrateur(request))) {
      return json({ etat: 'refus', motif: 'Paramètres Location : réservé aux administrateurs.' }, 403);
    }
    if (corps?.action === 'interrupteur-date-a-renseigner') {
      if (typeof corps.actif !== 'boolean') return json({ etat: 'refus', motif: 'État de l’interrupteur illisible.' }, 400);
      const r = await poserInterrupteurDate(corps.actif, auteur);
      return r.etat === 'ok' ? json({ etat: 'ok' }) : json({ etat: 'sans_schema', motif: 'Mise à jour de la base à appliquer (migration 535) : rien n’est enregistré.' }, 409);
    }
    if (corps?.action === 'interrupteur-alertes') {
      // 🔴 (lot F1) « Alertes au service gestion » : indépendant de l'interrupteur des rappels aux locataires
      if (typeof corps.actif !== 'boolean') return json({ etat: 'refus', motif: 'État de l’interrupteur illisible.' }, 400);
      const r = await poserInterrupteurAlertes(corps.actif, auteur);
      return r.etat === 'ok' ? json({ etat: 'ok' }) : json({ etat: 'sans_schema', motif: 'Mise à jour de la base à appliquer (migration 530) : rien n’est enregistré.' }, 409);
    }
    if (corps?.action === 'interrupteur') {
      if (typeof corps.actif !== 'boolean') return json({ etat: 'refus', motif: 'État de l’interrupteur illisible.' }, 400);
      const r = await poserInterrupteur(corps.actif, auteur);
      // 🔴🔴 (Arno, 04/12/2026) désactiver ① désactive ② (jamais de relances automatiques sans le premier mail automatique)
      if (r.etat === 'ok' && !corps.actif) await (await import('../../../../../lib/suivis/modeAutomatisationRepo')).desactiverRelancesAvecPremier('entretiens', auteur);
      return r.etat === 'ok' ? json({ etat: 'ok' }) : json({ etat: 'sans_schema', motif: 'Mise à jour de la base à appliquer (migration 529) : rien n’est enregistré.' }, 409);
    }
    // 🔴🔴 (Arno, 01/12/2026, 17h29) la date anniversaire manquante, saisie depuis l'écran : la donnée du formulaire du bien (source unique)
    if (corps?.action === 'date-anniversaire') {
      const lot = id(corps.lotId); const ent = id(corps.entretienId);
      if (lot === null || ent === null) return json({ etat: 'refus', motif: 'Entretien non désigné.' }, 400);
      const r = await poserDateAnniversaireManquante(lot, ent, { dateAnniversaire: corps.dateAnniversaire, periodicite: corps.periodicite,
        sorteDate: corps.sorteDate, dateDernierEntretien: corps.dateDernierEntretien }, auteur);
      return r.ok ? json({ etat: 'ok', data: r }) : json({ etat: 'refus', motif: r.motif }, 409);
    }
    if (corps?.action !== 'facture-recue') return json({ etat: 'refus', motif: 'Action inconnue.' }, 400);
    const lot = id(corps.lotId);
    if (lot === null) return json({ etat: 'refus', motif: 'Bien non désigné.' }, 400);
    // 🔴 (Arno, 01/12/2026, 20h23) « Prévenir (facultatif) » : lu et contrôlé AVANT toute écriture
    const prev = lirePrevenir(corps.prevenir);
    if ('refus' in prev) return json({ etat: 'refus', motif: prev.refus }, 400);
    const ligneP = ligneDeLaCle(corps.ligne, lot);
    const refusP = await refusPrevenir(lot, ligneP, prev);
    if (refusP !== null) return json({ etat: 'refus', motif: refusP }, 409);
    return await gardeMail(cleGesteRecue(corps.cleIdempotence), async () => {
      const r = await enregistrerFactureRecue(lot, { dateRealisation: corps.dateRealisation, entretienIds: corps.entretienIds, pieceId: corps.pieceId }, null, auteur);
      const loc = id(corps.locataireId); const piece = id(corps.pieceId);
      const drive = r.etat === 'ok' && corps.drive === true && loc !== null && piece !== null && Array.isArray(corps.entretienIds)
        ? await deposerJustificatifDrive({ lotId: lot, locataireId: loc, entretienIds: (corps.entretienIds as unknown[]).filter((v): v is number => typeof v === 'number'), annee: anneeParis(), auteur, pieceId: piece }).catch(() => null)
        : undefined;
      const mails = r.etat === 'ok' && ligneP !== null ? await envoyerPrevenir(lot, ligneP, prev, piece !== null ? await justificatifPiece(piece) : null, auteur) : undefined;
      return json({ ...r, ...(drive !== undefined ? { drive } : {}), ...(mails !== undefined ? { mails } : {}) }, r.etat === 'ok' ? 200 : 409);
    });
  } catch (e) {
    console.error('[location/entretiens] écriture impossible', e);
    return json({ etat: 'erreur', message: 'Enregistrement impossible : la base n’a pas répondu. Rien n’est enregistré.' }, 503);
  }
}
