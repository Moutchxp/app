import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 Arno (14/12/2026) — « l'ensemble des mails envoyés et reçus depuis cette fonction doivent être stockés aussi dans l'historique mail du bien
 * concerné. » Le dépôt : chaque mail du complément GARDÉ tel qu'il est parti (558, ajout seul) ; les lignes d'un bien LUES par le bien. Base simulée
 * (routage par fragments, paramètres liés vérifiés — jamais la forme du SQL). Sans la 558 : rien n'est gardé, aucune erreur, le mail suit son cours.
 */
const base = vi.hoisted(() => ({
  tableMail: true,
  echec: false,
  inserts: [] as unknown[][],
  demandes: [] as Record<string, unknown>[],
  journal: [] as Record<string, unknown>[],
  mails: [] as Record<string, unknown>[],
  reponses: [] as Record<string, unknown>[],
  lus: [] as { sql: string; params: unknown[] }[],
}));
vi.mock('../../db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('information_schema.columns')) return { rows: [{ n: params[0] === 'location_complement_mail' && base.tableMail ? 1 : 0 }] };
    if (s.includes('INSERT INTO location_complement_mail')) {
      if (base.echec) throw new Error('connexion perdue');
      base.inserts.push(params);
      return { rows: [{ id: '41' }] };
    }
    base.lus.push({ sql: s, params });
    if (s.includes("to_regclass('public.location_complement_demande')")) return { rows: [{ ok: true }] };
    if (s.includes('FROM location_complement_demande WHERE lot_id = $1')) return { rows: base.demandes };
    if (s.includes('FROM location_complement_journal j')) return { rows: base.journal };
    if (s.includes('FROM location_complement_mail m')) return { rows: base.mails };
    if (s.includes('FROM location_complement_reponse')) return { rows: base.reponses };
    return { rows: [] };
  }),
}));

import { oublierSchemaLocation } from '../sondeLocation';
import { garderMailComplement, historiqueComplementsDuLot, refMail } from './historiqueBienRepo';

const MAIL = { a: ['proprietaire@exemple.test'], objet: 'Votre bien : quelques informations à compléter', texte: 'Bonjour Monsieur,\n\n…', html: '<p>Bonjour</p>' };
const AUTEUR = { id: 3, libelle: 'a.jorel@sansvisavis.com' };

beforeEach(() => {
  oublierSchemaLocation();
  Object.assign(base, { tableMail: true, echec: false, inserts: [], demandes: [], journal: [], mails: [], reponses: [], lus: [] });
});

describe('🔴 garderMailComplement : le mail tel qu’il est parti', () => {
  it('expéditeur, destinataires prévus ET effectifs (recette), objet, texte, issue, auteur, demande et bien — rend la ligne', async () => {
    const id = await garderMailComplement({ demandeId: 301, lotId: 781, sorte: 'demande', auteur: AUTEUR }, MAIL,
      { ok: true, a: ['a.jorel@sansvisavis.com'], redirige: true, de: 'gestion@criterimmo.fr' });
    expect(id).toBe(41);
    expect(base.inserts).toEqual([[301, 781, 'demande', 'gestion@criterimmo.fr', ['proprietaire@exemple.test'], [], ['a.jorel@sansvisavis.com'], true, false,
      MAIL.objet, MAIL.texte, 'envoye', null, 3, 'a.jorel@sansvisavis.com']]);
    expect(refMail(id)).toEqual({ mail: 41 });
  });
  it('un envoi en échec est gardé AVEC son motif ; un envoi automatique (sans auteur) dit « Envoi automatique » ; un envoi simulé le dit', async () => {
    await garderMailComplement({ demandeId: 5, lotId: 9, sorte: 'relance', auteur: null }, MAIL, { ok: false, motif: 'quota Gmail dépassé' });
    await garderMailComplement({ demandeId: 5, lotId: 9, sorte: 'accuse', auteur: null }, MAIL, { ok: true, a: [], redirige: false, simule: true });
    expect(base.inserts.map((p) => [p[2], p[3], p[6], p[8], p[11], p[12], p[14]])).toEqual([
      ['relance', null, [], false, 'echec', 'quota Gmail dépassé', 'Envoi automatique'],
      ['accuse', null, [], true, 'envoye', null, 'Envoi automatique'],
    ]);
  });
  it('sans la 558 : rien n’est gardé, `null`, aucune erreur ; une erreur de la base : `null`, jamais levée — le mail suit son cours', async () => {
    base.tableMail = false;
    expect(await garderMailComplement({ demandeId: 5, lotId: 9, sorte: 'demande', auteur: AUTEUR }, MAIL, { ok: true, a: ['x@y.test'], redirige: false })).toBeNull();
    expect(base.inserts).toEqual([]);
    expect(refMail(null)).toEqual({});
    oublierSchemaLocation();
    base.tableMail = true;
    base.echec = true;
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(garderMailComplement({ demandeId: 5, lotId: 9, sorte: 'demande', auteur: AUTEUR }, MAIL, { ok: true, a: ['x@y.test'], redirige: false })).resolves.toBeNull();
    erreur.mockRestore();
  });
});

