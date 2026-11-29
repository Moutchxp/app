import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  adresseImmeuble, apercuPropagation, chiffresTelephone, choixDe, cleImmeuble, communeLisible, coproprietesRetirees,
  formaterTelephone, formulaireModifie, formulaireVide, contactVide, immeublesQuiRepondent, ligneContact, motBiensEnGestion,
  PERSONNALISE, saisieTelephone, lotsDuPortefeuille, cleNom, cleEmail, doublonsLocaux, motDoublon, detacher, nomAvecVille, libellesDe, trierParNom, filtrerCatalogue, suiviParDefaut, suitImmeuble, affecter, motContacts, motBiens, adressesDepuisApi, urlApiAdresse, casserPrenom, casserNom, adresseManquante, contactModifie, copieContact, nomAffiche, telephoneComplet, appliquerBrouillon, MOTIF_ADRESSE_INCOMPLETE, prenomNom, syndicsQuiRepondent, validerSyndic, versFormulaire, versSaisie,
  type FicheSyndic, type ImmeubleConnu, type SyndicResume,
  civiliteLue, formuleAppel, prenomNomCivil, type Civilite,
  marquerParti, reintegrer, phraseDepart, boutonDepart,
  versFormulaireImmeuble, refusContactImmeuble, categorieDe,
} from './syndics';

/**
 * LOTS ANNUAIRE-SYNDICS-ET-ENTETE-BIEN (commit 2) et FICHE-SYNDIC-FINITIONS — l'annuaire des syndics : règles pures,
 * dépôt (requêtes et paramètres liés, base simulée), migrations 324-325, et garanties sur les écrans.
 */

const appels: Array<{ sql: string; params: unknown[] }> = [];
let reponses: Array<(sql: string) => { rows: unknown[] } | undefined> = [];
const repondre = (sql: string): { rows: unknown[] } => {
  for (const r of reponses) { const x = r(sql); if (x) return x; }
  return { rows: [] };
};
vi.mock('../db/client', () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => { appels.push({ sql, params }); return repondre(sql); }),
  withTransaction: vi.fn(async (fn: (q: unknown) => Promise<unknown>) =>
    fn(async (sql: string, params: unknown[] = []) => { appels.push({ sql, params }); return repondre(sql); })),
}));

const norm = (s: string): string => s.replace(/\s+/g, ' ');
const auteur = { id: 7, libelle: 'arno' };
const im = (libelle: string, codePostal = '', commune = '') => ({ libelle, codePostal, commune });
/** LOT FICHE-SYNDIC-COORDONNEES-ET-ENTETE — rue, code postal et ville sont désormais obligatoires. */
const ADR = { adresse: '1 rue _TEST', codePostal: '75001', ville: 'Paris' };

describe('les règles pures', () => {
  it('la clé d\'un immeuble est sa forme normalisée (casse, accents, ponctuation)', () => {
    expect(cleImmeuble('12, Rue de l\'Église')).toBe(cleImmeuble('12 rue de l eglise'));
    expect(cleImmeuble(null)).toBe('');
  });

  it('le nom du cabinet est obligatoire', () => {
    expect(validerSyndic({ ...ADR, nom: '  ' })).toEqual({ ok: false, motif: 'Le nom du cabinet est obligatoire.' });
  });

  it('un contact a au moins un nom, un prénom ou un titre ; un contact vide est ignoré', () => {
    expect(validerSyndic({ ...ADR, nom: 'Cab', contacts: [{ coordonnees: [{ sorte: 'telephone', valeur: '01' }] }] }).ok).toBe(false);
    const v = validerSyndic({ ...ADR, nom: 'Cab', contacts: [{}, { titre: 'Service comptabilité' }] });
    expect(v.ok && v.syndic.contacts.length).toBe(1);
  });

  it('des coordonnées illimitées, vides ignorées, e-mail vérifié, téléphone enregistré EN CHIFFRES', () => {
    const v = validerSyndic({ ...ADR, nom: 'Cab', contacts: [{ nom: 'Durand', coordonnees: [
      { sorte: 'email', libelle: 'Ligne directe', valeur: 'a@b.fr' },
      { sorte: 'telephone', libelle: 'Portable', valeur: '06 13 86 18 77' },
      { sorte: 'telephone', libelle: '', valeur: '   ' },
    ] }] });
    expect(v.ok && v.syndic.contacts[0].coordonnees.map((k) => k.valeur)).toEqual(['a@b.fr', '0613861877']);
    expect(validerSyndic({ ...ADR, nom: 'Cab', contacts: [{ nom: 'D', coordonnees: [{ sorte: 'email', valeur: 'pas-un-mail' }] }] }).ok).toBe(false);
  });

  it('deux standards au plus, en chiffres ; le second remonte si le premier est vide', () => {
    const v = validerSyndic({ ...ADR, nom: 'Cab', telephone: '', telephone2: '+33 6 13 86 18 77' });
    expect(v.ok && [v.syndic.telephone, v.syndic.telephone2]).toEqual(['+33613861877', '']);
  });

  it('les immeubles sont dédoublonnés par leur clé, avec code postal et commune ; l\'ancienne forme texte passe', () => {
    const v = validerSyndic({ ...ADR, nom: 'Cab', immeubles: [im('12 rue X', '92400', 'Courbevoie'), '12 RUE X', '', im('3 av Y')] });
    expect(v.ok && v.syndic.immeubles).toEqual([im('12 rue X', '92400', 'Courbevoie'), im('3 av Y')]);
  });

  const connus: ImmeubleConnu[] = [
    { cle: cleImmeuble('12 rue X'), libelle: '12 rue X', codePostal: '92400', commune: 'Courbevoie', syndic: null,
      lots: [{ id: 1, numero: '101', adresse: '12 rue X', commune: 'Paris' }, { id: 2, numero: '102', adresse: '12 rue X', commune: 'Paris' }] },
    { cle: cleImmeuble('3 av Y'), libelle: '3 av Y', codePostal: '69001', commune: 'Lyon', syndic: { id: 9, nom: 'Autre' },
      lots: [{ id: 3, numero: '201', adresse: '3 av Y', commune: 'Lyon' }] },
    { cle: cleImmeuble('8 rue Sans Lot'), libelle: '8 rue Sans Lot', codePostal: null, commune: null, syndic: null, lots: [] },
  ];

  it('AVANT VALIDATION : la liste des biens qui recevront ce syndic, et les changements de syndic', () => {
    const a = apercuPropagation([im('12 rue x'), im('3 av Y'), im('immeuble inconnu')], connus, 5);
    expect(a.lots.map((l) => l.numero)).toEqual(['101', '102', '201']);
    expect(a.changements).toEqual([{ immeuble: '3 av Y', ancien: 'Autre' }]);
    expect(a.sansLot).toEqual(['immeuble inconnu']);
    expect(apercuPropagation([im('3 av Y')], connus, 9).changements).toEqual([]);
  });

  it('auto-complétion DÈS 2 CARACTÈRES, sur le portefeuille seulement (immeubles qui ont des lots), par mots', () => {
    expect(immeublesQuiRepondent('1', connus)).toEqual([]);
    expect(immeublesQuiRepondent('12', connus).map((i) => i.libelle)).toEqual(['12 rue X']);
    expect(immeublesQuiRepondent('courbevoie 12', connus).map((i) => i.libelle)).toEqual(['12 rue X']);
    expect(immeublesQuiRepondent('sans lot', connus)).toEqual([]);
    expect(motBiensEnGestion(0)).toBe('aucun bien en gestion à cette adresse');
    expect(motBiensEnGestion(1)).toBe('1 bien en gestion à cette adresse');
    expect(motBiensEnGestion(3)).toBe('3 biens en gestion à cette adresse');
  });

  it('recherche de syndic par nom / e-mail / domaine', () => {
    const s: SyndicResume[] = [
      { id: 1, nom: 'Citya', email: null, telephone: null, nbCoproprietes: 0, nbBiens: 0, cherchable: 'citya agence citya com' },
      { id: 2, nom: 'Foncia', email: null, telephone: null, nbCoproprietes: 0, nbBiens: 0, cherchable: 'foncia foncia fr' },
    ];
    expect(syndicsQuiRepondent('citya.com', s).map((x) => x.id)).toEqual([1]);
    expect(syndicsQuiRepondent('', s)).toHaveLength(2);
  });

  it('titres et libellés : prédéfinis, ou « Personnalisé » + champ libre ; aller-retour fiche → formulaire → saisie', () => {
    expect(choixDe('Responsable de copropriété', ['Responsable de copropriété'])).toEqual({ choix: 'Responsable de copropriété', libre: '' });
    expect(choixDe('Gardienne', ['Responsable de copropriété'])).toEqual({ choix: PERSONNALISE, libre: 'Gardienne' });
    const fiche: FicheSyndic = {
      id: 3, nom: 'Cab', adresse: '1 rue A', codePostal: '75001', ville: 'Paris', telephone: '0100000000', telephone2: '0200000000',
      email: 'c@cab.fr', note: null,
      creeLe: '2026-10-10', creeParLibelle: 'arno', majLe: null, majParLibelle: null,
      contacts: [{ id: 4, titre: 'Gardienne', prenom: 'Léa', nom: null, tousImmeubles: true, immeubles: [],
        coordonnees: [{ id: 5, sorte: 'telephone', libelle: 'Portable', valeur: '0613861877' }] }],
      coproprietes: [{ id: 6, cle: 'x', libelle: '12 rue X', codePostal: '92400', commune: 'Courbevoie', debut: '2026-10-10', lots: [] }],
      historique: [],
    };
    const f = versFormulaire(fiche);
    expect(f.telephones).toEqual(['01 00 00 00 00', '02 00 00 00 00']);
    // LOT FICHE-SYNDIC-CONTACTS-TROIS-ETATS — « replié / ouvert / en modification » est un état d'ÉCRAN, plus une donnée.
    expect('replie' in f.contacts[0]).toBe(false);
    expect(f.contacts[0].coordonnees[0].valeur).toBe('06 13 86 18 77');
    const s = versSaisie(f);
    expect([s.telephone, s.telephone2, s.codePostal, s.ville]).toEqual(['0100000000', '0200000000', '75001', 'Paris']);
    expect(s.contacts[0]).toMatchObject({ id: 4, titre: 'Gardienne', prenom: 'Léa' });
    expect(s.contacts[0].coordonnees[0]).toMatchObject({ id: 5, libelle: 'Portable', valeur: '0613861877' });
    // LOT COPRO-PLUSIEURS-ADRESSES — CE QU'IL DISAIT AVANT : la copropriété seule ; elle porte désormais ses adresses
    // secondaires (ici aucune : la liste entière, vide).
    expect(s.immeubles).toEqual([{ ...im('12 rue X', '92400', 'Courbevoie'), adresses: [] }]);
    expect(coproprietesRetirees([im('12 rue X'), im('3 av Y')], [im('12 RUE X')])).toEqual(['3 av Y']);
  });

  it('« des modifications en cours » : rien ne bouge ⇒ non ; replier un contact n\'est pas une modification', () => {
    const a = formulaireVide(null);
    expect(formulaireModifie(a, { ...a })).toBe(false);
    expect(formulaireModifie(a, { ...a, nom: 'X' })).toBe(true);
  });
});

describe('l\'adresse du syndic est OBLIGATOIRE — rue, code postal (5 chiffres), ville', () => {
  it('le serveur refuse une saisie sans rue, sans code postal à 5 chiffres ou sans ville', () => {
    for (const manque of [{ adresse: '' }, { codePostal: '9240' }, { codePostal: '' }, { ville: ' ' }]) {
      expect(validerSyndic({ ...ADR, nom: 'Cab', ...manque })).toEqual({ ok: false, motif: MOTIF_ADRESSE_INCOMPLETE });
    }
    expect(validerSyndic({ ...ADR, nom: 'Cab' }).ok).toBe(true);
  });
  it('l\'écran sait QUEL champ manque (pour le cercler de rouge)', () => {
    expect(adresseManquante({ adresse: '', codePostal: '92400', ville: '' })).toEqual(['adresse', 'ville']);
    expect(adresseManquante({ adresse: '1 rue', codePostal: 'abcde', ville: 'X' })).toEqual(['codePostal']);
    expect(adresseManquante(ADR)).toEqual([]);
  });
  it('« Prénom NOM »', () => {
    expect(prenomNom('Léa', 'Durand')).toBe('Léa DURAND');
    expect(prenomNom('', 'durand')).toBe('DURAND');
  });
});

describe('LOT FICHE-SYNDIC-CONTACTS-TROIS-ETATS — les règles d\'un contact en modification', () => {
  const base = { cle: 'k1', id: 4, titreChoix: 'Responsable de copropriété', titreLibre: '', prenom: 'Marie', nom: 'Dupont',
    civilite: null as Civilite | null, tousImmeubles: true, immeubles: [] as string[],
    coordonnees: [{ cle: 'c1', id: 5, sorte: 'telephone' as const, choix: 'Portable', libre: '', valeur: '06 13 86 18 77' }] };
  it('« Modifier » devient « Valider » dès qu\'un champ change — et pas pour un simple reformatage', () => {
    expect(contactModifie(base, copieContact(base))).toBe(false);
    expect(contactModifie(base, { ...base, nom: 'Durand' })).toBe(true);
    expect(contactModifie(base, { ...base, coordonnees: [{ ...base.coordonnees[0], valeur: '0613861877' }] })).toBe(false);
    expect(contactModifie(base, { ...base, coordonnees: [] })).toBe(true);
  });
  it('un NOUVEAU contact est « modifié » dès qu\'un champ est rempli', () => {
    expect(contactModifie(null, { ...base, titreChoix: '', prenom: '', nom: '', coordonnees: [] })).toBe(false);
    expect(contactModifie(null, { ...base, titreChoix: '', prenom: 'X', nom: '', coordonnees: [] })).toBe(true);
  });
  it('« Supprimer Marie DUPONT ? » ; « Copier » seulement pour un numéro complet', () => {
    expect(nomAffiche(base)).toBe('Marie DUPONT');
    expect(nomAffiche({ ...base, prenom: '', nom: '' })).toBe('Responsable de copropriété');
    expect(telephoneComplet('06 13 86 18 77')).toBe(true);
    expect(telephoneComplet('+33 6 13 86 18 77')).toBe(true);
    expect(telephoneComplet('06 13')).toBe(false);
  });
  it('« Valider » reporte le brouillon dans la fiche : remplacé, ou ajouté s\'il est nouveau ; la copie est indépendante', () => {
    const f = { ...formulaireVide(null), contacts: [base] };
    expect(appliquerBrouillon(f, { cle: 'k1', brouillon: { ...base, nom: 'Durand' }, nouveau: false }).contacts.map((c) => c.nom)).toEqual(['Durand']);
    expect(appliquerBrouillon(f, { cle: 'k2', brouillon: { ...base, cle: 'k2', nom: 'Neuf' }, nouveau: true }).contacts.map((c) => c.nom)).toEqual(['Dupont', 'Neuf']);
    const copie = copieContact(base);
    copie.coordonnees[0].valeur = 'X';
    expect(base.coordonnees[0].valeur).toBe('06 13 86 18 77');
  });
});

describe('LOT SYNDIC-ADRESSE-AUTOCOMPLETE-ET-CASSE-NOMS — la réponse de l\'API Adresse, la casse des noms', () => {
  it('une réponse de l\'API → rue / code postal / ville ; écarte l\'incomplet et les doublons', () => {
    const r = adressesDepuisApi({ features: [
      { properties: { name: '8 Rue Denfert-Rochereau', postcode: '92100', city: 'Boulogne-Billancourt' } },
      { properties: { name: '8 Rue Denfert-Rochereau', postcode: '92100', city: 'Boulogne-Billancourt' } },
      { properties: { name: '8 Avenue Denfert-Rochereau', postcode: '75014', city: 'Paris' } },
      { properties: { name: '8 Rue Denfert-Rochereau', postcode: '69004', city: 'Lyon' } },
      { properties: { name: '', postcode: '75001', city: 'Paris' } },
      { properties: { name: 'Lieu-dit', city: 'Quelque Part' } },
    ] });
    expect(r.map((a) => `${a.libelle}, ${a.codePostal ?? '—'} ${a.commune}`)).toEqual([
      '8 Rue Denfert-Rochereau, 92100 Boulogne-Billancourt', '8 Avenue Denfert-Rochereau, 75014 Paris',
      '8 Rue Denfert-Rochereau, 69004 Lyon', 'Lieu-dit, — Quelque Part',
    ]);
    expect(adressesDepuisApi(null)).toEqual([]);
    expect(urlApiAdresse(' 8 Rue Denfert ')).toBe('https://api-adresse.data.gouv.fr/search/?q=8%20Rue%20Denfert&limit=7&autocomplete=1');
  });
  it('prénom : « jean-pierre » → « Jean-Pierre », « MARIE CLAIRE » → « Marie Claire », accents conservés', () => {
    expect(casserPrenom('jean-pierre')).toBe('Jean-Pierre');
    expect(casserPrenom('MARIE CLAIRE')).toBe('Marie Claire');
    expect(casserPrenom('éLODIE')).toBe('Élodie');
    expect(casserPrenom("  anne-marie  d'arc ")).toBe("Anne-Marie D'Arc");
  });
  it('nom : tout en MAJUSCULES, accents conservés', () => {
    expect(casserNom('dupont-martin')).toBe('DUPONT-MARTIN');
    expect(casserNom('lefèvre')).toBe('LEFÈVRE');
    expect(casserNom(' de  la fontaine ')).toBe('DE LA FONTAINE');
  });
  it('la fiche syndic passe par l\'API Adresse avec la BAN locale en repli, et ne réécrit aucun contact à la lecture', () => {
    const client = readFileSync(join(__dirname, '../../(admin)/admin/(protected)/gestion/adressesSyndic.ts'), 'utf8');
    // 🔴 (lot 7a) la source UNIQUE (`sourceBan`), la BAN locale en repli
    expect(client).toContain('sourceBan({ limite: 7, repli: banLocale');
    expect(client).toContain('/api/admin/gestion/syndics/adresses?q=');
    expect(readFileSync(join(__dirname, 'syndics.ts'), 'utf8')).toContain("export const URL_API_ADRESSE = 'https://api-adresse.data.gouv.fr/search/';");
    expect(readFileSync(join(__dirname, '../../components/adresse/adresseOfficielle.ts'), 'utf8')).toContain('https://api-adresse.data.gouv.fr/search/');
  });
});

describe('LOT FICHE-SYNDIC-LIBELLES-ET-ALIGNEMENTS — les libellés selon le type', () => {
  it('e-mail : Email direct / Email service ; téléphone : Ligne directe / Portable / Standard', () => {
    expect(libellesDe('email')).toEqual(['Email direct', 'Email service']);
    expect(libellesDe('telephone')).toEqual(['Ligne directe', 'Portable', 'Standard']);
  });
  it('un e-mail à l\'ancien libellé « Ligne directe » s\'ouvre en « Personnalisé » + son texte ; la saisie le rend tel quel', () => {
    const f = versFormulaire({
      id: 1, nom: 'X', adresse: null, codePostal: null, ville: null, telephone: null, telephone2: null, email: null, note: null,
      creeLe: '', creeParLibelle: '', majLe: null, majParLibelle: null, historique: [], coproprietes: [],
      contacts: [{ id: 2, titre: null, prenom: 'A', nom: 'B', tousImmeubles: true, immeubles: [], coordonnees: [
        { id: 3, sorte: 'email', libelle: 'Ligne directe', valeur: 'a@b.fr' },
        { id: 4, sorte: 'telephone', libelle: 'Ligne directe', valeur: '0100000000' },
        { id: 5, sorte: 'email', libelle: 'Email direct', valeur: 'c@d.fr' },
      ] }],
    });
    expect(f.contacts[0].coordonnees.map((k) => [k.choix, k.libre])).toEqual([
      [PERSONNALISE, 'Ligne directe'], ['Ligne directe', ''], ['Email direct', ''],
    ]);
    expect(versSaisie(f).contacts[0].coordonnees.map((k) => k.libelle)).toEqual(['Ligne directe', 'Ligne directe', 'Email direct']);
  });
});

