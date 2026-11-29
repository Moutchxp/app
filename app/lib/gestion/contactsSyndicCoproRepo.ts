import { query, withTransaction, type RequeteTx } from '../db/client';
import type { Auteur } from './gestes';
import type { GestionnaireSyndic } from './copropriete';
import { journaliserContactsSyndic } from './journalSyndicCopro';
import { cleEmail, cleImmeuble, cleNom, cleTelephone, contactNomme, emailPlausible, lireContactSaisi, telephoneComplet, type ContactSaisi } from './syndics';
import { ecrireCoordonneesContact, insererContactSyndic } from './contactSyndicEcriture';
import { doublonsEmail, motifDoublonAccepte, motifRefusDoublon, type ContactPourDoublon, type DoublonEmail } from './doublonEmailSyndic';
import { contactRepond } from './rechercheContactSyndic';

/**
 * ══ 🔴🔴 LES CONTACTS DU SYNDIC RATTACHÉS À UNE COPROPRIÉTÉ (Arno, 20/11/2026) ════════════════════════════════════════════════════════════════════════
 * « Un syndic peut être énorme et avoir beaucoup de personnel, mais en général il n'y a que 2, 3 ou 4 de ses contacts affectés à une copropriété. »
 *
 * L'ANNUAIRE DU SYNDIC (racine) : `gestion_syndic_contact` (+ `gestion_syndic_coordonnee`), géré sur la fiche syndic. LE RATTACHEMENT d'un contact à
 * une copropriété : `gestion_syndic_contact_copropriete` (326) — une ligne par affectation, FERMÉE (`retire_le`, motif) et jamais effacée. Rien de
 * nouveau en base : ces gestes réutilisent ces tables.
 *   · la RECHERCHE : l'annuaire COMPLET du syndic EN COURS de la copropriété (contacts ni retirés ni partis) — nom, prénom, fonction, téléphone, e-mail ;
 *   · RATTACHER : une affectation ouverte par contact (déjà rattaché : rien) ;
 *   · DÉTACHER : l'affectation FERMÉE (« détaché de la copropriété ») — le contact reste dans l'annuaire du syndic, intact.
 * Chaque geste écrit au journal de la copropriété (`journaliserContactsSyndic`), dans sa transaction. AUCUN MAIL. Les coordonnées restent internes.
 */
const ECRAN = 'la fiche copropriété';
const MAX = 40;

export interface ContactDuSyndic extends GestionnaireSyndic { rattache: boolean }
export type IssueContactsSyndic = { etat: 'ok'; gestionnaires: GestionnaireSyndic[]; /** (18h20) l'id du contact créé */ cree?: number } | { etat: 'refus'; motif: string }
  /** 🔴 (Arno, 29/11/2026, 12h04, point 1) un e-mail déjà porté par un contact actif du même syndic, sans confirmation : rien n'est écrit, la fenêtre s'ouvre */
  | { etat: 'doublon_email'; syndic: string; doublons: DoublonEmail[]; motif: string };

/** La copropriété (par sa clé) et son syndic EN COURS. */
export async function coproEtSyndic(q: RequeteTx | typeof query, immeuble: string, verrou = false):
Promise<{ coproId: number; syndicId: number; syndicNom: string } | null> {
  const { rows } = await (q as typeof query)<{ copro: string; syndic: string; nom: string }>(
    `SELECT c.id::text AS copro, s.id::text AS syndic, s.nom FROM gestion_copropriete c
       JOIN gestion_copropriete_syndic cs ON cs.copropriete_id = c.id AND cs.fin IS NULL
       JOIN gestion_syndic s ON s.id = cs.syndic_id AND s.supprime_le IS NULL
      WHERE c.cle_immeuble = $1 ORDER BY cs.debut DESC LIMIT 1${verrou ? ' FOR UPDATE OF cs' : ''}`, [cleImmeuble(immeuble)]);
  return rows[0] === undefined ? null : { coproId: Number(rows[0].copro), syndicId: Number(rows[0].syndic), syndicNom: rows[0].nom };
}

