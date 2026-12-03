import { joursAvant, joursDesRangsSuivi, statutEcheanceSuivi } from './moteurSuivi';
import { jourDuPremierEnvoi, motifPlafond, plafondDuDestinataire, REGLAGES_PAR_DEFAUT, type ReglagesSuivi } from './reglagesSuivis';
import { cleDuSuivi, texteDuModele, type Bibliotheque } from './modelesMail';
import { CONFIGS_SUIVIS, type ConfigSuivi } from './configSuivis';
import { cleModeleSuivi, libelleModeleSuivi, texteModeleSuivi, type CleSuiviAnnuel } from './modelesSuivis';
import type { LigneEntretien } from '../location/suiviEntretien';

/**
 * ══ 🔴🔴 LES PASSAGES AUTOMATIQUES DES SUIVIS ANNUELS (Arno, 01/12/2026, 21h28) — LES PLANS. PUR. ════════════════════════════════════════════════════════
 * « Pour ces 3 suivis il faut envoyer un premier mail de relance 15 jours avant la date anniversaire respective de chacun. » « Alerte interne à
 * gestion@criterimmo.fr au passage en dépassé, puis tous les 15 jours jusqu'au justificatif. » Les règles des Entretiens (lots E3, F1), avec les réglages du
 * suivi (J-15, cadence 15 jours) :
 *   · RAPPEL : le jour du rappel (J-15, reporté au jour ouvré) est arrivé, l'échéance n'est pas passée, pas de trace → UN mail à la personne de la ligne
 *     (Assurance locataire : le locataire ; PNO, taxe foncière : CHAQUE propriétaire qui a une adresse) ; une fois par échéance et par personne ;
 *   · ALERTE INTERNE : la ligne est en « Dépassé » ; le rang courant (rang 1 au lendemain ouvré de l'échéance, puis tous les 15 jours) n'a pas de trace →
 *     UN mail au service gestion par ligne ; ARRÊT dès le justificatif reçu (l'échéance change) ou la ligne disparue ;
 *   · jamais sans adresse ; jamais sans destinataire (« Propriétaire à renseigner »).
 */
const cfg = (c: CleSuiviAnnuel): ConfigSuivi => CONFIGS_SUIVIS[c]!;
// 🔴🔴 (Arno, 03/12/2026) J-15, le créneau, le report au jour ouvré, le modèle et la cadence des alertes : les RÉGLAGES du suivi (Paramètres › Suivis, 541) ;
//    leurs valeurs par défaut sont celles d'avant (`REGLAGES_PAR_DEFAUT`)
const defaut = (c: CleSuiviAnnuel): ReglagesSuivi => REGLAGES_PAR_DEFAUT[c];
const fr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Les personnes d'une ligne à qui écrire : le locataire, ou chaque propriétaire du bien (PNO, taxe foncière). */
export function destinatairesDeLaLigne(l: LigneEntretien): { personne: string; nom: string; a: string[]; locataireId?: number; proprietaireId?: number }[] {
  if (l.pour === 'proprietaire') return (l.proprietaires ?? []).map((p) => ({ personne: `p${p.id}`, nom: p.nom, a: [...p.emails], proprietaireId: p.id }));
  return [{ personne: String(l.locataire.locataireId), nom: l.locataire.nom, a: [...l.locataire.emails], locataireId: l.locataire.locataireId }];
}

export const cleTraceRappelSuivi = (c: CleSuiviAnnuel, lotId: number, personne: string, echeance: string): string => `${c}:${lotId}:${personne}:${echeance}`;
export const cleEnvoiRappelSuivi = (c: CleSuiviAnnuel, lotId: number, personne: string, jour: string): string => `${c}-rappel-auto:${lotId}:${personne}:${jour}`;
export const cleTraceAlerteSuivi = (c: CleSuiviAnnuel, lotId: number, personne: string, echeance: string, rang: number): string => `${c}:${lotId}:${personne}:${echeance}:${rang}`;
export const cleEnvoiAlerteSuivi = (c: CleSuiviAnnuel, lotId: number, personne: string, jour: string): string => `${c}-alerte-interne:${lotId}:${personne}:${jour}`;
/** La personne d'une ligne dans les traces des alertes (« 12 », ou « p12 » : le bien d'un suivi au propriétaire). */
export const personneAlerte = (l: LigneEntretien): string => `${l.pour === 'proprietaire' ? 'p' : ''}${l.locataire.locataireId}`;

