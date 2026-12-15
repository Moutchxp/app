/**
 * ══ 🔴🔴 LE RÉCAPITULATIF D'UNE RÉPONSE DU PROPRIÉTAIRE, À LA BOÎTE GÉNÉRALE (Arno, 14/12/2026, (C)). PUR. ═══════════════════════════════════════════
 *
 * ARNO : « lorsque le propriétaire répond et m'envoie des pièces jointes, les pièces jointes qui peuvent s'auto-classer se classent, par contre il faut
 * tout de même que je reçoive le mail avec ses pièces jointes en boîte mail générale et classé dans l'historique du bien concerné. »
 *
 * À chaque réponse au formulaire : UN mail à la boîte générale de gestion (un seul destinataire), « Complément propriétaire reçu — NOM Prénom — adresse
 * du bien » : le propriétaire, le bien, les informations transmises, le commentaire, et TOUTES les pièces en pièces jointes du mail, dans la limite
 * d'envoi (`RECAP_PIECES_MAX_OCTETS`) ; au-delà, un lien sécurisé vers chaque pièce (la route du complément, réservée à l'administration). Ce module
 * compose ; l'envoi, la capture dans la boîte Gestion et le classement sur le bien sont dans `recapitulatifRepo.ts`.
 */
import { echapper } from './style';

/**
 * 🔴 LA LIMITE DES PIÈCES JOINTES DU RÉCAPITULATIF : 17 Mo de fichiers. Une pièce jointe est encodée en base64 (+ 33 %) : 17 Mo de fichiers font ≈ 23 Mo
 * de message, sous les 25 Mo que Gmail accepte, en-têtes et corps compris. Au-delà (le propriétaire peut envoyer 10 fichiers de 20 Mo), les pièces qui
 * ne tiennent plus passent en LIEN SÉCURISÉ — l'ordre de l'envoi est gardé, aucune n'est perdue.
 */
export const RECAP_PIECES_MAX_OCTETS = 17 * 1024 * 1024;

export interface PieceRecap { id: number; nom: string; type: string; taille: number }
/** 🔴🔴 (Arno, 15/12/2026) `ecart` : « Date d'AGO modifiée par le propriétaire : enregistrée …, saisie … » — dite en ROUGE sous l'information */
export interface InformationRecap { libelle: string; valeur: string; ecart?: string }
export interface DonneesRecap {
  nom: string | null; prenom: string | null; email: string | null;
  adresse: string | null; reference: string | null;
  informations: InformationRecap[];
  commentaire: string | null;
  pieces: PieceRecap[];
  /** les pièces jointes au mail ; les autres sont en lien */
  jointes: readonly number[];
  /** 🔴🔴 (Arno, 15/12/2026, après-midi) les pièces que le propriétaire a choisi d'envoyer SANS (« Envoyer sans ces pièces ») : leurs noms */
  sans?: readonly string[];
  /** 🔴🔴 (Arno, 15/12/2026, après-midi) le récapitulatif en plusieurs mails : celui-ci (1, 2…) et leur nombre */
  partie?: { index: number; total: number };
  /** les pièces jointes à un AUTRE mail du même récapitulatif : le numéro de ce mail */
  ailleurs?: Readonly<Record<number, number>>;
  lienSuivi: string;
  lienPiece: (id: number) => string;
}

/** « NOM Prénom » (le nom en capitales) ; à défaut, « le propriétaire ». PUR. */
export function nomPrenom(nom: string | null, prenom: string | null): string {
  const t = [(nom ?? '').trim().toLocaleUpperCase('fr-FR'), (prenom ?? '').trim()].filter((x) => x !== '').join(' ');
  return t === '' ? 'le propriétaire' : t;
}

/** L'objet : « Complément propriétaire reçu — NOM Prénom — adresse du bien » ; en plusieurs mails : « … (1/2) ». PUR. */
export function objetRecap(d: Pick<DonneesRecap, 'nom' | 'prenom' | 'adresse' | 'partie'>): string {
  const n = d.partie !== undefined && d.partie.total > 1 ? ` (${d.partie.index}/${d.partie.total})` : '';
  return `Complément propriétaire reçu — ${nomPrenom(d.nom, d.prenom)} — ${(d.adresse ?? '').trim() || 'adresse du bien inconnue'}${n}`;
}

