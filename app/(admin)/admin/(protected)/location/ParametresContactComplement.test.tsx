// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MOTIF_EMAIL, MOTIF_TELEPHONE, verifierContactGestion } from '../../../../lib/location/complement/contactGestion';

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/location' }));
const { RoueParametresLocation } = await import('./ParametresLocation');

/**
 * 🔴🔴 (Arno, 15/12/2026) « Vos informations n'ont pas pu être transmises au service gestion. Réessayez dans quelques minutes, ou contactez-nous : [téléphone
 * et e-mail de la gestion] » — le téléphone n'existait nulle part : il se règle ici, dans Location › Paramètres › « Complément propriétaire » (aucun numéro
 * dans le code). Les VRAIS composants, route simulée : rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const json = (corps: unknown) => ({ ok: true, status: 200, json: async () => corps }) as unknown as Response;
let container: HTMLDivElement;
let root: Root;
let posts: Record<string, unknown>[];
let contactGestion: Record<string, unknown> | undefined;
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  posts = [];
  contactGestion = { telephone: null, email: null, emailParDefaut: 'gestion@exemple.test', saisi: null, disponible: true };
  global.fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return json({ etat: 'ok' }); }
    return json({ etat: 'ok', data: { destinataires: [], destinatairesSaisis: null, versions: [], aujourdhui: '2026-12-15', manquantes: [], archivage: { mois: 24, disponible: true }, contactGestion } });
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });

const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const clic = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { el!.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await calmer(); };
const saisir = async (el: Element | null, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, v); el!.dispatchEvent(new Event('input', { bubbles: true })); });
};
const ouvrirOnglet = async () => {
  await act(async () => { root.render(createElement(RoueParametresLocation, { administrateur: true })); });
  await clic(container.querySelector('[data-roue-parametres]'));
  await clic(container.querySelector('[role="tab"][data-onglet="complement"]'));
};

describe('🔴🔴 Location › Paramètres › « Complément propriétaire » : les coordonnées de la gestion montrées au propriétaire', () => {
  it('l’onglet : téléphone et e-mail, ce que la page montre sans eux, « jamais enregistré »', async () => {
    await ouvrirOnglet();
    const s = container.querySelector('[data-onglet-complement]');
    expect(s).not.toBeNull();
    expect(s!.querySelector('[data-champ-contact="telephone"] input')?.getAttribute('type')).toBe('tel');
    expect((s!.querySelector('[data-champ-contact="email"] input') as HTMLInputElement).placeholder).toBe('gestion@exemple.test');
    expect(s!.querySelector('[data-contact-defaut]')?.textContent).toContain('Sans e-mail : l’adresse de la gestion (gestion@exemple.test).');
    expect(s!.querySelector('[data-contact-saisi]')?.textContent).toBe('Jamais enregistré : la page montre l’e-mail de la gestion seulement.');
  });
  it('« Enregistrer » : l’action et les valeurs, un message de réussite', async () => {
    await ouvrirOnglet();
    await saisir(container.querySelector('[data-champ-contact="telephone"] input'), '01 23 45 67 89');
    await saisir(container.querySelector('[data-champ-contact="email"] input'), 'Gestion@Exemple.test');
    await clic(container.querySelector('[data-enregistrer-parametres]'));
    expect(posts).toEqual([{ action: 'complement-contact', telephone: '01 23 45 67 89', email: 'gestion@exemple.test' }]);
    expect(container.querySelector('[data-info-parametres]')?.textContent).toBe('Coordonnées enregistrées : la page du propriétaire les montre dès maintenant.');
  });
  it('une valeur fausse : le motif, rien n’est envoyé', async () => {
    await ouvrirOnglet();
    await saisir(container.querySelector('[data-champ-contact="telephone"] input'), 'appelez-nous');
    await clic(container.querySelector('[data-enregistrer-parametres]'));
    expect(posts).toEqual([]);
    expect(container.querySelector('[data-motif-parametres]')?.textContent).toBe(MOTIF_TELEPHONE);
  });
  it('sans la 561 : « Enregistrer » est désactivé, et le dit', async () => {
    contactGestion = { telephone: null, email: null, emailParDefaut: null, saisi: null, disponible: false };
    await ouvrirOnglet();
    expect((container.querySelector('[data-enregistrer-parametres]') as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector('[data-onglet-complement]')?.textContent).toContain('migration 561');
  });
});

describe('le contrôle des coordonnées (pur, mêmes règles que la base)', () => {
  it('vides : « non réglé » ; formats acceptés et normalisés', () => {
    expect(verifierContactGestion({})).toEqual({ ok: true, telephone: null, email: null });
    expect(verifierContactGestion({ telephone: ' 01  23 45 67 89 ', email: ' Gestion@Exemple.FR ' })).toEqual({ ok: true, telephone: '01 23 45 67 89', email: 'gestion@exemple.fr' });
    expect(verifierContactGestion({ telephone: '+33 (0)1.23.45.67.89' })).toEqual({ ok: true, telephone: '+33 (0)1.23.45.67.89', email: null });
  });
  it('refus : lettres, trop peu ou trop de chiffres ; e-mail mal formé', () => {
    for (const t of ['01 23 AB 67', '12345', '1234567890123456']) expect(verifierContactGestion({ telephone: t })).toEqual({ ok: false, motif: MOTIF_TELEPHONE });
    for (const e of ['gestion', 'gestion@', 'a b@c.fr', '@exemple.fr']) expect(verifierContactGestion({ email: e })).toEqual({ ok: false, motif: MOTIF_EMAIL });
  });
});

/* 🔴🔴 (Arno, 15/12/2026, après-midi) « un mail à Addoc, adresse réglable dans Location › Paramètres « Complément propriétaire » (valeur par défaut
   gestion.criterimmo@gmail.com) » */
