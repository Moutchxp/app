import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026) LE DÉCOMPTE DE CHARGES ANNUEL, ENVOYÉ AUX DESTINATAIRES RÉGLÉS ═══════════════════════════════════════════════════════════════════
 * « une option automatique ou non pour l'envoi automatique aux destinataires notifiés, saisis en dessous. Ne pas écrire [le nom du destinataire] en dur. Pour
 * chaque destinataire mettre 2 champs de saisie l'un à côté de l'autre, le premier pour le nom du destinataire et le second pour l'adresse mail. On peut mettre
 * autant de contacts que l'on veut. » — le réglage, le mail (PUR) ; puis l'envoi (base doublée : routage par fragments, paramètres liés). La base réelle
 * (la reprise du réglage, un seul envoi automatique par fichier et par destinataire, l'index unique) : `envoiDecompte.itest.ts`.
 */
const base = vi.hoisted(() => ({ pieces: [] as Record<string, unknown>[], deja: [] as Record<string, unknown>[], locataires: [] as Record<string, unknown>[],
  lignes: [] as unknown[][], reglages: [] as unknown[][], journal: [] as Record<string, unknown>[] }));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, p: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('FROM location_complement_demande WHERE id = $1')) return { rows: [{ lot_id: '9', public_nom: 'Dupont', public_prenom: 'Paul', public_adresse: '8 rue _TEST DECOMPTE, 92400 Courbevoie' }] };
    if (s.includes('FROM location_complement_piece p') && s.includes('p.cle = $2')) return { rows: base.pieces };
    if (s.includes('bool_or(automatique) AS auto')) return { rows: base.deja };
    if (s.includes("valeurs ->> 'decompteAgo'")) return { rows: [{ ago: '2026-06-12' }] };
    if (s.includes('FROM gestion_location_sortie_validee s')) return { rows: base.locataires };
    if (s.includes('INSERT INTO location_complement_envoi_decompte')) { base.lignes.push(p); return { rows: [] }; }
    if (s.includes('INSERT INTO location_complement_envoi_reglage')) { base.reglages.push(p); return { rows: [] }; }
    return { rows: [] };
  }),
  withTransaction: vi.fn(),
}));
vi.mock('../sondeLocation', () => ({ colonneExisteMemo: vi.fn(async () => true), oublierSchemaLocation: vi.fn() }));
vi.mock('../restitutionVingtRepo', () => ({ restitutionVingtDisponible: vi.fn(async () => true), SQL_SANS_RESTITUTION_EN_COURS: 'TRUE' }));
vi.mock('./demandeRepo', () => ({ journaliser: vi.fn(async (_q: unknown, o: Record<string, unknown>) => { base.journal.push(o); }) }));

import {
  destinatairesLus, htmlEnvoiDecompte, memeReglage, MOT_AUCUN_DESTINATAIRE, objetEnvoiDecompte, PHRASE_AUCUN_LOCATAIRE, suiviParDestinataire, texteEnvoiDecompte,
  texteSuiviDestinataire, TITRE_ENVOI_DECOMPTE, verifierReglageEnvoiDecompte, type DonneesEnvoiDecompte,
} from './envoiDecompte';
import { envoyerDecompte, envoyerDecompteALaMain, enregistrerReglageEnvoiDecompte, locatairesEnAttenteDeRestitution, type DepsEnvoiDecompte, type ReglageEnvoiDecompteLu } from './envoiDecompteRepo';

const COMPTABLE = { nom: '_TEST COMPTABLE', email: 'comptable.essai@exemple.test' };
const SYNDIC = { nom: '_TEST SYNDIC', email: 'syndic.essai@exemple.test' };
const D: DonneesEnvoiDecompte = { destinataire: { nom: COMPTABLE.nom }, adresse: '8 rue _TEST DECOMPTE, 92400 Courbevoie', proprietaire: { nom: 'Dupont', prenom: 'Paul' },
  dateAgo: '2026-06-12', locataires: [], fichiers: ['_TEST décompte 2025.pdf'] };

