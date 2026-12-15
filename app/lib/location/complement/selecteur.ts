/**
 * ══ 🔴🔴 « COMPLÉMENT PROPRIÉTAIRE » À TOUT MOMENT — LE SÉLECTEUR D'INFORMATIONS (Arno, 14/12/2026). MODULE PUR, client et serveur. ══════════════
 *
 * ARNO : « afficher l'ensemble des informations manquantes de la fiche bien et pouvoir les sélectionner indépendamment les unes des autres pour faire
 * des demandes ciblées, sans demander obligatoirement l'intégralité. Par défaut aucune information n'est cochée ; il faut cocher manuellement. Mais il
 * faut aussi un bouton en haut du formulaire "Demander toutes les informations" qui coche tout d'un seul clic. »
 *
 *   · la liste : TOUTES les informations manquantes (même calcul que la création d'une demande), regroupées comme la fiche, la page et le mail
 *     (`groupesRubriques`) ; celles qui ne se demandent jamais au propriétaire restent visibles, « À compléter par l'agence », sans case ;
 *   · rien n'est coché au départ ; « Demander toutes les informations » coche tout, un second clic « Tout décocher » ;
 *   · le compteur « N informations demandées » ; l'envoi reste inactif (la raison écrite) tant que rien n'est coché.
 * La modale de fin de « Nouveau bien » (une case par bloc, cochée par défaut, saisie sur place) ne change pas.
 */
import type { Famille } from '../bienComplet';
import { BADGE_COMPLEMENTAIRE, descripteur, estEnvoyable, estRetiree, groupesRubriques, morceauxLibelle, TITRE_IDENTITE_INTERNE, type DescripteurChamp } from './catalogue';
import type { AgoConnues } from './agoConnues';

/* ── Ce que la lecture du sélecteur rend (`selecteurRepo.ts`, route `?selecteur=1&lot=`) : les types vivent ICI, client et serveur les partagent ── */
export interface ProprietaireSelecteur {
  id: number; nom: string; prenom: string | null; civilite: string | null;
  /** la civilité de la fiche suffit-elle au mail (« Bonjour Monsieur … ») ? sinon, à choisir avant d'envoyer */
  civiliteConnue: boolean;
  /** ses adresses, la principale en tête */
  emails: string[];
  /** SES champs d'identité manquants (prénom, adresse de résidence, téléphone, e-mail) : un destinataire ne reçoit que les siens */
  manques: string[];
}
export interface DemandeOuverte { id: number; statut: string; creeLe: string; destinataire: string }
/** 🔴 (écran Compléments) un bien du propriétaire choisi : son adresse et son type (« Logement — Appartement ») */
export interface BienDuProprietaire { id: number; adresse: string | null; type: string }
export interface SelecteurDuLot {
  disponible: boolean; motifIndisponible: string | null; copieA: string | null;
  lot: { id: number; adresse: string | null; famille: Famille | null };
  /** les propriétaires actuels du bien, le principal d'abord */
  proprietaires: ProprietaireSelecteur[];
  /** ce qui manque au bien, annexes comprises (envoyable ou non) */
  manquesBien: string[];
  /**
   * 🔴🔴 (Arno, 14/12/2026) ce qui se PROPOSE même quand la fiche l'a (la dernière et la prochaine AGO : « pour pouvoir le redemander chaque année ») : une
   * case, jamais cochée par « Demander toutes les informations » ; absent : rien (une lecture d'avant)
   */
  proposees?: string[];
  /**
   * 🔴🔴 (Arno, 14/12/2026) les AGO connues de la COPROPRIÉTÉ, en tête du bloc AGO ; `null` / absent : rien à dire (aucun immeuble, lecture d'avant).
   * Elles remplacent les notes « sur la fiche : … » sous les cases (retirées : « la date figure déjà dans l'en-tête du bloc », Arno, nuit du 14/12)
   */
  ago?: AgoConnues | null;
  /** les demandes auxquelles le propriétaire peut encore répondre (en attente, retour partiel) */
  demandesOuvertes: DemandeOuverte[];
}

export interface InfoSelecteur {
  /** la première clé (repère de la case) */
  cle: string;
  /** 🔴 les clés que cette case demande : une seule, ou une PAIRE indissociable (la taxe foncière : montant et année, écrits ensemble au « Valider ») */
  cles: string[];
  libelle: string; demandable: boolean;
  /** 🔴🔴 (Arno, 14/12/2026 : « chaque ligne indique pourquoi on ne la demande pas ») une ligne du bloc « À compléter par l'agence » : pourquoi */
  pourquoi?: string;
  /** 🔴 (14/12/2026) cochée par « Demander toutes les informations » (elle MANQUE) ; faux : proposée seulement (la fiche l'a déjà) */
  parDefaut: boolean;
}

