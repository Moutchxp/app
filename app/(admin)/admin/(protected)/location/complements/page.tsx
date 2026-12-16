import { accesLocation, REFUS_LOCATION } from '../acces';
import { SuiviComplements } from '../SuiviComplements';

/** TUILE LOCATION — le suivi « Compléments propriétaires » (Arno, 05/12/2026) : les demandes de compléments envoyées aux propriétaires. */
export default async function Page() {
  const { autorise, gestion } = await accesLocation();
  return (
    <section className="gst-page">
      {/* 🔴🔴 (Arno, 16/12/2026, 10h21) avec le droit Gestion, l'e-mail du propriétaire s'écrit depuis gestion@ (le module de la fiche du bien) */}
      {autorise ? <SuiviComplements droitGestion={gestion} /> : <div className="svv-card" style={{ color: 'var(--color-svv-muted)' }}>{REFUS_LOCATION}</div>}
    </section>
  );
}
