import { query } from '../db/client';
import { historiqueSyndic } from './journalSyndicCopro';
import { batimentsRetires, cleBatimentAdresse, estRetire, etatBatimentDisponible, registreParAdresse, sqlBatimentActif } from './batimentRetraitRepo';
import { colonneExisteMemo } from '../location/sondeLocation';
import { contactsDeLImmeuble } from './contactsImmeubleRepo';
import { adresseImmeuble, cleImmeuble } from './syndics';
import { biensEnDesaccord, cherchableDe, horsDansLaListe, immeubleDuBien, type LigneCopropriete, type BienCopropriete, type DigicodesAdresseFiche, type EtatPlaceDigicode, type FicheCopropriete, type GestionnaireSyndic } from './copropriete';
import { batimentDe, nomenclatureDe, type BatimentConnu } from './batimentsCopropriete';
import { majusculesBatiment } from '../location/digicodeImmeuble';
import { depuisCoproprieteDisponible, digicodeImmeubleDisponible, lireDigicodesAdresse } from '../location/digicodeImmeubleRepo';
import { digicodesDesAdresses, digicodesUnifiesDisponibles, mailsGestionDesAdresses, type PlaceFiche } from './digicodesRepo';
import { mentionEnregistre, mentionPrevu } from './digicodes';
import { adressesConfirmees, historiqueAdresses } from './adresseCoproExamen';

/**
 * ══ 🔴🔴 LA FICHE COPROPRIÉTÉ — LA LECTURE (Arno, 16/11/2026, migration 476). IMPUR (base), LECTURE SEULE. ══════════════════════════════════
 *
 * Une copropriété est désignée par l'immeuble d'un bien (ou l'une de ses adresses) : une adresse SECONDAIRE (335) ramène à sa copropriété. Elle
 * peut ne pas être encore enregistrée (connue par ses biens seulement) : la fiche se lit quand même, et se créera au premier enregistrement.
 * Les biens d'une copropriété : ceux dont l'« Immeuble » est sa clé principale ou l'une de ses adresses en cours — exactement comme la fiche
 * syndic et le bouton du syndic. Le syndic, ses gestionnaires : en lecture seule (ils appartiennent au syndic).
 */

/** La clé de l'immeuble d'un bien : son « Immeuble », sinon son adresse (la règle de l'AG, 377/475). PUR. */
export const cleImmeubleDuBien = (l: { immeuble: string | null; adresse: string | null }): string => cleImmeuble(immeubleDuBien(l));

export function fiche476Disponible(): Promise<boolean> {
  return colonneExisteMemo('gestion_copropriete', 'hors_copropriete');
}

/** 🔴 (« Digicodes unifiés », lot 3) l'état d'une place lue dans la base unique, pour l'écran. PUR. */
export function etatPlace(p: PlaceFiche): EtatPlaceDigicode {
  const c = p.code;
  const connu = c !== null && c.aArbitrer.length === 0 && (c.valeur.digicode !== null || (c.valeur.code ?? '') !== '');
  return { connu, valeur: connu ? { digicode: c!.valeur.digicode, code: c!.valeur.code } : null, depuis: c?.depuis ?? null, source: c?.source ?? null,
    enregistre: connu ? mentionEnregistre(c) : null,
    aVenir: p.aVenir.map((l) => ({ id: l.id, digicode: l.digicode, code: l.code, appliqueLe: l.appliqueLe, prevu: mentionPrevu(l) })),
    aArbitrer: (c?.aArbitrer ?? []).map((x) => ({ digicode: x.valeur.digicode, code: x.valeur.code, origines: x.origines, lots: x.lots })),
    historique: p.historique.map((l) => ({ id: l.id, digicode: l.digicode, code: l.code, appliqueLe: l.appliqueLe, nature: l.nature, par: l.creeParLibelle, creeLe: l.creeLe, annule: l.annuleLe !== null })) };
}

/** La fiche de la copropriété de cet immeuble (libellé ou clé). `null` : rien de connu sous ce nom. */

