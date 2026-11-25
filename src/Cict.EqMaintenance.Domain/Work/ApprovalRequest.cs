namespace Cict.EqMaintenance.Domain.Work;

public sealed class ApprovalRequest
{
    public const string Pending = "pending";
    public const string Approved = "approved";
    public const string Rejected = "rejected";
    public const string Withdrawn = "withdrawn";
    public const string SelfAuthorised = "selfAuthorised";

    public Guid Id { get; set; }
    public string Section { get; set; } = "";
    public string Operation { get; set; } = "";
    public string TargetKey { get; set; } = "";
    public Guid? TargetId { get; set; }
    public Guid? EquipmentId { get; set; }
    public string TargetVersion { get; set; } = "";
    public string Label { get; set; } = "";
    public string OldJson { get; set; } = "null";
    public string RequestedJson { get; set; } = "null";
    public string Reason { get; set; } = "";
    public Guid RequestedById { get; set; }
    public DateTime RequestedUtc { get; set; }
    public string State { get; set; } = Pending;
    public Guid? DecidedById { get; set; }
    public DateTime? DecidedUtc { get; set; }
    public string? DecisionReason { get; set; }
}
