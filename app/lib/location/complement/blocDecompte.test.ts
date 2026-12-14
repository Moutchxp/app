import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * ══ 🔴🔴 LE BLOC « DEMANDE DE DÉCOMPTE DE CHARGES ANNUELLE » (Arno, 14/12/2026) ══════════════════════════════════════════════════════════════════════
 * ARNO : « Il faut aussi un bloc spécifique pour une information qu'on ne demande que lorsqu'on doit restituer les 20 % de caution d'un locataire après sa
 * sortie et après la validation des comptes du syndic : le "décompte de charges" validé en dernière Assemblée générale ordinaire, avec un espace pour
 * télécharger le document et le joindre à sa réponse. Appeler ce bloc "Demande de décompte de charges annuelle". Faire une distinction graphique pour bien
 * dissocier ce bloc des autres : c'est la seule information qui ne fait pas partie du formulaire d'un bien, c'est une information complémentaire. »
 * Épreuves : en dernier, partout ; jamais un manque ; JAMAIS coché par « Demander toutes les informations » (à la main seulement) ; une seule case
 * (exercice, date de l'AGO, document) ; le document va avec la date, OBLIGATOIRE quand le bloc est rempli (décision d'Arno, (A)) ; rangé à la validation
 * dans « 4 Syndic › Décomptes de charges › {exercice} » (A) ④ ; distinct (fond, cadre, pastille, badge, icône) en clair et en sombre.
 */
import { BADGE_COMPLEMENTAIRE, BLOCS, descripteur, estComplementaire, groupesRubriques, libellePage, manquesBien, TITRE_BLOC_DECOMPTE, validerReponse } from './catalogue';
import { basculerToutParDefaut, basculerUne, demandablesDe, groupesSelecteur, parDefautDe } from './selecteur';
import { anneePiece, cibleSousLeBien, CLE_PIECE_DECOMPTE, clesAvecPiece, controlerPieces, documentDecompteManquant, libellePiece, MOTIF_DECOMPTE_SANS_DOCUMENT, nomRangement,
  sortePiece } from './pieces';
import { proposablesDuBien } from './catalogue';
import { pageFormulaire } from './rendu';
import { lignesRubriques } from './mails';

const JOUR = '2026-12-14';
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
const DECOMPTE = ['decompteExercice', 'decompteAgo'];

describe('🔴🔴 le bloc, ses deux rubriques, le dernier de tous', () => {
  it('« Demande de décompte de charges annuelle » : le DERNIER bloc du catalogue ; ses rubriques, hors fiche du bien ; les questions du propriétaire', () => {
    expect(BLOCS.at(-1)).toEqual({ bloc: 'decompte', titre: TITRE_BLOC_DECOMPTE });
    expect(TITRE_BLOC_DECOMPTE).toBe('Demande de décompte de charges annuelle');
    expect(BADGE_COMPLEMENTAIRE).toBe('Information complémentaire — hors fiche du bien');
    expect(DECOMPTE.map((c) => [descripteur(c)?.bloc, descripteur(c)?.envoyable, estComplementaire(c)])).toEqual([['decompte', true, true], ['decompte', true, true]]);
    expect([estComplementaire('agoDerniere'), estComplementaire('syndic')]).toEqual([false, false]);
    expect(DECOMPTE.map((c) => libellePage(descripteur(c)!))).toEqual(['Exercice concerné (année de clôture des comptes)', 'Date de l’assemblée générale (AGO) qui a validé ce décompte']);
    const g = groupesRubriques(['decompteAgo', 'decompteExercice', 'taxeFonciereMontant', 'agoDerniere', 'etage'], { famille: 'logement' });
    expect(g.map((x) => x.bloc)).toEqual(['bien', 'ago', 'caracteristiques', 'decompte']);
    expect(g.at(-1)!.champs.map((d) => d.cle)).toEqual(DECOMPTE);
  });
  it('JAMAIS un manque (aucune famille, copropriété ou non) : il ne fait pas partie de la fiche', () => {
    for (const famille of ['logement', 'local', 'parking'] as const) {
      for (const copropriete of [true, null, false]) expect(manquesBien({ famille, copropriete }), `${famille} ${String(copropriete)}`).not.toEqual(expect.arrayContaining(['decompteExercice']));
      expect(manquesBien({ famille }).filter((c) => estComplementaire(c))).toEqual([]);
    }
  });
});

