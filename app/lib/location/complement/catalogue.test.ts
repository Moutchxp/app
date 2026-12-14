import { describe, expect, it } from 'vitest';
import { CATALOGUE, CLES_ENVOYABLES, descripteur, clesDemandables, manquesBien, manquesProprietaire, rubriquesParBloc, validerCommentaire, validerReponse } from './catalogue';

/** 🔴🔴 Arno (05/12/2026) — le catalogue des champs d'une demande de compléments : envoyables, complétude, validation stricte. */
const JOUR = '2026-12-05';

describe('catalogue — ce qui n’est JAMAIS envoyable', () => {
  it('organisation interne : statut, mandat, paiement des charges, entretien (plus tard), commentaire, propriétaires — jamais envoyables', () => {
    // 🔴 (Arno, 05/12/2026) le syndic est désormais demandable (« À valider ») ; 🔴🔴 (Arno, 14/12/2026) l'entretien AUSSI (« « Entretien à prévoir » devient
    //    demandable, formulé pour le propriétaire ») — CE QU'IL Y AVAIT : jamais envoyable. Restent internes : les charges, l'échéance du suivi de la taxe foncière
    for (const cle of ['chargesCopro', 'tfEcheance']) expect(CLES_ENVOYABLES.has(cle)).toBe(false);
    expect(descripteur('entretien')).toMatchObject({ envoyable: true, type: 'equipements', aValiderToujours: true,
      question: 'Le logement comporte-t-il des équipements à entretenir (chaudière, ramonage, climatisation, VMC…) ?' });
    for (const cle of ['chargesCopro', 'tfEcheance']) expect(descripteur(cle)?.pourquoiAgence ?? '', cle).not.toBe('');
    // les données communes à l'immeuble : demandables, jamais recopiées (« À valider »)
    for (const cle of ['syndic', 'digicode', 'batiment', 'escalier', 'derniereAg', 'taxeFonciereMontant', 'taxeFonciereAnnee']) {
      expect(CLES_ENVOYABLES.has(cle)).toBe(true);
      expect(descripteur(cle)?.aValiderToujours).toBe(true);
    }
    for (const cle of ['precisionAcces', 'surfaceExterieureM2']) expect(descripteur(cle)?.siConcerne).toBe(true); // (05/12/2026) « (si concerné) » ; une seule case par bloc
    for (const cle of ['statut', 'enGestion', 'mandat', 'commentaire', 'proprietaires', 'nom', 'origine', 'note']) {
      expect(CLES_ENVOYABLES.has(cle)).toBe(false);
    }
  });
  it('aucun champ fichier n’existe dans le catalogue', () => {
    expect(CATALOGUE.some((d) => /fichier|pdf|^piece|justificatif|document/i.test(d.cle) || (d.type as string) === 'fichier')).toBe(false);
  });
  it('une demande ne garde que des clés envoyables, connues, sans doublon', () => {
    expect(clesDemandables(['prenom', 'chargesCopro', 'inconnu', 'prenom', 12, 'dpeClasse'])).toEqual(['prenom', 'dpeClasse']);
  });
});

