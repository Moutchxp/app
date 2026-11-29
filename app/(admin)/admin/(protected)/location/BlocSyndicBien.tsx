'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { API, liste } from './commun';
import { ContactEnModification, CSS_FICHE_SYNDIC, EpureeContexte, FicheSyndic } from '../gestion/FicheSyndic';
import { nouveauAuClic } from '../gestion/ContactsSyndicCopropriete';
import type { EditionContact } from '../../../../lib/gestion/syndics';
import { contactsPourDoublonDeLaFiche, idDeCleDoublon } from '../../../../lib/gestion/doublonEmailSyndic';
import type { FicheSyndic as DonneesSyndic } from '../../../../lib/gestion/syndics';
import { nouveauContactDuFormulaire, type NouveauContactSyndic, type SyndicSuggere } from '../../../../lib/location/syndicLocation';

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
}


export function BlocSyndic({ adresse, choisi, onChoisi }: {
  adresse: { libelle: string; codePostal: string; commune: string };
  choisi: SyndicChoisi | null;
  onChoisi: (s: SyndicChoisi | null) => void;
}) {
  const [suggestions, setSuggestions] = useState<SyndicSuggere[]>([]);
  const [modale, setModale] = useState<null | 'recherche'>(null);
  const [fiche, setFiche] = useState<DonneesSyndic | null>(null);
  const [ajout, setAjout] = useState<EditionContact | null>(null);
  const [motif, setMotif] = useState<string | null>(null);
  const [n, setN] = useState(0);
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
    if (suggestions.length === 0 || choisi !== null || modale !== null || dejaOuverte.current.has(cle)) return;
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

  const ouvrir = (m: 'recherche'): void => { setModale(m); };
  const fermer = (): void => { setModale(null); setN((x) => x + 1); };

  return (
    <div className="loc-pleine loc-syndic" data-syndic>
      <div className="loc-syndic-tete">
        <span className="loc-syndic-mot">Syndic</span>
        {/* 🔴🔴 (Arno, 17/11/2026) UN SEUL BOUTON, à la place de la loupe et du « + » (accord d'Arno) : la recherche d'abord.
            🔴 (Arno, 17/11/2026 : « le bouton « Choisir le syndic » s'appelle désormais « Choisir / créer le syndic » […] Le parcours ne change pas […] Une fois
            un syndic choisi, le bouton garde « Changer de syndic ». ») */}
        <button type="button" className="svv-btn svv-btn-outline gst-btn loc-syndic-choisir" title={adressePrete ? 'Chercher le syndic dans l’annuaire (nom, e-mail, téléphone)' : 'Saisissez d’abord l’adresse du bien'}
          disabled={!adressePrete} onClick={() => ouvrir('recherche')} data-choisir-syndic>{choisi === null ? 'Choisir / créer le syndic' : 'Changer de syndic'}</button>
        {!adressePrete && <span className="loc-muet">Saisissez d’abord l’adresse du bien (section « Adresse et situation »).</span>}
      </div>

      {/* Le bandeau « déjà connu — Rattacher » sous le champ est RETIRÉ (accord d'Arno, 17/10/2026) : la suggestion passe
          désormais par la modale seule (encadré « Un syndic est déjà connu pour cette adresse » et ses 3 boutons). */}
      {choisi !== null && (
        <div className="loc-syndic-choisi trame-syndic" data-syndic-choisi>
          <p className="loc-syndic-nom"><strong>{choisi.nom}</strong>{choisi.ville ? <span className="loc-muet"> — {choisi.ville}</span> : null}
            {/* 🔴🔴 (Arno, 17/11/2026 : « Le second bouton « Changer de syndic » du bloc du syndic choisi (celui qui vide le choix) est RENOMMÉ « Retirer le
                syndic », avec une fenêtre de confirmation (« Retirer le syndic de ce bien ? Le syndic reste dans l'annuaire. »). Le bouton du haut garde
                « Changer de syndic » (ouvre la recherche). ») */}
            <button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={() => setRetrait(true)} data-retirer-syndic>Retirer le syndic</button></p>
          <p className="loc-muet" style={{ margin: 0 }}>Rattaché au bien à l’enregistrement (par son immeuble, comme dans la Gestion). Ses contacts pour ce bien :</p>
          {fiche === null ? <p className="gst-info">Chargement des contacts…</p> : liste(fiche.contacts).length === 0
            ? <p className="loc-muet" style={{ margin: 0 }}>Aucun contact interne connu pour ce syndic.</p> : (
              <ul className="loc-syndic-contacts">
                {liste(fiche.contacts).map((c) => (
                  <li key={c.id}><label>
                    <input type="checkbox" checked={choisi.contactsIds.includes(c.id)}
                      onChange={(e) => onChoisi({ ...choisi, contactsIds: e.target.checked ? [...choisi.contactsIds, c.id] : choisi.contactsIds.filter((x) => x !== c.id) })} />
                    <span><strong>{[c.civilite, c.prenom, c.nom].filter((x) => x).join(' ') || 'Contact'}</strong>{c.titre ? ` · ${c.titre}` : ''}
                      <small className="loc-muet"> {liste(c.coordonnees).map((k) => k.valeur).join(' · ')}</small></span>
                  </label></li>
                ))}
              </ul>
            )}
          {choisi.nouveauxContacts.length > 0 && (
            <ul className="loc-puces">
              {choisi.nouveauxContacts.map((c, i) => (
                <li key={`${c.nom}-${i}`} className="loc-puce loc-puce--contact">
                  <span>{[c.civilite, c.prenom, (c.nom ?? '').toUpperCase()].filter((x) => x).join(' ')}{c.fonction ? <small> · {c.fonction}</small> : null} <small>· nouveau</small></span>
                  <button type="button" aria-label={`Retirer ${c.nom ?? ''}`} onClick={() => onChoisi({ ...choisi, nouveauxContacts: choisi.nouveauxContacts.filter((_, j) => j !== i) })}>✕</button>
                </li>
              ))}
            </ul>
          )}
          {/* 🔴🔴 (Arno, 29/11/2026, 14h48, point 3) « + Ajouter un contact » ouvre LE composant d'édition de contact de la fiche syndic, épuré (3e392de7 /
              29b828c8), avec le contrôle de doublon d'e-mail (13322138) sur les contacts de CE syndic : Titre (postes + « Personnalisé… »), Civilité,
              Prénom, Nom, téléphones et e-mails multiples libellés. Il part avec le bien, par la fonction de création de la fiche copropriété
              (`creerContactSyndic`). CE QU'IL Y AVAIT : six champs à plat (un téléphone, un e-mail, une fonction en liste libre). */}
          {ajout === null ? (
            <button type="button" className="loc-ajouter-contact-syndic" onClick={() => { setAjout(nouveauAuClic('', false)); setMotif(null); }} data-ajouter-contact-syndic-bien>+ Ajouter un contact</button>
          ) : (
            <div className="loc-syndic-ajout fsy-epuree" data-ajout-contact-syndic>
              <style>{CSS_FICHE_SYNDIC}</style>
              <EpureeContexte.Provider value>
                <ContactEnModification e={ajout} origine={ajout.depart ?? null} adresses={[]}
                  rattacheTexte={`Rejoint l’annuaire de ${choisi.nom} et sera désigné pour ce bien, à l’enregistrement du bien.`}
                  autresDuSyndic={fiche === null ? [] : contactsPourDoublonDeLaFiche(fiche)} syndicNom={choisi.nom}
                  onUtiliserExistant={(cle) => {
                    // « Utiliser ce contact existant » : il est DÉSIGNÉ pour ce bien (rien n'est créé)
                    const id = idDeCleDoublon(cle);
                    if (id !== null && !choisi.contactsIds.includes(id)) onChoisi({ ...choisi, contactsIds: [...choisi.contactsIds, id] });
                    setAjout(null);
                  }}
                  onChange={(b) => setAjout({ ...ajout, brouillon: b })} onAnnuler={() => setAjout(null)}
                  onValider={(p) => { onChoisi({ ...choisi, nouveauxContacts: [...choisi.nouveauxContacts, nouveauContactDuFormulaire(p ? { ...ajout.brouillon, ...p } : ajout.brouillon)] }); setAjout(null); }} />
              </EpureeContexte.Provider>
              {motif !== null && <p className="cp-refus" role="alert">{motif}</p>}
            </div>
          )}
        </div>
      )}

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
        <FicheSyndic syndicId={null} variante="location"
          onChoisi={(x) => onChoisi({ id: x.id, nom: x.nom, ville: x.ville, contactsIds: [], nouveauxContacts: [] })}
          immeubleDepart={{ libelle: adresse.libelle.trim(), codePostal: adresse.codePostal, commune: adresse.commune }}
          onFerme={fermer} />,
        document.querySelector('.svv-adm-root') ?? document.body,
      )}
    </div>
  );
}
