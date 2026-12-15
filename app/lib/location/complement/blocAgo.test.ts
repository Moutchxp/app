import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 LE BLOC « ASSEMBLÉE GÉNÉRALE (AGO) » (Arno, 14/12/2026) ══════════════════════════════════════════════════════════════════════════════════════
 * ARNO : « Il faut ajouter un bloc qui demande spécifiquement la date de la dernière ou prochaine AGO et permettre d'ajouter une pièce jointe. Un bloc
 * spécifique uniquement pour cette demande, car on pourra tous les ans envoyer aux propriétaires une demande pour obtenir la date de la prochaine AGO et
 * l'envoi de l'AGO : on doit pouvoir demander la dernière AGO et/ou la prochaine (les deux en même temps possible). »
 * Épreuves : deux cases indépendantes (cochables ensemble) ; proposées même quand la fiche a une date d'AG, jamais cochées par « tout demander » ; la
 * « dernière AG » du bloc (D) n'est plus demandée (un seul endroit) ; dates (dernière : passée, prochaine : à venir) ; PV et convocation rangés au même
 * endroit ; la prochaine AGO écrite dans l'historique des AG (officielle), jamais en double.
 */
const base = vi.hoisted(() => ({ historique: true, entrees: [] as unknown[], ajouts: [] as unknown[], journal: [] as unknown[][] }));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, p: unknown[]) => { if (sql.includes('INSERT INTO gestion_journal')) base.journal.push(p); return { rows: [] }; }),
  withTransaction: vi.fn(),
}));
vi.mock('../agCoproprieteRepo', () => ({
  historiqueAgDisponible: vi.fn(async () => base.historique),
  coproprieteDeCle: vi.fn(async () => ({ id: 12, libelle: 'COPRO _TEST' })),
  entreesAg: vi.fn(async () => base.entrees),
  ajouterEntreesAg: vi.fn(async (_q: unknown, cible: unknown, entrees: unknown[], origine: unknown) => { base.ajouts.push({ cible, entrees, origine }); return entrees.length; }),
  contexteAgDuLot: vi.fn(), coproprietesPourLot: vi.fn(),
}));
import { descripteur, groupesRubriques, libellePage, manquesBien, proposablesDuBien, validerReponse } from './catalogue';
import { basculerToutParDefaut, demandablesDe, groupesSelecteur, parDefautDe } from './selecteur';
import { cibleSousLeBien, libellePiece, nomRangement, sortePiece } from './pieces';
import { pageFormulaire } from './rendu';
import { enregistrerProchaineAg } from '../immeubleAgRepo';

const JOUR = '2026-12-14';
beforeEach(() => { base.historique = true; base.entrees = []; base.ajouts = []; base.journal = []; });

describe('🔴🔴 deux rubriques, un bloc à part', () => {
  it('« Dernière AGO » et « Prochaine AGO », dans le bloc « Assemblée générale (AGO) », la question du propriétaire', () => {
    expect([descripteur('agoDerniere')?.bloc, descripteur('agoProchaine')?.bloc]).toEqual(['ago', 'ago']);
    // 🔴🔴 (Arno, 14/12/2026, soir) « ajouter cette remarque pour le propriétaire "si elle est connue" » — CE QU'IL Y AVAIT : « … ordinaire (AGO) » seul
    expect([libellePage(descripteur('agoDerniere')!), libellePage(descripteur('agoProchaine')!)]).toEqual([
      'Date de la dernière assemblée générale ordinaire (AGO)', 'Date de la prochaine assemblée générale ordinaire (AGO), si elle est connue']);
    expect(descripteur('agoProchaine')?.libelle).toBe('Prochaine AGO (si elle est connue)');
    const g = groupesRubriques(['agoProchaine', 'agoDerniere', 'etage'], { famille: 'logement' });
    expect(g.map((x) => x.titre)).toEqual(['Logement loué', 'Assemblée générale (AGO)']);
    expect(g[1]!.champs.map((d) => d.cle)).toEqual(['agoDerniere', 'agoProchaine']);
  });
  it('la dernière AGO : une date PASSÉE ; la prochaine : à venir (aujourd’hui compris) ; les deux dans la même réponse', () => {
    expect(validerReponse(['agoDerniere', 'agoProchaine'], { agoDerniere: '2026-06-12', agoProchaine: '2027-06-10' }, JOUR))
      .toEqual({ ok: true, valeurs: { agoDerniere: '2026-06-12', agoProchaine: '2027-06-10' } });
    expect(validerReponse(['agoDerniere'], { agoDerniere: '2027-01-01' }, JOUR)).toMatchObject({ ok: false, erreurs: { agoDerniere: 'La date ne peut pas être dans le futur.' } });
    expect(validerReponse(['agoProchaine'], { agoProchaine: '2026-06-12' }, JOUR))
      .toMatchObject({ ok: false, erreurs: { agoProchaine: 'La prochaine AGO est une date à venir : une AGO passée se donne comme dernière AGO.' } });
    expect(validerReponse(['agoProchaine'], { agoProchaine: JOUR }, JOUR)).toMatchObject({ ok: true });
  });
  it('un seul endroit : la « dernière AG » du bloc (D) n’est plus comptée ; la dernière AGO l’est (inconnue) ; la prochaine, FACULTATIVE, jamais', () => {
    expect(manquesBien({ famille: 'logement', copropriete: true })).not.toContain('derniereAg');
    expect(manquesBien({ famille: 'logement', copropriete: true })).toContain('agoDerniere');
    expect(manquesBien({ famille: 'logement', copropriete: true, derniereAg: '2026-06-12' })).not.toContain('agoDerniere');
    expect(manquesBien({ famille: 'logement', copropriete: true })).not.toContain('agoProchaine');
    // 🔴🔴 (Arno, 14/12/2026, soir) « Une prochaine AGO laissée vide n'empêche pas un « Retour complet » » — CE QU'IL Y AVAIT : comptée, lue vide
    expect(manquesBien({ famille: 'logement', copropriete: true, agoProchaine: null })).not.toContain('agoProchaine');
    expect(manquesBien({ famille: 'logement', copropriete: true, agoProchaine: '2027-06-10' })).not.toContain('agoProchaine');
    expect(manquesBien({ famille: 'logement', copropriete: false, agoProchaine: null })).not.toEqual(expect.arrayContaining(['agoDerniere']));
  });
});

