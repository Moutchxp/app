import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * ══ 🔴🔴 (Arno, 01/12/2026, option b du compteur 128 / 136 du rattrapage 7) L'ESSAI ET L'APPLICATION DONNENT LE MÊME NOMBRE ════════════════════
 * « l'essai recalcule en lecture seule EXACTEMENT ce que fera la projection (mêmes gestes, même compte) ». Sur les MÊMES données, la projection
 * (`projeterLeFil`) tourne deux fois : avec les VRAIES écritures de l'application (`rattacher`, `marquerHorsGestion`, `annulerInterneDesMessages`,
 * `declarerNonInterneDesMessages`, `poserInterventions`… — leur code réel, sur une base en mémoire qui interprète leurs requêtes), puis avec les
 * écritures d'essai (`ecrituresDEssai`). Le compte doit être le même, fil par fil, et l'essai ne doit RIEN écrire.
 * Les cas sont ceux qui faisaient l'écart : un bien rattaché lève la marque « hors gestion » et « interne » de son mail (les gestes suivants ne
 * comptent plus), le repli sur la marque d'échange, les documents, les mails sortis du suivi, les interventions, une fenêtre « interne ».
 */
interface Lien { id: number; m: number; sorte: string; cle: string; statut: string; motif: string | null; regle: string | null }
interface Base {
  mails: { id: number; fil: number; sens: string; objet: string }[];
  periodes: { id: number; fil: number; depuis: number; sorte: 'biens' | 'hors_gestion' | 'interne'; biens: string[]; personnes?: { sorte: string; cle: string; libelle: string }[] }[];
  liens: Lien[];
  hg: { m: number; vivante: boolean }[];
  mi: { m: number; vivante: boolean }[];
  filInterne: { fil: number; vivante: boolean }[];
}
let base: Base;
let prochainId = 1000;
const ecritures: string[] = [];
const plat = (s: string) => s.replace(/\s+/g, ' ').trim();
const ids = (p: unknown): number[] => (Array.isArray(p) ? p.map(Number) : [Number(p)]);

