import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { estIpPrivee, formeDAdresseIp, motsIpv6, refusDeLAdresse, TAILLE_MAX_IMAGE } from './relaisImage';
import { allerChercherImage, DEPS_RELAIS, type AdresseResolue, type DepsRelais, type ReponseDistante } from './relaisImageReel';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat E3 de l'audit du 13/11/2026) — LE RELAIS D'IMAGES NE PEUT PLUS ÊTRE RETOURNÉ CONTRE
 * NOS PROPRES SERVICES. Un mail reçu de n'importe qui peut porter `<img src="…">` ; quand un collaborateur l'ouvre, NOTRE serveur va
 * chercher l'image. Ces épreuves prouvent que l'attaque est bloquée :
 *   · par l'ÉCRITURE de l'adresse (toutes les façons d'écrire 127.0.0.1 ou un réseau privé, IPv6 comprise) ;
 *   · par la RÉSOLUTION du nom (un nom public qui désigne une adresse interne) ;
 *   · par la CONNEXION (elle part vers l'adresse vérifiée, jamais vers une seconde résolution) ;
 *   · à CHAQUE redirection.
 */

describe('🔴 écriture de l’adresse : toutes les façons de désigner l’intérieur sont refusées', () => {
  it.each([
    ['http://[::ffff:127.0.0.1]:9000/svav/secret', 'le contournement constaté le 13/11/2026 (MinIO en boucle locale)'],
    ['http://[::ffff:7f00:1]:9000/', 'la même adresse, en hexadécimal'],
    ['http://[::ffff:a00:1]/', '10.0.0.1 écrite en IPv6'],
    ['http://[::ffff:169.254.169.254]/latest/meta-data/', 'métadonnées de l’hébergeur écrites en IPv6'],
    ['http://[0:0:0:0:0:ffff:7f00:1]/', 'forme longue'],
    ['http://[::127.0.0.1]/', 'IPv4 « compatible »'],
    ['http://[64:ff9b::7f00:1]/', 'NAT64 vers la boucle locale'],
    ['http://[64:ff9b:1::1]/', 'NAT64 local'],
    ['http://[2002:7f00:1::]/', '6to4 vers la boucle locale'],
    ['http://[2002:a00:1::1]/', '6to4 vers 10.0.0.1'],
    ['http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/', 'Teredo'],
    ['http://[fc00::1]/', 'local unique'],
    ['http://[fd12:3456:789a::1]/', 'local unique'],
    ['http://[fe80::1]/', 'lien local'],
    ['http://[fec0::1]/', 'local de site'],
    ['http://[ff02::1]/', 'multidiffusion'],
    ['http://[::]/', 'adresse nulle'],
    ['http://2130706433/', '127.0.0.1 en un seul nombre'],
    ['http://0x7f.0.0.1/', '127.0.0.1 en hexadécimal'],
    ['http://0177.0.0.1/', '127.0.0.1 en octal'],
    ['http://127.1/', '127.0.0.1 abrégée'],
    ['http://100.64.0.1/', 'réseau partagé d’opérateur'],
    ['http://192.0.0.8/', 'plage de protocoles'],
    ['http://198.18.0.1/', 'banc d’essai'],
    ['http://224.0.0.1/', 'multidiffusion'],
    ['http://255.255.255.255/', 'diffusion'],
    ['http://localhost./a.png', 'localhost avec un point final'],
    ['http://minio.localhost/a.png', 'sous-domaine de localhost'],
    ['http://metadata.google.internal/computeMetadata/v1/', 'nom interne d’hébergeur'],
    ['http://utilisateur:secret@exemple.fr/a.png', 'identifiants dans l’adresse'],
  ])('refuse « %s » (%s)', (url) => {
    expect(refusDeLAdresse(url)).not.toBeNull();
  });

  it('accepte toujours une adresse publique, IPv4 comme IPv6', () => {
    expect(refusDeLAdresse('https://lh5.googleusercontent.com/abc')).toBeNull();
    expect(refusDeLAdresse('http://8.8.8.8/a.png')).toBeNull();
    expect(refusDeLAdresse('https://[2a00:1450:4007:80e::200e]/a.png')).toBeNull();
    expect(refusDeLAdresse('http://[::ffff:8.8.8.8]/a.png')).toBeNull(); // une IPv4 PUBLIQUE écrite en IPv6 reste publique
    expect(refusDeLAdresse('https://163.com/logo.png')).toBeNull();     // un nom de domaine qui commence par des chiffres
  });
});

describe('🔴 adresse obtenue après résolution : `estIpPrivee` lit ce que rend le DNS', () => {
  it.each(['127.0.0.1', '127.255.255.254', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.0.1', '169.254.169.254', '0.0.0.0',
    '::1', '::', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.1.2.3', 'fe80::1%lo0', 'fd00::1', '64:ff9b::a00:1', '2002:c0a8:1::'])(
    '« %s » est interne', (ip) => { expect(estIpPrivee(ip)).toBe(true); });

  it.each(['93.184.216.34', '8.8.8.8', '172.32.0.1', '100.63.255.255', '2606:2800:220:1:248:1893:25c8:1946', '2a00:1450:4007:80e::200e', '64:ff9b::808:808'])(
    '« %s » est publique', (ip) => { expect(estIpPrivee(ip)).toBe(false); });

  it('une forme d’adresse illisible est refusée par défaut, un nom ne l’est pas', () => {
    expect(estIpPrivee('1:2:3')).toBe(true);        // IPv6 tronquée
    expect(estIpPrivee('300.1.1.1')).toBe(true);    // octet impossible
    expect(estIpPrivee('12345')).toBe(true);        // un nombre seul
    expect(estIpPrivee('exemple.fr')).toBe(false);  // un nom : résolu par l'appelant
    expect(formeDAdresseIp('exemple.fr')).toBe(false);
    expect(formeDAdresseIp('[::1]')).toBe(true);
  });

  it('lit une IPv6 en 8 mots, « :: » et suffixe IPv4 compris', () => {
    expect(motsIpv6('::1')).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(motsIpv6('::ffff:127.0.0.1')).toEqual([0, 0, 0, 0, 0, 0xffff, 0x7f00, 1]);
    expect(motsIpv6('2001:db8::8:800:200c:417a')).toEqual([0x2001, 0xdb8, 0, 0, 8, 0x800, 0x200c, 0x417a]);
    expect(motsIpv6('1::2::3')).toBeNull();
    expect(motsIpv6('1.2.3.4::1')).toBeNull();
    expect(motsIpv6('exemple.fr')).toBeNull();
  });
});

/* ══ le parcours entier, réseau simulé ════════════════════════════════════════════════════════════════════════════════════════════════ */

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const image = (): ReponseDistante => ({ statut: 200, entetes: { 'content-type': 'image/png' }, corps: PNG });
const redirection = (vers: string): ReponseDistante => ({ statut: 302, entetes: { location: vers }, corps: Buffer.alloc(0) });

function reseau(dns: Record<string, AdresseResolue[] | Error>, reponses: Record<string, ReponseDistante>): DepsRelais & { resoudre: ReturnType<typeof vi.fn>; demander: ReturnType<typeof vi.fn> } {
  return {
    resoudre: vi.fn(async (hote: string) => {
      const r = dns[hote];
      if (r === undefined) throw new Error(`ENOTFOUND ${hote}`);
      if (r instanceof Error) throw r;
      return r;
    }),
    demander: vi.fn(async (url: URL) => {
      const r = reponses[url.toString()];
      if (r === undefined) throw new Error(`aucune réponse simulée pour ${url.toString()}`);
      return r;
    }),
  };
}
const PUBLIQUE: AdresseResolue[] = [{ address: '93.184.216.34', family: 4 }];

describe('🔴 résolution du nom : un nom public qui désigne l’intérieur n’est jamais appelé', () => {
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });

  it.each([
    ['boucle locale', [{ address: '127.0.0.1', family: 4 }]],
    ['boucle locale IPv6', [{ address: '::1', family: 6 }]],
    ['réseau privé', [{ address: '10.0.0.12', family: 4 }]],
    ['métadonnées de l’hébergeur', [{ address: '169.254.169.254', family: 4 }]],
    ['IPv4 interne écrite en IPv6', [{ address: '::ffff:192.168.1.10', family: 6 }]],
    ['UNE adresse interne parmi des publiques', [{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }]],
  ])('refuse un nom qui désigne : %s — aucune requête ne part', async (_cas, adresses) => {
    const deps = reseau({ 'piege.exemple.fr': adresses as AdresseResolue[] }, {});
    expect(await allerChercherImage('http://piege.exemple.fr:9000/svav/a.png', deps)).toBeNull();
    expect(deps.resoudre).toHaveBeenCalledWith('piege.exemple.fr');
    expect(deps.demander).not.toHaveBeenCalled();
  });

  it('un nom qui ne se résout pas, ou qui ne désigne rien : pas d’image, aucune requête', async () => {
    const deps = reseau({ 'vide.exemple.fr': [] }, {});
    expect(await allerChercherImage('http://inconnu.exemple.fr/a.png', deps)).toBeNull();
    expect(await allerChercherImage('http://vide.exemple.fr/a.png', deps)).toBeNull();
    expect(deps.demander).not.toHaveBeenCalled();
  });

  it('un nom public : la requête part vers les adresses VÉRIFIÉES (et elles seules)', async () => {
    const deps = reseau({ 'images.exemple.fr': PUBLIQUE }, { 'https://images.exemple.fr/logo.png': image() });
    const r = await allerChercherImage('https://images.exemple.fr/logo.png', deps);
    expect(r?.type).toBe('image/png');
    expect(Buffer.from(r!.corps).equals(PNG)).toBe(true);
    expect(deps.demander).toHaveBeenCalledTimes(1);
    expect(deps.demander.mock.calls[0][1]).toEqual(PUBLIQUE);
  });

  it('une adresse IP publique littérale n’est pas résolue, elle se désigne elle-même', async () => {
    const deps = reseau({}, { 'http://93.184.216.34/a.png': image() });
    expect(await allerChercherImage('http://93.184.216.34/a.png', deps)).not.toBeNull();
    expect(deps.resoudre).not.toHaveBeenCalled();
    expect(deps.demander.mock.calls[0][1]).toEqual([{ address: '93.184.216.34', family: 4 }]);
  });

  it('une adresse interne littérale n’est jamais appelée', async () => {
    const deps = reseau({}, {});
    for (const url of ['http://127.0.0.1:9000/a.png', 'http://[::ffff:127.0.0.1]:9000/a.png', 'http://[::1]:5432/', 'http://169.254.169.254/latest/meta-data/']) {
      expect(await allerChercherImage(url, deps)).toBeNull();
    }
    expect(deps.resoudre).not.toHaveBeenCalled();
    expect(deps.demander).not.toHaveBeenCalled();
  });
});

describe('🔴 redirections : chacune est revérifiée (écriture ET résolution)', () => {
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });

  it('une adresse publique qui redirige vers la boucle locale est arrêtée à la redirection', async () => {
    const deps = reseau({ 'images.exemple.fr': PUBLIQUE }, { 'https://images.exemple.fr/logo.png': redirection('http://127.0.0.1:9000/svav/secret') });
    expect(await allerChercherImage('https://images.exemple.fr/logo.png', deps)).toBeNull();
    expect(deps.demander).toHaveBeenCalledTimes(1); // la première seulement : la cible de la redirection n'est jamais appelée
  });

  it('une adresse publique qui redirige vers un NOM désignant l’intérieur est arrêtée à la redirection', async () => {
    const deps = reseau({ 'images.exemple.fr': PUBLIQUE, 'interne.exemple.fr': [{ address: '10.0.0.5', family: 4 }] },
      { 'https://images.exemple.fr/logo.png': redirection('https://interne.exemple.fr/a.png') });
    expect(await allerChercherImage('https://images.exemple.fr/logo.png', deps)).toBeNull();
    expect(deps.demander).toHaveBeenCalledTimes(1);
  });

  it('une redirection vers une autre adresse publique est suivie', async () => {
    const deps = reseau({ 'images.exemple.fr': PUBLIQUE, 'cdn.exemple.fr': [{ address: '151.101.1.1', family: 4 }] },
      { 'https://images.exemple.fr/logo.png': redirection('https://cdn.exemple.fr/v2/logo.png'), 'https://cdn.exemple.fr/v2/logo.png': image() });
    expect(await allerChercherImage('https://images.exemple.fr/logo.png', deps)).not.toBeNull();
    expect(deps.demander.mock.calls[1][1]).toEqual([{ address: '151.101.1.1', family: 4 }]);
  });

  it('une boucle de redirections s’arrête', async () => {
    const deps = reseau({ 'images.exemple.fr': PUBLIQUE }, { 'https://images.exemple.fr/a': redirection('https://images.exemple.fr/a') });
    expect(await allerChercherImage('https://images.exemple.fr/a', deps)).toBeNull();
    expect(deps.demander.mock.calls.length).toBeLessThanOrEqual(4);
  });
});