describe('🔴🔴 proposées même quand la fiche a une date d’AG ; « tout demander » ne coche que ce qui manque', () => {
  it('copropriété « Non » : rien ; sinon les deux AGO (et le décompte de charges, hors fiche)', () => {
    // 🔴🔴 (Arno, 15/12/2026) plus d'« exercice concerné » : la date de clôture des comptes, SEULEMENT si la copropriété ne l'a pas
    const tout = ['agoDerniere', 'agoProchaine', 'decompteCloture', 'decompteAgo'];
    expect([proposablesDuBien({ copropriete: false }), proposablesDuBien({ copropriete: true }), proposablesDuBien({ copropriete: null })]).toEqual([[], tout, tout]);
    expect(proposablesDuBien({ copropriete: true }, { clotureConnue: true })).toEqual(['agoDerniere', 'agoProchaine', 'decompteAgo']);
  });
  it('les deux cases, indépendantes ; « tout demander » coche la seule manquante ; une coche à la main est gardée', () => {
    // 🔴🔴 (Arno, 14/12/2026, soir) la prochaine AGO n'est plus jamais un manque : la dernière manque (cochée par « tout demander »), la prochaine se propose
    const g = groupesSelecteur({ manquesProprietaire: [], manquesBien: ['etage', 'agoDerniere'], famille: 'logement', nomProprietaire: 'P',
      proposees: ['agoDerniere', 'agoProchaine'] });
    const ago = g.find((x) => x.groupe === 'ago')!;
    expect(ago.titre).toBe('Assemblée générale (AGO)');
    // 🔴 (Arno, 14/12/2026, nuit) plus de note sous les cases (« sur la fiche : … ») : la date est dans l'en-tête du bloc — CE QU'IL Y AVAIT : une 5e colonne
    expect(ago.sousGroupes[0]!.infos).toEqual([
      { cle: 'agoDerniere', cles: ['agoDerniere'], libelle: 'Dernière AGO', demandable: true, parDefaut: true },
      { cle: 'agoProchaine', cles: ['agoProchaine'], libelle: 'Prochaine AGO (si elle est connue)', demandable: true, parDefaut: false }]);
    const tout = demandablesDe(g); const parDefaut = parDefautDe(g);
    expect(parDefaut).toEqual(['etage', 'agoDerniere']);
    expect(basculerToutParDefaut([], parDefaut, tout)).toEqual(['etage', 'agoDerniere']);
    // les DEUX AGO cochées ensemble (la prochaine à la main) : gardées
    expect(basculerToutParDefaut(['agoProchaine'], parDefaut, tout)).toEqual(['etage', 'agoDerniere', 'agoProchaine']);
    expect(basculerToutParDefaut(['etage', 'agoDerniere', 'agoProchaine'], parDefaut, tout)).toEqual([]);
  });
});

