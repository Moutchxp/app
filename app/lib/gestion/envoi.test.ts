import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { envoyerMessage, MENTION_SANS_JETON, type DemandeEnvoi, type DepsEnvoiComplet } from './envoi';
import {
  base64Url, chainerReferences, construireRfc822, domaineDe, encoderEnTete, envoyerViaGmail, fabriquerMessageId,
} from './envoiGmail';
import type { Auteur, EnvoiEnBase } from './redactionRepo';

/**
 * LOT 5e — L'ENVOI, ÉPROUVÉ SANS QU'UN SEUL MAIL PARTE.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 AUCUNE CONNEXION NE SORT D'ICI : base, Gmail, horloge et aléa sont tous INJECTÉS, et ce sont des espions. Chaque
 * épreuve vérifie ce qui AURAIT été demandé — jamais ce que Gmail aurait répondu pour de vrai.
 *
 * CINQ FAÇONS DE SE TROMPER, et chacune coûte cher, parce qu'un mail parti ne se rattrape pas :
 *   ① le droit n'est pas relu → un collaborateur dont on vient de retirer le droit écrit encore au nom de l'agence ;
 *   ② la ligne est écrite APRÈS l'appel → un envoi réussi dont la réponse n'est jamais revenue est réémis, et le
 *      correspondant reçoit deux fois le même mail ;
 *   ③ le double-clic passe → idem, mais en une seconde ;
 *   ④ l'échec est silencieux → on croit avoir répondu, et le locataire attend ;
 *   ⑤ `In-Reply-To` manque → le mail arrive ORPHELIN chez le correspondant, qui ne voit plus de quoi on parle.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */

const AUTEUR: Auteur = { id: 7, libelle: 'arno' };
const DEMANDE: DemandeEnvoi = {
  cleIdempotence: 'cle-essai-123456', brouillonId: 12, filId: 101, repondAMessageId: 900,
  a: ['martin@orange.fr'], cc: ['syndic@immo.fr'], cci: ['archive@criterimmo.fr'],
  objet: 'Re: Fuite salle de bain', corps: 'Bonjour,\nNous intervenons demain.',
  /**
   * 🔴🔴 LOT CLASSER-AVANT-ENVOI — CE BROUILLON EST CLASSÉ, ET IL DOIT L'ÊTRE POUR PARTIR.
   *
   * Depuis ce lot, `envoyerMessage` REFUSE un mail sans classement (étape ②bis) : « le serveur la vérifie
   * aussi ». Le brouillon d'épreuve porte donc « Interne » — le classement le plus neutre, celui qui n'ajoute
   * aucun rattachement et n'appelle aucune dépendance de plus (`marquerInterne` n'est pas fournie par le monde
   * simulé). Toutes les épreuves qui suivent portent sur l'ENVOI, pas sur le classement : elles doivent franchir
   * ce garde-là sans que rien d'autre ne change.
   *
   * ⚠️ LE GARDE A SES PROPRES ÉPREUVES, plus bas : on ne le vérifie pas par effet de bord sur ce décor.
   */
  interne: true,
};

const LIGNE: EnvoiEnBase = {
  id: 55, etat: 'en_cours', messageIdRfc: '<x@criterimmo.fr>', objet: DEMANDE.objet,
  a: DEMANDE.a, cc: DEMANDE.cc, cci: DEMANDE.cci, auteurLibelle: 'arno', erreur: null,
  demandeLe: '2026-09-24T12:00:00Z', deja: false,
};

/** Un monde SIMULÉ : il note tout ce qu'on lui demande, et rend ce qu'on lui a dit de rendre. */
function monde(o: Partial<{
  peutEnvoyer: boolean; jeton: string | null; deja: boolean;
  issueGmail: Awaited<ReturnType<DepsEnvoiComplet['envoyer']>>;
  /** Les gestes d'APRÈS-envoi qu'on fait échouer, pour éprouver qu'aucun ne change le verdict. */
  casser: ('finaliser' | 'brouillon' | 'journal' | 'classement')[];
}> = {}) {
  const trace = {
    ouvertures: [] as unknown[], envois: [] as unknown[], finalisations: [] as unknown[],
    journal: [] as unknown[], brouillonsEnvoyes: [] as number[], ordre: [] as string[],
    incidents: [] as { etape: string; message: string }[],
    classements: [] as unknown[],
  };
  const casse = (q: 'finaliser' | 'brouillon' | 'journal' | 'classement') => {
    if (!(o.casser ?? []).includes(q)) return;
    // Une VRAIE erreur PostgreSQL, code compris : c'est celle qui a fait échouer l'envoi d'Arno le 23/09.
    const e = Object.assign(new Error('new row violates check constraint'), {
      code: '23514', constraint: 'gestion_journal_entite_chk',
    });
    throw e;
  };
  const deps: DepsEnvoiComplet = {
    peutEnvoyer: async () => { trace.ordre.push('droit'); return o.peutEnvoyer !== false; },
    jetonAcces: async () => { trace.ordre.push('jeton'); return o.jeton === undefined ? 'acces-essai' : o.jeton; },
    expediteur: async () => ({ adresse: 'gestion@criterimmo.fr', nom: 'CRITERIMMO' }),
    ancrage: async () => ({
      messageIdRfc: '<origine-42@orange.fr>', references: '<racine-1@orange.fr>', threadId: 'fil-gmail-9',
    }),
    ouvrirEnvoi: async (e) => { trace.ordre.push('ligne'); trace.ouvertures.push(e); return { ...LIGNE, deja: o.deja === true }; },
    envoyer: async (e) => { trace.ordre.push('gmail'); trace.envois.push(e); return o.issueGmail ?? { ok: true, gmailMessageId: 'g-1' }; },
    finaliser: async (id, maj) => { trace.ordre.push('finalisation'); casse('finaliser'); trace.finalisations.push({ id, ...maj }); },
    marquerBrouillonEnvoye: async (id) => { casse('brouillon'); trace.brouillonsEnvoyes.push(id); },
    journaliser: async (l) => { casse('journal'); trace.journal.push(l); },
    // LOT REDACTION-GMAIL — le classement demandé pendant l'écriture. Espionné comme le reste.
    classer: async (c) => { casse('classement'); trace.classements.push(c); },
    incident: (etape, e) => { trace.incidents.push({ etape, message: e instanceof Error ? e.message : String(e) }); },
    maintenant: () => new Date('2026-09-24T12:00:00Z'),
    alea: () => 'abc123',
  };
  return { deps, trace };
}

