import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  infosADemander, libelleModele, listeDemande, marqueVingtPourcent, MODELES_DE_DEMANDE, modelesProposes, NOTE_RIEN_A_DEMANDER, refusDemandeDepassee, texteModeleVingt,
  type CleModeleVingt, type DonneesModeleVingt, type InfosADemander,
} from './mailVingtPourcent';

/**
 * ══ 🔴🔴 (Arno, 30/11/2026, 16h39) « demander uniquement les informations qui nous manquent. Ces mails ont pour objectif de récupérer 2 informations
 * distinctes, par contre si on a déjà l'une des deux informations il ne faut pas la redemander dans le mail. » ═══════════════════════════════════════
 * ① la date de la prochaine AGO ; ② la date de clôture des comptes. Connue = date OFFICIELLE de la fiche ; une AGO projetée / « à confirmer » MANQUE.
 */
const OFF = { etat: 'ok', ago: { statut: 'officielle' } };
const PROJ = { etat: 'ok', ago: { statut: 'projetee' } };
const SANS = { etat: 'sans_ago' };
const ARRETE = { jour: 31, mois: 12 };

describe('🔴 ce qui manque : les 4 combinaisons, une AGO projetée compte comme manquante', () => {
  it('rien connu · AGO seule · clôture seule · tout connu', () => {
    expect(infosADemander({ arrete: null, suivi: SANS })).toEqual({ ago: true, cloture: true });
    expect(infosADemander({ arrete: null, suivi: OFF })).toEqual({ ago: false, cloture: true });
    expect(infosADemander({ arrete: ARRETE, suivi: SANS })).toEqual({ ago: true, cloture: false });
    expect(infosADemander({ arrete: ARRETE, suivi: OFF })).toEqual({ ago: false, cloture: false });
  });
  it('une AGO PROJETÉE (ou « à confirmer », qui en est une) : manquante', () => {
    expect(infosADemander({ arrete: ARRETE, suivi: PROJ })).toEqual({ ago: true, cloture: false });
    expect(infosADemander({ arrete: null, suivi: PROJ })).toEqual({ ago: true, cloture: true });
  });
});

const D: DonneesModeleVingt = { logement: '133 rue des Vignes, 92800 Puteaux', exercice: '2026-12-31', ago: null, dateSortie: '2026-10-01',
  locataires: ['Stéphanie NGUYEN'], proprietaires: ['M. Jean SERI'] };
const texte = (cle: CleModeleVingt, demander: InfosADemander) => texteModeleVingt(cle, { ...D, demander });
const TOUT: InfosADemander = { ago: true, cloture: true };
const AGO: InfosADemander = { ago: true, cloture: false };
const CLOTURE: InfosADemander = { ago: false, cloture: true };

describe('🔴 l’objet, la demande et la question suivent ce qui manque (sans phrase vide ni « et » orphelin)', () => {
  it('les deux manquent : l’objet et le texte demandent les deux', () => {
    const s = texte('syndic', TOUT);
    expect(s.objet).toBe('Date de la prochaine AGO et date de clôture des comptes — 133 rue des Vignes, 92800 Puteaux');
    expect(s.texte).toContain('nous avons besoin de connaître la date de la prochaine assemblée générale ordinaire, ainsi que la date de clôture des comptes (date d’arrêté de l’exercice) de la copropriété.');
    expect(s.texte).toContain('Pourriez-vous nous indiquer ces deux dates, ou nous transmettre la convocation dès qu’elle sera disponible ?');
    expect(texte('proprietaire', TOUT).texte).toContain('pourriez-vous nous la communiquer, ainsi que la date de clôture des comptes (date d’arrêté de l’exercice) de la copropriété ?');
  });
  it('seule l’AGO manque : le texte d’avant (aucune mention de la clôture à demander)', () => {
    const s = texte('syndic', AGO);
    expect(s.objet).toBe('Date de la prochaine AGO — 133 rue des Vignes, 92800 Puteaux');
    expect(s.texte).toContain('nous avons besoin de connaître la date de la prochaine assemblée générale ordinaire, au cours de laquelle seront approuvés les comptes de l’exercice clos le 31/12/2026.');
    expect(s.texte).not.toContain('date de clôture des comptes');
    // sans `demander` (écran d'avant) : exactement le même texte
    expect(texteModeleVingt('syndic', D)).toEqual(s);
  });
  it('seule la clôture manque : jamais la date de l’AGO demandée', () => {
    for (const cle of ['syndic', 'proprietaire', 'syndic_copie'] as const) {
      const s = texte(cle, CLOTURE);
      expect(s.objet).toBe('Date de clôture des comptes — 133 rue des Vignes, 92800 Puteaux');
      expect(s.texte).toContain('la date de clôture des comptes (date d’arrêté de l’exercice) de la copropriété');
      expect(s.texte).not.toMatch(/date de la prochaine assemblée générale ordinaire(, ainsi| \?|, pourriez| au cours)/);
      expect(s.texte).not.toMatch(/ et \.| et ,|  |\n\n\n| ainsi que \./);
    }
    expect(texte('syndic', CLOTURE).texte).toContain('Pourriez-vous nous l’indiquer ?');
  });
  it('les libellés de la liste disent ce que chaque modèle demandera', () => {
    expect(libelleModele('syndic', TOUT)).toBe('Syndic — date de la prochaine AGO et date de clôture des comptes');
    expect(libelleModele('proprietaire', CLOTURE)).toBe('Propriétaire — date de clôture des comptes');
    expect(libelleModele('syndic_copie', AGO)).toBe('Syndic, propriétaire(s) en copie — date de la prochaine AGO');
    expect(libelleModele('locataire', TOUT)).toBe('Locataire — restitution du solde effectuée');
  });
});

