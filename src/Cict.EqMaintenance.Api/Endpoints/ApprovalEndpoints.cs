using Cict.EqMaintenance.Api.Options;
using Cict.EqMaintenance.Api.Security;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Work;

namespace Cict.EqMaintenance.Api.Endpoints;

internal static class ApprovalEndpoints
{
    internal static void MapEqApprovals(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup(EqPaths.ApiBase).RequireAuthorization(EqPolicies.Session);
        api.MapGet("/approvals", (HttpContext ctx, EqRequestContext eq, ApprovalWork work) =>
            WorkEndpoints.Query(ctx, [], async () => await work.InboxAsync(await WorkEndpoints.CallerAsync(ctx, eq), ctx.RequestAborted)));
        api.MapGet("/approvals/pending-targets", (HttpContext ctx, EqRequestContext eq, ApprovalWork work) => WorkEndpoints.Query(ctx, [], async () =>
        {
            var features = (await eq.ResolveAsync(ctx.User, ctx.RequestAborted)).Features;
            return await work.PendingAsync(features.Contains(EqFeatures.EqFleetView) || features.Contains(EqFeatures.EqJobsView),
                features.Contains(EqFeatures.FacJobsView) || features.Contains(EqFeatures.FacDashboardView), ctx.RequestAborted);
        }));
        foreach (var (path, state) in new[] { ("approve", ApprovalRequest.Approved), ("reject", ApprovalRequest.Rejected), ("withdraw", ApprovalRequest.Withdrawn) })
        {
            api.MapPost($"/approvals/{{id:guid}}/{path}", (Guid id, HttpContext ctx, ApprovalWork work, ApprovalCommands commands) =>
                WorkEndpoints.Command<ApprovalDecision>(ctx, $"approval.{path}", id, true, _ => ct => work.LockAsync(id, ct),
                    (actor, body, resolution, ct) => work.DecideAsync(actor, id, state, body.Reason,
                        (request, requester, token) => commands.ApplyAsync(request, requester, actor, resolution.Overrides, token), ct)));
        }

        var admin = api.MapGroup("/admin/access/hierarchy").RequireAuthorization(EqPolicies.Feature(EqFeatures.AdminAccess));
        admin.MapGet("", (HttpContext ctx, ApprovalWork work) => WorkEndpoints.Query(ctx, [], () => work.HierarchyAsync(ctx.RequestAborted)));
        admin.MapPut("/{id:guid}", (Guid id, HttpContext ctx, ApprovalWork work) =>
            WorkEndpoints.Command<AssignHierarchy>(ctx, "access.hierarchy.assign", id, false, null,
                (actor, body, _, ct) => work.AssignAsync(actor, id, body, ct)));
    }
}
