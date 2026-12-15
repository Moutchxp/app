import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (14/12/2026) — l'ensemble des mails du « Complément propriétaire » dans l'historique du bien : LES RELANCES, « REDEMANDER » ET LA
 * NOTIFICATION. Chaque mail est gardé tel qu'il est parti (558) et son journal cite la ligne ; le mail de « Redemander » se dit tel (sorte
 * `redemande`, `detail.redemande`). Base simulée (routage par fragments, paramètres liés) ; le dépôt de la demande est doublé.
 */
const base = vi.hoisted(() => ({
  demande: {} as Record<string, unknown>,
  mails: [] as unknown[][],
  journal: [] as { evenement: string; resultat?: string | null; detail?: Record<string, unknown> | null }[],
  relances: [] as unknown[][],
}));
vi.mock('../../db/client', () => {
  const q = async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('information_schema.columns')) return { rows: [{ n: params[0] === 'location_complement_mail' ? 1 : 0 }] };
    if (s.includes('INSERT INTO location_complement_mail')) { base.mails.push(params); return { rows: [{ id: String(40 + base.mails.length) }] }; }
    if (s.includes('FROM location_complement_demande WHERE id = $1') && s.includes('public_famille')) return { rows: [base.demande] };
    // la lecture d'une demande par les gestes du suivi (reconnue par fragments, jamais par la forme exacte de son SQL)
    if (s.includes('lot_id::text, proprietaire_id::text, statut, champs') && s.includes('FROM location_complement_demande WHERE id = $1')) {
      return { rows: [{ id: '5', lot_id: '9', proprietaire_id: '1', statut: 'retour_partiel', champs: ['idFiscal'], relances_faites: 1, relances_max: 5 }] };
    }
    if (s.includes('traite_le IS NULL')) return { rows: [{ n: 0 }] };
    if (s.includes("sorte = 'reponse'")) return { rows: [{ n: 1 }] };
    if (s.includes('SELECT cle FROM location_complement_champ')) return { rows: [] };
    if (s.includes('INSERT INTO location_complement_jeton')) return { rows: [{ id: '7' }] };
    return { rows: [] };
  };
  return { query: vi.fn(q), withTransaction: vi.fn(async (f: (x: typeof q) => Promise<unknown>) => f(q)) };
});
vi.mock('./demandeRepo', () => ({
  journaliser: vi.fn(async (_q: unknown, o: { evenement: string; resultat?: string | null; detail?: Record<string, unknown> | null }) => { base.journal.push(o); }),
  liensPublics: () => ({ lien: 'https://recette.test/complement/jeton', lienArret: 'https://recette.test/complement/jeton/arret' }),
  lireLot: vi.fn(async () => ({ id: 9, adresse: '3 rue du Port', etat: { famille: 'logement' } })),
  manquesEnBase: vi.fn(async () => new Set(['idFiscal'])),
  // 🔴 (15/12/2026) « Redemander » prend le calcul de la création (manques ET proposables) : ici, le seul manque
  demandablesEnBase: vi.fn(async () => new Set(['idFiscal'])),
  lireRythme: () => ({ ok: true, rythme: 2, max: 5 }),
  completerIdentite: vi.fn(), identites: vi.fn(async () => []), VALIDITE_JOURS: 30,
}));
vi.mock('./publicRepo', () => ({ complementDisponible: () => true }));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));

import { oublierSchemaLocation } from '../sondeLocation';
import { envoyerRelance } from './traitementRepo';
import { continuerDemande } from './suiviRepo';

const AUTEUR = { id: 3, libelle: 'a.jorel@sansvisavis.com' };
const ok = vi.fn(async (m: { a: string[] }) => ({ ok: true as const, a: m.a, redirige: false, de: 'gestion@criterimmo.fr' }));
const deps = { envoyer: ok, signature: async () => '' };

beforeEach(() => {
  oublierSchemaLocation();
  base.demande = { id: 5, lot_id: 9, proprietaire_id: 1, destinataire_email: 'paul.dupont@exemple.test', public_adresse: '3 rue du Port', public_prenom: 'Paul',
    public_nom: 'DUPONT', champs: ['idFiscal'], message_perso: 'Il manque encore l’identifiant fiscal.', rythme_jours: 2, relances_max: 5, relances_faites: 0,
    statut: 'en_attente', cree_par_email: 'a.jorel@sansvisavis.com', public_civilite: 'M.', public_famille: 'logement' };
  base.mails = [];
  base.journal = [];
  ok.mockClear();
});

