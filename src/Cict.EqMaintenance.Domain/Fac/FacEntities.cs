namespace Cict.EqMaintenance.Domain.Fac;

// FAC section persistence (DATA_CONTRACT s17, P08B). FAC records never reference EQ equipment, positions or special jobs
// (SOW V2 s2; an architecture test enforces the separation). Every table lives in schema eq with the prefix Fac (D-109).

public static class FacOrigins
{
    public const string FacImport = "facImport";
    public const string User = "user";
    public const string DevelopmentFixture = "developmentFixture";
    public static readonly IReadOnlyList<string> All = [FacImport, User, DevelopmentFixture];
}

public static class FacKinds
{
    public const string Recurring = "recurring";
    public const string OneTime = "oneTime";
    public const string Continuous = "continuous";
    public static readonly IReadOnlyList<string> All = [Recurring, OneTime, Continuous];
}

public static class FacFrequencyKinds
{
    public const string Interval = "interval";
    public const string RunningHours = "runningHours";
    public const string AsRequired = "asRequired";
    public static readonly IReadOnlyList<string> All = [Interval, RunningHours, AsRequired];
}

public static class FacCycleBases
{
    public const string Rolling = "rolling";
    public const string Period = "period";
    public static readonly IReadOnlyList<string> All = [Rolling, Period];
}

public static class FacJobStates
{
    public const string Active = "active";
    public const string Closed = "closed";
    public const string Deactivated = "deactivated";
    public static readonly IReadOnlyList<string> All = [Active, Closed, Deactivated];
}

public static class FacModes
{
    public const string InHouse = "inHouse";
    public const string Outsource = "outsource";
    public static readonly IReadOnlyList<string> All = [InHouse, Outsource];
}

public static class FacWorkStates
{
    public const string Pending = "pending";
    public const string InProgress = "inProgress";
    public const string Completed = "completed";
    public const string Voided = "voided";
    public static readonly IReadOnlyList<string> All = [Pending, InProgress, Completed, Voided];
}

public static class FacDueBases
{
    public const string LastDonePlusInterval = "lastDonePlusInterval";
    public const string Period = "period";
    public const string EnteredAtCompletion = "enteredAtCompletion";
    public const string AdminEntered = "adminEntered";
    public const string None = "none";
    public static readonly IReadOnlyList<string> All = [LastDonePlusInterval, Period, EnteredAtCompletion, AdminEntered, None];
}

public static class FacOpenedReasons
{
    public const string JobCreated = "jobCreated";
    public const string Import = "import";
    public const string PreviousCompleted = "previousCompleted";
    public const string PeriodFirstUpdate = "periodFirstUpdate";
    public const string ImportRerun = "importRerun";
    public const string AdminCorrection = "adminCorrection";
    public const string Reactivated = "reactivated";
    public static readonly IReadOnlyList<string> All = [JobCreated, Import, PreviousCompleted, PeriodFirstUpdate, ImportRerun, AdminCorrection, Reactivated];
}

public static class FacUpdateKinds
{
    public const string Progress = "progress";
    public const string DoneToday = "doneToday";
    public const string DoneThisWeek = "doneThisWeek";
    public const string ImportOpening = "importOpening";
    public static readonly IReadOnlyList<string> All = [Progress, DoneToday, DoneThisWeek, ImportOpening];
}

public static class FacUpdateStates
{
    public const string Active = "active";
    public const string Undone = "undone";
    public const string VoidedByCorrection = "voidedByCorrection";
    /// <summary>The update's cycle was replaced by an import re-run before any progress (s17.9 step 3).</summary>
    public const string VoidedByImport = "voidedByImport";
    public static readonly IReadOnlyList<string> All = [Active, Undone, VoidedByCorrection, VoidedByImport];
}

public static class FacPhotoPurposes
{
    public const string JobPicture = "jobPicture";
    public const string Completion = "completion";
    public static readonly IReadOnlyList<string> All = [JobPicture, Completion];
}

public static class FacPhotoStates
{
    public const string Active = "active";
    public const string Replaced = "replaced";
    public const string Removed = "removed";
    public static readonly IReadOnlyList<string> All = [Active, Replaced, Removed];
}

public static class FacUploadPurposes
{
    public const string Photo = "photo";
    public const string ImportJson = "importJson";
    public static readonly IReadOnlyList<string> All = [Photo, ImportJson];
}

