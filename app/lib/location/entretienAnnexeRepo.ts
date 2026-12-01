import { query, withTransaction, type RequeteTx } from '../db/client';
import type { Auteur } from '../gestion/gestes';
import { colonneExisteMemo } from './sondeLocation';
import { cleEntretien, dateValide, libelleEntretien, libellePeriodicite, periodiciteDe, periodicitesNonConfirmees, PERIODICITE_DEFAUT, PERIODICITE_MAX, PERIODICITE_MIN, verifierEntretiens, type Entretien } from './entretien';
import { phraseChangement } from './encartBien';
import { echeanceRetenue, nouvelleDateAnniversaire } from './suiviEntretien';
import { SQL_AUJOURDHUI_PARIS } from '../temps/paris';

/**
 * ══ 🔴🔴 TUILE LOCATION — ENTRETIENS D'UN BIEN, DÉTACHEMENT D'UNE ANNEXE (migration 379). IMPUR (base). ═════════════════
 *
 * 🔴 RIEN N'EST EFFACÉ : un entretien retiré (ligne supprimée, ou « Non ») reçoit `retire_le` ; seuls les entretiens qui ont
 * changé sont retirés / ajoutés. Le DÉTACHEMENT est une marque sur l'annexe : le lien parent (`gestion_lot_annexe`, en
 * ajout seul) n'est jamais touché. Sans la migration 379, la lecture rend « rien » et l'écriture refuse en le disant.
 */

export function entretienDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_annuaire_lot', 'entretien_a_prevoir');
}

const SANS_379 = 'L’entretien et le détachement des annexes ne sont pas encore installés (migration 379).';

/** 🔴 Arno (01/12/2026) — la périodicité des entretiens (migration 526) est-elle installée ? */
export function periodiciteDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_lot_entretien', 'periodicite_mois');
}
const SANS_526 = 'La périodicité des entretiens n’est pas encore installée (migration 526) : seule la périodicité de 12 mois peut être enregistrée. Rien n’est enregistré.';

async function journal(lotId: number, action: string, commentaire: string, auteur: Auteur): Promise<void> {
  await journalDans(query as RequeteTx, lotId, action, commentaire, auteur);
}

