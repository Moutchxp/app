import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { genererJeton, signerCsrf } from './jeton';
import { afficher, envoyer, type DepsPage } from './pagePublique';
import type { StatutLien } from './publicRepo';
import { ADRESSE_GESTION_DEFAUT, coordonneesGestion, MOT_OU_APPELEZ, pageDejaRecu, pageDemandeInactive, pageNonTransmise } from './rendu';

/**
 * ══ 🔴🔴 LE TÉLÉPHONE DE LA GESTION, REMIS SUR LES PAGES DU PROPRIÉTAIRE (Arno, 17/12/2026, soir) ═══════════════════════════════════════════════════════════
 * « Téléphone de la gestion : remis sur les deux pages (« informations transmises » et « demande plus active ») s'il est renseigné dans Location › Paramètres ›
 * Complément propriétaire ; s'il est vide, seule l'adresse gestion@criterimmo.fr apparaît. » La page d'un envoi sur une demande qui n'est plus active dit la
 * même phrase (« Pour nous transmettre des informations, écrivez à … ») : elle suit. Le téléphone et l'adresse viennent de `complement_public_contact()`
 * (le dernier enregistrement des Paramètres, 561) ; sans adresse réglée, celle de la gestion.
 */
const HOTE = 'recette.exemple.fr';
const AVEC = { telephone: '01 23 45 67 89', email: 'gestion@exemple.test' };
const RECU = new Date('2026-12-17T11:10:00Z');