describe('complétude', () => {
  it('logement vide : tout ce qui compte manque, dans l’ordre du catalogue ; parking : ses seuls champs', () => {
    // 🔴 (Arno, 05/12/2026) + digicode, précision d'accès, surface extérieure, taxe foncière ; 🔴🔴 (Arno, 14/12/2026 : « AUCUN champ vide ne doit être
    //    ignoré ») bâtiment, syndic et dernière AG tant que la copropriété n'est pas « Non » (escalier et charges : en copropriété confirmée) ; un PARKING : son
    //    étage, son n° de place, l'ascenseur (la fiche les montre)
    //    🔴🔴 la dernière AG : le bloc « Assemblée générale (AGO) » (`agoDerniere`), jamais plus « derniereAg » (un seul endroit, pas de doublon)
    expect(manquesBien({ famille: 'logement' })).toEqual(['etage', 'porte', 'batiment', 'digicode', 'precisionAcces', 'ascenseur', 'typeLogement', 'meuble', 'nombrePieces',
      'surfaceHabitableM2', 'surfaceCarrezM2', 'surfaceExterieureM2', 'copropriete', 'numLotCopro', 'idFiscal', 'syndic', 'agoDerniere', 'chargesCopro', 'epoqueConstruction', 'chauffage',
      'dpeClasse', 'dpeDate', 'assurancePno', 'pnoDateAnniversaire', 'taxeFonciereMontant', 'taxeFonciereAnnee', 'entretien']);
    expect(manquesBien({ famille: 'parking' })).toEqual(['etage', 'numeroPlace', 'batiment', 'digicode', 'precisionAcces', 'ascenseur', 'parkingType', 'parkingSituation', 'surfaceM2',
      'copropriete', 'numLotCopro', 'idFiscal', 'syndic', 'agoDerniere', 'chargesCopro', 'assurancePno', 'pnoDateAnniversaire', 'taxeFonciereMontant', 'taxeFonciereAnnee']);
    expect(manquesBien({ famille: 'logement', copropriete: true })).toEqual(expect.arrayContaining(['batiment', 'escalier', 'syndic', 'agoDerniere']));
    expect(manquesBien({ famille: 'logement', copropriete: true })).not.toContain('derniereAg');
  });
  it('🔴🔴 (Arno, 14/12/2026) copropriété NON RENSEIGNÉE : bâtiment, syndic, dernière AG demandés (plus jamais tus) ; « Non » : rien de la copropriété', () => {
    // « Paiement des charges » aussi : la fiche le montre ; il reste une ligne de l'agence (jamais demandé)
    expect(manquesBien({ famille: 'logement', copropriete: null })).toEqual(expect.arrayContaining(['batiment', 'syndic', 'agoDerniere', 'numLotCopro', 'chargesCopro']));
    expect(manquesBien({ famille: 'logement', copropriete: null })).not.toContain('escalier');
    const non = manquesBien({ famille: 'logement', copropriete: false });
    for (const c of ['batiment', 'syndic', 'agoDerniere', 'agoProchaine', 'numLotCopro', 'chargesCopro', 'escalier']) expect(non, c).not.toContain(c);
  });
  it('🔴 (14/12/2026) l’échéance du suivi de la taxe foncière : comptée seulement quand la lecture la donne (vide : une ligne de l’agence)', () => {
    expect(manquesBien({ famille: 'logement' })).not.toContain('tfEcheance');
    expect(manquesBien({ famille: 'logement', tfEcheance: null })).toContain('tfEcheance');
    expect(manquesBien({ famille: 'parking', tfEcheance: '2026-10-15' })).not.toContain('tfEcheance');
    expect(manquesBien({ famille: 'parking', numeroPlace: '12', etage: '-1', ascenseur: false })).not.toEqual(expect.arrayContaining(['numeroPlace']));
  });
  it('les conditions : copropriété Non → ni lot ni syndic ; Oui → syndic et charges ; PNO Non → pas de date ; DPE non soumis → pas de date', () => {
    const m = manquesBien({ famille: 'parking', copropriete: false, assurancePno: 'non' });
    expect(m).not.toContain('numLotCopro'); expect(m).not.toContain('pnoDateAnniversaire');
    expect(manquesBien({ famille: 'parking', copropriete: true })).toEqual(expect.arrayContaining(['syndic', 'chargesCopro', 'numLotCopro']));
    expect(manquesBien({ famille: 'logement', dpeClasse: 'non_soumis' })).not.toContain('dpeDate');
  });
  it('propriétaire complet = prénom, adresse, au moins un téléphone, au moins un e-mail', () => {
    expect(manquesProprietaire({ prenom: '', adresse: null, telephones: 0, emails: 0 })).toEqual(['prenom', 'adresseResidence', 'telephone', 'email']);
    expect(manquesProprietaire({ prenom: 'Anne', adresse: '1 rue A', telephones: 1, emails: 1 })).toEqual([]);
  });
});

