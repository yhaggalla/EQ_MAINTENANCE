using System.Text.RegularExpressions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Users;

namespace Cict.EqMaintenance.Application.Provisioning;

/// <summary>
/// Body of <c>PUT /eq-maintenance/internal/provisioning/users/{subjectId}</c>, exactly as Identity's
/// HttpAppConvergenceConnector serializes <c>AppConvergenceRequest</c> (API_CONTRACT s5).
/// </summary>
public sealed record ProvisioningRequest(
    Guid SubjectId,
    Guid? ExpectedLocalUserId,
    long DesiredRevision,
    string? DesiredStateHash,
    string? UserName,
    string? DisplayName,
    string? Email,
    IReadOnlyList<string>? AppRoleCodes,
    bool Active,
    IReadOnlyDictionary<string, string>? Attributes);

/// <summary>The echo Identity checks field by field before it marks the projection Ready.</summary>
public sealed record ProvisioningResult(
    string Outcome,
    Guid SubjectId,
    Guid LocalUserId,
    long AppliedRevision,
    string AppliedStateHash,
    string UserName,
    string DisplayName,
    string? Email,
    IReadOnlyList<string> AppRoleCodes,
    bool Active);

/// <summary>A refused convergence. <see cref="Status"/> is 400 or 409; <see cref="Code"/> is the problem code of API_CONTRACT s5.</summary>
public sealed class ProvisioningRejectedException(int status, string code, string message) : Exception(message)
{
    public int Status { get; } = status;
    public string Code { get; } = code;

    public static ProvisioningRejectedException Invalid(string message) => new(400, "invalid_provisioning_request", message);
    public static ProvisioningRejectedException Conflict(string code, string message) => new(409, code, message);
}

/// <summary>Validated, normalized desired state (DATA_CONTRACT s7).</summary>
public sealed record DesiredProfile(
    Guid SubjectId,
    Guid? ExpectedLocalUserId,
    long Revision,
    string StateHash,
    string UserName,
    string NormalizedUserName,
    string DisplayName,
    string? Email,
    IReadOnlyList<string> RoleCodes,
    bool Active);

public interface IUserProvisioner
{
    Task<ProvisioningResult> ConvergeAsync(DesiredProfile desired, string correlationId, CancellationToken ct);

    /// <summary>Appends a <c>rejected</c> ledger row for a refused call (best effort; never changes a profile).</summary>
    Task RecordRejectionAsync(ProvisioningRequest? request, Guid subjectId, string failureCode, string correlationId, CancellationToken ct);
}

public static partial class ProvisioningRules
{
    public const int MaxUserNameLength = 128;
    public const int MaxDisplayNameLength = 200;
    public const int MaxEmailLength = 320;

    [GeneratedRegex("^[0-9a-f]{64}$", RegexOptions.CultureInvariant)]
    private static partial Regex StateHash();

    public static bool IsStateHash(string? value) => value is not null && StateHash().IsMatch(value);

    /// <summary>
    /// Validates and normalizes a request. The route subject must equal the body subject; identity is never inferred from a
    /// name or e-mail, and only the four EQ role codes are accepted. EQ declares no provisioning attributes.
    /// </summary>
    public static DesiredProfile Validate(Guid routeSubjectId, ProvisioningRequest request)
    {
        if (request.SubjectId == Guid.Empty || request.SubjectId != routeSubjectId)
            throw new ProvisioningRejectedException(400, "subject_mismatch", "The route subject ID must match the request subject ID.");
        if (request.ExpectedLocalUserId == Guid.Empty)
            throw ProvisioningRejectedException.Invalid("expectedLocalUserId must be null or a non-empty UUID.");
        if (request.DesiredRevision < 1)
            throw ProvisioningRejectedException.Invalid("desiredRevision must be at least 1.");
        if (!IsStateHash(request.DesiredStateHash))
            throw ProvisioningRejectedException.Invalid("desiredStateHash must be 64 lowercase hexadecimal characters.");

        var userName = request.UserName?.Trim() ?? "";
        if (userName.Length == 0 || userName.Length > MaxUserNameLength)
            throw ProvisioningRejectedException.Invalid($"userName is required and at most {MaxUserNameLength} characters.");
        var displayName = request.DisplayName?.Trim() ?? "";
        if (displayName.Length == 0 || displayName.Length > MaxDisplayNameLength)
            throw ProvisioningRejectedException.Invalid($"displayName is required and at most {MaxDisplayNameLength} characters.");
        var email = string.IsNullOrWhiteSpace(request.Email) ? null : request.Email.Trim();
        if (email is { Length: > MaxEmailLength })
            throw ProvisioningRejectedException.Invalid($"email is at most {MaxEmailLength} characters.");

        if (request.AppRoleCodes is null)
            throw ProvisioningRejectedException.Invalid("appRoleCodes is required.");
        var roles = request.AppRoleCodes.ToList();
        if (roles.Any(r => !EqRoles.IsKnown(r)))
            throw ProvisioningRejectedException.Invalid("appRoleCodes contains a code outside the four EQ & FAC Asset Management roles.");
        if (roles.Distinct(StringComparer.Ordinal).Count() != roles.Count)
            throw ProvisioningRejectedException.Invalid("appRoleCodes contains duplicates.");
        if (request.Active && roles.Count == 0)
            throw ProvisioningRejectedException.Invalid("An active profile needs at least one role.");
        if (request.Attributes is { Count: > 0 })
            throw ProvisioningRejectedException.Invalid("EQ & FAC Asset Management declares no provisioning attributes.");

        return new DesiredProfile(
            request.SubjectId,
            request.ExpectedLocalUserId,
            request.DesiredRevision,
            request.DesiredStateHash!,
            userName,
            UserProfile.Normalize(userName),
            displayName,
            email,
            roles.Order(StringComparer.Ordinal).ToList(),
            request.Active);
    }

    /// <summary>True when the stored profile already holds exactly the desired state (same-revision idempotent retry).</summary>
    public static bool StateMatches(UserProfile profile, DesiredProfile desired) =>
        string.Equals(profile.UserName, desired.UserName, StringComparison.Ordinal)
        && string.Equals(profile.DisplayName, desired.DisplayName, StringComparison.Ordinal)
        && string.Equals(profile.Email, desired.Email, StringComparison.Ordinal)
        && profile.IsActive == desired.Active
        && profile.Roles.Select(r => r.RoleCode).ToHashSet(StringComparer.Ordinal).SetEquals(desired.RoleCodes);

    public static ProvisioningResult ToResult(UserProfile profile, string outcome) => new(
        outcome,
        profile.PortalSubjectId,
        profile.ProfileId,
        profile.PortalProjectionRevision,
        profile.PortalStateHash,
        profile.UserName,
        profile.DisplayName,
        profile.Email,
        profile.Roles.Select(r => r.RoleCode).Order(StringComparer.Ordinal).ToList(),
        profile.IsActive);
}
