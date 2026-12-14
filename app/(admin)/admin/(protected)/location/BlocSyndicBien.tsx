'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { API, liste } from './commun';
import { FicheSyndic } from '../gestion/FicheSyndic';
import { FenetreFicheSyndic } from './FenetreFicheSyndic';
import { CSS_FICHE_COPROPRIETE } from '../gestion/FicheCopropriete';
import { ContactsSyndicCopropriete, type AccesContactsSyndic } from '../gestion/ContactsSyndicCopropriete';
import { gesteDiffere, gestionnairesChoisis, rechercheDifferee } from '../../../../lib/location/contactsSyndicDiffere';
import type { GestionnaireSyndic } from '../../../../lib/gestion/copropriete';
import type { FicheSyndic as DonneesSyndic } from '../../../../lib/gestion/syndics';
import type { NouveauContactSyndic, SyndicSuggere } from '../../../../lib/location/syndicLocation';

/**
 * ══ 🔴🔴 TUILE LOCATION — LE SYNDIC DU BIEN (section Copropriété), Arno, 17/10/2026 ═════════════════════════════════════
 *
 * Retouche d'Arno (17/10/2026) : la suggestion passe par la MODALE seule (variante « location » de `FicheSyndic` : un seul
 * bouton de création, encadré « déjà connu » à 3 boutons, détail en lecture seule) ; plus de bandeau en double.
 * « Libellé “Syndic”. À côté : une loupe et un “+” rouge cerclé de rouge. Loupe → recherche dans l'annuaire des syndics
 * de la GESTION (mêmes données, aucune copie). Suggestion automatique : si un autre bien du portefeuille à la même adresse a
 * déjà un syndic, “Syndic déjà connu pour cette adresse : NOM — Rattacher” ; jamais de rattachement sans clic. “+” →
 * modale de création du syndic (mêmes champs que la Gestion) avec ses contacts internes. Syndic choisi : ses contacts
 * internes déjà connus, en désigner un ou plusieurs pour ce bien, et “+ Ajouter un contact” qui enrichit l'annuaire du
 * syndic. » (Arno)
 * 🔴🔴 (Arno, 17/11/2026 : « choix du syndic par UN SEUL bouton, recherche d'abord, création seulement si rien ne correspond (pour éviter les syndics en
 * double). […] les deux boutons ronds (loupe et « + ») sont REMPLACÉS, avec l'accord d'Arno, par un seul bouton « Choisir le syndic » (« Changer de
 * syndic » s'il y en a déjà un). Il ouvre la recherche des syndics existants […] La création n'est JAMAIS accessible sans être passé par la recherche. »)
 * — le bouton ouvre la modale sur la RECHERCHE ; la création ne s'y propose que sous ses résultats, le nom tapé pré-rempli.
 * 🔴 LA LOUPE ET LE « + » OUVRENT LA MODALE DE LA GESTION (`FicheSyndic`), telle quelle — recherche, création, contacts,
 * rattachement de l'immeuble du bien à la copropriété du syndic. Le reste (désignation des contacts, nouveaux contacts)
 * est enregistré AVEC le bien, par les fonctions de la Gestion (`syndicLocationRepo`).
 */
export interface SyndicChoisi {
  id: number; nom: string; ville: string | null;
  /** Les contacts du cabinet désignés pour CE bien. */
  contactsIds: number[];
  /** Les contacts à AJOUTER à l'annuaire interne du syndic (et désignés pour ce bien). */
  nouveauxContacts: NouveauContactSyndic[];
  /** 🔴 (Arno, 29/11/2026, 18h20) créés dans le formulaire unique, pas encore validés (« Valider la sélection ») : écran seulement, jamais envoyés */
  enAttente?: NouveauContactSyndic[];
  /**
   * 🔴🔴 (Arno, 14/12/2026, (D)) le syndic de la COPROPRIÉTÉ du bien, repris de la fiche (le bien n'en porte pas lui-même) : affiché, JAMAIS écrit sur le
   * bien tant que personne ne le change ni ne désigne de contact
   */
  deLaCopropriete?: true;
}