describe('🔴🔴 le réglage : automatique ou manuel ; autant de destinataires qu’on veut, chacun un nom ET une adresse', () => {
  it('le titre du bloc ; le mode exigé ; une ligne entièrement vide, ignorée ; le nom et l’adresse nettoyés', () => {
    expect(TITRE_ENVOI_DECOMPTE).toBe('Envoi automatique du décompte de charges annuel');
    expect(verifierReglageEnvoiDecompte({ destinataires: [] })).toEqual({ ok: false, motif: 'Choisissez « Automatique » ou « Manuel ».' });
    expect(verifierReglageEnvoiDecompte({ automatique: false, destinataires: [{ nom: '  _TEST   COMPTABLE ', email: ' Comptable.Essai@Exemple.TEST ' }, { nom: '', email: '' }] }))
      .toEqual({ ok: true, reglage: { automatique: false, destinataires: [COMPTABLE] } });
    expect(verifierReglageEnvoiDecompte({ automatique: true, destinataires: [] })).toEqual({ ok: true, reglage: { automatique: true, destinataires: [] } });
  });
  it('les refus : un nom sans adresse, une adresse sans nom, une adresse fausse, deux fois la même adresse', () => {
    expect(verifierReglageEnvoiDecompte({ automatique: true, destinataires: [{ nom: '', email: 'x@exemple.test' }] })).toEqual({ ok: false, motif: 'Le nom du destinataire n° 1 manque.' });
    expect(verifierReglageEnvoiDecompte({ automatique: true, destinataires: [COMPTABLE, { nom: '_TEST SYNDIC', email: '' }] })).toEqual({ ok: false, motif: 'L’adresse e-mail de _TEST SYNDIC manque.' });
    expect(verifierReglageEnvoiDecompte({ automatique: true, destinataires: [{ nom: '_TEST SYNDIC', email: 'pas une adresse' }] }))
      .toEqual({ ok: false, motif: 'L’adresse e-mail de _TEST SYNDIC n’est pas une adresse valable.' });
    expect(verifierReglageEnvoiDecompte({ automatique: true, destinataires: [COMPTABLE, { nom: 'Autre', email: 'COMPTABLE.essai@exemple.test' }] }))
      .toEqual({ ok: false, motif: 'Deux destinataires ont la même adresse e-mail : comptable.essai@exemple.test.' });
  });
  it('sans limite : trente destinataires passent ; comparer deux réglages ; relire la liste gardée (seulement les lignes valables)', () => {
    const trente = Array.from({ length: 30 }, (_, i) => ({ nom: `_TEST ${i}`, email: `essai${i}@exemple.test` }));
    expect(verifierReglageEnvoiDecompte({ automatique: true, destinataires: trente })).toMatchObject({ ok: true, reglage: { destinataires: trente } });
    expect(memeReglage({ automatique: true, destinataires: [COMPTABLE] }, { automatique: true, destinataires: [{ ...COMPTABLE }] })).toBe(true);
    expect(memeReglage({ automatique: true, destinataires: [COMPTABLE] }, { automatique: false, destinataires: [COMPTABLE] })).toBe(false);
    expect(destinatairesLus([COMPTABLE, { nom: '', email: 'x@exemple.test' }, 'texte', { nom: 'Sans', email: 'faux' }])).toEqual([COMPTABLE]);
  });
});