describe('🔴 ① LE DROIT EST RELU, ET IL EST RELU EN PREMIER', () => {
  it('sans droit : on refuse, et RIEN n’est écrit ni envoyé', async () => {
    const { deps, trace } = monde({ peutEnvoyer: false });
    const r = await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(r).toMatchObject({ ok: false, code: 'droit' });
    expect(trace.ouvertures).toEqual([]);
    expect(trace.envois).toEqual([]);
  });

  it('le droit est demandé AVANT tout le reste — pas après avoir écrit la ligne', async () => {
    const { deps, trace } = monde();
    await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(trace.ordre[0]).toBe('droit');
  });
});

describe('🔴 ② LA LIGNE EST ÉCRITE AVANT L’APPEL RÉSEAU', () => {
  it('l’ordre est : droit → jeton → ligne → Gmail → finalisation', async () => {
    const { deps, trace } = monde();
    await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(trace.ordre).toEqual(['droit', 'jeton', 'ligne', 'gmail', 'finalisation']);
  });

  it('la ligne porte NOTRE Message-ID, l’ancrage, et les trois listes de destinataires', async () => {
    const { deps, trace } = monde();
    await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(trace.ouvertures[0]).toMatchObject({
      cleIdempotence: 'cle-essai-123456', brouillonId: 12, filId: 101,
      inReplyTo: '<origine-42@orange.fr>',
      a: ['martin@orange.fr'], cc: ['syndic@immo.fr'], cci: ['archive@criterimmo.fr'],
    });
    expect((trace.ouvertures[0] as { messageIdRfc: string }).messageIdRfc).toContain('@criterimmo.fr');
  });
});

/**
 * ══ 🔴🔴 Arno (16/12/2026) — « Le complément propriétaire et les mails [de la nouvelle location] passent aussi par cette file (mêmes garanties), sans changer leur
 * contenu. » Un mail de service repris par la file part avec SON expéditeur et SON Message-ID, et sans le classement du composeur.
 */
describe('🔴🔴 ②ter un mail de SERVICE repris par la file : son expéditeur, son Message-ID, pas de classement exigé', () => {
  const SERVICE = { ...DEMANDE, brouillonId: null, filId: null, cibles: [], interne: false, horsGestion: false, rattachement: null };
  const TRANSPORT = { de: 'service@criterimmo.fr', deNom: 'Service Gestion', messageId: '<fixe-par-le-service@criterimmo.fr>', origine: 'nouvelle location' };

  it('🔴 sans classement et sans transport : refusé (la règle du composeur) ; avec le transport : il part', async () => {
    const sans = monde();
    expect(await envoyerMessage(SERVICE, AUTEUR, sans.deps)).toMatchObject({ ok: false, code: 'invalide' });
    expect(sans.trace.envois).toEqual([]);
    const avec = monde();
    expect(await envoyerMessage({ ...SERVICE, transport: TRANSPORT }, AUTEUR, avec.deps)).toMatchObject({ ok: true, deja: false });
    expect(avec.trace.envois).toHaveLength(1);
  });

  /**
   * 🔴🔴 Arno (16/12/2026, 23h20) : « les mails de service avec pièces ou images […] passent AUSSI par la file d'envoi — fichiers stockés dans le stockage de
   * fichiers existant (MinIO), référencés par la file, jamais en base ; mêmes garanties (pas de retour en brouillon, pas de double envoi, tests
   * coupure/redémarrage) ».
   */
  const REFS = {
    pieces: [{ nom: 'preavis.pdf', typeMime: 'application/pdf', cle: 'gestion/file-envoi/abc/1.pdf', taille: 4 }],
    images: [{ cid: 'logo-sortie', nom: 'logo.png', typeMime: 'image/png', cle: 'gestion/file-envoi/abc/2.png' }],
  };
  const stockage = (m: ReturnType<typeof monde>) => {
    const lus: string[] = [];
    m.deps.piecesTransport = async (refs) => refs.map((r) => { lus.push(r.cle); return { nom: r.nom, typeMime: r.typeMime, octets: Buffer.from('%PDF') }; });
    m.deps.imagesTransport = async (refs) => refs.map((r) => { lus.push(r.cle); return { cid: r.cid, nom: r.nom, typeMime: r.typeMime, octets: Buffer.from('png') }; });
    return lus;
  };

  it('🔴🔴 les pièces et les images sont RELUES dans le stockage par leur clé et partent dans le message (pièce jointe nommée, image en `cid:`)', async () => {
    const m = monde(); const lus = stockage(m);
    // une image incorporée n'a de sens qu'avec un corps HTML qui l'appelle par `cid:` (c'est ainsi que les services construisent leurs messages)
    const r = await envoyerMessage({ ...SERVICE, corpsHtml: '<p>Bonjour <img src="cid:logo-sortie" alt=""></p>', transport: { ...TRANSPORT, ...REFS } }, AUTEUR, m.deps);
    expect(r).toMatchObject({ ok: true, deja: false });
    expect(lus).toEqual(['gestion/file-envoi/abc/1.pdf', 'gestion/file-envoi/abc/2.png']);
    const rfc822 = (m.trace.envois[0] as { rfc822: string }).rfc822;
    expect(rfc822).toContain('preavis.pdf');
    expect(rfc822).toContain('Content-ID: <logo-sortie>');
  });

  it('🔴 une pièce ILLISIBLE dans le stockage : le mail ne part PAS (refus clair, ligne finalisée en échec) — jamais amputé', async () => {
    const m = monde();
    m.deps.piecesTransport = async () => { throw new Error('objet introuvable ou vide : gestion/file-envoi/abc/1.pdf'); };
    m.deps.imagesTransport = async () => [];
    const r = await envoyerMessage({ ...SERVICE, transport: { ...TRANSPORT, ...REFS } }, AUTEUR, m.deps);
    expect(r).toMatchObject({ ok: false, code: 'invalide' });
    expect((r as { motif: string }).motif).toContain('gestion/file-envoi/abc/1.pdf');
    expect(m.trace.envois).toEqual([]);
    expect(m.trace.finalisations[0]).toMatchObject({ id: 55, etat: 'echec' });
  });

  it('🔴 un appelant qui ne sait pas relire le stockage (sans ces dépendances) refuse le mail plutôt que de l’envoyer sans ses pièces', async () => {
    const m = monde();
    const r = await envoyerMessage({ ...SERVICE, transport: { ...TRANSPORT, ...REFS } }, AUTEUR, m.deps);
    expect(r).toMatchObject({ ok: false, code: 'invalide' });
    expect(m.trace.envois).toEqual([]);
  });

  it('🔴🔴 REDÉMARRAGE pendant l’envoi d’un mail de service avec pièces : Gmail l’a déjà → rien n’est renvoyé ni relu ; Gmail ne l’a pas → rejoué, pièces relues', async () => {
    const ancienne = (gmail: string | null) => {
      const m = monde({ deja: true }); const lus = stockage(m); const rouvertures: number[] = [];
      m.deps.ouvrirEnvoi = async (e) => { m.trace.ordre.push('ligne'); m.trace.ouvertures.push(e); return { ...LIGNE, etat: 'en_cours', demandeLe: '2026-09-24T11:40:00Z', deja: true }; };
      m.deps.rouvrirEnvoi = async (id) => { rouvertures.push(id); };
      m.deps.dejaAccepte = async () => gmail;
      return { ...m, lus, rouvertures };
    };
    const parti = ancienne('g-9');
    expect(await envoyerMessage({ ...SERVICE, transport: { ...TRANSPORT, ...REFS } }, AUTEUR, parti.deps)).toMatchObject({ ok: true, deja: true });
    expect(parti.trace.envois).toEqual([]); expect(parti.lus).toEqual([]); expect(parti.rouvertures).toEqual([]);
    const perdu = ancienne(null);
    expect(await envoyerMessage({ ...SERVICE, transport: { ...TRANSPORT, ...REFS } }, AUTEUR, perdu.deps)).toMatchObject({ ok: true, deja: false });
    expect(perdu.rouvertures).toEqual([55]); expect(perdu.lus).toHaveLength(2);
    // le Message-ID est celui de la LIGNE rouverte (fixé à la première tentative — pour un vrai mail de service, c'est celui du service) : jamais un neuf
    expect((perdu.trace.envois[0] as { rfc822: string }).rfc822).toContain('Message-ID: <x@criterimmo.fr>');
  });

  it('🔴 le Message-ID est CELUI DU SERVICE (celui qu’il a journalisé), dans la ligne d’envoi comme dans le message ; l’expéditeur aussi', async () => {
    const { deps, trace } = monde();
    await envoyerMessage({ ...SERVICE, transport: TRANSPORT }, AUTEUR, deps);
    expect((trace.ouvertures[0] as { messageIdRfc: string }).messageIdRfc).toBe('<fixe-par-le-service@criterimmo.fr>');
    const rfc822 = (trace.envois[0] as { rfc822: string }).rfc822;
    expect(rfc822).toContain('Message-ID: <fixe-par-le-service@criterimmo.fr>');
    expect(rfc822).toContain('<service@criterimmo.fr>');
    expect(rfc822).not.toContain('gestion@criterimmo.fr'); // l'expéditeur par défaut de la boîte n'est pas pris
  });
});

