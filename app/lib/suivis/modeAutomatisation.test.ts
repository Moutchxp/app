import { describe, expect, it } from 'vitest';
import { badgesDuModele, cartoucheMode, explicationMode, interrupteursDuMode, libelleMode, modeAutomatisation, modelesEnvoiAuto, MODES_AUTOMATISATION, relancesAutomatiques, type EtatEnvoiAuto } from './modeAutomatisation';
import { planRelances, type UniteRelance } from './relancesSuivis';
import { reglagesParDefaut, type ReglagesSuivi } from './reglagesSuivis';
import { planDuPassage } from '../location/rappelEntretien';
import type { LigneEntretien } from '../location/suiviEntretien';

/**
 * ══ 🔴🔴 LE MODE D'AUTOMATISATION ET L'« ENVOI AUTO » DES MODÈLES (Arno, 04/12/2026). PUR. ══════════════════════════════════════════════════════════════════
 * Deux interrupteurs indépendants (① premier mail, ② relances) → « Manuel », « Semi-auto » (les deux variantes), « Automatique » ; « Manuel — suivi inactif » ;
 * « Envoi auto » : le modèle du premier mail si ①, les modèles des étapes de relance si ② ; les deux combinaisons croisées fonctionnent.
 */
describe('le mode d’automatisation', () => {
  it('Manuel / Semi-auto (premier mail auto) / Semi-auto (relances auto) / Automatique, d’après les deux interrupteurs', () => {
    expect(modeAutomatisation({ premier: false, relances: false })).toBe('manuel');
    expect(modeAutomatisation({ premier: true, relances: false })).toBe('semi_premier');
    expect(modeAutomatisation({ premier: false, relances: true })).toBe('semi_relances');
    expect(modeAutomatisation({ premier: true, relances: true })).toBe('automatique');
    expect([[false, false], [true, false], [false, true], [true, true]].map(([p, r]) => cartoucheMode({ premier: p, relances: r }).texte))
      .toEqual(['Manuel', 'Semi-auto — premier mail auto', 'Semi-auto — relances auto', 'Automatique']);
    expect([[false, false], [true, false], [false, true], [true, true]].map(([p, r]) => cartoucheMode({ premier: p, relances: r }).teinte))
      .toEqual(['manuel', 'semi', 'semi', 'automatique']);
  });
  it('l’info-bulle explique le mode et dit l’état des deux interrupteurs', () => {
    const c = cartoucheMode({ premier: false, relances: true });
    expect(c.infobulle).toContain('Semi-auto : le premier mail s’envoie à la main ; les relances partent automatiquement');
    expect(c.infobulle).toContain('Envoi automatique du premier mail : désactivé ; relances automatiques : activé.');
  });
  it('🔴 suivi INACTIF : « Manuel — suivi inactif », quels que soient les interrupteurs (personne ne croit que des mails partent)', () => {
    for (const [p, r] of [[false, false], [true, true], [true, false]]) {
      const c = cartoucheMode({ premier: p, relances: r }, false);
      expect([c.texte, c.teinte]).toEqual(['Manuel — suivi inactif', 'inactif']);
      expect(c.infobulle).toContain('aucun mail ne part automatiquement');
    }
  });
});

describe('« Envoi auto » / « Envoi manuel » des modèles — la même fonction pour l’écran et le serveur', () => {
  const E = reglagesParDefaut('entretiens');
  const etat = (premier: boolean, relances: boolean, o: Partial<EtatEnvoiAuto> = {}): EtatEnvoiAuto => ({ premier, relances, modelePremier: E.modelePremier, chaines: E.chaines, ...o });
  const envoi = (cle: string, e: EtatEnvoiAuto) => badgesDuModele('entretiens', cle, e).at(-1);
  it('① seul : le modèle du premier mail (les deux versions) ; ② seul : les étapes de relance (les deux versions), pas le premier mail', () => {
    expect([...modelesEnvoiAuto('entretiens', etat(true, false))].sort()).toEqual(['p_rappel', 'rappel']);
    expect([...modelesEnvoiAuto('entretiens', etat(false, true))].sort()).toEqual(['depasse', 'p_depasse', 'p_relance', 'relance']);
    expect(modelesEnvoiAuto('entretiens', etat(false, false)).size).toBe(0);
    expect([envoi('rappel', etat(true, false)), envoi('relance', etat(true, false)), envoi('relance', etat(false, true)), envoi('rappel', etat(false, true))])
      .toEqual(['Envoi auto', 'Envoi manuel', 'Envoi auto', 'Envoi manuel']);
  });
  it('un modèle changé dans la chaîne, un mail ajouté ou retiré : le badge suit', () => {
    const ch = E.chaines[0];
    const change = { ...ch, etapes: [ch.etapes[0], { ...ch.etapes[1], modele: 'depasse_2', modeleProprietaire: 'depasse_2' }, ch.etapes[2]] };
    expect(envoi('relance', etat(false, true, { chaines: [change] }))).toBe('Envoi manuel');
    expect(envoi('depasse_2', etat(false, true, { chaines: [change] }))).toBe('Envoi auto');
    const retire = { ...ch, etapes: ch.etapes.slice(0, 2) };
    expect(envoi('depasse', etat(false, true, { chaines: [retire] }))).toBe('Envoi manuel');
    const ajoute = { ...ch, etapes: [...ch.etapes, { ...ch.etapes[2], modele: 'depasse_n', modeleProprietaire: 'depasse_n' }] };
    expect(envoi('p_depasse_n', etat(false, true, { chaines: [ajoute] }))).toBe('Envoi auto');
  });
  it('les badges d’usage restent (« Premier mail », « Relance ») ; un suivi à un destinataire', () => {
    const A = reglagesParDefaut('assurance_locataire');
    expect(badgesDuModele('assurance_locataire', 'rappel', { premier: true, relances: false, modelePremier: A.modelePremier, chaines: A.chaines })).toEqual(['Premier mail', 'Envoi auto']);
    expect(badgesDuModele('assurance_locataire', 'relance', { premier: true, relances: false, modelePremier: A.modelePremier, chaines: A.chaines })).toEqual(['Relance', 'Envoi manuel']);
  });
});

