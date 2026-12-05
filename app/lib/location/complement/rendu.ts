/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — LE RENDU DES CHAMPS ET LA PAGE DU PROPRIÉTAIRE (Arno, 05/12/2026). MODULE PUR (aucune base). ═══════════════
 *
 * UN SEUL RENDU pour la modale interne (lot 2, `ChampsComplement.tsx`) et la page publique : mêmes classes `cpl-*`, même CSS
 * (`CSS_CHAMPS_COMPLEMENT`, calqué sur les grands champs « loc-ample » du formulaire du bien), mêmes libellés, mêmes listes, mêmes aides.
 *
 * LA PAGE PUBLIQUE N'AFFICHE AUCUNE DONNÉE DE NOTRE BASE, sauf l'adresse du bien, le prénom et le nom du destinataire (pour qu'il reconnaisse
 * sa demande) ; les blocs demandés sont VIDES. Seules exceptions : ce que le propriétaire vient lui-même de taper, renvoyé avec un message
 * quand une valeur est refusée. Aucun script (CSP `script-src 'none'`) : un formulaire HTML ordinaire, lisible sur téléphone.
 */
import { createHash } from 'node:crypto';
import { BLOCS, COMMENTAIRE_MAX, PARTIES_ADRESSE, rubriquesParBloc, type DescripteurChamp } from './catalogue';

export const echapper = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Le message de la page neutre — le même pour un jeton inconnu, expiré, fermé, modifié, ou une limite atteinte. */
export const MESSAGE_NEUTRE = 'Ce lien n’est plus valide. Contactez votre gestionnaire.';

/** Les grands champs du formulaire du bien (« .loc-ample .loc-champ »), les pilules Oui / Non, la pastille des blocs : les mêmes mesures. */
export const CSS_CHAMPS_COMPLEMENT = `
.cpl-bloc{border:1px solid var(--color-svv-line);border-radius:26px;padding:24px 26px;background:var(--color-svv-surface);display:flex;flex-direction:column;gap:18px;margin:0 0 18px}
.cpl-bloc > h2,.cpl-bloc > h3{margin:0;font-size:1.3rem;font-weight:800;display:flex;align-items:center;gap:12px;color:var(--color-svv-ink)}
.cpl-pastille{flex:none;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:1.6em;height:1.6em;padding:0 .3em;border-radius:999px;background:var(--color-svv-ink);color:var(--color-svv-surface);font-size:.95em;font-weight:800;line-height:1}
.cpl-grille{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:18px 22px}
.cpl-champ{display:flex;flex-direction:column;gap:8px;font-size:1rem;font-weight:600;color:var(--color-svv-ink);min-width:0;border:0;margin:0;padding:0}
.cpl-champ > legend{padding:0;margin:0 0 8px;font-weight:600}
.cpl-champ input,.cpl-champ select,.cpl-champ textarea{box-sizing:border-box;width:100%;min-height:58px;font:inherit;font-size:1.1rem;font-weight:400;border-radius:16px;border:2px solid var(--color-svv-line);padding:0 16px;background:var(--color-svv-surface);color:var(--color-svv-ink)}
.cpl-champ textarea{padding:14px 16px;min-height:9rem;resize:vertical;line-height:1.5}
.cpl-champ input:focus,.cpl-champ select:focus,.cpl-champ textarea:focus{border-color:var(--color-svv-ink);outline:none}
.cpl-aide{font-size:.9rem;font-weight:500;color:var(--color-svv-muted)}
.cpl-erreur{color:var(--color-svv-red);font-size:.95rem;font-weight:700;margin:0}
.cpl-champ--erreur input,.cpl-champ--erreur select{border-color:var(--color-svv-red)}
.cpl-pilules{display:flex;flex-wrap:wrap;gap:10px}
.cpl-pilules label{position:relative;display:inline-flex}
.cpl-pilules input{position:absolute;opacity:0;width:1px;height:1px;min-height:0;margin:0}
.cpl-pilules span{display:inline-flex;align-items:center;min-height:54px;padding:0 22px;border-radius:999px;border:2px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);font-weight:700;font-size:1.05rem;cursor:pointer}
.cpl-pilules input:checked + span{background:var(--color-svv-red);border-color:var(--color-svv-red);color:var(--color-svv-surface)}
.cpl-pilules input:focus-visible + span{outline:3px solid var(--color-svv-red);outline-offset:2px}
.cpl-adresse{display:grid;grid-template-columns:1fr;gap:12px}
@media (min-width:640px){ .cpl-adresse{grid-template-columns:2fr 1fr 1.4fr} }
`;

