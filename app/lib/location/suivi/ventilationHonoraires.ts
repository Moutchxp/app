/**
 * ══ 🔴🔴 « VENTILATION VERSEMENT HONORAIRES » — LE MOIS, COMPTE PAR COMPTE (Arno, 15/12/2026) — module PUR ═══════════════════════════════════════════════
 * « dans l'écran [Nouveau locataire › Conditions d'entrée › Honoraires d'agence], on détermine par quel compte les honoraires de location arrivent dans
 * notre société […] faire un résumé du mois catégorie par catégorie : la distinction entre "Compte bancaire transaction" et "Compte bancaire gestion",
 * pas entre locataire et propriétaire. Une ligne de chaque catégorie avec le cumul du mois en cours, que l'on peut déployer pour avoir le détail du
 * cumul. Intègre ce nouveau tableau en dessous du tableau "Location du mois" de la page Suivi du mois. Ce bloc s'intitule "Ventilation versement
 * honoraires". »
 *
 * LA RÈGLE : pour chaque dossier du mois — les MÊMES lignes, dans le même ordre, que « Locations du mois » —, les honoraires payés par le LOCATAIRE vont
 * sur le compte choisi pour le locataire, ceux payés par le PROPRIÉTAIRE sur le compte choisi pour le propriétaire. Un dossier peut compter dans les deux
 * lignes ; « Dossiers » compte les dossiers DISTINCTS de la ligne. Le choix : celui des conditions d'entrée du bail (la source), sinon — dossier sans
 * conditions — celui enregistré sur sa ligne (564) ; aucun : « Compte non renseigné », ligne montrée SEULEMENT s'il y a des montants sans choix. Une
 * part nulle (0 €) n'est versée sur aucun compte.
 * LES MONTANTS : ceux de « Locations du mois », à l'identique. HT : la part de la ligne ; TTC : la règle du Suivi — propriétaire × 1,20 au centime,
 * locataire = le TTC de la ligne − celui du propriétaire. Le TOTAL est la somme de « Locations du mois » (le même calcul, sur les mêmes lignes) ; la
 * somme des lignes de comptes l'égale (chaque part est dans une et une seule ligne). Aucun arrondi n'est ajouté : seul l'affichage met au centime.
 */
import { LIBELLE_COMPTE, type Compte } from '../conditionsEntree';
import { caLigne, type ActiviteLue } from './tableauBord';
import { caTtcC, ttcCentimes } from '../../transaction/locationCa';

export type CompteVersement = Compte | 'non_renseigne';
/** Les mots de l'écran (« agence » s'affiche « Compte bancaire transaction », Arno 21/10/2026). */
export const LIBELLE_COMPTE_VERSEMENT: Record<CompteVersement, string> = { ...LIBELLE_COMPTE, non_renseigne: 'Compte non renseigné' };
export const ORDRE_COMPTES: readonly CompteVersement[] = ['agence', 'gestion', 'non_renseigne'];
export type CotePart = 'locataire' | 'proprietaire';
export const LIBELLE_PART: Record<CotePart, string> = { locataire: 'Part locataire', proprietaire: 'Part propriétaire' };

/** Une part d'un dossier versée sur un compte : HT (la valeur de la ligne) et TTC (centimes, la règle du Suivi). */
export interface PartVersee { cote: CotePart; ht: number; ttcC: number }
/** Un dossier dans la ligne d'un compte : ce qu'il y verse (une part, ou les deux), et ce qu'il faut pour le reconnaître et l'ouvrir. */
export interface DossierVentile {
  id: number | string; bailId: number | null; lotId: number | null;
  adresse: string; locataire: string; proprietaire: string;
  parts: PartVersee[]; ht: number; ttcC: number;
}
export interface LigneVentilation { compte: CompteVersement; libelle: string; dossiers: DossierVentile[]; ht: number; ttcC: number; part: number | null }
export interface Ventilation {
  lignes: LigneVentilation[];
  /** Le total de « Locations du mois » : tous ses dossiers, la somme de ses montants (HT, et TTC en centimes). */
  total: { dossiers: number; ht: number; ttcC: number };
  /** Les dossiers du mois sans aucun honoraire (« Mandat de gestion seul »…) : comptés au total, sur aucun compte. */
  sansHonoraires: number;
}

