using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Users;

namespace Cict.EqMaintenance.Application.Access;

public enum ProfileCheck { Ok, NotReady }

public sealed record ProfileResult(ProfileCheck Check, UserProfile? Profile, IReadOnlyList<string> Roles);

/// <summary>
/// DATA_CONTRACT s7: parse sub and the binding claim as canonical lowercase UUIDs, load the profile by both, require IsActive and
/// require the token's EQ role set to equal the profile's roles exactly. Identity is never inferred from a name or e-mail.
/// </summary>
public sealed class ProfileAuthorizer(IUserProfileReader profiles)
{
    public static bool TryParseCanonicalGuid(string? value, out Guid guid)
    {
        guid = Guid.Empty;
        if (string.IsNullOrEmpty(value) || value.Length != 36 || value != value.ToLowerInvariant()) return false;
        return Guid.TryParseExact(value, "D", out guid) && guid != Guid.Empty;
    }

    public async Task<ProfileResult> CheckAsync(string? subject, string? bindingClaim, IEnumerable<string> tokenRoleClaims, CancellationToken ct)
    {
        var notReady = new ProfileResult(ProfileCheck.NotReady, null, []);
        if (!TryParseCanonicalGuid(subject, out var sub) || !TryParseCanonicalGuid(bindingClaim, out var binding)) return notReady;

        var tokenRoles = tokenRoleClaims.Where(EqRoles.IsKnown).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        if (tokenRoles.Count == 0) return notReady;

        var profile = await profiles.FindBoundAsync(binding, sub, ct);
        if (profile is null || !profile.IsActive) return notReady;

        var profileRoles = profile.Roles.Select(r => r.RoleCode).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        if (!profileRoles.SequenceEqual(tokenRoles, StringComparer.Ordinal)) return notReady;

        return new ProfileResult(ProfileCheck.Ok, profile, tokenRoles);
    }
}