describe('🔴 les relances et « Redemander » entrent dans l’historique du bien', () => {
  it('une relance automatique : gardée (sorte « relance », auteur des relances), le journal cite sa ligne', async () => {
    expect(await envoyerRelance(5, { id: null, libelle: 'Relances automatiques' }, deps)).toEqual({ etat: 'ok' });
    expect(base.mails.map((p) => [p[0], p[1], p[2], p[4], p[11], p[14]])).toEqual([[5, 9, 'relance', ['paul.dupont@exemple.test'], 'envoye', 'Relances automatiques']]);
    const j = base.journal.filter((x) => x.evenement === 'relance');
    expect(j).toEqual([expect.objectContaining({ resultat: 'envoye', detail: expect.objectContaining({ rang: 1, mail: 41 }) })]);
    expect(j[0]!.detail).not.toHaveProperty('redemande');
  });

  it('« Redemander » (continuer) : le mail parti est gardé comme REDEMANDE, avec le texte d’explication ; le journal le dit', async () => {
    const r = await continuerDemande(5, { champs: ['idFiscal'], rythmeJours: 2, relancesMax: 5, message: 'Il manque encore l’identifiant fiscal.' }, AUTEUR, deps);
    expect(r).toEqual({ etat: 'ok' });
    expect(base.mails.map((p) => [p[2], p[14]])).toEqual([['redemande', 'a.jorel@sansvisavis.com']]);
    expect(String(base.mails[0]![10])).toContain('Il manque encore l’identifiant fiscal.');
    expect(base.journal.map((x) => x.evenement)).toEqual(['continuer', 'relance']);
    expect(base.journal[1]!.detail).toMatchObject({ rang: 1, manuelle: true, redemande: true, mail: 41 });
  });

  it('une relance refusée par Gmail : gardée en échec AVEC son motif ; la notification interne qui s’ensuit est gardée aussi', async () => {
    const refus = vi.fn(async (m: { a: string[] }) => (m.a[0] === 'paul.dupont@exemple.test' ? { ok: false as const, motif: 'quota Gmail dépassé' }
      : { ok: true as const, a: m.a, redirige: false, de: 'gestion@criterimmo.fr' }));
    expect(await envoyerRelance(5, AUTEUR, { envoyer: refus, signature: async () => '' })).toMatchObject({ etat: 'echec', motif: 'quota Gmail dépassé' });
    expect(base.mails.map((p) => [p[2], p[4], p[5], p[11], p[12], p[14]])).toEqual([
      ['relance', ['paul.dupont@exemple.test'], [], 'echec', 'quota Gmail dépassé', 'a.jorel@sansvisavis.com'],
      ['notification', ['a.jorel@sansvisavis.com'], ['gestion@criterimmo.fr'], 'envoye', null, 'Envoi automatique'],
    ]);
    expect(base.journal.map((x) => [x.evenement, x.resultat, x.detail?.mail])).toEqual([['relance', 'echec', 41], ['mail_notification', 'envoye', 42]]);
  });
});

/* 🔴🔴 (Arno, 15/12/2026, après-midi) « L'ensemble des échanges/relances doivent se retrouver dans les historiques mails du bien concerné » */
describe('🔴🔴 (Arno, 15/12/2026, après-midi) chaque relance partie : capturée et CLASSÉE sur le bien', () => {
  const classer = vi.fn(async () => ({ messageId: 9201, classe: true, motif: null }));
  const envoyerG = vi.fn(async (m: { a: string[] }) => ({ ok: true as const, a: m.a, redirige: false, de: 'gestion@criterimmo.fr', gmailId: 'g-relance' }));
  beforeEach(() => { classer.mockClear(); });
  it('une relance : classée, motif « relance » ; le journal le dit', async () => {
    expect(await envoyerRelance(5, { id: null, libelle: 'Relances automatiques' }, { envoyer: envoyerG, signature: async () => '', classer })).toEqual({ etat: 'ok' });
    expect(classer.mock.calls).toEqual([[{ gmailId: 'g-relance', lotId: 9, sorte: 'relance' }]]);
    expect(base.journal.find((x) => x.evenement === 'relance')?.detail).toMatchObject({ boite: { messageId: 9201, classe: true } });
  });
  it('« Redemander » : classée, motif « redemande »', async () => {
    expect(await continuerDemande(5, { champs: ['idFiscal'], rythmeJours: 2, relancesMax: 5, message: 'Il manque encore l’identifiant fiscal.' }, AUTEUR,
      { envoyer: envoyerG, signature: async () => '', classer })).toEqual({ etat: 'ok' });
    expect(classer.mock.calls).toEqual([[{ gmailId: 'g-relance', lotId: 9, sorte: 'redemande' }]]);
  });
});
