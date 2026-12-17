'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { EtatLecture, envoyer, useLecture, type EtatMail, type EtatMailsAvis } from './commun';
// 🔴🔴 (Arno, 17/12/2026, 2e lot) une clé par clic pour « Confirmer » (le préavis et la sortie avec leurs mails) et sa reprise si le serveur n'est pas atteint
import { envoyerGesteMail, LignesGesteReprise, useGesteAvecReprise } from './GesteAvecReprise';
import { BlocsEnvois, CSS_CONFIRMATION_ENVOIS, InfoDestinataires } from './ConfirmationEnvois';
import { CSS_MODALE_ISSUE } from './ModaleIssue';
import { libelleMail, mailInterneSortie, mailsDepuisAvis, type MailParti } from '../../../../lib/location/confirmationEnvois';
import { MENTION_SANS_EMAIL } from '../../../../lib/location/mailsPreavisSortie';
import { AUCUN_MAIL_ENVOYE, AUCUN_MAIL_PREVU, sortDuLogementPreavis, sortDuLogementSortie } from '../../../../lib/location/parcoursPreavisSortie';
import { dateFrPreavis, dateIsoValide, dateMaxPreavis, MOTIF_MAX, verifierPreavis, type DureeMois, type ModePreavis } from '../../../../lib/location/preavis';
import { dateFr, dateMinSortie, verifierSortie, type BailLogement } from '../../../../lib/location/sortieLocataires';
import type { PreavisDuBail } from '../../../../lib/location/preavisRepo';
import type { EditionMail, Retouche, Retouches } from '../../../../lib/location/texteModifiable';
import { CSS_TEXTE_MODIFIABLE, ModifierTexteMail } from './TexteModifiableMail';
import { CarteMailFamille, CSS_FAMILLES_MAILS, RappelFamilles } from './CartesMailsFamilles';
import { familleDuMail } from '../../../../lib/location/famillesMails';

/**
 * ══ 🔴🔴 LOCATION — LE PARCOURS « PRÉAVIS / SORTIE », UNE SEULE PASSE (Arno, 06/11/2026) ═══════════════════════════════════════════════════════
 * Constaté en production : une modale « Modification enregistrée » s'affichait alors que rien n'était enregistré (l'aperçu des mails, une lecture,
 * était annoncé comme une écriture). Le parcours, identique sur l'écran de sortie, l'accueil et la fiche locataire :
 *   ① les locataires sélectionnés sur leurs cartes (aucun d'office) ; ② Préavis ou Sortie ; ③ les dates ; ④ DEUX boutons :
 *      « Enregistrer » (AUCUN mail) et « Enregistrer et envoyer les mails » (picto « i » : les adresses configurées) ;
 *   ⑤ le RÉCAPITULATIF (rien n'est encore enregistré) : locataires, dates, sort du logement, mails qui partiront — « Revenir » garde la saisie ;
 *   ⑥ « Confirmer » : la MÊME fenêtre dit le RÉSULTAT, construit sur la seule réponse du serveur (échec en rouge, adresse comprise) ; un échec
 *      d'enregistrement n'affiche JAMAIS de succès. « Fermer » : l'écran se relit (préavis en bleu, sortis retirés).
 * Les requêtes portent l'en-tête « je confirme moi-même » : jamais deux fenêtres pour un geste.
 */

export interface LocataireParcours { occupationId: number; nom: string; entree: string | null;
  /** Le préavis déjà ouvert (sa date maximale) ; null : aucun. */
  dateMaxPreavis: string | null }

export type Geste = 'preavis' | 'sortie';
/** Ce que l'écran garde une fois la fenêtre fermée (son bandeau de bilan). */
export interface FinParcours { geste: Geste; noms: string[]; phrase: string; avecMails: boolean; mail?: EtatMail; mails?: EtatMailsAvis; adhoc?: EtatMailsAvis; dateMax?: string }

type MailRecap = { sorte: string; objet: string; a: string[]; cc: string[]; texte?: string;
  /** 🔴 Arno (10/11/2026) — un mail à texte modifiable : ses parties (l'éditeur « Modifier le texte »). */
  edition?: EditionMail };
type Fenetre =
  | { etape: 'recap'; avecMails: boolean; mails: MailRecap[] | null; sansEmail: string[]; enGestion: boolean | null; motifMails: string | null; envoi: boolean; refus: string | null;
      /** 🔴 Arno (10/11/2026) — un texte modifié refusé par le serveur (partie protégée, repère retiré) : dit, les mails d'avant restent. */
      refusTexte?: string | null;
      /** 🔴 Arno (06/11/2026, 461) — la copropriété du bien (lue avec l'aperçu) : dite, jamais bloquante ; `undefined` : pas encore lue. */
      copropriete?: boolean | null; lotId?: number }
  | { etape: 'resultat'; avecMails: boolean; mails: MailParti[]; motifGlobal: string | null; fin: FinParcours };

