import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (14/12/2026) — « tous les mails envoyés via la fonction "Complément propriétaire" sont forcément rattachés à un bien, et l'ensemble des mails
 * envoyés et reçus depuis cette fonction doivent être stockés aussi dans l'historique mail du bien concerné. »
 * LA DEMANDE ET SA COPIE : chacune GARDÉE telle qu'elle est partie (558 : objet, texte, destinataires prévus et effectifs, auteur, bien), et son journal
 * CITE la ligne gardée (`detail.mail`) — c'est ce qui la fait entrer dans l'historique du bien. Base simulée (routage par fragments, paramètres liés).
 */
const base = vi.hoisted(() => ({
  lot: {} as Record<string, unknown>,
  ecritures: [] as { sql: string; params: unknown[] }[],
  mails: [] as unknown[][],
}));
vi.mock('../../db/client', () => {
  const q = async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('information_schema.columns')) return { rows: [{ n: params[0] === 'location_complement_mail' ? 1 : 0 }] };
    if (s.includes('INSERT INTO location_complement_mail')) { base.mails.push(params); return { rows: [{ id: String(40 + base.mails.length) }] }; }
    if (s.includes('FROM gestion_annuaire_proprietaire p')) {
      return { rows: (params[0] as number[]).includes(1) ? [{ id: '1', nom: 'DUPONT', prenom: 'Paul', civilite: 'M.', adresse: null, a_adresse: false, telephones: 1, emails: ['paul.dupont@exemple.test'] }] : [] };
    }
    if (s.includes('SELECT x.id::text FROM')) return { rows: [{ id: '1' }] };
    if (s.includes('FROM gestion_annuaire_lot WHERE id = $1')) return { rows: Number(params[0]) === 9 ? [base.lot] : [] };
    if (s.includes('FROM gestion_annuaire_contact') || s.includes('FROM gestion_lot_annexe')) return { rows: [] };
    if (/to_regclass|gestion_location_taxe_fonciere|gestion_copropriete|gestion_immeuble_ag|SELECT immeuble, adresse, categorie/.test(s)) return { rows: [] };
    base.ecritures.push({ sql: s, params });
    if (s.includes('INSERT INTO location_complement_demande')) return { rows: [{ id: '5' }] };
    if (s.includes('INSERT INTO location_complement_jeton')) return { rows: [{ id: '7' }] };
    return { rows: [] };
  };
  return { query: vi.fn(q), withTransaction: vi.fn(async (f: (x: typeof q) => Promise<unknown>) => f(q)) };
});
vi.mock('../../gestion/annuaireEditionRepo', () => ({ modifierPersonne: vi.fn(async () => ({ etat: 'ok', data: undefined })) }));
vi.mock('../mailPortefeuilleRepo', () => ({ emailDeLAuteur: vi.fn(async () => ({ email: 'collegue@exemple.test', nom: 'Collègue' })) }));
vi.mock('./publicRepo', () => ({ complementDisponible: () => true }));

import { oublierSchemaLocation } from '../sondeLocation';
import { creerDemande, type SaisieDemande } from './demandeRepo';
import { masquerLiensPersonnels } from './historiqueBien';

const AUTEUR = { id: 3, libelle: 'collegue@exemple.test' };
const SAISIE: SaisieDemande = { lotId: 9, destinataire: { id: 1 }, email: null, champs: ['parkingType'], rythmeJours: 2, relancesMax: 5, message: 'Merci de compléter.' };
const journal = (evenement: string) => base.ecritures.filter((e) => e.sql.includes('INSERT INTO location_complement_journal') && e.params[2] === evenement)
  .map((e) => JSON.parse(String(e.params[6])) as Record<string, unknown>);

beforeEach(() => {
  oublierSchemaLocation();
  base.lot = { id: '9', adresse: '3 rue du Port', code_postal: '92400', commune: 'COURBEVOIE', categorie: 'parking', parking_type: null, parking_situation: 'interieur' };
  base.ecritures = [];
  base.mails = [];
});

