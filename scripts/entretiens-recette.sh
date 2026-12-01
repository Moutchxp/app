#!/bin/bash
# ══ SUIVI DES ENTRETIENS — COMMANDES DE RECETTE SEULEMENT (Arno, 01/12/2026, 14h07, lot F3) ════════════════════════════════════════════════════════
#
#   npm run entretiens:simuler -- --date=AAAA-MM-JJ → un passage complet (rappels J-45 + alertes au service gestion) comme si l'on était ce jour-là
#                                                    (10 h 30, Paris), sans toucher à l'horloge ;
#   npm run entretiens:demo                        → le jeu de démonstration « _TEST CAS 01 … 20 » (rejouable : un cas déjà posé n'est pas reposé).
#
# TOUJOURS sur la base « svav_recette » (la commande le revérifie et REFUSE sinon), en MODE RECETTE (SVAV_RECETTE=1 : verrou réseau posé et
# auto-contrôlé avant tout envoi ; seule l'adresse a.jorel@sansvisavis.com reçoit pour de vrai). L'adresse de la base n'est jamais affichée.
set -euo pipefail
cd "$(dirname "$0")/.."
QUOI="${1:-}"; shift || true
if [[ "$QUOI" != "simuler" && "$QUOI" != "demo" ]]; then echo "⛔ Usage : npm run entretiens:simuler -- --date=AAAA-MM-JJ | npm run entretiens:demo"; exit 1; fi
set -a; . ./.env; [[ -f .env.local ]] && . ./.env.local; set +a
DATABASE_URL=$(BASE=svav_recette node -e 'const u = new URL(process.env.DATABASE_URL); u.pathname = "/" + process.env.BASE; console.log(u.toString())')
export DATABASE_URL SVAV_RECETTE=1 RECETTE_ENVOI_REEL_VERS=a.jorel@sansvisavis.com
exec npx tsx --conditions=react-server "app/scripts/entretiens-${QUOI}.ts" "$@"
