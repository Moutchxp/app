'use client';

import { useEffect, useState } from 'react';
import { dateHeureEnvoi } from '../../../../lib/location/mailNouvelleLocation';
import { MOT_TEXTE_NON_GARDE, TITRE_BANDE_COMPLEMENTS, type LigneComplement } from '../../../../lib/location/complement/historiqueBien';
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
 */
export function HistoriqueComplements({ lotId }: { lotId: number }) {
  const [lignes, setLignes] = useState<LigneComplement[] | null>(null);
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    let vivant = true;
    fetch(`/api/admin/gestion/historique/complements?lot=${lotId}`, { headers: { Accept: 'application/json' }, cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { etat?: string; lignes?: unknown }) => { if (vivant) setLignes(d.etat === 'ok' && Array.isArray(d.lignes) ? d.lignes as LigneComplement[] : []); })
      .catch(() => { if (vivant) setLignes([]); });
    return () => { vivant = false; };
  }, [lotId]);

  if (lignes === null || lignes.length === 0) return null;
  return (
    <section className="hdb-groupe hdb-groupe--bande hdb-groupe--envois" data-historique-complements>
      <style>{CSS_HISTORIQUE_ENVOIS}{CSS_HISTORIQUE_COMPLEMENTS}</style>
      <div className="hdb-groupe-tete">
        <button type="button" className="hdb-replier" aria-expanded={ouvert} onClick={() => setOuvert((v) => !v)}>
          <span aria-hidden="true" className={`hdb-triangle${ouvert ? ' hdb-triangle--ouvert' : ''}`}>▶</span>
          {TITRE_BANDE_COMPLEMENTS}
          <span className="gst-compte">{lignes.length}</span>
        </button>
      </div>
      {ouvert && (
        <ul className="hde-liste">
          {lignes.map((l) => <LigneDuComplement key={l.cle} l={l} />)}
        </ul>
      )}
    </section>
  );
}

const ISSUE: Record<LigneComplement['statut'], string> = { envoye: '', recu: '', echec: ' — NON ENVOYÉ', simule: ' — simulé (recette, aucun envoi)', en_cours: '' };
/** La taille d'un fichier joint, pour l'œil (affichage seul). */
const taille = (o: number): string => (o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} Ko` : `${(o / (1024 * 1024)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`);

function LigneDuComplement({ l }: { l: LigneComplement }) {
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
      {l.manquantes.length > 0 && <span className="hde-message" data-complement-manquantes>Restées sans réponse : {l.manquantes.join(' ; ')}</span>}
      {(l.pieces ?? []).length > 0 && <span className="hde-message" data-complement-pieces>Fichiers joints : {(l.pieces ?? []).map((p) => `${p.nom} (${taille(p.taille)})`).join(' ; ')}</span>}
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
`;
