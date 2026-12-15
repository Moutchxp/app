/**
 * ══ 🔴🔴 LE DÉCOMPTE DE CHARGES ANNUEL, ENVOYÉ AUX DESTINATAIRES RÉGLÉS (Arno, 15/12/2026) — MODULE PUR ═══════════════════════════════════════════════════════
 *
 * ARNO (15/12, après-midi) : « Concernant la réception d'un document pour la catégorie "demande de décompte de charges annuelle", il faut envoyer immédiatement
 * ce document […] car notre comptable attend ce document pour clôturer le remboursement ou non des 20 % en attente de restitution à l'ancien locataire. »
 * ARNO (15/12, 14h10) : « le bloc […] doit être destiné spécifiquement à la gestion de l'envoi automatique ou non (mettre une option automatique ou non pour
 * l'envoi automatique aux destinataires notifiés, saisis en dessous). Ne pas écrire [le nom du destinataire] en dur. Pour chaque destinataire mettre 2 champs
 * de saisie l'un à côté de l'autre, le premier pour le nom du destinataire et le second pour l'adresse mail. On peut mettre autant de contacts que l'on veut. »
 *
 * Ce module contrôle le RÉGLAGE (automatique ou manuel, les destinataires) et compose le mail d'UN destinataire (objet, texte, HTML ; la salutation à son
 * nom) ; l'envoi, son suivi par fichier et par destinataire (568), son classement sur le bien, « Envoyer le décompte aux destinataires » et « Renvoyer à … »
 * sont dans `envoiDecompteRepo.ts`. AUCUN destinataire n'est écrit ici : ils viennent du réglage (Location › Paramètres « Complément propriétaire »).
 */
import { echapper } from './style';
import { nomPrenom } from './recapitulatif';
import { dateAgoFr } from './agoConnues';

export const PHRASE_AUCUN_LOCATAIRE = 'Aucun locataire en attente de restitution des 20 % n’est enregistré pour ce bien.';
export const TITRE_ENVOI_DECOMPTE = 'Envoi automatique du décompte de charges annuel';
export const BOUTON_ENVOYER_DECOMPTE = 'Envoyer le décompte aux destinataires';
export const MOT_AUCUN_DESTINATAIRE = 'Aucun destinataire n’est réglé pour l’envoi du décompte de charges : rien ne part (Location › Paramètres › Complément propriétaire).';

/** Un destinataire du décompte : son nom (la salutation, le suivi « Envoyé à … ») et son adresse. */
export interface Destinataire { nom: string; email: string }
/** Le réglage : `automatique` — à la réception du décompte ; sinon par le bouton « Envoyer le décompte aux destinataires ». */
export interface ReglageEnvoiDecompte { automatique: boolean; destinataires: readonly Destinataire[] }

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const net = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/**
 * Le réglage saisi : « Automatique » ou « Manuel » ; chaque destinataire, un nom ET une adresse e-mail valable (une ligne entièrement vide est ignorée) ;
 * deux fois la même adresse : refusé ; autant de destinataires qu'on veut (aucun : rien ne partira). PUR.
 */
export function verifierReglageEnvoiDecompte(brut: unknown): { ok: true; reglage: ReglageEnvoiDecompte } | { ok: false; motif: string } {
  const o = brut !== null && typeof brut === 'object' && !Array.isArray(brut) ? brut as Record<string, unknown> : null;
  if (o === null || typeof o.automatique !== 'boolean') return { ok: false, motif: 'Choisissez « Automatique » ou « Manuel ».' };
  if (!Array.isArray(o.destinataires)) return { ok: false, motif: 'La liste des destinataires est illisible.' };
  const destinataires: Destinataire[] = [];
  for (const [i, x] of o.destinataires.entries()) {
    const l = x !== null && typeof x === 'object' ? x as Record<string, unknown> : {};
    const nom = net(l.nom);
    const email = net(l.email).toLowerCase();
    if (nom === '' && email === '') continue;
    if (nom === '') return { ok: false, motif: `Le nom du destinataire n° ${i + 1} manque.` };
    if (nom.length > 200) return { ok: false, motif: `Le nom du destinataire n° ${i + 1} est trop long (200 caractères au plus).` };
    if (email === '') return { ok: false, motif: `L’adresse e-mail de ${nom} manque.` };
    if (email.length > 254 || !EMAIL.test(email)) return { ok: false, motif: `L’adresse e-mail de ${nom} n’est pas une adresse valable.` };
    if (destinataires.some((d) => d.email === email)) return { ok: false, motif: `Deux destinataires ont la même adresse e-mail : ${email}.` };
    destinataires.push({ nom, email });
  }
  return { ok: true, reglage: { automatique: o.automatique, destinataires } };
}

