'use client';

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  basculerToutParDefaut, basculerUne, caseCochee, casesCochees, demandablesDe, groupesSelecteur, libelleCompteur, morceauxInfo, MOT_FICHE_COMPLETE, MOT_TOUT_DECOCHER,
  MOT_TOUT_DEMANDER, MOTIF_SANS_EMAIL, parDefautDe, PLAFOND_DEFAUT, raisonPasEnvoi, RYTHME_DEFAUT, toutCoche, type ProprietaireSelecteur, type SelecteurDuLot,
} from '../../../../lib/location/complement/selecteur';
import { CIVILITES_CHOIX, CSS_CHAMPS_COMPLEMENT } from '../../../../lib/location/complement/style';
import { ICONE_COMPLEMENTAIRE } from '../../../../lib/location/complement/catalogue';
import { useVerrouDefilement } from '../_composants/verrouDefilement';
import { ListeChoix } from './ListeChoix';
import { CSS_MODALE_COMPLEMENT, PLAFONDS, RYTHMES_LIBELLES } from './ModaleComplement';
import { CSS_AGO_CONNUES, EnteteAgoConnues } from './EnteteAgoConnues';
// 🔴🔴 (Arno, 17/12/2026) une clé par clic, et la reprise automatique quand le serveur n'est pas atteint (même clé : jamais deux demandes, jamais deux mails)
import { nouvelleCleGeste } from '../../../../lib/gestion/gesteIdempotent';
import { MOTIF_ARRET_REPRISE, requeteAvecReprise } from '../../../../lib/gestion/gesteReprise';
import { ENTETES_CONFIRMATION_REPRISE } from '../../../../lib/location/confirmationEnregistrement';
import { GesteNonAboutiLigne, LigneAttenteGeste, useGesteAvecReprise, type AvecReprise } from './GesteAvecReprise';

/**
 * ══ 🔴🔴 « COMPLÉMENT PROPRIÉTAIRE » À TOUT MOMENT — LA FENÊTRE ET SON SÉLECTEUR (Arno, 14/12/2026) ═════════════════════════════════════════════════
 *
 * ARNO : « je voudrais que cette fonctionnalité soit déclenchable à n'importe quel moment. […] demander spécifiquement pour ce bien les informations qui
 * nous manquent. […] Par défaut aucune information n'est cochée ; il faut cocher manuellement. Mais il faut aussi un bouton en haut du formulaire
 * "Demander toutes les informations" qui coche tout d'un seul clic. »
 *
 *   · la liste de TOUT ce qui manque au bien et au destinataire (lecture `?selecteur=1&lot=`, même calcul que la création), regroupée comme la fiche ;
 *     une case par information, rien de coché ; ce qui ne se demande jamais au propriétaire reste visible, « À compléter par l'agence », sans case ;
 *   · en haut, « Demander toutes les informations » (un second clic : « Tout décocher ») et le compteur « N informations demandées » ;
 *   · le destinataire : UN propriétaire (plusieurs : on le choisit d'abord) ; plusieurs e-mails : la liste, le principal présélectionné ; aucun : dit,
 *     envoi impossible ; sans civilité : à choisir (le mail le salue par son nom) ;
 *   · le rythme des relances, prérempli (tous les 2 jours, 5 relances au maximum) ; un message personnel facultatif ;
 *   · « Envoyer la demande au propriétaire » : la création existante (`creer`, un seul mécanisme), qui envoie le mail et crée la ligne « En attente ».
 * La modale de fin de « Nouveau bien » ne change pas.
 */
export type OrigineSelecteur = 'fiche_bien' | 'ecran_complements';
export interface DemandeEnvoyee { demandeId: number; email: string; champs: string[]; copie: boolean; copieA: string | null }
type Lecture = { etat: 'charge' } | { etat: 'erreur'; message: string } | { etat: 'ok'; data: SelecteurDuLot };