/** Les valeurs déjà tapées par le propriétaire (renvoyées après un refus) et les messages par champ. */
export interface Saisie { valeurs: Readonly<Record<string, string>>; erreurs: Readonly<Record<string, string>> }
const SAISIE_VIDE: Saisie = { valeurs: {}, erreurs: {} };

/** Un champ, en HTML (la même structure que le composant React de la modale). PUR. */
export function champHtml(d: DescripteurChamp, s: Saisie = SAISIE_VIDE): string {
  const val = (nom: string): string => s.valeurs[nom] ?? '';
  const erreur = s.erreurs[d.cle];
  const classe = `cpl-champ${erreur !== undefined ? ' cpl-champ--erreur' : ''}`;
  const aide = d.aide !== undefined ? `<small class="cpl-aide">${echapper(d.aide)}</small>` : '';
  const msg = erreur !== undefined ? `<p class="cpl-erreur" role="alert">${echapper(erreur)}</p>` : '';
  const id = `cpl-${d.cle}`;
  switch (d.type) {
    case 'ouiNon':
      return `<fieldset class="${classe}" data-champ="${d.cle}"><legend>${echapper(d.libelle)}</legend><div class="cpl-pilules">`
        + (d.options ?? []).map((o) => `<label><input type="radio" name="${d.cle}" value="${echapper(o.valeur)}"${val(d.cle) === o.valeur ? ' checked' : ''}><span>${echapper(o.libelle)}</span></label>`).join('')
        + `</div>${aide}${msg}</fieldset>`;
    case 'liste':
      return `<label class="${classe}" for="${id}" data-champ="${d.cle}">${echapper(d.libelle)}<select id="${id}" name="${d.cle}"><option value="">— Choisir —</option>`
        + (d.options ?? []).map((o) => `<option value="${echapper(o.valeur)}"${val(d.cle) === o.valeur ? ' selected' : ''}>${echapper(o.libelle)}</option>`).join('')
        + `</select>${aide}${msg}</label>`;
    case 'adresse':
      return `<fieldset class="${classe}" data-champ="${d.cle}"><legend>${echapper(d.libelle)}</legend><div class="cpl-adresse">`
        + PARTIES_ADRESSE.map((p) => {
          const lib = p === 'voie' ? 'N° et voie' : p === 'codePostal' ? 'Code postal' : 'Commune';
          const extra = p === 'codePostal' ? ' inputmode="numeric" maxlength="5" autocomplete="postal-code"' : p === 'voie' ? ' maxlength="200" autocomplete="street-address"' : ' maxlength="100" autocomplete="address-level2"';
          return `<label class="cpl-champ" for="${id}-${p}">${lib}<input id="${id}-${p}" type="text" name="${d.cle}_${p}" value="${echapper(val(`${d.cle}_${p}`))}"${extra}></label>`;
        }).join('')
        + `</div>${aide}${msg}</fieldset>`;
    default: {
      const type = d.type === 'date' ? 'date' : d.type === 'email' ? 'email' : d.type === 'telephone' ? 'tel' : 'text';
      const extra = d.type === 'entier' ? ' inputmode="numeric" maxlength="2"' : d.type === 'nombre' ? ' inputmode="decimal" maxlength="12"'
        : d.type === 'email' ? ' maxlength="254" autocomplete="email"' : d.type === 'telephone' ? ' maxlength="20" autocomplete="tel"'
        : d.type === 'texte' ? ` maxlength="${d.max ?? 100}"` : '';
      return `<label class="${classe}" for="${id}" data-champ="${d.cle}">${echapper(d.libelle)}<input id="${id}" type="${type}" name="${d.cle}" value="${echapper(val(d.cle))}"${extra}>${aide}${msg}</label>`;
    }
  }
}

