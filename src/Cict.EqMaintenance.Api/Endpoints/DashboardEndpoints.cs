using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Api.Options;
using Cict.EqMaintenance.Api.Security;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Infrastructure.Fac;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.ReadModels;
using Cict.EqMaintenance.Infrastructure.Work;

namespace Cict.EqMaintenance.Api.Endpoints;

public static class DashboardEndpoints
{
    public static void MapEqDashboards(this IEndpointRouteBuilder app)
    {
        var fleet = app.MapGroup(EqPaths.ApiBase).RequireAuthorization(EqPolicies.Feature(EqFeatures.EqFleetView));
        fleet.MapGet("/fleet", (HttpContext c, FleetRead s) => WorkEndpoints.Query(c, ["type", "status", "lifecycle", "q", "flag"], () => s.FleetAsync(WorkEndpoints.Str(c, "type"), WorkEndpoints.Str(c, "status"), WorkEndpoints.Str(c, "lifecycle"), WorkEndpoints.Str(c, "q"), WorkEndpoints.Str(c, "flag"), c.RequestAborted)));
        fleet.MapGet("/equipment/{id:guid}", (Guid id, HttpContext c, FleetRead s) => WorkEndpoints.Query(c, [], () => s.DetailAsync(id, c.RequestAborted)));
        fleet.MapGet("/equipment/{id:guid}/hierarchy", (Guid id, HttpContext c, FleetRead s) => WorkEndpoints.Query(c, ["includeInactive"], () => s.HierarchyAsync(id, WorkEndpoints.Str(c, "includeInactive") == "true", c.RequestAborted)));
        fleet.MapGet("/equipment/{id:guid}/current-state/{tab}", (Guid id, string tab, HttpContext c, FleetRead s, EqRequestContext eq) => WorkEndpoints.Query(c, ["scope", "targetId"], async () =>
        {
            var resolved = await eq.ResolveAsync(c.User, c.RequestAborted);
            var scope = WorkEndpoints.Str(c, "scope") ?? "equipment";
            return await s.CurrentAsync(id, scope, scope == "group" ? null : WorkEndpoints.GuidParam(c, "targetId"),
                scope == "group" ? WorkEndpoints.Str(c, "targetId") : null, tab, resolved.Features.Contains(EqFeatures.EqJobsView), c.RequestAborted);
        }));
        // P10 (API_CONTRACT s4.11): viewer binding and the protected model asset/manifest under the same eq.fleet.view policy.
        fleet.MapGet("/equipment/{id:guid}/scene", (Guid id, HttpContext c, Cict.EqMaintenance.Infrastructure.Files.SceneRead s) => WorkEndpoints.Query(c, [], () => s.EquipmentSceneAsync(id, c.RequestAborted)));
        fleet.MapGet("/scene-model-versions/{versionId:guid}/asset", (Guid versionId, HttpContext c, Cict.EqMaintenance.Infrastructure.Files.SceneRead s) => SceneFileAsync(c, s, versionId, "asset"));
        fleet.MapGet("/scene-model-versions/{versionId:guid}/manifest", (Guid versionId, HttpContext c, Cict.EqMaintenance.Infrastructure.Files.SceneRead s) => SceneFileAsync(c, s, versionId, "manifest"));
        app.MapGroup(EqPaths.ApiBase).MapGet("/fac/dashboard", DashboardAsync).RequireAuthorization(EqPolicies.Feature(EqFeatures.FacDashboardView));
    }

    /// <summary>
    /// Model bytes (FILE01, D-39): never from a static root; strong sha256 ETag with <c>private, no-cache</c> so a revisit revalidates
    /// (304) through the same authorization. The URL is versioned by the immutable scene version id.
    /// </summary>
    private static Task<IResult> SceneFileAsync(HttpContext c, Cict.EqMaintenance.Infrastructure.Files.SceneRead s, Guid versionId, string role) =>
        WorkEndpoints.Query(c, [], async () =>
        {
            var sha = await s.ShaAsync(versionId, role, c.RequestAborted) ?? throw EqProblemException.NotFound("Unknown scene version.");
            var etag = '"' + sha + '"';
            c.Response.Headers.CacheControl = "private, no-cache";
            c.Response.Headers.Vary = "Cookie";
            if (c.Request.GetTypedHeaders().IfNoneMatch?.Any(e => e.Tag == etag || e.Tag == "*") == true)
            {
                c.Response.Headers.ETag = etag;
                return (object)Results.StatusCode(304);
            }
            var (doc, bytes) = await s.OpenAsync(versionId, role, c.RequestAborted);
            c.Response.Headers.ETag = etag;
            c.Response.Headers.ContentDisposition = "inline";
            return Results.Bytes(bytes, doc.ContentType);
        });

    private static Task<IResult> DashboardAsync(HttpContext c, FacDashboardRead s, EqRequestContext eq, Cict.EqMaintenance.Application.Abstractions.IClock clock) =>
        WorkEndpoints.Query(c, ["discipline", "type", "mode", "pic", "focus", "q"], async () =>
        {
            var mode = WorkEndpoints.Str(c, "mode");
            if (mode is not (null or "none" or "inHouse" or "outsource")) throw EqProblemException.Validation("mode", "inHouse, outsource or none.");
            var focus = WorkEndpoints.Str(c, "focus");
            if (focus is not (null or "overdue" or "dueSoon" or "inProgress" or "completed" or "onHold")) throw EqProblemException.Validation("focus", "Unknown KPI focus.");
            var version = await s.VersionAsync(c.RequestAborted);
            var resolved = await eq.ResolveAsync(c.User, c.RequestAborted);
            var filter = new FacJobFilter(Discipline: WorkEndpoints.Str(c, "discipline"), Type: WorkEndpoints.Str(c, "type"), Mode: mode, Pic: WorkEndpoints.Str(c, "pic"), Q: WorkEndpoints.Str(c, "q"));
            var key = JsonSerializer.Serialize(new { version, day = FacData.Today(clock), filter, focus, access = resolved.PolicyVersion });
            var etag = '"' + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(key))) + '"';
            c.Response.Headers.ETag = etag;
            c.Response.Headers.CacheControl = "private, no-cache";
            c.Response.Headers.Vary = "Cookie";
            if (c.Request.GetTypedHeaders().IfNoneMatch?.Any(e => e.Tag == etag || e.Tag == "*") == true)
            {
                return (object)Results.StatusCode(304);
            }
            return await s.ReadAsync(filter, focus, version, c.RequestAborted);
        });

}
