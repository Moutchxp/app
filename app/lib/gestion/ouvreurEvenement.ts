/**
 * ══ 🔴🔴 QUI A OUVERT L'ÉVÉNEMENT (Arno, 27/11/2026, 09h48). MODULE PUR — LA SEULE RÈGLE, pour la liste, la fiche, la frise et le filtre. ══
 *
 * « taguer l'ouverture de nouveaux événements avec le nom de l'utilisateur qui l'a ouvert ou initié (en se référant au propriétaire de la session
 * qui a ouvert l'événement). »
 *
 * D'OÙ VIENT LA DONNÉE : à la création, le serveur écrit déjà l'utilisateur de la SESSION (`auteurDeLaRequete`, jamais une valeur envoyée par
 * l'écran) dans `gestion_evenement.ouvert_par` / `ouvert_par_libelle`, et la création entre au journal (« ouverture », sans valeur d'avant). Un
 * événement ancien sans auteur est retrouvé par ce journal ; sinon il est « non renseigné ». Rien n'est inventé ni réécrit.
 *   · utilisateur : le compte retrouvé (par son n°, sinon par son identifiant quand le libellé est une adresse mail) → « Prénom NOM »
 *     (nomCollaborateur, la règle de d1d501cd) ; sinon le libellé écrit à la création (l'adresse mail en dernier recours) ;
 *   · automatique : aucun compte, et un auteur d'automate (relève, script, reprise…) — « ouvert automatiquement » ;
 *   · non renseigné : ni compte, ni libellé utilisable.
 * ⚠️ AUCUN IMPORT QUI TIRE `pg` (l'écran l'importe).
 */
import { nomCollaborateur } from '../location/texteCompteRendu';

export type OuvreurEvenement =
  | { sorte: 'utilisateur'; cle: string; nom: string }
  | { sorte: 'automatique'; cle: 'auto' }
  | { sorte: 'non_renseigne'; cle: 'nr' };

/** Les auteurs d'automates (aucun compte derrière) : la relève de mail, un script, une reprise, le démon. */
const AUTEUR_AUTOMATIQUE = /^(automatique|relève|releve|démon|demon|script|reprise|gestion-continu|système|systeme)\b/i;
/** Un libellé qui ne nomme personne. */
const LIBELLES_VIDES = new Set(['', 'inconnu']);

export const MOT_OUVERT_AUTOMATIQUEMENT = 'Ouvert automatiquement';
export const MOT_NON_RENSEIGNE = 'non renseigné';

/** L'auteur de l'ouverture, depuis ce que la base a gardé (colonne de l'événement, sinon le journal de sa création, et le compte retrouvé). PUR. */
export function ouvreurDe(r: { id: number | string | null; libelle: string | null; prenom: string | null; nom: string | null }): OuvreurEvenement {
  const libelle = (r.libelle ?? '').replace(/\s+/g, ' ').trim();
  const id = r.id === null || r.id === undefined || r.id === '' ? null : Number(r.id);
  if (id === null && libelle !== '' && AUTEUR_AUTOMATIQUE.test(libelle)) return { sorte: 'automatique', cle: 'auto' };
  const nom = nomCollaborateur(r) || (LIBELLES_VIDES.has(libelle.toLowerCase()) ? '' : libelle);
  if (nom === '') return { sorte: 'non_renseigne', cle: 'nr' };
  return { sorte: 'utilisateur', cle: id !== null ? `u${id}` : `l:${libelle.toLowerCase()}`, nom };
}

/** « ouvert par Arnaud JOREL » / « ouvert automatiquement » / « ouvert par : non renseigné » — en-tête et liste. PUR. */
export function texteOuvertPar(o: OuvreurEvenement | null | undefined): string {
  if (o === null || o === undefined || o.sorte === 'non_renseigne') return `ouvert par : ${MOT_NON_RENSEIGNE}`;
  return o.sorte === 'automatique' ? MOT_OUVERT_AUTOMATIQUEMENT.toLowerCase() : `ouvert par ${o.nom}`;
}

/** Sous la carte « Ouverture » de la frise : « Ouvert par Arnaud JOREL le 23/09/2026 ». `jour` = JJ/MM/AAAA (ou vide). PUR. */
export function texteOuvertureFrise(o: OuvreurEvenement | null | undefined, jour: string): string {
  const le = jour === '' ? '' : ` le ${jour}`;
  if (o === null || o === undefined || o.sorte === 'non_renseigne') return `Ouvert${le} — par : ${MOT_NON_RENSEIGNE}`;
  return o.sorte === 'automatique' ? `${MOT_OUVERT_AUTOMATIQUEMENT}${le}` : `Ouvert par ${o.nom}${le}`;
}

