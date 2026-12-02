# Repair-U2u · QC replacement history

The [reviewed workbook](<../../../outputs/QC Selected Part List - All QCs 02_12_2026 - final with history.xlsx>) and [embedded reference](../../../assets/reference/qc-selected-part-list-history-20261202.xlsx) are byte-identical. SHA-256 `1f563ac7b910b0b59b69f52874e1aad3b6872e38ef0be1e58d5331f6fdba2c7f`.

| QC register at 2 December 2026 | Count |
|---|---:|
| Positions across 14 QCs, 341 per crane | 4,774 |
| Positions with dated history | 360 |
| Replacement events | 501 |
| Positions with multiple replacements | 103 |
| Unmatched source observations | 203 |

All 4,774 paths match the earlier register. The [source reconciliation](STEP1.md) includes the eight back-reach dates, three brake-comment replacements and 17 SCR repairs recorded as replacements. The 203 unmatched observations stay in the workbook.

## Verification

The isolated demo matched the History sheet for every QC position and retained three current job installations. QC03 Trolley sheave 3 shows **19 March 2025** and **4 January 2019**, both with the remark “Replaced bearings”. [1440 px screenshot](screens/qc03-trolley-sheave-3-history-1440.png)

An upgrade from the previous binary previewed and added **148** events. All 353 previous workbook history IDs and revisions, all 4,774 position IDs, and all five non-workbook history identities in the test survived. A newer manual replacement remained current above both sheave entries. Repeat confirmation added zero events, and repeat demo seeding reported no change.

## User preview

1. Restart the local EQ API with the updated build and open the rebuilt web app.
2. As Admin, open **Component hierarchy**, select **QC**, then **Preview QC workbook**. Check the 14 cranes and the number of history events to add. Select **Confirm import**.
3. Open **Fleet → QC03 → Spare part status → Trolley sheave 3 → Replacement history**. A second Admin preview should show **0 to add**.
