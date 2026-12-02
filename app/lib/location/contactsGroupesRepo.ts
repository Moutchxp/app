import { query } from '../db/client';
import { conditionCoordonneeVivante } from '../gestion/coordonneeVivante';
import { formaterTelephone } from '../gestion/telephoneAffichage';
import { colonneExisteMemo } from './sondeLocation';
import type { ContactsSortie, PersonneContact } from './vingtPourcent';

/**
 * ══ LES COORDONNÉES « LOCATAIRE / PROPRIÉTAIRE(S) », PARTAGÉES PAR « 20 % À RESTITUER » ET LE SUIVI DES ENTRETIENS (Arno, 01/12/2026, 14h59) ══════════
 * Sorties de `vingtPourcentRepo.ts` sans changer d'une ligne, pour que les commandes de recette (qui lisent le suivi des entretiens) n'atteignent aucun
 * module `server-only` (la lecture Gmail du 20 % en est un). LECTURE SEULE.
 */
/**
 * 🔴 (Arno, 25/11/2026, 22h06) le NOM de famille d'une fiche : `nom` quand le prénom est à part ; sinon (fiche « NOM Prénom » d'un seul tenant, le cas
 * courant) les mots ÉCRITS EN MAJUSCULES ; `null` si rien de sûr. PUR.
 */
export function nomDeFamille(prenom: string | null, nom: string | null): string | null {
  const n = (nom ?? '').trim();
  if (n === '') return null;
  if (prenom !== null) return n;
  const majuscules = n.split(/\s+/).filter((m) => /\p{L}/u.test(m) && m === m.toLocaleUpperCase('fr-FR') && m !== m.toLocaleLowerCase('fr-FR'));
  return majuscules.length > 0 ? majuscules.join(' ') : null;
}

/**
 * ══ 🔴🔴 (Arno, 02/12/2026, 01h16) « je ne vois aucune coordonnée des locataires lorsque je déplie les détails pour le suivi PNO » ══════════════════════
 * LES LOCATAIRES EN PLACE de chaque bien (l'occupation sans sortie, non retirée : le même critère que le suivi des entretiens), dans l'ordre de leur nom. Une
 * ligne adressée au PROPRIÉTAIRE (Assurance PNO, Taxe foncière, un bien vacant des Entretiens) n'en portait aucun : sa colonne LOCATAIRE disait « — » même
 * quand le bien était loué. Un bien absent de la carte : aucun locataire en place (vacant). LECTURE SEULE.
 */
export async function locatairesEnPlaceDesLots(lots: readonly number[]): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  if (lots.length === 0) return out;
  const { rows } = await query<{ lot: string; loc: string }>(
    `SELECT o.lot_id::text AS lot, l.id::text AS loc FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire l ON l.id = o.locataire_id
      WHERE o.lot_id = ANY($1::bigint[]) AND o.sortie IS NULL AND o.absent_le IS NULL ORDER BY o.lot_id, l.nom_normalise, l.id`, [[...new Set(lots)]]);
  for (const r of rows) { const k = Number(r.lot); const v = out.get(k) ?? []; if (!v.includes(Number(r.loc))) v.push(Number(r.loc)); out.set(k, v); }
  return out;
}

/**
 * 🔴 (Arno, 01/12/2026, 14h59) LES COORDONNÉES « LOCATAIRE / PROPRIÉTAIRE(S) » D'UN GROUPE (des locataires, leur bien) : la construction du 20 %, PARTAGÉE
 * (une sortie du 20 %, une ligne du suivi des entretiens) — sans copie. Locataires dans l'ordre de leur nom ; propriétaires du bien (indivision comprise) ;
 * tous leurs téléphones et e-mails encore valables. LECTURE SEULE.
 */
