import { describe, expect, it } from 'vitest';
import { encoderEnTete } from '../../gestion/envoiGmail';
import { validerReponse } from './catalogue';
import { mailNotification } from './mails';
import { origineAdmise } from './pagePublique';

/** 🔴🔴 Les correctifs de l'audit de sécurité indépendant du 05/12/2026 (.captures/complement-proprietaire/audit-securite.md). */
describe('audit — constat 3 : aucun retour à la ligne vers un en-tête de mail', () => {
  it('un champ d’UNE ligne refuse tabulation et retours à la ligne (prénom, adresse…)', () => {
    expect(validerReponse(['prenom'], { prenom: 'Anne\r\nBcc: pirate@exemple.fr' }, '2026-12-05').ok).toBe(false);
    expect(validerReponse(['prenom'], { prenom: 'Anne\tMarie' }, '2026-12-05').ok).toBe(false);
    expect(validerReponse(['adresseResidence'], { adresseResidence_voie: '1 rue A\nBcc: x@y.fr', adresseResidence_codePostal: '75001', adresseResidence_commune: 'Paris' }, '2026-12-05').ok).toBe(false);
  });
  it('encoderEnTete ne laisse JAMAIS passer CR/LF (tous les modules en profitent)', () => {
    expect(encoderEnTete('Objet\r\nBcc: pirate@exemple.fr')).toBe('Objet Bcc: pirate@exemple.fr');
    expect(encoderEnTete('Réponse\nBcc: x')).not.toMatch(/[\r\n]/);
  });
});

describe('audit — l’origine d’un envoi', () => {
  const req = (h: Record<string, string>) => new Request('https://x/complement/a', { method: 'POST', headers: h });
  it('Sec-Fetch-Site présent : seulement « same-origin » (jamais « none », « same-site », « cross-site ») ; sinon Origin = l’hôte (direct ou relayé)', () => {
    expect(origineAdmise(req({ 'sec-fetch-site': 'same-origin', host: 'a', 'x-forwarded-host': 'b' }))).toBe(true);
    for (const s of ['none', 'same-site', 'cross-site']) expect(origineAdmise(req({ 'sec-fetch-site': s }))).toBe(false);
    expect(origineAdmise(req({ origin: 'https://recette.exemple.fr', host: 'localhost:3000', 'x-forwarded-host': 'recette.exemple.fr' }))).toBe(true);
    expect(origineAdmise(req({ origin: 'https://pirate.exemple', host: 'recette.exemple.fr' }))).toBe(false);
    expect(origineAdmise(req({ origin: 'null', host: 'recette.exemple.fr' }))).toBe(false);
  });
});

describe('audit — constat 6 : une réponse refusée au contrôle interne n’est jamais silencieuse', () => {
  it('le collaborateur est prévenu (objet et texte dédiés)', () => {
    const n = mailNotification({ sorte: 'refusee', proprietaire: 'Camille TESTEUR', adresse: null, recus: [], manquants: ['telephone'], proposes: [], commentaire: false, lienSuivi: 'https://x/s' });
    expect(n.objet).toBe('Réponse du propriétaire non reprise : Camille TESTEUR');
    expect(n.texte).toContain('elle n’a pas passé le contrôle interne : rien n’a été recopié');
  });
});