const SQL_CONTACT = `SELECT ct.id::text, ct.civilite, ct.prenom, ct.nom, ct.titre,
        (SELECT json_agg(json_build_object('sorte', k.sorte, 'libelle', k.libelle, 'valeur', k.valeur) ORDER BY k.rang, k.id)
           FROM gestion_syndic_coordonnee k WHERE k.contact_id = ct.id AND k.retire_le IS NULL) AS coordonnees`;
type Ligne = { id: string; civilite: string | null; prenom: string | null; nom: string | null; titre: string | null;
  coordonnees: GestionnaireSyndic['coordonnees'] | null };
const versContact = (x: Ligne): GestionnaireSyndic => ({ id: Number(x.id), civilite: x.civilite, prenom: x.prenom, nom: x.nom, titre: x.titre, coordonnees: x.coordonnees ?? [] });

/** Les contacts du syndic rattachés à la copropriété (la liste de la section) — la même règle que la fiche (`coproprieteRepo`). */
export async function gestionnairesDe(q: RequeteTx | typeof query, syndicId: number, coproId: number): Promise<GestionnaireSyndic[]> {
  const { rows } = await (q as typeof query)<Ligne>(
    `${SQL_CONTACT} FROM gestion_syndic_contact ct
      WHERE ct.syndic_id = $1 AND ct.retire_le IS NULL AND ct.parti_le IS NULL
        AND (ct.tous_immeubles IS TRUE OR EXISTS (SELECT 1 FROM gestion_syndic_contact_copropriete a WHERE a.contact_id = ct.id AND a.copropriete_id = $2 AND a.retire_le IS NULL))
      ORDER BY ct.rang, ct.id`, [syndicId, coproId]);
  return rows.map(versContact);
}

// 🔴 (Arno, 29/11/2026, 16h16, point 1) `texteRechercheContact` et `contactRepond` vivent dans rechercheContactSyndic (PUR) : l'écran de « Nouveau bien »
// cherche avec les mêmes règles ; réexportées ici pour les appelants d'avant
export { contactRepond, texteRechercheContact } from './rechercheContactSyndic';

/** LA RECHERCHE dans l'annuaire complet du syndic en cours de la copropriété. LECTURE SEULE. */
/** 🔴 (Arno, 29/11/2026, 16h49, point 2) `tous` : la liste COMPLÈTE (l'« Annuaire / contacts du syndic » à cocher), sans la limite de la recherche */
export async function rechercherContactsDuSyndic(immeuble: string, terme: string, o: { tous?: boolean } = {}):
Promise<{ etat: 'ok'; syndic: { id: number; nom: string }; contacts: ContactDuSyndic[]; total: number } | { etat: 'sans_syndic' }> {
  const cs = await coproEtSyndic(query, immeuble);
  if (cs === null) return { etat: 'sans_syndic' };
  const { rows } = await query<Ligne & { rattache: boolean }>(
    `${SQL_CONTACT}, (ct.tous_immeubles IS TRUE OR EXISTS (SELECT 1 FROM gestion_syndic_contact_copropriete a WHERE a.contact_id = ct.id AND a.copropriete_id = $2 AND a.retire_le IS NULL)) AS rattache
       FROM gestion_syndic_contact ct WHERE ct.syndic_id = $1 AND ct.retire_le IS NULL AND ct.parti_le IS NULL ORDER BY ct.nom NULLS LAST, ct.prenom, ct.id`,
    [cs.syndicId, cs.coproId]);
  const tous = rows.map((x) => ({ ...versContact(x), rattache: x.rattache === true }));
  const trouves = tous.filter((c) => contactRepond(c, terme));
  return { etat: 'ok', syndic: { id: cs.syndicId, nom: cs.syndicNom }, contacts: o.tous === true ? trouves : trouves.slice(0, MAX), total: trouves.length };
}

const ids = (v: unknown): number[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is number => Number.isSafeInteger(x) && x > 0))].slice(0, 20) : []);

