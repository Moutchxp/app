// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EchangesLigne } from './EchangesVingt';
import { brouillonReponseDuSuivi } from './MailVingtPourcent';
import { MENTION_REPLI_SUR_REPONDRE } from '../../../../lib/gestion/redaction';
import { etatEnveloppe } from '../../../../lib/location/enveloppeConversation';
import type { MessageDeFil } from '../../../../lib/gestion/carteRepo';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) « on doit être en capacité de répondre à tous les mails reçus sur l'ensemble des natures de suivis avec les 3 boutons Répondre,
 * Répondre à tous, Transférer […] depuis tous les suivis (20 %, entretien, assurance locataire, PNO et taxe foncière). » La vraie carte de la boîte
 * (`MessageConversation`) et le composant commun des trois gestes ; routes simulées : rien n'est envoyé. ══
 */
vi.mock('../gestion/chargerCorps', () => ({ chargerCorpsDuMessage: async () => ({ texte: '_TEST réponse fictive.', html: null, cssMail: '' }) }));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LOC = 'app/(admin)/admin/(protected)/location';
const lire = (f: string): string => readFileSync(`${LOC}/${f}`, 'utf8');

describe('🔴🔴 les cinq suivis de la Location prennent le contexte d’écriture (les trois gestes y sont branchés)', () => {
  it.each([['vingt-pourcent', 'PageVingtPourcent'], ['entretiens', 'PageEntretiens'], ['assurance-locataire', 'PageSuivi'], ['assurance-pno', 'PageSuivi'], ['taxe-fonciere', 'PageSuivi']])(
    '/admin/location/%s → %s, qui passe `mail` (le contexte de la boîte Gestion) à l’écran', (route, composant) => {
      expect(lire(`${route}/page.tsx`)).toContain(composant);
      const page = lire(composant === 'PageVingtPourcent' ? 'VingtPourcentPage.tsx' : 'EntretiensPage.tsx');
      const corps = page.slice(page.indexOf(`export function ${composant}`));
      expect(corps.slice(0, corps.indexOf('\n}\n'))).toMatch(/mail=\{mail/);
      if (composant !== 'PageVingtPourcent') expect(page).toContain('mail: mailVingtDuContexte(redaction, onGeste)');
    });
  it('l’écran des suivis donne « Répondre » aux Échanges dès que `mail` est là (le même branchement que les 20 %)', () => {
    const src = lire('MailEntretien.tsx');
    expect(src.replace(/\s+/g, ' ')).toContain('onRepondre={mail != null ? (voie, m, filId, corps) => { setReponse((r) => ({ b: brouillonReponseDuSuivi(');
  });
});

const M = (messageId: number, sens: 'recu' | 'envoye', de: string, recuLe: string, o: Partial<MessageDeFil> = {}): MessageDeFil => ({
  messageId, sens, de, deNom: sens === 'recu' ? '_TEST Locataire' : 'Gestion', recuLe, objet: sens === 'recu' ? 'RE: _TEST ENVELOPPE g' : '_TEST ENVELOPPE g — mail 1',
  corps: null, extrait: '_TEST', pieces: [], html: null,
  destA: sens === 'recu' ? [{ adresse: 'gestion@criterimmo.fr', nom: null }, { adresse: 'a.jorel+env-g-conjoint@sansvisavis.com', nom: '_TEST Conjoint' }] : [{ adresse: 'a.jorel+env-g-proprio@sansvisavis.com', nom: null }],
  destCc: sens === 'recu' ? [{ adresse: 'a.jorel+env-g-copie@sansvisavis.com', nom: '_TEST Copie' }] : [], destinatairesFondus: null, ...o,
} as unknown as MessageDeFil);
const RECU = M(58574, 'recu', 'a.jorel+env-g-proprio@sansvisavis.com', '2026-11-28T14:05:00+01:00');
const ENVOYE = M(58573, 'envoye', 'gestion@criterimmo.fr', '2026-11-10T09:30:00+01:00');

let container: HTMLDivElement; let root: Root; let posts: string[];
beforeEach(() => {
  posts = [];
  global.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(String(u)); return { ok: true, status: 200, json: async () => ({ etat: 'ok' }) } as Response; }
    return { ok: true, status: 200, json: async () => ({ messages: [RECU, ENVOYE] }) } as Response;
  }) as unknown as typeof fetch;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => { root.unmount(); }); container.remove(); vi.restoreAllMocks(); });
