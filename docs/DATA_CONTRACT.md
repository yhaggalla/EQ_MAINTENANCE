# Data contract

## Back-dated floor, Commissioned on bound and job-line reason (Repair-U2ac2; D-532..D-536, refines D-528 / D-529)

- **Date floor of a new physical change (D-532).** Hard floor = `SparePartCondition.CorrectedItemOn` of the current installation, else the latest non-voided `InstallationEvent.BusinessDate` (none without events). `latestRecordedOn` = the later of the hard floor and, for a position with `ComponentWorkbookRow`, the workbook item date: the after-snapshot date (`fittedOn`, else `replacedOn`) of the latest `SparePartConditionHistory` row with `Source = registerAmend` and no `InstallationEventId`, else the later of `ComponentWorkbookReplacedOn` and `ComponentWorkbookFittedOn`. Without events it is `CorrectedItemOn` (null installation) or the workbook item date as before (D-515). A date before the hard floor is refused (I2, append-only); a date in `[hard floor, latestRecordedOn)` is back-dated (D-528 approval / direct rule; job lines D-534).
- **Commissioned on bound (D-533).** A back-dated date before `Equipment.CommissionedOn` is refused for every role (422 `replacement_before_commissioning`); no bound when `CommissionedOn` is null.
- **Job-line reason (D-534).** A back-dated job completion line is accepted for an Admin, HOD or EQ Section Head with the request's `reason`, written to `AuditEntry.Reason` of `installation.backdated` (no new column; the completion note is unchanged). No migration.

## Back-dated register replacement through approval (Repair-U2ac; D-528..D-531, revises D-515)

- No schema change and no migration (the existing `ApprovalRequest` row stores the request: `Operation` `sparepart.recordReplacement` or `sparepart.add`, `TargetKey` `position:{id}`, `TargetVersion` = part `RowVersion` : register row `RowVersion` : `latestRecordedOn`, `RequestedJson` the command body with its `reason`).
- The I2 date rule (s5.1 step 5, s16.3) splits in two. Below the latest non-voided `InstallationEvent.BusinessDate` (or the current item's `CorrectedItemOn`) of a part **with** events: always refused. Below the D-515 floor of a part **without** non-voided events (`CorrectedItemOn`, else the later of `ComponentWorkbookReplacedOn` / `ComponentWorkbookFittedOn`): accepted only through an approved request, an Admin / HOD / EQ Section Head with a reason (self-authorised `ApprovalRequest`), an Admin job completion or an Admin correction (`addLines`). The event, installation, `SparePartConditionHistory` row (`Reason` = the request reason) and register row are written exactly as for any replacement on that date (ReplacedOn = the date, prediction from the date; D-514 / D-520 void restore unchanged). Each accepted back-dated event adds an `AuditEntry` `installation.backdated` (EntityType `PartPosition`; before `latestRecordedOn`, after `replacedOn`, `kind`, `field`; reason).
- Import: such a pending request is a pending `position:` request; the QC / RTG import holds the part (D-521).

## Workbook imports: right-card counts and waiting asset requests (Repair-U2y step 3b; D-526, D-527)

- No schema change and no migration. The import reads `SparePartVisibility` (`Shown`, `HiddenWhileFlagged`, `HiddenDueOn`) and computes each recorded part's predicted date before and after the import with the register's own schedule (`SparePartRegister.RightCardShown`) to count `unticksEndedByDate` (D-526); it writes no right-card choice.
- A pending `equipment.retire` / `equipment.reactivate` request keeps `Equipment.CommissionedOn` and the asset row (`RowVersion`) unchanged until it is decided (D-521, tested in D-527). The app itself never leaves such a request pending (only an Admin may ask and an Admin decides directly), and such a request cannot be replayed on approval (`approval_requester_access_changed`); it can be rejected or withdrawn.

## Workbook imports: held parts and RTG commissioning (Repair-U2y step 3; D-521..D-525)

- No schema change and no migration.
- `Equipment.CommissionedOn` RTG01-RTG40 2013-02-01, RTG41-RTG46 2019-02-01, written once per asset by the RTG import; the `AuditEntry` `equipment.commission` is the per-asset marker (as QC, D-507), after which an Admin edit wins (D-523).
- A part targeted by a pending `ApprovalRequest` (`position:{id}`) keeps every field an import would write (position facts, `ComponentWorkbookRow`, `DisplayName`, `State`, `IsMajorSparePart`, `ComponentAnchorKey`, its `SparePartCondition` and workbook history) until the request is decided. `Equipment.CommissionedOn` is not changed while a pending `position:` request targets a part of the asset whose prediction is Commissioned on + life (`Condition` original, `ManualNextReplacementOn`, `CorrectedItemOn` and the workbook fitted date null) or a pending `equipment.retire` / `equipment.reactivate` request targets the asset (D-521).

## Full pre-U2 review fixes (Repair-U2ab; U2-C62; D-514..D-518)

- Void on a workbook part (D-514): when a register void or an Admin job correction leaves a QC / RTG workbook part (`ComponentWorkbookRow` set, row found in the embedded workbook by equipment, row number and component identity) with no non-voided `InstallationEvent`, `SparePartCondition` takes the workbook's current values in place (`Condition`, `ReplacedOn`, `Brand`, `SerialNumber`, `Remarks` as the import's workbook-owned rule, D-505 / D-506; `ItemDescription`, `ModelOrPartNumber`, `CurrentInstallationId`, `CorrectedItemOn` null; `ReplacedPartial` false; after a job correction `LastJobId` / `LastReplacementLineId` null). The latest `registerRemarks` remark stays. The register history row of the void (`correction`) carries the restored snapshot; all earlier rows stay; `AuditEntry` `sparepart.workbookRestore`. The import's ownership rule (D-506) treats history rows of voided installations (`InstallationEventId` / `ReplacementLineId` set, or `correction` rows) as void history when no non-voided event remains, so such a part is workbook-owned (`WorkbookKeepRemark` with an app remark). Repair-U2ab2 (D-520, orchestrator default the user can revise): the void returns the row to its state just before the voided entry. When an Edit current data (`registerAmend` without `InstallationEventId`) made before the voided entry survives, the latest one's after-snapshot is restored instead of the workbook values (`Condition`, `CorrectedItemOn` from its fitted date, `Brand`, `ModelOrPartNumber`, `SerialNumber`, `ItemDescription`; the app remark rule unchanged) and the part stays app-owned (D-506); a `ManualNextReplacementOn` recorded in the voided entry's before snapshot (in force just before it, cleared by it) is restored in either case. The audit `sparepart.workbookRestore` carries `restoredFrom` (`amend` / `workbook`) and `manualNextReplacementOn`.
- Date order on workbook parts (D-515, revised by D-528: an earlier date goes through an approval or an Admin, see above): for a workbook part without a non-voided event the I2 date rule (s5.1 step 5, s16.3) compares with the later of `ComponentWorkbookReplacedOn` and `ComponentWorkbookFittedOn`, or with `SparePartCondition.CorrectedItemOn` when the current date was corrected in the app. A `baselineRecorded` event (Record Original, Add with Original) is refused with 409 `condition_already_recorded` while `SparePartCondition.Condition` is not null.
- Reads and exports (D-516, D-517): the Fleet overdue count uses the Jobs register SQL classification; the spare-part export bound is 25,000 rows (s19; other exports 10,000). Migration Down guards (D-518) refuse a rollback that would drop approvals / hierarchy assignments, workbook fitted dates / manual pages, component groups or recorded technical values (THROW 50001). No schema change.

## Workbook imports from the 03_12 lists (Repair-U2y step 2; U2-C58, U2-C59; D-504..D-510)

- Embedded lists: `qc-selected-part-list-history-20261207.xlsx` and `rtg-selected-part-list-final-20261206.xlsx` (QC 14 x 341, RTG 46 x 164; History QC 5,302 / RTG 8,781 events). No schema change and no migration. Since Repair-U2af (D-568..D-571) these are the 6 December versions of the 3 December lists: every row without a Next Due Replacement has a random placeholder date from 1 April to 30 June 2027 (not engineering data), an Average Lifetime computed from its start date to that date, and the remark `Need to update previous records`; the 03_12 files stay unembedded in `assets/reference/` as the audit baseline. Since Repair-U2ah the QC list is the 7 December version (user: 180 months life for Long rail left / right on every QC): those 28 rows (QC01-QC14) have Average Lifetime 180 and Next Due Replacement = commissioning date + 180 months (QC01-QC12 2028-02-01, QC13-QC14 2034-02-01; the 1 Feb 2027 due floor no longer applies to them), the Remark `Life 180 months (user 7 Dec 2026)` and a How derived note; every other row and column is identical to the 06_12 list, which stays unembedded in `assets/reference/` as the baseline. The RTG list is unchanged (06_12).
- QC fitted date (D-505): `PartPosition.ComponentWorkbookFittedOn` = the latest History event of the row (the Original while the current part is the original, else Last Replacement); `ComponentWorkbookReplacedOn` = Last Replacement. Current condition `original` / `replaced` / null as on RTG. Original events are `qcWorkbook` history snapshots with `condition: "original"` and `fittedOn`. A blank current brand / remark falls back to the latest Replacement event only.
- Refresh (D-506): a matched row always gets the workbook position facts (`ComponentQuantity`, `ComponentSpecification`, `ComponentLifeMonths`, `ComponentWorkbookDueOn`, `ComponentWorkbookReplacedOn`, `ComponentWorkbookFittedOn`, `ComponentManualPage`). Workbook history entries are keyed by (part, Original / Replacement, date) in revision order: missing ones are added, stored ones enriched in place, none deleted or duplicated. `SparePartCondition` current fields (`Condition`, `ReplacedOn`, `Brand`, `SerialNumber`, `Remarks`; item fields and installation / job pointers cleared) are written only while the row is workbook-owned: no app history other than `registerSchedule`, `registerRemarks` or `designation`, and no installation (demo-fixture actors excepted). With a `registerRemarks` entry the remark stays. `ManualNextReplacementOn`, `CorrectedItemOn`, `PartPosition.ExpectedLifeMonthsOverride`, installations, jobs, approvals and `SparePartVisibility` are never written by an import. A part targeted by a pending `ApprovalRequest` (`position:{id}`) is not refreshed.
- QC commissioning (D-507): `Equipment.CommissionedOn` QC01-QC12 2013-02-01, QC13-QC14 2019-02-01, written once per asset by the QC import; the `AuditEntry` with action `equipment.commission` is the per-asset marker, after which an Admin edit wins.
- 3D remap (D-508, D-509): the QC import rebinds a row to its approved model part only when the mesh is unbound or its owner is retired (or retired by this import) and not claimed by a workbook row, both nodes are position nodes of one sub mechanism; the preview computes the same count without writing.

## Condition schedule and current data (U2-C54, U2-C55; D-476, D-477, D-479..D-485)

- `eq.SparePartCondition` adds two nullable `date` columns (migration `20261203074046_SparePartConditionSchedule`; `Down` refuses with THROW 50001 while either holds data): `ManualNextReplacementOn` (fixed next replacement for the current item) and `CorrectedItemOn` (current fitted / replaced date set by Edit current data).
- Effective life: `PartPosition.ExpectedLifeMonthsOverride`, then workbook component life, then part-type default (the override now wins over workbook life). Effective prediction: `ManualNextReplacementOn`, else workbook due, else (`CorrectedItemOn` ?? replaced / fitted date) + effective life.
- `ManualNextReplacementOn` is cleared when a Replacement / ConditionReplacement becomes current or a void changes the current item; Record Original keeps it. The life override stays on the position. A job correction that changes the current event's date clears `CorrectedItemOn` (the correction wins; history keeps both, and a later void keeps the corrected date).
- Edit current data stores the values on the condition row (no installation is created for workbook rows); `LastSource` changes, so a workbook re-import keeps the edits.

## Spare part right-card visibility (U2-C50, D-472)

- `eq.SparePartVisibility` (migration `20261202170726_SparePartRightCardVisibility`, idempotent): one row per major spare part with an explicit choice: `PartPositionId` (PK, FK with `EquipmentId` to `PartPosition`), `Shown`, `HiddenWhileNotRecorded`, `HiddenWhileFlagged`, `HiddenDueOn` (predicted date at the untick), `ChangedUtc`, `ChangedByProfileId`. `Down` refuses (THROW 50001) while choices exist. No row means no choice. Existing parts get no row, so the default applies to them. Imports never write the table, so a re-import keeps every choice.
- Read rule (`SparePartRegister.ShownInRightCard`, mirrored in the Jobs SQL): with no row the default applies (Not recorded hidden, others shown), and a tick shows the part. An untick hides it only while it is in force. It ends for good, so the part is "ticked again", when: (1) it was made while Not recorded and a condition is now recorded, from any path (register, job completion, import); (2) the part is Overdue or Due soon and the untick was not an Admin's during the flag; or (3) the predicted date differs from `HiddenDueOn`. A replacement, life or workbook change therefore ends any untick. Known edge: only a smaller Admin due-soon window can unflag a part on the same predicted date, so an earlier EQ untick would apply again.

## Major component register (U2-C39..C44)

- `eq.ComponentGroup` stores Equipment Type > Mechanism > Major Assembly > Sub Assembly, with normalized sibling uniqueness, active state and row version. A deactivated group hides its descendants from active selections, not from historical work records. Non-QC legacy positions get a compatibility path; no workbook facts are fabricated for them.
- `eq.PartPosition` keeps its stable ID and legacy work chain. New register fields store the subgroup, normalized component identity, Qty, Type / Spec, decimal expected life, workbook row/dates and optional approved scene anchor. Qty is one component row, not duplicated positions. The physical-installation identity and historical quantity are not rewritten.
- The embedded QC workbook supplies 341 unique paths per crane. A dated source row contributes one `qcWorkbook` replacement snapshot when it supplies the current record. Retained job installations and their linked history take precedence, including jobs from the fixture seed. A re-import repairs earlier workbook writes that cleared the pointer to a retained installation. Stored source due dates apply to the unchanged source replacement date. Retired positions and their linked records remain available in job history. Migration rollback requires a pre-migration backup once the register has data.

## Engineering hierarchy and approval ledger (U2-C06)

- `eq.UserProfile` stores nullable `EngineeringSection`, default `EngineeringLevel = user`, and `HierarchyVersion`. Filtered unique indexes enforce one active Engineering HOD and one active head per section. Assignment changes are version-checked and audit both values; the Portal projection does not assign these fields. Approval authority requires the matching Portal Team role (either team for HOD) or Admin; an assignment alone does not confer authority after a role is removed.
- `eq.ApprovalRequest` records section, operation, stable target key/IDs, version at request time, old and requested JSON, reason, requester, and UTC request time. States are `pending`, `approved`, `rejected`, `withdrawn`, and `selfAuthorised`; decision states preserve actor, UTC time, and reason when supplied. Work history is unchanged until the original domain write applies; the request ledger and audit retain all decisions, including rejected and withdrawn requests.
- Approved changes apply through the original command as the original requester, recording the independent decider in the approval audit. A stale or refused approval rolls back the domain write and the decision together. Pending requests do not reserve equipment, spare, job, or FAC operational state.
- A cleared EQ due date retains the last nonblank date from the job audit as the approval comparison baseline. For FAC rolling jobs, edit approval uses the same schedule calculation and progress/Admin-date protection as the write. Technical source observations are not recorded values for first-entry approval.
- The marked-disposable-only `seed-demo` creates five deterministic hierarchy profiles, a local demo Admin, and pending, approved, rejected and self-authorised examples. Seeded cancellations, job corrections, spare amendments, technical decisions and returns to service carry approval records. For existing demo databases, `seed-demo` records a one-time, audit-linked attestation of those changes without applying them again. No accounts, passwords or sessions are created in the Portal.

## Current management scope 28 October 2026

**U1-C63 / SOW V2 revision 7 / prompt pack 2.3: documentation only; implementation awaits the user's confirmation. U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED; P04/P05 Not started.** Read `docs/MANAGEMENT_SCOPE_REVISION_20261028.md` for all eight outcomes. This section and the revision-7 contracts supersede conflicting earlier descriptions throughout this file. Earlier dated reviews/addenda/evidence describe their snapshots and do not validate the new scope.

Display EQ & FAC Asset Management with unchanged eq-maintenance technical paths/roles. Exactly Ready for OPS and Isolated are explicitly initialized and manually updated; values persist until another authorized manual action. Long term isolated EQ is the Isolated category, with no timer threshold. Remove Maintenance/Unreported current states, all CMMS/daily EQ work/sync/account/mapping/automatic/override dependencies, source selectors and equipment-card blinking. Crane tabs: Spare part status first/default, Projects/Special, Technical. Jobs: Spare parts condition first/default, Projects/Special, EQ status (U1-C69). Fleet: Active, Ready percentage, Ready count, Long term isolated EQ count with one filtered active population; dash for zero denominator.

Preserve existing IDs and truthful legacy history; old/blank status values require explicit human review at implementation, never automatic conversion or guessed Ready/duration. Retain accepted EQ work/progress/shared-scope/replacement/spare/technical/Flat/3D behavior, roles/Access and all FAC cycles/progress/photos/moving/reduced-motion/TV rules. FAC and spare-part computed flags do not change EQ status. No external access, live database change or implementation is authorized by this revision.

Prepared in P01 on 21 October 2026. Status: **design contract for R01 review**, revised by Repair-R01 on 21 October 2026 (findings F1, F2, F3, F5 of `docs/evidence/R01/review-20261021-1357.md`: J6, s4.1, s5.1, s5.3-s5.5, s8, alternate keys); P06/P07/P08/P10 implement it. Section numbers are referenced from `docs/ARCHITECTURE.md` and `docs/API_CONTRACT.md`. Requirement text quoted as "s<n>" refers to `documents/prompt-pack/APPROVED_REQUIREMENTS.md`.

