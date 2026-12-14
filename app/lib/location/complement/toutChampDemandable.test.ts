import { describe, expect, it, vi } from 'vitest';
vi.mock('../../db/client', () => ({ query: vi.fn(async () => ({ rows: [] })), withTransaction: vi.fn() }));
import {
  cleDigicodeEntree, clesDigicodesManquants, descripteur, estEnvoyable, libelleBatimentDeCle, libellePage, lireCleDigicodeEntree, validerReponse, VALEUR_AUCUN,
} from './catalogue';
import { champHtml } from './rendu';
import { entretiensApres, entretienDeLEquipement } from './ecritureReponseRepo';
import { saisieDe, valeurLisible } from './suiviRepo';
import { versChamps } from './traitementRepo';
import { sorteConfirmation } from '../saisiesAConfirmer';
import { clavierDuChamp } from '../claviers';
import type { ValeursEncart } from '../encartBien';

/**
 * ══ 🔴🔴 « COMPLÉMENT PROPRIÉTAIRE » — TOUTE INFORMATION MANQUANTE EST DEMANDABLE… OU JUSTIFIÉE (Arno, 14/12/2026) ══════════════════════════════════
 * ARNO : « il y a des informations en attente dans la fiche bien qu'il n'est pas possible de demander au propriétaire, je pense notamment au digicode.
 * À quoi sert ce bloc [« À compléter par l'agence (jamais demandé au propriétaire) : Entretien à prévoir »] ? »
 * Épreuves : le digicode de CHAQUE entrée (un code, ou « Pas de digicode ») ; « Entretien à prévoir » demandable (cases et « Aucun ») ; plus AUCUN champ
 * de la fiche ignoré (chacun est demandable, une ligne de l'agence avec sa raison, ou une non-information dite).
 */
const JOUR = '2026-12-14';

describe('🔴🔴 le digicode de chaque entrée', () => {
  it('la clé d’une entrée : la porte de l’adresse, ou le bâtiment (clé réduite à [a-z0-9_]) ; lue, elle redonne l’entrée ; un digicode pour la saisie', () => {
    expect([cleDigicodeEntree(null), cleDigicodeEntree('a'), cleDigicodeEntree('tour nord'), cleDigicodeEntree('bâtiment é-2')]).toEqual([
      'digicode_commun', 'digicode_b_a', 'digicode_b_tour_nord', 'digicode_b_batiment_e2']);
    expect([lireCleDigicodeEntree('digicode_commun'), lireCleDigicodeEntree('digicode_b_tour_nord'), lireCleDigicodeEntree('digicode'), lireCleDigicodeEntree('digicode_x')])
      .toEqual([{ batiment: null }, { batiment: 'tour_nord' }, null, null]);
    expect(libelleBatimentDeCle('tour_nord')).toBe('TOUR NORD');
    expect(descripteur('digicode_commun')).toMatchObject({ libelle: 'Digicode — porte d’entrée de l’immeuble', type: 'digicode', aValiderToujours: true, envoyable: true });
    expect(descripteur('digicode_b_a')?.libelle).toBe('Digicode — bâtiment A');
    expect([estEnvoyable('digicode_b_a'), sorteConfirmation('digicode_b_a'), clavierDuChamp('digicode_commun', 'digicode')]).toEqual([true, 'digicode', 'pave']);
  });

  it('les entrées SANS code de la fiche : la porte, chaque bâtiment (ceux du registre aussi) ; connue : un code ou « pas de digicode » ; jamais à arbitrer ni un changement prévu', () => {
    const v = (digicode: boolean | null, code: string | null) => ({ digicode, code, etat: { valeur: digicode === null && code === null ? null : { digicode, code } } });
    expect(clesDigicodesManquants({
      commun: v(null, null),
      batiments: [{ cle: 'a', ...v(true, '1234') }, { cle: 'b', ...v(null, null) }, { cle: 'c', ...v(false, null) },
        { cle: 'd', digicode: null, code: null, etat: { valeur: null, aArbitrer: [{}] } }, { cle: 'e', digicode: null, code: null, etat: { valeur: null, aVenir: [{}] } }],
      connus: [{ cle: 'a' }, { cle: 'f' }],
    })).toEqual(['digicode_commun', 'digicode_b_b', 'digicode_b_f']);
    expect(clesDigicodesManquants({ commun: v(true, 'A12B'), batiments: [] })).toEqual([]);
  });

  it('la réponse : un code (en capitales, sans espace), OU « Pas de digicode » (faux) ; les deux à la fois : refusé ; rien : absent', () => {
    const d = ['digicode_commun', 'digicode_b_a'];
    expect(validerReponse(d, { digicode_commun: ' a12 b ', digicode_b_a_aucun: '1' }, JOUR)).toEqual({ ok: true, valeurs: { digicode_commun: 'A12B', digicode_b_a: false } });
    expect(validerReponse(d, { digicode_commun: '1234', digicode_commun_aucun: '1' }, JOUR)).toMatchObject({ ok: false, raison: 'valeur', cles: ['digicode_commun'] });
    expect(validerReponse(d, {}, JOUR)).toEqual({ ok: true, valeurs: {} });
    expect(validerReponse(d, { digicode_commun: '<b>' }, JOUR)).toMatchObject({ ok: false });
    // une case « aucun » d'une rubrique non demandée fait refuser toute la réponse (champ intrus)
    expect(validerReponse(['digicode_commun'], { digicode_b_a_aucun: '1' }, JOUR)).toMatchObject({ ok: false, raison: 'champ' });
  });
});

