/**
 * ══ 🔴🔴 LES ÉCHECS D'ENVOI DE LA PAGE DU PROPRIÉTAIRE, SIGNALÉS À GESTION@ (Arno, 15/12/2026) — module PUR ══════════════════════════════════════════
 * « dans ce cas il faut le dire clairement, indiquer que les informations n'ont pas pu être transmises au service gestion […] ; l'échec est journalisé et
 * signalé à gestion@ ». La page publique écrit chaque échec au journal de la demande (« envoi » / « echec_… », migration 561) ; le code INTERNE
 * (`echecsEnvoiRepo.ts`, juste après l'échec puis à chaque passe de la minuterie) en fait UN mail à gestion@ par demande, une seule fois par échec.
 * Ce mail ne contient aucune saisie du propriétaire : la cause, l'heure, le bien, et le lien vers la demande.
 */
import { echapper } from './style';
import type { EchecEnvoi } from './pagePublique';

/** La cause d'un échec, dite à la gestion (jamais au propriétaire : lui lit le message d'échec et les coordonnées). */
export const LIBELLE_ECHEC: Record<EchecEnvoi, string> = {
  echec_forme: 'l’envoi n’a pas pu être lu par le serveur',
  echec_origine: 'l’envoi ne venait pas de la page du formulaire (contrôle de l’origine)',
  echec_champ: 'le formulaire portait une information que la demande ne contient pas',
  echec_piece: 'un fichier joint ne correspondait à aucune information demandée',
  echec_stockage: 'les fichiers joints n’ont pas pu être déposés sur le stockage',
  echec_depot: 'la base a refusé la réponse, ou n’a pas pu l’enregistrer',
  echec_inattendu: 'une erreur inattendue du serveur',
  // 🔴🔴 (563) un envoi sur un lien fermé autrement que par sa réponse : rien n'est enregistré, et CE lien ne resservira pas
  echec_close: 'la demande avait été close (arrêtée, classée ou complétée) avant son envoi',
  echec_remplace: 'son lien avait été remplacé par un lien plus récent (une relance) avant son envoi',
  echec_expire: 'son lien avait expiré',
};
export const estEchecEnvoi = (r: string): r is EchecEnvoi => Object.hasOwn(LIBELLE_ECHEC, r);
/** 🔴🔴 (563) les échecs sur un lien FERMÉ : le propriétaire ne peut pas réessayer avec ce lien. */
const LIEN_FERME: ReadonlySet<string> = new Set<EchecEnvoi>(['echec_close', 'echec_remplace', 'echec_expire']);
/** Ce que le propriétaire a lu, sur un lien fermé (les mots de `pageNonTransmise`), et ce qui reste à faire. */
const VU_SUR_LIEN_FERME: Record<string, string> = {
  echec_close: 'Il a lu « Vos informations n’ont pas pu être transmises au service gestion : cette demande a été close, avant votre envoi », avec les coordonnées de la gestion. Rien n’a été enregistré, et ce lien ne resservira pas.',
  echec_remplace: 'Il a lu « Vos informations n’ont pas pu être transmises au service gestion : ce lien a été remplacé par un lien plus récent », et l’invitation à les renvoyer avec le lien de notre dernier message. Rien n’a été enregistré.',
  echec_expire: 'Il a lu « Vos informations n’ont pas pu être transmises au service gestion : ce lien n’est plus valide, il a expiré », avec les coordonnées de la gestion. Rien n’a été enregistré, et ce lien ne resservira pas.',
};

export interface EchecASignaler { journalId: number; le: Date; raison: string }
export interface DemandeEnEchec { demandeId: number | null; adresse: string | null; proprietaire: string | null; echecs: readonly EchecASignaler[]; lienSuivi: string | null }

const heureParis = (d: Date): string => {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d)) p[x.type] = x.value;
  return `${p.day}/${p.month}/${p.year} à ${p.hour}h${p.minute}`;
};
const libelle = (r: string): string => (estEchecEnvoi(r) ? LIBELLE_ECHEC[r] : 'une cause non répertoriée');

/** Le mail à gestion@ pour UNE demande (un ou plusieurs échecs). PUR. */
export function mailEchecEnvoi(d: DemandeEnEchec): { objet: string; texte: string; html: string } {
  const qui = d.proprietaire !== null && d.proprietaire.trim() !== '' ? d.proprietaire.trim() : 'Le propriétaire';
  const bien = d.adresse !== null && d.adresse.trim() !== '' ? d.adresse.trim() : 'bien non précisé';
  const objet = `Complément propriétaire : une réponse n’a pas pu être enregistrée — ${bien}`;
  const fermes = d.echecs.filter((e) => LIEN_FERME.has(e.raison));
  const autres = d.echecs.filter((e) => !LIEN_FERME.has(e.raison));
  const lignes = [
    'Bonjour,',
    d.echecs.length === 1
      ? `Le ${heureParis(d.echecs[0].le)}, ${qui} a validé sa réponse à la demande de complément (bien : ${bien}), mais elle n’a pas pu être enregistrée : ${libelle(d.echecs[0].raison)}.`
      : `${qui} a validé sa réponse à la demande de complément (bien : ${bien}), mais elle n’a pas pu être enregistrée (${d.echecs.length} tentatives) :`,
    ...(d.echecs.length === 1 ? [] : d.echecs.map((e) => `— le ${heureParis(e.le)} : ${libelle(e.raison)}`)),
    ...(autres.length > 0
      ? ['Il a vu le message « Vos informations n’ont pas pu être transmises au service gestion. Réessayez dans quelques minutes, ou contactez-nous », avec les coordonnées de la gestion ; ses saisies lui ont été rendues et son lien reste valable : rien n’a été consommé.']
      : []),
    // 🔴🔴 (563) sur un lien fermé : ce qu'il a lu (le dernier), et jamais « son lien reste valable »
    ...(fermes.length > 0 ? [VU_SUR_LIEN_FERME[fermes[fermes.length - 1]!.raison]!] : []),
    `${fermes.some((e) => e.raison !== 'echec_remplace')
      ? 'Contactez-le, ou envoyez-lui un nouveau lien (une nouvelle demande de complément).'
      : 'Si sa réponse n’arrive pas dans l’heure, contactez-le.'} Le détail est dans le journal de la demande${d.demandeId !== null ? ` n° ${d.demandeId}` : ''}.`,
  ];
  const texte = `${lignes.join('\n\n')}${d.lienSuivi !== null ? `\n\nOuvrir la demande : ${d.lienSuivi}` : ''}`;
  const para = (t: string): string => `<p style="margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1f26">${echapper(t)}</p>`;
  const html = `<div>${lignes.map(para).join('')}${d.lienSuivi !== null
    ? `<p style="margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:15px"><a href="${echapper(d.lienSuivi)}" style="color:#a30402;font-weight:700">Ouvrir la demande</a></p>` : ''}</div>`;
  return { objet, texte, html };
}
