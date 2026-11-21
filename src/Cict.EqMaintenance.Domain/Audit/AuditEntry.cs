namespace Cict.EqMaintenance.Domain.Audit;

/// <summary>
/// Append-only audit row (DATA_CONTRACT s3.12). Written in the same transaction as the material change it records; the
/// application never updates or deletes it. JSON payloads are bounded and never contain secrets, tokens or file contents.
/// </summary>
public sealed class AuditEntry
{
    public long Id { get; set; }
    public DateTime OccurredUtc { get; set; }
    /// <summary>Null for provisioning and import.</summary>
    public Guid? ActorProfileId { get; set; }
    /// <summary>
    /// The acting person's Portal subject. Null for provisioning and import: a server-to-server convergence names only its
    /// target (kept in <see cref="EntityId"/> and the provisioning ledger), never the person who initiated it.
    /// </summary>
    public Guid? ActorSubjectId { get; set; }
    /// <summary>Dotted action code, for example <c>provisioning.converge</c>.</summary>
    public string Action { get; set; } = "";
    public string EntityType { get; set; } = "";
    public string EntityId { get; set; } = "";
    public Guid? EquipmentId { get; set; }
    public string CorrelationId { get; set; } = "";
    public string? IdempotencyKey { get; set; }
    public string? Reason { get; set; }
    public string? BeforeJson { get; set; }
    public string? AfterJson { get; set; }

    public const int MaxJsonLength = 8000;
}
