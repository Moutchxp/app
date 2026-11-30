import { honorairesDuFormulaire, motEcart, planHonorairesLigne, type EcartHonoraire, type HonorairesFormulaire } from '../lib/location/suivi/formulaireVersSuivi';

/**
 * Le rattrapage `location:honoraires-suivi:rattraper` (Arno, 30/11/2026, 14h55-14h56, lot 2). PUR.
 * 🔒 Le mode est EXIGÉ : sans `--essai` ni `--appliquer`, rien ne se lance — personne n'écrit en production par un oubli d'argument.
 * 🔒 Il ne remplit QUE des cases vides ; une valeur déjà sur la ligne n'est jamais changée (listée pour Arno) ; un bail sans ligne du Suivi
 *    est listé, jamais complété (aucune ligne n'est créée).
 */
export type OptionsRattrapage = { mode: 'essai' | 'appliquer'; plafond: number } | { refus: string };

export function lireOptions(argv: readonly string[]): OptionsRattrapage {
  const essai = argv.includes('--essai');
  const appliquer = argv.includes('--appliquer');
  if (essai === appliquer) return { refus: 'préciser --essai (liste, n’écrit rien) OU --appliquer (écrit les cases vides)' };
  const inconnue = argv.find((a) => a !== '--essai' && a !== '--appliquer' && !a.startsWith('--plafond='));
  if (inconnue !== undefined) return { refus: `option inconnue : ${inconnue} (--essai, --appliquer, --plafond=N)` };
  const brut = argv.find((a) => a.startsWith('--plafond='))?.slice('--plafond='.length);
  const plafond = brut === undefined ? 2000 : Number(brut);
  if (!Number.isInteger(plafond) || plafond <= 0 || plafond > 20000) return { refus: '--plafond=N attend un entier entre 1 et 20000' };
  return { mode: essai ? 'essai' : 'appliquer', plafond };
}

/** Un bail dont le DERNIER formulaire locataire porte des honoraires, et sa ligne vivante « Bail » du Suivi (s'il en a une). */
export interface BailLu {
  bailId: number; lotId: number; formulaireId: number; saisiLe: string; adresse: string; proprietaires: string;
  /** Total propriétaire TTC (calculé au barème ou saisi) ; null : le formulaire ne le connaît pas. */
  proprietaireTtc: string | null;
  agenceCentimes: number | null;
  ligne: { id: number; proprietaireHt: number; locataireHt: number; mois: string } | null;
  /** Locataire en place à la prise en gestion (« Mandat de gestion seul ») : aucun honoraire de location, jamais rattrapé. */
  enPlace: boolean;
}

export interface BailClasse extends BailLu { formulaire: HonorairesFormulaire; remplir: EcartHonoraire[]; differents: EcartHonoraire[] }
export interface Classement { aRemplir: BailClasse[]; differents: BailClasse[]; sansLigne: BailClasse[]; enPlace: number; aJour: number }

/** Le classement : cases vides à remplir · différences (listées seulement) · baux sans ligne (listés seulement). Un bail peut être dans les deux premiers. */
export function classer(baux: readonly BailLu[]): Classement {
  const c: Classement = { aRemplir: [], differents: [], sansLigne: [], enPlace: 0, aJour: 0 };
  for (const b of baux) {
    if (b.enPlace) { c.enPlace += 1; continue; }
    const formulaire = honorairesDuFormulaire({ totalProprietaireTtc: b.proprietaireTtc, honorairesAgenceCentimes: b.agenceCentimes });
    if (b.ligne === null) { c.sansLigne.push({ ...b, formulaire, remplir: [], differents: [] }); continue; }
    const plan = planHonorairesLigne({ proprietaireHt: b.ligne.proprietaireHt, locataireHt: b.ligne.locataireHt }, formulaire);
    const x: BailClasse = { ...b, formulaire, ...plan };
    if (plan.remplir.length > 0) c.aRemplir.push(x);
    if (plan.differents.length > 0) c.differents.push(x);
    if (plan.remplir.length === 0 && plan.differents.length === 0) c.aJour += 1;
  }
  return c;
}

/** Les seuls honoraires que le rattrapage écrit : ceux des cases VIDES (les autres à null : la case n'est pas touchée). */
export const seulementLesCasesVides = (b: BailClasse): HonorairesFormulaire => ({
  proprietaireHt: b.remplir.find((e) => e.colonne === 'hono_proprietaire_ht')?.apres ?? null,
  locataireHt: b.remplir.find((e) => e.colonne === 'hono_locataire_ht')?.apres ?? null,
});

const eur = (x: number | null): string => (x === null ? '—' : `${x.toFixed(2).replace('.', ',')} €`);
/** Une ligne de la liste : propriétaire(s), bien, bail, formulaire, ligne du Suivi, et ce qui change ou diffère. */
export function ligneBail(b: BailClasse, quoi: 'remplir' | 'differents' | 'sans_ligne'): string {
  const tete = `${b.proprietaires || 'propriétaire ?'} · bien ${b.lotId} (${b.adresse}) · bail ${b.bailId} · formulaire n° ${b.formulaireId} du ${b.saisiLe}`;
  const form = `formulaire HT : propriétaire ${eur(b.formulaire.proprietaireHt)}, locataire ${eur(b.formulaire.locataireHt)}`;
  if (quoi === 'sans_ligne') return `${tete} · ${form} · AUCUNE LIGNE DU SUIVI (absent du reporting ; rien n’est créé)`;
  const ligne = `ligne ${b.ligne?.id} (${b.ligne?.mois})`;
  const ecarts = (quoi === 'remplir' ? b.remplir : b.differents).map(motEcart).join(' ; ');
  return `${tete} · ${ligne} · ${quoi === 'remplir' ? 'CASE VIDE → ' : 'DIFFÉRENT (non touché) : '}${ecarts}`;
}
