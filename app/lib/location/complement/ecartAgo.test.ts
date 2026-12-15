import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aidePreRemplie, decompteLaisseTelQuel, ecartDe, ecartsDeLaReponse, identiquesDeLaReponse, memeAnnee, MOTIF_ECART_A_TRANCHER, MOTIF_IDENTIQUE, phraseDecision, phraseEcart,
  preRemplissageLisible, quandFr, valeursPreRemplies } from './ecartAgo';
import { genererJeton, signerCsrf } from './jeton';
import { afficher, envoyer, type DepsPage } from './pagePublique';
import type { LecturePublique, PieceDeposee } from './publicRepo';
import { pageFormulaire } from './rendu';
import { htmlRecap, ROUGE_ECART, texteRecap, type DonneesRecap } from './recapitulatif';
import { lignesHistoriqueComplements } from './historiqueBien';

/**
 * ══ 🔴🔴 (Arno, 15/12/2026) LES DATES D'AGO PRÉ-REMPLIES, L'ÉCART SIGNALÉ ═════════════════════════════════════════════════════════════════════════════
 * « si on a déjà la date de la dernière AGO, on peut la laisser afficher pour rappeler au propriétaire de quelle AGO on parle (par contre si on n'a pas cette
 * date, il faut laisser le champ sans date saisie pour l'inviter à saisir la date). Par contre si le propriétaire modifie la date déjà enregistrée, il faut
 * l'indiquer dans le compte rendu/mail retourné par le propriétaire et cela doit aussi être indiqué dans l'écran de suivi […] ; on peut donc de notre côté
 * ignorer cette date si besoin, ou la confirmer et écraser la date de l'AGO de l'année déjà enregistrée dans le système. »
 * Ici : la règle (PURE), la page du propriétaire (base et stockage doublés), le récapitulatif, l'historique du bien. La base réelle : `ecartAgo.itest.ts`.
 */
const CONNUES = { derniere: '2026-06-12', prochaine: '2027-06-10' };
const AUCUNE = { derniere: null, prochaine: null };

describe('🔴🔴 le pré-remplissage : la date ENREGISTRÉE quand elle est connue, sinon le champ reste vide', () => {
  it('la dernière AGO et l’AGO du décompte : la dernière AGO tenue ; la prochaine : la prochaine officielle ; seulement les rubriques demandées', () => {
    expect(valeursPreRemplies(['agoDerniere', 'agoProchaine', 'decompteCloture', 'decompteAgo', 'etage'], CONNUES))
      .toEqual({ agoDerniere: '2026-06-12', agoProchaine: '2027-06-10', decompteAgo: '2026-06-12' });
    expect(valeursPreRemplies(['decompteAgo'], CONNUES)).toEqual({ decompteAgo: '2026-06-12' });
    expect(valeursPreRemplies(['agoProchaine'], { derniere: '2026-06-12', prochaine: null })).toBeNull();
  });
  it('aucune date connue : rien (les champs restent vides) ; aucune rubrique de date d’AGO : rien', () => {
    expect(valeursPreRemplies(['agoDerniere', 'agoProchaine', 'decompteAgo'], AUCUNE)).toBeNull();
    expect(valeursPreRemplies(['etage', 'surfaceM2'], CONNUES)).toBeNull();
  });
  it('lu de la base par la page publique : seules des dates d’AGO bien formées passent', () => {
    expect(preRemplissageLisible({ agoDerniere: '2026-06-12', etage: '3', decompteAgo: 'pas une date', agoProchaine: '2027-06-10' }))
      .toEqual({ agoDerniere: '2026-06-12', agoProchaine: '2027-06-10' });
    expect([preRemplissageLisible(null), preRemplissageLisible([]), preRemplissageLisible('x'), preRemplissageLisible({})]).toEqual([null, null, null, null]);
  });
});