export function BlocSyndic({ adresse, choisi, onChoisi, peutModifierSyndic = false, ouvertureAuto = true }: {
  adresse: { libelle: string; codePostal: string; commune: string };
  choisi: SyndicChoisi | null;
  onChoisi: (s: SyndicChoisi | null) => void;
  /** 🔴 (Arno, 29/11/2026, 16h49, point 3) la fiche du syndic, ouverte en fenêtre, propose « Modifier » */
  peutModifierSyndic?: boolean;
  /**
   * 🔴🔴 (Arno, 14/12/2026, (D)) « Supprimer cette modale lorsque j'ouvre la page Modifier » : faux → la fenêtre ne s'ouvre JAMAIS d'elle-même (seulement
   * au clic de « Choisir / créer le syndic ») ; vrai (« Nouveau bien », le défaut) : comme avant, une fois quand l'adresse saisie a un syndic connu
   */
  ouvertureAuto?: boolean;
}) {
  /** 🔴 (16h49, point 3) le nom du syndic cliqué : sa fiche en fenêtre, au centre, la saisie du bien intacte dessous */
  const [ficheOuverte, setFicheOuverte] = useState(false);
  const [suggestions, setSuggestions] = useState<SyndicSuggere[]>([]);
  const [modale, setModale] = useState<null | 'recherche'>(null);
  const [fiche, setFiche] = useState<DonneesSyndic | null>(null);
  const [n, setN] = useState(0);
  /** 🔴 (Arno, 29/11/2026, 16h16, point 1) la copropriété de l'adresse : `undefined` lecture en cours, `null` aucune (en base) */
  const [copro, setCopro] = useState<{ cle: string; nom: string | null; syndicId: number | null; gestionnaires: GestionnaireSyndic[]; adresses: string[] } | null | undefined>(undefined);
  /** 🔴 (Arno, 17/11/2026) la fenêtre « Retirer le syndic de ce bien ? » */
  const [retrait, setRetrait] = useState(false);
  /** Les adresses pour lesquelles la modale s'est déjà ouverte d'elle-même (une seule fois chacune). */
  const dejaOuverte = useRef(new Set<string>());
  const adressePrete = adresse.libelle.trim().length >= 5;

  // La SUGGESTION « déjà connu pour cette adresse », 500 ms après la dernière frappe dans l'adresse. Lecture seule.
  useEffect(() => {
    if (!adressePrete) { setSuggestions([]); return; }
    let vivant = true;
    const t = setTimeout(() => {
      const qs = `syndicPourAdresse=${encodeURIComponent(adresse.libelle)}&cp=${encodeURIComponent(adresse.codePostal)}&commune=${encodeURIComponent(adresse.commune)}`;
      void fetch(`${API}?${qs}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: SyndicSuggere[] }>)
        .then((d) => { if (vivant) setSuggestions(d.etat === 'ok' ? [...liste(d.data)] : []); }).catch(() => {});
    }, 500);
    return () => { vivant = false; clearTimeout(t); };
  }, [adresse.libelle, adresse.codePostal, adresse.commune, adressePrete, n]);

  // Arno (17/10/2026) : la suggestion ne passe QUE par la modale — ouverte par la loupe, et AUTOMATIQUEMENT UNE FOIS quand
  // l'adresse correspond à un immeuble qui a déjà un syndic. Le rattachement, lui, attend toujours un clic dans la modale.
  useEffect(() => {
    const cle = `${adresse.libelle.trim().toLowerCase()}|${adresse.codePostal}|${adresse.commune.trim().toLowerCase()}`;
    if (!ouvertureAuto || suggestions.length === 0 || choisi !== null || modale !== null || dejaOuverte.current.has(cle)) return;
    dejaOuverte.current.add(cle);
    setModale('recherche');
  }, [suggestions]); // eslint-disable-line react-hooks/exhaustive-deps

  // Les contacts internes du syndic choisi : la fiche de la Gestion (mêmes données).
  useEffect(() => {
    if (choisi === null) { setFiche(null); return; }
    let vivant = true;
    void fetch(`${API}?syndic=${choisi.id}`, { cache: 'no-store' }).then((r) => r.json() as Promise<{ etat?: string; data?: DonneesSyndic }>)
      .then((d) => { if (vivant) setFiche(d.etat === 'ok' && d.data !== undefined ? d.data : null); }).catch(() => {});
    return () => { vivant = false; };
  }, [choisi?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 🔴 (16h16, point 1) la copropriété de l'adresse, relue quand le syndic ou l'adresse change (lecture seule)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (choisi === null || !adressePrete) { setCopro(null); return; }
    let vivant = true;
    setCopro(undefined);
    void fetch(`/api/admin/gestion/coproprietes/fiche?immeuble=${encodeURIComponent(adresse.libelle.trim())}`, { cache: 'no-store' })
      .then((r) => r.json() as Promise<{ etat?: string; data?: { fiche: { cle: string; libelle: string; declaree: boolean; nom: string | null; syndic: { id: number } | null; gestionnaires: GestionnaireSyndic[]; adresses: { libelle: string }[] } | null } }>)
      .then((d) => { if (!vivant) return; const f = d.etat === 'ok' ? d.data?.fiche ?? null : null;
        setCopro(f === null || !f.declaree ? null : { cle: f.cle, nom: f.nom, syndicId: f.syndic?.id ?? null, gestionnaires: [...liste(f.gestionnaires)],
          adresses: [f.libelle, ...liste(f.adresses).map((x) => x.libelle)] }); })
      .catch(() => { if (vivant) setCopro(null); });
    return () => { vivant = false; };
  }, [choisi?.id, adresse.libelle, adressePrete]); // eslint-disable-line react-hooks/exhaustive-deps
  // la copropriété a DÉJÀ ce syndic : les gestes de la fiche copropriété, immédiats ; sinon les choix gardés pour l'enregistrement du bien
  const immediat = choisi !== null && copro !== undefined && copro !== null && copro.syndicId === choisi.id;
  // 🔴 (Arno, 29/11/2026, 18h20) le choix le plus récent — posé par un geste, puis recalé sur chaque choix redessiné : la liste relue juste après une
  // création (formulaire unique) le voit aussitôt, sans attendre que la page se redessine
  const dernierChoix = useRef<SyndicChoisi | null>(choisi);
  useEffect(() => { dernierChoix.current = choisi; }, [choisi]);
  const accesDiffere: AccesContactsSyndic = {
    chercher: async (q, tous) => {
      const c = dernierChoix.current;
      return c === null ? { etat: 'sans_syndic' } : rechercheDifferee(fiche, { id: c.id, nom: c.nom }, c, q, tous === true);
    },
    poster: async (corps) => {
      const c = dernierChoix.current;
      if (c === null) return { etat: 'refus', motif: 'Choisissez d’abord le syndic.' };
      const r = gesteDiffere(fiche, c.nom, c, corps);
      const suivant = { ...c, contactsIds: r.choix.contactsIds, nouveauxContacts: r.choix.nouveauxContacts, enAttente: r.choix.enAttente }; // (18h20) les créés en attente, gardés
      dernierChoix.current = suivant;
      onChoisi(suivant);
      return r.reponse;
    },
  };
  const ouvrir = (m: 'recherche'): void => { setModale(m); };
  const fermer = (): void => { setModale(null); setN((x) => x + 1); };

  return (
    <div className="loc-pleine loc-syndic" data-syndic>
      <div className="loc-syndic-tete">
        <span className="loc-syndic-mot">Syndic</span>
        {/* 🔴🔴 (Arno, 17/11/2026) UN SEUL BOUTON, à la place de la loupe et du « + » (accord d'Arno) : la recherche d'abord.
            🔴 (Arno, 17/11/2026 : « le bouton « Choisir le syndic » s'appelle désormais « Choisir / créer le syndic » […] Le parcours ne change pas […] Une fois
            un syndic choisi, le bouton garde « Changer de syndic ». ») */}
        <button type="button" className="svv-btn svv-btn-outline svv-btn-trame gst-btn loc-syndic-choisir" title={adressePrete ? 'Chercher le syndic dans l’annuaire (nom, e-mail, téléphone)' : 'Saisissez d’abord l’adresse du bien'}
          disabled={!adressePrete} onClick={() => ouvrir('recherche')} data-choisir-syndic>{choisi === null ? 'Choisir / créer le syndic' : 'Changer de syndic'}</button>
        {!adressePrete && <span className="loc-muet">Saisissez d’abord l’adresse du bien (section « Adresse et situation du bien loué »).</span>}
      </div>

      {/* Le bandeau « déjà connu — Rattacher » sous le champ est RETIRÉ (accord d'Arno, 17/10/2026) : la suggestion passe
          désormais par la modale seule (encadré « Un syndic est déjà connu pour cette adresse » et ses 3 boutons). */}
      {choisi !== null && (
        <div className="loc-syndic-choisi trame-syndic" data-syndic-choisi>
          <p className="loc-syndic-nom">{/* 🔴 (Arno, 29/11/2026, 16h49, point 3) le nom est un lien : la fiche du syndic en fenêtre, au centre ; la fermer rend le formulaire intact */}
            <button type="button" className="loc-syndic-lien" onClick={() => setFicheOuverte(true)} data-syndic-nom-lien title="Ouvrir la fiche du syndic"><strong>{choisi.nom}</strong></button>{choisi.ville ? <span className="loc-muet"> — {choisi.ville}</span> : null}
            {/* 🔴🔴 (Arno, 17/11/2026 : « Le second bouton « Changer de syndic » du bloc du syndic choisi (celui qui vide le choix) est RENOMMÉ « Retirer le
                syndic », avec une fenêtre de confirmation (« Retirer le syndic de ce bien ? Le syndic reste dans l'annuaire. »). Le bouton du haut garde
                « Changer de syndic » (ouvre la recherche). ») */}
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setRetrait(true)} data-retirer-syndic>Retirer le syndic</button></p>
          {/* 🔴 (Arno, 14/12/2026, (D)) d'où vient ce syndic : celui de la copropriété de l'immeuble, comme sur la fiche du bien */}
          {choisi.deLaCopropriete === true && <p className="loc-muet" data-syndic-de-la-copropriete>Le syndic de la copropriété de l’immeuble, comme sur la fiche du bien.</p>}
          <p className="loc-muet" style={{ margin: 0 }}>Rattaché au bien à l’enregistrement (par son immeuble, comme dans la Gestion).</p>
          {/* 🔴🔴 (Arno, 29/11/2026, 16h16, point 1) « à quoi sert la case devant le nom du contact ? » — elle AFFECTAIT le contact à la COPROPRIÉTÉ (jamais au
              bien ; aucun lien contact ↔ bien n'est enregistré ni lu ailleurs). CE QU'IL Y AVAIT : la liste à cases de TOUT l'annuaire du syndic, rien de
              coché, et « + Ajouter un contact » à part. DÉSORMAIS LE bloc « Contact(s) syndic rattaché(s) à cette copropriété » de la fiche copropriété (même
              composant) : la copropriété a déjà CE syndic → ses contacts affectés, tels quels, et les gestes de la fiche (immédiats, même route) ; sinon
              (syndic nouvellement rattaché, copropriété à créer) → les choix sont GARDÉS et appliqués à la copropriété à l'enregistrement du bien. */}
          {copro === undefined ? <p className="gst-info">Chargement des contacts…</p> : immediat && copro !== null ? (
            <div className="loc-syndic-annuaire" data-syndic-annuaire="immediat">
              <style>{CSS_FICHE_COPROPRIETE}</style>{/* le bloc porte les règles de la fiche copropriété (titre, liste, boutons, recherche) : aucune copie */}
              <ContactsSyndicCopropriete immeuble={copro.cle} copropriete={copro.nom ?? ''} syndicNom={choisi.nom} gestionnaires={copro.gestionnaires}
                onChange={(g) => setCopro({ ...copro, gestionnaires: g })} adresses={copro.adresses} />
            </div>
          ) : (
            <div className="loc-syndic-annuaire" data-syndic-annuaire="differe">
              <style>{CSS_FICHE_COPROPRIETE}</style>{/* le bloc porte les règles de la fiche copropriété (titre, liste, boutons, recherche) : aucune copie */}
              <ContactsSyndicCopropriete immeuble={copro?.cle ?? adresse.libelle} syndicNom={choisi.nom}
                gestionnaires={gestionnairesChoisis(fiche, choisi)} onChange={() => {}} acces={accesDiffere} adresses={copro !== null && copro !== undefined ? copro.adresses : [adresse.libelle]} />
              <p className="loc-muet" style={{ margin: 0 }} data-syndic-annuaire-differe>Ces contacts seront affectés à la copropriété à l’enregistrement du bien.</p>
            </div>
          )}
        </div>
      )}

      {ficheOuverte && choisi !== null && <FenetreFicheSyndic id={choisi.id} peutModifier={peutModifierSyndic} onFerme={() => setFicheOuverte(false)} />}
      {retrait && choisi !== null && typeof document !== 'undefined' && createPortal(
        <div className="loc-retrait-syndic-voile" onMouseDown={(e) => { if (e.target === e.currentTarget) setRetrait(false); }}>
          <div className="loc-retrait-syndic" role="alertdialog" aria-modal="true" aria-labelledby="loc-retrait-syndic-titre" data-fenetre-retirer-syndic
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setRetrait(false); } }}>
            <p className="loc-retrait-syndic-titre" id="loc-retrait-syndic-titre">Retirer le syndic de ce bien ?</p>
            <p className="loc-muet loc-retrait-syndic-texte">Le syndic reste dans l’annuaire.</p>
            <div className="loc-retrait-syndic-actions">
              <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setRetrait(false)} autoFocus data-retirer-syndic-non>Annuler</button>
              <button type="button" className="svv-btn svv-btn-primary gst-btn" onClick={() => { setRetrait(false); onChoisi(null); }} data-retirer-syndic-oui>Retirer le syndic</button>
            </div>
          </div>
        </div>,
        document.querySelector('.svv-adm-root') ?? document.body,
      )}

      {modale !== null && typeof document !== 'undefined' && createPortal(
        // 🔴 (Arno, 14/12/2026, (D)) le syndic déjà affiché n'est jamais REPROPOSÉ (« Un syndic est déjà connu… Le rattacher ») : seulement sans syndic
        <FicheSyndic syndicId={null} variante="location" ancienSyndicId={choisi?.id ?? null}
          onChoisi={(x) => onChoisi({ id: x.id, nom: x.nom, ville: x.ville, contactsIds: [], nouveauxContacts: [] })}
          immeubleDepart={{ libelle: adresse.libelle.trim(), codePostal: adresse.codePostal, commune: adresse.commune }}
          onFerme={fermer} />,
        document.querySelector('.svv-adm-root') ?? document.body,
      )}
    </div>
  );
}
