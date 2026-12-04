'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { avertissementPlafond, plafondDuDestinataire } from '../../../../lib/suivis/reglagesSuivis';

/** 🔴🔴 (Arno, 03/12/2026) le plafond anti-harcèlement du suivi (fourni par l'écran) : la fenêtre d'écriture avertit, sans jamais bloquer un envoi manuel. */
export const PlafondCtx = createContext<{ plafondMails: number; plafondJours: number } | null>(null);
import type { BrouillonEcran } from '../gestion/Redaction';
import { brouillonMailSyndic, formulePour } from '../../../../lib/gestion/mailSyndic';
import { refusUnLocataireParMail, reponseDuBrouillon } from '../../../../lib/location/mailVingtPourcent';
import { demandeProposee, echeancesDuModele, ligneEquipementsConcernes, MODELES_AVEC_EQUIPEMENTS, pourDuModele, MODELE_DEMANDE_PROPRIETAIRE, MODELES_INFO_PROPRIETAIRE, MODELES_VERS_PROPRIETAIRES, RESERVE_DEMANDE, libelleModeleEntretien, modeleDuRang, modelePour, modeleParDefaut, modelesAppel, modelesDeReserve, RESERVE_APPEL, RESERVES_MODELES, reserveDeLigne, suggestionsDeLaLigne, groupesUnDestinataire, texteModeleEntretien,
  type CleModeleEntretien } from '../../../../lib/location/mailEntretien';
import { rangCourant } from '../../../../lib/location/alerteEntretien';
import { categorieLigne, statutEcheance } from '../../../../lib/location/suiviEntretien';
import type { LigneEntretien } from '../../../../lib/location/suiviEntretien';
import { brouillonNeufDuSuivi, brouillonReponseDuSuivi, ciblesAvecLeBien, MENTION_ENVOI_NON_AUTORISE, type MailVingt } from './MailVingtPourcent';
import { EchangesLigne } from './EchangesVingt';
import { ModuleMailSuivi, TITRE_BIBLIOTHEQUE } from './SuiviMail';
import { ListeChoix } from './ListeChoix';
import { CONFIG_ENTRETIENS, type ConfigSuivi } from '../../../../lib/suivis/configSuivis';
import { categorieDesEcheances } from '../../../../lib/suivis/moteurSuivi';
import { libelleModeleSuivi, modeleDuRangSuivi, modelesProposesSuivi, reservesDeCategorie, texteModeleSuivi, titreReserveSuivi, type BienDuModele, type CleSuiviAnnuel } from '../../../../lib/suivis/modelesSuivis';
import { ajoutesDeLaReserve, aSaPlaceDOrigine, estClePerso, libelleDuModele, pastilleDeCategorie, profilDuModele, texteDuModele, type Bibliotheque } from '../../../../lib/suivis/modelesMail';
import { useBibliotheque } from './bibliothequeClient';

/**
 * 🔴🔴 (Arno, 01/12/2026, 21h28) LE BROUILLON D'UN MODÈLE D'UN SUIVI ANNUEL : à UNE personne (le locataire de la ligne, ou un propriétaire du bien), la formule
 * d'appel et la signature de nos autres mails, le texte du modèle du suivi ; la marque de la ligne avec le suivi (le serveur la revérifie). PUR.
 */
export function brouillonDuModeleSuivi(base: BrouillonEcran, l: LigneEntretien, suivi: CleSuiviAnnuel, cle: string, aujourdhui: string,
  signature: { texte?: string | null; html?: string | null }, rang: number | undefined, d: { emails: readonly string[] } & ({ locataireId: number } | { proprietaireId: number }),
  /** 🔴🔴 (Arno, 02/12/2026, 10h42 — 3a et « a ») taxe foncière : {liste} (tous les biens en attente du propriétaire, le bien de la ligne en tête), {année} */
  tf?: { biens: readonly (BienDuModele & { lotId: number })[]; annee: number },
  /** 🔴 (03/12/2026) la bibliothèque du suivi : un modèle modifié ou ajouté prend son texte enregistré ; absente : le texte du code */ biblio: Bibliotheque | null = null): BrouillonEcran {
  const dS = { logement: l.logement ?? `Bien ${l.lotId}`, echeance: l.echeances[0]?.dateAnniversaire ?? null, aujourdhui, rang, ...(tf !== undefined ? { biens: tf.biens, annee: tf.annee } : {}) };
  const { objet, texte } = (biblio !== null ? texteDuModele(suivi, cle, dS, biblio) : null) ?? texteModeleSuivi(suivi, cle as never, dS);
  const civilites = base.appel?.civilites ?? {};
  const a = [...d.emails];
  const formule = formulePour(a, civilites);
  const c = brouillonMailSyndic({ objet, surlignage: null, corps: `${formule}\n\n${texte}\n\n\n` }, signature);
  const personne = 'locataireId' in d ? { locataireId: d.locataireId } : { proprietaireId: d.proprietaireId };
  const autres = tf === undefined ? [] : tf.biens.map((b) => b.lotId).filter((x) => x !== l.lotId);
  return { ...base, id: null, a, cc: [], cci: [], objet: c.objet, corps: c.corps, corpsHtml: c.corpsHtml, surlignageObjet: null,
    appel: { formule, civilites }, entretien: { lotId: l.lotId, ...personne, modele: cle, suivi, ...(tf !== undefined ? { annee: tf.annee } : {}), ...(autres.length > 0 ? { lotIds: autres } : {}) } };
}

