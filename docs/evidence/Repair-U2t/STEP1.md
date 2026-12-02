# Repair-U2t Step 1

U2-C48, as of 2 Dec 2026. Source RTG_Major_Components_46_RTG_Updated.xlsx.
Reconciliation covers all 12 named replacement logs and the RTG Tyre tracing sheet.
**7,544 parts** (164 × 46), **978** with a last replacement, **1,626 history events** (392 original installations and 1,234 replacements), **39 overdue**, **14 due within six months**.
2,724 candidate entries = 2,723 mapped + 1 unmatched. 1,097 repeated source observations consolidated.
Unmatched by reason: unknown crane 0, unknown position 0, ambiguous 0, no date 1, date in the future 0, date before 2000 0.

| Source sheet | Mapped entries | Unmatched entries |
| --- | ---: | ---: |
| RTG 01 | 21 | 0 |
| RTG 02 | 20 | 0 |
| RTG 03 | 22 | 0 |
| RTG 04 | 20 | 0 |
| RTG 05 | 21 | 0 |
| RTG 06 | 26 | 0 |
| RTG 07 | 24 | 0 |
| RTG 08 | 24 | 0 |
| RTG 09 | 23 | 0 |
| RTG 10 | 21 | 0 |
| RTG 11 | 21 | 0 |
| RTG 12 | 20 | 0 |
| RTG 13 | 25 | 0 |
| RTG 14 | 20 | 0 |
| RTG 15 | 19 | 0 |
| RTG 16 | 24 | 0 |
| RTG 17 | 20 | 0 |
| RTG 18 | 20 | 0 |
| RTG 19 | 19 | 0 |
| RTG 20 | 24 | 0 |
| RTG 21 | 24 | 0 |
| RTG 22 | 24 | 0 |
| RTG 23 | 23 | 0 |
| RTG 24 | 20 | 0 |
| RTG 25 | 20 | 0 |
| RTG 26 | 19 | 0 |
| RTG 27 | 34 | 0 |
| RTG 28 | 19 | 0 |
| RTG 29 | 20 | 0 |
| RTG 30 | 24 | 0 |
| RTG 31 | 19 | 0 |
| RTG 32 | 22 | 0 |
| RTG 33 | 35 | 0 |
| RTG 34 | 19 | 0 |
| RTG 35 | 25 | 0 |
| RTG 36 | 21 | 0 |
| RTG 37 | 19 | 0 |
| RTG 38 | 18 | 0 |
| RTG 39 | 20 | 0 |
| RTG 40 | 19 | 0 |
| RTG 41 | 16 | 0 |
| RTG 42 | 16 | 0 |
| RTG 43 | 17 | 0 |
| RTG 44 | 17 | 0 |
| RTG 45 | 17 | 0 |
| RTG 46 | 14 | 0 |
| Wire Rope | 368 | 0 |
| Trolley Wheel | 186 | 0 |
| RTG Tyre | 944 | 0 |
| Flood Light | 24 | 0 |
| Starter Motor | 16 | 0 |
| Load Cell | 37 | 0 |
| E Chain Cables | 40 | 0 |
| Head Block Twistlock | 64 | 0 |
| HeadBlock Equalizer | 1 | 0 |
| Radiator | 21 | 0 |
| Drop Cable | 37 | 0 |
| Cabin Bottom Glass | 3 | 0 |
| Solid Tyres | 7 | 1 |

## Mapping and date rules

- Selection uses the full component path and the three parent fields for the no-spec rule. RTG19 oil was removed. RTG41–46 retain their own Anti Sway 1–4.
- RT, RTG and zero-padded crane IDs resolve to RTG01–RTG46. Position mapping uses the displayed labels, numbered headers or single named register part.
- RTG Tyre uses the named POSITION in column B. Column C repeats tyre numbers within individual crane blocks and conflicts with crane dates and serials. The additional RTG Tyre row-119 replacement at Y119:AA119 matches RTG14 H7/M7.
- E Chain Cables replacements map to the Energy chain row, corroborated by matching crane-sheet dates. The 14 Inspection entries were excluded from replacement history.
- Original installations (368 RTG Tyre, 24 Load Cell) are first in History. Original serials and Load Cell brands are blank in the source. Last Replacement counts replacements only. Solid Tyres G15 has a brand and no date and is listed in Not matched.
- Trolley Wheel rows 75–78 exactly match the labeled transposed grid, including empty cells. Both views and the left table are traceable in History.
- Duplicate observations share RTG, full component path and date. Crane-sheet brand and current-tyre serial take precedence on that date. A unique same-day log value fills a blank. Conflicting values are shown with their sources. A missing latest value stays blank.
- Dates use day/month/year for source text. Whole lifetime months use calendar arithmetic and month-end clamping. Fractional months use the interval between adjacent calendar-month dates, rounded to the nearest day, with ties rounded up.

