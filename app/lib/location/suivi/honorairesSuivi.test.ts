import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

// La trace telle que la vraie (une colonne de plus, numérotée à partir de `depart`) : la base simulée vérifie la numérotation des paramètres.
vi.mock('../../gestion/traceJournal', () => ({ colonnesTrace: async (o: { sujet: string }, depart: number) => ({ colonnes: ', sujet', marques: `, $${depart}`, valeurs: [o.sujet] }) }));
vi.mock('../sondeLocation', () => ({ colonneExisteMemo: async () => true }));

import {
  ecartsAvecLaLigne, honorairesDuFormulaire, motEcart, planHonorairesLigne, totalHonorairesHt, ttcDuFormulaireLu, ttcSuiviAvecFormulaire,
} from './formulaireVersSuivi';
import { ACTION_JOURNAL_HONORAIRES, ACTION_JOURNAL_LIGNE_CREEE, COMMENTAIRE_LIGNE_A_QUALIFIER, creerLigneAQualifier, honorairesDuBail, RefusHonorairesSuivi, synchroniserHonorairesSuivi } from './honorairesSuiviRepo';
import { ligneLocationCa, totauxLocation } from '../../transaction/locationCa';
import type { ActiviteLue } from './tableauBord';
import type { RequeteTx } from '../../db/client';

/**
 * ══ 🔴🔴 (Arno, 30/11/2026, 14h55) « On ne doit pas saisir deux fois la même information, donc quand les honoraires sont connues et autres
 * informations financières, il faut qu'elles nourrissent tout le suivi déjà construit. » ═══════════════════════════════════════════════════════
 * Le cas d'Arno (PASGRIMAUD) : un propriétaire déjà en base, un 2ᵉ bien, son formulaire locataire rempli (honoraires propriétaire 500 € TTC =
 * 416,67 € HT, honoraires d'agence 272,34 € TTC = 226,95 € HT) — et la ligne du Suivi de ce bail restée vide, donc absente du chiffre d'affaires.
 * Les épreuves passent par une base SIMULÉE (la ligne du Suivi, les formulaires, le journal) et par la fonction du reporting elle-même.
 */
