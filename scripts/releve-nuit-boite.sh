#!/bin/bash
# RELEVÉ DE NUIT — QUI INTERROGE LA BOÎTE PROFESSIONNELLE EN IMAP, ET QUAND (Arno, 14/12/2026 ; docs/PLAN_CORRECTION_RELEVE_2026-12.md, § 6).
# À lancer par Arno, de préférence le matin (après une nuit), sur son Mac :
#   bash /Users/macbookprom4arnaud/sansvisavis/app/scripts/releve-nuit-boite.sh            les 3 dernières nuits
#   bash /Users/macbookprom4arnaud/sansvisavis/app/scripts/releve-nuit-boite.sh --nuits=7  (1 à 14)
#
# LECTURE SEULE, PARTOUT :
#   · le SERVEUR (svav-prod) : UNE commande ssh, non interactive, sans mot de passe demandé. Le journal de la relève Gestion, de la veille, du
#     serveur web et de la surveillance (journalctl) ; la base en session LECTURE SEULE (default_transaction_read_only=on) : releve_run (les
#     relèves de la veille) et capture_sortants_passe (les captures des envoyés) — des heures et des résultats. Rien n'est démarré, arrêté,
#     rechargé ni écrit ; aucun fichier de réglages n'est lu (aucun secret ne peut sortir) ; les adresses e-mail sont masquées SUR LE SERVEUR.
#   · ce MAC : l'historique de veille et de réveil (pmset), l'état des agents de l'application (launchctl), les programmes connectés en IMAP
#     (lsof) — des heures et des comptes ;
#   · l'ÉCOUTE DE MAIL de la nuit, si elle a été lancée la veille au soir (scripts/releve-nuit-mail.sh).
# Puis le BILAN (scripts/releve-nuit-boite.ts) : nuit par nuit, heure par heure, qui ouvre des sessions, qui se fait refuser par Gmail, et
# l'état du Mac à chaque refus. Tout est rangé dans .captures/releve-nuit-boite/ ; l'écran n'en montre que le début.
set -uo pipefail
APP=/Users/macbookprom4arnaud/sansvisavis/app
D="$APP/.captures/releve-nuit-boite"
cd "$APP" || { echo "ÉCHEC — dossier du dépôt introuvable"; exit 1; }
NUITS=3
case "${1:-}" in
  --nuits=*) NUITS="${1#--nuits=}" ;;
  "") ;;
  *) echo "option inconnue : $1 (--nuits=N, de 1 à 14)"; exit 1 ;;
esac
if ! [[ "$NUITS" =~ ^[0-9]+$ ]] || [ "$NUITS" -lt 1 ] || [ "$NUITS" -gt 14 ]; then echo "--nuits : un nombre de 1 à 14 (lu : « $NUITS »)"; exit 1; fi
mkdir -p "$D" || { echo "ÉCHEC — dossier $D impossible à créer"; exit 1; }
H=$(date +%Y-%m-%d-%H%M%S)
SERVEUR="$D/serveur-$H.tsv"
MAC="$D/mac-$H.tsv"

# ── 1. LE SERVEUR : une seule commande ssh, lecture seule ──────────────────────────────────────────────────────────────────────────────
echo "1/3 serveur (lecture seule, une commande ssh) …"
ssh -o BatchMode=yes -o ConnectTimeout=20 svav-prod "python3 - $NUITS" > "$SERVEUR" 2> "$SERVEUR.erreurs" <<'PY'
import datetime as dt, re, subprocess, sys

NUITS = max(1, min(14, int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 3))
ADRESSE = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')

def lancer(cmd, delai=300):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, errors='replace', timeout=delai)
        if r.returncode != 0: return None, '[code %d] %s' % (r.returncode, ADRESSE.sub('<adresse>', r.stderr.strip())[:200])
        return r.stdout, None
    except Exception as e:
        return None, '[commande impossible : %s]' % e

def propre(s, n=300):
    return ADRESSE.sub('<adresse>', s).replace('\t', ' ').replace('\r', ' ').replace('\n', ' ')[:n]

maintenant = dt.datetime.now().astimezone()
depuis = (maintenant - dt.timedelta(days=NUITS)).replace(hour=20, minute=0, second=0, microsecond=0)
print('M\tmaintenant\t' + maintenant.isoformat())
print('M\tdepuis\t' + depuis.isoformat())
rev, _ = lancer(['cat', '/home/ubuntu/sansvisavis/current/REVISION'])
print('M\trevision\t' + (rev or '?').strip()[:12])

LIGNE = re.compile(r'^(\S+) \S+ ([^\[: ]+)(?:\[(\d+)\])?: ?(.*)$')
UNITES = [
    ('gestion', 'svav-gestion-continu.service', None),
    ('veille', 'svav-veille.service', re.compile(r'passe complète|étape (releveAuto|echeanceApprofondie|preCochageRepondu|captureSortants|fermerConnexionImap) |IMAP|imap|exceeded|Command failed|NoConnection')),
    ('web', 'svav-next.service', re.compile(r'imap', re.I)),
    ('surveillance', 'svav-surveillance.service', re.compile(r'mail envoy')),
]
for court, unite, filtre in UNITES:
    sortie, erreur = lancer(['sudo', '-n', 'journalctl', '-u', unite, '--since', depuis.strftime('%Y-%m-%d %H:%M:%S'), '--no-pager', '-o', 'short-iso'])
    if erreur is not None:
        print('E\tjournal %s\t%s' % (court, erreur)); continue
    for l in sortie.splitlines():
        m = LIGNE.match(l)
        if not m: continue
        horodate = m.group(1)
        if re.search(r'[+-]\d{4}$', horodate): horodate = horodate[:-2] + ':' + horodate[-2:]
        try: quand = dt.datetime.fromisoformat(horodate)
        except ValueError: continue
        msg = m.group(4)
        if filtre is not None and not filtre.search(msg): continue
        print('J\t%s\t%s\t%s' % (quand.isoformat(), court, propre(msg)))

