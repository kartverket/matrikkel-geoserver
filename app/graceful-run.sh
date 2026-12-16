#!/bin/sh
# Kjører kommandoen i argumentene. Ved SIGTERM/SIGINT venter vi SHUTDOWN_DELAY_SECONDS før
# signalet videresendes. Kubernetes sender SIGTERM samtidig som poden fjernes fra endpoints,
# så uten ventetid stoppes GeoServer mens nye kall fortsatt kommer inn.
set -eu

child=
trap 'echo "SIGTERM mottatt, venter ${SHUTDOWN_DELAY_SECONDS:-20}s"
  sleep "${SHUTDOWN_DELAY_SECONDS:-20}"
  [ -n "$child" ] && kill -TERM "$child" || true' TERM INT

"$@" &
child=$!

# Første wait avbrytes av trap, andre wait henter faktisk exit-kode.
wait "$child" && status=0 || status=$?
if kill -0 "$child" 2>/dev/null; then
  wait "$child" && status=0 || status=$?
fi
exit "$status"
