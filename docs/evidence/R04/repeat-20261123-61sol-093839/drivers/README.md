# Reproducing the R04 repeat

These are archived run-specific drivers, not application changes. Their imports/root discovery expect to run two directories below the repository root. Copy the archived scripts into `tmp/r04-repeat-20261123-093839/` before executing their corresponding commands in `../REPORT.md`. The FAC, guard and history probes use marked local disposable databases, ephemeral issuer keys and task-owned ports/stores; their finally blocks clean their own resources. Never point them at shared SQL or reuse occupied ports.

The archived `run-suite.mjs` records the exact orchestration used. Its initial FAC/guard copy step reads the existing `tmp/repair-r04/` probes from this workspace. To reproduce without those older scratch files, copy the archived `fac.mjs` and `guards.mjs` into the run scratch folder and execute them directly with fresh evidence subdirectories, then execute the seven repository walkthrough commands listed in `../walkthrough-exits.json`. Do not overwrite this completed review's evidence.

`history-race.mjs` comes from the prior independent review's `tmp/r04/resume-qc-retry.mjs`; only its disposable DB/store prefixes changed to this repeat's own prefixes. `fac.mjs` and `guards.mjs` have the same prefix-only changes from the inspected repair scratch probes, recorded in `../scratch-provenance.json`. They were freshly executed against candidate `4abd4cf`.

The cleanup checker is read-only. Its first invocation exposed a missing optional process-inventory file; the archived version handles that absence and additionally checks recent harness profiles. It deletes no resources.