/** RATTACHER un ou plusieurs contacts du syndic en cours à la copropriété — tout ou rien, journalisé. */
export async function rattacherContactsSyndic(immeuble: string, brut: unknown, auteur: Auteur): Promise<IssueContactsSyndic> {
  const voulus = ids(brut);
  if (voulus.length === 0) return { etat: 'refus', motif: 'Choisissez au moins un contact du syndic.' };
  return withTransaction(async (q) => {
    const cs = await coproEtSyndic(q, immeuble, true);
    if (cs === null) return { etat: 'refus' as const, motif: 'Cette copropriété n’a pas de syndic : rattachez d’abord un syndic.' };
    const { rows: siens } = await q<{ id: string }>(
      'SELECT id::text FROM gestion_syndic_contact WHERE id = ANY($1::bigint[]) AND syndic_id = $2 AND retire_le IS NULL AND parti_le IS NULL FOR UPDATE',
      [voulus, cs.syndicId]);
    if (siens.length !== voulus.length) return { etat: 'refus' as const, motif: 'Un contact choisi n’est plus dans l’annuaire de ce syndic : relancez la recherche. Rien n’a été rattaché.' };
    const { rows: deja } = await q<{ contact_id: string }>(
      'SELECT contact_id::text FROM gestion_syndic_contact_copropriete WHERE contact_id = ANY($1::bigint[]) AND copropriete_id = $2 AND retire_le IS NULL',
      [voulus, cs.coproId]);
    const nouveaux = voulus.filter((id) => !deja.some((d) => Number(d.contact_id) === id));
    for (const id of nouveaux) {
      await q(`INSERT INTO gestion_syndic_contact_copropriete (contact_id, copropriete_id, affecte_par, affecte_par_libelle) VALUES ($1, $2, $3, $4)`,
        [id, cs.coproId, auteur.id, auteur.libelle]);
    }
    await journaliserContactsSyndic(q, { coproId: cs.coproId, syndicId: cs.syndicId, nature: 'rattache', contactIds: nouveaux, ecran: ECRAN }, auteur);
    return { etat: 'ok' as const, gestionnaires: await gestionnairesDe(q, cs.syndicId, cs.coproId) };
  });
}

/** DÉTACHER un contact de la copropriété : l'affectation FERMÉE, le contact jamais touché (il reste dans l'annuaire du syndic). Journalisé. */
export async function detacherContactSyndic(immeuble: string, contactId: unknown, auteur: Auteur): Promise<IssueContactsSyndic> {
  const id = typeof contactId === 'number' && Number.isSafeInteger(contactId) && contactId > 0 ? contactId : null;
  if (id === null) return { etat: 'refus', motif: 'Contact inconnu.' };
  return withTransaction(async (q) => {
    const cs = await coproEtSyndic(q, immeuble, true);
    if (cs === null) return { etat: 'refus' as const, motif: 'Cette copropriété n’a pas de syndic.' };
    const { rowCount } = await q(
      `UPDATE gestion_syndic_contact_copropriete a SET retire_le = now(), retire_par_libelle = $3, retire_motif = 'détaché de la copropriété'
         FROM gestion_syndic_contact c WHERE a.contact_id = c.id AND c.id = $1 AND c.syndic_id = $4 AND a.copropriete_id = $2 AND a.retire_le IS NULL`,
      [id, cs.coproId, auteur.libelle, cs.syndicId]);
    if ((rowCount ?? 0) === 0) return { etat: 'refus' as const, motif: 'Ce contact n’est plus rattaché à cette copropriété : rechargez la fiche.' };
    await journaliserContactsSyndic(q, { coproId: cs.coproId, syndicId: cs.syndicId, nature: 'detache', contactIds: [id], ecran: ECRAN }, auteur);
    return { etat: 'ok' as const, gestionnaires: await gestionnairesDe(q, cs.syndicId, cs.coproId) };
  });
}

// ══ 🔴 (Arno, 20/11/2026, point 2) CRÉER UN CONTACT DANS L'ANNUAIRE DU SYNDIC, DEPUIS LA FICHE COPROPRIÉTÉ ═══════════════════════════════════════════
// « Les contacts ajoutés via la modale de copropriété viennent enrichir l'annuaire à la racine du syndic (annuaire complet du syndic). » Le contact
// est créé dans `gestion_syndic_contact` (+ coordonnées) ET rattaché à la copropriété, dans UNE transaction (tout ou rien) ; il apparaît ensuite sur
// la fiche du syndic comme n'importe quel autre contact. Garde anti-doublon : le nom, le téléphone ou l'e-mail d'un contact déjà dans l'annuaire de
// ce syndic (on le rattache plutôt) ; un e-mail déjà porté par le contact d'un autre syndic (une adresse n'appartient qu'à un contact, 327).

