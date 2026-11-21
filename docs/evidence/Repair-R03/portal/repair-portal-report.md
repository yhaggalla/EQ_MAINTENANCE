# Repair-R03: Portal repository (F2, F4, F6, and the Portal part of F1)

**Runtime record.** Client Claude Code subagent eq-build-opus-xhigh, model claude-opus-5-5, effort xhigh "(per agent definition)". Recommended profile: Claude Code claude-opus-5-5, effort high; xhigh is stronger. No fallback or escalation. The work ran in parallel with the EQ-repository repair agent (F3, F5, F7 and the EQ side of F6), which owns everything outside this folder.

**Scope.** Portal `F:\CODEX\CICT-ENG_MAIN_PAGE`, branch `feature/eq-maintenance-p05`, at `2c333cd` plus uncommitted repair changes. Nothing was committed, pushed, published or deployed.

- No Portal deployment script, no Safety, UMMS or PayPrep file and no EQ file outside this folder was changed.
- `src/CictEng.Auth` is unchanged against `2c333cd`. The released 0.3.0 package (sha256 `c78ae6a9…cf68`) therefore stays valid and needs no repack.
- A transient `global.json` pinned SDK 8.0.428 for Portal builds. It was removed at the end.

**Evaluated against.** R03 [review](../../R03/review-20261121-2117.md) F1, F2, F4 and F6. Acceptance IDs: AUTH01–AUTH07 (S11, S13, S15, S17).

## Outcome by finding

| ID | Root cause, confirmed by reproduction | Correction | Proof |
|---|---|---|---|
| **F2** High | Each provisioning client came from a bare `AddHttpClient` with the credential in `DefaultRequestHeaders`. The default handler follows 3xx and keeps custom headers on redirect. The EQ options accepted any `http(s)` address and any path. **Reproduced:** a real loopback listener answering 307 (EQ) or 308 (UMMS, PayPrep, Safety) caused the credential to be re-sent to a second listener. The connector saw that listener's 200 instead of the 3xx. | All four clients are built by one helper that uses `HttpClientHandler { AllowAutoRedirect = false }`. A 3xx now fails closed through the unchanged status mapping. UMMS, PayPrep and Safety otherwise behave as before: same address rules, same default handler settings. The EQ address must be absolute, without user info, query or fragment, and its path must be exactly `/eq-maintenance/`. It must use HTTPS, except plain HTTP to a loopback host while Identity runs in the Development environment. This is checked at startup (`AddIdentityRuntime`), and the messages never repeat the address or the credential. | 21 new tests in `ProvisioningTransportSecurityTests`, all passing. They cover: the redirect refused and the second host receiving 0 requests (EQ, and UMMS, PayPrep and Safety together); 8 unsafe addresses refused at startup with no echo; loopback HTTP accepted in Development and refused in Production, Staging and Test; the options matrix; disabled-by-default. One existing assertion now uses an HTTPS address so that it still tests the credential-length rule. |
| **F4** High (affected accounts) | Readiness used the string equality `AppliedRolesJson == DesiredRolesJson` in SQL in the issuer, the launcher and access-status. Rows written before D-257(b) keep their desired roles in database order, while applied roles are always ordinally sorted. The desired-state hash already sorts roles, so retries leave a Ready row unchanged. **Reproduced:** EQ, Safety and PayPrep rows with only an order difference had no audience, no tile and status `pending`. **Also found:** the SQL comparison followed the database's case-insensitive collation, so applied `["EQ-MAINTENANCE:EQ-TEAM"]` counted as ready for desired `["eq-maintenance:eq-team"]`. | Smallest safe correction: compare the two lists as exact ordinal sets after the read (`ApplicationProjectionRoles.SameRoleSet`), used at all three places. The same codes in any order match. A missing, extra, duplicated, differently cased, null or unreadable list does not. It is read-only, so every affected row recovers on the next sign-in, launcher load or status check, with no data migration, startup job or admin command, and repeated runs are idempotent. A write-time rewrite was rejected because it would need a data pass or an admin action per unknown account. | 27 new tests in `ProjectionRoleOrderTests`, all passing. Order-only rows recover for EQ, Safety and PayPrep (audience, roles, binding, tile, `ready`). Three passes leave revision, hash, `UpdatedUtc` and the stored JSON untouched. Nine real-difference rows stay denied (no claims, `pending`, no tile). A recovered EQ row does not open a mismatched Safety row for the same user. Fourteen cases cover the comparison rules. |
| **F6** Medium (Portal side) | `LoginPage` and `RequireSession` sent a temporary-password session to bare `/change-password`, and `TemporaryPasswordPage` went back to bare `/login`. The validated `returnUrl` was dropped at both steps. | New `portalReturnFromSearch` reads `?returnUrl=` and re-validates it with the unchanged `isSafePortalReturn`. New `portalRouteWithReturn` builds `/login` or `/change-password` with the encoded target only when that target is safe and not `/`. New `portalSessionRedirect` holds `RequireSession`'s decision. `LoginPage`, `RequireSession`, `TemporaryPasswordPage` and the access screen's "Change password" link use these functions. A session that expires on the password page keeps the carried target. Identity's server-side validator is unchanged. | Four new vitest cases walk the journey through the functions the components call: the EQ deep link reaches sign-in, then `/change-password`, then sign-in again, then the same deep link. They also cover other Portal routes, expiry on the password page and nine unsafe or reserved targets: absolute, `//`, `%`, `#`, `..`, `/auth`, `/login`, `/change-password` and `/?`, plus double encoding and duplicate parameters. **Limitation:** portal-web has no DOM test environment (no jsdom or testing-library), and adding a dependency was out of scope. The rendered browser journey belongs to the orchestrator's integrated walkthrough. |
| **F1** Blocking (partial; Portal part only) | `tests/CictEng.Phase1.IntegrationTests` had drifted from current sources. (1) It did not compile: UMMS `UserSessionSnapshot` now needs `AccountAuthority` and `PortalSubjectId`. (2) After the compile fix it failed at line 50 (launcher `[]`). The fixture still wrote `LegacyIdentityMappings`, but since Portal commit `c82d3b3` the issuer binds audiences only to Ready `ApplicationAccountProjections`. PayPrep likewise now requires a Portal-owned account with subject, revision and hash (`PayPrepPrincipalFactory`). | Fixtures updated to the current contracts, test code only: Portal-owned UMMS sessions bound to the subject; Ready projections as the binding, where "disable" moves the projection to Conflict; a Portal-owned PayPrep user. No assertion was removed or weakened. Added case `An_eq_bearing_token_reaches_umms_and_payprep_with_only_their_own_roles` (RC-4, integrated). Built with `--artifacts-path` in a scratch folder outside every repository. | **2/2 passed.** UMMS and PayPrep compiled from their current working trees against Portal 0.3.0 source. After the build, the two repositories had 0 files newer than the pre-build marker, excluding `.git` and `node_modules`, and `git status` was identical to the pre-run snapshot. The UMMS owner's 5 uncommitted entries are untouched. |

