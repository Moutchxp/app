// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SuiviEntretiensLu } from '../../../../lib/location/suiviEntretien';

/**
 * 🔴🔴 Arno (01/12/2026, 14h07, lot F2) — LE LIEN DE L'ALERTE (« Ouvrir la boîte d'entretien de … ») ET « NOTER UN APPEL », sur le vrai écran.
 * La fenêtre d'écriture (`Redaction`) est doublée : elle montre seulement ce qu'elle reçoit (destinataire, objet) — rien ne part, AUCUN « Envoyer ».
 */
vi.mock('../gestion/Redaction', () => ({
  Redaction: (p: { brouillon: { a: string[]; objet: string } }) => createElement('div', { 'data-redaction': '', 'data-a': p.brouillon.a.join(','), 'data-objet': p.brouillon.objet }),
}));
vi.mock('../../../../lib/gestion/nouveauMessageBien', () => ({ brouillonNouveauDepuisLeBien: async (b: unknown) => ({ ...(b as object), suggestionsBien: [] }) }));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { EcranEntretiens } = await import('./Entretiens');

const ech = (id: number, d: string | null) => ({ entretienId: id, sorte: 'chaudiere' as const, nom: null, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: false });
const ligne = (lot: number, loc: number, nom: string, echeances: ReturnType<typeof ech>[], extra: Record<string, unknown> = {}) => ({
  cle: `${lot}-${loc}`, lotId: lot, lotCle: `W${lot}`, logement: `${lot} rue _TEST`, colocataires: [], echeances, realisations: [],
  locataire: { locataireId: loc, occupationId: loc, nom, emails: [`a.jorel+entretien-cas${String(loc).padStart(2, '0')}@sansvisavis.com`], entree: null, telephones: ['06 12 34 56 78'] }, ...extra });
let donnees: SuiviEntretiensLu; let posts: unknown[];
let container: HTMLDivElement; let root: Root;
const contexte = { schemaPret: true, peutEnvoyer: true, jetonPresent: true, signature: 'S', signatureHtml: null, nomExpediteur: 'G', adresseGestion: 'gestion@criterimmo.fr', delaiAnnulationS: 10 };
beforeEach(() => {
  donnees = { aujourdhui: '2026-12-01', disponible: true, realisationDisponible: true, lignes: [
    ligne(6, 6, '_TEST CAS 06 Dépassé J+16', [ech(6, '2026-11-15')], { alertes: [{ jour: '2026-12-01', rang: 2 }, { jour: '2026-11-16', rang: 1 }],
      appels: [{ id: 4, le: '25/11/2026 10:00', resultat: 'messagerie', commentaire: 'rappeler', par: 'jb.pons@sansvisavis.com' }] }),
    ligne(7, 7, '_TEST CAS 07', [ech(7, '2027-06-01')]),
  ] };
  posts = [];
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return { ok: true, status: 200, json: async () => ({ etat: 'ok' }) } as unknown as Response; }
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: String(u).includes('pastille') ? { pastille: 1 } : donnees }) } as unknown as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); };

describe('🔴🔴 le lien de l’alerte, connecté', () => {
  it('la ligne dépliée, sa boîte ouverte, la fenêtre d’écriture au SEUL locataire, sur le modèle du rang (2e relance) ; le lien est retiré de l’adresse', async () => {
    window.history.replaceState(null, '', '/admin/gestion?ecran=entretiens&entretienMail=6-6&entretienRang=2');
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
    const l = container.querySelector('[data-ent-ligne="6-6"]') as HTMLElement;
    expect(l.querySelector('[data-ent-detail]')).not.toBeNull();
    const r = container.querySelector('[data-ent-mail="6-6"] [data-redaction]') as HTMLElement;
    expect(r.getAttribute('data-a')).toBe('a.jorel+entretien-cas06@sansvisavis.com');
    expect(r.getAttribute('data-objet')).toBe('2e RELANCE — entretien dépassé de 16 jours — Chaudière — 6 rue _TEST');
    // le lien est retiré ; 🔴 (16h59) l'état de l'écran s'écrit dans l'adresse (la ligne dépliée, sa catégorie)
    expect(window.location.search).toBe('?ecran=entretiens&entCats=depasse&entLignes=6-6');
    expect(posts).toEqual([]); // rien n'est parti : l'envoi reste au clic sur « Envoyer »
  });
  it('l’historique des relances de la ligne : alertes au service gestion et appels notés', async () => {
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/location' })); }); await calmer();
    const l = container.querySelector('[data-ent-ligne="6-6"]') as HTMLElement;
    await act(async () => { (l.querySelector('[aria-controls]') as HTMLElement).click(); }); await calmer();
    // 🔴 (14h59, point 7) le résumé : la plus récente des relances ; le détail à la demande
    expect(l.querySelector('[data-ent-bloc-resume="relances"]')?.textContent).toBe('Alerte au service gestion n°2 le 01/12/2026');
    expect(l.querySelector('[data-ent-bloc="relances"]')?.textContent).toContain('Historique des relances (3)');
    await act(async () => { (l.querySelector('[data-ent-bloc="relances"]') as HTMLButtonElement).click(); }); await calmer();
    expect([...l.querySelectorAll('[data-ent-relances] li')].map((x) => x.textContent)).toEqual([
      'Alerte au service gestion n°2 le 01/12/2026', 'Alerte au service gestion n°1 le 16/11/2026', 'Appel le 25/11/2026 10:00 — A laissé un message · rappeler — noté par jb.pons@sansvisavis.com']);
  });
});

