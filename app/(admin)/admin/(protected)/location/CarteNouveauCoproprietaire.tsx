'use client';

import { useCallback, useRef, useState } from 'react';
import { FormulaireCarte, Ligne, type ChampsSaisis } from '../gestion/CartesPersonnes';
import { BadgeCarte, ficheDeChamps } from './SaisieCartes';
import {
  manqueOrigineProprietaire, ORIGINE_PROPRIETAIRE_VIDE, OrigineALaCreation, type CibleOrigineCreation, type SaisieOrigineProprietaire,
} from './ChoixOrigineProprietaire';
import { LEGENDE_AJOUT_COPRO, manquesNouveauCopro, RAPPEL_CARTE_COPRO } from '../../../../lib/location/coproprietaireNouveau';
import { telephoneLisible } from '../../../../lib/gestion/telephoneAffichage';

/**
 * ══ 🔴🔴 « NOUVEAU BIEN » : LA CARTE « + AJOUTER » D'UN COPROPRIÉTAIRE NON CLIENT (Arno, 13/12/2026) ══════════════════════════════════════════
 *
 * « […] en affichant à droite du ou des contacts déjà rattachés (cette case ne s'affiche qu'après avoir sélectionné et rattaché via le moteur de
 * recherche au moins un contact propriétaire) une case du même type que la case "Ajouter" de l'écran Nouveau propriétaire, mais dans le même format
 * que la carte contact à sa gauche, et elle ne se déploie que si on clique sur "Ajouter". On peut alors entrer un nouveau client propriétaire associé
 * à ce nouveau bien. […] Ajouter une légende sous le bouton Ajouter : "(Ajout d'un nouveau copropriétaire non encore client)". »
 *
 * · REPLIÉE : la tuile en pointillés « + Ajouter » de « Nouveau propriétaire » (`loc-ajouter-carte`), à la largeur des cartes propriétaires, la
 *   légende dessous ;
 * · DÉPLOYÉE (« + Ajouter », ou « Modifier » d'un copropriétaire validé) : le formulaire de carte de « Nouveau propriétaire » (`FormulaireCarte`,
 *   exécuté tel quel), son exigence (`manquesNouveauCopro` : le nom, un téléphone ET un e-mail), l'origine du contact dessous (`OrigineALaCreation`,
 *   la même que « + Ajouter un propriétaire » de la Gestion, obligatoire avec la 425), et « Valider » / « Annuler ». « Valider » ne crée rien : la
 *   fiche part avec le bien (« Enregistrer ») ; « Annuler » replie la carte, rien n'est gardé ;
 * · VALIDÉE : une carte au format des cartes propriétaires (téléphone, e-mail), « Nouveau copropriétaire : créé avec le bien », ✕ pour la retirer
 *   (rien n'est encore créé), « Modifier » pour la rouvrir.
 */
export interface NouveauCopro { cle: number; champs: ChampsSaisis; origine: SaisieOrigineProprietaire | null; ouverte: boolean }

/** Ce que « Valider » remet à l'écran : la carte et son origine (`null` : pas d'origine à donner, sans la 425). */
export type ValidationCopro = (champs: ChampsSaisis, origine: SaisieOrigineProprietaire | null) => Promise<void> | void;

/** « Prénom NOM » comme les autres cartes de la Location (civilité, NOM, prénom). */
export const nomDuCopro = (c: ChampsSaisis): string => [c.civilite, (c.nom ?? '').toUpperCase(), c.prenom].filter((x) => (x ?? '').trim() !== '').join(' ');

/** La carte déployée : le formulaire de « Nouveau propriétaire », puis l'origine du contact. */
function FormulaireCopro({ initial, origineInitiale, onValider, onAnnuler }: {
  initial: ChampsSaisis | null; origineInitiale: SaisieOrigineProprietaire | null; onValider: ValidationCopro; onAnnuler: () => void;
}) {
  const origine = useRef<CibleOrigineCreation>({ saisie: origineInitiale ?? ORIGINE_PROPRIETAIRE_VIDE(), disponible: null });
  const poserOrigine = useCallback((c: CibleOrigineCreation) => { origine.current = c; }, []);
  const [refus, setRefus] = useState<string | null>(null);
  return (
    <div className="cp-carte loc-copro-carte" data-copro-formulaire={initial === null ? 'ajout' : 'modification'}>
      <p className="loc-carte-badge"><BadgeCarte cote="proprietaire" sorte="client" /></p>
      <FormulaireCarte p={initial === null ? null : ficheDeChamps(initial)} refus={refus}
        creation={{ titre: initial === null ? 'Nouveau copropriétaire' : 'Modifier le copropriétaire', rappel: RAPPEL_CARTE_COPRO }}
        exigence={manquesNouveauCopro} motValider="Valider"
        /* la carte vit DANS le formulaire du bien : pas de <form> dans un <form> ; « Entrée » valide la carte, jamais le bien */
        imbrique
        onEnregistrer={async (champs) => {
          const o = origine.current;
          const manque = o.disponible === true ? manqueOrigineProprietaire(o.saisie) : null;
          if (manque !== null) { setRefus(`Origine du contact : ${manque}`); return; }
          setRefus(null);
          await onValider(champs, o.disponible === true ? o.saisie : null);
        }}
        onAnnuler={onAnnuler} />
      <OrigineALaCreation initiale={origineInitiale ?? ORIGINE_PROPRIETAIRE_VIDE()} onChange={poserOrigine} />
    </div>
  );
}