/** (décision d'Arno, 29/11/2026) la date du bâtiment d'un bien : sa pose au journal (`batiment_copropriete`), sinon l'import du bien, sinon sa création. */
async function datesBatimentsDesBiens(ids: readonly number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const imp = await colonneExisteMemo('gestion_annuaire_lot', 'importe_le');
  const cree = await colonneExisteMemo('gestion_annuaire_lot', 'cree_le');
  const { rows } = await query<{ id: string; d: string | null }>(
    `SELECT l.id::text, coalesce((SELECT min(j.survenu_le) FROM gestion_journal j WHERE j.entite = 'annuaire_lot' AND j.entite_id = l.id AND j.action = 'batiment_copropriete'),
            ${imp ? 'l.importe_le' : 'NULL::timestamptz'}, ${cree ? 'l.cree_le' : 'NULL::timestamptz'})::text AS d
       FROM gestion_annuaire_lot l WHERE l.id = ANY($1::bigint[])`, [ids]);
  return new Map(rows.filter((r) => r.d !== null).map((r) => [Number(r.id), r.d as string]));
}
/** (décision d'Arno, 29/11/2026) la date du 1er code d'un bâtiment, par (adresse, bâtiment) — toutes ses lignes, même corrigées ou annulées (la création réelle). */
async function datesBatimentsDesDigicodes(adresses: readonly string[]): Promise<Map<string, string>> {
  if (adresses.length === 0 || !(await colonneExisteMemo('gestion_digicode', 'batiment_cle'))) return new Map();
  const { rows } = await query<{ a: string; b: string; d: string }>(
    `SELECT adresse_cle AS a, batiment_cle AS b, min(cree_le)::text AS d FROM gestion_digicode
      WHERE adresse_cle = ANY($1::text[]) AND batiment_cle IS NOT NULL GROUP BY 1, 2`, [adresses]);
  return new Map(rows.map((r) => [`${r.a}|${r.b}`, r.d]));
}

