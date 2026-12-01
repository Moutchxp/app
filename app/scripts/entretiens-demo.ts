/**
 * ══ 🔴🔴 npm run entretiens:demo — LE JEU DE DÉMONSTRATION DU SUIVI DES ENTRETIENS, RECETTE SEULEMENT (Arno, 01/12/2026, 14h07, lot F3) ═════════════════
 * « Peux-tu me faire des cas de suivi de locataires pour l'entretien, afin que je voie si tout fonctionne comme je le demande, avec les pastilles d'alerte
 * qui se cumulent et les mails pré-remplis ; bref autant de locataires que de cas possibles. »
 * Vingt cas, un bien _TEST par cas (« 1 rue _TEST Entretiens » … « 20 rue _TEST Entretiens », propriétaire « _TEST DÉMO ENTRETIENS »), des locataires
 * « _TEST CAS NN … » aux adresses a.jorel+entretien-casNN@sansvisavis.com. Les dates sont posées par rapport au 01/12/2026 (le jour de la démonstration).
 *   · REJOUABLE : un cas dont le bien existe déjà n'est jamais reposé (rien n'est doublé) ; RIEN n'est effacé (les tables de l'annuaire et des mails
 *     sont verrouillées contre l'effacement : ce jeu reste en recette) ;
 *   · « Facture reçue » (cas 08) et « Noter un appel » (cas 15) passent par les VRAIES fonctions de l'application ;
 *   · le cas 14 reçoit une conversation _TEST : notre relance (« Entretien dépassé — urgence ») et la réponse du locataire avec une pièce jointe ;
 *   · REFUS si la base n'est pas « svav_recette ». Aucun mail n'est envoyé par ce script.
 * Lancé par `scripts/entretiens-recette.sh` (base svav_recette, SVAV_RECETTE=1). JAMAIS sur la production.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { cheminRapport } from '../lib/ops/rapportScript';

/** Un PDF d'une page, VALIDE (table des renvois exacte), portant une ligne de texte : la pièce de démonstration. PUR. */
function pdfDeDemonstration(texte: string): Buffer {
  const flux = `BT /F1 14 Tf 60 760 Td (${texte.replace(/[()\\]/g, ' ')}) Tj ET`;
  const objets = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let corps = '%PDF-1.4\n';
  const positions: number[] = [];
  objets.forEach((o, i) => { positions.push(corps.length); corps += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = corps.length;
  corps += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${positions.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  corps += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(corps, 'latin1');
}

async function principal(): Promise<void> {
  const { nomDeBase } = await import('../lib/recette/garde');
  if (nomDeBase(process.env.DATABASE_URL) !== 'svav_recette' && process.env.ENTRETIENS_DEMO_COPIE !== '1') { console.error('⛔ REFUS : la base n’est pas svav_recette. Rien n’est fait.'); process.exit(2); }
  const { pool, query, withTransaction } = await import('../lib/db/client');
  const { ecrireDateSortie } = await import('../lib/location/dateSortieOccupation');
  const base = (await query<{ b: string }>('SELECT current_database() AS b')).rows[0]?.b ?? '';
  // 🔴 svav_recette, ou une COPIE JETABLE « svav_test_… » pour l'épreuve (jamais une autre base)
  if (base !== 'svav_recette' && !(process.env.ENTRETIENS_DEMO_COPIE === '1' && /^svav_test_/.test(base))) { console.error('⛔ REFUS : la base connectée n’est pas svav_recette. Rien n’est fait.'); await pool.end(); process.exit(2); }

  const AUTEUR = { id: null, libelle: 'démonstration des entretiens (_TEST)' };
  const mail = (n: string): string => `a.jorel+entretien-cas${n}@sansvisavis.com`;
  type Occ = { nom: string; email?: string | null; tel?: string | null; sortie?: string };
  type Ent = { sorte: 'chaudiere' | 'ramonage' | 'autre'; nom?: string; date: string | null; periodicite?: number };
  interface Cas { n: string; occupants: Occ[]; entretiens: Ent[]; aPrevoir?: boolean; horsGestion?: boolean }
  const tel = (n: string): string => `06 00 00 00 ${n}`;
  const occ = (n: string, nom: string, o: Partial<Occ> = {}): Occ => ({ nom: `_TEST CAS ${n} ${nom}`, email: mail(n), tel: tel(n), ...o });
  const CAS: Cas[] = [
    { n: '01', occupants: [occ('01', 'Date à renseigner')], entretiens: [{ sorte: 'chaudiere', date: null }] },
    { n: '02', occupants: [occ('02', 'À venir J-60')], entretiens: [{ sorte: 'chaudiere', date: '2027-01-30' }] },
    { n: '03', occupants: [occ('03', 'Alerte J-45')], entretiens: [{ sorte: 'chaudiere', date: '2027-01-15' }] },
    { n: '04', occupants: [occ('04', 'Alerte J-10 rappel parti')], entretiens: [{ sorte: 'chaudiere', date: '2026-12-11' }] },
    { n: '05', occupants: [occ('05', 'Dépassé J+1')], entretiens: [{ sorte: 'chaudiere', date: '2026-11-30' }] },
    { n: '06', occupants: [occ('06', 'Dépassé J+16')], entretiens: [{ sorte: 'chaudiere', date: '2026-11-15' }] },
    { n: '07', occupants: [occ('07', 'Dépassé J+31')], entretiens: [{ sorte: 'chaudiere', date: '2026-10-31' }] },
    { n: '08', occupants: [occ('08', 'Facture reçue')], entretiens: [{ sorte: 'chaudiere', date: '2026-11-25' }] },
    { n: '09', occupants: [occ('09', 'Coloc A', { email: mail('09a') }), occ('09', 'Coloc B', { email: mail('09b'), tel: '06 00 00 01 09' })], entretiens: [{ sorte: 'chaudiere', date: '2026-11-23' }] },
    { n: '10', occupants: [occ('10', 'Chaudière dépassée + ramonage')], entretiens: [{ sorte: 'chaudiere', date: '2026-11-26' }, { sorte: 'ramonage', date: '2027-05-01' }] },
    { n: '11', occupants: [occ('11', 'Autre entretien 6 mois')], entretiens: [{ sorte: 'autre', nom: '_TEST VMC', date: '2027-03-01', periodicite: 6 }] },
    { n: '12', occupants: [occ('12', 'Sans e-mail', { email: null })], entretiens: [{ sorte: 'chaudiere', date: '2026-12-21' }] },
    { n: '13', occupants: [occ('13', 'Sans téléphone', { tel: null })], entretiens: [{ sorte: 'chaudiere', date: '2026-11-27' }] },
    { n: '14', occupants: [occ('14', 'Réponse avec PJ')], entretiens: [{ sorte: 'chaudiere', date: '2026-11-16' }] },
    { n: '15', occupants: [occ('15', 'Appel noté')], entretiens: [{ sorte: 'chaudiere', date: '2026-11-24' }] },
    { n: '16', occupants: [occ('16', 'Locataire sorti', { sortie: '2026-11-15' })], entretiens: [{ sorte: 'chaudiere', date: '2026-11-20' }] },
    { n: '17', occupants: [], entretiens: [{ sorte: 'chaudiere', date: '2026-11-20' }] },
    { n: '18', occupants: [occ('18', 'Entretien à prévoir Non')], entretiens: [{ sorte: 'chaudiere', date: '2026-11-20' }], aPrevoir: false },
    { n: '19', occupants: [occ('19', 'Bien hors gestion')], entretiens: [{ sorte: 'chaudiere', date: '2026-11-20' }], horsGestion: true },
    { n: '20', occupants: [occ('20', 'J-45 un samedi')], entretiens: [{ sorte: 'chaudiere', date: '2027-01-19' }] },
  ];
  const lotWip = (n: string): string => `demo-entretien-cas${n}`;
  const rapport: string[] = [`Jeu de démonstration des entretiens — base ${base}`];

  for (const c of CAS) {
    const deja = await query<{ id: string }>('SELECT id::text FROM gestion_annuaire_lot WHERE wippimmo_id = $1', [lotWip(c.n)]);
    if (deja.rows.length > 0) { rapport.push(`cas ${c.n} : déjà posé (bien ${deja.rows[0].id}) — rien n'est refait`); continue; }
    const ids = await withTransaction(async (q) => {
      const { rows: [lot] } = await q<{ id: string }>(
        `INSERT INTO gestion_annuaire_lot (wippimmo_id, proprietaire_texte, statut_bien, adresse, code_postal, commune, entretien_a_prevoir, categorie)
         VALUES ($1, '_TEST DÉMO ENTRETIENS', 'en_gestion', $2, '92300', 'LEVALLOIS-PERRET', $3, 'logement') RETURNING id::text`,
        [lotWip(c.n), `${Number(c.n)} rue _TEST Entretiens`, c.aPrevoir !== false]);
      const lotId = Number(lot.id);
      const locs: number[] = [];
      for (const [i, o] of c.occupants.entries()) {
        const cle = `${lotWip(c.n)}-loc${i + 1}`;
        const { rows: [l] } = await q<{ id: string }>(
          `INSERT INTO gestion_annuaire_locataire (cle_personne, wippimmo_id, nom, nom_normalise) VALUES ($1, $1, $2, lower($2)) RETURNING id::text`, [cle, o.nom]);
        const locId = Number(l.id); locs.push(locId);
        const { rows: [oc] } = await q<{ id: string }>(`INSERT INTO gestion_annuaire_occupation (wippimmo_id, lot_wippimmo_id, lot_id, locataire_id, entree) VALUES ($1, $2, $3, $4, '2025-09-01') RETURNING id::text`,
          [`${cle}-occ`, lotWip(c.n), lotId, locId]);
        // 16 : la sortie, par LA SEULE PORTE qui écrit une date de sortie (`ecrireDateSortie`)
        if (o.sortie) await ecrireDateSortie(q, [Number(oc.id)], { mode: 'poser', date: o.sortie });
        if (o.email) await q(`INSERT INTO gestion_annuaire_contact (sujet, sujet_id, sorte, valeur, valeur_brute, rang, origine) VALUES ('locataire', $1, 'email', $2, $2, 1, 'saisie')`, [locId, o.email]);
        if (o.tel) await q(`INSERT INTO gestion_annuaire_contact (sujet, sujet_id, sorte, valeur, valeur_brute, rang, origine) VALUES ('locataire', $1, 'telephone', $2, $3, 1, 'saisie')`, [locId, o.tel.replace(/\s/g, ''), o.tel]);
      }
      const ents: number[] = [];
      for (const e of c.entretiens) {
        const { rows: [x] } = await q<{ id: string }>(`INSERT INTO gestion_lot_entretien (lot_id, sorte, nom, date_anniversaire, periodicite_mois, cree_par_libelle) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id::text`,
          [lotId, e.sorte, e.nom ?? null, e.date, e.periodicite ?? 12, AUTEUR.libelle]);
        ents.push(Number(x.id));
      }
      return { lotId, locs, ents };
    });
    // 19 : le bien quitte la gestion (date de fin passée : le statut bascule tout seul en « ancienne gestion »)
    if (c.horsGestion) await query(`UPDATE gestion_annuaire_lot SET gestion_fin = '2026-10-31' WHERE id = $1`, [ids.lotId]);
    rapport.push(`cas ${c.n} : bien ${ids.lotId}, locataire(s) ${ids.locs.join(', ') || '—'}, entretien(s) ${ids.ents.join(', ')}`);

    if (c.n === '04') {
      // le rappel J-45 « déjà parti » : sa trace (le rappel automatique ne repartira pas)
      await query(`INSERT INTO gestion_location_rappel_entretien (lot_id, locataire_id, entretien_id, date_anniversaire, cle_idempotence)
        VALUES ($1, $2, $3, '2026-12-11', 'demo-entretien-cas04-rappel') ON CONFLICT DO NOTHING`, [ids.lotId, ids.locs[0], ids.ents[0]]);
    }
    if (c.n === '08') {
      const { enregistrerFactureRecue } = await import('../lib/location/suiviEntretienRepo');
      const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
      const r = await enregistrerFactureRecue(ids.lotId, { dateRealisation: '2026-11-20', entretienIds: [ids.ents[0]] },
        { nom: 'facture entretien _TEST CAS 08.pdf', typeMime: 'application/pdf', octets: pdf }, AUTEUR);
      rapport.push(`  cas 08 — « Facture reçue » : ${JSON.stringify(r)}`);
    }
    if (c.n === '15') {
      const { noterAppelEntretien } = await import('../lib/location/mailEntretienRepo');
      const r = await noterAppelEntretien({ lotId: ids.lotId, locataireId: ids.locs[0], appeleLe: '2026-11-27T10:30', resultat: 'messagerie', commentaire: '_TEST message laissé, rappeler' }, AUTEUR);
      rapport.push(`  cas 15 — « Noter un appel » : ${JSON.stringify(r)}`);
    }
    if (c.n === '14') {
      // une conversation _TEST : notre relance « Entretien dépassé — urgence », puis la réponse du locataire avec sa pièce jointe
      await withTransaction(async (q) => {
        const objet = 'URGENT — entretien non réalisé depuis le 16/11/2026 — 14 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET';
        const { rows: [fil] } = await q<{ id: string }>(`INSERT INTO gestion_fil (cle, objet_initial, etat) VALUES ('demo-entretien-cas14', $1, 'a_classer') RETURNING id::text`, [objet]);
        const rfc = '<demo-entretien-cas14-relance@criterimmo.fr>';
        await q(`INSERT INTO gestion_message (fil_id, message_id, sens, de_adresse, de_nom, nb_destinataires, objet, recu_le, corps_texte, dest_a, gmail_message_id)
          VALUES ($1, $2, 'envoye', 'gestion@criterimmo.fr', 'Gestion', 1, $3, '2026-11-20 09:30+01', '_TEST relance de démonstration', $4::jsonb, 'demo-entretien-cas14-relance')`,
          [fil.id, rfc, objet, JSON.stringify([mail('14')])]);
        await q(`INSERT INTO gestion_envoi (cle_idempotence, message_id_rfc, dest_a, dest_cc, dest_cci, objet, auteur_libelle, etat, gmail_message_id, parti_le, fil_id)
          VALUES ('demo-entretien-cas14-relance', $1, $2::jsonb, '[]'::jsonb, '[]'::jsonb, $3, $4, 'envoye', 'demo-entretien-cas14-relance', '2026-11-20 09:30+01', $5)`,
          [rfc, JSON.stringify([mail('14')]), objet, AUTEUR.libelle, fil.id]);
        await q(`INSERT INTO gestion_location_mail_entretien (lot_id, locataire_id, cle_idempotence, modele, origine) VALUES ($1, $2, 'demo-entretien-cas14-relance', 'depasse', 'manuel')`,
          [ids.lotId, ids.locs[0]]);
        const { rows: [rep] } = await q<{ id: string }>(`INSERT INTO gestion_message (fil_id, message_id, in_reply_to, sens, de_adresse, de_nom, nb_destinataires, objet, recu_le, corps_texte, dest_a, gmail_message_id)
          VALUES ($1, '<demo-entretien-cas14-reponse@sansvisavis.com>', $2, 'recu', $3, '_TEST CAS 14 Réponse avec PJ', 1, $4, '2026-11-28 18:02+01',
                  'Bonjour, voici la facture de l’entretien de la chaudière. (_TEST)', '["gestion@criterimmo.fr"]'::jsonb, 'demo-entretien-cas14-reponse') RETURNING id::text`,
          [fil.id, rfc, mail('14'), `Re: ${objet}`]);
        await q(`INSERT INTO gestion_piece (message_id, nom_fichier, type_mime, taille_octets) VALUES ($1, 'facture chaudière _TEST CAS 14.pdf', 'application/pdf', 1200)`, [rep.id]);
        // les deux messages dans l'historique du bien _TEST (rattachement confirmé), comme un vrai échange
        await q(`INSERT INTO gestion_rattachement (message_id, cible_sorte, cible_cle, cible_id, cible_libelle, origine, statut, cree_par_libelle)
          SELECT m.id, 'lot', $2, $3, '14 rue _TEST Entretiens, 92300 LEVALLOIS-PERRET', 'manuel', 'confirme', $4 FROM gestion_message m WHERE m.fil_id = $1`,
          [fil.id, lotWip(c.n), ids.lotId, AUTEUR.libelle]);
      });
      rapport.push('  cas 14 — conversation _TEST : relance du 20/11/2026, réponse du 28/11/2026 avec « facture chaudière _TEST CAS 14.pdf »');
    }
  }

  // 🔴 (Arno, 01/12/2026, 16h20) le cas 17 (bien VACANT) a un propriétaire _TEST : sa ligne apparaît à son nom, ses rappels lui sont destinés — rejouable
  const { rows: c17 } = await query<{ id: string; pid: string | null }>("SELECT id::text, proprietaire_id::text AS pid FROM gestion_annuaire_lot WHERE wippimmo_id = 'demo-entretien-cas17'");
  if (c17[0] !== undefined && c17[0].pid === null) {
    await withTransaction(async (q) => {
      const { rows: [pr] } = await q<{ id: string }>(`INSERT INTO gestion_annuaire_proprietaire (wippimmo_id, nom, nom_complet, nom_normalise)
        VALUES ('demo-entretien-cas17-proprietaire', '_TEST CAS 17 Propriétaire bien vacant', '_TEST CAS 17 Propriétaire bien vacant', lower('_TEST CAS 17 Propriétaire bien vacant')) RETURNING id::text`);
      await q(`INSERT INTO gestion_annuaire_contact (sujet, sujet_id, sorte, valeur, valeur_brute, rang, origine) VALUES ('proprietaire', $1, 'email', $2, $2, 1, 'saisie')`, [pr.id, mail('17')]);
      await q(`INSERT INTO gestion_annuaire_contact (sujet, sujet_id, sorte, valeur, valeur_brute, rang, origine) VALUES ('proprietaire', $1, 'telephone', '0600000017', '06 00 00 00 17', 1, 'saisie')`, [pr.id]);
      await q('UPDATE gestion_annuaire_lot SET proprietaire_id = $2 WHERE id = $1 AND proprietaire_id IS NULL', [Number(c17[0].id), Number(pr.id)]);
      rapport.push(`  cas 17 — bien vacant : propriétaire _TEST ${pr.id} (${mail('17')}) rattaché au bien ${c17[0].id}`);
    });
  }

  // 🔴 (Arno, 01/12/2026, 19h09) le cas 01 (« Date à renseigner ») reçoit un propriétaire _TEST : « Demande au propriétaire » lui est adressable — rejouable
  const { rows: c01 } = await query<{ id: string; pid: string | null }>("SELECT id::text, proprietaire_id::text AS pid FROM gestion_annuaire_lot WHERE wippimmo_id = 'demo-entretien-cas01'");
  if (c01[0] !== undefined && c01[0].pid === null) {
    await withTransaction(async (q) => {
      const nom = '_TEST CAS 01 Propriétaire';
      const { rows: [pr] } = await q<{ id: string }>(`INSERT INTO gestion_annuaire_proprietaire (wippimmo_id, nom, nom_complet, nom_normalise)
        VALUES ('demo-entretien-cas01-proprietaire', $1, $1, lower($1)) RETURNING id::text`, [nom]);
      await q(`INSERT INTO gestion_annuaire_contact (sujet, sujet_id, sorte, valeur, valeur_brute, rang, origine) VALUES ('proprietaire', $1, 'email', $2, $2, 1, 'saisie')`,
        [pr.id, 'a.jorel+entretien-cas01-proprio@sansvisavis.com']);
      await q('UPDATE gestion_annuaire_lot SET proprietaire_id = $2 WHERE id = $1 AND proprietaire_id IS NULL', [Number(c01[0].id), Number(pr.id)]);
      rapport.push(`  cas 01 — propriétaire _TEST ${pr.id} (a.jorel+entretien-cas01-proprio@sansvisavis.com) rattaché au bien ${c01[0].id}`);
    });
  }

  // 🔴 (Arno, 01/12/2026, 21h28) le cas 14 reçoit un propriétaire _TEST : « Informer le propriétaire » de « Justificatif reçu » lui est adressable — rejouable
  const { rows: c14 } = await query<{ id: string; pid: string | null }>("SELECT id::text, proprietaire_id::text AS pid FROM gestion_annuaire_lot WHERE wippimmo_id = 'demo-entretien-cas14'");
  if (c14[0] !== undefined && c14[0].pid === null) {
    await withTransaction(async (q) => {
      const nom = '_TEST CAS 14 Propriétaire';
      const { rows: [pr] } = await q<{ id: string }>(`INSERT INTO gestion_annuaire_proprietaire (wippimmo_id, nom, nom_complet, nom_normalise)
        VALUES ('demo-entretien-cas14-proprietaire', $1, $1, lower($1)) RETURNING id::text`, [nom]);
      await q(`INSERT INTO gestion_annuaire_contact (sujet, sujet_id, sorte, valeur, valeur_brute, rang, origine) VALUES ('proprietaire', $1, 'email', $2, $2, 1, 'saisie')`,
        [pr.id, 'a.jorel+entretien-cas14-proprio@sansvisavis.com']);
      await q('UPDATE gestion_annuaire_lot SET proprietaire_id = $2 WHERE id = $1 AND proprietaire_id IS NULL', [Number(c14[0].id), Number(pr.id)]);
      rapport.push(`  cas 14 — propriétaire _TEST ${pr.id} (a.jorel+entretien-cas14-proprio@sansvisavis.com) rattaché au bien ${c14[0].id}`);
    });
  }

  // 🔴 (Arno, 01/12/2026, 14h59) la pièce jointe du cas 14 « s'affiche en miniature comme pour n'importe quel mail » : un VRAI fichier _TEST, déposé par la
  // porte de la relève (`deposerPieceGestion`) — rejouable : une pièce déjà complétée n'est pas reprise
  const { rows: sansFichier } = await query<{ id: string; message: string }>(
    `SELECT p.id::text, p.message_id::text AS message FROM gestion_piece p JOIN gestion_message m ON m.id = p.message_id
      WHERE m.message_id = '<demo-entretien-cas14-reponse@sansvisavis.com>' AND p.cle_stockage IS NULL`);
  if (sansFichier.length > 0) {
    const { deposerPieceGestion } = await import('../lib/stockage');
    const pdf = pdfDeDemonstration('Facture _TEST CAS 14 - entretien chaudiere - document de demonstration');
    for (const x of sansFichier) {
      const d = await deposerPieceGestion(pdf, 'application/pdf', { messageId: Number(x.message), typesAcceptes: ['application/pdf'], tailleMaxOctets: 10 * 1024 * 1024,
        nomFichier: 'facture chaudière _TEST CAS 14.pdf' } as never);
      if (!d.depose) { rapport.push(`  cas 14 — fichier de la pièce non déposé : ${d.motif}`); continue; }
      await query(`UPDATE gestion_piece SET cle_stockage = $2, taille_octets = $3, empreinte_sha256 = $4, stocke_le = now() WHERE id = $1 AND cle_stockage IS NULL`,
        [Number(x.id), d.cle, d.taille, d.empreinte]);
      rapport.push(`  cas 14 — fichier de la pièce ${x.id} déposé sur le stockage de l'application (${d.taille} octets)`);
    }
  }

  // ce que l'écran montre au 01/12/2026 : la catégorie de chaque ligne et la pastille du bouton
  const { lireSuiviEntretiens } = await import('../lib/location/suiviEntretienRepo');
  const { categorieLigne, compteursEntretiens, TITRES_CATEGORIES_ENTRETIEN } = await import('../lib/location/suiviEntretien');
  const lu = await lireSuiviEntretiens({ nonLus: false, aujourdhui: '2026-12-01' });
  rapport.push('', 'Au 01/12/2026 :');
  for (const l of lu.lignes) rapport.push(`  ${l.locataire.nom} — ${l.logement} → ${TITRES_CATEGORIES_ENTRETIEN[categorieLigne(l, '2026-12-01')]}`);
  const c = compteursEntretiens(lu.lignes, '2026-12-01');
  rapport.push(`  compteurs : ${JSON.stringify(c)} — pastille du bouton « Entretiens » : ${c.pastille}`);
  const f = cheminRapport({ nomScript: 'entretiens-demo' });
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, `${rapport.join('\n')}\n`);
  console.log(rapport.join('\n'));
  console.log(`Rapport : ${f}`);
  await pool.end();
  process.exit(0);
}

principal().catch((e: unknown) => { console.error(`⛔ ${(e as Error)?.message ?? e}`); process.exit(1); });
