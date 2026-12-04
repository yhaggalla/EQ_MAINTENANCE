# CICT EQ Maintenance

Current management revision (28 October 2026, U1-C63, implementation confirmed and completed): display **EQ & FAC Asset Management**, remove CMMS/daily EQ maintenance/sync/automatic status features, and use only persistent manual **Ready for OPS** / **Isolated** (category **Long term isolated EQ**). Follow SOW V2 revision 7, prompt pack 2.3 and `docs/MANAGEMENT_SCOPE_REVISION_20261028.md`; they supersede conflicting older status/UI/CMMS rules. Later explicit U1-C64 / D-212: remove the isolated Fleet card's thick left strip and add a 2.5-second background pulse for active Isolated cards, respecting reduced motion, motion=off and Pause. Only this overrides the earlier blanket no-blinking rule; Ready and retired cards stay static. **U1 APPROVED on 21 November 2026 (D-245); local R03 repeat PASS on 22 November 2026. Deployed G1 remains P12/R05 under D-269; EQ stays disabled in shared environments until it passes.** Keep technical identifiers, roles, equipment codes and history. The user authorized the targeted C63 SOW V2/prompt-pack documentation update despite normal documents/ protection; other source materials remain protected.

Status (5 December 2026): U1 APPROVED (D-245). P04-P11 complete locally; R04 repeat PASS. U2 repairs U2-C01..C65 complete locally and committed through Repair-U2ae2 (D-419..D-550; registers from the 03_12 Excel lists: QC 341 parts x 14 and RTG 164 parts x 46, both with full history, refreshed on re-import; QC scene v4 revision 24, a model part for every QC list part, trolleys reach the back reach). The full independent pre-U2 review (D-418; Fable 5.2 medium, docs/evidence/U2-full-review/) was NEEDS FIXES (F1-F6), fixed in Repair-U2ab / U2ab2; second re-check PASS. User decided D-514..D-520 (D-515 revised: back-dated replacements through approval, Repair-U2ac / U2ac2, D-528..D-536, focused re-check PASS); step 2 L1-L3 and RTG Commissioned on fixed in Repair-U2y step 3 (D-521..D-527); Admin scene re-binding carry-over in Repair-U2ad (D-537); QC scene v4 in Repair-U2ae / U2ae2 (D-538..D-550, user "go with option 2" and "Accept all"); focused reviews PASS. Change lanes per D-418. Next: the U2 repeat (user walkthrough). U2 NOT APPROVED. P12 not started; deployed G1 stays P12/R05 (D-269). History: docs/IMPLEMENTATION_STATUS.md. See docs/HANDOVER.md.

Implementation is driven by the prompt pack in `documents/prompt-pack/`. Its README, APPROVED_REQUIREMENTS.md and the Master control in EQ_MAINTENANCE_IMPLEMENTATION_PROMPT_PACK.md are the authorities; this file only explains the agent setup.

Current naming decision (25 October 2026, U1-C60): the external maintenance app is **CMMS**. Its domain remains **zmms.lk**; preserve every existing site URL. Apply this naming correction when reading older protected sources, prompts and evidence. See `docs/DECISIONS.md` B-24 / D-206.

Equipment naming (25 October 2026, U1-C61): **QC01-QC14**, **RTG01-RTG46**, **ES01-ES07**, with no separators in the business code. Preserve stable record IDs and equipment-specific history. The prototype's operating data/model associations remain synthetic despite the approved code format. See B-25 / D-207.

## How phases are run
- Orchestrated: start `Codex` in this folder and type `/eq-phase next`. Each phase is delegated to a subagent in `.Codex/agents/` whose frontmatter sets the pack's model and effort.
- Fresh session per phase: `.\tools\run-phase.ps1 <PHASE>` launches Codex with that phase's model/effort from `reference/phase-model-settings.json`.
- One phase per run. A review (R01-R05) must PASS before later phases. NEEDS FIXES -> repair -> repeat the same review.
- User checkpoints: U1 after R02 (prototype + QC model) and U2 after P11 (working-app walkthrough). The user's approval is recorded in docs/DECISIONS.md before the next phase starts.

## Change lanes (D-418)
- Lane A (small: UI/text/style, one component's behaviour, a bug fix inside existing logic; no migration, schema, API contract, auth, evidence protection, import, Portal or CictEng.Auth change): do it in this session, check only the adjusted part (affected tests, one 1440 px screenshot; 390 px only for layout), document with one DECISIONS entry and one IMPLEMENTATION_STATUS line, one commit. No evidence folder, run prompt or separate review.
- Lane B (major: everything else): full Repair process; recommend a focused or full independent review when warranted.
- State the lane before starting; borderline goes to Lane B. One full independent review before the U2 approval.
- Runner choice (D-443): pick the cheapest capable runner per task and state it: inline orchestrator for small edits/small-diff checks/records; Codex CLI builder (`tmp/run-u2f.ps1`, high; xhigh only when hard) for multi-file implementation; Claude subagent for independent reviews (resume the same reviewer for re-checks) and as fallback at the Codex limit. Short prompts pointing to exact decisions/files.

## Project records
- Status ledger: docs/IMPLEMENTATION_STATUS.md. Decisions: docs/DECISIONS.md. Handover: docs/HANDOVER.md.
- Evidence: docs/evidence/<phase>/. Generated outputs: artifacts/. Exact prompts used per run: docs/runs/.

## Hard boundaries
- `documents/` and `As-bulit drawing/` are source authorities: never edit, move or delete them.
- Existing Portal source F:\CODEX\CICT-ENG_MAIN_PAGE is read-only except in P05.
- No deployment, live IIS changes, shared/production SQL, package publishing or printed secrets.
