import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { genererJeton, signerCsrf } from './jeton';
import { afficher, envoyer, type DepsPage } from './pagePublique';
import type { LecturePublique, PieceDeposee } from './publicRepo';
import { PIECE_MAX_OCTETS } from './pieces';
import { MESSAGE_ECHEC_ENVOI, MESSAGE_FICHIERS_A_REJOINDRE, MESSAGE_NEUTRE } from './rendu';

/**
 * 🔴🔴 Arno (14/12/2026) — « pouvoir, s'il le souhaite, joindre le fichier AGO via le formulaire ; il faut faire la même chose pour les taxes foncières, la
 * PNO et les attestations d'entretien diverses » — LA PAGE DU PROPRIÉTAIRE, avec fichiers : un champ « fichier » facultatif sous chaque information qui en
 * accepte un ; PDF / JPG / PNG, 20 Mo au plus chacun, plusieurs ; un refus clair, rien n'est gardé d'un envoi refusé ; les fichiers sur le STOCKAGE (jamais
 * en base, jamais dans le Drive à la réception), la réponse et leurs références ENSEMBLE. Sans la 559 : la page d'avant. Base et stockage doublés.
 */
const HOTE = 'recette.exemple.fr';
const LECTURE: LecturePublique = { adresse: '8 rue _TEST COMPLEMENT, 92400 Courbevoie', prenom: 'Paul', nom: '_TEST', civilite: 'M.',
  champs: ['derniereAg', 'taxeFonciereMontant', 'taxeFonciereAnnee', 'pnoDateAnniversaire', 'surfaceM2'] };
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0]);

function fausses(o: { pieces?: boolean; stockage?: 'ok' | 'panne'; depot?: 'ok' | 'refus'; lecture?: LecturePublique } = {}) {
  const { jeton, empreinte } = genererJeton();
  const valide = new Set([empreinte.toString('hex')]);
  const stockes: { type: string; taille: number }[] = [];
  const effaces: string[] = [];
  const depots: { valeurs: Record<string, unknown>; pieces: readonly PieceDeposee[] | null }[] = [];
  const journal: string[] = [];
  let n = 0;
  const deps: DepsPage = {
    lire: vi.fn(async (e: Buffer) => (valide.has(e.toString('hex')) ? (o.lecture ?? LECTURE) : null)),
    deposer: vi.fn(async (_e, _s, valeurs) => { depots.push({ valeurs, pieces: null }); return 'ok' as const; }),
    journaliser: vi.fn(async (_e, evenement, resultat) => { journal.push(`${evenement}:${resultat}`); }),
    apresDepot: vi.fn(async () => {}),
    maintenant: () => 1_800_000_000_000, attendre: vi.fn(async () => {}), aujourdhui: () => '2026-12-14',
    piecesDisponibles: async () => o.pieces !== false,
    stocker: vi.fn(async (octets: Uint8Array, type) => {
      if (o.stockage === 'panne') return { depose: false as const, motif: 'stockage en panne' };
      stockes.push({ type, taille: octets.byteLength });
      n += 1;
      return { depose: true as const, cle: `location/complements/entrantes/00000000-0000-4000-8000-00000000000${n}.${type === 'application/pdf' ? 'pdf' : 'png'}`, taille: octets.byteLength,
        empreinte: 'a'.repeat(64) };
    }),
    effacer: vi.fn(async (cle: string) => { effaces.push(cle); }),
    deposerAvecPieces: vi.fn(async (_e, valeurs, _c, pieces) => { if (o.depot === 'refus') return 'refus' as const; depots.push({ valeurs, pieces }); return 'ok' as const; }),
  };
  return { jeton, empreinte, deps, stockes, effaces, depots, journal };
}
const get = (chemin: string) => new Request(`https://${HOTE}${chemin}`, { headers: { host: HOTE } });
/** Un envoi « multipart » comme le navigateur le fait (le formulaire avec fichiers). */
function envoi(chemin: string, champs: Record<string, string>, fichiers: { nom: string; fichier: string; octets: Uint8Array; type?: string }[]): Request {
  const fd = new FormData();
  for (const [k, v] of Object.entries(champs)) fd.append(k, v);
  for (const f of fichiers) fd.append(f.nom, new File([new Uint8Array(f.octets)], f.fichier, { type: f.type ?? 'application/octet-stream' }));
  return new Request(`https://${HOTE}${chemin}`, { method: 'POST', body: fd, headers: { host: HOTE, origin: `https://${HOTE}` } });
}
/** `Request` ne pose pas `content-length` sur un FormData : on le calcule comme le navigateur. */
async function avecLongueur(r: Request): Promise<Request> {
  const corps = new Uint8Array(await r.arrayBuffer());
  return new Request(r.url, { method: 'POST', body: corps, headers: { host: HOTE, origin: `https://${HOTE}`, 'content-type': r.headers.get('content-type')!, 'content-length': String(corps.byteLength) } });
}
const VALEURS = { derniereAg: '2025-06-12', taxeFonciereMontant: '1234', taxeFonciereAnnee: '2025', pnoDateAnniversaire: '2027-03-15' };

