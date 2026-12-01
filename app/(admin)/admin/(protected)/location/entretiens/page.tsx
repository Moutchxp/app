import { accesLocation, REFUS_LOCATION } from '../acces';
import { PageEntretiens } from '../EntretiensPage';

/** TUILE LOCATION — « Entretiens » en pleine page (Arno, 01/12/2026, 11h34) : ouverte par le bouton de la ligne de titre de l'accueil Location, à côté de « 20 % à restituer ». */
export default async function Page() {
  const { autorise } = await accesLocation();
  return (
    <section className="gst-page">
      {autorise ? <PageEntretiens /> : <div className="svv-card" style={{ color: 'var(--color-svv-muted)' }}>{REFUS_LOCATION}</div>}
    </section>
  );
}
