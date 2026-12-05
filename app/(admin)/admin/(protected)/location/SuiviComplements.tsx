'use client';

import { useEffect, useState } from 'react';
import { CLES_ENVOYABLES, descripteur } from '../../../../lib/location/complement/catalogue';
import { CSS_CHAMPS_COMPLEMENT } from '../../../../lib/location/complement/style';
import type { Compteurs, DemandeSuivi, StatutDemande } from '../../../../lib/location/complement/suiviRepo';
import { FenetreCarte } from '../gestion/CartesPersonnes';
import { CommentairesProprietaire, CSS_COMMENTAIRES_PROPRIETAIRE } from './ComplementsProprietaireFiche';
import { CSS_LOCATION_ECRANS, EnTeteLocation, useLecture } from './commun';
import { ChampComplement, champRempli } from './ChampsComplement';
import { API_COMPLEMENT } from './complementFormulaire';
import { ListeChoix } from './ListeChoix';
import { PLAFONDS, RYTHMES_LIBELLES } from './ModaleComplement';
import { CarteLigneSuivi } from './SuiviCartes';
import { CSS_VINGT_POURCENT } from './VingtPourcent';

/**
 * ══ 🔴🔴 TUILE LOCATION — LE SUIVI « COMPLÉMENTS PROPRIÉTAIRES » (/admin/location/complements ; Arno, 05/12/2026) ═══════════════════════════════
 * Construit sur le modèle des suivis existants (lignes `vgp-*` qui se déplient, recherche, capsules de compteurs) :
 *   · compteurs : sollicités au total, En attente, Retour partiel, Demande complétée, Arrêtée (stoppée, refus des relances, mail en erreur),
 *     Classée manuellement — un clic filtre la liste ;
 *   · recherche par propriétaire, bien, adresse ou e-mail ;
 *   · chaque ligne : les informations demandées et leur état, l'historique (envoi, relances, ouvertures, réponses), et les gestes (compléter,
 *     accepter / refuser une valeur proposée, informations demandées, rythme, arrêter, relancer maintenant, classer avec un motif obligatoire).
 * Tout geste est journalisé côté serveur avec son auteur ; aucune demande ne s'efface.
 */
interface Suivi { disponible: boolean; compteurs: Compteurs; demandes: DemandeSuivi[] }

export const LIBELLE_STATUT: Record<StatutDemande, string> = {
  en_attente: 'En attente', retour_partiel: 'Retour partiel', completee: 'Demande complétée', arretee: 'Arrêtée', classee: 'Classée manuellement',
};
const LIBELLE_ARRET: Record<string, string> = { stoppee: 'relances arrêtées par l’agence', refus_relances: 'le propriétaire ne veut plus de rappels', mail_en_erreur: 'mail en erreur' };
const EVENEMENTS: Record<string, string> = {
  creation: 'Demande créée', mail_proprietaire: 'Mail envoyé au propriétaire', mail_copie: 'Copie envoyée au collaborateur', ouverture: 'Page ouverte',
  lecture_envoi: 'Envoi reçu par la page', lecture_arret: 'Page « Ne plus recevoir ces rappels » ouverte', envoi: 'Réponse envoyée par le propriétaire',
  arret: '« Ne plus recevoir ces rappels »', reponse: 'Réponse traitée', reponse_refusee: 'Réponse refusée (contrôle interne)', arret_proprietaire: 'Rappels refusés par le propriétaire',
  mail_accuse: 'Accusé de réception au propriétaire', mail_notification: 'Notification au collaborateur', relance: 'Relance', completee_agence: 'Complétée par l’agence',
  completer_agence: 'Champ complété par l’agence', accepter_propose: 'Valeur proposée acceptée', refuser_propose: 'Valeur proposée refusée',
  modifier_champs: 'Informations demandées modifiées', modifier_rythme: 'Rythme des relances modifié', arreter: 'Relances arrêtées', classer: 'Classée manuellement',
};
const RESULTATS: Record<string, string> = { envoye: 'envoyé', echec: 'échec', retour_partiel: 'retour partiel', completee: 'complétée', invalide: 'lien non valide',
  limite: 'limite atteinte', refus_csrf: 'refusé : page expirée ou autre origine', refus_robot: 'refusé : robot', refus_forme: 'refusé : envoi mal formé',
  refus_taille: 'refusé : trop long', refus_champ: 'refusé : champ non demandé', refus_valeur: 'refusé : valeur non valide', commentaire: 'commentaire refusé', champ: 'champ refusé' };
