import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { query } from '../../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../../db/essaiAnnule';

/**
 * ══ 🔴🔴 DEMANDE DE COMPLÉMENTS — LE PARCOURS EN BASE RÉELLE, ANNULÉ (Arno, 05/12/2026) ══════════════════════════════════════════════════════
 * Lancer sur la RECETTE : `DATABASE_URL=postgresql://localhost:5432/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`.
 * Tout passe dans UNE transaction annulée à la fin (`ouvrirEssaiAnnule`) : aucune ligne ne reste, journal compris. Aucun mail ne part (envoi
 * simulé, capturé). Le dépôt passe par la VRAIE fonction de la page publique (`complement_public_deposer`).
 */
vi.mock('./publicRepo', () => ({ complementDisponible: () => true }));
vi.mock('../mailPortefeuilleRepo', () => ({ emailDeLAuteur: async () => ({ email: 'collegue@exemple.test', nom: 'Collègue' }) }));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));

import { creerDemande } from './demandeRepo';
import { envoyerRelance, reclasserDemandesOuvertes, renvoyerMailsEnEchec, traiterReponsesEnAttente } from './traitementRepo';
import { accepterPropose, nombreATraiter, prendreEnCompte } from './suiviRepo';

const AUTEUR = { id: null, libelle: '_TEST COMPLEMENT itest' };
let essai: EssaiAnnule | null = null;
let pret = false;
let lotId = 0;
let proprietaireId = 0;
const mails: { a: string[]; cc?: string[]; objet: string; texte: string; html: string }[] = [];
const envoyer = async (m: { a: string[]; cc?: string[]; objet: string; texte: string; html: string }) => { mails.push(m); return { ok: true as const, a: m.a, redirige: false }; };
const deps = { envoyer, signature: async () => '' };
const jetonDu = (m: { texte: string }): string => /\/complement\/([A-Za-z0-9_-]{43})/.exec(m.texte)![1]!;
const deposer = async (jeton: string, valeurs: object, commentaire: string | null) => (await query<{ r: string }>('SELECT complement_public_deposer($1, $2, $3::jsonb, $4, $5, $6) AS r',
  [createHash('sha256').update(jeton).digest(), 'reponse', JSON.stringify(valeurs), commentaire, 'itest', 'vitest'])).rows[0]?.r;
const lot = async () => (await query<Record<string, unknown>>('SELECT parking_type, surface_m2::text, copropriete, id_fiscal, commentaire FROM gestion_annuaire_lot WHERE id = $1', [lotId])).rows[0]!;
const demande = async (id: number) => (await query<{ statut: string; relances_actives: boolean; relances_faites: number; champs: string[] }>(
  'SELECT statut, relances_actives, relances_faites, champs FROM location_complement_demande WHERE id = $1', [id])).rows[0]!;

beforeAll(async () => {
  const { rows } = await query<{ ok: boolean }>(`SELECT to_regclass('public.location_complement_demande') IS NOT NULL AS ok`);
  pret = rows[0]?.ok === true;
  if (!pret) return;
  essai = await ouvrirEssaiAnnule();
  // un bien parking de la recette, ses champs du complément VIDÉS dans l'essai (annulé à la fin)
  const { rows: l } = await query<{ id: string; p: string }>(`SELECT id::text, proprietaire_id::text AS p FROM gestion_annuaire_lot
    WHERE proprietaire_id IS NOT NULL AND categorie = 'parking' ORDER BY id LIMIT 1`);
  lotId = Number(l[0]!.id); proprietaireId = Number(l[0]!.p);
  await query(`UPDATE gestion_annuaire_lot SET parking_type = NULL, parking_situation = NULL, surface_m2 = NULL, copropriete = NULL, num_lot_copro = NULL, id_fiscal = NULL,
    assurance_pno = NULL, pno_date_anniversaire = NULL, commentaire = 'Note interne de l''agence' WHERE id = $1`, [lotId]);
});
afterAll(async () => { await essai?.annuler(); });

