/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — LE RENDU DES CHAMPS ET LA PAGE DU PROPRIÉTAIRE (Arno, 05/12/2026). MODULE PUR (aucune base). ═══════════════
 *
 * UN SEUL RENDU pour la modale interne (lot 2, `ChampsComplement.tsx`) et la page publique : mêmes classes `cpl-*`, même CSS
 * (`CSS_CHAMPS_COMPLEMENT`, calqué sur les grands champs « loc-ample » du formulaire du bien), mêmes libellés, mêmes listes, mêmes aides.
 *
 * LA PAGE PUBLIQUE N'AFFICHE AUCUNE DONNÉE DE NOTRE BASE, sauf l'adresse du bien, le prénom et le nom du destinataire (pour qu'il reconnaisse
 * sa demande) ; les blocs demandés sont VIDES. Seules exceptions : ce que le propriétaire vient lui-même de taper, renvoyé avec un message
 * quand une valeur est refusée. Un formulaire HTML ordinaire, lisible sur téléphone ; deux petits scripts à nous seulement (auto-complétion
 * d'adresse, claviers), autorisés par leur empreinte (CSP).
 */
import { createHash } from 'node:crypto';
import { BLOCS, COMMENTAIRE_MAX, intituleAdresse, LIBELLE_AUCUN_EQUIPEMENT, LIBELLE_PAS_DE_DIGICODE, libellePage, lireCleAnnexe,
  morceauxLibelle, PARTIES_ADRESSE, rangees, rubriquesParBloc, SUFFIXE_AUCUN, type DescripteurChamp } from './catalogue';
import { CSS_CHAMPS_COMPLEMENT, echapper, salutation } from './style';
import { aidePreRemplie } from './ecartAgo';
import { ACCEPT_PIECE, AIDE_PIECE, CLE_PIECE_DECOMPTE, clesAvecPiece, libellePiece, PREFIXE_CHAMP_PIECE } from './pieces';
import { avecBascule, clavierDuChamp, CSS_CLAVIERS, MOTS_PAVE, TOUCHES_PAVE, type Clavier } from '../claviers';
import { ETAGE_MAX, ETAGE_MIN } from '../pasChamp';
import { ETAGE_RDC, caseJeConfirme, motifConfirmationPage, MOTS_CONFIRMATION, questionConfirmation, sorteConfirmation, SUFFIXE_CONFIRME } from '../saisiesAConfirmer';
export { CSS_CHAMPS_COMPLEMENT, echapper };

/** Le message de la page neutre — le même pour un jeton inconnu ou modifié, une page publique hors service (rien n'est révélé du jeton). */
export const MESSAGE_NEUTRE = 'Ce lien n’est plus valide. Contactez votre gestionnaire.';
/**
 * 🔴 (Arno, 14/12/2026, (B)) « lien expiré ou déjà utilisé : page claire en français (« Ce lien n'est plus valide… contactez votre gestionnaire »), jamais
 * une erreur technique » — la même page pour tous les cas (rien n'est révélé du jeton), avec ce qu'il faut savoir.
 * 🔴🔴 (Arno, 17/12/2026) « il ne faudrait pas de durée limite de vie du lien » : plus aucun lien n'expire (574), et un lien qui a servi a sa page — l'aide ne
 * dit plus « Il a expiré, ou il a déjà servi » (CE QU'IL Y AVAIT, en tête de cette phrase).
 */
export const AIDE_NEUTRE = 'Pour transmettre des informations, votre gestionnaire peut vous envoyer un nouveau lien.';
/**
 * 🔴🔴 (Arno, 15/12/2026) « Il faut un message de validation d'envoi et non un message d'erreur, sauf s'il s'agit d'une vraie erreur ; dans ce cas il faut le
 * dire clairement, indiquer que les informations n'ont pas pu être transmises au service gestion et de nous contacter ou demander un nouveau lien. »
 * L'aide de la page neutre ne dit plus « si vous avez déjà envoyé vos informations, elles nous sont bien parvenues » : le 14/12, elle l'a dit à un
 * propriétaire dont la réponse n'avait PAS été enregistrée. Un lien qui a servi a désormais SA page (`pageDejaRecu`), avec la date de réception.
 */
export const MESSAGE_MERCI = 'Merci, vos informations ont bien été transmises au service gestion.';
/** 🔴🔴 (Arno, 15/12/2026) le message d'un VRAI échec, mot pour mot (suivi des coordonnées de la gestion). */
export const MESSAGE_ECHEC_ENVOI = 'Vos informations n’ont pas pu être transmises au service gestion. Réessayez dans quelques minutes, ou contactez-nous';
export const MESSAGE_SAISIES_CONSERVEES = 'Vos saisies sont conservées ci-dessous.';
export const MESSAGE_FICHIERS_A_REJOINDRE = 'Joignez de nouveau vos fichiers avant de renvoyer (un navigateur ne les garde pas).';
export const MESSAGE_LIMITE = 'Trop de tentatives sur ce lien en peu de temps : réessayez dans quelques minutes.';
/**
 * 🔴🔴 (Arno, 17/12/2026) LE LIEN QUI A SERVI, mot pour mot : « Merci, vos informations nous ont bien été transmises le JJ/MM/AAAA. Pour toute modification,
 * écrivez à gestion@criterimmo.fr. » — la date de l'envoi (heure de Paris) ; l'adresse : celle des coordonnées de la gestion (Location › Paramètres
 * « Complément propriétaire », 561), à défaut celle de la gestion. Aucune donnée du bien. CE QU'IL Y AVAIT : « Merci, vos informations ont bien été transmises
 * au service gestion. », « Elles nous sont parvenues le … à … », « Ce lien a déjà servi : il n’est plus valide pour un nouvel envoi. »
 */
export const MESSAGE_DEJA_TRANSMIS = 'Merci, vos informations nous ont bien été transmises';
export const PHRASE_MODIFICATION = 'Pour toute modification, écrivez à';
/**
 * 🔴🔴 (Arno, 15/12/2026) UN LIEN FERMÉ AUTREMENT QUE PAR LA RÉPONSE DU PROPRIÉTAIRE n'est pas « déjà utilisé » : il a SA page, qui dit pourquoi —
 * la demande fermée par le service gestion, ou un lien plus récent envoyé (une relance). Le 14/12 à 22h11:20, un envoi sur un lien que la minuterie venait de
 * fermer a reçu « Ce lien n'est plus valide », et personne n'a été prévenu.
 * 🔴🔴 (Arno, 17/12/2026) la demande fermée par l'agence sans envoi du propriétaire, mot pour mot : « Cette demande n'est plus active. Pour nous transmettre
 * des informations, écrivez à gestion@criterimmo.fr. » — plus jamais le mot « close », plus de date, aucune donnée du bien. CE QU'IL Y AVAIT : « Cette demande
 * est close : il n’y a plus d’informations à transmettre avec ce lien. Elle a été close le … »
 */
export const MESSAGE_DEMANDE_INACTIVE = 'Cette demande n’est plus active.';
export const PHRASE_TRANSMETTRE = 'Pour nous transmettre des informations, écrivez à';
/** L'adresse dite au propriétaire quand la base n'en donne aucune : la boîte de la gestion. */
export const ADRESSE_GESTION_DEFAUT = 'gestion@criterimmo.fr';
// 🔴🔴 (Arno, 17/12/2026) PLUS DE PAGE « LIEN REMPLACÉ » : à une relance, les liens des mails précédents restent ouverts ; la première réponse, par l'un d'eux,
// les ferme tous (575). CE QU'IL Y AVAIT : « Ce lien a été remplacé par un lien plus récent : utilisez celui de notre dernier message. »
/** 🔴🔴 (Arno, 15/12/2026) « indiquer que les informations n'ont pas pu être transmises au service gestion » — un envoi sur un lien fermé. */
export const MESSAGE_NON_TRANSMISES = 'Vos informations n’ont pas pu être transmises au service gestion';

/** Les valeurs déjà tapées par le propriétaire (renvoyées après un refus) et les messages par champ. */
export interface Saisie { valeurs: Readonly<Record<string, string>>; erreurs: Readonly<Record<string, string>> }
const SAISIE_VIDE: Saisie = { valeurs: {}, erreurs: {} };

/** Un champ, en HTML (la même structure que le composant React de la modale). PUR. */
/** Un intitulé en HTML, « ordinaire » en ROUGE. PUR. */
export const libelleHtml = (libelle: string): string => morceauxLibelle(libelle).map((m) => (m.rouge ? `<span class="cpl-ordinaire">${echapper(m.texte)}</span>` : echapper(m.texte))).join('');

export function champHtml(d: DescripteurChamp, s: Saisie = SAISIE_VIDE, o: { relais?: string; preRemplie?: string } = {}): string {
  const val = (nom: string): string => s.valeurs[nom] ?? '';
  const erreur = s.erreurs[d.cle];
  const classe = `cpl-champ${erreur !== undefined ? ' cpl-champ--erreur' : ''}`;
  // 🔴🔴 (Arno, 15/12/2026) une date d'AGO PRÉ-REMPLIE (la date enregistrée), tant que le champ la montre encore : le dire sous le champ
  const connue = o.preRemplie !== undefined && val(d.cle) === o.preRemplie ? aidePreRemplie(d.cle) : null;
  const aide = (d.aide !== undefined ? `<small class="cpl-aide">${echapper(d.aide)}</small>` : '')
    + (connue !== null ? `<small class="cpl-aide cpl-aide--connue" data-pre-remplie="${d.cle}">${echapper(connue)}</small>` : '');
  const msg = erreur !== undefined ? `<p class="cpl-erreur" role="alert">${echapper(erreur)}</p>` : '';
  const id = `cpl-${d.cle}`;
  // 🔴 (Arno, 05/12/2026) l'intitulé dans SON élément (alignement des champs côte à côte), « ordinaire » en ROUGE, « (si concerné) » sur la page
  const libelle = `<span class="cpl-libelle" id="${id}-libelle">${libelleHtml(libellePage(d))}</span>`;
  switch (d.type) {
    case 'ouiNon':
      // un GROUPE relié à son intitulé (et non plus un fieldset : sa légende ne s'aligne pas avec les champs voisins)
      return `<div class="${classe}" role="group" aria-labelledby="${id}-libelle" data-champ="${d.cle}">${libelle}<div class="cpl-pilules">`
        + (d.options ?? []).map((o) => `<label><input type="radio" name="${d.cle}" value="${echapper(o.valeur)}"${val(d.cle) === o.valeur ? ' checked' : ''}><span>${echapper(o.libelle)}</span></label>`).join('')
        + `</div>${aide}${msg}</div>`;
    case 'liste':
      return `<label class="${classe}" for="${id}" data-champ="${d.cle}">${libelle}<select id="${id}" name="${d.cle}"><option value="">— Choisir —</option>`
        + (d.options ?? []).map((o) => `<option value="${echapper(o.valeur)}"${val(d.cle) === o.valeur ? ' selected' : ''}>${echapper(o.libelle)}</option>`).join('')
        + `</select>${aide}${msg}</label>`;
    case 'equipements': {
      // 🔴🔴 (Arno, 14/12/2026) « Le logement comporte-t-il des équipements à entretenir […] ? », avec cases et « Aucun » (une case = un nom à elle)
      const nomAucun = `${d.cle}${SUFFIXE_AUCUN}`;
      return `<div class="${classe} cpl-champ--equipements" role="group" aria-labelledby="${id}-libelle" data-champ="${d.cle}">${libelle}<div class="cpl-pilules cpl-cases">`
        + (d.options ?? []).map((o) => `<label><input type="checkbox" name="${d.cle}_${echapper(o.valeur)}" value="1"${val(`${d.cle}_${o.valeur}`) === '1' ? ' checked' : ''}><span>${echapper(o.libelle)}</span></label>`).join('')
        + `<label class="cpl-cases-aucun"><input type="checkbox" name="${nomAucun}" value="1"${val(nomAucun) === '1' ? ' checked' : ''}><span>${echapper(LIBELLE_AUCUN_EQUIPEMENT)}</span></label>`
        + `</div>${aide}${msg}</div>`;
    }
    case 'adresse': {
      // 🔴🔴 (Arno, 05/12/2026) l'AUTO-COMPLÉTION obligatoire : on cherche, on CHOISIT une suggestion de la Base Adresse Nationale (par notre relais) ;
      // les trois parties et la signature du choix partent en champs cachés ; une saisie libre ne part pas. L'intitulé ROUGE dit de quelle adresse il s'agit.
      const choisie = val(`${d.cle}_signature`) !== '' ? [val(`${d.cle}_voie`), [val(`${d.cle}_codePostal`), val(`${d.cle}_commune`)].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '';
      return `<fieldset class="${classe} cpl-champ--adresse" data-champ="${d.cle}" data-adresse-auto${o.relais !== undefined ? ` data-relais="${echapper(o.relais)}"` : ''}>`
        // une annexe : son bloc porte déjà l'intitulé rouge (jamais deux fois)
        + `<legend>${lireCleAnnexe(d.cle) === null ? `<span class="cpl-intitule-adresse" data-intitule-adresse><span aria-hidden="true">◆ </span>${echapper(intituleAdresse(d.cle))}</span>` : ''}`
        + `<span class="cpl-libelle-adresse">${echapper(d.libelle)}</span></legend>`
        + `<div class="cab-enveloppe"><input id="${id}" class="cp-saisie cpl-adresse-saisie" type="text" autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list"`
        + ` aria-label="Rechercher l’adresse" placeholder="ex. 12 rue de la Paix, 75002 Paris" maxlength="120" value="${echapper(choisie)}"><ul class="cab-liste" role="listbox" hidden></ul></div>`
        + `<p class="cpl-adresse-choix" aria-live="polite">${choisie !== '' ? `Adresse retenue : ${echapper(choisie)}` : ''}</p>`
        + PARTIES_ADRESSE.map((p) => `<input type="hidden" name="${d.cle}_${p}" data-partie="${p}" value="${echapper(val(`${d.cle}_${p}`))}">`).join('')
        + `<input type="hidden" name="${d.cle}_signature" data-partie="signature" value="${echapper(val(`${d.cle}_signature`))}">`
        + `${aide}${msg}</fieldset>`;
    }
    default: {
      const type = d.type === 'date' ? 'date' : d.type === 'email' ? 'email' : d.type === 'telephone' ? 'tel' : 'text';
      const extra = d.type === 'entier' ? ' maxlength="2"' : d.type === 'nombre' ? ' maxlength="12"'
        : d.type === 'email' ? ' maxlength="254" autocomplete="email"' : d.type === 'telephone' ? ' maxlength="20" autocomplete="tel"'
        : d.type === 'texte' || d.type === 'digicode' ? ` maxlength="${d.max ?? 100}"`
          // 🔴🔴 (Arno, 15/12/2026) la date de clôture des comptes : « JJ/MM »
          : d.type === 'jourMois' ? ' maxlength="5" placeholder="ex. 31/12" autocomplete="off"' : '';
      // 🔴🔴 (Arno, 05/12/2026) l'étage et le digicode : une valeur inhabituelle se CONFIRME (modale du script ; sans script, la case « Je confirme »)
      const sorte = sorteConfirmation(d.cle);
      // 🔴🔴 (Arno, 15/12/2026) une date pré-remplie porte sa valeur connue : la fenêtre des pièces manquantes ne compte pas une date que le propriétaire n'a pas saisie
      const connueAttr = o.preRemplie !== undefined ? ` data-pre-remplie-valeur="${echapper(o.preRemplie)}"` : '';
      const saisie = saisieClavierHtml(clavierDuChamp(d.cle, d.type), `<input id="${id}" type="${type}" name="${d.cle}" value="${echapper(val(d.cle))}"${extra}${connueAttr}${sorte !== null ? ` data-confirmer="${sorte}"` : ''}`);
      const nomConf = `${d.cle}${SUFFIXE_CONFIRME}`;
      const confirmation = sorte === null ? ''
        : erreur !== undefined && erreur === motifConfirmationPage(sorte, val(d.cle))
          ? `<label class="cpl-confirme"><input type="checkbox" name="${nomConf}" value="1" data-confirme-pour="${id}"> ${echapper(caseJeConfirme(sorte, val(d.cle)))}</label>`
          : `<input type="hidden" name="${nomConf}" value="${val(nomConf) === '1' ? '1' : ''}" data-confirme-pour="${id}">`;
      // la case est HORS du libellé du champ (un clic sur elle ne doit pas donner le focus au champ)
      // 🔴 (Arno, 05/12/2026) l'étage : le bouton rapide « RDC », à côté du champ (sans passer par le clavier)
      const ligne = sorte === 'etage' ? `<span class="cpl-etage-ligne">${saisie}<button type="button" class="cpl-rdc" data-rdc-pour="${id}" aria-label="Rez-de-chaussée">${ETAGE_RDC}</button></span>` : saisie;
      const champ = `<label class="${classe}" for="${id}" data-champ="${d.cle}">${libelle}${ligne}${aide}${msg}</label>${confirmation}`;
      // 🔴🔴 (Arno, 14/12/2026) le digicode d'UNE entrée : le code, OU la case « Pas de digicode » (hors du libellé du champ)
      if (d.type !== 'digicode') return champ;
      const nomAucun = `${d.cle}${SUFFIXE_AUCUN}`;
      return `<div class="cpl-digicode-entree" data-digicode-entree="${d.cle}">${champ}<label class="cpl-aucun"><input type="checkbox" name="${nomAucun}" value="1"`
        + `${val(nomAucun) === '1' ? ' checked' : ''}> <span>${echapper(LIBELLE_PAS_DE_DIGICODE)}</span></label></div>`;
    }
  }
}

/**
 * 🔴🔴 (Arno, 05/12/2026) le clavier adapté : `inputmode` (chiffres, décimal, téléphone) ; notre pavé « 0-9 + A-F » (`data-clavier="pave"`) ; le bouton
 * « ABC / 123 » DANS le champ (visible sur écran tactile seulement). `debut` : l'`<input` sans son `>`. PUR.
 */
export function saisieClavierHtml(clavier: Clavier | null, debut: string): string {
  if (clavier === null) return `${debut}>`;
  const mode = clavier === 'pave' ? ' autocapitalize="characters" autocomplete="off"' : ` inputmode="${clavier}"`;
  const champ = `${debut}${mode} data-clavier="${clavier}">`;
  if (!avecBascule(clavier)) return `<span class="clv-saisie">${champ}</span>`;
  const annonce = clavier === 'pave' ? MOTS_PAVE.abcAnnonce : MOTS_PAVE.versLettres;
  return `<span class="clv-saisie clv-saisie--bascule">${champ}<button type="button" class="clv-bascule" aria-label="${annonce}" title="${annonce}" data-bascule="lettres">ABC</button></span>`;
}

/** 🔴🔴 (Arno, 05/12/2026) LA MODALE DE CONFIRMATION (étage, digicode), une fois par page, cachée ; le script y écrit la question (textContent). PUR. */
export function confirmationHtml(): string {
  return '<div class="cpl-conf-voile" data-confirmation hidden><div class="cpl-conf" role="alertdialog" aria-modal="true" aria-labelledby="cpl-conf-titre" aria-describedby="cpl-conf-texte">'
    + '<h2 id="cpl-conf-titre" class="cpl-conf-titre">Vérifiez cette information</h2><p id="cpl-conf-texte" class="cpl-conf-texte" data-conf-texte></p>'
    + `<div class="cpl-conf-actions"><button type="button" class="cpl-conf-bouton" data-conf-modifier>${MOTS_CONFIRMATION.modifier}</button>`
    + `<button type="button" class="cpl-conf-bouton cpl-conf-bouton--confirmer" data-conf-confirmer>${MOTS_CONFIRMATION.confirmer}</button></div></div></div>`;
}

/**
 * 🔴🔴 (Arno, 15/12/2026, après-midi) LA FENÊTRE DES PIÈCES MANQUANTES, une fois par page, cachée : « une modale s'affiche avec un message d'alerte qui lui indique
 * les pièces jointes manquantes (uniquement celles dont il vient de saisir une date et dont il n'a pas joint la pièce jointe) ; dans cette modale il peut soit
 * revenir en arrière pour corriger les oublis ou valider l'envoi sans les pièces jointes manquantes ». Le script y écrit la liste (textContent). PUR.
 * 🔴🔴 (Arno, 15/12/2026, soir) « Revenir compléter » est le bouton PRINCIPAL (rouge plein, focus d'office), « Envoyer sans ces pièces » le secondaire
 * (contour) ; libellés et gestes inchangés. L'ordre des boutons dans la page ne change pas (le script et le clavier non plus) : la classe
 * `cpl-conf-actions--principal-d-abord` pose le premier à la place du principal de la confirmation existante (à droite ; en tête sous 480 px).
 */
export const MOTS_PIECES_MANQUANTES = { titre: 'Pièces jointes manquantes', texte: 'Vous avez indiqué une information sans joindre le document qui va avec :',
  revenir: 'Revenir compléter', envoyer: 'Envoyer sans ces pièces' } as const;
export function piecesManquantesHtml(): string {
  return '<div class="cpl-conf-voile" data-pieces-manquantes hidden><div class="cpl-conf" role="alertdialog" aria-modal="true" aria-labelledby="cpl-pm-titre" aria-describedby="cpl-pm-texte">'
    + `<h2 id="cpl-pm-titre" class="cpl-conf-titre">${echapper(MOTS_PIECES_MANQUANTES.titre)}</h2><p id="cpl-pm-texte" class="cpl-conf-texte">${echapper(MOTS_PIECES_MANQUANTES.texte)}</p>`
    + '<ul class="cpl-manquants" data-pm-liste></ul>'
    + `<div class="cpl-conf-actions cpl-conf-actions--principal-d-abord"><button type="button" class="cpl-conf-bouton cpl-conf-bouton--principal" data-pm-revenir>${echapper(MOTS_PIECES_MANQUANTES.revenir)}</button>`
    + `<button type="button" class="cpl-conf-bouton" data-pm-envoyer>${echapper(MOTS_PIECES_MANQUANTES.envoyer)}</button></div></div></div>`;
}

/** NOTRE pavé « 0-9 + A-F », une fois par page, caché tant qu'aucun champ ne l'ouvre (écran tactile). PUR. */
export function paveHtml(): string {
  const t = (attr: string, classe: string, annonce: string | null, texte: string): string =>
    `<button type="button" class="clv-touche${classe}"${annonce !== null ? ` aria-label="${annonce}"` : ''} ${attr}>${texte}</button>`;
  return `<div class="clv-pave" role="group" aria-label="${MOTS_PAVE.groupe}" data-pave hidden><div class="clv-pave-grille">`
    + TOUCHES_PAVE.map((x) => t(`data-touche="${x}"`, /[A-F]/.test(x) ? ' clv-touche--lettre' : '', null, x)).join('')
    + t('data-touche-abc', ' clv-touche--action', MOTS_PAVE.abcAnnonce, MOTS_PAVE.abc)
    + t('data-touche-effacer', ' clv-touche--action clv-touche--effacer', MOTS_PAVE.effacerAnnonce, `<span aria-hidden="true">⌫ </span>${MOTS_PAVE.effacer}`)
    + t('data-touche-ok', ' clv-touche--action clv-touche--ok', MOTS_PAVE.okAnnonce, MOTS_PAVE.ok)
    + '</div></div>';
}

const CSS_PAGE = `
:root{--color-svv-red:#a30402;--color-svv-red-soft:#fbeceb;--color-svv-ink:#16202c;--color-svv-muted:#5c6573;--color-svv-line:#e6e8ec;--color-svv-line-strong:#d7dbe1;--color-svv-field:#f3f4f6;--color-svv-surface:#ffffff;--color-svv-bg:#f6f7f9;--color-svv-complementaire:#2f6f1f;--color-svv-complementaire-soft:#eef7e6}
@media (prefers-color-scheme:dark){:root{--color-svv-red:#ff6b6b;--color-svv-red-soft:#3a1e21;--color-svv-ink:#e8ebef;--color-svv-muted:#9aa5b3;--color-svv-line:#313c4c;--color-svv-line-strong:#384454;--color-svv-field:#242e3c;--color-svv-surface:#1b232f;--color-svv-bg:#10151c;--color-svv-complementaire:#9fd67a;--color-svv-complementaire-soft:#1d2a12}}
*{box-sizing:border-box}
body{margin:0;background:var(--color-svv-bg);color:var(--color-svv-ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;line-height:1.5}
.cpl-page{max-width:820px;margin:0 auto;padding:20px 16px 48px}
.cpl-entete{display:flex;flex-direction:column;gap:2px;padding:6px 0 18px;margin-bottom:22px;border-bottom:3px solid var(--color-svv-red)}
.cpl-marque{font-size:1.35rem;font-weight:800;letter-spacing:.08em;color:var(--color-svv-red)}
.cpl-service{font-size:.95rem;font-weight:600;color:var(--color-svv-muted)}
.cpl-accueil{font-size:1.05rem;margin:0 0 18px}
.cpl-accueil p{margin:0 0 10px}
.cpl-bien{font-weight:700}
.cpl-envoyer{display:block;width:100%;min-height:60px;border-radius:16px;border:0;background:var(--color-svv-red);color:#fff;font:inherit;font-size:1.15rem;font-weight:800;cursor:pointer}
.cpl-envoyer:focus-visible{outline:3px solid var(--color-svv-ink);outline-offset:3px}
.cpl-piege{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
.cpl-alerte{border:2px solid var(--color-svv-red);background:var(--color-svv-red-soft);border-radius:14px;padding:12px 16px;font-weight:700;margin:0 0 18px}
.cpl-alerte p{margin:0}.cpl-alerte p+p{margin-top:8px;font-weight:600}.cpl-alerte a,.cpl-accueil a{color:inherit;text-decoration:underline;overflow-wrap:anywhere}
.cpl-alerte a[data-contact-telephone],.cpl-accueil a[data-contact-telephone]{white-space:nowrap}
.cpl-pied{margin-top:28px;font-size:.9rem;color:var(--color-svv-muted)}
.cpl-pied form{display:inline}
.cpl-lien-bouton{background:none;border:0;padding:0;font:inherit;color:inherit;text-decoration:underline;cursor:pointer}
.cpl-neutre{font-size:1.15rem;font-weight:700;margin:24px 0}
.cpl-neutre-aide{margin:0 0 24px;color:var(--color-svv-muted);line-height:1.5}
.cpl-manquants{margin:0 0 12px;padding-left:1.3em;font-weight:700}
.cpl-manquants li{margin:2px 0}
.cpl-arret-actions{display:flex;flex-direction:column;gap:12px}
.cpl-bouton-lien{display:flex;align-items:center;justify-content:center;text-decoration:none;text-align:center;box-sizing:border-box}
.cpl-envoyer--second{background:var(--color-svv-surface);color:var(--color-svv-ink);border:2px solid var(--color-svv-line-strong)}
.cab-enveloppe{position:relative;display:block}
.cab-liste{position:absolute;z-index:40;left:0;right:0;top:100%;margin:.15rem 0 0;padding:.2rem;list-style:none;max-height:15rem;overflow:auto;border:1px solid var(--color-svv-line);border-radius:.5rem;background:var(--color-svv-surface);box-shadow:0 6px 18px rgba(0,0,0,.18)}
.cab-prop{display:block;width:100%;min-height:44px;padding:.45rem .6rem;border:0;border-radius:.35rem;background:none;text-align:left;font:inherit;font-size:1rem;color:var(--color-svv-ink);cursor:pointer}
.cab-prop:hover,.cab-prop:focus-visible{background:var(--color-svv-field);outline:none}
.cab-vide{padding:.45rem .6rem;color:var(--color-svv-muted)}
.cpl-adresse-choix{margin:0;font-size:.95rem;font-weight:700;color:var(--color-svv-ink)}
.cpl-etage-ligne{display:flex;align-items:center;gap:8px;min-width:0}
.cpl-etage-ligne > .clv-saisie,.cpl-etage-ligne > input{flex:1 1 auto;min-width:0}
.cpl-rdc{flex:0 0 auto;min-height:44px;min-width:64px;padding:0 12px;border-radius:12px;border:2px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-weight:800;letter-spacing:.04em;cursor:pointer}
.cpl-rdc:focus-visible{outline:3px solid var(--color-svv-red);outline-offset:2px}
.cpl-confirme{display:flex;align-items:center;gap:10px;margin:-6px 0 14px;min-height:44px;font-weight:700;color:var(--color-svv-ink)}
.cpl-confirme input{width:22px;height:22px;accent-color:var(--color-svv-red)}
.cpl-conf-voile{position:fixed;inset:0;z-index:2147483100;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px}
.cpl-conf-voile[hidden]{display:none}
.cpl-conf{width:min(480px,100%);background:var(--color-svv-surface);color:var(--color-svv-ink);border:2px solid var(--color-svv-red);border-radius:18px;padding:20px;box-shadow:0 24px 48px rgba(0,0,0,.3)}
.cpl-conf-titre{margin:0 0 10px;font-size:1.2rem;font-weight:800;color:var(--color-svv-red)}
.cpl-conf-texte{margin:0 0 18px;font-size:1.05rem;line-height:1.45;overflow-wrap:anywhere}
.cpl-conf-actions{display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end}
.cpl-conf-bouton{min-height:48px;padding:10px 18px;border-radius:12px;border:2px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-weight:800;cursor:pointer}
.cpl-conf-bouton--confirmer,.cpl-conf-bouton--principal{background:var(--color-svv-red);border-color:var(--color-svv-red);color:#fff}
.cpl-conf-bouton:focus-visible{outline:3px solid var(--color-svv-ink);outline-offset:2px}
@media (max-width:480px){.cpl-conf-actions{flex-direction:column-reverse}.cpl-conf-bouton{width:100%}}
.cpl-conf-actions.cpl-conf-actions--principal-d-abord{flex-direction:row-reverse;justify-content:flex-start}
@media (max-width:480px){.cpl-conf-actions.cpl-conf-actions--principal-d-abord{flex-direction:column}}
${CSS_CHAMPS_COMPLEMENT}
${CSS_CLAVIERS}
.cpl-grille > .cpl-piece{grid-column:1/-1}
.cpl-piece input[type="file"]{min-height:58px;padding:14px 16px;line-height:1.4;background:var(--color-svv-field);border-style:dashed;cursor:pointer}
.cpl-piece input[type="file"]::file-selector-button{margin-right:12px;min-height:40px;padding:6px 14px;border-radius:10px;border:2px solid var(--color-svv-line-strong);background:var(--color-svv-surface);color:var(--color-svv-ink);font:inherit;font-weight:600;cursor:pointer}`;

/**
 * 🔴🔴 LE SEUL SCRIPT DE LA PAGE (Arno, 05/12/2026) : l'auto-complétion d'adresse. Écrit ici, en ligne, autorisé par SON empreinte (CSP) ; il n'appelle
 * que NOTRE relais (`connect-src 'self'`), jamais un domaine tiers ; il n'écrit que dans les champs de son bloc (textContent, jamais du HTML).
 */
export const SCRIPT_ADRESSE = `(function(){
var blocs=document.querySelectorAll('[data-adresse-auto]');
Array.prototype.forEach.call(blocs,function(f){
var relais=f.getAttribute('data-relais');var saisie=f.querySelector('.cpl-adresse-saisie');var liste=f.querySelector('.cab-liste');var choix=f.querySelector('.cpl-adresse-choix');
if(!relais||!saisie||!liste)return;
var h={};Array.prototype.forEach.call(f.querySelectorAll('[data-partie]'),function(x){h[x.getAttribute('data-partie')]=x;});
var minuterie=null,demande=0;
function fermer(){liste.hidden=true;liste.textContent='';saisie.setAttribute('aria-expanded','false');}
function vider(){['voie','codePostal','commune','signature'].forEach(function(k){if(h[k])h[k].value='';});if(choix)choix.textContent='';}
function afficher(s){liste.textContent='';
if(!s.length){var v=document.createElement('li');v.className='cab-vide';v.textContent='Aucune adresse trouvée.';liste.appendChild(v);}
s.forEach(function(a){var li=document.createElement('li');var b=document.createElement('button');b.type='button';b.className='cab-prop';b.textContent=a.libelle;
b.addEventListener('click',function(){h.voie.value=a.voie;h.codePostal.value=a.codePostal;h.commune.value=a.commune;h.signature.value=a.signature;saisie.value=a.libelle;
if(choix)choix.textContent='Adresse retenue : '+a.libelle;fermer();});li.appendChild(b);liste.appendChild(li);});
liste.hidden=false;saisie.setAttribute('aria-expanded','true');}
saisie.addEventListener('input',function(){vider();clearTimeout(minuterie);var q=saisie.value.trim();if(q.length<3||q.length>120){fermer();return;}
minuterie=setTimeout(function(){var n=++demande;
fetch(relais+'?q='+encodeURIComponent(q),{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'})
.then(function(r){return r.ok?r.json():{suggestions:[]};}).then(function(d){if(n===demande)afficher((d&&d.suggestions)||[]);}).catch(fermer);},250);});
saisie.addEventListener('keydown',function(e){if(e.key==='Escape')fermer();});
});})();`;

/**
 * 🔴🔴 LE SCRIPT DES CLAVIERS (Arno, 05/12/2026) : écrit ici, sans bibliothèque, autorisé par SON empreinte (CSP). Il bascule « ABC / 123 » et mène
 * NOTRE pavé (écran tactile seulement) ; chaque touche pose la valeur comme une frappe (le formulaire l'envoie comme une saisie clavier). Aucun style
 * en ligne : seulement des classes et l'attribut `hidden`.
 */
export const SCRIPT_CLAVIERS = `(function(){
var tactile=!!(window.matchMedia&&window.matchMedia('(pointer: coarse)').matches);
var pave=document.querySelector('[data-pave]');var actif=null;
function garder(e){e.preventDefault();}
function lettres(el){return el.getAttribute('data-lettres')==='1';}
function fermer(){if(!pave)return;pave.hidden=true;actif=null;document.documentElement.classList.remove('clv-pave-ouvert');}
function ouvrir(el){if(!pave)return;actif=el;pave.hidden=false;document.documentElement.classList.add('clv-pave-ouvert');
(window.requestAnimationFrame?window.requestAnimationFrame.bind(window):function(f){setTimeout(f,0);})(function(){if(el.scrollIntoView)el.scrollIntoView({block:'center',behavior:'smooth'});});}
function poser(el,v,c){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));try{el.setSelectionRange(c,c);}catch(x){}}
function basculer(el,b){var vers=!lettres(el);el.setAttribute('data-lettres',vers?'1':'0');
el.setAttribute('inputmode',vers?'text':el.getAttribute('data-clavier-normal'));
b.textContent=vers?'123':'ABC';b.setAttribute('data-bascule',vers?'chiffres':'lettres');
var a=vers?'${MOTS_PAVE.versChiffres}':(el.getAttribute('data-clavier')==='pave'?'${MOTS_PAVE.abcAnnonce}':'${MOTS_PAVE.versLettres}');b.setAttribute('aria-label',a);b.setAttribute('title',a);
if(vers)fermer();el.blur();el.focus();}
Array.prototype.forEach.call(document.querySelectorAll('input[data-clavier]'),function(el){
var c=el.getAttribute('data-clavier');var normal=c==='pave'?(tactile?'none':'text'):c;el.setAttribute('data-clavier-normal',normal);
if(c==='pave'&&tactile)el.setAttribute('inputmode','none');
var b=el.parentNode.querySelector('[data-bascule]');
if(b){b.addEventListener('pointerdown',garder);b.addEventListener('mousedown',garder);b.addEventListener('click',function(){basculer(el,b);});}
if(c==='pave'){el.addEventListener('focus',function(){if(tactile&&!lettres(el))ouvrir(el);});
el.addEventListener('click',function(){if(tactile&&!lettres(el)&&actif!==el)ouvrir(el);});}});
if(pave){
Array.prototype.forEach.call(pave.querySelectorAll('button'),function(t){t.addEventListener('pointerdown',garder);t.addEventListener('mousedown',garder);});
pave.addEventListener('click',function(e){var t=e.target&&e.target.closest?e.target.closest('button'):null;if(!t||!actif)return;var el=actif;var v=el.value;
var d=el.selectionStart==null?v.length:el.selectionStart;var f=el.selectionEnd==null?d:el.selectionEnd;
if(t.hasAttribute('data-touche')){var k=t.getAttribute('data-touche');var n=v.slice(0,d)+k+v.slice(f);if(el.maxLength>0&&n.length>el.maxLength)return;poser(el,n,d+k.length);}
else if(t.hasAttribute('data-touche-effacer')){if(f>d)poser(el,v.slice(0,d)+v.slice(f),d);else if(d>0)poser(el,v.slice(0,d-1)+v.slice(d),d-1);}
else if(t.hasAttribute('data-touche-ok')){fermer();el.blur();}
else if(t.hasAttribute('data-touche-abc')){var b=el.parentNode.querySelector('[data-bascule]');if(b)basculer(el,b);}});
pave.addEventListener('keydown',function(e){if(e.key==='Escape')fermer();});
function dehors(e){if(pave.hidden||!actif)return;var t=e.target;if(pave.contains(t)||actif.parentNode.contains(t))return;fermer();}
document.addEventListener('pointerdown',dehors,true);document.addEventListener('focusin',dehors,true);}
})();`;

/**
 * 🔴🔴 LE SCRIPT DES CONFIRMATIONS (Arno, 05/12/2026) : à l'envoi, un étage qui n'est ni un nombre de −5 à 60 ni « RDC », un digicode sans aucun chiffre ouvrent
 * la modale « Modifier » / « Confirmer » (la même règle que le serveur, `saisiesAConfirmer.ts`). « Confirmer » pose l'indicateur et renvoie le formulaire ;
 * « Modifier » rend la main au champ. Le serveur refuse de toute façon une valeur non confirmée. Écrit ici, autorisé par SON empreinte (CSP) ; textContent seulement.
 */
export const SCRIPT_CONFIRMATIONS = `(function(){
var voile=document.querySelector('[data-confirmation]');if(!voile)return;
var texte=voile.querySelector('[data-conf-texte]');var bModifier=voile.querySelector('[data-conf-modifier]');var bConfirmer=voile.querySelector('[data-conf-confirmer]');
var Q={etage:${JSON.stringify(questionConfirmation('etage', '%V%'))},digicode:${JSON.stringify(questionConfirmation('digicode', '%V%'))}};
var encours=null;
function inhabituel(s,v){var t=v.replace(/^\\s+|\\s+$/g,'');if(t==='')return false;
if(s==='etage'){if(/^rdc$/i.test(t)||/^rez/i.test(t))return false;if(!/^-?\\d+$/.test(t))return true;var n=Number(t);return n<${ETAGE_MIN}||n>${ETAGE_MAX};}
var c=t.replace(/\\s+/g,'');return /[A-Za-z\\u00C0-\\u024F]/.test(c)&&!/\\d/.test(c);}
function marque(el){return document.querySelector('[data-confirme-pour="'+el.id+'"]');}
function confirme(m){return !!m&&(m.type==='checkbox'?m.checked:m.value==='1');}
function fermer(){voile.hidden=true;var e=encours;encours=null;return e;}
Array.prototype.forEach.call(document.querySelectorAll('input[data-confirmer]'),function(el){el.addEventListener('input',function(){var m=marque(el);if(m&&m.type==='hidden')m.value='';});});
Array.prototype.forEach.call(document.querySelectorAll('form'),function(f){f.addEventListener('submit',function(e){
var champs=f.querySelectorAll('input[data-confirmer]');for(var i=0;i<champs.length;i++){var el=champs[i];var s=el.getAttribute('data-confirmer');
if(inhabituel(s,el.value)&&!confirme(marque(el))){e.preventDefault();encours={champ:el,form:f};var v=el.value.replace(/^\\s+|\\s+$/g,'');if(s==='digicode')v=v.replace(/\\s+/g,'');
texte.textContent=Q[s].replace('%V%',v);voile.hidden=false;bModifier.focus();return;}}});});
Array.prototype.forEach.call(document.querySelectorAll('[data-rdc-pour]'),function(b){b.addEventListener('click',function(){var el=document.getElementById(b.getAttribute('data-rdc-pour'));
if(!el)return;el.value='${ETAGE_RDC}';el.dispatchEvent(new Event('input',{bubbles:true}));});});
bModifier.addEventListener('click',function(){var e=fermer();if(e)e.champ.focus();});
bConfirmer.addEventListener('click',function(){var e=fermer();if(!e)return;var m=marque(e.champ);if(m){if(m.type==='checkbox')m.checked=true;else m.value='1';}
if(e.form.requestSubmit)e.form.requestSubmit();else e.form.submit();});
voile.addEventListener('keydown',function(e){if(e.key==='Escape'){var x=fermer();if(x)x.champ.focus();}
if(e.key==='Tab'){var a=document.activeElement;if(e.shiftKey&&a===bModifier){e.preventDefault();bConfirmer.focus();}else if(!e.shiftKey&&a===bConfirmer){e.preventDefault();bModifier.focus();}}});
})();`;

/**
 * 🔴🔴 LE SCRIPT DES PIÈCES MANQUANTES (Arno, 15/12/2026, après-midi) : à l'envoi (après celui des confirmations : s'il a arrêté l'envoi, rien), chaque champ
 * « fichier » resté vide dont l'information a été SAISIE — une valeur, qui n'est pas la date connue pré-remplie laissée telle quelle (sauf le décompte dont la
 * date de clôture est remplie) — ouvre la fenêtre avec la liste de ces pièces seulement. « Revenir compléter » rend la main (rien n'est perdu) ; « Envoyer sans
 * ces pièces » renvoie le formulaire. Le serveur accepte l'envoi sans elles. Écrit ici, autorisé par SON empreinte (CSP) ; textContent seulement.
 */
export const SCRIPT_PIECES = `(function(){
var voile=document.querySelector('[data-pieces-manquantes]');if(!voile)return;
var liste=voile.querySelector('[data-pm-liste]');var bRevenir=voile.querySelector('[data-pm-revenir]');var bEnvoyer=voile.querySelector('[data-pm-envoyer]');
var encours=null;var accepte=false;
function val(f,n){var el=f.querySelector('[name="'+n+'"]');return el?el.value.replace(/^\s+|\s+$/g,''):'';}
function saisie(f,cle){var el=f.querySelector('[name="'+cle+'"]');if(!el)return false;var v=el.value.replace(/^\s+|\s+$/g,'');if(v==='')return false;
var connue=el.getAttribute('data-pre-remplie-valeur');if(connue===null||v!==connue)return true;return cle==='decompteAgo'&&val(f,'decompteCloture')!=='';}
function manquantes(f){var r=[];Array.prototype.forEach.call(f.querySelectorAll('[data-piece]'),function(l){var i=l.querySelector('input[type="file"]');
if(!i||(i.files&&i.files.length>0))return;if(saisie(f,l.getAttribute('data-piece')))r.push({nom:l.getAttribute('data-piece-nom')||'',champ:i});});return r;}
function fermer(){voile.hidden=true;var e=encours;encours=null;return e;}
Array.prototype.forEach.call(document.querySelectorAll('form'),function(f){f.addEventListener('submit',function(e){
if(e.defaultPrevented||accepte)return;var m=manquantes(f);if(m.length===0)return;e.preventDefault();encours={form:f,premier:m[0].champ};liste.textContent='';
m.forEach(function(x){var li=document.createElement('li');li.textContent=x.nom;liste.appendChild(li);});voile.hidden=false;bRevenir.focus();});});
bRevenir.addEventListener('click',function(){var e=fermer();if(e&&e.premier)e.premier.focus();});
bEnvoyer.addEventListener('click',function(){var e=fermer();if(!e)return;accepte=true;if(e.form.requestSubmit)e.form.requestSubmit();else e.form.submit();});
voile.addEventListener('keydown',function(e){if(e.key==='Escape'){var x=fermer();if(x&&x.premier)x.premier.focus();}
if(e.key==='Tab'){var a=document.activeElement;if(e.shiftKey&&a===bRevenir){e.preventDefault();bEnvoyer.focus();}else if(!e.shiftKey&&a===bEnvoyer){e.preventDefault();bRevenir.focus();}}});
})();`;

/** Les empreintes du seul bloc de style et du seul script : la CSP n'autorise qu'eux (aucun autre style, aucun autre script, aucun domaine tiers). */
const HASH_CSS = createHash('sha256').update(CSS_PAGE, 'utf8').digest('base64');
const HASH_SCRIPT = createHash('sha256').update(SCRIPT_ADRESSE, 'utf8').digest('base64');
const HASH_SCRIPT_CLAVIERS = createHash('sha256').update(SCRIPT_CLAVIERS, 'utf8').digest('base64');
const HASH_SCRIPT_CONFIRMATIONS = createHash('sha256').update(SCRIPT_CONFIRMATIONS, 'utf8').digest('base64');
const HASH_SCRIPT_PIECES = createHash('sha256').update(SCRIPT_PIECES, 'utf8').digest('base64');
// 🔴 (05/12/2026) les mêmes directives qu'avant ; seule l'empreinte de NOTRE script des claviers s'ajoute (aucun script tiers, rien d'« unsafe »)
export const CSP_PUBLIQUE = `default-src 'none'; style-src 'sha256-${HASH_CSS}'; img-src 'none'; script-src 'sha256-${HASH_SCRIPT}' 'sha256-${HASH_SCRIPT_CLAVIERS}' 'sha256-${HASH_SCRIPT_CONFIRMATIONS}' 'sha256-${HASH_SCRIPT_PIECES}'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`;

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
    + `<span class="cpl-service">Service Gestion</span></header>${corps}</main>${corps.includes('data-clavier="pave"') ? paveHtml() : ''}`
    + `${corps.includes('data-confirmer=') ? confirmationHtml() : ''}${corps.includes('data-piece=') ? piecesManquantesHtml() : ''}`
    + `${corps.includes('data-adresse-auto') ? `<script>${SCRIPT_ADRESSE}</script>` : ''}${corps.includes('data-bascule=') ? `<script>${SCRIPT_CLAVIERS}</script>` : ''}`
    + `${corps.includes('data-confirmer=') ? `<script>${SCRIPT_CONFIRMATIONS}</script>` : ''}${corps.includes('data-piece=') ? `<script>${SCRIPT_PIECES}</script>` : ''}</body></html>`;
}

export function pageNeutre(): string {
  return page('Lien non valide', `<p class="cpl-neutre">${echapper(MESSAGE_NEUTRE)}</p><p class="cpl-neutre-aide">${echapper(AIDE_NEUTRE)}</p>`);
}

export interface DonneesFormulaire {
  adresse: string | null; prenom: string | null; nom: string; civilite?: string | null; champs: readonly string[];
  /** 🔴 (05/12/2026) la famille du bien : l'intitulé de son encart (« Logement loué », « Local loué », « Parking loué ») */
  famille?: 'logement' | 'local' | 'parking' | null;
  /** l'adresse du formulaire (la page elle-même) et de l'arrêt des rappels */
  action: string; actionArret: string;
  csrf: string;
  saisie?: Saisie; commentaire?: string;
  /** 🔴🔴 (Arno, 15/12/2026) les dates d'AGO connues de la copropriété, pré-remplies (une saisie du propriétaire, même vidée, l'emporte) */
  preRemplies?: Readonly<Record<string, string>> | null;
  /** 🔴🔴 (Arno, 15/12/2026, après-midi) le bien identifié (type, étage, lot, porte, annexes, locataire en place), après l'adresse */
  bien?: string | null;
  /** un message en tête (valeur refusée, page trop ancienne) */
  alerte?: string | null;
  /** 🔴 (Arno, 14/12/2026) les pièces jointes sont en service (la 559) : un champ « fichier » sous chaque information qui en accepte une */
  pieces?: boolean;
  /** 🔴🔴 (Arno, 15/12/2026) un VRAI échec d'envoi : le message et les coordonnées de la gestion, en tête ; les saisies sont rendues dans les champs */
  echec?: { contact: { telephone: string | null; email: string | null } | null; fichiers: boolean } | null;
}

/**
 * La page du propriétaire : accueil, blocs demandés VIDES (🔴🔴 15/12/2026 : sauf les dates d'AGO CONNUES de la copropriété, pré-remplies), « Commentaires »
 * toujours présent et vide, « Envoyer mes informations ». PUR.
 */
/**
 * Une grille de champs, en rangées (DPE, PNO, construction : chacune sur sa ligne). PUR.
 * 🔴 (Arno, 14/12/2026) `apres` : ce qui suit un champ (le champ « fichier » de son information), sur toute la largeur — après la RANGÉE entière pour un
 * champ en rangée (la paire de la taxe foncière garde son montant et son année côte à côte).
 */
function grilleHtml(champs: readonly DescripteurChamp[], champ: (c: DescripteurChamp) => string, apres: (c: DescripteurChamp) => string = () => ''): string {
  return '<div class="cpl-grille">' + rangees(champs).map((r) => (r.rangee === null ? r.champs.map((c) => champ(c) + apres(c)).join('')
    : `<div class="cpl-rangee" data-rangee="${r.rangee}">${r.titre !== null ? `<p class="cpl-rangee-titre">${echapper(r.titre)}</p>` : ''}<div class="cpl-rangee-champs">${r.champs.map(champ).join('')}</div></div>${r.champs.map(apres).join('')}`)).join('') + '</div>';
}

/**
 * 🔴🔴 (Arno, 14/12/2026) LE CHAMP « FICHIER » D'UNE INFORMATION (la dernière AGO, la taxe foncière, la PNO, un entretien) : facultatif, plusieurs fichiers,
 * PDF / JPG / PNG, 20 Mo au plus chacun — dit sous le champ ; un refus dit en rouge, en clair. Rien d'autre que l'information demandée. PUR.
 */
export function pieceHtml(cle: string, s: Saisie = SAISIE_VIDE): string {
  const libelle = libellePiece(cle);
  if (libelle === null) return '';
  const nom = `${PREFIXE_CHAMP_PIECE}${cle}`;
  const erreur = s.erreurs[nom];
  const id = `cpl-${nom}`;
  return `<label class="cpl-champ cpl-piece${erreur !== undefined ? ' cpl-champ--erreur' : ''}" for="${id}" data-piece="${echapper(cle)}" data-piece-nom="${echapper(libelle)}">`
    // 🔴 (Arno, 14/12/2026) le décompte de charges : le document EST la demande (« un espace pour télécharger le document ») — jamais dit « facultatif »
    + `<span class="cpl-libelle">${echapper(libelle)}${cle === CLE_PIECE_DECOMPTE ? '' : ' (facultatif)'}</span>`
    + `<input id="${id}" type="file" name="${nom}" accept="${ACCEPT_PIECE}" multiple><small class="cpl-aide">${echapper(AIDE_PIECE)}</small>`
    + (erreur !== undefined ? `<p class="cpl-erreur" role="alert">${echapper(erreur)}</p>` : '') + '</label>';
}


/** 🔴🔴 (Arno, 05/12/2026) le texte de la page du propriétaire, exactement. */
export const TEXTE_INCITATIF = 'Un dossier complet nous permet de gérer votre bien plus vite et plus sereinement : moins d’échanges, et des démarches traitées sans délai (assurances, copropriété, diagnostics, mise en location). Merci de renseigner chacune des rubriques ci-dessous. Si une information vous manque, précisez-le simplement dans le champ « Commentaires ». Nous restons à votre disposition pour toute question.';

export function pageFormulaire(d: DonneesFormulaire): string {
  const blocs = rubriquesParBloc(d.champs, d.famille ?? null);
  const numero = (i: number): string => `<span class="cpl-pastille" aria-hidden="true">${i + 1}</span>`;
  const accueil = `<section class="cpl-accueil"><p>${echapper(salutation(d))}</p>`
    + (d.adresse !== null ? `<p>Pour tenir à jour le dossier du bien situé <span class="cpl-bien">${echapper(d.adresse)}</span>${d.bien ? ` <span class="cpl-bien-detail" data-bien-detail>(${echapper(d.bien)})</span>` : ''}, nous vous remercions de bien vouloir compléter les informations ci-dessous.</p>`
      : '<p>Pour tenir à jour votre dossier, nous vous remercions de bien vouloir compléter les informations ci-dessous.</p>')
    // 🔴🔴 (Arno, 05/12/2026) le texte INCITATIF, exactement (les champs restent facultatifs techniquement : rien ne bloque l'envoi)
    + `<p>${echapper(TEXTE_INCITATIF)}</p></section>`;
  // 🔴🔴 (Arno, 15/12/2026) « si on a déjà la date de la dernière AGO, on peut la laisser afficher pour rappeler au propriétaire de quelle AGO on parle (par
  //    contre si on n'a pas cette date, il faut laisser le champ sans date saisie » : les dates CONNUES pré-remplies ; ce que le propriétaire a saisi l'emporte
  const saisie: Saisie | undefined = d.preRemplies ? { valeurs: { ...d.preRemplies, ...(d.saisie?.valeurs ?? {}) }, erreurs: d.saisie?.erreurs ?? {} } : d.saisie;
  const champ = (c: DescripteurChamp): string => champHtml(c, saisie, { relais: `${d.action}/adresse`, ...(d.preRemplies?.[c.cle] !== undefined ? { preRemplie: d.preRemplies[c.cle] } : {}) });
  // 🔴 (Arno, 14/12/2026) le champ « fichier » de chaque information qui en accepte un — seulement quand les pièces sont en service (la 559)
  const avecPieces = d.pieces === true && clesAvecPiece(d.champs).length > 0;
  const apres = (c: DescripteurChamp): string => (avecPieces && d.champs.includes(c.cle) ? pieceHtml(c.cle, d.saisie) : '');
  // 🔴 (Arno, 05/12/2026) chaque ANNEXE est un bloc à part, titré par son intitulé ROUGE ; DPE, PNO, époque et chauffage chacun sur LEUR ligne (rangées)
  // 🔴🔴 (Arno, 14/12/2026) le bloc « Demande de décompte de charges annuelle » : DISTINCT de tous les autres (son fond, son cadre, son icône, son badge)
  const corpsBlocs = blocs.map((b, i) => `<section class="cpl-bloc${b.bloc === 'decompte' ? ' cpl-bloc--complementaire' : ''}" data-bloc="${b.groupe}">`
    + (b.intitule !== null ? `<h2>${numero(i)}<span class="cpl-intitule-bloc" data-intitule-annexe><span aria-hidden="true">◆ </span>${echapper(b.intitule)}</span></h2>` : `<h2>${numero(i)}${echapper(b.titre)}</h2>`)
    // 🔴🔴 (Arno, 15/12/2026, après-midi) « Supprimer le cartouche vert [« Information complémentaire — hors fiche du bien »], c'est une note interne » : plus
    //    sur la page du propriétaire (le bloc garde son fond et son cadre) ; il reste sur l'écran Compléments et le sélecteur de l'agence
    // 🔴 (Arno, 05/12/2026) l'encart unique du bien : ses sous-groupes discrets (situation, description et surfaces, copropriété)
    + (b.sousGroupes ?? [{ bloc: b.bloc, titre: '', champs: b.champs }]).map((g) => (b.sousGroupes !== undefined
      ? `<div class="cpl-sous-groupe" data-sous-groupe="${g.bloc}"><p class="cpl-sous-groupe-titre">${echapper(g.titre)}</p>${grilleHtml(g.champs, champ, apres)}</div>` : grilleHtml(g.champs, champ, apres))).join('')
    + '</section>').join('');
  const commentaire = `<section class="cpl-bloc" data-bloc="commentaires"><h2>${numero(blocs.length)}Commentaires</h2>`
    + `<label class="cpl-champ" for="cpl-commentaire">Un mot pour votre gestionnaire (facultatif)<textarea id="cpl-commentaire" name="commentaire" maxlength="${COMMENTAIRE_MAX}">${echapper(d.commentaire ?? '')}</textarea></label></section>`;
  const piege = '<div class="cpl-piege" aria-hidden="true"><label>Site web<input type="text" name="site_web" tabindex="-1" autocomplete="off"></label></div>';
  const alerte = d.echec ? alerteEchecHtml(d.echec.contact, { saisiesConservees: true, fichiers: d.echec.fichiers })
    : d.alerte ? `<p class="cpl-alerte" role="alert">${echapper(d.alerte)}</p>` : '';
  const pied = `<footer class="cpl-pied"><form method="post" action="${echapper(d.actionArret)}"><input type="hidden" name="csrf" value="${echapper(d.csrf)}">`
    + '<button type="submit" class="cpl-lien-bouton">Ne plus recevoir ces rappels</button></form></footer>';
  return page('Compléter votre dossier', `${alerte}${accueil}<form method="post" action="${echapper(d.action)}" novalidate${avecPieces ? ' enctype="multipart/form-data"' : ''}>`
    + `<input type="hidden" name="csrf" value="${echapper(d.csrf)}">${piege}${corpsBlocs}${commentaire}`
    + '<button type="submit" class="cpl-envoyer">Envoyer mes informations</button></form>' + pied);
}

export function pageMerci(): string {
  return page('Merci', `<section class="cpl-accueil" data-envoi-recu><p class="cpl-neutre">${echapper(MESSAGE_MERCI)}</p>`
    + '<p>Votre gestionnaire les reprend dans votre dossier. Un accusé de réception vous est envoyé par e-mail. Nous restons à votre disposition pour toute question.</p></section>');
}

/** La date d'une réception, à Paris : « le 14/12/2026 à 22h15 ». PUR. */
export function dateReception(d: Date): string {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d)) p[x.type] = x.value;
  return `le ${p.day}/${p.month}/${p.year} à ${p.hour}h${p.minute}`;
}

