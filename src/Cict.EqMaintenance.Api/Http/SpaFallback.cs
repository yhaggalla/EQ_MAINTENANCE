using Cict.EqMaintenance.Api.Security;
using Cict.EqMaintenance.Application.Access;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.FileProviders;

namespace Cict.EqMaintenance.Api.Http;

/// <summary>Files of the built SPA. Production: the host web root. Replaceable so tests can serve isolated content.</summary>
public interface ISpaFiles
{
    IFileProvider Provider { get; }
}

public sealed class WebRootSpaFiles(IWebHostEnvironment env) : ISpaFiles
{
    public IFileProvider Provider => env.WebRootFileProvider;
}

/// <summary>
/// SPA deep-link fallback (ARCHITECTURE s5 step 9, DATA_CONTRACT s14.4). Serves index.html only for GET/HEAD navigations that accept
/// text/html and whose last segment has no file extension, so a missing asset is a real 404 and an unknown /api route is JSON 404.
/// A signed-in, ready user without the route's view feature gets the shell with HTTP 403; everyone else gets 200 (the SPA's session
/// client handles sign-in). The shell contains no record data.
/// </summary>
public static class SpaFallback
{
    public static bool IsNavigation(HttpRequest request)
    {
        if (!HttpMethods.IsGet(request.Method) && !HttpMethods.IsHead(request.Method)) return false;
        var accept = request.Headers.Accept.ToString();
        if (!accept.Contains("text/html", StringComparison.OrdinalIgnoreCase)) return false;
        var path = request.Path.Value ?? "/";
        var last = path[(path.LastIndexOf('/') + 1)..];
        return !last.Contains('.');
    }

    public static async Task HandleAsync(HttpContext ctx)
    {
        var path = ctx.Request.Path;
        if (!IsNavigation(ctx.Request)
            || path.StartsWithSegments("/api") || path.StartsWithSegments("/internal") || path.StartsWithSegments("/health"))
        {
            await ProblemWriter.WriteAsync(ctx, StatusCodes.Status404NotFound, "not_found", "The requested resource was not found.");
            return;
        }

        var file = ctx.RequestServices.GetRequiredService<ISpaFiles>().Provider.GetFileInfo("index.html");
        if (!file.Exists)
        {
            await ProblemWriter.WriteAsync(ctx, StatusCodes.Status503ServiceUnavailable, "spa_unavailable", "The application files are not installed.");
            return;
        }

        var status = StatusCodes.Status200OK;
        var feature = SessionNavigation.RequiredFeatureForPage(path.Value ?? "/");
        if (feature is not null)
        {
            var auth = await ctx.AuthenticateAsync();
            if (auth.Succeeded)
            {
                var resolution = await ctx.RequestServices.GetRequiredService<EqRequestContext>().ResolveAsync(auth.Principal!, ctx.RequestAborted);
                if (resolution.Ready && !resolution.Features.Contains(feature)) status = StatusCodes.Status403Forbidden;
            }
        }

        ctx.Response.StatusCode = status;
        ctx.Response.ContentType = "text/html; charset=utf-8";
        ctx.Response.Headers.CacheControl = "no-cache";
        if (HttpMethods.IsHead(ctx.Request.Method)) return;
        await using var stream = file.CreateReadStream();
        await stream.CopyToAsync(ctx.Response.Body, ctx.RequestAborted);
    }
}
