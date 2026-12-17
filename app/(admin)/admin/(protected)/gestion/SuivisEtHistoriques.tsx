'use client';

import { useCallback, useEffect, useState } from 'react';
import { API_SUIVIS_DU_BIEN, TITRE_SUIVIS_ET_HISTORIQUES, motNombreDeMails, type SuiviDuBien } from '../../../../lib/gestion/suivisDuBien';
import { phraseDernierMailEchange } from '../../../../lib/location/vingtPourcent';
import { MOT_ECART_AGO } from '../../../../lib/location/complement/ecartAgo';
import { HistoriqueTaches } from './HistoriqueTaches';
import { CSS_HISTORIQUE_COMPLEMENTS, HistoriqueComplements } from './HistoriqueComplements';
import { HistoriqueStatut } from './StatutDuBien';
import { HistoriqueEncart } from './EditionEncart';

/**
 * ══ 🔴🔴 « SUIVIS ET HISTORIQUES » DANS LA FICHE DU BIEN (Arno, 17/12/2026) ═════════════════════════════════════════════════════════════════════════
 *
 * ARNO : « les catégories s'accumulent… ça devient un bloc énorme qui commence à devenir illisible ».
 *
 * UNE LIGNE REPLIABLE, juste sous « Non affectés », REPLIÉE à l'ouverture de la fiche (le gabarit des bandes de l'historique : `hdb-groupe`, triangle).
 * Dépliée, dans cet ordre :
 *   a. une ligne « Suivi <module> » par module de suivi RÉELLEMENT utilisé sur ce bien (au moins une conversation), avec son nombre de mails, du plus
 *      récemment actif au plus ancien (la route `historique/suivis`, `suivisDuBien`) ; aucune ligne pour un suivi jamais utilisé. Plusieurs dossiers
 *      d'un même module : UNE ligne, les dossiers distingués par leur intitulé (locataire, propriétaire, sortie). « Suivi Complément propriétaire » est
 *      l'ancienne bande « Complément propriétaire — mails et réponses », DÉPLACÉE ici telle quelle (`HistoriqueComplements`, rien de retiré) ;
 *   b. puis, telles qu'elles sont : « Historique des tâches », « Historique de gestion du bien » (et sa phrase), « Modifications de la fiche du bien ».
 * 🔴 L'ALERTE « date d'AGO modifiée » du Complément (visible même repliée, Arno 15/12) le RESTE : sur cette ligne, tant qu'elle est repliée.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` : la lecture passe par la route.
 */
export function SuivisEtHistoriques({ lotId }: { lotId: number }) {
  const [suivis, setSuivis] = useState<SuiviDuBien[] | null>(null);
  const [erreur, setErreur] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const [version, setVersion] = useState(0);
  const relire = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let vivant = true;
    fetch(`${API_SUIVIS_DU_BIEN}?lot=${lotId}`, { headers: { Accept: 'application/json' }, cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { etat?: string; suivis?: unknown }) => {
        if (!vivant) return;
        const ok = d.etat === 'ok' && Array.isArray(d.suivis);
        setSuivis(ok ? d.suivis as SuiviDuBien[] : []); setErreur(!ok);
      })
      .catch(() => { if (vivant) { setSuivis([]); setErreur(true); } });
    return () => { vivant = false; };
  }, [lotId, version]);
  const ecarts = (suivis ?? []).find((s) => s.module === 'complement')?.ecartsEnAttente ?? 0;
  return (
    <section className="hdb-groupe hdb-groupe--bande sdh" data-suivis-historiques data-suivis-ouvert={ouvert ? '1' : '0'}>
      <style>{CSS_HISTORIQUE_COMPLEMENTS}{CSS_SUIVIS_ET_HISTORIQUES}</style>
      <div className="hdb-groupe-tete">
        <button type="button" className="hdb-replier" aria-expanded={ouvert} onClick={() => setOuvert((v) => !v)} data-suivis-historiques-replier>
          <span aria-hidden="true" className={`hdb-triangle${ouvert ? ' hdb-triangle--ouvert' : ''}`}>▶</span>
          {TITRE_SUIVIS_ET_HISTORIQUES}
          {/* 🔴🔴 (Arno, 15/12/2026) visible même repliée : une date d'AGO modifiée par le propriétaire attend sa décision (la ligne du Complément, dedans) */}
          {!ouvert && ecarts > 0 && <span className="hdc-capsule-ecart" data-suivis-ecarts-attente={ecarts}>{MOT_ECART_AGO}{ecarts > 1 ? ` · ${ecarts}` : ''}</span>}
        </button>
      </div>
      {ouvert && (
        <div className="sdh-contenu" data-suivis-contenu>
          {suivis === null && <p className="gst-note sdh-note" role="status">Lecture des suivis…</p>}
          {erreur && <p className="gst-note sdh-note" role="status" data-suivis-erreur>Les suivis de ce bien n’ont pas pu être lus : rouvrez la fiche pour réessayer.</p>}
          {(suivis ?? []).map((s) => (s.module === 'complement'
            ? <HistoriqueComplements key="complement" lotId={lotId} titre={s.titre} onModifie={relire} />
            : <LigneDeSuivi key={s.module} s={s} />))}
          <HistoriqueTaches lotId={lotId} />
          <HistoriqueStatut lotId={lotId} />
          <HistoriqueEncart lotId={lotId} />
        </div>
      )}
    </section>
  );
}