/**
 * 🔴 (14/12/2026) LES PAIRES : deux informations qui ne se valident qu'ensemble ne se demandent qu'ensemble — sinon la réponse arriverait sans sa moitié
 * et « Valider » la refuserait (« La taxe foncière se valide avec son année »). Une case, un libellé. Elles manquent toujours ensemble (un même avis).
 */
export const PAIRES_INDISSOCIABLES: readonly { cles: readonly [string, string]; libelle: string }[] = [
  { cles: ['taxeFonciereMontant', 'taxeFonciereAnnee'], libelle: 'Taxe foncière : montant et année du dernier avis' },
];
/**
 * 🔴🔴 (Arno, 14/12/2026) le décompte de charges : ses rubriques (la date de l'AGO qui l'a validé, le document) vont ensemble — UNE seule case. 🔴🔴 (Arno,
 * 15/12/2026) plus d'« exercice concerné » : la date de clôture des comptes s'y ajoute SEULEMENT quand la copropriété ne l'a pas. PUR.
 */
export const libelleCaseDecompte = (cles: readonly string[]): string => `Décompte de charges annuel : ${cles.includes('decompteCloture')
  ? 'date de clôture des comptes, ' : ''}date de l’AGO qui l’a validé, document`;
export interface GroupeSelecteur {
  /** unique : le bloc, ou « annexe_<repère> » */
  groupe: string;
  titre: string;
  /** l'intitulé ROUGE d'une annexe (« Annexe — Parking ») */
  intitule: string | null;
  sousGroupes: { titre: string | null; infos: InfoSelecteur[] }[];
  /** 🔴 (14/12/2026) le bloc « À compléter par l'agence » : jamais de case, une phrase d'aide sous son titre */
  agence?: true;
  aide?: string;
  /** 🔴🔴 (Arno, 14/12/2026) le bloc « Demande de décompte de charges annuelle » : HORS FICHE DU BIEN — distinct, en dernier, son badge */
  complementaire?: true;
  badge?: string;
}

/**
 * ══ 🔴🔴 LE BLOC « À COMPLÉTER PAR L'AGENCE » (Arno, 14/12/2026 : « À quoi sert ce bloc ? […] ne garde que les informations vraiment internes ; chaque
 * ligne indique pourquoi on ne la demande pas ; le bloc n'apparaît pas s'il est vide ») — CE QU'IL Y AVAIT : chaque information interne restait dans son
 * groupe, sans case, marquée « À compléter par l'agence » (« Entretien à prévoir » y était : il se demande désormais). DÉSORMAIS : un bloc à part, en
 * dernier, sa phrase d'aide, et pour chaque ligne la raison.
 */
export const TITRE_BLOC_AGENCE = 'À compléter par l’agence';
export const AIDE_BLOC_AGENCE = 'Informations que l’agence renseigne elle-même ; elles ne sont pas envoyées au propriétaire.';

/** Le premier choix du rythme et du plafond (Arno : « par défaut une relance tous les 2 jours et 5 relances au maximum »). */
export const RYTHME_DEFAUT = 2;
export const PLAFOND_DEFAUT = '5';
export const MOT_FICHE_COMPLETE = 'La fiche de ce bien est complète';
export const MOT_TOUT_DEMANDER = 'Demander toutes les informations';
export const MOT_TOUT_DECOCHER = 'Tout décocher';

