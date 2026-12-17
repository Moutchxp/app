'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { API_SUIVIS_DU_BIEN, TITRE_SUIVIS_ET_HISTORIQUES, motNombreDeMails, type SuiviDuBien } from '../../../../lib/gestion/suivisDuBien';
import { MOT_ECART_AGO } from '../../../../lib/location/complement/ecartAgo';
import type { ModuleSuivi } from '../../../../lib/suivis/modulesSuivis';
import { mailVingtDuContexte, type GesteMail, type MailVingt } from '../location/MailVingtPourcent';
import type { ContexteRedactionEcran } from './Redaction';
import { BoiteDuSuivi } from './BoiteDuSuivi';
import { HistoriqueTaches } from './HistoriqueTaches';
import { CSS_HISTORIQUE_COMPLEMENTS, HistoriqueComplements } from './HistoriqueComplements';
import { HistoriqueStatut } from './StatutDuBien';
import { HistoriqueEncart } from './EditionEncart';
import { HistoriqueEnvoisLocation } from './HistoriqueEnvoisLocation';
import { HistoriqueAnnexes } from './AnnexesDuBien';
import { BandeTiersDuBien } from './TiersDuBien';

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
 *   b. puis, telles qu'elles sont : « Historique des tâches », « Historique de gestion du bien » (et sa phrase), « Modifications de la fiche du bien » ;
 *   c. 🔴🔴 (décision d'Arno du 17/12/2026, « tous les blocs/catégories en dessous de Non affectés ») puis, dans leur ordre d'avant et telles qu'elles
 *      sont : « Envois ADHOC & MONGA » et « Mails de préavis, pré-visite et sortie » (`HistoriqueEnvoisLocation`), « Annexes : détachements et
 *      rattachements », « Tiers indépendants ajoutés par une tâche ». Plus aucune bande sous ce bloc, hors de lui.
 * 🔴 L'ALERTE « date d'AGO modifiée » du Complément (visible même repliée, Arno 15/12) le RESTE : sur cette ligne, tant qu'elle est repliée.
 * 🔴🔴 Une ligne « Suivi … » dépliée : LA boîte mail du module (`BoiteDuSuivi` : mêmes données, même composant, on y répond et y écrit comme depuis le
 * module) ; le droit d'écrire est celui de la fiche (`redaction` : le contexte d'écriture de la boîte Gestion, comme les écrans de suivi de la Gestion).
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` : la lecture passe par la route.
 */
export function SuivisEtHistoriques({ lotId, redaction = null, onGesteMail }: { lotId: number; redaction?: ContexteRedactionEcran | null; onGesteMail?: GesteMail }) {
  const [suivis, setSuivis] = useState<SuiviDuBien[] | null>(null);
  const [erreur, setErreur] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const [version, setVersion] = useState(0);
  const relire = useCallback(() => setVersion((v) => v + 1), []);
  // 🔴 le droit d'écrire : le MÊME calcul que les écrans de suivi (`mailVingtDuContexte` — contexte lu, base à jour, droit d'envoi) ; un geste de mail
  //    (envoyé, brouillon gardé…) est dit par la fiche (`onGesteMail`) et relit le bloc
  const mail: MailVingt | null = useMemo(() => mailVingtDuContexte(redaction, (m, o) => { onGesteMail?.(m, o); relire(); }), [redaction, onGesteMail, relire]);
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
            : <LigneDeSuivi key={s.module} lotId={lotId} s={s as SuiviDuBien & { module: ModuleSuivi }} mail={mail} onRelire={relire} />))}
          <HistoriqueTaches lotId={lotId} />
          <HistoriqueStatut lotId={lotId} />
          <HistoriqueEncart lotId={lotId} />
          {/* 🔴🔴 (Arno, 17/12/2026) les trois bandes qui restaient sous le bloc, dans leur ordre d'avant, telles quelles */}
          <HistoriqueEnvoisLocation lotId={lotId} />
          <HistoriqueAnnexes lotId={lotId} />
          <BandeTiersDuBien lotId={lotId} />
        </div>
      )}
    </section>
  );
}

/**
 * Une ligne « Suivi <module> » : repliée ; dépliée, LA boîte mail du module pour ce bien (`BoiteDuSuivi`) : ses dossiers (intitulé, dernier mail échangé),
 * leurs « Échanges », « Répondre », « Envoyer un mail ».
 */
function LigneDeSuivi({ lotId, s, mail, onRelire }: { lotId: number; s: SuiviDuBien & { module: ModuleSuivi }; mail: MailVingt | null; onRelire: () => void }) {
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
      {ouvert && <BoiteDuSuivi lotId={lotId} s={s} mail={mail} onRelire={onRelire} />}
    </section>
  );
}

/* AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons seulement (Clair et Sombre). Les lignes du bloc sont les bandes de l'historique (hdb-groupe), imbriquees.
   (Arno, 17/12/2026) « il faut detacher de quelques pixels la ligne Suivis et historiques du bloc des lignes au-dessus » : 12 px au-dessus du SEUL bloc.
   Les bandes de contacts se touchent (.hdb-groupe{margin:0} l'emporte sur .hdb-groupe--bande{margin-top:8px}, mesure : 0 px) ; deux classes ici
   l'emportent a leur tour, et ne visent que le bloc (ses lignes portent sdh-suivi, pas sdh). */
export const CSS_SUIVIS_ET_HISTORIQUES = `
.hdb-groupe.sdh{margin-top:12px}
.sdh-contenu{display:flex;flex-direction:column;min-width:0;padding-bottom:2px}
.sdh-note{margin:6px 0 0}
`;
