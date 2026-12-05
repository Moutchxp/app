'use client';

import { Fragment, useEffect, useState } from 'react';
import { descripteur, estEnvoyable, groupesRubriques, libelleComplet, intituleAdresse, intituleAnnexe, lireCleAnnexe, ordonner, TITRES_RANGEES } from '../../../../lib/location/complement/catalogue';
import { CSS_CHAMPS_COMPLEMENT } from '../../../../lib/location/complement/style';
import type { Compteurs, DemandeSuivi, StatutDemande } from '../../../../lib/location/complement/suiviRepo';
import { FenetreCarte } from '../gestion/CartesPersonnes';
import { CommentairesProprietaire, CSS_COMMENTAIRES_PROPRIETAIRE } from './ComplementsProprietaireFiche';
import { CSS_LOCATION_ECRANS, EnTeteLocation } from './commun';
import { ChampComplement, champRempli, valeursAEnvoyer } from './ChampsComplement';
import { CSS_CHAMP_ADRESSE } from '../gestion/ChampAdresseBan';
import { API_COMPLEMENT, useLectureComplement } from './complementFormulaire';
import { ListeChoix } from './ListeChoix';
import { PLAFONDS, RYTHMES_LIBELLES } from './ModaleComplement';
import { BlocCategorieSuivi, CarteLigneSuivi } from './SuiviCartes';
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
  pris_en_compte: 'Valeurs du propriétaire prises en compte', lecture_adresse: 'Recherche d’adresse sur la page',
};
const RESULTATS: Record<string, string> = { envoye: 'envoyé', echec: 'échec', retour_partiel: 'retour partiel', completee: 'complétée', invalide: 'lien non valide',
  limite: 'limite atteinte', refus_csrf: 'refusé : page expirée ou autre origine', refus_robot: 'refusé : robot', refus_forme: 'refusé : envoi mal formé',
  refus_taille: 'refusé : trop long', refus_champ: 'refusé : champ non demandé', refus_valeur: 'refusé : valeur non valide', commentaire: 'commentaire refusé', champ: 'champ refusé' };
const ETATS: Record<string, string> = { demande: 'Demandé', recu: 'Reçu du propriétaire', rempli_agence: 'Rempli par l’agence', propose: 'Valeur proposée par le propriétaire',
  refuse: 'Valeur proposée refusée', retire: 'Retiré de la demande' };
