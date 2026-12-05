import { accesLocation, REFUS_LOCATION } from '../acces';
import { SuiviComplements } from '../SuiviComplements';

/** TUILE LOCATION — le suivi « Compléments propriétaires » (Arno, 05/12/2026) : les demandes de compléments envoyées aux propriétaires. */
export default async function Page() {
  const { autorise } = await accesLocation();
  return (
    <section className="gst-page">
      {autorise ? <SuiviComplements /> : <div className="svv-card" style={{ color: 'var(--color-svv-muted)' }}>{REFUS_LOCATION}</div>}
    </section>
  );
}