describe('🔴🔴 (Arno, 15/12/2026, après-midi) l’adresse d’Addoc, dans le même onglet', () => {
  const avecAddoc = (addoc: Record<string, unknown>) => {
    global.fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return json({ etat: 'ok' }); }
      return json({ etat: 'ok', data: { destinataires: [], destinatairesSaisis: null, versions: [], aujourdhui: '2026-12-15', manquantes: [], archivage: { mois: 24, disponible: true },
        contactGestion, addoc } });
    }) as unknown as typeof fetch;
  };
  it('le champ, l’adresse par défaut, « jamais enregistrée » ; modifiée : enregistrée avec les coordonnées', async () => {
    avecAddoc({ adresse: null, parDefaut: 'gestion.criterimmo@gmail.com', saisi: null, disponible: true });
    await ouvrirOnglet();
    const s = container.querySelector('[data-onglet-complement]')!;
    expect(s.querySelector('[data-addoc-titre]')?.textContent).toBe('Addoc (comptabilité)');
    expect((s.querySelector('[data-champ-addoc] input') as HTMLInputElement).placeholder).toBe('gestion.criterimmo@gmail.com');
    expect(s.querySelector('[data-addoc-saisi]')?.textContent).toBe('Sans adresse : gestion.criterimmo@gmail.com. Jamais enregistrée : l’adresse par défaut vaut.');
    await saisir(s.querySelector('[data-champ-addoc] input'), 'Compta@Exemple.test');
    await clic(container.querySelector('[data-enregistrer-parametres]'));
    expect(posts).toEqual([{ action: 'complement-contact', telephone: '', email: '', addoc: 'compta@exemple.test' }]);
    expect(container.querySelector('[data-info-parametres]')?.textContent).toBe('Coordonnées et adresse d’Addoc enregistrées.');
  });
  it('inchangée : rien de plus n’est envoyé ; fausse : le motif, rien n’est envoyé', async () => {
    avecAddoc({ adresse: 'compta@exemple.test', parDefaut: 'gestion.criterimmo@gmail.com', saisi: { le: '2026-12-15 15:00:00+01', par: 'Arnaud Jorel' }, disponible: true });
    await ouvrirOnglet();
    expect(container.querySelector('[data-addoc-saisi]')?.textContent).toBe('Sans adresse : gestion.criterimmo@gmail.com. Dernier enregistrement le 15/12/2026 par Arnaud Jorel.');
    await clic(container.querySelector('[data-enregistrer-parametres]'));
    expect(posts).toEqual([{ action: 'complement-contact', telephone: '', email: '' }]);
    posts = [];
    await saisir(container.querySelector('[data-champ-addoc] input'), 'pas une adresse');
    await clic(container.querySelector('[data-enregistrer-parametres]'));
    expect(posts).toEqual([]);
    expect(container.querySelector('[data-motif-parametres]')?.textContent).toBe('L’adresse d’Addoc n’est pas une adresse e-mail valable.');
  });
});
