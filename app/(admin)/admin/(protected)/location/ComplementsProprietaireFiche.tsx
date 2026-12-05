'use client';

import { descripteur, intituleAdresse } from '../../../../lib/location/complement/catalogue';
import { createContext, useContext, useState } from 'react';
import type { CommentaireProprietaire, ProposeFiche } from '../../../../lib/location/complement/suiviRepo';
import { API_COMPLEMENT, useLectureComplement } from './complementFormulaire';

/**
 * ══ 🔴🔴 LES VALEURS ET LES COMMENTAIRES DU PROPRIÉTAIRE SUR LA FICHE DU BIEN (Arno, 05/12/2026) ═════════════════════════════════════════════════
 * Le badge « Propriétaire » est posé par le CODE (la ligne vient de la table des commentaires du propriétaire), JAMAIS déduit du texte : un texte qui
 * imite « — Ajouté par l'agence — » reste affiché comme écrit par le propriétaire, tel quel (React l'échappe ; aucun HTML n'est interprété).
 * Une valeur reçue du propriétaire est en ROUGE (icône ✉, « Fourni par le propriétaire le jj/mm/aaaa ») jusqu'au « Pris en compte » ; ensuite couleur
 * normale et mention discrète « Propriétaire ». Une valeur proposée : rouge, avec Accepter / Refuser. Le rouge a toujours son icône : il ne se confond
 * pas avec le rouge d'une erreur de saisie.
 */
const quand = (iso: string | null): string => (iso === null ? '—' : new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
const jour = (iso: string | null): string => (iso === null ? '' : new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' }));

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

/** La rubrique du catalogue ↔ le libellé du champ sur la fiche du bien (`SectionsLocationFiche`). */
export const LIBELLE_SUR_FICHE: Record<string, string> = {
  etage: 'Étage', porte: 'N° de porte', ascenseur: 'Ascenseur', typeLogement: 'Type de logement', typeLocal: 'Type de local', parkingType: 'Type de parking', parkingSituation: 'Intérieur / extérieur',
  meuble: 'Meublé', nombrePieces: 'Nombre de pièces', surfaceHabitableM2: 'Surface habitable', surfaceCarrezM2: 'Surface Carrez/Boutin m²', surfaceM2: 'Surface',
  copropriete: 'Copropriété', numLotCopro: 'N° de lot de copropriété', idFiscal: 'ID fiscal', epoqueConstruction: 'Époque de construction', chauffage: 'Chauffage',
  dpeClasse: 'DPE', dpeDate: 'DPE', assurancePno: 'Assurance PNO', pnoDateAnniversaire: 'Assurance PNO',
};

type Lu = { proposes: ProposeFiche[]; commentaires: (CommentaireProprietaire & { proprietaire: string })[] };
type ActionFiche = 'valider' | 'refuser';
const ContexteValeurs = createContext<{ lu: Lu | null; agir: (action: ActionFiche, demandeId: number, cle: string | null) => Promise<void>; enCours: boolean } | null>(null);

/** La lecture partagée par le bloc du haut et les champs de la fiche (UNE lecture ; un geste relit tout). Sans le droit Location : rien. */
export function ValeursProprietaireFiche({ lotId, children }: { lotId: number; children?: React.ReactNode }) {
  // 🔴 (Arno, 05/12/2026) une lecture toujours FINIE ; en erreur, une ligne discrète avec « Réessayer » (la fiche, elle, s'affiche toujours)
  const { etat, rafraichir, reessayer } = useLectureComplement<Lu>(`fiche=${lotId}`);
  const lu = etat.etat === 'ok' ? etat.data : null;
  const [enCours, setEnCours] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const agir = async (action: ActionFiche, demandeId: number, cle: string | null): Promise<void> => {
    setEnCours(true); setMotif(null);
    try {
      const r = await fetch(API_COMPLEMENT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, demandeId, cle: cle ?? '' }) });
      const d = (await r.json()) as { etat?: string; motif?: string; data?: { refus?: { cle: string; motif: string }[] } };
      if (d.etat !== 'ok') setMotif(d.motif ?? 'Refusé.');
      else {
        // 🔴 (05/12/2026) une valeur que la fiche refuse reste « À valider » : le motif est dit
        if ((d.data?.refus ?? []).length > 0) setMotif((d.data?.refus ?? []).map((x) => x.motif).join(' · '));
        rafraichir();
      }
    } catch { setMotif('Le serveur n’a pas répondu : rien n’a été modifié.'); } finally { setEnCours(false); }
  };
  return (
    <ContexteValeurs.Provider value={{ lu, agir, enCours }}>
      {motif !== null && <p className="cp-refus" role="alert">{motif}</p>}
      {etat.etat === 'erreur' && (
        <p className="cpc-erreur" role="status" data-complements-fiche-erreur={etat.session ? 'session' : 'lecture'}>Compléments du propriétaire : {etat.message}{' '}
          {etat.session ? <a href="/admin/login">Se reconnecter</a> : <button type="button" className="cpc-reessayer" onClick={reessayer}>Réessayer</button>}</p>
      )}
      {children}
      <style>{CSS_COMMENTAIRES_PROPRIETAIRE}</style>
    </ContexteValeurs.Provider>
  );
}

