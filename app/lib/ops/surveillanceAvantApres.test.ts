import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SEUILS } from './surveillance';

/**
 * ══ 🔴🔴 Arno (30/11/2026) — mise en production de de33b9cf revenue en arrière à 21h58 pour la SEULE alerte « Espace OVH :
 * /mnt/svav-ovh : 86 % occupé (seuil 85 %) », présente AVANT la bascule. Désormais seule une alerte NOUVELLE bloque. ══════════
 * La VRAIE fonction `comparer_surveillance` de deploy/maj/serveur.sh, extraite et lancée par bash sur des relevés fabriqués
 * au format exact de `surveillance --essai` (rendreEssai / blocControles).
 */
const SRC = readFileSync('deploy/maj/serveur.sh', 'utf8');
const FONCTION = SRC.slice(SRC.indexOf('# >>> comparer_surveillance'), SRC.indexOf('# <<< comparer_surveillance'));

const releve = (lignes: string[]) => ['CONTRÔLES :', ...lignes, '', 'Aucun mail ne partirait.', 'Mode essai : aucun mail envoyé, état non modifié.'].join('\n');
const OK_SITE = '  OK   Site : https://authentification.sansvisavis.com → 200 en 0.3 s';
const OK_SVC = '  OK   Service svav-next : actif';
const OK_OVH = '  OK   Espace OVH : 71 % occupé';
const KO_OVH = (p: number) => `  ⚠    Espace OVH : /mnt/svav-ovh : ${p} % occupé (seuil 85 %)`;
const KO_SITE_500 = '  ⚠    Site : https://authentification.sansvisavis.com → HTTP 500 en 0.2 s';

function comparer(avant: string | null, apres: string): { echecs: number; sortie: string } {
  const d = mkdtempSync(path.join(tmpdir(), 'svav-surv-'));
  const fa = path.join(d, 'avant.txt'); const fp = path.join(d, 'apres.txt');
  writeFileSync(fa, avant ?? ''); writeFileSync(fp, apres);
  const script = `ECHECS=0
dire() { printf '  %s\\n' "$*"; }
ok() { printf '  OK   %s\\n' "$*"; }
ko() { printf '  ⛔   %s\\n' "$*"; ECHECS=$((ECHECS + 1)); }
${FONCTION}
comparer_surveillance "$1" "$2"
echo "ECHECS=$ECHECS"`;
  const sortie = execFileSync('bash', ['-c', script, '_', fa, fp], { encoding: 'utf8' });
  return { echecs: Number(/ECHECS=(\d+)/.exec(sortie)![1]), sortie };
}

