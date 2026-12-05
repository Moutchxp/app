import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 19h09, point 1) — LA RÈGLE GÉNÉRALE DES BOÎTES ANNEXES, VERROUILLÉE ══════════════════════════════════════════════════════════════
 * « lorsque l'on ouvre une conversation depuis l'une de ces boîtes mails annexes (20 % ou Entretiens), alors toute la conversation est historisée dans la
 * boîte annexe respective, y compris les messages qui auraient été répondus directement depuis la boîte générale ». Base simulée : un fil F ouvert depuis
 * la boîte annexe (un mail parti de la ligne), ses messages venus de partout ; un fil G jamais ouvert depuis une boîte annexe.
 */
type Msg = { id: number; fil: number; sens: 'envoye' | 'recu'; d_ou: 'annexe' | 'generale' | 'transfert' | 'recu' };
const h = vi.hoisted(() => ({ sql: [] as string[], liens: [] as { module: string; cle: string; fil: number | null; filEnvoi: number | null }[], messages: [] as Msg[] }));
vi.mock('../db/client', () => ({ query: async (s: string, v: unknown[] = []) => {
  const t = s.replace(/\s+/g, ' '); h.sql.push(t);
  if (t.includes('FROM gestion_location_mail_vingt l JOIN gestion_envoi e') || t.includes('FROM gestion_location_mail_entretien l JOIN gestion_envoi e')) {
    const mod = t.includes('gestion_location_mail_vingt l') ? 'vingt' : 'entretien';
    return { rows: h.liens.filter((x) => x.module === mod).map((x) => ({ cle: x.cle, modele: null, le: '2026-12-01T10:00', a: ['loc@exemple.test'], cc: [], cci: [],
      message: x.fil === null ? null : '1', fil: (x.fil ?? x.filEnvoi) === null ? null : String(x.fil ?? x.filEnvoi) })) };
  }
  if (t.includes('count(*)::text AS nombre') && t.includes('FROM gestion_message m WHERE m.fil_id = ANY($1::bigint[])')) {
    const fils = (v[0] as number[]);
    return { rows: fils.map((f) => ({ fil: String(f), nombre: String(h.messages.filter((m) => m.fil === f).length), dernier: '2026-12-01T12:00' })) };
  }
  return { rows: [] };
} }));
vi.mock('../location/sondeLocation', () => ({ colonneExisteMemo: async () => true }));
const { mailsDeLaBoite, sqlFilDeBoiteAnnexe } = await import('./boitesAnnexesRepo');
const { BOITES_ANNEXES, RATTACHEMENT_BOITE_ANNEXE } = await import('./boitesAnnexes');
const { comptesDesFils } = await import('../location/mailVingtPourcentRepo');
const { echangesDeLaLigne } = await import('../location/vingtPourcent');
const { preparerBrouillon } = await import('./redaction');

beforeEach(() => {
  h.sql = [];
  // le fil 10 : ouvert depuis la boîte annexe (20 % : sortie 5 ; Entretiens : bien 7, locataire 3) ; le fil 20 : jamais
  h.liens = [{ module: 'vingt', cle: '5', fil: 10, filEnvoi: null }, { module: 'entretien', cle: '7-3', fil: 10, filEnvoi: null }];
  h.messages = [{ id: 1, fil: 10, sens: 'envoye', d_ou: 'annexe' }, { id: 2, fil: 10, sens: 'recu', d_ou: 'recu' }, { id: 3, fil: 10, sens: 'envoye', d_ou: 'generale' },
    { id: 4, fil: 10, sens: 'envoye', d_ou: 'transfert' }, { id: 5, fil: 20, sens: 'envoye', d_ou: 'generale' }];
});

const boite = async (module: 'vingt_pourcent' | 'entretiens', id: number, cle: string) => {
  const mails = (await mailsDeLaBoite(module, [id])).get(cle) ?? [];
  const comptes = await comptesDesFils([...new Set(mails.map((m) => m.filId).filter((f): f is number => f !== null))]);
  return echangesDeLaLigne(mails, comptes);
};