const CSS_PAGE = `
:root{--color-svv-red:#a30402;--color-svv-red-soft:#fbeceb;--color-svv-ink:#16202c;--color-svv-muted:#5c6573;--color-svv-line:#e6e8ec;--color-svv-line-strong:#d7dbe1;--color-svv-field:#f3f4f6;--color-svv-surface:#ffffff;--color-svv-bg:#f6f7f9}
@media (prefers-color-scheme:dark){:root{--color-svv-red:#ff6b6b;--color-svv-red-soft:#3a1e21;--color-svv-ink:#e8ebef;--color-svv-muted:#9aa5b3;--color-svv-line:#313c4c;--color-svv-line-strong:#384454;--color-svv-field:#242e3c;--color-svv-surface:#1b232f;--color-svv-bg:#10151c}}
*{box-sizing:border-box}
body{margin:0;background:var(--color-svv-bg);color:var(--color-svv-ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;line-height:1.5}
.cpl-page{max-width:820px;margin:0 auto;padding:20px 16px 48px}
.cpl-entete{display:flex;flex-direction:column;gap:2px;padding:6px 0 18px;margin-bottom:22px;border-bottom:3px solid var(--color-svv-red)}
.cpl-marque{font-size:1.35rem;font-weight:800;letter-spacing:.08em;color:var(--color-svv-red)}
.cpl-service{font-size:.95rem;font-weight:600;color:var(--color-svv-muted)}
.cpl-accueil{font-size:1.05rem;margin:0 0 18px}
.cpl-accueil p{margin:0 0 10px}
.cpl-bien{display:inline-block;font-weight:700}
.cpl-envoyer{display:block;width:100%;min-height:60px;border-radius:16px;border:0;background:var(--color-svv-red);color:#fff;font:inherit;font-size:1.15rem;font-weight:800;cursor:pointer}
.cpl-envoyer:focus-visible{outline:3px solid var(--color-svv-ink);outline-offset:3px}
.cpl-piege{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
.cpl-alerte{border:2px solid var(--color-svv-red);background:var(--color-svv-red-soft);border-radius:14px;padding:12px 16px;font-weight:700;margin:0 0 18px}
.cpl-pied{margin-top:28px;font-size:.9rem;color:var(--color-svv-muted)}
.cpl-pied form{display:inline}
.cpl-lien-bouton{background:none;border:0;padding:0;font:inherit;color:inherit;text-decoration:underline;cursor:pointer}
.cpl-neutre{font-size:1.15rem;font-weight:700;margin:24px 0}
${CSS_CHAMPS_COMPLEMENT}`;

/** L'empreinte du seul bloc de style : la CSP l'autorise lui seul (aucun autre style, aucun script). */
const HASH_CSS = createHash('sha256').update(CSS_PAGE, 'utf8').digest('base64');
export const CSP_PUBLIQUE = `default-src 'none'; style-src 'sha256-${HASH_CSS}'; img-src 'none'; script-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`;

/** Les en-têtes de toute réponse de la page publique (formulaire, merci, page neutre). */
export function entetesPublics(): Record<string, string> {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store, max-age=0',
    Pragma: 'no-cache',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': CSP_PUBLIQUE,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  };
}

function page(titre: string, corps: string): string {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`
    + `<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer"><title>${echapper(titre)}</title>`
    + `<style>${CSS_PAGE}</style></head><body><main class="cpl-page"><header class="cpl-entete"><span class="cpl-marque">CRITERIMMO</span>`
    + `<span class="cpl-service">Service Gestion</span></header>${corps}</main></body></html>`;
}

export function pageNeutre(): string {
  return page('Lien non valide', `<p class="cpl-neutre">${echapper(MESSAGE_NEUTRE)}</p>`);
}

export interface DonneesFormulaire {
  adresse: string | null; prenom: string | null; nom: string; champs: readonly string[];
  /** l'adresse du formulaire (la page elle-même) et de l'arrêt des rappels */
  action: string; actionArret: string;
  csrf: string;
  saisie?: Saisie; commentaire?: string;
  /** un message en tête (valeur refusée, page trop ancienne) */
  alerte?: string | null;
}