/**
 * 🔴🔴 (Arno, 05/12/2026) UN SEUL GESTE, le même rendu que le suivi : « À valider » (rouge, Valider / Refuser) ; « Validé » (VERT net : coche, « Validé le … par … ») ;
 * « Refusé » (barré, gris).
 */
const etatFiche = (p: ProposeFiche): 'a_valider' | 'valide' | 'refuse' => (p.etat === 'refuse' ? 'refuse' : p.etat === 'recu' && p.prisEnCompte ? 'valide' : 'a_valider');
function ValeurFiche({ p, c }: { p: ProposeFiche; c: NonNullable<React.ContextType<typeof ContexteValeurs>> }) {
  const e = etatFiche(p);
  if (e === 'valide') {
    return (
      <span className="cpc-valeur-validee" data-valeur-proprietaire={p.cle} data-etat="valide">
        <span className="cpc-pastille-validee">✓ Validé</span>
        <span className="cpc-valeur-validee-texte"><span aria-hidden="true">✓ </span>{p.valeur ?? '—'}</span>
        <small>Validé le {jour(p.decideLe ?? null)}{p.decidePar ? ` par ${p.decidePar}` : ''}</small>
      </span>
    );
  }
  if (e === 'refuse') {
    return (
      <span className="cpc-valeur-refusee" data-valeur-proprietaire={p.cle} data-etat="refuse">
        <span className="cpc-barre">{p.valeur ?? '—'}</span>
        <small>Refusé le {jour(p.decideLe ?? null)}{p.decidePar ? ` par ${p.decidePar}` : ''}</small>
      </span>
    );
  }
  return (
    <span className="cpc-valeur-nouvelle" data-valeur-proprietaire={p.cle} data-etat="a_valider">
      <span className="cpc-valeur-texte"><span aria-hidden="true">✉ </span>{p.valeur ?? '—'}</span>
      <small>À valider · reçu du propriétaire le {jour(p.recuLe)}</small>
      <span className="cpc-boutons">
        <button type="button" className="svv-btn svv-btn-primary gst-btn cpc-btn-valider cpc-btn-valider-ligne" disabled={c.enCours} onClick={() => void c.agir('valider', p.demandeId, p.cle)} data-valider-fiche={p.cle}>Valider</button>
        <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={c.enCours} onClick={() => void c.agir('refuser', p.demandeId, p.cle)} data-refuser-fiche={p.cle}>Refuser</button>
      </span>
    </span>
  );
}

/** Dans un champ de la fiche (par son libellé) : la valeur du propriétaire, à valider (rouge), validée (vert) ; une valeur refusée n'y figure pas. */
export function MarqueProprietaire({ libelle }: { libelle: string }) {
  const c = useContext(ContexteValeurs);
  if (c === null || c.lu === null) return null;
  const v = c.lu.proposes.filter((p) => LIBELLE_SUR_FICHE[p.cle] === libelle && p.etat !== 'refuse');
  if (v.length === 0) return null;
  return <span className="cpc-marques">{v.map((p) => <ValeurFiche key={`${p.demandeId}-${p.cle}`} p={p} c={c} />)}</span>;
}