describe('🔴🔴 « Entretien à prévoir » demandable', () => {
  it('formulé pour le propriétaire ; des cases (chaudière, ramonage, climatisation, VMC) et « Aucun »', () => {
    const d = descripteur('entretien')!;
    expect(libellePage(d)).toBe('Le logement comporte-t-il des équipements à entretenir (chaudière, ramonage, climatisation, VMC…) ?');
    expect((d.options ?? []).map((o) => o.valeur)).toEqual(['chaudiere', 'ramonage', 'climatisation', 'vmc']);
    expect(validerReponse(['entretien'], { entretien_vmc: '1', entretien_chaudiere: '1' }, JOUR)).toEqual({ ok: true, valeurs: { entretien: 'chaudiere,vmc' } });
    expect(validerReponse(['entretien'], { entretien_aucun: '1' }, JOUR)).toEqual({ ok: true, valeurs: { entretien: VALEUR_AUCUN } });
    expect(validerReponse(['entretien'], { entretien_aucun: '1', entretien_vmc: '1' }, JOUR)).toMatchObject({ ok: false, raison: 'valeur' });
    expect(validerReponse(['entretien'], { entretien_piscine: '1' }, JOUR)).toMatchObject({ ok: false, raison: 'champ' });
  });

  it('écrits au « Valider » par le module Entretiens : un entretien par équipement (sans date), jamais en double ; rien de nouveau : rien', () => {
    expect(['chaudiere', 'ramonage', 'climatisation', 'vmc', 'piscine'].map(entretienDeLEquipement)).toEqual([
      { sorte: 'chaudiere', nom: null }, { sorte: 'ramonage', nom: null }, { sorte: 'autre', nom: 'Climatisation' }, { sorte: 'autre', nom: 'VMC' }, null]);
    const deja = [{ sorte: 'chaudiere' as const, nom: null, dateAnniversaire: '2026-03-01', periodiciteMois: 12 }];
    expect(entretiensApres(deja, ['chaudiere', 'vmc'])).toEqual([...deja, { sorte: 'autre', nom: 'VMC', dateAnniversaire: null, periodiciteMois: 12 }]);
    expect(entretiensApres([...deja, { sorte: 'autre', nom: 'vmc', dateAnniversaire: null, periodiciteMois: 12 }], ['vmc', 'chaudiere'])).toBeNull();
  });
});