describe('LOT SYNDIC-CONTACTS-PAR-COPROPRIETE — qui suit quel immeuble', () => {
  const copros = [im('12 rue X'), im('3 av Y')];
  // LOT SYNDIC-FIN-TOUS-LES-IMMEUBLES — CE QU'IL DISAIT AVANT : sans bien (ou immeuble hors fiche), « Tous les immeubles ».
  it('contact créé depuis un BIEN : cet immeuble seul ; sans bien (ou immeuble hors fiche) : AUCUNE copropriété', () => {
    expect(suiviParDefaut(cleImmeuble('12 rue X'), copros)).toEqual({ tousImmeubles: false, immeubles: ['12 rue x'] });
    expect(suiviParDefaut(null, copros)).toEqual({ tousImmeubles: false, immeubles: [] });
    expect(suiviParDefaut(cleImmeuble('99 rue Z'), copros)).toEqual({ tousImmeubles: false, immeubles: [] });
    expect(contactVide()).toMatchObject({ tousImmeubles: false, immeubles: [] });
  });
  // LOT SYNDIC-FIN-TOUS-LES-IMMEUBLES — CE QU'IL DISAIT AVANT : « tous » ⇒ aucune liste (suivi implicite) ; absent ⇒ tous.
  // Désormais « tous » = un RACCOURCI : les copropriétés ACTUELLES, explicitement ; absent ⇒ AUCUNE ; le marqueur sort faux.
  it('la saisie : un contact ne suit que des copropriétés DE CE SYNDIC ; « tous » ⇒ les copropriétés ACTUELLES ; absent ⇒ aucune', () => {
    const v = validerSyndic({ ...ADR, nom: 'Cab', immeubles: copros, contacts: [
      { nom: 'A', tousImmeubles: false, immeubles: ['12 RUE X', '99 rue Z'] },
      { nom: 'B', tousImmeubles: true, immeubles: ['3 av Y'] },
      { nom: 'C' },
    ] });
    expect(v.ok && v.syndic.contacts.map((c) => [c.tousImmeubles, c.immeubles])).toEqual([
      [false, ['12 rue x']], [false, ['12 rue x', '3 av y']], [false, []],
    ]);
  });
  // LOT SYNDIC-FIN-TOUS-LES-IMMEUBLES — CE QU'IL DISAIT AVANT : un contact « commun » (tous) suivait N'IMPORTE QUEL
  // immeuble et n'était jamais touché par affecter. Plus de contact commun : même un ancien marqueur ne suit rien d'implicite.
  it('affecter / retirer une affectation ; un ancien marqueur « tous » ne suit RIEN d\'implicite ; « suit » cet immeuble ?', () => {
    const c = { ...contactVide({ tousImmeubles: false, immeubles: ['12 rue x'] }), nom: 'A' };
    expect(affecter(c, '3 av y', true).immeubles).toEqual(['12 rue x', '3 av y']);
    expect(affecter(c, '12 rue x', false).immeubles).toEqual([]);
    const ancien = { ...contactVide(), tousImmeubles: true };
    expect(suitImmeuble(ancien, 'nimporte')).toBe(false);
    expect(affecter(ancien, '3 av y', true).immeubles).toEqual(['3 av y']);
    expect(suitImmeuble(c, '3 av y')).toBe(false);
    expect(contactModifie(c, affecter(c, '3 av y', true))).toBe(true);
  });
  it('LOT SYNDIC-FIN-TOUS-LES-IMMEUBLES — « tous » couvre les copropriétés ACTUELLES, jamais une copropriété ajoutée APRÈS', () => {
    const v1 = validerSyndic({ ...ADR, nom: 'Cab', immeubles: copros, contacts: [{ id: 3, nom: 'A', tousImmeubles: true }] });
    if (!v1.ok) throw new Error(v1.motif);
    const enregistre = v1.syndic.contacts[0];
    expect(enregistre).toMatchObject({ tousImmeubles: false, immeubles: ['12 rue x', '3 av y'] });
    // Plus tard, « 7 bd Z » rejoint le syndic : le contact, tel qu'enregistré, ne la suit PAS.
    const v2 = validerSyndic({ ...ADR, nom: 'Cab', immeubles: [...copros, im('7 bd Z')], contacts: [{ ...enregistre }] });
    if (!v2.ok) throw new Error(v2.motif);
    expect(v2.syndic.contacts[0].immeubles).toEqual(['12 rue x', '3 av y']);
    expect(suitImmeuble({ ...contactVide(), ...v2.syndic.contacts[0], nom: 'A' } as never, '7 bd z')).toBe(false);
  });
  it('« 2 contacts · 1 bien en gestion »', () => {
    expect([motContacts(0), motContacts(1), motContacts(2)]).toEqual(['aucun contact', '1 contact', '2 contacts']);
    expect([motBiens(0), motBiens(1), motBiens(3)]).toEqual(['aucun bien en gestion', '1 bien en gestion', '3 biens en gestion']);
  });
});

describe('LOT SYNDIC-CATALOGUE-DANS-NOUVEAU-CONTACT — tri et filtre du catalogue', () => {
  const c = (prenom: string, nom: string, titre = '', tel = '', email = '') => ({
    ...contactVide(), prenom, nom, titreChoix: titre,
    coordonnees: [
      ...(tel ? [{ cle: 't', id: null, sorte: 'telephone' as const, choix: '', libre: '', valeur: tel }] : []),
      ...(email ? [{ cle: 'e', id: null, sorte: 'email' as const, choix: '', libre: '', valeur: email }] : []),
    ],
  });
  const liste = [c('Yves', 'Trois'), c('Élodie', 'Été', 'Service comptabilité', '06 11 22 33 44', 'elodie@x.fr'), c('', '', 'Responsable de copropriété')];
  it('trié par NOM (accents ignorés) ; un contact sans nom se range à son titre', () => {
    expect(trierParNom(liste).map((x) => x.nom || x.titreChoix)).toEqual(['Été', 'Responsable de copropriété', 'Trois']);
  });
  it('filtre : prénom, nom, titre, téléphone (chiffres ou paires), e-mail ; sans accents ni casse ; vide ⇒ tout', () => {
    expect(filtrerCatalogue(liste, '').length).toBe(3);
    expect(filtrerCatalogue(liste, 'ELODIE').map((x) => x.nom)).toEqual(['Été']);
    // « ete » trouve « Été » ET « copropriété » : la preuve que les accents ne comptent pas.
    expect(filtrerCatalogue(liste, 'ete').map((x) => x.nom || x.titreChoix)).toEqual(['Été', 'Responsable de copropriété']);
    expect(filtrerCatalogue(liste, 'elodie ete').map((x) => x.nom)).toEqual(['Été']);
    expect(filtrerCatalogue(liste, 'compta').map((x) => x.nom)).toEqual(['Été']);
    expect(filtrerCatalogue(liste, '0611').map((x) => x.nom)).toEqual(['Été']);
    expect(filtrerCatalogue(liste, '06 11 22').map((x) => x.nom)).toEqual(['Été']);
    expect(filtrerCatalogue(liste, 'x.fr').map((x) => x.nom)).toEqual(['Été']);
    expect(filtrerCatalogue(liste, 'responsable').map((x) => x.titreChoix)).toEqual(['Responsable de copropriété']);
    expect(filtrerCatalogue(liste, 'zzz')).toEqual([]);
  });
});

