// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CLASSES_BOUTON_LIGNE, EnveloppeLigne } from './EnveloppeConversation';
import { etatEnveloppe } from '../../../../lib/location/enveloppeConversation';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) L'ENVELOPPE DE LA LIGNE — absente sans conversation (sa place reste, rien ne se décale) ; les traits à la couleur, le nombre,
 * l'info-bulle ; EXACTEMENT les classes des boutons voisins (même hauteur, même arrondi) ; à GAUCHE de « Fiche du bien », sur tous les suivis. ══
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => { root.unmount(); }); container.remove(); });
const monter = async (e: ReturnType<typeof etatEnveloppe>, onOuvrir = vi.fn()) => { await act(async () => { root.render(createElement(EnveloppeLigne, { e, onOuvrir, repere: '7-1' })); }); return onOuvrir; };

describe('🔴🔴 l’enveloppe', () => {
  it('sans conversation : PAS d’enveloppe — une place vide, de la largeur d’une enveloppe (les boutons ne bougent pas)', async () => {
    await monter(null);
    expect(container.querySelector('[data-enveloppe]')).toBeNull();
    expect(container.querySelector('[data-enveloppe-absente="7-1"]')?.className).toBe('env-place');
  });
  it('rouge « 3 » : la couleur des traits, le nombre, l’info-bulle ; au clic, la conversation s’ouvre', async () => {
    const ouvrir = await monter(etatEnveloppe([{ sens: 'envoye', le: '2026-11-10', vraiesPieces: 0 }, { sens: 'envoye', le: '2026-11-15', vraiesPieces: 0 }, { sens: 'envoye', le: '2026-11-20', vraiesPieces: 0 }]));
    const b = container.querySelector('[data-enveloppe]') as HTMLButtonElement;
    expect(b.getAttribute('data-enveloppe')).toBe('rouge');
    expect(b.querySelector('[data-enveloppe-chiffre]')?.textContent).toBe('3');
    expect(b.title).toBe('3 échanges — 3 envoyés, aucune réponse');
    expect(b.style.getPropertyValue('--env-trait')).toBe('var(--color-svv-red)');
    expect(b.style.getPropertyValue('--env-fond')).toBe('var(--color-svv-red-soft)');
    expect(b.querySelector('svg')?.getAttribute('data-dessin')).toBe('fermee');
    await act(async () => { b.click(); });
    expect(ouvrir).toHaveBeenCalledTimes(1);
  });
  it('🔴 la HAUTEUR des boutons voisins : exactement leurs classes (svv-btn, gst-btn, vgp-restituer), même arrondi, même alignement', async () => {
    await monter(etatEnveloppe([{ sens: 'envoye', le: '2026-11-10', vraiesPieces: 0 }, { sens: 'recu', le: '2026-11-28', vraiesPieces: 1 }]));
    const b = container.querySelector('[data-enveloppe]') as HTMLButtonElement;
    expect(CLASSES_BOUTON_LIGNE).toBe('svv-btn svv-btn-outline gst-btn vgp-restituer');
    for (const c of CLASSES_BOUTON_LIGNE.split(' ')) expect(b.classList.contains(c)).toBe(true);
    expect(b.getAttribute('data-enveloppe')).toBe('vert');
    expect(b.querySelector('svg')?.getAttribute('data-dessin')).toBe('trombone');
    // les boutons de la ligne portent ces mêmes classes
    const ecran = readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8');
    expect(ecran).toContain('<a className="svv-btn svv-btn-outline gst-btn vgp-restituer" href={`/admin/location/bien/${l.lotId}`} data-ent-fiche={l.lotId}');
    expect(readFileSync('app/(admin)/admin/(protected)/location/EnveloppeConversation.tsx', 'utf8')).not.toMatch(/min-height|[^-]height:\s*\d+px/); // la hauteur vient des classes des boutons ; l'icône tient dans une ligne de texte (1lh)
    expect(readFileSync('app/(admin)/admin/(protected)/location/EnveloppeConversation.tsx', 'utf8')).toContain('.env-ligne .env-icone{flex:0 0 auto;display:block;width:1lh;height:1lh}');
  });
  it('à GAUCHE de « Fiche du bien » sur l’écran commun des suivis (Entretiens, Assurance locataire, PNO, taxe foncière) ; à gauche de la fiche au 20 %', () => {
    const ecran = readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8');
    expect(ecran.indexOf('<EnveloppeLigne e={l.enveloppe} repere={l.cle}')).toBeGreaterThan(0);
    expect(ecran.indexOf('<EnveloppeLigne e={l.enveloppe} repere={l.cle}')).toBeLessThan(ecran.indexOf('data-ent-fiche={l.lotId}'));
    const vingt = readFileSync('app/(admin)/admin/(protected)/location/VingtPourcent.tsx', 'utf8');
    expect(vingt.indexOf('<EnveloppeLigne e={l.enveloppe} repere={String(l.sortieId)} onOuvrir={() => allerALaConversation(() => setOuvert(true)')).toBeLessThan(vingt.indexOf('data-vgp-fiche={l.sortieId}'));
    expect(vingt).toContain('<EnveloppeLigne e={f.enveloppe} repere={`faite-${f.id}`}');
  });
});

describe('🔴🔴 (Arno, 03/12/2026) les trois états se distinguent par la couleur, le fond et le dessin', () => {
  it('ambre : enveloppe OUVERTE avec une flèche de réponse, traits ambre, fond jaune très pâle', async () => {
    await monter(etatEnveloppe([{ sens: 'envoye', le: '2026-11-10', vraiesPieces: 0 }, { sens: 'recu', le: '2026-11-28', vraiesPieces: 0 }]));
    const b = container.querySelector('[data-enveloppe]') as HTMLButtonElement;
    expect(b.getAttribute('data-enveloppe')).toBe('ambre');
    expect(b.querySelector('svg')?.getAttribute('data-dessin')).toBe('ouverte_reponse');
    expect([b.style.getPropertyValue('--env-trait'), b.style.getPropertyValue('--env-fond'), b.style.getPropertyValue('--env-bord')])
      .toEqual(['var(--color-svv-env-ambre)', 'var(--color-svv-env-ambre-soft)', 'var(--color-svv-env-ambre)']);
  });
});
