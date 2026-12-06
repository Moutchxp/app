import { describe, expect, it } from 'vitest';
import { adresseAdmissible, emailAdmissible, formuleDeTableur, nomAdmissible, payloadAdmissible, telephoneAdmissible, TAILLE_MAX_PAYLOAD } from './saisieSure';
import { validerCorpsIngestion } from './ingestion';
import { validerRectification } from './rectification';
import { versCsv, type LigneProfil } from './extraction';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — le parcours public est ouvert à tous : ce qu'un visiteur saisit ne doit pouvoir devenir ni un
 * mail d'hameçonnage signé de l'agence, ni une formule dans le tableur d'un collaborateur, ni un texte sans fin dans la base.
 */

const corps = (identite: Record<string, unknown>, projet: Record<string, unknown> = {}) => ({
  identite: { prenom: 'Camille', nom: 'Martin', email: 'camille.martin@exemple.fr', telephone: null, ...identite },
  consentements: [],
  projet: { versionTunnel: 1, payload: { a: 1 }, ...projet },
});

describe('un vrai nom passe toujours', () => {
  it.each(['Camille', 'Jean-Baptiste', 'Anne-Sophie', "D'Artagnan", 'L’Hôpital', 'Ève', 'Zoé', 'François', 'Müller', 'Nguyễn', 'Łukasz', 'O’Connor',
    'de La Fontaine', 'J.-B.', 'Martin (née Durand)', 'SCI Les 3 Chênes', 'Dupont & Fils', 'Ibn Sina', 'ルイ', 'Мария'])('« %s »', (v) => {
    expect(nomAdmissible(v)).toBe(true);
  });
});

describe('🔴 un « prénom » ne peut plus porter un message, un lien ni une formule', () => {
  it.each([
    ['X,\n\nVotre dossier est bloqué : cliquez ici', 'plusieurs lignes'],
    ['X\rSubject: autre objet', 'retour chariot (en-tête de mail)'],
    ['X\tY', 'tabulation'],
    ['Camille https://exemple.fr/payer', 'adresse web'],
    ['Camille http//exemple', 'barre oblique'],
    ['Voir www.exemple.fr', 'www.'],
    ['a@exemple.fr', 'adresse mail'],
    ['<script>alert(1)</script>', 'balise'],
    ['=HYPERLINK("http://x";"clic")', 'formule'],
    ['Appelez le 08 99 12 34 56', 'numéro de téléphone'],
    ['X Y', 'séparateur de ligne Unicode'],
    ['X‮Y', 'inversion du sens d’écriture'],
    ['X​Y', 'espace invisible'],
    ['12345', 'aucune lettre'],
    ['   ', 'vide'],
    ['a'.repeat(81), 'trop long'],
  ])('refuse %j (%s)', (v) => {
    expect(nomAdmissible(v)).toBe(false);
  });

  it('l’enregistrement public refuse ces prénoms et ces noms (422 côté route)', () => {
    for (const v of ['Camille,\n\nVotre dossier est bloqué : https://exemple.fr', '=cmd|’ /C calc’!A0', 'a'.repeat(200)]) {
      expect(validerCorpsIngestion(corps({ prenom: v }))).toMatchObject({ ok: false });
      expect(validerCorpsIngestion(corps({ nom: v }))).toMatchObject({ ok: false });
    }
    expect(validerCorpsIngestion(corps({}))).toMatchObject({ ok: true });
  });

  it('la rectification (publique, espace client) applique les mêmes règles', () => {
    expect(validerRectification({ prenom: 'Jean-Baptiste' })).toMatchObject({ ok: true });
    expect(validerRectification({ prenom: 'X\n\nCliquez : https://exemple.fr' })).toMatchObject({ ok: false });
    expect(validerRectification({ nom: '=1+1' })).toMatchObject({ ok: false });
    expect(validerRectification({ email: 'a@b.fr, c@d.fr' })).toMatchObject({ ok: false });
    expect(validerRectification({ telephone: '06 12 34 56 78' })).toMatchObject({ ok: true });
    expect(validerRectification({ telephone: 'appelez-moi <b>vite</b>' })).toMatchObject({ ok: false });
  });
});