/** Le bloc en haut de la fiche : les valeurs du propriétaire (à valider, validées, refusées), « Tout valider » (avec confirmation), et ses commentaires. */
export function ComplementsProprietaireFiche() {
  const c = useContext(ContexteValeurs);
  const [confirmer, setConfirmer] = useState<number | null>(null);
  const lu = c?.lu ?? null;
  if (c === null || lu === null || (lu.proposes.length === 0 && lu.commentaires.length === 0)) return null;
  const parDemande = [...new Set(lu.proposes.filter((p) => etatFiche(p) === 'a_valider').map((p) => p.demandeId))];
  const nombre = (id: number): number => lu.proposes.filter((p) => p.demandeId === id && etatFiche(p) === 'a_valider').length;
  return (
    <section className="svv-card cpc-fiche" data-complements-fiche>
      <h3 className="cpc-titre"><span aria-hidden="true">✉</span> Compléments envoyés par le propriétaire</h3>
      {lu.proposes.length > 0 && (
        <ul className="cpc-proposes">
          {lu.proposes.map((p) => (
            <li key={`${p.demandeId}-${p.cle}`} data-propose-fiche={p.cle} data-etat={etatFiche(p)}>
              <span className="cpc-intitule">{descripteur(p.cle)?.type === 'adresse' && <span className="cpl-intitule-adresse" data-intitule-adresse><span aria-hidden="true">◆ </span>{intituleAdresse(p.cle)}</span>}<strong>{p.libelle}</strong></span>
              <ValeurFiche p={p} c={c} />
            </li>
          ))}
        </ul>
      )}
      {parDemande.length > 0 && (
        <p className="cpc-boutons">{parDemande.map((id) => (
          <button key={id} type="button" className="svv-btn svv-btn-primary gst-btn cpc-btn-valider" disabled={c.enCours} onClick={() => setConfirmer(id)}
            data-tout-valider-fiche={id}>Tout valider ({nombre(id)})</button>))}</p>
      )}
      {confirmer !== null && (
        <div className="cpc-confirmer" role="alertdialog" aria-label="Tout valider" data-confirmer-tout-valider>
          <p>Valider les {nombre(confirmer)} informations reçues ?</p>
          <span className="cpc-boutons">
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setConfirmer(null)}>Revenir</button>
            <button type="button" className="svv-btn svv-btn-primary gst-btn cpc-btn-valider" disabled={c.enCours}
              onClick={() => { const id = confirmer; setConfirmer(null); void c.agir('valider', id, null); }} data-confirmer-valider>Tout valider</button>
          </span>
        </div>
      )}
      {lu.commentaires.length > 0 && <div className="cpc-encadre"><CommentairesProprietaire commentaires={lu.commentaires} /></div>}
      <p className="cpc-lien"><a href="/admin/location/complements">Voir le suivi « Compléments propriétaires »</a></p>
    </section>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme seulement. */
export const CSS_COMMENTAIRES_PROPRIETAIRE = `
/* l'intitule ROUGE d'un bloc d'adresse (Arno, 05/12/2026), le meme que sur la page du proprietaire, la modale et le suivi */
.cpc-intitule .cpl-intitule-adresse{display:block;margin:0 0 2px;color:var(--color-svv-red);font-weight:800}
.cpc-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.cpc-commentaire{border:1px solid var(--color-svv-line);border-left:4px solid var(--color-svv-green-ink);border-radius:10px;padding:8px 12px;background:var(--color-svv-surface)}
.cpc-tete{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:4px}
.cpc-badge{display:inline-block;padding:2px 8px;border-radius:999px;background:var(--color-svv-green-soft);color:var(--color-svv-green-ink);font-size:.75rem;font-weight:800;border:1px solid var(--color-svv-green-ink)}
.cpc-quand{font-size:.85rem;color:var(--color-svv-muted)}
.cpc-texte{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.cpc-fiche{display:flex;flex-direction:column;gap:12px;margin:0 0 14px;border:2px solid var(--color-svv-red);box-shadow:0 6px 18px -10px color-mix(in srgb, var(--color-svv-ink) 45%, transparent)}
.cpc-titre{margin:0;font-size:1.05rem;font-weight:800;color:var(--color-svv-ink)}
.cpc-proposes{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.cpc-proposes li{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) auto;gap:10px;align-items:center;border:1px solid var(--color-svv-line-strong);border-radius:10px;padding:8px 12px;background:var(--color-svv-surface)}
@media (max-width:640px){ .cpc-proposes li{grid-template-columns:1fr} }
.cpc-valeur-nouvelle{display:inline-flex;flex-direction:column;gap:2px;padding-left:8px;border-left:4px double var(--color-svv-red)}
.cpc-valeur-nouvelle small{color:var(--color-svv-red);font-size:.78rem;font-weight:600}
.cpc-valeur-texte{color:var(--color-svv-red);font-weight:800}
.cpc-marques{display:flex;flex-direction:column;gap:6px;margin-top:4px}
.cpc-mention{display:inline-block;font-size:.72rem;font-weight:700;color:var(--color-svv-muted);border:1px solid var(--color-svv-line-strong);border-radius:999px;padding:0 6px;margin-left:4px}
.cpc-boutons{display:inline-flex;flex-wrap:wrap;gap:6px;margin:0}
.cpc-boutons .svv-btn{width:auto;min-height:40px;margin:0;padding:0 12px}
.cpc-encadre{border:2px solid var(--color-svv-green-ink);border-radius:12px;padding:10px 12px;background:var(--color-svv-green-soft)}
.cpc-lien{margin:0;font-size:.9rem}
.cpc-valeur-validee{display:inline-flex;flex-direction:column;gap:2px;padding-left:8px;border-left:4px solid var(--color-svv-green-ink)}
.cpc-pastille-validee{align-self:flex-start;padding:1px 8px;border-radius:999px;background:var(--color-svv-green-ink);color:var(--color-svv-bg);font-size:.75rem;font-weight:800}
.cpc-valeur-validee-texte{color:var(--color-svv-green-ink);font-weight:800}
.cpc-valeur-validee small{color:var(--color-svv-green-ink);font-size:.78rem;font-weight:600}
.cpc-valeur-refusee{display:inline-flex;flex-direction:column;gap:2px;color:var(--color-svv-muted)}
.cpc-valeur-refusee small{font-size:.78rem}
.cpc-barre{text-decoration:line-through}
.cpc-btn-valider{background:var(--color-svv-green-ink)!important;border-color:var(--color-svv-green-ink)!important;color:var(--color-svv-bg)!important}
/* 🔴 (Arno, 05/12/2026) « Valider » de chaque ligne = la règle de « Tout valider » du suivi : fond BLANC au repos et au survol (contour marqué), vert plein pendant le clic */
.cpc-btn-valider.cpc-btn-valider-ligne{background:var(--color-svv-surface)!important;border:2px solid var(--color-svv-green-ink)!important;color:var(--color-svv-green-ink)!important;font-weight:800;box-shadow:none}
.cpc-btn-valider.cpc-btn-valider-ligne:hover:not(:disabled){box-shadow:0 0 0 2px var(--color-svv-green-ink)}
.cpc-btn-valider.cpc-btn-valider-ligne:focus-visible{outline:3px solid var(--color-svv-green-ink);outline-offset:2px}
.cpc-btn-valider.cpc-btn-valider-ligne:active:not(:disabled){background:var(--color-svv-green-ink)!important;color:var(--color-svv-bg)!important;box-shadow:none}
.cpc-confirmer{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px 12px;border:2px solid var(--color-svv-green-ink);border-radius:12px;background:var(--color-svv-surface)}
.cpc-confirmer p{margin:0;font-weight:700;color:var(--color-svv-ink)}
.cpc-erreur{margin:0 0 10px;font-size:.9rem;color:var(--color-svv-muted)}
.cpc-reessayer{background:none;border:0;padding:0;font:inherit;color:var(--color-svv-ink);text-decoration:underline;cursor:pointer;min-height:32px}
`;
