// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CarteModelesSuivi, type EnvoiDesModeles } from './ModelesSuivi';
import { reglagesParDefaut } from '../../../../lib/suivis/reglagesSuivis';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) LA CARTE « MODÈLES DE MAIL DU SUIVI » — les modèles du suivi, repliés, leurs badges ; Lire (l'aperçu sur un cas réel) ; Modifier
 * (l'avertissement des variantes, les champs de fusion insérés d'un clic, à liseré) ; Supprimer un modèle utilisé : le remplaçant est exigé dans la même
 * fenêtre. Vrai composant, route simulée : rien n'est écrit. ══
 */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let posts: Record<string, unknown>[];
let container: HTMLDivElement; let root: Root;
const modele = (cle: string, nom: string, badges: string[], o: Record<string, unknown> = {}) => ({ cle, nom, reserve: 'rappel', libelleReserve: 'Rappels — date non dépassée', origine: 'systeme', pour: 'locataire',
  modifie: false, badges, gabarit: { objet: `Objet {adresse_bien}`, corps: 'Avant le {date_echeance}.' }, apercu: { objet: 'Objet 5 rue _TEST', texte: 'Avant le 20/05/2027.' }, versions: [], ...o });
beforeEach(() => {
  posts = [];
  global.fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { const c = JSON.parse(String(init.body)) as Record<string, unknown>; posts.push(c); return { ok: true, status: 200, json: async () => ({ etat: 'ok', cle: 'perso_7' }) } as unknown as Response; }
    return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { disponible: true, cas: '_TEST Martin — 5 rue _TEST', menu: ['rappel', 'relance', 'demande'],
      champs: [{ cle: 'adresse_bien', libelle: 'Adresse du bien' }, { cle: 'date_echeance', libelle: 'Date d’échéance' }],
      modeles: [modele('rappel', 'Rappel — attestation d’assurance habitation', ['Premier mail', 'Relance', 'Envoi manuel']), modele('relance', 'Relance — attestation à transmettre', ['Envoi manuel'])] } }) } as unknown as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }); };
const monter = async () => { await act(async () => { root.render(createElement(CarteModelesSuivi, { cle: 'assurance_locataire', onModifie: () => undefined })); }); await calmer(); };
const action = (cle: string, a: string) => container.querySelector(`[data-modele="${cle}"] [data-modele-action="${a}"]`) as HTMLButtonElement;

