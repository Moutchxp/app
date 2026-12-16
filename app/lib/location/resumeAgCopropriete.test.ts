import { describe, expect, it } from 'vitest';
import { prochaineAgoLaPlusProche, propositionAg, resumeAgCopropriete, type EntreeAg } from './agCopropriete';
import { datesAgoDuCadre } from './vingtDates';

/**
 * 🔴🔴 (Arno, 29/11/2026, 12h44) « quand la date de la ligne Prochaine AGO est dépassée, cette AGO passe automatiquement […] à la deuxième ligne (Dernière
 * AGO) […] La dernière AGO qu'elle remplace passe dans l'historique, et la première ligne Prochaine AGO redevient vide ». Calculé à l'affichage. 🔒 _TEST.
 */
const E = (o: Partial<EntreeAg>): EntreeAg => ({ id: 1, type: 'derniere', statut: 'officielle', date: '2026-03-12', confirmation: false, origine: 'fiche_copropriete',
  saisieLe: '2026-04-01T10:00:00.000Z', saisiePar: '_TEST', sortieId: null, aRattacher: false, nature: 'ago', ...o } as EntreeAg);
const ids = (r: ReturnType<typeof resumeAgCopropriete>) => ({ prochaine: r.prochaine?.id ?? null, derniere: r.derniere?.id ?? null, historique: r.historique.map((e) => e.id) });

describe('le résumé « Prochaine AGO » / « Dernière AGO » de la fiche copropriété', () => {
  const ANCIENNE = E({ id: 1, date: '2025-03-12' });
  const OFFICIELLE = E({ id: 2, type: 'prochaine', statut: 'officielle', date: '2026-12-05', origine: 'fiche_copropriete' });
  it('la VEILLE et le JOUR de l’AGO : elle est la « Prochaine AGO » (ligne 1) ; la dernière AGO tenue reste en ligne 2', () => {
    expect(ids(resumeAgCopropriete([ANCIENNE, OFFICIELLE], '2026-12-04'))).toEqual({ prochaine: 2, derniere: 1, historique: [] });
    expect(ids(resumeAgCopropriete([ANCIENNE, OFFICIELLE], '2026-12-05'))).toEqual({ prochaine: 2, derniere: 1, historique: [] });
  });
  it('le LENDEMAIN : elle passe en « Dernière AGO » (ligne 2) ; celle qu’elle remplace va à l’historique ; la ligne 1 redevient vide', () => {
    expect(ids(resumeAgCopropriete([ANCIENNE, OFFICIELLE], '2026-12-06'))).toEqual({ prochaine: null, derniere: 2, historique: [1] });
  });
  it('plusieurs AGO passées : la plus récente en ligne 2, les autres dans l’historique ; la plus PROCHE des AGO officielles à venir en ligne 1', () => {
    const r = resumeAgCopropriete([
      E({ id: 1, date: '2023-03-10' }), E({ id: 2, date: '2024-03-11' }),
      E({ id: 3, type: 'prochaine', statut: 'officielle', date: '2025-03-12' }), // passée
      E({ id: 4, type: 'prochaine', statut: 'officielle', date: '2027-03-15' }),
      E({ id: 5, type: 'prochaine', statut: 'officielle', date: '2026-12-20' }), // la plus proche
    ], '2026-11-29');
    expect(ids(r)).toEqual({ prochaine: 5, derniere: 3, historique: [1, 2, 4] });
  });
  it('une AGE ne prend JAMAIS la place d’une AGO (ni en ligne 1, ni en ligne 2) ; une date PROJETÉE non plus', () => {
    const r = resumeAgCopropriete([
      E({ id: 1, date: '2026-05-01', nature: 'age' }),
      E({ id: 2, type: 'prochaine', statut: 'officielle', date: '2026-06-01', nature: 'age' }),
      E({ id: 3, type: 'prochaine', statut: 'officielle', date: '2027-01-10', nature: 'age' }),
      E({ id: 4, type: 'prochaine', statut: 'projetee', date: '2027-03-12' }),
      E({ id: 5, date: '2025-03-12' }),
    ], '2026-11-29');
    expect(ids(r)).toEqual({ prochaine: null, derniere: 5, historique: [1, 2, 3, 4] });
  });
  it('aucune AGO : les deux lignes vides (« à saisir », « aucune connue »), tout en historique ; aucune entrée : rien', () => {
    expect(ids(resumeAgCopropriete([E({ id: 1, nature: 'age' })], '2026-11-29'))).toEqual({ prochaine: null, derniere: null, historique: [1] });
    expect(ids(resumeAgCopropriete([], '2026-11-29'))).toEqual({ prochaine: null, derniere: null, historique: [] });
  });
  it('les saisies hors fiche copropriété (sortie, reprise) gardent leur règle : la plus récente SAISIE compte, une date retirée ensuite : plus rien', () => {
    const r = resumeAgCopropriete([
      E({ id: 1, date: '2026-03-12', origine: 'sortie', saisieLe: '2026-04-01T10:00:00.000Z' }),
      E({ id: 2, date: null, origine: 'sortie', saisieLe: '2026-05-01T10:00:00.000Z' }),
    ], '2026-11-29');
    expect(ids(r)).toEqual({ prochaine: null, derniere: null, historique: [1, 2] });
  });
});

