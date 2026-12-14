/**
 * 🔴🔴 (Arno, 15/12/2026) LES COORDONNÉES DE LA GESTION MONTRÉES AU PROPRIÉTAIRE — l'accès aux données (connexion normale, administrateurs seulement par la
 * route des paramètres Location). Table de la 561, en AJOUT SEUL : chaque enregistrement est gardé (date, auteur) — c'est le journal — et le dernier vaut.
 * La page publique ne lit pas cette table : elle passe par `complement_public_contact()` (rôle public).
 */
import { query } from '../../db/client';
import type { Auteur } from '../../gestion/gestes';
import { chargerConfigGestion } from '../../gestion/config';
import { verifierContactGestion } from './contactGestion';

export interface ContactGestionLu {
  telephone: string | null; email: string | null;
  /** l'adresse montrée quand aucun e-mail n'est réglé : celle de la gestion (gestion_config) */
  emailParDefaut: string | null;
  saisi: { le: string; par: string } | null;
  /** la 561 est appliquée (la table existe) */
  disponible: boolean;
}

const disponible = async (): Promise<boolean> =>
  (await query<{ ok: boolean }>(`SELECT to_regclass('public.location_complement_contact') IS NOT NULL AS ok`)).rows[0]?.ok === true;

export async function lireContactGestion(): Promise<ContactGestionLu> {
  const defaut = (await chargerConfigGestion().catch(() => null))?.adresseGestion ?? null;
  if (!(await disponible())) return { telephone: null, email: null, emailParDefaut: defaut, saisi: null, disponible: false };
  const { rows } = await query<{ telephone: string | null; email: string | null; le: string; par: string }>(
    `SELECT telephone, email, pose_le::text AS le, pose_par AS par FROM location_complement_contact ORDER BY id DESC LIMIT 1`);
  const r = rows[0];
  return { telephone: r?.telephone ?? null, email: r?.email ?? null, emailParDefaut: defaut, saisi: r === undefined ? null : { le: r.le, par: r.par }, disponible: true };
}

export async function enregistrerContactGestion(brut: Record<string, unknown>, auteur: Auteur): Promise<{ etat: 'ok' } | { etat: 'refus'; motif: string } | { etat: 'sans_schema' }> {
  if (!(await disponible())) return { etat: 'sans_schema' };
  const v = verifierContactGestion({ telephone: brut.telephone, email: brut.email });
  if (!v.ok) return { etat: 'refus', motif: v.motif };
  const par = (auteur.libelle ?? '').trim() || 'administrateur';
  await query(`INSERT INTO location_complement_contact (telephone, email, pose_par) VALUES ($1, $2, $3)`, [v.telephone, v.email, par.slice(0, 200)]);
  return { etat: 'ok' };
}
