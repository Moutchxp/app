import type { IssueHeritage, ReponseNonHeritee } from '../lib/gestion/heritageReponsesRepo';

/**
 * Les options du rattrapage `gestion:heritage-reponses:rattraper` (Arno, 30/11/2026, 12h16). PUR.
 * 🔒 Le mode est EXIGÉ : sans `--essai` ni `--appliquer`, rien ne se lance — personne n'écrit en production par un oubli d'argument.
 */
export type OptionsRattrapage = { mode: 'essai' | 'appliquer'; jours: number; plafond: number } | { refus: string };

const entier = (argv: readonly string[], cle: string, defaut: number, max: number): number | null => {
  const brut = argv.find((a) => a.startsWith(`--${cle}=`))?.slice(cle.length + 3);
  if (brut === undefined) return defaut;
  const n = Number(brut);
  return Number.isInteger(n) && n > 0 && n <= max ? n : null;
};

export function lireOptions(argv: readonly string[]): OptionsRattrapage {
  const essai = argv.includes('--essai');
  const appliquer = argv.includes('--appliquer');
  if (essai === appliquer) return { refus: 'préciser --essai (liste, n’écrit rien) OU --appliquer (écrit)' };
  const jours = entier(argv, 'jours', 30, 3650);
  if (jours === null) return { refus: '--jours=N attend un nombre de jours entier entre 1 et 3650' };
  const plafond = entier(argv, 'plafond', 2000, 20000);
  if (plafond === null) return { refus: '--plafond=N attend un entier entre 1 et 20000' };
  return { mode: essai ? 'essai' : 'appliquer', jours, plafond };
}

/** Une ligne de la liste : message, fil, date, d'où elle est partie, objet, biens manquants. PUR. */
export function ligneReponse(r: ReponseNonHeritee): string {
  const objet = r.objet.length > 50 ? `${r.objet.slice(0, 49)}…` : r.objet;
  return `message ${r.messageId} · fil ${r.filId} · ${r.recuLe} · ${r.voie === null ? 'Gmail directement' : `application (${r.voie})`} · « ${objet} » → `
    + `${r.manquants.length} bien(s) : ${r.manquants.map((b) => b.cle).join(', ')}`;
}

/**
 * 🔴 (Arno, 01/12/2026, option b) LE COMPTE, ÉCRIT DE LA MÊME FAÇON par l'essai et par l'application : des GESTES (biens posés sur les mails des
 * fils, marques posées ou levées, interventions), et non des « biens hérités ». PUR.
 */
export function ligneIssue(i: IssueHeritage): string {
  return `${i.fils} fil(s) projeté(s), ${i.gestes} geste(s)${i.enEchec.length > 0 ? `, fils en échec : ${i.enEchec.join(', ')}` : ''}`;
}
