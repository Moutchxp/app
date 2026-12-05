'use client';

import { useEffect, useState } from 'react';
import type { CommentaireProprietaire, ProposeFiche } from '../../../../lib/location/complement/suiviRepo';
import { API_COMPLEMENT } from './complementFormulaire';

/**
 * ══ 🔴🔴 LES COMMENTAIRES DU PROPRIÉTAIRE ET SES VALEURS PROPOSÉES (Arno, 05/12/2026) ═════════════════════════════════════════════════════════════
 * Le badge « Propriétaire » est posé par le CODE (la ligne vient de la table des commentaires du propriétaire), JAMAIS déduit du texte : un texte qui
 * imite « — Ajouté par l'agence — » reste affiché comme écrit par le propriétaire, tel quel (React l'échappe ; aucun HTML n'est interprété).
 */
const quand = (iso: string | null): string => (iso === null ? '—' : new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }));

export function CommentairesProprietaire({ commentaires }: { commentaires: readonly (CommentaireProprietaire & { proprietaire?: string })[] }) {
  if (commentaires.length === 0) return null;
  return (
    <ul className="cpc-liste" data-commentaires-proprietaire>
      {commentaires.map((c, i) => (
        <li key={`${c.recuLe}-${i}`} className="cpc-commentaire" data-auteur={c.auteur}>
          <div className="cpc-tete"><span className="cpc-badge" data-badge-auteur>Propriétaire</span>
            <span className="cpc-quand">{c.proprietaire ? `${c.proprietaire} · ` : ''}le {quand(c.recuLe)}</span></div>
          <p className="cpc-texte" data-commentaire-texte>{c.texte}</p>
        </li>
      ))}
      <style>{CSS_COMMENTAIRES_PROPRIETAIRE}</style>
    </ul>
  );
}

/** Sur la fiche du bien (Location) : les valeurs proposées par le propriétaire (Accepter / Refuser en un clic) et ses commentaires. Rien à montrer : rien. */
export function ComplementsProprietaireFiche({ lotId }: { lotId: number }) {
  const [lu, setLu] = useState<{ proposes: ProposeFiche[]; commentaires: (CommentaireProprietaire & { proprietaire: string })[] } | null>(null);
  const [motif, setMotif] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    let vivant = true;
    fetch(`${API_COMPLEMENT}?fiche=${lotId}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: typeof lu }>)
      .then((d) => { if (vivant && d.etat === 'ok' && d.data) setLu(d.data); }).catch(() => { /* rien à montrer */ });
    return () => { vivant = false; };
  }, [lotId, n]);
  if (lu === null || (lu.proposes.length === 0 && lu.commentaires.length === 0)) return null;
  const agir = async (action: 'accepter' | 'refuser', p: ProposeFiche): Promise<void> => {
    setEnCours(true); setMotif(null);
    try {
      const r = await fetch(API_COMPLEMENT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, demandeId: p.demandeId, cle: p.cle }) });
      const d = (await r.json()) as { etat?: string; motif?: string };
      if (d.etat !== 'ok') setMotif(d.motif ?? 'Refusé.'); else setN((x) => x + 1);
    } catch { setMotif('Le serveur n’a pas répondu : rien n’a été modifié.'); } finally { setEnCours(false); }
  };
  return (
    <section className="svv-card cpc-fiche" data-complements-fiche>
      <h3 className="cpc-titre">Compléments envoyés par le propriétaire</h3>
      {motif !== null && <p className="cp-refus" role="alert">{motif}</p>}
      {lu.proposes.length > 0 && (
        <ul className="cpc-proposes">
          {lu.proposes.map((p) => (
            <li key={`${p.demandeId}-${p.cle}`} data-propose-fiche={p.cle}>
              <span><strong>{p.libelle}</strong> — valeur proposée par le propriétaire : <strong>{p.valeur ?? '—'}</strong></span>
              <span className="cpc-boutons">
                <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours} onClick={() => void agir('accepter', p)} data-accepter-fiche={p.cle}>Accepter</button>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => void agir('refuser', p)} data-refuser-fiche={p.cle}>Refuser</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <CommentairesProprietaire commentaires={lu.commentaires} />
      <p className="cpc-lien"><a href="/admin/location/complements">Voir le suivi « Compléments propriétaires »</a></p>
    </section>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme seulement. */
export const CSS_COMMENTAIRES_PROPRIETAIRE = `
.cpc-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.cpc-commentaire{border:1px solid var(--color-svv-line);border-left:4px solid var(--color-svv-green-ink);border-radius:10px;padding:8px 12px;background:var(--color-svv-surface)}
.cpc-tete{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:4px}
.cpc-badge{display:inline-block;padding:2px 8px;border-radius:999px;background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);font-size:.75rem;font-weight:800}
.cpc-quand{font-size:.85rem;color:var(--color-svv-muted)}
.cpc-texte{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.cpc-fiche{display:flex;flex-direction:column;gap:10px;margin:0 0 14px}
.cpc-titre{margin:0;font-size:1.05rem;font-weight:800}
.cpc-proposes{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.cpc-proposes li{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;border:1px solid var(--color-svv-red);border-radius:10px;padding:8px 12px}
.cpc-boutons{display:inline-flex;gap:8px}
.cpc-boutons .svv-btn{width:auto;min-height:44px;margin:0}
.cpc-lien{margin:0;font-size:.9rem}
`;