describe('LOT SYNDIC-NOM-VILLE-ET-NOTE-VIDE — « NOM / Ville »', () => {
  it('le nom du cabinet + « / » + la ville, telle qu\'enregistrée', () => {
    expect(nomAvecVille('TEST ARNAUD', 'Asnieres Sur Seine')).toBe('TEST ARNAUD / Asnieres Sur Seine');
    expect(nomAvecVille('FONCIA', 'Courbevoie')).toBe('FONCIA / Courbevoie');
  });
  it('sans ville : le nom seul, sans « / »', () => {
    expect(nomAvecVille('FONCIA', null)).toBe('FONCIA');
    expect(nomAvecVille('FONCIA', '  ')).toBe('FONCIA');
  });
  it('le nom finit déjà par la ville : pas de doublon (accents, casse, ponctuation ignorés)', () => {
    expect(nomAvecVille('Foncia Courbevoie', 'COURBEVOIE')).toBe('Foncia Courbevoie');
    expect(nomAvecVille('Citya Asnières-sur-Seine', 'Asnieres Sur Seine')).toBe('Citya Asnières-sur-Seine');
    expect(nomAvecVille('Lyonnaise de gestion', 'Lyon')).toBe('Lyonnaise de gestion / Lyon');
  });
  it('la mention de propagation avant enregistrement nomme l\'ancien syndic « NOM / Ville »', () => {
    const connus: ImmeubleConnu[] = [{ cle: '3 av y', libelle: '3 av Y', codePostal: null, commune: null, lots: [],
      syndic: { id: 9, nom: 'FONCIA', ville: 'Lyon' } }];
    expect(apercuPropagation([im('3 av Y')], connus, 5).changements).toEqual([{ immeuble: '3 av Y', ancien: 'FONCIA / Lyon' }]);
  });
  it('le champ « Nom du cabinet » n\'est jamais réécrit : la saisie garde le nom seul', () => {
    const v = validerSyndic({ ...ADR, nom: 'FONCIA' });
    expect(v.ok && v.syndic.nom).toBe('FONCIA');
    // LOT SYNDIC-CONTACTS-ANTI-DOUBLON — CE QU'IL DISAIT AVANT : `nomAvecVille` absent du dépôt. Il y sert désormais au
    // MESSAGE de refus d'un e-mail déjà pris ; la garde porte donc sur ce qui s'écrit : le nom saisi, seul.
    const repo = readFileSync(join(__dirname, 'syndicRepo.ts'), 'utf8');
    expect(repo).toContain('const champs = [saisie.nom,');
    expect(repo).not.toMatch(/champs = \[nomAvecVille/);
  });
});

describe('LOT SYNDIC-DETACHER-DE-LA-COPROPRIETE — detacher (pur)', () => {
  // LOT SYNDIC-FIN-TOUS-LES-IMMEUBLES — CE QU'IL DISAIT AVANT : un contact « Tous les immeubles » détaché recevait toutes
  // les AUTRES copropriétés. Il n'y a plus de « tous » : détacher retire cette affectation, et rien d'autre.
  it('retire SEULEMENT cet immeuble', () => {
    const c = { ...contactVide({ tousImmeubles: false, immeubles: ['a', 'b'] }), nom: 'X' };
    expect(detacher(c, 'a', ['a', 'b', 'c'])).toMatchObject({ tousImmeubles: false, immeubles: ['b'] });
    expect(detacher(c, 'z', ['a', 'b', 'c'])).toMatchObject({ immeubles: ['a', 'b'] });
  });
});

describe('LOT SYNDIC-CONTACT-CIVILITE — la civilité (pur)', () => {
  it('formule d’appel : M. ⇒ « Monsieur NOM », Mme ⇒ « Madame NOM », vide ⇒ « Madame, Monsieur »', () => {
    expect(formuleAppel('M.', 'Bercier')).toBe('Monsieur BERCIER');
    expect(formuleAppel('Mme', ' Durand ')).toBe('Madame DURAND');
    expect(formuleAppel(null, 'Bercier')).toBe('Madame, Monsieur');
    expect(formuleAppel(undefined, null)).toBe('Madame, Monsieur');
    expect(formuleAppel('M.', '')).toBe('Monsieur');
    expect(formuleAppel('Mme', null)).toBe('Madame');
  });
  /* LOT MAIL-SYNDIC-PREREMPLI — CE QU'IL DISAIT AVANT : « formule d'appel : branchée NULLE PART pour l'instant (aucun
     envoi) ». Elle est désormais branchée — par le seul module du mail pré-rempli (`mailSyndic.ts`), qui n'envoie
     rien : la fiche et le dépôt des syndics ne la connaissent toujours pas, et aucun chemin d'envoi ne l'importe. */
  it('formule d’appel : branchée UNIQUEMENT dans le mail pré-rempli, qui n’envoie rien', () => {
    const src = readFileSync(join(__dirname, '../../(admin)/admin/(protected)/gestion/FicheSyndic.tsx'), 'utf8');
    expect(src).not.toContain('formuleAppel');
    expect(readFileSync(join(__dirname, 'syndicRepo.ts'), 'utf8')).not.toContain('formuleAppel');
    const mail = readFileSync(join(__dirname, 'mailSyndic.ts'), 'utf8');
    expect(mail).toContain('formuleAppel(');
    for (const f of ['mailSyndic.ts', 'mailSyndicRepo.ts']) {
      expect(readFileSync(join(__dirname, f), 'utf8')).not.toMatch(/envoyer|envoiGmail|envoiReel|fileEnvoi|INSERT|UPDATE|DELETE/);
    }
  });
  it('affichage : « M. Mathis BERCIER », « Mme Léa DURAND » ; sans civilité comme avant ; sans nom, rien à préfixer', () => {
    expect(prenomNomCivil('M.', 'Mathis', 'Bercier')).toBe('M. Mathis BERCIER');
    expect(prenomNomCivil('Mme', 'Léa', 'Durand')).toBe('Mme Léa DURAND');
    expect(prenomNomCivil(null, 'Mathis', 'Bercier')).toBe('Mathis BERCIER');
    expect(prenomNomCivil('M.', '', '')).toBe('');
  });
  it('lecture : « M. », « Mme », vide ⇒ null ; toute autre valeur ⇒ refusée', () => {
    expect([civiliteLue('M.'), civiliteLue(' Mme '), civiliteLue(''), civiliteLue(null), civiliteLue(undefined)]).toEqual(['M.', 'Mme', null, null, null]);
    expect(civiliteLue('Mlle')).toBeUndefined();
    expect(civiliteLue('Monsieur')).toBeUndefined();
  });
  it('validation : M., Mme et sans civilité acceptés ; une autre valeur refusée avec un motif', () => {
    const v = validerSyndic({ ...ADR, nom: 'Cab', contacts: [{ nom: 'A', civilite: 'M.' }, { nom: 'B', civilite: 'Mme' }, { nom: 'C' }, { nom: 'D', civilite: '' }] });
    expect(v.ok && v.syndic.contacts.map((c) => c.civilite)).toEqual(['M.', 'Mme', null, null]);
    expect(validerSyndic({ ...ADR, nom: 'Cab', contacts: [{ nom: 'A', civilite: 'Mlle' }] }))
      .toEqual({ ok: false, motif: 'Civilité inconnue : « Mlle » (M. ou Mme).' });
  });
  it('formulaire : contact vide sans civilité ; aller-retour fiche ⇄ formulaire ⇄ saisie ; changer la civilité = modifié', () => {
    expect(contactVide().civilite).toBeNull();
    const fiche = { id: 1, nom: 'S', adresse: null, codePostal: null, ville: null, telephone: null, telephone2: null, email: null, note: null,
      creeLe: '', creeParLibelle: '', majLe: null, majParLibelle: null, noteBien: null, coproprietes: [], historique: [],
      contacts: [{ id: 3, titre: null, prenom: 'Mathis', nom: 'BERCIER', civilite: 'M.' as const, tousImmeubles: false, immeubles: [], coordonnees: [] }] } as unknown as FicheSyndic;
    const f = versFormulaire(fiche);
    expect(f.contacts[0].civilite).toBe('M.');
    expect(versSaisie(f).contacts[0].civilite).toBe('M.');
    const c = f.contacts[0];
    expect(contactModifie(c, { ...c, civilite: 'Mme' })).toBe(true);
    expect(contactModifie(c, { ...c, civilite: null })).toBe(true);
    expect(contactModifie(c, { ...c })).toBe(false);
    expect(versSaisie({ ...f, contacts: [{ ...c, civilite: null }] }).contacts[0].civilite).toBeNull();
  });
  it('l’anti-doublon IGNORE la civilité : « M. Mathis BERCIER » = « Mathis BERCIER »', () => {
    const a = { ...contactVide(), civilite: 'M.' as const, prenom: 'Mathis', nom: 'BERCIER' };
    const b = { ...contactVide(), civilite: null, prenom: 'mathis', nom: 'bercier' };
    const c = { ...contactVide(), civilite: 'Mme' as const, prenom: 'Mathis', nom: 'Bercier' };
    expect(doublonsLocaux(b, [a]).nom).toBe(a);
    expect(doublonsLocaux(c, [a]).nom).toBe(a);
    expect(validerSyndic({ ...ADR, nom: 'Cab', contacts: [{ prenom: 'Mathis', nom: 'BERCIER', civilite: 'M.' }, { prenom: 'Mathis', nom: 'Bercier' }] }))
      .toEqual({ ok: false, motif: 'Deux contacts de ce syndic portent le même nom : Mathis BERCIER.' });
  });
});

describe('LOT SYNDIC-CONTACT-PARTI — « ne travaille plus ici » (pur)', () => {
  const ADRS = [
    { cle: '25 rue edith cavell', adresse: '25 rue Edith Cavell, 92400 Courbevoie' },
    { cle: '12 rue des pavillons', adresse: '12 rue des Pavillons, 92800 Puteaux' },
    { cle: '15 rue carle hebert', adresse: '15 rue Carle Hebert, 92400 Courbevoie' },
  ];
  const mathis = { ...contactVide(), id: 21, prenom: 'Mathis', nom: 'Bercier', civilite: 'M.' as const, immeubles: ADRS.map((a) => a.cle) };
  it('la question : nom avec civilité, syndic « NOM / Ville », copropriétés par voie ; le pronom suit la civilité, sinon « Ce contact »', () => {
    expect(phraseDepart(mathis, 'TEST ARNAUD / Asnieres Sur Seine', ADRS)).toBe('M. Mathis BERCIER ne travaille plus chez TEST ARNAUD / Asnieres Sur Seine ? '
      + 'Il sera retiré du catalogue des contacts du syndic et de ses 3 copropriétés : 15 rue Carle Hebert, 92400 Courbevoie · 12 rue des Pavillons, 92800 Puteaux · 25 rue Edith Cavell, 92400 Courbevoie.');
    expect(phraseDepart({ ...mathis, civilite: 'Mme', prenom: 'Léa', immeubles: ['12 rue des pavillons'] }, 'S', ADRS))
      .toBe('Mme Léa BERCIER ne travaille plus chez S ? Elle sera retirée du catalogue des contacts du syndic et de sa copropriété : 12 rue des Pavillons, 92800 Puteaux.');
    expect(phraseDepart({ ...mathis, civilite: null, immeubles: [] }, 'S', ADRS)).toBe('Mathis BERCIER ne travaille plus chez S ? Ce contact sera retiré du catalogue des contacts du syndic.');
    // LOT SYNDIC-DEPART-LIBELLE-CATALOGUE — CE QU'IL DISAIT AVANT : « … retiré du catalogue … ». Les variantes manquantes :
    expect(phraseDepart({ ...mathis, immeubles: [] }, 'S', ADRS)).toBe('M. Mathis BERCIER ne travaille plus chez S ? Il sera retiré du catalogue des contacts du syndic.');
    expect(phraseDepart({ ...mathis, civilite: 'Mme', prenom: 'Léa', immeubles: [] }, 'S', ADRS)).toBe('Mme Léa BERCIER ne travaille plus chez S ? Elle sera retirée du catalogue des contacts du syndic.');
    expect([boutonDepart(mathis), boutonDepart({ ...mathis, civilite: 'Mme' }), boutonDepart({ ...mathis, civilite: null })])
      .toEqual(['Oui, il ne travaille plus ici', 'Oui, elle ne travaille plus ici', 'Oui, ne travaille plus ici']);
  });
  it('marquerParti : le contact quitte la liste et part dans la saisie SANS coordonnées ni copropriétés ; un contact non enregistré : rien', () => {
    const f = { ...formulaireVide(), nom: 'S', contacts: [{ ...mathis, coordonnees: [{ cle: 'e', id: 5, sorte: 'email' as const, choix: '', libre: '', valeur: 'm@b.fr' }] }] };
    const g = marquerParti(f, f.contacts[0].cle);
    expect(g.contacts).toEqual([]);
    expect(versSaisie(g).contacts).toEqual([{ id: 21, titre: '', prenom: 'Mathis', nom: 'Bercier', civilite: 'M.', tousImmeubles: false, immeubles: [], coordonnees: [], parti: true }]);
    expect(formulaireModifie(f, g)).toBe(true);
    const neuf = { ...f, contacts: [{ ...contactVide(), nom: 'Neuf' }] };
    expect(marquerParti(neuf, neuf.contacts[0].cle)).toBe(neuf);
  });
  it('validation : un départ libère nom et e-mail (même personne recréée dans la même saisie) ; un départ sans identifiant n’en est pas un', () => {
    const v = validerSyndic({ ...ADR, nom: 'Cab', contacts: [
      { id: 21, prenom: 'Mathis', nom: 'Bercier', parti: true, coordonnees: [{ sorte: 'email', valeur: 'm@b.fr' }], immeubles: ['x'] },
      { prenom: 'Mathis', nom: 'BERCIER', coordonnees: [{ sorte: 'email', valeur: 'm@b.fr' }] },
    ] });
    expect(v.ok && v.syndic.contacts.map((c) => [c.id, c.parti ?? false, c.coordonnees.length, c.immeubles.length])).toEqual([[21, true, 0, 0], [null, false, 1, 0]]);
    const w = validerSyndic({ ...ADR, nom: 'Cab', contacts: [{ nom: 'X', parti: true }] });
    expect(w.ok && w.syndic.contacts[0].parti).toBeUndefined();
  });
  it('réintégrer : l’ancien revient au catalogue de la saisie, SANS copropriété, avec ses coordonnées recréées (sans identifiant)', () => {
    const f = { ...formulaireVide(), nom: 'S', anciens: [{ id: 99, titre: 'Service comptabilité', prenom: 'Jean', nom: 'Ancien', civilite: null,
      partiLe: '2026-10-10T08:00:00Z', coordonnees: [{ sorte: 'email' as const, libelle: null, valeur: 'jean@x.fr' }, { sorte: 'telephone' as const, libelle: 'Portable', valeur: '0611223344' }] }] };
    const g = reintegrer(f, 99);
    expect(g.anciens).toEqual([]);
    expect(versSaisie(g).contacts).toEqual([{ id: 99, titre: 'Service comptabilité', prenom: 'Jean', nom: 'Ancien', civilite: null, tousImmeubles: false, immeubles: [],
      coordonnees: [{ id: null, sorte: 'email', libelle: '', valeur: 'jean@x.fr' }, { id: null, sorte: 'telephone', libelle: 'Portable', valeur: '0611223344' }], reintegre: true }]);
    expect(reintegrer(f, 7)).toBe(f);
  });
});

describe('LOT COPRO-CONTACTS-IMMEUBLE — le carnet de l’immeuble (pur)', () => {
  const ci = (o: Record<string, unknown>) => ({ categorie: 'gardien', prenom: 'Paul', nom: 'Loge', ...o });
  it('validation : trois catégories ; « personnalise » exige un libellé ; une catégorie est obligatoire ; l’immeuble aussi', () => {
    const v = validerSyndic({ ...ADR, nom: 'Cab', contactsImmeuble: { immeuble: '12 rue X', contacts: [
      ci({ id: 5 }), ci({ categorie: 'conseil_syndical', prenom: 'A', nom: 'B', libelle: 'ignoré' }),
      ci({ categorie: 'personnalise', libelle: ' Habitant ', prenom: 'C', nom: 'D', civilite: 'Mme', note: 'n',
        coordonnees: [{ sorte: 'telephone', valeur: '06 11 22 33 44' }, { sorte: 'email', valeur: 'c@d.fr' }, { sorte: 'email', valeur: ' C@D.fr' }] }),
    ] } });
    expect(v.ok && v.syndic.contactsImmeuble).toEqual({ immeuble: '12 rue X', contacts: [
      { id: 5, categorie: 'gardien', libelle: '', civilite: null, prenom: 'Paul', nom: 'Loge', note: '', coordonnees: [] },
      { id: null, categorie: 'conseil_syndical', libelle: '', civilite: null, prenom: 'A', nom: 'B', note: '', coordonnees: [] },
      { id: null, categorie: 'personnalise', libelle: 'Habitant', civilite: 'Mme', prenom: 'C', nom: 'D', note: 'n',
        coordonnees: [{ id: null, sorte: 'telephone', libelle: '', valeur: '0611223344' }, { id: null, sorte: 'email', libelle: '', valeur: 'c@d.fr' }] },
    ] });
    const refus = (contacts: unknown[], immeuble = '12 rue X') => {
      const r = validerSyndic({ ...ADR, nom: 'Cab', contactsImmeuble: { immeuble, contacts } });
      return r.ok ? null : r.motif;
    };
    expect(refus([ci({ categorie: 'personnalise', libelle: ' ' })])).toBe('Contact de l’immeuble : précisez le libellé personnalisé (Habitant, Femme de ménage…).');
    expect(refus([ci({ categorie: '' })])).toBe('Contact de l’immeuble : choisissez une catégorie (Gardien, Conseil syndical ou Personnalisé).');
    expect(refus([], ' ')).toBe('Contact de l’immeuble : immeuble non désigné.'.replace('Contact de l’immeuble', 'Contacts de l’immeuble'));
    expect(validerSyndic({ ...ADR, nom: 'Cab' }).ok && 'contactsImmeuble' in (validerSyndic({ ...ADR, nom: 'Cab' }) as { syndic: object }).syndic).toBe(false);
  });
  it('anti-doublon DANS CET IMMEUBLE (nom ; l’e-mail n’est plus qu’un avertissement) ; un homonyme d’un contact du SYNDIC ne gêne pas', () => {
    const r = (contacts: unknown[]) => { const v = validerSyndic({ ...ADR, nom: 'Cab', contacts: [{ prenom: 'Paul', nom: 'Loge' }], contactsImmeuble: { immeuble: '12 rue X', contacts } }); return v.ok ? 'ok' : v.motif; };
    expect(r([ci({})])).toBe('ok');
    expect(r([ci({}), ci({ prenom: 'paul', nom: 'LOGE', categorie: 'conseil_syndical' })])).toBe('Deux contacts de cet immeuble portent le même nom : paul LOGE.');
    // LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — CE QU'IL DISAIT AVANT : le même e-mail dans l'immeuble était refusé ; désormais un avertissement.
    expect(r([ci({ coordonnees: [{ sorte: 'email', valeur: 'x@y.fr' }] }), ci({ prenom: 'Z', coordonnees: [{ sorte: 'email', valeur: 'X@Y.FR' }] })])).toBe('ok');
  });
  it('formulaire ⇄ saisie : catégorie dans titreChoix, libellé libre, note ; la saisie ne part que si le carnet a été lu', () => {
    const lus = [{ id: 9, categorie: 'personnalise' as const, libelle: 'Femme de ménage', civilite: 'Mme' as const, prenom: 'Eve', nom: 'Net', note: 'mardi',
      coordonnees: [{ id: 3, sorte: 'telephone' as const, libelle: null, valeur: '0611223344' }] }];
    const contacts = versFormulaireImmeuble(lus);
    expect(contacts[0]).toMatchObject({ id: 9, titreChoix: PERSONNALISE, titreLibre: 'Femme de ménage', civilite: 'Mme', note: 'mardi' });
    const f = { ...formulaireVide(), nom: 'S', immeubleContacts: { libelle: '12 rue X', contacts } };
    expect(versSaisie(f).contactsImmeuble).toEqual({ immeuble: '12 rue X', contacts: [{ id: 9, categorie: 'personnalise', libelle: 'Femme de ménage',
      civilite: 'Mme', prenom: 'Eve', nom: 'Net', note: 'mardi', coordonnees: [{ id: 3, sorte: 'telephone', libelle: '', valeur: '0611223344' }] }] });
    expect('contactsImmeuble' in versSaisie({ ...f, immeubleContacts: null })).toBe(false);
    expect([categorieDe('Gardien'), categorieDe('Conseil syndical'), categorieDe(PERSONNALISE), categorieDe('')]).toEqual(['gardien', 'conseil_syndical', 'personnalise', '']);
    expect(refusContactImmeuble({ ...contacts[0], titreLibre: ' ' })).toBe('Précisez le libellé personnalisé (Habitant, Femme de ménage…).');
    expect(refusContactImmeuble({ ...contacts[0], titreChoix: '' })).toBe('Choisissez une catégorie : Gardien, Conseil syndical ou Personnalisé.');
    expect(refusContactImmeuble(contacts[0])).toBeNull();
    // Un brouillon de l'immeuble va dans le carnet, jamais dans les contacts du syndic.
    const g = appliquerBrouillon(f, { cle: 'k', brouillon: { ...contactVide(), cle: 'k', nom: 'Neuf', titreChoix: 'Gardien' }, nouveau: true, immeuble: true });
    expect(g.contacts).toEqual([]);
    expect(g.immeubleContacts?.contacts.map((c) => c.nom)).toEqual(['Net', 'Neuf']);
    expect(contactModifie(contacts[0], { ...contacts[0], note: 'jeudi' })).toBe(true);
  });
});

describe('LOT SYNDIC-CONTACTS-ANTI-DOUBLON — les règles', () => {
  it('nom : sans accents, sans casse, espaces et tirets ignorés', () => {
    expect(cleNom('Mathis', 'BERCIER')).toBe(cleNom('mathis', 'Bercier'));
    expect(cleNom('Jean-Pierre', 'Dupont')).toBe(cleNom('jean pierre', 'DUPONT'));
    expect(cleNom('Élodie', 'ÉTÉ')).toBe(cleNom('elodie', 'ete'));
    expect(cleNom('', '')).toBe('');
  });
  it('e-mail : en minuscules, sans espaces', () => {
    expect(cleEmail(' Mathis.Bercier@Test.FR ')).toBe('mathis.bercier@test.fr');
  });
  it('doublons dans le syndic (le formulaire fait foi) : par e-mail, par nom', () => {
    const a = { ...contactVide(), prenom: 'Mathis', nom: 'BERCIER', coordonnees: [{ cle: 'e', id: null, sorte: 'email' as const, choix: '', libre: '', valeur: 'm@b.fr' }] };
    const b = { ...contactVide(), prenom: 'mathis', nom: 'bercier' };
    const c = { ...contactVide(), prenom: 'X', nom: 'Y', coordonnees: [{ cle: 'f', id: null, sorte: 'email' as const, choix: '', libre: '', valeur: ' M@B.FR' }] };
    expect(doublonsLocaux(b, [a]).nom).toBe(a);
    expect(doublonsLocaux(c, [a]).email).toBe(a);
    expect(doublonsLocaux(c, [b])).toEqual({ email: null, nom: null });
  });
  // LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — CE QU'IL DISAIT AVANT : « refuse le même Prénom + NOM ET le même e-mail dans UN syndic ». Le même
  // e-mail n'est plus refusé par la validation : c'est un avertissement, contrôlé à l'enregistrement.
  it('le serveur refuse le même Prénom + NOM dans UN syndic (le même e-mail passe la validation) ; dédoublonne un e-mail répété sur un contact', () => {
    expect(validerSyndic({ ...ADR, nom: 'S', contacts: [{ prenom: 'Mathis', nom: 'BERCIER' }, { prenom: 'mathis', nom: 'Bercier' }] }))
      .toEqual({ ok: false, motif: 'Deux contacts de ce syndic portent le même nom : mathis BERCIER.' });
    const v = validerSyndic({ ...ADR, nom: 'S', contacts: [
      { nom: 'A', coordonnees: [{ sorte: 'email', valeur: 'x@y.fr' }] }, { nom: 'B', coordonnees: [{ sorte: 'email', valeur: 'X@Y.FR' }] }] });
    expect(v.ok).toBe(true);
    const w = validerSyndic({ ...ADR, nom: 'S', contacts: [{ nom: 'A', coordonnees: [{ sorte: 'email', valeur: 'x@y.fr' }, { sorte: 'email', valeur: 'X@y.fr' }] }] });
    expect(w.ok && w.syndic.contacts[0].coordonnees).toHaveLength(1);
    // un contact sans nom (titre seul) n'est pas comparé par nom
    expect(validerSyndic({ ...ADR, nom: 'S', contacts: [{ titre: 'Service comptabilité' }, { titre: 'Service comptabilité' }] }).ok).toBe(true);
  });
  it('« Ce contact existe déjà : Prénom NOM · titre · NOM / Ville »', () => {
    expect(motDoublon({ prenom: 'Mathis', nom: 'Bercier', titre: 'Service comptabilité' }, 'TEST ARNAUD / Asnieres Sur Seine'))
      .toBe('Ce contact existe déjà : Mathis BERCIER · Service comptabilité · TEST ARNAUD / Asnieres Sur Seine');
    expect(motDoublon({ prenom: 'Mathis', nom: 'Bercier', titre: null }, 'S')).toBe('Ce contact existe déjà : Mathis BERCIER · S');
  });
});

describe('LOT SYNDIC-BLOC-PORTEFEUILLE — lotsDuPortefeuille (pur)', () => {
  const l = (id: number, numero: string, tri?: string) => ({ id, numero, adresse: null, commune: null, proprietaires: tri ? [tri.toUpperCase()] : [], triProprietaire: tri });
  const connus: ImmeubleConnu[] = [
    { cle: '12 rue x', libelle: '12 rue X', codePostal: '92400', commune: 'Courbevoie', syndic: null, lots: [l(1, '101', 'zola'), l(2, '9', 'abel'), l(3, '100')] },
    { cle: '3 av y', libelle: '3 av Y', codePostal: null, commune: null, syndic: null, lots: [l(4, '201', 'dupont')] },
    { cle: '10 av y', libelle: '10 av Y', codePostal: null, commune: null, syndic: null, lots: [l(5, '7', 'dupont')] },
    { cle: '8 rue elan', libelle: '8 rue Élan', codePostal: null, commune: null, syndic: null, lots: [l(6, '1')] },
    { cle: '5 rue vide', libelle: '5 rue Vide', codePostal: null, commune: null, syndic: null, lots: [] },
  ];
  const tous = [im('12 rue X'), im('3 av Y'), im('10 av Y'), im('8 rue Élan'), im('5 rue Vide')];
  it('copropriété du bien d’abord, puis par voie sans numéro (accents ignorés), puis par numéro ; une copropriété sans lot ne fait pas de groupe', () => {
    expect(lotsDuPortefeuille(tous, connus, '12 rue x', new Set()).map((g) => g.cle)).toEqual(['12 rue x', '3 av y', '10 av y', '8 rue elan']);
    expect(lotsDuPortefeuille(tous, connus, null, new Set()).map((g) => g.cle)).toEqual(['3 av y', '10 av y', '8 rue elan', '12 rue x']);
  });
  it('dans un groupe : par premier propriétaire, puis numéro (numérique) ; sans propriétaire à la fin', () => {
    expect(lotsDuPortefeuille([im('12 rue X')], connus, null, new Set())[0].lots.map((x) => x.numero)).toEqual(['9', '101', '100']);
  });
  it('« au Valider » seulement pour une copropriété pas encore enregistrée chez ce syndic', () => {
    const g = lotsDuPortefeuille([im('12 rue X'), im('3 av Y')], connus, null, new Set(['12 rue x']));
    expect(g.map((x) => [x.cle, x.lots.every((y) => y.aValider)])).toEqual([['3 av y', true], ['12 rue x', false]]);
  });
});

describe('LOT SYNDIC-NOTE-PAR-BIEN — la note de CE bien dans la saisie', () => {
  it('la saisie porte { lotId, texte } ; un lot non désigné est refusé ; sans note de bien, rien', () => {
    const v = validerSyndic({ ...ADR, nom: 'S', noteBien: { lotId: 101, texte: '  Clé chez la gardienne ' } });
    expect(v.ok && v.syndic.noteBien).toEqual({ lotId: 101, texte: 'Clé chez la gardienne' });
    expect(validerSyndic({ ...ADR, nom: 'S', noteBien: { lotId: 'x', texte: 'a' } }).ok).toBe(false);
    const w = validerSyndic({ ...ADR, nom: 'S' });
    expect(w.ok && w.syndic.noteBien).toBeNull();
  });
  it('le formulaire : depuis un bien, la note du bien voyage avec son lot ; sans bien, aucune', () => {
    const f = { ...formulaireVide(null, 101), noteBien: 'A' };
    expect(versSaisie(f).noteBien).toEqual({ lotId: 101, texte: 'A' });
    expect(versSaisie(formulaireVide(null)).noteBien).toBeNull();
    expect(formulaireModifie(formulaireVide(null, 101), f)).toBe(true);
  });
});

describe('les téléphones — par paires, à l\'affichage ET à la saisie', () => {
  it('« 06 13 86 18 77 », « +33 6 13 86 18 77 », et pendant la frappe', () => {
    expect(formaterTelephone('0613861877')).toBe('06 13 86 18 77');
    expect(formaterTelephone('06.13.86.18.77')).toBe('06 13 86 18 77');
    expect(formaterTelephone('+33613861877')).toBe('+33 6 13 86 18 77');
    expect(formaterTelephone('0033613861877')).toBe('+33 6 13 86 18 77');
    expect(formaterTelephone('061')).toBe('06 1');
    expect(formaterTelephone('+336')).toBe('+33 6');
    expect(formaterTelephone('+3361')).toBe('+33 6 1');
    expect(chiffresTelephone('+33 6 13 86 18 77')).toBe('+33613861877');
  });
  it('effacer un espace efface le chiffre d\'avant (sinon la touche semblerait bloquée)', () => {
    expect(saisieTelephone('06 13', '06 1')).toBe('06 1');
    expect(saisieTelephone('06 13 ', '06 13')).toBe('06 1');
    expect(saisieTelephone('06 1', '06 13')).toBe('06 13');
  });
  it('la ligne d\'un contact replié : titre · prénom nom · e-mails · téléphones, sans « · · »', () => {
    expect(ligneContact({ titre: 'Responsable de copropriété', prenom: 'Léa', nom: 'Durand', emails: ['l@d.fr'], telephones: ['0613861877'] }))
      .toBe('Responsable de copropriété · Léa Durand · l@d.fr · 06 13 86 18 77');
    expect(ligneContact({ titre: '', prenom: '', nom: 'Durand', emails: [], telephones: [] })).toBe('Durand');
  });
});

describe('les adresses — « 25 rue Edith Cavell, 92400 Courbevoie »', () => {
  it('rue, code postal, commune ; jamais un code postal ou une commune répétés', () => {
    expect(adresseImmeuble('25 rue Edith Cavell', '92400', 'Courbevoie')).toBe('25 rue Edith Cavell, 92400 Courbevoie');
    expect(adresseImmeuble('25 rue Edith Cavell 92400 Courbevoie', '92400', 'Courbevoie')).toBe('25 rue Edith Cavell 92400 Courbevoie');
    expect(adresseImmeuble('25 rue Edith Cavell', null, null)).toBe('25 rue Edith Cavell');
    expect(communeLisible('COURBEVOIE')).toBe('Courbevoie');
    expect(communeLisible('LEVALLOIS-PERRET')).toBe('Levallois-Perret');
    expect(communeLisible('Courbevoie')).toBe('Courbevoie');
  });
});

describe('le dépôt — deux portes d\'écriture, rien n\'est effacé', () => {
  beforeEach(() => { appels.length = 0; reponses = []; });

  it('création : syndic (adresse, CP, ville, deux standards), contact, coordonnée, copropriété et lien, auteur de la session', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [(sql) => (sql.includes('INSERT INTO gestion_syndic ') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('INSERT INTO gestion_syndic_contact') ? { rows: [{ id: '21' }] } : undefined)];
    const v = validerSyndic({ nom: 'Cabinet TEST', adresse: '1 rue A', codePostal: '75001', ville: 'Paris',
      telephone: '01 00 00 00 00', telephone2: '02 00 00 00 00', email: 'x@test.fr',
      contacts: [{ titre: 'Responsable de copropriété', nom: 'Durand', coordonnees: [{ sorte: 'email', libelle: 'Ligne directe', valeur: 'd@test.fr' }] }],
      immeubles: [im('12 rue X', '92400', 'Courbevoie')] });
    if (!v.ok) throw new Error(v.motif);
    expect(await enregistrerSyndic(null, v.syndic, auteur)).toEqual({ ok: true, id: 11 });
    const sqls = appels.map((a) => norm(a.sql));
    expect(appels.find((a) => a.sql.includes('INSERT INTO gestion_syndic '))?.params)
      .toEqual(['Cabinet TEST', '1 rue A', '75001', 'Paris', '0100000000', '0200000000', 'x@test.fr', null, 7, 'arno']);
    expect(sqls.some((s) => s.includes('INSERT INTO gestion_syndic_coordonnee'))).toBe(true);
    expect(appels.find((a) => a.sql.includes('INSERT INTO gestion_copropriete '))?.params)
      .toEqual([cleImmeuble('12 rue X'), '12 rue X', '92400', 'Courbevoie', 7, 'arno']);
    expect(sqls.some((s) => s.includes('ON CONFLICT (cle_immeuble) DO UPDATE SET code_postal = coalesce(gestion_copropriete.code_postal'))).toBe(true);
    expect(appels.find((a) => a.sql.includes('INSERT INTO gestion_copropriete_syndic'))?.params).toEqual([cleImmeuble('12 rue X'), 11, 7, 'arno']);
  });

  it('un immeuble repris d\'un AUTRE syndic : son lien est FERMÉ (« changement de syndic »), jamais effacé', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('FOR UPDATE OF cs') ? { rows: [
        { lien_id: '31', copro_id: '41', cle: cleImmeuble('3 av Y'), syndic_id: '99' },
        { lien_id: '32', copro_id: '42', cle: cleImmeuble('ancien immeuble'), syndic_id: '11' },
      ] } : undefined),
    ];
    const v = validerSyndic({ ...ADR, nom: 'Cabinet TEST', immeubles: [im('3 av Y')] });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(11, v.syndic, auteur);
    const fermetures = appels.filter((a) => a.sql.includes('UPDATE gestion_copropriete_syndic SET fin = now()'));
    expect(fermetures.map((f) => [f.params[0], f.params[3]])).toEqual([['31', 'changement de syndic'], ['32', 'retrait']]);
    expect(appels.some((a) => /\bDELETE\b/i.test(a.sql))).toBe(false);
  });

  it('un syndic inexistant OU SUPPRIMÉ est refusé AVANT toute écriture', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    const v = validerSyndic({ ...ADR, nom: 'X' });
    if (!v.ok) throw new Error(v.motif);
    expect(await enregistrerSyndic(404, v.syndic, auteur)).toEqual({ ok: false, motif: 'Ce syndic n’existe pas.' });
    expect(appels.filter((a) => /^\s*(INSERT|UPDATE)/i.test(a.sql))).toEqual([]);
  });

  // LOT SYNDIC-BOUTONS-DETACHER-ET-FERMETURE — CE QU'IL DISAIT AVANT : motif « suppression du syndic », une seule ligne
  // de journal (le syndic). Désormais motif « fermeture définitive » partout, une ligne PAR LOT (adresses secondaires
  // comprises) en plus de celle du syndic ; le carnet de l'immeuble n'est pas touché.
  it('SUPPRIMER (fermeture définitive) : liens fermés, affectations et contacts retirés, syndic supprimé — motif partout ; journal par lot ; aucun DELETE', async () => {
    const { supprimerSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_annuaire_lot') ? { rows: [
        { id: '1', numero: '101', immeuble: '12 rue X', adresse: '12 rue X', commune: 'Paris', code_postal: '75001' },
        { id: '2', numero: '102', immeuble: '12 rue X', adresse: '12 rue X', commune: 'Paris', code_postal: '75001' },
        { id: '3', numero: '301', immeuble: '3 av Y', adresse: '3 av Y', commune: 'Paris', code_postal: '75001' },
      ] } : undefined),
      (sql) => (sql.includes('SELECT nom, ville FROM gestion_syndic') ? { rows: [{ nom: 'Cabinet TEST', ville: 'Lyon' }] } : undefined),
      (sql) => (sql.includes('FOR UPDATE OF cs') ? { rows: [{ id: '31', cle: cleImmeuble('12 rue X'), libelle: '12 rue X', code_postal: '75001', commune: 'Paris' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_copropriete_adresse a JOIN gestion_copropriete c ON c.id = a.copropriete_id') && sql.includes('ORDER BY a.id')
        ? { rows: [{ id: '5', cle: '3 av y', libelle: '3 av Y', code_postal: null, commune: null, copro_id: '77', copro_cle: '12 rue x' }] } : undefined),
    ];
    expect(await supprimerSyndic(11, auteur)).toEqual({ ok: true, coproprietes: 1 });
    const motif = (frag: string) => appels.find((a) => norm(a.sql).includes(frag))?.params.includes('fermeture définitive');
    expect(motif('UPDATE gestion_copropriete_syndic SET fin = now()')).toBe(true);
    expect(motif('UPDATE gestion_syndic_contact_copropriete a SET retire_le = now()')).toBe(true);
    expect(motif('UPDATE gestion_syndic_contact SET retire_le = now()')).toBe(true);
    expect(motif('UPDATE gestion_syndic SET supprime_le = now()')).toBe(true);
    const journal = appels.filter((a) => a.sql.includes('INSERT INTO gestion_journal'));
    expect(journal[0].params).toEqual([11, 'Cabinet TEST', 'syndic supprimé (fermeture définitive) — 1 copropriété(s), 3 bien(s) repassent sans syndic', 7, 'arno']);
    expect(journal.slice(1).map((a) => [a.params[0], a.params[2]])).toEqual([1, 2, 3].map((id) => [id, 'Syndic Cabinet TEST / Lyon supprimé (fermeture définitive) : retiré de la copropriété 12 rue X, 75001 Paris']));
    expect(norm(journal[1].sql)).toContain("VALUES ('annuaire_lot', $1, 'syndic_retire', $2, $3, $4, $5)");
    expect(appels.some((a) => /\bDELETE\b/i.test(a.sql))).toBe(false);
    expect(appels.some((a) => a.sql.includes('gestion_copropriete_contact') && /^\s*(INSERT|UPDATE)/i.test(a.sql))).toBe(false); // carnet intact
  });

  it('SUPPRIMER un syndic inconnu ou déjà supprimé : refusé avant toute écriture', async () => {
    const { supprimerSyndic } = await import('./syndicRepo');
    expect((await supprimerSyndic(404, auteur)).ok).toBe(false);
    expect(appels.filter((a) => /^\s*(INSERT|UPDATE)/i.test(a.sql))).toEqual([]);
  });

  it('les listes et la fiche ignorent les syndics supprimés', () => {
    const src = norm(readFileSync(join(__dirname, 'syndicRepo.ts'), 'utf8'));
    expect(src).toContain('FROM gestion_syndic s WHERE s.supprime_le IS NULL');
    expect(src).toContain('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL');
  });

  it('la BAN LOCALE : un numéro et une voie, paramètres liés, code postal déduit (Paris, nos lots, DILA) — aucun réseau', async () => {
    const { adressesBanLocale } = await import('./syndicRepo');
    expect(await adressesBanLocale('rue edith')).toEqual([]);
    expect(appels).toEqual([]);
    reponses = [(sql) => (sql.includes('FROM adresse_ban') ? { rows: [
      { numero: 25, suffixe: null, nom_voie: 'Rue Edith Cavell', nom_commune: 'Courbevoie', code_postal: '92400' },
    ] } : undefined)];
    const r = await adressesBanLocale('25 rue Édith Cav');
    expect(appels[0].params).toEqual([25, null, 'rue edith cav', 6]);
    expect(r).toEqual([{ cle: cleImmeuble('25 Rue Edith Cavell'), libelle: '25 Rue Edith Cavell', codePostal: '92400', commune: 'Courbevoie' }]);
    const sql = norm(appels[0].sql);
    expect(sql).toContain("'750' || substr(b.insee_commune, 4, 2)");
    expect(sql).toContain('FROM gestion_annuaire_lot lo');
    expect(sql).toContain('FROM dila_import d');
    const src = readFileSync(join(__dirname, 'syndicRepo.ts'), 'utf8');
    expect(src).not.toMatch(/fetch\(|https?:\/\//);
  });

  it('les lots d\'une copropriété se lisent par leur immeuble normalisé, avec leur code postal et leur commune', async () => {
    const { immeublesConnus } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_annuaire_lot') ? { rows: [
        { id: '1', numero: '101', immeuble: '12 Rue X', adresse: '12 rue X', commune: 'COURBEVOIE', code_postal: '92400' },
        { id: '2', numero: '102', immeuble: '12 rue x', adresse: '12 rue X', commune: 'COURBEVOIE', code_postal: '92400' },
        { id: '3', numero: '103', immeuble: null, adresse: '5 rue Z', commune: 'Paris', code_postal: null },
      ] } : undefined),
      (sql) => (sql.includes('FROM gestion_copropriete c') ? { rows: [
        { cle: cleImmeuble('12 rue X'), libelle: '12 rue X', code_postal: null, commune: null, syndic_id: '11', syndic_nom: 'Cab' },
      ] } : undefined),
    ];
    const l = await immeublesConnus();
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ codePostal: '92400', commune: 'Courbevoie', syndic: { id: 11, nom: 'Cab' } });
    expect(l[0].lots.map((x) => x.numero)).toEqual(['101', '102']);
  });

  it('AFFECTATIONS : un contact qui suit un immeuble précis reçoit son affectation (tous_immeubles = faux, auteur)', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [(sql) => (sql.includes('INSERT INTO gestion_syndic ') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('INSERT INTO gestion_syndic_contact ') ? { rows: [{ id: '21' }] } : undefined),
      (sql) => (sql.includes('SELECT id::text FROM gestion_copropriete WHERE cle_immeuble = ANY') ? { rows: [{ id: '41' }] } : undefined)];
    const v = validerSyndic({ ...ADR, nom: 'Cab', immeubles: [im('12 rue X')], contacts: [{ nom: 'A', tousImmeubles: false, immeubles: ['12 rue X'] }] });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(null, v.syndic, auteur);
    const i = appels.findIndex((a) => a.sql.includes('INSERT INTO gestion_copropriete_syndic'));
    const j = appels.findIndex((a) => a.sql.includes('INSERT INTO gestion_syndic_contact '));
    expect(i).toBeLessThan(j); // les copropriétés D'ABORD
    expect(appels[j].params[6]).toBe(false);
    expect(appels.find((a) => a.sql.includes('INSERT INTO gestion_syndic_contact_copropriete'))?.params).toEqual([21, '41', 7, 'arno']);
  });

  // LOT SYNDIC-FIN-TOUS-LES-IMMEUBLES — CE QU'IL DISAIT AVANT : passer à « tous les immeubles » RETIRAIT les affectations
  // (le contact suivait alors tout, implicitement). Désormais « tous » ÉCRIT une affectation par copropriété ACTUELLE,
  // et le marqueur en base reste FAUX.
  it('AFFECTATIONS : « tous les immeubles » ÉCRIT une affectation par copropriété ACTUELLE ; le marqueur reste faux', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_syndic_contact WHERE syndic_id = $1 AND retire_le IS NULL FOR UPDATE') ? { rows: [{ id: '21' }] } : undefined),
      (sql) => (sql.includes('SELECT id::text FROM gestion_copropriete WHERE cle_immeuble = ANY') ? { rows: [{ id: '41' }, { id: '42' }] } : undefined),
    ];
    const v = validerSyndic({ ...ADR, nom: 'Cab', immeubles: [im('12 rue X'), im('3 av Y')], contacts: [{ id: 21, nom: 'A', tousImmeubles: true }] });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(11, v.syndic, auteur);
    const cles = appels.find((a) => a.sql.includes('SELECT id::text FROM gestion_copropriete WHERE cle_immeuble = ANY'));
    expect(cles?.params).toEqual([['12 rue x', '3 av y']]);
    expect(appels.filter((a) => a.sql.includes('INSERT INTO gestion_syndic_contact_copropriete')).map((a) => a.params))
      .toEqual([[21, '41', 7, 'arno'], [21, '42', 7, 'arno']]);
    expect(appels.find((a) => a.sql.includes('UPDATE gestion_syndic_contact SET'))?.params).toContain(false);
    expect(appels.some((a) => a.params.includes(true))).toBe(false);
  });

  it('NOUVELLE COPROPRIÉTÉ : elle arrive avec une liste de contacts VIDE — aucun contact ne la suit sans affectation', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    // Le contact 21 suit 12 rue X ; « 3 av Y » est ajoutée au syndic : AUCUNE affectation ne doit la viser.
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_syndic_contact WHERE syndic_id = $1 AND retire_le IS NULL FOR UPDATE') ? { rows: [{ id: '21' }] } : undefined),
      (sql) => (sql.includes('SELECT id::text FROM gestion_copropriete WHERE cle_immeuble = ANY') ? { rows: [{ id: '41' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_syndic_contact_copropriete') && sql.includes('FOR UPDATE') ? { rows: [{ id: '51', copropriete_id: '41' }] } : undefined),
    ];
    const v = validerSyndic({ ...ADR, nom: 'Cab', immeubles: [im('12 rue X'), im('3 av Y')],
      contacts: [{ id: 21, nom: 'A', tousImmeubles: false, immeubles: ['12 rue X'] }] });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(11, v.syndic, auteur);
    expect(appels.find((a) => a.sql.includes('SELECT id::text FROM gestion_copropriete WHERE cle_immeuble = ANY'))?.params).toEqual([['12 rue x']]);
    expect(appels.filter((a) => a.sql.includes('INSERT INTO gestion_syndic_contact_copropriete'))).toEqual([]);
  });

  it('MIGRATION 329 : affectations explicites vers les copropriétés EN COURS, auteur « migration », puis marqueur à faux ; idempotente', () => {
    const sql = norm(readFileSync(join(__dirname, '../../../db/migrations/329_gestion_syndic_fin_tous_immeubles.sql'), 'utf8')
      .split('\n').filter((l) => !l.startsWith('--')).join('\n'));
    expect(sql).toContain('INSERT INTO gestion_syndic_contact_copropriete (contact_id, copropriete_id, affecte_par_libelle)');
    expect(sql).toContain("SELECT ct.id, cs.copropriete_id, 'migration'");
    expect(sql).toContain('cs.fin IS NULL'); // les copropriétés ACTUELLES seulement
    expect(sql).toContain('WHERE ct.tous_immeubles AND ct.retire_le IS NULL');
    expect(sql).toContain('AND NOT EXISTS'); // idempotente : rien n'est recréé
    expect(sql).toContain("SET tous_immeubles = false, maj_le = now(), maj_par_libelle = 'migration' WHERE tous_immeubles");
    expect(sql).toContain('ALTER TABLE gestion_syndic_contact ALTER COLUMN tous_immeubles SET DEFAULT false');
  });

  it('MIGRATION 330 : une colonne civilité d’AJOUT (nullable, sans défaut, M. ou Mme), idempotente ; aucun contact réécrit', () => {
    const sql = norm(readFileSync(join(__dirname, '../../../db/migrations/330_gestion_syndic_contact_civilite.sql'), 'utf8')
      .split('\n').filter((l) => !l.startsWith('--')).join('\n'));
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS civilite text CONSTRAINT gestion_syndic_contact_civilite_valeurs CHECK (civilite IN ('M.', 'Mme'))");
    expect(sql).not.toMatch(/\bDEFAULT\b|\bUPDATE\b|\bDELETE\b|\bDROP\b|NOT NULL/i);
    expect(sql).not.toMatch(/\b(DELETE|DROP|TRUNCATE)\b/i);
  });

  it('AFFECTATIONS : une copropriété qui QUITTE le syndic retire les affectations de ses contacts', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('FOR UPDATE OF cs') ? { rows: [{ lien_id: '32', copro_id: '42', cle: cleImmeuble('ancien'), syndic_id: '11' }] } : undefined),
    ];
    const v = validerSyndic({ ...ADR, nom: 'Cab', immeubles: [] });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(11, v.syndic, auteur);
    const r = appels.find((a) => norm(a.sql).includes('UPDATE gestion_syndic_contact_copropriete a SET retire_le = now()'));
    expect(r?.params).toEqual([11, '42', 'arno', 'copropriété retirée du syndic']);
    expect(appels.some((a) => /\bDELETE\b/i.test(a.sql))).toBe(false);
  });

  // LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — CE QU'IL DISAIT AVANT : un e-mail déjà porté par un contact d'un AUTRE syndic était REFUSÉ (« appartient
  // déjà à … »). Désormais : sans confirmation, l'AVERTISSEMENT revient et rien n'est écrit ; avec, l'enregistrement passe.
  /** Les coordonnées actives des deux carnets : Mathis (syndic 9) porte m@b.fr et 07 60 20 10 10 ; Paul (gardien,
   *  immeuble 3 av Y) porte aussi 07 60 20 10 10 ; Léa (syndic 11, celui qu'on enregistre) porte lea@x.fr. */
  const CONNUES = (sql: string) => (sql.includes('FROM gestion_syndic_coordonnee k JOIN gestion_syndic_contact ct') ? { rows: [
    { coord_id: '1', sorte: 'email', valeur: ' M@B.fr', contact_id: '21', civilite: 'M.', prenom: 'Mathis', nom: 'BERCIER', titre: 'Service comptabilité',
      syndic_id: '9', syndic_nom: 'AUTRE', syndic_ville: 'Lyon', copros: null },
    { coord_id: '2', sorte: 'telephone', valeur: '0760201010', contact_id: '21', civilite: 'M.', prenom: 'Mathis', nom: 'BERCIER', titre: 'Service comptabilité',
      syndic_id: '9', syndic_nom: 'AUTRE', syndic_ville: 'Lyon', copros: null },
    { coord_id: '3', sorte: 'email', valeur: 'lea@x.fr', contact_id: '30', civilite: null, prenom: 'Léa', nom: 'DURAND', titre: null,
      syndic_id: '11', syndic_nom: 'Cab', syndic_ville: 'Paris', copros: null },
  ] } : sql.includes('FROM gestion_copropriete_contact_coordonnee k') ? { rows: [
    { coord_id: '7', sorte: 'telephone', valeur: '+33760201010', contact_id: '501', civilite: 'M.', prenom: 'Paul', nom: 'Loge', categorie: 'gardien', libelle: null,
      cle: '3 av y', immeuble: '3 av Y', code_postal: '92400', commune: 'Courbevoie' },
  ] } : undefined);

  it('DOUBLON E-MAIL (autre syndic) : sans confirmation, l’avertissement revient et RIEN n’est écrit ; avec, l’enregistrement passe', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [CONNUES, (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined)];
    const v = validerSyndic({ ...ADR, nom: 'Cab', ville: 'Paris', contacts: [{ nom: 'X', coordonnees: [{ sorte: 'email', valeur: 'm@b.FR' }] }] });
    if (!v.ok) throw new Error(v.motif);
    const r = await enregistrerSyndic(11, v.syndic, auteur);
    expect(r).toEqual({ ok: false, avertissement: ['L’adresse e-mail m@b.FR est déjà utilisée par M. Mathis BERCIER · Service comptabilité · AUTRE / Lyon.'],
      motif: 'L’adresse e-mail m@b.FR est déjà utilisée par M. Mathis BERCIER · Service comptabilité · AUTRE / Lyon.' });
    expect(appels.filter((a) => /^\s*(INSERT|UPDATE)/i.test(a.sql))).toEqual([]);
    appels.length = 0;
    const w = validerSyndic({ ...ADR, nom: 'Cab', ville: 'Paris', confirmeDoublons: true, contacts: [{ nom: 'X', coordonnees: [{ sorte: 'email', valeur: 'm@b.FR' }] }] });
    if (!w.ok) throw new Error(w.motif);
    expect(w.syndic.confirmeDoublons).toBe(true);
    expect((await enregistrerSyndic(11, w.syndic, auteur)).ok).toBe(true);
    expect(appels.some((a) => a.sql.includes('INSERT INTO gestion_syndic_coordonnee'))).toBe(true);
  });

  it('DOUBLON TÉLÉPHONE, formats différents et +33, PLUSIEURS porteurs (un syndic ET un gardien) : une ligne par porteur', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [CONNUES, (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined)];
    const v = validerSyndic({ ...ADR, nom: 'Cab', ville: 'Paris', contacts: [{ nom: 'X', coordonnees: [{ sorte: 'telephone', valeur: '07 60 20 10 10' }] }] });
    if (!v.ok) throw new Error(v.motif);
    const r = await enregistrerSyndic(11, v.syndic, auteur);
    expect(!r.ok && r.avertissement).toEqual(['Le numéro 07 60 20 10 10 est déjà utilisé par :',
      'M. Mathis BERCIER · Service comptabilité · AUTRE / Lyon', 'M. Paul LOGE · Gardien · 3 av Y, 92400 Courbevoie']);
  });

  it('DOUBLON entre deux contacts de LA SAISIE (même syndic) et avec le carnet de l’immeuble ; une coordonnée INCHANGÉE n’est pas redemandée', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [CONNUES, (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined)];
    // Léa garde son e-mail (coordonnée 3, inchangée) ; un NOUVEAU contact prend le même : avertissement pour lui seul.
    const v = validerSyndic({ ...ADR, nom: 'Cab', ville: 'Paris', contacts: [
      { id: 30, prenom: 'Léa', nom: 'DURAND', coordonnees: [{ id: 3, sorte: 'email', valeur: 'lea@x.fr' }] },
      { nom: 'Neuf', coordonnees: [{ sorte: 'email', valeur: 'LEA@x.fr' }] },
    ], contactsImmeuble: { immeuble: '12 rue X', contacts: [{ categorie: 'gardien', nom: 'Garde', coordonnees: [{ sorte: 'email', valeur: 'lea@x.fr' }] }] } });
    if (!v.ok) throw new Error(v.motif);
    const r = await enregistrerSyndic(11, v.syndic, auteur);
    // 🔴 (Arno, 29/11/2026, 12h04, point 1) le doublon DANS CE SYNDIC ouvre d'abord la fenêtre « déjà utilisée » (Léa, inchangée, n'est pas redemandée)
    expect(!r.ok && r.doublonsEmail?.map((x) => [x.rang, x.doublons.map((d) => [d.email, d.existant.prenom])])).toEqual([[1, [['LEA@x.fr', 'Léa']]]]);
    // « Créer quand même » : l'e-mail confirmé pour le nouveau contact ; l'avertissement ne dit plus que le carnet de l'immeuble
    const v2 = validerSyndic({ ...ADR, nom: 'Cab', ville: 'Paris', contacts: [
      { id: 30, prenom: 'Léa', nom: 'DURAND', coordonnees: [{ id: 3, sorte: 'email', valeur: 'lea@x.fr' }] },
      { nom: 'Neuf', coordonnees: [{ sorte: 'email', valeur: 'LEA@x.fr' }], doublonsEmailAcceptes: ['LEA@x.fr'] },
    ], contactsImmeuble: { immeuble: '12 rue X', contacts: [{ categorie: 'gardien', nom: 'Garde', coordonnees: [{ sorte: 'email', valeur: 'lea@x.fr' }] }] } });
    if (!v2.ok) throw new Error(v2.motif);
    const r2 = await enregistrerSyndic(11, v2.syndic, auteur);
    expect(!r2.ok && r2.avertissement).toEqual(['L’adresse e-mail LEA@x.fr est déjà utilisée par GARDE · Gardien · 12 rue X.']);
    // Rien de nouveau : Léa seule, inchangée ⇒ rien à confirmer.
    appels.length = 0;
    const w = validerSyndic({ ...ADR, nom: 'Cab', ville: 'Paris', contacts: [{ id: 30, prenom: 'Léa', nom: 'DURAND', coordonnees: [{ id: 3, sorte: 'email', valeur: 'lea@x.fr' }] }] });
    if (!w.ok) throw new Error(w.motif);
    expect((await enregistrerSyndic(11, w.syndic, auteur)).ok).toBe(true);
  });

  it('🔴 (Arno, 29/11/2026, 12h04, point 1) « Créer quand même » dans la fenêtre syndic : enregistré, et le journal du syndic dit le doublon accepté', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [CONNUES, (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined)];
    const v = validerSyndic({ ...ADR, nom: 'Cab', ville: 'Paris', contacts: [
      { id: 30, prenom: 'Léa', nom: 'DURAND', coordonnees: [{ id: 3, sorte: 'email', valeur: 'lea@x.fr' }] },
      { prenom: 'Jean', nom: 'Neuf', coordonnees: [{ sorte: 'email', valeur: ' Lea@X.fr' }], doublonsEmailAcceptes: ['lea@x.fr'] },
    ] });
    if (!v.ok) throw new Error(v.motif);
    appels.length = 0;
    const r = await enregistrerSyndic(11, { ...v.syndic, confirmeDoublons: true }, auteur);
    expect(r.ok).toBe(true);
    const j = appels.find((a) => a.sql.includes('syndic_contact_doublon_email_accepte'));
    expect(j?.params[0]).toBe(11);
    expect(String(j?.params[2])).toBe('Contact Jean NEUF enregistré dans l’annuaire du syndic Cab — doublon d’e-mail accepté : Lea@X.fr (déjà porté par Léa DURAND) (depuis la fiche syndic)');
    // sans la confirmation : refusé avant toute écriture
    const w = validerSyndic({ ...ADR, nom: 'Cab', ville: 'Paris', contacts: [
      { id: 30, prenom: 'Léa', nom: 'DURAND', coordonnees: [{ id: 3, sorte: 'email', valeur: 'lea@x.fr' }] },
      { prenom: 'Jean', nom: 'Neuf', coordonnees: [{ sorte: 'email', valeur: 'lea@x.fr' }] }] });
    if (!w.ok) throw new Error(w.motif);
    appels.length = 0;
    const r2 = await enregistrerSyndic(11, { ...w.syndic, confirmeDoublons: true }, auteur);
    expect(!r2.ok && r2.motif).toBe('Cette adresse e-mail est déjà utilisée par un contact de Cab : lea@x.fr. Rien n’a été enregistré : confirmez « Créer quand même », ou utilisez le contact existant.');
    expect(appels.some((a) => /^\s*(INSERT|UPDATE)/.test(a.sql))).toBe(false);
  });

  it('ANTI-DOUBLON : doublonsAilleurs — e-mail (bloquant) et nom (avertissement), normalisés', async () => {
    const { doublonsAilleurs } = await import('./syndicRepo');
    reponses = [(sql) => (sql.includes('FROM gestion_syndic_contact c JOIN gestion_syndic s') ? { rows: [
      { prenom: 'Mathis', nom: 'BERCIER', titre: 'Compta', syndic_id: '9', syndic_nom: 'AUTRE', syndic_ville: 'Lyon', emails: ['m@b.fr'] },
      { prenom: 'Jean-Pierre', nom: 'Dupont', titre: null, syndic_id: '8', syndic_nom: 'TIERS', syndic_ville: null, emails: null },
    ] } : undefined)];
    const r = await doublonsAilleurs(11, 'jean pierre', 'DUPONT', [' M@B.FR']);
    expect(r.emails.map((c) => c.nom)).toEqual(['BERCIER']);
    expect(r.noms.map((c) => c.syndicNom)).toEqual(['TIERS']);
    expect('emails' in r.emails[0]).toBe(false);
  });

  it('ANTI-DOUBLON : un contact retiré libère ses coordonnées (son e-mail redevient disponible)', () => {
    const src = norm(readFileSync(join(__dirname, 'syndicRepo.ts'), 'utf8'));
    expect(src).toContain('UPDATE gestion_syndic_coordonnee SET retire_le = now() WHERE contact_id = ANY($1::bigint[]) AND retire_le IS NULL');
    expect(src).toContain('UPDATE gestion_syndic_coordonnee k SET retire_le = now() FROM gestion_syndic_contact c');
  });

  it('PORTEFEUILLE : chaque lot porte ses propriétaires (« M. JULLIEN ») et la clé de tri du premier', async () => {
    const { immeublesConnus } = await import('./syndicRepo');
    reponses = [(sql) => (sql.includes('FROM gestion_annuaire_lot lo') ? { rows: [
      { id: '1', numero: '62', immeuble: '12 rue X', adresse: '12 rue des Pavillons', commune: 'PUTEAUX', code_postal: '92800',
        proprietaires: [{ affiche: 'M. JULLIEN', tri: 'jullien' }, { affiche: 'Mme X', tri: 'x' }] },
      { id: '2', numero: '63', immeuble: '12 rue X', adresse: '12 rue des Pavillons', commune: 'PUTEAUX', code_postal: '92800', proprietaires: null },
    ] } : undefined)];
    const [i] = await immeublesConnus();
    expect(i.lots.map((x) => [x.numero, x.proprietaires, x.triProprietaire])).toEqual([['62', ['M. JULLIEN', 'Mme X'], 'jullien'], ['63', [], undefined]]);
    const sql = norm(appels.find((a) => a.sql.includes('FROM gestion_annuaire_lot lo'))?.sql ?? '');
    expect(sql).toContain('FROM gestion_annuaire_proprietaire p WHERE p.id = lo.proprietaire_id AND p.supprime_le IS NULL');
    expect(sql).toContain('WHERE lp.lot_id = lo.id AND lp.jusqu_a IS NULL AND p2.supprime_le IS NULL');
  });

  /** LOT SYNDIC-RETIRER-DE-LA-RESIDENCE — le syndic 11, la copropriété 42 (« 15 rue Carle Hebert »), ses lots 406 et 373. */
  const retraitPossible = (): Array<(sql: string) => { rows: unknown[] } | undefined> => [
    (sql) => (sql.includes('FROM gestion_annuaire_lot lo') ? { rows: [
      { id: '406', numero: '406', immeuble: '15 rue Carle Hebert', adresse: '15 rue Carle Hebert', commune: 'COURBEVOIE', code_postal: '92400', proprietaires: null },
      { id: '373', numero: '373', immeuble: '15 rue Carle Hebert', adresse: '15 rue Carle Hebert', commune: 'COURBEVOIE', code_postal: '92400', proprietaires: null },
      { id: '500', numero: '500', immeuble: '3 av Ailleurs', adresse: '3 av Ailleurs', commune: 'PUTEAUX', code_postal: '92800', proprietaires: null },
    ] } : undefined),
    (sql) => (sql.includes('SELECT nom, ville FROM gestion_syndic WHERE id = $1') ? { rows: [{ nom: 'TEST', ville: 'Asnieres Sur Seine' }] } : undefined),
    (sql) => (sql.includes('FOR UPDATE OF cs') ? { rows: [{ lien_id: '31', copro_id: '42', libelle: '15 rue Carle Hebert', code_postal: '92400', commune: 'Courbevoie' }] } : undefined),
  ];

  it('RETRAIT DE LA RÉSIDENCE : lien fermé, affectations de CETTE copropriété retirées, une ligne de journal par lot ; rien d’effacé, syndic gardé', async () => {
    const { retirerDeLaCopropriete } = await import('./syndicRepo');
    reponses = retraitPossible();
    expect(await retirerDeLaCopropriete(11, '15 rue Carle Hebert', auteur)).toEqual({ ok: true, lots: 2 });
    const lien = appels.find((a) => norm(a.sql).includes('UPDATE gestion_copropriete_syndic SET fin = now()'));
    expect(norm(lien?.sql ?? '')).toContain("fin_motif = 'retrait de la résidence' WHERE id = $1");
    expect(lien?.params).toEqual(['31', 7, 'arno']);
    expect(appels.find((a) => a.sql.includes('FOR UPDATE OF cs'))?.params).toEqual([11, '15 rue carle hebert']);
    const aff = appels.find((a) => norm(a.sql).includes('UPDATE gestion_syndic_contact_copropriete a SET retire_le = now()'));
    expect(aff?.params).toEqual([11, '42', 'arno', 'syndic retiré de la copropriété']);
    const journal = appels.filter((a) => a.sql.includes('INSERT INTO gestion_journal'));
    expect(journal.map((a) => a.params)).toEqual([
      [406, 'TEST / Asnieres Sur Seine', 'Syndic TEST / Asnieres Sur Seine retiré de la copropriété 15 rue Carle Hebert, 92400 Courbevoie', 7, 'arno'],
      [373, 'TEST / Asnieres Sur Seine', 'Syndic TEST / Asnieres Sur Seine retiré de la copropriété 15 rue Carle Hebert, 92400 Courbevoie', 7, 'arno'],
    ]);
    expect(norm(journal[0].sql)).toContain("VALUES ('annuaire_lot', $1, 'syndic_retire', $2, $3, $4, $5)");
    expect(appels.some((a) => /\bDELETE\b/i.test(a.sql))).toBe(false);
    expect(appels.some((a) => a.sql.includes('supprime_le = now()'))).toBe(false); // le syndic n'est JAMAIS supprimé
    expect(appels.some((a) => /UPDATE gestion_syndic_contact SET|UPDATE gestion_syndic_coordonnee/.test(a.sql))).toBe(false); // catalogue intact
    expect(appels.some((a) => a.sql.includes('gestion_syndic_note_bien'))).toBe(false); // notes par bien gardées
  });

  it('RETRAIT DE LA RÉSIDENCE : syndic inconnu ou copropriété non rattachée ⇒ refus AVANT toute écriture', async () => {
    const { retirerDeLaCopropriete } = await import('./syndicRepo');
    reponses = retraitPossible().slice(0, 2);
    expect(await retirerDeLaCopropriete(11, '99 rue Z', auteur)).toEqual({ ok: false, motif: 'Cette copropriété n’est pas (ou plus) rattachée à ce syndic.' });
    expect(appels.filter((a) => /^\s*(INSERT|UPDATE)/i.test(a.sql))).toEqual([]);
    appels.length = 0;
    reponses = [retraitPossible()[0]];
    expect(await retirerDeLaCopropriete(11, '15 rue Carle Hebert', auteur)).toEqual({ ok: false, motif: 'Ce syndic n’existe pas ou a été supprimé.' });
    expect(appels.filter((a) => /^\s*(INSERT|UPDATE)/i.test(a.sql))).toEqual([]);
    expect(await retirerDeLaCopropriete(11, '  ', auteur)).toEqual({ ok: false, motif: 'Copropriété non désignée.' });
  });

  it('PARTI : marqué (qui, quand), coordonnées retirées (e-mail libéré), affectations fermées ; jamais retiré ni effacé', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('parti_le IS NOT NULL AS parti FROM gestion_syndic_contact') ? { rows: [{ id: '21', parti: false }, { id: '22', parti: false }] } : undefined),
    ];
    const v = validerSyndic({ ...ADR, nom: 'Cab', contacts: [{ id: 22, nom: 'Reste' }, { id: 21, nom: 'Bercier', parti: true }] });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(11, v.syndic, auteur);
    const parti = appels.find((a) => a.sql.includes('SET parti_le = now()'));
    expect(parti?.params).toEqual([21, 7, 'arno']);
    expect(appels.find((a) => norm(a.sql) === 'UPDATE gestion_syndic_coordonnee SET retire_le = now() WHERE contact_id = $1 AND retire_le IS NULL')?.params).toEqual([21]);
    expect(appels.find((a) => a.sql.includes("retire_motif = 'contact parti'"))?.params).toEqual([21, 'arno']);
    expect(appels.some((a) => a.sql.includes('UPDATE gestion_syndic_contact SET retire_le = now()'))).toBe(false); // ni « Reste » ni lui retirés
    expect(appels.some((a) => a.sql.includes('UPDATE gestion_syndic_contact SET titre') && a.params[0] === 21)).toBe(false);
    expect(appels.some((a) => /\bDELETE\b/i.test(a.sql))).toBe(false);
  });

  it('RÉINTÉGRÉ : le départ est défait (trace reintegre_le), contact mis à jour, coordonnées RECRÉÉES ; un parti absent de la saisie n’est jamais retiré', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('parti_le IS NOT NULL AS parti FROM gestion_syndic_contact') ? { rows: [{ id: '22', parti: true }, { id: '23', parti: true }] } : undefined),
    ];
    const v = validerSyndic({ ...ADR, nom: 'Cab', contacts: [{ id: 22, nom: 'Ancien', reintegre: true, coordonnees: [{ sorte: 'email', valeur: 'jean@x.fr' }] }] });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(11, v.syndic, auteur);
    expect(norm(appels.find((a) => a.sql.includes('SET parti_le = NULL'))?.sql ?? '')).toContain('reintegre_le = now(), reintegre_par_libelle = $2 WHERE id = $1');
    expect(appels.find((a) => a.sql.includes('SET parti_le = NULL'))?.params).toEqual([22, 'arno']);
    expect(appels.find((a) => a.sql.includes('INSERT INTO gestion_syndic_coordonnee'))?.params).toEqual([22, 'email', null, 'jean@x.fr', 0]);
    expect(appels.some((a) => a.sql.includes('INSERT INTO gestion_syndic_contact '))).toBe(false);
    expect(appels.some((a) => a.sql.includes('UPDATE gestion_syndic_contact SET retire_le = now()'))).toBe(false); // 23 reste « parti »
  });

  it('PARTI : la fiche les lit à part (« anciens », avec les coordonnées retirées à leur départ) ; l’anti-doublon et la recherche les ignorent', async () => {
    const src = norm(readFileSync(join(__dirname, 'syndicRepo.ts'), 'utf8'));
    expect(src).toContain('WHERE syndic_id = $1 AND retire_le IS NULL AND parti_le IS NULL ORDER BY rang, id');
    expect(src).toContain('WHERE k.contact_id = c.id AND k.retire_le = c.parti_le');
    expect(src).toContain('WHERE c.retire_le IS NULL AND c.parti_le IS NULL AND s.supprime_le IS NULL'); // contactsAilleurs
    expect(src).toContain('ct.retire_le IS NULL AND ct.parti_le IS NULL AND k.sorte'); // recherche des syndics
    const { ficheSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL') ? { rows: [{ id: '11', nom: 'S', cree_le: '', cree_par_libelle: 'x' }] } : undefined),
      (sql) => (sql.includes('parti_le IS NOT NULL ORDER BY c.parti_le DESC') ? { rows: [
        { id: '99', titre: null, prenom: 'Jean', nom: 'Ancien', civilite: 'M.', parti_le: '2026-10-10 10:00:00+02', coordonnees: [{ sorte: 'email', libelle: null, valeur: 'jean@x.fr' }] },
      ] } : undefined),
    ];
    expect((await ficheSyndic(11))?.anciens).toEqual([{ id: 99, titre: null, prenom: 'Jean', nom: 'Ancien', civilite: 'M.', partiLe: '2026-10-10 10:00:00+02',
      coordonnees: [{ sorte: 'email', libelle: null, valeur: 'jean@x.fr' }] }]);
  });

  it('MIGRATION 332 : cinq colonnes d’AJOUT, nullables, sans défaut ; aucun contact réécrit', () => {
    const sql = norm(readFileSync(join(__dirname, '../../../db/migrations/332_gestion_syndic_contact_parti.sql'), 'utf8')
      .split('\n').filter((l) => !l.startsWith('--')).join('\n'));
    for (const c of ['parti_le timestamptz', 'parti_par bigint', 'parti_par_libelle text', 'reintegre_le timestamptz', 'reintegre_par_libelle text']) {
      expect(sql).toContain(`ADD COLUMN IF NOT EXISTS ${c}`);
    }
    expect(sql).not.toMatch(/\bDEFAULT\b|\bUPDATE\b|\bDELETE\b|\bDROP\b|NOT NULL/i);
  });

  it('CARNET DE L’IMMEUBLE : écrit DANS la transaction de la fiche — mis à jour, inséré, les absents RETIRÉS (historisés) ; rien d’effacé', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('SELECT id::text FROM gestion_copropriete WHERE cle_immeuble = $1') ? { rows: [{ id: '77' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_copropriete_contact WHERE copropriete_id = $1') ? { rows: [{ id: '501' }, { id: '502' }] } : undefined),
      (sql) => (sql.includes('INSERT INTO gestion_copropriete_contact (') ? { rows: [{ id: '503' }] } : undefined),
    ];
    const v = validerSyndic({ ...ADR, nom: 'Cab', contactsImmeuble: { immeuble: '12 rue X', contacts: [
      { id: 501, categorie: 'gardien', prenom: 'Paul', nom: 'Loge', note: 'loge' },
      { categorie: 'personnalise', libelle: 'Habitant', prenom: 'Anne', nom: 'Neuve', coordonnees: [{ sorte: 'email', valeur: 'a@n.fr' }] },
    ] } });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(11, v.syndic, auteur);
    expect(appels.find((a) => a.sql.includes('INSERT INTO gestion_copropriete (cle_immeuble, libelle, cree_par, cree_par_libelle)'))?.params)
      .toEqual(['12 rue x', '12 rue X', 7, 'arno']);
    expect(appels.find((a) => a.sql.includes('UPDATE gestion_copropriete_contact SET categorie'))?.params)
      .toEqual([501, 'gardien', null, null, 'Paul', 'Loge', 'loge', 0, 'arno']);
    expect(appels.find((a) => a.sql.includes('INSERT INTO gestion_copropriete_contact ('))?.params)
      .toEqual(['77', 'personnalise', 'Habitant', null, 'Anne', 'Neuve', null, 1, 7, 'arno']);
    expect(appels.find((a) => a.sql.includes('INSERT INTO gestion_copropriete_contact_coordonnee'))?.params).toEqual([503, 'email', null, 'a@n.fr', 0]);
    expect(appels.find((a) => a.sql.includes('UPDATE gestion_copropriete_contact SET retire_le = now()'))?.params).toEqual([[502], 'arno']);
    expect(appels.some((a) => /\bDELETE\b/i.test(a.sql) || a.sql.includes('gestion_journal'))).toBe(false);
  });

  it('CARNET DE L’IMMEUBLE : absent de la saisie (non lu) ⇒ rien n’y touche ; et ni le retrait du syndic ni sa suppression ne le touchent', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [(sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined)];
    const v = validerSyndic({ ...ADR, nom: 'Cab' });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(11, v.syndic, auteur);
    // LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — CE QU'IL DISAIT AVANT : aucune requête sur ces tables. Le contrôle des doublons les LIT désormais ; aucune
    // écriture, en revanche.
    expect(appels.some((a) => /^\s*(INSERT|UPDATE)/i.test(a.sql) && a.sql.includes('gestion_copropriete_contact'))).toBe(false);
    const src = readFileSync(join(__dirname, 'syndicRepo.ts'), 'utf8');
    const corps = (nom: string): string => src.slice(src.indexOf(`export async function ${nom}`), src.indexOf('\n}\n', src.indexOf(`export async function ${nom}`)));
    expect(corps('retirerDeLaCopropriete')).not.toContain('gestion_copropriete_contact');
    expect(corps('supprimerSyndic')).not.toContain('gestion_copropriete_contact');
  });

  it('CARNET DE L’IMMEUBLE : la lecture — en cours seulement, par la clé de l’immeuble, avec ses coordonnées en cours', async () => {
    const { contactsDeLImmeuble } = await import('./contactsImmeubleRepo');
    reponses = [(sql) => (sql.includes('FROM gestion_copropriete_contact ct') ? { rows: [
      { id: '501', categorie: 'gardien', libelle: null, civilite: 'M.', prenom: 'Paul', nom: 'Loge', note: null, coordonnees: [{ id: '601', sorte: 'telephone', libelle: null, valeur: '0611223344' }] },
    ] } : undefined)];
    expect(await contactsDeLImmeuble('12, Rue X')).toEqual([{ id: 501, categorie: 'gardien', libelle: null, civilite: 'M.', prenom: 'Paul', nom: 'Loge', note: null,
      coordonnees: [{ id: 601, sorte: 'telephone', libelle: null, valeur: '0611223344' }] }]);
    const a = appels.find((x) => x.sql.includes('FROM gestion_copropriete_contact ct'));
    expect(a?.params).toEqual(['12 rue x']);
    // LOT COPRO-PLUSIEURS-ADRESSES — CE QU'IL DISAIT AVANT : « WHERE c.cle_immeuble = $1 AND ct.retire_le IS NULL ». La
    // clé peut aussi être une adresse SECONDAIRE de la copropriété (le carnet est partagé).
    expect(norm(a?.sql ?? '')).toContain('WHERE ct.retire_le IS NULL AND (c.cle_immeuble = $1 OR c.id = (SELECT a.copropriete_id FROM gestion_copropriete_adresse a WHERE a.cle_immeuble = $1 AND a.retire_le IS NULL))');
    expect(norm(a?.sql ?? '')).toContain('WHERE k.contact_id = ct.id AND k.retire_le IS NULL');
    expect(await contactsDeLImmeuble('  ')).toEqual([]);
  });

  it('MIGRATION 333 : deux tables d’AJOUT, rattachées à la copropriété (jamais au syndic), retrait historisé ; aucune donnée réécrite', () => {
    const sql = norm(readFileSync(join(__dirname, '../../../db/migrations/333_gestion_copropriete_contacts_immeuble.sql'), 'utf8')
      .split('\n').filter((l) => !l.startsWith('--')).join('\n'));
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS gestion_copropriete_contact (');
    expect(sql).toContain('copropriete_id bigint NOT NULL REFERENCES gestion_copropriete(id)');
    expect(sql).toContain("categorie text NOT NULL CHECK (categorie IN ('gardien', 'conseil_syndical', 'personnalise'))");
    expect(sql).toContain("CHECK (categorie <> 'personnalise' OR btrim(coalesce(libelle, '')) <> '')");
    expect(sql).toContain('retire_le timestamptz');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS gestion_copropriete_contact_coordonnee (');
    expect(sql).not.toMatch(/syndic_id|\bUPDATE\b|\bDELETE\b|\bDROP\b|ALTER TABLE/i);
  });

  it('CIVILITÉ : écrite à la création et à la modification (M., Mme, ou NULL) ; relue par la fiche', async () => {
    const { enregistrerSyndic, ficheSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_syndic_contact WHERE syndic_id = $1 AND retire_le IS NULL FOR UPDATE') ? { rows: [{ id: '21' }, { id: '22' }] } : undefined),
      (sql) => (sql.includes('INSERT INTO gestion_syndic_contact ') ? { rows: [{ id: '23' }] } : undefined),
    ];
    const v = validerSyndic({ ...ADR, nom: 'Cab', contacts: [
      { id: 21, nom: 'A', civilite: 'Mme' }, // modification : on en change
      { id: 22, nom: 'B' },                   // modification : on la retire
      { nom: 'C', civilite: 'M.' },           // création
    ] });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(11, v.syndic, auteur);
    const maj = appels.filter((a) => a.sql.includes('UPDATE gestion_syndic_contact SET titre'));
    expect(norm(maj[0].sql)).toContain('civilite = $8');
    expect(maj.map((a) => [a.params[0], a.params[7]])).toEqual([[21, 'Mme'], [22, null]]);
    const ins = appels.find((a) => a.sql.includes('INSERT INTO gestion_syndic_contact '));
    expect(norm(ins?.sql ?? '')).toContain('tous_immeubles, civilite)');
    expect(ins?.params[7]).toBe('M.');
    appels.length = 0;
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL') ? { rows: [{ id: '11', nom: 'S', cree_le: '', cree_par_libelle: 'x' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_syndic_contact') && sql.includes('civilite') ? { rows: [
        { id: '21', titre: null, prenom: 'Léa', nom: 'X', tous_immeubles: false, civilite: 'Mme' },
        { id: '22', titre: null, prenom: 'Jo', nom: 'Y', tous_immeubles: false, civilite: null },
      ] } : undefined),
    ];
    expect((await ficheSyndic(11))?.contacts.map((c) => c.civilite)).toEqual(['Mme', null]);
  });

  it('NOTE PAR BIEN : la fiche lue pour un lot porte la note du couple (lot, syndic), et elle seule', async () => {
    const { ficheSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL') ? { rows: [{ id: '11', nom: 'S', cree_le: '', cree_par_libelle: 'x' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_syndic_note_bien') ? { rows: [{ texte: 'Note du bien A' }] } : undefined),
    ];
    expect((await ficheSyndic(11, 101))?.noteBien).toBe('Note du bien A');
    expect(appels.find((a) => a.sql.includes('FROM gestion_syndic_note_bien'))?.params).toEqual([101, 11]);
    appels.length = 0;
    expect((await ficheSyndic(11))?.noteBien).toBeNull();
    expect(appels.some((a) => a.sql.includes('gestion_syndic_note_bien'))).toBe(false);
  });

  it('NOTE PAR BIEN : modifiée ⇒ ancienne FERMÉE + nouvelle ; vidée ⇒ fermée seulement ; inchangée ⇒ rien', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    const enregistrer = async (texte: string, enCours: string | null): Promise<string[]> => {
      appels.length = 0;
      reponses = [
        (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined),
        (sql) => (sql.includes('FROM gestion_annuaire_lot WHERE id = $1') ? { rows: [{ id: '101' }] } : undefined),
        (sql) => (sql.includes('FROM gestion_syndic_note_bien') && sql.includes('FOR UPDATE') ? { rows: enCours === null ? [] : [{ id: '5', texte: enCours }] } : undefined),
      ];
      const v = validerSyndic({ ...ADR, nom: 'S', noteBien: { lotId: 101, texte } });
      if (!v.ok) throw new Error(v.motif);
      await enregistrerSyndic(11, v.syndic, auteur);
      return appels.filter((a) => /gestion_syndic_note_bien/.test(a.sql) && /^\s*(INSERT|UPDATE)/.test(a.sql)).map((a) => norm(a.sql).trim().split(' ').slice(0, 3).join(' '));
    };
    expect(await enregistrer('B', 'A')).toEqual(['UPDATE gestion_syndic_note_bien SET', 'INSERT INTO gestion_syndic_note_bien']);
    expect(await enregistrer('', 'A')).toEqual(['UPDATE gestion_syndic_note_bien SET']);
    expect(await enregistrer('A', 'A')).toEqual([]);
    expect(await enregistrer('Neuve', null)).toEqual(['INSERT INTO gestion_syndic_note_bien']);
    // la note générale du cabinet n'est pas touchée : le champ « note » vaut ce que porte la saisie (ici vide → null)
    expect(appels.some((a) => /DELETE/i.test(a.sql))).toBe(false);
  });

  it('NOTE PAR BIEN : un bien inexistant est refusé AVANT toute écriture', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    const v = validerSyndic({ ...ADR, nom: 'S', noteBien: { lotId: 999, texte: 'x' } });
    if (!v.ok) throw new Error(v.motif);
    expect(await enregistrerSyndic(11, v.syndic, auteur)).toEqual({ ok: false, motif: 'Note du bien : ce bien n’existe pas.' });
    expect(appels.filter((a) => /^\s*(INSERT|UPDATE)/i.test(a.sql))).toEqual([]);
  });

  it('le dépôt ne contient aucun DELETE', () => {
    expect(readFileSync(join(__dirname, 'syndicRepo.ts'), 'utf8')).not.toMatch(/DELETE FROM/i);
  });
});