/**
 * 🔴🔴 (Arno, 15/12/2026, après-midi) « le récapitulatif envoyé à gestion@ porte les fichiers reçus en VRAIES pièces jointes (pas seulement un lien) […] Si le
 * total dépasse 20 Mo : plusieurs mails numérotés « (1/2) », « (2/2) » » — les pièces, dans l'ordre, réparties en mails de `max` au plus (17 Mo de fichiers :
 * ≈ 23 Mo une fois encodés, sous les 25 Mo que Gmail accepte — 20 Mo de fichiers les dépasseraient) ; une pièce plus lourde que `max` part seule dans le sien.
 * Toujours au moins un mail (sans pièce : un seul). PUR.
 */
export function repartirEnEnvois<T extends { taille: number }>(pieces: readonly T[], max = RECAP_PIECES_MAX_OCTETS): T[][] {
  const groupes: T[][] = [];
  let courant: T[] = []; let total = 0;
  for (const p of pieces) {
    if (courant.length > 0 && total + p.taille > max) { groupes.push(courant); courant = []; total = 0; }
    courant.push(p); total += p.taille;
  }
  if (courant.length > 0 || groupes.length === 0) groupes.push(courant);
  return groupes;
}

/** Quelles pièces joindre : dans l'ordre de l'envoi, tant que le total tient dans la limite ; une pièce qui ne tient plus passe en lien. PUR. */
export function repartirPieces(pieces: readonly PieceRecap[], max = RECAP_PIECES_MAX_OCTETS): { jointes: PieceRecap[]; liens: PieceRecap[] } {
  const jointes: PieceRecap[] = []; const liens: PieceRecap[] = [];
  let total = 0;
  for (const p of pieces) {
    if (total + p.taille <= max) { jointes.push(p); total += p.taille; } else liens.push(p);
  }
  return { jointes, liens };
}