const quand = (iso: string | null): string => (iso === null ? '—' : new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
/**
 * 🔴🔴 (Arno, 05/12/2026) LES CATÉGORIES, de haut en bas, comme le suivi « 20 % à restituer » : des BANDES pleine largeur (teinte, titre gras, pastille du
 * nombre de lignes, flèche pour déplier). « Classées définitivement » réunit les demandes arrêtées et celles classées à la main (motif sur chaque ligne).
 */
export type CategorieSuivi = 'en_attente' | 'retour_partiel' | 'completee' | 'classees';
export const CATEGORIES_SUIVI: readonly { cle: CategorieSuivi; titre: string; statuts: readonly StatutDemande[]; teinte: string }[] = [
  { cle: 'en_attente', titre: 'En attente', statuts: ['en_attente'], teinte: 'preparer' },
  { cle: 'retour_partiel', titre: 'Retour partiel', statuts: ['retour_partiel'], teinte: 'urgence' },
  { cle: 'completee', titre: 'Demande complétée', statuts: ['completee'], teinte: 'attente' },
  { cle: 'classees', titre: 'Classées définitivement', statuts: ['arretee', 'classee'], teinte: 'faites' },
];
/** Une demande a-t-elle une valeur proposée à valider ? une valeur reçue pas encore « Pris en compte » ? PUR. */
export const aValider = (d: Pick<DemandeSuivi, 'champs'>): boolean => d.champs.some((c) => c.etat === 'propose');
export const prisEnCompteEnAttente = (d: Pick<DemandeSuivi, 'champs'>): boolean => d.champs.some((c) => c.etat === 'recu' && c.origine === 'proprietaire' && !c.prisEnCompte);
/** Le motif d'une demande classée définitivement (arrêtée : pourquoi ; classée : le motif saisi). PUR. */
export const motifClassement = (d: Pick<DemandeSuivi, 'statut' | 'motifArret' | 'classementMotif'>): string | null =>
  d.statut === 'classee' ? (d.classementMotif ?? 'classée manuellement') : d.statut === 'arretee' ? (d.classementMotif ?? (d.motifArret !== null ? LIBELLE_ARRET[d.motifArret] ?? d.motifArret : 'arrêtée')) : null;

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
  // 🔴 (Arno, 05/12/2026) une lecture toujours FINIE : délai maximal, erreur dite avec « Réessayer », session expirée appelée par son nom
  const { etat, rafraichir, reessayer } = useLectureComplement<Suivi>(`suivi=1&q=${encodeURIComponent(terme)}`);
  const [ouverte, setOuverte] = useState<number | null>(null);
  // les catégories : repliées par défaut ; la ligne du lien du mail ouvre la sienne ; une recherche ouvre celles qui ont un résultat
  const [categoriesOuvertes, setCategoriesOuvertes] = useState<Partial<Record<CategorieSuivi, boolean>>>({});
  const [demandeDuLien, setDemandeDuLien] = useState<number | null>(null);
  useEffect(() => {
    const d = Number(new URLSearchParams(window.location.search).get('demande'));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la ligne du lien du mail, une fois
    if (Number.isInteger(d) && d > 0) { setOuverte(d); setDemandeDuLien(d); }
  }, []);
  const suivi = etat.etat === 'ok' ? etat.data : null;
  const categorieDe = (d: DemandeSuivi): CategorieSuivi => CATEGORIES_SUIVI.find((c) => c.statuts.includes(d.statut))?.cle ?? 'classees';
  const estOuverte = (c: CategorieSuivi, lignes: readonly DemandeSuivi[]): boolean => categoriesOuvertes[c]
    ?? ((terme !== '' && lignes.length > 0) || (demandeDuLien !== null && lignes.some((d) => d.id === demandeDuLien)));
  return (
    <div className="loc-page loc-ample" data-suivi-complements>
      <style>{CSS_LOCATION_ECRANS + CSS_VINGT_POURCENT + CSS_CHAMPS_COMPLEMENT + CSS_CHAMP_ADRESSE + CSS_SUIVI_COMPLEMENTS + CSS_COMMENTAIRES_PROPRIETAIRE}</style>
      <EnTeteLocation titre="Compléments propriétaires"
        sous="Les demandes de compléments envoyées aux propriétaires : ce qui a été demandé, reçu, relancé ; compléter, relancer, arrêter ou classer." />
      {/* le total, sous le titre de la page */}
      {suivi !== null && suivi.disponible && <p className="cpls-total" data-cpls-compteur="total">Sollicités au total : <strong>{suivi.compteurs.total}</strong></p>}
      {etat.etat === 'charge' && <p className="vgp-aide">Chargement…</p>}
      {etat.etat === 'erreur' && (
        <div className="cpls-erreur" role="alert" data-cpls-erreur={etat.session ? 'session' : 'lecture'}>
          <p>{etat.message}</p>
          {etat.session
            ? <a className="svv-btn svv-btn-primary gst-btn" href={`/admin/login?retour=${encodeURIComponent('/admin/location/complements')}`} data-cpls-reconnecter>Se reconnecter</a>
            : <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={reessayer} data-cpls-reessayer>Réessayer</button>}
        </div>
      )}
      {suivi !== null && !suivi.disponible && <p className="vgp-aide">Le suivi sera disponible après la mise à jour de la base (migration 553).</p>}
      {suivi !== null && suivi.disponible && (
        <>
          <div className="vgp-recherche" role="search">
            <input value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Chercher un propriétaire, un bien, une adresse, un e-mail" aria-label="Rechercher"
              autoComplete="off" data-cpls-recherche />
            {texte !== '' && <button type="button" className="vgp-recherche-effacer" onClick={() => setTexte('')} aria-label="Effacer la recherche">×</button>}
          </div>
          {terme !== '' && suivi.demandes.length === 0 && <p className="vgp-aucun-resultat">Aucune demande pour cette recherche.</p>}
          <div className="cpls-categories" data-cpls-compteurs>
            {CATEGORIES_SUIVI.map((c) => {
              const lignes = suivi.demandes.filter((d) => categorieDe(d) === c.cle);
              const nValider = lignes.filter(aValider).length;
              const nPris = lignes.filter(prisEnCompteEnAttente).length;
              return (
                <BlocCategorieSuivi key={c.cle} classes={`cpls-cat cpls-cat--${c.cle} vgp-teinte vgp-teinte--${c.teinte}`} titre={c.titre} compteur={lignes.length}
                  ton={c.cle === 'retour_partiel' && lignes.length > 0 ? 'rouge' : null} ouvert={estOuverte(c.cle, lignes)}
                  onBasculer={(o) => setCategoriesOuvertes((x) => (x[c.cle] === o ? x : { ...x, [c.cle]: o }))}
                  donnees={{ 'data-cpls-categorie': c.cle, 'data-cpls-nombre': lignes.length }}
                  enTete={(nValider > 0 || nPris > 0) && (
                    <span className="vgp-capsules" data-cpls-badges>
                      {nValider > 0 && <span className="vgp-capsule vgp-capsule--rouge" data-cpls-badge="a_valider">Valeurs proposées à valider · {nValider}</span>}
                      {nPris > 0 && <span className="vgp-capsule vgp-capsule--rouge" data-cpls-badge="pris_en_compte">Pris en compte en attente · {nPris}</span>}
                    </span>
                  )}>
                  {lignes.length === 0 ? <p className="loc-muet" data-cpls-categorie-vide>Aucune demande.</p> : (
                    <ul className="vgp-liste" data-cpls-liste>
                      {lignes.map((d) => {
                        const motif = motifClassement(d);
                        return (
                          <CarteLigneSuivi key={d.id} classes={`cpls-ligne cpls-ligne--${d.statut}`} donnees={{ 'data-cpls-demande': d.id }} ouvert={ouverte === d.id}
                            onBasculer={() => setOuverte((x) => (x === d.id ? null : d.id))} detailId={`cpls-detail-${d.id}`}
                            gauche={<><span className="vgp-nom">{d.proprietaire}</span><span className="vgp-ligne-adresse">{d.adresse ?? 'Fiche du propriétaire'} · {d.email}</span>
                              {motif !== null && <span className="cpls-motif" data-cpls-motif>{LIBELLE_STATUT[d.statut]} — {motif}</span>}</>}
                            droite={<span className="cpls-badges-ligne">
                              {aValider(d) && <span className="vgp-capsule vgp-capsule--rouge" data-cpls-badge-ligne="a_valider">Valeurs proposées à valider</span>}
                              {prisEnCompteEnAttente(d) && <span className="vgp-capsule vgp-capsule--rouge" data-cpls-badge-ligne="pris_en_compte">Pris en compte en attente</span>}
                              <span className={`cpls-statut cpls-statut--${d.statut}`} data-cpls-statut>{LIBELLE_STATUT[d.statut]}</span></span>}
                            detail={ouverte === d.id ? <Detail d={d} onChange={rafraichir} /> : null} />
                        );
                      })}
                    </ul>
                  )}
                </BlocCategorieSuivi>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/* ══ 🔴🔴 (Arno, 05/12/2026) LA LIGNE DÉPLIÉE, NOUVELLE PRÉSENTATION ═══════════════════════════════════════════════════════════════════════════
   En-tête contrasté ; une BARRE D'ACTIONS en haut (toutes les actions d'avant : relancer, arrêter, classer, rubriques demandées, rythme, historique,
   et « Tout prendre en compte ») ; un TABLEAU DE SYNTHÈSE par nature de bloc, chacune sa carte teintée (intitulé | état | valeur) ; la saisie par
   l'agence s'ouvre sur place (« Compléter ») ; le commentaire du propriétaire dans son encadré. Une valeur du propriétaire est en ROUGE (icône ✉ et
   mention datée) jusqu'au « Pris en compte » ; ensuite couleur normale, mention discrète « Propriétaire ». */
export const NATURES: readonly { cle: string; titre: string; blocs: readonly string[]; icone: string }[] = [
  { cle: 'coordonnees', titre: 'Coordonnées du propriétaire', blocs: ['identite'], icone: 'M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 7c0-3 2.7-5 6-5s6 2 6 5' },
  { cle: 'bien', titre: 'Le bien', blocs: ['situation', 'bien'], icone: 'M3 9.5 10 4l7 5.5V17H3Z M8 17v-4h4v4' },
  { cle: 'copropriete', titre: 'Copropriété', blocs: ['copropriete'], icone: 'M4 17V5h7v12 M11 9h5v8 M6 8h2 M6 11h2 M6 14h2 M13 12h1' },
  // 🔴 (Arno, 05/12/2026) les annexes : chacune sous son intitulé rouge (« Annexe — Parking »…)
  { cle: 'annexes', titre: 'Annexes', blocs: ['annexe'], icone: 'M4 8h12v9H4Z M7 8V5h6v3' },
  { cle: 'caracteristiques', titre: 'Caractéristiques', blocs: ['caracteristiques'], icone: 'M5 5h10 M5 10h10 M5 15h6' },
];
/** Le sous-titre d'une rubrique dans sa carte : son annexe, ou sa rangée (DPE, PNO) ; sinon rien. PUR. */
export function sousTitre(cle: string, intitules: ReadonlyMap<string, string> = new Map()): { texte: string; annexe: boolean; groupe: string } | null {
  const a = lireCleAnnexe(cle);
  // deux annexes de même sorte : l'intitulé numéroté du regroupement commun (« Annexe — Parking 1 », « … 2 »)
  if (a !== null) return { texte: intitules.get(`annexe_${a.repere}`) ?? intituleAnnexe(a.categorie), annexe: true, groupe: `annexe_${a.repere}` };
  const r = descripteur(cle)?.rangee;
  const t = r === undefined ? null : TITRES_RANGEES[r];
  return t === null || t === undefined ? null : { texte: t, annexe: false, groupe: r! };
}
export type EtatAffiche = 'demande' | 'recu_nouveau' | 'recu_pris' | 'propose' | 'agence' | 'refuse' | 'retire';
/** L'état d'une rubrique tel qu'affiché (pastille, couleur, icône). PUR. */
export function etatAffiche(c: { etat: string; origine: string | null; prisEnCompte: boolean }): EtatAffiche {
  if (c.etat === 'recu') return c.prisEnCompte ? 'recu_pris' : 'recu_nouveau';
  if (c.etat === 'propose') return 'propose';
  if (c.etat === 'rempli_agence') return 'agence';
  if (c.etat === 'refuse') return 'refuse';
  if (c.etat === 'retire') return 'retire';
  return 'demande';
}
export const PASTILLES: Record<EtatAffiche, { mot: string; icone: string }> = {
  demande: { mot: 'Demandé', icone: '○' }, recu_nouveau: { mot: 'Reçu du propriétaire', icone: '✉' }, recu_pris: { mot: 'Reçu du propriétaire', icone: '✉' },
  propose: { mot: 'Proposé — à valider', icone: '✉' }, agence: { mot: 'Complété par l’agence', icone: '✓' }, refuse: { mot: 'Refusé', icone: '✕' }, retire: { mot: 'Retiré', icone: '–' },
};
const jour = (iso: string | null): string => (iso === null ? '' : new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' }));
const Icone = ({ d }: { d: string }) => <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

function Detail({ d, onChange }: { d: DemandeSuivi; onChange: () => void }) {
  const ouverte = d.statut === 'en_attente' || d.statut === 'retour_partiel';
  const [motif, setMotif] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [saisies, setSaisies] = useState<Record<string, Record<string, string>>>({});
  const [enSaisie, setEnSaisie] = useState<string | null>(null);
  const [fenetre, setFenetre] = useState<'arreter' | 'classer' | null>(null);
  const [panneau, setPanneau] = useState<'rubriques' | 'rythme' | 'historique' | null>(null);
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
    if (m === null) { setFenetre(null); setEnSaisie(null); onChange(); }
  };
  const cles = [...new Set([...d.champs.map((c) => c.cle), ...d.champsDemandes])].filter((c) => estEnvoyable(c));
  const nouvelles = d.champs.filter((c) => etatAffiche(c) === 'recu_nouveau').length;
  const basculer = (p: 'rubriques' | 'rythme' | 'historique'): void => setPanneau((x) => (x === p ? null : p));
  return (
    <div className="cpls-detail" data-cpls-detail={d.id}>
      <dl className="cpls-entete">
        <div><dt>État</dt><dd>{LIBELLE_STATUT[d.statut]}{d.statut === 'arretee' && d.motifArret !== null ? ` (${LIBELLE_ARRET[d.motifArret] ?? d.motifArret})` : ''}
          {(d.statut === 'classee' || d.statut === 'arretee') && d.classementMotif !== null ? ` — ${d.classementMotif}` : ''}</dd></div>
        <div><dt>Demandée</dt><dd>le {quand(d.creeLe)} par {d.creePar}</dd></div>
        <div><dt>Relances</dt><dd>{d.relancesFaites} envoyée{d.relancesFaites > 1 ? 's' : ''} / {d.relancesMax ?? 'sans limite'} · {RYTHMES_LIBELLES.find(([v]) => v === d.rythmeJours)?.[1].toLowerCase()}
          {d.relancesActives && d.prochaineRelanceLe !== null ? ` · prochaine le ${quand(d.prochaineRelanceLe)}` : ' · relances automatiques arrêtées'}</dd></div>
        {d.lotId !== null && <div><dt>Bien</dt><dd><a href={`/admin/location/bien/${d.lotId}`}>Ouvrir la fiche du bien</a></dd></div>}
      </dl>

      <div className="cpls-barre" role="toolbar" aria-label="Actions de la demande" data-cpls-barre>
        {ouverte && <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours} onClick={() => void agir({ action: 'relancer' })} data-cpls-relancer>Relancer maintenant</button>}
        {nouvelles > 0 && <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => void agir({ action: 'pris-en-compte' })} data-cpls-tout-pris>Tout prendre en compte ({nouvelles})</button>}
        {ouverte && <button type="button" className="svv-btn svv-btn-outline gst-btn" aria-pressed={panneau === 'rubriques'} onClick={() => basculer('rubriques')} data-cpls-ouvrir-rubriques>Rubriques demandées</button>}
        {ouverte && <button type="button" className="svv-btn svv-btn-outline gst-btn" aria-pressed={panneau === 'rythme'} onClick={() => basculer('rythme')} data-cpls-ouvrir-rythme>Rythme</button>}
        <button type="button" className="svv-btn svv-btn-outline gst-btn" aria-pressed={panneau === 'historique'} onClick={() => basculer('historique')} data-cpls-ouvrir-historique>Historique</button>
        {ouverte && <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => setFenetre('arreter')} data-cpls-arreter>Arrêter les relances</button>}
        {d.statut !== 'classee' && <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => setFenetre('classer')} data-cpls-classer>Classer manuellement</button>}
      </div>
      {motif !== null && <p className="cp-refus" role="alert" data-cpls-refus>{motif}</p>}

      {panneau === 'rubriques' && ouverte && (
        <fieldset className="cpls-panneau cpls-cases" data-cpls-champs-demandes>
          <legend>Rubriques demandées pour les prochaines relances</legend>
          {cles.map((c) => (
            <label key={c}><input type="checkbox" checked={demandes.includes(c)} onChange={(e) => setDemandes((x) => (e.target.checked ? [...x, c] : x.filter((y) => y !== c)))} />
              {' '}{libelleComplet(c)}</label>
          ))}
          <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => void agir({ action: 'champs', champs: demandes })} data-cpls-enregistrer-champs>
            Enregistrer les informations demandées</button>
        </fieldset>
      )}
      {panneau === 'rythme' && ouverte && (
        <div className="cpls-panneau">
          <div className="cpl-grille cpls-rythme">
            <div className="cpl-champ"><span>Rythme des relances</span>
              <ListeChoix options={RYTHMES_LIBELLES.map(([v, l]) => ({ id: String(v), libelle: l }))} valeur={rythme} vide={null} libelle="Rythme des relances" classe="cpl-liste"
                onChange={setRythme} donnees={{ 'data-cpls-rythme': '' }} /></div>
            <div className="cpl-champ"><span>Nombre de relances</span>
              <ListeChoix options={PLAFONDS.map(([v, l]) => ({ id: v, libelle: l }))} valeur={plafond} vide={null} libelle="Nombre de relances" classe="cpl-liste"
                onChange={setPlafond} donnees={{ 'data-cpls-plafond': '' }} /></div>
          </div>
          <label className="cplm-demander"><input type="checkbox" checked={actives} onChange={(e) => setActives(e.target.checked)} data-cpls-actives /> Relances automatiques</label>
          <div className="vgp-ligne-boutons"><button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours}
            onClick={() => void agir({ action: 'rythme', rythmeJours: Number(rythme), relancesMax: plafond, actives })} data-cpls-enregistrer-rythme>Enregistrer le rythme</button></div>
        </div>
      )}
      {panneau === 'historique' && (
        <ul className="cpls-panneau cpls-historique" data-cpls-historique>
          {d.historique.map((h, i) => (
            <li key={`${h.le}-${i}`}><span className="cpls-quand">{quand(h.le)}</span> — {EVENEMENTS[h.evenement] ?? h.evenement}
              {h.resultat !== null && h.resultat !== 'ok' ? ` (${RESULTATS[h.resultat] ?? h.resultat})` : ''}{h.auteur !== null ? ` · ${h.auteur}` : ''}
              {typeof h.detail?.rang === 'number' ? ` · n° ${h.detail.rang}` : ''}{typeof h.detail?.motif === 'string' ? ` · ${h.detail.motif}` : ''}</li>
          ))}
        </ul>
      )}

      <div className="cpls-natures" data-cpls-synthese>
        {NATURES.map((n) => {
          const parCle = new Map(d.champs.map((c) => [c.cle, c]));
          const intitules = new Map(groupesRubriques(d.champs.map((c) => c.cle)).filter((g) => g.bloc === 'annexe').map((g) => [g.groupe, g.intitule ?? g.titre]));
          const lignes = ordonner(d.champs.filter((c) => n.blocs.includes(descripteur(c.cle)?.bloc ?? '')).map((c) => c.cle)).map((k) => parCle.get(k)!);
          if (lignes.length === 0) return null;
          return (
            <section key={n.cle} className={`cpls-nature cpls-nature--${n.cle}`} data-cpls-nature={n.cle}>
              <h4 className="cpls-nature-titre"><span className="cpls-nature-icone"><Icone d={n.icone} /></span>{n.titre}</h4>
              <table className="cpls-table">
                <thead><tr><th scope="col">Rubrique</th><th scope="col">État</th><th scope="col">Valeur</th></tr></thead>
                <tbody>
                  {lignes.map((c, k) => {
                    const e = etatAffiche(c);
                    // 🔴 (Arno, 05/12/2026) un sous-titre quand le groupe change : une annexe (intitulé ROUGE), la rangée « DPE » ou « Assurance … (PNO) »
                    const st = sousTitre(c.cle, intitules);
                    const nouveauGroupe = st !== null && (k === 0 || sousTitre(lignes[k - 1]!.cle, intitules)?.groupe !== st.groupe);
                    const desc = descripteur(c.cle);
                    const saisie = saisies[c.cle] ?? {};
                    return (
                      <Fragment key={c.cle}>
                      {nouveauGroupe && <tr className={`cpls-sous-titre${st.annexe ? ' cpls-sous-titre--annexe' : ''}`} data-cpls-sous-titre={st.texte}>
                        <th scope="rowgroup" colSpan={3}>{st.annexe && <span aria-hidden="true">◆ </span>}{st.texte}</th></tr>}
                      <tr className={`cpls-ligne-champ cpls-ligne-champ--${e}`} data-cpls-champ={c.cle} data-cpls-etat-affiche={e}>
                        <th scope="row">{desc?.type === 'adresse' && lireCleAnnexe(c.cle) === null && <span className="cpl-intitule-adresse" data-intitule-adresse><span aria-hidden="true">◆ </span>{intituleAdresse(c.cle)}</span>}{c.libelle}</th>
                        <td><span className={`cpls-etat cpls-etat--${e}`} data-cpls-etat><span aria-hidden="true">{PASTILLES[e].icone}</span> {PASTILLES[e].mot}</span></td>
                        <td className="cpls-valeur">
                          {(e === 'recu_nouveau' || e === 'propose') && (
                            <span className="cpls-valeur-proprio" data-cpls-valeur-proprio>
                              <span className="cpls-valeur-texte"><span aria-hidden="true">✉ </span>{c.propose ?? c.valeur ?? '—'}</span>
                              <small className="cpls-fourni">{e === 'propose' ? 'Proposé' : 'Fourni'} par le propriétaire le {jour(c.rempli_le)}{e === 'propose' && c.valeur !== null ? ` · actuellement : ${c.valeur}` : ''}</small>
                            </span>
                          )}
                          {e === 'recu_pris' && <span data-cpls-valeur-pris>{c.propose ?? c.valeur ?? '—'} <small className="cpls-mention-proprio">Propriétaire</small></span>}
                          {e === 'agence' && <span>{c.valeur ?? '—'}</span>}
                          {e === 'refuse' && <span className="cpls-barre-texte">{c.propose ?? '—'}</span>}
                          {(e === 'demande' || e === 'retire') && enSaisie !== c.cle && <span className="cpls-vide">—</span>}
                          <span className="cpls-gestes">
                            {e === 'propose' && <>
                              <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours} onClick={() => void agir({ action: 'accepter', cle: c.cle })} data-cpls-accepter={c.cle}>Accepter</button>
                              <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours} onClick={() => void agir({ action: 'refuser', cle: c.cle })} data-cpls-refuser={c.cle}>Refuser</button></>}
                            {e === 'recu_nouveau' && <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={enCours}
                              onClick={() => void agir({ action: 'pris-en-compte', cle: c.cle })} data-cpls-pris={c.cle}>Pris en compte</button>}
                            {e === 'demande' && enSaisie !== c.cle && desc !== undefined && <button type="button" className="svv-btn svv-btn-outline gst-btn"
                              onClick={() => setEnSaisie(c.cle)} data-cpls-ouvrir-completer={c.cle}>Compléter</button>}
                          </span>
                          {e === 'demande' && enSaisie === c.cle && desc !== undefined && (
                            <div className="cpls-completer" data-cpls-saisie={c.cle}>
                              <ChampComplement d={desc} prefixe={`cpls-${d.id}`} valeurs={saisie} onChange={(nom, v) => setSaisies((x) => ({ ...x, [c.cle]: { ...(x[c.cle] ?? {}), [nom]: v } }))} />
                              <span className="cpls-gestes">
                                <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={enCours || !champRempli(desc, saisie)}
                                  onClick={() => void agir({ action: 'completer', cle: c.cle, valeurs: valeursAEnvoyer(saisie) })} data-cpls-completer={c.cle}>Enregistrer</button>
                                <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setEnSaisie(null)} data-cpls-annuler-completer={c.cle}>Annuler</button>
                              </span>
                            </div>
                          )}
                        </td>
                      </tr>
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </section>
          );
        })}
      </div>

      {d.commentaires.length > 0 && (
        <section className="cpls-commentaires" data-cpls-commentaires>
          <h4 className="cpls-nature-titre">Commentaire du propriétaire</h4>
          <CommentairesProprietaire commentaires={d.commentaires} />
        </section>
      )}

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
.cpls-total{margin:0 0 12px;font-size:1.02rem;color:var(--color-svv-ink)}
.cpls-categories{display:flex;flex-direction:column;gap:14px;margin-top:14px}
.cpls-motif{display:block;margin-top:2px;font-size:.88rem;font-weight:700;color:var(--color-svv-muted)}
.cpls-badges-ligne{display:inline-flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:flex-end}
.cpls-sous-titre th{padding:10px 8px 4px;text-align:left;font-weight:800;color:var(--color-svv-ink);border-bottom:1px solid var(--color-svv-line)}
.cpls-table tr.cpls-sous-titre--annexe th{color:var(--color-svv-red)}
.cpls-nature--annexes{--cpls-teinte:var(--color-svv-rose-soft);--cpls-accent:var(--color-svv-red)}
.cpls-erreur{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:12px 14px;border:2px solid var(--color-svv-red);border-radius:12px;background:var(--color-svv-surface)}
.cpls-erreur p{margin:0;font-weight:700;color:var(--color-svv-ink)}
.cpls-erreur .svv-btn{width:auto;min-height:44px;margin:0}
.cpls-compteurs .vgp-capsule{font-size:.85rem;padding:6px 12px;min-height:36px;cursor:pointer}
.cpls-compteurs .vgp-capsule[aria-pressed="true"]{outline:2px solid var(--color-svv-ink);outline-offset:1px}
.cpls-statut{display:inline-block;padding:3px 10px;border-radius:999px;font-size:.8rem;font-weight:800;border:1px solid var(--color-svv-line-strong);white-space:nowrap}
.cpls-statut--retour_partiel,.cpls-statut--arretee{border-color:var(--color-svv-red);color:var(--color-svv-red)}
.cpls-statut--completee{border-color:var(--color-svv-green-ink);color:var(--color-svv-green-ink)}
.cpls-detail{display:flex;flex-direction:column;gap:16px;padding:8px 4px 14px}
.cpls-entete{margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:10px 18px;padding:12px 14px;border-radius:12px;background:var(--color-svv-surface);border:1px solid var(--color-svv-line-strong)}
.cpls-entete dt{font-size:.75rem;font-weight:800;text-transform:uppercase;letter-spacing:.03em;color:var(--color-svv-ink)}
.cpls-entete dd{margin:2px 0 0;font-size:.98rem;color:var(--color-svv-ink)}
.cpls-barre{display:flex;flex-wrap:wrap;gap:8px;padding:10px;border-radius:12px;background:var(--color-svv-field);border:1px solid var(--color-svv-line)}
.cpls-barre .svv-btn{width:auto;min-height:44px;margin:0}
.cpls-barre .svv-btn[aria-pressed="true"]{border-color:var(--color-svv-ink);box-shadow:inset 0 0 0 1px var(--color-svv-ink)}
.cpls-panneau{border:1px solid var(--color-svv-line-strong);border-radius:12px;padding:12px 14px;background:var(--color-svv-surface);margin:0}
.cpls-natures{display:flex;flex-direction:column;gap:16px}
.cpls-nature{--cpls-teinte:var(--color-svv-field);--cpls-accent:var(--color-svv-line-strong);border:2px solid var(--cpls-accent);border-radius:16px;padding:14px 16px 10px;background:var(--cpls-teinte);box-shadow:0 6px 18px -10px color-mix(in srgb, var(--color-svv-ink) 45%, transparent)}
.cpls-nature--coordonnees{--cpls-teinte:var(--color-svv-blue-soft);--cpls-accent:var(--color-svv-blue)}
.cpls-nature--bien{--cpls-teinte:var(--color-svv-sarcelle-soft);--cpls-accent:var(--color-svv-sarcelle)}
.cpls-nature--copropriete{--cpls-teinte:var(--color-svv-violet-soft);--cpls-accent:var(--color-svv-violet)}
.cpls-nature--caracteristiques{--cpls-teinte:var(--color-svv-amber-soft);--cpls-accent:var(--color-svv-amber)}
.cpls-nature-titre{display:flex;align-items:center;gap:10px;margin:0 0 10px;font-size:1.05rem;font-weight:800;color:var(--color-svv-ink)}
.cpls-nature-icone{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:999px;background:var(--color-svv-surface);color:var(--cpls-accent);border:2px solid var(--cpls-accent)}
.cpls-table{width:100%;border-collapse:separate;border-spacing:0;background:var(--color-svv-surface);border-radius:12px;overflow:hidden;border:1px solid var(--color-svv-line)}
.cpls-table th,.cpls-table td{text-align:left;vertical-align:top;padding:10px 12px;border-top:1px solid var(--color-svv-line);font-size:.95rem;color:var(--color-svv-ink)}
.cpls-table thead th{border-top:0;font-size:.75rem;text-transform:uppercase;letter-spacing:.03em;color:var(--color-svv-muted);font-weight:800}
.cpls-table tbody th{font-weight:700;width:30%}
.cpls-etat{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:.8rem;font-weight:800;white-space:nowrap;border:1px solid}
.cpls-etat--demande,.cpls-etat--retire{background:var(--color-svv-field);border-color:var(--color-svv-line-strong);color:var(--color-svv-muted)}
.cpls-etat--recu_nouveau,.cpls-etat--propose{background:var(--color-svv-red-soft);border-color:var(--color-svv-red);color:var(--color-svv-red)}
.cpls-etat--recu_pris{background:var(--color-svv-surface);border-color:var(--color-svv-line-strong);color:var(--color-svv-ink)}
.cpls-etat--agence{background:var(--color-svv-green-soft);border-color:var(--color-svv-green-ink);color:var(--color-svv-green-ink)}
.cpls-etat--refuse{background:var(--color-svv-field);border-color:var(--color-svv-line-strong);color:var(--color-svv-muted);text-decoration:line-through}
.cpls-valeur{display:flex;flex-direction:column;gap:6px}
.cpls-valeur-proprio{display:flex;flex-direction:column;gap:2px;padding-left:10px;border-left:4px double var(--color-svv-red)}
.cpls-valeur-texte{color:var(--color-svv-red);font-weight:800}
.cpls-fourni{color:var(--color-svv-red);font-size:.8rem;font-weight:600}
.cpls-mention-proprio{font-size:.72rem;font-weight:700;color:var(--color-svv-muted);border:1px solid var(--color-svv-line-strong);border-radius:999px;padding:0 6px;margin-left:4px}
.cpls-barre-texte{text-decoration:line-through;color:var(--color-svv-muted)}
.cpls-vide{color:var(--color-svv-muted)}
.cpls-gestes{display:inline-flex;flex-wrap:wrap;gap:6px}
.cpls-gestes .svv-btn{width:auto;min-height:40px;margin:0;padding:0 12px}
.cpls-completer{display:flex;flex-direction:column;gap:8px}
.cpls-commentaires{border:2px solid var(--color-svv-green-ink);border-radius:16px;padding:14px 16px;background:var(--color-svv-green-soft);box-shadow:0 6px 18px -10px color-mix(in srgb, var(--color-svv-ink) 45%, transparent)}
.cpls-historique{list-style:none;display:flex;flex-direction:column;gap:6px}
.cpls-quand{color:var(--color-svv-muted);font-size:.9rem}
.cpls-cases{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center}
.cpls-cases label{display:inline-flex;align-items:center;gap:6px;min-height:40px}
.cpl-champ .lch-champ.cpl-liste{min-height:52px;font-size:1.02rem;border-radius:14px;border:2px solid var(--color-svv-line);padding:0 14px}
.cplm-demander{display:inline-flex;align-items:center;gap:10px;min-height:44px;font-weight:700;cursor:pointer}
.cplm-demander input{width:22px;height:22px;accent-color:var(--color-svv-red)}
@media (max-width:640px){
  .cpls-table thead{display:none}
  .cpls-table tr{display:flex;flex-direction:column;border-top:1px solid var(--color-svv-line)}
  .cpls-table th,.cpls-table td{border-top:0;width:auto}
  .cpls-table tbody th{width:auto}
}
`;