const visible = (h: string): string => h.replace(/<style>[\s\S]*?<\/style>/g, ' ').replace(/<script>[\s\S]*?<\/script>/g, ' ')
  .replace(/<\/?(p|div|section|header|main|footer|form|title|head|body)\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const message = (h: string): string => visible(h.replace(/^[\s\S]*?<\/header>/, '').replace(/<\/main>[\s\S]*$/, ''));

beforeEach(() => { vi.stubEnv('GESTION_JETON_CLE', 'ef'.repeat(32)); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('🔴🔴 les coordonnées dites au propriétaire : l’adresse, et le téléphone s’il est renseigné', () => {
  it('renseigné : « <adresse> ou appelez le <téléphone> », l’un et l’autre cliquables (« tel: » sans espaces)', () => {
    expect(MOT_OU_APPELEZ).toBe('ou appelez le');
    expect(coordonneesGestion(AVEC)).toBe('<a href="mailto:gestion@exemple.test" data-contact-email>gestion@exemple.test</a> ou appelez le '
      + '<a href="tel:0123456789" data-contact-telephone>01 23 45 67 89</a>');
    expect(coordonneesGestion({ telephone: '+33 1 23 45 67 89', email: null })).toContain('<a href="tel:+33123456789" data-contact-telephone>+33 1 23 45 67 89</a>');
  });
  it('vide (absent, chaîne vide, blancs) : l’adresse SEULE — ni « appelez », ni « tel: »', () => {
    for (const telephone of [null, '', '   ']) {
      const h = coordonneesGestion({ telephone, email: 'gestion@exemple.test' });
      expect(h).toBe('<a href="mailto:gestion@exemple.test" data-contact-email>gestion@exemple.test</a>');
    }
    expect(coordonneesGestion(null)).toBe(`<a href="mailto:${ADRESSE_GESTION_DEFAUT}" data-contact-email>${ADRESSE_GESTION_DEFAUT}</a>`);
  });
  it('sans adresse réglée : gestion@criterimmo.fr, et le téléphone s’il est renseigné ; un téléphone saisi n’est jamais du HTML', () => {
    expect(visible(coordonneesGestion({ telephone: '01 23 45 67 89', email: null }))).toBe('gestion@criterimmo.fr ou appelez le 01 23 45 67 89');
    const h = coordonneesGestion({ telephone: '01 <b>23</b>', email: null });
    expect(h).not.toContain('<b>');
    expect(h).toContain('01 &lt;b&gt;23&lt;/b&gt;');
  });
});

describe('🔴🔴 les trois pages, mot pour mot', () => {
  const cas: { nom: string; rendu: (c: typeof AVEC | { telephone: string | null; email: string | null } | null) => string; debut: string }[] = [
    { nom: 'informations transmises', rendu: (c) => pageDejaRecu(RECU, c),
      debut: 'Merci, vos informations nous ont bien été transmises le 17/12/2026. Pour toute modification, écrivez à' },
    { nom: 'demande plus active', rendu: (c) => pageDemandeInactive(c),
      debut: 'Cette demande n’est plus active. Pour nous transmettre des informations, écrivez à' },
    { nom: 'envoi non transmis', rendu: (c) => pageNonTransmise(c),
      debut: 'Vos informations n’ont pas pu être transmises au service gestion : cette demande n’est plus active. Pour nous transmettre des informations, écrivez à' },
  ];
  for (const { nom, rendu, debut } of cas) {
    it(`« ${nom} » : avec le téléphone renseigné, puis sans`, () => {
      expect(message(rendu(AVEC)), nom).toBe(`${debut} gestion@exemple.test ou appelez le 01 23 45 67 89.`);
      expect(message(rendu({ ...AVEC, telephone: null })), nom).toBe(`${debut} gestion@exemple.test.`);
      expect(message(rendu(null)), nom).toBe(`${debut} gestion@criterimmo.fr.`);
      expect(rendu({ ...AVEC, telephone: '  ' }), nom).not.toMatch(/tel:|appelez/);
    });
  }
  it('le numéro ne se coupe jamais en fin de ligne (vu à l’écran le 17/12 : « 01 23 45 67 » / « 89 » à 1 280 px) — l’adresse, elle, peut se couper', () => {
    const style = (/<style>([\s\S]*?)<\/style>/.exec(pageNonTransmise(AVEC))?.[1] ?? '').replace(/\s+/g, ' ');
    expect(style).toContain('.cpl-alerte a[data-contact-telephone],.cpl-accueil a[data-contact-telephone]{white-space:nowrap}');
    expect(style).toContain('.cpl-alerte a,.cpl-accueil a{color:inherit;text-decoration:underline;overflow-wrap:anywhere}');
  });
});

describe('🔴🔴 par la vraie page publique : le téléphone lu des Paramètres (`contact`), selon l’état du lien', () => {
  const deps = (etat: StatutLien['etat'], contact: DepsPage['contact']): DepsPage => ({
    lire: vi.fn(async () => null), deposer: vi.fn(async () => 'invalide' as const), journaliser: vi.fn(async () => {}), apresDepot: vi.fn(async () => {}),
    apresEchec: vi.fn(async () => {}), statut: vi.fn(async (): Promise<StatutLien> => ({ etat, recuLe: RECU })), contact,
    maintenant: () => 1_800_000_000_000, attendre: vi.fn(async () => {}), aujourdhui: () => '2026-12-17',
  });
  const get = (jeton: string): Request => new Request(`https://${HOTE}/complement/${jeton}`, { headers: { host: HOTE } });
  const post = (jeton: string, empreinte: Buffer): Request => new Request(`https://${HOTE}/complement/${jeton}`, { method: 'POST',
    body: new URLSearchParams({ csrf: signerCsrf(empreinte, 1_800_000_000_000), telephone: '06 11 22 33 44' }).toString(),
    headers: { host: HOTE, origin: `https://${HOTE}`, 'content-type': 'application/x-www-form-urlencoded' } });

  it('le lien qui a servi (200), la demande plus active (410), l’envoi non transmis (410) : le téléphone renseigné y est', async () => {
    const { jeton, empreinte } = genererJeton();
    const servi = await afficher(get(jeton), jeton, deps('deja_recu', vi.fn(async () => AVEC)));
    const inactive = await afficher(get(jeton), jeton, deps('close', vi.fn(async () => AVEC)));
    const nonTransmis = await envoyer(post(jeton, empreinte), jeton, deps('close', vi.fn(async () => AVEC)));
    for (const [r, statut] of [[servi, 200], [inactive, 410], [nonTransmis, 410]] as const) {
      expect(r.status).toBe(statut);
      expect(message(await r.text())).toMatch(/écrivez à gestion@exemple\.test ou appelez le 01 23 45 67 89\.$/);
    }
  });
  it('téléphone vide dans les Paramètres, ou coordonnées illisibles : l’adresse seule', async () => {
    const { jeton } = genererJeton();
    for (const contact of [vi.fn(async () => ({ telephone: null, email: 'gestion@exemple.test' })), vi.fn(async () => { throw new Error('base indisponible'); })]) {
      for (const etat of ['deja_recu', 'close'] as const) {
        const h = await (await afficher(get(jeton), jeton, deps(etat, contact))).text();
        expect(h).not.toMatch(/tel:|appelez/);
        expect(message(h)).toMatch(/écrivez à gestion@(exemple\.test|criterimmo\.fr)\.$/);
      }
    }
  });
});
