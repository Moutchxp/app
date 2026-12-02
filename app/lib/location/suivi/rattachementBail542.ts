/**
 * ══ 🔴🔴 LE SEUL RATTACHEMENT BAIL 542 ↔ LIGNE DU SUIVI 847 (Arno, 02/12/2026, 15h10 et 15h19) — LE JUGE. PUR. ══════════════════════════════════════════════
 * « le bail 542 (28 Avenue Marceau, Courbevoie, propriétaire JEULIN, locataire PIEULHET, entrée le 10/10/2026, formulaire : honoraires 0,00 € + 425,66 € HT)
 * est DÉJÀ compté dans le Suivi d'octobre 2026 par la ligne importée n° 847 « historique » (JEULIN / PIEULHET, 425,66 € HT). » Le script pose UNIQUEMENT le
 * lien (la ligne 847 reçoit `bail_id = 542`) : aucune ligne créée, aucun montant ni aucune date modifiés. Tout état autre que celui décrit par Arno est REFUSÉ
 * (rien n'est écrit) : quelqu'un a pu corriger à la main entre-temps.
 */
export const CAS_542 = { bailId: 542, ligneId: 847, lotId: 356, mois: '2026-10', totalHt: 425.66, locataire: 'PIEULHET', proprietaire: 'JEULIN' } as const;

export interface EtatCas542 {
  bail: { existe: boolean; lotId: number | null; entree: string | null; ligneBail: number | null };
  ligne: { existe: boolean; source: string | null; type: string | null; bailId: number | null; annulee: boolean; dateSignature: string | null; totalHt: number | null;
    libelleProprietaire: string; libelleLocataire: string; lotId: number | null };
  /** la ligne 847 est-elle, selon la règle du bloc 4, une ligne qui correspond au bail 542 ? */ correspond: boolean;
}
export type VerdictCas542 = { etat: 'a_faire' | 'deja' | 'refus'; avant: string[]; apres: string[]; motifs: string[] };

const plat = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fr = (d: string | null): string => (d === null ? '—' : d.slice(0, 10).split('-').reverse().join('/'));
const eu = (n: number | null): string => (n === null ? '—' : `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ /g, ' ')} €`);

export function decrireCas542(e: EtatCas542): string[] {
  return [
    `bail ${CAS_542.bailId} : ${e.bail.existe ? `bien ${e.bail.lotId ?? '—'}, entrée le ${fr(e.bail.entree)}, ligne « Bail » du Suivi : ${e.bail.ligneBail ?? 'aucune'}` : 'INTROUVABLE'}`,
    `ligne du Suivi ${CAS_542.ligneId} : ${e.ligne.existe ? `${e.ligne.source ?? '—'} / ${e.ligne.type ?? '—'}${e.ligne.annulee ? ' (ANNULÉE)' : ''}, datée du ${fr(e.ligne.dateSignature)}, ${e.ligne.libelleProprietaire || '(sans libellé propriétaire)'} / ${e.ligne.libelleLocataire || '—'}, ${eu(e.ligne.totalHt)} HT, bien ${e.ligne.lotId ?? '—'}, rattachée au bail : ${e.ligne.bailId ?? 'aucun'}` : 'INTROUVABLE'}`,
    `selon la règle du bloc 4 (même locataire, mois de l'entrée ± 1, même total HT, même propriétaire) : ${e.correspond ? 'elle correspond au bail' : 'elle NE correspond PAS'}`,
  ];
}

export function jugerCas542(e: EtatCas542): VerdictCas542 {
  const avant = decrireCas542(e);
  if (e.ligne.existe && e.ligne.bailId === CAS_542.bailId) return { etat: 'deja', avant, apres: [], motifs: [] };
  const m: string[] = [];
  if (!e.bail.existe) m.push(`le bail ${CAS_542.bailId} est introuvable`);
  else {
    if (e.bail.lotId !== CAS_542.lotId) m.push(`le bail ${CAS_542.bailId} n'est plus sur le bien ${CAS_542.lotId} (bien ${e.bail.lotId ?? '—'})`);
    if ((e.bail.entree ?? '').slice(0, 7) !== CAS_542.mois) m.push(`l'entrée du bail n'est plus en octobre 2026 (${fr(e.bail.entree)})`);
    if (e.bail.ligneBail !== null) m.push(`le bail ${CAS_542.bailId} a déjà une ligne « Bail » du Suivi (n° ${e.bail.ligneBail})`);
  }
  if (!e.ligne.existe) m.push(`la ligne du Suivi ${CAS_542.ligneId} est introuvable`);
  else {
    if (e.ligne.bailId !== null) m.push(`la ligne ${CAS_542.ligneId} est déjà rattachée à un AUTRE bail (n° ${e.ligne.bailId})`);
    if (e.ligne.annulee) m.push(`la ligne ${CAS_542.ligneId} est annulée`);
    if (e.ligne.source !== 'import' || e.ligne.type !== 'bail') m.push(`la ligne ${CAS_542.ligneId} n'est plus une ligne importée « Bail » (${e.ligne.source ?? '—'} / ${e.ligne.type ?? '—'})`);
    if ((e.ligne.dateSignature ?? '').slice(0, 7) !== CAS_542.mois) m.push(`la ligne ${CAS_542.ligneId} n'est plus datée d'octobre 2026 (${fr(e.ligne.dateSignature)})`);
    if (e.ligne.totalHt === null || Math.abs(Math.round(e.ligne.totalHt * 100) - Math.round(CAS_542.totalHt * 100)) > 0) m.push(`le total HT de la ligne ${CAS_542.ligneId} a changé (${eu(e.ligne.totalHt)} au lieu de ${eu(CAS_542.totalHt)})`);
    if (!plat(e.ligne.libelleLocataire).includes(plat(CAS_542.locataire))) m.push(`le locataire de la ligne ${CAS_542.ligneId} n'est plus ${CAS_542.locataire} (« ${e.ligne.libelleLocataire} »)`);
    if (e.ligne.libelleProprietaire.trim() !== '' && !plat(e.ligne.libelleProprietaire).includes(plat(CAS_542.proprietaire))) m.push(`le propriétaire de la ligne ${CAS_542.ligneId} n'est plus ${CAS_542.proprietaire} (« ${e.ligne.libelleProprietaire} »)`);
    if (e.ligne.lotId !== null && e.ligne.lotId !== CAS_542.lotId) m.push(`la ligne ${CAS_542.ligneId} porte un autre bien (${e.ligne.lotId})`);
  }
  if (m.length === 0 && !e.correspond) m.push(`la règle du bloc 4 ne reconnaît pas la ligne ${CAS_542.ligneId} comme celle du bail ${CAS_542.bailId}`);
  if (m.length > 0) return { etat: 'refus', avant, apres: [], motifs: m };
  return { etat: 'a_faire', avant, motifs: [], apres: [
    `ligne du Suivi ${CAS_542.ligneId} : rattachée au bail ${CAS_542.bailId} — SEUL le lien est posé`,
    `inchangés : sa date (${fr(e.ligne.dateSignature)}), ses honoraires (${eu(e.ligne.totalHt)} HT), son mois compté (octobre 2026), ses libellés ; aucune ligne créée`,
    `le bloc 4 de la fiche locataire montre désormais cette ligne ; le Suivi d'octobre 2026 la compte comme avant (une seule fois)`,
  ] };
}
