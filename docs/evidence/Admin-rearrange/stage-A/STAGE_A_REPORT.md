# Admin rearrangement - Stage A report (audit and proposal)

Date: 5 December 2026. Runner: Claude subagent (Fable 5.2). Lane B (D-418). Run prompt: `docs/runs/Admin-rearrange-StageA.md`.
Source state: `main` at `cc95a1f`, working tree unchanged in `src/` and `tests/`.

Read-only stage. Nothing in source code, tests, schema, configuration or project records was changed. Files created: this
report and four screenshots in this folder. Nothing was committed. Stage B and Stage C were not started.

How the screenshots were taken: the existing disposable harness `tools/p11/harness.mjs` (real host, test-only sign-in
stand-in, synthetic users and data), started from the isolated build that already existed in
`tmp/admin-review-20261205/` (built today from the same source). A task-owned LocalDB instance `EqAdminStageA` and a
disposable database were created for the run and deleted at the end (database dropped, temporary storage removed,
instance deleted). No project configuration was changed. The default `MSSQLLocalDB` instance refused the first attempt
(`SqlException` on `create-disposable`), which is why a task instance was used, as earlier repairs do (D-346).

Abbreviations for files:

- `Other` = `src/eq-web/src/admin/OtherPages.tsx`
- `Equip` = `src/eq-web/src/admin/EquipmentPages.tsx`
- `Model` = `src/eq-web/src/admin/ModelPages.tsx`
- `Comp` = `src/eq-web/src/admin/ComponentHierarchyPage.tsx`
- `FacAdm` = `src/eq-web/src/fac/FacAdminPages.tsx`
- `Hier` = `src/eq-web/src/approvals/HierarchyPanel.tsx`
- `routes` = `src/eq-web/src/app/routes.tsx`
- `AdminEp` = `src/Cict.EqMaintenance.Api/Endpoints/AdminEndpoints.cs`
- `FacEp` = `src/Cict.EqMaintenance.Api/Endpoints/FacEndpoints.cs`
- `ApprEp` = `src/Cict.EqMaintenance.Api/Endpoints/ApprovalEndpoints.cs`

---

## 1. Inventory

### 1.1 Who can use Admin

One rule covers every entry below, so it is stated once.

- The whole `/admin` page tree is behind the `admin.access` feature in the browser (`routes:35-42`, `features.ts:83`) and
  on the server page map (`SessionNavigation.cs:53`).
- Every `/api/v1/admin/...` endpoint requires `admin.access` (`AdminEp:57`, `FacEp:93`, `ApprEp:30`).
- `admin.access` is fixed on for the Portal role `eq-maintenance:admin` and "not allowed" for EQ Team, FAC Team and
  Management. It cannot be switched in the Access matrix (`AccessCeiling.cs:41`).
- Two FAC correction endpoints under `/admin/fac` need `fac.work.admin` as well (`FacEp:126-129`); also Admin only
  (`AccessCeiling.cs:39`). They are called from the FAC job page, not from Admin (`FacJobDetailPage.tsx:197,223`).
- Shared reads used by Admin pages and by the tabs (`/catalog/mechanisms`, `/equipment-types`, `/equipment-models`,
  model applicability and parameters) are open to Fleet / Jobs readers too (`AdminEp:35-55`).
- All Admin writes run through the common command path: one transaction, Idempotency-Key on POST, record version on
  updates, audit entry, and the approval gate (`AdminEp:187-209`).

So "authorized roles" is **Admin only** for every row in 1.2 to 1.4, unless noted.

### 1.2 EQ settings (menu: `Other:16`)

