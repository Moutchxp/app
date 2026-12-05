import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CSS_COMMENTAIRES_PROPRIETAIRE } from './ComplementsProprietaireFiche';

/** 🔴 Arno (05/12/2026) — « Valider » de chaque ligne (suivi ET fiche du bien) : le style de « Tout valider » (contour vert au repos, plein au survol / au clic). */
describe('« Valider » de chaque ligne', () => {
  it('fiche du bien : contour et texte verts sur le fond de la page ; plein au survol, au clic, au focus clavier ; « Refuser » inchangé', () => {
    expect(CSS_COMMENTAIRES_PROPRIETAIRE).toContain('.cpc-btn-valider.cpc-btn-valider-ligne{background:var(--color-svv-bg)!important;border:2px solid var(--color-svv-green-ink)!important;color:var(--color-svv-green-ink)!important;font-weight:800}');
    expect(CSS_COMMENTAIRES_PROPRIETAIRE).toContain('.cpc-btn-valider.cpc-btn-valider-ligne:hover:not(:disabled),.cpc-btn-valider.cpc-btn-valider-ligne:active:not(:disabled),.cpc-btn-valider.cpc-btn-valider-ligne:focus-visible{background:var(--color-svv-green-ink)!important;color:var(--color-svv-bg)!important}');
    const src = readFileSync(new URL('./ComplementsProprietaireFiche.tsx', import.meta.url), 'utf8');
    expect(src).toMatch(/className="svv-btn svv-btn-primary gst-btn cpc-btn-valider cpc-btn-valider-ligne"[^\n]*data-valider-fiche=/);
    expect(src).toMatch(/className="svv-btn svv-btn-outline gst-btn"[^\n]*data-refuser-fiche=/);
  });
  it('suivi : la même règle (et plus de fond vert plein au repos)', () => {
    const src = readFileSync(new URL('./SuiviComplements.tsx', import.meta.url), 'utf8');
    expect(src).toContain('.cpls-btn-valider{background:var(--color-svv-bg)!important;border:2px solid var(--color-svv-green-ink)!important;color:var(--color-svv-green-ink)!important;font-weight:800}');
    expect(src).not.toContain('.cpls-btn-valider{background:var(--color-svv-green-ink)');
  });
});