const nomDe = (p: Pick<ProprietaireSelecteur, 'prenom' | 'nom'>): string => [p.prenom, p.nom].filter((x) => (x ?? '').trim() !== '').join(' ');
const motLecture = (status: number): string => (status === 401 ? 'Votre session a expiré : reconnectez-vous, puis rouvrez cette fenêtre.'
  : status === 403 ? 'Le droit « Location » est nécessaire pour demander un complément au propriétaire.' : 'Lecture impossible : réessayez dans un instant.');

/** Le CADRE commun des fenêtres « Complément propriétaire » : voile, fenêtre, titre, corps qui défile, pied (boutons). Échap ferme. */
export function CadreComplement({ titre, sousTitre = null, onFermer, pied, children, repere }: {
  titre: string; sousTitre?: string | null; onFermer: () => void; pied: ReactNode; children: ReactNode; repere: string;
}) {
  useVerrouDefilement();
  const idTitre = useId();
  const fermer = useRef(onFermer);
  useEffect(() => { fermer.current = onFermer; }, [onFermer]);
  useEffect(() => {
    // Échap ferme la fenêtre, sauf quand une liste de choix est ouverte (Échap ne ferme qu'elle)
    const touche = (e: KeyboardEvent): void => { if (e.key === 'Escape' && document.querySelector('[data-liste-choix]') === null) { e.stopImmediatePropagation(); fermer.current(); } };
    window.addEventListener('keydown', touche, true);
    return () => window.removeEventListener('keydown', touche, true);
  }, []);
  const contenu = (
    <div className="cplm-voile" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <style>{CSS_CHAMPS_COMPLEMENT + CSS_MODALE_COMPLEMENT + CSS_SELECTEUR_COMPLEMENT + CSS_AGO_CONNUES}</style>
      <div className="cplm csel" role="dialog" aria-modal="true" aria-labelledby={idTitre} data-fenetre-complement={repere}>
        <h2 id={idTitre} className="cplm-titre">{titre}</h2>
        {sousTitre !== null && sousTitre !== '' && <p className="csel-sous-titre" data-csel-bien>{sousTitre}</p>}
        <div className="cplm-corps">{children}</div>
        <div className="cplm-boutons">{pied}</div>
      </div>
    </div>
  );
  return typeof document === 'undefined' ? contenu : createPortal(contenu, document.querySelector('.svv-adm-root') ?? document.body);
}

