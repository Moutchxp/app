import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (05/12/2026) — créer une demande de compléments : un SEUL destinataire parmi les propriétaires du bien, seulement des clés
 * envoyables ET encore vides en base, jeton en empreinte (le lien n'existe que dans le mail), copie au lien désactivé, mail refusé → arrêtée.
 * La base est simulée (routage par fragments du SQL émis) ; le comportement et les paramètres liés sont vérifiés, jamais la forme du SQL.
 */
const base = vi.hoisted(() => ({
  proprietaires: new Map<number, { nom: string; prenom: string | null; civilite?: string | null; adresse: string | null; telephones: number; emails: string[] }>(),
  lotProprietaires: [] as number[],
  lot: {} as Record<string, unknown>,
  ecritures: [] as { sql: string; params: unknown[] }[],
}));
vi.mock('../../db/client', () => {
  const q = async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('FROM gestion_annuaire_proprietaire p')) {
      const ids = (params[0] as number[]).filter((id) => base.proprietaires.has(id));
      return { rows: ids.map((id) => { const p = base.proprietaires.get(id)!; return { id: String(id), nom: p.nom, prenom: p.prenom, civilite: p.civilite ?? null, adresse: p.adresse, a_adresse: p.adresse !== null, telephones: p.telephones, emails: p.emails }; }) };
    }
    if (s.includes('SELECT x.id::text FROM')) return { rows: base.lotProprietaires.map((id) => ({ id: String(id) })) };
    if (s.includes('FROM gestion_annuaire_lot WHERE id = $1')) return { rows: Number(params[0]) === 9 ? [base.lot] : [] };
    if (s.includes('FROM gestion_annuaire_contact')) return { rows: [] };
    if (s.includes('FROM gestion_lot_annexe')) return { rows: [] }; // (05/12/2026) les annexes du bien : aucune ici
    // (05/12/2026) les lectures de l'AG de l'immeuble et de la taxe foncière (lireLot) : aucune ici
    if (/information_schema|to_regclass|gestion_location_taxe_fonciere|gestion_copropriete|gestion_immeuble_ag|SELECT immeuble, adresse, categorie/.test(s)) return { rows: [] };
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

import { modifierPersonne } from '../../gestion/annuaireEditionRepo';
import { creerDemande, lireRythme, MOTIF_INDISPONIBLE, origineDemande, type SaisieDemande } from './demandeRepo';

const AUTEUR = { id: 3, libelle: 'collegue@exemple.test' };
const SAISIE: SaisieDemande = { lotId: 9, destinataire: { id: 1 }, email: null, champs: ['parkingType', 'adresseResidence'], rythmeJours: 2, relancesMax: 5, message: null };

beforeEach(() => {
  base.proprietaires = new Map([
    [1, { nom: 'DUPONT', prenom: 'Paul', civilite: 'M.', adresse: null, telephones: 1, emails: ['paul.dupont@exemple.test'] }],
    [2, { nom: 'MARTIN', prenom: null, civilite: 'Mme', adresse: null, telephones: 0, emails: [] }],
    [3, { nom: 'ETRANGER', prenom: 'Zoé', civilite: 'Mme', adresse: null, telephones: 0, emails: ['zoe@exemple.test'] }],
  ]);
  base.lotProprietaires = [1, 2];
  base.lot = { id: '9', adresse: '3 rue du Port', code_postal: '92400', commune: 'COURBEVOIE', categorie: 'parking', parking_type: null, parking_situation: 'interieur',
    surface_m2: null, copropriete: null, num_lot_copro: null, id_fiscal: null, assurance_pno: null, commentaire: 'NOTE INTERNE CONFIDENTIELLE' };
  base.ecritures = [];
  vi.mocked(modifierPersonne).mockClear();
});

const mails = () => {
  const envoyes: { a: string[]; objet: string; texte: string; html: string }[] = [];
  return { envoyes, envoyer: vi.fn(async (m: { a: string[]; objet: string; texte: string; html: string }) => { envoyes.push(m); return { ok: true as const, a: m.a, redirige: false }; }) };
};

describe('creerDemande', () => {
  it('🔴 le destinataire doit être un propriétaire DU BIEN (jamais un autre) ; un nom ambigu ou inconnu est refusé', async () => {
    const m = mails();
    expect(await creerDemande({ ...SAISIE, destinataire: { id: 3 } }, AUTEUR, { envoyer: m.envoyer, signature: async () => '' }))
      .toEqual({ etat: 'refus', motif: 'Le destinataire doit être l’un des propriétaires du bien.' });
    expect(await creerDemande({ ...SAISIE, destinataire: { nom: 'ETRANGER' } }, AUTEUR, { envoyer: m.envoyer, signature: async () => '' })).toMatchObject({ etat: 'refus' });
    expect(m.envoyes).toEqual([]);
    expect(base.ecritures).toEqual([]);
  });

  it('seulement les clés ENVOYABLES et ENCORE VIDES (le serveur relit la base) ; jamais une clé interne', async () => {
    const m = mails();
    const r = await creerDemande({ ...SAISIE, champs: ['parkingType', 'parkingSituation', 'syndic', 'chargesCopro', 'telephone', 'prenom', 'adresseResidence', 'etage', 'statut'] },
      AUTEUR, { envoyer: m.envoyer, signature: async () => '' });
    expect(r.etat).toBe('ok');
    // parkingSituation déjà rempli ; téléphone et prénom déjà là ; charges / statut jamais envoyables ; 🔴🔴 (Arno, 14/12/2026 : « AUCUN champ vide ne doit
    //    être ignoré ») l'ÉTAGE d'un parking se demande (la fiche le montre), le SYNDIC aussi tant que la copropriété n'est pas « Non »
    const attendus = ['adresseResidence', 'etage', 'parkingType', 'syndic'];
    if (r.etat === 'ok') expect(r.data.champs).toEqual(attendus);
    const insert = base.ecritures.find((e) => e.sql.includes('INSERT INTO location_complement_demande'))!;
    expect(insert.params.slice(0, 7)).toEqual([9, 1, 'paul.dupont@exemple.test', '3 rue du Port, 92400 COURBEVOIE', 'Paul', 'DUPONT', attendus]);
  });

  it('🔴 le jeton n’est gardé qu’en EMPREINTE ; le lien n’est que dans le mail ; la copie au collaborateur n’a AUCUN lien ; aucun commentaire interne', async () => {
    const m = mails();
    const r = await creerDemande(SAISIE, AUTEUR, { envoyer: m.envoyer, signature: async () => '' });
    expect(r).toMatchObject({ etat: 'ok', data: { email: 'paul.dupont@exemple.test', copie: true, copieA: 'collegue@exemple.test' } });
    expect(m.envoyes.map((x) => x.a)).toEqual([['paul.dupont@exemple.test'], ['collegue@exemple.test']]);
    const jeton = /\/complement\/([A-Za-z0-9_-]{43})/.exec(m.envoyes[0]!.texte)?.[1];
    expect(jeton).toBeDefined();
    const insertJeton = base.ecritures.find((e) => e.sql.includes('INSERT INTO location_complement_jeton'))!;
    expect((insertJeton.params[1] as Buffer).equals(createHash('sha256').update(jeton!).digest())).toBe(true);
    expect(JSON.stringify(base.ecritures)).not.toContain(jeton);
    expect(m.envoyes[1]!.html).not.toContain('/complement/');
    expect(m.envoyes[1]!.texte).not.toContain(jeton);
    for (const x of m.envoyes) expect(`${x.texte}${x.html}`).not.toContain('NOTE INTERNE');
  });

  it('mail refusé : la demande est ARRÊTÉE (mail en erreur), le jeton fermé, l’issue le dit', async () => {
    const r = await creerDemande(SAISIE, AUTEUR, { envoyer: async () => ({ ok: false as const, motif: 'adresse rejetée' }), signature: async () => '' });
    expect(r).toEqual({ etat: 'echec_mail', motif: 'adresse rejetée', demandeId: 5 });
    const arret = base.ecritures.find((e) => e.sql.includes("SET statut = 'arretee', motif_arret = 'mail_en_erreur'"));
    expect(arret?.params).toEqual([5]);
    expect(base.ecritures.some((e) => e.sql.includes('UPDATE location_complement_jeton SET ferme_le = now()'))).toBe(true);
  });

  it('sans e-mail sur la fiche : refusé sans adresse valide ; avec, elle est AJOUTÉE à la fiche (jamais à la place) et la demande y part', async () => {
    const m = mails();
    expect(await creerDemande({ ...SAISIE, destinataire: { id: 2 }, email: 'pas-un-mail' }, AUTEUR, { envoyer: m.envoyer, signature: async () => '' }))
      .toEqual({ etat: 'refus', motif: 'Ce propriétaire n’a pas d’adresse e-mail : saisissez-en une valide pour envoyer la demande.' });
    vi.mocked(modifierPersonne).mockImplementationOnce(async () => {
      base.proprietaires.set(2, { ...base.proprietaires.get(2)!, emails: ['anne@exemple.test'] });
      return { etat: 'ok', data: undefined };
    });
    const r = await creerDemande({ ...SAISIE, destinataire: { id: 2 }, email: 'Anne@Exemple.test', champs: ['prenom', 'telephone', 'email'] }, AUTEUR, { envoyer: m.envoyer, signature: async () => '' });
    expect(vi.mocked(modifierPersonne).mock.calls[0]).toEqual(['proprietaire', 2, { coordonnees: [{ sorte: 'email', valeur: 'anne@exemple.test', libelle: '' }] }, AUTEUR]);
    expect(r).toMatchObject({ etat: 'ok', data: { email: 'anne@exemple.test', champs: ['prenom', 'telephone'] } });
  });

  it('page sécurisée hors service : rien n’est créé', async () => {
    const m = mails();
    expect(await creerDemande(SAISIE, AUTEUR, { envoyer: m.envoyer, disponible: () => false })).toEqual({ etat: 'refus', motif: MOTIF_INDISPONIBLE });
    expect(base.ecritures).toEqual([]);
  });

  it('plus rien à demander → refus, rien d’écrit', async () => {
    const m = mails();
    expect(await creerDemande({ ...SAISIE, champs: ['parkingSituation'] }, AUTEUR, { envoyer: m.envoyer, signature: async () => '' })).toMatchObject({ etat: 'refus' });
    expect(base.ecritures).toEqual([]);
  });
});

describe('lireRythme', () => {
  it('1 à 7 jours ; 1 à 100 relances ou sans limite', () => {
    expect(lireRythme(2, 5)).toEqual({ ok: true, rythme: 2, max: 5 });
    expect(lireRythme(7, 'sans_limite')).toEqual({ ok: true, rythme: 7, max: null });
    expect(lireRythme(0, 5).ok).toBe(false);
    expect(lireRythme(8, 5).ok).toBe(false);
    expect(lireRythme(2, 0).ok).toBe(false);
    expect(lireRythme('2', '3')).toEqual({ ok: true, rythme: 2, max: 3 });
  });
});

/* 🔴 Arno (14/12/2026) — « déclenchable à n'importe quel moment » : la même création, depuis trois portes ; la provenance est notée au journal. */
describe('🔴 la provenance d’une demande (fiche du bien, écran Compléments, fin d’une saisie)', () => {
  const journalCreation = (): Record<string, unknown> | null => {
    const e = base.ecritures.find((x) => x.sql.includes('INSERT INTO location_complement_journal') && x.params[2] === 'creation');
    return e === undefined ? null : JSON.parse(String(e.params[6])) as Record<string, unknown>;
  };
  it('depuis la fiche du bien ou l’écran Compléments : notée ; la fin d’une saisie (sans provenance) : le journal d’avant, inchangé', async () => {
    for (const [origine, attendu] of [['fiche_bien', 'fiche_bien'], ['ecran_complements', 'ecran_complements'], [undefined, undefined], ['autre chose', undefined]] as const) {
      base.ecritures = [];
      const m = mails();
      const r = await creerDemande({ ...SAISIE, ...(origine !== undefined ? { origine } : {}) }, AUTEUR, { envoyer: m.envoyer, signature: async () => '' });
      expect(r.etat, String(origine)).toBe('ok');
      expect(journalCreation()?.origine, String(origine)).toBe(attendu);
      expect(m.envoyes[0]!.a, String(origine)).toEqual(['paul.dupont@exemple.test']); // un seul destinataire
    }
    expect(origineDemande('fiche_bien')).toBe('fiche_bien');
    expect(origineDemande(undefined)).toBe('fin_de_saisie');
  });
});
