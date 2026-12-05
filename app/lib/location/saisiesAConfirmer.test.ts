// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { digicodeToutEnLettres, digicodesToutEnLettres, etageInhabituel, motifConfirmationPage, motifNonConfirme, questionConfirmation, refusDigicodesBien, sorteConfirmation } from './saisiesAConfirmer';
import { verifierChampsBien } from './locationBien';
import { verifierAnnexesSaisies } from './bienComplet';
import { validerReponse } from './complement/catalogue';
import { confirmesAuDepot } from './complement/traitementRepo';
import { pageFormulaire, SCRIPT_CONFIRMATIONS } from './complement/rendu';

/**
 * 🔴🔴 Arno (05/12/2026) — « L'étage accepte des lettres (« fdgdte » a été enregistré). C'est illogique. » L'étage : un nombre de −5 à 60 ou « RDC » ; toute
 * autre valeur, et un digicode sans aucun chiffre, ne s'enregistrent que CONFIRMÉS (modale « Modifier » / « Confirmer ») ; le serveur refuse sans l'indicateur.
 */
const AUJ = '2026-12-05';

describe('les règles (module pur)', () => {
  it('l’étage : un entier de −5 à 60, « RDC » (ou rez-de-chaussée) passent ; le reste est inhabituel ; vide : rien à dire', () => {
    expect(['3', '-1', '0', '60', '-5', ' 4 ', 'RDC', 'rdc', 'Rez-de-chaussée', ''].map(etageInhabituel)).toEqual(Array(10).fill(false));
    expect(['fdgdte', 'Entresol', 'Sous-sol', '3e', '61', '-6', '2,5'].map(etageInhabituel)).toEqual(Array(7).fill(true));
  });
  it('le digicode : QUE des lettres (aucun chiffre) → à confirmer ; un chiffre suffit ; vide ou # * : rien à dire', () => {
    expect(['ABCD', 'abc d', 'ÉCOLE'].map(digicodeToutEnLettres)).toEqual([true, true, true]);
    expect(['AB12', '1234', '4B', '', '#*', '#A1'].map(digicodeToutEnLettres)).toEqual([false, false, false, false, false, false]);
  });
  it('les clés : l’étage du bien et d’une annexe, le digicode ; rien d’autre', () => {
    expect(['etage', 'annexe_4812_parking_etage', 'digicode', 'porte', 'etage_confirme', 'annexe_4812_parking_porte'].map(sorteConfirmation))
      .toEqual(['etage', 'etage', 'digicode', null, null, null]);
  });
  it('les textes de la modale, exactement', () => {
    expect(questionConfirmation('etage', ' Entresol ')).toBe('L’étage est normalement un nombre. Vous avez saisi « Entresol ». Confirmez-vous cette valeur ?');
    expect(questionConfirmation('digicode', 'AB CD')).toBe('Ce digicode ne contient que des lettres (« ABCD »). Un digicode comporte généralement des chiffres. Confirmez-vous ce code ?');
  });
});

