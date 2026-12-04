import { describe, expect, it } from 'vitest';
import { alignerChaine, chaineDeBibliotheque, erreursChaine, versionsProprietaireManquantes, type ChaineRelance, type RelanceBibliotheque } from './chainesRelances';
import { alignerChainesDuSuivi, modelesPermisChaine, reglagesParDefaut, relancesDuSuivi, SUIVIS_REGLABLES, coteDuModeleSuivi } from './reglagesSuivis';
import { configDeDepart } from './categoriesSuivi';
import { badgesDuModele } from './modeAutomatisation';
import { cleModeleReglage } from './reglagesSuivis';
import { planRelances, type UniteRelance } from './relancesSuivis';
import type { Bibliotheque } from './modelesMail';
import { deplacerEtapeSaisie, versSaisieChaine } from '../../(admin)/admin/(protected)/location/ChainesRelances';
import { ordonnerSelonChaine } from '../../(admin)/admin/(protected)/location/ModelesSuivi';

/**
 * ══ 🔴🔴 (Arno, 04/12/2026) LA CHAÎNE = LA BIBLIOTHÈQUE. PUR. ══════════════════════════════════════════════════════════════════════════════════════════════
 * « Tout modèle prérempli qui suit la demande initiale est une RELANCE (« Avant date anniversaire » hors premier mail, « Après date anniversaire ») ; « Suite à
 * un appel » n'en est pas. Les relances s'enchaînent dans l'ordre de la bibliothèque, chacune UNE fois ; seule la DERNIÈRE se renvoie. »
 */
const R: RelanceBibliotheque[] = [{ cle: 'relance', cote: 'avant' }, { cle: 'depasse', cote: 'apres' }, { cle: 'depasse_2', cote: 'apres' }, { cle: 'depasse_n', cote: 'apres' }];
const resume = (ch: ChaineRelance) => ch.etapes.map((e) => `${e.modele}:${e.delaiJours}:${e.envois}`);
const biblio = (c: Bibliotheque['suivi'], modeles: Bibliotheque['modeles']): Bibliotheque => ({ suivi: c, modeles });

describe('tous les modèles de relance sont dans la chaîne, et badgés', () => {
  it('la chaîne de départ de CHAQUE suivi = toute la bibliothèque (hors premier mail et « Suite à un appel »), le dernier répété (3 envois, tous les 15 j)', () => {
    for (const c of SUIVIS_REGLABLES) {
      const r = reglagesParDefaut(c);
      for (const ch of r.chaines) {
        const relances = relancesDuSuivi(c, ch.pour, r.modelePremier).map((x) => x.cle);
        expect(ch.etapes.slice(1).map((e) => e.modele)).toEqual(relances);
        expect(relances.some((m) => /^(p_)?appel_/.test(m))).toBe(false);
        expect(ch.etapes.slice(0, -1).every((e) => e.envois === 1)).toBe(true);
        expect([ch.etapes.at(-1)!.envois, ch.renvoiJours]).toEqual([3, 15]);
      }
    }
    expect(resume(reglagesParDefaut('entretiens').chaines[0])).toEqual(['rappel:45:1', 'relance:15:1', 'depasse:1:1', 'depasse_2:15:1', 'depasse_n:15:3']);
  });
  it('badge « Relance » sur CHAQUE modèle de relance (les deux versions) ; jamais sur le premier mail ni « Suite à un appel »', () => {
    const r = reglagesParDefaut('entretiens');
    const etat = { premier: false, relances: false, modelePremier: r.modelePremier, chaines: r.chaines };
    for (const base of ['relance', 'depasse', 'depasse_2', 'depasse_n']) for (const p of ['locataire', 'proprietaire'] as const) {
      expect(badgesDuModele('entretiens', cleModeleReglage('entretiens', base, p), etat)).toContain('Relance');
    }
    expect(badgesDuModele('entretiens', 'rappel', etat)).toEqual(['Premier mail', 'Envoi manuel']);
    expect(badgesDuModele('entretiens', 'appel_echange', etat)).toEqual(['Envoi manuel']);
  });
});

