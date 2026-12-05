'use client';

import { PastilleBloc } from '../_composants/PastilleBloc'; // 🔴 (Arno, 29/11/2026, décision (a)) le rond gris « loc-num » devient la pastille partagée
import { CSS_SUIVI_COMMERCIAL } from './SuiviCommercial';
import { corpsOrigineProprietaire, manqueOrigineProprietaire, ORIGINE_PROPRIETAIRE_VIDE, useOrigineProprietaire, type SaisieOrigineProprietaire } from './ChoixOrigineProprietaire';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CSS_LOCATION_CREATION, CSS_LOCATION_ECRANS, EnTeteLocation, envoyer } from './commun';
import { CSS_CARTES } from '../gestion/CartesPersonnes';
import { CSS_CHAMP_ADRESSE } from '../gestion/ChampAdresseBan';
import { SaisieCartes, type EtatCartes } from './SaisieCartes';
import { CreationBien } from './CreationBien';
import { CSS_FETE } from './FeteOui';
import { QuestionEnGestion } from './QuestionEnGestion';
import { ModaleIssue } from './ModaleIssue';
import { poserContactsEnAttente } from './contactsEnAttente';
import { explicationEchecDe, type CauseEchec } from '../../../../lib/location/issueEnregistrement';
import { telephoneLisible } from '../../../../lib/gestion/telephoneAffichage';
// 🔴🔴 (Arno, 05/12/2026) « Demande de compléments au propriétaire » : la modale « Il manque des informations » au moment d'enregistrer le propriétaire
import { ModaleComplement, type ProprietaireModale, type ResultatModale } from './ModaleComplement';
import { chargerInfoComplement, phraseEnvoi, proprietairesDesCartes, suiteComplement, type InfoComplement } from './complementFormulaire';

/**
 * ══ 🔴🔴 TUILE LOCATION — « CRÉER UN NOUVEAU PROPRIÉTAIRE » (/admin/location/nouveau-proprietaire), Arno, 17/10/2026 ══
 *
 * « Les CARTES DE CONTACT HABITUELLES (les mêmes composants que la Gestion, mêmes champs, dédoublonnage dès la saisie par
 * e-mail ou téléphone, alerte “déjà connu” + “Utiliser cette fiche”, jamais de fusion automatique). “+ Ajouter un contact” :
 * autant de cartes qu'on veut (couple, indivision, SCI…), tous propriétaires du même futur bien. N° de mandat de gestion
 * (facultatif). En dessous, un GROS bouton “Ajouter un bien à ce nouveau propriétaire” : enregistre les contacts puis ouvre
 * le formulaire du bien avec ce ou ces propriétaires déjà rattachés. »
 *
 * 🔴 LA CARTE EST `FormulaireCarte`, le formulaire de création des cartes de la Gestion, exécuté tel quel (mêmes champs,
 * même règle de complétude, même mise en forme). Son « Enregistrer » VALIDE la carte sur cette page ; les fiches ne sont
 * créées en base qu'au gros bouton — une page abandonnée ne laisse aucune fiche orpheline.
 *
 * 🔴 Arno, 18/10/2026 — LE BIEN DANS LA CONTINUITÉ : le gros bouton n'enregistre plus rien ; il ouvre JUSTE EN DESSOUS le
 * formulaire « Ajouter un nouveau bien » lui-même (`CreationBien`, mode `continuite`, sans le bloc « Propriétaire(s) »), et
 * descend jusqu'à lui en douceur. Son « Enregistrer le bien » crée les fiches (une seule fois, même après un refus du bien)
 * puis le bien, avec les contacts saisis.
 *
 * 🔴🔴 Arno, 18/11/2026 (« Mandat par bien ») — « 1. Un propriétaire n'a PLUS de statut « en gestion » : la question « Propriétaire(s) en gestion ? »
 * est RETIRÉE de la création du propriétaire, avec l'accord d'Arno. […] 3. À la place de l'ancienne question : « Souhaitez-vous créer un bien
 * immédiatement ? » Oui / Non (aucun choix par défaut). Non → seul le propriétaire est enregistré. Oui → le formulaire COMPLET « Nouveau bien »
 * s'affiche dans la continuité de la même page […] Un seul « Enregistrer » crée le propriétaire et le bien ensemble (tout ou rien). » ; « 8. « Non » :
 * les contacts attendent le premier bien […] reprendre le chemin « Enregistrer le propriétaire (sans bien) » avec sa fenêtre est validée. » Le n° de
 * mandat se saisit désormais sous « Bien en gestion ? », sur le bien.
 */
