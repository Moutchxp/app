import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * ══ 🔴🔴 LE BLOC « DEMANDE DE DÉCOMPTE DE CHARGES ANNUELLE » (Arno, 14/12/2026) ══════════════════════════════════════════════════════════════════════
 * ARNO : « Il faut aussi un bloc spécifique pour une information qu'on ne demande que lorsqu'on doit restituer les 20 % de caution d'un locataire après sa
 * sortie et après la validation des comptes du syndic : le "décompte de charges" validé en dernière Assemblée générale ordinaire, avec un espace pour
 * télécharger le document et le joindre à sa réponse. Appeler ce bloc "Demande de décompte de charges annuelle". Faire une distinction graphique pour bien
 * dissocier ce bloc des autres : c'est la seule information qui ne fait pas partie du formulaire d'un bien, c'est une information complémentaire. »
 * Épreuves : en dernier, partout ; jamais un manque ; JAMAIS coché par « Demander toutes les informations » (à la main seulement) ; une seule case
 * (date de clôture des comptes quand la copropriété ne l'a pas, date de l'AGO, document) ; le document va avec la date, OBLIGATOIRE quand le bloc est rempli
 * (décision d'Arno, (A)) ; rangé à la validation dans « 4 Syndic › Décomptes de charges › {exercice} » (A) ④ ; distinct (fond, cadre, pastille, badge,
 * icône) en clair et en sombre. 🔴🔴 (Arno, 15/12/2026) plus d'« exercice concerné » : il se DÉDUIT de la date de l'AGO et de la date de clôture.
 */
import { BADGE_COMPLEMENTAIRE, BLOCS, descripteur, estComplementaire, groupesRubriques, libellePage, manquesBien, TITRE_BLOC_DECOMPTE, validerReponse } from './catalogue';
import { basculerToutParDefaut, basculerUne, demandablesDe, groupesSelecteur, parDefautDe } from './selecteur';
import { anneePiece, cibleSousLeBien, CLE_PIECE_DECOMPTE, clesAvecPiece, controlerPieces, documentDecompteManquant, libellePiece, MOTIF_DECOMPTE_SANS_DOCUMENT, nomRangement,
  sortePiece } from './pieces';
import { proposablesDuBien } from './catalogue';
import { pageFormulaire } from './rendu';
import { exerciceDuDecompte, lireJourMois } from './clotureComptes';
import { lignesRubriques } from './mails';

const JOUR = '2026-12-14';
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
const DECOMPTE = ['decompteCloture', 'decompteAgo'];

describe('🔴🔴 le bloc, ses deux rubriques, le dernier de tous', () => {
  it('« Demande de décompte de charges annuelle » : le DERNIER bloc du catalogue ; ses rubriques, hors fiche du bien ; les questions du propriétaire', () => {
    expect(BLOCS.at(-1)).toEqual({ bloc: 'decompte', titre: TITRE_BLOC_DECOMPTE });
    expect(TITRE_BLOC_DECOMPTE).toBe('Demande de décompte de charges annuelle');
    expect(BADGE_COMPLEMENTAIRE).toBe('Information complémentaire — hors fiche du bien');
    expect(DECOMPTE.map((c) => [descripteur(c)?.bloc, descripteur(c)?.envoyable, estComplementaire(c)])).toEqual([['decompte', true, true], ['decompte', true, true]]);
    expect([estComplementaire('agoDerniere'), estComplementaire('syndic')]).toEqual([false, false]);
    expect(DECOMPTE.map((c) => libellePage(descripteur(c)!))).toEqual(['Date de clôture annuelle des comptes de la copropriété', 'Date de l’assemblée générale (AGO) qui a validé ce décompte']);
    const g = groupesRubriques(['decompteAgo', 'decompteCloture', 'taxeFonciereMontant', 'agoDerniere', 'etage'], { famille: 'logement' });
    expect(g.map((x) => x.bloc)).toEqual(['bien', 'ago', 'caracteristiques', 'decompte']);
    expect(g.at(-1)!.champs.map((d) => d.cle)).toEqual(DECOMPTE);
  });
  it('JAMAIS un manque (aucune famille, copropriété ou non) : il ne fait pas partie de la fiche', () => {
    for (const famille of ['logement', 'local', 'parking'] as const) {
      for (const copropriete of [true, null, false]) expect(manquesBien({ famille, copropriete }), `${famille} ${String(copropriete)}`).not.toEqual(expect.arrayContaining(['decompteCloture']));
      expect(manquesBien({ famille }).filter((c) => estComplementaire(c))).toEqual([]);
    }
  });
});

