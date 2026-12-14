/**
 * releve-nuit-boite.ts — LECTURE SEULE : le BILAN du relevé de nuit (qui interroge la boîte professionnelle en IMAP, et quand). Appelé par
 * `scripts/releve-nuit-boite.sh` ; peut être relancé seul sur des relevés déjà faits :
 *
 *   npx tsx scripts/releve-nuit-boite.ts [--serveur=<fichier>] [--mac=<fichier>] [--mail=<fichier>]… [--rapport=<fichier|dossier>]
 *
 * Sans option : le relevé du serveur et celui du Mac les plus récents de `.captures/releve-nuit-boite/`, et TOUTES les écoutes de Mail
 * (`mail-*.tsv`). La règle : `app/lib/ops/releveNuitBoite.ts`. N'écrit que son rapport (`.captures/releve-nuit-boite/rapport-<date>.txt`).
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { cheminRapport, dossierRapports } from '../app/lib/ops/rapportScript';
import { composerRapport, lireEcouteMail, lireReleveMac, lireReleveServeur } from '../app/lib/ops/releveNuitBoite';

const NOM = 'releve-nuit-boite';
const DOSSIER = dossierRapports(NOM);
const valeurs = (nom: string): string[] => process.argv.filter((a) => a.startsWith(`--${nom}=`)).map((a) => a.slice(nom.length + 3)).filter((v) => v !== '');
const plusRecent = (prefixe: string): string | null => {
  if (!existsSync(DOSSIER)) return null;
  const f = readdirSync(DOSSIER).filter((n) => n.startsWith(prefixe) && n.endsWith('.tsv')).map((n) => path.join(DOSSIER, n));
  return f.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0] ?? null;
};
const lire = (f: string | null): string | null => (f !== null && existsSync(f) ? readFileSync(f, 'utf8') : null);

const fServeur = valeurs('serveur')[0] ?? plusRecent('serveur-');
const fMac = valeurs('mac')[0] ?? plusRecent('mac-');
const fMail = valeurs('mail').length > 0 ? valeurs('mail')
  : existsSync(DOSSIER) ? readdirSync(DOSSIER).filter((n) => /^mail-.*\.tsv$/.test(n)).sort().map((n) => path.join(DOSSIER, n)) : [];

const texteServeur = lire(fServeur);
const texteMac = lire(fMac);
const rapport = composerRapport({
  serveur: texteServeur === null ? null : lireReleveServeur(texteServeur),
  mac: texteMac === null ? null : lireReleveMac(texteMac),
  mail: fMail.flatMap((f) => lireEcouteMail(lire(f) ?? '')),
  fichiers: { serveur: fServeur ?? undefined, mac: fMac ?? undefined, mail: fMail },
});
const sortie = cheminRapport({ nomScript: NOM, demande: valeurs('rapport')[0] ?? null });
writeFileSync(sortie, rapport);
const lignes = rapport.split('\n');
console.log(lignes.slice(0, 60).join('\n'));
if (lignes.length > 60) console.log(`… (${lignes.length} lignes en tout)`);
console.log(`BILAN : ${sortie}`);
