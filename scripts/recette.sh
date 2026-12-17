#!/bin/bash
# ══ npm run recette — le site sur le Mac, en MODE RECETTE (lot RECETTE-MAC, 16/10/2026) ═══════════════════════════════
#
#   npm run recette               → base « svav_recette » (copie des données de Gestion du serveur), aucune écriture
#                                   dans la base principale du Mac ;
#   npm run recette -- --base-mac → base principale du Mac (« sansvisavis »), à la demande expresse seulement.
#
# Pose SVAV_RECETTE=1 : aucun mail réel, aucun agenda, aucune écriture Drive (cf. app/lib/recette/). Le serveur refuse ce
# mode en production (vérifié au démarrage). L'adresse de la base n'est jamais affichée.
set -euo pipefail
cd "$(dirname "$0")/.."
# 🔴 Arno (17/12/2026) — un mot de passe de l'URL de base ne passe JAMAIS en argument de psql (PGPASSWORD + URL sans lui).
. scripts/psql-sans-secret.sh

BASE=svav_recette
[[ "${1:-}" == "--base-mac" ]] && BASE=""

# 🔴 Arno (15/11/2026) — RÉGLAGES DE RECETTE FOURNIS À L'APPEL (jamais écrits dans un fichier) : gardés tels quels même si .env en dit autre chose.
#   RECETTE_URL_PUBLIQUE=https://<nom>.trycloudflare.com → adresse des liens des mails (GESTION_URL_APPLICATION, la même variable qu'en
#                                                          production) et nom d'hôte admis par le serveur de développement (RECETTE_ORIGINES_DEV) ;
#   RECETTE_ENVOI_REEL_VERS=<adresse>                    → l'exception d'envoi réel (cf. app/lib/recette/garde.ts), base svav_recette seulement.
APPEL_URL_PUBLIQUE="${RECETTE_URL_PUBLIQUE:-}"; APPEL_ENVOI_REEL="${RECETTE_ENVOI_REEL_VERS:-}"; APPEL_CLIENT_ESSAI="${RECETTE_CLIENT_ESSAI:-}"
set -a; . ./.env; [[ -f .env.local ]] && . ./.env.local; set +a
RECETTE_ENVOI_REEL_VERS="$APPEL_ENVOI_REEL"
# 🔴 Arno (05/12/2026) — RECETTE_CLIENT_ESSAI=<adresse> : la boîte qui joue le CLIENT (essai réel), seconde et dernière adresse permise.
RECETTE_CLIENT_ESSAI="$APPEL_CLIENT_ESSAI"
if [[ -n "$APPEL_URL_PUBLIQUE" ]]; then
  if [[ ! "$APPEL_URL_PUBLIQUE" =~ ^https://[a-z0-9-]+\.trycloudflare\.com/?$ ]]; then
    echo "⛔ RECETTE_URL_PUBLIQUE doit être une adresse https://<nom>.trycloudflare.com : rien n'est lancé."; exit 1
  fi
  GESTION_URL_APPLICATION="${APPEL_URL_PUBLIQUE%/}"
  RECETTE_ORIGINES_DEV="$(node -e 'console.log(new URL(process.argv[1]).hostname)' "$APPEL_URL_PUBLIQUE")"
  echo "▶ RECETTE publiée : ${GESTION_URL_APPLICATION} (liens des mails de recette)"
  # 🔴🔴 (Arno, 14/12/2026, (B)) LE TUNNEL RÉPOND-IL ? Injoignable (nom inconnu, refus, délai, 530 de Cloudflare) : les liens des mails mèneront à une
  #    page d'erreur hors de ce Mac — dit ici, et dans le bandeau RECETTE (le serveur le sonde ensuite chaque minute). Un 502 est normal ICI : le site
  #    ne tourne pas encore derrière le tunnel.
  CODE_TUNNEL=$(curl -s -o /dev/null -m 8 -w '%{http_code}' "${GESTION_URL_APPLICATION}/logo-rond.png" 2>/dev/null || true)
  if [[ -z "$CODE_TUNNEL" || "$CODE_TUNNEL" == "000" || "$CODE_TUNNEL" == "530" ]]; then
    echo "⚠️  Adresse publique injoignable : les liens des mails ne s'ouvriront pas hors de ce Mac (${GESTION_URL_APPLICATION} ne répond pas : relancez le tunnel, puis la recette avec sa nouvelle adresse)."
  fi
else
  echo "ℹ︎  Aucune adresse publique : les liens des mails ne s'ouvrent que sur ce Mac (http://localhost:3000)."
fi
if [[ -n "$BASE" ]]; then
  DATABASE_URL=$(BASE="$BASE" node -e 'const u = new URL(process.env.DATABASE_URL); u.pathname = "/" + process.env.BASE; console.log(u.toString())')
fi
if ! psql_sans_secret "$DATABASE_URL" -X -At -c 'select 1' >/dev/null 2>&1; then
  echo "⛔ La base « ${BASE:-de la configuration} » est introuvable : rien n'est lancé."
  [[ -n "$BASE" ]] && echo "   Créez-la d'abord (copie des données de Gestion du serveur), ou lancez « npm run recette -- --base-mac »."
  exit 1
fi
if [[ -n "$RECETTE_ENVOI_REEL_VERS" ]]; then
  echo "▶ RECETTE — base : $(psql_sans_secret "$DATABASE_URL" -X -At -c 'select current_database()') — envois réels demandés vers ${RECETTE_ENVOI_REEL_VERS} SEULEMENT (contrôlé au démarrage du serveur)."
else
  echo "▶ RECETTE — base : $(psql_sans_secret "$DATABASE_URL" -X -At -c 'select current_database()') — aucun envoi réel."
fi
export DATABASE_URL SVAV_RECETTE=1 NEXT_TURBO=0 RECETTE_ENVOI_REEL_VERS RECETTE_CLIENT_ESSAI
[[ -n "$APPEL_URL_PUBLIQUE" ]] && export GESTION_URL_APPLICATION RECETTE_ORIGINES_DEV
# 🔴 AUDIT DE SÉCURITÉ (Arno, 06/12/2026) — recette PUBLIÉE par un tunnel Cloudflare : l'adresse du visiteur n'existe que dans l'en-tête
# `CF-Connecting-IP`, que Cloudflare écrit lui-même (il écrase celui du client). Sans le déclarer, AUCUNE limite par adresse ne s'appliquait à
# la recette publiée (essais de connexion, routes publiques) : seule la limite par compte jouait. Posé seulement quand la recette est publiée,
# et seulement si rien n'est déjà réglé. Sans tunnel : rien ne change (aucun en-tête n'est cru).
[[ -n "$APPEL_URL_PUBLIQUE" && -z "${CADENCE_ENTETE_IP:-}" ]] && export CADENCE_ENTETE_IP=cf-connecting-ip
# 🔴🔴 (05/12/2026, soir — audit de réactivité) TURBOPACK, le bundler par défaut de `next dev` en Next 16.4. Le passage à webpack du matin (boucle
# « Chargement… » attribuée au journal écrit dans .captures/) coûtait cher : le serveur webpack montait à 14 Go de mémoire en une demi-heure (le Mac
# entier en swap), recompilait les pages laissées inactives et imposait des rechargements complets (37 dans la journée). MESURÉ le 05/12/2026 sous
# Turbopack, en mode recette, journal écrit dans .captures/ : aucune boucle (page du suivi ouverte 90 s, puis .tsx, .json, .png, .log écrits dans
# .captures/ : 0 recompilation, 0 relecture) ; 1,9 Go de mémoire après les 7 pages mesurées ; pages 2 à 10 fois plus rapides. La lecture bornée du suivi
# (« Réessayer », eab9b407) reste la protection côté écran. `next dev --webpack` reste possible à la main en cas de besoin.
# Le cache de .next est d'abord purgé s'il dépasse 10 Go (le même garde-fou que `npm run dev`), jamais sous un serveur vivant.
node_modules/.bin/tsx app/scripts/purger-cache-next.ts || true
exec node_modules/.bin/next dev