describe('🔴 la réponse du propriétaire : un exercice clos, une AGO passée, l’AGO après la clôture', () => {
  it('exercice 2025, AGO du 12/06/2026 : accepté', () => {
    expect(validerReponse(DECOMPTE, { decompteExercice: '2025', decompteAgo: '2026-06-12' }, JOUR)).toEqual({ ok: true, valeurs: { decompteExercice: 2025, decompteAgo: '2026-06-12' } });
  });
  it('un exercice pas encore clos, une AGO à venir, une AGO AVANT la clôture : refusés, en clair', () => {
    expect(validerReponse(['decompteExercice'], { decompteExercice: '2027' }, JOUR)).toMatchObject({ ok: false, erreurs: { decompteExercice: 'Un exercice déjà clos : une année de 1990 à 2026.' } });
    expect(validerReponse(['decompteAgo'], { decompteAgo: '2027-01-15' }, JOUR)).toMatchObject({ ok: false, erreurs: { decompteAgo: 'La date ne peut pas être dans le futur.' } });
    expect(validerReponse(DECOMPTE, { decompteExercice: '2026', decompteAgo: '2025-06-12' }, JOUR))
      .toMatchObject({ ok: false, erreurs: { decompteAgo: 'L’AGO qui valide un exercice se tient après sa clôture : vérifiez l’exercice ou la date.' } });
  });
});

describe('🔴🔴 le sélecteur : une case, TOUT EN BAS, jamais cochée d’office', () => {
  const groupes = () => groupesSelecteur({ manquesProprietaire: ['prenom'], manquesBien: ['etage', 'tfEcheance', 'agoDerniere'], famille: 'logement', nomProprietaire: 'P',
    proposees: ['agoDerniere', 'agoProchaine', ...DECOMPTE] });
  it('le dernier groupe, après celui de l’agence ; distinct (complémentaire, son badge) ; UNE case pour l’exercice, la date et le document', () => {
    const g = groupes();
    expect(g.map((x) => x.groupe)).toEqual(['identite', 'bien', 'ago', 'agence', 'decompte']);
    const d = g.at(-1)!;
    expect([d.titre, d.complementaire, d.badge]).toEqual(['Demande de décompte de charges annuelle', true, 'Information complémentaire — hors fiche du bien']);
    expect(d.sousGroupes[0]!.infos.map((i) => [i.cle, i.cles, i.libelle, i.demandable, i.parDefaut])).toEqual([
      ['decompteExercice', DECOMPTE, 'Décompte de charges annuel : exercice, date de l’AGO qui l’a validé, document', true, false]]);
    expect(g.filter((x) => x.groupe !== 'decompte').every((x) => x.complementaire === undefined && x.badge === undefined)).toBe(true);
  });
  it('« Demander toutes les informations » ne le coche JAMAIS ; une coche à la main prend les deux rubriques, et « tout demander » la garde', () => {
    const g = groupes(); const tout = demandablesDe(g); const parDefaut = parDefautDe(g);
    expect(parDefaut).not.toEqual(expect.arrayContaining(['decompteExercice']));
    expect(basculerToutParDefaut([], parDefaut, tout)).not.toEqual(expect.arrayContaining(['decompteExercice']));
    const main = basculerUne([], DECOMPTE, tout);
    expect(main).toEqual(DECOMPTE);
    expect(basculerToutParDefaut(main, parDefaut, tout)).toEqual(expect.arrayContaining(DECOMPTE));
  });
});

