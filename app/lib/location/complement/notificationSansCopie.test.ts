import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴🔴 (Arno, 14/12/2026) « RETIRER la copie gestion@ de la notification envoyée au collaborateur ; la boîte générale ne reçoit plus que le
 * récapitulatif. » — la notification d'une RÉPONSE (complète, partielle) part au collaborateur SEUL : la boîte générale en reçoit le récapitulatif.
 * Les notifications sans récapitulatif (rappels refusés, réponse non reprise, mail en erreur) gardent gestion@ en copie. La règle (PURE), puis le vrai
 * chemin de `notifier` (le renvoi d'une notification restée en échec ; la notification « mail en erreur » d'une relance est éprouvée, copie
 * comprise, dans `historiqueBienEnvoiRelance.test.ts`). Base simulée (routage par fragments, paramètres liés).
 */
const base = vi.hoisted(() => ({
  demande: {} as Record<string, unknown>,
  echecs: [] as { demande_id: string; evenement: string; echecs: number }[],
}));
vi.mock('../../db/client', () => {
  const q = async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('information_schema.columns')) return { rows: [{ n: params[0] === 'location_complement_mail' ? 1 : 0 }] };
    if (s.includes('INSERT INTO location_complement_mail')) return { rows: [{ id: '42' }] };
    if (s.includes("j.evenement IN ('mail_accuse', 'mail_notification')")) return { rows: base.echecs };
    if (s.includes('FROM location_complement_demande WHERE id = $1') && s.includes('public_famille')) return { rows: [base.demande] };
    if (s.includes('FROM location_complement_champ WHERE demande_id = $1')) return { rows: [] };
    if (s.includes('FROM location_complement_commentaire')) return { rows: [{ n: 0 }] };
    if (s.includes("evenement = 'mail_notification' AND resultat = 'envoye'")) return { rows: [{ n: 0 }] };
    return { rows: [] };
  };
  return { query: vi.fn(q), withTransaction: vi.fn(async (f: (x: typeof q) => Promise<unknown>) => f(q)) };
});
vi.mock('./demandeRepo', () => ({
  journaliser: vi.fn(async () => undefined),
  liensPublics: () => ({ lien: 'https://recette.test/complement/jeton', lienArret: 'https://recette.test/complement/jeton/arret' }),
  lireLot: vi.fn(async () => ({ id: 9, adresse: '3 rue du Port', etat: { famille: 'logement' } })),
  manquesEnBase: vi.fn(async () => new Set(['idFiscal'])),
  completerIdentite: vi.fn(), VALIDITE_JOURS: 30,
}));
vi.mock('./publicRepo', () => ({ complementDisponible: () => true }));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));

import { oublierSchemaLocation } from '../sondeLocation';
import { destinatairesNotification, NOTIFICATIONS_AVEC_RECAPITULATIF, notificationRemplaceeParRecapitulatif } from './mails';
import { notifierLaReponse, recapitulatifParti, renvoyerMailsEnEchec } from './traitementRepo';

const GESTION = 'gestion@criterimmo.fr';
const COLLEGUE = 'collegue@exemple.test';

describe('🔴🔴 la règle (PURE) : qui reçoit la notification, qui en copie', () => {
  it('une RÉPONSE (complète, partielle) : le collaborateur SEUL — la boîte générale reçoit le récapitulatif', () => {
    expect(destinatairesNotification('complete', COLLEGUE, GESTION)).toEqual({ a: [COLLEGUE], cc: [] });
    expect(destinatairesNotification('partielle', COLLEGUE, GESTION)).toEqual({ a: [COLLEGUE], cc: [] });
  });
  it('sans récapitulatif (rappels refusés, réponse non reprise, mail en erreur) : gestion@ reste en copie', () => {
    for (const sorte of ['arret', 'refusee', 'erreur_mail'] as const) {
      expect(destinatairesNotification(sorte, COLLEGUE, GESTION)).toEqual({ a: [COLLEGUE], cc: [GESTION] });
    }
  });
  it('une demande sans adresse de créateur : à gestion@, jamais en copie de lui-même (inchangé)', () => {
    for (const sorte of ['complete', 'partielle', 'arret', 'refusee', 'erreur_mail'] as const) {
      expect(destinatairesNotification(sorte, null, GESTION)).toEqual({ a: [GESTION], cc: [] });
      expect(destinatairesNotification(sorte, 'sans-arobase', GESTION)).toEqual({ a: [GESTION], cc: [] });
    }
  });
  it('les réponses, et elles seules, ont un récapitulatif', () => {
    expect([...NOTIFICATIONS_AVEC_RECAPITULATIF].sort()).toEqual(['complete', 'partielle']);
  });
});