/** Les informations manquantes du destinataire (ses champs d'identité) et du bien, regroupées comme la fiche. PUR. */
export function groupesSelecteur(o: { manquesProprietaire: readonly string[]; manquesBien: readonly string[]; famille: Famille | null; nomProprietaire: string;
  /** 🔴 (14/12/2026) proposées même quand la fiche les a (jamais cochées par « tout demander ») */
  proposees?: readonly string[] }): GroupeSelecteur[] {
  const manquent = new Set([...o.manquesProprietaire, ...o.manquesBien]);
  const proposees = (o.proposees ?? []).filter((c) => !manquent.has(c));
  const plus = (i: Omit<InfoSelecteur, 'parDefaut'>): InfoSelecteur => ({ ...i, parDefaut: i.cles.every((c) => manquent.has(c)) });
  const infos = (champs: readonly DescripteurChamp[]): InfoSelecteur[] => {
    const r: InfoSelecteur[] = [];
    for (const d of champs) {
      // 🔴🔴 (Arno, 14-15/12/2026) le décompte de charges : UNE case pour toutes ses rubriques (jamais une rubrique retirée)
      if (d.bloc === 'decompte') {
        const cles = champs.filter((x) => x.bloc === 'decompte' && !estRetiree(x.cle)).map((x) => x.cle);
        if (cles[0] === d.cle) r.push(plus({ cle: d.cle, cles, libelle: libelleCaseDecompte(cles), demandable: cles.every(estEnvoyable) }));
        continue;
      }
      const paire = PAIRES_INDISSOCIABLES.find((p) => p.cles.includes(d.cle));
      if (paire !== undefined && paire.cles.every((c) => champs.some((x) => x.cle === c))) {
        if (paire.cles[0] === d.cle) r.push(plus({ cle: d.cle, cles: [...paire.cles], libelle: paire.libelle, demandable: paire.cles.every(estEnvoyable) }));
        continue;
      }
      r.push(plus({ cle: d.cle, cles: [d.cle], libelle: d.libelle, demandable: estEnvoyable(d.cle) }));
    }
    return r;
  };
  const agence: InfoSelecteur[] = [];
  const groupes: GroupeSelecteur[] = groupesRubriques([...o.manquesProprietaire, ...o.manquesBien, ...proposees], { famille: o.famille }).map((g) => ({
    ...(g.bloc === 'decompte' ? { complementaire: true as const, badge: BADGE_COMPLEMENTAIRE } : {}),
    groupe: g.groupe,
    titre: g.bloc === 'identite' ? `${TITRE_IDENTITE_INTERNE} — ${o.nomProprietaire}` : g.titre,
    intitule: g.intitule,
    sousGroupes: (g.sousGroupes !== undefined
      ? g.sousGroupes.map((s) => ({ titre: s.titre, infos: infos(s.champs) }))
      : [{ titre: null, infos: infos(g.champs) }])
      // une information interne quitte son groupe pour le bloc de l'agence (avec sa raison)
      .map((s) => {
        for (const i of s.infos.filter((x) => !x.demandable)) {
          const d = descripteur(i.cle);
          agence.push({ ...i, pourquoi: d?.pourquoiAgence ?? d?.raison ?? 'Une information interne à l’agence.' });
        }
        return { ...s, infos: s.infos.filter((x) => x.demandable) };
      })
      .filter((s) => s.infos.length > 0),
  })).filter((g) => g.sousGroupes.length > 0);
  // 🔴🔴 (Arno, 14/12/2026) l'ordre : les blocs de la fiche, celui de l'agence, puis — TOUT EN BAS — le décompte (hors fiche du bien)
  const fiche = groupes.filter((g) => g.complementaire !== true);
  const horsFiche = groupes.filter((g) => g.complementaire === true);
  return [...fiche,
    ...(agence.length === 0 ? [] : [{ groupe: 'agence', titre: TITRE_BLOC_AGENCE, intitule: null, agence: true as const, aide: AIDE_BLOC_AGENCE, sousGroupes: [{ titre: null, infos: agence }] }]),
    ...horsFiche];
}

/** Les clés qui se demandent (celles des cases), dans l'ordre de la liste. PUR. */
export const demandablesDe = (groupes: readonly GroupeSelecteur[]): string[] =>
  groupes.flatMap((g) => g.sousGroupes.flatMap((s) => s.infos.filter((i) => i.demandable).flatMap((i) => i.cles)));
/** 🔴 (14/12/2026) Les clés que « Demander toutes les informations » coche : celles qui MANQUENT (jamais une information seulement proposée). PUR. */
export const parDefautDe = (groupes: readonly GroupeSelecteur[]): string[] =>
  groupes.flatMap((g) => g.sousGroupes.flatMap((s) => s.infos.filter((i) => i.demandable && i.parDefaut).flatMap((i) => i.cles)));
/**
 * 🔴 (14/12/2026) « Demander toutes les informations » : coche tout ce qui manque, en GARDANT ce qui a été coché à la main (une information proposée) ; tout
 * coché, « Tout décocher » vide la liste. Dans l'ordre de la liste. PUR.
 */
export const basculerToutParDefaut = (cochees: readonly string[], parDefaut: readonly string[], demandables: readonly string[]): string[] =>
  (toutCoche(cochees, parDefaut) ? [] : demandables.filter((c) => parDefaut.includes(c) || cochees.includes(c)));

