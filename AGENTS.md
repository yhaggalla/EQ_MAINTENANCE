# CICT EQ Maintenance

Current management revision (28 October 2026, U1-C63, implementation confirmed and completed): display **EQ & FAC Asset Management**, remove CMMS/daily EQ maintenance/sync/automatic status features, and use only persistent manual **Ready for OPS** / **Isolated** (category **Long term isolated EQ**). Follow SOW V2 revision 7, prompt pack 2.3 and `docs/MANAGEMENT_SCOPE_REVISION_20261028.md`; they supersede conflicting older status/UI/CMMS rules. Later explicit U1-C64 / D-212: remove the isolated Fleet card's thick left strip and add a 2.5-second background pulse for active Isolated cards, respecting reduced motion, motion=off and Pause. Only this overrides the earlier blanket no-blinking rule; Ready and retired cards stay static. **U1 APPROVED on 21 November 2026 (D-245); local R03 repeat PASS on 22 November 2026. Deployed G1 remains P12/R05 under D-269; EQ stays disabled in shared environments until it passes.** Keep technical identifiers, roles, equipment codes and history. The user authorized the targeted C63 SOW V2/prompt-pack documentation update despite normal documents/ protection; other source materials remain protected.

Current phase status (24 November 2026): P04-P10 complete locally. Repair-R04 addressed all four findings (D-342 through D-345). Fresh independent R04 repeat PASS on candidate `4abd4cf`, separate Codex CLI `gpt-6.1-sol` / `high` per user request. P11 acceptance, accessibility and measured performance complete locally on 23 November 2026 (builder verification; D-346 through D-351; `docs/TEST_REPORT.md`). U2 returned CHANGES REQUESTED (U2-C01..C04); Repair-U2 complete locally on 23 November 2026 (builder evidence, D-352 through D-364, `docs/evidence/Repair-U2/REPORT.md`); Repair-U2b (FAC Dashboard TV smoothness FDB05 and perf N2 VIS10 fixed) complete locally on 24 November 2026 (builder evidence, D-365 through D-368, `docs/evidence/Repair-U2b/REPORT.md`; acceptance matrix 89 PASS / 0 FAIL). The independent U2 parity review returned NEEDS FIXES (F1-F7, Q1-Q3; user decisions recorded 24 November 2026). Repair-U2c (F1-F3 fixed, F4-F7 ported to the U1 prototype, Q1 source-conflict rule D-369 superseding D-363, Q2 spare-part counts as in U1) complete locally on 24 November 2026 (builder evidence, D-369 through D-379, `docs/evidence/Repair-U2c/REPORT.md`; acceptance matrix 89 PASS / 0 FAIL). User decisions on the Repair-U2c open questions recorded 24 November 2026; Repair-U2d (Q1 edge case: equal value and unit with two different non-blank conditions is a source conflict, D-380 narrowing D-369) complete locally on 24 November 2026 (builder evidence, D-380 and D-381, `docs/evidence/Repair-U2d/REPORT.md`; acceptance matrix 89 PASS / 0 FAIL). Next is a repeat of the independent read-only parity review, then the **U2** repeat; U2 NOT APPROVED; P12 not started. Deployed G1 remains P12/R05 under D-269. See docs/IMPLEMENTATION_STATUS.md and docs/HANDOVER.md.

Implementation is driven by the prompt pack in `documents/prompt-pack/`. Its README, APPROVED_REQUIREMENTS.md and the Master control in EQ_MAINTENANCE_IMPLEMENTATION_PROMPT_PACK.md are the authorities; this file only explains the agent setup.

Current naming decision (25 October 2026, U1-C60): the external maintenance app is **CMMS**. Its domain remains **zmms.lk**; preserve every existing site URL. Apply this naming correction when reading older protected sources, prompts and evidence. See `docs/DECISIONS.md` B-24 / D-206.

Equipment naming (25 October 2026, U1-C61): **QC01-QC14**, **RTG01-RTG46**, **ES01-ES07**, with no separators in the business code. Preserve stable record IDs and equipment-specific history. The prototype's operating data/model associations remain synthetic despite the approved code format. See B-25 / D-207.

## How phases are run
- Orchestrated: start `Codex` in this folder and type `/eq-phase next`. Each phase is delegated to a subagent in `.Codex/agents/` whose frontmatter sets the pack's model and effort.
- Fresh session per phase: `.\tools\run-phase.ps1 <PHASE>` launches Codex with that phase's model/effort from `reference/phase-model-settings.json`.
- One phase per run. A review (R01-R05) must PASS before later phases. NEEDS FIXES -> repair -> repeat the same review.
- User checkpoints: U1 after R02 (prototype + QC model) and U2 after P11 (working-app walkthrough). The user's approval is recorded in docs/DECISIONS.md before the next phase starts.

## Project records
- Status ledger: docs/IMPLEMENTATION_STATUS.md. Decisions: docs/DECISIONS.md. Handover: docs/HANDOVER.md.
- Evidence: docs/evidence/<phase>/. Generated outputs: artifacts/. Exact prompts used per run: docs/runs/.

## Hard boundaries
- `documents/` and `As-bulit drawing/` are source authorities: never edit, move or delete them.
- Existing Portal source F:\CODEX\CICT-ENG_MAIN_PAGE is read-only except in P05.
- No deployment, live IIS changes, shared/production SQL, package publishing or printed secrets.
