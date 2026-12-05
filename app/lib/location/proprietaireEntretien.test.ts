import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

/**
 * ══ 🔴🔴 Arno (01/12/2026, 16h20) — LOT G1 : LES DATES D'ENTRETIEN APPARTIENNENT AU BIEN ; LE BIEN VACANT RELANCE SON PROPRIÉTAIRE ════════════════════════
 * « si le locataire s'en va on garde la dernière date anniversaire d'entretien pour le suivi avec le prochain locataire […] cette date servira à relancer
 * les prochains locataires ou le propriétaire si le bien est vacant. » Base simulée : rien n'est écrit ni envoyé.
 */
const h = vi.hoisted(() => ({ occupations: 0, proprios: new Map<number, string[]>([[40, ['proprio@exemple.test']], [41, ['indiv@exemple.test']]]) }));
vi.mock('../db/client', () => ({ query: async (s: string) => {
  const t = s.replace(/\s+/g, ' ');
  if (t.includes('SELECT count(*)::text AS n FROM gestion_annuaire_occupation')) return { rows: [{ n: String(h.occupations) }] };
  if (t.includes('AS pid, nullif(btrim(coalesce(c.valeur_brute, c.valeur))')) return { rows: [...h.proprios].flatMap(([pid, ad]) => ad.map((a) => ({ pid: String(pid), adresse: a }))) };
  return { rows: [] };
}, withTransaction: async () => undefined }));
vi.mock('../gestion/coordonneeVivante', () => ({ conditionCoordonneeVivante: async () => '' }));
vi.mock('./sondeLocation', () => ({ colonneExisteMemo: async () => true }));

const M = await import('./mailEntretien');
const { refusMailEntretien } = await import('./mailEntretienRepo');
const { planDuPassage, personneDeLigne } = await import('./rappelEntretien');
const { planAlertes, mailAlerteEntretien } = await import('./alerteEntretien');

const ech = (id: number, d: string | null) => ({ entretienId: id, sorte: 'chaudiere' as const, nom: null, dateAnniversaire: d, periodiciteMois: 12, issueDUneRealisation: false });
const J = '2026-12-01';
const ADR = '17 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET';
const ligneProprio = (echeances: ReturnType<typeof ech>[]) => ({ cle: '564-p40', lotId: 564, lotCle: 'W', logement: ADR, pour: 'proprietaire' as const, colocataires: [], realisations: [], echeances,
  locataire: { locataireId: 40, occupationId: 0, nom: '_TEST CAS 17 Propriétaire', emails: ['proprio@exemple.test'], entree: null, telephones: ['06 00 00 00 17'] } });
beforeEach(() => { h.occupations = 0; });

