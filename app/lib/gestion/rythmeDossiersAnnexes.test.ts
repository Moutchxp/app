import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { annexesDues, ANNEXES_TOUTES_LES_N_PASSES, compteurApres, connexionsParHeure, type CompteurAnnexes } from './rythmeDossiersAnnexes';

/**
 * ══ 🔴🔴 (décision d'Arno, 04/12/2026) LA BOÎTE DE GESTION À CHAQUE PASSE, LE SPAM ET LA CORBEILLE UNE PASSE RÉUSSIE SUR DIX. PUR. ══
 * svav-prod (nuit du 04/12) : trois connexions IMAP par tour, ~140 par heure, Gmail refusait. Rythme, aucune perte de mail, compte des connexions.
 */
type Issue = 'ok' | 'erreur' | 'occupe' | 'inactif';
/** Rejoue une suite de passes : à chaque passe, lit-on les annexes ? */
function rejouer(issues: Issue[]): boolean[] {
  let c: CompteurAnnexes = null; const lues: boolean[] = [];
  for (const r of issues) { const avec = annexesDues(c); lues.push(avec); c = compteurApres(c, r, avec); }
  return lues;
}
const indices = (l: boolean[]) => l.flatMap((v, i) => (v ? [i + 1] : []));

describe('le rythme', () => {
  it('une passe réussie sur dix : les passes 1, 11, 21 (le premier tour après un démarrage les lit)', () => {
    expect(ANNEXES_TOUTES_LES_N_PASSES).toBe(10);
    expect(indices(rejouer(Array<Issue>(25).fill('ok')))).toEqual([1, 11, 21]);
  });
  it('🔴 une passe qui ÉCHOUE quand la lecture est due : elle est retentée à la passe suivante (rien n’est sauté)', () => {
    const issues: Issue[] = ['ok', ...Array<Issue>(9).fill('ok'), 'erreur', 'erreur', 'ok', ...Array<Issue>(10).fill('ok')];
    expect(indices(rejouer(issues))).toEqual([1, 11, 12, 13, 23]);
  });
  it('une passe qui échoue entre deux lectures ne compte pas ; « occupé » non plus', () => {
    // passes réussies : 1, 2, puis 5 à 13 — la 11e réussite (passe 13) relit les annexes
    expect(indices(rejouer(['ok', 'ok', 'erreur', 'occupe', ...Array<Issue>(9).fill('ok')]))).toEqual([1, 13]);
  });
});

describe('🔴 aucune perte de mail', () => {
  const src = readFileSync('app/lib/gestion/releveReelle.ts', 'utf8');
  it('la lecture du spam et de la corbeille ne dépend PAS de la dernière passe : spam sur 33 jours fixes, corbeille depuis l’origine du dossier', () => {
    expect(src).toContain('export const SPAM_JOURS = 33;');
    expect(src).toMatch(/dossierForce: DOSSIER_SPAM,\s*depuisForce: new Date\(Date\.now\(\) - SPAM_JOURS \* 86_400_000\)/);
    expect(src).toMatch(/dossierForce: DOSSIER_CORBEILLE,\s*depuisForce: ORIGINE_DOSSIER/);
  });
  it('un mail arrivé en spam entre deux lectures est dans la fenêtre de la lecture suivante (au plus ~10 min plus tard ≪ 33 jours)', () => {
    // passes d'une minute ; un mail arrive en spam à la 4e minute ; la lecture suivante (passe 11) couvre 33 jours en arrière
    const lues = rejouer(Array<Issue>(12).fill('ok'));
    const prochaine = lues.findIndex((v, i) => v && i + 1 > 4) + 1;
    expect(prochaine).toBe(11);
    expect((prochaine - 4) * 60_000).toBeLessThan(33 * 86_400_000);
  });
  it('seule la relève CONTINUE espace les annexes ; la boîte de gestion est lue à chaque passe ; la réconciliation (API Gmail) reste à chaque passe', () => {
    expect(src).toContain('const annexes = options.sansDossiersAnnexes !== true;');
    expect(src).toMatch(/const principal = await capturer\(depsCapture\(\), appliquer, optionsCapture\);/);
    expect(src).toMatch(/const miroir = appliquer \? await reconcilierCorbeille\(journal\) : null;/);
    const continu = readFileSync('app/scripts/relever-gestion-continu.ts', 'utf8');
    expect(continu).toContain('...(avecAnnexes ? {} : { sansDossiersAnnexes: true })');
    expect(continu).toContain('compteurAnnexes = compteurApres(compteurAnnexes, issue.resultat, avecAnnexes);');
    // la ligne du journal qui permet de compter les connexions sur le serveur, seulement quand les annexes ont été relues
    expect(continu).toContain("if (avecAnnexes && issue.resultat === 'ok') console.log(`  ${LIGNE_ANNEXES}`);");
  });
});

describe('le compte des connexions IMAP par heure (mesuré sur svav-prod : une passe toutes les 60 s + 18 s en moyenne)', () => {
  it('avant : ~138 par heure (3 par passe) ; après : ~55 (1 par passe + 2 une passe sur dix) — 2,5 fois moins', () => {
    const avant = connexionsParHeure(60, 18, 1);
    const apres = connexionsParHeure(60, 18);
    expect(Math.round(avant)).toBe(138);
    expect(Math.round(apres)).toBe(55);
    expect(avant / apres).toBeCloseTo(2.5, 5);
  });
});
