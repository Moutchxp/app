import { libelleEntretien } from './entretien';
import { enumererEntretiens, libelleModeleEntretien } from './mailEntretien';
import { statutEcheance, type LigneEntretien } from './suiviEntretien';
import { REGLAGES_PAR_DEFAUT } from '../suivis/reglagesSuivis';
import { jourDuRang1Suivi, joursDesRangsSuivi } from '../suivis/moteurSuivi';

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS, LOT F1 — L'ALERTE INTERNE « ENTRETIEN DÉPASSÉ » AU SERVICE GESTION : LES RÈGLES (Arno, 01/12/2026, 14h07). PUR. ═════════
 * « Lorsqu'un locataire passe en catégorie alerte "entretien dépassé" il faut envoyer automatiquement un mail à gestion@criterimmo.fr pour prévenir notre
 * service gestion de contacter directement les locataires […] Il faut faire la même chose 15 jours plus tard si cette relance est toujours infructueuse […]
 * Un mail d'alerte tous les 15 jours doit être envoyé jusqu'à obtention de la preuve d'entretien. »
 *   · RANG 1 = le premier jour ouvré où l'échéance est dépassée (le lendemain de la date anniversaire, reporté au jour ouvré suivant) ;
 *     RANG n+1 = 15 jours après le rang n, reporté au jour ouvré suivant (week-end, jour férié) ;
 *   · à un passage, le rang COURANT d'une échéance = le dernier dont le jour est arrivé ; il part s'il n'a pas de trace (un passage manqué ne fait pas
 *     partir les rangs sautés : seulement le rang du jour) ;
 *   · ARRÊT dès que l'échéance n'est plus dépassée ou n'existe plus : facture reçue (échéance remplacée), locataire sorti (plus de ligne), bien hors gestion
 *     ou « Entretien à prévoir » = Non (plus de ligne) ;
 *   · UN mail par bien et par passage (toutes ses échéances dépassées, tous ses locataires en place) ; un bouton par locataire.
 */
// 🔴🔴 (Arno, 03/12/2026) la cadence (15 jours par défaut) est un RÉGLAGE du suivi (Paramètres › Suivis › Entretiens, « Alertes au service gestion »)
const CADENCE_DEFAUT = REGLAGES_PAR_DEFAUT.entretiens.cadenceAlerteJours;

/** Le jour du rang 1 : le premier jour ouvré où l'échéance est dépassée. PUR. */
export const jourDuRang1 = jourDuRang1Suivi;

/** Les jours des rangs 1, 2, … arrivés au plus tard le `jour` (vide : pas encore dépassée). PUR. */
export const joursDesRangs = (dateAnniversaire: string, jour: string, cadence: number = CADENCE_DEFAUT): string[] => joursDesRangsSuivi(dateAnniversaire, jour, cadence);

/** Le rang courant d'une échéance au `jour` (0 : pas encore d'alerte). PUR. */
export const rangCourant = (dateAnniversaire: string, jour: string, cadence: number = CADENCE_DEFAUT): number => joursDesRangs(dateAnniversaire, jour, cadence).length;

/** Le nombre de jours de retard au `jour`. PUR. */
export const joursDeRetard = (dateAnniversaire: string, jour: string): number =>
  Math.round((Date.parse(`${jour}T12:00:00Z`) - Date.parse(`${dateAnniversaire}T12:00:00Z`)) / 86_400_000);

/** La trace d'une alerte (la clé de l'index unique de la 530, le bien étant celui de l'entretien). PUR. */
export const cleTraceAlerte = (lotId: number, entretienId: number, dateAnniversaire: string, rang: number): string => `${lotId}:${entretienId}:${dateAnniversaire}:${rang}`;
/** La clé d'idempotence de l'envoi : une par bien et par jour. PUR. */
export const cleEnvoiAlerte = (lotId: number, jour: string): string => `entretien-alerte-interne:${lotId}:${jour}`;

export interface EcheanceAlerte { entretienId: number; libelle: string; dateAnniversaire: string; joursRetard: number; rang: number }
export interface LocataireAlerte { cle: string; nom: string; emails: string[]; telephones: string[]; /** 🔴 (16h20) le propriétaire d'un bien vacant */ proprietaire?: boolean }
export interface AlertePrevue { lotId: number; logement: string; rang: number; echeances: EcheanceAlerte[]; locataires: LocataireAlerte[] }