/** La base en mémoire : chaque requête de la projection et des écritures réelles, interprétée ; une requête inconnue fait échouer l'épreuve. */
async function requete(sql: string, params: unknown[] = []): Promise<{ rows: unknown[] }> {
  const s = plat(sql);
  const ecrit = (t: string) => { ecritures.push(t); };
  // ── lectures de la projection
  if (s.startsWith('SELECT id::text FROM gestion_message WHERE fil_id = $1 ORDER BY recu_le, id'))
    return { rows: base.mails.filter((m) => m.fil === params[0]).map((m) => ({ id: String(m.id) })) };
  if (s.startsWith('SELECT id::text, sens, objet, exclu_par_regle_id FROM gestion_message WHERE fil_id'))
    return { rows: base.mails.filter((m) => m.fil === params[0]).map((m) => ({ id: String(m.id), sens: m.sens, objet: m.objet, exclu_par_regle_id: null })) };
  if (s.includes('FROM gestion_fil_periode p WHERE p.fil_id = $1'))
    return { rows: base.periodes.filter((p) => p.fil === params[0]).map((p) => ({ id: String(p.id), depuis_message_id: String(p.depuis), sorte: p.sorte, cree_par_libelle: 'Arno',
      cree_le: '2026-11-01T00:00:00Z', biens: p.biens.map((cle) => ({ cle, libelle: `bien ${cle}` })), personnes: p.personnes ?? null })) };
  if (s.includes('FROM gestion_message_exception e')) return { rows: [] };
  if (s.includes('to_char(recu_le AT TIME ZONE')) return { rows: ids(params[0]).map((id) => ({ id: String(id), le: '2026-11-30' })) };
  if (s.startsWith('SELECT fil_id::text, pose_le::text, pose_par_libelle FROM gestion_fil_interne'))
    return { rows: base.filInterne.filter((f) => f.vivante && ids(params[0]).includes(f.fil)).map((f) => ({ fil_id: String(f.fil), pose_le: 'x', pose_par_libelle: 'Arno' })) };
  if (s.startsWith('SELECT 1 FROM gestion_fil_interne WHERE fil_id = $1 AND retire_le IS NULL'))
    return { rows: base.filInterne.filter((f) => f.vivante && f.fil === params[0]).map(() => ({ '?column?': 1 })) };
  if (s.startsWith("SELECT id::text, message_id::text, cible_cle, (coalesce(motif, '') = $2) AS par_le_suivi FROM gestion_rattachement"))
    return { rows: base.liens.filter((l) => ids(params[0]).includes(l.m) && l.sorte === 'lot' && l.statut === 'confirme')
      .map((l) => ({ id: String(l.id), message_id: String(l.m), cible_cle: l.cle, par_le_suivi: l.motif === params[1] })) };
  if (s.startsWith("SELECT message_id::text, cible_cle FROM gestion_rattachement WHERE message_id = ANY($1::bigint[]) AND cible_sorte = 'lot' AND statut = 'sorti'"))
    return { rows: base.liens.filter((l) => ids(params[0]).includes(l.m) && l.sorte === 'lot' && l.statut === 'sorti').map((l) => ({ message_id: String(l.m), cible_cle: l.cle })) };
  // ── lectures de l'essai
  if (s.startsWith('SELECT message_id::text AS m FROM gestion_hors_gestion'))
    return { rows: base.hg.filter((h) => h.vivante && ids(params[0]).includes(h.m)).map((h) => ({ m: String(h.m) })) };
  if (s.startsWith('SELECT message_id::text AS m, (retire_le IS NULL) AS vivante FROM gestion_message_interne'))
    return { rows: base.mi.filter((x) => ids(params[0]).includes(x.m)).map((x) => ({ m: String(x.m), vivante: x.vivante })) };
  if (s.startsWith('SELECT DISTINCT message_id::text AS m FROM gestion_rattachement'))
    return { rows: [...new Set(base.liens.filter((l) => ids(params[0]).includes(l.m) && l.sorte === 'lot' && ['propose', 'confirme'].includes(l.statut)).map((l) => l.m))].map((m) => ({ m: String(m) })) };
  if (s.startsWith('SELECT message_id::text AS m, cible_sorte AS sorte, cible_cle AS cle'))
    return { rows: base.liens.filter((l) => ids(params[0]).includes(l.m) && l.regle === params[1] && ['propose', 'confirme'].includes(l.statut))
      .map((l) => ({ m: String(l.m), sorte: l.sorte, cle: l.cle, par_le_suivi: l.motif === params[2] })) };
  // ── les vraies écritures : `rattacher`
  if (s.includes('FROM gestion_annuaire_lot lo')) return { rows: [] };
  if (s.startsWith('SELECT id FROM gestion_rattachement WHERE message_id = $1 AND coalesce(piece_id, 0) = $2')) {
    const voulus = s.includes("statut = 'sorti'") ? ['sorti'] : ['propose', 'confirme'];
    return { rows: base.liens.filter((l) => l.m === params[0] && l.sorte === params[2] && l.cle === params[3] && voulus.includes(l.statut)).map((l) => ({ id: String(l.id) })) };
  }
  if (s.startsWith('INSERT INTO gestion_rattachement')) {
    const intervention = s.includes('regle');
    const [m, sorte, cle] = intervention ? [params[0], params[1], params[2]] : [params[0], params[2], params[3]];
    if (intervention && !base.liens.some((l) => l.m === m && l.sorte === 'lot' && ['propose', 'confirme'].includes(l.statut)))
      throw new Error(`une intervention ne se pose pas sans le bien du même mail (message ${m})`); // le déclencheur de la migration 293
    const id = prochainId++;
    base.liens.push({ id, m: Number(m), sorte: String(sorte), cle: String(cle), statut: 'confirme', motif: String(intervention ? params[5] : params[6]), regle: intervention ? String(params[4]) : null });
    ecrit(`lien ${m} ${sorte}:${cle}`);
    return { rows: [{ id: String(id) }] };
  }
  if (s.startsWith('INSERT INTO gestion_journal')) return { rows: [] };
  if (s.startsWith("SELECT set_config('svav.sortie_suivi'")) return { rows: [] };
  if (s.startsWith("UPDATE gestion_rattachement SET statut = 'retire'") && s.includes('WHERE id = $1')) {
    const l = base.liens.find((x) => x.id === params[0])!; l.statut = 'retire'; ecrit(`retrait ${l.id}`); return { rows: [] };
  }
  if (s.startsWith("UPDATE gestion_rattachement r SET statut = 'retire'")) return { rows: [] }; // la cascade : aucune proposition ici
  // ── « hors gestion »
  if (s.startsWith('INSERT INTO gestion_hors_gestion')) {
    const neufs = ids(params[0]).filter((m) => !base.hg.some((h) => h.m === m && h.vivante));
    for (const m of neufs) { base.hg.push({ m, vivante: true }); ecrit(`hg+ ${m}`); }
    return { rows: neufs.map((m) => ({ id: String(m) })) };
  }
  if (s.startsWith('UPDATE gestion_hors_gestion')) {
    const touches = base.hg.filter((h) => h.vivante && ids(params[0]).includes(h.m));
    for (const h of touches) { h.vivante = false; ecrit(`hg- ${h.m}`); }
    return { rows: touches.map((h) => ({ id: String(h.m) })) };
  }
  // ── « interne » d'un mail, d'un échange
  if (s.startsWith('SELECT m.id::text,') && s.includes('AS echange FROM gestion_message m'))
    return { rows: ids(params[0]).map((id) => {
      const fil = base.mails.find((m) => m.id === id)!.fil;
      return { id: String(id), vivante: base.mi.some((x) => x.m === id && x.vivante), connue: base.mi.some((x) => x.m === id), echange: base.filInterne.some((f) => f.fil === fil && f.vivante) };
    }) };
  if (s.startsWith('SELECT DISTINCT ON (message_id) message_id::text'))
    return { rows: ids(params[0]).flatMap((id) => { const l = base.mi.filter((x) => x.m === id).at(-1); return l === undefined ? [] : [{ message_id: String(id), vivante: l.vivante, pose_le: 'x', pose_par: 'x' }]; }) };
  if (s.startsWith('INSERT INTO gestion_message_interne')) {
    const nee = s.includes('retire_le, retire_par'); // la ligne NÉE RETIRÉE de `declarerNonInterneDesMessages` (pas l'ON CONFLICT de la marque)
    const neufs = ids(params[0]).filter((m) => (nee ? !base.mi.some((x) => x.m === m) : !base.mi.some((x) => x.m === m && x.vivante)));
    for (const m of neufs) { base.mi.push({ m, vivante: !nee }); ecrit(`${nee ? 'non-interne' : 'interne+'} ${m}`); }
    return { rows: neufs.map((m) => ({ id: String(m) })) };
  }
  if (s.startsWith('UPDATE gestion_message_interne')) {
    const touches = base.mi.filter((x) => x.vivante && ids(params[0]).includes(x.m));
    for (const x of touches) { x.vivante = false; ecrit(`interne- ${x.m}`); }
    return { rows: touches.map((x) => ({ id: String(x.m) })) };
  }
  if (s.startsWith('INSERT INTO gestion_fil_interne')) {
    const neufs = ids(params[0]).filter((f) => !base.filInterne.some((x) => x.fil === f && x.vivante));
    for (const f of neufs) { base.filInterne.push({ fil: f, vivante: true }); ecrit(`echange-interne ${f}`); }
    return { rows: neufs.map((f) => ({ id: String(f) })) };
  }
  // ── les interventions (`poserInterventions`)
  if (s.includes('FROM gestion_rattachement WHERE message_id = $1 AND regle = $2') && s.includes('FOR UPDATE'))
    return { rows: base.liens.filter((l) => l.m === params[0] && l.regle === params[1] && ['propose', 'confirme'].includes(l.statut))
      .map((l) => ({ id: String(l.id), cible_sorte: l.sorte, cible_cle: l.cle, par_le_suivi: l.motif === params[2] })) };
  throw new Error(`requête non prévue par l'épreuve : ${s.slice(0, 160)}`);
}
vi.mock('../db/client', () => ({ query: (sql: string, p?: unknown[]) => requete(sql, p), withTransaction: async (f: (q: typeof requete) => unknown) => f(requete) }));
vi.mock('./schema', async (orig) => ({
  ...(await orig<typeof import('./schema')>()),
  periodesDisponibles: async () => true, rattachementsDisponibles: async () => true, interventionsDisponibles: async () => true,
  interneDuMessageDisponible: async () => true, horsGestionDisponible: async () => true, interneDisponible: async () => true,
}));
vi.mock('./traceOneShotRepo', async (orig) => ({ ...(await orig<typeof import('./traceOneShotRepo')>()), traceOneShotDisponible: async () => false }));
vi.mock('./contactExterneRepo', async (orig) => ({
  ...(await orig<typeof import('./contactExterneRepo')>()),
  aDesInterventions: async () => false, rolesALaDateDesMails: async () => new Map(),
}));

