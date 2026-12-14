'use client';

import { useEffect, useRef, useState } from 'react';
import type { ResultatPortefeuille } from '../../../../lib/location/recherchePortefeuille';
import type { BienDuProprietaire } from '../../../../lib/location/complement/selecteur';
import { EtatLecture, useLecture } from './commun';
import { CadreComplement, SelecteurComplement } from './SelecteurComplement';
import { BoutonFaireDemande } from './BoutonFaireDemande';

/**
 * ══ 🔴🔴 « FAIRE UNE DEMANDE DE COMPLÉMENT PROPRIÉTAIRE » DEPUIS L'ÉCRAN COMPLÉMENTS (Arno, 14/12/2026) ═══════════════════════════════════════════════
 *
 * ARNO : « Il faudrait aussi pouvoir le faire depuis l'écran Compléments propriétaires, avec un bouton "Faire une demande de complément propriétaire" :
 * on sélectionne le propriétaire via un champ de recherche habituel (filtre à chaque caractère, comme l'annuaire) ; s'il a plusieurs biens, on
 * sélectionne le bien ; puis on affiche les informations manquantes avec le fonctionnement décrit. »
 *
 *   ① le propriétaire : le champ de recherche de la Location (« Nouveau bien »), qui se filtre à chaque caractère dès le deuxième ;
 *   ② le bien : ses biens actuels (adresse et type) ; un seul : choisi d'office ;
 *   ③ le sélecteur de la fiche du bien, ce propriétaire pour destinataire (le même mécanisme, la même création).
 */
type Choisi = Pick<ResultatPortefeuille, 'id' | 'titre' | 'detail'>;
type LectureBiens = { etat: 'charge' } | { etat: 'erreur'; message: string } | { etat: 'ok'; data: BienDuProprietaire[] };

/** Le bouton du haut de l'écran Compléments ; `onEnvoye` : la liste du suivi se relit (« Sollicités au total », « En attente »). */
export function BoutonDemandeComplement({ onEnvoye }: { onEnvoye: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      {/* 🔴 (Arno, 14/12/2026) le MÊME bouton que la fiche du bien et « Modifier le bien » (un composant, une classe) */}
      <BoutonFaireDemande ouvert={ouvert} onClick={() => setOuvert(true)} donnees={{ 'data-cpls-faire-demande': '' }} />
      {ouvert && <FenetreDemandeComplement onFermer={() => setOuvert(false)} onEnvoye={onEnvoye} />}
    </>
  );
}