/** Deux réglages identiques (mode, puis destinataires dans le même ordre) ? PUR. */
export const memeReglage = (a: ReglageEnvoiDecompte, b: ReglageEnvoiDecompte): boolean => a.automatique === b.automatique
  && a.destinataires.length === b.destinataires.length && a.destinataires.every((d, i) => d.nom === b.destinataires[i]!.nom && d.email === b.destinataires[i]!.email);

/** Les destinataires lus en base (une liste jsonb) : seulement les lignes complètes et valables. PUR. */
export function destinatairesLus(v: unknown): Destinataire[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const l = x !== null && typeof x === 'object' ? x as Record<string, unknown> : {};
    const nom = net(l.nom); const email = net(l.email).toLowerCase();
    return nom !== '' && EMAIL.test(email) ? [{ nom, email }] : [];
  });
}

/** Un locataire en attente de restitution des 20 % (case « 20 % retenus » cochée à la sortie, restitution non réglée). */
export interface LocataireEnAttente { noms: readonly string[]; dateSortie: string }
export interface DonneesEnvoiDecompte {
  /** à qui ce mail : la salutation à son nom */ destinataire: { nom: string };
  /** l'adresse du bien */ adresse: string | null;
  /** le détail du bien connu en base (type, étage, lot, porte, annexes, locataire en place) — rien d'inventé */ detail?: string | null;
  proprietaire: { nom: string | null; prenom: string | null };
  /** la date de l'AGO qui a validé ce décompte (AAAA-MM-JJ), si connue */ dateAgo: string | null;
  locataires: readonly LocataireEnAttente[];
  /** les fichiers joints à ce mail */ fichiers: readonly string[];
  /** plusieurs mails (des fichiers trop lourds pour un seul) : celui-ci et leur nombre */ partie?: { index: number; total: number };
}

const adresseDe = (d: Pick<DonneesEnvoiDecompte, 'adresse'>): string => (d.adresse ?? '').trim() || 'adresse du bien inconnue';
const suffixePartie = (d: Pick<DonneesEnvoiDecompte, 'partie'>): string => (d.partie !== undefined && d.partie.total > 1 ? ` (${d.partie.index}/${d.partie.total})` : '');
const salutation = (d: Pick<DonneesEnvoiDecompte, 'destinataire'>): string => (net(d.destinataire.nom) === '' ? 'Bonjour,' : `Bonjour ${net(d.destinataire.nom)},`);

/** « Décompte de charges annuelle — <adresse du bien> — <propriétaire> » ; en plusieurs mails : « … (1/2) ». PUR. */
export function objetEnvoiDecompte(d: Pick<DonneesEnvoiDecompte, 'adresse' | 'proprietaire' | 'partie'>): string {
  return `Décompte de charges annuelle — ${adresseDe(d)} — ${nomPrenom(d.proprietaire.nom, d.proprietaire.prenom)}${suffixePartie(d)}`;
}

/** Les lignes des locataires en attente : « NOM Prénom — sorti(e) le JJ/MM/AAAA ». PUR. */
export const lignesLocataires = (l: readonly LocataireEnAttente[]): string[] =>
  l.map((x) => `${x.noms.length === 0 ? 'Locataire (nom non renseigné)' : x.noms.join(', ')} — sortie le ${dateAgoFr(x.dateSortie)}`);

/** Le bien, tel qu'il est désigné dans le mail : son adresse, puis son détail connu. PUR. */
const bienDe = (d: Pick<DonneesEnvoiDecompte, 'adresse' | 'detail'>): string => `${adresseDe(d)}${d.detail ? ` (${d.detail})` : ''}`;

/** Le texte. PUR. */
export function texteEnvoiDecompte(d: DonneesEnvoiDecompte): string {
  const l: string[] = [salutation(d), ''];
  if (d.partie !== undefined && d.partie.total > 1) l.push(`Ce décompte part en ${d.partie.total} mails (fichiers trop lourds pour un seul) : celui-ci est le mail ${d.partie.index}/${d.partie.total}.`, '');
  l.push(`Vous trouverez en pièce jointe le décompte de charges annuelle du bien ${bienDe(d)}, propriétaire ${nomPrenom(d.proprietaire.nom, d.proprietaire.prenom)}.`);
  if (d.dateAgo !== null) l.push(`Date de l’AGO qui l’a validé : ${dateAgoFr(d.dateAgo)}.`);
  l.push('');
  if (d.locataires.length === 0) l.push(PHRASE_AUCUN_LOCATAIRE);
  else l.push('Locataire(s) en attente de restitution des 20 % pour ce bien :', ...lignesLocataires(d.locataires).map((x) => `  • ${x}`));
  if (d.fichiers.length > 0) l.push('', `Pièce(s) jointe(s) : ${d.fichiers.join(', ')}`);
  l.push('', 'Bien cordialement,', 'Service Gestion');
  return l.join('\n');
}

