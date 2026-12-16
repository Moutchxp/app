import { query } from '../db/client';
import type { Auteur } from '../gestion/gestes';
import { colonneExisteMemo } from './sondeLocation';
import { immeubleDeLAg, verifierDateAg } from './immeubleAg';
import { familleDeCategorie } from './bienComplet';
import { ajouterEntreesAg, coproprieteDeCle, entreesAg, historiqueAgDisponible } from './agCoproprieteRepo';
import { derniereAgTenue, prochaineAgoLaPlusProche, resumeAgCopropriete, type OrigineAg } from './agCopropriete';
import { jourParis } from '../temps/paris';

/**
 * ══ 🔴🔴 TUILE LOCATION — LA DERNIÈRE AG, PAR IMMEUBLE (migration 377). IMPUR (base). ════════════════════════════════════
 *
 * Une adresse SECONDAIRE d'une copropriété (`gestion_copropriete_adresse`) se ramène à la clé de sa copropriété : tous les
 * lots de la même copropriété partagent la même date, comme ils partagent le même syndic. Sans la migration 377, la lecture
 * rend « inconnue » et l'écriture refuse en le disant. Aucun DELETE : effacer la date l'écrit à `null`.
 */

export function agDisponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_immeuble_ag', 'derniere_ag');
}

/** La clé de la copropriété dont cette clé d'immeuble est une adresse secondaire ; sinon elle-même. */
async function clePrincipale(cle: string): Promise<string> {
  try {
    const { rows } = await query<{ cle: string }>(
      `SELECT c.cle_immeuble AS cle FROM gestion_copropriete_adresse a JOIN gestion_copropriete c ON c.id = a.copropriete_id
        WHERE a.cle_immeuble = $1 AND a.retire_le IS NULL LIMIT 1`, [cle]);
    return rows[0]?.cle ?? cle;
  } catch { return cle; }
}

/** L'immeuble (clé principale + libellé) d'un lot pour l'AG, ou `null` (parking nu sans immeuble). */
export async function immeubleAgDuLot(lotId: number): Promise<{ cle: string; libelle: string } | null> {
  const { rows } = await query<{ immeuble: string | null; adresse: string | null; categorie: string | null }>(
    'SELECT immeuble, adresse, categorie FROM gestion_annuaire_lot WHERE id = $1', [lotId]);
  const r = rows[0];
  if (r === undefined) return null;
  const i = immeubleDeLAg({ immeuble: r.immeuble, adresse: r.adresse, parking: familleDeCategorie(r.categorie ?? '') === 'parking' || r.categorie === 'box' });
  return i === null ? null : { cle: await clePrincipale(i.cle), libelle: i.libelle };
}

/* 🔴🔴 Arno (16/11/2026, 475) — UNE SEULE VÉRITÉ : l'HISTORIQUE DES AG DE LA COPROPRIÉTÉ. Avec la 475, la « Date de la dernière AG » se lit
   (la plus récente « dernière AG tenue ») et s'écrit (une entrée de plus, jamais d'écrasement) dans `gestion_copropriete_ag`, sur la
   copropriété de l'immeuble (sinon sous la clé de l'immeuble, « à rattacher ») ; la table 377 reste intacte. Sans la 475 : comme avant. */

/** La date connue pour un immeuble (par sa clé), ou `null`. */
export async function lireAg(cle: string): Promise<string | null> {
  if (await historiqueAgDisponible()) {
    const copro = await coproprieteDeCle(cle);
    // 🔴 (décision d'Arno, 29/11/2026, 12h57, point 4) la règle de la fiche copropriété (dc81e107) : une AGO officielle passée compte aussi
    return resumeAgCopropriete(await entreesAg({ coproprieteId: copro?.id ?? null, cle, lotId: null }), jourParis(new Date())).derniere?.date ?? null;
  }
  if (!(await agDisponible())) return null;
  const { rows } = await query<{ d: string | null }>('SELECT derniere_ag::text AS d FROM gestion_immeuble_ag WHERE cle_immeuble = $1', [await clePrincipale(cle)]);
  return rows[0]?.d ?? null;
}

