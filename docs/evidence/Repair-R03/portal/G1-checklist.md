# Gate G1 checklist: shared-token consumers on CictEng.Auth 0.3.0 or later

This checklist was refreshed by Repair-R03 on 21 November 2026 and replaces the matrix text in the P05 handover. G1 must be met before rollout step 5, when a PortalAdmin enables `eq-maintenance` ([integration plan §6](../../../PORTAL_INTEGRATION_PLAN.md)).

**Status: G1 is not met. Keep `eq-maintenance` disabled in every shared environment.**

A source build, a test run or an `artifacts/` bundle is not G1 evidence. G1 needs evidence from each deployed app: the file version of `CictEng.Auth.dll` in that app's IIS folder, plus a sign-in check by a pilot user who holds an EQ role and that app's role.

| # | Consumer | How it gets the contract | Local evidence (Repair-R03) | Deployed evidence still required | Who acts |
|---|---|---|---|---|---|
| 1 | Identity / Portal (`/auth`, Portal host) | Project reference | The Portal branch `feature/eq-maintenance-p05` carries 0.3.0. Its tests pass: Auth 31/31, Identity 39/39, Identity integration 97/97, Host 2/2 and Architecture 2/2. | Release Identity and Portal with migration `20261121190000_AddEqMaintenanceApplicationRegistry` applied and the application disabled. Record the deployed `CictEng.Auth.dll` version under `C:\inetpub\CictEngPortal\auth`. | Portal owner, under the user's explicit deployment authorization |
| 2 | UMMS API | Source `ProjectReference` to the Portal `src/CictEng.Auth` | The current UMMS working tree compiles against Portal 0.3.0 source. The integrated regression passes 2/2: UMMS maps an EQ-bearing token to its own single role (`Requester`). The UMMS repository was not changed. | Rebuild from a Portal checkout that contains 0.3.0 and redeploy. Record the deployed DLL version and a pilot sign-in. | UMMS owner |
| 3 | PayPrep API, including the four snapshot folders | Source `ProjectReference` | The current PayPrep working tree compiles against 0.3.0 source. The integrated regression passes 2/2: PayPrep accepts an EQ-bearing token and its principal holds no `eq-maintenance:*` role. The PayPrep repository was not changed. | Rebuild and redeploy as for UMMS. Never release a snapshot folder from a pre-0.3.0 Portal checkout. Record the deployed DLL version and a pilot sign-in. | PayPrep owner |
| 4 | Safety API | `PackageReference CictEng.Auth 0.2.1` at `src/Cict.Safety.Api/Cict.Safety.Api.csproj:9` | The refreshed patch proposal [`safety-cicteng-auth-0.3.0.patch`](safety-cicteng-auth-0.3.0.patch) applies to HEAD `4384439` and to the owner's current working tree; this was checked on scratch copies. It has not been applied. | Apply the patch, rebuild, run the Safety tests and redeploy. Record the deployed DLL version and a pilot sign-in. | Safety owner |
| 5 | EQ | `PackageReference CictEng.Auth 0.3.0` (the `packages/` copy, sha256 `c78ae6a9…cf68`) | Covered by the EQ repository, which has its own repair. EQ cannot start on 0.2.1 (RC-13). | Deployed in P12, with provisioning disabled until step 4. | EQ (P12), under the user's authorization |

**Last deployed versions on record.** These come from the local release bundles under the Portal `artifacts/`, which do not prove what is installed:

- Portal/Identity: `0.2.1+caf7afd`
- UMMS and PayPrep: `0.2.1+be0e8ed`
- Safety: `0.2.1+d00038f`

Each consumer rejects the whole token for an EQ-role holder until it runs 0.3.0. This was confirmed for 0.2.1 (RC-1) by P05 and by the R03 reviewer.

## Order

1. Bring the consumers in rows 1 to 4 to 0.3.0. The order among them does not matter while `eq-maintenance` stays disabled, because the issuer emits no EQ claims (RC-3).
2. Record the deployed DLL version for each consumer. Use the table below or the gate record in the handover.
3. Deploy EQ (step 3), then enable provisioning on both ends (step 4).
4. Only then may a PortalAdmin enable `eq-maintenance` (step 5). Pilot one user who also holds UMMS, PayPrep and Safety roles, and confirm that user can still sign in to each.

| Consumer | Deployed `CictEng.Auth.dll` file version | Recorded by / date | Pilot sign-in result |
|---|---|---|---|
| Identity / Portal | _unknown_ | | |
| UMMS | _unknown_ | | |
| PayPrep (live folder) | _unknown_ | | |
| Safety | _unknown_ | | |

## Repair-R03 deployment prerequisite (F2)

Starting with this repair, Identity accepts an EQ provisioning address only if it uses HTTPS and the path is exactly `/eq-maintenance/`. Plain HTTP is accepted only for a loopback EQ host while Identity runs in the Development environment. The committed Portal issuer is `http://10.96.40.226:8080/auth`, so production Identity cannot enable EQ provisioning over plain HTTP. Before step 4, P12 must choose one of these:

- an HTTPS EQ base address that Identity can reach, such as a loopback HTTPS binding with a trusted certificate;
- an explicit, reviewed decision by the user to allow loopback HTTP in production.

The UMMS, PayPrep and Safety connectors keep their existing address rules. They now only refuse redirects.