describe('🔴🔴 la carte des modèles', () => {
  it('les modèles du suivi, repliés, avec leurs badges ; quatre actions chacun ; « + Ajouter un modèle »', async () => {
    await monter();
    expect([...container.querySelectorAll('[data-modele]')].map((x) => x.getAttribute('data-modele'))).toEqual(['rappel', 'relance']);
    expect([...container.querySelectorAll('[data-modele="rappel"] [data-badge]')].map((b) => b.textContent)).toEqual(['Premier mail', 'Relance', 'Envoi manuel']);
    expect([...container.querySelectorAll('[data-modele="relance"] [data-modele-action]')].map((b) => b.textContent)).toEqual(['Lire', 'Modifier', 'Dupliquer', 'Supprimer']);
    expect(container.querySelector('[data-modele-lecture]')).toBeNull();
    expect(container.querySelector('[data-modele-ajouter]')).not.toBeNull();
  });
  it('Lire : l’aperçu rempli sur le cas réel', async () => {
    await monter();
    await act(async () => { action('rappel', 'lire').click(); });
    expect(container.querySelector('[data-modele-lecture="rappel"]')?.textContent).toContain('Objet 5 rue _TEST');
    expect(container.textContent).toContain('_TEST Martin — 5 rue _TEST');
  });
  it('Modifier un modèle d’origine : l’avertissement des variantes ; objet et corps à liseré ; un champ de fusion s’insère d’un clic ; Enregistrer envoie le texte', async () => {
    await monter();
    await act(async () => { action('relance', 'modifier').click(); });
    expect(container.querySelector('[data-avertissement-variantes]')?.textContent).toContain('Revenir au texte d’origine');
    const corps = container.querySelector('[data-modele-champ="corps"]') as HTMLTextAreaElement;
    expect(corps.classList.contains('pls-saisie')).toBe(true);
    expect((container.querySelector('[data-modele-champ="objet"]') as HTMLInputElement).classList.contains('pls-saisie')).toBe(true);
    await act(async () => { corps.focus(); corps.setSelectionRange(corps.value.length, corps.value.length); (container.querySelector('[data-champ-fusion="adresse_bien"]') as HTMLButtonElement).click(); });
    expect((container.querySelector('[data-modele-champ="corps"]') as HTMLTextAreaElement).value).toBe('Avant le {date_echeance}.{adresse_bien}');
    await act(async () => { (container.querySelector('[data-modele-enregistrer]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ suivi: 'assurance_locataire', action: 'modele-enregistrer', cle: 'relance', nom: 'Relance — attestation à transmettre', reserve: 'rappel', pour: 'locataire', objet: 'Objet {adresse_bien}', corps: 'Avant le {date_echeance}.{adresse_bien}' }]);
    expect(document.querySelector('[data-fermer-modele]')).not.toBeNull(); // la confirmation visuelle
  });
  it('🔴 Supprimer un modèle UTILISÉ : pas de « Supprimer » tant qu’aucun remplaçant n’est choisi ; rien n’est envoyé', async () => {
    await monter();
    await act(async () => { action('rappel', 'supprimer').click(); });
    expect(document.querySelector('[data-remplacement-modele]')).not.toBeNull();
    expect(document.querySelector('[data-confirmer-suppression-modele]')).toBeNull();
    expect(posts).toEqual([]);
  });
  it('Supprimer un modèle non utilisé : la confirmation, puis l’envoi (suppression logique dite dans la fenêtre)', async () => {
    await monter();
    await act(async () => { action('relance', 'supprimer').click(); });
    expect(document.body.textContent).toContain('l’historique des mails déjà envoyés et le journal des passages le nommeront toujours');
    await act(async () => { (document.querySelector('[data-confirmer-suppression-modele]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts).toEqual([{ suivi: 'assurance_locataire', action: 'modele-supprimer', cle: 'relance' }]);
  });
  it('+ Ajouter un modèle : nom, catégorie, objet, corps, champs de fusion — tous à liseré', async () => {
    await monter();
    await act(async () => { (container.querySelector('[data-modele-ajouter]') as HTMLButtonElement).click(); });
    const f = container.querySelector('[data-modele-edition="nouveau"]')!;
    expect(f.querySelector('[data-modele-champ="nom"]')?.classList.contains('pls-saisie')).toBe(true);
    expect(f.querySelector('[data-modele-champ="reserve"]')?.classList.contains('pls-saisie')).toBe(true);
    expect(f.querySelector('[data-avertissement-variantes]')).toBeNull();
    expect(f.querySelectorAll('[data-champ-fusion]')).toHaveLength(2);
  });
});

describe('🔴🔴 (Arno, 03/12/2026) le code couleur de la carte', () => {
  const monterAvec = async (cle: 'entretiens' | 'assurance_locataire', modeles: unknown[]) => {
    global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data: { disponible: true, cas: 'x', menu: [], champs: [], modeles } }) })) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(CarteModelesSuivi, { cle, onModifie: () => undefined })); }); await calmer();
  };
  it('la TRAME du destinataire et son étiquette ; la PASTILLE de catégorie à la couleur du bandeau ; les badges gardés à leur place', async () => {
    await monterAvec('entretiens', [modele('p_depasse', 'Entretien dépassé — urgence (propriétaire)', ['Envoi manuel'], { pour: 'proprietaire', reserve: 'urgence' }),
      modele('rappel', 'Rappel d’entretien', ['Premier mail', 'Relance', 'Envoi manuel'])]);
    const loc = container.querySelector('[data-modele="rappel"]')!; const pro = container.querySelector('[data-modele="p_depasse"]')!;
    expect(loc.className).toContain('pls-modele--locataire'); expect(pro.className).toContain('pls-modele--proprietaire');
    expect(loc.querySelector('[data-etiquette-destinataire]')?.textContent).toBe('Locataire');
    expect(pro.querySelector('[data-etiquette-destinataire]')?.textContent).toBe('Propriétaire');
    const p = pro.querySelector('[data-pastille-categorie="urgence"]') as HTMLElement;
    expect(p.textContent).toBe('Après date anniversaire');
    expect(p.style.background).toBe('var(--color-svv-vgp-alerte-accent)'); // le bandeau « Entretien dépassé » (teinte « alerte »)
    expect((loc.querySelector('[data-pastille-categorie="rappel"]') as HTMLElement).style.background).toBe('var(--color-svv-vgp-urgence-accent)'); // le bandeau « Alerte »
    expect([...loc.querySelectorAll('[data-badge]')].map((b) => b.textContent)).toEqual(['Premier mail', 'Relance', 'Envoi manuel']);
  });
  it('le TRI : le Locataire d’abord, puis le Propriétaire ; par catégorie dans l’ordre chronologique ; la légende sur une ligne', async () => {
    await monterAvec('entretiens', [modele('p_demande', 'Demande au propriétaire', [], { pour: 'proprietaire', reserve: 'demande' }), modele('appel_echange', 'Suite à appel — échange', [], { reserve: 'appel' }),
      modele('depasse', 'Entretien dépassé — urgence', [], { reserve: 'urgence' }), modele('rappel', 'Rappel d’entretien', [])]);
    expect([...container.querySelectorAll('[data-modele]')].map((x) => x.getAttribute('data-modele'))).toEqual(['rappel', 'depasse', 'appel_echange', 'p_demande']);
    const l = container.querySelector('[data-legende-modeles]')!;
    expect([...l.querySelectorAll('[data-legende-destinataire]')].map((x) => x.textContent)).toEqual(['trame verte = Locataire', 'trame rouge = Propriétaire']);
    expect([...l.querySelectorAll('[data-pastille-categorie]')].map((x) => x.textContent)).toEqual(['Demande initiale', 'Avant date anniversaire', 'Après date anniversaire', 'Suite à un appel']);
  });
  it('Ajouter (Entretiens) : le destinataire est OBLIGATOIRE — sans lui, rien n’est envoyé', async () => {
    await monterAvec('entretiens', []);
    await act(async () => { (container.querySelector('[data-modele-ajouter]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-modele-champ="pour"]')?.textContent).toContain('— choisir —');
    const f = vi.mocked(global.fetch); f.mockClear();
    await act(async () => { (container.querySelector('[data-modele-enregistrer]') as HTMLButtonElement).click(); }); await calmer();
    expect(container.querySelector('[data-motif-modele]')?.textContent).toBe('Choisissez le destinataire du modèle : Locataire ou Propriétaire.');
    expect(f.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toEqual([]);
  });
  it('Ajouter (Assurance locataire) : le destinataire est déjà posé — le seul possible, le locataire', async () => {
    await monterAvec('assurance_locataire', []);
    await act(async () => { (container.querySelector('[data-modele-ajouter]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-modele-champ="pour"]')?.textContent).toContain('Locataire');
  });
});

describe('🔴🔴 (Arno, 03/12/2026) les badges d’envoi : sur la PREMIÈRE ligne, regroupés à DROITE', () => {
  it('la tête : à gauche l’étiquette, la pastille, le nom (tronqué, texte complet au survol) ; à droite les badges, jamais repliés ; les boutons dessous', async () => {
    await monter();
    const tete = container.querySelector('[data-modele="rappel"] [data-modele-tete]')!;
    const enfants = [...tete.children].map((x) => x.className);
    expect(enfants).toEqual(['pls-modele-gauche', 'pls-badges']);
    expect([...tete.querySelectorAll('[data-badges-envoi] [data-badge]')].map((b) => b.textContent)).toEqual(['Premier mail', 'Relance', 'Envoi manuel']);
    expect(tete.querySelector('.pls-modele-nom')?.getAttribute('title')).toBe('Rappel — attestation d’assurance habitation');
    expect(tete.nextElementSibling?.className).toBe('pls-modele-actions');
    const css = (await import('./ModelesSuivi')).CSS_MODELES;
    expect(css).toContain('.pls-badges{display:flex;flex-wrap:nowrap;gap:4px;flex:0 0 auto;margin-left:auto;justify-content:flex-end}');
    expect(css).toContain('.pls-modele-nom{min-width:0;flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}');
  });
});

describe('🔴🔴 (Arno, 04/12/2026) « Envoi auto » / « Envoi manuel » À JOUR INSTANTANÉMENT, sans relecture', () => {
  const A = reglagesParDefaut('assurance_locataire');
  const etat = (premier: boolean, relances: boolean, chaines = A.chaines) => ({ premier, relances, modelePremier: A.modelePremier, chaines });
  const rendre = async (envoi: EnvoiDesModeles) => { await act(async () => { root.render(createElement(CarteModelesSuivi, { cle: 'assurance_locataire', onModifie: () => undefined, envoi })); }); await calmer(); };
  const badges = (cle: string) => [...container.querySelectorAll(`[data-modele="${cle}"] [data-badge]`)].map((b) => b.textContent);
  it('un interrupteur basculé : le badge change aussitôt ; la chaîne modifiée (non enregistrée) : « (non enregistré) » ; aucune relecture du serveur', async () => {
    await rendre({ courant: etat(false, false), enregistre: etat(false, false) });
    const lectures = (global.fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    expect([badges('rappel'), badges('relance')]).toEqual([['Premier mail', 'Envoi manuel'], ['Relance', 'Envoi manuel']]);
    // ① activé (enregistré aussitôt par la confirmation de la carte 1)
    await rendre({ courant: etat(true, false), enregistre: etat(true, false) });
    expect([badges('rappel'), badges('relance')]).toEqual([['Premier mail', 'Envoi auto'], ['Relance', 'Envoi manuel']]);
    expect(container.querySelector('[data-modele="rappel"] [data-badge="Envoi auto"]')?.classList.contains('pls-badge--auto')).toBe(true);
    // ② activé
    await rendre({ courant: etat(true, true), enregistre: etat(true, true) });
    expect(badges('relance')).toEqual(['Relance', 'Envoi auto']);
    // la relance retirée de la chaîne, PAS ENCORE ENREGISTRÉE
    const ch = A.chaines[0];
    await rendre({ courant: etat(true, true, [{ ...ch, etapes: [ch.etapes[0], ch.etapes[2]] }]), enregistre: etat(true, true) });
    expect(badges('relance')).toEqual(['Envoi manuel (non enregistré)']);
    expect(container.querySelector('[data-modele="relance"] [data-badge="Envoi manuel"]')?.hasAttribute('data-non-enregistre')).toBe(true);
    expect((global.fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(lectures);
  });
});


describe('🔴🔴 (Arno, 04/12/2026) la catégorie d’un modèle d’ORIGINE se change', () => {
  const poser = vi.fn();
  const monterChaine = async (cle: 'assurance_locataire' | 'entretiens' = 'assurance_locataire', modeles?: unknown[]) => {
    poser.mockClear();
    if (modeles !== undefined) {
      global.fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
        if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return { ok: true, status: 200, json: async () => ({ etat: 'ok', cle: 'x' }) } as unknown as Response; }
        return { ok: true, status: 200, json: async () => ({ etat: 'ok', data: { disponible: true, cas: 'x', menu: [], champs: [], modeles } }) } as unknown as Response;
      }) as unknown as typeof fetch;
    }
    await act(async () => { root.render(createElement(CarteModelesSuivi, { cle, onModifie: () => undefined,
      chaine: { ordre: [], peut: () => false, deplacer: () => undefined, apercu: { poser, phrase: 'Aperçu (non enregistré) : ce modèle sort de la chaîne de relances (envoi manuel uniquement).' } } })); });
    await calmer();
  };
  it('Modifier : la catégorie est proposée ; changée, l’aperçu de la chaîne est demandé et dit dans la fenêtre ; « Enregistrer » envoie la nouvelle catégorie', async () => {
    await monterChaine();
    await act(async () => { action('relance', 'modifier').click(); });
    const liste = container.querySelector('[data-modele-edition="relance"] [data-modele-champ="reserve"]') as HTMLButtonElement;
    expect([liste.getAttribute('data-valeur'), liste.disabled]).toEqual(['rappel', false]);
    expect(container.querySelector('[data-apercu-categorie]')).toBeNull();
    await act(async () => { liste.click(); }); await calmer();
    await act(async () => { (container.querySelector('[data-option="appel"]') as HTMLElement).click(); }); await calmer();
    expect(poser).toHaveBeenLastCalledWith({ cle: 'relance', reserve: 'appel' });
    expect(container.querySelector('[data-apercu-categorie]')?.textContent).toContain('sort de la chaîne de relances');
    await act(async () => { (container.querySelector('[data-modele-enregistrer]') as HTMLButtonElement).click(); }); await calmer();
    expect(posts.at(-1)).toMatchObject({ action: 'modele-enregistrer', cle: 'relance', reserve: 'appel' });
    expect(document.querySelector('[data-fermer-modele]')?.closest('[role="dialog"], body')?.textContent).toContain('Avant date anniversaire → Suite à un appel');
  });
  it('« Annuler » : plus d’aperçu (la chaîne réelle revient)', async () => {
    await monterChaine();
    await act(async () => { action('relance', 'modifier').click(); });
    await act(async () => { (container.querySelector('[data-modele-champ="reserve"]') as HTMLButtonElement).click(); }); await calmer();
    await act(async () => { (container.querySelector('[data-option="urgence"]') as HTMLElement).click(); }); await calmer();
    await act(async () => { (container.querySelector('[data-modele-annuler]') as HTMLButtonElement).click(); }); await calmer();
    expect(poser).toHaveBeenLastCalledWith(null);
  });
  it('🔴 le PREMIER MAIL : catégorie grisée, avec la raison ; son texte reste modifiable', async () => {
    await monterChaine();
    await act(async () => { action('rappel', 'modifier').click(); });
    expect((container.querySelector('[data-modele-edition="rappel"] [data-modele-champ="reserve"]') as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector('[data-categorie-verrouillee]')?.textContent).toContain('premier mail du suivi : sa catégorie ne change pas tant qu’il l’est');
    expect((container.querySelector('[data-modele-champ="corps"]') as HTMLTextAreaElement).disabled).toBe(false);
  });
  it('« Revenir au texte d’origine » : proposé dès que la catégorie diffère de celle d’origine ; la fenêtre dit qu’elle revient aussi', async () => {
    await monterChaine('assurance_locataire', [modele('appel_echange', 'Suite à un appel — échange', ['Relance', 'Envoi manuel'], { reserve: 'rappel', reserveOrigine: 'appel' })]);
    await act(async () => { action('appel_echange', 'modifier').click(); });
    await act(async () => { (container.querySelector('[data-modele-revenir]') as HTMLButtonElement).click(); });
    expect(document.body.textContent).toContain('Il retrouve aussi sa catégorie d’origine, « Suite à un appel » (au lieu de « Avant date anniversaire ») : il sort de la chaîne de relances.');
  });
  it('Entretiens : la fenêtre dit que la version jumelle change de catégorie avec lui', async () => {
    await monterChaine('entretiens', [modele('relance', 'Relance — entretien à prévoir', ['Relance', 'Envoi manuel'])]);
    await act(async () => { action('relance', 'modifier').click(); });
    expect(container.querySelector('[data-categorie-jumelle]')?.textContent).toContain('Sa version propriétaire change de catégorie avec lui');
  });
});

describe('🔴🔴 (Arno, 04/12/2026) la bibliothèque de la Taxe foncière : « Avant l’échéance » / « Après l’échéance »', () => {
  const monterTf = async (cle: 'taxe_fonciere' | 'assurance_locataire') => {
    global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ etat: 'ok', data: { disponible: true, cas: 'x', menu: [], champs: [],
      modeles: [modele('p_rappel', 'Relance — taxe foncière', ['Relance', 'Envoi manuel'], { pour: 'proprietaire' }), modele('p_depasse', 'Relance — avis toujours attendu', ['Relance', 'Envoi manuel'], { pour: 'proprietaire', reserve: 'urgence' })] } }) })) as unknown as typeof fetch;
    await act(async () => { root.render(createElement(CarteModelesSuivi, { cle, onModifie: () => undefined })); }); await calmer();
  };
  it('les pastilles des modèles et la légende ; la liste des catégories de la fenêtre « Modifier » ; les autres suivis : « date anniversaire »', async () => {
    await monterTf('taxe_fonciere');
    expect([...container.querySelectorAll('[data-modele] [data-pastille-categorie]')].map((x) => x.textContent)).toEqual(['Avant l’échéance', 'Après l’échéance']);
    expect([...container.querySelectorAll('[data-legende-modeles] [data-pastille-categorie]')].map((x) => x.textContent)).toEqual(['Avant l’échéance', 'Après l’échéance']);
    expect(container.querySelector('[data-pastille-categorie="rappel"]')).not.toBeNull(); // l'identifiant ne change pas
    await act(async () => { (container.querySelector('[data-modele="p_rappel"] [data-modele-action="modifier"]') as HTMLButtonElement).click(); });
    await act(async () => { (container.querySelector('[data-modele-champ="reserve"]') as HTMLButtonElement).click(); }); await calmer();
    expect([...container.querySelectorAll('[data-option]')].map((x) => x.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('Avant l’échéance'), expect.stringContaining('Après l’échéance')]));
    act(() => { root.unmount(); }); root = createRoot(container);
    await monterTf('assurance_locataire');
    expect([...container.querySelectorAll('[data-modele] [data-pastille-categorie]')].map((x) => x.textContent)).toEqual(['Avant date anniversaire', 'Après date anniversaire']);
  });
});

