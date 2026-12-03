namespace Cict.EqMaintenance.Domain.Work;

// Persistence shapes for the special-job, installation, idempotency and spare-part register records of DATA_CONTRACT s3.5, s3.6,
// s3.12 and s16.6. P06 creates the tables and their relational constraints; P07 implements the commands that write them.

/// <summary>Installed item (serialized) or lot (quantityLot) at a position (DATA_CONTRACT s3.5).</summary>
public sealed class Installation
{
    public Guid Id { get; set; }
    public Guid PartPositionId { get; set; }
    public Guid EquipmentId { get; set; }
    public string PositionKind { get; set; } = "";
    public string ItemDescription { get; set; } = "";
    public string? Manufacturer { get; set; }
    public string? ModelOrPartNumber { get; set; }
    public string? SerialNumber { get; set; }
    public decimal InstalledQuantity { get; set; }
    public string Uom { get; set; } = "";
    public decimal RemainingQuantity { get; set; }
    public DateOnly? InstalledOn { get; set; }
    public Guid? InstalledByEventId { get; set; }
    /// <summary>open | closed | voided.</summary>
    public string State { get; set; } = "";
    public Guid? ClosedByEventId { get; set; }
    public DateOnly? ClosedOn { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>Append-only physical history of a position, ordered by Sequence (DATA_CONTRACT s3.5).</summary>
public sealed class InstallationEvent
{
    public Guid Id { get; set; }
    public Guid PartPositionId { get; set; }
    public Guid EquipmentId { get; set; }
    public int Sequence { get; set; }
    /// <summary>replacement | baselineRecorded | conditionReplacement.</summary>
    public string Kind { get; set; } = "";
    public Guid? ReplacementLineId { get; set; }
    public Guid? SparePartEntryId { get; set; }
    public DateOnly? BusinessDate { get; set; }
    public Guid? RemovedInstallationId { get; set; }
    public decimal? RemovedQuantity { get; set; }
    public bool RemovedItemKnown { get; set; }
    public string? RemovedItemDescription { get; set; }
    public string? RemovedItemSerial { get; set; }
    public Guid? InstalledInstallationId { get; set; }
    public DateTime RecordedUtc { get; set; }
    public Guid? RecordedByProfileId { get; set; }
    public Guid? VoidedByCorrectionId { get; set; }
    public DateTime? VoidedUtc { get; set; }
}

/// <summary>EQ special job (DATA_CONTRACT s3.6 and U1-C51): one equipment or all active equipment of one type.</summary>
public sealed class Job
{
    public Guid Id { get; set; }
    public string Number { get; set; } = "";
    public Guid? EquipmentId { get; set; }
    public string? EquipmentTypeCode { get; set; }
    public string TargetLevel { get; set; } = "";
    public Guid? MainInstanceId { get; set; }
    public Guid? SubInstanceId { get; set; }
    public Guid? PartPositionId { get; set; }
    public string Kind { get; set; } = "";
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public string? Priority { get; set; }
    public DateOnly? PlannedOn { get; set; }
    public string? ResponsiblePerson { get; set; }
    public string WorkStatus { get; set; } = "";
    public DateOnly? CompletedOn { get; set; }
    public string? CompletionNote { get; set; }
    public DateTime? CompletedUtc { get; set; }
    public Guid? CompletedByProfileId { get; set; }
    public int? ProgressPercent { get; set; }
    public DateOnly? ProgressUpdatedOn { get; set; }
    public string? ProgressNote { get; set; }
    public bool IsCancelled { get; set; }
    public DateTime? CancelledUtc { get; set; }
    public Guid? CancelledByProfileId { get; set; }
    public string? CancellationReason { get; set; }
    public bool ShowOnDashboard { get; set; } = true;
    public DateTime? DisplayChangedUtc { get; set; }
    public Guid? DisplayChangedByProfileId { get; set; }
    public Guid CreatedByProfileId { get; set; }
    public DateTime CreatedUtc { get; set; }
    public DateTime UpdatedUtc { get; set; }
    public int ReopenCount { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>A replacement line committed by completion or Admin correction (DATA_CONTRACT s3.6).</summary>
public sealed class ReplacementLine
{
    public Guid Id { get; set; }
    public Guid JobId { get; set; }
    public Guid EquipmentId { get; set; }
    public Guid PartPositionId { get; set; }
    public string Mode { get; set; } = "";
    public Guid? ExpectedCurrentInstallationId { get; set; }
    public decimal? RemovedQuantity { get; set; }
    public bool RemovedItemKnown { get; set; }
    public string? RemovedItemDescription { get; set; }
    public string? RemovedItemSerial { get; set; }
    public string ItemDescription { get; set; } = "";
    public string? Manufacturer { get; set; }
    public string? ModelOrPartNumber { get; set; }
    public string? SerialNumber { get; set; }
    public decimal Quantity { get; set; }
    public string Uom { get; set; } = "";
    public DateOnly ReplacedOn { get; set; }
    public string? Note { get; set; }
    public string? ConditionRemarks { get; set; }
    public string State { get; set; } = "";
    public Guid? InstallationEventId { get; set; }
    public DateTime CommittedUtc { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>Append-only job progress history (DATA_CONTRACT s3.6 JobStatusEvent, U1-C50, U1-C26).</summary>
public sealed class JobStatusEvent
{
    public Guid Id { get; set; }
    public Guid JobId { get; set; }
    public string Kind { get; set; } = "";
    public string? FromStatus { get; set; }
    public string? ToStatus { get; set; }
    public string? Reason { get; set; }
    public DateOnly? BusinessDate { get; set; }
    public int? Percent { get; set; }
    public int? PreviousPercent { get; set; }
    public Guid ActorProfileId { get; set; }
    public DateTime OccurredUtc { get; set; }
}

/// <summary>One Admin correction of a job (DATA_CONTRACT s3.6).</summary>
public sealed class JobCorrection
{
    public Guid Id { get; set; }
    public Guid JobId { get; set; }
    public int Number { get; set; }
    public string Reason { get; set; } = "";
    public Guid ActorProfileId { get; set; }
    public DateTime OccurredUtc { get; set; }
    public string ItemsJson { get; set; } = "[]";
}

/// <summary>Retry record of a POST command, written in the same transaction as the change (DATA_CONTRACT s3.12, s8).</summary>
public sealed class IdempotencyRecord
{
    public Guid ActorProfileId { get; set; }
    public Guid Key { get; set; }
    public string Operation { get; set; } = "";
    public string? TargetId { get; set; }
    public string RequestHash { get; set; } = "";
    public int ResponseStatus { get; set; }
    public string? ResponseBodyJson { get; set; }
    public DateTime CreatedUtc { get; set; }
    public DateTime ExpiresUtc { get; set; }
}

/// <summary>Current spare-part register row of a position that has ever been designated (DATA_CONTRACT s16.6).</summary>
public sealed class SparePartCondition
{
    public Guid PartPositionId { get; set; }
    public Guid EquipmentId { get; set; }
    /// <summary>original | replaced | null (not recorded).</summary>
    public string? Condition { get; set; }
    public DateOnly? ReplacedOn { get; set; }
    public DateOnly? CorrectedItemOn { get; set; }
    public DateOnly? ManualNextReplacementOn { get; set; }
    public bool ReplacedPartial { get; set; }
    public string? Brand { get; set; }
    public string? ModelOrPartNumber { get; set; }
    public string? SerialNumber { get; set; }
    public string? ItemDescription { get; set; }
    public string? Remarks { get; set; }
    public Guid? CurrentInstallationId { get; set; }
    public string LastSource { get; set; } = "";
    public Guid? LastJobId { get; set; }
    public Guid? LastReplacementLineId { get; set; }
    public int Revision { get; set; }
    public DateTime UpdatedUtc { get; set; }
    public Guid? UpdatedByProfileId { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>
/// U2-C50 (D-472): an explicit "show in the right card" choice for one major spare part, made in Jobs &gt; Spare parts condition. No row
/// means no explicit choice, so the default applies (Not recorded hidden, all others shown). The effective value is evaluated at read
/// time by <c>SparePartRegister.ShownInRightCard</c>: an untick ends for good once the first condition is recorded, the part becomes
/// Overdue / Due soon or its predicted replacement date changes (Repair-U2v review M1).
/// </summary>
public sealed class SparePartVisibility
{
    public Guid PartPositionId { get; set; }
    public Guid EquipmentId { get; set; }
    /// <summary>The explicit tick: true shown, false hidden.</summary>
    public bool Shown { get; set; }
    /// <summary>Hidden while the condition was not recorded; the first recorded condition shows the part again.</summary>
    public bool HiddenWhileNotRecorded { get; set; }
    /// <summary>Unticked while Overdue / Due soon (Admin only): the untick holds through that flag cycle.</summary>
    public bool HiddenWhileFlagged { get; set; }
    /// <summary>The predicted replacement date when unticked (null = none); a different predicted date ends the untick.</summary>
    public DateOnly? HiddenDueOn { get; set; }
    public DateTime ChangedUtc { get; set; }
    public Guid? ChangedByProfileId { get; set; }
}

/// <summary>Append-only register history (DATA_CONTRACT s16.6, SP04). Source "designation" explains prediction changes.</summary>
public sealed class SparePartConditionHistory
{
    public Guid Id { get; set; }
    public Guid PartPositionId { get; set; }
    public Guid EquipmentId { get; set; }
    public int Revision { get; set; }
    public string Source { get; set; } = "";
    public string? BeforeJson { get; set; }
    public string? AfterJson { get; set; }
    public Guid? JobId { get; set; }
    public Guid? ReplacementLineId { get; set; }
    public Guid? InstallationEventId { get; set; }
    public Guid? JobCorrectionId { get; set; }
    public string? Reason { get; set; }
    public Guid? ActorProfileId { get; set; }
    public DateTime OccurredUtc { get; set; }
}