// 🔴🔴 (Arno, 29/11/2026, 10h53, point 5) « Validation : crée le contact dans l'annuaire du syndic (même fonction serveur que la fenêtre syndic,
// journalisée) ET le rattache à cette copropriété. Une seule base syndic. » La saisie est celle de la fenêtre syndic (titre, civilité, prénom, nom,
// téléphones et e-mails en listes libellées), lue par `lireContactSaisi` ; le contact est écrit par `insererContactSyndic` + `ecrireCoordonneesContact`
// (les fonctions de la fenêtre syndic). CE QU'IL Y AVAIT : un téléphone et un e-mail au plus, sans libellé, écrits ici par une requête à part.
// L'ancienne forme (`telephone`, `email` à plat) est toujours lue : elle devient une liste.

/** Le contact à créer : la saisie de la fenêtre syndic. */
export type NouveauContactSyndic = ContactSaisi;

const texte = (v: unknown, max = 200): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** La saisie reçue → le contact, ou le motif du refus. PUR. */
export function lireNouveauContact(brut: unknown): { ok: true; c: NouveauContactSyndic } | { ok: false; motif: string } {
  const b = (brut ?? {}) as Record<string, unknown>;
  const aPlat = !Array.isArray(b.coordonnees);
  // l'ancienne forme : un téléphone (complet) et un e-mail à plat
  const tel = aPlat ? texte(b.telephone, 40) : '';
  const mail = aPlat ? texte(b.email) : '';
  if (mail !== '' && !emailPlausible(mail)) return { ok: false, motif: `E-mail illisible : « ${mail} ».` };
  if (tel !== '' && !telephoneComplet(tel)) return { ok: false, motif: `Téléphone incomplet : « ${tel} ».` };
  const saisie = aPlat
    ? { ...b, coordonnees: [...(tel !== '' ? [{ sorte: 'telephone', libelle: '', valeur: tel }] : []), ...(mail !== '' ? [{ sorte: 'email', libelle: '', valeur: mail }] : [])] }
    : b;
  if (!contactNomme({ titre: texte(b.titre), prenom: texte(b.prenom), nom: texte(b.nom) })) return { ok: false, motif: 'Le contact doit avoir au moins un nom ou une fonction.' };
  const lu = lireContactSaisi({ ...saisie, id: null, parti: false, reintegre: false, tousImmeubles: false, immeubles: [] });
  if (lu === null) return { ok: false, motif: 'Le contact doit avoir au moins un nom ou une fonction.' };
  if (!lu.ok) return lu;
  return { ok: true, c: lu.contact };
}

export interface ContactExistant { prenom: string | null; nom: string | null; titre: string | null; telephones: string[]; emails: string[] }

/**
 * Le doublon dans l'annuaire du syndic (nom ou l'un des téléphones), en clair ; `null` : aucun. PUR.
 * 🔴 (Arno, 29/11/2026, 12h04, point 1) CE QU'IL Y AVAIT : le même E-MAIL refusait aussi, sans choix. Il ouvre désormais la fenêtre « déjà utilisée »
 * (`doublonsEmail`) : utiliser le contact existant, créer quand même, ou annuler.
 */
export function doublonDansLAnnuaire(c: Pick<NouveauContactSyndic, 'prenom' | 'nom' | 'coordonnees'>, existants: readonly ContactExistant[], syndic: string): string | null {
  const n = cleNom(c.prenom, c.nom);
  const tels = c.coordonnees.filter((k) => k.sorte === 'telephone').map((k) => cleTelephone(k.valeur));
  for (const x of existants) {
    const qui = [x.prenom, (x.nom ?? '').toLocaleUpperCase('fr-FR')].filter(Boolean).join(' ') || x.titre || 'un contact';
    const pourquoi = n !== '' && cleNom(x.prenom, x.nom) === n ? 'le même nom'
      : x.telephones.some((t) => tels.includes(cleTelephone(t))) ? 'le même téléphone' : null;
    if (pourquoi !== null) return `${qui} est déjà dans l’annuaire de ${syndic} (${pourquoi}) : rattachez-le depuis la recherche. Rien n’a été créé.`;
  }
  return null;
}