async function journalDans(q: RequeteTx, lotId: number, action: string, commentaire: string, auteur: Auteur): Promise<void> {
  await q(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, $2, $3, $4, $5)`,
    [lotId, action, commentaire, auteur.id, auteur.libelle]);
}

/** « Entretien à prévoir » et les entretiens en cours d'un bien. */
export async function lireEntretiens(lotId: number): Promise<{ aPrevoir: boolean | null; entretiens: Entretien[] } | null> {
  if (!(await entretienDisponible())) return null;
  const { rows: l } = await query<{ a: boolean | null }>('SELECT entretien_a_prevoir AS a FROM gestion_annuaire_lot WHERE id = $1', [lotId]);
  if (l[0] === undefined) return null;
  const avecPeriodicite = await periodiciteDisponible();
  const { rows } = await query<{ sorte: Entretien['sorte']; nom: string | null; d: string | null; p: number | null }>(
    `SELECT sorte, nom, date_anniversaire::text AS d, ${avecPeriodicite ? 'periodicite_mois' : 'NULL::integer'} AS p FROM gestion_lot_entretien WHERE lot_id = $1 AND retire_le IS NULL
      ORDER BY CASE sorte WHEN 'chaudiere' THEN 0 WHEN 'ramonage' THEN 1 ELSE 2 END, id`, [lotId]);
  return { aPrevoir: l[0].a, entretiens: rows.map((r) => ({ sorte: r.sorte, nom: r.nom, dateAnniversaire: r.d, periodiciteMois: r.p ?? PERIODICITE_DEFAUT })) };
}

/** Enregistre « Entretien à prévoir » et ses entretiens (Non vide le tout) ; seuls les changements sont écrits. */
export async function enregistrerEntretiens(lotId: number, aPrevoirBrut: unknown, brut: unknown, auteur: Auteur):
  Promise<{ ok: true } | { ok: false; motif: string }> {
  const v = verifierEntretiens(aPrevoirBrut, brut);
  if (!v.ok) return v;
  if (!(await entretienDisponible())) return { ok: false, motif: SANS_379 };
  // 🔴 (Arno, 01/12/2026) sans la migration 526, seule la périodicité de 12 mois s'enregistre (rien n'est écrit sinon)
  const avecPeriodicite = await periodiciteDisponible();
  if (!avecPeriodicite && v.entretiens.some((e) => periodiciteDe(e) !== PERIODICITE_DEFAUT)) return { ok: false, motif: SANS_526 };
  const changes = await withTransaction(async (q) => {
    const { rows: l } = await q<{ a: boolean | null }>('SELECT entretien_a_prevoir AS a FROM gestion_annuaire_lot WHERE id = $1 FOR UPDATE', [lotId]);
    if (l[0] === undefined) return null;
    const { rows } = await q<{ id: string; sorte: Entretien['sorte']; nom: string | null; d: string | null; p: number | null }>(
      `SELECT id::text, sorte, nom, date_anniversaire::text AS d, ${avecPeriodicite ? 'periodicite_mois' : 'NULL::integer'} AS p FROM gestion_lot_entretien WHERE lot_id = $1 AND retire_le IS NULL`, [lotId]);
    const enregistres: Entretien[] = rows.map((r) => ({ sorte: r.sorte, nom: r.nom, dateAnniversaire: r.d, periodiciteMois: r.p ?? PERIODICITE_DEFAUT }));
    /* 🔴 (Arno, 01/12/2026) « chaque modification d'une valeur déjà enregistrée passe par la fenêtre « ancienne → nouvelle » » : une périodicité changée
       sans cette confirmation est refusée AVANT toute écriture (la transaction n'a encore rien écrit : elle valide une lecture). */
    const nonConfirmees = periodicitesNonConfirmees(enregistres, v.entretiens);
    if (nonConfirmees.length > 0) {
      return { refus: `Périodicité modifiée sans confirmation (${nonConfirmees.map((c) => `${c.libelle} : ${libellePeriodicite(c.ancienne)} → ${libellePeriodicite(c.nouvelle)}`).join(' ; ')}) : `
        + 'confirmez la modification dans la fenêtre « ancienne → nouvelle ». Rien n’est enregistré.' };
    }
    const voulus = new Map(v.entretiens.map((e) => [cleEntretien(e), e]));
    const gardes = new Set<string>();
    const retires: string[] = [];
    for (const r of rows) {
      const cle = cleEntretien({ sorte: r.sorte, nom: r.nom, dateAnniversaire: r.d, periodiciteMois: r.p ?? PERIODICITE_DEFAUT });
      if (voulus.has(cle) && !gardes.has(cle)) { gardes.add(cle); continue; }
      await q('UPDATE gestion_lot_entretien SET retire_le = now(), retire_par_libelle = $2 WHERE id = $1', [Number(r.id), auteur.libelle]);
      retires.push(libelleEntretien({ sorte: r.sorte, nom: r.nom }));
    }
    const ajoutes: string[] = [];
    for (const [cle, e] of voulus) {
      if (gardes.has(cle)) continue;
      if (avecPeriodicite) {
        await q('INSERT INTO gestion_lot_entretien (lot_id, sorte, nom, date_anniversaire, periodicite_mois, cree_par_libelle) VALUES ($1, $2, $3, $4::date, $5, $6)',
          [lotId, e.sorte, e.nom, e.dateAnniversaire, periodiciteDe(e), auteur.libelle]);
      } else {
        await q('INSERT INTO gestion_lot_entretien (lot_id, sorte, nom, date_anniversaire, cree_par_libelle) VALUES ($1, $2, $3, $4::date, $5)',
          [lotId, e.sorte, e.nom, e.dateAnniversaire, auteur.libelle]);
      }
      ajoutes.push(`${libelleEntretien(e)} (${[e.dateAnniversaire, avecPeriodicite ? `périodicité ${periodiciteDe(e)} mois` : null].filter(Boolean).join(', ')})`.replace(' ()', ''));
    }
    if (l[0].a !== v.aPrevoir) await q('UPDATE gestion_annuaire_lot SET entretien_a_prevoir = $2 WHERE id = $1', [lotId, v.aPrevoir]);
    return { avant: l[0].a, retires, ajoutes };
  });
  if (changes === null) return { ok: false, motif: 'Ce bien n’existe plus.' };
  if ('refus' in changes) return { ok: false, motif: changes.refus ?? 'Refusé.' };
  if (changes.avant !== v.aPrevoir || changes.retires.length + changes.ajoutes.length > 0) {
    const mot = (x: boolean | null): string => (x === null ? 'non renseigné' : x ? 'oui' : 'non');
    await journal(lotId, 'location_entretien', `entretien à prévoir : ${mot(changes.avant)} → ${mot(v.aPrevoir)}`
      + `${changes.ajoutes.length > 0 ? ` ; ajoutés : ${changes.ajoutes.join(', ')}` : ''}${changes.retires.length > 0 ? ` ; retirés : ${changes.retires.join(', ')}` : ''}`, auteur);
  }
  // 🔴🔴 (Arno, 01/12/2026, 18h04) « Entretien à prévoir » PASSE à Oui (création du bien comprise) : l'alerte interne « date d'entretien à renseigner »,
  //    APRÈS la transaction (elle relit ce qui est validé : bien en gestion, entretien sans date) ; elle ne lève jamais
  if (changes.avant !== true && v.aPrevoir === true) await (await import('./alerteDateEntretienRepo')).signalerDateARenseigner(lotId, auteur, 'entretien_oui');
  return { ok: true };
}

/**
 * « Détacher » / « Rattacher » une annexe : la marque `annexe_detachee_le` seulement. Le lien parent reste — elle reste
 * affichée sous son logement, étiquette « Bien autonome — détaché le … » ; détachée, elle ne sort plus avec lui du portefeuille.
 *
 * 🔴 Arno (19/10/2026) — UNE SEULE IMPLÉMENTATION DU DÉTACHEMENT : le bouton « Détacher » ET le détachement automatique (un lot
 * non repris par un bail, un lot loué à d'autres, la réintégration) passent par `detacherAnnexeDans`, dans la transaction de
 * l'appelant. Avec la migration 386, détacher ouvre aussi la fiche autonome du lot (`gestion_bien_regroupement`) ; rattacher
 * la CLÔT (jamais effacée). Même effet, quel que soit le chemin.
 *
 * 🔌 POINT D'ACCROCHE FUTUR — lot « arborescence automatique » du Drive : à la création d'un bien autonome, son dossier et ses
 * raccourcis vers 1 Propriétaire / 2 Diagnostics / 3 Photos / 4 Syndic ; à la réintégration, le déplacement de son dossier.
 * AUCUNE écriture Drive ici aujourd'hui.
 */
export async function detacherAnnexe(annexeId: number, detacher: boolean, auteur: Auteur): Promise<{ etat: 'ok'; data: undefined } | { etat: 'refus'; motif: string } | { etat: 'inconnu' }> {
  if (!(await entretienDisponible())) return { etat: 'refus', motif: SANS_379 };
  return withTransaction(async (q) => {
    /* Arno (21/10/2026) — RATTACHER à son lot principal : seulement si l'annexe est VACANTE, ou louée aux MÊMES locataires que lui.
       Relu sous verrou, AVANT toute écriture ; sinon le refus dit qui loue quoi. (Import tardif : regroupementRepo importe ce module.) */
    if (!detacher) {
      const { refusRattachementAnnexe } = await import('./regroupementRepo');
      const refus = await refusRattachementAnnexe(q, annexeId, true);
      if (refus !== null) return { etat: 'refus' as const, motif: refus };
    }
    const r = await detacherAnnexeDans(q, annexeId, detacher, auteur, { motif: 'detacher' });
    return r === 'inconnu' ? { etat: 'inconnu' as const } : { etat: 'ok' as const, data: undefined };
  });
}

/** Les options du détachement : la raison (fiche autonome), et s'il faut ouvrir / scinder une fiche autonome (migration 386). */
export interface OptionsDetachement {
  motif: 'bail' | 'orphelin' | 'autre_locataire' | 'detacher' | 'scission' | 'reintegration' | 'automatique';
  /** Détacher : ouvrir la fiche autonome d'UN lot (défaut) — `false` quand l'appelant pose une fiche à plusieurs lots. */
  ficheSeule?: boolean;
  /** Rattacher : les autres lots d'une fiche autonome close gardent chacun leur fiche (défaut) — `false` à la réintégration. */
  scinder?: boolean;
}

/** LA porte du détachement, dans la transaction de l'appelant. `'inconnu'` si ce n'est pas une annexe. */
export async function detacherAnnexeDans(q: RequeteTx, annexeId: number, detacher: boolean, auteur: Auteur, o: OptionsDetachement): Promise<'ok' | 'inconnu'> {
  const { rows } = await q<{ parent: string }>('SELECT parent_id::text AS parent FROM gestion_lot_annexe WHERE annexe_id = $1', [annexeId]);
  if (rows[0] === undefined) return 'inconnu';
  const parent = Number(rows[0].parent);
  await q(
    `UPDATE gestion_annuaire_lot SET annexe_detachee_le = ${detacher ? 'coalesce(annexe_detachee_le, now())' : 'NULL'},
            annexe_detachee_par_libelle = ${detacher ? 'coalesce(annexe_detachee_par_libelle, $2)' : 'NULL'} WHERE id = $1`,
    detacher ? [annexeId, auteur.libelle] : [annexeId]);
  // Arno (21/10/2026) : un rattachement SANS CLIC se dit « Rattachement automatique : même locataire » (Historique des deux biens).
  const mot = detacher ? 'détachée : bien autonome, louable séparément (son lien avec le logement est gardé)'
    : o.motif === 'reintegration' ? 'réintégrée — rattachement automatique : même locataire (de nouveau dans la fiche du logement)'
      : o.motif === 'automatique' ? 'rattachée — rattachement automatique : même locataire'
        : 'rattachée : de nouveau dans l’ensemble loué avec le logement';
  const action = detacher ? 'location_annexe_detachee' : o.motif === 'reintegration' ? 'location_annexe_reintegree' : 'location_annexe_rattachee';
  // Arno (21/10/2026) : « quel lot, quel bien » — le bien principal est nommé côté annexe aussi.
  await journalDans(q, annexeId, action, `annexe ${mot} (bien principal ${parent})${detacher ? ` — ${o.motif}` : ''}`, auteur);
  await journalDans(q, parent, action, `annexe ${annexeId} ${mot}`, auteur);
  if (await regroupementDisponible()) {
    if (detacher && o.ficheSeule !== false) {
      const { rows: deja } = await q('SELECT 1 FROM gestion_bien_regroupement WHERE clos_le IS NULL AND $1 = ANY(lot_ids)', [annexeId]);
      if (deja.length === 0) {
        await q(`INSERT INTO gestion_bien_regroupement (origine_id, tete_id, lot_ids, motif, cree_par, cree_par_libelle)
                 VALUES ($1, $2, ARRAY[$2]::bigint[], $3, $4, $5)`, [parent, annexeId, o.motif === 'reintegration' ? 'detacher' : o.motif, auteur.id, auteur.libelle]);
      }
    }
    if (!detacher) {
      const { rows: ouverts } = await q<{ id: string; lot_ids: string[] }>(
        'SELECT id::text, lot_ids::text[] AS lot_ids FROM gestion_bien_regroupement WHERE clos_le IS NULL AND $1 = ANY(lot_ids) FOR UPDATE', [annexeId]);
      for (const g of ouverts) {
        await q(`UPDATE gestion_bien_regroupement SET clos_le = now(), clos_statut = 'reintegre', clos_par_libelle = $2 WHERE id = $1`, [Number(g.id), auteur.libelle]);
        // Les autres lots d'une fiche à plusieurs lots, encore détachés, gardent chacun leur fiche autonome.
        if (o.scinder !== false) {
          for (const autre of g.lot_ids.map(Number).filter((x) => x !== annexeId)) {
            await q(`INSERT INTO gestion_bien_regroupement (origine_id, tete_id, lot_ids, motif, cree_par, cree_par_libelle)
                     VALUES ($1, $2, ARRAY[$2]::bigint[], 'scission', $3, $4)`, [parent, autre, auteur.id, auteur.libelle]);
          }
        }
      }
    }
  }
  return 'ok';
}

/** Les fiches autonomes (migration 386) sont-elles installées ? */
export const regroupementDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_bien_regroupement', 'lot_ids');

/**
 * ══ 🔴🔴 LA DATE ANNIVERSAIRE MANQUANTE, SAISIE DEPUIS L'ÉCRAN « ENTRETIENS » (Arno, 01/12/2026, 17h29) ═════════════════════════════════════════════
 * « lorsqu'une date anniversaire est manquante, il faut pouvoir l'ajouter directement […] qui viendra nourrir la base de données unique qui concerne le
 * formulaire des biens ». LA MÊME DONNÉE que le formulaire du bien (`gestion_lot_entretien`, ajout seul : l'entretien sans date est retiré, le même entretien
 * daté est ajouté), les mêmes contrôles (date réelle AAAA-MM-JJ, année ≥ 1900 ; périodicité entière de 1 à 120), une ligne dans l'« Historique des
 * modifications » du bien (« ancienne → nouvelle », l'auteur de la session). REFUS si l'entretien a déjà une date : la modifier passe par la fiche du bien
 * et sa fenêtre « ancienne → nouvelle ». Aucun mail n'est envoyé ; le rappel J-45 suivra ses règles. Rien n'est écrit en cas de refus.
 */
export const REFUS_DATE_EXISTANTE = 'Cet entretien a déjà une date anniversaire : sa modification se fait depuis la fiche du bien (« Modifier le bien »), qui montre l’ancienne et la nouvelle valeur. Rien n’est enregistré.';
/**
 * 🔴🔴 (Arno, 01/12/2026, 18h04) le choix « Date anniversaire » / « Date du dernier entretien » (défaut : la date anniversaire). Avec le dernier entretien, la
 * date anniversaire enregistrée = dernier entretien + périodicité, CALCULÉE ICI (la règle de « Justificatif reçu ») ; un dernier entretien dans le futur est
 * refusé. Même donnée, même journal (qui garde les deux dates).
 */
/**
 * 🔴🔴 (Arno, 01/12/2026, 19h09) « par défaut on coche les deux cases ; on peut dissocier si on le souhaite, et dans ce cas on a 2 dates à enregistrer » :
 *   · `dernier` (les deux cases) : la date anniversaire = dernier entretien + périodicité ;
 *   · `dernier_et_anniversaire` (dissociées) : la date anniversaire saisie sert telle quelle aux rappels ; le dernier entretien est une information ;
 *   · `anniversaire` (sans dernier entretien) : la date anniversaire seule.
 * Le dernier entretien DÉCLARÉ est conservé sur le bien (536, « déclaré le … (sans justificatif) ») ; il ne fait jamais passer la ligne en « À jour ».
 */
export const declarationDisponible = (): Promise<boolean> => colonneExisteMemo('gestion_lot_entretien_declaration', 'date_dernier_entretien');
export type SorteDateSaisie = 'anniversaire' | 'dernier' | 'dernier_et_anniversaire';
export async function poserDateAnniversaireManquante(lotId: number, entretienId: number,
  brut: { dateAnniversaire?: unknown; periodicite?: unknown; sorteDate?: unknown; dateDernierEntretien?: unknown }, auteur: Auteur):
  Promise<{ ok: true; libelle: string; dateAnniversaire: string; periodiciteMois: number; dateDernierEntretien: string | null } | { ok: false; motif: string }> {
  const p = brut.periodicite;
  if (typeof p !== 'number' || !Number.isInteger(p) || p < PERIODICITE_MIN || p > PERIODICITE_MAX) return { ok: false, motif: 'La périodicité est un nombre entier de mois, de 1 à 120. Rien n’est enregistré.' };
  if (brut.sorteDate !== undefined && brut.sorteDate !== 'anniversaire' && brut.sorteDate !== 'dernier' && brut.sorteDate !== 'dernier_et_anniversaire') return { ok: false, motif: 'Choix de la date illisible. Rien n’est enregistré.' };
  let dernier: string | null = null;
  let saisie: string | null = null;
  let date: string;
  if (brut.sorteDate === 'dernier' || brut.sorteDate === 'dernier_et_anniversaire') {
    dernier = typeof brut.dateDernierEntretien === 'string' ? brut.dateDernierEntretien.trim() : '';
    if (!dateValide(dernier)) return { ok: false, motif: 'La date du dernier entretien n’est pas une date valide. Rien n’est enregistré.' };
    const { rows: j } = await query<{ j: string }>(`SELECT ${SQL_AUJOURDHUI_PARIS}::text AS j`);
    if (dernier > j[0].j) return { ok: false, motif: 'La date du dernier entretien est dans le futur : un entretien à venir n’est pas un entretien réalisé. Rien n’est enregistré.' };
    if (brut.sorteDate === 'dernier') date = nouvelleDateAnniversaire(dernier, p);
    else {
      saisie = typeof brut.dateAnniversaire === 'string' ? brut.dateAnniversaire.trim() : '';
      if (!dateValide(saisie)) return { ok: false, motif: 'La date anniversaire n’est pas une date valide. Rien n’est enregistré.' };
      // 🔴 (Arno, 01/12/2026, 20h43) l'occurrence de la date anniversaire la plus proche de « dernier entretien + périodicité » : c'est elle qui est enregistrée
      date = echeanceRetenue(dernier, saisie, p);
    }
  } else {
    date = typeof brut.dateAnniversaire === 'string' ? brut.dateAnniversaire.trim() : '';
    if (!dateValide(date)) return { ok: false, motif: 'La date anniversaire n’est pas une date valide. Rien n’est enregistré.' };
  }
  if (!(await entretienDisponible())) return { ok: false, motif: SANS_379 };
  const avec526 = await periodiciteDisponible();
  if (!avec526 && p !== PERIODICITE_DEFAUT) return { ok: false, motif: SANS_526 };
  const avec536 = await declarationDisponible();
  const r = await withTransaction(async (q) => {
    const { rows } = await q<{ sorte: Entretien['sorte']; nom: string | null; d: string | null }>(
      'SELECT sorte, nom, date_anniversaire::text AS d FROM gestion_lot_entretien WHERE id = $1 AND lot_id = $2 AND retire_le IS NULL FOR UPDATE', [entretienId, lotId]);
    const e = rows[0];
    if (e === undefined) return { ok: false as const, motif: 'Cet entretien n’est plus sur la fiche du bien : rien n’est enregistré.' };
    if (e.d !== null) return { ok: false as const, motif: REFUS_DATE_EXISTANTE };
    await q('UPDATE gestion_lot_entretien SET retire_le = now(), retire_par_libelle = $2 WHERE id = $1', [entretienId, auteur.libelle]);
    const { rows: neuf } = avec526
      ? await q<{ id: string }>('INSERT INTO gestion_lot_entretien (lot_id, sorte, nom, date_anniversaire, periodicite_mois, cree_par_libelle) VALUES ($1, $2, $3, $4::date, $5, $6) RETURNING id::text', [lotId, e.sorte, e.nom, date, p, auteur.libelle])
      : await q<{ id: string }>('INSERT INTO gestion_lot_entretien (lot_id, sorte, nom, date_anniversaire, cree_par_libelle) VALUES ($1, $2, $3, $4::date, $5) RETURNING id::text', [lotId, e.sorte, e.nom, date, auteur.libelle]);
    // 🔴 (19h09) le dernier entretien DÉCLARÉ, conservé sur le bien (sans justificatif : jamais « À jour »)
    if (dernier !== null && avec536) {
      await q(`INSERT INTO gestion_lot_entretien_declaration (lot_id, entretien_id, sorte, nom, date_dernier_entretien, date_anniversaire, periodicite_mois, sert_de_date_anniversaire, saisi_par, saisi_par_libelle)
        VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, $8, $9, $10)`, [lotId, Number(neuf[0].id), e.sorte, e.nom, dernier, date, p, brut.sorteDate === 'dernier', auteur.id, auteur.libelle]);
    }
    return { ok: true as const, libelle: libelleEntretien(e) };
  });
  if (!r.ok) return r;
  // l'« Historique des modifications » de la fiche du bien (même ligne que « Modifier le bien » : groupe « DPE et entretiens »)
  const fr = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const c = { champ: `Entretien — ${r.libelle}`, avant: '(vide)',
    apres: `${dernier !== null ? `dernier entretien le ${fr(dernier)}${brut.sorteDate === 'dernier' ? ' → ' : ' ; '}` : ''}date anniversaire ${fr(date)}${saisie !== null && saisie !== date ? ` (date anniversaire saisie : ${fr(saisie)})` : ''} · périodicité ${libellePeriodicite(p)}` };
  await query(`INSERT INTO gestion_journal (entite, entite_id, action, valeur_avant, valeur_apres, commentaire, auteur_id, auteur_libelle)
    VALUES ('annuaire_lot', $1, 'location_encart_modifie', $2, $3, $4, $5, $6)`,
    [lotId, `${c.champ} : ${c.avant}`, `${c.champ} : ${c.apres}`, `DPE et entretiens — ${phraseChangement(c)} (saisie depuis l’écran Entretiens)`, auteur.id, auteur.libelle]);
  return { ok: true, libelle: r.libelle, dateAnniversaire: date, periodiciteMois: p, dateDernierEntretien: dernier };
}
