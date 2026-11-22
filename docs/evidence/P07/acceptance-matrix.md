# P07 acceptance matrix - 22 November 2026

Builder evidence only (no independent review). Levels: **A** = automated integration test against a real disposable LocalDB database through the real host pipeline (feature policies, CSRF/Origin, strict bodies, idempotency); **B** = local authenticated browser walkthrough against the unchanged host and a disposable database (`tools/p07/work-walkthrough.mjs`, `browser/result.json`, 27/27); **W** = API check inside that signed-in browser session (real cookie, CSRF, Origin). Not reached: target environment, production, independent review (R04).

Tests live in `tests/Cict.EqMaintenance.Api.IntegrationTests/P07/` (`JobLifecycleTests`, `CompletionTests`, `CorrectionTests`, `StatusAndSparePartTests`; 17 tests) and `src/eq-web/src/jobs/jobs.test.tsx` (4 tests).

| Case | Result at builder level | Evidence |
| --- | --- | --- |
| JOB01 Pending -> Current -> Completed, Pending -> Completed historical entry, persisted after reload | PASS (A, B) | A `Pending_to_current_to_completed_and_direct_historical_completion_persist_after_reload` (new host on the same database); B B2-B4, W1 |
| JOB02 Isolated persists across complete/cancel/reopen and restart; no job event changes status | PASS (A, W) for jobs and restart | A `Status_persists_across_job_complete_cancel_reopen_and_restart_and_is_independent_per_equipment`; W6. Midnight crossing is structural (no time-based code path exists); not exercised with a clock |
| JOB03 Equipment-level work not copied into mechanisms; targeted job keeps its ancestor chain | PASS (A, B) | A `Targets_are_validated_on_the_server_and_equipment_level_work_is_not_copied_into_mechanisms`; B2 (main > sub > part) |
| JOB04 One motor replaced with unknown old item | PASS (A, B) | A `Replacement_at_one_motor_with_unknown_old_item_records_exactly_that_position_without_fabricated_history`; B4, W1 |
| JOB05 Multicomponent completion; duplicate position and foreign-equipment lines rejected without partial changes | PASS (A, W) | A `Multicomponent_completion_commits_every_line_once_and_invalid_line_sets_change_nothing`; W4 |
| JOB06 Double-click, retry after timeout, parallel same key | PASS (A, W) | A `Double_click_retry_and_parallel_same_key_requests_produce_one_completion` (4 parallel same-key requests: 1 commit + 3 replays, 1 event); W2; web test: dialog reuses its key |
| JOB07 Two concurrent editors | PASS (A) | A `Two_concurrent_editors_one_wins_and_the_other_gets_a_conflict_with_the_current_record` (edit race and different-key completion race) |
| JOB08 Forced failure during replacement completion | PASS (A) | A `A_failure_inside_the_completion_transaction_rolls_back_job_lines_installations_register_and_audit` (faults after installations and after the register) |
| JOB09 Correction after a later replacement; reopen does not reverse installation | PASS (A, B, W) | A `Correction_and_reopen_after_a_later_replacement_keep_both_installations_and_never_reverse_the_later_one`, `Admin_voids_the_committed_lines_of_a_reopened_job_and_can_then_cancel_it`; B9, W11 |
| JOB10 Quantity lot and serialized positions | PASS (A) | A `Quantity_lot_and_serialized_positions_keep_consistent_quantities` (nominal 4 set as test setup; full, partial, over-nominal, wrong UOM, serialized quantity 2; R01 N1: stale full replacement of two lots refused 409 `installation_changed`) |
| JOB11 Date-only historical work date; UTC entry instant distinct; invalid dates rejected | PASS (A, W) | A first lifecycle test (400 days ago; future and 1999 refused); W5 |
| JOB12 Cancellation by creator, other EQ Team user, Admin; completed work | PASS (A, B, W) | A `Cancellation_by_creator_other_EQ_Team_user_Admin_and_of_completed_work`; W9, W10 |
| JOB13 Isolated without reason, wrong-scope job, old/unknown values rejected; valid change records actor/time/history/duration | PASS (A, B, W) | A `Status_changes_require_explicit_valid_values_reasons_for_Isolated_and_a_related_job_in_scope`; B5, B6, W7, W8. Registration/activation part: P06 AM05 tests |
| AM05 Explicit manual status, Management/FAC denied | PASS for P07 commands (A, W) | A role-denial test; W12, W13 |
| AM06 Persistence across job events, restart, concurrent/retried commands, equipment independence | PASS (A) except midnight / FAC / former sync times | A status persistence test (concurrent same-version commands: one 201, one 409 `status_changed`; retry replayed). P07B verifies the full removal/manual-status boundary |
| SP01 Per-equipment register; same template on another QC unaffected | PASS (A) | A `Register_rows_predictions_flags_and_append_only_history_per_equipment`; P06 designation tests |
| SP02 Replacement completion writes the condition form in the same transaction; failure rolls back; retry no duplicate | PASS (A) | A JOB08 test (register history unchanged after both injected faults; one history row after success; replay adds none) |
| SP03 Prediction from replaced or commissioning date plus life; none when unknown; due soon / overdue | PASS (A, B) | A register test (unknown commissioning -> no prediction; commissioning + 120 months overdue; replaced + 12-month override due soon); B7 |
| SP04 Two edits keep previous values in Jobs-tab history | PASS (A, B) | A register test (5 history rows, before/after values); B8. Crane-view part (current row only) belongs to P09/P10 |
| HIS03 Same position replaced twice, audited correction, prior items readable | PASS for the installation record (A) | A correction test (voided event and installation stay readable; restored item current). Scoped history queries are P08 |
| AUTH03 Write denials (EQ work) | PASS (A, W) | A `Management_and_FAC_Team_cannot_write_and_EQ_Team_cannot_use_Admin_work_commands`; W12, W13 |

Not covered by P07 (other phases): HIS01/HIS02/HIS04-HIS06 scoped history and crane current state (P08-P10), FILE*, exports, deployed environments.
