import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { intituleAdresse } from './catalogue';
import { genererJeton, signerAdresse, signerCsrf } from './jeton';
import { envoyer, MOTIF_ADRESSE_NON_CHOISIE, RELAIS_PAR_MINUTE, suggererAdresses, type DepsPage } from './pagePublique';
import type { LecturePublique } from './publicRepo';
import { CSP_PUBLIQUE, pageFormulaire, SCRIPT_ADRESSE } from './rendu';

/**
 * 🔴🔴 Arno (05/12/2026) — l'adresse de la page du propriétaire : auto-complétion OBLIGATOIRE par un relais de NOTRE serveur (Base Adresse Nationale),
 * jeton valide exigé, débit et longueur limités, suggestions signées ; une saisie libre est refusée CÔTÉ SERVEUR ; intitulés d'adresse en rouge.
 */
const HOTE = 'recette.exemple.fr';
const LECTURE: LecturePublique = { adresse: '1 rue X', prenom: null, nom: 'N', champs: ['adresseResidence', 'telephone'] };
const BAN = [{ banId: '75102_1', libelle: '12 Rue de la Paix 75002 Paris', voie: '12 Rue de la Paix', numero: '12', indice: null, codePostal: '75002', insee: '75102',
  commune: 'Paris', lat: null, lon: null, x: null, y: null, score: 0.9 }];