describe('ajout / suppression synchronisés ; la répétition toujours sur le dernier', () => {
  const ch = chaineDeBibliotheque('locataire', { modele: 'rappel', joursAvant: 45 }, R);
  it('une relance « avant » ajoutée : à la FIN de son côté du mur, 15 j après la précédente ; l’ordre des autres gardé', () => {
    const a = alignerChaine(ch, [R[0], { cle: 'perso_4', cote: 'avant' }, ...R.slice(1)]);
    expect(resume(a)).toEqual(['rappel:45:1', 'relance:15:1', 'perso_4:15:1', 'depasse:1:1', 'depasse_2:15:1', 'depasse_n:15:3']);
  });
  it('une relance « après » ajoutée devient la DERNIÈRE : elle reprend la répétition, l’ancien dernier repasse à 1 envoi', () => {
    const a = alignerChaine({ ...ch, etapes: ch.etapes.map((e, k) => (k === ch.etapes.length - 1 ? { ...e, envois: null } : e)) }, [...R, { cle: 'perso_9', cote: 'apres' }]);
    expect(resume(a)).toEqual(['rappel:45:1', 'relance:15:1', 'depasse:1:1', 'depasse_2:15:1', 'depasse_n:15:1', 'perso_9:15:null']);
  });
  it('le premier « après » ajouté (aucun avant lui) : 1 jour après la date', () => {
    const a = alignerChaine({ pour: 'locataire', renvoiJours: 15, etapes: [{ modele: 'rappel', delaiJours: 45, envois: 1 }] }, [{ cle: 'depasse', cote: 'apres' }]);
    expect(resume(a)).toEqual(['rappel:45:1', 'depasse:1:3']);
  });
  it('une relance SUPPRIMÉE (ou passée en « Suite à un appel ») sort ; l’avant-dernier devient le dernier et reprend la répétition', () => {
    const a = alignerChaine(ch, R.slice(0, 3));
    expect(resume(a)).toEqual(['rappel:45:1', 'relance:15:1', 'depasse:1:1', 'depasse_2:15:3']);
    // rien ne change : la chaîne est rendue telle quelle
    expect(alignerChaine(ch, R)).toBe(ch);
  });
  it('« Suite à un appel » hors chaîne : un modèle ajouté rangé en « appel » n’y entre pas ; passé de « rappel » à « appel », il en sort', () => {
    const ajoute = (reserve: 'rappel' | 'appel') => biblio('assurance_locataire', [{ id: 1, cle: 'perso_7', nom: '_TEST', reserve, origine: 'perso', objet: 'o', corps: 'c', supprime: false }]);
    expect(relancesDuSuivi('assurance_locataire', 'locataire', 'rappel', ajoute('rappel')).map((x) => x.cle)).toContain('perso_7');
    expect(relancesDuSuivi('assurance_locataire', 'locataire', 'rappel', ajoute('appel')).map((x) => x.cle)).not.toContain('perso_7');
    const r = reglagesParDefaut('assurance_locataire');
    const avec = alignerChainesDuSuivi('assurance_locataire', r.chaines, r, configDeDepart('assurance_locataire'), ajoute('rappel'));
    expect(avec[0].etapes.map((e) => e.modele)).toContain('perso_7');
    expect(avec[0].etapes.find((e) => e.modele === 'perso_7')?.categorie).toBe('alerte');
    const sans = alignerChainesDuSuivi('assurance_locataire', avec, r, configDeDepart('assurance_locataire'), ajoute('appel'));
    expect(sans[0].etapes.map((e) => e.modele)).not.toContain('perso_7');
  });
});