/**
 * 🔴🔴 (Arno, 02/12/2026, 10h42 — 3a) TAXE FONCIÈRE : les biens en attente d'un propriétaire pour l'année — ceux dont il est propriétaire et dont l'avis de
 * l'année n'est pas reçu ; le bien de la ligne en tête (toujours listé). « (actuellement vacant) » : aucun locataire en place. PUR.
 */
export function biensEnAttenteTf(l: LigneEntretien, lignes: readonly LigneEntretien[], proprietaireId: number, annee: number): (BienDuModele & { lotId: number })[] {
  const recu = (x: LigneEntretien): boolean => x.realisations.some((r) => (r.dateAnniversaire ?? '').slice(0, 4) === String(annee));
  const bien = (x: LigneEntretien) => ({ lotId: x.lotId, logement: x.logement ?? `Bien ${x.lotId}`, ...(x.contacts?.vacant === true ? { vacant: true } : {}) });
  const autres = lignes.filter((x) => x.lotId !== l.lotId && x.pour === 'proprietaire' && (x.proprietaires ?? []).some((p) => p.id === proprietaireId) && !recu(x))
    .sort((a, b) => (a.logement ?? '').localeCompare(b.logement ?? '', 'fr'));
  return [bien(l), ...autres.map(bien)];
}

/**
 * ══ 🔴🔴 SUIVI DES ENTRETIENS — LA BOÎTE MAIL ANNEXE D'UNE LIGNE (Arno, 01/12/2026, 11h34, lot E2) ══════════════════════════════════════════════════════
 * « exactement comme pour le suivi des 20 % » : le module d'envoi partagé (`ModuleMailSuivi`, celui du 20 %), la conversation de la ligne (`EchangesLigne` :
 * mails envoyés et reçus, « Répondre », lu / non lu), un mail = un destinataire (le locataire de la ligne seul), le bien de la ligne pour seule cible.
 * Chaque mail parti d'ici ouvre une NOUVELLE conversation (brouillon neuf, jamais une réponse) ; ses réponses en héritent à la relève (le rattachement « suite »).
 * ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */

/** 🔴 la Location n'écrit pas : « Envoyer un mail » mène à la ligne sur l'écran Gestion › Entretiens, module déplié. */
/** 🔴 (Arno, 01/12/2026, 21h04) `proprietaireId` : le propriétaire de l'appel noté, pour un modèle qui lui est adressé (« Suite à appel — … (propriétaire) »). */
export const lienMailEntretienGestion = (cle: string, modele: CleModeleEntretien | null = null, proprietaireId: number | null = null,
  /** 🔴 (21h28) l'écran du suivi dans la Gestion (absent : « entretiens ») */ ecran = 'entretiens'): string =>
  `/admin/gestion?ecran=${ecran}&entretienMail=${encodeURIComponent(cle)}${modele !== null ? `&entretienModele=${modele}` : ''}${
    modele !== null && proprietaireId !== null && MODELES_VERS_PROPRIETAIRES.includes(modele) ? `&entretienProprietaire=${proprietaireId}` : ''}`;

/** Le brouillon d'un modèle : au seul locataire de la ligne, formule d'appel et signature de nos autres mails, texte du modèle (dates et entretiens). PUR. */
/** 🔴 (lot F2) le rang d'alerte d'une ligne : le plus haut de ses échéances dépassées (0 : rien de dépassé). PUR. */
export const rangDeLaLigne = (l: Pick<LigneEntretien, 'echeances'>, aujourdhui: string): number =>
  Math.max(0, ...l.echeances.filter((e) => e.dateAnniversaire !== null && statutEcheance(e, aujourdhui) === 'depasse').map((e) => rangCourant(e.dateAnniversaire!, aujourdhui)));
