// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EcranEntretiens } from './Entretiens';
import type { SuiviEntretiensLu } from '../../../../lib/location/suiviEntretien';

/**
 * 🔴🔴 Arno (01/12/2026, 11h34) — « Entretiens », sur le modèle du « 20 % à restituer » : les catégories et leurs compteurs, une ligne par locataire,
 * « adresse e-mail manquante » en rouge, « Facture reçue » (date et facture obligatoires, la nouvelle date montrée), les boutons de la Gestion et de la
 * Location. Vrais composants, route simulée : rien n'est écrit.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ech = (id: number, d: string | null, sorte: 'chaudiere' | 'ramonage' | 'autre' = 'chaudiere', p = 12) => ({ entretienId: id, sorte, nom: sorte === 'autre' ? '_TEST VMC' : null, dateAnniversaire: d, periodiciteMois: p, issueDUneRealisation: false });
const ligne = (lot: number, loc: number, nom: string, echeances: ReturnType<typeof ech>[], emails = [`${nom.toLowerCase()}@exemple.test`], colocataires: string[] = []) => ({
  cle: `${lot}-${loc}`, lotId: lot, lotCle: `W${lot}`, logement: `${lot} rue _TEST, 92300 LEVALLOIS-PERRET`, locataire: { locataireId: loc, occupationId: loc, nom, emails, entree: '2025-09-01' },
  colocataires, echeances, realisations: [] });
let donnees: SuiviEntretiensLu;
let posts: { url: string; corps: unknown }[];
let pastilles: string[]; let pastilleServeur: number; let depasseServeur: number;
let container: HTMLDivElement; let root: Root;
beforeEach(() => {
  donnees = { aujourdhui: '2026-12-01', disponible: true, realisationDisponible: true, lignes: [
    ligne(7, 1, '_TEST Durand', [ech(1, '2026-11-15'), ech(2, '2027-06-01', 'ramonage')]),
    ligne(8, 2, '_TEST Martin', [ech(3, '2026-12-20')], [], ['_TEST Bernard']),
    ligne(8, 3, '_TEST Bernard', [ech(3, '2026-12-20')], ['bernard@exemple.test'], ['_TEST Martin']),
    ligne(9, 4, '_TEST Petit', [ech(4, '2027-09-01', 'autre', 6)]),
    ligne(10, 5, '_TEST Roux', [ech(5, null)]),
  ] };
  posts = []; pastilles = []; pastilleServeur = 0; depasseServeur = 0;
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    if (init?.method === 'POST') { posts.push({ url, corps: typeof init.body === 'string' ? JSON.parse(init.body) : init.body }); return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { realisations: 1, nouvellesDates: [{ libelle: 'Chaudière', date: '2027-11-20' }] } }) } as unknown as Response; }
    if (url.includes('pastilleEntretiens=')) { pastilles.push(url); return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { pastille: pastilleServeur, depasse: depasseServeur } }) } as unknown as Response; }
    if (url.includes('piecesConversation=')) return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: [
      { pieceId: 52, nom: 'attestation _TEST.pdf', typeMime: 'application/pdf', recuLe: '28/11/2026', de: '_TEST Durand', objet: 'Re: entretien', messageId: 9 },
      { pieceId: 51, nom: 'photo chaudière _TEST.jpg', typeMime: 'image/jpeg', recuLe: '25/11/2026', de: 'Gestion', objet: 'Entretien', messageId: 8 }] }) } as unknown as Response;
    if (url.includes('piecesEntretien=')) return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: [{ id: 40, nom: 'facture _TEST.pdf', recuLe: '20/11/2026', objet: 'Re: entretien' }] }) } as unknown as Response;
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: donnees }) } as unknown as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const monter = async () => { await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/location' })); }); await calmer(); };
const bouton = (t: string, dans: ParentNode = document.body) => [...dans.querySelectorAll('button')].find((b) => b.textContent?.trim() === t) as HTMLButtonElement;

describe('🔴 l’écran : les catégories dans l’ordre, leurs compteurs, les teintes du 20 %', () => {
  it('🔴 (13h00) Date à renseigner (en tête), Entretien dépassé (rouge), Alerte (orange), À venir, À jour ; une ligne par locataire (colocation : une chacun)', async () => {
    await monter();
    const cats = [...container.querySelectorAll('[data-ent-categorie]')];
    expect(cats.map((c) => [c.getAttribute('data-ent-categorie'), c.getAttribute('data-ent-nombre'), c.getAttribute('data-vgp-teinte')])).toEqual([
      ['date_a_renseigner', '1', null], ['depasse', '1', 'alerte'], ['alerte', '2', 'urgence'], ['a_venir', '1', 'attente'], ['a_jour', '0', 'faites']]);
    // 🔴🔴 (03/12/2026) le titre et le compteur, puis la LÉGENDE de la bande — seulement si « Afficher la légende » est cochée (départ : Alerte / À faire et
    //    À venir), au format fourchette, bornes exactes du classement (seuil 45 jours)
    expect(cats.map((c) => c.querySelector('summary')?.textContent?.replace(c.querySelector('[data-vgp-fenetre]')?.textContent ?? '', ''))).toEqual(['Date à renseigner 1', 'Entretien dépassé 1', 'Alerte / À faire 2', 'À venir 1', 'À jour 0']);
    expect(cats.map((c) => c.querySelector('[data-vgp-fenetre]')?.textContent)).toEqual([undefined, undefined,
      'Aujourd’hui ≤ Date anniversaire ≤ 45 jours', '46 jours ≤ Date anniversaire ≤ prochaine date anniversaire', undefined]);
    expect(cats[1].querySelector('[data-vgp-compteur]')?.className).toBe('vgp-pastille'); // rouge, comme l'urgence du 20 %
    expect([...cats[2].querySelectorAll('[data-ent-ligne]')].map((l) => l.getAttribute('data-ent-ligne'))).toEqual(['8-3', '8-2']); // même date, même bien : par nom
    expect(cats[2].querySelector('[data-ent-ligne="8-2"] [data-ent-locataire]')?.textContent).toBe('_TEST Martin · colocation avec _TEST Bernard');
  });
  it('la ligne : chaque entretien et son échéance ; « adresse e-mail manquante » en rouge ; le détail (bloc gris) avec la périodicité', async () => {
    await monter();
    const l = container.querySelector('[data-ent-ligne="7-1"]') as HTMLElement;
    expect(l.querySelector('[data-ent-echeances]')?.textContent).toBe('Chaudière dépassée depuis le 15/11/2026 (16 jours) · Ramonage avant le 01/06/2027 — dans 182 jours');
    expect(container.querySelector('[data-ent-ligne="8-2"] [data-ent-sans-email]')?.textContent).toBe('adresse e-mail manquante');
    expect(container.querySelector('[data-ent-ligne="8-3"] [data-ent-sans-email]')).toBeNull();
    await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); });
    expect(l.querySelector('[data-ent-detail]')?.textContent).toContain('date anniversaire le 15/11/2026 · périodicité 12 mois (1 an)');
    // 🔴 (14h59, point 7) « Entretiens réalisés » : son résumé d'office, son contenu à la demande
    expect(l.querySelector('[data-ent-bloc-resume="realises"]')?.textContent).toBe('Aucun justificatif reçu pour ce bien');
    await act(async () => { (l.querySelector('[data-ent-bloc="realises"]') as HTMLButtonElement).click(); });
    expect(l.querySelector('[data-ent-realisations-vide]')?.textContent).toBe('Aucun justificatif reçu pour ce bien.');
  });
});

describe('🔴 « Facture reçue »', () => {
  it('les entretiens en alerte ou dépassés cochés d’avance ; date et facture obligatoires ; la nouvelle date montrée ; envoyé, la page se relit', async () => {
    await monter();
    await act(async () => { (container.querySelector('[data-ent-facture="7-1"]') as HTMLButtonElement).click(); });
    await calmer();
    const f = document.querySelector('[data-ent-fenetre-facture]') as HTMLElement;
    expect([...f.querySelectorAll<HTMLInputElement>('[data-ent-choix]')].map((c) => [c.getAttribute('data-ent-choix'), c.checked])).toEqual([['1', true], ['2', false]]);
    await act(async () => { bouton('Enregistrer').click(); });
    expect(f.querySelector('[data-ent-refus]')?.textContent).toBe('La date de réalisation est obligatoire.');
    const date = f.querySelector('[data-ent-date-realisation]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(date, '2026-11-20'); date.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(f.querySelector('[data-ent-nouvelle-date]')?.textContent).toBe('Nouvelle date anniversaire : Chaudière le 20/11/2027');
    await act(async () => { bouton('Enregistrer').click(); });
    expect(f.querySelector('[data-ent-refus]')?.textContent).toBe('Le justificatif est obligatoire : choisissez une pièce jointe d’un mail ou téléversez le fichier.');
    expect(posts).toEqual([]);
    await act(async () => { (f.querySelector('[data-ent-piece="40"]') as HTMLInputElement).click(); });
    await act(async () => { bouton('Enregistrer').click(); });
    await calmer();
    expect(posts).toEqual([{ url: '/api/admin/location/entretiens', corps: { action: 'facture-recue', cleIdempotence: expect.stringMatching(/^entretiens-facture-recue-/), lotId: 7, locataireId: 1, drive: true, dateRealisation: '2026-11-20', entretienIds: [1], pieceId: 40, ligne: '7-1', prevenir: {} } }]); // 🔴 (01/12/2026) + le Drive du bail ; 🔴 (20h23) la ligne, et aucun mail à prévenir (rien de coché)
    expect(document.querySelector('[data-ent-fenetre-facture]')).toBeNull();
    expect(container.querySelector('[data-ent-message]')?.textContent).toBe('✓ Justificatif enregistré — Chaudière : prochaine date anniversaire le 20/11/2027');
  });
  it('sans les migrations 526-527 : la mention, et « Facture reçue » inactif', async () => {
    donnees = { ...donnees, realisationDisponible: false };
    await monter();
    expect(container.querySelector('[data-ent-sans-527]')).not.toBeNull();
    expect((container.querySelector('[data-ent-facture="7-1"]') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('🔴 les boutons : Gestion (colonne de gauche, sous « 20 % à restituer » et avant « Syndics ») et Location (ligne de titre, après « 20 % »)', () => {
  it('l’ordre de la colonne de gauche de la Gestion ; rien d’autre ne bouge', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/gestion/PleinEcranBoite.tsx', 'utf8');
    const i20 = src.indexOf('data-raccourci="vingt-pourcent"'); const iEnt = src.indexOf('data-raccourci="entretiens"'); const iSyn = src.indexOf('<span className="cm-texte">Syndics</span>');
    expect(i20).toBeGreaterThan(0);
    expect(iEnt).toBeGreaterThan(i20);
    expect(iSyn).toBeGreaterThan(iEnt);
    expect(src).toContain('title={INFOBULLE_ENTRETIENS}');
    expect(src).toContain('data-pastille-entretiens={entretiensPastille}');
  });
  it('la Location : « Entretiens » juste après « 20 % à restituer » sur la ligne de titre', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/location/page.tsx', 'utf8');
    expect(src).toContain('<BoutonVingtPourcent seulementActif /><BoutonEntretiens seulementActif />'); // 🔴 (05/12/2026) seulement les suivis actifs
  });
  it('les lectures par la route de la tuile (Gestion : la sienne, jamais celle de la Location) ; l’écriture par la Location', () => {
    const g = readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8');
    expect(g).toContain('useBoutonEntretiens(API_PREAVIS_GESTION)');
    expect(g).toContain('<EcranEntretiens api={API_PREAVIS_GESTION}');
    expect(readFileSync('app/(admin)/api/admin/gestion/preavis/route.ts', 'utf8')).toContain("p.get('suiviEntretiens') !== null");
  });
});

describe('🔴🔴 lot E2 — la boîte mail annexe de chaque ligne (la règle du 20 %)', () => {
  const deplier = async (cle: string) => {
    const l = container.querySelector(`[data-ent-ligne="${cle}"]`) as HTMLElement;
    await act(async () => { (l.querySelector('[aria-controls]') as HTMLElement ?? l.querySelector('button')!).click(); }); await calmer();
    return container.querySelector(`[data-ent-ligne="${cle}"]`) as HTMLElement;
  };
  it('la Location n’écrit pas : « Envoyer un mail » mène à la ligne sur l’écran Gestion › Entretiens, module déplié', async () => {
    await monter();
    const l = await deplier('7-1');
    const a = l.querySelector('a[data-ent-envoyer-mail="7-1"]') as HTMLAnchorElement;
    expect(a.getAttribute('href')).toBe('/admin/gestion?ecran=entretiens&entretienMail=7-1');
  });
  it('la Gestion sans droit d’envoi : le bouton inactif dit pourquoi', async () => {
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: null })); }); await calmer();
    const l = await deplier('7-1');
    const b = l.querySelector('button[data-ent-envoyer-mail="7-1"]') as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.title).toContain('Envoi de mails non autorisé pour votre compte');
  });
  it('les échanges de la ligne : « N mails échangés », l’enveloppe rouge des non lus (comme le 20 %)', async () => {
    donnees.lignes[0] = { ...donnees.lignes[0], mails: [{ le: '2026-11-20T09:30', a: ['_test durand@exemple.test'], copies: 0, modele: 'relance', lien: null, messageId: 50, filId: 9 }],
      echanges: { fils: [9], nombre: 3, dernierLe: '2026-11-25T10:00', nonLus: 1 } };
    await monter();
    const l = container.querySelector('[data-ent-ligne="7-1"]') as HTMLElement;
    expect(l.querySelector('[data-vgp-mails-echanges]')?.getAttribute('data-vgp-mails-echanges')).toBe('3');
    expect(l.querySelector('[data-vgp-non-lus]')?.getAttribute('data-vgp-non-lus')).toBe('1');
  });
  it('« Pièce jointe reçue — facture ? » ouvre « Facture reçue » avec cette pièce choisie', async () => {
    donnees.lignes[0] = { ...donnees.lignes[0], echanges: { fils: [9], nombre: 2, dernierLe: null },
      piecesRecues: [{ pieceId: 77, nom: 'facture chaudière _TEST.pdf', filId: 9, messageId: 51, recuLe: '28/11/2026' }] };
    await monter();
    const r = container.querySelector('[data-ent-pj-recue="77"]') as HTMLButtonElement;
    expect(r.textContent).toBe('Pièce jointe reçue — justificatif ?');
    await act(async () => { r.click(); }); await calmer();
    const f = document.querySelector('[data-ent-fenetre-facture]') as HTMLElement;
    const p = f.querySelector('[data-ent-piece="77"]') as HTMLInputElement;
    expect(p.checked).toBe(true); // la pièce de la conversation, proposée en tête et choisie d'office
    expect(f.querySelector('[data-ent-piece="40"]')).not.toBeNull(); // les pièces des mails du bien restent proposées
  });
  it('aucune pièce reçue : pas de repère', async () => {
    await monter();
    expect(container.querySelector('[data-ent-pj-recue]')).toBeNull();
  });
});

describe('🔴🔴 Arno (01/12/2026, 13h00) — « Date à renseigner » en tête, pastille rouge, cumulée dans le bouton « Entretiens »', () => {
  it('« Date à renseigner » : pastille ROUGE (le style de « Alerte ») dès 1 locataire ; la teinte et la bordure du bloc ne changent pas', async () => {
    await monter();
    const c = container.querySelector('[data-ent-categorie="date_a_renseigner"]') as HTMLElement;
    expect(c.querySelector('[data-vgp-compteur]')?.className).toBe(container.querySelector('[data-ent-categorie="alerte"] [data-vgp-compteur]')?.className);
    expect(c.querySelector('[data-vgp-compteur]')?.className).toBe('vgp-pastille');
    expect(c.getAttribute('data-vgp-teinte')).toBeNull();
    expect(c.className).not.toContain('vgp-cat--a-faire');
  });
  it('à 0 : l’affichage neutre d’avant', async () => {
    donnees = { ...donnees, lignes: donnees.lignes.filter((l) => l.echeances.every((e) => e.dateAnniversaire !== null)) };
    await monter();
    const c = container.querySelector('[data-ent-categorie="date_a_renseigner"]') as HTMLElement;
    expect(c.getAttribute('data-ent-nombre')).toBe('0');
    expect(c.querySelector('[data-vgp-compteur]')?.className).toBe('loc-pastille');
  });
  it('le bouton « Entretiens » (Location) : la pastille CALCULÉE PAR LE SERVEUR, lue par sa route ; masquée à 0', async () => {
    const { BoutonEntretiens } = await import('./Entretiens');
    pastilleServeur = 4;
    await act(async () => { root.render(createElement(BoutonEntretiens)); }); await calmer();
    expect(pastilles).toEqual(['/api/admin/location?pastilleEntretiens=1']);
    expect(container.querySelector('[data-pastille-entretiens]')?.textContent).toBe('4');
    expect(container.querySelector('[data-bouton-entretiens]')?.getAttribute('aria-label')).toBe('Entretiens — 4 locataires : date à renseigner, entretien dépassé ou en « Alerte / À faire »');
    act(() => { root.unmount(); }); root = createRoot(container);
    pastilleServeur = 0;
    await act(async () => { root.render(createElement(BoutonEntretiens)); }); await calmer();
    expect(container.querySelector('[data-pastille-entretiens]')).toBeNull();
  });
  it('la même valeur sur la Gestion et la Location : les deux routes rendent le MÊME calcul serveur (`pastilleEntretiens`)', () => {
    const g = readFileSync('app/(admin)/api/admin/gestion/preavis/route.ts', 'utf8');
    const l = readFileSync('app/(admin)/api/admin/location/route.ts', 'utf8');
    expect(g).toContain("if (p.get('pastilleEntretiens') !== null) return Response.json({ etat: 'ok', data: await pastilleEntretiens() }");
    expect(l).toContain("if (p('pastilleEntretiens') !== null) return Response.json({ etat: 'ok', data: await pastilleEntretiens() }");
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8')).toContain('useBoutonEntretiens(API_PREAVIS_GESTION)');
  });
});

describe('🔴 (Arno, 01/12/2026, 14h59, remplace ce3bade9) les cinq catégories REPLIÉES à l’ouverture', () => {
  it('à l’ouverture : les cinq repliées (Location et Gestion) ; pastilles et compteurs inchangés', async () => {
    for (const api of ['/api/admin/location', '/api/admin/gestion/preavis']) {
      await act(async () => { root.render(createElement(EcranEntretiens, { api, key: api })); }); await calmer();
      const etat = [...container.querySelectorAll('[data-ent-categorie]')].map((c) => [c.getAttribute('data-ent-categorie'), (c.querySelector('details') ?? c as HTMLDetailsElement).open ?? c.hasAttribute('open')]);
      expect(etat).toEqual([['date_a_renseigner', false], ['depasse', false], ['alerte', false], ['a_venir', false], ['a_jour', false]]);
      expect([...container.querySelectorAll('[data-ent-categorie]')].map((c) => c.getAttribute('data-ent-nombre'))).toEqual(['1', '1', '2', '1', '0']);
    }
  });
  it('exception : ouvert par le lien d’une alerte, la catégorie et la ligne visées sont dépliées (les autres restent repliées)', async () => {
    window.history.replaceState(null, '', '/admin/gestion?ecran=entretiens&entretienMail=7-1&entretienRang=1');
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis' })); }); await calmer();
    const ouvert = (k: string) => ((container.querySelector(`[data-ent-categorie="${k}"] details`) ?? container.querySelector(`[data-ent-categorie="${k}"]`)) as HTMLDetailsElement).open;
    expect(ouvert('depasse')).toBe(true);
    expect(['date_a_renseigner', 'alerte', 'a_venir', 'a_jour'].map(ouvert)).toEqual([false, false, false, false]);
    expect(container.querySelector('[data-ent-ligne="7-1"] [data-ent-detail]')).not.toBeNull();
    window.history.replaceState(null, '', '/');
  });
});

describe('🔴 (Arno, 01/12/2026, 14h59, point 1) l’écran « Entretiens » de la Gestion SANS l’en-tête de la Gestion, comme « 20 % à restituer »', () => {
  it('le même retrait que le 20 % (affichage seulement) ; « ← Retour à la Gestion » reste ; les autres écrans gardent l’en-tête', () => {
    const g = readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8');
    expect(g).toContain("const sansBlocVingt = ecran === 'vingt_pourcent' || ecran === 'entretiens' || ecran === 'assurance_locataire' || ecran === 'assurance_pno' || ecran === 'taxe_fonciere';");
    expect(g).toContain("{(sansBlocCopro || sansBlocVingt || sansBlocSyndics) && <style>{'.gst-page > .svv-page-head{display:none}'}</style>}");
    expect(g).toContain('data-retour-gestion>← Retour à la Gestion</button>');
  });
  it('le bandeau « migrations 526 et 527 » ne s’affiche QUE si la base ne les a pas (et disparaît dès qu’elles sont là)', async () => {
    await monter();
    expect(container.querySelector('[data-ent-sans-527]')).toBeNull();
  });
});

describe('🔴 (Arno, 01/12/2026, 14h59, point 8) « Facture reçue » devient « Justificatif reçu » dans l’interface ; les données et les mails aux locataires ne changent pas', () => {
  it('le bouton, la fenêtre, le repère, l’historique ; plus aucun « Facture reçue » affiché', async () => {
    await monter();
    expect(container.querySelector('[data-ent-facture="7-1"]')?.textContent).toBe('Justificatif reçu');
    expect(container.textContent).not.toContain('Facture reçue');
    await act(async () => { (container.querySelector('[data-ent-facture="7-1"]') as HTMLButtonElement).click(); }); await calmer();
    expect(document.querySelector('[data-ent-fenetre-facture]')?.closest('[role="dialog"]')?.textContent ?? document.body.textContent).toContain('Justificatif reçu');
    expect(document.body.textContent).toContain('Justificatif (facture ou attestation) *');
    const src = readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8');
    expect(src).not.toMatch(/>Facture reçue<|titre="Facture reçue"|Pièce jointe reçue — facture/);
    expect(src).toContain("action: 'facture-recue'"); // la donnée et la route ne changent pas
    // les trois textes de mails aux locataires gardent « facture ou attestation »
    const m = readFileSync('app/lib/location/mailEntretien.ts', 'utf8');
    expect((m.match(/facture ou (l’)?attestation/g) ?? []).length).toBeGreaterThanOrEqual(5);
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 14h59, points 6 et 7) la ligne dépliée : coordonnées « comme dans le 20 % », puis la rangée des trois blocs', () => {
  const contacts = { locataires: [{ nom: '_TEST Durand', email: 'durand@exemple.test', emails: ['durand@exemple.test'], telephone: { affiche: '06 12 34 56 78', lien: 'tel:0612345678' },
    telephones: [{ affiche: '06 12 34 56 78', lien: 'tel:0612345678' }] }], proprietaires: [{ nom: '_TEST Propriétaire', email: 'proprio@exemple.test', emails: ['proprio@exemple.test'], telephone: null, telephones: [] }] };
  const deplier = async (cle: string) => {
    const l = container.querySelector(`[data-ent-ligne="${cle}"]`) as HTMLElement;
    await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); }); await calmer();
    return l;
  };
  it('point 6 : les colonnes LOCATAIRE / PROPRIÉTAIRE du 20 % (le même composant) ; « Envoyer un mail » sur leur ligne, comme le 20 % ; le bloc gris au-dessus', async () => {
    donnees.lignes[0] = { ...donnees.lignes[0], contacts } as never;
    await monter();
    const l = await deplier('7-1');
    expect(l.querySelector('[data-vgp-coordonnees="locataires"]')?.textContent).toBe('Locataire_TEST Durand06 12 34 56 78durand@exemple.test');
    expect(l.querySelector('[data-vgp-coordonnees="proprietaires"]')?.textContent).toBe('Propriétaire_TEST Propriétaireproprio@exemple.test');
    expect(l.querySelector('.vgp-coords-ligne [data-ent-envoyer-mail="7-1"]')).not.toBeNull();
    const ordre = [...l.querySelectorAll('[data-ent-detail], .vgp-coords-ligne, [data-ent-blocs]')].map((x) => x.hasAttribute('data-ent-detail') ? 'gris' : x.hasAttribute('data-ent-blocs') ? 'blocs' : 'coords');
    expect(ordre).toEqual(['gris', 'coords', 'blocs']);
    expect(readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8')).toContain("import { Coordonnees } from './VingtPourcent';");
  });
  it('point 7 : trois blocs, titre + compteur puis résumé ; « Échanges » REPLIÉ sans mail, les autres repliés', async () => {
    await monter();
    const l = await deplier('7-1');
    expect([...l.querySelectorAll('[data-ent-bloc]')].map((b) => [b.getAttribute('data-ent-bloc'), b.getAttribute('data-ent-bloc-ouvert')])).toEqual([['echanges', '0'], ['relances', '0'], ['realises', '0']]);
    expect(l.querySelector('[data-ent-bloc="echanges"]')?.textContent).toBe('▸Échanges (0)Aucun échange pour l’instant');
    expect(l.querySelector('[data-ent-bloc-contenu]')).toBeNull();
  });
  it('point 7 : « Échanges » DÉPLIÉ d’office s’il y a au moins un mail ; l’enveloppe rouge reste ; chaque bloc se replie et se déplie à la demande', async () => {
    donnees.lignes[0] = { ...donnees.lignes[0], mails: [{ le: '2026-11-20T09:30', a: ['x@exemple.test'], copies: 0, modele: 'relance', lien: null, messageId: 50, filId: 9 }],
      echanges: { fils: [9], nombre: 2, dernierLe: '2026-11-28T18:02', nonLus: 1 } } as never;
    await monter();
    const l = await deplier('7-1');
    const e = l.querySelector('[data-ent-bloc="echanges"]') as HTMLButtonElement;
    expect(e.getAttribute('data-ent-bloc-ouvert')).toBe('1');
    expect(l.querySelector('[data-ent-bloc-resume="echanges"]')?.textContent).toBe('Dernier mail échangé le 28/11/2026');
    expect(e.textContent).toContain('Échanges (2)');   // 🔴 (04/12/2026) le nombre reste dans le titre du bloc
    expect(e.querySelector('[data-vgp-non-lus]')?.getAttribute('data-vgp-non-lus')).toBe('1');
    expect(l.querySelector('[data-ent-bloc-contenu="echanges"]')).not.toBeNull();
    await act(async () => { e.click(); });
    expect(l.querySelector('[data-ent-bloc-contenu="echanges"]')).toBeNull();
    await act(async () => { (l.querySelector('[data-ent-bloc="relances"]') as HTMLButtonElement).click(); });
    expect(l.querySelector('[data-ent-bloc-contenu="relances"]')).not.toBeNull();
  });
  it('point 7 : trois colonnes de même largeur, l’une sous l’autre à 390 px', () => {
    const src = readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8');
    expect(src).toContain('.ent .ent-blocs-rangee{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}');
    expect(src).toContain('@media (max-width:600px){.ent .ent-blocs-rangee{grid-template-columns:minmax(0,1fr)}');
  });
  it('🔴🔴 (Arno, 03/12/2026, remplace le point 2 du 01/12) mail REPLIÉ : aucune miniature, aucun bloc de pièces — seul le trombone de la ligne les signale', () => {
    const e = readFileSync('app/(admin)/admin/(protected)/location/EchangesVingt.tsx', 'utf8');
    expect(e).not.toContain('miniaturesRepliees');
    expect(e).not.toContain('<PiecesJointes');
    expect(e).not.toContain('data-vgp-echange-pieces');
    expect(readFileSync('app/(admin)/admin/(protected)/location/MailEntretien.tsx', 'utf8')).not.toContain('miniaturesRepliees');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, option 1) le Drive du bail : « Drive » sur la ligne, dépôt proposé par « Justificatif reçu »', () => {
  it('un seul entretien : « Drive » demande au serveur le dossier de l’entretien et l’ouvre dans un nouvel onglet', async () => {
    const onglet = { location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(onglet as never);
    await monter();
    const prec = global.fetch;
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => (init?.method === 'POST'
      ? { ok: true, status: 200, json: async () => { posts.push({ url: String(u), corps: JSON.parse(String(init.body)) }); return { etat: 'ok', data: { lien: 'https://drive.google.com/drive/folders/X', chemin: '6 Entretien › _TEST VMC › 2026', crees: ['2026'] } }; } }
      : (prec as typeof fetch)(u, init)) as Promise<Response>) as unknown as typeof fetch;
    await act(async () => { (container.querySelector('[data-ent-drive="9-4"]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts.at(-1)?.corps).toEqual({ action: 'dossier-drive', lotId: 9, locataireId: 4, entretienId: 4 });
    expect(onglet.location.href).toBe('https://drive.google.com/drive/folders/X');
    expect(container.querySelector('[data-ent-message]')?.textContent).toBe('Drive du bail — 6 Entretien › _TEST VMC › 2026 (créé : 2026)');
  });
  it('plusieurs entretiens : on choisit lequel', async () => {
    await monter();
    await act(async () => { (container.querySelector('[data-ent-drive="7-1"]') as HTMLButtonElement).click(); }); await calmer();
    expect([...document.querySelectorAll('button')].map((b) => b.textContent)).toEqual(expect.arrayContaining(['Chaudière', 'Ramonage', 'Annuler']));
  });
  it('« Justificatif reçu » : la case « Déposer aussi … dans le Drive du bail » cochée d’office, le chemin dit ; envoyée avec le locataire', async () => {
    await monter();
    await act(async () => { (container.querySelector('[data-ent-facture="7-1"]') as HTMLButtonElement).click(); }); await calmer();
    const c = document.querySelector('[data-ent-drive-coche]') as HTMLInputElement;
    expect(c.checked).toBe(true);
    expect(document.querySelector('[data-ent-depot-drive]')?.textContent).toMatch(/Déposer aussi le justificatif dans le Drive du bail : 6 Entretien › Chaudière › \d{4}/);
    expect(readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8')).toContain("body: corpsDe(cfg, { action: 'facture-recue', cleIdempotence: cle, lotId: l.lotId, locataireId: l.locataire.locataireId, drive, dateRealisation: date, entretienIds: ids, pieceId, ligne: l.cle, prevenir,");
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 16h59, point 1) le bloc gris : seule la date d’entrée (ou de sortie du dernier locataire), sans doublon', () => {
  const bloc = (cle: string) => container.querySelector(`[data-ent-ligne="${cle}"] [data-ent-detail]`) as HTMLElement;
  const deplier = async (cle: string) => { await act(async () => { (container.querySelector(`[data-ent-ligne="${cle}"] [data-vgp-deplier]`) as HTMLButtonElement).click(); }); };
  it('loué : « Date d’entrée du locataire dans le bien », la date seule dessous ; ni nom ni e-mail répétés ; la partie Entretien inchangée', async () => {
    await monter(); await deplier('7-1');
    const d = bloc('7-1').querySelector('[data-ent-date-occupation="entree"]') as HTMLElement;
    expect(d.querySelector('dt')?.textContent).toBe('— Date d’entrée du locataire dans le bien');
    expect(d.querySelector('dd')?.textContent).toBe('01/09/2025');
    expect(bloc('7-1').textContent).not.toContain('_TEST Durand');
    expect(bloc('7-1').textContent).not.toContain('@exemple.test');
    expect(bloc('7-1').textContent).toContain('date anniversaire le 15/11/2026 · périodicité 12 mois (1 an)');
  });
  it('vacant : « Date de sortie du dernier locataire » et la date ; sans date : « Bien vacant »', async () => {
    const proprio = (cle: string, sortie: string | null) => ({ ...ligne(11, 40, '_TEST Proprio', [ech(9, '2026-11-20')]), cle, pour: 'proprietaire' as const, derniereSortie: sortie });
    donnees.lignes.push(proprio('11-p40', '2026-11-15') as never, { ...proprio('12-p41', null), lotId: 12 } as never);
    await monter(); await deplier('11-p40'); await deplier('12-p41');
    const s = bloc('11-p40').querySelector('[data-ent-date-occupation="sortie"]') as HTMLElement;
    expect([s.querySelector('dt')?.textContent, s.querySelector('dd')?.textContent]).toEqual(['— Date de sortie du dernier locataire', '15/11/2026']);
    expect(bloc('12-p41').querySelector('[data-ent-date-occupation="vacant"]')?.textContent).toBe('— Bien vacant'); // 🔴 (18h04) « — Bien vacant »
    expect(bloc('11-p40').textContent).not.toContain('_TEST Proprio');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 16h59, point 3) le champ de recherche vidé : tout se replie', () => {
  const saisir = async (v: string) => {
    const i = container.querySelector('[data-ent-recherche]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await calmer();
  };
  const ouvertes = () => [...container.querySelectorAll('[data-ent-categorie] details')].filter((d) => (d as HTMLDetailsElement).open).map((d) => d.closest('[data-ent-categorie]')!.getAttribute('data-ent-categorie'));
  const toggle = async () => { await act(async () => { for (const d of container.querySelectorAll('[data-ent-categorie] details')) d.dispatchEvent(new Event('toggle')); }); };
  it('pendant la saisie : les catégories trouvées ouvertes (inchangé) ; effacé caractère par caractère : les cinq repliées, et la ligne dépliée pendant la recherche', async () => {
    await monter();
    expect(ouvertes()).toEqual([]);
    await saisir('_TEST');
    await toggle(); // le navigateur annonce l'ouverture des catégories par la recherche (c'est ce qui les gardait ouvertes)
    expect(ouvertes()).toEqual(['date_a_renseigner', 'depasse', 'alerte', 'a_venir']);
    await act(async () => { (container.querySelector('[data-ent-ligne="7-1"] [data-vgp-deplier]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-ent-ligne="7-1"]')?.getAttribute('data-vgp-ouvert')).toBe('1');
    for (const v of ['_TES', '_T', '_', '']) await saisir(v);
    await toggle();
    expect(ouvertes()).toEqual([]);
    expect(container.querySelector('[data-ent-ligne="7-1"]')?.getAttribute('data-vgp-ouvert')).toBe('0');
  });
  it('le bouton × aussi ; une ligne dépliée AVANT la recherche reste dépliée', async () => {
    await monter();
    await act(async () => { const d = container.querySelector('[data-ent-categorie="alerte"] details') as HTMLDetailsElement; d.open = true; d.dispatchEvent(new Event('toggle')); });
    await act(async () => { (container.querySelector('[data-ent-ligne="8-2"] [data-vgp-deplier]') as HTMLButtonElement).click(); });
    await saisir('Martin'); await toggle();
    await act(async () => { (container.querySelector('[aria-label="Effacer la recherche"]') as HTMLButtonElement).click(); }); await calmer(); await toggle();
    expect(ouvertes()).toEqual([]);
    expect(container.querySelector('[data-ent-ligne="8-2"]')?.getAttribute('data-vgp-ouvert')).toBe('1');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 16h59, point 4) « Propriétaire à renseigner » à l’écran', () => {
  it('en rouge, avec « Fiche du bien » ; ni « Envoyer un mail », ni « Noter un appel », ni Drive, ni fenêtre d’écriture ; comptée', async () => {
    donnees.lignes.push({ ...ligne(16, 0, 'Propriétaire à renseigner', [ech(16, '2026-11-20')], []), cle: '16-p0', pour: 'proprietaire', sansDestinataire: true, derniereSortie: '2026-11-15' } as never);
    await act(async () => { root.render(createElement(EcranEntretiens, { api: '/api/admin/gestion/preavis', mail: { contexte: { schemaPret: true, peutEnvoyer: true, jetonPresent: true, signature: 'S', signatureHtml: null, nomExpediteur: 'G', adresseGestion: 'gestion@criterimmo.fr', delaiAnnulationS: 10 } } as never })); });
    await calmer();
    const l = container.querySelector('[data-ent-ligne="16-p0"]') as HTMLElement;
    expect(l.querySelector('[data-ent-locataire]')?.textContent).toBe('Bien vacant — Propriétaire à renseigner');
    expect(l.querySelector('[data-ent-proprietaire-a-renseigner]')?.className).toBe('ent-a-renseigner');
    expect(l.querySelector('[data-ent-fiche="16"]')?.textContent).toBe('Fiche du bien');
    expect(l.querySelector('[data-ent-sans-email]')).toBeNull();
    expect(l.querySelector('[data-ent-noter-appel]')).toBeNull();
    expect(l.querySelector('[data-ent-drive]')).toBeNull();
    await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); });
    expect([...l.querySelectorAll('button')].map((b) => b.textContent?.trim())).not.toContain('Envoyer un mail');
    expect(l.querySelector('[data-redaction]')).toBeNull();
    expect(l.querySelector('[data-ent-date-occupation="sortie"] dd')?.textContent).toBe('15/11/2026');
    expect(container.querySelector('[data-ent-categorie="depasse"]')?.getAttribute('data-ent-nombre')).toBe('2');
    expect(posts).toEqual([]);
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 18h04, remplace 17h29) « Envoyer un mail » : le vrai rouge, texte blanc — le style PARTAGÉ des boutons principaux', () => {
  it('Location (lien vers la Gestion) : la classe partagée ; le comportement ne change pas', async () => {
    await monter();
    await act(async () => { (container.querySelector('[data-ent-ligne="7-1"] [data-vgp-deplier]') as HTMLButtonElement).click(); });
    const b = container.querySelector('[data-ent-envoyer-mail="7-1"]') as HTMLAnchorElement;
    expect(b.className).toBe('svv-btn svv-btn-primary gst-btn vgp-envoyer-mail');
    // la même classe que « Enregistrer les modifications » et « Relever maintenant »
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8')).toContain('<button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={releveEnCours}');
    expect(readFileSync('app/globals.css', 'utf8')).toContain('.svv-btn-primary{background:var(--color-svv-red);color:#fff;');
    expect(b.getAttribute('href')).toBe('/admin/gestion?ecran=entretiens&entretienMail=7-1');
  });
  it('la règle : une seule, dans globals.css, jetons du thème (clair et sombre), aucune copie dans les écrans', () => {
    const g = readFileSync('app/globals.css', 'utf8');
    expect(g.match(/\.trame-alerte\{|\.trame-alerte:hover\{/g)).toHaveLength(1);
    // 🔴 (18h04) la trame rouge clair reste celle de « 20 % à restituer » et « Entretiens » en alerte ; « Envoyer un mail » ne la porte plus
    expect(readFileSync('app/(admin)/admin/(protected)/location/MailEntretien.tsx', 'utf8')).not.toContain('trame-alerte');
    for (const f of ['location/MailEntretien.tsx', 'location/Entretiens.tsx', 'location/BoutonVingtPourcent.tsx', 'gestion/ColonneMode.tsx', 'gestion/PleinEcranBoite.tsx'])
      expect(readFileSync(`app/(admin)/admin/(protected)/${f}`, 'utf8'), f).not.toMatch(/trame-alerte[^'"` ]*\{/);
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 17h29, point 3) le bouton « Entretiens » : la trame rouge dès un « Entretien dépassé »', () => {
  const rendreBouton = async (pastille: number, depasse: number) => {
    const { BoutonEntretiens } = await import('./Entretiens');
    act(() => { root.unmount(); }); root = createRoot(container);
    pastilleServeur = pastille; depasseServeur = depasse;
    await act(async () => { root.render(createElement(BoutonEntretiens)); }); await calmer();
    return container.querySelector('[data-bouton-entretiens]') as HTMLElement;
  };
  it('au moins un dépassé : la classe partagée de « 20 % à restituer » en alerte ; la pastille inchangée', async () => {
    const b = await rendreBouton(5, 2);
    expect(b.className).toBe('svv-btn svv-btn-outline gst-btn bvp trame-alerte');
    expect(b.querySelector('[data-pastille-entretiens]')?.textContent).toBe('5');
  });
  it('aucun dépassé (même avec des alertes) : l’aspect normal', async () => {
    const b = await rendreBouton(3, 0);
    expect(b.className).toBe('svv-btn svv-btn-outline gst-btn bvp');
    expect(b.querySelector('[data-pastille-entretiens]')?.textContent).toBe('3');
  });
  it('la colonne de gauche de la Gestion (et la vue boîte mail en pleine page) : la même règle, la même classe, le même calcul serveur', () => {
    const c = readFileSync('app/(admin)/admin/(protected)/gestion/PleinEcranBoite.tsx', 'utf8');
    // 🔴 (02/12/2026, 01h16) + la mise en évidence quand son écran est ouvert à droite de la colonne de la boîte
    expect(c).toContain("className={`cm-entree${entretiensAlerte && !moduleInactif('entretiens') ? ' trame-alerte' : ''}${actifR('entretiens')}`} aria-current={courantR('entretiens')} data-raccourci=\"entretiens\"");
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/GestionVue.tsx', 'utf8')).toContain('const { pastille: pastilleEntretiens, alerte: alerteEntretiens } = useBoutonEntretiens(API_PREAVIS_GESTION);');
    const r = readFileSync('app/lib/location/suiviEntretienRepo.ts', 'utf8');
    expect(r).toContain('pastille, depasse: compteurs.depasse, categories, plafond: { plafondMails: rg.plafondMails, plafondJours: rg.plafondJours } };'); // 🔴 (03/12/2026) la pastille : les catégories cochées « Compter dans la pastille »
    expect(r).toContain('return { pastille: lu.pastille ?? 0, depasse: lu.depasse ?? 0 };');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 17h29, point 4) la date anniversaire manquante, saisie sur la ligne', () => {
  const saisirDate = async (i: HTMLInputElement, v: string) => {
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  it('le champ date, la périodicité (12 par défaut), « Valider » ; la fenêtre : récapitulatif, deux blocs numérotés, « Confirmer » inactif tant que la case n’est pas cochée', async () => {
    await monter();
    const l = container.querySelector('[data-ent-ligne="10-5"]') as HTMLElement;
    await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); });
    const s = l.querySelector('[data-ent-saisie-date="10-5-5"]') as HTMLElement;
    expect(s.closest('.ent-sans-date')).not.toBeNull();
    // 🔴 (19h09) par défaut, les deux cases : ici, la date anniversaire seule (« Date du dernier entretien » décochée)
    await act(async () => { (s.querySelector('[data-ent-saisie-case="dernier"]') as HTMLInputElement).click(); });
    expect(s.querySelector('[data-periodicite="10-5-5"]')?.getAttribute('data-valeur')).toBe('12');
    const valider = s.querySelector('[data-ent-saisie-date-valider]') as HTMLButtonElement;
    expect(valider.disabled).toBe(true); // sans date
    await saisirDate(s.querySelector('[data-ent-saisie-date-champ]') as HTMLInputElement, '2027-02-10');
    expect(valider.disabled).toBe(false);
    await act(async () => { valider.click(); });
    const f = document.querySelector('[data-fenetre-carte]') as HTMLElement;
    expect([...f.querySelectorAll('[data-numero-bloc]')].map((b) => b.textContent)).toEqual(['1', '2']);
    expect([...f.querySelectorAll('.ent-saisie-dl > div')].map((d) => [d.querySelector('dt')?.textContent, d.querySelector('dd')?.textContent])).toEqual([
      ['Bien', '10 rue _TEST, 92300 LEVALLOIS-PERRET'], ['Entretien', 'Chaudière'], ['Date anniversaire', 'Date anniversaire le 10/02/2027'], ['Périodicité', '12 mois (1 an)'], ['La ligne passera dans', 'À venir']]);
    const confirmer = [...f.querySelectorAll('button')].find((b) => b.textContent === 'Confirmer') as HTMLButtonElement;
    expect(confirmer.disabled).toBe(true);
    await act(async () => { confirmer.click(); });
    expect(posts).toEqual([]); // inactif : rien ne part
    await act(async () => { (f.querySelector('[data-ent-saisie-coche]') as HTMLInputElement).click(); });
    expect(confirmer.disabled).toBe(false);
    // « Annuler » ferme sans rien écrire
    await act(async () => { ([...f.querySelectorAll('button')].find((b) => b.textContent === 'Annuler') as HTMLButtonElement).click(); });
    expect(document.querySelector('[data-fenetre-carte]')).toBeNull();
    expect(posts).toEqual([]);
  });
  it('« Confirmer » : la donnée du bien, le message, la ligne dans sa nouvelle catégorie, les compteurs et la pastille relus ; aucun mail', async () => {
    const { BoutonEntretiens } = await import('./Entretiens');
    await act(async () => { root.render(createElement('div', null, createElement(BoutonEntretiens), createElement(EcranEntretiens, { api: '/api/admin/location' }))); }); await calmer();
    const avantPastilles = pastilles.length;
    const l = container.querySelector('[data-ent-ligne="10-5"]') as HTMLElement;
    expect(l.closest('[data-ent-categorie]')?.getAttribute('data-ent-categorie')).toBe('date_a_renseigner');
    await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); });
    await act(async () => { (l.querySelector('[data-ent-saisie-case="dernier"]') as HTMLInputElement).click(); }); // la date anniversaire seule
    await saisirDate(l.querySelector('[data-ent-saisie-date-champ]') as HTMLInputElement, '2027-02-10');
    await act(async () => { (l.querySelector('[data-ent-saisie-date-valider]') as HTMLButtonElement).click(); });
    const f = document.querySelector('[data-fenetre-carte]') as HTMLElement;
    await act(async () => { (f.querySelector('[data-ent-saisie-coche]') as HTMLInputElement).click(); });
    // le serveur a écrit : la relecture rend la nouvelle date
    donnees = { ...donnees, lignes: donnees.lignes.map((x) => (x.cle === '10-5' ? { ...x, echeances: [{ ...x.echeances[0], dateAnniversaire: '2027-02-10', periodiciteMois: 12 }] } : x)) };
    await act(async () => { ([...f.querySelectorAll('button')].find((b) => b.textContent === 'Confirmer') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ url: '/api/admin/location/entretiens', corps: { action: 'date-anniversaire', lotId: 10, entretienId: 5, periodicite: 12, sorteDate: 'anniversaire', dateAnniversaire: '2027-02-10' } }]);
    // 🔴 (20h23) la fenêtre « Date enregistrée » porte le message (à la place du bandeau) : l'entretien, la date retenue, la catégorie ; « Fermer »
    const ok = [...document.querySelectorAll('[data-fenetre-carte]')].find((x) => x.querySelector('h2')?.textContent === 'Date enregistrée') as HTMLElement;
    expect(ok.textContent).toContain('Date anniversaire et périodicité enregistrées dans les caractéristiques du bien.');
    expect([...ok.querySelectorAll('[data-ent-date-enregistree] > div')].map((d) => [d.querySelector('dt')?.textContent, d.querySelector('dd')?.textContent])).toEqual([
      ['Entretien', 'Chaudière'], ['Date retenue pour le rappel', '10/02/2027'], ['Catégorie', 'À venir']]);
    expect(container.querySelector('[data-ent-message]')).toBeNull();
    await act(async () => { ([...ok.querySelectorAll('button')].find((b) => b.textContent === 'Fermer') as HTMLButtonElement).click(); });
    expect([...document.querySelectorAll('[data-fenetre-carte] h2')].map((h) => h.textContent)).not.toContain('Date enregistrée');
    expect(container.querySelector('[data-ent-ligne="10-5"]')?.closest('[data-ent-categorie]')?.getAttribute('data-ent-categorie')).toBe('a_venir');
    expect(container.querySelector('[data-ent-categorie="date_a_renseigner"]')?.getAttribute('data-ent-nombre')).toBe('0');
    expect(pastilles.length).toBeGreaterThan(avantPastilles); // la pastille du bouton « Entretiens » relue
  });
  it('bien vacant (avec ou sans propriétaire) : la même saisie', async () => {
    donnees.lignes.push({ ...ligne(16, 0, 'Propriétaire à renseigner', [ech(16, null)], []), cle: '16-p0', pour: 'proprietaire', sansDestinataire: true } as never);
    await monter();
    const l = container.querySelector('[data-ent-ligne="16-p0"]') as HTMLElement;
    await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); });
    expect(l.querySelector('[data-ent-saisie-date="16-p0-16"]')).not.toBeNull();
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 18h04, point 2) le bloc gris : un tiret devant chaque information, son détail en retrait dessous', () => {
  it('« — Chaudière », « — Ramonage », « — {Autre} », « — Date d’entrée du locataire dans le bien » ; le détail dessous, en retrait ; la saisie à droite inchangée', async () => {
    await monter();
    for (const cle of ['7-1', '9-4', '10-5']) await act(async () => { (container.querySelector(`[data-ent-ligne="${cle}"] [data-vgp-deplier]`) as HTMLButtonElement).click(); });
    const dts = (cle: string) => [...container.querySelectorAll(`[data-ent-ligne="${cle}"] [data-ent-detail] dt`)].map((d) => d.textContent);
    expect(dts('7-1')).toEqual(['— Chaudière', '— Ramonage', '— Date d’entrée du locataire dans le bien']);
    expect(dts('9-4')).toEqual(['— _TEST VMC', '— Date d’entrée du locataire dans le bien']);
    expect(container.querySelector('[data-ent-ligne="7-1"] [data-ent-detail] dd')?.textContent).toBe('date anniversaire le 15/11/2026 · périodicité 12 mois (1 an)');
    expect(container.querySelector('[data-ent-ligne="7-1"] .ent-tiret')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('[data-ent-ligne="10-5"] .ent-sans-date [data-ent-saisie-date]')).not.toBeNull();
    const css = readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8');
    expect(css).toContain('.ent [data-ent-detail] dd{margin:0;padding-left:1.35em;font-weight:400}');
    // 🔴 (19h09) le texte après le tiret en gras
    expect(css).toContain('.ent [data-ent-detail] dt{font-weight:700}');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 19h09, point 5, remplace 18h04) les deux cases : « Date du dernier entretien » et « Elle sert de date anniversaire »', () => {
  const saisirDate = async (i: HTMLInputElement, v: string) => {
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  const ouvrir = async () => {
    await monter();
    const l = container.querySelector('[data-ent-ligne="10-5"]') as HTMLElement;
    await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); });
    return l;
  };
  const valider = async (l: HTMLElement) => { await act(async () => { (l.querySelector('[data-ent-saisie-date-valider]') as HTMLButtonElement).click(); }); return document.querySelector('[data-fenetre-carte]') as HTMLElement; };
  const confirmer = async (f: HTMLElement) => {
    // 🔴 (20h23) les deux cases : la confirmation est déjà cochée ; deux dates différentes : « Oui »
    const oui = f.querySelector('[data-ent-saisie-oui]') as HTMLButtonElement | null;
    if (oui !== null) await act(async () => { oui.click(); });
    else expect((f.querySelector('[data-ent-saisie-coche]') as HTMLInputElement).checked).toBe(true);
    await act(async () => { ([...f.querySelectorAll('button')].find((b) => b.textContent === 'Confirmer') as HTMLButtonElement).click(); }); await calmer();
  };
  it('par défaut, les DEUX cases cochées et UN champ « Date du dernier entretien » ; 15/01/2026 et 12 mois → « Dernier entretien le 15/01/2026 → prochain rappel avant le 15/01/2027 »', async () => {
    const l = await ouvrir();
    expect([...l.querySelectorAll('[data-ent-saisie-case]')].map((c) => [(c as HTMLInputElement).checked, (c as HTMLInputElement).disabled])).toEqual([[true, false], [true, false]]);
    expect([...l.querySelectorAll('[data-ent-saisie-champ]')].map((c) => c.getAttribute('data-ent-saisie-champ'))).toEqual(['dernier']);
    expect(l.querySelector('[data-ent-saisie-champ="dernier"]')?.getAttribute('max')).toBe('2026-12-01');
    await saisirDate(l.querySelector('[data-ent-saisie-champ="dernier"]') as HTMLInputElement, '2026-01-15');
    const f = await valider(l);
    // 🔴 (20h23) deux lignes, l'une sous l'autre
    expect([...f.querySelectorAll('[data-ent-saisie-deux-dates] > span')].map((x) => x.textContent)).toEqual(['Dernier entretien le 15/01/2026', 'Prochain rappel avant le 15/01/2027']);
    expect((f.querySelector('[data-ent-saisie-coche]') as HTMLInputElement).checked).toBe(true); // cochée d'office
    expect(([...f.querySelectorAll('button')].find((b) => b.textContent === 'Confirmer') as HTMLButtonElement).disabled).toBe(false);
    await confirmer(f);
    expect(posts.map((p) => p.corps)).toEqual([{ action: 'date-anniversaire', lotId: 10, entretienId: 5, periodicite: 12, sorteDate: 'dernier', dateDernierEntretien: '2026-01-15' }]);
  });
  it('« Elle sert de date anniversaire » décochée : DEUX champs ; la date anniversaire saisie sert aux rappels, le dernier entretien est une information', async () => {
    const l = await ouvrir();
    await act(async () => { (l.querySelector('[data-ent-saisie-case="sert"]') as HTMLInputElement).click(); });
    expect([...l.querySelectorAll('[data-ent-saisie-champ]')].map((c) => c.getAttribute('data-ent-saisie-champ'))).toEqual(['dernier', 'anniversaire']);
    await saisirDate(l.querySelector('[data-ent-saisie-champ="dernier"]') as HTMLInputElement, '2026-01-15');
    expect((l.querySelector('[data-ent-saisie-date-valider]') as HTMLButtonElement).disabled).toBe(true); // la date anniversaire manque
    await saisirDate(l.querySelector('[data-ent-saisie-champ="anniversaire"]') as HTMLInputElement, '2027-03-01');
    const f = await valider(l);
    expect([...f.querySelectorAll('[data-ent-saisie-deux-dates] > span')].map((x) => x.textContent)).toEqual(['Dernier entretien le 15/01/2026', 'Date anniversaire le 01/03/2027', 'Prochain rappel avant le 01/03/2027']); // 🔴 (20h43) trois lignes
    // 🔴 (20h23) dates différentes : plus de case, la question et « Oui » / « Non » ; « Confirmer » inactif tant que « Oui » n'est pas choisi
    expect(f.querySelector('[data-ent-saisie-coche]')).toBeNull();
    expect(f.querySelector('[data-ent-saisie-question] p')?.textContent).toBe('Les deux dates sont différentes : la date du dernier entretien (15/01/2026) est conservée comme information, et c’est la date anniversaire qui servira de rappel. Le prochain entretien devra donc être réalisé avant le 01/03/2027 : c’est cette date qui servira aux relances. Confirmez-vous ?');
    expect(([...f.querySelectorAll('button')].find((b) => b.textContent === 'Confirmer') as HTMLButtonElement).disabled).toBe(true);
    expect(f.querySelector('[data-ent-saisie-categorie]')?.textContent).toBe('À venir');
    await confirmer(f);
    expect(posts.map((p) => p.corps)).toEqual([{ action: 'date-anniversaire', lotId: 10, entretienId: 5, periodicite: 12, sorteDate: 'dernier_et_anniversaire', dateDernierEntretien: '2026-01-15', dateAnniversaire: '2027-03-01' }]);
  });
  it('un dernier entretien dans le futur : « Valider » inactif et le motif', async () => {
    const l = await ouvrir();
    await saisirDate(l.querySelector('[data-ent-saisie-champ="dernier"]') as HTMLInputElement, '2026-12-02');
    expect((l.querySelector('[data-ent-saisie-date-valider]') as HTMLButtonElement).disabled).toBe(true);
    expect(l.querySelector('[data-ent-saisie-futur]')?.textContent).toBe('La date du dernier entretien ne peut pas être dans le futur.');
  });
  it('« Entretiens réalisés » : « déclaré le … (sans justificatif) » ; la ligne n’est pas « À jour » pour autant', async () => {
    donnees.lignes = donnees.lignes.map((x) => (x.cle === '10-5' ? { ...x, echeances: [{ ...x.echeances[0], dateAnniversaire: '2027-06-15' }],
      declarations: [{ sorte: 'chaudiere', nom: null, dateDernierEntretien: '2026-06-15', sertDeDateAnniversaire: true }] } : x)) as never;
    await monter();
    const l = container.querySelector('[data-ent-ligne="10-5"]') as HTMLElement;
    expect(l.getAttribute('data-ent-categorie-ligne')).toBe('a_venir'); // jamais « À jour » : aucun justificatif
    await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); });
    expect(l.querySelector('[data-ent-bloc-resume="realises"]')?.textContent).toBe('Chaudière déclaré le 15/06/2026 (sans justificatif)');
    expect(l.querySelector('[data-ent-bloc="realises"]')?.textContent).toContain('Entretiens réalisés (1)');
    await act(async () => { (l.querySelector('[data-ent-bloc="realises"]') as HTMLButtonElement).click(); });
    expect(l.querySelector('[data-ent-declaration="0"]')?.textContent).toBe('Chaudière déclaré le 15/06/2026 (sans justificatif)');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 20h23, point 1) « Non » ferme sans rien écrire et laisse les champs remplis', () => {
  const saisirDate = async (i: HTMLInputElement, v: string) => {
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  it('dates différentes → « Non » : rien n’est envoyé, la fenêtre se ferme, les deux champs gardent leur valeur', async () => {
    await monter();
    const l = container.querySelector('[data-ent-ligne="10-5"]') as HTMLElement;
    await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); });
    await act(async () => { (l.querySelector('[data-ent-saisie-case="sert"]') as HTMLInputElement).click(); });
    await saisirDate(l.querySelector('[data-ent-saisie-champ="dernier"]') as HTMLInputElement, '2026-01-15');
    await saisirDate(l.querySelector('[data-ent-saisie-champ="anniversaire"]') as HTMLInputElement, '2027-03-01');
    await act(async () => { (l.querySelector('[data-ent-saisie-date-valider]') as HTMLButtonElement).click(); });
    await act(async () => { (document.querySelector('[data-ent-saisie-non]') as HTMLButtonElement).click(); });
    expect(document.querySelector('[data-fenetre-carte]')).toBeNull();
    expect(posts).toEqual([]);
    expect([(l.querySelector('[data-ent-saisie-champ="dernier"]') as HTMLInputElement).value, (l.querySelector('[data-ent-saisie-champ="anniversaire"]') as HTMLInputElement).value]).toEqual(['2026-01-15', '2027-03-01']);
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 20h23, point 2) « Justificatif reçu » : les pièces de la conversation, et « Prévenir (facultatif) »', () => {
  const ouvrir = async (extra: Record<string, unknown> = {}) => {
    donnees.lignes = donnees.lignes.map((x) => (x.cle === '7-1' ? { ...x, proprietaires: [{ id: 40, nom: '_TEST Propriétaire', emails: ['a.jorel+proprio@sansvisavis.com'] }], ...extra } : x)) as never;
    await monter();
    await act(async () => { (container.querySelector('[data-ent-facture="7-1"]') as HTMLButtonElement).click(); }); await calmer();
    return document.querySelector('[data-ent-fenetre-facture]') as HTMLElement;
  };
  const saisirDate = async (i: HTMLInputElement, v: string) => {
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  it('les MINIATURES de toutes les pièces de la conversation, la plus récente d’abord : nom, date du mail, expéditeur ; aperçu au clic ; une seule se choisit', async () => {
    const f = await ouvrir();
    const m = [...f.querySelectorAll('[data-ent-miniature]')];
    expect(m.map((x) => [x.getAttribute('data-ent-miniature'), x.querySelector('.ent-miniature-nom')?.textContent, x.querySelector('.ent-miniature-meta')?.textContent])).toEqual([
      ['52', 'attestation _TEST.pdf', '28/11/2026 · _TEST Durand'], ['51', 'photo chaudière _TEST.jpg', '25/11/2026 · Gestion']]);
    expect(m[0].querySelector('img')?.getAttribute('src')).toBe('/api/admin/gestion/pieces/52/miniature');
    expect(f.querySelectorAll('[data-ent-piece="40"]')).toHaveLength(1); // les autres pièces des mails du bien restent proposées
    await act(async () => { (f.querySelector('[data-ent-piece="52"]') as HTMLInputElement).click(); });
    expect(f.querySelector('[data-ent-miniature="52"]')?.className).toContain('ent-miniature--choisie');
  });
  it('« Prévenir » : rien de coché d’office → aucun mail demandé', async () => {
    const f = await ouvrir();
    expect([...f.querySelectorAll('[data-ent-prevenir] input[type="checkbox"]')].map((c) => (c as HTMLInputElement).checked).every((x) => !x)).toBe(true);
    await saisirDate(f.querySelector('[data-ent-date-realisation]') as HTMLInputElement, '2026-11-28');
    await act(async () => { (f.querySelector('[data-ent-piece="52"]') as HTMLInputElement).click(); });
    await act(async () => { ([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Enregistrer') as HTMLButtonElement).click(); }); await calmer();
    expect((posts.at(-1)?.corps as { prevenir: unknown }).prevenir).toEqual({});
  });
  it('coché : un mail par adresse, l’aperçu MODIFIABLE envoyé tel quel ; « Joindre le justificatif » seulement s’il est coché', async () => {
    const f = await ouvrir();
    await saisirDate(f.querySelector('[data-ent-date-realisation]') as HTMLInputElement, '2026-11-28');
    await act(async () => { (f.querySelector('[data-ent-piece="52"]') as HTMLInputElement).click(); });
    await act(async () => { (f.querySelector('[data-ent-remercier]') as HTMLInputElement).click(); });
    await act(async () => { (f.querySelector('[data-ent-informer="a.jorel+proprio@sansvisavis.com"]') as HTMLInputElement).click(); });
    const objet = f.querySelector('[data-ent-apercu-objet="locataire"]') as HTMLInputElement;
    expect(objet.value).toBe('Entretien de votre logement — Chaudière — justificatif bien reçu, 7 rue _TEST, 92300 LEVALLOIS-PERRET');
    expect((f.querySelector('[data-ent-apercu-texte="proprietaire"]') as HTMLTextAreaElement).value).toContain('— Chaudière (entretien réalisé le 28/11/2026)');
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(objet, 'Merci !'); objet.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { ([...document.querySelectorAll('[data-fenetre-carte] button')].find((b) => b.textContent === 'Enregistrer') as HTMLButtonElement).click(); }); await calmer();
    const prev = (posts.at(-1)?.corps as { prevenir: { locataire: { adresses: string[]; objet: string }; proprietaire: { adresses: string[]; joindre: boolean } } }).prevenir;
    expect([prev.locataire.adresses, prev.locataire.objet, prev.proprietaire.adresses, prev.proprietaire.joindre]).toEqual([
      ['_test durand@exemple.test'], 'Merci !', ['a.jorel+proprio@sansvisavis.com'], false]);
  });
  it('🔴🔴 (Arno, 21h28) « Informer le propriétaire » TOUJOURS affiché : sans propriétaire en fiche, grisé avec « Aucun propriétaire en fiche — à renseigner dans la fiche du bien »', async () => {
    const f = await ouvrir({ proprietaires: [] });
    const b = f.querySelector('[data-ent-prevenir-proprietaire]') as HTMLElement;
    expect(b.querySelector('.ent-prevenir-titre')?.textContent).toBe('Informer le propriétaire');
    expect(b.hasAttribute('data-ent-prevenir-grise')).toBe(true);
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.querySelector('[data-ent-prevenir-sans-proprietaire]')?.textContent).toBe('Aucun propriétaire en fiche — à renseigner dans la fiche du bien');
    expect(b.querySelector('[data-ent-informer]')).toBeNull();
    expect(readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8')).toContain('.ent-prevenir-bloc--grise{opacity:.6}');
  });
  it('un propriétaire en fiche SANS adresse e-mail : son nom, case inactive, grisé', async () => {
    const f = await ouvrir({ proprietaires: [{ id: 41, nom: '_TEST Sans adresse', emails: [] }] });
    const b = f.querySelector('[data-ent-prevenir-proprietaire]') as HTMLElement;
    expect(b.hasAttribute('data-ent-prevenir-grise')).toBe(true);
    expect((b.querySelector('[data-ent-informer-sans-adresse="41"]') as HTMLInputElement).disabled).toBe(true);
    expect(b.textContent).toContain('_TEST Sans adresse — aucune adresse e-mail en fiche');
  });
  it('un propriétaire joignable : le bloc actif, comme avant', async () => {
    const f = await ouvrir();
    expect(f.querySelector('[data-ent-prevenir-proprietaire]')?.hasAttribute('data-ent-prevenir-grise')).toBe(false);
    expect(f.querySelector('[data-ent-informer="a.jorel+proprio@sansvisavis.com"]')).not.toBeNull();
  });
  it('bien vacant : pas de « Remercier le locataire »', async () => {
    const f = await ouvrir({ pour: 'proprietaire' });
    expect(f.querySelector('[data-ent-prevenir-locataire]')).toBeNull();
    expect(f.querySelector('[data-ent-prevenir-proprietaire]')).not.toBeNull();
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 20h43) la fenêtre de la date : libellé, « Oui » / « Non » pleine largeur, l’échéance retenue', () => {
  const saisirDate = async (i: HTMLInputElement, v: string) => {
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  const ouvrirAvec = async (dernier: string | null, anniv: string | null) => {
    await monter();
    const l = container.querySelector('[data-ent-ligne="10-5"]') as HTMLElement;
    await act(async () => { (l.querySelector('[data-vgp-deplier]') as HTMLButtonElement).click(); });
    if (anniv !== null) await act(async () => { (l.querySelector('[data-ent-saisie-case="sert"]') as HTMLInputElement).click(); });
    if (dernier !== null) await saisirDate(l.querySelector('[data-ent-saisie-champ="dernier"]') as HTMLInputElement, dernier);
    if (anniv !== null) await saisirDate(l.querySelector('[data-ent-saisie-champ="anniversaire"]') as HTMLInputElement, anniv);
    await act(async () => { (l.querySelector('[data-ent-saisie-date-valider]') as HTMLButtonElement).click(); });
    return document.querySelector('[data-fenetre-carte]') as HTMLElement;
  };
  it('le libellé de la case : « … de cette date anniversaire … »', async () => {
    const f = await ouvrirAvec('2026-11-15', null);
    expect(f.querySelector('.ent-saisie-coche')?.textContent?.trim()).toBe('Je confirme l’enregistrement de cette date anniversaire dans les caractéristiques du bien');
  });
  it('30/11/2026 et 02/12/2026 : prochain rappel avant le 02/12/2027, la ligne passe en « À venir » ; trois lignes ; la phrase dit l’échéance', async () => {
    const f = await ouvrirAvec('2026-11-30', '2026-12-02');
    expect([...f.querySelectorAll('[data-ent-saisie-deux-dates] > span')].map((x) => x.textContent)).toEqual(['Dernier entretien le 30/11/2026', 'Date anniversaire le 02/12/2026', 'Prochain rappel avant le 02/12/2027']);
    expect(f.querySelector('[data-ent-saisie-categorie]')?.textContent).toBe('À venir');
    expect(f.querySelector('[data-ent-saisie-question] p')?.textContent).toContain('Le prochain entretien devra donc être réalisé avant le 02/12/2027 : c’est cette date qui servira aux relances.');
  });
  it('« Oui » / « Non » : toute la largeur, une moitié chacun ; à 390 px l’un sous l’autre', () => {
    const css = readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8');
    expect(css).toContain('.ent-saisie-ouinon{display:grid;grid-template-columns:1fr 1fr;gap:10px}');
    expect(css).toContain('.ent-saisie-ouinon .gst-btn{width:100%;min-height:44px;margin:0}');
    expect(css).toContain('@media (max-width:600px){.ent-saisie-ouinon{grid-template-columns:1fr}}');
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 20h53, point b) « Justificatif reçu » : deux miniatures par ligne, à l’ordinateur comme à 390 px', () => {
  it('la grille a exactement deux colonnes égales, qui ne débordent pas', () => {
    const css = readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8');
    expect(css).toContain('.ent-miniatures{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));');
    expect(css).not.toContain('minmax(150px,1fr)');
    expect(css).not.toMatch(/@media[^{]*\{[^}]*\.ent-miniatures\{/);
  });
});

describe('🔴🔴 (Arno, 03/12/2026) les bandes VIENNENT des catégories réglées : nom, couleur, ordre, compteur, légende, lien vers une catégorie supprimée', () => {
  it('une catégorie ajoutée (« Plus tard » ≥ 200 jours), « À venir » renommée et recolorée, la légende seulement où elle est cochée ; entCats=<supprimée> ouvre la receveuse', async () => {
    const { configDeDepart, couperCategorie, supprimerCategorie } = await import('../../../../lib/suivis/categoriesSuivi');
    let c = couperCategorie(configDeDepart('entretiens'), 2, 200, { id: 'categorie_1', nom: 'Plus tard', couleur: 'faites', legende: true, pastille: false });
    c = couperCategorie(c, 0, -10, { id: 'categorie_2', nom: 'Dépassé depuis peu', couleur: 'agpassee', legende: true, pastille: true });
    c = supprimerCategorie(c, 1, 'precedente'); // « Dépassé depuis peu » rendue à « Entretien dépassé » : son lien y mène
    c = { ...c, temporelles: c.temporelles.map((k) => (k.id === 'a_venir' ? { ...k, nom: 'Bientôt', couleur: 'preparer', legende: false } : k)) };
    donnees = { ...donnees, categories: c };
    window.history.replaceState(null, '', '/admin/location/entretiens?entCats=categorie_2');
    await monter();
    const cats = [...container.querySelectorAll('[data-ent-categorie]')];
    expect(cats.map((x) => [x.getAttribute('data-ent-categorie'), x.querySelector('summary')?.firstChild?.textContent?.trim(), x.getAttribute('data-ent-nombre'), x.getAttribute('data-vgp-teinte'),
      x.querySelector('[data-vgp-fenetre]')?.textContent ?? null])).toEqual([
      ['date_a_renseigner', 'Date à renseigner', '1', null, null],
      ['depasse', 'Entretien dépassé', '1', 'alerte', null],
      ['alerte', 'Alerte / À faire', '2', 'urgence', 'Aujourd’hui ≤ Date anniversaire ≤ 45 jours'],
      ['a_venir', 'Bientôt', '0', 'preparer', null],
      ['categorie_1', 'Plus tard', '1', 'faites', '200 jours ≤ Date anniversaire ≤ prochaine date anniversaire'],
      ['a_jour', 'À jour', '0', 'faites', null]]);
    // le lien vers « Dépassé depuis peu » (supprimée) ouvre « Entretien dépassé », qui a reçu ses lignes
    expect((cats[1].querySelector('details') as HTMLDetailsElement).open).toBe(true);
    window.history.replaceState(null, '', '/');
  });
});
