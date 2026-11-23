#!/usr/bin/env bash
# Repair-U2 task-owned env (no screenshots) -> probes (tools/repair-u2/probe-*.mjs, PROBES="...") -> stop. Results in tmp/repair-u2/.
set -u
cd /f/CODEX/EQ_MAINTENANCE
S="C:/Users/yasas/AppData/Local/Temp/EqRepairU2-Codex-20261123"
export EQ_ARTIFACTS="$S/final/backend" EQ_WEBROOT="$S/final/webroot" EQ_LOCALDB_INSTANCE=EqU2RepairCodex EQ_CHROME_LOCAL_ONLY=1 U2_STATE_DIR="F:/CODEX/EQ_MAINTENANCE/tmp/repair-u2/state" MSYS_NO_PATHCONV=1
STOP="F:/CODEX/EQ_MAINTENANCE/tmp/repair-u2/state/stop-capture"
rm -f tmp/repair-u2/state/u2-env.json "$STOP"
node tools/repair-u2/capture-app.mjs tmp/repair-u2/none no-such-screen --keep "$STOP" > tmp/repair-u2/probe-capture.log 2>&1 &
CAP=$!
for i in $(seq 1 600); do grep -q '^READY' tmp/repair-u2/probe-capture.log 2>/dev/null && break; kill -0 $CAP 2>/dev/null || break; sleep 1; done
if grep -q '^READY' tmp/repair-u2/probe-capture.log; then
  for p in ${PROBES:-probe-lanes}; do node tools/repair-u2/$p.mjs http://127.0.0.1:5371 tmp/repair-u2/$p.json > tmp/repair-u2/$p.log 2>&1; echo "$p exit $?"; done
else echo "env not ready"; tail -5 tmp/repair-u2/probe-capture.log; fi
touch "$STOP"; wait $CAP; echo "capture exit $?"
