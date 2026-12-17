// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { BailLogement } from '../../../../lib/location/sortieLocataires';

/**
 * 🔴 Arno (06/11/2026) — LE PARCOURS « PRÉAVIS / SORTIE » EN UNE PASSE, sur les VRAIS écrans (routes simulées : rien n'est écrit, rien ne part) :
 * aucune présélection, la carte sélectionne ; Préavis ou Sortie ; « Enregistrer » (aucun mail) / « Enregistrer et envoyer les mails » ;
 * le récapitulatif (rien d'enregistré ; « Revenir » garde la saisie) ; « Confirmer » → le résultat, construit sur la réponse du serveur ; un échec
 * n'affiche jamais de succès ; après « Fermer », l'écran se relit (préavis en bleu). Les trois entrées : écran de sortie, fiche locataire, accueil.
 * Données fictives.
 */
vi.mock('../gestion/BlocHistoriqueEchanges', async (orig) => ({
  ...(await orig<typeof import('../gestion/BlocHistoriqueEchanges')>()),
  useFichePersonne: () => ({ fiche: { titre: 'X', sousTitre: null, adresses: [], occupations: [] }, erreur: null }),
  BlocHistoriqueEchanges: () => createElement('div', { 'data-stub': 'historique' }),
}));
const SortieLocataires = await import('./SortieLocataires');
const { EcranSortieLocataire } = SortieLocataires;
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ok = (data: unknown, extra: Record<string, unknown> = {}) => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data, ...extra }) }) as unknown as Response;
const refus = (motif: string) => ({ ok: false, status: 400, json: async () => ({ etat: 'refus', motif }) }) as unknown as Response;
const BAIL: BailLogement = {
  lotId: 7, adresse: '4 rue Fictive, 92800 Puteaux', type: 'Appartement', etage: '3', porte: 'G', proprietaire: 'DUPONT Jean', entree: '2022-09-01',
  locataires: [{ occupationId: 11, locataireId: 101, nom: 'BERNARD Alice', entree: '2022-09-01' }, { occupationId: 12, locataireId: 102, nom: 'BERNARD Paul', entree: '2022-09-01' }],
  annexes: [], autresOccupants: [],
};
const HIER = (() => { const d = new Date(Date.now() - 86_400_000); return d.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }); })();
const HIER_FR = HIER.split('-').reverse().join('/');
const pv = (preavis: Record<number, string | null>) => ({ disponible: true, meuble: false, zoneTendue: true, dureeProposee: 1, raison: 'logement vide en zone tendue',
  locataires: BAIL.locataires.map((l) => ({ ...l, preavis: preavis[l.occupationId] == null ? null
    : { id: l.occupationId, occupationId: l.occupationId, recuLe: HIER, dateMax: preavis[l.occupationId], mode: 'mois', dureeMois: 1, motif: null, creePar: 'x', creeLe: HIER, dureeProposee: 1 } })) });
const ACCUSE = { sorte: 'preavis_locataires', objet: 'Accusé de réception de votre congé — 4 rue Fictive', a: ['alice@exemple.test', 'paul@exemple.test'], cc: ['gestion@criterimmo.fr', 'moi@exemple.test'], texte: 'Bonjour Alice et Paul,' };
const PART = { sorte: 'preavis_adhoc', objet: '[Information] Préavis reçu — 4 rue Fictive', a: ['gestion.criterimmo@gmail.com'], cc: ['gestion@criterimmo.fr', 'moi@exemple.test'], texte: 'Bonjour,' };