describe('🔴🔴 le mail d’UN destinataire (PUR) : le même contenu pour tous, la salutation à son nom', () => {
  it('l’objet ; « Bonjour <nom>, » ; aucun locataire en attente : la phrase exacte ; la date de l’AGO ; la pièce jointe ; signé Service Gestion', () => {
    expect(objetEnvoiDecompte(D)).toBe('Décompte de charges annuelle — 8 rue _TEST DECOMPTE, 92400 Courbevoie — DUPONT Paul');
    expect(objetEnvoiDecompte({ ...D, partie: { index: 2, total: 2 } })).toBe('Décompte de charges annuelle — 8 rue _TEST DECOMPTE, 92400 Courbevoie — DUPONT Paul (2/2)');
    const t = texteEnvoiDecompte(D);
    expect(t.startsWith('Bonjour _TEST COMPTABLE,\n')).toBe(true);
    expect(t).toContain('Vous trouverez en pièce jointe le décompte de charges annuelle du bien 8 rue _TEST DECOMPTE, 92400 Courbevoie, propriétaire DUPONT Paul.');
    expect(t).toContain('Date de l’AGO qui l’a validé : 12/06/2026.');
    expect(t).toContain(PHRASE_AUCUN_LOCATAIRE);
    expect(t).toContain('Pièce(s) jointe(s) : _TEST décompte 2025.pdf');
    expect(t.endsWith('Bien cordialement,\nService Gestion')).toBe(true);
  });
  it('UN locataire, puis DEUX ; sans date d’AGO : rien n’en est dit ; le HTML échappe et finit par la signature', () => {
    expect(texteEnvoiDecompte({ ...D, locataires: [{ noms: ['MARTIN Léa'], dateSortie: '2026-04-30' }] })).toContain('Locataire(s) en attente de restitution des 20 % pour ce bien :\n  • MARTIN Léa — sortie le 30/04/2026');
    const deux = texteEnvoiDecompte({ ...D, dateAgo: null, locataires: [{ noms: ['MARTIN Léa', 'MARTIN Hugo'], dateSortie: '2026-04-30' }, { noms: ['DURAND Zoé'], dateSortie: '2025-09-15' }] });
    expect(deux).toContain('  • MARTIN Léa, MARTIN Hugo — sortie le 30/04/2026\n  • DURAND Zoé — sortie le 15/09/2025');
    expect(deux).not.toContain('Date de l’AGO');
    const h = htmlEnvoiDecompte({ ...D, destinataire: { nom: '<b>X</b>' } }, '<p>signature</p>');
    expect(h).toContain('Bonjour &lt;b&gt;X&lt;/b&gt;,');
    expect(h.endsWith('<p>signature</p>')).toBe(true);
    expect(texteEnvoiDecompte({ ...D, detail: 'appartement, 3e étage' })).toContain('du bien 8 rue _TEST DECOMPTE, 92400 Courbevoie (appartement, 3e étage), propriétaire');
  });
});

describe('🔴🔴 le suivi par destinataire (l’écran Compléments)', () => {
  it('chaque destinataire réglé, dans l’ordre : envoyé, en échec, pas encore ; puis un ancien destinataire qui l’a reçu', () => {
    const envois = [{ nom: '_TEST COMPTABLE', email: COMPTABLE.email, etat: 'envoye' as const, le: '2026-12-15T09:01:00.000Z', motif: null, automatique: true },
      { nom: '_TEST ANCIEN', email: 'ancien@exemple.test', etat: 'envoye' as const, le: '2026-12-14T09:01:00.000Z', motif: null, automatique: false }];
    const s = suiviParDestinataire(envois, [COMPTABLE, SYNDIC]);
    expect(s.map((x) => [x.nom, x.regle, texteSuiviDestinataire(x)])).toEqual([
      ['_TEST COMPTABLE', true, 'Envoyé à _TEST COMPTABLE le 15/12/2026 à 10h01'],
      ['_TEST SYNDIC', true, 'Pas encore envoyé à _TEST SYNDIC'],
      ['_TEST ANCIEN', false, 'Envoyé à _TEST ANCIEN le 14/12/2026 à 10h01 (à la main)'],
    ]);
    expect(texteSuiviDestinataire({ nom: '_TEST SYNDIC', email: SYNDIC.email, regle: true,
      dernier: { nom: '_TEST SYNDIC', email: SYNDIC.email, etat: 'echec', le: '2026-12-15T09:01:00.000Z', motif: 'adresse refusée', automatique: true } }))
      .toBe('Envoi à _TEST SYNDIC en échec le 15/12/2026 à 10h01 : adresse refusée');
    expect(MOT_AUCUN_DESTINATAIRE).toBe('Aucun destinataire n’est réglé pour l’envoi du décompte de charges : rien ne part (Location › Paramètres › Complément propriétaire).');
  });
});