const { projeterLeFil, ecrituresDEssai, heriterLesNouveauxMails } = await import('./periodeRepo');
const { AUTEUR_HERITAGE, heriterLesReponsesEnvoyees } = await import('./heritageReponsesRepo');

const MARQUE = 'posé par le suivi de la conversation';
const lien = (m: number, cle: string, statut = 'confirme', motif: string | null = MARQUE): Lien => ({ id: prochainId++, m, sorte: 'lot', cle, statut, motif, regle: null });
const mail = (id: number, fil: number, sens = 'recu', objet = 'Re: travaux') => ({ id, fil, sens, objet });
/** Les cas : chacun est un fil ; le compte attendu est écrit à la main (ce que fait la projection), et l'essai doit le retrouver. */
const CAS: { nom: string; fil: number; attendu: number; base: () => Partial<Base> }[] = [
  { nom: 'deux biens ; la réponse portait « hors gestion » et « interne » : le rattachement les LÈVE, les annulations ne comptent plus', fil: 10, attendu: 3, base: () => ({
    mails: [mail(101, 10), mail(102, 10, 'envoye')], periodes: [{ id: 1, fil: 10, depuis: 101, sorte: 'biens', biens: ['L1', 'L2'] }],
    liens: [lien(101, 'L1')], hg: [{ m: 102, vivante: true }], mi: [{ m: 102, vivante: true }] }) },
  { nom: 'échange marqué « interne » (le repli) : le rattachement déclare chaque mail non interne — pas de geste en plus', fil: 20, attendu: 2, base: () => ({
    mails: [mail(201, 20), mail(202, 20, 'envoye')], periodes: [{ id: 2, fil: 20, depuis: 201, sorte: 'biens', biens: ['L3'] }], filInterne: [{ fil: 20, vivante: true }] }) },
  { nom: 'échange « interne », un mail déjà rattaché : sur lui, la déclaration « non interne » est un geste', fil: 25, attendu: 2, base: () => ({
    mails: [mail(251, 25), mail(252, 25)], periodes: [{ id: 3, fil: 25, depuis: 251, sorte: 'biens', biens: ['L4'] }], filInterne: [{ fil: 25, vivante: true }], liens: [lien(251, 'L4')] }) },
  { nom: 'fenêtre « hors gestion » : la marque posée sur le mail qui ne l’a pas', fil: 30, attendu: 1, base: () => ({
    mails: [mail(301, 30), mail(302, 30)], periodes: [{ id: 4, fil: 30, depuis: 301, sorte: 'hors_gestion', biens: [] }], hg: [{ m: 301, vivante: true }] }) },
  { nom: 'fenêtre « interne » : la marque du mail, la levée de « hors gestion », la marque de l’échange', fil: 40, attendu: 3, base: () => ({
    mails: [mail(401, 40), mail(402, 40)], periodes: [{ id: 5, fil: 40, depuis: 401, sorte: 'interne', biens: [] }], mi: [{ m: 402, vivante: true }], hg: [{ m: 401, vivante: true }] }) },
  { nom: 'un document envoyé et un mail sorti du suivi : aucun bien posé sur eux', fil: 50, attendu: 1, base: () => ({
    mails: [mail(501, 50, 'envoye', 'Document CRITERIMMO — avis'), mail(502, 50), mail(503, 50)],
    periodes: [{ id: 6, fil: 50, depuis: 501, sorte: 'biens', biens: ['L5'] }], liens: [lien(502, 'L5', 'sorti')] }) },
  { nom: 'les interventions de la fenêtre : posées sur chaque mail qui a son bien, une ancienne du suivi retirée, une posée à la main gardée', fil: 55, attendu: 4, base: () => ({
    mails: [mail(551, 55), mail(552, 55)],
    periodes: [{ id: 9, fil: 55, depuis: 551, sorte: 'biens', biens: ['L8'], personnes: [{ sorte: 'locataire', cle: 'T1', libelle: 'Locataire _TEST' }] }],
    liens: [lien(551, 'L8'), { id: prochainId++, m: 551, sorte: 'proprietaire', cle: 'P9', statut: 'confirme', motif: 'intervention posée par le suivi de la conversation', regle: 'intervention' },
      { id: prochainId++, m: 552, sorte: 'proprietaire', cle: 'P8', statut: 'confirme', motif: 'à la main', regle: 'intervention' }] }) },
  { nom: 'un mail antérieur à toute fenêtre : on n’y touche pas', fil: 60, attendu: 1, base: () => ({
    mails: [mail(601, 60), mail(602, 60)], periodes: [{ id: 7, fil: 60, depuis: 602, sorte: 'biens', biens: ['L6'] }], hg: [{ m: 601, vivante: true }] }) },
];
const remplir = (p: Partial<Base>): Base => structuredClone({ mails: [], periodes: [], liens: [], hg: [], mi: [], filInterne: [], ...p });

