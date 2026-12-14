import { describe, expect, it } from 'vitest';
import { descripteur, estEnvoyable } from './catalogue';
import {
  basculerTout, basculerUne, caseCochee, casesCochees, demandablesDe, groupesSelecteur, libelleCompteur, MOT_TOUT_DECOCHER, MOT_TOUT_DEMANDER, MOTIF_CIVILITE,
  MOTIF_DESTINATAIRE, MOTIF_RIEN_COCHE, MOTIF_RIEN_DEMANDABLE, MOTIF_SANS_EMAIL, PLAFOND_DEFAUT, provenanceDemande, raisonPasEnvoi, RYTHME_DEFAUT, toutCoche,
} from './selecteur';

/**
 * 🔴🔴 Arno (14/12/2026) — « Complément propriétaire » à tout moment : le sélecteur. « afficher l'ensemble des informations manquantes de la fiche bien
 * et pouvoir les sélectionner indépendamment les unes des autres […] Par défaut aucune information n'est cochée […] un bouton en haut du formulaire
 * "Demander toutes les informations" qui coche tout d'un seul clic. »
 */
const GROUPES = groupesSelecteur({ manquesProprietaire: ['telephone'], manquesBien: ['ascenseur', 'etage', 'chargesCopro', 'dpeClasse'], famille: 'logement',
  nomProprietaire: 'Paul DUPONT' });

describe('🔴 la liste : tout ce qui manque, regroupé comme la fiche, une case par information', () => {
  it('le destinataire d’abord (« Le propriétaire — Prénom NOM »), puis l’encart du bien (« Logement loué »), puis les caractéristiques', () => {
    // 🔴🔴 (Arno, 14/12/2026) le bloc « À compléter par l'agence » en DERNIER (les charges y vont : le sous-groupe « Copropriété », vide, disparaît)
    expect(GROUPES.map((g) => g.titre)).toEqual(['Le propriétaire — Paul DUPONT', 'Logement loué', 'Caractéristiques complémentaires', 'À compléter par l’agence']);
    expect(GROUPES[1]!.sousGroupes.map((s) => s.titre)).toEqual(['Situation']);
  });
  it('chaque information porte sa case si elle se demande ; « paiement des charges » (organisation interne) reste listé, sans case', () => {
    const toutes = GROUPES.flatMap((g) => g.sousGroupes.flatMap((s) => s.infos));
    expect(toutes.map((i) => i.cle).sort()).toEqual(['ascenseur', 'chargesCopro', 'dpeClasse', 'etage', 'telephone']);
    expect(toutes.find((i) => i.cle === 'chargesCopro')).toMatchObject({ demandable: false, libelle: descripteur('chargesCopro')!.libelle });
    for (const i of toutes) expect(i.demandable, i.cle).toBe(estEnvoyable(i.cle));
    expect(demandablesDe(GROUPES)).toEqual(['telephone', 'etage', 'ascenseur', 'dpeClasse']);
  });
  it('🔴🔴 (Arno, 14/12/2026) le bloc de l’agence : à part, sa phrase d’aide, chaque ligne dit POURQUOI ; aucun bloc s’il est vide', () => {
    const agence = GROUPES.at(-1)!;
    expect(agence).toMatchObject({ groupe: 'agence', agence: true, aide: 'Informations que l’agence renseigne elle-même ; elles ne sont pas envoyées au propriétaire.' });
    expect(agence.sousGroupes[0]!.infos.map((i) => [i.cle, i.demandable, i.pourquoi])).toEqual([['chargesCopro', false, descripteur('chargesCopro')!.pourquoiAgence]]);
    // aucune ligne de l'agence ailleurs ; sans information interne, pas de bloc
    expect(GROUPES.slice(0, -1).flatMap((g) => g.sousGroupes.flatMap((s) => s.infos)).every((i) => i.demandable)).toBe(true);
    expect(groupesSelecteur({ manquesProprietaire: [], manquesBien: ['etage'], famille: 'logement', nomProprietaire: 'P' }).some((g) => g.agence === true)).toBe(false);
    // « Entretien à prévoir » : une CASE désormais (CE QU'IL Y AVAIT : une ligne « À compléter par l'agence »)
    const e = groupesSelecteur({ manquesProprietaire: [], manquesBien: ['entretien', 'tfEcheance'], famille: 'logement', nomProprietaire: 'P' });
    expect(demandablesDe(e)).toEqual(['entretien']);
    expect(e.at(-1)!.sousGroupes[0]!.infos.map((i) => i.cle)).toEqual(['tfEcheance']);
  });
});

