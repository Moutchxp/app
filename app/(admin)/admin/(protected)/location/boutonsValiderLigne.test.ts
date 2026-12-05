import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CSS_COMMENTAIRES_PROPRIETAIRE } from './ComplementsProprietaireFiche';

/** 🔴 Arno (05/12/2026) — « Valider » de chaque ligne (suivi ET fiche du bien) : le style de « Tout valider » (contour vert au repos, plein au survol / au clic). */
describe('« Valider » de chaque ligne', () => {
  it('fiche du bien : contour et texte verts sur le fond de la page ; plein au survol, au clic, au focus clavier ; « Refuser » inchangé', () => {
    // (05/12/2026) fond BLANC au repos et au survol (contour marqué), vert plein pendant le clic
    expect(CSS_COMMENTAIRES_PROPRIETAIRE).toContain('.cpc-btn-valider.cpc-btn-valider-ligne{background:var(--color-svv-surface)!important;border:2px solid var(--color-svv-green-ink)!important;color:var(--color-svv-green-ink)!important;font-weight:800;box-shadow:none}');
    expect(CSS_COMMENTAIRES_PROPRIETAIRE).toContain('.cpc-btn-valider.cpc-btn-valider-ligne:hover:not(:disabled){box-shadow:0 0 0 2px var(--color-svv-green-ink)}');
    expect(CSS_COMMENTAIRES_PROPRIETAIRE).toContain('.cpc-btn-valider.cpc-btn-valider-ligne:active:not(:disabled){background:var(--color-svv-green-ink)!important;color:var(--color-svv-bg)!important;box-shadow:none}');
    const src = readFileSync(new URL('./ComplementsProprietaireFiche.tsx', import.meta.url), 'utf8');
    expect(src).toMatch(/className="svv-btn svv-btn-primary gst-btn cpc-btn-valider cpc-btn-valider-ligne"[^\n]*data-valider-fiche=/);
    expect(src).toMatch(/className="svv-btn svv-btn-outline gst-btn"[^\n]*data-refuser-fiche=/);
  });
  it('suivi : la même règle (et plus de fond vert plein au repos)', () => {
    const src = readFileSync(new URL('./SuiviComplements.tsx', import.meta.url), 'utf8');
    expect(src).toContain('.cpls-btn-valider{background:var(--color-svv-surface)!important;border:2px solid var(--color-svv-green-ink)!important;color:var(--color-svv-green-ink)!important;font-weight:800;box-shadow:none}');
    expect(src).toContain('.cpls-btn-valider:hover:not(:disabled){box-shadow:0 0 0 2px var(--color-svv-green-ink)}'); // (05/12/2026) le survol ne remplit plus
    expect(src).toContain('.cpls-btn-valider:active:not(:disabled){background:var(--color-svv-green-ink)!important;color:var(--color-svv-bg)!important;box-shadow:none}');
    expect(src).not.toContain('.cpls-btn-valider{background:var(--color-svv-green-ink)');
  });
});
