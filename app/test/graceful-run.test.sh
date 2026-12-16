#!/bin/sh
# Kjør: sh app/test/graceful-run.test.sh
set -u

script="$(cd "$(dirname "$0")/.." && pwd)/graceful-run.sh"
failures=0

check() {
  if [ "$2" = "$3" ]; then
    echo "ok   - $1"
  else
    echo "FAIL - $1 (forventet '$2', fikk '$3')"
    failures=$((failures + 1))
  fi
}

# Barnet avslutter selv: exit-koden skal propageres uten ventetid.
SHUTDOWN_DELAY_SECONDS=5 sh "$script" sh -c 'exit 3'
check "propagerer exit-kode fra barnet" 3 $?

# SIGTERM: barnet skal leve i hele ventetiden, og deretter få SIGTERM.
marker="$(mktemp)"
SHUTDOWN_DELAY_SECONDS=2 sh "$script" sh -c "trap 'date +%s > $marker; exit 7' TERM; while :; do sleep 0.1; done" >/dev/null &
pid=$!
sleep 1
sent=$(date +%s)
kill -TERM "$pid"
wait "$pid"
status=$?
received=$(cat "$marker")
rm -f "$marker"

check "propagerer exit-kode etter SIGTERM" 7 "$status"
check "barnet får SIGTERM etter ventetiden" 1 "$((received - sent >= 2))"

exit "$failures"
