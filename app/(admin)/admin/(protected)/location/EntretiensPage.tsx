'use client';

import { LienRetour } from '../_composants/NavigationRetour';
import { EcranEntretiens } from './Entretiens';

/** « Entretiens » dans la tuile Location (pleine page) ; retour à l'accueil Location (le même écran que la Gestion). */
export function PageEntretiens() {
  return <EcranEntretiens api="/api/admin/location" retour={<p className="loc-retour"><LienRetour href="/admin/location" mot="Location" /></p>} />;
}
