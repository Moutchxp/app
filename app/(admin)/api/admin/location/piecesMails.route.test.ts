import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026 ; constat F5) — LA FENÊTRE « JUSTIFICATIF REÇU » : LES ROUTES NE RENDENT D'UNE PIÈCE DE MAIL QUE CE QUE
 * L'ÉCRAN AFFICHE. Elles rendaient chaque ligne telle que la base la donne : en plus, l'objet du mail d'une pièce de la conversation,
 * l'identifiant du message, la taille, « disponible », et le type d'une autre pièce du bien. Les routes Location et Gestion servent le même
 * écran : mêmes champs des deux côtés. Dépôts simulés (aucune base).
 * ⚠️ Le reste (nom, date, expéditeur, objet des autres mails du bien) est AFFICHÉ à tout compte de la tuile : laissé tel quel (proposition).
 */
vi.mock('server-only', () => ({}));
vi.mock('../../../../lib/db/client', () => ({ query: vi.fn(async () => ({ rows: [], rowCount: 0 })), withTransaction: vi.fn(), closePool: vi.fn() }));
vi.mock('../../../../lib/location/garde', () => ({ exigerLocation: async () => ({ ok: true, auteurId: 8 }) }));
vi.mock('../../../../lib/admin/garde', () => ({ exigerAdministrateur: async () => ({ refus: new Response(null, { status: 403 }) }), exigerCompteActif: async () => null }));
vi.mock('../../../../lib/gestion/auteur', () => ({ auteurDeLaRequete: async () => ({ id: 8, libelle: 'Collaborateur' }) }));

const DE_LA_BASE = [
  { pieceId: 40, nom: 'attestation.pdf', typeMime: 'application/pdf', tailleOctets: 182_304, disponible: true, recuLe: '02/12/2026', de: 'Alice LOCATAIRE', objet: 'RE: votre attestation — et ma situation', messageId: 9001 },
  { pieceId: 41, nom: 'photo.jpg', typeMime: null, tailleOctets: 0, disponible: false, recuLe: null, de: '—', objet: null, messageId: 9002 },
];
const PROPOSEES = [
  { id: 50, nom: 'facture.pdf', typeMime: 'application/pdf', recuLe: '01/12/2026', objet: 'Facture chaudière' },
  { id: 51, nom: 'devis.docx', typeMime: null, recuLe: null, objet: null },
];
const piecesDeLaConversation = vi.fn(async (..._a: unknown[]) => DE_LA_BASE);
const piecesProposeesFacture = vi.fn(async (..._a: unknown[]) => PROPOSEES);
vi.mock('../../../../lib/location/suiviEntretienRepo', async (orig) => ({ ...(await orig<object>()),
  piecesDeLaConversation: (...a: unknown[]) => piecesDeLaConversation(...a), piecesProposeesFacture: (...a: unknown[]) => piecesProposeesFacture(...a) }));
const piecesConversationSuivi = vi.fn(async (..._a: unknown[]) => DE_LA_BASE);
vi.mock('../../../../lib/suivis/suiviAnnuelRepo', async (orig) => ({ ...(await orig<object>()), piecesConversationSuivi: (...a: unknown[]) => piecesConversationSuivi(...a) }));

const location = await import('./route');
const gestion = await import('../gestion/preavis/route');
const ROUTES: [string, (q: string) => Promise<Response>][] = [
  ['Location', (q) => location.GET(new Request(`http://x/api/admin/location?${q}`))],
  ['Gestion', (q) => gestion.GET(new Request(`http://x/api/admin/gestion/preavis?${q}`))],
];
/** Les champs que `Entretiens.tsx` lit : la conversation (miniature, nom, date · expéditeur, aperçu) ; les autres pièces (nom, date · objet). */
const VUS_CONVERSATION = ['pieceId', 'nom', 'typeMime', 'recuLe', 'de'];
const VUS_PROPOSEES = ['id', 'nom', 'recuLe', 'objet'];

beforeEach(() => { vi.clearAllMocks(); });

describe.each(ROUTES)('route %s — « Justificatif reçu »', (_nom, lire) => {
  it('🔴 les pièces de la conversation : ni l’objet du mail, ni l’identifiant du message, ni la taille, ni « disponible » ne sortent', async () => {
    const r = await lire('piecesConversation=7&ligne=7-1');
    expect(r.status).toBe(200);
    const { data } = await r.json() as { data: Record<string, unknown>[] };
    expect(data).toHaveLength(2);
    for (const p of data) expect(Object.keys(p).sort()).toEqual([...VUS_CONVERSATION].sort());
    expect(JSON.stringify(data)).not.toMatch(/ma situation|9001|9002|182304|disponible|tailleOctets|messageId|objet/);
  });

  it('ÉCRAN INCHANGÉ : chaque champ que la fenêtre lit d’une pièce de la conversation est rendu tel quel', async () => {
    const { data } = await (await lire('piecesConversation=7&ligne=7-1')).json() as { data: Record<string, unknown>[] };
    DE_LA_BASE.forEach((p, i) => { for (const k of VUS_CONVERSATION) expect(data[i][k], k).toEqual((p as Record<string, unknown>)[k]); });
  });

  it('🔴 les autres pièces du bien : le type ne sort plus ; nom, date et objet (affichés) sont rendus tels quels', async () => {
    const { data } = await (await lire('piecesEntretien=7')).json() as { data: Record<string, unknown>[] };
    expect(data).toEqual([{ id: 50, nom: 'facture.pdf', recuLe: '01/12/2026', objet: 'Facture chaudière' }, { id: 51, nom: 'devis.docx', recuLe: null, objet: null }]);
    for (const p of data) expect(Object.keys(p).sort()).toEqual([...VUS_PROPOSEES].sort());
  });

  it('les suivis annuels (même fenêtre, même porte) : même réduction', async () => {
    const { data } = await (await lire('piecesConversation=7&ligne=7-1&suivi=assurance_locataire')).json() as { data: Record<string, unknown>[] };
    expect(piecesConversationSuivi).toHaveBeenCalledWith('assurance_locataire', 7, '7-1');
    for (const p of data) expect(Object.keys(p).sort()).toEqual([...VUS_CONVERSATION].sort());
  });
});

describe('ÉCRAN INCHANGÉ — la fenêtre ne lit aucun des champs retirés', () => {
  const ecran = readFileSync('app/(admin)/admin/(protected)/location/Entretiens.tsx', 'utf8');
  it('pièces de la conversation : nom, date · expéditeur, miniature et aperçu par son identifiant et son type', () => {
    const bloc = ecran.slice(ecran.indexOf('data-ent-miniatures'), ecran.indexOf('ent-autres-pieces-titre'));
    expect(bloc).toContain('{p.nom}');
    expect(bloc).toContain('[p.recuLe, p.de]');
    expect(bloc).not.toMatch(/p\.(objet|messageId|tailleOctets|disponible)\b/);
    expect(ecran).toContain("typeMime: apercu.typeMime ?? ''");
  });
  it('autres pièces du bien : nom, date · objet', () => {
    const bloc = ecran.slice(ecran.indexOf('<div className="ent-pieces">'), ecran.indexOf('<p className="ent-ou">'));
    expect(bloc).toContain('[p.recuLe, p.objet]');
    expect(bloc).not.toMatch(/p\.(typeMime|messageId|tailleOctets|disponible)\b/);
  });
});
