import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reglagesParDefaut, menuDuSuivi, type ReglagesSuivi } from './reglagesSuivis';
import { gabaritDepuisCode, libelleDuModele, modelesVivants, refusModeleBiblio, texteDuModele, type Bibliotheque } from './modelesMail';

/**
 * ══ 🔴🔴 (Arno, 03/12/2026) LES MODÈLES DE MAIL DES SUIVIS — base simulée (une petite table en mémoire) : rien n'est écrit pour de bon.
 *   · la suppression d'un modèle UTILISÉ par un réglage est BLOQUÉE tant qu'un remplaçant n'est pas choisi ; choisi, les réglages passent au remplaçant ;
 *   · la suppression est LOGIQUE : jamais de DELETE ; l'historique nomme toujours le modèle ; un envoi avec lui est refusé ;
 *   · un modèle ajouté entre dans les menus de SON suivi, et d'aucun autre ;
 *   · chaque geste écrit une version : qui, quand, l'ancienne et la nouvelle (le premier changement d'un modèle d'origine : l'ancienne = le texte du code). ══
 */
interface Rangee { id: number; suivi: string; cle: string | null; nom: string; reserve: string; origine: string; objet: string | null; corps: string | null; supprime: boolean; pour: string }
const h = vi.hoisted(() => ({ relancesAjoutees: [] as Record<string, unknown>[], table: [] as Rangee[], versions: [] as unknown[][], sql: [] as string[], reglages: null as unknown, ecritsReglages: [] as unknown[], chaines: [] as unknown[] }));
let seq = 100;
async function q(sql: string, p: unknown[] = []): Promise<{ rows: Record<string, unknown>[]; rowCount?: number }> {
  const s = sql.replace(/\s+/g, ' ').trim();
  h.sql.push(s);
  if (s.startsWith('SELECT id::text, cle, nom, reserve')) return { rows: h.table.filter((r) => r.suivi === p[0] && r.cle !== null).map((r) => ({ ...r, id: String(r.id) })) };
  if (s.startsWith("INSERT INTO gestion_suivi_modele (suivi, cle, origine, pour, nom, reserve, cree_par, modifie_par) VALUES ($1, $2, 'systeme'")) {
    if (!h.table.some((r) => r.suivi === p[0] && r.cle === p[1])) h.table.push({ id: ++seq, suivi: String(p[0]), cle: String(p[1]), origine: 'systeme', pour: String(p[2]), nom: String(p[3]), reserve: String(p[4]), objet: null, corps: null, supprime: false });
    return { rows: [] };
  }
  if (s.startsWith("INSERT INTO gestion_suivi_modele (suivi, cle, origine, pour, nom, reserve, objet, corps")) {
    const id = ++seq; h.table.push({ id, suivi: String(p[0]), cle: null, origine: 'perso', pour: String(p[1]), nom: String(p[2]), reserve: String(p[3]), objet: String(p[4]), corps: String(p[5]), supprime: false });
    return { rows: [{ id: String(id) }] };
  }
  if (s.startsWith('UPDATE gestion_suivi_modele SET cle = $2')) { h.table.find((r) => r.id === p[0])!.cle = String(p[1]); return { rows: [], rowCount: 1 }; }
  if (s.startsWith('UPDATE gestion_suivi_modele SET objet = $2, corps = $3')) { const r = h.table.find((x) => x.id === p[0])!; r.objet = p[1] as string | null; r.corps = p[2] as string | null; return { rows: [], rowCount: 1 }; }
  if (s.startsWith('UPDATE gestion_suivi_modele SET nom = $2')) { const r = h.table.find((x) => x.id === p[0])!; r.nom = String(p[1]); r.reserve = String(p[2]); r.objet = String(p[3]); r.corps = String(p[4]); return { rows: [], rowCount: 1 }; }
  if (s.startsWith('UPDATE gestion_suivi_modele SET supprime_le = now()')) { h.table.find((x) => x.id === p[0])!.supprime = true; return { rows: [], rowCount: 1 }; }
  if (s.startsWith('INSERT INTO gestion_suivi_modele_version')) { h.versions.push(p); return { rows: [] }; }
  if (s.startsWith('SELECT nouvel_objet AS o')) { const v = h.versions.find((x) => x[0] === p[0] && (x[3] === 'creation' || x[3] === 'duplication')); return { rows: v ? [{ o: v[10], c: v[11] }] : [] }; }
  if (s.startsWith('SELECT jours_avant')) {
    const r = h.reglages as ReglagesSuivi;
    return { rows: [{ jours_avant: r.joursAvant, heure_debut: r.heureDebut, heure_fin: r.heureFin, report_jour_ouvre: r.reportJourOuvre, modele_premier: r.modelePremier, relances_actives: false,
      periodicites: r.periodicites, echeance_mois_jour: r.echeanceMoisJour, jours_fenetre: r.joursFenetre, lancement: r.lancement, cadence_alerte_jours: r.cadenceAlerteJours }] };
  }
  // 🔴 (04/12/2026) la frise enregistrée : pas de table → la configuration de départ
  if (s.startsWith("SELECT to_regclass('public.gestion_suivi_categories')")) return { rows: [{ ok: false }] };
  // 🔴 (04/12/2026, 546) les chaînes d'escalade : aucune en base (les chaînes de départ) ; une écrite est rejouée
  if (s.startsWith('SELECT pour, etapes, renvoi_jours FROM gestion_suivi_chaine')) return { rows: h.chaines as Record<string, unknown>[] };
  if (s.startsWith('INSERT INTO gestion_suivi_chaine')) { h.ecritsReglages.push([s.slice(0, 50), p]); return { rows: [] }; }
  if (s.startsWith('SELECT r.modele, r.delai_jours')) {
    // 🔴 (543) les lignes d'origine, et celles des modèles AJOUTÉS encore vivants (la requête le dit : EXISTS … supprime_le IS NULL)
    const vivants = new Set(h.table.filter((r) => r.cle !== null && !r.supprime).map((r) => r.cle));
    return { rows: [...(h.reglages as ReglagesSuivi).relances.map((x) => ({ modele: x.modele, delai_jours: x.delaiJours, max_relances: x.maxRelances, modele_relance: x.modeleRelance, actif: true })),
      ...h.relancesAjoutees.filter((x) => vivants.has(String(x.modele)))] };
  }
  if (s.startsWith('INSERT INTO gestion_suivi_reglage_relance (suivi, modele, delai_jours, max_relances, modele_relance, actif, modifie_par)')) {
    h.relancesAjoutees.push({ modele: p[1], delai_jours: p[2], max_relances: p[3], modele_relance: p[1], actif: false }); return { rows: [] };
  }
  if (s.startsWith('INSERT INTO gestion_suivi_reglage ') || s.startsWith('INSERT INTO gestion_suivi_reglage_relance') || s.startsWith('INSERT INTO gestion_suivi_reglage_journal')) { h.ecritsReglages.push([s.slice(0, 50), p]); return { rows: [] }; }
  throw new Error(`requête non prévue : ${s.slice(0, 120)}`);
}
vi.mock('../db/client', () => ({ query: (s: string, p?: unknown[]) => q(s, p), withTransaction: async (f: (x: typeof q) => unknown) => f(q) }));
vi.mock('../location/sondeLocation', () => ({ colonneExisteMemo: async () => true }));
const repo = await import('./modelesMailRepo');
const { lireReglagesSuivi } = await import('./reglagesSuivisRepo');
const AUTEUR = { id: 5, libelle: '_TEST a.jorel' };
const biblio = (suivi: Bibliotheque['suivi']): Bibliotheque => ({ suivi, modeles: h.table.filter((r) => r.suivi === suivi && r.cle !== null).map((r) => ({ id: r.id, cle: r.cle!, nom: r.nom,
  reserve: r.reserve as never, origine: r.origine as never, objet: r.objet, corps: r.corps, supprime: r.supprime })) });
