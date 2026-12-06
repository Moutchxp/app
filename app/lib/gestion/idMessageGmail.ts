/**
 * ══ 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — LE `Message-ID` D'UN MAIL REÇU N'ENTRE PLUS TEL QUEL DANS UNE RECHERCHE GMAIL — PUR ═══════════════════
 *
 * Pour retrouver un message dans la boîte, l'application écrit la recherche `in:anywhere rfc822msgid:<Message-ID>`. Or le `Message-ID` est un
 * en-tête que l'EXPÉDITEUR écrit : un mail reçu de n'importe qui pouvait porter `Message-ID: <a@b> OR is:unread>`, et la recherche devenait
 * « ce message OU n'importe quel non-lu » — le geste suivant (retirer « non lu », étoile, spam) frappait alors un AUTRE échange de la boîte, et ce
 * mauvais identifiant était mémorisé.
 *
 * Un `Message-ID` réel ne contient ni blanc, ni guillemet, ni parenthèse, ni accolade : ce sont justement les signes qui, dans une recherche Gmail,
 * séparent des termes ou les groupent. Un identifiant qui en porte n'est donc plus cherché du tout (le message est « introuvable dans Gmail », ce que
 * l'écran sait déjà dire) — jamais une recherche élargie.
 */
export function idPourRechercheGmail(messageIdRfc: string | null | undefined): string | null {
  const nu = (messageIdRfc ?? '').trim().replace(/^</, '').replace(/>$/, '');
  if (nu === '' || nu.length > 998) return null; // 998 : la longueur maximale d'une ligne d'en-tête
  return /^[^\s"(){}<>\\]+$/.test(nu) ? nu : null;
}
