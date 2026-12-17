#!/bin/sh
# ══ Empreinte d'un secret SANS l'afficher (Arno, 17/12/2026 — lot « jeton Drive affiché par pgrep -fl ») ═══════════════════════════════════
#
# Calcule l'empreinte SHA-256 tronquée à 8 caractères de la valeur d'UNE variable d'un fichier .env — pour comparer deux .env (recette,
# production) sans jamais lire ni afficher la valeur. La valeur est normalisée comme dotenv et `.trim()` la lisent : dernière affectation,
# retour chariot retiré, espaces rognés, guillemets d'encadrement retirés, commentaire « # … » retiré d'une valeur non citée.
#
#   scripts/empreinte-variable.sh NOM [fichier]        (fichier par défaut : le .env à la racine du dépôt)
#
# Sortie : « NOM : sha256/8 = xxxxxxxx (N caractères) », ou « NOM : absent ». Codes : 0 présent, 3 absent ou vide, 2 erreur d'appel.
# POSIX sh, aucune dépendance : fonctionne tel quel sur le Mac (shasum) et sur le serveur Ubuntu (sha256sum). Épreuves :
# app/lib/ops/empreinteVariable.test.ts.
set -u
nom=${1:-}
fichier=${2:-"$(cd "$(dirname "$0")/.." && pwd)/.env"}
case $nom in ''|*[!A-Za-z0-9_]*) echo "usage : $0 NOM_DE_VARIABLE [fichier .env]" >&2; exit 2 ;; esac
[ -r "$fichier" ] || { echo "fichier illisible : $fichier" >&2; exit 2; }

ligne=$(grep -E "^[[:space:]]*(export[[:space:]]+)?${nom}[[:space:]]*=" "$fichier" | tail -n 1)
[ -n "$ligne" ] || { echo "$nom : absent"; exit 3; }
v=${ligne#*=}
v=$(printf '%s' "$v" | tr -d '\r' | sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//')
case $v in
  \"*) v=${v#\"}; v=${v%%\"*} ;;                                           # « "valeur" # commentaire » → valeur
  \'*) v=${v#\'}; v=${v%%\'*} ;;
  *) v=${v%%#*}; v=$(printf '%s' "$v" | sed -E 's/[[:space:]]+$//') ;;   # « valeur # commentaire » → valeur
esac
[ -n "$v" ] || { echo "$nom : absent"; exit 3; }

if command -v shasum >/dev/null 2>&1; then h=$(printf '%s' "$v" | shasum -a 256); else h=$(printf '%s' "$v" | sha256sum); fi
printf '%s : sha256/8 = %s (%s caractères)\n' "$nom" "$(printf '%s' "$h" | cut -c1-8)" "${#v}"
