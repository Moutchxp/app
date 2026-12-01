import { joursAvant, joursDesRangsSuivi, jourDuRappelSuivi, statutEcheanceSuivi } from './moteurSuivi';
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
export function planRappelsSuivi(c: CleSuiviAnnuel, lignes: readonly LigneEntretien[], jour: string, traces: ReadonlySet<string>): { rappels: RappelSuiviPrevu[]; ignores: IgnoreSuivi[] } {
  const r = cfg(c).regles;
  const rappels: RappelSuiviPrevu[] = []; const ignores: IgnoreSuivi[] = [];
  for (const l of lignes) {
    if (l.sansDestinataire === true) continue;
    const e = l.echeances[0];
    if (e === undefined || e.dateAnniversaire === null || jourDuRappelSuivi(e.dateAnniversaire, r.joursRappel) > jour) continue;
    if (statutEcheanceSuivi(e, jour, r.joursAlerte) === 'depasse') continue;
    const logement = l.logement ?? `Bien ${l.lotId}`;
    for (const d of destinatairesDeLaLigne(l)) {
      if (traces.has(cleTraceRappelSuivi(c, l.lotId, d.personne, e.dateAnniversaire))) continue;
      if (d.a.length === 0) { ignores.push({ cle: l.cle, logement, nom: d.nom, motif: 'adresse e-mail manquante' }); continue; }
      const m = texteModeleSuivi(c, cleModeleSuivi(c, 'rappel'), { logement, echeance: e.dateAnniversaire, aujourdhui: jour });
      rappels.push({ cle: l.cle, lotId: l.lotId, lotCle: l.lotCle, logement, personne: d.personne, nom: d.nom, a: d.a,
        ...(d.locataireId !== undefined ? { locataireId: d.locataireId } : {}), ...(d.proprietaireId !== undefined ? { proprietaireId: d.proprietaireId } : {}),
        echeance: e.dateAnniversaire, objet: m.objet, texte: m.texte });
    }
  }
  return { rappels, ignores };
}

export interface AlerteSuiviPrevue { cle: string; lotId: number; lotCle: string | null; logement: string; personne: string; echeance: string; rang: number; joursRetard: number;
  contacts: { nom: string; emails: string[]; telephones: string[]; proprietaire: boolean }[] }

/** LE PLAN D'UN PASSAGE DES ALERTES INTERNES. PUR. */
export function planAlertesSuivi(c: CleSuiviAnnuel, lignes: readonly LigneEntretien[], jour: string, traces: ReadonlySet<string>): AlerteSuiviPrevue[] {
  const r = cfg(c).regles;
  const out: AlerteSuiviPrevue[] = [];
  for (const l of lignes) {
    if (l.sansDestinataire === true) continue;
    const e = l.echeances[0];
    if (e === undefined || e.dateAnniversaire === null || statutEcheanceSuivi(e, jour, r.joursAlerte) !== 'depasse') continue;
    const rang = joursDesRangsSuivi(e.dateAnniversaire, jour, r.cadenceAlerteJours).length;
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
export function mailAlerteSuivi(c: CleSuiviAnnuel, a: AlerteSuiviPrevue, d: { base: string; historique: HistoriqueSuivi; recette: boolean }): { objet: string; texte: string; html: string } {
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
  const suite = c === 'taxe_fonciere' ? 'La prochaine alerte partira dans 15 jours si la copie n’est toujours pas reçue.' : 'La prochaine alerte partira dans 15 jours si l’attestation n’est toujours pas reçue.';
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
