# Repair-U2y step 1c | 3 December 2026

D-487 to D-495 and the two review amendments. Data only; no app import.

| Check | QC | RTG |
|---|---:|---:|
| Register | 14 x 341 | 46 x 164 |
| Originals / replacements | 4,769 / 533 | 7,544 / 1,237 |
| Due floors applied: design / measured source Original / measured default Original | 404 / 184 / 54 | 1,856 / 0 / 0 |
| Replacement brands filled: high / medium / directed GANGAN | 75 / 67 / 3 | 251 / 0 / 0 |
| Own-crane engine maker (included in high) | 0 | 32 (18 Radiator, 14 Starter Motor) |
| TODAY()-dependent History remarks restored from 02_12 | 0 | 6 |

The 02_12 measured-lifetime baseline and 1b event keys yield **240**, not 296, never-replaced QC parts with measured life: **184** source commissioning Originals plus **56** default Originals (42 oil/filter and 14 Boom Wire Rope). All 240 use commissioning + life; 238 dates move up to the floor and the two QC13-14 ropes already calculate to 2027-02-01. The other 404 QC floors use design life. All 396 targeted brand blanks were filled; recorded replacement brands and all event keys were preserved. Peer counts are branded Original positions on other cranes, not votes from replacement events.

| Register | Overdue | Due within 90 days | Due within 6 months | No due date |
|---|---:|---:|---:|---:|
| QC 02_12 | 109 | 36 | 50 | 4,552 |
| QC 1b | 293 | 865 | 879 | 2,115 |
| QC 1c | 109 | 1,105 | 1,119 | 2,059 |
| RTG 02_12 | 39 | 2 | 15 | 7,362 |
| RTG 1b | 39 | 2 | 1,871 | 2,256 |
| RTG 1c | 39 | 2 | 1,871 | 2,256 |

As of 2026-12-03. The six-month count includes the 90-day window.

| 03_12 workbook | Step 1b SHA-256 | Step 1c SHA-256 |
|---|---|---|
| QC Selected Part List - All QCs 03_12_2026 - final with history.xlsx | `9e84a1823d629feda9d8ea0dc53b93d800c8b36bff0d413d99902cebf03a5a64` | `1c80e1999f95de3e7a85737bcd1938ad5f78177de4514c9764bb8966cb6f84f3` |
| RTG Selected Part List - All RTGs 03_12_2026 - final.xlsx | `a5c0bbffd9484e704f401e1acfe7a8c9b09027b279cbd858c061b28c10c0f0ac` | `64a747f364835397f82e6652d38f16480992a8ddebc1c698b5d1af0ac959f88b` |

Python `-I -B` verification: `tmp/u2y/check_03c.txt`. Step 1b copies: `tmp/u2y/step1b/`.
