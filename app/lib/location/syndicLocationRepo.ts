import { query, withTransaction } from '../db/client';
import { creerContactSyndic, lireNouveauContact, nomDuSyndic } from '../gestion/contactsSyndicCoproRepo';
import { normaliserTexte } from '../gestion/annuaire';
import { affecterContact, rattacherBienAuSyndic, syndicsConnusPourAdresse } from '../gestion/doublonSyndicRepo';
import { enregistrerSyndic, ficheSyndic } from '../gestion/syndicRepo';
import { cleImmeuble, validerSyndic, versFormulaire, versSaisie, type ImmeubleSaisi } from '../gestion/syndics';
import type { Auteur } from '../gestion/gestes';
import type { NouveauContactSyndic, SyndicDuBien, SyndicSuggere } from './syndicLocation';
export type { NouveauContactSyndic, SyndicDuBien, SyndicSuggere } from './syndicLocation';

/**
 * 🔴🔴 (Arno, 14/12/2026, (D)) LE SYNDIC DE LA COPROPRIÉTÉ DU BIEN — celui que montre la fiche du bien (le bouton « Syndic » de la Gestion) : la
 * copropriété de l'immeuble du bien (son « Immeuble », sinon son adresse ; une adresse secondaire comprise), puis son syndic EN COURS. `null` : pas de
 * copropriété, ou pas de syndic. LECTURE SEULE. « Modifier le bien » l'affiche quand le bien ne porte pas de syndic lui-même (une seule source avec la
 * fiche) ; il ne l'écrit JAMAIS sur le bien sans un choix de l'utilisateur.
 */
export async function syndicDeLaCoproprieteDuLot(lotId: number): Promise<{ id: number; nom: string; ville: string | null } | null> {
  const { contexteAgDuLot } = await import('./agCoproprieteRepo');
  const c = await contexteAgDuLot(lotId).catch(() => null);
  if (c === null || c.copropriete === null) return null;
  const { rows } = await query<{ id: string; nom: string; ville: string | null }>(
    `SELECT s.id::text, s.nom, nullif(btrim(s.ville), '') AS ville FROM gestion_copropriete_syndic cs JOIN gestion_syndic s ON s.id = cs.syndic_id
      WHERE cs.copropriete_id = $1 AND cs.fin IS NULL ORDER BY cs.id DESC LIMIT 1`, [c.copropriete.id]);
  return rows[0] === undefined ? null : { id: Number(rows[0].id), nom: rows[0].nom, ville: rows[0].ville };
}

/**
 * ══ 🔴🔴 TUILE LOCATION — LE SYNDIC DU BIEN, PAR LES FONCTIONS DE LA GESTION (Arno, 17/10/2026). IMPUR (base). ═════════
 *
 * « Réutilise les composants et fonctions syndic de la Gestion ; aucune nouvelle notion si elle existe déjà. » (Arno)
 *   · la SUGGESTION « Syndic déjà connu pour cette adresse » : `syndicsConnusPourAdresse` de la Gestion (un autre bien du
 *     portefeuille à la même adresse, une adresse de la même copropriété), complétée par le syndic déclaré sur un bien de
 *     la Location à la même adresse. LECTURE SEULE — jamais de rattachement sans clic ;
 *   · le RATTACHEMENT, une fois le bien créé : `rattacherBienAuSyndic` (le syndic reçoit l'immeuble du bien comme
 *     copropriété, par la porte unique `enregistrerSyndic`), puis `affecterContact` pour chaque contact du cabinet
 *     désigné pour ce bien, puis l'ajout des NOUVEAUX contacts à l'annuaire interne du syndic (même porte unique) ;
 *   · la création d'un syndic se fait dans la modale de la Gestion (`FicheSyndic`), qui écrit dans son annuaire.
 * Le lien bien ↔ syndic de la Gestion passe par l'« Immeuble » du bien : un bien créé dans la Location le reçoit (son
 * adresse), ce qui le relie à la copropriété du syndic exactement comme un bien importé.
 */