| Entry (route) | Purpose and nested controls | Reads | Writes | Prerequisites | Effect outside Admin |
|---|---|---|---|---|---|
| **Equipment** `/admin/eq/equipment` (`routes:119`, `Equip:18-92`) | Equipment register. Filters type / lifecycle / search (`Equip:46-63`). "Register equipment" form with required initial status, no default (`Equip:140-186`). Row actions "Associate model..." and "Retire" in dialogs (`Equip:79-80,106-138`). Code link opens the record. | `GET /admin/equipment`, `/equipment-types`, `/equipment-models` (`AdminEp:102,45,47`) | `POST /admin/equipment`, `.../model-association`, `.../retire` (`AdminEp:106,110,108`) | An active type to register. An active model of the same type to associate (`Equip:109`). Retire is refused while special jobs are open (`Equip:133`). | Fleet cards and totals, EQ status list, equipment page. Initial status is the manual Ready for OPS / Isolated choice. Retired equipment leaves Fleet totals and accepts no new work. A verified model unlocks the 3D view, templates and family specifications. |
| **Equipment record** `/admin/eq/equipment/:id` (`routes:120`, `Equip:189-214`). No menu entry; reached from the register, from Jobs (`AddMajorComponent.tsx:57`) and after a row action (`Equip:44`). | Six panels: Details (`Equip:252`), Lifecycle with retire / reactivate and explicit status (`Equip:271`), Model association (`Equip:306`), Template instantiation preview and apply (`Equip:335`), Mechanisms and positions (`Equip:367`), 3D model binding (`Equip:486`). | `GET /admin/equipment/{id}`, `.../structure`, `.../scene-binding`, `/admin/spare-part-types` | `PUT /admin/equipment/{id}`, `retire`, `reactivate`, `model-association`, `instantiation/preview`, `instantiation`, positions and binding commands (`AdminEp:107-130`) | Instantiation and binding need a verified model (`Equip:339,493`). | Commissioning date is the base of the Original spare-part prediction (`Equip:263`). Reactivation needs an explicit status. Instantiation creates draft positions only. |
| **Component hierarchy** `/admin/eq/component-hierarchy` (`routes:128`, `Comp:60-134`) | Per equipment type: Mechanism / Major Assembly / Sub Assembly groups, add, rename, deactivate, reactivate (`Comp:94-124`). **Also holds the QC and RTG part workbook import**: "Preview QC workbook" / "Preview RTG workbook" dialog with per-crane counts, held parts, commissioning dates and "Confirm import" (`Comp:96,125-132`). | `GET /admin/equipment-types/{id}/component-groups`, `GET /admin/qc-parts/import-preview`, `GET /admin/rtg-parts/import-preview` (`AdminEp:58,64,67`) | `POST` / `PUT .../component-groups`, `POST /admin/qc-parts/import`, `POST /admin/rtg-parts/import` (`AdminEp:60-69`) | Import confirm is disabled until the preview has loaded and while any workbook asset is not registered (`Comp:126`). The server refuses a confirm whose checksum is not the approved workbook (`QcPartImporter.cs:172-173`) and missing assets (`QcPartImporter.cs:195`). | Large. Groups drive the spare-parts register grouping and the "Add major component" choices in Jobs. The import refreshes the QC (341 parts x 14) and RTG (164 parts x 46) registers, history, Commissioned on, and what the equipment right card shows. Parts with a pending approval are held. Invalidates Jobs and Fleet data (`Comp:58`). |
| **Models and applicability** `/admin/eq/models` (`routes:124`, `Model:13-53`) | Page title "Equipment types and models". Two cards: equipment types (add, activate, deactivate; `Model:55-76`) and model families (list, add draft model; `Model:78-94`). | `/equipment-types`, `/equipment-models` | `POST /admin/equipment-types`, `.../activate`, `.../deactivate`, `POST /admin/equipment-models` (`AdminEp:84-88`) | none | Types feed the register and Fleet grouping. A model must be active before equipment can be associated. |
| **Model detail** `/admin/eq/models/:id` and `/:id/:part` (`routes:125-126`, `Model:97-119`). No menu entry. | Activate / retire model (`Model:121`). Three tabs: Position templates (generate drafts from a scene version, confirm, deactivate, spare-part type; `Model:139-213`), Applicability (`Model:215-268`), Source parameters (`Model:274-344`). | `GET /equipment-models/{id}`, `/applicability`, `/parameters`, `GET /admin/equipment-models/{id}/position-templates` | `activate`, `retire`, `PUT applicability`, template `generate-from-scene`, `confirm`, `deactivate`, `spare-part` (`AdminEp:90-99`), `POST /admin/parameters/values` (`AdminEp:133`) | Activation needs confirmed templates on applicable sub mechanisms (`Model:127`). Generation needs a validated scene version (`Model:150,159`). | Templates and applicability decide what instantiation offers. Parameter decisions change the Technical data shown on the equipment page and in Jobs > Technical data. |
| **Mechanism catalogue** `/admin/eq/catalogue` (`routes:127`, `Other:58-148`) | Main and sub mechanism definitions: add, edit, define reserved, activate, deactivate; last import report (`Other:61,73-75`). | `GET /catalog/mechanisms`, `GET /admin/catalog/import-report` (`AdminEp:42,72`) | `/admin/catalog/main-mechanisms...`, `/sub-mechanisms...` (`AdminEp:73-81`) | Parent main must be active to add a sub (`Other:139`). | Supplies the definitions used by Applicability (`Model:248-262`), by positions (`Equip:460`), and by the "Catalogue submechanism" choice in Component hierarchy (`Comp:118-120`). Deactivation restricts new selection; history stays. |
| **Main-part positions** `/admin/eq/positions?equipment=<id>` (`routes:121`, `Equip:217-247`) | Equipment picker limited to equipment with a verified model (`Equip:230`); selection kept in the URL (`Equip:231,237`). Then the same Positions panel as on the equipment record: filter, confirm drafts, add draft position, rename, deactivate, reactivate, delete draft, spare-part designation and life override (`Equip:367-484`). | `GET /admin/equipment`, `.../structure`, `/admin/spare-part-types` | `positions`, `positions/confirm`, `PUT positions/{id}`, `deactivate`, `reactivate`, `delete`, `PUT .../spare-part` (`AdminEp:114,118-123`) | A verified model to appear in the picker. On the record the same panel has no such limit (`Equip:210`). | Positions are the stable part identities of one equipment. Designation and life override feed the spare-parts register and due flags. |
| **Specifications** `/admin/eq/parameters` (`routes:130`, `Other:44-53`) | Not a page. It redirects to the Source parameters tab of one model. See section 3a. | `GET /equipment-models` | none itself | A model family must exist (`Other:52`). | Same as Model detail > Source parameters. |
| **Model bindings** `/admin/eq/scene-bindings?equipment=<id>` (`routes:122`; old `/admin/eq/bindings` redirects, `routes:123`) | Same picker, then the 3D model binding panel: "Validate against <scene> vN", report, "Activate binding" (`Equip:486-516`). | `GET .../scene-binding`, `/equipment-models` | `POST .../scene-binding/validate`, `.../activate` (`AdminEp:128-130`) | Verified model; a validated or active scene version for that model (`Equip:494`). Activate only for a draft whose report is OK (`Equip:511`). | Decides which 3D scene the equipment page shows and how parts map to it. Carry-over of the earlier binding is server logic (Repair-U2ad). |
| **Spare parts** `/admin/eq/spare-parts` (`routes:132`, `Other:153-214`) | Page title "Spare parts and EQ settings". Spare-part types: add, default life, retire, activate (`Other:164-198`). **Also holds the EQ settings form**: spare-part due-soon window and Fleet refresh seconds (`Other:200-214`). | `GET /admin/spare-part-types`, `GET /admin/settings/eq` | `POST` / `PUT /admin/spare-part-types`, `activate`, `deactivate`, `PUT /admin/settings/eq` (`AdminEp:136-142`) | none | Due-soon window changes Due soon flags on Fleet, the equipment page and the register (also read by the import, `QcPartImporter.cs:265`). Fleet refresh sets the polling interval (`FleetPage.tsx:44`, `fleet/EquipmentPage.tsx:151`). |