interface LigneSimulee { id: number; bail_id: number; type: 'bail' | 'avenant' | 'gestion_seule'; annule: boolean; p: number; l: number; modifie_par: string | null }
interface FormulaireSimule { id: number; bail_id: number; total: string | null; agence: number | null }
interface BailSimule { id: number; entree: string | null; lot_id: number; en_place: boolean }
let baux: BailSimule[] = [];
let importees: { id: number }[] = [];
let creees: unknown[][] = [];
let lignes: LigneSimulee[] = [];
let formulaires: FormulaireSimule[] = [];
let journal: { entite: string; id: number; action: string; avant: string; apres: string; commentaire: string }[] = [];
let ecritures = 0;
const norme = (sql: string): string => sql.replace(/\s+/g, ' ');
const q = (async (sql: string, p: unknown[] = []) => {
  const s = norme(sql);
  // Comme PostgreSQL : chaque paramètre numéroté doit exister, et chaque valeur passée doit servir.
  const n = Math.max(0, ...[...s.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
  if (n !== p.length) throw new Error(`paramètres : $${n} dans la requête, ${p.length} valeur(s) — ${s.slice(0, 80)}`);
  if (s.includes('FROM gestion_location_activite') && s.includes('FOR UPDATE')) {
    const r = lignes.filter((x) => x.bail_id === p[0] && x.type === 'bail' && !x.annule).sort((a, b) => a.id - b.id)[0];
    return { rows: r === undefined ? [] : [{ id: String(r.id), p: r.p.toFixed(2), l: r.l.toFixed(2) }], rowCount: r === undefined ? 0 : 1 };
  }
  if (s.startsWith('UPDATE gestion_location_activite SET hono_proprietaire_ht')) {
    ecritures += 1;
    const r = lignes.find((x) => x.id === p[0])!;
    if (p[1] !== null) r.p = Number(p[1]);
    if (p[2] !== null) r.l = Number(p[2]);
    r.modifie_par = String(p[3]);
    return { rows: [], rowCount: 1 };
  }
  if (s.startsWith('INSERT INTO gestion_journal')) {
    journal.push({ entite: s.includes("'location_activite'") ? 'location_activite' : '?', id: Number(p[0]), action: String(p[1]), avant: String(p[2]), apres: String(p[3]), commentaire: String(p[4]) });
    return { rows: [], rowCount: 1 };
  }
  if (s.includes('FROM gestion_bail b JOIN gestion_annuaire_lot l')) {
    const b = baux.find((x) => x.id === p[0]);
    return { rows: b === undefined ? [] : [{ entree: b.entree, lot_id: String(b.lot_id), en_place: b.en_place, proprietaire_id: '357', proprio: 'PASGRIMAUD Aymeric' }] };
  }
  if (s.startsWith('SELECT 1 FROM gestion_location_activite WHERE bail_id = $1 AND type IN')) {
    const r = lignes.filter((x) => x.bail_id === p[0] && (x.type === 'bail' || x.type === 'gestion_seule') && !x.annule);
    return { rows: r.map(() => ({ '?column?': 1 })) };
  }
  if (s.startsWith('WITH noms AS')) return { rows: importees.map((x) => ({ id: String(x.id), date: '2026-11-30', loc: 'x', prop: 'y', ca: '0', meme_bien: true })) };
  if (s.includes('FROM gestion_annuaire_occupation o JOIN gestion_annuaire_locataire lo')) return { rows: [{ id: '585', libelle: 'Léa LOCATAIRE' }] };
  if (s.includes('FROM admin_utilisateur WHERE id = $1')) return { rows: p[0] === 4 ? [{ libelle: 'Jean-Baptiste PONS' }] : [] };
  if (s.startsWith('INSERT INTO gestion_location_activite')) {
    creees.push(p);
    const id = 900 + creees.length;
    lignes.push({ id, bail_id: Number(p[1]), type: 'bail', annule: false, p: Number(p[7]), l: Number(p[8]), modifie_par: null });
    return { rows: [{ id: String(id) }] };
  }
  if (s.includes('FROM gestion_location_conditions_entree')) {
    const f = formulaires.filter((x) => x.bail_id === p[0]).sort((a, b) => b.id - a.id)[0];
    return { rows: f === undefined ? [] : [{ p: f.total, a: f.agence === null ? null : String(f.agence) }], rowCount: f === undefined ? 0 : 1 };
  }
  throw new Error(`requête inattendue : ${s}`);
}) as unknown as RequeteTx;
const AUTEUR = { id: 2, libelle: 'Alexandra DA SILVA' };
beforeEach(() => { lignes = []; formulaires = []; journal = []; ecritures = 0; baux = []; importees = []; creees = []; });

/** Le formulaire d'Arno : 500 € TTC propriétaire (416,67 € HT), 272,34 € TTC d'agence (226,95 € HT). */
const FORMULAIRE = { totalProprietaireTtc: '500.00', honorairesAgenceCentimes: 27234 };

/** La ligne du Suivi telle que le reporting la lit (les montants de la base simulée). */
const lue = (l: LigneSimulee, o: Partial<ActiviteLue> = {}): ActiviteLue => ({
  id: l.id, type: l.type, dateSignature: '2026-11-30', dateSupposee: false, libelleProprietaire: 'PASGRIMAUD', libelleLocataire: 'LOCATAIRE',
  honoProprietaireHt: l.p, honoLocataireHt: l.l, primeSaisie: null, mandatGestion: false, categoriePrime: null, apporteurId: null, apporteurNom: null,
  apporteurTaux: null, commissionSaisie: null, negociateurId: 5, negociateurLibelle: 'Alexandra DA SILVA', avecGestion: true, origineProprietaire: 'deja',
  origineLocataire: null, loyerHc: null, charges: null, assurance: null, parking: false, vacanceJours: null, rattachement: 'rattache', lotId: 448,
  bailId: l.bail_id, source: 'saisie', lots: [], locataires: [], ...o,
});
const CTX = { regles: [{ depuis: '2019-01-01', tauxNegociateur: 0.15, primeLogement: 150, primeParking: 15 }], apporteurs: [] };

describe('la règle : TTC du formulaire ÷ 1,2 au centime ; total toujours calculé', () => {
  it('500 € TTC → 416,67 € HT ; 272,34 € TTC → 226,95 € HT ; le total = la somme (643,62 €)', () => {
    const f = honorairesDuFormulaire(FORMULAIRE);
    expect(f).toEqual({ proprietaireHt: 416.67, locataireHt: 226.95 });
    expect(totalHonorairesHt(f.proprietaireHt!, f.locataireHt!)).toBe(643.62);
    expect(totalHonorairesHt(0.1, 0.2)).toBe(0.3);
  });
  it('un formulaire qui ne dit rien (surface inconnue, aucune somme) ne touche rien', () => {
    expect(honorairesDuFormulaire({ totalProprietaireTtc: null, honorairesAgenceCentimes: null })).toEqual({ proprietaireHt: null, locataireHt: null });
    expect(planHonorairesLigne({ proprietaireHt: 300, locataireHt: 0 }, { proprietaireHt: null, locataireHt: null })).toEqual({ remplir: [], differents: [] });
  });
  it('case vide (0) → remplir ; même montant au centime → rien ; autre montant → différent', () => {
    const plan = planHonorairesLigne({ proprietaireHt: 0, locataireHt: 200 }, { proprietaireHt: 416.67, locataireHt: 226.95 });
    expect(plan.remplir.map((e) => e.colonne)).toEqual(['hono_proprietaire_ht']);
    expect(plan.differents.map(motEcart)).toEqual(['Honoraires locataire HT : 200,00 € → 226,95 €']);
    expect(planHonorairesLigne({ proprietaireHt: 416.67, locataireHt: 226.95 }, { proprietaireHt: 416.666, locataireHt: 226.95 })).toEqual({ remplir: [], differents: [] });
  });
});

describe('🔴 propriétaire existant, 2ᵉ bien : la ligne vide du Suivi se remplit et le reporting compte les honoraires', () => {
  it('le formulaire enregistré remplit la ligne (sans question), journalisé ; le CA passe de 0 à 643,62 € HT (772,34 € TTC), CRITERIMMO, novembre 2026', async () => {
    lignes = [{ id: 711, bail_id: 549, type: 'bail', annule: false, p: 0, l: 0, modifie_par: null }];
    expect(totauxLocation([ligneLocationCa(lue(lignes[0]), CTX)]).ca).toEqual({ htC: 0, ttcC: 0 });
    const r = await synchroniserHonorairesSuivi(q, 549, honorairesDuFormulaire(FORMULAIRE), AUTEUR);
    expect(r.ecrits.map((e) => [e.colonne, e.avant, e.apres])).toEqual([['hono_proprietaire_ht', 0, 416.67], ['hono_locataire_ht', 0, 226.95]]);
    expect(lignes[0]).toMatchObject({ p: 416.67, l: 226.95, modifie_par: 'Alexandra DA SILVA' });
    expect(journal.map((j) => [j.entite, j.id, j.action])).toEqual([['location_activite', 711, ACTION_JOURNAL_HONORAIRES], ['location_activite', 711, ACTION_JOURNAL_HONORAIRES]]);
    expect(journal[0].commentaire).toContain('(case vide)');
    const l = ligneLocationCa(lue(lignes[0]), CTX);
    expect([l.annee, l.mois, l.proprietaireC.htC, l.locataireC.htC]).toEqual([2026, 11, 41667, 22695]);
    expect(totauxLocation([l]).ca).toEqual({ htC: 64362, ttcC: 77234 });
  });
  it('la ligne CRÉÉE ensuite pour ce bail (bloc « Suivi commercial ») trouve les honoraires du dernier formulaire', async () => {
    formulaires = [{ id: 17, bail_id: 549, total: '450.00', agence: 20000 }, { id: 18, bail_id: 549, total: '500.00', agence: 27234 }];
    const f = await honorairesDuBail(q, 549);
    expect(f).toEqual(FORMULAIRE);
    expect(honorairesDuFormulaire(f!)).toEqual({ proprietaireHt: 416.67, locataireHt: 226.95 });
    expect(await honorairesDuBail(q, 999)).toBeNull();
  });
  it('un bail sans ligne du Suivi : rien n’est inventé, rien n’est écrit', async () => {
    expect(await synchroniserHonorairesSuivi(q, 549, honorairesDuFormulaire(FORMULAIRE), AUTEUR)).toEqual({ ligneId: null, ecrits: [] });
    expect([ecritures, journal.length]).toEqual([0, 0]);
  });
  it('jamais un « Mandat de gestion seul » (sans honoraire de location), jamais un avenant, jamais une ligne annulée', async () => {
    lignes = [{ id: 1, bail_id: 549, type: 'gestion_seule', annule: false, p: 0, l: 0, modifie_par: null },
      { id: 2, bail_id: 549, type: 'avenant', annule: false, p: 0, l: 0, modifie_par: null },
      { id: 3, bail_id: 549, type: 'bail', annule: true, p: 0, l: 0, modifie_par: null }];
    expect((await synchroniserHonorairesSuivi(q, 549, honorairesDuFormulaire(FORMULAIRE), AUTEUR)).ecrits).toEqual([]);
    expect(lignes.every((x) => x.p === 0 && x.l === 0)).toBe(true);
  });
});

describe('🔴 nouveau propriétaire (« Nouveau locataire ») : rien ne change', () => {
  it('la ligne porte déjà les honoraires du formulaire (même saisie) : aucune écriture, aucun journal ; le CA est le même', async () => {
    lignes = [{ id: 96, bail_id: 221, type: 'bail', annule: false, p: 416.67, l: 226.95, modifie_par: null }];
    const avant = totauxLocation([ligneLocationCa(lue(lignes[0]), CTX)]).ca;
    expect(await synchroniserHonorairesSuivi(q, 221, honorairesDuFormulaire(FORMULAIRE), AUTEUR)).toEqual({ ligneId: 96, ecrits: [] });
    expect([ecritures, journal.length, lignes[0].modifie_par]).toEqual([0, 0, null]);
    expect(totauxLocation([ligneLocationCa(lue(lignes[0]), CTX)]).ca).toEqual(avant);
  });
});

describe('🔴 ligne déjà remplie à la main, autre montant : la confirmation est exigée, rien n’est écrasé', () => {
  it('sans confirmation : refus (« ancienne → nouvelle »), ligne et journal intacts — la transaction de l’appelant est annulée', async () => {
    lignes = [{ id: 50, bail_id: 549, type: 'bail', annule: false, p: 300, l: 0, modifie_par: null }];
    const e = await synchroniserHonorairesSuivi(q, 549, honorairesDuFormulaire(FORMULAIRE), AUTEUR).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(RefusHonorairesSuivi);
    expect((e as RefusHonorairesSuivi).ecarts.map(motEcart)).toEqual(['Honoraires propriétaire HT : 300,00 € → 416,67 €']);
    expect((e as RefusHonorairesSuivi).message).toContain('rien n’a été enregistré');
    // la case vide d'à côté n'est pas remplie non plus : tout ou rien
    expect([lignes[0].p, lignes[0].l, ecritures, journal.length]).toEqual([300, 0, 0, 0]);
  });
  it('avec la confirmation (une seule) : les deux cases écrites, le remplacement dit au journal', async () => {
    lignes = [{ id: 50, bail_id: 549, type: 'bail', annule: false, p: 300, l: 0, modifie_par: null }];
    const r = await synchroniserHonorairesSuivi(q, 549, honorairesDuFormulaire(FORMULAIRE), AUTEUR, { confirmer: true });
    expect(r.ecrits.length).toBe(2);
    expect([lignes[0].p, lignes[0].l, ecritures]).toEqual([416.67, 226.95, 1]);
    expect(journal.map((j) => j.commentaire.includes('(case vide)') ? 'vide' : 'remplacé').sort()).toEqual(['remplacé', 'vide']);
    expect(journal.find((j) => j.avant.startsWith('Honoraires propriétaire'))?.commentaire).toContain('(remplacement confirmé) — Honoraires propriétaire HT : 300,00 € → 416,67 €');
  });
});

describe('l’écran : le bloc « Suivi commercial » montre les honoraires du formulaire', () => {
  it('cases vides de la ligne → le formulaire ; case remplie → la ligne (sauf si on vient de la changer dans le formulaire)', () => {
    const f = ttcDuFormulaireLu(FORMULAIRE);
    expect(f).toEqual({ proprietaire: 500, locataire: 272.34 });
    expect(ttcSuiviAvecFormulaire({ proprietaire: '', locataire: '0,00' }, f)).toEqual({ proprietaire: '500,00', locataire: '272,34' });
    expect(ttcSuiviAvecFormulaire({ proprietaire: '360,00', locataire: '' }, f)).toEqual({ proprietaire: '360,00', locataire: '272,34' });
    expect(ttcSuiviAvecFormulaire({ proprietaire: '360,00', locataire: '' }, f, new Set(['proprietaire']))).toEqual({ proprietaire: '500,00', locataire: '272,34' });
    expect(ttcSuiviAvecFormulaire({ proprietaire: '360,00', locataire: '' }, null)).toEqual({ proprietaire: '360,00', locataire: '' });
  });
  it('la fenêtre « ancienne → nouvelle » de l’écran dit exactement ce que le serveur exigerait', () => {
    expect(ecartsAvecLaLigne({ proprietaire: '300,00', locataire: '0' }, ttcDuFormulaireLu(FORMULAIRE)).map(motEcart)).toEqual(['Honoraires propriétaire HT : 300,00 € → 416,67 €']);
    expect(ecartsAvecLaLigne({ proprietaire: '416,67', locataire: '226,95' }, ttcDuFormulaireLu(FORMULAIRE))).toEqual([]);
    expect(ecartsAvecLaLigne(null, ttcDuFormulaireLu(FORMULAIRE))).toEqual([]);
  });
});

describe('🔴 tous les chemins qui écrivent le formulaire nourrissent la ligne, dans leur transaction', () => {
  const lire = (f: string): string => readFileSync(f, 'utf8').replace(/\s+/g, ' ');
  it('l’écriture unique du formulaire (création ET modification) appelle la synchronisation, avec la confirmation reçue', () => {
    const src = lire('app/lib/location/conditionsEntreeRepo.ts');
    expect(src).toContain('await synchroniserHonorairesSuivi(q, bailId, honorairesDuFormulaire({ totalProprietaireTtc: total, honorairesAgenceCentimes: c.sommes.honorairesAgence }), auteur, { confirmer: suivi.confirmerHonorairesSuivi === true, creerSiAbsente: suivi.creerLigneSuivi !== false });');
    expect(src).toContain("if (e instanceof RefusHonorairesSuivi) return { etat: 'refus', motif: e.message, ecartsSuivi: e.ecarts };");
  });
  it('le Dossier de location, la fiche du locataire et la fiche Gestion transmettent la confirmation', () => {
    expect(lire('app/lib/location/dossierLocationRepo.ts')).toContain('confirmerHonorairesSuivi: brutRecu.confirmerHonorairesSuivi === true');
    expect(lire('app/lib/location/conditionsFicheLocataireRepo.ts')).toContain('corps.confirmerHonorairesSuivi === true ? { confirmerHonorairesSuivi: true }');
    expect(lire('app/(admin)/api/admin/gestion/annuaire/location/route.ts')).toContain('{ confirmerHonorairesSuivi: corps.confirmerHonorairesSuivi === true }');
  });
  it('une ligne NOUVELLE dont une case arrive vide prend le formulaire (jamais un mandat de gestion seul)', () => {
    const src = lire('app/lib/location/suivi/suiviRepo.ts');
    expect(src).toContain('const duFormulaire = seule || dejaLigne || !(await conditionsEntreeDisponible()) ? null : await honorairesDuBail(q, id);');
    expect(src).toContain("b.proprio ?? '', locs.rows.map((r) => r.libelle).join(', '), honoP, honoL,");
  });
});

describe('🔴 une seule fenêtre : la question « ancienne → nouvelle » n’est pas annoncée comme un échec', () => {
  it('la réponse qui porte les écarts : aucune annonce générale ; un vrai refus reste annoncé ; le succès aussi', async () => {
    const { annonceDeLaReponse } = await import('../confirmationEnregistrement');
    const base = { action: 'conditions-entree', corps: {}, statut: 200, fiche: null };
    expect(annonceDeLaReponse({ ...base, json: { etat: 'refus', motif: 'x', ecartsSuivi: [{ champ: 'Honoraires propriétaire HT', colonne: 'hono_proprietaire_ht', avant: 300, apres: 416.67 }] } })).toBeNull();
    expect(annonceDeLaReponse({ ...base, json: { etat: 'refus', motif: 'Loyer illisible.' } })?.sorte).toBe('erreur');
    expect(annonceDeLaReponse({ ...base, json: { etat: 'ok' } })?.sorte).toBe('succes');
  });
});

describe('🔴 (décision du 30/11/2026) un bail sans ligne du Suivi en reçoit une « À qualifier », dans la transaction du formulaire', () => {
  const PONS = { id: 4, libelle: 'jb.pons@sansvisavis.com' };
  it('créée : datée de l’entrée du bail, honoraires du formulaire, négociateur = qui enregistre, origine vide ; elle compte au reporting', async () => {
    baux = [{ id: 549, entree: '2026-11-30', lot_id: 448, en_place: false }];
    const r = await synchroniserHonorairesSuivi(q, 549, honorairesDuFormulaire(FORMULAIRE), PONS, { creerSiAbsente: true });
    expect(r.creee).toEqual({ ligneId: 901, motif: null });
    const [date, bail, lot, , , proprio, , p, l, negId, negLibelle, , commentaire] = creees[0];
    expect([date, bail, lot, proprio, p, l, negId, negLibelle, commentaire]).toEqual(['2026-11-30', 549, 448, 'PASGRIMAUD Aymeric', 416.67, 226.95, 4, 'Jean-Baptiste PONS', COMMENTAIRE_LIGNE_A_QUALIFIER]);
    expect(journal.map((j) => [j.id, j.action])).toEqual([[901, ACTION_JOURNAL_LIGNE_CREEE]]);
    expect(journal[0].apres).toContain('honoraires HT 416,67 € + 226,95 € = 643,62 €, négociateur Jean-Baptiste PONS');
    const l2 = ligneLocationCa(lue(lignes[0], { dateSignature: '2026-11-30' }), CTX);
    expect([l2.mois, totauxLocation([l2]).ca.htC]).toEqual([11, 64362]);
  });
  it('la ligne existe déjà : rien n’est créé, la règle « case vide / ancienne → nouvelle » s’applique', async () => {
    baux = [{ id: 549, entree: '2026-11-30', lot_id: 448, en_place: false }];
    lignes = [{ id: 711, bail_id: 549, type: 'bail', annule: false, p: 0, l: 0, modifie_par: null }];
    const r = await synchroniserHonorairesSuivi(q, 549, honorairesDuFormulaire(FORMULAIRE), PONS, { creerSiAbsente: true });
    expect([creees.length, r.ecrits.length, lignes[0].p]).toEqual([0, 2, 416.67]);
  });
  it('jamais pour un locataire en place, sans date d’entrée, ni quand une ligne importée décrit peut-être déjà la location', async () => {
    baux = [{ id: 1, entree: '2026-11-30', lot_id: 1, en_place: true }, { id: 2, entree: null, lot_id: 2, en_place: false }, { id: 3, entree: '2026-11-30', lot_id: 3, en_place: false }];
    expect((await creerLigneAQualifier(q, 1, honorairesDuFormulaire(FORMULAIRE), PONS, PONS)).motif).toContain('locataire en place');
    expect((await creerLigneAQualifier(q, 2, honorairesDuFormulaire(FORMULAIRE), PONS, PONS)).motif).toContain('date d’entrée');
    importees = [{ id: 77 }];
    expect((await creerLigneAQualifier(q, 3, honorairesDuFormulaire(FORMULAIRE), PONS, PONS)).motif).toContain('ligne importée');
    expect(creees.length).toBe(0);
  });
  it('sans l’option (« Nouveau locataire », qui crée la sienne juste après) : rien n’est créé', async () => {
    baux = [{ id: 549, entree: '2026-11-30', lot_id: 448, en_place: false }];
    await synchroniserHonorairesSuivi(q, 549, honorairesDuFormulaire(FORMULAIRE), PONS);
    expect(creees.length).toBe(0);
    expect(readFileSync('app/lib/location/portefeuilleRepo.ts', 'utf8')).toContain('auteur, bailId, { creerLigneSuivi: false });');
    expect(readFileSync('app/lib/location/conditionsEntreeRepo.ts', 'utf8')).toContain('creerSiAbsente: suivi.creerLigneSuivi !== false');
  });
});
