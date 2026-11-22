namespace Cict.EqMaintenance.Domain.Catalogue;

/// <summary>Main mechanism definition (DATA_CONTRACT s3.1). Code is an immutable string; main 10 never exists.</summary>
public sealed class MainMechanismDefinition
{
    public Guid Id { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public string? SourceName { get; set; }
    public bool IsActive { get; set; }
    /// <summary>referenceImport | admin.</summary>
    public string Origin { get; set; } = "";
    /// <summary>sha256 of the imported field values; equal to the current values hash while no Admin edit happened (s12).</summary>
    public string? ImportedValuesHash { get; set; }
    public int? SourceLine { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>Sub mechanism definition (DATA_CONTRACT s3.1). Code unique across the catalogue; parent immutable.</summary>
public sealed class SubMechanismDefinition
{
    public Guid Id { get; set; }
    public string Code { get; set; } = "";
    public Guid MainDefinitionId { get; set; }
    /// <summary>Null only while reserved (048, 063).</summary>
    public string? Name { get; set; }
    public string? SourceName { get; set; }
    public string? Description { get; set; }
    /// <summary>The imported description as supplied; never edited.</summary>
    public string? SourceDescription { get; set; }
    public string NameDecision { get; set; } = "";
    public bool IsActive { get; set; }
    public bool IsReserved { get; set; }
    public string Origin { get; set; } = "";
    public string? ImportedValuesHash { get; set; }
    public int? SourceLine { get; set; }
    public byte[] RowVersion { get; set; } = [];

    public MainMechanismDefinition? Main { get; set; }
}

public static class NameDecisions
{
    public const string PreserveSource = "preserve_source";
    public const string UserConfirmed = "user_confirmed_2026-10-21";
    public const string AdminDefined = "admin_defined";
    public const string AdminRenamed = "admin_renamed";

    public static readonly IReadOnlyList<string> All = [PreserveSource, UserConfirmed, AdminDefined, AdminRenamed];
}

/// <summary>Invariants of the approved catalogue (Master control; DATA_CONTRACT s3.1 C1, C2).</summary>
public static class CatalogueRules
{
    public const int ReferenceMainCount = 16;
    public const int ReferenceSubCount = 43;
    public const int ReferenceActiveSubCount = 41;
    public static readonly IReadOnlyList<string> UnassignedMainCodes = ["10"];
    public static readonly IReadOnlyList<string> ReservedSubCodes = ["048", "063"];
    /// <summary>User-confirmed names that Admin cannot change (C2a).</summary>
    public static readonly IReadOnlyDictionary<string, string> LockedNames = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["061"] = "Spreader",
        ["062"] = "Headblock",
    };

    /// <summary>Main code rules for Admin additions: two digits, not 00, not the unassigned 10.</summary>
    public static string? MainCodeProblem(string code)
    {
        if (UnassignedMainCodes.Contains(code, StringComparer.Ordinal)) return "code_unassigned_reserved";
        if (!Common.Rules.IsMainCode(code) || code == "00") return "validation_failed";
        return null;
    }

    /// <summary>Sub code rules for Admin additions: parent main code plus one digit (not 0).</summary>
    public static bool IsSubCodeForMain(string subCode, string mainCode) =>
        Common.Rules.IsSubCode(subCode) && subCode.StartsWith(mainCode, StringComparison.Ordinal) && subCode[2] != '0';
}