export interface RappelSuiviPrevu { cle: string; lotId: number; lotCle: string | null; logement: string; personne: string; nom: string; a: string[];
  locataireId?: number; proprietaireId?: number; echeance: string; objet: string; texte: string }
export interface IgnoreSuivi { cle: string; logement: string; nom: string; motif: string }

/** LE PLAN D'UN PASSAGE DES RAPPELS. PUR. */
export function planRappelsSuivi(c: CleSuiviAnnuel, lignes: readonly LigneEntretien[], jour: string, traces: ReadonlySet<string>, reglages: ReglagesSuivi = defaut(c),
  /** 🔴 (03/12/2026) la bibliothèque du suivi (un modèle modifié ou ajouté : son texte enregistré) */ biblio: Bibliotheque | null = null): { rappels: RappelSuiviPrevu[]; ignores: IgnoreSuivi[] } {
  const r = cfg(c).regles;
  const rappels: RappelSuiviPrevu[] = []; const ignores: IgnoreSuivi[] = [];
  for (const l of lignes) {
    if (l.sansDestinataire === true) continue;
    const e = l.echeances[0];
    if (e === undefined || e.dateAnniversaire === null || jourDuPremierEnvoi(e.dateAnniversaire, reglages) > jour) continue;
    if (statutEcheanceSuivi(e, jour, r.joursAlerte) === 'depasse') continue;
    const logement = l.logement ?? `Bien ${l.lotId}`;
    for (const d of destinatairesDeLaLigne(l)) {
      if (traces.has(cleTraceRappelSuivi(c, l.lotId, d.personne, e.dateAnniversaire))) continue;
      if (d.a.length === 0) { ignores.push({ cle: l.cle, logement, nom: d.nom, motif: 'adresse e-mail manquante' }); continue; }
      // 🔴🔴 (Arno, 03/12/2026) le plafond anti-harcèlement : atteint, aucun envoi automatique (le premier mail non plus)
      const siens = (l.mails ?? []).filter((x) => x.a.some((y) => d.a.map((z) => z.toLowerCase()).includes(y.toLowerCase())));
      if (plafondDuDestinataire(siens, jour, reglages).atteint) { ignores.push({ cle: l.cle, logement, nom: d.nom, motif: motifPlafond(reglages).replace('relance non envoyée', 'premier mail non envoyé') }); continue; }
      const dM = { logement, echeance: e.dateAnniversaire, aujourdhui: jour };
      const m = biblio === null ? texteModeleSuivi(c, cleModeleSuivi(c, reglages.modelePremier as Parameters<typeof cleModeleSuivi>[1]), dM)
        : texteDuModele(c, cleDuSuivi(c, reglages.modelePremier), dM, biblio) ?? texteModeleSuivi(c, cleModeleSuivi(c, 'rappel'), dM);
      rappels.push({ cle: l.cle, lotId: l.lotId, lotCle: l.lotCle, logement, personne: d.personne, nom: d.nom, a: d.a,
        ...(d.locataireId !== undefined ? { locataireId: d.locataireId } : {}), ...(d.proprietaireId !== undefined ? { proprietaireId: d.proprietaireId } : {}),
        echeance: e.dateAnniversaire, objet: m.objet, texte: m.texte });
    }
  }
  return { rappels, ignores };
}

// ── 🔴🔴 TAXE FONCIÈRE : LE MAIL DU 15 SEPTEMBRE (Arno, 02/12/2026, 10h22 et 10h34 ; 10h42) ─────────────────────────────────────────────────────────────────
// « un mail automatique qui part de la boîte gestion le 15 septembre à tous les propriétaires pour leur demander leurs taxes foncières de tous les lots en
// gestion » ; « seul le premier mail est automatique, les suivants sont manuels ». Il REMPLACE le rappel J-15 de la taxe foncière (même interrupteur).
//   · le 15/09, ou le jour ouvré suivant (week-end, férié) ; CE jour-là seulement — jamais rattrapé un autre jour (aucun envoi rétroactif) ;
//   · UN mail par propriétaire (un mail = un destinataire ; chaque copropriétaire le sien) qui liste TOUS ses biens en gestion non « À jour » ;
//   · une seule trace par propriétaire et par année (`p{id}` au 15/09 de l'année), posée AVANT l'envoi : jamais deux, même rejoué.