**U1 round 6 addendum (23 October 2026, U1-C23..U1-C26, user answers and instructions in chat; DECISIONS "2026-10-23 U1 CHANGES REQUESTED (round 6)", D-155..D-160).** Changed sections: s3.6 (Job display switch columns, JobStatusEvent kinds, invariant J7), s3.12 (audit codes `job.display`, `fac.job.display`), s6 (`eq.work` and `fac.work` include the display switch; no new feature or toggleable cell), s9 (the crane view's Projects/Special tab lists completed jobs), s14.4 (FAC photos for dashboard-only readers: active and shown jobs), s17.2 (FacJob display switch, invariant F7), s18.1 (Projects/Special lists open and completed jobs; hidden jobs excluded), s18.3 (fleet open-job counts exclude hidden jobs), s18.4 (dashboard population excludes hidden jobs; new last lane group "Up to date"), s19 (export column "Shown on dashboard"). These supersede, for the Projects/Special tab only, SOW V2 s4.1 / APPROVED_REQUIREMENTS S07 "no work history in the crane view" and the U-31 open-only reading (D-122); and the D-119 rule that jobs completed earlier and not yet due are not in the moving list. The 3D model change of U1-C25 (013 load cell) is in the model source (`assets/models/source/cict-j526a-sts/README.md`, revision 5) and does not change this contract.

**U1 round 5 addendum (23 October 2026, U1-C20..U1-C22, user instructions in chat; DECISIONS "2026-10-23 U1 CHANGES REQUESTED (round 5)").** Changed sections: s3.1 (Admin-added definitions, fixed 061/062 names), s3.4 (draft re-parenting, Admin-added positions), s3.8 (Admin-entered specification rows, value source), s6 (`eq.work` adds spare parts; `admin.access` wording), s11, s14.1, s16.1, s16.3 (Add spare part), s16.6 (`registerAdd`), s18.1 (Maintenance "Open in Jobs" target) and s18.2 (four EQ Jobs tabs). These supersede SOW V2 s4.2 (one "Special & daily jobs" part) and s4.6 / APPROVED_REQUIREMENTS (only Admin marks major spare parts) where they differ.

**P01B addendum (22 October 2026, SOW V2 revision 4, requirements v2.0).** Extended for R02B review; P06, P07, P07B, P08, P08B, P09 and P10 implement it. Changed sections: s1, s2, s3.2, s3.3, s3.4, s3.5, s3.6, s3.7, s3.9, s3.11, s3.12, s4.2, s5.1, s6, s7, s8, s9, s11, s12, s13. New sections: s14 sections, navigation and the Access matrix; s15 CMMS daily jobs and automatic status; s16 spare-part condition register; s17 FAC; s18 read models (crane current state, EQ Jobs tab, FAC Dashboard); s19 Excel exports; s20 CMMS fields provisional until P07B. Every P01/R01 rule not named as superseded in `docs/DECISIONS.md` ("P01B supersessions") still holds. In V2 the P01 "jobs" are the EQ **special jobs**; their rules are unchanged.

## 1 Conventions

| Topic | Rule |
| --- | --- |
| Schema | All EQ tables in SQL Server schema `eq`. Table names singular PascalCase below |
| Primary keys | `uniqueidentifier` IDs generated by the application (`Guid.CreateVersion7()` for index locality) unless stated. IDs never change and are never reused |
| Codes | Mechanism codes, equipment codes, semantic keys, role codes and parameter codes are `nvarchar` **strings**, compared ordinally; leading zeroes are significant (`01` != `1`) |
| Business dates | `date` (no time, no time zone). Validated against "today" in Asia/Colombo |
| Audit instants | `datetime2(7)` in UTC, suffix `Utc`. Displayed in Asia/Colombo. An audit instant never stands in for a physical work date |
| Concurrency | Every mutable aggregate root has `RowVersion rowversion`; exposed in the API as `version` (base64) |
| Text limits | Code <= 32, name/title <= 200, reason <= 500, description/note <= 4000 characters unless stated; trimmed; control characters other than newline/tab rejected |
| Actor references | `...ByProfileId` columns reference `UserProfile.ProfileId`. Deactivated profiles keep their rows, so history stays readable |
| Data origin | Tables that can hold fleet/business records carry `DataOrigin` (`admin`, `referenceImport`, `developmentFixture`; V2 adds `facImport` for FAC jobs created by the master-list import and `user` for FAC jobs added in the app). Release checks refuse a target containing `developmentFixture` rows outside disposable databases |
| Deletion | Business and history rows are never hard-deleted. Where removal is allowed it is a state change (`deactivated`, `retired`, `removed`, `voided`, `cancelled`) with actor, time and reason. Exceptions are listed in s11 |
| Business day (V2) | `BusinessDay(instantUtc)` = the calendar date in Asia/Colombo (UTC+05:30, no daylight saving; IANA `Asia/Colombo`, Windows `Sri Lanka Standard Time`). "Today", "same day", "current day", "next day", FAC periods, the CMMS run date and the manual-status correction day all use it. Midnight Asia/Colombo = 18:30 UTC of the previous UTC date |
| Week (V2) | Monday 00:00 to Sunday 24:00 Asia/Colombo (ISO week), used for weekly FAC cycles, "Done this week" and the FAC due-load chart (D-128) |
| Calendar months (V2) | Adding n months to a date uses `DateOnly.AddMonths(n)`: same day number, clamped to the last day of a shorter month (31 Jan + 1 month = 28 Feb, or 29 Feb in a leap year; 29 Feb 2028 + 12 months = 28 Feb 2029). Used by FAC due dates and spare-part predictions (D-108) |
| Feature check (V2) | Every read or write of a record is also gated by the Access matrix (s14): a request passes only if the caller's effective feature set contains the feature the endpoint, export or file requires |

## 2 Entity overview

```mermaid
erDiagram
  EquipmentType ||--o{ EquipmentModel : "has families"
  EquipmentType ||--o{ Equipment : classifies
  EquipmentModel ||--o{ ModelApplicability : declares
  EquipmentModel ||--o{ PositionTemplate : defines
  EquipmentModel |o--o{ Equipment : "verified association"
  MainMechanismDefinition ||--o{ SubMechanismDefinition : parent
  SubMechanismDefinition ||--o{ ModelApplicability : "applies to"
  Equipment ||--o{ MainMechanismInstance : has
  MainMechanismInstance ||--o{ SubMechanismInstance : has
  SubMechanismInstance ||--o{ PartPosition : has
  PartPosition ||--o{ Installation : "installed items/lots"
  PartPosition ||--o{ InstallationEvent : "ordered events"
  Equipment |o--o{ Job : "single equipment scope"
  EquipmentType |o--o{ Job : "shared type scope"
  Job ||--o{ ReplacementLine : commits
  ReplacementLine ||--|| InstallationEvent : creates
  Job ||--o{ JobStatusEvent : progress
  Job ||--o{ JobCorrection : "Admin corrections"
  Job ||--o{ JobAttachment : evidence
  Equipment ||--o{ OperationalStatusChange : "status history"
  ParameterDefinition ||--o{ ParameterObservation : "source values"
  ParameterDefinition ||--o{ ParameterValue : "resolved values"
  Document ||--o{ DocumentLink : "linked to"
  SceneModel ||--o{ SceneModelVersion : versions
  SceneModelVersion ||--o{ SceneNode : manifest
  Equipment ||--o{ EquipmentSceneBinding : "per version"
  EquipmentSceneBinding ||--o{ SceneBindingEntry : "node -> position"
  UserProfile ||--o{ UserProfileRole : roles
```

Two structures are deliberately separate (s3): the **coded classification** (definitions -> equipment-specific instances -> positions, which own history) and the **scene structure** (manifest nodes, which own geometry). They meet only through `SceneBindingEntry`.

V2 entities (s14-s17). The EQ and FAC sections keep separate records: no FAC table references an EQ equipment, position or job, and no EQ table references a FAC job (SOW V2 s2).

```mermaid
erDiagram
  AccessPolicyEntry }o--|| AccessPolicyVersion : "versioned by"
  AccessPolicyChange }o--|| AccessPolicyVersion : "audit"
  CmmsSyncRun ||--o{ CmmsDailyJob : "first/last seen"
  CmmsSyncRun ||--o{ CmmsStatusEvaluation : "per equipment"
  CmmsEquipmentMapping }o--o| Equipment : "key -> equipment"
  CmmsDailyJob }o--o| Equipment : "matched (equipment level only)"
  CmmsDailyJob ||--o{ CmmsDailyJobRevision : "previous values"
  CmmsValueMapping ||--o{ CmmsDailyJob : "type/status effect"
  OperationalStatusChange ||--o{ OperationalStatusChangeCause : "caused by"
  OperationalStatusChangeCause }o--|| CmmsDailyJob : "CMMS job"
  OperationalStatusChange }o--o| CmmsSyncRun : "automatic source"
  SparePartType ||--o{ PartPosition : "major spare part"
  SparePartType ||--o{ PositionTemplate : "template designation"
  PartPosition ||--o| SparePartCondition : "current register row"
  PartPosition ||--o{ SparePartConditionHistory : "append-only"
  FacDiscipline ||--o{ FacJob : lane
  FacJobType ||--o{ FacJob : type
  FacFrequency ||--o{ FacJob : frequency
  FacJob ||--o{ FacCycle : cycles
  FacCycle ||--o{ FacProgressUpdate : timeline
  FacJob ||--o{ FacHoldEvent : "hold/release"
  FacJob ||--o{ FacPhoto : "job + completion photos"
  FacProgressUpdate ||--o{ FacPhoto : "up to 5"
  FacCycle ||--o{ FacCorrection : "Admin corrections"
  FacImportBatch ||--o{ FacJob : "created/updated"
```

## 3 Entities and invariants

### 3.1 Mechanism catalogue

**MainMechanismDefinition**

| Column | Type / constraint | Notes |
| --- | --- | --- |
| Id | PK | |
| Code | nvarchar(8), UQ, immutable | `01`...`17` as delivered; `10` is absent and never created; Admin-added codes are new two-digit strings (U1-C22) |
| Name | nvarchar(200), not null | display name |
| Description | nvarchar(2000) null | (U1-C22) Admin-entered; null for the delivered mains |
| SourceName | nvarchar(200) null | as supplied |
| IsActive | bit | |
| Origin | `referenceImport` / `admin` | |
| ImportedValuesHash | char(64) null | sha256 of the imported field values; detects later Admin edits (s12) |
| SourceLine | int null | line in `mechanisms-original.txt` |
| RowVersion | rowversion | |

**SubMechanismDefinition**

| Column | Type / constraint | Notes |
| --- | --- | --- |
| Id | PK; alternate key (Id, MainDefinitionId) | |
| Code | nvarchar(8), UQ across the whole catalogue, immutable | `011`...`171` |
| MainDefinitionId | FK -> MainMechanismDefinition, **immutable** | supplied parent kept |
| Name | nvarchar(200) null | null only while reserved; `061` = Spreader, `062` = Headblock |
| SourceName, Description, SourceDescription | nvarchar | original label/description retained (`061` source label `lp`, `062` blank) |
| NameDecision | `preserve_source` / `user_confirmed_2026-10-21` / `admin_defined` / `admin_renamed` (U1-C22) | |
| IsActive, IsReserved | bit | `048`, `063`: IsActive = 0, IsReserved = 1 |
| Origin, ImportedValuesHash, SourceLine, RowVersion | | as above |

Invariants:

- C1 After the reference import the catalogue holds exactly 16 main and 43 sub definitions, 41 active and 2 reserved inactive (`048`, `063`); `015`, `024`, `033` are three separate definitions (SRC01-SRC03). The importer verifies these counts and the source checksum before writing (s12).
- C2 Codes and parents never change. The API refuses creating main code `10` (listed in `unassignedMainCodes`) or reusing any existing code; any later new definition uses a new code chosen by Admin (no renumbering). (U1-C22) Admin adds main definitions with a new two-digit string code (`00` and `10` refused, 422 `code_unassigned_reserved` for `10`, 409 `duplicate_code`) and sub definitions whose code is the parent main code plus one digit, unique across the whole catalogue (422 `validation_failed` for another format, 422 `parent_inactive` under an inactive main). Added rows have Origin `admin`, NameDecision `admin_defined`, SourceName null; they never count toward the C1 reference totals (16 main / 43 sub stay as delivered).
- C2a (U1-C22) Admin edits Name and Description of any non-reserved definition with an audit row that keeps the previous values (catalogue change log); a rename of a reference definition sets NameDecision `admin_renamed` and keeps SourceName visible. The user-confirmed names `061` Spreader and `062` Headblock are fixed (409 `approved_name_locked`; their descriptions remain editable). Reserved `048`/`063` are refused (422 `reserved_definition`) and change only through define-reserved (C3).
- C3 A reserved definition is unselectable for new instances, positions or job targets until an Admin gives it an explicit name/description (`define-reserved`), which sets IsReserved = 0, IsActive = 1, NameDecision = `admin_defined`, audited.
- C4 Definitions are deactivated, never deleted. An inactive definition cannot be used for new applicability, instances or job targets; existing instances, positions and history stay readable.
- C5 Main 06 and sub 061 are both displayed "Spreader"; every UI shows code + name so the levels stay distinguishable.

### 3.2 Equipment types, equipment models, applicability, position templates

**EquipmentType**: Id; Code (nvarchar(16), UQ, e.g. `QC`, `RTG`, `ES`); Name; IsActive; SortOrder; RowVersion. Admin-configurable (s3). Three initial types are reference data with no fleet facts.

**EquipmentModel** (equipment model family/template, e.g. `CICT-J526A-STS`): Id; Code (UQ, immutable); Name; EquipmentTypeId (FK, immutable); Description; Status (`draft`, `active`, `retired`); TemplateRevision (int, increments on any applicability/position-template change); Origin; RowVersion.

**ModelApplicability**: (EquipmentModelId, SubDefinitionId) PK; State (`applicable`, `notApplicable`, `unknown`); Note; SourceReference (drawing/page or "Admin decision"); UpdatedByProfileId/Utc. Absence of a row means `unknown`. Unknown is never treated as applicable (SRC04).

**PositionTemplate**: Id; EquipmentModelId; SemanticKey (UQ within the model, immutable once any equipment was instantiated from it); SubDefinitionId; DisplayName; PositionKind (`serialized`, `quantityLot`); Category (`component`, `structural`, `ropeSet`, `electrical`, `hotspotOnly` etc., display only); DefaultUom; NominalQuantity (decimal(12,3) null); SourceReferencesJson (drawing number, page, manifest node key, provenance); Status (`draft`, `confirmed`, `deactivated`); SortOrder; **SparePartTypeId** (FK -> SparePartType, null; V2: non-null marks the template position as a major spare part, copied to positions at instantiation, s16); RowVersion.

Invariants:

- T1 Applicability belongs to the model, not to the type and not to a single equipment item. Editing applicability or templates never changes existing instances, positions, installations or jobs (s3). It only increments TemplateRevision; applying it to an equipment item is a separate, previewed Admin action.
- T2 A position template's sub definition must be active and `applicable` for the model when the template is confirmed.
- T3 The initial QC position template is generated from the P03 node manifest plus drawing sources as `draft` rows with source references; Admin reviews, edits and confirms them before any instantiation (B-08). Structural members default to 15/151 (frame, legs, girder, A-frame, stays, fixed access) and 03/031 (boom members), one maintenance identity per member (s3).
- T4 Not applicable to the J526A family until Admin confirms otherwise (candidates only, SOURCE_MAP s6): 043, 044, 045, 091-094. Unknown: 047, 154, 155, 064. The template seed never marks them applicable.

### 3.3 Equipment

| Column | Type / constraint | Notes |
| --- | --- | --- |
| Id | PK | used in all URLs |
| Code | nvarchar(32), UQ (case-insensitive, trimmed) | business code such as `QC01`; Admin may edit with audit; duplicates refused (ADM01) |
| Name | nvarchar(200) null | |
| EquipmentTypeId | FK, immutable after creation | |
| EquipmentModelId | FK null | null = no model association |
| ModelAssociationState | `unassigned` / `verified` | `verified` only by an explicit Admin action with note, actor, time; never automatic (SRC06) |
| ModelAssociationNote, ModelAssociatedByProfileId, ModelAssociatedUtc | | |
| Lifecycle | `active` / `retired` | retired excluded from fleet counts by default (ADM04) |
| RetiredUtc, RetiredByProfileId, RetiredReason | | |
| SerialNumber, Manufacturer, CommissionedOn (date) | all null | unknown stays null; never inferred. V2: CommissionedOn is the "equipment commissioning date" of S22, the base of the predicted replacement of Original spare parts (s16); Admin-only field |
| CurrentStatus | `readyForOps` / `isolated`, required for registered active equipment | explicit manual initial selection; no inferred default |
| CurrentStatusChangeId | FK -> OperationalStatusChange, required for active registered equipment | first event committed with explicit initialization |
| CurrentStatusSinceUtc | datetime2, required for active registered equipment | actual manual-event instant, no invented prior duration |
| CurrentStatusSource | `manual` only | optional constant in current API; historical sources remain on archived events |
| ManualOverrideOn | Retired from active contract | no current-day override or expiry |
| LastActivityUtc | datetime2 | max of status/job/installation changes; fleet "last updated" |
| DataOrigin, CreatedByProfileId, CreatedUtc, RowVersion | | |

Invariants:

- E1 Admin explicitly chooses readyForOps or isolated at creation/activation; first actor/time/history event is atomic. No default Ready or Unreported. Unknown model/serial/commission dates remain unknown.
- E2 CurrentStatus, CurrentStatusChangeId and CurrentStatusSinceUtc change only inside the status-change transaction (s4.2) and always equal the latest OperationalStatusChange row.
- E3 Retiring is refused while uncompleted, uncancelled jobs exist (D-35). Retired equipment accepts no new jobs or status changes; it can be reactivated by Admin with a reason.
- E4 Changing the model association after history exists does not move, rename or delete positions; it changes only which template is offered for future instantiation and which parameters apply.
- E5 Revision 7: all status changes are authorized manual transactions; no mapping/source-mode/override state or automatic mutations. Legacy/blank values require explicit review; retain archived history and stable IDs.

### 3.4 Equipment-specific instances and part positions

**MainMechanismInstance**: Id; EquipmentId; MainDefinitionId; State (`active`, `deactivated`); CreatedUtc/ByProfileId. UQ (EquipmentId, MainDefinitionId). Alternate keys (unique constraints declared so composite FKs can reference them): (Id, EquipmentId) and (Id, EquipmentId, MainDefinitionId).

**SubMechanismInstance**: Id; EquipmentId; MainInstanceId; MainDefinitionId; SubDefinitionId; State; InstantiatedFromTemplateRevision (int null). UQ (EquipmentId, SubDefinitionId). Alternate keys: (Id, EquipmentId) and (Id, EquipmentId, MainInstanceId).
Composite FKs: (MainInstanceId, EquipmentId, MainDefinitionId) -> MainMechanismInstance alternate key; (SubDefinitionId, MainDefinitionId) -> SubMechanismDefinition alternate key. This makes a sub instance under the wrong main, or under another equipment's main, impossible in the database (ADM03).

Every composite FK in this contract references a key declared as a primary key or alternate key (unique constraint) on the referenced table. Declared alternate keys: SubMechanismDefinition (Id, MainDefinitionId); MainMechanismInstance (Id, EquipmentId), (Id, EquipmentId, MainDefinitionId); SubMechanismInstance (Id, EquipmentId), (Id, EquipmentId, MainInstanceId); PartPosition (Id, EquipmentId), (Id, EquipmentId, SubInstanceId, MainInstanceId); Job (Id, EquipmentId); EquipmentSceneBinding (Id, EquipmentId).

**PartPosition** (a maintainable main-part position; owner of exact-position history):

| Column | Type / constraint | Notes |
| --- | --- | --- |
| Id | PK; alternate keys (Id, EquipmentId) and (Id, EquipmentId, SubInstanceId, MainInstanceId) | the stable history identity |
| EquipmentId, MainInstanceId, SubInstanceId | composite FK (SubInstanceId, EquipmentId, MainInstanceId) -> SubMechanismInstance alternate key | ancestor chain stored and enforced |
| SemanticKey | nvarchar(128), UQ (EquipmentId, SemanticKey); editable only while State = `draft`, immutable from confirmation (`active`) onwards, including after deactivation | grammar s10.2; used for scene binding, never as a database key elsewhere |
| DisplayName | nvarchar(200) | renameable with audit |
| PositionKind | `serialized` / `quantityLot`; immutable once any InstallationEvent exists | D-29 |
| Category | display category | |
| Uom | nvarchar(16) | `ea` for serialized; e.g. `rope`, `set`, `m`, `pcs` for lots |
| NominalQuantity | decimal(12,3) null | serialized: 1; lots: known nominal or null (unknown) |
| PositionTemplateId | FK null | origin only; later template edits do not touch this row |
| State | `draft` / `active` / `deactivated` | jobs and replacement lines may target only `active` |
| ConfirmedByProfileId, ConfirmedUtc | | Admin confirmation (B-08) |
| LastEventSequence | int, default 0 | per-position event counter (s5) |
| SourceReferencesJson | | drawing/page/manifest node references |
| IsMajorSparePart (V2) | bit, default 0 | copied from the template (SparePartTypeId not null) at instantiation, then adjustable per equipment by Admin (s16.1) |
| SparePartTypeId (V2) | FK -> SparePartType null | required when IsMajorSparePart = 1 |
| ExpectedLifeMonthsOverride (V2) | int null, 1..600 | per-position override of the type's default expected life (Admin) |
| RowVersion | | |

Invariants:

- P1 Positions are per equipment. `QC01 / 011 / hoist.drive.motor.a` and `QC02 / 011 / hoist.drive.motor.a` are different rows with different IDs and independent history (ADM02, HIS01).
- P2 Instantiating a template copies applicable sub instances and confirmed position templates into `draft` rows for that equipment; Admin confirms (all or selected) to make them `active`. While a position is `draft` Admin may also edit its SemanticKey. Before any history exists Admin may add, rename, change kind/UOM or deactivate; positions in `draft` with no references may be deleted (s11). (U1-C22) Admin may add a position to one equipment (`POST /admin/equipment/{id}/positions`): it starts as `draft` under an active, non-reserved sub instance of that equipment, with a key that satisfies s10.2, is unique for the equipment (409 `duplicate_semantic_key`) and never starts with `container.`; other equipment from the same template are unchanged (P1). While a position is `draft` and has no references Admin may also move it to another sub instance of the same equipment (ancestor chain rewritten in one statement; 409 `ancestors_frozen` once confirmed or referenced). Once confirmed, the SemanticKey never changes (409 `position_key_frozen`); a wrong key on an active position is handled by deactivating it and adding a new position, so bindings and history never follow a re-keyed row.
- P3 After history exists: DisplayName may be renamed (audited); SemanticKey, ancestor chain and PositionKind are frozen; deactivation is allowed (no new work) and keeps all history readable.
- P4 Re-applying a newer template revision previews additions only (new sub instances/positions); it never deletes, renames or re-parents existing rows. Removing something requires an explicit Admin deactivation.
- P5 A spatial container (machinery house, trolley assembly, portal frame) is never a PartPosition; it exists only in the scene manifest (s10.10).

### 3.4a QC component hierarchy from the component workbook (U1-C70, D-220)

Current working-app mapping (U1-C80, D-230, later placement decisions and D-345) uses schema 2 of `assets/reference/qc-component-hierarchy.json`. It orders mechanism, major assembly, subassembly and component. All 400 approved workbook entries are available as reference rows, including the 118 Major rows and the Oil change tags. The view resolves an existing position by exact semantic key or the approved `modelPartKey` alias when the exact position is absent. Rows that lack a recorded position keep a null position ID. Additional recorded positions use the approved system placement by semantic key or catalogue code. A bound `anchorKey` may indicate a workbook row's unit in 3D while picking that geometry continues to resolve through its active binding.

The original C70 hierarchy below describes the prototype before C80.

Reference data `assets/reference/qc-component-hierarchy.json`, generated by `tools/u1/import_qc_components.py` from the protected workbook `documents/QC_Component__Auto_Update_for_Dashboard_FIXED (1).xlsx` (QC01-QC14 sheets, identical in columns B:D) and its "QC ALL Components" sheet (ZPMC mechanical manual list), for equipment type QC and model `CICT-J526A-STS`. It is a display and filter hierarchy over part positions, never a work owner:

- **Group** (workbook Major Assembly, or an approved main mechanism that has no workbook group): `id`, `name` (workbook name; spelling normalised only, `excelName` keeps the workbook text), `excel`, `order`, `mainCode` (system groups only).
- **Sub group** (workbook Sub Assembly, a manual sub assembly, or an approved sub mechanism filed under a group): `id`, `groupId`, `name`, `excelName`, `excel`, `origin` (`excel` | `manual` | `system`), default approved `code`.
- **Item** (one part position, by semantic key): `key`, `name`, `excelName`, `subgroupId`, `excel` (true = the 136 workbook items), `origin`, `excelRow` / `manualRef`, `location` (workbook location text), approved sub-mechanism `code` (jobs, filters and classification keep using the approved catalogue s3.1, unchanged), `binding` (`existing` = an existing part takes the workbook name; `new` = a part added to the J526A position template and the scene). Every position not listed keeps its record and is filed by `systemPlacement` (by key, else by approved code).
- Orientation (user answer): workbook LHS / gate house end = model -Z (`b` side), SAGT end = +Z, front catenary = seaside; numbers start at the gate house end; four-corner items use the workbook catenary-wheel order (1 back gate house, 2 front gate house, 3 front SAGT, 4 back SAGT).
- Existing position ids never change: new template rows get new `pp-` ids appended after the earlier rows; existing parts that were only created by the model binding keep their `mp-<equipment>-<key>` id.
- Counts: 136 workbook items (14 existing parts renamed, 122 new), 100 manual-list parts added, 68 manual rows already covered, 3 skipped (generic hydraulic part types), 222 new scene parts (DATA s3.10, scene revision 8).

### 3.5 Installations and installation events

**Installation** (an installed item at a serialized position, or an installed lot at a quantity position):

| Column | Notes |
| --- | --- |
| Id; PartPositionId + EquipmentId (composite FK -> PartPosition (Id, EquipmentId)) | |
| PositionKind | copied from the position (immutable) for the filtered unique index |
| ItemDescription (required), Manufacturer, ModelOrPartNumber, SerialNumber | null = unknown; never fabricated |
| InstalledQuantity decimal(12,3) > 0; Uom | serialized: exactly 1 `ea` |
| RemainingQuantity decimal(12,3) | lots: reduced by partial removals; serialized: 1 or 0 |
| InstalledOn date null | null only for a `baselineRecorded` installation with unknown date |
| InstalledByEventId | FK -> InstallationEvent |
| State | `open` / `closed` / `voided` |
| ClosedByEventId, ClosedOn | |

Filtered unique index: at most one `open` installation per serialized position: UQ (PartPositionId) WHERE State = 'open' AND PositionKind = 'serialized'.

**InstallationEvent** (append-only physical history; the order of record for a position):

| Column | Notes |
| --- | --- |
| Id; PartPositionId + EquipmentId (composite FK -> PartPosition (Id, EquipmentId)) | |
| Sequence int | UQ (PartPositionId, Sequence); = position.LastEventSequence + 1 at commit |
| Kind | `replacement` / `baselineRecorded` / `conditionReplacement` (V2: a replacement recorded directly in the spare-part register without a special job, s16.3) |
| ReplacementLineId | FK, required for `replacement`, null for baseline and `conditionReplacement` |
| SparePartEntryId (V2) | FK -> SparePartConditionHistory, required for `conditionReplacement` and for a `baselineRecorded` event created by the register's Record Original action; null otherwise |
| BusinessDate date null | physical date; null only for baseline with unknown date |
| RemovedInstallationId, RemovedQuantity | the tracked item/lot removed (null when nothing tracked was removed) |
| RemovedItemKnown bit; RemovedItemDescription; RemovedItemSerial | for an untracked removed item: describes it if known, or marks it explicitly **Unknown**; never creates a fabricated opening installation |
| InstalledInstallationId | FK -> Installation created by this event |
| RecordedUtc; RecordedByProfileId | audit instant (not the work date) |
| VoidedByCorrectionId; VoidedUtc | set only by an Admin correction (s5.3) |

Invariants:

- I1 A position's current state is derived from its non-voided events in Sequence order; the stored `Installation.State`/`RemainingQuantity` values are maintained in the same transaction and tests prove they equal the derivation (HIS03).
- I2 Business dates are non-decreasing in Sequence order among non-voided events (D-32). Consequence for manual back-entry of past work (B-07): an event can only be appended after the latest non-voided event at that position, so an older replacement cannot be inserted below a newer one. The supported back-entry procedure is in s5.4.
- I3 No event is created by template changes, model changes, mesh changes, imports or a CMMS sync.
- I5 (V2) A `conditionReplacement` event follows every rule of a `replacement` event (D-32 date order, `expectedCurrentInstallationId`, UPDLOCK on the position, latest-event void rule) except that it has no job; it is the only way the register records a new installed item without a special job (s16.3).
- I4 A position with no events shows "No work recorded" and "Installed item unknown"; this is never presented as original, healthy or never replaced (HIS04).

### 3.6 Jobs, replacement lines, progress, corrections

V2: these are the EQ **special jobs** (major or non-routine work entered by hand, SOW V2 s4.3). The original states remain; U1-C50 extends special jobs with explicit overall progress as described below. The optional photos of SOW V2 s4.3 are the existing JobAttachment evidence. CMMS daily jobs are a separate, read-only entity (s15.3) and are never Job rows.

**Job**

| Column | Notes |
| --- | --- |
| Id; Number (`EQJ-yyyy-nnnnnn` from a SQL sequence; UQ; immutable) | alternate key (Id, EquipmentId) (unique constraint) |
| EquipmentId nullable; EquipmentTypeCode nullable | U1-C51: immutable scope; exactly one is set. One equipment, or all active equipment of one type (including later additions). Type-wide scope uses equipment-level target only. |
| TargetLevel | `equipment` / `main` / `sub` / `part` |
| MainInstanceId, SubInstanceId, PartPositionId | null per level; CHECK: equipment = all null; main = main only; sub = main + sub; part = main + sub + part |
| (composite FKs) | (MainInstanceId, EquipmentId) -> MainMechanismInstance alternate key (Id, EquipmentId); (SubInstanceId, EquipmentId, MainInstanceId) -> SubMechanismInstance alternate key; (PartPositionId, EquipmentId, SubInstanceId, MainInstanceId) -> PartPosition alternate key |
| Kind | `repair` / `replacement` / `project` (U1-C51) |
| Title (required <= 200), Description (<= 4000) | |
| Priority | null / `low` / `normal` / `high` (simple field; no workflow) |
| PlannedOn date null; ResponsiblePerson nvarchar(200) null | optional |
| WorkStatus | `pending` / `current` / `completed` |
| CompletedOn date null; CompletionNote; CompletedUtc; CompletedByProfileId | required together when completed |
| ProgressPercent int null; ProgressUpdatedOn date null; ProgressNote nvarchar(2000) null | U1-C50: latest explicit progress. Integer 0..100; null means no percentage recorded for active work. Completed work displays 100; Pending starts at 0. See J8. |
| IsCancelled bit; CancelledUtc; CancelledByProfileId; CancellationReason | separate marker; WorkStatus keeps its last value (`pending`/`current`) |
| ShowOnDashboard bit NOT NULL DEFAULT 1; DisplayChangedUtc null; DisplayChangedByProfileId null | U1-C26 (D-158): the shared "Show on dashboard / 3D" switch of this special job; existing rows migrate to 1 (shown). Display only: it never changes the work fields, work status, history or operational status |
| CreatedByProfileId; CreatedUtc; UpdatedUtc; ReopenCount; RowVersion | |

**ReplacementLine**: Id; JobId (FK -> Job); EquipmentId (the equipment that owns the replaced position); PartPositionId + EquipmentId (composite FK -> PartPosition alternate key (Id, EquipmentId)); U1-C51: the completion transaction verifies that EquipmentId is inside the immutable single-equipment or type scope of Job. The former JobId + EquipmentId composite FK is superseded because type-wide jobs have no single EquipmentId; Mode (`full`, `partial`; serialized always `full`); ExpectedCurrentInstallationId (what the user replaced; null = nothing tracked); RemovedQuantity (partial lots); RemovedItemKnown/RemovedItemDescription/RemovedItemSerial (untracked removed item); ItemDescription (required), Manufacturer, ModelOrPartNumber, SerialNumber (null = unknown); Quantity (> 0; serialized = 1); Uom; ReplacedOn (date); Note; State (`committed`, `voided`); InstallationEventId; CommittedUtc; RowVersion. UQ (JobId, PartPositionId) WHERE State = 'committed'.

**JobStatusEvent** (progress history, append-only): Id; JobId; Kind (`created`, `started`, `returnedToPending`, `completed`, `reopened`, `cancelled`, `corrected`, `edited`, `displayShown`, `displayHidden`, `progressUpdated`; the display kinds (U1-C26) keep FromStatus = ToStatus); FromStatus; ToStatus; Reason; BusinessDate (completion date when relevant); ActorProfileId; OccurredUtc.

U1-C50: `progressUpdated` events additionally retain WorkDate, Percent, PreviousPercent and the required progress note, with ActorProfileId/OccurredUtc. Completion events retain the actual completion note, work date and 100%. Progress edits append events and AuditEntry before/after summaries; they do not overwrite prior notes.

**JobCorrection** (groups one Admin correction): Id; JobId; Number (per job); Reason (required); ActorProfileId; OccurredUtc; ItemsJson (each item: entity, id, action, before, after). Every item is also written to `AuditEntry` with before/after snapshots.

**JobAttachment**: Id; JobId (FK -> Job; U1-C51 supersedes the single-equipment composite FK); DocumentId; ReplacementLineId null; Caption; UploadedByProfileId; UploadedUtc; State (`active`, `removed`); RemovedByProfileId/Utc/Reason.

Invariants:

- J1 Target instances/positions belong to the job's single equipment (composite FKs) and are `active` with active definitions at creation or target change. U1-C51 type-wide jobs have no component target; replacement positions must belong to active equipment of the selected type.
- J2 An equipment-level job has no component target and appears only in equipment-scope history unless it has replacement lines, which make it appear (once) in the scopes containing those lines (s9).
- J3 Replacement lines are required on `replacement` jobs, optional on `project` jobs and forbidden on `repair` jobs (U1-C51). They are created only by completion or Admin correction (D-30), resolve an `active` position of equipment inside the job scope and target subtree (D-31), and a job cannot hold two committed lines for the same position (JOB05).
- J4 Operational status is never changed by any job command (JOB02, B-10). V2: the only other writer of status is a successful CMMS sync for mapped equipment (s15.7); a job completion still never sets Ready for OPS.
- J5 A cancelled job keeps all rows; it is excluded from the three normal work views and counts unless `includeCancelled` is requested; it is never counted Completed (JOB12).
- J6 **Committed work on an uncompleted job.** A job that was completed and then reopened (ReopenCount > 0) is "previously completed"; it may also hold committed, non-voided replacement lines and their installation events. While uncompleted it is protected as completed work (s5, requirement s5 "a completed job cannot be cancelled"; "a completed replacement cannot be silently undone"):
  - it cannot be cancelled by EQ Team (409 `job_previously_completed`); Admin may cancel it only when it holds no committed, non-voided line (else 409 `job_has_committed_replacements`, listing the lines; Admin voids them first through a correction, s5.3, which enforces the latest-event rule);
  - its kind cannot change to `repair` while committed, non-voided lines exist (409 `job_has_committed_replacements`);
  - its target cannot change to a target whose subtree excludes the position of any committed, non-voided line (409 `committed_lines_outside_target`, listing the lines), so J3/D-31 keep holding;
  - re-completion follows s5.1 with the reopened-job rules in s5.3.
- J7 **Display switch (U1-C26, D-158).** `ShowOnDashboard` is one shared setting per special job (every viewer, including Management and the TV dashboard, sees the same). It is set through its own command (API s4.8 `PUT /jobs/{jobId}/display`, `eq.work`: EQ Team and Admin, for any special job whatever its creator, work state or cancellation; Management and FAC Team 403) with the job `version`, writes `JobStatusEvent` `displayShown`/`displayHidden` (optional reason) and `AuditEntry` `job.display` (before/after) in one transaction, and increments RowVersion. A hidden job is left out of the crane-view current state (s18.1: Projects/Special list and counts, tab badges, tree and 3D/flat label work badges) and of the fleet open-job counts (s18.3). It stays in the EQ Jobs tab, the scoped history (s9), the job record, the exports (s19) and the audit. Equipment-level, mechanism and part jobs follow the same rule.

- J8 **Overall special-job progress (U1-C50, D-194).** EQ Team/Admin record an integer percentage (0..100), work date and nonempty note (<=2000). Work date is a real Asia/Colombo calendar date, not future and not before the latest progress (or prior completion after reopening). Positive progress moves Pending to Current; 0 does not undo an existing start. Revised estimates may decrease, with previous values retained in the append-only timeline and audit. 100 completes through the same atomic replacement/installation/register path as Complete, including replacement dates <= completion date. Invalid or stale submissions write nothing. Requests use RowVersion and an idempotency key scoped to the job. Completed, cancelled or retired-equipment jobs reject new progress; authorized retries replay without another mutation. Reopening clears the active percentage/date/note but preserves earlier progress, completion notes and committed installations. Re-completion reuses committed lines and does not force duplicate replacement rows. No job progress command changes equipment operational status.
- J9 **Progress read boundary.** Percent/date/note summaries belong to EQ Jobs list/detail and its authorized timeline. Existing CurrentSpecial DTOs and crane-view work projections remain allowlisted and exclude progress fields, notes and events. No percentage is invented for previously Current jobs: display Not updated until an explicit update is recorded. Prototype completion/photos remain within the existing stage boundary; this change does not implement evidence uploads or production persistence.

### 3.7 Operational status history

OperationalStatusChange is append-only: Id, EquipmentId, Sequence (unique per equipment), Status (`readyForOps` or `isolated`), PreviousStatus, PreviousChangeId, Reason, RelatedJobId, EffectiveUtc, RecordedByProfileId. Reason required for isolated, optional for readyForOps; actor mandatory. Initialization is an explicit Admin choice in the registration transaction, with null previous status only on that first event. CurrentStatus, current-change ID and since must agree with the latest manual event.

Related job must include the equipment in its single-equipment or approved shared type-wide scope (U1-C51); reject cancelled jobs. Preserve request idempotency/concurrency and immutable prior events. Historical legacy values/sources remain truthful archived data and are never selectable current values. No active sync-run, cause, override-day or automatic-kind dependency remains. Do not invent earlier status/downtime history; duration starts at the recorded current manual event. Record UTC and display Asia/Colombo.

### 3.8 Source parameters

**ParameterDefinition**: Code (PK string, e.g. `rail-gauge`, `gantry-speed`); Label; Unit; DataType (`number`, `text`); Stage1Use (`major`, `technical`); SortOrder; (U1-C22) Origin (`referenceImport` / `admin`); EquipmentModelId (null for reference definitions, the model scope of an Admin-entered row); Condition (null); RowVersion. Admin adds specification rows (`POST /admin/parameters/definitions`, with the first ParameterValue, Basis `adminEntered`, in the same transaction) and edits Label, Unit, Condition, Stage1Use and the ParameterMechanismLink of Admin-entered rows only, keeping the previous definition in AuditEntry; reference definitions are refused (409 `source_definition_fixed`). Admin-entered rows have no ParameterObservation and are labelled "Admin-entered" wherever they appear (Technical tab included). Required major fields: SWL under spreader / cargo beam, rail gauge, outreach, backreach, lift height above rail, total lift height (s6).

**ParameterObservation** (immutable source fact): Id; ParameterCode; EquipmentModelId (the drawing family the observation belongs to, e.g. `CICT-J526A-STS`); NumericValue / TextValue; Unit; Condition (e.g. "65 t under spreader", "Not overall crane height"); SourceDocumentId (FK, when registered) + DrawingNumber + PdfPage; Verification (`visually_read_from_drawing`, ...); ImportBatchId; ObservedBy (`referenceImport` or Admin profile). UQ (ParameterCode, EquipmentModelId, DrawingNumber, PdfPage, NumericValue, TextValue, Condition) so repeat imports are no-ops.

**ParameterValue** (an authorized chosen value): Id, ParameterCode, ScopeType (`equipmentModel`, `equipment`), ScopeId, NumericValue/TextValue, Unit, Condition, Basis (`resolvedConflict`, `adminEntered`, `equipmentOverride`, `recordedValue`), nullable SelectedObservationId, required Reason, nullable SourceNote (nvarchar(300)), DecidedByProfileId, DecidedUtc, IsCurrent and RowVersion. UQ (ParameterCode, ScopeType, ScopeId, Condition) WHERE IsCurrent = 1. A superseded value is kept with IsCurrent = 0 and a link to its successor. SourceNote is required for the first value of an Admin-entered definition.

**EQ Jobs recorded values (U2-C02, D-353).** The Jobs workflow records `recordedValue` at `equipmentModel` scope. The selected definition supplies the unit and condition. Admin and EQ Team writers with `eq.work` and `eq.jobs.view` provide a reason and may supply a source. The command compares the expected current value ID, supersedes and writes within one transaction and records `parameter.record`. It retains source observations and previous values. Admin's separate specification and formal source-conflict workflows continue under D-152 and D-217. Migration `20261123101518_TechnicalDataRecordedValues` extends the Basis check constraint.

Effective value for an equipment item: equipment override -> model-scoped ParameterValue -> the single observation for its verified model -> **unresolved conflict** when the model has two or more observations that differ in value or unit, or carry two different non-blank conditions for the same value and unit, and no ParameterValue (gantry speed 46 vs 45.5 m/min, U-01; trolley motor 275 vs 270 kW, U-02). Observations with equal value and unit agree when their conditions are the same or one is blank; the effective value then carries the stated condition (D-369, user decision U2 Q1 of 24 November 2026, superseding D-363's value-unit-condition rule, narrowed by D-380 of the same day; `SourceConflictRule` in the Domain is the one implementation for Admin > Specifications, EQ Jobs > Technical data and the crane Technical panel). Equipment without a verified model shows no family parameters (SRC06). Observations stay visible beside any chosen value (ADM06, SRC05). `total-lift-height` (63 m) carries the condition "Not overall crane height" and no overall-height parameter exists in the reference data.

**Component parameters (U1-C68)**. The component technical data read from the as-built drawings and manuals (U1-C65) are ordinary reference parameters, not a separate store. Source: the project-authored supplementary file `assets/reference/qc-component-parameters.json` (the supplementary observations file of the `import-parameters` row in s8). It adds ParameterDefinitions with Origin `componentReference` (DataType `number` with Unit for single measured values, `text` for composite component descriptions), and further ParameterObservations on existing reference codes (for example `main-hoist-motor-power` from J526A0300 and manual table 1-2; `trolley-motor-power` 275 from manual tables 1-1 / 1-4 beside 275 J526A00 and 270 J526A0400, U-02 stays an unresolved conflict). Differing observations are unresolved conflicts handled by the existing ParameterValue rules (for example `mh-service-crane-capacity` 10 t J526A1600 vs 12 t manual 1.6.1).

- **ParameterObservationSource** (child of ParameterObservation, 1..n): ObservationId; Ordinal; DocumentId (FK Document when registered) + DocumentNumber (drawing number or manual code, e.g. `J526A0300`, `ZPMC-MM-CH1`, `CAVOTEC-SC-121216-ME2a`); PdfPage (null when not applicable); Locator nvarchar(100) null (e.g. "main data", "table 2-13", "J526A0104 trolley rail"). One observation is one value supported by one or more references; the first reference also fills the observation's DrawingNumber / PdfPage for compatibility. Verification adds `read_from_manual`.
- **Document** Kind adds `sourceManual` for the supplied manuals (ZPMC Maintenance Manual for CICT 12 STS Cranes chapters, Cavotec reel manuals); `sourceDrawing` keeps the drawings. The reference file registers every cited document with its title and repository path; the import registers them as protected source documents (s3.9).
- **ParameterGroup**: Code (PK string, e.g. `main-hoist`, `trolley-rails`); EquipmentModelId; Title; SortOrder; Origin (`componentReference` / `admin`). **ParameterGroupMember**: GroupCode, ParameterCode, SortOrder (a parameter may be in several groups). **ParameterGroupTarget**: GroupCode, TargetType (`area` = scene container key without the `container.` prefix, `node` = scene semantic key of a position or hotspot), TargetKey. Targets are explicit keys of the bound model version, validated at import against the model manifest; a renamed key needs an explicit Admin mapping like any other key (s10).
- Display: an isolated area shows the groups targeting it; a part shows the groups targeting its semantic key; a sub-mechanism shows the groups targeting any of its parts. Every row shows its effective value with its references; an unresolved conflict shows all observations and, for Admin, "Resolve with a reason". Groups never change position identity, history or classification.

### 3.9 Protected documents

**Document**: Id; Kind (`sourceDrawing`, `referencePhoto`, `workEvidence`, `modelAsset`; V2 adds `facPhoto` and `facPhotoThumbnail`, s17.8); OriginalFileName (sanitized display name <= 200); StorageKey (server-generated, immutable, never exposed); ContentType (validated); ByteLength; Sha256 (char(64)); PageCount null; DrawingNumber null; Title; State (`active`, `removed`); UploadedByProfileId or ImportBatchId; CreatedUtc. UQ (Kind, Sha256) WHERE Kind IN ('sourceDrawing', 'referencePhoto') so the same drawing is imported once (FILE04).

**DocumentLink**: Id; DocumentId; TargetType (`equipmentModel`, `equipment`, `positionTemplate`, `partPosition`, `parameterObservation`, `sceneNode`); TargetId/TargetKey; PdfPage null; Note. Links from the drawing register are "reference" links to the model family, not installed-component assignments.

Rules: originals are immutable (a new revision is a new Document); evidence belongs to one job (JobAttachment); every content read goes through the authorization pipeline (FILE01); allowed evidence types are JPEG, PNG and PDF verified by signature, maximum 20 MiB each (configurable); source imports also accept the drawing-set PNG/JPEG rasters and exclude `Thumbs.db`, `~$*` and other non-source files. V2: FAC photos follow their own stricter rules (JPG/PNG only, 10 MiB, re-encoded, s17.8) and their own feature checks (s14.4); EQ special-job photos remain work evidence under the rules above.

### 3.10 Scene models, versions, nodes and bindings

**SceneModel**: Id; Code (UQ, e.g. `cict-j526a-sts-scene`); EquipmentModelId (FK); Name.

**SceneModelVersion**: Id; SceneModelId; Version (int, UQ per model); Status (`draft`, `validated`, `active`, `retired`); AssetDocumentId + ManifestDocumentId (protected storage); AssetSha256; ManifestSha256; GeneratorName/Version/SourceCommit; Units (`m`); BoundsJson; TriangleCount; ValidationReportJson; RegisteredUtc; ValidatedUtc/ByProfileId.

**SceneNode** (one row per manifest node; immutable for a version): SceneModelVersionId + NodeKey (PK); Kind (`position`, `hotspot`, `container`, `decorative`); MainCode/SubCode (classification, null for containers/decorative); ParentNodeKey; Label; Pickable; PickPriority; ModesJson; ProvenanceJson; BoundsJson; CameraHintJson.

**EquipmentSceneBinding**: Id; EquipmentId; SceneModelVersionId; Status (`draft`, `active`, `superseded`); ValidationReportJson; ActivatedByProfileId; ActivatedUtc; RowVersion. Alternate key (Id, EquipmentId). UQ (EquipmentId) WHERE Status = 'active'.

**SceneBindingEntry**: BindingId; EquipmentId; NodeKey null; PartPositionId null; SubInstanceId null (for hotspots); Source (`exactKey`, `adminMapping`, `noVisual`); Note. Composite FKs share the one EquipmentId column: (BindingId, EquipmentId) -> EquipmentSceneBinding alternate key (Id, EquipmentId); (PartPositionId, EquipmentId) -> PartPosition alternate key (Id, EquipmentId); (SubInstanceId, EquipmentId) -> SubMechanismInstance alternate key (Id, EquipmentId). An entry that binds another equipment's position or sub instance is therefore impossible in the database. CHECK: exactly one of PartPositionId and SubInstanceId is set. UQ (BindingId, NodeKey) WHERE NodeKey IS NOT NULL; UQ (BindingId, PartPositionId) WHERE PartPositionId IS NOT NULL.

Detailed behaviour: s10.

### 3.11 User profiles (local projection of central identities)

**UserProfile**: ProfileId (PK; the value issued in `cict:binding:eq-maintenance:local_user_id`); PortalSubjectId (UQ, immutable; the token `sub`); UserName; NormalizedUserName (UQ); DisplayName; Email null; IsActive; PortalProjectionRevision (bigint); PortalStateHash (char(64)); CreatedUtc; UpdatedUtc.

**UserProfileRole**: (ProfileId, RoleCode) PK; RoleCode in the four role codes only (`eq-maintenance:admin`, `eq-maintenance:management`, `eq-maintenance:eq-team`, `eq-maintenance:fac-team`; V2 adds the fourth); GrantedUtc.

**ProvisioningEvent** (append-only): Id; ProfileId; SubjectId; Outcome (`created`, `updated`, `unchanged`, `rejected`); Revision; StateHash; RolesJson; Active; CorrelationId; OccurredUtc; FailureCode.

Contract rules: s7.

### 3.12 Audit and idempotency

**AuditEntry** (append-only; the application never updates or deletes it; the runtime database login is granted INSERT/SELECT only on this table in P12): Id (bigint identity); OccurredUtc; ActorProfileId null (null for provisioning/import); ActorSubjectId null (also null for provisioning/import: a convergence call names only its target, which stays in EntityId and the ProvisioningEvent, never in the actor columns; R03 F5); Action (dotted code, e.g. `job.complete`, `status.change`, `installation.void`, `catalog.sub.deactivate`, `parameter.resolve`, `scene.binding.activate`, `provisioning.converge`); EntityType; EntityId; EquipmentId null; CorrelationId; IdempotencyKey null; Reason null; BeforeJson null; AfterJson null (bounded; no secrets, tokens or file contents).

Material changes that must write AuditEntry rows in the same transaction: every status change; job create/edit/start/return/complete/cancel/reopen/correct; replacement line commit/amend/void; installation create/close/void/baseline; attachment add/remove; catalogue, type, model, applicability, template, equipment, instance and position changes; model association; parameter resolution/override; scene version registration/validation and binding activation; provisioning convergence; every import batch. V2 adds: Access matrix changes (`access.change`); CMMS settings, equipment mappings, value mappings and every sync run outcome (`cmms.*`); automatic status changes (actor null, `SyncRunId` in AfterJson); spare-part designation, expected life, due-soon window and every register action (`sparepart.*`); FAC master-list create/edit/deactivate/reactivate, import confirm, progress update, Done today/this week, undo, hold/release, photo add/remove, cycle correction, Admin due date and FAC settings/list changes (`fac.*`); and every Excel export (`export.generate` with the filter, row count and feature, no file content). U1 round 6 adds the display switch of a special job (`job.display`) and of a FAC job (`fac.job.display`), each with before/after `showOnDashboard` and the optional reason.

**IdempotencyRecord**: (ActorProfileId, Key) PK (Key = client UUID); Operation (e.g. `job.complete`); TargetId; RequestHash (sha256 of the canonical request body + route); ResponseStatus; ResponseBodyJson; CreatedUtc; ExpiresUtc (default +30 days, D-27). Inserted in the **same** transaction as the change it records (s8).

## 4 Lifecycles and allowed transitions

### 4.1 Job work status

```mermaid
stateDiagram-v2
  [*] --> Pending: create (writer)
  [*] --> Current: create with initialStatus=current (writer)
  Pending --> Current: start (writer)
  Current --> Pending: return to pending (writer)
  Pending --> Completed: complete (writer) - already-performed work
  Current --> Completed: complete (writer)
  Completed --> Current: reopen (Admin, reason) - installations stay committed
  Completed --> Completed: correct (Admin, reason)
  Pending --> Cancelled: cancel (creator EQ Team or Admin, reason)
  Current --> Cancelled: cancel (creator EQ Team or Admin, reason) - reopened job only Admin and only without committed lines
  Cancelled --> [*]
```

`Cancelled` is the separate cancellation marker (WorkStatus keeps `pending`/`current`), shown as a state here for clarity. A reopened job (ReopenCount > 0) is "previously completed" and keeps the protections of invariant J6 while it is `current` or `pending`.

| From | Command | To | Allowed roles | Conditions / refusal |
| --- | --- | --- | --- | --- |
| - | create | pending or current | Admin, EQ Team | equipment active; target valid (J1); reason not needed |
| pending / current | edit | same | Admin, EQ Team | `version`; equipment immutable; target may change within the equipment. With committed, non-voided lines (reopened job, J6): kind cannot become `repair` (409 `job_has_committed_replacements`) and the new target must still contain every committed line's position (409 `committed_lines_outside_target`) |
| pending | start | current | Admin, EQ Team | |
| current | returnToPending | pending | Admin, EQ Team | |
| pending / current | complete | completed | Admin, EQ Team | completion date <= today (Asia/Colombo) and >= 2000-01-01; completion note required; `replacement` jobs need >= 1 line counting new lines **plus** the job's committed, non-voided lines (a reopened job may be re-completed with zero new lines); `repair` jobs take no lines; reopened-job rules in s5.3; Idempotency-Key |
| pending / current | cancel | cancelled marker | Admin (any job); EQ Team (only `CreatedByProfileId` = caller) | reason required; EQ Team on another creator's job: 403 `not_job_creator`. Previously completed job (ReopenCount > 0): EQ Team 409 `job_previously_completed`; Admin only when no committed, non-voided line remains, else 409 `job_has_committed_replacements` (J6) |
| pending / current, previously completed | correct | same | Admin | reason; s5.3 line amendments and line voids only (new lines are added by re-completing); job completion fields are not edited until re-completion |
| completed | cancel | - | nobody | 409 `job_completed` (use correction) |
| completed | edit | - | nobody | 409 `job_completed` (Admin uses correct) |
| completed | reopen | current | Admin | reason; committed lines and installations unchanged; ReopenCount + 1 |
| completed | correct | completed | Admin | reason; rules s5.3 |
| cancelled | any | - | nobody | 409 `job_cancelled` |

Moving a card on the jobs board calls exactly these commands; there is no separate board-only rule (s7).

### 4.2 Operational status

- Allowed current values: `readyForOps`, `isolated`, required explicitly. Admin/EQ Team may change either with `eq.work`; Management/FAC Team cannot. Admin registration/activation requires a selection and first event atomically.
- Isolated needs a reason; Ready reason optional. Related job must include the equipment under current single/shared-scope rules and be uncancelled.
- Request carries expectedCurrentStatusChangeId; mismatch -> 409 status_changed, same value -> 422 status_unchanged. Retired equipment rejects changes (409 equipment_retired). Unknown/legacy/null values -> 422 invalid_status. No implicit initial Ready.
- Apply equipment current fields and actor/time/history in one transaction, with existing idempotency/concurrency conventions. Values persist across reload/restart/date boundaries/work/FAC/part events. No expiry, automatic source or Back to automatic.
- Future legacy conversion needs explicit human selection with preserved old events/IDs; no production migration or deletion is authorized here.

### 4.3 Other lifecycles

| Entity | States | Transitions (Admin only) |
| --- | --- | --- |
| Equipment | active, retired | retire (reason; no open jobs), reactivate (reason) |
| Main/sub definition | active, inactive (+ reserved) | deactivate, activate, define-reserved |
| EquipmentModel | draft, active, retired | activate (requires confirmed applicability review), retire (no new associations) |
| PositionTemplate | draft, confirmed, deactivated | confirm, deactivate, edit while draft |
| Mechanism instance | active, deactivated | deactivate (positions below must be deactivated first), activate |
| PartPosition | draft, active, deactivated | confirm, deactivate, reactivate, delete only as s11 |
| SceneModelVersion | draft, validated, active, retired | validate, activate (only through equipment binding), retire |
| EquipmentSceneBinding | draft, active, superseded | validate, activate (supersedes previous) |

## 5 Completion, quantities and corrections

### 5.1 Completion transaction (JOB04-JOB08, JOB10, JOB11)

All steps run in one database transaction inside the EF execution strategy (D-28). Any failure rolls everything back, including the idempotency record.

1. Look up `IdempotencyRecord (caller, key)` (fast path for a retry after an earlier commit; no lock). Found with the same RequestHash -> return the stored response with header `Idempotent-Replayed: true`, change nothing. Found with a different hash -> 422 `idempotency_key_reused`.
2. Read the job `WITH (UPDLOCK, HOLDLOCK)`. The lock is held until commit, so concurrent completions of the same job are serialized here.
3. **Re-check `IdempotencyRecord (caller, key)` now that the job lock is held**, as a separate statement before any version or state check. A same-key request that waited on the lock (double-click, client retry after timeout while the first attempt was still running) now reads the winner's committed record: same RequestHash -> replay with `Idempotent-Replayed: true`; different hash -> 422 `idempotency_key_reused`. Only when no record exists: refuse if `version` differs (409 `version_conflict`), if cancelled (409 `job_cancelled`) or already completed (409 `job_already_completed`, body includes the job so a client whose earlier attempt succeeded can show it).
4. Validate completion fields and the line set: no duplicate positions within the request, and none at a position that already holds a committed, non-voided line of this job (reopened job) (422 `duplicate_position`, naming the existing line); each position belongs to the job's equipment (422 `target_not_in_equipment`), is `active` (422 `position_not_active`) and lies in the job target subtree (422 `position_outside_job_target`); kind/quantity rules (s5.2); for a `replacement` job the new lines plus the job's committed, non-voided lines number >= 1 (422 `lines_required`); every new line's ReplacedOn and every committed, non-voided line's ReplacedOn is <= CompletedOn (422 `replacement_after_completion`).
5. Read all line positions `WITH (UPDLOCK, HOLDLOCK)` in ascending Id order (deadlock avoidance). For each line: the position's current open installation(s) must match `expectedCurrentInstallationId` (409 `installation_changed`, returns the current installation); ReplacedOn must be >= the latest non-voided event date (409 `out_of_order_installation`).
6. For each new line: create ReplacementLine (`committed`), InstallationEvent (Sequence = LastEventSequence + 1), the new Installation, close/reduce the removed installation; update PartPosition.LastEventSequence. Committed lines of a reopened job are not touched.
6a. (V2, S22, SP02) For each new line whose position has IsMajorSparePart = 1: write the spare-part register in the same transaction (s16.4): upsert SparePartCondition from the line (condition `replaced`, replaced date = line ReplacedOn, brand = Manufacturer, model/part number = ModelOrPartNumber, serial = SerialNumber, remarks = the line's optional `conditionRemarks`, LastSource `jobCompletion`, LastJobId, LastReplacementLineId, Revision + 1) and append one SparePartConditionHistory row with the previous and new values. The "pre-filled condition form" of SOW V2 s4.3 edits these same line fields; there is no second copy that could disagree. A failure here rolls back the whole completion (job, lines, events, installations, register, audit, idempotency record).
7. Update the job (WorkStatus `completed`, completion fields), add JobStatusEvent, write AuditEntry rows (for a re-completion the before snapshot carries the previous completion fields), update Equipment.LastActivityUtc, insert the IdempotencyRecord with the response body.
8. Commit. The step-3 re-check covers same-key races on the same job. A unique-key violation on the IdempotencyRecord primary key at commit can still occur when the same caller sends the same key concurrently for a **different** job (the job lock does not serialize those); it is caught: the transaction is rolled back, the winner's record is read and replayed if its RequestHash matches, else 422 `idempotency_key_reused`. A parallel request with a different key loses on the job `version`/state check in step 3.

Every other command that takes an `Idempotency-Key` and locks an aggregate (start, return to pending, cancel, reopen, correction, status change, attachment add/remove) uses the same order: fast-path lookup, lock, re-check under the lock, then version/state checks. Revision 7 applies the same order to retained spare-part, FAC and Access commands with their existing aggregate locks; no CMMS or Back to automatic command remains.

Admin corrections at a major-spare-part position (s5.3) that void a committed line, amend its ReplacedOn, or amend the manufacturer, part number or serial of the line that installed the current item recompute the register from the position's non-voided events in the same transaction and append a SparePartConditionHistory row with source `correction` (s16.5).

Test-only fault injection (JOB08) is an `ICompletionFaultInjector` registered only in the integration-test host; the production registration is a no-op that cannot be configured.

### 5.2 Serialized versus quantity positions (JOB10)

| Aspect | `serialized` position (motor, brake, reducer, drum, wheel, sheave, PLC cabinet, structural member) | `quantityLot` position (rope set and similar multi-item positions) |
| --- | --- | --- |
| Installed record | One Installation, quantity 1 `ea`, serial optional | One or more open lots, each with InstalledQuantity/RemainingQuantity and the position's UOM |
| Line modes | `full` only | `full` (removes all open lots, installs one new lot) or `partial` (removes `removedQuantity` from the lot named by `expectedCurrentInstallationId`, installs a new lot) |
| Quantity validation | Quantity must be 1 and UOM `ea` | Quantity > 0 with the position's UOM; partial `removedQuantity` <= that lot's RemainingQuantity; when NominalQuantity is known, the open known total after the event must not exceed it |
| Nothing tracked yet | Line declares the removed item Unknown (or a known description/serial) and installs the new item; no opening installation is invented | Same; the open known total may be below nominal ("partly known") |
| Display | "Installed: <item>, serial <s or Unknown>, since <date>" | "Known installed: 2 of 4 rope (2 unknown)" style summary with each lot |

Illustrative example (quantities invented for the example only, not drawing facts): a rope position with NominalQuantity 4 `rope`, no tracked lots. Job A completes `full` with quantity 4: event 1, lot L1 (4). Job B completes `partial`, removing 1 from L1 and installing 1: event 2, L1 remaining 3, new lot L2 (1). Current known installed = 4 in two lots. Voiding job A's line later is refused because event 2 depends on L1 (s5.3).

### 5.3 Admin corrections and reopen (JOB09, HIS03)

Every correction is one transaction with a mandatory reason, creates one JobCorrection, writes before/after AuditEntry rows and returns the corrected job. Allowed items:

| Item | Rule |
| --- | --- |
| Job fields (title, description, priority, planned date, responsible person, completion note, completion date) | Allowed; completion date must stay >= every committed line's ReplacedOn and <= today; kind may change to `repair` only if no committed lines remain |
| Amend line/installation attributes (item description, manufacturer, part number, serial, note, removed-item description) | Allowed at any time; the event order is unaffected |
| Amend line ReplacedOn | Allowed only if it stays between the neighbouring non-voided events' dates at that position and <= the job completion date |
| Amend line quantity | Allowed only if no later non-voided event at that position consumed the lot this line installed |
| Void a committed line | Allowed **only if its event is the latest non-voided event at the position**. Effect: event `VoidedByCorrectionId` set, the installation it created becomes `voided`, the installation/lot it closed or reduced is restored. If a later event exists: 409 `later_installation_exists` listing the blocking events; the later work must be corrected first. The voided rows remain visible in history |
| Add a line to a completed job | Same validation as completion steps 4-6 (append-only; refused with 409 `out_of_order_installation` if a later event exists at that position; 422 `duplicate_position` if the job already holds a committed line there). Not offered on a reopened (uncompleted) job: its new lines are added by re-completing it |
| Move a line to another position | Void + add in the same correction; both rules apply |

Reopen sets WorkStatus `current` with a reason and leaves every committed line, event and installation unchanged; reopening never reverses an installation. The previous completion fields (CompletedOn, CompletionNote, CompletedUtc, CompletedByProfileId) are recorded in the `reopened` JobStatusEvent and the AuditEntry before snapshot; they stay on the job, displayed as "previously completed", until re-completion replaces them. Completed work cannot be cancelled.

Reopened job (J6) rules:

| Command on a reopened job | Rule |
| --- | --- |
| Edit (EQ Team or Admin) | Title, description, priority, planned date, responsible person allowed. Kind cannot become `repair` while committed, non-voided lines exist (409 `job_has_committed_replacements`). A target change must keep every committed line's position inside the new target subtree (409 `committed_lines_outside_target`) |
| Cancel | EQ Team: 409 `job_previously_completed`. Admin: allowed with reason only when no committed, non-voided line remains; else 409 `job_has_committed_replacements` with the line list and a pointer to the correction path |
| Re-complete (EQ Team or Admin) | s5.1. Zero new lines are accepted when the job already holds >= 1 committed, non-voided line. CompletedOn must be >= every committed, non-voided line's ReplacedOn (422 `replacement_after_completion`). A new line at a position already holding a committed line of this job: 422 `duplicate_position` (that line is changed only by Admin correction). Committed lines and their events are never re-created or re-dated |
| Correct (Admin) | Line amendments and line voids per the table above (latest-event rule unchanged); no new lines (use re-completion); job completion fields are not edited until re-completion |

A reopened job with committed lines keeps appearing in scoped history through those lines (s9) while it is open, so the installation events it created stay explained.

### 5.4 Manual back-entry of past work (B-07, D-32)

B-07 allows earlier work to be entered manually as completed jobs with past business dates. Because events at a position are append-only in date order (I2), the order of entry matters:

1. **Normal procedure.** Enter historical work for a position in chronological order, oldest first, before newer work is recorded there. Back-entry before or shortly after go-live, position by position, avoids any conflict. Back-dated work at a position that has no later event is accepted like any completion.
2. **Older work discovered after a newer event exists.** The completion is refused with 409 `out_of_order_installation`, naming the later event. Re-entering the work as a `repair` job without lines is not a substitute, because it would hide a physical replacement. To record the older replacement, Admin performs a date-order re-entry: (a) void the later line(s) at that position, latest first, through corrections on their jobs (each void is audited and stays visible as voided history); (b) complete the older replacement job; (c) re-add the later line(s) through corrections on their jobs with the original values (oldest first). Each step is its own transaction, so between steps the position briefly shows the intermediate state; Admin does this when no other work is being recorded at that position.
3. Nothing is overwritten: voided and re-added lines both stay in history with their correction records (JOB09, HIS03).

Impact: correct, but laborious for a position with several later events. Stage 1 accepts this limit; an "insert earlier event" operation that re-sequences a position is not provided, because it would rewrite the derived installation state of later events (I1). If manual back-entry in arbitrary order turns out to be common, a later stage may add it (DECISIONS D-42).

### 5.5 Required test cases for committed work and idempotency (P07)

| Case | Expected | Acceptance |
| --- | --- | --- |
| EQ Team creator cancels a reopened replacement job holding committed lines | 409 `job_previously_completed`; job, lines, events unchanged | JOB12, JOB09 |
| Admin cancels a reopened job holding committed lines | 409 `job_has_committed_replacements`; after Admin voids the lines (latest-event rule) the cancel succeeds and history keeps the voided rows | JOB12, JOB09 |
| Edit a reopened job: kind to `repair` / target to a subtree excluding a committed line | 409 `job_has_committed_replacements` / 409 `committed_lines_outside_target` | JOB09, JOB03 |
| Re-complete a reopened replacement job with zero new lines | 200 completed; no new event; previous completion fields in audit | JOB09 |
| Re-complete with CompletedOn before a committed line's ReplacedOn | 422 `replacement_after_completion` | JOB09 |
| Re-complete with a new line at a position already committed in the job | 422 `duplicate_position` | JOB09, JOB05 |
| Two simultaneous completions with the same key | Exactly one completion; the second response is the stored one with `Idempotent-Replayed: true` (not 409) | JOB06 |
| Older replacement entered after a newer one at the same position | 409 `out_of_order_installation`; date-order re-entry (s5.4) then succeeds with full audit | JOB09, HIS03 |

## 6 Server role matrix (exact)

V2 (B-15, S19): four Portal roles. The token's role codes, after `CictEng.Auth` restricts them to the EQ audience, are `eq-maintenance:admin` (EQ & FAC Asset Management Admin), `eq-maintenance:management` (Management), `eq-maintenance:eq-team` (EQ Team) and `eq-maintenance:fac-team` (FAC Team). A user with several roles receives the union of their permissions. None of them is PortalAdmin, and none can alter central identities or grant Portal roles. The P01 three-role table is superseded by this one (DECISIONS "P01B supersessions").

Each permission below is an **Access-matrix feature** (s14). The Portal role sets the ceiling; the matrix can switch a role's toggleable cells on or off but never above the ceiling. "Fixed" = always on for that role; "Toggle (default)" = Admin can switch it in Admin > Access; "No" = above the ceiling, cannot be switched on.

| Feature key | Permission (requirement s4.1 row) | Admin | EQ Team | FAC Team | Management |
| --- | --- | --- | --- | --- | --- |
| `eq.fleet.view` | Read EQ Fleet tab and equipment detail (crane view), hierarchy, parameters, drawings, model assets | Fixed | Fixed | Toggle (on) | Toggle (on) |

| `eq.work` | Create special jobs, edit/start/return Pending/Current work, complete jobs and replacement lines, cancel own uncompleted jobs, manually update Ready for OPS or Isolated with persistent audit/history, add spare parts to an equipment's register and update spare-part condition (U1-C21, s16.3), attach EQ work evidence, remove own evidence while the job is uncompleted, set the "Show on dashboard / 3D" switch of any special job (U1-C26, J7) | Fixed | Fixed | No | No |
| `eq.work.admin` | Correct or reopen completed EQ work, cancel any uncompleted job, void register entries, record a baseline as Admin (D-36), remove any evidence with reason | Fixed | No | No | No |
| `fac.dashboard.view` | Read FAC Dashboard (including TV mode), the FAC photo thumbnails it shows and the read-only detail of an active job opened from a dashboard row (SOW V2 5.5.7, D-140); not the FAC Jobs list, the full cycle list or the FAC export | Fixed | Toggle (on) | Fixed | Toggle (on) |
| `fac.jobs.view` | Read FAC Jobs tab, job detail, timeline, previous cycles, FAC photos | Fixed | Toggle (on) | Fixed | Toggle (on) |
| `fac.work` | Update FAC progress, Done today / Done this week, hold/release, completion photos and job picture, undo own last update the same day, remove own photo the same day, set the "Show on dashboard" switch of any FAC job of any kind (U1-C26, F7) | Fixed | No | Fixed | No |
| `fac.oneTimeJobs.add` | Add FAC one-time jobs (and edit own one-time job before any progress) | Fixed | No | Toggle (on) | No |
| `fac.masterList.manage` | Add, edit, deactivate and reactivate FAC master-list jobs (all kinds) | Fixed | No | Toggle (off) | No |
| `fac.work.admin` | Correct FAC cycles and updates, set an Admin due date, remove any FAC photo, with reason | Fixed | No | No | No |
| `export.excel` | Export filtered lists to .xlsx (only lists of tabs the user can view) | Fixed | Toggle (on) | Toggle (on) | Toggle (on) |
| `admin.access` | Admin pages: EQ settings (equipment, models, catalogue add/edit, positions add/edit, applicability, specifications add/edit and values, bindings, spare-part types, expected life and register adjustments (U1-C22), CMMS mapping, job-type mapping, sync times and health), FAC settings (master list, import, lists, settings), Access matrix, raw audit, user profiles | Fixed | No | No | No |
| central identity / Portal role administration | Alter central identities or grant arbitrary Portal roles | No endpoint exists | No | No | No |

Rules:

- R1 Only the "Toggle" cells are stored (AccessPolicyEntry, s14.2). Fixed and "No" cells are compiled into the application; a stored row for a non-toggleable cell is ignored by the evaluator and refused by the API (422 `access_cell_not_toggleable`). The matrix therefore cannot give Management or FAC Team an EQ write, EQ Team or Management a FAC write, or anyone `admin.access` (ACC03), and cannot switch any Admin right off.
- R2 Write features imply nothing about view features and vice versa; an endpoint states every feature it needs (API s2). A user can export only lists of tabs whose view feature they hold, so `export.excel` never widens what is readable (FAC12).
- R3 Resource rules stay on top of the feature check: EQ Team cancels only jobs it created and never a reopened job (J6); evidence removal by the uploader only while the job is uncompleted; FAC undo/photo removal only by the author on the same business day; state rules from s4, s15, s16, s17.
- R4 Every request is first checked for an active, correctly bound local profile (s7), then for the feature, then for resource rules. Management's denial is server-side for every unsafe method, including attachments, FAC photos, exports it is not allowed and Admin endpoints (AUTH03, FAC11); hidden buttons and hidden tabs are not authorization (s14.4).

## 7 Central subject and local profile contract

- The trust anchor is the token `sub` (Portal subject UUID) plus `cict:binding:eq-maintenance:local_user_id` (EQ ProfileId), both issued by Identity from its convergence ledger. EQ never accepts a profile ID, subject or role from a browser request body, query or header, and never matches people by display name or email.
- Request authorization (pattern of `SafetyAccessAuthorizationHandler`): parse `sub` and the binding claim as canonical lowercase UUIDs; load the UserProfile where ProfileId = binding **and** PortalSubjectId = sub; require IsActive; require the set of EQ role claims to equal the profile's roles exactly. Any failure -> 403 `access_not_ready` (or 401 if unauthenticated). The token's `cict:pwd_change_required = true` never reaches EQ with EQ claims, because Identity issues no app audiences in that state; EQ then sees a token without its audience and returns 401.
- Provisioning convergence `PUT /eq-maintenance/internal/provisioning/users/{subjectId}` (API s5) receives the full desired state (subject, expected local ID, desired revision, desired state hash, user name, display name, email, role codes, active). Rules, identical to the Safety implementation so Identity's `HttpAppConvergenceConnector` echo checks pass:

| Situation | Result |
| --- | --- |
| No profile for subject, no expected local ID | create profile (new ProfileId), roles, `created` |
| No profile but expected local ID supplied | 409 `local_user_missing` |
| Profile exists, expected local ID differs | 409 `local_user_mismatch` |
| Desired revision < applied revision | 409 `stale_revision` (stale updates cannot override current state, AUTH04) |
| Same revision, same hash, same state | `unchanged` (idempotent retry) |
| Same revision, different hash or state | 409 `revision_hash_conflict` / `revision_state_conflict` |
| Higher revision | update fields and replace roles, `updated` |
| Normalized user name owned by another subject | 409 `username_conflict` |
| Active with no role, unknown role code (anything outside the four codes of s3.11), duplicate roles, malformed hash (not 64 lowercase hex) | 400 `invalid_provisioning_request` |
| Active = false | profile deactivated; history references remain |

Convergence runs in a SERIALIZABLE transaction; a unique-key race on first creation is retried once and becomes idempotent for the same subject (Safety pattern). Exactly one profile per subject persists (AUTH04). The response echoes subject, local ID, applied revision/hash, user/display name, email, roles and active flag exactly.

## 8 Concurrency and idempotency rules

| Situation | Mechanism | Response |
| --- | --- | --- |
| Two edits of the same job/equipment/definition/position from the same version | `rowversion` compared with request `version` | Second gets 409 `version_conflict` with `current` representation and its new `version` (JOB07) |
| Status change racing another status change | `expectedCurrentStatusChangeId` + UPDLOCK on equipment | 409 `status_changed` with current status |
| Two completions of the same job (double-click, retry after timeout) with the same key | IdempotencyRecord in the same transaction, re-checked after the job UPDLOCK is granted and before the version check (s5.1 step 3) | One completion; the repeat, whether it arrives after the commit or waits on the lock while the first attempt runs, returns the stored response (`Idempotent-Replayed: true`), never 409 (JOB06) |
| Two completions of the same job with different keys | job version/state under UPDLOCK | One wins; other 409 `version_conflict` or `job_already_completed` |
| Same caller sends the same key concurrently for two different jobs | IdempotencyRecord primary key at commit (s5.1 step 8) | One commits; the other is rolled back and gets 422 `idempotency_key_reused` |
| Two different jobs replacing the same position concurrently | UPDLOCK on PartPosition + `expectedCurrentInstallationId` + UQ (PartPositionId, Sequence) | One commits; the other 409 `installation_changed`; the user reviews the new current item |
| Key reused with a different body | RequestHash | 422 `idempotency_key_reused` |
| Retry after the idempotency record expired | job state | 409 `job_already_completed` (never a duplicate) |
| Transient SQL failure / deadlock | EF execution strategy retries the whole unit | Safe, because the idempotency record and the change commit together |
| Two authorized manual status commands from the same version | aggregate lock, recheck expectedCurrentStatusChangeId and idempotency | One commits; other receives 409 without losing history |
| (V2) Two Sync now requests, or Sync now during a scheduled run | single-run lock (s15.5) | One run; the second request returns 202 with `alreadyRunning: true` and the running run's ID (ZM01) |
| (V2) Two spare-part register actions on one position | UPDLOCK on PartPosition + `version` of SparePartCondition (+ `expectedCurrentInstallationId` for Record replacement) | 409 `version_conflict` / `installation_changed` |
| (V2) Two FAC updates of one cycle (double submit, two users) | Idempotency-Key per tap/submit; UPDLOCK on the FAC job then the cycle; `cycleVersion` | Same key: replay. Different key, stale version: 409 `version_conflict` with the current cycle. Quantity beyond the remainder: 422 `quantity_exceeds_remaining`. Cycle already completed: 409 `cycle_already_completed` (FAC05, FAC07) |
| (V2) Two Admins editing the Access matrix | AccessPolicyVersion `version` | 409 `version_conflict` with the current matrix |

## 9 History semantics (S07, HIS01-HIS05)

V2 (S07, S08, B-16): these scoped, de-duplicated history queries are served to the **EQ Jobs tab** (special-jobs part, opened directly or through "Open in Jobs" from the crane view, s18.1). Their rules below are unchanged. The crane view no longer shows history: its right panel uses the current-state read model of s18.1, which never returns installation events, status changes, corrections or job progress; since U1 round 6 (U1-C23, D-155) its Projects/Special tab also lists the completed special jobs of the scope as the allowlisted current-state projection (completion date only). Spare-part condition history (s16.6) and CMMS daily-job history (s15.3) are separate Jobs-tab parts with their own queries.

All history queries take `equipmentId` and a scope; the target must belong to that equipment (else 422 `target_not_in_equipment`). Cancelled jobs are excluded unless `includeCancelled=true`. Each job appears **once** per query result, with `matchingLines` listing only its committed lines that fall inside the selected scope.

| Scope | Jobs included (de-duplicated by Job.Id) | Other sections |
| --- | --- | --- |
| equipment | every job of the equipment | operational status changes; summary counts |
| main (instance M) | jobs with MainInstanceId = M (direct main, sub and part targets under M) **or** having a committed line whose position's MainInstanceId = M | - |
| sub (instance S) | jobs with SubInstanceId = S **or** a committed line whose position's SubInstanceId = S | - |
| part (position P) | jobs with PartPositionId = P **or** a committed line at P (exact position only; a same-named position in another sub/rope category never leaks in) | installation events at P (including voided, marked) and the current installation(s) |

Sections (D-40): `openJobs` (pending/current, ordered by PlannedOn then CreatedUtc), `completedJobs` (ordered by CompletedOn desc, CompletedUtc desc, Id; cursor-paged), `installationEvents` (part scope; Sequence desc), `statusChanges` (equipment scope; Sequence desc; also available from the status-history endpoint). Job progress (JobStatusEvent) and corrections are included per job. Empty results return empty arrays plus `emptyState: "noWorkRecorded"`; the API never returns a health, originality or "never replaced" assertion (HIS04).

## 10 Model contract (S04-S07)

### 10.1 Concepts

- **SceneModel / SceneModelVersion**: the 3D representation of one EquipmentModel (initially `CICT-J526A-STS`, version 1). A version is immutable once registered.
- **Manifest node**: an entry in the version's `manifest.json`, identified by a semantic **node key**. Kinds: `position` (represents one maintainable position), `hotspot` (a qualified location marker for a sub mechanism whose exact geometry is not established), `container` (a spatial grouping such as the machinery house, trolley or portal frame), `decorative` (unclassified visual geometry such as rails or quay reference).
- **Equipment binding**: per equipment item and model version, the explicit mapping `node key -> PartPosition.Id` (or `-> SubMechanismInstance.Id` for hotspots). History is always keyed by the position/instance ID, never by node key, mesh name, runtime UUID, array offset or instance index.

### 10.2 Semantic key grammar and stability

- Grammar: lowercase ASCII segments `[a-z0-9]+(-[a-z0-9]+)*` joined by `.`; 2-12 segments; total <= 128 characters. First segment is the assembly domain (`structure`, `boom`, `hoist`, `trolley`, `trolley-drive`, `boom-hoist`, `gantry`, `reeving`, `headblock`, `spreader`, `machinery-house`, `electrical`, `cabin`, `access`, `auxiliary`, `emergency`). Containers use the `container.` prefix (for example `container.machinery-house`), so a container key can never collide with a position key.
- Examples from the brief (`hoist.drive.motor.a`, `gantry.bogie.waterside.a`, `structure.portal.waterside.leg.a`) illustrate the scheme only; P03 derives actual keys and counts from the drawings.
- A node key that has been bound to an active position must keep the same meaning in every later version of that SceneModel. A renamed or split node needs an explicit Admin mapping at binding time (s10.5).

### 10.3 Manifest schema (version 1)

```json
{
  "schemaVersion": 1,
  "modelCode": "cict-j526a-sts-scene",
  "equipmentModelCode": "CICT-J526A-STS",
  "version": 1,
  "units": "m",
  "axes": { "up": "+Y", "x": "+X toward waterside along the boom", "z": "along the rails (gantry travel)" },
  "origin": "top of waterside rail on the crane transverse centreline",
  "generator": { "name": "eq-model-generator", "version": "x.y.z", "sourceCommit": "<git sha>", "three": "0.186.1" },
  "asset": { "file": "scene.glb", "sha256": "<64 hex>", "bytes": 0, "triangles": 0, "drawCallsEstimate": 0 },
  "bounds": { "min": [0, 0, 0], "max": [0, 0, 0] },
  "nodes": [
    {
      "key": "hoist.drive.motor.a",
      "kind": "position",
      "label": "Main hoist motor A",
      "parentKey": "container.machinery-house",
      "classification": { "main": "01", "sub": "011" },
      "gltfNodeNames": ["hoist.drive.motor.a"],
      "instancing": null,
      "pickable": true,
      "pickPriority": 50,
      "modes": ["technical"],
      "provenance": { "kind": "approximate-location", "sources": [{ "drawing": "J526A0300", "pdfPage": 1, "note": "layout position; vendor shape simplified" }] },
      "bounds": { "min": [0, 0, 0], "max": [0, 0, 0] },
      "cameraHint": null
    }
  ],
  "instanceMaps": [{ "gltfNodeName": "gantry.wheels.instanced", "instanceKeys": ["gantry.wheel.ws-a.1", "..."] }]
}
```

Provenance kinds: `measured` (dimension read from a source), `drawing-derived` (computed from read dimensions), `estimated` (visual estimate, declared), `approximate-location` (hotspot placed in a documented area). Approximate and estimated nodes are labelled as such in Technical mode.

### 10.4 Registration validation (AdminCli `register-scene-version`, VIS09)

A version is stored as `draft` and becomes `validated` only if all checks pass: schema valid; units `m`; asset sha256/bytes match; every `gltfNodeNames` entry exists exactly once in the GLB and every GLB node carrying `userData.nodeKey` appears in the manifest; keys unique and grammatical; parent keys exist and contain no cycles; `position`/`hotspot` nodes carry a classification whose sub code exists in the catalogue under that main code; `container`/`decorative` nodes carry no classification; position bounds are finite and non-empty (thin items are allowed but flagged for minimum-extent fitting); hotspot nodes have a point and radius; instance maps cover every instance exactly once; the GLB contains no external URIs; the overall bounds are plausible for the declared family (sanity range, e.g. rail gauge 30 m between rail nodes; overall height derived from drawing dimensions, never set to the 63 m total lift). The report records triangle count, draw-call estimate and asset size against the brief's budgets.

U2-C07 adds the provisional RTG workbench revision 2.8 as ZP12-1874 scene version 1. The validator applies shared integrity, catalogue and budget checks, then the appropriate family geometry checks. The RTG source manifest and asset retain their workbench SHA-256 values and draft qualification. The local demo prepares 291 RTG templates and applicable submechanisms for the nine area markers. The 89 separately checksummed specification observations retain their RTG model scope, source locations and qualifiers.

### 10.5 Equipment binding validation and activation (VIS05)

Admin requests `validate` for (equipment, scene version); the server proposes entries and reports problems; `activate` stores them atomically and supersedes the previous active binding.

| Rule | Check |
| --- | --- |
| B1 | QC or RTG equipment has a **verified** association to the validated or active scene version's EquipmentModel of the same equipment type. Activation rechecks eligibility under the equipment lock shared with model-association changes. A refusal keeps the prior active binding and the draft. |
| B2 | Proposals are made only by **exact** equality of node key and PartPosition.SemanticKey; no fuzzy, label, order or index matching |
| B3 | Every active position appears exactly once: bound (`exactKey` or `adminMapping`) or explicitly `noVisual` with a note (it stays reachable through the tree) |
| B4 | A bound node exists in the version with kind `position` (hotspot for sub-instance entries) and its classification sub code equals the position's sub definition code |
| B5 | A node is bound to at most one position of this equipment |
| B6 | Compared with the previous active binding, the report lists changed nodes, orphaned positions (previous node missing), newly unbound nodes and `noVisual` positions. Activation is refused while any orphan is unresolved |
| B7 | Activation changes no position, installation, job or history row; history stays on position IDs |
| B8 | Bindings of two equipment items to the same version are independent; shared geometry never shares history (HIS01) |

### 10.6 Overall and Technical modes (S06)

| Aspect | Overall mode | Technical mode |
| --- | --- | --- |
| Appearance | Normal CICT appearance: red structure, light machinery house, named major assemblies | Enclosures (`container` meshes flagged `enclosure`) transparent (about 15 % opacity, no depth write) and **not pickable**; internals (`modes` contains `technical`) shown |
| Pickable | Major assemblies and visible positions | Internal positions and hotspots |
| Labels | Major assembly labels with decluttering by priority | Position labels; "Approximate"/"Estimated" badges from provenance; source-linked parameters in the panel |
| Status | Equipment status badge outside the geometry; selection/work overlays with a legend | same |

### 10.7 Picking policy

1. Raycast against pickable meshes only (enclosures are excluded in Technical mode).
2. For the nearest hit, walk up the object's ancestors to the first object with a `nodeKey` (or resolve `instanceId` through `instanceMaps`).
3. If that node is a bound `position` -> select the part. If it is a bound `hotspot` -> select its sub instance. If it is a `container` -> select nothing in the maintenance hierarchy; focus the container and list the positions it contains grouped by mechanism, without assigning them its identity. If it is `decorative` or unbound -> no maintenance selection and an "Not a maintenance position" hint.
4. Pointer and keyboard/tree selection use the same navigation; background clicks do not clear selection while a job form has unsaved changes (normal unsaved-changes prompt).

### 10.8 Focus and union bounds

- Part: bounds of its node (union of its glTF nodes).
- Sub: union of its bound positions plus its hotspots.
- Main: union over its sub instances (s9 scope rule mirrored spatially).
- Empty or hidden members are ignored. Thin items (ropes) use a minimum extent of 0.5 m per axis before fitting. If the union is empty, the camera does not move and the panel says the selection has no visual representation. Distances are clamped to the scene bounds; a running transition is cancelled by a newer selection or a drag; reduced motion makes the fit instant.

### 10.9 Fallback

For QC and RTG, unavailable WebGL, context loss, an asset or manifest failure (401/403/404, checksum or schema), or a missing eligible model or binding shows the reason in the viewer area. The tree, breadcrumb, technical sheet, history and permitted work remain usable (VIS07, VIS08). ES uses its 3D-unavailable type thumbnail. Each scene binds only through its own equipment model family.

### 10.10 Spatial containers versus coded mechanisms

A container (for example `container.machinery-house`, which contains hoist, trolley-drive, boom-hoist, electrical and auxiliary positions) is a spatial group only. It has no classification code, no PartPosition and no history. Selecting it never creates a main mechanism and never assigns its children a shared maintenance identity (s3).

## 11 Stable keys and deletion/deactivation rules (frozen for stage 1)

| Item | Stable identifier | May change | Never changes | Removal |
| --- | --- | --- | --- | --- |
| Main/sub definition | Code (string) | Name, description (audited, prior kept; `061`/`062` names fixed, U1-C22); active flag | Code, parent | Deactivate only |
| Equipment type | Code | Name, sort | Code | Deactivate (no new equipment) |
| EquipmentModel | Code | Name, description, applicability, templates (TemplateRevision) | Code, type | Retire |
| PositionTemplate | (model, SemanticKey) | Everything while draft | Key after any instantiation | Deactivate; delete only while draft and never instantiated |
| Equipment | Id | Code (unique, audited), name, known attributes, model association | Id, type | Retire; hard delete only when it has no instances in use, jobs, status changes, attachments or bindings (audited) |
| Mechanism instance | Id | State | Equipment, definition, parent | Deactivate |
| PartPosition | Id | DisplayName; SemanticKey and ancestors (same equipment) only while `draft` with no references (U1-C22); kind/UOM only before history | Id, equipment; ancestors and SemanticKey from confirmation (`active`); kind after history | Deactivate; delete only while `draft` with no references |
| Installation / InstallationEvent | Id; (position, Sequence) | Attributes via correction (audited) | Sequence, kind, position | Void by correction only (latest event rule) |
| Job | Id, Number | Fields while uncompleted; Admin correction afterwards | Equipment, Number, CreatedBy | Cancel (uncompleted) only; never deleted |
| ReplacementLine | Id | Attributes via correction | Job, position (move = void + add) | Void by correction |
| OperationalStatusChange | Id, (equipment, Sequence) | Nothing | Everything | Never; a wrong status is followed by a new change |
| ParameterObservation | Id | Nothing | Everything | Never (a mistaken Admin observation is marked superseded by a value with reason) |
| (U1-C22) ParameterDefinition | Code | Admin-entered rows: Label, Unit, Condition, Stage1Use, mechanism link (audited, prior kept); reference rows: nothing | Code, Origin | Never deleted |
| ParameterValue | Id | New current value supersedes old | Old rows | Superseded, kept |
| Document | Id, Sha256, StorageKey | Title/links | Content, key, hash | Mark removed (content retained) |
| SceneModelVersion / SceneNode | (model, Version), (version, NodeKey) | Status | Asset, manifest, nodes | Retire |
| EquipmentSceneBinding | Id | Status | Entries once active | Superseded |
| UserProfile | ProfileId, PortalSubjectId | Names, email, roles, active (by convergence only) | ProfileId, subject | Deactivate only |
| AuditEntry, JobStatusEvent, JobCorrection, ProvisioningEvent, IdempotencyRecord | Id | Nothing (IdempotencyRecord expires) | Everything | Never (expiry purge for IdempotencyRecord only) |
| (V2) AccessPolicyEntry | (RoleCode, FeatureKey) | IsOn (toggleable cells only) | Keys | Never deleted; switched off |




| (V2) SparePartType | Code | Name, default life, active flag (audited, prior kept, U1-C22) | Code | Deactivate (retired: not offered for new designations or additions; designated positions keep it) |
| (V2) SparePartCondition | PartPositionId | Through register actions, job completion and corrections only | Position | Never; undesignating hides it from the register, history kept |
| (V2) FacDiscipline, FacJobType, FacFrequency | Code | Name/label, sort, active, interval (frequency: affects cycles opened afterwards only) | Code | Deactivate (no new jobs) |
| (V2) FacJob | Id, Number, (SourceRow, SourceSplitIndex) for imported jobs | Master fields (s17.2) with audit; State | Id, Number, Origin, import key | Deactivate / close; never deleted (S23) |
| (V2) FacCycle | Id; (FacJobId, Sequence) | Quantities/dates via updates, undo and Admin correction (prior values kept) | Job, Sequence, period | Void (undo of a completion, import re-run) |
| (V2) FacPhoto | Id, DocumentId | State (`removed`, `replaced`), caption | Content, uploader | Mark removed (content retained, not served to non-Admin) |

## 12 Imports, reference data and fixtures

| Import (AdminCli, explicit) | Source | Behaviour |
| --- | --- | --- |
| `import-mechanisms` | `documents/prompt-pack/reference/mechanisms-approved.json` (+ checksum of `mechanisms-original.txt`) | Verifies counts (16/43/41/2, no main 10, string codes) before writing. Per code: missing -> create; present and unchanged -> no-op; source changed and no Admin edit since import (current values hash = ImportedValuesHash) -> update; Admin-edited and source differs -> **conflict reported, nothing changed** unless the operator passes an explicit per-code resolution `keep-admin` or `take-source`. Report lists created/updated/unchanged/conflicts (ADM05) |
| `import-parameters` | `major-parameters.json` plus the supplementary observations file `assets/reference/qc-component-parameters.json` (U1-C68: component definitions, observations with ParameterObservationSource references, groups and group targets, source-document register; also carries the U-02 manual observation) and the additional observations in SOURCE_MAP s5.3 | Creates the `CICT-J526A-STS` EquipmentModel as `draft` if absent (no equipment association). Observations only; no ParameterValue for conflicts; repeat import is a no-op by the unique key |
| `import-drawings` | operator-supplied folder path (the as-built set) + `drawing-register.json` | Checksums against the register, skips `Thumbs.db`, `~$*` and unregistered files unless explicitly listed, de-duplicates by sha256, copies into protected storage, creates reference DocumentLinks to the model family |
| `register-scene-version` | `artifacts/models/<model>/<version>/` | s10.4 |
| `seed-fixtures` | U1 equipment register (D-385) | **Disposable databases only** (ARCHITECTURE s10). Creates `QC01..14`, `RTG01..46`, `ES01..07` in type and numeric order, with the code as the name and `DataOrigin = developmentFixture`. Each member has an explicit initial manual status. QC01 and QC02 share a model template and receive distinct position IDs. The other 65 start without model associations. Matching prior development fixtures are renamed in place so their equipment IDs and history persist. |
| `seed-demo` | U1 overlay in `assets/demo/u1-records.json`, drawing observations and the bundled FAC job list | **Disposable databases only** (D-389, D-406–D-407). Runs after `seed-fixtures`. Registers/promotes the approved QC and draft RTG scenes and replays records through Admin, work, status, technical data, FAC and file services in one locked transaction. Pre-commit refusal rolls back the database and removes newly written protected files only. A verified association without confirmed scene/template positions is instantiated through the confirmed templates, without replacing existing equipment or position identity. Work and schedule dates are relative to the Asia/Colombo seed date. A completed `ReferenceImportBatch` (`fixtures`, `U1 development records`) makes repeats return `noChange` without writes. |

| (V2) FAC master-list import | `documents/prompt-pack/reference/fac-job-list.json` bundled with the release as a read-only resource (checksum recorded), or an Admin-uploaded file in the same schema version 1 | In the app, Admin only, preview then confirm (s17.9); not an AdminCli command and never run at startup. Creates FAC lists (disciplines, types, frequencies) when absent and FacJob rows with `DataOrigin = facImport` |


No import or seed runs at host startup. Reference imports never create equipment, statuses, installations or jobs, and never assign the J526A family to any equipment item (SRC06).

**Fleet quantity baseline (B-21 / D-198; U2-C05 / D-385):** the user confirmed 14 QC, 46 RTG and 7 ES units. The U1 prototype register and the disposable working-app register use those counts and corresponding business codes. Real equipment registration and model assignment remain Admin workflows. Fleet totals, TV pages, Admin, EQ Jobs, filters, type-scoped work and exports derive from the same Equipment records. Spare-part registration requires a confirmed position.

## 13 Invariant enforcement map

| Invariant | Database | Application | Test (phase) |
| --- | --- | --- | --- |
| Codes are strings; 16/43/41/2; no main 10 | nvarchar codes; UQ Code | importer count/checksum checks; API refuses code `10` | SRC01-SRC03 (P06) |
| Instance/position/job/line/status/attachment belong to one equipment and a consistent ancestor chain | composite FKs with EquipmentId; target CHECK | target validation with clear 422 errors | ADM03, JOB03, JOB05, JOB13 (P06/P07) |
| History belongs to positions, not templates or meshes | PartPosition.Id FKs from events/lines/jobs | binding rules B2-B8 | ADM02, HIS01, VIS05 (P06/P10) |
| One open installation per serialized position | filtered UQ | completion/correction rules | JOB04, JOB10 (P07) |
| No duplicate line per position per job | filtered UQ (JobId, PartPositionId) | duplicate check before write | JOB05 (P07) |
| Event order per position | UQ (PartPositionId, Sequence) | D-32 date rule; UPDLOCK; back-entry procedure s5.4 | JOB09, HIS03 (P07) |
| Committed work on a reopened job cannot be cancelled, re-kinded, moved out of target or duplicated | - | J6 and s5.3 reopened-job rules | JOB09, JOB12, JOB05 (P07; cases s5.5) |
| Atomic, retry-safe completion | single transaction; IdempotencyRecord PK | s5.1 including the step-3 re-check under the job lock | JOB06, JOB08 (P07; cases s5.5) |
| Status independent of jobs | no trigger/coupling | no job command touches status | JOB02 (P07) |
| Reason rules for status/cancel/correct/reopen | NOT NULL/CHECK where the state requires | validation | JOB12, JOB13, JOB09 (P07) |
| Management read-only | - | policies on every unsafe endpoint | AUTH03, FILE02 (P05/P07/P08) |
| Audit for material changes | AuditEntry insert-only grants | same-transaction writes | JOB02, ADM06, HIS03 (P07/P11) |
| Fixtures excluded from release | DataOrigin column | AdminCli guards; package check | OPS05 (P12) |
| (V2) Access matrix never widens a ceiling; enforced on routes, API, exports and files | only toggleable cells stored; CHECK (RoleCode, FeatureKey) in the toggleable set | compiled ceiling table; evaluator ignores non-toggleable rows; every endpoint/export/file declares its feature; SPA fallback route check (s14.4) | ACC01-ACC05, FAC11, AUTH03 (P06, P11) |


| (V2) Failed/partial sync changes nothing | one transaction per run | fail-closed parser; failure recorded separately (s15.6) | ZM02 (P07B) |
| Manual two-status persistence | required explicit status, actor and history | no automatic writer/expiry; version check | AM05, AM06, JOB02, JOB13 |
| (V2) Replacement completion and register atomic | same transaction; UQ (PartPositionId, Revision) on register history | s5.1 step 6a | SP02, JOB08 (P07) |
| (V2) Prediction never invents a date | no stored prediction column | computed from ReplacedOn / CommissionedOn and life; null if either unknown (s16.2) | SP03 (P07) |
| (V2) FAC progress never exceeds quantity | CHECK CompletedQuantity <= TargetQuantity; UQ open cycle per job | UPDLOCK; 422 `quantity_exceeds_remaining` | FAC06, FAC07 (P08B) |
| (V2) Next due from recorded completion dates | DueOn stored per cycle with DueBasis | s17.4 rules; corrections recompute the following cycle only | FAC03, FAC04 (P08B) |
| (V2) FAC import idempotent until first progress | UQ (SourceRow, SourceSplitIndex) WHERE DataOrigin = 'facImport' | preview hash; lock on progress (s17.9) | FAC01, FAC02 (P08B) |
| (V2) EQ and FAC records separate | no FK between FAC and EQ tables | - | ACC01 (R02B review) |

## 14 Sections, navigation and the Access matrix (V2: S18, S19)

### 14.1 Sections, tabs and landing

- Display name **EQ & FAC Asset Management** everywhere a user sees the app name (top bar, page titles, Portal tile, No-access page). Technical identifiers are unchanged: application code `eq-maintenance`, base path `/eq-maintenance`, API `/eq-maintenance/api/v1`, audience `urn:cict-eng:eq-maintenance` (B-14).
- Two sections with their own tabs, plus the shared Admin. Each tab is gated by one view feature (s6):

| Section | Tab | View feature | Contents |
| --- | --- | --- | --- |
| EQ | Fleet | `eq.fleet.view` | Fleet overview; equipment detail (crane view) opens from it |
| EQ | Jobs | `eq.jobs.view` | Revision 7 three tabs: Spare parts condition (first/default, U1-C69); Projects/Special; EQ status (s18.2) |
| FAC | Dashboard | `fac.dashboard.view` | Moving management board (s18.4), TV mode |
| FAC | Jobs | `fac.jobs.view` | My work, board/list, job detail (s18.5) |
| (shared) | Admin | `admin.access` | EQ settings, FAC settings, Access |

- A section is shown when at least one of its tabs is permitted; the section switch (EQ | FAC) is hidden when only one section is permitted. Admin appears only with `admin.access`.
- Landing (D-90): the SPA stores the last used section/tab route path (path only, no query values, no record data) in browser `localStorage` under `eq-maintenance:last-route:<profileId>` and opens it if it is still permitted. Otherwise the role default: a user whose roles are only FAC Team lands on FAC Dashboard; any user holding Admin, Management or EQ Team lands on EQ Fleet (a user with EQ Team and FAC Team lands on EQ Fleet). If that tab is switched off, the first permitted tab in the order EQ Fleet, EQ Jobs, FAC Dashboard, FAC Jobs. No permitted tab: the No-access page. Storage failure (private window, blocked storage) falls back to the role default. The server stores nothing, so Management stays read-only.
- No-access page (ACC05): when the effective feature set (s14.3) contains no view feature and not `admin.access`, `GET /session` still succeeds (it needs only an authenticated, bound profile) and returns `noAccess: true`; the SPA shows "No access - contact the EQ & FAC Asset Management Admin". Every data endpoint returns 403 `feature_disabled`.

### 14.2 Entities

**AccessPolicyVersion** (single row, Id = 1): Version (int, starts at 1, +1 per saved change set); UpdatedUtc; UpdatedByProfileId; RowVersion. Its RowVersion is the concurrency token of the whole matrix.

**AccessPolicyEntry**: (RoleCode, FeatureKey) PK; IsOn (bit); UpdatedUtc; UpdatedByProfileId. CHECK: (RoleCode, FeatureKey) is one of the toggleable cells of s6 (the thirteen cells: `eq.fleet.view` and `eq.jobs.view` for FAC Team and Management; `fac.dashboard.view` and `fac.jobs.view` for EQ Team and Management; `fac.oneTimeJobs.add` and `fac.masterList.manage` for FAC Team; `export.excel` for EQ Team, FAC Team and Management - so at most thirteen rows). No row = the compiled default. No migration seeds rows.

**AccessPolicyChange** (append-only): Id; PolicyVersion (the version the change produced); RoleCode; FeatureKey; OldIsOn (effective value before, including the default); NewIsOn; Reason (optional, <= 500); ActorProfileId; OccurredUtc. One row per changed cell; also written to AuditEntry (`access.change`).

### 14.3 Evaluation

For a request with token roles R (already restricted to the four codes and matched to the profile, s7):

`Effective(R) = union over r in R of { f | Ceiling(r, f) = Fixed } union { f | Ceiling(r, f) = Toggle and (Entry(r, f).IsOn if a row exists, else Default(r, f)) }`

Ceiling and Default are the compiled table of s6. A cell with Ceiling "No" contributes nothing whatever the database holds. The evaluator reads the matrix from an in-process cache keyed by AccessPolicyVersion.Version; a saved change replaces the cache in the saving process immediately, and every process re-reads the version at most every 15 seconds (a cheap single-row read), so a change applies to every request within 15 seconds and to the visible UI within 60 seconds (s14.5). The effective set is computed per request and never stored in a cookie or token.

### 14.4 Enforcement points

| Surface | Rule |
| --- | --- |
| API endpoints | Every endpoint declares the feature(s) it needs (API s2). Missing feature: 403 `feature_disabled` if the role ceiling allows it but the matrix switched it off; 403 `forbidden_role` if no held role's ceiling allows it |
| Exports | Need `export.excel` **and** the view feature of the exported list (s19) |
| Files | Source drawings, reference photos and model assets: `eq.fleet.view`. EQ work evidence: `eq.jobs.view` (it belongs to the EQ Jobs tab's special-job records; Repair-R02B, D-139). FAC job pictures and completion photos (full and thumbnail): `fac.jobs.view`, or `fac.dashboard.view` for photos of active jobs shown on the dashboard (the dashboard's population, D-140; U1-C26 excludes jobs whose "Show on dashboard" switch is off, D-159). Removed FAC photos: `fac.work.admin` only. Checked on every content request; an unknown, guessed or forbidden ID is 404 `not_found` or 403 as above, never a storage path |
| Page routes | The SPA fallback (ARCHITECTURE s5) maps the route prefix to its view feature (`/eq/fleet`, `/eq/equipment` -> `eq.fleet.view`; `/eq/jobs` -> `eq.jobs.view`; `/fac/dashboard` (including the read-only job detail `/fac/dashboard/jobs/{jobId}` a dashboard row opens, D-140) -> `fac.dashboard.view`; `/fac/jobs` -> `fac.jobs.view`; `/admin` -> `admin.access`). A signed-in user without the feature receives the SPA shell with HTTP **403** (the SPA renders "This tab is not available for your role"); a signed-in user with it, or a request without a valid session (the session client then handles sign-in), receives 200. The shell contains no record data |
| Session | `GET /session` returns the effective features, the visible sections/tabs and the landing route; it is a presentation hint, never authorization |

### 14.5 Change, audit and propagation

- Only Admin (`admin.access`) changes the matrix, through one atomic command carrying the matrix `version` (409 `version_conflict` on a stale version). A request containing a non-toggleable cell is refused as a whole with 422 `access_cell_not_toggleable` listing the cells (ACC03). An unchanged cell writes nothing.
- Each saved change set increments AccessPolicyVersion, writes AccessPolicyEntry rows, AccessPolicyChange rows (actor, time, old -> new) and AuditEntry rows in one transaction (ACC02).
- Propagation within 60 seconds (ACC02): server side within 15 seconds (s14.3); the SPA re-reads `GET /session` every 60 seconds (Admin-independent constant) and immediately after any 403 `feature_disabled`, then hides tabs that disappeared and navigates away from a tab that is no longer permitted.

## 15 CMMS removed and manual EQ status retained

Revision 7 withdraws the former connector/import/schedule/mapping/job-type/unmatched/automatic-override entity and algorithm requirements. S20 verifies complete removal; S21 is defined by sections 3.3, 3.7 and 4.2 above. No CMMS runtime account, HTTP client, background job, active table relationship or source dependency is required. No phase discovers a live external schema.

Historical imported rows/events/evidence are retained without altering identities or pretending they are manual events. Any implementation retention/migration plan is explicit and non-destructive; obsolete tables need not enter the new working-app schema. Existing prototype fixtures are not production seed data. P07B verifies the revised boundary locally without external access.

## 16 Spare-part condition register (V2: S22)

### 16.1 Designation and expected life

**SparePartType**: Id; Code (nvarchar(32), UQ, immutable, e.g. `hoist-motor`, `wire-rope-main-hoist`); Name; DefaultExpectedLifeMonths (int null, 1..600); IsActive; SortOrder; RowVersion. Admin-maintained; no seed list (types and lives are Admin decisions, not drawing facts).

- (U1-C21) Adding a part to the register is no longer Admin-only: EQ Team and Admin (`eq.work`) add an active, not-yet-designated position of one active equipment with its type, optional life override and first condition in one transaction ("Add spare part", s16.3). Admin keeps the types and their default life, type and life changes per position, and undesignation (`admin.access`, `PUT /admin/equipment/{id}/positions/{positionId}/spare-part`). This supersedes SOW V2 s4.6 / APPROVED_REQUIREMENTS where only Admin marks major spare parts.
- (U1-C22) Admin adds, renames and retires SparePartTypes; a retired type is refused for new designations and additions (422 `validation_failed`, field `sparePartTypeId`) while designated positions keep it. Each type change is audited with the prior values.
- Template level: PositionTemplate.SparePartTypeId (s3.2). Instantiation copies it into PartPosition.IsMajorSparePart/SparePartTypeId (Admin can adjust per equipment afterwards, SP01). Changing a template later never changes existing positions (T1).
- Position level: IsMajorSparePart, SparePartTypeId, ExpectedLifeMonthsOverride (s3.4). Each equipment has its own register over its own position instances (P1): two QCs from one template keep independent registers (SP01).
- Effective expected life = ExpectedLifeMonthsOverride ?? SparePartType.DefaultExpectedLifeMonths ?? unknown.
- Undesignating a position hides it from the register; its condition row and history stay and reappear if it is designated again.

### 16.2 Prediction and flags (computed at read, never stored, D-108)

- Base date: Condition `replaced` -> ReplacedOn; Condition `original` -> Equipment.CommissionedOn; Condition not recorded -> none.
- Next predicted replacement = Base date + effective expected life in calendar months (s1). Null when the base date or the life is unknown: the UI shows "No prediction (commissioning date unknown)" / "(expected life not set)" / "(condition not recorded)" and **never** a fabricated date (SP03).
- Flags (today = BusinessDay(now)): `overdue` when today > predicted; `dueSoon` when predicted - today <= EqSettings.SparePartDueSoonDays (default 90) and not overdue; none otherwise. The value is labelled "Calendar estimate from expected life, not a condition assessment" (s5).

**EqSettings** (single row, Id = 1): SparePartDueSoonDays (int, default 90, 1..365); FleetRefreshSeconds (default 60, D-15); RowVersion.

### 16.3 Register actions (direct updates)

All need `eq.work`, take an Idempotency-Key and the condition `version`, lock the position (UPDLOCK), and append a SparePartConditionHistory row.

| Action | Precondition | Effect on installation identity (s3.5) | Register |
| --- | --- | --- | --- |
| Add spare part (U1-C21, `eq.work`) | Equipment active (409 `equipment_retired`); position belongs to it (422 `target_not_in_equipment`), is `active` (422 `position_not_active`) and not yet designated (409 `already_major_spare_part`); SparePartType active (422); life override 1..600 or null (422); condition `original` only when the position has no non-voided installation event (else 409 `position_has_installation_history`), `replaced` with ReplacedOn <= today and >= the latest non-voided event date (422 `date_in_future` / 409 `out_of_order_installation`), or `keep` (only when an installation is already recorded) | `original`: as Record Original; `replaced`: as Record replacement (closes the current installation); `keep`: none | Sets IsMajorSparePart, SparePartTypeId, ExpectedLifeMonthsOverride and the first condition in ONE transaction; one history row with source `registerAdd` (BeforeJson = the previous register state or null). Nothing is saved on any refusal |
| Record Original | Position designated; no non-voided installation event at the position (else 409 `position_has_installation_history`); no recorded condition (else 409 `condition_already_recorded`, D-515) | Creates a `baselineRecorded` event and installation (InstalledOn null = unknown; never the commissioning date) with the entered item description, brand (Manufacturer), model/part no. and serial | Condition `original` |
| Record replacement | Position designated, active; `expectedCurrentInstallationId` matches (409 `installation_changed`); ReplacedOn <= today and >= the latest non-voided event date, or for a workbook part without events the workbook's latest date / the corrected date (409 `out_of_order_installation`, D-32, D-515; below that D-515 floor: approval request or Admin / approver with a reason, D-528) | Creates a `conditionReplacement` event (I5) that closes the current installation (or declares the removed item Unknown) and installs the new item. Serialized: quantity 1 `ea`; quantityLot: `full` replacement of all open lots (partial lot changes go through a special job) | Condition `replaced`, ReplacedOn |
| Amend current | Position designated; current installation exists | Amends attributes (description, brand, model/part no., serial) of the current installation, audited; no event | Same condition; changed fields; remarks |
| Edit remarks | Position designated | none | Remarks only |
| Void latest entry (Admin, `eq.work.admin`, reason) | The entry's event is the latest non-voided event at the position (else 409 `later_installation_exists`) | Voids that `conditionReplacement`/`baselineRecorded` event, restores the previous installation | Recomputed from remaining events; a workbook part left without events takes its state before the voided entry: a surviving earlier Edit current data, else the workbook's current values, plus a manual next date the voided entry cleared (D-514, D-520) |

Replacements done as real work should be recorded as Replacement special jobs; Record replacement exists for work already performed without a job (for example before go-live, B-07), and both paths produce one installation history.

### 16.4 Replacement special-job completion

Completion writes the register in the same transaction as the job, lines, events and installations (s5.1 step 6a, SP02). The completion dialog shows the condition form pre-filled from each line at a designated position; its brand, model/part number, serial and replaced date **are** the line's Manufacturer, ModelOrPartNumber, SerialNumber and ReplacedOn; its remarks are the line's optional `conditionRemarks`. A forced failure rolls back job, installation and condition together; a retry with the same Idempotency-Key replays the stored response and creates no second history row.

### 16.5 Derivation and corrections

- The register is the current-state view of the installation identity plus register-only fields (remarks; expected life lives on the position/type). Condition = `replaced` when the position's latest non-voided event is `replacement` or `conditionReplacement`; `original` when it is `baselineRecorded` and no replacement-kind event follows; not recorded when there is no non-voided event. ReplacedOn = business date of the latest non-voided replacement-kind event (for quantityLot positions also partial ones, flagged `partial`, D-107). Brand/model/serial = the current installation's values (for lots: of the latest installed lot).
- SparePartCondition stores this view for fast listing and is maintained in every transaction that changes the position's events or current installation attributes (completion, correction, register action); tests assert it equals the derivation (like I1).
- An Admin correction of a special job (s5.3) or a register void recomputes the view and appends a history row with source `correction` and the correction/reason reference.

### 16.6 Entities

**SparePartCondition** (one row per position that has ever been designated): PartPositionId PK + EquipmentId (composite FK -> PartPosition (Id, EquipmentId)); Condition (`original`, `replaced`, null = not recorded); ReplacedOn date null; ReplacedPartial bit; Brand; ModelOrPartNumber; SerialNumber; ItemDescription; Remarks (<= 2000); CurrentInstallationId; LastSource (`registerAdd` (U1-C21), `registerOriginal`, `registerReplacement`, `registerAmend`, `registerRemarks`, `jobCompletion`, `correction`); LastJobId null; LastReplacementLineId null; Revision (int); UpdatedUtc; UpdatedByProfileId; RowVersion. CHECK: Condition = `replaced` => ReplacedOn not null; Condition = `original` => ReplacedOn null.

**SparePartConditionHistory** (append-only, SP04): Id; PartPositionId + EquipmentId; Revision (UQ (PartPositionId, Revision)); Source (as LastSource, plus `designation` when Admin designates/undesignates or changes the life override, so prediction changes are explainable); BeforeJson; AfterJson (condition, dates, brand, model, serial, description, remarks, effective life); JobId, ReplacementLineId, InstallationEventId, JobCorrectionId (as applicable); Reason; ActorProfileId; OccurredUtc. Shown in the Spare parts part of the EQ Jobs tab only; the crane view shows the current row only (SP04).

## 17 FAC section (V2: S23-S26, S28)

The FAC section keeps its own records and statuses. A FAC job is never linked to EQ equipment, positions or special jobs, even for work on a crane (QC HVAC, RTG air conditioning; SOW V2 s2). FAC tables live in the same EQ database and schema `eq` with the prefix `Fac` (D-109).

### 17.1 Lists

| Entity | Columns | Notes |
| --- | --- | --- |
| **FacDiscipline** | Id; Code (UQ, immutable, e.g. `electrical`); Name; SortOrder; IsActive; RowVersion | Electrical, Mechanical, Civil from the import; Admin-extendable. Dashboard lanes = active disciplines in SortOrder |
| **FacJobType** | Id; Code (UQ, immutable: `inspection`, `service`); Name; Icon (`inspection`, `service`, `generic`); SortOrder; IsActive; RowVersion | Admin-maintained (SOW V2 s5.7) |
| **FacFrequency** | Id; Code (UQ, immutable); Label; Kind (`interval`, `runningHours`, `asRequired`); IntervalMonths (int null); IntervalDays (int null); CycleBasis (`period` for Daily and Weekly, `rolling` otherwise); SortOrder; IsActive; RowVersion | Seeded on the first FAC import confirm from the JSON `frequencies` list (12 entries: daily 1 d, weekly 7 d, monthly 1, quarterly 3, tri-annually 4, bi-annually 6, annually 12, 2/3/5 years 24/36/60 months, running hours, as required). CHECK: `interval` has exactly one of IntervalMonths/IntervalDays > 0; other kinds have neither. Daily = IntervalDays 1 + `period`; Weekly = IntervalDays 7 + `period`. An interval change affects cycles opened afterwards only |

### 17.2 FAC job (master list, S23)

**FacJob**

| Column | Notes |
| --- | --- |
| Id; Number | Number `FAC-nnnnn` from a SQL sequence; UQ; immutable |
| DisciplineId, TypeId | FK, required (active at creation) |
| Name | nvarchar(200), required |
| FrequencyId | FK null. Required for jobs created in the app; null only for imported rows whose frequency was blank or unparsed (rows 21, 55, 57): "Frequency not set", no due date, listed in Admin until completed (Q5) |
| Quantity | int >= 1, default 1 (units covered in one cycle) |
| Kind | `recurring` (default) / `oneTime` / `continuous`. CHECK: a `period` frequency only with `recurring` (422 `kind_frequency_mismatch`) |
| PicProfileId / PicName | a FAC Team user, or a typed name (<= 200), or neither; CHECK not both. Imported PIC text stays a typed name; no matching by name (s7 rule) |
| Mode | `inHouse` / `outsource` / null |
| LastDoneOn | date null: the opening value (import or add form) and afterwards the CompletedOn of the latest completed cycle (maintained, not typed, once a cycle has been completed in the app) |
| JobPictureId | FK -> FacPhoto null |
| Remarks | nvarchar(4000) null |
| State | `active` / `closed` (one-time or continuous job completed) / `deactivated` |
| IsOnHold, HoldReason, HeldSinceUtc, HeldByProfileId | current hold (s17.7) |
| DataOrigin | `facImport` / `user` / `developmentFixture` |
| ImportBatchId, SourceRow, SourceSplitIndex, ImportedValuesHash | imported jobs only; UQ (SourceRow, SourceSplitIndex) WHERE DataOrigin = 'facImport' (split index null is a distinct value via a computed column `ISNULL(SourceSplitIndex, -1)`) |
| ShowOnDashboard bit NOT NULL DEFAULT 1; DisplayChangedUtc null; DisplayChangedByProfileId null | U1-C26 (D-158): the shared "Show on dashboard" switch; imported and existing jobs are shown. Display only |
| CreatedByProfileId, CreatedUtc, UpdatedUtc; DeactivatedUtc/ByProfileId/Reason; ClosedUtc | |
| RowVersion | |

Calculated and never typed (S23): next due, completed and pending quantity, % complete, status, days overdue (s17.4, s17.11).

Invariants:

- F1 Jobs are deactivated, never deleted; a deactivated job keeps its cycles, timeline and photos and accepts no update until reactivated (409 `job_not_active`). A `closed` job reopens only by undo (s17.6) or Admin correction.
- F2 Editing master fields is allowed to `fac.masterList.manage` (all kinds) and, for a one-time job, to its creator with `fac.oneTimeJobs.add` while it has no progress. Name, discipline, type, PIC, mode, picture and remarks change freely (audited).
- F3 Quantity change: allowed when the new quantity >= the open cycle's CompletedQuantity (else 409 `quantity_below_progress`); the open cycle's TargetQuantity follows; reaching it does not auto-complete.
- F4 Frequency change: applies to cycles opened afterwards. If the open cycle has no progress, its DueOn is recomputed from LastDoneOn (when known) with the new interval; otherwise it keeps its DueOn.
- F5 LastDoneOn is editable by master-list editors only while the job has no cycle completed in the app; the open cycle's DueOn is recomputed when it has no progress. Afterwards it changes only through cycle completion, undo or Admin correction (next due always derives from recorded completion dates).
- F6 Kind change is allowed only while the job has no progress.
- F7 Display switch (U1-C26, D-158, D-159): `ShowOnDashboard` is set through its own command (API s4.23 `PUT /fac/jobs/{jobId}/display`, `fac.work`: FAC Team and Admin, any job of any kind and state; EQ Team and Management 403) with the job `version`; it changes no master field, cycle, progress or photo, adds a timeline entry (master-edit kind "Show on dashboard" with before/after and the optional reason), writes `AuditEntry` `fac.job.display` and increments FacDataVersion (s18.4). A hidden job is outside the dashboard population (s18.4, every block, TV mode included) and outside the dashboard-only reads of D-140 (job detail and photos return 404 to a caller holding `fac.dashboard.view` without `fac.jobs.view`). It stays in FAC Jobs (list, My work, board, detail, timeline, previous cycles), its export and the audit.

### 17.3 Cycles

**FacCycle**

| Column | Notes |
| --- | --- |
| Id; FacJobId; Sequence | UQ (FacJobId, Sequence) |
| Basis | `rolling` (all frequencies except Daily/Weekly, and every one-time/continuous job) / `period` (Daily, Weekly) |
| PeriodStart, PeriodEnd | `period` only: the business day (Daily) or Monday-Sunday week (Weekly); UQ (FacJobId, PeriodStart) WHERE Basis = 'period' |
| DueOn | date null |
| DueBasis | `lastDonePlusInterval` / `period` (= PeriodEnd) / `enteredAtCompletion` (running hours) / `adminEntered` / `none` |
| IntervalMonths, IntervalDays | snapshot used to compute DueOn |
| TargetQuantity | int >= 1 (job quantity when opened, F3) |
| CompletedQuantity | int; CHECK 0 <= CompletedQuantity <= TargetQuantity; = sum of the cycle's `active` updates |
| WorkState | `pending` (0) / `inProgress` (0 < qty < target, or qty = target awaiting confirmation) / `completed` / `voided` |
| CompletedOn | date null; = the latest WorkDate among the cycle's active updates when it completes |
| CompletedUtc, CompletedByProfileId | |
| OpenedReason | `jobCreated`, `import`, `previousCompleted`, `periodFirstUpdate`, `importRerun`, `adminCorrection` |
| OpenedUtc; VoidedUtc, VoidedReason | |
| RowVersion | the `cycleVersion` concurrency token |

Rules:

- C1 A `rolling` job has exactly one open (pending/inProgress) cycle while State = `active` and not completed: UQ (FacJobId) WHERE Basis = 'rolling' AND WorkState IN ('pending', 'inProgress'). Creating a job (app or import) opens cycle 1.
- C2 A `period` cycle row is created by the first update in its period (OpenedReason `periodFirstUpdate`). A period without a row is shown as Pending with 0 done. A period cycle not completed when its period ends is displayed as **Missed** in previous cycles (derived; no background job changes data at midnight).
- C3 Completing a cycle (s17.5) uses the latest active work date including the completing update as CompletedOn. It advances LastDoneOn when that date is newer:
  - recurring + `interval` + `rolling`: opens the next cycle Pending, DueOn = CompletedOn + interval (calendar months or days, s1), DueBasis `lastDonePlusInterval`;
  - recurring + `runningHours`: opens the next cycle Pending with DueOn = the `nextDueOn` given in the completing request (required, > CompletedOn, 422 `next_due_required`), DueBasis `enteredAtCompletion`;
  - recurring + `asRequired`, or frequency not set: opens the next cycle Pending without a due date;
  - recurring + `period`: no row is opened; the next period starts on its own;
  - `oneTime` or `continuous`: no next cycle; job State = `closed`.

### 17.4 Due dates and flags (Asia/Colombo, S24)

today = BusinessDay(now). For the current cycle c of an active job (rolling: the open cycle; period: the cycle of the period containing today, real or virtual):

| Item | Rule |
| --- | --- |
| Due date | rolling: c.DueOn (null when no last done date and no Admin date, as required, continuous without an Admin date, frequency not set, running hours before the first completion). period: PeriodEnd (Daily: today; Weekly: Sunday) |
| Overdue | rolling only: c not completed and DueOn < today; days overdue = today - DueOn. A period cycle is never overdue; it becomes Missed when its period ends |
| Due soon | c not completed and DueOn >= today and DueOn - today <= FacSettings.DueSoonDays (default 7). Every uncompleted current period cycle is due soon ("Due today" / "Due this week") |
| No due date | no flag; the reason is shown (for example "No due date until first completion or an Admin-entered date") (FAC04) |
| On time (completed cycle) | CompletedOn <= DueOn: "On time"; else "Late by n d"; no DueOn: "No due date". Missed period cycles show "Missed" |

Example checks for FAC03 (calendar rule s1): monthly completed 2027-01-31 -> due 2027-02-28; 2028-01-31 -> 2028-02-29; annually from 2028-02-29 -> 2029-02-28; a completion recorded at 23:59 Asia/Colombo (18:29 UTC) belongs to that Colombo date, one at 00:00 to the next.

### 17.5 Progress updates, Done today / this week and completion (S25)

**FacProgressUpdate** (append-only timeline entry): Id; FacJobId; FacCycleId; Kind (`progress`, `doneToday`, `doneThisWeek`, `importOpening`); Quantity (int >= 1); WorkDate (date); Note (<= 2000); CompletesCycle (bit); State (`active`, `undone`, `voidedByCorrection`); ActorProfileId (null for `importOpening`); RecordedUtc; IdempotencyKey; UndoneUtc; FacCorrectionId; PhotoCount.

Rules (need `fac.work`; Idempotency-Key; lock job then cycle):

1. The job must be `active` (409 `job_not_active`) and not on hold (409 `job_on_hold`).
2. Target cycle: rolling -> the open cycle, with `cycleVersion` (409 `version_conflict` with the current cycle). Period -> the cycle of the period containing WorkDate; only the current or the previous period is accepted (422 `date_outside_cycle`); a missing row is created; the request carries the `periodStart` it saw and the version when the row existed.
3. WorkDate <= today (422 `date_in_future`, FAC06); for rolling cycles WorkDate >= the job's previous completion date (422 `date_before_previous_completion`).
4. Quantity: `allDone` = the remainder; otherwise 1..remainder (422 `quantity_invalid` / `quantity_exceeds_remaining`, FAC06). Completed quantity never exceeds the job quantity (CHECK).
5. If the new total equals TargetQuantity, the request must carry `confirmCompletion: true` (else 409 `completion_confirmation_required` with the current cycle; the UI asks and resends). The cycle then completes (C3).
6. Done today (Daily) / Done this week (Weekly): one tap = an update of the current period's remainder with WorkDate = today and implied confirmation. If the period cycle is already completed: 409 `cycle_already_completed`, nothing counted twice (FAC05).
7. Photos: up to 5 staged uploads per update (s17.8; 422 `too_many_photos`), committed with the update.
8. The transaction writes the update, the cycle, the job (LastDoneOn, State), the next cycle, photos, AuditEntry, FacDataVersion + 1 (s18.4) and the idempotency record.

### 17.6 Same-day undo

- The author may undo **their own** latest `active` update on that job when BusinessDay(RecordedUtc) = today (403 `not_update_author`; 409 `undo_window_passed` the next day; 409 `not_latest_update` for an older one). `importOpening` entries cannot be undone (Admin correction instead).
- Effect: State `undone`; the cycle's CompletedQuantity decreases. If the update completed the cycle: the cycle returns to inProgress/pending and CompletedOn is cleared; the next cycle it opened is `voided` (allowed only if that cycle has no active update, else 409 `later_progress_exists`); LastDoneOn returns to the previous completion date; a `closed` job returns to `active`. Photos of the update are marked `removed` with reason "undo". All in one transaction with audit (FAC07).

### 17.7 Hold

**FacHoldEvent** (append-only): Id; FacJobId; Kind (`hold`, `release`); Reason (required for `hold`, 1-500; 422 `reason_required`); ActorProfileId; OccurredUtc. Needs `fac.work`. Hold sets FacJob.IsOnHold and HoldReason; release clears them. The cycle's WorkState is not changed, so release returns the job to its previous status (FAC08). Due flags stay computed while on hold. Progress is refused while on hold (D-111).

### 17.8 Photos (S26)

**FacPhoto**: Id; FacJobId; Purpose (`jobPicture`, `completion`); FacProgressUpdateId (completion only); DocumentId (re-encoded full image) and ThumbnailDocumentId (Document kind `facPhoto`, protected storage, ARCHITECTURE s9); Width; Height; Bytes; UploadedByProfileId; UploadedUtc; State (`active`, `replaced`, `removed`); RemovedByProfileId, RemovedUtc, RemovedReason.

**FacPhotoUpload** (staging, not a business record): Id; UploaderProfileId; StorageKey; Sha256; ContentType; Bytes; CreatedUtc; ExpiresUtc (+24 h); ConsumedUtc. Only its uploader can reference it; an expired or consumed upload is refused (422 `upload_invalid`). Unconsumed staging files and rows are purged after expiry (listed exception to the no-hard-delete rule: staging is never business data).

Rules: JPG/JPEG or PNG by extension **and** file signature; at most 10 MiB per file (413 `file_too_large`); decoded size limit 50 megapixels; the server re-encodes (metadata including location stripped), limits the long edge to 1920 px and makes a 320 px thumbnail (D-116); filenames from the client are display metadata only (traversal names are irrelevant to storage and are refused if they contain path separators or control characters). One active job picture per job; a new one marks the old `replaced`. Up to 5 completion photos per update. Removal: the uploader on the same business day (`fac.work`), or Admin with a reason (`fac.work.admin`); removed photos are recorded, keep their content, and are served to Admin only. Reading needs `fac.dashboard.view` or `fac.jobs.view` (FAC09).

### 17.9 Master-list import (S23, FAC01, FAC02)

Source: the bundled `fac-job-list.json` (schemaVersion 1; its `sourceSha256` identifies `Facility- Dashboard.xlsx`) or an Admin-uploaded file in the same schema (D-117). Only Admin (`admin.access`) imports.

1. **Preview** (writes nothing to FAC tables): validates the schema and counts (111 sheet rows, 114 jobs), maps each job to its saved form and opening state, and lists every issue: the JSON's per-row `issues` (`no-last-done-date`, `quantity-blank-import-as-1`, `split-from-multi-frequency-row`, `frequency-missing-or-unparsed`), the JSON's `knownSourceIssues` (rows 55/57 and 21 frequency, 80/82 quarterly vs sheet date, 12 passed next date, 14 hold, possible duplicates 35/50 and 38/39), and server checks (`completed-quantity-at-target-on-pending-row`, `replacement-character-in-text`, `sheet-next-date-ignored`, unknown discipline/type/frequency). For a re-run it also shows each key's action: `create`, `update`, `unchanged`, `conflict` (Admin-edited since import and the source differs) or `missingFromSource` (kept; Admin may deactivate). The response carries `previewHash` = sha256 of the canonical saved forms and actions.
2. **Confirm**: the request repeats the source and `previewHash`; the server recomputes the preview and refuses a mismatch (409 `import_preview_stale`). Conflicts need an explicit per-row resolution `keepAdmin` or `takeSource`; otherwise they are skipped and reported. In one transaction: create missing lists (disciplines, types, the 12 frequencies), create/update jobs keyed by (SourceRow, SourceSplitIndex), set opening state, write FacImportBatch and AuditEntry. Repeating the confirm with the same content creates no duplicate (FAC01).
3. **Re-run lock**: once any FacProgressUpdate other than `importOpening` exists on any imported job (active or undone), preview still works but confirm is refused with 409 `import_locked_by_progress` (FAC01). Before that, a re-run replaces the opening state of unchanged/updated jobs (old opening cycles `voided`, OpenedReason `importRerun`).

Field mapping (FAC02): discipline, type, name, frequency code and quantity from the JSON (`importQuantity`: a blank sheet quantity imports as 1); kind `recurring`/`one-time`/`continuous` -> `recurring`/`oneTime`/`continuous`; PIC -> PicName (typed); mode "In-house"/"Outsource" -> `inHouse`/`outsource`, blank -> null; `lastDone` -> LastDoneOn; remarks; blank values stay null. Sheet status, completed percentage, pending quantity and next date are **not** stored as typed values (`sheetNextDate` is ignored; rows 80/82 are recalculated as quarterly).

Opening state (D-118): last done known -> cycle 1 Pending, DueOn = LastDoneOn + interval (row 12 therefore shows Overdue unless Admin enters a newer date); sheet status Pending with a completed quantity -> cycle 1 In progress with one `importOpening` update of min(sheetCompletedQty, quantity) (row 2: 345 of 414); a quantity equal to the job quantity on a Pending row stays In progress awaiting confirmation and is flagged (row 14: 4 of 4); row 14's remark opens the job On hold with the remark as the hold reason (FacHoldEvent with actor null, "imported"); everything else -> cycle 1 Pending, no due date.

**FacImportBatch**: Id; SourceKind (`bundledReference`, `uploadedJson`); SourceFileSha256; SheetSha256; SchemaVersion; PreviewHash; CountsJson (created, updated, unchanged, conflicts, skipped, missingFromSource); ResolutionsJson; ConfirmedByProfileId; ConfirmedUtc. Only confirmed imports are recorded.

### 17.10 Admin correction and Admin due date

**FacCorrection**: Id, FacJobId, FacCycleId, required Reason, ActorProfileId, OccurredUtc and ItemsJson (entity, id, field, before, after). Requires `fac.work.admin`, Idempotency-Key and the cycle version. A successful correction advances the cycle version and records the prior values in ItemsJson and an entry in the audit log.

Admin may correct quantity, WorkDate, update state, CompletedOn, target quantity or the rolling cycle's due date. A completed cycle may reopen when its following cycle has no progress. The following cycle is then voided. Daily and weekly cycles keep corrected active work dates and effective completion dates inside their recorded period. Out-of-period corrections are refused atomically. A cycle may complete when the active updates total the target. The latest work date after the submitted corrections is the default completion date. For running-hours completion it is required, and C3 requires a successor `nextDueOn` strictly after that date before any completion or successor write.

The job's LastDoneOn follows its latest recorded completion date. The following cycle's interval-derived due date is recalculated when applicable. A change to an existing running-hours completion date must precede its following cycle's recorded due date when one exists.

Admin due date: sets the current cycle's DueOn with DueBasis `adminEntered` and a reason (the "Admin-entered date" of SOW V2 s5.2 for jobs without a last done date, continuous or one-time jobs).

### 17.11 Status shown for a job (used by FAC Jobs, Dashboard and exports)

For an active job with current cycle c:

| Status | Rule |
| --- | --- |
| On hold | job IsOnHold |
| In progress | c.CompletedQuantity > 0 and c not completed |
| Completed | period: c completed; rolling: c has no progress, a previous completed cycle exists, and c is neither overdue nor due soon ("Completed, next due <date>") |
| Pending | otherwise |

Closed jobs show Completed. Flags Overdue and Due soon (s17.4) are shown on top of the status (colour + icon + text). Completed and pending quantity and % complete come from c (completed: the cycle just completed when status is Completed).

### 17.12 Settings

**FacSettings** (single row, Id = 1): DueSoonDays (default 7, 1..60); DashboardRefreshSeconds (default 60, 30..600); DashboardScrollPixelsPerSecond (default 20, 5..80); RowVersion. Reduced-motion page flip is fixed at 8 s (SOW V2 s5.5). Admin edits them (audited).

## 18 Read models (V2)

### 18.1 Crane view current state (S07, U1-C63, HIS06)

Three ordered panels: Spare part status first/default, Projects/Special, Technical, in Flat/3D. Remove Maintenance, daily jobs and automatic-source/sync state. Retain accepted scope-aware current spare register rows, eligible special-work summaries and technical specs, selection echo/late-response guards and permitted current-state allowlists. No progress/correction/installation/status history payload may leak from the Jobs-only scope; retain accepted completed-card summaries under existing U1 rules. Open in Jobs resolves the same stable equipment/target scope. U1-C69 / D-218: each Spare part status card offers History, which on request shows that position's replacement history (installation periods and register revisions) in a floating panel over the viewer (D-219). It is the Jobs register history of that one position, fetched separately under `eq.jobs.view`; without that feature History is not offered. The current-state tab payloads stay history-free. U1-C70 / D-220: for QC equipment of the workbook model family the selection may also be a workbook group (`scope=group`); a group is a read filter over its positions, like a physical area, and never owns work, history or a job target; Open in Jobs from a group opens the equipment.

The QC page opens in interactive 3D with Mechanisms collapsed and its workbook filter checked where applicable (U1-C89, D-240/D-243). Workbook selections use `grp`; parts keep their equipment-specific IDs. A new selection opens Spare part status. Search filters the current records of the active tab. RTG/ES and unavailable QC scenes keep current-record navigation.

U2-C09..C12 (D-408–D-411): area-label anchors are display data only. The J526A workbook M House label is placed on the existing `container.machinery-house` key and the RTG 04 Gantry label on `container.bogie.right.front`; their selection, fit keys, workbook navigation and identities are unchanged. Opening a spare (`focus=part`) resolves the 3D target exactly as a tree selection of that part: its active binding, else its approved workbook unit anchor ("At unit"), else none (records only, no camera move); the part, its history and its identity stay the equipment-specific position. Reset removes selection, container, area and focus from the route and view state. The RTG yard is decorative runtime geometry with its top at the manifest tyre-contact level (the lowest `gantry.tyre.*` bound, not the model's overall minimum); it has no node, record, pick or fit identity. Asset bytes, manifests, checksums, promotion, registration and bindings do not change.

U2-C13 (D-412, D-413): the equipment page separates the 3D selection (`main` / `sub` / `part` / `grp`, breadcrumb, tree, viewer) from the right card's list scope. After a click on a spare line or a project/special-job card inside the card, the client-only route parameter `card` keeps the list scope: `card=equipment` or `card=<main|sub|part|group>:<id>`, resolved against this equipment's loaded tree (an unknown value is ignored). The card's current-state read, search and flag-filter memory, head, Jobs link and add-here prefill use that scope, so no part-scoped read is made for a card click; `focus=part` reveals the selected part, or a job card's sub or main. The tree, a 3D pick or label, the breadcrumb, an area choice and Reset remove `card`. No API, identity, history or stored data changes.

U2-C14 (D-415, D-416; supersedes the D-413 drill-down): a Component positions line of a workbook group's Technical tab is a card click like a spare line: it selects the position (`part=<id>`, `focus=part`), keeps `card=group:<id>` and `panel=technical`, and makes no group or list re-read. The opened line reads the part's own technical record with the existing part-scoped current-state read (`current-state/technical?scope=part&targetId=<positionId>`, the same response and cache entry the narrowed card uses), only while it is open; it is read-only. Its exact-history link is the existing Jobs scoped-history route for the part. No API, identity, history or stored data changes.

### 18.2 EQ Jobs tab (S08)

Exactly Spare parts condition (first and default, U1-C69 / D-218), Projects/Special, EQ status. Shared equipment/type/date/search filters remain relevant to retained records. Work board/progress/cancellation/shared scope and spare-register/history rules remain. EQ status provides current manual value, since/duration, reason, actor, authorized update and append-only manual history. No Daily work/imported list/export, auto-source/mode/override field or control. Obsolete routes fall back to a permitted retained view without importing/loading deleted content.

### 18.3 Fleet additions (S02, S03)

Four KPIs: active count, Ready percentage, Ready count, Long term isolated EQ count (= isolated). U1-C87 / D-238 adds a fifth, Spare parts overdue: count of spare-part positions past predicted replacement on active equipment in the same scoped population (per-type breakdown), using the spare-part prediction rule (s16). Use the same active type/search-scoped population for numerator, denominator and QC/RTG/ES summaries; retired records excluded even if separately displayed. Ready + Isolated = active; empty denominator -> null percentage, rendered as a dash. Existing status selection filters detail cards/rows without shrinking that KPI base. Retain relevant work summaries/Show rules and last app refresh/manual-record update timestamps. Remove CMMS counts/freshness/source modes, Maintenance/Unreported cards and all card blinking.

### 18.4 FAC Dashboard summary (S27)

One query sized for a 60-second poll by every dashboard screen. Inputs: filters `discipline`, `type`, `mode`, `pic` and an optional KPI `focus` (`overdue`, `dueSoon`, `inProgress`, `completed`, `onHold`). The population is the FAC jobs whose display switch is on (U1-C26, F7): a hidden job is in no block (KPIs including the on-time basis and today's checks, lanes, ticker, latest proof, due load), in TV mode or the phone layout either. Apply all four population filters to every block, including both numerator and denominator of the 30-day on-time KPI. The on-time window includes matching completed rolling cycles even when their job has since closed or deactivated; other current-state blocks use active jobs. A zero eligible-cycle denominator returns a null percentage and basis 0/0 (display no percentage). KPI `focus` narrows lane rows only, leaving the KPI strip available for changing focus (D-146). Output:

| Block | Content |
| --- | --- |
| KPIs | total active jobs; completed this cycle (status Completed); in progress; on hold; overdue; due within DueSoonDays; on-time completion % over the last 30 days = rolling cycles with a DueOn completed in [today - 29, today] that were on time / all such cycles (period cycles excluded, D-119); today's checks = Daily jobs completed today / active Daily jobs |
| Lanes | one per active discipline (SortOrder): completion ring = jobs with status Completed / active jobs in the lane; rows in display order: each job in the first matching group of **Overdue, On hold, In progress, Due soon, Pending, Completed in the last 7 days, Up to date**; within a group by days overdue desc, due date asc, name. **Up to date** (U1-C24, D-156; supersedes the D-119 rule that left them out of the moving list) = jobs with status Completed whose completion is older than 7 days and that are not yet due soon or overdue; they are listed as "Done, up to date" with their next due date (the year is shown when it is not the current year) or "No due date", so every active, shown job of the lane is in the list. Row: job id/number, type icon, name, frequency label, completed/target and %, due countdown ("Due in 5 d" / "Overdue 12 d" / "Due today"), PIC display, mode, job-picture thumbnail URL or null, status, flags, `statusChangedUtc` (for the brief glow) |
| Ticker | the 20 latest active progress updates, completions and holds/releases of the last 7 days: time, who (display name), job, +quantity, completed flag |
| Latest proof | the 12 newest active completion photos: thumbnail URL, job name, work date, who |
| Completion trend (U1-C57) | Four Monday-based calendar weeks: the three preceding full weeks plus the current week through the Asia/Colombo business date. Count completed scheduled-job cycles once per cycle, by actual CompletedOn and discipline; do not sum quantities or progress updates. Exclude recurring Daily/Weekly checks. Apply the same shown-job population and discipline/type/mode/PIC/search filters as the historical on-time KPI, including completed work on jobs later closed/deactivated; KPI focus continues to narrow lane rows only. Return explicit zero counts for empty weeks and no future completions. Each row: start/end business dates and electrical/mechanical/civil counts; aggregates only, no cycle/history payloads. |
| Due load | for the 8 weeks starting with the current Monday-Sunday week: number of active rolling jobs whose current DueOn falls in each week, stacked by discipline; overdue jobs are not included; Daily/Weekly checks excluded and stated (D-119) |
| Meta | generatedUtc, businessDate, `dataVersion`, settings (refresh seconds, scroll speed, 8 s reduced-motion flip) |

Cheap revalidation (D-120): **FacDataVersion** (single row: Version bigint, +1 in every transaction that changes FAC jobs (the display switch included, U1-C26), cycles, updates, holds, photos, lists or settings). ETag = hash(FacDataVersion, businessDate, filters, focus, AccessPolicyVersion); a matching `If-None-Match` returns 304 after reading two single-row values, without building the model. Midnight changes the businessDate and therefore the ETag (flags change at midnight).

### 18.5 FAC Jobs tab (S28)

- My work: active jobs that are overdue, due soon or in progress, with the user's own (PicProfileId = caller) first, then by the lane order of s18.4.
- Board/list by status Pending, In progress, On hold, Completed (this cycle); filters discipline, type, mode, PIC, frequency, kind, state, search; all kept in the URL (FAC10).
- Job detail: master fields, job picture, current cycle progress, timeline (updates with photos, undo marks, holds/releases, corrections, master edits) newest first, and previous cycles (period/due, completion date, On time / Late by n d / Missed / No due date).

## 19 Excel exports (S29, FAC12)

Server-generated `.xlsx` of exactly the rows of the filtered list (same filter parameters and permission checks as the list endpoint), at most 10 000 rows (the spare-part register 25 000, D-517; 422 `export_too_large`), never stored, audited (`export.generate`). Cells are written as typed values or inline strings, never formulas; text beginning with `=`, `+`, `-` or `@` is stored as a string. Dates are Asia/Colombo business dates; instants are converted to Asia/Colombo. Requires `export.excel` and the list's view feature (s14.4).

| Export | View feature | Columns |
| --- | --- | --- |
| FAC jobs | `fac.jobs.view` (the export is part of the FAC Jobs tab, SOW V2 5.6; the dashboard has no export, so `fac.dashboard.view` alone does not allow it, D-140) | Source sheet columns: Section ("Facility"), Internal Section (discipline), Inspection/ Service (type), Description (job name), Frequency, Quantity, Last Date, Next Date (calculated due date), PIC, In-house/ Outsource, Completion Progress (Recurring/ One time/ Continous) (kind), Status (Completed, Pending) (calculated status s17.11), Completed qty, Pending qty, Completed percentage, Remarks; then calculated/app columns: Job number, Due soon, Overdue, Days overdue, On hold reason, State, Source row, Shown on dashboard (Yes/No, U1-C26) |
| EQ special jobs | `eq.jobs.view` | Number, Equipment, Type, Target path (codes and names), Kind, Title, Work status, Cancelled, Priority, Planned date, Responsible, Created by, Created (Colombo), Completed date, Completion note, Replacement line count, Positions replaced, Shown on dashboard / 3D (Yes/No, U1-C26) |
| Spare-part register | `eq.jobs.view` | Equipment, Type, Main, Sub, Position, Spare-part type, Condition, Brand, Model/part no., Serial, Replaced date, Expected life (months), Next predicted replacement, Flag, Remarks, Last change (Colombo) |

## 20 Withdrawn CMMS discovery questions

ZQ-01-ZQ-13 and outbound-network prerequisites are withdrawn, not blockers. No account, parser, live schema/page access, equipment mapping or sync timing is needed. Earlier evidence retains historical observations/URLs. P07B verifies complete removal and persistent manual status; S20/S21 acceptance is AM02-AM07 plus JOB02/JOB13.

## U1-C51 shared type scope (24 October 2026)

This user-confirmed extension supersedes earlier exactly-one-equipment assumptions for type-wide special jobs, including s3.6, s5 and the Job-owned composite FKs. A Job has either EquipmentId or EquipmentTypeCode, never both/neither. Scope and type are immutable after creation. EquipmentTypeCode references the equipment-type catalogue; its target is whole equipment (all component target IDs null). Single-equipment component ownership remains protected by the existing composite FKs. Production design must include the scope CHECK/FK constraints and validate membership under the completion transaction; no database migration is performed at U1.

Type-wide applicability is derived from current active equipment of that type, not stored as duplicate child jobs. Creation needs at least one active member. Later equipment immediately sees the same ID, visibility, status, progress and completed record. Joining a completed shared job does not imply a new installation or equipment-specific completion event. Retired equipment leaves the live scope; its previously recorded position/installations and all shared Jobs history remain retained. Open shared work prevents member retirement. No membership change creates or changes work history or equipment operational status.

One Job owns progress, dated notes, work state, Show, creator, cancellation, completion, corrections and version. All existing permission/retry/concurrency rules apply to that identity once. A Project may complete with zero or more replacement lines; a Replacement requires one or more committed/new lines; Repair takes none. Each line retains actual EquipmentId and a stable PartPositionId composite FK, while JobId links the shared parent. Transactional scope validation replaces the old line-to-Job equipment composite FK; it prevents positions of another type or an unrelated single equipment. All position installations/register changes remain atomic and position-owned. The existing OperationalStatusChange related-job equipment validation also uses this applicability rule rather than comparing only Job.EquipmentId.

Jobs list/count/export de-duplicate by Job.Id. Equipment views and counts derive applicability; component scopes match only real lines/targets of that equipment. CurrentSpecial keeps its detached allowlist and never includes private progress/history fields. Runtime helpers and these contract amendments are synthetic prototype work, not production persistence or a claim of completed application acceptance.

## P06 implementation notes (22 November 2026)

Migration `20261121215719_CatalogueEquipmentAndAccess` creates 38 tables and the sequence `eq.JobNumber` in schema `eq` (reviewed SQL and rollback: `docs/evidence/P06/migration/`). It seeds nothing. Recorded choices (D-273..D-281):
- All composite foreign keys of s3.4/s3.6/s3.10 reference the declared alternate keys; `SubMechanismInstance` also references `SubMechanismDefinition (Id, MainDefinitionId)`. Every relationship is NO ACTION.
- Actor columns (`...ByProfileId`, `ActorProfileId`) reference `UserProfile.ProfileId` (FK). `AuditEntry` keeps P05's design without an actor FK.
- `Equipment.CurrentStatusChangeId` is nullable in the schema with the composite FK `(CurrentStatusChangeId, Id) -> OperationalStatusChange (Id, EquipmentId)`; the creation transaction inserts the equipment, its first event and then links it (E2 tested). `Equipment.NormalizedCode` (upper, trimmed) carries the unique index. `OperationalStatusChange.Kind` (`initialization` | `change`) with CHECKs: Isolated needs a reason; initialization has no previous status.
- Jobs, replacement lines, status events, corrections, installations, installation events, idempotency records and the spare-part register are created with their CHECKs, filtered unique indexes and composite FKs for P07; `Job` has no `(Id, EquipmentId)` alternate key (nullable EquipmentId under U1-C51). `Document`, `DocumentLink` and `JobAttachment` are left to P08; `ParameterObservation` keeps `DrawingNumber`/`PdfPage` plus `ParameterObservationSource` rows without a Document FK.
- `ParameterObservation.ObservationKey` (sha256 of family, code, value, unit, condition and sources) is unique, so a repeat import is a no-op. `ReferenceImportBatch` stores every import, scene registration and fixture run with its checksum and report.
- `SceneModelVersion` stores the manifest checksum, GLB checksum/size and validation report; the GLB is promoted to protected storage in P10.
- `PositionTemplate`/`PartPosition` refuse `container.` keys by CHECK; serialized positions are `ea` with quantity 1.

## P07 implementation notes (22 November 2026)

No schema change: the P06 migration already holds every P07 table (D-275); `dotnet ef migrations has-pending-model-changes` reports none after P07. Recorded choices (D-285..D-295):
- Installation state (s3.5, I1): closing a serialized item sets `RemainingQuantity` 0 (1 again when a void restores it); a full lot replacement closes every open lot and keeps each lot's quantity at removal; a partial replacement reduces the named lot (closed at 0). A void restores what the voided event closed (`ClosedByEventId`) and adds back a partial removal. For a full replacement of a lot position, `expectedCurrentInstallationId` names the newest open lot (by the Sequence of the event that installed it). The event's `RemovedQuantity` is the sum removed.
- Unknown removed items (s5.2, JOB04): when nothing is tracked the event stores `RemovedItemKnown = 0` and no description; describing a removed item is refused when a tracked installation is removed. No opening installation is created.
- Register (s16.3-s16.5): every change recomputes the stored view from the non-voided events and appends one history row (history row written before the event when the event references it, I5). A completion line's `conditionRemarks` replaces the remarks only when given. Register voids leave `VoidedByCorrectionId` null (no JobCorrection exists) and carry the reason in the history and audit.
- Corrections (s5.3): order within one correction is voids, job fields, line amendments, added lines, then kind and completion-date checks against the final committed line set.
- Locks (s5.1, s8): job commands lock `eq.Job`, status commands `eq.Equipment`, register commands and line commits `eq.PartPosition` (ascending SQL Server uniqueidentifier order), each with UPDLOCK, HOLDLOCK until commit. Unique-index backstops translate to 409 `installation_changed` (event sequence, one open serialized item) and 422 `duplicate_position` (committed line per job and position).
- DateTime values are read back as UTC kind (D-286); stored values and the schema are unchanged.


## P08 implementation notes (22 November 2026)

Migration `20261122072925_ProtectedDocumentsAndEvidence` adds `Document`, `DocumentLink` and `JobAttachment` (reviewed SQL and rollback in `docs/evidence/P08/migration/`) and allows import batch kind `drawings`. Choices (D-302..D-311):
- Document kinds: `sourceDrawing`, `sourceManual`, `referencePhoto`, `workEvidence`, `modelAsset`, `facPhoto`, `facPhotoThumbnail`. UQ `(Kind, Sha256)` filtered to the three reference kinds; storage key unique; `SourceRelativePath` (relative to the import source folder) instead of any absolute path; CHECK: uploaded by a profile or an import batch.
- DocumentLink: `TargetKey` `''` and `PdfPage` `0` stand for "none" so `UQ (DocumentId, TargetType, TargetId, TargetKey, PdfPage)` holds; `sceneNode` links use `TargetId` = scene model version and `TargetKey` = node key.
- JobAttachment: `UQ (DocumentId)`; CHECK keeps removal fields consistent with `State`. Removal also sets `Document.State = removed`; content is retained.
- s9 history as implemented: see API notes and D-310 (equipment scope includes jobs with committed lines on its positions; voided lines in scope are returned as `supersededLines`).
- s12 `import-drawings`: driven by `assets/reference/document-import.json` (D-304), checksums verified, excluded files never imported, unresolved citations reported (D-305).

## P08B implementation notes (22 November 2026)

Schema migration `20261122085135_FacJobsCyclesAndPhotos` implements section 17 in schema `eq`: FacDiscipline, FacJobType, FacFrequency, FacJob, FacCycle, FacProgressUpdate, FacHoldEvent, FacPhoto, FacUpload (photo and import staging), FacCorrection, FacImportBatch, FacSettings and FacDataVersion, plus the FacJobNumber sequence. FAC has no equipment/position/special-job foreign keys. Rowversions and quantity/state CHECKs, a unique live rolling cycle, unique live period cycle and unique imported source-row/split identity backstop service validation. Every business relationship is NO ACTION.

`FacJob.OpeningLastDoneOn` retains the import/add-form date separately from calculated LastDoneOn. Progress carries a per-job ordinal for same-day latest-update undo. A zero-quantity entry is allowed only when confirming a cycle already at target (D-315). Corrections retain prior field values in FacCorrection.ItemsJson; no business history/photo content is hard-deleted. Imported opening cycles superseded by a changed source are voided and their opening updates marked voidedByImport.

Period back-entry into yesterday/the preceding week does not move LastDoneOn backwards. Calendar-month arithmetic clamps to month end. Corrections reopen a completed cycle only after safely voiding its empty following cycle; correcting an update's date recomputes its completed cycle date unless an explicit completion-date correction was supplied. The following due date recomputes only for lastDonePlusInterval, preserving Admin-entered dates.

Photo and revised-JSON staging are uploader-owned and expire after 24 hours. Expired unconsumed staging is purged on a subsequent photo upload (bounded 25 per call); no background purge service is claimed. Full/thumbnail content uses the P08 protected IFileStore, server-generated paths and the FAC photo endpoint only. Windows image processing is recorded in D-313. Current FAC list/status read models are shared by the export; the P09 Dashboard will consume the same underlying state and FacDataVersion.

## P10 implementation notes (22 November 2026)

No schema change. s10.4/s10.5 unchanged; s10.6-s10.10 are implemented by the viewer (`src/eq-web/src/qc/`). A registered version's GLB and manifest are promoted by AdminCli `promote-scene-assets` into protected storage as `modelAsset` documents only when their sha256/size equal the registration (D-333); they are found by the version's recorded checksums. The viewer resolves every pick through the active binding (node key -> this equipment's position or sub instance) and the versioned instance map; history keys are never derived from mesh names, order or instance indexes. Containers are spatial selections only (`container=` in the URL, D-337).
