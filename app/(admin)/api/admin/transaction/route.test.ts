import { beforeEach, describe, expect, it, vi } from 'vitest';

/** TUILE « TRANSACTION » — la route : double barrière, lectures sans migration, refus lisibles, gestes transmis au dépôt. */
vi.mock('server-only', () => ({}));
const garde = vi.fn();
vi.mock('../../../../lib/transaction/garde', () => ({ exigerTransaction: () => garde() }));
vi.mock('../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 3, libelle: 'arno' }) }));
const repo = {
  transactionDisponible: vi.fn(), lireVentes: vi.fn(), lireRetrocessions: vi.fn(), lireARattacher: vi.fn(), lireGestion: vi.fn(), lireJournal: vi.fn(),
  creerVente: vi.fn(), modifierVente: vi.fn(), retirerVente: vi.fn(), rattacherRetro: vi.fn(), statutRetro: vi.fn(), saisirRetro: vi.fn(), enregistrerGestion: vi.fn(), annulerGeste: vi.fn(),
  // 🔴 Audit de sécurité (06/12/2026) — la confidentialité des salaires dans le journal et pour « Annuler »
  lireGesteDuJournal: vi.fn(), lireMoisDeLaLigne: vi.fn(), lireCoutsLignes: vi.fn(),
};
vi.mock('../../../../lib/transaction/repo', () => repo);
const admin = vi.fn(async (_id: number) => true);
const voitCouts = vi.fn(async (_id: number) => false);
vi.mock('../../../../lib/mon-espace/compteRepo', () => ({ estAdministrateur: (id: number) => admin(id), peutVoirCouts: async (id: number) => voitCouts(id) })); // 🔴 D38 ; 472
vi.mock('../../../../lib/transaction/locationLue', () => ({ lireCaLocationHtTtc: async () => ({ ht: { '2025-03': 100 }, ttcC: { '2025-03': 12000 } }) })); // 🔴 LOT CG1

const { GET, POST } = await import('./route');
const get = (q: string) => GET(new Request(`http://x/api/admin/transaction?${q}`));
const post = (corps: unknown) => POST(new Request('http://x/api/admin/transaction', { method: 'POST', body: JSON.stringify(corps) }));

beforeEach(() => {
  vi.clearAllMocks();
  garde.mockResolvedValue({ auteurId: 3 });
  repo.transactionDisponible.mockResolvedValue(true);
  for (const f of [repo.lireVentes, repo.lireRetrocessions, repo.lireARattacher, repo.lireGestion, repo.lireJournal]) f.mockResolvedValue([]);
});

describe('la barrière', () => {
  it('un refus de la garde est rendu tel quel, sans lecture ni écriture', async () => {
    garde.mockResolvedValue({ refus: new Response('interdit', { status: 403 }) });
    expect((await get('vue=societe&societe=macj')).status).toBe(403);
    expect((await post({ action: 'annuler', journalId: 1 })).status).toBe(403);
    expect(repo.lireVentes).not.toHaveBeenCalled();
    expect(repo.annulerGeste).not.toHaveBeenCalled();
  });
});

describe('les lectures', () => {
  it('sans la migration : listes vides, « disponible: false » ; la location reste lue', async () => {
    repo.transactionDisponible.mockResolvedValue(false);
    const s = await (await get('vue=societe&societe=criterimmo')).json();
    expect(s.data).toMatchObject({ disponible: false, ventes: [], retrocessions: [], aRattacher: [] });
    const g = await (await get('vue=global')).json();
    expect(g.data).toMatchObject({ disponible: false, ventes: [], gestion: [], location: { '2025-03': 100 }, locationTtcC: { '2025-03': 12000 } });
    expect(repo.lireVentes).not.toHaveBeenCalled();
  });
  it('une société inconnue, une entité de journal inconnue : 400', async () => {
    expect((await get('vue=societe&societe=autre')).status).toBe(400);
    expect((await get('vue=journal&entite=admin_utilisateur&id=1')).status).toBe(400);
  });
});

describe('les gestes', () => {
  it('une saisie illisible est refusée (422) avec son motif, sans écrire', async () => {
    const r = await post({ action: 'vente-saisir', vente: { societe: 'macj', libelle: '', honorairesTtc: 1, statut: 'vendue', annee: 2025 } });
    expect(r.status).toBe(422);
    expect((await r.json()).motif).toMatch(/libellé/);
    expect(repo.creerVente).not.toHaveBeenCalled();
  });
  it('le rattachement d’une rétrocession passe la vente (ou null : « à répartir ») et l’auteur', async () => {
    repo.rattacherRetro.mockResolvedValue({ ok: true });
    expect((await post({ action: 'retro-rattacher', id: 4, venteId: null })).status).toBe(200);
    expect(repo.rattacherRetro).toHaveBeenCalledWith(4, null, { id: 3, libelle: 'arno' });
    await post({ action: 'retro-rattacher', id: 4, venteId: 12 });
    expect(repo.rattacherRetro).toHaveBeenLastCalledWith(4, 12, { id: 3, libelle: 'arno' });
  });
  it('🔴 D38 — le statut d’une rétrocession : administrateurs seulement (403 sinon, rien n’est écrit) ; Particulier, Professionnel ou null (la règle)', async () => {
    repo.statutRetro.mockResolvedValue({ ok: true });
    admin.mockResolvedValueOnce(false);
    expect((await post({ action: 'retro-statut', id: 4, statut: 'professionnel' })).status).toBe(403);
    expect(repo.statutRetro).not.toHaveBeenCalled();
    expect((await post({ action: 'retro-statut', id: 4, statut: 'autre' })).status).toBe(400);
    expect((await post({ action: 'retro-statut', id: 4, statut: 'professionnel' })).status).toBe(200);
    expect(repo.statutRetro).toHaveBeenLastCalledWith(4, 'professionnel', { id: 3, libelle: 'arno' });
    await post({ action: 'retro-statut', id: 4, statut: null });
    expect(repo.statutRetro).toHaveBeenLastCalledWith(4, null, { id: 3, libelle: 'arno' });
    expect(admin).toHaveBeenCalledWith(3);
  });
  it('la gestion du mois : mois invalide refusé ; sinon transmise lue', async () => {
    expect((await post({ action: 'gestion-enregistrer', annee: 2025, mois: 13, gestion: {} })).status).toBe(400);
    repo.enregistrerGestion.mockResolvedValue({ ok: true });
    await post({ action: 'gestion-enregistrer', annee: 2025, mois: 5, gestion: { nbLots: '286', honorairesHt: '15345,12' } });
    expect(repo.enregistrerGestion).toHaveBeenCalledWith(2025, 5, { nbLots: 286, honorairesHt: 15345.12, adhocHt: null, mongaHt: null, salarieHt: null, resteHt: null, note: null }, { id: 3, libelle: 'arno' });
  });
  it('action inconnue : 400', async () => {
    expect((await post({ action: 'supprimer', id: 1 })).status).toBe(400);
  });
});

// ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — LES SALAIRES NE SORTENT PLUS PAR LE JOURNAL NI PAR « ANNULER » ══════════════════════════════════════
describe('🔴 confidentialité des salaires : le journal et « Annuler » (compte SANS « Les coûts »)', () => {
  const GESTES = [
    { id: 12, action: 'modification', avant: { nb_lots: 240, honoraires_ht: 16000, salarie_ht: 2688.91, reste_ht: 9000 }, apres: { nb_lots: 241, honoraires_ht: 16184.63, salarie_ht: 2750, reste_ht: 9100 }, commentaire: null, auteur: 'arno', le: '2026-03-02T10:00:00.000Z', annuleJournalId: null, annulePar: null },
  ];
  const salaire = (compteId: number) => ({ id: compteId, societe: 'criterimmo', famille: 'gestion', poste: 'salaires', annee: 2026, mois: 2, montantHt: 2000, compteId, compteLibelle: 'x', libelle: null, version: 1 });

  beforeEach(() => {
    repo.lireJournal.mockResolvedValue(GESTES);
    repo.lireMoisDeLaLigne.mockResolvedValue({ annee: 2026, mois: 2 });
    repo.lireCoutsLignes.mockResolvedValue([]);
  });

  it('l’historique d’un mois de gestion ne rend ni le salaire ni le « reste » (un seul salarié, ou nombre inconnu)', async () => {
    const corps = await (await get('vue=journal&entite=gestion_mois&id=7')).json();
    expect(corps.etat).toBe('ok');
    expect(corps.data[0].avant).toEqual({ nb_lots: 240, honoraires_ht: 16000 });
    expect(corps.data[0].apres).toEqual({ nb_lots: 241, honoraires_ht: 16184.63 });
    expect(JSON.stringify(corps)).not.toContain('2688.91');
    expect(JSON.stringify(corps)).not.toContain('2750');
    repo.lireCoutsLignes.mockResolvedValue([salaire(4)]);
    expect(JSON.stringify(await (await get('vue=journal&entite=gestion_mois&id=7')).json())).not.toContain('2688.91');
  });

  it('les salaires de la Location ne sortent pas non plus', async () => {
    repo.lireJournal.mockResolvedValue([{ ...GESTES[0], avant: { salaires_ht: 3100, note: null }, apres: { salaires_ht: 3300, note: 'mars' } }]);
    const corps = await (await get('vue=journal&entite=location_salaires_mois&id=3')).json();
    expect(corps.data[0].apres).toEqual({ note: 'mars' });
    expect(JSON.stringify(corps)).not.toContain('3300');
  });

  it('même règle que les vues : un mois à deux salariés au moins est rendu tel quel (agrégat non masqué)', async () => {
    repo.lireCoutsLignes.mockResolvedValue([salaire(4), salaire(5)]);
    const corps = await (await get('vue=journal&entite=gestion_mois&id=7')).json();
    expect(corps.data[0].avant.salarie_ht).toBe(2688.91);
  });

  it('un compte « Les coûts » reçoit tout, comme avant ; le journal d’une vente n’est jamais touché', async () => {
    voitCouts.mockResolvedValue(true);
    expect((await (await get('vue=journal&entite=gestion_mois&id=7')).json()).data[0].avant.salarie_ht).toBe(2688.91);
    voitCouts.mockResolvedValue(false);
    repo.lireJournal.mockResolvedValue([{ ...GESTES[0], avant: { libelle: 'a', honoraires_ttc: 10 }, apres: { libelle: 'b', honoraires_ttc: 12 } }]);
    expect((await (await get('vue=journal&entite=vente&id=7')).json()).data[0].apres).toEqual({ libelle: 'b', honoraires_ttc: 12 });
    expect(repo.lireMoisDeLaLigne).not.toHaveBeenCalled();
  });

  it.each([
    ['une ligne de coût', { entite: 'cout_ligne', avant: { montant_ht: 2000 }, apres: { montant_ht: 2500 } }],
    ['la validation d’un poste de coût', { entite: 'cout_validation', avant: { retire_le: null }, apres: { retire_le: 'x' } }],
    ['les salaires de la Location', { entite: 'location_salaires_mois', avant: { salaires_ht: 1 }, apres: { salaires_ht: 2 } }],
    ['un mois de gestion dont le salaire a changé', { entite: 'gestion_mois', avant: { salarie_ht: 1, nb_lots: 2 }, apres: { salarie_ht: 3, nb_lots: 2 } }],
  ])('« Annuler » refuse de défaire %s : 403, rien n’est annulé', async (_cas, geste) => {
    repo.lireGesteDuJournal.mockResolvedValue(geste);
    const r = await post({ action: 'annuler', journalId: 99 });
    expect(r.status).toBe(403);
    expect((await r.json()).etat).toBe('refus');
    expect(repo.annulerGeste).not.toHaveBeenCalled();
  });

  it('« Annuler » reste possible sur ses propres gestes : une vente, ou un mois de gestion sans changement de salaire', async () => {
    repo.annulerGeste.mockResolvedValue({ ok: true });
    repo.lireGesteDuJournal.mockResolvedValue({ entite: 'vente', avant: { libelle: 'a' }, apres: { libelle: 'b' } });
    expect((await post({ action: 'annuler', journalId: 5 })).status).toBe(200);
    repo.lireGesteDuJournal.mockResolvedValue({ entite: 'gestion_mois', avant: { salarie_ht: 1, nb_lots: 2 }, apres: { salarie_ht: 1, nb_lots: 3 } });
    expect((await post({ action: 'annuler', journalId: 6 })).status).toBe(200);
    expect(repo.annulerGeste).toHaveBeenCalledTimes(2);
  });

  it('un compte « Les coûts » annule tout, comme avant (le geste n’est même pas relu)', async () => {
    voitCouts.mockResolvedValue(true);
    repo.annulerGeste.mockResolvedValue({ ok: true });
    expect((await post({ action: 'annuler', journalId: 99 })).status).toBe(200);
    expect(repo.lireGesteDuJournal).not.toHaveBeenCalled();
  });
});
