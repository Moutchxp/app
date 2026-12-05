import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { query } from '../../db/client';
import { ouvrirEssaiAnnule, type EssaiAnnule } from '../../db/essaiAnnule';

/**
 * ══ 🔴🔴 (Arno, 05/12/2026) UN SEUL GESTE « VALIDER », LA SUITE DE LA DEMANDE, LA RÈGLE DES RELANCES — EN BASE RÉELLE, ANNULÉ ══════════════════════
 * Lancer sur la RECETTE : `DATABASE_URL=postgresql://localhost:5432/svav_recette npx vitest run --config vitest.integration.config.ts <ce fichier>`.
 * Tout passe dans UNE transaction annulée (`ouvrirEssaiAnnule`) ; aucun mail ne part (envoi simulé, capturé).
 */
vi.mock('./publicRepo', () => ({ complementDisponible: () => true }));
vi.mock('../mailPortefeuilleRepo', () => ({ emailDeLAuteur: async () => ({ email: 'collegue@exemple.test', nom: 'Collègue' }) }));
vi.mock('../../gestion/config', () => ({ chargerConfigGestion: async () => ({ adresseGestion: 'gestion@criterimmo.fr' }) }));

import { creerBienComplet, creerProprietaires } from '../creationBienRepo';
import { creerDemande } from './demandeRepo';
import { aDemanderEncore, envoyerRelance, traiterReponsesEnAttente } from './traitementRepo';
import { arreterDemande, classerDemande, continuerDemande, lireSuivi, marquerVue, nombreATraiter, pastilleComplements, reprendreRelances } from './suiviRepo';
import { refuserValeur, validerValeurs } from './validationRepo';

const AUTEUR = { id: null, libelle: '_TEST VALIDER itest' };
let essai: EssaiAnnule | null = null;
let pret = false;
const mails: { a: string[]; objet: string; texte: string }[] = [];
const deps = { envoyer: async (m: { a: string[]; objet: string; texte: string; html: string }) => { mails.push(m); return { ok: true as const, a: m.a, redirige: false }; }, signature: async () => '' };
const jetonDu = (m: { texte: string }): string => /\/complement\/([A-Za-z0-9_-]{43})/.exec(m.texte)![1]!;
const deposer = async (jeton: string, valeurs: object) => (await query<{ r: string }>('SELECT complement_public_deposer($1, $2, $3::jsonb, $4, $5, $6) AS r',
  [createHash('sha256').update(jeton).digest(), 'reponse', JSON.stringify(valeurs), null, 'itest', 'vitest'])).rows[0]?.r;

beforeAll(async () => {
  const { rows } = await query<{ ok: boolean }>(`SELECT to_regclass('public.location_complement_demande') IS NOT NULL AS ok`);
  pret = rows[0]?.ok === true;
  if (pret) essai = await ouvrirEssaiAnnule();
});
afterAll(async () => { await essai?.annuler(); });