/** La carte « + Ajouter » : repliée (la tuile et sa légende), ou déployée (le formulaire). */
export function CarteAjoutCopro({ ouverte, onOuvrir, onAnnuler, onValider }: {
  ouverte: boolean; onOuvrir: () => void; onAnnuler: () => void; onValider: ValidationCopro;
}) {
  if (ouverte) return <FormulaireCopro initial={null} origineInitiale={null} onValider={onValider} onAnnuler={onAnnuler} />;
  return (
    <div className="loc-ajout-copro" data-ajout-copro>
      <button type="button" className="loc-ajouter-carte loc-ajout-copro-bouton" onClick={onOuvrir} data-ajout-copro-bouton>+ Ajouter</button>
      <p className="loc-ajout-copro-legende" data-ajout-copro-legende>{LEGENDE_AJOUT_COPRO}</p>
    </div>
  );
}

/** Un copropriétaire validé (pas encore créé) : au format des cartes propriétaires ; « Modifier » le rouvre sur place. */
export function CarteCoproSaisi({ copro, onModifier, onRetirer, onValider, onAnnuler }: {
  copro: NouveauCopro; onModifier: () => void; onRetirer: () => void; onValider: ValidationCopro; onAnnuler: () => void;
}) {
  if (copro.ouverte) return <FormulaireCopro initial={copro.champs} origineInitiale={copro.origine} onValider={onValider} onAnnuler={onAnnuler} />;
  const nom = nomDuCopro(copro.champs);
  const tel = (copro.champs.coordonnees ?? []).find((k) => k.sorte === 'telephone' && k.valeur.trim() !== '')?.valeur ?? null;
  const mel = (copro.champs.coordonnees ?? []).find((k) => k.sorte === 'email' && k.valeur.trim() !== '')?.valeur ?? null;
  return (
    <article className="cp-carte loc-carte-lue loc-copro-saisi" data-copro-saisi={copro.cle}>
      <header className="cp-tete">
        <div className="cp-tete-mots"><p className="cp-nom">{nom}</p><p className="cp-tete-caps"><BadgeCarte cote="proprietaire" sorte="client" /></p></div>
        <div className="cp-tete-actions"><button type="button" className="cp-icone" aria-label={`Retirer ${nom} de ce bien`}
          title="Retirer ce nouveau copropriétaire (rien n’est encore créé)" onClick={onRetirer}>✕</button></div>
      </header>
      <div className="cp-lignes">
        <Ligne libelle="Téléphone">{tel !== null ? telephoneLisible(tel) : <span className="loc-muet">non renseigné</span>}</Ligne>
        <Ligne libelle="E-mail" tronque infobulle={mel ?? undefined}>{mel ?? <span className="loc-muet">non renseigné</span>}</Ligne>
      </div>
      <p className="loc-muet loc-carte-lien" data-copro-mention>Nouveau copropriétaire : sa fiche est créée avec le bien.</p>
      <button type="button" className="gst-lien-bouton loc-copro-modifier" onClick={onModifier} data-copro-modifier>Modifier</button>
    </article>
  );
}

/** La feuille (jetons --color-svv-* seulement) : la tuile repliée a la largeur des cartes propriétaires ; la légende dessous. */
export const CSS_NOUVEAU_COPRO = `
.loc-ajout-copro{display:flex;flex-direction:column;gap:8px;width:min(24rem,100%);min-width:0;box-sizing:border-box}
.loc-ajout-copro-bouton{flex:1 1 auto}
.loc-ajout-copro-legende{margin:0;text-align:center;font-size:.9rem;font-weight:600;color:var(--color-svv-muted);overflow-wrap:anywhere}
.loc-copro-carte{width:min(30rem,100%);min-width:0;box-sizing:border-box}
.loc-copro-modifier{align-self:flex-start;margin-top:4px}
`;