describe('🔴 la page du propriétaire, le suivi, la revalidation', () => {
  it('la page : le code de l’entrée ET la case « Pas de digicode » (hors du libellé) ; les équipements en cases, et « Aucun »', () => {
    const h = champHtml(descripteur('digicode_b_a')!);
    expect(h).toContain('name="digicode_b_a"');
    expect(h).toContain('<label class="cpl-aucun"><input type="checkbox" name="digicode_b_a_aucun" value="1">');
    expect(h).toContain('Pas de digicode à cette entrée');
    expect(h.indexOf('cpl-aucun')).toBeGreaterThan(h.indexOf('</label>'));
    const e = champHtml(descripteur('entretien')!);
    for (const n of ['entretien_chaudiere', 'entretien_ramonage', 'entretien_climatisation', 'entretien_vmc', 'entretien_aucun']) expect(e, n).toContain(`name="${n}"`);
    expect(e).toContain('Le logement comporte-t-il des équipements à entretenir');
  });
  it('le suivi : « Pas de digicode à cette entrée », les noms des équipements ; « Modifier » rouvre les bonnes cases ; la revalidation ne lit jamais « non » comme un code', () => {
    expect([valeurLisible('digicode_b_a', false), valeurLisible('digicode_b_a', 'A12B'), valeurLisible('entretien', 'chaudiere,vmc'), valeurLisible('entretien', 'aucun')])
      .toEqual(['Pas de digicode à cette entrée', 'A12B', 'Chaudière, VMC', 'Aucun équipement à entretenir']);
    expect([saisieDe('digicode_commun', false), saisieDe('entretien', 'ramonage,vmc')]).toEqual([{ digicode_commun_aucun: '1' }, { entretien_ramonage: '1', entretien_vmc: '1' }]);
    const champs = versChamps({ digicode_commun: false, digicode_b_a: 'A12B', entretien: 'aucun' });
    expect(champs).toEqual({ digicode_commun_aucun: '1', digicode_b_a: 'A12B', entretien_aucun: '1' });
    expect(validerReponse(['digicode_commun', 'digicode_b_a', 'entretien'], champs, JOUR)).toEqual({ ok: true, valeurs: { digicode_commun: false, digicode_b_a: 'A12B', entretien: 'aucun' } });
  });
});

/**
 * 🔴🔴 LA GARDE : CHAQUE CHAMP DE LA FICHE DU BIEN est (a) une information demandable au propriétaire, (b) une ligne du bloc « À compléter par l'agence » avec
 * sa raison, ou (c) une NON-INFORMATION (dite ici, avec sa raison). Le type force la liste COMPLÈTE : un nouveau champ de fiche ne compile pas tant qu'il
 * n'est pas classé.
 */
