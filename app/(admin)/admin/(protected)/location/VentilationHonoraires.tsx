'use client';

import { useMemo, useState } from 'react';
import type { ActiviteLue } from '../../../../lib/location/suivi/tableauBord';
import { LIBELLE_PART, ventilationHonoraires, type CompteVersement, type DossierVentile } from '../../../../lib/location/suivi/ventilationHonoraires';
import { useMontantSuivi } from './MontantsSuivi';

/**
 * ══ 🔴🔴 « VENTILATION VERSEMENT HONORAIRES » (Arno, 15/12/2026) — LE BLOC DU « RÉSUMÉ DU MOIS » (Suivi du mois) ══════════════════════════════════════
 * « Une ligne de chaque catégorie avec le cumul du mois en cours, que l'on peut déployer pour avoir le détail du cumul. » Colonne de gauche, juste sous
 * « CA par statut du bien » (il y reste de la place), même carte (`fdm-famille`) et même tableau (`fdm-mini`) : Compte · Dossiers · CA HT (TTC) · Part.
 * Lignes : « Compte bancaire transaction », « Compte bancaire gestion », et « Compte non renseigné » seulement s'il a des montants ; puis Total — celui
 * de « Locations du mois ». Chaque ligne se déplie (▸ / ▾) : un dossier par ligne (bien, locataire, propriétaire, la ou les parts versées sur ce
 * compte, le montant) et le lien vers son dossier. L'unité « Montants HT | TTC » de la page est respectée. La règle : `ventilationHonoraires` (pur).
 */