beforeEach(() => { h.chaines = []; h.relancesAjoutees = []; h.table = []; h.versions = []; h.sql = []; h.ecritsReglages = []; h.reglages = reglagesParDefaut('assurance_locataire'); });

describe('🔴🔴 la suppression d’un modèle utilisé par un réglage', () => {
  it('le PREMIER MAIL : BLOQUÉE sans remplaçant, rien n’est écrit, la raison le dit', async () => {
    const r = await repo.supprimerModele('assurance_locataire', 'rappel', undefined, AUTEUR);
    expect(r).toMatchObject({ etat: 'remplacement_requis', usages: { premier: true, relances: [] } });
    expect((r as { motif: string }).motif).toContain('le premier mail');
    expect(h.sql.filter((x) => /^(INSERT|UPDATE|DELETE)/.test(x))).toEqual([]);
  });
  it('🔴🔴 (Arno, 04/12/2026) une RELANCE : supprimée sans remplaçant, elle SORT de la chaîne (journalisé) ; jamais de DELETE', async () => {
    const x = await repo.supprimerModele('assurance_locataire', 'relance', undefined, AUTEUR);
    expect(x).toEqual({ etat: 'ok', cle: 'relance' });
    expect(h.table.find((r) => r.cle === 'relance')?.supprime).toBe(true);
    const journal = h.ecritsReglages.filter((y) => String((y as unknown[])[0]).startsWith('INSERT INTO gestion_suivi_reglage_journal')).map((y) => ((y as unknown[])[1] as unknown[]).slice(1, 5));
    expect(journal.find((y) => y[0] === 'chaine.locataire')?.[3]).not.toContain('Relance — attestation à transmettre');
    expect(h.sql.some((y) => y.startsWith('DELETE'))).toBe(false);
  });
  it('un remplaçant hors du menu du suivi : toujours bloquée', async () => {
    expect((await repo.supprimerModele('assurance_locataire', 'rappel', 'rappel', AUTEUR)).etat).toBe('remplacement_requis');
    expect((await repo.supprimerModele('assurance_locataire', 'rappel', 'perso_99', AUTEUR)).etat).toBe('remplacement_requis');
  });
  it('avec un remplaçant : les réglages passent au remplaçant (journalisé), puis le modèle est marqué supprimé — jamais de DELETE', async () => {
    expect(await repo.supprimerModele('assurance_locataire', 'rappel', 'relance', AUTEUR)).toEqual({ etat: 'ok', cle: 'rappel' });
    const journal = h.ecritsReglages.filter((x) => String((x as unknown[])[0]).startsWith('INSERT INTO gestion_suivi_reglage_journal')).map((x) => ((x as unknown[])[1] as unknown[]).slice(1, 5));
    expect(journal[0]).toEqual(['modelePremier', 'Premier mail : modèle', 'Rappel — attestation d’assurance habitation', 'Relance — attestation à transmettre']);
    // 🔴 (04/12/2026) la chaîne : le remplaçant (une relance) devient le premier mail et sort des relances — il n'y figure qu'une fois
    expect(journal.find((x) => x[0] === 'chaine.locataire')?.[3]).toBe('① Relance — attestation à transmettre (1 envoi, 15 j avant la date anniversaire) → ② Attestation non reçue — urgence (1 envoi, 1 j après la date anniversaire) → ③ 2e relance — attestation non reçue (1 envoi, 15 j après) → ④ Relance n°… — attestation toujours non reçue (15 j après ; puis tous les 15 j, 3 fois)');
    expect(h.table.find((r) => r.cle === 'rappel')?.supprime).toBe(true);
    expect(h.sql.some((x) => x.startsWith('DELETE'))).toBe(false);
    expect(h.versions.map((v) => v[3])).toEqual(['suppression']);
  });
  it('un modèle non utilisé par un réglage (« Suite à appel ») : supprimé sans remplaçant ; un modèle prérempli, son propre modèle de relance, est « utilisé »', async () => {
    expect(await repo.supprimerModele('assurance_locataire', 'appel_message', undefined, AUTEUR)).toEqual({ etat: 'ok', cle: 'appel_message' });
    // 🔴🔴 (04/12/2026) une relance (l'urgence) : supprimable sans remplaçant, elle sort de la chaîne
    expect((await repo.supprimerModele('assurance_locataire', 'depasse', undefined, AUTEUR)).etat).toBe('ok');
  });
});