describe('🔴🔴 le vrai chemin de `notifier` : une notification restée en échec, renvoyée', () => {
  const envoyer = vi.fn(async (m: { a: string[]; cc?: string[] }) => ({ ok: true as const, a: m.a, redirige: false, de: GESTION }));
  beforeEach(() => {
    oublierSchemaLocation();
    envoyer.mockClear();
    base.echecs = [{ demande_id: '5', evenement: 'mail_notification', echecs: 1 }];
    base.demande = { id: 5, lot_id: 9, proprietaire_id: 1, destinataire_email: 'paul.dupont@exemple.test', public_adresse: '3 rue du Port',
      public_prenom: 'Paul', public_nom: 'DUPONT', champs: ['idFiscal'], message_perso: null, rythme_jours: 2, relances_max: 5, relances_faites: 0,
      statut: 'completee', cree_par_email: COLLEGUE, public_civilite: 'M.', public_famille: 'logement' };
  });

  it('une réponse (retour complet, puis retour partiel) : au collaborateur, SANS copie à gestion@', async () => {
    await renvoyerMailsEnEchec({ envoyer, signature: async () => '' });
    base.demande = { ...base.demande, statut: 'retour_partiel' };
    await renvoyerMailsEnEchec({ envoyer, signature: async () => '' });
    expect(envoyer.mock.calls.map(([m]) => [m.a, m.cc ?? []])).toEqual([[[COLLEGUE], []], [[COLLEGUE], []]]);
  });

  it('des rappels refusés (aucun récapitulatif) : gestion@ reste en copie', async () => {
    base.demande = { ...base.demande, statut: 'arretee' };
    await renvoyerMailsEnEchec({ envoyer, signature: async () => '' });
    expect(envoyer.mock.calls.map(([m]) => [m.a, m.cc ?? []])).toEqual([[[COLLEGUE], [GESTION]]]);
  });
});

/* 🔴🔴 (Arno, 14/12/2026, réponses aux deux questions) « 1. Les notifications sans récapitulatif (refus des rappels, réponse non reprise, adresse en
   erreur) GARDENT gestion@ en copie [éprouvé ci-dessus]. 2. Demande sans créateur connu : quand un récapitulatif part à gestion@, NE PAS envoyer en plus la
   notification à gestion@ (pas de doublon). Sans récapitulatif, la notification part à gestion@ comme aujourd'hui. » */