/** La fenêtre « Complément propriétaire » d'UN bien : la lecture, le choix du destinataire, la liste, l'envoi. */
export function SelecteurComplement({ lotId, proprietaireId = null, origine, onFermer, onEnvoye, avant = null }: {
  lotId: number;
  /** le destinataire déjà choisi (écran Compléments : le propriétaire cherché) ; absent : un seul propriétaire, ou à choisir */
  proprietaireId?: number | null;
  origine: OrigineSelecteur;
  onFermer: () => void;
  onEnvoye?: (r: DemandeEnvoyee) => void;
  /** ce qui précède la liste (écran Compléments : le propriétaire et le bien choisis, « Changer ») */
  avant?: ReactNode;
}) {
  const [lu, setLu] = useState<Lecture>({ etat: 'charge' });
  useEffect(() => {
    let vivant = true;
    fetch(`/api/admin/location/complement?selecteur=1&lot=${lotId}`, { cache: 'no-store' })
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as { etat?: string; data?: SelecteurDuLot; motif?: string; message?: string } | null;
        if (!vivant) return;
        if (r.ok && j?.etat === 'ok' && j.data !== undefined) setLu({ etat: 'ok', data: j.data });
        else setLu({ etat: 'erreur', message: j?.motif ?? j?.message ?? motLecture(r.status) });
      })
      .catch(() => { if (vivant) setLu({ etat: 'erreur', message: 'Le serveur n’a pas répondu : réessayez dans un instant.' }); });
    return () => { vivant = false; };
  }, [lotId]);
  const data = lu.etat === 'ok' ? lu.data : null;

  // LE DESTINATAIRE : un seul propriétaire → lui ; celui choisi avant (écran Compléments), s'il est bien l'un d'eux ; sinon, à choisir d'abord
  const [choixDest, setChoixDest] = useState<number | null>(proprietaireId);
  const dest: ProprietaireSelecteur | null = data === null ? null
    : data.proprietaires.length === 1 ? data.proprietaires[0]! : data.proprietaires.find((p) => p.id === choixDest) ?? null;
  const groupes = useMemo(() => (data === null || dest === null ? [] : groupesSelecteur({ manquesProprietaire: dest.manques, manquesBien: data.manquesBien,
    famille: data.lot.famille, nomProprietaire: nomDe(dest), proposees: data.proposees ?? [] })), [data, dest]);
  const demandables = useMemo(() => demandablesDe(groupes), [groupes]);
  // 🔴🔴 (Arno, 14/12/2026) ce que « Demander toutes les informations » coche : ce qui MANQUE (jamais une AGO seulement proposée)
  const parDefaut = useMemo(() => parDefautDe(groupes), [groupes]);
  const [cochees, setCochees] = useState<string[]>([]);
  const [emailChoisi, setEmailChoisi] = useState<string | null>(null);
  const [civilite, setCivilite] = useState<string | null>(null);
  const [rythme, setRythme] = useState(String(RYTHME_DEFAUT));
  const [plafond, setPlafond] = useState(PLAFOND_DEFAUT);
  const [message, setMessage] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [envoyee, setEnvoyee] = useState<DemandeEnvoyee | null>(null);
  const email = dest === null ? '' : emailChoisi !== null && dest.emails.includes(emailChoisi) ? emailChoisi : (dest.emails[0] ?? '');
  const complete = dest !== null && groupes.length === 0;
  const raison = data === null ? null : raisonPasEnvoi({ disponible: data.disponible, motifIndisponible: data.motifIndisponible, destinataire: dest,
    civiliteChoisie: civilite, cochees, nbDemandables: demandables.length });
  const tout = toutCoche(cochees, parDefaut);
  // 🔴 (14/12/2026) plus rien ne manque, mais une information se propose (l'AGO) : la fiche est complète, et le dit
  const rienNeManque = dest !== null && parDefaut.length === 0 && demandables.length > 0;

  /** un autre destinataire : SES champs d'identité ; rien n'est coché, son adresse principale, sa civilité à choisir s'il le faut */
  const choisirDest = (id: number): void => { setChoixDest(id); setCochees([]); setEmailChoisi(null); setCivilite(null); setRefus(null); };

  /**
   * ══ 🔴🔴 (Arno, 17/12/2026) UNE CLÉ PAR CLIC, ET LA REPRISE SI LE SERVEUR N'EST PAS ATTEINT ═══════════════════════════════════════════════════
   * « Envoyer la demande au propriétaire » fabrique une clé NEUVE et la met dans la requête ; tant que le serveur n'est pas atteint (réseau coupé,
   * redémarrage), le MÊME corps repart (5 s, 15 s, 30 s, puis 30 s, pendant 10 min) et la fenêtre dit « Envoi en attente — il partira automatiquement »
   * avec « Réessayer maintenant » et « Arrêter ». Le serveur ne crée JAMAIS deux demandes ni deux mails pour la même clé (573) : une tentative dont la
   * réponse s'est perdue rend, à la suivante, la réponse de la première. Dix minutes sans serveur : on le dit, l'administrateur est prévenu, et
   * « Réessayer maintenant » reprend la MÊME clé (`cleExistante`). Un nouveau clic sur le bouton = une nouvelle clé.
   */
  const g = useGesteAvecReprise();
  const envoyer = async (cleExistante: string | null = null): Promise<void> => {
    if (data === null || dest === null || raison !== null || enCours) return;
    setEnCours(true); setRefus(null);
    const cle = cleExistante ?? nouvelleCleGeste('complement-creer');
    const body = JSON.stringify({ action: 'creer', cleIdempotence: cle, lotId, destinataire: { id: dest.id }, email, champs: cochees, rythmeJours: Number(rythme),
      relancesMax: plafond === 'sans_limite' ? null : Number(plafond), message, civilite: dest.civiliteConnue ? null : civilite, origine });
    try {
      const i = await g.executer<AvecReprise & { res?: Response; d?: unknown }>({ cle, libelle: `Demande de complément à ${nomDe(dest)}` }, async (reprise) => {
        // l'hôte des confirmations garde ses fenêtres (succès, refus) mais se tait sur une COUPURE : c'est la ligne « en attente » qui la dit (`reprise`)
        const x = await requeteAvecReprise(() => fetch('/api/admin/location/complement', { method: 'POST', headers: { ...ENTETES_CONFIRMATION_REPRISE }, body }), reprise);
        return x.issue === 'reponse' ? { essais: x.essais, res: x.res, d: x.d } : { reprise: x.issue, essais: x.essais };
      });
      if (i.reprise === 'limite') return; // la ligne « non abouti » le dit, avec « Réessayer maintenant » (même clé)
      if (i.reprise === 'arret') { setRefus(MOTIF_ARRET_REPRISE); return; }
      const r = i.res as Response;
      const j = (typeof i.d === 'object' ? i.d : null) as { etat?: string; data?: { demandeId: number; email: string; champs: string[]; copie: boolean; copieA: string | null };
        motif?: string; message?: string; demandeId?: number } | null;
      if (j?.etat === 'ok' && j.data !== undefined) {
        const e: DemandeEnvoyee = { demandeId: j.data.demandeId, email: j.data.email, champs: j.data.champs, copie: j.data.copie, copieA: j.data.copieA };
        setEnvoyee(e); onEnvoye?.(e);
      } else if (j?.etat === 'echec_mail') {
        setRefus(`La demande n° ${j.demandeId ?? '?'} est créée, mais le mail n’est pas parti : ${j.motif ?? 'refus du serveur de messagerie'}. Elle est rangée dans « Classées définitivement » (mail en erreur).`);
      } else setRefus(j?.motif ?? j?.message ?? (r.ok ? 'Refusé : rien n’est envoyé.' : motLecture(r.status)));
    } catch { setRefus('Le serveur n’a pas répondu : rien n’est envoyé.'); }
    finally { setEnCours(false); }
  };

  if (envoyee !== null) {
    return (
      <CadreComplement titre="Demande envoyée" sousTitre={data?.lot.adresse ?? null} onFermer={onFermer} repere="envoyee"
        pied={<>
          <a className="svv-btn svv-btn-outline gst-btn" href={`/admin/location/complements?demande=${envoyee.demandeId}`} data-csel-voir-suivi>Voir dans le suivi</a>
          <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={onFermer} data-csel-fermer>Fermer</button>
        </>}>
        <section className="csel-envoyee" role="status" data-csel-envoyee={envoyee.demandeId}>
          <p>Le mail est parti à <strong>{envoyee.email}</strong>, avec le bouton qui ouvre le formulaire : {libelleCompteur(casesCochees(groupes, envoyee.champs))}.</p>
          <p>La demande est dans le suivi « Compléments propriétaires », catégorie « En attente ».</p>
          {envoyee.copie && envoyee.copieA !== null && <p className="cplm-note">Une copie (lien désactivé) vous a été envoyée ({envoyee.copieA}).</p>}
        </section>
      </CadreComplement>
    );
  }

  return (
    <CadreComplement titre="Complément propriétaire" sousTitre={data?.lot.adresse ?? null} onFermer={onFermer} repere="selecteur"
      pied={<>
        {data !== null && dest !== null && !complete && raison !== null && <p className="cplm-pourquoi" data-csel-pourquoi>{raison}</p>}
        <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={onFermer} data-csel-annuler>{complete ? 'Fermer' : 'Annuler'}</button>
        {!complete && (
          <button type="button" className="svv-btn svv-btn-primary gst-btn" disabled={data === null || raison !== null || enCours} title={raison ?? undefined}
            onClick={() => { void envoyer(); }} data-csel-envoyer>{enCours ? 'Envoi…' : 'Envoyer la demande au propriétaire'}</button>
        )}
      </>}>
      {avant}
      {lu.etat === 'charge' && <p className="cplm-note" data-csel-charge>Chargement…</p>}
      {lu.etat === 'erreur' && <p className="cp-refus" role="alert" data-csel-erreur>{lu.message}</p>}
      {data !== null && (
        <>
          {data.demandesOuvertes.length > 0 && (
            <section className="csel-ouvertes" role="note" data-csel-demandes-ouvertes>
              <p><strong>{data.demandesOuvertes.length === 1 ? 'Une demande est déjà en cours pour ce bien' : `${data.demandesOuvertes.length} demandes sont déjà en cours pour ce bien`}</strong> — rien ne
                l’empêche, mais le propriétaire peut recevoir deux fois la même question :</p>
              <ul>{data.demandesOuvertes.map((o) => (
                <li key={o.id}><a href={`/admin/location/complements?demande=${o.id}`}>Demande n° {o.id}</a> — {o.statut === 'retour_partiel' ? 'retour partiel' : 'en attente'}
                  {' '}depuis le {new Date(o.creeLe).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}{o.destinataire !== '' ? ` (${o.destinataire})` : ''}</li>
              ))}</ul>
            </section>
          )}
          {data.proprietaires.length === 0 && <p className="cp-refus" role="alert" data-csel-sans-proprietaire>Ce bien n’a aucun propriétaire rattaché : il n’y a personne à qui envoyer la demande.</p>}
          {data.proprietaires.length > 1 && (
            <fieldset className="cpl-champ csel-dest" data-csel-destinataires>
              <legend>Envoyer la demande à (un seul propriétaire par demande)</legend>
              <div className="cpl-pilules">
                {data.proprietaires.map((p) => (
                  <label key={p.id}><input type="radio" name={`csel-dest-${lotId}`} checked={dest?.id === p.id} onChange={() => choisirDest(p.id)} data-csel-destinataire={p.id} />
                    <span>{nomDe(p)}</span></label>
                ))}
              </div>
            </fieldset>
          )}
          {dest !== null && complete && (
            <p className="csel-complete" role="status" data-csel-complete>{MOT_FICHE_COMPLETE} : il n’y a rien à demander à {nomDe(dest)}.</p>
          )}
          {dest !== null && !complete && (
            <>
              <div className="csel-barre" data-csel-barre>
                <button type="button" className="svv-btn svv-btn-outline gst-btn" disabled={parDefaut.length === 0} aria-pressed={tout}
                  onClick={() => setCochees((x) => basculerToutParDefaut(x, parDefaut, demandables))} data-csel-tout>{tout ? MOT_TOUT_DECOCHER : MOT_TOUT_DEMANDER}</button>
                <span className="csel-compteur" aria-live="polite" data-csel-compteur>{libelleCompteur(casesCochees(groupes, cochees))}</span>
              </div>
              {rienNeManque && <p className="csel-complete" role="status" data-csel-rien-ne-manque>{MOT_FICHE_COMPLETE} ; ce qui suit se demande à part, quand il le faut.</p>}
              {groupes.map((g) => (
                <section key={g.groupe} className={`cpl-bloc csel-bloc${g.agence === true ? ' csel-bloc--agence' : ''}${g.complementaire === true ? ' cpl-bloc--complementaire' : ''}`}
                  data-csel-groupe={g.groupe}>
                  <h3>{g.intitule !== null ? <span className="cpl-intitule-bloc"><span aria-hidden="true">◆ </span>{g.intitule}</span> : g.titre}</h3>
                  {/* 🔴🔴 (Arno, 14/12/2026) le décompte de charges : HORS FICHE DU BIEN — son badge, son icône (et son fond, son cadre) */}
                  {g.badge !== undefined && (
                    <p className="cpl-badge-complementaire" data-csel-badge-complementaire>
                      <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><path d={ICONE_COMPLEMENTAIRE} fill="none" stroke="currentColor"
                        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>{g.badge}
                    </p>
                  )}
                  {/* 🔴🔴 (Arno, 14/12/2026) le bloc AGO : en tête, les AGO connues de la COPROPRIÉTÉ (saisies sur n'importe lequel de ses biens) */}
                  {g.groupe === 'ago' && data?.ago != null && <EnteteAgoConnues ago={data.ago} />}
                  {/* 🔴🔴 (Arno, 14/12/2026) le bloc de l'agence : sa phrase d'aide sous le titre ; chaque ligne dit pourquoi on ne la demande pas */}
                  {g.aide !== undefined && <p className="csel-aide-agence" data-csel-aide-agence>{g.aide}</p>}
                  {g.sousGroupes.map((s, k) => (
                    <div key={`${g.groupe}-${k}`} className={s.titre !== null ? 'cpl-sous-groupe' : undefined}>
                      {s.titre !== null && <p className="cpl-sous-groupe-titre">{s.titre}</p>}
                      <ul className="csel-infos">
                        {s.infos.map((i) => (
                          <li key={i.cle}>
                            {i.demandable ? (
                              <label className="csel-info">
                                <input type="checkbox" checked={caseCochee(i, cochees)} onChange={() => setCochees((x) => basculerUne(x, i.cles, demandables))} data-csel-info={i.cle} />
                                {/* 🔴 (Arno, 14/12/2026, nuit) la note « sur la fiche : … » sous la case est RETIRÉE : la date figure dans l'en-tête du bloc AGO */}
                                <span>{morceauxInfo(i).map((m, n) => (m.rouge ? <span key={n} className="csel-rouge">{m.texte}</span> : <span key={n}>{m.texte}</span>))}</span>
                              </label>
                            ) : (
                              <span className="csel-info csel-info--agence" data-csel-agence={i.cle}><span>{i.libelle}</span>
                                <small data-csel-pourquoi-agence>{i.pourquoi ?? 'À compléter par l’agence'}</small></span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              ))}
              <section className="cpl-bloc" data-csel-envoi>
                <h3>La demande au propriétaire</h3>
                {dest.emails.length > 1 ? (
                  <div className="cpl-champ"><span>Adresse e-mail (un seul destinataire)</span>
                    <ListeChoix options={dest.emails.map((e) => ({ id: e, libelle: e }))} valeur={email} vide={null} libelle="Adresse e-mail" classe="cpl-liste"
                      onChange={(v) => setEmailChoisi(v)} donnees={{ 'data-csel-email': '' }} />
                  </div>
                ) : dest.emails.length === 1 ? (
                  <p className="cplm-dest" data-csel-email-unique>À : <strong>{nomDe(dest)}</strong> &lt;{dest.emails[0]}&gt;</p>
                ) : (
                  <p className="cp-refus" role="alert" data-csel-sans-email>{MOTIF_SANS_EMAIL}</p>
                )}
                {!dest.civiliteConnue && dest.emails.length > 0 && (
                  <fieldset className="cpl-champ" data-csel-civilite>
                    <legend>Civilité du propriétaire <span className="cplm-oblig">(obligatoire : le mail le salue par son nom ; elle sera enregistrée sur sa fiche)</span></legend>
                    <div className="cpl-pilules">
                      {CIVILITES_CHOIX.map((c) => (
                        <label key={c.valeur}><input type="radio" name={`csel-civilite-${lotId}`} checked={civilite === c.valeur} onChange={() => setCivilite(c.valeur)}
                          data-csel-civilite-choix={c.valeur} /><span>{c.libelle}</span></label>
                      ))}
                    </div>
                  </fieldset>
                )}
                <div className="cpl-grille">
                  <div className="cpl-champ"><span>Rythme des relances</span>
                    <ListeChoix options={RYTHMES_LIBELLES.map(([v, l]) => ({ id: String(v), libelle: l }))} valeur={rythme} vide={null} libelle="Rythme des relances"
                      classe="cpl-liste" onChange={setRythme} donnees={{ 'data-csel-rythme': '' }} />
                  </div>
                  <div className="cpl-champ"><span>Nombre de relances</span>
                    <ListeChoix options={PLAFONDS.map(([v, l]) => ({ id: v, libelle: l }))} valeur={plafond} vide={null} libelle="Nombre de relances"
                      classe="cpl-liste" onChange={setPlafond} donnees={{ 'data-csel-plafond': '' }} />
                  </div>
                </div>
                <label className="cpl-champ">Message personnel (facultatif, ajouté au mail)
                  <textarea maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} data-csel-message />
                </label>
                {cochees.length > 0 && data.copieA !== null && <p className="cplm-note" data-csel-copie>Une copie (lien désactivé) vous sera envoyée ({data.copieA}).</p>}
              </section>
            </>
          )}
          {refus !== null && <p className="cp-refus" role="alert" data-csel-refus>{refus}</p>}
          {/* 🔴🔴 (17/12/2026) le serveur n'a pas été atteint : la reprise court (même clé) ; dix minutes : non abouti, « Réessayer maintenant » (même clé) */}
          {g.attente !== null && <LigneAttenteGeste attente={g.attente} onReessayer={g.reessayer} onArreter={g.arreter} />}
          {g.nonAbouti !== null && <GesteNonAboutiLigne x={g.nonAbouti} onReessayer={() => { const x = g.nonAbouti; if (x !== null) void envoyer(x.cle); }} />}
        </>
      )}
    </CadreComplement>
  );
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme ; cibles tactiles de 44 px ; la barre du haut reste visible pendant le defilement. */
export const CSS_SELECTEUR_COMPLEMENT = `
.csel-sous-titre{flex:0 0 auto;margin:-6px 0 0;padding:0 24px 10px;color:var(--color-svv-muted);font-weight:600;overflow-wrap:anywhere}
.csel-barre{position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;padding:8px 0;background:var(--color-svv-bg)}
.csel-barre .svv-btn{width:auto;min-height:44px;margin:0}
.csel-compteur{font-weight:800;color:var(--color-svv-ink)}
.csel-infos{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:4px 16px}
.csel-info{display:flex;align-items:center;gap:10px;min-height:44px;line-height:1.3;cursor:pointer;color:var(--color-svv-ink)}
.csel-info input{flex:0 0 auto;width:22px;height:22px;margin:0;accent-color:var(--color-svv-red)}
.csel-info--agence{cursor:default;flex-direction:column;align-items:flex-start;gap:2px;color:var(--color-svv-ink)}
.csel-info--agence small{font-weight:400;color:var(--color-svv-muted);line-height:1.35}
.csel-bloc--agence{border-style:dashed}
.csel-bloc.cpl-bloc--complementaire{background:var(--color-svv-complementaire-soft);border:2px solid var(--color-svv-complementaire)}
.csel-aide-agence{margin:0 0 6px;color:var(--color-svv-muted);font-size:.92rem;line-height:1.4}
.csel-rouge{color:var(--color-svv-red);font-weight:700}
.csel-ouvertes,.csel-envoyee{border-radius:14px;padding:12px 16px;border:1px solid var(--color-svv-line);background:var(--color-svv-surface)}
.csel-ouvertes p,.csel-envoyee p{margin:0 0 6px}
.csel-ouvertes ul{margin:0;padding-left:1.2rem;line-height:1.5}
.csel-ouvertes a{color:var(--color-svv-red);font-weight:700}
.csel-complete{margin:0;border-radius:14px;padding:14px 16px;border:2px solid var(--color-svv-green);font-weight:700;color:var(--color-svv-ink);background:var(--color-svv-surface)}
.csel-dest legend{font-weight:700}
.csel-choisi{margin:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px;overflow-wrap:anywhere}
@media (max-width:640px){
  .csel-sous-titre{padding:0 14px 8px}
  .csel-barre .svv-btn{flex:1 1 100%}
}
`;
