namespace Cict.EqMaintenance.Domain.Scene;

public static class SceneEquipmentTypes
{
    public static bool Supports(string code) => code is "QC" or "RTG";
}

/// <summary>3D representation of one equipment model family (DATA_CONTRACT s3.10).</summary>
public sealed class SceneModel
{
    public Guid Id { get; set; }
    public string Code { get; set; } = "";
    public Guid EquipmentModelId { get; set; }
    public string Name { get; set; } = "";
}

public static class SceneVersionStatuses
{
    public const string Draft = "draft";
    public const string Validated = "validated";
    public const string Active = "active";
    public const string Retired = "retired";
}

/// <summary>Registered, immutable manifest of one scene version. The GLB itself is promoted to protected storage in P10.</summary>
public sealed class SceneModelVersion
{
    public Guid Id { get; set; }
    public Guid SceneModelId { get; set; }
    public int Version { get; set; }
    public int? ManifestRevision { get; set; }
    public string Status { get; set; } = SceneVersionStatuses.Draft;
    public string ManifestSha256 { get; set; } = "";
    public string? AssetSha256 { get; set; }
    public long? AssetBytes { get; set; }
    public string? GeneratorJson { get; set; }
    public string Units { get; set; } = "m";
    public string? BoundsJson { get; set; }
    public int? TriangleCount { get; set; }
    public string ValidationReportJson { get; set; } = "{}";
    public string SourcePath { get; set; } = "";
    public DateTime RegisteredUtc { get; set; }
    public DateTime? ValidatedUtc { get; set; }
    public Guid? ValidatedByProfileId { get; set; }
}

public static class SceneNodeKinds
{
    public const string Position = "position";
    public const string Hotspot = "hotspot";
    public const string Container = "container";
    public const string Decorative = "decorative";
}

/// <summary>One manifest node of a registered version (immutable for the version).</summary>
public sealed class SceneNode
{
    public Guid SceneModelVersionId { get; set; }
    public string NodeKey { get; set; } = "";
    public string Kind { get; set; } = "";
    public string? MainCode { get; set; }
    public string? SubCode { get; set; }
    public string? ParentNodeKey { get; set; }
    public string Label { get; set; } = "";
    public bool Pickable { get; set; }
    public int? PickPriority { get; set; }
    public string? PositionKind { get; set; }
    public string? Uom { get; set; }
    public string? Category { get; set; }
    public string? ModesJson { get; set; }
    public string? ProvenanceJson { get; set; }
    public string? BoundsJson { get; set; }
    public int SortOrder { get; set; }
}

public static class BindingStatuses
{
    public const string Draft = "draft";
    public const string Active = "active";
    public const string Superseded = "superseded";
}

/// <summary>Per-equipment explicit binding of scene nodes to that equipment's positions (DATA_CONTRACT s3.10, s10.5).</summary>
public sealed class EquipmentSceneBinding
{
    public Guid Id { get; set; }
    public Guid EquipmentId { get; set; }
    public Guid SceneModelVersionId { get; set; }
    public string Status { get; set; } = BindingStatuses.Draft;
    public string ValidationReportJson { get; set; } = "{}";
    public DateTime CreatedUtc { get; set; }
    public Guid? CreatedByProfileId { get; set; }
    public Guid? ActivatedByProfileId { get; set; }
    public DateTime? ActivatedUtc { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

public static class BindingSources
{
    public const string ExactKey = "exactKey";
    public const string AdminMapping = "adminMapping";
    public const string NoVisual = "noVisual";
}

public sealed class SceneBindingEntry
{
    public Guid Id { get; set; }
    public Guid BindingId { get; set; }
    public Guid EquipmentId { get; set; }
    public string? NodeKey { get; set; }
    public Guid? PartPositionId { get; set; }
    public Guid? SubInstanceId { get; set; }
    public string Source { get; set; } = "";
    public string? Note { get; set; }
}
