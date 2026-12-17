import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { genererJeton, signerCsrf, SQL_SANS_ECHEANCE } from './jeton';
import { afficher, envoyer, type DepsPage } from './pagePublique';
import { fonctionsPubliques, type LecturePublique, type StatutLien } from './publicRepo';
import { htmlDemande, texteDemande, type DonneesMailDemande } from './mails';
import { ADRESSE_GESTION_DEFAUT, MESSAGE_DEJA_TRANSMIS, MESSAGE_DEMANDE_INACTIVE, MESSAGE_MERCI, pageArret, pageArretFait, pageDejaRecu, pageDemandeInactive,
  pageEchec, pageFormulaire, pageLimite, pageMerci, pageNeutre, pageNonTransmise } from './rendu';

/**
 * ══ 🔴🔴 LE LIEN DU COMPLÉMENT PROPRIÉTAIRE : SANS DURÉE DE VIE, FERMÉ APRÈS L'ENVOI (Arno, 17/12/2026) ═════════════════════════════════════════════════════
 * ARNO : « il ne faudrait pas de durée limite de vie du lien ». Le lien reste valable tant que le propriétaire n'a pas cliqué « Envoyer » ; dès l'envoi, il ne
 * permet plus aucune modification. La page du lien qui a servi : « Merci, vos informations nous ont bien été transmises le JJ/MM/AAAA. Pour toute modification,
 * écrivez à gestion@criterimmo.fr. » ; la demande fermée par l'agence sans envoi : « Cette demande n'est plus active. Pour nous transmettre des informations,
 * écrivez à gestion@criterimmo.fr. » — plus jamais le mot « close », aucune donnée du bien. Le mail au propriétaire ne mentionne aucune durée.
 * (Arno, 17/12/2026, soir) « … ou appelez le … » quand le téléphone de la gestion est renseigné : `telephoneGestionPages.test.ts`.
 * En base réelle (transaction annulée) : `lienSansDuree.itest.ts`.
 */
const RACINE = process.cwd();
const HOTE = 'recette.exemple.fr';
const CONTACT = { telephone: '01 23 45 67 89', email: 'gestion@exemple.test' };
const LECTURE: LecturePublique = { adresse: '9 rue _TEST LIEN OUVERT, 75011 Paris', prenom: 'Camille', nom: '_TEST LIEN OUVERT', civilite: 'Mme',
  champs: ['telephone'], bien: 'appartement, 3e étage, lot n° 12' };