/* ══ 🔴 (Arno, 06/12/2026) — le défilement vers le nouveau modèle : minuteur annulé au démontage, élément vérifié (cause de l'erreur « scrollIntoView is not a
   function » levée APRÈS la fin d'un test de ParametresSuivis.test.tsx). Comportement à l'écran inchangé. ══ */
describe('🔴 « + Nouveau modèle de relance » : le défilement différé', () => {
  it('composant monté : défile vers le formulaire « nouveau » après 50 ms', async () => {
    const { EVENEMENT_NOUVEAU_MODELE } = await import('./ChainesRelances');
    const defiler = vi.fn();
    (Element.prototype as unknown as { scrollIntoView: unknown }).scrollIntoView = defiler;
    try {
      await monter();
      vi.useFakeTimers();
      await act(async () => { window.dispatchEvent(new CustomEvent(EVENEMENT_NOUVEAU_MODELE, { detail: { reserve: 'rappel', pour: 'locataire' } })); });
      expect(container.querySelector('[data-modele-edition="nouveau"]')).not.toBeNull();
      expect(defiler).not.toHaveBeenCalled();
      await act(async () => { vi.advanceTimersByTime(50); });
      expect(defiler).toHaveBeenCalledWith({ block: 'center' });
    } finally { vi.useRealTimers(); delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView; }
  });
  it('démonté avant les 50 ms : le minuteur est annulé, aucune erreur, aucun défilement', async () => {
    const { EVENEMENT_NOUVEAU_MODELE } = await import('./ChainesRelances');
    const defiler = vi.fn();
    (Element.prototype as unknown as { scrollIntoView: unknown }).scrollIntoView = defiler;
    try {
      await monter();
      vi.useFakeTimers();
      await act(async () => { window.dispatchEvent(new CustomEvent(EVENEMENT_NOUVEAU_MODELE, { detail: { reserve: 'rappel', pour: 'locataire' } })); });
      act(() => { root.unmount(); });
      root = createRoot(container); // l'afterEach démonte à nouveau
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(100);
      expect(defiler).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView; }
  });
  it('sans scrollIntoView (environnement qui ne l’a pas) : aucune erreur', async () => {
    const { EVENEMENT_NOUVEAU_MODELE } = await import('./ChainesRelances');
    await monter();
    vi.useFakeTimers();
    try {
      await act(async () => { window.dispatchEvent(new CustomEvent(EVENEMENT_NOUVEAU_MODELE, { detail: { reserve: 'rappel', pour: 'locataire' } })); });
      expect(() => vi.advanceTimersByTime(50)).not.toThrow();
    } finally { vi.useRealTimers(); }
  });
});