describe('🔴 ③ DOUBLE-CLIC : un seul envoi', () => {
  it('la ligne existait déjà → on ne rappelle PAS Gmail, et on rend l’issue du premier clic', async () => {
    const { deps, trace } = monde({ deja: true });
    const r = await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(r).toMatchObject({ ok: true, deja: true });
    expect(trace.envois).toEqual([]);            // 🔴 RIEN n'est reparti
    expect(trace.finalisations).toEqual([]);     // …et on ne réécrit pas l'état du premier
  });

  /**
   * ══ 🔴🔴 Arno (16/12/2026) — « Jamais de double envoi : identifiant unique par mail (Message-ID fixé une fois pour toutes) ; une nouvelle
   * tentative ne renvoie jamais un mail déjà accepté par le serveur d'envoi. Tests qui le prouvent (coupure juste après l'acceptation, redémarrage
   * pendant l'envoi). »
   */
  describe('🔴🔴 le REJEU d’une ligne existante (nouvelle tentative de la file) : même Message-ID, jamais deux départs', () => {
    const T = new Date('2026-09-24T12:00:00Z');
    /** le monde, dont la ligne existante a l'état et l'âge voulus, et qui sait rouvrir et demander à Gmail */
    /** `gmail` : l'identifiant Gmail du message s'il l'a, `null` s'il ne l'a pas, 'muet' si Gmail ne répond pas */
    const rejeu = (etat: 'en_cours' | 'envoye' | 'echec' | 'annule', ageMin: number, o: { gmail?: string | null | 'muet'; sansRouvrir?: boolean; sansGmail?: boolean } = {}) => {
      const m = monde({ deja: true });
      const demandeLe = new Date(T.getTime() - ageMin * 60_000).toISOString();
      m.deps.ouvrirEnvoi = async (e) => { m.trace.ordre.push('ligne'); m.trace.ouvertures.push(e); return { ...LIGNE, etat, demandeLe, deja: true }; };
      const rouvertures: number[] = []; const demandes: string[] = [];
      if (!o.sansRouvrir) m.deps.rouvrirEnvoi = async (id) => { m.trace.ordre.push('rouvrir'); rouvertures.push(id); };
      if (!o.sansGmail) m.deps.dejaAccepte = async (_j, mid) => { m.trace.ordre.push('gmail?'); demandes.push(mid); return o.gmail === 'muet' ? undefined : (o.gmail ?? null); };
      return { ...m, rouvertures, demandes };
    };
    const messageIdEnvoye = (trace: { envois: unknown[] }) => /Message-ID:\s*(<[^>]+>)/i.exec((trace.envois[0] as { rfc822: string }).rfc822)?.[1];

    it('la décision, pure : parti → rien ; annulé → refus ; refusé → rejouer ; en cours et jeune → en vol ; en cours et ancien → demander à Gmail', async () => {
      const { BAIL_REJEU_MINUTES, decisionRejeu } = await import('./envoi');
      expect(BAIL_REJEU_MINUTES).toBe(10);
      const d = (etat: 'en_cours' | 'envoye' | 'echec' | 'annule', ageMin: number) =>
        decisionRejeu({ etat, demandeLe: new Date(T.getTime() - ageMin * 60_000).toISOString() }, T);
      expect([d('envoye', 0), d('annule', 0), d('echec', 0), d('en_cours', 9), d('en_cours', 10), d('en_cours', 600)])
        .toEqual(['rien_a_faire', 'refuser', 'rejouer', 'en_vol', 'demander_a_gmail', 'demander_a_gmail']);
      expect(decisionRejeu({ etat: 'en_cours', demandeLe: 'n’importe quoi' }, T)).toBe('demander_a_gmail'); // une date illisible ne bloque jamais
    });

    it('🔴 refusée par Gmail (echec) → rouverte, et renvoyée avec LE MÊME Message-ID — pas celui fabriqué pour cette tentative', async () => {
      const m = rejeu('echec', 3);
      const r = await envoyerMessage(DEMANDE, AUTEUR, m.deps);
      expect(r).toMatchObject({ ok: true, deja: false });
      expect(m.rouvertures).toEqual([55]);
      expect(m.trace.envois).toHaveLength(1);
      expect(messageIdEnvoye(m.trace)).toBe('<x@criterimmo.fr>');          // celui de la ligne, fixé une fois pour toutes
      expect(m.trace.ordre).toEqual(['droit', 'jeton', 'ligne', 'rouvrir', 'gmail', 'finalisation']);
      expect(m.trace.finalisations[0]).toMatchObject({ id: 55, etat: 'envoye' });
    });

    it('🔴🔴 redémarrage APRÈS l’acceptation de Gmail (ligne restée en cours, ancienne) : Gmail a le message → RIEN n’est renvoyé, la ligne est finalisée', async () => {
      const m = rejeu('en_cours', 12, { gmail: 'g-9' });
      const r = await envoyerMessage(DEMANDE, AUTEUR, m.deps);
      expect(r).toMatchObject({ ok: true, deja: true });
      expect(m.demandes).toEqual(['<x@criterimmo.fr>']);
      expect(m.trace.envois).toEqual([]);                                   // 🔴 pas de second départ
      expect(m.rouvertures).toEqual([]);
      expect(m.trace.finalisations).toEqual([{ id: 55, etat: 'envoye', gmailMessageId: 'g-9' }]);
      expect(m.trace.brouillonsEnvoyes).toEqual([12]);
    });

    it('🔴🔴 redémarrage AVANT l’acceptation (ligne en cours, ancienne, Gmail ne l’a pas) → rejouée avec le même Message-ID', async () => {
      const m = rejeu('en_cours', 12, { gmail: null });
      const r = await envoyerMessage(DEMANDE, AUTEUR, m.deps);
      expect(r).toMatchObject({ ok: true, deja: false });
      expect(m.trace.ordre).toEqual(['droit', 'jeton', 'ligne', 'gmail?', 'rouvrir', 'gmail', 'finalisation']);
      expect(messageIdEnvoye(m.trace)).toBe('<x@criterimmo.fr>');
    });

    it('🔴 Gmail muet (impossible de savoir) → on n’envoie PAS, on ne rouvre pas : nouvelle tentative plus tard', async () => {
      const m = rejeu('en_cours', 12, { gmail: 'muet' });
      const r = await envoyerMessage(DEMANDE, AUTEUR, m.deps);
      expect(r).toMatchObject({ ok: false, code: 'refus_gmail' });
      expect(m.trace.envois).toEqual([]);
      expect(m.rouvertures).toEqual([]);
    });

    it('en cours et JEUNE (moins de 10 min) → un autre envoi est en vol : on n’y touche pas, Gmail n’est même pas interrogé', async () => {
      const m = rejeu('en_cours', 2, { gmail: null });
      const r = await envoyerMessage(DEMANDE, AUTEUR, m.deps);
      expect(r).toMatchObject({ ok: true, deja: true });
      expect(m.demandes).toEqual([]);
      expect(m.trace.envois).toEqual([]);
    });

    it('partie (envoye) → rien ; annulée → refus clair, rien envoyé', async () => {
      expect(await envoyerMessage(DEMANDE, AUTEUR, rejeu('envoye', 30).deps)).toMatchObject({ ok: true, deja: true });
      const m = rejeu('annule', 30);
      expect(await envoyerMessage(DEMANDE, AUTEUR, m.deps)).toMatchObject({ ok: false, code: 'invalide' });
      expect(m.trace.envois).toEqual([]);
    });

    it('sans les dépendances de rejeu (un appelant d’avant ce lot) : une ligne existante est rendue telle quelle, rien ne repart', async () => {
      const m = rejeu('echec', 30, { sansRouvrir: true, sansGmail: true });
      expect(await envoyerMessage(DEMANDE, AUTEUR, m.deps)).toMatchObject({ ok: true, deja: true });
      expect(m.trace.envois).toEqual([]);
      const m2 = rejeu('en_cours', 30, { sansRouvrir: true, sansGmail: true });
      expect(await envoyerMessage(DEMANDE, AUTEUR, m2.deps)).toMatchObject({ ok: true, deja: true });
      expect(m2.trace.envois).toEqual([]);
    });
  });
});

