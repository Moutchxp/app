'use client';

import { useEffect, useState } from 'react';
import { dateHeureEnvoi } from '../../../../lib/location/mailNouvelleLocation';
import { MOT_TEXTE_NON_GARDE, TITRE_BANDE_COMPLEMENTS, type LigneComplement } from '../../../../lib/location/complement/historiqueBien';
import { BOUTON_CONFIRMER_ECART, BOUTON_IGNORER_ECART, MOT_ECART_AGO, phraseDecision, phraseEcart } from '../../../../lib/location/complement/ecartAgo';
import { API_COMPLEMENT } from '../location/complementFormulaire';
import { BOUTON_ENVOYER_DECOMPTE } from '../../../../lib/location/complement/envoiDecompte';
import { nouvelleCleGeste } from '../../../../lib/gestion/gesteIdempotent';
import { gesteAvecReprise, libelleGesteMail } from '../location/SuiviComplements';
import { GesteNonAboutiLigne, LigneAttenteGeste, useGesteAvecReprise } from '../location/GesteAvecReprise';
import { CSS_HISTORIQUE_ENVOIS } from './HistoriqueEnvoisLocation';

/**
 * ══ 🔴🔴 « COMPLÉMENT PROPRIÉTAIRE — MAILS ET RÉPONSES (N) » DANS L'HISTORIQUE DU BIEN (Arno, 14/12/2026) ═══════════════════════════════════════
 *
 * ARNO : « tous les mails envoyés via la fonction "Complément propriétaire" sont forcément rattachés à un bien, et l'ensemble des mails envoyés et reçus
 * depuis cette fonction doivent être stockés aussi dans l'historique mail du bien concerné. »
 *
 * UNE BANDE REPLIABLE, au gabarit des mails Location du bien (« Mails de préavis, pré-visite et sortie »), juste en dessous : une ligne par mail du
 * complément (demande, copie de contrôle, relance, redemande, accusé, notification interne) et par réponse du formulaire sécurisé, du plus récent au plus
 * ancien — date et heure, Envoyé / Reçu, la sorte, l'objet, De / À (et, en recette, à qui il a été remis), l'auteur ; les informations demandées ou
 * transmises, le commentaire du propriétaire ; le texte tel qu'il est parti se déplie. Repliée par défaut ; sans aucune ligne, la bande n'apparaît pas.
 * La liste des mails de l'historique n'est pas touchée.
 *
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` : la lecture passe par la route `/api/admin/gestion/historique/complements`.
 *
 * 🔴🔴 (Arno, 17/12/2026) elle devient la ligne « Suivi Complément propriétaire » du bloc « Suivis et historiques » (`SuivisEtHistoriques`) : DÉPLACÉE,
 * rien de retiré — `titre` (absent : son titre d'avant), et `onModifie` : le bloc se relit après une décision (son alerte repliée suit).
 */
