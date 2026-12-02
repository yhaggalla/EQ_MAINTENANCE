namespace Cict.EqMaintenance.Domain.Fleet;

/// <summary>Equipment type (QC, RTG, ES, Admin-configurable; DATA_CONTRACT s3.2). Reference data with no fleet facts.</summary>
public sealed class EquipmentType
{
    public Guid Id { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public bool IsActive { get; set; }
    public int SortOrder { get; set; }
    public string Origin { get; set; } = "";
    public byte[] RowVersion { get; set; } = [];
}

public static class ModelStatuses
{
    public const string Draft = "draft";
    public const string Active = "active";
    public const string Retired = "retired";
}

/// <summary>Equipment model family/template, for example CICT-J526A-STS (DATA_CONTRACT s3.2).</summary>
public sealed class EquipmentModel
{
    public Guid Id { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public Guid EquipmentTypeId { get; set; }
    public string? Description { get; set; }
    public string Status { get; set; } = ModelStatuses.Draft;
    /// <summary>Increments on every applicability or position-template change (T1).</summary>
    public int TemplateRevision { get; set; }
    public string Origin { get; set; } = "";
    public byte[] RowVersion { get; set; } = [];
}

public static class ApplicabilityStates
{
    public const string Applicable = "applicable";
    public const string NotApplicable = "notApplicable";
    public const string Unknown = "unknown";

    public static readonly IReadOnlyList<string> All = [Applicable, NotApplicable, Unknown];
}

/// <summary>Model-level applicability of a sub definition. No row means unknown; unknown is never treated as applicable (SRC04).</summary>
public sealed class ModelApplicability
{
    public Guid EquipmentModelId { get; set; }
    public Guid SubDefinitionId { get; set; }
    public string State { get; set; } = ApplicabilityStates.Unknown;
    public string? Note { get; set; }
    public string? SourceReference { get; set; }
    public Guid? UpdatedByProfileId { get; set; }
    public DateTime UpdatedUtc { get; set; }
}

public static class PositionKinds
{
    public const string Serialized = "serialized";
    public const string QuantityLot = "quantityLot";

