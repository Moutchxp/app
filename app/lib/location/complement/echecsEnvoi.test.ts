import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 15/12/2026) « l'échec est journalisé et signalé à gestion@ » — le mail (module pur) et le signalement (une fois par échec, sous verrou, repris
 * si le mail n'est pas parti). Base doublée : aucune connexion.
 */
const B = vi.hoisted(() => ({
  lignes: [] as Record<string, unknown>[],
  verrou: true,
  ecrits: [] as { sql: string; params: unknown[] }[],
}));
vi.mock('../../db/client', () => ({
  withTransaction: async (fn: (q: (sql: string, p?: unknown[]) => Promise<{ rows: unknown[] }>) => Promise<unknown>) => fn(async (sql: string, p: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('pg_try_advisory_xact_lock')) return { rows: [{ ok: B.verrou }] };
    if (s.includes("j.evenement = 'envoi'") && s.includes("NOT EXISTS")) return { rows: B.lignes };
    B.ecrits.push({ sql: s, params: p });
    return { rows: [] };
  }),
  query: vi.fn(),
}));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@exemple.test' }) }));

import { LIBELLE_ECHEC, mailEchecEnvoi } from './echecsEnvoi';
import { signalerEchecsEnvoi } from './echecsEnvoiRepo';

const LE = new Date('2026-12-14T21:15:00Z');
beforeEach(() => { B.lignes = []; B.verrou = true; B.ecrits = []; });

describe('le mail à gestion@ (pur)', () => {
  it('un échec : qui, quel bien, quand (heure de Paris), pourquoi ; ce que le propriétaire a vu ; le lien de la demande ; aucune saisie', () => {
    const m = mailEchecEnvoi({ demandeId: 1, adresse: '7 avenue _TEST, 92600 Asnières', proprietaire: 'Camille _TEST', lienSuivi: 'https://app.exemple/admin/location/complements?demande=1',
      echecs: [{ journalId: 9, le: LE, raison: 'echec_depot' }] });
    expect(m.objet).toBe('Complément propriétaire : une réponse n’a pas pu être enregistrée — 7 avenue _TEST, 92600 Asnières');
    expect(m.texte).toContain(`Le 14/12/2026 à 22h15, Camille _TEST a validé sa réponse à la demande de complément (bien : 7 avenue _TEST, 92600 Asnières), mais elle n’a pas pu être enregistrée : ${LIBELLE_ECHEC.echec_depot}.`);
    expect(m.texte).toContain('son lien reste valable : rien n’a été consommé');
    expect(m.texte).toContain('Ouvrir la demande : https://app.exemple/admin/location/complements?demande=1');
    expect(m.html).toContain('href="https://app.exemple/admin/location/complements?demande=1"');
  });
  it('plusieurs échecs de la même demande : UN mail, la liste ; une cause inconnue reste dite', () => {
    const m = mailEchecEnvoi({ demandeId: 2, adresse: null, proprietaire: null, lienSuivi: null,
      echecs: [{ journalId: 1, le: LE, raison: 'echec_stockage' }, { journalId: 2, le: new Date(LE.getTime() + 60_000), raison: 'echec_quelconque' }] });
    expect(m.texte).toContain('Le propriétaire a validé sa réponse à la demande de complément (bien : bien non précisé), mais elle n’a pas pu être enregistrée (2 tentatives) :');
    expect(m.texte).toContain(`— le 14/12/2026 à 22h15 : ${LIBELLE_ECHEC.echec_stockage}`);
    expect(m.texte).toContain('— le 14/12/2026 à 22h16 : une cause non répertoriée');
    expect(m.html).not.toContain('<a ');
  });
  it('🔴🔴 (563) un envoi sur un lien FERMÉ (la demande close, le cas du 14/12) : la cause, ce qu’il a lu, « ce lien ne resservira pas » — jamais « son lien reste valable »', () => {
    const m = mailEchecEnvoi({ demandeId: 1, adresse: '7 avenue _TEST', proprietaire: 'Camille _TEST', lienSuivi: null, echecs: [{ journalId: 11, le: LE, raison: 'echec_close' }] });
    expect(m.texte).toContain(`mais elle n’a pas pu être enregistrée : ${LIBELLE_ECHEC.echec_close}.`);
    expect(m.texte).toContain('Il a lu « Vos informations n’ont pas pu être transmises au service gestion : cette demande a été close, avant votre envoi »');
    expect(m.texte).toContain('Rien n’a été enregistré, et ce lien ne resservira pas.');
    expect(m.texte).toContain('Contactez-le, ou envoyez-lui un nouveau lien (une nouvelle demande de complément). Le détail est dans le journal de la demande n° 1.');
    expect(m.texte).not.toContain('son lien reste valable');
    // un lien REMPLACÉ : il a le lien de la relance — l'invitation à s'en servir, le suivi habituel
    const r = mailEchecEnvoi({ demandeId: 2, adresse: null, proprietaire: null, lienSuivi: null, echecs: [{ journalId: 12, le: LE, raison: 'echec_remplace' }] });
    expect(r.texte).toContain('l’invitation à les renvoyer avec le lien de notre dernier message');
    expect(r.texte).toContain('Si sa réponse n’arrive pas dans l’heure, contactez-le.');
    expect(r.texte).not.toContain('son lien reste valable');
  });
  it('les mots du propriétaire et l’adresse sont ÉCHAPPÉS dans le HTML', () => {
    const m = mailEchecEnvoi({ demandeId: 3, adresse: '<b>x</b>', proprietaire: '<script>', lienSuivi: null, echecs: [{ journalId: 1, le: LE, raison: 'echec_forme' }] });
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&lt;script&gt;');
  });
});