/* ── « CRÉÉ PAR … LE … À … », EN TÊTE DE CHAQUE FRISE (Arno, 10/12/2026) ──────────────────────────────────────────────────────────────── */
/**
 * 🔴🔴 (Arno, 10/12/2026) « chaque événement est taggé avec le nom de son créateur et la date de création, cela permet de les filtrer après
 * par le filtre “ouvert par” ». Affiché en tête de chaque frise : « Créé par Prénom NOM le JJ/MM/AAAA à HHhMM ».
 *
 * 🔴 AUCUNE DONNÉE NEUVE : le créateur EST celui qui a ouvert l'événement (`OuvreurEvenement`, la règle commune ci-dessus — la session, écrite
 * par le serveur à la création), et l'instant est celui de la ligne de création du journal, que la route de la frise rend déjà à l'heure de
 * Paris (`ouvertureCreeeLe`, « AAAA-MM-JJ HH:MM:SS »). Le filtre « Ouvert par » lit ce même créateur : il n'y a pas de second champ.
 *
 * 🔴 RIEN N'EST INVENTÉ NI REMPLI APRÈS COUP : un événement ancien sans auteur dit « créateur non enregistré » ; un instant absent du
 * journal n'est pas remplacé par une autre date — la phrase s'arrête au nom.
 */
export const MOT_CREATEUR_NON_ENREGISTRE = 'créateur non enregistré';

/** « 2026-12-10 17:56:37 » (heure de Paris, telle que la route la rend) → « 10/12/2026 à 17h56 ». `null` si absent ou illisible. PUR, par découpage. */
export function momentDeCreation(creeLe: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec((creeLe ?? '').trim());
  return m === null ? null : `${m[3]}/${m[2]}/${m[1]} à ${m[4]}h${m[5]}`;
}

/** L'en-tête d'une frise : qui a créé l'événement, et quand. PUR. */
export function texteCreePar(o: OuvreurEvenement | null | undefined, creeLe: string | null | undefined): string {
  const quand = momentDeCreation(creeLe);
  const le = quand === null ? '' : ` le ${quand}`;
  if (o === null || o === undefined || o.sorte === 'non_renseigne') {
    return quand === null ? `Créateur non enregistré` : `Créé${le} — ${MOT_CREATEUR_NON_ENREGISTRE}`;
  }
  return o.sorte === 'automatique' ? `Créé automatiquement${le}` : `Créé par ${o.nom}${le}`;
}

/* ── Le filtre « OUVERT PAR » (Arno, 27/11/2026, point 3) ─────────────────────────────────────────────────────────────────────────────── */
export const OUVREUR_TOUS = 'ouvert-tous';
export const cleFiltreOuvreur = (o: Pick<OuvreurEvenement, 'cle'>): string => `ouvert:${o.cle}`;
export const estCleOuvreur = (cle: string): boolean => cle.startsWith('ouvert:');

/** Les boutons : un par utilisateur ayant ouvert au moins un événement (par nom). 🔴🔴 (Arno, 27/11/2026, 11h01) « Automatique » et « Non
 *  renseigné » ne sont plus des choix du filtre : aucun événement ne peut s'ouvrir sans utilisateur (point 0). PUR. */
export function boutonsOuvreurs(ouvreurs: readonly (OuvreurEvenement | null | undefined)[]): { cle: string; mot: string; n: number }[] {
  const parCle = new Map<string, { cle: string; mot: string; n: number }>();
  for (const o of ouvreurs) {
    if (o === null || o === undefined || o.sorte !== 'utilisateur') continue;
    const k = cleFiltreOuvreur(o);
    const b = parCle.get(k) ?? { cle: k, mot: o.nom, n: 0 };
    b.n += 1; parCle.set(k, b);
  }
  return [...parCle.values()].sort((a, b) => a.mot.localeCompare(b.mot, 'fr', { sensitivity: 'base' }));
}

/**
 * 🔴🔴 (Arno, 27/11/2026, 11h01, point 2) LES COLLÈGUES DE LA FENÊTRE « Ouvert par » : TOUS les comptes qui ont accès à Gestion ou à Location, même
 * sans événement, triés par NOM (puis prénom), au format « Prénom NOM » (règle de d1d501cd), avec le nombre d'événements de chacun. PUR.
 */
export function colleguesEnChoix(collegues: readonly { id: number; prenom: string | null; nom: string | null }[]): { cle: string; mot: string; id: number }[] {
  const tri = (x: string | null) => (x ?? '').replace(/\s+/g, ' ').trim();
  return [...collegues]
    .sort((a, b) => tri(a.nom).localeCompare(tri(b.nom), 'fr', { sensitivity: 'base' }) || tri(a.prenom).localeCompare(tri(b.prenom), 'fr', { sensitivity: 'base' }) || a.id - b.id)
    .map((c) => ({ cle: cleFiltreOuvreur({ cle: `u${c.id}` }), mot: nomCollaborateur(c) || `compte n° ${c.id}`, id: c.id }));
}
/** Le bouton : « Ouvert par : Tous » / « Ouvert par : Arnaud JOREL » / « Ouvert par : 2 collègues ». PUR. */
export function libelleBoutonOuvertPar(choisis: readonly string[] | undefined, collegues: readonly { cle: string; mot: string }[]): string {
  const c = choisis ?? [];
  if (c.length === 0) return 'Ouvert par : Tous';
  if (c.length === 1) return `Ouvert par : ${collegues.find((x) => x.cle === c[0])?.mot ?? '1 collègue'}`;
  return `Ouvert par : ${c.length} collègues`;
}
/** Le seuil au-delà duquel la fenêtre propose une recherche (Arno : « champ de recherche si plus de 8 noms »). */
export const SEUIL_RECHERCHE_COLLEGUES = 8;
