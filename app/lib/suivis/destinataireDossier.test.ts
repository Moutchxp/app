import { describe, expect, it } from 'vitest';
import { departsDepuis, lignesParDestinataire } from './destinataireDossier';
import { planRelances, type EnvoiDuJournal, type UniteRelance } from './relancesSuivis';
import { reglagesParDefaut, type ReglagesSuivi } from './reglagesSuivis';
import { planDuPassage, cleTrace } from '../location/rappelEntretien';
import type { LigneEntretien } from '../location/suiviEntretien';

/**
 * ══ 🔴🔴 UN SUJET = UN SEUL DESTINATAIRE (règle d'Arno, 04/12/2026). PUR. ══════════════════════════════════════════════════════════════════════════════
 * Au moment de chaque envoi automatique : le locataire s'il occupe le logement à la date anniversaire, sinon le propriétaire ; un préavis en cours de chaîne
 * fait partir la suite à l'autre destinataire, sans recommencer ni doubler ; JAMAIS une relance automatique au locataire ET au propriétaire pour un même dossier.
 */
const CHAUDIERE = { entretienId: 12, sorte: 'chaudiere' as const, nom: null, dateAnniversaire: '2027-03-15', periodiciteMois: 12, issueDUneRealisation: false };
const RAMONAGE = { entretienId: 13, sorte: 'ramonage' as const, nom: null, dateAnniversaire: '2027-06-01', periodiciteMois: 12, issueDUneRealisation: false };
const PROPRIOS = [{ id: 9, nom: '_TEST Martin', emails: ['martin@exemple.test'] }, { id: 10, nom: '_TEST Sans adresse', emails: [] }];
const loc = (locId: number, occ: number, o: Partial<LigneEntretien> = {}): LigneEntretien => ({ cle: `7-${locId}`, lotId: 7, lotCle: 'L7', logement: '7 rue _TEST',
  locataire: { locataireId: locId, occupationId: occ, nom: `_TEST Loc ${locId}`, emails: [`loc${locId}@exemple.test`], entree: null }, colocataires: [],
  echeances: [CHAUDIERE, RAMONAGE], realisations: [], proprietaires: PROPRIOS, mails: [], ...o } as LigneEntretien);
const vacant = (): LigneEntretien => ({ ...loc(9, 0), cle: '8-p9', lotId: 8, pour: 'proprietaire', locataire: { locataireId: 9, occupationId: 0, nom: '_TEST Martin', emails: ['martin@exemple.test'], entree: null } } as LigneEntretien);
const types = (ls: readonly LigneEntretien[]) => ls.flatMap((l) => l.echeances.map((e) => `${l.lotId}:${e.entretienId}:${l.pour === 'proprietaire' ? 'proprietaire' : 'locataire'}`));

describe('le destinataire de chaque échéance', () => {
  it('locataire en place à la date anniversaire (aucun départ) : au locataire, le motif le dit ; aucune ligne « propriétaire »', () => {
    const out = lignesParDestinataire([loc(1, 31)], departsDepuis([]));
    expect(out.map((l) => [l.cle, l.pour ?? 'locataire', l.echeances.map((e) => e.entretienId)])).toEqual([['7-1', 'locataire', [12, 13]]]);
    expect(out[0].motifDestinataire).toBe('locataire en place à la date anniversaire (15/03/2027)');
  });
  it('bien vacant : au propriétaire (les lignes de la base), le motif le dit', () => {
    const out = lignesParDestinataire([vacant()], departsDepuis([]));
    expect(out.map((l) => [l.cle, l.pour])).toEqual([['8-p9', 'proprietaire']]);
    expect(out[0].motifDestinataire).toBe('bien vacant à la date anniversaire');
  });
  it('préavis : le locataire part AVANT la date anniversaire → au propriétaire (chaque propriétaire avec une adresse), version « propriétaire »', () => {
    const out = lignesParDestinataire([loc(1, 31)], departsDepuis([{ occupation: 31, depart: '2027-02-28' }]));
    expect(out.map((l) => [l.cle, l.pour, l.locataire.emails, l.echeances.map((e) => e.entretienId)])).toEqual([['7-p9', 'proprietaire', ['martin@exemple.test'], [12, 13]]]);
    expect(out[0].motifDestinataire).toBe('préavis : départ du locataire le 28/02/2027, avant la date anniversaire (15/03/2027)');
  });
  it('le départ le jour même ou après la date : il occupe encore le logement — au locataire', () => {
    expect(lignesParDestinataire([loc(1, 31, { echeances: [CHAUDIERE] })], departsDepuis([{ occupation: 31, depart: '2027-03-15' }])).map((l) => l.pour ?? 'locataire')).toEqual(['locataire']);
  });
  it('échéance par échéance : la chaudière (15/03) au locataire, le ramonage (01/06) au propriétaire quand il part le 30/04', () => {
    const out = lignesParDestinataire([loc(1, 31)], departsDepuis([{ occupation: 31, depart: '2027-04-30' }]));
    expect(types(out).sort()).toEqual(['7:12:locataire', '7:13:proprietaire']);
  });
  it('colocation : le colocataire qui part avant la date ne la reçoit plus ; celui qui reste, oui — et pas le propriétaire', () => {
    const out = lignesParDestinataire([loc(1, 31), loc(2, 32)], departsDepuis([{ occupation: 31, depart: '2027-01-31' }]));
    expect(out.map((l) => l.cle)).toEqual(['7-2']);
  });
  it('🔴 JAMAIS les deux : pour chaque bien et chaque échéance, un seul type de destinataire — sur toutes les combinaisons de départs', () => {
    for (const d1 of [undefined, '2027-01-01', '2027-03-15', '2027-05-01', '2027-12-31']) for (const d2 of [undefined, '2027-01-01', '2027-04-01']) {
      const departs = departsDepuis([...(d1 ? [{ occupation: 31, depart: d1 }] : []), ...(d2 ? [{ occupation: 32, depart: d2 }] : [])]);
      const t = types(lignesParDestinataire([loc(1, 31), loc(2, 32), vacant()], departs));
      const parEcheance = new Map<string, Set<string>>();
      for (const x of t) { const [l, e, ty] = x.split(':'); parEcheance.set(`${l}:${e}`, new Set([...(parEcheance.get(`${l}:${e}`) ?? []), ty])); }
      for (const s of parEcheance.values()) expect(s.size).toBe(1);
    }
  });
});