/** Le texte VISIBLE d'une page : sans le style, sans les scripts ; une balise de bloc sépare, une balise en ligne (un lien) non ; blancs normalisés. */
const visible = (h: string): string => h.replace(/<style>[\s\S]*?<\/style>/g, ' ').replace(/<script>[\s\S]*?<\/script>/g, ' ')
  .replace(/<\/?(p|div|section|header|main|footer|form|fieldset|legend|label|ul|li|h[1-6]|br|title|head|body)\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** Le texte visible de la seule section (ou alerte) d'une page, sans l'en-tête « CRITERIMMO — Service Gestion ». */
const message = (h: string): string => visible(h.replace(/^[\s\S]*?<\/header>/, '').replace(/<\/main>[\s\S]*$/, ''));

beforeEach(() => { vi.stubEnv('GESTION_JETON_CLE', 'cd'.repeat(32)); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('🔴🔴 aucune durée de vie : ni la base, ni le code, ni le mail', () => {
  const migrations = readdirSync(path.join(RACINE, 'db/migrations')).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
  const derniere = (nom: string): { fichier: string; corps: string } => {
    const fichier = [...migrations].reverse().find((f) => readFileSync(path.join(RACINE, 'db/migrations', f), 'utf8').includes(`CREATE OR REPLACE FUNCTION ${nom}(`))!;
    const sql = readFileSync(path.join(RACINE, 'db/migrations', fichier), 'utf8');
    const debut = sql.indexOf(`CREATE OR REPLACE FUNCTION ${nom}(`);
    return { fichier, corps: sql.slice(debut, sql.indexOf('END $$;', debut)) };
  };

  it('la DERNIÈRE définition de chacune des sept fonctions de la page publique ne lit plus aucune échéance (migration 574)', () => {
    for (const nom of ['complement_public_lire', 'complement_public_deposer', 'complement_public_manquants', 'complement_public_deposer_pieces',
      'complement_public_statut', 'complement_public_valeurs', 'complement_public_bien']) {
      const d = derniere(nom);
      expect(Number(d.fichier.slice(0, 3)), `${nom} : ${d.fichier}`).toBeGreaterThanOrEqual(574);
      expect(d.corps, `${nom} (${d.fichier})`).not.toContain('expire_le');
    }
    // l'état d'un lien : plus jamais « expire »
    expect(derniere('complement_public_statut').corps).not.toContain("'expire'");
  });

  it('chaque lien créé — à la demande comme à la relance — porte « infinity » : jamais une échéance calculée', () => {
    expect(SQL_SANS_ECHEANCE).toBe(`'infinity'::timestamptz`);
    for (const f of ['app/lib/location/complement/demandeRepo.ts', 'app/lib/location/complement/traitementRepo.ts']) {
      const source = readFileSync(path.join(RACINE, f), 'utf8');
      const inserts = [...source.matchAll(/`INSERT INTO location_complement_jeton[^`]*`/g)].map((m) => m[0].replace(/\s+/g, ' '));
      expect(inserts, f).toHaveLength(1);
      expect(inserts[0], f).toContain('${SQL_SANS_ECHEANCE}');
      expect(inserts[0], f).not.toMatch(/interval|now\(\)/);
      expect(source, f).not.toContain('VALIDITE_JOURS');
    }
  });

  it('une base d’avant la 574 qui dirait encore « expire » : l’état est lu « invalide » — la page neutre, jamais une page « expiré »', async () => {
    const statut = fonctionsPubliques(() => async () => ({ rows: [{ etat: 'expire', recu_le: new Date('2026-12-17T11:10:00Z') }] })).statut;
    expect((await statut(Buffer.alloc(32), null)).etat).toBe('invalide');
  });

  it('le mail au propriétaire — la demande, un rappel, un rappel après une réponse, la copie de contrôle — ne mentionne AUCUNE durée', () => {
    const base: DonneesMailDemande = { prenom: 'Camille', nom: '_TEST LIEN OUVERT', civilite: 'Mme', adresse: '9 rue _TEST LIEN OUVERT, 75011 Paris',
      cles: ['telephone', 'surfaceM2'], lien: 'https://recette.exemple.fr/complement/JETON', lienArret: 'https://recette.exemple.fr/complement/JETON/arret',
      messagePerso: null, relance: 0, famille: 'logement', bien: null };
    const cas: DonneesMailDemande[] = [base, { ...base, relance: 2 }, { ...base, relance: 1, apresReponse: true },
      { ...base, lien: null, lienArret: null, copieControle: true }];
    for (const d of cas) {
      for (const corps of [texteDemande(d), visible(htmlDemande(d, ''))]) {
        expect(corps).toContain('Ce lien est personnel : merci de ne pas le transférer.');
        expect(corps).not.toMatch(/\b\d+\s*jours?\b|valable|expir|échéance|durée/i);
      }
    }
  });
});

describe('🔴🔴 fermé après l’envoi : plus aucune modification par ce lien', () => {
  it('un envoi réussi ferme le lien : rouvert, rechargé ou renvoyé, il ne montre plus jamais le formulaire — la page du lien qui a servi, rien de redéposé', async () => {
    const { jeton, empreinte } = genererJeton();
    let ouvert = true;
    let recuLe: Date | null = null;
    const depots: unknown[] = [];
    const deps: DepsPage = {
      lire: vi.fn(async () => (ouvert ? LECTURE : null)),
      deposer: vi.fn(async (_e, _s, valeurs) => {
        if (!ouvert) return 'invalide' as const;
        ouvert = false; recuLe = new Date('2026-12-17T11:10:00Z'); depots.push(valeurs);
        return 'ok' as const;
      }),
      statut: vi.fn(async (): Promise<StatutLien> => (recuLe === null ? { etat: 'invalide', recuLe: null } : { etat: 'deja_recu', recuLe })),
      contact: vi.fn(async () => CONTACT),
      journaliser: vi.fn(async () => {}), apresDepot: vi.fn(async () => {}), apresEchec: vi.fn(async () => {}),
      maintenant: () => 1_800_000_000_000, attendre: vi.fn(async () => {}), aujourdhui: () => '2026-12-17',
    };
    const post = (): Request => new Request(`https://${HOTE}/complement/${jeton}`, { method: 'POST',
      body: new URLSearchParams({ csrf: signerCsrf(empreinte, 1_800_000_000_000), telephone: '06 11 22 33 44' }).toString(),
      headers: { host: HOTE, origin: `https://${HOTE}`, 'content-type': 'application/x-www-form-urlencoded' } });
    const get = (): Request => new Request(`https://${HOTE}/complement/${jeton}`, { headers: { host: HOTE } });

    const avant = await afficher(get(), jeton, deps);
    expect([avant.status, (await avant.text()).includes('<form method="post"')]).toEqual([200, true]);
    const envoi = await envoyer(post(), jeton, deps);
    expect([envoi.status, (await envoi.text()).includes(MESSAGE_MERCI)]).toEqual([200, true]);
    for (const r of [await afficher(get(), jeton, deps), await envoyer(post(), jeton, deps), await afficher(get(), jeton, deps)]) {
      const h = await r.text();
      expect(r.status).toBe(200);
      expect(h).not.toContain('<form');
      // 🔴🔴 (Arno, 17/12/2026, soir) le téléphone de la gestion, renseigné ici, est remis
      expect(message(h)).toBe('Merci, vos informations nous ont bien été transmises le 17/12/2026. Pour toute modification, écrivez à gestion@exemple.test '
        + 'ou appelez le 01 23 45 67 89.');
    }
    expect(depots).toHaveLength(1);
  });
});

describe('🔴🔴 la page du lien qui a servi, mot pour mot', () => {
  it('« Merci, vos informations nous ont bien été transmises le JJ/MM/AAAA. Pour toute modification, écrivez à … » — la date de l’envoi à Paris, l’adresse cliquable', () => {
    const h = pageDejaRecu(new Date('2026-12-17T11:10:00Z'), { ...CONTACT, telephone: null });
    expect(message(h)).toBe(`${MESSAGE_DEJA_TRANSMIS} le 17/12/2026. Pour toute modification, écrivez à gestion@exemple.test.`);
    expect(h).toContain('<a href="mailto:gestion@exemple.test" data-contact-email>gestion@exemple.test</a>.');
    // la date est celle de PARIS : 23h30 UTC le 17 = 00h30 le 18 à Paris
    expect(message(pageDejaRecu(new Date('2026-12-17T23:30:00Z'), CONTACT))).toContain('transmises le 18/12/2026.');
    // ni l'heure ; sans téléphone renseigné, aucun téléphone (🔴🔴 Arno, 17/12/2026, soir : renseigné, il est remis — `telephoneGestionPages.test.ts`)
    expect(h).not.toMatch(/\d\dh\d\d|tel:|appelez/);
    expect(message(pageDejaRecu(new Date('2026-12-17T11:10:00Z'), CONTACT))).toBe(`${MESSAGE_DEJA_TRANSMIS} le 17/12/2026. Pour toute modification, écrivez à `
      + 'gestion@exemple.test ou appelez le 01 23 45 67 89.');
  });
  it('sans adresse réglée (ni coordonnées, ni adresse de la gestion) : gestion@criterimmo.fr ; un téléphone seul s’y ajoute (« ou appelez le … »)', () => {
    expect(ADRESSE_GESTION_DEFAUT).toBe('gestion@criterimmo.fr');
    for (const c of [null, { telephone: null, email: '  ' }]) {
      expect(message(pageDejaRecu(new Date('2026-12-17T11:10:00Z'), c))).toBe(
        'Merci, vos informations nous ont bien été transmises le 17/12/2026. Pour toute modification, écrivez à gestion@criterimmo.fr.');
    }
    expect(message(pageDejaRecu(new Date('2026-12-17T11:10:00Z'), { telephone: '01 23 45 67 89', email: null }))).toBe(
      'Merci, vos informations nous ont bien été transmises le 17/12/2026. Pour toute modification, écrivez à gestion@criterimmo.fr ou appelez le 01 23 45 67 89.');
  });
  it('aucune donnée du bien ni du destinataire : ni l’adresse, ni le nom, ni le détail du bien', async () => {
    const { jeton } = genererJeton();
    const deps: DepsPage = {
      lire: vi.fn(async () => null), deposer: vi.fn(async () => 'invalide' as const), journaliser: vi.fn(async () => {}), apresDepot: vi.fn(async () => {}),
      statut: vi.fn(async (): Promise<StatutLien> => ({ etat: 'deja_recu', recuLe: new Date('2026-12-17T11:10:00Z') })), contact: vi.fn(async () => CONTACT),
      maintenant: () => 1_800_000_000_000, attendre: vi.fn(async () => {}), aujourdhui: () => '2026-12-17', bien: vi.fn(async () => LECTURE.bien ?? null),
    };
    const h = visible(await (await afficher(new Request(`https://${HOTE}/complement/${jeton}`, { headers: { host: HOTE } }), jeton, deps)).text());
    for (const x of ['_TEST LIEN OUVERT', 'rue', 'Camille', 'appartement', 'lot n°']) expect(h).not.toContain(x);
  });
});

describe('🔴🔴 la demande fermée par l’agence, sans envoi du propriétaire, mot pour mot', () => {
  const deps = (): DepsPage => ({
    lire: vi.fn(async () => null), deposer: vi.fn(async () => 'invalide' as const), journaliser: vi.fn(async () => {}), apresDepot: vi.fn(async () => {}),
    apresEchec: vi.fn(async () => {}), statut: vi.fn(async (): Promise<StatutLien> => ({ etat: 'close', recuLe: new Date('2026-12-17T11:10:00Z') })),
    contact: vi.fn(async () => CONTACT), maintenant: () => 1_800_000_000_000, attendre: vi.fn(async () => {}), aujourdhui: () => '2026-12-17',
  });
  it('le lien ouvert : « Cette demande n’est plus active. Pour nous transmettre des informations, écrivez à … » — 410, sans date, sans donnée du bien', async () => {
    const { jeton } = genererJeton();
    const r = await afficher(new Request(`https://${HOTE}/complement/${jeton}`, { headers: { host: HOTE } }), jeton, deps());
    const h = await r.text();
    expect(r.status).toBe(410);
    expect(message(h)).toBe(`${MESSAGE_DEMANDE_INACTIVE} Pour nous transmettre des informations, écrivez à gestion@exemple.test ou appelez le 01 23 45 67 89.`);
    expect(visible(h)).not.toMatch(/\d\d\/\d\d\/\d{4}|\bclose\b|_TEST LIEN OUVERT|rue/i);
    expect(h).toContain('<title>Demande inactive</title>');
  });
  it('un ENVOI sur ce lien : « Vos informations n’ont pas pu être transmises au service gestion : cette demande n’est plus active. » — journalisé, signalé, rien de déposé', async () => {
    const { jeton, empreinte } = genererJeton();
    const d = deps();
    const r = await envoyer(new Request(`https://${HOTE}/complement/${jeton}`, { method: 'POST',
      body: new URLSearchParams({ csrf: signerCsrf(empreinte, 1_800_000_000_000), telephone: '06 11 22 33 44' }).toString(),
      headers: { host: HOTE, origin: `https://${HOTE}`, 'content-type': 'application/x-www-form-urlencoded' } }), jeton, d);
    expect(r.status).toBe(410);
    expect(message(await r.text())).toBe('Vos informations n’ont pas pu être transmises au service gestion : cette demande n’est plus active. '
      + 'Pour nous transmettre des informations, écrivez à gestion@exemple.test ou appelez le 01 23 45 67 89.');
    expect(d.journaliser).toHaveBeenCalledWith(expect.any(Buffer), 'envoi', 'echec_close', expect.anything(), null);
    expect(d.apresEchec).toHaveBeenCalledTimes(1);
    expect(d.deposer).not.toHaveBeenCalled();
  });
});

describe('🔴🔴 plus jamais le mot « close » sur une page du propriétaire', () => {
  it('aucune page — neutre, formulaire, merci, lien servi, demande inactive, envoi non transmis, limite, échec, arrêt des rappels', () => {
    const le = new Date('2026-12-17T11:10:00Z');
    const pages: Record<string, string> = {
      neutre: pageNeutre(), merci: pageMerci(), servi: pageDejaRecu(le, CONTACT), inactive: pageDemandeInactive(CONTACT),
      nonTransmiseInactive: pageNonTransmise(CONTACT), limite: pageLimite(CONTACT),
      echec: pageEchec(CONTACT), arret: pageArret({ action: '/complement/J/arret', csrf: 'x', lienSaisie: '/complement/J', manquants: ['Téléphone'] }),
      arretFait: pageArretFait({ lienSaisie: '/complement/J' }),
      formulaire: pageFormulaire({ ...LECTURE, action: '/complement/J', actionArret: '/complement/J/arret', csrf: 'x' }),
    };
    for (const [nom, h] of Object.entries(pages)) {
      expect(visible(h), nom).not.toMatch(/\bclose\b/i);
      expect(h.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<script>[\s\S]*?<\/script>/g, ''), nom).not.toMatch(/\bclose\b/i);
    }
  });
});
