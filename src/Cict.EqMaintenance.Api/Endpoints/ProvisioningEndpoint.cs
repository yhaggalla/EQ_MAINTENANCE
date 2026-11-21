using System.Text.Json;
using System.Text.Json.Serialization;
using Cict.EqMaintenance.Api.Http;
using Cict.EqMaintenance.Application.Provisioning;

namespace Cict.EqMaintenance.Api.Endpoints;

/// <summary>
/// <c>PUT /eq-maintenance/internal/provisioning/users/{subjectId}</c> (API_CONTRACT s5, DATA_CONTRACT s7). Only Identity's
/// connector calls it, with the service credential checked by <see cref="Security.ProvisioningCredentialFilter"/> before the
/// body is read. No browser session, profile ID or role is ever taken from a browser request.
/// </summary>
public static class ProvisioningEndpoint
{
    public const int MaxBodyBytes = 16 * 1024;

    private static readonly JsonSerializerOptions BodyJson = new(JsonSerializerDefaults.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        AllowTrailingCommas = false,
        ReadCommentHandling = JsonCommentHandling.Disallow,
        // Every field Identity's connector sends must be present; a missing revision or active flag is not defaulted.
        RespectRequiredConstructorParameters = true,
        RespectNullableAnnotations = true,
    };

    private static readonly JsonSerializerOptions ResultJson = new(JsonSerializerDefaults.Web);

    public static async Task<IResult> ConvergeAsync(string subjectId, HttpContext ctx, IUserProvisioner provisioner, ILoggerFactory loggers)
    {
        var logger = loggers.CreateLogger("EqProvisioning");
        var correlationId = ProblemWriter.CorrelationId(ctx);

        // The route subject is Identity's canonical lowercase UUID; anything else is refused before the body is read.
        if (!Application.Access.ProfileAuthorizer.TryParseCanonicalGuid(subjectId, out var routeSubject))
            return new ProblemResult(StatusCodes.Status400BadRequest, "invalid_provisioning_request", "The route subject must be a lowercase canonical UUID.");

        if (!(ctx.Request.ContentType ?? "").StartsWith("application/json", StringComparison.OrdinalIgnoreCase))
            return new ProblemResult(StatusCodes.Status415UnsupportedMediaType, "unsupported_media_type", "The provisioning body must be JSON.");
        if (ctx.Request.ContentLength is > MaxBodyBytes)
            return new ProblemResult(StatusCodes.Status413PayloadTooLarge, "payload_too_large", "The provisioning body is too large.");

        ProvisioningRequest? request = null;
        try
        {
            using var limited = new LimitedStream(ctx.Request.Body, MaxBodyBytes);
            request = await JsonSerializer.DeserializeAsync<ProvisioningRequest>(limited, BodyJson, ctx.RequestAborted)
                ?? throw ProvisioningRejectedException.Invalid("The provisioning body is empty.");
            var desired = ProvisioningRules.Validate(routeSubject, request);
            var result = await provisioner.ConvergeAsync(desired, correlationId, ctx.RequestAborted);
            logger.LogInformation("Provisioning {Outcome} revision {Revision} correlation {CorrelationId}", result.Outcome, result.AppliedRevision, correlationId);
            return Results.Json(result, ResultJson);
        }
        catch (JsonException)
        {
            await provisioner.RecordRejectionAsync(null, routeSubject, "invalid_provisioning_request", correlationId, ctx.RequestAborted);
            return new ProblemResult(StatusCodes.Status400BadRequest, "invalid_provisioning_request", "The provisioning body is not the expected JSON shape.");
        }
        catch (BodyTooLargeException)
        {
            return new ProblemResult(StatusCodes.Status413PayloadTooLarge, "payload_too_large", "The provisioning body is too large.");
        }
        catch (ProvisioningRejectedException ex)
        {
            // Code and correlation only: never the subject's names or e-mail.
            logger.LogWarning("Provisioning rejected {Code} correlation {CorrelationId}", ex.Code, correlationId);
            await provisioner.RecordRejectionAsync(request, routeSubject, ex.Code, correlationId, ctx.RequestAborted);
            return new ProblemResult(ex.Status, ex.Code, ex.Message);
        }
    }

    private sealed class BodyTooLargeException : Exception;

    /// <summary>Read-only view of the request body that throws once more than <c>limit</c> bytes arrive (chunked bodies included).</summary>
    private sealed class LimitedStream(Stream inner, long limit) : Stream
    {
        private long _read;

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => _read; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException("Synchronous reads are disabled.");

        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            var n = await inner.ReadAsync(buffer, cancellationToken);
            _read += n;
            if (_read > limit) throw new BodyTooLargeException();
            return n;
        }

        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) =>
            ReadAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();
    }
}
