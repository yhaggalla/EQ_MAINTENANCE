# Gate G1 checklist: shared-token consumers on CictEng.Auth 0.3.0 or later

This checklist was refreshed by Repair-R03 on 21 November 2026 and replaces the matrix text in the P05 handover. G1 must be met before rollout step 5, when a PortalAdmin enables `eq-maintenance` ([integration plan §6](../../../PORTAL_INTEGRATION_PLAN.md)).

**Status: G1 is not met. Keep `eq-maintenance` disabled in every shared environment.**

**Phase owner.** D-269 moves deployed verification to P12 release preparation and authorized rollout. R05 reviews the evidence. R03 can issue a local verdict from local compatibility and repair evidence while the deployed table below is pending.

The [21 November independent R03 repeat](../../R03/review-20261121-223734.md) corroborated the local DLL versions and checksums. F1 remains blocking until deployment evidence is recorded for each consumer. Safety Release still requires the approved ImageSharp license configuration.

**22 November deployed evidence check.** The user authorized checking and completing G1 and deferred the ImageSharp license configuration. The deployed IIS folder is absent on the workstation. A read-only SSH request through the configured `vm-b` alias timed out before it could read any DLL metadata. The documented Portal health endpoint also timed out. The deployed version and sign-in fields below remain unknown for all four consumers. Safety's Release build remains open until the license configuration is available.

Before enabling EQ, record the file version of `CictEng.Auth.dll` in each deployed consumer's IIS folder and confirm that standard sign-in still works while EQ is disabled. Source builds, test runs and release bundles are local compatibility evidence. The pilot with EQ and consumer roles follows controlled enablement under [integration plan §6](../../../PORTAL_INTEGRATION_PLAN.md).

| # | Consumer | How it gets the contract | Local evidence (Repair-R03) | Deployed evidence still required | Who acts |
|---|---|---|---|---|---|
| 1 | Identity / Portal (`/auth`, Portal host) | Project reference | The Portal branch `feature/eq-maintenance-p05` carries 0.3.0. Its tests pass: Auth 31/31, Identity 39/39, Identity integration 97/97, Host 2/2 and Architecture 2/2. | Release Identity and Portal with migration `20261121190000_AddEqMaintenanceApplicationRegistry` applied and the application disabled. Record the deployed `CictEng.Auth.dll` version under `C:\inetpub\CictEngPortal\auth`. | Portal owner, under the user's explicit deployment authorization |
| 2 | UMMS API | Source `ProjectReference` to the Portal `src/CictEng.Auth` | Isolated Release build from the current working tree at `7184bed` passed on SDK `8.0.428` using Portal `b96e9a8`. Output DLL file version `0.3.0.0`, SHA-256 `4ede560bc42f9d0f12292fd9a5b5228ad70543226d5ca1db63a45f7025b4dba8`. The earlier integrated regression (2/2) verified the `Requester` role. | Release from approved UMMS source and record the deployed DLL version and sign-in checks. | UMMS owner |
| 3 | PayPrep API, including the four snapshot folders | Source `ProjectReference` | Isolated Release build at `740d256` passed on SDK `8.0.428` using Portal `b96e9a8`. Output DLL file version `0.3.0.0`, SHA-256 `8181cd59fe78e7d39cab368812e89161244aa32c5ed41d06c6c8d291c1f42acd`. The earlier integrated regression (2/2) verified that EQ roles stay outside the PayPrep principal. All four snapshots reference Portal source. Existing DLLs in three snapshot folders and 20 local release bundles are `0.2.1.0`. | Release from the approved PayPrep source and record the deployed DLL version and sign-in checks. Rebuild any snapshot selected for release against the updated Portal source. | PayPrep owner |
| 4 | Safety API | `PackageReference CictEng.Auth 0.3.0` at `src/Cict.Safety.Api/Cict.Safety.Api.csproj:9` | The prepared patch was applied to the working tree at `4384439`. The verified 0.3.0 package was added and the validation and packaging scripts now expect it. Debug build passed on SDK `8.0.428`. API integration 15/15, Domain 28/28, Architecture 2/2. Output DLL file version `0.3.0.0`, SHA-256 `94c6a2ef5f6c2fe2058a51f7c213c5ca889a4ee6e6201d0071266adb98f92be2`. Release build halted at the license check for the existing ImageSharp 3.2.0 dependency. | Provide the approved ImageSharp license configuration in the build environment, verify the Release build and deploy through the authorized release process. Record the deployed DLL version and sign-in checks. | Safety owner |
| 5 | EQ | `PackageReference CictEng.Auth 0.3.0` (the `packages/` copy, sha256 `c78ae6a9…cf68`) | Covered by the EQ repository, which has its own repair. EQ cannot start on 0.2.1 (RC-13). | Deployed in P12, with provisioning disabled until step 4. | EQ (P12), under the user's authorization |

**Older release-bundle versions.** These were read from local Portal `artifacts/` bundles. The installed versions are still unknown.

- Portal/Identity: `0.2.1+caf7afd`
- UMMS and PayPrep: `0.2.1+be0e8ed`
- Safety: `0.2.1+d00038f`

Each consumer rejects the whole token for an EQ-role holder until it runs 0.3.0. This was confirmed for 0.2.1 (RC-1) by P05 and by the R03 reviewer.

## Order

1. Bring the consumers in rows 1 to 4 to 0.3.0. The order among them does not matter while `eq-maintenance` stays disabled, because the issuer emits no EQ claims (RC-3).
2. Record the deployed DLL version and standard sign-in result for each consumer. Use the table below or the gate record in the handover.
3. Deploy EQ (step 3), then enable provisioning on both ends (step 4).
4. Only then may a PortalAdmin enable `eq-maintenance` (step 5). Pilot one user who also holds UMMS, PayPrep and Safety roles, and confirm that user can still sign in to each.

| Consumer | Deployed `CictEng.Auth.dll` file version | Recorded by / date | Sign-in with EQ disabled | Cross-app pilot after enablement |
|---|---|---|---|---|
| Identity / Portal | _unknown_ | | | |
| UMMS | _unknown_ | | | |
| PayPrep (live folder) | _unknown_ | | | |
| Safety | _unknown_ | | | |

## Repair-R03 deployment prerequisite (F2)

Starting with this repair, Identity accepts an EQ provisioning address only if it uses HTTPS and the path is exactly `/eq-maintenance/`. Plain HTTP is accepted only for a loopback EQ host while Identity runs in the Development environment. The committed Portal issuer is `http://10.96.40.226:8080/auth`, so production Identity cannot enable EQ provisioning over plain HTTP. Before step 4, P12 must choose one of these:

- an HTTPS EQ base address that Identity can reach, such as a loopback HTTPS binding with a trusted certificate;
- an explicit, reviewed decision by the user to allow loopback HTTP in production.

The UMMS, PayPrep and Safety connectors keep their existing address rules. They now only refuse redirects.