describe('🔴 historiqueComplementsDuLot : les lignes d’UN bien, lues par le bien', () => {
  it('aucune demande sur ce bien : aucune ligne, et rien d’autre n’est lu', async () => {
    expect(await historiqueComplementsDuLot(781)).toEqual([]);
    expect(base.lus.map((l) => l.params)).toEqual([[], [781]]);
  });
  it('la demande du bien, son journal, ses mails gardés et ses réponses : lus par SES demandes, assemblés (le plus récent d’abord)', async () => {
    base.demandes = [{ id: '301', destinataire_email: 'proprietaire@exemple.test', proprietaire: 'Paul _TEST', cree_par_email: 'a.jorel@sansvisavis.com', message_perso: null }];
    base.journal = [
      { id: '2684', demande_id: '301', le: new Date('2026-12-14T10:02:27Z'), evenement: 'creation', resultat: 'ok', auteur: 'Arnaud Jorel', detail: { champs: ['surfaceM2'], message: false } },
      { id: '2685', demande_id: '301', le: new Date('2026-12-14T10:02:28Z'), evenement: 'mail_proprietaire', resultat: 'envoye', auteur: 'Arnaud Jorel', detail: { a: ['a.jorel@sansvisavis.com'], mail: 41 } },
    ];
    base.mails = [{ id: '41', demande_id: '301', sorte: 'demande', expediteur: 'gestion@criterimmo.fr', destinataires: ['proprietaire@exemple.test'], copies: [],
      destinataires_effectifs: ['a.jorel@sansvisavis.com'], redirige: true, simule: false, objet: MAIL.objet, texte: MAIL.texte, statut: 'envoye', erreur: null,
      envoye_le: new Date('2026-12-14T10:02:28Z'), auteur: 'Arnaud Jorel' }];
    base.reponses = [{ id: '233', demande_id: '301', sorte: 'reponse', recu_le: new Date('2026-12-14T10:17:33Z'), valeurs: { surfaceM2: 19 }, commentaire: 'BLA BLA',
      traite_le: new Date('2026-12-14T10:17:34Z'), traite_resultat: { recus: ['surfaceM2'] } }];
    const l = await historiqueComplementsDuLot(781);
    expect(l.map((x) => [x.sorte, x.quand])).toEqual([['reponse', '2026-12-14T10:17:33.000Z'], ['demande', '2026-12-14T10:02:28.000Z']]);
    expect(l[1]).toMatchObject({ de: 'Gestion <gestion@criterimmo.fr>', objet: MAIL.objet, texte: MAIL.texte, remisA: ['a.jorel@sansvisavis.com'], par: 'Arnaud Jorel' });
    expect(l[0]).toMatchObject({ commentaire: 'BLA BLA', informations: [{ libelle: 'Surface (m²)', valeur: '19' }] });
    // le bien, puis SES demandes (jamais une adresse) : chaque lecture porte la liste de ses demandes
    const parDemandes = base.lus.filter((x) => Array.isArray(x.params[0])).map((x) => x.params[0]);
    expect(parDemandes).toEqual([[301], [301], [301]]);
  });
});