/** Le téléphone de la gestion, cliquable (« tel: » sans espaces). PUR. */
const lienTelephone = (t: string): string => `<a href="tel:${echapper(t.replace(/[^\d+]/g, ''))}" data-contact-telephone>${echapper(t)}</a>`;

/** Les coordonnées de la gestion, cliquables (téléphone, e-mail) ; aucune : « votre gestionnaire ». PUR. */
export function contactHtml(c: { telephone: string | null; email: string | null } | null): string {
  const morceaux: string[] = [];
  if (c?.telephone) morceaux.push(lienTelephone(c.telephone));
  if (c?.email) morceaux.push(`<a href="mailto:${echapper(c.email)}" data-contact-email>${echapper(c.email)}</a>`);
  return morceaux.length === 0 ? 'votre gestionnaire' : morceaux.join(' — ');
}

/** Le jour d'une date, à Paris : « 17/12/2026 » (JJ/MM/AAAA). PUR. */
export function jourParis(d: Date): string {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(d)) p[x.type] = x.value;
  return `${p.day}/${p.month}/${p.year}`;
}

/** 🔴🔴 (Arno, 17/12/2026) l'adresse où écrire, cliquable : celle des coordonnées de la gestion (561), à défaut la boîte de la gestion. PUR. */
export function lienEmailGestion(c: { telephone: string | null; email: string | null } | null): string {
  const e = c?.email?.trim() || ADRESSE_GESTION_DEFAUT;
  return `<a href="mailto:${echapper(e)}" data-contact-email>${echapper(e)}</a>`;
}

