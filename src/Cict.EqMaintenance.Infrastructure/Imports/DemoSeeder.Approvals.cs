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
    private async Task<DemoSeedReport> ReplayApprovalsAsync(ActorContext seed, DemoSeedReport report, CancellationToken ct)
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
        };
        var actors = new Dictionary<string, ActorContext>(StringComparer.Ordinal);
        foreach (var person in profiles)
        {
            var subject = Guid.Parse(person.Subject);
            var provisioned = await users.ConvergeCoreAsync(new DesiredProfile(subject, null, 1, Hashing.Sha256Hex(person.Name), person.Name,
                UserProfile.Normalize(person.Name), person.Display, null, [person.Role], true), "seed-demo", ct);
            await approvals.AssignAsync(seed, provisioned.LocalUserId, new AssignHierarchy(person.Section, person.Level, 0, "Demo approval hierarchy"), ct);
            actors.Add(person.Name, new ActorContext(provisioned.LocalUserId, subject, "seed-demo"));
        }

        var requester = actors["demo-eq-user"];
        var decider = actors["demo-eq-head"];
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

        return report with
        {
            DemoHierarchyProfiles = profiles.Length,
            DemoApprovals = await db.ApprovalRequests.AsNoTracking().Where(item => item.RequestedById == requester.ProfileId)
                .GroupBy(item => item.State).ToDictionaryAsync(group => group.Key, group => group.Count(), ct),
        };
    }

    private static Guid RequestId(CommandOutcome result) => JsonSerializer.SerializeToElement(result.Body, SeedJson).GetProperty("approvalId").GetGuid();
}