/**
 * ══ 🔴🔴 (Arno, 29/11/2026, 14h48, point 3) CRÉER UN CONTACT DANS L'ANNUAIRE D'UN SYNDIC — UNE SEULE FONCTION ═══════════════════════════════════════
 * « Même fonction serveur, une seule base » : la fiche copropriété, le détail du syndic « déjà connu » (fenêtre syndic de la Location) et « Nouveau bien »
 * / « Modifier le bien » créent un contact par ICI — l'annuaire verrouillé, le contrôle de doublon d'e-mail (13322138 : sans « Créer quand même », rien
 * n'est écrit), le refus d'un e-mail d'un AUTRE syndic, un nom ou un téléphone déjà dans l'annuaire, puis les fonctions de la fenêtre syndic
 * (`insererContactSyndic`, `ecrireCoordonneesContact`). Avec une copropriété : il y est rattaché et la ligne va au journal de la copropriété ; sans : la
 * ligne va au journal du syndic. Dans la transaction de l'appelant. Aucun mail.
 */
export type IssueCreationContact = { etat: 'ok'; id: number } | { etat: 'doublon_email'; syndic: string; doublons: DoublonEmail[]; motif: string } | { etat: 'refus'; motif: string };
export const ACTION_CONTACT_CREE_ANNUAIRE = 'syndic_contact_cree';
export async function creerContactSyndic(q: RequeteTx, o: { syndicId: number; syndicNom: string; coproId: number | string | null; ecran: string },
  c: NouveauContactSyndic, auteur: Auteur): Promise<IssueCreationContact> {
  // l'annuaire du syndic, verrouillé le temps du geste (deux créations simultanées du même contact : la seconde voit la première)
  await q('SELECT id FROM gestion_syndic WHERE id = $1 FOR UPDATE', [o.syndicId]);
  const { rows: existants } = await q<ContactExistant & { id: string; civilite: string | null; copros: string[] | null }>(
    `SELECT ct.id::text, ct.civilite, ct.prenom, ct.nom, ct.titre,
            coalesce(array(SELECT k.valeur FROM gestion_syndic_coordonnee k WHERE k.contact_id = ct.id AND k.retire_le IS NULL AND k.sorte = 'telephone' ORDER BY k.rang, k.id), '{}') AS telephones,
            coalesce(array(SELECT k.valeur FROM gestion_syndic_coordonnee k WHERE k.contact_id = ct.id AND k.retire_le IS NULL AND k.sorte = 'email' ORDER BY k.rang, k.id), '{}') AS emails,
            coalesce(array(SELECT c.libelle FROM gestion_syndic_contact_copropriete a JOIN gestion_copropriete c ON c.id = a.copropriete_id
                            WHERE a.contact_id = ct.id AND a.retire_le IS NULL ORDER BY c.libelle), '{}') AS copros
       FROM gestion_syndic_contact ct WHERE ct.syndic_id = $1 AND ct.retire_le IS NULL AND ct.parti_le IS NULL`, [o.syndicId]);
  // 🔴🔴 (Arno, 29/11/2026, 12h04, point 1) un e-mail déjà porté par un contact actif de CE syndic : sans « Créer quand même », RIEN n'est écrit et
  // l'écran ouvre la fenêtre (aussi quand deux personnes créent en même temps : l'annuaire est verrouillé ci-dessus)
  const doublons = doublonsEmail(c, existants.map((x): ContactPourDoublon => ({ id: Number(x.id), civilite: x.civilite, prenom: x.prenom, nom: x.nom, titre: x.titre,
    coordonnees: [...(x.telephones ?? []).map((v) => ({ sorte: 'telephone' as const, valeur: v })), ...(x.emails ?? []).map((v) => ({ sorte: 'email' as const, valeur: v }))],
    coproprietes: x.copros ?? [] })));
  const nonConfirmes = doublonsEmail(c, doublons.map((d) => d.existant), [], c.doublonsEmailAcceptes ?? []);
  if (nonConfirmes.length > 0) return { etat: 'doublon_email', syndic: o.syndicNom, doublons: nonConfirmes, motif: motifRefusDoublon(nonConfirmes, o.syndicNom) };
  const doublon = doublonDansLAnnuaire(c, existants, o.syndicNom);
  if (doublon !== null) return { etat: 'refus', motif: doublon };
  for (const k of c.coordonnees.filter((x) => x.sorte === 'email')) {
    const { rows: ailleurs } = await q<{ syndic: string }>(
      `SELECT s.nom AS syndic FROM gestion_syndic_coordonnee k JOIN gestion_syndic_contact ct ON ct.id = k.contact_id JOIN gestion_syndic s ON s.id = ct.syndic_id
        WHERE k.sorte = 'email' AND k.retire_le IS NULL AND ct.retire_le IS NULL AND ct.parti_le IS NULL AND lower(replace(k.valeur, ' ', '')) = $1
          AND ct.syndic_id <> $2 LIMIT 1`, [cleEmail(k.valeur), o.syndicId]); // (12h04, point 1) CE syndic : la fenêtre ci-dessus, pas ce refus
    if (ailleurs[0] !== undefined) return { etat: 'refus', motif: `L’e-mail ${k.valeur} appartient déjà à un contact du syndic ${ailleurs[0].syndic}. Rien n’a été créé.` };
  }
  // le rang : à la suite de l'annuaire du syndic
  const { rows: [r] } = await q<{ rang: number }>('SELECT coalesce(max(rang), -1) + 1 AS rang FROM gestion_syndic_contact WHERE syndic_id = $1', [o.syndicId]);
  // 🔴 (point 5) LES FONCTIONS DE LA FENÊTRE SYNDIC : le contact, puis ses coordonnées libellées
  const id = await insererContactSyndic(q, o.syndicId, c, Number(r?.rang ?? 0), auteur);
  await ecrireCoordonneesContact(q, id, c.coordonnees);
  const motif = doublons.length > 0 ? motifDoublonAccepte(doublons) : null;
  if (o.coproId !== null) {
    await q(`INSERT INTO gestion_syndic_contact_copropriete (contact_id, copropriete_id, affecte_par, affecte_par_libelle) VALUES ($1, $2, $3, $4)`,
      [id, o.coproId, auteur.id, auteur.libelle]);
    // 🔴 (point 1) la création confirmée malgré le doublon : la mention au journal
    await journaliserContactsSyndic(q, { coproId: o.coproId, syndicId: o.syndicId, nature: 'cree', contactIds: [id], ecran: o.ecran, motif }, auteur);
  } else {
    const qui = [c.civilite, c.prenom, (c.nom ?? '').toLocaleUpperCase('fr-FR')].filter((x) => (x ?? '').trim() !== '').join(' ') || c.titre || `n° ${id}`;
    await q(`INSERT INTO gestion_journal (entite, entite_id, action, valeur_apres, commentaire, auteur_id, auteur_libelle) VALUES ('annuaire', $1, $2, $3, $4, $5, $6)`,
      [o.syndicId, ACTION_CONTACT_CREE_ANNUAIRE, qui, `Contact ${qui} créé dans l’annuaire du syndic ${o.syndicNom} (depuis ${o.ecran})${motif !== null ? ` — ${motif}` : ''}`, auteur.id, auteur.libelle]);
  }
  return { etat: 'ok', id };
}