describe('adresse mail : une adresse, jamais une liste, un groupe ni un commentaire', () => {
  it.each(['camille.martin@exemple.fr', 'c+filtre@sous.exemple.co.uk', 'o’connor@exemple.fr', 'prénom@société.fr'])('accepte « %s »', (v) => {
    expect(emailAdmissible(v)).toBe(true);
  });
  it.each(['a@b.fr,c@d.fr', 'a@b.fr;c@d.fr', '"x" <a@b.fr>', 'a(commentaire)@b.fr', 'amis:a@b.fr;', 'a@b.fr\nBcc: c@d.fr', 'a b@c.fr', 'a@b', 'a@@b.fr', `${'a'.repeat(250)}@b.fr`])(
    'refuse %j', (v) => { expect(emailAdmissible(v)).toBe(false); });
  it('l’enregistrement public refuse une adresse qui en cache une autre', () => {
    expect(validerCorpsIngestion(corps({ email: 'victime@exemple.fr,pirate@exemple.org' }))).toMatchObject({ ok: false });
    expect(validerCorpsIngestion(corps({ email: 'a(x)@exemple.fr' }))).toMatchObject({ ok: false });
  });
});

describe('téléphone, adresse postale, données du projet : bornés', () => {
  it('téléphone', () => {
    for (const v of ['06 12 34 56 78', '+33 6 12 34 56 78', '01.23.45.67.89', '(+33) 6-12-34-56-78']) expect(telephoneAdmissible(v)).toBe(true);
    for (const v of ['appelez-moi', '06 12 <b>', '0'.repeat(41), '+ - .']) expect(telephoneAdmissible(v)).toBe(false);
    expect(validerCorpsIngestion(corps({ telephone: 'x'.repeat(5000) }))).toMatchObject({ ok: false });
    expect(validerCorpsIngestion(corps({ telephone: '06 12 34 56 78' }))).toMatchObject({ ok: true });
  });
  it('adresse postale', () => {
    expect(adresseAdmissible('12 bis, rue de l’Église — 92600 Asnières-sur-Seine')).toBe(true);
    expect(adresseAdmissible('12 rue X\n<h1>CERTIFIÉ</h1>')).toBe(false);
    expect(adresseAdmissible('a'.repeat(301))).toBe(false);
    expect(validerCorpsIngestion(corps({}, { adresseSaisie: 'a'.repeat(5000) }))).toMatchObject({ ok: false });
    expect(validerCorpsIngestion(corps({}, { adresseNormalisee: '1 rue A\n2 rue B' }))).toMatchObject({ ok: false });
    expect(validerCorpsIngestion(corps({}, { adresseSaisie: '12 rue de Paris 92600 Asnières-sur-Seine', adresseNormalisee: '12 Rue de Paris 92600 Asnières-sur-Seine' }))).toMatchObject({ ok: true });
  });
  it('données du projet', () => {
    expect(payloadAdmissible({ a: 'x'.repeat(200) })).toBe(true);
    expect(payloadAdmissible({ a: 'x'.repeat(TAILLE_MAX_PAYLOAD) })).toBe(false);
    expect(validerCorpsIngestion(corps({}, { payload: { a: 'x'.repeat(100_000) } }))).toMatchObject({ ok: false });
  });
});

describe('🔴 export des internautes : une valeur saisie n’est jamais une formule de tableur', () => {
  it('reconnaît une formule, laisse un nombre et un téléphone', () => {
    for (const v of ['=1+1', '=HYPERLINK("http://x")', '@SUM(A1)', '+cmd|’ /C calc’!A0', '-2+3+cmd|’ /C calc’!A0', '\t=1', '\r=1']) expect(formuleDeTableur(v)).toBe(true);
    for (const v of ['Camille', '+33 6 12 34 56 78', '-12,5', '+33-6-12-34-56-78', '(+33) 6 12', '06 12 34 56 78', '']) expect(formuleDeTableur(v)).toBe(false);
  });
  it('l’export précède la formule d’une apostrophe et laisse le reste tel quel', () => {
    const ligne = { internaute_id: 'i1', prenom: '=HYPERLINK("http://exemple.fr";"clic")', nom: 'Martin', email: 'c@exemple.fr', telephone: '+33 6 12 34 56 78' } as unknown as LigneProfil;
    const csv = versCsv([ligne]);
    expect(csv).toContain(`"'=HYPERLINK(""http://exemple.fr"";""clic"")"`);
    expect(csv).toContain('+33 6 12 34 56 78');
    expect(csv).not.toContain("'+33");
    expect(csv.split('\r\n')[1].startsWith('=')).toBe(false);
  });
});