function deps(valides: Set<string>, over: Partial<DepsPage> = {}) {
  const depots: Record<string, unknown>[] = [];
  const lectures: string[] = [];
  let t = 1_800_000_000_000;
  const d: DepsPage = {
    lire: vi.fn(async (e: Buffer, pour: string) => { lectures.push(pour); return valides.has(e.toString('hex')) ? LECTURE : null; }),
    deposer: vi.fn(async (_e, _s, valeurs) => { depots.push(valeurs as Record<string, unknown>); return 'ok' as const; }),
    journaliser: vi.fn(async () => {}), apresDepot: async () => {}, maintenant: () => t, attendre: async (ms) => { t += ms; }, aujourdhui: () => '2026-12-05',
    chercherBan: vi.fn(async () => BAN), ...over,
  };
  return { d, depots, lectures };
}
const req = (chemin: string, init: RequestInit & { headers?: Record<string, string> } = {}) => new Request(`https://${HOTE}${chemin}`, { ...init, headers: { host: HOTE, ...(init.headers ?? {}) } });
beforeEach(() => { vi.stubEnv('GESTION_JETON_CLE', 'ef'.repeat(32)); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('le relais d’adresse', () => {
  it('jeton valide : suggestions de la BAN, seulement les champs d’adresse, chacune SIGNÉE pour ce jeton ; lecture tracée « lecture_adresse »', async () => {
    const { jeton, empreinte } = genererJeton();
    const f = deps(new Set([empreinte.toString('hex')]));
    const r = await suggererAdresses(req(`/complement/${jeton}/adresse?q=12%20rue%20de%20la%20paix`), jeton, f.d);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toContain('no-store');
    const j = await r.json() as { suggestions: Record<string, string>[] };
    expect(j.suggestions).toHaveLength(1);
    const x = j.suggestions[0]!;
    expect(Object.keys(x).sort()).toEqual(['codePostal', 'commune', 'libelle', 'signature', 'voie']);
    expect([x.libelle, x.codePostal, x.voie]).toEqual(['12 Rue de la Paix 75002 Paris', '75002', '12 Rue de la Paix']);
    expect(x.commune.toLowerCase()).toBe('paris');
    expect(x.signature).toBe(signerAdresse(empreinte, { voie: x.voie, codePostal: x.codePostal, commune: x.commune }));
    expect(f.lectures).toEqual(['lecture_adresse']);
  });
  it('🔴 sans jeton, jeton inconnu, fermé ou modifié : refusé (aucune suggestion, la BAN n’est même pas interrogée)', async () => {
    const { jeton } = genererJeton();
    const f = deps(new Set());
    for (const j of [jeton, 'court', `${jeton.slice(0, 42)}A`]) {
      const r = await suggererAdresses(req(`/complement/${j}/adresse?q=12%20rue`), j, f.d);
      expect(r.status).toBe(404);
      expect(await r.json()).toEqual({ suggestions: [] });
    }
    expect(f.d.chercherBan).not.toHaveBeenCalled();
  });
  it('saisie trop courte ou trop longue : refusée ; une demande sans rubrique d’adresse : refusée', async () => {
    const { jeton, empreinte } = genererJeton();
    const f = deps(new Set([empreinte.toString('hex')]));
    expect((await suggererAdresses(req(`/complement/${jeton}/adresse?q=12`), jeton, f.d)).status).toBe(400);
    expect((await suggererAdresses(req(`/complement/${jeton}/adresse?q=${'a'.repeat(121)}`), jeton, f.d)).status).toBe(400);
    const sansAdresse = deps(new Set([empreinte.toString('hex')]), { lire: vi.fn(async () => ({ ...LECTURE, champs: ['telephone'] })) });
    expect((await suggererAdresses(req(`/complement/${jeton}/adresse?q=12%20rue`), jeton, sansAdresse.d)).status).toBe(404);
  });
  it('débit limité par jeton : au-delà de 30 par minute, 429', async () => {
    const { jeton, empreinte } = genererJeton();
    const f = deps(new Set([empreinte.toString('hex')]));
    let dernier = 0;
    for (let i = 0; i <= RELAIS_PAR_MINUTE; i++) dernier = (await suggererAdresses(req(`/complement/${jeton}/adresse?q=12%20rue`), jeton, f.d)).status;
    expect(dernier).toBe(429);
  });
  it('🔴 le relais n’interroge JAMAIS nos tables : le module de la page publique n’importe ni la connexion normale ni un dépôt métier', () => {
    const src = readFileSync('app/lib/location/complement/pagePublique.ts', 'utf8');
    expect([...src.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]).filter((m) => /db\/client|Repo$/.test(m) && m !== './publicRepo')).toEqual([]);
  });
});

describe('🔴 l’envoi : une adresse n’est acceptée que CHOISIE dans les suggestions (contrôle serveur)', () => {
  let champsFn: (e: Buffer) => Record<string, string> = () => ({});
  const envoi = async () => {
    const { jeton, empreinte } = genererJeton();
    const f = deps(new Set([empreinte.toString('hex')]));
    const corps = { csrf: signerCsrf(empreinte, f.d.maintenant()), site_web: '', ...champsFn(empreinte) };
    const r = await envoyer(req(`/complement/${jeton}`, { method: 'POST', body: new URLSearchParams(corps).toString(),
      headers: { origin: `https://${HOTE}`, 'content-type': 'application/x-www-form-urlencoded' } }), jeton, f.d);
    return { r, depots: f.depots };
  };
  const P = { voie: '12 Rue de la Paix', codePostal: '75002', commune: 'Paris' };
  it('suggestion choisie (signature du relais) : acceptée et déposée', async () => {
    champsFn = (e) => ({ adresseResidence_voie: P.voie, adresseResidence_codePostal: P.codePostal, adresseResidence_commune: P.commune, adresseResidence_signature: signerAdresse(e, P) });
    const { r, depots } = await envoi();
    expect(await r.text()).toContain('Merci, vos informations ont bien été transmises au service gestion.'); // 🔴🔴 (Arno, 15/12/2026) ses mots
    expect(depots).toEqual([{ adresseResidence: { voie: P.voie, codePostal: P.codePostal, commune: P.commune } }]);
  });
  it('saisie libre (sans signature), retouchée après le choix, ou signée pour un AUTRE jeton : refusée, rien de déposé', async () => {
    const autre = genererJeton().empreinte;
    for (const f of [
      () => ({ adresseResidence_voie: P.voie, adresseResidence_codePostal: P.codePostal, adresseResidence_commune: P.commune }),
      (e: Buffer) => ({ adresseResidence_voie: '13 Rue de la Paix', adresseResidence_codePostal: P.codePostal, adresseResidence_commune: P.commune, adresseResidence_signature: signerAdresse(e, P) }),
      () => ({ adresseResidence_voie: P.voie, adresseResidence_codePostal: P.codePostal, adresseResidence_commune: P.commune, adresseResidence_signature: signerAdresse(autre, P) }),
    ]) {
      champsFn = f;
      const { r, depots } = await envoi();
      expect(await r.text()).toContain('Choisissez l’adresse dans la liste proposée');
      expect(MOTIF_ADRESSE_NON_CHOISIE).toMatch(/^Choisissez l’adresse dans la liste proposée/);
      expect(depots).toEqual([]);
    }
  });
});

describe('③ les intitulés d’adresse en rouge, et la CSP', () => {
  it('« Adresse principale » ; « Logement loué » ; « Annexe — Parking / Cave / Autre »', () => {
    expect(intituleAdresse('adresseResidence')).toBe('Adresse principale');
    expect(intituleAdresse('adresseLogement')).toBe('Logement loué');
    expect(intituleAdresse('adresseAnnexe_parking')).toBe('Annexe — Parking');
    expect(intituleAdresse('adresseAnnexe_cave')).toBe('Annexe — Cave');
    expect(intituleAdresse('adresseAnnexe_autre')).toBe('Annexe — Autre');
    expect(intituleAdresse('adresseAnnexe')).toBe('Annexe');
  });
  it('la page : l’intitulé rouge au-dessus du bloc, le champ de recherche relié au relais du jeton, les parties en champs cachés, le script seul autorisé', () => {
    const h = pageFormulaire({ adresse: 'x', prenom: null, nom: 'N', champs: ['adresseResidence'], action: '/complement/JETON', actionArret: '/complement/JETON/arret', csrf: 'c' });
    expect(h).toMatch(/<span class="cpl-intitule-adresse" data-intitule-adresse><span aria-hidden="true">◆ <\/span>Adresse principale<\/span>/);
    expect(h).toContain('data-relais="/complement/JETON/adresse"');
    expect(h).toContain('<input type="hidden" name="adresseResidence_signature"');
    expect(h).toContain('Adresse introuvable ? Indiquez-la dans le champ Commentaires.');
    expect(h).toContain(`<script>${SCRIPT_ADRESSE}</script>`);
    expect(h.split('<script').length - 1).toBe(1);
    // CSP : le seul script autorisé par son empreinte, aucun appel du navigateur vers un domaine tiers
    expect(CSP_PUBLIQUE).toMatch(/script-src 'sha256-[A-Za-z0-9+/=]+'/);
    expect(CSP_PUBLIQUE).toContain("connect-src 'self'");
    expect(CSP_PUBLIQUE).not.toMatch(/https?:|\*|unsafe/);
    expect(SCRIPT_ADRESSE).not.toMatch(/https?:\/\/|innerHTML|eval\(/);
    // rouge lisible en sombre : la page porte sa variante sombre
    expect(h).toContain('@media (prefers-color-scheme:dark)');
  });
  it('sans rubrique d’adresse : aucun script sur la page', () => {
    const h = pageFormulaire({ adresse: 'x', prenom: null, nom: 'N', champs: ['telephone'], action: '/a', actionArret: '/b', csrf: 'c' });
    expect(h).not.toContain('<script');
  });
});