describe('🔴🔴 l’envoi (base doublée)', () => {
  const reglage = (o: Partial<ReglageEnvoiDecompteLu> = {}): ReglageEnvoiDecompteLu => ({ disponible: true, automatique: true, destinataires: [COMPTABLE, SYNDIC], saisi: null, ...o });
  const fausses = (o: Partial<DepsEnvoiDecompte> = {}) => {
    const envois: Parameters<DepsEnvoiDecompte['envoyer']>[0][] = [];
    const classes: unknown[] = [];
    const deps: DepsEnvoiDecompte = {
      envoyer: async (m) => { envois.push(m); return { ok: true, a: m.a, redirige: false, gmailId: `g-${m.a[0]}` }; },
      octets: async (cle) => new TextEncoder().encode(`%PDF ${cle}`), reglage: async () => reglage(), signature: async () => '<p>Gestion</p>',
      classer: async (x) => { classes.push(x); return { messageId: 4242, classe: true, motif: null }; },
      ...o,
    };
    return { deps, envois, classes };
  };
  const AUTO = { id: null, libelle: 'auto' };
  beforeEach(() => {
    base.pieces = [{ id: '31', nom: '_TEST décompte 2025.pdf', type_mime: 'application/pdf', taille: 5000, cle_stockage: 'k31', reponse_id: '240' }];
    base.deja = []; base.locataires = []; base.lignes = []; base.reglages = []; base.journal = [];
  });
  it('AUTOMATIQUE : UN mail PAR destinataire (lui seul), à son nom, le décompte joint ; chaque envoi noté ; classés sur le bien ; journalisés', async () => {
    base.locataires = [{ date_sortie: '2026-04-30', noms: ['MARTIN Léa'] }];
    const f = fausses();
    const r = await envoyerDecompte({ demandeId: 5, reponseId: 240, automatique: true, auteur: AUTO }, f.deps);
    expect(r).toEqual({ etat: 'envoye', envois: [{ nom: COMPTABLE.nom, email: COMPTABLE.email, etat: 'envoye', fichiers: 1, mails: 1 },
      { nom: SYNDIC.nom, email: SYNDIC.email, etat: 'envoye', fichiers: 1, mails: 1 }] });
    expect(f.envois.map((m) => [m.a, m.cc, m.texte.split('\n')[0], (m.pieces ?? []).map((x) => x.nom)])).toEqual([
      [[COMPTABLE.email], undefined, 'Bonjour _TEST COMPTABLE,', ['_TEST décompte 2025.pdf']], [[SYNDIC.email], undefined, 'Bonjour _TEST SYNDIC,', ['_TEST décompte 2025.pdf']]]);
    expect(f.envois[0]!.objet).toBe(f.envois[1]!.objet);
    expect(f.envois[0]!.texte.split('\n').slice(1)).toEqual(f.envois[1]!.texte.split('\n').slice(1));
    expect(f.envois[0]!.texte).toContain('  • MARTIN Léa — sortie le 30/04/2026');
    expect(f.classes).toEqual([{ gmailId: `g-${COMPTABLE.email}`, lotId: 9, sorte: 'decompte' }, { gmailId: `g-${SYNDIC.email}`, lotId: 9, sorte: 'decompte' }]);
    expect(base.lignes.map((p) => [p[0], p[2], p[3], p[4], p[5], p[7]])).toEqual([[31, COMPTABLE.nom, COMPTABLE.email, 'envoye', true, 4242], [31, SYNDIC.nom, SYNDIC.email, 'envoye', true, 4242]]);
    expect(base.journal.map((j) => [j.evenement, j.resultat, (j.detail as Record<string, unknown>).destinataire])).toEqual([['envoi_decompte', 'envoye', COMPTABLE.nom], ['envoi_decompte', 'envoye', SYNDIC.nom]]);
  });
  it('JAMAIS deux envois automatiques du même fichier au même destinataire : déjà tenté pour l’un, l’autre seul le reçoit', async () => {
    base.deja = [{ piece_id: '31', email: COMPTABLE.email, auto: true, recu: false }];
    const f = fausses();
    expect(await envoyerDecompte({ demandeId: 5, reponseId: 240, automatique: true, auteur: AUTO }, f.deps)).toMatchObject({ etat: 'envoye', envois: [{ nom: SYNDIC.nom }] });
    expect(f.envois.map((m) => m.a)).toEqual([[SYNDIC.email]]);
    base.deja.push({ piece_id: '31', email: SYNDIC.email, auto: true, recu: true });
    expect(await envoyerDecompte({ demandeId: 5, reponseId: 240, automatique: true, auteur: AUTO }, f.deps)).toEqual({ etat: 'rien', motif: 'Aucun décompte à envoyer.' });
  });
  it('MANUEL : rien ne part à la réception ; AUCUN destinataire : rien ne part, le journal le dit', async () => {
    const m = fausses({ reglage: async () => reglage({ automatique: false }) });
    expect(await envoyerDecompte({ demandeId: 5, reponseId: 240, automatique: true, auteur: AUTO }, m.deps)).toEqual({ etat: 'rien',
      motif: 'Envoi manuel : le décompte part par le bouton « Envoyer le décompte aux destinataires ».' });
    expect(m.envois).toEqual([]);
    const v = fausses({ reglage: async () => reglage({ destinataires: [] }) });
    expect(await envoyerDecompte({ demandeId: 5, reponseId: 240, automatique: true, auteur: AUTO }, v.deps)).toEqual({ etat: 'rien', motif: MOT_AUCUN_DESTINATAIRE });
    expect([v.envois.length, base.journal.map((j) => j.resultat)]).toEqual([0, ['aucun_destinataire']]);
  });
  it('un refus de la messagerie pour l’un : noté « échec » avec son motif, l’autre reçoit ; rendu, jamais levé', async () => {
    const f = fausses({ envoyer: async (m) => (m.a[0] === SYNDIC.email ? { ok: false, motif: 'adresse refusée' } : { ok: true, a: m.a, redirige: false }) });
    expect(await envoyerDecompte({ demandeId: 5, reponseId: 240, automatique: true, auteur: AUTO }, f.deps)).toMatchObject({ etat: 'echec', motif: '_TEST SYNDIC : adresse refusée' });
    expect(base.lignes.map((p) => [p[2], p[4], p[6]])).toEqual([[COMPTABLE.nom, 'envoye', null], [SYNDIC.nom, 'echec', 'adresse refusée']]);
  });
  it('À LA MAIN : « Envoyer le décompte aux destinataires » — ceux qui ne l’ont pas reçu ; « Renvoyer à <nom> » — lui seul', async () => {
    base.deja = [{ piece_id: '31', email: COMPTABLE.email, auto: true, recu: true }, { piece_id: '31', email: SYNDIC.email, auto: true, recu: false }];
    const f = fausses();
    expect(await envoyerDecompteALaMain(5, { id: 3, libelle: 'Arnaud Jorel' }, null, f.deps)).toMatchObject({ etat: 'ok', data: { etat: 'envoye', envois: [{ nom: SYNDIC.nom }] } });
    expect(base.lignes.map((p) => [p[2], p[5], p[9]])).toEqual([[SYNDIC.nom, false, 'Arnaud Jorel']]);
    // la base agrège par fichier et destinataire (bool_or) : le syndic a maintenant un envoi réussi
    base.deja = [{ piece_id: '31', email: COMPTABLE.email, auto: true, recu: true }, { piece_id: '31', email: SYNDIC.email, auto: true, recu: true }];
    expect(await envoyerDecompteALaMain(5, { id: 3, libelle: 'Arnaud Jorel' }, null, f.deps)).toEqual({ etat: 'refus', motif: 'Aucun décompte à envoyer : chaque destinataire l’a déjà reçu.' });
    base.deja = [{ piece_id: '31', email: SYNDIC.email, auto: true, recu: false }];
    const g = fausses();
    expect(await envoyerDecompteALaMain(5, { id: 3, libelle: 'Arnaud Jorel' }, 'Syndic.Essai@exemple.test', g.deps)).toMatchObject({ etat: 'ok' });
    expect(g.envois.map((m) => m.a)).toEqual([[SYNDIC.email]]);
    expect(await envoyerDecompteALaMain(5, { id: 3, libelle: 'Arnaud Jorel' }, 'retire@exemple.test', g.deps))
      .toEqual({ etat: 'refus', motif: 'Ce destinataire n’est plus dans le réglage (Location › Paramètres › Complément propriétaire).' });
  });
  it('enregistrer le réglage : une ligne de plus (mode, destinataires, auteur) ; refusé s’il est faux ; les locataires en attente', async () => {
    expect(await enregistrerReglageEnvoiDecompte({ automatique: false, destinataires: [COMPTABLE] }, { id: 3, libelle: 'Arnaud Jorel' })).toEqual({ etat: 'ok' });
    expect(base.reglages).toEqual([[false, JSON.stringify([COMPTABLE]), 'Arnaud Jorel', 3]]);
    expect(await enregistrerReglageEnvoiDecompte({ automatique: true, destinataires: [{ nom: 'X', email: 'faux' }] }, { id: 3, libelle: 'Arnaud Jorel' }))
      .toEqual({ etat: 'refus', motif: 'L’adresse e-mail de X n’est pas une adresse valable.' });
    base.locataires = [{ date_sortie: '2026-04-30', noms: ['MARTIN Léa', 'MARTIN Hugo'] }, { date_sortie: '2025-09-15', noms: null }];
    expect(await locatairesEnAttenteDeRestitution(9)).toEqual([{ noms: ['MARTIN Léa', 'MARTIN Hugo'], dateSortie: '2026-04-30' }, { noms: [], dateSortie: '2025-09-15' }]);
  });
});