describe('🔴 la demande et sa copie entrent dans l’historique du bien', () => {
  it('chaque mail est gardé tel qu’il est parti, rattaché au bien et à la demande ; le journal cite sa ligne', async () => {
    const partis: { a: string[]; objet: string; texte: string }[] = [];
    // RECETTE : la demande au propriétaire est remise à l'adresse d'essai (redirigée) ; la copie va au collaborateur
    const envoyer = vi.fn(async (m: { a: string[]; objet: string; texte: string; html: string }) => {
      partis.push(m);
      return m.a[0] === 'paul.dupont@exemple.test' ? { ok: true as const, a: ['a.jorel@sansvisavis.com'], redirige: true, de: 'gestion@criterimmo.fr' }
        : { ok: true as const, a: m.a, redirige: false, de: 'gestion@criterimmo.fr' };
    });
    const r = await creerDemande(SAISIE, AUTEUR, { envoyer, signature: async () => '' });
    expect(r.etat).toBe('ok');
    expect(base.mails.map((p) => [p[0], p[1], p[2], p[3], p[4], p[6], p[7], p[11], p[13], p[14]])).toEqual([
      [5, 9, 'demande', 'gestion@criterimmo.fr', ['paul.dupont@exemple.test'], ['a.jorel@sansvisavis.com'], true, 'envoye', 3, 'collegue@exemple.test'],
      [5, 9, 'copie', 'gestion@criterimmo.fr', ['collegue@exemple.test'], ['collegue@exemple.test'], false, 'envoye', 3, 'collegue@exemple.test'],
    ]);
    // l'objet et le texte gardés sont ceux du mail PARTI (le message au propriétaire compris) — 🔴🔴 (Arno, 17/12/2026) son lien personnel MASQUÉ dans la
    // copie gardée, jamais dans le mail envoyé
    expect(base.mails.map((p) => [p[9], p[10]])).toEqual(partis.map((m) => [m.objet, masquerLiensPersonnels(m.texte)]));
    expect(partis[0]!.texte).toMatch(/\/complement\/[A-Za-z0-9_-]{43}\n/);
    expect(partis[0]!.texte).toMatch(/\/complement\/[A-Za-z0-9_-]{43}\/arret/);
    expect(String(base.mails[0]![10])).not.toMatch(/\/complement\//);
    expect(String(base.mails[0]![10]).match(/\[lien personnel masqué\]/g)).toHaveLength(2);
    expect(String(base.mails[0]![10])).toContain('Merci de compléter.');
    expect(journal('mail_proprietaire')).toEqual([{ a: ['a.jorel@sansvisavis.com'], redirige: true, mail: 41 }]);
    expect(journal('mail_copie')).toEqual([{ a: ['collegue@exemple.test'], mail: 42 }]);
  });

  it('une demande dont le mail est refusé : gardé AVEC son motif, la demande s’arrête, le journal cite la ligne', async () => {
    const envoyer = vi.fn(async () => ({ ok: false as const, motif: 'adresse rejetée' }));
    const r = await creerDemande(SAISIE, AUTEUR, { envoyer, signature: async () => '' });
    expect(r).toMatchObject({ etat: 'echec_mail', motif: 'adresse rejetée' });
    expect(base.mails.map((p) => [p[2], p[11], p[12]])).toEqual([['demande', 'echec', 'adresse rejetée']]);
    expect(journal('mail_proprietaire')).toEqual([{ motif: 'adresse rejetée', mail: 41 }]);
  });
});

/* 🔴🔴 (Arno, 15/12/2026, après-midi) « L'ensemble des échanges/relances doivent se retrouver dans les historiques mails du bien concerné » */
describe('🔴🔴 (Arno, 15/12/2026, après-midi) la demande partie : capturée dans la boîte Gestion et CLASSÉE sur le bien', () => {
  it('un vrai envoi (identifiant Gmail) : classé sur le bien, motif « demande » ; le journal le dit ; la copie au collaborateur, interne, ne l’est pas', async () => {
    const classer = vi.fn(async () => ({ messageId: 9101, classe: true, motif: null }));
    const envoyer = vi.fn(async (m: { a: string[] }) => ({ ok: true as const, a: m.a, redirige: false, de: 'gestion@criterimmo.fr', gmailId: m.a[0] === 'paul.dupont@exemple.test' ? 'g-demande' : 'g-copie' }));
    expect((await creerDemande(SAISIE, AUTEUR, { envoyer, signature: async () => '', classer })).etat).toBe('ok');
    expect(classer.mock.calls).toEqual([[{ gmailId: 'g-demande', lotId: 9, sorte: 'demande' }]]);
    expect(journal('mail_proprietaire')).toEqual([{ a: ['paul.dupont@exemple.test'], redirige: false, mail: 41, boite: { messageId: 9101, classe: true, motif: null } }]);
  });
  it('un mail simulé (aucun identifiant Gmail) : rien à capturer, rien de classé', async () => {
    const classer = vi.fn();
    const envoyer = vi.fn(async (m: { a: string[] }) => ({ ok: true as const, a: m.a, redirige: false }));
    expect((await creerDemande(SAISIE, AUTEUR, { envoyer, signature: async () => '', classer })).etat).toBe('ok');
    expect(classer).not.toHaveBeenCalled();
  });
});