describe('validerReponse — liste blanche et types stricts', () => {
  const demandes = ['prenom', 'telephone', 'email', 'adresseResidence', 'nombrePieces', 'surfaceCarrezM2', 'dpeClasse', 'dpeDate', 'copropriete', 'etage'];
  it('valeurs valides : normalisées (nombre, booléen, e-mail en minuscules, adresse en trois parties) ; un champ vide est absent', () => {
    const r = validerReponse(demandes, { prenom: ' Anne ', telephone: '06 12 34 56 78', email: 'Anne@Exemple.FR', adresseResidence_voie: '3 rue des Lilas',
      adresseResidence_codePostal: '75011', adresseResidence_commune: 'Paris', nombrePieces: '3', surfaceCarrezM2: '41,8', dpeClasse: 'non_soumis', dpeDate: '',
      copropriete: 'oui', etage: '' }, JOUR);
    expect(r).toEqual({ ok: true, valeurs: { prenom: 'Anne', telephone: '06 12 34 56 78', email: 'anne@exemple.fr',
      adresseResidence: { voie: '3 rue des Lilas', codePostal: '75011', commune: 'Paris' }, nombrePieces: 3, surfaceCarrezM2: 41.8, dpeClasse: 'non_soumis', copropriete: true } });
  });
  it('🔴 un champ NON DEMANDÉ injecté (ou un champ d’un autre bien / d’un autre propriétaire, ou une clé interne) → refus ENTIER', () => {
    for (const intrus of ['commentaireInterne', 'syndic', 'statut', 'lotId', 'proprietaireId', 'meuble', 'proprietaire_42_email', '__proto__', 'constructor']) {
      const r = validerReponse(['prenom'], { prenom: 'Anne', [intrus]: 'x' }, JOUR);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.raison).toBe('champ');
    }
  });
  it('un champ envoyable mais non demandé dans CETTE demande est refusé (cloisonnement entre demandes)', () => {
    const r = validerReponse(['prenom'], { prenom: 'Anne', email: 'a@b.fr' }, JOUR);
    expect(r.ok === false && r.raison === 'champ').toBe(true);
  });
  it('texte trop long → refus « taille » ; script ou balise dans un champ → refus de la valeur', () => {
    const long = validerReponse(['prenom'], { prenom: 'x'.repeat(301) }, JOUR);
    expect(long.ok === false && long.raison === 'taille').toBe(true);
    const plusQueMax = validerReponse(['prenom'], { prenom: 'x'.repeat(101) }, JOUR);
    expect(plusQueMax.ok === false && plusQueMax.raison === 'valeur').toBe(true);
    for (const v of ['<script>alert(1)</script>', 'Anne<b>', '"><img src=x onerror=1>', 'a\u0000b']) {
      const r = validerReponse(['prenom'], { prenom: v }, JOUR);
      expect(r.ok === false && r.raison === 'valeur').toBe(true);
    }
  });
  it('listes fermées, nombres, dates : toute valeur hors règle est refusée', () => {
    const cas: [string, string][] = [['dpeClasse', 'H'], ['copropriete', 'peut-être'], ['nombrePieces', '0'], ['nombrePieces', '51'], ['nombrePieces', '2.5'],
      ['surfaceCarrezM2', '-3'], ['surfaceCarrezM2', '1e9'], ['dpeDate', '2026-02-30'], ['dpeDate', '2027-01-01'], ['email', 'pas-un-mail'], ['telephone', '12']];
    for (const [k, v] of cas) expect(validerReponse([k], { [k]: v }, JOUR).ok, `${k}=${v}`).toBe(false);
  });
  it('adresse incomplète ou code postal faux → refus de la valeur', () => {
    expect(validerReponse(['adresseResidence'], { adresseResidence_voie: '1 rue A', adresseResidence_codePostal: '', adresseResidence_commune: 'Paris' }, JOUR).ok).toBe(false);
    expect(validerReponse(['adresseResidence'], { adresseResidence_voie: '1 rue A', adresseResidence_codePostal: '7501', adresseResidence_commune: 'Paris' }, JOUR).ok).toBe(false);
  });
  it('commentaire : borné à 4 000 caractères, sans caractère de contrôle ; vide → null', () => {
    expect(validerCommentaire('  ')).toEqual({ ok: true, texte: null });
    expect(validerCommentaire('Ligne 1\r\nLigne 2')).toEqual({ ok: true, texte: 'Ligne 1\nLigne 2' });
    expect(validerCommentaire('x'.repeat(4001)).ok).toBe(false);
    expect(validerCommentaire('a\u0007b').ok).toBe(false);
  });
});

describe('rubriques', () => {
  it('regroupées par bloc, dans l’ordre du formulaire, sans les clés non envoyables', () => {
    expect(rubriquesParBloc(['dpeClasse', 'prenom', 'chargesCopro', 'copropriete']).map((b) => [b.titre, b.champs.map((c) => c.cle)])).toEqual([
      ['Vos coordonnées', ['prenom']], ['Le bien loué', ['copropriete']], ['Caractéristiques complémentaires', ['dpeClasse']]]); // (05/12/2026) l'encart unique du bien
  });
});