describe('un seul ordre : la chaîne et la bibliothèque', () => {
  it('déplacer un mail dans la chaîne réordonne la bibliothèque (les relances montrées dans l’ordre de la chaîne) ; la répétition reste sur le dernier', () => {
    const s = versSaisieChaine(reglagesParDefaut('entretiens').chaines[0]);
    const t = deplacerEtapeSaisie(deplacerEtapeSaisie(s, 4, -1), 3, -1); // « Relance n°… » remonte deux fois
    expect(t.etapes.map((e) => `${e.modele}:${e.envois}`)).toEqual(['rappel:1', 'relance:1', 'depasse_n:1', 'depasse:1', 'depasse_2:3']);
    expect(deplacerEtapeSaisie(s, 2, -1)).toBe(s); // pas à travers le mur
    const modeles = ['depasse', 'depasse_2', 'depasse_n'].map((cle) => ({ cle, pour: 'locataire' as const, reserve: 'urgence' as const }));
    expect(ordonnerSelonChaine(modeles, t.etapes.slice(1).map((e) => e.modele)).map((m) => m.cle)).toEqual(['depasse_n', 'depasse', 'depasse_2']);
  });
});

describe('versions locataire / propriétaire', () => {
  it('une relance sans version propriétaire : signalée (manquante), sans erreur bloquante', () => {
    const r = reglagesParDefaut('entretiens');
    const ch: ChaineRelance = { ...r.chaines[0], etapes: [...r.chaines[0].etapes.slice(0, 2), { modele: 'perso_4', delaiJours: 15, envois: 1 }, ...r.chaines[0].etapes.slice(2)] };
    const pP = modelesPermisChaine('entretiens', 'proprietaire');
    expect(versionsProprietaireManquantes(ch, [...pP.avant, ...pP.apres])).toEqual([2]);
    const permis = { avant: [...modelesPermisChaine('entretiens', 'locataire').avant, 'perso_4'], apres: modelesPermisChaine('entretiens', 'locataire').apres };
    const e = erreursChaine(ch, permis, (m) => (m === 'perso_4' ? 'avant' : coteDuModeleSuivi('entretiens', m, 'commun')),
      { permis: pP, cote: (m) => coteDuModeleSuivi('entretiens', m, 'proprietaire') });
    expect(Object.keys(e).filter((k) => k.endsWith('.modeleProprietaire'))).toEqual([]);
  });
});

describe('🔴 {rang} de « Relance n°… » : rempli automatiquement à chaque renvoi', () => {
  it('urgence 1, 2e relance 2, « Relance n°… » 3, puis 4 et 5 à chaque renvoi', () => {
    const r = { ...reglagesParDefaut('assurance_locataire'), relancesActives: true, reportJourOuvre: false };
    const ECH = { cle: '12:2027-03-15', date: '2027-03-15', periodiciteMois: 12 };
    const mails: { le: string; modele: string | null; a: string[] }[] = [];
    const u = (): UniteRelance => ({ cle: '7-1', lotId: 7, lotCle: null, personne: '1', nom: '_TEST', a: ['x@exemple.test'], pour: 'locataire', logement: '7 rue _TEST', echeances: [ECH], mails: [...mails], locataireId: 1 });
    mails.push({ le: '2027-02-28T09:00', modele: 'rappel', a: [] });
    const rangs: string[] = [];
    for (let j = new Date('2027-03-01T12:00:00Z'); j <= new Date('2027-06-30T12:00:00Z'); j.setUTCDate(j.getUTCDate() + 1)) {
      const jour = j.toISOString().slice(0, 10);
      const p = planRelances([u()], jour, r, []);
      for (const x of p.relances) { rangs.push(`${x.modele}:${x.rangTexte}`); mails.push({ le: `${jour}T09:00`, modele: x.modele, a: [] }); }
    }
    expect(rangs).toEqual(['relance:1', 'depasse:1', 'depasse_2:2', 'depasse_n:3', 'depasse_n:4', 'depasse_n:5']);
  });
});
