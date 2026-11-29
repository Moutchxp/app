import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { accordContact, accorde } from './accordContact';
import { boutonDepart, departEnLignes, type ContactForm } from './syndics';
import { phraseRattachement } from '../../(admin)/admin/(protected)/gestion/ContactsSyndicCopropriete';

/** 🔴 (Arno, 29/11/2026, 20h59, point 2) l'accord selon la civilité — une seule fonction, pour tous les messages qui parlent d'un contact. */
describe('accordContact', () => {
  it('Mme → « Elle », « e » ; M. → « Il » ; sans civilité → « Ce contact », sans pronom', () => {
    expect(accordContact('Mme')).toEqual({ sujet: 'Elle', pronom: 'elle', e: 'e' });
    expect(accordContact('M.')).toEqual({ sujet: 'Il', pronom: 'il', e: '' });
    expect([accordContact(null), accordContact(''), accordContact(undefined)].map((a) => a.sujet)).toEqual(['Ce contact', 'Ce contact', 'Ce contact']);
    expect([accorde('Mme', 'rattaché'), accorde('M.', 'rattaché'), accorde(null, 'Rattaché')]).toEqual(['rattachée', 'rattaché', 'Rattaché']);
  });
  it('« Ne travaille plus ici » passe par elle (question, annonce, bouton)', () => {
    const c = (civilite: 'M.' | 'Mme' | null) => ({ cle: 'k', id: 1, titreChoix: '', titreLibre: '', prenom: 'Léa', nom: 'Durand', civilite, coordonnees: [], tousImmeubles: false, immeubles: [] }) as ContactForm;
    expect(departEnLignes(c('Mme'), 'S', []).annonce).toBe('Elle sera retirée du catalogue des contacts du syndic.');
    expect(departEnLignes(c(null), 'S', []).annonce).toBe('Ce contact sera retiré du catalogue des contacts du syndic.');
    expect([boutonDepart(c('M.')), boutonDepart(c('Mme')), boutonDepart(c(null))]).toEqual(['Oui, il ne travaille plus ici', 'Oui, elle ne travaille plus ici', 'Oui, ne travaille plus ici']);
  });
  it('la phrase de création suit la civilité choisie', () => {
    expect(phraseRattachement('Résidence _TEST', 'Mme')).toBe('Sera rattachée à la copropriété Résidence _TEST et ajoutée à l’annuaire du syndic');
    expect(phraseRattachement('', 'M.')).toBe('Sera rattaché à cette copropriété et ajouté à l’annuaire du syndic');
  });
  it('chaque message qui parle d’un contact l’emploie (garde)', () => {
    const P = 'app/(admin)/admin/(protected)/gestion/';
    const lire = (f: string) => readFileSync(`${process.cwd()}/${P}${f}`, 'utf8');
    expect(lire('ContactsSyndicCopropriete.tsx')).toContain('{accordContact(aDetacher.civilite).sujet} reste dans l’annuaire de {syndicNom}.');
    expect(lire('ContactsSyndicCopropriete.tsx')).toContain('phraseRattachement(copropriete, nouveau.brouillon.civilite)');
    expect(lire('DoublonEmailSyndic.tsx')).toContain("accorde(d.existant.civilite, 'Rattaché')");
    const f = lire('FicheSyndic.tsx');
    for (const x of ["`${accordContact(c.civilite).sujet} n’est ${accorde(c.civilite, 'affecté')} à aucune copropriété.`", "Déjà {accorde(c.civilite, 'rattaché')} à :",
      "`Sera ${accorde(c.civilite, 'rattaché')} à :` : `${accorde(c.civilite, 'Rattaché')} à :`", "Sera {accorde(c.civilite, 'rattaché')} à :"]) expect(f).toContain(x);
    expect(f).not.toContain("'Il n’est affecté à aucune copropriété.'");
  });
});