describe('🔴 (décision d’Arno, 29/11/2026, 12h57, point 4) une seule règle « dernière / prochaine AGO » ; le module 20 % n’en dépend pas', () => {
  it('« Valider la sortie » (propositionAg), la fiche d’un bien (lireAg, AgDuBien) et la fiche copropriété appellent TOUS resumeAgCopropriete — pas de copie', async () => {
    const { readFileSync } = await import('node:fs');
    const lire = (f: string) => readFileSync(`${process.cwd()}/${f}`, 'utf8');
    expect(lire('app/lib/location/agCopropriete.ts')).toContain('const r = resumeAgCopropriete(entrees, aujourdhui);');
    expect(lire('app/lib/location/immeubleAgRepo.ts')).toContain('return resumeAgCopropriete(await entreesAg(');
    const ecran = lire('app/(admin)/admin/(protected)/gestion/AgCopropriete.tsx');
    expect(ecran).toContain('const resume = resumeAgCopropriete(entrees, jour);');
    // (décision d'Arno, 29/11/2026) le bloc AG du bien : le résumé (ses deux lignes) par la même règle ; « Dernière AGO, pour information » retirée
    expect(ecran).toContain('const resume = resumeAgCopropriete(d?.entrees ?? [], aujourdhui());');
    // 🔴🔴 (Arno, 16/12/2026, 17h18, réponse 4) la PROCHAINE AGO : une seule fonction — le résumé de la fiche copropriété, la fiche du bien (bloc
    // « Assemblée générale (AGO) », `lireProchaineAg`) et le cadre du 20 % (`datesAgoDuCadre`) ; l'ancienne règle « la plus récemment saisie » n'existe plus
    const regles = lire('app/lib/location/agCopropriete.ts');
    expect(regles).toContain('const prochaine = prochaineAgoLaPlusProche(entrees, aujourdhui);');
    expect(regles).not.toMatch(/function prochaineAgOfficielle\b/); // retirée (elle n'est plus citée que dans les commentaires « CE QU'IL Y AVAIT »)
    expect(lire('app/lib/location/immeubleAgRepo.ts')).toContain('return prochaineAgoLaPlusProche(await entreesAg(');
    expect(lire('app/lib/location/immeubleAgRepo.ts')).not.toContain('prochaineAgOfficielle(');
    expect(lire('app/lib/location/vingtDates.ts')).toContain('const r = resumeAgCopropriete(entrees, aujourdhui);');
  });
  it('🔴🔴 réponse 4 (Arno, 16/12/2026, 17h18) — deux AGO futures saisies DANS LE DÉSORDRE : la même prochaine AGO sur la fiche copropriété, la fiche du bien, le cadre du 20 % et « Valider la sortie »', () => {
    const PROCHE = '2027-05-11'; const LOIN = '2028-05-16'; const J = '2026-12-16';
    const tenue = E({ id: 1, date: '2026-05-12' });
    // la plus PROCHE saisie d'abord, la plus lointaine ensuite (l'ancienne règle de la fiche du bien prenait la plus récemment SAISIE : 2028) — puis l'inverse
    const ordres = [
      [tenue, E({ id: 2, type: 'prochaine', date: PROCHE, saisieLe: '2026-06-01T10:00:00.000Z' }), E({ id: 3, type: 'prochaine', date: LOIN, saisieLe: '2026-09-01T10:00:00.000Z' })],
      [tenue, E({ id: 2, type: 'prochaine', date: LOIN, saisieLe: '2026-06-01T10:00:00.000Z' }), E({ id: 3, type: 'prochaine', date: PROCHE, saisieLe: '2026-09-01T10:00:00.000Z' })],
    ];
    for (const h of ordres) {
      expect({
        ficheCopropriete: resumeAgCopropriete(h, J).prochaine?.date,
        ficheDuBien: prochaineAgoLaPlusProche(h, J)?.date,
        cadreDuVingt: datesAgoDuCadre(h, J).prochaine,
        validerLaSortie: propositionAg(h, J).prochaine?.date,
      }).toEqual({ ficheCopropriete: PROCHE, ficheDuBien: PROCHE, cadreDuVingt: PROCHE, validerLaSortie: PROCHE });
      // la dernière aussi : la même partout (jamais la même date que la prochaine)
      expect(datesAgoDuCadre(h, J).derniere).toBe(resumeAgCopropriete(h, J).derniere?.date);
    }
    // le jour même de l'AGO, elle est encore la prochaine — partout
    expect([resumeAgCopropriete(ordres[0], PROCHE).prochaine?.date, datesAgoDuCadre(ordres[0], PROCHE)]).toEqual([PROCHE, { derniere: '2026-05-12', prochaine: PROCHE }]);
  });
  it('le module « 20 % à restituer » (suivi, catégories, dates limites, compteurs) ne lit AUCUNE de ces règles : ses AGO sont toutes les AGO officielles datées ; « copropriété à compléter » = aucune AGO officielle (inchangé)', async () => {
    const { readFileSync } = await import('node:fs');
    for (const f of ['app/lib/location/vingtPourcent.ts', 'app/lib/location/vingtPourcentRepo.ts']) {
      const src = readFileSync(`${process.cwd()}/${f}`, 'utf8');
      for (const regle of ['propositionAg', 'derniereAgTenue', 'prochaineAgOfficielle', 'resumeAgCopropriete', 'prochaineAgConnue', 'prochaineAgoLaPlusProche']) expect(src, `${f} : ${regle}`).not.toContain(regle);
    }
    // 🔴 (Arno, 16/12/2026, réponse 4) SEULES les deux dates AFFICHÉES dans le cadre (④ dernière, ⑤ prochaine) suivent la fiche copropriété — par `datesAgoDuCadre`
    // (vingtDates.ts), à part : le suivi garde ses AGO officielles (`officielles: agosOfficielles(retenues)`)
    const repo = readFileSync(`${process.cwd()}/app/lib/location/vingtPourcentRepo.ts`, 'utf8');
    expect(repo).toContain('return { copro, officielles: agosOfficielles(retenues), cadre: datesAgoDuCadre(retenues, aujourdhui) };');
    expect(repo).toContain('suivi: suiviVingtPourcent({ dateSortie: r.date_sortie, valideLe: r.valide_le, arrete, officielles: p.officielles, aujourdhui })');
    const { agosOfficielles, datesManquantes } = await import('./vingtPourcent');
    expect(agosOfficielles([{ statut: 'officielle', date: '2026-12-15', nature: 'ago' }, { statut: 'officielle', date: '2025-06-10', nature: 'ago' },
      { statut: 'projetee', date: '2027-03-01', nature: 'ago' }, { statut: 'officielle', date: '2026-01-01', nature: 'age' }])).toEqual(['2025-06-10', '2026-12-15']);
    const copro = { id: 1, libelle: '_TEST', cle: '_test' } as never;
    expect(datesManquantes([{ copro, arrete: null, officielles: [], locataires: ['_TEST'] }]).map((m) => m.manque)).toEqual([['derniere_ago', 'arrete']]);
    expect(datesManquantes([{ copro, arrete: null, officielles: ['2026-12-15'], locataires: ['_TEST'] }]).map((m) => m.manque)).toEqual([['arrete']]);
  });
});