/** LE PLAN D'UN PASSAGE : par bien, les échéances dépassées dont le rang courant n'a pas de trace ; le rang du mail = le plus haut. PUR. */
export function planAlertes(lignes: readonly LigneEntretien[], jour: string, traces: ReadonlySet<string>, cadence: number = CADENCE_DEFAUT): AlertePrevue[] {
  const parBien = new Map<number, LigneEntretien[]>();
  // 🔴 (16h59) « Propriétaire à renseigner » : personne à contacter — aucune alerte interne pour ce bien
  for (const l of lignes) if (l.sansDestinataire !== true) parBien.set(l.lotId, [...(parBien.get(l.lotId) ?? []), l]);
  const out: AlertePrevue[] = [];
  for (const [lotId, ls] of parBien) {
    const vues = new Map<number, EcheanceAlerte>();
    for (const e of ls.flatMap((l) => l.echeances)) {
      if (e.dateAnniversaire === null || vues.has(e.entretienId) || statutEcheance(e, jour) !== 'depasse') continue;
      const rang = rangCourant(e.dateAnniversaire, jour, cadence);
      if (rang < 1 || traces.has(cleTraceAlerte(lotId, e.entretienId, e.dateAnniversaire, rang))) continue;
      vues.set(e.entretienId, { entretienId: e.entretienId, libelle: libelleEntretien(e), dateAnniversaire: e.dateAnniversaire, joursRetard: joursDeRetard(e.dateAnniversaire, jour), rang });
    }
    if (vues.size === 0) continue;
    const echeances = [...vues.values()];
    out.push({ lotId, logement: ls[0].logement ?? `Bien ${lotId}`, rang: Math.max(...echeances.map((e) => e.rang)), echeances,
      locataires: ls.map((l) => ({ cle: l.cle, nom: l.locataire.nom, emails: [...l.locataire.emails], telephones: [...(l.locataire.telephones ?? [])], ...(l.pour === 'proprietaire' ? { proprietaire: true } : {}) })) });
  }
  return out.sort((a, b) => a.lotId - b.lotId);
}

/** L'historique résumé d'un bien, pour le mail : mails envoyés aux locataires, appels notés, alertes précédentes. */
export interface HistoriqueRelances {
  mails: { le: string; a: string[]; modele: string | null }[];
  appels: { le: string; locataire: string; resultat: string; commentaire: string | null; par: string }[];
  alertes: { jour: string; rang: number }[];
}

/** 🔴 (lot F2) le lien profond : l'écran « Entretiens » de la Gestion, la ligne du locataire dépliée, sa boîte ouverte sur le modèle du rang. Aucun secret. PUR. */
export const lienBoiteEntretien = (base: string, cle: string, rang: number): string =>
  `${base.replace(/\/+$/, '')}/admin/gestion?ecran=entretiens&entretienMail=${encodeURIComponent(cle)}&entretienRang=${rang}`;

const dateFr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const PREFIXE_RECETTE_ALERTE = '[RECETTE] ';

