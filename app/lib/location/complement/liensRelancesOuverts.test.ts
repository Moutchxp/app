import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fonctionsPubliques } from './publicRepo';

/**
 * ══ 🔴🔴 LES LIENS DES MAILS PRÉCÉDENTS RESTENT OUVERTS ; LA PREMIÈRE RÉPONSE LES FERME TOUS (Arno, 17/12/2026) ═══════════════════════════════════════════════
 * Arno : « il faudrait le rendre inopérant à partir du moment où il a été utilisé » — à une relance (ou « Redemander »), les liens des mails précédents RESTENT
 * OUVERTS, plus de page « lien remplacé » ; la première réponse du propriétaire, par n'importe lequel de ses liens, les ferme tous. Migration 575 : un lien déjà
 * « remplacé » est tenu pour ouvert tant qu'aucune réponse n'est arrivée depuis (aucune ligne réécrite) ; une seule réponse par demande (la demande verrouillée
 * d'abord). En base réelle (transaction annulée) : `liensRelancesOuverts.itest.ts`.
 */
const RACINE = process.cwd();
const migrations = readdirSync(path.join(RACINE, 'db/migrations')).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
/** La DERNIÈRE définition d'une fonction : le fichier et le corps (de CREATE OR REPLACE à la fin du corps). */
function derniere(nom: string): { fichier: string; corps: string } {
  const fichier = [...migrations].reverse().find((f) => readFileSync(path.join(RACINE, 'db/migrations', f), 'utf8').includes(`CREATE OR REPLACE FUNCTION ${nom}(`))!;
  const sql = readFileSync(path.join(RACINE, 'db/migrations', fichier), 'utf8');
  const debut = sql.indexOf(`CREATE OR REPLACE FUNCTION ${nom}(`);
  const fin = sql.indexOf('$$;', sql.indexOf('$$', debut) + 2);
  return { fichier, corps: sql.slice(debut, fin).replace(/\s+/g, ' ') };
}

describe('🔴🔴 une relance ne ferme plus aucun lien', () => {
  it('aucun code de l’application n’écrit plus « remplace » sur un lien (la relance, « Redemander », le suivi)', () => {
    for (const f of ['traitementRepo.ts', 'suiviRepo.ts', 'demandeRepo.ts', 'validationRepo.ts']) {
      const source = readFileSync(path.join(RACINE, 'app/lib/location/complement', f), 'utf8');
      expect(source, f).not.toMatch(/ferme_motif\s*=\s*'remplace'/);
    }
  });
});

describe('🔴🔴 la base (575) : la règle d’un lien ouvert, en un seul endroit', () => {
  it('la règle : un lien non fermé, ou « remplacé » par une relance sans réponse arrivée depuis', () => {
    const r = derniere('complement_public_lien_ouvert');
    expect(Number(r.fichier.slice(0, 3))).toBeGreaterThanOrEqual(575);
    expect(r.corps).toContain('SELECT p_ferme_le IS NULL OR (p_ferme_motif = \'remplace\' AND NOT EXISTS (SELECT 1 FROM public.location_complement_reponse r');
    expect(r.corps).toContain("r.sorte = 'reponse' AND r.recu_le > p_ferme_le");
    // interne : PUBLIC n'y a pas accès, et le rôle public ne l'appelle jamais directement
    const sql = readFileSync(path.join(RACINE, 'db/migrations', r.fichier), 'utf8');
    expect(sql).toContain('REVOKE ALL ON FUNCTION complement_public_lien_ouvert(timestamptz, text, bigint) FROM PUBLIC;');
    expect(sql).not.toMatch(/GRANT EXECUTE ON FUNCTION complement_public_lien_ouvert/);
  });
  it('les six fonctions qui disent « ce lien sert-il ? » appellent la règle — plus jamais « ferme_le IS NULL » seul', () => {
    for (const nom of ['complement_public_lire', 'complement_public_deposer', 'complement_public_deposer_pieces', 'complement_public_manquants',
      'complement_public_valeurs', 'complement_public_bien']) {
      const d = derniere(nom);
      expect(Number(d.fichier.slice(0, 3)), `${nom} : ${d.fichier}`).toBeGreaterThanOrEqual(575);
      expect(d.corps, nom).toContain('public.complement_public_lien_ouvert(j.ferme_le, j.ferme_motif, j.demande_id)');
      expect(d.corps, nom).not.toMatch(/IF j\.ferme_le IS NULL AND|OR j\.ferme_le IS NOT NULL/);
    }
  });
  it('l’état d’un lien ne dit plus jamais « remplacé » : un lien remplacé d’avant est ouvert, ou « déjà reçu » (à la date de la réponse arrivée depuis), ou « close »', () => {
    const s = derniere('complement_public_statut').corps;
    expect(s).not.toMatch(/THEN 'remplace'/);
    expect(s).toContain("IF j.ferme_le IS NOT NULL AND j.ferme_motif IS DISTINCT FROM 'remplace' THEN");
    expect(s).toContain("SELECT min(r.recu_le) INTO v_recu FROM public.location_complement_reponse r WHERE r.demande_id = j.demande_id AND r.sorte = 'reponse' AND r.recu_le > j.ferme_le;");
  });
  it('une seule réponse par demande, quel que soit le lien : le dépôt verrouille la DEMANDE d’abord, puis relit le lien à jour', () => {
    for (const nom of ['complement_public_deposer', 'complement_public_deposer_pieces']) {
      const c = derniere(nom).corps;
      const verrouDemande = c.indexOf('SELECT * INTO d FROM public.location_complement_demande WHERE id = j.demande_id FOR UPDATE;');
      const relectureLien = c.indexOf('SELECT * INTO j FROM public.location_complement_jeton WHERE id = j.id FOR UPDATE;');
      expect(verrouDemande, nom).toBeGreaterThan(0);
      expect(relectureLien, nom).toBeGreaterThan(verrouDemande);
      // la première lecture du lien ne le verrouille plus (le verrou se prend APRÈS celui de la demande : l'ordre des gestes de l'agence)
      expect(c, nom).toContain('SELECT * INTO j FROM public.location_complement_jeton WHERE empreinte = p_empreinte;');
      // la réponse ferme toujours tous les liens encore ouverts de la demande
      expect(c, nom).toMatch(/UPDATE public\.location_complement_jeton SET ferme_le = now\(\), ferme_motif = 'reponse' WHERE demande_id = j\.demande_id AND ferme_le IS NULL;/);
    }
  });
});

describe('🔴🔴 la page : plus de lien « remplacé »', () => {
  it('une base d’avant la 575 qui dirait encore « remplace » : l’état est lu « invalide » — la page neutre, jamais la page d’avant', async () => {
    const statut = fonctionsPubliques(() => async () => ({ rows: [{ etat: 'remplace', recu_le: new Date('2026-12-17T11:10:00Z') }] })).statut;
    expect((await statut(Buffer.alloc(32), null)).etat).toBe('invalide');
  });
  it('ni la page « lien remplacé », ni son message, ni son échec d’envoi n’existent plus dans le code de la page', () => {
    for (const f of ['rendu.ts', 'pagePublique.ts', 'publicRepo.ts', 'echecsEnvoi.ts']) {
      const source = readFileSync(path.join(RACINE, 'app/lib/location/complement', f), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
      expect(source, f).not.toMatch(/pageLienRemplace|MESSAGE_LIEN_REMPLACE|'echec_remplace'|'remplace'/);
    }
  });
});