const COUVERTURE: Record<keyof ValeursEncart, { rubriques: readonly string[] } | { pourquoi: string }> = {
  categorie: { pourquoi: 'La famille du bien : choisie par l’agence à la création (le complément demande le TYPE précis).' },
  adresse: { pourquoi: 'L’adresse du bien : tenue par WIPPIMMO ou saisie à la création ; la page du propriétaire la montre.' },
  codePostal: { pourquoi: 'Partie de l’adresse du bien.' }, commune: { pourquoi: 'Partie de l’adresse du bien.' },
  assurancePno: { rubriques: ['assurancePno'] }, pnoDateAnniversaire: { rubriques: ['pnoDateAnniversaire'] },
  pnoPeriodicite: { pourquoi: 'La périodicité du suivi (12 mois par défaut) : un réglage de l’agence, jamais vide à l’écran.' },
  tfDateAnniversaire: { rubriques: ['tfEcheance'] },
  tfPeriodicite: { pourquoi: 'La périodicité du suivi (12 mois par défaut) : un réglage de l’agence, jamais vide à l’écran.' },
  etage: { rubriques: ['etage'] }, porte: { rubriques: ['porte', 'numeroPlace'] }, numLotCopro: { rubriques: ['numLotCopro'] },
  surfaceCarrezM2: { rubriques: ['surfaceCarrezM2'] }, surfaceExterieureM2: { rubriques: ['surfaceExterieureM2'] }, typeLogement: { rubriques: ['typeLogement'] },
  typeLocal: { rubriques: ['typeLocal'] }, parkingSituation: { rubriques: ['parkingSituation'] }, parkingType: { rubriques: ['parkingType'] }, meuble: { rubriques: ['meuble'] },
  nombrePieces: { rubriques: ['nombrePieces'] }, surfaceHabitableM2: { rubriques: ['surfaceHabitableM2'] }, surfaceM2: { rubriques: ['surfaceM2'] },
  epoqueConstruction: { rubriques: ['epoqueConstruction'] }, chauffage: { rubriques: ['chauffage'] }, batiment: { rubriques: ['batiment'] }, escalier: { rubriques: ['escalier'] },
  precisionAcces: { rubriques: ['precisionAcces'] }, ascenseur: { rubriques: ['ascenseur'] },
  digicode: { rubriques: ['digicode_commun', 'digicode_b_a'] }, digicodeCode: { rubriques: ['digicode_commun', 'digicode_b_a'] },
  syndicId: { rubriques: ['syndic'] }, syndicNom: { rubriques: ['syndic'] }, chargesCopro: { rubriques: ['chargesCopro'] }, idFiscal: { rubriques: ['idFiscal'] },
  derniereAg: { rubriques: ['derniereAg'] }, copropriete: { rubriques: ['copropriete'] },
  syndicContacts: { pourquoi: 'Un AJOUT de la saisie (contacts du syndic désignés pour ce bien) : la lecture du bien le rend toujours vide.' },
  dpeClasse: { rubriques: ['dpeClasse'] }, dpeDate: { rubriques: ['dpeDate'] },
  entretienAPrevoir: { rubriques: ['entretien'] }, entretiens: { rubriques: ['entretien', 'entretien_7_chaudiere'] },
  commentaire: { pourquoi: 'Une note interne facultative de l’agence, pas une information manquante.' },
};

describe('🔴🔴 plus AUCUN champ vide de la fiche n’est ignoré', () => {
  it('chaque champ : une rubrique du complément (demandable, ou ligne de l’agence AVEC sa raison), ou une non-information dite', () => {
    for (const [champ, c] of Object.entries(COUVERTURE)) {
      if ('pourquoi' in c) { expect(c.pourquoi.length, champ).toBeGreaterThan(20); continue; }
      for (const r of c.rubriques) {
        const d = descripteur(r);
        expect(d, `${champ} → ${r}`).toBeDefined();
        if (!d!.envoyable) expect(d!.pourquoiAgence ?? '', `${champ} → ${r} : la raison de la ligne de l’agence`).not.toBe('');
      }
    }
  });
});

describe('🔴 l’ordre du formulaire', () => {
  it('le digicode d’une entrée à la place du champ « digicode » (la porte, puis les bâtiments) ; la date d’un entretien après « Entretien à prévoir »', async () => {
    const { ordonner } = await import('./catalogue');
    expect(ordonner(['etage', 'digicode_b_b', 'precisionAcces', 'digicode_commun', 'batiment', 'digicode_b_a'])).toEqual([
      'etage', 'batiment', 'digicode_commun', 'digicode_b_a', 'digicode_b_b', 'precisionAcces']);
    expect(ordonner(['entretien_7_chaudiere', 'dpeClasse', 'entretien', 'taxeFonciereMontant'])).toEqual(['dpeClasse', 'taxeFonciereMontant', 'entretien', 'entretien_7_chaudiere']);
  });
});