describe('🔴🔴 (Arno, 15/12/2026) la réponse du propriétaire : la date de clôture des comptes, une AGO passée ; plus d’exercice', () => {
  it('clôture « 31/12 », AGO du 12/06/2026 : accepté ; la clôture s’écrit aussi 3112, 31.12, 31-12 ou 1/7', () => {
    expect(validerReponse(DECOMPTE, { decompteCloture: '31/12', decompteAgo: '2026-06-12' }, JOUR)).toEqual({ ok: true, valeurs: { decompteCloture: '31/12', decompteAgo: '2026-06-12' } });
    expect(['3112', '31.12', '31-12', ' 31 / 12 ', '1/7'].map((t) => (lireJourMois(t) as { valeur?: string }).valeur)).toEqual(['31/12', '31/12', '31/12', '31/12', '01/07']);
  });
  it('une clôture qui n’existe pas chaque année (29/02), illisible, une AGO à venir : refusées, en clair', () => {
    expect(validerReponse(['decompteCloture'], { decompteCloture: '29/02' }, JOUR)).toMatchObject({ ok: false, erreurs: { decompteCloture: 'Ce jour n’existe pas chaque année dans ce mois (le 29/02 n’est pas accepté).' } });
    expect(validerReponse(['decompteCloture'], { decompteCloture: 'décembre' }, JOUR)).toMatchObject({ ok: false, erreurs: { decompteCloture: 'Le jour et le mois, par exemple 31/12.' } });
    expect(validerReponse(['decompteCloture'], { decompteCloture: '32/01' }, JOUR)).toMatchObject({ ok: false });
    expect(validerReponse(['decompteAgo'], { decompteAgo: '2027-01-15' }, JOUR)).toMatchObject({ ok: false, erreurs: { decompteAgo: 'La date ne peut pas être dans le futur.' } });
  });
  it('« Exercice concerné » n’est plus exigé : une demande d’avant qui le porte accepte la seule date de l’AGO ; un exercice encore envoyé est ignoré', () => {
    expect(validerReponse(['decompteExercice', 'decompteAgo'], { decompteAgo: '2026-06-12' }, JOUR)).toEqual({ ok: true, valeurs: { decompteAgo: '2026-06-12' } });
    expect(validerReponse(['decompteExercice', 'decompteAgo'], { decompteExercice: '2025', decompteAgo: '2026-06-12' }, JOUR)).toEqual({ ok: true, valeurs: { decompteAgo: '2026-06-12' } });
  });
  it('l’EXERCICE se déduit : le dernier arrêté des comptes AVANT l’AGO (l’année de cet arrêté) ; sans arrêté, inconnu', () => {
    expect(exerciceDuDecompte('2026-06-12', { jour: 31, mois: 12 })).toBe(2025);
    expect(exerciceDuDecompte('2026-06-12', { jour: 30, mois: 6 })).toBe(2025);
    expect(exerciceDuDecompte('2026-11-15', { jour: 30, mois: 6 })).toBe(2026);
    expect(exerciceDuDecompte('2026-06-30', { jour: 30, mois: 6 })).toBe(2025); // une AGO le jour même ne valide pas cet exercice
    expect(exerciceDuDecompte('2026-06-12', null)).toBeNull();
  });
});

describe('🔴🔴 le sélecteur : une case, TOUT EN BAS, jamais cochée d’office', () => {
  const groupes = () => groupesSelecteur({ manquesProprietaire: ['prenom'], manquesBien: ['etage', 'tfEcheance', 'agoDerniere'], famille: 'logement', nomProprietaire: 'P',
    proposees: ['agoDerniere', 'agoProchaine', ...DECOMPTE] });
  it('le dernier groupe, après celui de l’agence ; distinct (complémentaire, son badge) ; UNE case pour la clôture, la date et le document', () => {
    const g = groupes();
    expect(g.map((x) => x.groupe)).toEqual(['identite', 'bien', 'ago', 'agence', 'decompte']);
    const d = g.at(-1)!;
    expect([d.titre, d.complementaire, d.badge]).toEqual(['Demande de décompte de charges annuelle', true, 'Information complémentaire — hors fiche du bien']);
    expect(d.sousGroupes[0]!.infos.map((i) => [i.cle, i.cles, i.libelle, i.demandable, i.parDefaut])).toEqual([
      ['decompteCloture', DECOMPTE, 'Décompte de charges annuel : date de clôture des comptes, date de l’AGO qui l’a validé, document', true, false]]);
    expect(g.filter((x) => x.groupe !== 'decompte').every((x) => x.complementaire === undefined && x.badge === undefined)).toBe(true);
  });
  it('« Demander toutes les informations » ne le coche JAMAIS ; une coche à la main prend les deux rubriques, et « tout demander » la garde', () => {
    const g = groupes(); const tout = demandablesDe(g); const parDefaut = parDefautDe(g);
    expect(parDefaut).not.toEqual(expect.arrayContaining(['decompteCloture']));
    expect(basculerToutParDefaut([], parDefaut, tout)).not.toEqual(expect.arrayContaining(['decompteAgo']));
    const main = basculerUne([], DECOMPTE, tout);
    expect(main).toEqual(DECOMPTE);
    expect(basculerToutParDefaut(main, parDefaut, tout)).toEqual(expect.arrayContaining(DECOMPTE));
  });
});

