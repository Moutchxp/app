'use client';

import { LienRetour } from '../_composants/NavigationRetour';
import { EcranEntretiens } from './Entretiens';
import { configDuSuivi, type CleSuivi } from '../../../../lib/suivis/configSuivis';

/** « Entretiens » dans la tuile Location (pleine page) ; retour à l'accueil Location (le même écran que la Gestion). */
export function PageEntretiens() {
  return <EcranEntretiens api="/api/admin/location" retour={<p className="loc-retour"><LienRetour href="/admin/location" mot="Location" /></p>} />;
}

/** 🔴🔴 (Arno, 01/12/2026, 21h28) un suivi annuel de justificatif en pleine page de la Location : le même écran (le moteur commun), sa configuration. */
export function PageSuivi({ suivi }: { suivi: CleSuivi }) {
  const config = configDuSuivi(suivi);
  if (config === null) return null;
  return <EcranEntretiens api="/api/admin/location" config={config} retour={<p className="loc-retour"><LienRetour href="/admin/location" mot="Location" /></p>} />;
}