describe('🔴 ④ UN ÉCHEC N’EST JAMAIS SILENCIEUX', () => {
  it('Gmail refuse → la ligne passe à « echec » AVEC son motif, et le journal le dit', async () => {
    const { deps, trace } = monde({ issueGmail: { ok: false, motif: 'Gmail a refusé l’envoi : quotaExceeded' } });
    const r = await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(r).toMatchObject({ ok: false, code: 'refus_gmail' });
    expect(trace.finalisations[0]).toMatchObject({ id: 55, etat: 'echec', erreur: expect.stringContaining('quotaExceeded') });
    expect(trace.journal[0]).toMatchObject({ issue: 'echec', objet: DEMANDE.objet });
    expect(trace.brouillonsEnvoyes).toEqual([]); // le brouillon reste VIVANT : on n'a pas envoyé
  });

  it('Gmail accepte → « envoye », le brouillon quitte la liste, et le journal porte qui / à qui / quel objet', async () => {
    const { deps, trace } = monde();
    const r = await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(r.ok).toBe(true);
    expect(trace.finalisations[0]).toMatchObject({ id: 55, etat: 'envoye', gmailMessageId: 'g-1' });
    expect(trace.brouillonsEnvoyes).toEqual([12]);
    expect(trace.journal[0]).toMatchObject({
      issue: 'envoye', objet: 'Re: Fuite salle de bain',
      destinataires: ['martin@orange.fr', 'syndic@immo.fr', 'archive@criterimmo.fr'],
    });
    expect((trace.journal[0] as { auteur: Auteur }).auteur).toEqual(AUTEUR);
  });
});

