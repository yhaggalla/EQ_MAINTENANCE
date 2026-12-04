namespace Cict.EqMaintenance.Infrastructure.Work;

// Request bodies of the EQ work endpoints (API_CONTRACT s4.3, s4.8, s4.18). The host reads them strictly: unknown members are
// refused (400 unknown_property). Nullable members are optional; the services validate presence where a value is required.

public sealed record JobTargetIn(string? Level, Guid? MainInstanceId, Guid? SubInstanceId, Guid? PartPositionId);

public sealed record CreateJob(Guid? EquipmentId, string? EquipmentTypeCode, JobTargetIn? Target, string? Kind, string? Title, string? Description,
    string? Priority, string? PlannedOn, string? ResponsiblePerson, string? InitialStatus);

public sealed record EditJob(string? Version, JobTargetIn? Target, string? Kind, string? Title, string? Description, string? Priority, string? PlannedOn,
    string? ResponsiblePerson);

public sealed record JobVersion(string? Version);

public sealed record JobVersionReason(string? Version, string? Reason);

public sealed record JobDisplay(string? Version, bool? ShowOnDashboard, string? Reason);

/// <summary>One replacement line of a completion or an Admin correction (API_CONTRACT s4.8 "Complete request").</summary>
public sealed record CompleteLine(Guid? PartPositionId, string? Mode, Guid? ExpectedCurrentInstallationId, decimal? RemovedQuantity, bool? RemovedItemKnown,
    string? RemovedItemDescription, string? RemovedItemSerial, string? ItemDescription, string? Manufacturer, string? ModelOrPartNumber, string? SerialNumber,
    decimal? Quantity, string? Uom, string? ReplacedOn, string? Note, string? ConditionRemarks);

/// <param name="Reason">Repair-U2ac2 A4 (D-534): required when a line is back-dated (Admin / HOD / EQ Section Head only); kept in the installation.backdated audit.</param>
public sealed record CompleteJob(string? Version, string? CompletedOn, string? CompletionNote, IReadOnlyList<CompleteLine>? Lines, string? Reason = null);

/// <param name="Reason">Repair-U2ac2 A4 (D-534): as <see cref="CompleteJob.Reason"/> for a 100 % progress with back-dated lines.</param>
public sealed record JobProgress(string? Version, int? Percent, string? WorkDate, string? Note, IReadOnlyList<CompleteLine>? Lines, string? Reason = null);

public sealed record CorrectionJobFields(string? Title, string? Description, string? Priority, string? PlannedOn, string? ResponsiblePerson, string? CompletionNote,
    string? CompletedOn, string? Kind);

public sealed record LineAmendment(Guid? LineId, string? LineVersion, string? ItemDescription, string? Manufacturer, string? ModelOrPartNumber, string? SerialNumber,
    string? Note, string? RemovedItemDescription, string? RemovedItemSerial, string? ReplacedOn, decimal? Quantity);

public sealed record LineVoid(Guid? LineId, string? LineVersion);

public sealed record CorrectJob(string? Version, string? Reason, CorrectionJobFields? Job, IReadOnlyList<LineAmendment>? LineAmendments,
    IReadOnlyList<LineVoid>? VoidLines, IReadOnlyList<CompleteLine>? AddLines);

public sealed record ChangeStatus(string? Status, string? Reason, Guid? RelatedJobId, Guid? ExpectedCurrentStatusChangeId);

public sealed record AddSparePart(Guid? PositionId, Guid? SparePartTypeId, int? ExpectedLifeMonthsOverride, string? Condition, string? ReplacedOn,
    string? ItemDescription, string? Brand, string? ModelOrPartNumber, string? SerialNumber, string? Remarks,
    Guid? SubAssemblyId = null, string? Name = null, decimal? Quantity = null, string? Specification = null, decimal? ExpectedLifeMonths = null,
    string? Reason = null);

public sealed record RecordOriginal(string? Version, string? ItemDescription, string? Brand, string? ModelOrPartNumber, string? SerialNumber, string? Remarks);

public sealed record RecordReplacement(string? Version, Guid? ExpectedCurrentInstallationId, string? ReplacedOn, string? ItemDescription, string? Brand,
    string? ModelOrPartNumber, string? SerialNumber, bool? RemovedItemKnown, string? RemovedItemDescription, string? RemovedItemSerial, decimal? Quantity,
    string? Uom, string? Remarks, string? Reason = null);

public sealed record AmendCurrent(string? Version, string? ItemDescription, string? Brand, string? ModelOrPartNumber, string? SerialNumber, string? Reason,
    string? CurrentItemOn = null);

public sealed record ChangeNextReplacement(string? Version, string? NextReplacementOn, int? ExpectedLifeMonths, string? Reason);

public sealed record EditRemarks(string? Version, string? Remarks);
/// <summary>U2-C50 (D-472): the right-card visibility tick of one major spare part.</summary>
public sealed record SparePartVisibilityBody(bool? Shown);

public sealed record RegisterVoid(string? Version, string? Reason);
