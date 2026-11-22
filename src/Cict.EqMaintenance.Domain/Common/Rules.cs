using System.Text.RegularExpressions;

namespace Cict.EqMaintenance.Domain.Common;

/// <summary>Record origins (DATA_CONTRACT s1 "Data origin"). Release checks refuse developmentFixture rows outside disposable databases.</summary>
public static class DataOrigins
{
    public const string Admin = "admin";
    public const string ReferenceImport = "referenceImport";
    public const string DevelopmentFixture = "developmentFixture";
    public const string ComponentReference = "componentReference";

    public static readonly IReadOnlyList<string> All = [Admin, ReferenceImport, DevelopmentFixture, ComponentReference];
}

/// <summary>Pure validation rules shared by the API, the importers and the tests. No I/O.</summary>
public static partial class Rules
{
    public const int CodeMax = 32;
    public const int NameMax = 200;
    public const int ReasonMax = 500;
    public const int NoteMax = 4000;

    /// <summary>s10.2: lowercase ASCII segments joined by '.', 2-12 segments, at most 128 characters.</summary>
    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*(\\.[a-z0-9]+(-[a-z0-9]+)*){1,11}$", RegexOptions.CultureInvariant)]
    private static partial Regex SemanticKeyRegex();

    [GeneratedRegex("^[0-9]{2}$", RegexOptions.CultureInvariant)]
    private static partial Regex MainCodeRegex();

    [GeneratedRegex("^[0-9]{3}$", RegexOptions.CultureInvariant)]
    private static partial Regex SubCodeRegex();

    [GeneratedRegex("^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$", RegexOptions.CultureInvariant)]
    private static partial Regex BusinessCodeRegex();

    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*$", RegexOptions.CultureInvariant)]
    private static partial Regex LowerCodeRegex();

    public static bool IsSemanticKey(string? key) => key is { Length: > 0 and <= 128 } && SemanticKeyRegex().IsMatch(key);

    /// <summary>Containers are spatial groups only and never part positions (s10.10, P5).</summary>
    public static bool IsContainerKey(string key) => key.StartsWith("container.", StringComparison.Ordinal);

    public static bool IsMainCode(string? code) => code is not null && MainCodeRegex().IsMatch(code);

    public static bool IsSubCode(string? code) => code is not null && SubCodeRegex().IsMatch(code);

    /// <summary>Equipment, type and model business codes: letters, digits, '-' and '_' (D-20 deep-link safe), at most 32 characters.</summary>
    public static bool IsBusinessCode(string? code) => code is not null && BusinessCodeRegex().IsMatch(code);

    /// <summary>Lowercase kebab codes (spare-part types, parameter codes).</summary>
    public static bool IsLowerCode(string? code, int max = 64) => code is not null && code.Length <= max && LowerCodeRegex().IsMatch(code);

    /// <summary>Trims; null for empty; rejects control characters other than newline and tab (s1 "Text limits").</summary>
    public static string? CleanText(string? value, int max, out string? error)
    {
        error = null;
        if (value is null) return null;
        var t = value.Trim();
        if (t.Length == 0) return null;
        if (t.Length > max) { error = $"At most {max} characters."; return null; }
        foreach (var ch in t)
            if (char.IsControl(ch) && ch != '\n' && ch != '\t' && ch != '\r') { error = "Control characters are not allowed."; return null; }
        return t;
    }

    /// <summary>Case-insensitive, trimmed comparison key for equipment codes (s3.3: UQ case-insensitive, trimmed).</summary>
    public static string NormalizeEquipmentCode(string code) => code.Trim().ToUpperInvariant();
}