/** Le nom d'un syndic (pour les messages) ; `null` : il n'existe plus. */
export async function nomDuSyndic(q: RequeteTx | typeof query, syndicId: number): Promise<string | null> {
  const { rows } = await q<{ nom: string }>('SELECT nom FROM gestion_syndic WHERE id = $1 AND supprime_le IS NULL', [syndicId]);
  return rows[0]?.nom ?? null;
}

/** CRÉER le contact dans l'annuaire du syndic en cours ET le rattacher à la copropriété — tout ou rien, journalisé. Aucun mail. */
/**
 * 🔴🔴 (Arno, 29/11/2026, 18h20) le formulaire unique « Annuaire / créer / rattacher contact syndic » : « un contact créé depuis ce formulaire rejoint
 * l'annuaire du syndic et apparaît dans la liste, COCHÉ par défaut ; il est affecté à la copropriété à "Valider la sélection" » → `rattacher: false` :
 * créé dans l'annuaire du syndic SEULEMENT (journal du syndic), l'affectation viendra par `rattacherContactsSyndic`. Par défaut : créé ET rattaché.
 */
export async function creerEtRattacherContactSyndic(immeuble: string, brut: unknown, auteur: Auteur, o: { rattacher?: boolean } = {}): Promise<IssueContactsSyndic> {
  const lu = lireNouveauContact(brut);
  if (!lu.ok) return { etat: 'refus', motif: lu.motif };
  const c = lu.c;
  const rattacher = o.rattacher !== false;
  return withTransaction(async (q) => {
    const cs = await coproEtSyndic(q, immeuble, true);
    if (cs === null) return { etat: 'refus' as const, motif: 'Cette copropriété n’a pas de syndic : rattachez d’abord un syndic.' };
    // 🔴 (Arno, 29/11/2026, 14h48, point 3) LA fonction de création (la même pour tous les écrans), avec cette copropriété (ou sans, 18h20)
    const r = await creerContactSyndic(q, { syndicId: cs.syndicId, syndicNom: cs.syndicNom, coproId: rattacher ? cs.coproId : null, ecran: ECRAN }, c, auteur);
    if (r.etat !== 'ok') return r;
    return { etat: 'ok' as const, gestionnaires: await gestionnairesDe(q, cs.syndicId, cs.coproId), cree: r.id };
  });
}

