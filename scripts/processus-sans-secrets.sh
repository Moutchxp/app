#!/bin/bash
# ══ Lister les processus SANS JAMAIS afficher un secret (Arno, 17/12/2026 — lot « jeton Drive affiché par pgrep -fl ») ═══════════════════
#
#   scripts/processus-sans-secrets.sh                  → tous les processus : pid, ppid, durée, nom (comm)
#   scripts/processus-sans-secrets.sh next             → ceux dont le nom ou la ligne de commande contient « next » (insensible à la casse)
#   scripts/processus-sans-secrets.sh --args next      → ajoute la ligne de commande, MASQUÉE
#   scripts/processus-sans-secrets.sh --port 3000      → qui écoute sur le port TCP 3000 (lsof) : pid, nom
#   … | scripts/processus-sans-secrets.sh --masquer    → filtre : masque ce qui arrive sur l'entrée standard
#
# POURQUOI. Sur macOS, `pgrep -fl` (ou `-lf`) affiche L'ENVIRONNEMENT d'un processus Node qui a changé son titre (`process.title`, ce que font
# `next-server` — node_modules/next/dist/server/lib/start-server.js — et `npm run …`) : les premières variables du .env apparaissent comme si
# c'étaient des arguments. Le 17/12/2026 à 5 h 34, un `pgrep -fl` lancé pour retrouver le serveur de recette a affiché la valeur de
# GOOGLE_DRIVE_REFRESH_TOKEN (déjà le 13/11/2026, passé inaperçu). `ps aux`, `ps -ef`, `ps -o command` n'affichent pas l'environnement, mais
# affichent les ARGUMENTS de tous les processus, où un secret peut passer (URL de base avec mot de passe, `--token …`).
# Ce script n'emploie que `ps -o … comm` / `ps -o … command` et `lsof`, jamais `pgrep -fl` ni `ps -E`, et MASQUE toute valeur ressemblant à un
# secret avant de l'afficher. Les formes interdites sont refusées à l'agent par scripts/garde-processus.mts (voir AGENTS.md).
set -uo pipefail

masquer() {
  perl -pe '
    s{(://)[^/\s@]+@}{$1***@}g;                                                                        # identifiants dans une URL
    s{(?<![\w/.\-])1//[A-Za-z0-9_\-]+}{***}g; s{ya29\.[A-Za-z0-9_\-.]+}{***}g;                            # jetons Google
    s{(Authorization:\s*\w+\s+)\S+}{$1***}gi;                                                            # en-tête d’autorisation
    s{(--?[A-Za-z_-]*(?:token|secret|password|passwd|mot-de-passe|jeton|cle|key|auth)[A-Za-z_-]*)([= ])\S+}{$1$2***}gi;  # option dont le nom dit « secret », suivie de sa valeur
    s{\b([A-Za-z_][A-Za-z0-9_]*=)[^\s]+}{$1***}g;                                                        # NOM=valeur, toute variable
    s{(?<![\w/.\-])[A-Za-z0-9+/=_\-]{40,}(?![\w/.\-])}{***}g;                                           # longue chaîne opaque
  '
}

usage() { sed -n '2,8p' "$0" | sed 's/^# \{0,3\}//'; }

MODE=liste; MOTIF=""; PORT=""
while (( $# )); do
  case $1 in
    --masquer) MODE=masquer ;;
    --args) MODE=args ;;
    --port) MODE=port; PORT=${2:-}; shift ;;
    --port=*) MODE=port; PORT=${1#*=} ;;
    -h|--help) usage; exit 0 ;;
    -*) echo "option inconnue : $1" >&2; usage >&2; exit 2 ;;
    *) MOTIF=$1 ;;
  esac
  shift
done

case $MODE in
  masquer) masquer ;;
  port)
    [[ $PORT =~ ^[0-9]+$ ]] || { echo "--port attend un numéro de port" >&2; exit 2; }
    # lsof : « p<pid> » puis « c<nom> » par processus ; jamais la ligne de commande
    lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -Fpc 2>/dev/null | awk '/^p/ { pid = substr($0, 2) } /^c/ { print pid, substr($0, 2) }' | sort -u
    ;;
  liste|args)
    if [[ $MODE == args ]]; then colonnes='pid=,ppid=,etime=,command='; else colonnes='pid=,ppid=,etime=,comm='; fi
    # l'instantané est pris d'abord (le filtre qui suit n'y figure pas), masqué AVANT le filtre (un motif ne peut pas servir à confirmer une
    # valeur), et ce script et ses enfants directs (ps, perl) en sont retirés
    instantane=$(ps -axo "$colonnes")
    printf '%s\n' "$instantane" | masquer | awk -v moi="$$" '$2 != moi' | grep -v -F 'processus-sans-secrets' \
      | { if [[ -n $MOTIF ]]; then grep -i -F -- "$MOTIF"; else cat; fi; }
    ;;
esac