/**
 * Le jour du mail du 15 septembre d'une année : l'échéance de l'année (15/10) moins les jours réglés (30), reporté au jour ouvré suivant si la case est
 * cochée — par défaut : le 15/09, ou le jour ouvré suivant. PUR.
 */
export const jourDuMailQuinzeSeptembre = (annee: number, r: ReglagesSuivi = defaut('taxe_fonciere')): string =>
  jourDuPremierEnvoi(`${annee}-${r.echeanceMoisJour ?? REGLAGES_PAR_DEFAUT.taxe_fonciere.echeanceMoisJour}`, r);
/** La trace d'un propriétaire pour une année : « p12:2027 ». PUR. */
export const cleTraceQuinzeSeptembre = (personne: string, annee: number): string => `${personne}:${annee}`;
export const cleEnvoiQuinzeSeptembre = (personne: string, annee: number): string => `taxe_fonciere-15-septembre:${personne}:${annee}`;

export interface MailQuinzeSeptembrePrevu { personne: string; proprietaireId: number; nom: string; a: string[]; annee: number;
  lots: { lotId: number; lotCle: string | null; logement: string; vacant: boolean }[]; objet: string; texte: string }

/** LE PLAN DU MAIL DU 15 SEPTEMBRE, au jour dit (rien un autre jour). `traces` : les « p{id}:{année} » déjà passés. PUR. */
export function planMailQuinzeSeptembre(lignes: readonly LigneEntretien[], jour: string, traces: ReadonlySet<string>, reglages: ReglagesSuivi = defaut('taxe_fonciere'),
  biblio: Bibliotheque | null = null): { mails: MailQuinzeSeptembrePrevu[]; ignores: IgnoreSuivi[]; jourEnvoi: string } {
  const annee = Number(jour.slice(0, 4));
  const jourEnvoi = jourDuMailQuinzeSeptembre(annee, reglages);
  if (jour !== jourEnvoi) return { mails: [], ignores: [], jourEnvoi };
  const par = new Map<number, { nom: string; a: string[]; lots: MailQuinzeSeptembrePrevu['lots'] }>();
  const ignores: IgnoreSuivi[] = [];
  for (const l of lignes) {
    if (l.sansDestinataire === true || l.echeances[0] === undefined) continue;
    if (statutEcheanceSuivi(l.echeances[0], jour, cfg('taxe_fonciere').regles.joursAlerte) === 'a_jour') continue;
    const logement = l.logement ?? `Bien ${l.lotId}`;
    for (const p of l.proprietaires ?? []) {
      if (p.emails.length === 0) { ignores.push({ cle: l.cle, logement, nom: p.nom, motif: 'adresse e-mail manquante' }); continue; }
      const x = par.get(p.id) ?? { nom: p.nom, a: [...p.emails], lots: [] };
      if (!x.lots.some((b) => b.lotId === l.lotId)) x.lots.push({ lotId: l.lotId, lotCle: l.lotCle, logement, vacant: l.contacts?.vacant === true });
      par.set(p.id, x);
    }
  }
  const mails: MailQuinzeSeptembrePrevu[] = [];
  for (const [id, x] of [...par].sort((a, b) => a[1].nom.localeCompare(b[1].nom, 'fr') || a[0] - b[0])) {
    const personne = `p${id}`;
    if (traces.has(cleTraceQuinzeSeptembre(personne, annee))) continue;
    const lots = [...x.lots].sort((a, b) => a.logement.localeCompare(b.logement, 'fr'));
    const dTf = { logement: lots[0].logement, echeance: `${annee}-${reglages.echeanceMoisJour}`, aujourdhui: jour, annee,
      biens: lots.map((b) => ({ logement: b.logement, ...(b.vacant ? { vacant: true } : {}) })) };
    const m = biblio === null ? texteModeleSuivi('taxe_fonciere', cleModeleSuivi('taxe_fonciere', reglages.modelePremier as Parameters<typeof cleModeleSuivi>[1]), dTf)
      : texteDuModele('taxe_fonciere', cleDuSuivi('taxe_fonciere', reglages.modelePremier), dTf, biblio) ?? texteModeleSuivi('taxe_fonciere', 'p_demande', dTf);
    mails.push({ personne, proprietaireId: id, nom: x.nom, a: x.a, annee, lots, objet: m.objet, texte: m.texte });
  }
  return { mails, ignores, jourEnvoi };
}

