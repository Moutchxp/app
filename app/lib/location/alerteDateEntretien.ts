import { enumererEntretiens, MODELE_DEMANDE_PROPRIETAIRE } from './mailEntretien';

/**
 * ══ 🔴🔴 L'ALERTE INTERNE « DATE D'ENTRETIEN À RENSEIGNER » : LES RÈGLES ET LE MAIL (Arno, 01/12/2026, 18h04). PUR. ════════════════════════════════════
 * « les nouveaux biens entrés en portefeuille de gestion dont la case entretien Oui a été cochée et dont la date et la périodicité n'ont pas été saisies
 * arrivent directement dans la catégorie Date à renseigner ; un mail doit être envoyé directement à l'utilisateur qui a validé ce nouveau bien et à la
 * gestion (gestion@criterimmo.fr). »
 *   · UN mail par destinataire : l'utilisateur qui a validé (l'e-mail de son compte) et l'adresse de la Gestion ; deux adresses identiques → un seul ;
 *   · en RECETTE, tous les destinataires deviennent a.jorel@sansvisavis.com (donc un seul mail), « [RECETTE] » en tête d'objet ;
 *   · le bouton « Ouvrir la ligne dans Entretiens » : le lien profond du lot F2 (connexion, puis retour exact), sur le modèle « Demande au propriétaire ».
 */
export const TITRE_INTERRUPTEUR_DATE = 'Alertes internes : date d’entretien à renseigner';
export type DeclencheurDate = 'entretien_oui' | 'mise_en_gestion';

/** Les destinataires, sans doublon (casse ignorée), dans l'ordre : l'utilisateur, puis la Gestion ; en recette : l'adresse de recette seule. PUR. */
export function destinatairesAlerteDate(o: { auteur: string | null; gestion: string; recette: boolean; adresseRecette: string }): string[] {
  const brut = o.recette ? [o.adresseRecette, o.adresseRecette] : [o.auteur, o.gestion];
  const vus = new Set<string>(); const out: string[] = [];
  for (const a of brut) {
    const n = (a ?? '').trim();
    if (n === '' || !n.includes('@') || vus.has(n.toLowerCase())) continue;
    vus.add(n.toLowerCase()); out.push(n);
  }
  return out;
}

export interface AlerteDate {
  lotId: number; logement: string; cleLigne: string; entretiens: string[];
  proprietaires: string[]; locataires: string[]; auteur: string; valideLe: string; declencheur: DeclencheurDate;
}
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Le lien profond de la ligne, la fenêtre d'écriture ouverte sur « Demande au propriétaire ». PUR. */
export const lienLigneDate = (base: string, cle: string): string =>
  `${base.replace(/\/+$/, '')}/admin/gestion?ecran=entretiens&entretienMail=${encodeURIComponent(cle)}&entretienModele=${MODELE_DEMANDE_PROPRIETAIRE.cle}`;
export const cleEnvoiAlerteDate = (lotId: number, traces: readonly number[], a: string): string => `entretien-date-a-renseigner:${lotId}:${[...traces].sort((x, y) => x - y).join('.')}:${a.toLowerCase()}`;

/** Le mail : objet « Date d'entretien à renseigner — {entretiens} — {adresse} », texte et HTML (le bouton). PUR. */
export function mailAlerteDate(a: AlerteDate, d: { base: string; recette: boolean }): { objet: string; texte: string; html: string } {
  const noms = enumererEntretiens(a.entretiens);
  const objet = `${d.recette ? '[RECETTE] ' : ''}Date d’entretien à renseigner — ${noms} — ${a.logement}`;
  const lien = lienLigneDate(d.base, a.cleLigne);
  const quoi = a.declencheur === 'mise_en_gestion' ? 'mis en gestion' : 'enregistré avec « Entretien à prévoir » = Oui';
  const lignes = [
    ['Bien', a.logement],
    ['Propriétaire', a.proprietaires.length > 0 ? a.proprietaires.join(', ') : 'propriétaire à renseigner'],
    ...(a.locataires.length > 0 ? [['Locataire', a.locataires.join(', ')]] : []),
    ['Validé par', `${a.auteur}, le ${a.valideLe}`],
  ];
  const modele = `Le modèle « ${MODELE_DEMANDE_PROPRIETAIRE.libelle} » est prêt : il demande au propriétaire la date du dernier entretien et la périodicité. Rien ne part sans « Envoyer ».`;
  const texte = [
    `Le bien ${a.logement} vient d’être ${quoi}, mais la date anniversaire des entretiens suivants n’a pas été saisie :`,
    a.entretiens.map((e) => `— ${e}`).join('\n'),
    lignes.map(([k, v]) => `${k} : ${v}`).join('\n'),
    'Il est rangé dans la catégorie « Date à renseigner » de l’écran Entretiens.',
    modele,
    `Ouvrir la ligne dans Entretiens : ${lien}`,
  ].join('\n\n');
  const html = [
    `<p>Le bien <strong>${esc(a.logement)}</strong> vient d’être ${esc(quoi)}, mais la date anniversaire des entretiens suivants n’a pas été saisie :</p>`,
    `<ul>${a.entretiens.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`,
    `<p>${lignes.map(([k, v]) => `${esc(k)} : <strong>${esc(v)}</strong>`).join('<br>')}</p>`,
    '<p>Il est rangé dans la catégorie « Date à renseigner » de l’écran Entretiens.</p>',
    `<p>${esc(modele)}</p>`,
    `<p><a href="${esc(lien)}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#a30402;color:#ffffff;font-weight:700;text-decoration:none">Ouvrir la ligne dans Entretiens</a></p>`,
  ].join('\n');
  return { objet, texte, html };
}
