#!/usr/bin/env bash
# U2 parity review REPEAT: reviewer-owned probes and the walkthroughs named in the run prompt, one at a time (limited free memory), on the
# review's own isolated build (tmp/u2-parity-repeat2/out/validate) and task-owned LocalDB instance EqU2ParRep2247.
set -u
cd /f/CODEX/EQ_MAINTENANCE
export EQ_ARTIFACTS="F:/CODEX/EQ_MAINTENANCE/tmp/u2-parity-repeat2/out/validate/backend" EQ_WEBROOT="F:/CODEX/EQ_MAINTENANCE/tmp/u2-parity-repeat2/out/validate/webroot" EQ_LOCALDB_INSTANCE=EqU2ParRep2247 EQ_CHROME_LOCAL_ONLY=1
EV=docs/evidence/U2-parity-review/repeat-20261124-2250; E=$EV/walkthroughs; L=$EV/logs/runs.log
mkdir -p $E
run() { local name=$1; shift; echo "$(date +%T) start $name (free $(grep MemFree /proc/meminfo | awk '{print int($2/1024)}') MB)" >> $L; timeout 2400 node "$@" > $E/$name.log 2>&1; echo "$(date +%T) $name exit $?" >> $L; }
for n in ${RUNS:-app-probe proto-probe dashboards eq-work admin qc-viewer a11y behaviour tv-probe}; do
  case $n in
    app-probe) run app-probe tmp/u2-parity-repeat2/app-probe.mjs $EV ;;
    proto-probe) run proto-probe tmp/u2-parity-repeat2/proto-probe.mjs $EV ;;
    dashboards) run dashboards tools/p09/dashboard-walkthrough.mjs $E/dashboards ;;
    eq-work) run eq-work tools/p07/work-walkthrough.mjs $E/eq-work ;;
    admin) run admin tools/p06/admin-walkthrough.mjs $E/admin ;;
    qc-viewer) run qc-viewer tools/p10/viewer-walkthrough.mjs $E/qc-viewer ;;
    a11y) run a11y tools/p11/a11y-audit.mjs $E/a11y ;;
    behaviour) run behaviour tools/repair-u2b/probe-behaviour.mjs $E/behaviour ;;
    tv-probe) run tv-probe tools/repair-u2b/probe-tv.mjs $E/tv-probe.json u2rep ;;
  esac
done
echo "$(date +%T) ALL DONE" >> $L