export interface AlerteSuiviPrevue { cle: string; lotId: number; lotCle: string | null; logement: string; personne: string; echeance: string; rang: number; joursRetard: number;
  contacts: { nom: string; emails: string[]; telephones: string[]; proprietaire: boolean }[] }

/** LE PLAN D'UN PASSAGE DES ALERTES INTERNES. PUR. */
export function planAlertesSuivi(c: CleSuiviAnnuel, lignes: readonly LigneEntretien[], jour: string, traces: ReadonlySet<string>, reglages: ReglagesSuivi = defaut(c)): AlerteSuiviPrevue[] {
  const r = cfg(c).regles;
  const out: AlerteSuiviPrevue[] = [];
  for (const l of lignes) {
    if (l.sansDestinataire === true) continue;
    const e = l.echeances[0];
    if (e === undefined || e.dateAnniversaire === null || statutEcheanceSuivi(e, jour, r.joursAlerte) !== 'depasse') continue;
    const rang = joursDesRangsSuivi(e.dateAnniversaire, jour, reglages.cadenceAlerteJours).length;
    const personne = personneAlerte(l);
    if (rang < 1 || traces.has(cleTraceAlerteSuivi(c, l.lotId, personne, e.dateAnniversaire, rang))) continue;
    const contacts = l.pour === 'proprietaire'
      ? (l.proprietaires ?? []).map((p) => ({ nom: p.nom, emails: [...p.emails], telephones: p.id === l.locataire.locataireId ? [...(l.locataire.telephones ?? [])] : [], proprietaire: true }))
      : [{ nom: l.locataire.nom, emails: [...l.locataire.emails], telephones: [...(l.locataire.telephones ?? [])], proprietaire: false }];
    out.push({ cle: l.cle, lotId: l.lotId, lotCle: l.lotCle, logement: l.logement ?? `Bien ${l.lotId}`, personne, echeance: e.dateAnniversaire, rang,
      joursRetard: -joursAvant(e.dateAnniversaire, jour), contacts });
  }
  return out;
}

/** Le lien profond de l'alerte : l'écran du suivi dans la Gestion, la ligne dépliée, sa boîte ouverte sur le modèle du rang. Aucun secret. PUR. */
export const lienBoiteSuivi = (c: CleSuiviAnnuel, base: string, cle: string, rang: number): string =>
  `${base.replace(/\/+$/, '')}/admin/gestion?ecran=${cfg(c).ecranGestion}&entretienMail=${encodeURIComponent(cle)}&entretienRang=${rang}`;

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const PREFIXE_RECETTE_SUIVI = '[RECETTE] ';
/** Ce que l'alerte reprend de l'historique de la ligne. */
export interface HistoriqueSuivi { mails: { le: string; a: string[]; modele: string | null }[]; appels: { le: string; resultat: string; commentaire: string | null; par: string }[]; alertes: { jour: string; rang: number }[] }

