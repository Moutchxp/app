// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { HistoriqueComplements } from './HistoriqueComplements';
import { MOT_TEXTE_NON_GARDE, type LigneComplement } from '../../../../lib/location/complement/historiqueBien';

/**
 * 🔴🔴 Arno (14/12/2026) — « l'ensemble des mails envoyés et reçus depuis cette fonction doivent être stockés aussi dans l'historique mail du bien
 * concerné. » Une bande « Complément propriétaire — mails et réponses (N) », repliée par défaut ; chaque ligne datée, Envoyé / Reçu, De / À, l'auteur,
 * les informations, le commentaire du propriétaire, le texte qui se déplie. `fetch` doublé : aucune base.
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement; let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); });

const L = (o: Partial<LigneComplement>): LigneComplement => ({ cle: 'mail-1', demandeId: 301, quand: '2026-12-14T10:19:48.000Z', sens: 'envoye', sorte: 'demande', titre: 'T',
  de: 'Gestion', a: ['proprietaire@exemple.test'], cc: [], remisA: null, par: null, statut: 'envoye', erreur: null, objet: null, texte: null, informations: [], manquantes: [],
  commentaire: null, message: null, pieces: [], ...o });
const LIGNES: LigneComplement[] = [
  L({ cle: 'mail-2699', sorte: 'redemande', titre: 'Redemande au propriétaire (« Redemander »)', remisA: ['a.jorel@sansvisavis.com'], par: 'Arnaud Jorel',
    informations: [{ libelle: 'Identifiant fiscal du bien' }], message: 'Il manque encore les informations listées ci-dessus.' }),
  L({ cle: 'reponse-233', sens: 'recu', sorte: 'reponse', quand: '2026-12-14T10:17:33.000Z', titre: 'Réponse du propriétaire (formulaire sécurisé) — retour partiel',
    de: 'Paul _TEST (formulaire sécurisé)', a: ['Gestion'], statut: 'recu', informations: [{ libelle: 'Surface (m²)', valeur: '19' }],
    manquantes: ['Identifiant fiscal du bien'], commentaire: 'BLA BLA' }),
  L({ cle: 'mail-3000', sorte: 'relance', titre: 'Relance n° 2 au propriétaire', de: 'Gestion <gestion@criterimmo.fr>', objet: 'Rappel — quelques informations à compléter',
    texte: 'Bonjour Monsieur,\n\nIl manque…', statut: 'echec', erreur: 'quota Gmail dépassé', par: 'Relances automatiques' }),
];
const rendre = async (corps: unknown) => {
  global.fetch = vi.fn(async () => ({ json: async () => corps }) as unknown as Response) as unknown as typeof fetch;
  await act(async () => { root.render(createElement(HistoriqueComplements, { lotId: 781 })); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
};

describe('🔴 l’historique du bien : les mails et réponses du complément propriétaire', () => {
  it('la bande, lue par le bien, apparaît avec son compte, repliée', async () => {
    await rendre({ etat: 'ok', lignes: LIGNES });
    expect(String((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0])).toBe('/api/admin/gestion/historique/complements?lot=781');
    const bande = container.querySelector('[data-historique-complements]')!;
    expect(bande.querySelector('button')?.textContent).toBe('▶Complément propriétaire — mails et réponses3');
    expect(bande.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
    expect(bande.querySelector('[data-complement-ligne]')).toBeNull();
  });

  it('dépliée : chaque ligne datée, Envoyé / Reçu, De / À (et à qui la recette l’a remis), l’auteur, les informations, le commentaire, le message', async () => {
    await rendre({ etat: 'ok', lignes: LIGNES });
    act(() => (container.querySelector('[data-historique-complements] button') as HTMLButtonElement).click());
    const r = container.querySelector('[data-complement-ligne="mail-2699"]')!;
    expect(r.querySelector('.hde-titre')?.textContent).toBe('Envoyé Redemande au propriétaire (« Redemander »)');
    expect(r.querySelector('[data-complement-adresses]')?.textContent).toBe('De : Gestion · À : proprietaire@exemple.test · recette : remis à a.jorel@sansvisavis.com · par Arnaud Jorel');
    expect(r.querySelector('[data-complement-informations]')?.textContent).toBe('Informations demandées : Identifiant fiscal du bien');
    expect(r.querySelector('[data-complement-message]')?.textContent).toBe('Message au propriétaire : « Il manque encore les informations listées ci-dessus. »');
    // un mail parti avant la 558 : la ligne dit que son texte n'a pas été conservé (rien n'est inventé)
    expect(r.querySelector('[data-complement-non-garde]')?.textContent).toBe(MOT_TEXTE_NON_GARDE);
    expect(r.querySelector('[data-complement-texte]')).toBeNull();
    const rep = container.querySelector('[data-complement-ligne="reponse-233"]')!;
    expect(rep.classList.contains('hdc-ligne--recue')).toBe(true);
    expect(rep.querySelector('.hde-titre')?.textContent).toBe('Reçu Réponse du propriétaire (formulaire sécurisé) — retour partiel');
    expect(rep.querySelector('[data-complement-adresses]')?.textContent).toBe('De : Paul _TEST (formulaire sécurisé) · À : Gestion');
    expect(rep.querySelector('[data-complement-informations]')?.textContent).toBe('Informations transmises : Surface (m²) : 19');
    expect(rep.querySelector('[data-complement-manquantes]')?.textContent).toBe('Restées sans réponse : Identifiant fiscal du bien');
    expect(rep.querySelector('[data-complement-commentaire]')?.textContent).toBe('Commentaire du propriétaire : « BLA BLA »');
    expect(rep.querySelector('[data-complement-non-garde]')).toBeNull();
  });

  it('un mail gardé : son objet dans le titre, son texte qui se déplie ; un échec le dit, avec son motif', async () => {
    await rendre({ etat: 'ok', lignes: LIGNES });
    act(() => (container.querySelector('[data-historique-complements] button') as HTMLButtonElement).click());
    const r = container.querySelector('[data-complement-ligne="mail-3000"]')!;
    expect(r.querySelector('.hde-titre')?.textContent).toBe('Envoyé Relance n° 2 au propriétaire — « Rappel — quelques informations à compléter » — NON ENVOYÉ');
    expect(r.querySelector('[data-complement-erreur]')?.textContent).toBe('Motif : quota Gmail dépassé');
    expect(r.querySelector('details summary')?.textContent).toBe('Lire le mail');
    expect(r.querySelector('[data-complement-texte]')?.textContent).toBe('Bonjour Monsieur,\n\nIl manque…');
  });

  it('aucune ligne, ou une lecture en échec : pas de bande', async () => {
    await rendre({ etat: 'ok', lignes: [] });
    expect(container.querySelector('[data-historique-complements]')).toBeNull();
    await rendre({ etat: 'erreur' });
    expect(container.querySelector('[data-historique-complements]')).toBeNull();
  });
});

/* 🔴🔴 (Arno, 15/12/2026) « Date d'AGO modifiée par le propriétaire » : dans l'historique du bien aussi, la même mention et les deux boutons ; tranchée, qui, quand */
describe('🔴🔴 (Arno, 15/12/2026) une date d’AGO modifiée par le propriétaire, dans l’historique du bien', () => {
  const ECART = { cle: 'agoDerniere', libelle: 'Dernière AGO', enregistree: '2026-06-12', saisie: '2026-06-15', decision: null, decideLe: null, decidePar: null };
  const REPONSE = L({ cle: 'reponse-400', sens: 'recu', sorte: 'reponse', demandeId: 77, titre: 'Réponse du propriétaire (formulaire sécurisé) — retour partiel', statut: 'recu',
    informations: [{ libelle: 'Dernière AGO', valeur: '15/06/2026' }], ecarts: [ECART] });
  const ouvrir = async () => { await act(async () => { (container.querySelector('[data-historique-complements] button') as HTMLElement).click(); }); };

  it('repliée, la bande le dit déjà ; dépliée : la mention en rouge sur la réponse, et ses deux boutons qui tranchent (puis la bande se relit)', async () => {
    const posts: unknown[] = [];
    await rendre({ etat: 'ok', lignes: [REPONSE] });
    expect(container.querySelector('[data-complement-ecarts-attente]')?.textContent).toBe('Date d’AGO modifiée par le propriétaire');
    await ouvrir();
    const e = container.querySelector('[data-complement-ecart="agoDerniere"]') as HTMLElement;
    expect(e.className).toBe('hde-message hdc-ecart hdc-ecart--attente');
    expect(e.querySelector('.hdc-ecart-texte')?.textContent).toBe('⚠ Dernière AGO — Date d’AGO modifiée par le propriétaire : enregistrée 12/06/2026, saisie 15/06/2026');
    expect([...e.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Confirmer la nouvelle date', 'Ignorer']);
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push([String(url), JSON.parse(String(init.body))]); return { json: async () => ({ etat: 'ok' }) } as unknown as Response; }
      return { json: async () => ({ etat: 'ok', lignes: [{ ...REPONSE, ecarts: [{ ...ECART, decision: 'confirmee', decideLe: '2026-12-15T10:00:00.000Z', decidePar: 'Arnaud Jorel' }] }] }) } as unknown as Response;
    }) as unknown as typeof fetch;
    await act(async () => { (e.querySelector('[data-complement-ecart-confirmer="agoDerniere"]') as HTMLElement).click(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(posts).toEqual([['/api/admin/location/complement', { action: 'ecart', demandeId: 77, cle: 'agoDerniere', decision: 'confirmer' }]]);
    const apres = container.querySelector('[data-complement-ecart="agoDerniere"]') as HTMLElement;
    expect([apres.dataset.complementEcartDecision, apres.querySelectorAll('button').length]).toEqual(['confirmee', 0]);
    expect(apres.querySelector('[data-complement-ecart-tranche]')?.textContent)
      .toBe('Nouvelle date confirmée le 15/12/2026 à 11h00 par Arnaud Jorel : le 15/06/2026 remplace le 12/06/2026 (l’ancienne date reste dans l’historique des AG)');
    expect(container.querySelector('[data-complement-ecarts-attente]')).toBeNull();
  });

  it('un refus du serveur est DIT (rien n’est modifié)', async () => {
    await rendre({ etat: 'ok', lignes: [REPONSE] });
    await ouvrir();
    global.fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => ({ json: async () => (init?.method === 'POST'
      ? { etat: 'refus', motif: 'Aucune date d’AGO à trancher pour cette information (déjà tranchée ?) : rechargez la page.' } : { etat: 'ok', lignes: [REPONSE] }) }) as unknown as Response) as unknown as typeof fetch;
    await act(async () => { (container.querySelector('[data-complement-ecart-ignorer="agoDerniere"]') as HTMLElement).click(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(container.querySelector('[data-complement-refus]')?.textContent).toBe('Aucune date d’AGO à trancher pour cette information (déjà tranchée ?) : rechargez la page.');
  });
});

/* 🔴🔴 (Arno, 15/12/2026) « Mode Manuel : rien ne part à la réception ; sur l'écran Compléments et dans l'historique du bien, bouton « Envoyer le décompte aux
   destinataires ». » */
describe('🔴🔴 (Arno, 15/12/2026) le décompte à envoyer, dans l’historique du bien', () => {
  const REPONSE = L({ cle: 'reponse-401', sens: 'recu', sorte: 'reponse', demandeId: 78, titre: 'Réponse du propriétaire (formulaire sécurisé) — retour complet', statut: 'recu',
    informations: [{ libelle: 'Décompte : date de l’AGO qui l’a validé', valeur: '12/06/2026' }], pieces: [{ nom: '_TEST décompte 2025.pdf', taille: 412000 }] });
  const ouvrir = async () => { await act(async () => { (container.querySelector('[data-historique-complements] button') as HTMLElement).click(); }); };
  it('un décompte pas encore parvenu à un destinataire : « Envoyer le décompte aux destinataires » sur la réponse, son geste, puis la bande se relit', async () => {
    const posts: unknown[] = [];
    await rendre({ etat: 'ok', lignes: [{ ...REPONSE, decompteAEnvoyer: true }] });
    await ouvrir();
    const b = container.querySelector('[data-complement-ligne="reponse-401"] [data-complement-envoyer-decompte]') as HTMLButtonElement;
    expect(b.textContent).toBe('Envoyer le décompte aux destinataires');
    global.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push([String(url), JSON.parse(String(init.body))]); return { json: async () => ({ etat: 'ok' }) } as unknown as Response; }
      return { json: async () => ({ etat: 'ok', lignes: [REPONSE] }) } as unknown as Response;
    }) as unknown as typeof fetch;
    await act(async () => { b.click(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    // 🔴🔴 (Arno, 17/12/2026) comme le module : une clé PAR CLIC dans le corps (le serveur ne refait jamais un geste dont il a la clé)
    expect(posts).toEqual([['/api/admin/location/complement', { action: 'envoi_decompte', demandeId: 78, cleIdempotence: expect.stringMatching(/^complement-envoi_decompte-/) }]]);
    expect(container.querySelector('[data-complement-envoyer-decompte]')).toBeNull();
  });
  it('🔴🔴 (Arno, 17/12/2026, « même reprise automatique » que le module) le serveur pas atteint : « Envoi en attente — il partira automatiquement », le MÊME corps repart (même clé), puis la bande se relit', async () => {
    vi.useFakeTimers();
    try {
      const posts: string[] = []; let coupe = true; const bloc = vi.fn();
      global.fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        if (init?.method === 'POST') { posts.push(String(init.body)); if (coupe) throw new TypeError('Failed to fetch'); return { json: async () => ({ etat: 'ok' }) } as unknown as Response; }
        return { json: async () => ({ etat: 'ok', lignes: [coupe ? { ...REPONSE, decompteAEnvoyer: true } : REPONSE] }) } as unknown as Response;
      }) as unknown as typeof fetch;
      const calmer = async (): Promise<void> => { await act(async () => { await vi.advanceTimersByTimeAsync(20); for (let i = 0; i < 6; i++) await Promise.resolve(); }); };
      await act(async () => { root.render(createElement(HistoriqueComplements, { lotId: 781, onModifie: bloc })); });
      await calmer();
      await ouvrir();
      await act(async () => { (container.querySelector('[data-complement-envoyer-decompte]') as HTMLButtonElement).click(); });
      await calmer();
      expect(posts).toHaveLength(1);
      expect(container.querySelector('[data-geste-attente]')?.textContent).toContain('Envoi en attente — il partira automatiquement.');
      // 5 s plus tard : le serveur est revenu — le MÊME corps (la même clé), une seule fois
      coupe = false;
      await act(async () => { await vi.advanceTimersByTimeAsync(5100); }); await calmer();
      expect(posts).toHaveLength(2);
      expect(posts[1]).toBe(posts[0]);
      expect(container.querySelector('[data-geste-attente]')).toBeNull();
      expect(container.querySelector('[data-complement-envoyer-decompte]')).toBeNull();
      // le bloc « Suivis et historiques » est prévenu (son alerte repliée suit)
      expect(bloc).toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it('déjà parvenu à chacun (ou pas de décompte) : aucun bouton', async () => {
    await rendre({ etat: 'ok', lignes: [REPONSE] });
    await ouvrir();
    expect(container.querySelector('[data-complement-envoyer-decompte]')).toBeNull();
  });
});