/** Le mail d'alerte d'un bien : objet, texte et HTML (un bouton par locataire). `recette` : « [RECETTE] » en tête d'objet. PUR. */
export function mailAlerteEntretien(a: AlertePrevue, d: { base: string; historique: HistoriqueRelances; recette: boolean; cadence?: number }): { objet: string; texte: string; html: string } {
  const cadence = d.cadence ?? CADENCE_DEFAUT;
  // 🔴 (lot G2) les entretiens dépassés du mail, juste après le libellé : « Entretien dépassé — Chaudière et Ramonage — 4 rue … — relance n°2 »
  const nomsObjet = enumererEntretiens(a.echeances.map((e) => e.libelle));
  const objet = `${d.recette ? PREFIXE_RECETTE_ALERTE : ''}Entretien dépassé — ${nomsObjet !== '' ? `${nomsObjet} — ` : ''}${a.logement} — relance n°${a.rang}`;
  const ech = a.echeances.map((e) => `${e.libelle} : date limite le ${dateFr(e.dateAnniversaire)}, ${e.joursRetard} jour${e.joursRetard > 1 ? 's' : ''} de retard (relance n°${e.rang})`);
  const hist = [
    ...d.historique.alertes.map((x) => `Alerte au service gestion n°${x.rang} le ${dateFr(x.jour)}`),
    ...d.historique.mails.map((m) => `Mail au locataire le ${dateFr(m.le.slice(0, 10))} (${libelleModeleEntretien(m.modele)}) — ${m.a.join(', ')}`),
    ...d.historique.appels.map((x) => `Appel le ${x.le} — ${x.locataire} : ${x.resultat}${x.commentaire ? ` (${x.commentaire})` : ''} — noté par ${x.par}`),
  ];
  const loc = a.locataires.map((l) => ({ ...l, lien: lienBoiteEntretien(d.base, l.cle, a.rang) }));
  // 🔴 (Arno, 01/12/2026, 16h20) un bien VACANT : ce sont ses propriétaires qu'il faut contacter
  const vacant = a.locataires.length > 0 && a.locataires.every((l) => l.proprietaire === true);
  const qui = vacant ? 'le(s) propriétaire(s) — le bien est vacant —' : 'le(s) locataire(s)';
  const nomDe = (l: { nom: string; proprietaire?: boolean }): string => (l.proprietaire ? `${l.nom} (propriétaire)` : l.nom);
  const texte = [
    `Le bien ${a.logement} a un entretien dépassé, sans facture ni attestation reçue :`,
    ech.map((x) => `— ${x}`).join('\n'),
    `Merci de contacter directement ${qui}, par mail et par téléphone, pour qu’ils fassent réaliser l’entretien et nous en envoient la preuve.`,
    loc.map((l) => [nomDe(l), `  Téléphone : ${l.telephones.length > 0 ? l.telephones.join(', ') : 'aucun téléphone renseigné'}`,
      `  E-mail : ${l.emails.length > 0 ? l.emails.join(', ') : 'adresse e-mail manquante'}`, `  Ouvrir la boîte d’entretien de ${l.nom} : ${l.lien}`].join('\n')).join('\n\n'),
    `Historique des relances :\n${hist.length > 0 ? hist.map((x) => `— ${x}`).join('\n') : '— aucune relance enregistrée'}`,
    `La prochaine alerte partira dans ${cadence} jours si la preuve de l’entretien n’est toujours pas reçue.`,
  ].join('\n\n');
  const bouton = (href: string, mot: string) => `<a href="${esc(href)}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#a30402;color:#ffffff;font-weight:700;text-decoration:none">${esc(mot)}</a>`;
  const html = [
    `<p>Le bien <strong>${esc(a.logement)}</strong> a un entretien dépassé, sans facture ni attestation reçue :</p>`,
    `<ul>${ech.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`,
    `<p>Merci de contacter directement ${esc(qui)}, par mail <strong>et par téléphone</strong>, pour qu’ils fassent réaliser l’entretien et nous en envoient la preuve.</p>`,
    ...loc.map((l) => `<div style="border:1px solid #d0d5dd;border-radius:10px;padding:12px;margin:0 0 12px"><p style="margin:0 0 6px"><strong>${esc(nomDe(l))}</strong></p>`
      + `<p style="margin:0 0 4px">Téléphone : ${l.telephones.length > 0 ? l.telephones.map(esc).join(', ') : '<strong style="color:#a30402">aucun téléphone renseigné</strong>'}</p>`
      + `<p style="margin:0 0 10px">E-mail : ${l.emails.length > 0 ? l.emails.map(esc).join(', ') : '<strong style="color:#a30402">adresse e-mail manquante</strong>'}</p>`
      + `${bouton(l.lien, `Ouvrir la boîte d’entretien de ${l.nom}`)}</div>`),
    `<p><strong>Historique des relances</strong></p><ul>${hist.length > 0 ? hist.map((x) => `<li>${esc(x)}</li>`).join('') : '<li>aucune relance enregistrée</li>'}</ul>`,
    `<p>La prochaine alerte partira dans ${cadence} jours si la preuve de l’entretien n’est toujours pas reçue.</p>`,
  ].join('\n');
  return { objet, texte, html };
}
