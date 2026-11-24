namespace Cict.EqMaintenance.Domain.Parameters;

/// <summary>Parameter definition (DATA_CONTRACT s3.8). Reference definitions are fixed; Admin-entered ones are editable.</summary>
public sealed class ParameterDefinition
{
    public string Code { get; set; } = "";
    public string Label { get; set; } = "";
    public string? Unit { get; set; }
    /// <summary>number | text.</summary>
    public string DataType { get; set; } = "";
    /// <summary>major | technical.</summary>
    public string Stage1Use { get; set; } = "";
    public int SortOrder { get; set; }
    /// <summary>referenceImport | componentReference | admin.</summary>
    public string Origin { get; set; } = "";
    public Guid? EquipmentModelId { get; set; }
    public string? Condition { get; set; }
    public string? MechanismCode { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>Immutable source fact about a drawing family (DATA_CONTRACT s3.8). Never assigned to equipment by import.</summary>
public sealed class ParameterObservation
{
    public Guid Id { get; set; }
    public string ParameterCode { get; set; } = "";
    public Guid EquipmentModelId { get; set; }
    public decimal? NumericValue { get; set; }
    public string? TextValue { get; set; }
    public string? Unit { get; set; }
    public string? Condition { get; set; }
    public string? DrawingNumber { get; set; }
    public int? PdfPage { get; set; }
    public string Verification { get; set; } = "";
    /// <summary>sha256 of the canonical (code, model, sources, value, condition) tuple; unique, so a repeat import is a no-op.</summary>
    public string ObservationKey { get; set; } = "";
    public Guid? ImportBatchId { get; set; }
    /// <summary>referenceImport | admin.</summary>
    public string ObservedBy { get; set; } = "";
    public Guid? ObservedByProfileId { get; set; }
    public DateTime RecordedUtc { get; set; }
    public List<ParameterObservationSource> Sources { get; set; } = [];
}

public sealed class ParameterObservationSource
{
    public Guid ObservationId { get; set; }
    public int Ordinal { get; set; }
    public string DocumentNumber { get; set; } = "";
    public int? PdfPage { get; set; }
    public string? Locator { get; set; }
}

/// <summary>
/// Source-conflict rule shared by Admin > Specifications, EQ Jobs > Technical data and the crane Technical panel (D-380, user decision
/// of 24 November 2026 narrowing D-369, which superseded the stricter D-363 rule): observations agree when their value and unit are equal
/// and their conditions do not contradict, that is when they state the same condition or a blank condition (as in the U1 prototype).
/// Equal value and unit with two different non-blank conditions, and differing values or units, are a formal source conflict that Admin
/// decides (D-217). Condition text stays on each observation.
/// </summary>
public static class SourceConflictRule
{
    /// <summary>The value as compared: numbers normalised to at most four decimals (75 and 75.0 agree), text as recorded.</summary>
    public static string? ValueKey(decimal? numeric, string? text) =>
        numeric is { } d ? d.ToString("0.####", System.Globalization.CultureInfo.InvariantCulture) : text;

    /// <summary>The condition as compared: trimmed text as recorded (ordinal); blank or missing = null, which joins any stated condition.</summary>
    public static string? ConditionKey(string? condition) => string.IsNullOrWhiteSpace(condition) ? null : condition.Trim();

    /// <summary>
    /// Number of distinct source readings: per (value, unit) pair, the number of distinct non-blank conditions, at least one (a blank
    /// condition joins the stated one). 0 = none, 1 = agreeing, 2 or more = conflict (D-380).
    /// </summary>
    public static int DistinctValues(IEnumerable<ParameterObservation> observations) =>
        observations.GroupBy(o => (ValueKey(o.NumericValue, o.TextValue), o.Unit))
            .Sum(g => Math.Max(1, g.Select(o => ConditionKey(o.Condition)).OfType<string>().Distinct(StringComparer.Ordinal).Count()));

    public static bool IsConflict(IEnumerable<ParameterObservation> observations) => DistinctValues(observations) > 1;

    /// <summary>The observation shown for agreeing observations: one that states a condition when any does, otherwise the first.</summary>
    public static ParameterObservation? Representative(IReadOnlyList<ParameterObservation> observations) =>
        observations.FirstOrDefault(o => !string.IsNullOrWhiteSpace(o.Condition)) ?? observations.FirstOrDefault();
}

public static class ParameterBases
{
    public const string ResolvedConflict = "resolvedConflict";
    public const string AdminEntered = "adminEntered";
    public const string EquipmentOverride = "equipmentOverride";
    /// <summary>U2-C02: a value recorded by Admin or EQ Team in EQ Jobs > Technical data (D-353). Never a source-conflict decision.</summary>
    public const string RecordedValue = "recordedValue";
}

/// <summary>An authorized chosen value; superseded rows are kept with IsCurrent = 0 (DATA_CONTRACT s3.8).</summary>
public sealed class ParameterValue
{
    public Guid Id { get; set; }
    public string ParameterCode { get; set; } = "";
    /// <summary>equipmentModel | equipment.</summary>
    public string ScopeType { get; set; } = "";
    public Guid ScopeId { get; set; }
    public decimal? NumericValue { get; set; }
    public string? TextValue { get; set; }
    public string? Unit { get; set; }
    public string? Condition { get; set; }
    public string Basis { get; set; } = "";
    public Guid? SelectedObservationId { get; set; }
    public string Reason { get; set; } = "";
    public string? SourceNote { get; set; }
    public Guid DecidedByProfileId { get; set; }
    public DateTime DecidedUtc { get; set; }
    public bool IsCurrent { get; set; }
    public Guid? SupersededByValueId { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>Component parameter group (U1-C68) and its members and scene targets.</summary>
public sealed class ParameterGroup
{
    public string Code { get; set; } = "";
    public Guid EquipmentModelId { get; set; }
    public string Title { get; set; } = "";
    public int SortOrder { get; set; }
    public string Origin { get; set; } = "";
}

public sealed class ParameterGroupMember
{
    public string GroupCode { get; set; } = "";
    public string ParameterCode { get; set; } = "";
    public int SortOrder { get; set; }
}

public sealed class ParameterGroupTarget
{
    public string GroupCode { get; set; } = "";
    /// <summary>area | node.</summary>
    public string TargetType { get; set; } = "";
    public string TargetKey { get; set; } = "";
}