/**
 * 🔴🔴 (Arno, 17/12/2026, soir) LE TÉLÉPHONE DE LA GESTION REMIS sur les pages d'un lien qui a servi et d'une demande qui n'est plus active (et sur celle d'un
 * envoi non transmis, qui dit la même chose) — s'il est renseigné dans Location › Paramètres › Complément propriétaire : « écrivez à gestion@criterimmo.fr ou
 * appelez le 01 23 45 67 89 ». Vide : l'adresse seule. CE QU'IL Y AVAIT (17/12, après-midi) : l'adresse seule, toujours. PUR.
 */
export const MOT_OU_APPELEZ = 'ou appelez le';
export function coordonneesGestion(c: { telephone: string | null; email: string | null } | null): string {
  const t = c?.telephone?.trim() ?? '';
  return t === '' ? lienEmailGestion(c) : `${lienEmailGestion(c)} ${echapper(MOT_OU_APPELEZ)} ${lienTelephone(t)}`;
}

/**
 * 🔴🔴 (Arno, 15/12/2026) LE LIEN QUI A DÉJÀ SERVI — la confirmation, même quand le propriétaire recharge la page ou rouvre le lien du mail : la réponse est
 * en base (le jeton ne se ferme qu'avec elle), et sa date. 🔴🔴 (Arno, 17/12/2026) ses mots : « Merci, vos informations nous ont bien été transmises le
 * JJ/MM/AAAA. Pour toute modification, écrivez à gestion@criterimmo.fr. » — dès l'envoi, le lien ne permet plus aucune modification ; « ou appelez le … »
 * quand le téléphone de la gestion est renseigné (`coordonneesGestion`). PUR.
 */