// ══ 🔴 (Arno, 20/11/2026, point 3) CHANGEMENT OU RETRAIT DE SYNDIC : les contacts de l'ANCIEN syndic sont détachés de la copropriété ════════════════
// Leurs affectations FERMÉES (motif), une ligne de journal par contact détaché ; jamais supprimés de l'annuaire de leur syndic. La section repart vide
// pour le nouveau syndic (elle ne montre que les contacts du syndic EN COURS). UNE fonction, appelée par tous les chemins qui ferment un lien syndic
// (fiche copropriété : changement, regroupement ; fiche syndic : reprise par un autre syndic, retrait de la résidence, suppression du syndic).

export async function detacherContactsDeLAncienSyndic(q: RequeteTx, g: { syndicId: number; coproId?: string | number | null; motif: string; ecran: string },
  auteur: Auteur): Promise<void> {
  const parCopro = g.coproId !== undefined && g.coproId !== null;
  const { rows } = await q<{ contact_id: string; copropriete_id: string }>(
    parCopro
      ? `UPDATE gestion_syndic_contact_copropriete a SET retire_le = now(), retire_par_libelle = $3, retire_motif = $4
           FROM gestion_syndic_contact c
          WHERE a.contact_id = c.id AND c.syndic_id = $1 AND a.copropriete_id = $2 AND a.retire_le IS NULL
          RETURNING a.contact_id::text, a.copropriete_id::text`
      : `UPDATE gestion_syndic_contact_copropriete a SET retire_le = now(), retire_par_libelle = $2, retire_motif = $3
           FROM gestion_syndic_contact c WHERE a.contact_id = c.id AND c.syndic_id = $1 AND a.retire_le IS NULL
          RETURNING a.contact_id::text, a.copropriete_id::text`,
    parCopro ? [g.syndicId, g.coproId, auteur.libelle, g.motif] : [g.syndicId, auteur.libelle, g.motif]);
  const copros = new Map<string, number[]>();
  for (const r of rows ?? []) copros.set(r.copropriete_id, [...(copros.get(r.copropriete_id) ?? []), Number(r.contact_id)]);
  for (const [coproId, contactIds] of copros) {
    await journaliserContactsSyndic(q, { coproId, syndicId: g.syndicId, nature: 'detache', contactIds, ecran: g.ecran, motif: g.motif }, auteur);
  }
}
