/**
 * ══ 🔴🔴 LE JEU DE DÉMONSTRATION DES SUIVIS ANNUELS, RECETTE SEULEMENT (Arno, 01/12/2026, 21h28, lot L7) ══════════════════════════════════════════════════
 * « DONNÉES DE DÉMONSTRATION en recette (_TEST, a.jorel+…) pour chaque suivi : un cas par catégorie, plus une colocation, un bien vacant et un cas sans adresse
 * e-mail. Rends-moi le tableau cas → catégorie → pastille. »
 * Pour chacun des trois suivis (Assurance locataire « AL », Assurance PNO « PNO », Taxe foncière « TF »), des biens _TEST en gestion (« N rue _TEST Suivis AL »…),
 * des personnes « _TEST AL NN … » aux adresses a.jorel+suivi-al-NN@sansvisavis.com ; les dates par rapport au 01/12/2026 (le jour de la démonstration).
 *   · REJOUABLE : un cas dont le bien existe déjà n'est jamais reposé ; RIEN n'est effacé (ce jeu reste en recette) ;
 *   · « À jour » passe par la VRAIE fonction « Justificatif reçu » (`enregistrerJustificatifSuivi`) ; « Dépassé » : un justificatif de l'échéance d'avant
 *     (l'occurrence suivante est alors passée) ;
 *   · REFUS si la base n'est pas « svav_recette » (ou une copie jetable « svav_test_… » avec SUIVIS_DEMO_COPIE=1). Aucun mail n'est envoyé. JAMAIS en production.
 * Lancement : DATABASE_URL=…/svav_recette SVAV_RECETTE=1 npx tsx --conditions=react-server app/scripts/suivis-demo.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { cheminRapport } from '../lib/ops/rapportScript';

type Suivi = 'assurance_locataire' | 'assurance_pno' | 'taxe_fonciere';
const COURT: Record<Suivi, string> = { assurance_locataire: 'al', assurance_pno: 'pno', taxe_fonciere: 'tf' };
const RUE: Record<Suivi, string> = { assurance_locataire: 'AL', assurance_pno: 'PNO', taxe_fonciere: 'TF' };
interface Personne { nom: string; email: boolean; entree?: string | null }
interface Cas { n: string; titre: string; occupants: Personne[]; proprietaires: Personne[]; pno?: boolean | null; date?: string | null; couverte?: string; aJour?: boolean }

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const p = (nom: string, email = true, entree?: string | null): Personne => ({ nom, email, ...(entree !== undefined ? { entree } : {}) });

/** Les cas : un par catégorie, une colocation (indivision), un bien vacant, un cas sans adresse e-mail. */
function casDe(s: Suivi): Cas[] {
  const P = (n: string, t: string) => `_TEST ${RUE[s]} ${n} ${t}`;
  if (s === 'assurance_locataire') return [
    { n: '01', titre: 'Date à renseigner', occupants: [p(P('01', 'Date d’entrée à renseigner'), true, null)], proprietaires: [p(P('01', 'Propriétaire'))] },
    { n: '02', titre: 'À venir', occupants: [p(P('02', 'À venir'), true, '2020-03-15')], proprietaires: [p(P('02', 'Propriétaire'))] },
    { n: '03', titre: 'Alerte', occupants: [p(P('03', 'Alerte J-9'), true, '2021-12-10')], proprietaires: [p(P('03', 'Propriétaire'))] },
    { n: '04', titre: 'Dépassé', occupants: [p(P('04', 'Dépassé J+11'), true, '2020-11-20')], proprietaires: [p(P('04', 'Propriétaire'))], couverte: '2025-11-20' },
    { n: '05', titre: 'À jour', occupants: [p(P('05', 'À jour'), true, '2019-06-01')], proprietaires: [p(P('05', 'Propriétaire'))], aJour: true },
    { n: '06', titre: 'Colocation', occupants: [p(P('06', 'Coloc A'), true, '2022-12-12'), p(P('06', 'Coloc B'), true, '2022-12-12')], proprietaires: [p(P('06', 'Propriétaire'))] },
    { n: '07', titre: 'Bien vacant', occupants: [], proprietaires: [p(P('07', 'Propriétaire'))] },
    { n: '08', titre: 'Sans adresse e-mail', occupants: [p(P('08', 'Sans e-mail'), false, '2018-12-14')], proprietaires: [p(P('08', 'Propriétaire'))] },
  ];
  const absente = s === 'assurance_pno' ? [{ n: '07', titre: 'PNO déclarée absente', occupants: [], proprietaires: [p(P('07', 'Propriétaire'))], pno: false, date: null }] : [];
  const oui = s === 'assurance_pno' ? { pno: true } : {};
  return [
    { n: '01', titre: 'Date à renseigner', occupants: [], proprietaires: [p(P('01', 'Propriétaire'))], date: null },
    { n: '02', titre: 'À venir', occupants: [p(P('02', 'Locataire'))], proprietaires: [p(P('02', 'Propriétaire'))], ...oui, date: '2027-04-01' },
    { n: '03', titre: 'Alerte', occupants: [p(P('03', 'Locataire'))], proprietaires: [p(P('03', 'Propriétaire'))], ...oui, date: '2026-12-12' },
    { n: '04', titre: 'Dépassé', occupants: [p(P('04', 'Locataire'))], proprietaires: [p(P('04', 'Propriétaire'))], ...oui, date: '2025-11-25', couverte: '2025-11-25' },
    { n: '05', titre: 'À jour', occupants: [p(P('05', 'Locataire'))], proprietaires: [p(P('05', 'Propriétaire'))], ...oui, date: '2027-05-01', aJour: true },
    { n: '06', titre: 'Indivision', occupants: [p(P('06', 'Locataire'))], proprietaires: [p(P('06', 'Indivisaire A')), p(P('06', 'Indivisaire B'))], ...oui, date: '2026-12-14' },
    ...absente,
    { n: '08', titre: 'Bien vacant', occupants: [], proprietaires: [p(P('08', 'Propriétaire bien vacant'))], ...oui, date: '2027-02-01' },
    { n: '09', titre: 'Sans adresse e-mail', occupants: [], proprietaires: [p(P('09', 'Propriétaire sans e-mail'), false)], ...oui, date: '2026-12-11' },
    { n: '10', titre: 'Sans propriétaire', occupants: [], proprietaires: [], ...oui, date: '2027-01-10' },
  ];
}