/** Une ligne « Suivi <module> » : repliée ; dépliée, ses dossiers sur ce bien (intitulé, nombre de mails, dernier mail échangé). */
function LigneDeSuivi({ s }: { s: SuiviDuBien }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <section className="hdb-groupe hdb-groupe--bande sdh-suivi" data-suivi-module={s.module} data-suivi-mails={s.mails} data-suivi-dernier={s.dernierLe ?? ''}>
      <div className="hdb-groupe-tete">
        <button type="button" className="hdb-replier" aria-expanded={ouvert} onClick={() => setOuvert((v) => !v)} data-suivi-replier={s.module}>
          <span aria-hidden="true" className={`hdb-triangle${ouvert ? ' hdb-triangle--ouvert' : ''}`}>▶</span>
          {s.titre}
          <span className="gst-compte" title={motNombreDeMails(s.mails)} data-suivi-compteur>{s.mails}</span>
        </button>
      </div>
      {ouvert && (
        <ul className="sdh-dossiers">
          {s.dossiers.map((d) => {
            const dernier = phraseDernierMailEchange(d.echanges.nombre, d.echanges.dernierLe);
            return (
              <li key={d.cle} className="sdh-dossier" data-suivi-dossier={d.cle}>
                <span className="sdh-dossier-intitule" data-suivi-dossier-intitule>{d.intitule}</span>
                <span className="sdh-dossier-mails" data-suivi-dossier-mails={d.echanges.nombre}>{motNombreDeMails(d.echanges.nombre)}</span>
                {dernier !== null && <span className="sdh-dossier-dernier">{dernier}</span>}
              </li>);
          })}
        </ul>
      )}
    </section>
  );
}

/* AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons seulement (Clair et Sombre). Les lignes du bloc sont les bandes de l'historique (hdb-groupe), imbriquees. */
export const CSS_SUIVIS_ET_HISTORIQUES = `
.sdh-contenu{display:flex;flex-direction:column;min-width:0;padding-bottom:2px}
.sdh-note{margin:6px 0 0}
.sdh-dossiers{list-style:none;margin:6px 0 2px;padding:0;display:flex;flex-direction:column;gap:6px;min-width:0}
.sdh-dossier{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;min-height:44px;box-sizing:border-box;padding:.5rem .6rem;min-width:0;
  border:1px solid var(--color-svv-line);border-radius:.5rem;background:var(--color-svv-surface);overflow-wrap:anywhere}
.sdh-dossier-intitule{font-weight:700;color:var(--color-svv-ink);font-size:.86rem;flex:1 1 14rem;min-width:0}
.sdh-dossier-mails,.sdh-dossier-dernier{font-size:.82rem;color:var(--color-svv-muted)}
`;