/** Le modèle conseillé : dépassé → le modèle de son rang ; alerte → « Relance » ; sinon le « Rappel ». PUR. */
export const modeleConseille = (l: Pick<LigneEntretien, 'echeances' | 'pour'>, aujourdhui: string): CleModeleEntretien => {
  const pour = l.pour ?? 'locataire';
  const d = modeleParDefaut(l, aujourdhui);
  return d === 'depasse' ? modeleDuRang(Math.max(1, rangDeLaLigne(l, aujourdhui)), pour) : modelePour(d, pour);
};

/** 🔴 (Arno, 01/12/2026, 19h09) le libellé du sélecteur de modèles : celui du composant commun (`SuiviMail`). */
export { TITRE_BIBLIOTHEQUE };
export const AUCUN_PROPRIETAIRE_EN_FICHE = 'Aucun propriétaire en fiche — à renseigner dans la fiche du bien';

/** 🔴 (Arno, 01/12/2026, 19h48) le DESTINATAIRE de chaque modèle de la bibliothèque (« p_… » : le propriétaire ; sinon le locataire), pour sa couleur. PUR. */
export const avecDestinataire = <T extends { id: string }>(options: readonly T[]): (T & { destinataire: 'proprietaire' | 'locataire' })[] =>
  options.map((o) => ({ ...o, destinataire: pourDuModele(o.id) }));

export function brouillonDuModeleEntretien(base: BrouillonEcran, l: LigneEntretien, cle: CleModeleEntretien, aujourdhui: string,
  signature: { texte?: string | null; html?: string | null }, rang?: number,
  /** 🔴 (18h04) « Demande au propriétaire » : CE propriétaire (un mail par propriétaire) */ proprietaire?: { id: number; emails: readonly string[] },
  /** 🔴 (03/12/2026) la bibliothèque du suivi (un modèle modifié ou ajouté : son texte enregistré) */ biblio: Bibliotheque | null = null): BrouillonEcran {
  const dE = { logement: l.logement ?? `Bien ${l.lotId}`, echeances: estClePerso(cle) ? [...l.echeances] : echeancesDuModele(cle, l, aujourdhui), aujourdhui, rang: rang ?? Math.max(1, rangDeLaLigne(l, aujourdhui)) };
  const { objet, texte } = (biblio !== null ? texteDuModele('entretiens', cle, dE, biblio) : null) ?? texteModeleEntretien(cle, dE);
  const civilites = base.appel?.civilites ?? {};
  const a = proprietaire !== undefined ? [...proprietaire.emails] : [...l.locataire.emails];
  const formule = formulePour(a, civilites);
  // la marque : la ligne (le locataire, ou le propriétaire d'un bien vacant) ; pour la demande, le propriétaire destinataire en plus
  const marque = proprietaire === undefined ? personneDe(l)
    : l.pour === 'proprietaire' ? { proprietaireId: proprietaire.id } : { locataireId: l.locataire.locataireId, proprietaireId: proprietaire.id };
  // 🔴 (20h56) la ligne « Équipement(s) concerné(s) » en gras dans le mail
  const c = brouillonMailSyndic({ objet, surlignage: null, corps: `${formule}\n\n${texte}\n\n\n` }, signature,
    MODELES_AVEC_EQUIPEMENTS.includes(cle) ? [ligneEquipementsConcernes(echeancesDuModele(cle, l, aujourdhui))] : []);
  return { ...base, id: null, a, cc: [], cci: [], objet: c.objet, corps: c.corps, corpsHtml: c.corpsHtml, surlignageObjet: null,
    appel: { formule, civilites }, entretien: { lotId: l.lotId, ...marque, modele: cle } };
}

/** 🔴 (16h20) le destinataire de la marque : le locataire, ou le propriétaire d'un bien vacant. */
const personneDe = (l: Pick<LigneEntretien, 'pour' | 'locataire'>): { locataireId: number } | { proprietaireId: number } =>
  (l.pour === 'proprietaire' ? { proprietaireId: l.locataire.locataireId } : { locataireId: l.locataire.locataireId });
