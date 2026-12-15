/**
 * ══ 🔴🔴 LE BIEN, IDENTIFIÉ PRÉCISÉMENT (Arno, 15/12/2026, après-midi) — MODULE PUR ═══════════════════════════════════════════════════════════════════════════
 *
 * ARNO : « Lorsque l'on indique l'adresse du bien, ajouter le type de bien, l'étage, le numéro de lot et de porte (du logement principal), les annexes, le nom du
 * locataire actuellement en place s'il y en a un (uniquement les informations dont nous disposons, ne pas inventer). »
 *
 * « appartement, 3e étage, lot n° 12, porte 31 ; annexes : cave (lot n° 45), box simple (lot n° 102) ; locataire en place : DUPONT Jean » — chaque morceau
 * SEULEMENT s'il est connu ; un morceau absent n'apparaît pas (ni « — », ni « non renseigné ») ; rien de connu : `null` (l'adresse seule, comme avant).
 * LE TYPE : celui saisi dans l'application (type de logement, de local, de parking), sinon la nature et le type importés de WIPPIMMO tels qu'ils sont
 * (« appartement meublé type 2 » — la règle de l'écran du portefeuille), sinon la catégorie saisie (« logement »). La lecture : `identificationBienRepo.ts`.
 */
import { LIBELLE_TYPE_LOCAL, LIBELLE_TYPE_LOGEMENT, LIBELLE_TYPE_PARKING } from '../bienComplet';
import { LIBELLE_CATEGORIE, libelleEtage } from '../locationBien';

export interface AnnexeAIdentifier {
  /** la catégorie saisie (cave, parking, box, autre…) */ categorie: string | null;
  parkingType: string | null; numLotCopro: string | null;
  /** importés de WIPPIMMO */ nature?: string | null; typeBien?: string | null;
}
export interface BienAIdentifier {
  famille: 'logement' | 'local' | 'parking' | null;
  typeLogement: string | null; typeLocal: string | null; parkingType: string | null;
  /** importés de WIPPIMMO */ nature?: string | null; typeBien?: string | null;
  etage: string | null; numLotCopro: string | null; porte: string | null;
  annexes: readonly AnnexeAIdentifier[];
  /** les locataires en place aujourd'hui, « NOM Prénom » */ locataires: readonly string[];
}

const minuscule = (s: string): string => s.charAt(0).toLocaleLowerCase('fr') + s.slice(1);
/**
 * L'ESPACE INSÉCABLE de la typographie française — après « n° » et « porte », avant « ; » et « : » : à 390 px, une ligne ne coupe plus « lot n° » de son
 * numéro et ne commence plus par « ; » (constaté sur la page du propriétaire le 15/12/2026).
 */
export const INSECABLE = '\u00a0';
const connu = (s: string | null | undefined): s is string => typeof s === 'string' && s.trim() !== '';
const libelle = (table: Readonly<Record<string, string>>, cle: string | null | undefined): string | null =>
  connu(cle) && table[cle] !== undefined && table[cle] !== 'Autre' ? minuscule(table[cle]!) : null;

/** La nature et le type importés, tels quels (sans doublon : « garage garage » → « garage »), en minuscules ; rien : `null`. PUR. */
function typeImporte(nature: string | null | undefined, typeBien: string | null | undefined): string | null {
  const mots = [nature, typeBien].filter(connu).map((x) => x.trim().replace(/\s+/g, ' '));
  const uniques = mots.filter((x, i) => mots.findIndex((y) => y.toLocaleLowerCase('fr') === x.toLocaleLowerCase('fr')) === i);
  return uniques.length === 0 ? null : uniques.join(' ').toLocaleLowerCase('fr');
}

/** Le type du logement principal : le type saisi, sinon l'import WIPPIMMO, sinon sa famille. PUR. */
function typeDuBien(b: BienAIdentifier): string | null {
  const saisi = b.famille === 'logement' ? libelle(LIBELLE_TYPE_LOGEMENT, b.typeLogement)
    : b.famille === 'local' ? libelle(LIBELLE_TYPE_LOCAL, b.typeLocal)
      : b.famille === 'parking' ? libelle(LIBELLE_TYPE_PARKING, b.parkingType) : null;
  return saisi ?? typeImporte(b.nature, b.typeBien) ?? b.famille;
}

/**
 * Une annexe : « cave (lot n° 45) » ; son type — le type de parking saisi (catégorie parking, box ou vide), sinon la catégorie saisie, sinon la nature
 * importée telle quelle (« garage », plus juste que la catégorie qu'on en déduirait) —, ou « annexe » ; rien de connu : `null`. PUR.
 */
function annexe(a: AnnexeAIdentifier): string | null {
  const parking = a.categorie === null || a.categorie === 'parking' || a.categorie === 'box';
  const type = (parking ? libelle(LIBELLE_TYPE_PARKING, a.parkingType) : null) ?? libelle(LIBELLE_CATEGORIE, a.categorie) ?? typeImporte(a.nature, a.typeBien);
  const lot = connu(a.numLotCopro) ? `lot n°${INSECABLE}${a.numLotCopro.trim()}` : null;
  if (type === null && lot === null) return null;
  return lot === null ? type : `${type ?? 'annexe'} (${lot})`;
}

/** Le bien identifié — seulement ce qui est connu ; rien : `null`. PUR. */
export function identificationBien(b: BienAIdentifier): string | null {
  const principal = [
    typeDuBien(b),
    connu(b.etage) ? libelleEtage(b.etage.trim()) : null,
    connu(b.numLotCopro) ? `lot n°${INSECABLE}${b.numLotCopro.trim()}` : null,
    connu(b.porte) ? `${b.famille === 'parking' ? 'place n°' : 'porte'}${INSECABLE}${b.porte.trim()}` : null,
  ].filter((x): x is string => x !== null);
  const annexes = b.annexes.map(annexe).filter((x): x is string => x !== null);
  const locataires = [...new Set(b.locataires.filter(connu).map((x) => x.trim()))];
  const groupes = [
    principal.join(', '),
    annexes.length === 0 ? '' : `${annexes.length === 1 ? 'annexe' : 'annexes'}${INSECABLE}: ${annexes.join(', ')}`,
    locataires.length === 0 ? '' : `${locataires.length === 1 ? 'locataire en place' : 'locataires en place'}${INSECABLE}: ${locataires.join(', ')}`,
  ].filter((x) => x !== '');
  return groupes.length === 0 ? null : groupes.join(`${INSECABLE}; `);
}

/** « 8 rue X, 92400 Courbevoie (appartement, 3e étage…) » : l'adresse, puis le détail s'il est connu. PUR. */
export const adresseEtBien = (adresse: string, bien: string | null | undefined): string => (connu(bien) ? `${adresse} (${bien.trim()})` : adresse);
