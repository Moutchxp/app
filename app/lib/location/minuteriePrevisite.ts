/**
 * ══ 🔴🔴 LA PRÉ-VISITE — LA MINUTERIE DU SERVEUR WEB (Arno, 10/11/2026) ═══════════════════════════════════════════════════════════
 *
 * Arno : « Envois automatiques : minuterie dans le serveur web toutes les 5 minutes, même transport et même verrou recette que les autres
 * mails Location. Jamais d'envoi depuis le démon. »
 *
 *   · LANCÉE PAR `demarrageNode.ts` (runtime Node, `instrumentation.ts`), APRÈS la pose du verrou de la recette : en recette, le `fetch`
 *     global est déjà enveloppé quand la première passe part — les mails vont dans la boîte de test, aucun ne part ;
 *   · une passe toutes les 5 minutes (la première une minute après le démarrage) ; jamais deux passes à la fois ;
 *   · UNE seule minuterie par processus (rechargement à chaud du serveur de développement compris) ;
 *   · JAMAIS sous les tests ; jamais d'exception qui remonte : une passe en échec est dite au journal du serveur, la suivante réessaie.
 */

export const INTERVALLE_PREVISITE_MS = 5 * 60_000;
export const PREMIERE_PASSE_MS = 60_000;

const POSEE = Symbol.for('svav.previsite.minuterie');
const drapeaux = globalThis as unknown as Record<symbol, unknown>;

export interface DepsMinuterie {
  env: Record<string, string | undefined>;
  passe?: () => Promise<{ alertes: number; invitations: number; echecs: number; recapitulatif: boolean } | null>;
  programmer?: (f: () => void, ms: number) => { unref?: () => void };
  differer?: (f: () => void, ms: number) => { unref?: () => void };
  journal?: (l: string) => void;
  /** 🔴 Arno (25/11/2026) — l'alerte « 20 % à restituer en retard » (tous les 2 jours, le matin ; remplace celle du lundi) ; absente : la vraie (`passeAlerteVingt`). */
  alerteVingt?: () => Promise<{ etat: string; motif?: string | null; mail?: { nombre: number } | null }>;
  /** 🔴 Arno (01/12/2026, 11h34) — le rappel automatique des entretiens à J-45 (jour ouvré, 9 h-11 h ; interrupteur désactivé par défaut) ; absent : le vrai. */
  rappelsEntretien?: () => Promise<{ etat: string; envoyes?: number; ignores?: number; echecs?: number; auraientPu?: number }>;
  /** 🔴 Arno (01/12/2026, 14h07) — l'alerte interne « entretien dépassé » au service gestion (tous les 15 jours ; interrupteur désactivé par défaut) ; absente : la vraie. */
  alertesEntretien?: () => Promise<{ etat: string; envoyes?: number; echecs?: number; auraientPu?: number }>;
  /** 🔴 Arno (01/12/2026, 21h28) — les passes des suivis annuels (rappel J-15, alertes internes, date à renseigner ; interrupteurs désactivés par défaut) ; absentes : les vraies. */
  suivisAnnuels?: () => Promise<Record<string, unknown>>;
  /** 🔴 Arno (03/12/2026) — les relances automatiques de chaque suivi (après les premiers mails du jour ; désactivées par défaut) ; absentes : les vraies. */
  relances?: () => Promise<Record<string, unknown>>;
  /** 🔴🔴 Arno (05/12/2026) — les demandes de compléments au propriétaire (réponses à traiter, relances de 9 h à 19 h, jamais le dimanche) ; absentes : les vraies. */
  complements?: () => Promise<{ etat: string; reponses?: number; completees?: number; envoyes?: number; echecs?: number }>;
}

