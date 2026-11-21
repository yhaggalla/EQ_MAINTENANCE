namespace Cict.EqMaintenance.Domain.Users;

/// <summary>
/// Append-only ledger of every Portal convergence call (DATA_CONTRACT s3.11): created, updated, unchanged or rejected.
/// <see cref="ProfileId"/> is null for a rejected call that matched no local profile. Never updated or deleted.
/// </summary>
public sealed class ProvisioningEvent
{
    public long Id { get; set; }
    public Guid? ProfileId { get; set; }
    public Guid SubjectId { get; set; }
    /// <summary>created | updated | unchanged | rejected.</summary>
    public string Outcome { get; set; } = "";
    public long Revision { get; set; }
    /// <summary>64 lowercase hex characters, or empty when the rejected request carried no valid hash.</summary>
    public string StateHash { get; set; } = "";
    public string RolesJson { get; set; } = "[]";
    public bool Active { get; set; }
    public string CorrelationId { get; set; } = "";
    public DateTime OccurredUtc { get; set; }
    public string? FailureCode { get; set; }

    public static class Outcomes
    {
        public const string Created = "created";
        public const string Updated = "updated";
        public const string Unchanged = "unchanged";
        public const string Rejected = "rejected";
    }
}
