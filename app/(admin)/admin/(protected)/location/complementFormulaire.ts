/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — CE QUE LE FORMULAIRE DU BIEN DIT À LA MODALE, ET CE QUI SE FAIT APRÈS L'ENREGISTREMENT (Arno, 05/12/2026) ═══════
 * Côté navigateur (aucun import serveur). La modale lit les manques du formulaire (catalogue commun), l'identité des propriétaires (route
 * `/api/admin/location/complement`) ; après l'enregistrement, ce que le collaborateur a rempli pour un propriétaire est écrit sur sa fiche
 * (seulement ce qui est vide), puis la demande part si elle a été choisie.
 */
import { manquesProprietaire } from '../../../../lib/location/complement/catalogue';
import type { AgoConnues } from '../../../../lib/location/complement/agoConnues';
import type { ProprietaireModale, ResultatModale } from './ModaleComplement';
import { useCallback, useEffect, useState } from 'react';

export const API_COMPLEMENT = '/api/admin/location/complement';

export interface InfoComplement { disponible: boolean; motifIndisponible: string | null; copieA: string | null; proprietaires: ProprietaireModale[];
  /** 🔴🔴 (Arno, 14/12/2026) les AGO connues de la COPROPRIÉTÉ (en tête du bloc AGO de la modale) ; absent / `null` : rien à dire */
  ago?: AgoConnues | null }
const INFO_VIDE: InfoComplement = { disponible: false, motifIndisponible: 'La lecture des propriétaires a échoué : la demande ne peut pas être envoyée.', copieA: null, proprietaires: [] };

interface IdentiteLue { id: number; nom: string; prenom: string | null; civilite?: string | null; adresse: string | null; telephones: number; emails: string[] }
const versModale = (p: IdentiteLue): ProprietaireModale => ({ cle: `id-${p.id}`, id: p.id, nom: p.nom, prenom: p.prenom, emails: p.emails, civilite: p.civilite ?? null,
  manques: manquesProprietaire({ prenom: p.prenom, adresse: p.adresse, telephones: p.telephones, emails: p.emails.length }) });

/**
 * L'identité des propriétaires EXISTANTS (par identifiants, ou ceux d'un bien) ; 🔴 (Arno, 14/12/2026) et les AGO connues de la copropriété (d'un bien
 * existant, ou de l'ADRESSE d'un bien à créer). Jamais d'exception.
 */
export async function chargerInfoComplement(o: { ids?: readonly number[]; lotId?: number; adresse?: string }): Promise<InfoComplement> {
  const q = o.lotId !== undefined ? `lot=${o.lotId}`
    : `proprietaires=${(o.ids ?? []).join(',')}${o.adresse !== undefined && o.adresse.trim().length >= 5 ? `&adresse=${encodeURIComponent(o.adresse.trim())}` : ''}`;
  try {
    const r = await fetch(`${API_COMPLEMENT}?${q}`, { cache: 'no-store' });
    const d = (await r.json()) as { etat?: string; data?: { disponible: boolean; motifIndisponible: string | null; copieA: string | null; proprietaires: IdentiteLue[];
      ago?: AgoConnues | null } };
    if (d.etat !== 'ok' || d.data === undefined) return INFO_VIDE;
    return { disponible: d.data.disponible, motifIndisponible: d.data.motifIndisponible, copieA: d.data.copieA, proprietaires: d.data.proprietaires.map(versModale),
      ago: d.data.ago ?? null };
  } catch {
    return INFO_VIDE;
  }
}

/** Les cartes « Propriétaire (client) » saisies dans la page (pas encore en base) : leur identité, pour la modale. PUR. */
export function proprietairesDesCartes(cartes: readonly unknown[]): ProprietaireModale[] {
  return cartes.map((brut, i) => {
    const c = (brut ?? {}) as { nom?: string; prenom?: string | null; civilite?: string | null; adresse?: string | null; coordonnees?: { sorte?: string; valeur?: string }[] };
    const coord = Array.isArray(c.coordonnees) ? c.coordonnees : [];
    const emails = coord.filter((k) => k.sorte === 'email' && (k.valeur ?? '').trim() !== '').map((k) => (k.valeur ?? '').trim());
    const telephones = coord.filter((k) => k.sorte === 'telephone' && (k.valeur ?? '').trim() !== '').length;
    const prenom = (c.prenom ?? '').trim() || null;
    return { cle: `carte-${i}`, id: null, nom: (c.nom ?? '').trim(), prenom, emails, civilite: (c.civilite ?? '').trim() || null,
      manques: manquesProprietaire({ prenom, adresse: (c.adresse ?? '').trim() || null, telephones, emails: emails.length }) };
  });
}

/** Le destinataire / le propriétaire d'une saisie de la modale, pour le serveur : son identifiant, sinon son nom (parmi ceux du bien). */
const designer = (p: ProprietaireModale | undefined): { proprietaireId?: number; nom?: string } =>
  p === undefined ? {} : p.id !== null ? { proprietaireId: p.id } : { nom: p.nom };

export interface SuiteComplement { demande: { prenom: string | null; nom: string; email: string; copieA: string | null; copie: boolean; redirige: boolean } | null; notes: string[] }

/**
 * Après l'enregistrement : (1) ce que le collaborateur a rempli pour chaque propriétaire (seulement ce qui est vide en base) ; (2) la demande,
 * si elle a été choisie. Un échec n'annule rien de ce qui est enregistré : il est DIT. Jamais d'exception.
 */