const ETATS: Record<string, string> = { demande: 'Demandé', recu: 'Reçu du propriétaire', rempli_agence: 'Rempli par l’agence', propose: 'Valeur proposée par le propriétaire',
  refuse: 'Valeur proposée refusée', retire: 'Retiré de la demande' };
const quand = (iso: string | null): string => (iso === null ? '—' : new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
const ORDRE: StatutDemande[] = ['en_attente', 'retour_partiel', 'completee', 'arretee', 'classee'];

async function geste(corps: Record<string, unknown>): Promise<string | null> {
  try {
    const r = await fetch(API_COMPLEMENT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
    const d = (await r.json()) as { etat?: string; motif?: string; message?: string };
    return d.etat === 'ok' ? null : (d.motif ?? d.message ?? 'Refusé.');
  } catch { return 'Le serveur n’a pas répondu : rien n’a été modifié.'; }
}

export function SuiviComplements() {
  const [texte, setTexte] = useState('');
  const [terme, setTerme] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerme(texte.trim()), 250); return () => clearTimeout(t); }, [texte]);
  const { etat, rafraichir } = useLecture<Suivi>(`suivi=1&q=${encodeURIComponent(terme)}`, API_COMPLEMENT);
  const [filtre, setFiltre] = useState<StatutDemande | 'a_valider' | null>(null);
  const [ouverte, setOuverte] = useState<number | null>(null);
  useEffect(() => {
    const d = Number(new URLSearchParams(window.location.search).get('demande'));
    if (Number.isInteger(d) && d > 0) setOuverte(d); // eslint-disable-line react-hooks/set-state-in-effect -- la ligne du lien du mail, une fois
  }, []);
  const suivi = etat.etat === 'ok' ? etat.data : null;
  const lignes = (suivi?.demandes ?? []).filter((d) => filtre === null || (filtre === 'a_valider' ? d.champs.some((c) => c.etat === 'propose') : d.statut === filtre));
  const capsule = (k: StatutDemande | 'a_valider' | null, mot: string, n: number) => (
    <button key={k ?? 'total'} type="button" className={`vgp-capsule vgp-capsule--${n === 0 ? 'zero' : k === 'retour_partiel' || k === 'arretee' || k === 'a_valider' ? 'rouge' : 'vert'}`}
      aria-pressed={filtre === k} onClick={() => setFiltre(k)} data-cpls-compteur={k ?? 'total'}>{mot} · {n}</button>
  );
  return (
    <div className="loc-page loc-ample" data-suivi-complements>
      <style>{CSS_LOCATION_ECRANS + CSS_VINGT_POURCENT + CSS_CHAMPS_COMPLEMENT + CSS_SUIVI_COMPLEMENTS + CSS_COMMENTAIRES_PROPRIETAIRE}</style>
      <EnTeteLocation titre="Compléments propriétaires"
        sous="Les demandes de compléments envoyées aux propriétaires : ce qui a été demandé, reçu, relancé ; compléter, relancer, arrêter ou classer." />
      {etat.etat === 'charge' && <p className="vgp-aide">Chargement…</p>}
      {etat.etat === 'erreur' && <p className="cp-refus" role="alert">{etat.message}</p>}
      {suivi !== null && !suivi.disponible && <p className="vgp-aide">Le suivi sera disponible après la mise à jour de la base (migration 553).</p>}
      {suivi !== null && suivi.disponible && (
        <>
          <div className="cpls-compteurs" data-cpls-compteurs>
            {capsule(null, 'Sollicités au total', suivi.compteurs.total)}
            {ORDRE.map((k) => capsule(k, LIBELLE_STATUT[k], suivi.compteurs[k]))}
            {capsule('a_valider', 'Valeurs proposées à valider', suivi.compteurs.a_valider)}
          </div>
          <div className="vgp-recherche" role="search">
            <input value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Chercher un propriétaire, un bien, une adresse, un e-mail" aria-label="Rechercher"
              autoComplete="off" data-cpls-recherche />
            {texte !== '' && <button type="button" className="vgp-recherche-effacer" onClick={() => setTexte('')} aria-label="Effacer la recherche">×</button>}
          </div>
          {lignes.length === 0 ? <p className="vgp-aucun-resultat">Aucune demande{filtre !== null ? ` « ${filtre === 'a_valider' ? 'Valeurs proposées à valider' : LIBELLE_STATUT[filtre]} »` : ''}{terme !== '' ? ' pour cette recherche' : ''}.</p> : (
            <ul className="vgp-liste" data-cpls-liste>
              {lignes.map((d) => (
                <CarteLigneSuivi key={d.id} classes={`cpls-ligne cpls-ligne--${d.statut}`} donnees={{ 'data-cpls-demande': d.id }} ouvert={ouverte === d.id}
                  onBasculer={() => setOuverte((x) => (x === d.id ? null : d.id))} detailId={`cpls-detail-${d.id}`}
                  gauche={<><span className="vgp-nom">{d.proprietaire}</span><span className="vgp-ligne-adresse">{d.adresse ?? 'Fiche du propriétaire'} · {d.email}</span></>}
                  droite={<span className={`cpls-statut cpls-statut--${d.statut}`} data-cpls-statut>{LIBELLE_STATUT[d.statut]}</span>}
                  detail={ouverte === d.id ? <Detail d={d} onChange={rafraichir} /> : null} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function Detail({ d, onChange }: { d: DemandeSuivi; onChange: () => void }) {
  const ouverte = d.statut === 'en_attente' || d.statut === 'retour_partiel';
  const [motif, setMotif] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [saisies, setSaisies] = useState<Record<string, Record<string, string>>>({});
  const [fenetre, setFenetre] = useState<'arreter' | 'classer' | null>(null);
  const [motifClassement, setMotifClassement] = useState('');
  const [rythme, setRythme] = useState(String(d.rythmeJours));
  const [plafond, setPlafond] = useState(d.relancesMax === null ? 'sans_limite' : String(d.relancesMax));
  const [actives, setActives] = useState(d.relancesActives);
  const [demandes, setDemandes] = useState<string[]>(d.champsDemandes);
  const agir = async (corps: Record<string, unknown>): Promise<void> => {
    setEnCours(true);
    const m = await geste({ demandeId: d.id, ...corps });
    setEnCours(false);
    setMotif(m);
    if (m === null) { setFenetre(null); onChange(); }
  };
  const cles = [...new Set([...d.champs.map((c) => c.cle), ...d.champsDemandes])].filter((c) => CLES_ENVOYABLES.has(c));
  return (
    <div className="cpls-detail" data-cpls-detail={d.id}>
      <dl className="vgp-dl">
        <div><dt>État</dt><dd>{LIBELLE_STATUT[d.statut]}{d.statut === 'arretee' && d.motifArret !== null ? ` (${LIBELLE_ARRET[d.motifArret] ?? d.motifArret})` : ''}
          {d.statut === 'classee' && d.classementMotif !== null ? ` — ${d.classementMotif}` : ''}</dd></div>
        <div><dt>Demandée</dt><dd>le {quand(d.creeLe)} par {d.creePar}</dd></div>
        <div><dt>Relances</dt><dd>{d.relancesFaites} envoyée{d.relancesFaites > 1 ? 's' : ''} / {d.relancesMax ?? 'sans limite'} · {RYTHMES_LIBELLES.find(([v]) => v === d.rythmeJours)?.[1].toLowerCase()}
          {d.relancesActives && d.prochaineRelanceLe !== null ? ` · prochaine le ${quand(d.prochaineRelanceLe)}` : ' · relances automatiques arrêtées'}</dd></div>
        {d.lotId !== null && <div><dt>Bien</dt><dd><a href={`/admin/location/bien/${d.lotId}`}>Ouvrir la fiche du bien</a></dd></div>}
      </dl>
      {motif !== null && <p className="cp-refus" role="alert" data-cpls-refus>{motif}</p>}

      <h4 className="cpls-h">Informations demandées</h4>
      <ul className="cpls-champs">
        {d.champs.map((c) => {
          const desc = descripteur(c.cle);
          const saisie = saisies[c.cle] ?? {};
          return (
            <li key={c.cle} className={`cpls-champ cpls-champ--${c.etat}`} data-cpls-champ={c.cle}>
              <div className="cpls-champ-tete"><strong>{c.libelle}</strong> — <span data-cpls-etat>{ETATS[c.etat] ?? c.etat}</span>
                {c.rempli_le !== null && c.etat !== 'demande' ? <span className="cpls-origine"> ({[c.origine === 'agence' ? 'agence' : c.origine === 'proprietaire' ? 'propriétaire' : null, quand(c.rempli_le), c.rempli_par].filter(Boolean).join(', ')})</span> : null}
              </div>
              {(c.etat === 'propose' || c.etat === 'refuse') && c.propose !== null && (
                <p className="cpls-propose" data-cpls-propose>Valeur proposée par le propriétaire : <strong>{c.propose}</strong></p>)}
              {c.etat === 'propose' && (
                <div className="vgp-ligne-boutons">
                  <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours} onClick={() => void agir({ action: 'accepter', cle: c.cle })} data-cpls-accepter={c.cle}>Accepter</button>
                  <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => void agir({ action: 'refuser', cle: c.cle })} data-cpls-refuser={c.cle}>Refuser</button>
                </div>
              )}
              {c.etat === 'demande' && desc !== undefined && (
                <div className="cpls-completer">
                  <ChampComplement d={desc} prefixe={`cpls-${d.id}`} valeurs={saisie} onChange={(nom, v) => setSaisies((x) => ({ ...x, [c.cle]: { ...(x[c.cle] ?? {}), [nom]: v } }))} />
                  <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours || !champRempli(desc, saisie)}
                    onClick={() => void agir({ action: 'completer', cle: c.cle, valeurs: saisie })} data-cpls-completer={c.cle}>Compléter la fiche</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {ouverte && (
        <>
          <h4 className="cpls-h">Pour les prochaines relances</h4>
          <fieldset className="cpls-cases" data-cpls-champs-demandes>
            <legend>Informations demandées</legend>
            {cles.map((c) => (
              <label key={c}><input type="checkbox" checked={demandes.includes(c)} onChange={(e) => setDemandes((x) => (e.target.checked ? [...x, c] : x.filter((y) => y !== c)))} />
                {' '}{descripteur(c)?.libelle ?? c}</label>
            ))}
            <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => void agir({ action: 'champs', champs: demandes })} data-cpls-enregistrer-champs>
              Enregistrer les informations demandées</button>
          </fieldset>
          <div className="cpl-grille cpls-rythme">
            <div className="cpl-champ"><span>Rythme des relances</span>
              <ListeChoix options={RYTHMES_LIBELLES.map(([v, l]) => ({ id: String(v), libelle: l }))} valeur={rythme} vide={null} libelle="Rythme des relances" classe="cpl-liste"
                onChange={setRythme} donnees={{ 'data-cpls-rythme': '' }} /></div>
            <div className="cpl-champ"><span>Nombre de relances</span>
              <ListeChoix options={PLAFONDS.map(([v, l]) => ({ id: v, libelle: l }))} valeur={plafond} vide={null} libelle="Nombre de relances" classe="cpl-liste"
                onChange={setPlafond} donnees={{ 'data-cpls-plafond': '' }} /></div>
          </div>
          <label className="cplm-demander"><input type="checkbox" checked={actives} onChange={(e) => setActives(e.target.checked)} data-cpls-actives /> Relances automatiques</label>
          <div className="vgp-ligne-boutons">
            <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours}
              onClick={() => void agir({ action: 'rythme', rythmeJours: Number(rythme), relancesMax: plafond, actives })} data-cpls-enregistrer-rythme>Enregistrer le rythme</button>
            <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours} onClick={() => void agir({ action: 'relancer' })} data-cpls-relancer>Relancer maintenant</button>
            <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => setFenetre('arreter')} data-cpls-arreter>Arrêter les relances</button>
          </div>
        </>
      )}
      {d.statut !== 'classee' && (
        <div className="vgp-ligne-boutons"><button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => setFenetre('classer')} data-cpls-classer>Classer manuellement</button></div>
      )}

      {d.commentaires.length > 0 && <><h4 className="cpls-h">Commentaires du propriétaire</h4><CommentairesProprietaire commentaires={d.commentaires} /></>}

      <h4 className="cpls-h">Historique</h4>
      <ul className="cpls-historique" data-cpls-historique>
        {d.historique.map((h, i) => (
          <li key={`${h.le}-${i}`}><span className="cpls-quand">{quand(h.le)}</span> — {EVENEMENTS[h.evenement] ?? h.evenement}
            {h.resultat !== null && h.resultat !== 'ok' ? ` (${RESULTATS[h.resultat] ?? h.resultat})` : ''}{h.auteur !== null ? ` · ${h.auteur}` : ''}
            {typeof h.detail?.rang === 'number' ? ` · n° ${h.detail.rang}` : ''}{typeof h.detail?.motif === 'string' ? ` · ${h.detail.motif}` : ''}</li>
        ))}
      </ul>

      {fenetre === 'arreter' && (
        <FenetreCarte titre="Arrêter les relances ?" texte="La demande passe « Arrêtée » : plus aucun rappel ne part, et le lien du propriétaire se ferme. Rien n’est effacé."
          onFermer={() => setFenetre(null)} boutons={[{ mot: 'Revenir', onClic: () => setFenetre(null) },
            { mot: 'Arrêter les relances', principal: true, inactif: enCours, onClic: () => void agir({ action: 'arreter' }) }]} />
      )}
      {fenetre === 'classer' && (
        <FenetreCarte titre="Classer manuellement" texte="Le motif est obligatoire (par exemple « reçu par téléphone », « reçu par texto »). Le lien du propriétaire se ferme ; rien n’est effacé."
          onFermer={() => setFenetre(null)}
          contenu={<label className="cpl-champ">Motif<input value={motifClassement} maxLength={300} onChange={(e) => setMotifClassement(e.target.value)} data-cpls-motif /></label>}
          boutons={[{ mot: 'Revenir', onClic: () => setFenetre(null) },
            { mot: 'Classer', principal: true, inactif: enCours || motifClassement.trim() === '', onClic: () => void agir({ action: 'classer', motif: motifClassement }) }]} />
      )}
    </div>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme seulement. */
export const CSS_SUIVI_COMPLEMENTS = `
.cpls-compteurs{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}
.cpls-compteurs .vgp-capsule{font-size:.85rem;padding:6px 12px;min-height:36px;cursor:pointer}
.cpls-compteurs .vgp-capsule[aria-pressed="true"]{outline:2px solid var(--color-svv-ink);outline-offset:1px}
.cpls-statut{display:inline-block;padding:3px 10px;border-radius:999px;font-size:.8rem;font-weight:800;border:1px solid var(--color-svv-line-strong);white-space:nowrap}
.cpls-statut--retour_partiel,.cpls-statut--arretee{border-color:var(--color-svv-red);color:var(--color-svv-red)}
.cpls-statut--completee{border-color:var(--color-svv-green-ink);color:var(--color-svv-green-ink)}
.cpls-detail{display:flex;flex-direction:column;gap:12px;padding:6px 4px 10px}
.cpls-h{margin:6px 0 0;font-size:1rem;font-weight:800}
.cpls-champs,.cpls-historique{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.cpls-champ{border:1px solid var(--color-svv-line);border-radius:12px;padding:10px 12px;background:var(--color-svv-surface);display:flex;flex-direction:column;gap:8px}
.cpls-champ--propose{border-color:var(--color-svv-red)}
.cpls-origine,.cpls-quand{color:var(--color-svv-muted);font-size:.9rem}
.cpls-propose{margin:0}
.cpls-completer{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}
.cpls-completer > .cpl-champ{flex:1 1 260px}
.cpls-cases{border:1px solid var(--color-svv-line);border-radius:12px;padding:10px 12px;display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center}
.cpls-cases label{display:inline-flex;align-items:center;gap:6px;min-height:40px}
.cpl-champ .lch-champ.cpl-liste{min-height:52px;font-size:1.02rem;border-radius:14px;border:2px solid var(--color-svv-line);padding:0 14px}
.cplm-demander{display:inline-flex;align-items:center;gap:10px;min-height:44px;font-weight:700;cursor:pointer}
.cplm-demander input{width:22px;height:22px;accent-color:var(--color-svv-red)}
`;