describe('Valider / Refuser, Tout valider, Continuer, Classer (base de recette, transaction annulée)', () => {
  it('de bout en bout', async () => {
    expect(pret).toBe(true);
    const S = Date.now().toString(36);
    const p = await creerProprietaires({ enGestion: false, numeroMandatTransaction: 'MT itest', origine: { origine: 'inconnue' }, cartes: [{ nom: `_TEST VALIDER ${S}`, civilite: 'M.',
      coordonnees: [{ sorte: 'telephone' as const, valeur: '06 20 20 20 20', libelle: 'Mobile' }, { sorte: 'email' as const, valeur: `valider.${S}@exemple.test`, libelle: 'E-mail' }] }] }, AUTEUR);
    if (p.etat !== 'ok') throw new Error(JSON.stringify(p));
    const proprietaireId = p.data.ids[0]!;
    const b = await creerBienComplet({ proprietaireIds: [proprietaireId], logement: { adresse: `5 rue _TEST VALIDER ${S}`, codePostal: '75011', commune: 'Paris', famille: 'logement',
      typeLogement: 'studio', copropriete: true, adresseSaisie: { nature: 'hors_liste', horsListeConfirme: true } }, annexes: [] }, AUTEUR);
    if (b.etat !== 'ok') throw new Error(JSON.stringify(b));
    const lotId = b.data.logementId;
    const lot = async () => (await query<Record<string, string | null>>('SELECT etage, batiment, escalier, chauffage, surface_carrez_m2::text AS carrez FROM gestion_annuaire_lot WHERE id = $1', [lotId])).rows[0]!;
    const prenom = async () => (await query<{ p: string | null }>('SELECT prenom AS p FROM gestion_annuaire_proprietaire WHERE id = $1', [proprietaireId])).rows[0]!.p;

    const r = await creerDemande({ lotId, destinataire: { id: proprietaireId }, email: null, champs: ['prenom', 'batiment', 'escalier', 'etage', 'surfaceCarrezM2', 'chauffage'],
      rythmeJours: 2, relancesMax: 5, message: null }, AUTEUR, { ...deps, disponible: () => true });
    if (r.etat !== 'ok') throw new Error(JSON.stringify(r));
    const id = r.data.demandeId;
    const jeton1 = jetonDu(mails.find((m) => m.a[0] === `valider.${S}@exemple.test`)!);

    // 1. la réponse : l'étage et la surface (vides) RECOPIÉS ; le prénom (coordonnée) et le bâtiment (immeuble) JAMAIS recopiés ; tous « À valider »
    expect(await deposer(jeton1, { prenom: 'Jean', batiment: 'b', etage: '3', surfaceCarrezM2: 41.5 })).toBe('ok');
    await traiterReponsesEnAttente(deps);
    expect(await lot()).toMatchObject({ etage: '3', carrez: '41.5', batiment: null });
    expect(await prenom()).toBeNull();
    const etats = async () => Object.fromEntries((await query<{ cle: string; etat: string; pris: boolean }>(`SELECT cle, etat, pris_en_compte_le IS NOT NULL AS pris
      FROM location_complement_champ WHERE demande_id = $1`, [id])).rows.map((x) => [x.cle, `${x.etat}${x.pris ? '+validé' : ''}`]));
    expect(await etats()).toEqual({ prenom: 'propose', batiment: 'propose', etage: 'recu', surfaceCarrezM2: 'recu', escalier: 'demande', chauffage: 'demande' });
    const statut = async () => (await query<{ s: string; a: boolean }>('SELECT statut AS s, relances_actives AS a FROM location_complement_demande WHERE id = $1', [id])).rows[0]!;
    expect(await statut()).toEqual({ s: 'retour_partiel', a: false });
    expect(await nombreATraiter()).toBeGreaterThanOrEqual(1);

    // 2. 🔴 point 4 : ce qui se demande encore = vide, ni reçu (même non validé), ni complété par l'agence
    expect((await aDemanderEncore({ id, lot_id: lotId, proprietaire_id: proprietaireId, champs: ['prenom', 'batiment', 'escalier', 'etage', 'surfaceCarrezM2', 'chauffage'] })).sort())
      .toEqual(['chauffage', 'escalier']);
    const suivi = (await lireSuivi(`_TEST VALIDER ${S}`)).demandes.find((d) => d.id === id)!;
    expect(suivi.aDemander?.sort()).toEqual(['chauffage', 'escalier']);

    // 3. « Refuser » une valeur RECOPIÉE : retirée de la fiche (vide comme avant), barrée, journalisée ; elle manque de nouveau
    expect(await refuserValeur(id, 'surfaceCarrezM2', AUTEUR)).toMatchObject({ etat: 'ok' });
    expect((await lot()).carrez).toBeNull();
    expect((await query<{ e: string; par: string; v: unknown }>(`SELECT etat AS e, refuse_par AS par, valeur_proposee AS v FROM location_complement_champ WHERE demande_id = $1 AND cle = 'surfaceCarrezM2'`, [id])).rows[0])
      .toEqual({ e: 'refuse', par: AUTEUR.libelle, v: 41.5 });

    // 4. 🔴 « TOUT VALIDER » (le bug : seules les valeurs recopiées l'étaient) : TOUTES les valeurs à valider, ÉCRITES dans la fiche à ce moment-là, en vert
    const v = await validerValeurs(id, null, AUTEUR);
    expect(v).toMatchObject({ etat: 'ok', data: { refus: [] } });
    expect(v.etat === 'ok' ? v.data.valides.sort() : []).toEqual(['batiment', 'etage', 'prenom']);
    expect(await prenom()).toBe('Jean');
    expect(await lot()).toMatchObject({ batiment: 'B', etage: '3' });
    expect(await etats()).toMatchObject({ prenom: 'recu+validé', batiment: 'recu+validé', etage: 'recu+validé', surfaceCarrezM2: 'refuse' });
    expect(await validerValeurs(id, null, AUTEUR)).toEqual({ etat: 'refus', motif: 'Aucune information à valider.' });

    // 5. « Continuer à demander » : un NOUVEAU lien (l'ancien fermé), un « Rappel » qui ne demande QUE ce qui manque encore, la demande repasse « En attente »
    mails.length = 0;
    expect(await continuerDemande(id, { champs: ['escalier', 'chauffage', 'surfaceCarrezM2', 'prenom'], rythmeJours: 3, relancesMax: 2, message: 'Merci !' }, AUTEUR, deps)).toEqual({ etat: 'ok' });
    expect(await statut()).toEqual({ s: 'en_attente', a: true });
    const relance = mails.find((m) => m.a[0] === `valider.${S}@exemple.test`)!;
    expect(relance.objet).toMatch(/^Rappel — /);
    expect(relance.texte.split('\n')[0]).toBe(`Bonjour Monsieur _TEST VALIDER ${S},`);
    // 🔴 (05/12/2026) la demande a déjà reçu une réponse : la phrase propre, jamais « resté sans réponse »
    expect(relance.texte).toContain('Merci pour les informations que vous nous avez déjà transmises. Pour finaliser votre dossier, il nous manque encore les éléments suivants :');
    expect(relance.texte).not.toContain('resté sans réponse');
    expect(relance.texte).toContain('cage d’escalier');
    expect(relance.texte).toContain('surface Carrez/Boutin');
    expect(relance.texte).not.toMatch(/prénom|bâtiment|Étage|étage, /);
    const jetons = (await query<{ ouvert: boolean; motif: string | null }>('SELECT ferme_le IS NULL AS ouvert, ferme_motif AS motif FROM location_complement_jeton WHERE demande_id = $1 ORDER BY id', [id])).rows;
    expect(jetons.filter((j) => j.ouvert)).toHaveLength(1);
    expect(await deposer(jeton1, { escalier: 'A' })).toBe('invalide');
    expect((await query<{ c: string[]; r: number; m: number; t: number }>('SELECT champs AS c, rythme_jours AS r, relances_max AS m, relances_faites AS t FROM location_complement_demande WHERE id = $1', [id])).rows[0])
      .toEqual({ c: ['escalier', 'surfaceCarrezM2', 'chauffage'], r: 3, m: 2, t: 1 });

    // 6. « Arrêter les relances » : la demande RESTE « En attente », relances suspendues ; « Reprendre »
    expect(await arreterDemande(id, AUTEUR)).toEqual({ etat: 'ok' });
    expect(await statut()).toEqual({ s: 'en_attente', a: false });
    expect(await reprendreRelances(id, AUTEUR)).toEqual({ etat: 'ok' });
    expect(await statut()).toEqual({ s: 'en_attente', a: true });

    // 7. « Classer définitivement » : un motif de la LISTE (« Autre motif » exige son texte) ; liens fermés
    expect(await classerDemande(id, 'reçu par téléphone', AUTEUR)).toMatchObject({ etat: 'refus' });
    expect(await classerDemande(id, 'Autre motif : ', AUTEUR)).toMatchObject({ etat: 'refus' });
    expect(await classerDemande(id, 'Informations déjà saisies dans la fiche du bien', AUTEUR)).toEqual({ etat: 'ok' });
    expect((await query<{ s: string; m: string }>('SELECT statut AS s, classement_motif AS m FROM location_complement_demande WHERE id = $1', [id])).rows[0])
      .toEqual({ s: 'classee', m: 'Informations déjà saisies dans la fiche du bien' });
    expect((await query<{ n: number }>('SELECT count(*)::int AS n FROM location_complement_jeton WHERE demande_id = $1 AND ferme_le IS NULL', [id])).rows[0]!.n).toBe(0);
    const hist = (await query<{ e: string; d: Record<string, unknown> | null }>(`SELECT evenement AS e, detail AS d FROM location_complement_journal WHERE demande_id = $1 AND evenement IN ('valider', 'refuser', 'continuer', 'classer') ORDER BY id`, [id])).rows;
    expect(hist.map((x) => x.e)).toEqual(['refuser', 'valider', 'continuer', 'classer']);
    expect(hist.at(-1)!.d).toEqual({ motif: 'Informations déjà saisies dans la fiche du bien' });
  });

  it('🔴 point 4 : plus rien à demander (tout reçu, même pas encore validé) → aucune relance ne part, « Demande complétée »', async () => {
    const S = Date.now().toString(36);
    const p = await creerProprietaires({ enGestion: false, numeroMandatTransaction: 'MT itest', origine: { origine: 'inconnue' }, cartes: [{ nom: `_TEST VALIDER B ${S}`, civilite: 'Mme',
      coordonnees: [{ sorte: 'telephone' as const, valeur: '06 20 20 20 21', libelle: 'Mobile' }, { sorte: 'email' as const, valeur: `valider.b.${S}@exemple.test`, libelle: 'E-mail' }] }] }, AUTEUR);
    if (p.etat !== 'ok') throw new Error(JSON.stringify(p));
    const b = await creerBienComplet({ proprietaireIds: [p.data.ids[0]!], logement: { adresse: `6 rue _TEST VALIDER ${S}`, codePostal: '75011', commune: 'Paris', famille: 'logement', typeLogement: 'studio',
      adresseSaisie: { nature: 'hors_liste', horsListeConfirme: true } }, annexes: [] }, AUTEUR);
    if (b.etat !== 'ok') throw new Error(JSON.stringify(b));
    mails.length = 0;
    const r = await creerDemande({ lotId: b.data.logementId, destinataire: { id: p.data.ids[0]! }, email: null, champs: ['etage'], rythmeJours: 2, relancesMax: 5, message: null },
      AUTEUR, { ...deps, disponible: () => true });
    if (r.etat !== 'ok') throw new Error(JSON.stringify(r));
    expect(await deposer(jetonDu(mails[0]!), { etage: '2' })).toBe('ok');
    await traiterReponsesEnAttente(deps);
    expect((await query<{ s: string }>('SELECT statut AS s FROM location_complement_demande WHERE id = $1', [r.data.demandeId])).rows[0]!.s).toBe('completee');
    // 🔴🔴 (Arno, 05/12/2026) une NOUVELLE RÉPONSE : comptée (pastille rouge) et datée sur sa ligne, jusqu'à ce qu'un collaborateur ouvre la ligne
    const avant = await pastilleComplements();
    expect(avant.nouvelles).toBeGreaterThanOrEqual(1);
    expect((await lireSuivi(`_TEST VALIDER B ${S}`)).demandes.find((d) => d.id === r.data.demandeId)?.nouvelleReponseLe).not.toBeNull();
    expect(await marquerVue(r.data.demandeId, AUTEUR)).toEqual({ etat: 'ok', data: { vues: 1 } });
    expect((await pastilleComplements()).nouvelles).toBe(avant.nouvelles - 1);
    expect((await lireSuivi(`_TEST VALIDER B ${S}`)).demandes.find((d) => d.id === r.data.demandeId)?.nouvelleReponseLe).toBeNull();
    expect(await marquerVue(r.data.demandeId, AUTEUR)).toEqual({ etat: 'ok', data: { vues: 0 } });
    expect((await query<{ a: string; e: string }>(`SELECT auteur_libelle AS a, evenement AS e FROM location_complement_journal WHERE demande_id = $1 AND evenement = 'reponse_ouverte'`, [r.data.demandeId])).rows)
      .toEqual([{ a: AUTEUR.libelle, e: 'reponse_ouverte' }]);
    mails.length = 0;
    expect(await envoyerRelance(r.data.demandeId, AUTEUR, deps)).toMatchObject({ etat: 'refus' });
    expect(mails).toEqual([]);
  });

  it('🔴🔴 (Arno, 05/12/2026) la DERNIÈRE validation : « Classées définitivement » automatiquement (motif, auteur, liens fermés) ; un refus qui rend une rubrique vide : « Retour partiel »', async () => {
    const S = Date.now().toString(36);
    const p = await creerProprietaires({ enGestion: false, numeroMandatTransaction: 'MT itest', origine: { origine: 'inconnue' }, cartes: [{ nom: `_TEST AUTO ${S}`, civilite: 'M.',
      coordonnees: [{ sorte: 'telephone' as const, valeur: '06 20 20 20 22', libelle: 'Mobile' }, { sorte: 'email' as const, valeur: `auto.${S}@exemple.test`, libelle: 'E-mail' }] }] }, AUTEUR);
    if (p.etat !== 'ok') throw new Error(JSON.stringify(p));
    const nouveau = async (n: number) => {
      const b = await creerBienComplet({ proprietaireIds: [p.data.ids[0]!], logement: { adresse: `${n} rue _TEST AUTO ${S}`, codePostal: '75011', commune: 'Paris', famille: 'logement',
        typeLogement: 'studio', adresseSaisie: { nature: 'hors_liste', horsListeConfirme: true } }, annexes: [] }, AUTEUR);
      if (b.etat !== 'ok') throw new Error(JSON.stringify(b));
      mails.length = 0;
      const r = await creerDemande({ lotId: b.data.logementId, destinataire: { id: p.data.ids[0]! }, email: null, champs: ['etage', 'porte'], rythmeJours: 2, relancesMax: 5, message: null },
        AUTEUR, { ...deps, disponible: () => true });
      if (r.etat !== 'ok') throw new Error(JSON.stringify(r));
      expect(await deposer(jetonDu(mails[0]!), { etage: '2', porte: '7' })).toBe('ok');
      await traiterReponsesEnAttente(deps);
      return { id: r.data.demandeId, lotId: b.data.logementId };
    };
    const etat = async (id: number) => (await query<{ s: string; m: string | null }>('SELECT statut AS s, classement_motif AS m FROM location_complement_demande WHERE id = $1', [id])).rows[0]!;
    // 1. complète, deux valeurs à valider : « Demande complétée » ; la dernière validée → classée automatiquement
    const a = await nouveau(7);
    expect(await etat(a.id)).toEqual({ s: 'completee', m: null });
    const avant = await pastilleComplements();
    await validerValeurs(a.id, 'etage', AUTEUR);
    expect((await etat(a.id)).s).toBe('completee');
    await validerValeurs(a.id, 'porte', AUTEUR);
    expect(await etat(a.id)).toEqual({ s: 'classee', m: 'Toutes les informations reçues ont été validées' });
    expect((await query<{ n: number }>('SELECT count(*)::int AS n FROM location_complement_jeton WHERE demande_id = $1 AND ferme_le IS NULL', [a.id])).rows[0]!.n).toBe(0);
    expect((await query<{ a: string; d: unknown }>(`SELECT auteur_libelle AS a, detail AS d FROM location_complement_journal WHERE demande_id = $1 AND evenement = 'classer'`, [a.id])).rows)
      .toEqual([{ a: AUTEUR.libelle, d: { motif: 'Toutes les informations reçues ont été validées', automatique: true } }]);
    expect(await envoyerRelance(a.id, AUTEUR, deps)).toMatchObject({ etat: 'refus' });
    expect((await pastilleComplements()).aTraiter).toBe(avant.aTraiter - 1);
    // 2. un refus qui rend la rubrique vide : elle manque → « Retour partiel », jamais classée
    const b = await nouveau(8);
    await validerValeurs(b.id, 'etage', AUTEUR);
    await refuserValeur(b.id, 'porte', AUTEUR);
    expect(await etat(b.id)).toEqual({ s: 'retour_partiel', m: null });
  });
});