export async function suiteComplement(r: ResultatModale, lotId: number | null, proprietaires: readonly ProprietaireModale[]): Promise<SuiteComplement> {
  const notes: string[] = [];
  const poster = async (corps: Record<string, unknown>): Promise<{ etat?: string; motif?: string; message?: string; data?: unknown }> => {
    try {
      const x = await fetch(API_COMPLEMENT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
      return (await x.json()) as { etat?: string; motif?: string; message?: string; data?: unknown };
    } catch { return { etat: 'erreur', message: 'Le serveur n’a pas répondu.' }; }
  };
  for (const id of r.identites) {
    const p = proprietaires.find((x) => x.cle === id.cle);
    const d = await poster({ action: 'identite', lotId, ...designer(p), valeurs: id.valeurs });
    const data = d.data as { proposes?: string[]; motifs?: string[] } | undefined;
    if (d.etat !== 'ok') notes.push(`${p?.nom ?? 'Propriétaire'} : informations non enregistrées sur sa fiche (${d.motif ?? d.message ?? 'refus'}).`);
    else if ((data?.proposes ?? []).length > 0) notes.push(`${p?.nom ?? 'Propriétaire'} : une partie n’a pas été enregistrée sur sa fiche (${(data?.motifs ?? []).join(' ') || 'déjà rempli'}).`);
  }
  if (r.envoi === null) return { demande: null, notes };
  const dest = proprietaires.find((x) => x.cle === r.envoi!.destinataire);
  const d = await poster({ action: 'creer', lotId, destinataire: dest === undefined ? {} : dest.id !== null ? { id: dest.id } : { nom: dest.nom },
    email: r.envoi.email, champs: r.envoi.champs, rythmeJours: r.envoi.rythmeJours, relancesMax: r.envoi.relancesMax ?? 'sans_limite', message: r.envoi.message,
    ...(r.envoi.civilite !== null ? { civilite: r.envoi.civilite } : {}) });
  if (d.etat === 'ok') {
    const x = d.data as { prenom: string | null; nom: string; email: string; copieA: string | null; copie: boolean; redirige: boolean };
    return { demande: x, notes };
  }
  notes.unshift(d.etat === 'echec_mail' ? `La demande de compléments n’est pas partie : le mail a été refusé (${d.motif ?? 'erreur'}). Elle est arrêtée ; vous la retrouvez dans le suivi « Compléments propriétaires ».`
    : `La demande de compléments n’a pas été envoyée : ${d.motif ?? d.message ?? 'refus du serveur'}`);
  return { demande: null, notes };
}

/** La phrase de la confirmation. PUR. */
export function phraseEnvoi(quoi: string, d: NonNullable<SuiteComplement['demande']>): string {
  return `${quoi} La demande de compléments a été envoyée à ${[d.prenom, d.nom].filter(Boolean).join(' ')} <${d.email}>.`;
}

/* ══ 🔴🔴 (Arno, 05/12/2026) PLUS JAMAIS DE « CHARGEMENT… » INFINI SUR LES ÉCRANS DES COMPLÉMENTS ═════════════════════════════════════════════════
   Un délai maximal (15 s), une erreur DITE (avec « Réessayer »), et la session expirée appelée par son nom (401 du proxy : « Votre session a expiré,
   reconnectez-vous »), jamais présentée comme une panne. */
export const DELAI_LECTURE_MS = 15_000;
export const MOTIF_SESSION_EXPIREE = 'Votre session a expiré, reconnectez-vous.';
export type EtatLectureComplement<T> = { etat: 'charge' } | { etat: 'ok'; data: T } | { etat: 'erreur'; message: string; session: boolean };

/** Une lecture de la route des compléments : son issue, toujours FINIE (ok, ou erreur dite). Jamais d'exception. */
export async function lireComplement<T>(parametres: string, deps: { fetch?: typeof fetch; delaiMs?: number } = {}): Promise<EtatLectureComplement<T>> {
  const controle = new AbortController();
  const minuterie = setTimeout(() => controle.abort(), deps.delaiMs ?? DELAI_LECTURE_MS);
  try {
    const r = await (deps.fetch ?? fetch)(`${API_COMPLEMENT}?${parametres}`, { cache: 'no-store', signal: controle.signal });
    if (r.status === 401) return { etat: 'erreur', message: MOTIF_SESSION_EXPIREE, session: true };
    if (r.status === 403) return { etat: 'erreur', message: 'Accès refusé : droit « Location » requis (ou session à renouveler).', session: false };
    const d = (await r.json().catch(() => null)) as { etat?: string; data?: T; message?: string } | null;
    if (d !== null && d.etat === 'ok' && d.data !== undefined) return { etat: 'ok', data: d.data };
    return { etat: 'erreur', message: d?.message ?? `Lecture impossible (réponse ${r.status}).`, session: false };
  } catch {
    return { etat: 'erreur', message: controle.signal.aborted ? 'Le serveur met trop de temps à répondre.' : 'Lecture impossible : le serveur n’a pas répondu.', session: false };
  } finally {
    clearTimeout(minuterie);
  }
}

/** Le crochet d'écran : `etat` (jamais « charge » au-delà du délai), `rafraichir` (relit en gardant l'affichage), `reessayer` (repart de « charge »). */
export function useLectureComplement<T>(parametres: string | null): { etat: EtatLectureComplement<T>; rafraichir: () => void; reessayer: () => void } {
  const [lu, setLu] = useState<{ cle: string; etat: EtatLectureComplement<T> } | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (parametres === null) return;
    let vivant = true;
    void lireComplement<T>(parametres).then((e) => { if (vivant) setLu({ cle: parametres, etat: e }); });
    return () => { vivant = false; };
  }, [parametres, n]);
  const etat: EtatLectureComplement<T> = lu !== null && lu.cle === parametres ? lu.etat : { etat: 'charge' };
  return { etat, rafraichir: useCallback(() => setN((x) => x + 1), []), reessayer: useCallback(() => { setLu(null); setN((x) => x + 1); }, []) };
}
