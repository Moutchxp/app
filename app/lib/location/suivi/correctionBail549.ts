import { eurosHonoraire, totalHonorairesHt } from './formulaireVersSuivi';

/**
 * ══ 🔴🔴 Arno (30/11/2026, réponse pour le bail 549, 42 Rue Rosenwald, PASGRIMAUD) ════════════════════════════════════════════════════════
 * « OUI, l'agence a loué le bien et facturé les honoraires. Option 1 : la marque « locataire en place » est une erreur de saisie. La règle du
 * 26/10 (migration 430) reste inchangée. » — la correction de CE SEUL bail : la marque « locataire en place à la prise en gestion » du bail 549
 * est levée, et sa ligne du Suivi n° 861 (« Mandat de gestion seul », 0 €) devient la ligne « Bail » de la location faite par l'agence, datée de
 * l'entrée du bail, avec les honoraires HT de son formulaire (n° 18 : 450,37 € + 562,96 €) — comptée au reporting comme toute ligne « Bail ».
 * Négociateur, apporteur, origine, prime et cases de la ligne : inchangés. Rien n'est supprimé ; le mail du mandat de gestion n'est pas touché.
 *
 * Ce module JUGE l'état lu (PUR) : à faire, déjà fait, ou refus — tout état autre que celui relevé en production le 30/11/2026 à 22h28 est
 * REFUSÉ, jamais « arrangé » (quelqu'un a pu corriger à la main entre-temps : on ne réécrit pas par-dessus).
 */
export const CAS_549 = { bailId: 549, ligneId: 861, lotId: 448, proprietaireHt: 450.37, locataireHt: 562.96 } as const;

export interface EtatCas549 {
  bail: { lotId: number; entree: string | null; enPlace: boolean; adresse: string } | null;
  ligne: { bailId: number | null; type: string; dateSignature: string; proprietaireHt: number; locataireHt: number; annulee: boolean; convertie: boolean;
    negociateur: string | null } | null;
  /** Les AUTRES lignes « Bail » vivantes du bail (hors 861). */
  autresBaux: number[];
  /** Le dernier formulaire locataire du bail et ses honoraires HT (la règle du Suivi : TTC ÷ 1,2). */
  formulaire: { id: number; proprietaireHt: number | null; locataireHt: number | null } | null;
}

export type VerdictCas549 =
  | { etat: 'a_faire'; avant: string[]; apres: string[] }
  | { etat: 'deja'; avant: string[] }
  | { etat: 'refus'; motifs: string[]; avant: string[] };

const fr = (iso: string | null): string => (iso === null ? '—' : iso.split('-').reverse().join('/'));
const auCentime = (a: number | null, b: number): boolean => a !== null && Math.round(a * 100) === Math.round(b * 100);
const NATURE: Record<string, string> = { bail: 'Bail', gestion_seule: 'Mandat de gestion seul', avenant: 'Avenant' };
const montants = (p: number, l: number): string => `${eurosHonoraire(p)} + ${eurosHonoraire(l)} = ${eurosHonoraire(totalHonorairesHt(p, l))} HT`;

/** Ce qu'on lit, en clair (avant comme après). PUR. */
export function decrireCas549(e: EtatCas549): string[] {
  const l: string[] = [];
  l.push(e.bail === null ? `bail ${CAS_549.bailId} : INTROUVABLE`
    : `bail ${CAS_549.bailId} (bien ${e.bail.lotId}, ${e.bail.adresse}) : entrée le ${fr(e.bail.entree)} ; marque « locataire en place à la prise en gestion » : ${e.bail.enPlace ? 'OUI' : 'non'}`);
  l.push(e.ligne === null ? `ligne du Suivi n° ${CAS_549.ligneId} : INTROUVABLE`
    : `ligne du Suivi n° ${CAS_549.ligneId} : « ${NATURE[e.ligne.type] ?? e.ligne.type} » du ${fr(e.ligne.dateSignature)}, bail ${e.ligne.bailId ?? '—'}, honoraires ${montants(e.ligne.proprietaireHt, e.ligne.locataireHt)}`
      + `${e.ligne.annulee ? ', ANNULÉE' : ''}${e.ligne.convertie ? ', CONVERTIE' : ''} ; négociateur ${e.ligne.negociateur ?? '—'}`
      + ` ; reporting : ${e.ligne.annulee || e.ligne.proprietaireHt + e.ligne.locataireHt === 0 ? 'non compté (ligne vide)' : `compté ${eurosHonoraire(totalHonorairesHt(e.ligne.proprietaireHt, e.ligne.locataireHt))} HT`}`);
  l.push(e.formulaire === null ? 'formulaire locataire : AUCUN'
    : `formulaire locataire n° ${e.formulaire.id} : honoraires ${montants(e.formulaire.proprietaireHt ?? 0, e.formulaire.locataireHt ?? 0)}`);
  if (e.autresBaux.length > 0) l.push(`autres lignes « Bail » vivantes du bail : n° ${e.autresBaux.join(', ')}`);
  return l;
}

