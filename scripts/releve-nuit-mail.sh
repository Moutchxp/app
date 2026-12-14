#!/bin/bash
# RELEVÉ DE NUIT — CE QUE MAIL (SUR CE MAC) DEMANDE À GMAIL EN IMAP (Arno, 14/12/2026 ; docs/PLAN_CORRECTION_RELEVE_2026-12.md, § 6).
#
# POURQUOI : la nuit, Gmail refuse d'ouvrir une session à la relève (« Account exceeded command or bandwidth limits ») ; la limite est celle de la
# BOÎTE, tous logiciels confondus. Mail est ouvert sur ce Mac et parle à Gmail en IMAP. Il inscrit chacune de ses commandes dans le journal du
# système, mais ce journal n'en garde que les dernières minutes : pour savoir ce que Mail fait LA NUIT, il faut l'écouter pendant la nuit.
#
# CE QUE FAIT CE SCRIPT : il lance en arrière-plan, jusqu'à 10h30 (ou l'heure donnée), deux écoutes en LECTURE SEULE, puis rend la main aussitôt.
#   · le journal de Mail (catégorie IMAPConnection) : par minute, le nombre de commandes envoyées, de connexions, de connexions nouvelles,
#     de LOGOUT, de refus du serveur (réponses NO/BAD), de « BYE », d'alertes, et les NOMS des commandes (STATUS, IDLE…) ;
#   · toutes les 5 minutes, les connexions IMAP (port 993) ouvertes sur ce Mac, par programme (Google ou non).
# Rien d'autre n'est gardé : ni adresse, ni objet, ni nom de dossier, ni contenu. Rien n'est envoyé nulle part. Aucun réglage n'est touché ;
# en particulier, la mise en veille du Mac n'est PAS empêchée (on veut voir ce que Mail fait d'ordinaire). Mac en veille : l'écoute dort aussi.
#
# UTILISATION (depuis n'importe quel dossier) :
#   bash /Users/macbookprom4arnaud/sansvisavis/app/scripts/releve-nuit-mail.sh              écoute jusqu'à 10h30
#   bash /Users/macbookprom4arnaud/sansvisavis/app/scripts/releve-nuit-mail.sh --jusqua=09:00
#   bash /Users/macbookprom4arnaud/sansvisavis/app/scripts/releve-nuit-mail.sh --etat       l'écoute tourne-t-elle ? dernières minutes
#   bash /Users/macbookprom4arnaud/sansvisavis/app/scripts/releve-nuit-mail.sh --arreter    l'arrête avant l'heure
# Les fichiers : .captures/releve-nuit-boite/mail-<date>.tsv et connexions-993-<date>.tsv. Le bilan les lit (scripts/releve-nuit-boite.sh).
set -uo pipefail
APP=/Users/macbookprom4arnaud/sansvisavis/app
D="$APP/.captures/releve-nuit-boite"
PIDS="$D/ecoute-en-cours.pids"
mkdir -p "$D" || { echo "dossier $D impossible à créer"; exit 1; }

en_cours() { [ -f "$PIDS" ] && while read -r p; do kill -0 "$p" 2>/dev/null && return 0; done < "$PIDS"; return 1; }

case "${1:-}" in
  --arreter)
    if ! en_cours; then echo "aucune écoute en cours"; rm -f "$PIDS"; exit 0; fi
    while read -r p; do pkill -TERM -P "$p" 2>/dev/null; kill -TERM "$p" 2>/dev/null; done < "$PIDS"
    rm -f "$PIDS"; echo "écoute arrêtée"; exit 0 ;;
  --etat)
    if en_cours; then echo "écoute EN COURS (fin prévue : $(cat "$D/ecoute-fin.txt" 2>/dev/null))"; else echo "aucune écoute en cours"; fi
    DERNIER=$(ls -t "$D"/mail-*.tsv 2>/dev/null | head -1)
    [ -n "$DERNIER" ] && { echo "── $DERNIER ($(($(wc -l < "$DERNIER") - 1)) minute(s) notée(s)), les 10 dernières :"; tail -10 "$DERNIER" | cut -c1-200; }
    exit 0 ;;
  --jusqua=*) FIN_HM="${1#--jusqua=}" ;;
  "") FIN_HM="10:30" ;;
  *) echo "option inconnue : $1 (--jusqua=HH:MM, --etat, --arreter)"; exit 1 ;;
esac

if en_cours; then echo "une écoute tourne déjà (fin prévue : $(cat "$D/ecoute-fin.txt" 2>/dev/null)) — --etat pour la voir, --arreter pour l'arrêter"; exit 1; fi
if ! [[ "$FIN_HM" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]]; then echo "heure de fin illisible : « $FIN_HM » (attendu HH:MM)"; exit 1; fi
MAINTENANT=$(date +%s)
FIN=$(date -j -f '%Y-%m-%d %H:%M:%S' "$(date +%Y-%m-%d) $FIN_HM:00" +%s)
[ "$FIN" -le "$MAINTENANT" ] && FIN=$(date -j -f '%Y-%m-%d %H:%M:%S' "$(date -v+1d +%Y-%m-%d) $FIN_HM:00" +%s)
DUREE=$((FIN - MAINTENANT))
FIN_LISIBLE=$(date -r "$FIN" '+%d/%m à %H:%M')
H=$(date +%Y-%m-%d-%H%M)
MAIL_TSV="$D/mail-$H.tsv"
CNX_TSV="$D/connexions-993-$H.tsv"