export function pageDejaRecu(recuLe: Date | null, contact: { telephone: string | null; email: string | null } | null): string {
  return page('Merci', `<section class="cpl-accueil" data-deja-recu><p class="cpl-neutre">${echapper(`${MESSAGE_DEJA_TRANSMIS}${recuLe !== null ? ` le ${jourParis(recuLe)}` : ''}.`)}</p>`
    + `<p>${echapper(PHRASE_MODIFICATION)} ${coordonneesGestion(contact)}.</p></section>`);
}

/** 🔴🔴 (Arno, 15/12/2026) trop de tentatives en peu de temps : ce n'est pas une erreur du lien — réessayer. PUR. */
export function pageLimite(contact: { telephone: string | null; email: string | null } | null): string {
  return page('Réessayez dans quelques minutes', `<section class="cpl-accueil" data-limite><p class="cpl-neutre">${echapper(MESSAGE_LIMITE)}</p>`
    + `<p>Si cela continue, contactez ${contactHtml(contact)}.</p></section>`);
}

/**
 * 🔴🔴 (Arno, 15/12/2026) la demande fermée (arrêtée, classée ou complétée par le service gestion) : le lien ne reçoit plus rien. 🔴🔴 (Arno, 17/12/2026) ses
 * mots : « Cette demande n'est plus active. Pour nous transmettre des informations, écrivez à gestion@criterimmo.fr. » — sans date, sans le mot « close » ;
 * « ou appelez le … » quand le téléphone de la gestion est renseigné (`coordonneesGestion`). PUR.
 */
