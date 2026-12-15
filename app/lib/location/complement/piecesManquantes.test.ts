// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { confirmationHtml, CSP_PUBLIQUE, MOTS_PIECES_MANQUANTES, pageFormulaire, SCRIPT_PIECES } from './rendu';
import { piecesNonJointes } from './pieces';
import { htmlRecap, ROUGE_ECART, texteRecap, type DonneesRecap } from './recapitulatif';
import { createHash } from 'node:crypto';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026, après-midi) LA FENÊTRE DES PIÈCES MANQUANTES ═══════════════════════════════════════════════════════════════════════════════
 * « Lorsqu'un propriétaire instruit une date d'un document à retourner et qu'il ne le joint pas à sa réponse, alors lorsqu'il valide avec le bouton "Envoyer mes
 * informations" une modale s'affiche avec un message d'alerte qui lui indique les pièces jointes manquantes (uniquement celles dont il vient de saisir une date
 * et dont il n'a pas joint la pièce jointe) ; dans cette modale il peut soit revenir en arrière pour corriger les oublis ou valider l'envoi sans les pièces
 * jointes manquantes. » — la VRAIE page (`pageFormulaire`) et ses VRAIS scripts, dans un navigateur simulé ; le récapitulatif.
 */
const BASE = { adresse: '10 rue _TEST PIECES, 92400 Courbevoie', prenom: 'Camille', nom: '_TEST', civilite: 'Mme', action: '#', actionArret: '#', csrf: 'x', pieces: true,
  famille: 'logement' as const, champs: ['agoDerniere', 'agoProchaine', 'decompteCloture', 'decompteAgo', 'pnoDateAnniversaire'] };
const PRE = { agoDerniere: '2026-06-12', agoProchaine: '2027-06-10', decompteAgo: '2026-06-12' };

/** La page dans le document : le navigateur simulé joue SES scripts, dans l'ordre de la page ; chaque envoi est noté (arrêté ou parti). */
function monter(o: { preRemplies?: Record<string, string>; champs?: string[] } = {}) {
  const html = pageFormulaire({ ...BASE, ...o });
  document.open(); document.write(html); document.close();
  const envois: boolean[] = [];
  const f = document.querySelector('form[enctype]') as HTMLFormElement;
  // le dernier écouteur : note l'envoi (arrêté ou non) et l'arrête toujours (le navigateur simulé ne navigue pas)
  f.addEventListener('submit', (e) => { envois.push(e.defaultPrevented); e.preventDefault(); });
  const voile = document.querySelector('[data-pieces-manquantes]') as HTMLElement;
  const remplir = (nom: string, v: string) => { (f.querySelector(`[name="${nom}"]`) as HTMLInputElement).value = v; };
  const joindre = (cle: string) => { Object.defineProperty(f.querySelector(`[name="piece_${cle}"]`), 'files', { value: [new File(['x'], 'p.pdf')] }); };
  const envoyer = () => { f.requestSubmit(); };
  const liste = () => [...voile.querySelectorAll('[data-pm-liste] li')].map((x) => x.textContent);
  return { html, f, voile, remplir, joindre, envoyer, liste, envois };
}
afterEach(() => { document.open(); document.write('<!doctype html><html><body></body></html>'); document.close(); });

