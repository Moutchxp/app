import { accesLocation, REFUS_LOCATION } from '../acces';
import { PageSuivi } from '../EntretiensPage';

/** TUILE LOCATION — « Assurance PNO » en pleine page (Arno, 01/12/2026, 21h28) : le suivi annuel des attestations d’assurance PNO des propriétaires. */
export default async function Page() {
  const { autorise } = await accesLocation();
  return (
    <section className="gst-page">
      {autorise ? <PageSuivi suivi="assurance_pno" /> : <div className="svv-card" style={{ color: 'var(--color-svv-muted)' }}>{REFUS_LOCATION}</div>}
    </section>
  );
}
