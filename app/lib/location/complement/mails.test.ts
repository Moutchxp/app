import { describe, expect, it, vi } from 'vitest';
import { destinatairesEffectifs, envoyerMailComplement } from './envoi';
import { BANDEAU_COPIE, htmlDemande, lignesRubriques, mailAccuse, mailNotification, objetDemande, texteDemande, type DonneesMailDemande } from './mails';

/** 🔴🔴 Arno (05/12/2026) — les mails de la demande de compléments : rubriques sans valeur, copie au lien désactivé, recette vers a.jorel seul. */
const D: DonneesMailDemande = { prenom: 'Camille', nom: 'TESTEUR', civilite: 'Mme', adresse: '12 rue des Essais, 75011 Paris', cles: ['telephone', 'surfaceCarrezM2', 'dpeClasse', 'copropriete'],
  lien: 'https://exemple.test/complement/JETON', lienArret: 'https://exemple.test/complement/JETON/arret', messagePerso: 'Bonne journée.', relance: 0 };

describe('le mail au propriétaire', () => {
  it('rappelle l’adresse, liste les RUBRIQUES (aucune valeur), porte le bouton, le message personnel et « Ne plus recevoir ces rappels »', () => {
    const t = texteDemande(D);
    expect(objetDemande(D)).toBe('Votre bien 12 rue des Essais, 75011 Paris : quelques informations à compléter');
    expect(t).toContain('Bonjour Madame TESTEUR,'); // 🔴 (Arno, 05/12/2026) la civilité et le nom
    expect(t).toContain('gérer au mieux le bien situé 12 rue des Essais, 75011 Paris que vous nous avez confié');
    // (05/12/2026) le bien principal : UNE ligne (« Le bien loué » sans famille connue)
    expect(lignesRubriques(D.cles)).toEqual(['Vos coordonnées : téléphone', 'Le bien loué : surface Carrez/Boutin (m²), le bien est-il en copropriété ?',
      'Caractéristiques complémentaires : DPE : classe énergie']);
    expect(t).toContain('Compléter mon dossier : https://exemple.test/complement/JETON');
    expect(t).toContain('Bonne journée.');
    expect(t).toContain('Nous restons à votre disposition pour toute question.');
    expect(t).toContain('Ne plus recevoir ces rappels : https://exemple.test/complement/JETON/arret');
    const h = htmlDemande(D, '<div>Service Gestion<br>CRITERIMMO</div>');
    expect(h).toContain('href="https://exemple.test/complement/JETON"');
    expect(h).toContain('<div>Service Gestion<br>CRITERIMMO</div>');
    expect(h).not.toContain(BANDEAU_COPIE);
  });
  it('🔴 aucun commentaire interne ni aucune valeur de la fiche : le mail n’a QUE ce qu’on lui donne (nom, adresse, clés)', () => {
    const h = htmlDemande(D, '');
    const t = texteDemande(D);
    for (const interdit of ['commentaire', 'Commentaire interne', 'syndic', 'en gestion', 'mandat', '45 m²']) {
      expect(t.toLowerCase()).not.toContain(interdit.toLowerCase());
      expect(h.toLowerCase()).not.toContain(interdit.toLowerCase());
    }
  });
  it('les textes sont échappés (un nom avec balise ne devient jamais du HTML)', () => {
    const h = htmlDemande({ ...D, nom: '<script>x</script>', messagePerso: '<b>gras</b>' }, '');
    expect(h).not.toContain('<script>');
    expect(h).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(h).not.toContain('<b>gras</b>');
  });
  it('la relance : « Rappel — » et la phrase de rappel', () => {
    expect(objetDemande({ ...D, relance: 2 })).toBe('Rappel — Votre bien 12 rue des Essais, 75011 Paris : quelques informations à compléter');
    expect(texteDemande({ ...D, relance: 1 })).toContain('Nous nous permettons de revenir vers vous');
  });
  it('🔴 LA COPIE au collaborateur : rendu identique, bandeau « Copie pour contrôle — lien désactivé », AUCUN lien vers la page', () => {
    const c = { ...D, lien: null, lienArret: null, copieControle: true };
    const h = htmlDemande(c, '');
    expect(h).toContain(BANDEAU_COPIE);
    expect(h).not.toContain('/complement/');
    expect(h).not.toMatch(/<a [^>]*href/);
    expect(h).toContain('Compléter mon dossier (lien désactivé)');
    expect(texteDemande(c)).not.toContain('/complement/');
    expect(objetDemande(c)).toMatch(/^\[Copie pour contrôle\] /);
    expect(lignesRubriques(c.cles)).toEqual(lignesRubriques(D.cles));
  });
});