const marqueDe = (l: LigneEntretien, modele: string | null = null, suivi: CleSuiviAnnuel | null = null): Pick<BrouillonEcran, 'entretien'> =>
  ({ entretien: { lotId: l.lotId, ...personneDe(l), modele, ...(suivi !== null ? { suivi } : {}) } as NonNullable<BrouillonEcran['entretien']> });

/** Le bouton « Envoyer un mail » de la ligne et, sous le bloc gris, la conversation puis le module quand il est ouvert. */
export function useMailEntretien(l: LigneEntretien, aujourdhui: string, mail: MailVingt | null | undefined, ouvertInitial: boolean, onRelire?: () => void,
  /** 🔴 (lot F2) le rang du lien de l'alerte : la fenêtre s'ouvre sur le modèle de ce rang */ rangInitial: number | null = null,
  /** 🔴 (01/12/2026, 15h54) un modèle désigné par le lien (venu de la Location, après « Noter un appel ») */ modeleInitialLien: CleModeleEntretien | null = null,
  /** 🔴 (21h04) le propriétaire de l'appel, venu par le lien avec un modèle au propriétaire */ proprietaireInitialLien: number | null = null,
  /** 🔴🔴 (21h28) le suivi de la ligne (le moteur commun) ; absent : les Entretiens */ cfg: ConfigSuivi = CONFIG_ENTRETIENS,
  /** 🔴🔴 (Arno, 02/12/2026, 10h42 — 3a) taxe foncière : les lignes de l'écran (les autres biens du propriétaire, pour {liste}) */ lignesDuSuivi: readonly LigneEntretien[] = []) {
  const sa: CleSuiviAnnuel | null = cfg.cle === 'entretiens' ? null : cfg.cle;
  // 🔴🔴 (Arno, 03/12/2026) la bibliothèque du suivi : ses modèles supprimés disparaissent de la liste, ses modèles ajoutés y entrent dans LEUR catégorie (1a),
  //    un modèle modifié prend son texte enregistré (2a) ; tant qu'elle n'est pas lue : les modèles d'origine, comme avant
  const biblio = useBibliotheque(sa ?? 'entretiens');
  // 🔴🔴 (04/12/2026) un modèle d'origine dont la catégorie a changé quitte son groupe d'origine : il est proposé dans sa nouvelle catégorie (`ajoutesDeLaReserve`)
  const vivant = (cle: string): boolean => aSaPlaceDOrigine(sa ?? 'entretiens', cle, biblio);
  const avecPastille = <T extends { id: string }>(l: T[]): T[] => l.map((o) => { const p = profilDuModele(sa ?? 'entretiens', o.id, biblio); return p === undefined ? o : { ...o, pastille: pastilleDeCategorie(p.reserve, sa ?? 'entretiens') }; });
  // 🔴🔴 (Arno, 02/12/2026, « a ») taxe foncière : {année} choisie dans la fenêtre — par défaut celle de l'échéance de la ligne ; 2026 reste possible à la main
  const anneeLigne = Number((l.echeances[0]?.dateAnniversaire ?? aujourdhui).slice(0, 4));
  const [anneeTf, setAnneeTf] = useState(anneeLigne);
  const anneesTf = Array.from({ length: Math.max(anneeLigne, Number(aujourdhui.slice(0, 4))) - 2026 + 1 }, (_, i) => 2026 + i);
  const [modeleDuLien, setModeleDuLien] = useState<{ cle: CleModeleEntretien; rang: number } | null>(modeleInitialLien !== null ? { cle: modeleInitialLien, rang: Math.max(1, rangDeLaLigne(l, aujourdhui)) }
    : rangInitial !== null && rangInitial >= 1 ? { cle: (sa !== null ? modeleDuRangSuivi(sa, rangInitial) : modeleDuRang(rangInitial, l.pour ?? 'locataire')) as CleModeleEntretien, rang: rangInitial } : null);
  // 🔴 (Arno, 01/12/2026, 15h54) ouvrir la fenêtre sur un modèle, à la demande (après « Noter un appel ») : une fenêtre neuve
  const [generation, setGeneration] = useState(0);
  // 🔴 (19h48) le propriétaire désigné par « Noter un appel » (la proposition ne s'adresse qu'à lui) ; `null` : tous les propriétaires
  const [proprietaireCible, setProprietaireCible] = useState<number | null>(proprietaireInitialLien);
  // 🔴🔴 (Arno, 03/12/2026) le plafond anti-harcèlement du suivi
  const plafond = useContext(PlafondCtx);
  const ouvrirAvecModele = (cle: CleModeleEntretien, proprietaireId: number | null = null): void => {
    if (mail == null) return;
    setProprietaireCible(proprietaireId);
    setReponse(null); setModeleDuLien({ cle, rang: Math.max(1, rangDeLaLigne(l, aujourdhui)) }); setGeneration((g) => g + 1); setMailOuvert(true);
  };
  const [mailOuvert, setMailOuvert] = useState(ouvertInitial && mail != null);
  const [fermetureMail, setFermetureMail] = useState(0);
  // 🔴 (Arno, 01/12/2026, 19h09) « Envoyer un mail » : la fenêtre s'ouvre et la page défile jusqu'au HAUT du bloc (la bibliothèque, puis « Nouveau message »)
  // (arrivé par un lien — l'alerte, la Location — la fenêtre s'ouvre d'office : même défilement, après celui qui amène la ligne)
  const [defiler, setDefiler] = useState(ouvertInitial ? 1 : 0);
  useEffect(() => {
    if (defiler === 0) return;
    const haut = (doux: boolean): void => {
      const animer = doux && typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      document.querySelector(`[data-ent-mail="${l.cle}"]`)?.scrollIntoView?.({ block: 'start', behavior: animer ? 'smooth' : 'auto' });
    };
    // une première fois à l'ouverture ; une seconde quand la fenêtre d'écriture a fini de se monter (elle place le curseur dans son champ, ce qui fait défiler)
    const t1 = setTimeout(() => haut(true), 140);
    const t2 = setTimeout(() => haut(false), 900);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [defiler]); // eslint-disable-line react-hooks/exhaustive-deps
  const [reponse, setReponse] = useState<{ b: BrouillonEcran; n: number } | null>(null);
  const [maintenant] = useState(() => new Date());
  // la réserve du SERVEUR ; une ligne venue d'ailleurs sans elle (aperçu) : la même règle, sur la date du serveur
  const reserveAffichee = l.reserve !== undefined ? l.reserve : reserveDeLigne(l, aujourdhui);
  // 🔴🔴 (21h28) un suivi annuel : SA bibliothèque (réserves de la catégorie), SES destinataires (le locataire ; ou chaque propriétaire qui a une adresse)
  const categorieSuivi = sa === null ? null : categorieDesEcheances(l.echeances, aujourdhui, cfg.regles.joursAlerte);
  const destinatairesSuivi: ({ emails: readonly string[] } & ({ locataireId: number } | { proprietaireId: number }))[] = sa === null ? []
    : cfg.destinataire === 'proprietaire' ? (l.proprietaires ?? []).filter((p) => p.emails.length > 0).map((p) => ({ proprietaireId: p.id, emails: p.emails }))
      : l.locataire.emails.length > 0 ? [{ locataireId: l.locataire.locataireId, emails: l.locataire.emails }] : [];
  // 🔴 (18h04) « Demande au propriétaire » : la ligne en « Date à renseigner » ; ses destinataires (le propriétaire d'une ligne vacante : lui seul)
  const destinatairesDemande = (l.pour === 'proprietaire' ? (l.proprietaires ?? []).filter((p) => p.id === l.locataire.locataireId) : (l.proprietaires ?? []))
    .filter((p) => p.emails.length > 0);
  // 🔴🔴 (Arno, 01/12/2026, 19h09) TOUJOURS visible en « Date à renseigner » ; grisée, et dit pourquoi, s'il n'y a personne à qui l'adresser
  const demande = demandeProposee(categorieLigne(l, aujourdhui));
  const appelAuProprietaire = demande && l.pour !== 'proprietaire';
  const demandeBloquee = demande && destinatairesDemande.length === 0;
  const motifDemandeBloquee = (l.proprietaires ?? []).length === 0 ? AUCUN_PROPRIETAIRE_EN_FICHE : 'Aucune adresse e-mail du propriétaire — à renseigner dans la fiche du bien';
  // 🔴 (Arno, 01/12/2026, 18h04, remplace 17h29) « utiliser le vrai rouge pour la trame de fond avec le texte en blanc » : le style PARTAGÉ des boutons
  //    principaux (« Enregistrer les modifications », « Relever maintenant ») — .svv-btn-primary, aucune copie
  const bouton = mail === undefined
    ? <a className="svv-btn svv-btn-primary gst-btn vgp-envoyer-mail" href={lienMailEntretienGestion(l.cle, null, null, cfg.ecranGestion)} data-ent-envoyer-mail={l.cle}
      title={`Ouvre cette ligne sur l’écran Gestion › « ${cfg.titre} », module d’envoi déplié`}>Envoyer un mail</a>
    : <button type="button" className="svv-btn svv-btn-primary gst-btn vgp-envoyer-mail" data-ent-envoyer-mail={l.cle} aria-expanded={mailOuvert}
      disabled={mail === null} title={mail === null ? `${MENTION_ENVOI_NON_AUTORISE} (ou mise à jour de la base manquante).` : undefined}
      onClick={() => { if (mailOuvert) setFermetureMail((n) => n + 1); else { setReponse(null); setModeleDuLien(null); setMailOuvert(true); setDefiler((n) => n + 1); } }}>Envoyer un mail</button>;
  // 🔴 (Arno, 01/12/2026, 14h59) séparés : la conversation va dans le bloc « Échanges » (rangée des trois blocs), la fenêtre d'écriture sous les coordonnées
  const echanges = <>
    <EchangesLigne l={l} maintenant={maintenant} onLu={onRelire} libelleModele={(m: string | null) => (biblio !== null ? libelleDuModele(sa ?? 'entretiens', m, biblio) : sa !== null ? libelleModeleSuivi(sa, m) : libelleModeleEntretien(m))} sansTitre
      onRepondre={mail != null ? (voie, m, filId, corps) => {
        setReponse((r) => ({ b: brouillonReponseDuSuivi(l, mail.contexte, voie, m, filId, corps, marqueDe(l, null, sa)), n: (r?.n ?? 0) + 1 }));
        setMailOuvert(true);
      } : undefined} />
  </>;
  const module = <>
    {mailOuvert && mail != null && plafond !== null && plafondDuDestinataire(l.mails ?? [], aujourdhui, plafond).atteint && (
      <p className="loc-alerte loc-alerte--orange" role="status" data-avertissement-plafond>⚠ {avertissementPlafond(plafondDuDestinataire(l.mails ?? [], aujourdhui, plafond).nombre, plafond)} L’envoi reste possible.</p>)}
    {mailOuvert && mail != null && <ModuleMailSuivi key={`${reponse?.n ?? 0}:${generation}`} donnees={{ 'data-ent-mail': l.cle }} mail={mail} fermeture={fermetureMail}
      // 🔴 (Arno, 01/12/2026, 17h29) « Classer ce mail » : sans la phrase du 20 % (« … non modifiable ici. ») ; « Rattaché — {adresse} » reste
      noteVerrou={null}
      reponse={reponse?.b ?? null} onFermer={() => { setMailOuvert(false); setFermetureMail(0); setReponse(null); setModeleDuLien(null); onRelire?.(); }}
      modeleInitial={reponse === null ? modeleDuLien?.cle ?? null : null}
      brouillonNeuf={() => brouillonNeufDuSuivi(l, mail.contexte, marqueDe(l, null, sa))}
      // 🔴 (Arno, 01/12/2026, 15h35) SEULEMENT la réserve de la ligne, décidée par le serveur (`l.reserve`) ; aucune : message libre seul
      // 🔴 (Arno, 01/12/2026, 15h54) + la réserve « Suite à un appel », un groupe à part, dans les cinq catégories
      // 🔴 (16h20) les modèles du DESTINATAIRE de la ligne : locataire, ou propriétaire d'un bien vacant
      // 🔴 (Arno, 01/12/2026, 18h04) + « Demande au propriétaire », SEULEMENT en « Date à renseigner », s'il y a un propriétaire à qui écrire
      // 🔴🔴 (Arno, 03/12/2026) + la pastille de la catégorie de chaque modèle (la couleur du bandeau de l'écran du suivi)
      options={avecPastille(sa !== null ? avecDestinataire([...modelesProposesSuivi(sa, categorieSuivi!).filter((m) => vivant(m.cle)),
          ...ajoutesDeLaReserve(biblio, reservesDeCategorie(categorieSuivi!), cfg.destinataire).map((m) => ({ cle: m.cle, libelle: m.nom, groupe: titreReserveSuivi(sa, m.reserve) }))]
          .map((m) => ({ id: m.cle, libelle: m.libelle, groupe: m.groupe,
          ...(destinatairesSuivi.length === 0 ? { bloque: true, mention: ` — ${cfg.destinataire === 'proprietaire' ? ((l.proprietaires ?? []).length === 0 ? AUCUN_PROPRIETAIRE_EN_FICHE : 'Aucune adresse e-mail du propriétaire — à renseigner dans la fiche du bien') : 'adresse e-mail manquante'}` } : {}) })))
        : avecDestinataire([...(demande ? [...(vivant(MODELE_DEMANDE_PROPRIETAIRE.cle) ? [{ id: MODELE_DEMANDE_PROPRIETAIRE.cle, libelle: MODELE_DEMANDE_PROPRIETAIRE.libelle }] : []),
          ...ajoutesDeLaReserve(biblio, ['demande'], 'proprietaire').map((m) => ({ id: m.cle, libelle: m.nom }))].map((m) => ({ ...m, groupe: RESERVE_DEMANDE.titre,
          ...(demandeBloquee ? { bloque: true, mention: ` — ${motifDemandeBloquee}` } : {}) })) : []),
        ...modelesDeReserve(reserveAffichee, l.pour ?? 'locataire').filter((m) => vivant(m.cle)).map((m) => ({ id: m.cle, libelle: m.libelle, groupe: RESERVES_MODELES[reserveAffichee!].titre })),
        ...(reserveAffichee !== null ? ajoutesDeLaReserve(biblio, [reserveAffichee], l.pour ?? 'locataire').map((m) => ({ id: m.cle, libelle: m.nom, groupe: RESERVES_MODELES[reserveAffichee].titre })) : []),
        // 🔴🔴 (Arno, 01/12/2026, 19h48) en « Date à renseigner », sur la ligne d'un locataire : « Suite à un appel » AU PROPRIÉTAIRE (recherche d'information),
        //    à la place des versions locataire ; ailleurs, et pour un bien vacant, inchangé
        ...(appelAuProprietaire
          ? [...MODELES_INFO_PROPRIETAIRE.filter((m) => vivant(m.cle)).map((m) => ({ id: m.cle, libelle: m.libelle })), ...ajoutesDeLaReserve(biblio, ['appel'], 'proprietaire').map((m) => ({ id: m.cle, libelle: m.nom }))]
            .map((m) => ({ ...m, groupe: RESERVE_APPEL.titre, ...(demandeBloquee ? { bloque: true, mention: ` — ${motifDemandeBloquee}` } : {}) }))
          : [...modelesAppel(l.pour ?? 'locataire').filter((m) => vivant(m.cle)).map((m) => ({ id: m.cle, libelle: m.libelle, groupe: RESERVE_APPEL.titre })),
            ...ajoutesDeLaReserve(biblio, ['appel'], l.pour ?? 'locataire').map((m) => ({ id: m.cle, libelle: m.nom, groupe: RESERVE_APPEL.titre }))])]))}
      // 🔴 (Arno, 01/12/2026, 19h09) exactement « Bibliothèque de mails pré-remplis » : les réserves restent les GROUPES de la liste
      titreModeles={TITRE_BIBLIOTHEQUE}
      // 🔴🔴 (Arno, 01/12/2026, 19h48) « surligner les messages pré-remplis en rouge lorsqu'ils sont adressés aux propriétaires […] et en vert pour toutes les
      //    autres catégories qui s'adressent aux locataires » : la couleur suit le DESTINATAIRE du modèle (le message libre reste neutre)
      legende={<p className="legende-destinataires" data-ent-legende-destinataires><span className="legende-rouge">rouge</span> : propriétaire · <span className="legende-vert">vert</span> : locataire</p>}
      choisirModele={async (cle, base) => ({ modele: cle, brouillons: sa !== null
        ? destinatairesSuivi.filter((d) => proprietaireCible === null || !('proprietaireId' in d) || d.proprietaireId === proprietaireCible)
          .map((d) => brouillonDuModeleSuivi(base, l, sa, cle, aujourdhui, { texte: mail.contexte.signature, html: mail.contexte.signatureHtml }, modeleDuLien?.cle === cle ? modeleDuLien.rang : undefined, d,
            sa === 'taxe_fonciere' && 'proprietaireId' in d ? { biens: biensEnAttenteTf(l, lignesDuSuivi, d.proprietaireId, anneeTf), annee: anneeTf } : undefined, biblio))
        : MODELES_VERS_PROPRIETAIRES.includes(cle as CleModeleEntretien) || (estClePerso(cle) && cle.startsWith('p_') && l.pour !== 'proprietaire')
        // un mail = un destinataire : un brouillon par propriétaire, adressé à lui seul (🔴 19h48 : celui de l'appel noté, s'il est désigné)
        ? destinatairesDemande.filter((p) => proprietaireCible === null || p.id === proprietaireCible)
          .map((p) => brouillonDuModeleEntretien(base, l, cle as CleModeleEntretien, aujourdhui, { texte: mail.contexte.signature, html: mail.contexte.signatureHtml }, undefined, p, biblio))
        : [brouillonDuModeleEntretien(base, l, cle as CleModeleEntretien, aujourdhui,
        { texte: mail.contexte.signature, html: mail.contexte.signatureHtml }, modeleDuLien?.cle === cle ? modeleDuLien.rang : undefined, undefined, biblio)] })}
      aide={() => sa === 'taxe_fonciere'
        ? <span className="loc-muet vgp-aide" data-ent-aide-suivi={sa}>
          {/* 🔴🔴 (Arno, 02/12/2026, « a ») l'année de l'avis, choisie ici AVANT le modèle (2026 comprise) ; {liste} : tous les biens en attente du propriétaire */}
          <span className="ent-annee-tf" data-ent-annee-tf>Année de l’avis{' '}
            <ListeChoix options={anneesTf.map((a) => ({ id: String(a), libelle: String(a) }))} valeur={String(anneeTf)} vide={null}
              onChange={(v) => { if (/^\d{4}$/.test(v)) setAnneeTf(Number(v)); }} libelle="Année de l’avis de taxe foncière" donnees={{ 'data-ent-annee-tf-choix': '' }} /></span>
          <span className="ent-annee-tf-aide">Choisissez l’année, puis le modèle : il liste tous les biens en attente de ce propriétaire pour l’année, et la conversation est rattachée à chacun. Un mail par propriétaire. Rien ne part sans « Envoyer ».</span></span>
        : sa !== null
        ? <span className="loc-muet vgp-aide" data-ent-aide-suivi={sa}>Bibliothèque « {cfg.titre} » : demande initiale, {categorieSuivi === 'depasse' ? 'relances de la date dépassée' : categorieSuivi === 'alerte' || categorieSuivi === 'a_venir' ? 'rappels' : 'aucun rappel tant que la date n’est pas connue'}, mails « Suite à un appel », ou un message libre. Un mail par {cfg.destinataire === 'proprietaire' ? 'propriétaire' : 'locataire'}. Rien ne part sans « Envoyer ».</span>
        : reserveAffichee === null
        ? <span className="loc-muet vgp-aide" data-ent-sans-modele>{demande ? <>Date à renseigner : « {MODELE_DEMANDE_PROPRIETAIRE.libelle} » (un mail par propriétaire), les mails « Suite à un appel », ou un message libre.</> : <>Date à renseigner ou entretien à jour : seuls les mails « Suite à un appel », ou un message libre. Un mail par {l.pour === 'proprietaire' ? 'propriétaire' : 'locataire'}.</>} Rien ne part sans « Envoyer ».</span>
        : <span className="loc-muet vgp-aide" data-ent-modele-conseille={modeleConseille(l, aujourdhui)}>
        Modèle conseillé : « {libelleModeleEntretien(modeleConseille(l, aujourdhui))} ». Le modèle remplace le message en cours ; destinataires et texte restent modifiables.
        Un mail par {l.pour === 'proprietaire' ? 'propriétaire' : 'locataire'}. Rien ne part sans « Envoyer ».</span>}
      // 🔴 (Arno, 02/12/2026, 01h16) « un mail = un destinataire » : toutes les personnes de la ligne, y compris celles des colonnes LOCATAIRE / PROPRIÉTAIRE(S)
      refus={(b) => refusUnLocataireParMail(groupesUnDestinataire(l), [...b.a, ...b.cc, ...b.cci], reponseDuBrouillon(b))}
      lotFiche={l.lotId} verrou={l.logement ?? `Bien ${l.lotId}`}
      // 🔴🔴 (Arno, 02/12/2026, 01h16) le champ « À » propose les locataires en place ET les propriétaires du bien, avec leur nom et leur rôle
      filtreSuggestions={(g) => suggestionsDeLaLigne(g, l.contacts, l.locataire.emails)}
      normaliser={(nb, x) => ({ ...nb, cibles: ciblesAvecLeBien(nb.cibles, l) as BrouillonEcran['cibles'], interne: false, entretien: x.entretien ?? marqueDe(l, null, sa).entretien })} />}
  </>;
  return { bouton, echanges, module, suite: <>{echanges}{module}</>, ouvrirAvecModele };
}