describe('🔴 les deux combinaisons croisées des interrupteurs fonctionnent', () => {
  const R: ReglagesSuivi = { ...reglagesParDefaut('assurance_locataire'), reportJourOuvre: false };
  const ECH = { cle: '12:2027-03-15', date: '2027-03-15', periodiciteMois: 12 };
  const u = (mails: UniteRelance['mails']): UniteRelance => ({ cle: '7-1', lotId: 7, lotCle: 'L7', personne: '1', nom: '_TEST Loc', a: ['loc@exemple.test'], pour: 'locataire',
    logement: '7 rue _TEST', echeances: [ECH], mails });
  it('premier mail MANUEL + relances AUTO : la chaîne part du premier mail envoyé à la main (il compte comme l’étape 1)', () => {
    const RA: ReglagesSuivi = { ...R, relancesActives: true };
    expect(relancesAutomatiques({ ...R, relancesActives: true })).toBe(true);
    const p = planRelances([u([{ le: '2027-02-10T10:00', modele: 'rappel', a: ['loc@exemple.test'] }])], '2027-02-26', RA, []);
    expect(p.relances.map((x) => [x.etape, x.modele])).toEqual([[2, 'relance']]);
    // sans premier mail envoyé : aucune relance (la chaîne attend le premier mail, à la main)
    expect(planRelances([u([])], '2027-02-26', RA, []).relances).toEqual([]);
  });
  it('premier mail AUTO + relances MANUELLES : le premier mail part (il ne dépend pas de ②) ; aucune relance automatique', () => {
    expect(relancesAutomatiques({ ...R, relancesActives: false })).toBe(false);
    const E = reglagesParDefaut('entretiens');
    const l = { cle: '7-1', lotId: 7, lotCle: 'L7', logement: '7 rue _TEST', locataire: { locataireId: 1, occupationId: 31, nom: '_TEST Loc', emails: ['loc@exemple.test'], entree: null },
      colocataires: [], realisations: [], proprietaires: [], mails: [],
      echeances: [{ entretienId: 12, sorte: 'chaudiere', nom: null, dateAnniversaire: '2027-03-15', periodiciteMois: 12, issueDUneRealisation: false }] } as unknown as LigneEntretien;
    expect(planDuPassage([l], '2027-02-01', new Set(), { ...E, relancesActives: false }).rappels).toHaveLength(1);
  });
});

describe('🔴🔴 (Arno, 04/12/2026) le choix du mode depuis l’écran du suivi ; suivi inactif → « Envoi manuel »', () => {
  it('chaque mode pose ses deux interrupteurs ; ses noms', () => {
    expect(MODES_AUTOMATISATION.map((m) => [libelleMode(m), interrupteursDuMode(m)])).toEqual([
      ['Manuel', { premier: false, relances: false }], ['Semi-auto — premier mail auto', { premier: true, relances: false }],
      ['Semi-auto — relances auto', { premier: false, relances: true }], ['Automatique', { premier: true, relances: true }]]);
    for (const m of MODES_AUTOMATISATION) expect(modeAutomatisation(interrupteursDuMode(m))).toBe(m);
  });
  it('la fenêtre explique en clair : ce qui part tout seul, ce qui reste à la main, l’arrêt au justificatif, les interrupteurs posés ; le rappel « suivi inactif »', () => {
    const r = explicationMode('semi_relances', true);
    expect(r[0]).toBe('Le premier mail reste à la main.');
    expect(r[1]).toContain('Les relances partent toutes seules');
    expect(r).toContain('Tout s’arrête dès que le justificatif est enregistré.');
    expect(r.at(-1)).toBe('Valider règle les deux interrupteurs : « Envoi automatique du premier mail » désactivé, « Relances automatiques » activé.');
    expect(r.some((x) => x.includes('Inactif'))).toBe(false);
    expect(explicationMode('automatique', false)).toContain('Ce suivi est « Inactif » : rien ne part, quel que soit le mode, tant qu’il n’est pas réactivé.');
    expect(explicationMode('manuel', true)[0]).toBe('Rien ne part tout seul.');
  });
  it('🔴 suivi INACTIF : tous les modèles « Envoi manuel », puisque rien ne part (les badges d’usage restent)', () => {
    const E = reglagesParDefaut('entretiens');
    const e: EtatEnvoiAuto = { premier: true, relances: true, modelePremier: E.modelePremier, chaines: E.chaines, suiviActif: false };
    expect(modelesEnvoiAuto('entretiens', e).size).toBe(0);
    expect(badgesDuModele('entretiens', 'rappel', e)).toEqual(['Premier mail', 'Envoi manuel']);
    expect(badgesDuModele('entretiens', 'relance', e)).toEqual(['Relance', 'Envoi manuel']);
    expect(badgesDuModele('entretiens', 'relance', { ...e, suiviActif: true })).toEqual(['Relance', 'Envoi auto']);
  });
});

