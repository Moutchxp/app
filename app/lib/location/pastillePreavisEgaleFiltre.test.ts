import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compterPreavisEnAlerte } from './previsite';
import { compterAlertesPreavis, filtresLignes, lignePasseFiltre, type FaitsLigne } from './statutLignePreavis';

/* ══ 🔴🔴 Arno (06/12/2026) — la pastille « Préavis » du menu de la Gestion = EXACTEMENT le filtre « Alerte préavis » de la liste ══════════════
   Même jeu de données, même personne, préavis de TEST compris (un seul état du suivi, 05/12/2026 ; remplace la règle du 14/11 pour ce compteur). */
const MAINT = '2026-12-06 10:00';
const rdv = (jour: string) => ({ jour, heure: '10:00' });
const LIGNES: (FaitsLigne & { test?: boolean })[] = [
  { previsite: { statut: 'alerte' } },                                                          // 11e jour sans pré-visite
  { previsite: { statut: 'alerte' }, test: true },                                              // la même, préavis de TEST
  { previsite: { statut: 'programmee', tousRefusent: true, rdv: rdv('2099-01-01') } },          // personne n'a accepté
  { previsite: { statut: 'programmee', tousRefusent: true, rdv: rdv('2099-01-01') }, test: true },
  { previsite: { statut: 'programmee', rdv: rdv('2026-12-01') } },                              // compte rendu à faire
  { previsite: { statut: 'effectuee', rdv: rdv('2026-11-20') }, edls: { jour: '2026-12-02', heure: '11:00' } }, // sortie à valider
  { previsite: { statut: 'programmee', rdv: rdv('2026-12-01') }, edls: { jour: '2026-12-02', heure: '10:00' }, test: true }, // deux alertes : une fois
  { previsite: { statut: 'programmee', rdv: rdv('2099-01-01') } },                              // à venir : rien
  { previsite: { statut: 'recu' } },                                                            // rien
  { previsite: { statut: 'effectuee', rdv: rdv('2026-11-20') }, edls: { jour: '2026-12-02', heure: '11:00' }, sortieValidee: true }, // validée : rien
];
const nombreDuFiltre = (l: readonly FaitsLigne[], m?: string): number => filtresLignes(l, m).find((f) => f.filtre === 'alerte')?.nombre ?? 0;

describe('🔴🔴 06/12/2026 — pastille « Préavis » du menu = filtre « Alerte préavis »', () => {
  it('même nombre sur le même jeu de données, préavis de TEST compris (7)', () => {
    expect(nombreDuFiltre(LIGNES, MAINT)).toBe(7);
    expect(compterPreavisEnAlerte(LIGNES, MAINT)).toBe(nombreDuFiltre(LIGNES, MAINT));
    expect(compterAlertesPreavis(LIGNES, MAINT)).toBe(7);
  });
  it('le filtre « Alerte préavis » montre exactement les lignes comptées', () => {
    expect(LIGNES.filter((l) => lignePasseFiltre(l, new Set(['alerte']), MAINT)).length).toBe(compterPreavisEnAlerte(LIGNES, MAINT));
  });
  it('égalité sur chaque sous-ensemble (chaque ligne seule, sans et avec le moment présent)', () => {
    for (const l of LIGNES) for (const m of [undefined, MAINT]) expect(compterPreavisEnAlerte([l], m)).toBe(nombreDuFiltre([l], m));
  });
  it('« Personne n’a accepté la pré-visite » est dans le filtre (il était déjà dans la pastille depuis le 10/11)', () => {
    expect(lignePasseFiltre({ previsite: { statut: 'programmee', tousRefusent: true } }, new Set(['alerte']))).toBe(true);
  });
  it('la pastille du menu lit la même route que la liste et la même fonction (aucun second calcul)', () => {
    const synchro = readFileSync('app/(admin)/admin/(protected)/location/preavisSynchro.ts', 'utf8');
    expect(synchro).toContain('compterPreavisEnAlerte(d.data.lignes');
    const src = readFileSync('app/lib/location/previsite.ts', 'utf8');
    expect(src).toContain('return compterAlertesPreavis(lignes, maintenant);');
    expect(src).not.toMatch(/compterPreavisEnAlerte[\s\S]{0,400}test !== true/);
  });
});