type Duree = '1' | '3' | 'manuelle';
const aujourdhui = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });

export function ParcoursPreavisSortie({ bail, occupationId, locataires, choix, dureeProposee, raison, preavisDisponible, gestion, onFini, libellePreavis, libelleSortie }: {
  bail: BailLogement; occupationId: number;
  /** Les locataires en place (et leur préavis ouvert) ; `choix` : ceux sélectionnés sur les cartes. */
  locataires: readonly LocataireParcours[]; choix: readonly number[];
  /** 🔴 Arno (21/11/2026) — la durée proposée, PRÉSÉLECTIONNÉE dès qu'elle est connue ; `null` (pas encore lue) : rien de présélectionné. */
  dureeProposee: DureeMois | null; raison: string; preavisDisponible: boolean;
  /** Le droit « Gestion » : la sortie officielle lui est réservée (le serveur le revérifie). */
  gestion: boolean;
  /** La fenêtre fermée après un enregistrement réussi : l'écran se relit. */
  onFini: (f: FinParcours) => void;
  libellePreavis: string; libelleSortie: string;
}) {
  const id = useId();
  const jour = aujourdhui();
  const [geste, setGeste] = useState<Geste | null>(null);
  const [recuLe, setRecuLe] = useState('');
  // 🔴 Arno (21/11/2026) — la durée PRÉSÉLECTIONNÉE est la durée proposée dès qu'elle est connue (elle arrive après le premier rendu) ;
  // un choix de l'utilisateur la remplace ; sans durée proposée, rien n'est présélectionné et le choix reste obligatoire.
  const [dureeChoisie, setDureeChoisie] = useState<Duree | null>(null);
  const duree: Duree | null = dureeChoisie ?? (dureeProposee === null ? null : String(dureeProposee) as Duree);
  const [dateManuelle, setDateManuelle] = useState('');
  const [motif, setMotif] = useState('');
  const [dateSortie, setDateSortie] = useState('');
  const [tente, setTente] = useState(false);
  const [fenetre, setFenetre] = useState<Fenetre | null>(null);
  /* 🔴🔴 (17/12/2026) « Confirmer » fabrique une clé neuve ; le même corps repart tant que le serveur n'est pas atteint (la fenêtre le dit) ; dix minutes :
     « non abouti », « Réessayer maintenant » reprend la MÊME clé — jamais deux préavis, deux sorties ni deux séries de mails (573) */
  const g = useGesteAvecReprise();
  /** 🔴 Arno (10/11/2026) — le texte modifié dans le récapitulatif, par sorte de mail ; vidé à chaque nouveau récapitulatif. */
  const [retouches, setRetouches] = useState<Retouches>({});
  const choisis = locataires.filter((l) => choix.includes(l.occupationId));
  const concernes = geste === 'preavis' ? choisis.filter((l) => l.dateMaxPreavis === null) : choisis;
  const mode: ModePreavis | null = duree === null ? null : duree === 'manuelle' ? { mode: 'date_manuelle', dateMax: dateManuelle } : { mode: 'mois', duree: Number(duree) as DureeMois };
  const dateMax = mode !== null && dateIsoValide(recuLe) && (mode.mode === 'mois' || dateIsoValide(mode.dateMax)) ? dateMaxPreavis(recuLe, mode) : null;
  // Les règles du serveur, à l'écran (il refait le contrôle).
  const verdict = geste === 'preavis'
    ? (concernes.length === 0 ? { ok: false as const, motif: choisis.length > 0 ? 'Les locataires sélectionnés sont déjà en préavis.' : 'Sélectionnez au moins un locataire (cliquez sur sa carte).' }
      : verifierPreavis({ recuLe, choix: mode, motif, entrees: concernes.map((l) => l.entree) }, jour))
    : geste === 'sortie' ? (choisis.length === 0 ? { ok: false as const, motif: 'Sélectionnez au moins un locataire (cliquez sur sa carte).' } : verifierSortie(bail, choisis.map((l) => l.occupationId), dateSortie, jour))
      : { ok: false as const, motif: '' };
  const message = geste === null || verdict.ok ? null : tente || (geste === 'preavis' ? recuLe !== '' : dateSortie !== '') ? verdict.motif : null;
  const noms = concernes.map((l) => l.nom);
  const sort = geste === 'sortie' ? sortDuLogementSortie(bail, concernes.map((l) => l.occupationId))
    : sortDuLogementPreavis(bail, new Map(locataires.filter((l) => l.dateMaxPreavis !== null).map((l) => [l.occupationId, l.dateMaxPreavis as string])),
      concernes.map((l) => l.occupationId), dateMax ?? recuLe);

  /** L'aperçu au serveur (une LECTURE), avec les retouches : ce qu'il rend est exactement ce qui partira. */
  const lireApercu = (rt: Retouches) => (geste === 'preavis'
    ? envoyer({ action: 'apercu-preavis', occupationIds: concernes.map((l) => l.occupationId), recuLe, choix: mode, retouches: rt }, { propre: true })
    : envoyer({ action: 'apercu-sortie', occupationId, sortants: concernes.map((l) => l.occupationId), date: dateSortie, retouches: rt }, { propre: true }));

  /** 🔴 Arno (10/11/2026) — « Appliquer » dans l'éditeur : la retouche, puis le récapitulatif RELU au serveur ; refusée, elle n'est pas gardée. */
  const appliquerTexte = async (cle: string, r: Retouche | undefined): Promise<void> => {
    const suivantes: Retouches = { ...retouches };
    if (r === undefined) delete suivantes[cle]; else suivantes[cle] = r;
    const lu = await lireApercu(suivantes);
    if (lu.motif !== null) { setFenetre((f) => (f?.etape === 'recap' ? { ...f, refusTexte: lu.motif } : f)); return; }
    const d = lu.data as { mails?: MailRecap[] } | undefined;
    setRetouches(suivantes);
    setFenetre((f) => (f?.etape === 'recap' ? { ...f, mails: d?.mails ?? f.mails, refusTexte: null } : f));
  };

  const ouvrirRecap = async (avecMails: boolean): Promise<void> => {
    setTente(true);
    if (geste === null || !verdict.ok) return;
    setRetouches({});
    setFenetre({ etape: 'recap', avecMails, mails: avecMails ? null : [], sansEmail: [], enGestion: null, motifMails: null, envoi: false, refus: null });
    // L'aperçu (une LECTURE) est lu dans les deux cas : il dit la copropriété du bien ; ses mails ne servent qu'avec l'envoi.
    const r = await lireApercu({});
    if (r.motif !== null) { setFenetre((f) => (f?.etape === 'recap' ? { ...f, mails: [], motifMails: avecMails ? r.motif : null } : f)); return; }
    const d = r.data as { mails?: MailRecap[]; sansEmail?: string[]; enGestion?: boolean; envoiPossible?: boolean; copropriete?: boolean | null; lotId?: number } | undefined;
    const copro = { ...(d?.copropriete !== undefined ? { copropriete: d.copropriete } : {}), ...(d?.lotId !== undefined ? { lotId: d.lotId } : {}) };
    setFenetre((f) => (f?.etape !== 'recap' ? f : !avecMails ? { ...f, ...copro } : { ...f, ...copro, mails: d?.mails ?? [], sansEmail: d?.sansEmail ?? [], enGestion: d?.enGestion ?? null,
      motifMails: d?.envoiPossible === false ? 'la mise à jour de la base (migration 457) n’est pas appliquée : aucun mail ne partira.' : null }));
  };

  const confirmer = async (cleExistante: string | null = null): Promise<void> => {
    if (fenetre?.etape !== 'recap' || geste === null) return;
    const avecMails = fenetre.avecMails;
    setFenetre({ ...fenetre, envoi: true, refus: null });
    if (geste === 'preavis') {
      const r = await envoyerGesteMail(g, { prefixe: 'preavis-enregistrer', propre: true, cle: cleExistante, libelle: `Préavis enregistré${avecMails ? ' avec ses mails' : ''} (${noms.join(', ')})`,
        corps: { action: 'enregistrer-preavis', occupationIds: concernes.map((l) => l.occupationId), recuLe, choix: mode,
          motif: motif.trim() === '' ? null : motif.trim(), envoyerMails: avecMails, informerPartenaires: true, ...(avecMails ? { retouches } : {}) } });
      if (r.reprise === 'limite') { setFenetre({ ...fenetre, envoi: false, refus: null }); return; } // la ligne « non abouti » le dit (« Réessayer maintenant », même clé)
      if (r.motif !== null) { setFenetre({ ...fenetre, envoi: false, refus: `Le préavis n’a pas été enregistré : ${r.motif}` }); return; }
      const fin = (r.data as { dateMax?: string } | undefined)?.dateMax;
      const lus = mailsDepuisAvis(r.mails);
      setFenetre({ etape: 'resultat', avecMails, mails: lus.mails, motifGlobal: lus.motifGlobal,
        fin: { geste, noms, phrase: sort.phrase, avecMails, ...(r.mails !== undefined ? { mails: r.mails } : {}), ...(fin !== undefined ? { dateMax: fin } : {}) } });
      return;
    }
    const r = await envoyerGesteMail(g, { prefixe: 'sortie-locataires', propre: true, cle: cleExistante, libelle: `Sortie enregistrée${avecMails ? ' avec ses mails' : ''} (${noms.join(', ')})`,
      corps: { action: 'sortie-locataires', occupationId, sortants: concernes.map((l) => l.occupationId), date: dateSortie, envoyerMails: avecMails, informerPartenaires: true,
        ...(avecMails ? { retouches } : {}) } });
    if (r.reprise === 'limite') { setFenetre({ ...fenetre, envoi: false, refus: null }); return; } // la ligne « non abouti » le dit (« Réessayer maintenant », même clé)
    if (r.motif !== null) { setFenetre({ ...fenetre, envoi: false, refus: `La sortie n’a pas été enregistrée : ${r.motif}` }); return; }
    const interne = mailInterneSortie(r.mail);
    const adhoc = mailsDepuisAvis(r.adhoc);
    const d = r.data as { vacant?: boolean; restants?: string[] } | undefined;
    const phrase = d?.vacant === true ? 'Le logement devient vacant.' : d?.restants !== undefined && d.restants.length > 0 ? `Le logement reste occupé par : ${d.restants.join(', ')}.` : sort.phrase;
    setFenetre({ etape: 'resultat', avecMails, mails: avecMails ? [...(interne === null ? [] : [interne]), ...adhoc.mails] : [], motifGlobal: avecMails ? adhoc.motifGlobal : null,
      fin: { geste, noms, phrase, avecMails, ...(r.mail !== undefined ? { mail: r.mail } : {}), ...(r.adhoc !== undefined ? { adhoc: r.adhoc } : {}) } });
  };

  const fermer = (): void => {
    if (fenetre?.etape === 'resultat') {
      const f = fenetre.fin;
      setFenetre(null); setGeste(null); setTente(false); setRecuLe(''); setDateManuelle(''); setMotif(''); setDateSortie(''); setDureeChoisie(null);
      onFini(f);
      return;
    }
    setFenetre(null);
  };

  const segments: { cle: Duree; mot: string }[] = [
    { cle: '1', mot: `1 mois${dureeProposee === 1 ? ' (proposé)' : ''}` },
    { cle: '3', mot: `3 mois${dureeProposee === 3 ? ' (proposé)' : ''}` },
    { cle: 'manuelle', mot: 'À la main' },
  ];
  const choisir = (g: Geste): void => { setGeste(geste === g ? null : g); setTente(false); };

  return (
    <div className="pss" data-parcours-preavis-sortie>
      <style>{CSS_PARCOURS + CSS_MODALE_ISSUE + CSS_CONFIRMATION_ENVOIS + CSS_TEXTE_MODIFIABLE + CSS_FAMILLES_MAILS}</style>
      <div className="sor-deux-boutons" data-choix-geste>
        <button type="button" className="arc-gros sor-bascule" aria-pressed={geste === 'preavis'} disabled={!preavisDisponible || locataires.length === 0}
          title={!preavisDisponible ? 'Préavis : mise à jour de la base à appliquer (migration 383)' : undefined}
          onClick={() => choisir('preavis')} data-enregistrer-un-preavis>
          {geste === 'preavis' ? <span className="sor-coche" aria-hidden="true">✓ </span> : null}{libellePreavis}</button>
        {gestion ? (
          <button type="button" className="arc-gros sor-bascule" aria-pressed={geste === 'sortie'} disabled={locataires.length === 0} onClick={() => choisir('sortie')} data-faire-sortir>
            {geste === 'sortie' ? <span className="sor-coche" aria-hidden="true">✓ </span> : null}{libelleSortie}</button>
        ) : <p className="arc-gros sor-gestion-seule" role="note" data-sortie-gestion-seule>La sortie officielle est validée par un utilisateur de la Gestion.</p>}
      </div>
      {geste !== null && (
        <div className="loc-confirmation pss-saisie" role="group" aria-label={geste === 'preavis' ? 'Enregistrer un préavis' : 'Faire sortir'} data-saisie-geste={geste}>
          <div className="pss-ligne" data-concernes>
            <span className="pss-libelle">Locataires sélectionnés :</span>
            {choisis.length === 0 ? <span className="loc-muet" data-aucun-choisi>aucun — cliquez sur la carte d’un locataire</span> : choisis.map((l) => (
              <span key={l.occupationId} className={`sor-etiquette${geste === 'preavis' && l.dateMaxPreavis !== null ? ' sor-etiquette--exclue' : ''}`} data-concerne={l.occupationId}>
                <strong>{l.nom}</strong>{geste === 'preavis' && l.dateMaxPreavis !== null ? ' · déjà en préavis' : ''}</span>
            ))}
          </div>
          {geste === 'preavis' ? <>
            <div className="pss-ligne">
              <label className="pss-champ" htmlFor={`${id}-recu`}><span className="pss-libelle">Réception du recommandé *</span>
                <input id={`${id}-recu`} type="date" value={recuLe} max={jour} onChange={(e) => setRecuLe(e.target.value)} required aria-required="true" data-recu-le /></label>
              <span className="pvs-segments" role="group" aria-label="Durée du préavis" title={`Proposé : ${raison}`}>
                {segments.map((x) => <button key={x.cle} type="button" className="pvs-segment" aria-pressed={duree === x.cle} onClick={() => setDureeChoisie(x.cle)}
                  data-duree={x.cle === String(dureeProposee) ? 'proposee' : x.cle === 'manuelle' ? 'manuelle' : 'autre'}>{x.mot}</button>)}
              </span>
              {duree === 'manuelle' && <input type="date" className="pvs-date-manuelle" value={dateManuelle} min={dateIsoValide(recuLe) ? recuLe : undefined}
                onChange={(e) => setDateManuelle(e.target.value)} aria-label="Date maximale de sortie" data-date-manuelle />}
              <span className="pss-max" data-date-max>→ fin du bail au plus tard le <strong className="pvs-max-valeur">{dateMax === null ? '—' : dateFrPreavis(dateMax)}</strong></span>
            </div>
            <div className="pss-ligne">
              <label className="pss-champ pss-motif"><span className="pss-libelle">Motif (facultatif)</span>
                <input type="text" value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={MOTIF_MAX} placeholder="ex. mutation professionnelle" data-motif /></label>
            </div>
            {dureeProposee === null ? <p className="loc-muet pss-raison" data-raison data-sans-duree-proposee>Aucune durée proposée : choisissez la durée du préavis.</p>
              : <p className="loc-muet pss-raison" data-raison>Durée proposée : {dureeProposee} mois ({raison}).</p>}
          </> : (
            <div className="pss-ligne">
              <label className="pss-champ" htmlFor={`${id}-sortie`}><span className="pss-libelle">Date de sortie *</span>
                <input id={`${id}-sortie`} type="date" value={dateSortie} max={jour} min={[bail.entree, dateMinSortie(jour)].filter((x): x is string => x !== null).sort().pop()}
                  onChange={(e) => setDateSortie(e.target.value)} required aria-required="true" data-date-sortie /></label>
            </div>
          )}
          {message !== null && <p className="cp-refus" role="alert" data-message-parcours>{message}</p>}
          <div className="pss-boutons">
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => { setGeste(null); setTente(false); }} data-annuler-parcours>Annuler</button>
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => void ouvrirRecap(false)} data-enregistrer-sans-mail>Enregistrer</button>
            <span className="pss-envoi">
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => void ouvrirRecap(true)} data-enregistrer-avec-mails>Enregistrer et envoyer les mails</button>
              <InfoDestinataires action={geste} />
            </span>
          </div>
        </div>
      )}
      {fenetre !== null && <FenetreParcours geste={geste ?? 'preavis'} fenetre={fenetre} noms={noms} sort={sort.phrase}
        dates={geste === 'sortie' ? [['Date de sortie', dateFrPreavis(dateSortie)]] : [['Réception du recommandé', dateFrPreavis(recuLe)], ['Fin du bail au plus tard', dateMax === null ? '—' : dateFrPreavis(dateMax)]]}
        onRevenir={() => setFenetre(null)} onConfirmer={() => void confirmer()} onFermer={fermer}
        retouches={retouches} onAppliquerTexte={(cle, r) => void appliquerTexte(cle, r)}
        /* 🔴🔴 (17/12/2026) le serveur n'a pas été atteint : la reprise court (même clé) ; dix minutes : non abouti, « Réessayer maintenant » (même clé) */
        complement={<LignesGesteReprise g={g} onReessayer={(cle) => { void confirmer(cle); }} />} />}
    </div>
  );
}