API endpoints that exist but have **no caller in the web app** (found by search; not proposed for removal, see 2.3):
`PUT /admin/equipment-types/{id}`, `PUT /admin/equipment-models/{id}`, `POST` and `PUT .../position-templates[/{id}]`
(create / edit one template), the three `mechanism-instances` commands, `PUT /admin/catalog/main-mechanisms/{id}`,
`GET /admin/scene-models`, `GET /admin/user-profiles` (`AdminEp:85,89,95,97,115-117,74,126,157`). Tests and the P11
harness use several of them.

### 1.3 FAC settings (menu: `Other:17`)

| Entry (route) | Purpose and nested controls | Reads | Writes | Prerequisites | Effect outside Admin |
|---|---|---|---|---|---|
| **Master job list** `/admin/fac/master-list` (`routes:136`, `FacAdm:13-27`) | A short page: "Add job" (the same form as FAC Jobs, `FacJobsPage.tsx:222`) and two links into FAC Jobs: full list and deactivated jobs (`FacAdm:20-22`). Editing, deactivating and reactivating happen on the FAC job record, not here (`FacAdm:18`). | FAC lists | `POST /fac/jobs` (`FacEp:50-52`; needs `fac.oneTimeJobs.add` or `fac.masterList.manage`) | Active discipline, type and frequency lists. | New jobs appear in FAC Jobs and on the FAC Dashboard. Some edits by non-leaders go to Approvals (FAC head). |
| **Import preview** `/admin/fac/import` (`routes:137`, `FacAdm:42-143`) | "Confirmed imports" table: when, by whom, source, checksum, result, plus the lock note (`FacAdm:62-72`). Source choice: bundled reference or uploaded JSON (max 2 MB). "Preview import" with per-row actions, issues and conflict resolution; "Confirm import" (`FacAdm:73-140`). | `GET /admin/fac/import/batches` (`FacEp:115`) | `POST /admin/fac/import/uploads`, `/preview`, `/confirm` (`FacEp:94-106`) | Confirm is refused once progress has been recorded on imported jobs (`FacAdm:65,131`); the confirm must carry the current preview hash. | Creates or updates the FAC job set shown in FAC Jobs and the Dashboard. |
| **Lists and settings** `/admin/fac/settings` (`routes:140`; `/admin/fac/lists` redirects, `routes:139`; `FacAdm:233-259`) | "Dashboard and due dates": due-soon days, dashboard refresh seconds, scroll speed (`FacAdm:246-255`). Then Disciplines, Types, Frequencies: add, edit, activate, deactivate (`FacAdm:152-226`). | `GET /admin/fac/settings`, `GET /admin/fac/frequencies` | `PUT /admin/fac/settings`, list create / edit / activate / deactivate (`FacEp:118-125`) | Versioned settings. | Due-soon window and refresh / scroll speed drive the FAC Dashboard and FAC Jobs flags. New intervals apply to cycles opened afterwards (`FacAdm:151`). |

### 1.4 Access (menu: `Other:18`)

| Entry (route) | Purpose and nested controls | Reads | Writes | Prerequisites | Effect outside Admin |
|---|---|---|---|---|---|
| **Access matrix** `/admin/access` (`routes:117`, `Other:219-276`) | Three parts on one page. (1) **Engineering hierarchy panel** (`Other:235`, `Hier:23-69`): every profile with section and level, search, "Edit" dialog with section, level and required reason; link "Assignment history". (2) The role x feature matrix with the 13 switchable cells, optional reason, "Save n changes" (`Other:237-264`). (3) "Change history" (last 20) with the link "Full Admin audit log" (`Other:265-273`). | `GET /admin/access/hierarchy` (`ApprEp:31`), `GET /admin/access`, `GET /admin/access/changes` (`AdminEp:145,152`) | `PUT /admin/access/hierarchy/{profileId}` (`ApprEp:32-34`), `PUT /admin/access` (`AdminEp:146-151`) | Matrix: only cells inside the Portal role ceiling can change. Hierarchy: active profile, matching Portal role for a leadership level, one HOD and one Section Head per section (`ApprovalWork.cs:147-176`). | Matrix decides which tabs and actions each Portal role gets in every section. Hierarchy decides who approves queued requests in Approvals (Section Head for the own section, HOD and Admin for any). |
| **Audit** `/admin/eq/audit[?action=...]` (`routes:133`, `Other:279-297`). No menu entry today; reached from the two links above. | Newest 100 audit entries, one filter "Action starts with". See section 3b. | `GET /admin/audit` (`AdminEp:154-156`) | none | none | Read-only. |