describe('le SERVEUR refuse une valeur inhabituelle non confirmée', () => {
  it('le bien et ses annexes (`verifierChampsBien`, `verifierAnnexesSaisies`) : texte refusé sans `etageConfirme`, accepté avec ; nombre et RDC sans rien', () => {
    expect(verifierChampsBien({ etage: 'fdgdte' })).toEqual({ ok: false, motif: motifNonConfirme('etage', 'fdgdte') });
    expect(verifierChampsBien({ etage: 'Entresol', etageConfirme: true })).toMatchObject({ ok: true, valeurs: { etage: 'Entresol' } });
    expect(verifierChampsBien({ etage: 'Entresol', etageConfirme: 'oui' }).ok).toBe(false); // seul `true` vaut confirmation
    expect([verifierChampsBien({ etage: '3' }), verifierChampsBien({ etage: 'RDC' }), verifierChampsBien({ etage: '-2' }), verifierChampsBien({})].map((v) => v.ok)).toEqual([true, true, true, true]);
    expect(verifierAnnexesSaisies([{ categorie: 'cave', etage: 'Sous-sol' }]).ok).toBe(false);
    expect(verifierAnnexesSaisies([{ categorie: 'cave', etage: 'Sous-sol', etageConfirme: true }]).ok).toBe(true);
  });
  it('les digicodes du formulaire du bien : un code sans chiffre refusé sans `digicodeConfirme` ; « aucun » ou un code chiffré : rien', () => {
    const d = { commun: { code: 'ABCD', aucun: false }, codeBatiment: null, autres: [{ code: { code: '12A', aucun: false } }] };
    expect(digicodesToutEnLettres(d)).toEqual(['ABCD']);
    expect(refusDigicodesBien(d, undefined)).toBe(motifNonConfirme('digicode', 'ABCD'));
    expect(refusDigicodesBien(d, true)).toBeNull();
    expect(refusDigicodesBien({ commun: { code: '', aucun: true }, codeBatiment: { code: '4512', aucun: false }, autres: [] }, undefined)).toBeNull();
    expect(refusDigicodesBien(null, undefined)).toBeNull();
  });
  it('le suivi et la page du propriétaire (`validerReponse`) : refusé sans `<clé>_confirme` = « 1 », accepté avec ; l’indicateur d’une clé non demandée est un intrus', () => {
    expect(validerReponse(['etage'], { etage: 'Sous-sol' }, AUJ)).toEqual({ ok: false, raison: 'valeur', cles: ['etage'], erreurs: { etage: motifConfirmationPage('etage', 'Sous-sol') } });
    expect(validerReponse(['etage'], { etage: 'Sous-sol', etage_confirme: '1' }, AUJ)).toEqual({ ok: true, valeurs: { etage: 'Sous-sol' } });
    expect(validerReponse(['etage'], { etage: 'RDC' }, AUJ)).toEqual({ ok: true, valeurs: { etage: 'RDC' } });
    expect(validerReponse(['digicode'], { digicode: 'abcd' }, AUJ)).toMatchObject({ ok: false, erreurs: { digicode: motifConfirmationPage('digicode', 'abcd') } });
    expect(validerReponse(['digicode'], { digicode: 'abcd', digicode_confirme: '1' }, AUJ)).toEqual({ ok: true, valeurs: { digicode: 'ABCD' } });
    expect(validerReponse(['annexe_77_cave_etage'], { annexe_77_cave_etage: 'Entresol', annexe_77_cave_etage_confirme: '1' }, AUJ)).toEqual({ ok: true, valeurs: { annexe_77_cave_etage: 'Entresol' } });
    expect(validerReponse(['porte'], { porte: '3', etage_confirme: '1' }, AUJ)).toMatchObject({ ok: false, raison: 'champ' });
  });
  it('le TRAITEMENT d’une réponse déposée (la base n’accepte que les clés demandées) : la page n’a déposé qu’une valeur confirmée — elle passe la revalidation', () => {
    const champs = confirmesAuDepot(['etage', 'digicode', 'porte'], { etage: 'Entresol', digicode: 'ABCD', porte: '' });
    expect(champs).toEqual({ etage: 'Entresol', digicode: 'ABCD', porte: '', etage_confirme: '1', digicode_confirme: '1' });
    expect(validerReponse(['etage', 'digicode', 'porte'], champs, AUJ)).toEqual({ ok: true, valeurs: { etage: 'Entresol', digicode: 'ABCD' } });
  });
});