export function CreationProprietaires() {
  const [etat, setEtat] = useState<EtatCartes>({ clients: [], contacts: [], existants: [], ouvertes: 1 });
  /** « Souhaitez-vous créer un bien immédiatement ? » — `null` tant qu'on n'a pas répondu (aucun choix par défaut). */
  const [creerBien, setCreerBien] = useState<boolean | null>(null);
  const [motif, setMotif] = useState<string | null>(null);
  /** 🔴 Arno (25/10/2026, 425) — l'origine du contact des propriétaires créés ici (obligatoire ; « Origine inconnue » est un choix). */
  const [origine, setOrigine] = useState<SaisieOrigineProprietaire>(ORIGINE_PROPRIETAIRE_VIDE);
  const choixOrigine = useOrigineProprietaire(origine, (v) => { setOrigine(v); setMotif(null); });
  const surCartes = useCallback((e: EtatCartes) => { setEtat(e); setMotif(null); }, []);
  /** Le formulaire du bien est-il ouvert sous les cartes ? (« Oui ») */
  const formulaire = creerBien === true;
  /** Les fiches déjà créées (un refus du bien ne les fait pas recréer). */
  const idsCrees = useRef<number[] | null>(null);
  const ancre = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!formulaire || ancre.current === null) return;
    const doux = typeof window.matchMedia !== 'function' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    ancre.current.scrollIntoView?.({ behavior: doux ? 'smooth' : 'auto', block: 'start' });
  }, [formulaire]);

  // Au moins UNE carte « Propriétaire (client) » : les contacts seuls ne suffisent pas (Arno, 17/10/2026).
  const nbProprietaires = etat.clients.length + etat.existants.length;
  const empeche = nbProprietaires === 0
    ? (etat.contacts.length > 0 ? 'Un contact n’est pas un client : ajoutez au moins une carte « Propriétaire (client) ».'
      : 'Remplissez et enregistrez au moins une carte « Propriétaire (client) » (ou utilisez une fiche déjà connue).')
    : etat.ouvertes > 0 ? 'Une carte est encore ouverte : enregistrez-la (ou annulez-la) avant de continuer.'
      : etat.clients.length > 0 && choixOrigine.disponible === true ? manqueOrigineProprietaire(origine) : null;

  /** Crée les fiches des cartes, UNE seule fois : « Non » → « Enregistrer le propriétaire (sans bien) ». */
  const creerFiches = async (): Promise<{ ids: number[] } | { motif: string; cause?: CauseEchec }> => {
    if (idsCrees.current !== null) return { ids: idsCrees.current };
    if (empeche !== null) return { motif: empeche, cause: 'champs' };
    const r = await envoyer({
      action: 'creer-proprietaires',
      cartes: etat.clients, existants: etat.existants.map((x) => x.id), origine: corpsOrigineProprietaire(origine),
    });
    if (r.motif !== null) return { motif: r.motif, cause: r.cause };
    const ids = (r.data as { ids?: number[] } | undefined)?.ids ?? [];
    idsCrees.current = ids;
    setEnregistres(ids);
    return { ids };
  };

  /**
   * Arno (21/10/2026) — « ENREGISTRER LE PROPRIÉTAIRE » (sans bien) : les fiches des cartes, puis la modale « ✓ Propriétaire
   * enregistré » (nom, coordonnées principales ; « Voir la fiche », « Ajouter un bien à ce propriétaire », « Créer un autre
   * propriétaire », « Fermer ») — ou la modale rouge (quoi, pourquoi, quoi faire ; la saisie reste). Un seul envoi à la fois.
   * Les contacts du propriétaire saisis ici attendent le premier bien (ils sont rangés sur ses biens).
   */
  const [issue, setIssue] = useState<{ sorte: 'succes'; ids: number[]; notesComplement?: string[] } | { sorte: 'erreur'; cause: CauseEchec; motif: string | null } | null>(null);
  /** 🔴🔴 (Arno, 05/12/2026) la modale « Il manque des informations » (prénom, adresse, téléphone, e-mail) et ce qu'on y a choisi */
  const [complement, setComplement] = useState<InfoComplement | null>(null);
  const choixComplement = useRef<ResultatModale | null>(null);
  const [envoiProprietaire, setEnvoiProprietaire] = useState(false);
  /** 🔴 Arno (18/11/2026) — les fiches déjà enregistrées par « Non » : jamais recréées (ni par un second « Non », ni par « Oui » puis le bien). */
  const [enregistres, setEnregistres] = useState<number[] | null>(null);
  const enCours = useRef(false);
  /**
   * 🔴🔴 Arno (18/11/2026) — « lorsque l'on clic sur non, cela enregistre le profil du propriétaire et ouvre une modale de validation pour dire que le nouveau
   * propriétaire est bien enregistré. » Les mêmes contrôles qu'avant ; il manque quelque chose : rien n'est enregistré, les manques en rouge, PAS de modale
   * (un refus du serveur garde sa modale rouge, comme avant). Un seul envoi à la fois ; une fois enregistré, plus aucune création n'est renvoyée.
   */
  const enregistrerProprietaire = async (apresComplement = false): Promise<void> => {
    if (enCours.current) return;
    if (idsCrees.current === null && empeche !== null) { setMotif(empeche); return; }
    // 🔴🔴 (Arno, 05/12/2026) il manque le prénom, l'adresse, un téléphone ou un e-mail : la modale (remplir ici, ou demander au propriétaire)
    if (!apresComplement && idsCrees.current === null) {
      enCours.current = true;
      let info: InfoComplement;
      try {
        const lu = await chargerInfoComplement({ ids: etat.existants.map((x) => x.id) });
        info = { ...lu, proprietaires: [...proprietairesDesCartes(etat.clients), ...lu.proprietaires] };
      } finally { enCours.current = false; }
      if (info.proprietaires.some((p) => p.manques.length > 0)) { choixComplement.current = null; setComplement(info); return; }
    }
    enCours.current = true;
    setEnvoiProprietaire(true);
    try {
      const r = await creerFiches();
      // un refus du SERVEUR (une coordonnée déjà sur une autre fiche…) n'est pas un manque : sa modale rouge, comme avant
      if ('motif' in r) { setMotif(r.motif); setIssue({ sorte: 'erreur', cause: r.cause ?? 'saisie', motif: r.motif }); return; }
      setMotif(null);
      if (etat.contacts.length > 0) poserContactsEnAttente(r.ids, etat.contacts);
      // la suite de la modale : les fiches existent maintenant (carte n° i → i-ème fiche créée) ; identité remplie, puis la demande
      const choix = choixComplement.current;
      choixComplement.current = null;
      let notesComplement: string[] = [];
      if (choix !== null) {
        const proprietaires: ProprietaireModale[] = (complementLu.current ?? []).map((p) => (p.cle.startsWith('carte-') ? { ...p, id: r.ids[Number(p.cle.slice(6))] ?? null } : p));
        const sc = await suiteComplement(choix, null, proprietaires);
        notesComplement = [...(sc.demande !== null ? [phraseEnvoi('Le propriétaire est enregistré.', sc.demande)
          + (sc.demande.copie ? ` Une copie, avec le lien désactivé, vous a été envoyée${sc.demande.copieA !== null ? ` (${sc.demande.copieA})` : ''}.` : '')] : []), ...sc.notes];
      }
      setIssue({ sorte: 'succes', ids: r.ids, notesComplement });
    } finally {
      enCours.current = false;
      setEnvoiProprietaire(false);
    }
  };
  /** Les propriétaires montrés dans la modale (leur clé « carte-i » se résout après la création des fiches). */
  const complementLu = useRef<ProprietaireModale[] | null>(null);
  useEffect(() => { if (complement !== null) complementLu.current = complement.proprietaires; }, [complement]);
  const premier = etat.clients[0];
  const coordonnee = (sorte: string): string | null => premier?.coordonnees?.find((c) => c.sorte === sorte)?.valeur ?? null;
  /** « Prénom NOM » (la phrase de la modale d'Arno). */
  const prenomNom = (c: { nom?: string | null; prenom?: string | null }): string => [c.prenom, (c.nom ?? '').toUpperCase()].filter((x) => (x ?? '').trim() !== '').join(' ');
  const phraseEnregistre = (): string => {
    const noms = etat.clients.length > 0 ? etat.clients.map(prenomNom) : etat.existants.map((x) => x.nom);
    const liste = noms.length <= 1 ? (noms[0] ?? '') : `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}`;
    return noms.length > 1 ? `Les nouveaux propriétaires ${liste} sont bien enregistrés.` : `Le nouveau propriétaire ${liste} est bien enregistré.`;
  };
  const nomDeCarte = (c: { civilite?: string | null; nom?: string | null; prenom?: string | null }): string =>
    [c.civilite, (c.nom ?? '').toUpperCase(), c.prenom].filter((x) => (x ?? '') !== '').join(' ');

  return (
    <div className="loc-page loc-ample">
      <style>{CSS_LOCATION_ECRANS + CSS_LOCATION_CREATION + CSS_CARTES + CSS_CHAMP_ADRESSE + CSS_FETE + CSS_SUIVI_COMMERCIAL}</style>
      <EnTeteLocation titre="Créer un nouveau propriétaire"
        sous="Une carte par personne (couple, copropriétaires, SCI…) : tous seront propriétaires du même futur bien." />

      <section className="loc-section" aria-labelledby="loc-p1">
        <h3 id="loc-p1"><PastilleBloc n={1} />Le ou les propriétaires</h3>
        <p className="loc-section-phrase">« + Ajouter… » : un <strong>propriétaire (client)</strong> ou un <strong>contact du propriétaire</strong> (conjoint,
          artisan, avocat, voisin…). « Enregistrer » valide la carte sur cette page ; tout est enregistré au gros bouton du bas
          (les contacts, avec le bien) — sans bien, par « Enregistrer le propriétaire (sans bien) » ; avec, par le seul « Enregistrer » du bien. Un téléphone ou un e-mail déjà connu est signalé : rien n’est jamais fusionné.</p>
        <SaisieCartes cote="proprietaire" onChange={surCartes} />
      </section>

      {/* 🔴 Arno (25/10/2026, 425) — L'ORIGINE DU CONTACT, obligatoire pour toute fiche créée ici ; reprise ensuite par ses biens et locations. */}
      {etat.clients.length > 0 && choixOrigine.disponible === true && (
        <section className="loc-section" aria-labelledby="loc-p4" data-origine-proprietaire>
          <h3 id="loc-p4"><PastilleBloc n={2} />Origine du contact</h3>
          <p className="loc-section-phrase">D’où vient ce propriétaire : elle sera <strong>reprise</strong> pour chacun de ses biens et chaque nouvelle location
            (modifiable sur la location). Inconnue pour l’instant : « Origine inconnue — à compléter ».</p>
          <div className="loc-grille loc-suivi-ligne loc-suivi-ligne--deux">{choixOrigine.champs}</div>
          {choixOrigine.apres}
          {manqueOrigineProprietaire(origine) !== null && <p className="loc-manque" data-manque-origine>{manqueOrigineProprietaire(origine)}</p>}
        </section>
      )}

      {/* 🔴🔴 Arno (18/11/2026) — À LA PLACE de « Propriétaire(s) en gestion ? » et du gros bouton « Ajouter un bien à ce nouveau propriétaire » :
          « Souhaitez-vous créer un bien immédiatement ? » Oui / Non, aucun choix par défaut ; on peut changer d'avis. Le même bloc que « Bien en gestion ? ». */}
      <QuestionEnGestion id="loc-p3" numero={etat.clients.length > 0 && choixOrigine.disponible === true ? 3 : 2} titre="Souhaitez-vous créer un bien immédiatement ?"
        sorte="creer-bien" valeur={creerBien} legendeNon="(Sauvegarde du propriétaire)" desactiveNon={envoiProprietaire}
        /* 🔴 Arno (18/11/2026) — plus de fête champagne sur ce « Oui » (elle reste sur « En gestion » du Statut du bien). */
        fete={false}
        onChoix={(oui) => { setCreerBien(oui); setMotif(null); if (!oui) void enregistrerProprietaire(); }}>
        {creerBien === true && <p className="loc-section-phrase" style={{ margin: 0 }} data-creer-bien-aide>Le formulaire du bien s’ouvre juste en dessous, avec
          {nbProprietaires > 1 ? ` les ${nbProprietaires} propriétaires` : ' le propriétaire'} rattaché{nbProprietaires > 1 ? 's' : ''} d’office : un seul « Enregistrer » crée
          {nbProprietaires > 1 ? ' les propriétaires' : ' le propriétaire'} et le bien ensemble (tout ou rien).</p>}
      </QuestionEnGestion>

      {motif !== null && <p className="cp-refus" role="alert">{motif}</p>}
      {/* Arno (21/10/2026) — « Non » : enregistrer le propriétaire SEUL (sans bien), confirmé par une modale (le chemin validé par Arno le 18/11/2026). */}
      {creerBien === false && idsCrees.current === null && (
        <p className="loc-boutons" style={{ justifyContent: 'center' }}>
          <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => { void enregistrerProprietaire(); }} disabled={envoiProprietaire}
            aria-busy={envoiProprietaire} data-enregistrer-proprietaire>{envoiProprietaire ? 'Enregistrement…' : 'Enregistrer le propriétaire (sans bien)'}</button>
        </p>
      )}
      {issue?.sorte === 'succes' && (
        /* 🔴 Arno (18/11/2026) — « une modale s'ouvre : titre « Propriétaire enregistré », texte « Le nouveau propriétaire Prénom NOM est bien enregistré. »,
           un bouton « Ouvrir la fiche du propriétaire » (va sur sa fiche) » ; les gestes qui y étaient déjà restent, en second. */
        <ModaleIssue sorte="succes" titre="Propriétaire enregistré" onFermer={() => setIssue(null)}
          notes={[...(issue.notesComplement ?? []), ...(etat.contacts.length > 0 ? [`${etat.contacts.length === 1 ? 'Le contact saisi sera enregistré' : `Les ${etat.contacts.length} contacts saisis seront enregistrés`} avec le premier bien (« Ajouter un bien à ce propriétaire »).`] : [])]}
          actions={[
            { libelle: 'Ouvrir la fiche du propriétaire', href: `/admin/location/proprietaire/${issue.ids[0]}`, principal: true, repere: 'voir-fiche-proprietaire' },
            { libelle: 'Ajouter un bien à ce propriétaire', href: `/admin/location/nouveau-bien?proprietaires=${issue.ids.join(',')}`, repere: 'ajouter-bien-proprietaire' },
            { libelle: 'Créer un autre propriétaire', href: '/admin/location/nouveau-proprietaire', repere: 'creer-autre-proprietaire' },
            { libelle: 'Fermer', onClick: () => setIssue(null), repere: 'fermer-issue' },
          ]}>
          <p style={{ margin: 0, overflowWrap: 'anywhere' }} data-proprietaire-enregistre-texte>{phraseEnregistre()}</p>
          {/* le téléphone et l'e-mail, comme avant (la présentation des lignes de la modale), après la phrase d'Arno */}
          {(coordonnee('telephone') !== null || coordonnee('email') !== null) && (
            <dl className="mis-resume" data-resume>
              {coordonnee('telephone') !== null && <div><dt>Téléphone</dt><dd>{telephoneLisible(coordonnee('telephone'))}</dd></div>}
              {coordonnee('email') !== null && <div><dt>E-mail</dt><dd>{coordonnee('email')}</dd></div>}
            </dl>)}
        </ModaleIssue>
      )}
      {complement !== null && (
        <ModaleComplement objet="le propriétaire" bloquants={[]} manquesBien={[]} proprietaires={complement.proprietaires} disponible={complement.disponible}
          motifIndisponible={complement.motifIndisponible} copieA={complement.copieA} enCours={envoiProprietaire}
          onAnnuler={() => { choixComplement.current = null; setComplement(null); }}
          onValider={(r) => { choixComplement.current = r; setComplement(null); void enregistrerProprietaire(true); }} />
      )}
      {issue?.sorte === 'erreur' && (
        <ModaleIssue sorte="erreur" titre="Propriétaire non enregistré" onFermer={() => setIssue(null)}
          echec={explicationEchecDe('Le propriétaire n’a pas été enregistré.', '« Enregistrer le propriétaire »', issue.cause, issue.motif)}
          actions={[{ libelle: 'Fermer', onClick: () => setIssue(null), principal: true, repere: 'fermer-issue' }]} />
      )}
      {formulaire && (
        <div ref={ancre} className="loc-suite-bien" data-formulaire-bien>
          <CreationBien proprietairesInitiaux={[]} continuite={{
            proprietaires: [...etat.clients.map((c) => ({ nom: nomDeCarte(c) })), ...etat.existants.map((x) => ({ nom: x.nom }))],
            // 🔴 (Arno, 18/11/2026) déjà enregistrés par « Non » : le bien se rattache à CES fiches, jamais recréées
            contacts: etat.contacts, empeche: enregistres !== null ? null : empeche,
            proprietairesACreer: enregistres !== null ? { cartes: [], existants: enregistres, origine: corpsOrigineProprietaire(origine) }
              : { cartes: etat.clients, existants: etat.existants.map((x) => x.id), origine: corpsOrigineProprietaire(origine) },
          }} />
        </div>
      )}
      <p className="loc-boutons" style={{ justifyContent: 'flex-start' }}><a href="/admin/location/proprietaires">Annuler et revenir aux propriétaires</a></p>
    </div>
  );
}
