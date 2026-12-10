import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 10/12/2026) `/api/admin/gestion/biens/evenements` — « CRÉER UN ÉVÉNEMENT » DEPUIS LA FICHE DU BIEN, SANS MAIL.
 *
 * Ce que la ROUTE tient : la garde (compte actif, droit « gestion »), l'auteur pris dans la SESSION et jamais dans le corps,
 * des refus qui disent pourquoi (409, 404, 400, 422), et la lecture d'avant (`GET` sans `creation`) inchangée.
 */
const gardeMock = vi.fn();
vi.mock('../../../../../../lib/admin/garde', () => ({ exigerCompteActif: (...a: unknown[]) => gardeMock(...a) }));
vi.mock('../../../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 7, libelle: 'a.jorel@sansvisavis.com' }) }));
const creer = vi.fn();
const contexte = vi.fn();
vi.mock('../../../../../../lib/gestion/evenementSurLeBien', () => ({
  MOTIF_BIEN_INCONNU: 'Ce bien n’existe pas (ou plus) dans l’annuaire.',
  creerEvenementSurLeBien: (...a: unknown[]) => creer(...a),
  contexteCreationSurLeBien: (...a: unknown[]) => contexte(...a),
}));
const evenementsDuBien = vi.fn();
vi.mock('../../../../../../lib/gestion/mongaEtapeRepo', () => ({
  evenementsDuBien: (...a: unknown[]) => evenementsDuBien(...a),
  friseDeLEvenement: async () => [],
}));
vi.mock('../../../../../../lib/gestion/ouvreurEvenementRepo', () => ({
  ouvreursDesEvenements: async () => new Map([[31, { sorte: 'utilisateur', cle: 'u7', nom: 'Arnaud JOREL' }]]),
}));

import { GET, POST } from './route';

const poster = (corps?: unknown) => new Request('http://local/api/admin/gestion/biens/evenements', {
  method: 'POST', ...(corps === undefined ? {} : { body: typeof corps === 'string' ? corps : JSON.stringify(corps) }),
});
const lire = (qs: string) => new Request(`http://local/api/admin/gestion/biens/evenements${qs}`);
const NOUVEAU = { objet: '_TEST fuite', categorie: 'fuite_eau', urgence: null, debutLe: '2026-12-07', closLe: null, note: null };

beforeEach(() => {
  gardeMock.mockReset(); gardeMock.mockResolvedValue(null);
  creer.mockReset(); creer.mockResolvedValue({ ok: true, evenementId: 31, reference: 'GES-2026-000031' });
  contexte.mockReset(); contexte.mockResolvedValue({ cle: '900', libelle: '12 rue _TEST — lot 900', proprietaires: ['_TEST PROPRIETAIRE'], qualifie: true });
  evenementsDuBien.mockReset(); evenementsDuBien.mockResolvedValue([]);
});

describe('🔴 POST — créer un événement sur le bien, sans mail', () => {
  it('exige un compte actif ayant le droit « gestion » ; refusée → rien n’est créé', async () => {
    await POST(poster({ bien: '900', nouveau: NOUVEAU }));
    expect(gardeMock.mock.calls[0][1]).toBe('gestion');
    gardeMock.mockResolvedValue(new Response(null, { status: 403 }));
    creer.mockClear();
    expect((await POST(poster({ bien: '900', nouveau: NOUVEAU }))).status).toBe(403);
    expect(creer).not.toHaveBeenCalled();
  });

  it('🔴🔴 transmet la clé du bien, le formulaire, et l’auteur DE LA SESSION — jamais un auteur envoyé par le navigateur', async () => {
    const res = await POST(poster({
      bien: ' 900 ', nouveau: NOUVEAU,
      auteur: { id: 42, libelle: 'quelqu’un d’autre' }, ouvertPar: 42,   // ignorés : la route ne les lit pas
    }));
    expect(creer.mock.calls[0]).toEqual(['900', NOUVEAU, { id: 7, libelle: 'a.jorel@sansvisavis.com' }]);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, evenementId: 31, reference: 'GES-2026-000031' });
  });

  it('un refus métier → 409 avec la phrase (date de début dans le futur, titre manquant…)', async () => {
    creer.mockResolvedValue({ ok: false, motif: 'La date de début ne peut pas être dans le futur.' });
    const res = await POST(poster({ bien: '900', nouveau: { ...NOUVEAU, debutLe: '2099-01-01' } }));
    expect(res.status).toBe(409);
    expect((await res.json() as { erreur: string }).erreur).toBe('La date de début ne peut pas être dans le futur.');
  });

  it('🔴🔴 (Arno, 10/12/2026) l’intitulé est obligatoire : le refus de la porte est rendu en 409, avec SA phrase ; sans formulaire, la même phrase en 400', async () => {
    const PHRASE = 'Donnez un intitulé à l’événement pour le qualifier.';
    creer.mockResolvedValue({ ok: false, motif: PHRASE });
    const res = await POST(poster({ bien: '900', nouveau: { ...NOUVEAU, objet: '   ' } }));
    expect(res.status).toBe(409);
    expect((await res.json() as { erreur: string }).erreur).toBe(PHRASE);
    /* le titre part tel qu'il a été envoyé : c'est la porte d'écriture qui le juge (et qui le débarrasse de ses espaces) */
    expect((creer.mock.calls[0][1] as { objet: string }).objet).toBe('   ');
    creer.mockClear();
    const sansFormulaire = await POST(poster({ bien: '900' }));
    expect(sansFormulaire.status).toBe(400);
    expect((await sansFormulaire.json() as { erreur: string }).erreur).toBe(PHRASE);
    expect(creer).not.toHaveBeenCalled();
  });

  /**
   * 🔴🔴 (Arno, 10/12/2026, le soir) « Les 4 champs [Titre, Date de début, Catégorie, Urgence] doivent obligatoirement être
   * renseignés pour pouvoir valider l'événement. » La route ne juge rien elle-même : elle rend en 409 le refus de la porte,
   * avec SA phrase — celle que l'écran écrit sous le champ. La porte est éprouvée dans `champsObligatoires.test.ts`.
   */
  it.each([
    ['la date de début est vide', { ...NOUVEAU, urgence: 'haute', debutLe: '' }, 'Indiquez la date de début.'],
    ['la catégorie est restée sur « non précisée »', { ...NOUVEAU, urgence: 'haute', categorie: null }, 'Choisissez une catégorie.'],
    ['l’urgence est restée sur « non précisée »', { ...NOUVEAU, urgence: null }, 'Choisissez un niveau d’urgence.'],
  ])('🔴🔴 %s → 409 avec la phrase du champ, et le formulaire transmis tel quel', async (_quoi, nouveau, phrase) => {
    creer.mockResolvedValue({ ok: false, motif: phrase });
    const res = await POST(poster({ bien: '900', nouveau }));
    expect(res.status).toBe(409);
    expect((await res.json() as { erreur: string }).erreur).toBe(phrase);
    expect(creer.mock.calls[0][1]).toEqual(nouveau);
  });

  it('un bien inconnu → 404', async () => {
    creer.mockResolvedValue({ ok: false, motif: 'Ce bien n’existe pas (ou plus) dans l’annuaire.' });
    expect((await POST(poster({ bien: '12345', nouveau: NOUVEAU }))).status).toBe(404);
  });

  it('sans bien, ou sans formulaire → 400, sans toucher la base ; corps illisible → 422', async () => {
    for (const mauvais of [{ nouveau: NOUVEAU }, { bien: '', nouveau: NOUVEAU }, { bien: 900, nouveau: NOUVEAU }, { bien: '900' }, { bien: '900', nouveau: 'x' }]) {
      expect((await POST(poster(mauvais))).status).toBe(400);
    }
    expect((await POST(poster('pas du json'))).status).toBe(422);
    expect(creer).not.toHaveBeenCalled();
  });

  it('panne → 503, jamais un faux succès', async () => {
    creer.mockRejectedValue(new Error('base indisponible'));
    expect((await POST(poster({ bien: '900', nouveau: NOUVEAU }))).status).toBe(503);
  });
});

