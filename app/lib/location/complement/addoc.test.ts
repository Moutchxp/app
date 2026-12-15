import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026, après-midi) LE DÉCOMPTE DE CHARGES ANNUEL, ENVOYÉ AUSSITÔT À ADDOC ═══════════════════════════════════════════════════════════════
 * « il faut envoyer immédiatement ce document à Addoc gestion […] un mail spécifique, qui explique qu'ils trouveront en pièce jointe le décompte de charges
 * annuelle du bien (adresse et nom du propriétaire), et le nom du locataire en attente de restitution des 20 % (case cochée à la sortie du locataire). »
 * La composition (PURE) — 0, 1 et 2 locataires en attente ; l'adresse réglée ; puis l'envoi (base doublée : routage par fragments, paramètres liés).
 * La base réelle (un seul envoi automatique par fichier, l'index unique, « Renvoyer ») : `addoc.itest.ts`.
 */
const base = vi.hoisted(() => ({ pieces: [] as Record<string, unknown>[], locataires: [] as Record<string, unknown>[], lignes: [] as unknown[][], journal: [] as unknown[] }));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, p: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('information_schema.columns')) return { rows: [{ n: 1 }] };
    if (s.includes('FROM location_complement_demande WHERE id = $1')) return { rows: [{ lot_id: '9', public_nom: 'Dupont', public_prenom: 'Paul', public_adresse: '8 rue _TEST ADDOC, 92400 Courbevoie' }] };
    if (s.includes('FROM location_complement_piece p') && s.includes('p.cle = $2')) return { rows: base.pieces };
    if (s.includes("valeurs ->> 'decompteAgo'")) return { rows: [{ ago: '2026-06-12' }] };
    if (s.includes('FROM gestion_location_sortie_validee s')) return { rows: base.locataires };
    if (s.includes('INSERT INTO location_complement_piece_addoc')) { base.lignes.push(p); return { rows: [] }; }
    return { rows: [] };
  }),
  withTransaction: vi.fn(),
}));
vi.mock('../sondeLocation', () => ({ colonneExisteMemo: vi.fn(async () => true), oublierSchemaLocation: vi.fn() }));
vi.mock('../restitutionVingtRepo', () => ({ restitutionVingtDisponible: vi.fn(async () => true), SQL_SANS_RESTITUTION_EN_COURS: 'TRUE' }));
vi.mock('./demandeRepo', () => ({ journaliser: vi.fn(async (_q: unknown, o: unknown) => { base.journal.push(o); }) }));

import { ADRESSE_ADDOC_DEFAUT, htmlAddoc, objetAddoc, PHRASE_AUCUN_LOCATAIRE, texteAddoc, verifierAdresseAddoc, type DonneesAddoc } from './addoc';
import { envoyerDecompteAAddoc, locatairesEnAttenteDeRestitution, type DepsAddoc } from './addocRepo';

const D: DonneesAddoc = { adresse: '8 rue _TEST ADDOC, 92400 Courbevoie', proprietaire: { nom: 'Dupont', prenom: 'Paul' }, dateAgo: '2026-06-12', locataires: [],
  fichiers: ['_TEST décompte 2025.pdf'] };

describe('🔴🔴 le mail à Addoc (PUR)', () => {
  it('l’objet : « Décompte de charges annuelle — <adresse du bien> — <propriétaire> » ; en plusieurs mails, numéroté', () => {
    expect(objetAddoc(D)).toBe('Décompte de charges annuelle — 8 rue _TEST ADDOC, 92400 Courbevoie — DUPONT Paul');
    expect(objetAddoc({ ...D, partie: { index: 2, total: 2 } })).toBe('Décompte de charges annuelle — 8 rue _TEST ADDOC, 92400 Courbevoie — DUPONT Paul (2/2)');
  });
  it('AUCUN locataire en attente : la phrase exacte ; la date de l’AGO ; la pièce jointe ; signé Service Gestion', () => {
    const t = texteAddoc(D);
    expect(t).toContain('Vous trouverez en pièce jointe le décompte de charges annuelle du bien 8 rue _TEST ADDOC, 92400 Courbevoie, propriétaire DUPONT Paul.');
    expect(t).toContain('Date de l’AGO qui l’a validé : 12/06/2026.');
    expect(t).toContain(PHRASE_AUCUN_LOCATAIRE);
    expect(PHRASE_AUCUN_LOCATAIRE).toBe('Aucun locataire en attente de restitution des 20 % n’est enregistré pour ce bien.');
    expect(t).toContain('Pièce(s) jointe(s) : _TEST décompte 2025.pdf');
    expect(t.endsWith('Bien cordialement,\nService Gestion')).toBe(true);
  });
  it('UN locataire, puis DEUX : leur nom et leur date de sortie ; sans date d’AGO connue : rien n’est dit d’elle', () => {
    const un = texteAddoc({ ...D, locataires: [{ noms: ['MARTIN Léa'], dateSortie: '2026-04-30' }] });
    expect(un).toContain('Locataire(s) en attente de restitution des 20 % pour ce bien :\n  • MARTIN Léa — sortie le 30/04/2026');
    expect(un).not.toContain(PHRASE_AUCUN_LOCATAIRE);
    const deux = texteAddoc({ ...D, dateAgo: null, locataires: [{ noms: ['MARTIN Léa', 'MARTIN Hugo'], dateSortie: '2026-04-30' }, { noms: ['DURAND Zoé'], dateSortie: '2025-09-15' }] });
    expect(deux).toContain('  • MARTIN Léa, MARTIN Hugo — sortie le 30/04/2026\n  • DURAND Zoé — sortie le 15/09/2025');
    expect(deux).not.toContain('Date de l’AGO');
    const h = htmlAddoc({ ...D, locataires: [{ noms: ['<b>X</b>'], dateSortie: '2026-04-30' }] }, '<p>signature</p>');
    expect(h).toContain('&lt;b&gt;X&lt;/b&gt; — sortie le 30/04/2026');
    expect(h.endsWith('<p>signature</p>')).toBe(true);
  });
  it('le détail du bien (point 8), quand il est connu, suit l’adresse', () => {
    expect(texteAddoc({ ...D, detail: 'appartement, 3e étage, lot n° 12' })).toContain('du bien 8 rue _TEST ADDOC, 92400 Courbevoie (appartement, 3e étage, lot n° 12), propriétaire');
  });
  it('l’adresse réglée : vide → l’adresse par défaut ; sinon une adresse e-mail valable', () => {
    expect(ADRESSE_ADDOC_DEFAUT).toBe('gestion.criterimmo@gmail.com');
    expect([verifierAdresseAddoc(''), verifierAdresseAddoc('  Compta@Exemple.TEST '), verifierAdresseAddoc('pas une adresse')]).toEqual([
      { ok: true, adresse: null }, { ok: true, adresse: 'compta@exemple.test' }, { ok: false, motif: 'L’adresse d’Addoc n’est pas une adresse e-mail valable.' }]);
  });
});