    public static readonly IReadOnlyList<string> All = [Serialized, QuantityLot];
}

public static class TemplateStatuses
{
    public const string Draft = "draft";
    public const string Confirmed = "confirmed";
    public const string Deactivated = "deactivated";
}

/// <summary>A template row of a model (not an installed position; DATA_CONTRACT s3.2 PositionTemplate).</summary>
public sealed class PositionTemplate
{
    public Guid Id { get; set; }
    public Guid EquipmentModelId { get; set; }
    public string SemanticKey { get; set; } = "";
    public Guid SubDefinitionId { get; set; }
    public string DisplayName { get; set; } = "";
    public string PositionKind { get; set; } = PositionKinds.Serialized;
    public string? Category { get; set; }
    public string DefaultUom { get; set; } = "ea";
    public decimal? NominalQuantity { get; set; }
    /// <summary>Drawing numbers, pages, manifest node key and provenance as JSON.</summary>
    public string SourceReferencesJson { get; set; } = "[]";
    public string Status { get; set; } = TemplateStatuses.Draft;
    public int SortOrder { get; set; }
    public Guid? SparePartTypeId { get; set; }
    public DateTime CreatedUtc { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

public static class Lifecycles
{
    public const string Active = "active";
    public const string Retired = "retired";
}

public static class ModelAssociationStates
{
    public const string Unassigned = "unassigned";
    public const string Verified = "verified";
}

/// <summary>Exactly two manual operational statuses (S03, U1-C63). No other current value exists.</summary>
public static class OperationalStatuses
{
    public const string ReadyForOps = "readyForOps";
    public const string Isolated = "isolated";

    public static readonly IReadOnlyList<string> All = [ReadyForOps, Isolated];

    public static bool IsValid(string? value) => value is not null && All.Contains(value, StringComparer.Ordinal);
}

/// <summary>A registered equipment item (DATA_CONTRACT s3.3). Current status always equals its latest manual status event (E2).</summary>
public sealed class Equipment
{
    public Guid Id { get; set; }
    public string Code { get; set; } = "";
    /// <summary>Trimmed upper-case code; unique (case-insensitive duplicate refusal, ADM01).</summary>
    public string NormalizedCode { get; set; } = "";
    public string? Name { get; set; }
    public Guid EquipmentTypeId { get; set; }
    public Guid? EquipmentModelId { get; set; }
    public string ModelAssociationState { get; set; } = ModelAssociationStates.Unassigned;
    public string? ModelAssociationNote { get; set; }
    public Guid? ModelAssociatedByProfileId { get; set; }
    public DateTime? ModelAssociatedUtc { get; set; }
    public string Lifecycle { get; set; } = Lifecycles.Active;
    public DateTime? RetiredUtc { get; set; }
    public Guid? RetiredByProfileId { get; set; }
    public string? RetiredReason { get; set; }
    public string? SerialNumber { get; set; }
    public string? Manufacturer { get; set; }
    /// <summary>Equipment commissioning date (S22 base for Original spare parts); null = unknown, never inferred.</summary>
    public DateOnly? CommissionedOn { get; set; }
    public string CurrentStatus { get; set; } = "";
    public Guid? CurrentStatusChangeId { get; set; }
    public DateTime CurrentStatusSinceUtc { get; set; }
    public DateTime LastActivityUtc { get; set; }
    public string DataOrigin { get; set; } = "";
    public Guid? CreatedByProfileId { get; set; }
    public DateTime CreatedUtc { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>Append-only manual status history (DATA_CONTRACT s3.7). Initialization has no previous status.</summary>
public sealed class OperationalStatusChange
{
    public Guid Id { get; set; }
    public Guid EquipmentId { get; set; }
    public int Sequence { get; set; }
    public string Status { get; set; } = "";
    public string? PreviousStatus { get; set; }
    public Guid? PreviousChangeId { get; set; }
    public string? Reason { get; set; }
    public Guid? RelatedJobId { get; set; }
    /// <summary>initialization | change.</summary>
    public string Kind { get; set; } = "";
    public DateTime EffectiveUtc { get; set; }
    public Guid? RecordedByProfileId { get; set; }
}

public static class InstanceStates
{
    public const string Active = "active";
    public const string Deactivated = "deactivated";
}

public sealed class MainMechanismInstance
{
    public Guid Id { get; set; }
    public Guid EquipmentId { get; set; }
    public Guid MainDefinitionId { get; set; }
    public string State { get; set; } = InstanceStates.Active;
    public DateTime CreatedUtc { get; set; }
    public Guid? CreatedByProfileId { get; set; }
}

public sealed class SubMechanismInstance
{
    public Guid Id { get; set; }
    public Guid EquipmentId { get; set; }
    public Guid MainInstanceId { get; set; }
    public Guid MainDefinitionId { get; set; }
    public Guid SubDefinitionId { get; set; }
    public string State { get; set; } = InstanceStates.Active;
    public int? InstantiatedFromTemplateRevision { get; set; }
    public DateTime CreatedUtc { get; set; }
    public Guid? CreatedByProfileId { get; set; }
}

public static class PositionStates
{
    public const string Draft = "draft";
    public const string Active = "active";
    public const string Deactivated = "deactivated";
}

/// <summary>A maintainable main-part position of one equipment item: the owner of exact-position history (DATA_CONTRACT s3.4).</summary>
public sealed class PartPosition
{
    public Guid Id { get; set; }
    public Guid? ComponentSubAssemblyId { get; set; }
    public string? ComponentIdentity { get; set; }
    public decimal? ComponentQuantity { get; set; }
    public string? ComponentSpecification { get; set; }
    public decimal? ComponentLifeMonths { get; set; }
    public int? ComponentWorkbookRow { get; set; }
    public string? ComponentAnchorKey { get; set; }
    public DateOnly? ComponentWorkbookDueOn { get; set; }
    public DateOnly? ComponentWorkbookReplacedOn { get; set; }
    public DateOnly? ComponentWorkbookFittedOn { get; set; }
    public string? ComponentManualPage { get; set; }
    public Guid EquipmentId { get; set; }
    public Guid MainInstanceId { get; set; }
    public Guid SubInstanceId { get; set; }
    public string SemanticKey { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string PositionKind { get; set; } = PositionKinds.Serialized;
    public string? Category { get; set; }
    public string Uom { get; set; } = "ea";
    public decimal? NominalQuantity { get; set; }
    public Guid? PositionTemplateId { get; set; }
    public string State { get; set; } = PositionStates.Draft;
    public Guid? ConfirmedByProfileId { get; set; }
    public DateTime? ConfirmedUtc { get; set; }
    public int LastEventSequence { get; set; }
    public string SourceReferencesJson { get; set; } = "[]";
    public bool IsMajorSparePart { get; set; }
    public Guid? SparePartTypeId { get; set; }
    public int? ExpectedLifeMonthsOverride { get; set; }
    public DateTime CreatedUtc { get; set; }
    public Guid? CreatedByProfileId { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

public sealed class ComponentGroup
{
    public Guid Id { get; set; }
    public Guid EquipmentTypeId { get; set; }
    public Guid? ParentId { get; set; }
    public string Name { get; set; } = "";
    public string NormalizedName { get; set; } = "";
    public int Level { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public string? LegacySubCode { get; set; }
    public string? AnchorKey { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>Major spare-part type (DATA_CONTRACT s16.1). Admin-maintained; no seed list.</summary>
public sealed class SparePartType
{
    public Guid Id { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public int? DefaultExpectedLifeMonths { get; set; }
    public bool IsActive { get; set; }
    public int SortOrder { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>Single-row EQ settings (Id = 1). Absent until Admin saves; defaults apply.</summary>
public sealed class EqSettings
{
    public const int DefaultSparePartDueSoonDays = 90;
    public const int DefaultFleetRefreshSeconds = 60;

    public int Id { get; set; } = 1;
    public int SparePartDueSoonDays { get; set; } = DefaultSparePartDueSoonDays;
    public int FleetRefreshSeconds { get; set; } = DefaultFleetRefreshSeconds;
    public DateTime UpdatedUtc { get; set; }
    public Guid? UpdatedByProfileId { get; set; }
    public byte[] RowVersion { get; set; } = [];
}