/** Les cases cochées (une paire compte pour UNE information) : le nombre que dit le compteur. PUR. */
export const casesCochees = (groupes: readonly GroupeSelecteur[], cochees: readonly string[]): number =>
  groupes.flatMap((g) => g.sousGroupes.flatMap((s) => s.infos)).filter((i) => i.demandable && i.cles.every((c) => cochees.includes(c))).length;

/** Une case cochée ? (toutes ses clés) PUR. */
export const caseCochee = (i: Pick<InfoSelecteur, 'cles'>, cochees: readonly string[]): boolean => i.cles.every((c) => cochees.includes(c));

/** Le compteur : « Aucune information demandée », « 1 information demandée », « N informations demandées ». PUR. */
export const libelleCompteur = (n: number): string => (n === 0 ? 'Aucune information demandée' : n === 1 ? '1 information demandée' : `${n} informations demandées`);

/** Toutes les cases sont-elles cochées ? (aucune case : non) PUR. */
export const toutCoche = (cochees: readonly string[], demandables: readonly string[]): boolean =>
  demandables.length > 0 && demandables.every((c) => cochees.includes(c));

/** « Demander toutes les informations » : tout cocher ; déjà tout coché, « Tout décocher ». Rend la nouvelle liste, dans l'ordre de la liste. PUR. */
export const basculerTout = (cochees: readonly string[], demandables: readonly string[]): string[] => (toutCoche(cochees, demandables) ? [] : [...demandables]);

/** Une case (une clé, ou les deux d'une paire) : cochée ↔ décochée ; l'ordre de la liste est gardé. PUR. */
export const basculerUne = (cochees: readonly string[], cles: string | readonly string[], demandables: readonly string[]): string[] => {
  const ks = typeof cles === 'string' ? [cles] : cles;
  return ks.every((k) => cochees.includes(k)) ? cochees.filter((c) => !ks.includes(c)) : demandables.filter((c) => ks.includes(c) || cochees.includes(c));
};

/** 🔴 (14/12/2026) la provenance d'une demande, dite dans l'historique de sa ligne (« Demande créée · … · depuis la fiche du bien »). PUR. */
export const PROVENANCES_DEMANDE: Readonly<Record<string, string>> = {
  fiche_bien: 'depuis la fiche du bien', ecran_complements: 'depuis l’écran Compléments propriétaires',
};
export const provenanceDemande = (detail: Readonly<Record<string, unknown>> | null | undefined): string | null =>
  typeof detail?.origine === 'string' ? PROVENANCES_DEMANDE[detail.origine] ?? null : null;

/** L'intitulé en morceaux (« ordinaire » en rouge, comme partout ailleurs). PUR. */
export const morceauxInfo = (i: Pick<InfoSelecteur, 'libelle'>) => morceauxLibelle(i.libelle);

export const MOTIF_SANS_EMAIL = 'Ce propriétaire n’a pas d’adresse e-mail : ajoutez-en une sur sa fiche pour lui envoyer une demande.';
export const MOTIF_CIVILITE = 'Choisissez la civilité du propriétaire (Monsieur, Madame ou Société) : le mail le salue par son nom.';
export const MOTIF_RIEN_COCHE = 'Cochez au moins une information à demander.';
export const MOTIF_DESTINATAIRE = 'Choisissez d’abord le propriétaire à qui envoyer la demande (un seul).';
export const MOTIF_RIEN_DEMANDABLE = 'Aucune de ces informations ne se demande au propriétaire : elles sont à compléter par l’agence.';

/** Pourquoi l'envoi est inactif (la raison écrite près du bouton) ; `null` : il peut partir. PUR. */
export function raisonPasEnvoi(o: {
  disponible: boolean; motifIndisponible: string | null; destinataire: { emails: readonly string[]; civiliteConnue: boolean } | null;
  civiliteChoisie: string | null; cochees: readonly string[]; nbDemandables: number;
}): string | null {
  if (!o.disponible) return o.motifIndisponible ?? 'La page sécurisée n’est pas en service.';
  if (o.destinataire === null) return MOTIF_DESTINATAIRE;
  if (o.destinataire.emails.length === 0) return MOTIF_SANS_EMAIL;
  if (o.nbDemandables === 0) return MOTIF_RIEN_DEMANDABLE;
  if (!o.destinataire.civiliteConnue && o.civiliteChoisie === null) return MOTIF_CIVILITE;
  if (o.cochees.length === 0) return MOTIF_RIEN_COCHE;
  return null;
}
