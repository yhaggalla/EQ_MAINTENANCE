using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Application.Provisioning;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Users;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Files;
using Cict.EqMaintenance.Infrastructure.Provisioning;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Imports;

public sealed partial class DemoSeeder
{
    private sealed record DemoActors(ActorContext EqUser, ActorContext EqHead, ActorContext Admin, int HierarchyCount);

    private async Task<DemoActors> EnsureDemoActorsAsync(ActorContext seed, CancellationToken ct)
    {
        var users = new UserProfileProvisioner(db, clock);
        var approvals = new ApprovalWork(db, clock);
        var profiles = new (string Subject, string Name, string Display, string Role, string Section, string Level)[]
        {
            ("5b249283-960f-4d56-8408-91ca5a93bbe1", "demo-hod", "Demo Engineering HOD", EqRoles.EqTeam, EngineeringHierarchy.Eq, EngineeringHierarchy.Hod),
            ("5b249283-960f-4d56-8408-91ca5a93bbe2", "demo-eq-head", "Demo EQ Section Head", EqRoles.EqTeam, EngineeringHierarchy.Eq, EngineeringHierarchy.SectionHead),
            ("5b249283-960f-4d56-8408-91ca5a93bbe3", "demo-fac-head", "Demo FAC Section Head", EqRoles.FacTeam, EngineeringHierarchy.Fac, EngineeringHierarchy.SectionHead),
            ("5b249283-960f-4d56-8408-91ca5a93bbe4", "demo-eq-user", "Demo EQ User", EqRoles.EqTeam, EngineeringHierarchy.Eq, EngineeringHierarchy.User),
            ("5b249283-960f-4d56-8408-91ca5a93bbe5", "demo-fac-user", "Demo FAC User", EqRoles.FacTeam, EngineeringHierarchy.Fac, EngineeringHierarchy.User),
            ("5b249283-960f-4d56-8408-91ca5a93bbe6", "demo-approval-admin", "Demo approvals Admin", EqRoles.Admin, "", ""),
        };
        var actors = new Dictionary<string, ActorContext>(StringComparer.Ordinal);
        foreach (var person in profiles)
        {
            var subject = Guid.Parse(person.Subject);
            var profileId = await db.UserProfiles.Where(profile => profile.PortalSubjectId == subject).Select(profile => (Guid?)profile.ProfileId).SingleOrDefaultAsync(ct);
            if (profileId is null)
            {
                var provisioned = await users.ConvergeCoreAsync(new DesiredProfile(subject, null, 1, Hashing.Sha256Hex(person.Name), person.Name,
                    UserProfile.Normalize(person.Name), person.Display, null, [person.Role], true), "seed-demo", ct);
                profileId = provisioned.LocalUserId;
                if (person.Section.Length > 0)
                    await approvals.AssignAsync(seed, profileId.Value, new AssignHierarchy(person.Section, person.Level, 0, "Demo approval hierarchy"), ct);
            }
            actors.Add(person.Name, new ActorContext(profileId.Value, subject, "seed-demo"));
        }

        return new DemoActors(actors["demo-eq-user"], actors["demo-eq-head"], actors["demo-approval-admin"], profiles.Length - 1);
    }

    private async Task ReplayApprovalsAsync(DemoActors actors, CancellationToken ct)
    {
        var approvals = new ApprovalWork(db, clock);
        var requester = actors.EqUser;
        var decider = actors.EqHead;
        var status = new StatusWork(db, clock);
        var isolated = await db.Equipment.AsNoTracking().Where(asset => asset.DataOrigin == DataOrigins.DevelopmentFixture && asset.CurrentStatus == OperationalStatuses.Isolated)
            .OrderBy(asset => asset.Code).Take(2).ToListAsync(ct);
        foreach (var asset in isolated)
        {
            var body = new ChangeStatus(OperationalStatuses.ReadyForOps, "Demo readiness check complete", null, asset.CurrentStatusChangeId);
            var change = new ApprovalChange(EngineeringHierarchy.Eq, "status.change", $"equipment:{asset.Id}", asset.Id, asset.Id,
                asset.CurrentStatusChangeId?.ToString() ?? "none", $"Set Ready for OPS: {asset.Code}", new { asset.CurrentStatus, asset.Lifecycle });
            var result = await approvals.GateAsync(requester, change, body, body.Reason, token => status.ChangeAsync(requester, asset.Id, body, token), ct);
            if (asset.Id == isolated[^1].Id)
                await approvals.DecideAsync(decider, RequestId(result), ApprovalRequest.Rejected, "Demo: confirm the handover inspection first.",
                    (_, _, _) => Task.CompletedTask, ct);
        }

        var job = await db.Jobs.AsNoTracking().Where(item => item.PlannedOn != null && !item.IsCancelled && item.WorkStatus == WorkStatuses.Pending)
            .OrderBy(item => item.Number).FirstAsync(ct);
        var version = Versions.Token(job.RowVersion);
        var edit = new EditJob(version, new JobTargetIn(job.TargetLevel, job.MainInstanceId, job.SubInstanceId, job.PartPositionId),
            job.Kind, job.Title, job.Description, job.Priority, BusinessDate.Text(job.PlannedOn!.Value.AddDays(1)), job.ResponsiblePerson);
        var jobChange = new ApprovalChange(EngineeringHierarchy.Eq, "job.edit", $"job:{job.Id}", job.Id, job.EquipmentId,
            version, $"Extend job due date: {job.Number}", new { job.PlannedOn, job.WorkStatus, job.IsCancelled });
        var engine = new InstallationEngine(db);
        var jobWork = new JobWork(db, clock, engine, new SparePartRegister(db, clock, engine), new NoCompletionFaults(), new EvidenceWork(db, clock));
        var jobRequest = await approvals.GateAsync(requester, jobChange, edit, "Demo: allow one more day for parts delivery.",
            token => jobWork.EditAsync(requester, job.Id, edit, token), ct);
        await approvals.DecideAsync(decider, RequestId(jobRequest), ApprovalRequest.Approved,
            null, async (_, _, token) => await jobWork.EditAsync(requester, job.Id, edit, token), ct);

    }

