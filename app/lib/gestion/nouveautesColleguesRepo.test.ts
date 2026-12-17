import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 Arno (13/12/2026, migration 556) — les nouveautés des collègues, côté base : qui voit quoi (le créateur seulement), comment une ligne
 * se résume (« 2 commentaires et 1 étape »), la visite (la précédente rendue, la nouvelle écrite, rien d'effacé), la modification notée. On
 * vérifie le COMPORTEMENT (paramètres liés, résultats rendus), jamais la forme d'une requête. ══
 */
const { requetes, reponses, disponible } = vi.hoisted(() => ({
  requetes: [] as { sql: string; p: unknown[] }[],
  reponses: [] as unknown[][],
  disponible: { oui: true },
}));
vi.mock('server-only', () => ({}));
vi.mock('../db/client', () => {
  const q = (sql: string, p: unknown[] = []) => { requetes.push({ sql: sql.replace(/\s+/g, ' '), p }); return Promise.resolve({ rows: reponses.shift() ?? [] }); };
  return { query: q, withTransaction: (f: (x: typeof q) => unknown) => f(q) };
});
// 🔴 (17/12/2026) la 576 (« Vu » par élément) : absente ici — ces épreuves sont celles du « vu » par la visite (556), qui reste la règle sans elle
vi.mock('./schema', () => ({ nouveautesColleguesDisponibles: async () => disponible.oui, vusParElementDisponibles: async () => false }));

import { enregistrerVisite, noterModificationEtape, nouveautesDeLaFrise, resumesNouveautes } from './nouveautesColleguesRepo';

const ARNO = { id: 2, libelle: 'a.jorel@exemple.test' };
beforeEach(() => { requetes.length = 0; reponses.length = 0; disponible.oui = true; });

describe('🔴🔴 les lignes à cercler (le créateur seulement, non vues)', () => {
  it('une ligne se résume par événement : commentaires (points) et étapes (carrés) DISTINCTS, auteurs, ajoutés ou modifiés', async () => {
    reponses.push([
      { evenement: '7', etape: '11', type: 'note', geste: 'ajout', prenom: 'Alexandra', nom: 'Da Silva', libelle: 'a.dasilva@exemple.test' },
      { evenement: '7', etape: '11', type: 'note', geste: 'modification', prenom: 'Alexandra', nom: 'Da Silva', libelle: 'a.dasilva@exemple.test' },
      { evenement: '7', etape: '12', type: 'devis_recu', geste: 'modification', prenom: 'Cédric', nom: 'Martin', libelle: 'c@exemple.test' },
      { evenement: '9', etape: '30', type: 'facture', geste: 'ajout', prenom: null, nom: null, libelle: 'ancien.compte@exemple.test' },
    ]);
    const m = await resumesNouveautes(ARNO, [7, 9, 7, 0, -1]);
    expect(requetes).toHaveLength(1);
    expect(requetes[0].p).toEqual([[7, 9], 2]);
    expect(m.get(7)).toEqual({ commentaires: 1, etapes: 1, auteurs: ['Alexandra DA SILVA', 'Cédric MARTIN'], gestes: ['ajout', 'modification'] });
    expect(m.get(9)).toEqual({ commentaires: 1, etapes: 0, auteurs: ['ancien.compte@exemple.test'], gestes: ['ajout'] });
  });

  it('🔴 (Arno, 13/12/2026) un « Échange téléphonique » posé par un collègue compte comme un commentaire (un point), comme les autres types', async () => {
    reponses.push([
      { evenement: '8', etape: '40', type: 'echange_telephonique', geste: 'ajout', prenom: 'Essai', nom: '_TEST Collègue', libelle: 'collegue@exemple.test' },
    ]);
    const m = await resumesNouveautes(ARNO, [8]);
    expect(m.get(8)).toEqual({ commentaires: 1, etapes: 0, auteurs: ['Essai _TEST COLLÈGUE'], gestes: ['ajout'] });
  });

  it('la comparaison au créateur et le seuil sont dans la requête : le n° de session est lié (personne d’autre ne voit rien)', async () => {
    reponses.push([]);
    expect((await resumesNouveautes({ id: 8, libelle: 'x' }, [7])).size).toBe(0);
    expect(requetes[0].p).toEqual([[7], 8]);
    expect(requetes[0].sql).toContain('gestion_evenement_visite');
    expect(requetes[0].sql).toContain('gestion_nouveautes_depart');
  });

  it('sans la migration 556, sans compte, ou sans événement : rien n’est lu', async () => {
    disponible.oui = false;
    expect((await resumesNouveautes(ARNO, [7])).size).toBe(0);
    disponible.oui = true;
    expect((await resumesNouveautes({ id: null, libelle: 'x' }, [7])).size).toBe(0);
    expect((await resumesNouveautes(ARNO, [])).size).toBe(0);
    expect(requetes).toHaveLength(0);
  });
});

describe('🔴🔴 la frise du créateur : les actions des collègues par élément', () => {
  it('le créateur : par élément, ajouts et modifications avec leur auteur (« Prénom NOM ») et leur instant', async () => {
    reponses.push([{ createur: '2', depuis: '2026-12-13T18:00:00.000Z' }]);
    reponses.push([
      { etape: '11', geste: 'ajout', prenom: 'Alexandra', nom: 'Da Silva', libelle: 'a@exemple.test', le: '2026-12-14T08:00:00.000Z' },
      { etape: '11', geste: 'modification', prenom: 'Cédric', nom: 'Martin', libelle: 'c@exemple.test', le: '2026-12-14T10:00:00.000Z' },
      { etape: '12', geste: 'ajout', prenom: 'Cédric', nom: 'Martin', libelle: 'c@exemple.test', le: '2026-12-14T09:00:00.000Z' },
    ]);
    const n = await nouveautesDeLaFrise(50, ARNO, [11, 12, 13]);
    expect(requetes[1].p).toEqual([[11, 12, 13], 2]);
    expect(n).toEqual({ depuis: '2026-12-13T18:00:00.000Z', actions: {
      11: [{ geste: 'ajout', par: 'Alexandra DA SILVA', le: '2026-12-14T08:00:00.000Z' }, { geste: 'modification', par: 'Cédric MARTIN', le: '2026-12-14T10:00:00.000Z' }],
      12: [{ geste: 'ajout', par: 'Cédric MARTIN', le: '2026-12-14T09:00:00.000Z' }],
    } });
  });
  it('un autre compte que le créateur : rien (null), et rien d’autre n’est lu', async () => {
    reponses.push([{ createur: '2', depuis: '2026-12-13T18:00:00.000Z' }]);
    expect(await nouveautesDeLaFrise(50, { id: 8, libelle: 'x' }, [11])).toBeNull();
    expect(requetes).toHaveLength(1);
  });
});

describe('🔴🔴 la visite : la précédente rendue, la nouvelle écrite — rien n’est effacé', () => {
  it('rend la visite PRÉCÉDENTE (seuil pendant la visite) et AJOUTE une ligne (la personne, l’événement)', async () => {
    reponses.push([{ createur: '2', precedente: '2026-12-14T07:00:00.000Z', depuis: '2026-12-13T18:00:00.000Z' }]);
    reponses.push([]);
    expect(await enregistrerVisite(50, ARNO)).toEqual({ precedente: '2026-12-14T07:00:00.000Z', estCreateur: true, depuis: '2026-12-13T18:00:00.000Z' });
    expect(requetes[1].sql).toContain('INSERT INTO gestion_evenement_visite');
    expect(requetes[1].p).toEqual([50, 2]);
    expect(requetes.some((r) => /\b(UPDATE|DELETE)\b/.test(r.sql))).toBe(false);
  });
  it('un autre compte : la visite est enregistrée aussi, mais il n’est pas le créateur', async () => {
    reponses.push([{ createur: '2', precedente: null, depuis: '2026-12-13T18:00:00.000Z' }]);
    reponses.push([]);
    expect(await enregistrerVisite(50, { id: 8, libelle: 'x' })).toEqual({ precedente: null, estCreateur: false, depuis: '2026-12-13T18:00:00.000Z' });
  });
  it('événement inconnu, compte inconnu, sans la 556 : rien n’est écrit', async () => {
    reponses.push([]);
    expect(await enregistrerVisite(999, ARNO)).toBeNull();
    expect(requetes.filter((r) => r.sql.startsWith('INSERT'))).toHaveLength(0);
    expect(await enregistrerVisite(50, { id: null, libelle: 'x' })).toBeNull();
    disponible.oui = false;
    expect(await enregistrerVisite(50, ARNO)).toBeNull();
    expect(requetes.filter((r) => r.sql.startsWith('INSERT'))).toHaveLength(0);
  });
});

describe('🔴🔴 la modification notée (ajout seul)', () => {
  it('une ligne : l’élément, la personne (n° et libellé), le geste', async () => {
    await noterModificationEtape(11, { id: 8, libelle: ' c.martin@exemple.test ' }, 'modification');
    expect(requetes[0].sql).toContain('INSERT INTO gestion_etape_modification');
    expect(requetes[0].p).toEqual([11, 8, 'c.martin@exemple.test', 'modification']);
  });
  it('sans compte (ou sans la 556) : rien n’est noté — une modification d’un inconnu n’est jamais signalée', async () => {
    await noterModificationEtape(11, { id: null, libelle: 'accès de secours' }, 'montant');
    disponible.oui = false;
    await noterModificationEtape(11, { id: 8, libelle: 'x' }, 'correction');
    expect(requetes).toHaveLength(0);
  });
});
