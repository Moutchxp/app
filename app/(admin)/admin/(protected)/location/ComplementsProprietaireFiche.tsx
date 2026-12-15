'use client';

import { descripteur, intituleAdresse, libelleComplet } from '../../../../lib/location/complement/catalogue';
import { createContext, useContext, useId, useState } from 'react';
import type { CommentaireProprietaire, ProposeFiche } from '../../../../lib/location/complement/suiviRepo';
import { API_COMPLEMENT, useLectureComplement } from './complementFormulaire';
import { AnnonceEnregistre, BadgeEnregistre, CSS_RETOUR_ENREGISTRE, ENTETES_CONFIRMATION_PROPRE, useRetourEnregistre, type RetourEnregistre } from './RetourEnregistre';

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
const ContexteValeurs = createContext<{ lu: Lu | null; agir: (action: ActionFiche, demandeId: number, cle: string | null) => Promise<void>; enCours: boolean;
  /** 🔴 (Arno, 15/12/2026, 23h52) « ✓ Enregistré » après « Valider » / « Refuser » / « Tout valider » : la rubrique (ou « tout »), le temps qu'il s'efface */
  retour?: RetourEnregistre | null } | null>(null);

/**
 * La lecture partagée par le bloc « Caractéristiques » (lignes vertes, cartouche, dernière ligne) et les champs de la fiche (UNE lecture ; un geste relit tout).
 * Sans le droit Location : rien. 🔴🔴 (Arno, 15/12/2026, 22h41 : la fiche de la Gestion est la même) `lotId` nul : aucune lecture, aucun ajout — la Gestion
 * l'entoure toujours son annuaire (le même arbre d'un écran à l'autre) et ne désigne un bien qu'à un compte qui a le droit Location.
 */
