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