describe('les migrations 324 et 325 — ajout uniquement', () => {
  const lire = (f: string): string => readFileSync(join(__dirname, `../../../db/migrations/${f}`), 'utf8')
    .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  it('324 : cinq tables, aucune suppression ni renommage ; un seul syndic EN COURS par immeuble', () => {
    const code = lire('324_gestion_annuaire_syndics.sql');
    for (const t of ['gestion_syndic ', 'gestion_copropriete ', 'gestion_copropriete_syndic ', 'gestion_syndic_contact ', 'gestion_syndic_coordonnee ']) {
      expect(code).toContain(`CREATE TABLE IF NOT EXISTS ${t}`);
    }
    expect(code).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER TABLE/i);
    expect(norm(code)).toContain('CREATE UNIQUE INDEX IF NOT EXISTS gestion_copropriete_syndic_en_cours ON gestion_copropriete_syndic (copropriete_id) WHERE fin IS NULL');
  });
  it('326 : la colonne « tous les immeubles » (défaut VRAI) et la table d\'affectations historisée — rien d\'autre', () => {
    const code = norm(lire('326_gestion_syndic_contact_copropriete.sql'));
    expect(code).toContain('ALTER TABLE gestion_syndic_contact ADD COLUMN IF NOT EXISTS tous_immeubles boolean NOT NULL DEFAULT true;');
    expect(code).toContain('CREATE TABLE IF NOT EXISTS gestion_syndic_contact_copropriete (');
    expect(code).toContain('CREATE UNIQUE INDEX IF NOT EXISTS gestion_syndic_contact_copropriete_en_cours ON gestion_syndic_contact_copropriete (contact_id, copropriete_id) WHERE retire_le IS NULL;');
    expect(code).not.toMatch(/\bDROP\b|\bRENAME\b|\bUPDATE\b|\bDELETE\b/i);
    expect(code.match(/ALTER TABLE/g)?.length).toBe(1);
  });
  it('327 : un index d’unicité sur l’e-mail normalisé des coordonnées non retirées — rien d’autre', () => {
    const code = norm(lire('327_gestion_syndic_email_unique.sql')).trim();
    expect(code).toBe("CREATE UNIQUE INDEX IF NOT EXISTS gestion_syndic_coordonnee_email_unique ON gestion_syndic_coordonnee (lower(regexp_replace(valeur, '\\s+', '', 'g'))) WHERE sorte = 'email' AND retire_le IS NULL;");
  });
  it('328 : une table de notes par (lot, syndic), historisée (fin), une seule en cours — ajout uniquement', () => {
    const code = norm(lire('328_gestion_syndic_note_bien.sql'));
    expect(code).toContain('CREATE TABLE IF NOT EXISTS gestion_syndic_note_bien (');
    expect(code).toContain('lot_id bigint NOT NULL REFERENCES gestion_annuaire_lot(id)');
    expect(code).toContain('syndic_id bigint NOT NULL REFERENCES gestion_syndic(id)');
    expect(code).toContain('CREATE UNIQUE INDEX IF NOT EXISTS gestion_syndic_note_bien_en_cours ON gestion_syndic_note_bien (lot_id, syndic_id) WHERE fin IS NULL;');
    expect(code).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER TABLE|\bUPDATE\b|\bDELETE\b|INSERT/i);
  });
  it('325 : uniquement des ADD COLUMN', () => {
    const lignes = lire('325_gestion_syndic_finitions.sql').split('\n').map((l) => l.trim()).filter((l) => l !== '');
    expect(lignes.length).toBe(8);
    for (const l of lignes) expect(l).toMatch(/^ALTER TABLE gestion_(syndic|copropriete) ADD COLUMN IF NOT EXISTS \w+ (text|timestamptz|bigint);$/);
  });
});

