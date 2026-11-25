namespace Cict.EqMaintenance.Domain.Users;

/// <summary>
/// Local subject-bound profile created only by Portal convergence (P05; DATA_CONTRACT s3.11, s7).
/// <see cref="ProfileId"/> is the value issued in the binding claim; <see cref="PortalSubjectId"/> is the token subject.
/// Never matched by name or e-mail. Deactivated profiles keep their rows so history stays readable.
/// </summary>
public sealed class UserProfile
{
    public Guid ProfileId { get; set; }
    public Guid PortalSubjectId { get; set; }
    public string UserName { get; set; } = "";
    public string NormalizedUserName { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string? Email { get; set; }
    public bool IsActive { get; set; }
    public string? EngineeringSection { get; set; }
    public string EngineeringLevel { get; set; } = EngineeringHierarchy.User;
    public long HierarchyVersion { get; set; }
    public long PortalProjectionRevision { get; set; }
    /// <summary>64 lowercase hex characters.</summary>
    public string PortalStateHash { get; set; } = "";
    public DateTime CreatedUtc { get; set; }
    public DateTime UpdatedUtc { get; set; }
    public List<UserProfileRole> Roles { get; set; } = [];

    public static string Normalize(string userName) => userName.Trim().ToUpperInvariant();
}

public sealed class UserProfileRole
{
    public Guid ProfileId { get; set; }
    public string RoleCode { get; set; } = "";
    public DateTime GrantedUtc { get; set; }
}
