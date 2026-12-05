import { describe, expect, it, vi } from 'vitest';
import { envoiReelPermis, etatEnvoiReel } from '../../recette/garde';
import { destinatairesEffectifs, envoyerMailComplement, PIED_RECETTE } from './envoi';

/**
 * 🔴🔴 Arno (05/12/2026) — l'essai réel : en RECETTE, la liste blanche compte DEUX adresses et pas une de plus (l'adresse interne et celle du client
 * d'essai) ; le mail au client d'essai a l'aspect d'un vrai envoi (aucun préfixe) avec une ligne « Envoi de recette » en bas ; tout le reste part
 * vers l'adresse interne, préfixé.
 */
const ENV = { SVAV_RECETTE: '1', DATABASE_URL: 'postgresql://localhost:5432/svav_recette', RECETTE_ENVOI_REEL_VERS: 'a.jorel@sansvisavis.com', RECETTE_CLIENT_ESSAI: 'arnaud.jorel@gmail.com' };

describe('la garde de recette : deux adresses, pas une de plus', () => {
  const e = etatEnvoiReel(ENV);
  it('les deux adresses passent, seules ou ensemble ; toute autre (même avec elles) reste interceptée', () => {
    expect(e).toEqual({ actif: true, adresse: 'a.jorel@sansvisavis.com', clientEssai: 'arnaud.jorel@gmail.com' });
    expect(envoiReelPermis(['a.jorel@sansvisavis.com'], e)).toBe(true);
    expect(envoiReelPermis(['Arnaud.Jorel@gmail.com'], e)).toBe(true);
    expect(envoiReelPermis(['a.jorel@sansvisavis.com', 'arnaud.jorel@gmail.com'], e)).toBe(true);
    for (const autre of [['gestion@criterimmo.fr'], ['arnaud.jorel@gmail.com', 'vrai.client@exemple.fr'], ['arnaud.jorel@gmail.com.pirate.fr'], [], null]) {
      expect(envoiReelPermis(autre, e), String(autre)).toBe(false);
    }
  });
  it('sans le client d’essai : la seule adresse interne (comme avant) ; adresse illisible : tout intercepté ; hors recette : rien', () => {
    const sans = etatEnvoiReel({ ...ENV, RECETTE_CLIENT_ESSAI: '' });
    expect(envoiReelPermis(['arnaud.jorel@gmail.com'], sans)).toBe(false);
    expect(etatEnvoiReel({ ...ENV, RECETTE_CLIENT_ESSAI: 'pas une adresse' })).toMatchObject({ actif: false, demande: true });
    expect(etatEnvoiReel({ ...ENV, SVAV_RECETTE: '' }).actif).toBe(false);
    expect(etatEnvoiReel({ ...ENV, DATABASE_URL: 'postgresql://localhost/sansvisavis' }).actif).toBe(false);
  });
});

describe('🔴 garde-fou permanent : la liste blanche est EN DUR, comparée exactement', () => {
  const e = etatEnvoiReel(ENV);
  it('une adresse « presque identique » (une lettre de moins) est INTERCEPTÉE', () => {
    for (const presque of ['arnaud.jore@gmail.com', 'a.jore@sansvisavis.com', 'arnaud.jorel@gmail.co', 'arnaudjorel@gmail.com', 'arnaud.jorel@gmai.com']) {
      expect(envoiReelPermis([presque], e), presque).toBe(false);
    }
  });
  it('une adresse hors liste posée dans la configuration est REFUSÉE (tout reste intercepté), même dans RECETTE_CLIENT_ESSAI', () => {
    expect(etatEnvoiReel({ ...ENV, RECETTE_CLIENT_ESSAI: 'arnaud.jore@gmail.com' })).toMatchObject({ actif: false, demande: true });
    expect(etatEnvoiReel({ ...ENV, RECETTE_ENVOI_REEL_VERS: 'quelquun@exemple.fr' })).toMatchObject({ actif: false, demande: true });
    // et le module n'adresse jamais le client d'essai si l'adresse posée n'est pas EXACTEMENT celle de la liste
    expect(destinatairesEffectifs({ a: ['arnaud.jore@gmail.com'], objet: 'O', texte: '', html: '' }, { ...ENV, RECETTE_CLIENT_ESSAI: 'arnaud.jore@gmail.com' }).a).toEqual(['a.jorel@sansvisavis.com']);
  });
});

describe('le mail du module en recette', () => {
  it('au client d’essai SEUL : objet inchangé (aucun préfixe), ligne « Envoi de recette »', () => {
    expect(destinatairesEffectifs({ a: ['arnaud.jorel@gmail.com'], objet: 'Votre bien X', texte: '', html: '' }, ENV))
      .toEqual({ a: ['arnaud.jorel@gmail.com'], cc: [], objet: 'Votre bien X', redirige: false, pied: true });
  });
  it('copie collaborateur, notification, gestion@, un vrai propriétaire : vers l’adresse interne, préfixe [RECETTE → …] conservé', () => {
    for (const a of [['collegue@criterimmo.fr'], ['gestion@criterimmo.fr'], ['vrai.proprietaire@exemple.fr'], ['a.jorel@sansvisavis.com']]) {
      const d = destinatairesEffectifs({ a, objet: 'O', texte: '', html: '' }, ENV);
      expect(d.a).toEqual(['a.jorel@sansvisavis.com']);
      expect(d.objet).toBe(`[RECETTE → ${a[0]}] O`);
      expect(d.pied).toBe(false);
    }
    const mixte = destinatairesEffectifs({ a: ['arnaud.jorel@gmail.com'], cc: ['gestion@criterimmo.fr'], objet: 'O', texte: '', html: '' }, ENV);
    expect(mixte).toMatchObject({ a: ['a.jorel@sansvisavis.com'], pied: false });
  });
  it('l’envoi au client d’essai porte la ligne discrète en bas (texte et HTML), rien d’autre', async () => {
    const envoyer = vi.fn(async (_m: { objet: string; corps: string; corpsHtml?: string }) => ({ ok: true as const, id: 'x', factice: true }));
    await envoyerMailComplement({ a: ['arnaud.jorel@gmail.com'], objet: 'Votre bien X', texte: 'Bonjour', html: '<p>Bonjour</p>' }, { transport: { envoyer } as never, env: ENV });
    const m = envoyer.mock.calls[0]![0];
    expect(m.objet).toBe('Votre bien X');
    expect(m.corps).toBe(`Bonjour\n\n${PIED_RECETTE}`);
    expect(m.corpsHtml).toMatch(/^<p>Bonjour<\/p><p [^>]*>Envoi de recette<\/p>$/);
  });
});