describe('🔴 GET ?creation=1 — ce que la fenêtre doit savoir avant d’écrire (lecture seule)', () => {
  it('rend le libellé du bien, ses propriétaires et la sonde de la 268', async () => {
    const res = await GET(lire('?bien=900&creation=1'));
    expect(contexte).toHaveBeenCalledWith('900');
    expect(await res.json()).toEqual({ etat: 'ok', cle: '900', libelle: '12 rue _TEST — lot 900', proprietaires: ['_TEST PROPRIETAIRE'], qualifie: true });
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(evenementsDuBien).not.toHaveBeenCalled();
  });
  it('un bien inconnu → 404', async () => {
    contexte.mockResolvedValue(null);
    expect((await GET(lire('?bien=12345&creation=1'))).status).toBe(404);
  });
});

describe('🔴 NON-RÉGRESSION — la lecture du bloc « Événements » est celle d’avant', () => {
  it('sans « creation » : la liste des événements du bien, avec qui a ouvert chacun', async () => {
    evenementsDuBien.mockResolvedValue([{ id: 31, reference: 'GES-2026-000031', objet: '_TEST fuite', ouvert: true }]);
    const d = await (await GET(lire('?bien=900'))).json() as { etat: string; evenements: Record<string, unknown>[] };
    expect(contexte).not.toHaveBeenCalled();
    expect(d.etat).toBe('ok');
    expect(d.evenements).toHaveLength(1);
    expect(d.evenements[0]).toMatchObject({ id: 31, clos: false, nbEtapes: 0, ouvreur: { sorte: 'utilisateur', nom: 'Arnaud JOREL' } });
  });
  it('sans bien → 400', async () => {
    expect((await GET(lire(''))).status).toBe(400);
  });
});
