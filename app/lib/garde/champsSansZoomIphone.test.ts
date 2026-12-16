import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * 🔴🔴 GARDE — LES CHAMPS DE SAISIE DE L'ADMIN SANS ZOOM SUR IPHONE (Arno, 16/12/2026, réponse au point 5 du lot de 17h18) :
 * « sur téléphone (≤ 640 px), tous les champs de saisie de l'administration (et au minimum ceux du cadre du 20 %, des Compléments et de la fiche du bien)
 * ont une taille de police d'au moins 16 px, pour que Safari iPhone ne zoome plus à la saisie. Ne pas bloquer le zoom de la page (pas de maximum-scale ni
 * user-scalable=no). Sur ordinateur, rien ne change. »
 *
 * Trois verrous, parce que la règle tient en une ligne de `globals.css` et que chacun peut la défaire sans qu'aucun test ne rougisse :
 *   ① la règle du téléphone est là, telle quelle (≤ 640 px, `.svv-adm-root`, `!important`, plancher `max(16px, …)`) ;
 *   ② le zoom de la page n'est bloqué nulle part (ni `maximum-scale`, ni `user-scalable`, ni leurs équivalents de `viewport` Next) ;
 *   ③ toute règle d'un écran de l'admin qui donne à un champ 16 px ou PLUS le DIT dans `--svv-champ-taille` (même valeur) : sinon, au téléphone, le
 *      plancher (`max(16px, var(--svv-champ-taille, 1em))`) le ramènerait à la taille de son conteneur — un champ voulu plus grand rétrécirait.
 * Ce que ce garde ne voit pas (un champ dont la taille vient d'une classe qui ne nomme ni input ni select ni textarea) : la vérification à l'écran le
 * mesure, champ par champ (`.captures/champs-iphone/`).
 */

const racine = process.cwd();
const lire = (f: string): string => readFileSync(path.join(racine, f), 'utf8');
const fichiers = (dossier: string, garde: (f: string) => boolean): string[] => {
  const out: string[] = [];
  const parcourir = (d: string): void => {
    for (const n of readdirSync(path.join(racine, d))) {
      const p = `${d}/${n}`;
      if (n === 'node_modules' || n.startsWith('.')) continue;
      if (statSync(path.join(racine, p)).isDirectory()) parcourir(p); else if (garde(p)) out.push(p);
    }
  };
  parcourir(dossier);
  return out;
};
const pasUnTest = (f: string): boolean => !/\.(test|itest)\.tsx?$/.test(f);

describe('🔴🔴 champs de saisie de l’admin : 16 px au moins au téléphone, sans bloquer le zoom', () => {
  it('① la règle du téléphone (globals.css) : ≤ 640 px, sous .svv-adm-root, tous les champs de SAISIE, plancher max(16px, …), !important', () => {
    const css = lire('app/globals.css').replace(/\s+/g, ' ');
    const debut = css.indexOf('CHAMPS DE SAISIE SANS ZOOM SUR IPHONE');
    expect(debut).toBeGreaterThan(-1);
    const regle = css.slice(debut, css.indexOf('}', css.indexOf('font-size: max(16px', debut)) + 1);
    expect(regle).toContain('@media (max-width: 640px) {');
    expect(regle).toContain('.svv-adm-root :is(input:not(');
    for (const sansSaisie of ['checkbox', 'radio', 'range', 'button', 'submit', 'hidden']) expect(regle).toContain(`[type='${sansSaisie}']`);
    expect(regle).toContain('select, textarea, [contenteditable]:not([contenteditable=\'false\'])');
    expect(regle).toContain('font-size: max(16px, var(--svv-champ-taille, 1em)) !important;');
  });

  it('② le zoom de la page n’est bloqué nulle part : ni maximum-scale, ni user-scalable (balise viewport ou export `viewport` de Next)', () => {
    const sources = fichiers('app', (f) => /\.(tsx?|css|html)$/.test(f) && pasUnTest(f));
    const fautifs = sources.filter((f) => /maximum-scale|user-scalable|maximumScale|userScalable/.test(lire(f).replace(/\/\*[\s\S]*?\*\//g, '')));
    expect(fautifs).toEqual([]);
  });

  it('③ un champ de 16 px ou plus le DIT au plancher du téléphone (`--svv-champ-taille`, même valeur) : il n’y rétrécit jamais', () => {
    const sources = [...fichiers('app/(admin)', (f) => /\.tsx?$/.test(f) && pasUnTest(f)), 'app/globals.css'];
    const enPx = (v: string): number => (v.endsWith('rem') ? parseFloat(v) * 16 : parseFloat(v));
    // les CLASSES posées sur des champs (`<input className="cp-saisie …">`) : une règle qui ne nomme que la classe vise aussi un champ (constaté le
    // 16/12/2026 : `.loc-ample .cp-saisie` donnait 1,05 rem aux champs des formulaires de création, et la garde ne la voyait pas)
    const classesDeChamp = new Set<string>();
    for (const f of sources) {
      for (const m of lire(f).matchAll(/<(?:input|select|textarea)\b(?:[^>]|=>)*?className=(?:"([^"]+)"|\{`([^`]+)`\}|\{'([^']+)'\})/g)) {
        for (const mot of (m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, ' ').split(/\s+/)) if (/^[a-z][a-z0-9-]*$/.test(mot)) classesDeChamp.add(mot);
      }
    }
    expect(classesDeChamp.has('cp-saisie')).toBe(true); // la garde lit bien les classes des champs
    const visent = (selecteur: string): boolean => /\b(input|select|textarea)\b/.test(selecteur)
      || selecteur.split(',').some((s) => [...(s.trim().split(/[\s>+~]+/).pop() ?? '').matchAll(/\.([a-z][a-z0-9-]*)/g)].some((c) => classesDeChamp.has(c[1])));
    const manquants: string[] = [];
    let vus = 0;
    for (const f of sources) {
      for (const m of lire(f).matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
        const [, selecteur, decl] = m;
        if (!visent(selecteur)) continue;
        const taille = /(?:^|;)\s*font-size\s*:\s*([0-9.]+(?:rem|px))\s*(?:;|$)/.exec(decl);
        if (taille === null || enPx(taille[1]) < 16) continue;
        vus += 1;
        const dite = /--svv-champ-taille\s*:\s*([0-9.]+(?:rem|px))/.exec(decl);
        if (dite === null || dite[1] !== taille[1]) manquants.push(`${f} : ${selecteur.trim().slice(-80)} { font-size:${taille[1]} }`);
      }
    }
    expect(vus).toBeGreaterThanOrEqual(16); // les règles d'aujourd'hui (1rem, 16px, 1.05 à 1.15rem) — la garde lit bien ce qu'elle doit lire
    expect(manquants).toEqual([]);
  });
});