/**
 * 🔴🔴 (Arno, 14/12/2026, bloc « Assemblée générale (AGO) ») LA PROCHAINE AGO OFFICIELLE À VENIR d'un immeuble (par sa clé), ou `null` ; `undefined` sans
 * l'historique des AG (475) : non lue. 🔴🔴 (Arno, 16/12/2026, 17h18, réponse 4) LA PLUS PROCHE — la règle de la fiche copropriété et du 20 %
 * (`prochaineAgoLaPlusProche`) ; avant : la plus récemment saisie. LECTURE SEULE.
 */
export async function lireProchaineAg(cle: string): Promise<string | null | undefined> {
  if (!(await historiqueAgDisponible())) return undefined;
  const copro = await coproprieteDeCle(cle);
  return prochaineAgoLaPlusProche(await entreesAg({ coproprieteId: copro?.id ?? null, cle, lotId: null }), jourParis(new Date()))?.date ?? null;
}

/**
 * 🔴🔴 (Arno, 14/12/2026) LA PROCHAINE AGO, écrite au « Valider » d'une réponse du propriétaire : une entrée « Prochaine AG », OFFICIELLE (une convocation, une
 * date annoncée), dans l'historique des AG de la copropriété — une de plus, jamais d'écrasement ; la même date déjà là : rien. Sans l'historique (475) :
 * refusée, en le disant. Journalisée dans l'historique du bien.
 */
export async function enregistrerProchaineAg(immeuble: { cle: string; libelle: string }, brut: unknown, lotId: number, auteur: Auteur): Promise<{ ok: true } | { ok: false; motif: string }> {
  const v = verifierDateAg(brut);
  if (!v.ok) return v;
  if (v.date === null) return { ok: false, motif: 'La date de la prochaine AGO est vide.' };
  if (!(await historiqueAgDisponible())) return { ok: false, motif: 'La prochaine AGO s’enregistre dans l’historique des AG de la copropriété (migration 475), absent ici : rien n’est écrit.' };
  const copro = await coproprieteDeCle(immeuble.cle);
  const entrees = await entreesAg({ coproprieteId: copro?.id ?? null, cle: immeuble.cle, lotId: null });
  if (entrees.some((e) => e.type === 'prochaine' && e.statut === 'officielle' && e.date === v.date)) return { ok: true };
  // le journal dit l'ancienne valeur telle que la fiche l'affichait (la même règle que `lireProchaineAg`)
  const avant = prochaineAgoLaPlusProche(entrees, jourParis(new Date()))?.date ?? null;
  await ajouterEntreesAg(query, { coproprieteId: copro?.id ?? null, cle: immeuble.cle, lotId, sortieId: null },
    [{ type: 'prochaine', statut: 'officielle', date: v.date }], 'fiche_bien', auteur);
  await query(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, 'location_prochaine_ag', $2, $3, $4)`,
    [lotId, `prochaine AGO ${copro === null ? `de l’immeuble « ${immeuble.libelle} » (à rattacher à une copropriété)` : `de la copropriété « ${copro.libelle} »`} : ${avant ?? 'non renseignée'} → ${v.date} (officielle)`,
      auteur.id, auteur.libelle]);
  return { ok: true };
}

/**
 * 🔴🔴 (Arno, 14/12/2026, (A) ③ : « Une AGO projetée dont la date est validée devient l'AGO officielle tenue : OUI ») LA DATE DE L'AGO D'UN DÉCOMPTE DE CHARGES
 * VALIDÉ : une AG TENUE, OFFICIELLE, dans l'historique des AG de la copropriété — une de plus, jamais d'écrasement ; une AGO officielle à cette date déjà
 * là : rien. Le suivi des 20 % ne projette plus cette AGO (elle est officielle). Sans l'historique des AG (475) : rien (jamais la date unique de l'immeuble,
 * qu'une AG plus ancienne écraserait). Journalisé dans l'historique du bien.
 */
export async function enregistrerAgoDuDecompte(immeuble: { cle: string; libelle: string }, brut: unknown, lotId: number, auteur: Auteur):
  Promise<{ ok: true; ecrit: boolean } | { ok: false; motif: string }> {
  const v = verifierDateAg(brut);
  if (!v.ok) return v;
  if (v.date === null || !(await historiqueAgDisponible())) return { ok: true, ecrit: false };
  const copro = await coproprieteDeCle(immeuble.cle);
  const entrees = await entreesAg({ coproprieteId: copro?.id ?? null, cle: immeuble.cle, lotId: null });
  if (entrees.some((e) => e.statut === 'officielle' && e.date === v.date)) return { ok: true, ecrit: false };
  await ajouterEntreesAg(query, { coproprieteId: copro?.id ?? null, cle: immeuble.cle, lotId, sortieId: null },
    [{ type: 'derniere', statut: 'officielle', date: v.date }], 'fiche_bien', auteur);
  await query(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, 'location_derniere_ag', $2, $3, $4)`,
    [lotId, `AGO du ${v.date} (décompte de charges validé) : AG tenue, officielle — ${copro === null ? `immeuble « ${immeuble.libelle} » (à rattacher à une copropriété)` : `copropriété « ${copro.libelle} »`}`,
      auteur.id, auteur.libelle]);
  return { ok: true, ecrit: true };
}