/** Le verdict. PUR. */
export function jugerCas549(e: EtatCas549): VerdictCas549 {
  const avant = decrireCas549(e);
  const motifs: string[] = [];
  if (e.bail === null) motifs.push(`le bail ${CAS_549.bailId} n’existe pas`);
  else {
    if (e.bail.lotId !== CAS_549.lotId) motifs.push(`le bail ${CAS_549.bailId} n’est pas celui du bien ${CAS_549.lotId} (bien ${e.bail.lotId})`);
    if (e.bail.entree === null) motifs.push(`le bail ${CAS_549.bailId} n’a pas de date d’entrée`);
  }
  if (e.ligne === null) motifs.push(`la ligne du Suivi n° ${CAS_549.ligneId} n’existe pas`);
  else {
    if (e.ligne.bailId !== CAS_549.bailId) motifs.push(`la ligne n° ${CAS_549.ligneId} n’est pas celle du bail ${CAS_549.bailId}`);
    if (e.ligne.annulee) motifs.push(`la ligne n° ${CAS_549.ligneId} est annulée`);
    if (e.ligne.convertie) motifs.push(`la ligne n° ${CAS_549.ligneId} porte une conversion (« Convertir en Mandat de gestion seul ») : à voir à la main`);
  }
  if (e.formulaire === null) motifs.push(`le bail ${CAS_549.bailId} n’a aucun formulaire locataire`);
  else if (!auCentime(e.formulaire.proprietaireHt, CAS_549.proprietaireHt) || !auCentime(e.formulaire.locataireHt, CAS_549.locataireHt)) {
    motifs.push(`le formulaire porte ${montants(e.formulaire.proprietaireHt ?? 0, e.formulaire.locataireHt ?? 0)}, et non ${montants(CAS_549.proprietaireHt, CAS_549.locataireHt)} relevés le 30/11/2026`);
  }
  if (e.autresBaux.length > 0) motifs.push(`le bail a déjà une autre ligne « Bail » vivante (n° ${e.autresBaux.join(', ')})`);
  if (motifs.length > 0) return { etat: 'refus', motifs, avant };
  const b = e.bail!; const l = e.ligne!;
  // Déjà fait (relance après une application réussie) : rien à refaire.
  if (!b.enPlace && l.type === 'bail' && auCentime(l.proprietaireHt, CAS_549.proprietaireHt) && auCentime(l.locataireHt, CAS_549.locataireHt)) return { etat: 'deja', avant };
  // L'état relevé le 30/11/2026, 22h28 — et lui seul.
  if (b.enPlace && l.type === 'gestion_seule' && l.proprietaireHt === 0 && l.locataireHt === 0) {
    return { etat: 'a_faire', avant, apres: [
      `bail ${CAS_549.bailId} : marque « locataire en place à la prise en gestion » LEVÉE (location faite par l’agence) — journalisé`,
      `ligne du Suivi n° ${CAS_549.ligneId} : « Mandat de gestion seul » du ${fr(l.dateSignature)} → « Bail » du ${fr(b.entree)} (date d’entrée du bail), honoraires ${montants(0, 0)} → ${montants(CAS_549.proprietaireHt, CAS_549.locataireHt)} — journalisé`,
      `reporting : la ligne n° ${CAS_549.ligneId} y est comptée ${eurosHonoraire(totalHonorairesHt(CAS_549.proprietaireHt, CAS_549.locataireHt))} HT (mois de ${fr(b.entree).slice(3)})`,
      'inchangés : négociateur, apporteur, origine, prime et cases de la ligne ; le bien, son entrée en gestion et le mail du mandat de gestion ; rien n’est supprimé',
    ] };
  }
  return { etat: 'refus', avant, motifs: [`état inattendu (marque « en place » : ${b.enPlace ? 'oui' : 'non'}, ligne « ${NATURE[l.type] ?? l.type} », honoraires ${montants(l.proprietaireHt, l.locataireHt)}) : quelqu’un a pu corriger à la main — rien n’est écrit, à voir avec Claude`] };
}