async function principal(): Promise<void> {
  const { nomDeBase } = await import('../lib/recette/garde');
  if (nomDeBase(process.env.DATABASE_URL) !== 'svav_recette' && process.env.SUIVIS_DEMO_COPIE !== '1') { console.error('⛔ REFUS : la base n’est pas svav_recette. Rien n’est fait.'); process.exit(2); }
  const { pool, query, withTransaction } = await import('../lib/db/client');
  const base = (await query<{ b: string }>('SELECT current_database() AS b')).rows[0]?.b ?? '';
  if (base !== 'svav_recette' && !(process.env.SUIVIS_DEMO_COPIE === '1' && /^svav_test_/.test(base))) { console.error('⛔ REFUS : la base connectée n’est pas svav_recette. Rien n’est fait.'); await pool.end(); process.exit(2); }
  const { enregistrerJustificatifSuivi, lireSuiviAnnuel } = await import('../lib/suivis/suiviAnnuelRepo');
  const { categorieDesEcheances } = await import('../lib/suivis/moteurSuivi');
  const { CONFIGS_SUIVIS } = await import('../lib/suivis/configSuivis');
  const AUTEUR = { id: null, libelle: 'démonstration des suivis annuels (_TEST)' };
  const rapport: string[] = [`Jeu de démonstration des suivis annuels — base ${base}`];
  const tableau: string[] = ['| Suivi | Cas | Bien | Catégorie au 01/12/2026 | Compté dans la pastille |', '|---|---|---|---|---|'];

  for (const s of ['assurance_locataire', 'assurance_pno', 'taxe_fonciere'] as const) {
    const c = COURT[s];
    const lots: Record<string, number> = {};
    for (const k of casDe(s)) {
      const wip = `demo-suivi-${c}-${k.n}`;
      const deja = await query<{ id: string }>('SELECT id::text FROM gestion_annuaire_lot WHERE wippimmo_id = $1', [wip]);
      if (deja.rows.length > 0) { lots[k.n] = Number(deja.rows[0].id); rapport.push(`${RUE[s]} ${k.n} : déjà posé (bien ${deja.rows[0].id}) — rien n'est refait`); continue; }
      const mail = (i: number, sorte: string): string => `a.jorel+suivi-${c}-${k.n}${sorte}${i > 0 ? String.fromCharCode(97 + i) : ''}@sansvisavis.com`;
      const ids = await withTransaction(async (q) => {
        const { rows: [lot] } = await q<{ id: string }>(
          `INSERT INTO gestion_annuaire_lot (wippimmo_id, proprietaire_texte, statut_bien, adresse, code_postal, commune, entretien_a_prevoir, categorie)
           VALUES ($1, '_TEST DÉMO SUIVIS', 'en_gestion', $2, '92300', 'LEVALLOIS-PERRET', false, 'logement') RETURNING id::text`, [wip, `${Number(k.n)} rue _TEST Suivis ${RUE[s]}`]);
        const lotId = Number(lot.id);
        for (const [i, o] of k.occupants.entries()) {
          const cle = `${wip}-loc${i + 1}`;
          const { rows: [l] } = await q<{ id: string }>(`INSERT INTO gestion_annuaire_locataire (cle_personne, wippimmo_id, nom, nom_normalise) VALUES ($1, $1, $2, lower($2)) RETURNING id::text`, [cle, o.nom]);
          await q(`INSERT INTO gestion_annuaire_occupation (wippimmo_id, lot_wippimmo_id, lot_id, locataire_id, entree) VALUES ($1, $2, $3, $4, $5::date)`,
            [`${cle}-occ`, wip, lotId, Number(l.id), o.entree === undefined ? '2025-09-01' : o.entree]);
          if (o.email) await q(`INSERT INTO gestion_annuaire_contact (sujet, sujet_id, sorte, valeur, valeur_brute, rang, origine) VALUES ('locataire', $1, 'email', $2, $2, 1, 'saisie')`, [l.id, mail(i, '')]);
        }
        for (const [i, o] of k.proprietaires.entries()) {
          const { rows: [pr] } = await q<{ id: string }>(`INSERT INTO gestion_annuaire_proprietaire (wippimmo_id, nom, nom_complet, nom_normalise) VALUES ($1, $2, $2, lower($2)) RETURNING id::text`,
            [`${wip}-proprietaire${i + 1}`, o.nom]);
          if (o.email) await q(`INSERT INTO gestion_annuaire_contact (sujet, sujet_id, sorte, valeur, valeur_brute, rang, origine) VALUES ('proprietaire', $1, 'email', $2, $2, 1, 'saisie')`, [pr.id, mail(i, '-proprio')]);
          if (i === 0) await q('UPDATE gestion_annuaire_lot SET proprietaire_id = $2 WHERE id = $1', [lotId, Number(pr.id)]);
          else await q(`INSERT INTO gestion_annuaire_lot_proprietaire (lot_id, proprietaire_id, rang, cree_par_libelle) VALUES ($1, $2, $3, $4)`, [lotId, Number(pr.id), i, AUTEUR.libelle]);
        }
        if (s === 'assurance_pno') await q('UPDATE gestion_annuaire_lot SET assurance_pno = $2, pno_date_anniversaire = $3::date, pno_periodicite_mois = 12 WHERE id = $1', [lotId, k.pno ?? null, k.pno === true ? k.date ?? null : null]);
        if (s === 'taxe_fonciere') await q('UPDATE gestion_annuaire_lot SET tf_date_anniversaire = $2::date, tf_periodicite_mois = CASE WHEN $2::date IS NULL THEN NULL ELSE 12 END WHERE id = $1', [lotId, k.date ?? null]);
        // « Dépassé » : le justificatif de l'échéance d'AVANT (l'occurrence suivante est passée)
        if (k.couverte !== undefined) {
          const { rows: occ } = await q<{ loc: string; occ: string }>('SELECT locataire_id::text AS loc, id::text AS occ FROM gestion_annuaire_occupation WHERE lot_id = $1 ORDER BY id LIMIT 1', [lotId]);
          const avecPersonne = s === 'assurance_locataire' && occ[0] !== undefined;
          await q(`INSERT INTO gestion_suivi_justificatif (suivi, lot_id, locataire_id, occupation_id, echeance, date_justificatif, periodicite_mois, cle_stockage, nom, saisi_par_libelle)
                   VALUES ($1, $2, $3, $4, $5::date, $5::date, 12, $6, $7, $8)`,
            [s, lotId, avecPersonne ? Number(occ[0].loc) : null, avecPersonne ? Number(occ[0].occ) : null, k.couverte, `demo/${wip}.pdf`, `justificatif ${k.couverte} _TEST.pdf`, AUTEUR.libelle]);
        }
        return lotId;
      });
      lots[k.n] = ids;
      rapport.push(`${RUE[s]} ${k.n} — ${k.titre} : bien ${ids}`);
      // « À jour » : par la VRAIE fonction « Justificatif reçu » (l'échéance en cours couverte, la suivante dans un an)
      if (k.aJour === true) {
        const lu = await lireSuiviAnnuel(s, { nonLus: false });
        const l = lu.lignes.find((x) => x.lotId === ids);
        const r = l === undefined ? { etat: 'refus', motif: 'ligne introuvable' }
          : await enregistrerJustificatifSuivi(s, ids, { dateRealisation: '2026-11-28', entretienIds: [l.echeances[0].entretienId] }, { nom: `justificatif _TEST ${RUE[s]} ${k.n}.pdf`, typeMime: 'application/pdf', octets: PDF }, AUTEUR);
        rapport.push(`  « Justificatif reçu » : ${JSON.stringify(r)}`);
      }
    }
    // ce que l'écran montre au 01/12/2026
    const lu = await lireSuiviAnnuel(s, { nonLus: false, aujourdhui: '2026-12-01' });
    const cfg = CONFIGS_SUIVIS[s]!;
    for (const k of casDe(s)) {
      const ls = lu.lignes.filter((x) => x.lotId === lots[k.n]);
      const cats = ls.map((x) => cfg.titresCategories[categorieDesEcheances(x.echeances, '2026-12-01', cfg.regles.joursAlerte)]);
      const compte = ls.map((x) => ['date_a_renseigner', 'depasse', 'alerte'].includes(categorieDesEcheances(x.echeances, '2026-12-01', cfg.regles.joursAlerte)) ? 'oui' : 'non');
      tableau.push(`| ${cfg.titre} | ${k.n} — ${k.titre} | ${Number(k.n)} rue _TEST Suivis ${RUE[s]} | ${cats.length === 0 ? 'aucune ligne (pas de locataire en place)' : cats.join(' + ')}${ls.some((x) => x.mentionSuivi) ? ' — « PNO déclarée absente »' : ''}${ls.some((x) => x.sansDestinataire) ? ' — « Propriétaire à renseigner »' : ''} | ${compte.length === 0 ? '—' : compte.join(' + ')} |`);
    }
    rapport.push(`${cfg.titre} : pastille du bouton ${lu.pastille} (toutes lignes de la recette comprises), dont ${lu.depasse} en « Dépassé »`);
  }
  rapport.push('', ...tableau);
  const f = cheminRapport({ nomScript: 'suivis-demo' });
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, `${rapport.join('\n')}\n`);
  console.log(rapport.join('\n'));
  console.log(`Rapport : ${f}`);
  await pool.end();
  process.exit(0);
}

principal().catch((e: unknown) => { console.error(`⛔ ${(e as Error)?.message ?? e}`); process.exit(1); });