describe('🔴🔴 règle 2 : sans créateur connu, le récapitulatif remplace la notification à gestion@', () => {
  const N = { sorte: 'complete' as const, recus: ['etage'], manquants: [], proposes: [], commentaire: false };
  const R = { reponseId: 240, valeurs: { etage: '2' }, commentaire: 'Merci' };
  const DEMANDE = { id: 5, lot_id: 9, proprietaire_id: 1, destinataire_email: 'paul.dupont@exemple.test', public_adresse: '3 rue du Port', public_prenom: 'Paul',
    public_nom: 'DUPONT', champs: ['etage'], message_perso: null, rythme_jours: 2, relances_max: 5, relances_faites: 0, statut: 'completee',
    cree_par_email: COLLEGUE as string | null, public_civilite: 'M.', public_famille: 'logement' };
  let ordre: string[] = [];
  const envoyer = vi.fn(async (m: { a: string[]; cc?: string[] }) => { ordre.push(`notification → ${m.a.join(',')}${(m.cc ?? []).length > 0 ? ` (cc ${m.cc!.join(',')})` : ''}`);
    return { ok: true as const, a: m.a, redirige: false, de: GESTION }; });
  const recap = (issue: unknown) => vi.fn(async (_o: unknown) => { ordre.push('récapitulatif'); if (issue instanceof Error) throw issue; return issue; });
  beforeEach(() => { oublierSchemaLocation(); ordre = []; envoyer.mockClear(); vi.spyOn(console, 'error').mockImplementation(() => {}); });

  it('la règle (PURE) : une RÉPONSE qui irait à gestion@ elle-même ; jamais un arrêt, une réponse non reprise, un mail en erreur', () => {
    expect(notificationRemplaceeParRecapitulatif('complete', null, GESTION)).toBe(true);
    expect(notificationRemplaceeParRecapitulatif('partielle', 'sans-arobase', GESTION)).toBe(true);
    expect(notificationRemplaceeParRecapitulatif('partielle', GESTION, GESTION)).toBe(true);
    expect(notificationRemplaceeParRecapitulatif('complete', COLLEGUE, GESTION)).toBe(false);
    for (const s of ['arret', 'refusee', 'erreur_mail'] as const) expect(notificationRemplaceeParRecapitulatif(s, null, GESTION)).toBe(false);
    expect([recapitulatifParti({ etat: 'envoye' }), recapitulatifParti({ etat: 'simule' }), recapitulatifParti({ etat: 'echec', motif: 'x' }), recapitulatifParti(null)])
      .toEqual([true, true, false, false]);
  });

  it('un créateur connu : la notification (à lui seul, sans copie), PUIS le récapitulatif, avec les valeurs et le commentaire de la réponse', async () => {
    const r = recap({ etat: 'envoye' });
    await notifierLaReponse(DEMANDE as never, N, R, { envoyer, signature: async () => '', recapitulatif: r });
    expect(ordre).toEqual([`notification → ${COLLEGUE}`, 'récapitulatif']);
    expect(r).toHaveBeenCalledWith(expect.objectContaining({ reponseId: 240, valeurs: { etage: '2' }, commentaire: 'Merci' }));
  });

  it('sans créateur connu, le récapitulatif PART : aucune notification à gestion@ (pas de doublon)', async () => {
    await notifierLaReponse({ ...DEMANDE, cree_par_email: null } as never, N, R, { envoyer, signature: async () => '', recapitulatif: recap({ etat: 'envoye' }) });
    expect(ordre).toEqual(['récapitulatif']);
    expect(envoyer).not.toHaveBeenCalled();
  });

  it('sans créateur connu, le récapitulatif NE PART PAS (refusé, ou une erreur) : la notification part à gestion@, comme avant — jamais de silence', async () => {
    await notifierLaReponse({ ...DEMANDE, cree_par_email: null } as never, N, R, { envoyer, signature: async () => '', recapitulatif: recap({ etat: 'echec', motif: 'quota' }) });
    expect(ordre).toEqual(['récapitulatif', `notification → ${GESTION}`]);
    ordre = [];
    await notifierLaReponse({ ...DEMANDE, cree_par_email: null } as never, N, R, { envoyer, signature: async () => '', recapitulatif: recap(new Error('base indisponible')) });
    expect(ordre).toEqual(['récapitulatif', `notification → ${GESTION}`]);
  });

  it('sans récapitulatif (rappels refusés), une demande sans créateur : la notification part à gestion@, comme aujourd’hui', async () => {
    base.echecs = [{ demande_id: '5', evenement: 'mail_notification', echecs: 1 }];
    base.demande = { ...DEMANDE, cree_par_email: null, statut: 'arretee' };
    await renvoyerMailsEnEchec({ envoyer, signature: async () => '' });
    expect(ordre).toEqual([`notification → ${GESTION}`]);
  });

  it('jamais bloquant : un récapitulatif en erreur après la notification ne lève rien', async () => {
    await expect(notifierLaReponse(DEMANDE as never, N, R, { envoyer, signature: async () => '', recapitulatif: recap(new Error('x')) })).resolves.toBeUndefined();
    expect(ordre).toEqual([`notification → ${COLLEGUE}`, 'récapitulatif']);
  });
});

/* 🔴🔴 (Arno, 15/12/2026, après-midi) l'accusé au propriétaire, lui aussi, dans l'historique mails du bien (ici : l'accusé RENVOYÉ après un échec ; le
   premier envoi passe par le même chemin, `classerLeMail` — éprouvé en base dans `ecartAgo.itest.ts`) */
describe('🔴🔴 (Arno, 15/12/2026, après-midi) l’accusé au propriétaire : capturé et CLASSÉ sur le bien', () => {
  it('renvoyé après un échec : classé, motif « accusé »', async () => {
    base.echecs = [{ demande_id: '5', evenement: 'mail_accuse', echecs: 1 }];
    const classer = vi.fn(async () => ({ messageId: 9301, classe: true, motif: null }));
    const envoyer = vi.fn(async (m: { a: string[] }) => ({ ok: true as const, a: m.a, redirige: false, de: 'gestion@criterimmo.fr', gmailId: 'g-accuse' }));
    await renvoyerMailsEnEchec({ envoyer, signature: async () => '', classer });
    expect(classer.mock.calls).toEqual([[{ gmailId: 'g-accuse', lotId: base.demande.lot_id, sorte: 'accuse' }]]);
  });
});
