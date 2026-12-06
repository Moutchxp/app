import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { boutonMail, htmlDemande, mailAccuse, mailNotification, MOT_BOUTON_SUIVI, type DonneesMailDemande, type DonneesNotification } from './mails';

/** 🔴🔴 Arno (05/12/2026) — UN gabarit de bouton pour tous les mails du module : pleine largeur sur téléphone, 480 px au plus, tableau, fond en attribut ET en style. */
const D: DonneesMailDemande = { prenom: null, nom: 'Bercier', civilite: 'M.', adresse: '1 rue X', cles: ['telephone'], lien: 'https://x/complement/J',
  lienArret: 'https://x/complement/J/arret', messagePerso: null, relance: 0 };
const N: DonneesNotification = { sorte: 'complete', proprietaire: 'M. Bercier', adresse: '1 rue X', recus: ['telephone'], manquants: [], proposes: [], commentaire: false,
  lienSuivi: 'https://x/admin/location/complements?demande=1' };
const GABARIT = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:480px;';

describe('le bouton de chaque mail du module', () => {
  it('demande, rappels, rappel après réponse, copie de contrôle, et les cinq notifications : le MÊME gabarit, un seul bouton chacun', () => {
    const mails = [htmlDemande(D, ''), htmlDemande({ ...D, relance: 2 }, ''), htmlDemande({ ...D, relance: 1, apresReponse: true }, ''),
      htmlDemande({ ...D, copieControle: true, lien: null, lienArret: null }, ''),
      ...(['complete', 'partielle', 'arret', 'erreur_mail', 'refusee'] as const).map((sorte) => mailNotification({ ...N, sorte }).html)];
    for (const h of mails) {
      expect(h.split(GABARIT)).toHaveLength(2);
      expect(h).not.toMatch(/display:inline-block/); // plus aucun bouton « à la largeur de son texte »
    }
    expect(mailNotification(N).html).toContain(boutonMail(N.lienSuivi, MOT_BOUTON_SUIVI));
    expect(mailNotification(N).html).toMatch(/<td align="center" bgcolor="#a30402" style="background-color:#a30402;border-radius:10px"><a href="https:\/\/x\/admin\/location\/complements\?demande=1" target="_blank" style="display:block;[^"]*">Voir la demande dans le suivi<\/a>/);
    // l'accusé de réception n'a pas de bouton (rien à cliquer) : aucun lien stylé en bouton
    expect(mailAccuse({ prenom: null, nom: 'Bercier', civilite: 'M.', adresse: null }, '').html).not.toMatch(/<a |data-bouton-mail/);
  });
  it('aucun autre bouton n’est fabriqué ailleurs dans le module : un seul `<a … display:block` (celui du gabarit)', () => {
    const src = readFileSync(new URL('./mails.ts', import.meta.url), 'utf8');
    // 🔴 (06/12/2026) le gabarit vit dans `email/boutonMail.ts` (partagé avec les mails des tâches) : ici, plus aucun bouton fabriqué à la main
    expect(src.match(/display:block;padding/g)).toBeNull();
    expect(src).toContain('return boutonMailPleineLargeur(lien, mot);');
    const gabarit = readFileSync(new URL('../../email/boutonMail.ts', import.meta.url), 'utf8');
    expect(gabarit.slice(gabarit.indexOf('export function boutonMailPleineLargeur')).match(/display:block;padding/g)).toHaveLength(2); // le lien, et la copie désactivée
    expect(src).not.toMatch(/display:inline-block/);
  });
});
