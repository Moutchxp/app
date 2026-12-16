import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query } from '../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../db/essaiAnnule';
import { entreesAg } from './agCoproprieteRepo';
import { lireArrete } from './arreteComptesRepo';
import { derniereEtProchaine } from './vingtDates';
import { biensGeresDesCoproprietes, enregistrerDateVingt } from './vingtDatesRepo';
import { creerBienComplet, creerProprietaires } from './creationBienRepo';
import { cleImmeuble } from '../gestion/syndics';

/**
 * ══ 🔴🔴 (Arno, 16/12/2026, 15h48) LES TROIS DATES DU CADRE D'UNE LIGNE DU 20 %, SUR LE VRAI SCHÉMA — TRANSACTION ANNULÉE ═══════════════════════════════
 * « l'ensemble des informations saisies viennent directement enrichir la base de données de la fiche copropriété liée au locataire et donc au bien. »
 * Une copropriété d'essai « _TEST VINGT DATES » : la clôture (512), la dernière et la prochaine AGO (l'historique en ajout seul, 475/481) — premières
 * saisies, puis remplacements confirmés ; la dernière / prochaine DÉDUITES de l'historique ; chaque saisie au journal de la copropriété (avant / après).
 * Lancer sur la RECETTE : `DATABASE_URL=…/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`.
 * Tout passe dans UNE transaction annulée (`ouvrirEssaiAnnule`) : rien ne reste, ni la copropriété, ni l'historique, ni le journal.
 */
const AUTEUR = { id: null, libelle: '_TEST VINGT DATES itest' };
let essai: EssaiAnnule | null = null;
let aujourdhui = '';
beforeAll(async () => {
  essai = await ouvrirEssaiAnnule();
  const { rows: [b] } = await query<{ b: string; j: string }>(`SELECT current_database() AS b, (now() AT TIME ZONE 'Europe/Paris')::date::text AS j`);
  if (b?.b !== 'svav_recette' && !String(b?.b).startsWith('svav_test')) throw new Error(`⛔ base « ${b?.b} » : la recette ou une base d’essai seulement`);
  aujourdhui = b.j;
});
afterAll(async () => { await essai?.annuler(); });

const decaler = (jours: number): string => new Date(Date.parse(`${aujourdhui}T12:00:00Z`) + jours * 86_400_000).toISOString().slice(0, 10);