describe('🔴🔴 la suppression est LOGIQUE : l’historique reste lisible', () => {
  it('le modèle supprimé disparaît des listes et des menus, l’historique le nomme toujours ; un envoi avec lui est refusé', async () => {
    const cree = await repo.enregistrerModele('assurance_locataire', { nom: '_TEST modèle', reserve: 'rappel', objet: 'Objet {adresse_bien}', corps: 'Corps {date_echeance}' }, AUTEUR);
    const cle = (cree as { cle: string }).cle;
    expect(cle).toMatch(/^perso_\d+$/);
    await repo.supprimerModele('assurance_locataire', cle, undefined, AUTEUR);
    const b = biblio('assurance_locataire');
    expect(modelesVivants('assurance_locataire', b).some((m) => m.cle === cle)).toBe(false);
    expect(menuDuSuivi('assurance_locataire', b)).not.toContain(cle);
    expect(libelleDuModele('assurance_locataire', cle, b)).toBe('_TEST modèle (supprimé)');
    expect(refusModeleBiblio('assurance_locataire', cle, { categorieSuivi: 'alerte' }, b)).toContain('a été supprimé');
    // un modèle d'origine supprimé : son libellé d'origine dans l'historique
    await repo.supprimerModele('assurance_locataire', 'appel_message', undefined, AUTEUR);
    expect(libelleDuModele('assurance_locataire', 'appel_message', biblio('assurance_locataire'))).toBe('Suite à appel — message laissé');
    expect(texteDuModele('assurance_locataire', 'appel_message', { logement: 'x', aujourdhui: '2027-01-01', echeance: '2026-12-01' }, biblio('assurance_locataire'))).toBeNull();
  });
});

