namespace Cict.EqMaintenance.Domain.Access;

/// <summary>Single row (Id = 1) whose version counts saved Access-matrix change sets (DATA_CONTRACT s14.2). Absent = version 1 defaults.</summary>
public sealed class AccessPolicyVersion
{
    public int Id { get; set; } = 1;
    public long Version { get; set; }
    public DateTime UpdatedUtc { get; set; }
    public Guid? UpdatedByProfileId { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>A stored toggleable cell. Only the thirteen toggleable cells can exist (CHECK constraint, R1).</summary>
public sealed class AccessPolicyEntry
{
    public string RoleCode { get; set; } = "";
    public string FeatureKey { get; set; } = "";
    public bool IsOn { get; set; }
    public DateTime UpdatedUtc { get; set; }
    public Guid? UpdatedByProfileId { get; set; }
}

/// <summary>Append-only change of one cell (ACC02).</summary>
public sealed class AccessPolicyChange
{
    public long Id { get; set; }
    public long PolicyVersion { get; set; }
    public string RoleCode { get; set; } = "";
    public string FeatureKey { get; set; } = "";
    public bool OldIsOn { get; set; }
    public bool NewIsOn { get; set; }
    public string? Reason { get; set; }
    public Guid ActorProfileId { get; set; }
    public DateTime OccurredUtc { get; set; }
}