describe('les écrans', () => {
  const g = join(__dirname, '../../(admin)/admin/(protected)/gestion');
  const lire = (f: string): string => readFileSync(join(g, f), 'utf8');

  /* LOT SYNDIC-NOM-VILLE-ET-NOTE-VIDE — CE QU'IL DISAIT AVANT : le nom seul, TRONQUÉ par « … » (ellipsis). Arno :
     « NOM / Ville », et « JAMAIS tronqué par des … » : le nom passe à la ligne. */
  it('le bouton : « NOM / Ville », jamais tronqué (il passe à la ligne), sinon « Créer le syndic »', () => {
    const src = lire('BoutonSyndic.tsx');
    expect(src).toContain('const nom = syndic !== null ? nomAvecVille(syndic.nom, syndic.ville)');
    expect(src).toContain("{syndic !== null ? nom : 'Créer le syndic'}");
    expect(src).not.toContain('text-overflow:ellipsis');
    expect(src).toContain('.bsy-mot{display:block;min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere;');
  });

  // (LOT SYNDIC-NOTE-PAR-BIEN : le bouton reçoit aussi le lot de la carte — `lotId` — pour la note de CE bien.)
  it('le bouton a EXACTEMENT le format de « Historique » : même classe, même retrait de 14 px que le pied de carte', () => {
    const src = lire('BoutonSyndic.tsx');
    expect(src).toContain('svv-btn svv-btn-outline gst-btn ann-carte-bouton ann-carte-bouton--large bsy');
    expect(src).toContain('.bsy-ligne{display:flex;flex-direction:column;align-items:stretch;padding:0 14px;');
    expect(lire('Annuaire.tsx')).toContain('.ann-carte-pied{display:flex;flex-direction:column;gap:.4rem;padding:0 14px 12px;');
    expect(lire('Annuaire.tsx')).toContain('<BoutonSyndic immeuble={f.immeuble} adresse={f.adresse} dansLaFiche lotId={f.id} />');
  });

  it('rose franc par des jetons, en Clair ET en Sombre ; « Créer le syndic » reste blanc', () => {
    const src = lire('BoutonSyndic.tsx');
    expect(src).toContain('background:var(--color-svv-syndic-fond);color:var(--color-svv-syndic-texte);border-color:var(--color-svv-syndic-bord)');
    expect(src).toContain('.ann-carte-bouton.bsy{background:var(--color-svv-surface)');
    const css = readFileSync(join(__dirname, '../../globals.css'), 'utf8');
    expect(css.match(/--color-svv-syndic-fond:/g)?.length).toBe(3); // Clair, Sombre, Sombre « système »
    expect(css).toContain('--color-svv-syndic-texte: #9d174d;');
    expect(css.match(/--color-svv-syndic-texte: #f9a8d4;/g)?.length).toBe(2);
  });

  it('dans la carte du bien, À LA PLACE de la ligne SURFACE (entre le cartouche et les faits)', () => {
    const src = lire('Annuaire.tsx');
    const carte = src.slice(src.indexOf('function CarteBien'), src.indexOf('function VueProprietaire'));
    const i = carte.indexOf('<BoutonSyndic immeuble={b.immeuble} adresse={b.adresse} lotId={b.id} />');
    expect(i).toBeGreaterThan(carte.indexOf('<CartoucheEvenement'));
    expect(i).toBeLessThan(carte.indexOf('className="ann-carte-faits"'));
    /* LOT FICHE-LOCATAIRE-CARTOUCHE-ET-SYNDIC (Arno, 14/10/2026) — carte de LOGEMENT d'une fiche locataire : sous l'en-tête,
       au-dessus d'OCCUPATION (le bouton de carte est coupé autour de lui). La carte du bien, ci-dessus, est inchangée. */
    expect(src).toContain('<span className="ann-carte-syndic"><BoutonSyndic immeuble={o.immeuble} adresse={o.adresse} lotId={o.lotId} /></span>');
  });

  it('l\'entrée « Syndics » est SOUS « Événements », et « Annuaire » garde sa place après', () => {
    const src = lire('PleinEcranBoite.tsx');
    const ev = src.indexOf('<span className="cm-texte">Événements</span>');
    const sy = src.indexOf('<span className="cm-texte">Syndics</span>');
    const an = src.indexOf('<span className="cm-texte">Annuaire</span>');
    expect(ev).toBeGreaterThan(-1);
    expect(sy).toBeGreaterThan(ev);
    expect(an).toBeGreaterThan(sy);
  });

  it('la fiche : pied hors de la zone qui défile, Annuler / Valider, abandon confirmé, croix = Annuler', () => {
    const src = lire('FicheSyndic.tsx');
    expect(src.indexOf('className="fsy-corps"')).toBeLessThan(src.indexOf('className="fsy-pied"'));
    expect(src).toContain('.fsy-corps{flex:1 1 auto;min-height:0;overflow-y:auto;');
    expect(src).toContain('.fsy-pied{flex:0 0 auto;');
    expect(src).toContain('Abandonner les modifications ?');
    expect(src).toContain('aria-label="Annuler et fermer" onClick={annuler}');
    expect(src).toContain("{envoi ? 'Enregistrement…' : 'Valider'}");
  });

  it('la fiche est COMPACTE : aucune base flex sur un champ hors d\'une rangée (elle devenait une hauteur)', () => {
    const src = lire('FicheSyndic.tsx');
    const regle = src.slice(src.indexOf('.fsy-champ{'), src.indexOf('}', src.indexOf('.fsy-champ{')));
    expect(regle).not.toMatch(/flex:/);
    expect(src).toContain('.fsy-duo > .fsy-champ{flex:1 1 11rem}');
  });

  it('contacts repliés, « Valider ce contact », « Modifier » ; second standard ; liste des biens ; suppression confirmée', () => {
    const src = lire('FicheSyndic.tsx');
    // LOT FICHE-SYNDIC-CONTACTS-TROIS-ETATS — CE QU'IL DISAIT AVANT : 'Valider ce contact' (devenu « Valider » du contact).
    // 🔴 (Arno, 28/11/2026, 14h00, point 3) CE QU'IL DISAIT AVANT : aucun « >Retirer ce contact< » dans la source (le lien du bloc « Nouveau contact »
    //    avait disparu, accord d'Arno). Le mot revient, mais seulement comme nouveau nom de « Supprimer ce contact » d'un contact ENREGISTRÉ : le bloc
    //    « Nouveau contact » n'en a toujours pas (épreuve d'écran « NOUVEAU CONTACT : … sans « Retirer ce contact » », FicheSyndic.test.tsx).
    expect(src.match(/>\s*Retirer ce contact\s*</g) ?? []).toHaveLength(2);
    // LOT SYNDIC-CATALOGUE-DANS-NOUVEAU-CONTACT — CE QU'IL DISAIT AVANT : 'Catalogue des contacts', 'Autres contacts du
    // cabinet', 'Contacts pour cet immeuble'. Le titre redevient « Autres contacts » ; le reste passe dans le « Catalogue ».
    // (LOT SYNDIC-CATALOGUE-ANNULER-ET-TITRE : « Catalogue des contacts DU SYNDIC » est le nouveau titre du bloc
    //  Catalogue, voulu par Arno ; seul l'ancien titre de SECTION, exact, reste interdit.)
    expect(src).not.toMatch(/>\s*(Catalogue des contacts\s*<|Contacts pour cet immeuble|Autres contacts du cabinet)/);
    expect(src).toContain('Catalogue des contacts du syndic');
    // LOT SYNDIC-MODALE-DEUX-BLOCS — « Autres contacts » devient « Contacts de cet immeuble » / « Contacts du cabinet ».
    // (Arno, 28/11/2026, 14h00, point 3) CE QU'IL DISAIT AVANT : 'Supprimer ce contact' — renommé « Retirer ce contact »
    for (const mot of ['Retirer ce contact', 'Nouveau contact', '+ Ajouter un contact', 'Contacts de cette copropriété', 'Contacts du syndic', 'Ajouter un contact syndic à cette copropriété',
      'Gérer ce syndic', 'Coordonnées et contacts du syndic', 'Syndic de l’immeuble · ', 'Catalogue',
      'Ajouter à cette copropriété', 'Déjà rattaché à :', 'Immeubles suivis', 'Tous les immeubles', '+ Affecter un contact', 'Créer un nouveau contact', 'commun', 'Ajouter un second numéro de standard',
      // LOT SYNDIC-BLOC-PORTEFEUILLE — CE QU'IL DISAIT AVANT : 'Biens qui recevront ce syndic', 'déjà rattachée à',
      // 'Oui, la prendre' (le champ d'ajout d'une copropriété, retiré, et la liste remplacée par les lots du portefeuille).
      // LOT SYNDIC-LOTS-DEUX-LIGNES-ET-PASTILLE — CE QU'IL DISAIT AVANT : 'au Valider', 'propriétaire non renseigné'.
      'Lots du portefeuille liés à ce syndic', 'en attente de validation', 'Ce lot recevra ce syndic quand vous cliquerez sur Valider',
      'Propriétaire non renseigné', "'Propriétaires' : 'Propriétaire'", 'Supprimer ce syndic pour cause de fermeture définitive', 'Oui, supprimer définitivement', // LOT SYNDIC-BOUTONS-DETACHER-ET-FERMETURE — avant : 'Supprimer ce syndic', 'Oui, supprimer ce syndic'
      // LOT SYNDIC-BOUTONS-DETACHER-ET-FERMETURE — avant : 'perdra ce syndic' (la liste des biens de l'ancienne confirmation).
      'Cette action ne peut pas être annulée depuis l’application', 'Rattacher cet immeuble à ce syndic', 'Créer un nouveau syndic', 'Retirer ? Le lien passe en historique.']) {
      expect(src).toContain(mot);
    }
    // LOT SYNDIC-ADRESSE-AUTOCOMPLETE-ET-CASSE-NOMS — CE QU'IL DISAIT AVANT : la fiche appelait la BAN locale seule et
    // jamais l'API en ligne. Arno demande la source des fiches (API Adresse), la BAN locale en repli : `chercherAdresses`.
    expect(src).toContain('chercher={sourceAdressesSyndic}'); // 🔴 (lot 7a) par le composant unique
  });
});

describe('LOT CONTACTS-DOUBLON-EMAIL-TEL-AVERTISSEMENT — la normalisation et les phrases (pur)', () => {
  it('téléphone : réduit à ses chiffres, +33 / 0033 ramenés au 0 ; e-mail : minuscules sans espaces', async () => {
    const { cleTelephone, cleCoordonnee } = await import('./syndics');
    expect(['07 60 20 10 10', '0760201010', '+33 7 60 20 10 10', '0033 7 60 20 10 10', '07.60.20.10.10'].map(cleTelephone)).toEqual(Array(5).fill('0760201010'));
    expect(cleCoordonnee('email', ' Arnaud.Jorel@Gmail.com ')).toBe('arnaud.jorel@gmail.com');
    expect(cleTelephone('')).toBe('');
  });
  it('les phrases : « déjà utilisée par … (déjà rattaché à cette copropriété) », une ligne par porteur s’ils sont plusieurs', async () => {
    const { quiPorte, lignesDoublonCoordonnee } = await import('./syndics');
    const arnaud = { genre: 'syndic' as const, contactId: 1, civilite: 'M.' as const, prenom: 'Arnaud', nom: 'Jorel', titre: 'Responsable de copropriété',
      syndicId: 2, syndicNom: 'TEST ARNAUD', syndicVille: 'Asnieres Sur Seine', coproprietes: ['15 rue carle hebert'] };
    expect(lignesDoublonCoordonnee('email', 'arnaud.jorel@gmail.com', [quiPorte(arnaud, '15 rue carle hebert')])).toEqual([
      'L’adresse e-mail arnaud.jorel@gmail.com est déjà utilisée par M. Arnaud JOREL · Responsable de copropriété · TEST ARNAUD / Asnieres Sur Seine (déjà rattaché à cette copropriété).']);
    expect(lignesDoublonCoordonnee('telephone', '0760201010', [quiPorte({ ...arnaud, prenom: 'Mathis', nom: 'Bercier', titre: 'Service comptabilité' })])).toEqual([
      'Le numéro 07 60 20 10 10 est déjà utilisé par M. Mathis BERCIER · Service comptabilité · TEST ARNAUD / Asnieres Sur Seine.']);
    expect(lignesDoublonCoordonnee('telephone', '0760201010', ['A', 'B'])).toEqual(['Le numéro 07 60 20 10 10 est déjà utilisé par :', 'A', 'B']);
    expect(quiPorte({ genre: 'immeuble', contactId: 5, civilite: null, prenom: 'Paul', nom: 'Loge', categorie: 'Gardien', immeubleCle: 'x', immeubleAdresse: '12 rue X, 92400 Courbevoie' }))
      .toBe('Paul LOGE · Gardien · 12 rue X, 92400 Courbevoie');
  });
  it('MIGRATION 334 : seul l’index d’unicité de la 327 est retiré ; aucune donnée touchée', () => {
    const sql = norm(readFileSync(join(__dirname, '../../../db/migrations/334_gestion_syndic_email_non_unique.sql'), 'utf8')
      .split('\n').filter((l) => !l.startsWith('--')).join('\n')).trim();
    expect(sql).toBe('DROP INDEX IF EXISTS gestion_syndic_coordonnee_email_unique;');
  });
});

describe('LOT COPRO-PLUSIEURS-ADRESSES — pur', () => {
  const lot = (id: number, numero: string) => ({ id, numero, adresse: null, commune: null });
  it('validation : adresses secondaires dédoublonnées, jamais la principale ; une adresse sur deux copropriétés de la saisie : refus', async () => {
    const v = validerSyndic({ ...ADR, nom: 'S', immeubles: [{ libelle: '12 rue X', adresses: [{ libelle: '3 av Y', codePostal: '92400', commune: 'Courbevoie' },
      { libelle: '3 AV Y' }, { libelle: '12 rue x' }, { libelle: ' ' }] }, { libelle: '8 rue Z' }] });
    expect(v.ok && v.syndic.immeubles).toEqual([
      { libelle: '12 rue X', codePostal: '', commune: '', adresses: [{ libelle: '3 av Y', codePostal: '92400', commune: 'Courbevoie' }] },
      { libelle: '8 rue Z', codePostal: '', commune: '' }]);
    expect(validerSyndic({ ...ADR, nom: 'S', immeubles: [{ libelle: '12 rue X', adresses: [{ libelle: '8 rue Z' }] }, { libelle: '8 rue Z' }] }))
      .toEqual({ ok: false, motif: '8 rue Z figure deux fois dans les copropriétés de ce syndic.' });
  });
  it('conflitAdresse : copropriété d’un autre syndic, adresse d’une autre copropriété, déjà ici ; libre ⇒ null', async () => {
    const { conflitAdresse } = await import('./syndics');
    const connus: ImmeubleConnu[] = [
      { cle: '5 rue prise', libelle: '5 rue Prise', codePostal: null, commune: null, lots: [], syndic: { id: 7, nom: 'AUTRE', ville: 'Lyon' } },
      { cle: '7 rue sec', libelle: '7 rue Sec', codePostal: null, commune: null, lots: [], syndic: null,
        principale: { cle: '1 rue autre', libelle: '1 rue Autre', codePostal: '92400', commune: 'Courbevoie' } },
      { cle: '9 rue libre', libelle: '9 rue Libre', codePostal: null, commune: null, lots: [], syndic: null },
    ];
    const ims = [{ libelle: '12 rue X', codePostal: '', commune: '', adresses: [{ libelle: '3 av Y', codePostal: '', commune: '' }] }, im('8 rue Z')];
    const a = (libelle: string) => ({ libelle, codePostal: '92400', commune: 'Courbevoie' });
    expect(conflitAdresse(a('5 rue Prise'), '12 rue x', ims, connus)).toBe('5 rue Prise, 92400 Courbevoie est déjà la copropriété rattachée à AUTRE / Lyon.');
    expect(conflitAdresse(a('7 rue Sec'), '12 rue x', ims, connus)).toBe('7 rue Sec, 92400 Courbevoie est déjà une adresse de la copropriété 1 rue Autre, 92400 Courbevoie.');
    expect(conflitAdresse(a('3 av Y'), '12 rue x', ims, connus)).toBe('3 av Y, 92400 Courbevoie est déjà une adresse de cette copropriété.');
    expect(conflitAdresse(a('8 rue Z'), '12 rue x', ims, connus)).toBe('8 rue Z, 92400 Courbevoie figure déjà dans les copropriétés de ce syndic.');
    expect(conflitAdresse(a('9 rue Libre'), '12 rue x', ims, connus)).toBeNull();
  });
  it('lotsDuPortefeuille : un groupe par copropriété, lots de TOUTES ses adresses, adresses dans l’en-tête ; une adresse non enregistrée ⇒ « en attente »', () => {
    const connus: ImmeubleConnu[] = [
      { cle: '12 rue x', libelle: '12 rue X', codePostal: '92400', commune: 'Courbevoie', lots: [lot(1, '101')], syndic: null },
      { cle: '3 av y', libelle: '3 av Y', codePostal: '92400', commune: 'Courbevoie', lots: [lot(3, '301')], syndic: null },
      { cle: '9 bd w', libelle: '9 bd W', codePostal: '92400', commune: 'Courbevoie', lots: [lot(9, '901')], syndic: null },
    ];
    const g = lotsDuPortefeuille([{ libelle: '12 rue X', codePostal: '', commune: '', adresses: [{ libelle: '3 av Y', codePostal: '', commune: '' }, { libelle: '9 bd W', codePostal: '', commune: '' }] }],
      connus, '12 rue x', new Set(['12 rue x', '3 av y']));
    expect(g).toHaveLength(1);
    expect(g[0].adresse).toBe('12 rue X, 92400 Courbevoie · 3 av Y, 92400 Courbevoie · 9 bd W, 92400 Courbevoie');
    expect(g[0].lots.map((l) => [l.numero, l.aValider])).toEqual([['101', false], ['301', false], ['901', true]]);
  });
});

describe('LOT COPRO-PLUSIEURS-ADRESSES — serveur', () => {
  beforeEach(() => { appels.length = 0; reponses = []; });
  it('conflit AVANT écriture : adresse déjà la copropriété d’un autre syndic, ou l’adresse d’une autre copropriété', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_copropriete c JOIN gestion_copropriete_syndic cs ON cs.copropriete_id = c.id AND cs.fin IS NULL')
        ? { rows: [{ cle: '5 rue prise', syndic_nom: 'AUTRE', syndic_ville: 'Lyon' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_copropriete_adresse a JOIN gestion_copropriete c') && sql.includes('a.cle_immeuble = ANY')
        ? { rows: [{ cle: '7 rue sec', copro_cle: '1 rue autre', copro_libelle: '1 rue Autre', code_postal: '92400', commune: 'Courbevoie' }] } : undefined),
    ];
    for (const [adresse, motif] of [
      ['5 rue Prise', '5 rue Prise, 92400 Courbevoie est déjà la copropriété rattachée à AUTRE / Lyon.'],
      ['7 rue Sec', '7 rue Sec, 92400 Courbevoie est déjà une adresse de la copropriété 1 rue Autre, 92400 Courbevoie.'],
    ]) {
      appels.length = 0;
      const v = validerSyndic({ ...ADR, nom: 'Cab', immeubles: [{ libelle: '12 rue X', adresses: [{ libelle: adresse, codePostal: '92400', commune: 'Courbevoie' }] }] });
      if (!v.ok) throw new Error(v.motif);
      expect(await enregistrerSyndic(11, v.syndic, auteur)).toEqual({ ok: false, motif });
      expect(appels.filter((a) => /^\s*(INSERT|UPDATE)/i.test(a.sql))).toEqual([]);
    }
  });

  it('synchronisation : les nouvelles adresses ajoutées (qui, quand), les absentes RETIRÉES (historisées) ; `adresses` absent ⇒ on n’y touche pas', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('SELECT id::text FROM gestion_copropriete WHERE cle_immeuble = $1') ? { rows: [{ id: '77' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_copropriete_adresse WHERE copropriete_id = $1 AND retire_le IS NULL FOR UPDATE')
        ? { rows: [{ id: '5', cle: '3 av y' }, { id: '6', cle: '4 av y' }] } : undefined),
    ];
    const v = validerSyndic({ ...ADR, nom: 'Cab', immeubles: [{ libelle: '12 rue X', adresses: [{ libelle: '3 av Y' }, { libelle: '9 bd W', codePostal: '92400', commune: 'Courbevoie' }] }] });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(11, v.syndic, auteur);
    expect(appels.find((a) => a.sql.includes('UPDATE gestion_copropriete_adresse SET retire_le = now()'))?.params).toEqual([['6'], 'arno']);
    expect(appels.filter((a) => a.sql.includes('INSERT INTO gestion_copropriete_adresse')).map((a) => a.params))
      .toEqual([['77', '9 bd w', '9 bd W', '92400', 'Courbevoie', 7, 'arno']]);
    expect(appels.some((a) => /\bDELETE\b/i.test(a.sql) || a.sql.includes('gestion_journal'))).toBe(false);
    appels.length = 0;
    const w = validerSyndic({ ...ADR, nom: 'Cab', immeubles: [{ libelle: '12 rue X' }] });
    if (!w.ok) throw new Error(w.motif);
    await enregistrerSyndic(11, w.syndic, auteur);
    expect(appels.some((a) => a.sql.includes('gestion_copropriete_adresse') && /^\s*(INSERT|UPDATE)/i.test(a.sql))).toBe(false);
  });

  it('immeublesConnus : une adresse secondaire a le syndic de SA copropriété et la dit ; la copropriété liste ses adresses', async () => {
    const { immeublesConnus } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_annuaire_lot lo') ? { rows: [
        { id: '301', numero: '301', immeuble: '3 av Y', adresse: '3 av Y', commune: 'COURBEVOIE', code_postal: '92400', proprietaires: null },
      ] } : undefined),
      (sql) => (sql.includes('LEFT JOIN gestion_copropriete_syndic cs') ? { rows: [
        { cle: '12 rue x', libelle: '12 rue X', code_postal: '92400', commune: 'Courbevoie', syndic_id: '11', syndic_nom: 'Cab', syndic_ville: 'Paris' },
      ] } : undefined),
      (sql) => (sql.includes('FROM gestion_copropriete_adresse a JOIN gestion_copropriete c ON c.id = a.copropriete_id') && sql.includes('ORDER BY a.id')
        ? { rows: [{ id: '5', cle: '3 av y', libelle: '3 av Y', code_postal: '92400', commune: 'Courbevoie', copro_id: '77', copro_cle: '12 rue x' }] } : undefined),
    ];
    const l = await immeublesConnus();
    const sec = l.find((x) => x.cle === '3 av y');
    expect(sec).toMatchObject({ syndic: { id: 11, nom: 'Cab', ville: 'Paris' }, principale: { cle: '12 rue x', libelle: '12 rue X' } });
    expect(sec?.lots.map((x) => x.numero)).toEqual(['301']);
    expect(l.find((x) => x.cle === '12 rue x')?.secondaires).toEqual([{ cle: '3 av y', libelle: '3 av Y', codePostal: '92400', commune: 'Courbevoie' }]);
  });

  it('la fiche : la copropriété porte ses adresses secondaires, et ses lots comprennent les leurs', async () => {
    const { ficheSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL') ? { rows: [{ id: '11', nom: 'S', cree_le: '', cree_par_libelle: 'x' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_annuaire_lot lo') ? { rows: [
        { id: '101', numero: '101', immeuble: '12 rue X', adresse: '12 rue X', commune: 'COURBEVOIE', code_postal: '92400', proprietaires: null },
        { id: '301', numero: '301', immeuble: '3 av Y', adresse: '3 av Y', commune: 'COURBEVOIE', code_postal: '92400', proprietaires: null },
      ] } : undefined),
      (sql) => (sql.includes('FROM gestion_copropriete_syndic cs JOIN gestion_copropriete c ON c.id = cs.copropriete_id') && sql.includes('cs.fin_motif')
        ? { rows: [{ id: '77', cle: '12 rue x', libelle: '12 rue X', code_postal: '92400', commune: 'Courbevoie', debut: '2026-10-10', fin: null, fin_motif: null }] } : undefined),
      (sql) => (sql.includes('FROM gestion_copropriete_adresse a JOIN gestion_copropriete c ON c.id = a.copropriete_id') && sql.includes('ORDER BY a.id')
        ? { rows: [{ id: '5', cle: '3 av y', libelle: '3 av Y', code_postal: null, commune: null, copro_id: '77', copro_cle: '12 rue x' }] } : undefined),
    ];
    const f = await ficheSyndic(11);
    expect(f?.coproprietes[0].adresses).toEqual([{ cle: '3 av y', libelle: '3 av Y', codePostal: '92400', commune: 'Courbevoie' }]);
    expect(f?.coproprietes[0].lots.map((l) => l.numero)).toEqual(['101', '301']);
    expect(versFormulaire(f as FicheSyndic).immeubles[0].adresses).toEqual([{ libelle: '3 av Y', codePostal: '92400', commune: 'Courbevoie' }]);
  });

  it('« Supprimer ce syndic de cette résidence » : les lots de TOUTES les adresses de la copropriété perdent le syndic (une ligne de journal chacun)', async () => {
    const { retirerDeLaCopropriete } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_annuaire_lot lo') ? { rows: [
        { id: '101', numero: '101', immeuble: '12 rue X', adresse: '12 rue X', commune: 'COURBEVOIE', code_postal: '92400', proprietaires: null },
        { id: '301', numero: '301', immeuble: '3 av Y', adresse: '3 av Y', commune: 'COURBEVOIE', code_postal: '92400', proprietaires: null },
      ] } : undefined),
      (sql) => (sql.includes('SELECT nom, ville FROM gestion_syndic WHERE id = $1') ? { rows: [{ nom: 'S', ville: null }] } : undefined),
      (sql) => (sql.includes('FOR UPDATE OF cs') ? { rows: [{ lien_id: '31', copro_id: '77', libelle: '12 rue X', code_postal: '92400', commune: 'Courbevoie' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_copropriete_adresse a JOIN gestion_copropriete c ON c.id = a.copropriete_id') && sql.includes('ORDER BY a.id')
        ? { rows: [{ id: '5', cle: '3 av y', libelle: '3 av Y', code_postal: null, commune: null, copro_id: '77', copro_cle: '12 rue x' }] } : undefined),
    ];
    expect(await retirerDeLaCopropriete(11, '12 rue X', auteur)).toEqual({ ok: true, lots: 2 });
    expect(appels.filter((a) => a.sql.includes('INSERT INTO gestion_journal')).map((a) => a.params[0])).toEqual([101, 301]);
    // les adresses secondaires appartiennent à la COPROPRIÉTÉ : le retrait du syndic ne les retire pas
    expect(appels.some((a) => a.sql.includes('UPDATE gestion_copropriete_adresse'))).toBe(false);
  });

  it('MIGRATION 335 : une table d’AJOUT, une adresse en cours n’appartient qu’à une copropriété ; retrait historisé ; aucune donnée réécrite', () => {
    const sql = norm(readFileSync(join(__dirname, '../../../db/migrations/335_gestion_copropriete_adresses.sql'), 'utf8')
      .split('\n').filter((l) => !l.startsWith('--')).join('\n'));
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS gestion_copropriete_adresse (');
    expect(sql).toContain('copropriete_id bigint NOT NULL REFERENCES gestion_copropriete(id)');
    expect(sql).toContain('ON gestion_copropriete_adresse (cle_immeuble) WHERE retire_le IS NULL');
    expect(sql).not.toMatch(/\bUPDATE\b|\bDELETE\b|\bDROP\b|ALTER TABLE/i);
  });
});