/** Le mail d'alerte interne d'une ligne : objet, texte et HTML (le bouton vers la boîte de la ligne). `recette` : « [RECETTE] » en tête d'objet. PUR. */
export function mailAlerteSuivi(c: CleSuiviAnnuel, a: AlerteSuiviPrevue, d: { base: string; historique: HistoriqueSuivi; recette: boolean; cadence?: number }): { objet: string; texte: string; html: string } {
  const cadence = d.cadence ?? defaut(c).cadenceAlerteJours;
  const t = cfg(c).titre;
  const quoi = c === 'taxe_fonciere' ? 'la copie de l’avis de taxe foncière n’est pas reçue' : 'l’attestation n’est pas reçue';
  const objet = `${d.recette ? PREFIXE_RECETTE_SUIVI : ''}${t} — dépassé — ${a.logement} — relance n°${a.rang}`;
  const lien = lienBoiteSuivi(c, d.base, a.cle, a.rang);
  const qui = a.contacts.some((x) => x.proprietaire) ? 'le(s) propriétaire(s)' : 'le locataire';
  const hist = [
    ...d.historique.alertes.map((x) => `Alerte au service gestion n°${x.rang} le ${fr(x.jour)}`),
    ...d.historique.mails.map((m) => `Mail le ${fr(m.le.slice(0, 10))} (${libelleModeleSuivi(c, m.modele)}) — ${m.a.join(', ')}`),
    ...d.historique.appels.map((x) => `Appel le ${x.le} : ${x.resultat}${x.commentaire ? ` (${x.commentaire})` : ''} — noté par ${x.par}`),
  ];
  const fiche = (x: AlerteSuiviPrevue['contacts'][number]): string[] => [`${x.nom}${x.proprietaire ? ' (propriétaire)' : ''}`,
    `  Téléphone : ${x.telephones.length > 0 ? x.telephones.join(', ') : 'aucun téléphone renseigné'}`, `  E-mail : ${x.emails.length > 0 ? x.emails.join(', ') : 'adresse e-mail manquante'}`];
  const suite = c === 'taxe_fonciere' ? `La prochaine alerte partira dans ${cadence} jours si la copie n’est toujours pas reçue.` : `La prochaine alerte partira dans ${cadence} jours si l’attestation n’est toujours pas reçue.`;
  const texte = [
    `${t} — le bien ${a.logement} : l’échéance du ${fr(a.echeance)} est dépassée de ${a.joursRetard} jour${a.joursRetard > 1 ? 's' : ''} et ${quoi} (relance n°${a.rang}).`,
    `Merci de contacter directement ${qui}, par mail et par téléphone.`,
    a.contacts.map((x) => fiche(x).join('\n')).join('\n\n'),
    `Ouvrir la ligne dans « ${t} » : ${lien}`,
    `Historique des relances :\n${hist.length > 0 ? hist.map((x) => `— ${x}`).join('\n') : '— aucune relance enregistrée'}`,
    suite,
  ].join('\n\n');
  const html = [
    `<p><strong>${esc(t)}</strong> — le bien <strong>${esc(a.logement)}</strong> : l’échéance du ${fr(a.echeance)} est dépassée de ${a.joursRetard} jour${a.joursRetard > 1 ? 's' : ''} et ${esc(quoi)} (relance n°${a.rang}).</p>`,
    `<p>Merci de contacter directement ${esc(qui)}, par mail <strong>et par téléphone</strong>.</p>`,
    ...a.contacts.map((x) => `<div style="border:1px solid #d0d5dd;border-radius:10px;padding:12px;margin:0 0 12px">${fiche(x).map((y, i) => `<p style="margin:0 0 4px">${i === 0 ? `<strong>${esc(y)}</strong>` : esc(y.trim())}</p>`).join('')}</div>`),
    `<p><a href="${esc(lien)}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#a30402;color:#ffffff;font-weight:700;text-decoration:none">Ouvrir la ligne dans « ${esc(t)} »</a></p>`,
    `<p><strong>Historique des relances</strong></p><ul>${hist.length > 0 ? hist.map((x) => `<li>${esc(x)}</li>`).join('') : '<li>aucune relance enregistrée</li>'}</ul>`,
    `<p>${esc(suite)}</p>`,
  ].join('\n');
  return { objet, texte, html };
}

/** Le mail interne « date à renseigner » d'un bien (ou d'un locataire) : objet, texte, HTML. PUR. */
export function mailAlerteDateSuivi(c: CleSuiviAnnuel, a: { logement: string; cle: string; qui: string }, d: { base: string; recette: boolean }): { objet: string; texte: string; html: string } {
  const t = cfg(c).titre;
  const quoi = c === 'assurance_locataire' ? `la date d’entrée de ${a.qui} n’est pas renseignée` : `la date anniversaire « ${t} » n’est pas renseignée dans les caractéristiques du bien`;
  const lien = `${d.base.replace(/\/+$/, '')}/admin/gestion?ecran=${cfg(c).ecranGestion}&entretienMail=${encodeURIComponent(a.cle)}`;
  const objet = `${d.recette ? PREFIXE_RECETTE_SUIVI : ''}${t} — date à renseigner — ${a.logement}`;
  const texte = [`${t} — le bien ${a.logement} : ${quoi}. Sans elle, aucun rappel ne peut partir.`, `Merci de la renseigner : ${lien}`].join('\n\n');
  const html = `<p><strong>${esc(t)}</strong> — le bien <strong>${esc(a.logement)}</strong> : ${esc(quoi)}. Sans elle, aucun rappel ne peut partir.</p>
<p><a href="${esc(lien)}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#a30402;color:#ffffff;font-weight:700;text-decoration:none">Renseigner la date</a></p>`;
  return { objet, texte, html };
}
