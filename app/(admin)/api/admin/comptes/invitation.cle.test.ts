import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 17/12/2026, 2e lot) L'INVITATION D'UN COMPTE — UNE CLÉ PAR CLIC, AUX ROUTES : « Créer le compte » (le compte, puis le mail
 * d'invitation) et « Renvoyer le mail d'invitation ». La VRAIE route et la VRAIE garde (`gesteIdempotentRepo`), sur une base SIMULÉE (la table 573
 * en mémoire) ; le dépôt des comptes et l'envoi sont simulés et COMPTÉS. 🔒 Le mot de passe temporaire ne dort JAMAIS dans la table : la réponse
 * gardée est rédigée, et une réponse rejouée ne le porte plus (l'écran renvoie alors à « Régénérer le mot de passe »).
 */
interface Ligne { fini_le: Date | null; cree_le: Date; statut: number | null; reponse: unknown }
const table = vi.hoisted(() => new Map<string, Ligne>());
const sql = vi.hoisted(() => [] as { s: string; params: unknown[] }[]);
const h = vi.hoisted(() => ({ exigerAdministrateur: vi.fn(), creerCompteAdministration: vi.fn(), envoyerInvitation: vi.fn(), etatsInvitations: vi.fn(), listerComptes: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../../../../lib/db/client', () => ({
  query: vi.fn(async (brut: string, params: unknown[] = []) => {
    const s = brut.replace(/\s+/g, ' ').trim();
    sql.push({ s, params });
    if (/^INSERT INTO gestion_geste_idempotent/.test(s)) {
      const cle = String(params[0]);
      if (table.has(cle)) return { rows: [], rowCount: 0 };
      table.set(cle, { fini_le: null, cree_le: new Date(), statut: null, reponse: null });
      return { rows: [{ cle }], rowCount: 1 };
    }
    if (/^UPDATE gestion_geste_idempotent/.test(s)) { const l = table.get(String(params[0])); if (l) { l.fini_le = new Date(); l.statut = params[1] as number; l.reponse = JSON.parse(String(params[2])); } return { rows: [], rowCount: 1 }; }
    if (/^SELECT fini_le, cree_le, statut, reponse FROM gestion_geste_idempotent/.test(s)) { const l = table.get(String(params[0])); return { rows: l ? [{ ...l }] : [], rowCount: l ? 1 : 0 }; }
    return { rows: [], rowCount: 0 };
  }),
  withTransaction: vi.fn(), closePool: vi.fn(),
}));
vi.mock('../../../../lib/gestion/schema', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), gesteIdempotentDisponible: async () => true }));
vi.mock('../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 1, libelle: 'a.jorel@x.fr' }) }));
vi.mock('../../../../lib/admin/garde', () => ({ exigerAdministrateur: h.exigerAdministrateur }));
vi.mock('../../../../lib/admin/comptes', () => ({ creerCompteAdministration: h.creerCompteAdministration, listerComptes: h.listerComptes, ErreurCompte: class extends Error {} }));
vi.mock('../../../../lib/admin/motDePasseTemporaire', () => ({ genererMotDePasseTemporaire: () => 'Clair-une-seule-fois' }));
vi.mock('../../../../lib/admin/schemaDroits', async (importOriginal) => ({ ...(await importOriginal<object>()), commissionneDisponible: async () => false, repartitionDisponible: async () => false, statutDisponible: async () => false, societeLesDeuxDisponible: async () => false }));
vi.mock('../../../../lib/admin/invitationRepo', () => ({ envoyerInvitation: h.envoyerInvitation, etatsInvitations: h.etatsInvitations, activerParLien: vi.fn(), lireLien: vi.fn() }));

const creation = await import('./route');
const renvoi = await import('./[id]/invitation/route');

const req = (corps?: unknown) => new Request('http://x/api', { method: 'POST', body: corps === undefined ? undefined : JSON.stringify(corps) });
const CORPS = { identifiant: 'lea@criterimmo.fr', prenom: 'Léa', nom: 'Essai', role: 'administrateur', perms: {} };
const ctx = { params: Promise.resolve({ id: '9' }) };

beforeEach(() => {
  table.clear(); sql.length = 0;
  Object.values(h).forEach((f) => f.mockReset());
  h.exigerAdministrateur.mockResolvedValue({ auteurId: 1 });
  h.creerCompteAdministration.mockResolvedValue({ id: 9, identifiant: 'lea@criterimmo.fr', role: 'administrateur', actif: true });
  h.envoyerInvitation.mockResolvedValue({ ok: true, etat: 'envoye', destinataire: 'lea@criterimmo.fr' });
});

describe('🔴🔴 « Créer le compte » : la même clé ne crée qu’UN compte et n’envoie qu’UNE invitation ; le mot de passe n’est jamais gardé', () => {
  it('la première réponse (201) porte le mot de passe en clair ; la ligne gardée non ; la même clé rejoue la réponse SANS lui, deja: true, sans recréer ni renvoyer', async () => {
    const corps = { ...CORPS, cleIdempotence: 'compte-creer-m1abc-xyz12345' };
    const a = await creation.POST(req(corps));
    expect(a.status).toBe(201);
    const ja = await a.json() as Record<string, unknown>;
    expect(ja.motDePasseTemporaire).toBe('Clair-une-seule-fois');
    expect(ja.invitation).toMatchObject({ ok: true, phrase: 'Mail d’invitation envoyé à lea@criterimmo.fr.' });
    // 🔒 le clair n'a traversé aucune requête SQL ; la ligne porte la réponse rédigée
    expect(sql.some((x) => JSON.stringify(x.params).includes('Clair-une-seule-fois'))).toBe(false);
    expect(table.get('compte-creer-m1abc-xyz12345')).toMatchObject({ statut: 201, reponse: { motDePasseTemporaire: null, compte: { id: 9 } } });
    const b = await creation.POST(req(corps));
    expect(b.status).toBe(201);
    expect(await b.json()).toEqual({ ...ja, motDePasseTemporaire: null, deja: true });
    expect(h.creerCompteAdministration).toHaveBeenCalledTimes(1);
    expect(h.envoyerInvitation).toHaveBeenCalledTimes(1);
  });
  it('un refus métier (identifiant déjà pris, 409) est rejoué tel quel ; deux clés différentes : deux créations ; sans clé : comme avant', async () => {
    const { ErreurCompte } = await import('../../../../lib/admin/comptes');
    h.creerCompteAdministration.mockRejectedValueOnce(new ErreurCompte('Identifiant déjà utilisé.'));
    const corps = { ...CORPS, cleIdempotence: 'compte-creer-m2abc-xyz12345' };
    const a = await creation.POST(req(corps)); const b = await creation.POST(req(corps));
    expect([a.status, b.status]).toEqual([409, 409]);
    expect(await b.json()).toEqual({ erreur: 'Identifiant déjà utilisé.', deja: true });
    await creation.POST(req({ ...CORPS, cleIdempotence: 'compte-creer-m3abc-xyz12345' }));
    await creation.POST(req({ ...CORPS, cleIdempotence: 'compte-creer-m4abc-xyz12345' }));
    await creation.POST(req(CORPS)); await creation.POST(req(CORPS));
    expect(h.creerCompteAdministration).toHaveBeenCalledTimes(5);
    expect(table.size).toBe(3);
  });
  it('une saisie refusée (adresse invalide) l’est AVANT la garde : aucune clé posée', async () => {
    const r = await creation.POST(req({ ...CORPS, identifiant: 'pas-une-adresse', cleIdempotence: 'compte-creer-m5abc-xyz12345' }));
    expect(r.status).toBe(422);
    expect(table.size).toBe(0);
  });
});

describe('🔴🔴 « Renvoyer le mail d’invitation » : la même clé → UN renvoi ; la réponse rejouée (l’anti-rafale des 2 minutes n’a plus à répondre « refusé » à la reprise)', () => {
  it('trois requêtes de la même clé : un renvoi, « Mail renvoyé à … » trois fois (deja: true ensuite)', async () => {
    const corps = { cleIdempotence: 'compte-renvoyer-m6abc-xyz12345' };
    const a = await renvoi.POST(req(corps), ctx); const b = await renvoi.POST(req(corps), ctx); const c = await renvoi.POST(req(corps), ctx);
    expect(h.envoyerInvitation).toHaveBeenCalledTimes(1);
    expect(h.envoyerInvitation).toHaveBeenCalledWith(9, 1);
    expect(await a.json()).toEqual({ ok: true, etat: 'envoye', message: 'Mail renvoyé à lea@criterimmo.fr.' });
    expect(await b.json()).toEqual({ ok: true, etat: 'envoye', message: 'Mail renvoyé à lea@criterimmo.fr.', deja: true });
    expect(await c.json()).toEqual({ ok: true, etat: 'envoye', message: 'Mail renvoyé à lea@criterimmo.fr.', deja: true });
  });
  it('un refus (compte déjà activé, 409) est rejoué tel quel ; sans corps (l’écran d’avant) : le geste d’avant, à chaque requête', async () => {
    h.envoyerInvitation.mockResolvedValue({ ok: false, etat: 'refuse', destinataire: 'lea@criterimmo.fr', motif: 'Ce compte est déjà activé.' });
    const corps = { cleIdempotence: 'compte-renvoyer-m7abc-xyz12345' };
    const a = await renvoi.POST(req(corps), ctx); const b = await renvoi.POST(req(corps), ctx);
    expect([a.status, b.status]).toEqual([409, 409]);
    expect(await b.json()).toEqual({ erreur: 'Ce compte est déjà activé.', deja: true });
    await renvoi.POST(req(), ctx); await renvoi.POST(req(), ctx);
    expect(h.envoyerInvitation).toHaveBeenCalledTimes(3);
    expect(table.size).toBe(1);
  });
});