## Checks (run sequentially, SDK 8.0.428)

The full outputs are in [`portal-dotnet-tests.txt`](portal-dotnet-tests.txt) and [`portal-web-checks.txt`](portal-web-checks.txt).

| Check | Result (P05 baseline) |
|---|---|
| `CictEng.Auth.Tests` | 31/31 (31/31) |
| `CictEng.Identity.Tests` | 39/39 (39/39) |
| `CictEng.Identity.IntegrationTests` | **97/97** (49/49; +21 F2, +27 F4) |
| `Portal.Host.Tests` | 2/2 (2/2) |
| `CictEng.Architecture.Tests` | 2/2 (2/2) |
| `CictEng.Phase1.IntegrationTests` | **2/2** (P05: not run, compile error) |
| portal-web vitest / eslint `--max-warnings=0` / `tsc -b` | **15/15** (11/11), exit 0, exit 0 |

The reproduction runs on the code before the fix are summarized in the Outcome table; their transient TRX output was not kept.

- **F2:** `Expected 307 / Actual 200` and `Expected 308 / Actual 200`. Every unsafe-address case failed with "No exception was thrown".
- **F4:** the three order-only cases and the mixed case failed with "Item not found" on the EQ audience. The case-only mismatch was accepted as ready.

**Databases.** Integration tests use their own `CictEngIdentityIntegrationTests_<guid>` and `CictEngPhase1Integration_<guid>` databases on `.\SQLEXPRESS` and drop them on dispose. After all runs, the SQLEXPRESS database list was identical to the pre-run snapshot. These databases were left over from earlier runs, are not this repair's, and were not touched: `CictEngIdentityIntegrationTests_c706b6bc…`, `CictEngIdentityTests_026499b9…` and `CictEngIdentityTests_614ebc83…`. The LocalDB databases were only listed, never touched. The fixed-schedule reconciler's "cannot open database" log lines before migration are existing test noise, not failures.

**Secrets.** Test credentials are generated at runtime and never written. A scan of this folder and the new test files for JWTs, private-key headers and credential values found nothing.

## Changed files: Portal `F:\CODEX\CICT-ENG_MAIN_PAGE` (uncommitted)

**Modified:**