export async function syndicsPourAdresse(adresse: ImmeubleSaisi): Promise<SyndicSuggere[]> {
  if (adresse.libelle.trim() === '') return [];
  const connus = await syndicsConnusPourAdresse(adresse, { parcelle: false }).catch(() => []);
  const vus = new Map<number, SyndicSuggere>();
  for (const c of connus) {
    if (!vus.has(c.syndic.id)) {
      vus.set(c.syndic.id, { id: c.syndic.id, nom: c.syndic.nom, ville: c.syndic.ville, motif: c.biens.length > 0 ? 'un autre bien du portefeuille à cette adresse' : 'une copropriété à cette adresse' });
    }
  }
  // Un bien de la LOCATION à la même adresse, avec un syndic déclaré (colonne 374), compte aussi.
  const cle = normaliserTexte([adresse.libelle, adresse.commune].filter((x) => x).join(' '));
  try {
    const { rows } = await query<{ id: string; nom: string; ville: string | null }>(
      `SELECT DISTINCT s.id::text, s.nom, s.ville FROM gestion_annuaire_lot lo JOIN gestion_syndic s ON s.id = lo.syndic_id AND s.supprime_le IS NULL
        WHERE lo.adresse_normalisee = $1 AND lo.gestion_fin IS NULL AND lo.absent_le IS NULL`, [cle]);
    for (const r of rows) {
      const id = Number(r.id);
      if (!vus.has(id)) vus.set(id, { id, nom: r.nom, ville: r.ville, motif: 'un autre bien du portefeuille à cette adresse' });
    }
  } catch { /* sans la colonne 374 : la voie de la Gestion suffit */ }
  return [...vus.values()];
}


const texte = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Vérifie la saisie des nouveaux contacts AVANT toute écriture : un nom, et un téléphone ou un e-mail. */
export function refusNouveauxContacts(l: readonly NouveauContactSyndic[]): string | null {
  for (const [i, c] of l.entries()) {
    // 🔴 (Arno, 29/11/2026, 14h48, point 3) la saisie du composant de la fiche syndic : la lecture de la fiche syndic (nom ou titre, téléphones complets…)
    if (c.saisie !== undefined) { const lu = lireNouveauContact(c.saisie); if (!lu.ok) return `Contact du syndic ${i + 1} : ${lu.motif}`; continue; }
    if (texte(c.nom, 200) === '') return `Contact du syndic ${i + 1} : le nom est obligatoire.`;
    if (texte(c.email, 200) === '' && texte(c.telephone, 40) === '') return `Contact du syndic ${i + 1} : un téléphone ou un e-mail.`;
  }
  return null;
}

/** Après la création du bien : rattache le syndic par l'immeuble du bien, désigne ses contacts, enrichit son annuaire. */
export async function rattacherSyndicAuBien(lotId: number, s: SyndicDuBien, adresse: ImmeubleSaisi, auteur: Auteur,
  /** 🔴 (20/11/2026, journal des syndics) l'écran d'origine */
  ecran = 'la tuile Location'):
  Promise<{ ok: true } | { ok: false; motif: string }> {
  const r = await rattacherBienAuSyndic(s.id, adresse, null, auteur, lotId, [], ecran);
  if (!r.ok) return r;
  await query('UPDATE gestion_annuaire_lot SET syndic_id = $2 WHERE id = $1', [lotId, s.id]).catch(() => undefined);
  const fiche = await ficheSyndic(s.id);
  if (fiche === null) return { ok: false, motif: 'Ce syndic n’existe plus.' };
  const cle = cleImmeuble(adresse.libelle);
  const copro = fiche.coproprietes.find((c) => c.cle === cle || (c.adresses ?? []).some((a) => cleImmeuble(a.libelle) === cle || a.cle === cle));
  const coproCle = copro?.cle ?? cle;
  for (const contactId of [...new Set(s.contactsIds ?? [])]) {
    const a = await affecterContact(s.id, contactId, coproCle, auteur);
    if (!a.ok) return a;
  }
  const nouveaux = s.nouveauxContacts ?? [];
  if (nouveaux.length > 0) {
    const e = await enregistrerNouveauxContacts(s.id, nouveaux, [coproCle], auteur, { coproId: copro?.id ?? null, ecran });
    if (!e.ok) return e;
    // une copropriété pas (encore) au portefeuille du syndic : l'affectation par sa clé, comme pour les contacts désignés
    if (copro === undefined) for (const id of e.ids) { const a = await affecterContact(s.id, id, coproCle, auteur); if (!a.ok) return a; }
  }
  return { ok: true };
}