export async function ficheCopropriete(immeuble: string): Promise<FicheCopropriete | null> {
  const demandee = cleImmeuble(immeuble);
  if (demandee === '') return null;
  const avec476 = await fiche476Disponible();
  const { rows: c } = await query<{ id: string; cle: string; libelle: string; code_postal: string | null; commune: string | null;
    nom: string | null; hors: boolean | null; nomenclature: string | null }>(
    `SELECT c.id::text, c.cle_immeuble AS cle, c.libelle, c.code_postal, c.commune,
            ${avec476 ? 'c.nom, c.hors_copropriete AS hors, c.nomenclature_batiments AS nomenclature' : 'NULL::text AS nom, NULL::boolean AS hors, NULL::text AS nomenclature'}
       FROM gestion_copropriete c
      WHERE c.cle_immeuble = $1
         OR c.id = (SELECT a.copropriete_id FROM gestion_copropriete_adresse a WHERE a.cle_immeuble = $1 AND a.retire_le IS NULL ORDER BY a.id LIMIT 1)
      ORDER BY (c.cle_immeuble <> $1) DESC, c.id LIMIT 1`, [demandee]);
  const copro = c[0];
  const cle = copro?.cle ?? demandee;
  const { rows: sec } = copro === undefined ? { rows: [] as { cle: string; libelle: string; code_postal: string | null; commune: string | null }[] }
    : await query<{ cle: string; libelle: string; code_postal: string | null; commune: string | null }>(
      `SELECT cle_immeuble AS cle, libelle, code_postal, commune FROM gestion_copropriete_adresse WHERE copropriete_id = $1 AND retire_le IS NULL ORDER BY id`, [copro.id]);
  const cles = new Set([cle, ...sec.map((a) => a.cle)]);
  // les biens : leur « Immeuble » est l'une des clés de la copropriété (lecture de tous les biens actifs, filtrés ici, comme la fiche syndic)
  const avec461 = await colonneExisteMemo('gestion_annuaire_lot', 'copropriete');
  const avecBat = await colonneExisteMemo('gestion_annuaire_lot', 'batiment');
  const { rows: lots } = await query<{ id: string; numero: string; immeuble: string | null; adresse: string | null; code_postal: string | null; commune: string | null; copropriete: boolean | null; batiment: string | null }>(
    `SELECT id::text, wippimmo_id AS numero, immeuble, adresse, code_postal, commune, ${avec461 ? 'copropriete' : 'NULL::boolean AS copropriete'}, ${avecBat ? 'batiment' : 'NULL::text AS batiment'}
       FROM gestion_annuaire_lot WHERE absent_le IS NULL ORDER BY wippimmo_id`);
  const siens = lots.filter((l) => cles.has(cleImmeubleDuBien(l)));
  if (copro === undefined && siens.length === 0) return null;
  const premier = siens.find((l) => cleImmeubleDuBien(l) === cle) ?? siens[0];
  const libelle = copro?.libelle ?? ((premier?.immeuble ?? '').trim() || (premier?.adresse ?? '').trim() || immeuble.trim());
  const codePostal = copro?.code_postal ?? siens.find((l) => (l.code_postal ?? '').trim() !== '')?.code_postal ?? null;
  const commune = copro?.commune ?? siens.find((l) => (l.commune ?? '').trim() !== '')?.commune ?? null;
  const biens: BienCopropriete[] = siens.map((l) => ({ id: Number(l.id), numero: l.numero, adresse: l.adresse, copropriete: l.copropriete, cle: cleImmeubleDuBien(l) }));
  // le syndic EN COURS et ses gestionnaires pour cette copropriété (lecture seule)
  let syndic: FicheCopropriete['syndic'] = null;
  let gestionnaires: GestionnaireSyndic[] = [];
  if (copro !== undefined) {
    const { rows: s } = await query<{ id: string; nom: string; ville: string | null; debut: string }>(
      `SELECT s.id::text, s.nom, s.ville, cs.debut::text FROM gestion_copropriete_syndic cs JOIN gestion_syndic s ON s.id = cs.syndic_id AND s.supprime_le IS NULL
        WHERE cs.copropriete_id = $1 AND cs.fin IS NULL ORDER BY cs.debut DESC LIMIT 1`, [copro.id]);
    if (s[0] !== undefined) {
      syndic = { id: Number(s[0].id), nom: s[0].nom, ville: s[0].ville, depuis: s[0].debut };
      const { rows: g } = await query<{ id: string; civilite: string | null; prenom: string | null; nom: string | null; titre: string | null;
        coordonnees: { sorte: 'email' | 'telephone'; libelle: string | null; valeur: string }[] | null }>(
        `SELECT ct.id::text, ct.civilite, ct.prenom, ct.nom, ct.titre,
                (SELECT json_agg(json_build_object('sorte', k.sorte, 'libelle', k.libelle, 'valeur', k.valeur) ORDER BY k.rang, k.id)
                   FROM gestion_syndic_coordonnee k WHERE k.contact_id = ct.id AND k.retire_le IS NULL) AS coordonnees
           FROM gestion_syndic_contact ct
          WHERE ct.syndic_id = $1 AND ct.retire_le IS NULL AND ct.parti_le IS NULL
            AND (ct.tous_immeubles IS TRUE OR EXISTS (SELECT 1 FROM gestion_syndic_contact_copropriete a WHERE a.contact_id = ct.id AND a.copropriete_id = $2 AND a.retire_le IS NULL))
          ORDER BY ct.rang, ct.id`, [syndic.id, copro.id]);
      gestionnaires = g.map((x) => ({ id: Number(x.id), civilite: x.civilite, prenom: x.prenom, nom: x.nom, titre: x.titre, coordonnees: x.coordonnees ?? [] }));
    }
  }
  // 🔴 (lot 3) les digicodes de chaque adresse, et les bâtiments connus de TOUTE la copropriété : le registre (476), ceux des adresses (399, biens
  // et ajoutés), le champ « Bâtiment » de ses biens — relus tels quels, rien n'est repris ni réécrit
  const adressesFiche = [{ libelle, codePostal, commune }, ...sec.map((a) => ({ libelle: a.libelle, codePostal: a.code_postal, commune: a.commune }))];
  const digicodes: DigicodesAdresseFiche[] = [];
  const connus: BatimentConnu[] = [];
  if (await digicodesUnifiesDisponibles()) {
    // 🔴🔴 (16/11/2026, « Digicodes unifiés », lot 2) la base unique : le code EN VIGUEUR de chaque place (adresse de la copropriété × bâtiment), à la
    // clé de la copropriété — la même que celle de ses biens (repli sur les valeurs d'avant tant que la base unique n'a rien à cette place)
    const lus = await digicodesDesAdresses(adressesFiche.map((a) => cleImmeuble(a.libelle)));
    const mails = await mailsGestionDesAdresses(adressesFiche.map((a) => cleImmeuble(a.libelle)));
    adressesFiche.forEach((a, i) => {
      const d = lus[i];
      const v = (p: typeof d.commun) => ({ digicode: p.code?.valeur.digicode ?? null, code: p.code?.valeur.code ?? null, etat: etatPlace(p), nbBiens: p.nbBiens });
      digicodes.push({ cle: d.adresseCle, voie: a.libelle, codePostal: a.codePostal, commune: a.commune, commun: v(d.commun),
        batiments: d.batiments.map((b) => ({ cle: b.cle, libelle: b.libelle as string, ...v(b) })), mailsGestion: mails.get(d.adresseCle) ?? [] });
      for (const b of d.batiments) { const x = batimentDe(b.libelle); if (x !== null) connus.push({ ...x, adresseCle: d.adresseCle }); }
    });
  } else if (await digicodeImmeubleDisponible()) {
    for (const a of adressesFiche) {
      const d = await lireDigicodesAdresse({ voie: a.libelle, codePostal: a.codePostal, commune: a.commune });
      if (d === null) continue;
      digicodes.push({ cle: cleImmeuble(a.libelle), voie: a.libelle, codePostal: a.codePostal, commune: a.commune, commun: { digicode: d.general.source === 'immeuble' ? d.general.digicode : null, code: d.general.source === 'immeuble' ? d.general.code : null },
        batiments: d.batiments.map((b) => ({ cle: b.cle, libelle: b.libelle, digicode: b.digicode, code: b.code })) });
      for (const b of d.batiments) { const x = batimentDe(b.libelle); if (x !== null) connus.push({ ...x, adresseCle: cleImmeuble(a.libelle) }); }
    }
  }
  // 🔴 (Arno, 17/11/2026, « Adresses multiples d'une copropriété », lot 4) chaque bâtiment connu porte SON adresse : celle de son code, de son bien, du registre
  const datesBiens = await datesBatimentsDesBiens(siens.filter((l) => batimentDe(l.batiment) !== null).map((l) => Number(l.id)));
  for (const l of siens) { const x = batimentDe(l.batiment); if (x !== null) connus.push({ ...x, adresseCle: cleImmeubleDuBien(l), creeLe: datesBiens.get(Number(l.id)) ?? null }); }
  const parAdr = await registreParAdresse();
  const aPreciser: { id: number; libelle: string }[] = [];
  if (copro !== undefined && avec476) {
    // 🔴 (lot 3) l'adresse de chaque bâtiment du registre (489)
    const avecAdresse = await colonneExisteMemo('gestion_copropriete_batiment', 'adresse_cle');
    const { rows: reg } = await query<{ id: string; cle: string; libelle: string; sorte: BatimentConnu['sorte']; adresseCle: string | null; creeLe: string | null }>(
      `SELECT b.id::text, b.batiment_cle AS cle, b.batiment_libelle AS libelle, b.sorte, ${avecAdresse ? 'b.adresse_cle' : 'NULL::text'} AS "adresseCle", b.cree_le::text AS "creeLe" FROM gestion_copropriete_batiment b WHERE b.copropriete_id = $1
         ${(await etatBatimentDisponible()) ? `AND ${sqlBatimentActif('b')}` : ''} ORDER BY b.cree_le, b.id`, [copro.id]);
    for (const r of reg) {
      // 🔴 (Arno, 26/11/2026, 12h50) un bâtiment d'une adresse RETIRÉE de la copropriété (« Retirer cette adresse ») n'est plus proposé ici (rien n'est effacé :
      // l'adresse revenue, il revient)
      if (r.adresseCle != null && !cles.has(r.adresseCle)) continue;
      // 🔴 (Arno, 17/11/2026 : « Bâtiment dont l'adresse n'est pas déductible → « adresse à préciser » sur la fiche Copropriété, choix par Arno ; jamais deviné »)
      if (parAdr && r.adresseCle === null) aPreciser.push({ id: Number(r.id), libelle: majusculesBatiment(r.libelle) });
      connus.push({ cle: r.cle, libelle: majusculesBatiment(r.libelle), sorte: r.sorte, adresseCle: r.adresseCle, creeLe: r.creeLe }); // 🔴 (26/11/2026) en MAJUSCULES
    }
  }
  /* 🔴🔴 (Arno, 17/11/2026, 488 : « le bâtiment est marqué retiré (date, auteur), jamais effacé ; il ne revient plus à la réouverture ni dans le menu des
     bâtiments ») un bâtiment RETIRÉ sans code ne revient ni dans les lignes ni dans le menu (un code en vigueur, lui, se lit toujours) */
  const retires = await batimentsRetires(copro === undefined ? null : Number(copro.id));
  if (retires.size > 0) {
    // 🔴 (lot 3) retiré À SON ADRESSE (un bâtiment retiré sans adresse : partout, comme avant)
    for (const d of digicodes) d.batiments = d.batiments.filter((b) => !(estRetire(retires, d.cle, b.cle) && b.digicode === null && (b.code ?? '') === ''));
    for (let i = connus.length - 1; i >= 0; i -= 1) {
      const k = connus[i];
      if (estRetire(retires, k.adresseCle ?? null, k.cle) && !digicodes.some((d) => (k.adresseCle == null || d.cle === k.adresseCle) && d.batiments.some((b) => b.cle === k.cle))) connus.splice(i, 1);
    }
  }
  // 🔴 (lot 4) par adresse : le « A » du 1 rue et celui du 3 rue sont deux bâtiments (sans la 490 : un nom pour toute la copropriété, comme avant)
  // 🔴 (décision d'Arno, 29/11/2026) l'ORDRE DE CRÉATION RÉEL : la date la plus ancienne connue de chaque bâtiment (registre, digicode, bien) — la référence
  // d'une adresse est son 1er bâtiment (referenceDeLAdresse) ; rien n'est réécrit
  const datesDigicodes = await datesBatimentsDesDigicodes([...cles]);
  const plusAncienne = (a: string | null | undefined, b: string | null | undefined): string | null => {
    if (!a) return b ?? null;
    if (!b) return a;
    return Date.parse(a) <= Date.parse(b) ? a : b;
  };
  const parCle = new Map<string, BatimentConnu>();
  for (const b of connus) {
    const k = parAdr ? cleBatimentAdresse(b.adresseCle, b.cle) : b.cle;
    const date = plusAncienne(plusAncienne(parCle.get(k)?.creeLe, b.creeLe), datesDigicodes.get(`${b.adresseCle ?? ''}|${b.cle}`));
    parCle.set(k, { ...b, creeLe: date }); // le DERNIER garde ses champs (comme avant) ; la date est la plus ancienne connue
  }
  const batimentsConnus = [...parCle.values()];
  const nomenclature = copro?.nomenclature === 'lettres' || copro?.nomenclature === 'chiffres' ? copro.nomenclature : null;
  return {
    digicodes, batimentsConnus, nomenclatureEffective: nomenclatureDe(nomenclature, batimentsConnus), saisieDigicodes: (await depuisCoproprieteDisponible()) && digicodes.length > 0,
    digicodesUnifies: await digicodesUnifiesDisponibles(), batimentsParAdresse: parAdr, batimentsAPreciser: aPreciser,
    cle, declaree: copro !== undefined, id: copro === undefined ? null : Number(copro.id), libelle, nom: copro?.nom ?? null,
    horsCopropriete: copro?.hors === true, nomenclature: copro?.nomenclature === 'lettres' || copro?.nomenclature === 'chiffres' ? copro.nomenclature : null,
    codePostal, commune,
    adresses: [{ cle, libelle, codePostal, commune, principale: true }, ...sec.map((a) => ({ cle: a.cle, libelle: a.libelle, codePostal: a.code_postal, commune: a.commune, principale: false }))],
    syndic, historiqueSyndic: copro === undefined ? [] : await historiqueSyndic(Number(copro.id)).catch(() => []),
    // 🔴 (Arno, 26/11/2026, 11h58) « à vérifier » : les adresses confirmées, et l'historique des adresses (journal de la copropriété)
    adressesConfirmees: copro === undefined ? [] : await adressesConfirmees(Number(copro.id)).catch(() => []),
    historiqueAdresses: copro === undefined ? [] : await historiqueAdresses(Number(copro.id)).catch(() => []),
    gestionnaires, contacts: await contactsDeLImmeuble(cle), biens, desaccord: biensEnDesaccord(biens), avec476,
  };
}