describe('🔴🔴 l’ÉCART : une date différente de la date enregistrée ; identique ou inconnue : rien', () => {
  it('différente → la date enregistrée (les deux sont gardées) ; identique → rien ; aucune date enregistrée → rien (reprise à la validation, comme avant)', () => {
    expect(ecartDe('agoDerniere', '2026-06-15', CONNUES)).toBe('2026-06-12');
    expect(ecartDe('decompteAgo', '2025-06-20', CONNUES)).toBe('2026-06-12');
    expect(ecartDe('agoProchaine', '2027-06-17', CONNUES)).toBe('2027-06-10');
    expect(ecartDe('agoDerniere', '2026-06-12', CONNUES)).toBeNull();
    expect(ecartDe('agoDerniere', '2026-06-15', AUCUNE)).toBeNull();
    expect(ecartDe('etage', '3', CONNUES)).toBeNull();
  });
  it('les écarts d’une réponse, rubrique par rubrique', () => {
    expect(ecartsDeLaReponse({ agoDerniere: '2026-06-15', agoProchaine: '2027-06-10', decompteAgo: '2026-06-15', etage: '2' }, CONNUES)).toEqual([
      { cle: 'agoDerniere', enregistree: '2026-06-12', saisie: '2026-06-15' }, { cle: 'decompteAgo', enregistree: '2026-06-12', saisie: '2026-06-15' }]);
    expect(ecartsDeLaReponse({ agoDerniere: '2026-06-12' }, CONNUES)).toEqual([]);
  });
  it('🔴🔴 (Arno, 15/12/2026, après-midi) une date IDENTIQUE à l’enregistrée : validée d’office (« identique, validée automatiquement ») ; inconnue : non', () => {
    expect(identiquesDeLaReponse({ agoDerniere: '2026-06-12', agoProchaine: '2027-06-17', decompteAgo: '2026-06-12', etage: '2' }, CONNUES)).toEqual(['agoDerniere', 'decompteAgo']);
    expect(identiquesDeLaReponse({ agoDerniere: '2026-06-12' }, AUCUNE)).toEqual([]);
    expect(MOTIF_IDENTIQUE).toBe('identique, validée automatiquement');
  });
  it('« écraser la date de l’AGO de l’année déjà enregistrée » : la même année se corrige ; une autre année s’ajoute', () => {
    expect([memeAnnee('2026-06-15', '2026-06-12'), memeAnnee('2025-06-20', '2026-06-12'), memeAnnee('x', '2026-06-12')]).toEqual([true, false, false]);
  });
  it('la mention, mot pour mot ; la décision, qui et quand', () => {
    expect(phraseEcart({ enregistree: '2026-06-12', saisie: '2026-06-15' })).toBe('Date d’AGO modifiée par le propriétaire : enregistrée 12/06/2026, saisie 15/06/2026');
    const base = { enregistree: '2026-06-12', saisie: '2026-06-15', decideLe: '2026-12-15 10:42:07+01', decidePar: 'Arnaud Jorel' };
    expect(phraseDecision({ ...base, decision: null })).toBeNull();
    expect(phraseDecision({ ...base, decision: 'confirmee' }))
      .toBe('Nouvelle date confirmée le 15/12/2026 à 10h42 par Arnaud Jorel : le 15/06/2026 remplace le 12/06/2026 (l’ancienne date reste dans l’historique des AG)');
    expect(phraseDecision({ ...base, decision: 'ignoree' })).toBe('Écart ignoré le 15/12/2026 à 10h42 par Arnaud Jorel : la date enregistrée (12/06/2026) est gardée');
    expect(quandFr('2026-12-15T09:42:07.000Z')).toBe('15/12/2026 à 10h42');
    expect(MOTIF_ECART_A_TRANCHER).toBe('Date d’AGO modifiée par le propriétaire : à trancher sur sa ligne (« Confirmer la nouvelle date » ou « Ignorer »).');
  });
});