describe('🔴🔴 la chaîne CONTINUE chez l’autre destinataire (préavis en cours de chaîne), sans recommencer ni doubler', () => {
  const R: ReglagesSuivi = { ...reglagesParDefaut('entretiens'), relancesActives: true, reportJourOuvre: false };
  const ECH = { cle: '12:2027-03-15', date: '2027-03-15', periodiciteMois: 12 };
  const proprio = (o: Partial<UniteRelance> = {}): UniteRelance => ({ cle: '7-p9', lotId: 7, lotCle: 'L7', personne: 'p9', nom: '_TEST Martin', a: ['martin@exemple.test'],
    pour: 'proprietaire', logement: '7 rue _TEST', echeances: [ECH], mails: [], proprietaireId: 9, ...o });
  it('le locataire a reçu ① et ② (ses mails) ; un préavis arrive : le propriétaire reçoit ③ (version propriétaire), pas ① ni ②', () => {
    const u = proprio({ mailsDuDossier: [{ le: '2027-01-29T09:00', modele: 'rappel', a: [] }, { le: '2027-02-13T09:00', modele: 'relance', a: [] }] });
    expect(planRelances([u], '2027-03-10', R, []).relances).toEqual([]);
    const p = planRelances([u], '2027-03-16', R, []);
    expect(p.relances.map((x) => [x.etape, x.modele, x.unite.pour])).toEqual([[3, 'depasse', 'proprietaire']]);
  });
  it('les envois automatiques au locataire, lus au journal, suffisent (sans les mails de sa ligne)', () => {
    const j: EnvoiDuJournal[] = [{ lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'premier', rang: null, jour: '2027-01-29', raison: null, modele: 'rappel' },
      { lotId: 7, personne: '1', echeance: ECH.cle, sorte: 'relance', rang: 1, jour: '2027-02-13', raison: null, modele: 'relance' }];
    expect(planRelances([proprio()], '2027-03-16', R, j).relances.map((x) => x.etape)).toEqual([3]);
  });
  it('le premier mail déjà parti au locataire n’est jamais refait au propriétaire (et inversement)', () => {
    const l = { ...loc(9, 0), cle: '7-p9', pour: 'proprietaire', echeances: [CHAUDIERE] } as LigneEntretien;
    const traces = new Set([cleTrace(1, 12, '2027-03-15')]);
    expect(planDuPassage([l], '2027-02-01', traces, { ...reglagesParDefaut('entretiens'), joursAvant: 45 }).rappels).toEqual([]);
    expect(planDuPassage([l], '2027-02-01', new Set(), { ...reglagesParDefaut('entretiens'), joursAvant: 45 }).rappels).toHaveLength(1);
  });
  it('🔴 JAMAIS une relance au locataire ET au propriétaire pour un même dossier : les lignes réparties ne donnent qu’un type d’unité par échéance', () => {
    const lignes = lignesParDestinataire([loc(1, 31)], departsDepuis([{ occupation: 31, depart: '2027-02-28' }]));
    const unites: UniteRelance[] = lignes.map((l) => ({ cle: l.cle, lotId: l.lotId, lotCle: l.lotCle, personne: `${l.pour === 'proprietaire' ? 'p' : ''}${l.locataire.locataireId}`, nom: l.locataire.nom,
      a: l.locataire.emails, pour: l.pour === 'proprietaire' ? 'proprietaire' : 'locataire', logement: '7 rue _TEST', echeances: [ECH],
      mails: [{ le: '2027-01-29T09:00', modele: l.pour === 'proprietaire' ? 'p_rappel' : 'rappel', a: l.locataire.emails }] }));
    const p = planRelances(unites, '2027-02-13', R, []);
    expect(new Set(p.relances.map((x) => x.unite.pour)).size).toBeLessThanOrEqual(1);
    expect(p.relances.map((x) => x.unite.pour)).toEqual(['proprietaire']);
  });
});