describe('🔴 rien n’est coché ; « Demander toutes les informations » ; le compteur', () => {
  const tout = demandablesDe(GROUPES);
  it('le premier clic coche tout, le second « Tout décocher » ; une case se coche dans l’ordre de la liste', () => {
    expect(toutCoche([], tout)).toBe(false);
    const coche = basculerTout([], tout);
    expect(coche).toEqual(tout);
    expect(toutCoche(coche, tout)).toBe(true);
    expect(basculerTout(coche, tout)).toEqual([]);
    expect(basculerUne(['dpeClasse'], 'etage', tout)).toEqual(['etage', 'dpeClasse']);
    expect(basculerUne(['etage', 'dpeClasse'], 'etage', tout)).toEqual(['dpeClasse']);
    expect([MOT_TOUT_DEMANDER, MOT_TOUT_DECOCHER]).toEqual(['Demander toutes les informations', 'Tout décocher']);
  });
  it('le compteur', () => {
    expect([0, 1, 4].map(libelleCompteur)).toEqual(['Aucune information demandée', '1 information demandée', '4 informations demandées']);
  });
  it('le rythme prérempli : tous les 2 jours, 5 relances au maximum', () => {
    expect([RYTHME_DEFAUT, PLAFOND_DEFAUT]).toEqual([2, '5']);
  });
});

describe('🔴 l’envoi inactif, et sa raison écrite', () => {
  const dest = { emails: ['paul@exemple.test'], civiliteConnue: true };
  const base = { disponible: true, motifIndisponible: null, destinataire: dest, civiliteChoisie: null, cochees: ['etage'], nbDemandables: 3 };
  it('rien de coché, aucun destinataire, aucun e-mail, civilité à choisir, rien de demandable, page indisponible', () => {
    expect(raisonPasEnvoi(base)).toBeNull();
    expect(raisonPasEnvoi({ ...base, cochees: [] })).toBe(MOTIF_RIEN_COCHE);
    expect(raisonPasEnvoi({ ...base, destinataire: null })).toBe(MOTIF_DESTINATAIRE);
    expect(raisonPasEnvoi({ ...base, destinataire: { ...dest, emails: [] } })).toBe(MOTIF_SANS_EMAIL);
    expect(raisonPasEnvoi({ ...base, destinataire: { ...dest, civiliteConnue: false } })).toBe(MOTIF_CIVILITE);
    expect(raisonPasEnvoi({ ...base, destinataire: { ...dest, civiliteConnue: false }, civiliteChoisie: 'Mme' })).toBeNull();
    expect(raisonPasEnvoi({ ...base, nbDemandables: 0, cochees: [] })).toBe(MOTIF_RIEN_DEMANDABLE);
    expect(raisonPasEnvoi({ ...base, disponible: false, motifIndisponible: 'Page en panne.' })).toBe('Page en panne.');
  });
});

/* 🔴 (14/12/2026) une demande ciblée doit pouvoir se VALIDER : la taxe foncière (montant et année, écrits ensemble) se demande en paire. */
describe('🔴 les paires indissociables : une case, les deux clés', () => {
  const g = groupesSelecteur({ manquesProprietaire: [], manquesBien: ['taxeFonciereMontant', 'taxeFonciereAnnee', 'dpeClasse'], famille: 'logement', nomProprietaire: 'P' });
  const infos = g.flatMap((x) => x.sousGroupes.flatMap((s) => s.infos));
  it('la taxe foncière : UNE case (montant et année) ; les deux clés partent ; comptée UNE fois', () => {
    expect(infos.map((i) => [i.cle, i.cles, i.libelle])).toEqual([
      ['dpeClasse', ['dpeClasse'], descripteur('dpeClasse')!.libelle],
      ['taxeFonciereMontant', ['taxeFonciereMontant', 'taxeFonciereAnnee'], 'Taxe foncière : montant et année du dernier avis'],
    ]);
    const tout = demandablesDe(g);
    expect(tout).toEqual(['dpeClasse', 'taxeFonciereMontant', 'taxeFonciereAnnee']);
    const coche = basculerUne([], ['taxeFonciereMontant', 'taxeFonciereAnnee'], tout);
    expect(coche).toEqual(['taxeFonciereMontant', 'taxeFonciereAnnee']);
    expect(casesCochees(g, coche)).toBe(1);
    expect(caseCochee(infos[1]!, coche)).toBe(true);
    expect(basculerUne(coche, ['taxeFonciereMontant', 'taxeFonciereAnnee'], tout)).toEqual([]);
    expect(casesCochees(g, basculerTout([], tout))).toBe(2);
  });
});

describe('🔴 la provenance d’une demande, dans l’historique de sa ligne', () => {
  it('fiche du bien, écran Compléments ; rien pour la fin d’une saisie (comme avant)', () => {
    expect(provenanceDemande({ origine: 'fiche_bien' })).toBe('depuis la fiche du bien');
    expect(provenanceDemande({ origine: 'ecran_complements' })).toBe('depuis l’écran Compléments propriétaires');
    expect([provenanceDemande({ champs: [] }), provenanceDemande(null), provenanceDemande({ origine: 'inconnue' })]).toEqual([null, null, null]);
  });
});
