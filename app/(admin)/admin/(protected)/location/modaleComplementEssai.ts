import { act } from 'react';

/**
 * 🔴🔴 (Arno, 05/12/2026) — Pour les épreuves de « Nouveau bien » / « Modifier le bien » / « Créer un nouveau propriétaire » : la modale « Il manque
 * des informations » (demande de compléments) s'ouvre désormais au clic sur « Enregistrer » quand une information manque. Les épreuves qui
 * éprouvent AUTRE CHOSE que cette modale la passent par « Valider sans envoyer » (rien n'est demandé au propriétaire), comme le ferait un
 * collaborateur. Rend vrai si la modale était ouverte.
 */
export async function validerSansEnvoyer(): Promise<boolean> {
  const calmer = async (): Promise<void> => { for (let i = 0; i < 12; i++) await act(async () => { await Promise.resolve(); }); };
  await calmer();
  const bouton = document.querySelector('[data-complement-sans-envoi]') as HTMLButtonElement | null;
  if (bouton === null) return false;
  await act(async () => { bouton.click(); });
  await calmer();
  await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  await calmer();
  return true;
}