/** Le HTML (sobre, lisible dans toutes les messageries), puis la signature du service gestion. PUR. */
export function htmlEnvoiDecompte(d: DonneesEnvoiDecompte, signature = ''): string {
  const p = (s: string): string => `<p style="margin:0 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#16202c">${s}</p>`;
  const liste = (items: string[]): string => `<ul style="margin:0 0 14px;padding-left:20px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#16202c">${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  return [
    p(echapper(salutation(d))),
    ...(d.partie !== undefined && d.partie.total > 1 ? [p(`<strong>${echapper(`Ce décompte part en ${d.partie.total} mails (fichiers trop lourds pour un seul) : celui-ci est le mail ${d.partie.index}/${d.partie.total}.`)}</strong>`)] : []),
    p(`Vous trouverez en pièce jointe le décompte de charges annuelle du bien <strong>${echapper(bienDe(d))}</strong>, propriétaire <strong>${echapper(nomPrenom(d.proprietaire.nom, d.proprietaire.prenom))}</strong>.`),
    ...(d.dateAgo !== null ? [p(`Date de l’AGO qui l’a validé : <strong>${echapper(dateAgoFr(d.dateAgo))}</strong>.`)] : []),
    ...(d.locataires.length === 0 ? [p(echapper(PHRASE_AUCUN_LOCATAIRE))]
      : [p('<strong>Locataire(s) en attente de restitution des 20 % pour ce bien</strong> :'), liste(lignesLocataires(d.locataires).map(echapper))]),
    ...(d.fichiers.length > 0 ? [p(`Pièce(s) jointe(s) : ${echapper(d.fichiers.join(', '))}`)] : []),
    p('Bien cordialement,<br>Service Gestion'),
    signature,
  ].join('');
}

/* ══ LE SUIVI PAR DESTINATAIRE (l'écran Compléments, l'historique du bien) ═════════════════════════════════════════════════════════════════════════════════ */

/** Le dernier envoi d'un fichier du décompte à UN destinataire (568). */
export interface EnvoiLu { nom: string; email: string; etat: 'envoye' | 'echec'; le: string; motif: string | null; automatique: boolean }
/** Pour un fichier : chaque destinataire du réglage (dans son ordre), puis ceux qui ont reçu ce fichier sans être (ou plus être) dans le réglage. */
export interface SuiviDestinataire { nom: string; email: string; dernier: EnvoiLu | null; regle: boolean }

/** Le suivi d'un fichier du décompte par destinataire. PUR. */
export function suiviParDestinataire(envois: readonly EnvoiLu[], destinataires: readonly Destinataire[]): SuiviDestinataire[] {
  const de = (email: string): EnvoiLu | null => envois.find((e) => e.email.toLowerCase() === email.toLowerCase()) ?? null;
  const regles = destinataires.map((d) => ({ nom: d.nom, email: d.email, dernier: de(d.email), regle: true }));
  const autres = envois.filter((e) => !destinataires.some((d) => d.email.toLowerCase() === e.email.toLowerCase()))
    .map((e) => ({ nom: e.nom, email: e.email, dernier: e, regle: false }));
  return [...regles, ...autres];
}

/** « 15/12/2026 à 10h01 » (heure de Paris). PUR. */
export const quandEnvoi = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const t = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).formatToParts(d);
  const v = (k: string): string => t.find((x) => x.type === k)?.value ?? '';
  return `${v('day')}/${v('month')}/${v('year')} à ${v('hour')}h${v('minute')}`;
};

/** « Envoyé à <nom> le … », « Envoi à <nom> en échec le … : motif », « Pas encore envoyé à <nom> ». PUR. */
export function texteSuiviDestinataire(s: SuiviDestinataire): string {
  const e = s.dernier;
  if (e === null) return `Pas encore envoyé à ${s.nom}`;
  return e.etat === 'envoye' ? `Envoyé à ${s.nom} le ${quandEnvoi(e.le)}${e.automatique ? '' : ' (à la main)'}`
    : `Envoi à ${s.nom} en échec le ${quandEnvoi(e.le)}${e.motif ? ` : ${e.motif}` : ''}`;
}
