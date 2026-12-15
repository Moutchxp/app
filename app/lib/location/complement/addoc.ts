/**
 * ══ 🔴🔴 LE DÉCOMPTE DE CHARGES ANNUEL, ENVOYÉ AUSSITÔT À ADDOC (Arno, 15/12/2026, après-midi) — MODULE PUR ════════════════════════════════════════════════
 *
 * ARNO : « Concernant la réception d'un document pour la catégorie "demande de décompte de charges annuelle", il faut envoyer immédiatement ce document à
 * Addoc gestion (gestion.criterimmo@gmail.com) car notre comptable attend ce document pour clôturer le remboursement ou non des 20 % en attente de restitution
 * à l'ancien locataire : un mail spécifique, qui explique qu'ils trouveront en pièce jointe le décompte de charges annuelle du bien (adresse et nom du
 * propriétaire), et le nom du locataire en attente de restitution des 20 % (case cochée à la sortie du locataire). »
 *
 * Ce module compose le mail (objet, texte, HTML) et contrôle l'adresse réglée ; l'envoi, son journal par fichier (566), son classement sur le bien et
 * « Renvoyer à Addoc » sont dans `addocRepo.ts`.
 */
import { echapper } from './style';
import { nomPrenom } from './recapitulatif';
import { dateAgoFr } from './agoConnues';

/** L'adresse d'Addoc par défaut (sans réglage dans Location › Paramètres « Complément propriétaire »). */
export const ADRESSE_ADDOC_DEFAUT = 'gestion.criterimmo@gmail.com';
export const PHRASE_AUCUN_LOCATAIRE = 'Aucun locataire en attente de restitution des 20 % n’est enregistré pour ce bien.';

/** L'adresse saisie dans les paramètres : vide → l'adresse par défaut (`null`) ; sinon une adresse e-mail valable. PUR. */
export function verifierAdresseAddoc(brut: unknown): { ok: true; adresse: string | null } | { ok: false; motif: string } {
  const t = typeof brut === 'string' ? brut.trim().toLowerCase() : '';
  if (t === '') return { ok: true, adresse: null };
  if (t.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t)) return { ok: false, motif: 'L’adresse d’Addoc n’est pas une adresse e-mail valable.' };
  return { ok: true, adresse: t };
}

/** Un locataire en attente de restitution des 20 % (case « 20 % retenus » cochée à la sortie, restitution non réglée). */
export interface LocataireEnAttente { noms: readonly string[]; dateSortie: string }
export interface DonneesAddoc {
  /** l'adresse du bien */ adresse: string | null;
  /** 🔴🔴 (point 8) le détail du bien connu en base (type, étage, lot, porte, annexes, locataire en place) — rien d'inventé */ detail?: string | null;
  proprietaire: { nom: string | null; prenom: string | null };
  /** la date de l'AGO qui a validé ce décompte (AAAA-MM-JJ), si connue */ dateAgo: string | null;
  locataires: readonly LocataireEnAttente[];
  /** les fichiers joints à ce mail */ fichiers: readonly string[];
  /** plusieurs mails (des fichiers trop lourds pour un seul) : celui-ci et leur nombre */ partie?: { index: number; total: number };
}

const adresseDe = (d: Pick<DonneesAddoc, 'adresse'>): string => (d.adresse ?? '').trim() || 'adresse du bien inconnue';
const suffixePartie = (d: Pick<DonneesAddoc, 'partie'>): string => (d.partie !== undefined && d.partie.total > 1 ? ` (${d.partie.index}/${d.partie.total})` : '');

/** « Décompte de charges annuelle — <adresse du bien> — <propriétaire> » ; en plusieurs mails : « … (1/2) ». PUR. */
export function objetAddoc(d: Pick<DonneesAddoc, 'adresse' | 'proprietaire' | 'partie'>): string {
  return `Décompte de charges annuelle — ${adresseDe(d)} — ${nomPrenom(d.proprietaire.nom, d.proprietaire.prenom)}${suffixePartie(d)}`;
}

/** Les lignes des locataires en attente : « NOM Prénom — sorti(e) le JJ/MM/AAAA ». PUR. */
export const lignesLocataires = (l: readonly LocataireEnAttente[]): string[] =>
  l.map((x) => `${x.noms.length === 0 ? 'Locataire (nom non renseigné)' : x.noms.join(', ')} — sortie le ${dateAgoFr(x.dateSortie)}`);

/** Le bien, tel qu'il est désigné dans le mail : son adresse, puis son détail connu. PUR. */
const bienDe = (d: Pick<DonneesAddoc, 'adresse' | 'detail'>): string => `${adresseDe(d)}${d.detail ? ` (${d.detail})` : ''}`;

/** Le texte. PUR. */
export function texteAddoc(d: DonneesAddoc): string {
  const l: string[] = ['Bonjour,', ''];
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
export function htmlAddoc(d: DonneesAddoc, signature = ''): string {
  const p = (s: string): string => `<p style="margin:0 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#16202c">${s}</p>`;
  const liste = (items: string[]): string => `<ul style="margin:0 0 14px;padding-left:20px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#16202c">${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  return [
    p('Bonjour,'),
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
