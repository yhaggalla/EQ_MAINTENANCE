Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2t step 1 (U2-C48): final RTG Excel with history

Builder in F:\CODEX\EQ_MAINTENANCE. Data preparation only: no app code, no database. Keep records short.

Authority: docs/DECISIONS.md "2026-12-02 RTG part register from the RTG Excel (U2-C48, user decisions)". Pattern to copy: outputs/QC Selected Part List - All QCs 27_11_2026 - final.xlsx (sheets Summary, All QCs, one per crane; header row 4; filters; freeze panes; red fill for passed due dates) and tmp/u2r/make_final_part_list.py.

Source (read-only, never modify): documents/RTG_Major_Components_46_RTG_Updated.xlsx.

Make outputs/RTG Selected Part List - All RTGs 02_12_2026 - final.xlsx with a Python script saved as tmp/u2t/make_rtg_final.py (re-runnable):
1. Sheets "Summary", "All RTGs", "RTG01".."RTG46" and "History". Columns as the QC final: RTG (app code RTG01..RTG46), Mechanism, Major Assembly, Sub Assembly, Major Component, Qty, Type / Spec, Last Replacement, Current Component Brand, Serial No., Remark, Next Due Replacement, Average Lifetime (months), Manual page, Kept because. Selection exactly per the decision (164 per crane; RTG 41-46 their own Anti Sway rows; RTG 19 oil row removed); verify the counts.
2. History sheet: one row per replacement event, with RTG, the full path, date, brand, serial, remark/details, and source sheet + cell. Built from the crane-sheet Last Replacement plus all 11 log sheets and "RTG Tyre". Map RT001-style numbers to RTGnn and each log entry to exactly one Major Component (match by component name/position number). De-duplicate identical events. Last Replacement / Brand / Serial on the crane rows = the latest event; Next Due = Last + Average Lifetime where life exists.
3. Unmatched report sheet "Not matched": every log entry that cannot be mapped safely, with the reason (unknown crane, unknown position, ambiguous, no date, date in the future or before 2000), with nothing guessed.
4. Summary per RTG: parts, with last replacement, history events, overdue / due within 6 months as of 2 Dec 2026, plus totals and a short "How derived" note.
Print a reconciliation to the console and write docs/evidence/Repair-U2t/STEP1.md (counts per sheet mapped / unmatched, assumptions, 5 example mappings per log sheet).

Boundaries: do not change documents/ or existing outputs/ files; no app/DB/preview changes; no network. Do not commit.
Final message: file path, counts (parts per RTG, history events, unmatched by reason), assumptions needing the user's confirmation.
