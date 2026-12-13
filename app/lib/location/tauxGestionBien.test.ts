import { describe, expect, it } from 'vitest';
import {
  choisirTauxPropose, honorairesMensuelsDuBien, LIBELLE_BASE_CALCUL, libelleTauxGestion, mentionOrigineTaux, motTauxGestion, TAUX_GESTION_REPLI, tauxALaCreation,
  tauxChange, tauxPourSaisie, verifierTauxSaisi, type TauxDuBien,
} from './tauxGestionBien';

/**
 * ══ 🔴🔴 Arno (13/12/2026) — « Je ne vois pas où modifier ou saisir le taux de gestion. Il faut pouvoir le faire pour tous les biens que l'on
 * rentre (chaque bien indépendamment, avec un taux par défaut à 4,5 % HT). » La ligne « Taux de gestion » de la fiche, sa saisie, et la règle
 * du taux proposé. Le cas de référence est ROFFI (mandat n° 452, article 2 : 4,16 % HT des encaissements, 1 215 + 85 € → 54,08 € HT / mois). ══
 */
const roffi = (x: Partial<TauxDuBien> = {}): TauxDuBien =>
  ({ tauxHt: 4.16, base: 'cc', origine: 'bail', loue: true, loyerHc: 1215, provisions: 85, ...x });

describe('🔴🔴 la ligne « Taux de gestion » de la fiche (Arno, 13/12/2026)', () => {
  it('ROFFI : « 4,16 % HT — sur charges comprises — soit 54,08 € HT / mois »', () => {
    expect(libelleTauxGestion(roffi())).toBe('4,16 % HT — sur charges comprises — soit 54,08 € HT / mois');
    expect(honorairesMensuelsDuBien(roffi())).toBeCloseTo(54.08, 10);
  });

  it('avant la correction (4,5 % par défaut) : 58,50 € HT / mois', () => {
    expect(libelleTauxGestion(roffi({ tauxHt: 4.5 }))).toBe('4,5 % HT — sur charges comprises — soit 58,50 € HT / mois');
  });

  it('base hors charges : les provisions ne comptent pas', () => {
    expect(libelleTauxGestion(roffi({ base: 'hc' }))).toBe('4,16 % HT — sur loyer hors charges — soit 50,54 € HT / mois');
  });

  it('rien n’est inventé : loué sans loyer saisi, ou sans locataire', () => {
    expect(libelleTauxGestion(roffi({ loyerHc: null, provisions: null }))).toBe('4,16 % HT — sur charges comprises — loyer de départ à saisir');
    expect(libelleTauxGestion(roffi({ loue: false, loyerHc: null, provisions: null, origine: 'reglage', tauxHt: 4.5 })))
      .toBe('4,5 % HT — sur charges comprises — aucun locataire en place');
    expect(honorairesMensuelsDuBien(roffi({ loue: false }))).toBeNull();
  });

  it('un taux PROPOSÉ le dit en petit ; un taux fixé (bail, bien) ne dit rien', () => {
    expect(mentionOrigineTaux('reglage')).toBe('taux par défaut de l’agence, jamais fixé pour ce bien');
    expect(mentionOrigineTaux('precedente')).toBe('taux de la location précédente, jamais fixé pour ce bail');
    expect(mentionOrigineTaux('wippimmo')).toBe('taux repris de WIPPIMMO, jamais fixé ici');
    expect(mentionOrigineTaux('bail')).toBeNull();
    expect(mentionOrigineTaux('bien')).toBeNull();
  });

  it('le mot du journal et du récapitulatif : le taux et sa base, sans montant', () => {
    expect(motTauxGestion({ tauxHt: 4.5, base: 'cc' })).toBe('4,5 % HT — sur charges comprises');
    expect(motTauxGestion({ tauxHt: 4.16, base: 'hc' })).toBe('4,16 % HT — sur loyer hors charges');
    expect(tauxPourSaisie(4.16)).toBe('4,16');
  });
});

describe('🔴 la saisie du taux (l’écran ET le serveur)', () => {
  it('« 4,16 » ou « 4.16 », base cc / hc', () => {
    expect(verifierTauxSaisi({ tauxHt: '4,16', base: 'cc' })).toEqual({ ok: true, tauxHt: 4.16, base: 'cc' });
    expect(verifierTauxSaisi({ tauxHt: '4.5', base: 'hc' })).toEqual({ ok: true, tauxHt: 4.5, base: 'hc' });
    expect(verifierTauxSaisi({ tauxHt: '100', base: 'cc' })).toEqual({ ok: true, tauxHt: 100, base: 'cc' });
  });

  it('vide, illisible, hors bornes, sans base : refusé, avec la raison', () => {
    expect(verifierTauxSaisi({ tauxHt: '', base: 'cc' })).toEqual({ ok: false, motif: 'Le taux de gestion est obligatoire (ex. 4,5).' });
    expect(verifierTauxSaisi({ tauxHt: '4,5 %', base: 'cc' }).ok).toBe(false);
    /* 🔴 (Arno, 13/12/2026) « taux > 0 et ≤ 100 » : 0 est refusé, comme au-delà de 100. */
    expect(verifierTauxSaisi({ tauxHt: '101', base: 'cc' })).toEqual({ ok: false, motif: 'Le taux de gestion doit être supérieur à 0 et au plus de 100 %.' });
    expect(verifierTauxSaisi({ tauxHt: 0, base: 'cc' })).toEqual({ ok: false, motif: 'Le taux de gestion doit être supérieur à 0 et au plus de 100 %.' });
    expect(verifierTauxSaisi({ tauxHt: '-1', base: 'cc' }).ok).toBe(false);
    expect(verifierTauxSaisi({ tauxHt: '4,5' })).toEqual({ ok: false, motif: 'La base doit être « charges comprises » ou « hors charges ».' });
    expect(verifierTauxSaisi(null).ok).toBe(false);
  });

  it('même taux et même base : rien à écrire ; une base changée suffit', () => {
    expect(tauxChange({ tauxHt: 4.5, base: 'cc' }, { tauxHt: 4.5, base: 'cc' })).toBe(false);
    expect(tauxChange({ tauxHt: 4.5, base: 'cc' }, { tauxHt: 4.5, base: 'hc' })).toBe(true);
    expect(tauxChange({ tauxHt: 4.5, base: 'cc' }, { tauxHt: 4.16, base: 'cc' })).toBe(true);
    expect(tauxChange(null, { tauxHt: 4.5, base: 'cc' })).toBe(true);
  });
});