export function ValeursProprietaireFiche({ lotId, children }: { lotId: number | null; children?: React.ReactNode }) {
  // 🔴 (Arno, 05/12/2026) une lecture toujours FINIE ; en erreur, une ligne discrète avec « Réessayer » (la fiche, elle, s'affiche toujours)
  const { etat, rafraichir, reessayer } = useLectureComplement<Lu>(lotId === null ? null : `fiche=${lotId}`);
  const lu = etat.etat === 'ok' ? etat.data : null;
  const [enCours, setEnCours] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  // 🔴🔴 (Arno, 15/12/2026, 23h52) plus de fenêtre « Modification enregistrée » : « ✓ Enregistré » près de la valeur, qui disparaît seul, et son annonce
  const { retour, annonce, signaler } = useRetourEnregistre();
  const agir = async (action: ActionFiche, demandeId: number, cle: string | null): Promise<void> => {
    setEnCours(true); setMotif(null);
    try {
      const r = await fetch(API_COMPLEMENT, { method: 'POST', headers: { ...ENTETES_CONFIRMATION_PROPRE }, body: JSON.stringify({ action, demandeId, cle: cle ?? '' }) });
      const d = (await r.json()) as { etat?: string; motif?: string; data?: { refus?: { cle: string; motif: string }[] } };
      if (d.etat !== 'ok') setMotif(d.motif ?? 'Refusé.');
      else {
        // 🔴 (05/12/2026) une valeur que la fiche refuse reste « À valider » : le motif est dit
        if ((d.data?.refus ?? []).length > 0) setMotif((d.data?.refus ?? []).map((x) => x.motif).join(' · '));
        const libelle = cle === null ? null : lu?.proposes.find((p) => p.cle === cle)?.libelle ?? libelleComplet(cle);
        signaler(cle ?? 'tout', libelle === null ? 'Enregistré : les informations reçues sont validées.' : `Enregistré : « ${libelle} » ${action === 'refuser' ? 'refusé' : 'validé'}.`);
        rafraichir();
      }
    } catch { setMotif('Le serveur n’a pas répondu : rien n’a été modifié.'); } finally { setEnCours(false); }
  };
  return (
    <ContexteValeurs.Provider value={{ lu, agir, enCours, retour }}>
      {motif !== null && <p className="cp-refus" role="alert">{motif}</p>}
      {etat.etat === 'erreur' && (
        <p className="cpc-erreur" role="status" data-complements-fiche-erreur={etat.session ? 'session' : 'lecture'}>Compléments du propriétaire : {etat.message}{' '}
          {etat.session ? <a href="/admin/login">Se reconnecter</a> : <button type="button" className="cpc-reessayer" onClick={reessayer}>Réessayer</button>}</p>
      )}
      {children}
      <AnnonceEnregistre texte={annonce} />
      <style>{CSS_COMMENTAIRES_PROPRIETAIRE + CSS_RETOUR_ENREGISTRE}</style>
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
  // 🔴🔴 (Arno, 15/12/2026, 23h52) « ✓ Enregistré » près de la valeur qui vient d'être validée ou refusée (il disparaît seul)
  const badge = c.retour?.cle === p.cle ? <BadgeEnregistre cle={p.cle} /> : null;
  if (e === 'valide') {
    return (
      <span className="cpc-valeur-validee" data-valeur-proprietaire={p.cle} data-etat="valide">
        <span className="cpc-pastille-validee">✓ Validé</span>
        <span className="cpc-valeur-validee-texte"><span aria-hidden="true">✓ </span>{p.valeur ?? '—'}</span>
        <small>Validé le {jour(p.decideLe ?? null)}{p.decidePar ? ` par ${p.decidePar}` : ''}</small>
        {badge}
      </span>
    );
  }
  if (e === 'refuse') {
    return (
      <span className="cpc-valeur-refusee" data-valeur-proprietaire={p.cle} data-etat="refuse">
        <span className="cpc-barre">{p.valeur ?? '—'}</span>
        <small>Refusé le {jour(p.decideLe ?? null)}{p.decidePar ? ` par ${p.decidePar}` : ''}</small>
        {badge}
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

/** Les valeurs et commentaires du propriétaire lus pour ce bien ; `null` hors de la lecture (autre écran, sans le droit Location) ou tant qu'elle n'est pas arrivée. */
export function useComplementsDuBien(): Lu | null {
  return useContext(ContexteValeurs)?.lu ?? null;
}

/**
 * 🔴🔴 (Arno, 15/12/2026, 22h41) « Il faut retirer l'encart [« ✉ Compléments envoyés par le propriétaire », en tête de la fiche du bien] […] En dernière ligne du
 * bloc Caractéristiques, tu peux ajouter une ligne "✉ Compléments envoyés par le propriétaire" qui ouvre sur le tableau récapitulatif que tu as déjà
 * construit. » — LA DERNIÈRE LIGNE DU BLOC « CARACTÉRISTIQUES » (`gestion/ResumeBien.tsx`), repliée par défaut (▸ / ▾). Dépliée : le contenu de l'ancien
 * encart, À L'IDENTIQUE — les valeurs du propriétaire (à valider, validées, refusées) avec « Valider » / « Refuser », « Tout valider » (avec confirmation),
 * ses commentaires et le lien du suivi. Présente seulement s'il existe au moins une réponse du propriétaire pour ce bien (une valeur ou un commentaire).
 * Repliée, elle dit combien de valeurs attendent encore « Valider » : rien n'attend sans que la ligne le dise.
 */
export function LigneComplementsProprietaire() {
  const c = useContext(ContexteValeurs);
  const [ouvert, setOuvert] = useState(false);
  const [confirmer, setConfirmer] = useState<number | null>(null);
  const idRecap = useId();
  const lu = c?.lu ?? null;
  if (c === null || lu === null || (lu.proposes.length === 0 && lu.commentaires.length === 0)) return null;
  const parDemande = [...new Set(lu.proposes.filter((p) => etatFiche(p) === 'a_valider').map((p) => p.demandeId))];
  const nombre = (id: number): number => lu.proposes.filter((p) => p.demandeId === id && etatFiche(p) === 'a_valider').length;
  const aValider = lu.proposes.filter((p) => etatFiche(p) === 'a_valider').length;
  return (
    <div className="cpc-ligne" data-complements-fiche data-rb-sans-bascule data-ouvert={ouvert ? 'oui' : 'non'}>
      <button type="button" className="cpc-bascule" aria-expanded={ouvert} aria-controls={idRecap} onClick={() => setOuvert((v) => !v)} data-complements-bascule>
        <span className="cpc-fleche" aria-hidden="true">{ouvert ? '▾' : '▸'}</span>
        {/* le libellé et le nombre à valider coulent comme un texte (au téléphone, ils passent à la ligne ensemble, la flèche reste à gauche) */}
        <span className="cpc-libelle"><span className="cpc-libelle-texte"><span aria-hidden="true">✉ </span>Compléments envoyés par le propriétaire</span>
          {aValider > 0 && <span className="cpc-a-valider" data-complements-a-valider={aValider}> · {aValider} à valider</span>}</span>
      </button>
      <div className="cpc-recap" id={idRecap} hidden={!ouvert} data-complements-recap>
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
      {/* 🔴 (15/12/2026, 23h52) « Tout valider » fait : « ✓ Enregistré » à sa place (le bouton est parti avec les valeurs à valider) */}
      {c.retour?.cle === 'tout' && <p className="cpc-boutons"><BadgeEnregistre cle="tout" /></p>}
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
      </div>
    </div>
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
/* 🔴🔴 (Arno, 15/12/2026, 22h41) la DERNIERE LIGNE du bloc Caracteristiques (avant : un encart en tete de la fiche) : repliee par defaut, elle deplie le recapitulatif */
.cpc-ligne{display:flex;flex-direction:column;gap:6px;margin:0;padding-top:4px;border-top:1px solid var(--color-svv-line);cursor:auto}
.cpc-bascule{appearance:none;display:inline-flex;align-items:center;gap:8px;align-self:flex-start;max-width:100%;min-height:44px;margin:0;padding:0 4px;border:0;background:none;font:inherit;font-weight:700;color:var(--color-svv-ink);text-align:left;cursor:pointer}
.cpc-bascule:focus-visible{outline:2px solid var(--color-svv-red);outline-offset:2px}
.cpc-fleche{flex:0 0 auto;min-width:1em;text-align:center}
.cpc-libelle{min-width:0}
.cpc-libelle-texte{text-decoration:underline;text-underline-offset:3px}
.cpc-a-valider{color:var(--color-svv-red);font-weight:800}
.cpc-recap{display:flex;flex-direction:column;gap:12px;padding:2px 0 6px}
.cpc-recap[hidden]{display:none}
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
.cpc-valeur-validee .rte-badge,.cpc-valeur-refusee .rte-badge{align-self:flex-start}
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