describe('SANS CONNEXION GOOGLE, et sur un brouillon incomplet', () => {
  it('🔴 sans jeton : on le DIT, rien n’est écrit, et le message renvoie au guide', async () => {
    const { deps, trace } = monde({ jeton: null });
    const r = await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(r).toMatchObject({ ok: false, code: 'sans_jeton', motif: MENTION_SANS_JETON });
    expect(r.ok === false && r.motif).toContain('GUIDE_CONNEXION_GOOGLE_GESTION.md');
    expect(trace.ouvertures).toEqual([]); // le brouillon est conservé : rien n'a bougé
  });

  it('brouillon invalide : refusé AVANT de demander le jeton — on ne réveille pas Google pour rien', async () => {
    const { deps, trace } = monde();
    const r = await envoyerMessage({ ...DEMANDE, a: [], cc: [], cci: [] }, AUTEUR, deps);
    expect(r).toMatchObject({ ok: false, code: 'invalide' });
    expect(trace.ordre).toEqual(['droit']);
  });
});

/**
 * ══ 🔴🔴 LOT CLASSER-AVANT-ENVOI — LE GARDE SERVEUR : UN MAIL NON CLASSÉ NE PART PAS ══════════════════════════
 *
 * ARNO (01/10/2026) : « Ctrl/Cmd+Entrée et l'envoi programmé respectent la même règle, et LE SERVEUR LA VÉRIFIE
 * AUSSI (refus avec motif). »
 *
 * 🔴 POURQUOI UN GARDE SERVEUR ALORS QUE LE BOUTON EST GRISÉ. Un bouton désactivé évite une erreur ; il ne
 * protège de rien. Un onglet resté ouvert depuis avant ce lot, une requête rejouée par le navigateur, un script :
 * tous passent à côté de l'écran. C'est exactement le raisonnement de l'étape ② (`pretAEnvoyer`), et il vaut
 * autant ici.
 */
describe('🔴🔴 UN MAIL NON CLASSÉ NE PART PAS, ET LE SERVEUR LE DIT', () => {
  const nu = { ...DEMANDE, interne: undefined };

  it('🔴🔴 ni bien, ni « interne », ni « hors gestion » : REFUSÉ, avec le motif d’Arno', async () => {
    const { deps } = monde();
    const r = await envoyerMessage(nu, AUTEUR, deps);
    expect(r).toMatchObject({
      ok: false, code: 'invalide',
      motif: 'Classez ce mail avant de l’envoyer : Rattacher ou Interne.',
    });
  });

  /**
   * 🔴🔴 ET AVANT TOUTE ÉCRITURE. Le refus tombe après la relecture du droit et avant d'ouvrir la ligne d'envoi :
   * rien n'est écrit pour un message qui ne partira pas, et Google n'est pas réveillé pour rien.
   */
  it('🔴🔴 refusé AVANT la ligne d’envoi et AVANT Google', async () => {
    const { deps, trace } = monde();
    await envoyerMessage(nu, AUTEUR, deps);
    expect(trace.ordre).toEqual(['droit']);
    expect(trace.ouvertures).toEqual([]);
    expect(trace.envois).toEqual([]);
  });

  it('🔴 un BIEN coché suffit à le laisser partir', async () => {
    const { deps, trace } = monde();
    const r = await envoyerMessage({
      ...nu, cibles: [{ sorte: 'lot', cle: '421', id: null, libelle: '28 av. Marceau — lot 421' }],
    }, AUTEUR, deps);
    expect(r.ok).toBe(true);
    expect(trace.envois).toHaveLength(1);
  });

  it('🔴 « Interne » aussi', async () => {
    const { deps } = monde();
    expect((await envoyerMessage({ ...nu, interne: true }, AUTEUR, deps)).ok).toBe(true);
  });

  it('🔴 et « Hors gestion », hérité d’une conversation déjà marquée', async () => {
    const { deps } = monde();
    expect((await envoyerMessage({ ...nu, horsGestion: true }, AUTEUR, deps)).ok).toBe(true);
  });

  /**
   * 🔴 UN ÉVÉNEMENT N'EST PAS UN BIEN. La case verte dit « Rattaché » et liste des LOGEMENTS : une carte
   * d'événement cochée ailleurs ne doit pas faire croire que le courrier est classé.
   */
  it('🔴 une cible « evenement » SEULE ne suffit pas', async () => {
    const { deps } = monde();
    const r = await envoyerMessage({
      ...nu, cibles: [{ sorte: 'evenement', cle: null, id: 9, libelle: 'Visite' }],
    }, AUTEUR, deps);
    expect(r).toMatchObject({ ok: false, code: 'invalide' });
  });

  /**
   * ⚠️ L'ORDRE DES DEUX GARDES : un brouillon à la fois vide ET non classé se voit reprocher d'abord ce qui se
   * répare en premier — on n'envoie pas quelqu'un classer un message qu'il n'a pas encore écrit.
   */
  it('⚠️ un brouillon vide se voit d’abord reprocher d’être vide', async () => {
    const { deps } = monde();
    const r = await envoyerMessage({ ...nu, a: [], cc: [], cci: [] }, AUTEUR, deps);
    expect(r.ok === false && r.motif).toContain('destinataire');
  });
});

/**
 * 🔴 LOT CLASSER-AVANT-ENVOI — « HORS GESTION » HÉRITÉ, RETENU SUR L'ENVOI comme « Interne » l'est déjà.
 *
 * ⚠️ APRÈS LE MESSAGE PARTI, ET AU MIEUX-EFFORT : « hors gestion » porte sur un MESSAGE (migration 266), et le
 * message envoyé n'existe pas encore en base — c'est la relève qui le capturera.
 */