describe('🔴🔴 l’envoi (base doublée)', () => {
  const fausses = (o: Partial<DepsAddoc> = {}) => {
    const envois: Parameters<DepsAddoc['envoyer']>[0][] = [];
    const classes: unknown[] = [];
    const deps: DepsAddoc = {
      envoyer: async (m) => { envois.push(m); return { ok: true, a: m.a, redirige: false, gmailId: 'g-addoc' }; },
      octets: async (cle) => new TextEncoder().encode(`%PDF ${cle}`), adresse: async () => 'compta@exemple.test', signature: async () => '<p>Gestion</p>',
      classer: async (x) => { classes.push(x); return { messageId: 4242, classe: true, motif: null }; },
      ...o,
    };
    return { deps, envois, classes };
  };
  beforeEach(() => {
    base.pieces = [{ id: '31', nom: '_TEST décompte 2025.pdf', type_mime: 'application/pdf', taille: 5000, cle_stockage: 'k31', reponse_id: '240' }];
    base.locataires = []; base.lignes = []; base.journal = [];
  });
  it('automatique : UN mail, à Addoc SEUL, le décompte joint ; chaque fichier noté « envoyé, automatique » ; classé sur le bien ; journalisé', async () => {
    base.locataires = [{ date_sortie: '2026-04-30', noms: ['MARTIN Léa'] }];
    const f = fausses();
    expect(await envoyerDecompteAAddoc({ demandeId: 5, reponseId: 240, automatique: true, auteur: { id: null, libelle: 'auto' } }, f.deps)).toEqual({ etat: 'envoye', fichiers: 1, mails: 1 });
    expect(f.envois.map((m) => [m.a, m.cc, m.objet, (m.pieces ?? []).map((x) => [x.nom, x.typeMime])])).toEqual([[['compta@exemple.test'], undefined,
      'Décompte de charges annuelle — 8 rue _TEST ADDOC, 92400 Courbevoie — DUPONT Paul', [['_TEST décompte 2025.pdf', 'application/pdf']]]]);
    expect(f.envois[0]!.texte).toContain('  • MARTIN Léa — sortie le 30/04/2026');
    expect(f.envois[0]!.texte).toContain('Date de l’AGO qui l’a validé : 12/06/2026.');
    expect(f.classes).toEqual([{ gmailId: 'g-addoc', lotId: 9, sorte: 'addoc' }]);
    expect(base.lignes.map((p) => [p[0], p[2], p[3], p[4], p[6]])).toEqual([[31, 'envoye', true, 'compta@exemple.test', 4242]]);
    expect(base.journal).toEqual([expect.objectContaining({ evenement: 'mail_addoc', resultat: 'envoye', detail: expect.objectContaining({ automatique: true, pieces: [31] }) })]);
  });
  it('un refus de la messagerie : noté « échec » avec son motif (l’alerte de l’écran) ; rendu, jamais levé', async () => {
    const f = fausses({ envoyer: async () => ({ ok: false, motif: 'adresse refusée' }) });
    expect(await envoyerDecompteAAddoc({ demandeId: 5, reponseId: 240, automatique: true, auteur: { id: null, libelle: 'auto' } }, f.deps)).toEqual({ etat: 'echec', motif: 'adresse refusée' });
    expect(base.lignes.map((p) => [p[0], p[2], p[3], p[5]])).toEqual([[31, 'echec', true, 'adresse refusée']]);
  });
  it('aucun décompte dans la réponse (ou déjà envoyé automatiquement) : rien ne part', async () => {
    base.pieces = [];
    const f = fausses();
    expect(await envoyerDecompteAAddoc({ demandeId: 5, reponseId: 241, automatique: true, auteur: { id: null, libelle: 'auto' } }, f.deps)).toEqual({ etat: 'rien', motif: 'Aucun décompte à envoyer à Addoc.' });
    expect(f.envois).toEqual([]);
  });
  it('les locataires en attente : ceux des sorties « 20 % retenus » du bien, toujours sorties, sans restitution en cours', async () => {
    base.locataires = [{ date_sortie: '2026-04-30', noms: ['MARTIN Léa', 'MARTIN Hugo'] }, { date_sortie: '2025-09-15', noms: null }];
    expect(await locatairesEnAttenteDeRestitution(9)).toEqual([{ noms: ['MARTIN Léa', 'MARTIN Hugo'], dateSortie: '2026-04-30' }, { noms: [], dateSortie: '2025-09-15' }]);
  });
});