let container: HTMLDivElement;
let root: Root;
let posts: { corps: Record<string, unknown>; propre: boolean }[];
let preavisEnBase: Record<number, string | null>;
let reponses: Record<string, (corps: Record<string, unknown>) => Response>;
let lectures: string[];
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  posts = []; preavisEnBase = {}; lectures = [];
  reponses = {
    'apercu-preavis': () => ok({ mails: [ACCUSE, PART], sansEmail: [], enGestion: true, dateFin: '2099-01-01', envoiPossible: true }),
    'apercu-sortie': () => ok({ enGestion: true, mails: [{ sorte: 'sortie_interne', objet: 'Sortie de locataire — 4 rue Fictive', a: ['moi@exemple.test'], cc: [] },
      { sorte: 'sortie_adhoc', objet: '[Information] Sortie', a: ['gestion.criterimmo@gmail.com'], cc: ['gestion@criterimmo.fr', 'moi@exemple.test'] }] }),
    'enregistrer-preavis': (c) => {
      for (const o of c.occupationIds as number[]) preavisEnBase[o] = '2099-01-01';
      return ok({ dateMax: '2099-01-01', preavis: 1 }, c.envoyerMails === true ? { mails: { etat: 'ok', envois: [
        { ...ACCUSE, envoye: true, motif: null }, { ...PART, envoye: true, motif: null }] } } : {});
    },
    'sortie-locataires': (c) => (c.envoyerMails === false ? ok({ date: HIER, vacant: true, restants: [] }, { sansMail: true })
      : ok({ date: HIER, vacant: true, restants: [] }, { mail: { envoye: true, ignore: false, motif: null, destinataires: ['moi@exemple.test'], objet: 'Sortie de locataire' },
        adhoc: { etat: 'ok', envois: [{ sorte: 'sortie_adhoc', objet: '[Information] Sortie', a: ['gestion.criterimmo@gmail.com'], cc: ['gestion@criterimmo.fr'], envoye: true, motif: null }] } })),
  };
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push({ corps, propre: (init.headers as Record<string, string>)['x-svav-confirmation'] === 'propre' });
      return (reponses[String(corps.action)] ?? (() => ok({})))(corps);
    }
    lectures.push(url);
    if (url.includes('preavisBail=')) return ok(pv(preavisEnBase));
    // L'encart du logement n'est pas l'objet de ces épreuves : sa lecture échoue proprement (l'écran le dit).
    if (url.includes('encartBail=')) return { ok: true, status: 200, json: async () => ({ etat: 'erreur', message: 'encart non simulé' }) } as unknown as Response;
    if (url.includes('bauxLocataire=')) return ok({ enPlace: [{ occupationId: 11, adresse: '4 rue Fictive' }], sorties: [] });
    if (url.includes('destinatairesMails=')) return ok({ destinataires: [{ adresse: 'gestion.criterimmo@gmail.com', libelle: 'ADHOC' }], copies: [] });
    return ok(BAIL);
  }) as unknown as typeof fetch;
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const clic = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await calmer(); };
const saisir = async (sel: string, v: string) => {
  const el = container.querySelector(sel) as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
const ecran = async (gestion = true) => { await act(async () => { root.render(createElement(EcranSortieLocataire, { occupationInitiale: 11, gestion })); }); await calmer(); };
const fenetre = () => document.querySelector('[data-fenetre-parcours]');
const choisis = () => [...container.querySelectorAll('[data-locataire].arc-bien-carte--choisi')].map((x) => x.getAttribute('data-locataire'));
const preparerPreavis = async (cartes: number[]) => {
  for (const o of cartes) await clic(container.querySelector(`[data-locataire="${o}"]`));
  await clic(container.querySelector('[data-enregistrer-un-preavis]'));
  await saisir('[data-recu-le]', HIER);
};

describe('① la sélection : aucune d’office, la carte sélectionne et désélectionne', () => {
  it('aucune carte présélectionnée ; un clic sur la carte → rouge ; un second → retirée ; plusieurs possibles', async () => {
    await ecran();
    expect(choisis()).toEqual([]);
    await clic(container.querySelector('[data-locataire="12"]'));
    expect(choisis()).toEqual(['12']);
    expect(container.querySelector('[data-choisir="12"]')!.getAttribute('aria-pressed')).toBe('true');
    await clic(container.querySelector('[data-locataire="11"]'));
    expect(choisis()).toEqual(['11', '12']);
    await clic(container.querySelector('[data-locataire="12"]'));
    expect(choisis()).toEqual(['11']);
    // Un lien de la carte garde son geste (il ne sélectionne pas).
    const lien = container.querySelector('[data-locataire="12"] a') as HTMLAnchorElement;
    lien.addEventListener('click', (e) => e.preventDefault());
    await clic(lien);
    expect(choisis()).toEqual(['11']);
  });
  it('sans sélection : le parcours le dit, aucun récapitulatif, rien n’est envoyé', async () => {
    await ecran();
    await clic(container.querySelector('[data-enregistrer-un-preavis]'));
    await saisir('[data-recu-le]', HIER);
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    expect(container.querySelector('[data-message-parcours]')?.textContent).toBe('Sélectionnez au moins un locataire (cliquez sur sa carte).');
    expect(fenetre()).toBeNull();
    expect(posts).toEqual([]);
  });
});

describe('② le préavis, « Enregistrer » : récapitulatif, puis résultat SANS mail', () => {
  it('tous les locataires : « deviendra vacant le … (à la sortie effective) » ; « Aucun mail ne sera envoyé » ; rien d’envoyé avant « Confirmer »', async () => {
    await ecran();
    await preparerPreavis([11, 12]);
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    // Seule la LECTURE de l'aperçu (la copropriété du bien) : rien n'est enregistré avant « Confirmer ».
    expect(posts.map((x) => x.corps.action)).toEqual(['apercu-preavis']);
    const f = fenetre()!;
    expect(f.getAttribute('data-fenetre-parcours')).toBe('recap');
    expect(f.querySelector('[data-rien-enregistre]')).not.toBeNull();
    expect(f.querySelector('[data-resume]')!.textContent).toContain('BERNARD Alice, BERNARD Paul');
    expect(f.querySelector('[data-resume]')!.textContent).toContain(`Réception du recommandé${HIER_FR}`);
    expect(f.querySelector('[data-resume]')!.textContent).toMatch(/Tous les locataires du logement sont en préavis : le logement deviendra vacant le \d{2}\/\d{2}\/\d{4} \(à la sortie effective\)\./);
    expect(f.querySelector('[data-aucun-mail-prevu]')?.textContent).toBe('Aucun mail ne sera envoyé.');
    await clic(f.querySelector('[data-confirmer-parcours]'));
    expect(posts.at(-1)).toEqual({ corps: { action: 'enregistrer-preavis', cleIdempotence: expect.stringMatching(/^preavis-enregistrer-/), occupationIds: [11, 12], recuLe: HIER, choix: { mode: 'mois', duree: 1 }, motif: null, envoyerMails: false, informerPartenaires: true }, propre: true });
    expect(fenetre()!.getAttribute('data-fenetre-parcours')).toBe('resultat');
    expect(fenetre()!.querySelector('[data-titre-parcours]')?.textContent).toBe('✓ Préavis enregistré');
    expect(fenetre()!.querySelector('[data-aucun-mail-envoye]')?.textContent).toBe('Aucun mail n’a été envoyé.');
    expect([...fenetre()!.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Fermer']);
    // ⑥ « Fermer » : l'écran se relit — les deux locataires passent en BLEU (préavis), plus aucune sélection.
    const avant = lectures.filter((u) => u.includes('preavisBail=')).length;
    await clic(fenetre()!.querySelector('[data-fermer-parcours]'));
    expect(fenetre()).toBeNull();
    expect(lectures.filter((u) => u.includes('preavisBail=')).length).toBeGreaterThan(avant);
    expect(container.querySelectorAll('[data-locataire] [data-en-preavis]')).toHaveLength(2);
    expect(choisis()).toEqual([]);
    expect(container.querySelector('[data-preavis-fait] [data-aucun-mail]')?.textContent).toBe('Aucun mail n’a été envoyé.');
  });
  it('un seul des deux : « Le logement restera occupé par : BERNARD Paul. »', async () => {
    await ecran();
    await preparerPreavis([11]);
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    expect(fenetre()!.querySelector('[data-resume]')!.textContent).toContain('Le logement restera occupé par : BERNARD Paul.');
  });
  it('« Revenir » ferme le récapitulatif et GARDE toute la saisie (sélection, geste, dates, motif)', async () => {
    await ecran();
    await preparerPreavis([11]);
    await clic(container.querySelector('[data-duree="manuelle"]'));
    await saisir('[data-date-manuelle]', '2099-02-01');
    await saisir('[data-motif]', 'mutation');
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    await clic(fenetre()!.querySelector('[data-revenir-parcours]'));
    expect(fenetre()).toBeNull();
    expect(choisis()).toEqual(['11']);
    expect(container.querySelector('[data-saisie-geste="preavis"]')).not.toBeNull();
    expect((container.querySelector('[data-recu-le]') as HTMLInputElement).value).toBe(HIER);
    expect((container.querySelector('[data-date-manuelle]') as HTMLInputElement).value).toBe('2099-02-01');
    expect((container.querySelector('[data-motif]') as HTMLInputElement).value).toBe('mutation');
    expect(posts.every((x) => String(x.corps.action).startsWith('apercu'))).toBe(true);
  });
  it('un enregistrement REFUSÉ : message d’erreur clair dans la fenêtre, JAMAIS de succès ; rien ne passe en bleu', async () => {
    reponses['enregistrer-preavis'] = () => refus('La date de réception est postérieure à aujourd’hui.');
    await ecran();
    await preparerPreavis([11]);
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    await clic(fenetre()!.querySelector('[data-confirmer-parcours]'));
    expect(fenetre()!.getAttribute('data-fenetre-parcours')).toBe('recap');
    expect(fenetre()!.querySelector('[data-echec-enregistrement]')?.textContent).toBe('Le préavis n’a pas été enregistré : La date de réception est postérieure à aujourd’hui.');
    expect(document.body.textContent).not.toContain('Préavis enregistré');
    expect(document.querySelector('[data-modale-issue]')).toBeNull(); // ni la fenêtre commune « Modification enregistrée »
  });
});

describe('③ le préavis, « Enregistrer et envoyer les mails »', () => {
  it('le récapitulatif liste les mails (objet, destinataires, copies, texte) ; le résultat, ceux RENDUS par le serveur', async () => {
    await ecran();
    await preparerPreavis([11, 12]);
    expect(container.querySelector('[data-info-destinataires="preavis"]')).not.toBeNull(); // le picto « i » à côté du bouton
    await clic(container.querySelector('[data-enregistrer-avec-mails]'));
    expect(posts).toEqual([{ corps: { action: 'apercu-preavis', occupationIds: [11, 12], recuLe: HIER, choix: { mode: 'mois', duree: 1 }, retouches: {} }, propre: true }]);
    const f = fenetre()!;
    expect([...f.querySelectorAll('[data-mail-prevu]')].map((m) => [m.getAttribute('data-mail-prevu'), m.querySelector('[data-a]')?.textContent, m.querySelector('[data-cc]')?.textContent]))
      .toEqual([['preavis_locataires', 'alice@exemple.test, paul@exemple.test', 'gestion@criterimmo.fr, moi@exemple.test'],
        ['preavis_adhoc', 'gestion.criterimmo@gmail.com', 'gestion@criterimmo.fr, moi@exemple.test']]);
    // 🔴 Arno (15/11/2026) — chaque carte dit sa FAMILLE (étiquette, couleur) ; le rappel des comptes ; l'ordre d'avant est gardé
    expect([...f.querySelectorAll('[data-mail-prevu]')].map((m) => [m.getAttribute('data-famille-mail'), m.querySelector('[data-etiquette-famille]')?.textContent]))
      .toEqual([['locataire', 'MAIL AUX LOCATAIRES'], ['partenaires', 'MAIL À NOS PARTENAIRES']]);
    expect(f.querySelector('[data-rappel-familles]')?.textContent).toBe('1 mail locataire · 1 mail partenaires');
    expect(f.querySelector('[data-texte-mail]')?.textContent).toBe('Bonjour Alice et Paul,');
    await clic(f.querySelector('[data-confirmer-parcours]'));
    expect(posts.at(-1)!.corps).toMatchObject({ action: 'enregistrer-preavis', envoyerMails: true, informerPartenaires: true });
    expect([...fenetre()!.querySelectorAll('[data-mail-parti]')].map((m) => [m.getAttribute('data-mail-parti'), m.getAttribute('data-envoye')]))
      .toEqual([['preavis_locataires', 'oui'], ['preavis_adhoc', 'oui']]);
  });
  it('un envoi PARTIELLEMENT en échec : en rouge, avec l’adresse ; le préavis reste enregistré', async () => {
    reponses['enregistrer-preavis'] = () => ok({ dateMax: '2099-01-01' }, { mails: { etat: 'ok', envois: [{ ...ACCUSE, envoye: true, motif: null },
      { ...PART, envoye: false, motif: 'Gmail injoignable' }] } });
    await ecran();
    await preparerPreavis([11]);
    await clic(container.querySelector('[data-enregistrer-avec-mails]'));
    await clic(fenetre()!.querySelector('[data-confirmer-parcours]'));
    expect(fenetre()!.querySelector('[data-titre-parcours]')?.textContent).toBe('✓ Préavis enregistré');
    expect(fenetre()!.querySelector('[data-mail-parti="preavis_adhoc"] [data-echec-envoi]')?.textContent).toBe('Échec de l’envoi à gestion.criterimmo@gmail.com : Gmail injoignable.');
  });
  it('bien HORS gestion : le récapitulatif le dit (aucun mail aux partenaires, seulement les locataires et les copies internes)', async () => {
    reponses['apercu-preavis'] = () => ok({ mails: [ACCUSE], sansEmail: [], enGestion: false, dateFin: '2099-01-01', envoiPossible: true });
    await ecran();
    await preparerPreavis([11]);
    await clic(container.querySelector('[data-enregistrer-avec-mails]'));
    expect(fenetre()!.querySelector('[data-hors-gestion]')?.textContent).toContain('aucun mail aux partenaires');
    expect([...fenetre()!.querySelectorAll('[data-mail-prevu]')].map((m) => m.getAttribute('data-mail-prevu'))).toEqual(['preavis_locataires']);
  });
});

describe('④ la sortie, avec chacun des deux boutons', () => {
  const preparerSortie = async (cartes: number[]) => {
    for (const o of cartes) await clic(container.querySelector(`[data-locataire="${o}"]`));
    await clic(container.querySelector('[data-faire-sortir]'));
    await saisir('[data-date-sortie]', HIER);
  };
  it('« Enregistrer » : « Le logement devient vacant » ; AUCUN mail (le serveur le reçoit : envoyerMails false)', async () => {
    await ecran();
    await preparerSortie([11, 12]);
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    expect(fenetre()!.querySelector('[data-resume]')!.textContent).toContain('Le logement devient vacant.');
    await clic(fenetre()!.querySelector('[data-confirmer-parcours]'));
    expect(posts.at(-1)).toEqual({ corps: { action: 'sortie-locataires', cleIdempotence: expect.stringMatching(/^sortie-locataires-/), occupationId: 11, sortants: [11, 12], date: HIER, envoyerMails: false, informerPartenaires: true }, propre: true });
    expect(posts.map((x) => x.corps.action)).toEqual(['apercu-sortie', 'sortie-locataires']);
    expect(fenetre()!.querySelector('[data-titre-parcours]')?.textContent).toBe('✓ Sortie enregistrée');
    expect(fenetre()!.querySelector('[data-aucun-mail-envoye]')).not.toBeNull();
    await clic(fenetre()!.querySelector('[data-fermer-parcours]'));
    expect(container.querySelector('[data-sortie-faite] [data-aucun-mail]')?.textContent).toBe('Aucun mail n’a été envoyé.');
  });
  it('un seul sortant : « Le logement reste occupé par : BERNARD Paul. »', async () => {
    await ecran();
    await preparerSortie([11]);
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    expect(fenetre()!.querySelector('[data-resume]')!.textContent).toContain('Le logement reste occupé par : BERNARD Paul.');
  });
  it('« Enregistrer et envoyer les mails » : l’aperçu (lecture) puis les mails réellement partis', async () => {
    await ecran();
    await preparerSortie([11]);
    expect(container.querySelector('[data-info-destinataires="sortie"]')).not.toBeNull();
    await clic(container.querySelector('[data-enregistrer-avec-mails]'));
    expect(posts).toEqual([{ corps: { action: 'apercu-sortie', occupationId: 11, sortants: [11], date: HIER, retouches: {} }, propre: true }]);
    expect([...fenetre()!.querySelectorAll('[data-mail-prevu]')].map((m) => m.getAttribute('data-mail-prevu'))).toEqual(['sortie_interne', 'sortie_adhoc']);
    await clic(fenetre()!.querySelector('[data-confirmer-parcours]'));
    expect(posts.at(-1)!.corps).toMatchObject({ action: 'sortie-locataires', envoyerMails: true });
    expect([...fenetre()!.querySelectorAll('[data-mail-parti]')].map((m) => m.getAttribute('data-mail-parti'))).toEqual(['sortie_interne', 'sortie_adhoc']);
  });
  it('la date future reste refusée à l’écran (comme avant) : aucun récapitulatif', async () => {
    await ecran();
    for (const o of [11]) await clic(container.querySelector(`[data-locataire="${o}"]`));
    await clic(container.querySelector('[data-faire-sortir]'));
    await saisir('[data-date-sortie]', '2099-01-01');
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    expect(fenetre()).toBeNull();
    expect(container.querySelector('[data-message-parcours]')).not.toBeNull();
  });
  it('sans le droit Gestion : la sortie est remplacée par le message ; le préavis reste possible', async () => {
    await ecran(false);
    expect(container.querySelector('[data-faire-sortir]')).toBeNull();
    expect(container.querySelector('[data-sortie-gestion-seule]')).not.toBeNull();
    expect(container.querySelector('[data-enregistrer-un-preavis]')).not.toBeNull();
  });
});

describe('⑦ 🔴 Arno (20/11/2026, option B) — la fiche locataire n’a PLUS de bloc de sortie : le parcours reste sur l’écran de sortie', () => {
  it('le bloc « Sortie du logement » de la fiche n’existe plus ; préavis et sortie restent sur l’écran de sortie (chemin dédié)', async () => {
    expect('BlocSortieLogement' in SortieLocataires).toBe(false);
    await ecran();
    expect(container.querySelector('[data-enregistrer-un-preavis]')).not.toBeNull();
    expect(container.querySelector('[data-faire-sortir]')).not.toBeNull();
  });
});

describe('🔴 Arno (06/11/2026, 461) — la copropriété dans le récapitulatif ; le mail de départ aux locataires', () => {
  it('récapitulatif : « Copropriété : oui / non / non renseignée » et le lien vers la fiche du bien ; jamais bloquant', async () => {
    for (const [c, mot, cle] of [[true, 'oui', 'oui'], [false, 'non', 'non'], [null, 'non renseignée', 'non_renseignee']] as const) {
      reponses['apercu-preavis'] = () => ok({ mails: [ACCUSE], sansEmail: [], enGestion: true, dateFin: '2099-01-01', envoiPossible: true, copropriete: c, lotId: 7 });
      act(() => { root.unmount(); }); root = createRoot(container);
      await ecran();
      await preparerPreavis([11]);
      await clic(container.querySelector('[data-enregistrer-sans-mail]'));
      const p = fenetre()!.querySelector(`[data-copropriete-recap="${cle}"]`)!;
      expect(p.textContent).toContain(`Copropriété : ${mot}`);
      expect(p.querySelector('[data-lien-fiche-bien]')?.getAttribute('href')).toBe('/admin/location/bien/7');
      expect((fenetre()!.querySelector('[data-confirmer-parcours]') as HTMLButtonElement).disabled).toBe(false);
      await clic(fenetre()!.querySelector('[data-revenir-parcours]'));
    }
  });
  it('sortie « Enregistrer et envoyer les mails » : le mail de départ aux locataires en tête ; un sortant sans e-mail est signalé', async () => {
    reponses['apercu-sortie'] = () => ok({ enGestion: true, copropriete: null, lotId: 7, sansEmail: ['BERNARD Paul'], mails: [
      { sorte: 'sortie_locataires', objet: 'Votre départ du logement — 4 rue Fictive', a: ['alice@exemple.test'], cc: ['gestion@criterimmo.fr', 'moi@exemple.test'], texte: 'Bonjour Alice BERNARD,' },
      { sorte: 'sortie_interne', objet: 'Sortie de locataire', a: ['moi@exemple.test'], cc: [] }] });
    await ecran();
    for (const o of [11, 12]) await clic(container.querySelector(`[data-locataire="${o}"]`));
    await clic(container.querySelector('[data-faire-sortir]'));
    await saisir('[data-date-sortie]', HIER);
    await clic(container.querySelector('[data-enregistrer-avec-mails]'));
    const f = fenetre()!;
    expect(f.querySelector('[data-mail-prevu]')?.getAttribute('data-mail-prevu')).toBe('sortie_locataires');
    expect(f.querySelector('[data-mail-prevu="sortie_locataires"] .cev-mail-titre')?.textContent).toBe('Mail de départ aux locataires');
    expect(f.querySelector('[data-sans-email]')?.textContent).toContain('BERNARD Paul');
  });
  it('« Enregistrer » seul d’une sortie : envoyerMails false — le serveur n’envoie AUCUN mail (ni locataires, ni partenaires, ni interne)', async () => {
    await ecran();
    await clic(container.querySelector('[data-locataire="11"]'));
    await clic(container.querySelector('[data-faire-sortir]'));
    await saisir('[data-date-sortie]', HIER);
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    await clic(fenetre()!.querySelector('[data-confirmer-parcours]'));
    expect(posts.at(-1)!.corps).toMatchObject({ action: 'sortie-locataires', envoyerMails: false });
    expect(fenetre()!.querySelector('[data-aucun-mail-envoye]')).not.toBeNull();
  });
});

describe('🔴 Arno (06/11/2026) — chaque mail LISIBLE EN ENTIER avant de confirmer', () => {
  const LONG = Array.from({ length: 60 }, (_, i) => `Ligne ${i + 1} du mail.`).join('\n');
  it('récapitulatif : le texte INTÉGRAL de chaque mail, DÉPLIÉ par défaut ; « Masquer le texte » replie un seul bloc', async () => {
    reponses['apercu-preavis'] = () => ok({ mails: [{ ...ACCUSE, texte: LONG }, { ...PART, texte: `Bonjour,\n\n${LONG}` }], sansEmail: [], enGestion: true, dateFin: '2099-01-01', envoiPossible: true });
    await ecran();
    await preparerPreavis([11, 12]);
    await clic(container.querySelector('[data-enregistrer-avec-mails]'));
    const f = fenetre()!;
    expect([...f.querySelectorAll('[data-mail-prevu] [data-texte-mail]')].map((p) => p.textContent)).toEqual([LONG, `Bonjour,\n\n${LONG}`]);
    const bascule = f.querySelector('[data-mail-prevu="preavis_locataires"] [data-bascule-texte]') as HTMLButtonElement;
    expect([bascule.textContent, bascule.getAttribute('aria-expanded')]).toEqual(['Masquer le texte', 'true']);
    await clic(bascule);
    expect(f.querySelector('[data-mail-prevu="preavis_locataires"] [data-texte-mail]')).toBeNull();
    expect(f.querySelector('[data-mail-prevu="preavis_adhoc"] [data-texte-mail]')).not.toBeNull();
    await clic(f.querySelector('[data-mail-prevu="preavis_locataires"] [data-bascule-texte]'));
    expect(f.querySelector('[data-mail-prevu="preavis_locataires"] [data-texte-mail]')?.textContent).toBe(LONG);
  });
  it('récapitulatif long : « Revenir » et « Confirmer » restent en bas, toujours visibles (barre collée au bas de la fenêtre qui défile)', async () => {
    reponses['apercu-preavis'] = () => ok({ mails: [{ ...ACCUSE, texte: LONG }], sansEmail: [], enGestion: true, dateFin: '2099-01-01', envoiPossible: true });
    await ecran();
    await preparerPreavis([11]);
    await clic(container.querySelector('[data-enregistrer-avec-mails]'));
    const boite = fenetre()!;
    expect(boite.className).toContain('pss-boite');
    expect(boite.lastElementChild?.className).toBe('mis-actions');
    expect([...boite.lastElementChild!.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Revenir', 'Confirmer']);
    const { CSS_PARCOURS } = await import('./ParcoursPreavisSortie');
    expect(CSS_PARCOURS).toContain('.pss-boite .mis-actions{position:sticky;bottom:0;');
    expect(CSS_PARCOURS).not.toContain('max-height:260px');
  });
  it('résultat : chaque mail réellement envoyé garde « Voir le texte du mail » (replié), le texte rendu par le serveur', async () => {
    reponses['enregistrer-preavis'] = () => ok({ dateMax: '2099-01-01' }, { mails: { etat: 'ok', envois: [
      { ...ACCUSE, texte: 'TEXTE ACCUSE ENVOYE', envoye: true, motif: null }, { ...PART, texte: 'TEXTE PARTENAIRES ENVOYE', envoye: true, motif: null }] } });
    await ecran();
    await preparerPreavis([11]);
    await clic(container.querySelector('[data-enregistrer-avec-mails]'));
    await clic(fenetre()!.querySelector('[data-confirmer-parcours]'));
    const details = [...fenetre()!.querySelectorAll('[data-mail-parti] details[data-texte-envoye]')] as HTMLDetailsElement[];
    expect(details.map((d) => [d.open, d.querySelector('summary')?.textContent, d.querySelector('pre')?.textContent]))
      .toEqual([[false, 'Voir le texte du mail', 'TEXTE ACCUSE ENVOYE'], [false, 'Voir le texte du mail', 'TEXTE PARTENAIRES ENVOYE']]);
  });
  it('« Enregistrer » seul : aucun mail, donc aucun texte (inchangé)', async () => {
    await ecran();
    await preparerPreavis([11]);
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    expect(fenetre()!.querySelector('[data-texte-mail], [data-mail-prevu]')).toBeNull();
    expect(fenetre()!.querySelector('[data-aucun-mail-prevu]')).not.toBeNull();
  });
});

describe('🔴🔴 Arno (10/11/2026) — « Modifier le texte » : parties modifiables, parties protégées 🔒, aperçu immédiat, « Revenir au texte d’origine »', () => {
  /** Le « serveur » compose avec le VRAI module (le même code que l'envoi), selon les retouches reçues. */
  const composer = async (corps: Record<string, unknown>) => {
    const { mailsDuPreavis } = await import('../../../../lib/location/mailsPreavisSortie');
    return mailsDuPreavis({ adresse: '4 rue Fictive, 92800 Puteaux', proprietaire: 'DUPONT Jean', enGestion: true, partenaires: ['gestion.criterimmo@gmail.com'],
      locataires: [{ occupationId: 11, nom: 'BERNARD Alice', prenom: null, emails: ['alice@exemple.test'] }, { occupationId: 12, nom: 'BERNARD Paul', prenom: null, emails: ['paul@exemple.test'] }],
      recuLe: HIER, choix: { mode: 'mois', duree: 1 }, expediteur: 'gestion@criterimmo.fr', copropriete: null,
      valideur: { nom: 'Moi', email: 'moi@exemple.test', prenom: 'Arno', nomFamille: 'Test' }, signature: { html: '', texte: 'Service Gestion' },
      retouches: (corps.retouches ?? {}) as never }).mails;
  };
  beforeEach(() => {
    const precedent = global.fetch;
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const corps = JSON.parse(String(init.body)) as Record<string, unknown>;
        if (corps.action === 'apercu-preavis') {
          posts.push({ corps, propre: true });
          return ok({ mails: await composer(corps), sansEmail: [], enGestion: true, dateFin: '2099-01-01', envoiPossible: true });
        }
      }
      return precedent(u, init);
    }) as unknown as typeof fetch;
  });
  const editeur = () => document.querySelector('[data-editeur-texte]');
  const taper = async (el: Element | null, v: string) => {
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, v); (el as HTMLElement).dispatchEvent(new Event('input', { bubbles: true })); });
  };

  it('le bouton sous chaque mail ; l’éditeur ; aperçu ; origine ; « Appliquer » relit le serveur ; « Texte modifié » ; « Confirmer » envoie la retouche', async () => {
    await ecran();
    await preparerPreavis([11, 12]);
    await clic(container.querySelector('[data-enregistrer-avec-mails]'));
    // ① un bouton sous CHAQUE mail à texte fixe (les deux accusés et le mail aux partenaires) ; pas sous la copie interne.
    const boutons = [...fenetre()!.querySelectorAll('[data-modifier-texte]')].map((b) => b.getAttribute('data-modifier-texte'));
    expect(boutons).toEqual(['preavis_locataires', 'preavis_locataires', 'preavis_adhoc']);
    expect(fenetre()!.querySelector('[data-texte-modifie]')).toBeNull();
    await clic(fenetre()!.querySelector('[data-modifier-texte="preavis_locataires"]'));
    // ② les parties : quatre modifiables, les protégées grisées avec un cadenas (objet, fin du bail, pré-visite, provision, mention, signature).
    const e = editeur()!;
    expect([...e.querySelectorAll('[data-partie-modifiable]')].map((x) => x.getAttribute('data-partie-modifiable'))).toEqual(['appel', 'intro', 'conclusion', 'politesse']);
    const proteges = [...e.querySelectorAll('[data-partie-protegee]')];
    expect(proteges.map((x) => x.querySelector('.tmm-libelle')?.textContent)).toEqual(['Objet', 'Fin du bail', 'Pré-état des lieux de sortie (dépôt de garantie)',
      'Provision de 20 % (article 22 de la loi de 1989)', 'Mention de l’expéditeur', 'Signature Gmail']);
    for (const p of proteges) { expect(p.querySelector('.tmm-cadenas')?.textContent).toBe('🔒'); expect(p.querySelector('textarea, input')).toBeNull(); }
    expect((e.querySelector('[data-partie-modifiable="appel"] textarea') as HTMLTextAreaElement).value).toBe('Bonjour {nom du locataire},');
    // ③ l'aperçu se met à jour aussitôt
    await taper(e.querySelector('[data-partie-modifiable="conclusion"] textarea'), 'Merci de votre confiance.');
    expect(e.querySelector('[data-apercu-texte]')?.textContent).toContain('Merci de votre confiance.\n\nNous restons à votre disposition');
    // ④ un repère protégé retiré : refusé à l'écran (le serveur le refuse aussi), « Appliquer » inactif
    await taper(e.querySelector('[data-partie-modifiable="intro"] textarea'), 'Nous accusons réception de votre congé.');
    expect(e.querySelector('[data-refus-texte]')?.textContent).toContain('{adresse}');
    expect((e.querySelector('[data-appliquer-texte]') as HTMLButtonElement).disabled).toBe(true);
    // ⑤ « Revenir au texte d'origine »
    await clic(e.querySelector('[data-texte-origine]'));
    expect(e.querySelector('[data-apercu-texte]')?.textContent?.startsWith('Bonjour Alice BERNARD,\n\nNous accusons réception de votre congé pour le logement situé 4 rue Fictive')).toBe(true);
    expect(e.querySelector('[data-apercu-texte]')?.textContent).not.toContain('Merci de votre confiance.');
    // ⑥ une vraie modification, « Appliquer » : le serveur relit, le récapitulatif dit « Texte modifié » et montre le texte qui partira
    await taper(e.querySelector('[data-partie-modifiable="conclusion"] textarea'), 'Merci de votre confiance.');
    await clic(e.querySelector('[data-appliquer-texte]'));
    expect(editeur()).toBeNull();
    expect(posts.at(-1)!.corps).toMatchObject({ action: 'apercu-preavis', retouches: { preavis_locataires: { conclusion: 'Merci de votre confiance.' } } });
    expect([...fenetre()!.querySelectorAll('[data-texte-modifie]')].map((x) => x.textContent)).toEqual(['Texte modifié', 'Texte modifié']);
    const textes = [...fenetre()!.querySelectorAll('[data-mail-prevu="preavis_locataires"] [data-texte-mail]')].map((x) => x.textContent ?? '');
    expect(textes[0].startsWith('Bonjour Alice BERNARD,')).toBe(true);
    expect(textes[1].startsWith('Bonjour Paul BERNARD,')).toBe(true);
    for (const t of textes.slice(0, 2)) expect(t).toContain('Merci de votre confiance.');
    // ⑦ « Confirmer » : la retouche part avec le préavis
    await clic(fenetre()!.querySelector('[data-confirmer-parcours]'));
    expect(posts.at(-1)!.corps).toMatchObject({ action: 'enregistrer-preavis', envoyerMails: true, retouches: { preavis_locataires: { conclusion: 'Merci de votre confiance.' } } });
  });
});

