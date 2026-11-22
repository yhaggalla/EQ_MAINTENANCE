using Cict.EqMaintenance.Api.Options;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.Data.SqlClient;

namespace Cict.EqMaintenance.Api.Http;

public static class Middleware
{
    // P10 (D-336): connect-src allows blob: only so the model loader can decode the GLB's embedded decal images from page-created
    // blob URLs; no other origin is added.
    private const string Csp =
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob:; " +
        "worker-src 'self' blob:; object-src 'none'; frame-ancestors 'self'; base-uri 'self'";

    /// <summary>Requests outside /eq-maintenance return 404 (ARCHITECTURE s5 step 2). Works with UsePathBase and with IIS-set PathBase.</summary>
    public static IApplicationBuilder UsePathBaseGuard(this IApplicationBuilder app) =>
        app.Use(async (ctx, next) =>
        {
            if (!ctx.Request.PathBase.Equals(EqPaths.PathBase, StringComparison.OrdinalIgnoreCase))
            {
                await ProblemWriter.WriteAsync(ctx, StatusCodes.Status404NotFound, "not_found", "The requested resource was not found.");
                return;
            }
            await next(ctx);
        });

    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app) =>
        app.Use((ctx, next) =>
        {
            ctx.Response.OnStarting(() =>
            {
                var h = ctx.Response.Headers;
                h["X-Content-Type-Options"] = "nosniff";
                h["Referrer-Policy"] = "same-origin";
                h["X-Frame-Options"] = "SAMEORIGIN";
                var contentType = ctx.Response.ContentType ?? "";
                if (contentType.StartsWith("text/html", StringComparison.OrdinalIgnoreCase)) h["Content-Security-Policy"] = Csp;
                var path = ctx.Request.Path;
                if (path.StartsWithSegments("/api") || path.StartsWithSegments("/internal") || path.StartsWithSegments("/health"))
                    if (!h.ContainsKey("Cache-Control")) h["Cache-Control"] = "no-store";
                return Task.CompletedTask;
            });
            return next(ctx);
        });

    /// <summary>JSON problem details for unhandled exceptions: no stack, SQL, connection string or storage path (API_CONTRACT s1.6).</summary>
    public static IApplicationBuilder UseProblemExceptionHandler(this IApplicationBuilder app) =>
        app.UseExceptionHandler(errors => errors.Run(ctx =>
        {
            var ex = ctx.Features.Get<IExceptionHandlerFeature>()?.Error;
            var logger = ctx.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("EqErrors");
            // Log type and correlation only; never the message, which could contain a connection or path detail.
            logger.LogError("Unhandled {ExceptionType} correlation {CorrelationId}", ex?.GetType().Name, ProblemWriter.CorrelationId(ctx));
            if (ex is SqlException or InvalidOperationException { InnerException: SqlException })
                return ProblemWriter.WriteAsync(ctx, StatusCodes.Status503ServiceUnavailable, "database_unavailable", "The database is temporarily unavailable.");
            return ProblemWriter.WriteAsync(ctx, StatusCodes.Status500InternalServerError, "server_error", "The server could not complete the request.");
        }));

    /// <summary>Bodyless 4xx/5xx responses under /api, /internal and /health become JSON problems.</summary>
    public static IApplicationBuilder UseProblemStatusPages(this IApplicationBuilder app) =>
        app.UseStatusCodePages(ctx =>
        {
            var http = ctx.HttpContext;
            var path = http.Request.Path;
            if (path.StartsWithSegments("/api") || path.StartsWithSegments("/internal") || path.StartsWithSegments("/health"))
            {
                var (code, title) = ProblemWriter.ForStatus(http.Response.StatusCode);
                return ProblemWriter.WriteAsync(http, http.Response.StatusCode, code, title);
            }
            return Task.CompletedTask;
        });
}