describe('🔴🔴 la page du propriétaire : les dates connues dans leurs champs, l’aide sous le champ tant qu’il les montre', () => {
  const base = { adresse: '10 rue _TEST AGO, 92400 Courbevoie', prenom: 'Camille', nom: '_TEST', action: '#', actionArret: '#', csrf: 'x', famille: 'logement' as const,
    champs: ['agoDerniere', 'agoProchaine', 'decompteCloture', 'decompteAgo'] };
  const valeur = (html: string, nom: string): string | undefined => new RegExp(`name="${nom}" value="([^"]*)"`).exec(html)?.[1];
  it('connues : pré-remplies, l’aide sous chaque date ; la date de clôture reste vide', () => {
    const html = pageFormulaire({ ...base, preRemplies: { agoDerniere: '2026-06-12', agoProchaine: '2027-06-10', decompteAgo: '2026-06-12' } });
    expect(['agoDerniere', 'agoProchaine', 'decompteAgo', 'decompteCloture'].map((n) => valeur(html, n))).toEqual(['2026-06-12', '2027-06-10', '2026-06-12', '']);
    expect([...html.matchAll(/data-pre-remplie="([A-Za-z]+)"/g)].map((m) => m[1])).toEqual(['agoDerniere', 'agoProchaine', 'decompteAgo']);
    expect(html).toContain(aidePreRemplie('agoDerniere')!);
    expect(html).toContain('Date de la dernière AGO enregistrée par notre service : modifiez-la si ce décompte a été validé à une autre assemblée.');
  });
  it('inconnues : les champs restent VIDES, sans aide', () => {
    const html = pageFormulaire(base);
    expect(['agoDerniere', 'agoProchaine', 'decompteAgo'].map((n) => valeur(html, n))).toEqual(['', '', '']);
    expect(html).not.toContain('data-pre-remplie');
  });
  it('une saisie du propriétaire l’emporte (le formulaire revenu après un refus) : modifiée → plus d’aide ; vidée → vide', () => {
    const html = pageFormulaire({ ...base, preRemplies: { agoDerniere: '2026-06-12', decompteAgo: '2026-06-12' },
      saisie: { valeurs: { agoDerniere: '2026-06-15', decompteAgo: '' }, erreurs: {} } });
    expect([valeur(html, 'agoDerniere'), valeur(html, 'decompteAgo')]).toEqual(['2026-06-15', '']);
    expect(html).not.toMatch(/data-pre-remplie="/);
  });
});

describe('🔴🔴 le bloc du décompte laissé TEL QUEL est vide (la date montrée n’est pas une réponse)', () => {
  const pre = { decompteAgo: '2026-06-12' };
  it('date pré-remplie inchangée, ni clôture ni document : vide ; touché (date, clôture ou document) : rempli', () => {
    expect(decompteLaisseTelQuel({ decompteAgo: '2026-06-12', decompteCloture: '' }, pre, false)).toBe(true);
    expect(decompteLaisseTelQuel({ decompteAgo: '2026-06-12' }, pre, false)).toBe(true);
    expect(decompteLaisseTelQuel({ decompteAgo: '2026-06-12' }, pre, true)).toBe(false);
    expect(decompteLaisseTelQuel({ decompteAgo: '2026-06-15' }, pre, false)).toBe(false);
    expect(decompteLaisseTelQuel({ decompteAgo: '2026-06-12', decompteCloture: '31/12' }, pre, false)).toBe(false);
    expect(decompteLaisseTelQuel({ decompteAgo: '2026-06-12' }, null, false)).toBe(false);
  });
});

/* ══ LA PAGE RÉELLE (afficher / envoyer), base et stockage doublés ═══════════════════════════════════════════════════════════════════════════════ */
const HOTE = 'recette.exemple.fr';
const LECTURE: LecturePublique = { adresse: '10 rue _TEST AGO, 92400 Courbevoie', prenom: 'Camille', nom: '_TEST', civilite: 'Mme', famille: 'logement',
  champs: ['agoDerniere', 'agoProchaine', 'decompteCloture', 'decompteAgo'] };
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);
function fausses(pre: Record<string, string> | null) {
  const { jeton, empreinte } = genererJeton();
  const depots: { valeurs: Record<string, unknown>; pieces: readonly PieceDeposee[] | null }[] = [];
  const deps: DepsPage = {
    lire: vi.fn(async () => LECTURE), deposer: vi.fn(async (_e, _s, valeurs) => { depots.push({ valeurs, pieces: null }); return 'ok' as const; }),
    journaliser: vi.fn(async () => {}), apresDepot: vi.fn(async () => {}), maintenant: () => 1_800_000_000_000, attendre: vi.fn(async () => {}), aujourdhui: () => '2026-12-15',
    piecesDisponibles: async () => true, effacer: vi.fn(async () => {}),
    stocker: vi.fn(async (octets: Uint8Array) => ({ depose: true as const, cle: 'location/complements/entrantes/00000000-0000-4000-8000-000000000001.pdf', taille: octets.byteLength, empreinte: 'a'.repeat(64) })),
    deposerAvecPieces: vi.fn(async (_e, valeurs, _c, pieces) => { depots.push({ valeurs, pieces }); return 'ok' as const; }),
    valeurs: vi.fn(async () => pre),
  };
  return { jeton, empreinte, deps, depots };
}
async function poster(f: ReturnType<typeof fausses>, champs: Record<string, string>, fichiers: { nom: string; fichier: string; octets: Uint8Array }[] = []): Promise<Response> {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ csrf: signerCsrf(f.empreinte, 1_800_000_000_000), ...champs })) fd.append(k, v);
  for (const x of fichiers) fd.append(x.nom, new File([new Uint8Array(x.octets)], x.fichier, { type: 'application/pdf' }));
  const brut = new Request(`https://${HOTE}/complement/${f.jeton}`, { method: 'POST', body: fd });
  const corps = new Uint8Array(await brut.arrayBuffer());
  return envoyer(new Request(brut.url, { method: 'POST', body: corps, headers: { host: HOTE, origin: `https://${HOTE}`, 'content-type': brut.headers.get('content-type')!,
    'content-length': String(corps.byteLength) } }), f.jeton, f.deps);
}
beforeEach(() => { vi.stubEnv('GESTION_JETON_CLE', 'cd'.repeat(32)); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('🔴🔴 la page réelle : les dates connues pré-remplies ; envoyée telle quelle, la page ne réclame rien de plus', () => {
  const PRE = { agoDerniere: '2026-06-12', agoProchaine: '2027-06-10', decompteAgo: '2026-06-12' };
  it('l’ouverture : les dates connues dans leurs champs ; inconnues : vides', async () => {
    const f = fausses(PRE);
    const html = await (await afficher(new Request(`https://${HOTE}/complement/${f.jeton}`, { headers: { host: HOTE } }), f.jeton, f.deps)).text();
    expect(['agoDerniere', 'agoProchaine', 'decompteAgo'].map((n) => new RegExp(`name="${n}" value="([^"]*)"`).exec(html)?.[1])).toEqual(['2026-06-12', '2027-06-10', '2026-06-12']);
    const g = fausses(null);
    const vide = await (await afficher(new Request(`https://${HOTE}/complement/${g.jeton}`, { headers: { host: HOTE } }), g.jeton, g.deps)).text();
    expect(['agoDerniere', 'agoProchaine', 'decompteAgo'].map((n) => new RegExp(`name="${n}" value="([^"]*)"`).exec(vide)?.[1])).toEqual(['', '', '']);
  });
  it('tout laissé tel quel (le décompte sans clôture ni document) : accepté — les deux AGO confirmées, le bloc du décompte vide', async () => {
    const f = fausses(PRE);
    const r = await poster(f, { agoDerniere: '2026-06-12', agoProchaine: '2027-06-10', decompteCloture: '', decompteAgo: '2026-06-12' });
    expect(await r.text()).toContain('vos informations ont bien été transmises');
    expect(f.depots).toEqual([{ valeurs: { agoDerniere: '2026-06-12', agoProchaine: '2027-06-10' }, pieces: null }]);
  });
  it('la date du décompte MODIFIÉE sans son document : le bloc est rempli — 🔴🔴 (Arno, 15/12/2026, après-midi) accepté sans le document (la page a prévenu)', async () => {
    const f = fausses(PRE);
    const r = await poster(f, { agoDerniere: '2026-06-12', decompteCloture: '31/12', decompteAgo: '2026-06-15' });
    expect(await r.text()).toContain('vos informations ont bien été transmises');
    expect(f.depots.map((x) => x.valeurs)).toEqual([{ agoDerniere: '2026-06-12', decompteCloture: '31/12', decompteAgo: '2026-06-15' }]);
  });
  it('la date du décompte gardée AVEC son document : accepté, la date part avec lui', async () => {
    const f = fausses(PRE);
    const r = await poster(f, { decompteCloture: '31/12', decompteAgo: '2026-06-12' }, [{ nom: 'piece_decompteAgo', fichier: '_TEST décompte.pdf', octets: PDF }]);
    expect(await r.text()).toContain('vos informations ont bien été transmises');
    expect(f.depots[0]!.valeurs).toEqual({ decompteCloture: '31/12', decompteAgo: '2026-06-12' });
  });
});

describe('🔴🔴 le récapitulatif à gestion@ (et le mail gardé dans l’historique du bien) : la ligne de l’écart, en ROUGE, sous son information', () => {
  const D: DonneesRecap = { nom: '_TEST', prenom: 'Camille', email: 'test.ago@example.invalid', adresse: '10 rue _TEST AGO', reference: '999', commentaire: null,
    informations: [{ libelle: 'Assemblée générale (AGO) : dernière AGO', valeur: '15/06/2026', ecart: phraseEcart({ enregistree: '2026-06-12', saisie: '2026-06-15' }) },
      { libelle: 'Assemblée générale (AGO) : prochaine AGO', valeur: '10/06/2027' }],
    pieces: [], jointes: [], lienSuivi: 'https://x/admin/location/complements?demande=1', lienPiece: (id) => `https://x/p/${id}` };
  it('le texte : sous l’information, « ⚠ Date d’AGO modifiée par le propriétaire : enregistrée 12/06/2026, saisie 15/06/2026 »', () => {
    expect(texteRecap(D)).toContain('  • Assemblée générale (AGO) : dernière AGO : 15/06/2026\n    ⚠ Date d’AGO modifiée par le propriétaire : enregistrée 12/06/2026, saisie 15/06/2026\n  • Assemblée générale (AGO) : prochaine AGO : 10/06/2027');
  });
  it('le HTML : la ligne en rouge (la charte), une seule fois', () => {
    const h = htmlRecap(D);
    expect(h).toContain(`<br><span style="color:${ROUGE_ECART};font-weight:700" data-ecart-ago>⚠ Date d’AGO modifiée par le propriétaire : enregistrée 12/06/2026, saisie 15/06/2026</span>`);
    expect(ROUGE_ECART).toBe('#a30402');
    expect(h.match(/data-ecart-ago/g)).toHaveLength(1);
  });
  it('aucun écart : aucune ligne', () => {
    expect(htmlRecap({ ...D, informations: [{ libelle: 'Étage', valeur: '2' }] })).not.toContain('data-ecart-ago');
    expect(texteRecap({ ...D, informations: [{ libelle: 'Étage', valeur: '2' }] })).not.toContain('⚠');
  });
});

describe('🔴🔴 l’historique du bien : l’écart sur la ligne de la réponse qui porte la date du propriétaire', () => {
  it('sur la DERNIÈRE réponse reprise qui porte cette date ; la décision suit', () => {
    const lignes = lignesHistoriqueComplements({
      demandes: [{ id: 7, destinataire: 'test.ago@example.invalid', proprietaire: 'Camille _TEST', creePar: null, messagePerso: null }],
      journal: [], mails: [],
      reponses: [
        { id: 1, demandeId: 7, sorte: 'reponse', recuLe: '2026-12-14T10:00:00Z', valeurs: { agoDerniere: '2026-06-14' }, commentaire: null, traiteLe: '2026-12-14T10:01:00Z', traite: {} },
        { id: 2, demandeId: 7, sorte: 'reponse', recuLe: '2026-12-15T10:00:00Z', valeurs: { agoDerniere: '2026-06-15', etage: '2' }, commentaire: null, traiteLe: '2026-12-15T10:01:00Z', traite: {} }],
      ecarts: [{ demandeId: 7, cle: 'agoDerniere', enregistree: '2026-06-12', saisie: '2026-06-15', decision: 'ignoree', decideLe: '2026-12-15 11:00:00+01', decidePar: 'Arnaud Jorel' }],
    });
    expect(lignes.map((l) => [l.cle, (l.ecarts ?? []).map((e) => `${e.libelle}|${e.enregistree}|${e.saisie}|${e.decision}`)])).toEqual([
      ['reponse-2', ['Dernière AGO|2026-06-12|2026-06-15|ignoree']], ['reponse-1', []]]);
  });
});
