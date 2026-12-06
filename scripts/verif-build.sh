#!/usr/bin/env bash
# ══ 🔴🔴 VÉRIFICATION DE BUILD — contrôle final de chaque lot (Arno, 05/12/2026) ═══════════════════════════════════════════════════════════════════════
# `npm test` ne prouve pas que l'application se CONSTRUIT. Ce script lance, à part (sans toucher au `.next` du serveur de recette), les deux constructions,
# puis ③ le rejeu de TOUTES les migrations sur une base vide jetable (`npm run verif:migrations`, 06/12/2026) :
#   ① `next build` — celle de la production (Turbopack, exactement ce que fait `npm run build` sur le serveur) ;
#   ② `next build --webpack` — le bundler de la recette ; il contrôle en plus les EXPORTS de chaque page et route (une route qui exporte autre chose que ses
#      points d'entrée et sa configuration fait échouer la construction — constaté le 05/12/2026 sur 19 fichiers).
# Chaque construction sort dans `.captures/verif-build/` puis est effacée ; `tsconfig.json` et `next-env.d.ts`, que `next build` réécrit, sont remis à
# l'identique. Base : la RECETTE (aucune donnée de production). Sortie non nulle si l'une des deux échoue. Usage : `npm run verif:build`.
set -uo pipefail
cd "$(dirname "$0")/.."

DOSSIER=.captures/verif-build
mkdir -p "$DOSSIER"
JOUR=$(date +%Y-%m-%d-%H%M)
SAUVE=$(mktemp -d)
cp tsconfig.json "$SAUVE/tsconfig.json"
[[ -f next-env.d.ts ]] && cp next-env.d.ts "$SAUVE/next-env.d.ts"
remettre() {
  cmp -s tsconfig.json "$SAUVE/tsconfig.json" || cp "$SAUVE/tsconfig.json" tsconfig.json
  [[ -f "$SAUVE/next-env.d.ts" ]] && { cmp -s next-env.d.ts "$SAUVE/next-env.d.ts" || cp "$SAUVE/next-env.d.ts" next-env.d.ts; }
  rm -r "$SAUVE"
}
trap remettre EXIT

set -a; . ./.env; [[ -f .env.local ]] && . ./.env.local; set +a
# la base de RECETTE (jamais celle du serveur de production) : une page pré-rendue qui lit la base lit la recette
DATABASE_URL=$(BASE=svav_recette node -e 'const u = new URL(process.env.DATABASE_URL); u.pathname = "/" + process.env.BASE; console.log(u.toString())')
export DATABASE_URL NODE_OPTIONS=--max-old-space-size=8192

echec=0
for mode in turbopack webpack; do
  sortie="$DOSSIER/next-$mode"
  journal="$DOSSIER/$JOUR-$mode.log"
  debut=$(date +%s)
  if [[ $mode == webpack ]]; then drapeau=--webpack; else drapeau=; fi
  if SVAV_DIST_DIR="$sortie" node_modules/.bin/next build $drapeau > "$journal" 2>&1; then
    echo "✅ next build ${drapeau:-(production, Turbopack)} : OK en $(( $(date +%s) - debut )) s — $journal"
  else
    echo "⛔ next build ${drapeau:-(production, Turbopack)} : ÉCHEC — $journal"
    grep -E "error TS|Type error|Error:|Module not found|Failed to" "$journal" | head -20
    echec=1
  fi
  # la construction est un fichier de travail : effacée (dans .captures/ seulement)
  [[ -d "$sortie" ]] && rm -r "$sortie"
done

# ③ 🔴🔴 (Arno, 06/12/2026) LE REJEU DES MIGRATIONS sur une base vide jetable (`npm run verif:migrations`) : la 553 a échoué en PRODUCTION (un UPDATE
#    lisait une table créée plus loin dans la même migration), invisible en recette (table déjà là) et à l'essai à blanc (aucune migration appliquée).
debut=$(date +%s)
journal="$DOSSIER/$JOUR-migrations.log"
if (unset DATABASE_URL; node_modules/.bin/tsx scripts/verif-migrations.ts) > "$journal" 2>&1; then
  echo "✅ migrations rejouées sur une base vide jetable : OK en $(( $(date +%s) - debut )) s — $journal"
else
  echo "⛔ migrations rejouées sur une base vide jetable : ÉCHEC — $journal"
  grep -E "⛔|ERROR|LINE" "$journal" | head -10
  echec=1
fi
exit $echec
