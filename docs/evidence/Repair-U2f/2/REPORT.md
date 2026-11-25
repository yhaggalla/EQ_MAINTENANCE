# Repair-U2f-2 — Engineering hierarchy and approvals (U2-C06)

25 November 2026 · Codex CLI exec in the orchestrator's terminal tab · `gpt-6.2-sol` / `xhigh`. Local builder evidence only. [Run prompt](../../../runs/Repair-U2f-2-hierarchy-approvals-20261125.md) · [Decisions D-386–D-387 and D-393–D-395](../../../DECISIONS.md)

## Implementation

- Admin > Access manages Engineering assignments (EQ/FAC; HOD, Section Head or User). The API requires an active profile, reason and current hierarchy version. SQL enforces one active HOD and one active head per section. Unassigned users retain their prior rights. Deactivation or a Management-only role change relinquishes the leadership slot with audit history.
- Critical EQ and FAC commands pass their existing role, ownership and domain checks before becoming pending. The submission stores the current and requested values, reason, requester, time and target version without changing live data. Approving reuses the domain command and commits the decision and change together. A stale or newly invalid request cannot apply partially. Users with existing write access and the requisite approval level apply directly with a reason and a self-authorised audit entry. Already Admin-only commands did not gain new raisers.
- Approvals shows the decider's inbox and the requester's own history, with pending markers on current records, a decision count, a required rejection reason, and withdrawal. Neither the requester nor a Management-only user can decide a request. Ready for OPS → Isolated and ordinary work remain immediate.
- Marked local `seed-demo` databases receive five example hierarchy profiles and one pending, one approved and one rejected request. Existing demo databases can pick up this addition once; a repeat returns `noChange`. No new login, shared token, Portal role or G1 changes are included.

## API and SQL coverage

| Area | Verified behaviour |
| --- | --- |
| Hierarchy and shared decision lifecycle | Leadership uniqueness, versioned assignment, Management restrictions, scope and ownership, idempotent submission, no live change while pending, HOD approval, required reject reason, withdrawal, at-level direct apply, stale decision and audit. |
| EQ jobs, statuses and projects | Later due date queues and applies; earlier date is immediate; creator cancellation goes through approval without altering equipment status; reopen preserves installations; type-wide project stays absent until approval; return to service waits, while isolation is immediate. |
| EQ spares and technical data | Amendments and technical values stay unchanged until approved; later recorded replacement date and expected-life extensions are self-authorised for existing Admin actions; void and source-conflict operations keep their original Admin ceiling. |
| FAC | Frequency change, deactivation, progress undo and photo removal wait for approval; pending action preserves the live state; same-day eligibility is checked at submission; authorised decisions can apply later if the target is unchanged. |
| Equipment | Retire/reactivate keep their existing Admin ceiling, lifecycle checks and history. |

The shared decision suite exercises reject, withdraw, wrong-section, self-approval, Management, and stale outcomes once through the common API. The affected endpoint tests exercise their domain-specific queued or direct paths. This is not a separate full decision-outcome matrix for every mutation; already Admin-only operations cannot enter the queue under unchanged permissions.

## Local validation

`tools/validate.ps1 -IsolatedOutput tmp/repair-u2f-2/out` passed with `EQ_REQUIRE_SQL=1` and `EQ_LOCALDB_INSTANCE=EqU2f2Repair`: **406 backend passes, 0 failures, 1 optional P05 live-issuer skip; 186/186 web tests**. Typecheck, lint, isolated build and bundle guard passed. Build/test output stayed under `tmp/`. [Validation log](validation-final.log) · [Tool warnings](validation-final.err.log)

The isolated demo probe passed **24/24**. The first seed applied, the repeat returned `noChange`, and the result showed five hierarchy profiles and exactly one pending, approved and rejected example. The probe used a local synthetic issuer, compared seven screens at 1440px and 390px, and cleaned up its database and protected store. [Seed results](demo-seed-reports.json) · [Browser results](demo-browser-checks.json)

The final Chrome approval walkthrough passed **20/20**. It checks an accessible and persisted Admin assignment, an EQ requester who can withdraw but not decide, a FAC user who cannot see the EQ request, and an EQ head who can reject or approve independently. The phone check verifies the committed value is visible to Management without an approval action. All seven captures have zero console errors and match the requested document width (1440px or 390px). A narrow Access-page layout adjustment fixed a page-level overflow around the existing role table; the matrix now scrolls inside the page rather than resizing it. Final isolated frontend typecheck, lint, **186/186** tests, build and bundle guard passed again after that adjustment. [Chrome checks](approval-browser-checks.json) · [Final frontend log](validation-mobile.log)

| Screen | Evidence |
| --- | --- |
| Admin > Access | [Desktop](screens/hierarchy-desktop.png) · [Phone](screens/hierarchy-phone.png) |
| Approvals | [Desktop](screens/inbox-desktop.png) · [Phone](screens/inbox-phone.png) · [Phone decision dialog](screens/decision-phone.png) |
| EQ status | [Pending, live Isolated](screens/pending-status-desktop.png) · [Approved, live Ready](screens/approved-status-phone.png) |

### Affected walkthroughs

| Suite | Result | Evidence |
| --- | --- | --- |
| P06 Admin | 23/23 | [Results](p06.json) · [Log](p06.log) |
| P07 EQ work | 27/27 | [Results](p07.json) · [Log](p07.log) |
| P07B manual status | 30/30 | [Results](p07b.json) · [Log](p07b.log) |
| P08B FAC work | 33/33 | [Results](p08b.json) · [Log](p08b.log) |
| P09 Fleet and FAC Dashboard | 54/54 | [Results](p09.json) · [Log](p09.log) |

**Total: 167/167** affected regression assertions. The approval and demo probes are counted separately. Walkthrough drivers that expected immediate cancellation, FAC undo or return to Ready now exercise the reason and approval gate without dropping their prior state and history assertions.

## Boundaries and next step

All test databases were dropped, the task LocalDB instance was deleted, and the task browser/issuer/host ports were released. The user preview, prototype, shared databases and production were not touched. [Cleanup](cleanup.txt)

The optional P05 real-issuer check was not run. No independent review, U2 approval or deployed G1 is claimed. **U2 remains NOT APPROVED**; P12 has not started. This run leaves changes uncommitted for the orchestrator. Next: Repair-U2f-3 for U2-C07.
