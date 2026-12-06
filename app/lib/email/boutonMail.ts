/**
 * ══ 🔴 Arno (15/11/2026) — LE GROS BOUTON D'ACTION DES MAILS INTERNES ═══════════════════════════════════════════════════════════════════
 * Un lien brut vers l'admin devient un GROS BOUTON : un `<a>` stylé EN LIGNE, construit avec des tables (seule forme que Gmail iPhone, Gmail
 * web, Apple Mail et Outlook rendent toutes de la même façon), rouge de l'application, texte blanc, coins arrondis, 48 px de haut (14 + 20 + 14),
 * large et centré. Juste dessous, en petit et en gris : « Si le bouton ne fonctionne pas : » et le lien (secours). La VERSION TEXTE du mail ne
 * change pas : elle garde le lien tel quel. Aucune couleur claire sur fond clair : en sombre, Gmail et Apple Mail gardent le fond rouge et le
 * texte blanc lisibles. PUR, sans import.
 */
export const ROUGE_BOUTON_MAIL = '#a30402';
export const MOT_SECOURS_BOUTON = 'Si le bouton ne fonctionne pas :';

const echapper = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Le lien est-il un lien http(s) ? Sinon, pas de bouton (le paragraphe reste du texte). PUR. */
export const lienBoutonValide = (lien: string): boolean => /^https?:\/\/[^\s"<>]+$/i.test(lien.trim());

/** Le bouton et son lien de secours, en HTML compatible avec les messageries. PUR. */
export function boutonMailHtml(libelle: string, lien: string): string {
  const href = echapper(lien.trim());
  const police = 'font-family:Arial,Helvetica,sans-serif';
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:20px 0 6px;border-collapse:separate" data-bouton-mail="">`
    + `<tr><td align="center" style="padding:0">`
    + `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:420px;border-collapse:separate">`
    + `<tr><td align="center" bgcolor="${ROUGE_BOUTON_MAIL}" style="border-radius:12px;background:${ROUGE_BOUTON_MAIL}">`
    + `<a href="${href}" target="_blank" style="display:block;padding:14px 24px;${police};font-size:17px;font-weight:bold;line-height:20px;`
    + `color:#ffffff;text-decoration:none;border-radius:12px;background:${ROUGE_BOUTON_MAIL};text-align:center">${echapper(libelle)}</a>`
    + `</td></tr></table></td></tr></table>`
    + `<p style="margin:6px 0 16px;${police};font-size:12px;line-height:1.5;color:#6b7280;text-align:center">${MOT_SECOURS_BOUTON} `
    + `<a href="${href}" target="_blank" style="color:#6b7280;text-decoration:underline;word-break:break-all">${href}</a></p>`;
}

/**
 * ══ 🔴🔴 Arno (05/12/2026, commit 6fe68381 ; étendu le 06/12/2026) — LE GABARIT DE BOUTON EN PLEINE LARGEUR DES MAILS ════════════════════════════════
 * Toute la largeur utile sur téléphone (marges du mail), 480 px au plus sur ordinateur ; un TABLEAU (les messageries ignorent le CSS moderne) ; le fond en
 * attribut ET en style (Gmail en mode sombre garde le fond et la couleur du texte). Sans lien : grisé, « (lien désactivé) ». Une TEINTE au choix : rouge de
 * l'application (défaut, compléments propriétaire), vert (« Accepter »), rouge clair (« Refuser », texte rouge sur fond rosé, filet rouge). Plusieurs
 * boutons se posent l'un SOUS l'autre (`marge` resserrée). PUR.
 */
export type TeinteBoutonMail = 'rouge' | 'vert' | 'rouge_clair';
const TEINTES_BOUTON: Record<TeinteBoutonMail, { fond: string; texte: string; filet: string | null }> = {
  rouge: { fond: ROUGE_BOUTON_MAIL, texte: '#ffffff', filet: null },
  vert: { fond: '#2e7d32', texte: '#ffffff', filet: null },
  rouge_clair: { fond: '#fbeceb', texte: ROUGE_BOUTON_MAIL, filet: '#e3a3a1' },
};
export const GRIS_BOUTON_DESACTIVE = '#9aa0a6';
export function boutonMailPleineLargeur(lien: string | null, mot: string, o: { teinte?: TeinteBoutonMail; marge?: string;
  /** 🔴 (06/12/2026) `'100%'` : toute la largeur de la colonne du mail, aussi sur ordinateur (défaut : 480 px au plus). */ largeurMax?: string } = {}): string {
  const police = 'font-family:Arial,Helvetica,sans-serif';
  const t = TEINTES_BOUTON[o.teinte ?? 'rouge'];
  const fond = lien !== null ? t.fond : GRIS_BOUTON_DESACTIVE;
  const texte = lien !== null ? t.texte : '#ffffff';
  const filet = lien !== null && t.filet !== null ? `border:1px solid ${t.filet};` : '';
  const contenu = lien !== null
    ? `<a href="${echapper(lien)}" target="_blank" style="display:block;padding:16px 18px;${police};font-size:17px;line-height:22px;font-weight:bold;color:${texte};text-decoration:none;text-align:center;border-radius:10px;background-color:${fond}">${echapper(mot)}</a>`
    : `<span style="display:block;padding:16px 18px;${police};font-size:17px;line-height:22px;font-weight:bold;color:#ffffff;text-align:center" data-lien-desactive="">${echapper(mot)} (lien désactivé)</span>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:${o.largeurMax ?? '480px'};margin:${o.marge ?? '18px 0 20px'};border-collapse:separate" data-bouton-mail="">`
    + `<tr><td align="center" bgcolor="${fond}" style="background-color:${fond};${filet}border-radius:10px">${contenu}</td></tr></table>`;
}
