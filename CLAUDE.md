# CICT EQ Maintenance

Current management revision (28 October 2026, U1-C63, implementation confirmed and completed): display **EQ & FAC Asset Management**, remove CMMS/daily EQ maintenance/sync/automatic status features, and use only persistent manual **Ready for OPS** / **Isolated** (category **Long term isolated EQ**). Follow SOW V2 revision 7, prompt pack 2.3 and `docs/MANAGEMENT_SCOPE_REVISION_20261028.md`; they supersede conflicting older status/UI/CMMS rules. Later explicit U1-C64 / D-212: remove the isolated Fleet card's thick left strip and add a 2.5-second background pulse for active Isolated cards, respecting reduced motion, motion=off and Pause. Only this overrides the earlier blanket no-blinking rule; Ready and retired cards stay static. **U1 APPROVED by the user on 21 November 2026 (D-245); SOW V2 revision 8 / prompt pack 2.4 are current. P04 foundation and P05 local Portal integration complete on 21 November 2026 (Portal branch `feature/eq-maintenance-p05`, CictEng.Auth 0.3.0 in `packages/`; `eq-maintenance` stays disabled until every shared-token consumer runs 0.3.0, gate G1); R03 NEEDS FIXES then Repair-R03 done (D-262..D-268, Portal `b96e9a8`, Portal pinned to SDK 8); R03 repeat PASS on 22 November 2026 (EQ `8c01097`, Portal `3ee9701`; deployed G1 deferred to P12/R05 under D-269); P06 catalogue/equipment/Admin complete on 22 November 2026 (builder checks, D-272..D-284); P07 jobs/status/spare-part register complete on 22 November 2026 (builder checks, D-285..D-296); P07B CMMS removal and manual-status verification complete on 22 November 2026 (builder checks, D-297..D-301); P08 protected evidence, drawing import and scoped history complete on 22 November 2026 (builder checks, D-302..D-311); P08B FAC persistence/workflows complete locally on 22 November 2026 (builder evidence, D-312..D-324); P09 real-data Fleet/equipment detail/FAC Dashboard complete locally on 22 November 2026 (builder checks, D-325..D-332); P10 production QC viewer and current-state drill-down complete locally on 22 November 2026 (builder checks, D-333..D-341); next phase R04 (not started).** Keep technical identifiers, roles, equipment codes and history. The user authorized the targeted C63 SOW V2/prompt-pack documentation update despite normal documents/ protection; other source materials remain protected.

Implementation is driven by the prompt pack in `documents/prompt-pack/`. Its README, APPROVED_REQUIREMENTS.md and the Master control in EQ_MAINTENANCE_IMPLEMENTATION_PROMPT_PACK.md are the authorities; this file only explains the agent setup.

## How phases are run
- Orchestrated: start `claude` in this folder and type `/eq-phase next`. Each phase is delegated to a subagent in `.claude/agents/` whose frontmatter sets the pack's model and effort.
- Fresh session per phase: `.\tools\run-phase.ps1 <PHASE>` launches Claude Code with that phase's model/effort from `reference/phase-model-settings.json`.
- One phase per run. A review (R01-R05, R02B) must PASS before later phases. NEEDS FIXES -> repair -> repeat the same review.
- User checkpoints: U1 after R02B (EQ and FAC prototype + QC model) and U2 after P11 (working-app walkthrough). The user's approval is recorded in docs/DECISIONS.md before the next phase starts.

## Project records
- Status ledger: docs/IMPLEMENTATION_STATUS.md. Decisions: docs/DECISIONS.md. Handover: docs/HANDOVER.md.
- Evidence: docs/evidence/<phase>/. Generated outputs: artifacts/. Exact prompts used per run: docs/runs/.

## Hard boundaries
- `documents/` and `As-bulit drawing/` are source authorities: never edit, move or delete them. Exception: `documents/prompt-pack/` (and the SOW V2 copy) changes only on the user's explicit instruction; pack 2.0 was applied on 22 October 2026 on that instruction.
- CMMS integration is withdrawn. No phase contacts zmms.lk or requests an account; preserve historical external URLs. P07B verifies removal and manual status.
- Existing Portal source F:\CODEX\CICT-ENG_MAIN_PAGE is read-only except in P05.
- No deployment, live IIS changes, shared/production SQL, package publishing or printed secrets.