const calmer = async () => { await act(async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); }); };

describe('🔴🔴 chaque mail déplié, REÇU comme ENVOYÉ, porte les trois gestes — le composant commun, sur une ligne', () => {
  it('Répondre / Répondre à tous / Transférer, sous le reçu et sous l’envoyé ; le geste remonte la voie, le mail et son fil', async () => {
    const gestes: Array<[string, number, number]> = [];
    await act(async () => {
      root.render(createElement(EchangesLigne, { l: { mails: [], echanges: { fils: [37276], nombre: 2, dernierLe: '2026-11-28T14:05' } } as never, maintenant: new Date('2026-12-03T12:00:00Z'),
        onRepondre: (voie, m, filId) => gestes.push([voie, m.messageId, filId]) }));
    });
    await calmer();
    for (const id of [58574, 58573]) {
      const entete = container.querySelector(`[data-vgp-echange="${id}"] .cnv-triangle`) as HTMLButtonElement;
      await act(async () => { entete.click(); }); await calmer();
      const rangee = container.querySelector(`[data-vgp-echange="${id}"] .rangee-repondre`)!;
      expect([...rangee.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Répondre', 'Répondre à tous', 'Transférer']);
      for (const b of rangee.querySelectorAll('button')) await act(async () => { (b as HTMLButtonElement).click(); });
    }
    expect(gestes).toEqual([['repondre', 58574, 37276], ['repondre_tous', 58574, 37276], ['transferer', 58574, 37276],
      ['repondre', 58573, 37276], ['repondre_tous', 58573, 37276], ['transferer', 58573, 37276]]);
    // aucun envoi : seul le « lu » de la boîte (la route de lecture) a pu être posé
    expect(posts.every((u) => u.endsWith('/lecture'))).toBe(true);
  });
});

describe('🔴🔴 les destinataires — le calcul commun de la boîte Gestion, le fil conservé', () => {
  const ctx = { adresseGestion: 'gestion@criterimmo.fr', signature: 'Gestion', signatureHtml: null } as never;
  const ligne = { lotId: 599, lotCle: null, logement: '5 rue _TEST Enveloppe G' };
  const marque = { entretien: { lotId: 599, proprietaireId: 392, modele: null } } as never;
  const rep = (voie: 'repondre' | 'repondre_tous' | 'transferer', m: MessageDeFil = RECU) => brouillonReponseDuSuivi(ligne, ctx, voie, m, 37276, { texte: 'x' }, marque);
  it('« Répondre » : à l’expéditeur seul', () => {
    expect([rep('repondre').a, rep('repondre').cc]).toEqual([['a.jorel+env-g-proprio@sansvisavis.com'], []]);
  });
  it('« Répondre à tous » : l’expéditeur, et en copie tous les À et Cc d’origine, SAUF nos adresses (gestion@, gestion.criterimmo@gmail.com)', () => {
    const m = M(1, 'recu', 'a.jorel+env-g-proprio@sansvisavis.com', '2026-11-28T14:05:00+01:00', {
      destA: [{ adresse: 'gestion@criterimmo.fr', nom: null }, { adresse: 'Gestion.Criterimmo@gmail.com', nom: null }, { adresse: 'a.jorel+env-g-conjoint@sansvisavis.com', nom: null }],
      destCc: [{ adresse: 'a.jorel+env-g-copie@sansvisavis.com', nom: null }] } as never);
    const b = rep('repondre_tous', m);
    expect([b.a, b.cc, b.destinatairesApproximatifs, b.repliSurRepondre]).toEqual([['a.jorel+env-g-proprio@sansvisavis.com'],
      ['a.jorel+env-g-conjoint@sansvisavis.com', 'a.jorel+env-g-copie@sansvisavis.com'], false, undefined]);
  });
  it('« Répondre à tous » sur NOTRE envoi : à ses destinataires (jamais à nous-mêmes)', () => {
    expect(rep('repondre_tous', ENVOYE).a).toEqual(['a.jorel+env-g-proprio@sansvisavis.com']);
  });
  it('destinataires vraiment inconnus : « Répondre à tous » = « Répondre », et la fenêtre le dit (ni masqué ni grisé)', () => {
    const b = rep('repondre_tous', M(2, 'recu', 'a.jorel+env-x@sansvisavis.com', '2026-11-28T14:05:00+01:00', { destA: null, destCc: null, destinatairesFondus: null } as never));
    expect([b.voie, b.a, b.cc, b.repliSurRepondre]).toEqual(['repondre_tous', ['a.jorel+env-x@sansvisavis.com'], [], true]);
    expect(MENTION_REPLI_SUR_REPONDRE).toBe('Destinataires du mail d’origine inconnus : « Répondre à tous » répond seulement à l’expéditeur. Ajoutez les autres à la main si besoin.');
    expect(readFileSync('app/(admin)/admin/(protected)/gestion/Redaction.tsx', 'utf8')).toContain("{brouillon.voie === 'repondre_tous' && brouillon.repliSurRepondre === true && (");
  });
  it('le fil conservé : « RE: » repris (pas doublé), en réponse à CE message, dans CE fil, le bien de la ligne pour cible, la marque du suivi', () => {
    const b = rep('repondre_tous');
    expect([b.objet, b.repondALeMessageId, b.filId]).toEqual(['RE: _TEST ENVELOPPE g', 58574, 37276]);
    expect(rep('repondre', ENVOYE).objet).toBe('Re: _TEST ENVELOPPE g — mail 1');
    expect(rep('transferer').objet).toMatch(/^Tr: /);
    expect(rep('transferer').a).toEqual([]);
    expect((b as unknown as { entretien: unknown }).entretien).toEqual({ lotId: 599, proprietaireId: 392, modele: null });
    expect(b.cibles).toHaveLength(1);
  });
  it('l’enveloppe compte la réponse dès son départ (mail parti pas encore relevé) puis une fois relevée — jamais deux fois', () => {
    const avant = etatEnveloppe([{ sens: 'envoye', le: '2026-11-10', vraiesPieces: 0 }, { sens: 'recu', le: '2026-11-28', vraiesPieces: 0 }])!;
    const partie = etatEnveloppe([{ sens: 'envoye', le: '2026-11-10', vraiesPieces: 0 }, { sens: 'recu', le: '2026-11-28', vraiesPieces: 0 }], 1)!;
    const relevee = etatEnveloppe([{ sens: 'envoye', le: '2026-11-10', vraiesPieces: 0 }, { sens: 'recu', le: '2026-11-28', vraiesPieces: 0 }, { sens: 'envoye', le: '2026-12-03', vraiesPieces: 0 }])!;
    expect([avant.nombre, partie.nombre, relevee.nombre, partie.envoyes]).toEqual([2, 3, 3, 2]);
  });
});

describe('🔴 (03/12/2026) « un destinataire par mail » : la même personne n’est pas comptée deux fois', () => {
  it('le propriétaire d’un bien vacant (la personne de la ligne ET un propriétaire) : « Répondre » à lui seul passe ; un second destinataire reste refusé', async () => {
    const { groupesUnDestinataire } = await import('../../../../lib/location/mailEntretien');
    const { refusUnLocataireParMail, MOTIF_LOCATAIRE_PAS_SEUL, MOTIF_DEUX_LOCATAIRES } = await import('../../../../lib/location/mailVingtPourcent');
    const l = { locataire: { emails: ['a.jorel+env-g-proprio@sansvisavis.com'] }, proprietaires: [{ emails: ['A.Jorel+env-g-proprio@sansvisavis.com'] }],
      contacts: { locataires: [], proprietaires: [{ email: 'a.jorel+env-g-proprio@sansvisavis.com' }] } } as never;
    expect(groupesUnDestinataire(l)).toEqual([['a.jorel+env-g-proprio@sansvisavis.com']]);
    expect(refusUnLocataireParMail(groupesUnDestinataire(l), ['a.jorel+env-g-proprio@sansvisavis.com'])).toBeNull();
    expect(refusUnLocataireParMail(groupesUnDestinataire(l), ['a.jorel+env-g-proprio@sansvisavis.com', 'a.jorel+env-g-copie@sansvisavis.com'])).toBe(MOTIF_LOCATAIRE_PAS_SEUL);
    // deux personnes distinctes restent deux
    const deux = { locataire: { emails: ['a@exemple.test'] }, proprietaires: [{ emails: ['b@exemple.test'] }] } as never;
    expect(refusUnLocataireParMail(groupesUnDestinataire(deux), ['a@exemple.test', 'b@exemple.test'])).toBe(MOTIF_DEUX_LOCATAIRES);
  });
});