SQL_RELEVES = """
SELECT 'R', to_char(demarre_le AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
       coalesce(to_char(termine_le AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), '-'), declencheur, resultat,
       left(regexp_replace(regexp_replace(coalesce(erreur, ''), '[A-Za-z0-9._%%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}', '<adresse>', 'g'), '[[:space:]]+', ' ', 'g'), 200)
  FROM releve_run WHERE demarre_le >= '%s' ORDER BY demarre_le
""" % depuis.isoformat()
SQL_CAPTURES = """
SELECT 'C', to_char(debut AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), resultat
  FROM capture_sortants_passe WHERE debut >= '%s' ORDER BY debut
""" % depuis.isoformat()
sortie, erreur = lancer(['sudo', '-n', '-u', 'postgres', 'env', 'PGOPTIONS=-c default_transaction_read_only=on', 'psql', '-X', '-q', '-A', '-t',
                         '-F', '\t', '-v', 'ON_ERROR_STOP=1', '-d', 'sansvisavis', '-c', SQL_RELEVES, '-c', SQL_CAPTURES])
if erreur is not None: print('E\tbase\t' + erreur)
else:
    for l in sortie.splitlines():
        if l.startswith('R\t') or l.startswith('C\t'): print(l)
print('M\tfin\tok')
PY
CODE=$?
if [ "$CODE" -ne 0 ] || ! grep -q '^M	fin	ok' "$SERVEUR"; then
  echo "  ⚠ relevé du serveur incomplet (code ssh $CODE) — le bilan sera fait avec ce qui est arrivé. Détail : $SERVEUR.erreurs"
else
  echo "  ok : $(grep -c '^J' "$SERVEUR") ligne(s) de journal, $(grep -c '^R' "$SERVEUR") relève(s) de la veille, $(grep -c '^C' "$SERVEUR") capture(s) — $SERVEUR"
  [ -s "$SERVEUR.erreurs" ] || rm -f "$SERVEUR.erreurs"
fi

# ── 2. CE MAC : lecture seule ──────────────────────────────────────────────────────────────────────────────────────────────────────────
echo "2/3 ce Mac (lecture seule) …"
{
  printf 'M\tmaintenant\t%s\n' "$(date +%Y-%m-%dT%H:%M:%S%z | sed -E 's/([+-][0-9]{2})([0-9]{2})$/\1:\2/')"
  launchctl print "gui/$(id -u)" 2>/dev/null | grep -E '"com\.sansvisavis\.[^"]+" => (enabled|disabled)' \
    | sed -E 's/^[[:space:]]*"([^"]+)" => ([a-z]+).*$/A	\1	\2/'
  for f in "$HOME"/Library/LaunchAgents/com.sansvisavis.*.plist; do
    [ -e "$f" ] || continue
    l=$(basename "$f" .plist)
    if launchctl list "$l" > /dev/null 2>&1; then printf 'L\t%s\tcharge\n' "$l"; else printf 'L\t%s\tnon-charge\n' "$l"; fi
  done
  printf 'X\tMail\t%s\n' "$(pgrep -x Mail | wc -l | tr -d ' ')"
  printf 'X\trelever-gestion-continu\t%s\n' "$(pgrep -f relever-gestion-continu | wc -l | tr -d ' ')"
  printf 'X\tveille-run\t%s\n' "$(pgrep -f 'scripts/veille-run' | wc -l | tr -d ' ')"
  lsof -nP -iTCP:993 -sTCP:ESTABLISHED 2>/dev/null | awk 'NR > 1 { print $1, $9 }' | sort -u \
    | awk -v OFS='\t' '{ g = ($2 ~ /->\[?(2a00:1450:|2607:f8b0:|2404:6800:|142\.25[01]\.|172\.217\.|172\.253\.|74\.125\.|64\.233\.|173\.194\.|209\.85\.|216\.58\.|216\.239\.|108\.177\.)/); if (g) go[$1]++; else au[$1]++; vu[$1] = 1 }
                         END { for (p in vu) print "N", p, go[p] + 0, au[p] + 0 }'
  pmset -g log 2>/dev/null | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9:]{8} [+-][0-9]{4} (Sleep|Wake|DarkWake) +	' \
    | awk -F'\t' -v OFS='\t' '{ split($1, a, " "); tz = substr(a[3], 1, 3) ":" substr(a[3], 4, 2); print "P", a[1] "T" a[2] tz, a[4], substr($2, 1, 60) }'
} > "$MAC"
echo "  ok : $(grep -c '^P' "$MAC") changement(s) de veille/réveil, $(grep -c '^N' "$MAC") programme(s) connecté(s) en IMAP — $MAC"

# ── 3. LE BILAN ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
echo "3/3 bilan …"
perl -e 'alarm 300; exec @ARGV' npx tsx scripts/releve-nuit-boite.ts --serveur="$SERVEUR" --mac="$MAC"