export function pageDemandeInactive(contact: { telephone: string | null; email: string | null } | null): string {
  return page('Demande inactive', `<section class="cpl-accueil" data-demande-inactive><p class="cpl-neutre">${echapper(MESSAGE_DEMANDE_INACTIVE)}</p>`
    + `<p>${echapper(PHRASE_TRANSMETTRE)} ${coordonneesGestion(contact)}.</p></section>`);
}

/**
 * 🔴🔴 (Arno, 15/12/2026) UN ENVOI SUR UN LIEN FERMÉ — la demande fermée par l'agence : la réponse N'EST PAS enregistrée. Le dire clairement, avec la raison et
 * quoi faire. L'échec est journalisé et signalé à gestion@ (`pagePublique`). 🔴🔴 (Arno, 17/12/2026) « cette demande n’est plus active », et l'adresse où écrire —
 * plus jamais « close », sans date ; plus de lien expiré (574), plus de lien remplacé (575) ; « ou appelez le … » quand le téléphone de la gestion est
 * renseigné (`coordonneesGestion`). PUR.
 */
export function pageNonTransmise(contact: { telephone: string | null; email: string | null } | null): string {
  return page('Envoi non transmis', `<div class="cpl-alerte" role="alert" data-non-transmise="demande-inactive"><p>${echapper(`${MESSAGE_NON_TRANSMISES} : cette demande n’est plus active.`)}</p>`
    + `<p>${echapper(PHRASE_TRANSMETTRE)} ${coordonneesGestion(contact)}.</p></div>`);
}