describe('🔴🔴 le document : avec la date de l’AGO, OBLIGATOIRE quand le bloc est rempli, rangé à la validation', () => {
  it('sa sorte, son intitulé, son année (l’exercice), son nom', () => {
    expect([CLE_PIECE_DECOMPTE, sortePiece('decompteAgo'), sortePiece('decompteExercice'), libellePiece('decompteAgo')]).toEqual(['decompteAgo', 'decompte_charges', null, 'Le décompte de charges']);
    expect(clesAvecPiece(['syndic', ...DECOMPTE])).toEqual(['decompteAgo']);
    expect(anneePiece('decompteAgo', { decompteExercice: 2025, decompteAgo: '2026-06-12' })).toBe(2025);
    expect(nomRangement({ cle: 'decompteAgo', adresse: '8 rue _TEST', annee: 2025, dateInformation: '2026-06-12', recuLe: '2026-12-14T10:00:00Z', type: 'application/pdf' }))
      .toBe('Décompte de charges – 8 rue _TEST – 2025 – 12-06-2026.pdf');
  });
  it('🔴 (A) ④ rangé à la validation : « 4 Syndic › Décomptes de charges › {exercice} », à côté des AG (le même « 4 Syndic »)', () => {
    const c = cibleSousLeBien(781, 'decompte_charges', 2025);
    expect(c.chemin).toBe('4 Syndic › Décomptes de charges › 2025');
    expect(c.niveaux.map((n) => [n.cle, n.sorte, n.niveau, n.nom])).toEqual([['r:781:4', 'rubrique', 6, '4 Syndic'], ['dc:781', 'sous_rubrique', 7, 'Décomptes de charges'],
      ['y:dc:781:2025', 'annee', 8, '2025']]);
    expect(cibleSousLeBien(781, 'ag', 2025).niveaux[0]!.cle).toBe('r:781:4');
  });
  it('🔴🔴 (A) le bloc rempli SANS document : refusé, l’erreur sous le champ « fichier » ; tout le bloc vide : rien à redire (retour partiel)', () => {
    expect(documentDecompteManquant(DECOMPTE, { decompteExercice: 2025, decompteAgo: '2026-06-12' }, [])).toEqual({ piece_decompteAgo: MOTIF_DECOMPTE_SANS_DOCUMENT });
    expect(documentDecompteManquant(DECOMPTE, { decompteExercice: 2025, decompteAgo: '2026-06-12' }, [{ cle: 'decompteAgo' }])).toBeNull();
    expect(documentDecompteManquant(DECOMPTE, { etage: 2 }, [])).toBeNull();
    expect(documentDecompteManquant(['etage'], { decompteExercice: 2025 }, [])).toBeNull();
    expect(MOTIF_DECOMPTE_SANS_DOCUMENT).toBe('Joignez le décompte de charges (PDF, JPG ou PNG) : il est obligatoire quand ce bloc est rempli — sinon, laissez tout le bloc vide.');
  });
  it('🔴🔴 (A) l’exercice sans la date (ou l’inverse) : refusé — tout le bloc, ou rien', () => {
    expect(validerReponse(DECOMPTE, { decompteExercice: '2025' }, JOUR))
      .toMatchObject({ ok: false, erreurs: { decompteAgo: 'Indiquez aussi la date de l’AGO qui a validé ce décompte — ou laissez tout le bloc vide.' } });
    expect(validerReponse(DECOMPTE, { decompteAgo: '2026-06-12' }, JOUR))
      .toMatchObject({ ok: false, erreurs: { decompteExercice: 'Indiquez aussi l’exercice concerné — ou laissez tout le bloc vide.' } });
    expect(validerReponse(DECOMPTE, {}, JOUR)).toEqual({ ok: true, valeurs: {} });
  });
  it('🔴 (A) proposé seulement quand les pièces jointes sont en service (son document est obligatoire)', () => {
    expect(proposablesDuBien({ copropriete: true }, { decompte: false })).toEqual(['agoDerniere', 'agoProchaine']);
    expect(proposablesDuBien({ copropriete: true }, { decompte: true })).toEqual(['agoDerniere', 'agoProchaine', ...DECOMPTE]);
  });
  it('le fichier reçu : accepté avec l’exercice ET la date ; sans l’un d’eux, refusé en clair', () => {
    const f = [{ cle: 'decompteAgo', nom: 'decompte.pdf', taille: 5, octets: PDF }];
    expect(controlerPieces(DECOMPTE, f, { decompteExercice: 2025, decompteAgo: '2026-06-12' })).toMatchObject({ ok: true, pieces: [{ cle: 'decompteAgo', type: 'application/pdf' }] });
    expect(controlerPieces(DECOMPTE, f, { decompteAgo: '2026-06-12' }))
      .toMatchObject({ ok: false, intrus: false, erreurs: { piece_decompteAgo: 'Joignez le décompte avec l’exercice ET la date de l’AGO qui l’a validé.' } });
  });
});