    private async Task<DemoSeedReport> WithDemoApprovalCountsAsync(DemoSeedReport report, DemoActors actors, CancellationToken ct)
    {
        var actorIds = new[] { actors.EqUser.ProfileId, actors.EqHead.ProfileId, actors.Admin.ProfileId };
        return report with
        {
            DemoHierarchyProfiles = actors.HierarchyCount,
            DemoApprovalHistoryRecorded = true,
            DemoApprovals = await db.ApprovalRequests.AsNoTracking().Where(item => actorIds.Contains(item.RequestedById))
                .GroupBy(item => item.State).ToDictionaryAsync(group => group.Key, group => group.Count(), ct),
        };
    }

    private async Task RecordDemoApprovalAsync(ApprovalWork approvals, ActorContext actor, string operation, string targetKey,
        Guid? target, Guid? equipment, string version, string label, object? before, object request, string? reason,
        Func<CancellationToken, Task<CommandOutcome>> apply, CancellationToken ct)
    {
        var outcome = await approvals.GateAsync(actor, new ApprovalChange(EngineeringHierarchy.Eq, operation, targetKey, target, equipment,
            version, label, before), request, reason, apply, ct);
        if (outcome.Status == 202) throw new ImportRefusedException("Refused: the demo approver no longer holds the required authority.");
    }

    private async Task BackfillDemoApprovalHistoryAsync(ActorContext seed, DemoActors actors, CancellationToken ct)
    {
        var approvals = new ApprovalWork(db, clock);
        var entries = await db.AuditEntries.AsNoTracking().Where(entry => entry.ActorProfileId == seed.ProfileId && entry.CorrelationId == seed.CorrelationId
            && (entry.Action == "job.cancel" || entry.Action == "replacement.amend" || entry.Action == "installation.amend"
                || entry.Action == "parameter.record" || entry.Action == "status.change")).OrderBy(entry => entry.Id).ToListAsync(ct);
        foreach (var entry in entries)
        {
            var entity = Guid.Parse(entry.EntityId);
            var before = JsonSerializer.Deserialize<JsonElement>(entry.BeforeJson ?? "null");
            var after = JsonSerializer.Deserialize<JsonElement>(entry.AfterJson ?? "null");
            Guid? target = entity;
            var approver = actors.EqHead;
            var (operation, key, label) = entry.Action switch
            {
                "job.cancel" => ("job.cancel", $"job:{entity}", "Cancel job"),
                "replacement.amend" => ("job.correct", "", "Correct job"),
                "installation.amend" => ("sparepart.amend", "", "Amend spare-part record"),
                "parameter.record" => ("parameter.record", "", "Record technical value"),
                _ => ("status.change", $"equipment:{entry.EquipmentId}", "Set Ready for OPS"),
            };
            switch (operation)
            {
                case "job.correct":
                    target = await db.ReplacementLines.Where(line => line.Id == entity).Select(line => line.JobId).SingleAsync(ct);
                    key = $"job:{target}";
                    approver = actors.Admin;
                    break;
                case "sparepart.amend":
                    target = await db.Installations.Where(item => item.Id == entity).Select(item => item.PartPositionId).SingleAsync(ct);
                    key = $"position:{target}";
                    break;
                case "parameter.record":
                    var value = await db.ParameterValues.AsNoTracking().SingleAsync(item => item.Id == entity, ct);
                    target = null;
                    key = $"parameter:{value.ScopeId}:{value.ParameterCode}";
                    label += $": {value.ParameterCode}";
                    break;
                case "status.change":
                    if (before.GetProperty("status").GetString() != OperationalStatuses.Isolated
                        || after.GetProperty("status").GetString() != OperationalStatuses.ReadyForOps) continue;
                    target = entry.EquipmentId;
                    break;
            }
            await RecordDemoApprovalAsync(approvals, approver, operation, key, target, entry.EquipmentId, $"demo-audit:{entry.Id}",
                $"{label} (demo history backfill)", before, new { after, demoReplayAuditId = entry.Id, entry.ActorProfileId, entry.OccurredUtc },
                $"Backfill of an existing demo change: {entry.Reason}", _ => Task.FromResult(new CommandOutcome(200, new { })), ct);
        }
    }

    private static Guid RequestId(CommandOutcome result) => JsonSerializer.SerializeToElement(result.Body, SeedJson).GetProperty("approvalId").GetGuid();
}