/** « 412 Ko », « 3,2 Mo ». PUR. */
export const taillePiece = (o: number): string => (o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} Ko`
  : `${(o / (1024 * 1024)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`);

/** Le rouge de la charte (lisible sur fond blanc dans toutes les messageries). */
export const ROUGE_ECART = '#a30402';

const NOTE_DRIVE = 'Les pièces se rangent dans le Drive du bien à la validation des informations, comme d’habitude : aucune n’est rangée deux fois.';

/** Le texte du récapitulatif. PUR. */
/** La place d'une pièce dans CE mail : jointe ici, jointe au mail (k/n), ou trop lourde (le lien). PUR. */
function placePiece(d: DonneesRecap, id: number): { sorte: 'ici' } | { sorte: 'ailleurs'; mail: string } | { sorte: 'lien' } {
  if (d.jointes.includes(id)) return { sorte: 'ici' };
  const k = d.ailleurs?.[id];
  return k !== undefined && d.partie !== undefined ? { sorte: 'ailleurs', mail: `${k}/${d.partie.total}` } : { sorte: 'lien' };
}
/** « Ce récapitulatif part en 2 mails […] : celui-ci est le mail 1/2. » (seulement en plusieurs mails). PUR. */
const phrasePartie = (d: DonneesRecap): string | null => (d.partie !== undefined && d.partie.total > 1
  ? `Ce récapitulatif part en ${d.partie.total} mails, pour que toutes les pièces soient jointes : celui-ci est le mail ${d.partie.index}/${d.partie.total}.` : null);

export function texteRecap(d: DonneesRecap): string {
  const l: string[] = [
    `Le propriétaire a répondu à la demande de complément.`, ...(phrasePartie(d) !== null ? [phrasePartie(d)!] : []), '',
    `Propriétaire : ${nomPrenom(d.nom, d.prenom)}${d.email ? ` (${d.email})` : ''}`,
    `Bien : ${d.adresse ?? 'adresse inconnue'}${d.reference ? ` — réf. ${d.reference}` : ''}`, '',
    'Informations transmises :',
    ...(d.informations.length === 0 ? ['  (aucune)'] : d.informations.flatMap((i) => [`  • ${i.libelle} : ${i.valeur}`, ...(i.ecart ? [`    ⚠ ${i.ecart}`] : [])])), '',
    `Commentaire du propriétaire : ${d.commentaire ?? '(aucun)'}`, '',
    `Pièces jointes : ${d.pieces.length === 0 ? '(aucune)' : ''}`,
    ...d.pieces.map((p) => { const x = placePiece(d, p.id); return x.sorte === 'ici' ? `  • ${p.nom} (${taillePiece(p.taille)}) — jointe à ce mail`
      : x.sorte === 'ailleurs' ? `  • ${p.nom} (${taillePiece(p.taille)}) — jointe au mail ${x.mail}`
      : `  • ${p.nom} (${taillePiece(p.taille)}) — trop lourde pour ce mail : ${d.lienPiece(p.id)}`; }),
  ];
  if ((d.sans ?? []).length > 0) l.push('', `⚠ Envoyé sans : ${(d.sans ?? []).join(', ')}`);
  if (d.pieces.length > 0) l.push('', NOTE_DRIVE);
  l.push('', `Voir la demande dans le suivi : ${d.lienSuivi}`);
  return l.join('\n');
}

/** Le HTML du récapitulatif (sobre, lisible dans toutes les messageries). PUR. */
export function htmlRecap(d: DonneesRecap): string {
  const p = (s: string): string => `<p style="margin:0 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#16202c">${s}</p>`;
  const liste = (items: string[]): string => `<ul style="margin:0 0 14px;padding-left:20px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#16202c">${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  // 🔴🔴 (Arno, 15/12/2026) une date d'AGO modifiée par le propriétaire : la ligne de l'écart, visible, en ROUGE, sous son information
  const infos = d.informations.length === 0 ? p('(aucune)') : liste(d.informations.map((i) => `<strong>${echapper(i.libelle)}</strong> : ${echapper(i.valeur)}`
    + (i.ecart ? `<br><span style="color:${ROUGE_ECART};font-weight:700" data-ecart-ago>⚠ ${echapper(i.ecart)}</span>` : '')));
  const pieces = d.pieces.length === 0 ? p('(aucune)') : liste(d.pieces.map((x) => { const o = placePiece(d, x.id); return o.sorte === 'ici'
    ? `${echapper(x.nom)} (${echapper(taillePiece(x.taille))}) — jointe à ce mail`
    : o.sorte === 'ailleurs' ? `${echapper(x.nom)} (${echapper(taillePiece(x.taille))}) — jointe au mail ${echapper(o.mail)}`
    : `${echapper(x.nom)} (${echapper(taillePiece(x.taille))}) — trop lourde pour ce mail : <a href="${echapper(d.lienPiece(x.id))}">lien sécurisé</a>`; }));
  return [
    p('Le propriétaire a répondu à la demande de complément.'),
    ...(phrasePartie(d) !== null ? [p(`<strong>${echapper(phrasePartie(d)!)}</strong>`)] : []),
    p(`<strong>Propriétaire</strong> : ${echapper(nomPrenom(d.nom, d.prenom))}${d.email ? ` (${echapper(d.email)})` : ''}`),
    p(`<strong>Bien</strong> : ${echapper(d.adresse ?? 'adresse inconnue')}${d.reference ? ` — réf. ${echapper(d.reference)}` : ''}`),
    p('<strong>Informations transmises</strong>'), infos,
    p(`<strong>Commentaire du propriétaire</strong> : ${d.commentaire ? echapper(d.commentaire).replace(/\n/g, '<br>') : '(aucun)'}`),
    p('<strong>Pièces jointes</strong>'), pieces,
    ...((d.sans ?? []).length > 0 ? [p(`<span style="color:${ROUGE_ECART};font-weight:700" data-envoye-sans>⚠ Envoyé sans : ${echapper((d.sans ?? []).join(', '))}</span>`)] : []),
    ...(d.pieces.length > 0 ? [p(echapper(NOTE_DRIVE))] : []),
    p(`<a href="${echapper(d.lienSuivi)}">Voir la demande dans le suivi</a>`),
  ].join('');
}