export async function contactsDesGroupes<K>(groupes: readonly { cle: K; lotId: number; locataireIds: readonly number[]; vacant?: boolean }[]): Promise<Map<K, ContactsSortie>> {
  const out = new Map<K, ContactsSortie>();
  if (groupes.length === 0) return out;
  const lots = [...new Set(groupes.map((x) => x.lotId))];
  const { rows: locs } = await query<{ id: string; nom: string | null; prenom: string | null; civilite: string | null; adresse: string | null }>(
    `SELECT l.id::text, l.nom, nullif(btrim(l.prenom), '') AS prenom, nullif(btrim(l.civilite), '') AS civilite,
            nullif(concat_ws(', ', nullif(btrim(l.adresse), ''), nullif(concat_ws(' ', nullif(btrim(l.code_postal), ''), nullif(btrim(l.commune), '')), '')), '') AS adresse
       FROM gestion_annuaire_locataire l
      WHERE l.id = ANY($1::bigint[]) ORDER BY l.nom_normalise, l.id`, [[...new Set(groupes.flatMap((g) => g.locataireIds))]]);
  const avecIndivision = await colonneExisteMemo('gestion_annuaire_lot_proprietaire', 'proprietaire_id');
  const { rows: pros } = await query<{ lot: string; id: string; nom: string | null; prenom: string | null; complet: string | null; civilite: string | null; adresse: string | null }>(
    `SELECT x.lot::text, p.id::text, p.nom, nullif(btrim(p.prenom), '') AS prenom, p.nom_complet AS complet, nullif(btrim(p.civilite), '') AS civilite,
            nullif(concat_ws(', ', nullif(btrim(p.adresse), ''), nullif(concat_ws(' ', nullif(btrim(p.code_postal), ''), nullif(btrim(p.commune), '')), '')), '') AS adresse
       FROM (SELECT id AS lot, proprietaire_id AS pid, 0 AS rang FROM gestion_annuaire_lot WHERE id = ANY($1::bigint[]) AND proprietaire_id IS NOT NULL
             ${avecIndivision ? 'UNION SELECT lot_id, proprietaire_id, 1 FROM gestion_annuaire_lot_proprietaire WHERE lot_id = ANY($1::bigint[]) AND jusqu_a IS NULL' : ''}) x
       JOIN gestion_annuaire_proprietaire p ON p.id = x.pid
      ORDER BY x.lot, x.rang, p.id`, [lots]);
  const vivante = await conditionCoordonneeVivante('c');
  const { rows: co } = await query<{ sujet: string; sujet_id: string; sorte: string; valeur: string | null; brute: string | null }>(
    `SELECT c.sujet, c.sujet_id::text, c.sorte, c.valeur, c.valeur_brute AS brute FROM gestion_annuaire_contact c
      WHERE ((c.sujet = 'locataire' AND c.sujet_id = ANY($1::bigint[])) OR (c.sujet = 'proprietaire' AND c.sujet_id = ANY($2::bigint[])))
        AND c.sorte IN ('telephone', 'email') AND c.absent_le IS NULL${vivante} ORDER BY c.rang, c.id`,
    [[...new Set(locs.map((x) => Number(x.id)))], [...new Set(pros.map((x) => Number(x.id)))]]);
  const premier = (sujet: string, id: string, sorte: string) => co.find((c) => c.sujet === sujet && c.sujet_id === id && c.sorte === sorte && ((c.brute ?? c.valeur ?? '').trim() !== ''));
  const personne = (sujet: 'locataire' | 'proprietaire', id: string, nom: string, civilite: string | null = null, famille: string | null = null, adresse: string | null = null,
    separes: { prenom: string | null; nom: string | null } = { prenom: null, nom: null }): PersonneContact => {
    const e = premier(sujet, id, 'email'); const t = premier(sujet, id, 'telephone');
    // 🔴🔴 (Arno, 27/11/2026, 22h17) « le ou les téléphones » : TOUS, dans l'ordre de la fiche
    const telephones = co.filter((c) => c.sujet === sujet && c.sujet_id === id && c.sorte === 'telephone' && (c.brute ?? c.valeur ?? '').trim() !== '')
      .map((c) => ({ affiche: formaterTelephone(c.valeur, c.brute), lien: `tel:${(c.valeur ?? c.brute ?? '').replace(/[^\d+]/g, '')}` })).filter((x) => x.affiche !== '');
    const affiche = t === undefined ? '' : formaterTelephone(t.valeur, t.brute);
    // 🔴 (Arno, 25/11/2026) « Envoyer un mail » : TOUTES les adresses encore valables (le contrôle « un mail par locataire » les reconnaît toutes)
    const emails = [...new Set(co.filter((c) => c.sujet === sujet && c.sujet_id === id && c.sorte === 'email').map((c) => (c.brute ?? c.valeur ?? '').trim()).filter((x) => x !== ''))];
    // 🔴 (Arno, 25/11/2026) « civilité Prénom NOM » pour le mail au syndic : seulement une civilité de PERSONNE (M., Mme, Mlle, M. et Mme)
    const civ = civilite !== null && /^(M\.|Mme|Mlle|M\. et Mme|Mme et M\.)$/.test(civilite) ? civilite : null;
    return { nom, ...(sujet === 'proprietaire' ? { nomCivil: civ !== null && nom !== '—' ? `${civ} ${nom}` : nom } : {}), civilite: civ, nomFamille: famille, adresse, emails, email: e === undefined ? null : (e.brute ?? e.valeur ?? '').trim(),
      telephone: t === undefined || affiche === '' ? null : { affiche, lien: `tel:${(t.valeur ?? t.brute ?? '').replace(/[^\d+]/g, '')}` },
      prenom: separes.prenom, nomSepare: (separes.nom ?? '').trim() || null, telephones };
  };
  const nomDe = (prenom: string | null, nom: string | null, complet?: string | null): string =>
    (prenom !== null && (nom ?? '').trim() !== '' ? `${prenom} ${(nom ?? '').trim()}` : (complet ?? nom ?? '').trim()) || '—';
  for (const g of groupes) {
    out.set(g.cle, {
      locataires: locs.filter((l) => g.locataireIds.includes(Number(l.id))).map((l) => personne('locataire', l.id, nomDe(l.prenom, l.nom), l.civilite, nomDeFamille(l.prenom, l.nom), l.adresse, { prenom: l.prenom, nom: l.nom })),
      proprietaires: pros.filter((p) => Number(p.lot) === g.lotId).map((p) => personne('proprietaire', p.id, nomDe(p.prenom, p.nom, p.complet), p.civilite, nomDeFamille(p.prenom, p.nom), p.adresse, { prenom: p.prenom, nom: p.nom })),
      ...(g.vacant === true ? { vacant: true as const } : {}),
    });
  }
  return out;
}