describe('🔴🔴 la règle : les dates appartiennent au BIEN', () => {
  it('la date anniversaire, la périodicité et les réalisations sont lues par BIEN, jamais par locataire ni par bail', () => {
    const r = readFileSync('app/lib/location/suiviEntretienRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(r).toContain('FROM gestion_lot_entretien e WHERE e.lot_id = ANY($1::bigint[]) AND e.retire_le IS NULL');
    expect(r).toContain('echeances: echeances.get(lotId) ?? []'); // la même échéance pour chaque ligne du bien : locataire actuel, suivant, ou propriétaire
  });
  it('aucune sortie, fin de bail ni relocation n’écrit les entretiens : seules les saisies du bloc « Entretien à prévoir » et « Justificatif reçu » le font', () => {
    const ecrivains: string[] = [];
    const lire = (d: string) => { for (const f of readdirSync(d, { withFileTypes: true })) {
      const p = `${d}/${f.name}`;
      if (f.isDirectory()) lire(p); else if (/\.ts$/.test(f.name) && !/\.(test|itest)\.ts$/.test(f.name) && /(UPDATE|INSERT INTO) gestion_lot_entretien\b/.test(readFileSync(p, 'utf8'))) ecrivains.push(p);
    } };
    lire('app/lib');
    expect(ecrivains.sort()).toEqual(['app/lib/location/entretienAnnexeRepo.ts', 'app/lib/location/suiviEntretienRepo.ts']);
    // « Nouveau locataire » part des valeurs du bien (elles ne changent que si on les modifie)
    expect(readFileSync('app/(admin)/admin/(protected)/location/CreationLocataire.tsx', 'utf8')).toContain('setEntretien(versSaisieEntretien(lueBien.complements?.entretienAPrevoir ?? null, lueBien.complements?.entretiens));');
  });
  it('les traces des rappels restent propres à CHAQUE destinataire : un nouveau locataire peut recevoir le rappel de la même échéance', () => {
    const l1 = { ...ligneProprio([ech(9, '2027-01-15')]), cle: '564-1', pour: undefined, locataire: { ...ligneProprio([]).locataire, locataireId: 1 } };
    const l2 = { ...l1, cle: '564-2', locataire: { ...l1.locataire, locataireId: 2, emails: ['nouveau@exemple.test'] } };
    const traces = new Set([`${personneDeLigne(l1)}:9:2027-01-15`]); // l'ancien locataire l'a reçu
    expect(planDuPassage([l2], J, traces).rappels.map((r) => r.cle)).toEqual(['564-2']);
  });
});

describe('🔴🔴 le bien VACANT : la ligne du propriétaire, mêmes catégories, mêmes envois', () => {
  it('rappel J-45 : le modèle du propriétaire, sa trace propre (« p40 »)', () => {
    const p = planDuPassage([ligneProprio([ech(9, '2027-01-15')])], J, new Set());
    expect(p.rappels).toHaveLength(1);
    expect(p.rappels[0]).toMatchObject({ cle: '564-p40', pour: 'proprietaire', a: ['proprio@exemple.test'] });
    expect(p.rappels[0].texte).toContain('Votre bien situé 17 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET est actuellement vacant.');
    expect(planDuPassage([ligneProprio([ech(9, '2027-01-15')])], J, new Set(['p40:9:2027-01-15'])).rappels).toEqual([]);
  });
  it('l’alerte interne : contacter le(s) propriétaire(s) du bien vacant ; un bouton par propriétaire', () => {
    const a = planAlertes([ligneProprio([ech(9, '2026-11-20')])], J, new Set())[0];
    const m = mailAlerteEntretien(a, { base: 'http://localhost:3000', recette: true, historique: { mails: [], appels: [], alertes: [] } });
    expect(m.texte).toContain('Merci de contacter directement le(s) propriétaire(s) — le bien est vacant —, par mail et par téléphone');
    expect(m.texte).toContain('_TEST CAS 17 Propriétaire (propriétaire)');
    expect(m.html).toContain('entretienMail=564-p40');
  });
  it('le serveur : un mail au propriétaire d’un bien vacant — un seul propriétaire par mail ; refusé si le bien n’est plus vacant', async () => {
    expect(await refusMailEntretien(564, { sorte: 'proprietaire', id: 40 }, ['proprio@exemple.test'])).toBeNull();
    expect(await refusMailEntretien(564, { sorte: 'proprietaire', id: 40 }, ['proprio@exemple.test', 'indiv@exemple.test'])).toBe((await import('./mailVingtPourcent')).MOTIF_DEUX_LOCATAIRES); // un seul propriétaire par mail, comme un seul locataire
    expect(await refusMailEntretien(564, { sorte: 'proprietaire', id: 99 }, ['proprio@exemple.test'])).toMatch(/n’est plus celui de ce bien/);
    h.occupations = 1;
    expect(await refusMailEntretien(564, { sorte: 'proprietaire', id: 40 }, ['proprio@exemple.test'])).toMatch(/n’est plus vacant/);
  });
});

describe('🔴🔴 les modèles du propriétaire, dans les trois réserves', () => {
  it('sept modèles « (propriétaire) », mêmes réserves que ceux du locataire', () => {
    expect(M.MODELES_PROPRIETAIRE.map((m) => m.libelle)).toEqual(['Rappel d’entretien (propriétaire)', 'Relance — entretien à prévoir (propriétaire)',
      'Entretien dépassé — urgence (propriétaire)', '2e relance — entretien dépassé (propriétaire)', 'Relance n°… — entretien toujours non justifié (propriétaire)',
      'Suite à appel — échange (propriétaire, bien vacant)', 'Suite à appel — message laissé (propriétaire, bien vacant)']); // 🔴 (Arno, 04/12/2026) leur usage dans le nom
    expect(M.modelesDeReserve('rappel', 'proprietaire').map((m) => m.cle)).toEqual(['p_rappel', 'p_relance']);
    expect(M.modelesDeReserve('urgence', 'proprietaire').map((m) => m.cle)).toEqual(['p_depasse', 'p_depasse_2', 'p_depasse_n']);
    expect(M.modelesAppel('proprietaire').map((m) => m.cle)).toEqual(['p_appel_echange', 'p_appel_message']);
    expect([1, 2, 3].map((r) => M.modeleDuRang(r, 'proprietaire'))).toEqual(['p_depasse', 'p_depasse_2', 'p_depasse_n']);
    expect(M.modeleSuiteAppel('messagerie', 'proprietaire')).toBe('p_appel_message');
  });
  it('chaque texte : bien vacant, à sa charge tant qu’il n’y a pas de locataire, avant l’entrée du prochain locataire, sécurité / responsabilité / assurance ; aucun article de loi', () => {
    for (const m of M.MODELES_PROPRIETAIRE) {
      const t = M.texteModeleEntretien(m.cle, { logement: ADR, echeances: [ech(9, '2026-11-20')], aujourdhui: J, rang: 3 });
      expect(t.texte, m.cle).toContain('vacant');
      expect(t.texte, m.cle).toMatch(/prochain locataire/);
      // « Suite à appel — échange » remercie après l'échange, comme celui du locataire : ni la charge ni les risques n'y sont redits
      if (!m.cle.includes('appel_echange')) {
        expect(t.texte, m.cle).toMatch(/à votre charge/); expect(t.texte, m.cle).toMatch(/sécurité/);
        expect(t.texte, m.cle).toMatch(/responsabilité/); expect(t.texte, m.cle).toMatch(/assur/);
      }
      expect(t.texte, m.cle).not.toMatch(/article|décret|loi n|code civil|dépôt de garantie/i);
    }
  });
  it('le serveur refuse un modèle du locataire pour un propriétaire, et l’inverse ; la marque : un destinataire, exactement', () => {
    expect(M.refusModeleHorsReserve('rappel', 'rappel', 'proprietaire')).toMatch(/s’adresse à un locataire, or ce mail part au propriétaire/);
    expect(M.refusModeleHorsReserve('p_rappel', 'rappel', 'locataire')).toMatch(/s’adresse au propriétaire d’un bien vacant, or ce mail part à un locataire/);
    expect(M.refusModeleHorsReserve('p_rappel', 'rappel', 'proprietaire')).toBeNull();
    expect(M.refusModeleHorsReserve('p_rappel', 'urgence', 'proprietaire')).toMatch(/Urgence — date dépassée/);
    expect(M.marqueEntretien({ lotId: 564, proprietaireId: 40, modele: 'p_rappel' })).toEqual({ lotId: 564, proprietaireId: 40, modele: 'p_rappel' });
    expect(M.marqueEntretien({ lotId: 564, proprietaireId: 40, locataireId: 3 })).toBeNull();
    const r = readFileSync('app/(admin)/api/admin/gestion/envois/route-logique.ts', 'utf8');
    expect(r).toContain("const horsReserve = refusModeleBiblio('entretiens', entretien.modele, { reserveEntretien: reserve, pour: dest.sorte, categorieEntretien: demandeProprio || (persoE ?? biblioE.modeles.find((m) => m.cle === entretien.modele && !m.supprime))?.reserve === 'demande' ? await categorieDuBien(entretien.lotId) : null }, biblioE);"); // 🔴 (03/12/2026) refusModeleBiblio délègue aux règles d'origine pour un modèle d'origine (🔴 04/12/2026 : sauf catégorie changée)
  });
  it('la migration 533 : un destinataire exactement (locataire OU propriétaire), aucune ligne touchée', () => {
    const m = readFileSync('db/migrations/533_location_entretien_proprietaire.sql', 'utf8');
    for (const t of ['gestion_location_mail_entretien', 'gestion_location_rappel_entretien', 'gestion_location_appel_entretien'])
      expect(m).toContain(`ALTER TABLE ${t} ADD CONSTRAINT ${t}_destinataire_chk CHECK (num_nonnulls(locataire_id, proprietaire_id) = 1);`);
    expect(m).not.toMatch(/\bUPDATE gestion|\bDELETE FROM|\bINSERT INTO/);
  });
});

describe('🔴🔴 (Arno, 01/12/2026, 16h59, point 4) le bien vacant SANS propriétaire en fiche : visible, compté, sans envoi', () => {
  const sansProprio = (echeances: ReturnType<typeof ech>[]) => ({ ...ligneProprio(echeances), cle: '563-p0', lotId: 563, sansDestinataire: true as const,
    locataire: { locataireId: 0, occupationId: 0, nom: 'Propriétaire à renseigner', emails: [], entree: null, telephones: [] } });
  it('aucun rappel J-45 (ni même « adresse manquante ») ; aucune alerte interne', () => {
    expect(planDuPassage([sansProprio([ech(9, '2027-01-15')])], J, new Set())).toEqual({ rappels: [], ignores: [] });
    expect(planAlertes([sansProprio([ech(9, '2026-11-20')])], J, new Set())).toEqual([]);
  });
  it('comptée dans sa catégorie et dans la pastille du bouton « Entretiens »', async () => {
    const { compteursEntretiens, categorieLigne } = await import('./suiviEntretien');
    const l = sansProprio([ech(9, '2026-11-20')]);
    expect(categorieLigne(l, J)).toBe('depasse');
    const sans = compteursEntretiens([], J).pastille;
    expect(compteursEntretiens([l], J).pastille).toBe(sans + 1);
  });
  it('la lecture : la ligne « {lot}-p0 », sans destinataire, la date de sortie du dernier locataire', () => {
    const r = readFileSync('app/lib/location/suiviEntretienRepo.ts', 'utf8').replace(/\s+/g, ' ');
    expect(r).toContain("cle: `${lotId}-p0`, lotId, lotCle: r.cle, logement: r.logement, pour: 'proprietaire', sansDestinataire: true, derniereSortie: r.sortie,");
    expect(r).toContain('AND lo.proprietaire_id IS NULL');
    expect(r).toContain('NOT EXISTS (SELECT 1 FROM gestion_annuaire_lot_proprietaire lp WHERE lp.lot_id = lo.id AND lp.jusqu_a IS NULL)');
  });
});
