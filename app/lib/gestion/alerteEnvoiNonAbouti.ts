import { envoyerAlerte, lireConfigEmail, obtenirTransporteur } from '../email';
import { lireReglages, PREFIXE_OBJET } from '../ops/surveillance';
import { motifNonAboutiLisible, type SignalNonAbouti } from './envoiNonAbouti';

/**
 * ══ 🔴🔴 (Arno, 17/12/2026) L'ALERTE « ENVOI NON ABOUTI » — « Après 10 min sans succès : message clair, brouillon conservé, alerte à
 * l'administrateur » ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Envoyée par SMTP, comme les mails de la surveillance (même destinataire : `SURVEILLANCE_DESTINATAIRE`, même préfixe d'objet) — et PAS par la file
 * d'envoi de la boîte Gestion : si le serveur n'a pas répondu pendant 10 minutes, c'est peut-être cette chaîne-là qui souffre. En recette, le
 * transporteur de recette dépose le message dans la boîte de test : aucun mail réel. Une seule alerte par brouillon (la marque ne se pose qu'une fois).
 */
export interface AlerteNonAbouti extends SignalNonAbouti {
  /** Qui écrivait (le libellé du compte, jamais une adresse personnelle). */
  auteur: string;
  /** Ce que la base a fait de la marque : `marque`, `sans_brouillon`… — dit dans le corps, pour qu'on sache où retrouver le message. */
  resultat: string;
  maintenant?: Date;
}

function instantLisible(iso: string | null): string {
  if (iso === null) return 'heure inconnue';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'heure inconnue';
  return d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** L'objet et le corps de l'alerte. PUR. Aucune adresse de destinataire du mail : l'objet, l'auteur, les heures, le brouillon. */
export function texteAlerteNonAbouti(a: AlerteNonAbouti): { sujet: string; corps: string } {
  const quoi = a.brouillonId !== null ? `brouillon n° ${a.brouillonId}` : (a.libelle ?? 'mail de la Location');
  const sujet = `${PREFIXE_OBJET} Envoi non abouti — ${quoi}`;
  const lignes = [
    'Un envoi de la boîte Gestion n’a pas abouti : la requête d’envoi n’a pas atteint le serveur.',
    `Cause : ${motifNonAboutiLisible(a.motif)}.`,
    `Qui : ${a.auteur}. Premier échec : ${instantLisible(a.depuis)} (${a.essais} tentative${a.essais > 1 ? 's' : ''}).`,
    `Objet : ${a.objet !== null ? `« ${a.objet} »` : '(sans objet)'}.`,
    a.brouillonId !== null
      ? (a.resultat === 'marque' || a.resultat === 'deja'
        ? `Brouillon n° ${a.brouillonId} : marqué « envoi non abouti », en tête de la liste des brouillons de la boîte — à rouvrir, vérifier et renvoyer.`
        : `Brouillon n° ${a.brouillonId} : ${a.resultat === 'sans_schema' ? 'marque impossible (migration 572 absente)' : `état « ${a.resultat} »`} — à retrouver dans les brouillons.`)
      : `Sans brouillon (${a.libelle ?? 'fenêtre « Faire restitution » du 20 %'}) : à renvoyer depuis l’écran d’origine.`,
    `Clé d’envoi : ${a.cle}. Si une tentative avait atteint le serveur, le mail est en file ou parti : la clé l’empêche de partir deux fois.`,
    '',
    `Signalé le ${instantLisible((a.maintenant ?? new Date()).toISOString())}.`,
  ];
  return { sujet, corps: lignes.join('\n') };
}

/** Envoie l'alerte à l'administrateur. `false` (et un avertissement au journal) si le SMTP n'est pas configuré ; jette si l'envoi échoue. */
export async function alerterEnvoiNonAbouti(a: AlerteNonAbouti): Promise<boolean> {
  const cfg = lireConfigEmail();
  if (!cfg) { console.warn('[gestion/envois/non-abouti] alerte non envoyée : SMTP non configuré'); return false; }
  const { sujet, corps } = texteAlerteNonAbouti(a);
  const destinataire = lireReglages(process.env).destinataire;
  await envoyerAlerte(obtenirTransporteur(cfg), cfg.from, { to: destinataire, sujet, corps });
  return true;
}