Same-date records with conflicting brand or serial: 0. History and the current-part remarks flag applicable conflicts.

## Mapping examples

Up to five mapped source cells per log sheet. Sheets with fewer examples show every mapping.

- **Wire Rope (5/368)** F4 → RTG01 / Hoist wire rope 01 / 2026-05-10, F13 → RTG02 / Hoist wire rope 01 / 2026-05-07, F364 → RTG41 / Hoist wire rope 01 / 2026-05-03, F368 → RTG41 / Anti Sway 1 / 2025-09-30, F416 → RTG46 / Anti Sway 4 / 2026-10-12
- **Trolley Wheel (5/186)** C5 → RTG01 / Trolley wheel 01 (driving wheel) / 2023-01-26, E13 → RTG03 / Trolley wheel 03 (driven wheel) / 2026-02-10, F52 → RTG30 / Trolley wheel 04 (driven wheel) / 2024-07-30, J4 → RTG01 / Trolley wheel 01 (driving wheel) / 2023-01-26, M75 → RTG01 / Trolley wheel 01 (driving wheel) / 2023-01-26
- **RTG Tyre (5/944)** J13 → RTG01 / Gantry tyre 01 / 2016-09-27, O13 → RTG01 / Gantry tyre 01 / 2020-10-31, T13 → RTG01 / Gantry tyre 01 / 2022-11-15, Y119 → RTG14 / Gantry tyre 04 / 2026-01-09, J377 → RTG46 / Gantry tyre 05 / 2023-04-06
- **Flood Light (5/24)** C31 → RTG27 / Floodlight #1 / 2026-01-18, D31 → RTG27 / Floodlight #2 / 2026-01-18, E31 → RTG27 / Floodlight #3 / 2026-01-18, F31 → RTG27 / Floodlight #4 / 2026-01-18, G31 → RTG27 / Floodlight #5 / 2026-01-18
- **Starter Motor (5/16)** C5 → RTG02 / Starter Motor / 2026-03-03, C7 → RTG04 / Starter Motor / 2025-10-24, F7 → RTG04 / Starter Motor / 2026-03-17, C12 → RTG09 / Starter Motor / 2025-12-26, C16 → RTG13 / Starter Motor / 2026-02-16
- **Load Cell (5/37)** F24 → RTG06 / Load sensor 01 / 2025-12-13, F34 → RTG08 / Load sensor 03 / 2026-04-15, F44 → RTG11 / Load sensor 01 / 2026-04-29, F72 → RTG18 / Load sensor 01 / 2026-11-20, F116 → RTG29 / Load sensor 01 / 2026-02-16
- **E Chain Cables (5/40)** N4 → RTG01 / Energy chain / 2023-10-18, N6 → RTG02 / Energy chain / 2025-07-09, AD26 → RTG12 / Energy chain / 2025-08-05, AT16 → RTG07 / Energy chain / 2026-08-04, AT70 → RTG34 / Energy chain / 2026-06-02
- **Head Block Twistlock (5/64)** E5 → RTG01 / HeadBlock Twist Locks / 2019-09-17, K5 → RTG01 / HeadBlock Twist Locks / 2024-01-20, E6 → RTG02 / HeadBlock Twist Locks / 2021-07-09, E7 → RTG03 / HeadBlock Twist Locks / 2019-12-11, K7 → RTG03 / HeadBlock Twist Locks / 2024-07-21
- **HeadBlock Equalizer (1/1)** C8 → RTG06 / HeadBlock Equalizer / 2025-12-17
- **Radiator (5/21)** C4 → RTG01 / Radiator / 2025-06-05, C8 → RTG05 / Radiator / 2023-12-29, F8 → RTG05 / Radiator / 2026-04-02, C9 → RTG06 / Radiator / 2023-04-20, C10 → RTG07 / Radiator / 2024-08-06
- **Drop Cable (5/37)** C5 → RTG01 / Drop Cable / 2022-09-16, C6 → RTG02 / Drop Cable / 2023-02-01, C7 → RTG03 / Drop Cable / 2024-11-29, C8 → RTG04 / Drop Cable / 2022-02-19, C9 → RTG05 / Drop Cable / 2023-11-08
- **Cabin Bottom Glass (3/3)** B30 → RTG27 / Cabin Bottom Glass / 2026-05-04, E30 → RTG27 / Cabin Bottom Glass / 2026-07-25, B34 → RTG31 / Cabin Bottom Glass / 2026-07-22
- **Solid Tyres (5/7)** G14 → RTG19 / Gantry tyre 01 / 2026-09-29, G16 → RTG19 / Gantry tyre 04 / 2026-09-30, G17 → RTG19 / Gantry tyre 03 / 2026-09-30, G18 → RTG19 / Gantry tyre 05 / 2026-10-01, G19 → RTG19 / Gantry tyre 06 / 2026-10-01