describe('🔴🔴 « Noter un appel »', () => {
  it('la fenêtre : interlocuteur, date et heure (maintenant par défaut), résultat obligatoire ; l’envoi au serveur', async () => {
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/location' })); }); await calmer();
    await act(async () => { (container.querySelector('[data-ent-noter-appel="6-6"]') as HTMLButtonElement).click(); }); await calmer();
    const f = document.querySelector('[data-ent-fenetre-appel]') as HTMLElement;
    expect(f.querySelector('[data-ent-appel-interlocuteur]')?.textContent).toBe('Interlocuteur : _TEST CAS 06 Dépassé J+16 · 06 12 34 56 78');
    expect((f.querySelector('[data-ent-appel-quand]') as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    const enregistrer = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Enregistrer') as HTMLButtonElement;
    await act(async () => { enregistrer.click(); }); await calmer();
    expect(document.querySelector('[data-ent-appel-refus]')?.textContent).toBe('Choisissez le résultat de l’appel.');
    expect(posts).toEqual([]);
    await act(async () => { (f.querySelector('[data-ent-appel-resultat]') as HTMLElement).click(); }); await calmer();
    // 🔴 (14h59, point 5) le commentaire : un vrai champ, bordé, d'au moins 3 lignes
    expect((f.querySelector('[data-ent-appel-commentaire]') as HTMLTextAreaElement).rows).toBeGreaterThanOrEqual(3);
    expect(readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8')).toContain('.ent-facture textarea[data-ent-appel-commentaire]{display:block;width:100%;box-sizing:border-box;min-height:5.2em;padding:10px 12px;border:1px solid var(--color-svv-line-strong)');
    expect([...document.querySelectorAll('[role="option"]')].map((o) => o.textContent)).toContain('A laissé un message');
    const opt = [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent === 'Promet d’envoyer la facture') as HTMLElement;
    await act(async () => { opt.click(); }); await calmer();
    await act(async () => { enregistrer.click(); }); await calmer();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ action: 'appel', lotId: 6, locataireId: 6, resultat: 'promet_facture', commentaire: '' });
    expect(document.querySelector('[data-ent-message]')?.textContent).toBe('✓ Appel noté — _TEST CAS 06 Dépassé J+16 : Promet d’envoyer la facture');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 15h35) la fenêtre d’écriture ne propose QUE la réserve de la ligne (donnée par le serveur)', () => {
  const ouvrirModule = async (cle: string) => {
    window.history.replaceState(null, '', `/admin/gestion?ecran=entretiens&entretienMail=${cle}`);
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
    const m = container.querySelector(`[data-ent-mail="${cle}"]`) as HTMLElement;
    await act(async () => { (m.querySelector('[data-vgp-mail-modele]') as HTMLElement).click(); }); await calmer();
    return { titre: m.querySelector('[data-suivi-titre-modeles]')?.textContent, options: [...document.querySelectorAll('[role="option"]')].map((o) => (o.textContent ?? '').replace(o.querySelector('[data-pastille-choix]')?.textContent ?? '', '').replace(/^✓/, '')) }; // « ✓ » : l'option choisie
  };
  it('« Entretien dépassé » : la réserve Urgence, et elle seule', async () => {
    donnees.lignes[0] = { ...donnees.lignes[0], reserve: 'urgence' } as never;
    const r = await ouvrirModule('6-6');
    expect(r.titre).toBe('Bibliothèque de mails pré-remplis'); // 🔴 (19h09) le libellé exact ; les réserves sont les groupes de la liste
    expect(r.options).toEqual(['Message libre', 'Entretien dépassé — urgence', '2e relance — entretien dépassé', 'Relance n°… — entretien toujours non justifié',
      'Suite à appel — échange', 'Suite à appel — message laissé']);
  });
  it('« À venir » : la réserve Rappels, et elle seule', async () => {
    donnees.lignes[1] = { ...donnees.lignes[1], reserve: 'rappel' } as never;
    const r = await ouvrirModule('7-7');
    expect(r.titre).toBe('Bibliothèque de mails pré-remplis'); // 🔴 (19h09) le libellé exact ; les réserves sont les groupes de la liste
    expect(r.options).toEqual(['Message libre', 'Rappel d’entretien', 'Relance — entretien à prévoir', 'Suite à appel — échange', 'Suite à appel — message laissé']);
  });
  it('« Date à renseigner » ou « À jour » : ni Rappels ni Urgence — seulement « Suite à un appel » et le message libre ; « Envoyer un mail » reste', async () => {
    donnees.lignes[1] = { ...donnees.lignes[1], reserve: null } as never;
    const r = await ouvrirModule('7-7');
    expect(r.titre).toBe('Bibliothèque de mails pré-remplis'); // 🔴 (19h09) le libellé exact ; les réserves sont les groupes de la liste
    expect(r.options).toEqual(['Message libre', 'Suite à appel — échange', 'Suite à appel — message laissé']);
    expect(container.querySelector('[data-ent-envoyer-mail="7-7"]')).not.toBeNull();
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 15h54) après « Noter un appel » : le mail « Suite à un appel » proposé, jamais envoyé tout seul', () => {
  const noter = async (resultatLibelle: string) => {
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
    await act(async () => { (container.querySelector('[data-ent-noter-appel="6-6"]') as HTMLButtonElement).click(); }); await calmer();
    const f = document.querySelector('[data-ent-fenetre-appel]') as HTMLElement;
    await act(async () => { (f.querySelector('[data-ent-appel-resultat]') as HTMLElement).click(); }); await calmer();
    await act(async () => { ([...document.querySelectorAll('[role="option"]')].find((o) => (o.textContent ?? '').replace(o.querySelector('[data-pastille-choix]')?.textContent ?? '', '').replace(/^✓/, '') === resultatLibelle) as HTMLElement).click(); }); await calmer();
    await act(async () => { ([...document.querySelectorAll('button')].find((b) => b.textContent === 'Enregistrer') as HTMLButtonElement).click(); }); await calmer();
  };
  const bouton = (t: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === t) as HTMLButtonElement | undefined;
  it('« Joint » → « Suite à appel — échange » : la fenêtre d’écriture s’ouvre, au seul locataire, préremplie ; RIEN n’est envoyé', async () => {
    await noter('Joint');
    expect(document.body.textContent).toContain('Ouvrir le mail « Suite à appel — échange », prérempli pour _TEST CAS 06 Dépassé J+16 ? Rien ne part sans « Envoyer ».');
    await act(async () => { bouton('Ouvrir le mail')!.click(); }); await calmer();
    const r = container.querySelector('[data-ent-mail="6-6"] [data-redaction]') as HTMLElement;
    expect(r.getAttribute('data-a')).toBe('a.jorel+entretien-cas06@sansvisavis.com');
    expect(r.getAttribute('data-objet')).toBe('Suite à notre échange téléphonique — entretien de votre logement — Chaudière — 6 rue _TEST');
    expect(posts.map((p) => (p as { action?: string }).action)).toEqual(['appel']); // l'appel seul ; aucun envoi
  });
  it('« Promet d’envoyer la facture » → « échange » ; « A laissé un message » → « message laissé »', async () => {
    await noter('Promet d’envoyer la facture');
    expect(document.body.textContent).toContain('« Suite à appel — échange »');
    await act(async () => { bouton('Plus tard')!.click(); }); await calmer();
    act(() => { root.unmount(); }); root = createRoot(container);
    await noter('A laissé un message');
    expect(document.body.textContent).toContain('« Suite à appel — message laissé »');
  });
  it('« Injoignable » : rien n’est proposé ; « Plus tard » : l’appel reste enregistré, rien n’est ouvert', async () => {
    await noter('Injoignable');
    expect(bouton('Ouvrir le mail')).toBeUndefined();
    expect(container.querySelector('[data-ent-message]')?.textContent).toBe('✓ Appel noté — _TEST CAS 06 Dépassé J+16 : Injoignable');
    act(() => { root.unmount(); }); root = createRoot(container);
    await noter('Joint');
    await act(async () => { bouton('Plus tard')!.click(); }); await calmer();
    expect(container.querySelector('[data-ent-mail]')).toBeNull();
    expect(posts.filter((p) => (p as { action?: string }).action === 'appel')).toHaveLength(2);
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 16h20) le bien VACANT : la ligne du propriétaire, ses modèles', () => {
  it('« Bien vacant — propriétaire » à la place du locataire ; la fenêtre d’écriture ne propose QUE les modèles du propriétaire ; adressée au seul propriétaire', async () => {
    donnees.lignes[1] = { ...donnees.lignes[1], cle: '7-p40', pour: 'proprietaire', reserve: 'rappel',
      locataire: { locataireId: 40, occupationId: 0, nom: '_TEST CAS 17 Propriétaire', emails: ['a.jorel+entretien-cas17@sansvisavis.com'], entree: null, telephones: [] } } as never;
    window.history.replaceState(null, '', '/admin/gestion?ecran=entretiens&entretienMail=7-p40');
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
    expect(container.querySelector('[data-ent-ligne="7-p40"] [data-ent-locataire]')?.textContent).toBe('Bien vacant — propriétaire : _TEST CAS 17 Propriétaire');
    const m = container.querySelector('[data-ent-mail="7-p40"]') as HTMLElement;
    expect(m.querySelector('[data-redaction]')?.getAttribute('data-a')).toBe('');
    await act(async () => { (m.querySelector('[data-vgp-mail-modele]') as HTMLElement).click(); }); await calmer();
    expect([...document.querySelectorAll('[role="option"]')].map((o) => (o.textContent ?? '').replace(o.querySelector('[data-pastille-choix]')?.textContent ?? '', '').replace(/^✓/, ''))).toEqual(['Message libre',
      'Rappel d’entretien (propriétaire)', 'Relance — entretien à prévoir (propriétaire)', 'Suite à appel — échange (propriétaire, bien vacant)', 'Suite à appel — message laissé (propriétaire, bien vacant)']);
    await act(async () => { ([...document.querySelectorAll('[role="option"]')].find((o) => o.textContent?.includes('Rappel d’entretien (propriétaire)')) as HTMLElement).click(); }); await calmer();
    expect(container.querySelector('[data-ent-mail="7-p40"] [data-redaction]')?.getAttribute('data-a')).toBe('a.jorel+entretien-cas17@sansvisavis.com');
    expect(container.querySelector('[data-ent-mail="7-p40"] [data-redaction]')?.getAttribute('data-objet')).toBe('Entretien à prévoir — Chaudière — 7 rue _TEST');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 18h04, point 4) « Demande au propriétaire » à l’écran', () => {
  it('« Date à renseigner » : la réserve proposée ; un brouillon PAR propriétaire, adressé à lui seul ; ailleurs : absente', async () => {
    const proprios = [{ id: 40, nom: '_TEST Propriétaire A', emails: ['a.jorel+proprio-a@sansvisavis.com'] }, { id: 41, nom: '_TEST Propriétaire B', emails: ['a.jorel+proprio-b@sansvisavis.com'] }];
    donnees.lignes = [{ ...ligne(8, 8, '_TEST CAS 01', [{ ...ech(8, null) }]), proprietaires: proprios, reserve: null } as never, { ...donnees.lignes[0], proprietaires: proprios } as never];
    window.history.replaceState(null, '', '/admin/gestion?ecran=entretiens&entretienMail=8-8');
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
    const m = container.querySelector('[data-ent-mail="8-8"]') as HTMLElement;
    await act(async () => { (m.querySelector('[data-vgp-mail-modele]') as HTMLElement).click(); }); await calmer();
    expect([...document.querySelectorAll('[role="option"]')].map((o) => (o.textContent ?? '').replace(o.querySelector('[data-pastille-choix]')?.textContent ?? '', '').replace(/^✓/, ''))).toEqual(['Message libre',
      'Demande au propriétaire — date du dernier entretien', 'Suite à appel — échange (propriétaire, date d’entretien)', 'Suite à appel — message laissé (propriétaire, date d’entretien)']); // 🔴 (19h48) au propriétaire
    await act(async () => { ([...document.querySelectorAll('[role="option"]')].find((o) => o.textContent?.includes('Demande au propriétaire')) as HTMLElement).click(); }); await calmer();
    expect([...container.querySelectorAll('[data-ent-mail="8-8"] [data-redaction]')].map((r) => [r.getAttribute('data-a'), r.getAttribute('data-objet')])).toEqual([
      ['a.jorel+proprio-a@sansvisavis.com', 'Entretien de votre bien — Chaudière — date du dernier entretien, 8 rue _TEST'],
      ['a.jorel+proprio-b@sansvisavis.com', 'Entretien de votre bien — Chaudière — date du dernier entretien, 8 rue _TEST']]);
    expect(posts).toEqual([]); // rien ne part sans « Envoyer »
  });
  it('« Entretien dépassé » : la réserve n’est pas proposée', async () => {
    donnees.lignes = [{ ...donnees.lignes[0], proprietaires: [{ id: 40, nom: 'P', emails: ['a.jorel+proprio-a@sansvisavis.com'] }] } as never];
    window.history.replaceState(null, '', '/admin/gestion?ecran=entretiens&entretienMail=6-6');
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
    await act(async () => { (container.querySelector('[data-ent-mail="6-6"] [data-vgp-mail-modele]') as HTMLElement).click(); }); await calmer();
    expect([...document.querySelectorAll('[role="option"]')].map((o) => o.textContent ?? '').some((t) => t.includes('Demande au propriétaire'))).toBe(false);
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 19h09, point 3) « Envoyer un mail » : le haut du bloc à l’écran ; « Bibliothèque de mails pré-remplis »', () => {
  it('au clic, la fenêtre s’ouvre et la page défile jusqu’au haut du bloc ; le libellé exact, sans suffixe ; les groupes restent ; un modèle remplit À et Objet', async () => {
    const vus: Element[] = [];
    (Element.prototype as unknown as { scrollIntoView: (o?: unknown) => void }).scrollIntoView = function (this: Element) { vus.push(this); };
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
    await act(async () => { const d = container.querySelector('[data-ent-categorie="depasse"] details') as HTMLDetailsElement; d.open = true; d.dispatchEvent(new Event('toggle')); });
    await act(async () => { (container.querySelector('[data-ent-ligne="6-6"] [data-vgp-deplier]') as HTMLButtonElement).click(); });
    await act(async () => { (container.querySelector('[data-ent-envoyer-mail="6-6"]') as HTMLButtonElement).click(); }); await calmer();
    await act(async () => { await new Promise((r) => setTimeout(r, 220)); });
    expect(vus.at(-1)?.getAttribute('data-ent-mail')).toBe('6-6');
    const m = container.querySelector('[data-ent-mail="6-6"]') as HTMLElement;
    expect(m.querySelector('[data-suivi-titre-modeles]')?.textContent).toBe('Bibliothèque de mails pré-remplis');
    await act(async () => { (m.querySelector('[data-vgp-mail-modele]') as HTMLElement).click(); }); await calmer();
    expect(document.querySelector('[role="listbox"]')?.textContent).toContain('Urgence — date dépassée');
    expect(document.querySelector('[role="listbox"]')?.textContent).toContain('Suite à un appel');
    await act(async () => { ([...document.querySelectorAll('[role="option"]')].find((o) => o.textContent?.includes('2e relance')) as HTMLElement).click(); }); await calmer();
    const r = container.querySelector('[data-ent-mail="6-6"] [data-redaction]') as HTMLElement;
    expect([r.getAttribute('data-a'), r.getAttribute('data-objet')]).toEqual(['a.jorel+entretien-cas06@sansvisavis.com', '2e RELANCE — entretien dépassé de 16 jours — Chaudière — 6 rue _TEST']);
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 19h09, point 4) « Demande au propriétaire » TOUJOURS visible en « Date à renseigner »', () => {
  const ouvrirListe = async (proprietaires: unknown[]) => {
    donnees.lignes = [{ ...ligne(8, 8, '_TEST CAS 01', [{ ...ech(8, null) }]), proprietaires, reserve: null } as never];
    window.history.replaceState(null, '', '/admin/gestion?ecran=entretiens&entretienMail=8-8');
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
    await act(async () => { (container.querySelector('[data-ent-mail="8-8"] [data-vgp-mail-modele]') as HTMLElement).click(); }); await calmer();
    return [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent?.includes('Demande au propriétaire')) as HTMLElement;
  };
  it('aucun propriétaire en fiche : l’entrée est là, GRISÉE, avec « Aucun propriétaire en fiche — à renseigner dans la fiche du bien » ; on ne peut pas la choisir', async () => {
    const o = await ouvrirListe([]);
    expect(o.getAttribute('aria-disabled')).toBe('true');
    // 🔴 (03/12/2026) la pastille de catégorie « Demande initiale » précède le libellé
    expect(o.querySelector('[data-pastille-choix]')?.textContent).toBe('Demande initiale');
    expect((o.textContent ?? '').replace('Demande initiale', '')).toBe('Demande au propriétaire — date du dernier entretien — Aucun propriétaire en fiche — à renseigner dans la fiche du bien');
    await act(async () => { o.click(); }); await calmer();
    expect(container.querySelector('[data-ent-mail="8-8"] [data-redaction]')?.getAttribute('data-objet') ?? '').not.toContain('date du dernier entretien');
  });
  it('un propriétaire en fiche : l’entrée est active et adresse le mail au propriétaire', async () => {
    const o = await ouvrirListe([{ id: 359, nom: '_TEST CAS 01 Propriétaire', emails: ['a.jorel+entretien-cas01-proprio@sansvisavis.com'] }]);
    expect(o.getAttribute('aria-disabled')).toBeNull();
    await act(async () => { o.click(); }); await calmer();
    expect(container.querySelector('[data-ent-mail="8-8"] [data-redaction]')?.getAttribute('data-a')).toBe('a.jorel+entretien-cas01-proprio@sansvisavis.com');
  });
  it('le jeu _TEST : le cas 01 a son propriétaire _TEST (recette seulement, par le script de démonstration)', () => {
    const d = readFileSync('app/scripts/entretiens-demo.ts', 'utf8');
    expect(d).toContain("'a.jorel+entretien-cas01-proprio@sansvisavis.com'");
    expect(d).toContain("WHERE wippimmo_id = 'demo-entretien-cas01'");
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 19h48, point 1) « Suite à un appel » en « Date à renseigner » : au propriétaire', () => {
  const proprios = [{ id: 40, nom: '_TEST Propriétaire A', emails: ['a.jorel+proprio-a@sansvisavis.com'] }, { id: 41, nom: '_TEST Propriétaire B', emails: ['a.jorel+proprio-b@sansvisavis.com'] }];
  const libelles = () => [...document.querySelectorAll('[role="option"]')].map((o) => (o.textContent ?? '').replace(o.querySelector('[data-pastille-choix]')?.textContent ?? '', '').replace(/^✓/, ''));
  it('« Date à renseigner » (ligne d’un locataire) : les versions propriétaire à la place des versions locataire ; un brouillon par propriétaire', async () => {
    donnees.lignes = [{ ...ligne(8, 8, '_TEST CAS 01', [{ ...ech(8, null) }]), proprietaires: proprios, reserve: null } as never];
    window.history.replaceState(null, '', '/admin/gestion?ecran=entretiens&entretienMail=8-8');
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
    await act(async () => { (container.querySelector('[data-ent-mail="8-8"] [data-vgp-mail-modele]') as HTMLElement).click(); }); await calmer();
    expect(libelles()).toEqual(['Message libre', 'Demande au propriétaire — date du dernier entretien', 'Suite à appel — échange (propriétaire, date d’entretien)', 'Suite à appel — message laissé (propriétaire, date d’entretien)']);
    await act(async () => { ([...document.querySelectorAll('[role="option"]')].find((o) => o.getAttribute('data-option') === 'p_info_message') as HTMLElement).click(); }); await calmer();
    expect([...container.querySelectorAll('[data-ent-mail="8-8"] [data-redaction]')].map((r) => [r.getAttribute('data-a'), r.getAttribute('data-objet')])).toEqual([
      ['a.jorel+proprio-a@sansvisavis.com', 'Entretien de votre bien — Chaudière — suite à notre appel, 8 rue _TEST'],
      ['a.jorel+proprio-b@sansvisavis.com', 'Entretien de votre bien — Chaudière — suite à notre appel, 8 rue _TEST']]);
    expect(posts).toEqual([]);
  });
  it('les autres catégories : les versions locataire, inchangées', async () => {
    donnees.lignes = [{ ...donnees.lignes[0], proprietaires: proprios } as never];
    window.history.replaceState(null, '', '/admin/gestion?ecran=entretiens&entretienMail=6-6');
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
    await act(async () => { (container.querySelector('[data-ent-mail="6-6"] [data-vgp-mail-modele]') as HTMLElement).click(); }); await calmer();
    expect(libelles().filter((x) => x.startsWith('Suite à appel'))).toEqual(['Suite à appel — échange', 'Suite à appel — message laissé']);
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 19h48, point 2) « Noter un appel » en « Date à renseigner » : l’interlocuteur', () => {
  const proprios = [{ id: 40, nom: '_TEST Propriétaire A', emails: ['a.jorel+proprio-a@sansvisavis.com'] }, { id: 41, nom: '_TEST Propriétaire B', emails: ['a.jorel+proprio-b@sansvisavis.com'] }];
  const monterLigne = async (lignes: unknown[], cle: string) => {
    donnees.lignes = lignes as never;
    window.history.replaceState(null, '', `/admin/gestion?ecran=entretiens&entretienMail=${cle}`);
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
    await act(async () => { (container.querySelector(`[data-ent-noter-appel="${cle}"]`) as HTMLButtonElement).click(); }); await calmer();
  };
  const choisir = async (sel: string, id: string) => {
    await act(async () => { (document.querySelector(`${sel}`) as HTMLElement).click(); });
    await act(async () => { (document.querySelector(`[role="option"][data-option="${id}"]`) as HTMLElement).click(); }); await calmer();
  };
  const enregistrer = async () => { await act(async () => { ([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Enregistrer') as HTMLButtonElement).click(); }); await calmer(); };
  it('par défaut le propriétaire en fiche ; « Joint » → la version propriétaire « recherche d’information », au SEUL propriétaire appelé ; rien ne part', async () => {
    await monterLigne([{ ...ligne(8, 8, '_TEST CAS 01', [{ ...ech(8, null) }]), proprietaires: proprios, reserve: null }], '8-8');
    expect([...document.querySelectorAll('[data-ent-appel-qui]')].length).toBe(1);
    expect(document.querySelector('[data-ent-appel-qui]')?.getAttribute('data-valeur')).toBe('p40');
    await choisir('[data-ent-appel-qui]', 'p41');
    await choisir('[data-ent-appel-resultat]', 'joint');
    await enregistrer();
    expect(posts.at(-1)).toMatchObject({ action: 'appel', lotId: 8, proprietaireId: 41, resultat: 'joint' });
    expect(document.querySelector('[data-fenetre-carte] h2')?.textContent).toBe('Écrire au propriétaire ?');
    expect(document.querySelector('[data-fenetre-carte]')?.textContent).toContain('« Suite à appel — échange (propriétaire, date d’entretien) », prérempli pour _TEST Propriétaire B');
    const avant = posts.length;
    await act(async () => { ([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Ouvrir le mail') as HTMLButtonElement).click(); }); await calmer();
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); }); await calmer();
    expect([...container.querySelectorAll('[data-ent-mail="8-8"] [data-redaction]')].map((r) => r.getAttribute('data-a'))).toEqual(['a.jorel+proprio-b@sansvisavis.com']);
    expect(posts.length).toBe(avant);
  });
  it('l’interlocuteur « Locataire » : la version locataire ; « Injoignable » : rien n’est proposé', async () => {
    await monterLigne([{ ...ligne(8, 8, '_TEST CAS 01', [{ ...ech(8, null) }]), proprietaires: proprios, reserve: null }], '8-8');
    await choisir('[data-ent-appel-qui]', 'ligne');
    await choisir('[data-ent-appel-resultat]', 'messagerie');
    await enregistrer();
    expect(posts.at(-1)).toMatchObject({ action: 'appel', locataireId: 8, resultat: 'messagerie' });
    expect(document.querySelector('[data-fenetre-carte]')?.textContent).toContain('« Suite à appel — message laissé », prérempli pour _TEST CAS 01');
    await act(async () => { ([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Plus tard') as HTMLButtonElement).click(); });
    await act(async () => { (container.querySelector('[data-ent-noter-appel="8-8"]') as HTMLButtonElement).click(); }); await calmer();
    await choisir('[data-ent-appel-resultat]', 'injoignable');
    await enregistrer();
    expect(document.querySelector('[data-fenetre-carte]')).toBeNull();
  });
  it('les autres catégories : pas de choix, l’interlocuteur reste celui de la ligne', async () => {
    await monterLigne([{ ...donnees.lignes[0], proprietaires: proprios }], '6-6');
    expect(document.querySelector('[data-ent-appel-qui]')).toBeNull();
    expect(document.querySelector('[data-ent-appel-interlocuteur]')?.textContent).toContain('_TEST CAS 06');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 19h48, point 3) la bibliothèque : ROUGE pour le propriétaire, VERT pour le locataire', () => {
  const proprios = [{ id: 40, nom: '_TEST Propriétaire', emails: ['a.jorel+proprio@sansvisavis.com'] }];
  const couleurs = async (l: unknown, cle: string) => {
    donnees.lignes = [l as never];
    window.history.replaceState(null, '', `/admin/gestion?ecran=entretiens&entretienMail=${cle}`);
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
    await act(async () => { (container.querySelector(`[data-ent-mail="${cle}"] [data-vgp-mail-modele]`) as HTMLElement).click(); }); await calmer();
    return Object.fromEntries([...document.querySelectorAll('[role="option"]')].map((o) => [o.getAttribute('data-option') || 'libre',
      o.classList.contains('destinataire-proprietaire') ? 'rouge' : o.classList.contains('destinataire-locataire') ? 'vert' : 'neutre']));
  };
  const base = (d: string | null, extra: Record<string, unknown> = {}) => ({ ...ligne(8, 8, '_TEST', [{ ...ech(8, d) }]), proprietaires: proprios, ...extra });
  it('« Date à renseigner » : la demande et les « Suite à appel » au propriétaire en rouge ; le message libre neutre', async () => {
    expect(await couleurs(base(null, { reserve: null }), '8-8')).toEqual({ libre: 'neutre', p_demande: 'rouge', p_info_echange: 'rouge', p_info_message: 'rouge' });
  });
  it('« Entretien dépassé », « Alerte », « À venir », « À jour » : les modèles au locataire en vert', async () => {
    expect(await couleurs(base('2026-11-15', { reserve: 'urgence' }), '8-8')).toEqual({ libre: 'neutre', depasse: 'vert', depasse_2: 'vert', depasse_n: 'vert', appel_echange: 'vert', appel_message: 'vert' });
    expect(await couleurs(base('2026-12-20', { reserve: 'rappel' }), '8-8')).toEqual({ libre: 'neutre', rappel: 'vert', relance: 'vert', appel_echange: 'vert', appel_message: 'vert' });
    expect(await couleurs(base('2027-09-01', { reserve: 'rappel' }), '8-8')).toEqual({ libre: 'neutre', rappel: 'vert', relance: 'vert', appel_echange: 'vert', appel_message: 'vert' });
    expect(await couleurs({ ...base('2027-09-01'), echeances: [{ ...ech(8, '2027-09-01'), issueDUneRealisation: true }], reserve: null }, '8-8')).toEqual({ libre: 'neutre', appel_echange: 'vert', appel_message: 'vert' });
  });
  it('un bien vacant : ses modèles au propriétaire en rouge', async () => {
    const vacant = { ...base('2026-11-15', { reserve: 'urgence' }), cle: '8-p40', pour: 'proprietaire', locataire: { locataireId: 40, occupationId: 0, nom: '_TEST Propriétaire', emails: ['a.jorel+proprio@sansvisavis.com'], entree: null, telephones: [] } };
    const c = await couleurs(vacant, '8-p40');
    expect(Object.entries(c).filter(([k]) => k !== 'libre').every(([, v]) => v === 'rouge')).toBe(true);
  });
  it('le sélecteur fermé reprend la couleur du modèle choisi ; la légende « rouge : propriétaire · vert : locataire »', async () => {
    await couleurs(base('2026-11-15', { reserve: 'urgence' }), '8-8');
    await act(async () => { (document.querySelector('[role="option"][data-option="depasse_2"]') as HTMLElement).click(); }); await calmer();
    expect(container.querySelector('[data-ent-mail="8-8"] [data-vgp-mail-modele]')?.classList.contains('destinataire-locataire')).toBe(true);
    expect(container.querySelector('[data-ent-legende-destinataires]')?.textContent).toBe('rouge : propriétaire · vert : locataire');
    expect(readFileSync('app/globals.css', 'utf8')).toContain('.lch--destinataires .lch-liste>.lch-option--actif:not(.destinataire-proprietaire):not(.destinataire-locataire){background:var(--color-svv-field)'); // le message libre reste neutre
    const g = readFileSync('app/globals.css', 'utf8');
    expect(g).toContain('.lch-champ.destinataire-proprietaire{background:var(--color-svv-red-soft)');
    expect(g).toContain('.lch-champ.destinataire-locataire{background:var(--color-svv-green-soft)');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 21h04, point 2) le lien direct ouvre aussi les deux « Suite à appel » au propriétaire, au propriétaire de l’appel', () => {
  const proprios = [{ id: 40, nom: '_TEST Propriétaire A', emails: ['a.jorel+proprio-a@sansvisavis.com'] }, { id: 41, nom: '_TEST Propriétaire B', emails: ['a.jorel+proprio-b@sansvisavis.com'] }];
  it('lienInitial lit p_info_echange / p_info_message et le propriétaire ; un identifiant invalide, ou un modèle locataire, ignore le propriétaire', async () => {
    const { lienInitial } = await import('./Entretiens');
    expect(lienInitial('?entretienMail=8-8&entretienModele=p_info_echange&entretienProprietaire=41')).toEqual({ cle: '8-8', rang: null, modele: 'p_info_echange', proprietaireId: 41 });
    expect(lienInitial('?entretienMail=8-8&entretienModele=p_info_message')).toEqual({ cle: '8-8', rang: null, modele: 'p_info_message' });
    expect(lienInitial('?entretienMail=8-8&entretienModele=p_info_echange&entretienProprietaire=x1')).toEqual({ cle: '8-8', rang: null, modele: 'p_info_echange' });
    expect(lienInitial('?entretienMail=8-8&entretienModele=appel_echange&entretienProprietaire=41')).toEqual({ cle: '8-8', rang: null, modele: 'appel_echange' });
    expect(lienInitial('?entretienMail=8-8&entretienModele=p_inconnu')).toEqual({ cle: '8-8', rang: null });
    const { lienMailEntretienGestion } = await import('./MailEntretien');
    expect(lienMailEntretienGestion('8-8', 'p_info_message', 41)).toBe('/admin/gestion?ecran=entretiens&entretienMail=8-8&entretienModele=p_info_message&entretienProprietaire=41');
    expect(lienMailEntretienGestion('6-6', 'appel_echange', 41)).toBe('/admin/gestion?ecran=entretiens&entretienMail=6-6&entretienModele=appel_echange');
  });
  it('arrivé par le lien (proposition après « Noter un appel » depuis la Location) : la fenêtre s’ouvre sur le modèle, préremplie pour le SEUL propriétaire appelé ; le lien est retiré ; rien ne part', async () => {
    donnees.lignes = [{ ...ligne(8, 8, '_TEST CAS 01', [{ ...ech(8, null) }]), proprietaires: proprios, reserve: null } as never];
    for (const [modele, objet] of [['p_info_echange', 'Suite à notre échange téléphonique — entretien de votre bien — Chaudière — 8 rue _TEST'], ['p_info_message', 'Entretien de votre bien — Chaudière — suite à notre appel, 8 rue _TEST']] as const) {
      window.history.replaceState(null, '', `/admin/gestion?ecran=entretiens&entretienMail=8-8&entretienModele=${modele}&entretienProprietaire=41`);
      await act(async () => { root.render(createElement(EcranEntretiens, { key: modele, api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
      expect([...container.querySelectorAll('[data-ent-mail="8-8"] [data-redaction]')].map((r) => [r.getAttribute('data-a'), r.getAttribute('data-objet')])).toEqual([['a.jorel+proprio-b@sansvisavis.com', objet]]);
      expect(window.location.search).not.toContain('entretienProprietaire');
      expect(window.location.search).not.toContain('entretienModele');
    }
    expect(posts).toEqual([]);
  });
  it('la Location (sans module d’envoi) : « Ouvrir le mail » mène à la Gestion avec le modèle ET le propriétaire de l’appel', () => {
    expect(readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8')).toContain('window.location.assign(lienMailEntretienGestion(l.cle, modele, proprietaire?.id ?? null, config.ecranGestion));');
  });
});

describe('🔴🔴 (Arno, 03/12/2026, 545) le plafond anti-harcèlement, dans la fenêtre d’écriture : averti, JAMAIS bloqué', () => {
  const ouvrir = async () => {
    window.history.replaceState(null, '', '/admin/gestion?ecran=entretiens&entretienMail=6-6&entretienRang=2');
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte } as never })); }); await calmer();
  };
  const envoyes = (jours: string[]) => jours.map((d, i) => ({ le: `${d}T09:00`, a: ['a.jorel+entretien-cas06@sansvisavis.com'], copies: 0, modele: 'relance', lien: null, messageId: 60 + i, filId: 9 }));
  it('6 mails sur 60 jours : « Ce destinataire a déjà reçu 6 mails en 60 jours. » — la fenêtre reste ouverte et utilisable', async () => {
    donnees.plafond = { plafondMails: 6, plafondJours: 60 };
    donnees.lignes[0] = { ...donnees.lignes[0], mails: envoyes(['2026-10-10', '2026-10-25', '2026-11-05', '2026-11-16', '2026-11-20', '2026-11-28']) } as never;
    await ouvrir();
    expect(container.querySelector('[data-avertissement-plafond]')?.textContent).toBe('⚠ Ce destinataire a déjà reçu 6 mails en 60 jours. L’envoi reste possible.');
    expect(container.querySelector('[data-ent-mail="6-6"] [data-redaction]')).not.toBeNull();
  });
  it('sous le plafond (5 mails) : aucun avertissement', async () => {
    donnees.plafond = { plafondMails: 6, plafondJours: 60 };
    donnees.lignes[0] = { ...donnees.lignes[0], mails: envoyes(['2026-10-25', '2026-11-05', '2026-11-16', '2026-11-20', '2026-11-28']) } as never;
    await ouvrir();
    expect(container.querySelector('[data-avertissement-plafond]')).toBeNull();
  });
});
