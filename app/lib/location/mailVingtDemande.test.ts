import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  infosADemander, libelleModele, listeDemande, marqueVingtPourcent, MODELES_DE_DEMANDE, modelesProposes, NOTE_CLOTURE_CONNUE, refusDemandeDepassee, texteModeleVingt,
  type CleModeleVingt, type DonneesModeleVingt, type InfosADemander,
} from './mailVingtPourcent';

/**
 * ══ 🔴🔴 (Arno, 30/11/2026, 16h39) « demander uniquement les informations qui nous manquent. Ces mails ont pour objectif de récupérer 2 informations
 * distinctes, par contre si on a déjà l'une des deux informations il ne faut pas la redemander dans le mail. » ═══════════════════════════════════════
 * ① la date de la prochaine AGO ; ② la date de clôture des comptes. Connue = date OFFICIELLE de la fiche ; une AGO projetée / « à confirmer » MANQUE.
 * 🔴🔴 (Arno, 15/12/2026, 15h29) « Cette fonction ne concerne que l'information sur la date anniversaire de clôture des comptes ; pour les demandes de
 * dernière AGO et d'AGO à venir, laisser le choix à l'utilisateur. » — les modèles ne s'adaptent plus qu'à la clôture (épreuves ci-dessous mises à jour).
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
  // 🔴🔴 (Arno, 15/12/2026, 15h29) l'AGO officielle connue ne retire plus la question de l'AGO : le modèle « prochaine AGO » la demande toujours (le choix
  //    de l'utilisateur) — plus de variante « clôture seule » ; la clôture, elle, n'est demandée que si elle manque
  it('l’AGO officielle connue, la clôture inconnue : l’AGO toujours demandée, et la clôture (le texte « les deux », à l’identique)', () => {
    for (const cle of ['syndic', 'proprietaire', 'syndic_copie'] as const) {
      expect(texte(cle, CLOTURE)).toEqual(texte(cle, TOUT));
      expect(texte(cle, CLOTURE).objet).toBe('Date de la prochaine AGO et date de clôture des comptes — 133 rue des Vignes, 92800 Puteaux');
      expect(texte(cle, CLOTURE).texte).not.toMatch(/ et \.| et ,|  |\n\n\n| ainsi que \./);
    }
    expect(texte('syndic', CLOTURE).texte).not.toContain('Pourriez-vous nous l’indiquer ?');
  });
  it('l’AGO officielle connue, la clôture connue : la date de la prochaine AGO seule (le texte d’avant, à l’identique)', () => {
    for (const cle of ['syndic', 'proprietaire', 'syndic_copie'] as const) expect(texte(cle, { ago: false, cloture: false })).toEqual(texte(cle, AGO));
  });
  it('les libellés de la liste disent ce que chaque modèle demandera (la clôture seule y change quelque chose)', () => {
    expect(libelleModele('syndic', TOUT)).toBe('Syndic — date de la prochaine AGO et date de clôture des comptes');
    expect(libelleModele('proprietaire', CLOTURE)).toBe('Propriétaire — date de la prochaine AGO et date de clôture des comptes');
    expect(libelleModele('syndic_copie', AGO)).toBe('Syndic, propriétaire(s) en copie — date de la prochaine AGO');
    expect(libelleModele('syndic', { ago: false, cloture: false })).toBe('Syndic — date de la prochaine AGO');
    expect(libelleModele('locataire', TOUT)).toBe('Locataire — restitution du solde effectuée');
  });
});

// 🔴🔴 (Arno, 15/12/2026, 15h29) « les modèles existants restent, seul leur texte s'adapte » ; « pour les demandes de dernière AGO et d'AGO à venir, laisser
//    le choix à l'utilisateur » : tout connu, AUCUN modèle n'est plus retiré (le 30/11, les trois « prochaine AGO » l'étaient) ; la note reste
describe('🔴 tout connu : tous les modèles restent proposés (sans la clôture) ; la note dit que la clôture ne sera pas demandée', () => {
  it('modelesProposes et la note', () => {
    const tous = ['syndic', 'proprietaire', 'syndic_copie', 'syndic_derniere', 'proprietaire_derniere', 'syndic_copie_derniere', 'locataire'];
    for (const i of [{ ago: false, cloture: false }, TOUT, AGO, CLOTURE]) expect(modelesProposes(i).map((m) => m.cle)).toEqual(tous);
    expect(modelesProposes({ ago: false, cloture: false }).map((m) => m.libelle)).toEqual(['Syndic — date de la prochaine AGO', 'Propriétaire — date de la prochaine AGO',
      'Syndic, propriétaire(s) en copie — date de la prochaine AGO', 'Syndic — date de la dernière AGO', 'Propriétaire — date de la dernière AGO',
      'Syndic, propriétaire(s) en copie — date de la dernière AGO', 'Locataire — restitution du solde effectuée']);
    // 🔴🔴 (réponse d'Arno, 15/12/2026) la note reformulée pour dire vrai (elle disait « Les deux informations sont déjà connues : rien à demander »)
    expect(NOTE_CLOTURE_CONNUE).toBe('Date de clôture des comptes déjà connue : elle ne sera pas demandée.');
    expect(MODELES_DE_DEMANDE).toEqual(['syndic', 'proprietaire', 'syndic_copie', 'syndic_derniere', 'proprietaire_derniere', 'syndic_copie_derniere']);
  });
});

describe('🔴 une date de clôture saisie entre l’aperçu et l’envoi : jamais redemandée (le serveur relit et refuse)', () => {
  it('la marque porte ce que le mail demande ; le serveur compare la CLÔTURE avec ce qui manque MAINTENANT', () => {
    expect(marqueVingtPourcent({ sortieId: 6, modele: 'syndic', demande: ['ago', 'cloture', 'x'] })).toEqual({ sortieId: 6, modele: 'syndic', demande: ['ago', 'cloture'] });
    expect(marqueVingtPourcent({ sortieId: 6, modele: 'syndic' })).toEqual({ sortieId: 6, modele: 'syndic' });
    // aperçu : les deux manquaient ; l'arrêté est saisi avant l'envoi → refus, rien n'est envoyé
    const avant = listeDemande(TOUT);
    const REFUS = 'La date de clôture des comptes a été enregistrée depuis l’ouverture du modèle : ce mail la redemanderait. Rechoisissez le modèle (il ne demandera que ce qui manque) ; rien n’a été envoyé.';
    expect(refusDemandeDepassee(avant, AGO)).toBe(REFUS);
    // 🔴🔴 (Arno, 15/12/2026, 15h29) seule la clôture est revérifiée : une AGO devenue officielle ne refuse plus l'envoi (le choix de l'utilisateur)
    expect(refusDemandeDepassee(avant, { ago: false, cloture: false })).toBe(REFUS);
    expect(refusDemandeDepassee(['ago'], { ago: false, cloture: true })).toBeNull();
    expect(refusDemandeDepassee(['ago'], AGO)).toBeNull();
    expect(refusDemandeDepassee(['cloture'], AGO)).toBe(REFUS); // un modèle « dernière AGO »
    expect(refusDemandeDepassee([], AGO)).toBeNull();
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
