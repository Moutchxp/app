import { describe, expect, it } from 'vitest';
import { rappelModeALaReactivation, badgesDuModele, cartoucheMode, explicationMode, interrupteursDuMode, libelleMode, modeAutomatisation, modelesEnvoiAuto, MODES_AUTOMATISATION, refusCombinaison, relancesActivables, relancesAutomatiques, RELANCES_AUSSI_DESACTIVEES, type EtatEnvoiAuto } from './modeAutomatisation';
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
  it('🔴🔴 TROIS modes seulement : Manuel / Semi-auto (premier mail auto) / Automatique ; ② sans ① ne part pas : « Manuel »', () => {
    expect(modeAutomatisation({ premier: false, relances: false })).toBe('manuel');
    expect(modeAutomatisation({ premier: true, relances: false })).toBe('semi_premier');
    expect(modeAutomatisation({ premier: true, relances: true })).toBe('automatique');
    expect(modeAutomatisation({ premier: false, relances: true })).toBe('manuel');
    expect([[false, false], [true, false], [true, true]].map(([p, r]) => cartoucheMode({ premier: p, relances: r }).texte)).toEqual(['Manuel', 'Semi-auto — premier mail auto', 'Automatique']);
    expect([[false, false], [true, false], [true, true]].map(([p, r]) => cartoucheMode({ premier: p, relances: r }).teinte)).toEqual(['manuel', 'semi', 'automatique']);
    for (const [p, r] of [[false, false], [true, false], [true, true], [false, true]]) {
      const c = cartoucheMode({ premier: p, relances: r }); expect(c.texte + c.infobulle).not.toMatch(/relances auto(?!matiques)/);
    }
  });
  it('l’info-bulle explique le mode et dit l’état des deux interrupteurs', () => {
    const c = cartoucheMode({ premier: true, relances: false });
    expect(c.infobulle).toContain('Semi-auto : le premier mail part automatiquement ; les relances s’envoient à la main.');
    expect(c.infobulle).toContain('Envoi automatique du premier mail : activé ; relances automatiques : désactivé.');
  });
  it('🔴🔴 la combinaison interdite : ② ne s’active que si ① l’est (la même règle pour l’écran, le serveur et le moteur)', () => {
    expect([relancesActivables(true), relancesActivables(false)]).toEqual([true, false]);
    expect(refusCombinaison({ premier: false, relances: true })).toBe('Activez d’abord l’envoi automatique du premier mail.');
    expect([refusCombinaison({ premier: true, relances: true }), refusCombinaison({ premier: false, relances: false }), refusCombinaison({ premier: true, relances: false })]).toEqual([null, null, null]);
    expect([relancesAutomatiques({ relancesActives: true }, true), relancesAutomatiques({ relancesActives: true }, false), relancesAutomatiques({ relancesActives: false }, true)]).toEqual([true, false, false]);
    expect(RELANCES_AUSSI_DESACTIVEES).toBe('Les relances automatiques seront aussi désactivées.');
  });
  // 🔴🔴 (Arno, 04/12/2026, remplace « Manuel — suivi inactif » quels que soient les interrupteurs) : le mode RÉELLEMENT réglé, avec la pause en plus —
  //    « pour qu'on ne réactive jamais un suivi en croyant être en Manuel »
  it('🔴 suivi INACTIF : les TROIS modes en pause — le mode réellement réglé, la pause en plus ; l’info-bulle le dit ; la réactivation rappelle le mode', () => {
    const cas: [boolean, boolean, string, string][] = [
      [false, false, 'Manuel (suivi inactif)', 'Mode réglé : « Manuel ». Aucun mail ne partira tout seul : le premier mail et les relances s’enverront à la main.'],
      [true, false, 'Semi-auto — premier mail auto (en pause : suivi inactif)', 'Mode réglé : « Semi-auto — premier mail auto ». Le premier mail partira automatiquement ; les relances s’enverront à la main.'],
      [true, true, 'Automatique (en pause : suivi inactif)', 'Mode réglé : « Automatique ». Le premier mail et les relances partiront automatiquement.']];
    for (const [p, r, texte, reactivation] of cas) {
      const c = cartoucheMode({ premier: p, relances: r }, false);
      expect([c.texte, c.teinte]).toEqual([texte, 'inactif']);
      expect(c.infobulle).toContain('Suivi inactif : aucun mail ne part automatiquement pour l’instant.');
      expect(c.infobulle).toContain(`Mode réglé : « ${texte.replace(/ \((en pause : )?suivi inactif\)$/, '')} »`);
      expect(rappelModeALaReactivation({ premier: p, relances: r })).toBe(reactivation);
    }
    expect(cartoucheMode({ premier: true, relances: false }, false).infobulle).toContain('À la réactivation : le premier mail partira automatiquement');
    // actif : inchangé
    expect(cartoucheMode({ premier: true, relances: false }, true).texte).toBe('Semi-auto — premier mail auto');
  });
});