describe('🔴 « Hors gestion » hérité : l’intention est retenue, jamais imposée', () => {
  it('🔴 demandé ⇒ la dépendance est appelée avec l’envoi et son auteur', async () => {
    const { deps } = monde();
    const vus: unknown[] = [];
    deps.marquerHorsGestion = async (o) => { vus.push(o); };
    await envoyerMessage({ ...DEMANDE, interne: undefined, horsGestion: true }, AUTEUR, deps);
    expect(vus).toEqual([{ envoiId: 55, auteur: AUTEUR }]);
  });

  it('⚠️ non demandé ⇒ rien n’est appelé', async () => {
    const { deps } = monde();
    const vus: unknown[] = [];
    deps.marquerHorsGestion = async (o) => { vus.push(o); };
    await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(vus).toEqual([]);
  });

  /** ⚠️ ET ELLE NE PEUT PAS FAIRE ÉCHOUER UN ENVOI : le message est PARTI (règle du 24/09/2026). */
  it('⚠️ si elle échoue, le message reste parti — et l’incident est signalé', async () => {
    const { deps, trace } = monde();
    deps.marquerHorsGestion = async () => { throw new Error('migration 289 absente'); };
    const r = await envoyerMessage({ ...DEMANDE, interne: undefined, horsGestion: true }, AUTEUR, deps);
    expect(r.ok).toBe(true);
    expect(trace.incidents.map((i) => i.etape)).toContain('hors_gestion');
  });
});

describe('🔴 ⑤ LES EN-TÊTES QUI RANGENT LE MAIL DANS LE BON FIL', () => {
  it('In-Reply-To = le Message-ID d’origine ; References = la chaîne, complétée', async () => {
    const { deps, trace } = monde();
    await envoyerMessage(DEMANDE, AUTEUR, deps);
    const rfc = (trace.envois[0] as { rfc822: string }).rfc822;
    expect(rfc).toContain('In-Reply-To: <origine-42@orange.fr>');
    expect(rfc).toContain('References: <racine-1@orange.fr> <origine-42@orange.fr>');
  });

  it('la chaîne References garde la RACINE et les derniers — un en-tête sans fin fait rejeter le mail', () => {
    const longue = Array.from({ length: 40 }, (_, i) => `<m${i}@x.fr>`).join(' ');
    const c = chainerReferences(longue, '<dernier@x.fr>', 5) ?? '';
    const ids = c.split(' ');
    expect(ids).toHaveLength(5);
    expect(ids[0]).toBe('<m0@x.fr>');          // la racine identifie la conversation : elle ne se perd jamais
    expect(ids[4]).toBe('<dernier@x.fr>');
  });

  it('un nouveau message n’a NI In-Reply-To NI References — il n’est la réponse de personne', () => {
    expect(chainerReferences(null, null)).toBeNull();
    const rfc = construireRfc822({
      de: 'gestion@criterimmo.fr', deNom: 'CRITERIMMO', a: ['a@b.fr'], cc: [], cci: [],
      objet: 'Bonjour', corps: 'Texte', messageId: '<n@criterimmo.fr>',
    });
    expect(rfc).not.toContain('In-Reply-To');
    expect(rfc).not.toContain('References');
  });
});

describe('LE MESSAGE LUI-MÊME', () => {
  const rfc = construireRfc822({
    de: 'gestion@criterimmo.fr', deNom: 'CRITERIMMO', a: ['a@b.fr'], cc: ['c@d.fr'], cci: ['secret@e.fr'],
    objet: 'Réponse à votre demande', corps: 'Bonjour à vous', messageId: '<m@criterimmo.fr>',
  });

  it('🔴 LA COPIE CACHÉE N’EST PAS DANS LE MESSAGE : c’est précisément ce qu’elle existe pour éviter', () => {
    expect(rfc).not.toContain('secret@e.fr');
    expect(rfc).not.toContain('Bcc:');
  });

  it('l’objet accentué est encodé (RFC 2047) — sinon « Réponse » arrive en « R?ponse »', () => {
    expect(rfc).toContain('Subject: =?UTF-8?B?');
    expect(encoderEnTete('Reponse')).toBe('Reponse'); // pur ASCII : laissé lisible tel quel
    expect(encoderEnTete('Réponse')).toContain('=?UTF-8?B?');
  });

  it('le corps est en base64 déclaré : les accents et les lignes longues passent intacts', () => {
    expect(rfc).toContain('Content-Transfer-Encoding: base64');
    expect(rfc).toContain('charset="UTF-8"');
    const corps = rfc.split('\r\n\r\n')[1];
    expect(Buffer.from(corps.replace(/\r\n/g, ''), 'base64').toString('utf8')).toBe('Bonjour à vous');
  });

  it('le Message-ID porte NOTRE domaine, une horloge et un aléa — deux envois n’en partagent jamais un', () => {
    const a = fabriquerMessageId('criterimmo.fr', 'aaa', new Date('2026-09-24T12:00:00Z'));
    const b = fabriquerMessageId('criterimmo.fr', 'bbb', new Date('2026-09-24T12:00:00Z'));
    expect(a).toMatch(/^<\d+\.aaa@criterimmo\.fr>$/);
    expect(a).not.toBe(b);
    expect(domaineDe('Gestion <gestion@CRITERIMMO.fr>')).toBe('criterimmo.fr');
    expect(domaineDe('n’importe quoi')).toBe('criterimmo.fr'); // repli sûr, jamais un domaine inventé
  });

  it('le base64 remis à Gmail est « URL-safe » — la seule forme que l’API accepte', () => {
    const b = base64Url('ùûü??>>');
    expect(b).not.toContain('+');
    expect(b).not.toContain('/');
    expect(b).not.toContain('=');
  });
});