/** La date connue pour l'immeuble d'une ADRESSE saisie (formulaire du nouveau bien : son « Immeuble » sera son adresse). */
export async function lireAgPourAdresse(adresse: string): Promise<string | null> {
  const i = immeubleDeLAg({ immeuble: adresse, parking: false });
  return i === null ? null : lireAg(i.cle);
}

/** Écrit la date d'AG de l'immeuble (création ou mise à jour), journalisée sur le lot d'où elle vient. */
export async function enregistrerAg(immeuble: { cle: string; libelle: string }, brut: unknown, lotId: number, auteur: Auteur, origine: Extract<OrigineAg, 'fiche_bien' | 'creation_bien'> = 'fiche_bien'):
  Promise<{ ok: true } | { ok: false; motif: string }> {
  const v = verifierDateAg(brut);
  if (!v.ok) return v;
  if (await historiqueAgDisponible()) {
    const copro = await coproprieteDeCle(immeuble.cle);
    const avant = derniereAgTenue(await entreesAg({ coproprieteId: copro?.id ?? null, cle: immeuble.cle, lotId: null }))?.date ?? null;
    if (avant === v.date) return { ok: true };
    await ajouterEntreesAg(query, { coproprieteId: copro?.id ?? null, cle: immeuble.cle, lotId, sortieId: null },
      [{ type: 'derniere', statut: 'officielle', date: v.date }], origine, auteur);
    await query(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, 'location_derniere_ag', $2, $3, $4)`,
      [lotId, `dernière AG ${copro === null ? `de l’immeuble « ${immeuble.libelle} » (à rattacher à une copropriété)` : `de la copropriété « ${copro.libelle} »`} : ${avant ?? 'non renseignée'} → ${v.date ?? 'non renseignée'} (historique des AG, partagé par ses biens)`, auteur.id, auteur.libelle]);
    return { ok: true };
  }
  if (!(await agDisponible())) return { ok: false, motif: 'La date de la dernière AG n’est pas encore installée (migration 377).' };
  const cle = await clePrincipale(immeuble.cle);
  const { rows } = await query<{ avant: string | null }>('SELECT derniere_ag::text AS avant FROM gestion_immeuble_ag WHERE cle_immeuble = $1', [cle]);
  const avant = rows[0]?.avant ?? null;
  if (rows.length > 0 && avant === v.date) return { ok: true };
  await query(
    `INSERT INTO gestion_immeuble_ag (cle_immeuble, libelle, derniere_ag, maj_par, maj_par_libelle) VALUES ($1, $2, $3::date, $4, $5)
     ON CONFLICT (cle_immeuble) DO UPDATE SET derniere_ag = EXCLUDED.derniere_ag, maj_le = now(), maj_par = EXCLUDED.maj_par, maj_par_libelle = EXCLUDED.maj_par_libelle`,
    [cle, immeuble.libelle, v.date, auteur.id, auteur.libelle]);
  await query(`INSERT INTO gestion_journal (entite, entite_id, action, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire_lot', $1, 'location_derniere_ag', $2, $3, $4)`,
    [lotId, `dernière AG de l’immeuble « ${immeuble.libelle} » : ${avant ?? 'non renseignée'} → ${v.date ?? 'non renseignée'} (partagée par les lots du même immeuble)`, auteur.id, auteur.libelle]);
  return { ok: true };
}