/** Lance la minuterie (idempotent). Rend `true` si elle vient d'être lancée. */
export function demarrerMinuteriePrevisite(d: DepsMinuterie): boolean {
  if (d.env.VITEST || d.env.NODE_ENV === 'test') return false;
  if (drapeaux[POSEE]) return false;
  drapeaux[POSEE] = true;
  const journal = d.journal ?? ((l: string) => console.log(l));
  const passe = d.passe ?? (async () => (await import('./previsiteAuto')).passePrevisite());
  type AlerteVue = { etat: string; motif?: string | null; mail?: { nombre: number } | null };
  const alerteVingt: () => Promise<AlerteVue> = d.alerteVingt ?? (async () => (await import('./alerteVingtRepo')).passeAlerteVingt() as Promise<AlerteVue>);
  type RappelsVus = { etat: string; envoyes?: number; ignores?: number; echecs?: number; auraientPu?: number };
  const rappelsEntretien: () => Promise<RappelsVus> = d.rappelsEntretien ?? (async () => (await import('./rappelEntretienRepo')).passeRappelsEntretien() as Promise<RappelsVus>);
  type AlertesVues = { etat: string; envoyes?: number; echecs?: number; auraientPu?: number };
  const alertesEntretien: () => Promise<AlertesVues> = d.alertesEntretien ?? (async () => (await import('./alerteEntretienRepo')).passeAlertesEntretien() as Promise<AlertesVues>);
  const suivisAnnuels = d.suivisAnnuels ?? (async () => (await import('../suivis/passagesSuivisRepo')).passesDesSuivisAnnuels());
  const relances = d.relances ?? (async () => (await import('../suivis/relancesSuivisRepo')).passesDesRelances());
  const complements = d.complements ?? (async () => (await import('./complement/traitementRepo')).passeRelancesComplement());
  let enCours = false;
  const tour = (): void => {
    if (enCours) return;
    enCours = true;
    passe()
      .then((p) => {
        if (p !== null && (p.alertes > 0 || p.invitations > 0 || p.echecs > 0)) {
          journal(`[pré-visite] ${p.recapitulatif ? `récapitulatif des ${p.alertes} préavis en retard envoyé` : `${p.alertes} alerte(s) envoyée(s)`}, `
            + `${p.invitations} invitation(s) au compte rendu, ${p.echecs} échec(s) (réessayés à la passe suivante)`);
        }
      })
      .catch((e: unknown) => journal(`[pré-visite] passe impossible : ${(e as Error)?.message ?? 'erreur'}`))
      // 🔴 Arno (25/11/2026) — la même minuterie porte l'alerte « 20 % à restituer en retard » (tous les 2 jours ; elle ne fait rien entre-temps)
      .then(() => alerteVingt())
      .then((a) => {
        if (a !== undefined && (a.etat === 'envoye' || a.etat === 'echec')) {
          journal(`[20 % à restituer] alerte de retard ${a.etat === 'envoye' ? `envoyée (${a.mail?.nombre ?? 0} locataire(s) en retard)` : `en échec : ${a.motif ?? 'raison inconnue'} (réessayée à la passe suivante)`}`);
        }
      })
      .catch((e: unknown) => journal(`[20 % à restituer] alerte impossible : ${(e as Error)?.message ?? 'erreur'}`))
      // 🔴 Arno (01/12/2026) — la même minuterie porte le rappel des entretiens (un passage par jour ouvré, entre 9 h et 11 h ; rien le reste du temps)
      .then(() => rappelsEntretien())
      .then((r) => {
        if (r?.etat === 'passe') journal(`[entretiens] rappels J-45 : ${r.envoyes ?? 0} mail(s) mis en file, ${r.ignores ?? 0} ignoré(s), ${r.echecs ?? 0} échec(s) (journal des passages)`);
        else if (r?.etat === 'interrupteur_coupe') journal(`[entretiens] envoi automatique désactivé : aucun rappel (${r.auraientPu ?? 0} seraient partis)`);
      })
      .catch((e: unknown) => journal(`[entretiens] rappels impossibles : ${(e as Error)?.message ?? 'erreur'}`))
      // 🔴 Arno (01/12/2026, 14h07) — puis l'alerte interne « entretien dépassé » (un passage par jour ouvré, entre 9 h et 11 h)
      .then(() => alertesEntretien())
      .then((r) => {
        if (r?.etat === 'passe') journal(`[entretiens] alertes au service gestion : ${r.envoyes ?? 0} mail(s) mis en file, ${r.echecs ?? 0} échec(s) (journal des passages)`);
        else if (r?.etat === 'interrupteur_coupe') journal(`[entretiens] alertes au service gestion désactivées : aucune alerte (${r.auraientPu ?? 0} seraient parties)`);
      })
      .catch((e: unknown) => journal(`[entretiens] alertes impossibles : ${(e as Error)?.message ?? 'erreur'}`))
      // 🔴 Arno (01/12/2026, 21h28) — puis les suivis annuels (assurance locataire, PNO, taxe foncière) : un passage par jour ouvré, entre 9 h et 11 h
      .then(() => suivisAnnuels())
      .then((r) => {
        for (const [suivi, x] of Object.entries(r ?? {})) {
          for (const [envoi, y] of Object.entries(x as Record<string, { etat?: string; envoyes?: number; echecs?: number }>)) {
            if (y?.etat === 'passe' && ((y.envoyes ?? 0) > 0 || (y.echecs ?? 0) > 0)) journal(`[${suivi}] ${envoi} : ${y.envoyes ?? 0} mail(s) mis en file, ${y.echecs ?? 0} échec(s)`);
          }
        }
      })
      .catch((e: unknown) => journal(`[suivis annuels] passes impossibles : ${(e as Error)?.message ?? 'erreur'}`))
      // 🔴 Arno (03/12/2026) — puis les relances automatiques (dans le créneau réglé de chaque suivi ; interrupteur désactivé par défaut : rien ne part)
      .then(() => relances())
      .then((r) => {
        for (const [suivi, y] of Object.entries((r ?? {}) as Record<string, { etat?: string; envoyes?: number; arrets?: number; echecs?: number }>)) {
          if (y?.etat === 'passe' && ((y.envoyes ?? 0) > 0 || (y.arrets ?? 0) > 0 || (y.echecs ?? 0) > 0)) journal(`[${suivi}] relances : ${y.envoyes ?? 0} mail(s) mis en file, ${y.arrets ?? 0} arrêt(s), ${y.echecs ?? 0} échec(s)`);
        }
      })
      .catch((e: unknown) => journal(`[relances] passes impossibles : ${(e as Error)?.message ?? 'erreur'}`))
      // 🔴🔴 Arno (05/12/2026) — puis les demandes de compléments au propriétaire
      .then(() => complements())
      .then((r) => {
        if (r?.etat === 'passe' || r?.etat === 'hors_creneau') {
          if ((r.reponses ?? 0) > 0 || (r.completees ?? 0) > 0 || (r.envoyes ?? 0) > 0 || (r.echecs ?? 0) > 0) {
            journal(`[compléments] ${r.reponses ?? 0} réponse(s) traitée(s), ${r.completees ?? 0} complétée(s) par l’agence, ${r.envoyes ?? 0} relance(s), ${r.echecs ?? 0} échec(s)`);
          }
        }
      })
      .catch((e: unknown) => journal(`[compléments] passe impossible : ${(e as Error)?.message ?? 'erreur'}`))
      .finally(() => { enCours = false; });
  };
  (d.differer ?? setTimeout)(tour, PREMIERE_PASSE_MS).unref?.();
  (d.programmer ?? setInterval)(tour, INTERVALLE_PREVISITE_MS).unref?.();
  return true;
}

/** Pour les épreuves seulement : oublier la minuterie posée. */
export function oublierMinuteriePrevisite(): void { delete drapeaux[POSEE]; }
