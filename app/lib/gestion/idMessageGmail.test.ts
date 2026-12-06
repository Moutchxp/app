import { describe, expect, it, vi } from 'vitest';
import { idPourRechercheGmail } from './idMessageGmail';
import { chercherParMessageId } from './google';
import { lienGmail } from './gmailMenu';

/**
 * 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — le `Message-ID` d'un mail reçu est écrit par son EXPÉDITEUR. Glissé tel quel dans une recherche
 * Gmail, `<a@b> OR is:unread>` désignait « ce message ou n'importe quel non-lu » : ouvrir le mail piégé retirait « non lu » à un autre
 * échange de la boîte de gestion.
 */
describe('un identifiant de message qui élargirait une recherche Gmail n’est pas cherché', () => {
  it.each([
    '<a@b> OR is:unread>',
    '<a@b OR from:proprietaire@exemple.fr>',
    'a@b is:unread',
    'a@b\tOR\tlabel:inbox',
    'a@b\nOR in:inbox',
    '{a@b is:unread}',
    '(a@b OR is:starred)',
    '"a@b" OR is:unread',
    'a@b\\ OR x',
    '<a@b><c@d>',
    '',
    '   ',
    `${'a'.repeat(1000)}@b`,
  ])('refuse %j', (id) => {
    expect(idPourRechercheGmail(id)).toBeNull();
  });

  it.each([
    ['<CAF=abc123+xyz_-@mail.gmail.com>', 'CAF=abc123+xyz_-@mail.gmail.com'],
    ['<6ab82696.1234@mx.google.com>', '6ab82696.1234@mx.google.com'],
    ["o'neil.42$%&*!#~|^`/?@exemple.fr", "o'neil.42$%&*!#~|^`/?@exemple.fr"],
    ['  <id@[192.0.2.1]>  ', 'id@[192.0.2.1]'],
  ])('garde un identifiant réel %j', (id, attendu) => {
    expect(idPourRechercheGmail(id)).toBe(attendu);
  });

  // `google.ts` ne s'autorise qu'un import : il recopie la règle. Les deux écritures doivent décider PAREIL, identifiant par identifiant.
  const PIEGES = ['<a@b> OR is:unread>', '<a@b OR from:proprietaire@exemple.fr>', 'a@b is:unread', 'a@b\tOR\tlabel:inbox', '{a@b is:unread}', '(a@b OR is:starred)',
    '"a@b" OR is:unread', 'a@b\\ OR x', '<a@b><c@d>', '', `${'a'.repeat(1000)}@b`];
  it.each(PIEGES)('🔴 `chercherParMessageId` (%j) : AUCUNE requête ne part vers Gmail — le message est « introuvable »', async (id) => {
    const fetchGmail = vi.fn();
    expect(idPourRechercheGmail(id)).toBeNull();
    expect(await chercherParMessageId('jeton', id, { fetch: fetchGmail } as never)).toEqual({ ok: true, valeur: null });
    expect(fetchGmail).not.toHaveBeenCalled();
  });

  it('`chercherParMessageId` : un identifiant réel est cherché seul, tel quel', async () => {
    const fetchGmail = vi.fn(async (_url: string, _init?: unknown) => new Response(JSON.stringify({ messages: [{ id: 'm1', threadId: 't1' }] }), { status: 200 }));
    const r = await chercherParMessageId('jeton', '<id.reel@exemple.fr>', { fetch: fetchGmail } as never);
    expect(r).toEqual({ ok: true, valeur: { id: 'm1', threadId: 't1', libelles: [] } });
    const url = new URL(String(fetchGmail.mock.calls[0][0]));
    expect(url.searchParams.get('q')).toBe('in:anywhere rfc822msgid:id.reel@exemple.fr');
  });

  it('le lien « ouvrir dans Gmail » n’est pas proposé pour un identifiant piégé (règle recopiée : mêmes décisions)', () => {
    for (const id of PIEGES) expect(lienGmail('gestion@criterimmo.fr', { messageIdRfc: id })).toBeNull();
    expect(lienGmail('gestion@criterimmo.fr', { messageIdRfc: '<a@b> OR is:unread>' })).toBeNull();
    expect(lienGmail('gestion@criterimmo.fr', { messageIdRfc: '<id.reel@exemple.fr>' })).toContain('rfc822msgid%3Aid.reel%40exemple.fr');
  });
});