describe('l’accusé de réception et la notification', () => {
  it('accusé : sans aucune valeur', () => {
    const a = mailAccuse({ prenom: 'Camille', nom: 'TESTEUR', adresse: '12 rue des Essais' }, '');
    expect(a.objet).toBe('Votre bien 12 rue des Essais : informations bien reçues');
    expect(a.texte).toContain('Nous avons bien reçu les informations');
  });
  it('notification : complète / partielle, ce qui manque encore, le lien vers le suivi', () => {
    const n = mailNotification({ sorte: 'partielle', proprietaire: 'Camille TESTEUR', adresse: '12 rue des Essais', recus: ['telephone'], manquants: ['dpeClasse'],
      proposes: [], commentaire: true, lienSuivi: 'https://exemple.test/admin/location/complements?demande=5' });
    expect(n.objet).toBe('Compléments reçus (retour partiel) : Camille TESTEUR — 12 rue des Essais');
    expect(n.texte).toContain('Encore manquant : DPE : classe énergie.');
    expect(n.texte).toContain('https://exemple.test/admin/location/complements?demande=5');
  });
});

describe('🔴 RECETTE : tout mail part vers l’adresse d’essai SEULE', () => {
  const RECETTE = { SVAV_RECETTE: '1', RECETTE_ENVOI_REEL_VERS: 'a.jorel@sansvisavis.com', DATABASE_URL: 'postgresql://localhost/svav_recette' };
  it('propriétaire, copie, notification, gestion@ : redirigés, l’objet rappelle les destinataires d’origine', () => {
    const d = destinatairesEffectifs({ a: ['vrai.proprietaire@exemple.fr'], cc: ['gestion@criterimmo.fr'], objet: 'X', texte: '', html: '' }, RECETTE);
    expect(d).toEqual({ a: ['a.jorel@sansvisavis.com'], cc: [], objet: '[RECETTE → vrai.proprietaire@exemple.fr, gestion@criterimmo.fr] X', redirige: true, pied: false });
  });
  it('recette sans adresse d’essai : AUCUN destinataire (simulé dans le module) ; hors recette : tels quels', () => {
    expect(destinatairesEffectifs({ a: ['p@x.fr'], objet: 'X', texte: '', html: '' }, { SVAV_RECETTE: '1' }).a).toEqual([]);
    expect(destinatairesEffectifs({ a: ['p@x.fr'], objet: 'X', texte: '', html: '' }, {})).toEqual({ a: ['p@x.fr'], cc: [], objet: 'X', redirige: false, pied: false });
  });
  it('l’envoi passe par le transport avec les destinataires EFFECTIFS ; une erreur est rendue, jamais levée', async () => {
    const envoyer = vi.fn(async (_m: unknown) => ({ ok: true as const, id: "x", factice: true }));
    const r = await envoyerMailComplement({ a: ['vrai@exemple.fr'], objet: 'O', texte: 't', html: 'h' }, { transport: { envoyer }, env: RECETTE });
    // 🔴 (Arno, 14/12/2026) l'issue dit aussi l'adresse d'expédition employée (gardée avec le mail pour l'historique du bien)
    // 🔴 (Arno, 14/12/2026, (C)) et l'identifiant Gmail du message parti (sa capture dans la boîte Gestion)
    expect(r).toEqual({ ok: true, a: ['a.jorel@sansvisavis.com'], redirige: true, de: expect.any(String), gmailId: 'x' });
    expect(envoyer.mock.calls[0]![0]).toMatchObject({ a: ['a.jorel@sansvisavis.com'], cc: [], cci: [], deNom: 'Gestion' });
    expect(r.ok && r.de).toBe((envoyer.mock.calls[0]![0] as { de: string }).de);
    const ko = await envoyerMailComplement({ a: ['v@x.fr'], objet: 'O', texte: 't', html: 'h' }, { transport: { envoyer: async () => ({ ok: false as const, motif: 'adresse rejetée' }) }, env: {} });
    expect(ko).toEqual({ ok: false, motif: 'adresse rejetée' });
  });
});