describe('LOT COPRO-ADRESSES-SUGGEREES-PAR-PARCELLE — serveur', () => {
  beforeEach(() => { appels.length = 0; reponses = []; });
  it('adressesDeLaParcelle : point BAN, parcelle la plus proche (≤ 3 m, point INLINÉ dans le KNN), puis ses adresses — les entrées exclues, Paris en clair', async () => {
    const { adressesDeLaParcelle, TOLERANCE_PARCELLE_M } = await import('./parcelleRepo');
    expect(TOLERANCE_PARCELLE_M).toBe(3);
    reponses = [
      (sql) => (sql.includes('FROM c JOIN adresse_ban b ON b.numero = c.numero') ? { rows: [{ cle: '15 rue carle hebert', x: 1, y: 2 }, { cle: '10 avenue victoria', x: 3, y: 4 }] } : undefined),
      (sql) => (sql.includes('FROM parcelle') && sql.includes('ORDER BY geom <-> ST_SetSRID(ST_MakePoint($1, $2), 2154) LIMIT 1') ? { rows: [{ fid: 11, id: '92026000AH0371' }] } : undefined),
      (sql) => (sql.includes('CROSS JOIN LATERAL') ? { rows: [
        { numero: 17, suffixe: null, nom_voie: 'Rue Carle Hébert', nom_commune: 'Courbevoie', insee: '92026', fid: 11 },
        { numero: 15, suffixe: null, nom_voie: 'Rue Carle Hébert', nom_commune: 'Courbevoie', insee: '92026', fid: 11 },
        { numero: 6, suffixe: null, nom_voie: 'Rue Saint-Martin', nom_commune: 'Paris 4e Arrondissement', insee: '75104', fid: 11 },
      ] } : undefined),
    ];
    const r = await adressesDeLaParcelle([
      { libelle: '15 rue Carle Hebert', codePostal: '92400', commune: 'Courbevoie' },
      { libelle: '10 avenue Victoria', codePostal: '75004', commune: 'Paris' },
      { libelle: 'rue sans numéro', codePostal: '92400', commune: 'Courbevoie' },
      { libelle: '3 rue sans commune', codePostal: '', commune: '' },
    ]);
    expect(r.parcelles).toEqual(['92026000AH0371']);
    expect(r.adresses).toEqual([
      { cle: '6 rue saint martin', libelle: '6 Rue Saint-Martin', codePostal: '75004', commune: 'Paris', parcelle: '92026000AH0371' },
      { cle: '17 rue carle hebert', libelle: '17 Rue Carle Hébert', codePostal: '75004', commune: 'Courbevoie', parcelle: '92026000AH0371' },
    ].sort((x, y) => x.libelle.localeCompare(y.libelle, 'fr', { numeric: true })));
    const points = appels.find((x) => x.sql.includes('FROM c JOIN adresse_ban b'));
    expect(points?.params.slice(0, 2)).toEqual([['15 rue carle hebert', '10 avenue victoria'], [15, 10]]);
    expect(appels.filter((x) => x.sql.includes('ORDER BY geom <-> ST_SetSRID(ST_MakePoint($1, $2), 2154)')).map((x) => x.params)).toEqual([[1, 2, 3], [3, 4, 3]]);
    expect(norm(appels.find((x) => x.sql.includes('CROSS JOIN LATERAL'))?.sql ?? '')).toContain('WHERE p.fid = ANY($1::int[]) AND plus_proche.fid = p.fid');
    expect(appels.some((x) => /^\s*(INSERT|UPDATE|DELETE)/i.test(x.sql))).toBe(false);
  });

  it('rien d’identifiable (aucune adresse exploitable, ou aucun point) : aucune proposition, aucune requête spatiale', async () => {
    const { adressesDeLaParcelle } = await import('./parcelleRepo');
    expect(await adressesDeLaParcelle([{ libelle: 'sans numéro', codePostal: '', commune: '' }])).toEqual({ parcelles: [], adresses: [] });
    expect(appels).toEqual([]);
    reponses = [(sql) => (sql.includes('FROM c JOIN adresse_ban b') ? { rows: [] } : undefined)];
    expect(await adressesDeLaParcelle([{ libelle: '1 rue X', codePostal: '92400', commune: 'Courbevoie' }])).toEqual({ parcelles: [], adresses: [] });
    expect(appels.some((x) => x.sql.includes('FROM parcelle'))).toBe(false);
  });

  it('RETRAIT d’une adresse secondaire : une ligne de journal PAR LOT de cette adresse (comme « Supprimer ce syndic de cette résidence »)', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('SELECT id::text FROM gestion_copropriete WHERE cle_immeuble = $1') ? { rows: [{ id: '77' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_copropriete_adresse WHERE copropriete_id = $1 AND retire_le IS NULL FOR UPDATE') ? { rows: [{ id: '5', cle: '3 av y' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_annuaire_lot lo') ? { rows: [
        { id: '301', numero: '301', immeuble: '3 av Y', adresse: '3 av Y', commune: 'COURBEVOIE', code_postal: '92400', proprietaires: null },
        { id: '302', numero: '302', immeuble: '3 av Y', adresse: '3 av Y', commune: 'COURBEVOIE', code_postal: '92400', proprietaires: null },
        { id: '101', numero: '101', immeuble: '12 rue X', adresse: '12 rue X', commune: 'COURBEVOIE', code_postal: '92400', proprietaires: null },
      ] } : undefined),
    ];
    const v = validerSyndic({ ...ADR, nom: 'Cab', ville: 'Paris', immeubles: [{ libelle: '12 rue X', codePostal: '92400', commune: 'Courbevoie', adresses: [] }] });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(11, v.syndic, auteur);
    const j = appels.filter((x) => x.sql.includes('INSERT INTO gestion_journal'));
    expect(j.map((x) => x.params)).toEqual([301, 302].map((id) => [id, 'Cab / Paris',
      'Syndic Cab / Paris retiré de l’adresse 3 av Y, 92400 Courbevoie (retirée de la copropriété 12 rue X, 92400 Courbevoie)', 7, 'arno']));
    expect(norm(j[0].sql)).toContain("VALUES ('annuaire_lot', $1, 'syndic_retire', $2, $3, $4, $5)");
  });
});