describe('le signalement : une fois par échec, groupé par demande, sous verrou, repris si le mail n’est pas parti', () => {
  const ligne = (id: number, demande: string | null, raison = 'echec_depot') => ({ id: String(id), demande_id: demande, le: LE, resultat: raison, public_adresse: '7 avenue _TEST', proprietaire: 'Camille _TEST' });

  it('deux échecs d’une demande, un d’une autre : DEUX mails à gestion@, trois lignes « alerte_echec »', async () => {
    B.lignes = [ligne(10, '1'), ligne(11, '1', 'echec_stockage'), ligne(12, '2')];
    const envoyer = vi.fn(async () => ({ ok: true as const, a: ['gestion@exemple.test'], redirige: false }));
    const r = await signalerEchecsEnvoi({ envoyer });
    expect(r).toEqual({ signales: 3, mails: 2 });
    expect(envoyer).toHaveBeenCalledTimes(2);
    expect((envoyer.mock.calls[0] as unknown as [{ a: string[] }])[0].a).toEqual(['gestion@exemple.test']);
    const alertes = B.ecrits.filter((e) => e.sql.includes('INSERT INTO location_complement_journal'));
    expect(alertes.map((e) => [e.params[0], e.params[2], e.params[3]])).toEqual([[1, 'alerte_echec', 'envoye'], [1, 'alerte_echec', 'envoye'], [2, 'alerte_echec', 'envoye']]);
    expect(alertes.map((e) => JSON.parse(String(e.params[6])).journal)).toEqual(['10', '11', '12']);
  });
  it('le mail ne part pas : AUCUNE ligne « alerte_echec » (la passe suivante le reprendra)', async () => {
    B.lignes = [ligne(20, '5')];
    const r = await signalerEchecsEnvoi({ envoyer: vi.fn(async () => ({ ok: false as const, motif: 'jeton Google expiré' })) });
    expect(r).toEqual({ signales: 0, mails: 0 });
    expect(B.ecrits).toEqual([]);
  });
  it('un autre signalement en cours (verrou pris) : rien n’est lu ni envoyé — jamais deux mails pour le même échec', async () => {
    B.verrou = false;
    B.lignes = [ligne(30, '6')];
    const envoyer = vi.fn();
    expect(await signalerEchecsEnvoi({ envoyer })).toEqual({ signales: 0, mails: 0 });
    expect(envoyer).not.toHaveBeenCalled();
  });
});
