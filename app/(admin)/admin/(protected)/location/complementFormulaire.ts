/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — CE QUE LE FORMULAIRE DU BIEN DIT À LA MODALE, ET CE QUI SE FAIT APRÈS L'ENREGISTREMENT (Arno, 05/12/2026) ═══════
 * Côté navigateur (aucun import serveur). La modale lit les manques du formulaire (catalogue commun), l'identité des propriétaires (route
 * `/api/admin/location/complement`) ; après l'enregistrement, ce que le collaborateur a rempli pour un propriétaire est écrit sur sa fiche
 * (seulement ce qui est vide), puis la demande part si elle a été choisie.
 */
import { manquesProprietaire } from '../../../../lib/location/complement/catalogue';
import type { ProprietaireModale, ResultatModale } from './ModaleComplement';

export const API_COMPLEMENT = '/api/admin/location/complement';

export interface InfoComplement { disponible: boolean; motifIndisponible: string | null; copieA: string | null; proprietaires: ProprietaireModale[] }
const INFO_VIDE: InfoComplement = { disponible: false, motifIndisponible: 'La lecture des propriétaires a échoué : la demande ne peut pas être envoyée.', copieA: null, proprietaires: [] };

interface IdentiteLue { id: number; nom: string; prenom: string | null; adresse: string | null; telephones: number; emails: string[] }
const versModale = (p: IdentiteLue): ProprietaireModale => ({ cle: `id-${p.id}`, id: p.id, nom: p.nom, prenom: p.prenom, emails: p.emails,
  manques: manquesProprietaire({ prenom: p.prenom, adresse: p.adresse, telephones: p.telephones, emails: p.emails.length }) });

/** L'identité des propriétaires EXISTANTS (par identifiants, ou ceux d'un bien). Jamais d'exception. */
export async function chargerInfoComplement(o: { ids?: readonly number[]; lotId?: number }): Promise<InfoComplement> {
  const q = o.lotId !== undefined ? `lot=${o.lotId}` : `proprietaires=${(o.ids ?? []).join(',')}`;
  try {
    const r = await fetch(`${API_COMPLEMENT}?${q}`, { cache: 'no-store' });
    const d = (await r.json()) as { etat?: string; data?: { disponible: boolean; motifIndisponible: string | null; copieA: string | null; proprietaires: IdentiteLue[] } };
    if (d.etat !== 'ok' || d.data === undefined) return INFO_VIDE;
    return { disponible: d.data.disponible, motifIndisponible: d.data.motifIndisponible, copieA: d.data.copieA, proprietaires: d.data.proprietaires.map(versModale) };
  } catch {
    return INFO_VIDE;
  }
}

/** Les cartes « Propriétaire (client) » saisies dans la page (pas encore en base) : leur identité, pour la modale. PUR. */
export function proprietairesDesCartes(cartes: readonly unknown[]): ProprietaireModale[] {
  return cartes.map((brut, i) => {
    const c = (brut ?? {}) as { nom?: string; prenom?: string | null; adresse?: string | null; coordonnees?: { sorte?: string; valeur?: string }[] };
    const coord = Array.isArray(c.coordonnees) ? c.coordonnees : [];
    const emails = coord.filter((k) => k.sorte === 'email' && (k.valeur ?? '').trim() !== '').map((k) => (k.valeur ?? '').trim());
    const telephones = coord.filter((k) => k.sorte === 'telephone' && (k.valeur ?? '').trim() !== '').length;
    const prenom = (c.prenom ?? '').trim() || null;
    return { cle: `carte-${i}`, id: null, nom: (c.nom ?? '').trim(), prenom, emails,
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
    email: r.envoi.email, champs: r.envoi.champs, rythmeJours: r.envoi.rythmeJours, relancesMax: r.envoi.relancesMax ?? 'sans_limite', message: r.envoi.message });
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