beforeEach(() => { ecritures.length = 0; });

describe('🔴 l’essai et l’application donnent le MÊME nombre de gestes sur les mêmes données — et l’essai n’écrit rien', () => {
  for (const c of CAS) {
    it(c.nom, async () => {
      const donnees = c.base();
      base = remplir(donnees);
      const avant = structuredClone(base);
      const essai = await projeterLeFil(c.fil, AUTEUR_HERITAGE, { ecritures: ecrituresDEssai });
      expect(base).toEqual(avant);           // l'essai n'a rien écrit
      expect(ecritures).toEqual([]);
      const application = await projeterLeFil(c.fil, AUTEUR_HERITAGE);
      expect(ecritures.length).toBeGreaterThan(0); // l'application, elle, a écrit
      expect([essai, application]).toEqual([c.attendu, c.attendu]);
      // rejouée après coup, sur la base que l'application a laissée : de nouveau le même nombre, et l'essai n'écrit toujours rien
      const apres = structuredClone(base);
      const rejeuEssai = await projeterLeFil(c.fil, AUTEUR_HERITAGE, { ecritures: ecrituresDEssai });
      expect(base).toEqual(apres);
      expect(rejeuEssai).toBe(await projeterLeFil(c.fil, AUTEUR_HERITAGE));
    });
  }

  it('une intervention sur un mail sans bien : la base refuse, l’application échoue sur ce fil — l’essai aussi', async () => {
    base = remplir({ mails: [mail(701, 70, 'envoye', 'Document CRITERIMMO'), mail(702, 70)],
      periodes: [{ id: 8, fil: 70, depuis: 701, sorte: 'biens', biens: ['L7'], personnes: [{ sorte: 'locataire', cle: 'T7', libelle: 'Locataire _TEST' }] }],
      liens: [lien(702, 'L7', 'sorti')] });
    await expect(projeterLeFil(70, AUTEUR_HERITAGE, { ecritures: ecrituresDEssai })).rejects.toThrow(/sans le bien du même mail/);
    await expect(projeterLeFil(70, AUTEUR_HERITAGE)).rejects.toThrow(/sans le bien du même mail/);
  });

  it('le rattrapage entier : la passe d’essai et la passe de l’application annoncent les mêmes fils et les mêmes gestes', async () => {
    const tous = (): Base => remplir(CAS.reduce<Partial<Base>>((t, c) => { const b = c.base();
      return { mails: [...(t.mails ?? []), ...(b.mails ?? [])], periodes: [...(t.periodes ?? []), ...(b.periodes ?? [])], liens: [...(t.liens ?? []), ...(b.liens ?? [])],
        hg: [...(t.hg ?? []), ...(b.hg ?? [])], mi: [...(t.mi ?? []), ...(b.mi ?? [])], filInterne: [...(t.filInterne ?? []), ...(b.filInterne ?? [])] }; }, {}));
    const reponses = CAS.map((c) => ({ messageId: c.fil * 10 + 2, filId: c.fil, recuLe: 'x', objet: 'Re: x', fenetreId: 1, manquants: [], voie: null }));
    base = tous();
    const essai = await heriterLesReponsesEnvoyees({ deps: { reponses: async () => reponses, heriter: (f, a) => heriterLesNouveauxMails(f, a, { ecritures: ecrituresDEssai }) } });
    expect(ecritures).toEqual([]);
    const application = await heriterLesReponsesEnvoyees({ deps: { reponses: async () => reponses, heriter: (f, a) => heriterLesNouveauxMails(f, a) } });
    expect(essai).toEqual(application);
    expect(application).toEqual({ reponses: CAS.length, fils: CAS.length, gestes: CAS.reduce((t, c) => t + c.attendu, 0), enEchec: [] });
  });
});