const pctUn = (x: number): string => `${(x * 100).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;

export function VentilationHonoraires({ dossiers, idp, onOuvrir }: {
  /** Les dossiers du mois : les lignes de « Locations du mois », dans leur ordre. */
  dossiers: readonly ActiviteLue[];
  idp: string;
  /** Ouvrir un dossier : son « Dossier de location » (bail rattaché), sinon sa ligne dans « Locations du mois ». Absent : pas de lien. */
  onOuvrir?: (d: DossierVentile) => void;
}) {
  const U = useMontantSuivi();
  const v = useMemo(() => ventilationHonoraires(dossiers), [dossiers]);
  // Repliées à l'arrivée ; plusieurs lignes peuvent être dépliées à la fois.
  const [ouverts, setOuverts] = useState<ReadonlySet<CompteVersement>>(() => new Set());
  const basculer = (c: CompteVersement): void => setOuverts((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n; });
  return (
    <section className="fdm-famille" aria-labelledby={`${idp}-f7`} data-famille="ventilation-honoraires">
      <style>{CSS_VENTILATION_HONORAIRES}</style>
      <h4 id={`${idp}-f7`}>Ventilation versement honoraires</h4>
      <table className="fdm-mini fdm-vent">
        <thead><tr><th scope="col">Compte</th><th scope="col">Dossiers</th><th scope="col">{U.mot('CA HT')}</th><th scope="col">Part</th></tr></thead>
        {v.lignes.map((l) => {
          const vide = l.dossiers.length === 0;
          // une ligne sans dossier ne se déplie jamais (rien à montrer)
          const ouvert = ouverts.has(l.compte) && !vide;
          return (
            <tbody key={l.compte} data-ventilation-compte={l.compte}>
              <tr className={`fdm-vent-ligne${l.compte === 'non_renseigne' ? ' fdm-vent-ligne--non-renseigne' : ''}`}>
                <th scope="row">
                  <button type="button" className="fdm-vent-deplier" aria-expanded={ouvert} aria-controls={`${idp}-vent-${l.compte}`} disabled={vide}
                    onClick={() => basculer(l.compte)} data-deplier-compte={l.compte}
                    aria-label={`${ouvert ? 'Replier' : 'Déplier'} le détail — ${l.libelle}`}>
                    <span className="fdm-vent-chevron" aria-hidden="true">{ouvert ? '▾' : '▸'}</span>
                    <span className="fdm-vent-libelle">{l.libelle}</span>
                  </button>
                </th>
                <td data-mot="Dossiers">{l.dossiers.length}</td>
                <td data-mot={U.mot('CA HT')} data-total-compte={l.compte}>{U.m({ ht: l.ht, ttcC: l.ttcC })}</td>
                <td data-mot="Part">{l.part === null ? '—' : pctUn(l.part)}</td>
              </tr>
              {ouvert && (
                <tr className="fdm-vent-detail" id={`${idp}-vent-${l.compte}`} data-detail-compte={l.compte}>
                  <td colSpan={4} className="fdm-vent-detail-case">
                    <ul className="fdm-vent-liste">
                      {l.dossiers.map((d) => (
                        <li key={String(d.id)} className="fdm-vent-dossier" data-ventilation-dossier={String(d.id)}>
                          <div className="fdm-vent-tete">
                            <span className="fdm-vent-adresse" data-ventilation-adresse>{d.adresse}</span>
                            <span className="fdm-vent-montant" data-ventilation-montant>{U.m({ ht: d.ht, ttcC: d.ttcC })}</span>
                          </div>
                          <div className="fdm-vent-noms">
                            <span data-ventilation-locataire>Locataire : {d.locataire}</span>
                            <span data-ventilation-proprietaire>Propriétaire : {d.proprietaire}</span>
                          </div>
                          <div className="fdm-vent-pied">
                            {/* une part : son nom (le montant est en tête) ; les deux : une ligne chacune, son montant à droite */}
                            <span className="fdm-vent-parts" data-ventilation-parts={d.parts.map((p) => p.cote).join(' ')}>
                              {d.parts.length === 1 ? <span className="fdm-vent-part">{LIBELLE_PART[d.parts[0].cote]}</span> : d.parts.map((p) => (
                                <span key={p.cote} className="fdm-vent-part"><span>{LIBELLE_PART[p.cote]} :</span>{' '}
                                  <span className="fdm-vent-part-montant">{U.m({ ht: p.ht, ttcC: p.ttcC })}</span></span>
                              ))}
                            </span>
                            {onOuvrir !== undefined && (
                              <button type="button" className="fdm-vent-lien" onClick={() => onOuvrir(d)} data-ouvrir-dossier={String(d.id)}>
                                {d.bailId !== null ? 'Dossier de location' : 'Voir la ligne'}</button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              )}
            </tbody>
          );
        })}
        <tfoot><tr data-ventilation-compte="total"><th scope="row">Total</th><td data-mot="Dossiers">{v.total.dossiers}</td>
          <td data-mot={U.mot('CA HT')} data-total="ventilation">{U.m({ ht: v.total.ht, ttcC: v.total.ttcC })}</td>
          <td data-mot="Part">{v.total.ht === 0 ? '—' : '100 %'}</td></tr></tfoot>
      </table>
      {v.sansHonoraires > 0 && (
        <p className="loc-muet fdm-vent-note" data-ventilation-sans-honoraires>
          {v.sansHonoraires} dossier{v.sansHonoraires > 1 ? 's' : ''} sans honoraires de location (mandat de gestion seul…) : sur aucun compte, compté{v.sansHonoraires > 1 ? 's' : ''} dans le total des dossiers.</p>
      )}
    </section>
  );
}

/** Le style du bloc (les tableaux `fdm-mini` gardent le leur). AUCUN ACCENT GRAVE DANS CE LITTERAL. */
export const CSS_VENTILATION_HONORAIRES = `
.fdm-familles [data-famille="ventilation-honoraires"]{order:2}
.fdm-vent-deplier{display:inline-flex;align-items:center;gap:6px;min-height:44px;margin:-6px 0;padding:0 6px 0 0;border:0;background:transparent;color:var(--color-svv-ink);font:inherit;font-weight:600;text-align:left;cursor:pointer;white-space:normal}
.fdm-vent-deplier:disabled{cursor:default;color:var(--color-svv-muted)}
.fdm-vent-deplier:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px;border-radius:6px}
.fdm-vent-chevron{display:inline-flex;justify-content:center;min-width:16px;color:var(--color-svv-muted);font-size:.9rem}
.fdm-vent-deplier:disabled .fdm-vent-chevron{visibility:hidden}
.fdm-vent-ligne--non-renseigne .fdm-vent-libelle{color:var(--color-svv-amber);font-weight:800}
.fdm-mini td.fdm-vent-detail-case{padding:4px 0 8px;text-align:left;white-space:normal}
.fdm-vent-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.fdm-vent-dossier{padding:8px 10px;border:1px solid var(--color-svv-line);border-radius:10px;background:var(--color-svv-surface);display:flex;flex-direction:column;gap:3px;font-size:.84rem}
.fdm-vent-tete{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.fdm-vent-adresse{font-weight:700;color:var(--color-svv-ink);overflow-wrap:anywhere;min-width:0}
.fdm-vent-montant{flex:0 0 auto;text-align:right;font-weight:700;font-variant-numeric:tabular-nums}
.fdm-vent-noms{display:flex;flex-wrap:wrap;gap:2px 12px;color:var(--color-svv-muted);overflow-wrap:anywhere}
.fdm-vent-pied{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:4px 10px}
.fdm-vent-parts{display:flex;flex-direction:column;gap:2px;flex:1 1 12rem;min-width:0;color:var(--color-svv-ink)}
.fdm-vent-part{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.fdm-vent-part-montant{text-align:right;font-variant-numeric:tabular-nums}
.fdm-vent-lien{min-height:44px;margin:-8px 0;padding:0 2px;border:0;background:transparent;color:var(--color-svv-red);font:inherit;font-weight:700;text-decoration:underline;cursor:pointer}
.fdm-vent-lien:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px;border-radius:6px}
.fdm-vent-note{margin:0;font-size:.82rem}
@media (max-width:640px){
  [data-unite-montants] .fdm-mini td.fdm-vent-detail-case{display:block;padding:4px 0 8px}
  [data-unite-montants] .fdm-mini td.fdm-vent-detail-case::before{content:none}
}
`;