### 1.5 Links into Admin from other parts of the app

All of these targets stay valid under the proposal in 2.2.

| From | To | Reference |
|---|---|---|
| Top bar "Admin" | `/admin/eq/equipment` | `Shell.tsx:71` |
| Fleet "Register equipment" | `/admin/eq/equipment` | `FleetPage.tsx:124` |
| Equipment page "Associate a model in Admin" | `/admin/eq/equipment` | `fleet/EquipmentPage.tsx:311` |
| Jobs "Add major component" conflict help | `/admin/eq/equipment/<id>`, `/admin/eq/component-hierarchy` | `AddMajorComponent.tsx:57-58` |
| Landing fallback for an Admin with no tab | `/admin/eq/equipment` | `features.ts:109` |
| Removed CMMS / sync Admin links | `/admin/eq/equipment` | `routes:59-65,104` |
| Jobs > Technical data "Resolve" | API `POST /admin/parameters/values` (no page link) | `TechnicalPart.tsx:158` |

---

## 2. Keep, Fix, Move or Remove

### 2.1 Mark per entry

| Current entry | Mark | Target place | Evidence and note |
|---|---|---|---|
| Group label "EQ settings" | Fix (rename) | "EQ setup" | Text only (`Other:16`). |
| Equipment | Keep | EQ setup | Unchanged. Gains two row links (see the two rows below). |
| Component hierarchy | Keep | EQ setup | Unchanged. It also holds the QC / RTG workbook import (2.3 item 1). |
| Models and applicability | Keep + Fix | EQ setup > "Models and specifications" | One entry; the Source parameters tab becomes the Specifications tab. Fix: the model tab strip has no style (3a). |
| Specifications | Move (merge) | Tab inside Models and specifications | It is already only a redirect to that tab (`Other:44-53`). No function is lost. |
| Mechanism catalogue | Move | EQ setup > Advanced (closed by default) | Kept: other pages depend on it (`Model:248-262`, `Equip:460`, `Comp:118-120`). |
| Main-part positions | Move | Opened from the equipment row | The same panel already exists on the equipment record (`Equip:210`). Page route kept (2.2). |
| Model bindings | Move | Opened from the equipment row | Same: `Equip:211`. Page route kept (2.2). |
| Spare parts | Keep | EQ setup | Unchanged. It also holds the EQ settings form (2.3 item 2). |
| Group label "FAC settings" | Fix (rename) | "FAC setup" | Text only (`Other:17`). |
| Master job list | Keep (rename) | "Manage FAC jobs" | Label and page title only (`FacAdm:17`). |
| Lists and settings | Keep | FAC setup | Unchanged. |
| Import preview | Keep (rename) | "Advanced import and history" | **A list of past imports exists today**: "Confirmed imports" (`FacAdm:62-72`, `GET /admin/fac/import/batches`, `FacEp:115`, `FacImport.cs:427-442`). Nothing new needs building. |
| Group label "Access" | Fix (rename) | "People & access" | Text only (`Other:18`). |
| Access matrix | Keep | People & access | Unchanged. Whether the hierarchy panel stays here is a question (2.3 item 3). |
| Audit | Move + Fix | People & access > "Audit history" (direct entry) | Route unchanged. Fixes in 3b. |
| Org chart | New (Stage C) | People & access | See section 4. |