describe('🔴🔴 la page : la fenêtre, cachée ; son script, autorisé par son empreinte', () => {
  it('une fois par page qui a des pièces ; les noms des pièces sur leur champ ; la date connue marquée sur le sien', () => {
    const html = pageFormulaire({ ...BASE, preRemplies: PRE });
    expect(html.match(/data-pieces-manquantes hidden/g)).toHaveLength(1);
    expect(html.split(SCRIPT_PIECES)).toHaveLength(2);
    expect(html).toContain(`<script>${SCRIPT_PIECES}</script>`);
    expect(CSP_PUBLIQUE).toContain(`'sha256-${createHash('sha256').update(SCRIPT_PIECES, 'utf8').digest('base64')}'`);
    expect([...html.matchAll(/data-piece-nom="([^"]+)"/g)].map((m) => m[1])).toEqual(['PV de l’assemblée générale', 'Convocation à l’assemblée générale', 'Attestation d’assurance PNO', 'Le décompte de charges']);
    expect(html).toContain('name="agoDerniere" value="2026-06-12"');
    expect(html).toMatch(/name="agoDerniere" value="2026-06-12"[^>]*data-pre-remplie-valeur="2026-06-12"/);
    // sans pièces jointes en service : ni fenêtre, ni script
    const sans = pageFormulaire({ ...BASE, pieces: false });
    expect([sans.includes('data-pieces-manquantes'), sans.includes(SCRIPT_PIECES)]).toEqual([false, false]);
  });
});

describe('🔴🔴 à l’envoi : seulement les pièces dont l’information vient d’être SAISIE sans le document', () => {
  it('une date saisie sans son document : la fenêtre, avec CETTE pièce seulement ; « Revenir compléter » rend la main, rien n’est parti', () => {
    const p = monter();
    p.remplir('agoDerniere', '2026-06-15');
    p.envoyer();
    expect([p.voile.hidden, p.liste(), p.envois]).toEqual([false, ['PV de l’assemblée générale'], [true]]);
    expect(p.voile.querySelector('h2')?.textContent).toBe(MOTS_PIECES_MANQUANTES.titre);
    (p.voile.querySelector('[data-pm-revenir]') as HTMLButtonElement).click();
    expect(p.voile.hidden).toBe(true);
    expect(document.activeElement).toBe(p.f.querySelector('[name="piece_agoDerniere"]'));
    // rien n'est perdu
    expect((p.f.querySelector('[name="agoDerniere"]') as HTMLInputElement).value).toBe('2026-06-15');
  });
  it('« Envoyer sans ces pièces » : le formulaire part', () => {
    const p = monter();
    p.remplir('agoDerniere', '2026-06-15'); p.remplir('pnoDateAnniversaire', '2027-03-15');
    p.envoyer();
    expect(p.liste()).toEqual(['PV de l’assemblée générale', 'Attestation d’assurance PNO']);
    (p.voile.querySelector('[data-pm-envoyer]') as HTMLButtonElement).click();
    expect([p.voile.hidden, p.envois]).toEqual([true, [true, false]]);
  });
  /* 🔴🔴 (Arno, 15/12/2026, soir) « INVERSER les styles. « Revenir compléter » = bouton principal (rouge plein) et focus par défaut ; « Envoyer sans ces
     pièces » = bouton secondaire (contour). Libellés et comportement inchangés. » */
  it('« Revenir compléter » = le bouton principal (rouge plein, à la place du principal, focus d’office) ; « Envoyer sans ces pièces » = le secondaire (contour)', () => {
    const p = monter();
    const revenir = p.voile.querySelector('[data-pm-revenir]') as HTMLButtonElement;
    const sans = p.voile.querySelector('[data-pm-envoyer]') as HTMLButtonElement;
    // les libellés et leur ordre dans la page : inchangés (le script et le clavier aussi)
    expect([...p.voile.querySelectorAll('.cpl-conf-actions button')].map((b) => b.textContent)).toEqual([MOTS_PIECES_MANQUANTES.revenir, MOTS_PIECES_MANQUANTES.envoyer]);
    expect([revenir.className, sans.className]).toEqual(['cpl-conf-bouton cpl-conf-bouton--principal', 'cpl-conf-bouton']);
    // le rouge plein du principal ; le principal à sa place (à droite ; en tête sous 480 px), comme dans la confirmation existante
    expect(p.html).toContain('.cpl-conf-bouton--confirmer,.cpl-conf-bouton--principal{background:var(--color-svv-red);border-color:var(--color-svv-red);color:#fff}');
    expect(p.voile.querySelector('.cpl-conf-actions')?.className).toBe('cpl-conf-actions cpl-conf-actions--principal-d-abord');
    expect(p.html).toContain('.cpl-conf-actions.cpl-conf-actions--principal-d-abord{flex-direction:row-reverse;justify-content:flex-start}');
    expect(p.html).toContain('@media (max-width:480px){.cpl-conf-actions.cpl-conf-actions--principal-d-abord{flex-direction:column}}');
    // le focus d'office, à l'ouverture : « Revenir compléter »
    p.remplir('agoDerniere', '2026-06-15'); p.envoyer();
    expect([p.voile.hidden, document.activeElement === revenir]).toEqual([false, true]);
    // la confirmation existante, inchangée : son principal reste « Confirmer », dernier, sans la classe de la fenêtre
    expect(confirmationHtml()).toContain('<div class="cpl-conf-actions"><button type="button" class="cpl-conf-bouton" data-conf-modifier>');
    expect(confirmationHtml()).toContain('class="cpl-conf-bouton cpl-conf-bouton--confirmer" data-conf-confirmer>');
  });
  it('rien ne manque (pièce jointe, ou aucune date saisie) : pas de fenêtre, le formulaire part', () => {
    const p = monter();
    p.remplir('agoDerniere', '2026-06-15'); p.joindre('agoDerniere');
    p.envoyer();
    expect([p.voile.hidden, p.envois]).toEqual([true, [false]]);
    const q = monter();
    q.envoyer();
    expect([q.voile.hidden, q.envois]).toEqual([true, [false]]);
  });
  it('les dates CONNUES pré-remplies laissées telles quelles ne comptent pas ; le décompte compte dès que sa date de clôture est donnée', () => {
    const p = monter({ preRemplies: PRE });
    p.envoyer();
    expect([p.voile.hidden, p.envois]).toEqual([true, [false]]);
    const q = monter({ preRemplies: PRE });
    q.remplir('decompteCloture', '31/12');
    q.envoyer();
    expect([q.voile.hidden, q.liste()]).toEqual([false, ['Le décompte de charges']]);
  });
});

describe('🔴🔴 avec la confirmation de l’étage : les deux fenêtres se suivent, jamais ensemble', () => {
  it('un étage inhabituel ET une pièce manquante : d’abord « Vérifiez cette information » ; confirmé, puis la fenêtre des pièces', () => {
    const p = monter({ champs: ['etage', 'agoDerniere'] });
    const conf = document.querySelector('[data-confirmation]') as HTMLElement;
    p.remplir('etage', '99'); p.remplir('agoDerniere', '2026-06-15');
    p.envoyer();
    expect([conf.hidden, p.voile.hidden, p.envois]).toEqual([false, true, [true]]);
    (conf.querySelector('[data-conf-confirmer]') as HTMLButtonElement).click();
    expect([conf.hidden, p.voile.hidden, p.liste(), p.envois]).toEqual([true, false, ['PV de l’assemblée générale'], [true, true]]);
    (p.voile.querySelector('[data-pm-envoyer]') as HTMLButtonElement).click();
    expect(p.envois).toEqual([true, true, false]);
  });
});

describe('🔴🔴 le récapitulatif à gestion@ dit « Envoyé sans : … » (la même règle)', () => {
  it('les informations saisies sans leur pièce ; jamais une pièce jointe, ni une date connue laissée telle quelle', () => {
    expect(piecesNonJointes({ agoDerniere: '2026-06-15', agoProchaine: '2027-06-10', pnoDateAnniversaire: '2027-03-15', etage: '2' }, ['pnoDateAnniversaire'], PRE))
      .toEqual(['PV de l’assemblée générale']);
    expect(piecesNonJointes({ decompteCloture: '31/12', decompteAgo: '2026-06-12' }, [], PRE)).toEqual(['Le décompte de charges']);
    expect(piecesNonJointes({ agoDerniere: '2026-06-12' }, [], PRE)).toEqual([]);
  });
  it('la ligne, en rouge, sous les pièces jointes', () => {
    const d: DonneesRecap = { nom: '_TEST', prenom: 'Camille', email: null, adresse: '10 rue _TEST PIECES', reference: null, informations: [], commentaire: null, pieces: [], jointes: [],
      sans: ['PV de l’assemblée générale', 'Le décompte de charges'], lienSuivi: 'https://x', lienPiece: (id) => `https://x/${id}` };
    expect(texteRecap(d)).toContain('⚠ Envoyé sans : PV de l’assemblée générale, Le décompte de charges');
    expect(htmlRecap(d)).toContain(`<span style="color:${ROUGE_ECART};font-weight:700" data-envoye-sans>⚠ Envoyé sans : PV de l’assemblée générale, Le décompte de charges</span>`);
    expect(htmlRecap({ ...d, sans: [] })).not.toContain('data-envoye-sans');
  });
});