describe('🔴🔴 le document : avec la date de l’AGO, OBLIGATOIRE quand le bloc est rempli, rangé à la validation', () => {
  it('sa sorte, son intitulé, son année (l’exercice), son nom', () => {
    expect([CLE_PIECE_DECOMPTE, sortePiece('decompteAgo'), sortePiece('decompteCloture'), libellePiece('decompteAgo')]).toEqual(['decompteAgo', 'decompte_charges', null, 'Le décompte de charges']);
    expect(clesAvecPiece(['syndic', ...DECOMPTE])).toEqual(['decompteAgo']);
    // 🔴🔴 (15/12/2026) l'année (l'exercice) : celui d'une demande d'avant ; sinon déduit — la clôture de la réponse, sinon celle de la copropriété
    expect(anneePiece('decompteAgo', { decompteExercice: 2025, decompteAgo: '2026-06-12' })).toBe(2025);
    expect(anneePiece('decompteAgo', { decompteCloture: '31/12', decompteAgo: '2026-06-12' })).toBe(2025);
    expect(anneePiece('decompteAgo', { decompteAgo: '2026-11-15' }, { arrete: { jour: 30, mois: 6 } })).toBe(2026);
    expect(anneePiece('decompteAgo', { decompteAgo: '2026-11-15' })).toBeNull();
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
    expect(documentDecompteManquant(DECOMPTE, { decompteCloture: '31/12', decompteAgo: '2026-06-12' }, [])).toEqual({ piece_decompteAgo: MOTIF_DECOMPTE_SANS_DOCUMENT });
    expect(documentDecompteManquant(['decompteAgo'], { decompteAgo: '2026-06-12' }, [])).toEqual({ piece_decompteAgo: MOTIF_DECOMPTE_SANS_DOCUMENT });
    expect(documentDecompteManquant(DECOMPTE, { decompteCloture: '31/12', decompteAgo: '2026-06-12' }, [{ cle: 'decompteAgo' }])).toBeNull();
    expect(documentDecompteManquant(DECOMPTE, { etage: 2 }, [])).toBeNull();
    expect(documentDecompteManquant(['etage'], { decompteCloture: '31/12' }, [])).toBeNull();
    expect(MOTIF_DECOMPTE_SANS_DOCUMENT).toBe('Joignez le décompte de charges (PDF, JPG ou PNG) : il est obligatoire quand ce bloc est rempli — sinon, laissez tout le bloc vide.');
  });
  it('🔴🔴 (A) la clôture sans la date (ou l’inverse) : refusé — tout le bloc, ou rien ; la clôture non demandée (la copropriété l’a) : la date seule suffit', () => {
    expect(validerReponse(DECOMPTE, { decompteCloture: '31/12' }, JOUR))
      .toMatchObject({ ok: false, erreurs: { decompteAgo: 'Indiquez aussi la date de l’AGO qui a validé ce décompte — ou laissez tout le bloc vide.' } });
    expect(validerReponse(DECOMPTE, { decompteAgo: '2026-06-12' }, JOUR))
      .toMatchObject({ ok: false, erreurs: { decompteCloture: 'Indiquez aussi la date de clôture des comptes de la copropriété — ou laissez tout le bloc vide.' } });
    expect(validerReponse(DECOMPTE, {}, JOUR)).toEqual({ ok: true, valeurs: {} });
    expect(validerReponse(['decompteAgo'], { decompteAgo: '2026-06-12' }, JOUR)).toEqual({ ok: true, valeurs: { decompteAgo: '2026-06-12' } });
  });
  it('🔴 (A) proposé seulement quand les pièces jointes sont en service (son document est obligatoire)', () => {
    expect(proposablesDuBien({ copropriete: true }, { decompte: false })).toEqual(['agoDerniere', 'agoProchaine']);
    expect(proposablesDuBien({ copropriete: true }, { decompte: true })).toEqual(['agoDerniere', 'agoProchaine', ...DECOMPTE]);
    // 🔴🔴 (15/12/2026) la copropriété a sa date de clôture : elle ne se demande pas
    expect(proposablesDuBien({ copropriete: true }, { decompte: true, clotureConnue: true })).toEqual(['agoDerniere', 'agoProchaine', 'decompteAgo']);
  });
  it('le fichier reçu : accepté avec la date de l’AGO ; sans elle, refusé en clair', () => {
    const f = [{ cle: 'decompteAgo', nom: 'decompte.pdf', taille: 5, octets: PDF }];
    expect(controlerPieces(DECOMPTE, f, { decompteCloture: '31/12', decompteAgo: '2026-06-12' })).toMatchObject({ ok: true, pieces: [{ cle: 'decompteAgo', type: 'application/pdf' }] });
    expect(controlerPieces(['decompteAgo'], f, { decompteAgo: '2026-06-12' })).toMatchObject({ ok: true });
    expect(controlerPieces(DECOMPTE, f, { decompteCloture: '31/12' }))
      .toMatchObject({ ok: false, intrus: false, erreurs: { piece_decompteAgo: 'Joignez le décompte avec la date de l’AGO qui l’a validé.' } });
  });
});