describe('LOT COPRO-PARCELLE-ALERTE-UNIQUE-ET-CONFLIT-SYNDICS — serveur', () => {
  beforeEach(() => { appels.length = 0; reponses = []; });
  it('la saisie : copropriétés alertées (clés) et conflits confirmés (immeuble, autre adresse, parcelle)', () => {
    const v = validerSyndic({ ...ADR, nom: 'S', alerteParcelle: ['37 Avenue Marceau', ' '],
      conflitsParcelle: [{ immeuble: '37 avenue Marceau', autre: '80 rue de Normandie', parcelle: '92026000AB0001' }, { immeuble: '', autre: 'x' }, 'n’importe quoi'] });
    expect(v.ok && v.syndic.alerteParcelle).toEqual(['37 avenue marceau']);
    expect(v.ok && v.syndic.conflitsParcelle).toEqual([{ immeuble: '37 avenue Marceau', autre: '80 rue de Normandie', parcelle: '92026000AB0001' }]);
    const w = validerSyndic({ ...ADR, nom: 'S' });
    expect(w.ok && ('alerteParcelle' in w.syndic || 'conflitsParcelle' in w.syndic)).toBe(false);
  });

  it('à l’enregistrement : l’alerte est marquée (une fois) ; 🔴 (16/11/2026) un conflit n’est noté que si le SERVEUR le trouve (règle commune)', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL FOR UPDATE') ? { rows: [{ id: '11' }] } : undefined),
      (sql) => (sql.includes('SELECT id::text FROM gestion_copropriete WHERE cle_immeuble = $1') ? { rows: [{ id: '41' }] } : undefined),
      (sql) => (sql.includes('cs.syndic_id::text AS syndic FROM gestion_copropriete c') ? { rows: [{ id: '42', syndic: '70' }] } : undefined),
    ];
    const v = validerSyndic({ ...ADR, nom: 'S', immeubles: [{ libelle: '37 avenue Marceau' }], alerteParcelle: ['37 avenue Marceau'],
      conflitsParcelle: [{ immeuble: '37 avenue Marceau', autre: '80 rue de Normandie', parcelle: 'P1' }] });
    if (!v.ok) throw new Error(v.motif);
    await enregistrerSyndic(11, v.syndic, auteur);
    expect(appels.find((a) => a.sql.includes('SET alerte_parcelle_le = now()'))?.params).toEqual([['37 avenue marceau'], 'arno']);
    expect(norm(appels.find((a) => a.sql.includes('SET alerte_parcelle_le = now()'))?.sql ?? '')).toContain('AND alerte_parcelle_le IS NULL');
    // CE QU'IL Y AVAIT : le conflit envoyé par l'écran était noté tel quel. Désormais le serveur le RECALCULE (`conflitParcelleRepo`, la même
    // règle que la fiche copropriété) : ici la base simulée n'a aucune parcelle, donc aucun conflit — rien n'est noté. La note d'un conflit
    // réel, confirmé, et le refus sans confirmation : conflitParcelleSyndic.test.ts.
    expect(appels.some((a) => a.sql.includes('INSERT INTO gestion_copropriete_conflit'))).toBe(false);
  });

  it('les conflits EN COURS : non vérifiés, les deux syndics d’alors toujours en place, adresses non regroupées', async () => {
    const { conflitsEnCours } = await import('./syndicRepo');
    reponses = [(sql) => (sql.includes('FROM gestion_copropriete_conflit k') ? { rows: [
      { id: '5', parcelle: 'P1', cle_a: '37 avenue marceau', lib_a: '37 avenue Marceau', cp_a: '92400', com_a: 'Courbevoie', sa: '72', nom_a: 'NEUF', ville_a: null,
        cle_b: '80 rue de normandie', lib_b: '80 rue de Normandie', cp_b: '92400', com_b: 'Courbevoie', sb: '70', nom_b: 'TEST ARNAUD', ville_b: 'Asnieres Sur Seine' },
    ] } : undefined)];
    expect(await conflitsEnCours()).toEqual([{ id: 5, parcelle: 'P1', coproprietes: [
      { cle: '37 avenue marceau', adresse: '37 avenue Marceau, 92400 Courbevoie', syndic: { id: 72, nom: 'NEUF', ville: null } },
      { cle: '80 rue de normandie', adresse: '80 rue de Normandie, 92400 Courbevoie', syndic: { id: 70, nom: 'TEST ARNAUD', ville: 'Asnieres Sur Seine' } }] }]);
    const sql = norm(appels[0].sql);
    expect(sql).toContain('la.copropriete_id = ca.id AND la.fin IS NULL AND la.syndic_id = k.syndic_a'); // un syndic change ⇒ éteint
    expect(sql).toContain('lb.copropriete_id = cb.id AND lb.fin IS NULL AND lb.syndic_id = k.syndic_b');
    expect(sql).toContain('WHERE k.verifie_le IS NULL AND k.syndic_a <> k.syndic_b');
    expect(sql).toContain('AND NOT EXISTS (SELECT 1 FROM gestion_copropriete_adresse x WHERE x.retire_le IS NULL'); // regroupées ⇒ éteint
  });

  it('« Vérifié, pas d’erreur » : marqué vérifié (qui, quand), jamais effacé ; déjà vérifié ⇒ refus', async () => {
    const { verifierConflit } = await import('./syndicRepo');
    reponses = [(sql) => (sql.includes('UPDATE gestion_copropriete_conflit SET verifie_le') ? { rows: [], rowCount: 1 } as never : undefined)];
    expect(await verifierConflit(5, auteur)).toEqual({ ok: true });
    expect(appels[0].params).toEqual([5, 7, 'arno']);
    expect(norm(appels[0].sql)).toContain('WHERE id = $1 AND verifie_le IS NULL');
    reponses = [];
    expect(await verifierConflit(5, auteur)).toEqual({ ok: false, motif: 'Ce conflit n’existe pas ou a déjà été vérifié.' });
    expect(appels.some((a) => /\bDELETE\b/i.test(a.sql))).toBe(false);
  });

  it('immeublesConnus : l’alerte déjà montrée et les conflits suivent la copropriété — sur son adresse principale ET ses secondaires', async () => {
    const { immeublesConnus } = await import('./syndicRepo');
    reponses = [
      (sql) => (sql.includes('LEFT JOIN gestion_copropriete_syndic cs') ? { rows: [
        { cle: '80 rue de normandie', libelle: '80 rue de Normandie', code_postal: '92400', commune: 'Courbevoie', syndic_id: '70', syndic_nom: 'A', syndic_ville: null, alerte_parcelle: true },
      ] } : undefined),
      (sql) => (sql.includes('FROM gestion_copropriete_adresse a JOIN gestion_copropriete c ON c.id = a.copropriete_id') && sql.includes('ORDER BY a.id')
        ? { rows: [{ id: '1', cle: '74 rue de normandie', libelle: '74 rue de Normandie', code_postal: null, commune: null, copro_id: '8', copro_cle: '80 rue de normandie' }] } : undefined),
      (sql) => (sql.includes('FROM gestion_copropriete_conflit k') ? { rows: [
        { id: '5', parcelle: 'P', cle_a: '80 rue de normandie', lib_a: '80 rue de Normandie', cp_a: null, com_a: null, sa: '70', nom_a: 'A', ville_a: null,
          cle_b: '1 rue x', lib_b: '1 rue X', cp_b: null, com_b: null, sb: '71', nom_b: 'B', ville_b: null },
      ] } : undefined),
    ];
    const l = await immeublesConnus();
    for (const k of ['80 rue de normandie', '74 rue de normandie']) {
      const e = l.find((x) => x.cle === k);
      expect(e?.alerteParcelle).toBe(true);
      expect(e?.conflits?.map((c) => c.id)).toEqual([5]);
    }
  });

  it('MIGRATION 336 : colonnes d’AJOUT, seule écriture = les copropriétés existantes qui ont déjà des propositions (auteur « migration ») ; table des conflits', () => {
    const sql = norm(readFileSync(join(__dirname, '../../../db/migrations/336_gestion_copropriete_alerte_et_conflits_parcelle.sql'), 'utf8')
      .split('\n').filter((l) => !l.startsWith('--')).join('\n'));
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS alerte_parcelle_le timestamptz');
    expect(sql).toContain("UPDATE gestion_copropriete c SET alerte_parcelle_le = now(), alerte_parcelle_par_libelle = 'migration' FROM avec_propositions x WHERE c.id = x.copro AND c.alerte_parcelle_le IS NULL");
    expect(sql.match(/\bUPDATE\b/g)).toHaveLength(1);
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS gestion_copropriete_conflit (');
    expect(sql).toContain('ST_DWithin(q.geom, pts.geom, 3)'); // même règle que l'application
    expect(sql).not.toMatch(/\bDELETE\b|\bDROP\b/i);
  });
});

