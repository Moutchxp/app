/**
 * ══ 🔴🔴 LA CONCLUSION DE L'ÉTAPE D (« appliquer ») D'UNE MISE EN PRODUCTION — demande d'Arno du 02/12/2026 (après la mise en production de 14h33). PUR. ══════
 * « quand le serveur répond « DÉJÀ EN SERVICE — rien à faire » pour le HEAD attendu, [le contrôle] ne doit plus afficher « ÉTAPE D EN ÉCHEC » mais « DÉJÀ EN
 * SERVICE — rien à faire, mise à jour déjà faite », sans KO. Il vérifie seulement que les migrations attendues sont déjà inscrites au registre. »
 * Ce qui l'a justifié : à 14h36, un 2e lancement de l'étape D a répondu « DÉJÀ EN SERVICE — rien à faire » (bfd12083 était en service depuis 14h33) ; le
 * contrôle local attendait 2 migrations « appliquées et inscrites » dans CE journal et a dit « ÉTAPE D EN ÉCHEC » — un faux échec, rien n'avait changé.
 *   · « MISE À JOUR RÉUSSIE » et exactement les migrations attendues appliquées, dans l'ordre : RÉUSSIE ;
 *   · « DÉJÀ EN SERVICE — rien à faire » pour le commit ATTENDU (le journal le nomme) : chaque migration attendue doit être inscrite au registre de la
 *     production UNE fois, par une mise à jour, avec l'empreinte du fichier du dépôt — alors « mise à jour déjà faite » ; sinon ÉCHEC, et ce qui manque ;
 *   · tout le reste : ÉCHEC (le shell dit quoi faire).
 * Le registre est la lecture seule de `.captures/registre-migrations/lecture-prod.sh` : une ligne « fichier<TAB>sha256<TAB>origine » par migration.
 */
export interface MigrationAttendue { fichier: string; sha256: string }
export type ConclusionAppliquer = { etat: 'reussie' | 'deja_faite' | 'echec'; lignes: string[] };

export const MOT_DEJA_FAITE = 'DÉJÀ EN SERVICE — rien à faire, mise à jour déjà faite';

/** Les migrations « appliquées et inscrites » d'un journal de l'étape D, dans l'ordre. PUR. */
export const appliqueesDuJournal = (journal: string): string[] =>
  [...journal.matchAll(/migration ([0-9][^ ]*\.sql) appliquée et inscrite/g)].map((m) => m[1]);

/** Les inscriptions du registre lu : fichier → [{ sha256, origine }]. PUR. */
export function inscriptionsDuRegistre(registre: string): Map<string, { sha256: string; origine: string }[]> {
  const out = new Map<string, { sha256: string; origine: string }[]>();
  for (const l of registre.split('\n')) {
    const m = /^([0-9]+_[^\t]+\.sql)\t([0-9a-f]{64})\t([a-z_]+)\s*$/.exec(l);
    if (m === null) continue;
    out.set(m[1], [...(out.get(m[1]) ?? []), { sha256: m[2], origine: m[3] }]);
  }
  return out;
}

/** La conclusion de l'étape D. `registre` : la lecture du registre de la production (seulement utile si le serveur répond « déjà en service »). PUR. */
export function conclusionAppliquer(o: { journal: string; attendu: string; migrations: readonly MigrationAttendue[]; registre: string | null }): ConclusionAppliquer {
  const attendues = o.migrations.map((m) => m.fichier);
  const appliquees = appliqueesDuJournal(o.journal);
  if (/MISE À JOUR RÉUSSIE/.test(o.journal)) {
    if (appliquees.join(' ') === attendues.join(' ')) {
      return { etat: 'reussie', lignes: [`OK   ${attendues.length > 0 ? `${attendues.join(', ')} appliquée(s) et inscrite(s), dans l'ordre` : 'aucune migration, comme attendu'}`] };
    }
    return { etat: 'echec', lignes: [`KO   migrations appliquées : « ${appliquees.join(' ')} » (attendu : « ${attendues.join(' ')} »)`] };
  }
  const pourAttendu = new RegExp(`Envoi au serveur \\(--appliquer, ${o.attendu.replace(/[^0-9a-f]/g, '')}`).test(o.journal);
  const deja = /═══ DÉJÀ EN SERVICE — rien à faire ═══/.test(o.journal);
  if (!deja) return { etat: 'echec', lignes: ['KO   ni « MISE À JOUR RÉUSSIE » ni « DÉJÀ EN SERVICE — rien à faire » dans le journal'] };
  if (!pourAttendu) return { etat: 'echec', lignes: [`KO   « DÉJÀ EN SERVICE », mais le journal ne nomme pas le commit attendu (${o.attendu})`] };
  if (appliquees.length > 0) return { etat: 'echec', lignes: [`KO   « DÉJÀ EN SERVICE », et pourtant des migrations appliquées dans ce journal : « ${appliquees.join(' ')} »`] };
  if (o.migrations.length === 0) return { etat: 'deja_faite', lignes: ['OK   aucune migration attendue', MOT_DEJA_FAITE] };
  if (o.registre === null) return { etat: 'echec', lignes: ['KO   « DÉJÀ EN SERVICE », mais le registre de la production n’a pas pu être lu : rien n’est confirmé'] };
  const reg = inscriptionsDuRegistre(o.registre);
  const lignes: string[] = []; let ko = 0;
  for (const m of o.migrations) {
    const x = reg.get(m.fichier) ?? [];
    if (x.length === 1 && x[0].origine === 'mise_a_jour' && x[0].sha256 === m.sha256) { lignes.push(`OK   ${m.fichier} déjà inscrite au registre (une fois, par une mise à jour, même empreinte)`); continue; }
    ko += 1;
    lignes.push(x.length === 0 ? `KO   ${m.fichier} absente du registre de la production`
      : x.length > 1 ? `KO   ${m.fichier} inscrite ${x.length} fois au registre`
      : x[0].sha256 !== m.sha256 ? `KO   ${m.fichier} inscrite avec une autre empreinte que le fichier du dépôt`
      : `KO   ${m.fichier} inscrite avec l’origine « ${x[0].origine} » (attendu : mise_a_jour)`);
  }
  return ko === 0 ? { etat: 'deja_faite', lignes: [...lignes, MOT_DEJA_FAITE] } : { etat: 'echec', lignes };
}
