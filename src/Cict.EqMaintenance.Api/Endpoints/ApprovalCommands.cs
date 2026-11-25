using System.Text.Json;
using Cict.EqMaintenance.Api.Security;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Application.Access;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Parameters;
using Cict.EqMaintenance.Domain.Users;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Fac;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Api.Endpoints;

internal sealed class ApprovalCommands(EqDbContext db, ApprovalWork approvals, JobWork jobs, SparePartRegister spares,
    StatusWork status, TechnicalDataWork technical, FacWork fac, FacPhotos photos, FacQuery facQuery)
{
    internal static string? Reason(HttpContext ctx) => ctx.Request.Headers.TryGetValue("X-Eq-Approval-Reason", out var value)
        ? Uri.UnescapeDataString(value.ToString()) : null;

    internal async Task<CommandOutcome> RunAsync(ActorContext actor, string operation, Guid? target, Guid? equipmentId, object body,
        string? suppliedReason, EqResolution resolution, Func<CancellationToken, Task<CommandOutcome>> apply, CancellationToken ct)
    {
        var change = await InspectAsync(operation, target, equipmentId, body, ct);
        if (change is null) return await apply(ct);
        var requested = JsonSerializer.SerializeToElement(body, Json.Web);
        var reason = suppliedReason ?? (requested.TryGetProperty("reason", out var field) && field.ValueKind == JsonValueKind.String ? field.GetString() : null);
        if (suppliedReason is not null && body is FacUndoBody)
            apply = token => fac.UndoAsync(actor, target!.Value, new FacUndoBody(reason), token);
        if (suppliedReason is not null && body is FacPhotoRemoveBody)
            apply = token => photos.RemoveAsync(actor, target!.Value, new FacPhotoRemoveBody(reason),
                new FacCaller(actor.ProfileId, resolution.Features, resolution.Roles, resolution.Overrides), facQuery, token);
        if (suppliedReason is not null && body is ChangeStatus changeStatus)
            apply = token => status.ChangeAsync(actor, target!.Value, changeStatus with { Reason = reason }, token);
        return await approvals.GateAsync(actor, change, requested, reason, apply, ct,
            body is CreateJob create ? ct => jobs.ValidateCreateAsync(create, ct) : null);
    }

    internal async Task ApplyAsync(ApprovalRequest request, UserProfile requester, ActorContext decider, AccessOverrides overrides, CancellationToken ct)
    {
        var roles = requester.Roles.Select(role => role.RoleCode).ToArray();
        var features = AccessEvaluator.Effective(roles, overrides);
        var caller = new FacCaller(requester.ProfileId, features, roles, overrides);
        bool Has(string feature) => features.Contains(feature);
        var stillAllowed = request.Operation switch
        {
            "parameter.record" => Has(EqFeatures.EqWork) && Has(EqFeatures.EqJobsView),
            "fac.job.edit" => Has(EqFeatures.FacMasterListManage) || Has(EqFeatures.FacOneTimeJobsAdd),
            "fac.job.deactivate" => Has(EqFeatures.FacMasterListManage),
            "fac.undo" => Has(EqFeatures.FacWork),
            "fac.photo.remove" => Has(EqFeatures.FacWork) || Has(EqFeatures.FacWorkAdmin),
            "job.create" or "job.edit" or "job.cancel" or "status.change" or "sparepart.amend" => Has(EqFeatures.EqWork),
            _ => false,
        };
        if (!requester.IsActive || !stillAllowed)
            throw EqProblemException.Conflict("approval_requester_access_changed", "The requester no longer has the original action permission. Reject this request or ask for a new one.");

        var requesterActor = new ActorContext(requester.ProfileId, requester.PortalSubjectId, decider.CorrelationId, decider.IdempotencyKey);
        var target = request.TargetId.GetValueOrDefault();
        var equipment = request.EquipmentId.GetValueOrDefault();
        T Read<T>() => JsonSerializer.Deserialize<T>(request.RequestedJson, Json.Web)!;
        try
        {
            switch (request.Operation)
            {
                case "job.create":
                    var create = Read<CreateJob>();
                    await CheckAsync(create);
                    await jobs.CreateAsync(requesterActor, create, ct);
                    break;
                case "job.edit":
                    var edit = Read<EditJob>();
                    await CheckAsync(edit);
                    await jobs.EditAsync(requesterActor, target, edit, ct);
                    break;
                case "job.cancel":
                    var cancel = Read<JobVersionReason>();
                    await CheckAsync(cancel);
                    await jobs.CancelAsync(requesterActor, target, cancel, Has(EqFeatures.EqWorkAdmin), ct);
                    break;
                case "status.change":
                    var setStatus = Read<ChangeStatus>();
                    await CheckAsync(setStatus);
                    await status.ChangeAsync(requesterActor, equipment, setStatus with { Reason = request.Reason }, ct);
                    break;
                case "sparepart.amend":
                    var amend = Read<AmendCurrent>();
                    await CheckAsync(amend);
                    await spares.AmendAsync(requesterActor, equipment, target, amend, ct);
                    break;
                case "parameter.record":
                    var record = Read<RecordTechnicalValue>();
                    await CheckAsync(record);
                    await technical.RecordAsync(requesterActor, record, ct);
                    break;
                case "fac.job.edit":
                    var facEdit = Read<EditFacJob>();
                    await CheckAsync(facEdit);
                    await fac.EditAsync(requesterActor, target, facEdit, caller, ct);
                    break;
                case "fac.job.deactivate":
                    var deactivate = Read<FacVersionReason>();
                    await CheckAsync(deactivate);
                    await fac.SetActiveAsync(requesterActor, target, deactivate, false, ct);
                    break;
                case "fac.undo":
                    var undo = Read<FacUndoBody>();
                    await CheckAsync(undo);
                    await fac.UndoAsync(requesterActor, target, undo with { Reason = request.Reason }, ct, request.RequestedUtc);
                    break;
                case "fac.photo.remove":
                    var remove = Read<FacPhotoRemoveBody>();
                    await CheckAsync(remove);
                    await photos.RemoveAsync(requesterActor, target, remove with { Reason = request.Reason }, caller, facQuery, ct, request.RequestedUtc);
                    break;
                default: throw new InvalidOperationException("This approval operation cannot be replayed.");
            }
        }
        catch (EqProblemException problem) when (problem.Status is 404 or 409 && problem.Code != "approval_stale")
        {
            throw Stale();
        }

        async Task CheckAsync(object body)
        {
            var current = await InspectAsync(request.Operation, request.TargetId, request.EquipmentId, body, ct);
            if (current?.Version != request.TargetVersion || current.TargetKey != request.TargetKey) throw Stale();
        }
    }

    private static EqProblemException Stale() => EqProblemException.Conflict("approval_stale", "The live record changed since this request was raised. Nothing was applied. Reject or withdraw it and raise a new request.");

    private async Task<ApprovalChange?> InspectAsync(string operation, Guid? target, Guid? equipmentId, object body, CancellationToken ct)
    {
        var id = target.GetValueOrDefault();
        ApprovalChange Eq(string key, string version, string label, object? old, Guid? equipment = null) =>
            new(EngineeringHierarchy.Eq, operation, key, target, equipment ?? equipmentId, version, label, old);
        ApprovalChange Fac(Guid jobId, string version, string label, object? old) =>
            new(EngineeringHierarchy.Fac, operation, $"fac-job:{jobId}", target, null, version, label, old);

        switch (operation)
        {
            case "job.create" when body is CreateJob { EquipmentTypeCode: { } typeCode }:
                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT [Id] FROM [eq].[EquipmentType] WITH (UPDLOCK, HOLDLOCK) WHERE [Code] = {typeCode}", ct);
                var type = await db.EquipmentTypes.AsNoTracking().SingleOrDefaultAsync(item => item.Code == typeCode, ct)
                    ?? throw EqProblemException.Validation("equipmentTypeCode", "Unknown equipment type.");
                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT [Id] FROM [eq].[Equipment] WITH (UPDLOCK, HOLDLOCK) WHERE [EquipmentTypeId] = {type.Id} AND [Lifecycle] = {Lifecycles.Active}", ct);
                var members = await db.Equipment.AsNoTracking().Where(item => item.EquipmentTypeId == type.Id && item.Lifecycle == Lifecycles.Active)
                    .OrderBy(item => item.Id).Select(item => item.Id).ToListAsync(ct);
                return Eq($"type-project:{type.Code}", Hashing.Sha256Hex(Json.Serialize(new { type.RowVersion, members })),
                    $"Type-wide project: {type.Code}", new { activeEquipmentCount = members.Count });

            case "job.edit":
            case "job.cancel":
            case "job.reopen":
            case "job.correct":
                await jobs.LockAsync(id, ct);
                var job = await db.Jobs.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id, ct) ?? throw EqProblemException.NotFound();
                var jobLabel = operation switch { "job.cancel" => "Cancel job", "job.reopen" => "Reopen job", _ => "Extend job due date" };
                object oldJob = new { job.PlannedOn, job.WorkStatus, job.IsCancelled };
                if (body is EditJob edit && !(BusinessDate.Optional(edit.PlannedOn, "plannedOn") > job.PlannedOn)) return null;
                if (body is CorrectJob correction)
                {
                    var amendments = correction.LineAmendments?.Where(line => line.LineId.HasValue && line.ReplacedOn is not null).ToList() ?? [];
                    var lineIds = amendments.Select(line => line.LineId!.Value).ToArray();
                    var oldLines = await db.ReplacementLines.AsNoTracking().Where(line => line.JobId == id && lineIds.Contains(line.Id))
                        .Select(line => new { line.Id, line.ReplacedOn }).ToListAsync(ct);
                    var laterReplacement = oldLines.Any(line => amendments.Any(editLine => editLine.LineId == line.Id &&
                        BusinessDate.Optional(editLine.ReplacedOn, "replacedOn") > line.ReplacedOn));
                    var laterJob = BusinessDate.Optional(correction.Job?.PlannedOn, "plannedOn") > job.PlannedOn;
                    if (!laterJob && !laterReplacement) return null;
                    if (!laterJob) jobLabel = "Move recorded replacement date later";
                    oldJob = new { job.PlannedOn, replacementDates = oldLines };
                }
                return Eq($"job:{id}", Versions.Token(job.RowVersion), $"{jobLabel}: {job.Number}", oldJob, job.EquipmentId);

            case "status.change" when body is ChangeStatus { Status: OperationalStatuses.ReadyForOps }:
            case "equipment.retire":
            case "equipment.reactivate":
                await Locks.EquipmentAsync(db, id, ct);
                var asset = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id, ct) ?? throw EqProblemException.NotFound();
                if (operation == "status.change" && asset.CurrentStatus != OperationalStatuses.Isolated) return null;
                var equipmentLabel = operation switch { "equipment.retire" => "Retire", "equipment.reactivate" => "Reactivate", _ => "Set Ready for OPS" };
                var equipmentVersion = operation == "status.change" ? asset.CurrentStatusChangeId?.ToString() : Versions.Token(asset.RowVersion);
                return Eq($"equipment:{id}", equipmentVersion ?? "none", $"{equipmentLabel}: {asset.Code}", new { asset.CurrentStatus, asset.Lifecycle }, id);

            case "sparepart.amend":
            case "sparepart.voidLatest":
            case "sparepart.designation":
                await spares.LockAsync(id, ct);
                var position = await db.PartPositions.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id && item.EquipmentId == equipmentId, ct);
                if (position is null) return null;
                var condition = await db.SparePartConditions.AsNoTracking().SingleOrDefaultAsync(item => item.PartPositionId == id, ct);
                if (body is PositionSparePart designation)
                {
                    if (!position.IsMajorSparePart || designation.IsMajorSparePart != true) return null;
                    var oldLife = position.ExpectedLifeMonthsOverride ?? await DefaultLifeAsync(position.SparePartTypeId);
                    var newLife = designation.ExpectedLifeMonthsOverride ?? await DefaultLifeAsync(designation.SparePartTypeId);
                    if (!(newLife > oldLife)) return null;
                    return Eq($"position:{id}", Versions.Token(position.RowVersion), "Extend spare-part expected life", new { expectedLifeMonths = oldLife });
                }
                var spareLabel = operation == "sparepart.amend" ? "Amend spare-part record" : "Void latest spare-part record";
                return Eq($"position:{id}", condition is null ? "none" : Versions.Token(condition.RowVersion), spareLabel,
                    condition is null ? null : new { condition.ReplacedOn, condition.Condition, condition.ItemDescription, condition.Brand, condition.ModelOrPartNumber, condition.SerialNumber });

            case "sparepart.type.edit" when body is EditSparePartType spareType:
                var previous = await db.SparePartTypes.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id, ct) ?? throw EqProblemException.NotFound();
                return spareType.DefaultExpectedLifeMonths > previous.DefaultExpectedLifeMonths
                    ? Eq($"spare-type:{id}", Versions.Token(previous.RowVersion), $"Extend default spare-part life: {previous.Code}", new { previous.DefaultExpectedLifeMonths }) : null;

            case "parameter.record" when body is RecordTechnicalValue parameter:
                return await ParameterAsync(parameter.ParameterCode, "equipmentModel", parameter.ModelId);
            case "parameter.resolve" when body is ResolveParameter resolve:
                return await ParameterAsync(resolve.ParameterCode, resolve.ScopeType, resolve.ScopeId);

            case "fac.job.edit":
            case "fac.job.deactivate":
                await fac.LockAsync(id, ct);
                var facJob = await db.FacJobs.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id, ct) ?? throw EqProblemException.NotFound();
                var frequency = await db.FacFrequencies.AsNoTracking().Where(item => item.Id == facJob.FrequencyId).Select(item => item.Code).SingleOrDefaultAsync(ct);
                if (body is EditFacJob facEdit && string.Equals(facEdit.FrequencyCode, frequency, StringComparison.OrdinalIgnoreCase)) return null;
                return Fac(id, Versions.Token(facJob.RowVersion), $"{(body is EditFacJob ? "Change FAC frequency" : "Deactivate FAC job")}: {facJob.Name}", new { frequencyCode = frequency, facJob.State });

            case "fac.undo":
                await fac.LockForUpdateAsync(id, ct);
                var update = await db.FacProgressUpdates.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id, ct) ?? throw EqProblemException.NotFound();
                var updateJob = await db.FacJobs.AsNoTracking().SingleAsync(item => item.Id == update.FacJobId, ct);
                return Fac(updateJob.Id, Versions.Token(updateJob.RowVersion), $"Undo FAC progress: {updateJob.Name}", new { update.Quantity, update.WorkDate, update.State });

            case "fac.photo.remove":
                await fac.LockForPhotoAsync(id, ct);
                var photo = await db.FacPhotos.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id, ct) ?? throw EqProblemException.NotFound();
                var photoJob = await db.FacJobs.AsNoTracking().SingleAsync(item => item.Id == photo.FacJobId, ct);
                return Fac(photoJob.Id, Versions.Token(photoJob.RowVersion), $"Remove FAC photo: {photoJob.Name}", new { photo.Purpose, photo.State });

            case "fac.correction" when body is FacCorrectBody facCorrection:
                var cycle = await db.FacCycles.AsNoTracking().SingleOrDefaultAsync(item => item.Id == id, ct) ?? throw EqProblemException.NotFound();
                var laterDue = BusinessDate.Optional(facCorrection.Cycle?.DueOn, "dueOn") > cycle.DueOn;
                var undo = facCorrection.Cycle?.Reopen == true || facCorrection.Updates?.Any(item => item.Void == true) == true;
                return laterDue || undo ? Fac(cycle.FacJobId, Versions.Token(cycle.RowVersion), laterDue ? "Extend FAC job due date" : "Undo FAC progress by correction",
                    new { cycle.DueOn, cycle.WorkState }) : null;

            case "fac.job.dueDate" when body is FacDueDateBody date:
                var open = await db.FacCycles.AsNoTracking().SingleOrDefaultAsync(item => item.FacJobId == id && item.Basis == FacCycleBases.Rolling &&
                    (item.WorkState == FacWorkStates.Pending || item.WorkState == FacWorkStates.InProgress), ct);
                return open is not null && BusinessDate.Optional(date.DueOn, "dueOn") > open.DueOn
                    ? Fac(id, Versions.Token(open.RowVersion), "Extend FAC job due date", new { open.DueOn }) : null;

            default: return null;
        }

        async Task<int?> DefaultLifeAsync(Guid? typeId) => await db.SparePartTypes.AsNoTracking().Where(item => item.Id == typeId)
            .Select(item => item.DefaultExpectedLifeMonths).SingleOrDefaultAsync(ct);

        async Task<ApprovalChange> ParameterAsync(string? code, string? scopeType, Guid? scopeId)
        {
            await technical.LockAsync(code, ct);
            var value = await db.ParameterValues.AsNoTracking().SingleOrDefaultAsync(item => item.ParameterCode == code && item.ScopeType == scopeType
                && item.ScopeId == scopeId && item.IsCurrent, ct);
            object? previous = value is null ? null : new { value.NumericValue, value.TextValue, value.Unit, value.Condition, value.SourceNote };
            if (previous is null && scopeType == "equipmentModel")
            {
                var observations = await db.ParameterObservations.AsNoTracking().Where(item => item.EquipmentModelId == scopeId && item.ParameterCode == code).ToListAsync(ct);
                var source = SourceConflictRule.IsConflict(observations) ? null : SourceConflictRule.Representative(observations);
                if (source is not null) previous = new { source.NumericValue, source.TextValue, source.Unit, source.Condition, basis = "source observation" };
            }
            return Eq($"parameter:{scopeId}:{code}", value?.Id.ToString() ?? "none", $"Change technical value: {code}", previous);
        }
    }
}