export function HistoriqueComplements({ lotId, titre = TITRE_BANDE_COMPLEMENTS, onModifie }: { lotId: number; titre?: string; onModifie?: () => void }) {
  const [lignes, setLignes] = useState<LigneComplement[] | null>(null);
  const [ouvert, setOuvert] = useState(false);
  // 🔴🔴 (Arno, 15/12/2026) un écart de date d'AGO se tranche ici aussi : la bande se relit après la décision, le refus éventuel est dit
  const [version, setVersion] = useState(0);
  const [enCours, setEnCours] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  useEffect(() => {
    let vivant = true;
    fetch(`/api/admin/gestion/historique/complements?lot=${lotId}`, { headers: { Accept: 'application/json' }, cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { etat?: string; lignes?: unknown }) => { if (vivant) setLignes(d.etat === 'ok' && Array.isArray(d.lignes) ? d.lignes as LigneComplement[] : []); })
      .catch(() => { if (vivant) setLignes([]); });
    return () => { vivant = false; };
  }, [lotId, version]);
  const poster = async (corps: Record<string, unknown>): Promise<void> => {
    setEnCours(true);
    try {
      const r = await fetch(API_COMPLEMENT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
      const d = (await r.json()) as { etat?: string; motif?: string; message?: string };
      setMotif(d.etat === 'ok' ? null : (d.motif ?? d.message ?? 'Refusé.'));
    } catch {
      setMotif('Le serveur n’a pas répondu : rien n’a été modifié.');
    }
    setEnCours(false);
    setVersion((v) => v + 1);
    onModifie?.();
  };
  const trancher = (demandeId: number, cle: string, decision: 'confirmer' | 'ignorer'): Promise<void> => poster({ action: 'ecart', demandeId, cle, decision });
  // 🔴🔴 (Arno, 15/12/2026) « dans l'historique du bien, bouton « Envoyer le décompte aux destinataires » » — le geste de l'écran Compléments
  // 🔴🔴 (Arno, 17/12/2026, « Suivis et historiques » : « même clé par geste, même reprise automatique » que le module) : comme `SuiviComplements` — une
  //    clé NEUVE par clic, le même corps qui repart tant que le serveur n'est pas atteint (5 s, 15 s, 30 s, puis 30 s, 10 min), « Envoi en attente — il
  //    partira automatiquement » ; dix minutes sans serveur : dit, l'administrateur prévenu, « Réessayer maintenant » rejoue la MÊME clé (jamais deux envois)
  const g = useGesteAvecReprise();
  const [dernierDecompte, setDernierDecompte] = useState<{ demandeId: number; cle: string } | null>(null);
  const envoyerDecompte = async (demandeId: number, cleExistante: string | null = null): Promise<void> => {
    setEnCours(true);
    const cle = cleExistante ?? nouvelleCleGeste('complement-envoi_decompte');
    setDernierDecompte({ demandeId, cle });
    const r = await g.executer({ cle, libelle: libelleGesteMail('envoi_decompte', { id: demandeId, proprietaire: 'depuis la fiche du bien' }) },
      (reprise) => gesteAvecReprise({ action: 'envoi_decompte', demandeId, cleIdempotence: cle }, false, reprise));
    setEnCours(false);
    // dix minutes sans serveur : la ligne « non abouti » le dit (avec « Réessayer maintenant », même clé) — pas deux fois le même message
    setMotif(r.reprise === 'limite' ? null : r.motif);
    setVersion((v) => v + 1);
    onModifie?.();
  };

  if (lignes === null || lignes.length === 0) return null;
  const enAttente = lignes.reduce((n, l) => n + (l.ecarts ?? []).filter((x) => x.decision === null).length, 0);
  return (
    <section className="hdb-groupe hdb-groupe--bande hdb-groupe--envois" data-historique-complements>
      <style>{CSS_HISTORIQUE_ENVOIS}{CSS_HISTORIQUE_COMPLEMENTS}</style>
      <div className="hdb-groupe-tete">
        <button type="button" className="hdb-replier" aria-expanded={ouvert} onClick={() => setOuvert((v) => !v)}>
          <span aria-hidden="true" className={`hdb-triangle${ouvert ? ' hdb-triangle--ouvert' : ''}`}>▶</span>
          {titre}
          <span className="gst-compte">{lignes.length}</span>
          {/* 🔴🔴 (Arno, 15/12/2026) visible même repliée : une date d'AGO modifiée par le propriétaire attend sa décision */}
          {enAttente > 0 && <span className="hdc-capsule-ecart" data-complement-ecarts-attente={enAttente}>{MOT_ECART_AGO}{enAttente > 1 ? ` · ${enAttente}` : ''}</span>}
        </button>
      </div>
      {ouvert && (
        <>
          {motif !== null && <p className="cp-refus" role="alert" data-complement-refus>{motif}</p>}
          {g.attente !== null && <LigneAttenteGeste attente={g.attente} onReessayer={g.reessayer} onArreter={g.arreter} />}
          {g.nonAbouti !== null && dernierDecompte !== null && <GesteNonAboutiLigne x={g.nonAbouti}
            onReessayer={() => { void envoyerDecompte(dernierDecompte.demandeId, dernierDecompte.cle); }} />}
          <ul className="hde-liste">
            {lignes.map((l) => <LigneDuComplement key={l.cle} l={l} enCours={enCours} onTrancher={(demandeId, cle, decision) => void trancher(demandeId, cle, decision)}
              onEnvoyerDecompte={(demandeId) => void envoyerDecompte(demandeId)} />)}
          </ul>
        </>
      )}
    </section>
  );
}

const ISSUE: Record<LigneComplement['statut'], string> = { envoye: '', recu: '', echec: ' — NON ENVOYÉ', simule: ' — simulé (recette, aucun envoi)', en_cours: '' };
/** La taille d'un fichier joint, pour l'œil (affichage seul). */
const taille = (o: number): string => (o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} Ko` : `${(o / (1024 * 1024)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`);

function LigneDuComplement({ l, enCours = false, onTrancher, onEnvoyerDecompte }: { l: LigneComplement; enCours?: boolean;
  onTrancher?: (demandeId: number, cle: string, decision: 'confirmer' | 'ignorer') => void; onEnvoyerDecompte?: (demandeId: number) => void }) {
  const infos = l.informations.map((i) => (i.valeur !== undefined && i.valeur !== '' ? `${i.libelle} : ${i.valeur}` : i.libelle)).join(' ; ');
  return (
    <li className={`hde-ligne${l.sens === 'recu' ? ' hdc-ligne--recue' : ''}`} data-complement-ligne={l.cle} data-sorte={l.sorte} data-demande={l.demandeId}>
      <span className="hde-date">{dateHeureEnvoi(l.quand)}</span>
      <span className="hde-titre">
        <span className="hdc-sens">{l.sens === 'recu' ? 'Reçu' : 'Envoyé'}</span> {l.titre}{l.objet !== null ? ` — « ${l.objet} »` : ''}{ISSUE[l.statut]}
      </span>
      <span className="hde-message" data-complement-adresses>
        De : {l.de} · À : {l.a.join(', ')}{l.cc.length > 0 ? ` · Cc : ${l.cc.join(', ')}` : ''}
        {l.remisA !== null ? ` · recette : remis à ${l.remisA.join(', ')}` : ''}{l.par !== null ? ` · par ${l.par}` : ''}
      </span>
      {infos !== '' && <span className="hde-message" data-complement-informations>{l.sens === 'recu' ? 'Informations transmises' : 'Informations demandées'} : {infos}</span>}
      {/* 🔴🔴 (Arno, 15/12/2026) une date d'AGO MODIFIÉE par le propriétaire : la mention (rouge tant qu'elle attend), ses deux décisions ; tranchée, qui, quand */}
      {(l.ecarts ?? []).map((x) => (
        <span key={x.cle} className={`hde-message hdc-ecart${x.decision === null ? ' hdc-ecart--attente' : ''}`} data-complement-ecart={x.cle} data-complement-ecart-decision={x.decision ?? 'attente'}>
          <span className="hdc-ecart-texte"><span aria-hidden="true">⚠ </span>{x.libelle} — {phraseEcart(x)}</span>
          {x.decision === null ? (onTrancher !== undefined && (
            <span className="hdc-ecart-gestes">
              <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours} onClick={() => onTrancher(l.demandeId, x.cle, 'confirmer')}
                data-complement-ecart-confirmer={x.cle}>{BOUTON_CONFIRMER_ECART}</button>
              <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => onTrancher(l.demandeId, x.cle, 'ignorer')}
                data-complement-ecart-ignorer={x.cle}>{BOUTON_IGNORER_ECART}</button>
            </span>
          )) : <small className="hdc-ecart-decision" data-complement-ecart-tranche>{phraseDecision(x)}</small>}
        </span>
      ))}
      {l.manquantes.length > 0 && <span className="hde-message" data-complement-manquantes>Restées sans réponse : {l.manquantes.join(' ; ')}</span>}
      {(l.pieces ?? []).length > 0 && <span className="hde-message" data-complement-pieces>Fichiers joints : {(l.pieces ?? []).map((p) => `${p.nom} (${taille(p.taille)})`).join(' ; ')}</span>}
      {/* 🔴🔴 (Arno, 15/12/2026) le décompte de cette réponse n'est pas encore parvenu à un destinataire réglé (envoi manuel, destinataire ajouté ensuite) */}
      {l.decompteAEnvoyer === true && onEnvoyerDecompte !== undefined && (
        <span className="hde-message hdc-envoi-decompte"><button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours}
          onClick={() => onEnvoyerDecompte(l.demandeId)} data-complement-envoyer-decompte={l.demandeId}>{BOUTON_ENVOYER_DECOMPTE}</button></span>)}
      {l.commentaire !== null && <span className="hde-message" data-complement-commentaire>Commentaire du propriétaire : « {l.commentaire} »</span>}
      {l.message !== null && <span className="hde-message" data-complement-message>Message au propriétaire : « {l.message} »</span>}
      {l.erreur !== null && <span className="hde-message" data-complement-erreur>Motif : {l.erreur}</span>}
      {l.texte !== null && <details className="hde-details"><summary>Lire le mail</summary><div className="hde-message" data-complement-texte>{l.texte}</div></details>}
      {l.texte === null && l.sens === 'envoye' && <span className="hde-message hdc-non-garde" data-complement-non-garde>{MOT_TEXTE_NON_GARDE}</span>}
    </li>
  );
}

/* AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons seulement (Clair et Sombre). Une ligne recue se distingue par son liseré ; le mot Envoye / Recu est ecrit. */
export const CSS_HISTORIQUE_COMPLEMENTS = `
.hdc-ligne--recue{border-left:4px solid var(--color-svv-green)}
.hdc-sens{display:inline-block;margin-right:.35rem;padding:0 .4rem;border-radius:999px;font-size:.74rem;font-weight:700;
  color:var(--color-svv-ink);background:var(--color-svv-surface-raised);border:1px solid var(--color-svv-line-strong)}
.hdc-non-garde{font-style:italic}
.hdc-capsule-ecart{display:inline-block;margin-left:.5rem;padding:0 .5rem;border-radius:999px;border:1px solid var(--color-svv-red);color:var(--color-svv-red);
  background:var(--color-svv-surface);font-size:.74rem;font-weight:700}
.hdc-ecart{display:flex;flex-direction:column;gap:6px;margin-top:4px;padding:6px 10px;border-radius:10px;border:1px solid var(--color-svv-line-strong);background:var(--color-svv-field)}
.hdc-ecart--attente{border:2px solid var(--color-svv-red);background:var(--color-svv-surface)}
.hdc-ecart-texte{font-weight:700;color:var(--color-svv-ink)}
.hdc-ecart--attente .hdc-ecart-texte{color:var(--color-svv-red)}
.hdc-ecart-gestes{display:flex;flex-wrap:wrap;gap:6px}
.hdc-ecart-gestes .svv-btn{width:auto;min-height:40px;margin:0;padding:0 12px}
.hdc-ecart-decision{font-size:.8rem;font-weight:600;color:var(--color-svv-muted)}
`;
