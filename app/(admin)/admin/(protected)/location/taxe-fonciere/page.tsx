import { accesLocation, REFUS_LOCATION } from '../acces';
import { PageSuivi } from '../EntretiensPage';

/** TUILE LOCATION — « Taxe foncière » en pleine page (Arno, 01/12/2026, 21h28) : le suivi annuel des avis de taxe foncière des propriétaires. */
export default async function Page() {
  const { autorise } = await accesLocation();
  return (
    <section className="gst-page">
      {autorise ? <PageSuivi suivi="taxe_fonciere" /> : <div className="svv-card" style={{ color: 'var(--color-svv-muted)' }}>{REFUS_LOCATION}</div>}
    </section>
  );
}