describe('🔴🔴 la page du propriétaire : le bloc DISTINCT, en dernier (avant les commentaires)', () => {
  const h = pageFormulaire({ adresse: '8 rue _TEST', prenom: '_TEST', nom: 'P', action: '#', actionArret: '#', csrf: 'x', pieces: true, famille: 'logement',
    champs: ['syndic', 'agoDerniere', ...DECOMPTE] });
  it('sa section (fond, cadre), son badge et son icône ; l’exercice, la date, le document (jamais dit « facultatif ») ; puis les commentaires', () => {
    expect(h).toContain('<section class="cpl-bloc cpl-bloc--complementaire" data-bloc="decompte"><h2><span class="cpl-pastille" aria-hidden="true">3</span>Demande de décompte de charges annuelle</h2>'
      + '<p class="cpl-badge-complementaire" data-badge-complementaire><svg viewBox="0 0 20 20"');
    expect(h).toContain('Information complémentaire — hors fiche du bien</p>');
    const blocs = [...h.matchAll(/data-bloc="([a-z_]+)"/g)].map((m) => m[1]);
    expect(blocs).toEqual(['bien', 'ago', 'decompte', 'commentaires']);
    const decompte = h.slice(h.indexOf('data-bloc="decompte"'), h.indexOf('data-bloc="commentaires"'));
    for (const n of ['decompteExercice', 'decompteAgo', 'piece_decompteAgo']) expect(decompte, n).toContain(`name="${n}"`);
    expect(decompte).toContain('<span class="cpl-libelle">Le décompte de charges</span>');
    expect(decompte).not.toContain('(facultatif)');
    expect(h).toContain('PV de l’assemblée générale (facultatif)');
    expect(h.match(/class="cpl-bloc cpl-bloc--complementaire"/g)?.length).toBe(1); // une seule section distincte : celle du décompte
  });
  it('ses couleurs, en clair ET en sombre, sur la page elle-même (elle n’a pas la feuille de l’administration)', () => {
    expect(h).toContain('--color-svv-complementaire:#2f6f1f;--color-svv-complementaire-soft:#eef7e6');
    expect(h).toContain('--color-svv-complementaire:#9fd67a;--color-svv-complementaire-soft:#1d2a12');
    expect(h).toContain('.cpl-bloc--complementaire{background:var(--color-svv-complementaire-soft);border:2px solid var(--color-svv-complementaire)}');
  });
});

describe('🔴 les jetons de l’administration : clair, sombre choisi, sombre du système', () => {
  it('« complementaire » et son fond, dans les trois blocs de jetons', () => {
    const css = readFileSync('app/globals.css', 'utf8');
    expect(css.match(/--color-svv-complementaire:/g)?.length).toBe(3);
    expect(css.match(/--color-svv-complementaire-soft:/g)?.length).toBe(3);
    expect(css).toContain('--color-svv-complementaire: #2f6f1f;');
    expect(css.match(/--color-svv-complementaire: #9fd67a;/g)?.length).toBe(2);
  });
});

describe('🔴 le mail au propriétaire : la ligne du bloc nomme le document', () => {
  it('« Demande de décompte de charges annuelle : le décompte … (le document, à joindre), l’exercice concerné et la date de cette AGO » — en dernier', () => {
    expect(lignesRubriques(['etage', ...DECOMPTE, 'agoDerniere'], 'Vos coordonnées', 'logement')).toEqual([
      'Logement loué : étage', 'Assemblée générale (AGO) : dernière AGO',
      'Demande de décompte de charges annuelle : le décompte de charges validé en assemblée générale (le document, à joindre), l’exercice concerné et la date de cette AGO']);
  });
});
