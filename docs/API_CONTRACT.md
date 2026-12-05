# API contract

## Back-dated floor, Commissioned on bound and job-line reason (Repair-U2ac2; D-532..D-536, refines D-528 / D-529)

- **`latestRecordedOn` (D-532).** The later of the hard floor (the corrected date of the current app item, else the latest non-voided installation event's date) and, for a QC / RTG workbook part, the workbook item date (latest surviving `amend` made without an installation, else the later of the workbook's last replacement and fitted date). A date before the hard floor: `409 out_of_order_installation`, `approvalAvailable: false`, `latestRecordedOn` = the hard floor, for every role (unchanged). A date in `[hard floor, latestRecordedOn)` is back-dated: `record-replacement` / `POST .../spare-parts` with Replaced follow D-528 (EQ user 422 `approval_reason_required` without a reason, 202 approval request with one; Admin / HOD / EQ Section Head 200 with a reason, self-authorised), also after an earlier accepted back-dated event.
- **`422 replacement_before_commissioning` (D-533).** A back-dated date before the equipment's Commissioned on, for every role and before the reason check (no approval request is created). Problem members: `commissionedOn` (`yyyy-MM-dd`), `field` (`replacedOn`, or `lines[n].replacedOn` on a job line) and `errors[field]`. Not raised when Commissioned on is empty or for dates on or after `latestRecordedOn`.
- **Job lines (D-534, revises D-529).** `POST /jobs/{jobId}/complete` and `POST /jobs/{jobId}/progress` (at 100 %) take an optional body field **`reason`** (string, the reason rules: trimmed, at most the reason length). A back-dated line is accepted only when the caller records EQ changes directly (Admin, HOD, EQ Section Head; the `ApprovalWork.GateAsync` rule) and `reason` is given: otherwise for such a caller `422 approval_reason_required` (`latestRecordedOn`, `field: "reason"`, `dateField`), nothing saved; for anyone else `409 out_of_order_installation` with `approvalAvailable: true` (unchanged). The reason is written to the `installation.backdated` audit entry. Correction `addLines` unchanged (Admin, the correction's reason).
- **`GET /equipment/{equipmentId}/positions/{positionId}/installations` (D-536)** adds `dateFloor: { latestRecordedOn, eventFloorOn, commissionedOn }` (each `yyyy-MM-dd` or null): `eventFloorOn` is the hard floor, null without app events. Presentation only; the commands recheck.

## Back-dated register replacement through approval (Repair-U2ac; D-528..D-531, revises D-515)

- **`POST .../spare-part/record-replacement`** and **`POST /equipment/{id}/spare-parts`** (`positionId`, `condition: "replaced"`) take an optional `reason` (string, max 500). When `replacedOn` is before `latestRecordedOn` of a part **without non-voided installation events** (the D-515 floor: the corrected date, else the workbook's later of last replacement / fitted date):
  - no reason (body `reason` or header `X-Eq-Approval-Reason`): **`422 approval_reason_required`** with `latestRecordedOn` and `field: "reason"`; nothing changes;
  - an Admin, HOD or EQ Section Head (D-387): applied directly, `200` with the register row; an approval row `selfAuthorised` (`approval.selfAuthorised` audit) and the history row carry the reason;
  - any other user with `eq.work`: **`202`** `{ approvalId, state: "pending", targetKey: "position:{positionId}", section: "EQ" }`, the live row unchanged. Approval operation `sparepart.recordReplacement` (or `sparepart.add`), label `Back-dated replacement: <asset> · <part> (<date>, latest recorded <date>)`, `oldValue` `{ replacedOn (= latestRecordedOn), condition, itemDescription, brand, modelOrPartNumber, serialNumber }`, inbox `requestedValue` `{ replacedOn, itemDescription, brand, modelOrPartNumber, serialNumber, remarks }`. Same rules as the other spare-part requests: `409 approval_already_pending` (one pending request per part and operation), `403 approval_own_request`, `409 approval_stale` on approve when the part, its register row or the floor changed (version `part:row:latestRecordedOn`), `409 approval_requester_access_changed` (requester inactive or without `eq.work`). On approval the replacement is recorded by the requester's identity on the requested date (event, installation, history `registerReplacement` / `registerAdd` with the reason, schedule from the date); rejection or withdrawal changes nothing.
  - A date on or after the floor stays immediate for everyone. Every accepted back-dated event is audited `installation.backdated` (before `latestRecordedOn`, after `replacedOn`, reason).
- **Parts with app installation events:** a date before the latest non-voided event (or the current item's corrected date) stays `409 out_of_order_installation` for every role; the problem now also has `approvalAvailable: false`.
- **Job completion lines** (`/complete`, `/progress` at 100 %) below the floor: Admin (`eq.work.admin`) accepted (audited `installation.backdated`); others **`409 out_of_order_installation`** with `latestRecordedOn`, `approvalAvailable: true` and a title pointing to Record replacement. **Correction `addLines`** (Admin only) accepted with the correction's reason.
- `record-original` on a part with a condition stays `409 condition_already_recorded` for everyone.
- Pending `position:{id}` requests of this kind hold the part in a QC / RTG import (D-521).

## Workbook imports: right-card unticks ended by a new date (Repair-U2y step 3b; D-526, D-527)

- The QC / RTG import preview and confirm add to each `equipment[]` row `unticksEndedByDate` (int): recorded parts a user had unticked on the right card that show again because this import changes their predicted replacement date (refreshed workbook due, life or dates, the workbook condition, or Commissioned on; D-472 new-prediction or flag rule; D-526). Preview and confirm report the same value; a repeat reports 0. `newlyShown` / `unticksEnded` are unchanged (first condition from the import).

## Workbook imports: held parts, commissioning before / after, right-card impact (Repair-U2y step 3; D-521..D-525)

- `GET /admin/qc-parts/import-preview`, `GET /admin/rtg-parts/import-preview` and the confirms `POST /admin/qc-parts/import`, `POST /admin/rtg-parts/import` (request unchanged) add to each `equipment[]` row: `commissioning` (`"set"` | `"unchanged"` | `"held"` | null), `commissionedOnBefore` (`yyyy-MM-dd` | null, the current date when `commissioning` is not null), `commissionedOn` (now the rule date whenever `commissioning` is not null, QC D-507 and RTG D-523; before only when it changed), `heldNotes` (string[] | null, short reasons of what waits for pending approvals), `newlyShown` and `unticksEnded` (right-card impact, D-525) and `heldHistoryEvents`; the report adds `heldHistoryEvents` (total). `held` now counts every part left as it is because of a pending `position:` request (refresh, restore, relink, retirement; D-521). `newHistoryEvents` counts only events the import adds (D-522). Preview and confirm report the same values; the batch `ReportJson` and the `import.qcParts` / `import.rtgParts` audit carry them. A repeat import reports `commissioning: null`, `newlyShown: 0` and `heldHistoryEvents: 0` unless a request still waits.
- Audit `equipment.commission` is written once per RTG asset too (D-523). An import no longer changes a part or an asset a pending request is versioned on, so such a request does not answer `approval_stale` because of an import (D-521).

## Full pre-U2 review fixes (Repair-U2ab; U2-C62; D-514..D-518)

- **Void restores the workbook state (D-514).** `POST .../spare-part/void-latest` (Admin) and an Admin job correction (`POST /jobs/{id}/corrections` with `voidLines`) that void the last non-voided installation event of a QC / RTG workbook part return its register row to the workbook's current values (condition, last replacement, fitted date, workbook due, brand, serial, remark; an app remark from Edit remarks stays). The response / next read shows that state; history keeps the app record and the `correction` row; new audit action `sparepart.workbookRestore` (before / after, reason, `restoredFrom`). Repair-U2ab2 (D-520): when an Edit current data (`amend`) made before the voided entry survives, the row returns to that amended state (date, brand, model, serial, item) instead of the workbook values, and a manual next replacement date set before the voided entry is in force again (`restoredFrom` `amend` / `workbook`). Workbook imports treat a part whose app installations are all voided as workbook-owned (its `refreshed` count includes such a part once when an older void left it blank).
- **Register and job writes follow the workbook history (D-515).** `record-replacement`, `POST /equipment/{id}/spare-parts` replacement, job completion lines and correction `addLines` on a workbook part without installation events return `409 out_of_order_installation` when the date is before the workbook's latest date (last replacement or fitted date; a date corrected with `amend` counts instead), for every role (revised by D-528: approval request or Admin with a reason, see the Repair-U2ac section); the problem adds `latestRecordedOn` (`yyyy-MM-dd`) next to `laterEvent` (null here) and `field`. `record-original` (and an Original through `POST .../spare-parts`) returns **`409 condition_already_recorded`** when the register row already has a condition. Back-dated corrections use `amend` (`currentItemOn`, D-479..D-485).
- **Fleet (D-516).** `GET /fleet` payload unchanged; `overdueParts` / `sparePartsOverdue` now come from one SQL count with the Jobs register rules (same numbers).
- **Spare-part export (D-517).** `GET /exports/spare-parts.xlsx` allows up to **25,000** rows (the full register is 12,318), counted in SQL before any row is built; above it `422 export_too_large`. Other exports keep 10,000.
- **Codes and fields documented by this repair** (existing behaviour, F6):
  - Approvals: `403 approval_forbidden` (inactive or Management-only caller, no authority for the section, or withdrawing another user's request), `403 approval_own_request` (approve / reject one's own request; withdraw instead), `409 approval_already_pending` (an EQ user's `sparepart.changeNextReplacement` / `sparepart.amend` / back-dated `sparepart.recordReplacement` / `sparepart.add` while a request for the same part and operation is pending), `409 approval_already_decided` (decision on a request no longer pending), `422 approval_reason_required` (a critical change without a reason), `409 approval_requester_access_changed` (on approve: the requester is inactive or lost the original action permission; nothing applied), `409 approval_stale` (see below).
  - `409 hierarchy_slot_taken`: `PUT /admin/access/hierarchy/{profileId}` (and provisioning) when an active profile already holds that Section Head / HOD slot.
  - `409 qc_workbook_changed` / `409 rtg_workbook_changed`: `POST /admin/qc-parts/import` / `POST /admin/rtg-parts/import` with a `sourceSha256` that is not the embedded workbook's (preview first).
  - `GET /equipment` items carry `usesWorkbookRegister: boolean` (the asset is QC, or RTG with workbook parts; the UI then uses the workbook hierarchy and register rules).

## Workbook imports: refresh, 3D remap, commissioning (Repair-U2y step 2; U2-C58, U2-C59; D-504..D-510)

- `GET /admin/qc-parts/import-preview`, `GET /admin/rtg-parts/import-preview` and the confirms `POST /admin/qc-parts/import`, `POST /admin/rtg-parts/import` (`{ sourceSha256 }`, unchanged) report the 03_12 lists (QC `historyEvents` 5,302, RTG 8,781). Each `equipment[]` row adds `refreshed` (matched rows whose workbook facts, workbook history events or workbook-owned current values change, D-506), `remapped` (QC: rows bound to their approved model part, D-503 / D-508; RTG 0) and `held` (matched rows left unchanged while a pending approval targets the part), and on QC `commissionedOn` (`yyyy-MM-dd` when the import sets the commissioning date, else null; D-507). `restored` (D-496) is unchanged. The preview computes every count read-only with the confirm's rules. The confirm's `ReferenceImportBatch.ReportJson` and the `import.qcParts` / `import.rtgParts` audit carry the same report. A repeat import reports `outcome: "unchanged"` with all counts 0 (held parts stay held).
- New audit actions: `equipment.commission` (once per QC asset; before / after `commissionedOn`; the marker that the rule was applied) and, as before, `scene.binding.remap` and `position.restore`. AdminCli `preview-qc-parts` / `import-qc-parts` print the same report.

## Condition schedule and current data (U2-C54, U2-C55; D-476, D-477, D-479..D-485)

- `POST /equipment/{equipmentId}/positions/{positionId}/spare-part/change-next-replacement` with `{ version, nextReplacementOn?: 'yyyy-MM-dd', expectedLifeMonths?: 1..600, reason? }`, `F:eq.work`, approval kind `sparepart.changeNextReplacement`. Exactly one of the date or the life (422 `nextReplacementOn` "Enter either a next replacement date or an expected life, not both."). An extension (later date, no current prediction, longer life, or a life whose resulting date is later than the effective date) needs a reason and follows D-387: EQ Team gets 202 with the pending request and the live row unchanged; Section Head (own section), HOD and Admin apply directly (`selfAuthorised`). An earlier date or shorter life applies immediately. A date before the current fitted / replaced date is refused (422). The version token covers both row versions, the effective date and the life; a stale version is 409.
- `POST .../spare-part/amend` (`sparepart.amend`, always approval-gated per D-387) now works for workbook rows without an installation and adds `currentItemOn?: 'yyyy-MM-dd'` (not in the future, not before the previous recorded replacement). Only changed fields are sent; prior values stay in the history as `registerAmend`.
- `SparePartRow`: `expectedLifeSource` adds `'override'`; new `predictionSource: 'manual' | 'workbook' | 'life' | null`. Every read (register, Jobs SQL counts and flags, right card, Fleet overdue counts, 3D tags, exports, D-472 visibility) uses the effective prediction: manual date, else workbook due, else fitted date + life.

## Spare part right-card visibility (U2-C50, D-472)

- `PUT /equipment/{equipmentId}/positions/{positionId}/spare-part/visibility` with `{ shown: boolean }`, `F:eq.work` (EQ Team, Admin), no Idempotency-Key, no reason, no approval. Hiding an Overdue or Due soon part needs `F:eq.work.admin`: otherwise 403 `visibility_admin_only` ("Overdue and Due soon parts stay in the right card. Only an Admin can hide them."). 422 `not_major_spare_part`, `position_not_active`, `validation_failed` (`shown` missing); 409 `equipment_retired`. Response: the `SparePartRow`. A request that changes nothing is a no-op with no row and no audit: the stored choice repeated, or the default when no choice is stored. Each change is audited as `sparepart.visibility` with who, when, before and after. It never changes the register row, its version or history.
- `SparePartRow` adds `shownInRightCard` (effective) and, in Jobs reads only, `rightCard: { shown, choice: 'shown' | 'hidden' | null, basis: 'default' | 'choice' | 'firstRecord' | 'flagged' | 'newPrediction', changedUtc, changedBy }`. The Fleet current-state read adds `shownInRightCard` only and filters nothing on the server.
- `GET /spare-parts` accepts `visibility=all|shown|hidden` (default all). Rows and `counts` follow it; the new `visibilityCounts: { all, shown, hidden }` cover the same scope before the visibility and flag filters. The 1,000-row cap of an otherwise unfiltered read still applies. Exports do not take `visibility`.
- **Due filter (Repair-U2ag, D-572).** `GET /fac/jobs`, `GET /exports/fac-jobs.xlsx`, `GET /spare-parts` and `GET /exports/spare-parts.xlsx` accept `due=1m|3m|6m|12m|range`, `dueFrom=yyyy-MM-dd`, `dueTo=yyyy-MM-dd` (only with `range`; at least one of them; From not after To) and `dueOverdue=1`. The date filtered is the FAC job's current-cycle `currentCycle.dueOn` (active jobs only) and the spare part's `nextPredictedReplacement`. A period runs from the server business date (Asia/Colombo) to the same day N calendar months later, inclusive; `range` runs from the later of From and the business date to To, inclusive. Rows without a due date never match. `dueOverdue=1` adds the items already past due (exactly the existing Overdue flag: due date before the business date). `due` absent or empty means no Due filter. Invalid values: `422 validation_failed` with the field name in `errors` (`due`, `dueFrom`, `dueTo`, `dueOverdue`). The filter combines with every other filter (AND), applies to the list total, paging cursor, `totals`, the spare-part `counts` and `visibilityCounts`, and to both exports; the export audit entry records it.

## Major component register (U2-C39..C44)

- `GET /equipment/{id}/component-groups` exposes active hierarchy choices to Jobs readers. Admin reads/creates groups at `/admin/equipment-types/{typeId}/component-groups` and updates them with `PUT /admin/equipment-types/{typeId}/component-groups/{id}` and the observed version. Groups cannot be moved between parents or equipment types.
- `GET /admin/qc-parts/import-preview` returns the approved workbook digest and per-crane match/add/retire counts. Idempotent `POST /admin/qc-parts/import` confirms `{sourceSha256}`. Missing QC assets or a different digest are reported as problem details. CLI equivalents: `preview-qc-parts` and guarded `import-qc-parts`.
- Existing `POST /equipment/{id}/spare-parts` accepts `{subAssemblyId,name,quantity,specification,brand,expectedLifeMonths,condition,replacedOn,remarks}` for a new Major Component. The Jobs register and export accept `groupId` for a shared hierarchy scope. `position` includes hierarchy names, subgroup ID, quantity and specification. The right card exposes `hasHistory` only to Jobs readers, without revisions or actor metadata. The equipment Technical response adds `component` with `specification`, `quantity` and `brand` without changing drawing access.
- The existing `positionId` POST mode registers a confirmed position on equipment without a workbook. Admin can assign an active catalogue `legacySubCode` when a sub assembly has no parent mapping. Duplicate identities return 409 `duplicate_major_component`, `retired_major_component`, or `hidden_major_component`.
- A completely unfiltered Jobs register read returns at most 1,000 rows and sets `truncated` if more match. A scoped export still has its 10,000-row export limit (the spare-part export 25,000 since Repair-U2ab, D-517). Job targets include `partState`. A retired QC position linked to work is readable in its part scope for Jobs readers and reports `readOnly`.

U2-C15 (D-417) does not change the API: the model-area loading indicator covers the existing scene, manifest and asset reads; their authorization, checksums and error texts are unchanged. U2-C14 (D-415, D-416) does not change the API: an opened Component positions line reads the part's technical record with the existing `GET /equipment/{id}/current-state/technical?scope=part&targetId={positionId}` (same authorization and allowlist as the narrowed card) and links to the existing Jobs scoped history. U2-C13 (D-412, D-413) does not change the API: the equipment page's `card` parameter is client-only and the card keeps using the existing current-state reads for its list scope. U2-C09..C12 (D-408–D-411) do not change the API. The equipment page's `focus=part` is a client route hint (not an API filter); scope and target IDs still use existing current-state APIs, and focus/Reset do not write data. The same registered manifest, asset and checksum checks apply.

## Engineering approvals (U2-C06)

- `GET /session` adds `engineering: { department, section, level, approvals }`. Section is `EQ`, `FAC`, or `null` until assigned; level is `user`, `sectionHead` or `hod`. No shared token or Portal role change.
- Admin-only `GET /admin/access/hierarchy` lists local profiles with assignment versions. `PUT /admin/access/hierarchy/{profileId}` takes `{ section, level, version, reason }`; stale writes and occupied leadership slots return `409`. Section Head requires the matching Portal Team role or Admin; HOD requires either Team role or Admin. Ineligible leadership assignments return `422` with a `level` error. Existing Access matrix endpoints and ceilings are unchanged.
- An existing critical command requires its reason field, or `X-Eq-Approval-Reason` (URI-encoded) where the command does not supply one. An eligible request returns `202 { approvalId, state, targetKey, section }` rather than the original success DTO. At-level actors keep the original result status and DTO; the audit records the self-authorised decision. A `202` is not a live update.
- `GET /approvals` exposes pending requests the caller may decide and the caller's recent requests; `GET /approvals/pending-targets` returns marker metadata scoped to existing read access. `POST /approvals/{id}/{approve|reject|withdraw}` uses the usual CSRF and idempotency checks. Reject requires `{ reason }`; only the requester may withdraw; requester cannot approve or reject. Management-only sessions cannot use the inbox or decision routes.
- `approval_stale` (`409`) means nothing was applied. The request is still pending and can be rejected or withdrawn. Changes to the requester's original authorization also prevent application. Read routes keep reporting the live value; approval details contain the old snapshot and the requested command.
- `job.edit` gates clearing an existing due date or setting a later date. If cleared, the last recorded date is the comparison baseline; a genuinely first date remains immediate. `job.correct` applies the same date rule without widening its Admin-only access. `fac.job.edit` gates later open-cycle due dates, including from opening last-done changes, and recurring-to-one-time conversion, as well as frequency changes. The first `parameter.record` for a scope is immediate; subsequent updates require approval. Admin-only `parameter.resolve` retains its self-authorised audit and source-conflict handling.

For affected operations, this section supplements the command tables below: their original success status and DTO apply only when a live change is applied. Existing permissions and resource scopes still govern whether a user can initiate the command. The additional approval matrix is:

| Assignment or role | Decide another user's EQ request | Decide another user's FAC request | Direct critical application |
| --- | --- | --- | --- |
| Admin or HOD | Yes | Yes | With the original write right and a reason |
| EQ Section Head | Yes | No | EQ only, with the original write right and a reason |
| FAC Section Head | No | Yes | FAC only, with the original write right and a reason |
| User or unassigned | No | No | No; permitted critical changes queue |
| Management only | No | No | No; cannot raise requests |

The disposable `seed-fixtures` and `seed-demo` commands are AdminCli operations (DATA_CONTRACT s12). They use
the existing application services and do not alter HTTP permissions or payloads. `seed-demo` uses the existing
association, instantiation, confirmation and binding workflows; a refusal (exit `5`) does not persist partial demo data.
Status reads and exports display the former fixture initializer's boilerplate as "Isolated for development testing".
The stored event keeps its original reason.

## Current management scope 28 October 2026

**U1-C63 / SOW V2 revision 7 / prompt pack 2.3: documentation only; implementation awaits the user's confirmation. U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED; P04/P05 Not started.** Read `docs/MANAGEMENT_SCOPE_REVISION_20261028.md` for all eight outcomes. This section and the revision-7 contracts supersede conflicting earlier descriptions throughout this file. Earlier dated reviews/addenda/evidence describe their snapshots and do not validate the new scope.

Display EQ & FAC Asset Management with unchanged eq-maintenance technical paths/roles. Exactly Ready for OPS and Isolated are explicitly initialized and manually updated; values persist until another authorized manual action. Long term isolated EQ is the Isolated category, with no timer threshold. Remove Maintenance/Unreported current states, all CMMS/daily EQ work/sync/account/mapping/automatic/override dependencies, source selectors and equipment-card blinking. Crane tabs: Spare part status first/default, Projects/Special, Technical. Jobs: Spare parts condition first/default, Projects/Special, EQ status (U1-C69). Fleet: Active, Ready percentage, Ready count, Long term isolated EQ count with one filtered active population; dash for zero denominator.

Preserve existing IDs and truthful legacy history; old/blank status values require explicit human review at implementation, never automatic conversion or guessed Ready/duration. Retain accepted EQ work/progress/shared-scope/replacement/spare/technical/Flat/3D behavior, roles/Access and all FAC cycles/progress/photos/moving/reduced-motion/TV rules. FAC and spare-part computed flags do not change EQ status. No external access, live database change or implementation is authorized by this revision.

Prepared in P01 on 21 October 2026. Status: **design contract for R01 review**, revised by Repair-R01 on 21 October 2026 (findings F1, F2, F5 of `docs/evidence/R01/review-20261021-1357.md`); implemented in P04-P10. Entity rules referenced as "DATA s<n>" are in `docs/DATA_CONTRACT.md`.

**U1 round 6 addendum (23 October 2026, U1-C23..U1-C26).** Changed sections: s4.2 (fleet `openJobs` exclude hidden jobs), s4.7 (`display` filter, `showOnDashboard` in `JobSummary`), s4.8 (new `PUT /jobs/{jobId}/display`, `F:eq.work`), s4.16 (Projects/Special returns open **and completed** jobs as `jobs`, `CurrentSpecialJob` adds `completedOn` and `listedOn`; hidden jobs excluded from every tab, count and badge), s4.22 (`showOnDashboard` in `FacJobSummary`, `display` filter; dashboard-only detail excludes hidden jobs), s4.23 (new `PUT /fac/jobs/{jobId}/display`, `F:fac.work`), s4.24 (dashboard-only photo reads: active and shown jobs), s4.25 (population excludes hidden jobs; new lane group `upToDate`). DATA_CONTRACT round 6 addendum gives the rules (J7, F7, s18.1, s18.4).

**U1 round 5 addendum (23 October 2026, U1-C20..U1-C22).** Changed sections: s4.12 (catalogue add/edit bodies and refusals), s4.13 (positions add/edit, parameter definitions and value source), s4.17 (daily jobs in the Daily work (CMMS) tab), s4.18 (new `POST /equipment/{equipmentId}/spare-parts`, `F:eq.work`: EQ Team and Admin add spare parts), s4.19 (type retire rule). DATA_CONTRACT round 5 addendum gives the rules.

**P01B addendum (22 October 2026, SOW V2 revision 4).** Changed sections: s1.1, s1.2, s1.6, s1.7, s2 (feature policies replace the three role policies), s3, s4.1, s4.2, s4.3, s4.6, s4.7, s4.8, s4.9, s4.13, s5, s7. New endpoint groups: s4.16 crane-view current state, s4.17 EQ Jobs tab (daily jobs, status board, status history, spare-part register), s4.18 spare-part register commands, s4.19 Admin spare parts and EQ settings, s4.20 Admin CMMS, s4.21 Admin Access matrix, s4.22 FAC queries, s4.23 FAC commands, s4.24 FAC photos, s4.25 FAC Dashboard, s4.26 Admin FAC, s4.27 Excel exports. Implemented in P06-P10 (P07B CMMS, P08B FAC).

## 1 Conventions

### 1.1 Base, versions, formats

- Base: `/eq-maintenance/api/v1` (D-19). Every path below is relative to it unless it starts with `/eq-maintenance/`.
- JSON (`application/json; charset=utf-8`), camelCase properties, `null` for unknown values (never empty strings or placeholders), no extra properties accepted in request bodies (400 `unknown_property`).
- IDs: lowercase canonical UUID strings. Codes: strings (`"01"`, `"011"`). Business dates: `"YYYY-MM-DD"`. Instants: ISO 8601 UTC with `Z`. Decimal quantities: JSON numbers with up to 3 decimals.
- Enum values: `operationalStatus` `readyForOps | isolated` (explicit, required); `workStatus` `pending | current | completed`; `jobKind` `repair | replacement`; `targetLevel` `equipment | main | sub | part`; `positionKind` `serialized | quantityLot`; `positionState` `draft | active | deactivated`; `lifecycle` `active | retired`; `applicability` `applicable | notApplicable | unknown`; `modelAssociation` `unassigned | verified`.
- Current status has no source-mode/override-kind enum; optional source is constant manual. Retain FAC and spare-part enums from their respective sections. Legacy sources/values exist only on labelled archived events.
- Actor objects: `{ "profileId": "...", "displayName": "..." }`.

### 1.2 Authentication, CSRF and session recovery

- Authentication is the shared HttpOnly cookie (`CictEng.Access.Dev` over local HTTP, `__Host-CictEng.Access` over HTTPS) validated by `CictEng.Auth` for audience `urn:cict-eng:eq-maintenance`. An `Authorization` header together with the cookie is rejected by the library. No other scheme exists in the runtime host.
- Every unsafe method (POST, PUT, PATCH, DELETE) on `/eq-maintenance/api/*` requires the canonical `Origin` (or `Referer`) and header `X-CICT-CSRF` matching the token's CSRF digest. Failure: 403 with `X-CICT-CSRF-Invalid: true` and problem code `csrf_invalid`. The SPA obtains the CSRF value from the Portal (`GET /auth/csrf`) and keeps it in memory only.
- 401 means "no valid EQ session" (missing/expired cookie, wrong audience, password change pending). The SPA performs one shared refresh (`GET /auth/session/csrf`, `POST /auth/session/refresh`), retries once, and otherwise asks `GET /auth/applications/eq-maintenance/access-status` which state to show. Only a 200 with a known status (or 404 with `denied`) is a status; a network failure, 5xx, any other 2xx (even one carrying a known value, R03 repeat F7 residual), a redirect, other answer or unknown value is shown as a transient "access could not be checked" state, never as denied. `ready` reopens the EQ session immediately (one automatic retry, then a manual one) (R03 F7).
- Sign-out (R03 F3, AUTH05 / D-270): `GET /auth/session/csrf` then `POST /auth/session/logout` with that value. The SPA leaves for `/login` only after 204 (revoked, cookies deleted), or when the CSRF read answers 401 with `cookiesAbsent: true` (Identity observed that the request carried neither the access nor the refresh cookie). A 401 without that evidence, `/auth/me` 401 or `access-status` `signed-out` never confirms sign-out: an access cookie issued near the session's absolute deadline outlives the Identity session by up to its 5-minute lifetime and EQ still accepts it. A 403 is retried once with a fresh value; any other result keeps the user on the page with a retryable "session may still be active" warning. The Portal launcher applies the same rule.
- 403 means authenticated but not allowed: `forbidden_role` (no held role's ceiling allows the feature), `feature_disabled` (V2: the ceiling allows it but the Access matrix switched it off; the SPA re-reads `/session`), `access_not_ready` (no active bound profile or role mismatch, DATA s7), `not_job_creator`, `not_update_author` (V2, FAC undo/photo removal), `csrf_invalid`.

### 1.3 Pagination, filtering, sorting

- List endpoints use cursor pagination: `?limit=` (default 50, maximum 200) and `?cursor=` (opaque). Responses: `{ "items": [...], "nextCursor": "..." | null, "total": n | null }`. `total` is returned where the count is cheap (fleet, jobs board counts).
- Filters are explicit query parameters (listed per endpoint); unknown parameters return 400 `unknown_parameter`. Multi-value filters are comma-separated tokens (`status=pending,current`). Query values used in deep links contain only `[A-Za-z0-9_-]` (D-20).
- Sorting: `?sort=` with a documented token per endpoint; default stated per endpoint; every sort ends with `id` for stability.

### 1.4 Concurrency tokens

- Every mutable resource representation contains `version` (base64 rowversion) and the response has a matching `ETag`.
- Every update or command on an existing resource requires `version` in the body, except the operational-status command, whose concurrency token is `expectedCurrentStatusChangeId` (so unrelated Admin edits of the equipment record cannot cause status conflicts). Missing -> 400 `version_required`; stale -> **409 `version_conflict`** with `extensions.current` (the current representation) so the client can show what changed and offer reload/review (JOB07).
- Status changes additionally carry `expectedCurrentStatusChangeId` (409 `status_changed`); replacement lines carry `expectedCurrentInstallationId` (409 `installation_changed`).

### 1.5 Idempotency

- Every POST that creates or changes records requires header `Idempotency-Key: <uuid>` (D-27). Missing -> 400 `idempotency_key_required`.
- Scope: (caller profile, key). Same key + same canonical request -> the original status and body are replayed with header `Idempotent-Replayed: true` and no new change. Same key + different request -> 422 `idempotency_key_reused`. A same-key request that arrives while the first is still running waits on the aggregate lock and is then replayed (the record is re-checked under the lock before the version check, DATA s5.1 step 3), so a double-click never yields a 409. Records are kept 30 days; job completion is also protected by job state (DATA s8).
- PUT is idempotent by definition (full replacement with `version`); DELETE is not used (removals are POST state changes).

### 1.6 Errors

RFC 7807 problem details, `Content-Type: application/problem+json`:

```json
{
  "type": "https://internal.cict/errors/version_conflict",
  "title": "The record changed before your update was saved.",
  "status": 409,
  "detail": "Job EQJ-2026-000012 was updated by another user.",
  "code": "version_conflict",
  "correlationId": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-00",
  "errors": { "lines[1].quantity": ["Quantity must be 1 for a serialized position."] },
  "current": { }
}
```

Problems never contain stack traces, SQL, storage paths, connection strings, tokens or other users' private data.

| Status | Codes |
| --- | --- |
| 400 | `malformed_request`, `unknown_property`, `unknown_parameter`, `version_required`, `idempotency_key_required`, `invalid_cursor` |
| 401 | `unauthenticated` |
| 403 | `forbidden_role`, `feature_disabled`, `access_not_ready`, `not_job_creator`, `not_update_author`, `csrf_invalid` |
| 404 | `not_found` (also for unknown routes under `/api`), `file_unavailable` |
| 409 | `version_conflict`, `status_changed`, `installation_changed`, `out_of_order_installation`, `later_installation_exists`, `job_completed`, `job_already_completed`, `job_cancelled`, `job_not_completed`, `job_previously_completed`, `job_has_committed_replacements`, `committed_lines_outside_target`, `position_key_frozen`, `equipment_retired`, `open_jobs_exist`, `duplicate_code`, `definition_in_use`, `history_exists`, `binding_orphans_unresolved`, `import_conflict`; V2: `not_in_manual_override`, `sync_in_progress` (only for non-Sync-now callers), `cmms_disabled`, `position_has_installation_history`, `job_not_active`, `job_on_hold`, `cycle_already_completed`, `completion_confirmation_required`, `undo_window_passed`, `not_latest_update`, `later_progress_exists`, `quantity_below_progress`, `import_preview_stale`, `import_locked_by_progress` |
| 413 | `file_too_large` (EQ evidence 20 MiB; FAC photos 10 MiB) |
| 415 | `unsupported_media_type` |
| 422 | `validation_failed` (field `errors`), `status_unchanged`, `reason_required`, `target_not_in_equipment`, `target_inactive`, `definition_inactive`, `reserved_definition`, `position_not_active`, `position_outside_job_target`, `duplicate_position`, `replacement_after_completion`, `date_in_future`, `quantity_invalid`, `lines_not_allowed_for_repair`, `lines_required`, `idempotency_key_reused`, `code_unassigned_reserved`; V2: `access_cell_not_toggleable`, `equipment_not_cmms_mapped`, `cmms_mapping_incomplete`, `not_major_spare_part`, `kind_frequency_mismatch`, `date_outside_cycle`, `date_before_previous_completion`, `quantity_exceeds_remaining`, `next_due_required`, `too_many_photos`, `upload_invalid`, `export_too_large` |
| 503 | `storage_unavailable`, `database_unavailable` |

### 1.7 Caching

JSON responses: `Cache-Control: no-store`, except `GET /fleet`, which returns an `ETag` and answers `If-None-Match` with 304 (still `private, no-cache`). Files: section 4.9. Model assets: `private, no-cache` + sha256 ETag (D-39).

V2: `GET /fac/dashboard` uses the same pattern with the ETag of DATA s18.4 (FacDataVersion, business date, filters, AccessPolicyVersion); a 304 costs two single-row reads. The fleet ETag now also reflects retained manual status/work changes (D-127). FAC photos: `private, no-cache` + sha256 ETag, revalidated through authorization on every request. Exports: `Cache-Control: no-store`, `Content-Disposition: attachment`.

## 2 Authorization policies

V2 (S19): every endpoint is authorized by **feature policies** evaluated against the Access matrix (DATA s6, s14). The P01 policies `EqRead`, `EqWrite` and `EqAdmin` are superseded; their names survive only as shorthand in older text, mapped as shown.

| Policy | Requirement |
| --- | --- |
| `EqSession` | Authenticated with the EQ audience; active bound profile whose roles equal the token's role codes (DATA s7); at least one of the four role codes. Used only by `GET /session` (so a user with every tab switched off still gets the No-access page) |
| `Feature(f1 [, f2 ...])` | `EqSession` + the effective feature set (DATA s14.3) contains **every** listed feature. Written `F:x` below |
| `AnyFeature(f1, f2 ...)` | `EqSession` + the effective feature set contains **at least one** listed feature. Written `F:x|y` below |
| `ProvisioningCredential` | Only for `/eq-maintenance/internal/provisioning/*`: valid service credential header (fixed-time compare); no browser session involved |
| Fallback | Deny (any endpoint without an explicit policy fails closed) |

Former names: `EqRead` on an EQ read endpoint = `F:eq.fleet.view` (fleet, equipment, hierarchy, parameters, drawings, scene/model assets, crane current state) or `F:eq.jobs.view` (jobs, scoped history, status history, daily jobs, spare-part register) as stated per endpoint. `F:eq.fleet.view|eq.jobs.view` is used only for identity and reference data that both tabs need (equipment header, catalogue, register list, CMMS freshness); no work record (special job, replacement line, progress, correction, attachment, EQ work evidence, installation event, scoped history) is served under `eq.fleet.view` alone. The crane view's only work data are the open-job summaries and counts of the current-state endpoints (s4.16), which carry no completed job, correction, attachment or evidence (Repair-R02B, D-139). `EqWrite` = `F:eq.work`. `EqAdmin` = `F:admin.access` for configuration and `F:eq.work.admin` for completed-work corrections, reopen, cancel-any and register voids (both held only by Admin).

Failure responses: 401 without a valid EQ session; 403 `access_not_ready` for a profile problem; 403 `forbidden_role` when no held role's ceiling allows the feature; 403 `feature_disabled` when a ceiling allows it but the matrix switched it off for every held role.

Resource rules applied after the policy (Application layer): EQ Team may cancel only jobs it created and never a reopened job; evidence removal by the uploader only while the job is uncompleted; FAC undo and photo removal by the author on the same business day; one-time FAC job edits by their creator before any progress; state rules from DATA s4, s15-s17. Management therefore receives 403 from every unsafe endpoint (no write feature exists in its ceiling), FAC Team from every EQ write and EQ Team from every FAC write (AUTH03, FAC11, ACC03).

## 3 Common shapes (TypeScript notation)

```ts
type Id = string; type DateOnly = string; type Instant = string; type Version = string;
type Actor = { profileId: Id; displayName: string };
type OperationalStatus = 'readyForOps' | 'isolated';

type StatusSummary = {
  current: OperationalStatus;
  sinceUtc: Instant;
  currentChangeId: Id;
  reason: string | null;
  relatedJob: { id: Id; number: string; title: string } | null;
  changedBy: Actor;
  source?: 'manual'; // optional constant; no source selector or alternate mode
};

type TargetRef = {
  level: 'equipment' | 'main' | 'sub' | 'part';
  mainInstanceId: Id | null; subInstanceId: Id | null; partPositionId: Id | null;
  breadcrumb: Array<{ level: string; id: Id; code: string | null; name: string }>;
};

type InstallationView = {
  id: Id; state: 'open' | 'closed' | 'voided';
  itemDescription: string; manufacturer: string | null; modelOrPartNumber: string | null;
  serialNumber: string | null;                // null = Unknown
  installedQuantity: number; remainingQuantity: number; uom: string;
  installedOn: DateOnly | null; closedOn: DateOnly | null;
  installedByJob: { id: Id; number: string } | null;   // null for baselineRecorded
};

type ReplacementLineView = {
  id: Id; version: Version; state: 'committed' | 'voided';
  position: { id: Id; semanticKey: string; displayName: string; subCode: string; kind: 'serialized' | 'quantityLot' };
  mode: 'full' | 'partial'; replacedOn: DateOnly;
  removed: { installation: InstallationView | null; quantity: number | null; itemKnown: boolean; description: string | null; serial: string | null };
  installed: InstallationView;
  note: string | null; installationEventId: Id;
};

type JobSummary = {
  id: Id; number: string; version: Version;
  equipment: { id: Id; code: string; type: string } | null; // null for a type-wide shared job (U1-C51)
  equipmentTypeCode: string | null; // set only for type-wide scope; exactly one of this and equipment
  target: TargetRef; kind: 'repair' | 'replacement' | 'project'; title: string;
  workStatus: 'pending' | 'current' | 'completed';
  isCancelled: boolean; priority: 'low' | 'normal' | 'high' | null;
  plannedOn: DateOnly | null; completedOn: DateOnly | null;
  responsiblePerson: string | null; createdBy: Actor; createdUtc: Instant; updatedUtc: Instant;
  lineCount: number; attachmentCount: number;
  progressPercent: number | null; progressUpdatedOn: DateOnly | null; progressNote: string | null; // U1-C50, jobs-view scope only
  showOnDashboard: boolean;   // U1-C26: the shared "Show on dashboard / 3D" switch (DATA J7)
};
```

## 4 Endpoints

Column "Policy" uses the names from section 2. Acceptance IDs refer to `ACCEPTANCE_CHECKLIST.md`.

### 4.1 Session

| Method and path | Policy | Purpose |
| --- | --- | --- |
| `GET /session` | `EqSession` | Bootstrap for the SPA |

Response:

```ts
{ application: { code: 'eq-maintenance'; pathBase: '/eq-maintenance'; displayName: 'EQ & FAC Asset Management'; apiVersion: 'v1' };
  profile: { profileId: Id; userName: string; displayName: string; email: string | null };
  roles: Array<'eq-maintenance:admin' | 'eq-maintenance:management' | 'eq-maintenance:eq-team' | 'eq-maintenance:fac-team'>;
  // V2 (S18, S19): effective Access-matrix result for this user (presentation hint only)
  access: { policyVersion: number;
            features: Feature[];                                   // DATA s14.3
            sections: Array<{ code: 'eq' | 'fac'; tabs: Array<'fleet' | 'jobs' | 'dashboard'> }>;   // only permitted tabs, in display order
            admin: boolean;
            noAccess: boolean;                                     // true -> No-access page (ACC05)
            defaultLanding: '/eq/fleet' | '/eq/jobs/special' | '/fac/dashboard' | '/fac/jobs' | null };   // role default (DATA s14.1)
  capabilities: { read: true; jobWrite: boolean; jobComplete: boolean; statusSet: boolean; jobCancelOwn: boolean; jobCancelAny: boolean;
                  jobCorrect: boolean; configManage: boolean; evidenceAttach: boolean; auditRead: boolean;
                  // V2
                  sparePartUpdate: boolean; facWork: boolean; facOneTimeAdd: boolean; facMasterList: boolean; facCorrect: boolean; export: boolean };
  portal: { csrfEndpoint: '/auth/csrf'; refreshCsrfEndpoint: '/auth/session/csrf'; refreshEndpoint: '/auth/session/refresh';
            logoutEndpoint: '/auth/session/logout'; loginPath: '/login'; accessStatusEndpoint: '/auth/applications/eq-maintenance/access-status' };
  settings: { fleetRefreshSeconds: number; businessTimeZone: 'Asia/Colombo'; maxEvidenceBytes: number;
              sessionRefreshSeconds: 60; facDashboardRefreshSeconds: number; maxFacPhotoBytes: number; maxFacPhotosPerUpdate: 5 };
  businessDate: DateOnly;
  serverTimeUtc: Instant }
```

Capabilities and `access` are presentation hints only; the server rechecks every request (AUTH03, ACC02). The SPA re-reads `/session` every 60 seconds and after any 403 `feature_disabled`, so a matrix change reaches the UI within 60 seconds (DATA s14.5). `GET /session` itself needs only `EqSession`, so a user with every tab switched off receives `noAccess: true` instead of an error (ACC05).

### 4.2 Fleet

`GET /fleet?type=&status=&lifecycle=active|retired|all&q=` requires `F:eq.fleet.view`. Status accepts only `readyForOps,isolated`; invalid/legacy/unknown values return 422. Lifecycle defaults active. Return generatedUtc, filtered detail rows and:

```ts
totals: { all: number; readyForOps: number; isolated: number; readyPercent: number | null };
groups: Array<{ type: { id: Id; code: string; name: string };
  counts: { all: number; readyForOps: number; isolated: number };
  items: Array<{ id: Id; code: string; lifecycle: 'active' | 'retired';
    status: StatusSummary; lastActivityUtc: Instant;
    openJobs: { pending: number; current: number }; has3dView: boolean }> }>;
```

Four cards are active total, Ready percentage, Ready count, Long term isolated EQ (= isolated). Totals/type counts and percentage share one active type/search-scoped population; retired excluded even when separately included in rows. Status filters detail rows without changing that KPI base. Ready + Isolated = all; readyPercent = null for zero denominator, shown as dash. Keep current permitted work counts/Show rules, thumbnails/model qualifications and stale app-refresh behavior. Remove CMMS counts/freshness/source modes and all blinking controls. See AM03/AM10/AM11.

### 4.3 Equipment and operational status

Keep equipment list/detail routes with existing feature permissions; detail returns current `StatusSummary` above. `GET /equipment/{equipmentId}/status-history` requires `F:eq.jobs.view` and returns immutable events/actor/time/reason; legacy old values are labelled historical and never current choices. Crane payload remains current-only.

`POST /equipment/{equipmentId}/status` requires `F:eq.work`, Idempotency-Key and `{ status: 'readyForOps' | 'isolated', reason, relatedJobId, expectedCurrentStatusChangeId }`. Return 201 status/event; 422 invalid_status for omitted/null/old values, reason_required for isolated without reason, invalid related-job scope/cancellation, status_unchanged; 409 status_changed/equipment_retired; 403 Management/FAC Team. Apply current fields/audit atomically with no expiry. Related shared-job scope follows U1-C51. Registration/activation requires explicit initial status and atomic first event.

Remove status/back-to-automatic entirely. No sync/source/mode/override/cause input or dependency; values persist until the next authorized manual command.

### 4.4 Hierarchy, positions and technical sheet

| Method and path | Policy | Purpose / acceptance |
| --- | --- | --- |
| `GET /equipment/{equipmentId}/hierarchy?includeInactive=false` | `F:eq.fleet.view` | Full tree for the tree view and viewer binding (S05, VIS03) |
| `GET /equipment/{equipmentId}/positions/{positionId}` | `F:eq.jobs.view` | Technical sheet for a part (S07, S14, HIS04). V2: used by the EQ Jobs tab part view and Admin; it includes the latest installation event, so it is Jobs-tab data (Repair-R02B, D-139). The crane view uses the current-state Technical tab (s4.16, `F:eq.fleet.view`), which omits the latest event |
| `GET /equipment/{equipmentId}/positions/{positionId}/installations` | `F:eq.jobs.view` | Installation lots/items and events at the position, including voided events and correction references (HIS03, JOB10). V2: history, so EQ Jobs tab only |

Hierarchy response (one call; sized for a few hundred positions):

```ts
{ equipmentId: Id; templateRevision: number | null;
  mains: Array<{ instanceId: Id; code: string; name: string; state: 'active' | 'deactivated'; definitionActive: boolean;
                 openJobCount: number;
                 subs: Array<{ instanceId: Id; code: string; name: string; description: string; state: string; definitionActive: boolean;
                               openJobCount: number; hotspotNodeKeys: string[];
                               positions: Array<{ id: Id; semanticKey: string; displayName: string; kind: 'serialized' | 'quantityLot';
                                                  category: string; uom: string; nominalQuantity: number | null;
                                                  state: 'draft' | 'active' | 'deactivated'; openJobCount: number;
                                                  current: { summary: string; knownQuantity: number | null; unknown: boolean };
                                                  nodeKey: string | null; visual: 'bound' | 'noVisual' | 'unbound' }> }> }> }
```

Technical sheet: identity (equipment code, breadcrumb, semantic key, display name, kind, UOM, nominal quantity), current installation(s) (`InstallationView[]`, empty = "Installed item unknown"), latest event, `openJobs`, `sourceReferences` (drawing number/page with document IDs where registered), applicable `parameters` (section 4.10, filtered by the position's mechanism), and `provenance` of its visual node (approximate/estimated labels). No health or originality fields exist.

### 4.5 Catalogue (read)

| Method and path | Policy | Purpose / acceptance |
| --- | --- | --- |
| `GET /catalog/mechanisms?includeInactive=true` | `F:eq.fleet.view|eq.jobs.view|admin.access` | All definitions with code, name, sourceName, description, sourceDescription, parent, `active`, `reserved`, `nameDecision`, `origin` (SRC01-SRC03) |
| `GET /catalog/selectable?equipmentId=` | `F:eq.fleet.view|eq.jobs.view|admin.access` | Job-target selector for one equipment: only active instances of active, non-reserved definitions (SRC02) |

### 4.6 Scoped history

| Method and path | Policy | Purpose / acceptance |
| --- | --- | --- |
| `GET /equipment/{equipmentId}/history?scope=equipment|main|sub|part&targetId=&includeCancelled=false&from=&to=&kind=repair,replacement&limit=&cursor=` | `F:eq.jobs.view` | De-duplicated scoped history (S07, S08, HIS01-HIS06, JOB03). V2: consumed by the EQ Jobs tab (special-jobs part, including "Open in Jobs" from the crane view); the crane view never calls it (DATA s9, s18.1). Rules and shape unchanged |

`targetId` is required unless `scope=equipment` and must belong to the equipment (422 `target_not_in_equipment`). `from`/`to` filter `completedOn` (completed section) and `createdUtc` converted to the Colombo date (open section). Response (sections, D-40, DATA s9):

```ts
{ equipmentId: Id; scope: 'equipment' | 'main' | 'sub' | 'part'; targetId: Id | null;   // echoed for the client race guard (HIS05)
  openJobs: Array<JobSummary & { matchingLines: ReplacementLineView[] }>;
  completedJobs: { items: Array<JobSummary & { matchingLines: ReplacementLineView[]; progress: JobStatusEventView[]; corrections: JobCorrectionView[] }>;
                   nextCursor: string | null };
  installationEvents: Array<InstallationEventView> | null;   // part scope only
  statusChanges: Array<StatusChangeView> | null;             // equipment scope only (first page)
  emptyState: 'noWorkRecorded' | null }
```

Each job appears once per response even when several of its lines match; `matchingLines` lists only lines inside the scope.

### 4.7 Jobs (queries)

| Method and path | Policy | Purpose / acceptance |
| --- | --- | --- |
| `GET /jobs?status=pending,current,completed&includeCancelled=false&equipmentId=&type=&kind=&mainCode=&subCode=&targetLevel=&dateField=created|planned|completed&from=&to=&q=&mine=false&display=all|shown|hidden&limit=&cursor=&sort=updated_desc` | `F:eq.jobs.view` | Jobs workspace lists and board columns (S08, JOB01, JOB12) |
| `GET /jobs/board-counts?â€¦same filtersâ€¦` | `F:eq.jobs.view` | `{ pending, current, completed, cancelled }` counts for the tabs |
| `GET /jobs/{jobId}` | `F:eq.jobs.view` | Full job: `JobSummary` + description, completion fields, `lines: ReplacementLineView[]`, `attachments`, `progress`, `corrections`, `cancellation` `{ reason, by, utc } | null` |

`mainCode`/`subCode` match jobs targeting that definition **or** having lines below it (same rule as DATA s9), each job listed once. V2: these are the special jobs of the EQ Jobs tab; the list adds `reopenCount` and `committedLineCount` to `JobSummary` (UX-1, so the UI can explain cancel refusals before a request). Cancelled jobs appear only with `includeCancelled=true` and carry `isCancelled: true`; they are never counted in `completed`.

V2 (Repair-R02B, D-139): every endpoint of this section, the job attachments (s4.9) and EQ work-evidence content need `eq.jobs.view`, because they are the EQ Jobs tab's records (special jobs, their history, corrections and evidence). A user whose matrix switches EQ Jobs off while EQ Fleet stays on receives 403 `feature_disabled` here and still sees the crane view's open-job summaries through s4.16. The crane view does not call these endpoints; its job numbers and "Open in Jobs" links are rendered only when the session holds `eq.jobs.view` (otherwise the number is plain text).

### 4.8 Job commands

| Method and path | Policy | Body (besides `version` where noted) | Result / errors |
| --- | --- | --- | --- |
| `POST /jobs` | `F:eq.work`; Idempotency-Key | `{ equipmentId: Id | null, equipmentTypeCode?: string | null, target: { level, mainInstanceId?, subInstanceId?, partPositionId? }, kind: 'repair' | 'replacement' | 'project', title, description?, priority?, plannedOn?, responsiblePerson?, initialStatus: 'pending' | 'current' }` | 201 one job. U1-C51: choose one equipment or a type-wide scope; type-wide requires at least one active member and equipment-level target. Includes later active members. 422 invalid kind/type/scope, `target_not_in_equipment`, `target_inactive`, `definition_inactive`, `reserved_definition`; 409 `equipment_retired` (JOB01, JOB03, ADM03) |
| `PUT /jobs/{jobId}` | `F:eq.work` | `{ version, target, kind, title, description, priority, plannedOn, responsiblePerson }` | 200. Only pending/current; 409 `job_completed`/`job_cancelled`; 409 `version_conflict` (JOB07). Reopened job with committed, non-voided lines (DATA J6): 409 `job_has_committed_replacements` for kind -> `repair`, 409 `committed_lines_outside_target` for a target that excludes a committed line's position (JOB09) |
| `POST /jobs/{jobId}/start` | `F:eq.work`; Idempotency-Key | `{ version }` | pending -> current |
| `POST /jobs/{jobId}/return-to-pending` | `F:eq.work`; Idempotency-Key | `{ version }` | current -> pending |
| `POST /jobs/{jobId}/progress` (U1-C50) | `F:eq.work`; job-scoped Idempotency-Key | `{ version, percent: integer 0..100, workDate: DateOnly, note: string (required, <=2000), lines?: CompleteRequest.lines }` | 200 job. 1..99 starts Pending work; 0 preserves current work state. 100 uses the existing atomic completion path and required replacement fields. 403 read-only; 404 missing; 409 `job_not_editable`, `equipment_retired`, `version_conflict`; 422 invalid percentage/date/note/replacement details. Replay is checked after authorization but before version/state checks; no duplicate progress, completion or installation. |
| `POST /jobs/{jobId}/complete` | `F:eq.work`; Idempotency-Key | see below | 200 completed job (JOB01, JOB04-JOB08, JOB10, JOB11) |
| `POST /jobs/{jobId}/cancel` | `F:eq.work`; Idempotency-Key | `{ version, reason }` | 200. 403 `not_job_creator` (EQ Team, other creator); 409 `job_completed`; 409 `job_previously_completed` (EQ Team, reopened job); 409 `job_has_committed_replacements` (Admin, reopened job still holding committed lines; void them by correction first); 422 `reason_required` (JOB12, JOB09) |
| `POST /jobs/{jobId}/reopen` | `F:eq.work.admin`; Idempotency-Key | `{ version, reason }` | completed -> current; installations unchanged; 409 `job_not_completed` (JOB09) |
| `PUT /jobs/{jobId}/display` (U1-C26) | `F:eq.work` (EQ Team and Admin; Management and FAC Team 403 `forbidden_role`) | `{ version, showOnDashboard: boolean, reason: string | null }` (reason <= 500) | 200 `JobSummary`. Any special job, whatever its creator, work state or cancellation; an unchanged value writes nothing; 409 `version_conflict`; 422 `validation_failed`. Changes no work field or status; `JobStatusEvent` `displayShown`/`displayHidden` and `AuditEntry` `job.display` (DATA J7). A hidden job leaves s4.16 and the s4.2 counts and stays in s4.6, s4.7 and the export |
| `POST /jobs/{jobId}/corrections` | `F:eq.work.admin`; Idempotency-Key | see below | 200 corrected job + correction record; 409 `later_installation_exists`, `out_of_order_installation`; 422 field errors (JOB09, HIS03). Allowed on completed jobs and, for line amendments and voids only, on reopened jobs (DATA s4.1, s5.3) |

Complete request:

```ts
{ version: Version;
  completedOn: DateOnly;          // business date; <= today in Asia/Colombo; never replaced by the entry time
  completionNote: string;         // required
  lines: Array<{                  // kind=replacement: new lines + the job's committed, non-voided lines >= 1
                                  //   (a reopened job may send []); must be empty for kind=repair; optional for kind=project;
                                  //   a position already committed in this job -> 422 duplicate_position
    partPositionId: Id;
    mode: 'full' | 'partial';     // serialized: 'full' only
    expectedCurrentInstallationId: Id | null;    // what the user saw as currently installed; null = nothing tracked
    removedQuantity: number | null;              // partial lots only
    removedItemKnown: boolean; removedItemDescription: string | null; removedItemSerial: string | null; // only when nothing tracked
    itemDescription: string; manufacturer: string | null; modelOrPartNumber: string | null; serialNumber: string | null;
    quantity: number; uom: string;               // serialized: 1 'ea'
    replacedOn: DateOnly;                        // <= completedOn (completedOn must also be >= every committed line's replacedOn)
    note: string | null;
    conditionRemarks?: string | null; }> }   // V2: register remarks for a designated position (DATA s16.4)
```

Validation order and refusal codes follow DATA s5.1 (V2: including step 6a, the spare-part register write for designated positions, SP02). A whole request fails if any line fails; nothing is partially committed (JOB05, JOB08). Retrying with the same `Idempotency-Key` returns the original 200 with `Idempotent-Replayed: true` (JOB06).

Correction request (one atomic correction, DATA s5.3):

```ts
{ version: Version; reason: string;
  job?: { title?: string; description?: string; priority?: string | null; plannedOn?: DateOnly | null;
          responsiblePerson?: string | null; completionNote?: string; completedOn?: DateOnly; kind?: 'repair' | 'replacement' };
  lineAmendments?: Array<{ lineId: Id; lineVersion: Version; itemDescription?: string; manufacturer?: string | null;
                           modelOrPartNumber?: string | null; serialNumber?: string | null; note?: string | null;
                           removedItemDescription?: string | null; removedItemSerial?: string | null;
                           replacedOn?: DateOnly; quantity?: number }>;
  voidLines?: Array<{ lineId: Id; lineVersion: Version }>;
  addLines?: Array<CompleteLine> }   // same shape as complete lines
```

### 4.9 Evidence and protected documents

| Method and path | Policy | Purpose / acceptance |
| --- | --- | --- |
| `POST /jobs/{jobId}/attachments` | `F:eq.work`; Idempotency-Key; `multipart/form-data` (`file`, `caption?`, `replacementLineId?`) | Upload evidence to a non-cancelled job (FILE02, FILE03). 413 `file_too_large`, 415 `unsupported_media_type` (extension and signature must both be JPEG/PNG/PDF), 409 `job_cancelled` |
| `GET /jobs/{jobId}/attachments` | `F:eq.jobs.view` | Attachment metadata (`documentId`, sanitized name, type, bytes, caption, uploader, utc, state) |
| `POST /jobs/{jobId}/attachments/{attachmentId}/remove` | `F:eq.work` (uploader while job uncompleted) or `F:eq.work.admin`; Idempotency-Key | `{ reason }`; marks removed, content retained |
| `GET /documents/{documentId}` | by kind (DATA s14.4): drawings, reference photos, model assets `F:eq.fleet.view`; work evidence `F:eq.jobs.view` (Repair-R02B, D-139) | Metadata: kind, title, drawing number, pages, bytes, sha256, links (no storage key or path) |
| `GET /documents/{documentId}/content?disposition=inline|attachment` | as metadata, by kind; FAC photo kinds are not served here (s4.24) | Streams content; range requests supported; `Content-Disposition` with sanitized RFC 6266 filename; `X-Content-Type-Options: nosniff`; PDFs/images inline, others attachment; `Cache-Control: private, no-store`; ETag = sha256. Unknown/removed/guessed IDs -> 404 `not_found`; missing file -> 404 `file_unavailable` (FILE01, FILE04, FILE05) |
| `GET /equipment-models/{modelId}/documents` | `F:eq.fleet.view` | Source drawings linked to a model family with page references (S14) |

There is no endpoint that accepts a file path or URL to fetch; source drawings enter only through `AdminCli import-drawings` (FILE03).

### 4.10 Technical parameters

| Method and path | Policy | Purpose / acceptance |
| --- | --- | --- |
| `GET /equipment/{equipmentId}/parameters?use=major|technical|all` | `F:eq.fleet.view` | Effective parameters for the equipment (S14, SRC05, SRC06) |
| `GET /equipment-models/{modelId}/parameters` | `F:eq.fleet.view` | Family-level observations and values (reference view) |
| `GET /equipment/{equipmentId}/parameter-groups?area=&node=&subId=` (U1-C68) | `F:eq.fleet.view` | Component parameter groups for an isolated area, a part (semantic key) or a sub-mechanism: `[{ code, title, parameters: [effective value, state observed / decided / conflict, observations with references (documentNumber, pdfPage, locator)] }]`; empty without a verified model (SRC06) |

Response item:

```ts
{ code: string; label: string; unit: string | null; use: 'major' | 'technical';
  effective: { value: number | string | null; unit: string | null; condition: string | null;
               basis: 'equipmentOverride' | 'modelValue' | 'singleObservation' | 'unresolvedConflict' | 'none' };
  observations: Array<{ id: Id; value: number | string; unit: string | null; condition: string | null;
                        drawingNumber: string; pdfPage: number; documentId: Id | null; verification: string }>;
  decision: { reason: string; by: Actor; utc: Instant; selectedObservationId: Id | null } | null }
```

`effective.basis = 'none'` with an explanation when the equipment has no verified model. `total-lift-height` always carries the condition "Not overall crane height".

### 4.11 Scene models and protected model assets

| Method and path | Policy | Purpose / acceptance |
| --- | --- | --- |
| `GET /equipment/{equipmentId}/scene` | `F:eq.fleet.view` | Active binding for the viewer: `{ sceneModelVersionId, modelCode, version, assetUrl, manifestUrl, assetSha256, entries: Array<{ nodeKey, partPositionId?, subInstanceId?, source }>, noVisualPositionIds: Id[] }`; or 200 `{ available: false, reason: 'notAvailableStage1' | 'noVerifiedModel' | 'noActiveBinding' | 'modelMismatch' | 'sceneNotValidated' }` (VIS07) |
| `GET /scene-model-versions/{versionId}/asset` | `F:eq.fleet.view` | `model/gltf-binary` GLB; `Cache-Control: private, no-cache`; ETag sha256; 304 on match (FILE01, D-39) |
| `GET /scene-model-versions/{versionId}/manifest` | `F:eq.fleet.view` | Manifest JSON (DATA s10.3) with the same caching |

A version that is `draft` is readable only by Admin (`F:admin.access`) for validation previews.

### 4.12 Admin: catalogue

All `F:admin.access`; POSTs carry Idempotency-Key; every change audited.

| Method and path | Body | Notes |
| --- | --- | --- |
| `POST /admin/catalog/main-mechanisms` | `{ code, name, description?, reason? }` | two-digit string code (U1-C22); 409 `duplicate_code`; 422 `code_unassigned_reserved` for `10`; 422 `validation_failed` for another format or `00` |
| `PUT /admin/catalog/main-mechanisms/{id}` | `{ version, name, description, reason? }` | code immutable; prior values kept in the audit (DATA s3.1 C2a) |
| `POST /admin/catalog/sub-mechanisms` | `{ code, mainDefinitionId, name, description, reason? }` | code = parent main code + one digit, unique across the catalogue; 409 `duplicate_code`; 422 `parent_inactive`; parent immutable afterwards |
| `PUT /admin/catalog/sub-mechanisms/{id}` | `{ version, name, description, reason? }` | 422 `reserved_definition` (use define-reserved); 409 `approved_name_locked` when the name of `061` Spreader or `062` Headblock would change (description editable) |
| `POST /admin/catalog/sub-mechanisms/{id}/define-reserved` | `{ version, name, description, reason }` | only `048`/`063`-style reserved entries |
| `POST /admin/catalog/{main|sub}-mechanisms/{id}/deactivate` and `/activate` | `{ version, reason }` | deactivation keeps history (ADM04) |
| `GET /admin/catalog/import-report` | - | last `import-mechanisms` report (created/updated/unchanged/conflicts) (ADM05) |

### 4.13 Admin: types, models, applicability, templates, equipment, instances, positions

Every `/admin/...` endpoint in s4.13 and s4.14 requires `F:admin.access` (resolves R01 N4); POSTs carry an Idempotency-Key; every change is audited.

| Method and path | Body / purpose | Acceptance |
| --- | --- | --- |
| `GET /equipment-types`, `GET /equipment-models`, `GET /equipment-models/{id}` | read (`F:eq.fleet.view|eq.jobs.view|admin.access`) | S01 |
| `POST /admin/equipment-types`, `PUT /admin/equipment-types/{id}` | `{ code, name, sortOrder }` / `{ version, ... }` | S01 |
| `POST /admin/equipment-models`, `PUT /admin/equipment-models/{id}`, `POST .../{id}/activate|retire` | model family CRUD (no delete) | S01 |
| `GET /equipment-models/{id}/applicability` (`F:eq.fleet.view|admin.access`); `PUT /admin/equipment-models/{id}/applicability` | `{ version, entries: [{ subDefinitionId, state, note, sourceReference }] }` full replacement; increments TemplateRevision; never touches equipment | SRC04 |
| `GET /admin/equipment-models/{id}/position-templates` | list with source references and status | B-08 |
| `POST /admin/equipment-models/{id}/position-templates/generate-from-scene` | `{ sceneModelVersionId }` -> creates `draft` templates for manifest `position` nodes (key, classification, label, provenance, sources); existing keys reported, not overwritten | B-08, T3 |
| `POST /admin/equipment-models/{id}/position-templates`, `PUT .../{templateId}`, `POST .../{templateId}/confirm|deactivate` | edit/confirm templates | T2 |
| `POST /admin/equipment` | `{ code, name?, equipmentTypeId, serialNumber?, manufacturer?, commissionedOn?, initialStatus: 'readyForOps' \| 'isolated', initialStatusReason? }` -> explicit initial status with its first status event in the same transaction (P06; 422 `invalid_status` when omitted/legacy, 422 `reason_required` for Isolated without reason), no model | ADM01, SRC06, AM05 |
| `PUT /admin/equipment/{id}` | `{ version, code, name, serialNumber, manufacturer, commissionedOn }` | 409 `duplicate_code` |
| `POST /admin/equipment/{id}/retire` / `/reactivate` | `{ version, reason }`; 409 `open_jobs_exist` | ADM04 |
| `POST /admin/equipment/{id}/model-association` | `{ version, equipmentModelId | null, note }` -> `verified`/`unassigned` | SRC06 |
| `POST /admin/equipment/{id}/instantiation/preview` | `{ templateRevision }` -> additions (sub instances, positions), unknown-applicability items needing a decision, nothing written | ADM02 |
| `POST /admin/equipment/{id}/instantiation` | `{ templateRevision, includeUnknownSubDefinitionIds: Id[] }` -> creates `draft` instances/positions only | ADM02, P2, P4 |
| `POST /admin/equipment/{id}/positions/confirm` | `{ positionIds: Id[] }` (with each `version`) -> `active` | B-08 |
| `POST /admin/equipment/{id}/mechanism-instances`, `POST .../{instanceId}/deactivate|activate` | equipment-specific additions/removals, audited | S10 |
| `POST /admin/equipment/{id}/positions`; `PUT /admin/equipment/{id}/positions/{positionId}`; `POST .../{positionId}/deactivate|reactivate|delete` | add (U1-C22: `{ name, subInstanceId, semanticKey, kind, uom?, sourceReference? }` -> a `draft` position of this equipment only; 409 `duplicate_semantic_key`; 422 for the s10.2 grammar, a `container.` key or an inactive/reserved definition), rename; edit SemanticKey and the sub instance only while the position is `draft` without references (409 `position_key_frozen` / `ancestors_frozen` once confirmed); edit kind/UOM until history exists (409 `history_exists`); delete only draft without references (DATA s3.4 P2/P3) | P2, P3 |
| `POST /admin/equipment/{id}/positions/{positionId}/baseline-installation` | `{ itemDescription, manufacturer?, modelOrPartNumber?, serialNumber?, quantity, uom, installedOn: DateOnly | null, sourceNote }` (D-36) | HIS04 |
| `POST /admin/parameters/values` | `{ parameterCode, scopeType, scopeId, value, unit, condition, selectedObservationId?, reason, sourceNote? }` -> new current value, prior kept (superseded, IsCurrent = 0); Basis `resolvedConflict` for a conflicting parameter, else `adminEntered` (U1-C22) | ADM06, SRC05 |
| `POST /admin/parameters/definitions` (U1-C22) | `{ label, unit, condition?, use: major|technical, equipmentModelId, mechanismCode?, value, sourceNote, reason? }` -> an Admin-entered ParameterDefinition (Origin `admin`) and its first value in one transaction; 409 `duplicate_code` for an existing label/code; 422 without `sourceNote` | ADM06 |
| `PUT /admin/parameters/definitions/{code}` (U1-C22) | `{ version, label, unit, condition, use, mechanismCode }` - Admin-entered rows only (409 `source_definition_fixed` for drawing-derived rows); prior definition kept in the audit | ADM06 |
| `POST /admin/parameters/observations` | manual observation with source document/page | S14 |

All IDs in bodies are verified to belong to the equipment/model in the route (422 `target_not_in_equipment`) (ADM03).

### 4.14 Admin: scene versions and bindings

| Method and path | Body / purpose | Acceptance |
| --- | --- | --- |
| `GET /admin/scene-models`, `GET /admin/scene-model-versions/{id}` | versions with status and validation report | VIS09 |
| `POST /admin/equipment/{id}/scene-binding/validate` | `{ sceneModelVersionId, mappings: [{ nodeKey, partPositionId?, subInstanceId?, note }], noVisual: [{ partPositionId, note }] }` -> report per DATA s10.5 (proposed exact matches, orphans, changed, unbound, errors); writes a `draft` binding. When the request has no `mappings` and no `noVisual` entries (absent or empty arrays), the server adds defaults (D-537): it carries the current active binding's `adminMapping` entries that pass B4 / B5 on the target version (others listed in `carriedSkipped` as "node -> reason", not errors), keeps its `noVisual` notes for active positions the exact-key step does not bind, and marks the remaining active workbook-list parts whose own key names no position node of the target version as `noVisual`; `changed` then also lists "<node> -> (no visual)" and the report adds `defaultsApplied`, `defaultsFromBindingId`, `carriedMappings`, `carriedNoVisual`, `workbookNoVisual`, `carriedSkipped`, `carriedSkippedCount`. A request with explicit entries gets no defaults. 422 `scene_type_unavailable` for equipment other than QC or RTG; 422 `model_not_verified` unless the equipment has a verified association with the version's family and equipment type (U2-C07, D-398) | VIS05 |
| `POST /admin/equipment/{id}/scene-binding/activate` | `{ bindingId, version }` -> 422 `model_not_verified` if the current verification or family differs, 422 `scene_not_validated` if the version is ineligible, or 409 `binding_orphans_unresolved` while B3/B6 fail. Activation and model-association writes use the same transaction-held equipment lock before replay and validation. A successful activation supersedes the prior active binding atomically. | VIS05 |

Scene versions are registered only by `AdminCli register-scene-version` (no browser upload of model files in stage 1).

### 4.15 Admin: audit and lookups

| Method and path | Policy | Purpose |
| --- | --- | --- |
| `GET /admin/audit?entityType=&entityId=&equipmentId=&action=&from=&to=&limit=&cursor=` | `F:admin.access` | Raw audit entries (before/after JSON) |
| `GET /admin/user-profiles?active=` | `F:admin.access` | Local profiles and roles (read-only; changes come only from central convergence) |

### 4.16 Crane view current state (V2: S07, U1-C19, HIS06)

The three ordered right-panel tabs (Spare part status first/default, Projects/Special, Technical) of the crane view (DATA s18.1, D-122) require `eq.fleet.view`. Each response echoes `{ equipmentId, scope, targetId, tab }` for the race guard (HIS05). The common query takes `scope=equipment|main|sub|part|group&targetId=`. Main, sub and part scopes take an equipment-specific GUID. Group scope takes an approved workbook mechanism, major assembly or subassembly ID for a verified `CICT-J526A-STS` QC. Foreign or invalid targets are refused. Group reads use only the selected crane's recorded positions. Special work in a group matches a part target or committed replacement line in that group. Technical group responses include the recorded component positions. The client searches the current tab's returned records.

`GET /equipment/{id}/hierarchy` includes the optional `workbook` tree for this family, built from the C80 reference (DATA s3.4a). Its leaves carry the equipment's existing `positionId` where recorded and a null ID for workbook reference rows. The workbook group remains a display and current-state scope. Its Open in Jobs link uses equipment scope. Job targets and exact-position history continue to use equipment, main, sub or part IDs.

Current-state endpoints exclude installation events, status changes, corrections, job progress, register history and removed daily EQ work. `special` lists completed special jobs via the allowlisted summary (U1-C23, D-155). The display switch excludes hidden special jobs from these responses and counts (U1-C26). History on a spare card uses the existing per-position route only on request (s4.17, `eq.jobs.view`).

| Method and path | Response (after the echo) |
| --- | --- |
| `GET /equipment/{equipmentId}/current-state/summary?scope=&targetId=` | `{ status: StatusSummary; badges: { specialOpen: number; sparePartsOverdue: number; sparePartsDueSoon: number } }` (`specialOpen` = open, shown jobs; the same count feeds the tree and flat/3D label work badges) |

| `GET /equipment/{equipmentId}/current-state/special?scope=&targetId=` | `{ jobs: CurrentSpecialJob[]; moreCompleted: boolean; counts: { pending: number; current: number; completed: number; cancelled: number }; openInJobs: { equipment: Id; scope: string; target: Id | null } | null }` - DATA s9 scope rule, de-duplicated; U1-C23: `jobs` holds every open job and the 50 most recent completed jobs of the scope (cancelled jobs counted only), newest first by `listedOn` then number desc; `moreCompleted` when older completed jobs exist (they are in the Jobs tab); hidden jobs (U1-C26) are in neither `jobs` nor `counts`. Uses the separate allowlisted DTO below, never `JobSummary` or `ReplacementLineView`, including for reopened jobs. `openInJobs` is null when the caller lacks `eq.jobs.view` (the panel then shows no Open in Jobs link and no job-record links, D-139) |
| `GET /equipment/{equipmentId}/current-state/technical?scope=&targetId=` | `{ identity: {...}; model: {...} | null; attributes: { commissionedOn: DateOnly | null; serialNumber: string | null; manufacturer: string | null } | null; definition: { code: string; name: string; description: string | null } | null; positionCounts: { serialized: number; quantityLot: number } | null; currentInstallations: InstallationView[] | null; sourceReferences: [...]; provenance: {...} | null; parameters: ParameterItem[]; sceneUnavailableReason: string | null }` - fields per scope as DATA s18.1; `ParameterItem` = s4.10 item |
| `GET /equipment/{equipmentId}/current-state/spare-parts?scope=&targetId=` | `{ rows: SparePartRow[]; notMajorSparePart: boolean }` (`notMajorSparePart` true for a part scope whose position is not designated) |

```ts
// Fleet current-state projection; these are the only fields allowed, even with eq.jobs.view.
type CurrentSpecialJob = {
  id: Id; number: string; equipment: { id: Id; code: string; type: string };
  equipmentTypeCode?: string; // U1-C51: shared type scope; equipment above is the requested page context
  target: TargetRef; kind: 'repair' | 'replacement' | 'project'; title: string;
  workStatus: 'pending' | 'current' | 'completed'; plannedOn: DateOnly | null;
  completedOn: DateOnly | null;   // U1-C23: completion business date of a completed job; null for open and reopened jobs
  listedOn: DateOnly;             // U1-C23: sort date = completedOn, or the Asia/Colombo business date of CreatedUtc for an open job
  matchingPositions: { id: Id; displayName: string }[];
};
// No description, completion note, completer, cancellation fields, actors/audit timestamps, events,
// corrections, attachments/evidence, or replacement installation/removal details (completed jobs too).
// Matching positions identify scope membership only; they are not replacement events.
// The prototype represents target/equipment as scalar IDs and matchingPositions as
// matchingLines: [{ positionId }], with the same allowlist and detached value semantics.
type SparePartRow = { equipment: { id: Id; code: string; type: string }; position: { id: Id; semanticKey: string; displayName: string;
  mainCode: string; subCode: string; kind: 'serialized' | 'quantityLot' };
  sparePartType: { code: string; name: string };
  condition: 'original' | 'replaced' | null;  // null = Not recorded
  brand: string | null; modelOrPartNumber: string | null; serialNumber: string | null; itemDescription: string | null;
  replacedOn: DateOnly | null; replacedPartial: boolean;
  expectedLifeMonths: number | null; expectedLifeSource: 'position' | 'type' | null;
  nextPredictedReplacement: DateOnly | null;
  predictionUnavailableReason: 'conditionNotRecorded' | 'commissioningDateUnknown' | 'expectedLifeNotSet' | null;
  flag: 'overdue' | 'dueSoon' | null; remarks: string | null; version: Version; updatedUtc: Instant | null };
```

### 4.17 EQ Jobs tab (S08, S20, S21, S22; revision 7)

Spare parts condition (first and default, U1-C69 / D-218), Projects/Special, EQ status only. Bare `#/eq/jobs` and the Jobs navigation open Spare parts condition. Keep special-work/spare routes and equipment/type/date/search filters under `F:eq.jobs.view`.

- `GET /status-board?type=&q=` returns one current StatusSummary per active equipment; authorized Update action only, no source/mode filters or automatic controls.
- `GET /status-changes?equipmentId=&type=&from=&to=&limit=&cursor=` returns truthful actor/time/status history, retaining labelled legacy events if present.
- Keep `GET /spare-parts` and per-position spare-part/history routes with existing scope/permissions.
- `GET /spare-parts` returns `{ rows, counts: { total, overdue, dueSoon, notRecorded, ok }, truncated, businessDate, dueSoonDays }`. Counts cover all matches for equipment, type, search, condition, lifecycle and component scope before the optional row `flag` filter. `ok` includes recorded conditions without a prediction. Only unfiltered rows are capped at 1,000, with `truncated` true when more rows match. `mainId`, `subId` and `positionId` narrow the register within a supplied `equipmentId`. Exports retain their separate limit.
- Remove `/cmms/daily-jobs`, `/cmms/freshness`, imported-job exports and CMMS Admin endpoints. Obsolete browser links resolve to a retained permitted view; obsolete API routes are absent (404), not hidden functional handlers.

### 4.18 Spare-part register commands (V2: S22)

All `F:eq.work`, Idempotency-Key, body `version` = the register row's version (null when the position has no register row yet). 422 `not_major_spare_part` for an undesignated position; 409 `equipment_retired`; 422 `position_not_active`. Responses return the new `SparePartRow`. Rules: DATA s16.3.

| Method and path | Body |
| --- | --- |
| `POST /equipment/{equipmentId}/spare-parts` (U1-C21) | `{ positionId, sparePartTypeId, expectedLifeMonthsOverride: number | null, condition: 'original' | 'replaced' | 'keep', replacedOn?: DateOnly, itemDescription?, brand?, modelOrPartNumber?, serialNumber?, remarks? }` - EQ Team and Admin add a not-yet-designated active position of this equipment to its register with its first condition in one transaction (DATA s16.3 "Add spare part"); 422 `target_not_in_equipment`, `position_not_active`, `validation_failed` (inactive type, life outside 1..600, missing description, `keep` without an installation), `date_in_future`; 409 `already_major_spare_part`, `position_has_installation_history`, `out_of_order_installation`, `equipment_retired`. Response `SparePartRow`; history source `registerAdd` |
| `POST /equipment/{equipmentId}/positions/{positionId}/spare-part/record-original` | `{ version, itemDescription, brand?, modelOrPartNumber?, serialNumber?, remarks? }` -> 409 `position_has_installation_history` |
| `POST /equipment/{equipmentId}/positions/{positionId}/spare-part/record-replacement` | `{ version, expectedCurrentInstallationId: Id | null, replacedOn: DateOnly, itemDescription, brand?, modelOrPartNumber?, serialNumber?, removedItemKnown: boolean, removedItemDescription?, removedItemSerial?, quantity, uom, remarks?, reason? }` -> 200, or 202 approval request for a date before the D-515 floor (D-528); 409 `installation_changed`, `out_of_order_installation`, `approval_already_pending`; 422 `date_in_future`, `quantity_invalid`, `approval_reason_required` |
| `POST /equipment/{equipmentId}/positions/{positionId}/spare-part/amend` | `{ version, itemDescription?, brand?, modelOrPartNumber?, serialNumber?, reason }` (amends the current installation; no event) |
| `POST /equipment/{equipmentId}/positions/{positionId}/spare-part/remarks` | `{ version, remarks }` |
| `POST /equipment/{equipmentId}/positions/{positionId}/spare-part/void-latest` | `F:eq.work.admin`; `{ version, reason }` -> 409 `later_installation_exists` |

Job completion (s4.8): each line may carry `conditionRemarks: string | null`; for a line at a designated position the response `lines[n].sparePart` contains the written `SparePartRow`. The completion dialog pre-fills the condition form from the same line fields (DATA s16.4, SP02).

### 4.19 Admin: spare parts and EQ settings (V2)

All `F:admin.access`; Idempotency-Key on POST; audited.

| Method and path | Body / purpose | Acceptance |
| --- | --- | --- |
| `GET /admin/spare-part-types`; `POST /admin/spare-part-types`; `PUT /admin/spare-part-types/{id}`; `POST .../{id}/deactivate|activate` | `{ code, name, defaultExpectedLifeMonths | null, sortOrder }` / `{ version, name, defaultExpectedLifeMonths, sortOrder }`; 409 `duplicate_code`; a deactivated (retired) type is refused for new designations and additions, designated positions keep it (U1-C22) | SP01 |
| `PUT /admin/equipment-models/{id}/position-templates/{templateId}/spare-part` | `{ version, sparePartTypeId | null }` (template designation; existing positions unchanged) | SP01 |
| `PUT /admin/equipment/{id}/positions/{positionId}/spare-part` | `{ version, isMajorSparePart, sparePartTypeId | null, expectedLifeMonthsOverride | null }` (history row `designation`). Admin-only type/life changes and undesignation; adding a part with its condition is `POST /equipment/{equipmentId}/spare-parts` (s4.18, `F:eq.work`, U1-C21) | SP01, SP03 |
| `GET /admin/settings/eq`; `PUT /admin/settings/eq` | `{ version, sparePartDueSoonDays, fleetRefreshSeconds }` | SP03 |
| `PUT /admin/equipment/{id}` (s4.13) | `commissionedOn` is the commissioning date used for Original parts | SP03 |

### 4.20 CMMS endpoints removed (S20)

No CMMS Admin/query/command/export/freshness routes, account configuration, scheduling, sync health, equipment/job mapping, unmatched queues or automatic correction controls are registered. S20 is verified by AM02/AM07 with no external requests. Keep original feature enforcement on retained routes; no authorization bypass via old links.

### 4.21 Admin: Access matrix (V2: S19)

| Method and path | Policy | Body / purpose | Acceptance |
| --- | --- | --- | --- |
| `GET /admin/access` | `F:admin.access` | `{ version, policyVersion, roles: [...], features: [...], cells: [{ roleCode, featureKey, state: 'fixedOn' | 'notAllowed' | 'toggle', isOn: boolean, isDefault: boolean, updatedBy: Actor | null, updatedUtc: Instant | null }] }` | ACC02, ACC03 |
| `PUT /admin/access` | `F:admin.access`; Idempotency-Key | `{ version, changes: [{ roleCode, featureKey, isOn }], reason: string | null }` -> applied atomically; 422 `access_cell_not_toggleable` (any fixed or not-allowed cell; nothing applied); 409 `version_conflict` | ACC02, ACC03, ACC04 |
| `GET /admin/access/changes?roleCode=&featureKey=&from=&to=&limit=&cursor=` | `F:admin.access` | change history: actor, time, old -> new, reason | ACC02 |

### 4.22 FAC queries (V2: S24, S25, S28)

```ts
type FacJobSummary = { id: Id; number: string; version: Version;
  discipline: { code: string; name: string }; type: { code: string; name: string; icon: string };
  name: string; frequency: { code: string; label: string } | null; quantity: number; kind: 'recurring' | 'oneTime' | 'continuous';
  pic: { profileId: Id | null; name: string } | null; mode: 'inHouse' | 'outsource' | null;
  state: 'active' | 'closed' | 'deactivated'; status: 'pending' | 'inProgress' | 'onHold' | 'completed';
  flags: Array<'overdue' | 'dueSoon'>; holdReason: string | null;
  currentCycle: { id: Id | null; version: Version | null; basis: 'rolling' | 'period'; periodStart: DateOnly | null; periodEnd: DateOnly | null;
                  dueOn: DateOnly | null; dueBasis: string; noDueReason: string | null; daysOverdue: number | null; dueInDays: number | null;
                  completedQuantity: number; targetQuantity: number; percent: number };
  lastDoneOn: DateOnly | null; jobPicture: { photoId: Id; thumbUrl: string } | null; remarks: string | null;
  origin: 'facImport' | 'user'; sourceRow: number | null; updatedUtc: Instant; statusChangedUtc: Instant | null;
  showOnDashboard: boolean };   // U1-C26: the shared "Show on dashboard" switch (DATA F7)
```

| Method and path | Policy | Purpose / acceptance |
| --- | --- | --- |
| `GET /fac/jobs?view=mywork|all&status=pending,inProgress,onHold,completed&flag=overdue,dueSoon&discipline=&type=&mode=&pic=&frequency=&kind=&state=active|closed|deactivated|all&display=all|shown|hidden&due=1m|3m|6m|12m|range&dueFrom=&dueTo=&dueOverdue=1&q=&sort=&limit=&cursor=` | `F:fac.jobs.view` | FAC Jobs board/list and My work (own PIC first) (FAC10). `pic` = a profile ID or `name-<slug>` of a typed name. Counts per status in `totals` |
| `GET /fac/jobs/{jobId}` | `F:fac.jobs.view|fac.dashboard.view` | `FacJobSummary` + timeline (newest first: updates with photos and undo marks, holds/releases, corrections, master edits) + the 14 most recent previous cycles `{ sequence, periodOrDue, completedOn, onTime: 'onTime' | 'late' | 'missed' | 'noDueDate', lateDays }` and `moreCycles: boolean` (read-only for Management). Resource rule (D-140): a caller with `fac.dashboard.view` but without `fac.jobs.view` may read only an **active** job (the population of the dashboard, s4.25), because this is the detail a dashboard row opens (SOW V2 5.5.7); a closed or deactivated job, or one whose display switch is off (U1-C26, D-159), then returns 404 `not_found` |
| `GET /fac/jobs/{jobId}/cycles?limit=&cursor=` | `F:fac.jobs.view` | all cycles (paged); FAC Jobs tab only (D-140) |
| `GET /fac/lists` | `F:fac.jobs.view|fac.dashboard.view|admin.access` | active disciplines, types, frequencies and the FAC Team users selectable as PIC (display names only) |

### 4.23 FAC commands (V2: S23-S25, S28)

All POSTs carry an Idempotency-Key. Concurrency: job `version` for master/hold commands; `cycleVersion` for progress (DATA s17.5). Responses return the updated `FacJobSummary` (and the update).

| Method and path | Policy | Body | Result / errors |
| --- | --- | --- | --- |
| `POST /fac/jobs` | kind `oneTime`: `F:fac.oneTimeJobs.add` or `F:fac.masterList.manage`; other kinds: `F:fac.masterList.manage` | `{ disciplineCode, typeCode, name, frequencyCode, quantity = 1, kind, picProfileId?, picName?, mode?, lastDoneOn?, remarks?, jobPictureUploadId? }` | 201; 422 `validation_failed`, `kind_frequency_mismatch`; opens cycle 1 (ACC04) |
| `PUT /fac/jobs/{jobId}` | `F:fac.masterList.manage`; or the creator of a one-time job without progress with `F:fac.oneTimeJobs.add` | `{ version, disciplineCode, typeCode, name, frequencyCode, quantity, kind, picProfileId, picName, mode, lastDoneOn, remarks }` | 200; 409 `quantity_below_progress`, `version_conflict`; 422 rules DATA s17.2 F2-F6 (ACC04) |
| `POST /fac/jobs/{jobId}/deactivate` / `reactivate` | `F:fac.masterList.manage` | `{ version, reason }` | never deletes (S23) |
| `POST /fac/jobs/{jobId}/progress` | `F:fac.work` | `{ cycleId: Id | null; cycleVersion: Version | null; periodStart: DateOnly | null; quantity: number | null; allDone: boolean; workDate: DateOnly; note: string | null; photoUploadIds: Id[]; confirmCompletion: boolean; nextDueOn: DateOnly | null }` | 201 update; 409 `job_on_hold`, `job_not_active`, `version_conflict`, `completion_confirmation_required`, `cycle_already_completed`; 422 `quantity_exceeds_remaining`, `quantity_invalid`, `date_in_future`, `date_outside_cycle`, `date_before_previous_completion`, `next_due_required`, `too_many_photos`, `upload_invalid` (FAC05-FAC07, FAC09) |
| `POST /fac/jobs/{jobId}/done-today` | `F:fac.work` | `{ periodStart: DateOnly; cycleVersion: Version | null; note?: string; photoUploadIds?: Id[] }` (Daily jobs only; 422 `validation_failed` otherwise) | 201; 409 `cycle_already_completed` on a repeat tap (FAC05) |
| `POST /fac/jobs/{jobId}/done-this-week` | `F:fac.work` | same (Weekly jobs only) | same |
| `POST /fac/jobs/{jobId}/hold` / `release` | `F:fac.work` | `{ version, reason }` / `{ version }` | 422 `reason_required` (FAC08) |
| `POST /fac/progress-updates/{updateId}/undo` | `F:fac.work` (author only) | `{ reason: string | null }` | 403 `not_update_author`; 409 `undo_window_passed`, `not_latest_update`, `later_progress_exists` (FAC07) |
| `POST /fac/jobs/{jobId}/job-picture` | `F:fac.work` or `F:fac.masterList.manage` | `{ version, photoUploadId }` | replaces the active picture (FAC09) |
| `PUT /fac/jobs/{jobId}/display` (U1-C26) | `F:fac.work` (FAC Team and Admin; EQ Team and Management 403 `forbidden_role`) | `{ version, showOnDashboard: boolean, reason: string | null }` (reason <= 500) | 200 `FacJobSummary`. Any FAC job of any kind (recurring, one-time, continuous) and state; an unchanged value writes nothing; 409 `version_conflict`; 422 `validation_failed`. Changes no master field, cycle, progress or photo; timeline entry, `AuditEntry` `fac.job.display`, FacDataVersion + 1 (DATA F7) |

### 4.24 FAC photos (V2: S26)

| Method and path | Policy | Purpose / acceptance |
| --- | --- | --- |
| `POST /fac/photo-uploads` | `F:fac.work|fac.masterList.manage|fac.oneTimeJobs.add`; Idempotency-Key; `multipart/form-data` (`file`) | Stage one photo: `{ uploadId, expiresUtc, width, height, bytes }`; 413 `file_too_large` (> 10 MiB); 415 `unsupported_media_type` (extension and signature must both be JPEG or PNG); 422 `validation_failed` (undecodable, > 50 MP, unsafe filename) (FAC09). The phone UI uses `<input type="file" accept="image/jpeg,image/png" capture="environment">` |
| `GET /fac/photos/{photoId}/content?size=full|thumb` | `F:fac.dashboard.view|fac.jobs.view`; removed photos `F:fac.work.admin`; with `fac.dashboard.view` alone only photos of active jobs shown on the dashboard (D-140, D-159) | Streams the re-encoded image; `private, no-cache`, sha256 ETag, `nosniff`; unknown/guessed/removed IDs 404 `not_found` (FAC09, FDB06) |
| `POST /fac/photos/{photoId}/remove` | `F:fac.work` (uploader, same business day) or `F:fac.work.admin` (any, reason required) | `{ reason: string | null }`; marks removed; content retained (FAC09) |

### 4.25 FAC Dashboard (V2: S27)

| Method and path | Policy | Purpose / acceptance |
| --- | --- | --- |
| `GET /fac/dashboard?discipline=&type=&mode=&pic=&focus=overdue|dueSoon|inProgress|completed|onHold` | `F:fac.dashboard.view` | One summary call for the 60-second poll (DATA s18.4). Population: jobs whose display switch is on (U1-C26). `ETag` + `If-None-Match` -> 304 (D-120). TV mode and the phone layout use the same call. There is no anonymous or token-in-URL variant (FDB05) |

Response:

```ts
{ generatedUtc: Instant; businessDate: DateOnly; dataVersion: number;
  filters: { discipline: string | null; type: string | null; mode: string | null; pic: string | null; focus: string | null };
  settings: { refreshSeconds: number; scrollPixelsPerSecond: number; reducedMotionPageSeconds: 8; dueSoonDays: number };
  kpis: { totalActive: number; completedThisCycle: number; inProgress: number; onHold: number; overdue: number; dueSoon: number;
          onTimePercent30d: number | null; onTimeBasis: { onTime: number; total: number }; todaysChecks: { done: number; total: number } };
  lanes: Array<{ discipline: { code: string; name: string }; completionPercent: number | null; counts: { active: number; completed: number };
                 rows: Array<{ group: 'overdue' | 'onHold' | 'inProgress' | 'dueSoon' | 'pending' | 'completedRecently' | 'upToDate';   // upToDate: U1-C24
                               job: Pick<FacJobSummary, 'id' | 'number' | 'type' | 'name' | 'frequency' | 'pic' | 'mode' | 'status' | 'flags' | 'holdReason' | 'jobPicture' | 'statusChangedUtc'>;
                               progress: { completed: number; target: number; percent: number };
                               due: { label: 'dueInDays' | 'overdueDays' | 'dueToday' | 'dueThisWeek' | 'none'; days: number | null; dueOn: DateOnly | null } }> }>;
  ticker: Array<{ utc: Instant; who: string; job: { id: Id; name: string }; kind: 'progress' | 'completed' | 'hold' | 'release'; quantity: number | null }>;
  latestProof: Array<{ photoId: Id; thumbUrl: string; job: { id: Id; name: string }; workDate: DateOnly; who: string }>;
  dueLoad: { excludes: 'dailyAndWeeklyChecks'; weeks: Array<{ weekStart: DateOnly; byDiscipline: Record<string, number> }> };
  completionTrend: { excludes: 'dailyAndWeeklyChecks'; includesCurrentWeekToDate: true;
    weeks: Array<{ weekStart: DateOnly; weekEnd: DateOnly; byDiscipline: Record<string, number> }> } } // U1-C57; DATA s18.4
```

The `discipline`, `type`, `mode` and `pic` predicates apply to both `onTimeBasis` counts and every other block (DATA s18.4). With no eligible completed cycle, `onTimePercent30d` is null and `onTimeBasis` is `{ onTime: 0, total: 0 }`; the UI shows no percentage. Matching completed rolling cycles remain eligible if their job has since closed or deactivated. `focus` narrows lane rows only.

Rows are in display order (group order, then the in-group sort of DATA s18.4). U1-C24: every active, shown job of a lane is a row; jobs completed more than 7 days ago that are not yet due soon or overdue are the last group, `upToDate` ("Done, up to date" with `due.dueOn` = the next due date, or `due.label` `none`); `focus=completed` includes them. The client keeps its scroll position and only patches changed rows on refresh (FDB04); on failure it keeps the last data with "Updated hh:mm" and a warning.

### 4.26 Admin: FAC (V2: S23-S25)

All `F:admin.access` unless stated; Idempotency-Key on POST; audited.

| Method and path | Body / purpose | Acceptance |
| --- | --- | --- |
| `POST /admin/fac/import/uploads` | `multipart/form-data` (`file`: JSON, <= 2 MiB) -> `{ uploadId, sha256 }` (staging, 24 h) | FAC01 |
| `POST /admin/fac/import/preview` | `{ source: 'bundled' | { uploadId } }` -> `{ previewHash, sourceSha256, sheetSha256, counts, locked: boolean, rows: [{ sourceRow, splitIndex, action, savedForm, openingState, issues: string[] }], knownSourceIssues }`; writes nothing | FAC01, FAC02 |
| `POST /admin/fac/import/confirm` | `{ source, previewHash, resolutions: [{ sourceRow, splitIndex, resolution: 'keepAdmin' | 'takeSource' }] }` -> batch report; 409 `import_preview_stale`, `import_locked_by_progress` | FAC01 |
| `GET /admin/fac/import/batches` | confirmed batches | FAC01 |
| `GET/POST/PUT /admin/fac/disciplines`, `/admin/fac/types`, `/admin/fac/frequencies` (+ `/{id}/deactivate|activate`) | list maintenance; codes immutable; frequency interval changes apply to cycles opened afterwards | S24 |
| `GET /admin/fac/settings`; `PUT /admin/fac/settings` | `{ version, dueSoonDays, dashboardRefreshSeconds, dashboardScrollPixelsPerSecond }` | FAC04, FDB04 |
| `POST /admin/fac/cycles/{cycleId}/corrections` | `F:fac.work.admin`. Body is `{ version, reason, cycle?: { completedOn?, targetQuantity?, dueOn?, reopen?: boolean, complete?: boolean, nextDueOn? }, updates?: [{ updateId, quantity?, workDate?, void?: boolean }] }`. Dates outside the recorded daily/weekly period return 422 `date_outside_cycle`. Completing a running-hours cycle requires `cycle.nextDueOn` strictly after the latest effective work date. See DATA s17.10 for the correction audit. | FAC07 |
| `POST /admin/fac/jobs/{jobId}/due-date` | `F:fac.work.admin`; `{ version, dueOn, reason }` (Admin-entered due date for the current cycle) | FAC04 |

### 4.27 Excel exports (V2: S29)

All need `F:export.excel` **plus** the list's view feature (DATA s14.4, s19). Each takes exactly the filter parameters of its list endpoint; unknown parameters 400. Response `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Content-Disposition: attachment; filename="<list>-<yyyymmdd-hhmm>.xlsx"`, `Cache-Control: no-store`; 422 `export_too_large` above 10 000 rows (spare parts: 25 000, D-517); audited.

| Method and path | View feature | Columns |
| --- | --- | --- |
| `GET /exports/fac-jobs.xlsx?<s4.22 filters>` | `fac.jobs.view` | DATA s19 FAC jobs. The export belongs to the FAC Jobs tab (SOW V2 5.6); the dashboard has no export (SOW V2 5.5), so `fac.dashboard.view` alone does not allow it (D-140) |
| `GET /exports/eq-special-jobs.xlsx?<s4.7 filters>` | `eq.jobs.view` | DATA s19 EQ special jobs |

| `GET /exports/spare-parts.xlsx?<s4.17 spare-part filters>` | `eq.jobs.view` | DATA s19 spare-part register |

A user whose matrix hides a tab gets 403 `feature_disabled` on that tab's export, so an export never contains rows from a tab the user cannot view (FAC12, ACC02).

## 5 Internal provisioning endpoint

`PUT /eq-maintenance/internal/provisioning/users/{subjectId}` - policy `ProvisioningCredential`; enabled only when `EqProvisioning:Enabled = true` with a runtime credential of at least 32 characters (otherwise the route is not mapped and returns 404, which Identity's connector classifies as `NotSupported`). Not routed by the Portal browser proxy and exempt from browser CSRF because no session is accepted on it.

Request (exactly the body Identity's `HttpAppConvergenceConnector` sends):

```ts
{ subjectId: Id; expectedLocalUserId: Id | null; desiredRevision: number; desiredStateHash: string;  // 64 lowercase hex
  userName: string; displayName: string; email: string | null;
  appRoleCodes: Array<'eq-maintenance:admin' | 'eq-maintenance:management' | 'eq-maintenance:eq-team' | 'eq-maintenance:fac-team'>;   // V2: four codes
  active: boolean; attributes: Record<string, string> | null }
```

Response 200: `{ outcome: 'created' | 'updated' | 'unchanged', subjectId, localUserId, appliedRevision, appliedStateHash, userName, displayName, email, appRoleCodes, active }` (echo must match, or Identity marks the projection InvalidResponse). Errors: 400 `subject_mismatch` / `invalid_provisioning_request`; 401 missing/invalid credential; 409 `local_user_missing`, `local_user_mismatch`, `stale_revision`, `revision_hash_conflict`, `revision_state_conflict`, `username_conflict`. Rules: DATA s7. EQ declares no provisioning attributes (`ProvisionAttributes = []`).

## 6 Health

| Path | Auth | Response |
| --- | --- | --- |
| `GET /eq-maintenance/health/live` | anonymous | `{ status: 'Healthy' }` (process up) |
| `GET /eq-maintenance/health/ready` | anonymous | `{ status, database: 'Healthy' | 'Unavailable', storage: 'Healthy' | 'Unavailable' }`, 503 when not ready; no versions, paths or counts |

A health response is never acceptance evidence on its own (Master control).

## 7 Endpoint-to-acceptance map

| Area | Endpoints | Cases |
| --- | --- | --- |
| Session/auth | 4.1, section 2, 5 | AUTH01-AUTH06, OPS04 |
| Fleet/status | 4.2, 4.3 | OPS01, JOB02, JOB13, ADM01 |
| Hierarchy/catalogue | 4.4, 4.5, 4.12 | SRC01-SRC03, ADM03, ADM04, VIS03 |
| History | 4.4, 4.6 | HIS01-HIS05, JOB03 |
| Jobs | 4.7, 4.8 | JOB01, JOB03-JOB12, AUTH03 |
| Files | 4.9 | FILE01-FILE05 |
| Parameters | 4.10, 4.13 | SRC05, SRC06, ADM06 |
| Scene | 4.11, 4.14 | VIS05, VIS07, VIS08, VIS09 |
| Admin config | 4.13 | ADM01, ADM02, ADM04, ADM05, SRC04 |
| (V2) Session, sections, Access matrix | 4.1, 2, 4.21 | ACC01, ACC02, ACC03, ACC04, ACC05 |
| (V2) Crane view current state | 4.16 | HIS06, SP04, VIS03 (U1-C23, U1-C26) |
| (U1 round 6) Display switch | 4.8 `PUT /jobs/{jobId}/display`, 4.23 `PUT /fac/jobs/{jobId}/display` | ACC03, AUTH03, FDB01, HIS06 (U1-C26) |
| (V2) EQ Jobs tab: daily jobs, status, spare parts | 4.3, 4.17, 4.18 | ZM05, ZM06, ZM07, SP01, SP02, SP03, SP04, JOB02 |
| (V2) Admin spare parts | 4.19 | SP01, SP03 |
| Revision 7 removal/manual status | 4.2, 4.3, 4.16, 4.17, 4.20 | AM02-AM10, JOB02, JOB13 |
| (V2) FAC jobs, commands, photos | 4.22, 4.23, 4.24 | FAC03, FAC04, FAC05, FAC06, FAC07, FAC08, FAC09, FAC10, FAC11, ACC04 |
| (V2) FAC Dashboard | 4.25 | FDB01, FDB02, FDB03, FDB04, FDB05, FDB06 |
| (V2) Admin FAC | 4.26 | FAC01, FAC02, FAC07 |
| (V2) Exports | 4.27 | FAC12 |


## U1-C50 special-job progress addendum (24 October 2026)

The new progress command is implemented only in the synthetic prototype (`EQ.api.updateJobProgress`) at U1; the HTTP contract above guides later application phases. No production endpoint or database migration is claimed. Update progress uses the existing completion form at 100%, showing completion date/note and replacement positions/items/quantities/dates in that same dialog. Successful updates return the latest progress summary; history records who, when, work date, percentage, previous percentage and note. Audit records before/after values.

The command requires the live `eq.work` policy, even for a cached replay; Management and FAC Team are refused. All detailed reads continue to require `eq.jobs.view`. Existing CurrentSpecial DTOs do not acquire progress fields, history or notes. RowVersion conflicts preserve the other user's save. A decreased estimate appends a new dated note; completion and committed installation history remain protected. Existing Complete entry points also record 100% and keep completion notes in their timeline; completion cannot precede recorded progress or a replacement line date. Reopened replacements may complete with their existing committed lines, with no duplicate installation.

## U1-C51 projects and type-wide special jobs (24 October 2026)

The user confirmed one shared progress/completion record and automatic inclusion of later equipment. A type-wide job stores one identity with EquipmentTypeCode and no single equipment owner. JobSummary, Jobs filters/counts/search and export each return it once, including when filtering by any current member. Single-equipment jobs keep their existing scope. EQ type filters the create form's Equipment options, including All [type] equipment. Project supports optional replacement lines; Replacement still requires at least one committed or new line and Repair forbids lines.

A type-wide scope matches active equipment of that type at read/command time. Adding equipment makes existing open and completed shared records visible immediately, with the same progress/completion; it creates no job copy, progress event or installation. Retired equipment is excluded from the live type scope. Open shared work prevents member retirement. Equipment scope is immutable after creation. Shared edits, Show, cancellation, completion and Admin reopening affect the one record on every current member page; creator/role limits and version checks remain.

GET /equipment/{id}/current-state/special projects the same job ID with the requested equipment context and an optional equipmentTypeCode. It remains a detached current-state allowlist: no progress notes, events, corrections, completion notes or installation detail. Type-wide work appears at equipment level, plus relevant component scopes only when actual replacement lines exist there. Matching positions are limited to the requested equipment. EQ Jobs detail can link all current members and retains the authorized full shared record.

For completion, each replacement position identifies its actual equipment. Validate every line against the selected type and target, then commit all lines/installations/spare-register changes together or none. Shared completion never creates installations for other members or equipment added later, and never changes operational statuses. Related-status commands accept the shared job only for a relevant member. The prototype accepts `equipmentId: 'all'` as its form selector, or null with equipmentTypeCode; its single-equipment form also sends the chosen type as a validation filter. HTTP callers choose exactly one scope as above. This is a synthetic U1 prototype/contract extension; production endpoints, persistence, uploads and migration remain later work.

## P06 implementation notes (22 November 2026)

Implemented in `src/Cict.EqMaintenance.Api/Endpoints/AdminEndpoints.cs` (D-272..D-284). Every `/admin/*` route requires `F:admin.access`; reads `GET /catalog/mechanisms`, `/equipment-types`, `/equipment-models`, `/equipment-models/{id}` use `F:eq.fleet.view|eq.jobs.view|admin.access`; `/equipment-models/{id}/applicability` uses `F:eq.fleet.view|admin.access`; `/equipment-models/{id}/parameters` uses `F:eq.fleet.view`. Bodies are read strictly (400 `unknown_property` / `malformed_request`, 415 for non-JSON); unknown query parameters give 400 `unknown_parameter`. POST commands and `PUT /admin/access` require `Idempotency-Key` (replay with `Idempotent-Replayed: true`, 422 `idempotency_key_reused`); other PUTs carry `version` (409 `version_conflict` with `current`).

Differences from the rows above, all additive or clarifying:
- `POST /admin/equipment` requires `initialStatus` (row updated above). `POST /admin/equipment/{id}/reactivate` takes `{ version, reason, status, statusReason? }` and writes a manual status event in the same transaction.
- Template confirmation is bulk: `POST /admin/equipment-models/{id}/position-templates/confirm` `{ templateIds }` (all or nothing; 422 `definition_not_applicable` lists templates whose sub is not applicable). Per-template `.../{templateId}/deactivate` `{ version, reason }`.
- `POST /admin/equipment-models/{id}/activate|retire` `{ version, reason }`; activation needs confirmed templates on applicable subs (422 `template_not_reviewed`). Model association needs an active model of the same type (422 `model_not_active`, `target_not_in_equipment`).
- `POST /admin/equipment/{id}/instantiation/preview` writes nothing and needs no Idempotency-Key; `.../instantiation` refuses a stale `templateRevision` with 409 `version_conflict` and the fresh plan.
- `POST /admin/equipment/{id}/positions/confirm` takes `{ positionIds }`; positions of another equipment give 422 `target_not_in_equipment`.
- Added reads: `GET /admin/equipment?type=&lifecycle=&q=`, `GET /admin/equipment/{id}`, `GET /admin/equipment/{id}/structure`, `GET /admin/equipment/{id}/scene-binding`, `GET /admin/scene-models`.
- Not yet implemented: `POST /admin/parameters/definitions`, `PUT /admin/parameters/definitions/{code}`, `POST /admin/parameters/observations`, `POST /admin/equipment/{id}/positions/{positionId}/baseline-installation` (P07 register work), `GET /equipment/{id}/parameters` (P09/P10 consumers).

## P07 implementation notes (22 November 2026)

Implemented in `src/Cict.EqMaintenance.Api/Endpoints/WorkEndpoints.cs` with the services in `src/Cict.EqMaintenance.Infrastructure/Work/` (D-285..D-295). Policies: work reads `F:eq.jobs.view`; job, status and register commands `F:eq.work`; reopen, corrections and register void `F:eq.work.admin`; identity reads `GET /equipment` `F:eq.fleet.view|eq.jobs.view`, `GET /catalog/selectable` `F:eq.fleet.view|eq.jobs.view|admin.access`, `GET /spare-part-types` `F:eq.jobs.view|admin.access`. Bodies are read strictly and unknown query parameters give 400. Every POST needs `Idempotency-Key`; job, status and register commands take the aggregate lock (UPDLOCK, HOLDLOCK) inside the transaction before the idempotency re-check, so a same-key request that waited replays (`Idempotent-Replayed: true`) instead of failing the version check. A version conflict detected only at save time (two editors) also returns 409 `version_conflict` with `current`.

Implemented routes: s4.3 `POST /equipment/{id}/status`, `GET /equipment/{id}/status-history`; s4.4 `GET /equipment/{id}/positions/{positionId}/installations`; s4.5 `GET /catalog/selectable`; s4.7 `GET /jobs`, `GET /jobs/board-counts`, `GET /jobs/{id}`; s4.8 every job command (create, edit, start, return-to-pending, progress, complete, cancel, reopen, display, corrections); s4.17 `GET /status-board`, `GET /status-changes`, `GET /spare-parts`, `GET /equipment/{id}/positions/{positionId}/spare-part/history`; s4.18 every register command. Added read: `GET /equipment?type=&lifecycle=active|retired|all&q=` (identity, type, lifecycle, model code, commissioning date and current status for the EQ tabs' selectors; no work records).

Clarifications, all additive:
- `GET /jobs`: `cursor` is an opaque offset token; `sort` accepts only `updated_desc`; `limit` 1..200. `JobSummary` adds `createdOn` (Colombo business date of `createdUtc`), `reopenCount`, `committedLineCount`. `completedOn` is set only while the job is completed; the detail's `completion` object keeps the previous completion fields of a reopened job (`previouslyCompleted: true`). The detail adds `members` (current active equipment of a type-wide job) and `lines[n].sparePart` (current register row of a designated position).
- Status: a missing `expectedCurrentStatusChangeId` gives 400 `version_required`; a related job outside the equipment's scope or cancelled gives 422 `validation_failed` with `errors.relatedJobId`; 201 returns `{ status, event }`. `StatusSummary` and status events add `durationSeconds` (from the recorded manual event only) and events add `endedUtc`, `current`, `legacy` (always false for values this app writes).
- Progress: refusals of completed or cancelled jobs use 409 `job_not_editable`; the work date may not precede the latest progress date nor, after a reopen, the previous completion date. Completion: `completedOn` may not precede the latest recorded progress date (422 `validation_failed`).
- Corrections return `{ job, correction: { id, number, reason, items } }`. On a reopened (uncompleted) job only `lineAmendments` and `voidLines` are accepted (409 `job_not_completed` otherwise). A completed Replacement job keeps at least one committed line unless the same correction changes its kind.
- Register: `version` is null only when the position has no register row. Add/Record Original take the quantity 1 ea or the position's known nominal; a lot position with unknown nominal is refused (422 `validation_failed`, field `quantity`) instead of inventing a quantity. `void-latest` voids only a register entry (`baselineRecorded` / `conditionReplacement`); when the latest event belongs to a special job the answer is 409 `later_installation_exists` (correct that job instead).
- All instants are serialized as ISO 8601 UTC with `Z` (D-286).
- Not in P07: `GET /equipment/{id}/history` (scoped history, P08), job attachments and evidence (P08), crane current-state routes s4.16 (P09/P10), exports s4.27, `POST /admin/equipment/{id}/positions/{positionId}/baseline-installation` (deferred, D-295).


## P08 implementation notes (22 November 2026)

Implemented in `src/Cict.EqMaintenance.Api/Endpoints/FileEndpoints.cs` and the history route in `WorkEndpoints.cs` (D-302..D-311):
- s4.6 `GET /equipment/{id}/history` (`F:eq.jobs.view`): query `scope` (default `equipment`), `targetId`, `includeCancelled`, `from`, `to`, `kind`, `limit` (1..200, default 50, completed section), `cursor` (opaque offset). Response adds `equipment`, `target { level, breadcrumb, isMajorSparePart, positionState }`, `filters`, `counts { openJobs, completedJobs, installationEvents }`, `position` (part scope: the s4.4 installations view), `status` (equipment scope), and per job `matchingLines`, `supersededLines` (voided lines in scope), `progress`, `corrections`, `attachments`. An unknown or foreign target is 422 `target_not_in_equipment`; an unknown equipment 404.
- s4.9 `POST /jobs/{id}/attachments` (`F:eq.work`; multipart `file`, `caption?`, `replacementLineId?`; Idempotency-Key): 201 attachment view; 400 `idempotency_key_required`, `unknown_property`, `malformed_request`; 404 job; 409 `job_cancelled`; 413 `file_too_large`; 415 `unsupported_media_type` (extension, declared type or signature); 422 `upload_invalid` (empty file, a name with a directory part, `..`, control/reserved characters or a reserved device name), `target_not_in_equipment` (line of another job); 503 `storage_unavailable`. Allowed on completed jobs. `POST /jobs/{id}/attachments/{attachmentId}/remove` `{ reason }` (required): uploader while uncompleted or Admin; 403 `not_attachment_uploader`; 409 `job_completed`, `attachment_removed`.
- `GET /documents/{id}` (`F:eq.fleet.view|eq.jobs.view`, then per kind; unreadable = 404) returns `{ id, kind, title, drawingNumber, fileName, contentType, byteLength, sha256, pageCount, state, createdUtc, contentAvailable, inline, job, attachment, links { models, templateLinks, sceneNodeLinks, observationLinks, pages } }`. `GET /documents/{id}/content?disposition=inline|attachment`: range requests (206), strong ETag sha256, `Cache-Control: private, no-store`, content CSP; 404 `file_unavailable` when the stored file is missing.
- `GET /equipment-models/{id}/documents` (`F:eq.fleet.view`): `{ modelId, modelCode, items: [{ id, kind, drawingNumber, title, fileName, contentType, byteLength, pageCount, referencedPages, references }] }`. Added `GET /equipment/{id}/documents?positionId=` (`F:eq.fleet.view`): `{ available, reason: 'noVerifiedModel' | null, family, position: [{ ..., pages, notes }] }`; a position of another equipment is 422 `target_not_in_equipment`.
- `JobSummary.attachmentCount` counts active attachments; the job detail `attachments` lists every attachment (removed ones with `removal`).
- Session `settings.maxEvidenceBytes` follows `EqStorage:MaxEvidenceBytes`.

## P08B implementation notes (22 November 2026)

- Sections 4.22-4.24 and 4.26-4.27 are implemented in `FacEndpoints`, with real Access-matrix policies and per-resource rules. FAC Dashboard queries/rendering in 4.25 remain P09. No CMMS request or EQ status mutation is made by FAC.
- FAC summaries additionally return `openingLastDoneOn` and `canEditLastDoneOn` for master edits. `lastDoneOn` remains calculated after completion. `currentCycle.progressQuantity` / `progressTargetQuantity` are the open cycle's actual progress used by the update form; `completedQuantity` / `targetQuantity` retain the contracted display of the last completed cycle while a rolling job is up to date. Closed jobs show their completed cycle in previous cycles.
- An already-full opening cycle (e.g. imported row 14) is completed by `allDone: true, confirmCompletion: true` with a zero-quantity confirmation entry. Its existing quantity is not counted twice. Ordinary progress still requires at least one unit.
- Import confirm takes the `fac-import` exclusive transaction lock before the idempotency recheck; job commands take it shared before their aggregate lock. Preview hashes include current job/list versions. Same-key double confirmation replays; stale previews are refused; same-source reruns and `keepAdmin` preserve current Admin master/cycle/hold values. Revised-source conflicts remain explicit and unresolved rows are skipped. Invalid source fields prevent confirmation.
- Admin may upload a revised schema-1 FAC JSON (2 MiB) in the import page. Source and workbook checksums are recorded separately. Blank source quantities import as 1; blank PIC/mode/dates remain blank.
- Added `GET /exports/eq-status.xlsx?type=&q=` under `export.excel` plus `eq.jobs.view`, matching the manual status board filters. Export links now exist on FAC Jobs and all three retained EQ work lists. All exports are typed XLSX, audited, limited to 10,000 filtered rows, no-store, and never interpret user text as formulas.
- Windows/IIS photo processing uses System.Drawing.Common (D-313). Non-Windows photo upload fails explicitly with 503. The original pixels are re-encoded to JPEG without metadata, with EXIF orientation applied, long edge 1920 px and thumbnail 320 px; content remains behind the FAC file policy.

## P09 implementation notes (22 November 2026)

- Implemented in `DashboardEndpoints` with `FleetRead` and `FacDashboardRead` (Infrastructure `ReadModels/`): `GET /fleet` (s4.2), `GET /equipment/{id}`, `/equipment/{id}/hierarchy`, `/equipment/{id}/current-state/{summary|spare-parts|special|technical}?scope=&targetId=` (s4.16, `F:eq.fleet.view`) and `GET /fac/dashboard` (s4.25, `F:fac.dashboard.view`). Unknown query parameters are 400 `unknown_parameter`; unknown status filters 422 `invalid_status`.
- `GET /fleet` adds `lifecycle=active|retired|all` (default active) and `flag=overdue`; totals are the type/search-scoped active population and are not narrowed by `status`/`flag` (D-325). It returns no ETag in P09 (D-332).
- Current-state responses echo `equipmentId`, `scope`, `targetId` and `tab`; `special` returns open jobs plus at most 50 completed summaries (`moreCompleted`) and `openInJobs` only with `eq.jobs.view`; spare rows are reduced to an allowlist without actors/revisions (D-326).
- `GET /fac/dashboard` filters `discipline`, `type`, `mode` (`inHouse|outsource|none`), `pic`, `q` and `focus` (`overdue|dueSoon|inProgress|completed|onHold`, lanes only). ETag/304 per D-328.

## P10 implementation notes (22 November 2026)

Section 4.11 is implemented (D-333..D-341):
- `GET /equipment/{equipmentId}/scene` (`F:eq.fleet.view`): unavailable shape `{ equipmentId, available: false, reason: 'notAvailableStage1' | 'noVerifiedModel' | 'noActiveBinding' | 'modelMismatch' | 'sceneNotValidated', message }`; available shape `{ equipmentId, available: true, bindingId, bindingActivatedUtc, sceneModelVersionId, modelCode, version, revision, versionStatus, assetUrl, manifestUrl, assetSha256, assetBytes, manifestSha256, entries: [{ nodeKey, partPositionId, subInstanceId, source }], noVisualPositionIds, issues: { assetsPromoted, unboundActivePositionIds, inactiveBoundPositionIds, newerVersion: { id, version } | null } }`. Unknown equipment 404. QC and RTG require a verified same-family association and an active binding to a validated or active version. ES returns `notAvailableStage1`.
- `GET /scene-model-versions/{versionId}/asset` and `/manifest` (`F:eq.fleet.view`): bytes from protected storage only; `Cache-Control: private, no-cache`, strong ETag `"<sha256>"`, `Vary: Cookie`, 304 on `If-None-Match`, `Content-Disposition: inline`. Unknown or draft version 404 `not_found`; not promoted, missing or damaged stored file 404 `file_unavailable` (no path).
- The SPA document CSP is `connect-src 'self' blob:` (D-336).

## Repair-U2 EQ Jobs Technical data (23 November 2026)

### 4.13a Model-family specification register

| Endpoint | Feature | Result |
| --- | --- | --- |
| `GET /api/v1/eq/technical-data[?model=<uuid>]` | `eq.jobs.view` | 200 with available model families, selected model, component groups and parameter items. Items contain effective value, original observations and sources, current recorded/decided value and previous values with actor, reason, source and timestamps. |
| `POST /api/v1/eq/technical-data/values` | `eq.jobs.view` and `eq.work` | 201 `{ id, parameterCode, superseded, item }`: the new value ID, the parameter code, the ID of the value it superseded (null for the first) and the refreshed parameter item. Standard command Origin/CSRF, `Idempotency-Key` and audit (`parameter.record`) behaviour applies. |

The POST body carries `modelId`, `parameterCode`, `value` (a string in the defined unit, max 100 characters), `reason`, optional `sourceNote` (max 300), and `expectedCurrentValueId` (null for the first recorded value). A changed current value returns 409 `version_conflict`. Source observations that differ in value or unit, or state two different non-blank conditions for the same value and unit, return 409 `source_conflict` (D-369 narrowed by D-380: observations with equal value and unit agree when their conditions are the same or one is blank; `conflict` in the GET items follows the same rule); the Admin decision (`POST /admin/parameters/values`, `admin.access`) owns formal decisions, reachable from Admin > Specifications and, for Admin, from the "Resolve..." / "Revise decision" action in EQ Jobs > Technical data (Repair-U2c F5). An out-of-family parameter returns 422 `parameter_not_in_model`; an unknown parameter code 404 `not_found`; an unknown model family or invalid fields (missing value/reason, non-numeric value for a numeric definition, over-long text) 422 `validation_failed` with field errors. Management and FAC Team (no `eq.work`) receive 403. A writer's successful change preserves all original observations and prior values.

## Repair-U2c changes (24 November 2026)

- **Source-conflict rule (D-369, user decision U2 Q1, superseding the stricter D-363 rule; narrowed by D-380, user decision of 24 November 2026).** One rule for `GET /equipment-models/{id}/parameters` (Admin > Specifications), `GET /eq/technical-data`, `POST /eq/technical-data/values`, `POST /admin/parameters/values` (basis `resolvedConflict` vs `adminEntered`) and the crane Technical panel (`GET /equipment/{id}/current-state/technical`): observations are a conflict when their value (numbers compared to four decimals) or unit differs, or when equal value and unit carry two different non-blank conditions (compared as recorded, trimmed). Equal value and unit agree when the conditions are the same or one (or both) is blank; the effective value is then shown with the stated condition. Shapes, codes and permissions are unchanged; for the J526A reference data `hoist-speed-65t`, `hoist-speed-empty` and `boom-hoisting-time` (one blank condition each) are no longer conflicts, and the reference conflicts are `gantry-speed`, `mh-service-crane-capacity` and `trolley-motor-power` (no reference parameter has two different non-blank conditions; Repair-U2d).
- **`GET /admin/equipment` and `GET /admin/equipment/{id}` add `openJobs: number`** (Repair-U2c F6, U1 register column "Open jobs"): pending or current, not cancelled special jobs of the equipment plus shared type-wide jobs of its type while it is active; the same set that blocks retirement. No other change; `admin.access` as before.
- **No new endpoint or permission.** The Admin "Resolve..." action in EQ Jobs > Technical data and the register's inline "Associate model..." / "Retire" call the existing Admin commands (`POST /admin/parameters/values`, `POST /admin/equipment/{id}/model-association`, `POST /admin/equipment/{id}/retire`) with their existing validation, version checks and audit.