describe('🔴🔴 un modèle ajouté : dans les menus de SON suivi seulement', () => {
  it('« Modèle de mail utilisé » et « Modèle de relance » du suivi le proposent ; l’autre suivi, non ; la fenêtre le propose dans sa catégorie', async () => {
    const cle = ((await repo.enregistrerModele('assurance_pno', { nom: '_TEST modèle', reserve: 'urgence', objet: 'PNO {adresse_bien}', corps: 'Retard : {jours_de_retard}' }, AUTEUR)) as { cle: string }).cle;
    expect(cle).toMatch(/^p_perso_\d+$/); // la PNO s'adresse au propriétaire
    expect(menuDuSuivi('assurance_pno', biblio('assurance_pno'))).toContain(cle);
    expect(menuDuSuivi('assurance_locataire', biblio('assurance_locataire'))).not.toContain(cle);
    expect(menuDuSuivi('entretiens', biblio('entretiens'))).not.toContain(cle);
    expect(refusModeleBiblio('assurance_pno', cle, { categorieSuivi: 'depasse' }, biblio('assurance_pno'))).toBeNull();
    expect(refusModeleBiblio('assurance_pno', cle, { categorieSuivi: 'alerte' }, biblio('assurance_pno'))).toContain('ne convient plus');
    expect(texteDuModele('assurance_pno', cle, { logement: '5 rue _TEST', aujourdhui: '2027-01-11', echeance: '2027-01-01' }, biblio('assurance_pno'))).toEqual({ objet: 'PNO 5 rue _TEST', texte: 'Retard : 10 jours' });
  });
  it('un nom déjà pris, une catégorie absente : refusé', async () => {
    expect(await repo.enregistrerModele('assurance_locataire', { nom: 'Relance — attestation à transmettre', reserve: 'rappel', objet: 'o', corps: 'c' }, AUTEUR)).toMatchObject({ etat: 'refus' });
    expect(await repo.enregistrerModele('assurance_locataire', { nom: '_TEST modèle', objet: 'o', corps: 'c' }, AUTEUR)).toEqual({ etat: 'refus', motif: 'Choisissez la catégorie du modèle.' });
  });
});

describe('🔴🔴 la traçabilité des versions', () => {
  it('le premier changement d’un modèle d’origine : l’ancienne version est le texte du code (champs de fusion) ; le modèle prend le nouveau texte', async () => {
    const g = gabaritDepuisCode('assurance_locataire', 'relance')!;
    await repo.enregistrerModele('assurance_locataire', { cle: 'relance', objet: 'Nouvel objet {adresse_bien}', corps: 'Nouveau corps' }, AUTEUR);
    expect(h.versions).toHaveLength(1);
    const v = h.versions[0];
    expect([v[3], v[6], v[7], v[10], v[11], v[14]]).toEqual(['modification', g.objet, g.corps, 'Nouvel objet {adresse_bien}', 'Nouveau corps', '_TEST a.jorel']);
    expect(texteDuModele('assurance_locataire', 'relance', { logement: '9 rue _TEST', aujourdhui: '2027-01-01', echeance: '2027-01-20' }, biblio('assurance_locataire'))).toEqual({ objet: 'Nouvel objet 9 rue _TEST', texte: 'Nouveau corps' });
  });
  it('« Revenir au texte d’origine » : le texte du code revient (ses variantes), la version remplacée est conservée', async () => {
    await repo.enregistrerModele('assurance_locataire', { cle: 'relance', objet: 'A', corps: 'B' }, AUTEUR);
    await repo.revenirAuTexteOrigine('assurance_locataire', 'relance', AUTEUR);
    expect(h.versions.map((v) => [v[3], v[6], v[7]])).toEqual([['modification', gabaritDepuisCode('assurance_locataire', 'relance')!.objet, gabaritDepuisCode('assurance_locataire', 'relance')!.corps], ['retour_origine', 'A', 'B']]);
    expect(h.table.find((r) => r.cle === 'relance')).toMatchObject({ objet: null, corps: null });
  });
  it('un modèle ajouté modifié : ancien nom, ancienne catégorie, ancien texte ; dupliqué : une création « duplication » de la même catégorie', async () => {
    const cle = ((await repo.enregistrerModele('assurance_locataire', { nom: '_TEST modèle', reserve: 'appel', objet: 'o1', corps: 'c1' }, AUTEUR)) as { cle: string }).cle;
    await repo.enregistrerModele('assurance_locataire', { cle, nom: '_TEST modèle', reserve: 'rappel', objet: 'o2', corps: 'c2' }, AUTEUR);
    expect(h.versions.map((v) => [v[3], v[4], v[5], v[6], v[7], v[9], v[10], v[11]])).toEqual([
      ['creation', null, null, null, null, 'appel', 'o1', 'c1'], ['modification', '_TEST modèle', 'appel', 'o1', 'c1', 'rappel', 'o2', 'c2']]);
    const copie = await repo.dupliquerModele('assurance_locataire', cle, AUTEUR);
    expect(copie.etat).toBe('ok');
    expect(h.table.find((r) => r.cle === (copie as { cle: string }).cle)).toMatchObject({ nom: 'Copie de _TEST modèle', reserve: 'rappel', objet: 'o2', corps: 'c2' });
    expect(h.versions.at(-1)?.[3]).toBe('duplication');
  });
});