describe('🔴🔴 Arno (11/11/2026) — « Modifier le texte » s’ouvre VISIBLE sous chaque mail du préavis et de la sortie', () => {
  let defile: Element[] = [];
  beforeEach(async () => {
    defile = [];
    Element.prototype.scrollIntoView = function (this: Element) { defile.push(this); } as never;
    const { mailsDuPreavis, mailsSortieLocataires, mailAdhocSortie } = await import('../../../../lib/location/mailsPreavisSortie');
    const valideur = { nom: 'Moi', email: 'moi@exemple.test', prenom: 'Arno', nomFamille: 'Test' };
    const locs = [{ occupationId: 11, nom: 'BERNARD Alice', prenom: null, emails: ['alice@exemple.test'] }, { occupationId: 12, nom: 'BERNARD Paul', prenom: null, emails: ['paul@exemple.test'] }];
    const precedent = global.fetch;
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const corps = JSON.parse(String(init.body)) as Record<string, unknown>;
        if (corps.action === 'apercu-preavis') {
          return ok({ mails: mailsDuPreavis({ adresse: '4 rue Fictive', proprietaire: 'DUPONT', enGestion: true, partenaires: ['gestion.criterimmo@gmail.com'], locataires: locs,
            recuLe: HIER, choix: { mode: 'mois', duree: 1 }, expediteur: 'gestion@criterimmo.fr', copropriete: null, valideur, signature: { html: '', texte: '' } }).mails,
          sansEmail: [], enGestion: true, dateFin: '2099-01-01', envoiPossible: true });
        }
        if (corps.action === 'apercu-sortie') {
          const departs = mailsSortieLocataires({ adresse: '4 rue Fictive', locataires: locs, dateSortie: HIER, copropriete: null, expediteur: 'gestion@criterimmo.fr', valideur, signature: { html: '', texte: '' } });
          const adhoc = mailAdhocSortie({ adresse: '4 rue Fictive', lotId: 7, type: 'Appartement', etage: '3', porte: 'G', annexes: [], proprietaire: 'DUPONT', vacant: true, restants: [],
            sortants: [{ nom: 'BERNARD Alice', entree: null, sortie: HIER }], auteur: valideur, quand: '2026-11-10T10:00:00Z', enGestion: true, expediteur: 'gestion@criterimmo.fr',
            signature: { html: '', texte: '' }, partenaires: ['gestion.criterimmo@gmail.com'], depart: departs[0] })!;
          return ok({ enGestion: true, mails: [...departs, adhoc] });
        }
      }
      return precedent(u, init);
    }) as unknown as typeof fetch;
  });
  /** Clic réel sur le bouton d'un mail : l'éditeur est DANS la fenêtre du récapitulatif, juste sous ce bouton, la page défile jusqu'à lui. */
  const ouvrirVisible = async (cle: string) => {
    const f = fenetre()!;
    const bouton = f.querySelector(`[data-mail-prevu] [data-modifier-texte="${cle}"]`) as HTMLButtonElement;
    expect(bouton.textContent).toBe('Modifier le texte');
    await clic(bouton);
    const editeur = f.querySelector(`[data-editeur-texte="${cle}"]`);
    expect(editeur, cle).not.toBeNull();
    expect(editeur!.closest('[data-texte-modifiable]')).toBe(bouton.closest('[data-texte-modifiable]'));
    expect(editeur!.closest('.mis-voile')).toBe(f.closest('.mis-voile'));   // la même couche que le récapitulatif, aucune autre
    expect(defile).toContain(editeur);
    expect(bouton.textContent).toBe('Fermer l’éditeur');
    await clic(bouton);
    expect(f.querySelector(`[data-editeur-texte="${cle}"]`)).toBeNull();
  };
  it('préavis : l’accusé de réception et le mail aux partenaires', async () => {
    await ecran();
    await preparerPreavis([11, 12]);
    await clic(container.querySelector('[data-enregistrer-avec-mails]'));
    await ouvrirVisible('preavis_locataires');
    await ouvrirVisible('preavis_adhoc');
  });
  it('sortie : le mail de départ et le mail aux partenaires', async () => {
    await ecran();
    for (const o of [11, 12]) await clic(container.querySelector(`[data-locataire="${o}"]`));
    await clic(container.querySelector('[data-faire-sortir]'));
    await saisir('[data-date-sortie]', HIER);
    await clic(container.querySelector('[data-enregistrer-avec-mails]'));
    await ouvrirVisible('sortie_locataires');
    await ouvrirVisible('sortie_adhoc');
  });
});