describe('🔴🔴 la page du propriétaire : le bloc DISTINCT, en dernier (avant les commentaires)', () => {
  const h = pageFormulaire({ adresse: '8 rue _TEST', prenom: '_TEST', nom: 'P', action: '#', actionArret: '#', csrf: 'x', pieces: true, famille: 'logement',
    champs: ['syndic', 'agoDerniere', ...DECOMPTE] });
  it('sa section (fond, cadre) ; la clôture, la date, le document (jamais dit « facultatif ») ; puis les commentaires', () => {
    // 🔴🔴 (Arno, 15/12/2026, après-midi) « Supprimer le cartouche vert, c'est une note interne » — CE QU'IL Y AVAIT : le badge « Information complémentaire —
    //    hors fiche du bien » et son icône sous le titre du bloc
    expect(h).toContain('<section class="cpl-bloc cpl-bloc--complementaire" data-bloc="decompte"><h2><span class="cpl-pastille" aria-hidden="true">3</span>Demande de décompte de charges annuelle</h2>'
      + '<div class="cpl-grille">');
    const affiche = h.replace(/<style>[\s\S]*?<\/style>/g, '');
    expect(affiche).not.toContain('Information complémentaire — hors fiche du bien');
    expect(affiche).not.toContain('data-badge-complementaire');
    const blocs = [...h.matchAll(/data-bloc="([a-z_]+)"/g)].map((m) => m[1]);
    expect(blocs).toEqual(['bien', 'ago', 'decompte', 'commentaires']);
    const decompte = h.slice(h.indexOf('data-bloc="decompte"'), h.indexOf('data-bloc="commentaires"'));
    for (const n of ['decompteCloture', 'decompteAgo', 'piece_decompteAgo']) expect(decompte, n).toContain(`name="${n}"`);
    expect(decompte).toContain('placeholder="ex. 31/12"');
    expect(decompte).not.toContain('decompteExercice');
    // 🔴🔴 (15/12/2026) une demande d'avant qui porte l'exercice : il n'est plus posé
    const ancienne = pageFormulaire({ adresse: '8 rue _TEST', prenom: '_TEST', nom: 'P', action: '#', actionArret: '#', csrf: 'x', pieces: true, famille: 'logement',
      champs: ['decompteExercice', 'decompteAgo'] });
    expect(ancienne).not.toContain('name="decompteExercice"');
    expect(ancienne).toContain('name="decompteAgo"');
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
  it('« … le décompte … (le document, à joindre), la date de clôture des comptes de la copropriété et la date de cette AGO » — la clôture seulement si elle est demandée', () => {
    expect(lignesRubriques(['etage', ...DECOMPTE, 'agoDerniere'], 'Vos coordonnées', 'logement')).toEqual([
      'Logement loué : étage', 'Assemblée générale (AGO) : dernière AGO',
      'Demande de décompte de charges annuelle : le décompte de charges validé en assemblée générale (le document, à joindre), la date de clôture des comptes de la copropriété et la date de cette AGO']);
    expect(lignesRubriques(['decompteAgo'], 'Vos coordonnées', 'logement')).toEqual([
      'Demande de décompte de charges annuelle : le décompte de charges validé en assemblée générale (le document, à joindre) et la date de cette AGO']);
    // une demande d'avant : plus d'« exercice concerné »
    expect(lignesRubriques(['decompteExercice', 'decompteAgo'], 'Vos coordonnées', 'logement').join(' ')).not.toContain('exercice');
  });
});
