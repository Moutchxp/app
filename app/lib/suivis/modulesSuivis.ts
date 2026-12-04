/**
 * ══ 🔴🔴 L'INTERRUPTEUR PAR MODULE DES SUIVIS (Arno, 02/12/2026, 10h34) — LES RÈGLES. PUR (l'écran le lit). ═══════════════════════════════════════════════════
 * « pouvoir désactiver module par module le service : une fois la page ouverte, un bouton coulissant en haut à droite avec 2 positions, inactif en rouge et
 * actif en vert. Actif : les boutons raccourcis affichent les pastilles rouges avec les chiffres d'alerte ; inactif : on remplace les pastilles par une
 * pastille grise avec une croix à l'intérieur pour indiquer que ce service est inactif. »
 *   · ACTIF par défaut pour tous (aucune ligne en base) ; réservé aux administrateurs, côté serveur ; journalisé (auteur de la session, date) ;
 *   · INACTIF : pastille grise à croix (« Suivi inactif »), plus de coloration rouge d'alerte, exclu de toute somme de pastilles ; AUCUN envoi automatique ni
 *     alerte interne du module (contrôlé au moment de chaque envoi, quel que soit l'interrupteur des Paramètres) ; la page reste consultable, l'envoi manuel,
 *     « Justificatif reçu », « Noter un appel » et la saisie restent possibles ; rien n'est supprimé ni masqué ;
 *   · retour à ACTIF : pastilles et colorations reviennent ; les interrupteurs des Paramètres sont ceux d'avant (jamais modifiés).
 * ⚠️ AUCUN IMPORT QUI TIRE `pg`.
 */
export const MODULES_SUIVI = ['vingt_pourcent', 'entretiens', 'assurance_locataire', 'assurance_pno', 'taxe_fonciere'] as const;
export type ModuleSuivi = (typeof MODULES_SUIVI)[number];
export const estModuleSuivi = (x: unknown): x is ModuleSuivi => typeof x === 'string' && (MODULES_SUIVI as readonly string[]).includes(x);

export const TITRES_MODULES: Readonly<Record<ModuleSuivi, string>> = { vingt_pourcent: '20 % à restituer', entretiens: 'Entretiens', assurance_locataire: 'Assurance locataire',
  assurance_pno: 'Assurance PNO', taxe_fonciere: 'Taxe foncière' };

export interface EtatModuleSuivi { actif: boolean; poseLe: string | null; posePar: string | null }
export interface ModulesSuivisLus {
  disponible: boolean; peutModifier: boolean; modules: Record<ModuleSuivi, EtatModuleSuivi & { journal: { le: string; actif: boolean; par: string }[] }>;
  /** 🔴🔴 (04/12/2026) les deux interrupteurs de chaque suivi (① premier mail, ② relances) — le mode d'automatisation ; absent : non lu */
  automatisation?: Partial<Record<ModuleSuivi, { premier: boolean; relances: boolean }>>;
}

export const INFOBULLE_SUIVI_INACTIF = 'Suivi inactif';
export const BANDEAU_SUIVI_INACTIF = 'Suivi inactif — aucun envoi automatique';
/** La question de la fenêtre de confirmation. PUR. */
export const questionModule = (m: ModuleSuivi, actif: boolean): string => (actif
  ? `Réactiver le suivi « ${TITRES_MODULES[m]} » ?`
  : `Désactiver le suivi « ${TITRES_MODULES[m]} » ?`);
/** Le texte de la fenêtre de confirmation (Arno : « Aucun envoi automatique ni alerte ne partira pour ce module ; les données sont conservées. »). PUR. */
export const texteConfirmationModule = (actif: boolean): string => (actif
  ? 'Les pastilles et les colorations reviennent ; les envois automatiques reprennent selon les interrupteurs des Paramètres, qui n’ont pas été modifiés.'
  : 'Aucun envoi automatique ni alerte ne partira pour ce module ; les données sont conservées.');

/** L'évènement qui fait relire l'état des modules (les boutons raccourcis, le bouton coulissant). */
export const EVENEMENT_MODULES_SUIVI = 'svav-modules-suivi-modifies';
export const API_MODULES_SUIVI = '/api/admin/suivis/modules';