describe('🔴 les pièces : le PV avec la dernière AGO, la convocation avec la prochaine — au même endroit', () => {
  it('PV et convocation ; « 4 Syndic › Assemblées générales › {année de l’AG} » ; leurs noms', () => {
    expect([sortePiece('agoDerniere'), sortePiece('agoProchaine'), libellePiece('agoProchaine')]).toEqual(['ag', 'convocation_ag', 'Convocation à l’assemblée générale']);
    expect(cibleSousLeBien(781, 'convocation_ag', 2027).chemin).toBe('4 Syndic › Assemblées générales › 2027');
    expect(cibleSousLeBien(781, 'convocation_ag', 2027).niveaux.map((n) => n.cle)).toEqual(cibleSousLeBien(781, 'ag', 2027).niveaux.map((n) => n.cle));
    expect(nomRangement({ cle: 'agoProchaine', adresse: '8 rue _TEST', annee: 2027, dateInformation: '2027-06-10', recuLe: '2026-12-14T10:00:00Z', type: 'application/pdf' }))
      .toBe('Convocation AG – 8 rue _TEST – 2027 – 10-06-2027.pdf');
  });
  it('la page du propriétaire : le bloc « Assemblée générale (AGO) », ses deux dates, chacune avec son fichier facultatif', () => {
    const h = pageFormulaire({ adresse: '8 rue _TEST', prenom: '_TEST', nom: 'P', action: '#', actionArret: '#', csrf: 'x', pieces: true, famille: 'logement',
      champs: ['agoDerniere', 'agoProchaine'] });
    expect(h).toContain('data-bloc="ago"><h2><span class="cpl-pastille" aria-hidden="true">1</span>Assemblée générale (AGO)</h2>');
    for (const n of ['agoDerniere', 'agoProchaine', 'piece_agoDerniere', 'piece_agoProchaine']) expect(h, n).toContain(`name="${n}"`);
    expect(h).toContain('PV de l’assemblée générale (facultatif)');
    expect(h).toContain('Convocation à l’assemblée générale (facultatif)');
    // 🔴🔴 (Arno, 14/12/2026, soir) « si elle est connue », et la phrase d'aide : une prochaine AGO inconnue se laisse vide (le texte lu, sans les balises
    //    de mise en valeur des mots)
    const texte = h.replace(/<[^>]+>/g, '');
    expect(texte).toContain('Date de la prochaine assemblée générale ordinaire (AGO), si elle est connue');
    expect(texte).toContain('Si la date de la prochaine assemblée n’est pas encore fixée ou que vous ne la connaissez pas, laissez ce champ vide.');
    // jamais l'en-tête des AGO connues côté propriétaire (il est réservé à l'agence)
    expect(h).not.toContain('AGO connue');
  });
});

describe('🔴🔴 la prochaine AGO, écrite au « Valider » : l’historique des AG, officielle, jamais en double', () => {
  const IMMEUBLE = { cle: '8 rue _test', libelle: '8 rue _TEST' };
  const AUTEUR = { id: 2, libelle: 'Arno' } as never;
  it('une entrée « Prochaine AG », officielle, « fiche du bien » ; journalisée', async () => {
    expect(await enregistrerProchaineAg(IMMEUBLE, '2027-06-10', 781, AUTEUR)).toEqual({ ok: true });
    expect(base.ajouts).toEqual([{ cible: { coproprieteId: 12, cle: '8 rue _test', lotId: 781, sortieId: null }, entrees: [{ type: 'prochaine', statut: 'officielle', date: '2027-06-10' }],
      origine: 'fiche_bien' }]);
    expect(String(base.journal[0]?.[1])).toContain('prochaine AGO de la copropriété « COPRO _TEST » : non renseignée → 2027-06-10 (officielle)');
  });
  it('la même date déjà là : rien ; sans l’historique des AG : refusée, en le disant ; une date illisible : refusée', async () => {
    base.entrees = [{ type: 'prochaine', statut: 'officielle', date: '2027-06-10', nature: 'ago' }];
    expect(await enregistrerProchaineAg(IMMEUBLE, '2027-06-10', 781, AUTEUR)).toEqual({ ok: true });
    expect(base.ajouts).toEqual([]);
    base.historique = false;
    expect(await enregistrerProchaineAg(IMMEUBLE, '2027-07-01', 781, AUTEUR)).toMatchObject({ ok: false });
    expect(await enregistrerProchaineAg(IMMEUBLE, '10/06/2027', 781, AUTEUR)).toMatchObject({ ok: false });
    expect(base.ajouts).toEqual([]);
  });
});