- `src/CictEng.Identity/Authentication/IdentityRuntimeExtensions.cs`: `AddProvisioningHttpClient` with redirects refused, and EQ validation by environment.
- `src/CictEng.Identity/Provisioning/EqMaintenanceProvisioningOptions.cs`: HTTPS or Development-loopback rule, exact path, `Validate(options, allowLoopbackHttp)`.
- `src/CictEng.Identity/Authentication/IdentityAccessTokenService.cs` and `src/CictEng.Identity/Endpoints/IdentityAdministrationEndpoints.cs` (launcher, access-status): role-set comparison.
- `src/portal-web/src/portalApi.ts` and `src/portal-web/src/App.tsx`: return target kept through the password change.
- `src/portal-web/src/App.test.tsx`
- `tests/CictEng.Identity.IntegrationTests/EqMaintenancePortalOnboardingTests.cs` and `tests/CictEng.Identity.IntegrationTests/IdentityWebApplicationFactory.cs` (projection overload with explicit role JSON)
- `tests/CictEng.Phase1.IntegrationTests/Phase1IdentityFactory.cs`, `tests/CictEng.Phase1.IntegrationTests/Phase1IntegratedSsoTests.cs` and `tests/CictEng.Phase1.IntegrationTests/RelyingAppTestHosts.cs`

**New:**

- `src/CictEng.Identity/Provisioning/ApplicationProjectionRoles.cs`
- `tests/CictEng.Identity.IntegrationTests/ProvisioningTransportSecurityTests.cs`
- `tests/CictEng.Identity.IntegrationTests/ProjectionRoleOrderTests.cs`

**Evidence in this folder:** this report, `portal-dotnet-tests.txt`, `portal-web-checks.txt`, the refreshed [`safety-cicteng-auth-0.3.0.patch`](safety-cicteng-auth-0.3.0.patch) and [`G1-checklist.md`](G1-checklist.md).

## Decisions for the orchestrator to record

1. **F2:** Portal-to-application provisioning clients never follow redirects; a 3xx fails closed through the existing status mapping. The EQ connector needs HTTPS and the exact path `/eq-maintenance/`, except plain HTTP to a loopback host while Identity's environment is Development. This environment gate matches the Identity ephemeral-signing-key pattern and keeps the P05 local runner working unchanged. The UMMS, PayPrep and Safety address rules are unchanged.
2. **F4:** Projection readiness compares the desired and applied role lists as exact ordinal sets, read-only, at the issuer, the launcher and access-status. There is no data migration and no startup job. This supersedes the D-257(b) note that unsorted rows "are rewritten on the next change". Comparison is now case-sensitive, where SQL collation had been case-insensitive. Normal write paths cannot produce a case difference, because convergence echoes are validated ordinally.
3. **F6:** Portal routes carry the validated return target as `?returnUrl=` through `/change-password` and the next `/login`, using the same `isSafePortalReturn` rules.
4. **F1 (Portal part):** the Phase1 integrated regression now uses the current binding model (Ready projections; Portal-owned UMMS and PayPrep accounts) and includes an EQ-bearing token case.

## Open items and who must act

1. **F1 / G1 remains open (Blocking for enabling EQ).** These are outside this repair's write boundary:
   - The Safety owner applies the refreshed patch, tests and redeploys.
   - The UMMS and PayPrep owners rebuild from a Portal checkout that contains 0.3.0 and redeploy.
   - Each owner records the deployed `CictEng.Auth.dll` version and a pilot sign-in.
   - Every deployment needs the user's explicit authorization.

   `eq-maintenance` stays disabled. See [`G1-checklist.md`](G1-checklist.md).
2. **New P12 prerequisite from F2.** The committed Portal issuer is `http://10.96.40.226:8080/auth`, and production Identity (environment Production) now refuses a plain-HTTP EQ provisioning address. P12 needs either an HTTPS EQ address reachable by Identity or an explicit, reviewed user decision allowing loopback HTTP in production. Until then, EQ provisioning cannot be enabled in production. Provisioning is disabled anyway until G1.
3. **F6 rendered verification** is pending the orchestrator's integrated browser walkthrough. The local runner needs no change: it starts Identity in Development with a loopback HTTP EQ address, which F2 still allows.
4. **Unchanged from P05:**
   - The Portal has no SDK pin. `LegacyMigrationToolTests` does not compile under SDK 10; this needs an owner decision.
   - The deployment-script root exclusions are needed before P12.
   - `LOGIN_APPLICATIONS` must be updated in the release that enables EQ.
5. **Next prompt:** repeat **R03** independently after both repair halves (Portal and EQ) are complete. Do not start P06.