/** La page du propriétaire : accueil, blocs demandés VIDES, « Commentaires » toujours présent et vide, « Envoyer mes informations ». PUR. */
export function pageFormulaire(d: DonneesFormulaire): string {
  const qui = [d.prenom, d.nom].filter((x): x is string => x !== null && x.trim() !== '').join(' ');
  const blocs = rubriquesParBloc(d.champs);
  const numero = (i: number): string => `<span class="cpl-pastille" aria-hidden="true">${i + 1}</span>`;
  const accueil = `<section class="cpl-accueil"><p>Bonjour ${echapper(qui)},</p>`
    + (d.adresse !== null ? `<p>Pour tenir à jour le dossier du bien situé <span class="cpl-bien">${echapper(d.adresse)}</span>, nous vous remercions de bien vouloir compléter les informations ci-dessous.</p>`
      : '<p>Pour tenir à jour votre dossier, nous vous remercions de bien vouloir compléter les informations ci-dessous.</p>')
    + '<p>Remplissez ce que vous connaissez : une rubrique laissée vide n’est pas un problème. Nous restons à votre disposition pour toute question.</p></section>';
  const corpsBlocs = blocs.map((b, i) => `<section class="cpl-bloc" data-bloc="${b.bloc}"><h2>${numero(i)}${echapper(b.titre)}</h2><div class="cpl-grille">`
    + b.champs.map((c) => champHtml(c, d.saisie)).join('') + '</div></section>').join('');
  const commentaire = `<section class="cpl-bloc" data-bloc="commentaires"><h2>${numero(blocs.length)}Commentaires</h2>`
    + `<label class="cpl-champ" for="cpl-commentaire">Un mot pour votre gestionnaire (facultatif)<textarea id="cpl-commentaire" name="commentaire" maxlength="${COMMENTAIRE_MAX}">${echapper(d.commentaire ?? '')}</textarea></label></section>`;
  const piege = '<div class="cpl-piege" aria-hidden="true"><label>Site web<input type="text" name="site_web" tabindex="-1" autocomplete="off"></label></div>';
  const alerte = d.alerte ? `<p class="cpl-alerte" role="alert">${echapper(d.alerte)}</p>` : '';
  const pied = `<footer class="cpl-pied"><form method="post" action="${echapper(d.actionArret)}"><input type="hidden" name="csrf" value="${echapper(d.csrf)}">`
    + '<button type="submit" class="cpl-lien-bouton">Ne plus recevoir ces rappels</button></form></footer>';
  return page('Compléter votre dossier', `${alerte}${accueil}<form method="post" action="${echapper(d.action)}" novalidate>`
    + `<input type="hidden" name="csrf" value="${echapper(d.csrf)}">${piege}${corpsBlocs}${commentaire}`
    + '<button type="submit" class="cpl-envoyer">Envoyer mes informations</button></form>' + pied);
}

export function pageMerci(): string {
  return page('Merci', '<section class="cpl-accueil"><p class="cpl-neutre">Merci, vos informations ont bien été transmises.</p>'
    + '<p>Votre gestionnaire les reprend dans votre dossier. Un accusé de réception vous est envoyé par e-mail. Nous restons à votre disposition pour toute question.</p></section>');
}

export function pageArret(d: { action: string; csrf: string }): string {
  return page('Ne plus recevoir ces rappels', '<section class="cpl-accueil"><p>Vous ne souhaitez plus recevoir de rappel pour cette demande ?</p>'
    + '<p>Votre gestionnaire en sera prévenu.</p></section>'
    + `<form method="post" action="${echapper(d.action)}"><input type="hidden" name="csrf" value="${echapper(d.csrf)}">`
    + '<button type="submit" class="cpl-envoyer">Ne plus recevoir ces rappels</button></form>');
}

export function pageArretFait(): string {
  return page('Rappels arrêtés', '<p class="cpl-neutre">C’est noté : vous ne recevrez plus de rappel pour cette demande.</p>'
    + '<p>Votre gestionnaire en est prévenu et reste à votre disposition.</p>');
}

/** Pour les épreuves : les titres des blocs connus (aucun titre ne doit venir d'ailleurs). */
export const TITRES_BLOCS = BLOCS.map((b) => b.titre);
