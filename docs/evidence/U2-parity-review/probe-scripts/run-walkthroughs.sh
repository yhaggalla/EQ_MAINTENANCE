#!/usr/bin/env bash
# U2 parity review: independent reruns of the browser walkthroughs most affected by the restyle, one at a time (limited free memory),
# on the review's own isolated build (tmp/u2-parity/out/validate) and task-owned LocalDB instance EqU2Parity. Each driver uses its own
# marked EqMaintenanceDisposable_* database and drops it. Results in docs/evidence/U2-parity-review/walkthroughs/<name>.
set -u
cd /f/CODEX/EQ_MAINTENANCE
export EQ_ARTIFACTS="F:/CODEX/EQ_MAINTENANCE/tmp/u2-parity/out/validate/backend" EQ_WEBROOT="F:/CODEX/EQ_MAINTENANCE/tmp/u2-parity/out/validate/webroot" EQ_LOCALDB_INSTANCE=EqU2Parity EQ_CHROME_LOCAL_ONLY=1
E=docs/evidence/U2-parity-review/walkthroughs; L=docs/evidence/U2-parity-review/logs/walkthrough-runs.log
mkdir -p $E
run() { local name=$1; shift; echo "$(date +%T) start $name (free $(grep MemFree /proc/meminfo | awk '{print int($2/1024)}') MB)" >> $L; timeout 2400 node "$@" > $E/$name.log 2>&1; echo "$(date +%T) $name exit $?" >> $L; }
for n in ${RUNS:-dashboards eq-work fac admin manual-status files-history qc-viewer roles a11y perf tv-probe}; do
  case $n in
    dashboards) run dashboards tools/p09/dashboard-walkthrough.mjs $E/dashboards ;;
    eq-work) run eq-work tools/p07/work-walkthrough.mjs $E/eq-work ;;
    fac) run fac tools/p08b/fac-walkthrough.mjs $E/fac ;;
    admin) run admin tools/p06/admin-walkthrough.mjs $E/admin ;;
    manual-status) run manual-status tools/p07b/manual-status-walkthrough.mjs $E/manual-status ;;
    files-history) run files-history tools/p08/evidence-walkthrough.mjs $E/files-history ;;
    qc-viewer) run qc-viewer tools/p10/viewer-walkthrough.mjs $E/qc-viewer ;;
    roles) run roles tools/p11/roles-sweep.mjs $E/roles ;;
    a11y) run a11y tools/p11/a11y-audit.mjs $E/a11y ;;
    perf) run perf tools/p11/perf-profile.mjs $E/perf ;;
    tv-probe) run tv-probe tools/repair-u2b/probe-tv.mjs $E/tv-probe.json u2-parity ;;
  esac
done
echo "$(date +%T) ALL DONE" >> $L