describe('les trois dates, écrites sur la copropriété (base de recette, transaction annulée)', () => {
  it('premières saisies, remplacements confirmés, la règle « dernière / prochaine » et le journal', async () => {
    const S = Date.now().toString(36);
    const { rows: [c] } = await query<{ id: string }>(
      `INSERT INTO gestion_copropriete (cle_immeuble, libelle, cree_par_libelle) VALUES ($1, $2, $3) RETURNING id::text`,
      [`_test vingt dates ${S}`, `_TEST VINGT DATES ${S}`, AUTEUR.libelle]);
    const id = Number(c.id);
    const lire = async () => derniereEtProchaine((await entreesAg({ coproprieteId: id, cle: null, lotId: null }))
      .filter((e) => e.statut === 'officielle' && e.date !== null && e.nature === 'ago').map((e) => e.date as string), aujourdhui);
    const journal = async () => (await query<{ action: string; avant: string | null; apres: string | null }>(
      `SELECT action, valeur_avant AS avant, valeur_apres AS apres FROM gestion_journal WHERE entite = 'copropriete' AND entite_id = $1 ORDER BY id`, [id])).rows;

    // ① la clôture : première saisie sans confirmation ; la remplacer en demande une ; confirmée, elle s'écrit
    expect(await enregistrerDateVingt({ coproprieteId: id, champ: 'cloture', valeur: '31/12' }, AUTEUR)).toEqual({ etat: 'ok', data: { champ: 'cloture', valeur: '31/12', mode: 'cloture' } });
    expect((await enregistrerDateVingt({ coproprieteId: id, champ: 'cloture', valeur: '30/06' }, AUTEUR)).etat).toBe('a_confirmer');
    expect((await lireArrete(id))?.arrete).toEqual({ jour: 31, mois: 12 });
    expect((await enregistrerDateVingt({ coproprieteId: id, champ: 'cloture', valeur: '30/06', confirme: true }, AUTEUR)).etat).toBe('ok');
    expect((await lireArrete(id))?.arrete).toEqual({ jour: 30, mois: 6 });

    // ② la dernière AGO (il y a 200 jours), puis la prochaine (dans 150 jours) : deux ajouts, sans confirmation
    const derniere = decaler(-200); const prochaine = decaler(150);
    expect((await enregistrerDateVingt({ coproprieteId: id, champ: 'derniere', valeur: derniere }, AUTEUR)).etat).toBe('ok');
    expect((await enregistrerDateVingt({ coproprieteId: id, champ: 'prochaine', valeur: prochaine }, AUTEUR)).etat).toBe('ok');
    expect(await lire()).toEqual({ derniere, prochaine });

    // ③ la prochaine déplacée d'une semaine : confirmation exigée (rien d'écrit), puis CORRECTION — l'ancienne reste en base, cachée de l'historique
    const deplacee = decaler(157);
    expect((await enregistrerDateVingt({ coproprieteId: id, champ: 'prochaine', valeur: deplacee }, AUTEUR)).etat).toBe('a_confirmer');
    expect(await lire()).toEqual({ derniere, prochaine });
    expect(await enregistrerDateVingt({ coproprieteId: id, champ: 'prochaine', valeur: deplacee, confirme: true }, AUTEUR))
      .toEqual({ etat: 'ok', data: { champ: 'prochaine', valeur: deplacee, mode: 'correction' } });
    expect(await lire()).toEqual({ derniere, prochaine: deplacee });
    const { rows: brut } = await query<{ d: string; corrige: string | null }>(
      'SELECT date_ag::text AS d, corrige_id::text AS corrige FROM gestion_copropriete_ag WHERE copropriete_id = $1 ORDER BY id', [id]);
    expect(brut.map((r) => r.d)).toEqual([derniere, prochaine, deplacee]); // rien n'est effacé
    expect(brut[2].corrige).not.toBeNull();

    // ④ le journal de la copropriété : chaque saisie, avec l'ancienne valeur
    const fr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
    expect(await journal()).toEqual([
      { action: 'copropriete_arrete_comptes', avant: null, apres: '31/12' },
      { action: 'copropriete_arrete_comptes', avant: '31/12', apres: '30/06' },
      { action: 'copropriete_ago_derniere', avant: null, apres: fr(derniere) },
      { action: 'copropriete_ago_prochaine', avant: null, apres: fr(prochaine) },
      { action: 'copropriete_ago_prochaine', avant: fr(prochaine), apres: fr(deplacee) },
    ]);
  });

  it('🔴 point 4 — « ses N biens gérés » : un vrai « Nouveau bien » à l’adresse de la copropriété (un logement et sa cave) compte pour UN bien', async () => {
    const S = Date.now().toString(36);
    const adresse = `12 rue _TEST VINGT DATES ${S}`;
    const { rows: [c] } = await query<{ id: string }>(
      'INSERT INTO gestion_copropriete (cle_immeuble, libelle, cree_par_libelle) VALUES ($1, $2, $3) RETURNING id::text', [cleImmeuble(adresse), adresse, AUTEUR.libelle]);
    const id = Number(c.id);
    expect((await biensGeresDesCoproprietes([id])).get(id) ?? 0).toBe(0);
    const p = await creerProprietaires({ enGestion: false, numeroMandatTransaction: 'MT itest', origine: { origine: 'inconnue' }, cartes: [{ nom: `_TEST VINGT DATES Proprio ${S}`, civilite: 'M.',
      coordonnees: [{ sorte: 'telephone' as const, valeur: '06 51 51 51 51', libelle: 'Mobile' }, { sorte: 'email' as const, valeur: `vingt.dates.${S}@exemple.test`, libelle: 'E-mail' }] }] }, AUTEUR);
    if (p.etat !== 'ok') throw new Error(JSON.stringify(p));
    const b = await creerBienComplet({ proprietaireIds: [p.data.ids[0]!], logement: { adresse, codePostal: '92400', commune: 'Courbevoie', famille: 'logement',
      typeLogement: 'studio', adresseSaisie: { nature: 'hors_liste', horsListeConfirme: true } }, annexes: [{ categorie: 'cave', porte: '7' }] }, AUTEUR);
    if (b.etat !== 'ok') throw new Error(JSON.stringify(b));
    expect((await biensGeresDesCoproprietes([id])).get(id)).toBe(1);
  });
});