// 🔴 Arno (21/11/2026, correction) — « le mois de préavis par défaut doit être 1 mois et pas 3 mois car nos logements sont en zone tendue, donc 1 mois ».
describe('🔴 Arno (21/11/2026) — la durée PROPOSÉE (1 mois) est présélectionnée dès qu’elle est connue ; « 3 mois » reste choisissable ; sans proposition, rien n’est présélectionné', () => {
  /** La lecture du préavis du bail rend `dureeProposee` (elle arrive APRÈS le premier rendu de l'écran, comme en vrai). */
  const proposer = (duree: number | null) => {
    const avant = global.fetch;
    global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      const r = await (avant as (u: string | URL | Request, i?: RequestInit) => Promise<Response>)(u, init);
      if (init?.method === 'POST' || !String(u).includes('preavisBail=')) return r;
      const d = await r.json() as { data: Record<string, unknown> };
      return ok({ ...d.data, dureeProposee: duree, raison: duree === null ? '' : 'logement vide en zone tendue' });
    }) as unknown as typeof fetch;
  };
  const presse = () => [...container.querySelectorAll('.pvs-segment')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);

  it('« 1 mois (proposé) » est enfoncé ; l’enregistrement part avec 1 mois', async () => {
    proposer(1);
    await ecran();
    await preparerPreavis([11, 12]);
    expect(presse()).toEqual(['1 mois (proposé)']);
    expect(container.querySelector('[data-raison]')?.textContent).toBe('Durée proposée : 1 mois (logement vide en zone tendue).');
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    expect(posts.at(-1)?.corps).toMatchObject({ action: 'apercu-preavis', choix: { mode: 'mois', duree: 1 } });
  });

  it('« 3 mois » reste disponible : le choix de l’utilisateur remplace la proposition et part au serveur', async () => {
    proposer(1);
    await ecran();
    await preparerPreavis([11]);
    await clic([...container.querySelectorAll('.pvs-segment')].find((b) => b.textContent === '3 mois') ?? null);
    expect(presse()).toEqual(['3 mois']);
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    expect(posts.at(-1)?.corps).toMatchObject({ action: 'apercu-preavis', choix: { mode: 'mois', duree: 3 } });
  });

  it('aucune durée proposée : rien n’est enfoncé, on le dit, et la saisie reste obligatoire (aucun récapitulatif, rien d’envoyé)', async () => {
    proposer(null);
    await ecran();
    await preparerPreavis([11, 12]);
    expect(presse()).toEqual([]);
    expect(container.querySelector('[data-sans-duree-proposee]')?.textContent).toBe('Aucune durée proposée : choisissez la durée du préavis.');
    await clic(container.querySelector('[data-enregistrer-sans-mail]'));
    expect(container.querySelector('[data-message-parcours]')?.textContent).toBe('Choisissez la durée du préavis');
    expect(fenetre()).toBeNull();
    expect(posts).toEqual([]);
  });
});
