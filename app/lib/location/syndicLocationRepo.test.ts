import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 29/11/2026, 14h48, point 3) « Même fonction serveur, une seule base » : un contact du syndic ajouté depuis « Nouveau bien » / « Modifier le
 * bien » ou depuis le détail du syndic « déjà connu » (Location) est créé par LA fonction de la fiche copropriété (`creerContactSyndic`) — le contrôle de
 * doublon d'e-mail compris. Base simulée.
 */
const h = vi.hoisted(() => ({ creations: [] as { o: Record<string, unknown>; c: Record<string, unknown> }[], issue: { etat: 'ok', id: 90 } as Record<string, unknown>,
  enregistrerSyndic: 0, affectations: [] as unknown[][] }));
vi.mock('../db/client', () => ({ query: vi.fn(async () => ({ rows: [] })), withTransaction: async (fn: (q: unknown) => Promise<unknown>) => fn(vi.fn()) }));
vi.mock('../gestion/contactsSyndicCoproRepo', async (orig) => ({
  ...(await orig<typeof import('../gestion/contactsSyndicCoproRepo')>()),
  nomDuSyndic: async () => '_TEST SYNDIC',
  creerContactSyndic: async (_q: unknown, o: Record<string, unknown>, c: Record<string, unknown>) => { h.creations.push({ o, c }); return h.issue; },
}));
vi.mock('../gestion/doublonSyndicRepo', () => ({
  rattacherBienAuSyndic: async () => ({ ok: true }), syndicsConnusPourAdresse: async () => [],
  affecterContact: async (...a: unknown[]) => { h.affectations.push(a.slice(0, 3)); return { ok: true }; },
}));
vi.mock('../gestion/syndicRepo', () => ({
  enregistrerSyndic: async () => { h.enregistrerSyndic += 1; return { ok: true }; },
  ficheSyndic: async () => ({ id: 41, nom: '_TEST SYNDIC', contacts: [], coproprietes: [{ id: 7, cle: (await import('../gestion/syndics')).cleImmeuble('12 rue _TEST'), libelle: '12 rue _TEST', adresses: [] }] }),
}));
import { ajouterContactSyndic, rattacherSyndicAuBien, refusNouveauxContacts } from './syndicLocationRepo';

const AUTEUR = { id: 2, libelle: 'a.jorel@sansvisavis.com' };
const SAISIE = { id: null, titre: 'Comptable', prenom: 'Paul', nom: '_Test', civilite: 'M.', tousImmeubles: false, immeubles: [],
  coordonnees: [{ id: null, sorte: 'telephone', libelle: '', valeur: '0699990011' }, { id: null, sorte: 'email', libelle: 'Bureau', valeur: 'paul@test.invalid' }] };
beforeEach(() => { h.creations = []; h.issue = { etat: 'ok', id: 90 }; h.enregistrerSyndic = 0; h.affectations = []; });

describe('🔴🔴 (14h48, point 3) un contact du syndic, hors de la fiche syndic, par LA fonction de création', () => {
  it('le détail du syndic « déjà connu » : la saisie entière, sans copropriété ; l’identifiant créé rendu ; jamais `enregistrerSyndic`', async () => {
    expect(await ajouterContactSyndic(41, { nom: '_Test', saisie: SAISIE }, AUTEUR)).toEqual({ etat: 'ok', data: { contactId: 90 } });
    expect(h.creations).toHaveLength(1);
    expect(h.creations[0].o).toMatchObject({ syndicId: 41, syndicNom: '_TEST SYNDIC', coproId: null });
    expect(h.creations[0].c).toMatchObject({ titre: 'Comptable', prenom: 'Paul', nom: '_Test', civilite: 'M.' });
    expect((h.creations[0].c.coordonnees as { valeur: string; libelle: string }[]).map((k) => [k.valeur, k.libelle])).toEqual([['0699990011', ''], ['paul@test.invalid', 'Bureau']]);
    expect(h.enregistrerSyndic).toBe(0);
  });
  it('un e-mail en doublon non confirmé : la réponse « doublon_email » (la fenêtre de l’écran), rien de plus', async () => {
    h.issue = { etat: 'doublon_email', syndic: '_TEST SYNDIC', doublons: [{ email: 'paul@test.invalid' }], motif: 'déjà utilisée' };
    expect(await ajouterContactSyndic(41, { nom: '_Test', saisie: SAISIE }, AUTEUR)).toEqual({ etat: 'doublon_email', motif: 'déjà utilisée', syndic: '_TEST SYNDIC', doublons: [{ email: 'paul@test.invalid' }] });
  });
  it('« Nouveau bien » : à l’enregistrement du bien, le contact est créé ET rattaché à la copropriété du bien (la même fonction), jamais par `enregistrerSyndic`', async () => {
    expect(await rattacherSyndicAuBien(5, { id: 41, contactsIds: [], nouveauxContacts: [{ nom: '_Test', saisie: SAISIE }] }, { libelle: '12 rue _TEST', codePostal: '92800', commune: 'Puteaux' } as never, AUTEUR, 'Nouveau bien'))
      .toEqual({ ok: true });
    expect(h.creations[0].o).toMatchObject({ syndicId: 41, coproId: 7, ecran: 'Nouveau bien' });
    expect([h.enregistrerSyndic, h.affectations]).toEqual([0, []]);
    h.issue = { etat: 'refus', motif: 'L’e-mail paul@test.invalid appartient déjà à un contact du syndic AUTRE. Rien n’a été créé.' };
    expect(await rattacherSyndicAuBien(5, { id: 41, nouveauxContacts: [{ nom: '_Test', saisie: SAISIE }] }, { libelle: '12 rue _TEST' } as never, AUTEUR))
      .toEqual({ ok: false, motif: 'L’e-mail paul@test.invalid appartient déjà à un contact du syndic AUTRE. Rien n’a été créé.' });
  });
  it('le contrôle AVANT toute écriture lit la saisie comme la fiche syndic (un nom ou un titre) ; l’ancienne forme garde sa règle', () => {
    expect(refusNouveauxContacts([{ saisie: SAISIE }])).toBeNull();
    expect(refusNouveauxContacts([{ saisie: { ...SAISIE, titre: '', prenom: '', nom: '' } }])).toBe('Contact du syndic 1 : Le contact doit avoir au moins un nom ou une fonction.');
    expect(refusNouveauxContacts([{ nom: '_Test', email: '' }])).toBe('Contact du syndic 1 : un téléphone ou un e-mail.');
  });
});