describe('L’APPEL À GMAIL, simulé', () => {
  it('un seul POST, avec le jeton en en-tête, la copie cachée dans l’enveloppe et le fil visé', async () => {
    const appels: { url: string; init?: RequestInit }[] = [];
    const faux = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      appels.push({ url: String(url), init });
      return { ok: true, status: 200, json: async () => ({ id: 'g-42' }) } as unknown as Response;
    });
    const r = await envoyerViaGmail({
      accessToken: 'jeton', rfc822: 'To: a@b.fr\r\n\r\ncorps', cci: ['secret@e.fr'], threadId: 'fil-9',
    }, { fetch: faux as unknown as typeof fetch });
    expect(r).toEqual({ ok: true, gmailMessageId: 'g-42' });
    expect(appels).toHaveLength(1);
    expect(appels[0].url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    expect(appels[0].init?.method).toBe('POST');
    const corps = JSON.parse(String(appels[0].init?.body)) as { raw: string; threadId: string };
    expect(corps.threadId).toBe('fil-9');
    // La copie cachée est dans l'ENVELOPPE remise à Gmail (qui distribue puis la retire), jamais lisible ailleurs.
    const brut = Buffer.from(corps.raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    expect(brut).toContain('Bcc: secret@e.fr');
  });

  it('un 403 dit la cause DOMINANTE et réparable : la portée d’envoi n’a pas été accordée', async () => {
    const faux = vi.fn(async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'insufficient' } }) } as unknown as Response));
    const r = await envoyerViaGmail({ accessToken: 'j', rfc822: 'x\r\n\r\ny' }, { fetch: faux as unknown as typeof fetch });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motif).toContain('GUIDE_CONNEXION_GOOGLE_GESTION.md');
  });

  it('le réseau tombe → « le message n’est pas parti », pas une erreur opaque', async () => {
    const faux = vi.fn(async () => { throw new Error('ECONNRESET'); });
    const r = await envoyerViaGmail({ accessToken: 'j', rfc822: 'x\r\n\r\ny' }, { fetch: faux as unknown as typeof fetch });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motif).toContain('n’est pas parti');
  });
});