describe('« Envoi auto » / « Envoi manuel » des modèles — la même fonction pour l’écran et le serveur', () => {
  const E = reglagesParDefaut('entretiens');
  const etat = (premier: boolean, relances: boolean, o: Partial<EtatEnvoiAuto> = {}): EtatEnvoiAuto => ({ premier, relances, modelePremier: E.modelePremier, chaines: E.chaines, ...o });
  const envoi = (cle: string, e: EtatEnvoiAuto) => badgesDuModele('entretiens', cle, e).at(-1);
  it('① seul : le modèle du premier mail (les deux versions) ; ① et ② : aussi les étapes de relance ; ② sans ① : rien', () => {
    expect([...modelesEnvoiAuto('entretiens', etat(true, false))].sort()).toEqual(['p_rappel', 'rappel']);
    expect([...modelesEnvoiAuto('entretiens', etat(true, true))].sort()).toEqual(['depasse', 'depasse_2', 'depasse_n', 'p_depasse', 'p_depasse_2', 'p_depasse_n', 'p_rappel', 'p_relance', 'rappel', 'relance']);
    expect(modelesEnvoiAuto('entretiens', etat(false, true)).size).toBe(0);
    expect(modelesEnvoiAuto('entretiens', etat(false, false)).size).toBe(0);
    expect([envoi('rappel', etat(true, false)), envoi('relance', etat(true, false)), envoi('relance', etat(true, true)), envoi('relance', etat(false, true))])
      .toEqual(['Envoi auto', 'Envoi manuel', 'Envoi auto', 'Envoi manuel']);
  });
  it('un modèle changé dans la chaîne, un mail ajouté ou retiré : le badge suit', () => {
    const ch = E.chaines[0];
    const change = { ...ch, etapes: [ch.etapes[0], { ...ch.etapes[1], modele: 'depasse_2', modeleProprietaire: 'depasse_2' }, ch.etapes[2]] };
    expect(envoi('relance', etat(true, true, { chaines: [change] }))).toBe('Envoi manuel');
    expect(envoi('depasse_2', etat(true, true, { chaines: [change] }))).toBe('Envoi auto');
    const retire = { ...ch, etapes: ch.etapes.slice(0, 2) };
    expect(envoi('depasse', etat(true, true, { chaines: [retire] }))).toBe('Envoi manuel');
    const ajoute = { ...ch, etapes: [...ch.etapes, { ...ch.etapes[2], modele: 'depasse_n', modeleProprietaire: 'depasse_n' }] };
    expect(envoi('p_depasse_n', etat(true, true, { chaines: [ajoute] }))).toBe('Envoi auto');
  });
  it('les badges d’usage restent (« Premier mail », « Relance ») ; un suivi à un destinataire', () => {
    const A = reglagesParDefaut('assurance_locataire');
    expect(badgesDuModele('assurance_locataire', 'rappel', { premier: true, relances: false, modelePremier: A.modelePremier, chaines: A.chaines })).toEqual(['Premier mail', 'Envoi auto']);
    expect(badgesDuModele('assurance_locataire', 'relance', { premier: true, relances: false, modelePremier: A.modelePremier, chaines: A.chaines })).toEqual(['Relance', 'Envoi manuel']);
  });
});

describe('🔴 les combinaisons des interrupteurs (② sans ① n’existe plus)', () => {
  const R: ReglagesSuivi = { ...reglagesParDefaut('assurance_locataire'), reportJourOuvre: false };
  const ECH = { cle: '12:2027-03-15', date: '2027-03-15', periodiciteMois: 12 };
  const u = (mails: UniteRelance['mails']): UniteRelance => ({ cle: '7-1', lotId: 7, lotCle: 'L7', personne: '1', nom: '_TEST Loc', a: ['loc@exemple.test'], pour: 'locataire',
    logement: '7 rue _TEST', echeances: [ECH], mails });
  it('🔴🔴 premier mail MANUEL + relances AUTO : n’existe plus — sans ①, le moteur ne lance aucune relance', () => {
    expect(relancesAutomatiques({ ...R, relancesActives: true }, false)).toBe(false);
  });
  it('Automatique : la chaîne part du premier mail envoyé (un premier mail envoyé à la main compte aussi comme l’étape 1)', () => {
    const RA: ReglagesSuivi = { ...R, relancesActives: true };
    expect(relancesAutomatiques(RA, true)).toBe(true);
    const p = planRelances([u([{ le: '2027-02-10T10:00', modele: 'rappel', a: ['loc@exemple.test'] }])], '2027-02-26', RA, []);
    expect(p.relances.map((x) => [x.etape, x.modele])).toEqual([[2, 'relance']]);
    expect(planRelances([u([])], '2027-02-26', RA, []).relances).toEqual([]);
  });
  it('premier mail AUTO + relances MANUELLES : le premier mail part (il ne dépend pas de ②) ; aucune relance automatique', () => {
    expect(relancesAutomatiques({ ...R, relancesActives: false }, true)).toBe(false);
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
      ['Manuel', { premier: false, relances: false }], ['Semi-auto — premier mail auto', { premier: true, relances: false }], ['Automatique', { premier: true, relances: true }]]);
    for (const m of MODES_AUTOMATISATION) expect(refusCombinaison(interrupteursDuMode(m))).toBeNull();
    for (const m of MODES_AUTOMATISATION) expect(modeAutomatisation(interrupteursDuMode(m))).toBe(m);
  });
  it('la fenêtre explique en clair : ce qui part tout seul, ce qui reste à la main, l’arrêt au justificatif, les interrupteurs posés ; le rappel « suivi inactif »', () => {
    const r = explicationMode('semi_premier', true);
    expect(r[0]).toContain('Le premier mail part tout seul');
    expect(r[1]).toBe('Les relances restent à la main.');
    expect(r).toContain('Tout s’arrête dès que le justificatif est enregistré.');
    expect(r.at(-1)).toBe('Valider règle les deux interrupteurs : « Envoi automatique du premier mail » activé, « Relances automatiques » désactivé.');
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