/**
 * 🔴🔴 (lot 4) LA LISTE « COPROPRIÉTÉS » : tous les immeubles du portefeuille (règle « Immeuble », sinon adresse — la même que les boutons) et les
 * copropriétés enregistrées sans bien ; une adresse SECONDAIRE est rangée sous sa copropriété. LECTURE SEULE (quatre requêtes, rangées ici).
 */
export async function listerCoproprietes(): Promise<LigneCopropriete[]> {
  const avec476 = await fiche476Disponible();
  const avec461 = await colonneExisteMemo('gestion_annuaire_lot', 'copropriete');
  const [{ rows: lots }, { rows: copros }, { rows: sec }, { rows: syn }] = await Promise.all([
    query<{ immeuble: string | null; adresse: string | null; code_postal: string | null; commune: string | null; copropriete: boolean | null }>(
      `SELECT immeuble, adresse, code_postal, commune, ${avec461 ? 'copropriete' : 'NULL::boolean AS copropriete'} FROM gestion_annuaire_lot WHERE absent_le IS NULL`),
    query<{ id: string; cle: string; libelle: string; code_postal: string | null; commune: string | null; nom: string | null; hors: boolean | null }>(
      `SELECT id::text, cle_immeuble AS cle, libelle, code_postal, commune, ${avec476 ? 'nom, hors_copropriete AS hors' : 'NULL::text AS nom, NULL::boolean AS hors'} FROM gestion_copropriete`),
    query<{ copro: string; cle: string; libelle: string; code_postal: string | null; commune: string | null }>(
      'SELECT copropriete_id::text AS copro, cle_immeuble AS cle, libelle, code_postal, commune FROM gestion_copropriete_adresse WHERE retire_le IS NULL ORDER BY id'),
    query<{ copro: string; id: string; nom: string; ville: string | null }>(
      `SELECT cs.copropriete_id::text AS copro, s.id::text, s.nom, s.ville FROM gestion_copropriete_syndic cs JOIN gestion_syndic s ON s.id = cs.syndic_id AND s.supprime_le IS NULL
        WHERE cs.fin IS NULL`),
  ]);
  const parCle = new Map(copros.map((c) => [c.cle, c]));
  const principaleDe = new Map<string, string>(); // clé d'une adresse secondaire → clé de sa copropriété
  const coproParId = new Map(copros.map((c) => [c.id, c]));
  for (const a of sec) { const c = coproParId.get(a.copro); if (c !== undefined && !principaleDe.has(a.cle)) principaleDe.set(a.cle, c.cle); }
  interface Groupe { cle: string; libelle: string; cp: string | null; commune: string | null; biens: (boolean | null)[] }
  const groupes = new Map<string, Groupe>();
  for (const l of lots) {
    const libelle = immeubleDuBien(l);
    const k0 = cleImmeuble(libelle);
    if (k0 === '') continue;
    // une adresse SECONDAIRE en cours appartient à sa copropriété, même si une copropriété homonyme existe (règle de la fiche syndic)
    const k = principaleDe.get(k0) ?? k0;
    const g = groupes.get(k) ?? { cle: k, libelle: parCle.get(k)?.libelle ?? libelle, cp: null, commune: null, biens: [] };
    if (g.cp === null && (l.code_postal ?? '').trim() !== '') g.cp = l.code_postal;
    if (g.commune === null && (l.commune ?? '').trim() !== '') g.commune = l.commune;
    g.biens.push(l.copropriete);
    groupes.set(k, g);
  }
  for (const c of copros) if (!groupes.has(c.cle) && !principaleDe.has(c.cle)) groupes.set(c.cle, { cle: c.cle, libelle: c.libelle, cp: c.code_postal, commune: c.commune, biens: [] });
  const out: LigneCopropriete[] = [];
  for (const g of groupes.values()) {
    const c = parCle.get(g.cle);
    const s = c === undefined ? undefined : syn.find((x) => x.copro === c.id);
    const adresses = [adresseImmeuble(g.libelle, c?.code_postal ?? g.cp, c?.commune ?? g.commune),
      ...(c === undefined ? [] : sec.filter((a) => a.copro === c.id).map((a) => adresseImmeuble(a.libelle, a.code_postal, a.commune)))];
    const nom = (c?.nom ?? '').trim() || g.libelle;
    const syndic = s === undefined ? null : { id: Number(s.id), nom: s.nom, ville: s.ville };
    out.push({ immeuble: g.libelle, cle: g.cle, nom, adresses, syndic, nbBiens: g.biens.length, hors: horsDansLaListe(c?.hors === true, g.biens), declaree: c !== undefined,
      codePostal: c?.code_postal ?? g.cp, commune: c?.commune ?? g.commune,
      cherchable: cherchableDe([nom, ...adresses, syndic?.nom, syndic?.ville]) });
  }
  return out.sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true, sensitivity: 'base' }));
}
