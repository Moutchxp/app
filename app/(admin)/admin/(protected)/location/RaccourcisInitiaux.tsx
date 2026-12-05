'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { RaccourcisAccueil } from '../../../../lib/location/raccourcisAccueil';

/**
 * 🔴 (Arno, 05/12/2026, audit de la lenteur) les raccourcis de l'accueil Location arrivent AVEC la page (calculés par le serveur) : chaque raccourci part de
 * ces valeurs, sans lecture de plus au premier affichage ; ailleurs (pas de fournisseur), il lit sa route comme avant. ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
const Contexte = createContext<RaccourcisAccueil | null>(null);
export function FournisseurRaccourcis({ valeurs, children }: { valeurs: RaccourcisAccueil | null; children?: ReactNode }) {
  return <Contexte.Provider value={valeurs}>{children}</Contexte.Provider>;
}
export const useRaccourcisInitiaux = (): RaccourcisAccueil | null => useContext(Contexte);
