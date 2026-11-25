using Cict.EqMaintenance.Api.Http;
using Cict.EqMaintenance.Api.Options;
using Cict.EqMaintenance.Api.Security;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Application.Access;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Users;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Cict.EqMaintenance.Api.Endpoints;

/// <summary>Extension point for feature modules (P06+). The production host registers none in P04; automated tests register a probe module.</summary>
public interface IEndpointModule
{
    void Map(IEndpointRouteBuilder app);
}

public static class EqEndpoints
{
    public static void MapEq(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup(EqPaths.ApiBase);

        // GET /session needs only EqSession so a user with every tab switched off still reaches the No-access page (ACC05).
        api.MapGet("/session", SessionAsync).RequireAuthorization(EqPolicies.Session);
        app.MapEqApprovals();

        // P06: catalogue reads and the Admin configuration API (feature policies on every route).
        app.MapEqAdmin();

        // P07: special jobs, manual operational status and the spare-part register (feature policies on every route).
        app.MapEqWork();

        // P08: protected documents, job evidence and technical drawings (feature policies plus per-kind checks on every route).
        app.MapEqFiles();

        // P08B: FAC master list, cycles, progress, photos, import, Admin corrections and the Excel exports.
        app.MapEqFac();
        app.MapEqDashboards();

        foreach (var module in app.ServiceProvider.GetServices<IEndpointModule>()) module.Map(app);

        // Server-to-server convergence from the Portal (API_CONTRACT s5). Mapped only when enabled with a runtime credential;
        // otherwise Identity's connector receives the JSON 404 below and classifies EQ as NotSupported. No browser session is
        // accepted here (anonymous to the cookie scheme, guarded by the credential filter, exempt from browser CSRF).
        if (app.ServiceProvider.GetRequiredService<IOptions<EqProvisioningOptions>>().Value.Enabled)
        {
            app.MapGroup("/internal/provisioning")
                .AllowAnonymous()
                .AddEndpointFilter<ProvisioningCredentialFilter>()
                .MapPut("/users/{subjectId}", ProvisioningEndpoint.ConvergeAsync);
        }
        app.MapFallback("/internal/{**path}", (HttpContext ctx) =>
            ProblemWriter.WriteAsync(ctx, StatusCodes.Status404NotFound, "not_found", "The requested resource was not found.")).AllowAnonymous();

        var health = app.MapGroup("/health").AllowAnonymous();
        health.MapGet("/live", () => Results.Json(new { status = "Healthy" }));
        health.MapGet("/ready", ReadyAsync);

        // Unknown /api routes: JSON 404, never index.html. Everything else goes to the SPA fallback.
        app.MapFallback("/api/{**path}", (HttpContext ctx) =>
            ProblemWriter.WriteAsync(ctx, StatusCodes.Status404NotFound, "not_found", "The requested resource was not found.")).AllowAnonymous();
        // Default pattern {*path:nonfile}: paths with a file extension are left to the static file middleware.
        app.MapFallback(SpaFallback.HandleAsync).AllowAnonymous();
    }

    private static async Task<IResult> SessionAsync(HttpContext ctx, EqRequestContext eq, IOptions<EqUiOptions> ui, IOptions<EqStorageOptions> storage, IClock clock)
    {
        var r = await eq.ResolveAsync(ctx.User, ctx.RequestAborted);
        var profile = r.Profile!; // EqSession policy guarantees a ready profile
        var nav = SessionNavigation.Build(r.Features, r.Roles);
        bool Has(string f) => r.Features.Contains(f);
        var colombo = clock.UtcNow.AddMinutes(330); // Asia/Colombo UTC+05:30, no DST (D-14)
        return Results.Json(new
        {
            application = new { code = "eq-maintenance", pathBase = EqPaths.PathBase, displayName = "EQ & FAC Asset Management", apiVersion = "v1" },
            profile = new { profileId = profile.ProfileId, userName = profile.UserName, displayName = profile.DisplayName, email = profile.Email },
            engineering = new { department = EngineeringHierarchy.Department, section = profile.EngineeringSection, level = profile.EngineeringLevel,
                approvals = !ApprovalWork.ManagementOnly(r.Roles) },
            roles = r.Roles,
            access = new
            {
                policyVersion = r.PolicyVersion,
                features = r.Features.Order(StringComparer.Ordinal),
                sections = nav.Sections.Select(s => new { code = s.Code, tabs = s.Tabs }),
                admin = nav.Admin,
                noAccess = nav.NoAccess,
                defaultLanding = nav.DefaultLanding,
            },
            capabilities = new
            {
                read = true,
                jobWrite = Has(EqFeatures.EqWork), jobComplete = Has(EqFeatures.EqWork), statusSet = Has(EqFeatures.EqWork),
                jobCancelOwn = Has(EqFeatures.EqWork), jobCancelAny = Has(EqFeatures.EqWorkAdmin), jobCorrect = Has(EqFeatures.EqWorkAdmin),
                configManage = Has(EqFeatures.AdminAccess), evidenceAttach = Has(EqFeatures.EqWork), auditRead = Has(EqFeatures.AdminAccess),
                sparePartUpdate = Has(EqFeatures.EqWork), facWork = Has(EqFeatures.FacWork), facOneTimeAdd = Has(EqFeatures.FacOneTimeJobsAdd),
                facMasterList = Has(EqFeatures.FacMasterListManage), facCorrect = Has(EqFeatures.FacWorkAdmin), export = Has(EqFeatures.ExportExcel),
            },
            portal = new
            {
                csrfEndpoint = "/auth/csrf", refreshCsrfEndpoint = "/auth/session/csrf", refreshEndpoint = "/auth/session/refresh",
                logoutEndpoint = "/auth/session/logout", loginPath = "/login",
                accessStatusEndpoint = "/auth/applications/eq-maintenance/access-status",
            },
            settings = new
            {
                fleetRefreshSeconds = ui.Value.FleetRefreshSeconds, businessTimeZone = "Asia/Colombo", maxEvidenceBytes = storage.Value.MaxEvidenceBytes,
                sessionRefreshSeconds = 60, facDashboardRefreshSeconds = ui.Value.FacDashboardRefreshSeconds,
                maxFacPhotoBytes = 10 * 1024 * 1024, maxFacPhotosPerUpdate = 5,
            },
            businessDate = DateOnly.FromDateTime(colombo).ToString("yyyy-MM-dd"),
            serverTimeUtc = clock.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"),
        });
    }

    /// <summary>Ready only when the database and the storage root are reachable. Reports no versions, paths or counts.</summary>
    private static async Task<IResult> ReadyAsync(HttpContext ctx, EqDbContext db, IFileStore store)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ctx.RequestAborted);
        cts.CancelAfter(TimeSpan.FromSeconds(3));
        bool dbOk;
        try { dbOk = await db.Database.CanConnectAsync(cts.Token); } catch (Exception) { dbOk = false; }
        bool storeOk;
        try { storeOk = await store.IsAvailableAsync(cts.Token); } catch (Exception) { storeOk = false; }
        var body = new { status = dbOk && storeOk ? "Healthy" : "Unhealthy", database = dbOk ? "Healthy" : "Unavailable", storage = storeOk ? "Healthy" : "Unavailable" };
        return Results.Json(body, statusCode: dbOk && storeOk ? 200 : 503);
    }
}