/** Le bien d'un dossier, tel que la ligne le nomme : le lot de la ligne, sinon le premier bien du bail ; une ligne reprise sans bien : le dit. PUR. */
export function adresseDuDossier(a: Pick<ActiviteLue, 'lotId' | 'lots'>): string {
  const lots = a.lots ?? [];
  return (lots.find((l) => l.id === a.lotId) ?? lots.find((l) => l.annexeDe === null || l.annexeDe === undefined) ?? lots[0])?.libelle ?? 'Bien non rattaché';
}

/** Les deux parts d'un dossier, au format de « Locations du mois » (le locataire d'abord, comme ses colonnes). PUR. */
export function partsDuDossier(a: ActiviteLue): (PartVersee & { compte: CompteVersement })[] {
  const proprietaireTtcC = ttcCentimes(a.honoProprietaireHt);
  return [
    { cote: 'locataire' as const, ht: a.honoLocataireHt, ttcC: caTtcC(a) - proprietaireTtcC, compte: a.comptesHonoraires?.locataire ?? 'non_renseigne' },
    { cote: 'proprietaire' as const, ht: a.honoProprietaireHt, ttcC: proprietaireTtcC, compte: a.comptesHonoraires?.proprietaire ?? 'non_renseigne' },
  ];
}

/** LA VENTILATION des dossiers d'un mois (ceux de « Locations du mois », dans leur ordre). PUR. */
export function ventilationHonoraires(dossiers: readonly ActiviteLue[]): Ventilation {
  const parCompte = new Map<CompteVersement, Map<string, DossierVentile>>(ORDRE_COMPTES.map((c) => [c, new Map()]));
  let sansHonoraires = 0;
  for (const a of dossiers) {
    const parts = partsDuDossier(a).filter((p) => p.ht !== 0 || p.ttcC !== 0);
    if (parts.length === 0) { sansHonoraires += 1; continue; }
    for (const p of parts) {
      const ligne = parCompte.get(p.compte)!;
      const cle = String(a.id);
      const d = ligne.get(cle) ?? { id: a.id, bailId: a.bailId, lotId: a.lotId, adresse: adresseDuDossier(a), locataire: a.libelleLocataire || '—',
        proprietaire: a.libelleProprietaire || '—', parts: [], ht: 0, ttcC: 0 };
      d.parts.push({ cote: p.cote, ht: p.ht, ttcC: p.ttcC });
      d.ht += p.ht;
      d.ttcC += p.ttcC;
      ligne.set(cle, d);
    }
  }
  // Le total : EXACTEMENT celui de « Locations du mois » (la même somme, sur les mêmes lignes, dans le même ordre).
  const ht = dossiers.reduce((t, a) => t + caLigne(a), 0);
  const ttcC = dossiers.reduce((t, a) => t + caTtcC(a), 0);
  const lignes = ORDRE_COMPTES
    .filter((c) => c !== 'non_renseigne' || parCompte.get(c)!.size > 0)
    .map((c): LigneVentilation => {
      const ds = [...parCompte.get(c)!.values()];
      const h = ds.reduce((t, d) => t + d.ht, 0);
      return { compte: c, libelle: LIBELLE_COMPTE_VERSEMENT[c], dossiers: ds, ht: h, ttcC: ds.reduce((t, d) => t + d.ttcC, 0), part: ht === 0 ? null : h / ht };
    });
  return { lignes, total: { dossiers: dossiers.length, ht, ttcC }, sansHonoraires };
}