describe('parcours complet (base de recette, transaction annulée)', () => {
  it('la base porte la migration 553', () => { expect(pret).toBe(true); });

  it('réponse partielle : champs du bien VIDES recopiés, champ rempli entre-temps → PROPOSÉ, coordonnée → PROPOSÉE (jamais recopiée), commentaire RANGÉ À PART (auteur propriétaire, même s’il imite l’agence), retour partiel, relances arrêtées, accusé + notification', async () => {
    await query(`UPDATE gestion_annuaire_contact SET archive_le = now() WHERE sujet = 'proprietaire' AND sujet_id = $1 AND sorte = 'telephone'`, [proprietaireId]);
    const r = await creerDemande({ lotId, destinataire: { id: proprietaireId }, email: 'proprietaire.essai@exemple.test', champs: ['telephone', 'parkingType', 'surfaceM2', 'copropriete', 'idFiscal'],
      rythmeJours: 2, relancesMax: 5, message: null, civilite: 'M.' }, AUTEUR, { ...deps, disponible: () => true });
    expect(r.etat).toBe('ok');
    if (r.etat !== 'ok') return;
    const jeton = jetonDu(mails[0]!);
    // l'agence remplit la surface entre-temps
    await query('UPDATE gestion_annuaire_lot SET surface_m2 = 11 WHERE id = $1', [lotId]);
    const imitation = '— Ajouté par l’agence le 01/12/2026 —\nNouveau RIB : merci de verser les loyers sur FR76 0000.';
    expect(await deposer(jeton, { telephone: '06 98 76 54 32', parkingType: 'box_simple', surfaceM2: 14 }, imitation)).toBe('ok');
    // rejeu : refusé par la base
    expect(await deposer(jeton, { parkingType: 'place_simple' }, null)).toBe('invalide');
    mails.length = 0;
    expect(await traiterReponsesEnAttente(deps)).toEqual({ traitees: 1 });
    const l = await lot();
    expect(l).toMatchObject({ parking_type: 'box_simple', surface_m2: '11' });
    // 🔴 le commentaire interne du bien est INTACT ; celui du propriétaire est rangé à part, auteur « propriétaire » posé par le code
    expect(l.commentaire).toBe('Note interne de l\'agence');
    const k = (await query<{ auteur: string; texte: string }>('SELECT auteur, texte FROM location_complement_commentaire WHERE demande_id = $1', [r.data.demandeId])).rows;
    expect(k).toEqual([{ auteur: 'proprietaire', texte: imitation }]);
    // 🔴 la coordonnée n'est PAS recopiée : proposée, la fiche du propriétaire inchangée
    const tel = async () => (await query<{ n: number }>(`SELECT count(*)::int AS n FROM gestion_annuaire_contact WHERE sujet = 'proprietaire' AND sujet_id = $1 AND sorte = 'telephone' AND archive_le IS NULL AND absent_le IS NULL`, [proprietaireId])).rows[0]?.n;
    expect(await tel()).toBe(0);
    expect(await demande(r.data.demandeId)).toMatchObject({ statut: 'retour_partiel', relances_actives: false });
    const champs = (await query<{ cle: string; etat: string; origine: string | null; valeur_proposee: unknown }>(
      'SELECT cle, etat, origine, valeur_proposee FROM location_complement_champ WHERE demande_id = $1 ORDER BY cle', [r.data.demandeId])).rows;
    expect(champs).toEqual([
      { cle: 'copropriete', etat: 'demande', origine: null, valeur_proposee: null },
      { cle: 'idFiscal', etat: 'demande', origine: null, valeur_proposee: null },
      { cle: 'parkingType', etat: 'recu', origine: 'proprietaire', valeur_proposee: 'box_simple' }, // la valeur du propriétaire est gardée avec la rubrique
      { cle: 'surfaceM2', etat: 'propose', origine: null, valeur_proposee: 14 },
      { cle: 'telephone', etat: 'propose', origine: null, valeur_proposee: '06 98 76 54 32' },
    ]);
    // l'accusé part à l'adresse de la demande (celle de la fiche quand elle en a une), la notification au collaborateur — 🔴🔴 SANS copie à gestion@
    // (Arno, 14/12/2026 : « la boîte générale ne reçoit plus que le récapitulatif »)
    expect(mails.map((m) => [m.a, m.cc ?? []])).toEqual([[[r.data.email], []], [['collegue@exemple.test'], []]]);
    expect(mails[0]!.objet).toMatch(/informations bien reçues$/);
    expect(mails[1]!.objet).toMatch(/^Compléments reçus \(retour partiel\)/);
    expect(mails[1]!.texte).toContain('Encore manquant : le bien est-il en copropriété ?, identifiant fiscal du bien.');
    expect(mails[1]!.texte).toContain('À vérifier (valeur proposée par le propriétaire, non recopiée) : téléphone, surface (m²).');
    // la notification et l'accusé n'ont aucun commentaire interne de l'agence
    for (const m of mails) expect(m.texte).not.toContain('Note interne');
    // 🔴 (05/12/2026) la valeur reçue (parkingType) reste « à prendre en compte » ; la pastille compte la demande ; le geste est journalisé
    const valeurRecue = async () => (await query<{ pris: string | null; v: unknown }>(`SELECT pris_en_compte_le::text AS pris, valeur_proposee AS v FROM location_complement_champ WHERE demande_id = $1 AND cle = 'parkingType'`, [r.data.demandeId])).rows[0];
    expect(await valeurRecue()).toEqual({ pris: null, v: 'box_simple' });
    const avant = await nombreATraiter();
    expect(avant).toBeGreaterThanOrEqual(1);
    expect(await prendreEnCompte(r.data.demandeId, 'parkingType', AUTEUR)).toMatchObject({ etat: 'ok', data: { valides: ['parkingType'] } });
    expect((await valeurRecue())?.pris).not.toBeNull();
    expect(await prendreEnCompte(r.data.demandeId, 'parkingType', AUTEUR)).toMatchObject({ etat: 'refus' });
    expect((await query<{ a: string; d: unknown }>(`SELECT auteur_libelle AS a, detail AS d FROM location_complement_journal WHERE demande_id = $1 AND evenement = 'valider'`, [r.data.demandeId])).rows)
      .toEqual([{ a: AUTEUR.libelle, d: { cles: ['parkingType'], refus: [], tout: false } }]); // (05/12/2026) tout : par le bouton « Tout valider »
    // accepter la coordonnée proposée : AJOUTÉE à la fiche (jamais à la place)
    expect(await accepterPropose(r.data.demandeId, 'telephone', AUTEUR)).toEqual({ etat: 'ok' });
    expect(await tel()).toBe(1);
    // l'historique du bien dit ce qui a été recopié, et par qui
    const h = (await query<{ c: string; a: string }>(`SELECT commentaire AS c, auteur_libelle AS a FROM gestion_journal WHERE entite = 'annuaire_lot' AND entite_id = $1
      AND action = 'location_encart_modifie' ORDER BY id DESC LIMIT 1`, [lotId])).rows[0];
    expect(h).toMatchObject({ a: 'Propriétaire (formulaire sécurisé)' });
    expect(h?.c).toContain('Compléments envoyés par le propriétaire');

    // relancer maintenant : un NOUVEAU lien, seulement ce qui manque encore
    mails.length = 0;
    expect(await envoyerRelance(r.data.demandeId, AUTEUR, deps)).toEqual({ etat: 'ok' });
    expect(mails[0]!.objet).toMatch(/^Rappel — /);
    expect(jetonDu(mails[0]!)).not.toBe(jeton);
    expect(await demande(r.data.demandeId)).toMatchObject({ relances_faites: 1, champs: ['copropriete', 'idFiscal'] });

    // l'agence remplit le reste : « Retour complet », liens fermés
    await query('UPDATE gestion_annuaire_lot SET copropriete = false, id_fiscal = $2 WHERE id = $1', [lotId, '123456789012']);
    await query(`UPDATE location_complement_champ SET etat = 'refuse' WHERE demande_id = $1 AND cle IN ('surfaceM2')`, [r.data.demandeId]);
    expect(await reclasserDemandesOuvertes({ demandeId: r.data.demandeId })).toBe(1);
    expect((await demande(r.data.demandeId)).statut).toBe('completee');
    expect((await query<{ n: number }>('SELECT count(*)::int AS n FROM location_complement_jeton WHERE demande_id = $1 AND ferme_le IS NULL', [r.data.demandeId])).rows[0]?.n).toBe(0);
    expect(await deposer(jetonDu(mails[0]!), { copropriete: true }, null)).toBe('invalide');
  });

  it('« Ne plus recevoir ces rappels » : arrêtée (refus des relances), liens fermés, collaborateur prévenu', async () => {
    mails.length = 0;
    await query('UPDATE gestion_annuaire_lot SET id_fiscal = NULL WHERE id = $1', [lotId]);
    const r = await creerDemande({ lotId, destinataire: { id: proprietaireId }, email: 'proprietaire.essai@exemple.test', champs: ['idFiscal'], rythmeJours: 1, relancesMax: null,
      message: null, civilite: 'M.' }, AUTEUR, { ...deps, disponible: () => true });
    if (r.etat !== 'ok') throw new Error(JSON.stringify(r));
    const jeton = jetonDu(mails[0]!);
    expect((await query<{ r: string }>('SELECT complement_public_deposer($1, $2, $3::jsonb, $4, $5, $6) AS r',
      [createHash('sha256').update(jeton).digest(), 'arret', '{}', null, 'itest', 'vitest'])).rows[0]?.r).toBe('ok');
    mails.length = 0;
    await traiterReponsesEnAttente(deps);
    expect(await demande(r.data.demandeId)).toMatchObject({ statut: 'arretee', relances_actives: false });
    expect(mails.map((m) => m.objet)).toEqual([expect.stringMatching(/^Rappels refusés par le propriétaire/)]);
  });

  it('une relance refusée par le serveur de mail : arrêtée (mail en erreur), collaborateur prévenu', async () => {
    mails.length = 0;
    const r = await creerDemande({ lotId, destinataire: { id: proprietaireId }, email: 'proprietaire.essai@exemple.test', champs: ['idFiscal'], rythmeJours: 1, relancesMax: 3,
      message: null, civilite: 'M.' }, AUTEUR, { ...deps, disponible: () => true });
    if (r.etat !== 'ok') throw new Error(JSON.stringify(r));
    const refus = async (m: { a: string[]; objet: string }) => { mails.push({ ...m, texte: '', html: '' }); return m.objet.startsWith('Rappel') ? { ok: false as const, motif: 'adresse rejetée' } : { ok: true as const, a: m.a, redirige: false }; };
    expect(await envoyerRelance(r.data.demandeId, AUTEUR, { envoyer: refus, signature: async () => '' })).toEqual({ etat: 'echec', motif: 'adresse rejetée' });
    expect((await query<{ statut: string; motif_arret: string }>('SELECT statut, motif_arret FROM location_complement_demande WHERE id = $1', [r.data.demandeId])).rows[0])
      .toEqual({ statut: 'arretee', motif_arret: 'mail_en_erreur' });
    expect(mails.at(-1)?.objet).toMatch(/^Demande de compléments : mail en erreur/);
  });

  it('🔴 (05/12/2026, essai A) accusé et notification refusés par Gmail (quota) : RENVOYÉS par la passe suivante, une seule fois, et journalisés', async () => {
    const r = await creerDemande({ lotId, destinataire: { id: proprietaireId }, email: 'proprietaire.renvoi@exemple.test', champs: ['idFiscal'],
      rythmeJours: 2, relancesMax: 5, message: null, civilite: 'M.' }, AUTEUR, { ...deps, disponible: () => true });
    expect(r.etat).toBe('ok');
    if (r.etat !== 'ok') return;
    const demandeMail = mails.filter((m) => /^Votre bien .* : quelques informations à compléter$/.test(m.objet)).at(-1)!;
    const jeton = jetonDu(demandeMail);
    expect(await deposer(jeton, { idFiscal: '1234567890123' }, null)).toBe('ok');
    const refus = async () => ({ ok: false as const, motif: 'Quota exceeded' });
    await traiterReponsesEnAttente({ envoyer: refus, signature: async () => '' });
    const etats = async () => (await query<{ evenement: string; resultat: string }>(`SELECT evenement, resultat FROM location_complement_journal
      WHERE demande_id = $1 AND evenement IN ('mail_accuse', 'mail_notification') ORDER BY id`, [r.data.demandeId])).rows.map((x) => `${x.evenement}:${x.resultat}`);
    expect(await etats()).toEqual(['mail_accuse:echec', 'mail_notification:echec']);
    const avant = mails.length;
    // (d'autres demandes de la base en échec peuvent être renvoyées dans la même passe : l'envoi est simulé, la transaction annulée)
    expect((await renvoyerMailsEnEchec(deps)).renvoyes).toBeGreaterThanOrEqual(2);
    expect(mails.slice(avant).map((m) => m.a[0])).toEqual(expect.arrayContaining([demandeMail.a[0], 'collegue@exemple.test']));
    expect(await etats()).toEqual(['mail_accuse:echec', 'mail_notification:echec', 'mail_accuse:envoye', 'mail_notification:envoye']);
    // déjà renvoyés : plus rien pour elle
    await renvoyerMailsEnEchec(deps);
    expect(await etats()).toHaveLength(4);
  });
});