describe('🔴 le taux PROPOSÉ quand rien n’est fixé : la dernière décision l’emporte', () => {
  const reglage = { tauxHt: 4.5, base: 'cc' as const };
  it('rien : le réglage de l’agence — 4,5 % HT par défaut', () => {
    expect(choisirTauxPropose({ bien: null, bienPlusRecent: false, precedente: null, wippimmo: null, reglage }))
      .toEqual({ tauxHt: 4.5, base: 'cc', origine: 'reglage' });
  });
  it('le taux fixé sur la fiche du bien, avec SA base, s’il est plus récent que la location précédente (ou sans location précédente)', () => {
    expect(choisirTauxPropose({ bien: { tauxHt: 4.16, base: 'hc' }, bienPlusRecent: true, precedente: 5, wippimmo: 6, reglage }))
      .toEqual({ tauxHt: 4.16, base: 'hc', origine: 'bien' });
    expect(choisirTauxPropose({ bien: { tauxHt: 4.16, base: 'cc' }, bienPlusRecent: false, precedente: null, wippimmo: 6, reglage }))
      .toEqual({ tauxHt: 4.16, base: 'cc', origine: 'bien' });
  });
  it('une location précédente plus récente que le taux du bien l’emporte (base du réglage, la règle de toujours)', () => {
    expect(choisirTauxPropose({ bien: { tauxHt: 4.16, base: 'hc' }, bienPlusRecent: false, precedente: 5, wippimmo: 6, reglage }))
      .toEqual({ tauxHt: 5, base: 'cc', origine: 'precedente' });
  });
  it('sans taux du bien ni location précédente : WIPPIMMO, puis le réglage', () => {
    expect(choisirTauxPropose({ bien: null, bienPlusRecent: false, precedente: null, wippimmo: 6, reglage })).toEqual({ tauxHt: 6, base: 'cc', origine: 'wippimmo' });
  });
});

describe('🔴🔴 Arno (13/12/2026) — « Nouveau bien » en gestion : le taux et sa base, obligatoires, 4,5 % HT sur le loyer charges incluses par défaut', () => {
  it('le repli (si le réglage de l’agence n’a pas pu être lu) : 4,5 % HT, charges comprises ; les deux choix de la « Base de calcul », mot pour mot', () => {
    expect(TAUX_GESTION_REPLI).toEqual({ tauxHt: 4.5, base: 'cc' });
    expect(LIBELLE_BASE_CALCUL).toEqual({ cc: 'Loyer charges comprises', hc: 'Loyer hors charges' });
  });
  it('la règle de la création : location seule → aucun ; en gestion depuis l’écran → obligatoire et lisible ; l’ancien contrat → facultatif', () => {
    expect(tauxALaCreation({ enGestion: false, tauxGestion: { tauxHt: '4,5', base: 'cc' }, exiger: true })).toEqual({ etat: 'aucun' });
    expect(tauxALaCreation({ enGestion: true, tauxGestion: { tauxHt: '4,16', base: 'hc' }, exiger: true })).toEqual({ etat: 'ok', tauxHt: 4.16, base: 'hc' });
    expect(tauxALaCreation({ enGestion: true, tauxGestion: undefined, exiger: true })).toEqual({ etat: 'refus', motif: 'Le taux de gestion est obligatoire (ex. 4,5).' });
    expect(tauxALaCreation({ enGestion: true, tauxGestion: { tauxHt: '', base: 'cc' }, exiger: true }).etat).toBe('refus');
    expect(tauxALaCreation({ enGestion: true, tauxGestion: { tauxHt: '0', base: 'cc' }, exiger: true }))
      .toEqual({ etat: 'refus', motif: 'Le taux de gestion doit être supérieur à 0 et au plus de 100 %.' });
    expect(tauxALaCreation({ enGestion: true, tauxGestion: { tauxHt: '4,5' }, exiger: true }))
      .toEqual({ etat: 'refus', motif: 'La base doit être « charges comprises » ou « hors charges ».' });
    expect(tauxALaCreation({ enGestion: true, tauxGestion: undefined, exiger: false })).toEqual({ etat: 'aucun' });
    expect(tauxALaCreation({ enGestion: true, tauxGestion: { tauxHt: '0', base: 'cc' }, exiger: false }).etat).toBe('refus');
  });
});