describe('garanties STATIQUES — aucun envoi ne peut partir d’ailleurs', () => {
  it('🔴 AUCUN composant du navigateur n’atteint le chemin d’envoi', () => {
    const fichiers = readdirSync('app', { recursive: true })
      .map((p) => `app/${String(p).split(/[\\/]/).join('/')}`)
      .filter((p) => /\.tsx?$/.test(p) && !/\.test\./.test(p));
    const clients = fichiers.filter((p) => {
      try { return /^\s*(['"])use client\1/.test(readFileSync(p, 'utf8')); } catch { return false; }
    });
    expect(clients.length).toBeGreaterThan(50); // témoin : la découverte fonctionne
    for (const c of clients) {
      const src = readFileSync(c, 'utf8');
      for (const interdit of ['gestion/envoiGmail', 'gestion/envoi\'', 'gestion/redactionRepo', 'gestion/gardeEnvoi']) {
        expect(src.includes(interdit), `${c} atteint ${interdit}`).toBe(false);
      }
    }
  });

  it('🔴 la route des BROUILLONS n’importe aucun chemin d’envoi : enregistrer ne peut pas expédier', () => {
    // Sur les lignes d'IMPORT seulement : l'en-tête CITE ces chemins pour dire qu'elle ne les emprunte pas.
    const imports = readFileSync('app/(admin)/api/admin/gestion/brouillons/route.ts', 'utf8')
      .split('\n').filter((l) => /^\s*import\b/.test(l)).join('\n');
    for (const interdit of ['gestion/envoi', 'gestion/google', 'envoiGmail', 'messages/send']) {
      expect(imports.includes(interdit), interdit).toBe(false);
    }
  });

  it('le chemin d’envoi n’écrit RIEN dans les journaux applicatifs au-delà du métier', () => {
    for (const f of ['app/lib/gestion/envoi.ts', 'app/lib/gestion/envoiGmail.ts']) {
      const code = readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*(\*|\/\/)/.test(l.trim())).join('\n');
      expect(/console\.(log|info|warn|error)/.test(code), f).toBe(false);
    }
  });

  it('`envoiGmail` n’ouvre aucune connexion par lui-même : le transport est injecté', () => {
    const code = readFileSync('app/lib/gestion/envoiGmail.ts', 'utf8')
      .split('\n').filter((l) => !/^\s*(\*|\/\/)/.test(l.trim())).join('\n');
    // Le SEUL `fetch` du fichier est `deps.fetch` — jamais le global.
    expect(/(?<!deps\.)\bfetch\(/.test(code)).toBe(false);
    // 🔴 (15/11/2026) — un SEUL import permis : la garde des effets réels (recette : simulé ; hors production : refusé), au plus bas niveau
    expect(code.split('\n').filter((l) => /^\s*import\b/.test(l))).toEqual(["import { fetchSortant } from '../recette/garde';"]);
    expect(code).toContain('fetchSortant(deps.fetch)(ENDPOINT_GMAIL_ENVOI');
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 CORRECTIF DU 24/09/2026 — LE PREMIER VRAI ENVOI D'ARNO, RENDU COMME UN ÉCHEC ALORS QU'IL ÉTAIT PARTI.
 *
 * Mesuré en base avant d'écrire une ligne de correctif : `gestion_envoi` id 1 en état `envoye`, son `gmail_message_id`
 * renseigné, le brouillon 7 marqué envoyé — et ZÉRO ligne de journal. La cause : l'écriture du journal, APRÈS l'envoi,
 * était refusée par la règle `gestion_journal_entite_chk` (code 23514), et l'exception remontait jusqu'à la route.
 *
 * Ces épreuves FONT échouer chacun des trois gestes d'après-envoi, l'un après l'autre, et exigent à chaque fois la
 * même chose : le verdict rendu reste « envoyé ». C'est le seul point qui compte — le message, lui, est chez le
 * destinataire, et aucune écriture en retard ne le rappellera.
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
describe('🔴 UNE FOIS GMAIL ACCEPTÉ, PLUS RIEN NE PEUT RENDRE UN ÉCHEC', () => {
  it('le JOURNAL refusé par la base (le défaut du 23/09) : l’envoi reste un SUCCÈS', async () => {
    const { deps, trace } = monde({ casser: ['journal'] });
    const r = await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(r).toMatchObject({ ok: true, deja: false });
    expect(r.ok && r.envoi.etat).toBe('envoye');
    // L'incident est signalé — au serveur, pas à l'écran — et il NOMME l'étape qui a manqué.
    expect(trace.incidents.map((i) => i.etape)).toEqual(['journal']);
  });

  it('la FINALISATION de la ligne refusée : l’envoi reste un succès, et le reste se fait quand même', async () => {
    const { deps, trace } = monde({ casser: ['finaliser'] });
    const r = await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(r).toMatchObject({ ok: true });
    expect(trace.incidents.map((i) => i.etape)).toEqual(['finaliser']);
    // 🔴 Un geste manqué n'annule pas les suivants : le brouillon est marqué, le journal est écrit.
    expect(trace.brouillonsEnvoyes).toEqual([12]);
    expect(trace.journal).toHaveLength(1);
  });

  it('le MARQUAGE du brouillon refusé : l’envoi reste un succès, et le journal est écrit', async () => {
    const { deps, trace } = monde({ casser: ['brouillon'] });
    const r = await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(r).toMatchObject({ ok: true });
    expect(trace.incidents.map((i) => i.etape)).toEqual(['brouillon']);
    expect(trace.journal).toHaveLength(1);
  });

  it('les TROIS refusés d’un coup : l’envoi reste un succès, et les trois incidents sont signalés', async () => {
    const { deps, trace } = monde({ casser: ['finaliser', 'brouillon', 'journal'] });
    const r = await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(r).toMatchObject({ ok: true });
    expect(trace.incidents.map((i) => i.etape)).toEqual(['finaliser', 'brouillon', 'journal']);
  });

  it('CÔTÉ ÉCHEC AUSSI : un journal refusé ne doit pas recouvrir le motif RÉEL du refus de Gmail', async () => {
    const { deps, trace } = monde({
      casser: ['journal', 'finaliser'],
      issueGmail: { ok: false, motif: 'Gmail a refusé : quota d’envoi dépassé.' },
    });
    const r = await envoyerMessage(DEMANDE, AUTEUR, deps);
    // C'est la raison de GMAIL qu'Arno doit lire, pas l'incident de journal qui l'aurait masquée.
    expect(r).toMatchObject({ ok: false, code: 'refus_gmail', motif: 'Gmail a refusé : quota d’envoi dépassé.' });
    expect(trace.incidents.map((i) => i.etape)).toEqual(['finaliser', 'journal']);
  });

  it('le journal reçoit l’identifiant de la ligne d’envoi — c’est lui qui dit OÙ la ranger', async () => {
    const { deps, trace } = monde();
    await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(trace.journal[0]).toMatchObject({ envoiId: 55, issue: 'envoye' });
  });
});

/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 🔴 LOT REDACTION-GMAIL — LE HTML QUI PART, ET LE CLASSEMENT DEMANDÉ PENDANT L'ÉCRITURE.
 *
 * CE QUE CE BLOC PROTÈGE :
 *   ① le corps HTML arrive bien dans le message, en `multipart/alternative` — sinon la mise en forme se perd en
 *      silence entre l'écran et Gmail, et personne ne s'en aperçoit avant le destinataire ;
 *   ② sans HTML, l'envoi est EXACTEMENT celui d'avant ce lot. Aucun envoi existant ne change de forme ;
 *   ③ le classement est posé APRÈS l'envoi réussi, jamais avant — et JAMAIS sur un envoi refusé ;
 *   ④ 🔴 un classement qui échoue NE CHANGE PAS LE VERDICT. Une fois que Gmail a accepté, plus rien ne peut rendre
 *      un échec : c'est la règle du 24/09/2026, née d'un vrai message parti qu'on a cru perdu.
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 */
describe('🔴 LOT REDACTION-GMAIL — le HTML et le classement', () => {
  const CIBLES = [{ sorte: 'lot', cle: '513', id: null, libelle: 'Lot 513 — 12 rue des Lilas' }];

  it('① le corps HTML arrive dans le message remis à Gmail', async () => {
    const { deps, trace } = monde();
    await envoyerMessage({ ...DEMANDE, corpsHtml: '<p>Bonjour <b>Madame</b></p>' }, AUTEUR, deps);
    const rfc = (trace.envois[0] as { rfc822: string }).rfc822;
    expect(rfc).toContain('multipart/alternative');
    expect(rfc.indexOf('text/plain')).toBeLessThan(rfc.indexOf('text/html'));
  });

  it('② SANS html : l’envoi est exactement celui d’avant ce lot', async () => {
    const { deps, trace } = monde();
    await envoyerMessage(DEMANDE, AUTEUR, deps);
    const rfc = (trace.envois[0] as { rfc822: string }).rfc822;
    expect(rfc).not.toContain('text/html');
    expect(rfc).toContain('Content-Type: text/plain');
  });

  it('③ le classement est posé APRÈS l’envoi réussi, avec l’auteur', async () => {
    const { deps, trace } = monde();
    const r = await envoyerMessage({ ...DEMANDE, cibles: CIBLES }, AUTEUR, deps);
    expect(r.ok).toBe(true);
    expect(trace.classements).toHaveLength(1);
    expect(trace.classements[0]).toMatchObject({
      envoiId: 55, gmailMessageId: 'g-1', cibles: CIBLES, auteur: AUTEUR,
    });
  });

  /** 🔴 JAMAIS sur un envoi refusé : on classerait un message qui n'existe pas. */
  it('🔴 ③ AUCUN classement quand Gmail refuse', async () => {
    const { deps, trace } = monde({ issueGmail: { ok: false, motif: 'adresse invalide' } });
    const r = await envoyerMessage({ ...DEMANDE, cibles: CIBLES }, AUTEUR, deps);
    expect(r.ok).toBe(false);
    expect(trace.classements).toEqual([]);
  });

  it('sans cible demandée, on n’appelle même pas la pose', async () => {
    const { deps, trace } = monde();
    await envoyerMessage(DEMANDE, AUTEUR, deps);
    expect(trace.classements).toEqual([]);
  });

  /**
   * 🔴 ④ LA RÈGLE DU 24/09/2026, ÉTENDUE AU CLASSEMENT. Une fois que Gmail a accepté, le message EST parti :
   * aucune comptabilité en retard ne doit faire croire le contraire, sous peine de faire renvoyer le même mail.
   */
  it('🔴 ④ un classement qui ÉCHOUE ne change PAS le verdict — et l’incident est signalé', async () => {
    const { deps, trace } = monde({ casser: ['classement'] });
    const r = await envoyerMessage({ ...DEMANDE, cibles: CIBLES }, AUTEUR, deps);
    expect(r.ok).toBe(true);
    expect(trace.incidents.map((i) => i.etape)).toContain('classement');
  });

  it('le classement vient APRÈS le journal : c’est la pièce la moins critique, et la plus facile à refaire', async () => {
    const { deps, trace } = monde();
    await envoyerMessage({ ...DEMANDE, cibles: CIBLES }, AUTEUR, deps);
    expect(trace.journal).toHaveLength(1);
    expect(trace.classements).toHaveLength(1);
  });
});