describe('🔴 tout connu : le modèle de demande n’est pas proposé ; le message libre et la restitution restent', () => {
  it('modelesProposes et la note', () => {
    // 🔴🔴 (Arno, 15/12/2026, 15h29) « pour les demandes de dernière AGO […] laisser le choix à l'utilisateur » : les modèles « dernière AGO » restent proposés
    expect(modelesProposes({ ago: false, cloture: false }).map((m) => m.cle)).toEqual(['syndic_derniere', 'proprietaire_derniere', 'syndic_copie_derniere', 'locataire']);
    expect(modelesProposes(TOUT).map((m) => m.cle)).toEqual(['syndic', 'proprietaire', 'syndic_copie', 'syndic_derniere', 'proprietaire_derniere', 'syndic_copie_derniere', 'locataire']);
    expect(NOTE_RIEN_A_DEMANDER).toBe('Les deux informations sont déjà connues : rien à demander');
    expect(MODELES_DE_DEMANDE).toEqual(['syndic', 'proprietaire', 'syndic_copie', 'syndic_derniere', 'proprietaire_derniere', 'syndic_copie_derniere']);
  });
});

describe('🔴 une date saisie entre l’aperçu et l’envoi : jamais redemandée (le serveur relit et refuse)', () => {
  it('la marque porte ce que le mail demande ; le serveur compare avec ce qui manque MAINTENANT', () => {
    expect(marqueVingtPourcent({ sortieId: 6, modele: 'syndic', demande: ['ago', 'cloture', 'x'] })).toEqual({ sortieId: 6, modele: 'syndic', demande: ['ago', 'cloture'] });
    expect(marqueVingtPourcent({ sortieId: 6, modele: 'syndic' })).toEqual({ sortieId: 6, modele: 'syndic' });
    // aperçu : les deux manquaient ; l'arrêté est saisi avant l'envoi → refus, rien n'est envoyé
    const avant = listeDemande(TOUT);
    expect(refusDemandeDepassee(avant, AGO)).toBe('La date de clôture des comptes a été enregistrée depuis l’ouverture du modèle : ce mail la redemanderait. Rechoisissez le modèle (il ne demandera que ce qui manque) ; rien n’a été envoyé.');
    expect(refusDemandeDepassee(avant, { ago: false, cloture: false })).toContain('La date de la prochaine AGO et la date de clôture des comptes ont été enregistrées');
    expect(refusDemandeDepassee(['ago'], AGO)).toBeNull();
    expect(refusDemandeDepassee(undefined, { ago: false, cloture: false })).toBeNull();
  });
  it('la route d’envoi relit ce qui manque À L’ENVOI, pour les seuls modèles de demande, avant toute écriture ; la lecture de l’aperçu est la même fonction', () => {
    const route = readFileSync('app/(admin)/api/admin/gestion/envois/route-logique.ts', 'utf8');
    expect(route).toContain('const maintenant = await infosADemanderDeLaSortie(vingt.sortieId);');
    expect(route).toContain('refusDemandeDepassee(vingt.demande, maintenant)');
    expect(route.indexOf('refusDemandeDepassee(vingt.demande, maintenant)')).toBeLessThan(route.indexOf('await noterMailVingt('));
    const apercu = readFileSync('app/(admin)/api/admin/gestion/preavis/route.ts', 'utf8');
    expect(apercu).toContain('const i = await infosADemanderDeLaSortie(Number(infos));');
    const repo = readFileSync('app/lib/location/vingtPourcentRepo.ts', 'utf8');
    expect(repo).toContain('return infosADemander({ arrete, suivi });');
  });
});
