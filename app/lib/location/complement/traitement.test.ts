import { describe, expect, it } from 'vitest';
import { commentaireAjoute, dansLeCreneauRelance, versChamps } from './traitementRepo';
import { validerReponse } from './catalogue';

/** 🔴🔴 Arno (05/12/2026) — relances de 9 h à 19 h (Paris), jamais le dimanche ; le commentaire du propriétaire AJOUTÉ à la suite. */
describe('le créneau des relances', () => {
  it('9 h – 19 h à Paris (fin exclue), du lundi au samedi ; jamais le dimanche', () => {
    expect(dansLeCreneauRelance(new Date('2026-12-07T08:00:00Z'))).toBe(true); // lundi 9 h Paris
    expect(dansLeCreneauRelance(new Date('2026-12-07T07:59:00Z'))).toBe(false); // lundi 8 h 59
    expect(dansLeCreneauRelance(new Date('2026-12-07T17:59:00Z'))).toBe(true); // lundi 18 h 59
    expect(dansLeCreneauRelance(new Date('2026-12-07T18:00:00Z'))).toBe(false); // lundi 19 h
    expect(dansLeCreneauRelance(new Date('2026-12-05T12:00:00Z'))).toBe(true); // samedi
    expect(dansLeCreneauRelance(new Date('2026-12-06T12:00:00Z'))).toBe(false); // dimanche
    expect(dansLeCreneauRelance(new Date('2026-07-06T07:30:00Z'))).toBe(true); // été : 9 h 30 Paris
  });
});

describe('le commentaire du propriétaire', () => {
  const d = new Date('2026-12-05T10:00:00Z');
  it('AJOUTÉ à la suite de celui de l’agence, jamais à la place, et se distingue', () => {
    expect(commentaireAjoute('Clés chez la gardienne.', 'Merci !', d)).toBe('Clés chez la gardienne.\n\n— Ajouté par le propriétaire le 05/12/2026 —\nMerci !');
    expect(commentaireAjoute(null, 'Merci !', d)).toBe('— Ajouté par le propriétaire le 05/12/2026 —\nMerci !');
  });
});

describe('la revalidation interne d’une réponse déposée', () => {
  it('les valeurs normalisées repassent par les mêmes règles ; une clé ou une valeur trafiquée est refusée', () => {
    expect(validerReponse(['copropriete', 'surfaceM2', 'adresseResidence'], versChamps({ copropriete: false, surfaceM2: 14.5,
      adresseResidence: { voie: '1 rue A', codePostal: '75001', commune: 'Paris' } }), '2026-12-05'))
      .toEqual({ ok: true, valeurs: { copropriete: false, surfaceM2: 14.5, adresseResidence: { voie: '1 rue A', codePostal: '75001', commune: 'Paris' } } });
    expect(validerReponse(['copropriete'], versChamps({ copropriete: false, syndic: 'X' }), '2026-12-05').ok).toBe(false);
    expect(validerReponse(['surfaceM2'], versChamps({ surfaceM2: [1, 2] }), '2026-12-05').ok).toBe(false);
  });
});