**Remove: nothing.** No entry is both obsolete in the current requirements and without callers. The Specifications menu
entry disappears, but only as a merge: its one function (opening a model's parameters) stays on the merged page.

### 2.2 Every current `/admin/...` route and its proposed fate

| Route (`routes` line) | Today | Proposed fate |
|---|---|---|
| `/admin` (116) | redirects to `/admin/eq/equipment` | stays |
| `/admin/access` (117) | Access matrix | stays |
| `/admin/eq` (118) | redirects to `/admin/eq/equipment` | stays |
| `/admin/eq/equipment` (119) | register | stays |
| `/admin/eq/equipment/:equipmentId` (120) | record | stays |
| `/admin/eq/positions?equipment=<id>` (121) | picker + positions | **stays as a page, leaves the menu.** Opened from an equipment row with `?equipment=<id>`; the Equipment menu entry stays highlighted. Alternative: redirect to `/admin/eq/equipment/<id>` (question 1). |
| `/admin/eq/scene-bindings?equipment=<id>` (122) | picker + binding | same as positions |
| `/admin/eq/bindings` (123) | redirects to `scene-bindings`, query kept (`routes:68-73`) | stays |
| `/admin/eq/models` (124) | types and models | stays; menu label "Models and specifications" |
| `/admin/eq/models/:modelId` (125) | model, Position templates tab | stays |
| `/admin/eq/models/:modelId/:part` (126) | `templates`, `applicability`, `parameters` | stays; tab label "Specifications" for `parameters` |
| `/admin/eq/catalogue` (127) | catalogue | stays; menu entry under Advanced |
| `/admin/eq/catalog` (131) | redirects to `catalogue` | stays |
| `/admin/eq/component-hierarchy` (128) | hierarchy + workbook import | stays |
| `/admin/eq/parameters` (130) | redirects to `/admin/eq/models/<model>/parameters` | stays a redirect to the same place; optionally honours `?model=<id>` so a link can name the QC or RTG model |
| `/admin/eq/spare-parts` (132) | spare parts + EQ settings | stays |
| `/admin/eq/audit[?action=]` (133) | audit | stays; now a menu entry |
| `/admin/eq/cmms`, `/admin/eq/sync`, `/admin/cmms` and children (104) | removed-feature redirects | stay |
| `/admin/eq/*` (134) | Page not found | stays |
| `/admin/fac` (135) | redirects to `master-list` | stays |
| `/admin/fac/master-list` (136) | master job list | stays; label "Manage FAC jobs" |
| `/admin/fac/import` (137) | import + confirmed imports | stays; label "Advanced import and history" |
| `/admin/fac/lists` (139) | redirects to `settings` | stays |
| `/admin/fac/settings` (140) | lists and settings | stays |
| `/admin/fac/*` (141) | Page not found | stays |
| new, Stage C | - | Org chart, for example `/admin/access/org-chart`. Any path under `/admin` is covered by the existing gate (`features.ts:83`, `SessionNavigation.cs:53`). |

Result: **no existing path changes or breaks.** The rule "stays or redirects, keeping the equipment selection in the
URL" is met without adding a single redirect, because the equipment selection is already the `equipment` query value
(`Equip:231,237`). The P11 accessibility audit and the capture tools open `/admin/eq/positions`,
`/admin/eq/scene-bindings`, `/admin/eq/parameters`, `/admin/eq/catalogue` and `/admin/eq/audit` directly
(`tools/p11/a11y-audit.mjs:128-130`, `tools/repair-u2/capture-app.mjs:47-57`); they keep working.

### 2.3 Things the target menu does not cover

1. **The QC and RTG part workbook import lives inside Component hierarchy** (`Comp:96,125-132`). It is the largest
   import in the app and has no menu name. The target gives FAC an "Advanced import and history" entry but says nothing
   for EQ. There is no list of past QC / RTG imports in the web app (the server records a batch, `QcPartImporter.cs:491`,
   but no Admin page reads it). Left where it is unless the user decides otherwise.
2. **The EQ settings form (spare-part due-soon window, Fleet refresh) lives on the Spare parts page** (`Other:200-214`).
   It feeds Fleet and due flags but the menu label does not mention it.
3. **The Engineering hierarchy panel sits at the top of the Access matrix page** (`Other:235`). When Org chart arrives in
   Stage C, the user should decide whether the assignment panel moves there, stays, or appears in both.
4. **Equipment types are managed on the Models page** (`Model:21-30`). Fine under "Models and specifications", but the
   label does not say so.
5. **The equipment record page** (`/admin/eq/equipment/:id`) has no menu entry and already contains positions and
   binding. The two row links can point there or at the two kept pages (question 1).
6. **Positions picker limit.** The menu page lists only equipment with a verified model (`Equip:230`); the record shows
   positions for any equipment. A row link "Main-part positions" on an equipment without a verified model would open a
   page that cannot select it. Stage B should show the row links only for verified equipment, or point them at the record.
7. **API endpoints with no web caller** (end of 1.2). Not part of the menu; untouched.
8. **Access matrix > Change history hides a failed read**: when `GET /admin/access/changes` fails, the page shows
   "No changes recorded; the compiled defaults apply." (`Other:267-272`: only `changes.data` is checked, never
   `changes.isError`). Not one of the two named usability issues, but the same kind of gap; see question 6.
9. **The narrow layout.** Below the breakpoint the side menu becomes one horizontal scrolling row
   (`styles/u1/app.css:378-379`). The collapsed "Advanced" sub-group needs a defined behaviour there.
10. **Records.** D-359 and D-375 (U1 navigation parity: Positions and Bindings as menu entries, group names, Access =
    Access matrix only, audit log without a menu entry) are amended by the target menu. Stage B needs a decision entry
    that says so.

---

## 3. The two usability issues today

### 3a. Specifications: how the model is chosen and why it is unclear

Screenshot: `specifications-1440.png` (real app, disposable data, 1440 px).

How it works today:

1. The menu entry "Specifications" goes to `/admin/eq/parameters` (`Other:16`).
2. That route loads all models and immediately redirects to the parameters tab of **the first model whose code contains
   "J526A", otherwise the first model in the list** (`Other:51-52`). In the run it opened
   `/admin/eq/models/<CICT-J526A-STS id>/parameters`.
3. The user never chooses. The code comment promises "a choice when several have parameters" (`Other:43`), but no choice
   is built. Two active models exist in the demo data: `CICT-J526A-STS` (QC) and `CICT-ZP12-1874-RTG-PROVISIONAL` (RTG).

Why it is unclear:

- **No model selector.** Nothing on the page offers QC or RTG. The run confirmed there is no selector on the page.
- **The RTG specifications can only be reached another way**: Models and applicability > click the RTG model > Source
  parameters tab (`Model:39,114`).
- **The wrong menu entry lights up.** After clicking "Specifications" the highlighted entry is "Models and
  applicability", because the address is now under `/admin/eq/models` (visible in the screenshot; confirmed in the run).
- **The word "Specifications" is nowhere on the page.** The heading is the model code "CICT-J526A-STS", the card title is
  "Source parameters" (`Model:108,284`), and the back link says "Types and models" (`Model:107`).
- **The model is named only by its code.** Nothing says "QC" or "RTG" next to it.
- **The three tabs run together** as "Position templatesApplicabilitySource parameters" (screenshot). The strip uses the
  class `admin-subnav` (`Model:111`), which has no style rule of its own in `src/eq-web/src/styles`; only `.subnav` is
  styled (`styles/u1/app.css:336-339`).
- A failed or slow model-list read is handled (loading, error with retry, "No model family is registered yet",
  `Other:48-52`). That part is fine.

### 3b. Audit history: loading, empty, error and retry states

Screenshots: `audit-1440.png` (loaded), `audit-empty-1440.png` (filter with no match), `audit-error-1440.png` (request
blocked in the test browser).

| State | Today | Reference |
|---|---|---|
| Loading | **Present, but generic.** A spinner with the default word "Loading"; no page-specific label. Each typed character in the filter starts a new request and replaces the table with the spinner. | `Other:283,289` |
| Empty | **Missing.** With no matching entry the page shows only the table header row and nothing else. Confirmed in the run: 0 rows, no message. | `Other:290-293` |
| Error | **Present.** "This page could not be loaded" with the server message. | `Other:289` |
| Retry | **Missing.** The error card is rendered without a retry action, so there is no "Try again" button (confirmed in the run: no button). Other Admin pages pass one (for example `Other:64`). | `Other:289`, `states.tsx:26-38` |

Related gaps seen in the same place:

- **Silent cut at 100 entries.** The page asks for `limit=100` and ignores the `nextCursor` the server returns
  (`Other:283`, `AccessMatrix.cs:200`). In the run the server had more (cursor returned) and the page gave no sign of it.
- **No menu entry is highlighted** on the Audit page (confirmed in the run). The target menu fixes this.
- **The filter is not kept in the address.** `?action=` is read once when the page opens and never written back, and it
  is not re-read when the address changes while the page is open (`Other:281-282`).
- **Only one filter.** The server also accepts `entityType`, `entityId` and `equipmentId` (`AdminEp:154-156`); the page
  does not offer them.
- **Raw content.** The "After" column prints raw JSON; "Before", the entity id and the reference are not shown
  (`Other:290-292`). The heading is "Audit", not "Audit history" (`Other:287`).

---

## 4. Org chart feasibility

### What data exists

| Source | People data | Reference |
|---|---|---|
| EQ database, `UserProfile` | profile id, Portal subject id, user name, display name, e-mail, active flag, **engineering section** (EQ / FAC / none), **engineering level** (user / sectionHead / hod), **hierarchy version**, Portal roles | `UserProfile.cs:8-35` |
| Fixed structure | one department "Engineering"; two sections EQ and FAC; three levels | `EngineeringHierarchy.cs:5-10` |
| Database rules | at most one active HOD; at most one active Section Head per section | `EqDbContext.cs:61-62`, D-393 |
| Session (signed-in user only) | department, own section, own level, whether the user can approve | `Endpoints.cs:82-83` |
| Portal / CictEng.Auth as consumed here | user name, display name, e-mail, the four role codes, active flag. **No job title, no position, no manager.** EQ rejects any provisioning attribute. | `ProvisioningContracts.cs:17-21,112-113` |

### Is there a version-checked, reasoned assignment workflow to reuse?

**Yes.** It is in use on the Access matrix page today.

- Read: `GET /admin/access/hierarchy` returns department, sections and every profile with section, level, active flag
  and version (`ApprEp:31`, `ApprovalWork.cs:138-145`).
- Write: `PUT /admin/access/hierarchy/{profileId}` with section, level, **version** and **reason**
  (`ApprEp:32-34`, `ApprovalWork.cs:147-176`). It refuses a stale version (`version_conflict`), an inactive profile, a
  Management-only profile in a leadership level, a level without the matching Portal role, and a taken HOD or Section
  Head slot. A reason is required. It writes the audit action `access.hierarchy.assign` with before and after.
- Screen: the panel with search, edit dialog and "Assignment history" link (`Hier:23-69`).
- Roles per person, if the chart should show them: `GET /admin/user-profiles` (`AdminEp:157`, `AccessMatrix.cs:204-210`);
  it has no web caller yet.
- Test: `ApprovalTests.Hierarchy_and_return_to_service_apply_with_scope_version_separation_and_audit`
  (`tests/.../P07/ApprovalTests.cs:106-135`).

### Plain answer

- **An Org chart that draws what is stored today needs no new table, no new endpoint and no new Access matrix
  feature.** That chart is: Engineering > HOD > EQ and FAC Section Heads > Users of each section, plus an "Unassigned"
  group, with the existing edit dialog. It is frontend work on two existing reads and one existing write, under the
  existing `admin.access` gate.
- **A new table and endpoint (schema, API contract, Lane B) would be needed for anything beyond that**, for example job
  titles or named positions, reporting lines between individual people, more than three levels, sub-sections, more than
  one head per section, vacant positions shown as boxes, or people who are not app users.
- **A new Access matrix feature would be needed only if someone other than Admin must see the chart.** Today the
  hierarchy read is Admin only (the earlier survey in `tmp/admin-review-20261205/summary.json` recorded 403 for
  Management, EQ Team and FAC Team).

---

## 5. Test cover of the protected workflows

Integration tests are under `tests/Cict.EqMaintenance.Api.IntegrationTests/` (shortened to `IT/`). "Web" tests are under
`src/eq-web/src/`. The tests were located and read; they were **not run** in this stage.

| Protected workflow | Existing automated tests |
|---|---|
| Portal role ceilings | `Domain.Tests/AccessCeilingTests.cs` (all 7, e.g. `Exactly_the_thirteen_documented_cells_are_toggleable`, `Cells_above_the_ceiling_are_not_allowed`); `Application.Tests/AccessTests.cs:27,36` (`A_stored_override_never_widens_a_role_ceiling`); `IT/P06/AccessMatrixTests.cs:19`; `IT/P06/AdminWorkflowTests.cs:26` (`Only_Admin_can_write_and_read_Admin_configuration...`); `IT/P08B/FacPhotoAccessExportTests.cs:140`; web `admin/admin.test.tsx:84` |
| Section-scoped approvals | `IT/P07/ApprovalTests.cs:106` (EQ head and HOD see the EQ request, FAC head sees none and gets `approval_forbidden`, lines 163-170); `IT/P08B/FacMasterTests.cs:11` (FAC head) |
| Independent approval of queued requests | `IT/P07/ApprovalTests.cs:171` (`approval_own_request`), 187-189 (`approval_stale`), 192-194 (requester and decider differ); `IT/RepairU2ac/BackdatedReplacementTests.cs:60` |
| Pending-approval holds | `IT/P07/ApprovalTests.cs:15` (current records intact until approval) and 78; `IT/RepairU2y/ImportHoldTests.cs:52,256`; `IT/RepairU2ac/BackdatedReplacementTests.cs:224`; `IT/P07/SparePartConditionApprovalTests.cs:145` |
| QC and RTG import previews | `IT/RepairU2y/WorkbookRefreshTests.cs:93`; `IT/RepairU2y/ImportHoldTests.cs:52,256`; `IT/RepairU2z/WorkbookRestoreTests.cs:88`; web `admin/admin.test.tsx:144,160,178,203` (preview dialog) |
| QC and RTG import **confirmation guards** | **No test found** for the two server refusals `qc_workbook_changed` / `rtg_workbook_changed` (`QcPartImporter.cs:172-173`) and `..._workbook_missing_equipment` (`QcPartImporter.cs:195`), and no web test that "Confirm import" is disabled for missing assets (`Comp:126`). The tool `tools/p11/rtg-register-reconcile.mjs:56-57` drives preview and confirm but is not part of the unit or integration suites. |
| Model binding validation | `IT/P06/AdminWorkflowTests.cs:507`; `IT/P10/SceneViewerTests.cs:115,316,449`; `IT/RepairU2f/RtgSceneTests.cs:117`; `IT/RepairU2ae/QcSceneV4BindingTests.cs:37` |
| Model binding carry-over | `IT/RepairU2ad/SceneRebindCarryOverTests.cs:67`; `IT/RepairU2ae/QcSceneV4MoveTests.cs` |
| FAC import locking | `IT/P08B/FacImportTests.cs:21` (`Preview_confirm_rerun_and_lock_after_first_progress`, incl. stale preview hash at line 70 and the locked refusal at 164) |
| Settings that feed Fleet and the Dashboard | FAC: `IT/P08B/FacMasterTests.cs:82`. EQ: `IT/P06/AdminWorkflowTests.cs:500-503` (save and read back the due-soon window). **No test found** that a changed EQ due-soon window changes a Fleet flag, or that a changed FAC setting appears in the Dashboard answer; the earlier survey checked the FAC case by hand (`tmp/admin-review-20261205/summary.json`, `facSettingsPersist`). |
| Manual Ready for OPS / Isolated choices | `IT/P07B/ManualStatusTests.cs` (all 6); `IT/P06/AdminWorkflowTests.cs:97`; web `admin/admin.test.tsx:43` (no preselected status) |
| Stable equipment and part IDs | `IT/P06/AdminWorkflowTests.cs:156,238`; `IT/P10/SceneViewerTests.cs:366,449`; `IT/RepairU2z/WorkbookRestoreTests.cs:88` (restore in place); `IT/P09/FleetReadTests.cs:41` |
| History and evidence links | `IT/P08/HistoryTests.cs` (all 5); `IT/P08/EvidenceFileTests.cs` (all 5); `IT/P06/AdminWorkflowTests.cs:306` |

Cover of the navigation itself (what Stage B will touch):

- `repairU2c.test.tsx:346-355` asserts the **exact list of twelve menu labels**. Stage B must update this assertion.
- `repairU2c.test.tsx:376-389` covers the `/admin/fac/lists` redirect and the "Full Admin audit log" link.
- `app/shell.test.tsx:75` covers the removed CMMS Admin links.
- **No test found** for: the `/admin/eq/parameters` redirect, the `/admin/eq/bindings` and `/admin/eq/catalog`
  redirects, the `equipment` query value on Positions and Model bindings, the Audit page in any state, and the hierarchy
  panel in the web app. Stage B should add these before or with the change.

---

## 6. Can Stage B be done without touching protected logic?

**Yes.** Navigation, the Models and specifications merge and the two usability fixes can all be done in the web app
only: `Other`, `Equip`, `Model`, `routes`, one style sheet and web tests. No change is needed to the API contract, the
schema, auth, the imports, the approvals or the binding logic.

Why each part stays inside that limit:

| Stage B part | What it uses | Server change |
|---|---|---|
| Group renames, Advanced sub-group, Audit history as an entry | `ADMIN_NAV` (`Other:15-19`) and the layout (`Other:25-41`) | none |
| Positions and Model bindings leave the menu | Row links on the register to the two kept pages with `?equipment=<id>` (or to the record) | none |
| Models and specifications merge | Existing reads `GET /equipment-models` and `GET /equipment-models/{id}/parameters`; the model switcher is a link list or select | none |
| Specifications clarity | Tab label, heading, type shown next to the model code, tab strip style | none |
| Audit history states | Empty message, retry button, labelled loader; "Load more" with the **existing** `cursor` parameter and `nextCursor` answer (`AdminEp:154-156`, `AccessMatrix.cs:189,200`) | none |

Exceptions and things to state openly:

1. **A web test must change.** `repairU2c.test.tsx:354` pins the current menu labels. The intent (the menu is as
   decided) is kept; the expected list changes. New web tests are needed for the items listed at the end of section 5.
2. **Decision records.** The target menu amends D-359 and D-375 (U1-approved navigation). Stage B must record this. It
   is a records change, not a code exception.
3. **Tools that read the menu.** `tools/repair-u2c/probe-parity.mjs:98` reads the menu labels to compare with the U1
   prototype; after Stage B it will report a difference by design. Tools that open pages by address keep working (2.2).
4. **If the user picks the redirect alternative in question 1**, it is still web-only (a client redirect in `routes`),
   but the P11 accessibility audit then lands on a different page for two of its entries.
5. **Stage C (Org chart) is also web-only if it is limited to the stored hierarchy** (section 4). Anything beyond it is
   a schema and API change and belongs to a full Lane B repair with review.
6. **Not in Stage B unless asked:** moving the QC / RTG workbook import or the EQ settings form to their own entries
   (2.3 items 1 and 2). Both would also be web-only moves, but they are outside the decided target menu.

Lane: the change touches several components and the approved U1 navigation, so Lane B stays the right lane, with a
focused review of the navigation and the redirects.

---

## What could not be verified

- The tests in section 5 were read, not run. Their current pass state is taken from the latest status records.
- The effects on Fleet, EQ Jobs, FAC Jobs, the Dashboard and Approvals in section 1 are from code reading and screen
  text, not from a fresh end-to-end run. Only the Specifications redirect and the Audit page states were exercised live.
- The live run used synthetic demo data in a disposable database. The user's own preview database was not opened.
- The Portal source (`F:\CODEX\CICT-ENG_MAIN_PAGE`) was not opened. The statement "no job title, position or manager"
  describes what this app accepts from the Portal (`ProvisioningContracts.cs`), not everything the Portal may store.
- The narrow (390 px) layout was not captured in this stage.
- The files in `tmp/admin-review-20261205/` come from an earlier survey today by another run. Its findings are quoted
  only where the code confirms them.

---

## Questions for the user

1. **Positions and Model bindings from the equipment row.** Default proposed: two row links that open the existing
   pages with the equipment already selected (`/admin/eq/positions?equipment=<id>`, `/admin/eq/scene-bindings?equipment=<id>`),
   shown only for equipment with a verified model. Alternative: open the equipment record, which already contains both
   panels, and turn the two old addresses into redirects. Which one?
2. **Models and specifications.** Proposed: the entry opens the model list; each model opens with tabs Position
   templates, Applicability and **Specifications**; a QC / RTG model switcher sits at the top of the model page; the old
   Specifications address keeps opening the QC (J526A) model. Is the QC model the right default, or should the page ask
   first when more than one model exists?
3. **Engineering hierarchy panel.** When Org chart arrives (Stage C), should the assignment panel move from the Access
   matrix page to Org chart, stay, or show in both?
4. **Org chart scope.** Is the stored structure enough (Engineering > HOD > EQ / FAC Section Head > Users, Admin only)?
   Job titles, reporting lines, more levels or visibility for non-Admins need a new table, endpoint or Access matrix
   feature.
5. **Audit history.** Beyond the four states, should Stage B also add "Load more" (the page stops at 100 entries
   silently today) and keep the filter in the address? Both need no server change.
6. **Access matrix change history.** A failed read shows "No changes recorded". Fix it in Stage B together with the
   Audit states?
7. **QC / RTG workbook import and EQ settings form.** Both stay hidden inside Component hierarchy and Spare parts under
   the target menu. Leave them there, or give them a visible name (for example a sentence under the menu label, or an
   entry under Advanced)?
8. **Advanced sub-group.** Should it remember that the user opened it, and how should it behave on a narrow screen
   where the menu is one horizontal row?