describe('LOT SYNDIC-FERMETURE-ALERTE-MISE-EN-FORME — le détail de la fermeture (pur)', () => {
  // CE QU'IL DISAIT AVANT (LOT SYNDIC-BOUTONS-DETACHER-ET-FERMETURE) : `texteFermeture`, trois phrases aux seuls chiffres.
  const copro = (id: number, libelle: string, lots: number[], adresses = 0) => ({ id, cle: libelle.toLowerCase(), libelle, codePostal: '92400',
    commune: 'Courbevoie', debut: '2026-10-10', lots: lots.map((l) => ({ id: l, numero: String(l), adresse: libelle, commune: 'Courbevoie' })),
    adresses: Array.from({ length: adresses }, (_, i) => ({ cle: `${i} b`, libelle: `${i} b`, codePostal: '92400', commune: 'Courbevoie' })) });
  const contact = (id: number, civilite: 'M.' | 'Mme' | null, prenom: string | null, nom: string | null, titre: string | null) => ({
    id, civilite, prenom, nom, titre, coordonnees: [], tousImmeubles: false, immeubles: [] });

  it('une ligne par copropriété avec ses lots et ses adresses secondaires ; une par contact ; les lots comptés une fois', async () => {
    const { resumeFermeture } = await import('./syndics');
    expect(resumeFermeture({ nom: 'TEST ARNAUD', ville: 'Asnieres Sur Seine',
      coproprietes: [copro(1, '25 rue Edith Cavell', [10]), copro(2, '3 av Y', [11, 12, 13], 2), copro(3, '9 rue Z', [], 1)],
      contacts: [contact(1, 'M.', 'Augustin', 'Jorel', 'Responsable de copropriété'), contact(2, null, null, null, 'Service comptabilité'),
        contact(3, 'Mme', 'Léa', 'Durand', null), contact(4, null, null, null, null)] })).toEqual({
      titre: 'Fermeture définitive du syndic :', syndic: 'TEST ARNAUD / Asnieres Sur Seine',
      coproprietes: [
        { adresse: '25 rue Edith Cavell, 92400 Courbevoie', lots: '1 lot du portefeuille', secondaires: null },
        { adresse: '3 av Y, 92400 Courbevoie', lots: '3 lots du portefeuille', secondaires: '+ 2 adresses' },
        { adresse: '9 rue Z, 92400 Courbevoie', lots: 'aucun lot du portefeuille', secondaires: '+ 1 adresse' },
      ],
      phraseLots: 'Les 4 lots concernés n’auront plus de syndic.',
      contacts: ['M. Augustin JOREL · Responsable de copropriété', 'Service comptabilité', 'Mme Léa DURAND', 'Contact sans nom'],
    });
  });

  it('singulier et vide', async () => {
    const { resumeFermeture } = await import('./syndics');
    expect(resumeFermeture({ nom: 'S', ville: null, coproprietes: [copro(1, 'A', [5])], contacts: [] }).phraseLots).toBe('Le lot concerné n’aura plus de syndic.');
    expect(resumeFermeture({ nom: 'S', ville: null, coproprietes: [], contacts: [] })).toEqual({
      titre: 'Fermeture définitive du syndic :', syndic: 'S', coproprietes: [], phraseLots: 'Aucun lot du portefeuille n’est concerné.', contacts: [] });
  });
});

describe('LOT SYNDIC-FERMETURE-TEXTE-ET-CONTACTS-LIBERES — les contacts supprimés, partis, retirés ou d’un syndic supprimé ne bloquent plus rien', () => {
  // Le parcours en base (transaction annulée, rien d'écrit) l'a prouvé de bout en bout ; ici, les EXCLUSIONS de chaque
  // requête de contrôle sont verrouillées par fragments sémantiques (jamais la forme exacte du SQL).
  beforeEach(() => { appels.length = 0; reponses = []; });
  const ns = (s: string): string => s.replace(/\s+/g, ' ');
  const requetes = (): string[] => appels.map((a) => ns(a.sql));
  const EXCLUSIONS_SYNDIC = ['c.retire_le IS NULL', 'c.parti_le IS NULL', 's.supprime_le IS NULL'];

  it('doublonsAilleurs : le contrôle du même Prénom + NOM et des e-mails écarte contacts retirés, partis, et syndics supprimés', async () => {
    const { doublonsAilleurs } = await import('./syndicRepo');
    await doublonsAilleurs(11, 'Jean', 'Dupont', ['j@d.fr'], ['0611223344']);
    const noms = requetes().find((s) => s.includes('FROM gestion_syndic_contact c JOIN gestion_syndic s')) as string;
    for (const f of EXCLUSIONS_SYNDIC) expect(noms).toContain(f);
    expect(noms).toContain('k.retire_le IS NULL');
  });

  it('doublonsAilleurs : les e-mails et téléphones des DEUX carnets écartent coordonnées retirées, contacts retirés ou partis, syndics supprimés, contacts retirés de l’immeuble', async () => {
    const { doublonsAilleurs } = await import('./syndicRepo');
    await doublonsAilleurs(11, '', '', ['j@d.fr'], ['0611223344']);
    const syndics = requetes().find((s) => s.includes('FROM gestion_syndic_coordonnee k JOIN gestion_syndic_contact ct')) as string;
    for (const f of ['k.retire_le IS NULL', 'ct.retire_le IS NULL', 'ct.parti_le IS NULL', 's.supprime_le IS NULL']) expect(syndics).toContain(f);
    const carnet = requetes().find((s) => s.includes('FROM gestion_copropriete_contact_coordonnee k JOIN gestion_copropriete_contact ct')) as string;
    for (const f of ['k.retire_le IS NULL', 'ct.retire_le IS NULL']) expect(carnet).toContain(f);
  });

  it('enregistrerSyndic : le contrôle serveur lit les mêmes coordonnées filtrées ; un contact qui part n’est pas un porteur', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    const { validerSyndic } = await import('./syndics');
    // Le contact 7 (même e-mail en base chez un autre syndic, encore actif) PART : rien à confirmer, l'enregistrement passe.
    reponses = [(sql) => (sql.includes('FROM gestion_syndic_coordonnee k JOIN gestion_syndic_contact ct') ? { rows: [
      { coord_id: '90', sorte: 'email', valeur: 'j@d.fr', contact_id: '50', civilite: null, prenom: 'Jean', nom: 'Dupont', titre: null,
        syndic_id: '9', syndic_nom: 'AUTRE', syndic_ville: null, copros: [] }] } : undefined),
    (sql) => (sql.includes('SELECT') && sql.includes('FROM gestion_syndic WHERE id') ? { rows: [{ id: '11', nom: 'S', ville: null }] } : undefined)];
    const v = validerSyndic({ nom: 'S', adresse: '1 rue A', codePostal: '92400', ville: 'Courbevoie',
      contacts: [{ id: 7, prenom: 'Jean', nom: 'Dupont', parti: true, coordonnees: [{ sorte: 'email', valeur: 'j@d.fr' }] }] });
    if (!v.ok) throw new Error(v.motif);
    const r = await enregistrerSyndic(11, v.syndic, { id: null, libelle: 'test' });
    expect('avertissement' in r ? r.avertissement : undefined).toBeUndefined();
    const lu = requetes().find((s) => s.includes('FROM gestion_syndic_coordonnee k JOIN gestion_syndic_contact ct')) as string;
    for (const f of ['ct.retire_le IS NULL', 'ct.parti_le IS NULL', 's.supprime_le IS NULL']) expect(lu).toContain(f);
  });

  it('un contact ACTIF déclenche toujours l’avertissement à l’enregistrement', async () => {
    const { enregistrerSyndic } = await import('./syndicRepo');
    const { validerSyndic } = await import('./syndics');
    reponses = [(sql) => (sql.includes('FROM gestion_syndic_coordonnee k JOIN gestion_syndic_contact ct') ? { rows: [
      { coord_id: '90', sorte: 'email', valeur: 'j@d.fr', contact_id: '50', civilite: null, prenom: 'Jean', nom: 'Dupont', titre: null,
        syndic_id: '9', syndic_nom: 'AUTRE', syndic_ville: null, copros: [] }] } : undefined)];
    const v = validerSyndic({ nom: 'S', adresse: '1 rue A', codePostal: '92400', ville: 'Courbevoie',
      contacts: [{ prenom: 'Jean', nom: 'Dupont', coordonnees: [{ sorte: 'email', valeur: 'j@d.fr' }] }] });
    if (!v.ok) throw new Error(v.motif);
    const r = await enregistrerSyndic(11, v.syndic, { id: null, libelle: 'test' });
    expect(r.ok).toBe(false);
    expect(r.ok ? [] : r.avertissement).toEqual(['L’adresse e-mail j@d.fr est déjà utilisée par Jean DUPONT · AUTRE.']);
  });
});
