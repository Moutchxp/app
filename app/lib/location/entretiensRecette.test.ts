import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 14h07) — SUIVI DES ENTRETIENS, LOT F3 : les commandes de RECETTE (démonstration et simulation) ════════════════════════════
 * « npm run entretiens:simuler -- --date=AAAA-MM-JJ, qui fait un passage complet (rappels J-45 + alertes internes) comme si on était à cette date, sans
 * toucher à l'horloge. Elle REFUSE de tourner si la base n'est pas svav_recette. » Ce qui est éprouvé ici : les refus, le verrou de la recette posé et
 * auto-contrôlé AVANT tout envoi, le jeu de vingt cas aux adresses a.jorel+entretien-casNN@sansvisavis.com, rejouable. (Le déroulé réel en recette :
 * `.captures/entretiens-f3/`.)
 */
const sim = readFileSync('app/scripts/entretiens-simuler.ts', 'utf8');
const demo = readFileSync('app/scripts/entretiens-demo.ts', 'utf8');
const sh = readFileSync('scripts/entretiens-recette.sh', 'utf8');
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };

describe('🔴🔴 les commandes', () => {
  it('npm run entretiens:simuler et entretiens:demo passent par le lanceur de recette (base svav_recette, SVAV_RECETTE=1)', () => {
    expect(pkg.scripts['entretiens:simuler']).toBe('bash scripts/entretiens-recette.sh simuler');
    expect(pkg.scripts['entretiens:demo']).toBe('bash scripts/entretiens-recette.sh demo');
    expect(sh).toContain('BASE=svav_recette');
    expect(sh).toContain('export DATABASE_URL SVAV_RECETTE=1 RECETTE_ENVOI_REEL_VERS=a.jorel@sansvisavis.com');
  });
});

describe('🔴🔴 la simulation : refus, verrou, passage du jour demandé', () => {
  it('REFUSE hors de svav_recette (adresse ET base connectée) et sans le mode recette ; une date illisible : rien', () => {
    expect(sim).toContain("nomDeBase(process.env.DATABASE_URL) !== 'svav_recette' && !copie");
    expect(sim).toContain("if (base !== 'svav_recette' && !(copie && base === nomDeBase(process.env.DATABASE_URL)))");
    expect(sim).toContain("politiqueSortie(process.env, '', { demarrage: true }) !== 'recette'");
    expect(sim).toContain("console.error('⛔ Usage : npm run entretiens:simuler -- --date=AAAA-MM-JJ'); process.exit(1);");
  });
  it('le verrou de la recette est posé et AUTO-CONTRÔLÉ avant le premier passage ; l’échec arrête tout', () => {
    const i = sim.indexOf("installerVerrouRecette('recette');");
    expect(i).toBeGreaterThan(0);
    expect(sim.indexOf('const controle = await autoControleRecette(process.env')).toBeGreaterThan(i);
    expect(sim.indexOf('await passeRappelsEntretien(')).toBeGreaterThan(sim.indexOf('if (!controle.ok)'));
  });
  it('le jour demandé, sans toucher à l’horloge : rappels J-45 puis alertes, chacun selon son interrupteur ; puis la file de la boîte Gestion', () => {
    expect(sim).toContain('const maintenant = new Date(`${date}T09:30:00Z`);');
    expect(sim.indexOf('passeAlertesEntretien(')).toBeGreaterThan(sim.indexOf('passeRappelsEntretien('));
    expect(sim.indexOf('passeFileEnvoi()')).toBeGreaterThan(sim.indexOf('passeAlertesEntretien('));
    expect(sim).not.toMatch(/INSERT INTO gestion_location_(rappel|alerte)_entretien_interrupteur/); // jamais l'interrupteur : c'est le réglage d'Arno
  });
  it('le rapport dans .captures (jamais le Bureau)', () => {
    expect(sim).toContain("cheminRapport({ nomScript: 'entretiens-simuler'");
  });
});

describe('🔴🔴 le jeu de démonstration', () => {
  it('vingt cas, des biens _TEST, les adresses a.jorel+entretien-casNN@sansvisavis.com ; aucun autre destinataire (les « <demo-entretien-…@…> » sont des identifiants de message, pas des adresses)', () => {
    const cas = [...demo.matchAll(/\{ n: '(\d\d)'/g)].map((m) => m[1]);
    expect(cas).toEqual(Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, '0')));
    expect(demo).toContain('const mail = (n: string): string => `a.jorel+entretien-cas${n}@sansvisavis.com`;');
    expect(demo).toContain("'_TEST DÉMO ENTRETIENS'");
    expect([...demo.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)].map((m) => m[0].replace(/\.+$/, '')).filter((a) => !/^a\.jorel(\+[\w-]+)?@sansvisavis\.com$/.test(a) && !/@criterimmo\.fr$/.test(a) && !/^demo-entretien-/.test(a) && !a.includes('${')))
      .toEqual([]);
  });
  it('rejouable : un cas déjà posé n’est jamais reposé ; REFUS hors de svav_recette ; aucun envoi', () => {
    expect(demo).toContain("rapport.push(`cas ${c.n} : déjà posé (bien ${deja.rows[0].id}) — rien n'est refait`); continue;");
    expect(demo).toContain("console.error('⛔ REFUS : la base n’est pas svav_recette. Rien n’est fait.')");
    expect(demo).not.toMatch(/passeFileEnvoi|mettreEnFile|lancerPasseEnFond/);
  });
  it('« Facture reçue » et « Noter un appel » par les vraies fonctions de l’application', () => {
    expect(demo).toContain('await enregistrerFactureRecue(ids.lotId');
    expect(demo).toContain('await noterAppelEntretien({ lotId: ids.lotId');
  });
});