public sealed class FacDiscipline
{
    public Guid Id { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public byte[] RowVersion { get; set; } = [];
}

public sealed class FacJobType
{
    public Guid Id { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    /// <summary>inspection | service | generic.</summary>
    public string Icon { get; set; } = "generic";
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public byte[] RowVersion { get; set; } = [];
}

public sealed class FacFrequency
{
    public Guid Id { get; set; }
    public string Code { get; set; } = "";
    public string Label { get; set; } = "";
    public string Kind { get; set; } = FacFrequencyKinds.Interval;
    public int? IntervalMonths { get; set; }
    public int? IntervalDays { get; set; }
    public string CycleBasis { get; set; } = FacCycleBases.Rolling;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>FAC master-list job (DATA_CONTRACT s17.2). Deactivated, never deleted (S23).</summary>
public sealed class FacJob
{
    public Guid Id { get; set; }
    public string Number { get; set; } = "";
    public Guid DisciplineId { get; set; }
    public Guid TypeId { get; set; }
    public string Name { get; set; } = "";
    public Guid? FrequencyId { get; set; }
    public int Quantity { get; set; } = 1;
    public string Kind { get; set; } = FacKinds.Recurring;
    public Guid? PicProfileId { get; set; }
    public string? PicName { get; set; }
    public string? Mode { get; set; }
    /// <summary>The opening value (import or add form; editable only before the first completion in the app, F5).</summary>
    public DateOnly? OpeningLastDoneOn { get; set; }
    /// <summary>Maintained: the latest completed cycle's CompletedOn, else the opening value.</summary>
    public DateOnly? LastDoneOn { get; set; }
    public Guid? JobPictureId { get; set; }
    public string? Remarks { get; set; }
    public string State { get; set; } = FacJobStates.Active;
    public bool IsOnHold { get; set; }
    public string? HoldReason { get; set; }
    public DateTime? HeldSinceUtc { get; set; }
    public Guid? HeldByProfileId { get; set; }
    public string DataOrigin { get; set; } = FacOrigins.User;
    public Guid? ImportBatchId { get; set; }
    public int? SourceRow { get; set; }
    public int? SourceSplitIndex { get; set; }
    /// <summary>sha256 of the saved form last written by the import (s17.9 re-run actions).</summary>
    public string? ImportedValuesHash { get; set; }
    public bool ShowOnDashboard { get; set; } = true;
    public DateTime? DisplayChangedUtc { get; set; }
    public Guid? DisplayChangedByProfileId { get; set; }
    public Guid? CreatedByProfileId { get; set; }
    public DateTime CreatedUtc { get; set; }
    public DateTime UpdatedUtc { get; set; }
    /// <summary>Last change of the shown status (dashboard glow, s18.4).</summary>
    public DateTime? StatusChangedUtc { get; set; }
    public DateTime? DeactivatedUtc { get; set; }
    public Guid? DeactivatedByProfileId { get; set; }
    public string? DeactivatedReason { get; set; }
    public DateTime? ClosedUtc { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>One cycle of a job (DATA_CONTRACT s17.3). RowVersion is the cycleVersion concurrency token.</summary>
public sealed class FacCycle
{
    public Guid Id { get; set; }
    public Guid FacJobId { get; set; }
    public int Sequence { get; set; }
    public string Basis { get; set; } = FacCycleBases.Rolling;
    public DateOnly? PeriodStart { get; set; }
    public DateOnly? PeriodEnd { get; set; }
    public DateOnly? DueOn { get; set; }
    public string DueBasis { get; set; } = FacDueBases.None;
    public int? IntervalMonths { get; set; }
    public int? IntervalDays { get; set; }
    public int TargetQuantity { get; set; } = 1;
    public int CompletedQuantity { get; set; }
    public string WorkState { get; set; } = FacWorkStates.Pending;
    public DateOnly? CompletedOn { get; set; }
    public DateTime? CompletedUtc { get; set; }
    public Guid? CompletedByProfileId { get; set; }
    public string OpenedReason { get; set; } = FacOpenedReasons.JobCreated;
    public DateTime OpenedUtc { get; set; }
    public DateTime? VoidedUtc { get; set; }
    public string? VoidedReason { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>Append-only timeline entry (DATA_CONTRACT s17.5).</summary>
public sealed class FacProgressUpdate
{
    public Guid Id { get; set; }
    public Guid FacJobId { get; set; }
    public Guid FacCycleId { get; set; }
    /// <summary>1, 2, 3 ... per job in recording order (assigned under the job lock): defines "latest" for same-day undo.</summary>
    public int Ordinal { get; set; }
    public string Kind { get; set; } = FacUpdateKinds.Progress;
    /// <summary>Units done; 0 only for a confirming update of a cycle already at its target (D-315).</summary>
    public int Quantity { get; set; }
    public DateOnly WorkDate { get; set; }
    public string? Note { get; set; }
    public bool CompletesCycle { get; set; }
    public string State { get; set; } = FacUpdateStates.Active;
    public Guid? ActorProfileId { get; set; }
    public DateTime RecordedUtc { get; set; }
    public string? IdempotencyKey { get; set; }
    public DateTime? UndoneUtc { get; set; }
    public Guid? FacCorrectionId { get; set; }
    public int PhotoCount { get; set; }
}

public sealed class FacHoldEvent
{
    public Guid Id { get; set; }
    public Guid FacJobId { get; set; }
    /// <summary>hold | release.</summary>
    public string Kind { get; set; } = "hold";
    public string? Reason { get; set; }
    /// <summary>Null for the imported opening hold.</summary>
    public Guid? ActorProfileId { get; set; }
    public DateTime OccurredUtc { get; set; }
}

public sealed class FacPhoto
{
    public Guid Id { get; set; }
    public Guid FacJobId { get; set; }
    public string Purpose { get; set; } = FacPhotoPurposes.Completion;
    public Guid? FacProgressUpdateId { get; set; }
    public Guid DocumentId { get; set; }
    public Guid ThumbnailDocumentId { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public long Bytes { get; set; }
    public Guid UploadedByProfileId { get; set; }
    public DateTime UploadedUtc { get; set; }
    public string State { get; set; } = FacPhotoStates.Active;
    public Guid? RemovedByProfileId { get; set; }
    public DateTime? RemovedUtc { get; set; }
    public string? RemovedReason { get; set; }
}

/// <summary>
/// Staged upload (not a business record; DATA_CONTRACT s17.8 FacPhotoUpload, extended to the Admin import JSON of s4.26, D-316).
/// Only its uploader can reference it; expired or consumed uploads are refused; unconsumed ones are purged after expiry.
/// </summary>
public sealed class FacUpload
{
    public Guid Id { get; set; }
    public string Purpose { get; set; } = FacUploadPurposes.Photo;
    public Guid UploaderProfileId { get; set; }
    public string StorageKey { get; set; } = "";
    public string? ThumbStorageKey { get; set; }
    public string Sha256 { get; set; } = "";
    public string? ThumbSha256 { get; set; }
    public string ContentType { get; set; } = "";
    public long Bytes { get; set; }
    public long? ThumbBytes { get; set; }
    public int? Width { get; set; }
    public int? Height { get; set; }
    public string OriginalFileName { get; set; } = "";
    public DateTime CreatedUtc { get; set; }
    public DateTime ExpiresUtc { get; set; }
    public DateTime? ConsumedUtc { get; set; }
}

public sealed class FacCorrection
{
    public Guid Id { get; set; }
    public Guid FacJobId { get; set; }
    public Guid FacCycleId { get; set; }
    public string Reason { get; set; } = "";
    public Guid ActorProfileId { get; set; }
    public DateTime OccurredUtc { get; set; }
    public string ItemsJson { get; set; } = "[]";
}

public sealed class FacImportBatch
{
    public Guid Id { get; set; }
    /// <summary>bundledReference | uploadedJson.</summary>
    public string SourceKind { get; set; } = "";
    public string SourceFileSha256 { get; set; } = "";
    public string SheetSha256 { get; set; } = "";
    public int SchemaVersion { get; set; }
    public string PreviewHash { get; set; } = "";
    public string CountsJson { get; set; } = "{}";
    public string ResolutionsJson { get; set; } = "[]";
    public Guid ConfirmedByProfileId { get; set; }
    public DateTime ConfirmedUtc { get; set; }
}

/// <summary>Single row (Id = 1). A missing row means the defaults (s17.12).</summary>
public sealed class FacSettings
{
    public const int DefaultDueSoonDays = 7;
    public const int DefaultRefreshSeconds = 60;
    public const int DefaultScrollPixelsPerSecond = 20;
    public int Id { get; set; } = 1;
    public int DueSoonDays { get; set; } = DefaultDueSoonDays;
    public int DashboardRefreshSeconds { get; set; } = DefaultRefreshSeconds;
    public int DashboardScrollPixelsPerSecond { get; set; } = DefaultScrollPixelsPerSecond;
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>Single row (Id = 1): +1 in every transaction that changes FAC data (s18.4 cheap revalidation).</summary>
public sealed class FacDataVersion
{
    public int Id { get; set; } = 1;
    public long Version { get; set; }
}
