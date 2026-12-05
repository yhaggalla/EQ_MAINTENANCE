using System.Text.Json;
using Cict.EqMaintenance.Api.Http;
using Cict.EqMaintenance.Api.Options;
using Cict.EqMaintenance.Api.Security;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Users;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Work;

namespace Cict.EqMaintenance.Api.Endpoints;

/// <summary>
/// EQ work API (P07): special jobs, manual operational status and the spare-part condition register (API_CONTRACT s4.3, s4.4,
/// s4.5, s4.7, s4.8, s4.17, s4.18). Reads of work records need <c>eq.jobs.view</c>; writes need <c>eq.work</c> (EQ Team, Admin);
/// completed-work corrections, reopen and register voids need <c>eq.work.admin</c> (Admin). Management and FAC Team hold no write
/// feature, so every unsafe route answers them 403 on the server. POST commands need an Idempotency-Key; locking commands take
/// the aggregate lock before the idempotency re-check (DATA_CONTRACT s5.1).
/// </summary>
public static class WorkEndpoints
{
    private static readonly string[] Readers = [EqFeatures.EqFleetView, EqFeatures.EqJobsView];

    public static void MapEqWork(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup(EqPaths.ApiBase);

        // ---------------------------------------------------------------- identity/reference reads used by both EQ tabs
        api.MapGet("/equipment", (HttpContext ctx, StatusWork s) =>
            Query(ctx, ["type", "lifecycle", "q"], () => s.EquipmentListAsync(Str(ctx, "type"), Str(ctx, "lifecycle"), Str(ctx, "q"), ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.AnyFeature(Readers));
        api.MapGet("/catalog/selectable", (HttpContext ctx, JobWork s) =>
            Query(ctx, ["equipmentId"], () => s.SelectableAsync(Guid.TryParse(ctx.Request.Query["equipmentId"], out var id) ? id : throw EqProblemException.Validation("equipmentId", "Required."), ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.AnyFeature(EqFeatures.EqFleetView, EqFeatures.EqJobsView, EqFeatures.AdminAccess));
        api.MapGet("/spare-part-types", (HttpContext ctx, SparePartRegister s) => Query(ctx, [], () => s.TypesAsync(ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.AnyFeature(EqFeatures.EqJobsView, EqFeatures.AdminAccess));

        // ---------------------------------------------------------------- EQ Jobs tab reads (eq.jobs.view)
        var jobsView = api.MapGroup("").RequireAuthorization(EqPolicies.Feature(EqFeatures.EqJobsView));
        jobsView.MapGet("/equipment/{id:guid}/component-groups", (Guid id, HttpContext ctx, SparePartRegister service) =>
            Query(ctx, [], () => service.ComponentGroupsAsync(id, ctx.RequestAborted)));
        string[] jobParams = ["status", "includeCancelled", "equipmentId", "type", "kind", "mainCode", "subCode", "targetLevel", "dateField", "from", "to", "q", "mine", "display", "limit", "cursor", "sort"];
        jobsView.MapGet("/jobs", (HttpContext ctx, JobWork s, EqRequestContext eq) =>
            Query(ctx, jobParams, async () => await s.ListAsync(JobFilterFrom(ctx), await CallerAsync(ctx, eq), Limit(ctx), Str(ctx, "cursor"), ctx.RequestAborted)));
        jobsView.MapGet("/jobs/board-counts", (HttpContext ctx, JobWork s, EqRequestContext eq) =>
            Query(ctx, jobParams, async () => await s.BoardCountsAsync(JobFilterFrom(ctx), await CallerAsync(ctx, eq), ctx.RequestAborted)));
        jobsView.MapGet("/jobs/{id:guid}", (Guid id, HttpContext ctx, JobWork s) => Query(ctx, [], () => s.DetailAsync(id, ctx.RequestAborted)));
        jobsView.MapGet("/equipment/{id:guid}/positions/{positionId:guid}/installations", (Guid id, Guid positionId, HttpContext ctx, JobWork s) =>
            Query(ctx, [], () => s.PositionInstallationsAsync(id, positionId, ctx.RequestAborted)));
        // P08: scoped, de-duplicated history (API_CONTRACT s4.6, DATA s9); Jobs-tab data only, never called by the crane view.
        jobsView.MapGet("/equipment/{id:guid}/history", (Guid id, HttpContext ctx, HistoryQuery s) =>
            Query(ctx, ["scope", "targetId", "includeCancelled", "from", "to", "kind", "limit", "cursor"], () => s.HistoryAsync(id, new HistoryFilter(
                Str(ctx, "scope") ?? TargetLevels.Equipment, GuidParam(ctx, "targetId"), Str(ctx, "includeCancelled") == "true",
                BusinessDate.Optional(Str(ctx, "from"), "from"), BusinessDate.Optional(Str(ctx, "to"), "to"), Csv(ctx, "kind", JobKinds.All), Limit(ctx), Str(ctx, "cursor")), ctx.RequestAborted)));
        jobsView.MapGet("/equipment/{id:guid}/status-history", (Guid id, HttpContext ctx, StatusWork s) => Query(ctx, [], () => s.HistoryAsync(id, ctx.RequestAborted)));
        jobsView.MapGet("/status-board", (HttpContext ctx, StatusWork s) => Query(ctx, ["type", "q"], () => s.BoardAsync(Str(ctx, "type"), Str(ctx, "q"), ctx.RequestAborted)));
        jobsView.MapGet("/status-changes", (HttpContext ctx, StatusWork s) =>
            Query(ctx, ["equipmentId", "type", "from", "to", "limit", "cursor"], () => s.ChangesAsync(GuidParam(ctx, "equipmentId"), Str(ctx, "type"),
                BusinessDate.Optional(Str(ctx, "from"), "from"), BusinessDate.Optional(Str(ctx, "to"), "to"), Limit(ctx), Str(ctx, "cursor"), ctx.RequestAborted)));
        jobsView.MapGet("/spare-parts", (HttpContext ctx, SparePartRegister s) =>
            Query(ctx, ["equipmentId", "type", "flag", "condition", "q", "includeRetired", "groupId", "mainId", "subId", "positionId", "visibility", "due", "dueFrom", "dueTo", "dueOverdue"],
                () => s.ListAsync(GuidParam(ctx, "equipmentId"), Str(ctx, "type"), Str(ctx, "flag"), Str(ctx, "condition"), Str(ctx, "q"),
                    Str(ctx, "includeRetired") == "true", ctx.RequestAborted, GuidParam(ctx, "groupId"),
                    mainId: GuidParam(ctx, "mainId"), subId: GuidParam(ctx, "subId"), positionId: GuidParam(ctx, "positionId"), visibility: Str(ctx, "visibility"), due: FacEndpoints.DueOf(ctx))));
        jobsView.MapGet("/equipment/{id:guid}/positions/{positionId:guid}/spare-part/history", (Guid id, Guid positionId, HttpContext ctx, SparePartRegister s) =>
            Query(ctx, [], () => s.HistoryAsync(id, positionId, ctx.RequestAborted)));

        // ---------------------------------------------------------------- job commands (eq.work; Admin-only ones eq.work.admin)
        var work = api.MapGroup("").RequireAuthorization(EqPolicies.Feature(EqFeatures.EqWork));
        var workAdmin = api.MapGroup("").RequireAuthorization(EqPolicies.Feature(EqFeatures.EqWorkAdmin));
        work.MapPost("/jobs", (HttpContext ctx, JobWork s) => Command<CreateJob>(ctx, "job.create", null, true, null, (a, b, _, c) => s.CreateAsync(a, b, c)));
        work.MapPut("/jobs/{id:guid}", (Guid id, HttpContext ctx, JobWork s) => Command<EditJob>(ctx, "job.edit", id, false, null, (a, b, _, c) => s.EditAsync(a, id, b, c), c => s.DetailAsync(id, c)));
        work.MapPost("/jobs/{id:guid}/start", (Guid id, HttpContext ctx, JobWork s) => Command<JobVersion>(ctx, "job.start", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.MoveAsync(a, id, b, WorkStatuses.Current, c), c => s.DetailAsync(id, c)));
        work.MapPost("/jobs/{id:guid}/return-to-pending", (Guid id, HttpContext ctx, JobWork s) => Command<JobVersion>(ctx, "job.return", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.MoveAsync(a, id, b, WorkStatuses.Pending, c), c => s.DetailAsync(id, c)));
        // Repair-U2ac2 A4 (D-534): back-dated completion lines follow the register's direct rule (Admin, HOD, EQ Section Head) with a reason.
        work.MapPost("/jobs/{id:guid}/progress", (Guid id, HttpContext ctx, JobWork s, ApprovalWork approvals) => Command<JobProgress>(ctx, "job.progress", id, true, _ => c => s.LockAsync(id, c), async (a, b, r, c) => await s.ProgressAsync(a, id, b, c, await approvals.CanDecideAsync(a.ProfileId, EngineeringHierarchy.Eq, c)), c => s.DetailAsync(id, c)));
        work.MapPost("/jobs/{id:guid}/complete", (Guid id, HttpContext ctx, JobWork s, ApprovalWork approvals) => Command<CompleteJob>(ctx, "job.complete", id, true, _ => c => s.LockAsync(id, c), async (a, b, r, c) => await s.CompleteAsync(a, id, b, c, await approvals.CanDecideAsync(a.ProfileId, EngineeringHierarchy.Eq, c)), c => s.DetailAsync(id, c)));
        work.MapPost("/jobs/{id:guid}/cancel", (Guid id, HttpContext ctx, JobWork s) => Command<JobVersionReason>(ctx, "job.cancel", id, true, _ => c => s.LockAsync(id, c),
            (a, b, r, c) => s.CancelAsync(a, id, b, r.Features.Contains(EqFeatures.EqWorkAdmin), c), c => s.DetailAsync(id, c)));
        work.MapPut("/jobs/{id:guid}/display", (Guid id, HttpContext ctx, JobWork s) => Command<JobDisplay>(ctx, "job.display", id, false, null, (a, b, _, c) => s.DisplayAsync(a, id, b, c), c => s.DetailAsync(id, c)));
        workAdmin.MapPost("/jobs/{id:guid}/reopen", (Guid id, HttpContext ctx, JobWork s) => Command<JobVersionReason>(ctx, "job.reopen", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.ReopenAsync(a, id, b, c), c => s.DetailAsync(id, c)));
        workAdmin.MapPost("/jobs/{id:guid}/corrections", (Guid id, HttpContext ctx, JobWork s) => Command<CorrectJob>(ctx, "job.correct", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.CorrectAsync(a, id, b, c), c => s.DetailAsync(id, c)));

        // ---------------------------------------------------------------- EQ Jobs > Technical data (U2-C02, D-353): read eq.jobs.view, record eq.work
        jobsView.MapGet("/eq/technical-data", (HttpContext ctx, TechnicalDataWork s) =>
            Query(ctx, ["model"], () => s.ReadAsync(GuidParam(ctx, "model"), ctx.RequestAborted)));
        work.MapPost("/eq/technical-data/values", (HttpContext ctx, TechnicalDataWork s) =>
            Command<RecordTechnicalValue>(ctx, "parameter.record", null, true, b => c => s.LockAsync(b.ParameterCode, c), (a, b, _, c) => s.RecordAsync(a, b, c)))
            .RequireAuthorization(EqPolicies.Feature(EqFeatures.EqJobsView));

        // ---------------------------------------------------------------- manual operational status (eq.work)
        work.MapPost("/equipment/{id:guid}/status", (Guid id, HttpContext ctx, StatusWork s) =>
            Command<ChangeStatus>(ctx, "status.change", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.ChangeAsync(a, id, b, c)));

        // ---------------------------------------------------------------- spare-part register (eq.work; void eq.work.admin)
        work.MapPost("/equipment/{id:guid}/spare-parts", (Guid id, HttpContext ctx, SparePartRegister s) =>
            Command<AddSparePart>(ctx, "sparepart.add", id, true, b => b.SubAssemblyId is { } groupId ? c => s.LockComponentAddAsync(id, groupId, c)
                : b.PositionId is { } pid ? c => s.LockAsync(pid, c) : null, (a, b, _, c) => s.AddAsync(a, id, b, c)));
        work.MapPost("/equipment/{id:guid}/positions/{positionId:guid}/spare-part/record-original", (Guid id, Guid positionId, HttpContext ctx, SparePartRegister s) =>
            Command<RecordOriginal>(ctx, "sparepart.recordOriginal", positionId, true, _ => c => s.LockAsync(positionId, c), (a, b, _, c) => s.RecordOriginalAsync(a, id, positionId, b, c)));
        work.MapPost("/equipment/{id:guid}/positions/{positionId:guid}/spare-part/record-replacement", (Guid id, Guid positionId, HttpContext ctx, SparePartRegister s) =>
            Command<RecordReplacement>(ctx, "sparepart.recordReplacement", positionId, true, _ => c => s.LockAsync(positionId, c), (a, b, _, c) => s.RecordReplacementAsync(a, id, positionId, b, c)));
        work.MapPost("/equipment/{id:guid}/positions/{positionId:guid}/spare-part/amend", (Guid id, Guid positionId, HttpContext ctx, SparePartRegister s) =>
            Command<AmendCurrent>(ctx, "sparepart.amend", positionId, true, _ => c => s.LockAsync(positionId, c), (a, b, _, c) => s.AmendAsync(a, id, positionId, b, c)));
        work.MapPost("/equipment/{id:guid}/positions/{positionId:guid}/spare-part/change-next-replacement", (Guid id, Guid positionId, HttpContext ctx, SparePartRegister s) =>
            Command<ChangeNextReplacement>(ctx, "sparepart.changeNextReplacement", positionId, true, _ => c => s.LockAsync(positionId, c), (a, b, _, c) => s.ChangeScheduleAsync(a, id, positionId, b, c)));
        work.MapPost("/equipment/{id:guid}/positions/{positionId:guid}/spare-part/remarks", (Guid id, Guid positionId, HttpContext ctx, SparePartRegister s) =>
            Command<EditRemarks>(ctx, "sparepart.remarks", positionId, true, _ => c => s.LockAsync(positionId, c), (a, b, _, c) => s.RemarksAsync(a, id, positionId, b, c)));
        // U2-C50 (D-472): right-card visibility tick; eq.work, and hiding an Overdue / Due soon part needs eq.work.admin (checked in the service).
        work.MapPut("/equipment/{id:guid}/positions/{positionId:guid}/spare-part/visibility", (Guid id, Guid positionId, HttpContext ctx, SparePartRegister s) =>
            Command<SparePartVisibilityBody>(ctx, "sparepart.visibility", positionId, false, _ => c => s.LockAsync(positionId, c),
                (a, b, r, c) => s.VisibilityAsync(a, id, positionId, b, r.Features.Contains(EqFeatures.EqWorkAdmin), c)));
        workAdmin.MapPost("/equipment/{id:guid}/positions/{positionId:guid}/spare-part/void-latest", (Guid id, Guid positionId, HttpContext ctx, SparePartRegister s) =>
            Command<RegisterVoid>(ctx, "sparepart.voidLatest", positionId, true, _ => c => s.LockAsync(positionId, c), (a, b, _, c) => s.VoidLatestAsync(a, id, positionId, b, c)));
    }

    // ================================================================ helpers
    internal static string? Str(HttpContext ctx, string name) => ctx.Request.Query[name].ToString() is { Length: > 0 } v ? v : null;

    internal static Guid? GuidParam(HttpContext ctx, string name) =>
        Str(ctx, name) is { } v ? Guid.TryParse(v, out var g) ? g : throw EqProblemException.Validation(name, "Not a valid id.") : null;

    internal static int Limit(HttpContext ctx) => int.TryParse(ctx.Request.Query["limit"], out var l) ? l : 50;

    internal static IReadOnlyList<string>? Csv(HttpContext ctx, string name, IReadOnlyList<string> allowed)
    {
        if (Str(ctx, name) is not { } v) return null;
        var parts = v.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Any(p => !allowed.Contains(p, StringComparer.Ordinal))) throw EqProblemException.Validation(name, "Allowed: " + string.Join(", ", allowed) + ".");
        return parts;
    }

    internal static JobFilter JobFilterFrom(HttpContext ctx)
    {
        var display = Str(ctx, "display");
        if (display is not (null or "all" or "shown" or "hidden")) throw EqProblemException.Validation("display", "all, shown or hidden.");
        var dateField = Str(ctx, "dateField");
        if (dateField is not (null or "created" or "planned" or "completed")) throw EqProblemException.Validation("dateField", "created, planned or completed.");
        var level = Str(ctx, "targetLevel");
        if (level is not null && !TargetLevels.All.Contains(level)) throw EqProblemException.Validation("targetLevel", "equipment, main, sub or part.");
        if (Str(ctx, "sort") is { } sort && sort != "updated_desc") throw EqProblemException.Validation("sort", "updated_desc.");
        return new JobFilter(Csv(ctx, "status", WorkStatuses.All), Str(ctx, "includeCancelled") == "true", GuidParam(ctx, "equipmentId"), Str(ctx, "type"),
            Csv(ctx, "kind", JobKinds.All), Str(ctx, "mainCode"), Str(ctx, "subCode"), level, dateField,
            BusinessDate.Optional(Str(ctx, "from"), "from"), BusinessDate.Optional(Str(ctx, "to"), "to"), Str(ctx, "q"), Str(ctx, "mine") == "true", display);
    }

    internal static async Task<Guid> CallerAsync(HttpContext ctx, EqRequestContext eq) =>
        (await eq.ResolveAsync(ctx.User, ctx.RequestAborted)).Profile?.ProfileId ?? throw new EqProblemException(403, "access_not_ready", "Your access to this application is not ready.");

    internal static async Task<IResult> Query(HttpContext ctx, string[] allowed, Func<Task<object>> read)
    {
        try
        {
            var unknown = ctx.Request.Query.Keys.FirstOrDefault(k => !allowed.Contains(k, StringComparer.Ordinal));
            if (unknown is not null) throw new EqProblemException(400, "unknown_parameter", $"Unknown query parameter {unknown}.");
            var value = await read();
            return value is IResult result ? result : Results.Json(value, AdminEndpoints.OutJson);
        }
        catch (EqProblemException ex) { return new EqProblemResult(ex); }
    }

    /// <summary>
    /// One command through <see cref="CommandRunner"/>: strict body, bound actor (never from the body), optional aggregate lock taken
    /// inside the transaction before the idempotency re-check, replay header on a stored reply.
    /// </summary>
    internal static async Task<IResult> Command<TBody>(HttpContext ctx, string operation, Guid? target, bool idempotent, Func<TBody, Func<CancellationToken, Task>?>? lockFor,
        Func<ActorContext, TBody, EqResolution, CancellationToken, Task<CommandOutcome>> run, Func<CancellationToken, Task<object>>? current = null) where TBody : class
    {
        try
        {
            var body = await AdminEndpoints.ReadBodyAsync<TBody>(ctx);
            var resolution = await ctx.RequestServices.GetRequiredService<EqRequestContext>().ResolveAsync(ctx.User, ctx.RequestAborted);
            var profile = resolution.Profile ?? throw new EqProblemException(403, "access_not_ready", "Your access to this application is not ready.");
            var key = ctx.Request.Headers["Idempotency-Key"].ToString();
            var actor = new ActorContext(profile.ProfileId, profile.PortalSubjectId, ProblemWriter.CorrelationId(ctx), key.Length > 0 ? key : null);
            var runner = ctx.RequestServices.GetRequiredService<CommandRunner>();
            var approvalReason = ApprovalCommands.Reason(ctx);
            var canonical = ctx.Request.Path + "\n" + JsonSerializer.Serialize(body, AdminEndpoints.OutJson) + (approvalReason is null ? "" : "\n" + approvalReason);
            Guid? equipmentId = operation.StartsWith("sparepart.", StringComparison.Ordinal) && Guid.TryParse(ctx.Request.RouteValues["id"]?.ToString(), out var assetId) ? assetId : null;
            var approvals = ctx.RequestServices.GetRequiredService<ApprovalCommands>();
            var reply = await runner.RunAsync(actor, operation, target?.ToString(), canonical,
                c => approvals.RunAsync(actor, operation, target, equipmentId, body, approvalReason, resolution, token => run(actor, body, resolution, token), c),
                ctx.RequestAborted, idempotent, lockFor?.Invoke(body), current);
            if (reply.Replayed) ctx.Response.Headers["Idempotent-Replayed"] = "true";
            return Results.Content(reply.BodyJson, "application/json; charset=utf-8", statusCode: reply.Status);
        }
        catch (EqProblemException ex) { return new EqProblemResult(ex); }
    }
}
