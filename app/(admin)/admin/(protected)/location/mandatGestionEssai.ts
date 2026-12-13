import { act } from 'react';

/**
 * 🔴🔴 (Arno, 13/12/2026) « [Mandat de gestion : N° de mandat et Date de signature] ces 2 champs doivent être obligatoires » : les épreuves de
 * « Nouveau bien » qui enregistrent un bien EN GESTION remplissent son mandat de gestion (N° et date de signature), comme un collaborateur.
 * Aide d'épreuve (jsdom), jamais importée par l'application.
 */
export async function remplirMandatGestion(racine: ParentNode, numero = 'MG-ESSAI-1', date = '2026-10-15'): Promise<void> {
  const n = racine.querySelector('[data-mandat-numero="gestion"]') as HTMLInputElement | null;
  const d = racine.querySelector('[data-mandat-date="gestion"]') as HTMLInputElement | null;
  if (n === null || d === null) throw new Error('Mandat de gestion introuvable : « En gestion » est-il choisi ?');
  for (const [champ, valeur] of [[n, numero], [d, date]] as const) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(champ, valeur);
      champ.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
}