export function FenetreDemandeComplement({ onFermer, onEnvoye }: { onFermer: () => void; onEnvoye: () => void }) {
  const [proprietaire, setProprietaire] = useState<Choisi | null>(null);
  const [bien, setBien] = useState<BienDuProprietaire | null>(null);
  const [biens, setBiens] = useState<LectureBiens | null>(null);
  // la réponse d'un propriétaire qu'on a quitté entre-temps est ignorée
  const enCours = useRef<number | null>(null);
  const choisirProprietaire = (r: Choisi): void => {
    setProprietaire(r); setBien(null); setBiens({ etat: 'charge' }); enCours.current = r.id;
    fetch(`/api/admin/location/complement?biensProprietaire=${r.id}`, { cache: 'no-store' })
      .then(async (res) => {
        const j = (await res.json().catch(() => null)) as { etat?: string; data?: BienDuProprietaire[]; motif?: string } | null;
        if (enCours.current !== r.id) return;
        if (res.ok && j?.etat === 'ok' && Array.isArray(j.data)) {
          setBiens({ etat: 'ok', data: j.data });
          if (j.data.length === 1) setBien(j.data[0]!);
        } else setBiens({ etat: 'erreur', message: j?.motif ?? (res.status === 403 ? 'Le droit « Location » est nécessaire.' : 'Lecture impossible : réessayez dans un instant.') });
      })
      .catch(() => { if (enCours.current === r.id) setBiens({ etat: 'erreur', message: 'Le serveur n’a pas répondu : réessayez dans un instant.' }); });
  };
  const changerProprietaire = (): void => { enCours.current = null; setProprietaire(null); setBien(null); setBiens(null); };
  const plusieurs = biens?.etat === 'ok' && biens.data.length > 1;

  // ③ le bien choisi : le sélecteur, ce propriétaire pour destinataire
  if (proprietaire !== null && bien !== null) {
    return (
      <SelecteurComplement lotId={bien.id} proprietaireId={proprietaire.id} origine="ecran_complements" onFermer={onFermer} onEnvoye={() => onEnvoye()}
        avant={(
          <p className="csel-choisi" data-csel-choisi>Propriétaire : <strong>{proprietaire.titre}</strong> · Bien : <strong>{bien.adresse ?? 'adresse non renseignée'}</strong>
            {' '}<span className="loc-muet">({bien.type})</span>{' '}
            <button type="button" className="gst-lien-bouton" onClick={() => (plusieurs ? setBien(null) : changerProprietaire())} data-csel-changer>Changer</button></p>
        )} />
    );
  }
  return (
    <CadreComplement titre="Faire une demande de complément propriétaire" onFermer={onFermer} repere="recherche"
      pied={<button type="button" className="svv-btn svv-btn-outline gst-btn" onClick={onFermer} data-csel-annuler>Annuler</button>}>
      {proprietaire === null ? <RechercheProprietaire onChoisir={choisirProprietaire} /> : (
        <section className="cpl-bloc" data-csel-etape="bien">
          <h3>Le bien</h3>
          <p className="csel-choisi">Propriétaire : <strong>{proprietaire.titre}</strong>{' '}
            <button type="button" className="gst-lien-bouton" onClick={changerProprietaire} data-csel-changer-proprietaire>Changer</button></p>
          {biens?.etat === 'charge' && <p className="cplm-note">Lecture de ses biens…</p>}
          {biens?.etat === 'erreur' && <p className="cp-refus" role="alert" data-csel-erreur>{biens.message}</p>}
          {biens?.etat === 'ok' && biens.data.length === 0 && (
            <p className="cp-refus" role="alert" data-csel-aucun-bien>Ce propriétaire n’a aucun bien dans le portefeuille : il n’y a rien à lui demander pour un bien.</p>
          )}
          {biens?.etat === 'ok' && biens.data.length > 1 && (
            <>
              <p className="cplm-note">Il a {biens.data.length} biens : choisissez celui pour lequel demander les informations.</p>
              <ul className="loc-choix" data-csel-biens>
                {biens.data.map((b) => (
                  <li key={b.id}><button type="button" onClick={() => setBien(b)} data-csel-bien-choix={b.id}>
                    <span><strong>{b.adresse ?? 'Adresse non renseignée'}</strong></span><span className="loc-muet">{b.type}</span></button></li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </CadreComplement>
  );
}

/** ① La recherche de la Location (« Nouveau bien ») : la liste se filtre à chaque caractère, dès le deuxième. */
function RechercheProprietaire({ onChoisir }: { onChoisir: (r: Choisi) => void }) {
  const [texte, setTexte] = useState('');
  const [terme, setTerme] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerme(texte.trim()), 200); return () => clearTimeout(t); }, [texte]);
  const recherche = useLecture<ResultatPortefeuille[]>(terme.length >= 2 ? `proprietairesRecherche=${encodeURIComponent(terme)}` : null);
  return (
    <section className="cpl-bloc" data-csel-etape="proprietaire">
      <h3>Le propriétaire</h3>
      <label className="loc-recherche" aria-label="Chercher un propriétaire">
        <span aria-hidden="true">🔎</span>
        <input type="search" autoFocus value={texte} onChange={(e) => setTexte(e.target.value)}
          placeholder="Chercher un propriétaire : nom, prénom, téléphone, e-mail, ou adresse d’un bien du portefeuille" data-csel-recherche />
      </label>
      {terme.length < 2 ? <p className="cplm-note">Tapez au moins deux caractères : la liste se filtre à chaque caractère.</p>
        : recherche.etat.etat !== 'ok' ? <EtatLecture etat={recherche.etat} />
          : recherche.etat.data.length === 0 ? <p className="loc-muet" data-csel-aucun-resultat>Aucun propriétaire ne correspond à « {terme} ».</p> : (
            <ul className="loc-choix" data-csel-resultats>
              {recherche.etat.data.map((r) => (
                <li key={r.id}><button type="button" onClick={() => onChoisir(r)} data-csel-proprietaire={r.id}>
                  <span><strong>{r.titre}</strong></span><span className="loc-muet">{r.detail ?? ''}</span></button></li>
              ))}
            </ul>
          )}
    </section>
  );
}