describe('🔴 serveur.sh — seule une alerte NOUVELLE après la bascule déclenche le retour arrière', () => {
  it('alerte OVH AVANT et APRÈS (le cas du 30/11, 21h58) : pas de retour arrière ; écrite en clair, non bloquante', () => {
    const r = comparer(releve([OK_SVC, OK_SITE, KO_OVH(86)]), releve([OK_SVC, OK_SITE, KO_OVH(86)]));
    expect(r.echecs).toBe(0);
    expect(r.sortie).toContain('⚠ alerte déjà présente avant la bascule, non bloquante :    Espace OVH : /mnt/svav-ovh : 86 % occupé (seuil 85 %)');
    expect(r.sortie).toContain('OK   surveillance --essai : aucun problème nouveau (2 contrôles OK ; 1 alerte(s) déjà présente(s) avant la bascule, non bloquante(s))');
    expect(r.sortie).not.toContain('⛔');
    // le pourcentage peut bouger d'un relevé à l'autre : c'est la même alerte
    expect(comparer(releve([KO_OVH(86)]), releve([KO_OVH(87)])).echecs).toBe(0);
  });
  it('site OK avant, 500 après : retour arrière', () => {
    const r = comparer(releve([OK_SVC, OK_SITE, KO_OVH(86)]), releve([OK_SVC, KO_SITE_500, KO_OVH(86)]));
    expect(r.echecs).toBe(1);
    expect(r.sortie).toContain('⛔   surveillance --essai : alerte NOUVELLE après la bascule :    Site : https://authentification.sansvisavis.com → HTTP 500 en 0.2 s');
    expect(r.sortie).toContain('non bloquante :    Espace OVH'); // l'OVH, elle, reste non bloquante
  });
  it('espace OVH OK avant, en alerte après : retour arrière', () => {
    const r = comparer(releve([OK_SVC, OK_SITE, OK_OVH]), releve([OK_SVC, OK_SITE, KO_OVH(86)]));
    expect(r.echecs).toBe(1);
    expect(r.sortie).toContain('alerte NOUVELLE après la bascule :    Espace OVH : /mnt/svav-ovh : 86 % occupé (seuil 85 %)');
  });
  it('un même contrôle qui change de NATURE est nouveau : site lent avant, en erreur 500 après ; une AUTRE unité en échec', () => {
    const lent = '  ⚠    Site : https://authentification.sansvisavis.com → 200 en 9.1 s (seuil 8 s)';
    expect(comparer(releve([lent]), releve([KO_SITE_500])).echecs).toBe(1);
    const unite = (u: string) => `  ⚠    Unités svav-* en échec : systemctl status ${u} ; journalctl -u ${u}`;
    expect(comparer(releve([unite('svav-veille.service')]), releve([unite('svav-veille.service'), unite('svav-archivage-fins.service')])).echecs).toBe(1);
  });
  it('tout OK après : aucun problème ; relevé d’AVANT illisible : aucune alerte excusée ; relevé d’APRÈS illisible : bloque', () => {
    expect(comparer(releve([OK_SVC]), releve([OK_SVC, OK_SITE]))).toMatchObject({ echecs: 0 });
    expect(comparer(releve([OK_SVC]), releve([OK_SVC, OK_SITE])).sortie).toContain('OK   surveillance --essai : aucun problème (2 contrôles OK)');
    const sansAvant = comparer('Error: timeout', releve([KO_OVH(86)]));
    expect(sansAvant.echecs).toBe(1);
    expect(sansAvant.sortie).toContain('relevé de la surveillance d’avant la bascule illisible'.replace('’', "'"));
    expect(comparer(null, releve([OK_SVC])).echecs).toBe(0);
    expect(comparer(releve([KO_OVH(86)]), 'Error: Cannot find module').echecs).toBe(1);
  });
});

describe('🔴 le câblage dans serveur.sh, et rien d’autre ne change', () => {
  it('le relevé d’avant est pris AVANT la pause des minuteries, depuis la nouvelle version ; l’étape 9 compare ; plus l’ancien refus de tout « ⚠ »', () => {
    const avant = SRC.indexOf('etape "4 bis. Surveillance avant la bascule (relevé, lecture seule)"');
    expect(avant).toBeGreaterThan(0);
    expect(avant).toBeLessThan(SRC.indexOf('for m in "${MINUTERIES[@]}"; do systemctl stop'));
    expect(SRC).toContain('(cd "$REL" && timeout 180 /usr/bin/node node_modules/tsx/dist/cli.mjs scripts/surveillance.ts --essai < /dev/null > "$SURV_AVANT" 2>&1)');
    const e9 = SRC.slice(SRC.indexOf('etape "9. Redémarrages et vérifications"'));
    expect(e9).toContain('comparer_surveillance "$SURV_AVANT" "$SURV_APRES"');
    expect(e9.indexOf('comparer_surveillance')).toBeLessThan(e9.indexOf('(( ECHECS == 0 )) || retour_arriere'));
    expect(SRC).not.toContain("! grep -q '^  ⚠' <<<\"$sortie\"");
    // les autres garde-fous de l'étape 9 sont toujours là, avant la comparaison
    for (const g of ['attendre_stable svav-next; attendre_stable svav-gestion-continu', 'verifier_site', 'reprendre_minuteries']) expect(e9.indexOf(g)).toBeLessThan(e9.indexOf('comparer_surveillance'));
    expect(SRC).toContain('ko "golden : $bilan (rapport : $RAPPORT)"');
  });
  it('aucun seuil relevé : le disque (et l’espace OVH) reste à 85 % dans la surveillance et ses mails', () => {
    expect(SEUILS.disqueMax).toBe(0.85);
  });
});