# 1) le journal de Mail, compté par minute. Les noms de commandes sont des mots IMAP en capitales ; rien d'autre de la ligne n'est écrit.
nohup /bin/bash -c '
  perl -e "alarm shift; exec @ARGV" "$1" /usr/bin/log stream --style compact --predicate "process == \"Mail\" AND category == \"IMAPConnection\"" 2>/dev/null |
  /usr/bin/awk -v OFS="\t" '"'"'
    BEGIN { print "minute", "commandes", "connexions", "nouvelles", "logout", "refus", "bye", "alertes", "verbes"; fflush() }
    function vider(   v, liste, k, n) {
      if (minute == "") return
      liste = ""; for (v in verbes) liste = liste (liste == "" ? "" : ",") v "=" verbes[v]
      n = 0; for (k in conns) n++
      print minute, cmd + 0, n, nouv + 0, ferm + 0, refus + 0, bye + 0, alerte + 0, liste; fflush()
      cmd = 0; nouv = 0; ferm = 0; refus = 0; bye = 0; alerte = 0; split("", verbes); split("", conns)
    }
    /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] / {
      m = substr($0, 1, 16)
      if (m != minute) { vider(); minute = m }
      if (match($0, /<0x[0-9a-f]+/)) { c = substr($0, RSTART, RLENGTH); conns[c] = 1; if (!(c in vus)) { vus[c] = 1; nouv++ } }
      if (match($0, /Wrote: [^ ]+ [A-Z]+( [A-Z]+)?/)) { s = substr($0, RSTART, RLENGTH); n = split(s, p, " "); v = (p[3] == "UID" && n >= 4) ? "UID " p[4] : p[3]; cmd++; verbes[v]++; if (v == "LOGOUT") ferm++ }
      if ($0 ~ /Read: [^ *+]+ (NO|BAD)( |$)/) refus++
      if ($0 ~ /Read: \* BYE/) bye++
      if ($0 ~ /ALERT|[Ee]xceeded/) alerte++
    }
    END { vider() }
  '"'"' > "$2"
' _ "$DUREE" "$MAIL_TSV" > /dev/null 2>&1 &
P1=$!

# 2) toutes les 5 minutes : les connexions IMAP (993) établies sur ce Mac, par programme, Google ou non (les adresses ne sont pas gardées).
nohup /bin/bash -c '
  fin=$1; f=$2
  printf "heure\tprogramme\tconnexions_google\tconnexions_autres\n" > "$f"
  while [ "$(date +%s)" -lt "$fin" ]; do
    h=$(date "+%Y-%m-%d %H:%M")
    lignes=$(/usr/sbin/lsof -nP -iTCP:993 -sTCP:ESTABLISHED 2>/dev/null | /usr/bin/awk "NR > 1 { print \$1, \$9 }" | sort -u)
    if [ -z "$lignes" ]; then printf "%s\t(aucune)\t0\t0\n" "$h" >> "$f"
    else
      printf "%s\n" "$lignes" | /usr/bin/awk -v h="$h" -v OFS="\t" "{ g = (\$2 ~ /->\\[?(2a00:1450:|2607:f8b0:|2404:6800:|2800:3f0:|2c0f:fb50:|142\\.25[01]\\.|172\\.217\\.|172\\.253\\.|74\\.125\\.|64\\.233\\.|173\\.194\\.|209\\.85\\.|216\\.58\\.|216\\.239\\.|108\\.177\\.)/); if (g) go[\$1]++; else au[\$1]++; vu[\$1] = 1 }
        END { for (p in vu) print h, p, go[p] + 0, au[p] + 0 }" >> "$f"
    fi
    reste=$(( fin - $(date +%s) )); [ "$reste" -gt 300 ] && reste=300; [ "$reste" -gt 0 ] && sleep "$reste"
  done
' _ "$FIN" "$CNX_TSV" > /dev/null 2>&1 &
P2=$!
disown "$P1" "$P2" 2>/dev/null
printf "%s\n%s\n" "$P1" "$P2" > "$PIDS"
echo "$FIN_LISIBLE" > "$D/ecoute-fin.txt"
sleep 2
if en_cours; then
  echo "ÉCOUTE LANCÉE — jusqu'au $FIN_LISIBLE (lecture seule : rien n'est envoyé, aucun réglage n'est touché)."
  echo "  journal de Mail, par minute : $MAIL_TSV"
  echo "  connexions IMAP de ce Mac, toutes les 5 min : $CNX_TSV"
  echo "  pour voir où elle en est : bash $APP/scripts/releve-nuit-mail.sh --etat"
else
  echo "ÉCHEC — l'écoute ne tourne pas (rien n'a été modifié)."; rm -f "$PIDS"; exit 1
fi