describe('ce qui revient n’est rendu que si c’est une image de taille raisonnable', () => {
  const cas = async (r: ReponseDistante) => allerChercherImage('https://images.exemple.fr/x', reseau({ 'images.exemple.fr': PUBLIQUE }, { 'https://images.exemple.fr/x': r }));
  it('refuse du HTML, du texte et un SVG', async () => {
    expect(await cas({ statut: 200, entetes: { 'content-type': 'text/html' }, corps: Buffer.from('<script>') })).toBeNull();
    expect(await cas({ statut: 200, entetes: { 'content-type': 'application/json' }, corps: Buffer.from('{}') })).toBeNull();
    expect(await cas({ statut: 200, entetes: { 'content-type': 'image/svg+xml' }, corps: Buffer.from('<svg/>') })).toBeNull();
    expect(await cas({ statut: 200, entetes: {}, corps: PNG })).toBeNull();
  });
  it('refuse une réponse trop lourde (annoncée, ou constatée à la lecture) et un contenu compressé', async () => {
    expect(await cas({ statut: 200, entetes: { 'content-type': 'image/png', 'content-length': String(TAILLE_MAX_IMAGE + 1) }, corps: PNG })).toBeNull();
    expect(await cas({ statut: 200, entetes: { 'content-type': 'image/png' }, corps: null })).toBeNull();
    expect(await cas({ statut: 200, entetes: { 'content-type': 'image/png', 'content-encoding': 'gzip' }, corps: PNG })).toBeNull();
  });
  it('refuse une erreur du serveur d’en face', async () => {
    expect(await cas({ statut: 404, entetes: { 'content-type': 'image/png' }, corps: Buffer.alloc(0) })).toBeNull();
    expect(await cas({ statut: 500, entetes: {}, corps: Buffer.alloc(0) })).toBeNull();
  });
});

