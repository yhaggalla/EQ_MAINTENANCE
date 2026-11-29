# Repair-U2q — local verification, 29 November 2026

## U2-C35 root cause

The Add spare part form did not mark or validate **Item description** as required for an Original or Replaced installation. It sent `itemDescription: null` when left blank; brand, model, serial and remarks do not satisfy the description field.

On isolated fixture QC01, `POST /equipment/{id}/spare-parts` with `02 / 021 · Trolley main hoist sheaves, side A`, Trolley wheel, 2 months and Replaced on `2026-07-29` returned **422** `validation_failed`, field `itemDescription`: “Describe the installed item.” The replay used synthetic brand/model/serial/remarks because their exact text was not supplied. Adding an explicit description to the same payload returned **201**. The literal generic banner from the user's session was not reproduced; the field rejection was.

The dialog now catches the omission before POST and shows the field message. Server-side validation remains unchanged. Rejected API responses show their specific text and readable field names when supplied. The isolated browser then saved the corrected form and an API reread confirmed the new row, type, date, life and description.

## Checks and captures

- Web Vitest 246/246 (21 files); typecheck, lint and isolated Vite build passed. No .NET test run required: server code unchanged.
- `tools/p11/equipment-layout.mjs` passed, including QC01's 400/575 workbook rows and the layout at 1440 and 390 px. RTG spare tint coverage was skipped by the existing harness because no flagged fixture position had bound geometry.
- Isolated Chrome: QC01 workbook item select, anchor, breadcrumb, note, Back, saved link and Reset; position and type search; Escape leaves the dialog open; missing description shown; corrected save confirmed by API reread.
- 1440 px captures: [QC01 reference](screens/qc01-workbook-reference-1440.png), [position search](screens/add-spare-position-search-1440.png), [description validation](screens/add-spare-description-required-1440.png).

No shared preview, production change or deployment. U2 is not approved.