/** Le bloc d'un VRAI échec d'envoi, en tête du formulaire rendu avec les saisies (ou seul, quand le formulaire ne peut pas être rendu). PUR. */
export function alerteEchecHtml(contact: { telephone: string | null; email: string | null } | null, o: { saisiesConservees: boolean; fichiers: boolean }): string {
  return `<div class="cpl-alerte" role="alert" data-echec-envoi><p>${echapper(MESSAGE_ECHEC_ENVOI)} : ${contactHtml(contact)}.</p>`
    + (o.saisiesConservees ? `<p>${echapper(MESSAGE_SAISIES_CONSERVEES)}${o.fichiers ? ` ${echapper(MESSAGE_FICHIERS_A_REJOINDRE)}` : ''}</p>` : '') + '</div>';
}

/** 🔴🔴 (Arno, 15/12/2026) un échec quand le formulaire ne peut pas être rendu (le lien n'a pas pu être relu) : le message, seul. PUR. */
export function pageEchec(contact: { telephone: string | null; email: string | null } | null): string {
  return page('Envoi impossible', alerteEchecHtml(contact, { saisiesConservees: false, fichiers: false }));
}

/**
 * 🔴🔴 (Arno, 05/12/2026) « NE PLUS RECEVOIR CES RAPPELS » : le lien du mail n'arrête RIEN (les antivirus de messagerie ouvrent les liens) ; cette page demande la
 * confirmation, par un bouton (POST, CSRF). S'il manque encore des informations : leurs intitulés seulement, la phrase d'Arno, et « Compléter mon dossier
 * maintenant » (la page de saisie). Aucune donnée de notre base, sauf la salutation et l'adresse du bien. PUR.
 */