describe('🔴🔴 toute la conversation dans la boîte annexe, d’où que l’on réponde', () => {
  for (const [module, id, cle] of [['vingt_pourcent', 5, '5'], ['entretiens', 7, '7-3']] as const) {
    it(`${BOITES_ANNEXES[module].module} : la réponse envoyée depuis la boîte GÉNÉRALE, la réponse REÇUE et le TRANSFERT sont présents ; le fil jamais ouvert depuis la boîte : absent`, async () => {
      const e = await boite(module, id, cle);
      expect(e).toEqual({ fils: [10], nombre: 4, dernierLe: '2026-12-01T12:00' }); // les 4 messages du fil 10, rien du fil 20
      // le compte et la liste lisent TOUT le fil : aucun filtre sur l'origine (boîte, sens, voie)
      const c = h.sql.find((s) => s.includes('count(*)::text AS nombre'))!;
      expect(c).not.toMatch(/sens|voie|gestion_envoi/);
    });
  }
  it('le fil d’un mail parti mais pas encore reconnu sans ambiguïté : celui auquel l’envoi répond (écart corrigé)', async () => {
    h.liens = [{ module: 'entretien', cle: '7-3', fil: null, filEnvoi: 10 }];
    expect((await boite('entretiens', 7, '7-3'))?.fils).toEqual([10]);
    // la règle : le fil du message reconnu, sinon celui de l'envoi (🔴 05/12/2026 : le message lu par sa clé primaire, plus par une jointure sur expression)
    expect(h.sql.find((s) => s.includes('FROM gestion_location_mail_entretien l'))).toContain('coalesce((SELECT mm.fil_id FROM gestion_message mm WHERE mm.id = x.message_id), x.fil_envoi)::text AS fil');
  });
  it('un transfert reste dans le fil : il répond au message transféré (In-Reply-To / References), comme une réponse', () => {
    const origine = { messageId: 4, objet: 'Entretien', de: 'loc@exemple.test', a: [], cc: [], recuLe: '2026-12-01', corps: 'x', destReplyTo: null } as never;
    expect(preparerBrouillon('transferer', origine, { adresseGestion: 'gestion@criterimmo.fr' } as never).repondALeMessageId).toBe(4);
    expect(preparerBrouillon('repondre', origine, { adresseGestion: 'gestion@criterimmo.fr' } as never).repondALeMessageId).toBe(4);
  });
});

describe('🔴🔴 le verrou : un seul mécanisme, pour l’historique du bien aussi', () => {
  it('le registre : 20 % et Entretiens ; les deux lectures passent par le mécanisme commun (plus de copie)', () => {
    // 🔴 (21h28) + les trois suivis annuels de justificatif (537), branchés par le registre seul — la règle « Comment brancher un nouveau module »
    expect(Object.keys(BOITES_ANNEXES)).toEqual(['vingt_pourcent', 'entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere']);
    for (const m of ['assurance_locataire', 'assurance_pno', 'taxe_fonciere'] as const) {
      expect(BOITES_ANNEXES[m].table).toBe('gestion_suivi_mail');
      expect(BOITES_ANNEXES[m].filtre).toContain(`l.suivi = '${m}'`);
    }
    expect(readFileSync('app/lib/location/mailVingtPourcentRepo.ts', 'utf8')).toContain("const parCle = await mailsDeLaBoite('vingt_pourcent', sortieIds);");
    expect(readFileSync('app/lib/location/mailEntretienRepo.ts', 'utf8')).toContain("return mailsDeLaBoite('entretiens', lots);");
    for (const f of ['app/lib/location/mailVingtPourcentRepo.ts', 'app/lib/location/mailEntretienRepo.ts'])
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/JOIN gestion_envoi e ON e\.cle_idempotence = l\.cle_idempotence/);
  });
  it('l’historique du bien : un mail parti d’une boîte annexe rattache « Toute la conversation » (anciens mails compris) — les deux boîtes', () => {
    expect(RATTACHEMENT_BOITE_ANNEXE).toEqual({ position: 'conversation', retires: [] });
    const r = readFileSync('app/(admin)/api/admin/gestion/envois/route-logique.ts', 'utf8');
    expect(r.match(/demande\.rattachement = \{ \.\.\.RATTACHEMENT_BOITE_ANNEXE \};/g)).toHaveLength(3); // 🔴 (21h28) + les suivis annuels
    expect(r).not.toContain("demande.rattachement = { position: 'suite', retires: [] };");
  });
  it('les transferts d’un fil ouvert depuis une boîte annexe héritent du bien ; ailleurs, la décision réservée du 30/11 ne change pas', async () => {
    const { sqlReponsesNonHeritees } = await import('./heritageReponsesRepo');
    const p = await sqlFilDeBoiteAnnexe('r.fil_id');
    expect(p).toContain('FROM gestion_location_mail_vingt l JOIN gestion_envoi e ON e.cle_idempotence = l.cle_idempotence');
    expect(p).toContain('FROM gestion_location_mail_entretien l JOIN gestion_envoi e ON e.cle_idempotence = l.cle_idempotence');
    expect(p).toContain("coalesce(m.fil_id, e.fil_id) = r.fil_id");
    expect(sqlReponsesNonHeritees(true, p).replace(/\s+/g, ' ')).toContain(`(coalesce(r.voie, '') <> 'transferer' OR ${p.replace(/\s+/g, ' ')})`);
    expect(sqlReponsesNonHeritees(true).replace(/\s+/g, ' ')).toContain("(coalesce(r.voie, '') <> 'transferer' OR false)");
  });
});