/**
 * 🔴 Arno (06/11/2026) — LE MÊME PARCOURS SUR LA FICHE LOCATAIRE ET L'ACCUEIL : les cartes des locataires en place (aucune présélectionnée ; un clic
 * sélectionne, rouge ; un préavis ouvert : le nom en bleu), puis `ParcoursPreavisSortie`. `onFini` : l'écran se relit depuis le serveur.
 */
export function ParcoursSurBail({ bail, occupationId, gestion, onFini }: { bail: BailLogement; occupationId: number; gestion: boolean; onFini: (f: FinParcours) => void }) {
  const [version, setVersion] = useState(0);
  const lu = useLecture<PreavisDuBail>(`preavisBail=${occupationId}&p=${version}`);
  const [choix, setChoix] = useState<number[]>([]);
  if (lu.etat.etat === 'charge') return <EtatLecture etat={lu.etat} />;
  const pv = lu.etat.etat === 'ok' ? lu.etat.data : null;
  // Une réponse sans la liste attendue ne fait jamais tomber l'écran : aucun préavis lu.
  const locsPv = Array.isArray(pv?.locataires) ? pv.locataires : [];
  const dateMaxDe = (o: number): string | null => locsPv.find((x) => x.occupationId === o)?.preavis?.dateMax ?? null;
  const basculer = (o: number): void => setChoix((c) => (c.includes(o) ? c.filter((x) => x !== o) : [...c, o]));
  const n = choix.length;
  return (
    <div className="pss-sur-bail" data-parcours-sur-bail={occupationId}>
      <ul className="arc-biens-liste pss-cartes" data-cartes-parcours>
        {bail.locataires.map((l) => {
          const pris = choix.includes(l.occupationId);
          const dm = dateMaxDe(l.occupationId);
          return (
            <li key={l.occupationId} className={`arc-bien-carte sor-carte-cliquable${pris ? ' arc-bien-carte--choisi' : ''}`} data-locataire={l.occupationId}
              onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button, input, select, textarea, summary')) basculer(l.occupationId); }}>
              <ul className="arc-noms"><li>{dm !== null ? <mark className="arc-surligne sor-surligne--preavis" data-en-preavis>{l.nom}</mark>
                : <mark className="arc-surligne arc-surligne--en-place" data-en-place>{l.nom}</mark>}</li></ul>
              <span className="loc-muet" data-entree-le>{l.entree === null ? 'Date d’entrée non renseignée' : `Entré(e) dans les lieux le ${dateFr(l.entree)}`}</span>
              {dm !== null && <span className="pvs-mention" data-preavis-carte>en préavis — fin du bail au plus tard le {dateFr(dm)}</span>}
              <button type="button" className="arc-choisir" aria-pressed={pris} data-choisir={l.occupationId} onClick={() => basculer(l.occupationId)}>{pris ? '✓ Sélectionné' : 'Sélectionner'}</button>
            </li>
          );
        })}
      </ul>
      <ParcoursPreavisSortie bail={bail} occupationId={occupationId} choix={choix} gestion={gestion}
        locataires={bail.locataires.map((l) => ({ occupationId: l.occupationId, nom: l.nom, entree: l.entree, dateMaxPreavis: dateMaxDe(l.occupationId) }))}
        dureeProposee={pv?.dureeProposee ?? null} raison={pv?.raison ?? ''} preavisDisponible={pv?.disponible === true}
        libellePreavis={n > 1 ? `Enregistrer le préavis de ${n} locataires` : 'Enregistrer un préavis'} libelleSortie={n > 1 ? `Faire sortir ${n} locataires` : 'Faire sortir'}
        onFini={(f) => { setChoix([]); setVersion((v) => v + 1); onFini(f); }} />
    </div>
  );
}