export const PHRASE_DOSSIER_COMPLET = 'Un dossier complet nous permet de gérer votre bien plus vite et plus sereinement.';
export const MOT_CONFIRMER_ARRET = 'Confirmer l’arrêt des rappels';
export const MOT_COMPLETER_DOSSIER = 'Compléter mon dossier maintenant';
export function pageArret(d: { action: string; csrf: string; lienSaisie?: string | null; manquants?: readonly string[];
  salutation?: { prenom: string | null; nom: string; civilite?: string | null } | null; adresse?: string | null; bien?: string | null }): string {
  const manquants = d.manquants ?? [];
  const accueil = '<section class="cpl-accueil">'
    + (d.salutation ? `<p>${echapper(salutation(d.salutation))}</p>` : '')
    + `<p>Vous ne souhaitez plus recevoir de rappel pour ${d.adresse ? `le bien situé <span class="cpl-bien">${echapper(d.adresse)}</span>${d.bien ? ` <span class="cpl-bien-detail" data-bien-detail>(${echapper(d.bien)})</span>` : ''}` : 'cette demande'} ?</p>`
    + (manquants.length > 0 ? `<p>Il nous manque encore les informations suivantes :</p><ul class="cpl-manquants" data-manquants>${manquants.map((m) => `<li>${echapper(m)}</li>`).join('')}</ul>`
      + `<p>${echapper(PHRASE_DOSSIER_COMPLET)}</p>` : '')
    + '<p>Votre gestionnaire sera prévenu de votre choix.</p></section>';
  const completer = manquants.length > 0 && d.lienSaisie ? `<a class="cpl-envoyer cpl-bouton-lien" href="${echapper(d.lienSaisie)}" data-completer-dossier>${MOT_COMPLETER_DOSSIER}</a>` : '';
  return page('Ne plus recevoir ces rappels', accueil + '<div class="cpl-arret-actions">' + completer
    + `<form method="post" action="${echapper(d.action)}"><input type="hidden" name="csrf" value="${echapper(d.csrf)}">`
    + `<button type="submit" class="${completer !== '' ? 'cpl-envoyer cpl-envoyer--second' : 'cpl-envoyer'}" data-confirmer-arret>${MOT_CONFIRMER_ARRET}</button></form></div>`);
}

export function pageArretFait(d: { lienSaisie?: string | null } = {}): string {
  return page('Rappels arrêtés', '<section class="cpl-accueil"><p class="cpl-neutre">Vous ne recevrez plus de rappels.</p>'
    + `<p>Vous pouvez toujours compléter votre dossier${d.lienSaisie ? ` avec <a href="${echapper(d.lienSaisie)}" data-lien-saisie>ce lien</a>` : ' avec le lien reçu'}, ou nous contacter.</p></section>`);
}

/** Pour les épreuves : les titres des blocs connus (aucun titre ne doit venir d'ailleurs). */
export const TITRES_BLOCS = BLOCS.map((b) => b.titre);