/* ══ la vraie requête : la connexion part vers l'adresse IMPOSÉE, quel que soit le nom ══════════════════════════════════════════════════ */

describe('🔴 connexion : le nom n’est jamais résolu une seconde fois (vraie requête, serveur d’épreuve local)', () => {
  let serveur: Server;
  let port = 0;
  const vus: { hote: string | undefined; chemin: string | undefined }[] = [];

  beforeAll(async () => {
    serveur = createServer((req, res) => {
      vus.push({ hote: req.headers.host, chemin: req.url });
      if (req.url === '/redirige') { res.writeHead(302, { Location: 'http://127.0.0.1:1/ailleurs' }); res.end(); return; }
      if (req.url === '/lourd') { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(Buffer.alloc(4096, 1)); return; }
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(PNG);
    });
    await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', ok));
    port = (serveur.address() as AddressInfo).port;
  });
  afterAll(async () => { await new Promise<void>((ok) => serveur.close(() => ok())); });
  beforeEach(() => { vus.length = 0; });

  it('un nom qui n’existe dans aucun DNS aboutit quand même : seule l’adresse vérifiée compte', async () => {
    // « image.exemple.invalid » ne se résout NULLE PART (.invalid est réservé) : si la requête refaisait une résolution, elle échouerait.
    const r = await DEPS_RELAIS.demander(new URL(`http://image.exemple.invalid:${port}/logo.png`), [{ address: '127.0.0.1', family: 4 }], 5000, 1024);
    expect(r.statut).toBe(200);
    expect(r.corps?.equals(PNG)).toBe(true);
    expect(vus).toEqual([{ hote: `image.exemple.invalid:${port}`, chemin: '/logo.png' }]); // le nom reste dans l'en-tête Host
  });

  it('ne suit jamais une redirection seule : elle est rendue à l’appelant, qui la revérifie', async () => {
    const r = await DEPS_RELAIS.demander(new URL(`http://image.exemple.invalid:${port}/redirige`), [{ address: '127.0.0.1', family: 4 }], 5000, 1024);
    expect(r.statut).toBe(302);
    expect(r.entetes.location).toBe('http://127.0.0.1:1/ailleurs');
    expect(vus).toHaveLength(1);
  });

  it('arrête la lecture dès que la taille permise est dépassée', async () => {
    const r = await DEPS_RELAIS.demander(new URL(`http://image.exemple.invalid:${port}/lourd`), [{ address: '127.0.0.1', family: 4 }], 5000, 1024);
    expect(r.statut).toBe(200);
    expect(r.corps).toBeNull();
  });

  it('le parcours entier refuse CE serveur local quand un nom le désigne (aucune requête reçue)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const deps: DepsRelais = { resoudre: async () => [{ address: '127.0.0.1', family: 4 }], demander: DEPS_RELAIS.demander };
    expect(await allerChercherImage(`http://piege.exemple.fr:${port}/logo.png`, deps)).toBeNull();
    expect(vus).toHaveLength(0);
  });
});