/** Le texte d'un mail, repliable : « Masquer le texte » / « Afficher le texte ». */
export function TexteDuMail({ texte, ouvert: ouvertInitial }: { texte: string; ouvert: boolean }) {
  const [ouvert, setOuvert] = useState(ouvertInitial);
  return (
    <div className="pss-texte" data-texte-replie={ouvert ? undefined : ''}>
      <button type="button" className="pss-bascule-texte" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)} data-bascule-texte>
        {ouvert ? 'Masquer le texte' : 'Afficher le texte du mail'}</button>
      {ouvert && <pre className="pss-pre" data-texte-mail>{texte}</pre>}
    </div>
  );
}

/** La fenêtre : le récapitulatif (« Revenir » / « Confirmer »), puis le résultat (« Fermer »). */
function FenetreParcours({ geste, fenetre, noms, sort, dates, onRevenir, onConfirmer, onFermer, retouches = {}, onAppliquerTexte, complement }: {
  geste: Geste; fenetre: Fenetre; noms: string[]; sort: string; dates: [string, string][]; onRevenir: () => void; onConfirmer: () => void; onFermer: () => void;
  retouches?: Retouches; onAppliquerTexte?: (cle: string, r: Retouche | undefined) => void;
  /** 🔴🔴 (17/12/2026) sous le récapitulatif : les lignes de la reprise (« en attente », « non abouti ») de l'écran qui confirme */
  complement?: ReactNode;
}) {
  const titreId = useId();
  useEffect(() => {
    const clavier = (e: KeyboardEvent): void => { if (e.key === 'Escape' && !(fenetre.etape === 'recap' && fenetre.envoi)) (fenetre.etape === 'resultat' ? onFermer : onRevenir)(); };
    window.addEventListener('keydown', clavier);
    return () => window.removeEventListener('keydown', clavier);
  }, [fenetre, onFermer, onRevenir]);
  const lignes: [string, ReactNode][] = [[noms.length > 1 ? 'Locataires' : 'Locataire', noms.join(', ')], ...dates, ['Le logement', sort]];
  const resume = <dl className="mis-resume" data-resume>{lignes.map(([mot, valeur]) => <div key={mot}><dt>{mot}</dt><dd>{valeur}</dd></div>)}</dl>;
  let contenu: ReactNode;
  if (fenetre.etape === 'recap') {
    const titre = geste === 'preavis' ? 'Récapitulatif du préavis' : 'Récapitulatif de la sortie';
    contenu = <>
      <h2 id={titreId} className="mis-titre" data-titre-parcours>{titre}</h2>
      <p className="loc-muet pss-rien" data-rien-enregistre>Rien n’est encore enregistré : vérifiez, puis « Confirmer ».</p>
      {resume}
      {fenetre.copropriete !== undefined && (
        <p className="pss-copro" data-copropriete-recap={fenetre.copropriete === null ? 'non_renseignee' : fenetre.copropriete ? 'oui' : 'non'}>
          <strong>Copropriété :</strong> {fenetre.copropriete === null ? 'non renseignée' : fenetre.copropriete ? 'oui' : 'non'}
          {fenetre.lotId !== undefined && <> — <a href={`/admin/location/bien/${fenetre.lotId}`} target="_blank" rel="noopener noreferrer" data-lien-fiche-bien>voir la fiche du bien</a></>}
        </p>
      )}
      {!fenetre.avecMails ? <p className="mis-note pss-note-neutre" data-aucun-mail-prevu>{AUCUN_MAIL_PREVU}</p> : fenetre.mails === null
        ? <p className="loc-muet" role="status" data-mails-en-preparation>Préparation de la liste des mails…</p> : <>
          {fenetre.motifMails !== null && <p className="cev-alerte" role="alert" data-mails-impossibles>Les mails ne peuvent pas être préparés : {fenetre.motifMails}</p>}
          {fenetre.enGestion === false && <p className="mis-note pss-note-neutre" data-hors-gestion>Bien hors gestion : aucun mail aux partenaires —
            {geste === 'preavis' ? ' seulement aux locataires, avec les copies internes.' : ' seulement le compte rendu interne.'}</p>}
          {fenetre.mails.length === 0 && fenetre.motifMails === null && <p className="mis-note pss-note-neutre" data-aucun-mail-prevu>{AUCUN_MAIL_PREVU}</p>}
          {/* 🔴 Arno (15/11/2026) — le récapitulatif mêlait locataires, copies internes et partenaires sans le dire : chaque carte porte
              l'ÉTIQUETTE de sa famille et sa couleur, avec le rappel des comptes. L'ORDRE reste celui d'avant (décision d'Arno du 06/11/2026 : le
              mail de départ aux locataires en tête). */}
          {fenetre.mails.length > 0 && (() => { const cartes = fenetre.mails.map((m) => ({ ...m, famille: familleDuMail(m) })); return <><p className="pss-sous-titre">Les mails qui partiront :</p>
            <RappelFamilles mails={cartes} />
            <ul className="cev-mails" data-mails-prevus>{cartes.map((m, i) => (
              <CarteMailFamille key={`${i}-${m.sorte}`} famille={m.famille} sorte={m.sorte} titre={libelleMail(m)} objet={m.objet} a={m.a} cc={m.cc}>
                {/* 🔴 Arno (06/11/2026) — le texte INTÉGRAL, tel que le serveur l'enverra, DÉPLIÉ par défaut ; « Masquer le texte » le replie. */}
                {m.texte !== undefined && <TexteDuMail key={m.texte} texte={m.texte} ouvert />}
                {/* 🔴 Arno (10/11/2026) — « Modifier le texte » sous chaque mail à texte fixe ; « Texte modifié » quand il l'a été. */}
                {m.edition !== undefined && onAppliquerTexte !== undefined && (
                  <ModifierTexteMail edition={m.edition} retouche={retouches[m.edition.cle]} desactive={fenetre.envoi}
                    plusieurs={(fenetre.mails ?? []).filter((x) => x.edition?.cle === m.edition?.cle).length > 1}
                    onAppliquer={(r) => onAppliquerTexte(m.edition!.cle, r)} />
                )}
              </CarteMailFamille>))}</ul></>; })()}
          {fenetre.refusTexte && <p className="cev-alerte" role="alert" data-refus-texte-serveur>Le texte modifié est refusé : {fenetre.refusTexte}</p>}
          {fenetre.sansEmail.map((n) => <p key={n} className="mis-note" data-sans-email>⚠ {n} : {MENTION_SANS_EMAIL}</p>)}
        </>}
      {fenetre.refus !== null && <p className="cev-alerte" role="alert" data-echec-enregistrement>{fenetre.refus}</p>}
      {complement}
      <div className="mis-actions">
        <button type="button" className="svv-btn svv-btn-outline gst-btn mis-action" onClick={onRevenir} disabled={fenetre.envoi} data-revenir-parcours>Revenir</button>
        <button type="button" className="svv-btn svv-btn-primary gst-btn mis-action" onClick={onConfirmer}
          disabled={fenetre.envoi || (fenetre.avecMails && (fenetre.mails === null || fenetre.motifMails !== null))} data-confirmer-parcours>
          {fenetre.envoi ? 'Enregistrement…' : 'Confirmer'}</button>
      </div>
    </>;
  } else {
    const titre = geste === 'preavis' ? 'Préavis enregistré' : 'Sortie enregistrée';
    contenu = <>
      <h2 id={titreId} className="mis-titre" data-titre-parcours>✓ {titre}</h2>
      {resume}
      {!fenetre.avecMails ? <p className="mis-note pss-note-neutre" data-aucun-mail-envoye>{AUCUN_MAIL_ENVOYE}</p>
        : <BlocsEnvois issue={{ informer: true, mails: fenetre.mails, motifGlobal: fenetre.motifGlobal }} />}
      <div className="mis-actions">
        <button type="button" className="svv-btn svv-btn-primary gst-btn mis-action" onClick={onFermer} data-fermer-parcours>Fermer</button>
      </div>
    </>;
  }
  const echec = fenetre.etape === 'resultat' && (fenetre.motifGlobal !== null || fenetre.mails.some((m) => !m.envoye));
  const boite = (
    <div className="mis-voile">
      <div className={`mis-boite pss-boite ${fenetre.etape === 'resultat' ? (echec ? 'mis-boite--attention' : 'mis-boite--succes') : 'pss-boite-recap'}`} role="dialog" aria-modal="true"
        aria-labelledby={titreId} data-fenetre-parcours={fenetre.etape}>
        {contenu}
      </div>
    </div>
  );
  return typeof document === 'undefined' ? boite : createPortal(boite, document.querySelector('.svv-adm-root') ?? document.body);
}

