import { accesLocation, REFUS_LOCATION } from '../../acces';
import { PageParametresLocation } from '../../ParametresLocation';
import { redirect } from 'next/navigation';
import { adresseSuivis, listeDe, ongletDe, PAGE_PARAMETRES } from '../../parametresAdresse';

/**
 * 🔴 Arno (25/10/2026) — « PARAMÈTRES LOCATION » EN PAGE, depuis Outils de suivi : `/admin/location/outils/parametres?onglet=…` (+
 * `&apporteur=…&panneau=…`), dans le gabarit de l'admin (colonne de gauche conservée). Le MÊME composant que la modale (un seul jeu de
 * composants) ; la modale reste pour les autres raccourcis de l'application. Comme la roue et la brique : administrateurs seulement.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { autorise, administrateur } = await accesLocation();
  const p = await searchParams;
  const onglet = ongletDe(p.onglet) ?? 'apporteurs';
  // 🔴🔴 (Arno, 03/12/2026) les anciennes adresses (« Rappels d'entretien », « Suivis annuels ») redirigent vers le bon sous-onglet de « Suivis »
  const s = adresseSuivis(onglet, Array.isArray(p.suivi) ? p.suivi[0] : p.suivi);
  if (s !== null && s.redirige) redirect(`${PAGE_PARAMETRES}?onglet=suivis&suivi=${s.suivi}`);
  return (
    <section className="gst-page">
      {!autorise ? <div className="svv-card" style={{ color: 'var(--color-svv-muted)' }}>{REFUS_LOCATION}</div>
        : !administrateur ? <div className="svv-card" style={{ color: 'var(--color-svv-muted)' }} data-parametres-refus>Paramètres Location : réservé aux administrateurs.</div>
        : <PageParametresLocation ongletInitial={onglet} listeInitiale={listeDe(p.liste)} suiviInitial={s?.suivi ?? null} />}
    </section>
  );
}