describe('la page du propriétaire : bouton « RDC », modale de confirmation (script maison), case « Je confirme » sans script', () => {
  const PAGE = { adresse: '1 rue X', prenom: null, nom: 'N', civilite: 'M.', famille: 'logement' as const, action: '/a', actionArret: '/b', csrf: 'c' };
  const monter = (h: string): void => {
    document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(h)![1]!.replace(/<script>[\s\S]*?<\/script>/g, '');
    new Function(SCRIPT_CONFIRMATIONS)();
  };
  afterEach(() => { document.body.innerHTML = ''; });
  const envoyer = (): { arrete: boolean } => {
    const f = document.querySelector('form') as HTMLFormElement;
    const e = new Event('submit', { cancelable: true, bubbles: true });
    f.dispatchEvent(e);
    return { arrete: e.defaultPrevented };
  };
  const saisir = (el: HTMLInputElement, v: string): void => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };

  it('l’étage : « RDC » à côté du champ ; un champ caché de confirmation ; la modale cachée, une fois par page', () => {
    const h = pageFormulaire({ ...PAGE, champs: ['etage', 'digicode'] });
    expect(h).toMatch(/<span class="cpl-etage-ligne">[\s\S]*name="etage"[\s\S]*<button type="button" class="cpl-rdc" data-rdc-pour="cpl-etage" aria-label="Rez-de-chaussée">RDC<\/button><\/span>/);
    expect(h).toContain('<input type="hidden" name="etage_confirme" value="" data-confirme-pour="cpl-etage">');
    expect(h).toContain('<input type="hidden" name="digicode_confirme" value="" data-confirme-pour="cpl-digicode">');
    expect(h.match(/data-confirmation hidden/g)).toHaveLength(1);
    expect(h).toContain(`<script>${SCRIPT_CONFIRMATIONS}</script>`);
    expect(SCRIPT_CONFIRMATIONS).not.toMatch(/https?:\/\/|innerHTML|eval\(|\.style\b|setAttribute\('style'/);
    // sans étage ni digicode : ni modale ni script
    expect(pageFormulaire({ ...PAGE, champs: ['porte'] })).not.toContain('data-confirmation');
  });

  it('« RDC » pose la valeur ; un nombre part sans modale', () => {
    monter(pageFormulaire({ ...PAGE, champs: ['etage'] }));
    (document.querySelector('[data-rdc-pour]') as HTMLButtonElement).click();
    expect((document.querySelector('input[name="etage"]') as HTMLInputElement).value).toBe('RDC');
    expect(envoyer().arrete).toBe(false);
    saisir(document.querySelector('input[name="etage"]') as HTMLInputElement, '4');
    expect(envoyer().arrete).toBe(false);
  });

  it('un étage en lettres : l’envoi s’arrête, la question s’affiche ; « Modifier » rend la main ; « Confirmer » pose l’indicateur et renvoie', () => {
    monter(pageFormulaire({ ...PAGE, champs: ['etage', 'digicode'] }));
    const etage = document.querySelector('input[name="etage"]') as HTMLInputElement;
    const voile = document.querySelector('[data-confirmation]') as HTMLElement;
    saisir(etage, 'Entresol');
    expect(envoyer().arrete).toBe(true);
    expect([voile.hidden, voile.querySelector('[data-conf-texte]')!.textContent]).toEqual([false, 'L’étage est normalement un nombre. Vous avez saisi « Entresol ». Confirmez-vous cette valeur ?']);
    (voile.querySelector('[data-conf-modifier]') as HTMLButtonElement).click();
    expect([voile.hidden, document.activeElement === etage]).toEqual([true, true]);
    expect(envoyer().arrete).toBe(true);
    let renvoye = 0;
    (document.querySelector('form') as HTMLFormElement).requestSubmit = () => { renvoye += 1; };
    (voile.querySelector('[data-conf-confirmer]') as HTMLButtonElement).click();
    expect([voile.hidden, (document.querySelector('input[name="etage_confirme"]') as HTMLInputElement).value, renvoye]).toEqual([true, '1', 1]);
    expect(envoyer().arrete).toBe(false);
    // une nouvelle frappe efface la confirmation
    saisir(etage, 'Mezzanine');
    expect((document.querySelector('input[name="etage_confirme"]') as HTMLInputElement).value).toBe('');
    // le digicode tout en lettres : sa propre question
    saisir(etage, '2');
    saisir(document.querySelector('input[name="digicode"]') as HTMLInputElement, 'ABCD');
    expect(envoyer().arrete).toBe(true);
    expect(voile.querySelector('[data-conf-texte]')!.textContent).toBe('Ce digicode ne contient que des lettres (« ABCD »). Un digicode comporte généralement des chiffres. Confirmez-vous ce code ?');
  });

  it('SANS script (refus du serveur) : la valeur revient avec le message et la case « Je confirme l’étage « … » »', () => {
    const h = pageFormulaire({ ...PAGE, champs: ['etage'], saisie: { valeurs: { etage: 'Entresol' }, erreurs: { etage: motifConfirmationPage('etage', 'Entresol') } } });
    expect(h).toContain('<label class="cpl-confirme"><input type="checkbox" name="etage_confirme" value="1" data-confirme-pour="cpl-etage"> Je confirme l’étage « Entresol »</label>');
    expect(h).not.toContain('<input type="hidden" name="etage_confirme"');
    // la case cochée vaut confirmation pour le script aussi
    monter(h);
    (document.querySelector('input[name="etage_confirme"]') as HTMLInputElement).checked = true;
    expect(envoyer().arrete).toBe(false);
  });
});

describe('« Modifier » : la valeur actuelle, telle que le champ rouvert la reçoit', () => {
  it('oui / non, nombre à la française, date, adresse (à choisir de nouveau), rien', async () => {
    const { saisieDe } = await import('./complement/suiviRepo');
    expect(saisieDe('copropriete', true)).toEqual({ copropriete: 'oui' });
    expect(saisieDe('surfaceCarrezM2', 41.8)).toEqual({ surfaceCarrezM2: '41,8' });
    expect(saisieDe('surfaceCarrezM2', '52.4')).toEqual({ surfaceCarrezM2: '52,4' });
    expect(saisieDe('etage', 'Entresol')).toEqual({ etage: 'Entresol' });
    expect(saisieDe('dpeDate', '2024-03-01')).toEqual({ dpeDate: '2024-03-01' });
    expect(saisieDe('adresseResidence', { voie: '1 rue X', codePostal: '75011', commune: 'Paris' })).toEqual({ adresseResidence_saisie: '1 rue X, 75011 Paris' });
    expect([saisieDe('etage', null), saisieDe('etage', '')]).toEqual([{}, {}]);
  });
});
