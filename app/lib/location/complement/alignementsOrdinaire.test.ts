import { describe, expect, it } from 'vitest';
import { descripteur, groupesRubriques, LIBELLE_DERNIERE_AG, LIBELLE_PORTE, libellePage, titreBienPrincipal } from './catalogue';
import { boutonMail, htmlDemande, texteDemande, type DonneesMailDemande } from './mails';
import { pageFormulaire } from './rendu';
import { CSS_CHAMPS_COMPLEMENT } from './style';
import { LIBELLE_AG } from '../immeubleAg';

/** 🔴🔴 Arno (05/12/2026) — « ordinaire » en rouge partout, « (si concerné) », « N° de porte (si numéro affiché sur la porte) », l'encart unique du bien, le bouton du mail. */
const D: DonneesMailDemande = { prenom: null, nom: 'Bercier', civilite: 'M.', adresse: '1 rue X, 75011 Paris', cles: ['derniereAg', 'porte'], lien: 'https://x/complement/J',
  lienArret: 'https://x/complement/J/arret', messagePerso: null, relance: 0, famille: 'logement' };

describe('les intitulés', () => {
  it('« Date de la dernière assemblée générale ordinaire » : le même intitulé au formulaire du bien et dans les compléments', () => {
    expect(LIBELLE_AG).toBe('Dernière assemblée générale ordinaire'); // 🔴 Arno (05/12/2026) — avant : « Date de la dernière… »
    expect(descripteur('derniereAg')?.libelle).toBe(LIBELLE_DERNIERE_AG);
    expect(LIBELLE_DERNIERE_AG).toBe(LIBELLE_AG);
    expect(descripteur('porte')?.libelle).toBe(LIBELLE_PORTE);
    expect(LIBELLE_PORTE).toBe('N° de porte (si numéro affiché sur la porte)');
  });
  it('la page : « ordinaire » en ROUGE, « (si concerné) » après précision d’accès et surface extérieure', () => {
    const h = pageFormulaire({ adresse: 'x', prenom: null, nom: 'N', civilite: 'M.', famille: 'logement', champs: ['derniereAg', 'precisionAcces', 'surfaceExterieureM2'],
      action: '/a', actionArret: '/b', csrf: 'c' });
    expect(h).toContain('Dernière assemblée générale <span class="cpl-ordinaire">ordinaire</span></span>');
    expect(h).toContain('>Précision d’accès (si concerné)</span>');
    expect(h).toContain('>Surface extérieure (m²) (si concerné)</span>');
    expect(libellePage(descripteur('etage')!)).toBe('Étage');
    expect(h).toContain('.cpl-ordinaire{color:var(--color-svv-red);font-weight:800}');
  });
  it('le mail : « ORDINAIRE » en majuscules en texte brut, en ROUGE dans le HTML ; l’encart « Logement loué »', () => {
    expect(texteDemande(D)).toContain('  – Logement loué : N° de porte (si numéro affiché sur la porte), dernière assemblée générale ORDINAIRE');
    expect(htmlDemande(D, '')).toContain('dernière assemblée générale <span style="color:#a30402;font-weight:bold">ordinaire</span>');
  });
  it('l’encart unique : le titre selon la famille ; sans famille, « Le bien loué »', () => {
    expect(['logement', 'local', 'parking', null].map((f) => titreBienPrincipal(f as never))).toEqual(['Logement loué', 'Local loué', 'Parking loué', 'Le bien loué']);
    expect(groupesRubriques(['etage', 'surfaceCarrezM2', 'numLotCopro', 'dpeClasse'], { famille: 'local' }).map((g) => g.titre)).toEqual(['Local loué', 'Caractéristiques complémentaires']);
  });
});

describe('🔴 iPhone : aucun champ ne déborde ; les champs côte à côte s’alignent', () => {
  it('les dates : largeur 100 %, largeur minimale nulle, apparence neutre ; tous les champs bornés à leur encart', () => {
    expect(CSS_CHAMPS_COMPLEMENT).toContain('.cpl-champ input[type="date"]{-webkit-appearance:none;appearance:none;display:block;width:100%;min-width:0;');
    expect(CSS_CHAMPS_COMPLEMENT).toContain('.cpl-champ input,.cpl-champ select,.cpl-champ textarea{min-width:0;max-width:100%}');
    expect(CSS_CHAMPS_COMPLEMENT).toContain('grid-template-rows:subgrid');
  });
});

describe('🔴 le bouton du mail : pleine largeur sur téléphone, 480 px au plus, en tableau (compatible messageries, mode sombre)', () => {
  it('premier envoi, rappel et copie (désactivé, gris)', () => {
    for (const h of [htmlDemande(D, ''), htmlDemande({ ...D, relance: 1 }, '')]) {
      expect(h).toContain('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:480px;');
      expect(h).toMatch(/<td align="center" bgcolor="#a30402" style="background-color:#a30402;border-radius:10px"><a href="https:\/\/x\/complement\/J" target="_blank" style="display:block;/);
    }
    const copie = htmlDemande({ ...D, copieControle: true, lien: null, lienArret: null }, '');
    expect(copie).toContain('bgcolor="#9aa0a6"');
    expect(copie).toContain('Compléter mon dossier (lien désactivé)');
    expect(boutonMail('https://x', 'Go')).not.toMatch(/display:flex|grid|var\(/);
  });
});
