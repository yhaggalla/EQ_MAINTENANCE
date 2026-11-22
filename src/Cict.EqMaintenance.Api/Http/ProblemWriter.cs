using System.Diagnostics;
using System.Text.Json;

namespace Cict.EqMaintenance.Api.Http;

/// <summary>RFC 7807 problem details with a code and correlation ID. Never carries stack traces, SQL, paths or tokens (API_CONTRACT s1.6).</summary>
public static class ProblemWriter
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static string CorrelationId(HttpContext ctx) => Activity.Current?.Id ?? ctx.TraceIdentifier;

    public static Task WriteAsync(HttpContext ctx, int status, string code, string title, IReadOnlyDictionary<string, string>? headers = null)
    {
        if (ctx.Response.HasStarted) return Task.CompletedTask;
        ctx.Response.Clear();
        ctx.Response.StatusCode = status;
        if (headers is not null)
            foreach (var (name, value) in headers) ctx.Response.Headers[name] = value;
        ctx.Response.ContentType = "application/problem+json";
        ctx.Response.Headers.CacheControl = "no-store";
        var body = new Dictionary<string, object?>
        {
            ["type"] = "https://internal.cict/errors/" + code,
            ["title"] = title,
            ["status"] = status,
            ["code"] = code,
            ["correlationId"] = CorrelationId(ctx),
        };
        return ctx.Response.WriteAsync(JsonSerializer.Serialize(body, Json), ctx.RequestAborted);
    }

    /// <summary>Problem with field errors, the current representation (409 version_conflict) and further members (API_CONTRACT s1.6).</summary>
    public static Task WriteAsync(HttpContext ctx, Application.Abstractions.EqProblemException problem)
    {
        if (ctx.Response.HasStarted) return Task.CompletedTask;
        ctx.Response.Clear();
        ctx.Response.StatusCode = problem.Status;
        ctx.Response.ContentType = "application/problem+json";
        ctx.Response.Headers.CacheControl = "no-store";
        var body = new Dictionary<string, object?>
        {
            ["type"] = "https://internal.cict/errors/" + problem.Code,
            ["title"] = problem.Message,
            ["status"] = problem.Status,
            ["code"] = problem.Code,
            ["correlationId"] = CorrelationId(ctx),
        };
        if (problem.Errors is not null) body["errors"] = problem.Errors;
        if (problem.Current is not null) body["current"] = problem.Current;
        if (problem.Extensions is not null)
            foreach (var (k, v) in problem.Extensions)
                if (!body.ContainsKey(k)) body[k] = v;
        return ctx.Response.WriteAsync(JsonSerializer.Serialize(body, Json), ctx.RequestAborted);
    }

    public static (string Code, string Title) ForStatus(int status) => status switch
    {
        400 => ("malformed_request", "The request could not be understood."),
        401 => ("unauthenticated", "Sign in through the CICT Engineering Portal to use this application."),
        413 => ("payload_too_large", "The request body is too large."),
        403 => ("forbidden_role", "You do not have access to this resource."),
        404 => ("not_found", "The requested resource was not found."),
        405 => ("method_not_allowed", "The method is not allowed for this resource."),
        415 => ("unsupported_media_type", "The media type is not supported."),
        503 => ("database_unavailable", "The service is temporarily unavailable."),
        _ => ("server_error", "The server could not complete the request."),
    };
}

/// <summary>An <see cref="IResult"/> that writes a <see cref="ProblemWriter"/> problem (for endpoint handlers and filters).</summary>
public sealed class ProblemResult(int status, string code, string title) : IResult
{
    public int Status { get; } = status;
    public string Code { get; } = code;

    public Task ExecuteAsync(HttpContext httpContext) => ProblemWriter.WriteAsync(httpContext, Status, Code, title);
}