describe('🔴🔴 (Arno, 03/12/2026, 543) la ligne de relance d’un modèle AJOUTÉ', () => {
  it('ajouté ou dupliqué : SA ligne dans la carte 2 — 15 jours, 3 au plus, lui-même, relance DÉSACTIVÉE ; les lignes d’origine inchangées', async () => {
    const cle = ((await repo.enregistrerModele('assurance_locataire', { nom: '_TEST modèle', reserve: 'rappel', objet: 'o', corps: 'c' }, AUTEUR)) as { cle: string }).cle;
    const copie = ((await repo.dupliquerModele('assurance_locataire', cle, AUTEUR)) as { cle: string }).cle;
    const r = await lireReglagesSuivi('assurance_locataire');
    expect(r.relances.slice(0, 5)).toEqual(reglagesParDefaut('assurance_locataire').relances);
    expect(r.relances.slice(5)).toEqual([{ modele: cle, delaiJours: 15, maxRelances: 3, modeleRelance: cle, actif: false }, { modele: copie, delaiJours: 15, maxRelances: 3, modeleRelance: copie, actif: false }]);
    // 🔴🔴 (04/12/2026) la chaîne = la bibliothèque : un modèle ajouté « Avant date anniversaire » ENTRE dans la chaîne — badge « Relance »
    expect(repo.badgesDuModele('assurance_locataire', cle, r)).toEqual(['Relance', 'Envoi manuel']);
  });
  it('supprimé : sa ligne disparaît de la carte 2 (elle reste en base, le journal la nomme) ; sa PROPRE ligne ne bloque pas sa suppression', async () => {
    const cle = ((await repo.enregistrerModele('assurance_locataire', { nom: '_TEST modèle', reserve: 'rappel', objet: 'o', corps: 'c' }, AUTEUR)) as { cle: string }).cle;
    // 🔴🔴 (04/12/2026) il est dans la chaîne (une relance) — sa suppression ne demande pas de remplaçant : il en sort
    expect(repo.usagesDuModele('assurance_locataire', cle, await lireReglagesSuivi('assurance_locataire')).premier).toBe(false);
    expect(await repo.supprimerModele('assurance_locataire', cle, undefined, AUTEUR)).toEqual({ etat: 'ok', cle });
    expect((await lireReglagesSuivi('assurance_locataire')).relances.map((x) => x.modele)).not.toContain(cle);
    expect(h.relancesAjoutees.map((x) => x.modele)).toContain(cle); // rien n'est effacé
    expect(h.sql.some((x) => x.startsWith('DELETE'))).toBe(false);
  });
  it('🔴🔴 (04/12/2026) une étape de la chaîne l’utilise : la suppression NE demande PAS de remplaçant (il sort de la chaîne)', async () => {
    const cle = ((await repo.enregistrerModele('assurance_locataire', { nom: '_TEST modèle', reserve: 'rappel', objet: 'o', corps: 'c' }, AUTEUR)) as { cle: string }).cle;
    // 🔴 (04/12/2026) une étape de la chaîne d'escalade l'utilise
    h.chaines = [{ pour: 'locataire', renvoi_jours: 15, etapes: [{ modele: 'rappel', delai_jours: 15, envois: 1 }, { modele: cle, delai_jours: 15, envois: 1 }, { modele: 'depasse', delai_jours: 15, envois: 3 }] }];
    expect(repo.usagesDuModele('assurance_locataire', cle, await lireReglagesSuivi('assurance_locataire'))).toEqual({ premier: false, relances: ['locataire:2'] });
    expect((await repo.supprimerModele('assurance_locataire', cle, undefined, AUTEUR)).etat).toBe('ok');
  });
});