/** Ajoute des contacts à l'annuaire interne d'un syndic, par la porte unique de la Gestion (`enregistrerSyndic`). */
async function enregistrerNouveauxContacts(syndicId: number, nouveaux: readonly NouveauContactSyndic[], immeubles: string[], auteur: Auteur,
  /** 🔴 (14h48, point 3) la copropriété où le rattacher (et son journal) ; l'écran, pour le journal */
  ou: { coproId: number | null; ecran: string } = { coproId: null, ecran: 'la tuile Location' }):
  Promise<{ ok: true; ids: number[] } | { ok: false; motif: string; doublonEmail?: { syndic: string; doublons: unknown[] } }> {
  // 🔴🔴 (Arno, 29/11/2026, 14h48, point 3) LA fonction de création de la fiche copropriété et de la fiche syndic (`creerContactSyndic`) : le contrôle de
  // doublon d'e-mail (13322138), l'annuaire verrouillé, les fonctions d'écriture de la fenêtre syndic. CE QU'IL Y AVAIT : la saisie à plat (un téléphone,
  // un e-mail) ajoutée à la fiche entière et réécrite par `enregistrerSyndic`, doublons d'office confirmés.
  if (nouveaux.every((c) => c.saisie !== undefined)) {
    const syndicNom = await nomDuSyndic(query, syndicId);
    if (syndicNom === null) return { ok: false, motif: 'Ce syndic n’existe plus.' };
    const ids: number[] = [];
    for (const c of nouveaux) {
      const lu = lireNouveauContact(c.saisie);
      if (!lu.ok) return { ok: false, motif: lu.motif };
      const r = await withTransaction((q) => creerContactSyndic(q, { syndicId, syndicNom, coproId: ou.coproId, ecran: ou.ecran }, lu.c, auteur));
      if (r.etat === 'doublon_email') return { ok: false, motif: r.motif, doublonEmail: { syndic: r.syndic, doublons: r.doublons } };
      if (r.etat === 'refus') return { ok: false, motif: r.motif };
      ids.push(r.id);
    }
    return { ok: true, ids };
  }
  const relue = await ficheSyndic(syndicId);
  if (relue === null) return { ok: false, motif: 'Ce syndic n’existe plus.' };
  const avant = new Set(relue.contacts.map((c) => c.id));
  const saisie = versSaisie(versFormulaire(relue));
  for (const c of nouveaux) {
    saisie.contacts.push({
      id: null, titre: texte(c.fonction, 120), prenom: texte(c.prenom, 120), nom: texte(c.nom, 200),
      civilite: c.civilite === 'M.' || c.civilite === 'Mme' ? c.civilite : null, tousImmeubles: false, immeubles,
      coordonnees: [
        ...(texte(c.telephone, 40) !== '' ? [{ id: null, sorte: 'telephone' as const, libelle: 'Téléphone', valeur: texte(c.telephone, 40).replace(/[^\d+]/g, '') }] : []),
        ...(texte(c.email, 200) !== '' ? [{ id: null, sorte: 'email' as const, libelle: 'E-mail', valeur: texte(c.email, 200) }] : []),
      ],
    });
  }
  const v = validerSyndic(JSON.parse(JSON.stringify({ ...saisie, confirmeDoublons: true })));
  if (!v.ok) return { ok: false, motif: v.motif };
  const e = await enregistrerSyndic(syndicId, v.syndic, auteur);
  if (!e.ok) return { ok: false, motif: e.motif };
  const apres = await ficheSyndic(syndicId);
  return { ok: true, ids: (apres?.contacts ?? []).map((c) => c.id).filter((id) => !avant.has(id)) };
}

/**
 * « + Ajouter un contact » dans la modale du syndic (Arno, 18/10/2026) : le contact rejoint l'annuaire interne du syndic de
 * la Gestion (visible ensuite dans la Gestion), sans copropriété : il se désigne ensuite pour le bien, dans le formulaire.
 */
export async function ajouterContactSyndic(syndicId: number, c: NouveauContactSyndic, auteur: Auteur):
  Promise<{ etat: 'ok'; data: { contactId: number | null } } | { etat: 'refus'; motif: string } | { etat: 'doublon_email'; motif: string; syndic: string; doublons: unknown[] }> {
  // 🔴 (Arno, 29/11/2026, 14h48, point 3) la saisie du composant de la fiche syndic : LA fonction de création (doublon d'e-mail → la fenêtre de l'écran)
  if (c.saisie !== undefined) {
    const e = await enregistrerNouveauxContacts(syndicId, [c], [], auteur, { coproId: null, ecran: 'la fenêtre du syndic (Location, détail du syndic déjà connu)' });
    if (!e.ok) return e.doublonEmail !== undefined ? { etat: 'doublon_email', motif: e.motif, ...e.doublonEmail } : { etat: 'refus', motif: e.motif };
    return { etat: 'ok', data: { contactId: e.ids[0] ?? null } };
  }
  const refus = refusNouveauxContacts([c]);
  if (refus !== null) { const m = refus.replace(/^Contact du syndic 1 : /, ''); return { etat: 'refus', motif: m.charAt(0).toUpperCase() + m.slice(1) }; }
  const e = await enregistrerNouveauxContacts(syndicId, [c], [], auteur);
  if (!e.ok) return { etat: 'refus', motif: e.motif };
  return { etat: 'ok', data: { contactId: e.ids[0] ?? null } };
}