beforeEach(() => { vi.stubEnv('GESTION_JETON_CLE', 'cd'.repeat(32)); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('🔴 le formulaire : un champ « fichier » sous chaque information qui en accepte un', () => {
  it('pièces en service : un champ par information (la paire de la taxe foncière : un seul, après sa rangée), facultatif, l’aide ; le formulaire en multipart', async () => {
    const f = fausses();
    const html = await (await afficher(get(`/complement/${f.jeton}`), f.jeton, f.deps)).text();
    expect(html).toContain('enctype="multipart/form-data"');
    expect([...html.matchAll(/name="(piece_[A-Za-z0-9_]+)"/g)].map((m) => m[1])).toEqual(['piece_derniereAg', 'piece_pnoDateAnniversaire', 'piece_taxeFonciereMontant']);
    expect(html).toContain('PV de l’assemblée générale (facultatif)');
    expect(html).toContain('accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" multiple');
    expect(html).toContain('PDF, JPG ou PNG, 20 Mo au plus par fichier ; plusieurs fichiers possibles.');
    // le libellé PNO d'Arno
    expect(html).toContain('Date anniversaire (échéance) du contrat PNO');
  });
  // 🔴🔴 (Arno, 15/12/2026) un envoi avec fichiers sans la 559, pour un lien VALABLE : un vrai échec, dit (jamais « Ce lien n'est plus valide ») ; rien de déposé
  it('sans la 559 : aucun champ « fichier », le formulaire d’avant (urlencoded) ; un envoi avec fichiers : le message d’échec, rien de déposé', async () => {
    const f = fausses({ pieces: false });
    const html = await (await afficher(get(`/complement/${f.jeton}`), f.jeton, f.deps)).text();
    expect(html).not.toContain('name="piece_');
    expect(html).not.toContain('enctype="multipart/form-data"');
    const csrf = signerCsrf(f.empreinte, 1_800_000_000_000);
    const r = await envoyer(await avecLongueur(envoi(`/complement/${f.jeton}`, { csrf, ...VALEURS }, [])), f.jeton, f.deps);
    const h = await r.text();
    expect([r.status, h.includes(MESSAGE_ECHEC_ENVOI), h.includes(MESSAGE_NEUTRE)]).toEqual([200, true, false]);
    expect(f.depots).toEqual([]);
    expect(f.journal).toContain('envoi:echec_forme');
  });
});

describe('🔴 l’envoi avec fichiers', () => {
  it('accepté : chaque fichier sur le STOCKAGE (type reconnu au contenu), puis la réponse et leurs références ENSEMBLE ; « Merci »', async () => {
    const f = fausses();
    const csrf = signerCsrf(f.empreinte, 1_800_000_000_000);
    const r = await envoyer(await avecLongueur(envoi(`/complement/${f.jeton}`, { csrf, ...VALEURS }, [
      { nom: 'piece_derniereAg', fichier: 'PV AG 2025.pdf', octets: PDF, type: 'image/png' }, // le type annoncé est ignoré : le contenu fait foi
      { nom: 'piece_pnoDateAnniversaire', fichier: 'attestation.png', octets: PNG },
      { nom: 'piece_taxeFonciereMontant', fichier: '', octets: new Uint8Array() }, // champ laissé vide : ignoré
    ])), f.jeton, f.deps);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('vos informations ont bien été transmises');
    expect(f.stockes).toEqual([{ type: 'application/pdf', taille: PDF.byteLength }, { type: 'image/png', taille: PNG.byteLength }]);
    expect(f.depots).toHaveLength(1);
    expect(f.depots[0]!.valeurs).toMatchObject({ derniereAg: '2025-06-12', taxeFonciereMontant: 1234, taxeFonciereAnnee: 2025, pnoDateAnniversaire: '2027-03-15' });
    expect(f.depots[0]!.pieces!.map((p) => [p.cle, p.nom, p.type, p.taille])).toEqual([['derniereAg', 'PV AG 2025.pdf', 'application/pdf', 9], ['pnoDateAnniversaire', 'attestation.png', 'image/png', 9]]);
    expect(f.effaces).toEqual([]);
  });
  it('un fichier refusé (faux type, trop lourd) ou sans sa date : le formulaire revient, la raison EN ROUGE sous son champ ; rien n’est stocké ni déposé', async () => {
    const f = fausses();
    const csrf = signerCsrf(f.empreinte, 1_800_000_000_000);
    const gros = new Uint8Array(PIECE_MAX_OCTETS + 1); gros.set(PDF);
    const r = await envoyer(await avecLongueur(envoi(`/complement/${f.jeton}`, { csrf, taxeFonciereMontant: '1234', taxeFonciereAnnee: '2025', pnoDateAnniversaire: '2027-03-15' }, [
      { nom: 'piece_taxeFonciereMontant', fichier: 'avis.pdf', octets: gros }, { nom: 'piece_pnoDateAnniversaire', fichier: 'virus.pdf', octets: EXE },
      { nom: 'piece_derniereAg', fichier: 'pv.pdf', octets: PDF }])), f.jeton, f.deps);
    const html = await r.text();
    expect(r.status).toBe(200);
    expect(html).toContain('Certains fichiers ne sont pas acceptés (en rouge)');
    expect(html).toContain('Le fichier « avis.pdf » dépasse 20 Mo (20,0 Mo) : envoyez une version plus légère.');
    expect(html).toContain('Le fichier « virus.pdf » n’est pas accepté : seuls les fichiers PDF, JPG et PNG le sont.');
    expect(html).toContain('Joignez ce fichier avec la date qu’il concerne (renseignez-la au-dessus).');
    // les saisies reviennent (les fichiers, non : le navigateur ne le permet pas — c'est dit)
    expect(html).toContain('value="1234"');
    expect([f.stockes, f.depots]).toEqual([[], []]);
    expect(f.journal).toContain('envoi:refus_valeur');
  });
  // 🔴🔴 (Arno, 15/12/2026) un fichier pour une information que la demande ne porte pas, lien VALABLE : un vrai échec (formulaire et demande en désaccord)
  it('un fichier pour une information NON demandée : le message d’échec, rien n’est gardé, l’échec journalisé', async () => {
    const f = fausses();
    const csrf = signerCsrf(f.empreinte, 1_800_000_000_000);
    const r = await envoyer(await avecLongueur(envoi(`/complement/${f.jeton}`, { csrf, surfaceM2: '19' }, [{ nom: 'piece_surfaceM2', fichier: 'plan.pdf', octets: PDF }])), f.jeton, f.deps);
    const h = await r.text();
    expect([r.status, h.includes(MESSAGE_ECHEC_ENVOI), h.includes(MESSAGE_FICHIERS_A_REJOINDRE)]).toEqual([200, true, true]);
    expect(h).toContain('value="19"');
    expect([f.stockes, f.depots]).toEqual([[], []]);
    expect(f.journal).toContain('envoi:echec_piece');
  });
  it('trop lourd pour un seul envoi (plus de 100 Mo déclarés) : rien n’est lu, le formulaire revient avec la raison', async () => {
    const f = fausses();
    const r = await envoyer(new Request(`https://${HOTE}/complement/${f.jeton}`, { method: 'POST', body: 'x',
      headers: { host: HOTE, origin: `https://${HOTE}`, 'content-type': 'multipart/form-data; boundary=x', 'content-length': String(101 * 1024 * 1024) } }), f.jeton, f.deps);
    expect(await r.text()).toContain('Les fichiers joints dépassent 100 Mo pour un seul envoi : rien n’a été envoyé.');
    expect(f.journal).toContain('envoi:refus_taille');
  });
  it('le stockage en panne : rien n’est déposé, le propriétaire le sait ; un dépôt refusé par la base : les fichiers posés sont EFFACÉS (rien d’orphelin)', async () => {
    const panne = fausses({ stockage: 'panne' });
    const csrf = signerCsrf(panne.empreinte, 1_800_000_000_000);
    const r = await envoyer(await avecLongueur(envoi(`/complement/${panne.jeton}`, { csrf, ...VALEURS }, [{ nom: 'piece_derniereAg', fichier: 'pv.pdf', octets: PDF }])), panne.jeton, panne.deps);
    // 🔴🔴 (Arno, 15/12/2026) le message d'un vrai échec, les saisies rendues, les fichiers à rejoindre ; l'échec journalisé
    const h = await r.text();
    expect([h.includes(MESSAGE_ECHEC_ENVOI), h.includes(MESSAGE_FICHIERS_A_REJOINDRE), h.includes('value="1234"')]).toEqual([true, true, true]);
    expect(panne.journal).toContain('envoi:echec_stockage');
    expect(panne.depots).toEqual([]);
    const refus = fausses({ depot: 'refus' });
    const csrf2 = signerCsrf(refus.empreinte, 1_800_000_000_000);
    const r2 = await envoyer(await avecLongueur(envoi(`/complement/${refus.jeton}`, { csrf: csrf2, ...VALEURS }, [{ nom: 'piece_derniereAg', fichier: 'pv.pdf', octets: PDF }])), refus.jeton, refus.deps);
    expect([r2.status, (await r2.text()).includes(MESSAGE_ECHEC_ENVOI)]).toEqual([200, true]);
    expect(refus.journal).toContain('envoi:echec_depot');
    expect(refus.effaces).toEqual(['location/complements/entrantes/00000000-0000-4000-8000-000000000001.pdf']);
  });
  it('🔴🔴 (Arno, 15/12/2026) le dépôt LÈVE une erreur (base injoignable, délai dépassé) : les fichiers posés sont effacés, le message d’échec, jamais la page neutre', async () => {
    const f = fausses();
    const enPanne = { ...f.deps, deposerAvecPieces: vi.fn(async () => { throw new Error('canceling statement due to statement timeout'); }) };
    const r = await envoyer(await avecLongueur(envoi(`/complement/${f.jeton}`, { csrf: signerCsrf(f.empreinte, 1_800_000_000_000), ...VALEURS },
      [{ nom: 'piece_derniereAg', fichier: 'pv.pdf', octets: PDF }])), f.jeton, enPanne);
    const h = await r.text();
    expect([r.status, h.includes(MESSAGE_ECHEC_ENVOI), h.includes(MESSAGE_NEUTRE)]).toEqual([200, true, false]);
    expect(f.effaces).toHaveLength(1);
    expect(f.journal).toContain('envoi:echec_depot');
  });
  it('🔴🔴 (Arno, 15/12/2026) un envoi avec fichiers SANS taille annoncée (un relais qui le transmet par morceaux) : lu, borné, accepté — plus jamais refusé pour cela', async () => {
    const f = fausses();
    const brut = envoi(`/complement/${f.jeton}`, { csrf: signerCsrf(f.empreinte, 1_800_000_000_000), ...VALEURS }, [{ nom: 'piece_derniereAg', fichier: 'pv.pdf', octets: PDF }]);
    const corps = new Uint8Array(await brut.arrayBuffer());
    const sansLongueur = new Request(brut.url, { method: 'POST', body: corps, headers: { host: HOTE, origin: `https://${HOTE}`, 'content-type': brut.headers.get('content-type')! } });
    expect(sansLongueur.headers.get('content-length')).toBeNull();
    const r = await envoyer(sansLongueur, f.jeton, f.deps);
    expect([r.status, (await r.text()).includes('vos informations ont bien été transmises')]).toEqual([200, true]);
    expect(f.depots).toHaveLength(1);
  });
});

describe('🔴🔴 (Arno, 14/12/2026, décision (A)) le décompte de charges : bloc rempli → son DOCUMENT est obligatoire ; bloc vide → retour partiel', () => {
  // 🔴🔴 (Arno, 15/12/2026) plus d'« exercice concerné » : la date de clôture des comptes (la copropriété ne l'a pas) et la date de l'AGO
  const AVEC_DECOMPTE: LecturePublique = { ...LECTURE, champs: ['surfaceM2', 'decompteCloture', 'decompteAgo'] };
  const poster = async (f: ReturnType<typeof fausses>, champs: Record<string, string>, fichiers: { nom: string; fichier: string; octets: Uint8Array }[]) =>
    envoyer(await avecLongueur(envoi(`/complement/${f.jeton}`, { csrf: signerCsrf(f.empreinte, 1_800_000_000_000), ...champs }, fichiers)), f.jeton, f.deps);
  // 🔴🔴 (Arno, 15/12/2026, après-midi) « valider l'envoi sans les pièces jointes manquantes » — CE QU'IL Y AVAIT : refusé, « Le décompte de charges est
  //    obligatoire quand son bloc est rempli » (décision (A) du 14/12). La fenêtre de la page prévient ; le serveur accepte ; le récapitulatif dit « Envoyé sans ».
  it('la clôture et la date SANS fichier : ACCEPTÉ (la page a prévenu le propriétaire) ; rien n’est stocké, la réponse est déposée', async () => {
    const f = fausses({ lecture: AVEC_DECOMPTE });
    const r = await poster(f, { decompteCloture: '31/12', decompteAgo: '2026-06-12', surfaceM2: '40' }, []);
    const html = await r.text();
    expect(r.status).toBe(200);
    expect(html).toContain('vos informations ont bien été transmises');
    expect(html).not.toContain('Le décompte de charges est obligatoire');
    expect(f.stockes).toEqual([]);
    expect(f.depots.map((x) => x.valeurs)).toEqual([{ decompteCloture: '31/12', decompteAgo: '2026-06-12', surfaceM2: 40 }]);
  });
  it('avec son document : accepté, le décompte stocké avec la date de l’AGO', async () => {
    const f = fausses({ lecture: AVEC_DECOMPTE });
    const r = await poster(f, { decompteCloture: '31/12', decompteAgo: '2026-06-12' }, [{ nom: 'piece_decompteAgo', fichier: '_TEST décompte 2025.pdf', octets: PDF }]);
    expect(await r.text()).toContain('vos informations ont bien été transmises');
    expect(f.depots[0]!.valeurs).toEqual({ decompteCloture: '31/12', decompteAgo: '2026-06-12' });
    expect(f.depots[0]!.pieces!.map((p) => [p.cle, p.nom])).toEqual([['decompteAgo', '_TEST décompte 2025.pdf']]);
  });
  it('tout le bloc vide, une autre information donnée : accepté (retour partiel), aucun fichier exigé', async () => {
    const f = fausses({ lecture: AVEC_DECOMPTE });
    const r = await poster(f, { surfaceM2: '40' }, []);
    expect(await r.text()).toContain('vos informations ont bien été transmises');
    expect(f.depots[0]!.valeurs).toEqual({ surfaceM2: 40 });
  });
});
