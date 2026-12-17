#!/bin/bash
# ══ psql sans secret en argument (Arno, 17/12/2026 — lot « jeton Drive affiché par pgrep -fl ») ══════════════════════════════════════════════
#
# À SOURCER (`. scripts/psql-sans-secret.sh`), jamais à lancer. Donne `psql_sans_secret URL [options psql…]` : si l'URL de connexion porte un
# mot de passe, il passe par PGPASSWORD — l'environnement, que la liste des processus n'affiche pas — et psql ne reçoit en argument que l'URL
# SANS lui ; sans mot de passe, l'URL est transmise telle quelle. Rien n'est jamais affiché. Bash 3.2 du Mac et bash 5 du serveur.
#
#   . scripts/psql-sans-secret.sh
#   psql_sans_secret "$DATABASE_URL" -X -At -c 'select 1'
#
# Pour un autre outil (pg_dump, pg_restore…) : `pg_analyser_url "$URL"` pose _PG_URL_SANS_MDP, _PG_MDP (décodé) et _PG_A_MDP (0/1) ; puis
#   if (( _PG_A_MDP )); then PGPASSWORD=$_PG_MDP pg_dump "$_PG_URL_SANS_MDP" …; else pg_dump "$_PG_URL_SANS_MDP" …; fi
#
# POURQUOI : `psql "$DATABASE_URL"` met l'URL ENTIÈRE dans les arguments du processus psql, lisibles par `ps` pendant toute la requête. Sur le
# Mac l'URL n'a pas de mot de passe ; la règle vaut partout quand même (garde : app/lib/garde/secretsEnArgument.guard.test.ts).

# $1 = URL de connexion. Un mot de passe est la partie « :mdp » du « utilisateur:mdp@ » ; encodé pour l'URL (%40…), il est décodé pour PGPASSWORD.
pg_analyser_url() {
  local url=$1 schema reste auth hote mdp
  _PG_URL_SANS_MDP=$url; _PG_MDP=''; _PG_A_MDP=0
  case $url in postgres://*|postgresql://*) ;; *) return 0 ;; esac
  schema=${url%%://*}; reste=${url#*://}
  case $reste in *@*) ;; *) return 0 ;; esac
  auth=${reste%%@*}; hote=${reste#*@}
  case $auth in *:*) ;; *) return 0 ;; esac
  mdp=${auth#*:}; auth=${auth%%:*}
  _PG_MDP=$(printf '%b' "${mdp//\%/\\x}")
  _PG_A_MDP=1
  _PG_URL_SANS_MDP="$schema://$auth@$hote"
}

psql_sans_secret() {
  local url=${1:-}; shift
  [[ -n $url ]] || { echo "psql_sans_secret : URL de connexion manquante" >&2; return 2; }
  pg_analyser_url "$url"
  if (( _PG_A_MDP )); then PGPASSWORD=$_PG_MDP psql "$_PG_URL_SANS_MDP" "$@"; else psql "$_PG_URL_SANS_MDP" "$@"; fi
}