/** AUCUN ACCENT GRAVE DANS CE LITTERAL. Jetons du theme ; cibles de 44 px ; une colonne au telephone. */
export const CSS_PARCOURS = `
.pss{display:flex;flex-direction:column;gap:10px}
.pss-sur-bail{display:flex;flex-direction:column;gap:12px}
.sor-carte-cliquable{cursor:pointer}
.pss-saisie{display:flex;flex-direction:column;gap:10px}
.pss-ligne{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.pss-libelle{font-weight:700;margin-right:4px}
.pss-champ{display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px}
.pss-champ input{min-height:44px}
.pss-motif{flex:1 1 280px}
.pss-motif input{flex:1 1 200px}
.pss-max{font-size:.95rem}
.pss-raison{margin:0;font-size:.85rem}
.pss-boutons{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;align-items:center}
.pss-boutons .gst-btn{min-height:44px;width:auto}
.pss-envoi{display:inline-flex;align-items:center;gap:2px}
.pss-boite-recap{border-color:var(--color-svv-ink)}
.pss-rien{margin:0}
.pss-copro{margin:0}
.pss-sous-titre{margin:0;font-weight:800}
.pss-note-neutre{border-color:var(--color-svv-line-strong);background:var(--color-svv-field)}
.pss-texte{margin-top:6px}
.pss-bascule-texte{appearance:none;border:0;background:none;padding:0;min-height:32px;font:inherit;font-weight:700;color:var(--color-svv-ink);text-decoration:underline;cursor:pointer}
.pss-pre{white-space:pre-wrap;font-family:inherit;font-size:.85rem;margin:6px 0 0;background:var(--color-svv-field);padding:8px;border-radius:8px;overflow-wrap:anywhere}
/* Arno (06/11/2026) : « Revenir » et « Confirmer » toujours visibles, en bas de la fenetre qui defile ; 🔴 (15/11/2026) la barre est OPAQUE
   et occupe sa propre place : a la fin du defilement, rien du texte n'est dessous (les blocs ne retrecissent plus) */
.pss-boite .mis-actions{position:sticky;bottom:0;margin:0 -24px;padding:12px 24px 22px;background:var(--color-svv-surface);border-top:1px solid var(--color-svv-line);z-index:1}
/* 🔴 (15/11/2026) CAUSE du texte coupe sous « Fermer » : la barre avait une marge basse NEGATIVE (-22 px, plus au telephone), qui retranchait
   autant de la zone de defilement : meme tout en bas, la barre recouvrait le dernier bloc. Le rembourrage bas est porte par la barre. */
.mis-boite.pss-boite{padding-bottom:0}
@media (max-width:640px){ .pss-boite .mis-actions{bottom:0;margin:0 -16px;padding:12px 16px calc(16px + env(safe-area-inset-bottom))} }
@media (max-width:640px){ .pss-boutons{justify-content:stretch} .pss-boutons .gst-btn{width:100%} .pss-envoi{width:100%} .pss-envoi .gst-btn{flex:1} }
`;
